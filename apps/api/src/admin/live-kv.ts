// Cờ tính năng và lịch sự kiện trong KV. Khóa `live:events` cron ghi theo lịch mỗi ngày (cron/run.ts writeLiveEvents,
// giữ nguyên khi admin đặt manual cho tuần đó), `live:flags` chỉ admin ghi. GET /v1/live công khai đọc qua readLiveConfig có cache.
// `live:events` mang thêm banners (đè Banner Tuần) và off (tắt sự kiện tuần), chỉ putLiveWeekly sửa; putLiveEvents,
// resetLiveEvents và cron giữ hai trường này (bỏ tuần đã qua).
// Thêm seasons (đè chủ đề mùa) và holidaysOff (bản lễ tắt), chỉ putLiveSeasons sửa; các đường ghi khác giữ nguyên (bỏ mùa
// đã qua, bản lễ đã kết thúc).
// Thêm defs (sự kiện admin tạo, chỉ putLiveDefs sửa, mọi đường ghi khác giữ nguyên) và until (hạn giữ bản đặt tay, putLiveEvents
// nhận, putLiveWeekly và putLiveSeasons giữ). checkLiveEvents của core chưa giữ hai trường này nên đọc ghi ở đây lấy thẳng từ JSON.
// Thêm release (đè ngày ra mắt, putLiveRelease), patches (sửa thưởng lượt sắp chạy, putLivePatch),
// reviews (đã soát, postLiveReview); mọi đường ghi khác giữ ba trường này (keepLiveReview của cron/run.ts). upcomingLiveItems đọc
// danh sách tự chạy N ngày tới bằng upcomingLive của core.
import {
  activeEvents, addWeeks, applyLiveEvents, checkLiveEvents, checkLiveFlags, dayKey, LIVE_MAX_EVENTS, LIVE_SEASONS_AHEAD, upcomingLive,
  validateLiveDefs, validateLivePatch, weekKey
} from '@nxt/core';
import type { EventPatch, GameContent, LiveConfig, LiveEvents, LiveFlag, UpcomingLiveItem } from '@nxt/core';
import { contentSeasonAt, onlineAdmin, RELEASE_KINDS, skinDef } from '@nxt/data';
import type { ReleaseKind } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import type { Env } from '../env';
import { KV_CONTENT_VERSION } from '../content-keys';
import {
  gameDayStartMs, keepLiveDefs, keepLiveReview, keepLiveSeasons, keepLiveUntil, keepLiveWeekly, LIVE_EVENTS_KEY, liveEventsFromData,
  patchRunStart, readLiveEventsKv, writeLiveEvents
} from '../cron/run';
import { bad, bundledContent } from './validate';

export { LIVE_EVENTS_KEY };
export const LIVE_FLAGS_KEY = 'live:flags';

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Đọc ba khóa KV; cached thì dùng cacheTtl của KV (route công khai), admin đọc bản mới nhất. Giá trị hỏng coi như chưa có. */
export async function readLiveConfig(env: Env, cached: boolean, now = Date.now()): Promise<LiveConfig> {
  const opts = cached ? { cacheTtl: Math.max(30, onlineAdmin.liveCacheSec) } : undefined;
  const [flagsRaw, eventsRaw, content] = await Promise.all([
    env.CONTENT.get(LIVE_FLAGS_KEY, opts),
    env.CONTENT.get(LIVE_EVENTS_KEY, opts),
    env.CONTENT.get(KV_CONTENT_VERSION, opts)
  ]);
  const flags = checkLiveFlags(parseJson(flagsRaw));
  const eventsJson = parseJson(eventsRaw) as Partial<LiveEvents> | null;
  const events = checkLiveEvents(eventsJson);
  // checkLiveEvents bỏ defs, until; gắn lại từ JSON để game và PlayerActor áp bằng applyLiveEvents. Release,
  // patches cũng gắn lại; reviews (email người soát) chỉ trả cho admin (cached false), route công khai không lộ.
  let value: LiveEvents | null = null;
  if (events.ok) {
    const { reviews, ...review } = keepLiveReview(eventsJson, now, bundledContent());
    value = { ...events.value, ...keepLiveUntil(eventsJson), ...keepLiveDefs(eventsJson), ...review, ...(!cached && reviews ? { reviews } : {}) };
  }
  return { flags: flags.ok ? flags.value : {}, events: value, content: content ?? '', at: now };
}

/**
 * Admin đặt tay lịch tuần: kiểm id có trong nội dung, điền run theo khóa lượt của core, đặt manual. Banners, off chỉ
 * sửa qua PUT /v1/admin/live/weekly, ở đây giữ bản đang có trong KV (bỏ tuần đã qua), không lấy từ thân.
 */
export async function putLiveEvents(env: Env, raw: unknown, now = Date.now()): Promise<LiveEvents> {
  const r = checkLiveEvents(raw);
  if (!r.ok) bad(r.error);
  const content = bundledContent();
  const daily = content.economy.daily;
  const stored = await readLiveEventsKv(env.CONTENT);
  const defs = keepLiveDefs(stored);
  // Sự kiện admin tạo (defs) cũng đặt tay được như sự kiện trong dữ liệu.
  const known = new Set([...content.events.events.map(e => e.id), ...(defs.defs ?? []).map(d => d.id)]);
  for (const e of r.value.events) if (!known.has(e.id)) bad(`Không có sự kiện ${e.id}`);
  const until = checkUntil((raw as Record<string, unknown>)['until'], r.value.week, weekKey(now, daily));
  const value: LiveEvents = {
    week: r.value.week,
    events: r.value.events.map(e => ({ ...e, run: `${e.id}@${dayKey(e.startAt, daily)}` })),
    at: now,
    manual: true,
    ...(until ? { until } : {}),
    ...keepLiveWeekly(stored, weekKey(now, daily)),
    ...keepLiveSeasons(stored, now, content),
    ...defs,
    ...keepLiveReview(stored, now, content)
  };
  await env.CONTENT.put(LIVE_EVENTS_KEY, JSON.stringify(value));
  return value;
}

/** Bỏ bản đặt tay: ghi lại lịch theo data cho tuần hiện tại (như cron), giữ banners, off. */
export async function resetLiveEvents(env: Env, now = Date.now()): Promise<void> {
  await writeLiveEvents(now, { content: bundledContent(), kv: env.CONTENT }, true);
}

/** Bản đặt tay giữ được tối đa tới thứ Hai này sau tuần hiện tại (until không quá 8 tuần tới). */
export const LIVE_UNTIL_WEEKS = 8;

/**
 * until của thân PUT /v1/admin/live/events: không ghi (undefined, null, chuỗi rỗng) là chỉ giữ tuần week. Có thì phải là thứ Hai
 * YYYY-MM-DD, không trước tuần week và tuần hiện tại cur, không quá LIVE_UNTIL_WEEKS tuần sau cur.
 */
export function checkUntil(raw: unknown, week: string, cur: string): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string' || !WEEK_RE.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) bad('until phải là ngày YYYY-MM-DD');
  if (new Date(`${raw}T00:00:00Z`).getUTCDay() !== 1) bad(`until ${raw} phải là thứ Hai`);
  if (raw < week) bad(`until ${raw} trước tuần đặt tay ${week}`);
  if (raw < cur) bad(`until ${raw} đã qua (tuần này là ${cur})`);
  const last = addWeeks(cur, LIVE_UNTIL_WEEKS);
  if (raw > last) bad(`until ${raw} xa quá, chỉ giữ được tới ${last} (${LIVE_UNTIL_WEEKS} tuần tới)`);
  return raw;
}

/** Số tuần admin được đè trước, tính cả tuần hiện tại (khớp LIVE_MAX_WEEKS của checkLiveEvents). */
export const LIVE_WEEKLY_WEEKS = 26;
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Khóa tuần của thân PUT /v1/admin/live/weekly: thứ Hai YYYY-MM-DD từ tuần hiện tại tới LIVE_WEEKLY_WEEKS - 1 tuần sau. */
function checkWeek(week: string, cur: string, last: string): void {
  if (!WEEK_RE.test(week) || Number.isNaN(Date.parse(`${week}T00:00:00Z`))) bad(`Tuần ${week} phải là ngày YYYY-MM-DD`);
  if (new Date(`${week}T00:00:00Z`).getUTCDay() !== 1) bad(`Tuần ${week} phải là thứ Hai`);
  if (week < cur) bad(`Tuần ${week} đã qua (tuần này là ${cur})`);
  if (week > last) bad(`Tuần ${week} xa quá, chỉ đặt được tới ${last} (${LIVE_WEEKLY_WEEKS} tuần)`);
}

function weekMap(raw: unknown, field: string): Record<string, unknown> {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) bad(`${field} phải là object tuần -> giá trị`);
  return raw as Record<string, unknown>;
}

/**
 * PUT /v1/admin/live/weekly (thân LiveWeeklyBody): đè lịch Banner Tuần, tắt sự kiện tuần theo từng tuần. Kiểm:
 *   - khóa là thứ Hai trong LIVE_WEEKLY_WEEKS tuần kể từ tuần hiện tại;
 *   - banners: { ur, ssr } với ur là tướng bậc UR, ssr là tướng bậc SSR có trong dữ liệu; null là bỏ đè tuần đó;
 *   - off: id sự kiện có thật và là sự kiện tuần (lớp cố định repeat weekly hoặc ô vòng xoay); mảng rỗng là bật lại hết.
 * Tuần không ghi giữ nguyên; tuần đã qua bị bỏ. Ghi vào live:events, giữ week, events, manual cũ; bản không manual thì tính lại
 * events theo lịch data đã áp off (như cron). KV chưa có thì dựng từ lịch data.
 */
export async function putLiveWeekly(env: Env, raw: unknown, now = Date.now()): Promise<{ value: LiveEvents; changed: string[] }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('Thân yêu cầu phải là object { banners?, off? }');
  const body = raw as Record<string, unknown>;
  const content = bundledContent();
  const cur = weekKey(now, content.economy.daily);
  const last = addWeeks(cur, LIVE_WEEKLY_WEEKS - 1);
  const stored = await readLiveEventsKv(env.CONTENT);
  const kept = keepLiveWeekly(stored, cur);
  const banners: Record<string, { ur: string; ssr: string }> = { ...(kept.banners ?? {}) };
  const off: Record<string, string[]> = { ...(kept.off ?? {}) };
  const changed: string[] = [];
  const heroOk = (id: unknown, rarity: 'UR' | 'SSR'): id is string =>
    typeof id === 'string' && content.sim.heroes[id]?.rarity === rarity && content.heroOrder.includes(id);

  for (const [week, slot] of Object.entries(weekMap(body['banners'], 'banners'))) {
    checkWeek(week, cur, last);
    changed.push(`banners:${week}`);
    if (slot === null) { delete banners[week]; continue; }
    if (!slot || typeof slot !== 'object' || Array.isArray(slot)) bad(`banners.${week} phải là { ur, ssr } hoặc null`);
    const { ur, ssr } = slot as Record<string, unknown>;
    if (!heroOk(ur, 'UR')) bad(`banners.${week}: ${String(ur)} không phải tướng UR`);
    if (!heroOk(ssr, 'SSR')) bad(`banners.${week}: ${String(ssr)} không phải tướng SSR`);
    banners[week] = { ur, ssr };
  }

  const weeklyIds = new Set([
    ...content.events.events.filter(e => e.repeat === 'weekly').map(e => e.id),
    ...content.events.weekly.rotation
  ]);
  const known = new Set(content.events.events.map(e => e.id));
  for (const [week, ids] of Object.entries(weekMap(body['off'], 'off'))) {
    checkWeek(week, cur, last);
    changed.push(`off:${week}`);
    if (!Array.isArray(ids)) bad(`off.${week} phải là danh sách id sự kiện`);
    for (const id of ids as unknown[]) {
      if (typeof id !== 'string' || !known.has(id)) bad(`off.${week}: không có sự kiện ${String(id)}`);
      if (!weeklyIds.has(id)) bad(`off.${week}: ${id} không phải sự kiện tuần`);
    }
    const list = [...new Set(ids as string[])];
    if (list.length === 0) delete off[week];
    else off[week] = list;
  }
  if (changed.length === 0) bad('Thân cần banners hoặc off có ít nhất một tuần');

  const weekly: Pick<LiveEvents, 'banners' | 'off'> = {};
  if (Object.keys(banners).length > 0) weekly.banners = sortWeeks(banners);
  if (Object.keys(off).length > 0) weekly.off = sortWeeks(off);
  const base = stored ? checkLiveEvents(stored) : null;
  let value: LiveEvents;
  if (base?.ok && base.value.manual === true) {
    // Bản admin đặt tay: giữ nguyên week, events, at, manual, until; chỉ thay phần tuần.
    const { week, events, at, manual } = base.value;
    value = {
      week, events, at, manual, ...keepLiveUntil(stored), ...weekly, ...keepLiveSeasons(stored, now, content), ...keepLiveDefs(stored),
      ...keepLiveReview(stored, now, content)
    };
  } else {
    value = liveEventsFromData(now, content, {
      seasons: stored?.seasons, holidaysOff: stored?.holidaysOff, defs: stored?.defs, ...keepLiveReview(stored, now, content), ...weekly
    });
  }
  await env.CONTENT.put(LIVE_EVENTS_KEY, JSON.stringify(value));
  return { value, changed };
}

/**
 * PUT /v1/admin/live/seasons (thân LiveSeasonsBody): đè chủ đề mùa nội dung, tắt hoặc bật lại bản lễ. Kiểm:
 *   - seasons: khóa là số nguyên từ mùa hiện tại tới LIVE_SEASONS_AHEAD mùa sau (không đè mùa đã qua), giá trị là id chủ đề có trong
 *     content.season.themes, null là bỏ đè;
 *   - holidaysOff.add, remove: id bản lễ có thật (def.holiday); add thì bản đó chưa kết thúc. Một id không được vừa add vừa remove.
 * Mùa, bản không ghi giữ nguyên; mùa đã qua, bản lễ đã kết thúc bị bỏ. Ghi vào live:events: bản manual giữ week, events, at, manual;
 * bản không manual tính lại events theo lịch data (bỏ bản lễ tắt) như cron; banners, off giữ nguyên.
 */
export async function putLiveSeasons(env: Env, raw: unknown, now = Date.now()): Promise<{ value: LiveEvents; changed: string[] }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('Thân yêu cầu phải là object { seasons?, holidaysOff? }');
  const body = raw as Record<string, unknown>;
  const content = bundledContent();
  const stored = await readLiveEventsKv(env.CONTENT);
  const kept = keepLiveSeasons(stored, now, content);
  const seasons: Record<string, string> = { ...(kept.seasons ?? {}) };
  const off = new Set(kept.holidaysOff ?? []);
  const changed: string[] = [];

  const sRaw = body['seasons'];
  if (sRaw !== undefined && sRaw !== null) {
    if (typeof sRaw !== 'object' || Array.isArray(sRaw)) bad('seasons phải là object số mùa -> id chủ đề');
    const cur = Math.max(1, contentSeasonAt(now, content.season));
    const last = cur + LIVE_SEASONS_AHEAD;
    const themes = new Set(content.season.themes.map(t => t.id));
    for (const [k, theme] of Object.entries(sRaw as Record<string, unknown>)) {
      if (!/^\d{1,4}$/.test(k)) bad(`Mùa ${k} phải là số nguyên`);
      const n = Number(k);
      if (n < cur) bad(`Mùa ${n} đã qua (mùa này là ${cur})`);
      if (n > last) bad(`Mùa ${n} xa quá, chỉ đặt được tới mùa ${last}`);
      changed.push(`mùa ${n}`);
      if (theme === null) { delete seasons[String(n)]; continue; }
      if (typeof theme !== 'string' || !themes.has(theme)) bad(`Mùa ${n}: không có chủ đề ${String(theme)}`);
      seasons[String(n)] = theme;
    }
  }

  const hRaw = body['holidaysOff'];
  if (hRaw !== undefined && hRaw !== null) {
    if (typeof hRaw !== 'object' || Array.isArray(hRaw)) bad('holidaysOff phải là object { add?, remove? }');
    const h = hRaw as Record<string, unknown>;
    const list = (field: 'add' | 'remove'): string[] => {
      const v = h[field];
      if (v === undefined || v === null) return [];
      if (!Array.isArray(v)) bad(`holidaysOff.${field} phải là danh sách id bản lễ`);
      return v as string[];
    };
    const add = list('add');
    const remove = list('remove');
    const defs = new Map(content.events.events.filter(e => e.holiday).map(e => [e.id, e]));
    for (const id of [...add, ...remove]) {
      if (typeof id !== 'string' || !defs.has(id)) bad(`Không có bản lễ ${String(id)}`);
    }
    for (const id of add) {
      if (remove.includes(id)) bad(`Bản lễ ${id} không được vừa tắt vừa bật`);
      const end = defs.get(id)!.end;
      if (end && Date.parse(end) <= now) bad(`Bản lễ ${id} đã kết thúc`);
      off.add(id);
      changed.push(`tắt ${id}`);
    }
    for (const id of remove) {
      off.delete(id);
      changed.push(`bật ${id}`);
    }
  }
  if (changed.length === 0) bad('Thân cần seasons hoặc holidaysOff có ít nhất một mục');

  const part: Pick<LiveEvents, 'seasons' | 'holidaysOff'> = {};
  if (Object.keys(seasons).length > 0) part.seasons = Object.fromEntries(Object.entries(seasons).sort(([a], [b]) => Number(a) - Number(b)));
  if (off.size > 0) part.holidaysOff = [...off].sort();
  const base = stored ? checkLiveEvents(stored) : null;
  const weekly = keepLiveWeekly(stored, weekKey(now, content.economy.daily));
  let value: LiveEvents;
  if (base?.ok && base.value.manual === true) {
    const { week, events, at, manual } = base.value;
    value = { week, events, at, manual, ...keepLiveUntil(stored), ...weekly, ...part, ...keepLiveDefs(stored), ...keepLiveReview(stored, now, content) };
  } else {
    value = liveEventsFromData(now, content, { ...weekly, ...part, ...keepLiveDefs(stored), ...keepLiveReview(stored, now, content) });
  }
  await env.CONTENT.put(LIVE_EVENTS_KEY, JSON.stringify(value));
  return { value, changed };
}

const sortWeeks = <T>(m: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(m).sort(([a], [b]) => (a < b ? -1 : 1)));

/** Giới hạn của PUT /v1/admin/live/defs: số sự kiện admin tạo, độ dài JSON một def. */
export const LIVE_MAX_DEFS = LIVE_MAX_EVENTS;
export const LIVE_DEF_MAX_BYTES = 32_000;
const DEF_ID_RE = /^[a-z0-9_]{1,64}$/;

/**
 * Khóa art có thật lấy từ manifest ảnh sự kiện của game (/ui/events/manifest.json qua Workers Static Assets, chỉ production có).
 * Không đọc được thì undefined: validateLiveDefs bỏ qua phần kiểm art.
 */
export async function eventArtKeys(env: Env): Promise<ReadonlySet<string> | undefined> {
  if (!env.STATIC) return undefined;
  try {
    const res = await env.STATIC.fetch(new Request('https://static.local/ui/events/manifest.json'));
    if (!res.ok) return undefined;
    const json = (await res.json()) as unknown;
    if (!json || typeof json !== 'object' || Array.isArray(json)) return undefined;
    const keys = Object.keys(json);
    return keys.length > 0 ? new Set(keys) : undefined;
  } catch {
    return undefined;
  }
}

export type LiveDefsResult = { ok: true; value: LiveEvents; defs: EventDef[] } | { ok: false; errors: string[] };

/**
 * PUT /v1/admin/live/defs (thân LiveDefsBody): thay toàn bộ danh sách sự kiện admin tạo. Kiểm cấu trúc ở đây (thân sai thì
 * ném 400 như các route khác), rồi validateLiveDefs của core trên nội dung đang chạy (bundledContent) và artKeys; có lỗi thì trả
 * danh sách lỗi, không ghi. Hợp lệ thì ghi live:events.defs, giữ mọi trường khác; KV chưa có thì dựng từ lịch data. Mảng rỗng là xóa hết.
 */
export async function putLiveDefs(env: Env, raw: unknown, now = Date.now(), artKeys?: ReadonlySet<string>): Promise<LiveDefsResult> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('Thân yêu cầu phải là object { defs }');
  const list = (raw as Record<string, unknown>)['defs'];
  if (!Array.isArray(list)) bad('defs phải là mảng sự kiện');
  if (list.length > LIVE_MAX_DEFS) bad(`Tối đa ${LIVE_MAX_DEFS} sự kiện admin tạo`);
  const defs: EventDef[] = [];
  for (const [i, d] of (list as unknown[]).entries()) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) bad(`defs[${i}] phải là object sự kiện`);
    const x = d as Record<string, unknown>;
    const id = x['id'];
    if (typeof id !== 'string' || !DEF_ID_RE.test(id)) bad(`defs[${i}]: id phải là chữ thường, số, gạch dưới (tối đa 64 ký tự)`);
    if (typeof x['kind'] !== 'string') bad(`${id}: thiếu kind`);
    if (typeof x['start'] !== 'string' || typeof x['end'] !== 'string') bad(`${id}: sự kiện admin tạo phải có start, end`);
    if (JSON.stringify(d).length > LIVE_DEF_MAX_BYTES) bad(`${id}: dữ liệu quá dài`);
    defs.push(d as EventDef);
  }
  const content = bundledContent();
  const errors = validateLiveDefs(defs, content, artKeys);
  if (errors.length > 0) return { ok: false, errors };

  const stored = await readLiveEventsKv(env.CONTENT);
  const base = stored ? checkLiveEvents(stored) : null;
  const part: Pick<LiveEvents, 'defs'> = defs.length > 0 ? { defs } : {};
  let value: LiveEvents;
  if (base?.ok) {
    // Giữ nguyên mọi trường khác của bản đang có, chỉ thay defs (checkLiveEvents nay giữ defs nên bỏ bản cũ tường minh; mảng rỗng
    // là xóa hết). Bản cron thì tính lại events để lịch thấy ngay sự kiện mới.
    const { defs: _old, ...rest } = base.value;
    value = { ...rest, ...keepLiveUntil(stored), ...part, ...keepLiveReview(stored, now, content) };
    if (value.manual !== true) value = liveEventsFromData(now, content, value);
  } else {
    value = liveEventsFromData(now, content, part);
  }
  await env.CONTENT.put(LIVE_EVENTS_KEY, JSON.stringify(value));
  return { ok: true, value, defs };
}

export async function putLiveFlags(env: Env, raw: unknown): Promise<Record<string, LiveFlag>> {
  const r = checkLiveFlags(raw);
  if (!r.ok) bad(r.error);
  await env.CONTENT.put(LIVE_FLAGS_KEY, JSON.stringify(r.value));
  return r.value;
}

// Hẹn giờ nội dung, sửa thưởng lượt sắp chạy, soát sự kiện tuần tới (7)

/** Giới hạn số mục của release, patches, reviews trong live:events và độ dài JSON một patch. */
export const LIVE_MAX_RELEASE = 200;
export const LIVE_MAX_PATCHES = 100;
export const LIVE_MAX_REVIEWS = 400;
export const LIVE_PATCH_MAX_BYTES = 32_000;
/** Số ngày tối đa của GET /v1/admin/live/upcoming?days=. */
export const LIVE_UPCOMING_MAX_DAYS = 31;

/** ISO có múi giờ (Z hay +07:00), như start, end của events.json và release.json. */
const ISO_TZ_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const RUN_RE = /^[a-z0-9_]{1,64}(@\d{4}-\d{2}-\d{2})?$/;
const REVIEW_KEY_RE = /^[A-Za-z0-9_:@-]{1,120}$/;
const PATCH_FIELDS = ['login', 'milestones', 'shop', 'bossMilestones', 'boardRewards'] as const;
const KIND_NAME: Record<ReleaseKind, string> = { hero: 'tướng', chapter: 'chương', skin: 'skin', product: 'gói' };

const fmtVn = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');

/**
 * Ghép phần mới part vào bản live:events đang có (stored), giữ mọi trường khác (khóa part mang undefined là xóa trường đó). Bản cron
 * (không manual) tính lại events như cron; KV chưa có hay hỏng thì dựng từ lịch data.
 */
function mergeLive(stored: Partial<LiveEvents> | null, now: number, content: GameContent, part: Partial<LiveEvents>): LiveEvents {
  const base = stored ? checkLiveEvents(stored) : null;
  const value: LiveEvents = base?.ok
    ? { ...base.value, ...keepLiveUntil(stored), ...keepLiveDefs(stored), ...keepLiveReview(stored, now, content), ...part }
    : { ...liveEventsFromData(now, content, null), ...part };
  for (const k of Object.keys(part) as (keyof LiveEvents)[]) if (part[k] === undefined) delete value[k];
  return value.manual === true ? value : liveEventsFromData(now, content, value);
}

/** Nội dung id thuộc loại kind có thật: trong dữ liệu (tướng gacha, chương, skin, gói) hoặc đã khai ở release.json. */
function releaseTargetExists(kind: ReleaseKind, id: string, content: GameContent): boolean {
  if (Object.prototype.hasOwnProperty.call(content.release[kind], id)) return true;
  switch (kind) {
    case 'hero':
      return !!content.sim.heroes[id] && content.heroOrder.includes(id);
    case 'chapter': {
      if (!/^\d{1,3}$/.test(id)) return false;
      const n = Number(id);
      return n >= 1 && n <= content.stageChapter(content.maxStage);
    }
    case 'skin':
      return !!skinDef(id);
    case 'product':
      return content.products.products.some(p => p.id === id);
  }
  return false;
}

/**
 * PUT /v1/admin/live/release (thân LiveReleaseBody): đè ngày ra mắt nội dung hẹn giờ. Khóa `<loại>:<id>` với loại trong RELEASE_KINDS
 * và nội dung có thật; giá trị ISO có múi giờ đọc được, null là bỏ đè (về ngày của release.json). Khóa không ghi giữ nguyên. Trả bản
 * ghi và danh sách khóa đã đổi.
 */
export async function putLiveRelease(env: Env, raw: unknown, now = Date.now()): Promise<{ value: LiveEvents; changed: string[] }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('Thân yêu cầu phải là object { release }');
  const map = (raw as Record<string, unknown>)['release'];
  if (!map || typeof map !== 'object' || Array.isArray(map)) bad('release phải là object <loại>:<id> -> ngày ISO hoặc null');
  const content = bundledContent();
  const stored = await readLiveEventsKv(env.CONTENT);
  const release: Record<string, string> = { ...(keepLiveReview(stored, now, content).release ?? {}) };
  const changed: string[] = [];
  for (const [key, v] of Object.entries(map as Record<string, unknown>)) {
    const i = key.indexOf(':');
    const kind = key.slice(0, i) as ReleaseKind;
    const id = key.slice(i + 1);
    if (i <= 0 || !RELEASE_KINDS.includes(kind)) bad(`Khóa ${key} phải có dạng <loại>:<id> với loại là ${RELEASE_KINDS.join(', ')}`);
    if (!/^[A-Za-z0-9_]{1,64}$/.test(id) || !releaseTargetExists(kind, id, content)) bad(`Không có ${KIND_NAME[kind]} ${id}`);
    changed.push(key);
    if (v === null) {
      delete release[key];
      continue;
    }
    if (typeof v !== 'string' || !ISO_TZ_RE.test(v) || !Number.isFinite(Date.parse(v))) {
      bad(`${key}: ngày phải là ISO có múi giờ, ví dụ 2026-12-28T05:00:00+07:00`);
    }
    release[key] = v;
  }
  if (changed.length === 0) bad('release cần ít nhất một khóa');
  if (Object.keys(release).length > LIVE_MAX_RELEASE) bad(`Tối đa ${LIVE_MAX_RELEASE} mục đè ngày ra mắt`);
  const sorted = Object.fromEntries(Object.entries(release).sort(([a], [b]) => (a < b ? -1 : 1)));
  const value = mergeLive(stored, now, content, { release: Object.keys(sorted).length > 0 ? sorted : undefined });
  await env.CONTENT.put(LIVE_EVENTS_KEY, JSON.stringify(value));
  return { value, changed };
}

/** Content đang chạy đã áp live:events (bỏ patches để thấy thưởng gốc); bản hỏng thì nội dung đóng gói. */
function contentWithLive(stored: Partial<LiveEvents> | null, now: number): GameContent {
  const content = bundledContent();
  const base = stored ? checkLiveEvents(stored) : null;
  if (!base?.ok) return content;
  const { patches: _p, ...rest } = { ...base.value, ...keepLiveUntil(stored), ...keepLiveDefs(stored), ...keepLiveReview(stored, now, content) };
  try {
    return applyLiveEvents(content, rest);
  } catch {
    return content;
  }
}

/** Kiểm dạng một danh sách thưởng trong patch (vật phẩm có thật, số dương do validateLivePatch của core kiểm trên content). */
function checkRewardShape(raw: unknown, field: string): void {
  if (!Array.isArray(raw)) bad(`${field} phải là danh sách thưởng`);
  for (const [i, r] of (raw as unknown[]).entries()) {
    if (!Array.isArray(r)) bad(`${field}[${i}] phải là danh sách vật phẩm { item, qty }`);
    for (const x of r as unknown[]) {
      const o = (x ?? {}) as Record<string, unknown>;
      if (typeof o['item'] !== 'string' || typeof o['qty'] !== 'number') bad(`${field}[${i}] có dòng thưởng sai dạng { item, qty }`);
    }
  }
}

function checkPatchShape(raw: unknown): EventPatch {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('patch phải là object hoặc null');
  const p = raw as Record<string, unknown>;
  const extra = Object.keys(p).filter(k => !(PATCH_FIELDS as readonly string[]).includes(k));
  if (extra.length > 0) bad(`patch chỉ sửa được ${PATCH_FIELDS.join(', ')}; không sửa ${extra.join(', ')}`);
  if (Object.keys(p).length === 0) bad('patch rỗng, muốn bỏ sửa thì gửi patch null');
  for (const f of ['login', 'milestones', 'bossMilestones', 'boardRewards'] as const) if (p[f] !== undefined) checkRewardShape(p[f], f);
  if (p['shop'] !== undefined) {
    const shop = p['shop'];
    if (!shop || typeof shop !== 'object' || Array.isArray(shop)) bad('shop phải là object id món -> { reward?, cost?, limit? }');
    for (const [id, g] of Object.entries(shop as Record<string, unknown>)) {
      if (!g || typeof g !== 'object' || Array.isArray(g)) bad(`shop.${id} phải là object { reward?, cost?, limit? }`);
      const o = g as Record<string, unknown>;
      if (Object.keys(o).some(k => !['reward', 'cost', 'limit'].includes(k))) bad(`shop.${id} chỉ sửa được reward, cost, limit`);
      if (o['reward'] !== undefined) checkRewardShape([o['reward']], `shop.${id}.reward`);
      if (o['cost'] !== undefined) checkRewardShape([o['cost']], `shop.${id}.cost`);
      if (o['limit'] !== undefined && typeof o['limit'] !== 'number') bad(`shop.${id}.limit phải là số`);
    }
  }
  if (JSON.stringify(p).length > LIVE_PATCH_MAX_BYTES) bad('patch quá dài');
  return p as EventPatch;
}

export type LivePatchResult = { ok: true; value: LiveEvents; startAt: number } | { ok: false; errors: string[] };

/**
 * PUT /v1/admin/live/patches (thân LivePatchBody): sửa thưởng một lượt sắp chạy. run là khóa lượt (`<id>` sự kiện cố định hay bản lễ,
 * `<id>@<thứ Hai>` sự kiện tuần); lượt phải có thật trên content đang chạy (đã áp live:events) và chưa bắt đầu lúc now, kể cả khi bỏ
 * sửa (patch null), để người chơi không nhận hai mức thưởng trong một lượt. Dạng thân sai thì 400; validateLivePatch của core báo
 * lỗi thì trả errors, không ghi.
 */
export async function putLivePatch(env: Env, raw: unknown, now = Date.now()): Promise<LivePatchResult> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('Thân yêu cầu phải là object { run, patch }');
  const body = raw as Record<string, unknown>;
  const run = body['run'];
  if (typeof run !== 'string' || !RUN_RE.test(run)) bad('run phải là id lượt: <id> hoặc <id>@<thứ Hai YYYY-MM-DD>');
  if (!('patch' in body)) bad('Thiếu patch (null là bỏ sửa)');
  const stored = await readLiveEventsKv(env.CONTENT);
  const content = contentWithLive(stored, now);
  const at = run.indexOf('@');
  const id = at < 0 ? run : run.slice(0, at);
  const def = content.events.events.find(e => e.id === id);
  if (!def) bad(`Không có sự kiện ${id}`);
  if (def.schedule) bad(`${id} chạy theo từng nhân vật (Tân Thủ), không sửa thưởng theo lượt được`);
  const weekly = def.repeat === 'weekly' || content.events.weekly.rotation.includes(id);
  if (weekly && at < 0) bad(`${id} là sự kiện tuần, ghi lượt dạng ${id}@<thứ Hai YYYY-MM-DD>`);
  if (!weekly && at >= 0) bad(`${id} là sự kiện cố định, ghi lượt là ${id} (không kèm ngày)`);
  const startAt = patchRunStart(run, content);
  if (startAt === null || !Number.isFinite(startAt)) bad(`Không tìm được ngày bắt đầu của lượt ${run}`);
  if (weekly) {
    const day = run.slice(at + 1);
    if (new Date(`${day}T00:00:00Z`).getUTCDay() !== 1) bad(`${day} phải là thứ Hai`);
    if (gameDayStartMs(day, content) !== startAt || !activeEvents(startAt, content).some(r => r.run === run)) {
      bad(`Tuần ${day} không có lượt ${id} (vòng tuần, sự kiện bị tắt hay chưa tới ngày chạy)`);
    }
  }
  if (now >= startAt) bad(`Lượt ${run} đã bắt đầu lúc ${fmtVn(startAt)} (giờ Việt Nam), không sửa thưởng được nữa`);

  const patches: Record<string, EventPatch> = { ...(keepLiveReview(stored, now, bundledContent()).patches ?? {}) };
  if (body['patch'] === null) {
    delete patches[run];
  } else {
    const patch = checkPatchShape(body['patch']);
    const errors = validateLivePatch(run, patch, content);
    if (errors.length > 0) return { ok: false, errors };
    patches[run] = patch;
  }
  if (Object.keys(patches).length > LIVE_MAX_PATCHES) bad(`Tối đa ${LIVE_MAX_PATCHES} lượt có sửa thưởng`);
  const value = mergeLive(stored, now, bundledContent(), { patches: Object.keys(patches).length > 0 ? patches : undefined });
  await env.CONTENT.put(LIVE_EVENTS_KEY, JSON.stringify(value));
  return { ok: true, value, startAt };
}

/**
 * POST /v1/admin/live/review (thân LiveReviewBody): đánh dấu đã soát một mục của danh sách tự chạy. key là khóa lượt sự kiện (như
 * patches), `<loại>:<id>` của nội dung hẹn giờ hoặc `banner:<thứ Hai>`; sự kiện, nội dung phải có thật. Ghi reviews[key] = { by, at }.
 */
export async function postLiveReview(env: Env, raw: unknown, by: string, now = Date.now()): Promise<{ value: LiveEvents; key: string }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('Thân yêu cầu phải là object { key }');
  const key = (raw as Record<string, unknown>)['key'];
  if (typeof key !== 'string' || !REVIEW_KEY_RE.test(key)) bad('key phải là khóa lượt, <loại>:<id> hoặc banner:<thứ Hai>');
  const stored = await readLiveEventsKv(env.CONTENT);
  const content = contentWithLive(stored, now);
  const colon = key.indexOf(':');
  if (colon > 0) {
    const kind = key.slice(0, colon);
    const id = key.slice(colon + 1);
    if (kind === 'banner') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(id) || new Date(`${id}T00:00:00Z`).getUTCDay() !== 1) bad(`banner:${id}: tuần phải là thứ Hai YYYY-MM-DD`);
    } else if ((RELEASE_KINDS as readonly string[]).includes(kind)) {
      if (!releaseTargetExists(kind as ReleaseKind, id, content)) bad(`Không có ${KIND_NAME[kind as ReleaseKind]} ${id}`);
    } else {
      bad(`Khóa ${key}: loại ${kind} lạ`);
    }
  } else {
    if (!RUN_RE.test(key)) bad(`Khóa ${key} sai dạng lượt sự kiện`);
    const id = key.split('@')[0]!;
    if (!content.events.events.some(e => e.id === id)) bad(`Không có sự kiện ${id}`);
  }
  const reviews: Record<string, { by: string; at: number }> = { ...(keepLiveReview(stored, now, bundledContent()).reviews ?? {}) };
  reviews[key] = { by: by.slice(0, 120), at: now };
  // Quá giới hạn thì bỏ dấu cũ nhất.
  const kept = Object.entries(reviews).sort(([, a], [, b]) => b.at - a.at).slice(0, LIVE_MAX_REVIEWS);
  const value = mergeLive(stored, now, bundledContent(), { reviews: Object.fromEntries(kept) });
  await env.CONTENT.put(LIVE_EVENTS_KEY, JSON.stringify(value));
  return { value, key };
}

/** Thân trả của GET /v1/admin/live/upcoming: now là giờ server (trang admin tính "còn dưới 48 giờ" theo giờ này). */
export interface LiveUpcomingResponse {
  now: number;
  days: number;
  items: UpcomingLiveItem[];
}

/** GET /v1/admin/live/upcoming?days=7: mọi thứ tự chạy trong days ngày tới (upcomingLive của core trên content đóng gói đã áp live:events). */
export async function upcomingLiveItems(env: Env, rawDays: string | undefined, now = Date.now()): Promise<LiveUpcomingResponse> {
  const days = rawDays === undefined || rawDays === '' ? 7 : Number(rawDays);
  if (!Number.isInteger(days) || days < 1 || days > LIVE_UPCOMING_MAX_DAYS) bad(`days phải là số nguyên từ 1 tới ${LIVE_UPCOMING_MAX_DAYS}`);
  const content = bundledContent();
  const stored = await readLiveEventsKv(env.CONTENT);
  const base = stored ? checkLiveEvents(stored) : null;
  const live: LiveEvents | null = base?.ok
    ? { ...base.value, ...keepLiveUntil(stored), ...keepLiveDefs(stored), ...keepLiveReview(stored, now, content) }
    : null;
  // upcomingLive nên nhận content đã áp live (lịch đặt tay, lễ tắt, sự kiện admin tạo, thưởng đã sửa) để tóm tắt đúng như người chơi thấy.
  let applied = content;
  try {
    if (live) applied = applyLiveEvents(content, live);
  } catch {
    applied = content;
  }
  return { now, days, items: upcomingLive(applied, live, now, days) };
}
