// Logic việc định kỳ, tách khỏi runtime để test bằng vitest thường (giờ giả, KV giả, hàm chốt giả).
// cron.ts dựng CronDeps từ Env rồi gọi runCron(now, deps) mỗi 05:00 giờ Việt Nam.
// Mỗi lần chạy, với từng ngày game trong lookbackDays ngày trước hôm nay (cũ trước):
//   - chốt Boss thế giới của ngày đó (settleWorldBoss), khóa mốc `wb:<ngày>`;
//   - mỗi bảng có chốt (boardSettles: có kỳ, không phải forever, không tắt settle): kỳ chứa ngày đó khác kỳ hiện tại thì chốt kỳ
//     đó (settleBoard), khóa mốc `board:<bảng>:<kỳ>`. Ngày thường chỉ đổi kỳ bảng boss; thứ Hai đổi tuần nên chốt thêm gate. Bảng
//     arena điểm cũ không chốt (bậc thang trả thưởng mùa riêng, boards.json settle false).
// Làm xong một việc mới ghi mốc vào KV (`cron:done:<khóa>`), nên chạy trễ, chạy lại hay bỏ lỡ vài ngày vẫn làm đúng một lần.
// Việc lỗi hoặc thiếu hàm (task khác chưa cấp) không ghi mốc: lần chạy sau còn trong lookbackDays sẽ làm lại.
// Việc chốt chạy cho từng cụm đang mở (deps.worlds, cron.ts gom từ sổ máy chủ). Khóa mốc của cụm Alpha ('') giữ như cũ
// (`wb:<ngày>`, `board:<bảng>:<kỳ>`), cụm khác thêm tiền tố như tên DO (`<cụm>/wb:<ngày>`, `<cụm>/board:<bảng>:<kỳ>`), nên xóa sạch
// một cụm chỉ cần xóa các khóa `cron:done:<cụm>/`.
// Thêm hai việc không cần mốc vì làm lại vô hại: dọn phiên auth hết hạn trong D1, ghi `live:events` (sự kiện đang chạy theo lịch
// trong data) trừ khi admin đã đặt tay cho tuần này (`manual: true`).
// Mỗi lần ghi lại `live:events` giữ `banners` (đè lịch Banner Tuần) và `off` (tắt sự kiện tuần) do admin đặt qua
// PUT /v1/admin/live/weekly, bỏ các tuần đã qua; danh sách events tính trên lịch đã áp off nên sự kiện bị tắt không nằm trong đó.
// Giữ thêm `seasons` (đè chủ đề mùa, bỏ mùa đã qua) và `holidaysOff` (bản lễ tắt, bỏ bản đã kết thúc) do admin đặt qua
// PUT /v1/admin/live/seasons; danh sách events bỏ các bản lễ bị tắt.
// Giữ nguyên `defs` (sự kiện admin tạo qua PUT /v1/admin/live/defs) ở mọi lần ghi lại; danh sách events tính cả các def
// hợp lệ. Bản đặt tay có `until` (thứ Hai) được giữ tới hết tuần until thay vì chỉ tuần week. Chốt Đua Top của sự kiện
// (deps.settleEvents) chạy mỗi lần, hàm tự bỏ lượt đã chốt.
// Giữ `release` (đè ngày ra mắt nội dung), `patches` (sửa thưởng lượt sắp chạy), `reviews` (đã soát) ở mọi lần ghi lại;
// bỏ patch của lượt đã bắt đầu quá LIVE_REVIEW_KEEP_DAYS ngày và dấu soát cũ hơn chừng đó (keepLiveReview).
import { activeEvents, dayKey, validateLiveDefs, weekKey } from '@nxt/core';
import type { EventDef } from '@nxt/data';
import type { GameContent, LiveEvents } from '@nxt/core';
import { BOARD_IDS, boardSettles, contentSeasonAt } from '@nxt/data';
import type { BoardId } from '@nxt/data';
import { worldName } from '../names';

export const DAY_MS = 86_400_000;
/** Số ngày nhìn lại để bù lần chạy bị lỡ. */
export const CRON_LOOKBACK_DAYS = 3;
export const CRON_MARK_PREFIX = 'cron:done:';
/** Mốc tự xóa sau 120 ngày (lâu hơn mọi lookback). */
export const CRON_MARK_TTL = 120 * 24 * 3600;
export const LIVE_EVENTS_KEY = 'live:events';

/** Phần KV cron dùng (khớp KVNamespace, test dùng Map). */
export interface CronKv {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

/** Giá trị khóa `live:events` (kiểu ở @nxt/core net-admin.ts). Admin sửa tay thì manual: true, cron không ghi đè trong tuần đó. */
export type { LiveEvents };

export interface CronDeps {
  content: GameContent;
  kv: CronKv;
  /** Khóa kỳ của bảng tại thời điểm t (names.ts boardPeriod). */
  period: (board: BoardId, t: number) => string;
  /** Chốt bảng một kỳ của cụm worldId: gửi thư thưởng theo hạng, khóa bảng (api-leaderboard). Thiếu thì bỏ qua có log. */
  settleBoard?: (board: BoardId, period: string, worldId: string) => Promise<unknown>;
  /** Chốt Boss thế giới của ngày game trong cụm worldId (api-world-boss). Thiếu thì bỏ qua có log. */
  settleWorldBoss?: (day: string, worldId: string) => Promise<unknown>;
  /** Các cụm đang mở (Alpha là ''). Thiếu thì chỉ cụm Alpha. */
  worlds?: readonly string[];
  /** Xóa phiên auth hết hạn trước now, trả số dòng đã xóa. */
  purgeAuth?: (now: number) => Promise<number>;
  /**
   * Chốt bảng Đua Top của các lượt sự kiện đã hết và gửi thư thưởng (settleEventBoards của api-board-boss). Hàm tự nhớ
   * lượt đã chốt nên gọi mỗi lần chạy. Thiếu thì bỏ qua có log.
   */
  settleEvents?: (now: number) => Promise<unknown>;
  lookbackDays?: number;
  log: (msg: string) => void;
}

export interface CronReport {
  /** Ngày game lúc chạy. */
  day: string;
  done: string[];
  /** Đã có mốc từ lần trước. */
  skipped: string[];
  /** Thiếu hàm của task khác. */
  missing: string[];
  failed: string[];
  purged: number;
  events: 'written' | 'manual' | 'failed';
}

export interface SettleJob {
  /** Khóa mốc (không gồm CRON_MARK_PREFIX): worldName(cụm, `wb:<ngày>` hay `board:<bảng>:<kỳ>`). */
  key: string;
  kind: 'wb' | 'board';
  board?: BoardId;
  arg: string;
  worldId: string;
}

/** Danh sách việc chốt (khóa mốc kèm cách làm) cho lần chạy tại now, mỗi cụm một lượt (cụm theo thứ tự deps.worlds), cũ trước, không trùng. */
export function settleJobs(now: number, deps: Pick<CronDeps, 'content' | 'period' | 'lookbackDays' | 'worlds'>): SettleJob[] {
  const worlds = deps.worlds?.length ? [...new Set(deps.worlds)] : [''];
  return worlds.flatMap(w => worldJobs(now, deps, w));
}

function worldJobs(now: number, deps: Pick<CronDeps, 'content' | 'period' | 'lookbackDays'>, worldId: string): SettleJob[] {
  const daily = deps.content.economy.daily;
  const back = Math.max(1, deps.lookbackDays ?? CRON_LOOKBACK_DAYS);
  const boards = BOARD_IDS.filter(b => boardSettles(b));
  const current = new Map(boards.map(b => [b, deps.period(b, now)]));
  const out: SettleJob[] = [];
  const seen = new Set<string>();
  const push = (j: SettleJob) => { if (!seen.has(j.key)) { seen.add(j.key); out.push(j); } };
  for (let d = back; d >= 1; d--) {
    const t = now - d * DAY_MS;
    const day = dayKey(t, daily);
    push({ key: worldName(worldId, `wb:${day}`), kind: 'wb', arg: day, worldId });
    for (const b of boards) {
      const p = deps.period(b, t);
      if (p !== current.get(b)) push({ key: worldName(worldId, `board:${b}:${p}`), kind: 'board', board: b, arg: p, worldId });
    }
  }
  return out;
}

export async function runCron(now: number, deps: CronDeps): Promise<CronReport> {
  const { kv, log } = deps;
  const rep: CronReport = { day: dayKey(now, deps.content.economy.daily), done: [], skipped: [], missing: [], failed: [], purged: 0, events: 'written' };

  for (const job of settleJobs(now, deps)) {
    const mark = CRON_MARK_PREFIX + job.key;
    try {
      if (await kv.get(mark)) { rep.skipped.push(job.key); continue; }
      const fn = job.kind === 'wb' ? deps.settleWorldBoss : deps.settleBoard;
      if (!fn) {
        rep.missing.push(job.key);
        log(`cron: bỏ qua ${job.key}, chưa có ${job.kind === 'wb' ? 'settleWorldBoss' : 'settleBoard'}`);
        continue;
      }
      if (job.kind === 'wb') await deps.settleWorldBoss!(job.arg, job.worldId);
      else await deps.settleBoard!(job.board!, job.arg, job.worldId);
      await kv.put(mark, String(now), { expirationTtl: CRON_MARK_TTL });
      rep.done.push(job.key);
    } catch (e) {
      rep.failed.push(job.key);
      log(`cron: ${job.key} lỗi: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (deps.settleEvents) {
    try {
      await deps.settleEvents(now);
      rep.done.push('event-boards');
    } catch (e) {
      rep.failed.push('event-boards');
      log(`cron: chốt Đua Top sự kiện lỗi: ${e instanceof Error ? e.message : String(e)}`);
    }
  } else {
    log('cron: bỏ qua chốt Đua Top sự kiện, chưa có settleEvents');
  }

  if (deps.purgeAuth) {
    try { rep.purged = await deps.purgeAuth(now); }
    catch (e) { rep.failed.push('auth'); log(`cron: dọn phiên lỗi: ${e instanceof Error ? e.message : String(e)}`); }
  }

  try { rep.events = await writeLiveEvents(now, deps); }
  catch (e) { rep.events = 'failed'; rep.failed.push('events'); log(`cron: ghi ${LIVE_EVENTS_KEY} lỗi: ${e instanceof Error ? e.message : String(e)}`); }

  log(`cron ${rep.day}: xong ${rep.done.length}, đã có ${rep.skipped.length}, thiếu hàm ${rep.missing.length}, lỗi ${rep.failed.length}, xóa ${rep.purged} phiên, sự kiện ${rep.events}`);
  return rep;
}

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Phần Banner Tuần (banners) và tắt sự kiện tuần (off) của bản live:events cur còn dùng từ tuần week trở đi (bỏ tuần đã qua). */
export function keepLiveWeekly(cur: Partial<LiveEvents> | null | undefined, week: string): Pick<LiveEvents, 'banners' | 'off'> {
  const future = <T>(m: Record<string, T> | undefined): Record<string, T> | null => {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
    const kept = Object.fromEntries(Object.entries(m).filter(([k]) => WEEK_RE.test(k) && k >= week));
    return Object.keys(kept).length > 0 ? kept : null;
  };
  const out: Pick<LiveEvents, 'banners' | 'off'> = {};
  const banners = future(cur?.banners);
  const off = future(cur?.off);
  if (banners) out.banners = banners;
  if (off) out.off = off;
  return out;
}

/**
 * Phần đè chủ đề mùa (seasons) và bản lễ tắt (holidaysOff) của bản live:events cur còn dùng tại now: bỏ mùa đã qua (số mùa nhỏ hơn
 * mùa nội dung hiện tại) và chủ đề lạ, bỏ bản lễ không còn trong nội dung hoặc đã kết thúc.
 */
export function keepLiveSeasons(cur: Partial<LiveEvents> | null | undefined, now: number, content: GameContent): Pick<LiveEvents, 'seasons' | 'holidaysOff'> {
  const out: Pick<LiveEvents, 'seasons' | 'holidaysOff'> = {};
  const seasons = cur?.seasons;
  if (seasons && typeof seasons === 'object' && !Array.isArray(seasons)) {
    const curN = contentSeasonAt(now, content.season);
    const themes = new Set(content.season.themes.map(t => t.id));
    const kept = Object.entries(seasons)
      .filter(([k, v]) => /^\d+$/.test(k) && Number(k) >= curN && typeof v === 'string' && themes.has(v))
      .sort(([a], [b]) => Number(a) - Number(b));
    if (kept.length > 0) out.seasons = Object.fromEntries(kept);
  }
  if (Array.isArray(cur?.holidaysOff)) {
    const live = new Set(content.events.events.filter(e => e.holiday && e.end && Date.parse(e.end) > now).map(e => e.id));
    const kept = [...new Set(cur.holidaysOff)].filter(id => live.has(id)).sort();
    if (kept.length > 0) out.holidaysOff = kept;
  }
  return out;
}

/** Sự kiện admin tạo (defs) của bản live:events cur, giữ nguyên (đã kiểm khi ghi qua PUT /v1/admin/live/defs). */
export function keepLiveDefs(cur: Partial<LiveEvents> | null | undefined): Pick<LiveEvents, 'defs'> {
  const defs = cur?.defs;
  if (!Array.isArray(defs)) return {};
  const kept = defs.filter((d): d is EventDef => !!d && typeof d === 'object' && typeof (d as EventDef).id === 'string');
  return kept.length > 0 ? { defs: kept } : {};
}

/** Patch của lượt đã bắt đầu quá chừng này ngày, dấu soát cũ hơn chừng này ngày thì bỏ khi ghi lại live:events. */
export const LIVE_REVIEW_KEEP_DAYS = 90;
const RELEASE_KEY_RE = /^(hero|chapter|skin|product):[A-Za-z0-9_]{1,64}$/;
const RUN_DAY_RE = /^([a-z0-9_]{1,64})@(\d{4}-\d{2}-\d{2})$/;

/** Mốc ms bắt đầu ngày game day (YYYY-MM-DD) theo giờ reset, khớp dayStart của core reducers/events.ts. */
export function gameDayStartMs(day: string, content: GameContent): number {
  const { utcOffsetHours, resetHour } = content.economy.daily;
  return Date.parse(`${day}T00:00:00Z`) - (utcOffsetHours - resetHour) * 3_600_000;
}

/**
 * Mốc bắt đầu của lượt có khóa patch key: `<id>@<thứ Hai>` là lượt sự kiện tuần (đầu ngày game thứ Hai
 * đó); `<id>` là sự kiện cố định hay bản lễ (start của def trong content hoặc defs admin tạo). Không tìm được thì null.
 */
export function patchRunStart(key: string, content: GameContent, defs: readonly EventDef[] = []): number | null {
  const m = RUN_DAY_RE.exec(key);
  if (m) {
    const t = gameDayStartMs(m[2]!, content);
    return Number.isFinite(t) ? t : null;
  }
  const def = content.events.events.find(e => e.id === key) ?? defs.find(e => e.id === key);
  if (!def?.start) return null;
  const t = Date.parse(def.start);
  return Number.isFinite(t) ? t : null;
}

/**
 * Phần đè ngày ra mắt (release), sửa thưởng (patches), dấu đã soát (reviews) của bản live:events cur còn dùng tại now.
 * release giữ mọi khóa `<loại>:<id>` có ISO đọc được (đè đã qua vẫn phải giữ, bỏ đi là nội dung về ngày của dữ liệu); patches bỏ
 * lượt đã bắt đầu quá LIVE_REVIEW_KEEP_DAYS ngày (lượt không rõ ngày thì giữ); reviews bỏ dấu cũ hơn chừng đó. Đã kiểm khi ghi qua
 * route admin nên ở đây chỉ lọc dạng.
 */
export function keepLiveReview(cur: Partial<LiveEvents> | null | undefined, now: number, content: GameContent): Pick<LiveEvents, 'release' | 'patches' | 'reviews'> {
  const out: Pick<LiveEvents, 'release' | 'patches' | 'reviews'> = {};
  const isMap = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
  const cutoff = now - LIVE_REVIEW_KEEP_DAYS * DAY_MS;
  if (isMap(cur?.release)) {
    const kept = Object.entries(cur.release)
      .filter((e): e is [string, string] => RELEASE_KEY_RE.test(e[0]) && typeof e[1] === 'string' && Number.isFinite(Date.parse(e[1])))
      .sort(([a], [b]) => (a < b ? -1 : 1));
    if (kept.length > 0) out.release = Object.fromEntries(kept);
  }
  if (isMap(cur?.patches)) {
    const defs = Array.isArray(cur.defs) ? cur.defs : [];
    const kept = Object.entries(cur.patches).filter(([k, v]) => {
      if (!isMap(v)) return false;
      const start = patchRunStart(k, content, defs);
      return start === null || start >= cutoff;
    });
    if (kept.length > 0) out.patches = Object.fromEntries(kept) as LiveEvents['patches'];
  }
  if (isMap(cur?.reviews)) {
    const kept = Object.entries(cur.reviews).filter(
      (e): e is [string, { by: string; at: number }] =>
        isMap(e[1]) && typeof e[1]['by'] === 'string' && typeof e[1]['at'] === 'number' && e[1]['at'] >= cutoff
    );
    if (kept.length > 0) out.reviews = Object.fromEntries(kept);
  }
  return out;
}

/** Hạn until (thứ Hai YYYY-MM-DD) của bản đặt tay cur; không có, hỏng hay bản không manual thì rỗng. */
export function keepLiveUntil(cur: Partial<LiveEvents> | null | undefined): Pick<LiveEvents, 'until'> {
  return cur?.manual === true && typeof cur.until === 'string' && WEEK_RE.test(cur.until) ? { until: cur.until } : {};
}

/** Bản đặt tay cur còn giữ ở tuần week: đúng tuần week, hoặc week chưa qua tuần until. */
export function manualHolds(cur: Partial<LiveEvents> | null | undefined, week: string): boolean {
  if (cur?.manual !== true) return false;
  if (cur.week === week) return true;
  const until = keepLiveUntil(cur).until;
  return !!until && typeof cur.week === 'string' && cur.week <= week && week <= until;
}

/**
 * Def hợp lệ từng bản (validateLiveDefs của core) và id chưa có trong content: dùng để tính danh sách events của live:events. Không
 * đổi defs đã lưu, chỉ để lịch admin xem thấy sự kiện admin tạo đang chạy.
 */
function usableDefs(defs: readonly EventDef[] | undefined, content: GameContent): EventDef[] {
  if (!defs?.length) return [];
  const known = new Set(content.events.events.map(e => e.id));
  const out: EventDef[] = [];
  for (const d of defs) {
    if (known.has(d.id)) continue;
    try {
      if (validateLiveDefs([d], content).length > 0) continue;
    } catch {
      continue;
    }
    known.add(d.id);
    out.push(d);
  }
  return out;
}

/** Đọc live:events trong KV; không có hay hỏng thì null. */
export async function readLiveEventsKv(kv: Pick<CronKv, 'get'>): Promise<Partial<LiveEvents> | null> {
  const raw = await kv.get(LIVE_EVENTS_KEY);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Partial<LiveEvents>) : null;
  } catch {
    return null;
  }
}

/**
 * Bản live:events theo lịch data tại now (không manual), giữ phần tuần (banners, off) và phần mùa (seasons, holidaysOff) của weekly;
 * events tính trên lịch đã áp off và bỏ bản lễ bị tắt. giữ defs giữ release, patches, reviews.
 */
export function liveEventsFromData(now: number, content: GameContent, weekly: Partial<LiveEvents> | null = null): LiveEvents {
  const week = weekKey(now, content.economy.daily);
  const kept = keepLiveWeekly(weekly, week);
  const season = keepLiveSeasons(weekly, now, content);
  const offHoliday = new Set(season.holidaysOff ?? []);
  const defs = keepLiveDefs(weekly);
  const review = keepLiveReview(weekly, now, content);
  // Chỉ off ảnh hưởng danh sách sự kiện; đặt thẳng (kể cả rỗng) để content đã áp live cũ trong isolate không để lại off cũ.
  const base = content.events.events.filter(e => !offHoliday.has(e.id));
  const shape = (extra: EventDef[]): GameContent => ({ ...content, events: { ...content.events, off: kept.off ?? {}, events: [...base, ...extra] } });
  const list = (c: GameContent) => activeEvents(now, c).map(e => ({ id: e.def.id, run: e.run, startAt: e.startAt, endAt: e.endAt }));
  let events: LiveEvents['events'];
  try {
    events = list(shape(usableDefs(defs.defs, content)));
  } catch {
    // Def lạ làm hỏng lịch thì tính như không có def (defs vẫn giữ nguyên trong KV).
    events = list(shape([]));
  }
  return { week, events, at: now, ...kept, ...season, ...defs, ...review };
}

/**
 * Ghi sự kiện đang chạy theo lịch vào KV; admin đã đặt tay cho đúng tuần này thì giữ nguyên, trừ khi force (POST
 * /v1/admin/live/events/reset). Banners, off của bản cũ được giữ, bỏ tuần đã qua. Seasons, holidaysOff cũng
 * giữ (bỏ mùa đã qua, bản lễ đã kết thúc). Defs giữ nguyên; bản đặt tay có until giữ tới hết tuần until.:
 * release, patches, reviews giữ (keepLiveReview).
 */
export async function writeLiveEvents(now: number, deps: Pick<CronDeps, 'content' | 'kv'>, force = false): Promise<'written' | 'manual'> {
  const week = weekKey(now, deps.content.economy.daily);
  const cur = await readLiveEventsKv(deps.kv);
  if (!force && manualHolds(cur, week)) return 'manual';
  await deps.kv.put(LIVE_EVENTS_KEY, JSON.stringify(liveEventsFromData(now, deps.content, cur)));
  return 'written';
}
