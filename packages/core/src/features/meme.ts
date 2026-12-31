// Tiệm Meme, câu chào, cờ hiệu, sticker. Sở hữu là đang có từ 1 vật phẩm loại cosmetic (stk_, chao_, co_,
// khung_): mua ở cửa hàng tiem_meme qua shop_buy, hay nhận từ bất kỳ phần thưởng nào. state.meme chỉ giữ món đang đeo.
import { flagById, greetingById, guildData, stickerById, stickerData } from '@nxt/data';
import type { Reward, StickerDef } from '@nxt/data';
import type { ApplyResult } from '../commands';
import type { Ctx } from '../ctx';
import type { PlayerState } from '../state';
import type { FeatureModule } from './types';
import { grant, type GrantResult } from '../reducers/items';
import { fail, ok } from '../reducers/util';

export interface MemeState {
  /** Id cờ, câu chào đang dùng (profile.json); thiếu là không dùng. */
  flag?: string;
  greeting?: string;
}

export type MemeCommand =
  /** Đeo cờ hay câu chào đang sở hữu; id rỗng là gỡ. */
  | { kind: 'set_profile_flag'; id: string }
  | { kind: 'set_profile_greeting'; id: string };

type Owner = Pick<PlayerState, 'items'>;

export const cosmeticOwned = (state: Owner, item: string): boolean => (state.items[item] ?? 0) >= 1;

/** Cấp đồ trang trí (khung, cờ, câu chào, sticker, danh hiệu dạng vật phẩm); đã có thì giữ nguyên và reward rỗng. */
export function grantCosmetic(state: PlayerState, item: string, ctx: Ctx): GrantResult & { reward: Reward } {
  if (ctx.content.items[item]?.type !== 'cosmetic') return { ok: false, error: `${item} không phải đồ trang trí`, reward: [] };
  if (cosmeticOwned(state, item)) return { ok: true, state, reward: [] };
  const reward: Reward = [{ item, qty: 1 }];
  return { ...grant(state, reward, ctx), reward };
}

/** Sticker Tiệm Meme đang sở hữu, theo thứ tự dữ liệu. */
export const ownedStickers = (state: Owner): StickerDef[] => stickerData.stickers.filter(s => cosmeticOwned(state, s.item));

/** Gửi được sticker này không: sticker bang ai cũng dùng, sticker Tiệm Meme phải sở hữu. */
export function canUseSticker(state: Owner, id: string): boolean {
  if (guildData.stickers.includes(id)) return true;
  const def = stickerById(id);
  return !!def && cosmeticOwned(state, def.item);
}

/** Id cờ, câu chào đang dùng và còn sở hữu; không có thì undefined. */
export function activeFlag(state: PlayerState): string | undefined {
  const def = flagById(state.meme?.flag ?? '');
  return def && cosmeticOwned(state, def.item) ? def.id : undefined;
}
export function activeGreeting(state: PlayerState): string | undefined {
  const def = greetingById(state.meme?.greeting ?? '');
  return def && cosmeticOwned(state, def.item) ? def.id : undefined;
}

function wear(state: PlayerState, key: keyof MemeState, id: unknown): ApplyResult {
  if (typeof id !== 'string') return fail('Món này không hợp lệ');
  const { [key]: _old, ...rest } = state.meme ?? {};
  if (id === '') return ok({ ...state, meme: rest }, { reward: [], cost: [] });
  const def = key === 'flag' ? flagById(id) : greetingById(id);
  if (!def) return fail(key === 'flag' ? 'Không có cờ này' : 'Không có câu chào này');
  if (!cosmeticOwned(state, def.item)) return fail(`Chưa có ${def.name}, ghé Tiệm Meme nhé`);
  return ok({ ...state, meme: { ...rest, [key]: id } }, { reward: [], cost: [] });
}

export const memeFeature: FeatureModule<MemeCommand> = {
  kinds: ['set_profile_flag', 'set_profile_greeting'],
  apply(state, cmd) {
    return wear(state, cmd.kind === 'set_profile_flag' ? 'flag' : 'greeting', cmd.id);
  },
  clean(s, raw) {
    delete s.meme;
    const m = raw['meme'];
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    const { flag, greeting } = m as Record<string, unknown>;
    const out: MemeState = {
      ...(typeof flag === 'string' && flagById(flag) ? { flag } : {}),
      ...(typeof greeting === 'string' && greetingById(greeting) ? { greeting } : {})
    };
    if (out.flag || out.greeting) s.meme = out;
  }
};
