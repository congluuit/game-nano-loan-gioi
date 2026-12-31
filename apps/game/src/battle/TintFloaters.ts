// Chữ bay có màu tùy ý: số khiên hút, thiêu, độc, mất nộ, tên trạng thái mới. Cùng kiểu bay với fx/Floaters
// (font số trắng viền tối, tô bằng tint) nhưng màu và cỡ do người gọi chọn.
import { BitmapText, Container } from 'pixi.js';
import gsap from 'gsap';
import { FONT_NUM } from './host';

export class TintFloaters {
  readonly view = new Container();
  private free: BitmapText[] = [];

  constructor(capacity = 40) {
    for (let i = 0; i < capacity; i++) {
      const t = new BitmapText({ text: '0', style: { fontFamily: FONT_NUM, fontSize: 44 } });
      t.anchor.set(0.5, 1);
      t.visible = false;
      this.view.addChild(t);
      this.free.push(t);
    }
  }

  show(x: number, y: number, text: string, tint: number, scale = 0.62, rise = 60) {
    const t = this.free.pop();
    if (!t) return;
    t.text = text;
    t.tint = tint;
    t.position.set(x + (Math.random() * 30 - 15), y);
    t.alpha = 1;
    t.visible = true;
    t.scale.set(scale * 1.25);
    gsap.to(t.scale, { x: scale, y: scale, duration: 0.18, ease: 'back.out(3)' });
    gsap.to(t, { y: y - rise, duration: 0.85, ease: 'power2.out' });
    gsap.to(t, { alpha: 0, duration: 0.3, delay: 0.55, onComplete: () => { t.visible = false; this.free.push(t); } });
  }

  stop() {
    for (const t of this.view.children as BitmapText[]) { gsap.killTweensOf(t); gsap.killTweensOf(t.scale); }
  }

  clear() {
    for (const t of this.view.children as BitmapText[]) {
      gsap.killTweensOf(t); gsap.killTweensOf(t.scale);
      if (t.visible) { t.visible = false; this.free.push(t); }
    }
  }
}
