// Pool sprite additive cho vòng sáng, vệt chém, đạn bay. Một texture mỗi pool để batch được.
import { Container, Sprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import gsap from 'gsap';

export class SpritePool {
  readonly view = new Container();
  private free: Sprite[] = [];

  constructor(texture: Texture, capacity: number) {
    for (let i = 0; i < capacity; i++) {
      const s = new Sprite(texture);
      s.anchor.set(0.5);
      s.blendMode = 'add';
      s.visible = false;
      this.view.addChild(s);
      this.free.push(s);
    }
  }

  take(): Sprite | null {
    const s = this.free.pop();
    if (!s) return null;
    s.visible = true; s.alpha = 1; s.rotation = 0; s.scale.set(1);
    return s;
  }

  give(s: Sprite) {
    s.visible = false;
    this.free.push(s);
  }

  /** Vòng sáng nở ra rồi tắt. */
  ring(x: number, y: number, color: number, from = 0.3, to = 1.6, dur = 0.45) {
    const s = this.take(); if (!s) return;
    s.position.set(x, y); s.tint = color; s.scale.set(from, from * 0.45);
    gsap.to(s.scale, { x: to, y: to * 0.45, duration: dur, ease: 'power2.out' });
    gsap.to(s, { alpha: 0, duration: dur, ease: 'power1.in', onComplete: () => this.give(s) });
  }

  /** Vệt chém xoay ngẫu nhiên tại điểm trúng đòn. */
  slash(x: number, y: number, color: number, size = 1) {
    const s = this.take(); if (!s) return;
    s.position.set(x, y); s.tint = color; s.rotation = -0.9 + Math.random() * 0.6;
    s.scale.set(0.3 * size, 0.9 * size);
    gsap.to(s.scale, { x: 1.1 * size, y: 0.6 * size, duration: 0.16, ease: 'power3.out' });
    gsap.to(s, { alpha: 0, duration: 0.22, delay: 0.08, onComplete: () => this.give(s) });
  }

  /** Đạn bay từ A tới B; trả về promise khi tới nơi. */
  shoot(ax: number, ay: number, bx: number, by: number, color: number, dur = 0.22, size = 0.8): Promise<void> {
    const s = this.take();
    if (!s) return Promise.resolve();
    s.position.set(ax, ay); s.tint = color; s.scale.set(size);
    return new Promise(res => {
      gsap.to(s, { x: bx, y: by, duration: dur, ease: 'power1.in', onComplete: () => { this.give(s); res(); } });
    });
  }

  clear() {
    for (const s of this.view.children as Sprite[]) {
      gsap.killTweensOf(s); gsap.killTweensOf(s.scale);
      if (s.visible) this.give(s);
    }
  }
}
