// Sự kiện ra mắt UR và chuỗi Nhập Môn.
//   launchAllowed(def, week, content): def.launch thì chỉ true ở tuần UR nổi bật của Banner Tuần lên banner lần đầu (theo lịch có
//     đè, content.gacha.weekly.overrides, so mọi tuần trước kể từ weekly.epoch); tuần không có UR nổi bật là false; sự kiện khác luôn
//     true. repeatRun của events.ts gọi (lịch, dọn tiến độ, màn Sự kiện đều đi qua đó).
//   trackChain(state, events, ctx): cộng đếm bước Nhập Môn đang làm của các lượt đang chạy có def.chain (EventProgress.chain), như
//     trackEventPoints (eventMatches, tính năng mở, serverOnly). Chỉ bước đang làm được đếm, đếm dừng ở target (không tràn sang bước
//     sau). apply.ts gọi ngay sau trackEventPoints.
//   claimChainStep(state, cmd, ctx): event_claim có step: nhận bước index (phải là bước đang làm và đủ target) ở lượt đang chạy hoặc
//     lượt vừa hết còn trong graceDays, cộng reward kèm featuredShards mảnh UR của lượt, sang bước sau với đếm 0.
//   chainView(def, p, featured): phần chain của EventRunView (null khi không có chain).
// Tiến độ ở state.events[id] như mọi sự kiện. Lượt ra mắt có thể liền tuần nối tuần (10 tuần đầu đều là tuần ra mắt), nên khi lượt
// mới ghi tiến độ mà lượt cũ còn bước nhận được thì lượt cũ dời sang khóa `<id>~prev` như events.ts; trackEventPoints dọn khi quá hạn.
import { gameDayStart, mergeReward } from '@nxt/data';
import type { EventChainStep, EventDef, Reward } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { eventMatches } from '../events';
import type { GameEvent } from '../events';
import type { EventProgress, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { activeEvents, eventFeaturedUr, featuredBlock, shardHero, withFeatured } from './events';
import { serverUrLocked } from './weekly';
import type { ActiveEvent } from './events';
import { dayKey } from './daily';
import { grant } from './items';
import { fail, isInt, ok } from './util';
import { addWeeks, weeklyBannerWeek } from './weekly';
import { stripUnreleasedShards } from '../release';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

const DAY_MS = 24 * 3600_000;
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface EventChainView {
  steps: { index: number; target: number; n: number; done: boolean; current: boolean; resolved: Reward; goto?: string }[];
  /** Bước đang làm (bằng số bước là xong hết). */
  current: number;
  /** Bước hiện tại đủ target, nhận được. */
  canClaim: boolean;
}

// Tuần ra mắt

/**
 * Cache theo lịch: firsts[k] là tuần thứ k kể từ epoch có UR nổi bật lên banner lần đầu; seen là UR đã gặp ở các tuần 0 tới
 * firsts.length - 1. Khóa là đối tượng weekly (applyLiveEvents đè lịch thì tạo đối tượng mới) rồi bảng tướng (ô đè chỉ hợp lệ khi
 * tướng đúng bậc), nên đổi lịch là cache mới.
 */
interface LaunchCache { firsts: boolean[]; seen: Set<string> }
const launchCache = new WeakMap<object, WeakMap<object, LaunchCache>>();

function launchCacheOf(content: GameContent): LaunchCache | null {
  const w = content.gacha.weekly;
  if (!w) return null;
  let byHeroes = launchCache.get(w);
  if (!byHeroes) launchCache.set(w, (byHeroes = new WeakMap()));
  let c = byHeroes.get(content.sim.heroes);
  if (!c) byHeroes.set(content.sim.heroes, (c = { firsts: [], seen: new Set() }));
  return c;
}

/** Tuần week có UR nổi bật lên Banner Tuần lần đầu (so mọi tuần trước kể từ epoch, lịch có đè). */
export function isLaunchWeek(week: string, content: GameContent): boolean {
  if (!WEEK_RE.test(week)) return false;
  const cur = weeklyBannerWeek(week, content);
  const c = launchCacheOf(content);
  if (!cur || !c) return false;
  const epoch = content.gacha.weekly!.epoch;
  for (let k = c.firsts.length; k <= cur.k; k++) {
    const slot = weeklyBannerWeek(addWeeks(epoch, k), content);
    const ur = slot?.ur ?? '';
    c.firsts.push(ur !== '' && !c.seen.has(ur));
    if (ur) c.seen.add(ur);
  }
  return c.firsts[cur.k] === true;
}

/** UR nổi bật lên Banner Tuần lần đầu ở tuần week (tướng của lượt ra mắt); null khi tuần đó không phải tuần ra mắt. */
export function launchUrOfWeek(week: string, content: GameContent): string | null {
  return isLaunchWeek(week, content) ? weeklyBannerWeek(week, content)!.ur : null;
}

export function launchAllowed(def: EventDef, week: string, content: GameContent): boolean {
  return !def.launch || isLaunchWeek(week, content);
}

// Tiến độ

const PREV = '~prev';
const prevKey = (id: string) => `${id}${PREV}`;
const emptyProgress = (run: string): EventProgress => ({ run, points: 0, claimed: [], login: 0, loginDay: '', bought: {} });

/** Tiến độ của lượt run (khóa id hay id~prev giữ đúng lượt đó; không có thì rỗng). */
function progressOf(state: PlayerState, id: string, run: string): EventProgress {
  const p = state.events[id];
  if (p && p.run === run) return p;
  const q = state.events[prevKey(id)];
  return q && q.run === run ? q : emptyProgress(run);
}

const chainOf = (p: EventProgress) => p.chain ?? { step: 0, n: 0 };

/** Bước đang làm của p đủ target (chưa xét mảnh UR). */
function stepReady(def: EventDef, p: EventProgress): boolean {
  const c = chainOf(p);
  const s = def.chain?.steps[c.step];
  return !!s && c.n >= s.target;
}

/** Lượt cũ còn việc nhận được (mốc điểm hay bước Nhập Môn) thì đáng giữ ở id~prev. */
function worthKeeping(def: EventDef, p: EventProgress): boolean {
  if (stepReady(def, p)) return true;
  return (def.points?.milestones ?? []).some((m, i) => p.points >= m.at && !p.claimed.includes(i));
}

/** Ghi tiến độ p của sự kiện def vào bản sao events (sửa tại chỗ), giữ lượt cũ còn việc nhận ở id~prev như putProgress của events.ts. */
function putProgress(events: Record<string, EventProgress>, def: EventDef, p: EventProgress): void {
  const pk = prevKey(def.id);
  if (events[pk]?.run === p.run) { events[pk] = p; return; }
  const cur = events[def.id];
  if (cur && cur.run !== p.run && worthKeeping(def, cur)) events[pk] = cur;
  events[def.id] = p;
}

function locked(state: PlayerState, def: EventDef, content: GameContent): string {
  for (const f of [content.events.feature, def.feature ?? content.events.feature]) {
    if (!isUnlocked(f, state, content)) return `Sự kiện chưa mở (${unlockLabel(f, content)})`;
  }
  return '';
}

/** Giá trị filter thay bằng UR nổi bật của lượt (bước "Xem {hero} trong Thiên Thư Lục" lọc heroId theo UR của lượt). */
export const FEATURED_FILTER = '{featured}';

/** Filter của bước với FEATURED_FILTER đã thay bằng UR của lượt; null khi bước cần UR mà lượt chưa có (không đếm). */
function resolveFilter(filter: EventChainStep['filter'], r: ActiveEvent, content: GameContent): EventChainStep['filter'] | null {
  if (!filter || !Object.values(filter).includes(FEATURED_FILTER)) return filter;
  const featured = eventFeaturedUr(r, content);
  if (!featured) return null;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(filter)) out[k] = v === FEATURED_FILTER ? featured : v;
  return out;
}

/**
 * Cộng đếm bước Nhập Môn đang làm theo sự kiện của lệnh vừa chạy. Chỉ lượt đang chạy có chain, tính năng đã mở, chưa xong chuỗi;
 * đếm cộng e.n mỗi GameEvent khớp event, filter của bước và dừng ở target. Không có gì đổi thì trả đúng state vào.
 */
export function trackChain(state: PlayerState, events: readonly GameEvent[], ctx: Ctx): PlayerState {
  if (events.length === 0) return state;
  const { now, content } = ctx;
  let out: Record<string, EventProgress> | null = null;
  for (const r of activeEvents(now, content)) {
    const steps = r.def.chain?.steps;
    if (!steps || steps.length === 0 || (r.def.serverOnly && !ctx.system) || locked(state, r.def, content)) continue;
    const p = progressOf(out ? { ...state, events: out } : state, r.def.id, r.run);
    const c = chainOf(p);
    const s = steps[c.step];
    if (!s || c.n >= s.target) continue;
    const filter = resolveFilter(s.filter, r, content);
    if (filter === null) continue;
    let gained = 0;
    for (const e of events) if (eventMatches(e, s.event, filter)) gained += e.n;
    if (!(gained > 0)) continue;
    const n = Math.min(s.target, c.n + gained);
    putProgress((out ??= { ...state.events }), r.def, { ...p, chain: { step: c.step, n } });
  }
  return out ? { ...state, events: out } : state;
}

// Nhận bước

/** Lượt của sự kiện def có khóa run (đang chạy hay đã hết); null là lượt không còn hợp lệ trong dữ liệu hiện tại. */
function runByKey(def: EventDef, run: string, content: GameContent): ActiveEvent | null {
  const day = run.startsWith(`${def.id}@`) ? run.slice(def.id.length + 1) : '';
  if (!WEEK_RE.test(day)) return null;
  if (def.start && def.end) {
    const startAt = Date.parse(def.start);
    const endAt = Date.parse(def.end);
    if (!Number.isFinite(startAt) || !(startAt < endAt) || dayKey(startAt, content.economy.daily) !== day) return null;
    return { def, run, startAt, endAt };
  }
  const startAt = gameDayStart(day, content.economy.daily);
  return activeEvents(startAt, content).find(r => r.def.id === def.id && r.run === run) ?? null;
}

/** Bước index nhận được ở tiến độ p của lượt r (lỗi là chuỗi rỗng). */
function stepError(def: EventDef, p: EventProgress, index: number, featured: string | null, urLocked: boolean): string {
  const steps = def.chain!.steps;
  const c = chainOf(p);
  if (c.step >= steps.length) return 'Nhập Môn đã xong hết các bước';
  if (index < c.step) return 'Bước này nhận rồi';
  if (index > c.step) return `Phải nhận bước ${c.step + 1} trước`;
  const s = steps[index]!;
  if (c.n < s.target) return `Chưa xong bước này (${c.n}/${s.target})`;
  return featuredBlock(s.featuredShards, s.reward.length > 0, featured, urLocked, 'bước mảnh UR chưa nhận được');
}

/** Nhận bước Nhập Môn thứ index (event_claim có step). meta: event, index, step true, featured khi bước có mảnh UR. */
export function claimChainStep(state: PlayerState, cmd: Cmd<'event_claim'>, ctx: Ctx): ApplyResult {
  const { now, content } = ctx;
  const def = typeof cmd.event === 'string' ? content.events.events.find(e => e.id === cmd.event && e.chain) : undefined;
  if (!def || !def.chain) return fail(`Sự kiện ${String(cmd.event)} không có Nhập Môn`);
  const lock = locked(state, def, content);
  if (lock) return fail(lock);
  const steps = def.chain.steps;
  if (!isInt(cmd.index) || cmd.index < 0 || cmd.index >= steps.length) return fail(`Nhập Môn ${def.id} không có bước ${String(cmd.index)}`);

  // Lượt đang chạy trước; bước này chưa nhận được ở đó mà lượt vừa hết (graceDays) còn nhận được thì nhận ở lượt vừa hết.
  const grace = Math.max(0, content.events.graceDays) * DAY_MS;
  const cands: ActiveEvent[] = [];
  const live = activeEvents(now, content).find(r => r.def.id === def.id);
  if (live) cands.push(live);
  for (const key of [def.id, prevKey(def.id)]) {
    const q = state.events[key];
    if (!q || q.run === live?.run) continue;
    const r = runByKey(def, q.run, content);
    if (r && r.endAt <= now && now < r.endAt + grace) cands.push(r);
  }
  if (cands.length === 0) return fail('Sự kiện chưa mở hoặc đã kết thúc');
  const urLocked = serverUrLocked(ctx);
  let pick: { r: ActiveEvent; p: EventProgress; featured: string | null } | null = null;
  let error = '';
  for (const r of cands) {
    const p = progressOf(state, def.id, r.run);
    const featured = eventFeaturedUr(r, content);
    const e = stepError(def, p, cmd.index, featured, urLocked);
    if (!e) { pick = { r, p, featured: shardHero(featured, urLocked) }; break; }
    error ||= e;
  }
  if (!pick) return fail(error);

  const s: EventChainStep = steps[cmd.index]!;
  const reward = mergeReward(stripUnreleasedShards(withFeatured(s.reward, s.featuredShards, pick.featured), content, ctx.now));
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const events = { ...granted.state.events };
  putProgress(events, def, { ...pick.p, chain: { step: cmd.index + 1, n: 0 } });
  const meta: Record<string, number | string | boolean> = { event: def.id, index: cmd.index, step: true };
  if (s.featuredShards && pick.featured) meta['featured'] = pick.featured;
  return ok({ ...granted.state, events }, { reward, cost: [], meta });
}

// Màn Sự kiện

export function chainView(def: EventDef, p: EventProgress, featured: string | null, urLocked = false): EventChainView | null {
  const list = def.chain?.steps;
  if (!list) return null;
  const c = chainOf(p);
  const current = Math.min(Math.max(0, c.step), list.length);
  const shard = shardHero(featured, urLocked);
  const steps = list.map((s, index) => ({
    index, target: s.target,
    n: index < current ? s.target : index === current ? Math.min(c.n, s.target) : 0,
    done: index < current, current: index === current,
    resolved: withFeatured(s.reward, s.featuredShards, shard),
    ...(s.goto ? { goto: s.goto } : {})
  }));
  const cur = list[current];
  const canClaim = !!cur && c.n >= cur.target && !featuredBlock(cur.featuredShards, cur.reward.length > 0, featured, urLocked, '');
  return { steps, current, canClaim };
}
