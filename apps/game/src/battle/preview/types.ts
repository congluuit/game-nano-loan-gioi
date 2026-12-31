// Hợp đồng: sân xem trước cho màn Xếp trận. Màn Xếp trận chỉ nói chuyện
// qua giao diện này; dựng bản thật trên BattleView (nền chương, sân sống, con rối đứng idle, địch mờ).
// Ô: 0 tới 8, hàng = Math.floor(cell / 3) (0 trước, 1 giữa, 2 sau), cột = cell % 3; vị trí logic lấy từ FIELD của sim.
import type { GameContent } from '@nxt/core';
import type { GlowLook } from '../vfx/glowLook';

export type PreviewSide = 'ally' | 'enemy';

export interface PreviewUnit {
  /** Khóa ổn định để biết đơn vị nào mới, nào mất (thường là heroId cho phe ta, `${heroId}#${i}` cho địch). */
  uid: string;
  heroId: string;
  side: PreviewSide;
  cell: number;
  level?: number;
  star?: number;
  skin?: string;
  boss?: boolean;
  /** Địch chưa lộ (ải chưa tới) thì vẽ bóng mực. */
  hidden?: boolean;
  /** Bậc hào quang của tướng phe ta (heroGlowLook); không ghi là không sáng. Địch bỏ qua. */
  glow?: GlowLook;
}

export type HighlightKind = 'none' | 'hint' | 'warn' | 'target' | 'pick';

export interface BattlePreview {
  /** Đồng bộ toàn bộ đơn vị. Đơn vị mới nảy vào (0,25 giây), đơn vị mất tan, đơn vị đổi ô trượt sang ô mới. */
  setUnits(units: readonly PreviewUnit[]): void;
  /** Tô ô phe ta: gợi ý theo vai (hint), cảnh báo (warn), ô đích đang kéo tới (target), ô đang cầm (pick). Mảng rỗng là xóa. */
  highlight(kind: HighlightKind, cells: readonly number[]): void;
  /** Ô phe ta gần điểm chạm nhất (tọa độ CSS px trong host), null nếu ngoài sân. */
  pickCell(x: number, y: number): number | null;
  /** Tâm ô theo CSS px trong host, để vẽ nhãn, kéo thả, vệt bay. */
  cellCenter(cell: number, side: PreviewSide): { x: number; y: number };
  /** Con rối nảy nhẹ (chạm thẻ của tướng đã ở sân). */
  pulse(uid: string): void;
  /** Lắc đầu từ chối (đặt sai luật). */
  shake(cell: number): void;
  /** Host đổi cỡ. */
  resize(): void;
  destroy(): void;
}

export interface PreviewOptions {
  /** Nền chương hay chế độ, ví dụ `bg/ch01.webp` (đường dẫn như `chapters.json`), để Stage chọn hạt và cảnh tiền. */
  bg: string;
  content: GameContent;
  /** 'high' | 'auto' | 'low' theo settings; low thì không hạt, không sương. */
  quality?: string;
  reducedMotion?: boolean;
  /** Chế độ đặc biệt: đổi cách vẽ địch (Cổng: sóng quái ở mép trên; boss: một boss to ở giữa; arena, maze, tower như thường). */
  mode?: 'campaign' | 'elite' | 'tower' | 'gate' | 'boss' | 'arena' | 'maze';
  /** Số tướng tối đa phe ta (mặc định MAX_ON_FIELD của sim): ô trống chỉ nhấp sương khi đội còn chỗ. */
  maxUnits?: number;
}
