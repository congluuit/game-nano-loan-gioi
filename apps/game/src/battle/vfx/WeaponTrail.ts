// Vệt sáng bám theo lưỡi vũ khí khi vung. Mỗi khung đọc ma trận xương weapon của con rối, lấy hai điểm trên trục vũ khí
// (chân lưỡi và mũi), lưu thành mẫu có thời điểm sinh; nối các mẫu thành dải, nội suy Catmull-Rom giữa hai mẫu để vệt
// cong mượt cả khi vung nhanh (60 khung mà kích quét 150 độ trong 0,1 giây chỉ có 6 mẫu).
// Hai lớp: lớp ngoài màu theo tướng hoặc chiêu, lớp lõi sáng mảnh sát mép mũi. Không cấp phát trong update.
import type { Container } from 'pixi.js';
import type { Puppet } from '../puppet/Puppet';
import { vfx } from './atlas';
import { Ribbon } from './Ribbon';
import type { TrailStyle } from './types';

export interface TrailSource {
  readonly puppet: Puppet;
  /** Đổi điểm trong hệ con rối sang hệ sân (world), ghi vào out. */
  toWorld(px: number, py: number, out: { x: number; y: number }): { x: number; y: number };
}

const CAP = 14;        // số mẫu tối đa
const SUB = 4;         // số đoạn nội suy giữa hai mẫu
const POINTS = (CAP - 1) * SUB + 1;
/** Nhát phụ của chuỗi động tác: vệt bắt đầu chừng này trước mốc (giây animation), tắt sau mốc như hit (window[1]). */
const BEAT_LEAD = 0.16;

export const DEFAULT_TRAIL: Required<TrailStyle> = { color: '#ffffff', core: '#ffffff', life: 0.13, base: 0.38, width: 1, window: [0.5, 0.12], alpha: 1 };

export class WeaponTrail {
  private outer: Ribbon;
  private core: Ribbon;
  private bx = new Float32Array(CAP); private by = new Float32Array(CAP);
  private tx = new Float32Array(CAP); private ty = new Float32Array(CAP);
  private born = new Float32Array(CAP);
  private n = 0;
  private now = 0;
  private tmp = { x: 0, y: 0 };
  private life = DEFAULT_TRAIL.life;
  private base = DEFAULT_TRAIL.base;
  private width = DEFAULT_TRAIL.width;
  private win: [number, number] = [0.5, 0.12];
  /** Hướng mũi vũ khí đang quét (đơn vị), để vệt cắt trúng đòn xoay đúng chiều vung. */
  dirX = 1; dirY = 0.4;
  /** Mũi vũ khí lúc cuối (world). */
  tipX = 0; tipY = 0;

  constructor(layer: Container, private src: TrailSource) {
    this.outer = new Ribbon(POINTS, vfx('trail'));
    this.core = new Ribbon(POINTS, vfx('trail'));
    layer.addChild(this.outer.mesh, this.core.mesh);
  }

  /** Đặt kiểu vệt cho đòn sắp ra. */
  style(s: Required<TrailStyle>) {
    this.outer.mesh.tint = s.color;
    this.core.mesh.tint = s.core;
    this.outer.mesh.alpha = s.alpha;
    this.core.mesh.alpha = s.alpha;
    this.life = s.life; this.base = s.base; this.width = s.width; this.win = s.window;
  }

  clear() { this.n = 0; this.outer.hide(); this.core.hide(); }

  destroy() { this.outer.mesh.destroy(); this.core.mesh.destroy(); }

  update(dt: number) {
    this.now += dt;
    const p = this.src.puppet;
    const def = p.animDef;
    const t = p.animTime;
    let emit = def.hit !== undefined && p.hasWeapon && this.outer.mesh.alpha > 0;
    if (emit) {
      emit = t >= def.hit! * this.win[0] && t <= def.hit! + this.win[1];
      // Chuỗi động tác: vệt cũng hiện quanh từng nhát phụ (AnimDef.beats).
      const beats = def.beats;
      if (!emit && beats) for (let i = 0; i < beats.length; i++) {
        const b = beats[i]!;
        if (t >= b - BEAT_LEAD && t <= b + this.win[1]) { emit = true; break; }
      }
    }
    if (emit && dt > 0) this.sample();
    // Bỏ mẫu già (mẫu mới ở đầu mảng).
    while (this.n > 0 && this.now - this.born[this.n - 1]! > this.life) this.n--;
    if (this.n < 2) { this.outer.hide(); this.core.hide(); return; }
    this.build();
  }

  private sample() {
    const p = this.src.puppet, o = this.tmp;
    p.weaponPoint(1, o); this.src.toWorld(o.x, o.y, o);
    const tx = o.x, ty = o.y;
    p.weaponPoint(this.base, o); this.src.toWorld(o.x, o.y, o);
    // Mép mũi kéo dài thêm theo hệ số width (vệt hơi vượt lưỡi trông dứt khoát hơn).
    const ex = tx + (tx - o.x) * (this.width - 1), ey = ty + (ty - o.y) * (this.width - 1);
    if (this.n > 0) {
      const dx = tx - this.tx[0]!, dy = ty - this.ty[0]!, len = Math.hypot(dx, dy);
      if (len < 0.5) { this.born[0] = this.now; return; }   // đứng yên: chỉ làm mới mẫu đầu
      this.dirX = dx / len; this.dirY = dy / len;
    }
    const m = Math.min(this.n, CAP - 1);
    for (let i = m; i > 0; i--) {
      this.bx[i] = this.bx[i - 1]!; this.by[i] = this.by[i - 1]!;
      this.tx[i] = this.tx[i - 1]!; this.ty[i] = this.ty[i - 1]!; this.born[i] = this.born[i - 1]!;
    }
    this.bx[0] = o.x; this.by[0] = o.y; this.tx[0] = ex; this.ty[0] = ey; this.born[0] = this.now;
    this.tipX = tx; this.tipY = ty;
    this.n = m + 1;
  }

  private build() {
    const n = this.n;
    let k = 0;
    for (let i = 0; i < n - 1; i++) {
      const i0 = Math.max(0, i - 1), i2 = i + 1, i3 = Math.min(n - 1, i + 2);
      for (let s = 0; s < SUB; s++) {
        const f = s / SUB;
        this.put(k++, i0, i, i2, i3, f);
      }
    }
    this.put(k++, Math.max(0, n - 3), n - 2, n - 1, n - 1, 1);
    this.outer.commit(k);
    this.core.commit(k);
  }

  /** Catmull-Rom giữa mẫu i1 và i2 tại f, ghi điểm thứ k của cả hai lớp. */
  private put(k: number, i0: number, i1: number, i2: number, i3: number, f: number) {
    const ax = cr(this.tx[i0]!, this.tx[i1]!, this.tx[i2]!, this.tx[i3]!, f);
    const ay = cr(this.ty[i0]!, this.ty[i1]!, this.ty[i2]!, this.ty[i3]!, f);
    const bx = cr(this.bx[i0]!, this.bx[i1]!, this.bx[i2]!, this.bx[i3]!, f);
    const by = cr(this.by[i0]!, this.by[i1]!, this.by[i2]!, this.by[i3]!, f);
    const age = this.now - (this.born[i1]! + (this.born[i2]! - this.born[i1]!) * f);
    const u = Math.min(1, Math.max(0, age / this.life));
    this.outer.set(k, ax, ay, bx, by, u);
    // Lõi: 35% bề rộng sát mép mũi.
    this.core.set(k, ax, ay, ax + (bx - ax) * 0.35, ay + (by - ay) * 0.35, Math.min(1, u * 1.35));
  }
}

function cr(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
