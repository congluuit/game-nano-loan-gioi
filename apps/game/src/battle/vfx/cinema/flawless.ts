// "Tuyệt đối điện ảnh": thắng không mất ai. Lớp mực mờ phủ khung, hai nét bút lông quệt
// từ trái sang, bốn chữ bút lông bật lần lượt, dấu son máy quay rơi từ to xuống đóng đè đuôi nét, cả cụm rung nhẹ, mẩu giấy
// giọt son văng, ba vết mực đọng; giữ rồi mờ đi. Toàn bộ là sprite (texture ảnh, chữ canvas, giọt mực) và một
// Graphics, chung blend thường nên gộp batch (đo trong Lab). Chạy theo giây thật (không theo tốc độ trận).
import { Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Rect } from '../../director/types';
import { INK, PAPER, VERMILION, WORD_FONT, cinemaTextures } from './art';
import type { CinemaTextures } from './art';
import { FLAWLESS, FLAWLESS_SECONDS, easeInCubic, easeOutBack, easeOutCubic, flawlessLayout, span } from './plan';
import type { FlawlessLayout } from './plan';

/** Số lát cắt dọc của một nét bút (hiện lần lượt từ trái sang thay cho mask, để không tốn draw call). */
const SLICES = 8;

interface Bit {
  s: Sprite;
  vx: number;
  vy: number;
  vr: number;
  life: number;
  age: number;
  scale: number;
  /** Đọng lại (vết mực), không bay. */
  stay: boolean;
}

export interface FlawlessOptions {
  /** Gọi đúng lúc dấu son chạm (FLAWLESS.hitAt giây sau khi bắt đầu). */
  onHit?: () => void;
  /** Gọi khi hiệu ứng xong và đã tự dọn. */
  onDone?: () => void;
}

export class FlawlessFx {
  readonly root = new Container();
  private box = new Container();
  private veil = new Graphics();
  private strokes: Sprite[][] = [];
  private words: Sprite[] = [];
  private wordHome: Array<{ x: number; y: number }> = [];
  private seal: Sprite;
  private bits: Bit[] = [];
  private L: FlawlessLayout;
  private t = 0;
  private hit = false;
  private rnd: () => number;
  done = false;

  constructor(layer: Container, private frame: Rect, private opts: FlawlessOptions = {}, seed = 7) {
    let s = seed >>> 0 || 1;
    this.rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const tx = cinemaTextures();
    const L = (this.L = flawlessLayout(frame));
    this.root.eventMode = 'none';
    this.veil.rect(frame.x, frame.y, frame.w, frame.h).fill({ color: INK });
    this.veil.alpha = 0;
    this.box.pivot.set(L.cx, L.cy);
    this.box.position.set(L.cx, L.cy);
    this.root.addChild(this.veil, this.box);

    for (const line of L.lines) this.strokes.push(this.strokeSlices(tx, line.stroke));
    this.layoutWords(tx);
    this.seal = new Sprite(tx.seal);
    this.seal.anchor.set(0.5);
    this.seal.position.set(L.seal.x, L.seal.y);
    this.seal.alpha = 0;
    this.box.addChild(this.seal);
    layer.addChild(this.root);
    this.update(0);
  }

  private strokeSlices(tx: CinemaTextures, r: { x: number; y: number; w: number; h: number }): Sprite[] {
    const src = tx.stroke;
    const fw = src.frame.width / SLICES;
    const sx = r.w / src.frame.width, sy = r.h / src.frame.height;
    const out: Sprite[] = [];
    for (let i = 0; i < SLICES; i++) {
      const sub = new Texture({ source: src.source, frame: new Rectangle(src.frame.x + i * fw, src.frame.y, fw, src.frame.height) });
      const sp = new Sprite(sub);
      sp.anchor.set(0, 0.5);
      // Lát chồng nhau nửa px để không hở đường nối khi phóng.
      sp.position.set(r.x + i * fw * sx - 0.5, r.y);
      sp.scale.set(sx * (1 + 1 / fw), sy);
      sp.alpha = 0;
      this.box.addChild(sp);
      out.push(sp);
    }
    return out;
  }

  private layoutWords(tx: CinemaTextures) {
    const k = this.L.font / WORD_FONT;
    const gap = this.L.font * -0.18;   // ô chữ có lề rộng, kéo sát lại
    for (let line = 0; line < 2; line++) {
      const ws = [tx.words[line * 2]!, tx.words[line * 2 + 1]!];
      const total = ws[0]!.width * k + ws[1]!.width * k + gap;
      let x = this.L.lines[line]!.x - total / 2;
      for (const w of ws) {
        const sp = new Sprite(w);
        sp.anchor.set(0.5);
        const hx = x + (w.width * k) / 2, hy = this.L.lines[line]!.y;
        sp.position.set(hx, hy);
        sp.scale.set(k);
        sp.alpha = 0;
        this.box.addChild(sp);
        this.words.push(sp);
        this.wordHome.push({ x: hx, y: hy });
        x += w.width * k + gap;
      }
    }
  }

  /** Lúc dấu chạm: mẩu giấy và giọt son văng quanh dấu, ba vết mực đọng cạnh dấu. */
  private burst() {
    const tx = cinemaTextures();
    const { u, seal } = this.L;
    const add = (tint: number, n: number, speed: [number, number], size: [number, number], life: number) => {
      for (let i = 0; i < n; i++) {
        const sp = new Sprite(tx.ink[Math.floor(this.rnd() * tx.ink.length)]!);
        sp.anchor.set(0.5);
        sp.tint = tint;
        const a = this.rnd() * Math.PI * 2;
        const r0 = seal.size * (0.35 + this.rnd() * 0.2);
        sp.position.set(seal.x + Math.cos(a) * r0, seal.y + Math.sin(a) * r0);
        sp.rotation = this.rnd() * Math.PI * 2;
        const v = (speed[0] + this.rnd() * (speed[1] - speed[0])) * u;
        const scale = ((size[0] + this.rnd() * (size[1] - size[0])) * u) / Math.max(sp.texture.width, 1);
        this.box.addChildAt(sp, this.box.children.length - 1);
        this.bits.push({ s: sp, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60 * u, vr: (this.rnd() - 0.5) * 8, life, age: 0, scale, stay: false });
      }
    };
    add(PAPER, 10, [150, 330], [8, 16], 0.62);
    add(VERMILION, 6, [110, 260], [7, 15], 0.7);
    // Vết mực đọng: nằm dưới dấu, nở nhanh rồi đứng yên tới hết hiệu ứng.
    for (let i = 0; i < 3; i++) {
      const sp = new Sprite(tx.ink[i % tx.ink.length]!);
      sp.anchor.set(0.5);
      sp.tint = i === 1 ? VERMILION : INK;
      const a = Math.PI * (0.7 + i * 0.45) + this.rnd() * 0.3;
      sp.position.set(seal.x + Math.cos(a) * seal.size * 0.72, seal.y + Math.sin(a) * seal.size * 0.62);
      sp.rotation = this.rnd() * Math.PI * 2;
      const scale = ((16 + i * 5) * u) / Math.max(sp.texture.width, 1);
      this.box.addChildAt(sp, this.box.getChildIndex(this.seal));
      this.bits.push({ s: sp, vx: 0, vy: 0, vr: 0, life: 9, age: 0, scale, stay: true });
    }
  }

  update(dt: number) {
    if (this.done) return;
    this.t += dt;
    const t = this.t, F = FLAWLESS, { u } = this.L;

    this.veil.alpha = F.veilAlpha * easeOutCubic(span(t, 0, F.veilIn));

    this.strokes.forEach((slices, li) => {
      const a = F.strokeAt + li * 0.1;
      slices.forEach((sp, i) => {
        const k = span(t, a + (i / SLICES) * F.strokeDur, F.strokeDur / SLICES * 1.6);
        sp.alpha = k;
      });
    });

    this.words.forEach((sp, i) => {
      const k = span(t, F.wordsAt + i * F.wordGap, F.wordDur);
      const h = this.wordHome[i]!;
      sp.alpha = Math.min(1, k * 2.2);
      sp.scale.set((this.L.font / WORD_FONT) * (1.45 - 0.45 * easeOutBack(k)));
      sp.position.set(h.x, h.y - 10 * u * (1 - easeOutCubic(k)));
    });

    // Dấu son: rơi từ 2,8 lần, xoay về góc đóng, chạm ở hitAt, nảy nhẹ.
    const S = this.L.seal;
    const base = S.size / Math.max(this.seal.texture.width, 1);
    const fall = span(t, F.stampAt, F.hitAt - F.stampAt);
    if (t < F.hitAt) {
      const e = easeInCubic(fall);
      this.seal.alpha = Math.min(1, fall * 3);
      this.seal.scale.set(base * (2.8 - 1.8 * e));
      this.seal.rotation = -0.6 + (S.rot + 0.6) * e;
    } else {
      const b = span(t, F.hitAt, 0.16);
      this.seal.alpha = 1;
      this.seal.scale.set(base * (1 + 0.09 * Math.sin(b * Math.PI) * (1 - b)), base * (1 - 0.07 * Math.sin(b * Math.PI) * (1 - b)));
      this.seal.rotation = S.rot;
      if (!this.hit) { this.hit = true; this.burst(); this.opts.onHit?.(); }
    }

    // Rung cả cụm khi dấu chạm; đẩy máy rất chậm trong lúc giữ.
    const sk = span(t, F.hitAt, F.shake);
    const amp = sk > 0 && sk < 1 ? 7 * u * (1 - sk) ** 2 : 0;
    this.box.position.set(this.L.cx + (this.rnd() - 0.5) * 2 * amp, this.L.cy + (this.rnd() - 0.5) * 2 * amp);
    this.box.scale.set(1 + 0.035 * easeOutCubic(span(t, F.hitAt, F.holdTo - F.hitAt)));

    for (const b of this.bits) {
      b.age += dt;
      if (b.stay) {
        const k = span(b.age, 0, 0.12);
        b.s.scale.set(b.scale * (0.4 + 0.6 * easeOutBack(k)));
        continue;
      }
      b.vy += 620 * u * dt;
      b.s.x += b.vx * dt; b.s.y += b.vy * dt;
      b.s.rotation += b.vr * dt;
      const k = b.age / b.life;
      b.s.scale.set(b.scale * (1 - 0.5 * k));
      b.s.alpha = k >= 1 ? 0 : 1 - easeInCubic(k);
    }

    this.root.alpha = 1 - span(t, F.holdTo, F.fadeDur);
    if (t >= FLAWLESS_SECONDS) this.finish();
  }

  /** Số đối tượng vẽ (soát ngân sách trong Lab). */
  get sprites() { return this.box.children.length + 1; }

  finish() {
    if (this.done) return;
    this.done = true;
    const subs = this.strokes.flat().map(sp => sp.texture);
    this.root.destroy({ children: true });
    for (const t of subs) t.destroy(false);
    this.opts.onDone?.();
  }
}
