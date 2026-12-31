// GET /v1/admin/metrics/:query?days=N. index.ts gắn trước adminRoutes, sau
// adminCors và requireAdmin. Chạy truy vấn đặt sẵn (không nhận SQL từ client) trên Analytics Engine SQL API rồi trả
// MetricsResponse của @nxt/core net-admin.ts. Quy ước cột ở ../analytics.ts; mọi phép đếm dùng SUM(_sample_interval).
// Truy vấn (METRIC_QUERIES): dau, session, stage_funnel, gacha, skip_rate, clip, purchase. days từ 1 đến 90, mặc định 14.
// Query server=<id> chỉ đếm điểm của máy chủ đó (blob9, analytics.ts); điểm trước đây có blob9 rỗng nên không vào.
// Chuỗi theo ngày (UTC) luôn đủ days điểm, ngày không có dữ liệu là 0.
// Cần cấu hình (thiếu thì route trả 503 kèm hướng dẫn):
//   1. dash.cloudflare.com, góc phải: My Profile, API Tokens, Create Token, Custom token.
//      Permissions: Account, Account Analytics, Read. Account Resources: tài khoản chứa Worker. Tạo xong chép token.
//   2. Đặt secret: `pnpm --filter @nxt/api exec wrangler secret put CF_ANALYTICS_TOKEN` (staging thêm `--env staging`);
//      dev ghi `CF_ANALYTICS_TOKEN=...` vào apps/api/.dev.vars.
//   3. Ghi CF_ACCOUNT_ID (Account ID ở trang Workers, cột phải) vào [vars] của wrangler.toml cho môi trường đó.
//   ANALYTICS_DATASET đã có sẵn (nxt_events_dev, nxt_events_staging). Lưu ý: wrangler dev ghi điểm vào binding giả cục bộ,
//   SQL API chỉ thấy dữ liệu của Worker đã deploy, nên trên máy dev số liệu thường trống.
import { Hono } from 'hono';
import type { MetricsResponse, MetricsSeries } from '@nxt/core';
import type { AppEnv, Env } from '../env';
import { errorJson } from './errors';
import { serverQuery } from '../admin/server-filter';

export const DEFAULT_DAYS = 14;
export const MAX_DAYS = 90;
const DATASET_RE = /^[A-Za-z0-9_]{1,64}$/;

/** Ngày UTC dạng YYYY-MM-DD của days ngày gần nhất, cũ trước, kết thúc ở hôm nay. */
export function dayRange(days: number, now: number): string[] {
  const out: string[] = [];
  const today = Math.floor(now / 86_400_000);
  for (let i = days - 1; i >= 0; i--) out.push(new Date((today - i) * 86_400_000).toISOString().slice(0, 10));
  return out;
}

export function clampDays(raw: string | undefined): number {
  const n = Math.floor(Number(raw ?? DEFAULT_DAYS));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_DAYS;
  return Math.min(MAX_DAYS, n);
}

type Row = Record<string, unknown>;

interface SeriesPart {
  kind: 'series';
  /** Truy vấn trả cột day (YYYY-MM-DD) và v. */
  sql: string;
  name: string;
  /** Nhân giá trị (ví dụ giây ra phút). */
  scale?: number;
}

interface TablePart {
  kind: 'table';
  sql: string;
  columns: string[];
  /** Dựng hàng bảng từ dòng SQL. */
  rows(data: Row[]): Array<Array<string | number>>;
}

type Part = SeriesPart | TablePart;

interface QueryDef {
  parts(ds: string, days: number): Part[];
  /** Chuỗi suy ra từ chuỗi khác (tỉ lệ), chạy sau khi đã có các series. */
  derive?(series: MetricsSeries[]): MetricsSeries[];
}

const DAY = "formatDateTime(timestamp, '%Y-%m-%d')";
const where = (days: number, cond: string) => `WHERE timestamp > NOW() - INTERVAL '${days}' DAY AND ${cond}`;
const perDay = (ds: string, days: number, value: string, cond: string) =>
  `SELECT ${DAY} AS day, ${value} AS v FROM ${ds} ${where(days, cond)} GROUP BY day ORDER BY day ASC`;
const COUNT = 'SUM(_sample_interval)';
const SERVER_RE = /^[a-z0-9_]{1,16}$/;

/** Thêm điều kiện máy chủ (blob9) vào mệnh đề WHERE của câu dựng sẵn. server đã qua SERVER_RE nên chèn thẳng an toàn. */
export function withServer(sql: string, server: string): string {
  if (!server) return sql;
  if (!SERVER_RE.test(server)) throw new Error('server sai khuôn');
  return sql.replace(/WHERE timestamp > NOW\(\) - INTERVAL '\d+' DAY AND /, m => `${m}blob9 = '${server}' AND `);
}
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

function ratio(name: string, top: MetricsSeries | undefined, rest: Array<MetricsSeries | undefined>, scale = 100): MetricsSeries {
  const points = (top?.points ?? []).map((p, i) => {
    const total = p.value + rest.reduce((s, r) => s + (r?.points[i]?.value ?? 0), 0);
    return { day: p.day, value: total > 0 ? round((p.value / total) * scale, 1) : 0 };
  });
  return { name, points };
}

export const METRIC_QUERIES: Record<string, QueryDef> = {
  dau: {
    parts: (ds, d) => [
      { kind: 'series', name: 'Người chơi hoạt động', sql: perDay(ds, d, COUNT, "blob1 = 'session_day'") },
      { kind: 'series', name: 'Người mới', sql: perDay(ds, d, COUNT, "blob1 = 'session_day' AND double1 = 0") }
    ]
  },
  session: {
    parts: (ds, d) => [
      { kind: 'series', name: 'Số phiên', sql: perDay(ds, d, COUNT, "blob1 = 'session_length'") },
      {
        kind: 'series', name: 'Phiên trung bình (phút)', scale: 1 / 60,
        sql: perDay(ds, d, 'SUM(_sample_interval * double1) / SUM(_sample_interval)', "blob1 = 'session_length'")
      }
    ]
  },
  stage_funnel: {
    parts: (ds, d) => [
      {
        kind: 'table', columns: ['Ải', 'Người qua lần đầu', 'So với ải đầu (%)'],
        sql: `SELECT double1 AS stage, ${COUNT} AS v FROM ${ds} ${where(d, "blob1 = 'stage_clear' AND blob3 = '1'")} GROUP BY stage ORDER BY stage ASC LIMIT 500`,
        rows: data => {
          const first = num(data[0]?.v);
          return data.map(r => [num(r.stage), num(r.v), first > 0 ? round((num(r.v) / first) * 100, 1) : 0]);
        }
      }
    ]
  },
  gacha: {
    parts: (ds, d) => [
      { kind: 'series', name: 'Lượt quay', sql: perDay(ds, d, 'SUM(_sample_interval * double1)', "blob1 = 'gacha'") },
      { kind: 'series', name: 'SSR', sql: perDay(ds, d, 'SUM(_sample_interval * double2)', "blob1 = 'gacha'") },
      {
        kind: 'table', columns: ['Banner', 'Lượt quay', 'SSR', 'Tỉ lệ SSR (%)'],
        sql: `SELECT blob3 AS banner, SUM(_sample_interval * double1) AS pulls, SUM(_sample_interval * double2) AS ssr FROM ${ds} ${where(d, "blob1 = 'gacha'")} GROUP BY banner ORDER BY pulls DESC LIMIT 50`,
        rows: data => data.map(r => [String(r.banner ?? ''), num(r.pulls), num(r.ssr), num(r.pulls) > 0 ? round((num(r.ssr) / num(r.pulls)) * 100, 2) : 0])
      }
    ]
  },
  skip_rate: {
    parts: (ds, d) => [
      { kind: 'series', name: 'Bỏ qua', sql: perDay(ds, d, COUNT, "blob1 = 'battle_skip'") },
      { kind: 'series', name: 'Xem hết', sql: perDay(ds, d, COUNT, "blob1 = 'battle_watch_full'") },
      {
        kind: 'table', columns: ['Chế độ', 'Bỏ qua', 'Xem hết', 'Tỉ lệ bỏ qua (%)'],
        // Gộp theo (chế độ, sự kiện) rồi xoay cột ở đây, tránh biểu thức điều kiện trong SUM mà SQL API có thể không nhận.
        sql: `SELECT blob3 AS mode, blob1 AS ev, ${COUNT} AS v FROM ${ds} ${where(d, "blob1 IN ('battle_skip', 'battle_watch_full')")} GROUP BY mode, ev LIMIT 200`,
        rows: data => {
          const by = new Map<string, { s: number; f: number }>();
          for (const r of data) {
            const k = String(r.mode ?? '');
            const e = by.get(k) ?? { s: 0, f: 0 };
            if (r.ev === 'battle_skip') e.s += num(r.v);
            else e.f += num(r.v);
            by.set(k, e);
          }
          return [...by.entries()]
            .sort((a, b) => b[1].s - a[1].s)
            .map(([mode, { s, f }]) => [mode, s, f, s + f > 0 ? round((s / (s + f)) * 100, 1) : 0]);
        }
      }
    ],
    derive: series => [ratio('Tỉ lệ bỏ qua (%)', series[0], [series[1]])]
  },
  clip: {
    parts: (ds, d) => [
      { kind: 'series', name: 'Clip xuất', sql: perDay(ds, d, COUNT, "blob1 = 'clip_export'") },
      {
        kind: 'table', columns: ['Định dạng', 'Đích', 'Số clip', 'Độ dài trung bình (giây)'],
        sql: `SELECT blob3 AS format, blob4 AS target, ${COUNT} AS n, SUM(_sample_interval * double1) / SUM(_sample_interval) AS sec FROM ${ds} ${where(d, "blob1 = 'clip_export'")} GROUP BY format, target ORDER BY n DESC LIMIT 50`,
        rows: data => data.map(r => [String(r.format ?? ''), String(r.target ?? ''), num(r.n), round(num(r.sec), 1)])
      }
    ]
  },
  purchase: {
    parts: (ds, d) => [
      { kind: 'series', name: 'Doanh thu (VND)', sql: perDay(ds, d, 'SUM(_sample_interval * double1)', "blob1 = 'purchase'") },
      { kind: 'series', name: 'Người nạp lần đầu', sql: perDay(ds, d, COUNT, "blob1 = 'purchase' AND blob5 = '1'") }
    ]
  }
};

export const METRIC_NAMES = Object.keys(METRIC_QUERIES);

/** Các câu SQL của một truy vấn (test kiểm câu dựng đúng). null khi tên lạ hoặc dataset sai khuôn. */
export function buildSql(query: string, days: number, dataset: string, server = ''): string[] | null {
  const def = Object.prototype.hasOwnProperty.call(METRIC_QUERIES, query) ? METRIC_QUERIES[query] : undefined;
  if (!def || !DATASET_RE.test(dataset)) return null;
  return def.parts(dataset, days).map(p => withServer(p.sql, server));
}

export type SqlRunner = (sql: string) => Promise<Row[]>;

export class SqlApiError extends Error {}

/** Gọi Analytics Engine SQL API, trả mảng data. Ném SqlApiError khi API báo lỗi. */
export function sqlApiRunner(env: Pick<Env, 'CF_ACCOUNT_ID' | 'CF_ANALYTICS_TOKEN'>, fetchFn: typeof fetch = fetch): SqlRunner {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env.CF_ACCOUNT_ID)}/analytics_engine/sql`;
  return async sql => {
    const res = await fetchFn(url, { method: 'POST', headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN ?? ''}` }, body: `${sql} FORMAT JSON` });
    const text = await res.text();
    if (!res.ok) throw new SqlApiError(`SQL API ${res.status}: ${text.slice(0, 300)}`);
    try {
      const j = JSON.parse(text) as { data?: Row[] };
      return Array.isArray(j.data) ? j.data : [];
    } catch {
      throw new SqlApiError(`SQL API trả không phải JSON: ${text.slice(0, 200)}`);
    }
  };
}

/** Chạy một truy vấn đặt sẵn và dựng MetricsResponse. now để test cố định ngày. */
export async function runMetrics(query: string, days: number, dataset: string, run: SqlRunner, now: number, server = ''): Promise<MetricsResponse | null> {
  const def = Object.prototype.hasOwnProperty.call(METRIC_QUERIES, query) ? METRIC_QUERIES[query] : undefined;
  if (!def || !DATASET_RE.test(dataset)) return null;
  const range = dayRange(days, now);
  const parts = def.parts(dataset, days);
  const results = await Promise.all(parts.map(p => run(withServer(p.sql, server))));
  const series: MetricsSeries[] = [];
  let table: MetricsResponse['table'];
  parts.forEach((p, i) => {
    const data = results[i] ?? [];
    if (p.kind === 'series') {
      const byDay = new Map(data.map(r => [String(r.day), num(r.v)]));
      series.push({ name: p.name, points: range.map(day => ({ day, value: round((byDay.get(day) ?? 0) * (p.scale ?? 1)) })) });
    } else {
      table = { columns: p.columns, rows: p.rows(data) };
    }
  });
  if (def.derive) series.push(...def.derive(series));
  return { query, days, series, ...(table ? { table } : {}) };
}

export const adminMetricsRoutes = new Hono<AppEnv>();

adminMetricsRoutes.get('/admin/metrics/:query', async c => {
  const query = c.req.param('query');
  if (!METRIC_NAMES.includes(query)) return errorJson(c, 404, `Không có truy vấn ${query}. Có: ${METRIC_NAMES.join(', ')}`);
  const env = c.env;
  if (!env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_TOKEN) {
    return errorJson(
      c, 503,
      'Chưa cấu hình số liệu: cần CF_ACCOUNT_ID trong wrangler.toml và secret CF_ANALYTICS_TOKEN (API token quyền Account Analytics Read). Các bước ghi ở đầu apps/api/src/routes/admin-metrics.ts.'
    );
  }
  if (!DATASET_RE.test(env.ANALYTICS_DATASET ?? '')) return errorJson(c, 503, 'ANALYTICS_DATASET trống hoặc sai khuôn');
  try {
    const res = await runMetrics(query, clampDays(c.req.query('days')), env.ANALYTICS_DATASET, sqlApiRunner(env), Date.now(), serverQuery(c));
    return res ? c.json(res) : errorJson(c, 404, 'Không có truy vấn này');
  } catch (e) {
    if (e instanceof SqlApiError) return errorJson(c, 502, e.message);
    throw e;
  }
});
