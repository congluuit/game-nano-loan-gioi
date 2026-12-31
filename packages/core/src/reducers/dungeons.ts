// Phó bản tài nguyên: Kho Bạc, Lò Luyện, Lò Rèn; quy ước ở dungeons.ts của @nxt/data.
//   - dungeonView: trạng thái cho màn Phó bản (mở khóa, vé, từng bậc mở, thắng, đánh được, càn quét được, giá mua vé).
//     Số vé đã gồm phần phát mỗi ngày còn thiếu (refillAt của tickets.ts), khớp với số lệnh dùng.
//   - dungeon_win, dungeon_sweep, dev_set_dungeon: lệnh. Thưởng mỗi lần qua dungeonLoot (reward, drops theo ctx.rng, equips
//     qua rollEquip nguồn 'dungeon'; kho đầy thì trang bị đổi ra phần phân rã như treo máy).
//   - Sự kiện có boost drop target dungeon (Tuần Rương): vật phẩm thưởng (reward, drops) nhân eventDropMult, làm tròn
//     xuống; trang bị và phần phân rã khi kho đầy không nhân. meta boost là hệ số khi lớn hơn 1.
// Thứ tự gọi rng mỗi lần thưởng: mỗi dòng drops một lần rng.chance theo thứ tự dữ liệu, rồi equips.count lần rollEquip.
// Càn quét count lượt gọi lần lượt từng lượt như vậy, gom món rồi cất vào kho một lần (tràn thì phân rã).
import { mergeReward, stageDef } from '@nxt/data';
import type { DungeonDef, DungeonTierDef, ItemId, Reward, RewardEntry } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { rollEquip } from '../equipment/generate';
import type { EquipState, PlayerState } from '../state';
import { isUnlocked, unlockLabel, unlockStage } from '../unlocks';
import { sweepLock } from './entitlements';
import { addEquips, dismantleValue } from './equipment';
import { boostReward, eventDropMult } from './events';
import { grant, spend } from './items';
import { refillAt, refillTickets, ticketBuyCost } from './tickets';
import { countError, fail, isInt, ok } from './util';

export interface DungeonTierView {
  tier: number;
  def: DungeonTierDef;
  /** Đã qua bậc trước và đủ ải (campaign.cleared >= def.stage). */
  open: boolean;
  /** Đã thắng (tier <= topTier). */
  cleared: boolean;
  /** Mở và còn vé. */
  canFight: boolean;
  /** Đã thắng và còn vé. */
  canSweep: boolean;
  /** Lý do khóa để UI hiện ("Qua ải 2-15", "Thắng bậc 3 trước"); rỗng khi mở. */
  lock: string;
}

export interface DungeonView {
  def: DungeonDef;
  /** Tính năng của phó bản đã mở (unlocks.json). */
  unlocked: boolean;
  ticket: ItemId;
  /** Số vé đang có (state.items). */
  tickets: number;
  topTier: number;
  tiers: DungeonTierView[];
  /** Giá mua vé lần kế (ticketBuyCost của tickets.ts); null là hết lượt mua trong ngày. */
  buyCost: RewardEntry | null;
  buyLeft: number;
}

/** Lý do bậc tier khóa (rỗng khi mở): chưa tới ải của bậc (hay ải mở tính năng nếu cao hơn), rồi chưa thắng bậc trước. */
export function tierLock(state: PlayerState, def: DungeonDef, tier: number, content: GameContent): string {
  const need = Math.max(def.tiers[tier - 1]!.stage, unlockStage(def.feature, content));
  if (state.campaign.cleared < need) return `Qua ải ${stageDef(need).label}`;
  const topTier = state.dungeons[def.id]?.topTier ?? 0;
  if (tier > topTier + 1) return `Thắng bậc ${tier - 1} trước`;
  return '';
}

/** Trạng thái phó bản id lúc now (null nếu không có phó bản đó). Hàm thuần. */
export function dungeonView(state: PlayerState, id: string, opts: { now: number; content: GameContent }): DungeonView | null {
  const def = opts.content.dungeons.dungeons.find(d => d.id === id);
  if (!def) return null;
  const s = refillAt(state, opts.now, opts.content);
  const unlocked = isUnlocked(def.feature, s, opts.content);
  const topTier = s.dungeons[id]?.topTier ?? 0;
  const tickets = s.items[def.ticket] ?? 0;
  const buy = ticketBuyCost(s, def.ticket, opts);
  return {
    def, unlocked, ticket: def.ticket, tickets, topTier,
    tiers: def.tiers.map((t, i) => {
      const tier = i + 1;
      const lock = tierLock(s, def, tier, opts.content);
      const open = lock === '';
      const cleared = tier <= topTier;
      return { tier, def: t, open, cleared, canFight: open && tickets > 0, canSweep: unlocked && cleared && tickets > 0, lock };
    }),
    buyCost: buy.cost, buyLeft: buy.left
  };
}

/** Thưởng một lần thắng (hay một lượt càn quét) của bậc t: reward cố định, drops theo chance, món trang bị chưa cất. */
function dungeonLoot(t: DungeonTierDef, ctx: Ctx): { reward: Reward; drops: EquipState[] } {
  const reward: Reward = t.reward.map(r => ({ item: r.item, qty: r.qty }));
  for (const d of t.drops ?? []) if (ctx.rng.chance(d.chance)) reward.push({ item: d.item, qty: d.qty });
  const drops: EquipState[] = [];
  for (let i = 0; i < (t.equips?.count ?? 0); i++) drops.push(rollEquip({ tier: t.equips!.tier, source: 'dungeon' }, ctx));
  return { reward, drops };
}

/** Trừ times vé rồi trao times lần thưởng của bậc: món cất vào kho, tràn thì đổi ra phần phân rã. */
function payAndLoot(state: PlayerState, def: DungeonDef, t: DungeonTierDef, times: number, ctx: Ctx) {
  const cost: Reward = [{ item: def.ticket, qty: times }];
  const paid = spend(state, cost, ctx);
  if (!paid) return { ok: false as const, error: `Không đủ vé (cần ${times}, có ${state.items[def.ticket] ?? 0})` };
  const loot: Reward = [];
  const drops: EquipState[] = [];
  for (let i = 0; i < times; i++) {
    const one = dungeonLoot(t, ctx);
    loot.push(...one.reward);
    drops.push(...one.drops);
  }
  const boost = eventDropMult(ctx.now, 'dungeon', ctx.content);
  const reward = boostReward(mergeReward(loot), boost);
  let base = paid;
  let ids: string[] = [];
  let overflow = 0;
  if (drops.length > 0) {
    const added = addEquips(paid, drops);
    base = added.state;
    ids = added.ids;
    overflow = added.overflow.length;
    for (const eq of added.overflow) reward.push(...dismantleValue(eq, ctx.content.equipment));
  }
  const merged = mergeReward(reward).filter(r => r.qty > 0);
  const granted = grant(base, merged, ctx);
  if (!granted.ok) return { ok: false as const, error: granted.error };
  return { ok: true as const, state: granted.state, reward: merged, cost, ids, overflow, hasDrops: drops.length > 0, boost };
}

/** Kiểm tra chung: phó bản có, bậc nguyên trong khoảng, tính năng mở. Trả def và bậc hoặc lỗi. */
export function findTier(state: PlayerState, dungeon: unknown, tier: unknown, ctx: Ctx) {
  const def = ctx.content.dungeons.dungeons.find(d => d.id === dungeon);
  if (!def) return { ok: false as const, error: `Không có phó bản ${String(dungeon)}` };
  if (!isInt(tier) || tier < 1 || tier > def.tiers.length) return { ok: false as const, error: `Bậc phải là số nguyên từ 1 đến ${def.tiers.length}, nhận ${String(tier)}` };
  if (!isUnlocked(def.feature, state, ctx.content)) return { ok: false as const, error: `Phó bản ${unlockLabel(def.feature, ctx.content).toLowerCase()}` };
  return { ok: true as const, def, t: def.tiers[tier - 1]!, tier };
}

export function dungeonWin(state: PlayerState, cmd: Extract<Command, { kind: 'dungeon_win' }>, ctx: Ctx) {
  const found = findTier(state, cmd.dungeon, cmd.tier, ctx);
  if (!found.ok) return fail(found.error);
  const { def, t, tier } = found;
  const lock = tierLock(state, def, tier, ctx.content);
  if (lock) return fail(`Bậc ${tier} chưa mở: ${lock}`);
  const base = refillTickets(state, ctx);
  const done = payAndLoot(base, def, t, 1, ctx);
  if (!done.ok) return fail(done.error);
  const topTier = base.dungeons[def.id]?.topTier ?? 0;
  const firstClear = tier > topTier;
  const next: PlayerState = firstClear ? { ...done.state, dungeons: { ...done.state.dungeons, [def.id]: { topTier: tier } } } : done.state;
  const meta = { firstClear, topTier: Math.max(topTier, tier), ...(done.hasDrops ? { overflow: done.overflow } : {}), ...(done.boost > 1 ? { boost: done.boost } : {}) };
  return ok(next, { reward: done.reward, cost: done.cost, ...(done.ids.length > 0 ? { equips: done.ids } : {}), meta });
}

export function dungeonSweep(state: PlayerState, cmd: Extract<Command, { kind: 'dungeon_sweep' }>, ctx: Ctx) {
  const found = findTier(state, cmd.dungeon, cmd.tier, ctx);
  if (!found.ok) return fail(found.error);
  const { def, t, tier } = found;
  const vipLock = sweepLock(state, 'dungeon', ctx.content);
  if (vipLock) return fail(`Càn quét ${vipLock}`);
  if (tier > (state.dungeons[def.id]?.topTier ?? 0)) return fail(`Bậc ${tier} chưa thắng, chưa càn quét được`);
  const base = refillTickets(state, ctx);
  const have = base.items[def.ticket] ?? 0;
  const badCount = countError(cmd.count, 'lượt càn quét');
  if (badCount) return fail(badCount);
  if (cmd.count > have) return fail(`Không đủ vé (cần ${cmd.count}, có ${have})`);
  const done = payAndLoot(base, def, t, cmd.count, ctx);
  if (!done.ok) return fail(done.error);
  const meta = { count: cmd.count, ...(done.hasDrops ? { overflow: done.overflow } : {}), ...(done.boost > 1 ? { boost: done.boost } : {}) };
  return ok(done.state, { reward: done.reward, cost: done.cost, ...(done.ids.length > 0 ? { equips: done.ids } : {}), meta });
}

export function devSetDungeon(state: PlayerState, cmd: Extract<Command, { kind: 'dev_set_dungeon' }>, ctx: Ctx) {
  if (!ctx.dev) return fail('Lệnh dev_set_dungeon chỉ chạy ở bản dev');
  const def = ctx.content.dungeons.dungeons.find(d => d.id === cmd.dungeon);
  if (!def) return fail(`Không có phó bản ${String(cmd.dungeon)}`);
  if (!isInt(cmd.topTier) || cmd.topTier < 0 || cmd.topTier > def.tiers.length) {
    return fail(`Bậc phải là số nguyên từ 0 đến ${def.tiers.length}, nhận ${String(cmd.topTier)}`);
  }
  const next: PlayerState = { ...state, dungeons: { ...state.dungeons, [def.id]: { topTier: cmd.topTier } } };
  return ok(next, { reward: [], cost: [], meta: { topTier: cmd.topTier } });
}
