// start_battle, submit_battle và chặn lệnh nộp trận trực tiếp khi ctx.strictBattle.
//   - start_battle: kiểm spec như lệnh của chế độ sẽ kiểm rồi mở phiên (battle.session, phiên cũ bị bỏ). Chiến dịch, Tinh Anh,
//     phó bản, tháp chỉ kiểm (ải đã mở, tầng kế và luật đội, bậc mở, còn vé nếu lệnh thắng cần vé), seed bằng ctx.rng. Giữ Cổng,
//     Săn Boss, Đấu trường chạy gateStart, bossStart, arenaFight bên trong (trừ vé, mở lượt như cũ, meta của lệnh đó giữ) rồi
//     mở phiên với seed của lượt. id `b<seq>`, expiresAt = ctx.now + onlineBattle.sessionMs. meta thêm battleId, seed.
//   - submit_battle: sai id hay hết hạn thì từ chối (state y nguyên). Dựng lại BattleInput bằng battleInputFor, verifyBattle.
//     Lệch (hay inputs sai, lượt của phiên không còn): vẫn ok, phiên bị hủy, battle.rejects tăng, không thưởng, meta
//     { rejected: true, reason, battleId } (server ghi log ở hook battle; client coi meta.rejected là lỗi). Khớp: phiên đóng,
//     chạy logic của chế độ bằng số của sim (winStage, eliteWin, dungeonWin, towerWin khi thắng; gateSubmit, bossSubmit,
//     arenaSubmit thắng hay thua) rồi battleEnd như client vẫn gửi sau trận. Reducer gọi thẳng (không qua apply) nên
//     battleGuard không chặn; sự kiện của các lệnh bên trong gộp vào result.events vì apply chỉ gọi eventsOf với submit_battle.
//     Lệnh của chế độ từ chối (kho đầy...) thì submit_battle từ chối với lỗi đó, phiên còn mở.
//     meta: meta của lệnh chế độ cộng battleId, win.
//   - Vé Tinh Anh, phó bản (mục Tinh Anh, phó bản: thua không mất vé): phiên KHÔNG giữ vé. start_battle chỉ kiểm còn vé
//     (ticketError) để khỏi vào trận vô ích; vé trừ lúc nộp thắng (eliteWin, dungeonWin). Mỗi người chỉ có một phiên (phiên mới bỏ
//     phiên cũ), và submit_battle thắng kiểm lại vé bằng winTickets trước khi chạy lệnh của chế độ: vé đã tiêu chỗ khác (càn quét,
//     phiên khác) sau lúc mở trận thì từ chối, phiên còn mở tới hạn (mua vé phó bản rồi nộp lại được). Thua thì không cần vé. Nên
//     số trận thắng được thưởng không bao giờ vượt số vé.
//   - Boss Bang (chế độ guild_boss): start_battle gọi guildBossStart (trừ lượt ngày, phiên giữ máu chung và ải gốc),
//     submit_battle gọi guildBossSettle (thưởng theo sát thương của sim) thay cho lệnh nộp của chế độ; xem reducers/guild.ts.
//   - battleGuard: ctx.strictBattle thì DIRECT_BATTLE_COMMANDS bị từ chối. Không strict (client offline) mọi lệnh cũ chạy như trước.
//   - Mượn tướng: chiến dịch có spec.borrow thì sau fightError gọi resolveBorrow (reducers/friends.ts:
//     kiểm tính năng, lượt trong ngày, ải đang kẹt, ô, trùng tướng; lấy chỉ số từ ext.friends.borrow hay bạn giả offline; trừ lượt) rồi
//     ghi phiên borrowed. meta thêm borrowOwner, borrowHero, borrowOwnerName để hook server báo Tim cho chủ tướng (bạn giả thì borrowMock).
//   - Mê Cung (chế độ maze): start_battle kiểm mazeFightError (ô đang đứng là ô trận chưa thắng của lượt tuần này), spec.borrow
//     qua mazeBorrow (cùng lượt mỗi ngày với chiến dịch); submit_battle gọi mazeSettle thay cho lệnh nộp của chế độ (reducers/maze.ts).
//   - Bang chiến (chế độ guild_war): start_battle gọi guildWarStart (tính năng, ext.guildWar trùng war và cell, còn lượt;
//     phiên chụp đội phòng thủ và sao cũ của ô), submit_battle gọi guildWarSettle (meta stars, gained, time, alive); xem
//     reducers/guildwar.ts. Lượt và sao của bang do server giữ, state không đếm.
import { eliteStage, factionTowerFloor, factionTowerOpen, isoWeekday, MAIN_TOWER, onlineBattle, towerFloor } from '@nxt/data';
import { checkLineup } from '@nxt/sim';
import type { BattleLog } from '@nxt/sim';
import { battleInputFor, battleStats, verifyBattle } from '../battle';
import type { ApplyResult, Command, CommandResult } from '../commands';
import type { Ctx } from '../ctx';
import { battleTeamSize, eventsOf } from '../events';
import type { GameEvent } from '../events';
import { factionLineupKey } from '../lineups';
import { multiWinner } from '../multiTeams';
import type { BattleSession, BattleSpec, BattleState, FeatureBattleSpec, MultiRun, PlayerState } from '../state';
import { featureBattle, mealEat, mealError } from '../features';
import { isUnlocked, unlockLabel } from '../unlocks';
import { SIM_OUTDATED_TEXT } from '../net';
import { simOutdated } from '../net-sim';
import { arenaFight, arenaSubmit } from './arena';
import { bossStart, bossSubmit } from './boss';
import { winStage } from './campaign';
import { stageReleaseError } from '../release';
import { dayKey } from './daily';
import { findTier, dungeonWin, tierLock } from './dungeons';
import { eliteLock, eliteWin } from './elite';
import { endlessFightError, endlessWin } from './endless';
import { gateMaxTime, gateStart, gateSubmit } from './gate';
import { cleanBorrowPick, resolveBorrow } from './friends';
import { guildBossSettle, guildBossStart } from './guild';
import { guildWarAlive, guildWarSettle, guildWarSettleMulti, guildWarStart } from './guildwar';
import { cutMulti, forfeitMulti, newMulti } from './multi';
import { mazeBorrow, mazeFightError, mazeSettle } from './maze';
import { battleEnd } from './quests';
import { refillTickets } from './tickets';
import { floorOf, lineupUnits, towerExists, towerWin } from './tower';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

/**
 * Lệnh trận gửi thẳng mà server (ctx.strictBattle) chặn: lệnh nộp kết quả (chỉ submit_battle trao thưởng trận) và lệnh mở lượt
 * gate_start, boss_start, arena_fight (start_battle gọi reducer của chúng bên trong; gửi thẳng thì trừ vé mà không có phiên để nộp).
 */
export const DIRECT_BATTLE_COMMANDS: ReadonlySet<Command['kind']> = new Set<Command['kind']>([
  'win_stage', 'dungeon_win', 'tower_win', 'elite_win', 'gate_submit', 'boss_submit', 'arena_submit', 'endless_win', 'battle_end',
  'gate_start', 'boss_start', 'arena_fight'
]);

/** Lỗi khi lệnh bị chặn trong chế độ server, null là cho qua. apply gọi trước khi route. */
export function battleGuard(cmd: Command, ctx: Ctx): string | null {
  if (!ctx.strictBattle || !DIRECT_BATTLE_COMMANDS.has(cmd.kind)) return null;
  return `Lệnh ${cmd.kind} không nhận khi server xác thực trận: mở trận bằng start_battle và nộp kết quả bằng submit_battle`;
}

const withBattle = (state: PlayerState, battle: BattleState): PlayerState => ({ ...state, battle });

/** Seed trận mới bằng ctx.rng (cùng cách gate_start, boss_start, arena_fight lấy seed). */
const newSeed = (ctx: Ctx) => Math.floor(ctx.rng.next() * 0x7fffffff);

/**
 * Tinh Anh, phó bản: số vé đang có (tính cả vé phát trong ngày như lệnh thắng, refillTickets); null là chế độ không dùng vé lúc
 * thắng. start_battle (ticketError) và submit_battle (khi thắng) cùng gọi.
 */
function winTickets(state: PlayerState, spec: BattleSpec, ctx: Ctx): number | null {
  let ticket: string;
  if (spec.mode === 'elite') ticket = ctx.content.elite.ticket;
  else if (spec.mode === 'dungeon') {
    const found = findTier(state, spec.dungeon, spec.tier, ctx);
    if (!found.ok) return null;
    ticket = found.def.ticket;
  } else return null;
  return refillTickets(state, ctx).items[ticket] ?? 0;
}

function ticketError(state: PlayerState, spec: BattleSpec, ctx: Ctx): string {
  const have = winTickets(state, spec, ctx);
  return have !== null && have < 1 ? `Không đủ vé (cần 1, có ${have})` : '';
}

/** Lỗi khi chưa đánh được spec ở chế độ chỉ kiểm (chiến dịch, Tinh Anh, phó bản, tháp); rỗng là đánh được. spec đã đúng dạng. */
function fightError(state: PlayerState, spec: BattleSpec, ctx: Ctx): string {
  const content = ctx.content;
  switch (spec.mode) {
    case 'campaign': {
      const cleared = state.campaign.cleared;
      if (spec.stage > cleared + 1) return `Chưa mở ải ${spec.stage}, mới qua ải ${cleared}`;
      // Ải mới của chương chưa tới ngày mở.
      if (spec.stage > cleared) {
        const lock = stageReleaseError(content, spec.stage, ctx.now);
        if (lock) return lock;
      }
      if (state.lineups.campaign.length === 0) return 'Đội chiến dịch trống';
      return '';
    }
    case 'elite': {
      const d = content.elite;
      const full = eliteStage(spec.elite, d);
      if (!full) return `Không có ải Tinh Anh ${spec.elite}`;
      if (!isUnlocked(d.feature, state, content)) return `Tinh Anh ${unlockLabel(d.feature, content).toLowerCase()}`;
      const lock = eliteLock(state, full.id, content);
      if (lock) return `Ải Tinh Anh ${full.id} chưa mở: ${lock}`;
      if (state.lineups.campaign.length === 0) return 'Đội chiến dịch trống';
      return ticketError(state, spec, ctx);
    }
    case 'dungeon': {
      const found = findTier(state, spec.dungeon, spec.tier, ctx);
      if (!found.ok) return found.error;
      const lock = tierLock(state, found.def, found.tier, content);
      if (lock) return `Bậc ${found.tier} chưa mở: ${lock}`;
      if (state.lineups.campaign.length === 0) return 'Đội chiến dịch trống';
      return ticketError(state, spec, ctx);
    }
    case 'tower': {
      if (!towerExists(spec.tower, content)) return `Không có tháp ${spec.tower}`;
      const main = spec.tower === MAIN_TOWER;
      const feature = main ? content.tower.feature : content.factionTowers.feature;
      if (!isUnlocked(feature, state, content)) return `Tháp ${unlockLabel(feature, content).toLowerCase()}`;
      if (!main && !factionTowerOpen(spec.tower, isoWeekday(dayKey(ctx.now, content.economy.daily)), content.factionTowers)) {
        return 'Tháp này hôm nay đóng';
      }
      const done = floorOf(state, spec.tower);
      if (spec.floor !== done + 1) return `Phải đánh tầng ${done + 1}, nhận ${spec.floor}`;
      const def = main ? towerFloor(spec.floor, content.tower) : factionTowerFloor(spec.tower, spec.floor, content.factionTowers);
      if (!def) return 'Tháp này đã leo hết';
      const units = lineupUnits(state, main ? 'tower' : factionLineupKey(spec.tower));
      if (units.length === 0) return 'Chưa xếp tướng nào cho tháp này';
      return checkLineup(units, def.rules, content.sim).join(' ');
    }
    case 'endless': return endlessFightError(state, spec.season, spec.floor, ctx.now, content);
    case 'maze': return mazeFightError(state, spec.node, ctx.now, content);
    default:
      return '';
  }
}

/** spec đúng dạng (chỉ giữ trường của chế độ), null là sai dạng. */
function cleanSpec(spec: unknown): BattleSpec | null {
  if (!spec || typeof spec !== 'object') return null;
  const s = spec as Record<string, unknown>;
  const str = (k: string) => typeof s[k] === 'string';
  switch (s['mode']) {
    case 'campaign': {
      if (!isInt(s['stage'])) return null;
      if (s['borrow'] === undefined || s['borrow'] === null) return { mode: 'campaign', stage: s['stage'] };
      const borrow = cleanBorrowPick(s['borrow']);
      return borrow ? { mode: 'campaign', stage: s['stage'], borrow } : null;
    }
    case 'elite': return str('elite') ? { mode: 'elite', elite: s['elite'] as string } : null;
    case 'dungeon': return str('dungeon') && isInt(s['tier']) ? { mode: 'dungeon', dungeon: s['dungeon'] as string, tier: s['tier'] } : null;
    case 'tower': return str('tower') && isInt(s['floor']) ? { mode: 'tower', tower: s['tower'] as string, floor: s['floor'] } : null;
    case 'endless': return isInt(s['season']) && isInt(s['floor']) ? { mode: 'endless', season: s['season'], floor: s['floor'] } : null;
    case 'gate': return str('difficulty') ? { mode: 'gate', difficulty: s['difficulty'] as string } : null;
    case 'boss': return str('boss') ? { mode: 'boss', boss: s['boss'] as string } : null;
    case 'arena': return isInt(s['slot']) ? { mode: 'arena', slot: s['slot'] } : null;
    case 'guild_boss': return str('boss') ? { mode: 'guild_boss', boss: s['boss'] as string } : null;
    // Mê Cung nhận borrow như chiến dịch.
    case 'maze': {
      if (!str('node')) return null;
      if (s['borrow'] === undefined || s['borrow'] === null) return { mode: 'maze', node: s['node'] as string };
      const borrow = cleanBorrowPick(s['borrow']);
      return borrow ? { mode: 'maze', node: s['node'] as string, borrow } : null;
    }
    // Kiểm ô, lượt, đội phòng thủ theo ext.guildWar ở guildWarStart (reducers/guildwar.ts).
    case 'guild_war': return str('war') && str('cell') ? { mode: 'guild_war', war: s['war'] as string, cell: s['cell'] as string } : null;
    // Trở đi: args do FeatureBattle.start của tính năng tự kiểm.
    case 'duel': case 'ugc': case 'market':
      return str('key') ? { mode: s['mode'], key: s['key'] as string, ...(s['args'] && typeof s['args'] === 'object' ? { args: s['args'] } : {}) } : null;
    default: return null;
  }
}

export function startBattle(state: PlayerState, cmd: Cmd<'start_battle'>, ctx: Ctx): ApplyResult {
  const spec = cmd.spec;
  if (cmd.meal) {
    const err = mealError(state, String(spec?.mode), ctx);
    if (err) return fail(err);
  }
  if ((spec?.mode === 'arena' || spec?.mode === 'guild_war') && spec.multi && isInt(spec.round) && spec.round > 0) return nextRound(state, spec, cmd, ctx);
  const cut = cutMulti(state, spec?.mode, ctx);
  const r = openBattle(cut.state, cmd, ctx);
  return r.ok && cut.forfeit ? ok(r.state, { ...r.result, forfeit: cut.forfeit }) : r;
}

/** Mở trận kế của lượt ba đội đang nghỉ giữa hai trận. */
function nextRound(state: PlayerState, spec: MultiRun['spec'], cmd: Cmd<'start_battle'>, ctx: Ctx): ApplyResult {
  if (simOutdated(cmd)) return fail(SIM_OUTDATED_TEXT);
  const run = state.battle.multi;
  const same = run && (run.spec.mode === 'arena' ? spec.mode === 'arena' && spec.slot === run.spec.slot
    : spec.mode === 'guild_war' && spec.war === run.spec.war && spec.cell === run.spec.cell);
  if (!run || !same || spec.round !== run.results.length) return fail('Lượt ba trận này không còn mở');
  if (run.open) return fail('Trận này đã mở rồi, bỏ dở thì cả lượt tính thua');
  if (ctx.now > run.until) return multiLost(state, run.id, 'Để quá lâu chưa vào trận kế, cả lượt tính thua', ctx);
  const seq = state.battle.seq + 1;
  const session: BattleSession = {
    id: `b${seq}`, spec: { ...run.spec, multi: true, round: run.results.length }, seed: newSeed(ctx), at: ctx.now, expiresAt: ctx.now + onlineBattle.sessionMs
  };
  return ok(withBattle(state, { ...state.battle, session, seq, multi: { ...run, open: session.id, until: session.expiresAt } }), {
    reward: [], cost: [], rounds: run.results, meta: { multi: true, round: run.results.length, battleId: session.id, seed: session.seed, expiresAt: session.expiresAt }
  });
}

/** Lượt ba đội tính thua ngay (quá hạn hay kết quả lệch). Vẫn ok để state mới được lưu, client coi meta.rejected là lỗi. */
function multiLost(state: PlayerState, battleId: string, reason: string, ctx: Ctx): ApplyResult {
  const { state: next, forfeit } = forfeitMulti(state, ctx.now, ctx.content);
  return ok(next, { reward: [], cost: [], meta: { rejected: true, reason, battleId }, ...(forfeit ? { forfeit } : {}) });
}

function openBattle(state: PlayerState, cmd: Cmd<'start_battle'>, ctx: Ctx): ApplyResult {
  // Luật trận client khác server: từ chối trước mọi thứ (chưa trừ vé), server chạy lại sẽ lệch (net.ts simOutdated).
  if (simOutdated(cmd)) return fail(SIM_OUTDATED_TEXT);
  let spec = cleanSpec(cmd.spec);
  if (!spec) return fail(`Trận không hợp lệ: ${JSON.stringify(cmd.spec ?? null)}`);
  if (spec.mode === 'campaign' && (spec.stage < 1 || spec.stage > ctx.content.maxStage)) {
    return fail(`Ải ${spec.stage} không hợp lệ (1 đến ${ctx.content.maxStage})`);
  }
  // Gate, boss, arena: lệnh mở lượt của chế độ chạy trước (trừ vé, seed của lượt), phiên lấy seed đó.
  let base: PlayerState = state;
  let result: CommandResult = { reward: [], cost: [] };
  let seed: number;
  let events: GameEvent[] = [];
  let borrowed: BattleSession['borrowed'];
  let snap: string | undefined;
  const own = featureBattle(spec.mode);
  if (own) {
    const fs = spec as FeatureBattleSpec;
    const r = own.start(state, fs, ctx);
    if (!r.ok) return fail(r.error);
    base = r.state;
    snap = r.snap;
    if (r.result) result = r.result;
    spec = { mode: fs.mode, key: fs.key };
    seed = r.seed ?? newSeed(ctx);
  } else if (spec.mode === 'gate' || spec.mode === 'boss' || spec.mode === 'arena') {
    let inner: Command;
    let r: ApplyResult;
    if (spec.mode === 'gate') r = gateStart(state, inner = { kind: 'gate_start', difficulty: spec.difficulty }, ctx);
    else if (spec.mode === 'boss') r = bossStart(state, inner = { kind: 'boss_start' }, ctx);
    else r = arenaFight(state, inner = { kind: 'arena_fight', slot: spec.slot }, ctx);
    if (!r.ok) return r;
    const run = spec.mode === 'gate' ? r.state.gate.run : spec.mode === 'boss' ? r.state.boss.run : r.state.arena.run;
    if (!run) return fail('Không mở được lượt');
    // Boss của ngày do boss_start chọn; spec phải trùng để client không dựng nhầm trận (đổi ngày giữa lúc xem và lúc bấm).
    if (spec.mode === 'boss' && r.state.boss.run!.boss !== spec.boss) return fail(`Boss hôm nay là ${r.state.boss.run!.boss}, không phải ${spec.boss}`);
    base = r.state;
    result = r.result;
    seed = run.seed;
    events = [...(r.result.events ?? []), ...eventsOf(inner, state, r.state, r.result, ctx.content)];
  } else if (spec.mode === 'guild_boss') {
    // Boss Bang (reducers/guild.ts): trừ lượt trong ngày, phiên giữ máu chung và ải gốc lúc vào trận.
    const r = guildBossStart(state, spec, ctx);
    if (!r.ok) return fail(r.error);
    base = r.state;
    result = r.result;
    spec = r.spec;
    seed = newSeed(ctx);
  } else if (spec.mode === 'guild_war') {
    // Bang chiến (reducers/guildwar.ts): ô và lượt do server cấp ở ext.guildWar; phiên chụp đội phòng thủ và sao cũ.
    const r = guildWarStart(state, spec, ctx);
    if (!r.ok) return fail(r.error);
    result = r.result;
    spec = r.spec;
    seed = newSeed(ctx);
  } else {
    const err = fightError(state, spec, ctx);
    if (err) return fail(err);
    if ((spec.mode === 'campaign' || spec.mode === 'maze') && spec.borrow) {
      // Mê Cung mượn tướng như chiến dịch (mazeBorrow: luật ô, trùng tướng theo đội của lượt).
      const b = spec.mode === 'campaign' ? resolveBorrow(state, spec.stage, spec.borrow, ctx) : mazeBorrow(state, spec.borrow, ctx);
      if (!b.ok) return fail(b.error);
      base = b.state;
      borrowed = b.borrowed;
      result = {
        ...result, meta: {
          ...result.meta,
          borrowOwner: b.borrowed.ownerId, borrowHero: b.borrowed.heroId, borrowOwnerName: b.borrowed.ownerName,
          ...(ctx.ext?.friends ? {} : { borrowMock: true })
        }
      };
    }
    seed = newSeed(ctx);
  }
  let multi: MultiRun | null = null;
  if (spec.mode === 'arena' || spec.mode === 'guild_war') {
    multi = newMulti(base, spec, ctx.now, ctx.content);
    // Client cũ dựng trận một đội nên chắc chắn lệch: bảo cập nhật trước khi trừ vé.
    if (multi && !(cmd.spec as MultiRun['spec']).multi) {
      if (ctx.strictBattle) return fail(SIM_OUTDATED_TEXT);
      multi = null;
    }
    if (multi) spec = { ...spec, multi: true, round: 0 };
  }
  const seq = base.battle.seq + 1;
  const session: BattleSession = {
    id: `b${seq}`, spec, ...(borrowed ? { borrowed } : {}), ...(snap !== undefined ? { snap } : {}), ...(cmd.meal ? { meal: true as const } : {}), seed, at: ctx.now, expiresAt: ctx.now + onlineBattle.sessionMs
  };
  if (multi) multi = { ...multi, id: session.id, open: session.id, until: session.expiresAt };
  const next = withBattle(base, { ...base.battle, session, seq, ...(multi ? { multi } : {}) });
  return ok(next, {
    ...result, ...(multi ? { rounds: [] } : {}), meta: { ...result.meta, ...(multi ? { multi: true, round: 0 } : {}), battleId: session.id, seed, expiresAt: session.expiresAt },
    ...(events.length ? { events } : {})
  });
}

/**
 * Lệnh của chế độ dựng bằng số của sim; null là chế độ không gửi gì (thua ở chiến dịch, Tinh Anh, phó bản, tháp). Giây trận
 * kẹp về hạn giờ của chế độ (sim dừng ở bước đầu tiên vượt hạn nên duration có thể dư một chút).
 */
function modeCommand(state: PlayerState, spec: BattleSpec, log: BattleLog, ctx: Ctx): Command | null {
  const win = log.winner === 0;
  const sc = log.score ?? {};
  switch (spec.mode) {
    case 'campaign': return win ? { kind: 'win_stage', stage: spec.stage } : null;
    case 'elite': {
      const maxTime = eliteStage(spec.elite, ctx.content.elite)?.maxTime ?? log.duration;
      return win ? { kind: 'elite_win', elite: spec.elite, time: Math.min(log.duration, maxTime), fallen: battleStats(log).lost } : null;
    }
    case 'dungeon': return win ? { kind: 'dungeon_win', dungeon: spec.dungeon, tier: spec.tier } : null;
    case 'tower': return win ? { kind: 'tower_win', tower: spec.tower, floor: spec.floor } : null;
    case 'endless': return win ? { kind: 'endless_win', season: spec.season, floor: spec.floor } : null;
    case 'gate': {
      const waves = sc.wavesCleared ?? 0;
      const gateHp = Math.round(sc.gateHp ?? 0);
      // Thắng theo score của sim: dọn đủ sóng và Cổng còn máu (gateSubmit đòi đúng như vậy).
      const gateWin = win && waves === (sc.wavesTotal ?? ctx.content.gate.waves.count) && gateHp > 0;
      const time = Math.min(log.duration, gateMaxTime(ctx.content.gate));
      return { kind: 'gate_submit', difficulty: spec.difficulty, waves, gateHp, time, win: gateWin };
    }
    case 'boss': {
      const run = state.boss.run!;
      const damage = Math.min(run.hp, Math.max(0, Math.round(sc.bossDamage ?? 0)));
      return { kind: 'boss_submit', boss: run.boss, damage, time: Math.min(log.duration, ctx.content.boss.maxTime), killed: damage === run.hp };
    }
    case 'arena': return { kind: 'arena_submit', win };
    default: return null;
  }
}

function runMode(state: PlayerState, cmd: Command, ctx: Ctx): ApplyResult {
  switch (cmd.kind) {
    case 'win_stage': return winStage(state, cmd, ctx);
    case 'elite_win': return eliteWin(state, cmd, ctx);
    case 'dungeon_win': return dungeonWin(state, cmd, ctx);
    case 'tower_win': return towerWin(state, cmd, ctx);
    case 'endless_win': return endlessWin(state, cmd, ctx);
    case 'gate_submit': return gateSubmit(state, cmd, ctx);
    case 'boss_submit': return bossSubmit(state, cmd, ctx);
    case 'arena_submit': return arenaSubmit(state, cmd, ctx);
    default: return fail(`Lệnh ${cmd.kind} không phải lệnh nộp trận`);
  }
}

/** Hủy phiên vì lệch: không thưởng, rejects tăng. */
function rejected(state: PlayerState, battleId: string, reason: string, ctx: Ctx): ApplyResult {
  const b = state.battle;
  if (b.multi?.open === battleId) return multiLost(withBattle(state, { ...b, rejects: b.rejects + 1 }), battleId, reason, ctx);
  return ok(withBattle(state, { ...b, session: null, rejects: b.rejects + 1 }), {
    reward: [], cost: [], meta: { rejected: true, reason, battleId }
  });
}

/**
 * Trận của lượt ba đội đã khớp sim. Chưa bên nào thắng hai thì nghỉ chờ trận kế, không thưởng gì. Ngã ngũ thì thưởng, đổi hạng, ghi sao
 * và đếm nhiệm vụ một lần cho cả lượt; meta.win chỉ có lúc này.
 */
function submitRound(state: PlayerState, cur: MultiRun, log: BattleLog, ctx: Ctx): ApplyResult {
  const battleId = cur.open;
  const roundWin = log.winner === 0;
  const stats = battleStats(log);
  const run: MultiRun = {
    ...cur, results: [...cur.results, roundWin], lost: cur.lost + stats.lost, alive: cur.alive + guildWarAlive(log), damage: cur.damage + stats.damage,
    time: cur.time + Math.min(log.duration, ctx.content.arena.maxTime), open: '', until: ctx.now + ctx.content.arena.seats.multi.waitMs
  };
  const base = { battleId, multi: true, round: cur.results.length, roundWin, runId: run.id };
  const win = multiWinner(run.results);
  if (win === null) {
    return ok(withBattle(state, { ...state.battle, session: null, multi: run }), { reward: [], cost: [], rounds: run.results, meta: { ...base, decided: false, until: run.until } });
  }
  const { multi: _m, ...battle } = state.battle;
  const closed = withBattle(state, { ...battle, session: null });
  const events: GameEvent[] = [];
  let r: ApplyResult;
  if (run.spec.mode === 'arena') {
    const inner: Cmd<'arena_submit'> = { kind: 'arena_submit', win };
    r = arenaSubmit(closed, inner, ctx, run.results);
    if (r.ok) events.push(...(r.result.events ?? []), ...eventsOf(inner, closed, r.state, r.result, ctx.content));
  } else r = guildWarSettleMulti(closed, run, ctx);
  if (!r.ok) return r;
  const end: Cmd<'battle_end'> = { kind: 'battle_end', mode: run.spec.mode, win, lost: run.lost, damage: run.damage };
  const counted = battleEnd(r.state, end, ctx);
  if (!counted.ok) return counted;
  events.push(...eventsOf(end, r.state, counted.state, { ...counted.result, meta: { ...counted.result.meta, team: battleTeamSize(log) } }, ctx.content));
  return ok(counted.state, { ...r.result, rounds: run.results, meta: { ...r.result.meta, ...base, decided: true, win }, ...(events.length ? { events } : {}) });
}

export function submitBattle(state: PlayerState, cmd: Cmd<'submit_battle'>, ctx: Ctx): ApplyResult {
  const session = state.battle.session;
  if (!session) return fail('Không có trận đang mở');
  if (cmd.battleId !== session.id) return fail(`Trận ${String(cmd.battleId)} không phải trận đang mở (${session.id})`);
  const run = state.battle.multi?.open === session.id ? state.battle.multi : undefined;
  if (run && ctx.now > session.expiresAt) return multiLost(state, session.id, 'Trận đã hết hạn, cả lượt tính thua', ctx);
  if (ctx.now > session.expiresAt) return fail('Trận đã hết hạn, vào trận lại');
  let input;
  try {
    input = battleInputFor(state, session, ctx.content);
  } catch (e) {
    return rejected(state, session.id, e instanceof Error ? e.message : String(e), ctx);
  }
  const v = verifyBattle(input, cmd.inputs, cmd.summary, ctx.content);
  if (!v.ok) return rejected(state, session.id, v.reason, ctx);
  if (run) return submitRound(state, run, v.log, ctx);
  const log = v.log;
  const win = log.winner === 0;
  const stats = battleStats(log);
  const spec = session.spec;
  const closed = withBattle(state, { ...state.battle, session: null });
  const events: GameEvent[] = [];
  let next = closed;
  let result: CommandResult = { reward: [], cost: [] };
  // Phiên không giữ vé: thắng Tinh Anh, phó bản thì vé phải còn lúc nộp (xem đầu file). Phiên còn mở để nộp lại khi có vé.
  const have = win ? winTickets(state, spec, ctx) : null;
  if (have !== null && have < 1) return fail('Hết vé nên chưa nhận được thưởng trận thắng này. Có vé rồi nộp lại trước khi trận hết hạn');
  const inner = modeCommand(closed, spec, log, ctx);
  const own = featureBattle(spec.mode);
  if (own) {
    const r = own.settle(closed, session, log, ctx);
    if (!r.ok) return r;
    next = r.state;
    result = r.result;
    events.push(...(r.result.events ?? []));
  } else if (spec.mode === 'guild_boss') {
    // Boss Bang không có lệnh nộp riêng: thưởng lượt thẳng từ số của sim (reducers/guild.ts guildBossSettle).
    const r = guildBossSettle(closed, spec, log, ctx);
    if (!r.ok) return r;
    next = r.state;
    result = r.result;
  } else if (spec.mode === 'guild_war') {
    // Bang chiến (reducers/guildwar.ts guildWarSettle): sao theo số tướng còn sống, thưởng phần sao tăng thêm.
    const r = guildWarSettle(closed, spec, log, ctx);
    if (!r.ok) return r;
    next = r.state;
    result = r.result;
  } else if (spec.mode === 'maze') {
    // Mê Cung (reducers/maze.ts mazeSettle): máu và nộ cuối của từng người từ log sim, thưởng ô, sang tầng.
    const r = mazeSettle(closed, session, log, ctx);
    if (!r.ok) return r;
    next = r.state;
    result = r.result;
  } else if (inner) {
    const r = runMode(closed, inner, ctx);
    if (!r.ok) return r;
    events.push(...(r.result.events ?? []), ...eventsOf(inner, closed, r.state, r.result, ctx.content));
    next = r.state;
    result = r.result;
  }
  const end: Cmd<'battle_end'> = {
    kind: 'battle_end', mode: spec.mode, win, lost: stats.lost, damage: stats.damage, ...(spec.mode === 'campaign' ? { stage: spec.stage } : {})
  };
  const counted = battleEnd(next, end, ctx);
  if (!counted.ok) return counted;
  // Tag team (số tướng phe ta ra sân) của battle_end lấy từ log qua meta team.
  const endResult = { ...counted.result, meta: { ...counted.result.meta, team: battleTeamSize(log) } };
  events.push(...eventsOf(end, next, counted.state, endResult, ctx.content));
  // thời gian thắng (giây, từ sim đã xác thực) cho tiêu chí phụ của bảng Vượt Ải và bảng mùa Ải Vô Tận.
  const time: Record<string, number> = (spec.mode === 'campaign' || spec.mode === 'endless') && win ? { time: Math.round(log.duration * 10) / 10 } : {};
  const ate = win && !!session.meal;
  return ok(ate ? mealEat(counted.state, ctx) : counted.state, {
    ...result, meta: { ...result.meta, battleId: session.id, win, ...time, ...(ate ? { meal: true } : {}) },
    ...(events.length ? { events } : {})
  });
}
