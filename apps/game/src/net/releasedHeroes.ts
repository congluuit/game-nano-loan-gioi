// Danh sách tướng cho dữ liệu giả (bảng xếp hạng, bạn bè, bang, chat, Phong Thần) theo giờ game,
// bỏ tướng chưa ra mắt để bản dev không lộ tướng mùa mới trước ngày. Gọi lúc dùng (không gọi lúc nạp module) vì đồng hồ dev đổi được.
import { defaultContent, releasedHeroOrder } from '@nxt/core';
import { gameNow } from '../app/store';

/** heroOrder bỏ tướng chưa ra mắt lúc giờ game. */
export const shownHeroes = (): string[] => releasedHeroOrder(defaultContent(), gameNow());
