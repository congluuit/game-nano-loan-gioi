// Vẽ hào quang tướng theo mốc nuôi: quầng toàn thân sau con rối, vũ khí sáng hai lớp, vệt chạy
// dọc vũ khí, hạt. Bậc tính ở glowLook.ts (glowOf). Dùng chung cho UnitView (trận), PreviewField (sân xem trước Xếp trận) và
// HeroIdle (chi tiết tướng).
// Cách vẽ: mảnh mờ (rigs.ts glowParts: bóng trắng của từng mảnh rối làm mờ một lần lúc cần, cache theo id rig, mọi mảnh một
// texture) dựng thành bản sao con rối (Puppet.createGhostFrom), chép tư thế mỗi khung (copyGhostPose), blend add, tô màu:
//   - back: quầng thân (mọi mảnh trừ vũ khí) phóng BODY_SCALE quanh giữa thân, và quầng vũ khí (chỉ mảnh vũ khí);
//   - front: ánh trên lưỡi (mảnh vũ khí mờ, đậm thấp), vệt sáng chạy dọc vũ khí (weaponPoint 0 tới 1), hạt của pool riêng.
// Thân rối che phần trong nên chỉ lộ viền sáng mềm. Không có vòng dưới chân (vòng là dấu hiệu buff). Màu không trắng, độ đậm
// tối đa 0,5 (luật art không sặc sỡ, bài học bloom).
// Hai cách gắn:
//   - Cạnh con rối (HeroIdle): parent.addChild(glow.back, puppet, glow.front); HeroGlow tự chép vị trí, tỉ lệ, độ mờ của rối.
//   - Lớp chung của sân (opts.detached, trận và sân xem trước): back của mọi tướng trong một lớp ngay dưới lớp con rối, front
//     trong một lớp ngay trên, nên cả sân chỉ thêm hai batch add dù bao nhiêu tướng sáng; chỗ gọi đặt khung con rối mỗi khung
//     bằng place(x, y, sx, sy, alpha) theo hệ của hai lớp đó. Đổi lại quầng nằm dưới mọi con rối và ánh lưỡi trên mọi con rối.
// Hạt: có opts.fx (trận) thì đi qua pool hạt của FxStage, ưu tiên 0 (bớt trước khi gần trần), toạ độ hệ world (lớp chung của
// trận nằm trong world nên khung place cũng là hệ world); không có thì pool riêng tối đa POOL_MAX sprite trong front.
// Gọi glow.update(dt) sau puppet.update mỗi khung (dt giây thật), destroy() khi gỡ con rối (texture mảnh mờ dùng chung, không hủy).
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Puppet, PuppetGhost } from '../puppet/Puppet';
import { glowParts } from '../puppet/rigs';
import type { GlowParts } from '../puppet/rigs';
import type { FxStage } from './FxStage';
import { GLOW_IVORY, GLOW_NONE, GLOW_TO_IVORY } from './glowLook';
import type { GlowLook } from './glowLook';
import { RARITY_RAINBOW } from '../../app/rarity';

export interface HeroGlowOpts {
  /** Có hạt và vệt chạy (chất lượng Thấp: false, chỉ giữ viền). */
  particles: boolean;
  /** Giảm chuyển động: viền đứng yên, không nhịp, không hạt. */
  reduced: boolean;
  /** Trong trận: hạt đi qua pool của FxStage (priority 0). Không có thì HeroGlow tự giữ pool nhỏ tối đa 12 hạt. */
  fx?: FxStage;
  /**
   * back, front nằm ở lớp chung của sân, không cạnh con rối: chỗ gọi đặt khung bằng place() mỗi khung trước update(). Không
   * đặt thì back, front là anh em của con rối trong cùng container cha, HeroGlow tự chép vị trí, tỉ lệ, độ mờ của rối.
   */
  detached?: boolean;
}

/** Số đo đã chốt. Độ đậm là [thấp, cao] của nhịp thở theo bậc 0.3. */
export const GLOW = {
  /** Chu kỳ thở (giây). */
  breath: 2.4,
  weapon: [[0, 0], [0.25, 0.4], [0.25, 0.4], [0.35, 0.5]] as const,
  body: [[0, 0], [0.2, 0.3], [0.3, 0.4], [0.35, 0.5]] as const,
  /** Ánh trên lưỡi (front) bằng phần này của quầng vũ khí. */
  front: 0.45,
  /** Quầng thân phóng quanh giữa thân. */
  bodyScale: 1.04,
  /** Giữa thân, phần chiều cao rig tính từ chân. */
  bodyCenter: 0.45,
  /** Vệt sáng chạy dọc vũ khí: chu kỳ theo bậc vũ khí (giây, 0 là không), lệch ngẫu nhiên, thời gian chạy từ chỗ nắm tới mũi. */
  streakEvery: [0, 0, 3.5, 2] as const,
  streakJitter: 0.5,
  streakDur: 0.42,
  /** Đốm bốc lên từ vai, đầu theo bậc thân (đốm mỗi giây). */
  motes: [0, 0, 1.4, 5] as const,
  /** Vũ khí bậc 3: mũi vũ khí nhanh hơn ngần này (đơn vị rig mỗi giây) thì nhả hạt theo, tối đa swingRate hạt mỗi giây. */
  swing: 1200,
  swingRate: 24,
  /** Bảy sắc: một vòng (giây). */
  prismCycle: 6,
  /** Lóe khi lên bậc (giây), độ đậm cộng thêm lúc đầu, quầng nở thêm. */
  burst: 0.75,
  burstAlpha: 0.5,
  burstGrow: 0.14,
  /** Hạ, nâng độ đậm theo dim() (1/giây). */
  dimRate: 8,
  /** Pool hạt riêng khi không có FxStage. */
  poolMax: 12,
  /**
   * Trong trận (có FxStage): mọi hào quang chung một xô hạt, tối đa fxRate hạt mỗi giây cả sân, dồn tối đa fxBurst. Không có xô
   * thì 10 tướng Siêu Việt 5 giữ chừng 75 hạt sống thường trực trong pool trần 150 của trận, tốn CPU và giành chỗ hạt của chiêu.
   */
  fxRate: 14,
  fxBurst: 6
};

/** Xô hạt chung của mọi hào quang trong trận (GLOW.fxRate). */
const fxBucket = { n: GLOW.fxBurst as number, at: 0 };
function takeFxToken(): boolean {
  const now = performance.now();
  fxBucket.n = Math.min(GLOW.fxBurst, fxBucket.n + ((now - fxBucket.at) / 1000) * GLOW.fxRate);
  fxBucket.at = now;
  if (fxBucket.n < 1) return false;
  fxBucket.n -= 1;
  return true;
}

/** Bảy sắc trầm của khung UR (rarity.ts RARITY_RAINBOW) trộn về ngà như màu phe. */
const PRISM = RARITY_RAINBOW.map(c => mix(parseInt(c.slice(1), 16), GLOW_IVORY, GLOW_TO_IVORY));

function mix(a: number, b: number, t: number) {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Màu bảy sắc ở pha u (0..1 một vòng), nội suy mềm giữa hai sắc kề. */
export function prismColor(u: number): number {
  const n = PRISM.length, x = (((u % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i;
  const s = f * f * (3 - 2 * f);
  return mix(PRISM[i % n]!, PRISM[(i + 1) % n]!, s);
}

// Texture đốm, vệt (một canvas nhỏ, trắng, tô bằng tint)

let dots: { dot: Texture; streak: Texture } | null = null;
function dotTex() {
  if (dots) return dots;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const g = c.getContext('2d')!;
  // Đốm tròn mềm ở ô (0,0) 32x32.
  const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,255,255,0.6)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 32, 32);
  // Vệt ở ô (32,0) 96x32: elip dẹt mềm, đầu (bên phải) đậm hơn đuôi.
  g.save();
  g.translate(80, 16); g.scale(1, 0.22);
  const sg = g.createRadialGradient(18, 0, 0, 0, 0, 46);
  sg.addColorStop(0, 'rgba(255,255,255,1)'); sg.addColorStop(0.4, 'rgba(255,255,255,0.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sg; g.beginPath(); g.arc(0, 0, 46, 0, Math.PI * 2); g.fill();
  g.restore();
  const src = Texture.from(c).source;
  dots = {
    dot: new Texture({ source: src, frame: new Rectangle(0, 0, 32, 32), defaultAnchor: { x: 0.5, y: 0.5 } }),
    streak: new Texture({ source: src, frame: new Rectangle(32, 0, 96, 32), defaultAnchor: { x: 0.5, y: 0.5 } })
  };
  return dots;
}

/** Hạt của pool riêng (toạ độ hệ front, tức hệ cha của con rối hay lớp chung). */
interface Mote { s: Sprite; on: boolean; t: number; life: number; vx: number; vy: number; g: number; size: number; a: number }

const TAU = Math.PI * 2;
/**
 * Độ đậm làm tròn 1/128: đổi alpha của bản sao làm Pixi tô lại màu mọi mảnh con, nhịp thở đổi chừng 0,004 mỗi khung nên làm tròn
 * thì chỉ tô lại vài khung một lần (setter bỏ qua khi giá trị không đổi), mắt không thấy bậc.
 */
const q128 = (v: number) => Math.round(v * 128) / 128;

export class HeroGlow {
  /** Đặt ngay sau con rối trong cùng container cha (quầng toàn thân, quầng vũ khí). */
  readonly back = new Container();
  /** Đặt ngay trên con rối (ánh trên lưỡi vũ khí, vệt chạy, hạt). */
  readonly front = new Container();
  private look: GlowLook;
  private parts: GlowParts | null = null;
  private built = false;
  private body: PuppetGhost | null = null;
  private weapBack: PuppetGhost | null = null;
  private weapFront: PuppetGhost | null = null;
  private frontWrap = new Container();
  private streak: Sprite | null = null;
  private pool: Mote[] = [];
  /** Khung con rối trong hệ của back, front: vị trí, tỉ lệ (có dấu lật), độ mờ. */
  private fx_ = 0; private fy = 0; private fsx = 1; private fsy = 1; private fa = 1;
  private t = Math.random() * 10;
  private dimNow = 1;
  private dimTo = 1;
  private hidden = false;
  private burstT = -1;
  private streakIn = 0.8 + Math.random() * 1.5;
  private streakT = -1;
  private moteAcc = 0;
  private swingAcc = 0;
  private tipX = NaN; private tipY = NaN;
  private pt = { x: 0, y: 0 };
  private pt2 = { x: 0, y: 0 };
  private bodyTint = -1;
  private frameNo = Math.random() < 0.5 ? 0 : 1;
  private weapTint = -1;

  constructor(readonly puppet: Puppet, look: GlowLook, readonly opts: HeroGlowOpts) {
    this.look = look;
    this.back.label = 'heroGlowBack';
    this.front.label = 'heroGlowFront';
    this.back.blendMode = 'add';
    this.front.blendMode = 'add';
    this.front.addChild(this.frontWrap);
    this.back.visible = this.front.visible = false;
  }

  get current(): GlowLook { return this.look; }

  /** Đổi bậc tại chỗ (lễ vượt mốc). */
  setLook(look: GlowLook): void {
    this.look = look ?? GLOW_NONE;
    this.syncVisible();
  }

  /** Ẩn khi tàng hình, đã gục, rời sân. */
  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    if (hidden) this.clearPool();
    this.syncVisible();
  }

  /** Hệ số độ đậm 0..1 (cửa sổ bloom của tuyệt kỹ hạ về 0,4). Đổi mềm trong khoảng 0,12 giây. */
  dim(k: number): void { this.dimTo = Math.max(0, Math.min(1, k)); }

  /** Bật tắt hạt và vệt chạy giữa chừng (đổi chất lượng giữa trận). */
  setParticles(on: boolean): void {
    if (this.opts.particles === on) return;
    this.opts.particles = on;
    if (!on) this.clearPool();
    this.syncVisible();
  }

  /** Lóe một lần khi vừa lên bậc: quầng thân và vũ khí sáng vọt rồi nở ra tắt dần, vòng hạt tỏa (không khi giảm chuyển động). */
  burst(): void {
    this.ensure();
    if (this.built && !this.parts) return;
    // Mảnh mờ chưa dựng xong (khung này đã dựng rig khác): lóe chạy khi có.
    this.burstT = 0;
    this.syncVisible();
    if (this.opts.particles && !this.opts.reduced && !this.hidden) {
      const H = this.puppet.rigHeight, cy = -H * GLOW.bodyCenter;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + Math.random() * 0.3;
        this.emit(Math.cos(a) * H * 0.18, cy + Math.sin(a) * H * 0.3, Math.cos(a) * H * 0.6, Math.sin(a) * H * 0.5 - H * 0.2, 0.7 + Math.random() * 0.3, 0.05, -H * 0.1);
      }
    }
  }

  /** Trang thử: vệt sáng chạy dọc vũ khí ngay khung sau (bậc vũ khí từ 2). */
  streakNow(): void { if (this.streakT < 0) this.streakIn = 0; }

  /** Khung con rối trong hệ của back, front (chỉ khi opts.detached): gốc con rối, tỉ lệ có dấu lật, độ mờ. Gọi trước update(). */
  place(x: number, y: number, sx: number, sy: number, alpha = 1): void {
    this.fx_ = x; this.fy = y; this.fsx = sx; this.fsy = sy; this.fa = alpha;
  }

  /** Gọi sau puppet.update mỗi khung; dt giây. */
  update(dt: number): void {
    const look = this.look;
    const flashing = this.burstT >= 0;
    if (this.hidden || (!look.weapon && !look.body && !flashing)) {
      if (this.pool.length) this.stepPool(dt);
      return;
    }
    if (!this.built) {
      this.ensure();
      if (!this.built) return;
      this.syncVisible();
    }
    if (!this.parts) return;
    const reduced = this.opts.reduced;
    if (!reduced) this.t += dt;
    if (this.dimNow !== this.dimTo) {
      const d = this.dimTo - this.dimNow, st = GLOW.dimRate * dt;
      this.dimNow = Math.abs(d) <= st ? this.dimTo : this.dimNow + Math.sign(d) * st;
    }
    if (!this.opts.detached) {
      const p = this.puppet;
      this.fx_ = p.x; this.fy = p.y; this.fsx = p.scale.x; this.fsy = p.scale.y; this.fa = p.visible ? p.alpha : 0;
    }
    // Nhịp thở: giảm chuyển động đứng ở giữa.
    const b = reduced ? 0.5 : 0.5 - 0.5 * Math.cos((this.t / GLOW.breath) * TAU);
    let f = 0, grow = 0;
    if (flashing) {
      this.burstT += dt;
      const u = Math.min(1, this.burstT / GLOW.burst);
      f = (1 - u) * (1 - u);
      grow = reduced ? 0 : GLOW.burstGrow * (1 - (1 - u) * (1 - u) * (1 - u));
      if (u >= 1) { this.burstT = -1; this.syncVisible(); }
    }
    const k = this.dimNow * this.fa;
    const H = this.puppet.rigHeight;
    if (this.body?.visible) {
      const [lo, hi] = GLOW.body[look.body];
      const a = q128(Math.min(0.85, lo + (hi - lo) * b + GLOW.burstAlpha * f) * k);
      const s = GLOW.bodyScale + grow, cy = -H * GLOW.bodyCenter;
      this.body.position.set(this.fx_, this.fy + this.fsy * cy * (1 - s));
      this.body.scale.set(this.fsx * s, this.fsy * s);
      this.body.alpha = a;
      const c = look.prism && look.body > 0 ? prismColor(reduced ? 0.1 : this.t / GLOW.prismCycle) : look.color;
      // Gán tint chỉ khi đổi (setter của Pixi phân tích màu mỗi lần gọi).
      if (c !== this.bodyTint) { this.bodyTint = c; this.body.tint = c; }
      // Quầng thân mờ sẵn nên chép tư thế cách một khung (lệch pha từng tướng) là đủ: bớt nửa số mảnh phải dựng lại ma trận mỗi
      // khung, trận 10 tướng sáng nhẹ hơn chừng một phần ba. Vị trí, tỉ lệ khung vẫn theo mỗi khung.
      if ((this.frameNo++ & 1) === 0 || flashing) this.puppet.copyGhostPose(this.body);
    }
    const weapOn = !!this.weapBack?.visible;
    if (weapOn) {
      const [lo, hi] = GLOW.weapon[look.weapon];
      const a = q128(Math.min(0.85, lo + (hi - lo) * b + GLOW.burstAlpha * f) * k);
      const wb = this.weapBack!, wf = this.weapFront!;
      wb.position.set(this.fx_, this.fy); wb.scale.set(this.fsx, this.fsy); wb.alpha = a;
      wf.alpha = a * GLOW.front;
      if (look.color !== this.weapTint) { this.weapTint = look.color; wb.tint = look.color; wf.tint = look.color; }
      this.puppet.copyGhostPose(wb);
      this.puppet.copyGhostPose(wf);
    }
    this.frontWrap.position.set(this.fx_, this.fy);
    this.frontWrap.scale.set(this.fsx, this.fsy);
    const lively = this.opts.particles && !reduced;
    if (lively && weapOn) this.stepWeapon(dt, k);
    else if (this.streak) this.streak.alpha = 0;
    if (lively && look.body >= 2) this.stepMotes(dt, look.body);
    if (this.pool.length) this.stepPool(dt);
  }

  destroy(): void {
    this.back.destroy({ children: true });
    this.front.destroy({ children: true });
    this.pool.length = 0;
    this.body = this.weapBack = this.weapFront = null;
    this.streak = null;
  }

  // Dựng

  /**
   * Dựng các bản sao mảnh mờ lần đầu cần (bậc có sáng hay lóe): tướng không sáng không làm mảnh mờ. Mỗi khung chỉ một rig được
   * dựng mảnh mờ (rigs.ts glowParts), nên trận đông sáng dần từng tướng trong vài khung đầu, không khựng một khung dài.
   */
  private ensure() {
    if (this.built) return;
    const parts = glowParts(this.puppet);
    if (parts === undefined) return;
    this.built = true;
    this.parts = parts;
    if (!parts) return;
    const tex = parts.tex;
    // Quầng thân: mọi mảnh trừ vũ khí và chỏm vai (luôn nằm trong bóng thân, thêm quad mà không đổi viền).
    this.body = this.puppet.createGhostFrom((frame, bone) => (bone === 'weapon' || bone === 'frontCap' ? null : tex(frame)));
    this.back.addChild(this.body);
    if (this.puppet.hasWeapon && !parts.mannequin) {
      const only = (frame: string, bone: string) => (bone === 'weapon' ? tex(frame) : null);
      this.weapBack = this.puppet.createGhostFrom(only);
      this.weapFront = this.puppet.createGhostFrom(only);
      if (!this.weapBack.parts.length) { this.weapBack.destroy(); this.weapFront.destroy(); this.weapBack = this.weapFront = null; }
      else {
        this.back.addChild(this.weapBack);
        this.frontWrap.addChild(this.weapFront);
        this.streak = new Sprite(dotTex().streak);
        this.streak.alpha = 0;
        this.frontWrap.addChild(this.streak);
      }
    }
  }

  private syncVisible() {
    const look = this.look, flash = this.burstT >= 0;
    const any = !!this.parts && (look.weapon > 0 || look.body > 0 || flash);
    this.back.visible = this.front.visible = any && !this.hidden;
    if (this.body) this.body.visible = look.body > 0 || flash;
    const w = look.weapon > 0 || flash;
    if (this.weapBack) this.weapBack.visible = w;
    if (this.weapFront) this.weapFront.visible = w;
    if (this.streak) this.streak.visible = w && look.weapon >= 2 && this.opts.particles && !this.opts.reduced;
  }

  // Vũ khí: vệt chạy, hạt khi vung

  private stepWeapon(dt: number, k: number) {
    const lv = this.look.weapon, H = this.puppet.rigHeight, p = this.puppet, q = this.pt;
    // Vệt sáng chạy dọc vũ khí (bậc 2 trở lên) mỗi streakEvery giây; hết vệt thì rơi 1, 2 đốm từ mũi (bậc 2).
    const every = GLOW.streakEvery[lv];
    if (this.streak && every > 0) {
      if (this.streakT < 0) {
        this.streakIn -= dt;
        if (this.streakIn <= 0) this.streakT = 0;
        this.streak.alpha = 0;
      }
      if (this.streakT >= 0) {
        this.streakT += dt;
        const u = Math.min(1, this.streakT / GLOW.streakDur);
        const e = u * u * (3 - 2 * u);
        p.weaponPoint(0, q);
        p.weaponPoint(1, this.pt2);
        const dx = this.pt2.x - q.x, dy = this.pt2.y - q.y, len = Math.hypot(dx, dy);
        const s = this.streak;
        // Vệt dài chừng 35% vũ khí (phần sáng của texture chừng 60% bề ngang), đầu sáng hướng về mũi; rộng hơn lưỡi để lộ ra nền
        // hai bên (lưỡi sáng sẵn, add lên lưỡi gần như không thấy).
        s.position.set(q.x + dx * e, q.y + dy * e);
        s.rotation = Math.atan2(dy, dx);
        s.scale.set(Math.max(0.3, (len * 0.35) / (96 * 0.6)), (H * 0.13) / 32);
        s.alpha = Math.sin(Math.PI * u) * 0.9 * k;
        if (s.tint !== this.look.color) s.tint = this.look.color;
        if (u >= 1) {
          this.streakT = -1;
          this.streakIn = every * (1 - GLOW.streakJitter / 2 + Math.random() * GLOW.streakJitter);
          s.alpha = 0;
          if (lv === 2) {
            p.weaponPoint(1, q);
            const n = 1 + (Math.random() < 0.5 ? 1 : 0);
            for (let i = 0; i < n; i++) this.emit(q.x, q.y, (Math.random() - 0.5) * H * 0.15, -H * 0.05, 0.7 + Math.random() * 0.3, 0.035, H * 0.6);
          }
        }
      }
    }
    // Bậc 3: hạt bay theo mũi vũ khí khi vung nhanh.
    p.weaponPoint(1, q);
    if (lv >= 3 && !Number.isNaN(this.tipX) && dt > 0) {
      const v = Math.hypot(q.x - this.tipX, q.y - this.tipY) / dt;
      if (v > GLOW.swing) {
        this.swingAcc += GLOW.swingRate * dt;
        while (this.swingAcc >= 1) {
          this.swingAcc -= 1;
          const w = Math.random();
          this.emit(this.tipX + (q.x - this.tipX) * w, this.tipY + (q.y - this.tipY) * w, (Math.random() - 0.5) * H * 0.2, -H * 0.08, 0.45 + Math.random() * 0.25, 0.04, H * 0.2);
        }
      } else this.swingAcc = 0;
    }
    this.tipX = q.x; this.tipY = q.y;
  }

  // Thân: đốm bốc lên từ vai, đầu

  private stepMotes(dt: number, lv: number) {
    this.moteAcc += GLOW.motes[lv]! * dt;
    const H = this.puppet.rigHeight;
    while (this.moteAcc >= 1) {
      this.moteAcc -= 1;
      const x = (Math.random() - 0.5) * H * 0.38, y = -H * (0.5 + Math.random() * 0.42);
      this.emit(x, y, (Math.random() - 0.5) * H * 0.06, -H * (0.16 + Math.random() * 0.1), 1.2 + Math.random() * 0.6, 0.03 + Math.random() * 0.012, -H * 0.02);
    }
  }

  // Hạt

  /**
   * Một hạt ở điểm (px, py) hệ con rối, vận tốc (vx, vy) và trọng lực g theo đơn vị rig mỗi giây, đời life giây, cỡ size phần
   * chiều cao rig. Có FxStage thì qua pool hạt của trận (priority 0), không thì pool riêng.
   */
  private emit(px: number, py: number, vx: number, vy: number, life: number, size: number, g: number) {
    const x = this.fx_ + this.fsx * px, y = this.fy + this.fsy * py;
    const kx = Math.abs(this.fsx), ky = Math.abs(this.fsy), H = this.puppet.rigHeight;
    const color = this.look.prism && this.look.body > 0 ? prismColor(this.t / GLOW.prismCycle) : this.look.color;
    const fx = this.opts.fx;
    if (fx) {
      if (!takeFxToken()) return;
      const sp = Math.hypot(vx * kx, vy * ky);
      // Frame 'glow' của atlas VFX cao 64 px.
      fx.sparks.burst(x, y, {
        count: 1, frame: 'glow', color, alpha: 0.85, speed: [sp * 0.85, sp * 1.15], angle: Math.atan2(vy * ky, vx * kx), spread: 0.4,
        life: [life * 0.9, life * 1.1], gravity: g * ky, drag: 0.6, size: (size * H * ky) / 64 * 2.2, size2: 0.35, fadeIn: 0.15, priority: 0
      });
      return;
    }
    let m = this.pool.find(o => !o.on);
    if (!m) {
      if (this.pool.length >= GLOW.poolMax) return;
      const s = new Sprite(dotTex().dot);
      s.visible = false;
      this.front.addChild(s);
      m = { s, on: false, t: 0, life: 1, vx: 0, vy: 0, g: 0, size: 1, a: 0.85 };
      this.pool.push(m);
    }
    m.on = true; m.t = 0; m.life = life;
    m.vx = vx * kx; m.vy = vy * ky; m.g = g * ky;
    m.size = (size * H * ky) / 32 * 2.2;
    m.s.position.set(x, y);
    m.s.tint = color;
    m.s.alpha = 0;
    m.s.scale.set(m.size);
    m.s.visible = true;
  }

  private stepPool(dt: number) {
    const k = this.dimNow * this.fa;
    for (const m of this.pool) {
      if (!m.on) continue;
      m.t += dt;
      const u = m.t / m.life;
      if (u >= 1) { m.on = false; m.s.visible = false; continue; }
      m.vy += m.g * dt;
      m.s.x += m.vx * dt; m.s.y += m.vy * dt;
      m.s.alpha = m.a * k * Math.min(1, u / 0.15) * (1 - u);
      m.s.scale.set(m.size * (1 - 0.6 * u));
    }
  }

  private clearPool() {
    for (const m of this.pool) { m.on = false; m.s.visible = false; }
  }
}
