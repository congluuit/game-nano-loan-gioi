// Đi Công Tác; quy ước dữ liệu ở expeditions.ts của @nxt/data.
//   - expeditionSlots: số công tác chạy cùng lúc (slotsMonthly khi thẻ tháng còn hạn: entitlements.monthlyCardUntil > now).
//   - expeditionSeed, expeditionBoardOf: bảng đơn hôm nay sinh tất định từ profile.createdAt, ngày game, số lần đổi đơn.
//   - heroAway: tướng đang đi (có trong một lượt chưa nhận). place, set_lineup từ chối tướng đang đi (reducers/hero.ts).
//   - heroLineupKey: khóa đội đầu tiên có tướng (mọi khóa cố định rồi Tháp Phe), không có thì null. expedition_start từ chối.
//   - expeditionView: trạng thái cho màn Đi Công Tác.
//   - expedition_start: kiểm mở khóa, đơn có trên bảng hôm nay và chưa nhận, còn ô, đúng số tướng, tướng sở hữu, không trùng,
//     không đang đi, không ở đội hình nào; thưởng chốt lúc gửi theo ải đã qua và đủ yêu cầu hay không. Sang ngày mới thì bảng
//     mới (expeditionToday đọc nhánh lệch ngày như rỗng), lượt đang đi giữ nguyên và nhận được bất cứ lúc nào sau endsAt.
//   - expedition_claim, expedition_claim_all: cộng thưởng đã chốt, bỏ lượt (tướng hết "đang đi"), done tăng. Không kiểm mở khóa
//     (lượt chỉ có khi đã mở).
//   - expedition_refresh: refresh.free lần đầu mỗi ngày miễn phí, sau đó refresh.gem[lần trả] kim cương, hết bảng thì từ chối.
//     Đếm ở expeditions.refreshes (không dùng daily.counters).
//   - expedition_rush: Vé Công Tác (d.rush.item, bán ở Tiệm Tình Bạn) cho lượt chưa về: tiêu 1 vé, lượt về ngay và nhận luôn như
//     expedition_claim (cost là vé, phát expedition_done như nhận thường). Lượt đã về thì từ chối để không phí vé.
//   - dev_set_expedition: finish đặt mọi lượt xong ngay, resetDay xóa bảng hôm nay.
import { expeditionBoard, expeditionMatches, expeditionMission, expeditionReward, mergeReward } from '@nxt/data';
import type { ExpeditionNeed, Reward } from '@nxt/data';
import { hashSeed } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { LINEUP_KEYS, factionLineupKey, lineupFaction, lineupOf } from '../lineups';
import type { LineupKey } from '../lineups';
import type { ExpeditionRun, ExpeditionState, HeroId, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { boostReward, eventDropMult } from './events';
import { grant, spend } from './items';
import { fail, isInt, ok } from './util';

/** Khóa daily.counters dành cho đếm lần đổi đơn; reducer đếm ở expeditions.refreshes nên khóa này không dùng. */
export const EXPEDITION_REFRESH_COUNTER = 'expedition_refresh';

export function expeditionSlots(state: PlayerState, now: number, content: GameContent): number {
  const d = content.expedition;
  return state.entitlements.monthlyCardUntil > now ? d.slotsMonthly : d.slots;
}

export function expeditionSeed(state: PlayerState, day: string, refreshes: number): number {
  return hashSeed('expedition', state.profile.createdAt, day, refreshes);
}

/** Ngày game hiện tại và số lần đổi đơn, đơn đã nhận của hôm nay (nhánh lệch ngày đọc như rỗng). */
export function expeditionToday(state: PlayerState, now: number, content: GameContent): { day: string; refreshes: number; taken: number[] } {
  const day = dayKey(now, content.economy.daily);
  const e = state.expeditions;
  return e.day === day ? { day, refreshes: e.refreshes, taken: e.taken } : { day, refreshes: 0, taken: [] };
}

export function heroAway(state: PlayerState, heroId: HeroId): boolean {
  return state.expeditions.runs.some(r => r.heroes.includes(heroId));
}

/** Khóa đội đầu tiên có tướng: các khóa cố định theo LINEUP_KEYS rồi Tháp Phe theo thứ tự phe. Không có thì null. */
export function heroLineupKey(state: PlayerState, heroId: HeroId, content: GameContent): LineupKey | null {
  for (const k of LINEUP_KEYS) if (lineupOf(state, k).some(s => s.heroId === heroId)) return k;
  for (const f of Object.keys(content.sim.factions)) {
    const k = factionLineupKey(f);
    if (lineupOf(state, k).some(s => s.heroId === heroId)) return k;
  }
  return null;
}

export interface ExpeditionOfferView {
  index: number;
  mission: string;
  hours: number;
  /** Số tướng phải gửi. */
  heroes: number;
  need: ExpeditionNeed;
  /** Thưởng nếu gửi lúc này: không đủ yêu cầu, đủ yêu cầu. */
  reward: Reward;
  metReward: Reward;
  /** Đã nhận đi hôm nay. */
  taken: boolean;
}

export interface ExpeditionRunView extends ExpeditionRun {
  /** Mili giây còn lại (0 khi xong). */
  left: number;
  done: boolean;
}

export interface ExpeditionView {
  unlocked: boolean;
  lock: string;
  slots: number;
  /** Số lượt đang đi (cả đã xong chờ nhận). */
  used: number;
  board: ExpeditionOfferView[];
  runs: ExpeditionRunView[];
  /** Số lượt đã xong chờ nhận. */
  ready: number;
  /** Lượt đổi đơn miễn phí còn hôm nay; giá kim cương lần trả kế (null là hết lượt). */
  refreshFree: number;
  refreshGem: number | null;
  /** Tướng đang đi. */
  away: HeroId[];
  /** Tướng đang ở đội hình (không gửi được) kèm khóa đội. */
  busy: Record<HeroId, LineupKey>;
}

export function expeditionView(state: PlayerState, ctx: { now: number; content: GameContent }): ExpeditionView {
  const { now, content } = ctx;
  const d = content.expedition;
  const unlocked = isUnlocked(d.feature, state, content);
  const today = expeditionToday(state, now, content);
  const stage = state.campaign.cleared;
  const board: ExpeditionOfferView[] = expeditionBoard(expeditionSeed(state, today.day, today.refreshes), d).flatMap(o => {
    const m = expeditionMission(o.mission, d);
    if (!m) return [];
    return [{
      index: o.index, mission: o.mission, hours: o.hours, heroes: m.heroes, need: m.need,
      reward: expeditionReward(m, o.hours, stage, false, d), metReward: expeditionReward(m, o.hours, stage, true, d),
      taken: today.taken.includes(o.index)
    }];
  });
  const runs = state.expeditions.runs.map(r => ({ ...r, left: Math.max(0, r.endsAt - now), done: now >= r.endsAt }));
  const usedFree = Math.min(d.refresh.free, today.refreshes);
  const paid = Math.max(0, today.refreshes - d.refresh.free);
  const busy: Record<HeroId, LineupKey> = {};
  for (const id of Object.keys(state.heroes)) {
    const k = heroLineupKey(state, id, content);
    if (k) busy[id] = k;
  }
  return {
    unlocked, lock: unlocked ? '' : unlockLabel(d.feature, content),
    slots: expeditionSlots(state, now, content), used: runs.length, board, runs, ready: runs.filter(r => r.done).length,
    refreshFree: d.refresh.free - usedFree, refreshGem: d.refresh.gem[paid] ?? null,
    away: [...new Set(state.expeditions.runs.flatMap(r => r.heroes))], busy
  };
}

/** Số tướng của heroIds khớp yêu cầu của mẫu mission (để UI hiện đủ, thiếu trước khi gửi). */
export function expeditionMet(mission: string, heroIds: readonly HeroId[], content: GameContent): boolean {
  const m = expeditionMission(mission, content.expedition);
  return !!m && expeditionMatches(m.need, heroIds) >= m.need.count;
}

const GEM_ITEM = 'kimcuong';
const HOUR_MS = 3600000;

/** Id lượt: `<ngày game>:<chỉ số đơn>:<số lần đổi đơn>` (duy nhất vì một đơn của một bảng chỉ nhận được một lần). */
export const expeditionRunId = (day: string, offer: number, refreshes: number) => `${day}:${offer}:${refreshes}`;

const LINEUP_LABEL: Record<(typeof LINEUP_KEYS)[number], string> = {
  campaign: 'đội Chiến dịch', tower: 'đội Tháp Thiên Thư', gate: 'đội Giữ Cổng', boss: 'đội Săn Boss', defense: 'đội phòng thủ Đấu trường', maze: 'đội Mê Cung',
  attack: 'Đội 1 đánh ba trận', attack2: 'Đội 2 đánh ba trận', attack3: 'Đội 3 đánh ba trận', defense2: 'Đội 2 phòng thủ Đấu trường', defense3: 'Đội 3 phòng thủ Đấu trường'
};

/** Tên đội của khóa để ghi vào lỗi ("đội Chiến dịch", "đội Tháp Phe Đất Việt"). */
function lineupLabel(key: LineupKey, content: GameContent): string {
  const f = lineupFaction(key);
  if (f !== null) return `đội Tháp Phe ${content.sim.factions[f]?.name ?? f}`;
  return LINEUP_LABEL[key as (typeof LINEUP_KEYS)[number]] ?? key;
}

const heroName = (id: HeroId, content: GameContent) => content.sim.heroes[id]?.name ?? id;

/** "1 giờ 20 phút", "35 phút", "dưới 1 phút" cho thời gian còn lại ms. */
function leftLabel(ms: number): string {
  const min = Math.ceil(ms / 60000);
  if (min <= 0) return 'dưới 1 phút';
  const h = Math.floor(min / 60), m = min % 60;
  return h > 0 ? (m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`) : `${m} phút`;
}

const withExpeditions = (state: PlayerState, expeditions: ExpeditionState): PlayerState => ({ ...state, expeditions });

export function expeditionStart(state: PlayerState, cmd: Extract<Command, { kind: 'expedition_start' }>, ctx: Ctx) {
  const { now, content } = ctx;
  const d = content.expedition;
  if (!isUnlocked(d.feature, state, content)) return fail(unlockLabel(d.feature, content));
  const today = expeditionToday(state, now, content);
  const board = expeditionBoard(expeditionSeed(state, today.day, today.refreshes), d);
  const offer = isInt(cmd.offer) ? board.find(o => o.index === cmd.offer) : undefined;
  if (!offer) return fail(`Không có đơn số ${String(cmd.offer)} trên bảng hôm nay`);
  const m = expeditionMission(offer.mission, d);
  if (!m) return fail(`Không có mẫu công tác ${offer.mission}`);
  const id = expeditionRunId(today.day, offer.index, today.refreshes);
  const e = state.expeditions;
  if (today.taken.includes(offer.index) || e.runs.some(r => r.id === id)) return fail('Đơn này đã nhận rồi, chọn đơn khác');
  const slots = expeditionSlots(state, now, content);
  if (e.runs.length >= slots) return fail(`Hết ô công tác (đang đi ${e.runs.length}/${slots}), nhận lượt đã về trước`);
  const heroes = Array.isArray(cmd.heroes) ? cmd.heroes : [];
  if (heroes.length !== m.heroes) return fail(`Đơn này cần đúng ${m.heroes} tướng, nhận ${heroes.length}`);
  const seen = new Set<string>();
  for (const h of heroes) {
    if (typeof h !== 'string' || !state.heroes[h]) return fail(`Chưa sở hữu tướng ${String(h)}`);
    if (seen.has(h)) return fail(`Tướng ${heroName(h, content)} bị chọn hai lần`);
    seen.add(h);
    if (heroAway(state, h)) return fail(`${heroName(h, content)} đang đi công tác rồi`);
    const k = heroLineupKey(state, h, content);
    if (k) return fail(`${heroName(h, content)} đang ở ${lineupLabel(k, content)}, gỡ ra rồi mới gửi đi được`);
  }
  const met = expeditionMatches(m.need, heroes) >= m.need.count;
  const reward = expeditionReward(m, offer.hours, state.campaign.cleared, met, d);
  const run: ExpeditionRun = {
    id, mission: m.id, offer: offer.index, heroes: [...heroes], hours: offer.hours, startAt: now, endsAt: now + offer.hours * HOUR_MS, reward, met
  };
  const next: ExpeditionState = { ...e, day: today.day, refreshes: today.refreshes, taken: [...today.taken, offer.index], runs: [...e.runs, run] };
  return ok(withExpeditions(state, next), { reward: [], cost: [], meta: { run: id, endsAt: run.endsAt, met } });
}

/** Cộng thưởng của các lượt done và bỏ chúng khỏi runs. Boost drop đích expedition lúc nhận nhân thưởng, làm tròn xuống. */
function claimRuns(state: PlayerState, done: ExpeditionRun[], ctx: Ctx) {
  const mult = eventDropMult(ctx.now, 'expedition', ctx.content);
  const reward = boostReward(mergeReward(done.flatMap(r => r.reward)), mult).filter(r => r.qty > 0);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return granted;
  const ids = new Set(done.map(r => r.id));
  const e = granted.state.expeditions;
  return { ok: true as const, reward, state: withExpeditions(granted.state, { ...e, runs: e.runs.filter(r => !ids.has(r.id)), done: e.done + done.length }) };
}

export function expeditionClaim(state: PlayerState, cmd: Extract<Command, { kind: 'expedition_claim' }>, ctx: Ctx) {
  const run = state.expeditions.runs.find(r => r.id === cmd.run);
  if (!run) return fail(`Không có lượt công tác ${String(cmd.run)}`);
  if (ctx.now < run.endsAt) return fail(`Tướng chưa về, còn ${leftLabel(run.endsAt - ctx.now)}`);
  const r = claimRuns(state, [run], ctx);
  if (!r.ok) return fail(r.error);
  return ok(r.state, { reward: r.reward, cost: [], meta: { met: run.met } });
}

export function expeditionRush(state: PlayerState, cmd: Extract<Command, { kind: 'expedition_rush' }>, ctx: Ctx) {
  const run = state.expeditions.runs.find(r => r.id === cmd.run);
  if (!run) return fail(`Không có lượt công tác ${String(cmd.run)}`);
  if (ctx.now >= run.endsAt) return fail('Tướng đã về rồi, bấm Nhận là được, không cần dùng vé');
  const item = ctx.content.expedition.rush.item;
  const cost = [{ item, qty: 1 }];
  const paid = spend(state, cost, ctx);
  if (!paid) return fail(`Không có ${ctx.content.items[item]?.name ?? 'Vé Công Tác'}, đổi bằng Tim ở Tiệm Tình Bạn`);
  const r = claimRuns(paid, [run], ctx);
  if (!r.ok) return fail(r.error);
  return ok(r.state, { reward: r.reward, cost, meta: { met: run.met } });
}

export function expeditionClaimAll(state: PlayerState, _cmd: Extract<Command, { kind: 'expedition_claim_all' }>, ctx: Ctx) {
  const done = state.expeditions.runs.filter(r => ctx.now >= r.endsAt);
  if (done.length === 0) return fail('Chưa có lượt công tác nào về');
  const r = claimRuns(state, done, ctx);
  if (!r.ok) return fail(r.error);
  return ok(r.state, { reward: r.reward, cost: [], meta: { count: done.length, met: done.filter(x => x.met).length } });
}

export function expeditionRefresh(state: PlayerState, _cmd: Extract<Command, { kind: 'expedition_refresh' }>, ctx: Ctx) {
  const { now, content } = ctx;
  const d = content.expedition;
  if (!isUnlocked(d.feature, state, content)) return fail(unlockLabel(d.feature, content));
  const today = expeditionToday(state, now, content);
  const free = today.refreshes < d.refresh.free;
  const gem = free ? 0 : d.refresh.gem[today.refreshes - d.refresh.free];
  if (gem === undefined) return fail('Hết lượt đổi đơn hôm nay');
  const cost = gem > 0 ? [{ item: GEM_ITEM, qty: gem }] : [];
  const paid = cost.length ? spend(state, cost, ctx) : state;
  if (!paid) return fail(`Không đủ kim cương (cần ${gem}, có ${state.items[GEM_ITEM] ?? 0})`);
  const next: ExpeditionState = { ...paid.expeditions, day: today.day, refreshes: today.refreshes + 1, taken: [] };
  return ok(withExpeditions(paid, next), { reward: [], cost, meta: { free, gem } });
}

export function devSetExpedition(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_expedition' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_set_expedition chỉ chạy ở bản dev');
  let e = state.expeditions;
  if (cmd.finish === true) e = { ...e, runs: e.runs.map(r => (r.endsAt > ctx.now ? { ...r, endsAt: ctx.now } : r)) };
  if (cmd.resetDay === true) e = { ...e, day: '', refreshes: 0, taken: [] };
  return ok(withExpeditions(state, e), { reward: [], cost: [], meta: { runs: e.runs.length, ready: e.runs.filter(r => ctx.now >= r.endsAt).length } });
}
