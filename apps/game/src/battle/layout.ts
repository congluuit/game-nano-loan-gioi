// Bố cục logic 720x1280, màn dọc. Địch ở trên, ta ở dưới, hàng trước (hàng 0) gần đường giữa.
// Vị trí xuất phát lấy từ sim (FIELD) để hình và mô phỏng luôn khớp nhau.
import { FIELD } from '@nxt/sim';

export const LOGICAL_W = FIELD.w;
export const LOGICAL_H = FIELD.h;
export const COLS_X = FIELD.cols;
export const PLAYER_ROWS_Y = FIELD.rows[0];
export const ENEMY_ROWS_Y = FIELD.rows[1];
/** Chiều cao hiển thị của tướng (pixel logic), rig nào cũng được co về con số này. */
export const HERO_HEIGHT = 136;
export const BOSS_HEIGHT = 182;
/** Boss của trận Săn Boss: to gấp đôi tướng. */
export const HUNT_BOSS_HEIGHT = HERO_HEIGHT * 2;

export const hex = (s: string) => parseInt(s.replace('#', ''), 16);
