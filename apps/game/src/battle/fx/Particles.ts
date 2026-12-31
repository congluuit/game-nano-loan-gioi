// Particle có pool cố định: cấp phát hết lúc tạo, không `new` trong trận.
// Học từ @pixi/particle-emitter (bản fork cho Pixi 8 của spd789562, MIT): giá trị đổi theo vòng đời (màu đầu, màu cuối,
// cỡ đầu, cỡ cuối), xoay theo hướng bay cho tia lửa, vùng phát hình tròn hoặc đoạn thẳng. Viết lại gọn, không phụ thuộc.
// Mọi mảnh lấy từ atlas VFX (ParticleContainer bắt buộc chung một nguồn texture).
import { Particle, ParticleContainer } from 'pixi.js';
import type { BLEND_MODES, Texture } from 'pixi.js';
import { vfx } from '../vfx/atlas';
import type { VfxFrame } from '../vfx/atlas';

interface Live {
  p: Particle; vx: number; vy: number; life: number; max: number; g: number; s0: number; s1: number; drag: number;
  c0: number; c1: number; spin: number; stretch: number; floor: number; fadeIn: number; a0: number; align: boolean;
}

/**
 * Trần số hạt sống dùng chung cho mọi bộ hạt của một trận (dưới 150 mỗi tuyệt kỹ). Khi nhiều tuyệt kỹ
 * diễn chồng nhau, hạt mới bị bớt theo mức ưu tiên; hạt đang bay không bao giờ bị cắt.
 *   priority 2 (phản hồi trúng đòn): dùng hết chỗ còn lại tới trần, không bao giờ vượt trần.
 *   priority 1 (mặc định, thân hiệu ứng): trần 92%, bớt dần khi gần tới; 8% trên cùng luôn chừa cho phản hồi trúng đòn
 *   nên cú đánh không câm cả khi nhiều tuyệt kỹ chồng nhau.
 *   priority 0 (trang trí: bụi, lá, đá, lửa âm ỉ, đốm đuôi đạn): dùng trần thấp hơn (70%), bớt sớm hơn.
 */
export class ParticleBudget {
  live = 0;
  peak = 0;
  dropped = 0;
  constructor(public cap = 150) {}

  /** Số hạt được phép phát trong count hạt yêu cầu. */
  allow(count: number, priority: 0 | 1 | 2) {
    if (priority === 2) {
      // Phản hồi trúng đòn dùng hết chỗ còn lại tới trần (mức 1 dừng ở 92% nên luôn còn chỗ).
      const ok = Math.min(count, Math.max(0, Math.floor(this.cap - this.live)));
      this.dropped += count - ok;
      return ok;
    }
    const cap = this.cap * (priority === 0 ? 0.7 : 0.92);
    const room = cap - this.live;
    if (room <= 0) { this.dropped += count; return 0; }
    // Còn rộng (dưới 70% trần của mức này) thì phát đủ; gần đầy thì bớt theo tỉ lệ chỗ còn lại.
    const soft = cap * 0.3;
    const n = room >= soft ? count : Math.max(1, Math.round(count * room / soft));
    const ok = Math.min(n, Math.ceil(room));
    this.dropped += count - ok;
    return ok;
  }
}

export interface BurstOpts {
  count: number;
  color: number;
  /** Màu cuối vòng đời (mặc định giữ nguyên). Tia lửa: trắng sang màu chiêu. */
  color2?: number;
  speed?: [number, number];
  life?: [number, number];
  gravity?: number;
  size?: number;
  /** Cỡ cuối vòng đời, nhân với size (mặc định 0,4: co dần). Bụi nở ra thì đặt lớn hơn 1. */
  size2?: number;
  /** Góc phát (radian) và độ tỏa; mặc định tỏa tròn. */
  angle?: number;
  spread?: number;
  drag?: number;
  frame?: VfxFrame;
  /** Kéo dài hạt theo vận tốc (tia lửa): scaleX nhân thêm (1 + tốc độ * stretch / 1000). Bật luôn xoay theo hướng bay. */
  stretch?: number;
  /** Tốc độ xoay (radian/giây), lấy ngẫu nhiên trong khoảng, dấu ngẫu nhiên. */
  spin?: [number, number];
  /** Vùng phát: bán kính quanh điểm, hoặc đoạn thẳng từ điểm tới điểm + line. */
  radius?: number;
  line?: { dx: number; dy: number };
  /** Mặt đất (y tuyệt đối): hạt rơi chạm thì nảy nhẹ rồi trượt (đá vụn). */
  floor?: number;
  /** Tỉ lệ vòng đời dùng để hiện dần (bụi, lửa); mặc định hiện ngay. */
  fadeIn?: number;
  alpha?: number;
  /** Góc ban đầu ngẫu nhiên (lá, đá, mảnh sáng). */
  randomRotation?: boolean;
  /** Ép vận tốc dọc lúc phát: bụi tỏa ngang trên mặt đất thì đặt khoảng 0,35. */
  flat?: number;
  /** Mức ưu tiên khi chạm trần số hạt (ParticleBudget), mặc định 1. */
  priority?: 0 | 1 | 2;
}

export class Particles {
  readonly view: ParticleContainer;
  private free: Live[] = [];
  private live: Live[] = [];
  private tex = new Map<VfxFrame, Texture>();

  constructor(capacity = 600, blend: BLEND_MODES = 'add', private budget: ParticleBudget | null = null) {
    this.view = new ParticleContainer({ dynamicProperties: { position: true, scale: true, rotation: true, color: true, uvs: true } });
    this.view.blendMode = blend;
    const glow = vfx('glow');
    for (let i = 0; i < capacity; i++) {
      this.free.push({
        p: new Particle({ texture: glow, anchorX: 0.5, anchorY: 0.5 }), vx: 0, vy: 0, life: 0, max: 1, g: 0, s0: 1, s1: 0.4,
        drag: 0, c0: 0xffffff, c1: 0xffffff, spin: 0, stretch: 0, floor: 1e9, fadeIn: 0, a0: 1, align: false
      });
    }
  }

  get count() { return this.live.length; }

  private frame(name: VfxFrame) {
    let t = this.tex.get(name);
    if (!t) { t = vfx(name); this.tex.set(name, t); }
    return t;
  }

  burst(x: number, y: number, o: BurstOpts) {
    const [smin, smax] = o.speed ?? [200, 700];
    const [lmin, lmax] = o.life ?? [0.35, 0.8];
    const spread = o.spread ?? Math.PI * 2;
    const base = (o.angle ?? 0) - spread / 2;
    const tex = this.frame(o.frame ?? 'glow');
    const size = o.size ?? 0.5;
    const stretch = o.stretch ?? 0;
    const count = this.budget ? this.budget.allow(o.count, o.priority ?? 1) : o.count;
    for (let i = 0; i < count; i++) {
      const q = this.free.pop();
      if (!q) return;   // hết pool thì bỏ bớt hạt, không cấp phát thêm
      const a = base + Math.random() * spread;
      const sp = smin + Math.random() * (smax - smin);
      q.vx = Math.cos(a) * sp; q.vy = Math.sin(a) * sp * (o.flat ?? 1);
      q.life = 0; q.max = lmin + Math.random() * (lmax - lmin);
      q.g = o.gravity ?? 900; q.drag = o.drag ?? 0;
      q.s0 = size * (0.6 + Math.random() * 0.8);
      q.s1 = o.size2 ?? 0.4;
      q.c0 = o.color; q.c1 = o.color2 ?? o.color;
      q.stretch = stretch; q.align = stretch > 0;
      q.spin = o.spin ? (o.spin[0] + Math.random() * (o.spin[1] - o.spin[0])) * (Math.random() < 0.5 ? -1 : 1) : 0;
      q.floor = o.floor ?? 1e9;
      q.fadeIn = o.fadeIn ?? 0;
      q.a0 = o.alpha ?? 1;
      let px = x, py = y;
      if (o.radius) { const r = Math.sqrt(Math.random()) * o.radius, b = Math.random() * Math.PI * 2; px += Math.cos(b) * r; py += Math.sin(b) * r * 0.6; }
      if (o.line) { const u = Math.random(); px += o.line.dx * u; py += o.line.dy * u; }
      const p = q.p;
      p.texture = tex;
      p.x = px; p.y = py; p.tint = q.c0; p.alpha = q.fadeIn > 0 ? 0 : q.a0;
      p.rotation = q.align ? a : o.randomRotation ? Math.random() * Math.PI * 2 : 0;
      p.scaleX = p.scaleY = q.s0;
      this.view.addParticle(p);
      this.live.push(q);
      if (this.budget) { this.budget.live++; if (this.budget.live > this.budget.peak) this.budget.peak = this.budget.live; }
    }
  }

  update(dt: number) {
    if (dt <= 0) return;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const q = this.live[i]!;
      q.life += dt;
      if (q.life >= q.max) {
        this.view.removeParticle(q.p);
        this.live[i] = this.live[this.live.length - 1]!;
        this.live.pop();
        this.free.push(q);
        if (this.budget) this.budget.live--;
        continue;
      }
      const k = Math.max(0, 1 - q.drag * dt);
      q.vx *= k; q.vy = q.vy * k + q.g * dt;
      const p = q.p;
      p.x += q.vx * dt; p.y += q.vy * dt;
      if (p.y > q.floor && q.vy > 0) { p.y = q.floor; q.vy *= -0.35; q.vx *= 0.6; q.spin *= 0.5; }
      const u = q.life / q.max, t = 1 - u;
      p.alpha = q.a0 * (q.fadeIn > 0 && u < q.fadeIn ? u / q.fadeIn : t);
      const s = q.s0 * (1 + (q.s1 - 1) * u);
      if (q.align) {
        const sp = Math.sqrt(q.vx * q.vx + q.vy * q.vy);
        p.rotation = Math.atan2(q.vy, q.vx);
        p.scaleX = s * (1 + sp * q.stretch / 1000); p.scaleY = s;
      } else {
        p.scaleX = p.scaleY = s;
        if (q.spin) p.rotation += q.spin * dt;
      }
      if (q.c0 !== q.c1) p.tint = lerpColor(q.c0, q.c1, u);
    }
  }

  clear() {
    for (const q of this.live) { this.view.removeParticle(q.p); this.free.push(q); }
    if (this.budget) this.budget.live -= this.live.length;
    this.live.length = 0;
  }
}

export function lerpColor(a: number, b: number, t: number) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}
