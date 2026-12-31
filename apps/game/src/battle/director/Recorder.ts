// Quay clip: mỗi khung sau khi Pixi render, chép phần khung 9:16 của canvas Pixi sang canvas 2D
// 720x1280, vẽ watermark góc, ghi bằng MediaRecorder (captureStream của canvas 2D cộng track tiếng từ AudioContext,
// audio.captureStream()). mp4 H.264 có tiếng nếu trình duyệt ghi được (Chrome từ bản 126, Safari), không thì webm vp9 opus.
// Trận quay chạy x1 (BattleScreen đặt tốc độ). Không có ffmpeg.wasm: trình duyệt không quay được thì recorderSupport() trả
// ok false và BattleScreen ẩn nút Lưu Clip.
import { UPDATE_PRIORITY } from 'pixi.js';
import type { Application } from 'pixi.js';
import { CLIP_H, CLIP_W, clipFrame } from './types';
import type { Rect } from './types';

export interface RecorderOptions {
  app: Application;
  /** Khung cần quay (px màn hình) ở khung hiện tại; Theater.frameRect() của Rạp. Null thì cắt khung 9:16 giữa màn. */
  frame: () => Rect | null;
  /** Luồng tiếng (audio.captureStream()); null thì clip câm. Recorder dừng các track này khi xong hoặc bỏ dở. */
  audio: MediaStream | null;
  /** Chữ watermark góc (captions.json watermark). */
  watermark: string;
  /** Tên file không đuôi, ví dụ "nano-xep-tran-ai-2-9". */
  name: string;
  /** Khung mỗi giây của clip, mặc định 30 (trang clip.html cho chọn 60 để quay clip quảng bá). */
  fps?: number;
}

export interface ClipFile {
  blob: Blob;
  /** mime đã ghi, ví dụ "video/mp4". */
  mime: string;
  ext: 'mp4' | 'webm';
  /** Tên file có đuôi. */
  name: string;
  /** Độ dài (giây). */
  seconds: number;
}

export interface RecorderSupport {
  ok: boolean;
  /** mime sẽ dùng ('' khi không quay được). */
  mime: string;
  /** Lý do không quay được, để hiện cho người chơi. */
  reason?: string;
}

// Phần thuần (recorder.test.ts)

/** Thứ tự mime thử: mp4 H.264 High 4.0 (đủ 720x1280 30 hình) rồi Baseline cho Safari cũ, cuối cùng webm. */
export const MIME_AUDIO = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
];
export const MIME_MUTE = [
  'video/mp4;codecs=avc1.640028',
  'video/mp4;codecs=avc1.42E01F',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm'
];

/** mime đầu tiên trình duyệt ghi được, '' khi không có. */
export function pickMime(isTypeSupported: (m: string) => boolean, withAudio: boolean): string {
  for (const m of withAudio ? MIME_AUDIO : MIME_MUTE) {
    try { if (isTypeSupported(m)) return m; } catch { /* trình duyệt ném lỗi với chuỗi lạ: thử chuỗi kế */ }
  }
  return '';
}

/** mime gốc (bỏ codecs) và đuôi file. */
export function containerOf(mime: string): { mime: string; ext: 'mp4' | 'webm' } {
  const base = (mime.split(';')[0] ?? '').trim().toLowerCase();
  return base === 'video/mp4' ? { mime: 'video/mp4', ext: 'mp4' } : { mime: 'video/webm', ext: 'webm' };
}

/** Những gì recorderSupport cần biết về trình duyệt; tách ra để test không cần DOM. */
export interface RecorderEnv {
  mediaRecorder: boolean;
  canvasCapture: boolean;
  isTypeSupported?: (m: string) => boolean;
}

export function supportOf(env: RecorderEnv): RecorderSupport {
  if (!env.mediaRecorder) return { ok: false, mime: '', reason: 'Trình duyệt này không có MediaRecorder' };
  if (!env.canvasCapture) return { ok: false, mime: '', reason: 'Trình duyệt này không quay được canvas' };
  if (!env.isTypeSupported) return { ok: false, mime: '', reason: 'Trình duyệt này không báo được định dạng video' };
  const mime = pickMime(env.isTypeSupported, true);
  if (!mime) return { ok: false, mime: '', reason: 'Trình duyệt này không ghi được mp4 hay webm' };
  return { ok: true, mime };
}

/**
 * Vùng nguồn (px canvas) cho khung frame (px màn hình): nhân resolution, kẹp trong canvas, giữ đúng tỉ lệ 9:16 của clip
 * (lệch tỉ lệ do làm tròn thì co cạnh dài lại quanh tâm). Null khi khung rỗng.
 */
export function sourceRect(frame: Rect, resolution: number, canvasW: number, canvasH: number): Rect | null {
  let x = Math.max(0, frame.x * resolution);
  let y = Math.max(0, frame.y * resolution);
  let w = Math.min(canvasW, (frame.x + frame.w) * resolution) - x;
  let h = Math.min(canvasH, (frame.y + frame.h) * resolution) - y;
  if (!(w > 1 && h > 1)) return null;
  const want = CLIP_W / CLIP_H;
  if (w / h > want + 1e-3) { const nw = h * want; x += (w - nw) / 2; w = nw; }
  else if (w / h < want - 1e-3) { const nh = w / want; y += (h - nh) / 2; h = nh; }
  return { x, y, w, h };
}

/**
 * Nhịp chép khung theo fps của clip (không chép mỗi khung ở màn 120 Hz): next là lúc tới hạn khung kế. Chưa tới hạn trả
 * null; tới hạn trả hạn mới, cộng dồn để trung bình đúng fps dù màn 144 Hz lệch nhịp. Tụt quá một nhịp (khung dài, tab bị
 * ẩn) thì đặt lại từ lúc này, không chép dồn.
 */
export function pace(now: number, next: number, fps: number): number | null {
  // Lùi 1 ms để khung 60 Hz trễ vài phần nghìn giây không bị bỏ thành 20 hình mỗi giây.
  if (now < next - 1) return null;
  const step = 1000 / fps;
  const n = next + step;
  return n <= now ? now + step : n;
}

/** Trình duyệt này quay được không (MediaRecorder, captureStream của canvas, có mime ghi được). */
export function recorderSupport(): RecorderSupport {
  const MR = typeof MediaRecorder === 'undefined' ? undefined : MediaRecorder;
  return supportOf({
    mediaRecorder: !!MR,
    canvasCapture: typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function',
    isTypeSupported: MR && typeof MR.isTypeSupported === 'function' ? m => MR.isTypeSupported(m) : undefined
  });
}

// Bộ quay

const PAPER = 'rgba(246, 236, 212, 0.62)';
const INK = 'rgba(28, 20, 12, 0.45)';
const FONT = '800 30px "Baloo 2", system-ui, sans-serif';

export class ClipRecorder {
  private on = false;
  private rec: MediaRecorder | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private video: MediaStream | null = null;
  private chunks: Blob[] = [];
  private mime = '';
  private t0 = 0;
  private next = 0;
  /** Track hình khi trình duyệt cho tự đẩy khung (captureStream(0) và requestFrame); null thì luồng tự bắt khi canvas đổi. */
  private push: (MediaStreamTrack & { requestFrame(): void }) | null = null;
  private error: Error | null = null;
  private readonly fps: number;

  constructor(readonly opts: RecorderOptions) {
    this.fps = Math.max(1, Math.min(60, Math.round(opts.fps ?? 30)));
  }

  get recording() { return this.on; }

  /** mime đang ghi ('' khi chưa bắt đầu hoặc không quay được). */
  get mimeType() { return this.mime; }

  start() {
    if (this.on) return;
    try {
      this.begin();
      this.on = true;
    } catch (e) {
      // Không ném ra trong lúc dựng trận: stop() trả lỗi này để BattleScreen ghi chú ở màn kết quả.
      this.error = e instanceof Error ? e : new Error(String(e));
      this.cleanup();
    }
  }

  private begin() {
    const sup = recorderSupport();
    const audio = this.opts.audio?.getAudioTracks().filter(t => t.readyState === 'live') ?? [];
    const mime = sup.ok ? pickMime(m => MediaRecorder.isTypeSupported(m), audio.length > 0) : '';
    if (!mime) throw new Error(sup.reason ?? 'Trình duyệt này không quay được clip');
    const c = document.createElement('canvas');
    c.width = CLIP_W; c.height = CLIP_H;
    const g = c.getContext('2d', { alpha: false });
    if (!g) throw new Error('Không tạo được canvas 2D');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    this.canvas = c; this.g = g;
    // Vẽ một khung trước khi lấy luồng để hình đầu clip không đen.
    this.copy();
    // Tự đẩy từng khung đúng lúc chép (Chrome, Firefox, Safari có requestFrame). Không có thì captureStream() không chặn
    // trần: chặn trần 30 thì khung chép sớm vài ms (nhịp cộng dồn ở màn 144 Hz) bị luồng bỏ.
    const probe = c.captureStream(0);
    const track = probe.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
    if (track && typeof track.requestFrame === 'function') {
      this.video = probe;
      this.push = track as MediaStreamTrack & { requestFrame(): void };
      this.push.requestFrame();
    } else {
      for (const t of probe.getTracks()) t.stop();
      this.video = c.captureStream();
    }
    const rec = new MediaRecorder(new MediaStream([...this.video.getVideoTracks(), ...audio]), {
      mimeType: mime, videoBitsPerSecond: this.fps > 30 ? 8_000_000 : 5_000_000, audioBitsPerSecond: 128_000
    });
    rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    rec.onerror = e => { this.error = (e as Event & { error?: Error }).error ?? new Error('MediaRecorder báo lỗi'); };
    this.rec = rec;
    this.mime = mime;
    // Chạy sau lượt render của Application (UPDATE_PRIORITY.LOW): canvas WebGL còn nguyên khung vừa vẽ.
    this.opts.app.ticker.add(this.tick, undefined, UPDATE_PRIORITY.UTILITY);
    rec.start(1000);
    this.t0 = performance.now();
    this.next = this.t0 + 1000 / this.fps;
  }

  private tick = () => {
    const n = pace(performance.now(), this.next, this.fps);
    if (n === null) return;
    this.next = n;
    this.copy();
    this.push?.requestFrame();
  };

  /** Chép khung 9:16 của canvas Pixi sang canvas clip, rồi vẽ watermark. */
  private copy() {
    const g = this.g, app = this.opts.app;
    if (!g) return;
    const src = app.canvas;
    const frame = this.opts.frame() ?? clipFrame(app.screen.width, app.screen.height);
    const r = sourceRect(frame, app.renderer.resolution, src.width, src.height);
    g.fillStyle = '#000';
    g.fillRect(0, 0, CLIP_W, CLIP_H);
    if (r) g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, CLIP_W, CLIP_H);
    this.watermark(g);
  }

  private watermark(g: CanvasRenderingContext2D) {
    const text = this.opts.watermark;
    if (!text) return;
    g.save();
    g.font = FONT;
    g.textAlign = 'right';
    g.textBaseline = 'bottom';
    g.lineJoin = 'round';
    g.lineWidth = 5;
    g.strokeStyle = INK;
    g.strokeText(text, CLIP_W - 26, CLIP_H - 22);
    g.fillStyle = PAPER;
    g.fillText(text, CLIP_W - 26, CLIP_H - 22);
    g.restore();
  }

  /** Dừng và đóng file. */
  async stop(): Promise<ClipFile> {
    const rec = this.rec;
    if (!this.on || !rec) {
      const err = this.error ?? new Error('Chưa bắt đầu quay');
      this.cleanup();
      throw err;
    }
    this.on = false;
    this.opts.app.ticker.remove(this.tick);
    const seconds = Math.round((performance.now() - this.t0) / 100) / 10;
    if (rec.state !== 'inactive') {
      await new Promise<void>(resolve => {
        rec.onstop = () => resolve();
        rec.stop();
      });
    }
    const chunks = this.chunks;
    const err = this.error;
    this.cleanup();
    if (err) throw err;
    const { mime, ext } = containerOf(this.mime);
    const blob = new Blob(chunks, { type: mime });
    if (!blob.size) throw new Error('Clip rỗng');
    return { blob, mime, ext, name: `${this.opts.name}.${ext}`, seconds };
  }

  /** Bỏ dở, không ra file (rời màn giữa chừng). */
  cancel() {
    this.on = false;
    const rec = this.rec;
    if (rec) {
      rec.ondataavailable = null;
      rec.onstop = null;
      if (rec.state !== 'inactive') { try { rec.stop(); } catch { /* đã dừng */ } }
    }
    this.cleanup();
  }

  /** Gỡ ticker, dừng track hình và tiếng (track tiếng của MediaStreamDestination), thả canvas. */
  private cleanup() {
    this.opts.app.ticker.remove(this.tick);
    for (const t of this.video?.getTracks() ?? []) t.stop();
    for (const t of this.opts.audio?.getTracks() ?? []) t.stop();
    this.video = null;
    this.push = null;
    this.rec = null;
    this.chunks = [];
    if (this.canvas) { this.canvas.width = this.canvas.height = 0; }
    this.canvas = null;
    this.g = null;
  }
}
