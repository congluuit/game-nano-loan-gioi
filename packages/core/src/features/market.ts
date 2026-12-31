// Chợ Phiên Giành Sạp. Số liệu ở @nxt/data market.json.
//   - Kiện hàng nằm ở state của chủ sạp. Lấy kiện (market_robbed, lệnh hệ thống) và nhận hàng (market_collect) cùng chạy trong
//     PlayerActor của chủ nên không có lúc nào một kiện vừa bị lấy vừa được giao, hay bị hai người lấy.
//   - D1 market_stalls chỉ là bản chép (marketStall) để hàng xóm xem và để chụp đội giữ sạp.
//   - Trận giành mode 'market': key là <chủ sạp>:<phiên>:<ô>, args.team là đội đi giành, args.target là id món nợ khi đi đòi.
//   - Lúc nộp trận thắng, hook apps/api hỏi chủ sạp trước rồi mới đưa kết quả vào ctx.ext.market.result.
import { GRID_CELLS, hashSeed, Rng, teamPower } from '@nxt/sim';
import type { BattleInput, StatKey, UnitInput } from '@nxt/sim';
import { gameDayStart, isFront, marketData, marketSession, marketSplit, marketTierAt } from '@nxt/data';
import type { MarketSession, Reward } from '@nxt/data';
import type { ApplyResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { teamInputOf } from '../heroInput';
import { lineupOf } from '../lineups';
import type { BattleSession, FeatureBattleSpec, PlayerState, Slot } from '../state';
import type { FeatureModule } from './types';
import { dayKey } from '../reducers/daily';
import { heroAway } from '../reducers/expedition';
import { grant } from '../reducers/items';
import { fail, isInt, ok } from '../reducers/util';
import { unreleasedHeroes } from '../release';
import { isUnlocked, unlockLabel } from '../unlocks';

const MINUTE = 60_000;
const DAY = 86_400_000;
const RAIDS_KEPT = 20;
const HOME_STATS: readonly StatKey[] = ['hp', 'atk'];
const OFFLINE = 'Chợ cần có mạng mới họp được';

/** go đang gánh hoặc chờ nhận, done đã giao, lost bị giành. Kiện done, lost giữ tới hết phiên để ô không giao lại được. */
export interface MarketCrate { s: string; i: number; t: number; h: string; at: number; end: number; st: 'go' | 'done' | 'lost'; by?: string }

/** Món nợ: người đã giành kiện của mình. used là đã đi đòi, paid là đòi được. */
export interface MarketDebt { id: string; by: string; name: string; avatar?: string; t: number; at: number; used?: true; paid?: true }

export interface MarketState {
  crates: MarketCrate[];
  defense: Slot[];
  /** Đội đi giành lần trước, để lần sau khỏi chọn lại. */
  team: Slot[];
  day: string;
  raids: number;
  lost: number;
  shield: number;
  watch?: { s: string; by: string; name: string; until: number };
  /** Phiên đã đi trông hộ. */
  watched?: string;
  debts: MarketDebt[];
  /** Lượt bị giành đã xử lý: gửi lại cùng id thì trả đúng kết quả cũ. */
  seen: { id: string; ok: boolean }[];
  total: number;
}

export interface MarketTarget { id: string; name: string; s: string; i: number; t: number; units: UnitInput[] }

/** Dữ liệu hook market của apps/api điền; có mặt nghĩa là lệnh chạy ở server. error là lý do từ chối. */
export interface MarketExt {
  raid?: MarketTarget | { error: string };
  result?: { taken: boolean };
  guard?: { name: string } | { error: string };
}

/** Bản chép sạp cho người khác xem. */
export interface MarketStall {
  crates: { s: string; i: number; t: number; h: string; end: number }[];
  units: UnitInput[];
  power: number;
  /** Kiện cuối cùng còn đi đường tới lúc nào. */
  until: number;
  /** Chưa tới lúc này thì không giành được (để yên, có người trông, mất đủ kiện trong ngày). */
  safe: number;
  level: number;
}

/** Đội giữ sạp cho người khác xem, không kèm chỉ số. */
export type MarketGuard = Pick<UnitInput, 'heroId' | 'cell' | 'level' | 'star' | 'skin'>;

/** Một sạp gửi về máy người chơi. */
export interface MarketNeighbor {
  id: string;
  name: string;
  avatar?: string;
  frame?: string;
  friend?: boolean;
  debt?: boolean;
  stall: Omit<MarketStall, 'units'> & { units: MarketGuard[] };
}

export type MarketCommand =
  | { kind: 'market_assign'; picks: { slot: number; hero: string }[] }
  | { kind: 'market_collect' }
  | { kind: 'market_set_defense'; team: Slot[] }
  | { kind: 'market_guard'; friend: string }
  | { kind: 'market_robbed'; raid: string; by: string; name: string; avatar?: string; session: string; slot: number; revenge?: boolean }
  | { kind: 'market_watched'; by: string; name: string }
  | { kind: 'dev_market' };

type Opts = { now: number; content: GameContent };

const EMPTY: MarketState = { crates: [], defense: [], team: [], day: '', raids: 0, lost: 0, shield: 0, debts: [], seen: [], total: 0 };

const sessionAt = (o: Opts): MarketSession => marketSession(o.now, o.content.economy.daily);

/** Nhánh chợ của hôm nay, bỏ kiện, nợ đã cũ. */
function current(state: PlayerState, o: Opts): MarketState {
  const m = state.market ?? EMPTY;
  const day = dayKey(o.now, o.content.economy.daily);
  const s = sessionAt(o).id;
  return {
    ...m, ...(m.day === day ? {} : { day, raids: 0, lost: 0 }),
    crates: m.crates.filter(c => c.s === s || (c.st === 'go' && c.end + marketData.keepDays * DAY > o.now)),
    debts: m.debts.filter(d => d.at + marketData.debt.days * DAY > o.now)
  };
}

const lockedError = (state: PlayerState, content: GameContent): string =>
  isUnlocked(marketData.feature, state, content) ? '' : `Chợ Phiên ${unlockLabel(marketData.feature, content).toLowerCase()}`;

/** Bậc kiện ở ô slot của phiên: tất định theo người chơi và phiên, không cần lệnh mở phiên. */
export const marketTier = (state: PlayerState, session: string, slot: number): number =>
  marketTierAt(new Rng(hashSeed('market', state.profile.createdAt, session, slot)).next());

export function marketMinutes(tier: number, heroId: string, content: GameContent): number {
  const m = marketData.tiers[tier - 1]!.minutes;
  return content.sim.heroes[heroId]?.rarity === marketData.fast.rarity ? m * marketData.fast.mult : m;
}

function carryError(state: PlayerState, m: MarketState, hero: string, session: string, o: Opts): string {
  if (!state.heroes[hero] || !o.content.sim.heroes[hero] || unreleasedHeroes(o.content, o.now).has(hero)) return 'Tướng này chưa về đội';
  if (heroAway(state, hero)) return 'Tướng này đang đi công tác';
  if (m.crates.some(c => c.h === hero && (c.s === session || (c.st === 'go' && c.end > o.now)))) return 'Mỗi tướng chỉ gánh một kiện mỗi phiên';
  return '';
}

/** Tướng còn gánh được ở phiên này. */
export function marketCarriers(state: PlayerState, o: Opts): string[] {
  const m = current(state, o);
  const s = sessionAt(o).id;
  return o.content.heroOrder.filter(h => state.heroes[h] && !carryError(state, m, h, s, o));
}

/** Tự chia: kiện lâu nhất cho tướng nhanh trước. */
export function marketAutoPicks(state: PlayerState, o: Opts): { slot: number; hero: string }[] {
  const v = marketView(state, o);
  const fast = (h: string) => (o.content.sim.heroes[h]!.rarity === marketData.fast.rarity ? 0 : 1);
  const free = marketCarriers(state, o).sort((a, b) => fast(a) - fast(b));
  return v.slots.filter(x => x.status === 'idle').sort((a, b) => b.tier - a.tier).slice(0, free.length)
    .map((x, i) => ({ slot: x.slot, hero: free[i]! }));
}

/** Xếp ô cho đội vài tướng: vai đứng trước ở hàng đầu, còn lại hàng sau. */
export function marketPlace(ids: readonly string[], content: GameContent): Slot[] {
  const front = [1, 0, 2], back = [7, 6, 8];
  return ids.map(heroId => ({ heroId, cell: (isFront(heroId) ? front : back).shift()! }));
}

function teamError(state: PlayerState, team: unknown, content: GameContent): string {
  const need = marketData.raid.team;
  if (!Array.isArray(team) || team.length !== need) return `Cần chọn đủ ${need} tướng`;
  const slots = team as (Partial<Slot> | null)[];
  if (slots.some(s => !s || typeof s.heroId !== 'string' || !state.heroes[s.heroId] || !content.sim.heroes[s.heroId])) return 'Có tướng chưa về đội';
  if (slots.some(s => !isInt(s!.cell) || s!.cell < 0 || s!.cell >= GRID_CELLS)) return 'Ô đứng không hợp lệ';
  if (new Set(slots.map(s => s!.heroId)).size !== need || new Set(slots.map(s => s!.cell)).size !== need) return 'Mỗi tướng chỉ đứng một ô, mỗi ô một tướng';
  return '';
}

const plain = (team: readonly Slot[]): Slot[] => team.map(s => ({ heroId: s.heroId, cell: s.cell }));

/** Đội giữ sạp: đội đã xếp, chưa xếp thì ba tướng mạnh nhất đội chiến dịch. */
export function marketDefense(state: PlayerState, content: GameContent): Slot[] {
  const own = state.market?.defense ?? [];
  if (!teamError(state, own, content)) return plain(own);
  const main = lineupOf(state, 'campaign').filter(s => state.heroes[s.heroId] && content.sim.heroes[s.heroId]);
  const slots = main.length >= marketData.raid.team ? main : content.heroOrder.filter(h => state.heroes[h]).map(heroId => ({ heroId, cell: 0 }));
  const units = teamInputOf(state, slots, content);
  const top = units.map(u => ({ id: u.heroId, p: teamPower([u], content.sim) })).sort((a, b) => b.p - a.p).slice(0, marketData.raid.team);
  return marketPlace(top.map(x => x.id), content);
}

const levelOf = (total: number): number => marketData.levels.filter(n => total >= n).length;

/** Mốc hết ngày game chứa now. */
const dayEnd = (o: Opts): number => gameDayStart(dayKey(o.now, o.content.economy.daily), o.content.economy.daily) + DAY;

const safeUntil = (m: MarketState, o: Opts): number =>
  Math.max(m.shield, m.watch?.until ?? 0, m.lost >= marketData.raid.lostPerDay ? dayEnd(o) : 0);

/** Tới lúc nào thì sạp hết được để yên. */
export const marketStallSafe = (state: PlayerState, o: Opts): number => safeUntil(current(state, o), o);

export function marketStall(state: PlayerState, o: Opts): MarketStall {
  const m = current(state, o);
  const crates = m.crates.filter(c => c.st === 'go' && c.end > o.now).map(({ s, i, t, h, end }) => ({ s, i, t, h, end }));
  const units = teamInputOf(state, marketDefense(state, o.content), o.content);
  return {
    crates, units, power: units.length ? Math.round(teamPower(units, o.content.sim)) : 0,
    until: Math.max(0, ...crates.map(c => c.end)), safe: safeUntil(m, o), level: levelOf(m.total)
  };
}

/** Riêng kiện này có giành được không: bậc thấp, sắp tới nơi, hoặc null là được. */
export const marketSlotError = (c: { t: number; end: number }, now: number): 'cheap' | 'soon' | null =>
  c.t < marketData.raid.minTier ? 'cheap' : c.end - now < marketData.raid.marginSeconds * 1000 ? 'soon' : null;

/** Kiện ở ô slot của sạp có mở trận giành được lúc này không; rỗng là được. */
export function marketStallError(stall: MarketStall, session: string, slot: number, now: number): string {
  const c = stall.crates.find(x => x.s === session && x.i === slot);
  if (!c) return 'Kiện này đã giao xong hoặc bị người khác lấy rồi';
  const why = marketSlotError(c, now);
  if (why === 'cheap') return 'Hàng rẻ quá, không ai đi giành';
  if (stall.safe > now) return 'Sạp này đang được để yên, ghé lại sau nhé';
  if (why === 'soon') return 'Kiện này sắp tới nơi, không kịp nữa rồi';
  return stall.units.length ? '' : 'Sạp này chưa có ai giữ';
}

export const marketKey = (target: string, session: string, slot: number): string => `${target}:${session}:${slot}`;

/** Tách key trận giành từ cuối lên vì id người chơi có thể chứa dấu hai chấm. */
export function marketKeyOf(key: string): { target: string; session: string; slot: number } | null {
  const m = /^(.+):(\d{4}-\d\d-\d\d\.\d):(\d)$/.exec(key);
  return m ? { target: m[1]!, session: m[2]!, slot: Number(m[3]) } : null;
}

/** Phần kiểm bằng state của người đi giành; hook gọi trước khi đọc D1. */
export function marketRaidError(state: PlayerState, spec: FeatureBattleSpec, o: Opts): string {
  const locked = lockedError(state, o.content);
  if (locked) return locked;
  const key = marketKeyOf(spec.key);
  if (!key) return 'Kiện hàng không hợp lệ';
  const bad = teamError(state, spec.args?.team, o.content);
  if (bad) return bad;
  const m = current(state, o);
  const debtId = spec.args?.target;
  if (debtId) {
    const debt = m.debts.find(d => d.id === debtId);
    if (!debt || debt.by !== key.target) return 'Món nợ này đã quá hạn';
    return debt.used ? 'Món nợ này đã đi đòi rồi' : '';
  }
  return m.raids >= marketData.raid.perDay ? 'Hôm nay hết lượt đi giành rồi, mai đi tiếp nhé' : '';
}

export function marketGuardError(state: PlayerState, o: Opts): string {
  const locked = lockedError(state, o.content);
  if (locked) return locked;
  return current(state, o).watched === sessionAt(o).id ? 'Phiên này bạn đã trông hộ rồi' : '';
}

export type MarketSlotStatus = 'idle' | 'carrying' | 'ready' | 'done' | 'lost';
export interface MarketSlotView { slot: number; tier: number; minutes: number; coins: number; status: MarketSlotStatus; crate?: MarketCrate }

export interface MarketView {
  unlocked: boolean;
  label: string;
  session: MarketSession;
  slots: MarketSlotView[];
  /** Số kiện đã tới nơi, kể cả của phiên trước, và Xu Chợ nhận được. */
  ready: number;
  readyCoins: number;
  raidsLeft: number;
  lostToday: number;
  shield: number;
  watch: { name: string; until: number } | null;
  watched: boolean;
  debts: MarketDebt[];
  defense: Slot[];
  team: Slot[];
  total: number;
  level: number;
}

export function marketView(state: PlayerState, o: Opts): MarketView {
  const m = current(state, o);
  const session = sessionAt(o);
  const done = m.crates.filter(c => c.st === 'go' && c.end <= o.now);
  const status = (c?: MarketCrate): MarketSlotStatus => (!c ? 'idle' : c.st !== 'go' ? c.st : c.end > o.now ? 'carrying' : 'ready');
  return {
    unlocked: isUnlocked(marketData.feature, state, o.content), label: unlockLabel(marketData.feature, o.content), session,
    slots: Array.from({ length: marketData.slots }, (_, slot) => {
      const crate = m.crates.find(c => c.s === session.id && c.i === slot);
      const tier = crate?.t ?? marketTier(state, session.id, slot);
      const t = marketData.tiers[tier - 1]!;
      return { slot, tier, minutes: t.minutes, coins: t.coins, status: status(crate), ...(crate ? { crate } : {}) };
    }),
    ready: done.length, readyCoins: done.reduce((a, c) => a + marketData.tiers[c.t - 1]!.coins, 0),
    raidsLeft: Math.max(0, marketData.raid.perDay - m.raids), lostToday: m.lost,
    shield: m.shield > o.now ? m.shield : 0, watch: m.watch && m.watch.until > o.now ? { name: m.watch.name, until: m.watch.until } : null,
    watched: m.watched === session.id, debts: m.debts, defense: marketDefense(state, o.content), team: m.team,
    total: m.total, level: levelOf(m.total)
  };
}

const coins = (qty: number): Reward => [{ item: marketData.coin, qty }];

function assign(state: PlayerState, cmd: Extract<MarketCommand, { kind: 'market_assign' }>, ctx: Ctx): ApplyResult {
  const locked = lockedError(state, ctx.content);
  if (locked) return fail(locked);
  if (!ctx.ext?.market) return fail(OFFLINE);
  if (!Array.isArray(cmd.picks) || !cmd.picks.length || cmd.picks.length > marketData.slots) return fail('Chưa chọn kiện nào để giao');
  const s = sessionAt(ctx);
  const m = current(state, ctx);
  for (const p of cmd.picks) {
    if (!p || !isInt(p.slot) || p.slot < 0 || p.slot >= marketData.slots || typeof p.hero !== 'string') return fail('Kiện hàng không hợp lệ');
    if (m.crates.some(c => c.s === s.id && c.i === p.slot)) return fail('Kiện này đã giao cho người khác gánh');
    const err = carryError(state, m, p.hero, s.id, ctx);
    if (err) return fail(err);
    const t = marketTier(state, s.id, p.slot);
    m.crates.push({ s: s.id, i: p.slot, t, h: p.hero, at: ctx.now, end: ctx.now + Math.round(marketMinutes(t, p.hero, ctx.content) * MINUTE), st: 'go' });
  }
  return ok({ ...state, market: m }, { reward: [], cost: [], meta: { marketCrates: cmd.picks.length } });
}

function collect(state: PlayerState, ctx: Ctx): ApplyResult {
  if (!ctx.ext?.market) return fail(OFFLINE);
  const m = current(state, ctx);
  const ready = m.crates.filter(c => c.st === 'go' && c.end <= ctx.now);
  if (!ready.length) return fail('Chưa có kiện nào tới nơi');
  const reward = coins(ready.reduce((a, c) => a + marketData.tiers[c.t - 1]!.coins, 0));
  const got = grant({
    ...state, market: { ...m, total: m.total + ready.length, crates: m.crates.map(c => (ready.includes(c) ? { ...c, st: 'done' as const } : c)) }
  }, reward, ctx);
  return got.ok ? ok(got.state, { reward, cost: [], meta: { marketCrates: ready.length } }) : fail(got.error);
}

function guard(state: PlayerState, ctx: Ctx): ApplyResult {
  const err = marketGuardError(state, ctx);
  if (err) return fail(err);
  const g = ctx.ext?.market?.guard;
  if (!g) return fail(OFFLINE);
  if ('error' in g) return fail(g.error);
  const reward = marketData.guard.reward;
  const got = grant({ ...state, market: { ...current(state, ctx), watched: sessionAt(ctx).id } }, reward, ctx);
  return got.ok ? ok(got.state, { reward, cost: [], meta: { marketGuard: g.name } }) : fail(got.error);
}

/** Chủ sạp xét lượt giành. Luôn ok để hook đọc meta.taken; không lấy được thì state chỉ nhớ id lượt. */
function robbed(state: PlayerState, cmd: Extract<MarketCommand, { kind: 'market_robbed' }>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh hệ thống');
  if (typeof cmd.raid !== 'string' || !cmd.raid || typeof cmd.by !== 'string' || !cmd.by) return fail('Thiếu lượt giành');
  const m = current(state, ctx);
  const old = m.seen.find(x => x.id === cmd.raid);
  if (old) return ok(state, { reward: [], cost: [], meta: { taken: old.ok, dup: true } });
  const c = m.crates.find(x => x.s === cmd.session && x.i === cmd.slot);
  const taken = !!c && c.st === 'go' && c.end > ctx.now && c.t >= marketData.raid.minTier && safeUntil(m, ctx) <= ctx.now;
  const next: MarketState = { ...m, seen: [...m.seen, { id: cmd.raid, ok: taken }].slice(-RAIDS_KEPT) };
  if (!taken) return ok({ ...state, market: next }, { reward: [], cost: [], meta: { taken: false } });
  next.crates = m.crates.map(x => (x === c ? { ...x, st: 'lost' as const, by: cmd.name } : x));
  next.lost = m.lost + 1;
  next.shield = ctx.now + marketData.raid.shieldMinutes * MINUTE;
  // Kiện bị đòi nợ không ghi nợ mới, để hai người không đòi qua đòi lại mãi.
  if (!cmd.revenge) {
    const debt: MarketDebt = { id: cmd.raid, by: cmd.by, name: cmd.name, ...(cmd.avatar ? { avatar: cmd.avatar } : {}), t: c.t, at: ctx.now };
    next.debts = [...m.debts, debt].slice(-marketData.debt.max);
  }
  const reward = coins(marketSplit(c.t).kept);
  const got = grant({ ...state, market: next }, reward, ctx);
  return got.ok ? ok(got.state, { reward, cost: [], meta: { taken: true } }) : fail(got.error);
}

function watched(state: PlayerState, cmd: Extract<MarketCommand, { kind: 'market_watched' }>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh hệ thống');
  const s = sessionAt(ctx).id;
  const m = current(state, ctx);
  if (m.watch?.s === s) return m.watch.by === cmd.by ? ok(state, { reward: [], cost: [], meta: { dup: true } }) : fail('Sạp này phiên nay có người trông rồi');
  if (!m.crates.some(c => c.st === 'go' && c.end > ctx.now)) return fail('Sạp bạn ấy chưa có hàng đi đường để trông');
  const watch = { s, by: cmd.by, name: cmd.name, until: ctx.now + marketData.guard.minutes * MINUTE };
  return ok({ ...state, market: { ...m, watch } }, { reward: [], cost: [] });
}

/** Phần giữ trong phiên trận: hai đội chụp lúc mở trận. */
interface RunSnap { target: string; name: string; s: string; i: number; t: number; left: UnitInput[]; right: UnitInput[]; debt?: string }

export const marketRun = (session: Pick<BattleSession, 'snap'>): RunSnap => JSON.parse(session.snap ?? '{}') as RunSnap;

/** side là phe được cộng chỉ số: chủ sạp, hoặc phe đi đòi nợ (người vừa thua họ mà còn chịu thiệt thì không đòi nổi). */
export const marketInput = (seed: number, left: UnitInput[], right: UnitInput[], side: 0 | 1 = 1): BattleInput => ({
  seed, left: { units: left, combo: true, synergy: true }, right: { units: right, combo: true, synergy: true }, maxTime: marketData.raid.maxTime,
  modifiers: HOME_STATS.map(stat => ({ kind: 'stat' as const, side, stat, value: marketData.raid.home }))
});

export const marketFeature: FeatureModule<MarketCommand> = {
  kinds: ['market_assign', 'market_collect', 'market_set_defense', 'market_guard', 'market_robbed', 'market_watched', 'dev_market'],

  apply(state, cmd, ctx) {
    switch (cmd.kind) {
      case 'market_assign': return assign(state, cmd, ctx);
      case 'market_collect': return collect(state, ctx);
      case 'market_guard': return guard(state, ctx);
      case 'market_robbed': return robbed(state, cmd, ctx);
      case 'market_watched': return watched(state, cmd, ctx);
      case 'market_set_defense': {
        const err = lockedError(state, ctx.content) || teamError(state, cmd.team, ctx.content);
        return err ? fail(err) : ok({ ...state, market: { ...current(state, ctx), defense: plain(cmd.team) } }, { reward: [], cost: [] });
      }
      case 'dev_market': {
        if (!ctx.dev) return fail('Chỉ dùng ở bản dev');
        // Kiện đang gánh tới nơi ngay, trả lại lượt trong ngày.
        const m = current(state, ctx);
        const crates = m.crates.map(c => (c.st === 'go' ? { ...c, end: Math.min(c.end, ctx.now) } : c));
        return ok({ ...state, market: { ...m, crates, raids: 0, lost: 0, shield: 0 } }, { reward: [], cost: [] });
      }
    }
  },

  battle: {
    mode: 'market',
    start(state, spec, ctx) {
      const err = marketRaidError(state, spec, ctx);
      if (err) return { ok: false, error: err };
      const r = ctx.ext?.market?.raid;
      if (!r) return { ok: false, error: OFFLINE };
      if ('error' in r) return { ok: false, error: r.error };
      const key = marketKeyOf(spec.key)!;
      if (r.id !== key.target || r.s !== key.session || r.i !== key.slot) return { ok: false, error: 'Kiện hàng không hợp lệ' };
      const m = current(state, ctx);
      const team = plain(spec.args!.team!);
      const debt = spec.args!.target;
      const market: MarketState = debt
        ? { ...m, team, debts: m.debts.map(d => (d.id === debt ? { ...d, used: true as const } : d)) }
        : { ...m, team, raids: m.raids + 1 };
      const run: RunSnap = { target: r.id, name: r.name, s: r.s, i: r.i, t: r.t, left: teamInputOf(state, team, ctx.content), right: r.units, ...(debt ? { debt } : {}) };
      return { ok: true, state: { ...state, market }, snap: JSON.stringify(run) };
    },
    input(_state, session) {
      const run = marketRun(session);
      return marketInput(session.seed, run.left, run.right, run.debt ? 0 : 1);
    },
    settle(state, session, log, ctx) {
      if (log.inputs?.length) return fail('Trận giành sạp để đội tự đánh');
      const run = marketRun(session);
      const won = log.winner === 0;
      const taken = won && ctx.ext?.market?.result?.taken === true;
      const meta = { marketWon: won, marketTaken: taken, marketTier: run.t, marketName: run.name, marketCoins: taken ? marketSplit(run.t).taken : 0 };
      const m = current(state, ctx);
      if (!taken) {
        if (!won) return ok(state, { reward: [], cost: [], meta });
        // Thắng mà kiện không còn thì trả lại lượt của ngày mở trận, hoặc lượt đòi nợ.
        const market = run.debt
          ? { ...m, debts: m.debts.map(d => { const { used: _, ...rest } = d; return d.id === run.debt ? rest : d; }) }
          : { ...m, raids: Math.max(0, m.raids - (dayKey(session.at, ctx.content.economy.daily) === m.day ? 1 : 0)) };
        return ok({ ...state, market }, { reward: [], cost: [], meta });
      }
      const market = run.debt ? { ...m, debts: m.debts.map(d => (d.id === run.debt ? { ...d, paid: true as const } : d)) } : m;
      const reward = coins(meta.marketCoins);
      const got = grant({ ...state, market }, reward, ctx);
      return got.ok ? ok(got.state, { reward, cost: [], meta }) : fail(got.error);
    }
  },

  clean(s, raw) {
    const r = raw['market'];
    if (!r || typeof r !== 'object') return;
    const m = r as Record<string, unknown>;
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
    const str = (v: unknown): v is string => typeof v === 'string' && v !== '';
    const count = (v: unknown) => (isInt(v) && v > 0 ? v : 0);
    const slots = (v: unknown): Slot[] => list(v).filter(x => str(x['heroId']) && isInt(x['cell'])).map(x => ({ heroId: x['heroId'] as string, cell: x['cell'] as number })).slice(0, marketData.raid.team);
    const tier = (v: unknown): v is number => isInt(v) && v >= 1 && v <= marketData.tiers.length;
    const w = m['watch'] && typeof m['watch'] === 'object' ? m['watch'] as Record<string, unknown> : null;
    s.market = {
      crates: list(m['crates'])
        .filter(c => str(c['s']) && isInt(c['i']) && tier(c['t']) && str(c['h']) && isInt(c['at']) && isInt(c['end']) && ['go', 'done', 'lost'].includes(c['st'] as string))
        .map(c => ({ s: c['s'], i: c['i'], t: c['t'], h: c['h'], at: c['at'], end: c['end'], st: c['st'], ...(str(c['by']) ? { by: c['by'] } : {}) }) as MarketCrate),
      defense: slots(m['defense']), team: slots(m['team']), day: str(m['day']) ? m['day'] : '',
      raids: count(m['raids']), lost: count(m['lost']), shield: count(m['shield']), total: count(m['total']),
      debts: list(m['debts']).filter(d => str(d['id']) && str(d['by']) && tier(d['t']) && isInt(d['at'])).map(d => ({
        id: d['id'], by: d['by'], name: str(d['name']) ? d['name'] : '', t: d['t'], at: d['at'], ...(str(d['avatar']) ? { avatar: d['avatar'] } : {}),
        ...(d['used'] === true ? { used: true } : {}), ...(d['paid'] === true ? { paid: true } : {})
      }) as MarketDebt).slice(-marketData.debt.max),
      seen: list(m['seen']).filter(x => str(x['id'])).map(x => ({ id: x['id'] as string, ok: x['ok'] === true })).slice(-RAIDS_KEPT),
      ...(w && str(w['s']) && str(w['by']) && isInt(w['until']) ? { watch: { s: w['s'], by: w['by'], name: str(w['name']) ? w['name'] : '', until: w['until'] } } : {}),
      ...(str(m['watched']) ? { watched: m['watched'] } : {})
    };
  }
};
