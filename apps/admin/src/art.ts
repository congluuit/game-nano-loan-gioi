// Đường dẫn ảnh của game trong trang admin. vite.config.ts (gameAssets) phục vụ apps/game/public/ui/{items,events,avatars} dưới
// /game/ui/..., nên đường dẫn của dữ liệu game (/ui/items/vang.webp) chỉ cần thêm tiền tố /game.
import { eventsData, itemIcon, items } from '@nxt/data';
import eventArt from '../../game/public/ui/events/manifest.json';

const ART = eventArt as Record<string, string>;

export function gameAsset(path: string | undefined): string | undefined {
  if (!path) return undefined;
  return `${import.meta.env.BASE_URL.replace(/\/$/, '')}/game${path.startsWith('/') ? path : `/${path}`}`;
}

/** Ảnh vật phẩm theo số lượng (bình kinh nghiệm đổi ảnh theo qty); undefined khi vật phẩm chưa có ảnh. */
export function itemImg(id: string, qty = 1): string | undefined {
  return items[id] ? gameAsset(itemIcon(id, qty)) : undefined;
}

/** Banner của sự kiện (khóa art trong ui/events/manifest.json). */
export function eventImg(id: string): string | undefined {
  const def = eventsData.events.find(e => e.id === id);
  return gameAsset(ART[def?.art ?? id]);
}

/** Chân dung tròn của tướng (ui/avatars/<id>.webp). */
export function heroImg(id: string): string {
  return gameAsset(`/ui/avatars/${id}.webp`)!;
}
