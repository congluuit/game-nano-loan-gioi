// Đạn của đòn đánh xa (sự kiện sim shoot) và của timeline (fx projectile, rain, slashwave), theo ProjectileSpec ở types.ts.
// Thay cho chấm sáng nhỏ cũ: đầu đạn có hình theo kind (18 loại, vẽ bằng code trong atlas VFX hoặc ảnh riêng tex), quầng
// sáng, đuôi vệt bằng Ribbon, chớp ở mũi vũ khí lúc bắn, nổ theo kind lúc trúng (BattleView vẽ thêm hit theo kiểu đòn
// khi sự kiện impact của sim tới, cùng lúc đạn chạm). Vồng theo arc, xoay theo spin, lượn sóng theo kind, nhiều viên tỏa
// quạt theo count và spread (chỉ viên đầu bay đúng mục tiêu, các viên còn lại cắm quanh đó).
// Pool cố định: mỗi viên có sẵn sprite đầu (blend thường và add), quầng, đuôi lửa, dải đuôi và vòng lịch sử vị trí.
// Lớp vẽ: dải đuôi, quầng, đầu add nằm trong lớp glow của FxStage (chung batch với hạt sáng), đầu blend thường nằm ở lớp
// top trên cùng (viền đen như con rối, không bị hạt sáng phủ).
import { Assets, Container, Sprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { UnitView } from '../UnitView';
import { hex } from '../layout';
import { vfx } from './atlas';
import type { VfxFrame } from './atlas';
import { Ribbon } from './Ribbon';
import type { FxEvent, ProjectileKind, ProjectileSpec } from './types';
import type { CastCtx, FxStage } from './FxStage';
import { lerpColor as mixColor } from '../fx/Particles';
import { assetUrl } from '../../assets/url';
import { SHOT_STYLE_LITE, ShotLayer, shotFrame, shotRamp } from './material/ShotV2';
import type { ShotDraw } from './material/ShotV2';

/** Cách xoay đầu đạn. travel: theo hướng bay. spin: quay tròn. flip: chỉ lật trái phải (đầu lâu). upright: đứng, lắc nhẹ.
 *  coin: lật như đồng xu (co trục x theo cos). */
type Orient = 'travel' | 'spin' | 'flip' | 'upright' | 'coin';

interface KindStyle {
  frame: VfxFrame;
  /** Đầu đạn blend add (quả cầu, sóng, kiếm khí) hay blend thường có viền (mũi tên, đá). */
  add: boolean;
  size: number;
  arc: number;
  spin: number;
  orient: Orient;
  /** Góc cộng thêm khi xoay theo hướng bay (mảnh vẽ không nằm ngang mũi phải). */
  rot: number;
  /** Tô đầu đạn theo màu chiêu (mảnh vẽ nền trắng). */
  tint: boolean;
  /** Cỡ quầng sáng add dưới đầu đạn, 0 là không có. */
  halo: number;
  trail: { width: number; life: number; alpha: number } | null;
  /** Lượn sóng ngang đường bay: biên độ (px) và số nhịp mỗi giây. */
  wobble: number;
  hz: number;
  /** Hạt rơi dọc đường bay mỗi giây (lửa, khói, lấp lánh). */
  emit: number;
}

const K = (s: Partial<KindStyle> & Pick<KindStyle, 'frame'>): KindStyle => ({
  add: false, size: 1, arc: 0, spin: 0, orient: 'travel', rot: 0, tint: false, halo: 0,
  trail: { width: 8, life: 0.14, alpha: 0.8 }, wobble: 0, hz: 0, emit: 0, ...s
});

/** Hình mặc định của từng kind. ProjectileSpec đè lên (size nhân, arc, spin, trail). */
export const KINDS: Record<ProjectileKind, KindStyle> = {
  orb: K({ frame: 'orb', add: true, size: 0.62, tint: true, halo: 1.1, orient: 'spin', spin: 0.6, trail: { width: 15, life: 0.18, alpha: 0.85 }, emit: 14 }),
  fireball: K({ frame: 'orb', add: true, size: 0.7, tint: true, halo: 1.4, orient: 'spin', spin: 1, trail: { width: 22, life: 0.22, alpha: 0.9 }, emit: 34 }),
  arrow: K({ frame: 'arrow', size: 1.05, arc: 32, trail: { width: 4, life: 0.1, alpha: 0.55 } }),
  dart: K({ frame: 'dart', size: 0.95, orient: 'spin', spin: 4, trail: { width: 6, life: 0.09, alpha: 0.6 } }),
  talisman: K({ frame: 'talisman', size: 0.85, wobble: 16, hz: 2.2, halo: 0.7, trail: { width: 9, life: 0.16, alpha: 0.7 }, emit: 8 }),
  feather: K({ frame: 'feather', size: 1.15, wobble: 22, hz: 1.8, trail: { width: 7, life: 0.16, alpha: 0.6 } }),
  note: K({ frame: 'note', size: 0.9, tint: true, orient: 'upright', wobble: 26, hz: 2.6, halo: 0.75, trail: { width: 8, life: 0.18, alpha: 0.7 }, emit: 6 }),
  petal: K({ frame: 'petal', size: 0.95, tint: true, orient: 'spin', spin: 1.8, wobble: 20, hz: 2, trail: { width: 6, life: 0.16, alpha: 0.55 }, emit: 6 }),
  rock: K({ frame: 'rock', size: 1.9, arc: 90, orient: 'spin', spin: 2.4, trail: { width: 5, life: 0.12, alpha: 0.35 } }),
  bottle: K({ frame: 'bottle', size: 0.95, arc: 110, orient: 'spin', spin: 2, trail: { width: 4, life: 0.1, alpha: 0.3 } }),
  coin: K({ frame: 'coin', size: 1, arc: 60, orient: 'coin', spin: 3, halo: 0.55, trail: { width: 6, life: 0.14, alpha: 0.6 }, emit: 8 }),
  bolt: K({ frame: 'orb', add: true, size: 0.4, tint: true, halo: 1, trail: null }),
  wave: K({ frame: 'waveArc', add: true, size: 0.85, tint: true, trail: null }),
  blade: K({ frame: 'slash', add: true, size: 0.36, tint: true, rot: Math.PI / 2, halo: 0.8, trail: { width: 20, life: 0.12, alpha: 0.75 } }),
  water: K({ frame: 'tear', size: 1.15, rot: -Math.PI / 2, halo: 0.7, trail: { width: 11, life: 0.15, alpha: 0.7 }, emit: 12 }),
  leaf: K({ frame: 'leaf', size: 1.15, orient: 'spin', spin: 2.6, wobble: 16, hz: 2, trail: { width: 5, life: 0.12, alpha: 0.45 } }),
  skull: K({ frame: 'skull', size: 0.9, tint: true, orient: 'flip', wobble: 10, hz: 3, halo: 1.3, trail: { width: 18, life: 0.26, alpha: 0.75 }, emit: 16 }),
  star: K({ frame: 'star5', size: 0.85, tint: true, orient: 'spin', spin: 2.2, halo: 1, trail: { width: 10, life: 0.16, alpha: 0.75 }, emit: 12 })
};

export const PROJECTILE_KINDS = Object.keys(KINDS) as ProjectileKind[];

/** Số mẫu vị trí giữ cho đuôi (lấy mẫu tối đa 60 lần mỗi giây). */
const H = 16;
const CAP = 48;
const DUST = 0xa99cb8;

interface Shot {
  live: boolean; flying: boolean; delay: number; pend: boolean;
  kind: ProjectileKind; st: KindStyle; main: boolean; quiet: boolean;
  head: Sprite; headA: Sprite; halo: Sprite; tail: Sprite; ribbon: Ribbon;
  hx: Float32Array; hy: Float32Array; hb: Float32Array; hn: number; hi: number; lastSample: number;
  x0: number; y0: number; ex: number; ey: number; offX: number; offY: number;
  target: UnitView | null;
  t: number; dur: number; arc: number; spin: number; size: number; wobble: number; hz: number; phase: number;
  color: number; color2: number; trailW: number; trailLife: number; emitAcc: number;
  x: number; y: number; ang: number;
  ctx: CastCtx | null; impact: FxEvent[] | null;
  /** Đầu đạn texture v2 (đòn thường, LaunchOpts.v2), null là vẽ bằng sprite. */
  draw: ShotDraw | null;
  /** Số lần viên này được bắn (tăng mỗi launch), để ShotTrack biết viên trong pool đã bị dùng lại cho đạn khác. */
  gen: number;
}

/**
 * Bám một viên đạn đang bay (Projectiles.track, hinh-con-lai Mùa 2): hiệu ứng vẽ thêm theo đạn (trăng khuyết Hằng Nga) đọc vị
 * trí đầu đạn mỗi khung qua đây thay vì ép kiểu vào mảng pool riêng. Viên trong pool được dùng lại nên luôn xem active trước
 * khi đọc; hết bay (chạm, bị dọn, bị bắn lại cho đạn khác) thì active là false và x, y giữ vị trí cuối đã đọc.
 */
export class ShotTrack {
  private lx: number;
  private ly: number;
  /** @internal Chỉ Projectiles dựng. */
  constructor(private readonly s: Shot, private readonly gen: number) { this.lx = s.x; this.ly = s.y; }
  /** Viên còn đang bay (chưa chạm, chưa bị dùng lại). */
  get active() { return this.s.gen === this.gen && this.s.live && this.s.flying; }
  /** Vị trí đầu đạn (hệ sân), giữ vị trí cuối khi hết bay. */
  get x() { if (this.active) this.lx = this.s.x; return this.lx; }
  get y() { if (this.active) this.ly = this.s.y; return this.ly; }
  /** Hướng bay (radian) của khung hiện tại. */
  get angle() { return this.s.ang; }
  /** Thời gian đã bay và tổng thời gian bay (giây sim, đúng flight của sim với viên chính). */
  get elapsed() { return this.active ? this.s.t : this.s.dur; }
  get duration() { return this.s.dur; }
  /** Mục tiêu viên đang bám (null là bắn tới điểm cố định). */
  get target() { return this.s.target; }
}

export interface LaunchOpts {
  caster: UnitView;
  /** Điểm bắn (mặc định mũi vũ khí của caster). */
  from?: { x: number; y: number };
  /** Mục tiêu bám theo (giữa thân), hoặc điểm cố định to. */
  target?: UnitView | null;
  to?: { x: number; y: number };
  /** Thời gian bay (giây sim). Đạn của sim bay đúng flight để chạm cùng lúc impact. */
  dur: number;
  color: number;
  delay?: number;
  /** Không chớp lúc bắn (mưa rơi từ trời, viên thứ hai của một loạt). */
  noMuzzle?: boolean;
  /** Không nổ lúc tới (kiếm khí bay xuyên rồi tan). */
  noImpact?: boolean;
  /** Viên phụ (mưa rơi): bay đúng đích nhưng nổ nhỏ, đuôi mảnh. */
  minor?: boolean;
  /** Ngữ cảnh cho sự kiện muzzle và impact của spec (mặc định dựng từ caster và target). */
  ctx?: CastCtx;
  /**
   * Đòn thường đánh xa: đầu đạn vật thể vẽ bằng texture trắng của atlas v2 tô dải màu (ShotV2, bản gọn), nổ lúc chạm chỉ là
   * chớp nhỏ, để không che tuyệt kỹ và VFX chiêu. Loại không có mảnh v2 hoặc atlas chưa nạp thì vẽ như cũ.
   */
  v2?: boolean;
}

export class Projectiles {
  /** Lớp add trong glow: dải đuôi, quầng, đầu sáng, đuôi lửa. */
  readonly glowLayer = new Container();
  /** Lớp đầu đạn blend thường, nằm trên glow. */
  readonly headLayer = new Container();
  private pool: Shot[] = [];
  private now = 0;
  private texCache = new Map<string, Texture | null>();
  /** Đầu đạn v2 của đòn thường (hai Mesh), nằm trên dải đuôi và quầng, dưới lớp v2 của tuyệt kỹ. */
  readonly shots = new ShotLayer(SHOT_STYLE_LITE);

  constructor(private stage: FxStage) {
    for (let i = 0; i < CAP; i++) {
      const ribbon = new Ribbon(H + 1, vfx('streak'));
      const halo = mk('glow', 'add'), tail = mk('fire', 'add'), headA = mk('orb', 'add'), head = mk('arrow', 'normal');
      this.glowLayer.addChild(ribbon.mesh);
      this.pool.push({
        live: false, flying: false, delay: 0, pend: false, kind: 'orb', st: KINDS.orb, main: true, quiet: false,
        head, headA, halo, tail, ribbon,
        hx: new Float32Array(H), hy: new Float32Array(H), hb: new Float32Array(H), hn: 0, hi: 0, lastSample: -1,
        x0: 0, y0: 0, ex: 0, ey: 0, offX: 0, offY: 0, target: null,
        t: 0, dur: 1, arc: 0, spin: 0, size: 1, wobble: 0, hz: 0, phase: 0,
        color: 0xffffff, color2: 0xffffff, trailW: 0, trailLife: 0.1, emitAcc: 0, x: 0, y: 0, ang: 0, ctx: null, impact: null, draw: null,
        gen: 0
      });
    }
    // Thứ tự trong lớp add: dải đuôi dưới, rồi đuôi lửa, quầng, đầu sáng.
    for (const s of this.pool) this.glowLayer.addChild(s.tail);
    for (const s of this.pool) this.glowLayer.addChild(s.halo);
    for (const s of this.pool) this.glowLayer.addChild(s.headA);
    for (const s of this.pool) this.headLayer.addChild(s.head);
    this.glowLayer.addChild(this.shots.view);
  }

  get count() { let n = 0; for (const s of this.pool) if (s.live) n++; return n; }

  /**
   * API công khai cho hiệu ứng bám đạn (hinh-con-lai Mùa 2): viên chính (không phải viên phụ của loạt) đang bay tới target,
   * bắn gần nhất (thời gian bay ít nhất), lọc thêm theo người bắn nếu truyền caster. target null là đạn bắn tới điểm. Không có
   * viên nào thì null. Gọi ngay sau khi đạn bắn (cùng muzzle) để bắt đúng viên; đọc ShotTrack mỗi khung.
   */
  track(target: UnitView | null, caster?: UnitView): ShotTrack | null {
    let best: Shot | null = null;
    for (const s of this.pool) {
      if (!s.live || !s.flying || !s.main || s.target !== target) continue;
      if (caster && s.ctx?.caster !== caster) continue;
      if (!best || s.t < best.t) best = s;
    }
    return best ? new ShotTrack(best, best.gen) : null;
  }

  /**
   * Bắn theo spec. count > 1 thì bắn thành loạt tỏa quạt: viên đầu bay đúng mục tiêu (viên tính trúng), các viên còn lại
   * cắm lệch quanh mục tiêu theo spread, nổ nhỏ.
   */
  launch(spec: ProjectileSpec, o: LaunchOpts) {
    const st = KINDS[spec.kind] ?? KINDS.orb;
    const from = o.from ?? o.caster.weaponTip();
    const color = spec.color ? hex(spec.color) : o.color;
    const color2 = spec.color2 ? hex(spec.color2) : mixColor(color, 0xffffff, 0.6);
    const n = Math.max(1, Math.min(9, spec.count ?? 1));
    const spread = (spec.spread ?? (n > 1 ? 24 : 0)) * Math.PI / 180;
    const end = o.target ? centerOf(o.target) : o.to ?? { x: from.x + o.caster.facing * 300, y: from.y };
    const dist = Math.hypot(end.x - from.x, end.y - from.y) || 1;
    const nx = -(end.y - from.y) / dist, ny = (end.x - from.x) / dist;
    const ctx = o.ctx ?? ctxOf(o.caster, o.target ? [o.target] : [], color);
    const tex = spec.tex ? this.texture(spec.tex) : null;
    for (let i = 0; i < n; i++) {
      const s = this.pool.find(q => !q.live);
      if (!s) break;
      s.gen++;
      s.live = true; s.flying = true; s.kind = spec.kind; s.st = st; s.main = i === 0 && !o.minor; s.quiet = !!o.noImpact;
      s.delay = (o.delay ?? 0) + (i === 0 ? 0 : 0.012 * i);
      s.x0 = from.x; s.y0 = from.y; s.target = o.target ?? null;
      s.ex = end.x; s.ey = end.y;
      // Viên phụ: lệch ngang theo góc tỏa cộng chút dọc, cắm quanh mục tiêu.
      if (i === 0) { s.offX = 0; s.offY = 0; }
      else {
        const k = (i % 2 ? 1 : -1) * Math.ceil(i / 2) / Math.ceil((n - 1) / 2);
        const side = Math.sin(spread * 0.5 * k) * dist * 0.55;
        s.offX = nx * side + (Math.random() - 0.5) * 30; s.offY = ny * side * 0.6 + (Math.random() - 0.5) * 40;
      }
      s.t = 0; s.dur = Math.max(0.05, o.dur * (i === 0 ? 1 : 0.92 + Math.random() * 0.16));
      s.arc = (spec.arc ?? st.arc) * (i === 0 ? 1 : 0.8 + Math.random() * 0.5) * Math.min(1.4, dist / 300);
      s.spin = (spec.spin ?? st.spin) * (Math.random() < 0.5 && st.orient === 'spin' ? -1 : 1);
      s.size = st.size * (spec.size ?? 1) * (i === 0 ? 1 : 0.85);
      s.wobble = st.wobble * (0.8 + Math.random() * 0.4); s.hz = st.hz; s.phase = Math.random() * Math.PI * 2;
      s.color = color; s.color2 = color2;
      const tr = spec.trail === false ? null : st.trail;
      const trO = spec.trail || undefined;
      s.trailW = tr ? (trO?.width ?? tr.width) * (spec.size ?? 1) : 0;
      s.trailLife = tr ? (trO?.life ?? tr.life) : 0;
      s.ribbon.mesh.tint = trO?.color ? hex(trO.color) : spec.kind === 'arrow' || spec.kind === 'dart' ? 0xffffff : color;
      s.ribbon.mesh.alpha = tr ? (trO?.alpha ?? tr.alpha) : 0;
      s.hn = 0; s.hi = 0; s.lastSample = -1; s.emitAcc = 0;
      s.x = from.x; s.y = from.y; s.ang = Math.atan2(end.y - from.y, end.x - from.x);
      s.ctx = ctx; s.impact = i === 0 ? spec.impact ?? null : null;
      this.setupSprites(s, tex);
      s.draw = null;
      if (o.v2) {
        const fr = vfx(st.frame).frame;
        s.draw = this.shots.start(shotFrame(spec.kind, spec.tex), shotRamp(spec.kind, color), Math.max(fr.width, fr.height) * s.size);
        if (s.draw) {
          // Chỉ còn quầng mờ ở lớp sprite; đuôi là bóng mờ của ShotLayer.
          s.head.visible = s.headA.visible = s.tail.visible = false;
          s.trailW = 0;
          s.halo.alpha = 0.22;
        }
      }
      if (spec.kind === 'bolt' && s.delay <= 0) this.boltStrike(s);
    }
    if (!o.noMuzzle) {
      this.muzzle(spec.kind, from.x, from.y, Math.atan2(end.y - from.y, end.x - from.x), color, color2, o.delay ?? 0);
      if (spec.muzzle?.length) this.stage.play(spec.muzzle, ctx, 'weapon', o.delay ?? 0);
    }
  }

  update(dt: number) {
    if (dt <= 0) return;
    this.now += dt;
    for (const s of this.pool) {
      if (!s.live) continue;
      if (s.delay > 0) {
        s.delay -= dt;
        if (s.delay > 0) continue;
      }
      if (s.pend) { this.reveal(s); if (s.kind === 'bolt') this.boltStrike(s); }
      if (s.flying) this.fly(s, dt);
      this.drawTrail(s);
      if (!s.flying && s.hn < 2) {
        s.live = false; s.ribbon.hide(); s.target = null; s.ctx = null; s.impact = null;
      }
    }
    // Lớp sáng của đầu đạn v2 ghi vào lưới chung của sân khi đã có (bớt draw call).
    if (!this.shots.shared && this.shots.tex) { const v = this.stage.v2Views(this.shots.tex); if (v) this.shots.shareGlow(v.glow); }
    this.shots.render();
  }

  clear() {
    for (const s of this.pool) {
      s.live = false; s.flying = false; s.target = null; s.ctx = null; s.impact = null;
      s.head.visible = s.headA.visible = s.halo.visible = s.tail.visible = false; s.ribbon.hide();
      s.draw = null;
    }
    this.shots.clear();
  }

  // Bay

  private fly(s: Shot, dt: number) {
    s.t += dt;
    if (s.target) { const c = centerOf(s.target); s.ex = c.x; s.ey = c.y; }
    const u = Math.min(1, s.t / s.dur);
    this.pos(s, u, P);
    const px = P.x, py = P.y;
    this.pos(s, Math.max(0, u - 0.03), Q);
    if (Math.abs(px - Q.x) + Math.abs(py - Q.y) > 0.01) s.ang = Math.atan2(py - Q.y, px - Q.x);
    s.x = px; s.y = py;
    this.place(s, dt, u);
    if (s.draw) {
      // Mảnh v2 vẽ nằm ngang chĩa phải: bay theo đúng hướng bay (không cộng góc lệch của hình atlas); lật, lật xu theo sprite.
      const sp = s.st.add ? s.headA : s.head;
      const sx = sp.scale.y ? sp.scale.x / sp.scale.y : 1;
      this.shots.pose(s.draw, s.t, { x: s.x, y: s.y, r: s.st.orient === 'travel' ? s.ang : sp.rotation, sx });
    }
    // Lấy mẫu đuôi tối đa 60 lần mỗi giây để đuôi dài như nhau trên màn 60 Hz và 144 Hz.
    if (s.trailW > 0 && this.now - s.lastSample >= 1 / 60) { s.lastSample = this.now; this.sample(s, px, py); }
    if (s.st.emit && !s.draw) this.emitAlong(s, dt);
    if (u >= 1) this.arrive(s);
  }

  /** Vị trí ở tiến độ u: đường thẳng tới đích, cộng vồng, cộng lượn ngang (bằng 0 ở hai đầu nên luôn chạm đúng đích). */
  private pos(s: Shot, u: number, out: { x: number; y: number }) {
    const ex = s.ex + s.offX, ey = s.ey + s.offY;
    const dx = ex - s.x0, dy = ey - s.y0, len = Math.hypot(dx, dy) || 1;
    const bell = Math.sin(u * Math.PI);
    const w = s.wobble ? s.wobble * Math.sin(u * s.dur * s.hz * Math.PI * 2 + s.phase) * bell : 0;
    out.x = s.x0 + dx * u - dy / len * w;
    out.y = s.y0 + dy * u + dx / len * w - bell * s.arc;
  }

  private place(s: Shot, dt: number, u: number) {
    const st = s.st;
    const sp = st.add ? s.headA : s.head;
    sp.position.set(s.x, s.y);
    const sz = s.kind === 'wave' ? s.size * (0.55 + 0.9 * u) : s.size;
    const pop = Math.min(1, s.t / 0.06);   // nở ra khỏi mũi vũ khí trong 0,06 giây
    let sx = sz * pop, sy = sz * pop;
    switch (st.orient) {
      case 'travel': sp.rotation = s.ang + st.rot; break;
      case 'spin': sp.rotation += s.spin * Math.PI * 2 * dt; break;
      case 'flip': sp.rotation = Math.sin(s.t * 9) * 0.12; if (Math.cos(s.ang) < 0) sx = -sx; break;
      case 'upright': sp.rotation = Math.sin(s.t * 10 + s.phase) * 0.3; break;
      case 'coin': sx *= Math.cos(s.t * s.spin * Math.PI * 2); sp.rotation = 0; break;
    }
    sp.scale.set(sx, sy);
    if (s.halo.visible) {
      s.halo.position.set(s.x, s.y);
      const k = st.halo * (s.kind === 'fireball' ? 1 + 0.12 * Math.sin(s.t * 40) : 1) * pop * (s.main ? 1 : 0.8);
      s.halo.scale.set(k);
    }
    if (s.tail.visible) {
      // Đuôi lửa: ngọn lửa chĩa ngược hướng bay, phập phồng.
      s.tail.position.set(s.x, s.y);
      s.tail.rotation = s.ang - Math.PI / 2;
      s.tail.scale.set(s.size * 1.25 * (1 + 0.15 * Math.sin(s.t * 33)), s.size * 2.4 * pop * (1 + 0.2 * Math.sin(s.t * 27 + 1)));
    }
    if (s.kind === 'wave') sp.alpha = 1 - u * 0.4;
  }

  private sample(s: Shot, x: number, y: number) {
    s.hi = (s.hi + 1) % H;
    s.hx[s.hi] = x; s.hy[s.hi] = y; s.hb[s.hi] = this.now;
    if (s.hn < H) s.hn++;
  }

  /** Dải đuôi nối đầu đạn với các mẫu cũ, hẹp và mờ dần theo tuổi mẫu. */
  private drawTrail(s: Shot) {
    if (s.trailW <= 0) { s.hn = 0; return; }
    // Bỏ mẫu quá tuổi (từ cũ nhất).
    while (s.hn > 0) {
      const oldest = (s.hi - s.hn + 1 + H) % H;
      if (this.now - s.hb[oldest]! > s.trailLife) s.hn--; else break;
    }
    const pts = s.hn + (s.flying ? 1 : 0);
    if (pts < 2) { s.ribbon.hide(); return; }
    let j = 0;
    for (let k = -1; k < s.hn; k++) {
      let x: number, y: number, age: number;
      if (k < 0) { if (!s.flying) continue; x = s.x; y = s.y; age = 0; }
      else { const i = (s.hi - k + H) % H; x = s.hx[i]!; y = s.hy[i]!; age = this.now - s.hb[i]!; }
      // Pháp tuyến theo hai mẫu kề.
      const a = k < 0 || k === 0 ? (s.flying ? -1 : 0) : k - 1, b = Math.min(s.hn - 1, k + 1);
      const ax = a < 0 ? s.x : s.hx[(s.hi - a + H) % H]!, ay = a < 0 ? s.y : s.hy[(s.hi - a + H) % H]!;
      const bx = s.hx[(s.hi - b + H) % H]!, by = s.hy[(s.hi - b + H) % H]!;
      let tx = ax - bx, ty = ay - by;
      const l = Math.hypot(tx, ty);
      if (l < 0.001) { tx = Math.cos(s.ang); ty = Math.sin(s.ang); } else { tx /= l; ty /= l; }
      const f = Math.min(1, age / s.trailLife);
      const w = s.trailW * (1 - f * 0.85) * (s.main ? 1 : 0.75);
      s.ribbon.set(j, x - ty * w, y + tx * w, x + ty * w, y - tx * w, Math.min(0.98, f), 0, 1);
      j++;
    }
    s.ribbon.commit(j);
  }

  private emitAlong(s: Shot, dt: number) {
    s.emitAcc += dt * s.st.emit * (s.main ? 1 : 0.4);
    if (s.emitAcc < 1) return;
    const n = Math.floor(s.emitAcc);
    s.emitAcc -= n;
    const back = s.ang + Math.PI;
    const fx = this.stage;
    switch (s.kind) {
      case 'fireball':
        fx.sparks.burst(s.x, s.y, { count: n, frame: 'fire', color: s.color2, color2: s.color, speed: [30, 120], life: [0.18, 0.34], angle: back, spread: 1, gravity: -260, size: 0.55 * s.size / 0.7, size2: 0.3, radius: 6, priority: 0 });
        break;
      case 'skull':
        fx.dust.burst(s.x, s.y, { count: n, frame: 'dust', color: mixColor(s.color, 0x1a1028, 0.55), alpha: 0.7, speed: [20, 70], life: [0.3, 0.55], angle: back, spread: 1.4, gravity: -60, drag: 2, size: 0.4, size2: 1.4, fadeIn: 0.15, priority: 0 });
        break;
      case 'water':
        fx.dust.burst(s.x, s.y, { count: n, frame: 'tear', color: 0xffffff, speed: [40, 120], life: [0.2, 0.35], angle: back, spread: 1.4, gravity: 900, size: 0.35, size2: 0.6, priority: 0 });
        break;
      case 'note':
      case 'petal':
        fx.sparks.burst(s.x, s.y, { count: n, frame: 'star', color: 0xffffff, color2: s.color, speed: [20, 70], life: [0.25, 0.45], angle: back, spread: 2, gravity: -40, size: 0.35, size2: 0.1, priority: 0 });
        break;
      default:
        fx.sparks.burst(s.x, s.y, { count: n, frame: s.kind === 'coin' || s.kind === 'star' ? 'star' : 'glow', color: s.color2, color2: s.color, speed: [20, 80], life: [0.18, 0.35], angle: back, spread: 1.6, gravity: 0, size: 0.32, size2: 0.1, priority: 0 });
    }
  }

  private arrive(s: Shot) {
    s.flying = false;
    s.head.visible = s.headA.visible = s.halo.visible = s.tail.visible = false;
    const ramp = s.draw ? s.draw.ramp : -1;
    this.shots.remove(s.draw);
    s.draw = null;
    if (s.quiet) return;
    const ang = s.ang;
    const x = s.x, y = s.y;
    if (ramp >= 0) {
      // Đòn thường v2: chỉ chớp nhỏ theo dải màu của viên (BattleView vẽ thêm hit theo kiểu đòn), không nổ theo kind.
      const k = s.size / KINDS[s.kind].size;
      if (s.main) this.stage.v2?.spawn(x, y, { frame: 'dot', ramp, size: 54 * k, dur: 0.16, inten: 1.4, inten2: 0.6, from: 0.4, to: 1.1, grow: 0.3, fadeAt: 0.35 });
      else this.puff(s.kind, x, y, ang, s.color);
      if (s.impact?.length && s.ctx) this.stage.play(s.impact, s.ctx, 'target', 0);
      return;
    }
    if (s.main) this.boom(s.kind, x, y, ang, s.color, s.color2, s.size / KINDS[s.kind].size, s.target ? s.target.root.y : y + 60);
    else this.puff(s.kind, x, y, ang, s.color);
    if (s.impact?.length && s.ctx) this.stage.play(s.impact, s.ctx, 'target', 0);
  }

  // Chớp lúc bắn, nổ lúc trúng

  /** Chớp ở mũi vũ khí theo kind. ang là hướng bắn. */
  muzzle(kind: ProjectileKind, x: number, y: number, ang: number, color: number, color2: number, delay = 0) {
    const fx = this.stage;
    fx.sprites.play('glow', x, y, { tint: color, dur: 0.16, delay, sx0: 0.5, sx1: 1.3, a0: 0.85 });
    fx.sprites.play('flare', x, y, { tint: color2, dur: 0.12, delay, sx0: 0.12, sy0: 0.6, sx1: 0.45, sy1: 0.25, rot: ang, a0: 0.9 });
    if (delay > 0) return;
    switch (kind) {
      case 'fireball':
        fx.sparks.burst(x, y, { count: 6, frame: 'fire', color: color2, color2: color, speed: [80, 220], life: [0.15, 0.3], angle: ang, spread: 1.2, gravity: -300, size: 0.5, size2: 0.3, priority: 1 });
        break;
      case 'wave':
        fx.sprites.play('ring', x, y, { tint: color, dur: 0.2, sx0: 0.15, sy0: 0.3, sx1: 0.4, sy1: 0.8, rot: ang });
        break;
      case 'bolt':
        fx.sprites.play('star', x, y, { tint: color2, dur: 0.18, sx0: 0.6, sx1: 1.4, spin: 6 });
        break;
      case 'note':
        fx.sparks.burst(x, y, { count: 3, frame: 'star', color: 0xffffff, color2: color, speed: [60, 160], life: [0.2, 0.4], angle: -Math.PI / 2, spread: 2, gravity: -100, size: 0.4, size2: 0.1, priority: 0 });
        break;
      default:
        fx.sparks.burst(x, y, { count: 4, frame: 'spark', color: 0xffffff, color2: color, speed: [180, 420], life: [0.08, 0.18], angle: ang, spread: 0.9, gravity: 0, stretch: 0.6, size: 0.4, size2: 0.3, priority: 0 });
    }
  }

  /** Nổ theo kind ở chỗ viên chính chạm (cộng với hit theo kiểu đòn của BattleView). k nhân cỡ theo spec.size. */
  boom(kind: ProjectileKind, x: number, y: number, ang: number, color: number, color2: number, k = 1, feet = y + 60) {
    const fx = this.stage;
    switch (kind) {
      case 'orb':
        fx.sprites.play('orb', x, y, { tint: color, dur: 0.22, sx0: 0.5 * k, sx1: 1.4 * k, a0: 0.9 });
        fx.sparks.burst(x, y, { count: 6, frame: 'shard', color: 0xffffff, color2: color, speed: [160, 420], life: [0.2, 0.4], gravity: 300, drag: 2, spin: [8, 14], size: 0.4, size2: 0.2, randomRotation: true, priority: 1 });
        return;
      case 'fireball':
        fx.sprites.play('glow', x, y, { tint: 0xff8a3d, dur: 0.3, sx0: 1.2 * k, sx1: 2.8 * k, a0: 0.7 });
        fx.sparks.burst(x, y, { count: 12, frame: 'fire', color: 0xffd27a, color2: color, speed: [120, 380], life: [0.25, 0.5], gravity: -380, drag: 1.5, size: 0.75 * k, size2: 0.35, radius: 10, priority: 1 });
        fx.sparks.burst(x, y, { count: 5, frame: 'spark', color: 0xffffff, color2: color, speed: [300, 700], life: [0.15, 0.3], gravity: 900, stretch: 0.6, size: 0.45, size2: 0.3, priority: 0 });
        fx.dust.burst(x, y, { count: 3, frame: 'dust', color: 0x4a3a52, alpha: 0.6, speed: [30, 90], life: [0.5, 0.8], gravity: -90, drag: 2, size: 0.6, size2: 1.8, fadeIn: 0.2, priority: 0 });
        fx.ring(x, feet, color, 0.2, 1.2 * k, 0.3, 0.36);
        return;
      case 'arrow':
      case 'dart':
        fx.sprites.play('cut', x, y, { tint: 0xffffff, dur: 0.12, sx0: 0.1, sy0: 0.6, sx1: 0.35, sy1: 0.2, rot: ang + Math.PI / 2 });
        fx.sparks.burst(x, y, { count: 5, frame: 'spark', color: 0xffffff, color2: color, speed: [200, 520], life: [0.1, 0.24], angle: ang + Math.PI, spread: 2.2, gravity: 600, stretch: 0.6, size: 0.4, size2: 0.25, priority: 1 });
        return;
      case 'talisman':
        fx.sprites.play('glow', x, y, { tint: 0xffd84a, dur: 0.25, sx0: 0.8, sx1: 2, a0: 0.75 });
        fx.sparks.burst(x, y, { count: 7, frame: 'fire', color: 0xffe9a0, color2: 0xff7a2a, speed: [80, 240], life: [0.2, 0.4], gravity: -260, size: 0.45, size2: 0.25, priority: 1 });
        fx.sparks.burst(x, y, { count: 3, frame: 'star', color: 0xffffff, color2: color, speed: [60, 200], life: [0.3, 0.5], gravity: -80, size: 0.45, size2: 0.1, priority: 0 });
        return;
      case 'feather':
      case 'leaf':
      case 'petal':
        fx.dust.burst(x, y, { count: 6, frame: kind === 'petal' ? 'petal' : kind, color: kind === 'petal' ? color : 0xffffff, speed: [120, 320], life: [0.45, 0.8], gravity: 260, drag: 2.4, spin: [3, 8], size: 0.8, size2: 0.7, randomRotation: true, priority: 0 });
        fx.sprites.play('ring', x, y, { tint: color, dur: 0.2, sx0: 0.2, sx1: 0.7, a0: 0.7 });
        return;
      case 'note':
        fx.dust.burst(x, y, { count: 4, frame: 'note', color, speed: [80, 220], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 2.4, gravity: -120, drag: 1.5, size: 0.65, size2: 0.7, priority: 0 });
        fx.sprites.play('waveArc', x, y, { tint: color, dur: 0.25, sx0: 0.4, sx1: 1.1, rot: ang, a0: 0.8 });
        fx.sprites.play('ring', x, y, { tint: color, dur: 0.25, sx0: 0.2, sx1: 0.9, a0: 0.8 });
        return;
      case 'rock':
        fx.dust.burst(x, y, { count: 5, frame: Math.random() < 0.5 ? 'rock' : 'rock2', color: 0xffffff, speed: [180, 420], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 2.2, gravity: 1700, spin: [6, 14], size: 0.9, size2: 0.9, floor: feet + 4, priority: 0 });
        fx.dust.burst(x, y, { count: 4, frame: 'dust', color: DUST, alpha: 0.6, speed: [60, 200], life: [0.35, 0.7], gravity: -40, drag: 3, size: 0.55, size2: 1.6, fadeIn: 0.12, priority: 0 });
        return;
      case 'bottle':
        fx.sparks.burst(x, y, { count: 7, frame: 'shard', color: 0xffffff, color2: 0xffcf8a, speed: [180, 460], life: [0.25, 0.45], gravity: 900, spin: [8, 16], size: 0.4, size2: 0.3, randomRotation: true, priority: 1 });
        fx.dust.burst(x, y, { count: 6, frame: 'tear', color: 0xffe0a0, speed: [120, 300], life: [0.3, 0.55], angle: -Math.PI / 2, spread: 2.6, gravity: 1100, size: 0.45, size2: 0.6, priority: 0 });
        fx.sprites.play('glow', x, y, { tint: 0xffb84a, dur: 0.2, sx0: 0.8, sx1: 1.8, a0: 0.6 });
        return;
      case 'coin':
        fx.dust.burst(x, y, { count: 4, frame: 'coin', color: 0xffffff, speed: [160, 340], life: [0.5, 0.8], angle: -Math.PI / 2, spread: 2, gravity: 1500, spin: [6, 12], size: 0.6, size2: 0.6, floor: feet + 4, priority: 0 });
        fx.sparks.burst(x, y, { count: 5, frame: 'star', color: 0xffffff, color2: 0xffd23f, speed: [80, 240], life: [0.3, 0.5], gravity: -60, size: 0.5, size2: 0.1, priority: 1 });
        return;
      case 'bolt':
        fx.sprites.play('glow', x, y, { tint: color, dur: 0.18, sx0: 1, sx1: 2.2, a0: 0.8 });
        fx.sparks.burst(x, y, { count: 8, frame: 'spark', color: 0xffffff, color2: color, speed: [300, 800], life: [0.08, 0.2], gravity: 0, stretch: 0.8, size: 0.4, size2: 0.25, priority: 1 });
        fx.lightning.strike(x, y, x + (Math.random() - 0.5) * 70, feet, { color, dur: 0.14, width: 5, jag: 0.25 });
        return;
      case 'wave':
        fx.sprites.play('waveArc', x, y, { tint: color, dur: 0.24, sx0: 0.9 * k, sx1: 1.6 * k, rot: ang, a0: 0.9 });
        fx.sprites.play('ring', x, y, { tint: color, dur: 0.3, sx0: 0.3, sy0: 0.6, sx1: 0.8, sy1: 1.6, rot: ang });
        return;
      case 'blade':
        fx.sprites.play('cut', x, y, { tint: color, dur: 0.18, sx0: 0.2, sy0: 1.6, sx1: 0.8, sy1: 0.4, rot: ang + Math.PI / 2 });
        fx.sprites.play('cut', x, y, { tint: 0xffffff, dur: 0.12, sx0: 0.15, sy0: 0.8, sx1: 0.6, sy1: 0.2, rot: ang + Math.PI / 2 });
        fx.sparks.burst(x, y, { count: 6, frame: 'spark', color: 0xffffff, color2: color, speed: [260, 700], life: [0.12, 0.28], angle: ang, spread: 1.6, gravity: 700, stretch: 0.8, size: 0.45, size2: 0.3, priority: 1 });
        return;
      case 'water':
        fx.dust.burst(x, y, { count: 8, frame: 'tear', color: 0xffffff, speed: [140, 360], life: [0.3, 0.55], angle: -Math.PI / 2, spread: 2.8, gravity: 1300, size: 0.5, size2: 0.7, priority: 0 });
        fx.sprites.play('ring', x, y, { tint: 0x7fd6ff, dur: 0.26, sx0: 0.2, sx1: 1, a0: 0.8 });
        fx.ring(x, feet, 0x7fd6ff, 0.2, 1.3 * k, 0.4, 0.32);
        return;
      case 'skull':
        fx.sprites.play('skull', x, y, { tint: color, dur: 0.35, sx0: 0.8, sx1: 1.8, a0: 0.75, vy: -60 });
        fx.dust.burst(x, y, { count: 6, frame: 'dust', color: mixColor(color, 0x1a1028, 0.6), alpha: 0.75, speed: [60, 180], life: [0.45, 0.8], gravity: -80, drag: 2.5, size: 0.6, size2: 1.8, fadeIn: 0.15, priority: 0 });
        fx.sparks.burst(x, y, { count: 4, frame: 'shard', color: color2, color2: color, speed: [120, 300], life: [0.25, 0.45], gravity: 200, spin: [6, 12], size: 0.4, size2: 0.2, randomRotation: true, priority: 1 });
        return;
      case 'star':
        fx.sparks.burst(x, y, { count: 8, frame: 'star', color: 0xffffff, color2: color, speed: [120, 380], life: [0.3, 0.55], gravity: -40, drag: 1.5, size: 0.6, size2: 0.1, priority: 1 });
        fx.sprites.play('star', x, y, { tint: color, dur: 0.25, sx0: 0.8, sx1: 2.2, spin: 5 });
        return;
    }
  }

  /** Viên phụ của một loạt cắm xuống: nổ nhỏ, ưu tiên thấp. */
  private puff(kind: ProjectileKind, x: number, y: number, ang: number, color: number) {
    const fx = this.stage;
    if (kind === 'rock' || kind === 'arrow' || kind === 'dart' || kind === 'coin' || kind === 'bottle') {
      fx.dust.burst(x, y, { count: 2, frame: 'dust', color: DUST, alpha: 0.5, speed: [40, 120], life: [0.3, 0.5], gravity: -30, drag: 3, size: 0.4, size2: 1.2, fadeIn: 0.1, priority: 0 });
    }
    fx.sparks.burst(x, y, { count: 2, frame: 'spark', color: 0xffffff, color2: color, speed: [120, 300], life: [0.08, 0.18], angle: ang + Math.PI, spread: 2, gravity: 400, stretch: 0.5, size: 0.35, size2: 0.2, priority: 0 });
  }

  // Tiện ích

  private setupSprites(s: Shot, tex: Texture | null) {
    const st = s.st;
    const sp = st.add ? s.headA : s.head;
    const other = st.add ? s.head : s.headA;
    other.visible = false;
    sp.texture = tex ?? vfx(st.frame);
    sp.tint = st.tint && !tex ? s.color : 0xffffff;
    sp.rotation = st.orient === 'spin' ? Math.random() * Math.PI * 2 : 0;
    sp.alpha = 1;
    sp.scale.set(0);
    sp.visible = true;
    s.halo.visible = st.halo > 0;
    s.halo.tint = s.kind === 'coin' ? 0xffd23f : s.kind === 'water' ? 0x7fd6ff : s.kind === 'talisman' ? 0xffd84a : s.color;
    s.halo.alpha = s.kind === 'fireball' ? 0.75 : 0.55;
    s.halo.scale.set(0);
    s.tail.visible = s.kind === 'fireball';
    s.tail.tint = s.color;
    s.tail.alpha = 0.9;
    s.tail.scale.set(0);
    // Lõi cầu lửa vàng nóng, quầng và đuôi theo màu chiêu.
    if (s.kind === 'fireball') sp.tint = s.color2;
    // Đạn sét là tia nối thẳng (Lightning), không có đầu đạn.
    if (s.kind === 'bolt') { sp.visible = false; s.halo.visible = false; }
    s.ribbon.hide();
    s.pend = s.delay > 0;
    if (s.pend) { sp.visible = false; s.halo.visible = false; s.tail.visible = false; }
  }

  /** Viên có delay: bật hình lúc bắt đầu bay. */
  private reveal(s: Shot) {
    s.pend = false;
    if (s.kind === 'bolt') return;
    (s.st.add ? s.headA : s.head).visible = !s.draw;
    s.halo.visible = s.st.halo > 0;
    s.tail.visible = s.kind === 'fireball';
  }

  private boltStrike(s: Shot) {
    const tgt = s.target;
    const follow = tgt ? (out: { x: number; y: number }) => { const c = centerOf(tgt); out.x = c.x + s.offX; out.y = c.y + s.offY; } : null;
    this.stage.lightning.strike(s.x0, s.y0, s.ex + s.offX, s.ey + s.offY, { color: s.color, dur: s.dur + 0.08, width: 8 * s.size / 0.4, jag: 0.14, rate: 28, follow });
    s.headA.visible = false;
  }

  /** Ảnh riêng của đầu đạn (public/...), nạp lười; chưa nạp xong thì dùng hình của kind. */
  private texture(path: string): Texture | null {
    if (this.texCache.has(path)) return this.texCache.get(path)!;
    // host.ts đã nạp sẵn ảnh tex của dữ liệu: có trong cache của Assets thì dùng ngay từ viên đầu.
    const url = assetUrl(path);
    if (Assets.cache.has(url)) { const t = Assets.get<Texture>(url); this.texCache.set(path, t); return t; }
    this.texCache.set(path, null);
    Assets.load<Texture>(url).then(t => { this.texCache.set(path, t); }, () => { /* thiếu ảnh: giữ hình vẽ bằng code */ });
    return null;
  }
}

const P = { x: 0, y: 0 };
const Q = { x: 0, y: 0 };
const C = { x: 0, y: 0 };

/** Giữa thân đơn vị, không cấp phát (UnitView.center() tạo object mới mỗi lần gọi). */
function centerOf(u: UnitView) {
  C.x = u.root.x + u.body.x;
  C.y = u.root.y + u.body.y - u.height * 0.5;
  return C;
}

function mk(frame: VfxFrame, blend: 'add' | 'normal') {
  const s = new Sprite(vfx(frame));
  s.anchor.set(0.5);
  s.blendMode = blend;
  s.visible = false;
  return s;
}

function ctxOf(caster: UnitView, targets: UnitView[], color: number): CastCtx {
  let dx: number = caster.facing, dy = 0;
  const t = targets[0];
  if (t) { dx = t.root.x - caster.root.x; dy = t.root.y - caster.root.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; }
  return { caster, targets, allies: [], color, dirX: dx, dirY: dy };
}

