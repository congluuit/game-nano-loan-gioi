// Phó bản tinh anh; quy ước dữ liệu ở elite.ts của @nxt/data.
//   - eliteView: trạng thái cho tab Tinh Anh ở màn Chiến dịch (mở khóa, vé, từng chương, từng ải: sao, mở, đánh được,
//     càn quét được, tướng rơi mảnh tuần này; rương sao). Số vé đã gồm phần phát mỗi ngày còn thiếu (refillAt của tickets.ts).
//   - elite_win, elite_sweep, claim_elite_chest, dev_set_elite: lệnh. Lệnh tiêu vé phát vé còn thiếu (refillTickets) trước khi
//     trừ, như phó bản. Tuần xoay lịch mảnh là eliteWeek(dayKey(ctx.now)).
// Thứ tự gọi rng: mỗi lần thắng hay mỗi lượt càn quét đúng một lần rng.chance(shards.chance) (ải không có tướng rơi mảnh thì
// không gọi). Càn quét count lượt gọi lần lượt từng lượt rồi cộng gộp thưởng một lần.
// Sự kiện có boost drop target elite: thưởng mỗi lượt (reward, mảnh tướng) nhân eventDropMult, làm tròn xuống;
// thưởng lần đầu qua ải không nhân. meta shards là số mảnh đã nhân, meta boost là hệ số khi lớn hơn 1.
import { eliteIdsOf, eliteStage, eliteStarsOf, eliteWeek, eliteShardHero, mergeReward, stageDef, stageNumber, STAGES_PER_CHAPTER } from '@nxt/data';
import type { EliteChapterDef, EliteStageDef, EliteStageFull, ItemId, Reward } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState } from '../state';
import { heroReleased, stageReleaseError } from '../release';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { sweepLock } from './entitlements';
import { boostReward, eventDropMult } from './events';
import { grant, spend } from './items';
import { refillAt, refillTickets } from './tickets';
import { countError, fail, isInt, ok } from './util';

export interface EliteStageView {
  id: string;
  chapter: number;
  at: number;
  full: EliteStageFull;
  /** Sao cao nhất đã đạt (0 là chưa thắng). */
  stars: number;
  /** Tính năng mở, đã qua trọn chương ở chiến dịch, đã thắng ải Tinh Anh đứng trước. */
  open: boolean;
  /** Lý do khóa cho UI ("Qua ải 2-30", "Thắng Tinh Anh 1-30 trước"); rỗng khi mở. */
  lock: string;
  /** Mở và còn vé. */
  canFight: boolean;
  /** Đã 3 sao và còn vé. */
  canSweep: boolean;
  /** Tướng rơi mảnh tuần này; null nếu ải không có danh sách. */
  hero: string | null;
}

export interface EliteChestView {
  /** Chỉ số trong EliteChapterDef.chests (dùng cho claim_elite_chest). */
  index: number;
  /** Tổng sao cần. */
  stars: number;
  reward: Reward;
  claimed: boolean;
  /** Đủ sao và chưa nhận. */
  ready: boolean;
}

export interface EliteChapterView {
  chapter: number;
  def: EliteChapterDef;
  /** Đã qua trọn chương ở chiến dịch và tính năng mở (ải trong chương còn khóa theo thứ tự). */
  open: boolean;
  lock: string;
  /** Tổng sao 3 ải. */
  stars: number;
  maxStars: number;
  stages: EliteStageView[];
  chests: EliteChestView[];
}

export interface EliteView {
  /** Tính năng elite đã mở (unlocks.json). */
  unlocked: boolean;
  /** Chữ khóa tính năng ("Mở ở ải 1-30"); rỗng khi mở. */
  lock: string;
  ticket: ItemId;
  /** Số vé đang có (đã phát phần còn thiếu). */
  tickets: number;
  /** Trần tích vé (items.json cap). */
  cap: number;
  /** Ngày game hiện tại và số tuần xoay lịch mảnh (eliteWeek). */
  day: string;
  week: number;
  chapters: EliteChapterView[];
  /** Ải mở đầu tiên chưa thắng (ải kế nên đánh); null là đã thắng hết hoặc chưa mở ải nào. */
  next: string | null;
}

/**
 * Lý do ải id khóa (rỗng khi mở): tính năng, chương chưa tới ngày mở (release.json chương, khi có now; Mùa 2 con-lai thêm cho Tinh
 * Anh chương 11 tới 15, phòng admin dời ngày mở về sau khi người chơi đã qua chương), chưa qua trọn chương, chưa thắng ải đứng trước.
 */
export function eliteLock(state: PlayerState, id: string, content: GameContent, now?: number): string {
  const full = eliteStage(id, content.elite);
  if (!full) return `Không có ải Tinh Anh ${id}`;
  if (!isUnlocked(content.elite.feature, state, content)) return unlockLabel(content.elite.feature, content);
  if (now !== undefined) {
    const rel = stageReleaseError(content, full.stage, now);
    if (rel) return rel;
  }
  const last = stageNumber(full.chapter, STAGES_PER_CHAPTER);
  if (state.campaign.cleared < last) return `Qua ải ${stageDef(last).label}`;
  const ids = eliteIdsOf(content.elite);
  const prev = ids[ids.indexOf(full.id) - 1];
  if (prev && !(state.campaign.eliteStars[prev]! > 0)) return `Thắng Tinh Anh ${prev} trước`;
  return '';
}

/** Trạng thái Tinh Anh lúc now. Hàm thuần. */
export function eliteView(state: PlayerState, opts: { now: number; content: GameContent }): EliteView {
  const { content } = opts;
  const d = content.elite;
  const s = refillAt(state, opts.now, content);
  const unlocked = isUnlocked(d.feature, s, content);
  const tickets = s.items[d.ticket] ?? 0;
  const day = dayKey(opts.now, content.economy.daily);
  const week = eliteWeek(day, d);
  let next: string | null = null;
  const chapters = d.chapters.map((c): EliteChapterView => {
    const last = stageNumber(c.chapter, STAGES_PER_CHAPTER);
    const rel = stageReleaseError(content, last, opts.now);
    const chapterLock = !unlocked ? unlockLabel(d.feature, content) : rel || (s.campaign.cleared < last ? `Qua ải ${stageDef(last).label}` : '');
    const stages = c.stages.map((st): EliteStageView => {
      const full = eliteStage(`${c.chapter}-${st.at}`, d)!;
      const stars = s.campaign.eliteStars[full.id] ?? 0;
      const lock = eliteLock(s, full.id, content, opts.now);
      const open = lock === '';
      if (open && stars === 0 && next === null) next = full.id;
      return {
        id: full.id, chapter: c.chapter, at: st.at, full, stars, open, lock,
        canFight: open && tickets > 0, canSweep: unlocked && stars >= 3 && tickets > 0, hero: releasedShardHero(eliteShardHero(st, week), content, opts.now)
      };
    });
    const stars = stages.reduce((sum, x) => sum + x.stars, 0);
    return {
      chapter: c.chapter, def: c, open: chapterLock === '', lock: chapterLock, stars, maxStars: c.stages.length * 3, stages,
      chests: c.chests.map((ch, index) => {
        const claimed = s.campaign.eliteChests.includes(`${c.chapter}:${index}`);
        return { index, stars: ch.stars, reward: ch.reward, claimed, ready: !claimed && stars >= ch.stars };
      })
    };
  });
  return {
    unlocked, lock: unlocked ? '' : unlockLabel(d.feature, content), ticket: d.ticket, tickets,
    cap: content.items[d.ticket]?.cap ?? 0, day, week, chapters, next
  };
}


/** Tướng rơi mảnh chưa ra mắt lúc now thì ải không rơi mảnh tuần đó. */
const releasedShardHero = (hero: string | null, content: GameContent, now: number): string | null =>
  hero && heroReleased(content, hero, now) ? hero : null;

/** Tướng rơi mảnh của ải st lúc ctx.now (lịch xoay tuần), null khi không có hay chưa ra mắt. */
function weekHero(st: EliteStageDef, ctx: Ctx): string | null {
  return releasedShardHero(eliteShardHero(st, eliteWeek(dayKey(ctx.now, ctx.content.economy.daily), ctx.content.elite)), ctx.content, ctx.now);
}

/** Thưởng times lượt của ải: reward cố định mỗi lượt, mảnh tướng tuần theo shards (mỗi lượt một lần rng), nhân tăng rơi sự kiện. */
function eliteLoot(st: EliteStageDef, hero: string | null, times: number, ctx: Ctx): { reward: Reward; shards: number; boost: number } {
  const loot: Reward = [];
  let rolled = 0;
  for (let i = 0; i < times; i++) {
    loot.push(...st.reward.map(r => ({ item: r.item, qty: r.qty })));
    if (hero && ctx.rng.chance(st.shards.chance)) rolled += st.shards.qty;
  }
  const boost = eventDropMult(ctx.now, 'elite', ctx.content);
  const reward = boostReward(loot, boost);
  const shards = Math.floor(rolled * boost);
  if (hero && shards > 0) reward.push({ item: `manh_${hero}`, qty: shards });
  return { reward, shards, boost };
}

/** Trừ times vé (đã phát vé còn thiếu) rồi cộng thưởng. */
function payAndGrant(state: PlayerState, times: number, reward: Reward, ctx: Ctx) {
  const ticket = ctx.content.elite.ticket;
  const cost: Reward = [{ item: ticket, qty: times }];
  const paid = spend(state, cost, ctx);
  if (!paid) return { ok: false as const, error: `Không đủ vé (cần ${times}, có ${state.items[ticket] ?? 0})` };
  const merged = mergeReward(reward).filter(r => r.qty > 0);
  const granted = grant(paid, merged, ctx);
  if (!granted.ok) return { ok: false as const, error: granted.error };
  return { ok: true as const, state: granted.state, reward: merged, cost };
}

const withStars = (state: PlayerState, eliteStars: Record<string, number>): PlayerState => ({ ...state, campaign: { ...state.campaign, eliteStars } });

export function eliteWin(state: PlayerState, cmd: Extract<Command, { kind: 'elite_win' }>, ctx: Ctx) {
  const d = ctx.content.elite;
  const full = typeof cmd.elite === 'string' ? eliteStage(cmd.elite, d) : null;
  if (!full) return fail(`Không có ải Tinh Anh ${String(cmd.elite)}`);
  if (!isUnlocked(d.feature, state, ctx.content)) return fail(`Tinh Anh ${unlockLabel(d.feature, ctx.content).toLowerCase()}`);
  const lock = eliteLock(state, full.id, ctx.content, ctx.now);
  if (lock) return fail(`Ải Tinh Anh ${full.id} chưa mở: ${lock}`);
  if (typeof cmd.time !== 'number' || !Number.isFinite(cmd.time) || cmd.time < 0 || cmd.time > full.maxTime) {
    return fail(`Thời gian trận phải từ 0 đến ${full.maxTime} giây, nhận ${String(cmd.time)}`);
  }
  const team = state.lineups.campaign;
  if (team.length === 0) return fail('Đội chiến dịch trống');
  if (!isInt(cmd.fallen) || cmd.fallen < 0 || cmd.fallen > team.length) {
    return fail(`Số tướng gục phải là số nguyên từ 0 đến ${team.length}, nhận ${String(cmd.fallen)}`);
  }
  const base = refillTickets(state, ctx);
  const hit = eliteStarsOf(full.def, { time: cmd.time, fallen: cmd.fallen, heroes: team.map(s => s.heroId) });
  const stars = hit.filter(Boolean).length;
  const prev = base.campaign.eliteStars[full.id] ?? 0;
  const firstClear = prev <= 0;
  const hero = weekHero(full.def, ctx);
  const loot = eliteLoot(full.def, hero, 1, ctx);
  const reward = firstClear ? [...loot.reward, ...full.def.firstClear] : loot.reward;
  const done = payAndGrant(base, 1, reward, ctx);
  if (!done.ok) return fail(done.error);
  const best = Math.max(prev, stars);
  const next = best > prev ? withStars(done.state, { ...done.state.campaign.eliteStars, [full.id]: best }) : done.state;
  return ok(next, { reward: done.reward, cost: done.cost, meta: { stars, best, firstClear, hero: hero ?? '', shards: loot.shards, ...(loot.boost > 1 ? { boost: loot.boost } : {}) } });
}

export function eliteSweep(state: PlayerState, cmd: Extract<Command, { kind: 'elite_sweep' }>, ctx: Ctx) {
  const d = ctx.content.elite;
  const full = typeof cmd.elite === 'string' ? eliteStage(cmd.elite, d) : null;
  if (!full) return fail(`Không có ải Tinh Anh ${String(cmd.elite)}`);
  if (!isUnlocked(d.feature, state, ctx.content)) return fail(`Tinh Anh ${unlockLabel(d.feature, ctx.content).toLowerCase()}`);
  const vipLock = sweepLock(state, 'elite', ctx.content);
  if (vipLock) return fail(`Càn quét ${vipLock}`);
  if ((state.campaign.eliteStars[full.id] ?? 0) < 3) return fail(`Ải Tinh Anh ${full.id} chưa đạt 3 sao, chưa càn quét được`);
  const badCount = countError(cmd.count, 'lượt càn quét');
  if (badCount) return fail(badCount);
  const base = refillTickets(state, ctx);
  const have = base.items[d.ticket] ?? 0;
  if (cmd.count > have) return fail(`Không đủ vé (cần ${cmd.count}, có ${have})`);
  const hero = weekHero(full.def, ctx);
  const loot = eliteLoot(full.def, hero, cmd.count, ctx);
  const done = payAndGrant(base, cmd.count, loot.reward, ctx);
  if (!done.ok) return fail(done.error);
  return ok(done.state, { reward: done.reward, cost: done.cost, meta: { count: cmd.count, hero: hero ?? '', shards: loot.shards, ...(loot.boost > 1 ? { boost: loot.boost } : {}) } });
}

export function claimEliteChest(state: PlayerState, cmd: Extract<Command, { kind: 'claim_elite_chest' }>, ctx: Ctx) {
  const c = ctx.content.elite.chapters.find(x => x.chapter === cmd.chapter);
  if (!c) return fail(`Không có chương Tinh Anh ${String(cmd.chapter)}`);
  if (!isInt(cmd.index) || cmd.index < 0 || cmd.index >= c.chests.length) {
    return fail(`Chỉ số rương phải là số nguyên từ 0 đến ${c.chests.length - 1}, nhận ${String(cmd.index)}`);
  }
  const chest = c.chests[cmd.index]!;
  const key = `${c.chapter}:${cmd.index}`;
  if (state.campaign.eliteChests.includes(key)) return fail('Rương sao này đã nhận');
  const stars = c.stages.reduce((sum, st) => sum + (state.campaign.eliteStars[`${c.chapter}-${st.at}`] ?? 0), 0);
  if (stars < chest.stars) return fail(`Chưa đủ sao (cần ${chest.stars}, có ${stars})`);
  const granted = grant(state, chest.reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const next: PlayerState = { ...granted.state, campaign: { ...granted.state.campaign, eliteChests: [...granted.state.campaign.eliteChests, key] } };
  return ok(next, { reward: mergeReward(chest.reward), cost: [], meta: { chapter: c.chapter, index: cmd.index, stars } });
}

export function devSetElite(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_elite' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_set_elite chỉ chạy ở bản dev');
  const d = ctx.content.elite;
  const full = typeof cmd.elite === 'string' ? eliteStage(cmd.elite, d) : null;
  if (!full) return fail(`Không có ải Tinh Anh ${String(cmd.elite)}`);
  if (!isInt(cmd.stars) || cmd.stars < 0 || cmd.stars > 3) return fail(`Sao phải là số nguyên từ 0 đến 3, nhận ${String(cmd.stars)}`);
  const eliteStars = { ...state.campaign.eliteStars };
  const ids = eliteIdsOf(d);
  for (const id of ids.slice(0, ids.indexOf(full.id))) if (!(eliteStars[id]! > 0)) eliteStars[id] = 1;
  if (cmd.stars === 0) delete eliteStars[full.id];
  else eliteStars[full.id] = cmd.stars;
  return ok(withStars(state, eliteStars), { reward: [], cost: [], meta: { stars: cmd.stars } });
}
