// Ảnh Mê Cung mở rộng: icon ô sự kiện, icon Thám Hiểm, hình riêng của di vật mùa. art/maze_season/build.py bật READY khi
// đủ ảnh; trong lúc chờ dùng icon bảng tin, quyển Thiên Thư và nhóm hình di vật có sẵn.
import { mazeRelics } from '@nxt/data';

const READY = true;
const BASE = new Set(mazeRelics.map(r => r.id));

export const eventArtReady = READY;
export const exploreArt = READY ? '/ui/maze/explore.webp' : null;
/** Hình riêng của di vật mùa, null thì vẽ theo nhóm. */
export const relicOwnArt = (id: string | undefined): string | null => (READY && id && !BASE.has(id) ? `/ui/maze/relic_${id}.webp` : null);
