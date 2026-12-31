// Hợp đồng Rạp chiếu. BattleView không biết Camera, Theater hay Recorder:
// nó chỉ gọi một Director (cb.director) qua bốn chỗ: attach lúc dựng (lớp Pixi phủ trên trận, ngoài filter và rung), frame
// mỗi khung (vị trí đơn vị, camera mặc định của khung này; trả camera thay thế hoặc null), cue khi có chuyện đáng diễn
// (tuyệt kỹ, chiêu Siêu Việt, câu thoại, tướng gục, hết trận), detach lúc hủy. Không chạm sim: tắt Director thì trận y hệt.
import type { Application, Container } from 'pixi.js';

/** Hình chữ nhật theo px màn hình (đơn vị app.screen, tức CSS px; nhân app.renderer.resolution ra px canvas). */
export interface Rect { x: number; y: number; w: number; h: number }

/** Tỉ lệ khung clip dọc. */
export const CLIP_ASPECT = 9 / 16;
/** Cỡ file clip xuất ra (px). */
export const CLIP_W = 720;
export const CLIP_H = 1280;

/** Khung 9:16 lớn nhất nằm giữa màn w x h. Ở Rạp, phần ngoài khung là viền phim; Recorder cắt đúng khung này. */
export function clipFrame(w: number, h: number): Rect {
  let fw = w, fh = w / CLIP_ASPECT;
  if (fh > h) { fh = h; fw = h * CLIP_ASPECT; }
  return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh };
}

/** Camera như BattleView đặt cho lớp world: world.scale = scale, world.position = (ox, oy) trước khi cộng rung. */
export interface CamPose { scale: number; ox: number; oy: number }

/** Một đơn vị trên sân, toạ độ logic của world (720 x 1280), chân tại (x, y), cao h. */
export interface DirectorUnit {
  uid: string;
  heroId: string;
  side: 0 | 1;
  x: number;
  y: number;
  h: number;
  alive: boolean;
  /** Phần máu còn (0 đến 1). */
  hp: number;
  /** Tướng thật (không phải triệu hồi, bù nhìn, Cổng). */
  hero: boolean;
  /** Boss to (Săn Boss). */
  big: boolean;
}

/** BattleView đưa cho Director mỗi khung. */
export interface DirectorFrame {
  /** Giây thật từ khung trước (không nhân tốc độ, không slow-mo). */
  realDt: number;
  /** Thời gian sim (giây). */
  time: number;
  screen: { w: number; h: number };
  /** Camera BattleView tự đặt khung này (layout, hoặc bám cụm ở Giữ Cổng, bám boss ở Săn Boss). */
  base: CamPose;
  units: readonly DirectorUnit[];
  /** Bố cục: 'normal' (chiến dịch, tháp, phó bản, đấu trường...), 'defense' (Giữ Cổng), 'boss' (Săn Boss). */
  mode: 'normal' | 'defense' | 'boss';
  /** Trận đang chạy (đã qua mở màn, chưa hết). */
  live: boolean;
}

/** Chuyện đáng diễn, BattleView phát đúng lúc nó diễn (không phải lúc sim tính). */
export type DirectorCue =
  /** Trận bắt đầu chạy (sau mở màn và bảng luật). */
  | { t: 'start' }
  /** Tuyệt kỹ: full là cut-in lớn (lần đầu của tướng phe ta), không thì băng tên chiêu nhỏ. x, y là chân người tung (world). */
  | { t: 'ult'; uid: string; heroId: string; side: 0 | 1; name: string; sub: string; full: boolean; x: number; y: number }
  /** Chiêu Siêu Việt (tướng UR): dải mực tên chiêu ở mép trên. */
  | { t: 'tc'; uid: string; heroId: string; side: 0 | 1; name: string; sub: string; x: number; y: number }
  /** Câu thoại tướng (bóng thoại trong sân, hoặc câu dưới tên chiêu ở cut-in lớn). */
  | { t: 'bark'; uid: string; heroId: string; side: 0 | 1; kind: 'enter' | 'down' | 'win' | 'ult'; text: string }
  /** Một đơn vị gục. last: đòn này kết thúc trận (đòn kết liễu). */
  | { t: 'down'; uid: string; side: 0 | 1; hero: boolean; last: boolean; x: number; y: number }
  /** Hết trận (sau 0,9 giây chờ, đúng lúc tướng thắng nhảy ăn mừng). flawless: phe ta thắng không mất tướng nào. */
  | { t: 'end'; winner: 0 | 1 | null; flawless: boolean; duration: number; skipped: boolean };

/** BattleView cho Director mượn khi attach. */
export interface DirectorHost {
  app: Application;
  /** Lớp Pixi trên cùng của trận (trên cut-in), không filter, không rung. Theater vẽ viền phim, phụ đề, banner vào đây. */
  layer: Container;
  /** Làm chậm trận (không làm chậm GSAP) trong realMs mili giây thật, như BattleView.slowMo. */
  slowMo(factor: number, realMs: number): void;
}

/** Thứ BattleView gọi. Cài đặt chính: BattleDirector ở director/index.ts. */
export interface Director {
  attach(host: DirectorHost): void;
  detach(): void;
  /** Mỗi khung, sau khi đặt vị trí đơn vị, trước khi cộng rung. Trả camera thay cho base, null là giữ base. */
  frame(f: DirectorFrame): CamPose | null;
  cue(c: DirectorCue): void;
  /** Ẩn bóng thoại trong sân (Rạp chiếu câu thoại thành phụ đề). BattleView đọc mỗi khung. */
  readonly hideBarks: boolean;
}
