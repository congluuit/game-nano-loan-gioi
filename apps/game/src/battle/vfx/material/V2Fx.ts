// Hiệu ứng VFX v2: phần tử vật liệu sống theo thời gian sim, vẽ lại mỗi khung vào ba VfxBatch:
//   ink    blend thường, dưới cùng lớp ground: vệt mực tối dưới hiệu ứng để đọc được trên nền sáng (cờ inkUnder);
//   ground blend add, trên mặt đất dưới con rối: vòng ấn, dải lửa, vòng lửa;
//   glow   blend add, trên con rối: xoáy lưỡi liềm, lưỡi lửa, vệt chém, đốm than.
// Luật chuyển động: bung bằng expoOut, đang sống luôn có chuyển động (cuộn nhiễu, xoay, trôi), tan bằng
// erosion theo nhiễu, không tween tuyến tính.
import { Container } from 'pixi.js';
import type { UnitView } from '../../UnitView';
import { mat, VfxBatch } from './VfxBatch';
import type { Mat, V2Batch } from './VfxBatch';
import { rampFor, rampV } from './ramps';
import type { RampName } from './ramps';
import type { V2Frame, V2Rect, V2Tex } from './tex';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export const expoOut = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
export const sineInOut = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));

export type V2Layer = 'ink' | 'ground' | 'glow';

/** Một phần tử quad. Mọi trường số để pool dùng lại không cấp phát. */
/** Mảnh nằm trên mặt sàn có xoay quay ít nhất chừng này (rad) trong đời mảnh: ba phần tư vòng. */
const PLANE_TURN = Math.PI * 1.5;
/** Đường cong góc quay mảnh mặt sàn: 1 - (1 - u)^PLANE_EASE, nhanh lúc đầu, chậm dần khi tan. */
const PLANE_EASE = 1.8;

interface El {
  live: boolean; layer: V2Layer; frame: V2Rect;
  t: number; delay: number; dur: number;
  x: number; y: number; vx: number; vy: number; ax: number; ay: number; drag: number;
  unit: UnitView | null; ox: number; oy: number;
  /** Quỹ đạo quanh (x, y): bán kính đầu, cuối, góc, tốc độ góc, ép dọc. orbit 0 là không quay. */
  orbit: number; r0: number; r1: number; ang: number; w: number; flat: number;
  /** Cỡ (px) đầu và cuối; grow là phần đời bung ra (expoOut). */
  w0: number; h0: number; w1: number; h1: number; grow: number;
  rot: number; spin: number; rotVel: boolean; rotTan: number;
  /** Nằm trên mặt sàn (ép dọc plane, 0 là không): xoay trong mặt đất, quay nhanh rồi chậm dần tổng turn rad từ rot0. */
  plane: number; rot0: number; turn: number;
  ancX: number; ancY: number; flipY: boolean;
  ramp: number; i0: number; i1: number; alpha: number;
  fadeIn: number; fadeAt: number; soft: number;
  nvx: number; nvy: number; ns: number; nsy: number; streak: number; nx0: number; ny0: number;
}

/** Dải lửa quét theo cung elip trên mặt đất (fx band). */
interface Band {
  live: boolean; t: number; delay: number;
  cx: number; cy: number; r: number; flat: number; a0: number; a1: number; sweep: number; hold: number; fade: number;
  width: number; ramp: number; inten: number; flow: number; layer: V2Layer; ink: boolean;
}

export interface V2Opts {
  frame?: V2Frame; ramp?: RampName | number; color?: number;
  dur?: number; delay?: number; size?: number; from?: number; to?: number; flat?: number; rot?: number; spin?: number;
  inten?: number; inten2?: number; alpha?: number; layer?: V2Layer; fadeIn?: number; fadeAt?: number; soft?: number;
  vx?: number; vy?: number; ax?: number; ay?: number; drag?: number; grow?: number; anchorY?: number; flipY?: boolean;
  nvx?: number; nvy?: number; ns?: number; streak?: number; unit?: UnitView | null; stretch?: number;
}

export class V2Fx {
  readonly ink: V2Batch;
  readonly ground: V2Batch;
  readonly glow: V2Batch;
  private els: El[] = [];
  private bands: Band[] = [];
  private m: Mat = mat(0);
  private now = 0;
  /** Vẽ thêm mỗi khung trước các phần tử (rồng v2 ghi thân vào đây). */
  pre: ((v: V2Fx) => void) | null = null;

  /**
   * Ba lớp vẽ: lưới riêng trong ba ô chứa (inkSlot, groundSlot, glowSlot), hoặc mặt ghi vào lưới chung của sân (shared,
   * FxStage.v2With) để mọi atlas chung một draw call mỗi lớp. Với shared, ba ô chứa bỏ qua (truyền null).
   */
  constructor(readonly tex: V2Tex, inkSlot: Container | null, groundSlot: Container | null, glowSlot: Container | null, cap = 360,
    shared: { ink: V2Batch; ground: V2Batch; glow: V2Batch } | null = null) {
    if (shared) {
      this.ink = shared.ink; this.ground = shared.ground; this.glow = shared.glow;
    } else {
      const ink = new VfxBatch(tex, 'normal', 2048), ground = new VfxBatch(tex, 'add', 4096), glow = new VfxBatch(tex, 'add', 4096);
      inkSlot?.addChild(ink.mesh);
      groundSlot?.addChild(ground.mesh);
      glowSlot?.addChild(glow.mesh);
      this.ink = ink; this.ground = ground; this.glow = glow;
    }
    for (let i = 0; i < cap; i++) this.els.push(blank(tex.frames.dot));
    for (let i = 0; i < 8; i++) this.bands.push({ live: false, t: 0, delay: 0, cx: 0, cy: 0, r: 0, flat: 0, a0: 0, a1: 0, sweep: 0, hold: 0, fade: 0, width: 0, ramp: 0, inten: 1, flow: 1, layer: 'ground', ink: true });
  }

  get count() { let n = 0; for (const e of this.els) if (e.live) n++; return n; }

  ramp(r: RampName | number | undefined, color = 0xff6a2a): number {
    if (typeof r === 'number') return r;
    return rampV(r ?? rampFor(color));
  }

  clear() {
    for (const e of this.els) e.live = false;
    for (const b of this.bands) b.live = false;
    this.ink.begin(); this.ink.end(); this.ground.begin(); this.ground.end(); this.glow.begin(); this.glow.end();
  }

  // Phần tử

  spawn(x: number, y: number, o: V2Opts): El | null {
    const e = this.els.find(k => !k.live);
    if (!e) return null;
    const f = this.tex.frames[o.frame ?? 'dot'] ?? this.tex.frames.dot;
    const size = o.size ?? Math.max(f.w, f.h);
    const k = size / Math.max(f.w, f.h);
    const fw = f.w * k, fh = f.h * k * (o.stretch ?? 1);
    const flat = o.flat ?? 1, from = o.from ?? 1, to = o.to ?? from;
    Object.assign(e, blank(f));
    e.live = true; e.layer = o.layer ?? 'glow';
    e.delay = o.delay ?? 0; e.dur = Math.max(0.05, o.dur ?? 0.6);
    e.x = x; e.y = y; e.vx = o.vx ?? 0; e.vy = o.vy ?? 0; e.ax = o.ax ?? 0; e.ay = o.ay ?? 0; e.drag = o.drag ?? 0;
    e.unit = o.unit ?? null; if (e.unit) { e.ox = x - e.unit.root.x; e.oy = y - e.unit.root.y; }
    e.rot = o.rot ?? 0; e.spin = o.spin ?? 0;
    // Mảnh dẹt có xoay (vòng phép, trận đồ, xoáy dưới đất): xoay trong mặt sàn rồi mới ép, quay nhanh lúc bung ra rồi chậm dần
    // trong lúc tan (PLANE_TURN), thay vì elip nghiêng trượt ngang chậm. Cỡ giữ chưa ép, ép lúc vẽ.
    const plane = flat < 0.95 && e.spin !== 0;
    const pf = plane ? 1 : flat;
    e.w0 = fw * from; e.h0 = fh * from * pf; e.w1 = fw * to; e.h1 = fh * to * pf; e.grow = o.grow ?? 0.35;
    if (plane) {
      e.plane = flat; e.rot0 = e.rot;
      e.turn = Math.sign(e.spin) * Math.max(Math.abs(e.spin) * e.dur * 2, PLANE_TURN);
    }
    e.ancY = o.anchorY ?? 0.5; e.flipY = o.flipY ?? false;
    e.ramp = this.ramp(o.ramp, o.color);
    e.i0 = o.inten ?? 1.2; e.i1 = o.inten2 ?? e.i0 * 0.8; e.alpha = o.alpha ?? 1;
    e.fadeIn = o.fadeIn ?? 0.08; e.fadeAt = o.fadeAt ?? 0.45; e.soft = o.soft ?? 0.22;
    e.nvx = o.nvx ?? 0; e.nvy = o.nvy ?? -0.6; e.ns = o.ns ?? 1; e.nsy = e.ns; e.streak = o.streak ?? 0;
    e.nx0 = Math.random(); e.ny0 = Math.random();
    return e;
  }

  /** Cập nhật và vẽ lại cả ba lớp. */
  update(dt: number) {
    this.now += dt;
    this.ink.begin(); this.ground.begin(); this.glow.begin();
    this.pre?.(this);
    for (const b of this.bands) if (b.live) this.drawBand(b, dt);
    for (const e of this.els) if (e.live) this.drawEl(e, dt);
    this.ink.end(); this.ground.end(); this.glow.end();
  }

  private batch(l: V2Layer) { return l === 'ink' ? this.ink : l === 'ground' ? this.ground : this.glow; }

  private drawEl(e: El, dt: number) {
    if (e.delay > 0) { e.delay -= dt; if (e.delay > 0) return; }
    e.t += dt;
    const u = e.t / e.dur;
    if (u >= 1) { e.live = false; return; }
    // Chuyển động.
    if (e.drag) { const k = Math.exp(-e.drag * dt); e.vx *= k; e.vy *= k; }
    e.vx += e.ax * dt; e.vy += e.ay * dt;
    e.x += e.vx * dt; e.y += e.vy * dt;
    e.rot += e.spin * dt;
    let x = e.x, y = e.y;
    if (e.unit) { x = e.unit.root.x + e.ox; y = e.unit.root.y + e.oy; }
    let rot = e.rot;
    if (e.orbit) {
      e.ang += e.w * dt;
      const r = e.r0 + (e.r1 - e.r0) * sineInOut(u);
      x += Math.cos(e.ang) * r; y += Math.sin(e.ang) * r * e.flat;
      // Hướng tiếp tuyến trên elip (đã ép dọc), cộng góc gốc của mảnh.
      const tx = -Math.sin(e.ang) * Math.sign(e.w), ty = Math.cos(e.ang) * e.flat * Math.sign(e.w);
      rot = Math.atan2(ty, tx) + e.rotTan;
    } else if (e.rotVel) {
      rot = Math.atan2(e.vy, e.vx) + e.rotTan;
    }
    const g = expoOut(Math.min(1, u / Math.max(0.01, e.grow)));
    const w = e.w0 + (e.w1 - e.w0) * g, h = e.h0 + (e.h1 - e.h0) * g;
    // Hiện ra bằng erosion lùi (1 về 0), tan bằng erosion tiến.
    let ero = 0;
    if (u < e.fadeIn) ero = 1 - expoOut(u / e.fadeIn);
    else if (u > e.fadeAt) ero = Math.pow((u - e.fadeAt) / (1 - e.fadeAt), 1.15);
    const m = this.m;
    m.ramp = e.ramp; m.ero = ero; m.soft = e.soft; m.inten = e.i0 + (e.i1 - e.i0) * u; m.alpha = e.alpha;
    m.nx = e.nx0 + e.nvx * e.t; m.ny = e.ny0 + e.nvy * e.t; m.ns = e.ns; m.nsy = e.nsy * (h * (e.plane || 1) / Math.max(1, w)); m.streak = e.streak;
    if (e.plane) {
      const a = e.rot0 + e.turn * (1 - Math.pow(1 - u, PLANE_EASE));
      this.batch(e.layer).quadPlane(e.frame, x, y, w, h, a, e.plane, m, 0.5, e.ancY, e.flipY);
      return;
    }
    this.batch(e.layer).quad(e.frame, x, y, w, h, rot, m, 0.5, e.ancY, e.flipY);
  }

  // Dải quét cung

  /**
   * Dải lửa quét theo cung elip quanh (cx, cy): đầu quét chạy a0 sang a1 trong sweep giây (expoOut), phần đã quét nằm lại
   * trên đất, thớ lửa chảy theo chiều quét, giữ hold giây rồi tan từ đuôi về đầu.
   */
  band(cx: number, cy: number, o: { radius: number; flat: number; a0: number; a1: number; sweep: number; hold: number; fade: number; width: number; ramp: number; inten?: number; flow?: number; delay?: number; layer?: V2Layer; ink?: boolean }) {
    const b = this.bands.find(k => !k.live);
    if (!b) return;
    Object.assign(b, { live: true, t: 0, delay: o.delay ?? 0, cx, cy, r: o.radius, flat: o.flat, a0: o.a0, a1: o.a1, sweep: o.sweep, hold: o.hold, fade: o.fade, width: o.width, ramp: o.ramp, inten: o.inten ?? 1.4, flow: o.flow ?? 1.6, layer: o.layer ?? 'ground', ink: o.ink ?? true });
  }

  private drawBand(b: Band, dt: number) {
    if (b.delay > 0) { b.delay -= dt; if (b.delay > 0) return; }
    b.t += dt;
    const total = b.sweep + b.hold + b.fade;
    if (b.t >= total) { b.live = false; return; }
    const head = expoOut(Math.min(1, b.t / b.sweep));
    const fadeU = b.t > b.sweep + b.hold ? (b.t - b.sweep - b.hold) / b.fade : 0;
    const N = 40;
    const span = (b.a1 - b.a0) * head;
    const dir = Math.sign(b.a1 - b.a0) || 1;
    const layers: Array<[number, number, V2Layer, number]> = [
      // bề rộng, cường độ, lớp, alpha
      [b.width, b.inten, b.layer, 1],
      [b.width * 0.4, b.inten * 1.25, b.layer, 0.8]
    ];
    if (b.ink) layers.unshift([b.width * 1.15, 1, 'ink', 0.32]);
    const m = this.m;
    for (const [wid, inten, layer, alpha] of layers) {
      const bt = this.batch(layer);
      bt.stripBegin(this.tex.frames.band);
      for (let i = 0; i <= N; i++) {
        const f = i / N;                         // 0 ở đuôi (a0), 1 ở đầu quét
        const a = b.a0 + span * f;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ri = b.r - wid / 2, ro = b.r + wid / 2;
        // Bề dày vuốt ở đuôi và đầu.
        const taper = Math.min(1, f * 4) * (0.55 + 0.45 * Math.min(1, (1 - f) * 6 + (head >= 0.999 ? 0.4 : 0)));
        const rr = (ro - ri) * (1 - taper) * 0.5;
        const ax = b.cx + ca * (ro - rr), ay = b.cy + sa * (ro - rr) * b.flat;
        const bx = b.cx + ca * (ri + rr), by = b.cy + sa * (ri + rr) * b.flat;
        // Tan từ đuôi về đầu: đuôi tan trước theo fadeU.
        const ero = Math.min(1, Math.max(0, fadeU * 1.6 - f * 0.6));
        m.ramp = layer === 'ink' ? rampV('ink') : b.ramp; m.ero = Math.min(1, 0.1 + ero); m.soft = 0.35;
        m.inten = inten * (0.6 + 0.5 * f); m.alpha = alpha * Math.min(1, f * 8);
        m.ny = 0.13 + b.t * 0.15; m.nsy = 0.9; m.streak = 0.7;
        const s = (a - b.a0) * dir * b.r;       // quãng đường dọc cung (px)
        bt.stripPoint(ax, ay, bx, by, s / 180 - b.t * b.flow, m);
      }
      bt.stripEnd();
    }
  }

  // Hiệu ứng ghép sẵn

  /** Xoáy lưỡi liềm quanh một điểm (fx wisp). inward: bán kính co vào (gom), ngược lại nở ra (tan). */
  wisp(x: number, y: number, o: { count?: number; radius?: number; flat?: number; dur?: number; speed?: number; size?: number; ramp: number; inten?: number; inward?: boolean; delay?: number; layer?: V2Layer; unit?: UnitView | null }) {
    const n = o.count ?? 4, R = o.radius ?? 80, dur = o.dur ?? 1.1, sp = o.speed ?? 4.2;
    for (let i = 0; i < n; i++) {
      const thin = i % 2 === 1;
      const e = this.spawn(x, y, { frame: thin ? 'wispThin' : 'wisp', size: (o.size ?? 120) * (0.8 + Math.random() * 0.4) * (thin ? 1.15 : 1), dur: dur * (0.85 + Math.random() * 0.3), delay: (o.delay ?? 0) + i * 0.04, ramp: o.ramp, inten: (o.inten ?? 1.3) * (thin ? 0.85 : 1), inten2: (o.inten ?? 1.3) * 0.7, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.18, fadeAt: 0.5, soft: 0.3, layer: o.layer ?? 'glow', nvx: -0.9, nvy: 0.2, streak: 0.6, unit: o.unit ?? null });
      if (!e) return;
      e.orbit = 1; e.ang = (i / n) * TAU + Math.random() * 0.6; e.w = sp * (0.85 + Math.random() * 0.3);
      const r = R * (0.85 + Math.random() * 0.3);
      e.r0 = o.inward ? r * 1.5 : r * 0.6; e.r1 = o.inward ? r * 0.55 : r * 1.35;
      e.flat = o.flat ?? 0.42;
      // Mảnh 'wisp' có đầu ở dưới trái, đuôi cuộn lên phải: hướng chạy của đầu khoảng 145 độ trong ảnh.
      e.rotTan = -145 * DEG;
    }
  }

  /** Vòng ấn phẳng dưới chân (fx sigil): hiện bằng erosion lùi, xoay chậm, tan. */
  sigil(x: number, y: number, o: { size?: number; flat?: number; dur?: number; spin?: number; ramp: number; inten?: number; delay?: number; frame?: V2Frame }) {
    const size = o.size ?? 220, flat = o.flat ?? 0.4, dur = o.dur ?? 1.4;
    this.spawn(x, y, { frame: o.frame ?? 'sigil', size, flat, dur, delay: o.delay, spin: o.spin ?? 0.7, ramp: o.ramp, inten: o.inten ?? 1.25, inten2: (o.inten ?? 1.25) * 0.8, from: 0.85, to: 1.05, grow: 0.4, fadeIn: 0.22, fadeAt: 0.62, soft: 0.25, layer: 'ground', nvx: 0.25, nvy: 0.15 });
    this.spawn(x, y, { frame: 'puff', size: size * 1.1, flat, dur, delay: o.delay, ramp: 'ink', alpha: 0.28, from: 0.9, to: 1, fadeIn: 0.2, fadeAt: 0.6, layer: 'ink', nvy: 0.1 });
  }

  /** Lưỡi lửa bốc lên quanh một điểm (fx flames), rải đều trong dur giây. */
  flames(x: number, y: number, o: { count?: number; radius?: number; flat?: number; height?: number; dur?: number; life?: number; ramp: number; inten?: number; delay?: number; layer?: V2Layer }) {
    const n = o.count ?? 8, R = o.radius ?? 50, H = o.height ?? 130, spread = o.dur ?? 0.4;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * R;
      const life = (o.life ?? 0.6) * (0.75 + Math.random() * 0.5);
      const h = H * (0.6 + Math.random() * 0.6);
      this.spawn(x + Math.cos(a) * r, y + Math.sin(a) * r * (o.flat ?? 0.4), {
        frame: 'lick', size: h, dur: life, delay: (o.delay ?? 0) + (i / n) * spread, ramp: o.ramp, inten: (o.inten ?? 1.35) * (0.85 + Math.random() * 0.3), inten2: 0.7,
        from: 0.35, to: 1, grow: 0.4, anchorY: 1, fadeIn: 0.1, fadeAt: 0.3, soft: 0.35, vy: -40 - Math.random() * 60, layer: o.layer ?? 'glow',
        rot: (Math.random() - 0.5) * 0.35, spin: (Math.random() - 0.5) * 0.6, nvy: 1.6 + Math.random(), nvx: (Math.random() - 0.5) * 0.3, ns: 0.6, streak: 0.25
      });
    }
  }

  /** Đốm than, mảnh văng kéo dài theo hướng bay. */
  embers(x: number, y: number, o: { count?: number; speed?: [number, number]; angle?: number; spread?: number; gravity?: number; life?: number; size?: number; ramp: number; inten?: number }) {
    const n = o.count ?? 8;
    for (let i = 0; i < n; i++) {
      const a = (o.angle ?? -Math.PI / 2) + (Math.random() - 0.5) * (o.spread ?? 2.4);
      const sp = (o.speed?.[0] ?? 200) + Math.random() * ((o.speed?.[1] ?? 520) - (o.speed?.[0] ?? 200));
      const e = this.spawn(x, y, { frame: 'streak', size: (o.size ?? 46) * (0.6 + Math.random() * 0.6), stretch: 1.4, dur: (o.life ?? 0.45) * (0.7 + Math.random() * 0.6), ramp: o.ramp, inten: o.inten ?? 1.7, inten2: 0.9, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay: o.gravity ?? 420, drag: 2.2, from: 1, to: 0.5, fadeIn: 0.02, fadeAt: 0.4, soft: 0.2, nvx: -2 });
      if (e) e.rotVel = true;
    }
  }

  /** Trúng lửa v2 (V0): lõi chớp, vòng lửa dưới chân, lưỡi lửa bốc, đốm than, mực dưới đất. */
  fireHit(cx: number, cy: number, feet: number, power: number, ramp: number, ult: boolean) {
    const p = Math.min(ult ? 1.1 : 1.4, power);
    this.spawn(cx, cy, { frame: 'dot', size: 140 * p, dur: 0.28, ramp, inten: ult ? 1.1 : 1.5, inten2: 0.8, from: 0.4, to: 1.2, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4, nvy: -1.5 });
    this.spawn(cx, feet, { frame: 'flameRing', size: 170 * p, flat: 0.42, dur: 0.75, ramp, inten: 1.4, inten2: 0.9, from: 0.3, to: 1.25, grow: 0.45, spin: 1.4, fadeIn: 0.04, fadeAt: 0.35, soft: 0.3, layer: 'ground', nvx: 0.5 });
    this.spawn(cx, feet, { frame: 'puff', size: 160 * p, flat: 0.42, dur: 0.9, ramp: rampV('ink'), alpha: 0.35, from: 0.5, to: 1.1, fadeIn: 0.05, fadeAt: 0.4, layer: 'ink' });
    this.flames(cx, feet - 4, { count: Math.round(5 * p), radius: 30 * p, height: 115 * p, dur: 0.12, life: 0.55, ramp, inten: 1.35 });
    this.embers(cx, cy, { count: Math.round(6 * p), ramp, speed: [180, 460] });
  }

  /**
   * Trúng đòn v2 cho 10 kiểu còn lại (V2). Chỉ phần phát sáng; vật thể có viền (đá, tinh thể, giọt nước, lá,
   * tia sét) do FxStage vẽ thêm như cũ. h là chiều cao người trúng (px), (dirX, dirY) là hướng từ người đánh tới.
   */
  typeHit(type: string, cx: number, cy: number, feet: number, h: number, dirX: number, dirY: number, power: number, ramp: number, ult: boolean) {
    const p = Math.min(ult ? 1.1 : 1.4, power);
    const k = ult ? 0.8 : 1;
    const rot = Math.atan2(dirY, dirX);
    const flash = (size: number, inten = 1.4) => this.spawn(cx, cy, { frame: 'dot', size: size * p, dur: 0.22, ramp, inten: inten * k, inten2: 0.8, from: 0.4, to: 1.15, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4, nvy: -1.2 });
    const ink = (size: number, dur = 0.8, a = 0.3) => this.spawn(cx, feet, { frame: 'puff', size: size * p, flat: 0.42, dur, ramp: rampV('ink'), alpha: a, from: 0.5, to: 1.1, fadeIn: 0.05, fadeAt: 0.4, layer: 'ink' });
    switch (type) {
      case 'pierce': {
        // Tia xuyên dài dọc hướng đâm, lõi mảnh, nón tia văng ra sau lưng mục tiêu.
        const ox = cx + dirX * 30, oy = cy + dirY * 30;
        this.spawn(ox, oy, { frame: 'streak', size: 260 * p, stretch: 2.4, dur: 0.3, ramp, inten: 1.25 * k, inten2: 0.7, from: 0.4, to: 1.1, grow: 0.2, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot, nvx: -3, streak: 1 });
        this.spawn(ox, oy, { frame: 'streak', size: 200 * p, stretch: 1, dur: 0.2, ramp, inten: 1.7 * k, inten2: 1, from: 0.3, to: 1, grow: 0.2, fadeAt: 0.25, soft: 0.25, rot, nvx: -4, streak: 1 });
        flash(90);
        this.embers(cx + dirX * 20, cy, { count: Math.round(7 * p), ramp, angle: rot, spread: 0.7, speed: [500, 1000], gravity: 700, life: 0.28, size: 56, inten: 1.4 * k });
        return;
      }
      case 'blunt': {
        // Sóng chấn sát đất, bụi đất tỏa ngang (blend thường), tia văng ngắn.
        this.spawn(cx, feet, { frame: 'ring', size: 190 * p, flat: 0.4, dur: 0.45, ramp, inten: 1.2 * k, inten2: 0.6, from: 0.25, to: 1.25, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.8 });
        for (let i = 0; i < 3; i++) {
          const s = i === 0 ? -1 : i === 1 ? 1 : 0;
          this.spawn(cx + s * 16, feet - 8, { frame: 'puff', size: 110 * p, flat: 0.55, dur: 0.75, ramp: rampV('earth'), inten: 0.7, alpha: 0.5, from: 0.4, to: 1.3, grow: 0.6, fadeIn: 0.05, fadeAt: 0.35, soft: 0.4, layer: 'ink', vx: s * 120, drag: 3, vy: -12, nvy: -0.4 });
        }
        flash(80, 1.2);
        this.embers(cx, cy, { count: Math.round(5 * p), ramp, speed: [280, 640], gravity: 1300, life: 0.3, size: 42, inten: 1.3 * k });
        return;
      }
      case 'ice': {
        // Chớp lạnh, vòng băng gai dưới chân, mảnh băng văng (thêm tinh thể có viền ở FxStage), sương sát đất.
        flash(130, 1.5);
        this.spawn(cx, feet, { frame: 'flameRing', size: 170 * p, flat: 0.42, dur: 0.8, ramp, inten: 1.25 * k, inten2: 0.8, from: 0.4, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.45, soft: 0.3, layer: 'ground', spin: 0.4, nvx: 0.2, nvy: 0.1 });
        this.spawn(cx, feet - 6, { frame: 'puff', size: 190 * p, flat: 0.4, dur: 1.0, ramp, inten: 0.55, inten2: 0.3, from: 0.5, to: 1.2, grow: 0.6, fadeIn: 0.1, fadeAt: 0.4, soft: 0.45, layer: 'ground', nvx: 0.25 });
        this.embers(cx, cy, { count: Math.round(7 * p), ramp, speed: [220, 520], gravity: 1400, life: 0.45, size: 40, inten: 1.5 * k });
        ink(150, 0.9, 0.22);
        return;
      }
      case 'shock': {
        // Chớp lam trắng, hai nét gió điện xoáy nhanh quanh thân, tia điện văng (tia sét gấp khúc ở FxStage).
        flash(120, 1.6);
        this.wisp(cx, cy, { count: 2, radius: h * 0.35, flat: 0.8, dur: 0.32, speed: 14, size: 95 * p, ramp, inten: 1.3 * k });
        this.embers(cx, cy, { count: Math.round(8 * p), ramp, speed: [350, 850], gravity: 300, life: 0.18, size: 44, inten: 1.7 * k });
        return;
      }
      case 'poison': {
        // Mây độc sủi lên, lưỡi lửa độc nhỏ, vũng độc nằm lại dưới chân.
        for (let i = 0; i < 3; i++) this.spawn(cx + (i - 1) * 18, cy + 8, { frame: 'puff', size: 95 * p, dur: 0.7 + i * 0.1, delay: i * 0.05, ramp, inten: 0.75 * k, inten2: 0.5, from: 0.4, to: 1.2, grow: 0.6, fadeIn: 0.05, fadeAt: 0.35, soft: 0.45, vy: -55, nvy: 0.8, ns: 1.6 });
        this.flames(cx, feet - 4, { count: Math.round(4 * p), radius: 24 * p, height: 70 * p, dur: 0.15, life: 0.5, ramp, inten: 1.15 * k });
        this.spawn(cx, feet, { frame: 'puff', size: 170 * p, flat: 0.32, dur: 1.2, ramp, inten: 0.8, inten2: 0.5, from: 0.5, to: 1.05, grow: 0.4, fadeIn: 0.05, fadeAt: 0.6, soft: 0.4, layer: 'ground', nvx: 0.2, ns: 1.5 });
        ink(150, 1.2, 0.28);
        return;
      }
      case 'water': {
        // Bắn nước: hai nét sóng cuộn quanh, giọt văng, gợn sóng kép dưới chân.
        flash(100, 1.2);
        this.wisp(cx, cy, { count: 2, radius: h * 0.3, flat: 0.6, dur: 0.45, speed: 8, size: 110 * p, ramp, inten: 1.15 * k });
        for (let i = 0; i < 2; i++) this.spawn(cx, feet, { frame: 'ring', size: 160 * p, flat: 0.38, dur: 0.6, delay: i * 0.14, ramp, inten: 1.0 * k, inten2: 0.5, from: 0.2, to: 1.2 - i * 0.3, grow: 0.7, fadeIn: 0.02, fadeAt: 0.35, soft: 0.35, layer: 'ground', nvx: 0.6 });
        this.embers(cx, cy, { count: Math.round(6 * p), ramp, speed: [200, 460], gravity: 1300, life: 0.4, size: 40, inten: 1.4 * k });
        return;
      }
      case 'wind': {
        // Lốc gió ba nét xoáy nhanh quanh thân, một vệt gió chém lệch hướng đánh (lá, lông vũ ở FxStage).
        this.wisp(cx, cy, { count: 3, radius: h * 0.42, flat: 0.5, dur: 0.55, speed: 11, size: 115 * p, ramp, inten: 1.1 * k });
        this.spawn(cx, cy, { frame: 'wispThin', size: 170 * p, dur: 0.3, ramp, inten: 1.2 * k, inten2: 0.6, from: 0.6, to: 1.1, grow: 0.25, fadeAt: 0.3, soft: 0.3, rot: rot + 0.4, nvx: -3, streak: 1 });
        return;
      }
      case 'holy': {
        // Cột sáng rọi xuống người trúng, vòng ấn nhỏ dưới chân, đốm sáng bay lên.
        this.spawn(cx, feet + 6 - h * 1.1, { frame: 'streak', size: h * 2.2, stretch: 2.2, dur: 0.5, ramp, inten: 1.25 * k, inten2: 0.6, from: 0.6, to: 1, grow: 0.25, fadeIn: 0.04, fadeAt: 0.4, soft: 0.35, rot: -Math.PI / 2, anchorY: 0.5, nvx: 1.6, streak: 1 });
        this.sigil(cx, feet, { size: 140 * p, dur: 0.7, spin: 2, ramp, inten: 1.1 * k });
        this.embers(cx, cy, { count: Math.round(6 * p), ramp, angle: -Math.PI / 2, spread: 1.6, speed: [90, 260], gravity: -120, life: 0.6, size: 30, inten: 1.5 * k });
        return;
      }
      case 'dark': {
        // Khói mực tím nở ra (blend thường), xoáy tối, mảnh tối văng.
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          this.spawn(cx + Math.cos(a) * 14, cy + Math.sin(a) * 10, { frame: 'puff', size: 120 * p, dur: 0.8, delay: i * 0.04, ramp: rampV('dark'), inten: 0.45, alpha: 0.8, from: 0.4, to: 1.4, grow: 0.6, fadeIn: 0.05, fadeAt: 0.35, soft: 0.45, layer: 'ink', vx: Math.cos(a) * 50, vy: -30, drag: 2, nvy: -0.6, ns: 1.4 });
        }
        this.spawn(cx, cy, { frame: 'vortex', size: 150 * p, dur: 0.5, ramp, inten: 1.15 * k, inten2: 0.6, from: 0.4, to: 1.1, grow: 0.35, fadeIn: 0.02, fadeAt: 0.35, soft: 0.35, spin: -6, nvx: 0.4 });
        this.embers(cx, cy, { count: Math.round(5 * p), ramp, speed: [160, 400], gravity: 250, life: 0.35, size: 38, inten: 1.3 * k });
        return;
      }
      case 'magic':
      default: {
        // Phép: xoáy nhanh tại thân, vòng phép đứng, hai nét phép quay quanh, mảnh sáng văng.
        flash(110, 1.3);
        this.spawn(cx, cy, { frame: 'vortex', size: 150 * p, dur: 0.45, ramp, inten: 1.2 * k, inten2: 0.6, from: 0.3, to: 1.05, grow: 0.3, fadeIn: 0.02, fadeAt: 0.3, soft: 0.35, spin: 7, nvx: 0.6 });
        this.spawn(cx, cy, { frame: 'ring', size: 150 * p, flat: 0.9, dur: 0.35, ramp, inten: 1.1 * k, inten2: 0.5, from: 0.2, to: 1.1, grow: 0.45, fadeAt: 0.3, soft: 0.35, nvx: 0.8 });
        this.wisp(cx, cy, { count: 2, radius: h * 0.32, flat: 0.7, dur: 0.4, speed: 10, size: 90 * p, ramp, inten: 1.1 * k });
        this.embers(cx, cy, { count: Math.round(6 * p), ramp, speed: [200, 520], gravity: 380, life: 0.4, size: 40, inten: 1.4 * k });
        return;
      }
    }
  }

  /** Chém v2: vệt chém lớn xoay theo hướng vung, tia văng theo hướng vung. */
  cutHit(cx: number, cy: number, dirX: number, dirY: number, power: number, ramp: number, ult = false) {
    // Tuyệt kỹ đã có vệt chém lớn trong timeline: vệt trên từng người nhỏ lại để không cháy trắng cả cụm.
    const p = Math.min(ult ? 0.75 : 1.4, power);
    const rot = Math.atan2(dirY, dirX);
    // Mảnh slashArc: mép sắc ở dưới trái, đuôi lên phải; quay sao cho hướng đuôi tới mép là hướng vung.
    this.spawn(cx, cy, { frame: 'slashArc', size: 190 * p, dur: 0.38, ramp, inten: 1.3, inten2: 0.8, from: 0.6, to: 1.15, grow: 0.25, fadeIn: 0.02, fadeAt: 0.3, soft: 0.25, rot: rot + 2.4, nvx: -2.4, streak: 0.9 });
    this.spawn(cx, cy, { frame: 'dot', size: 90 * p, dur: 0.18, ramp, inten: 1.4, from: 0.5, to: 1.1, fadeAt: 0.2, soft: 0.4 });
    this.embers(cx, cy, { count: Math.round(7 * p), ramp, angle: rot, spread: 1.2, speed: [380, 900], gravity: 900, life: 0.32, size: 52 });
  }
}

function blank(frame: V2Rect): El {
  return {
    live: false, layer: 'glow', frame, t: 0, delay: 0, dur: 1,
    x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, drag: 0, unit: null, ox: 0, oy: 0,
    orbit: 0, r0: 0, r1: 0, ang: 0, w: 0, flat: 1,
    w0: 1, h0: 1, w1: 1, h1: 1, grow: 0.35, rot: 0, spin: 0, rotVel: false, rotTan: 0, plane: 0, rot0: 0, turn: 0, ancX: 0.5, ancY: 0.5, flipY: false,
    ramp: 0, i0: 1, i1: 1, alpha: 1, fadeIn: 0.08, fadeAt: 0.45, soft: 0.22,
    nvx: 0, nvy: 0, ns: 1, nsy: 1, streak: 0, nx0: 0, ny0: 0
  };
}
