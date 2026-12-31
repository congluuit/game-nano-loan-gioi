// Giữ Cổng Thiên Thư; quy ước dữ liệu ở gate.ts của @nxt/data.
//   - gateView: trạng thái cho màn Giữ Cổng (mở khóa, vé, từng độ khó: mở, kỷ lục, đánh được, trận xem trước; lượt đang mở;
//     đội sẽ vào trận). Số vé đã gồm phần phát mỗi ngày còn thiếu (refillAt của tickets.ts).
//   - Gate_start: mở lượt, trừ vé, chốt ải gốc, tuần và seed.
//   - gate_submit: nộp kết quả lượt đang mở (thắng hay thua), tính điểm, kỷ lục, thưởng theo bậc, đóng lượt. Kiểm hợp lệ:
//     độ khó có thật, có lượt mở cùng độ khó; waves nguyên 0 đến số sóng; gateHp hữu hạn 0 đến máu Cổng của lượt (gateHpOf theo
//     độ khó và ải gốc của lượt); time hữu
//     hạn 0 đến hạn giờ trận (gateMaxTime); dọn được waves sóng thì time phải tới giây sóng thứ waves (sóng chưa tới thì chưa
//     dọn được); win là boolean, thắng thì phải dọn đủ sóng và Cổng còn máu (thua thì không ràng buộc ngược: tướng ta và quái
//     cuối cùng gục một lúc vẫn là thua). Không kiểm mở khóa lại: lượt đã kiểm lúc gate_start.
//     Thưởng là bậc gateRewardOf của điểm, Bản Vẽ nâng theo ải gốc của lượt (gateTierReward).
//     record là điểm lần này vượt kỷ lục cũ (chưa có kỷ lục tính là 0). Khóa bestScore, bestWaves luôn có sau lượt nộp đầu.
//   - dev_set_gate: đặt kỷ lục, sóng xa nhất (0 là xóa khóa), đóng lượt.
import { gateBattle, gateDifficulty, gateHpOf, gateRewardOf, gateScore, gateTierReward, gateWaveAt, gateWeek, mergeReward, stageDef } from '@nxt/data';
import type { GateBattleDef, GateData, GateDifficultyDef, ItemId } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { lineupOf } from '../lineups';
import type { GateRun, GateState, PlayerState, Slot } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { sweepLock } from './entitlements';
import { grant, spend } from './items';
import { refillAt, refillTickets } from './tickets';
import { countError, fail, isInt, ok } from './util';

export interface GateDifficultyView {
  id: string;
  def: GateDifficultyDef;
  /** Tính năng mở và đã qua unlockStage. */
  open: boolean;
  /** Lý do khóa cho UI ("Mở ở ải 5-30"); rỗng khi mở. */
  lock: string;
  /** Kỷ lục điểm (0 là chưa đánh). */
  best: number;
  /** Sóng xa nhất đã dọn. */
  bestWaves: number;
  /** Mở, còn vé và có đội. */
  canFight: boolean;
  /** Trận nếu bấm Đánh lúc này (ải gốc là ải đã qua, tuần hiện tại), để xem trước quái, boss, máu Cổng; null khi khóa. */
  battle: GateBattleDef | null;
}

export interface GateView {
  /** Tính năng gate đã mở (unlocks.json). */
  unlocked: boolean;
  /** Chữ khóa tính năng ("Mở ở ải 2-30"); rỗng khi mở. */
  lock: string;
  ticket: ItemId;
  /** Số vé đang có (đã phát phần còn thiếu). */
  tickets: number;
  /** Trần tích vé (items.json cap). */
  cap: number;
  /** Ngày game và tuần game (gateWeek) hiện tại. */
  day: string;
  week: number;
  difficulties: GateDifficultyView[];
  /** Lượt đang mở (đã gate_start, chưa nộp); null là không có. */
  run: GateRun | null;
  /** Đội sẽ vào trận: đội 'gate' nếu có người, không thì đội chiến dịch. */
  lineup: Slot[];
  lineupKey: 'gate' | 'campaign';
}

/** Đội vào trận Giữ Cổng: khóa 'gate' (lineups.defenseGate) nếu có người, không thì đội chiến dịch. */
export function gateLineup(state: PlayerState): { key: 'gate' | 'campaign'; slots: Slot[] } {
  const own = lineupOf(state, 'gate');
  return own.length > 0 ? { key: 'gate', slots: own } : { key: 'campaign', slots: lineupOf(state, 'campaign') };
}

/** Lý do độ khó id khóa (rỗng khi mở): tính năng, chưa qua unlockStage. */
export function gateLock(state: PlayerState, id: string, content: GameContent): string {
  const def = gateDifficulty(id, content.gate);
  if (!def) return `Không có độ khó ${id}`;
  if (!isUnlocked(content.gate.feature, state, content)) return unlockLabel(content.gate.feature, content);
  if (state.campaign.cleared < def.unlockStage) return `Mở ở ải ${stageDef(def.unlockStage).label}`;
  return '';
}

/** Trạng thái Giữ Cổng lúc now. Hàm thuần. */
export function gateView(state: PlayerState, opts: { now: number; content: GameContent }): GateView {
  const { content } = opts;
  const d = content.gate;
  const s = refillAt(state, opts.now, content);
  const unlocked = isUnlocked(d.feature, s, content);
  const tickets = s.items[d.ticket] ?? 0;
  const day = dayKey(opts.now, content.economy.daily);
  const week = gateWeek(day, d);
  const team = gateLineup(s);
  const stage = Math.max(1, s.campaign.cleared);
  return {
    unlocked, lock: unlocked ? '' : unlockLabel(d.feature, content), ticket: d.ticket, tickets,
    cap: content.items[d.ticket]?.cap ?? 0, day, week,
    difficulties: d.difficulties.map((def): GateDifficultyView => {
      const lock = gateLock(s, def.id, content);
      const open = lock === '';
      return {
        id: def.id, def, open, lock, best: s.gate.bestScore[def.id] ?? 0, bestWaves: s.gate.bestWaves[def.id] ?? 0,
        canFight: open && tickets > 0 && team.slots.length > 0, battle: open ? gateBattle(def.id, stage, week, d) : null
      };
    }),
    run: s.gate.run, lineup: team.slots, lineupKey: team.key
  };
}

export function gateStart(state: PlayerState, cmd: Extract<Command, { kind: 'gate_start' }>, ctx: Ctx) {
  const d = ctx.content.gate;
  const lock = gateLock(state, cmd.difficulty, ctx.content);
  if (lock) return fail(lock);
  if (gateLineup(state).slots.length === 0) return fail('Đội giữ cổng trống');
  const base = refillTickets(state, ctx);
  const cost = [{ item: d.ticket, qty: 1 }];
  const paid = spend(base, cost, ctx);
  if (!paid) return fail(`Không đủ ${ctx.content.items[d.ticket]?.name ?? d.ticket}`);
  const week = gateWeek(dayKey(ctx.now, ctx.content.economy.daily), d);
  const stage = Math.max(1, state.campaign.cleared);
  const seed = Math.floor(ctx.rng.next() * 0x7fffffff);
  const run: GateRun = { difficulty: cmd.difficulty, stage, week, seed, at: ctx.now };
  return ok({ ...paid, gate: { ...paid.gate, run } }, { reward: [], cost, meta: { seed, stage, week } });
}

/** Hạn giờ trận Giữ Cổng (giây sóng cuối cộng tail), như gateBattle(...).maxTime. */
export function gateMaxTime(d: GateData): number {
  return gateWaveAt(d.waves.count, d) + d.waves.tail;
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Lý do kết quả nộp không hợp lệ (rỗng khi hợp lệ). Xem đầu file. */
function outcomeError(gateMax: number, cmd: Extract<Command, { kind: 'gate_submit' }>, d: GateData): string {
  const count = d.waves.count;
  const maxTime = gateMaxTime(d);
  if (!isInt(cmd.waves) || cmd.waves < 0 || cmd.waves > count) return `Số sóng đã dọn phải là số nguyên từ 0 đến ${count}, nhận ${String(cmd.waves)}`;
  if (!finite(cmd.gateHp) || cmd.gateHp < 0 || cmd.gateHp > gateMax) return `Máu Cổng phải từ 0 đến ${gateMax}, nhận ${String(cmd.gateHp)}`;
  if (!finite(cmd.time) || cmd.time < 0 || cmd.time > maxTime) return `Thời gian trận phải từ 0 đến ${maxTime} giây, nhận ${String(cmd.time)}`;
  if (cmd.waves > 0 && cmd.time < gateWaveAt(cmd.waves, d)) return `Sóng ${cmd.waves} tới ở giây ${gateWaveAt(cmd.waves, d)}, chưa dọn được lúc giây ${cmd.time}`;
  if (typeof cmd.win !== 'boolean') return `Kết quả thắng thua không hợp lệ: ${String(cmd.win)}`;
  if (cmd.win && (cmd.waves !== count || !(cmd.gateHp > 0))) return 'Thắng thì phải dọn đủ sóng và Cổng còn máu';
  return '';
}

const withGate = (state: PlayerState, gate: GateState): PlayerState => ({ ...state, gate });

export function gateSubmit(state: PlayerState, cmd: Extract<Command, { kind: 'gate_submit' }>, ctx: Ctx) {
  const d = ctx.content.gate;
  const diff = typeof cmd.difficulty === 'string' ? gateDifficulty(cmd.difficulty, d) : undefined;
  if (!diff) return fail(`Không có độ khó ${String(cmd.difficulty)}`);
  const run = state.gate.run;
  if (!run) return fail('Không có lượt Giữ Cổng đang mở');
  if (run.difficulty !== diff.id) return fail(`Lượt đang mở là độ khó ${run.difficulty}, không phải ${diff.id}`);
  const gateMax = gateHpOf(diff, run.stage, d);
  const bad = outcomeError(gateMax, cmd, d);
  if (bad) return fail(bad);
  const score = gateScore(diff, {
    waves: cmd.waves, gateHp: cmd.gateHp, gateMaxHp: gateMax, time: cmd.time, maxTime: gateMaxTime(d), win: cmd.win
  }, d);
  const tierDef = gateRewardOf(diff, score);
  const tier = diff.rewards.indexOf(tierDef);
  const reward = mergeReward(gateTierReward(tierDef, run.stage)).filter(r => r.qty > 0);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const g = granted.state.gate;
  const prev = g.bestScore[diff.id] ?? 0;
  const best = Math.max(prev, score);
  const next = withGate(granted.state, {
    ...g,
    bestScore: { ...g.bestScore, [diff.id]: best },
    bestWaves: { ...g.bestWaves, [diff.id]: Math.max(g.bestWaves[diff.id] ?? 0, cmd.waves) },
    runs: g.runs + 1,
    run: null
  });
  return ok(next, { reward, cost: [], meta: { score, best, record: score > prev, waves: cmd.waves, tier } });
}

export function devSetGate(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_gate' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_set_gate chỉ chạy ở bản dev');
  const d = ctx.content.gate;
  const diff = typeof cmd.difficulty === 'string' ? gateDifficulty(cmd.difficulty, d) : undefined;
  if (!diff) return fail(`Không có độ khó ${String(cmd.difficulty)}`);
  if (cmd.best !== undefined && (!isInt(cmd.best) || cmd.best < 0)) return fail(`Kỷ lục phải là số nguyên từ 0 trở lên, nhận ${String(cmd.best)}`);
  const count = d.waves.count;
  if (cmd.waves !== undefined && (!isInt(cmd.waves) || cmd.waves < 0 || cmd.waves > count)) {
    return fail(`Số sóng phải là số nguyên từ 0 đến ${count}, nhận ${String(cmd.waves)}`);
  }
  const g = state.gate;
  const bestScore = { ...g.bestScore };
  const bestWaves = { ...g.bestWaves };
  if (cmd.best !== undefined) { if (cmd.best === 0) delete bestScore[diff.id]; else bestScore[diff.id] = cmd.best; }
  if (cmd.waves !== undefined) { if (cmd.waves === 0) delete bestWaves[diff.id]; else bestWaves[diff.id] = cmd.waves; }
  const run = cmd.clearRun === true ? null : g.run;
  return ok(withGate(state, { ...g, bestScore, bestWaves, run }), {
    reward: [], cost: [], meta: { best: bestScore[diff.id] ?? 0, waves: bestWaves[diff.id] ?? 0, run: run !== null }
  });
}

/**
 * Càn quét Giữ Cổng theo kỷ lục, không xem trận. Mở theo VIP (sweepLock 'gate'), độ khó mở (gateLock),
 * đã có kỷ lục điểm ở độ khó này (bestScore lớn hơn 0, kỷ lục đã qua server chạy lại sim). Mỗi lượt trừ 1 vé và nhận bậc thưởng
 * gateRewardOf của kỷ lục, Bản Vẽ theo ải đã qua lúc này (như lượt mở bây giờ). Kỷ lục không đổi, runs tăng count, lượt đang mở
 * giữ nguyên. meta: count, score (kỷ lục dùng để tính), tier. Phát gate_fought cho mỗi lượt.
 */
export function gateSweep(state: PlayerState, cmd: Extract<Command, { kind: 'gate_sweep' }>, ctx: Ctx) {
  const d = ctx.content.gate;
  const diff = typeof cmd.difficulty === 'string' ? gateDifficulty(cmd.difficulty, d) : undefined;
  if (!diff) return fail(`Không có độ khó ${String(cmd.difficulty)}`);
  const lock = gateLock(state, diff.id, ctx.content);
  if (lock) return fail(lock);
  const vipLock = sweepLock(state, 'gate', ctx.content);
  if (vipLock) return fail(`Càn quét ${vipLock}`);
  const bad = countError(cmd.count, 'lượt càn quét');
  if (bad) return fail(bad);
  const best = state.gate.bestScore[diff.id] ?? 0;
  if (best <= 0) return fail('Chưa có kỷ lục ở độ khó này, đánh một trận trước rồi mới càn quét được');
  const base = refillTickets(state, ctx);
  const have = base.items[d.ticket] ?? 0;
  if (cmd.count > have) return fail(`Không đủ vé (cần ${cmd.count}, có ${have})`);
  const cost = [{ item: d.ticket, qty: cmd.count }];
  const paid = spend(base, cost, ctx);
  if (!paid) return fail(`Không đủ ${ctx.content.items[d.ticket]?.name ?? d.ticket}`);
  const tierDef = gateRewardOf(diff, best);
  const tier = diff.rewards.indexOf(tierDef);
  const stage = Math.max(1, state.campaign.cleared);
  const one = gateTierReward(tierDef, stage);
  const reward = mergeReward(one.map(r => ({ ...r, qty: r.qty * cmd.count }))).filter(r => r.qty > 0);
  const granted = grant(paid, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const g = granted.state.gate;
  const waves = state.gate.bestWaves[diff.id] ?? 0;
  const win = waves >= d.waves.count;
  return ok(withGate(granted.state, { ...g, runs: g.runs + cmd.count }), {
    reward, cost, meta: { count: cmd.count, score: best, tier, sweep: true },
    events: [{ type: 'gate_fought', n: cmd.count, tags: { difficulty: diff.id, score: best, waves, win } }]
  });
}
