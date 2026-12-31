// Truy vấn phễu. ftue, retention đọc D1 (bảng ở migrations/0012_funnels.sql); session, watch_full
// đọc Analytics Engine qua SQL API (quy ước cột ở ../analytics.ts, mọi phép đếm dùng SUM(_sample_interval)). Không nhận SQL
// từ client: variant đã qua FUNNEL_VARIANT_RE trước khi ghép vào câu Analytics Engine, D1 thì bind tham số.
import {
  FTUE_DONE, FTUE_STEPS, FUNNEL_DEFAULT_DAYS, FUNNEL_MAX_DAYS, FUNNEL_VARIANT_RE, RETENTION_OFFSETS
} from '@nxt/core';
import type {
  FtueFunnel, FtueStepRow, FunnelId, FunnelResponse, RetentionCohort, RetentionFunnel, SessionFunnel, WatchFullFunnel
} from '@nxt/core';
import { dayRange } from '../routes/admin-metrics';
import type { SqlRunner } from '../routes/admin-metrics';
import { utcDay } from './store';

const DAY_MS = 86_400_000;
const DATASET_RE = /^[A-Za-z0-9_]{1,64}$/;

type Row = Record<string, unknown>;

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round = (n: number, d = 1): number => Math.round(n * 10 ** d) / 10 ** d;
const pct = (a: number, b: number): number => (b > 0 ? round((a / b) * 100) : 0);

export function clampFunnelDays(raw: string | undefined): number {
  const n = Math.floor(Number(raw ?? FUNNEL_DEFAULT_DAYS));
  if (!Number.isFinite(n) || n < 1) return FUNNEL_DEFAULT_DAYS;
  return Math.min(FUNNEL_MAX_DAYS, n);
}

/** variant của query string: '' hoặc thiếu là null (mọi người), sai khuôn là 'bad'. Nhận cả tiền tố exp:. */
export function parseVariant(raw: string | undefined | null): string | null | 'bad' {
  const v = (raw ?? '').trim().replace(/^exp:/, '');
  if (!v) return null;
  return FUNNEL_VARIANT_RE.test(v) ? v : 'bad';
}

/** Ngày đầu khoảng: days ngày gần nhất kể cả hôm nay (UTC). */
export const startDay = (days: number, now: number): string => utcDay(now - (days - 1) * DAY_MS);

// D1

/** Điều kiện lọc nhóm trên bảng funnel_players p, kèm tham số. */
function variantClause(variant: string | null, firstParam: number): { sql: string; params: string[] } {
  if (!variant) return { sql: '', params: [] };
  const [exp, v] = variant.split('=') as [string, string];
  return {
    sql: ` AND EXISTS (SELECT 1 FROM funnel_exps e WHERE e.player_id = p.player_id AND e.exp = ?${firstParam} AND e.variant = ?${firstParam + 1})`,
    params: [exp, v]
  };
}

/** Id máy chủ hợp lệ để lọc (cùng khuôn WORLD_ID_RE của names.ts); rỗng là mọi máy chủ. */
const SERVER_RE = /^[a-z0-9_]{1,16}$/;

/** Điều kiện lọc máy chủ trên funnel_players p (cột server_id của 0022), kèm tham số. Rỗng là mọi máy chủ. */
function serverClause(server: string, param: number): { sql: string; params: string[] } {
  if (!server) return { sql: '', params: [] };
  if (!SERVER_RE.test(server)) throw new Error('server sai khuôn');
  return { sql: ` AND p.server_id = ?${param}`, params: [server] };
}

/** Dựng hàng phễu FTUE từ số đếm theo bước (hàm thuần, test gọi thẳng). */
export function buildFtueSteps(newPlayers: number, rows: Array<{ step: string; n: number; dt: number | null }>): FtueStepRow[] {
  // Bước biết theo thứ tự FTUE_STEPS (chưa ai tới vẫn hiện 0 để thấy chỗ đứt), rồi bước lạ theo thời gian tới bước, cuối là done.
  const byStep = new Map(rows.map(r => [r.step, r]));
  const zero = (step: string) => ({ step, n: 0, dt: null as number | null });
  const known = new Set<string>([...FTUE_STEPS, FTUE_DONE]);
  const unknown = rows.filter(r => !known.has(r.step)).sort((a, b) => (a.dt ?? Infinity) - (b.dt ?? Infinity) || b.n - a.n);
  const all = [...FTUE_STEPS.map(s => byStep.get(s) ?? zero(s)), ...unknown, byStep.get(FTUE_DONE) ?? zero(FTUE_DONE)];
  // Người mà sau nó còn bước có người là bước bị bỏ qua (biến thể tutorial rút gọn, ví dụ tutorial=ngan): ẩn đi để
  // tỷ lệ rơi tính đúng bước liền trước. Bước 0 ở đuôi vẫn giữ.
  const lastReached = all.reduce((last, r, i) => (r.n > 0 ? i : last), -1);
  const full = all.filter((r, i) => r.n > 0 || i > lastReached);
  let prev = newPlayers;
  return full.map(r => {
    const row: FtueStepRow = {
      step: r.step,
      players: r.n,
      pctOfStart: pct(r.n, newPlayers),
      dropFromPrev: prev > 0 ? round(Math.max(0, (1 - r.n / prev) * 100)) : 0,
      avgMinutes: r.n > 0 && r.dt !== null ? round(r.dt / 60_000) : null
    };
    prev = r.n;
    return row;
  });
}

export async function ftueFunnel(db: D1Database, days: number, variant: string | null, now: number, server = ''): Promise<FtueFunnel> {
  const from = startDay(days, now);
  const v0 = variantClause(variant, 2);
  const sc = serverClause(server, 2 + v0.params.length);
  const vc = { sql: v0.sql + sc.sql, params: [...v0.params, ...sc.params] };
  const [count, steps] = await db.batch<Row>([
    db.prepare(`SELECT COUNT(*) AS n FROM funnel_players p WHERE p.created_day >= ?1${vc.sql}`).bind(from, ...vc.params),
    db.prepare(
      `SELECT f.step AS step, COUNT(*) AS n, AVG(f.at - p.created_at) AS dt FROM funnel_ftue f ` +
      `JOIN funnel_players p ON p.player_id = f.player_id WHERE p.created_day >= ?1${vc.sql} GROUP BY f.step LIMIT 200`
    ).bind(from, ...vc.params)
  ]);
  const newPlayers = num(count?.results[0]?.n);
  const rows = (steps?.results ?? []).map(r => ({ step: String(r.step), n: num(r.n), dt: r.dt === null ? null : num(r.dt) }));
  return { id: 'ftue', days, variant, source: 'd1', newPlayers, steps: buildFtueSteps(newPlayers, rows) };
}

/** Dựng cohort giữ chân (hàm thuần). rows có day, size, r<offset> là số người quay lại. */
export function buildRetention(rows: Row[], offsets: readonly number[], now: number): Pick<RetentionFunnel, 'cohorts' | 'average' | 'averageBase'> {
  const today = Math.floor(now / DAY_MS);
  const sumBack = offsets.map(() => 0);
  const sumBase = offsets.map(() => 0);
  const cohorts: RetentionCohort[] = rows.map(r => {
    const day = String(r.day);
    const size = num(r.size);
    const d = Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
    const retained = offsets.map((o, i) => {
      if (d + o > today) return null;
      const back = num(r[`r${o}`]);
      // Ngày mốc là hôm nay thì số còn tăng: hiện nhưng không gộp vào trung bình.
      if (d + o < today) {
        sumBack[i]! += back;
        sumBase[i]! += size;
      }
      return pct(back, size);
    });
    return { day, size, retained };
  });
  return {
    cohorts,
    average: offsets.map((_, i) => (sumBase[i]! > 0 ? pct(sumBack[i]!, sumBase[i]!) : null)),
    averageBase: sumBase
  };
}

export async function retentionFunnel(db: D1Database, days: number, variant: string | null, now: number, server = ''): Promise<RetentionFunnel> {
  const from = startDay(days, now);
  const v0 = variantClause(variant, 2);
  const sc = serverClause(server, 2 + v0.params.length);
  const vc = { sql: v0.sql + sc.sql, params: [...v0.params, ...sc.params] };
  const cols = RETENTION_OFFSETS.map(o =>
    `SUM(EXISTS (SELECT 1 FROM funnel_days d WHERE d.player_id = p.player_id AND d.day = date(p.created_day, '+${Math.floor(o)} day'))) AS r${Math.floor(o)}`
  );
  const res = await db.prepare(
    `SELECT p.created_day AS day, COUNT(*) AS size, ${cols.join(', ')} FROM funnel_players p ` +
    `WHERE p.created_day >= ?1${vc.sql} GROUP BY p.created_day ORDER BY p.created_day ASC LIMIT 400`
  ).bind(from, ...vc.params).all<Row>();
  const offsets = [...RETENTION_OFFSETS];
  return { id: 'retention', days, variant, source: 'd1', offsets, ...buildRetention(res.results ?? [], offsets, now) };
}

export async function variantList(db: D1Database): Promise<string[]> {
  const res = await db.prepare("SELECT DISTINCT exp || '=' || variant AS v FROM funnel_exps ORDER BY v LIMIT 200").all<{ v: string }>();
  return (res.results ?? []).map(r => r.v);
}

// Analytics Engine

const DAY = "formatDateTime(timestamp, '%Y-%m-%d')";
const COUNT = 'SUM(_sample_interval)';
const q = (level: number) => `quantileExactWeighted(${level})(double1, _sample_interval)`;

/** Điều kiện tìm tag nhóm ở blob3 đến blob8. variant phải đã qua FUNNEL_VARIANT_RE. */
export function aeVariantCond(variant: string | null): string {
  if (!variant) return '';
  if (!FUNNEL_VARIANT_RE.test(variant)) throw new Error('variant sai khuôn');
  const tag = `'exp:${variant}'`;
  return ` AND (${[3, 4, 5, 6, 7, 8].map(i => `blob${i} = ${tag}`).join(' OR ')})`;
}

/** Điều kiện máy chủ trên blob9 (analytics.ts). Rỗng là mọi máy chủ. */
export function aeServerCond(server: string): string {
  if (!server) return '';
  if (!SERVER_RE.test(server)) throw new Error('server sai khuôn');
  return ` AND blob9 = '${server}'`;
}

const aeWhere = (days: number, cond: string, variant: string | null, server = '') =>
  `WHERE timestamp > NOW() - INTERVAL '${Math.floor(days)}' DAY AND ${cond}${aeVariantCond(variant)}${aeServerCond(server)}`;

/** Các câu SQL của một phễu Analytics Engine (test kiểm). null khi phễu không đọc Analytics Engine hoặc dataset sai. */
export function aeSql(id: FunnelId, ds: string, days: number, variant: string | null, server = ''): string[] | null {
  if (!DATASET_RE.test(ds)) return null;
  if (id === 'session') {
    const w = aeWhere(days, "blob1 = 'session_length'", variant, server);
    return [
      `SELECT ${COUNT} AS n, SUM(_sample_interval * double1) / SUM(_sample_interval) AS mean, ${q(0.5)} AS med, ${q(0.9)} AS p90 FROM ${ds} ${w}`,
      `SELECT ${DAY} AS day, ${COUNT} AS n, ${q(0.5)} AS med, ${q(0.9)} AS p90 FROM ${ds} ${w} GROUP BY day ORDER BY day ASC`,
      `SELECT blob3 AS platform, ${COUNT} AS n, ${q(0.5)} AS med, ${q(0.9)} AS p90 FROM ${ds} ${w} GROUP BY platform ORDER BY n DESC LIMIT 20`
    ];
  }
  if (id === 'watch_full') {
    const w = aeWhere(days, "blob1 IN ('battle_skip', 'battle_watch_full')", variant, server);
    return [
      // battle_skip: double1 giây đã xem, double2 độ dài; battle_watch_full: double1 độ dài. Xoay cột ở JS, không dùng IF trong SUM.
      `SELECT blob3 AS mode, blob1 AS ev, ${COUNT} AS n, SUM(_sample_interval * double1) AS a, SUM(_sample_interval * double2) AS b FROM ${ds} ${w} GROUP BY mode, ev LIMIT 200`,
      `SELECT ${DAY} AS day, blob1 AS ev, ${COUNT} AS n FROM ${ds} ${w} GROUP BY day, ev ORDER BY day ASC`
    ];
  }
  return null;
}

export async function sessionFunnel(run: SqlRunner, ds: string, days: number, variant: string | null, now: number, server = ''): Promise<SessionFunnel> {
  const sql = aeSql('session', ds, days, variant, server)!;
  const [overall, daily, plat] = await Promise.all(sql.map(s => run(s)));
  const o = overall?.[0] ?? {};
  const byDay = new Map((daily ?? []).map(r => [String(r.day), r]));
  return {
    id: 'session', days, variant, source: 'analytics',
    overall: { sessions: num(o.n), median: round(num(o.med)), p90: round(num(o.p90)), mean: round(num(o.mean)) },
    daily: dayRange(days, now).map(day => {
      const r = byDay.get(day);
      return { day, sessions: num(r?.n), median: round(num(r?.med)), p90: round(num(r?.p90)) };
    }),
    byPlatform: (plat ?? []).map(r => ({ platform: String(r.platform ?? ''), sessions: num(r.n), median: round(num(r.med)), p90: round(num(r.p90)) }))
  };
}

export async function watchFullFunnel(run: SqlRunner, ds: string, days: number, variant: string | null, now: number, server = ''): Promise<WatchFullFunnel> {
  const sql = aeSql('watch_full', ds, days, variant, server)!;
  const [modesRows, dailyRows] = await Promise.all(sql.map(s => run(s)));
  const by = new Map<string, { full: number; skip: number; watched: number; total: number }>();
  for (const r of modesRows ?? []) {
    const k = String(r.mode ?? '');
    const e = by.get(k) ?? { full: 0, skip: 0, watched: 0, total: 0 };
    if (r.ev === 'battle_skip') {
      e.skip += num(r.n);
      e.watched += num(r.a);
      e.total += num(r.b);
    } else {
      e.full += num(r.n);
      e.watched += num(r.a);
      e.total += num(r.a);
    }
    by.set(k, e);
  }
  const modes = [...by.entries()]
    .map(([mode, e]) => ({ mode, full: e.full, skip: e.skip, rate: pct(e.full, e.full + e.skip), watchedPct: pct(e.watched, e.total) }))
    .sort((a, b) => b.full + b.skip - (a.full + a.skip));
  const perDay = new Map<string, { full: number; skip: number }>();
  for (const r of dailyRows ?? []) {
    const d = perDay.get(String(r.day)) ?? { full: 0, skip: 0 };
    if (r.ev === 'battle_skip') d.skip += num(r.n);
    else d.full += num(r.n);
    perDay.set(String(r.day), d);
  }
  const daily = dayRange(days, now).map(day => {
    const d = perDay.get(day) ?? { full: 0, skip: 0 };
    return { day, full: d.full, skip: d.skip, rate: pct(d.full, d.full + d.skip) };
  });
  return { id: 'watch_full', days, variant, source: 'analytics', modes, daily };
}

export interface FunnelDeps {
  db: D1Database;
  /** Thiếu khi chưa cấu hình Analytics Engine SQL API. */
  ae?: { run: SqlRunner; dataset: string };
  now: number;
  /** Chỉ tính nhân vật của máy chủ này (query server= của admin); rỗng hay thiếu là mọi máy chủ. */
  server?: string;
}

export class FunnelNotConfigured extends Error {}

/** Chạy một phễu. Phễu Analytics Engine mà thiếu deps.ae thì ném FunnelNotConfigured. */
export async function runFunnel(id: FunnelId, days: number, variant: string | null, deps: FunnelDeps): Promise<FunnelResponse> {
  const server = deps.server ?? '';
  if (id === 'ftue') return ftueFunnel(deps.db, days, variant, deps.now, server);
  if (id === 'retention') return retentionFunnel(deps.db, days, variant, deps.now, server);
  if (!deps.ae || !DATASET_RE.test(deps.ae.dataset)) throw new FunnelNotConfigured();
  if (id === 'session') return sessionFunnel(deps.ae.run, deps.ae.dataset, days, variant, deps.now, server);
  return watchFullFunnel(deps.ae.run, deps.ae.dataset, days, variant, deps.now, server);
}
