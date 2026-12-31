// Bang chiến phía người chơi. Số liệu và hàm thuần (lịch, sao, thưởng) ở @nxt/data
// guildwar.ts; bản đồ, ô, lượt, sao của bang, nhật ký nằm ở server (apps/api, GuildWarActor). Core không giữ đếm lượt hay sao trong
// state: server cấp ctx.ext.guildWar cho lệnh trận và tự ghi kết quả từ meta của submit_battle.
//   - start_battle { mode: 'guild_war', war, cell } gọi guildWarStart (reducers/battle.ts): tính năng guild_war mở; ctx.ext.guildWar
//     phải có (thiếu là bản offline: "Bang chiến cần mạng"), khác null (null: "Không đánh được ô này", server đã xét cặp, giai đoạn,
//     lượt, ô của bang đối thủ), trùng war và cell của spec, attacksLeft > 0, đội phòng thủ hợp lệ; đội chiến dịch có người. Không
//     xét giai đoạn theo ngày ở core vì dev và staging có nút nhảy giai đoạn (server quyết). Phiên giữ đủ số để dựng lại trận không
//     cần ext (GuildWarSpec: ngày game lúc vào trận, đội phòng thủ đã chụp, sao cũ của ô). meta: war, cell, defenderId, defender,
//     prevStars, attacksLeft (còn sau lượt này), day.
//   - battleInputFor (battle.ts) gọi guildWarBattleInput: đội chiến dịch đánh đội phòng thủ đã chụp (kèm Linh Thú đã
//     chụp defender.pet ở right.pet khi hợp lệ), luật trận như Đấu trường
//     (mode arena, maxTime và modifiers của arenaData: giảm thủ hai phe, hết giờ bên phòng thủ thắng); hai phe đều bật Hợp Kích vì
//     đội phòng thủ là đội người chơi.
//   - submit_battle khớp sim thì guildWarSettle: thắng theo sim, alive là số tướng phe ta (không tính đơn vị sinh giữa trận) còn máu,
//     stars = guildWarStars(win, alive), gained = phần sao tăng thêm so với sao cũ của ô (lúc vào trận; lúc nộp server cấp lại
//     ext.guildWar cùng war, cell thì lấy số lớn hơn, để hai người cùng đánh một ô không cùng ăn sao), thưởng guildWarAttackReward.
//     meta: war, cell, defenderId, day, stars, gained, prevStars, time (giây trận kẹp maxTime Đấu trường, xét khi bằng sao), alive.
import { content as dataSim, guildWarAttackReward, guildWarData, guildWarMaxStars, guildWarMultiStars, guildWarStars } from '@nxt/data';
import type { GuildWarData } from '@nxt/data';
import type { BattleInput, BattleLog, PetInput, UnitInput } from '@nxt/sim';
import type { ApplyResult, CommandResult } from '../commands';
import type { Ctx, GameContent, ServerExt } from '../ctx';
import { teamInputOf } from '../heroInput';
import { cleanExtra } from '../multiTeams';
import type { BattleSession, BattleSpec, MultiRun, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { grant } from './items';
import { cleanPetInput } from './pet';
import { fail, isInt, ok } from './util';

/** Ô bang chiến server cấp cho lệnh trận (ServerExt.guildWar khác null). */
export type GuildWarExt = NonNullable<ServerExt['guildWar']>;

/** Số của lượt Bang chiến chốt lúc mở trận, giữ trong phiên trận (battle.session.spec). */
export interface GuildWarRun {
  /** Ngày game lúc vào trận. */
  day: string;
  /** Đội phòng thủ đã chụp của ô; pet là Linh Thú đã chụp (thiếu là không mang). */
  defender: { playerId: string; name: string; team: UnitInput[]; extra?: UnitInput[][]; pet?: PetInput };
  /** Sao cao nhất ô đã bị lấy lúc vào trận. */
  prevStars: number;
}

export type GuildWarSpec = Extract<BattleSpec, { mode: 'guild_war' }> & GuildWarRun;

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
/** Content sim mặc định để kiểm Linh Thú khi người gọi không đưa content (guildWarRunOf). */
const DATA_SIM: Pick<GameContent, 'sim'> = { sim: dataSim };

/**
 * Đội phòng thủ hợp lệ (mảng không rỗng, mỗi tướng có heroId và ô); không thì null. Linh Thú giữ khi cleanPetInput
 * nhận, hỏng thì bỏ riêng nó (đội vẫn hợp lệ).
 */
function cleanDefender(x: unknown, content: Pick<GameContent, 'sim'> = DATA_SIM): GuildWarRun['defender'] | null {
  if (!isObj(x)) return null;
  const team = x['team'];
  if (typeof x['playerId'] !== 'string' || typeof x['name'] !== 'string') return null;
  if (!Array.isArray(team) || team.length === 0 || !team.every(u => isObj(u) && typeof u['heroId'] === 'string' && isNum(u['cell']))) return null;
  const pet = cleanPetInput(x['pet'], content);
  const extra = cleanExtra(x['extra'], team as UnitInput[]);
  return { playerId: x['playerId'], name: x['name'], team: team as UnitInput[], ...(extra ? { extra } : {}), ...(pet ? { pet } : {}) };
}

const starsOk = (n: unknown, d: GuildWarData): n is number => isInt(n) && n >= 0 && n <= guildWarMaxStars(d);

/** Phiên guild_war đủ số để dựng lại trận; null là thiếu hoặc hỏng. */
export function guildWarRunOf(spec: BattleSpec, d: GuildWarData = guildWarData): GuildWarSpec | null {
  if (spec.mode !== 'guild_war') return null;
  const s = spec as Partial<GuildWarSpec>;
  if (typeof s.war !== 'string' || typeof s.cell !== 'string' || typeof s.day !== 'string') return null;
  if (!starsOk(s.prevStars, d) || !cleanDefender(s.defender)) return null;
  return s as GuildWarSpec;
}

/**
 * Lý do chưa vào Bang chiến được về phía người chơi (tính năng, đội chiến dịch), rỗng là được; màn gọi để khóa nút. Phần cặp,
 * giai đoạn, lượt, ô do server xét (GuildWarStatus).
 */
export function guildWarLock(state: PlayerState, content: GameContent, d: GuildWarData = guildWarData): string {
  if (!isUnlocked(d.feature, state, content)) return `Bang chiến ${unlockLabel(d.feature, content).toLowerCase()}`;
  if (state.lineups.campaign.length === 0) return 'Đội chiến dịch trống';
  return '';
}

export type GuildWarStartResult = { ok: true; spec: GuildWarSpec; result: CommandResult } | { ok: false; error: string };

/** Mở lượt Bang chiến cho start_battle (xem đầu file). Không đổi state, không dùng ctx.rng (seed do start_battle cấp). */
export function guildWarStart(state: PlayerState, spec: Extract<BattleSpec, { mode: 'guild_war' }>, ctx: Ctx, d: GuildWarData = guildWarData): GuildWarStartResult {
  if (!isUnlocked(d.feature, state, ctx.content)) return { ok: false, error: guildWarLock(state, ctx.content, d) };
  const ext = ctx.ext?.guildWar;
  if (ext === undefined) return { ok: false, error: 'Bang chiến cần mạng' };
  if (ext === null) return { ok: false, error: 'Không đánh được ô này' };
  if (!isObj(ext) || ext.war !== spec.war || ext.cell !== spec.cell) return { ok: false, error: `Ô ${spec.cell} không khớp ô server cấp` };
  if (!isInt(ext.attacksLeft) || ext.attacksLeft <= 0) return { ok: false, error: `Hết lượt tấn công hôm nay (${d.attacksPerDay} lượt mỗi ngày)` };
  if (!starsOk(ext.prevStars, d)) return { ok: false, error: `Sao của ô không hợp lệ: ${String(ext.prevStars)}` };
  const defender = cleanDefender(ext.defender, ctx.content);
  if (!defender) return { ok: false, error: 'Đội phòng thủ của ô hỏng' };
  if (state.lineups.campaign.length === 0) return { ok: false, error: 'Đội chiến dịch trống' };
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const full: GuildWarSpec = { mode: 'guild_war', war: spec.war, cell: spec.cell, day, defender, prevStars: ext.prevStars };
  return {
    ok: true, spec: full,
    result: {
      reward: [], cost: [], meta: {
        war: spec.war, cell: spec.cell, defenderId: defender.playerId, defender: defender.name, prevStars: ext.prevStars,
        attacksLeft: ext.attacksLeft - 1, day
      }
    }
  };
}

/** BattleInput của phiên Bang chiến (battleInputFor gọi). Ném lỗi khi phiên thiếu số chốt lúc vào trận. */
export function guildWarBattleInput(state: PlayerState, session: BattleSession, content: GameContent): BattleInput {
  const run = guildWarRunOf(session.spec);
  if (!run) throw new Error('Lượt Bang chiến của phiên thiếu số chốt lúc vào trận');
  const ad = content.arena;
  // Linh Thú đã chụp của ô phòng thủ (kiểm lại vì phiên đọc từ save).
  const pet = cleanPetInput(run.defender.pet, content);
  return {
    seed: session.seed,
    left: { units: teamInputOf(state, state.lineups.campaign, content), combo: true },
    // Đội phòng thủ là người thật nên cũng có thưởng phe (phe ta bật ở battleInputFor).
    right: { units: run.defender.team, combo: true, synergy: true, ...(pet ? { pet } : {}) },
    mode: 'arena', maxTime: ad.maxTime,
    ...(ad.modifiers?.length ? { modifiers: ad.modifiers } : {})
  };
}

/** Số tướng phe ta còn sống cuối trận (không tính đơn vị sinh giữa trận). */
export function guildWarAlive(log: BattleLog): number {
  return log.units.filter(u => u.side === 0 && !u.spawn && (log.finalHp[u.uid] ?? 0) > 0).length;
}

/** Thưởng lượt Bang chiến đã khớp sim (submit_battle, xem đầu file). */
export function guildWarSettle(state: PlayerState, spec: BattleSpec, log: BattleLog, ctx: Ctx, d: GuildWarData = guildWarData): ApplyResult {
  const run = guildWarRunOf(spec, d);
  if (!run) return fail('Lượt Bang chiến của phiên không hợp lệ');
  const alive = guildWarAlive(log);
  return settleRun(state, run, guildWarStars(log.winner === 0, alive, d), alive, Math.min(log.duration, ctx.content.arena.maxTime), ctx, d);
}

/** Thưởng lượt ba đội đã ngã ngũ: sao theo tỉ số, thời gian là tổng các trận. */
export function guildWarSettleMulti(state: PlayerState, m: MultiRun, ctx: Ctx, d: GuildWarData = guildWarData): ApplyResult {
  const run = guildWarRunOf(m.spec, d);
  if (!run) return fail('Lượt Bang chiến của phiên không hợp lệ');
  return settleRun(state, run, guildWarMultiStars(m.results, d), m.alive, m.time, ctx, d);
}

function settleRun(state: PlayerState, run: GuildWarSpec, stars: number, alive: number, seconds: number, ctx: Ctx, d: GuildWarData): ApplyResult {
  const ext = ctx.ext?.guildWar;
  const fresh = ext && ext.war === run.war && ext.cell === run.cell && starsOk(ext.prevStars, d) ? ext.prevStars : 0;
  const prevStars = Math.max(run.prevStars, fresh);
  const { gained, reward } = guildWarAttackReward(stars, prevStars, d);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const time = Math.round(seconds * 100) / 100;
  return ok(granted.state, {
    reward, cost: [], meta: {
      war: run.war, cell: run.cell, defenderId: run.defender.playerId, day: run.day, stars, gained, prevStars, time, alive
    }
  });
}
