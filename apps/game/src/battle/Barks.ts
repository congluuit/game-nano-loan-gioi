// Bóng thoại tướng trong trận (câu lấy từ story/barks.ts qua nextBark). Theo: vào trận 1 đến 2 tướng phe ta,
// bị hạ một câu ngắn, thắng trận người gây sát thương nhiều nhất nói. Giới hạn số bóng cùng lúc để cụm hỗn chiến không
// rối chữ; bóng chạy theo thời gian thật (đọc được cả khi trận x3 hay slow-mo) và bám theo đầu tướng.
// Pool cố định: khung kéo giãn 9 mảnh và đuôi lấy từ atlas VFX, chữ là BitmapText, cùng blend thường nên chung batch
// với số bay.
import { BitmapText, Container, NineSliceSprite, Sprite } from 'pixi.js';
import { FONT_BARK } from './host';
import { LOGICAL_W } from './layout';
import type { UnitView } from './UnitView';
import { vfx } from './vfx/atlas';
import { PAL } from './palette';

const MAX = 2;            // tối đa bóng cùng lúc
const PAD_X = 14, PAD_Y = 9;
const TEXT_W = 250;       // bề ngang chữ tối đa trước khi xuống dòng (px logic)
const SCALE = 0.72;       // font cài ở 24 px, hiện khoảng 17 px logic

interface Bubble { root: Container; box: NineSliceSprite; tail: Sprite; text: BitmapText; unit: UnitView | null; t: number; life: number }

export class Barks {
  readonly view = new Container();
  private pool: Bubble[] = [];

  constructor() {
    for (let i = 0; i < MAX + 1; i++) {
      const root = new Container();
      const box = new NineSliceSprite({ texture: vfx('bubble'), leftWidth: 18, rightWidth: 18, topHeight: 18, bottomHeight: 18 });
      const tail = new Sprite(vfx('bubbleTail'));
      tail.anchor.set(0.5, 0);
      const text = new BitmapText({ text: ' ', style: { fontFamily: FONT_BARK, fontSize: 24, wordWrap: true, wordWrapWidth: TEXT_W / SCALE, align: 'center' } });
      text.tint = PAL.inkbrown;
      text.scale.set(SCALE);
      text.anchor.set(0.5, 0.5);
      root.addChild(box, tail, text);
      root.visible = false;
      this.view.addChild(root);
      this.pool.push({ root, box, tail, text, unit: null, t: 0, life: 0 });
    }
  }

  get count() { return this.pool.filter(b => b.root.visible).length; }

  /** Tướng này nói được ngay không cần force: còn chỗ cho bóng mới, hoặc đang có bóng của chính nó. */
  free(unit: UnitView) { return this.count < MAX || this.pool.some(q => q.root.visible && q.unit === unit); }

  /**
   * Cho một tướng nói câu text trong life giây thật. Đã đủ MAX bóng thì bỏ câu (trừ force: thay bóng cũ nhất).
   * Tướng đang có bóng thì thay câu của chính bóng đó.
   */
  say(unit: UnitView, text: string | undefined, life = 1.5, force = false) {
    if (!text) return false;
    let b = this.pool.find(q => q.root.visible && q.unit === unit);
    if (!b) {
      const live = this.pool.filter(q => q.root.visible);
      if (live.length >= MAX) {
        if (!force) return false;
        b = live.reduce((a, q) => (q.t > a.t ? q : a));
      } else {
        b = this.pool.find(q => !q.root.visible)!;
      }
    }
    b.text.text = text;
    const w = Math.max(60, b.text.width + PAD_X * 2), h = b.text.height + PAD_Y * 2;
    b.box.width = w; b.box.height = h;
    b.box.position.set(-w / 2, -h);
    b.text.position.set(0, -h / 2);
    b.tail.position.set(0, -4);
    b.unit = unit; b.t = 0; b.life = life;
    b.root.visible = true;
    b.root.alpha = 0;
    this.place(b);
    return true;
  }

  update(realDt: number) {
    for (const b of this.pool) {
      if (!b.root.visible) continue;
      b.t += realDt;
      if (b.t >= b.life) { b.root.visible = false; b.unit = null; continue; }
      // Bật ra (0,12 giây, hơi vượt cỡ) rồi mờ dần 0,2 giây cuối.
      const pop = Math.min(1, b.t / 0.12);
      const s = pop < 1 ? 0.6 + 0.5 * pop - 0.1 * pop * pop : 1;
      b.root.scale.set(s);
      b.root.alpha = Math.min(1, b.t / 0.06, (b.life - b.t) / 0.2);
      this.place(b);
    }
    this.unstack();
  }

  clear() { for (const b of this.pool) { b.root.visible = false; b.unit = null; } }

  /** Trên tên và thanh máu (mũi đuôi cách đỉnh đầu 40 px), kẹp trong mép sân để chữ không tràn ra ngoài. */
  private place(b: Bubble) {
    const u = b.unit;
    if (!u) return;
    const half = b.box.width / 2;
    const x = u.root.x + u.body.x;
    const cx = Math.max(half + 8, Math.min(LOGICAL_W - half - 8, x));
    b.root.position.set(cx, u.root.y + u.body.y - u.height - 54);
    // Đuôi luôn chỉ đúng đầu tướng dù khung bị kẹp lệch.
    b.tail.x = Math.max(-half + 16, Math.min(half - 16, x - cx));
  }

  /** Hai tướng đứng sát nhau thì bóng mới hơn đẩy lên trên bóng cũ, không đè chữ lên nhau. */
  private unstack() {
    const live = this.pool.filter(b => b.root.visible).sort((a, b) => b.t - a.t);
    for (let i = 1; i < live.length; i++) {
      const b = live[i]!;
      for (let j = 0; j < i; j++) {
        const a = live[j]!;
        const overlapX = Math.abs(a.root.x - b.root.x) < (a.box.width + b.box.width) / 2 + 4;
        const aTop = a.root.y - a.box.height, bTop = b.root.y - b.box.height;
        const overlapY = b.root.y > aTop - 4 && bTop < a.root.y + 4;
        if (overlapX && overlapY) b.root.y = aTop - 6;
      }
    }
  }
}
