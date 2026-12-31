// Sự kiện và live-ops (số liệu ở @nxt/data events.ts).
//   - activeEvents: sự kiện đang chạy tại now (tuần theo vòng xoay weekly, cố định theo start, end), kèm khóa lượt chạy run.
//   - eventsView: dữ liệu cho màn Sự kiện (đang chạy, sắp chạy, vừa hết còn nhận được, tiến độ, mốc, ô đăng nhập, cửa hàng).
//   - trackEventPoints: apply gọi sau mỗi lệnh thành công (sau trackEvents) để cộng điểm theo luật points.rules và dọn tiến độ quá hạn.
//   - eventDropMult, eventShopDiscount, eventFreeRefresh, eventPuzzleMult: tăng thưởng cho reducer của chế độ khác đọc.
//   - Lệnh event_claim, event_login, event_buy, dev_event.
// Lịch: sự kiện tuần chạy từ đầu ngày game thứ Hai (weekKey, mốc reset economy.daily) tới đầu thứ Hai sau; tuần thứ k kể từ
// weekly.epoch chạy rotation[k % độ dài], trước epoch không có sự kiện tuần. Sự kiện cố định chạy [start, end). Khóa lượt chạy
// run = `<id>@<ngày game bắt đầu>`; tiến độ state.events[id] có run lệch lượt hiện tại là của lượt cũ, đọc như rỗng.
// Lượt vừa hết còn graceDays ngày để nhận mốc đã đạt (không cộng điểm, không mua, không đăng nhập); quá hạn thì trackEventPoints dọn.
// Tăng thưởng không xét mở khóa (hàm chỉ có now): sự kiện đang chạy là có tăng.
// Lớp cố định repeat weekly (Tích Quay, Tích Tiêu, Tích Nạp, Đổi Thưởng Tuần) chạy mọi tuần từ
// weekly.epoch song song với ô vòng xoay, khóa lượt `<id>@<thứ Hai>`; events.off[tuần] (admin qua live:events) tắt sự kiện tuần
// (cả lớp cố định lẫn ô vòng xoay) của tuần đó. Sự kiện weeklyBanner lấy UR nổi bật của Banner Tuần trong tuần của lượt chạy
// (featuredUrOfWeek) cho mốc, món featuredShards.
// Lượt theo nhân vật (schedule account, Tân Thủ) ở activeEventsFor (mọi chỗ có state dùng hàm này);
// activeEvents mỗi id một lượt; eventsView trả lượt có tính năng riêng chưa mở với locked; boost currency_mult (applyCurrencyMult,
// apply gọi), pet_nest (eventPetNestExtra, reducers/pet.ts), shop '*' (ALL_SHOPS); drop tower, boss, expedition ở reducer tương ứng.
import { ALL_SHOPS, gameDayStart, mailTextOf, mergeReward } from '@nxt/data';
import type { EventBoost, EventDef, EventDropTarget, EventGood, EventMilestone, FeatureId, Reward } from '@nxt/data';
import type { ApplyResult, Command, CommandResult, GachaPull } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { eventMatches } from '../events';
import type { GameEvent } from '../events';
import type { EventProgress, PlayerState } from '../state';
import { hasUnreleasedShards, heroReleased, stripUnreleasedShards } from '../release';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { receiveHero } from './gacha';
import { grant, spend } from './items';
import { addMail } from './mail';
import { shardItem, weekKey } from './progression';
import { countError, fail, isInt, ok } from './util';
import { featuredUrOfWeek, serverUrLocked } from './weekly';
import { gameReady } from '../features/event-game';
import { chainView, claimChainStep, launchAllowed } from './events-chain';
import type { EventChainView } from './events-chain';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const GOLD = 'vang';
/** Cửa sổ "sắp mở" của màn Sự kiện. */
const UPCOMING_MS = 7 * DAY_MS;

/** Một lượt chạy của sự kiện: run là `<id>@<ngày game bắt đầu>`, startAt, endAt là mốc ms. */
export interface ActiveEvent { def: EventDef; run: string; startAt: number; endAt: number }

/** resolved: reward cộng mảnh UR nổi bật của tuần (featuredShards) nếu có; UI hiện resolved thay vì reward. */
export interface EventMilestoneView extends EventMilestone { index: number; reached: boolean; claimed: boolean; resolved: Reward }
export interface EventLoginDayView { index: number; reward: Reward; claimed: boolean; /** Ô nhận được hôm nay. */ today: boolean }
export interface EventGoodView { good: EventGood; bought: number; left: number; canPay: boolean; /** Như EventMilestoneView.resolved. */ resolved: Reward }

export interface EventRunView {
  def: EventDef;
  run: string;
  startAt: number;
  endAt: number;
  /** false là đã hết nhưng còn trong graceDays (chỉ nhận mốc đã đạt, không cộng điểm, không mua, không đăng nhập). */
  live: boolean;
  points: number;
  milestones: EventMilestoneView[];
  login: { days: EventLoginDayView[]; canClaim: boolean } | null;
  shop: { currency: string; have: number; goods: EventGoodView[] } | null;
  boosts: EventBoost[];
  /** Số việc nhận được ngay (mốc, ô đăng nhập) cho chấm đỏ. */
  claimable: number;
  /** Sự kiện lớp cố định của vòng tuần (repeat weekly), màn Sự kiện gom vào nhóm "Tuần này". */
  repeat: boolean;
  /** UR nổi bật của tuần lượt chạy (sự kiện weeklyBanner), null là không có. */
  featured: string | null;
  /** Chuỗi Nhập Môn (EventDef.chain), null là không có. */
  chain: EventChainView | null;
  /**
   * Máy chủ còn khóa UR (serverUrLocked): resolved của mốc, món, bước đã bỏ phần mảnh UR (featured vẫn là UR của tuần để hiện chữ).
   * Thiếu là không khóa.
   */
  urLocked?: true;
  /**
   * Tính năng riêng của sự kiện chưa mở thì là chữ mở khóa (unlockLabel, "Mở ở ải 75"), thẻ hiện mờ, không cộng điểm,
   * không nhận (claimable 0); undefined là đã mở. Chỉ lượt đang chạy mới có thể khóa.
   */
  locked?: string;
}

export interface EventsView {
  unlocked: boolean;
  /** Lý do khóa ("Mở ở ải X") khi chưa mở. */
  lock: string;
  /** Đang chạy và vừa hết (live false), sắp theo endAt tăng dần. */
  runs: EventRunView[];
  /** Lượt sắp mở trong 7 ngày tới (sự kiện cố định và sự kiện tuần kế tiếp), theo startAt tăng dần. */
  upcoming: { def: EventDef; startAt: number }[];
  claimable: number;
  /**
   * Nhóm "Tuần này" (lớp cố định đang chạy): mốc kết thúc chung (thứ Hai sau, 05:00) và id các lượt trong runs thuộc nhóm.
   * null khi không có sự kiện lớp cố định nào chạy.
   */
  thisWeek: { endAt: number; ids: string[] } | null;
}

// Lịch

/** Mốc ms bắt đầu ngày game day (YYYY-MM-DD), ngược với dayKey. */
function dayStart(day: string, content: GameContent): number {
  return gameDayStart(day, content.economy.daily);
}

const runKey = (id: string, startAt: number, content: GameContent) => `${id}@${dayKey(startAt, content.economy.daily)}`;

/** Lượt sự kiện tuần bắt đầu ở đầu ngày game thứ Hai week; null nếu trước epoch hay vòng xoay rỗng, hỏng. */
function weeklyRun(week: string, content: GameContent): ActiveEvent | null {
  const d = content.events;
  const len = d.weekly.rotation.length;
  if (len === 0) return null;
  const k = Math.round((Date.parse(`${week}T00:00:00Z`) - Date.parse(`${d.weekly.epoch}T00:00:00Z`)) / WEEK_MS);
  if (!(k >= 0)) return null;
  const def = d.events.find(e => e.id === d.weekly.rotation[k % len]);
  if (!def) return null;
  const startAt = dayStart(week, content);
  return { def, run: `${def.id}@${week}`, startAt, endAt: startAt + WEEK_MS };
}

/** Date.parse nhớ theo chuỗi: lịch chỉ có vài trăm mốc mà mỗi lệnh đọc lại nhiều lần. */
const parsedMs = new Map<string, number>();
function parseMs(text: string): number {
  let ms = parsedMs.get(text);
  if (ms === undefined) {
    ms = Date.parse(text);
    if (parsedMs.size >= 4096) parsedMs.clear();
    parsedMs.set(text, ms);
  }
  return ms;
}

/** Lượt của sự kiện cố định (start, end hỏng thì null). */
function fixedRun(def: EventDef, content: GameContent): ActiveEvent | null {
  if (!def.start || !def.end) return null;
  const startAt = parseMs(def.start);
  const endAt = parseMs(def.end);
  if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || !(startAt < endAt)) return null;
  return { def, run: runKey(def.id, startAt, content), startAt, endAt };
}

/** Thứ Hai (ngày game) của tuần chứa now. */
const weekOf = (now: number, content: GameContent) => weekKey(now, content.economy.daily);

/** Sự kiện id bị admin tắt ở tuần week (events.off). */
const isOff = (id: string, week: string, content: GameContent) => content.events.off?.[week]?.includes(id) === true;

/** Lượt của sự kiện lớp cố định def (repeat weekly) ở tuần week; null trước epoch, tuần hỏng hay bị tắt. */
function repeatRun(def: EventDef, week: string, content: GameContent): ActiveEvent | null {
  if (def.repeat !== 'weekly' || !/^\d{4}-\d{2}-\d{2}$/.test(week) || isOff(def.id, week, content)) return null;
  if (Date.parse(`${week}T00:00:00Z`) < Date.parse(`${def.from ?? content.events.weekly.epoch}T00:00:00Z`)) return null;
  if (!launchAllowed(def, week, content)) return null; // Sự kiện ra mắt UR chỉ chạy ở tuần UR lên banner lần đầu
  const startAt = dayStart(week, content);
  return { def, run: `${def.id}@${week}`, startAt, endAt: startAt + WEEK_MS };
}

/** Mọi lượt sự kiện tuần (ô vòng xoay rồi lớp cố định) của tuần week, bỏ sự kiện bị tắt. */
function weekRuns(week: string, content: GameContent): ActiveEvent[] {
  const out: ActiveEvent[] = [];
  const w = weeklyRun(week, content);
  if (w && !isOff(w.def.id, week, content)) out.push(w);
  for (const def of content.events.events) {
    const r = repeatRun(def, week, content);
    if (r) out.push(r);
  }
  return out;
}

/** Bỏ lượt trùng id (giữ lượt gặp trước): một sự kiện chỉ có một lượt chạy tại một thời điểm (lịch đặt tay). */
function uniqueById(runs: ActiveEvent[]): ActiveEvent[] {
  const seen = new Set<string>();
  return runs.filter(r => (seen.has(r.def.id) ? false : (seen.add(r.def.id), true)));
}

/**
 * Sự kiện đang chạy tại now: sự kiện tuần của tuần hiện tại (vòng xoay, lớp cố định) rồi các sự kiện cố định theo thứ tự trong dữ liệu.
 * Mỗi id một lượt (bản sao đặt tay cùng id với bản gốc thì lấy lượt gặp trước). Không gồm lượt theo nhân vật (schedule
 * account), xem activeEventsFor.
 */
export function activeEvents(now: number, content: GameContent): ActiveEvent[] {
  const out: ActiveEvent[] = weekRuns(weekOf(now, content), content);
  for (const def of content.events.events) {
    const r = fixedRun(def, content);
    if (r && r.startAt <= now && now < r.endAt) out.push(r);
  }
  return uniqueById(out);
}

/**
 * Lượt theo nhân vật (EventDef.schedule 'account', Tân Thủ) của def: chạy từ đầu ngày game chứa profile.createdAt trong
 * days ngày, khóa `<id>@<ngày game đó>`. null khi def không có lịch account, days hỏng hay createdAt hỏng.
 */
function accountRun(def: EventDef, state: PlayerState, content: GameContent): ActiveEvent | null {
  const s = def.schedule;
  if (!s || s.kind !== 'account' || !(Number.isInteger(s.days) && s.days > 0)) return null;
  const created = state.profile?.createdAt;
  if (typeof created !== 'number' || !Number.isFinite(created) || created <= 0) return null;
  const day = dayKey(created, content.economy.daily);
  const startAt = dayStart(day, content);
  return { def, run: `${def.id}@${day}`, startAt, endAt: startAt + s.days * DAY_MS };
}

/** Mọi lượt theo nhân vật của state (đang chạy hay không). */
function accountRuns(state: PlayerState, content: GameContent): ActiveEvent[] {
  const out: ActiveEvent[] = [];
  for (const def of content.events.events) {
    const r = accountRun(def, state, content);
    if (r) out.push(r);
  }
  return out;
}

/**
 * activeEvents cộng lượt theo nhân vật (EventDef.schedule 'account', Tân Thủ) của state đang chạy tại now, mỗi id một lượt.
 * Mọi nơi có state (eventsView, trackEventPoints, event_claim, event_login, event_buy, màn Nhà) dùng hàm này.
 */
export function activeEventsFor(state: PlayerState, now: number, content: GameContent): ActiveEvent[] {
  const own = accountRuns(state, content).filter(r => r.startAt <= now && now < r.endAt);
  const base = activeEvents(now, content);
  return own.length === 0 ? base : uniqueById([...base, ...own]);
}

/** Lượt đã hết nhưng còn trong graceDays tại now (sự kiện tuần các tuần trước, sự kiện cố định; có state thì cả lượt theo nhân vật). */
function graceRuns(now: number, content: GameContent, state?: PlayerState): ActiveEvent[] {
  const grace = Math.max(0, content.events.graceDays) * DAY_MS;
  if (grace <= 0) return [];
  const out: ActiveEvent[] = [];
  const thisWeek = dayStart(weekOf(now, content), content);
  for (let j = 1; thisWeek - (j - 1) * WEEK_MS + grace > now; j++) {
    const runs = weekRuns(dayKey(thisWeek - j * WEEK_MS, content.economy.daily), content);
    if (runs.length === 0) break;
    out.push(...runs);
  }
  const ended = (r: ActiveEvent | null): r is ActiveEvent => !!r && r.endAt <= now && now < r.endAt + grace;
  for (const def of content.events.events) {
    const r = fixedRun(def, content);
    if (ended(r)) out.push(r);
  }
  if (state) for (const r of accountRuns(state, content)) if (ended(r)) out.push(r);
  return out;
}

/** Lượt vừa hết (trong graceDays) của sự kiện id mà state còn giữ tiến độ (khóa id hoặc id~prev); null là không có. */
function graceRunOf(state: PlayerState, id: string, now: number, content: GameContent): ActiveEvent | null {
  const runs = [state.events[id]?.run, state.events[prevKey(id)]?.run].filter((x): x is string => !!x);
  if (runs.length === 0) return null;
  return graceRuns(now, content, state).find(r => r.def.id === id && runs.includes(r.run)) ?? null;
}

/** Lượt của sự kiện id: đang chạy, hoặc vừa hết trong graceDays mà tiến độ trong state là của lượt đó. */
function findRun(state: PlayerState, id: string, now: number, content: GameContent): { run: ActiveEvent; live: boolean } | null {
  const live = activeEventsFor(state, now, content).find(r => r.def.id === id);
  if (live) return { run: live, live: true };
  const ended = graceRunOf(state, id, now, content);
  return ended ? { run: ended, live: false } : null;
}

// Tiến độ
// Lớp cố định chạy liền tuần nối tuần nên lượt mới mở khi lượt cũ còn trong graceDays. Khi lượt mới ghi tiến độ mà lượt cũ
// còn mốc đạt chưa nhận, tiến độ cũ dời sang khóa `<id>~prev` (một lượt cũ là đủ vì graceDays nhỏ hơn 7); quá hạn thì
// trackEventPoints dọn như mọi tiến độ.

const PREV = '~prev';
const prevKey = (id: string) => `${id}${PREV}`;
/** Id sự kiện của một khóa trong state.events. */
const defIdOf = (key: string) => (key.endsWith(PREV) ? key.slice(0, -PREV.length) : key);

const emptyProgress = (run: string): EventProgress => ({ run, points: 0, claimed: [], login: 0, loginDay: '', bought: {} });

/** Tiến độ của lượt run (khóa id hay id~prev giữ đúng lượt đó; không có thì rỗng). Export cho reducers/stunt.ts. */
export function progressOf(state: PlayerState, id: string, run: string): EventProgress {
  const p = state.events[id];
  if (p && p.run === run) return p;
  const q = state.events[prevKey(id)];
  return q && q.run === run ? q : emptyProgress(run);
}

/** Ghi tiến độ p của sự kiện id vào bản sao events (sửa tại chỗ): đúng khóa của lượt, dời lượt cũ còn mốc chưa nhận sang id~prev. */
function putProgress(events: Record<string, EventProgress>, id: string, p: EventProgress, content: GameContent): void {
  const pk = prevKey(id);
  if (events[pk]?.run === p.run) { events[pk] = p; return; }
  const cur = events[id];
  if (cur && cur.run !== p.run) {
    const def = content.events.events.find(e => e.id === id);
    if (def && claimableMilestones(def, cur) > 0) events[pk] = cur;
  }
  events[id] = p;
}

/** Ghi tiến độ p của sự kiện id (như putProgress) vào bản sao state. Export cho reducers/stunt.ts. */
export function withProgress(state: PlayerState, id: string, p: EventProgress, content: GameContent): PlayerState {
  const events = { ...state.events };
  putProgress(events, id, p, content);
  return { ...state, events };
}

/** Tính năng của sự kiện (mặc định eventsData.feature). */
const featureOf = (def: EventDef, content: GameContent): FeatureId => def.feature ?? content.events.feature;

/** Lý do sự kiện còn khóa, rỗng là đã mở. */
export function eventLocked(state: PlayerState, def: EventDef, content: GameContent): string {
  for (const f of [content.events.feature, featureOf(def, content)]) {
    if (!isUnlocked(f, state, content)) return `Sự kiện chưa mở (${unlockLabel(f, content)})`;
  }
  return '';
}

/** Số mốc đã đạt mà chưa nhận. */
function claimableMilestones(def: EventDef, p: EventProgress): number {
  return (def.points?.milestones ?? []).filter((m, i) => p.points >= m.at && !p.claimed.includes(i)).length;
}

/** Hôm nay nhận được ô đăng nhập (lượt đang chạy, còn ô, hôm nay chưa nhận). */
const canLogin = (def: EventDef, p: EventProgress, today: string) => !!def.login && p.login < def.login.length && p.loginDay !== today;

/**
 * Mốc ms kết thúc của lượt run trong dữ liệu hiện tại; null là lượt không còn hợp lệ (sự kiện bị bỏ, đổi lịch, lệch vòng xoay).
 * Xét mọi def cùng id: lịch admin đặt tay (applyLiveEvents manual) thêm bản sao cố định có start, end cạnh bản gốc của sự kiện tuần,
 * lượt khớp bản nào thì lấy bản đó.
 */
function runEnd(id: string, run: string, content: GameContent): number | null {
  for (const def of content.events.events) {
    if (def.id !== id) continue;
    const end = runEndOf(def, run, content);
    if (end !== null) return end;
  }
  return null;
}

function runEndOf(def: EventDef, run: string, content: GameContent): number | null {
  const id = def.id;
  const day = run.startsWith(`${id}@`) ? run.slice(id.length + 1) : '';
  if (def.schedule?.kind === 'account') {
    // Lượt theo nhân vật, khóa `<id>@<ngày tạo>`; ngày hợp lệ là đủ (lượt chỉ sinh từ profile.createdAt của chính state).
    const days = def.schedule.days;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(Number.isInteger(days) && days > 0)) return null;
    const startAt = dayStart(day, content);
    return Number.isFinite(startAt) ? startAt + days * DAY_MS : null;
  }
  if (def.start) {
    const r = fixedRun(def, content);
    return r && r.run === run ? r.endAt : null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || new Date(`${day}T00:00:00Z`).getUTCDay() !== 1) return null;
  if (def.repeat === 'weekly') {
    const r = repeatRun(def, day, content);
    return r && r.run === run ? r.endAt : null;
  }
  const w = weeklyRun(day, content);
  return w && w.run === run ? w.endAt : null;
}

/**
 * Cộng điểm sự kiện theo sự kiện của lệnh vừa chạy, dọn tiến độ quá hạn. Chỉ sự kiện đang chạy (activeEventsFor, gồm lượt theo
 * nhân vật) có points, tính năng đã mở (lượt khóa không cộng);
 * mỗi GameEvent khớp luật (eventMatches như QuestCond) cộng rule.points x n, tổng nhân hệ số boost points_mult của sự kiện
 * (Tuần Chiêu Mộ nhân đôi Tích Quay) rồi làm tròn xuống. Sự kiện serverOnly (Tích Nạp) chỉ cộng khi ctx.system.
 * Tiến độ lệch lượt đang chạy coi như lượt mới.
 * Không có gì đổi thì trả đúng state vào.
 */
export function trackEventPoints(state: PlayerState, events: readonly GameEvent[], ctx: Ctx): PlayerState {
  const { now, content } = ctx;
  let out: Record<string, EventProgress> | null = null;
  const grace = Math.max(0, content.events.graceDays) * DAY_MS;
  for (const key of Object.keys(state.events)) {
    const end = runEnd(defIdOf(key), state.events[key]!.run, content);
    if (end === null || now >= end + grace) {
      out ??= { ...state.events };
      delete out[key];
    }
  }
  if (events.length > 0) {
    const active = activeEventsFor(state, now, content);
    const boosts = active.flatMap(r => r.def.boosts ?? []);
    for (const r of active) {
      const rules = r.def.points?.rules;
      if (!rules || (r.def.serverOnly && !ctx.system) || eventLocked(state, r.def, content)) continue;
      let gained = 0;
      for (const e of events) for (const rule of rules) if (eventMatches(e, rule.event, rule.filter)) gained += rule.points * e.n;
      gained = Math.floor(gained * pointsMultOf(boosts, r.def.id));
      if (gained <= 0) continue;
      const p = progressOf(state, r.def.id, r.run);
      putProgress((out ??= { ...state.events }), r.def.id, { ...p, points: p.points + gained }, content);
    }
  }
  return out ? { ...state, events: out } : state;
}

// Màn Sự kiện

/** Thứ Hai của lượt chạy (khóa run `<id>@<ngày>`). */
const runWeek = (r: ActiveEvent) => r.run.slice(r.def.id.length + 1);

/** UR nổi bật cho mốc, món featuredShards của lượt r (sự kiện weeklyBanner); null là không có. */
export function eventFeaturedUr(r: ActiveEvent, content: GameContent): string | null {
  return r.def.weeklyBanner ? featuredUrOfWeek(runWeek(r), content) : null;
}

/** Thưởng thật của một mốc, món: reward cộng featuredShards mảnh UR nổi bật (thiếu tướng thì bỏ phần mảnh). */
export function withFeatured(reward: Reward, featuredShards: number | undefined, featured: string | null): Reward {
  if (!featuredShards || !featured) return [...reward];
  return mergeReward([...reward, { item: shardItem(featured), qty: featuredShards }]);
}

/**
 * Tướng nhận mảnh UR của mốc, món, bước featuredShards. Máy chủ còn khóa UR (serverUrLocked) thì không ai: sự kiện tuần
 * không phát mảnh UR trước ngày máy chủ mở UR, phần thưởng còn lại vẫn nhận được.
 */
export const shardHero = (featured: string | null, urLocked: boolean): string | null => (urLocked ? null : featured);

/**
 * Lý do mốc, món, bước có featuredShards chưa nhận được, '' là được. Tuần không có UR nổi bật thì khóa cả mốc như trước; máy chủ
 * khóa UR thì chỉ khóa khi ngoài mảnh UR không còn gì (other false). what là phần đuôi câu, ví dụ "mốc mảnh UR chưa nhận được".
 */
export function featuredBlock(featuredShards: number | undefined, other: boolean, featured: string | null, urLocked: boolean, what: string): string {
  if (!featuredShards) return '';
  if (urLocked) return other ? '' : `Máy chủ chưa mở UR, ${what}`;
  return featured ? '' : `Tuần này chưa có UR nổi bật, ${what}`;
}

function runView(
  state: PlayerState, r: ActiveEvent, live: boolean, open: boolean, today: string, content: GameContent, locked = '', urLocked = false
): EventRunView {
  const def = r.def;
  // Lượt khóa (tính năng riêng của sự kiện chưa mở) hiện mờ, không nhận gì.
  const unlocked = open && !locked;
  const p = progressOf(state, def.id, r.run);
  const featured = eventFeaturedUr(r, content);
  const shard = shardHero(featured, urLocked);
  const milestones = (def.points?.milestones ?? []).map((m, index) => ({
    ...m, index, reached: p.points >= m.at, claimed: p.claimed.includes(index), resolved: withFeatured(m.reward, m.featuredShards, shard)
  }));
  let login: EventRunView['login'] = null;
  if (def.login) {
    const can = live && unlocked && canLogin(def, p, today);
    const claimedToday = p.loginDay === today;
    login = {
      canClaim: can,
      days: def.login.map((reward, index) => ({
        index, reward, claimed: index < p.login, today: live && (claimedToday ? index === p.login - 1 : index === p.login)
      }))
    };
  }
  let shop: EventRunView['shop'] = null;
  if (def.shop) {
    const have = state.items[def.shop.currency] ?? 0;
    shop = {
      currency: def.shop.currency, have,
      goods: def.shop.goods.map(good => {
        const bought = p.bought[good.id] ?? 0;
        return {
          good, bought, left: Math.max(0, good.limit - bought), canPay: good.cost.every(c => (state.items[c.item] ?? 0) >= c.qty),
          resolved: withFeatured(good.reward, good.featuredShards, shard)
        };
      })
    };
  }
  // Mốc mảnh UR chưa nhận được (featuredBlock: tuần không có UR nổi bật, hay máy chủ khóa UR mà mốc chỉ có mảnh) thì event_claim
  // từ chối, không tính chấm đỏ.
  const ready = milestones.filter(m => m.reached && !m.claimed && !featuredBlock(m.featuredShards, hasOther(m), featured, urLocked, '')).length;
  const chain = chainView(def, p, featured, urLocked);
  const claimable = unlocked ? ready + (login?.canClaim ? 1 : 0) + (live && gameReady(def, p) ? 1 : 0) : 0;
  return {
    def, run: r.run, startAt: r.startAt, endAt: r.endAt, live, points: p.points, milestones, login, shop,
    boosts: live ? [...(def.boosts ?? [])] : [], claimable: claimable + (unlocked && chain?.canClaim ? 1 : 0), repeat: def.repeat === 'weekly' && !def.launch,
    featured, chain, ...(locked ? { locked } : {}), ...(urLocked ? { urLocked: true as const } : {})
  };
}

/** Mốc còn thưởng ngoài mảnh UR (reward hay được chọn tướng). */
const hasOther = (m: EventMilestone): boolean => m.reward.length > 0 || (m.pick?.length ?? 0) > 0;

/**
 * Dữ liệu màn Sự kiện. Sự kiện đang chạy có feature riêng chưa mở vẫn hiện với locked (unlockLabel, thẻ mờ, không nhận,
 * không cộng điểm); lượt vừa hết chỉ hiện khi còn mốc đạt chưa nhận. Gồm lượt theo nhân vật (activeEventsFor).
 */
export function eventsView(state: PlayerState, ctx: Pick<Ctx, 'now' | 'content' | 'ext'>): EventsView {
  const { now, content } = ctx;
  const d = content.events;
  const unlocked = isUnlocked(d.feature, state, content);
  const today = dayKey(now, content.economy.daily);
  const urLocked = serverUrLocked(ctx);
  const visible = (def: EventDef) => isUnlocked(featureOf(def, content), state, content);
  const lockOf = (def: EventDef) => (visible(def) ? '' : unlockLabel(featureOf(def, content), content));
  const runs = activeEventsFor(state, now, content).map(r => runView(state, r, true, unlocked, today, content, lockOf(r.def), urLocked));
  // Lượt vừa hết còn mốc chưa nhận hiện thêm (live false), kể cả khi cùng sự kiện đã mở lượt mới (lớp cố định).
  for (const r of graceRuns(now, content, state)) {
    const stored = state.events[r.def.id]?.run === r.run || state.events[prevKey(r.def.id)]?.run === r.run;
    if (!visible(r.def) || !stored || claimableMilestones(r.def, progressOf(state, r.def.id, r.run)) === 0) continue;
    runs.push(runView(state, r, false, unlocked, today, content, '', urLocked));
  }
  runs.sort((a, b) => a.endAt - b.endAt);

  const upcoming: EventsView['upcoming'] = [];
  const next = weeklyRun(dayKey(dayStart(weekOf(now, content), content) + WEEK_MS, content.economy.daily), content);
  if (next && next.startAt - now <= UPCOMING_MS && visible(next.def)) upcoming.push({ def: next.def, startAt: next.startAt });
  for (const def of d.events) {
    const r = fixedRun(def, content);
    if (r && r.startAt > now && r.startAt - now <= UPCOMING_MS && visible(def)) upcoming.push({ def, startAt: r.startAt });
  }
  upcoming.sort((a, b) => a.startAt - b.startAt);

  const weekIds = runs.filter(r => r.live && r.repeat && !r.locked).map(r => r.def.id);
  const thisWeek = weekIds.length > 0 ? { endAt: dayStart(weekOf(now, content), content) + WEEK_MS, ids: weekIds } : null;
  return {
    unlocked, lock: unlocked ? '' : unlockLabel(d.feature, content), runs, upcoming,
    claimable: runs.reduce((s, r) => s + r.claimable, 0), thisWeek
  };
}

// Tăng thưởng

/** Mọi tăng thưởng của các sự kiện đang chạy tại now. */
export function eventBoosts(now: number, content: GameContent): EventBoost[] {
  return activeEvents(now, content).flatMap(e => e.def.boosts ?? []);
}

/** Hệ số rơi cho target (1 là không tăng; nhiều sự kiện cùng tăng thì lấy lớn nhất). */
export function eventDropMult(now: number, target: EventDropTarget, content: GameContent): number {
  let m = 1;
  for (const b of eventBoosts(now, content)) if (b.kind === 'drop' && b.target === target) m = Math.max(m, b.mult);
  return m;
}

/** Hệ số điểm của sự kiện eventId (boost points_mult, nhiều sự kiện thì lấy lớn nhất). trackEventPoints nhân (core-tich). */
export function eventPointsMult(now: number, eventId: string, content: GameContent): number {
  return pointsMultOf(eventBoosts(now, content), eventId);
}

function pointsMultOf(boosts: readonly EventBoost[], eventId: string): number {
  let m = 1;
  for (const b of boosts) if (b.kind === 'points_mult' && b.event === eventId) m = Math.max(m, b.mult);
  return m;
}

/** Lượt mua thêm mỗi kỳ của món good ở cửa hàng shop (boost shop_extra, cộng dồn các sự kiện). reducers/shops.ts đọc (core-tich). */
export function eventShopExtra(now: number, shop: string, good: string, content: GameContent): number {
  let n = 0;
  for (const b of eventBoosts(now, content)) if (b.kind === 'shop_extra' && b.shop === shop && (b.good === undefined || b.good === good)) n += b.extra;
  return Math.max(0, Math.floor(n));
}

/** Khóa chữ thư báo xu tuần dư đổi vàng trong text/mail.vi.json ({n} là số xu, {gold} là số vàng). */
export const WEEKLY_COIN_MAIL = 'm_weekly_coin';
const WEEKLY_COIN_TEXT = {
  title: 'Xu Tuần đã quy ra vàng',
  body: 'Tuần cũ còn {n} Xu Tuần chưa tiêu. Phòng kế toán đổi thành {gold} vàng, sếp nhận nhé.'
};
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Quy đổi xu tuần dư (events.weeklyCoin) ra vàng khi sang tuần game mới. apply gọi trước reducer của mọi
 * lệnh (lệnh hỏng thì bỏ cả phần đổi, lệnh thành công kế tiếp làm lại y hệt). Chỉ chạy khi đang có xu:
 *   - eventWeek rỗng hay hỏng: chỉ ghi tuần hiện tại (lần đầu, không đổi);
 *   - tuần hiện tại sau eventWeek: trừ hết xu, gửi thư hệ thống kèm xu x weeklyCoin.gold vàng (gold 0 thì không thư), ghi tuần mới;
 *   - còn lại (cùng tuần, đồng hồ lùi): giữ nguyên.
 * Không có xu thì không đụng state (stampEventWeek sau lệnh đóng dấu tuần khi xu vừa về). Xu nhận từ mốc tuần cũ trong graceDays
 * (sau lúc đổi) thuộc tuần mới: tiêu được ở Đổi Thưởng tuần này, dư thì đổi ở thứ Hai sau. Hàm thuần theo ctx.now nên client và
 * server ra cùng kết quả.
 */
export function weeklyRollover(state: PlayerState, ctx: Ctx): PlayerState {
  const coin = ctx.content.events.weeklyCoin;
  if (!coin) return state;
  const xu = Math.floor(state.items[coin.item] ?? 0);
  if (!(xu > 0)) return state;
  const cur = weekOf(ctx.now, ctx.content);
  const last = typeof state.eventWeek === 'string' && WEEK_RE.test(state.eventWeek) ? state.eventWeek : '';
  if (last === '') return { ...state, eventWeek: cur };
  if (!(cur > last)) return state;
  const items = { ...state.items };
  delete items[coin.item];
  const gold = xu * Math.max(0, Math.floor(coin.gold));
  let mail = state.mail;
  if (gold > 0) {
    const t = mailTextOf(WEEKLY_COIN_MAIL);
    const text = t.title === WEEKLY_COIN_MAIL ? WEEKLY_COIN_TEXT : t;
    const fillText = (s: string) => s.replace(/\{n\}/g, String(xu)).replace(/\{gold\}/g, String(gold));
    mail = addMail(mail, 'weekly_coin', fillText(text.title), fillText(text.body), [{ item: GOLD, qty: gold }], ctx).mail;
  }
  return { ...state, items, mail, eventWeek: cur };
}

/**
 * Sau lệnh thành công, có xu tuần mà eventWeek rỗng hay cũ hơn tuần hiện tại (xu vừa về trong lệnh này, weeklyRollover
 * trước lệnh đã đổi phần cũ) thì ghi tuần hiện tại để xu này chỉ bị đổi vào thứ Hai sau. Không đổi gì thì trả đúng state vào.
 */
export function stampEventWeek(state: PlayerState, ctx: Ctx): PlayerState {
  const coin = ctx.content.events.weeklyCoin;
  if (!coin || !((state.items[coin.item] ?? 0) > 0)) return state;
  const cur = weekOf(ctx.now, ctx.content);
  const last = typeof state.eventWeek === 'string' && WEEK_RE.test(state.eventWeek) ? state.eventWeek : '';
  return last !== '' && !(cur > last) ? state : { ...state, eventWeek: cur };
}

/** Boost cửa hàng áp cho shop: đúng id hoặc ALL_SHOPS ('*', Thứ Sáu Đen áp mọi cửa hàng). */
const shopMatches = (target: string, shop: string) => target === shop || target === ALL_SHOPS;

/** Phần trăm giảm thêm của cửa hàng shop (0 là không giảm; nhiều sự kiện thì lấy lớn nhất; boost shop '*' áp mọi cửa hàng). */
export function eventShopDiscount(now: number, shop: string, content: GameContent): number {
  let pct = 0;
  for (const b of eventBoosts(now, content)) if (b.kind === 'shop_discount' && shopMatches(b.shop, shop)) pct = Math.max(pct, b.pct);
  return Math.min(99, pct);
}

/** Vật phẩm tính trần tiết kiệm của boost shop_discount có maxSaved. */
export const SAVED_ITEM = 'kimcuong';

/** Boost giảm giá có trần (maxSaved) đang áp cho shop: sự kiện, lượt, phần trăm, kim cương còn tiết kiệm được của người này. */
export interface ShopDiscountCap { eventId: string; run: string; pct: number; left: number }

/** Phần trăm giảm thêm của shop chỉ tính boost không có trần (dùng khi người chơi đã chạm trần maxSaved). */
export function eventShopDiscountUncapped(now: number, shop: string, content: GameContent): number {
  let pct = 0;
  for (const b of eventBoosts(now, content)) if (b.kind === 'shop_discount' && shopMatches(b.shop, shop) && !b.maxSaved) pct = Math.max(pct, b.pct);
  return Math.min(99, pct);
}

/** Boost có trần mạnh nhất đang áp cho shop (null khi không có); left là maxSaved trừ phần đã tiết kiệm trong lượt. */
export function eventShopDiscountCap(state: PlayerState, now: number, shop: string, content: GameContent): ShopDiscountCap | null {
  let best: ShopDiscountCap | null = null;
  for (const r of activeEvents(now, content)) {
    for (const b of r.def.boosts ?? []) {
      if (b.kind !== 'shop_discount' || !shopMatches(b.shop, shop) || !b.maxSaved) continue;
      if (best && best.pct >= b.pct) continue;
      const saved = progressOf(state, r.def.id, r.run).saved ?? 0;
      best = { eventId: r.def.id, run: r.run, pct: Math.min(99, b.pct), left: Math.max(0, b.maxSaved - saved) };
    }
  }
  return best;
}

/** Cộng n kim cương tiết kiệm vào lượt của cap (shopBuy gọi). */
export function addShopSaved(state: PlayerState, cap: ShopDiscountCap, n: number, content: GameContent): PlayerState {
  if (n <= 0) return state;
  const p = progressOf(state, cap.eventId, cap.run);
  const events = { ...state.events };
  putProgress(events, cap.eventId, { ...p, saved: (p.saved ?? 0) + n }, content);
  return { ...state, events };
}

/** Số lần làm mới tay miễn phí thêm trong ngày của cửa hàng shop (nhiều sự kiện thì lấy lớn nhất; boost shop '*' áp mọi cửa hàng). */
export function eventFreeRefresh(now: number, shop: string, content: GameContent): number {
  let n = 0;
  for (const b of eventBoosts(now, content)) if (b.kind === 'shop_free_refresh' && shopMatches(b.shop, shop)) n = Math.max(n, b.count);
  return Math.floor(n);
}

/** Hệ số tiền item (boost currency_mult, nhiều sự kiện thì lấy lớn nhất; 1 là không tăng). */
export function eventCurrencyMult(now: number, item: string, content: GameContent): number {
  let m = 1;
  for (const b of eventBoosts(now, content)) if (b.kind === 'currency_mult' && b.item === item && b.mult > 0) m = Math.max(m, b.mult);
  return m;
}

/**
 * Lệnh không nhân currency_mult: mua (giá trả bằng tiền khác, hàng mua về giữ đúng giá), hoàn trả (đặt lại, phân rã, chuyển cấp),
 * cấp tay của server và lệnh dev (lệnh dev_* lọc theo tiền tố).
 */
const CURRENCY_MULT_SKIP: ReadonlySet<string> = new Set([
  'shop_buy', 'event_buy', 'grant_product', 'buy_ticket', 'system_grant', 'system_mail',
  'reset_hero', 'dismantle', 'hero_transfer', 'talent_reset', 'transfer_plus',
  // Phòng Nhân Sự: phân rã mảnh R, cho tướng nghỉ việc là hoàn trả.
  'retire_shards', 'retire_heroes'
]);

/** Lệnh nhận thư: chỉ nhân thư gửi trong lượt có boost đang chạy (mailBoosted), thư giữ 30 ngày nên để dành chờ tuần boost thì không lợi. */
const MAIL_CLAIMS: ReadonlySet<string> = new Set(['claim_mail', 'claim_all_mail']);

/**
 * Thư vừa nhận (chưa nhận ở before, đã nhận ở after) có mail.at nằm trong lượt sự kiện đang chạy có boost currency_mult của item:
 * item, mult (lớn nhất trong các lượt chứa mail.at) và số lượng. Thư gửi trước lượt thì không vào.
 */
function mailBoosted(before: PlayerState, after: PlayerState, ctx: Ctx): Map<string, Map<number, number>> {
  const runs: Array<{ item: string; mult: number; startAt: number; endAt: number }> = [];
  for (const r of activeEvents(ctx.now, ctx.content)) {
    for (const b of r.def.boosts ?? []) if (b.kind === 'currency_mult' && b.mult > 1) runs.push({ item: b.item, mult: b.mult, startAt: r.startAt, endAt: r.endAt });
  }
  const claimedNow = new Set(after.mail.inbox.filter(m => m.claimed).map(m => m.id));
  const out = new Map<string, Map<number, number>>();
  for (const m of before.mail.inbox) {
    if (m.claimed || !claimedNow.has(m.id)) continue;
    for (const line of m.reward) {
      let mult = 1;
      for (const r of runs) if (r.item === line.item && r.startAt <= m.at && m.at < r.endAt) mult = Math.max(mult, r.mult);
      if (mult <= 1) continue;
      const byMult = out.get(line.item) ?? new Map<number, number>();
      byMult.set(mult, (byMult.get(mult) ?? 0) + line.qty);
      out.set(line.item, byMult);
    }
  }
  return out;
}

/**
 * Tuần Đấu Trường: tiền item nhận từ thưởng của lệnh vừa chạy nhân boost currency_mult đang chạy, làm
 * tròn xuống. apply gọi một lần sau reducer thành công (chỗ tập trung, reducer không phải sửa). Đếm theo result.reward (kẹp bằng
 * phần tăng thật trong kho cộng phần đã tiêu cùng loại, tránh nhân dòng không thật sự cộng), không nhân giá (cost), không nhân lệnh
 * mua, hoàn trả, cấp tay (CURRENCY_MULT_SKIP, dev_*). Nhận thư chỉ nhân thư gửi trong lượt boost (mailBoosted). Phần thêm cộng vào kho và vào dòng thưởng (UI hiện số đã nhân), meta
 * currencyBonus là tổng phần thêm. Không có boost hay không có tiền nào thì trả nguyên.
 */
export function applyCurrencyMult(
  before: PlayerState, cmdKind: string, after: PlayerState, result: CommandResult, ctx: Ctx
): { state: PlayerState; result: CommandResult } {
  const same = { state: after, result };
  if (CURRENCY_MULT_SKIP.has(cmdKind) || cmdKind.startsWith('dev_') || result.reward.length === 0) return same;
  const mults = new Map<string, number>();
  for (const b of eventBoosts(ctx.now, ctx.content)) {
    if (b.kind === 'currency_mult' && b.mult > 1) mults.set(b.item, Math.max(mults.get(b.item) ?? 1, b.mult));
  }
  if (mults.size === 0) return same;
  const mail = MAIL_CLAIMS.has(cmdKind) ? mailBoosted(before, after, ctx) : null;
  const extra: Reward = [];
  for (const [item, mult] of mults) {
    const got = result.reward.reduce((s, r) => s + (r.item === item ? r.qty : 0), 0);
    const spent = result.cost.reduce((s, c) => s + (c.item === item ? c.qty : 0), 0);
    const real = Math.min(got, (after.items[item] ?? 0) - (before.items[item] ?? 0) + spent);
    let add = 0;
    if (!mail) add = Math.floor(real * mult) - real;
    else {
      // Thư: chỉ phần của thư gửi trong lượt đang có boost mới nhân, theo mult của lượt đó (thư cũ để dành không được nhân).
      let left = real;
      for (const [m, q] of mail.get(item) ?? []) {
        const take = Math.min(q, Math.max(0, left));
        left -= take;
        add += Math.floor(take * m) - take;
      }
    }
    if (real > 0 && add > 0) extra.push({ item, qty: add });
  }
  if (extra.length === 0) return same;
  const granted = grant(after, extra, ctx);
  if (!granted.ok) return same;
  const bonus = extra.reduce((s, r) => s + r.qty, 0);
  return {
    state: granted.state,
    result: { ...result, reward: mergeReward([...result.reward, ...extra]), meta: { ...result.meta, currencyBonus: bonus } }
  };
}

/** Mọi lượt sự kiện (tuần và cố định) có phần chạy trong [from, to). */
function runsBetween(from: number, to: number, content: GameContent): ActiveEvent[] {
  if (!(from < to)) return [];
  const out: ActiveEvent[] = [];
  let ws = dayStart(weekOf(from, content), content);
  for (let i = 0; ws < to && i < 60; i++, ws += WEEK_MS) out.push(...weekRuns(dayKey(ws, content.economy.daily), content));
  for (const def of content.events.events) {
    const r = fixedRun(def, content);
    if (r && r.startAt < to && from < r.endAt) out.push(r);
  }
  return out;
}

/**
 * Tuần Linh Thú: Linh Thực thêm của Ổ Linh Thú cho khoảng sinh [from, to): phần thời gian nằm trong lượt có boost pet_nest
 * nhân mult (nhiều lượt chồng nhau thì lấy mult lớn nhất ở từng đoạn), phần thêm là perHour x thời gian x (mult - 1), làm tròn xuống.
 * reducers/pet.ts gọi khi pet_collect và khi xem ổ.
 */
export function eventPetNestExtra(from: number, to: number, perHour: number, content: GameContent): number {
  const runs = runsBetween(from, to, content)
    .map(r => ({ r, mult: Math.max(1, ...(r.def.boosts ?? []).map(b => (b.kind === 'pet_nest' ? b.mult : 1))) }))
    .filter(x => x.mult > 1);
  if (runs.length === 0 || !(perHour > 0)) return 0;
  const cuts = [...new Set([from, to, ...runs.flatMap(x => [x.r.startAt, x.r.endAt]).filter(t => t > from && t < to)])].sort((a, b) => a - b);
  let ms = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]!;
    const b = cuts[i + 1]!;
    let m = 1;
    for (const x of runs) if (x.r.startAt <= a && b <= x.r.endAt) m = Math.max(m, x.mult);
    ms += (b - a) * (m - 1);
  }
  return Math.max(0, Math.floor((perHour * ms) / HOUR_MS + 1e-9));
}

/** Hệ số thưởng Thử Thách Trận Pháp (nhiều sự kiện thì lấy lớn nhất). */
export function eventPuzzleMult(now: number, content: GameContent): number {
  let m = 1;
  for (const b of eventBoosts(now, content)) if (b.kind === 'puzzle_reward') m = Math.max(m, b.mult);
  return m;
}

/** Nhân số lượng mỗi dòng thưởng với mult (làm tròn xuống, mult 1 trả bản sao y nguyên). Reducer chế độ khác dùng khi có tăng thưởng. */
export function boostReward(reward: Reward, mult: number): Reward {
  return reward.map(r => ({ item: r.item, qty: mult === 1 ? r.qty : Math.floor(r.qty * mult) }));
}

// Lệnh

type Found = { ok: true; def: EventDef; run: ActiveEvent; live: boolean; p: EventProgress } | { ok: false; error: string };

/** Sự kiện id có, tính năng mở, lượt đang chạy (needLive) hoặc vừa hết trong graceDays. */
function findEvent(state: PlayerState, id: unknown, needLive: boolean, ctx: Ctx): Found {
  const def = typeof id === 'string' ? ctx.content.events.events.find(e => e.id === id) : undefined;
  if (!def) return { ok: false, error: `Không có sự kiện ${String(id)}` };
  const lock = eventLocked(state, def, ctx.content);
  if (lock) return { ok: false, error: lock };
  const found = findRun(state, def.id, ctx.now, ctx.content);
  if (!found || (needLive && !found.live)) return { ok: false, error: 'Sự kiện chưa mở hoặc đã kết thúc' };
  return { ok: true, def, run: found.run, live: found.live, p: progressOf(state, def.id, found.run.run) };
}

/** Nhận mốc điểm (mô tả ở commands.ts). Mốc có pick: result.gacha một dòng như ô đăng nhập tặng tướng; meta hero, isNew, shards. */
export function eventClaim(state: PlayerState, cmd: Cmd<'event_claim'>, ctx: Ctx): ApplyResult {
  if (cmd.step === true) return claimChainStep(state, cmd, ctx); // Bước Nhập Môn
  const found = findEvent(state, cmd.event, false, ctx);
  if (!found.ok) return fail(found.error);
  const { def } = found;
  const list = def.points?.milestones ?? [];
  if (!isInt(cmd.index) || cmd.index < 0 || cmd.index >= list.length) return fail(`Sự kiện ${def.id} không có mốc ${String(cmd.index)}`);
  const m = list[cmd.index]!;
  // Lượt đang chạy trước; mốc này chưa nhận được ở đó mà lượt vừa hết (graceDays) còn nhận được thì nhận ở lượt vừa hết.
  const open = (q: EventProgress) => q.points >= m.at && !q.claimed.includes(cmd.index);
  let f = found;
  if (f.live && !open(f.p)) {
    const old = graceRunOf(state, def.id, ctx.now, ctx.content);
    const q = old ? progressOf(state, def.id, old.run) : null;
    if (old && q && open(q)) f = { ok: true, def, run: old, live: false, p: q };
  }
  const { p } = f;
  if (p.claimed.includes(cmd.index)) return fail('Mốc này nhận rồi');
  if (p.points < m.at) return fail(`Chưa đủ điểm (${p.points}/${m.at})`);
  const featured = eventFeaturedUr(f.run, ctx.content);
  const urLocked = serverUrLocked(ctx);
  const block = featuredBlock(m.featuredShards, hasOther(m), featured, urLocked, 'mốc mảnh UR chưa nhận được');
  if (block) return fail(block);
  const shard = shardHero(featured, urLocked);

  // Mảnh riêng của tướng chưa ra mắt trong thưởng mốc bị bỏ.
  const parts: Reward = stripUnreleasedShards(withFeatured(m.reward, m.featuredShards, shard), ctx.content, ctx.now);
  let heroes = state.heroes;
  let pull: GachaPull | undefined;
  if (m.pick && m.pick.length > 0) {
    if (typeof cmd.pick !== 'string' || cmd.pick.length === 0) return fail('Mốc này được chọn 1 tướng, hãy chọn trước khi nhận');
    if (!m.pick.includes(cmd.pick)) return fail(`Tướng ${cmd.pick} không nằm trong danh sách được chọn`);
    const hdef = ctx.content.sim.heroes[cmd.pick];
    if (!hdef || !ctx.content.heroOrder.includes(cmd.pick)) return fail(`Không có tướng ${cmd.pick}`);
    if (!heroReleased(ctx.content, cmd.pick, ctx.now)) return fail(`${hdef.name} chưa ra mắt`);
    heroes = { ...state.heroes };
    const { isNew, shards } = receiveHero(heroes, cmd.pick, hdef.rarity, ctx);
    if (!isNew) parts.push({ item: shardItem(cmd.pick), qty: shards });
    pull = { heroId: cmd.pick, rarity: hdef.rarity, isNew, shards, featured: false };
  }
  const reward = mergeReward(parts);
  const granted = grant(heroes === state.heroes ? state : { ...state, heroes }, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const next = withProgress(granted.state, def.id, { ...p, claimed: [...p.claimed, cmd.index].sort((a, b) => a - b) }, ctx.content);
  const meta: Record<string, number | string | boolean> = { event: def.id, index: cmd.index, at: m.at };
  if (m.featuredShards && shard) meta['featured'] = shard;
  if (pull) Object.assign(meta, { hero: pull.heroId, isNew: pull.isNew, shards: pull.shards });
  return ok(next, { reward, cost: [], meta, ...(pull ? { gacha: [pull] } : {}) });
}

/** Nhận ô đăng nhập sự kiện của hôm nay (mô tả ở commands.ts). meta day là số thứ tự ô (1-based). */
export function eventLogin(state: PlayerState, cmd: Cmd<'event_login'>, ctx: Ctx): ApplyResult {
  const f = findEvent(state, cmd.event, true, ctx);
  if (!f.ok) return fail(f.error);
  const { def, p } = f;
  if (!def.login || def.login.length === 0) return fail(`Sự kiện ${def.id} không có quà đăng nhập`);
  if (p.login >= def.login.length) return fail('Đã nhận hết quà đăng nhập của sự kiện');
  const today = dayKey(ctx.now, ctx.content.economy.daily);
  if (p.loginDay === today) return fail('Hôm nay nhận quà sự kiện rồi, mai quay lại nhé');
  const reward = mergeReward(stripUnreleasedShards(def.login[p.login]!, ctx.content, ctx.now));
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const day = p.login + 1;
  return ok(withProgress(granted.state, def.id, { ...p, login: day, loginDay: today }, ctx.content), { reward, cost: [], meta: { event: def.id, day } });
}

/** Đổi món ở cửa hàng sự kiện (mô tả ở commands.ts). */
export function eventBuy(state: PlayerState, cmd: Cmd<'event_buy'>, ctx: Ctx): ApplyResult {
  const f = findEvent(state, cmd.event, true, ctx);
  if (!f.ok) return fail(f.error);
  const { def, p } = f;
  if (!def.shop) return fail(`Sự kiện ${def.id} không có cửa hàng`);
  const good = def.shop.goods.find(g => g.id === cmd.good);
  if (!good) return fail(`Cửa hàng sự kiện không có món ${String(cmd.good)}`);
  const count = cmd.count ?? 1;
  const badCount = countError(count, 'lượt đổi');
  if (badCount) return fail(badCount);
  const bought = p.bought[good.id] ?? 0;
  const left = Math.max(0, good.limit - bought);
  if (count > left) return fail(`Món ${good.id} còn ${left} lượt đổi, cần ${count}`);
  const featured = eventFeaturedUr(f.run, ctx.content);
  const urLocked = serverUrLocked(ctx);
  const block = featuredBlock(good.featuredShards, good.reward.length > 0, featured, urLocked, 'món mảnh UR chưa đổi được');
  if (block) return fail(block);
  const shard = shardHero(featured, urLocked);
  if (hasUnreleasedShards(good.reward, ctx.content, ctx.now)) return fail(`Món ${good.id} có mảnh tướng chưa ra mắt, chưa đổi được`);
  const cost = mergeReward(good.cost.map(c => ({ item: c.item, qty: c.qty * count })));
  const paid = spend(state, cost, ctx);
  if (!paid) {
    const miss = cost.find(c => (state.items[c.item] ?? 0) < c.qty) ?? cost[0]!;
    return fail(`Không đủ ${ctx.content.items[miss.item]?.name ?? miss.item} (cần ${miss.qty}, có ${state.items[miss.item] ?? 0})`);
  }
  const reward = mergeReward(withFeatured(good.reward.map(r => ({ item: r.item, qty: r.qty * count })), (good.featuredShards ?? 0) * count, shard));
  const granted = grant(paid, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const next = withProgress(granted.state, def.id, { ...p, bought: { ...p.bought, [good.id]: bought + count } }, ctx.content);
  return ok(next, { reward, cost, meta: { event: def.id, good: good.id, count, ...(good.featuredShards && shard ? { featured: shard } : {}) } });
}

/** Dev: đặt điểm lượt hiện tại (hoặc lượt vừa hết còn nhận được) hay xóa tiến độ. */
export function devEvent(state: PlayerState, cmd: Cmd<'dev_event'>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_event chỉ chạy ở bản dev');
  const def = typeof cmd.event === 'string' ? ctx.content.events.events.find(e => e.id === cmd.event) : undefined;
  if (!def) return fail(`Không có sự kiện ${String(cmd.event)}`);
  if (cmd.reset) {
    const events = { ...state.events };
    delete events[def.id];
    delete events[prevKey(def.id)];
    return ok({ ...state, events }, { reward: [], cost: [], meta: { event: def.id, reset: true } });
  }
  if (cmd.points === undefined) return fail('dev_event cần points hoặc reset');
  if (!isInt(cmd.points) || cmd.points < 0) return fail(`Điểm phải là số nguyên không âm, nhận ${String(cmd.points)}`);
  const found = findRun(state, def.id, ctx.now, ctx.content);
  if (!found) return fail('Sự kiện chưa mở hoặc đã kết thúc');
  const p = progressOf(state, def.id, found.run.run);
  return ok(withProgress(state, def.id, { ...p, points: cmd.points }, ctx.content), { reward: [], cost: [], meta: { event: def.id, points: cmd.points } });
}
