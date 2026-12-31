// Sticker chat mua bằng Meme Ticket. Luật sở hữu ở @nxt/core features/meme.ts.
import stickersJson from './stickers.json';
import stickerText from './text/stickers.vi.json';

export interface StickerDef {
  id: string;
  /** Tướng trong hình. */
  heroId: string;
  /** Vật phẩm chứng nhận sở hữu. */
  item: string;
}

export const stickerData = stickersJson as unknown as { stickers: StickerDef[] };
const byId = new Map(stickerData.stickers.map(s => [s.id, s]));

export const stickerById = (id: string): StickerDef | undefined => byId.get(id);

const names = stickerText.names as Record<string, string>;
export const memeStickerName = (id: string): string => names[id] ?? '';

/** Chữ gửi kèm tin sticker để bản client chưa biết sticker này vẫn đọc được. */
export const stickerFallback = (id: string): string => stickerText.fallback.replace('{name}', memeStickerName(id));

/** Lỗi dữ liệu sticker (rỗng là hợp lệ); taken là id sticker bang miễn phí, không được trùng. */
export function validateStickers(
  d: { stickers: StickerDef[] }, itemIds: ReadonlySet<string>, heroIds: ReadonlySet<string>, taken: readonly string[]
): string[] {
  const errors: string[] = [];
  const seen = new Set(taken);
  for (const s of d.stickers) {
    if (!/^[a-z0-9_]{1,32}$/.test(s.id)) errors.push(`sticker ${s.id}: id không hợp lệ`);
    if (seen.has(s.id)) errors.push(`sticker ${s.id} trùng`);
    seen.add(s.id);
    if (!itemIds.has(s.item)) errors.push(`sticker ${s.id}: không có vật phẩm ${s.item}`);
    if (!heroIds.has(s.heroId)) errors.push(`sticker ${s.id}: không có tướng ${s.heroId}`);
    if (!names[s.id]) errors.push(`sticker ${s.id}: thiếu tên`);
  }
  return errors;
}
