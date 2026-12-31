// Tia sét gấp khúc: dùng cho đạn kind bolt, fx lightning, chain và trúng đòn shock.
// Mỗi tia là hai dải (lớp ngoài màu chiêu, lõi trắng mảnh) trên một đường gấp khúc nối hai điểm; điểm gấp khúc bốc lại
// ngẫu nhiên vài lần mỗi giây nên tia chớp nháy như sét thật. Pool cố định, không cấp phát khi chạy.
// Hai đầu tia có thể bám đơn vị (đạn bolt bám mục tiêu đang chạy) qua hàm lấy điểm truyền vào lúc phát.
import type { Container } from 'pixi.js';
import { vfx } from './atlas';
import { Ribbon } from './Ribbon';

const N = 14;

interface Bolt {
  outer: Ribbon; core: Ribbon; live: boolean;
  t: number; dur: number; delay: number; regen: number; next: number;
  x0: number; y0: number; x1: number; y1: number; jag: number; width: number; alpha: number;
  ox: Float32Array; oy: Float32Array;
  /** Bám theo điểm động (mục tiêu đang di chuyển); null thì đứng yên. */
  follow: ((out: { x: number; y: number }) => void) | null;
}

export interface BoltOpts {
  color: number;
  /** Màu lõi (mặc định trắng). */
  core?: number;
  dur?: number;
  delay?: number;
  width?: number;
  /** Độ gấp khúc so với chiều dài (0,12 mặc định). */
  jag?: number;
  /** Số lần đổi hình mỗi giây. */
  rate?: number;
  alpha?: number;
  follow?: ((out: { x: number; y: number }) => void) | null;
}

export class Lightning {
  private pool: Bolt[] = [];
  private tmp = { x: 0, y: 0 };

  constructor(layer: Container, cap = 16) {
    for (let i = 0; i < cap; i++) {
      const outer = new Ribbon(N, vfx('beam'));
      const core = new Ribbon(N, vfx('beam'));
      layer.addChild(outer.mesh, core.mesh);
      this.pool.push({ outer, core, live: false, t: 0, dur: 0, delay: 0, regen: 0, next: 0, x0: 0, y0: 0, x1: 0, y1: 0, jag: 0, width: 0, alpha: 1, ox: new Float32Array(N), oy: new Float32Array(N), follow: null });
    }
  }

  get count() { let n = 0; for (const b of this.pool) if (b.live) n++; return n; }

  /** Tia sét từ (x0, y0) tới (x1, y1). Hết chỗ trong pool thì bỏ qua. */
  strike(x0: number, y0: number, x1: number, y1: number, o: BoltOpts) {
    const b = this.pool.find(q => !q.live);
    if (!b) return false;
    b.live = true; b.t = 0; b.dur = o.dur ?? 0.22; b.delay = o.delay ?? 0;
    b.regen = 1 / (o.rate ?? 30); b.next = 0;
    b.x0 = x0; b.y0 = y0; b.x1 = x1; b.y1 = y1;
    b.jag = o.jag ?? 0.12; b.width = o.width ?? 9; b.alpha = o.alpha ?? 1;
    b.follow = o.follow ?? null;
    b.outer.mesh.tint = o.color;
    b.core.mesh.tint = o.core ?? 0xffffff;
    b.outer.hide(); b.core.hide();
    return true;
  }

  update(dt: number) {
    for (const b of this.pool) {
      if (!b.live) continue;
      if (b.delay > 0) { b.delay -= dt; if (b.delay > 0) continue; }
      b.t += dt;
      if (b.t >= b.dur) { b.live = false; b.outer.hide(); b.core.hide(); b.follow = null; continue; }
      if (b.follow) { b.follow(this.tmp); b.x1 = this.tmp.x; b.y1 = this.tmp.y; }
      b.next -= dt;
      if (b.next <= 0) { b.next = b.regen; this.jitter(b); }
      this.draw(b);
    }
  }

  clear() { for (const b of this.pool) { b.live = false; b.follow = null; b.outer.hide(); b.core.hide(); } }

  /** Độ lệch ngang mới cho từng điểm gấp khúc (đơn vị: phần chiều dài), hai đầu bằng 0. */
  private jitter(b: Bolt) {
    let off = 0;
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);
      off += (Math.random() * 2 - 1) * b.jag * 0.9;
      off *= 0.75;
      b.ox[i] = i === 0 || i === N - 1 ? 0 : off * Math.sin(Math.PI * f) * 1.6;
      b.oy[i] = (Math.random() - 0.5) * 0.02;
    }
  }

  private draw(b: Bolt) {
    const dx = b.x1 - b.x0, dy = b.y1 - b.y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const u = b.t / b.dur;
    // Chớp sáng ngay rồi tắt dần, có nháy.
    const a = b.alpha * (u < 0.15 ? 1 : 1 - (u - 0.15) / 0.85) * (0.75 + 0.25 * Math.random());
    b.outer.mesh.alpha = a; b.core.mesh.alpha = a;
    const w = b.width * (1 - u * 0.4);
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1) + b.oy[i]!;
      const px = b.x0 + dx * f + nx * b.ox[i]! * len, py = b.y0 + dy * f + ny * b.ox[i]! * len;
      // Pháp tuyến từng đoạn: lấy theo hai điểm kề để góc gấp không bị bóp mảnh.
      const taper = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, f + 0.08));
      b.outer.set(i, px + nx * w * taper, py + ny * w * taper, px - nx * w * taper, py - ny * w * taper, 0);
      b.core.set(i, px + nx * w * 0.3 * taper, py + ny * w * 0.3 * taper, px - nx * w * 0.3 * taper, py - ny * w * 0.3 * taper, 0);
    }
    b.outer.commit(N); b.core.commit(N);
  }
}
