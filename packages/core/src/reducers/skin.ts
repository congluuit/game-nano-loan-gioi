// Trang phục tướng (số liệu và chữ @nxt/data skins.ts). Skin chỉ đổi hình và tiếng: không đổi chỉ số,
// không tính lực chiến; heroInput ghi UnitInput.skin để client chọn rig, tranh, màu tuyệt kỹ, câu thoại.
//   - Sở hữu (skinOwned): kind shop, pass có vật phẩm def.item trong kho (qty từ 1); kind awaken khi tướng def.heroId đã Thức Tỉnh.
//   - skin_equip { heroId, skinId | null }: từ chối khi chưa sở hữu tướng, skin không có trong dữ liệu hay không thuộc tướng đó,
//     chưa sở hữu skin, đang mặc đúng skin đó; null là cởi về hình gốc (xóa khóa), đang không mặc gì thì từ chối. Không đụng vật
//     phẩm. meta skin (id hay chuỗi rỗng khi cởi).
//   - Mua: gói nạp kind skin (grant_product, grants 1 vật phẩm); lần hai grant_product từ chối nhờ limit life 1, đã có skin (từ
//     nguồn khác) cũng từ chối (productBlock ở reducers/entitlements.ts).
//   - Pass: mùa def.season, nhận cấp cuối nhánh trả phí thêm def.item; đã có rồi thì thay bằng def.passFallback (passSkinReward,
//     reducers/entitlements.ts nối vào pass_claim và passView).
//   - Tự mặc: nhận skin lần đầu (mua, pass, thức tỉnh) không tự mặc; UI hỏi "Mặc luôn".
import { passSkinOf, skinData, skinDef, skinsOfHero } from '@nxt/data';
import type { Reward, SkinDef } from '@nxt/data';
import { defaultContent } from '../content';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { skinReleased } from '../release';
import type { PlayerState } from '../state';
import { fail, ok } from './util';

/** Người chơi có skin này chưa (xem quy ước đầu file). Skin không có trong dữ liệu là chưa. */
export function skinOwned(state: PlayerState, skinId: string): boolean {
  const def = skinDef(skinId);
  if (!def) return false;
  if (def.kind === 'awaken') return !!state.heroes[def.heroId]?.awakened;
  return !!def.item && (state.items[def.item] ?? 0) >= 1;
}

/** Skin đang mặc của tướng, còn sở hữu và đúng tướng; không thì undefined (hình gốc). */
export function skinOf(state: PlayerState, heroId: string): string | undefined {
  const id = state.skins?.equipped[heroId];
  if (!id) return undefined;
  const def = skinDef(id);
  return def && def.heroId === heroId && skinOwned(state, id) ? id : undefined;
}

/** Một dòng ở Phòng Thay Đồ. */
export interface SkinRow {
  def: SkinDef;
  owned: boolean;
  equipped: boolean;
  /** Cách có khi chưa sở hữu: 'shop' (giá product VND), 'pass' (mùa), 'awaken' (cần Thức Tỉnh), '' khi đã có. */
  how: '' | 'shop' | 'pass' | 'awaken';
  /** Giá VND của gói (kind shop, theo products.json), 0 khi không bán. */
  price: number;
  /** Đã sở hữu tướng của skin (mặc được khi owned và heroOwned). */
  heroOwned: boolean;
  /** Kind pass: mùa pass có skin ở cấp cuối nhánh trả phí; 0 với kind khác. */
  season: number;
  /** Kind awaken: số sao cần để Thức Tỉnh và tướng đã đủ sao chưa (chỉ còn thiếu vật liệu); 0 và false với kind khác. */
  awakenStar: number;
  starReady: boolean;
}

/**
 * Phòng Thay Đồ của một tướng: mọi skin theo thứ tự dữ liệu. content mặc định là nội dung gốc (giá gói, sao thức tỉnh). Có now
 * thì bỏ skin chưa tới ngày bán (release.json skin) mà người chơi chưa có.
 */
export function skinsView(state: PlayerState, heroId: string, content: GameContent = defaultContent(), now?: number): SkinRow[] {
  const cur = skinOf(state, heroId);
  const hero = state.heroes[heroId];
  const star = content.progression.awaken.star;
  const shown = skinsOfHero(heroId).filter(def => now === undefined || skinOwned(state, def.id) || skinReleased(content, def.id, now));
  return shown.map(def => {
    const owned = skinOwned(state, def.id);
    const product = def.kind === 'shop' && def.product ? content.products.products.find(p => p.id === def.product) : undefined;
    return {
      def, owned, equipped: cur === def.id, how: owned ? '' : def.kind, price: product?.price ?? 0, heroOwned: !!hero,
      season: def.kind === 'pass' ? def.season ?? 0 : 0,
      awakenStar: def.kind === 'awaken' ? star : 0,
      starReady: def.kind === 'awaken' && !!hero && hero.star >= star
    };
  });
}

/** Thưởng skin ở ô pass: skin của mùa season (cấp cuối nhánh trả phí), có rồi thì quà dự phòng. */
export interface PassSkinSlot {
  def: SkinDef;
  /** Cấp nhận (cấp cuối pass). */
  level: number;
  /** Đã có skin từ trước nên ô thành quà dự phòng. */
  owned: boolean;
  /** Phần thưởng thêm vào ô cấp cuối nhánh trả phí: 1 vật phẩm skin hay passFallback. */
  reward: Reward;
}

/** Skin bán bằng gói nạp productId (kind shop), không có thì undefined. */
export function skinOfProduct(productId: string): SkinDef | undefined {
  return skinData.skins.find(s => s.kind === 'shop' && s.product === productId);
}

/** Ô skin của mùa pass season (undefined khi mùa không có skin hay skin thiếu item). levels là số cấp pass (cấp cuối). */
export function passSkinSlot(state: PlayerState, season: number, levels: number): PassSkinSlot | undefined {
  const def = passSkinOf(season);
  if (!def?.item) return undefined;
  const owned = skinOwned(state, def.id);
  return { def, level: levels, owned, reward: owned ? [...(def.passFallback ?? [])] : [{ item: def.item, qty: 1 }] };
}

/** Lệnh skin_equip (xem quy ước đầu file). */
export function skinEquip(state: PlayerState, cmd: Extract<Command, { kind: 'skin_equip' }>, _ctx: Ctx): ApplyResult {
  const heroId = cmd.heroId;
  if (typeof heroId !== 'string' || !state.heroes[heroId]) return fail('Chưa có tướng này');
  const equipped = state.skins?.equipped ?? {};
  const cur = skinOf(state, heroId);
  if (cmd.skinId === null) {
    if (equipped[heroId] === undefined) return fail('Tướng đang mặc hình gốc');
    const { [heroId]: _drop, ...rest } = equipped;
    void _drop;
    return ok({ ...state, skins: { ...state.skins, equipped: rest } }, { reward: [], cost: [], meta: { skin: '' } });
  }
  if (typeof cmd.skinId !== 'string') return fail('Trang phục không hợp lệ');
  const def = skinDef(cmd.skinId);
  if (!def) return fail(`Không có trang phục ${cmd.skinId}`);
  if (def.heroId !== heroId) return fail('Trang phục này không thuộc tướng này');
  if (!skinOwned(state, def.id)) {
    return fail(def.kind === 'awaken' ? 'Thức Tỉnh tướng để có trang phục này' : 'Chưa có trang phục này');
  }
  if (cur === def.id) return fail('Đang mặc trang phục này rồi');
  return ok(
    { ...state, skins: { ...state.skins, equipped: { ...equipped, [heroId]: def.id } } },
    { reward: [], cost: [], meta: { skin: def.id } }
  );
}
