// Đạo diễn trận: gộp Camera và Theater thành một Director cho BattleView (cb.director). BattleScreen tạo một
// BattleDirector cho mỗi lần dựng trận, bật Rạp bằng setTheater, lấy khung quay bằng frameRect, caption bằng caption.
import { DirectorCamera } from './Camera';
import { Theater } from './Theater';
import type { TheaterOptions } from './Theater';
import type { CamPose, Director, DirectorCue, DirectorFrame, DirectorHost, Rect } from './types';

export * from './types';
export { DirectorCamera } from './Camera';
export { Theater } from './Theater';
export type { TheaterOptions } from './Theater';
export { ClipRecorder, recorderSupport } from './Recorder';
export type { ClipFile, RecorderOptions, RecorderSupport } from './Recorder';
export { endCaption } from './Caption';

export interface DirectorOptions extends TheaterOptions {
  /** Bật Rạp ngay từ đầu (Xem Rạp, Lưu Clip từ màn kết quả). */
  theater: boolean;
  /** Camera đạo diễn cả khi không ở Rạp (cờ dev `?director=1`). Ở Rạp camera luôn bật, trừ khi still. */
  camera?: boolean;
  /**
   * Giảm chuyển động: Rạp không lia, không phóng camera; khung, phụ đề, caption vẫn có. BattleScreen đặt theo
   * motionOff() khi không quay clip.
   */
  still?: boolean;
}

export class BattleDirector implements Director {
  readonly camera = new DirectorCamera();
  readonly theater: Theater;
  private cameraAlways: boolean;
  private still: boolean;

  constructor(opts: DirectorOptions) {
    this.theater = new Theater(opts);
    this.cameraAlways = !!opts.camera;
    this.still = !!opts.still;
    this.setTheater(opts.theater);
  }

  get theaterOn() { return this.theater.active; }
  setTheater(on: boolean) {
    this.theater.setActive(on);
    this.camera.enabled = !this.still && (on || this.cameraAlways);
  }
  /** Khung quay (px màn hình) khi Rạp bật. */
  frameRect(): Rect | null { return this.theater.frameRect(); }
  /** Caption cuối trận đã chọn, null khi chưa có. */
  get caption() { return this.theater.caption; }

  get hideBarks() { return this.theater.active; }

  attach(host: DirectorHost) { this.camera.attach(host); this.theater.attach(host); }
  detach() { this.camera.detach(); this.theater.detach(); }
  frame(f: DirectorFrame): CamPose | null {
    this.theater.update(f);
    return this.camera.enabled ? this.camera.update(f, this.theater.frameRect()) : null;
  }
  cue(c: DirectorCue) { this.camera.cue(c); this.theater.cue(c); }
}
