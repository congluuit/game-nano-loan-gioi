// Hiệu ứng Rạp chiếu: art viền phim (đá mực Sơn Thủy, cinema/art.ts) cho Theater, hiệu ứng "Tuyệt đối điện
// ảnh" khi thắng không mất ai (đóng dấu, chữ thư pháp, hạt mực) trong khung 9:16. Theater (director/Theater.ts) gọi; vẽ vào
// lớp Pixi của Director nên lọt vào clip. Phần làm ở cinema/: art.ts (nạp ảnh, bản code dự phòng, hạt phim, chữ),
// flawless.ts (hiệu ứng), plan.ts (mốc thời gian, bố cục, thuần).
// Hiệu ứng chạy theo giây thật bằng đồng hồ riêng (gsap.ticker, không nhân tốc độ trận, không chịu slow-mo). Trang thử dừng
// hình thì đặt cinemaClock.manual = true rồi tự gọi stepCinemaFx(dt).
import gsap from 'gsap';
import type { Container, Texture } from 'pixi.js';
import type { Rect } from '../director/types';
import { cinemaTextures, loadCinemaTextures, loadedStrip } from './cinema/art';
import { FlawlessFx } from './cinema/flawless';
import type { FlawlessOptions } from './cinema/flawless';
import { FLAWLESS_SECONDS } from './cinema/plan';

export { FLAWLESS, FLAWLESS_SECONDS } from './cinema/plan';
export type { FlawlessOptions } from './cinema/flawless';

export interface CinemaArt {
  /** Dải viền phim (lặp ngang) cho mép trên, dưới khung 9:16; null thì Theater tô màu mực phẳng. */
  strip: Texture | null;
  /** Lớp hạt phim phủ nhẹ; null thì bỏ. */
  grain: Texture | null;
  /**
   * Phần cao ở đáy dải phim (0 đến 1) là mép bút lông rách, nên đặt lấn vào khung. Đỉnh dải là phía ngoài (hàng lỗ phim).
   */
  stripEdge?: number;
}

/** Nạp art Rạp (gọi lúc dựng Theater, không chặn trận). Gọi nhiều lần vẫn nạp một lần; lỗi thì dùng bản code. */
export async function loadCinemaArt(): Promise<void> {
  await loadCinemaTextures();
}

/** strip là ảnh khi đã nạp (null khi chưa); grain luôn có (vẽ bằng code). */
export function cinemaArt(): CinemaArt {
  const t = cinemaTextures();
  const strip = loadedStrip();
  return { strip, grain: t.grain, stripEdge: strip ? t.stripEdge : undefined };
}

// Đồng hồ hiệu ứng

const running = new Set<FlawlessFx>();
export const cinemaClock = { manual: false };
let ticking = false;

function onTick(_time: number, deltaMs: number) {
  if (!cinemaClock.manual) stepCinemaFx(Math.min(deltaMs, 100) / 1000);
}

function ensureTick() {
  if (ticking || !running.size) return;
  ticking = true;
  gsap.ticker.add(onTick);
}

/** Đẩy mọi hiệu ứng Rạp đang chạy dt giây (đồng hồ tự gọi; trang thử gọi tay khi manual). */
export function stepCinemaFx(dt: number) {
  for (const fx of [...running]) {
    fx.update(dt);
    if (fx.done) running.delete(fx);
  }
  if (!running.size && ticking) { ticking = false; gsap.ticker.remove(onTick); }
}

/**
 * "Tuyệt đối điện ảnh": chạy hiệu ứng trong layer, căn theo khung frame (px màn hình). Trả số giây thật hiệu ứng chiếm
 * (Theater giữ caption cuối trận tới lúc đó). Tự dọn khi xong. Dấu son chạm ở FLAWLESS.hitAt giây (opts.onHit); tiếng
 * cinemaSfx.flawless gọi lúc bắt đầu để tiếng nện rơi ở mốc đó.
 */
export function playFlawless(layer: Container, frame: Rect, opts: FlawlessOptions = {}): number {
  const fx = new FlawlessFx(layer, frame, opts);
  running.add(fx);
  ensureTick();
  return FLAWLESS_SECONDS;
}

/** Dọn mọi hiệu ứng đang chạy (rời trận, thoát Rạp). */
export function clearCinemaFx(): void {
  for (const fx of running) fx.finish();
  running.clear();
  if (ticking) { ticking = false; gsap.ticker.remove(onTick); }
}

/** Số hiệu ứng đang chạy (Lab). */
export function cinemaFxCount() { return running.size; }
