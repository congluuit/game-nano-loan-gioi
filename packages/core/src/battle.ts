// Trận do server xác thực. Hàm thuần dùng chung client và server:
//   battleInputFor(state, session, content): dựng đúng BattleInput của phiên (đội phe ta theo đội hình của chế độ trong state,
//     phe địch theo dữ liệu, seed của phiên). Client dựng trận bằng hàm này nên trận diễn trên máy khớp trận server chạy lại.
//     Cách dựng giữ y như BattleScreen trước đây: chiến dịch, Tinh Anh, phó bản, Đấu trường dùng đội chiến dịch; tháp dùng
//     đội của tháp (lineupOf 'tower' hay 'faction:<phe>'); Giữ Cổng, Săn Boss dùng gateLineup, bossLineup (rỗng thì đội chiến
//     dịch). Gate, boss, arena dựng từ lượt đang mở (gate.run, boss.run, arena.run); lượt không còn hay đã đổi (seed khác phiên,
//     độ khó, boss, ô khác spec) thì ném lỗi.
//   verifyBattle(input, inputs, summary, content): kiểm inputs (số lượng, tick nguyên không giảm, chỉ lệnh của phe ta, kiểu
//     lệnh hợp lệ), chạy simulateBattle với inputs rồi so với summary (winner, duration sai số durationEps, score của Giữ Cổng và
//     Săn Boss sai số scoreEps); trả log khi khớp.
//   battleStats(log): số tướng phe ta ngã, tổng sát thương phe ta (cho battle_end, elite_win), như client đếm.
//   Phiên chiến dịch có borrowed (tướng mượn đã chụp) thì đội dựng bằng borrowedCampaignTeam (reducers/friends.ts): tướng
//     mượn thay tướng ở ô của nó, chỉ số lấy y từ phiên nên client và server dựng cùng trận.
//   Mê Cung dựng bằng mazeBattleInput (reducers/maze.ts), tướng mượn của phiên cũng thay người ở ô của nó.
//   Bang chiến dựng bằng guildWarBattleInput (reducers/guildwar.ts) từ đội phòng thủ đã chụp trong phiên.
//   Đội người thật đã chụp (Đấu trường run.target, Bang chiến defender của phiên) có pet thì đặt right.pet.
//   Phiên của lượt ba đội (spec.multi) dựng bằng multiBattleInput (reducers/multi.ts).
import { cleanPetInput, petInputOf } from './reducers/pet';
import { applyDayRule, bossBattle, dayRuleAt, dayRuleOf, dungeonTeam, eliteStage, endlessFloor, factionTowerFloor, gateBattle, MAIN_TOWER, onlineBattle, stageDef, towerFloor } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleInput, BattleLog, TickCommand } from '@nxt/sim';
import type { BattleSummary } from './commands';
import type { GameContent } from './ctx';
import { featureBattle, withMeal } from './features';
import { campaignTeam, teamInputOf } from './heroInput';
import { factionLineupKey, lineupOf } from './lineups';
import { arenaRunOpponent } from './reducers/arena';
import { bossLineup } from './reducers/boss';
import { FORMATION_BOOST_MODES, formationBoostModifiers } from './reducers/events-formation';
import { borrowedCampaignTeam } from './reducers/friends';
import { gateLineup } from './reducers/gate';
import { guildBossRunOf } from './reducers/guild';
import { guildWarBattleInput } from './reducers/guildwar';
import { mazeBattleInput } from './reducers/maze';
import { multiBattleInput } from './reducers/multi';
import type { BattleSession, PlayerState } from './state';

export type VerifyResult = { ok: true; log: BattleLog } | { ok: false; reason: string; log?: BattleLog };

/**
 * BattleInput của phiên session trên state. Ném lỗi khi phiên không dựng được (ải, tầng, lượt không có).
 * Hợp Kích: đội người chơi luôn bật TeamInput.combo; phe địch chỉ bật khi là người thật ở Đấu
 * trường (đội phòng thủ có playerId), địch dữ liệu và bot giữ trận như cũ.
 */
export function battleInputFor(state: PlayerState, session: BattleSession, content: GameContent): BattleInput {
  const own = featureBattle(session.spec.mode);
  if (own) return own.input(state, session, content);
  if ((session.spec.mode === 'arena' || session.spec.mode === 'guild_war') && session.spec.multi) return multiBattleInput(state, session, content);
  const input = withMeal(withFormationBoost(baseInput(state, session, content), session, content), session, content);
  const foe = session.spec.mode === 'arena' ? arenaRunOpponent(state, content) : null;
  const realFoe = !!foe?.playerId;
  // Linh Thú đang mang đi theo mọi trận phe ta (không mang thì đầu vào như cũ).
  const pet = petInputOf(state, content);
  // Đối thủ Đấu trường là người thật có Linh Thú đã chụp (run.target.pet, đã kiểm lúc chốt) thì phe địch mang nó.
  const foePet = realFoe ? cleanPetInput(foe?.pet, content) : undefined;
  return {
    // Thưởng phe như Hợp Kích: phe ta luôn bật; địch chiến dịch (tướng thật có phe, đo bot 30 ngày không lệch tiến trình) và
    // đối thủ người thật cũng bật; địch dữ liệu chế độ khác (tháp, Tinh Anh, câu đố, bot) giữ như các bảng đã dò.
    ...input, left: { ...input.left, combo: true, synergy: true, ...(pet ? { pet } : {}) },
    ...(realFoe ? { right: { ...input.right, combo: true, synergy: true, ...(foePet ? { pet: foePet } : {}) } }
      : session.spec.mode === 'campaign' ? { right: { ...input.right, synergy: true } } : {})
  };
}

/** Tuần Trận Pháp (reducers/events-formation.ts): trận PvE mở lúc boost formation chạy, đội kích hoạt trận pháp chỉ định thì thêm luật stat. */
function withFormationBoost(input: BattleInput, session: BattleSession, content: GameContent): BattleInput {
  if (!FORMATION_BOOST_MODES.has(session.spec.mode)) return input;
  const extra = formationBoostModifiers(input.left.units, session.at, content);
  return extra.length ? { ...input, modifiers: [...(input.modifiers ?? []), ...extra] } : input;
}

function baseInput(state: PlayerState, session: BattleSession, content: GameContent): BattleInput {
  const spec = session.spec;
  const seed = session.seed;
  const campaign = () => ({ units: teamInputOf(state, state.lineups.campaign, content) });
  switch (spec.mode) {
    case 'campaign': {
      const units = session.borrowed
        ? borrowedCampaignTeam(state, spec.stage, session.borrowed, content)
        : campaignTeam(state, spec.stage, content);
      // Boss chương có luật trận (Thủy Tinh nước dâng, Ngưu Ma Vương sân nóng; StageDef.modifiers) thì đưa vào trận.
      const st = stageDef(spec.stage);
      return { seed, left: { units }, right: st.team, ...(st.modifiers?.length ? { modifiers: st.modifiers } : {}) };
    }
    case 'elite': {
      const def = eliteStage(spec.elite, content.elite);
      if (!def) throw new Error(`Không có ải Tinh Anh ${spec.elite}`);
      return { seed, left: campaign(), right: def.team, maxTime: def.maxTime, modifiers: def.modifiers };
    }
    case 'dungeon': {
      const right = dungeonTeam(spec.dungeon, spec.tier, content.dungeons);
      if (right.units.length === 0) throw new Error(`Không có phó bản ${spec.dungeon} bậc ${spec.tier}`);
      // Luật ngày của Phó bản theo ngày game lúc mở phiên (session.at), client và server cùng một luật.
      const rule = dayRuleAt('dungeon', session.at, content.economy.daily);
      const units = applyDayRule(campaign().units, rule, content.sim.heroes);
      return { seed, left: { units }, right, maxTime: content.dungeons.maxTime, ...(rule?.modifiers?.length ? { modifiers: rule.modifiers } : {}) };
    }
    case 'tower': {
      const main = spec.tower === MAIN_TOWER;
      const def = main ? towerFloor(spec.floor, content.tower) : factionTowerFloor(spec.tower, spec.floor, content.factionTowers);
      if (!def) throw new Error(`Không có tầng ${spec.floor} của tháp ${spec.tower}`);
      const key = main ? 'tower' : factionLineupKey(spec.tower);
      return { seed, left: { units: teamInputOf(state, lineupOf(state, key), content) }, right: def.team, maxTime: def.maxTime };
    }
    case 'endless': {
      const def = endlessFloor(spec.season, spec.floor, content.endless);
      if (!def) throw new Error(`Không có tầng ${spec.floor} của mùa ${spec.season}`);
      return { seed, left: campaign(), right: def.team, maxTime: def.maxTime };
    }
    case 'gate': {
      const run = state.gate.run;
      if (!run || run.seed !== seed || run.difficulty !== spec.difficulty) throw new Error('Lượt Giữ Cổng của phiên không còn mở');
      const def = gateBattle(run.difficulty, run.stage, run.week, content.gate);
      if (!def) throw new Error(`Không có độ khó ${run.difficulty}`);
      return {
        seed, left: { units: teamInputOf(state, gateLineup(state).slots, content) }, right: { units: [] }, mode: 'defense',
        waves: def.waves, gate: def.gate, maxTime: def.maxTime
      };
    }
    case 'boss': {
      const run = state.boss.run;
      if (!run || run.seed !== seed || run.boss !== spec.boss) throw new Error('Lượt Săn Boss của phiên không còn mở');
      const def = bossBattle(run.boss, run.stage, run.maxHp, run.hp, content.boss);
      if (!def) throw new Error(`Không có boss ${run.boss}`);
      // Luật ngày của Săn Boss theo ngày của lượt (run.day), nối sau luật riêng của boss.
      const rule = dayRuleOf('boss', run.day);
      const mods = [...def.modifiers, ...(rule?.modifiers ?? [])];
      return {
        seed, left: { units: applyDayRule(teamInputOf(state, bossLineup(state).slots, content), rule, content.sim.heroes) }, right: { units: [def.unit] }, mode: 'boss',
        maxTime: def.maxTime, ...(mods.length ? { modifiers: mods } : {})
      };
    }
    case 'guild_boss': {
      // Boss Bang: máu chung, ải gốc chốt trong phiên lúc start_battle (GuildBossSpec của reducers/guild.ts),
      // nên dựng lại không cần ctx.ext. Trận như Săn Boss: đội Săn Boss, boss ô giữa, chế độ boss của sim.
      const run = guildBossRunOf(spec);
      if (!run) throw new Error('Lượt Boss Bang của phiên thiếu số chốt lúc vào trận');
      const def = bossBattle(run.boss, run.stage, run.maxHp, run.hp, content.boss);
      if (!def) throw new Error(`Không có boss ${run.boss}`);
      return {
        seed, left: { units: teamInputOf(state, bossLineup(state).slots, content) }, right: { units: [def.unit] }, mode: 'boss',
        maxTime: def.maxTime, ...(def.modifiers.length ? { modifiers: def.modifiers } : {})
      };
    }
    case 'arena': {
      // Đối thủ là run.target (chủ ghế đã chốt lúc arena_fight), arenaRunOpponent trả nó trước rival và bot của offer.
      const run = state.arena.run;
      const opponent = arenaRunOpponent(state, content);
      if (!run || !opponent || run.seed !== seed || run.slot !== spec.slot) throw new Error('Lượt Đấu trường của phiên không còn mở');
      // Luật trận Đấu trường (arenaData.modifiers: giảm thủ hai phe để trận ngang sức phân thắng bại trước giờ).
      const ad = content.arena;
      return {
        seed, left: campaign(), right: { units: opponent.team }, mode: 'arena', maxTime: ad.maxTime,
        ...(ad.modifiers?.length ? { modifiers: ad.modifiers } : {})
      };
    }
    case 'guild_war':
      // reducers/guildwar.ts guildWarBattleInput: đội chiến dịch đánh đội phòng thủ đã chụp trong phiên lúc start_battle,
      // luật trận như Đấu trường, hai phe bật Hợp Kích; dựng lại không cần ctx.ext.
      return guildWarBattleInput(state, session, content);
    case 'maze':
      // reducers/maze.ts mazeBattleInput: đội lượt còn sống với máu và nộ giữ, lính thuê, tướng mượn của phiên, di vật,
      // địch theo ô. Lượt không còn đúng (đã đi ô khác, đã thắng, lượt kết thúc) thì ném lỗi.
      return mazeBattleInput(state, session, content);
    case 'duel': case 'ugc': case 'market':
      throw new Error(`Chế độ trận ${spec.mode} chưa có`);
    default: {
      const unknown: never = spec;
      throw new Error(`Chế độ trận ${String((unknown as { mode: unknown }).mode)} không hợp lệ`);
    }
  }
}

/** Số tướng phe ta đã ngã (không tính đơn vị sinh giữa trận) và tổng sát thương phe ta, cùng cách đếm với client. */
export function battleStats(log: BattleLog): { lost: number; damage: number } {
  const mine = log.units.filter(u => u.side === 0);
  const lost = mine.filter(u => !u.spawn && (log.finalHp[u.uid] ?? 0) <= 0).length;
  const damage = Math.round(mine.reduce((sum, u) => sum + (log.damageDealt[u.uid] ?? 0), 0));
  return { lost, damage };
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Lý do danh sách lệnh tung tay không hợp lệ (rỗng khi hợp lệ). */
export function inputsError(inputs: unknown): string {
  if (!Array.isArray(inputs)) return 'inputs phải là mảng lệnh';
  if (inputs.length > onlineBattle.maxInputs) return `Quá nhiều lệnh (${inputs.length}, tối đa ${onlineBattle.maxInputs})`;
  let last = 1;
  for (let i = 0; i < inputs.length; i++) {
    const c = inputs[i] as Partial<TickCommand> | null;
    if (!c || typeof c !== 'object') return `Lệnh thứ ${i + 1} không đúng dạng`;
    if (!Number.isInteger(c.tick) || c.tick! < last) return `Lệnh thứ ${i + 1} có tick ${String(c.tick)} không hợp lệ (nguyên, từ ${last}, không giảm)`;
    last = c.tick!;
    if (c.kind === 'auto') {
      if (typeof (c as { on?: unknown }).on !== 'boolean') return `Lệnh thứ ${i + 1} thiếu on`;
    } else if (c.kind === 'ult') {
      const uid = (c as { uid?: unknown }).uid;
      if (typeof uid !== 'string' || !uid.startsWith('L')) return `Lệnh thứ ${i + 1} không phải tướng phe ta (${String(uid)})`;
    } else return `Lệnh thứ ${i + 1} có kiểu ${String(c.kind)} không hợp lệ`;
  }
  return '';
}

/** Lệnh tung tay chỉ giữ các trường sim đọc (bỏ trường lạ client gửi kèm). */
function cleanInputs(inputs: readonly TickCommand[]): TickCommand[] {
  return inputs.map(c => (c.kind === 'auto' ? { kind: 'auto', on: c.on, tick: c.tick } : { kind: 'ult', uid: c.uid, tick: c.tick }));
}

/** Lý do score của client lệch score của sim (rỗng khi khớp). Sim không có score thì không so. */
function scoreError(sim: BattleLog['score'], got: BattleSummary['score']): string {
  if (!sim) return '';
  if (!got || typeof got !== 'object') return 'Thiếu score';
  for (const [key, value] of Object.entries(sim)) {
    if (value === undefined) continue;
    const mine = (got as Record<string, unknown>)[key];
    if (!finite(mine) || Math.abs(mine - value) > onlineBattle.scoreEps) return `score.${key} lệch (client ${String(mine)}, server ${value})`;
  }
  return '';
}

/** Chạy lại trận input với inputs và so với summary của client. */
export function verifyBattle(input: BattleInput, inputs: readonly TickCommand[], summary: BattleSummary, content: GameContent): VerifyResult {
  const bad = inputsError(inputs);
  if (bad) return { ok: false, reason: bad };
  if (!summary || typeof summary !== 'object') return { ok: false, reason: 'Thiếu tóm tắt trận' };
  if (summary.winner !== 0 && summary.winner !== 1) return { ok: false, reason: `winner không hợp lệ: ${String(summary.winner)}` };
  if (!finite(summary.duration)) return { ok: false, reason: `duration không hợp lệ: ${String(summary.duration)}` };
  const log = simulateBattle({ ...input, inputs: cleanInputs(inputs) }, content.sim);
  if (log.winner !== summary.winner) return { ok: false, reason: `winner lệch (client ${summary.winner}, server ${log.winner})`, log };
  if (Math.abs(log.duration - summary.duration) > onlineBattle.durationEps) {
    return { ok: false, reason: `duration lệch (client ${summary.duration}, server ${log.duration})`, log };
  }
  const score = scoreError(log.score, summary.score);
  if (score) return { ok: false, reason: score, log };
  return { ok: true, log };
}
