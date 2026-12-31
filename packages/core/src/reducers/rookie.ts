// Banner tân thủ (số liệu ở @nxt/data banners.json rookie). Một lần mỗi tài khoản.
//   - rookie_roll: lần đầu trả rookie.cost (cần Chiêu Mộ đã mở); quay count tướng theo hồ và tỷ lệ banner base (bỏ tướng giới hạn,
//     tướng chưa ra mắt, không UR), mỗi kết quả có ít nhất minSsr SSR và minSr SR trở lên (lượt cuối nâng bậc khi thiếu). Kết quả
//     giữ ở state.rookie.pending, chưa nhận. Các lần sau là quay lại miễn phí, thay pending, tới khi đủ rolls lần; lần thứ rolls tự
//     chốt luôn (như rookie_lock). Quay bằng ctx.rng nên lệnh nằm trong SERVER_RESOLVED.
//   - rookie_lock: nhận pending như gacha (tướng mới vào đội, trùng ra mảnh dupeShards), đặt done. Không đụng pity, Ước Nguyện,
//     lịch sử banner thường.
// result.gacha của cả hai lệnh là danh sách lượt để màn Chiêu Mộ hiện như quay thường (isNew, shards tính theo kho lúc đó).
import type { Rarity } from '@nxt/sim';
import { mergeReward } from '@nxt/data';
import type { Reward, RookieBannerDef } from '@nxt/data';
import type { ApplyResult, Command, GachaPull } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { heroReleased } from '../release';
import type { HeroId, PlayerState, RookieState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { receiveHero } from './gacha';
import { grant, spend } from './items';
import { shardItem } from './progression';
import { fail, ok } from './util';

const EMPTY: RookieState = { rolls: 0, pending: null, done: false };

export function rookieState(state: PlayerState): RookieState {
  return state.rookie ?? EMPTY;
}

export interface RookieView {
  def: RookieBannerDef;
  /** Banner còn mở (chưa chốt). */
  open: boolean;
  rolls: number;
  /** Lần quay lại miễn phí còn lại. */
  rerollsLeft: number;
  pending: { heroId: HeroId; rarity: Rarity }[] | null;
}

export function rookieView(state: PlayerState, content: GameContent): RookieView | null {
  const def = content.gacha.rookie;
  if (!def) return null;
  const r = rookieState(state);
  return {
    def, open: !r.done, rolls: r.rolls, rerollsLeft: Math.max(0, def.rolls - r.rolls),
    pending: r.pending ? r.pending.map(heroId => ({ heroId, rarity: content.sim.heroes[heroId]?.rarity ?? 'R' })) : null
  };
}

/** Hồ tướng theo bậc của banner tân thủ lúc now. */
export function rookiePools(def: RookieBannerDef, content: GameContent, now: number): Record<'R' | 'SR' | 'SSR', HeroId[]> {
  const out: Record<'R' | 'SR' | 'SSR', HeroId[]> = { R: [], SR: [], SSR: [] };
  // Chỉ tướng chơi được (heroOrder), không lấy quái, boss trong sim.heroes.
  for (const id of content.heroOrder) {
    const h = content.sim.heroes[id];
    if (!h) continue;
    if (h.rarity === 'UR' || content.gacha.limitedOnly.includes(id) || !heroReleased(content, id, now)) continue;
    if (h.rarity === 'R' || h.rarity === 'SR' || h.rarity === 'SSR') out[h.rarity].push(id);
  }
  for (const k of ['R', 'SR', 'SSR'] as const) out[k].sort();
  return out;
}

/** Một kết quả quay: count tướng, bảo đảm minSsr, minSr. */
function rollOnce(def: RookieBannerDef, ctx: Ctx): HeroId[] | null {
  const base = ctx.content.gacha.banners.find(b => b.id === def.base);
  if (!base) return null;
  const pools = rookiePools(def, ctx.content, ctx.now);
  if (!pools.R.length || !pools.SR.length || !pools.SSR.length) return null;
  const total = base.rates.R + base.rates.SR + base.rates.SSR;
  const rarities: ('R' | 'SR' | 'SSR')[] = [];
  for (let i = 0; i < def.count; i++) {
    const r = ctx.rng.next() * total;
    rarities.push(r < base.rates.SSR ? 'SSR' : r < base.rates.SSR + base.rates.SR ? 'SR' : 'R');
  }
  // Nâng bậc từ cuối lên khi thiếu SSR, rồi thiếu SR (không hạ SSR đã có).
  const need = (k: 'SSR' | 'SR', n: number) => {
    const has = () => rarities.filter(x => (k === 'SSR' ? x === 'SSR' : x !== 'R')).length;
    for (let i = rarities.length - 1; i >= 0 && has() < n; i--) {
      if (k === 'SSR' && rarities[i] !== 'SSR') rarities[i] = 'SSR';
      else if (k === 'SR' && rarities[i] === 'R') rarities[i] = 'SR';
    }
  };
  need('SSR', def.minSsr);
  need('SR', def.minSr + def.minSsr);
  return rarities.map(k => pools[k][ctx.rng.int(pools[k].length)]!);
}

/** Nhận một kết quả: tướng mới vào kho, trùng ra mảnh. */
function receive(state: PlayerState, list: HeroId[], ctx: Ctx): { state: PlayerState; reward: Reward; pulls: GachaPull[] } | { error: string } {
  const heroes = { ...state.heroes };
  const pulls: GachaPull[] = [];
  for (const heroId of list) {
    const rarity = ctx.content.sim.heroes[heroId]?.rarity ?? 'R';
    const got = receiveHero(heroes, heroId, rarity, ctx);
    pulls.push({ heroId, rarity, isNew: got.isNew, shards: got.shards, featured: false });
  }
  const reward = mergeReward(pulls.filter(x => x.shards > 0).map(x => ({ item: shardItem(x.heroId), qty: x.shards })));
  const g = grant({ ...state, heroes }, reward, ctx);
  if (!g.ok) return { error: g.error };
  return { state: g.state, reward, pulls };
}

/** Lượt hiện (chưa nhận): isNew theo kho lúc này để màn kết quả hiện đúng nhãn Mới. */
function preview(state: PlayerState, list: HeroId[], ctx: Ctx): GachaPull[] {
  const seen = new Set(Object.keys(state.heroes));
  return list.map(heroId => {
    const rarity = ctx.content.sim.heroes[heroId]?.rarity ?? 'R';
    const isNew = !seen.has(heroId);
    seen.add(heroId);
    return { heroId, rarity, isNew, shards: isNew ? 0 : ctx.content.gacha.dupeShards[rarity], featured: false };
  });
}

function lockIn(state: PlayerState, r: RookieState, list: HeroId[], ctx: Ctx, cost: Reward, rolled: boolean): ApplyResult {
  const got = receive(state, list, ctx);
  if ('error' in got) return fail(got.error);
  const next: PlayerState = { ...got.state, rookie: { rolls: r.rolls, pending: null, done: true } };
  return ok(next, { reward: got.reward, cost, gacha: got.pulls, meta: { locked: true, rolls: r.rolls, rolled } });
}

export function rookieRoll(state: PlayerState, _cmd: Extract<Command, { kind: 'rookie_roll' }>, ctx: Ctx): ApplyResult {
  const def = ctx.content.gacha.rookie;
  if (!def) return fail('Không có banner tân thủ');
  if (!isUnlocked('summon', state, ctx.content)) return fail(`Chiêu Mộ ${unlockLabel('summon', ctx.content).toLowerCase()}`);
  const r = rookieState(state);
  if (r.done) return fail('Banner tân thủ đã chốt rồi, mỗi tài khoản chỉ một lần');
  if (r.rolls >= def.rolls) return fail('Hết lượt quay lại, chốt kết quả đi sếp');
  let s: PlayerState = state;
  let cost: Reward = [];
  if (r.rolls === 0) {
    cost = def.cost.map(c => ({ item: c.item, qty: c.qty }));
    const paid = spend(state, cost, ctx);
    if (!paid) return fail(`Không đủ ${cost.map(c => `${ctx.content.items[c.item]?.name ?? c.item} (cần ${c.qty})`).join(', ')}`);
    s = paid;
  }
  const list = rollOnce(def, ctx);
  if (!list) return fail('Banner tân thủ chưa đủ tướng để quay');
  const rolled: RookieState = { rolls: r.rolls + 1, pending: list, done: false };
  if (rolled.rolls >= def.rolls) return lockIn(s, rolled, list, ctx, cost, true);
  return ok({ ...s, rookie: rolled }, { reward: [], cost, gacha: preview(s, list, ctx), meta: { locked: false, rolls: rolled.rolls, rerollsLeft: def.rolls - rolled.rolls } });
}

export function rookieLock(state: PlayerState, _cmd: Extract<Command, { kind: 'rookie_lock' }>, ctx: Ctx): ApplyResult {
  const r = rookieState(state);
  if (r.done) return fail('Banner tân thủ đã chốt rồi');
  if (!r.pending?.length) return fail('Chưa quay banner tân thủ');
  return lockIn(state, r, r.pending, ctx, [], false);
}

export function devRookie(state: PlayerState, _cmd: Extract<Command, { kind: 'dev_rookie' }>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_rookie chỉ chạy ở bản dev');
  const next = { ...state };
  delete next.rookie;
  return ok(next, { reward: [], cost: [] });
}
