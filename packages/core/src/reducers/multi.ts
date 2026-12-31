// Lượt ba đội: tối đa ba phiên trận nối nhau, bên nào thắng hai trận trước thì xong. battle.multi giữ lượt đang dở.
//   - start_battle { multi: true } mở lượt và trận đầu; submit_battle ghi trận, chưa ngã ngũ thì nghỉ (open rỗng, until là hạn mở
//     trận kế); start_battle { multi: true, round } mở trận kế, không trừ vé hay lượt.
//   - Thua lượt không thưởng (forfeitMulti): rời trận đang đánh rồi mở trận khác, quá hạn, kết quả nộp lệch, mở lượt Đấu trường hay Bang
//     chiến mới. Trận đã mở thì không vào lại được, nên không ai tải lại trang để đánh lại một trận sắp thua.
import { content as dataSim } from '@nxt/data';
import type { BattleInput, UnitInput } from '@nxt/sim';
import type { Ctx, GameContent } from '../ctx';
import { MULTI_TEAMS, multiTeamInputs, multiWinner } from '../multiTeams';
import type { BattleSession, BattleSpecMode, MultiRun, PlayerState } from '../state';
import { arenaForfeit } from './arena';
import { guildWarRunOf } from './guildwar';
import { cleanPetInput, petInputOf } from './pet';
import { isInt } from './util';

export type MultiMode = MultiRun['spec']['mode'];

/** Lượt vừa bị tính thua vì bỏ dở, trong meta.forfeit: server báo bên phòng thủ, ghi lượt Bang chiến 0 sao, màn hình báo người chơi. */
export interface MultiForfeit {
  id: string;
  mode: MultiMode;
  at: number;
  rounds: boolean[];
  opponent: string;
  opponentId?: string;
  war?: string;
}

/** Lượt đang dở cho màn hình. */
export interface MultiPending {
  mode: MultiMode;
  slot?: number;
  war?: string;
  cell?: string;
  results: boolean[];
  /** Còn đánh tiếp được trận kế. */
  resume: boolean;
  until: number;
}

export interface MultiFoe { name: string; playerId?: string; teams: UnitInput[][]; pet?: unknown; real: boolean }

/** Bên phòng thủ của lượt, null là không đủ ba đội. */
export function multiFoe(state: PlayerState, spec: MultiRun['spec']): MultiFoe | null {
  if (spec.mode === 'arena') {
    const t = state.arena.run?.target;
    if (!t?.extra) return null;
    return { name: t.name, teams: [t.team, ...t.extra], pet: t.pet, real: t.kind === 'player', ...(t.playerId ? { playerId: t.playerId } : {}) };
  }
  const d = guildWarRunOf(spec)?.defender;
  return d?.extra ? { name: d.name, playerId: d.playerId, teams: [d.team, ...d.extra], pet: d.pet, real: true } : null;
}

/**
 * Lượt ba đội cho spec vừa mở (arena.run hay phiên Bang chiến đã chốt đối thủ). null là đánh một đội như thường. Đối thủ chỉ mang
 * extra khi bên công đủ hạng (offlineSeatFoes, LadderCore) hay cặp vòng cuối mùa, nên ở đây không xét hạng lại.
 */
export function newMulti(state: PlayerState, spec: MultiRun['spec'], now: number, content: GameContent): MultiRun | null {
  if (!multiFoe(state, spec)) return null;
  const teams = multiTeamInputs(state, 'attack', content);
  if (!teams) return null;
  const pet = petInputOf(state, content);
  return { id: '', spec, teams, ...(pet ? { pet } : {}), results: [], lost: 0, alive: 0, damage: 0, time: 0, at: now, open: '', until: 0 };
}

/** Trận kế của lượt run với hạt giống seed. */
export function multiInput(state: PlayerState, run: MultiRun, seed: number, content: GameContent): BattleInput {
  const foe = multiFoe(state, run.spec);
  const i = run.results.length;
  if (!foe || !run.teams[i]) throw new Error('Lượt ba trận của phiên không còn mở');
  const ad = content.arena;
  const pet = cleanPetInput(run.pet, content);
  const foePet = foe.real ? cleanPetInput(foe.pet, content) : undefined;
  return {
    seed, mode: 'arena', maxTime: ad.maxTime,
    left: { units: run.teams[i]!, combo: true, synergy: true, ...(pet ? { pet } : {}) },
    right: { units: foe.teams[i]!, ...(foe.real ? { combo: true, synergy: true } : {}), ...(foePet ? { pet: foePet } : {}) },
    ...(ad.modifiers?.length ? { modifiers: ad.modifiers } : {})
  };
}

export function multiBattleInput(state: PlayerState, session: BattleSession, content: GameContent): BattleInput {
  const run = state.battle.multi;
  if (!run || run.open !== session.id) throw new Error('Lượt ba trận của phiên không còn mở');
  return multiInput(state, run, session.seed, content);
}

/** Bỏ lượt đang dở và tính thua (xem đầu file). Phiên của nó cũng đóng. */
export function forfeitMulti(state: PlayerState, now: number, content: GameContent): { state: PlayerState; forfeit?: MultiForfeit } {
  const run = state.battle.multi;
  if (!run) return { state };
  const foe = multiFoe(state, run.spec);
  const { multi: _m, ...rest } = state.battle;
  let next: PlayerState = { ...state, battle: { ...rest, session: rest.session?.id === run.open ? null : rest.session } };
  if (run.spec.mode === 'arena') next = arenaForfeit(next, run.results, now, content);
  return {
    state: next,
    forfeit: {
      id: run.id, mode: run.spec.mode, at: run.at, rounds: run.results, opponent: foe?.name ?? '',
      ...(foe?.playerId ? { opponentId: foe.playerId } : {}), ...(run.spec.mode === 'guild_war' ? { war: run.spec.war } : {})
    }
  };
}

const lapsed = (state: PlayerState, run: MultiRun, now: number): boolean =>
  now > run.until || (run.open !== '' && state.battle.session?.id !== run.open);

/** Lượt đang dở đã quá hạn hay mất phiên thì tính thua; còn hạn thì giữ. */
export function lapseMulti(state: PlayerState, ctx: Ctx): { state: PlayerState; forfeit?: MultiForfeit } {
  const run = state.battle.multi;
  return run && lapsed(state, run, ctx.now) ? forfeitMulti(state, ctx.now, ctx.content) : { state };
}

/** Sắp mở trận mode: trận đang đánh dở, lượt quá hạn, hay mở lượt PvP mới thì lượt cũ tính thua. Đang nghỉ mà đi đánh PvE thì giữ. */
export function cutMulti(state: PlayerState, mode: BattleSpecMode | undefined, ctx: Ctx): { state: PlayerState; forfeit?: MultiForfeit } {
  const run = state.battle.multi;
  if (!run) return { state };
  return run.open || mode === 'arena' || mode === 'guild_war' || lapsed(state, run, ctx.now) ? forfeitMulti(state, ctx.now, ctx.content) : { state };
}

export function multiPending(state: PlayerState, now: number): MultiPending | null {
  const run = state.battle.multi;
  if (!run) return null;
  return {
    mode: run.spec.mode, results: run.results, until: run.until, resume: run.open === '' && now <= run.until,
    ...(run.spec.mode === 'arena' ? { slot: run.spec.slot } : { war: run.spec.war, cell: run.spec.cell })
  };
}

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** battle.multi từ save, hỏng thì null (lượt mất, arena.run còn thì như lượt bỏ dở kiểu cũ). */
export function cleanMultiRun(x: unknown): MultiRun | null {
  if (!x || typeof x !== 'object') return null;
  const r = x as Partial<MultiRun>;
  const spec = r.spec;
  if (typeof r.id !== 'string' || !r.id || typeof r.open !== 'string' || !spec || typeof spec !== 'object') return null;
  if (spec.mode === 'arena' ? !isInt(spec.slot) : spec.mode !== 'guild_war' || !guildWarRunOf(spec)) return null;
  const teamOk = (t: unknown) => Array.isArray(t) && t.length > 0 && t.every(u => u && typeof u === 'object' && typeof (u as UnitInput).heroId === 'string' && isNum((u as UnitInput).cell));
  if (!Array.isArray(r.teams) || r.teams.length !== MULTI_TEAMS || !r.teams.every(teamOk)) return null;
  if (!Array.isArray(r.results) || r.results.some(b => typeof b !== 'boolean') || multiWinner(r.results) !== null) return null;
  if (![r.lost, r.alive, r.damage, r.time, r.at, r.until].every(isNum)) return null;
  const pet = cleanPetInput(r.pet, { sim: dataSim });
  return {
    id: r.id, spec, teams: r.teams, ...(pet ? { pet } : {}), results: r.results, lost: r.lost!, alive: r.alive!, damage: r.damage!, time: r.time!,
    at: r.at!, open: r.open, until: r.until!
  };
}
