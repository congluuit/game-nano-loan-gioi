// Mê Cung (số liệu @nxt/data maze.ts). Roguelike theo lượt, một lượt mỗi tuần game.
// Lượt tuần: lệnh Mê Cung đầu tiên của tuần game (thứ Hai mốc reset ngày, weekKey) mở lượt mới (openRun): seed băm từ save
//   (profile.createdAt) và tuần, power chụp lực chiến 5 tướng mạnh nhất (cách Săn Boss tính), team là đội lineups.maze (rỗng
//   hay chưa có khóa thì đội chiến dịch) đầy máu nộ 0, best = cleared của lượt tuần ngay trước (bỏ tuần thì 0). Tính năng maze
//   phải mở. Đội của lượt chốt lúc mở: tướng thêm vào đội hình giữa tuần không vào trận Mê Cung; đổi ô hay bỏ bớt thì được.
// maze_move { node }: chỉ tới ô nối với ô đang đứng (at rỗng thì hàng đầu của tầng), không khi còn offer chờ hay ô trận đang
//   đứng chưa thắng, lượt đã kết thúc hay đã qua hết tầng. Ô không phải trận xử lý ngay và vào visited: rương (thưởng
//   mazeNodeReward), suối (tướng sống hồi springHeal máu tối đa, tướng ngã hồi sinh với springHeal nếu reviveAtSpring, nộ giữ),
//   di vật, trại, thương nhân (dựng offer; hết chỗ thì bỏ qua ô). Ô trận chỉ đặt at; mở trận bằng start_battle { mode: 'maze', node }.
// maze_pick { index }: offer di vật nhận ids[index] (tối đa relicMax), trại thuê tướng (thêm vào mercs và team đầy máu nộ 0, tối
//   đa mercMax), thương nhân mua món (trừ xu Mê Cung, offer còn mở tới khi chọn -1 hay mua hết); -1 là bỏ qua hay rời đi.
// openRun ghi season theo tuần, dataOf(m) lấy số liệu của lượt; lượt cũ thiếu season chạy luật gốc ba tầng.
//   Ô event mở offer kind 'event'; maze_event { choice } trả giá, quay kết quả bằng ctx.rng. maze_explore_claim nhận mốc Thám Hiểm.
// Trận (battleInputFor qua mazeBattle): tướng trong team còn sống đứng đúng ô của đội hình hiện tại, rồi lính thuê còn sống vào ô
//   trống (ô lúc thuê, không thì theo MERC_CELLS), tối đa MAX_ON_FIELD; tướng mượn (spec.borrow: 1 lần mỗi ngày,
//   ext.friends.borrow trên server, bạn giả mock: offline) thay người ở ô của nó. UnitInput.hp theo tỷ lệ máu (máu tối đa tính như
//   sim: unitStats cả đội nhân HP_SCALE), rage theo nộ giữ cộng rage di vật; bonus di vật áp theo vai và phe, modifiers di vật nối
//   sau luật của trận. Địch từ mazeEnemy của dữ liệu.
// submit_battle (mazeSettle): thắng thì ghi máu và nộ cuối của từng người ra trận (log sim chạy lại, client offline cũng chạy lại),
//   hồi heal của di vật cho người còn sống, thưởng ô; tinh anh và boss mở chọn di vật; thắng boss sang tầng kế (floor + 1, at
//   rỗng, cleared = số tầng đã qua). Thua (kể cả hết giờ): mọi người ra trận ngã (máu 0, nộ 0), ô trận vẫn chờ: còn ai sống
//   (lính thuê chưa ra trận) thì đánh lại được, không còn ai thì lượt kết thúc (ended) tới tuần sau. Tướng mượn không ghi gì.
// maze_sweep: khi best bằng floors, chưa quét, lượt tuần này chưa đi ô nào: nhận sweep.rate thưởng tầng (mazeSweepReward), lượt
//   tuần này kết thúc với cleared = floors (tuần sau quét tiếp được). maze_abandon: kết thúc lượt tuần này (giữ thưởng đã nhận).
import {
  friendsData, mazeBattleModifiers, mazeCampOffer, mazeData, mazeDataFor, mazeEnemy, mazeEventAt, mazeEventById, mazeEventLines, mazeEventRoll,
  mazeEventTeam, mazeExplorePoints, mazeExploreReward, mazeFloor, mazeMercUnit, mazeMerchantOffer, mazeNodeReward,
  mazeRelicById, mazeRelicEffects, mazeRelicOffer, mazeSeasonAt, mazeSeasonData, mazeSweepReward,
  MOCK_FRIEND_PREFIX
} from '@nxt/data';
import type { MazeData, MazeEventChoice, MazeFloor, MazeNode, MazeNodeKind, MazeRelicDef, Reward } from '@nxt/data';
import { GRID_CELLS, hashSeed, HP_SCALE, MAX_ON_FIELD, powerOf, unitStats } from '@nxt/sim';
import type { BattleInput, BattleLog, Modifier, TeamInput, UnitInput } from '@nxt/sim';
import { freeBorrowFrom } from '../features/referral';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { heroInput, playerCodexBonus, teamInputOf } from '../heroInput';
import type { BattleSession, BorrowedUnit, BorrowPick, Lineups, MazeState, PlayerState, Slot } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { sweepLock } from './entitlements';
import { friendsOf, mockBorrowOffers } from './friends';
import { grant, spend } from './items';
import { weekKey } from './progression';
import { addWeeks, weekStartAt } from './weekly';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;
type MazeSpec = { mode: 'maze'; node: string; borrow?: BorrowPick };

/** Số tướng mạnh nhất cộng vào lực chiến gốc của lượt. */
export const MAZE_POWER_TOP = 5;
/** Thứ tự ô lính thuê vào khi ô lúc thuê đã có người: giữa trước, rồi hàng trước, hàng sau. */
const MERC_CELLS = [4, 1, 7, 3, 5, 0, 2, 6, 8] as const;
const WEEK_MS = 7 * 24 * 3_600_000;
const BATTLE_KINDS: ReadonlySet<MazeNodeKind> = new Set(['battle', 'elite', 'boss']);

const data = (): MazeData => mazeData;
/** Số liệu theo mùa của lượt m. */
const dataOf = (m: Pick<MazeState, 'season'> | null | undefined): MazeData => mazeDataFor(m?.season);
const withMaze = (state: PlayerState, maze: MazeState): PlayerState => ({ ...state, maze });
const isBattleKind = (k: MazeNodeKind) => BATTLE_KINDS.has(k);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Tỷ lệ máu lưu 4 chữ số; còn sống thì không về 0. */
const hpRatio = (hp: number, max: number) => (hp <= 0 || max <= 0 ? 0 : Math.max(0.0001, Math.round(clamp01(hp / max) * 10_000) / 10_000));

// Dữ liệu (bản đồ, di vật, địch, lựa chọn)

/** Bản đồ tầng floor của seed (mazeFloor của dữ liệu tự nhớ tạm). */
export function mazeFloorOf(seed: number, floor: number, d: MazeData = data()): MazeFloor {
  return mazeFloor(seed, floor, d);
}

/** Tầng của id ô `<tầng>-<hàng>-<cột>` (sai dạng là -1). */
function floorOfId(id: string): number {
  const m = /^(\d+)-\d+-\d+$/.exec(id);
  return m ? Number(m[1]) : -1;
}

/** Ô id trên bản đồ của lượt m, null khi không có. */
export function mazeNodeOf(m: Pick<MazeState, 'seed' | 'season'>, id: string, d: MazeData = dataOf(m)): MazeNode | null {
  const f = floorOfId(id);
  if (f < 0 || f >= d.floors) return null;
  return mazeFloorOf(m.seed, f, d).nodes.find(n => n.id === id) ?? null;
}

export function mazeRelicDef(id: string): MazeRelicDef | undefined {
  return mazeRelicById[id];
}

/** Giá món thương nhân theo id ('heal', 'relic:<id>', 'merc:<heroId>'), -1 là món không hợp lệ. */
export function mazeGoodPrice(good: string, d: MazeData = data()): number {
  const mc = d.merchant;
  if (good === 'heal') return mc.healPrice;
  if (good.startsWith('relic:')) {
    const def = mazeRelicDef(good.slice(6));
    return def ? mc.relicPrice[def.rarity - 1] ?? -1 : -1;
  }
  if (good.startsWith('merc:')) return mc.mercPrice;
  return -1;
}

/** Địch, luật, hạn giờ của ô node (mazeEnemy, mazeBattleModifiers của dữ liệu; luật gồm cả di vật đang có). */
function mazeFoe(m: MazeState, node: string, d: MazeData): { right: TeamInput; modifiers: Modifier[]; maxTime: number } {
  const foes = mazeEnemy(m.seed, node, m.power, d);
  const units = m.foeRage ? foes.map(u => ({ ...u, rage: Math.min(100, (u.rage ?? 0) + m.foeRage!) })) : foes;
  return { right: { units }, modifiers: mazeBattleModifiers(m.seed, node, m.relics, d), maxTime: d.maxTime };
}

// Lượt tuần

/** Khóa tuần game của now (thứ Hai). */
export const mazeWeek = (now: number, content: GameContent): string => weekKey(now, content.economy.daily);

/** Seed bản đồ của save cho tuần week. */
export const mazeSeed = (state: PlayerState, week: string): number => hashSeed('maze', state.profile.createdAt, week);

/** Lực chiến gốc của lượt: tổng powerOf của MAZE_POWER_TOP tướng mạnh nhất, mỗi tướng đứng một mình với bonus Lục. */
export function mazePower(state: PlayerState, content: GameContent): number {
  const codex = playerCodexBonus(state, content);
  const powers: number[] = [];
  for (const heroId of Object.keys(state.heroes)) {
    if (!content.sim.heroes[heroId]) continue;
    const u = heroInput(state, heroId, 0, content, codex);
    powers.push(powerOf(unitStats(u, [u], content.sim)));
  }
  powers.sort((a, b) => b - a);
  return powers.slice(0, MAZE_POWER_TOP).reduce((s, p) => s + p, 0);
}

/** Đội Mê Cung: lineups.maze nếu có người, không thì đội chiến dịch. */
export function mazeLineup(state: PlayerState): { key: 'maze' | 'campaign'; slots: Slot[] } {
  const own = state.lineups.maze;
  return own && own.length > 0 ? { key: 'maze', slots: own } : { key: 'campaign', slots: state.lineups.campaign };
}

/** Lượt mới của tuần week (prev là lượt cũ để chuyển cleared thành best). */
function openRun(state: PlayerState, week: string, content: GameContent): MazeState {
  const prev = state.maze;
  const season = mazeSeasonAt(weekStartAt(week, content))?.id;
  const team: MazeState['team'] = {};
  for (const s of mazeLineup(state).slots) if (state.heroes[s.heroId] && content.sim.heroes[s.heroId]) team[s.heroId] = { hp: 1, rage: 0 };
  return {
    week, seed: mazeSeed(state, week), power: mazePower(state, content), floor: 0, at: '', visited: [], team,
    relics: [], mercs: [], offer: null, cleared: 0, best: prev && prev.week === addWeeks(week, -1) ? prev.cleared : 0, swept: false,
    ...(season ? { season } : {})
  };
}

/** Lượt của tuần chứa now nhìn từ state (tuần mới chưa mở thì lượt sẽ mở, chưa ghi vào state). */
export function mazeRunOf(state: PlayerState, now: number, content: GameContent): MazeState {
  const week = mazeWeek(now, content);
  return state.maze?.week === week ? state.maze : openRun(state, week, content);
}

/** Lý do Mê Cung khóa (rỗng khi mở). */
export function mazeLock(state: PlayerState, content: GameContent, d: MazeData = data()): string {
  return isUnlocked(d.feature, state, content) ? '' : unlockLabel(d.feature, content);
}

/** Mở lượt tuần nếu cần; trả state đã có lượt tuần hiện tại. */
function begin(state: PlayerState, ctx: Ctx): { ok: true; state: PlayerState; m: MazeState; opened: boolean } | { ok: false; error: string } {
  const lock = mazeLock(state, ctx.content);
  if (lock) return { ok: false, error: `Mê Cung ${lock.toLowerCase()}` };
  const week = mazeWeek(ctx.now, ctx.content);
  if (state.maze?.week === week) return { ok: true, state, m: state.maze, opened: false };
  const m = openRun(state, week, ctx.content);
  if (Object.keys(m.team).length === 0) return { ok: false, error: 'Đội Mê Cung trống' };
  return { ok: true, state: withMaze(state, m), m, opened: true };
}

const alive = (m: MazeState, key: string) => (m.team[key]?.hp ?? 0) > 0;
const anyAlive = (m: MazeState) => Object.values(m.team).some(t => t.hp > 0);
/** Ô trận đang đứng chưa thắng. */
function pendingFight(m: MazeState): MazeNode | null {
  if (!m.at || m.visited.includes(m.at)) return null;
  const n = mazeNodeOf(m, m.at);
  return n && isBattleKind(n.kind) ? n : null;
}
const finished = (m: MazeState, d: MazeData) => m.floor >= d.floors;

/** Ô đi được tiếp từ chỗ đang đứng (rỗng khi còn offer, trận chờ, lượt kết thúc hay đã qua hết). */
export function mazeReachable(m: MazeState, d: MazeData = dataOf(m)): string[] {
  if (m.ended || finished(m, d) || m.offer || pendingFight(m)) return [];
  const nodes = mazeFloorOf(m.seed, m.floor, d).nodes;
  if (!m.at || floorOfId(m.at) !== m.floor) return nodes.filter(n => n.row === 0).map(n => n.id);
  return mazeNodeOf(m, m.at, d)?.next ?? [];
}

/** Hồi pct máu tối đa cho người còn sống (revive thì người ngã sống lại với pct). */
function healTeam(team: MazeState['team'], pct: number, revive: boolean): MazeState['team'] {
  const out: MazeState['team'] = {};
  for (const [k, t] of Object.entries(team)) {
    if (t.hp > 0) out[k] = { ...t, hp: Math.min(1, Math.round((t.hp + pct) * 10_000) / 10_000) };
    else out[k] = revive && pct > 0 ? { hp: Math.min(1, pct), rage: 0 } : t;
  }
  return out;
}

/** Thuê heroId (chỉ số chụp theo lực chiến gốc của lượt, mazeMercUnit; ô ưu tiên theo thứ tự thuê). */
function hire(m: MazeState, heroId: string, content: GameContent, d: MazeData): MazeState | string {
  if (!content.sim.heroes[heroId]) return `Không có tướng ${heroId}`;
  if (heroId in m.team) return 'Tướng này đã ở trong lượt';
  if (m.mercs.length >= d.mercMax) return `Đã thuê đủ ${d.mercMax} tướng`;
  const unit = { ...mazeMercUnit(heroId, m.power, d), cell: MERC_CELLS[m.mercs.length % MERC_CELLS.length]! };
  return { ...m, mercs: [...m.mercs, { heroId, unit }], team: { ...m.team, [heroId]: { hp: 1, rage: 0 } } };
}

// Lệnh

export function mazeMove(state: PlayerState, cmd: Cmd<'maze_move'>, ctx: Ctx): ApplyResult {
  const b = begin(state, ctx);
  if (!b.ok) return fail(b.error);
  let m = b.m;
  const d = dataOf(m);
  if (m.ended) return fail('Lượt Mê Cung tuần này đã kết thúc');
  if (finished(m, d)) return fail('Đã qua hết Mê Cung tuần này');
  if (m.offer) return fail('Còn lựa chọn chưa xong ở ô này');
  if (pendingFight(m)) return fail('Phải thắng trận ở ô đang đứng trước');
  if (typeof cmd.node !== 'string') return fail('Ô không hợp lệ');
  if (!mazeReachable(m, d).includes(cmd.node)) return fail(`Không đi tới ô ${cmd.node} được từ chỗ đang đứng`);
  const node = mazeNodeOf(m, cmd.node, d)!;
  m = { ...m, at: node.id };
  let next = b.state;
  let reward: Reward = [];
  const meta: Record<string, string | number | boolean> = { node: node.id, kind: node.kind, ...(b.opened ? { opened: true, week: m.week } : {}) };
  switch (node.kind) {
    case 'battle': case 'elite': case 'boss':
      break;
    case 'chest': {
      reward = mazeNodeReward('chest', node.floor, d);
      const g = grant(next, reward, ctx);
      if (!g.ok) return fail(g.error);
      next = g.state;
      m = { ...m, visited: [...m.visited, node.id] };
      break;
    }
    case 'spring':
      m = { ...m, visited: [...m.visited, node.id], team: healTeam(m.team, d.springHeal, d.reviveAtSpring) };
      break;
    case 'relic': case 'camp': case 'merchant': {
      const exclude = Object.keys(m.team);
      const ids = node.kind === 'relic'
        ? mazeRelicOffer(m.seed, node.id, m.relics, d)
        : node.kind === 'camp'
          ? (m.mercs.length < d.mercMax ? mazeCampOffer(m.seed, node.id, m.power, exclude, d).map(x => x.heroId) : [])
          : mazeMerchantOffer(m.seed, node.id, m.power, m.relics, exclude, d).map(g => g.id);
      m = { ...m, visited: [...m.visited, node.id], offer: ids.length > 0 ? { node: node.id, kind: node.kind, ids } : null };
      if (ids.length === 0) meta['empty'] = true;
      break;
    }
    case 'event': {
      const passed = m.visited.filter(id => mazeNodeOf(m, id, d)?.kind === 'event').length;
      m = { ...m, visited: [...m.visited, node.id], offer: { node: node.id, kind: 'event', ids: [mazeEventAt(m.seed, passed).id] } };
      break;
    }
  }
  return ok(withMaze(next, m), { reward, cost: [], meta });
}

export function mazePick(state: PlayerState, cmd: Cmd<'maze_pick'>, ctx: Ctx): ApplyResult {
  const b = begin(state, ctx);
  if (!b.ok) return fail(b.error);
  const m = b.m;
  const d = dataOf(m);
  const offer = m.offer;
  if (!offer) return fail('Không có lựa chọn nào đang chờ');
  if (!isInt(cmd.index) || cmd.index < -1 || cmd.index >= offer.ids.length) return fail(`Lựa chọn ${String(cmd.index)} không hợp lệ`);
  if (cmd.index === -1) return ok(withMaze(b.state, { ...m, offer: null }), { reward: [], cost: [], meta: { skipped: true, kind: offer.kind } });
  if (offer.kind === 'event') return fail('Ô này chọn bằng cách trả lời tình huống');
  const id = offer.ids[cmd.index]!;
  if (offer.kind === 'relic') {
    if (m.relics.length >= d.relicMax) return fail(`Đã đủ ${d.relicMax} di vật`);
    if (!mazeRelicDef(id) || m.relics.includes(id)) return fail(`Di vật ${id} không hợp lệ`);
    return ok(withMaze(b.state, { ...m, relics: [...m.relics, id], offer: null }), { reward: [], cost: [], meta: { kind: 'relic', relic: id } });
  }
  if (offer.kind === 'camp') {
    const h = hire(m, id, ctx.content, d);
    if (typeof h === 'string') return fail(h);
    return ok(withMaze(b.state, { ...h, offer: null }), { reward: [], cost: [], meta: { kind: 'camp', hero: id } });
  }
  // Thương nhân: mua một món, offer còn mở với các món còn lại.
  const price = mazeGoodPrice(id, d);
  if (price < 0) return fail(`Món ${id} không hợp lệ`);
  let after: MazeState = m;
  if (id === 'heal') {
    after = { ...m, team: healTeam(m.team, d.merchant.heal, false) };
  } else if (id.startsWith('relic:')) {
    const relic = id.slice(6);
    if (m.relics.length >= d.relicMax) return fail(`Đã đủ ${d.relicMax} di vật`);
    if (m.relics.includes(relic)) return fail('Đã có di vật này');
    after = { ...m, relics: [...m.relics, relic] };
  } else {
    const h = hire(m, id.slice(5), ctx.content, d);
    if (typeof h === 'string') return fail(h);
    after = h;
  }
  const cost: Reward = price > 0 ? [{ item: d.currency, qty: price }] : [];
  const paid = cost.length ? spend(b.state, cost, ctx) : b.state;
  if (!paid) return fail(`Không đủ xu Mê Cung (cần ${price}, có ${b.state.items[d.currency] ?? 0})`);
  const rest = offer.ids.filter((_, i) => i !== cmd.index);
  return ok(withMaze(paid, { ...after, offer: rest.length > 0 ? { ...offer, ids: rest } : null }), {
    reward: [], cost, meta: { kind: 'merchant', good: id, price }
  });
}

/** Lý do không chọn được c (rỗng là được). */
function choiceError(state: PlayerState, m: MazeState, c: MazeEventChoice): string {
  const have = state.items[mazeData.currency] ?? 0;
  if (c.cost && have < c.cost) return `Cần ${c.cost} Xu Mê Cung, đang có ${have}`;
  if (c.need === 'relic' && m.relics.length === 0) return 'Chưa có di vật nào';
  if (c.need === 'fallen' && !Object.values(m.team).some(t => t.hp <= 0)) return 'Chưa có ai ngã';
  return '';
}

/** Thưởng Vàng một ải đang đứng, gốc của fx.gold. */
const eventGold = (state: PlayerState, content: GameContent) => content.stageGold(Math.max(1, state.campaign.cleared));

export function mazeEvent(state: PlayerState, cmd: Cmd<'maze_event'>, ctx: Ctx): ApplyResult {
  const b = begin(state, ctx);
  if (!b.ok) return fail(b.error);
  let m = b.m;
  const d = dataOf(m);
  const def = m.offer?.kind === 'event' ? mazeEventById[m.offer.ids[0]!] : undefined;
  if (!def) return fail('Không có tình huống nào đang chờ');
  const c = isInt(cmd.choice) ? def.choices[cmd.choice] : undefined;
  if (!c) return fail(`Lựa chọn ${String(cmd.choice)} không hợp lệ`);
  const err = choiceError(b.state, m, c);
  if (err) return fail(err);
  const outcome = mazeEventRoll(c, ctx.rng.next());
  const fx = c.outcomes[outcome]!.fx;
  const meta: Record<string, string | number | boolean> = { kind: 'event', event: def.id, choice: cmd.choice, outcome };
  const keys = Object.keys(m.team);
  const after = mazeEventTeam(keys.map(k => m.team[k]!), fx);
  m = { ...m, offer: null, team: Object.fromEntries(keys.map((k, i) => [k, after[i]!])) };
  let xu = fx.xu ?? 0;
  let lost = '';
  if (fx.loseRelic) {
    lost = ctx.rng.pick(m.relics);
    m = { ...m, relics: m.relics.filter(r => r !== lost) };
    meta['lost'] = lost;
  }
  if (fx.relic) {
    const pool = d.relics.filter(r => r.rarity === fx.relic && r.id !== lost && !m.relics.includes(r.id));
    if (pool.length > 0 && m.relics.length < d.relicMax) {
      const relic = ctx.rng.pick(pool).id;
      m = { ...m, relics: [...m.relics, relic] };
      meta['relic'] = relic;
    } else {
      xu += mazeSeasonData.event.relicFull;
      meta['relicFull'] = true;
    }
  }
  if (fx.foeRage) m = { ...m, foeRage: Math.min(mazeSeasonData.event.foeRageMax, (m.foeRage ?? 0) + fx.foeRage) };
  const have = (b.state.items[d.currency] ?? 0) - (c.cost ?? 0);
  const drop = Math.min(have, Math.max(0, -xu));
  const cost: Reward = (c.cost ?? 0) + drop > 0 ? [{ item: d.currency, qty: (c.cost ?? 0) + drop }] : [];
  const reward: Reward = [];
  if (xu > 0) reward.push({ item: d.currency, qty: xu });
  if (fx.gold) reward.push({ item: 'vang', qty: Math.round(fx.gold * eventGold(b.state, ctx.content)) });
  const paid = cost.length ? spend(b.state, cost, ctx) : b.state;
  if (!paid) return fail('Không đủ Xu Mê Cung');
  const g = grant(paid, reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(withMaze(g.state, m), { reward, cost, meta });
}

/** Nhận mọi mốc Thám Hiểm đã đủ điểm của lượt tuần này, kể cả khi lượt đã kết thúc. */
export function mazeExploreClaim(state: PlayerState, _cmd: Cmd<'maze_explore_claim'>, ctx: Ctx): ApplyResult {
  const m = state.maze;
  if (!m || m.week !== mazeWeek(ctx.now, ctx.content)) return fail('Tuần này chưa vào Mê Cung');
  const claimed = m.claimed ?? [];
  const points = mazeExplorePoints(m, dataOf(m));
  const ready = mazeSeasonData.explore.marks.flatMap((x, i) => (x.at <= points && !claimed.includes(i) ? [i] : []));
  if (ready.length === 0) return fail('Chưa có mốc Thám Hiểm nào để nhận');
  const reward = mazeExploreReward(ready);
  const g = grant(withMaze(state, { ...m, claimed: [...claimed, ...ready] }), reward, ctx);
  return g.ok ? ok(g.state, { reward, cost: [], meta: { marks: ready.length, points } }) : fail(g.error);
}

/** Bản dev: mở thẳng một tình huống, hay nhảy tới đầu tầng floor. */
export function mazeDev(state: PlayerState, cmd: Cmd<'dev_maze'>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_maze chỉ chạy ở bản dev');
  const b = begin(state, ctx);
  if (!b.ok) return fail(b.error);
  let m = b.m;
  if (isInt(cmd.floor) && cmd.floor >= 0 && cmd.floor < dataOf(m).floors) m = { ...m, floor: cmd.floor, at: '', offer: null, cleared: Math.max(m.cleared, cmd.floor) };
  if (typeof cmd.event === 'string' && mazeEventById[cmd.event]) m = { ...m, offer: { node: m.at, kind: 'event', ids: [cmd.event] } };
  return ok(withMaze(b.state, m), { reward: [], cost: [] });
}

export function mazeSweep(state: PlayerState, _cmd: Cmd<'maze_sweep'>, ctx: Ctx): ApplyResult {
  const b = begin(state, ctx);
  if (!b.ok) return fail(b.error);
  const m = b.m;
  const d = dataOf(m);
  const vipLock = sweepLock(b.state, 'maze', ctx.content);
  if (vipLock) return fail(`Quét Nhanh ${vipLock}`);
  const err = sweepError(m);
  if (err) return fail(err);
  const floors = Math.min(m.best, d.floors);
  const reward = mazeSweepReward(floors, d);
  const g = grant(b.state, reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(withMaze(g.state, { ...m, swept: true, ended: true, cleared: floors, offer: null }), {
    reward, cost: [], meta: { floors }
  });
}

/** Quét Nhanh chỉ đòi các tầng gốc; qua thêm tầng mùa thì thưởng quét tính cả tầng đó. */
function sweepError(m: MazeState): string {
  if (m.swept) return 'Tuần này đã Quét Nhanh';
  if (m.best < mazeData.floors) return 'Tuần trước chưa qua hết Mê Cung';
  if (m.ended || m.visited.length > 0 || m.at || m.floor > 0) return 'Tuần này đã vào Mê Cung, không quét được';
  return '';
}

export function mazeAbandon(state: PlayerState, _cmd: Cmd<'maze_abandon'>, ctx: Ctx): ApplyResult {
  const b = begin(state, ctx);
  if (!b.ok) return fail(b.error);
  if (b.m.ended) return fail('Lượt Mê Cung tuần này đã kết thúc');
  if (finished(b.m, dataOf(b.m))) return fail('Đã qua hết Mê Cung tuần này');
  return ok(withMaze(b.state, { ...b.m, ended: true, offer: null }), { reward: [], cost: [], meta: { floor: b.m.floor, cleared: b.m.cleared } });
}

// Trận

/** Một người ra trận Mê Cung: key là khóa trong team ('' với tướng mượn). */
export interface MazeFighter { key: string; heroId: string; cell: number; merc: boolean; borrowed: boolean; unit: UnitInput; maxHp: number }

/** Lỗi khi chưa mở được trận ở ô spec.node (rỗng là được). */
export function mazeFightError(state: PlayerState, node: string, now: number, content: GameContent, d: MazeData = dataOf(state.maze)): string {
  const lock = mazeLock(state, content, d);
  if (lock) return `Mê Cung ${lock.toLowerCase()}`;
  const m = state.maze;
  if (!m || m.week !== mazeWeek(now, content)) return 'Lượt Mê Cung tuần trước đã hết, vào lại Mê Cung';
  return runFightError(m, node, d);
}

function runFightError(m: MazeState, node: string, d: MazeData): string {
  if (m.ended) return 'Lượt Mê Cung tuần này đã kết thúc';
  if (m.offer) return 'Còn lựa chọn chưa xong';
  if (m.at !== node) return `Đang đứng ở ô ${m.at || '(chưa vào)'}, không phải ${node}`;
  const n = pendingFight(m);
  if (!n) return `Ô ${node} không có trận chờ`;
  if (n.floor !== m.floor || finished(m, d)) return `Ô ${node} không thuộc tầng đang đi`;
  if (!anyAlive(m)) return 'Cả đội đã ngã';
  return '';
}

/**
 * Người ra trận của lượt m (đúng thứ tự dựng): tướng sống trong team ở ô của đội hình hiện tại, lính thuê sống vào ô trống, tối đa
 * MAX_ON_FIELD; borrowed thay người ở ô của nó. Áp di vật (bonus, rage) và máu theo tỷ lệ. Ném lỗi khi tướng mượn trùng hay đội đầy.
 */
export function mazeFighters(
  state: PlayerState, m: MazeState, content: GameContent, borrowed?: BorrowPick & { unit?: UnitInput }, d: MazeData = dataOf(m)
): MazeFighter[] {
  const used = new Set<number>();
  const heroes = new Set<string>();
  const slots = mazeLineup(state).slots
    .filter(s => alive(m, s.heroId) && state.heroes[s.heroId] && !m.mercs.some(x => x.heroId === s.heroId))
    .sort((a, b) => a.cell - b.cell)
    .slice(0, MAX_ON_FIELD);
  const own = teamInputOf(state, slots, content);
  const list: Array<Omit<MazeFighter, 'maxHp'>> = [];
  own.forEach((unit, i) => {
    const s = slots[i]!;
    if (used.has(s.cell) || heroes.has(s.heroId)) return;
    used.add(s.cell); heroes.add(s.heroId);
    list.push({ key: s.heroId, heroId: s.heroId, cell: s.cell, merc: false, borrowed: false, unit });
  });
  for (const x of m.mercs) {
    if (list.length >= MAX_ON_FIELD) break;
    if (!alive(m, x.heroId) || heroes.has(x.heroId) || !content.sim.heroes[x.heroId]) continue;
    const pref = x.unit.cell;
    const cell = Number.isInteger(pref) && pref >= 0 && pref < GRID_CELLS && !used.has(pref) ? pref : MERC_CELLS.find(c => !used.has(c));
    if (cell === undefined) break;
    used.add(cell); heroes.add(x.heroId);
    list.push({ key: x.heroId, heroId: x.heroId, cell, merc: true, borrowed: false, unit: { ...x.unit, cell } });
  }
  let team = list;
  if (borrowed) {
    team = list.filter(f => f.cell !== borrowed.cell);
    if (team.some(f => f.heroId === borrowed.heroId)) throw new Error('Tướng mượn trùng tướng đang trong đội');
    if (team.length + 1 > MAX_ON_FIELD) throw new Error(`Đội đã đủ ${MAX_ON_FIELD} tướng, đặt tướng mượn vào ô đang có tướng`);
    const unit: UnitInput = { ...(borrowed.unit ?? { level: 1 }), heroId: borrowed.heroId, cell: borrowed.cell };
    team = [...team, { key: '', heroId: borrowed.heroId, cell: borrowed.cell, merc: false, borrowed: true, unit }];
  }
  // Di vật: bonus và rage theo vai, phe (mazeRelicEffects của dữ liệu).
  const fx = mazeRelicEffects(m.relics, team.map(f => f.heroId), d);
  const units: UnitInput[] = team.map(f => {
    const bonus = [...(f.unit.bonus ?? []), ...(fx.bonus[f.heroId] ?? [])];
    const rage = (f.borrowed ? 0 : m.team[f.key]?.rage ?? 0) + (fx.rage[f.heroId] ?? 0);
    const u: UnitInput = { ...f.unit, cell: f.cell, rage };
    if (bonus.length) u.bonus = bonus;
    return u;
  });
  return team.map((f, i) => {
    const u = units[i]!;
    const maxHp = Math.round(unitStats(u, units, content.sim).hp * HP_SCALE);
    const ratio = f.borrowed ? 1 : m.team[f.key]?.hp ?? 1;
    const unit: UnitInput = ratio < 1 ? { ...u, hp: Math.max(1, Math.round(maxHp * ratio)) } : u;
    return { ...f, unit, maxHp };
  });
}

/** BattleInput của phiên Mê Cung (battleInputFor gọi). Ném lỗi khi lượt của phiên không còn đúng. */
export function mazeBattleInput(state: PlayerState, session: BattleSession, content: GameContent, d: MazeData = dataOf(state.maze)): BattleInput {
  const spec = session.spec as MazeSpec;
  const m = state.maze;
  if (!m) throw new Error('Không có lượt Mê Cung');
  const err = runFightError(m, spec.node, d);
  if (err) throw new Error(err);
  const fighters = mazeFighters(state, m, content, session.borrowed, d);
  if (fighters.length === 0) throw new Error('Cả đội đã ngã');
  const foe = mazeFoe(m, spec.node, d);
  if (foe.right.units.length === 0) throw new Error(`Ô ${spec.node} không có địch`);
  return {
    seed: session.seed, left: { units: fighters.map(f => f.unit) }, right: foe.right, maxTime: foe.maxTime,
    ...(foe.modifiers.length ? { modifiers: foe.modifiers } : {})
  };
}

/** Lỗi của spec.borrow trong Mê Cung, rỗng là được (chưa kiểm tướng của ai). UI gọi để ẩn hay khóa nút mượn. */
export function mazeBorrowError(state: PlayerState, now: number, content: GameContent, pick?: BorrowPick): string {
  const fd = friendsData;
  if (!isUnlocked(fd.feature, state, content)) return `Mượn tướng ${unlockLabel(fd.feature, content).toLowerCase()}`;
  if (!fd.borrow.modes.includes('maze')) return 'Mê Cung không cho mượn tướng';
  const f = friendsOf(state);
  const used = f.day === dayKey(now, content.economy.daily) ? f.borrowed : 0;
  if (used >= fd.borrow.perDay && !(pick && freeBorrowFrom(state, pick.ownerId, now))) return `Hôm nay đã mượn đủ ${fd.borrow.perDay} lần`;
  if (!pick) return '';
  if (!(isInt(pick.cell) && pick.cell >= 0 && pick.cell < GRID_CELLS)) return `Ô ${String(pick.cell)} không hợp lệ (0 đến ${GRID_CELLS - 1})`;
  if (!state.maze) return 'Chưa vào Mê Cung';
  try {
    mazeFighters(state, state.maze, content, pick);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  return '';
}

/** Chốt tướng mượn cho start_battle Mê Cung (như resolveBorrow của chiến dịch): kiểm, lấy chỉ số, trừ lượt mượn trong ngày. */
export function mazeBorrow(
  state: PlayerState, pick: BorrowPick, ctx: Ctx
): { ok: true; state: PlayerState; borrowed: BorrowedUnit } | { ok: false; error: string } {
  const err = mazeBorrowError(state, ctx.now, ctx.content, pick);
  if (err) return { ok: false, error: err };
  const ext = ctx.ext?.friends;
  let ownerName: string;
  let unit: UnitInput;
  if (ext) {
    const b = ext.borrow;
    if (!b || b.ownerId !== pick.ownerId || b.heroId !== pick.heroId || b.unit?.heroId !== pick.heroId) return { ok: false, error: 'Không mượn được tướng này' };
    ownerName = b.ownerName;
    unit = b.unit;
  } else {
    const offer = pick.ownerId.startsWith(MOCK_FRIEND_PREFIX)
      ? mockBorrowOffers(state, ctx.now).find(o => o.ownerId === pick.ownerId && o.helper.heroId === pick.heroId)
      : undefined;
    if (!offer) return { ok: false, error: 'Không mượn được tướng này' };
    ownerName = offer.ownerName;
    unit = offer.unit;
  }
  if (!ctx.content.sim.heroes[pick.heroId]) return { ok: false, error: 'Không mượn được tướng này' };
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const f0 = friendsOf(state);
  const f = f0.day === day ? f0 : { ...f0, day, sent: [], claimed: 0, borrowed: 0, borrowIn: 0 };
  const borrowed: BorrowedUnit = { ...pick, ownerName, unit: { ...unit, cell: pick.cell } };
  return { ok: true, state: { ...state, friends: { ...f, borrowed: f.borrowed + (freeBorrowFrom(state, pick.ownerId, ctx.now) ? 0 : 1) } }, borrowed };
}

/**
 * Chốt trận Mê Cung sau submit_battle (log đã khớp). state là state đã đóng phiên. Xem đầu file: thắng ghi máu, nộ, heal di vật,
 * thưởng ô, di vật sau tinh anh và boss, sang tầng; thua thì người ra trận ngã, hết người thì lượt kết thúc.
 */
export function mazeSettle(state: PlayerState, session: BattleSession, log: BattleLog, ctx: Ctx, d: MazeData = dataOf(state.maze)): ApplyResult {
  const spec = session.spec as MazeSpec;
  const m0 = state.maze;
  if (!m0) return fail('Không có lượt Mê Cung');
  const node = mazeNodeOf(m0, spec.node, d);
  if (!node) return fail(`Không có ô ${spec.node}`);
  const fighters = mazeFighters(state, m0, ctx.content, session.borrowed, d);
  const win = log.winner === 0;
  const team = { ...m0.team };
  for (const f of fighters) {
    if (f.borrowed) continue;
    const uid = `L${f.cell}`;
    const snap = log.units.find(u => u.uid === uid);
    const hp = win ? hpRatio(log.finalHp[uid] ?? 0, snap?.maxHp ?? f.maxHp) : 0;
    const rage = hp > 0 ? Math.max(0, Math.min(100, Math.round(log.finalRage?.[uid] ?? 0))) : 0;
    team[f.key] = { hp, rage };
  }
  const { foeRage: _used, ...run } = m0;
  let m: MazeState = { ...run, team };
  let next = state;
  let reward: Reward = [];
  const meta: Record<string, string | number | boolean> = { node: node.id, kind: node.kind };
  if (win) {
    const heal = mazeRelicEffects(m.relics, [], d).heal;
    if (heal > 0) m = { ...m, team: healTeam(m.team, heal, false) };
    reward = mazeNodeReward(node.kind, node.floor, d);
    const g = grant(next, reward, ctx);
    if (!g.ok) return fail(g.error);
    next = g.state;
    m = { ...m, visited: [...m.visited, node.id] };
    if ((node.kind === 'elite' || node.kind === 'boss') && m.relics.length < d.relicMax) {
      const ids = mazeRelicOffer(m.seed, node.id, m.relics, d);
      if (ids.length > 0) m = { ...m, offer: { node: node.id, kind: 'relic', ids } };
    }
    if (node.kind === 'boss') {
      m = { ...m, floor: node.floor + 1, at: '', cleared: Math.max(m.cleared, node.floor + 1) };
      meta['floorCleared'] = node.floor + 1;
    }
  } else {
    m = { ...m, losses: (m.losses ?? 0) + 1 };
    if (!anyAlive(m)) {
      m = { ...m, ended: true };
      meta['ended'] = true;
    }
  }
  meta['cleared'] = m.cleared;
  return ok(withMaze(next, m), { reward, cost: [], meta });
}

// Hàm xem cho màn

export type MazeNodeState = 'done' | 'here' | 'open' | 'locked';
export type MazeRunStatus = 'locked' | 'running' | 'fight' | 'offer' | 'cleared' | 'lost' | 'ended' | 'swept';

export interface MazeTeamView {
  key: string;
  heroId: string;
  merc: boolean;
  /** Tỷ lệ máu 0..1 và nộ 0..100. */
  hp: number;
  rage: number;
  fallen: boolean;
  /** Đang đứng trong đội hình (tướng của mình) hay vào được trận (lính thuê có ô). */
  inLineup: boolean;
}

export interface MazeView {
  unlocked: boolean;
  lock: string;
  week: string;
  /** Lượt tuần này đã mở trong state chưa (chưa thì các số là lượt sẽ mở ở lệnh đầu tiên). */
  started: boolean;
  status: MazeRunStatus;
  floors: number;
  floor: number;
  at: string;
  /** Bản đồ tầng đang đi (đã qua hết thì tầng cuối) với trạng thái từng ô. */
  map: Array<MazeNode & { state: MazeNodeState }>;
  /** Ô trận đang chờ đánh (start_battle { mode: 'maze', node }), rỗng là không. */
  fight: string;
  team: MazeTeamView[];
  relics: MazeRelicDef[];
  mercs: MazeState['mercs'];
  offer: (NonNullable<MazeState['offer']> & { prices?: number[] }) | null;
  power: number;
  cleared: number;
  best: number;
  swept: boolean;
  canSweep: boolean;
  sweepReward: Reward;
  /** Xu Mê Cung đang có. */
  coins: number;
  /** Mốc ms reset tuần kế và số ms còn lại. */
  resetAt: number;
  msLeft: number;
  /** Mùa của lượt, '' là luật gốc ba tầng. */
  season: string;
  /** Lựa chọn của tình huống đang chờ (offer kind event): dòng hệ quả và lý do khóa. */
  choices: MazeChoiceView[];
  /** Nộ có sẵn của địch ở trận kế do sự kiện. */
  foeRage: number;
  explore: { points: number; marks: { at: number; reward: Reward; state: 'claimed' | 'ready' | 'locked' }[]; ready: number };
}

export interface MazeChoiceView { cost: number; lines: string[]; lock: string }

/** Trạng thái Mê Cung cho màn (hàm thuần). */
export function mazeView(state: PlayerState, now: number, content: GameContent): MazeView {
  const m = mazeRunOf(state, now, content);
  const d = dataOf(m);
  const lock = mazeLock(state, content, d);
  const week = mazeWeek(now, content);
  const started = state.maze?.week === week;
  const showFloor = Math.min(m.floor, d.floors - 1);
  const reach = new Set(mazeReachable(m, d));
  const visited = new Set(m.visited);
  const map = mazeFloorOf(m.seed, showFloor, d).nodes.map(n => ({
    ...n, state: (n.id === m.at ? 'here' : visited.has(n.id) ? 'done' : reach.has(n.id) ? 'open' : 'locked') as MazeNodeState
  }));
  const fightNode = pendingFight(m);
  const lineup = new Set(mazeLineup(state).slots.map(s => s.heroId));
  const inFight = new Set(started ? safeFighters(state, m, content).map(f => f.key) : []);
  const team: MazeTeamView[] = Object.entries(m.team).map(([key, t]) => {
    const merc = m.mercs.some(x => x.heroId === key);
    return { key, heroId: key, merc, hp: t.hp, rage: t.rage, fallen: t.hp <= 0, inLineup: started ? inFight.has(key) : merc || lineup.has(key) };
  });
  const status: MazeRunStatus = lock ? 'locked'
    : m.swept ? 'swept'
      : m.ended ? (anyAlive(m) ? 'ended' : 'lost')
        : m.offer ? 'offer'
          : finished(m, d) ? 'cleared'
            : fightNode ? 'fight' : 'running';
  const offer = m.offer ? { ...m.offer, ...(m.offer.kind === 'merchant' ? { prices: m.offer.ids.map(g => mazeGoodPrice(g, d)) } : {}) } : null;
  const resetAt = weekStartAt(week, content) + WEEK_MS;
  const event = m.offer?.kind === 'event' ? mazeEventById[m.offer.ids[0]!] : undefined;
  const points = mazeExplorePoints(m, d);
  const marks = mazeSeasonData.explore.marks.map((x, i) => ({
    ...x, state: m.claimed?.includes(i) ? 'claimed' as const : x.at <= points ? 'ready' as const : 'locked' as const
  }));
  return {
    unlocked: !lock, lock, week, started, status, floors: d.floors, floor: m.floor, at: m.at, map,
    fight: fightNode && !m.ended ? fightNode.id : '', team,
    relics: m.relics.map(mazeRelicDef).filter((r): r is MazeRelicDef => !!r), mercs: m.mercs, offer,
    power: m.power, cleared: m.cleared, best: m.best, swept: m.swept,
    canSweep: !lock && !sweepError(m), sweepReward: mazeSweepReward(Math.min(m.best, d.floors), d),
    coins: state.items[d.currency] ?? 0, resetAt, msLeft: Math.max(0, resetAt - now),
    season: m.season ?? '', foeRage: m.foeRage ?? 0,
    choices: event ? event.choices.map(c => ({ cost: c.cost ?? 0, lines: mazeEventLines(c, eventGold(state, content)), lock: choiceError(state, m, c) })) : [],
    explore: { points, marks, ready: lock ? 0 : marks.filter(x => x.state === 'ready').length }
  };
}

function safeFighters(state: PlayerState, m: MazeState, content: GameContent): MazeFighter[] {
  try {
    return mazeFighters(state, m, content);
  } catch {
    return [];
  }
}
