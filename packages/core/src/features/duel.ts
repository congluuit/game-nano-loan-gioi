// Giải Cân Não. Số liệu và phần tính thuần ở @nxt/data duel.ts, mức tướng ở normalize.ts.
//   - Một lượt: duel_start (trừ vé, lượt tập thì không), duel_pick chọn gói, rồi mua sắm và đánh xen nhau tới khi đủ số trận thắng
//     hoặc thua. Hàng ở quầy suy từ seed của lượt nên mua, khóa, đổi hàng chạy trước ở client được.
//   - Đối thủ của trận kế định ngay sau trận trước để người chơi xem rồi mới chốt đội: ảnh chụp đội người thật cùng số trận thắng
//     (ctx.ext.duel.ghost, server chọn), thiếu thì đội dựng sẵn theo seed.
//   - Mở trận là chốt đội và seed trận; bỏ giữa chừng rồi vào lại vẫn đúng trận đó, nên không đánh thử nhiều lần để chọn kết quả.
import {
  duelBotTeam, duelData, duelFreeCell, duelModifiers, duelOffer, duelPacks, duelPlace, duelPool, duelPrice, duelRelicIds, duelRelics, duelText,
  gameWeekStartOfDay, mazeRelicEffects
} from '@nxt/data';
import type { DuelGood, DuelPack, DuelSlot, DuelTeam, Reward } from '@nxt/data';
import { hashSeed } from '@nxt/sim';
import type { BattleInput, BattleLog, TeamInput } from '@nxt/sim';
import type { ApplyResult } from '../commands';
import { defaultContent } from '../content';
import type { Ctx, GameContent } from '../ctx';
import type { BattleSession, FeatureBattleSpec, PlayerState } from '../state';
import type { FeatureModule } from './types';
import { normalizeTeam } from '../normalize';
import { weekKey } from '../reducers/progression';
import { grant, spend } from '../reducers/items';
import { refillTickets } from '../reducers/tickets';
import { fail, isInt, ok } from '../reducers/util';
import { releasedHeroOrder } from '../release';
import { isUnlocked, unlockLabel } from '../unlocks';

const WEEK_MS = 7 * 86_400_000;
/** Nộ khởi đầu của sim: đặt nộ riêng thì sim không cộng số này nữa. */
const BASE_RAGE = 15;
const CELLS = 9;
const FACE = /^[\p{L}\p{N}_:.-]{1,40}$/u;

export interface DuelFoe extends DuelTeam {
  name: string;
  /** Người thật; thiếu là đội dựng sẵn. */
  playerId?: string;
  avatar?: string;
  frame?: string;
  flag?: string;
}
export interface DuelRun {
  seed: number;
  /** Khóa tuần của bể tướng, giữ nguyên khi lượt kéo sang tuần sau. */
  week: string;
  practice: boolean;
  phase: 'pick' | 'shop';
  wins: number;
  losses: number;
  coins: number;
  /** Số lần đổi hàng từ sau trận trước. */
  roll: number;
  offer: (DuelGood & { sold?: boolean })[];
  /** Ô đang khóa ở quầy, -1 là không khóa. */
  lock: number;
  /** Tướng đang có và số bậc sao cộng thêm. */
  up: Record<string, number>;
  relics: string[];
  slots: DuelSlot[];
  foe: DuelFoe | null;
  /** Người thật đã gặp trong lượt. */
  met: string[];
  /** Trận đã chốt mà chưa đánh xong. */
  fight: number | null;
}
export interface DuelLast {
  /** Mốc giờ kết thúc, để màn tổng kết biết lượt nào mới. */
  at: number;
  practice: boolean;
  wins: number;
  losses: number;
  perfect: boolean;
  team: DuelTeam;
  reward: Reward;
}
export interface DuelState {
  /** Tuần của wins, claimed, perfect, lost. */
  week: string;
  wins: number;
  claimed: number[];
  /** Số lượt thắng trọn và tổng trận thua trong các lượt đó. */
  perfect: number;
  lost: number;
  run: DuelRun | null;
  last: DuelLast | null;
}

export type DuelCommand =
  | { kind: 'duel_start'; practice?: boolean }
  | { kind: 'duel_pick'; index: number }
  | { kind: 'duel_buy'; index: number }
  /** index -1 là bỏ khóa. */
  | { kind: 'duel_lock'; index: number }
  | { kind: 'duel_reroll' }
  | { kind: 'duel_sell'; heroId: string }
  | { kind: 'duel_lineup'; slots: DuelSlot[] }
  | { kind: 'duel_quit' }
  | { kind: 'duel_claim'; index: number }
  /** Đặt số trận, tiền của lượt đang chơi (bản dev). */
  | { kind: 'dev_duel'; wins?: number; losses?: number; coins?: number; weekWins?: number };

/** Ứng viên đối thủ thật do hook duel của apps/api chọn; core dọn lại trước khi dùng. */
export interface DuelExt { ghost: DuelFoe | null }

const EMPTY: DuelState = { week: '', wins: 0, claimed: [], perfect: 0, lost: 0, run: null, last: null };

function duelOf(state: PlayerState, now: number, content: GameContent): DuelState {
  const s = state.duel ?? EMPTY;
  const week = weekKey(now, content.economy.daily);
  return s.week === week ? s : { ...EMPTY, week, run: s.run, last: s.last };
}

const pools = new Map<string, string[]>();
/** Bể tướng của tuần: chỉ tướng đã ra mắt lúc đầu tuần, nên giữa tuần không đổi. */
export function duelWeekPool(week: string, content: GameContent): string[] {
  const heroes = releasedHeroOrder(content, gameWeekStartOfDay(week));
  const key = `${week}:${heroes.length}:${hashSeed(...heroes)}`;
  let p = pools.get(key);
  if (!p) { if (pools.size > 16) pools.clear(); pools.set(key, p = duelPool(week, heroes)); }
  return p;
}

// Trận

function sideOf(team: DuelTeam, content: GameContent): TeamInput {
  const fx = mazeRelicEffects(team.relics, team.slots.map(s => s.h), duelRelics);
  const t = normalizeTeam(team.slots.map(s => ({ heroId: s.h, cell: s.c, up: team.up[s.h] ?? 0 })), content, id => fx.bonus[id] ?? []);
  return { ...t, units: t.units.map(u => { const r = fx.rage[u.heroId] ?? 0; return r ? { ...u, rage: BASE_RAGE + r } : u; }) };
}

/** Trận giữa hai đội ở mức chuẩn: chỉ phụ thuộc hai đội và seed, không đọc save. */
export function duelBattleInput(left: DuelTeam, right: DuelTeam, seed: number, content: GameContent): BattleInput {
  return {
    seed, left: sideOf(left, content), right: sideOf(right, content), maxTime: duelData.maxTime, mode: 'arena', modifiers: duelModifiers(left, right)
  };
}

/** Đội ra sân của lượt: chỉ mang bậc sao của người trên sân. */
export function duelTeamOf(run: Pick<DuelRun, 'slots' | 'up' | 'relics'>): DuelTeam {
  return { slots: run.slots, up: Object.fromEntries(run.slots.map(s => [s.h, run.up[s.h] ?? 0])), relics: run.relics };
}

/** Đội đối thủ hợp lệ, null là bỏ: tướng, di vật có thật, ô không trùng, bậc sao trong hạn. */
export function cleanDuelTeam(x: unknown, content: GameContent): DuelTeam | null {
  if (!isObj(x) || !Array.isArray(x['slots'])) return null;
  const slots = cleanSlots(x['slots'], id => !!content.sim.heroes[id] && !content.sim.heroes[id]!.monster);
  if (slots.length === 0) return null;
  const up = isObj(x['up']) ? x['up'] : {};
  return {
    slots, up: Object.fromEntries(slots.map(s => [s.h, Math.min(duelData.maxUp, count(up[s.h]))])), relics: cleanRelics(x['relics'])
  };
}

function nextFoe(run: DuelRun, ctx: Ctx): DuelFoe {
  const g = run.practice ? null : ctx.ext?.duel?.ghost;
  const team = g ? cleanDuelTeam(g, ctx.content) : null;
  if (g && team && typeof g.playerId === 'string' && !run.met.includes(g.playerId)) {
    return { ...team, name: g.name, playerId: g.playerId, ...faceOf(g as unknown as Record<string, unknown>) };
  }
  const seed = hashSeed('duel-foe', run.seed, run.wins, run.losses);
  return {
    ...duelBotTeam(seed, duelWeekPool(run.week, ctx.content), run.wins, run.losses), name: duelText.bots[seed % duelText.bots.length]!
  };
}

/** Quầy và đối thủ của trận kế. Món đang khóa giữ lại ở ô đầu. */
function nextRound(run: DuelRun, ctx: Ctx): DuelRun {
  const foe = nextFoe(run, ctx);
  const next = { ...run, phase: 'shop' as const, roll: 0, foe, fight: null, met: foe.playerId ? [...run.met, foe.playerId] : run.met };
  return { ...next, ...restock(next, ctx.content) };
}

function restock(run: DuelRun, content: GameContent): Pick<DuelRun, 'offer' | 'lock'> {
  const k = run.offer[run.lock];
  const keep = k && !k.sold ? { kind: k.kind, id: k.id } : null;
  return {
    offer: duelOffer(run.seed, run.wins + run.losses, run.roll, duelWeekPool(run.week, content), run.up, run.relics, keep), lock: keep ? 0 : -1
  };
}

// Xem

export interface DuelMilestoneView { index: number; wins: number; reward: Reward; ready: boolean; claimed: boolean }
export interface DuelView {
  unlocked: boolean;
  tickets: number;
  cap: number;
  week: string;
  /** Giờ sang tuần mới (ms). */
  weekEnd: number;
  weekWins: number;
  perfect: number;
  milestones: DuelMilestoneView[];
  pool: string[];
  run: DuelRun | null;
  /** Ba gói mở đầu khi lượt đang chờ chọn. */
  packs: DuelPack[];
  last: DuelLast | null;
}

export function duelView(state: PlayerState, opts: { now: number; content: GameContent }): DuelView {
  const { now, content } = opts;
  const d = duelOf(state, now, content);
  const pool = duelWeekPool(d.week, content);
  return {
    unlocked: isUnlocked('duel', state, content),
    tickets: refillTickets(state, { now, content } as Ctx).items[duelData.ticket] ?? 0, cap: content.items[duelData.ticket]?.cap ?? 0,
    week: d.week, weekEnd: gameWeekStartOfDay(d.week) + WEEK_MS, weekWins: d.wins, perfect: d.perfect,
    milestones: duelData.milestones.map((m, index) => ({
      index, wins: m.wins, reward: m.reward, claimed: d.claimed.includes(index), ready: d.wins >= m.wins && !d.claimed.includes(index)
    })),
    pool, run: d.run, last: d.last,
    packs: d.run?.phase === 'pick' ? duelPacks(d.run.seed, duelWeekPool(d.run.week, content)) : []
  };
}

// Lệnh

const LOCKED = 'Đội đã chốt cho trận này, đánh xong rồi mua bán tiếp';
const NONE = { reward: [], cost: [] };

function start(state: PlayerState, practice: boolean, ctx: Ctx): ApplyResult {
  const { content, now } = ctx;
  if (!isUnlocked('duel', state, content)) return fail(`Giải Cân Não ${unlockLabel('duel', content).toLowerCase()}`);
  const d = duelOf(state, now, content);
  if (d.run) return fail('Đang dở một lượt, chơi nốt hoặc kết thúc lượt đó trước');
  const cost = practice ? [] : [{ item: duelData.ticket, qty: 1 }];
  const paid = practice ? state : spend(refillTickets(state, ctx), cost, ctx);
  if (!paid) return fail('Hết Vé Cân Não, mai có thêm một vé');
  const run: DuelRun = {
    seed: Math.floor(ctx.rng.next() * 0x7fffffff), week: d.week, practice, phase: 'pick', wins: 0, losses: 0, coins: 0, roll: 0, offer: [], lock: -1,
    up: {}, relics: [], slots: [], foe: null, met: [], fight: null
  };
  return ok({ ...paid, duel: { ...d, run, last: null } }, { reward: [], cost });
}

function pick(run: DuelRun, index: number, ctx: Ctx): DuelRun | string {
  if (run.phase !== 'pick') return 'Đã chọn gói rồi';
  const pack = isInt(index) ? duelPacks(run.seed, duelWeekPool(run.week, ctx.content))[index] : undefined;
  if (!pack) return `Không có gói ${String(index)}`;
  return nextRound({
    ...run, coins: duelData.coins.start, up: Object.fromEntries(pack.heroes.map(h => [h, 0])), relics: [pack.relic], slots: duelPlace(pack.heroes)
  }, ctx);
}

function buy(run: DuelRun, index: number): DuelRun | string {
  const g = isInt(index) ? run.offer[index] : undefined;
  if (!g) return `Không có món ${String(index)}`;
  if (g.sold) return 'Món này mua rồi';
  const price = duelPrice(g);
  if (run.coins < price) return `Thiếu Huy Hiệu (cần ${price}, có ${run.coins})`;
  const next = { ...run, coins: run.coins - price, offer: run.offer.map((o, i) => (i === index ? { ...o, sold: true } : o)), lock: run.lock === index ? -1 : run.lock };
  if (g.kind === 'relic') {
    if (run.relics.length >= duelData.relicMax) return `Mang tối đa ${duelData.relicMax} di vật`;
    if (run.relics.includes(g.id)) return 'Đã có di vật này';
    return { ...next, relics: [...run.relics, g.id] };
  }
  const have = run.up[g.id];
  if (have !== undefined) return have >= duelData.maxUp ? 'Tướng này đã lên hết bậc sao' : { ...next, up: { ...run.up, [g.id]: have + 1 } };
  if (Object.keys(run.up).length >= duelData.team + duelData.bench) return 'Hết chỗ rồi, cho bớt một tướng nghỉ đã';
  const slots = run.slots.length < duelData.team ? [...run.slots, { h: g.id, c: duelFreeCell(g.id, run.slots) }] : run.slots;
  return { ...next, up: { ...run.up, [g.id]: 0 }, slots };
}

function shopCmd(run: DuelRun, cmd: DuelCommand, ctx: Ctx): DuelRun | string {
  if (run.phase !== 'shop') return 'Chọn gói mở đầu trước đã';
  if (run.fight !== null) return LOCKED;
  switch (cmd.kind) {
    case 'duel_buy': return buy(run, cmd.index);
    case 'duel_lock': {
      if (cmd.index === -1) return { ...run, lock: -1 };
      const g = isInt(cmd.index) ? run.offer[cmd.index] : undefined;
      return !g || g.sold ? 'Không khóa được món này' : { ...run, lock: cmd.index };
    }
    case 'duel_reroll': {
      if (run.coins < duelData.coins.reroll) return `Thiếu Huy Hiệu (cần ${duelData.coins.reroll}, có ${run.coins})`;
      const next = { ...run, coins: run.coins - duelData.coins.reroll, roll: run.roll + 1 };
      return { ...next, ...restock(next, ctx.content) };
    }
    case 'duel_sell': {
      if (typeof cmd.heroId !== 'string' || run.up[cmd.heroId] === undefined) return 'Không có tướng này trong lượt';
      if (Object.keys(run.up).length <= 1) return 'Phải giữ lại ít nhất một tướng';
      const { [cmd.heroId]: _gone, ...up } = run.up;
      return { ...run, up, slots: run.slots.filter(s => s.h !== cmd.heroId), coins: run.coins + duelData.coins.sell };
    }
    case 'duel_lineup': {
      const slots = Array.isArray(cmd.slots) ? cleanSlots(cmd.slots, id => run.up[id] !== undefined) : [];
      return slots.length !== cmd.slots?.length ? 'Đội hình không hợp lệ' : { ...run, slots };
    }
    default: return `Lệnh ${cmd.kind} không dùng ở đây`;
  }
}

/** Kết thúc lượt: ghi tổng kết, trao thưởng theo số trận thắng (lượt tập không có). */
function finish(state: PlayerState, d: DuelState, run: DuelRun, ctx: Ctx): ApplyResult {
  const perfect = run.wins >= duelData.wins;
  const reward: Reward = run.practice || run.phase === 'pick' ? [] : [{ item: duelData.medal, qty: duelData.runMedals[run.wins]! }];
  const last: DuelLast = { at: ctx.now, practice: run.practice, wins: run.wins, losses: run.losses, perfect, team: duelTeamOf(run), reward };
  const scored = perfect && !run.practice;
  const duel: DuelState = { ...d, run: null, last, perfect: d.perfect + (scored ? 1 : 0), lost: d.lost + (scored ? run.losses : 0) };
  const granted = grant({ ...state, duel }, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, {
    reward, cost: [], meta: { over: true },
    ...(run.practice ? {} : { events: [{ type: 'duel_finished', n: 1, tags: { wins: run.wins, perfect } }] })
  });
}

function claim(state: PlayerState, d: DuelState, index: number, ctx: Ctx): ApplyResult {
  const m = isInt(index) ? duelData.milestones[index] : undefined;
  if (!m) return fail(`Không có mốc ${String(index)}`);
  if (d.claimed.includes(index)) return fail('Mốc này nhận rồi');
  if (d.wins < m.wins) return fail(`Chưa đủ trận thắng (${d.wins}/${m.wins})`);
  const granted = grant({ ...state, duel: { ...d, claimed: [...d.claimed, index] } }, m.reward, ctx);
  return granted.ok ? ok(granted.state, { reward: m.reward, cost: [] }) : fail(granted.error);
}

function dev(state: PlayerState, d: DuelState, cmd: Extract<DuelCommand, { kind: 'dev_duel' }>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_duel chỉ chạy ở bản dev');
  const n = (x: unknown, max: number, old: number) => (isInt(x) && x >= 0 ? Math.min(x, max) : old);
  let run = d.run;
  if (run?.phase === 'shop') {
    run = nextRound({
      ...run, wins: n(cmd.wins, duelData.wins - 1, run.wins), losses: n(cmd.losses, duelData.losses - 1, run.losses), coins: n(cmd.coins, 999, run.coins)
    }, ctx);
  }
  return ok({ ...state, duel: { ...d, run, wins: n(cmd.weekWins, 999, d.wins) } }, NONE);
}

function apply(state: PlayerState, cmd: DuelCommand, ctx: Ctx): ApplyResult {
  if (cmd.kind === 'duel_start') return start(state, cmd.practice === true, ctx);
  const d = duelOf(state, ctx.now, ctx.content);
  if (cmd.kind === 'duel_claim') return claim(state, d, cmd.index, ctx);
  if (cmd.kind === 'dev_duel') return dev(state, d, cmd, ctx);
  if (!d.run) return fail('Chưa vào lượt nào');
  if (cmd.kind === 'duel_quit') return finish(state, d, d.run, ctx);
  const run = cmd.kind === 'duel_pick' ? pick(d.run, cmd.index, ctx) : shopCmd(d.run, cmd, ctx);
  return typeof run === 'string' ? fail(run) : ok({ ...state, duel: { ...d, run } }, NONE);
}

// Start_battle, submit_battle

interface Snap { left: DuelTeam; right: DuelTeam }

function startFight(state: PlayerState, spec: FeatureBattleSpec, ctx: Ctx): { ok: true; state: PlayerState; snap: string; seed: number } | { ok: false; error: string } {
  const d = duelOf(state, ctx.now, ctx.content);
  const run = d.run;
  if (!run || run.phase !== 'shop' || !run.foe) return { ok: false, error: 'Chưa vào lượt nào' };
  if (spec.key !== duelFightKey(run)) return { ok: false, error: 'Trận này đã đánh rồi, xem lại lượt đang chơi' };
  if (run.slots.length === 0) return { ok: false, error: 'Chưa xếp tướng nào ra sân' };
  const seed = run.fight ?? Math.floor(ctx.rng.next() * 0x7fffffff);
  const snap: Snap = { left: duelTeamOf(run), right: { slots: run.foe.slots, up: run.foe.up, relics: run.foe.relics } };
  return { ok: true, state: { ...state, duel: { ...d, run: { ...run, fight: seed } } }, snap: JSON.stringify(snap), seed };
}

/** Khóa trận kế của lượt, gửi trong spec của start_battle. */
export const duelFightKey = (run: Pick<DuelRun, 'seed' | 'wins' | 'losses'>): string => `${run.seed}:${run.wins}:${run.losses}`;

function fightInput(_state: PlayerState, session: BattleSession, content: GameContent): BattleInput {
  const s = JSON.parse(session.snap ?? 'null') as Partial<Snap> | null;
  const left = cleanDuelTeam(s?.left, content);
  const right = cleanDuelTeam(s?.right, content);
  if (!left || !right) throw new Error('Đội của trận này không đọc được');
  return duelBattleInput(left, right, session.seed, content);
}

function settle(state: PlayerState, session: BattleSession, log: BattleLog, ctx: Ctx): ApplyResult {
  const d = duelOf(state, ctx.now, ctx.content);
  const run = d.run;
  // Kết thúc lượt lúc trận còn mở: đóng phiên, không tính gì.
  if (!run || run.fight === null || (session.spec as FeatureBattleSpec).key !== duelFightKey(run)) return ok(state, NONE);
  if (log.inputs.some(i => i.kind === 'ult' || !i.on)) return fail('Trận ở Giải Cân Não để đội tự đánh, không bấm tay');
  const win = log.winner === 0;
  const after: DuelRun = {
    ...run, wins: run.wins + (win ? 1 : 0), losses: run.losses + (win ? 0 : 1), coins: run.coins + (win ? duelData.coins.win : duelData.coins.lose), fight: null
  };
  const next: DuelState = { ...d, wins: d.wins + (win && !run.practice ? 1 : 0) };
  if (after.wins >= duelData.wins || after.losses >= duelData.losses) return finish(state, next, after, ctx);
  return ok({ ...state, duel: { ...next, run: nextRound(after, ctx) } }, { reward: [], cost: [], meta: { over: false } });
}

// Dọn save

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const count = (x: unknown): number => (isInt(x) && x > 0 ? x : 0);
const text = (x: unknown): string => (typeof x === 'string' ? x : '');
const cleanRelics = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x)].filter((r): r is string => duelRelicIds.includes(r as string)).slice(0, duelData.relicMax) : []);
const faceOf = (x: Record<string, unknown>) =>
  Object.fromEntries((['avatar', 'frame', 'flag'] as const).filter(k => typeof x[k] === 'string' && FACE.test(x[k])).map(k => [k, x[k] as string]));

function cleanSlots(x: readonly unknown[], has: (id: string) => boolean): DuelSlot[] {
  const out: DuelSlot[] = [];
  for (const s of x) {
    if (!isObj(s) || typeof s['h'] !== 'string' || !isInt(s['c']) || s['c'] < 0 || s['c'] >= CELLS || !has(s['h'])) continue;
    if (out.length < duelData.team && !out.some(o => o.h === s['h'] || o.c === s['c'])) out.push({ h: s['h'], c: s['c'] });
  }
  return out;
}

function cleanRun(x: unknown, content: GameContent): DuelRun | null {
  if (!isObj(x) || !isInt(x['seed']) || !Number.isFinite(Date.parse(`${text(x['week'])}T00:00:00Z`))) return null;
  const hero = (id: string) => !!content.sim.heroes[id] && !content.sim.heroes[id]!.monster;
  const up = Object.fromEntries(Object.entries(isObj(x['up']) ? x['up'] : {}).filter(([id]) => hero(id)).slice(0, duelData.team + duelData.bench)
    .map(([id, n]) => [id, Math.min(duelData.maxUp, count(n))]));
  const run: DuelRun = {
    seed: x['seed'], week: text(x['week']), practice: x['practice'] === true, phase: 'pick', wins: Math.min(duelData.wins - 1, count(x['wins'])),
    losses: Math.min(duelData.losses - 1, count(x['losses'])), coins: count(x['coins']), roll: count(x['roll']), offer: [], lock: -1, up, relics: cleanRelics(x['relics']),
    slots: cleanSlots(Array.isArray(x['slots']) ? x['slots'] : [], id => up[id] !== undefined), foe: null, met: [], fight: null
  };
  if (x['phase'] !== 'shop') return { ...run, wins: 0, losses: 0, coins: 0, up: {}, relics: [], slots: [] };
  const team = cleanDuelTeam(x['foe'], content);
  if (!team || Object.keys(up).length === 0) return null;
  const f = x['foe'] as Record<string, unknown>;
  const offer = (Array.isArray(x['offer']) ? x['offer'] : []).filter(isObj).flatMap(g => {
    const id = text(g['id']);
    if (g['kind'] === 'relic' ? !duelRelicIds.includes(id) : g['kind'] !== 'hero' || !hero(id)) return [];
    return [{ kind: g['kind'] as 'hero' | 'relic', id, ...(g['sold'] === true ? { sold: true } : {}) }];
  }).slice(0, duelData.shopSize);
  const lock = isInt(x['lock']) && offer[x['lock']] && !offer[x['lock']]!.sold ? x['lock'] : -1;
  return {
    ...run, phase: 'shop', offer, lock,
    foe: { ...team, name: text(f['name']).slice(0, 40) || duelText.bots[0]!, ...(typeof f['playerId'] === 'string' ? { playerId: f['playerId'] } : {}), ...faceOf(f) },
    met: (Array.isArray(x['met']) ? x['met'] : []).filter((m): m is string => typeof m === 'string').slice(0, duelData.wins + duelData.losses),
    fight: isInt(x['fight']) && x['fight'] >= 0 && run.slots.length > 0 ? x['fight'] : null
  };
}

export const duelFeature: FeatureModule<DuelCommand> = {
  kinds: ['duel_start', 'duel_pick', 'duel_buy', 'duel_lock', 'duel_reroll', 'duel_sell', 'duel_lineup', 'duel_quit', 'duel_claim', 'dev_duel'],
  apply,
  battle: { mode: 'duel', start: startFight, input: fightInput, settle },
  clean(s, raw) {
    const r = raw['duel'];
    delete s.duel;
    if (!isObj(r)) return;
    const content = defaultContent();
    const l = r['last'];
    const team = isObj(l) ? cleanDuelTeam(l['team'], content) : null;
    s.duel = {
      week: text(r['week']), wins: count(r['wins']), perfect: count(r['perfect']), lost: count(r['lost']),
      claimed: duelData.milestones.map((_, i) => i).filter(i => Array.isArray(r['claimed']) && r['claimed'].includes(i)),
      run: cleanRun(r['run'], content),
      last: isObj(l) && team && Number.isFinite(l['at']) ? {
        at: l['at'] as number, practice: l['practice'] === true, wins: Math.min(duelData.wins, count(l['wins'])), losses: Math.min(duelData.losses, count(l['losses'])),
        perfect: l['perfect'] === true, team,
        reward: l['practice'] === true ? [] : [{ item: duelData.medal, qty: duelData.runMedals[Math.min(duelData.wins, count(l['wins']))]! }]
      } : null
    };
  }
};
