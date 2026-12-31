// Quyền lợi và Pass Mùa (số liệu ở @nxt/data monetize.ts: products.json, vip.json, pass.json).
//   - Mọi gói đi qua grant_product: chỉ chạy khi ctx.purchase(product) xác nhận đã trả (client dev giả lập nối cổng thật,
//     server kiểm biên lai). Kiểm gói mở, còn lượt, quyền lợi chưa có trước rồi mới hỏi ctx.purchase.
//   - Giới hạn lượt theo kỳ (purchases[id].period): ngày, tuần, tháng theo ngày game (dayKey, weekKey, tháng của dayKey), mùa theo
//     passSeasonAt, life là trọn đời. Kỳ lưu lệch kỳ hiện tại thì lượt đếm lại từ 0; total đếm trọn đời (firstDouble lần đầu).
//   - Điểm VIP là vật phẩm vip_exp (price x vipPerVnd, làm tròn xuống); cấp VIP là vipLevelOf(items.vip_exp).
//   - Nạp Đầu: tổng nạp (paid) từ firstTopup.minPrice (theo nhóm first_topup_price ở ctx.ext.experiments) thì firstTopup sang 1. Quà chia ba mốc: claim_first_topup { tier }
//     mốc 0 nhận tướng (đã có thì heroShards mảnh) và ghi ngày game, mốc 1, 2 mở sau 1, 2 ngày game; đủ ba mốc thì firstTopup về 2.
//   - Thẻ Tháng: monthlyCardUntil cộng days ngày từ max(now, hạn cũ); kim cương ngày mỗi ngày game một lần (monthlyDay).
//   - Pass: điểm pass cộng từ sự kiện activity_gained (trackPass, apply gọi sau trackEventPoints), tối đa levels x expPerLevel;
//     nhánh của mùa cũ đọc như rỗng (passOf), ghi thì dựng lại cho mùa hiện tại.
//   - Pass theo chủ đề: mùa pass k là mùa nội dung k, chủ đề seasonThemeOf(k, content.season) (có đè admin). Ô themed
//     của pass.json trao mảnh riêng của tướng passThemePick chọn trong heroes của chủ đề: tướng đầu danh sách chưa sở hữu, có đủ
//     thì tướng ít sao nhất (bằng sao thì theo thứ tự danh sách). Pass_claim có pick (tướng trong chủ đề) thì dùng tướng
//     đó, không có thì tự chọn; chọn tính từ state trước khi trao nên view và lệnh nhận cùng một tướng. Chủ đề không có tướng hợp lệ thì ô gốc (dự phòng).
//   - trang phục (reducers/skin.ts): gói kind skin đã có skin (mua rồi hay có từ nguồn khác) thì từ chối; pass_claim nhận
//     cấp cuối nhánh trả phí của mùa có skin (passSkinOf) thì thêm 1 vật phẩm skin, đã có rồi thì quà dự phòng passFallback.
//   - Treo máy đọc idleBonusHours, quickExtraOf ở đây (reducers/idle.ts); Bỏ Quảng Cáo (noAds) làm claim_idle tự nhân đôi.
import {
  contentSeasonAt, mergeReward, passLevelOf, passSeasonAt, passSeasonRange, passSlotReward, passThemedSlot, seasonThemeInfo, seasonThemeOf,
  sweepData, sweepVip, vipLevelOf, vipPerksOf
} from '@nxt/data';
import type { PassData, PassTrack, ProductDef, PurchasePeriod, Reward, SeasonTheme, SeasonThemeInfo, ShardRarity, SweepKind, VipPerks } from '@nxt/data';
import type { ApplyResult, Command, GachaPull } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { firstTopupMinPrice } from '../net-experiments';
import type { GameEvent } from '../events';
import { freshState } from '../migrate';
import type { EntitlementsState, PassState, PlayerState } from '../state';
import { productReleased, productReleaseError, skinReleased } from '../release';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { receiveHero } from './gacha';
import { GEM_ITEM } from './hero';
import { grant } from './items';
import { shardItem, weekKey } from './progression';
import { passSkinSlot, skinOfProduct, skinOwned } from './skin';
import type { PassSkinSlot } from './skin';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;
type ViewCtx = Pick<Ctx, 'now' | 'content' | 'ext'>;

const DAY_MS = 24 * 3600 * 1000;
const VIP_ITEM = 'vip_exp';

/** Cấp VIP hiện tại (0 là chưa). */
export function vipLevel(state: PlayerState, content: GameContent): number {
  return vipLevelOf(state.items['vip_exp'] ?? 0, content.vip);
}

/** Quyền lợi VIP cộng dồn tới cấp hiện tại. */
export function vipPerks(state: PlayerState, content: GameContent): Required<VipPerks> {
  return vipPerksOf(vipLevel(state, content), content.vip);
}

/**
 * Cấp VIP mở càn quét loại kind (sweep.json của @nxt/data). Lý do khóa cho UI và reducer,
 * rỗng là đã mở. Mọi lệnh càn quét gọi trước khi kiểm điều kiện riêng của nó.
 */
export function sweepLock(state: PlayerState, kind: SweepKind, content: GameContent): string {
  const need = sweepVip(kind);
  return need > 0 && vipLevel(state, content) < need ? `Mở ở VIP ${need}` : '';
}

/** Lý do khóa bảng Việc hôm nay (sweep.json dailyVip), rỗng là đã mở. */
export function dailyTasksLock(state: PlayerState, content: GameContent): string {
  const need = sweepData.dailyVip;
  return need > 0 && vipLevel(state, content) < need ? `Mở ở VIP ${need}` : '';
}

/** Thẻ Tháng còn hạn tại now. */
export function monthlyActive(state: PlayerState, now: number): boolean {
  return state.entitlements.monthlyCardUntil > now;
}

/** Nhánh pass của mùa hiện tại (mùa cũ đọc như rỗng). */
export function passOf(state: PlayerState, now: number, content: GameContent): PassState {
  const season = passSeasonAt(now, content.pass);
  const p = state.entitlements.pass;
  return p.season === season ? p : { season, premium: false, exp: 0, free: [], paid: [] };
}

/**
 * Khóa tốc độ và Bỏ qua ở màn trận (speed-gating): x2 khi đã qua vip.gate.speed2Stage hoặc VIP có speed2, x3 khi qua speed3Stage
 * hoặc VIP có speed3, Bỏ qua khi trận này đã thắng một lần (beaten, BattleScreen tính theo chế độ) hoặc VIP có skip.
 * Lý do khóa là chữ text/monetize.vi.json gate (UI tự lấy).
 */
export interface BattleGate { max: 1 | 2 | 3; skip: boolean; vip: number }
export function battleGate(state: PlayerState, content: GameContent, beaten: boolean): BattleGate {
  const perks = vipPerks(state, content);
  const cleared = state.campaign.cleared;
  const g = content.vip.gate;
  const max: 1 | 2 | 3 = perks.speed3 || cleared >= g.speed3Stage ? 3 : perks.speed2 || cleared >= g.speed2Stage ? 2 : 1;
  return { max, skip: beaten || perks.skip, vip: vipLevel(state, content) };
}

/** Giờ cộng thêm vào trần treo máy: Thẻ Tháng còn hạn (monthlyCard.idleHours) và VIP (idleHours cộng dồn). */
export function idleBonusHours(state: PlayerState, now: number, content: GameContent): number {
  return (monthlyActive(state, now) ? content.products.monthlyCard.idleHours : 0) + vipPerks(state, content).idleHours;
}

/** Lượt nhận nhanh thêm mỗi ngày: Thẻ Tháng còn hạn (monthlyCard.quickExtra) và VIP (quickExtra cộng dồn). */
export function quickExtraOf(state: PlayerState, now: number, content: GameContent): number {
  return (monthlyActive(state, now) ? content.products.monthlyCard.quickExtra : 0) + vipPerks(state, content).quickExtra;
}

// Gói nạp

/** Khóa kỳ của now cho giới hạn per: ngày, tuần, tháng game, mùa pass, hay 'life'. */
export function purchasePeriodKey(per: PurchasePeriod, now: number, content: GameContent): string {
  const daily = content.economy.daily;
  switch (per) {
    case 'day': return dayKey(now, daily);
    case 'week': return weekKey(now, daily);
    case 'month': return dayKey(now, daily).slice(0, 7);
    case 'season': return `s${passSeasonAt(now, content.pass)}`;
    case 'life': return 'life';
  }
}

/** Lượt đã mua gói def trong kỳ hiện tại (gói không giới hạn đếm theo trọn đời). */
function boughtInPeriod(state: PlayerState, def: ProductDef, now: number, content: GameContent): number {
  const rec = state.entitlements.purchases[def.id];
  if (!rec) return 0;
  if (!def.limit) return rec.n;
  return rec.period === purchasePeriodKey(def.limit.per, now, content) ? rec.n : 0;
}

/** Lý do không mua được gói def bây giờ (rỗng là mua được). */
function productBlock(state: PlayerState, def: ProductDef, now: number, content: GameContent): string {
  // Gói, skin chưa tới ngày mở bán.
  const unreleased = productReleaseError(content, def, now);
  if (unreleased) return unreleased;
  if (def.feature && !isUnlocked(def.feature, state, content)) return unlockLabel(def.feature, content);
  if (def.limit && boughtInPeriod(state, def, now, content) >= def.limit.n) {
    return def.limit.per === 'life' ? 'Đã mua rồi' : def.limit.per === 'season' ? 'Hết lượt mua mùa này' : 'Hết lượt mua kỳ này';
  }
  if (def.kind === 'skin') {
    const skin = skinOfProduct(def.id);
    if (skin && skinOwned(state, skin.id)) return 'Đã có trang phục này';
  }
  const e = state.entitlements;
  switch (def.entitlement) {
    case 'growth_fund': return e.growthFund ? 'Đã có Quỹ Trưởng Thành' : '';
    case 'no_ads': return e.noAds ? 'Đã bỏ quảng cáo' : '';
    case 'pass':
    case 'pass_plus': {
      const p = passOf(state, now, content);
      if (p.season < 1) return 'Pass Mùa chưa bắt đầu';
      return p.premium ? 'Đã có Pass mùa này' : '';
    }
    default: return '';
  }
}

/** Ô skin Pass của skin chưa tới ngày bán thì không có (ô cấp cuối chỉ có thưởng gốc). */
const releasedPassSkin = (slot: PassSkinSlot | undefined, content: GameContent, now: number): PassSkinSlot | undefined =>
  slot && skinReleased(content, slot.def.id, now) ? slot : undefined;

/** Thưởng nhận ngay của gói: grants, gói firstDouble lần mua đầu nhân đôi phần kim cương. */
function productGrants(def: ProductDef, first: boolean): Reward {
  const double = first && !!def.firstDouble;
  return mergeReward(def.grants.map(x => (double && x.item === GEM_ITEM ? { item: x.item, qty: x.qty * 2 } : x)));
}

/** Nhánh pass mùa hiện tại để ghi (mùa cũ dựng lại rỗng). */
function passForWrite(state: PlayerState, now: number, content: GameContent): PassState {
  const p = passOf(state, now, content);
  return { ...p, free: [...p.free], paid: [...p.paid] };
}

const passMaxExp = (d: PassData) => d.levels * d.expPerLevel;

export function grantProduct(state: PlayerState, cmd: Cmd<'grant_product'>, ctx: Ctx): ApplyResult {
  const c = ctx.content;
  const def = c.products.products.find(p => p.id === cmd.product);
  if (!def) return fail(`Không có gói ${String(cmd.product)}`);
  const block = productBlock(state, def, ctx.now, c);
  if (block) return fail(block);
  if (!ctx.purchase?.(def.id)) return fail('Chưa thanh toán xong');

  const e = state.entitlements;
  const rec = e.purchases[def.id];
  const first = (rec?.total ?? 0) === 0;
  const vip = Math.max(0, Math.floor(def.price * c.products.vipPerVnd));
  const reward = mergeReward([...productGrants(def, first), ...(vip > 0 ? [{ item: VIP_ITEM, qty: vip }] : [])]);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);

  const period = def.limit ? purchasePeriodKey(def.limit.per, ctx.now, c) : 'life';
  const n = (rec && rec.period === period ? rec.n : 0) + 1;
  const paid = e.paid + def.price;
  const next: EntitlementsState = {
    ...e,
    paid,
    firstTopup: e.firstTopup === 0 && paid >= firstTopupMinPrice(c, ctx.ext?.experiments) ? 1 : e.firstTopup,
    purchases: { ...e.purchases, [def.id]: { period, n, total: (rec?.total ?? 0) + 1 } }
  };
  switch (def.entitlement) {
    case 'monthly_card':
      next.monthlyCardUntil = Math.max(ctx.now, e.monthlyCardUntil) + c.products.monthlyCard.days * DAY_MS;
      break;
    case 'growth_fund':
      next.growthFund = true;
      break;
    case 'no_ads':
      next.noAds = true;
      break;
    case 'pass':
    case 'pass_plus': {
      const p = passForWrite(state, ctx.now, c);
      const plus = def.entitlement === 'pass_plus' ? c.pass.plusLevels * c.pass.expPerLevel : 0;
      next.pass = { ...p, premium: true, exp: Math.min(passMaxExp(c.pass), p.exp + plus) };
      break;
    }
    default:
      break;
  }
  const meta = { product: def.id, price: def.price, vip, first, firstTopup: next.firstTopup === 1 && e.firstTopup === 0 };
  // Tích Nạp: chỉ server (ctx.system, đường grantPurchase của PlayerActor) phát topup_gems.
  const topup = ctx.system ? Math.floor(def.price / (c.events.topupVndPerGem ?? 100)) : 0;
  const events = topup > 0 ? [{ type: 'topup_gems' as const, n: topup, tags: { product: def.id, price: def.price } }] : undefined;
  return ok({ ...granted.state, entitlements: next }, { reward, cost: [], meta, ...(events ? { events } : {}) });
}

// Nạp Đầu ba mốc

/** Trạng thái một mốc: locked chưa mở (chưa nạp, hay mốc ngày chưa nhận mốc nạp), wait chờ ngày, ready nhận được, claimed đã nhận. */
export type FirstTopupTierStatus = 'locked' | 'wait' | 'ready' | 'claimed';

/** Số mốc Nạp Đầu: mốc nạp là nhận ngay cộng các mốc ngày. */
const firstTopupTiers = (c: GameContent) => 1 + c.products.firstTopup.days.length;

/** Số ngày game từ khóa ngày a tới b (YYYY-MM-DD); khóa hỏng tính 0. */
function dayGap(a: string, b: string): number {
  const x = Date.parse(`${a}T00:00:00Z`);
  const y = Date.parse(`${b}T00:00:00Z`);
  return Number.isFinite(x) && Number.isFinite(y) ? Math.round((y - x) / DAY_MS) : 0;
}

/** Trạng thái mốc tier hôm nay và số ngày game còn phải chờ (mốc ngày chưa nhận mốc nạp thì tính từ lúc nhận). */
function firstTopupTier(e: EntitlementsState, tier: number, today: string): { status: FirstTopupTierStatus; inDays: number } {
  if (e.firstTopupClaimed.includes(tier)) return { status: 'claimed', inDays: 0 };
  if (e.firstTopup === 0) return { status: 'locked', inDays: tier };
  if (tier === 0) return { status: 'ready', inDays: 0 };
  if (!e.firstTopupClaimed.includes(0) || !e.firstTopupDay) return { status: 'locked', inDays: tier };
  const left = tier - dayGap(e.firstTopupDay, today);
  return left <= 0 ? { status: 'ready', inDays: 0 } : { status: 'wait', inDays: left };
}

/** Quà của mốc tier: phần reward và số mảnh tướng (mốc nạp: tướng mới thì 0 mảnh, đã có thì heroShards). */
function firstTopupGift(c: GameContent, tier: number, owned: boolean): { base: Reward; shards: number; hero: boolean } {
  const ft = c.products.firstTopup;
  if (tier === 0) return { base: ft.reward, shards: owned ? ft.heroShards : 0, hero: !owned };
  const d = ft.days[tier - 1];
  return { base: d?.reward ?? [], shards: d?.heroShards ?? 0, hero: false };
}

export function claimFirstTopup(state: PlayerState, cmd: Cmd<'claim_first_topup'>, ctx: Ctx): ApplyResult {
  const e = state.entitlements;
  const c = ctx.content;
  const ft = c.products.firstTopup;
  const n = firstTopupTiers(c);
  if (e.firstTopup === 0) return fail('Chưa nạp lần đầu');
  if (e.firstTopup === 2) return fail('Đã nhận đủ quà Nạp Đầu rồi');
  const today = dayKey(ctx.now, c.economy.daily);
  let tier: number;
  if (cmd.tier === undefined) {
    const all = Array.from({ length: n }, (_, i) => i);
    const ready = all.find(i => firstTopupTier(e, i, today).status === 'ready');
    if (ready === undefined) {
      const wait = all.map(i => firstTopupTier(e, i, today)).filter(x => x.status === 'wait');
      return fail(wait.length ? `Còn ${Math.min(...wait.map(x => x.inDays))} ngày nữa mới có quà Nạp Đầu kế` : 'Không có quà Nạp Đầu để nhận');
    }
    tier = ready;
  } else {
    if (!isInt(cmd.tier) || cmd.tier < 0 || cmd.tier >= n) return fail(`Không có mốc Nạp Đầu ${String(cmd.tier)}`);
    tier = cmd.tier;
  }
  const st = firstTopupTier(e, tier, today);
  if (st.status === 'claimed') return fail('Mốc này nhận rồi');
  if (st.status === 'locked') return fail('Nhận quà nạp trước đã');
  if (st.status === 'wait') return fail(`Còn ${st.inDays} ngày nữa mới nhận được`);
  const hdef = c.sim.heroes[ft.hero];
  if (!hdef || !c.heroOrder.includes(ft.hero)) return fail(`Không có tướng ${ft.hero}`);

  const heroes = { ...state.heroes };
  let isNew = false;
  if (tier === 0) isNew = receiveHero(heroes, ft.hero, hdef.rarity, ctx).isNew;
  const gift = firstTopupGift(c, tier, !isNew);
  const reward = mergeReward([...gift.base, ...(gift.shards > 0 ? [{ item: shardItem(ft.hero), qty: gift.shards }] : [])]);
  const granted = grant(tier === 0 ? { ...state, heroes } : state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const claimed = [...e.firstTopupClaimed, tier].sort((a, b) => a - b);
  const next: EntitlementsState = {
    ...e, firstTopupClaimed: claimed, firstTopupDay: tier === 0 ? today : e.firstTopupDay, firstTopup: claimed.length >= n ? 2 : 1
  };
  const pull: GachaPull = { heroId: ft.hero, rarity: hdef.rarity, isNew, shards: gift.shards, featured: true };
  return ok({ ...granted.state, entitlements: next }, {
    reward, cost: [], ...(tier === 0 ? { gacha: [pull] } : {}), meta: { tier, hero: ft.hero, isNew, shards: gift.shards }
  });
}

/**
 * Giá kim cương một đơn vị nếu mua lẻ (dòng "trị giá" Nạp Đầu, không thổi phồng): xét mọi món cửa hàng bán bằng kim cương, giá
 * sau giảm trung bình của món (Chợ Đen giảm ngẫu nhiên 20 đến 60%), lấy nơi rẻ nhất. Mảnh riêng của tướng tính theo món shard
 * cùng bậc. Vật phẩm không bán bằng kim cương ở đâu thì tính 0.
 */
function gemUnitPrices(c: GameContent): { items: Record<string, number>; shard: Partial<Record<ShardRarity, number>> } {
  const items: Record<string, number> = { [GEM_ITEM]: 1 };
  const shard: Partial<Record<ShardRarity, number>> = {};
  const low = (m: Record<string, number>, k: string, v: number) => { if (!(m[k]! <= v)) m[k] = v; };
  for (const s of c.shops.shops) {
    for (const g of s.pool) {
      if (g.price.item !== GEM_ITEM || !(g.qty > 0)) continue;
      const d = g.discount ?? s.discount;
      const unit = (g.price.qty * (1 - (d ? (d[0] + d[1]) / 2 : 0))) / g.qty;
      if (g.item) low(items, g.item, unit);
      else if (g.shard) low(shard as Record<string, number>, g.shard, unit);
    }
  }
  return { items, shard };
}

/** Kim cương quy đổi của cả ba mốc Nạp Đầu (tướng mốc nạp tính bằng heroShards mảnh), làm tròn xuống hàng chục. */
function firstTopupValue(c: GameContent): number {
  const ft = c.products.firstTopup;
  const p = gemUnitPrices(c);
  const rarity = c.sim.heroes[ft.hero]?.rarity;
  const shard = rarity && rarity in p.shard ? p.shard[rarity as ShardRarity]! : 0;
  let v = 0;
  for (let i = 0; i < firstTopupTiers(c); i++) {
    const g = firstTopupGift(c, i, true);
    v += g.shards * shard + g.base.reduce((a, x) => a + (p.items[x.item] ?? 0) * x.qty, 0);
  }
  return Math.floor(v / 10) * 10;
}

export function claimMonthly(state: PlayerState, _cmd: Cmd<'claim_monthly'>, ctx: Ctx): ApplyResult {
  if (!monthlyActive(state, ctx.now)) return fail('Thẻ Tháng chưa có hoặc đã hết hạn');
  const today = dayKey(ctx.now, ctx.content.economy.daily);
  if (state.entitlements.monthlyDay === today) return fail('Hôm nay nhận kim cương Thẻ Tháng rồi');
  const reward: Reward = [{ item: GEM_ITEM, qty: ctx.content.products.monthlyCard.gemDaily }].filter(x => x.qty > 0);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok({ ...granted.state, entitlements: { ...state.entitlements, monthlyDay: today } }, { reward, cost: [] });
}

export function claimFund(state: PlayerState, cmd: Cmd<'claim_fund'>, ctx: Ctx): ApplyResult {
  const e = state.entitlements;
  if (!e.growthFund) return fail('Chưa mua Quỹ Trưởng Thành');
  const m = isInt(cmd.index) ? ctx.content.products.growthFund.milestones[cmd.index] : undefined;
  if (!m) return fail(`Không có mốc Quỹ ${String(cmd.index)}`);
  if (e.fundClaimed.includes(cmd.index)) return fail('Mốc này nhận rồi');
  if (state.campaign.cleared < m.stage) return fail(`Chưa qua ải ${m.stage}`);
  const granted = grant(state, m.reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const fundClaimed = [...e.fundClaimed, cmd.index].sort((a, b) => a - b);
  return ok({ ...granted.state, entitlements: { ...e, fundClaimed } }, { reward: mergeReward(m.reward), cost: [] });
}

export function claimVip(state: PlayerState, cmd: Cmd<'claim_vip'>, ctx: Ctx): ApplyResult {
  const e = state.entitlements;
  const def = isInt(cmd.level) ? ctx.content.vip.levels.find(l => l.level === cmd.level) : undefined;
  if (!def) return fail(`Không có mốc VIP ${String(cmd.level)}`);
  if (vipLevel(state, ctx.content) < def.level) return fail(`Chưa đạt VIP ${def.level}`);
  if (e.vipClaimed.includes(def.level)) return fail(`Quà VIP ${def.level} nhận rồi`);
  const granted = grant(state, def.reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const vipClaimed = [...e.vipClaimed, def.level].sort((a, b) => a - b);
  return ok({ ...granted.state, entitlements: { ...e, vipClaimed } }, { reward: mergeReward(def.reward), cost: [] });
}

// Pass Mùa

function passLocked(state: PlayerState, content: GameContent): string {
  return isUnlocked(content.pass.feature, state, content) ? '' : unlockLabel(content.pass.feature, content);
}

/** Chủ đề của mùa pass season (mùa pass trùng mùa nội dung; trước mùa 1 đọc như mùa 1). */
export function passThemeOf(season: number, content: GameContent): SeasonTheme {
  return seasonThemeOf(Math.max(1, season), content.season);
}

/** Tướng có thật trong content (sim và mảnh riêng) trong heroes của chủ đề. */
const themeHeroes = (theme: SeasonTheme, content: GameContent): string[] =>
  (theme.heroes ?? []).filter(h => !!content.sim.heroes[h] && !!content.items[shardItem(h)]);

/**
 * Tướng nhận mảnh ở ô theo chủ đề (xem đầu file): tướng đầu danh sách chưa sở hữu, có đủ thì tướng ít sao nhất. null khi chủ đề
 * không có tướng hợp lệ (ô theo chủ đề dùng ô gốc).
 */
export function passThemePick(state: PlayerState, theme: SeasonTheme, content: GameContent): string | null {
  const hs = themeHeroes(theme, content);
  const free = hs.find(h => !state.heroes[h]);
  if (free) return free;
  let best: string | null = null;
  for (const h of hs) if (best === null || state.heroes[h]!.star < state.heroes[best]!.star) best = h;
  return best;
}

/** Thưởng ô track, level của mùa với tướng pick (null là ô gốc). */
const passReward = (track: PassTrack, level: number, pick: string | null, d: PassData): Reward =>
  passSlotReward(track, level, pick ? shardItem(pick) : null, d);

/** Cộng điểm pass từ sự kiện activity_gained vào mùa hiện tại (mùa cũ về rỗng trước khi cộng), tới trần levels x expPerLevel. */
export function trackPass(state: PlayerState, events: readonly GameEvent[], ctx: Ctx): PlayerState {
  let gain = 0;
  for (const ev of events) if (ev.type === 'activity_gained' && ev.n > 0) gain += ev.n;
  if (gain <= 0) return state;
  const p = passOf(state, ctx.now, ctx.content);
  if (p.season < 1) return state;
  const exp = Math.min(passMaxExp(ctx.content.pass), p.exp + gain);
  if (exp === p.exp && p === state.entitlements.pass) return state;
  return { ...state, entitlements: { ...state.entitlements, pass: { ...p, exp } } };
}

export function passClaim(state: PlayerState, cmd: Cmd<'pass_claim'>, ctx: Ctx): ApplyResult {
  const c = ctx.content;
  const lock = passLocked(state, c);
  if (lock) return fail(`Pass Mùa ${lock.toLowerCase()}`);
  const p = passForWrite(state, ctx.now, c);
  if (p.season < 1) return fail('Pass Mùa chưa bắt đầu');
  const reached = passLevelOf(p.exp, c.pass);
  let levels: number[];
  if (cmd.level !== undefined) {
    if (!isInt(cmd.level) || cmd.level < 1 || cmd.level > c.pass.levels) return fail(`Không có cấp pass ${String(cmd.level)}`);
    if (cmd.level > reached) return fail(`Chưa đạt cấp ${cmd.level}`);
    levels = [cmd.level];
  } else {
    levels = Array.from({ length: reached }, (_, i) => i + 1);
  }
  const theme = passThemeOf(p.season, c);
  let pick = passThemePick(state, theme, c);
  if (cmd.pick !== undefined) {
    if (typeof cmd.pick !== 'string' || !themeHeroes(theme, c).includes(cmd.pick)) return fail(`Tướng ${String(cmd.pick)} không thuộc chủ đề mùa này`);
    pick = cmd.pick;
  }
  const parts: Reward = [];
  let count = 0;
  const skin = releasedPassSkin(passSkinSlot(state, p.season, c.pass.levels), c, ctx.now);
  for (const lv of levels) {
    if (!p.free.includes(lv)) {
      parts.push(...passReward('free', lv, pick, c.pass));
      p.free.push(lv);
      count++;
    }
    if (p.premium && !p.paid.includes(lv)) {
      parts.push(...passReward('premium', lv, pick, c.pass));
      if (skin && lv === skin.level) parts.push(...skin.reward);
      p.paid.push(lv);
      count++;
    }
  }
  if (count === 0) return fail(cmd.level !== undefined ? `Cấp ${cmd.level} không còn gì để nhận` : 'Không có thưởng pass để nhận');
  const reward = mergeReward(parts);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  p.free.sort((a, b) => a - b);
  p.paid.sort((a, b) => a - b);
  return ok({ ...granted.state, entitlements: { ...state.entitlements, pass: p } }, { reward, cost: [], meta: { count } });
}

// Màn Nạp, màn Pass

export interface ProductView {
  def: ProductDef;
  /** Lượt đã mua trong kỳ hiện tại và lượt còn (null là không giới hạn). */
  bought: number;
  left: number | null;
  /** Mua được bây giờ (mở, còn lượt, quyền lợi chưa có khi là loại một lần). */
  available: boolean;
  /** Lý do không mua được (rỗng là mua được). */
  block: string;
  /** Gói kim cương còn nhân đôi lần đầu. */
  firstDouble: boolean;
  /** Gói kind skin: id skin bán và đã sở hữu chưa (tab Trang phục). */
  skin?: { id: string; heroId: string; owned: boolean };
}

export interface TopupView {
  unlocked: boolean;
  products: ProductView[];
  /**
   * Nạp Đầu: state 0 chưa nạp đủ, 1 đã mở còn mốc chưa nhận, 2 nhận đủ. tiers theo thứ tự mốc: trạng thái, ngày còn chờ, quà
   * (reward đã gộp mảnh tướng; hero là mốc này cho tướng mới). value là kim cương quy đổi của cả ba mốc (gemUnitPrices).
   */
  firstTopup: {
    state: 0 | 1 | 2; minPrice: number; hero: string; reward: Reward; value: number; claimable: number;
    tiers: { tier: number; status: FirstTopupTierStatus; inDays: number; reward: Reward; heroShards: number; hero: boolean }[];
  };
  monthly: { active: boolean; until: number; daysLeft: number; canClaim: boolean; gemDaily: number };
  fund: { owned: boolean; milestones: { index: number; stage: number; reward: Reward; reached: boolean; claimed: boolean }[] };
  noAds: boolean;
  vip: { level: number; exp: number; next: { level: number; exp: number } | null; perks: Required<VipPerks>; claimable: number[]; claimed: number[] };
  paid: number;
  /** Số việc nhận được ngay (Nạp Đầu, kim cương ngày Thẻ Tháng, mốc Quỹ, quà VIP) cho chấm đỏ. */
  claimable: number;
}

/** themedFree, themedPremium: ô đó là quà theo chủ đề (mảnh tướng themePick); pick là ô "chọn 1 trong 3" (hiện themeHeroes). */
export interface PassLevelView {
  level: number; free: Reward; premium: Reward; reached: boolean; freeClaimed: boolean; paidClaimed: boolean;
  themedFree: boolean; themedPremium: boolean; pick: boolean;
}

export interface PassView {
  unlocked: boolean;
  lock: string;
  season: number;
  /** Mùa nội dung tại now (giao diện ghi "Mùa N"; bằng season khi đã tới mùa 1). */
  contentSeason: number;
  /** Chủ đề mùa (có đè admin), ba tướng SSR của chủ đề, tướng sẽ nhận mảnh ở ô theo chủ đề (null là dùng ô gốc). */
  theme: SeasonThemeInfo;
  themeHeroes: string[];
  themePick: string | null;
  startAt: number;
  endAt: number;
  exp: number;
  level: number;
  /** Điểm trong cấp hiện tại và điểm một cấp (thanh tiến độ). */
  inLevel: number;
  perLevel: number;
  premium: boolean;
  levels: PassLevelView[];
  claimable: number;
  /**
   * Skin ở cấp cuối nhánh trả phí của mùa (null là mùa không có). reward là phần thêm vào ô đó (đã gộp vào
   * levels[cấp cuối].premium): 1 vật phẩm skin, hay quà dự phòng khi đã có skin trước khi nhận ô (owned).
   */
  skin: PassSkinSlot | null;
}

function skinOfProductView(state: PlayerState, def: ProductDef): Pick<ProductView, 'skin'> {
  const sk = def.kind === 'skin' ? skinOfProduct(def.id) : undefined;
  return sk ? { skin: { id: sk.id, heroId: sk.heroId, owned: skinOwned(state, sk.id) } } : {};
}

/** Dữ liệu màn Nạp: gói theo thứ tự products.json, Nạp Đầu, Thẻ Tháng, Quỹ, Bỏ Quảng Cáo, VIP, việc nhận được. */
export function topupView(state: PlayerState, ctx: ViewCtx): TopupView {
  const c = ctx.content;
  const e = state.entitlements;
  // Gói chưa mở bán (release.json product, skin) không hiện ở màn Nạp.
  const products: ProductView[] = c.products.products.filter(def => productReleased(c, def, ctx.now)).map(def => {
    const bought = boughtInPeriod(state, def, ctx.now, c);
    const block = productBlock(state, def, ctx.now, c);
    return {
      def, bought, left: def.limit ? Math.max(0, def.limit.n - bought) : null, available: block === '', block,
      firstDouble: !!def.firstDouble && (e.purchases[def.id]?.total ?? 0) === 0,
      ...skinOfProductView(state, def)
    };
  });
  const active = monthlyActive(state, ctx.now);
  const today = dayKey(ctx.now, c.economy.daily);
  const monthly = {
    active, until: e.monthlyCardUntil, daysLeft: active ? Math.ceil((e.monthlyCardUntil - ctx.now) / DAY_MS) : 0,
    canClaim: active && e.monthlyDay !== today, gemDaily: c.products.monthlyCard.gemDaily
  };
  const fund = {
    owned: e.growthFund,
    milestones: c.products.growthFund.milestones.map((m, index) => ({
      index, stage: m.stage, reward: m.reward, reached: state.campaign.cleared >= m.stage, claimed: e.fundClaimed.includes(index)
    }))
  };
  const level = vipLevel(state, c);
  const nextDef = c.vip.levels.find(l => l.level > level);
  const vipClaimable = c.vip.levels.filter(l => l.level <= level && !e.vipClaimed.includes(l.level)).map(l => l.level);
  const fundClaimable = e.growthFund ? fund.milestones.filter(m => m.reached && !m.claimed).length : 0;
  const ft = c.products.firstTopup;
  const owned = !!state.heroes[ft.hero];
  const ftTiers = Array.from({ length: firstTopupTiers(c) }, (_, tier) => {
    const g = firstTopupGift(c, tier, owned || e.firstTopupClaimed.includes(0));
    const reward = mergeReward([...(g.shards > 0 ? [{ item: shardItem(ft.hero), qty: g.shards }] : []), ...g.base]);
    return { tier, ...firstTopupTier(e, tier, today), reward, heroShards: g.shards, hero: g.hero };
  });
  const ftClaimable = ftTiers.filter(t => t.status === 'ready').length;
  return {
    unlocked: isUnlocked('topup', state, c),
    products,
    firstTopup: {
      state: e.firstTopup, minPrice: firstTopupMinPrice(c, ctx.ext?.experiments), hero: ft.hero, reward: ft.reward, value: firstTopupValue(c), claimable: ftClaimable, tiers: ftTiers
    },
    monthly,
    fund,
    noAds: e.noAds,
    vip: {
      level, exp: state.items[VIP_ITEM] ?? 0, next: nextDef ? { level: nextDef.level, exp: nextDef.exp } : null,
      perks: vipPerksOf(level, c.vip), claimable: vipClaimable, claimed: e.vipClaimed
    },
    paid: e.paid,
    claimable: ftClaimable + (monthly.canClaim ? 1 : 0) + fundClaimable + vipClaimable.length
  };
}

/** Dữ liệu màn Pass của mùa hiện tại: tiến độ, 50 cấp hai nhánh, số ô nhận được (0 khi chưa mở hay trước mùa 1). */
export function passView(state: PlayerState, ctx: ViewCtx): PassView {
  const d = ctx.content.pass;
  const p = passOf(state, ctx.now, ctx.content);
  const lock = passLocked(state, ctx.content);
  const range = p.season >= 1 ? passSeasonRange(p.season, d) : { start: 0, end: 0 };
  const level = passLevelOf(p.exp, d);
  const theme = passThemeOf(p.season, ctx.content);
  const pick = passThemePick(state, theme, ctx.content);
  const slot = releasedPassSkin(passSkinSlot(state, p.season, d.levels), ctx.content, ctx.now);
  // Đã nhận ô cấp cuối thì skin trong kho là từ ô đó: hiện lại vật phẩm skin, không phải quà dự phòng.
  const skin = slot && slot.owned && p.paid.includes(slot.level) ? { ...slot, owned: false, reward: [{ item: slot.def.item!, qty: 1 }] } : slot;
  const levels: PassLevelView[] = Array.from({ length: d.levels }, (_, i) => {
    const sf = pick !== null ? passThemedSlot('free', i + 1, d) : undefined;
    const sp = pick !== null ? passThemedSlot('premium', i + 1, d) : undefined;
    return {
      level: i + 1, free: passReward('free', i + 1, pick, d),
      premium: skin && skin.level === i + 1 ? mergeReward([...passReward('premium', i + 1, pick, d), ...skin.reward]) : passReward('premium', i + 1, pick, d),
      reached: i + 1 <= level,
      freeClaimed: p.free.includes(i + 1), paidClaimed: p.paid.includes(i + 1),
      themedFree: !!sf, themedPremium: !!sp, pick: !!(sf?.pick || sp?.pick)
    };
  });
  const open = lock === '' && p.season >= 1;
  const claimable = open
    ? levels.reduce((n, l) => n + (l.reached && !l.freeClaimed ? 1 : 0) + (l.reached && p.premium && !l.paidClaimed ? 1 : 0), 0)
    : 0;
  return {
    unlocked: lock === '', lock, season: p.season, contentSeason: contentSeasonAt(ctx.now, ctx.content.season),
    theme: seasonThemeInfo(theme), themeHeroes: themeHeroes(theme, ctx.content), themePick: pick,
    startAt: range.start, endAt: range.end, exp: p.exp, level,
    inLevel: level >= d.levels ? d.expPerLevel : p.exp - level * d.expPerLevel, perLevel: d.expPerLevel,
    premium: p.premium, levels, claimable, skin: skin ?? null
  };
}

// Dev

const devOnly = (ctx: Ctx, kind: string) => (ctx.dev ? null : fail(`Lệnh ${kind} chỉ chạy ở bản dev`));

export function devSetVip(state: PlayerState, cmd: Cmd<'dev_set_vip'>, ctx: Ctx): ApplyResult {
  const no = devOnly(ctx, cmd.kind);
  if (no) return no;
  if (!isInt(cmd.exp) || cmd.exp < 0) return fail(`Điểm VIP phải là số nguyên không âm, nhận ${String(cmd.exp)}`);
  return ok({ ...state, items: { ...state.items, [VIP_ITEM]: cmd.exp } }, { reward: [], cost: [], meta: { level: vipLevelOf(cmd.exp, ctx.content.vip) } });
}

export function devSetPass(state: PlayerState, cmd: Cmd<'dev_set_pass'>, ctx: Ctx): ApplyResult {
  const no = devOnly(ctx, cmd.kind);
  if (no) return no;
  if (cmd.exp !== undefined && (!isInt(cmd.exp) || cmd.exp < 0)) return fail(`Điểm pass phải là số nguyên không âm, nhận ${String(cmd.exp)}`);
  if (cmd.premium !== undefined && typeof cmd.premium !== 'boolean') return fail('premium phải là đúng hoặc sai');
  const season = passSeasonAt(ctx.now, ctx.content.pass);
  let p: PassState = cmd.reset ? { season, premium: false, exp: 0, free: [], paid: [] } : passForWrite(state, ctx.now, ctx.content);
  if (cmd.exp !== undefined) p = { ...p, exp: Math.min(passMaxExp(ctx.content.pass), cmd.exp) };
  if (cmd.premium !== undefined) p = { ...p, premium: cmd.premium };
  return ok({ ...state, entitlements: { ...state.entitlements, pass: p } }, { reward: [], cost: [] });
}

export function devEntitlement(state: PlayerState, cmd: Cmd<'dev_entitlement'>, ctx: Ctx): ApplyResult {
  const no = devOnly(ctx, cmd.kind);
  if (no) return no;
  if (cmd.monthlyDays !== undefined && (!isInt(cmd.monthlyDays) || cmd.monthlyDays < 0)) {
    return fail(`Số ngày Thẻ Tháng phải là số nguyên không âm, nhận ${String(cmd.monthlyDays)}`);
  }
  if (cmd.noAds !== undefined && typeof cmd.noAds !== 'boolean') return fail('noAds phải là đúng hoặc sai');
  if (cmd.fund !== undefined && typeof cmd.fund !== 'boolean') return fail('fund phải là đúng hoặc sai');
  let e: EntitlementsState = cmd.reset ? freshState(ctx.now).entitlements : { ...state.entitlements };
  if (cmd.monthlyDays !== undefined) e = { ...e, monthlyCardUntil: cmd.monthlyDays > 0 ? ctx.now + cmd.monthlyDays * DAY_MS : 0 };
  if (cmd.noAds !== undefined) e = { ...e, noAds: cmd.noAds };
  if (cmd.fund !== undefined) e = { ...e, growthFund: cmd.fund };
  return ok({ ...state, entitlements: e }, { reward: [], cost: [] });
}
