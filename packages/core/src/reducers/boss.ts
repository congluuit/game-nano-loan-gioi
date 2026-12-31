// Săn Boss bản offline; quy ước dữ liệu ở bosses.ts của @nxt/data.
//   - bossPower: lực chiến dùng chốt máu boss: tổng powerOf của powerTop tướng mạnh nhất, mỗi tướng đứng một mình với bonus Lục
//     và trang bị (như lực chiến ở lưới Tướng). Không theo đội đang xếp, nên đổi sang đội yếu trước lượt đầu không làm boss yếu đi.
//   - bossToday: nhánh theo ngày nhìn từ ngày game hiện tại. Lệch ngày (hoặc chưa chốt máu) là ngày mới: boss của ngày, máu tối đa
//     bossMaxHpAt(bossPower, ải gốc) lúc này (máu pha theo lực chiến và ải chiến dịch đã qua; chốt thật ở boss_start đầu ngày),
//     chưa có sát thương.
//   - bossView: trạng thái cho màn Săn Boss (mở khóa, vé, boss hôm nay, lịch tuần, mốc, kỷ lục, lượt đang mở, đội, trận xem trước).
//   - Boss_start: mở lượt, trừ vé, chốt nhánh ngày nếu là lượt đầu, chốt ải gốc và seed.
//   - boss_submit: nộp kết quả lượt đang mở. Kiểm hợp lệ: boss có thật, có lượt mở cùng boss; damage nguyên 0 đến run.hp; time
//     hữu hạn 0 đến maxTime (dư TIME_SLACK giây vì sim dừng ở nhịp đầu tiên qua maxTime); killed là boolean và khớp hai chiều với
//     damage bằng run.hp. Không kiểm mở khóa, vé lại: đã kiểm lúc boss_start. Lượt "trong ngày" (run.day trùng boss.day và trùng
//     ngày game lúc nộp) cộng damage vào nhánh ngày, fights tăng, mốc mới đạt trao luôn và ghi claimed. Lượt ngày cũ (nộp sau
//     giờ đổi ngày, hoặc nhánh ngày đã bị xóa) chỉ trao thưởng lượt, nhánh ngày giữ nguyên. Thưởng lượt bossFightReward tính theo
//     máu tham chiếu (refHpOf: offline là máu tối đa) và ải gốc của lượt. Kỷ lục (best) chỉ ghi khi dương; record là vượt kỷ
//     lục cũ (chưa có tính là 0). runs, total (trọn đời) luôn tăng, run về null. meta stale là lượt ngày cũ (total, pct khi đó là
//     của nhánh ngày đang lưu, không đổi).
//   - dev_set_boss: resetDay xóa nhánh ngày trước, rồi boss, damage chốt nhánh hôm nay nếu chưa chốt (máu theo lực chiến lúc này)
//     và giữ maxHp đã chốt; damage kiểm theo maxHp đó; best đặt cho boss hôm nay sau khi đổi (0 là xóa); clearRun đóng lượt.
// Boss thế giới (giai đoạn 2): server cấp ctx.ext.worldBoss (máu chung lúc này của boss hôm nay, hook
// objects/hooks/worldboss.ts của apps/api). Chỉ dùng khi trùng ngày game và boss của nhánh hôm nay (worldOf), không thì chạy bản
// offline y nguyên. Khi dùng:
//   - Trận vào với máu chung: run.maxHp, run.hp là máu chung lúc boss_start (sim thấy pha 70%, 40% theo máu chung), nên kiểm
//     damage, killed của boss_submit theo run.hp như cũ (killed là lượt này hạ nốt phần máu chung lúc vào trận).
//   - Nhánh ngày của người chơi vẫn chốt máu riêng (maxHp = bossMaxHpAt như offline) làm "máu tham chiếu": thưởng lượt, phần trăm
//     lượt, cộng dồn và mốc tính trên máu riêng (refHp), nên kinh tế Săn Boss không đổi khi có server. Sát thương cộng dồn riêng
//     vẫn kẹp ở máu riêng (mốc 100% là "tự hạ được một con boss của mình"); tổng thật của ngày nằm ở DO WorldBoss.
//   - Boss chung đã ngã thì boss_start từ chối (như offline "gục rồi thì hôm đó không đánh nữa", vé còn giữ); lượt đã mở trước lúc
//     ngã vẫn nộp được và được thưởng đủ. bossToday.defeated theo máu chung, không theo cộng dồn riêng.
//   - Client không có ext: bossView nhận opts.world (WorldBossResponse tải từ /v1/worldboss) để hiện máu chung; thiếu thì như offline.
import {
  bossBattle, bossDef, bossFightReward, bossMaxHpAt, bossMilestoneHp, bossMilestoneReward, bossMilestonesReached, bossOfDay, bossPct,
  bossWeekday, mergeReward
} from '@nxt/data';
import type { BossBattleDef, BossData, BossDef, ItemId, Reward } from '@nxt/data';
import { powerOf, unitStats } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent, ServerExt } from '../ctx';
import { heroInput, playerCodexBonus } from '../heroInput';
import { lineupOf } from '../lineups';
import type { BossRun, BossState, PlayerState, Slot } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import type { GameEvent } from '../events';
import { sweepLock } from './entitlements';
import { boostReward, eventDropMult } from './events';
import { grant, spend } from './items';
import { refillAt, refillTickets } from './tickets';
import { countError, fail, isInt, ok } from './util';

/** Lực chiến chốt máu boss (xem đầu file). */
export function bossPower(state: PlayerState, content: GameContent): number {
  const codex = playerCodexBonus(state, content);
  const powers: number[] = [];
  for (const heroId of Object.keys(state.heroes)) {
    if (!content.sim.heroes[heroId]) continue;
    const u = heroInput(state, heroId, 0, content, codex);
    powers.push(powerOf(unitStats(u, [u], content.sim)));
  }
  powers.sort((a, b) => b - a);
  return powers.slice(0, content.boss.powerTop).reduce((s, p) => s + p, 0);
}

/** Đội vào trận Săn Boss: khóa 'boss' nếu có người, không thì đội chiến dịch. */
export function bossLineup(state: PlayerState): { key: 'boss' | 'campaign'; slots: Slot[] } {
  const own = lineupOf(state, 'boss');
  return own.length > 0 ? { key: 'boss', slots: own } : { key: 'campaign', slots: lineupOf(state, 'campaign') };
}

/** Lý do Săn Boss khóa (rỗng khi mở). */
export function bossLock(state: PlayerState, content: GameContent): string {
  const f = content.boss.feature;
  return isUnlocked(f, state, content) ? '' : unlockLabel(f, content);
}

/** Nhánh theo ngày nhìn từ ngày game hiện tại (xem đầu file). */
export interface BossToday {
  day: string;
  /** 0 là thứ Hai. */
  weekday: number;
  boss: string;
  maxHp: number;
  /** Máu tối đa đã chốt (đã có lượt hôm nay); false là đang tính theo lực chiến lúc này. */
  locked: boolean;
  damage: number;
  /** Máu còn lại (maxHp - damage). */
  hp: number;
  /** Phần trăm cộng dồn (bossPct). */
  pct: number;
  fights: number;
  claimed: number[];
  /** Boss đã gục hôm nay (boss thế giới: máu chung đã về 0). */
  defeated: boolean;
  /** Máu chung của boss thế giới; null là bản offline. maxHp, damage, hp, pct ở trên vẫn là phần riêng. */
  world: BossWorldToday | null;
}

/** Máu chung lúc này của boss thế giới, dạng ServerExt.worldBoss (WorldBossResponse của client có đủ các trường này). */
export type WorldBossLive = NonNullable<ServerExt['worldBoss']>;

export interface BossWorldToday {
  maxHp: number;
  hp: number;
  /** Phần trăm máu chung đã mất (bossPct). */
  pct: number;
  killed: boolean;
}

/** Máu chung dùng được cho ngày day, boss boss: trùng ngày, trùng boss, máu hợp lệ. Không thì null (chạy bản offline). */
function worldOf(world: WorldBossLive | null | undefined, day: string, boss: string): WorldBossLive | null {
  if (!world || world.day !== day || world.boss !== boss) return null;
  if (!isInt(world.maxHp) || world.maxHp <= 0 || !isInt(world.hp) || world.hp < 0 || world.hp > world.maxHp) return null;
  return world;
}

export function bossToday(state: PlayerState, now: number, content: GameContent, world?: WorldBossLive | null): BossToday {
  const day = dayKey(now, content.economy.daily);
  const b = state.boss;
  const same = b.day === day && b.maxHp > 0 && !!bossDef(b.boss, content.boss);
  const boss = same ? b.boss : bossOfDay(day, content.boss);
  const maxHp = same ? b.maxHp : bossMaxHpAt(bossPower(state, content), Math.max(1, state.campaign.cleared), content.boss);
  const damage = same ? Math.min(maxHp, b.damage) : 0;
  const w = worldOf(world, day, boss);
  return {
    day, weekday: bossWeekday(day, content.boss), boss, maxHp, locked: same, damage, hp: maxHp - damage,
    pct: bossPct(damage, maxHp), fights: same ? b.fights : 0, claimed: same ? b.claimed : [],
    defeated: w ? w.killed || w.hp <= 0 : damage >= maxHp,
    world: w ? { maxHp: w.maxHp, hp: w.hp, pct: bossPct(w.maxHp - w.hp, w.maxHp), killed: w.killed || w.hp <= 0 } : null
  };
}

export interface BossMilestoneView {
  index: number;
  pct: number;
  /** Sát thương cộng dồn cần (bossMilestoneHp). */
  hp: number;
  /** Thưởng ở ải gốc hiện tại. */
  reward: Reward;
  reached: boolean;
  claimed: boolean;
}

export interface BossView {
  unlocked: boolean;
  lock: string;
  ticket: ItemId;
  tickets: number;
  cap: number;
  today: BossToday;
  def: BossDef;
  /** 7 boss của tuần game, thứ Hai trước. */
  schedule: { weekday: number; boss: string }[];
  milestones: BossMilestoneView[];
  /** Kỷ lục một lượt của boss hôm nay (0 là chưa đánh). */
  best: number;
  /** Kỷ lục theo id boss. */
  bests: Record<string, number>;
  run: BossRun | null;
  lineup: Slot[];
  lineupKey: 'boss' | 'campaign';
  /** Mở, còn vé, có đội, boss chưa gục. */
  canFight: boolean;
  /** Trận nếu bấm Đánh lúc này (máu còn lại, ải gốc hiện tại; boss thế giới là máu chung); null khi khóa. */
  battle: BossBattleDef | null;
}

/**
 * Trạng thái Săn Boss lúc now. Hàm thuần. world là máu chung của boss thế giới (client: WorldBossResponse từ /v1/worldboss),
 * thiếu hoặc lệch ngày, lệch boss thì như offline.
 */
export function bossView(state: PlayerState, opts: { now: number; content: GameContent; world?: WorldBossLive | null }): BossView {
  const { content } = opts;
  const d = content.boss;
  const s = refillAt(state, opts.now, content);
  const lock = bossLock(s, content);
  const unlocked = lock === '';
  const tickets = s.items[d.ticket] ?? 0;
  const today = bossToday(s, opts.now, content, opts.world);
  const team = bossLineup(s);
  const stage = Math.max(1, s.campaign.cleared);
  const def = bossDef(today.boss, d)!;
  return {
    unlocked, lock, ticket: d.ticket, tickets, cap: content.items[d.ticket]?.cap ?? 0, today, def,
    schedule: d.rotation.map((boss, weekday) => ({ weekday, boss })),
    milestones: d.milestones.map((m, index) => ({
      index, pct: m.pct, hp: bossMilestoneHp(m, today.maxHp), reward: bossMilestoneReward(index, stage, d),
      reached: today.damage >= bossMilestoneHp(m, today.maxHp), claimed: today.claimed.includes(index)
    })),
    best: s.boss.best[today.boss] ?? 0, bests: s.boss.best, run: s.boss.run, lineup: team.slots, lineupKey: team.key,
    canFight: unlocked && tickets > 0 && team.slots.length > 0 && !today.defeated,
    battle: !unlocked ? null
      : today.world ? bossBattle(today.boss, stage, today.world.maxHp, Math.max(1, today.world.hp), d)
      : bossBattle(today.boss, stage, today.maxHp, today.hp, d)
  };
}

const withBoss = (state: PlayerState, boss: BossState): PlayerState => ({ ...state, boss });

export function bossStart(state: PlayerState, _cmd: Extract<Command, { kind: 'boss_start' }>, ctx: Ctx) {
  const d = ctx.content.boss;
  const lock = bossLock(state, ctx.content);
  if (lock) return fail(lock);
  if (bossLineup(state).slots.length === 0) return fail('Đội săn boss trống');
  const today = bossToday(state, ctx.now, ctx.content, ctx.ext?.worldBoss);
  if (today.defeated) return fail(today.world ? 'Boss thế giới hôm nay đã ngã' : 'Boss hôm nay đã gục');
  const base = refillTickets(state, ctx);
  const cost = [{ item: d.ticket, qty: 1 }];
  const paid = spend(base, cost, ctx);
  if (!paid) return fail(`Không đủ ${ctx.content.items[d.ticket]?.name ?? d.ticket}`);
  const stage = Math.max(1, state.campaign.cleared);
  const seed = Math.floor(ctx.rng.next() * 0x7fffffff);
  // Boss thế giới: trận vào với máu chung, nhánh ngày vẫn chốt máu riêng làm máu tham chiếu (xem đầu file).
  const w = today.world;
  const fightMax = w ? w.maxHp : today.maxHp;
  const fightHp = w ? w.hp : today.hp;
  const run: BossRun = { boss: today.boss, day: today.day, stage, maxHp: fightMax, hp: fightHp, seed, at: ctx.now };
  const b = paid.boss;
  const next: BossState = today.locked
    ? { ...b, run }
    : { ...b, day: today.day, boss: today.boss, maxHp: today.maxHp, damage: 0, fights: 0, claimed: [], run };
  return ok(withBoss(paid, next), {
    reward: [], cost, meta: {
      boss: today.boss, seed, stage, maxHp: fightMax, hp: fightHp, ...(w ? { world: true, refHp: today.maxHp } : {})
    }
  });
}

/**
 * Máu tham chiếu của lượt: máu riêng đã chốt của nhánh ngày khi lượt thuộc ngày đó, không thì máu tối đa của lượt. Offline hai số
 * bằng nhau (lượt mở với máu riêng); boss thế giới thì run.maxHp là máu chung còn nhánh ngày giữ máu riêng (xem đầu file).
 */
function refHpOf(run: BossRun, b: BossState): number {
  return run.day === b.day && b.maxHp > 0 ? b.maxHp : run.maxHp;
}

/** Giây dư cho time của boss_submit (xem đầu file). */
export const TIME_SLACK = 0.5;

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Lý do kết quả nộp không hợp lệ (rỗng khi hợp lệ). Xem đầu file. */
function outcomeError(run: BossRun, cmd: Extract<Command, { kind: 'boss_submit' }>, d: BossData): string {
  if (!isInt(cmd.damage) || cmd.damage < 0 || cmd.damage > run.hp) return `Sát thương phải là số nguyên từ 0 đến ${run.hp}, nhận ${String(cmd.damage)}`;
  if (!finite(cmd.time) || cmd.time < 0 || cmd.time > d.maxTime + TIME_SLACK) return `Thời gian trận phải từ 0 đến ${d.maxTime} giây, nhận ${String(cmd.time)}`;
  if (typeof cmd.killed !== 'boolean') return `Kết quả boss gục không hợp lệ: ${String(cmd.killed)}`;
  if (cmd.killed !== (cmd.damage === run.hp)) return cmd.killed ? 'Boss gục thì sát thương phải bằng máu lúc vào trận' : 'Sát thương bằng máu lúc vào trận thì boss phải gục';
  return '';
}

export function bossSubmit(state: PlayerState, cmd: Extract<Command, { kind: 'boss_submit' }>, ctx: Ctx) {
  const d = ctx.content.boss;
  const def = typeof cmd.boss === 'string' ? bossDef(cmd.boss, d) : undefined;
  if (!def) return fail(`Không có boss ${String(cmd.boss)}`);
  const run = state.boss.run;
  if (!run) return fail('Không có lượt Săn Boss đang mở');
  if (run.boss !== def.id) return fail(`Lượt đang mở là boss ${run.boss}, không phải ${def.id}`);
  const bad = outcomeError(run, cmd, d);
  if (bad) return fail(bad);
  const b = state.boss;
  const live = run.day === b.day && run.day === dayKey(ctx.now, ctx.content.economy.daily) && b.maxHp > 0;
  const refHp = refHpOf(run, b);
  const damage = live ? Math.min(b.maxHp, b.damage + cmd.damage) : b.damage;
  const newly = live ? bossMilestonesReached(damage, b.maxHp, d).filter(i => !b.claimed.includes(i)) : [];
  // Boost drop đích boss (Tuần Leo Tháp) nhân thưởng lượt (bossFightReward), không nhân thưởng mốc máu ngày; làm tròn xuống.
  const fight = boostReward(bossFightReward(cmd.damage, refHp, run.stage, d), eventDropMult(ctx.now, 'boss', ctx.content));
  const reward = mergeReward([...fight, ...newly.flatMap(i => bossMilestoneReward(i, run.stage, d))]).filter(r => r.qty > 0);
  // Máu chung sau lượt (ước theo máu lúc prepare; DO WorldBoss trừ thật ở hook publish, có thể đã có người khác bào thêm).
  const w = worldOf(ctx.ext?.worldBoss, run.day, run.boss);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const prev = b.best[def.id] ?? 0;
  const best = Math.max(prev, cmd.damage);
  const next: BossState = {
    ...b,
    ...(live ? { damage, fights: b.fights + 1, claimed: [...b.claimed, ...newly] } : {}),
    best: cmd.damage > prev ? { ...b.best, [def.id]: cmd.damage } : b.best,
    runs: b.runs + 1,
    total: b.total + cmd.damage,
    run: null
  };
  return ok(withBoss(granted.state, next), {
    reward, cost: [], meta: {
      damage: cmd.damage, fightPct: bossPct(cmd.damage, refHp), total: damage, pct: bossPct(damage, b.maxHp), best,
      record: cmd.damage > prev, milestones: newly.length, killed: cmd.killed, stale: !live,
      ...(w ? { world: true, worldHp: Math.max(0, w.hp - cmd.damage), worldMaxHp: w.maxHp } : {})
    }
  });
}

const EMPTY_DAY = { day: '', boss: '', maxHp: 0, damage: 0, fights: 0, claimed: [] as number[] };

export function devSetBoss(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_boss' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_set_boss chỉ chạy ở bản dev');
  const d = ctx.content.boss;
  if (cmd.boss !== undefined && (typeof cmd.boss !== 'string' || !bossDef(cmd.boss, d))) return fail(`Không có boss ${String(cmd.boss)}`);
  if (cmd.best !== undefined && (!isInt(cmd.best) || cmd.best < 0)) return fail(`Kỷ lục phải là số nguyên từ 0 trở lên, nhận ${String(cmd.best)}`);
  let b: BossState = cmd.resetDay === true ? { ...state.boss, ...EMPTY_DAY } : state.boss;
  if (cmd.boss !== undefined || cmd.damage !== undefined) {
    const today = bossToday(withBoss(state, b), ctx.now, ctx.content);
    if (cmd.damage !== undefined && (!isInt(cmd.damage) || cmd.damage < 0 || cmd.damage > today.maxHp)) {
      return fail(`Sát thương phải là số nguyên từ 0 đến ${today.maxHp}, nhận ${String(cmd.damage)}`);
    }
    b = {
      ...b, day: today.day, boss: cmd.boss ?? today.boss, maxHp: today.maxHp, damage: cmd.damage ?? today.damage,
      fights: today.fights, claimed: today.claimed
    };
  }
  const boss = bossToday(withBoss(state, b), ctx.now, ctx.content).boss;
  if (cmd.best !== undefined) {
    const best = { ...b.best };
    if (cmd.best === 0) delete best[boss]; else best[boss] = cmd.best;
    b = { ...b, best };
  }
  if (cmd.clearRun === true) b = { ...b, run: null };
  return ok(withBoss(state, b), {
    reward: [], cost: [], meta: { boss, maxHp: b.maxHp, damage: b.damage, best: b.best[boss] ?? 0, run: b.run !== null }
  });
}

/**
 * Càn quét Săn Boss theo kỷ lục, không xem trận. Mở theo VIP (sweepLock 'boss'), cần kỷ lục với boss
 * hôm nay (best lớn hơn 0, kỷ lục đã qua server chạy lại sim). Mỗi lượt chạy đúng boss_start rồi boss_submit với sát thương bằng
 * kỷ lục (kẹp ở máu lúc vào lượt): trừ 1 vé, cộng dồn ngày, mốc mới, thưởng lượt như đánh thật; kỷ lục không đổi. Boss gục giữa
 * chừng thì dừng. Server cộng phần sát thương vào máu chung như lượt thật (hook worldboss). meta: count, damage (tổng), killed,
 * milestones (số mốc mới đạt). Phát boss_fought cho mỗi lượt.
 */
export function bossSweep(state: PlayerState, cmd: Extract<Command, { kind: 'boss_sweep' }>, ctx: Ctx) {
  const d = ctx.content.boss;
  const lock = bossLock(state, ctx.content) || sweepLock(state, 'boss', ctx.content);
  if (lock) return fail(lock.startsWith('Mở ở VIP') ? `Càn quét ${lock}` : lock);
  const bad = countError(cmd.count, 'lượt càn quét');
  if (bad) return fail(bad);
  const today = bossToday(state, ctx.now, ctx.content, ctx.ext?.worldBoss);
  const best = state.boss.best[today.boss] ?? 0;
  if (best <= 0) return fail('Chưa có kỷ lục với boss hôm nay, đánh một trận trước rồi mới càn quét được');
  const have = refillTickets(state, ctx).items[d.ticket] ?? 0;
  if (cmd.count > have) return fail(`Không đủ vé (cần ${cmd.count}, có ${have})`);
  let s = state;
  const rewards: Reward[] = [];
  const cost: Reward = [];
  const events: GameEvent[] = [];
  let damage = 0;
  let milestones = 0;
  let killed = false;
  let done = 0;
  for (let i = 0; i < cmd.count; i++) {
    const st = bossStart(s, { kind: 'boss_start' }, ctx);
    if (!st.ok) {
      if (done === 0) return st;
      break;
    }
    const run = st.state.boss.run!;
    const hit = Math.min(best, run.hp);
    const sub = bossSubmit(st.state, { kind: 'boss_submit', boss: run.boss, damage: hit, time: 0, killed: hit === run.hp }, ctx);
    if (!sub.ok) {
      if (done === 0) return sub;
      break;
    }
    s = sub.state;
    rewards.push(sub.result.reward);
    cost.push(...st.result.cost);
    damage += hit;
    milestones += Number(sub.result.meta?.['milestones'] ?? 0);
    done++;
    events.push({ type: 'boss_fought', n: 1, tags: { boss: run.boss, pct: Number(sub.result.meta?.['fightPct'] ?? 0), killed: hit === run.hp } });
    if (hit === run.hp) {
      killed = true;
      break;
    }
  }
  return ok(s, {
    reward: mergeReward(rewards.flat()), cost: mergeReward(cost),
    meta: { count: done, damage, killed, milestones, boss: today.boss, sweep: true }, events
  });
}
