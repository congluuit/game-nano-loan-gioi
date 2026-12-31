// Sprite hiệu ứng có pool, tự chạy theo thời gian sim (dừng khi hit-stop, chậm theo slow-mo), không dùng tween GSAP:
// một hit sinh vài sprite, GSAP mỗi lần tạo tween mới, còn ở đây chỉ ghi số vào struct có sẵn.
// Mỗi pool một container và một blend; mọi sprite dùng atlas VFX nên cả pool là một draw call.
import { Container, Sprite, Texture } from 'pixi.js';
import type { BLEND_MODES } from 'pixi.js';
import { vfx } from './atlas';
import type { VfxFrame } from './atlas';

interface Anim {
  s: Sprite; t: number; dur: number; delay: number;
  sx0: number; sy0: number; sx1: number; sy1: number;
  a0: number; a1: number; spin: number; vx: number; vy: number; ease: 0 | 1 | 2; hold: number;
}

export interface SpriteOpts {
  tint?: number;
  dur?: number;
  delay?: number;
  /** Cỡ đầu và cỡ cuối theo hai trục. */
  sx0?: number; sy0?: number; sx1?: number; sy1?: number;
  a0?: number; a1?: number;
  rot?: number;
  spin?: number;
  vx?: number; vy?: number;
  /** 0 tuyến tính, 1 nhanh rồi chậm (mặc định), 2 chậm rồi nhanh. */
  ease?: 0 | 1 | 2;
  anchorX?: number;
  anchorY?: number;
  /** Phần vòng đời giữ nguyên độ mờ trước khi bắt đầu mờ dần (vết nứt nằm lại một lúc rồi mới tan). */
  hold?: number;
}

export class FxSprites {
  readonly view = new Container();
  private free: Anim[] = [];
  private live: Anim[] = [];

  constructor(capacity: number, blend: BLEND_MODES) {
    for (let i = 0; i < capacity; i++) {
      const s = new Sprite(vfx('glow'));
      s.anchor.set(0.5);
      s.blendMode = blend;
      s.visible = false;
      this.view.addChild(s);
      this.free.push({ s, t: 0, dur: 1, delay: 0, sx0: 1, sy0: 1, sx1: 1, sy1: 1, a0: 1, a1: 0, spin: 0, vx: 0, vy: 0, ease: 1, hold: 0 });
    }
  }

  get count() { return this.live.length; }

  play(frame: VfxFrame, x: number, y: number, o: SpriteOpts = {}) {
    const q = this.free.pop();
    if (!q) return null;
    const s = q.s;
    s.texture = vfx(frame);
    s.anchor.set(o.anchorX ?? 0.5, o.anchorY ?? 0.5);
    s.position.set(x, y);
    s.tint = o.tint ?? 0xffffff;
    s.rotation = o.rot ?? 0;
    q.t = 0; q.dur = o.dur ?? 0.3; q.delay = o.delay ?? 0;
    q.sx0 = o.sx0 ?? 1; q.sy0 = o.sy0 ?? q.sx0; q.sx1 = o.sx1 ?? q.sx0; q.sy1 = o.sy1 ?? q.sx1;
    q.a0 = o.a0 ?? 1; q.a1 = o.a1 ?? 0; q.spin = o.spin ?? 0; q.vx = o.vx ?? 0; q.vy = o.vy ?? 0; q.ease = o.ease ?? 1; q.hold = o.hold ?? 0;
    s.scale.set(q.sx0, q.sy0);
    s.alpha = q.delay > 0 ? 0 : q.a0;
    s.visible = true;
    this.live.push(q);
    return s;
  }

  update(dt: number) {
    if (dt <= 0) return;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const q = this.live[i]!;
      if (q.delay > 0) { q.delay -= dt; if (q.delay > 0) continue; }
      q.t += dt;
      const u = Math.min(1, q.t / q.dur);
      const e = q.ease === 1 ? 1 - (1 - u) * (1 - u) * (1 - u) : q.ease === 2 ? u * u : u;
      const s = q.s;
      s.scale.set(q.sx0 + (q.sx1 - q.sx0) * e, q.sy0 + (q.sy1 - q.sy0) * e);
      s.alpha = q.a0 + (q.a1 - q.a0) * (u <= q.hold ? 0 : (u - q.hold) / (1 - q.hold));
      if (q.spin) s.rotation += q.spin * dt;
      if (q.vx || q.vy) { s.x += q.vx * dt; s.y += q.vy * dt; }
      if (u >= 1) {
        s.visible = false;
        this.live[i] = this.live[this.live.length - 1]!;
        this.live.pop();
        this.free.push(q);
      }
    }
  }

  clear() {
    for (const q of this.live) { q.s.visible = false; this.free.push(q); }
    this.live.length = 0;
  }
}

/**
 * Tia trúng đòn kiểu mực: sao bốn cánh nhọn màu mực đen, lõi trắng nhỏ, hiện 2 đến 3 khung rồi
 * tắt hẳn (nhảy bậc, không mờ dần), xoay ngẫu nhiên mỗi lần. Đọc rõ trên nền trận sáng; viền ngà mảnh giữ dáng sao trên
 * nền tối. Texture vẽ bằng canvas một lần, mọi sao chung texture nên cả pool một draw call, blend thường.
 */
const INK_FRAME = 1 / 30;
/** Cỡ theo từng khung (so với cỡ của lần trúng): bung to, nhích thêm, co lại rồi tắt. */
const INK_STEPS = [1, 1.18, 0.72];
const INK_ALPHA = [1, 1, 0.7];

let inkTex: Texture | null = null;

function inkStarTexture(): Texture {
  if (inkTex) return inkTex;
  const S = 128, c = S / 2;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d')!;
  const star = (outer: number, inner: number, stretch: number) => {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      // Cánh dọc dài hơn cánh ngang một chút cho dáng sao khỏi đều quá.
      const r = i % 2 === 0 ? outer * (i % 4 === 0 ? stretch : 1) : inner;
      g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
    }
    g.closePath();
  };
  star(60, 9, 1);
  g.lineJoin = 'miter';
  g.strokeStyle = 'rgba(246,238,220,0.55)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#15100b'; g.fill();
  star(17, 3.5, 1);
  g.fillStyle = '#fffaf0'; g.fill();
  inkTex = Texture.from(cv);
  return inkTex;
}

interface Ink { s: Sprite; t: number; step: number; size: number; delay: number }

export class InkStars {
  readonly view = new Container();
  private free: Ink[] = [];
  private live: Ink[] = [];

  constructor(capacity = 24) {
    const tex = inkStarTexture();
    for (let i = 0; i < capacity; i++) {
      const s = new Sprite(tex);
      s.anchor.set(0.5);
      s.visible = false;
      this.view.addChild(s);
      this.free.push({ s, t: 0, step: 0, size: 1, delay: 0 });
    }
  }

  /** Một sao tại điểm trúng. size 1 khoảng 90px; delay để sao phụ bật trễ một khung. */
  play(x: number, y: number, size = 1, delay = 0) {
    const q = this.free.pop();
    if (!q) return;
    q.t = 0; q.step = -1; q.size = size * 0.7; q.delay = delay;
    q.s.position.set(x, y);
    q.s.rotation = (Math.random() - 0.5) * 0.9;
    q.s.visible = false;
    this.live.push(q);
  }

  /** Trúng đòn: sao chính ở tâm; chí mạng hay đòn nặng thêm một sao nhỏ lệch bên, trễ một khung. */
  hit(x: number, y: number, power: number, crit: boolean) {
    const p = Math.min(1.6, power);
    this.play(x, y, 0.8 + 0.25 * p + (crit ? 0.25 : 0));
    if (crit || p >= 1.4) {
      const a = Math.random() * Math.PI * 2;
      this.play(x + Math.cos(a) * 26, y + Math.sin(a) * 22, 0.5, INK_FRAME);
    }
  }

  update(dt: number) {
    if (dt <= 0) return;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const q = this.live[i]!;
      if (q.delay > 0) { q.delay -= dt; continue; }
      q.t += dt;
      const step = Math.floor(q.t / INK_FRAME);
      if (step >= INK_STEPS.length) {
        q.s.visible = false;
        this.live[i] = this.live[this.live.length - 1]!;
        this.live.pop();
        this.free.push(q);
        continue;
      }
      if (step !== q.step) {
        q.step = step;
        q.s.visible = true;
        q.s.scale.set(q.size * INK_STEPS[step]!);
        q.s.alpha = INK_ALPHA[step]!;
      }
    }
  }

  clear() {
    for (const q of this.live) { q.s.visible = false; this.free.push(q); }
    this.live.length = 0;
  }
}
