// Hệ hiệu ứng của trận, dùng chung cho BattleView và VFX Lab: lớp vẽ, pool hạt, sprite, dải quét, đạo cụ (cây tre,
// đồ ăn), hiệu ứng trúng đòn theo kiểu đòn và bộ chạy timeline tuyệt kỹ khai báo bằng dữ liệu (skills.json).
// Mọi thứ chạy theo thời gian sim (update(dt)), nên hit-stop, slow-mo, tốc độ x3 tự áp vào hiệu ứng. Camera, filter toàn
// màn hình, chớp màn hình thuộc về người dùng (BattleView) qua giao diện FxHost.
// Không cấp phát mỗi khung: pool cố định, lịch hẹn là mảng có sẵn. Mỗi sự kiện đòn đánh chỉ tạo vài object nhỏ.
import { BitmapText, Container, Sprite } from 'pixi.js';
import { ParticleBudget, Particles } from '../fx/Particles';
import type { BurstOpts } from '../fx/Particles';
import type { UnitView } from '../UnitView';
import { hex, LOGICAL_W } from '../layout';
import { FONT_BANNER } from '../host';
import { vfx } from './atlas';
import type { VfxFrame } from './atlas';
import { FxSprites, InkStars } from './FxSprites';
import { Ribbon } from './Ribbon';
import { Dragon } from './Dragon';
import { Lightning } from './Lightning';
import { Projectiles } from './Projectiles';
import type { Anchor, FxEvent, HitType, ProjectileKind, ProjectileSpec, SkillVfx } from './types';
import { CUSTOM_FX } from './custom';
import { V2Fx } from './material/V2Fx';
import { V2, v2Tex } from './material/tex';
import { SharedV2Layers } from './material/VfxBatch';
import type { V2Tex } from './material/tex';
import { rampV, withRampOverride } from './material/ramps';
import type { RampName } from './material/ramps';
import type { SkinTone } from './skinTone';

export interface FxHost {
  shake(t: number): void;
  hitStop(ms: number): void;
  slowMo(factor: number, realMs: number): void;
  screenFlash(color: number, alpha: number, dur: number): void;
  shockwave(x: number, y: number, dur: number, amplitude?: number, wavelength?: number): void;
  zoomBlur(x: number, y: number, strength: number, dur: number): void;
  bloomPulse(scale: number, dur: number): void;
  /** Tiếng bắn cho đạn trong timeline (BattleView nối BattleSfx.shot); Lab không có thì im. */
  shot?(kind: ProjectileKind, caster: UnitView, gain?: number): void;
}

/** Ngữ cảnh một lần ra chiêu: ai đánh, trúng ai, hồi cho ai, hướng nào. */
export interface CastCtx {
  caster: UnitView;
  targets: UnitView[];
  allies: UnitView[];
  color: number;
  /** Hướng từ người ra chiêu tới mục tiêu chính (đơn vị), cho tia và cây tre theo đường cột. */
  dirX: number;
  dirY: number;
  /**
   * Trang phục (skinTone.ts): tuyệt kỹ, Chiêu Thiên Mệnh của tướng mặc skin. Có thì mỗi sự kiện chạy với màu, dải đổi
   * theo ultRamp của skin (color ở trên đã đổi sẵn). Không có thì như cũ.
   */
  tone?: SkinTone;
}

/** Điểm đặt một hiệu ứng: toạ độ, chân (mặt đất), đơn vị gắn với điểm (nếu có). */
export interface FxPoint { x: number; y: number; feet: number; unit: UnitView | null }

interface Scheduled { at: number; ev: FxEvent | null; ctx: CastCtx | null; def: Anchor }
interface Pending { ctx: CastCtx; vfx: SkillVfx; until: number }

interface Arc {
  outer: Ribbon; core: Ribbon; t: number; dur: number; fade: number;
  cx: number; cy: number; r: number; inner: number; flat: number; face: number;
  a0: number; a1: number; tail: number; grow: number; live: boolean;
}

interface Streak {
  r: Ribbon; live: boolean; t: number; dur: number; swirl: boolean;
  sx: number; sy: number; dx: number; dy: number; speed: number; amp: number; freq: number; phase: number;
  len: number; width: number; radius: number; spin: number;
}

/** Quầng bám người (fx aura): vòng sáng dưới chân và quầng quanh thân đi theo đơn vị. */
interface Aura {
  unit: UnitView | null; ring: Sprite; body: Sprite; t: number; dur: number; color: number; radius: number; alpha: number; acc: number;
}

/** Chữ hài nổi lên (fx text). */
interface Pop { txt: BitmapText | null; live: boolean; t: number; dur: number; vy: number; rot: number; size: number }

interface Prop {
  s: Sprite; kind: 'spike' | 'toss'; t: number; delay: number; dur: number; hold: number;
  x0: number; y0: number; x1: number; y1: number; h: number; sx: number; spin: number; color: number; landed: boolean;
}

const DEG = Math.PI / 180;
/** Bụi trên nền đêm: xám tím tối, không đủ sáng để bloom thổi trắng. */
const DUST = 0xa99cb8;
const MAX_SCHED = 96;
const ARC_POINTS = 36;
const STREAK_POINTS = 18;
/** fx rain không ghi projectile.kind: chọn hình theo frame. */
const RAIN_KIND: Record<string, ProjectileKind> = { fire: 'fireball', leaf: 'leaf', feather: 'feather', tear: 'water', star: 'star', rock: 'rock', rock2: 'rock', petal: 'petal', coin: 'coin', note: 'note' };

export class FxStage {
  /** Bật VFX v2 khi atlas v2 đã nạp. Lab tắt bằng ?v2=0 để so trước sau. */
  static get v2On() { return V2.on; }
  static set v2On(v: boolean) { V2.on = v; }
  /** Dưới con rối, trên nền: vết nứt (blend thường), vòng sóng mặt đất và vết nứt phát sáng (add). */
  readonly ground = new Container();
  /** Trên con rối, blend thường: bụi, đá, lá, đồ ăn bay. */
  readonly over = new Container();
  /** Trên cùng, blend add: vệt vũ khí, dải quét, sprite sáng, hạt sáng. */
  readonly glow = new Container();
  /** Lớp vệt vũ khí (BattleView gắn WeaponTrail của từng tướng vào đây). */
  readonly trails = new Container();
  /** Trên glow, blend thường: đầu đạn có viền (mũi tên, đá, lá bùa), chữ hài. */
  readonly top = new Container();

  readonly groundDecal = new FxSprites(16, 'normal');
  readonly groundGlow = new FxSprites(24, 'add');
  readonly sprites = new FxSprites(64, 'add');
  /** Sao bốn cánh mực ở điểm trúng đòn, lớp top, blend thường. */
  readonly ink = new InkStars(24);
  readonly sparks: Particles;
  readonly dust: Particles;
  /** Trần số hạt sống của cả trận (mọi bộ hạt, kể cả lửa của rồng). */
  readonly budget = new ParticleBudget(150);
  /** Tia sét gấp khúc (đạn bolt, fx lightning, chain, trúng đòn shock). */
  readonly lightning: Lightning;
  /** Đạn (vfx/Projectiles.ts). */
  readonly projectiles: Projectiles;
  private auras: Aura[] = [];
  private pops: Pop[] = [];
  private popLayer = new Container();
  private tossLayer = new Container();
  private arcs: Arc[] = [];
  private streaks: Streak[] = [];
  private gx = new Float32Array(STREAK_POINTS);
  private gy = new Float32Array(STREAK_POINTS);
  private dragon: Dragon | null = null;
  private dragonFx = { t: 0, arrive: 0, breath: 0, breathed: false, fade: 0, aim: { x: 0, y: 0 } };
  private props: Prop[] = [];
  private sched: Scheduled[] = [];
  private pending = new Map<string, Pending>();
  /** Hiệu ứng riêng (vfx/custom) cần chạy mỗi khung: trả false là xong. dispose gọi khi xong hoặc khi clear. */
  private updaters: Array<{ fn: (dt: number) => boolean; dispose?: () => void }> = [];
  private now = 0;
  /** Ba ô chứa lưới VFX v2: mực dưới đất, add trên đất, add trên con rối (tạo lười khi atlas v2 sẵn). */
  private v2Slots = [new Container(), new Container(), new Container()] as const;
  private v2fx: V2Fx | null = null;
  /** Lưới chung ba lớp cho mọi atlas v2 (bộ chung và atlas riêng từng phe): một draw call mỗi lớp. */
  private v2Shared: SharedV2Layers | null = null;
  /** Số khung đã chạy (tăng mỗi update có dt > 0): lưới chung xóa dữ liệu theo số này. */
  private frameNo = 0;

  constructor(private host: FxHost, private unitLayer: Container) {
    this.sparks = new Particles(700, 'add', this.budget);
    this.dust = new Particles(260, 'normal', this.budget);
    this.ground.addChild(this.groundDecal.view, this.v2Slots[0], this.groundGlow.view, this.v2Slots[1]);
    this.over.addChild(this.dust.view, this.tossLayer);
    this.glow.addChild(this.trails);
    for (let i = 0; i < 3; i++) {
      const outer = new Ribbon(ARC_POINTS, vfx('trail'));
      const core = new Ribbon(ARC_POINTS, vfx('trail'));
      this.glow.addChild(outer.mesh, core.mesh);
      this.arcs.push({ outer, core, t: 0, dur: 0, fade: 0, cx: 0, cy: 0, r: 0, inner: 0, flat: 0, face: 1, a0: 0, a1: 0, tail: 0, grow: 1, live: false });
    }
    for (let i = 0; i < 10; i++) {
      const r = new Ribbon(STREAK_POINTS, vfx('trail'));
      this.glow.addChild(r.mesh);
      this.streaks.push({ r, live: false, t: 0, dur: 1, swirl: false, sx: 0, sy: 0, dx: 1, dy: 0, speed: 0, amp: 0, freq: 0, phase: 0, len: 0, width: 0, radius: 0, spin: 0 });
    }
    this.lightning = new Lightning(this.glow, 16);
    this.projectiles = new Projectiles(this);
    // Quầng aura: vòng dưới chân ở lớp ground, quầng thân ở lớp glow (cùng blend add, chung batch).
    for (let i = 0; i < 8; i++) {
      const ring = new Sprite(vfx('ringSoft')); ring.anchor.set(0.5); ring.blendMode = 'add'; ring.visible = false;
      const body = new Sprite(vfx('glow')); body.anchor.set(0.5); body.blendMode = 'add'; body.visible = false;
      this.ground.addChild(ring);
      this.glow.addChild(body);
      this.auras.push({ unit: null, ring, body, t: 0, dur: 0, color: 0, radius: 1, alpha: 1, acc: 0 });
    }
    this.glow.addChild(this.projectiles.glowLayer, this.v2Slots[2], this.sprites.view, this.sparks.view);
    this.top.addChild(this.projectiles.headLayer, this.popLayer, this.ink.view);
    for (let i = 0; i < 6; i++) this.pops.push({ txt: null, live: false, t: 0, dur: 1, vy: 0, rot: 0, size: 1 });
    for (let i = 0; i < 24; i++) {
      const s = new Sprite(vfx('bamboo'));
      s.visible = false;
      this.props.push({ s, kind: 'spike', t: 0, delay: 0, dur: 0, hold: 0, x0: 0, y0: 0, x1: 0, y1: 0, h: 0, sx: 1, spin: 0, color: 0, landed: true });
    }
    for (let i = 0; i < MAX_SCHED; i++) this.sched.push({ at: 0, ev: null, ctx: null, def: 'caster' });
  }

  /** Số hạt và sprite đang sống, cho HUD. */
  stats() {
    return {
      particles: this.budget.live, peak: this.budget.peak, dropped: this.budget.dropped,
      sprites: this.sprites.count + this.groundGlow.count + this.groundDecal.count,
      shots: this.projectiles.count, bolts: this.lightning.count, v2: this.v2fx?.count ?? 0
    };
  }

  update(dt: number) {
    if (dt <= 0) return;
    this.now += dt;
    this.frameNo++;
    for (const s of this.sched) {
      if (s.ev && this.now >= s.at) {
        const ev = s.ev, ctx = s.ctx!;
        s.ev = null; s.ctx = null;
        this.run(ev, ctx, s.def);
      }
    }
    if (this.pending.size) for (const [k, p] of this.pending) if (this.now > p.until) this.pending.delete(k);
    this.v2fx?.update(dt);
    this.sparks.update(dt);
    this.dust.update(dt);
    this.sprites.update(dt);
    this.ink.update(dt);
    this.groundGlow.update(dt);
    this.groundDecal.update(dt);
    for (const a of this.arcs) if (a.live) this.updateArc(a, dt);
    for (const k of this.streaks) if (k.live) this.updateStreak(k, dt);
    if (this.dragon?.view.visible) this.updateDragon(dt);
    this.lightning.update(dt);
    this.projectiles.update(dt);
    for (const a of this.auras) if (a.unit) this.updateAura(a, dt);
    for (const p of this.pops) if (p.live) this.updatePop(p, dt);
    for (const p of this.props) if (p.s.visible || p.delay > 0) this.updateProp(p, dt);
    for (let i = this.updaters.length - 1; i >= 0; i--) {
      const u = this.updaters[i]!;
      if (!u.fn(dt)) { u.dispose?.(); this.updaters.splice(i, 1); }
    }
  }

  /** Cho hiệu ứng riêng (vfx/custom/<phe>.ts) chạy theo thời gian sim. Đồ vẽ thêm vào ground, over hoặc glow. */
  addUpdater(fn: (dt: number) => boolean, dispose?: () => void) { this.updaters.push({ fn, dispose }); }

  clear() {
    for (const s of this.sched) { s.ev = null; s.ctx = null; }
    this.pending.clear();
    this.v2fx?.clear();
    this.sparks.clear(); this.dust.clear(); this.sprites.clear(); this.ink.clear(); this.groundGlow.clear(); this.groundDecal.clear();
    for (const a of this.arcs) { a.live = false; a.outer.hide(); a.core.hide(); }
    for (const k of this.streaks) { k.live = false; k.r.hide(); }
    if (this.dragon) this.dragon.view.visible = false;
    this.lightning.clear();
    this.projectiles.clear();
    for (const a of this.auras) { a.unit = null; a.ring.visible = false; a.body.visible = false; }
    for (const p of this.pops) { p.live = false; if (p.txt) p.txt.visible = false; }
    for (const p of this.props) { p.s.visible = false; p.delay = 0; if (p.s.parent) p.s.parent.removeChild(p.s); }
    for (const u of this.updaters) u.dispose?.();
    this.updaters.length = 0;
  }

  // Timeline tuyệt kỹ

  /** Lúc bắt đầu lấy đà: hẹn các mốc âm (trước khi chạm) theo windup thật của sim, giữ ngữ cảnh chờ mốc chạm. */
  /** Hệ v2 nếu đang bật và atlas đã nạp. */
  get v2(): V2Fx | null {
    if (!FxStage.v2On) return null;
    if (!this.v2fx) {
      const t = v2Tex();
      if (!t) return null;
      this.v2fx = this.v2With(t, 360);
    }
    return this.v2fx;
  }

  /**
   * Một hệ V2Fx cho atlas tex (cùng nhiễu, dải màu với atlas v2 chung) ghi vào lưới chung của sân. Hết ô atlas thì dựng lưới
   * riêng như cũ (thêm draw call). Atlas riêng từng phe (vfx/custom) xin hệ qua đây thay vì tự dựng lưới.
   */
  v2With(tex: V2Tex, cap = 360): V2Fx {
    const sh = this.sharedLayers();
    const views = sh?.views(tex) ?? null;
    if (views) return new V2Fx(tex, null, null, null, cap, views);
    const ink = new Container(), gr = new Container(), gl = new Container();
    this.ground.addChild(ink, gr);
    this.glow.addChild(gl);
    return new V2Fx(tex, ink, gr, gl, cap);
  }

  /** Mặt ghi ba lớp vào lưới chung cho hệ tự vẽ bằng VfxBatch (thanma); null khi chưa có atlas v2 hoặc hết ô. */
  v2Views(tex: V2Tex) { return this.sharedLayers()?.views(tex) ?? null; }

  private sharedLayers(): SharedV2Layers | null {
    if (this.v2Shared) return this.v2Shared;
    const base = v2Tex();
    if (!base) return null;
    this.v2Shared = new SharedV2Layers(base, () => this.frameNo);
    this.v2Slots[0].addChild(this.v2Shared.ink.mesh);
    this.v2Slots[1].addChild(this.v2Shared.ground.mesh);
    this.v2Slots[2].addChild(this.v2Shared.glow.mesh);
    return this.v2Shared;
  }

  /** Timeline dùng cho chiêu: bản v2 nếu có và v2 đang bật. */
  private tl(sv: SkillVfx) { return sv.timelineV2 && this.v2 ? sv.timelineV2 : sv.timeline; }

  cast(ctx: CastCtx, sv: SkillVfx, windup: number) {
    const tl = this.tl(sv);
    if (!tl) return;
    for (const ev of tl) if (ev.t < 0) this.schedule(Math.max(0, windup + ev.t), ev, ctx);
    this.pending.set(ctx.caster.snap.uid, { ctx, vfx: sv, until: this.now + windup + 1.5 });
  }

  /** Lúc đòn chạm: cập nhật danh sách trúng đòn, hẹn các mốc từ 0 trở đi. */
  impact(casterUid: string, targets: UnitView[], allies: UnitView[]) {
    const p = this.pending.get(casterUid);
    if (!p) return false;
    this.pending.delete(casterUid);
    const ctx = p.ctx;
    if (targets.length) {
      ctx.targets = targets;
      const c = centroid(targets, false);
      const dx = c.x - ctx.caster.root.x, dy = c.y - ctx.caster.root.y, len = Math.hypot(dx, dy);
      if (len > 1) { ctx.dirX = dx / len; ctx.dirY = dy / len; }
    }
    ctx.allies = allies;
    for (const ev of this.tl(p.vfx)!) if (ev.t >= 0) this.schedule(ev.t, ev, ctx);
    return true;
  }

  /** Chạy ngay một sự kiện (VFX Lab dùng để thử từng hiệu ứng). */
  fire(ev: FxEvent, ctx: CastCtx) { this.run(ev, ctx); }

  /**
   * Hẹn một danh sách sự kiện theo t (giây, tính từ bây giờ cộng delay). def là điểm đặt khi sự kiện không ghi at:
   * muzzle của đạn mặc định weapon, impact mặc định target.
   */
  play(events: FxEvent[], ctx: CastCtx, def: Anchor = 'caster', delay = 0) {
    for (const ev of events) this.schedule(delay + Math.max(0, ev.t), ev, ctx, def);
  }

  /**
   * Nội tại tự phát (impact skill passive_<heroId>, không có sự kiện attack): chạy các mốc từ 0 của timeline ngay.
   * Không đụng ngữ cảnh đang chờ (pending) của tuyệt kỹ cùng tướng.
   */
  passive(ctx: CastCtx, sv: SkillVfx) {
    if (!sv.timeline) return false;
    for (const ev of sv.timeline) if (ev.t >= 0) this.schedule(ev.t, ev, ctx, 'caster');
    return true;
  }

  private schedule(delay: number, ev: FxEvent, ctx: CastCtx, def: Anchor = 'caster') {
    if (delay <= 0) { this.run(ev, ctx, def); return; }
    const slot = this.sched.find(s => !s.ev);
    if (!slot) { this.run(ev, ctx, def); return; }
    slot.at = this.now + delay; slot.ev = ev; slot.ctx = ctx; slot.def = def;
  }

  /** Điểm đặt của sự kiện; anchor lặp theo từng mục tiêu thì trả nhiều điểm. */
  points(ev: FxEvent, ctx: CastCtx, def: Anchor = 'caster'): FxPoint[] {
    const face = ctx.caster.facing;
    const dx = (ev.dx ?? 0) * face, dy = ev.dy ?? 0;
    const at: Anchor = ev.at ?? def;
    const c = ctx.caster;
    const one = (x: number, y: number, feet: number, unit: UnitView | null) => [{ x: x + dx, y: y + dy, feet: feet + dy, unit }];
    switch (at) {
      case 'caster': return one(c.root.x + c.body.x, c.root.y, c.root.y, c);
      case 'casterCenter': { const p = c.center(); return one(p.x, p.y, c.root.y, c); }
      case 'weapon': { const p = c.weaponTip(); return one(p.x, p.y, c.root.y, c); }
      case 'front': return one(c.root.x + c.body.x, c.root.y, c.root.y, c);
      case 'target': return ctx.targets.map(t => { const p = t.center(); return { x: p.x + dx, y: p.y + dy, feet: t.root.y + dy, unit: t }; });
      case 'targetFeet': return ctx.targets.map(t => ({ x: t.root.x + dx, y: t.root.y + dy, feet: t.root.y + dy, unit: t }));
      case 'allies': return ctx.allies.map(t => { const p = t.center(); return { x: p.x + dx, y: p.y + dy, feet: t.root.y + dy, unit: t }; });
      case 'targets':
      case 'targetsFeet': {
        if (!ctx.targets.length) return one(c.root.x + 90 * face, c.root.y - (at === 'targets' ? c.height * 0.5 : 0), c.root.y, null);
        const p = centroid(ctx.targets, at === 'targetsFeet');
        return one(p.x, p.y, p.feet, null);
      }
    }
  }

  private run(ev: FxEvent, ctx: CastCtx, def: Anchor = 'caster') {
    const tone = ctx.tone;
    // Trang phục: sự kiện đã đổi màu, mọi dải tra trong lúc chạy đổi thành dải skin.
    if (tone) { withRampOverride(tone.ramp, () => this.runEv(tone.event(ev), ctx, def)); return; }
    this.runEv(ev, ctx, def);
  }

  private runEv(ev: FxEvent, ctx: CastCtx, def: Anchor) {
    const face = ctx.caster.facing;
    const color = ev.color ? hex(ev.color) : ctx.color;
    switch (ev.fx) {
      case 'shake': this.host.shake(ev.amount ?? 0.3); return;
      case 'hitstop': this.host.hitStop(ev.ms ?? 60); return;
      case 'slowmo': this.host.slowMo(ev.factor ?? 0.3, ev.ms ?? 300); return;
      case 'flash': this.host.screenFlash(color, ev.alpha ?? 0.4, ev.dur ?? 0.2); return;
      case 'bloom': this.host.bloomPulse(ev.scale ?? 2.4, ev.dur ?? 0.35); return;
      case 'afterimage': {
        // Bóng mờ đuổi theo (UnitView.afterimage).
        const u = ctx.caster as UnitView & { afterimage?: (o: Record<string, unknown>) => void };
        u.afterimage?.({ count: ev.count ?? 5, interval: ev.interval ?? 0.05, alpha: ev.alpha ?? 0.5, color, life: ev.dur ?? 0.3, blend: ev.layer === 'add' ? 'add' : 'normal' });
        return;
      }
      case 'chain': this.chain(ev, ctx, color); return;
    }
    for (const p of this.points(ev, ctx, def)) {
      switch (ev.fx) {
        case 'burst': this.burst(ev, p.x, p.y, p.feet, face, color); break;
        case 'sprite': {
          const flat = ev.flat ?? 1;
          const layer = ev.layer === 'ground' ? this.groundGlow : this.sprites;
          layer.play(ev.frame ?? 'glow', p.x, p.y, {
            tint: color, dur: ev.dur ?? 0.3, sx0: ev.from ?? 0.3, sy0: (ev.from ?? 0.3) * flat, sx1: ev.to ?? 1.5, sy1: (ev.to ?? 1.5) * flat,
            a0: ev.alpha ?? 1, rot: (ev.rot ?? 0) * DEG * face, spin: (ev.spin?.[0] ?? 0) * face
          });
          break;
        }
        case 'ring': this.ring(p.x, p.feet, color, ev.from ?? 0.3, ev.to ?? 2.5, ev.dur ?? 0.45, ev.flat ?? 0.35); break;
        case 'crack': this.crack(p.x, p.feet, color, ev.size ?? 1, ev.dur ?? 1.4); break;
        case 'arc': this.arc(ev, p.x, p.y, face, color); break;
        case 'beam': this.beam(ev, p.x, p.feet, ctx, color); break;
        case 'spikes': this.spikes(ev, p.x, p.feet, ctx); break;
        case 'toss': this.toss(ev, p.x, p.y, ctx); break;
        case 'dragon': this.summonDragon(ev, p.x, p.y, ctx, color); break;
        case 'gust': this.gust(ev, p.x, p.y, ctx, color); break;
        case 'hit': if (p.unit) this.hit(ev.type ?? 'cut', p.unit, ctx.caster.root.x, ctx.caster.root.y, null, color, ev.power ?? 1.5, false); break;
        case 'shockwave': this.host.shockwave(p.x, p.y, ev.dur ?? 0.8, ev.amplitude, ev.wavelength); break;
        case 'zoom': this.host.zoomBlur(p.x, p.y, ev.strength ?? 0.2, ev.dur ?? 0.4); break;
        case 'lightning': this.strikeFx(ev, p, ctx, color); break;
        case 'pillar': this.pillar(p.x, p.feet, color, ev.width ?? 90, ev.height ?? 360, ev.dur ?? 0.7, ev.alpha ?? 0.9); break;
        case 'aura': this.aura(ev, p, color); break;
        case 'dome': this.dome(p.x, p.feet, color, ev.radius ?? 110, ev.dur ?? 1.2, ev.alpha ?? 0.8); break;
        case 'projectile': this.projectileFx(ev, p, ctx, color); break;
        case 'rain': this.rain(ev, p, ctx, color); break;
        case 'slashwave': this.slashwave(ev, p, ctx, color); break;
        case 'text': this.text(ev.text ?? 'BÙM', p.x, p.y, color, ev.size ?? 46, ev.dur ?? 0.8); break;
        case 'wisp': case 'sigil': case 'band': case 'flames': case 'mat': this.runV2(ev, p, face, color); break;
        default:
          // Hiệu ứng riêng của tướng (x_<heroId>_<tên>) ở vfx/custom/<phe>.ts. Loại mới trong hợp đồng mà chưa có runtime thì bỏ qua.
          if (ev.fx.startsWith('x_')) CUSTOM_FX[ev.fx]?.(this, ev, p, ctx, color);
      }
    }
  }

  /**
   * Trúng đòn v2 (V2): phần phát sáng bằng vật liệu (V2Fx), phần vật thể có viền giữ như cũ (đá, tinh thể,
   * giọt nước, lá, tia sét gấp khúc, vết nứt). Không còn sao bốn cánh mực.
   */
  private hitV2(v2: V2Fx, type: HitType, target: UnitView, c: { x: number; y: number }, feet: number, ax: number, ay: number, dir: { x: number; y: number } | null, color: number, power: number, crit: boolean, ult: boolean, rampName?: RampName) {
    const fixed: Partial<Record<HitType, RampName>> = { fire: 'fire', ice: 'frost', shock: 'thunder', poison: 'poison', water: 'water', wind: 'jade', holy: 'gold', dark: 'violet' };
    const ramp = v2.ramp(rampName ?? fixed[type], color);
    if (crit) v2.spawn(c.x, c.y, { frame: 'streak', size: 220 * power, stretch: 0.8, dur: 0.22, ramp, inten: 1.5, inten2: 0.8, from: 0.3, to: 1.2, grow: 0.3, fadeAt: 0.3, soft: 0.3, nvx: -3, streak: 1 });
    const p = Math.min(power, 1.6);
    switch (type) {
      case 'fire': v2.fireHit(c.x, c.y, feet, power, ramp, ult); return;
      case 'cut': {
        let dx = dir ? dir.x : ax * 0.6 - ay * 0.8, dy = dir ? dir.y : ay * 0.6 + ax * 0.8;
        const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
        v2.cutHit(c.x, c.y, dx, dy, power, ramp, ult);
        return;
      }
    }
    v2.typeHit(type, c.x, c.y, feet, target.height, ax, ay, power, ramp, ult);
    switch (type) {
      case 'blunt':
        this.dust.burst(c.x, feet - 10, { count: Math.round(4 * power), frame: Math.random() < 0.5 ? 'rock' : 'rock2', color: 0xffffff, speed: [260, 560], life: [0.5, 0.8], angle: -Math.PI / 2, spread: 1.7, gravity: 1900, spin: [6, 14], size: 0.9, size2: 0.9, floor: feet + 4, priority: 0 });
        if (power >= 1.4 || crit) this.crack(target.root.x, feet, color, 0.55 * power, 1.1);
        return;
      case 'ice':
        this.dust.burst(c.x, c.y, { count: Math.round(5 * power), frame: 'crystal', color: 0xffffff, speed: [200, 480], life: [0.45, 0.7], angle: -Math.PI / 2, spread: 2.6, gravity: 1500, spin: [5, 12], size: 0.8, size2: 0.7, randomRotation: true, floor: feet + 4, priority: 2 });
        return;
      case 'shock': {
        const h = target.height;
        for (let i = 0; i < 2; i++) {
          const a = Math.random() * Math.PI * 2, r = h * (0.35 + Math.random() * 0.2);
          this.lightning.strike(c.x + Math.cos(a) * r * 0.4, c.y + Math.sin(a) * r, c.x + Math.cos(a + 2.4) * r * 0.5, c.y + Math.sin(a + 2.4) * r * 0.8, { color: mix(color, 0x9fd8ff, 0.5), dur: 0.14 + i * 0.04, delay: i * 0.03, width: 3 * p, jag: 0.3, rate: 40 });
        }
        return;
      }
      case 'water':
        this.dust.burst(c.x, c.y, { count: Math.round(5 * power), frame: 'tear', color: 0xffffff, speed: [160, 420], life: [0.35, 0.6], angle: -Math.PI / 2, spread: 2.6, gravity: 1300, size: 0.5, size2: 0.6, floor: feet + 4, priority: 2 });
        return;
      case 'wind': {
        const rot = Math.atan2(ay, ax);
        this.dust.burst(c.x, c.y, { count: Math.round(5 * power), frame: Math.random() < 0.5 ? 'leaf' : 'feather', color: 0xffffff, speed: [200, 420], life: [0.45, 0.8], angle: rot - 0.6, spread: 1.6, gravity: 120, drag: 2, spin: [5, 10], size: 0.8, size2: 0.7, randomRotation: true, priority: 2 });
        return;
      }
    }
  }

  /** Loại fx của VFX v2. Chưa có atlas v2 thì bỏ qua. */
  private runV2(ev: FxEvent, p: FxPoint, face: number, color: number) {
    const v = this.v2;
    if (!v) return;
    const ramp = v.ramp(ev.ramp as RampName | undefined, color);
    const delay = ev.delay ?? 0;
    switch (ev.fx) {
      case 'wisp':
        v.wisp(p.x, p.y, { count: ev.count, radius: ev.radius, flat: ev.flat, dur: ev.dur, speed: (ev.velocity ?? 4.2) * face, size: ev.size, ramp, inten: ev.power, inward: ev.inward, delay, layer: ev.layer === 'ground' ? 'ground' : 'glow' });
        break;
      case 'sigil':
        v.sigil(p.x, p.feet, { size: ev.size, flat: ev.flat, dur: ev.dur, spin: (ev.spin?.[0] ?? 0.7) * face, ramp, inten: ev.power, delay, frame: ev.v2frame });
        break;
      case 'flames':
        v.flames(p.x, p.feet, { count: ev.count, radius: ev.radius, flat: ev.flat, height: ev.height, dur: ev.dur, life: ev.life?.[0], ramp, inten: ev.power, delay });
        break;
      case 'band': {
        const th = (d: number) => (face > 0 ? d * DEG : Math.PI - d * DEG);
        v.band(p.x, p.y, { radius: ev.radius ?? 210, flat: ev.flat ?? 0.38, a0: th(ev.arcFrom ?? 200), a1: th(ev.arcTo ?? -60), sweep: ev.dur ?? 0.18, hold: ev.hold ?? 0.5, fade: ev.fade ?? 0.6, width: ev.width ?? 110, ramp, inten: ev.power, flow: ev.velocity, delay, layer: ev.layer === 'add' ? 'glow' : 'ground' });
        break;
      }
      case 'mat': {
        v.spawn(p.x, ev.layer === 'ground' ? p.feet : p.y, {
          frame: ev.v2frame ?? 'dot', ramp, size: ev.size, dur: ev.dur, delay, from: ev.from, to: ev.to, flat: ev.flat ?? 1,
          rot: (ev.rot ?? 0) * DEG * face, spin: (ev.spin?.[0] ?? 0) * face, inten: ev.power, alpha: ev.alpha, flipY: face < 0,
          layer: ev.layer === 'ground' ? 'ground' : 'glow', fadeIn: ev.fadeIn, fadeAt: ev.fadeAt, nvx: (ev.velocity ?? 0) * face, streak: ev.stretch
        });
        if (ev.ink) v.spawn(p.x, p.feet, { frame: 'puff', ramp: rampV('ink'), size: (ev.size ?? 160) * 1.1, flat: 0.42, dur: ev.dur, delay, alpha: 0.32, layer: 'ink', from: ev.from, to: ev.to });
        break;
      }
    }
  }

  private burst(ev: FxEvent, x: number, y: number, feet: number, face: number, color: number) {
    const ang = ev.angle ?? 0;
    // Góc theo hướng mặt: quay mặt sang trái thì lật ngang.
    const a = face > 0 ? ang * DEG : Math.PI - ang * DEG;
    const o: BurstOpts = {
      count: ev.count ?? 12, color, frame: ev.frame ?? 'glow',
      speed: ev.speed, life: ev.life, gravity: ev.gravity, size: ev.size, size2: ev.size2,
      angle: a, spread: ev.spread !== undefined ? ev.spread * DEG : undefined, drag: ev.drag, stretch: ev.stretch,
      spin: ev.spin, radius: ev.radius, flat: ev.flat, fadeIn: ev.fadeIn, alpha: ev.alpha,
      randomRotation: ev.frame === 'leaf' || ev.frame === 'rock' || ev.frame === 'rock2' || ev.frame === 'shard',
      floor: ev.floor ? feet + 4 : undefined,
      priority: ev.priority
    };
    if (ev.color2) o.color2 = hex(ev.color2);
    (ev.layer === 'normal' ? this.dust : this.sparks).burst(x, y, o);
  }

  // Hiệu ứng nền tảng

  ring(x: number, y: number, color: number, from = 0.3, to = 1.6, dur = 0.45, flat = 0.45) {
    this.groundGlow.play('ringSoft', x, y, { tint: color, dur, sx0: from, sy0: from * flat, sx1: to, sy1: to * flat });
  }

  /** Vòng sáng đứng (không ép), dùng cho buff, hồi máu trên người. */
  halo(x: number, y: number, color: number, from = 0.3, to = 1.4, dur = 0.45) {
    this.sprites.play('ring', x, y, { tint: color, dur, sx0: from, sy0: from * 0.45, sx1: to, sy1: to * 0.45 });
  }

  crack(x: number, y: number, color: number, size = 1, dur = 1.4) {
    const s = 0.75 * size;
    this.groundDecal.play('crack', x, y, { dur, sx0: s * 0.9, sy0: s * 0.9, sx1: s, sy1: s, hold: 0.55, ease: 1 });
    this.groundGlow.play('crackGlow', x, y, { tint: color, dur: dur * 0.6, sx0: s * 0.9, sx1: s, a0: 1, ease: 1 });
  }

  /**
   * Hiệu ứng trúng đòn theo kiểu. dir là hướng vung của vũ khí (null thì lấy hướng từ người đánh tới mục tiêu).
   * power 1 là đòn thường, khoảng 1,4 chí mạng, 2 tuyệt kỹ.
   */
  hit(type: HitType, target: UnitView, fromX: number, fromY: number, dir: { x: number; y: number } | null, color: number, power: number, crit: boolean, ult = false, rampName?: RampName) {
    const c = target.center();
    const feet = target.root.y;
    let ax = c.x - fromX, ay = c.y - fromY;
    const al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
    const hot = mix(color, 0xffffff, 0.55);
    const p2 = Math.min(power, 1.6);
    // Tuyệt kỹ có bloom toàn màn hình: chớp và quầng nhẹ hẳn, nếu không bloom thổi bóng trắng thành một mảng cháy.
    target.flash(ult ? 0.2 : 0.85);
    const v2 = this.v2;
    if (v2) { this.hitV2(v2, type, target, c, feet, ax, ay, dir, color, power, crit, ult, rampName); return; }
    this.sprites.play('glow', c.x, c.y, { tint: mix(color, 0xffffff, 0.3), dur: 0.14, sx0: 0.6 * p2, sx1: 1.4 * p2, a0: ult ? 0.1 : 0.65 });
    this.ink.hit(c.x, c.y, power, crit);
    if (crit) this.sprites.play('flare', c.x, c.y, { tint: hot, dur: 0.22, sx0: 0.3, sy0: 0.8, sx1: 1.4 * power, sy1: 0.5 });
    switch (type) {
      case 'cut': {
        // Vệt cắt xoay theo hướng vung; tia lửa bay tiếp theo hướng vung, trắng nóng rồi đỏ dần theo màu chiêu.
        let dx = dir ? dir.x : ax * 0.6 - ay * 0.8, dy = dir ? dir.y : ay * 0.6 + ax * 0.8;
        const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
        const rot = Math.atan2(dy, dx);
        this.sprites.play('cut', c.x, c.y, { tint: color, dur: 0.2, sx0: 0.2, sy0: 1.6, sx1: 0.85 * power, sy1: 0.5, rot });
        this.sprites.play('cut', c.x, c.y, { tint: 0xffffff, dur: 0.14, sx0: 0.15, sy0: 0.8, sx1: 0.7 * power, sy1: 0.25, rot });
        this.sparks.burst(c.x, c.y, { count: Math.round(9 * power), frame: 'spark', color: 0xffffff, color2: color, speed: [380, 980], life: [0.14, 0.34], angle: rot, spread: 1.5, gravity: 1500, drag: 2, stretch: 0.9, size: 0.6, size2: 0.35, priority: 2 });
        this.sparks.burst(c.x, c.y, { count: Math.round(4 * power), color: hot, speed: [80, 260], life: [0.2, 0.45], gravity: 500, size: 0.22, priority: 0 });
        return;
      }
      case 'pierce': {
        // Đâm: tia xuyên dọc hướng đâm, nón tia lửa phụt ra sau lưng mục tiêu.
        const rot = Math.atan2(ay, ax);
        this.sprites.play('cut', c.x + ax * 18, c.y + ay * 18, { tint: color, dur: 0.18, sx0: 0.25, sy0: 1.2, sx1: 1.0 * power, sy1: 0.35, rot });
        this.sprites.play('cut', c.x + ax * 18, c.y + ay * 18, { tint: 0xffffff, dur: 0.12, sx0: 0.2, sy0: 0.6, sx1: 0.75 * power, sy1: 0.2, rot });
        this.sprites.play('ring', c.x, c.y, { tint: color, dur: 0.2, sx0: 0.15, sy0: 0.3, sx1: 0.35 * power, sy1: 0.75 * power, rot });
        this.sparks.burst(c.x, c.y, { count: Math.round(8 * power), frame: 'spark', color: 0xffffff, color2: color, speed: [420, 1050], life: [0.12, 0.3], angle: rot, spread: 0.8, gravity: 900, drag: 2.5, stretch: 1.0, size: 0.55, size2: 0.3, priority: 2 });
        return;
      }
      case 'blunt': {
        // Đập: vòng sóng sát đất, bụi tỏa ngang, đá vụn nảy, vết nứt khi đòn nặng.
        this.ring(target.root.x, feet, color, 0.2, 1.3 * power, 0.32, 0.36);
        this.dust.burst(target.root.x, feet - 6, { count: Math.round(6 * power), frame: 'dust', color: DUST, alpha: 0.6, speed: [90, 280], life: [0.45, 0.85], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -40, drag: 3, size: 0.75, size2: 1.9, fadeIn: 0.12, radius: 14, priority: 0 });
        this.dust.burst(c.x, feet - 10, { count: Math.round(4 * power), frame: Math.random() < 0.5 ? 'rock' : 'rock2', color: 0xffffff, speed: [260, 560], life: [0.5, 0.8], angle: -Math.PI / 2, spread: 1.7, gravity: 1900, spin: [6, 14], size: 0.9, size2: 0.9, floor: feet + 4, priority: 0 });
        this.sparks.burst(c.x, c.y, { count: Math.round(4 * power), frame: 'spark', color: 0xffffff, color2: color, speed: [300, 700], life: [0.12, 0.26], gravity: 1200, stretch: 0.7, size: 0.5, size2: 0.3, priority: 2 });
        if (power >= 1.4 || crit) this.crack(target.root.x, feet, color, 0.55 * power, 1.1);
        return;
      }
      case 'fire': {
        // Cháy nổ: quả cầu lửa bùng, lưỡi lửa bốc lên, than hồng văng, khói tối, vòng lửa dưới chân.
        this.sprites.play('glow', c.x, c.y, { tint: 0xff8a3d, dur: 0.3, sx0: 1.1 * p2, sx1: 2.5 * p2, a0: ult ? 0.12 : 0.6 });
        this.sparks.burst(c.x, c.y + 10, { count: Math.round(10 * power), frame: 'fire', color: ult ? 0xffb35a : 0xffe2a0, color2: color, speed: [90, 300], life: [0.25, 0.5], angle: -Math.PI / 2, spread: 2.2, gravity: -420, drag: 1.4, size: 0.7, size2: 0.35, radius: 14, priority: 2 });
        this.sparks.burst(c.x, c.y, { count: Math.round(4 * power), frame: 'spark', color: 0xffd27a, color2: 0xff4d2e, speed: [250, 600], life: [0.2, 0.4], gravity: 700, stretch: 0.5, size: 0.4, size2: 0.25, priority: 0 });
        this.dust.burst(c.x, c.y - 10, { count: 3, frame: 'dust', color: 0x3e3040, alpha: 0.55, speed: [20, 70], life: [0.5, 0.9], angle: -Math.PI / 2, spread: 1.2, gravity: -90, drag: 2, size: 0.6, size2: 1.8, fadeIn: 0.25, priority: 0 });
        this.ring(target.root.x, feet, 0xff6a2a, 0.2, 1.1 * power, 0.32, 0.36);
        return;
      }
      case 'ice': {
        // Băng vỡ: chớp lạnh, tinh thể băng văng rơi xuống đất, mảnh sáng xanh, sương trắng, vòng băng dưới chân.
        this.sprites.play('glow', c.x, c.y, { tint: 0xaef0ff, dur: 0.22, sx0: 1, sx1: 2.2 * p2, a0: ult ? 0.1 : 0.55 });
        this.sprites.play('star', c.x, c.y, { tint: 0xe8fbff, dur: 0.2, sx0: 0.6, sx1: 1.6 * p2, spin: 3 });
        this.dust.burst(c.x, c.y, { count: Math.round(6 * power), frame: 'crystal', color: 0xffffff, speed: [200, 480], life: [0.45, 0.7], angle: -Math.PI / 2, spread: 2.6, gravity: 1500, spin: [5, 12], size: 0.9, size2: 0.8, randomRotation: true, floor: feet + 4, priority: 2 });
        this.sparks.burst(c.x, c.y, { count: Math.round(5 * power), frame: 'shard', color: 0xffffff, color2: 0x7fd6ff, speed: [150, 420], life: [0.25, 0.45], gravity: 400, drag: 2, spin: [6, 12], size: 0.4, size2: 0.2, randomRotation: true, priority: 0 });
        this.dust.burst(target.root.x, feet - 8, { count: 3, frame: 'dust', color: 0xd8f4ff, alpha: 0.45, speed: [40, 140], life: [0.5, 0.9], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -20, drag: 3, size: 0.6, size2: 1.7, fadeIn: 0.2, priority: 0 });
        this.ring(target.root.x, feet, 0x9fe8ff, 0.2, 1.1 * power, 0.4, 0.34);
        return;
      }
      case 'shock': {
        // Sét giật: ba tia sét ngắn quanh thân, tia lửa điện tóe, quầng lam trắng.
        this.sprites.play('glow', c.x, c.y, { tint: mix(color, 0xbfe6ff, 0.5), dur: 0.16, sx0: 1, sx1: 2 * p2, a0: ult ? 0.12 : 0.7 });
        const h = target.height;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2, r = h * (0.35 + Math.random() * 0.2);
          this.lightning.strike(c.x + Math.cos(a) * r * 0.4, c.y + Math.sin(a) * r, c.x + Math.cos(a + 2.4) * r * 0.5, c.y + Math.sin(a + 2.4) * r * 0.8, { color: mix(color, 0x9fd8ff, 0.4), dur: 0.16 + i * 0.04, delay: i * 0.03, width: 4 * p2, jag: 0.3, rate: 40 });
        }
        this.sparks.burst(c.x, c.y, { count: Math.round(8 * power), frame: 'spark', color: 0xffffff, color2: 0x7fc8ff, speed: [300, 800], life: [0.08, 0.2], gravity: 300, stretch: 0.9, size: 0.4, size2: 0.25, priority: 2 });
        return;
      }
      case 'poison': {
        // Độc sủi bọt: bọt xanh độc trồi lên, giọt độc bắn, vũng độc dưới chân, khói lục.
        const toxic = mix(color, 0x9dff5a, 0.5);
        this.sprites.play('glow', c.x, c.y, { tint: toxic, dur: 0.25, sx0: 1, sx1: 2.2 * p2, a0: ult ? 0.1 : 0.5 });
        this.sparks.burst(c.x, c.y + 10, { count: Math.round(8 * power), frame: 'bub', color: toxic, color2: 0x3d8a2a, speed: [40, 160], life: [0.4, 0.75], angle: -Math.PI / 2, spread: 1.8, gravity: -160, drag: 1.2, size: 0.55, size2: 1.2, radius: 18, priority: 2 });
        this.dust.burst(c.x, c.y, { count: 3, frame: 'dust', color: 0x6fa046, alpha: 0.5, speed: [30, 90], life: [0.5, 0.9], gravity: -60, drag: 2, size: 0.55, size2: 1.6, fadeIn: 0.2, priority: 0 });
        this.groundGlow.play('ringSoft', target.root.x, feet, { tint: toxic, dur: 0.7, sx0: 0.4, sy0: 0.14, sx1: 0.9 * power, sy1: 0.3 * power, a0: 0.75, hold: 0.4 });
        return;
      }
      case 'water': {
        // Nước bắn: giọt nước tung lên rơi xuống, bọt, gợn sóng dưới chân.
        this.sprites.play('ring', c.x, c.y, { tint: 0x9fe0ff, dur: 0.24, sx0: 0.2, sx1: 1 * power, a0: 0.8 });
        this.dust.burst(c.x, c.y, { count: Math.round(8 * power), frame: 'tear', color: 0xffffff, speed: [160, 420], life: [0.35, 0.6], angle: -Math.PI / 2, spread: 2.6, gravity: 1300, size: 0.55, size2: 0.7, floor: feet + 4, priority: 2 });
        this.sparks.burst(c.x, c.y, { count: Math.round(4 * power), frame: 'bub', color: 0xbff0ff, speed: [60, 200], life: [0.3, 0.55], gravity: -100, size: 0.4, size2: 0.8, priority: 0 });
        this.ring(target.root.x, feet, 0x7fd6ff, 0.2, 1.2 * power, 0.45, 0.32);
        this.ring(target.root.x, feet, 0x7fd6ff, 0.1, 0.8 * power, 0.55, 0.32);
        return;
      }
      case 'wind': {
        // Gió xoáy: lốc nhỏ quanh thân, vệt chém gió, lá và lông vũ cuốn bay.
        this.gust({ t: 0, fx: 'gust', swirl: true, count: 3, radius: target.height * 0.45, dur: 0.5, width: 12, alpha: 0.95 }, c.x, c.y, null, mix(color, 0xdffbff, 0.5));
        const rot = Math.atan2(ay, ax);
        this.sprites.play('cut', c.x, c.y, { tint: mix(color, 0xffffff, 0.5), dur: 0.16, sx0: 0.2, sy0: 1.2, sx1: 0.8 * power, sy1: 0.3, rot: rot + 0.6 });
        this.dust.burst(c.x, c.y, { count: Math.round(6 * power), frame: Math.random() < 0.5 ? 'leaf' : 'feather', color: 0xffffff, speed: [200, 420], life: [0.45, 0.8], angle: rot - 0.6, spread: 1.6, gravity: 120, drag: 2, spin: [5, 10], size: 0.8, size2: 0.7, randomRotation: true, priority: 2 });
        return;
      }
      case 'holy': {
        // Ánh sáng thánh: cột sáng mảnh rọi xuống, vòng hào quang đứng, sao vàng bung.
        const gold = mix(color, 0xfff0a0, 0.5);
        this.sprites.play('pillar', c.x, feet, { tint: gold, dur: 0.4, anchorY: 1, sx0: 0.4, sy0: 0.6, sx1: 1.2 * p2, sy1: (target.height * 1.6) / 128, a0: ult ? 0.35 : 0.8, hold: 0.3 });
        this.sprites.play('ring', c.x, c.y, { tint: gold, dur: 0.3, sx0: 0.2, sx1: 1.1 * power, a0: ult ? 0.4 : 1 });
        this.sparks.burst(c.x, c.y, { count: Math.round(8 * power), frame: 'star', color: 0xffffff, color2: gold, speed: [120, 380], life: [0.3, 0.6], gravity: -60, drag: 1.5, size: 0.6, size2: 0.1, priority: 2 });
        return;
      }
      case 'dark': {
        // Khói tối: khói tím đen nở ra, mảnh tối xoay, quầng tím, đầu lâu mờ thoáng hiện.
        const ink = mix(color, 0x2a1440, 0.6);
        this.dust.burst(c.x, c.y, { count: Math.round(6 * power), frame: 'dust', color: ink, alpha: 0.8, speed: [60, 200], life: [0.45, 0.85], gravity: -50, drag: 2.5, size: 0.7, size2: 2, fadeIn: 0.15, radius: 10, priority: 2 });
        this.sprites.play('glow', c.x, c.y, { tint: mix(color, 0x9a4dff, 0.5), dur: 0.3, sx0: 1, sx1: 2.2 * p2, a0: ult ? 0.1 : 0.5 });
        this.sprites.play('skull', c.x, c.y - 10, { tint: mix(color, 0xc9a0ff, 0.5), dur: 0.4, sx0: 0.6, sx1: 1.3, a0: ult ? 0.25 : 0.55, vy: -50 });
        this.sparks.burst(c.x, c.y, { count: Math.round(5 * power), frame: 'shard', color: 0xd8b8ff, color2: color, speed: [140, 380], life: [0.25, 0.45], gravity: 200, drag: 2, spin: [6, 12], size: 0.4, size2: 0.2, randomRotation: true, priority: 0 });
        return;
      }
      case 'magic':
      default: {
        // Phép: mảnh sáng xoay bắn tung, sao lấp lánh, vòng phép.
        this.sprites.play('ring', c.x, c.y, { tint: color, dur: 0.26, sx0: 0.15, sx1: 0.85 * power, sy0: 0.15, sy1: 0.85 * power, a0: ult ? 0.45 : 1 });
        this.sprites.play('glow', c.x, c.y, { tint: color, dur: 0.3, sx0: 1.2 * p2, sx1: 2.6 * p2, a0: ult ? 0.08 : 0.55 });
        this.sparks.burst(c.x, c.y, { count: Math.round(8 * power), frame: 'shard', color: 0xffffff, color2: color, speed: [180, 560], life: [0.28, 0.55], gravity: 380, drag: 2.5, spin: [8, 16], size: 0.55, size2: 0.25, randomRotation: true, priority: 2 });
        this.sparks.burst(c.x, c.y, { count: Math.round(3 * power), frame: 'star', color: 0xffffff, color2: color, speed: [60, 220], life: [0.3, 0.6], gravity: -120, size: 0.6, size2: 0.1, priority: 0 });
        return;
      }
    }
  }

  /** Lướt tới: vệt tốc độ dọc đường lướt, bụi ở chỗ bật đi. */
  dash(fx: number, fy: number, tx: number, ty: number, color: number, height: number) {
    const dx = tx - fx, dy = ty - fy, len = Math.hypot(dx, dy);
    if (len < 10) return;
    const rot = Math.atan2(dy, dx);
    for (let i = 0; i < 3; i++) {
      const off = (i - 1) * height * 0.22;
      this.sprites.play('cut', fx + dx * 0.5, fy + dy * 0.5 - height * 0.5 + off, { tint: i === 1 ? 0xffffff : color, dur: 0.22, delay: i * 0.03, sx0: len / 256 * 0.3, sx1: len / 256 * 1.1, sy0: 0.6, sy1: 0.2, rot, a0: 0.8 });
    }
    this.dust.burst(fx, fy - 4, { count: 6, frame: 'dust', color: DUST, alpha: 0.55, speed: [60, 200], life: [0.35, 0.6], angle: rot + Math.PI, spread: 1.6, flat: 0.35, gravity: -40, drag: 3, size: 0.6, size2: 1.6, fadeIn: 0.12, priority: 0 });
  }

  /** Bị hất văng: bụi kéo dài dọc đường văng, đá vụn ở chỗ bật đi. */
  knockback(fx: number, fy: number, tx: number, ty: number) {
    this.dust.burst(fx, fy - 4, { count: 8, frame: 'dust', color: DUST, alpha: 0.55, speed: [30, 120], life: [0.4, 0.8], line: { dx: tx - fx, dy: ty - fy }, flat: 0.35, gravity: -30, drag: 3, size: 0.55, size2: 1.7, fadeIn: 0.2, priority: 0 });
    this.dust.burst(fx, fy - 8, { count: 3, frame: 'rock2', color: 0xffffff, speed: [200, 420], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 1.4, gravity: 1800, spin: [6, 12], size: 0.8, size2: 0.8, floor: fy + 4, priority: 0 });
  }

  // Fx: sét, cột sáng, quầng, khiên, đạn, mưa, kiếm khí, chữ

  /**
   * Sét: at là mục tiêu (target, targetFeet, targets, allies) thì giáng từ trời xuống điểm đó; at là người ra chiêu
   * (caster, weapon, front...) thì phóng từ điểm đó tới từng mục tiêu. count tia mỗi điểm, lệch nhau một chút.
   */
  private strikeFx(ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
    const at = ev.at ?? 'target';
    const fromSky = at === 'target' || at === 'targetFeet' || at === 'targets' || at === 'targetsFeet' || at === 'allies';
    const n = ev.count ?? 1, w = ev.width ?? 12, dur = ev.dur ?? 0.3;
    const ends = fromSky ? [p] : ctx.targets.length ? ctx.targets.map(t => { const c = t.center(); return { x: c.x, y: c.y, feet: t.root.y, unit: t }; }) : [{ x: p.x + ctx.caster.facing * 300, y: p.y, feet: p.feet, unit: null }];
    for (const e of ends) {
      for (let i = 0; i < n; i++) {
        const d = i * 0.05;
        const sx = fromSky ? e.x + (Math.random() - 0.5) * 120 : p.x, sy = fromSky ? e.y - 560 : p.y;
        const tx = e.x + (i ? (Math.random() - 0.5) * 40 : 0), ty = fromSky ? e.feet - 6 : e.y;
        this.lightning.strike(sx, sy, tx, ty, { color, dur, delay: d, width: w * (i ? 0.6 : 1), jag: fromSky ? 0.1 : 0.14, rate: 26 });
      }
      // Chỗ sét đánh: chớp, tia lửa điện, vòng và vết nứt sáng dưới chân.
      this.sprites.play('glow', e.x, fromSky ? e.feet - 30 : e.y, { tint: mix(color, 0xffffff, 0.4), dur: 0.22, sx0: 1.2, sx1: 2.6, a0: 0.8 });
      this.sparks.burst(e.x, fromSky ? e.feet - 20 : e.y, { count: 10, frame: 'spark', color: 0xffffff, color2: color, speed: [300, 800], life: [0.1, 0.25], gravity: 500, stretch: 0.9, size: 0.45, size2: 0.25, priority: 1 });
      if (fromSky) {
        this.ring(e.x, e.feet, color, 0.2, 1.6, 0.35, 0.34);
        this.groundGlow.play('crackGlow', e.x, e.feet, { tint: color, dur: 0.6, sx0: 0.35, sx1: 0.45, sy0: 0.35, sy1: 0.45 });
      }
    }
  }

  /** Sét hoặc dây nối lần lượt: mũi vũ khí tới mục tiêu 1, rồi 1 tới 2..., mỗi bước trễ interval giây. */
  private chain(ev: FxEvent, ctx: CastCtx, color: number) {
    const step = ev.interval ?? 0.07, dur = ev.dur ?? 0.28, w = ev.width ?? 9;
    let from = ctx.caster.weaponTip();
    ctx.targets.forEach((t, i) => {
      const c = t.center();
      this.lightning.strike(from.x, from.y, c.x, c.y, { color, dur, delay: i * step, width: w, jag: 0.16, rate: 30 });
      this.sprites.play('glow', c.x, c.y, { tint: mix(color, 0xffffff, 0.4), dur: 0.2, delay: i * step, sx0: 0.8, sx1: 1.8, a0: 0.8 });
      this.sprites.play('star', c.x, c.y, { tint: color, dur: 0.22, delay: i * step, sx0: 0.6, sx1: 1.4, spin: 5 });
      from = c;
    });
  }

  /** Cột sáng dựng đứng tại chân điểm đặt: vòng dưới đất, cột nở lên rồi tan, lõi trắng mảnh, hạt sáng bốc lên. */
  pillar(x: number, feet: number, color: number, width: number, height: number, dur: number, alpha: number) {
    const sx = width / 48, sy = height / 128;
    this.groundGlow.play('ringSoft', x, feet, { tint: color, dur: dur * 0.9, sx0: 0.3, sy0: 0.1, sx1: sx * 0.5, sy1: sx * 0.17, a0: alpha });
    this.sprites.play('pillar', x, feet, { tint: color, dur, anchorY: 1, sx0: sx * 0.25, sy0: sy * 0.3, sx1: sx, sy1: sy, a0: alpha, hold: 0.45 });
    this.sprites.play('pillar', x, feet, { tint: 0xffffff, dur: dur * 0.7, anchorY: 1, sx0: sx * 0.1, sy0: sy * 0.3, sx1: sx * 0.3, sy1: sy * 1.05, a0: alpha * 0.7, hold: 0.3 });
    this.sparks.burst(x, feet - 10, { count: 10, frame: 'star', color: 0xffffff, color2: color, speed: [120, 380], life: [0.4, 0.8], angle: -Math.PI / 2, spread: 0.35, gravity: -120, size: 0.45, size2: 0.1, radius: width * 0.3, priority: 1 });
  }

  /** Quầng bám người trong dur giây (vòng dưới chân phập phồng, quầng thân, hạt bốc lên). Điểm không có đơn vị thì bỏ qua. */
  private aura(ev: FxEvent, p: FxPoint, color: number) {
    if (!p.unit) return;
    // Đã có quầng trên người này thì làm mới, không chồng thêm.
    const a = this.auras.find(q => q.unit === p.unit) ?? this.auras.find(q => !q.unit);
    if (!a) return;
    a.unit = p.unit; a.t = 0; a.dur = ev.dur ?? 1.5; a.color = color; a.radius = (ev.radius ?? 70) / 64; a.alpha = ev.alpha ?? 0.8; a.acc = 0;
    a.ring.tint = color; a.body.tint = color;
    a.ring.visible = true; a.body.visible = true;
  }

  private updateAura(a: Aura, dt: number) {
    a.t += dt;
    const u = a.unit!;
    if (a.t >= a.dur || u.root.destroyed) { a.unit = null; a.ring.visible = false; a.body.visible = false; return; }
    const fadeIn = Math.min(1, a.t / 0.15), fadeOut = Math.min(1, (a.dur - a.t) / 0.3);
    const k = fadeIn * fadeOut * a.alpha;
    const pulse = 1 + 0.08 * Math.sin(a.t * 9);
    const x = u.root.x + u.body.x, feet = u.root.y;
    a.ring.position.set(x, feet);
    a.ring.scale.set(a.radius * pulse * 1.1, a.radius * pulse * 0.38);
    a.ring.alpha = k;
    a.body.position.set(x, feet - u.height * 0.5);
    a.body.scale.set(a.radius * 1.3 * pulse, (u.height / 64) * 1.1 * pulse);
    a.body.alpha = k * 0.5;
    a.acc += dt * 14;
    if (a.acc >= 1) {
      const n = Math.floor(a.acc); a.acc -= n;
      this.sparks.burst(x, feet - 6, { count: n, frame: 'glow', color: 0xffffff, color2: a.color, speed: [60, 160], life: [0.35, 0.6], angle: -Math.PI / 2, spread: 0.4, gravity: -60, size: 0.22, size2: 0.1, radius: 64 * a.radius * 0.6, priority: 0 });
    }
  }

  /** Khiên vòm bán cầu quanh điểm đặt: bật nở, giữ, mờ dần; vòng mặt đất và lấp lánh trên vành. */
  dome(x: number, feet: number, color: number, radius: number, dur: number, alpha: number) {
    const s = radius / 80;
    // Bật nở nhanh (0,22 giây, vượt cỡ một chút) rồi một bản giữ nguyên cỡ suốt dur, mờ dần ở cuối.
    const tint = mix(color, 0xffffff, 0.25);
    this.sprites.play('dome', x, feet + 4, { tint, dur: 0.22, anchorY: 0.985, sx0: s * 0.3, sy0: s * 0.15, sx1: s * 1.06, sy1: s * 1.06, a0: alpha, a1: alpha * 0.6 });
    this.sprites.play('dome', x, feet + 4, { tint, dur, delay: 0.18, anchorY: 0.985, sx0: s, sx1: s, a0: alpha, hold: 0.7, ease: 0 });
    this.groundGlow.play('ringSoft', x, feet, { tint: color, dur, sx0: s * 0.4, sy0: s * 0.12, sx1: s * 1.3, sy1: s * 0.42, a0: alpha * 0.8, hold: 0.6 });
    this.sparks.burst(x, feet - radius * 0.6, { count: 8, frame: 'star', color: 0xffffff, color2: color, speed: [60, 160], life: [0.3, 0.6], gravity: 0, size: 0.4, size2: 0.1, radius: radius * 0.8, priority: 0 });
  }

  /** Đạn trong timeline: bắn từ điểm đặt (mặc định mũi vũ khí) tới từng mục tiêu. dur hoặc velocity định thời gian bay. */
  private projectileFx(ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
    const spec: ProjectileSpec = ev.projectile ?? { kind: 'orb' };
    const from = ev.at ? { x: p.x, y: p.y } : ctx.caster.weaponTip();
    const dests = ctx.targets.length ? ctx.targets : [null];
    this.host.shot?.(spec.kind, ctx.caster);
    for (const t of dests) {
      const c = t ? t.center() : { x: from.x + ctx.caster.facing * 320, y: from.y };
      const dist = Math.hypot(c.x - from.x, c.y - from.y);
      this.projectiles.launch(spec, { caster: ctx.caster, from, target: t, to: c, dur: ev.dur ?? dist / (ev.velocity ?? 900), color, ctx });
    }
  }

  /**
   * Mưa vật rơi xuống vùng quanh điểm đặt (mặc định cụm mục tiêu) trong dur giây: count viên, bán kính radius.
   * Hình theo projectile.kind, hoặc theo frame (fire thành cầu lửa, leaf lá, feather lông, tear nước, star sao), mặc định mũi tên.
   */
  private rain(ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
    const kind: ProjectileKind = ev.projectile?.kind ?? RAIN_KIND[ev.frame ?? ''] ?? 'arrow';
    const spec: ProjectileSpec = { ...ev.projectile, kind, arc: 0 };
    const n = ev.count ?? 12, r = ev.radius ?? 130, span = ev.dur ?? 0.6;
    const slant = ctx.caster.facing * 90;
    this.host.shot?.(kind, ctx.caster, 0.7);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
      const tx = p.x + Math.cos(a) * d, ty = p.feet + Math.sin(a) * d * 0.4 - 10;
      this.projectiles.launch(spec, {
        caster: ctx.caster, from: { x: tx - slant, y: ty - 560 }, to: { x: tx, y: ty }, target: null,
        dur: ev.speed ? 560 / ev.speed[0] : 0.32, color, delay: (i / n) * span + Math.random() * 0.03, noMuzzle: true, minor: i % 3 !== 0, ctx
      });
    }
  }

  /** Kiếm khí trăng khuyết bay theo hướng đánh length px với velocity px/giây, xuyên qua rồi tan. */
  private slashwave(ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
    let dx = ctx.dirX, dy = ctx.dirY;
    if (Math.abs(dy) > 0.6) { dx = ctx.caster.facing; dy = 0; }
    const len = ev.length ?? 460, v = ev.velocity ?? 1200;
    const spec: ProjectileSpec = { kind: 'blade', size: ev.size ?? 2, color: ev.color, color2: ev.color2, trail: { width: ev.width ?? 34, life: 0.14 } };
    this.projectiles.launch(spec, { caster: ctx.caster, from: { x: p.x, y: p.y }, to: { x: p.x + dx * len, y: p.y + dy * len }, target: null, dur: len / v, color, noImpact: true, ctx });
  }

  /** Chữ hài nổi lên (font BitmapText của tên chiêu): bật to, lắc, bay lên, mờ. */
  text(str: string, x: number, y: number, color: number, size: number, dur: number) {
    const p = this.pops.find(q => !q.live) ?? this.pops.reduce((a, b) => (a.t / a.dur > b.t / b.dur ? a : b));
    if (!p.txt) {
      p.txt = new BitmapText({ text: ' ', style: { fontFamily: FONT_BANNER, fontSize: 72 } });
      p.txt.anchor.set(0.5);
      this.popLayer.addChild(p.txt);
    }
    p.txt.text = str;
    p.txt.tint = color;
    p.txt.position.set(x, y);
    p.txt.visible = true;
    p.live = true; p.t = 0; p.dur = dur; p.vy = -70; p.rot = (Math.random() - 0.5) * 0.3; p.size = size / 72;
    p.txt.scale.set(0); p.txt.alpha = 1; p.txt.rotation = p.rot;
  }

  private updatePop(p: Pop, dt: number) {
    p.t += dt;
    const t = p.txt!;
    if (p.t >= p.dur) { p.live = false; t.visible = false; return; }
    const u = p.t / p.dur;
    // Bật: 0 tới 1,3 trong 0,08 giây, về 1 ở 0,2 giây.
    const k = p.t < 0.08 ? 1.3 * p.t / 0.08 : p.t < 0.2 ? 1.3 - 0.3 * (p.t - 0.08) / 0.12 : 1;
    t.scale.set(p.size * k);
    t.y += p.vy * dt;
    t.rotation = p.rot + Math.sin(p.t * 30) * 0.06 * Math.max(0, 1 - p.t / 0.3);
    t.alpha = u < 0.65 ? 1 : 1 - (u - 0.65) / 0.35;
  }

  // Vòng quét

  private arc(ev: FxEvent, x: number, y: number, face: number, color: number) {
    const a = this.arcs.find(q => !q.live);
    if (!a) return;
    a.live = true; a.t = 0; a.dur = ev.dur ?? 0.16; a.fade = ev.hold ?? 0.22;
    a.cx = x; a.cy = y; a.r = ev.radius ?? 200; a.inner = ev.inner ?? 0.55; a.flat = ev.flat ?? 0.35; a.face = face;
    a.a0 = (ev.arcFrom ?? 200) * DEG; a.a1 = (ev.arcTo ?? -60) * DEG; a.tail = (ev.tail ?? 150) * DEG; a.grow = ev.grow ?? 1.2;
    a.outer.mesh.tint = color;
    a.core.mesh.tint = ev.color2 ? hex(ev.color2) : 0xffffff;
    a.outer.mesh.alpha = ev.alpha ?? 1; a.core.mesh.alpha = ev.alpha ?? 1;
  }

  private updateArc(a: Arc, dt: number) {
    a.t += dt;
    const total = a.dur + a.fade;
    if (a.t >= total) { a.live = false; a.outer.hide(); a.core.hide(); return; }
    const u = Math.min(1, a.t / a.dur);
    const e = 1 - (1 - u) * (1 - u);
    const lead = a.a0 + (a.a1 - a.a0) * e;
    const sign = a.a1 < a.a0 ? 1 : -1;             // đuôi nằm sau đầu quét
    const fadeU = a.t > a.dur ? (a.t - a.dur) / a.fade : 0;
    const r = a.r * (1 + (a.grow - 1) * (a.t / total));
    // Đầu vòng quét mới chạy được bao xa thì đuôi dài bấy nhiêu.
    const tail = Math.min(a.tail, Math.abs(lead - a.a0));
    for (let j = 0; j < ARC_POINTS; j++) {
      const f = j / (ARC_POINTS - 1);
      const th = lead + sign * tail * f;
      const cs = Math.cos(th) * a.face, sn = Math.sin(th);
      const ox = a.cx + cs * r, oy = a.cy + sn * r * a.flat;
      const ix = a.cx + cs * r * a.inner, iy = a.cy + sn * r * a.inner * a.flat;
      const uu = Math.min(1, f + fadeU);
      a.outer.set(j, ox, oy, ix, iy, uu);
      const cx = ox + (ix - ox) * 0.3, cy = oy + (iy - oy) * 0.3;
      a.core.set(j, ox, oy, cx, cy, Math.min(1, uu * 1.3));
    }
    a.outer.commit(ARC_POINTS);
    a.core.commit(ARC_POINTS);
  }

  // Rồng lửa (vfx/Dragon.ts)

  /**
   * Rồng bay từ điểm đặt (thường là người ra chiêu) vòng lên cao, lao qua cụm mục tiêu đúng lúc arrive giây sau sự kiện,
   * phun lửa xuống cụm đó, bay vụt ra xa rồi mờ đi. Một con dùng lại cho mọi lần gọi (tạo lười lần đầu).
   */
  private summonDragon(ev: FxEvent, x: number, y: number, ctx: CastCtx, color: number) {
    if (!this.dragon) {
      // Rồng v2 liền khối: 34 khớp x 12 px (dài khoảng 400 px, dày theo tỉ lệ ảnh khoảng 65 px).
      this.dragon = this.v2 && ev.dive
        ? new Dragon({ width: ev.width ?? 44, segments: 34, spacing: 12, wave: 34, waveHz: 2.6, fireRate: 90 }, this.budget)
        : new Dragon({ width: ev.width ?? 60, segments: 30, spacing: 16, wave: 30, fireRate: 90 }, this.budget);
      this.glow.addChild(this.dragon.view);
    }
    const d = this.dragon;
    const face = ctx.caster.facing;
    const c = ctx.targets.length ? centroid(ctx.targets, false) : { x: x + face * 320, y: y - 60, feet: y };
    const lift = ev.height ?? 230;
    const tx = c.x, ty = c.feet - 70;
    // Đường bay 4 điểm: sau lưng người ra chiêu, đỉnh vòng cung giữa đường, ngay trên cụm mục tiêu, vụt ra xa.
    // Điểm thứ ba nằm ở 2/3 đường nên tổng thời gian = arrive * 1,5.
    const away = tx - x >= 0 ? 1 : -1;
    const pts = [
      { x: x - face * 50, y: y - 40 },
      { x: (x + tx) / 2, y: Math.min(y, ty) - lift },
      { x: tx, y: ty },
      { x: tx + away * 260, y: ty - lift * 1.1 }
    ];
    const arrive = ev.arrive ?? 0.42;
    d.tune({ fire: color });
    // Bộ art và dải màu (params.skin, params.ramp, vfx/Dragon.ts SKINS); không ghi là rồng lửa mặc định như cũ.
    const skinRamp = ev.params?.ramp ? String(ev.params.ramp) : null;
    d.setSkin(ev.params?.skin ? String(ev.params.skin) : null, skinRamp);
    // Chỉ đường quét (sweepDragon) phóng to rồng; mọi đường khác giữ cỡ gốc.
    d.view.scale.set(1);
    if (this.v2 && ev.dive && ev.params?.path === 'sweep' && ctx.targets.length) {
      this.sweepDragon(d, ev, x, y, ctx, color, arrive, lift, skinRamp);
      return;
    }
    if (this.v2 && ev.dive) {
      // Rồng v2: gọn, bay lên cuộn trọn một vòng trên cao rồi lao thẳng vào cụm mục tiêu đúng mốc chạm,
      // chui vào và tan. Tuyệt kỹ chỉ có khoảng 0,5 giây lấy đà (thời gian sim, server tính trận nên không đổi), nên lúc
      // cuộn trận chậm lại (slow-mo chỉ phần hiển thị), tới đoạn lao thì trả tốc độ thường cho cú lao dứt khoát.
      const top = Math.min(y, ty) - lift;
      const R = ev.radius ?? 72;
      const cx = x + (tx - x) * 0.42, cy = top + R;
      const loop: Array<{ x: number; y: number }> = [];
      // Vào vòng ở đáy, chạy về phía trước rồi vòng lên qua đỉnh, ngược ra sau, xuống, về lại đáy (8 điểm mỗi vòng).
      for (let i = 0; i <= 8; i++) {
        const th = Math.PI / 2 - (i / 8) * Math.PI * 2;
        loop.push({ x: cx + face * R * Math.cos(th), y: cy + R * Math.sin(th) });
      }
      const dive = [
        { x: x - face * 40, y: y - 30 },
        { x: cx - face * R * 1.1, y: cy + R * 0.9 },
        ...loop,
        { x: cx + (tx - cx) * 0.55, y: cy + (ty - cy) * 0.35 },
        { x: tx, y: ty + 30 }
      ];
      d.tune({ wave: ev.amplitude ?? 16, waveHz: ev.velocity ?? 2.6 });
      d.flyPath(dive, arrive, { ease: 1, plunge: 0.16, wave: 1 });
      // Phần đường tới hết vòng cuộn (mọi đoạn trừ hai đoạn lao cuối) chạy chậm: thời gian sim đó chia hệ số slow-mo
      // ra thời gian thật.
      const slow = ev.factor ?? 0.4;
      this.host.slowMo(slow, (arrive * (dive.length - 3) / (dive.length - 1)) / slow * 1000);
      d.view.visible = true; d.view.alpha = 1;
      const f = this.dragonFx;
      f.t = 0; f.arrive = arrive; f.breath = 0; f.breathed = true; f.fade = 0;
      this.v2.sigil(x, y, { size: 200, dur: 0.9, ramp: this.v2.ramp(skinRamp ?? undefined, color), spin: 1.2 * face });
      return;
    }
    d.flyPath(pts, arrive * 1.5);
    d.view.visible = true; d.view.alpha = 1;
    const f = this.dragonFx;
    f.t = 0; f.arrive = arrive; f.breath = ev.breath ?? 0.45; f.breathed = false; f.fade = 0;
    f.aim.x = tx; f.aim.y = c.feet - 20;
    // Cổng lửa nơi rồng chui ra.
    this.ring(x, y, color, 0.3, 2.2, 0.5, 0.35);
    this.sparks.burst(x - face * 50, y - 40, { count: 16, frame: 'fire', color: 0xffd27a, color2: color, speed: [60, 220], life: [0.3, 0.6], gravity: -300, size: 0.6, size2: 0.2, radius: 30 });
  }

  /**
   * Rồng v2 quét dọc hàng mục tiêu (params.path 'sweep', Diệt Ngư Tinh của Lạc Long Quân): chui ra sau lưng người ra chiêu,
   * bay lên cuộn trọn một vòng như rồng lao (đoạn cuộn chạy chậm 0,4 lần, chỉ hiển thị), rồi bổ xuống mục tiêu đầu hàng đúng
   * mốc chạm và lướt qua lần lượt từng mục tiêu theo thứ tự trên xuống dưới màn hình (ngang tầm ngực), vụt ra khỏi hàng, lao
   * tiếp một đoạn rồi tan. Mục tiêu nằm ngang nhau thì quét theo hướng đánh, qua người cuối thì vút ngược lên trời.
   * params.scale phóng to cả con (view.scale, điểm đường bay chia lại cho khớp toạ độ sân). Mọi điểm kẹp trong 600 px giữa sân
   * (BattleView.layout luôn chừa chừng ấy bề ngang, màn dọc hẹp nhất) để đầu và đuôi không bay ra khỏi mép màn.
   */
  private sweepDragon(d: Dragon, ev: FxEvent, x: number, y: number, ctx: CastCtx, color: number, arrive: number, lift: number, ramp: string | null) {
    const face = ctx.caster.facing;
    const ts = ctx.targets.map(u => ({ x: u.root.x, y: u.root.y - 60 }));
    const minY = Math.min(...ts.map(p => p.y)), maxY = Math.max(...ts.map(p => p.y));
    const vertical = maxY - minY > 40;
    ts.sort((a, b) => vertical ? a.y - b.y : (a.x - b.x) * face);
    const first = ts[0]!, last = ts[ts.length - 1]!;
    const top = Math.min(y, first.y) - lift;
    const R = ev.radius ?? 72;
    const cx = x + (first.x - x) * 0.4, cy = top + R;
    const pts: Array<{ x: number; y: number }> = [
      { x: x - face * 40, y: y - 30 },
      { x: cx - face * R * 1.1, y: cy + R * 0.9 }
    ];
    for (let i = 0; i <= 8; i++) {
      const th = Math.PI / 2 - (i / 8) * Math.PI * 2;
      pts.push({ x: cx + face * R * Math.cos(th), y: cy + R * Math.sin(th) });
    }
    const loopEnd = pts.length - 1;
    // Vào đầu hàng từ phía trên (quét dọc) hoặc từ phía người ra chiêu (quét ngang).
    pts.push(vertical ? { x: first.x - face * 30, y: first.y - 110 } : { x: first.x - face * 110, y: first.y - 20 });
    const iFirst = pts.length;
    pts.push(...ts);
    if (vertical) pts.push({ x: last.x + face * 50, y: last.y + 120 });
    else pts.push({ x: last.x + face * 90, y: last.y - 50 }, { x: last.x + face * 30, y: last.y - 140 });
    const k = Math.max(0.5, Number(ev.params?.scale ?? 1));
    const pad = 55 * k, x0 = LOGICAL_W / 2 - 300 + pad, x1 = LOGICAL_W / 2 + 300 - pad;
    for (const p of pts) { p.x = Math.min(x1, Math.max(x0, p.x)) / k; p.y /= k; }
    d.view.scale.set(k);
    // Thời gian theo chỉ số điểm (spline đều theo đoạn): tới mục tiêu đầu hàng đúng arrive.
    const dur = arrive * (pts.length - 1) / iFirst;
    d.tune({ wave: (ev.amplitude ?? 16) / k, waveHz: ev.velocity ?? 2.6 });
    d.flyPath(pts, dur, { ease: 1, plunge: 0.12, wave: 1 });
    const slow = ev.factor ?? 0.4;
    this.host.slowMo(slow, (arrive * loopEnd / iFirst) / slow * 1000);
    d.view.visible = true; d.view.alpha = 1;
    const f = this.dragonFx;
    f.t = 0; f.arrive = arrive; f.breath = 0; f.breathed = true; f.fade = 0;
    this.v2!.sigil(x, y, { size: 200, dur: 0.9, ramp: this.v2!.ramp(ramp ?? undefined, color), spin: 1.2 * face });
  }

  private updateDragon(dt: number) {
    const d = this.dragon!, f = this.dragonFx;
    f.t += dt;
    if (!f.breathed && f.t >= f.arrive - 0.06) { f.breathed = true; d.breathe(f.breath, f.aim); }
    d.update(dt);
    if (d.done) {
      f.fade += dt;
      d.dissolve = Math.min(1, f.fade / 0.3);
      d.view.alpha = Math.max(0, 1 - f.fade / 0.3);
      if (f.fade >= 0.3) d.view.visible = false;
    }
  }

  // Dải gió

  /**
   * Gió: count dải sáng lượn sóng thổi dọc hướng từ người ra chiêu tới mục tiêu (gió đông của Gia Cát Lượng), hoặc xoáy
   * quanh điểm đặt (swirl) thành lốc. Vị trí tính theo công thức thời gian nên không cần lưu lịch sử.
   */
  private gust(ev: FxEvent, x: number, y: number, ctx: CastCtx | null, color: number) {
    const n = ev.count ?? 6;
    const swirl = !!ev.swirl;
    let dx = ctx?.dirX ?? 1, dy = ctx?.dirY ?? 0;
    if (!swirl && Math.abs(dy) > 0.6) { dx = ctx?.caster.facing ?? 1; dy = 0; }   // gió thổi ngang sân cho dễ đọc
    for (let i = 0; i < n; i++) {
      const k = this.streaks.find(q => !q.live);
      if (!k) return;
      k.live = true; k.t = -i * (ev.interval ?? 0.04); k.dur = (ev.dur ?? 0.7) * (0.85 + Math.random() * 0.3); k.swirl = swirl;
      k.dx = dx; k.dy = dy; k.speed = ev.velocity ?? 900; k.len = ev.length ?? 220; k.width = ev.width ?? 14;
      k.amp = (ev.amplitude ?? 26) * (0.6 + Math.random() * 0.8); k.freq = 1.2 + Math.random() * 1.2; k.phase = Math.random() * Math.PI * 2;
      const spread = ev.spread ?? 260;
      if (swirl) {
        k.sx = x; k.sy = y; k.radius = (ev.radius ?? 90) * (0.7 + Math.random() * 0.6); k.spin = (7 + Math.random() * 4) * (Math.random() < 0.5 ? -1 : 1);
      } else {
        const off = (Math.random() * 2 - 1) * spread;
        k.sx = x - dx * 160 - dy * off; k.sy = y - dy * 160 + dx * off * 0.6;
      }
      k.r.mesh.tint = color;
      k.r.mesh.alpha = ev.alpha ?? 0.8;
    }
  }

  private streakAt(k: Streak, tau: number, i: number) {
    if (k.swirl) {
      const a = k.phase + k.spin * tau;
      const r = k.radius * (1 - 0.45 * Math.min(1, tau / k.dur));
      this.gx[i] = k.sx + Math.cos(a) * r;
      this.gy[i] = k.sy + Math.sin(a) * r * 0.42 - tau * 90;
    } else {
      const d = k.speed * tau, w = Math.sin(k.freq * tau * Math.PI * 2 + k.phase) * k.amp;
      this.gx[i] = k.sx + k.dx * d - k.dy * w;
      this.gy[i] = k.sy + k.dy * d + k.dx * w;
    }
  }

  private updateStreak(k: Streak, dt: number) {
    k.t += dt;
    if (k.t < 0) { k.r.hide(); return; }
    if (k.t >= k.dur) { k.live = false; k.r.hide(); return; }
    const span = k.swirl ? 0.16 : k.len / Math.max(1, k.speed);
    const fade = Math.max(0, (k.t - (k.dur - 0.2)) / 0.2);
    for (let i = 0; i < STREAK_POINTS; i++) this.streakAt(k, Math.max(0, k.t - (span * i) / (STREAK_POINTS - 1)), i);
    for (let i = 0; i < STREAK_POINTS; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(STREAK_POINTS - 1, i + 1);
      let tx = this.gx[i0]! - this.gx[i1]!, ty = this.gy[i0]! - this.gy[i1]!;
      const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const f = i / (STREAK_POINTS - 1);
      const w = k.width * (1 - f * 0.8) * (0.4 + 0.6 * Math.min(1, k.t / 0.1));
      k.r.set(i, this.gx[i]! - ty * w, this.gy[i]! + tx * w, this.gx[i]! + ty * w, this.gy[i]! - tx * w, Math.min(1, f + fade), 0.15, 0.85);
    }
    k.r.commit(STREAK_POINTS);
  }

  // Tia dọc đường cột

  private beam(ev: FxEvent, x: number, y: number, ctx: CastCtx, color: number) {
    const len = ev.length ?? 560, w = ev.width ?? 70;
    const rot = Math.atan2(ctx.dirY, ctx.dirX);
    const start = ev.start ?? 0;
    const sx = x + ctx.dirX * start, sy = y + ctx.dirY * start;
    const a = ev.alpha ?? 0.8;
    // Tia chạy từ chân người ra chiêu ra xa (scale x tăng nhanh), mờ dần; lõi trắng mảnh và ngắn hơn.
    this.groundGlow.play('beam', sx, sy, { tint: color, dur: ev.dur ?? 0.6, anchorX: 0, sx0: (len - start) / 32 * 0.2, sx1: (len - start) / 32, sy0: w / 32 * 1.4, sy1: w / 32 * 0.7, rot, ease: 1, a0: a });
    this.groundGlow.play('beam', sx, sy, { tint: 0xffffff, dur: (ev.dur ?? 0.6) * 0.5, anchorX: 0, sx0: (len - start) / 32 * 0.2, sx1: (len - start) / 32, sy0: w / 32 * 0.35, sy1: w / 32 * 0.12, rot, ease: 1, a0: a * 0.4 });
  }

  // Đạo cụ: cây tre trồi lên, đồ ăn bay

  private takeProp(kind: Prop['kind'], frame: VfxFrame, parent: Container) {
    const p = this.props.find(q => !q.s.visible && q.delay <= 0);
    if (!p) return null;
    p.kind = kind; p.s.texture = vfx(frame); p.t = 0; p.landed = false;
    if (p.s.parent !== parent) parent.addChild(p.s);
    return p;
  }

  /** Cây tre trồi lên lần lượt dọc đường cột, từ người ra chiêu ra xa. */
  private spikes(ev: FxEvent, x: number, y: number, ctx: CastCtx) {
    const len = ev.length ?? 560, gap = ev.spacing ?? 64, start = ev.start ?? 70, step = ev.interval ?? 0.035;
    const height = ev.height ?? 1;
    let i = 0;
    for (let d = start; d <= len; d += gap, i++) {
      // Lệch ngang xen kẽ hai bên đường cột cho tự nhiên.
      const side = (i % 2 === 0 ? 1 : -1) * (6 + Math.random() * 14);
      const px = x + ctx.dirX * d - ctx.dirY * side, py = y + ctx.dirY * d + ctx.dirX * side;
      const p = this.takeProp('spike', 'bamboo', this.unitLayer);
      if (!p) return;
      p.delay = i * step; p.dur = 0.12; p.hold = ev.hold ?? 0.45;
      p.x0 = px; p.y0 = py; p.h = height * (0.75 + Math.random() * 0.45) * 0.5;
      p.sx = 0.5 * (0.85 + Math.random() * 0.3) * (Math.random() < 0.5 ? -1 : 1);
      p.spin = (Math.random() - 0.5) * 0.35 + ctx.dirX * 0.12;
      p.color = ctx.color;
      p.s.anchor.set(0.5, 1); p.s.position.set(px, py); p.s.rotation = p.spin; p.s.zIndex = py;
      p.s.scale.set(p.sx, 0); p.s.visible = false;
    }
  }

  /** Ném đồ vật vồng tới từng đồng minh (không có đồng minh thì tung ra xung quanh). */
  private toss(ev: FxEvent, x: number, y: number, ctx: CastCtx) {
    const frames = ev.frames ?? ['bun', 'drumstick'];
    const dests = ctx.allies.length ? ctx.allies : [];
    const n = dests.length || (ev.count ?? 5);
    for (let i = 0; i < n; i++) {
      const p = this.takeProp('toss', frames[i % frames.length]!, this.tossLayer);
      if (!p) return;
      const d = dests[i];
      const to = d ? d.center() : { x: x + (Math.random() * 2 - 1) * 260, y: y + 60 + Math.random() * 120 };
      p.delay = i * 0.04; p.dur = (ev.dur ?? 0.55) * (0.85 + Math.random() * 0.3); p.hold = 0;
      p.x0 = x; p.y0 = y; p.x1 = to.x; p.y1 = to.y; p.h = ev.height ?? 200;
      p.sx = ev.size ?? 1; p.spin = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 6);
      p.color = ctx.color;
      p.s.anchor.set(0.5); p.s.position.set(x, y); p.s.scale.set(p.sx); p.s.rotation = 0; p.s.visible = false;
    }
  }

  private updateProp(p: Prop, dt: number) {
    if (p.delay > 0) {
      p.delay -= dt;
      if (p.delay > 0) return;
      p.s.visible = true;
      if (p.kind === 'spike') {
        // Bụi, lá, vết nứt ở gốc lúc cây tre phá đất.
        this.dust.burst(p.x0, p.y0 - 4, { count: 4, frame: 'dust', color: DUST, alpha: 0.6, speed: [70, 200], life: [0.35, 0.7], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -40, drag: 3, size: 0.55, size2: 1.6, fadeIn: 0.12, priority: 0 });
        this.dust.burst(p.x0, p.y0 - 30, { count: 3, frame: 'leaf', color: 0xffffff, speed: [160, 380], life: [0.5, 0.9], angle: -Math.PI / 2, spread: 2.2, gravity: 500, drag: 2.2, spin: [4, 9], size: 0.8, size2: 0.8, priority: 0 });
        this.dust.burst(p.x0, p.y0 - 8, { count: 2, frame: 'rock2', color: 0xffffff, speed: [200, 380], life: [0.4, 0.6], angle: -Math.PI / 2, spread: 1.5, gravity: 1800, spin: [6, 12], size: 0.7, size2: 0.7, floor: p.y0 + 4, priority: 0 });
        this.groundGlow.play('crackGlow', p.x0, p.y0, { tint: p.color, dur: 0.5, sx0: 0.25, sx1: 0.32, sy0: 0.25, sy1: 0.32 });
      }
    }
    p.t += dt;
    if (p.kind === 'spike') {
      const rise = p.dur, hold = p.hold, sink = 0.18;
      let k: number;
      if (p.t < rise) { const u = p.t / rise; k = 1.15 * (1 - (1 - u) * (1 - u)); }
      else if (p.t < rise + 0.06) k = 1.15 - 0.15 * ((p.t - rise) / 0.06);
      else if (p.t < rise + 0.06 + hold) k = 1;
      else if (p.t < rise + 0.06 + hold + sink) k = 1 - (p.t - rise - 0.06 - hold) / sink;
      else { p.s.visible = false; return; }
      p.s.scale.set(p.sx, p.h * k);
      return;
    }
    // toss: parabol từ (x0, y0) tới (x1, y1), xoay tròn, chạm đích thì lấp lánh.
    const u = Math.min(1, p.t / p.dur);
    p.s.x = p.x0 + (p.x1 - p.x0) * u;
    p.s.y = p.y0 + (p.y1 - p.y0) * u - Math.sin(u * Math.PI) * p.h;
    p.s.rotation += p.spin * dt;
    const pop = u < 0.15 ? u / 0.15 : 1;
    p.s.scale.set(p.sx * pop);
    if (u >= 1 && !p.landed) {
      p.landed = true;
      p.s.visible = false;
      this.sparks.burst(p.x1, p.y1, { count: 6, frame: 'star', color: 0xffffff, color2: 0x6dff9e, speed: [80, 240], life: [0.3, 0.55], gravity: -160, size: 0.5, size2: 0.1 });
      this.sprites.play('glow', p.x1, p.y1, { tint: 0x6dff9e, dur: 0.25, sx0: 0.6, sx1: 1.8, a0: 0.8 });
    }
  }
}

function centroid(units: UnitView[], feet: boolean) {
  let x = 0, y = 0, f = 0;
  for (const u of units) { const c = u.center(); x += c.x; y += feet ? u.root.y : c.y; f += u.root.y; }
  const n = Math.max(1, units.length);
  return { x: x / n, y: y / n, feet: f / n };
}

export function mix(a: number, b: number, t: number) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}
