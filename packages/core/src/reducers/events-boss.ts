// Boss Sự Kiện: EventDef.boss, lệnh event_boss_fight, event_boss_claim.
//   - event_boss_fight { event }: sự kiện đang chạy (activeEventsFor), có def.boss, tính năng mở (eventsData.feature và feature riêng),
//     đội chiến dịch có người, còn lượt trong ngày game (fightsPerDay; sang ngày đếm lại). Core tự chạy sim tất định (seed từ
//     ctx.rng), không cần client nộp kết quả: đội chiến dịch (bonus Lục, trang bị, Hợp Kích, Linh Thú như mọi trận phe ta) đánh
//     đội boss eventBossTeam (id trong def.boss.team, người đầu là boss ô giữa có cờ boss; cấp, sao theo ải gốc như Săn Boss:
//     cấp địch của ải chiến dịch cao nhất đã qua cộng levelAdd, sao địch cộng starAdd của bosses.json), chế độ boss của sim,
//     giờ trận bosses.json maxTime. pct là phần trăm tổng máu tối đa của đội boss đã mất (bossPct, nguyên 0 tới 100), damage là
//     tổng máu đội boss đã mất (đơn vị sinh giữa trận không tính). Điểm sự kiện cộng thẳng vào tiến độ lượt:
//     floor(pct x pointsPerPct x hệ số points_mult), nên dữ liệu không nên có luật points bắt event_boss_fought (sẽ cộng hai lần).
//     EventProgress.boss ghi day, fights, best (phần trăm cao nhất một lượt), claimed giữ nguyên. Phát event_boss_fought (n 1, tags
//     event, pct). meta: event, run, pct, damage, points, seed, win, fightsLeft (server cộng damage vào máu chung).
//   - event_boss_claim { event, index }: cần ctx.ext.eventBoss[event] (server điền phần trăm máu chung đã mất của lượt) cùng lượt
//     với tiến độ, người chơi đã đánh ít nhất một lượt trong lượt sự kiện đó, mốc có thật, pct đủ, chưa nhận. Thiếu ext thì từ chối
//     (offline không nhận mốc máu chung). Lượt vừa hết trong graceDays vẫn nhận được nếu state còn giữ tiến độ của lượt đó.
//   - eventBossView: lượt còn hôm nay, kỷ lục, mốc reached (theo sharedPct server trả), claimed.
//   - (stunt Gỡ Quảng Cáo): def.boss.shared 'points' là máu chung trừ theo tổng điểm sự kiện của cả cụm (server cộng phần
//     điểm tăng của mỗi người, không cộng damage của lượt đánh). Mốc máu chung khi đó nhận được nếu đã góp điểm trong lượt (points
//     lớn hơn 0), không cần đánh boss; claimed vẫn ghi ở EventProgress.boss (tạo mới với fights 0 nếu chưa đánh).
// Tiến độ đọc, ghi như reducers/events.ts (khóa id, lượt cũ còn mốc chưa nhận dời sang id~prev); hàm ở đó không export nên chép
// bản gọn ở đây (yêu cầu core-events export progressOf, putProgress, eventLocked để gộp sau).
import { bossMaxHpAt, bossPct, stageDef, MAX_STAGE } from '@nxt/data';
import type { EventDef, Reward } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleInput, BattleLog, UnitInput } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { teamInputOf } from '../heroInput';
import { lineupOf } from '../lineups';
import type { EventProgress, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { sweepLock } from './entitlements';
import type { GameEvent } from '../events';
import { activeEventsFor, eventPointsMult } from './events';
import { bossPower } from './boss';
import type { ActiveEvent } from './events';
import { grant } from './items';
import { petInputOf } from './pet';
import { fail, isInt, ok } from './util';
import { stripUnreleasedShards } from '../release';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;
type BossDefOf = NonNullable<EventDef['boss']>;

/** Xem Boss Sự Kiện của một lượt cho màn Sự kiện. sharedPct là phần trăm máu chung đã mất server trả (GET /v1/events/boss/:event). */
export interface EventBossView {
  fightsLeft: number;
  fightsPerDay: number;
  best: number;
  milestones: { index: number; pct: number; reached: boolean; claimed: boolean }[];
}

// Tiến độ (bản gọn của reducers/events.ts)

const PREV = '~prev';
const prevKey = (id: string) => `${id}${PREV}`;
const emptyProgress = (run: string): EventProgress => ({ run, points: 0, claimed: [], login: 0, loginDay: '', bought: {} });

/** Tiến độ của lượt run: khóa id hay id~prev đúng lượt đó; không có thì undefined. */
function storedProgress(state: PlayerState, id: string, run: string): EventProgress | undefined {
  const p = state.events[id];
  if (p && p.run === run) return p;
  const q = state.events[prevKey(id)];
  return q && q.run === run ? q : undefined;
}

/** Ghi tiến độ p của sự kiện id: đúng khóa của lượt, lượt cũ còn mốc điểm chưa nhận dời sang id~prev. */
function withProgress(state: PlayerState, def: EventDef, p: EventProgress): PlayerState {
  const events = { ...state.events };
  const id = def.id;
  const pk = prevKey(id);
  if (events[pk]?.run === p.run) events[pk] = p;
  else {
    const cur = events[id];
    if (cur && cur.run !== p.run) {
      const left = (def.points?.milestones ?? []).some((m, i) => cur.points >= m.at && !cur.claimed.includes(i));
      if (left) events[pk] = cur;
    }
    events[id] = p;
  }
  return { ...state, events };
}

function eventLocked(state: PlayerState, def: EventDef, content: GameContent): string {
  for (const f of [content.events.feature, def.feature ?? content.events.feature]) {
    if (!isUnlocked(f, state, content)) return `Sự kiện chưa mở (${unlockLabel(f, content)})`;
  }
  return '';
}

/** Số lượt đã đánh hôm nay (lệch ngày là 0). */
const fightsToday = (p: EventProgress | undefined, today: string) => (p?.boss && p.boss.day === today ? p.boss.fights : 0);

// Trận

/** Ô của đội boss theo thứ tự người trong team: boss ô giữa, rồi hàng trước, hàng sau. */
const BOSS_CELLS = [4, 1, 7, 3, 5, 0, 2, 6, 8];

/**
 * Đội boss của sự kiện ở ải gốc stage (ải chiến dịch cao nhất đã qua, ít nhất 1). Id không có trong content.sim.heroes bị bỏ;
 * người đầu là boss (cờ boss của sim). Rỗng khi không id nào dùng được.
 */
export function eventBossTeam(boss: BossDefOf, stage: number, content: GameContent): UnitInput[] {
  const sd = stageDef(Math.min(MAX_STAGE, Math.max(1, Math.floor(stage) || 1)));
  const starMax = content.sim.progression.starMult.length - 1;
  const level = Math.max(1, sd.enemyLevel + content.boss.levelAdd);
  const star = Math.min(starMax, Math.max(1, sd.enemyStar + content.boss.starAdd));
  const ids = boss.team.filter(id => !!content.sim.heroes[id]).slice(0, BOSS_CELLS.length);
  return ids.map((heroId, i) => ({ heroId, cell: BOSS_CELLS[i]!, level, star, ...(i === 0 ? { boss: true } : {}) }));
}

/**
 * BattleInput của một lượt đánh Boss Sự Kiện (client dựng lại để diễn trận bằng meta.seed). ghép: boss đầu đội có máu tối
 * đa bossMaxHpAt(bossPower, ải gốc) như Săn Boss (đội đúng đường cong bào khoảng một phần tư máu mỗi lượt); không có dòng này bot đo
 * bào 72 đến 100% mỗi lượt, ai cũng gục boss ngay.
 */
export function eventBossBattleInput(state: PlayerState, def: EventDef, seed: number, content: GameContent): BattleInput | null {
  if (!def.boss) return null;
  const stage = Math.max(1, state.campaign.cleared);
  const right = eventBossTeam(def.boss, stage, content);
  if (right[0]) right[0] = { ...right[0], maxHp: Math.round(bossMaxHpAt(bossPower(state, content), stage, content.boss) * (def.boss.hpMult ?? 1)) };
  const left = teamInputOf(state, lineupOf(state, 'campaign'), content);
  if (right.length === 0 || left.length === 0) return null;
  const pet = petInputOf(state, content);
  return {
    seed, left: { units: left, combo: true, ...(pet ? { pet } : {}) }, right: { units: right }, mode: 'boss', maxTime: content.boss.maxTime
  };
}

/**
 * Sát thương đội boss đã nhận và tổng máu tối đa (đơn vị sinh giữa trận không tính). Mùa 2 con-lai: damage là tổng
 * phần máu bị trừ qua mọi đòn trúng (mỗi đòn chỉ tính tới hết máu còn lại lúc đó, tự gây máu không tính), hồi máu của đội boss
 * không trừ phần đã bào. Trước đó là máu mất cuối trận, mà boss đầu đội có máu bossMaxHpAt (hàng triệu) nên hồi theo phần trăm
 * máu tối đa (Chú Cuội hồi 6% mỗi 4 giây ở cột giữa, Hằng Nga hồi 3% máu tối đa) vượt sát thương người chơi: Trung Thu bào 0%.
 * Đội boss không hồi máu (Noel, Halloween) ra đúng số cũ.
 */
export function eventBossDamage(log: BattleLog): { damage: number; maxHp: number; pct: number } {
  const foes = log.units.filter(u => u.side === 1 && !u.spawn);
  const hp = new Map<string, number>();
  let maxHp = 0;
  for (const u of foes) {
    maxHp += u.maxHp;
    hp.set(u.uid, u.hp);
  }
  let dealt = 0;
  for (const e of log.events) {
    if (e.t === 'regen') {
      if (hp.has(e.unit)) hp.set(e.unit, e.hp);
      continue;
    }
    if (e.t !== 'impact' && e.t !== 'pulse' && e.t !== 'proc' && e.t !== 'petImpact') continue;
    for (const h of e.hits) {
      const before = hp.get(h.target);
      if (before === undefined) continue;
      if (h.kind === 'damage') {
        if (!h.self) dealt += Math.min(h.amount, Math.max(0, before));
        hp.set(h.target, h.hp);
      } else if (h.kind === 'heal' || h.kind === 'revive') hp.set(h.target, h.hp);
    }
  }
  const damage = Math.round(dealt);
  return { damage, maxHp: Math.round(maxHp), pct: bossPct(damage, maxHp) };
}

// Xem

export function eventBossView(def: EventDef, p: EventProgress | undefined, sharedPct: number, now: number, ctx: Pick<Ctx, 'content'>): EventBossView | null {
  const b = def.boss;
  if (!b) return null;
  const today = dayKey(now, ctx.content.economy.daily);
  const shared = Number.isFinite(sharedPct) ? sharedPct : 0;
  const claimed = p?.boss?.claimed ?? [];
  return {
    fightsLeft: Math.max(0, b.fightsPerDay - fightsToday(p, today)),
    fightsPerDay: b.fightsPerDay,
    best: p?.boss?.best ?? 0,
    milestones: b.milestones.map((m, index) => ({ index, pct: m.pct, reached: shared >= m.pct, claimed: claimed.includes(index) }))
  };
}

// Lệnh

function liveRun(state: PlayerState, id: unknown, ctx: Ctx): ActiveEvent | undefined {
  if (typeof id !== 'string') return undefined;
  return activeEventsFor(state, ctx.now, ctx.content).find(r => r.def.id === id);
}

/** Đã từng gây sát thương cho boss trong lượt sự kiện này; best làm tròn xuống nên dưới 1% phải xem hit. */
export const eventBossHit = (boss: EventProgress['boss']): boolean => !!boss && (boss.best > 0 || boss.hit === true);

export function eventBossFight(state: PlayerState, cmd: Cmd<'event_boss_fight'>, ctx: Ctx) {
  const { content } = ctx;
  const r = liveRun(state, cmd.event, ctx);
  if (!r) return fail(`Sự kiện ${String(cmd.event)} không đang chạy`);
  const b = r.def.boss;
  if (!b) return fail('Sự kiện này không có Boss Sự Kiện');
  const lock = eventLocked(state, r.def, content);
  if (lock) return fail(lock);
  const today = dayKey(ctx.now, content.economy.daily);
  const stored = storedProgress(state, r.def.id, r.run);
  const used = fightsToday(stored, today);
  if (used >= b.fightsPerDay) return fail(`Hôm nay đã hết lượt đánh boss (${b.fightsPerDay} lượt mỗi ngày)`);
  if (lineupOf(state, 'campaign').length === 0) return fail('Đội chiến dịch trống');
  const seed = Math.floor(ctx.rng.next() * 0x7fffffff);
  const input = eventBossBattleInput(state, r.def, seed, content);
  if (!input) return fail('Đội boss của sự kiện chưa có tướng');
  const log = simulateBattle(input, content.sim);
  const { damage, pct } = eventBossDamage(log);
  const points = Math.max(0, Math.floor(pct * b.pointsPerPct * eventPointsMult(ctx.now, r.def.id, content)));
  const p = stored ?? emptyProgress(r.run);
  const prev = p.boss;
  const fights = used + 1;
  const best = Math.max(prev?.best ?? 0, pct);
  const hit = best === 0 && (damage > 0 || prev?.hit);
  const next: EventProgress = {
    ...p, points: p.points + points,
    boss: { day: today, fights, best, claimed: prev?.claimed ?? [], ...(hit ? { hit: true as const } : {}) }
  };
  return ok(withProgress(state, r.def, next), {
    reward: [], cost: [],
    meta: {
      event: r.def.id, run: r.run, pct, damage, points, seed, win: log.winner === 0,
      fightsLeft: Math.max(0, b.fightsPerDay - fights), record: pct > (prev?.best ?? 0)
    },
    events: [{ type: 'event_boss_fought', n: 1, tags: { event: r.def.id, pct } }]
  });
}

/** Trần điểm một lệnh virtual_event_points. */
export const VIRTUAL_EVENT_POINTS_MAX = 100_000;

/**
 * Mùa 2 con-lai: virtual_event_points (công cụ thử của admin, xem commands.ts). Chỉ ctx.system, chỉ state có account.virtual, sự kiện
 * đang chạy cho nhân vật này (activeEventsFor), points nguyên 1 tới VIRTUAL_EVENT_POINTS_MAX. Cộng thẳng vào EventProgress.points của
 * lượt (ghi như event_boss_fight), không phát sự kiện bus, không nhân points_mult. Hook server sau lệnh gửi điểm mới lên Đua Top và
 * trừ máu chung theo điểm như điểm của người thật. meta: event, run, points (điểm cộng), total.
 */
export function virtualEventPoints(state: PlayerState, cmd: Cmd<'virtual_event_points'>, ctx: Ctx) {
  if (!ctx.system) return fail('Lệnh virtual_event_points chỉ server gửi');
  if (!state.account?.virtual) return fail('Chỉ người chơi ảo được cộng điểm sự kiện bằng lệnh này');
  if (!isInt(cmd.points) || cmd.points < 1 || cmd.points > VIRTUAL_EVENT_POINTS_MAX) {
    return fail(`Điểm phải là số nguyên từ 1 đến ${VIRTUAL_EVENT_POINTS_MAX}, nhận ${String(cmd.points)}`);
  }
  const r = liveRun(state, cmd.event, ctx);
  if (!r) return fail(`Sự kiện ${String(cmd.event)} không đang chạy`);
  const p = storedProgress(state, r.def.id, r.run) ?? emptyProgress(r.run);
  const next: EventProgress = { ...p, points: p.points + cmd.points };
  return ok(withProgress(state, r.def, next), { reward: [], cost: [], meta: { event: r.def.id, run: r.run, points: cmd.points, total: next.points } });
}

export function eventBossClaim(state: PlayerState, cmd: Cmd<'event_boss_claim'>, ctx: Ctx) {
  const { content } = ctx;
  if (typeof cmd.event !== 'string') return fail(`Sự kiện ${String(cmd.event)} không hợp lệ`);
  const def = content.events.events.find(e => e.id === cmd.event && !!e.boss);
  if (!def?.boss) return fail(`Sự kiện ${cmd.event} không có Boss Sự Kiện`);
  const lock = eventLocked(state, def, content);
  if (lock) return fail(lock);
  const shared = ctx.ext?.eventBoss?.[cmd.event];
  if (!shared || typeof shared.run !== 'string' || !Number.isFinite(shared.pct)) {
    return fail('Mốc máu chung chỉ nhận được khi đang kết nối máy chủ');
  }
  const p = storedProgress(state, def.id, shared.run);
  const byPoints = def.boss.shared === 'points';
  if (byPoints ? !(p && p.points > 0) : !p?.boss) {
    return fail(byPoints ? 'Cần góp ít nhất một điểm trong sự kiện này mới nhận được mốc' : 'Cần đánh boss ít nhất một lượt trong sự kiện này mới nhận được mốc');
  }
  if (!isInt(cmd.index)) return fail(`Mốc ${String(cmd.index)} không hợp lệ`);
  const m = def.boss.milestones[cmd.index];
  if (!m) return fail(`Không có mốc ${cmd.index}`);
  const boss = p!.boss ?? { day: '', fights: 0, best: 0, claimed: [] };
  if (boss.claimed.includes(cmd.index)) return fail('Mốc này đã nhận');
  if (shared.pct < m.pct) return fail(`Cả máy chủ mới bào ${Math.floor(shared.pct)}%, chưa tới mốc ${m.pct}%`);
  const reward: Reward = [...stripUnreleasedShards(m.reward, content, ctx.now)];
  const g = grant(state, reward, ctx);
  if (!g.ok) return fail(g.error);
  const next: EventProgress = { ...p!, boss: { ...boss, claimed: [...boss.claimed, cmd.index] } };
  return ok(withProgress(g.state, def, next), { reward, cost: [], meta: { event: def.id, run: shared.run, index: cmd.index, pct: m.pct } });
}

/**
 * Càn quét Boss Sự Kiện, không xem trận. Mở theo VIP (sweepLock 'event_boss'), đã đánh ít nhất một lượt
 * có sát thương trong lượt sự kiện (eventBossHit). Chạy đúng event_boss_fight count lần (mặc định mọi lượt còn trong
 * ngày): core tự chạy sim từng lượt như đánh thường, điểm sự kiện, kỷ lục, sự kiện event_boss_fought giữ nguyên. meta: event, run,
 * count, damage (tổng, server cộng vào máu chung), points (tổng), fightsLeft, best.
 */
export function eventBossSweep(state: PlayerState, cmd: Cmd<'event_boss_sweep'>, ctx: Ctx) {
  const vipLock = sweepLock(state, 'event_boss', ctx.content);
  if (vipLock) return fail(`Càn quét ${vipLock}`);
  if (cmd.count !== undefined && (!isInt(cmd.count) || cmd.count < 1)) return fail(`Số lượt càn quét phải là số nguyên dương, nhận ${String(cmd.count)}`);
  const r = liveRun(state, cmd.event, ctx);
  if (!r) return fail(`Sự kiện ${String(cmd.event)} không đang chạy`);
  const b = r.def.boss;
  if (!b) return fail('Sự kiện này không có Boss Sự Kiện');
  const stored = storedProgress(state, r.def.id, r.run);
  if (!eventBossHit(stored?.boss)) return fail('Chưa gây sát thương cho Boss Sự Kiện, đánh trúng một trận trước rồi mới càn quét được');
  const left = b.fightsPerDay - fightsToday(stored, dayKey(ctx.now, ctx.content.economy.daily));
  if (left <= 0) return fail(`Hôm nay đã hết lượt đánh boss (${b.fightsPerDay} lượt mỗi ngày)`);
  const want = Math.min(cmd.count ?? left, left);
  let s = state;
  let damage = 0;
  let points = 0;
  let fightsLeft = left;
  const events: GameEvent[] = [];
  for (let i = 0; i < want; i++) {
    const f = eventBossFight(s, { kind: 'event_boss_fight', event: r.def.id }, ctx);
    if (!f.ok) {
      if (i === 0) return f;
      break;
    }
    s = f.state;
    damage += Number(f.result.meta?.['damage'] ?? 0);
    points += Number(f.result.meta?.['points'] ?? 0);
    fightsLeft = Number(f.result.meta?.['fightsLeft'] ?? 0);
    events.push(...(f.result.events ?? []));
  }
  const best = storedProgress(s, r.def.id, r.run)?.boss?.best ?? 0;
  return ok(s, {
    reward: [], cost: [],
    meta: { event: r.def.id, run: r.run, count: events.length, damage, points, fightsLeft, best, sweep: true },
    events
  });
}
