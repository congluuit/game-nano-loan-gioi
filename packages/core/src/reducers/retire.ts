// Phòng Nhân Sự (số liệu ở @nxt/data retire.json): công dụng cho tướng R.
//   - retire_shards: phân rã mảnh riêng của tướng bậc retire.rarities ra retire.currency (perShard mỗi mảnh). Server nhận mọi mảnh
//     đang có; màn hình mặc định chỉ chọn mảnh thừa (retireExcess: phần vượt số mảnh còn cần để mở và lên đủ sao).
//   - retire_heroes: cho tướng nghỉ việc, bỏ khỏi sở hữu. Từ chối tướng đang dùng (retireBlock). Nhận tiền theo mảnh đã tiêu cho
//     mở tướng và lên sao, hoàn 100% tài nguyên cấp (resetRefund), thức tỉnh (progression.awaken.cost), Binh Khí (weaponResetHero);
//     trang bị về kho, trang phục đang mặc bỏ. Chiêu mộ lại thì là tướng mới (cấp 1, sao khởi điểm).
//   - claim_r_collection: thưởng sưu tầm một lần mỗi tướng lần đầu đủ sao tối đa, ghi ở codex.rFull (giữ kể cả khi tướng nghỉ).
// Lệnh tất định (không dùng ctx.rng), client chạy trước được; server chạy lại cùng reducer nên mọi kiểm tra ở đây.
import { mergeReward, retireData, retireRarity, retireShardYield } from '@nxt/data';
import type { Reward } from '@nxt/data';
import type { Rarity } from '@nxt/sim';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { HeroId, PlayerState } from '../state';
import { unequipHero } from './equipment';
import { heroAway, heroLineupKey } from './expedition';
import { friendsOf } from './friends';
import { grant } from './items';
import { mazeWeek } from './maze';
import { resetRefund, shardItem } from './progression';
import { inResonance } from './resonance';
import { weaponResetHero } from './weapon';
import { fail, isInt, ok } from './util';

const heroName = (content: GameContent, id: HeroId) => content.sim.heroes[id]?.name ?? id;

/** Tướng gacha (có trong heroOrder) thuộc bậc được phân rã. */
export function retireEligible(heroId: HeroId, content: GameContent): boolean {
  const def = content.sim.heroes[heroId];
  return !!def && content.heroOrder.includes(heroId) && retireRarity(def.rarity);
}

/** Tổng mảnh riêng đã tiêu để mở tướng và lên tới sao star (mảnh Vạn Năng thay vào cũng tính như mảnh riêng). */
export function shardsSpent(rarity: Rarity, star: number, content: GameContent): number {
  const p = content.progression;
  let total = p.unlockShards[rarity];
  const costs = p.starShards[rarity] ?? [];
  for (let s = p.starStart[rarity]; s < star; s++) total += costs[s - p.starStart[rarity]] ?? 0;
  return total;
}

/** Mảnh riêng còn cần để có tướng và lên đủ sao tối đa (0 khi đã đủ sao). */
export function shardsNeeded(state: PlayerState, heroId: HeroId, content: GameContent): number {
  const def = content.sim.heroes[heroId];
  if (!def) return 0;
  const r = def.rarity as Rarity;
  const full = shardsSpent(r, content.progression.starMax[r], content);
  const h = state.heroes[heroId];
  return Math.max(0, full - (h ? shardsSpent(r, h.star, content) : 0));
}

/** Mảnh riêng thừa của tướng: phần đang giữ vượt số còn cần để mở và lên đủ sao. */
export function retireExcess(state: PlayerState, heroId: HeroId, content: GameContent): number {
  const held = state.items[shardItem(heroId)] ?? 0;
  return Math.max(0, held - shardsNeeded(state, heroId, content));
}

/** Lý do không cho tướng nghỉ việc (null là cho được). */
export function retireBlock(state: PlayerState, heroId: HeroId, now: number, content: GameContent): string | null {
  const name = heroName(content, heroId);
  const h = state.heroes[heroId];
  if (!h) return `Chưa sở hữu ${name}`;
  if (!retireEligible(heroId, content)) return `${name} không phải tướng R, chưa cho nghỉ được`;
  if (heroLineupKey(state, heroId, content) !== null) return `${name} đang trong đội hình, gỡ ra trước`;
  if (heroAway(state, heroId)) return `${name} đang đi công tác`;
  if (inResonance(state, heroId, content)) return `${name} đang ở ô Cộng Hưởng`;
  if (friendsOf(state).helpers.includes(heroId)) return `${name} đang là tướng trợ giúp bạn bè`;
  const maze = state.maze;
  if (maze && !maze.ended && maze.week === mazeWeek(now, content) && maze.team[heroId]) return `${name} đang trong đội Mê Cung tuần này`;
  if (h.artifactLv > 0) return `${name} có Bảo Vật, không cho nghỉ được`;
  return null;
}

/** Tiền và tài nguyên hoàn khi tướng nghỉ việc (không kiểm chặn). */
export function retireHeroYield(state: PlayerState, heroId: HeroId, content: GameContent): { currency: number; refund: Reward } {
  const h = state.heroes[heroId];
  const def = content.sim.heroes[heroId];
  if (!h || !def) return { currency: 0, refund: [] };
  const p = content.progression;
  const currency = retireShardYield(shardsSpent(def.rarity as Rarity, h.star, content));
  const parts: Reward = [...resetRefund(h.level, p), ...weaponResetHero(h).refund];
  if (h.awakened) parts.push(...p.awaken.cost);
  return { currency, refund: mergeReward(parts) };
}

/** Tướng bậc R đủ sao tối đa chưa nhận thưởng sưu tầm. */
export function rCollectable(state: PlayerState, content: GameContent): HeroId[] {
  const got = new Set(rFullOf(state));
  return content.heroOrder.filter(id => {
    const h = state.heroes[id];
    const def = content.sim.heroes[id];
    return !!h && !!def && retireEligible(id, content) && h.star >= content.progression.starMax[def.rarity as Rarity] && !got.has(id);
  });
}

/** Tướng đã nhận thưởng sưu tầm (codex.rFull; thiếu hay sai kiểu là rỗng). */
export function rFullOf(state: PlayerState): string[] {
  const v = state.codex.rFull;
  return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
}

/** Một dòng của màn Phòng Nhân Sự. */
export interface RetireRow {
  heroId: HeroId;
  owned: boolean;
  star: number;
  maxStar: number;
  /** Mảnh riêng đang giữ, phần thừa phân rã được mà không ảnh hưởng lên sao. */
  shards: number;
  excess: number;
  /** Lý do không cho nghỉ (null là cho được; chưa sở hữu cũng có lý do). */
  block: string | null;
  /** Tiền nhận khi cho nghỉ (0 nếu chưa sở hữu). */
  heroYield: number;
  /** Đã nhận thưởng sưu tầm. */
  collected: boolean;
}

/** Mọi tướng bậc phân rã được (theo heroOrder) mà người chơi có hoặc có mảnh. */
export function retireView(state: PlayerState, now: number, content: GameContent): RetireRow[] {
  const got = new Set(rFullOf(state));
  const rows: RetireRow[] = [];
  for (const id of content.heroOrder) {
    if (!retireEligible(id, content)) continue;
    const h = state.heroes[id];
    const shards = state.items[shardItem(id)] ?? 0;
    if (!h && shards <= 0) continue;
    const r = content.sim.heroes[id]!.rarity as Rarity;
    rows.push({
      heroId: id, owned: !!h, star: h?.star ?? 0, maxStar: content.progression.starMax[r], shards,
      excess: retireExcess(state, id, content), block: retireBlock(state, id, now, content),
      heroYield: h ? retireHeroYield(state, id, content).currency : 0, collected: got.has(id)
    });
  }
  return rows;
}

const MAX_BATCH = 200;

export function retireShards(state: PlayerState, cmd: Extract<Command, { kind: 'retire_shards' }>, ctx: Ctx) {
  const { content } = ctx;
  const list = cmd.shards;
  if (!Array.isArray(list) || list.length === 0) return fail('Chưa chọn mảnh nào để phân rã');
  if (list.length > MAX_BATCH) return fail(`Mỗi lần phân rã tối đa ${MAX_BATCH} loại mảnh`);
  const seen = new Set<string>();
  let total = 0;
  const items = { ...state.items };
  const cost: Reward = [];
  for (const e of list) {
    if (!e || typeof e.heroId !== 'string') return fail('Mảnh phân rã không hợp lệ');
    if (seen.has(e.heroId)) return fail(`Mảnh ${heroName(content, e.heroId)} ghi hai lần`);
    seen.add(e.heroId);
    if (!retireEligible(e.heroId, content)) return fail(`Chỉ phân rã được mảnh tướng R, ${heroName(content, e.heroId)} thì không`);
    if (!isInt(e.qty) || e.qty <= 0) return fail(`Số mảnh ${heroName(content, e.heroId)} phải nguyên dương`);
    const item = shardItem(e.heroId);
    const have = items[item] ?? 0;
    if (e.qty > have) return fail(`Mảnh ${heroName(content, e.heroId)} chỉ có ${have}, cần ${e.qty}`);
    if (have === e.qty) delete items[item];
    else items[item] = have - e.qty;
    cost.push({ item, qty: e.qty });
    total += e.qty;
  }
  const reward: Reward = [{ item: retireData.currency, qty: retireShardYield(total) }];
  const granted = grant({ ...state, items }, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost, meta: { shards: total } });
}

export function retireHeroes(state: PlayerState, cmd: Extract<Command, { kind: 'retire_heroes' }>, ctx: Ctx) {
  const { content } = ctx;
  const ids = cmd.heroIds;
  if (!Array.isArray(ids) || ids.length === 0) return fail('Chưa chọn tướng nào');
  if (ids.length > MAX_BATCH) return fail(`Mỗi lần tối đa ${MAX_BATCH} tướng`);
  if (new Set(ids).size !== ids.length) return fail('Danh sách tướng bị trùng');
  let currency = 0;
  const parts: Reward = [];
  for (const id of ids) {
    if (typeof id !== 'string') return fail('Tướng không hợp lệ');
    const block = retireBlock(state, id, ctx.now, content);
    if (block) return fail(block);
    const y = retireHeroYield(state, id, content);
    currency += y.currency;
    parts.push(...y.refund);
  }
  let next = state;
  for (const id of ids) next = unequipHero(next, id);
  const heroes = { ...next.heroes };
  for (const id of ids) delete heroes[id];
  // Đội hình đã chặn ở retireBlock (mọi khóa đội qua heroLineupKey) nên không cần lọc lineups.
  next = { ...next, heroes };
  if (next.skins && ids.some(id => id in next.skins!.equipped)) {
    const equipped = { ...next.skins.equipped };
    for (const id of ids) delete equipped[id];
    next = { ...next, skins: { ...next.skins, equipped } };
  }
  const reward = mergeReward([{ item: retireData.currency, qty: currency }, ...parts]);
  const granted = grant(next, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost: [], meta: { heroes: ids.length, currency } });
}

export function claimRCollection(state: PlayerState, _cmd: Extract<Command, { kind: 'claim_r_collection' }>, ctx: Ctx) {
  const ids = rCollectable(state, ctx.content);
  if (ids.length === 0) return fail('Chưa có tướng R nào đủ sao chờ nhận thưởng');
  const reward = mergeReward(ids.flatMap(() => retireData.collection.reward));
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const next: PlayerState = { ...granted.state, codex: { ...granted.state.codex, rFull: [...rFullOf(state), ...ids] } };
  return ok(next, { reward, cost: [], meta: { heroes: ids.length } });
}
