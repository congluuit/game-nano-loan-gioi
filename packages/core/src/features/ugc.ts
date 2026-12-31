// Ra Đề. Số liệu ở @nxt/data ugc.json.
//   - Đề (UgcSnap) chụp chỉ số chuẩn của đội giữ đề và rổ tướng lúc đăng, nên chỉnh standard.json không đổi đề đã đăng. Số gốc và
//     kỹ năng tướng vẫn đọc từ bản game: đổi thì server giải lại bằng lời giải mẫu (ugcSolves), không thắng nữa thì đề hết hạn.
//   - ugc_puzzle_post: chạy lại lời giải của tác giả đúng seed của đề, thắng mới nhận. Hook apps/api ghi đề vào D1.
//   - Giải đề là trận mode 'ugc': key là id đề, args.team là cách xếp; đề lấy từ ctx.ext.ugc. Trận tự đánh, có lệnh tay thì không tính.
//   - ugc_picked (hệ thống): đề vào Đề Tuyển, trao danh hiệu. Quà đi bằng thư.
import { GRID_CELLS, MAX_ON_FIELD, SIM_VERSION, simulateBattle } from '@nxt/sim';
import type { BattleInput, Modifier, TeamInput, UnitInput } from '@nxt/sim';
import { ugcData } from '@nxt/data';
import type { UgcTitle } from '@nxt/data';
import type { ApplyResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { BattleSession, PlayerState, Slot } from '../state';
import type { FeatureModule } from './types';
import { hashString, SIM_OUTDATED_TEXT, stableStringify } from '../net';
import { normalizeTeam } from '../normalize';
import { dayKey } from '../reducers/daily';
import { grant } from '../reducers/items';
import { fail, isInt, ok } from '../reducers/util';
import { unreleasedHeroes } from '../release';
import { isUnlocked, unlockLabel } from '../unlocks';

/** Khóa danh hiệu Người Ra Đề trong quests.titles. */
export const UGC_TITLE = 'ugc:0';
const SEED_MAX = 0x7fffffff;
const PICKS_KEPT = 40;

export interface UgcSnap {
  /** SIM_VERSION lúc đăng. */
  sim: number;
  seed: number;
  right: TeamInput;
  /** Rổ tướng, cell là 0 cho tới khi người giải đặt. */
  pool: UnitInput[];
  modifiers: Modifier[];
  maxTime: number;
}

/** Phần tác giả chọn, đủ để dựng lại UgcSnap ở máy và ở server. */
export interface UgcDraft { defense: Slot[]; basket: string[]; seed: number }

export interface UgcState {
  day: string;
  /** Số đề đã đăng trong ngày. */
  posts: number;
  /** Đề đã nhận thưởng giải trong ngày. */
  done: string[];
  /** Đề đã vào Đề Tuyển. */
  picks: string[];
}

/** Dữ liệu server cấp: post cho ugc_puzzle_post, puzzle cho start_battle mode ugc (null là không có đề này hay đề đã đóng). */
export interface UgcExt {
  post?: { id: string; open: number; dup?: boolean };
  puzzle?: { id: string; title: UgcTitle; owner: string; own: boolean; solved: boolean; snap: UgcSnap } | null;
}

export type UgcList = 'pick' | 'hot' | 'new' | 'friends';

/** Một đề gửi về máy người chơi. Không có lời giải mẫu, số lời giải hay tỷ lệ giải. */
export interface UgcItem {
  id: string;
  title: UgcTitle;
  at: number;
  owner: { id: string; name: string; avatar?: string; frame?: string };
  defense: Slot[];
  basket: string[];
  players: number;
  /** Điểm trung bình, 0 khi chưa ai chấm. */
  fun: number;
  hard: number;
  own: boolean;
  solved: boolean;
  tried: boolean;
  rated: boolean;
  reported: boolean;
  picked: boolean;
  /** open: đang mở; hidden: chờ xem lại; closed: đã gỡ; old: hết hạn vì luật trận đổi. */
  state: 'open' | 'hidden' | 'closed' | 'old';
}

export interface UgcPage { items: UgcItem[]; more: boolean }

export type UgcCommand =
  | { kind: 'ugc_puzzle_post'; title: UgcTitle; defense: Slot[]; basket: string[]; seed: number; solution: Slot[]; sim: number }
  | { kind: 'ugc_picked'; puzzle: string }
  | { kind: 'dev_ugc' };

const EMPTY: UgcState = { day: '', posts: 0, done: [], picks: [] };

function today(state: PlayerState, now: number, content: GameContent): UgcState {
  const u = state.ugc ?? EMPTY;
  const day = dayKey(now, content.economy.daily);
  return u.day === day ? u : { ...EMPTY, day, picks: u.picks };
}

/** Lỗi của một đội: mỗi tướng một lần, ô không trùng. Rỗng là đúng. */
function slotsError(slots: unknown, known: (id: string) => boolean): string {
  if (!Array.isArray(slots)) return 'Đội không hợp lệ';
  const heroes = new Set<string>(), cells = new Set<number>();
  for (const s of slots as (Partial<Slot> | null)[]) {
    if (!s || typeof s.heroId !== 'string' || !known(s.heroId)) return 'Có tướng không dùng được trong đề này';
    if (!isInt(s.cell) || s.cell < 0 || s.cell >= GRID_CELLS) return 'Ô đứng không hợp lệ';
    if (heroes.has(s.heroId) || cells.has(s.cell)) return 'Mỗi tướng chỉ đứng một ô, mỗi ô một tướng';
    heroes.add(s.heroId);
    cells.add(s.cell);
  }
  return '';
}

/** Tướng dùng để ra đề: mọi tướng đã ra mắt, không cần sở hữu. */
export function ugcHeroes(content: GameContent, now: number): string[] {
  const off = unreleasedHeroes(content, now);
  return content.heroOrder.filter(id => !off.has(id) && content.sim.heroes[id] && !content.sim.heroes[id].monster);
}

export function ugcDefenseError(defense: unknown, content: GameContent, now: number): string {
  const heroes = new Set(ugcHeroes(content, now));
  const err = slotsError(defense, id => heroes.has(id));
  if (err) return err;
  const n = (defense as Slot[]).length;
  return n < ugcData.defenseMin || n > MAX_ON_FIELD ? `Đội giữ đề cần ${ugcData.defenseMin} đến ${MAX_ON_FIELD} tướng` : '';
}

export function ugcBasketError(basket: unknown, content: GameContent, now: number): string {
  const heroes = new Set(ugcHeroes(content, now));
  if (!Array.isArray(basket) || basket.some(id => !heroes.has(id as string))) return 'Có tướng không dùng được trong đề này';
  return basket.length !== ugcData.basket || new Set(basket).size !== basket.length ? `Rổ cần đúng ${ugcData.basket} tướng khác nhau` : '';
}

/** Cách xếp của người giải: đúng pick tướng lấy từ rổ. */
export function ugcTeamError(team: unknown, basket: readonly string[]): string {
  const err = slotsError(team, id => basket.includes(id));
  return err || ((team as Slot[]).length !== ugcData.pick ? `Cần xếp đủ ${ugcData.pick} tướng` : '');
}

export const ugcTitleOk = (t: unknown): t is UgcTitle =>
  Array.isArray(t) && t.length === 2 && ugcData.titles.a.includes(t[0] as string) && ugcData.titles.b.includes(t[1] as string);

/** Chụp đề từ bản nháp đã kiểm. */
export function ugcSnapshot(d: UgcDraft, content: GameContent): UgcSnap {
  return {
    sim: SIM_VERSION, seed: d.seed,
    right: normalizeTeam(d.defense.map(s => ({ heroId: s.heroId, cell: s.cell })), content),
    pool: normalizeTeam(d.basket.map(heroId => ({ heroId, cell: 0 })), content).units,
    modifiers: ugcData.modifiers, maxTime: ugcData.maxTime
  };
}

export function ugcInput(snap: UgcSnap, team: readonly Slot[]): BattleInput {
  const units = team.map(s => {
    const u = snap.pool.find(x => x.heroId === s.heroId);
    if (!u) throw new Error(`Rổ không có tướng ${s.heroId}`);
    return { ...u, cell: s.cell };
  });
  return { seed: snap.seed, left: { units, combo: true, synergy: true }, right: snap.right, maxTime: snap.maxTime, modifiers: snap.modifiers };
}

export const ugcSolves = (snap: UgcSnap, team: readonly Slot[], content: GameContent): boolean =>
  simulateBattle(ugcInput(snap, team), content.sim).winner === 0;

/** Khóa so trùng đề: cùng đội giữ đề (kể cả ô đứng) và cùng rổ tướng. */
export const ugcSignature = (d: Pick<UgcDraft, 'defense' | 'basket'>): string =>
  hashString(`${d.defense.map(s => `${s.cell}:${s.heroId}`).sort().join()}|${[...d.basket].sort().join()}`);

const keys = new WeakMap<object, string>();

/** Dấu của luật trận và số tướng đang chạy: khác dấu lúc soát đề lần cuối thì phải giải lại bằng lời giải mẫu. */
export function ugcContentKey(content: GameContent): string {
  let k = keys.get(content.sim);
  if (!k) keys.set(content.sim, k = `${SIM_VERSION}:${hashString(stableStringify(content.sim))}`);
  return k;
}

export interface UgcView { unlocked: boolean; label: string; postsLeft: number; rewardsLeft: number; picks: number }

export function ugcView(state: PlayerState, o: { now: number; content: GameContent }): UgcView {
  const u = today(state, o.now, o.content);
  return {
    unlocked: isUnlocked(ugcData.feature, state, o.content), label: unlockLabel(ugcData.feature, o.content),
    postsLeft: Math.max(0, ugcData.postsPerDay - u.posts), rewardsLeft: Math.max(0, ugcData.solveRewardsPerDay - u.done.length),
    picks: u.picks.length
  };
}

const lockedError = (state: PlayerState, content: GameContent): string =>
  isUnlocked(ugcData.feature, state, content) ? '' : `Ra Đề ${unlockLabel(ugcData.feature, content).toLowerCase()}`;

function post(state: PlayerState, cmd: Extract<UgcCommand, { kind: 'ugc_puzzle_post' }>, ctx: Ctx): ApplyResult {
  const { content, now } = ctx;
  const locked = lockedError(state, content);
  if (locked) return fail(locked);
  const slot = ctx.ext?.ugc?.post;
  if (!slot) return fail('Cần có mạng để đăng đề');
  if (cmd.sim !== SIM_VERSION) return fail(SIM_OUTDATED_TEXT);
  const u = today(state, now, content);
  if (u.posts >= ugcData.postsPerDay) return fail('Hôm nay bạn đã đăng đề rồi, mai đăng tiếp nhé');
  if (slot.open >= ugcData.maxOpen) return fail(`Bạn đang có ${slot.open} đề mở, gỡ bớt một đề rồi đăng`);
  if (slot.dup) return fail('Đã có đề y hệt thế này, đổi đội hay rổ tướng rồi đăng nhé');
  if (!ugcTitleOk(cmd.title)) return fail('Tên đề không hợp lệ');
  if (!isInt(cmd.seed) || cmd.seed < 0 || cmd.seed > SEED_MAX) return fail('Đề không hợp lệ');
  const err = ugcDefenseError(cmd.defense, content, now) || ugcBasketError(cmd.basket, content, now) || ugcTeamError(cmd.solution, cmd.basket);
  if (err) return fail(err);
  if (!ugcSolves(ugcSnapshot(cmd, content), cmd.solution, content)) return fail('Lời giải của bạn chưa thắng được đề này, thử lại rồi đăng nhé');
  return ok({ ...state, ugc: { ...u, posts: u.posts + 1 } }, { reward: [], cost: [], meta: { ugcId: slot.id } });
}

/** Phần của đề giữ trong phiên trận, đủ để dựng trận mà không cần ext nữa. */
interface RunSnap { id: string; title: UgcTitle; owner: string; solved: boolean; team: Slot[]; snap: UgcSnap }

export const ugcRun = (session: Pick<BattleSession, 'snap'>): RunSnap => JSON.parse(session.snap ?? '{}') as RunSnap;

export const ugcFeature: FeatureModule<UgcCommand> = {
  kinds: ['ugc_puzzle_post', 'ugc_picked', 'dev_ugc'],

  apply(state, cmd, ctx) {
    switch (cmd.kind) {
      case 'ugc_puzzle_post': return post(state, cmd, ctx);
      case 'ugc_picked': {
        if (!ctx.system) return fail('Lệnh hệ thống');
        if (typeof cmd.puzzle !== 'string' || !cmd.puzzle) return fail('Thiếu id đề');
        const u = today(state, ctx.now, ctx.content);
        if (u.picks.includes(cmd.puzzle)) return ok(state, { reward: [], cost: [], meta: { dup: true } });
        const titles = state.quests.titles;
        return ok({
          ...state, ugc: { ...u, picks: [...u.picks, cmd.puzzle].slice(-PICKS_KEPT) },
          quests: titles.includes(UGC_TITLE) ? state.quests : { ...state.quests, titles: [...titles, UGC_TITLE] }
        }, { reward: [], cost: [] });
      }
      case 'dev_ugc': {
        if (!ctx.dev) return fail('Chỉ dùng ở bản dev');
        return ok({ ...state, ugc: { ...EMPTY, picks: state.ugc?.picks ?? [] } }, { reward: [], cost: [] });
      }
    }
  },

  battle: {
    mode: 'ugc',
    start(state, spec, ctx) {
      const locked = lockedError(state, ctx.content);
      if (locked) return { ok: false, error: locked };
      const p = ctx.ext?.ugc?.puzzle;
      if (p === undefined) return { ok: false, error: 'Cần có mạng để giải đề' };
      if (!p || p.id !== spec.key) return { ok: false, error: 'Đề này không còn mở nữa' };
      if (p.own) return { ok: false, error: 'Đề này của bạn, để người khác giải nhé' };
      if (p.snap.sim > SIM_VERSION) return { ok: false, error: SIM_OUTDATED_TEXT };
      const team = spec.args?.team;
      const err = ugcTeamError(team, p.snap.pool.map(x => x.heroId));
      if (err) return { ok: false, error: err };
      const run: RunSnap = {
        id: p.id, title: p.title, owner: p.owner, solved: p.solved, snap: p.snap, team: team!.map(s => ({ heroId: s.heroId, cell: s.cell }))
      };
      return { ok: true, state, snap: JSON.stringify(run) };
    },
    input(_state, session) {
      const run = ugcRun(session);
      return ugcInput(run.snap, run.team);
    },
    settle(state, session, log, ctx) {
      const run = ugcRun(session);
      const solved = log.winner === 0 && !log.inputs?.length;
      const u = today(state, ctx.now, ctx.content);
      const meta = { ugcId: run.id, ugcSolved: solved, ugcFirst: solved && !run.solved && !u.done.includes(run.id) };
      if (!meta.ugcFirst || u.done.length >= ugcData.solveRewardsPerDay) return ok(state, { reward: [], cost: [], meta });
      const got = grant({ ...state, ugc: { ...u, done: [...u.done, run.id] } }, ugcData.solveReward, ctx);
      return got.ok ? ok(got.state, { reward: ugcData.solveReward, cost: [], meta }) : fail(got.error);
    }
  },

  clean(s, raw) {
    const r = raw['ugc'];
    if (!r || typeof r !== 'object') return;
    const u = r as Record<string, unknown>;
    const ids = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x !== ''))].slice(-max) : []);
    s.ugc = {
      day: typeof u['day'] === 'string' ? u['day'] : '', posts: isInt(u['posts']) && u['posts'] > 0 ? u['posts'] : 0,
      done: ids(u['done'], ugcData.solveRewardsPerDay), picks: ids(u['picks'], PICKS_KEPT)
    };
  }
};
