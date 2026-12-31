// Một tướng trên sân. Vị trí, hướng mặt lấy từ sim mỗi khung (đã nội suy giữa hai bước sim cho mượt).
// Thanh máu, nộ, tên nằm ở các layer riêng (bars, labels) để batch cùng loại, không xen giữa các con rối làm vỡ batch.
// Biểu tượng trạng thái trên thanh máu (StatusIcons), phần khiên trên thanh máu, ẩn thân làm tướng mờ, và đơn vị
// sinh giữa trận theo snap.spawn: triệu hồi (con rối của tướng gốc tô mờ màu phe), bù nhìn (hình nộm mờ màu rơm),
// quái theo sóng (đi vào từ mép trên), Cổng (hình tĩnh, thanh máu to dưới chân).
// Cổng là ảnh Giấy Mực 3 trạng thái máu (Gate.ts), thanh máu đặt theo gate.json hpBar; thanh máu tướng, quái có
// độ lệch dọc barDy do BattleView dàn ra khi đông (chế độ defense) để không đè nhau.
// Bóng mờ đuổi theo (afterimage) cho fx afterimage của vfx, nằm cùng layer tướng ngay dưới con rối.
// Săn Boss, cờ big: boss to gấp đôi, không tên trên sân, thanh trên đầu chỉ còn nộ và trạng thái (máu ở BossHud),
// màu theo pha (bossLook): pha giữa sẫm lại, pha cuối nổi điên ngả đỏ son trầm, giữ tới hết trận.
// Chiêu Siêu Việt: tướng UR có vòng hồi chiêu nhỏ cạnh mép trái thanh máu (setTc), 8 múi tô dần theo tiến độ,
// đầy thì đổi màu giấy ngà, chấm son giữa vòng và thở nhẹ. Sprite cùng một texture canvas nhỏ (tcArt), gộp batch với thanh máu.
import { BitmapText, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { createPuppet } from './puppet/rigs';
import { Afterimage } from './puppet/Puppet';
import type { AfterimageOpts, Puppet } from './puppet/Puppet';
import type { AnimName } from './puppet/types';
import gsap from 'gsap';
import type { HeroDef, SimUnit, UnitSnap } from '@nxt/sim';
import { FONT_UI, tex } from './host';
import { BOSS_HEIGHT, HERO_HEIGHT, HUNT_BOSS_HEIGHT, hex } from './layout';
import { ICON_SIZE, STAT_ICON_KEYS, StatusIcons } from './StatusIcons';
import type { StatIconKind } from './StatusIcons';
import { GATE, GateArt, gateStageOf } from './Gate';
import { PAL, SIDE } from './palette';
import { HeroGlow } from './vfx/HeroGlow';
import type { HeroGlowOpts } from './vfx/HeroGlow';
import type { GlowLook } from './vfx/glowLook';

/**
 * Thanh máu trên đầu mảnh 4 px, rãnh mực mờ sát mép thay cho viền dày, ta xanh lá, địch đỏ son,
 * vạch nộ vàng mảnh 2 px ngay dưới. Thanh nằm sát đầu (BAR_GAP) để tên và icon trạng thái không đẩy lên cao.
 */
const BAR_W = 64;
const BAR_H = 4;
const RAGE_H = 2;
const BAR_GAP = 9;
const HP_ALLY = PAL.win, HP_ENEMY = PAL.lose, RAGE_TINT = PAL.gold, RAGE_FULL = PAL.cream;
/** Tướng và boss vẽ nhỏ lại 80% để sân thở (ưu tiên 3); Cổng và boss Săn Boss giữ cỡ cũ. */
const UNIT_K = 0.8;
/** Thanh máu Cổng: rãnh mực, viền mực (palette.ts), phần tô vàng đồng xuống cam rồi đỏ son khi máu thấp. */
const GATE_BAR_MIN_H = 14;
const GATE_FILL = [0xe0ac45, 0xd0843a, 0xc4452f] as const;
const INK_OUTLINE = PAL.outline;
const INK_TROUGH = PAL.night;
/** Màu phe để tô đơn vị triệu hồi: ta ngọc, địch son (palette.ts SIDE). */
const SIDE_TINT = SIDE;
/** Bù nhìn tướng chưa có art: hình nộm màu rơm. */
const DECOY_TINT = 0xe0c890;
/**
 * Bù nhìn của tướng có art (Bạch Cốt Tinh Ba Lần Hóa Thân, hinh-con-lai Mùa 2): hóa thân dùng rig của chính tướng chủ (cả trang
 * phục của chủ), tô hồn ma trắng tím nhạt, mờ và nhấp nháy nhẹ quanh DECOY_GHOST_ALPHA.
 */
const DECOY_GHOST = 0xd6ccf2;
const DECOY_GHOST_ALPHA = 0.6;
/** Boss Săn Boss: thanh nộ gọn trên đầu; màu pha giữa (đá mực, sẫm lại) và pha cuối (đỏ son trầm), phần pha vào màu gốc. */
const HUNT_BAR_W = 128;
const HUNT_DARK = PAL.line, HUNT_DARK_K = 0.34;
const HUNT_RAGE = 0x9a2e22, HUNT_RAGE_K = 0.52;
/** Vòng hồi chiêu Siêu Việt: số múi, bán kính ngoài (pixel logic), màu đang hồi, màu đầy, chấm son giữa vòng. */
const TC_SEGS = 8;
const TC_R = 9;
const TC_CHARGE = PAL.gold, TC_READY = PAL.cream, TC_SEAL = PAL.son, TC_DIM = PAL.panel3;

/**
 * Hình mực vẽ bằng code cho phần Siêu Việt, dựng một lần trên một canvas: đĩa vòng, một múi vành (45 độ, chừa khe), chấm tròn,
 * và dải mực quệt bút lông cho băng tên chiêu của BattleView (mép sần, đầu đuôi vuốt nhọn). Trắng để tô bằng tint.
 */
let tcTex: { disc: Texture; seg: Texture; dot: Texture; band: Texture } | null = null;
export function tcArt() {
  if (tcTex) return tcTex;
  const S = 4;   // vẽ gấp 4 cho nét mịn khi co
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.strokeStyle = '#ffffff';
  // Đĩa: ô (0,0) cạnh 80.
  g.beginPath(); g.arc(40, 40, 38, 0, Math.PI * 2); g.fill();
  // Múi: ô (80,0) cạnh 80, tâm ô là tâm vòng, múi hướng sang phải (góc 0), rộng 45 độ trừ khe 7 độ.
  {
    const cx = 120, cy = 40, ro = TC_R * S, ri = TC_R * S * 0.56, h = (45 - 7) / 2 * Math.PI / 180;
    g.beginPath(); g.arc(cx, cy, ro, -h, h); g.arc(cx, cy, ri, h, -h, true); g.closePath(); g.fill();
  }
  // Chấm: ô (160,0) cạnh 40.
  g.beginPath(); g.arc(180, 20, 16, 0, Math.PI * 2); g.fill();
  // Dải mực: ô (0,80) 512x80. Thân là chuỗi vệt bút chồng nhau lệch dọc ngẫu nhiên theo hạt cố định, hai đầu vuốt nhọn,
  // vài sợi lông bút khô tách ra ở đuôi.
  {
    let seed = 7;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const y0 = 120, L = 500, x0 = 6;
    for (let i = 0; i <= 120; i++) {
      const u = i / 120;
      const w = Math.min(1, u * 9) * Math.min(1, (1 - u) * 3.2);
      const half = 30 * w * (0.86 + r() * 0.14);
      g.globalAlpha = 0.9;
      g.fillRect(x0 + u * L, y0 - half + (r() - 0.5) * 3, L / 120 + 1.5, half * 2);
    }
    g.globalAlpha = 0.85;
    for (let k = 0; k < 9; k++) {
      const yy = y0 + (r() - 0.5) * 50, x1 = x0 + L * (0.55 + r() * 0.3);
      g.fillRect(x1, yy, L * (0.92 - (x1 - x0) / L) + r() * 20, 1.5 + r() * 2);
    }
    g.globalAlpha = 1;
  }
  const src = Texture.from(c).source;
  const cut = (x: number, y: number, w: number, h: number) => new Texture({ source: src, frame: new Rectangle(x, y, w, h) });
  tcTex = { disc: cut(0, 0, 80, 80), seg: cut(80, 0, 80, 80), dot: cut(160, 0, 40, 40), band: cut(0, 80, 512, 80) };
  return tcTex;
}

/** Một vạch của vòng tải: một hay vài hộp [x, y, w, h] pixel trong ảnh mảnh head. */
type RingDash = Array<[number, number, number, number]>;
/** Màu vòng tải của một pha: tint mảnh phủ, vòng mỗi giây của nhịp sáng (âm là quay ngược), độ đậm thấp nhất của vạch. */
interface RingLook { tint: number; spin: number; min: number }
/**
 * Vòng tải trên đầu rig (hinh-con-lai Mùa 2): vạch vòng là ảnh rời trong mảnh head nên tô riêng được bằng mảnh
 * phủ cắt từ chính ảnh đó (Puppet.addOverlay), không tô cả đầu. Hộp đo trên atlas rig, xếp theo chiều kim đồng hồ từ
 * vạch đỉnh; vạch dưới phải chia ba hộp để né mép mũ. phases theo chỉ số pha của sự kiện phase (0 là pha mở màn): null là giữ
 * màu xám gốc. Bản Cập Nhật 2: pha 2 lục lam xám, pha 3 đỏ son nhịp nhanh, pha 4 tối và quay ngược (Hoàn Tác).
 */
const HEAD_RING: Record<string, { dashes: RingDash[]; phases: Array<RingLook | null> }> = {
  ban_cap_nhat_2: {
    dashes: [
      [[55, 0, 21, 34]],
      [[80, 12, 31, 31]],
      [[93, 43, 35, 23]],
      [[92, 70, 30, 21], [99, 91, 23, 3], [105, 94, 17, 5]],
      [[9, 70, 31, 30]],
      [[3, 43, 35, 23]],
      [[21, 12, 30, 31]]
    ],
    phases: [null, { tint: 0x5cb6ae, spin: 0.8, min: 0.55 }, { tint: 0xc4483c, spin: 1.7, min: 0.6 }, { tint: 0x3a3646, spin: -0.7, min: 0.85 }]
  }
};

const UP_KIND = STAT_ICON_KEYS.map(k => `up_${k}` as StatIconKind);
const DN_KIND = STAT_ICON_KEYS.map(k => `dn_${k}` as StatIconKind);

export class UnitView {
  readonly root = new Container();     // vị trí trên sân (theo sim), trong unitLayer
  readonly body = new Container();     // lệch thêm khi giật lùi, né
  readonly puppet: Puppet;
  /** Loại đơn vị sinh giữa trận (undefined: tướng của đội hình). */
  readonly kind: UnitSnap['spawn'];
  readonly status = new StatusIcons();
  private shadow: Sprite;
  private bar = new Container();
  private hpFill: Sprite;
  private hpLag: Sprite;
  private shieldFill: Sprite;
  private rageFill: Sprite;
  private label: BitmapText;
  private hpText: BitmapText | null = null;
  private gateArt: GateArt | null = null;
  /** Lệch dọc của thanh máu và tên (BattleView dàn thanh máu khi đông), pixel logic, âm là lên trên. */
  barDy = 0;
  private baseTint: number;
  private origTint: number;
  private baseAlpha = 1;
  private stealthed = false;
  private shieldSeen = false;
  private scale: number;
  private face: 1 | -1 = 1;
  private flashLevel = 0;              // chớp trắng khi trúng đòn, giảm dần theo thời gian sim
  private barW = BAR_W;
  private barX = 0;
  private ghosts: Afterimage | null = null;
  private ghostAt = { x: 0, y: 0, sx: 1, sy: 1, z: 0 };
  /** Vòng hồi chiêu Siêu Việt (dựng lần đầu setTc), tiến độ đang vẽ, nhịp thở khi đầy. */
  private tcRing: { view: Container; segs: Sprite[]; dot: Sprite } | null = null;
  private tcShown = -1;
  private tcPulse = 0;
  /** Vòng tải trên đầu đổi màu theo pha (HEAD_RING, setPhase): mảnh phủ từng vạch, texture cắt riêng, màu đang dùng, nhịp. */
  private ring: { dashes: Sprite[][]; tex: Texture[]; look: RingLook | null; t: number } | null = null;
  private readonly ringArt: boolean;
  /** Bù nhìn là hóa thân bằng rig của tướng chủ (nhấp nháy hồn ma trong update). */
  private readonly ghost: boolean;
  private ghostT = Math.random() * 10;
  /** Hào quang theo mốc nuôi (attachGlow), null là không sáng. */
  glow: HeroGlow | null = null;
  hp: number;
  /** Lượng khiên còn lại (vẽ đè lên thanh máu). */
  shield = 0;
  alive = true;
  /** Đã rời sân (despawn): không hiện lại kể cả khi bỏ qua trận. */
  gone = false;
  readonly height: number;

  /** big: boss của trận Săn Boss (to gấp đôi, máu ở BossHud). artId: khóa art khi tướng mặc skin (skinArtId). */
  constructor(readonly snap: UnitSnap, readonly def: HeroDef, x: number, y: number, barLayer: Container, labelLayer: Container, readonly big = false, artId?: string) {
    this.root.position.set(x, y);
    this.kind = snap.spawn;
    const gate = this.kind === 'gate';
    this.height = gate ? GATE.h : big ? HUNT_BOSS_HEIGHT : (snap.boss ? BOSS_HEIGHT : HERO_HEIGHT) * UNIT_K;

    this.shadow = new Sprite(tex().shadow);
    this.shadow.anchor.set(0.5);
    // Ảnh Cổng có bậc đá làm chân, không cần bóng.
    if (gate) this.shadow.visible = false;
    else this.shadow.scale.set(big ? 2 : (snap.boss ? 1.3 : 0.95) * UNIT_K);
    this.root.addChild(this.shadow, this.body);

    // Bù nhìn (sim mượn id tướng chủ): hóa thân bằng rig của chính tướng, theo trang phục chủ (artId do BattleView truyền); tướng
    // chưa có art thì về hình nộm '__decoy__' như cũ.
    let made = createPuppet(def.id, artId);
    if (this.kind === 'decoy' && !made.hasArt) made = createPuppet('__decoy__');
    const { puppet, hasArt } = made;
    this.puppet = puppet;
    this.ghost = this.kind === 'decoy' && hasArt;
    // Co rig về chiều cao hiển thị; lật ngang theo hướng mặt.
    this.scale = (this.kind === 'summon' ? 0.9 : 1) * (gate ? HERO_HEIGHT : this.height) / puppet.rigHeight;
    this.setFacing(snap.side === 1 ? -1 : 1);
    // Tướng có art giữ nguyên màu; hình nộm tô theo màu tướng.
    let tint = hasArt ? 0xffffff : mixTint(hex(def.tint), 0.8);
    if (this.kind === 'summon') { tint = mixColor(tint, SIDE_TINT[snap.side], 0.5); this.baseAlpha = 0.78; }
    if (this.kind === 'decoy') {
      if (this.ghost) { tint = DECOY_GHOST; this.baseAlpha = DECOY_GHOST_ALPHA; } else { tint = DECOY_TINT; this.baseAlpha = 0.68; }
    }
    this.baseTint = this.origTint = tint;
    puppet.tint = tint;
    puppet.alpha = this.baseAlpha;
    puppet.randomizePhase();   // lệch pha để cả đội không thở cùng nhịp
    // Vòng tải chỉ có trên rig art của chính tướng (không hình nộm, không skin).
    this.ringArt = hasArt && !!HEAD_RING[def.id] && (!artId || artId === def.id) && this.kind !== 'decoy';
    this.body.addChild(puppet);
    if (gate) {
      puppet.visible = false;
      this.gateArt = new GateArt();
      this.body.addChild(this.gateArt.view);
    }

    // Cổng: thanh máu ngay trên mép vòm theo gate.json hpBar. Còn lại: trên đầu như cũ.
    this.barW = gate ? GATE.bar.w : big ? HUNT_BAR_W : BAR_W;
    const barH = gate ? Math.max(GATE_BAR_MIN_H, GATE.bar.h) : BAR_H;
    const top = gate ? GATE.bar.y : -this.height - BAR_GAP;
    const bx = gate ? GATE.bar.x : 0;
    this.barX = bx;
    const bg = new Sprite(Texture.WHITE);
    if (gate) {
      bg.tint = INK_OUTLINE; bg.width = this.barW + 6; bg.height = barH + 6; bg.position.set(bx - this.barW / 2 - 3, top - 3);
    } else {
      // Rãnh mực mờ ôm sát máu và nộ, chừa 1 px, không viền.
      bg.tint = INK_OUTLINE; bg.alpha = 0.55; bg.width = this.barW + 2; bg.height = barH + RAGE_H + 3; bg.position.set(-this.barW / 2 - 1, top - 1);
    }
    this.bar.addChild(bg);
    if (gate) {
      const trough = new Sprite(Texture.WHITE);
      trough.tint = INK_TROUGH; trough.width = this.barW; trough.height = barH; trough.position.set(bx - this.barW / 2, top);
      this.bar.addChild(trough);
    }
    this.hpLag = new Sprite(Texture.WHITE);
    this.hpLag.tint = gate ? 0xf3e8d0 : 0xfaf1d8; this.hpLag.alpha = gate ? 0.55 : 0.85;
    this.hpLag.width = this.barW; this.hpLag.height = barH; this.hpLag.position.set(bx - this.barW / 2, top);
    this.hpFill = new Sprite(Texture.WHITE);
    this.hpFill.tint = snap.side === 0 ? (gate ? GATE_FILL[0] : HP_ALLY) : HP_ENEMY;
    this.hpFill.width = this.barW; this.hpFill.height = barH; this.hpFill.position.set(bx - this.barW / 2, top);
    this.shieldFill = new Sprite(Texture.WHITE);
    this.shieldFill.tint = 0xd6e4e8; this.shieldFill.alpha = 0.92; this.shieldFill.height = barH; this.shieldFill.width = 0;
    this.shieldFill.position.set(bx - this.barW / 2, top); this.shieldFill.visible = false;
    this.rageFill = new Sprite(Texture.WHITE);
    this.rageFill.tint = RAGE_TINT; this.rageFill.height = RAGE_H; this.rageFill.position.set(-this.barW / 2, top + barH + 1);
    // Cổng và bù nhìn không có nộ.
    // Không có tuyệt kỹ (tướng R) thì không tích nộ, không vẽ thanh nộ.
    this.rageFill.visible = !gate && this.kind !== 'decoy' && !!def.ultimate;
    this.bar.addChild(this.hpLag, this.hpFill, this.shieldFill, this.rageFill);
    if (big) {
      // Máu boss đã có thanh lớn ở BossHud: trên đầu chỉ giữ thanh nộ (báo đòn lớn sắp tới) trong rãnh mực, và trạng thái.
      this.hpLag.visible = this.hpFill.visible = false;
      this.shieldFill.renderable = false;
      bg.tint = INK_OUTLINE; bg.alpha = 1; bg.width = this.barW + 6; bg.height = 10; bg.position.set(-this.barW / 2 - 3, top + barH - 1);
      this.rageFill.height = 6; this.rageFill.y = top + barH + 1;
      bg.visible = this.rageFill.visible;
    }
    if (gate) {
      // Vệt sáng mảnh trên mép phần tô, như thanh máu DOM (.bar-fill inset).
      const shine = new Sprite(Texture.WHITE);
      shine.tint = PAL.cream; shine.alpha = 0.3; shine.width = this.barW; shine.height = 2; shine.position.set(bx - this.barW / 2, top + 1);
      this.bar.addChild(shine);
    }
    // Hàng icon trạng thái nhỏ ngay trên thanh máu, số cái theo bề rộng thanh (StatusIcons.setWidth).
    this.status.setWidth(this.barW);
    this.status.view.position.set(bx, top - 3 - ICON_SIZE / 2);
    this.bar.addChild(this.status.view);
    if (gate) {
      this.hpText = new BitmapText({ text: ' ', style: { fontFamily: FONT_UI, fontSize: 14 } });
      this.hpText.anchor.set(0.5, 0.5);
      this.hpText.position.set(bx, top + barH / 2 + 1);
      this.bar.addChild(this.hpText);
    }
    barLayer.addChild(this.bar);

    this.label = new BitmapText({ text: snap.name, style: { fontFamily: FONT_UI, fontSize: snap.boss || gate ? 22 : 18 } });
    this.label.anchor.set(0.5, gate ? 0 : 1);
    this.label.tint = snap.boss ? 0xff8a8a : 0xe8ecf6;
    // Cổng không cần tên trên sân: HUD đã ghi Giữ Cổng, thanh máu nằm ngay trên vòm. Boss Săn Boss có tên ở BossHud.
    this.label.visible = !gate && !big;
    labelLayer.addChild(this.label);
    this.follow();

    this.hp = snap.hp;
    if (snap.hp < snap.maxHp) this.snapHp(snap.hp);
    else if (this.hpText) this.hpText.text = `${Math.round(snap.hp)}`;
    this.setRage(snap.rage);
  }

  get isGate() { return this.kind === 'gate'; }
  /** Đơn vị có ra đòn, có thoại (không phải Cổng, bù nhìn). */
  get acts() { return this.kind !== 'gate' && this.kind !== 'decoy'; }
  /** Tướng của đội hình (không tính đơn vị sinh giữa trận), dùng cho thoại và ăn mừng. */
  get isHero() { return !this.kind; }

  /** Tọa độ giữa thân trong hệ world, nơi đặt hiệu ứng trúng đòn. Cổng: phần trên thân (quái đánh từ phía trên). */
  center() {
    if (this.isGate) return { x: this.root.x + this.body.x, y: this.root.y + this.body.y + GATE.dy - this.height * 0.62 };
    return { x: this.root.x + this.body.x, y: this.root.y + this.body.y - this.height * 0.5 };
  }
  head() {
    if (this.isGate) return { x: this.root.x + this.body.x, y: this.root.y + this.body.y + GATE.dy - this.height - 10 };
    return { x: this.root.x + this.body.x, y: this.root.y + this.body.y - this.height - 10 };
  }
  /** Mép trên thanh máu so với gốc đơn vị (chưa tính barDy). */
  get barTop() { return -this.height - BAR_GAP; }
  /** Bề ngang thanh máu (pixel logic). */
  get barWidth() { return this.barW; }
  /** Ảnh trạng thái Cổng đang hiện (0 nguyên, 1 nứt, 2 sắp vỡ); đơn vị khác luôn 0. */
  get gateStage(): 0 | 1 | 2 { return this.gateArt?.stage ?? 0; }
  private lookDriven = false;
  /** Áp độ giật, co giãn, độ mờ của GateFx lên ảnh Cổng (chỉ Cổng); thanh máu Cổng theo cùng độ mờ. */
  gateLook(l: { x: number; y: number; sx: number; sy: number; alpha: number }) {
    if (!this.gateArt) return;
    this.lookDriven = true;
    this.gateArt.setLook(l);
    if (this.alive) this.bar.alpha = l.alpha;
  }
  /** Chỗ bàn tay cầm vũ khí, nơi đạn bay ra. */
  hand() { return { x: this.root.x + this.body.x + this.face * this.height * 0.3, y: this.root.y + this.body.y - this.height * 0.55 }; }
  /** Mũi vũ khí lúc này (world), chỗ đạn bay ra; cung là đầu mũi tên lúc dây kéo căng (Puppet.launchPoint). */
  weaponTip() {
    if (!this.puppet.hasWeapon) return this.hand();
    const o = this.puppet.launchPoint({ x: 0, y: 0 });
    return this.toWorld(o.x, o.y, o);
  }
  get facing() { return this.face; }

  /** Đổi điểm trong hệ con rối sang hệ sân. Con rối nằm ở gốc body, chỉ co giãn và lật ngang. */
  toWorld(px: number, py: number, out: { x: number; y: number }) {
    out.x = this.root.x + this.body.x + this.puppet.scale.x * px;
    out.y = this.root.y + this.body.y + this.puppet.scale.y * py;
    return out;
  }

  setFacing(f: 1 | -1) {
    this.face = f;
    this.puppet.scale.set(f * this.scale, this.scale);
  }

  /** Chớp trắng (1 là trắng hẳn), giữ khoảng 1 khung rồi tắt dần trong khoảng 0,1 giây thời gian thật. */
  flash(level = 1) { this.flashLevel = Math.max(this.flashLevel, level * 1.15); }

  /**
   * Chớp tắt theo thời gian thật, không theo thời gian sim: hit-stop đóng băng trận nhưng không được giữ bóng trắng,
   * nếu không bloom của tuyệt kỹ thổi bóng trắng thành một mảng cháy sáng.
   */
  tickFlash(realDt: number) {
    if (this.flashLevel <= 0) return;
    this.flashLevel = Math.max(0, this.flashLevel - realDt * 10);
    this.puppet.setFlash(Math.min(1, this.flashLevel) * 0.9);
  }

  /** Đặt vị trí sim (đã nội suy), hướng mặt và animation nền (chạy khi đang di chuyển). */
  place(x: number, y: number, facing: 1 | -1, moving: boolean) {
    this.root.position.set(x, y);
    if (facing !== this.face && this.alive && !this.isGate) this.setFacing(facing);
    if (this.alive) this.puppet.setBase(moving ? 'run' : 'idle');
  }

  update(dt: number) {
    // Đổi alpha, tint của mảnh phủ làm Pixi dựng lại ma trận cục bộ từ position (Puppet đặt thẳng localTransform), nên chạy
    // trước puppet.update để mảnh phủ nhận ma trận xương của khung này.
    if (this.ring?.look) this.spinRing(dt);
    if (this.ghost && this.alive && !this.stealthed) {
      // Hồn ma nhấp nháy nhẹ: hai sóng lệch nhịp để không đều như đèn.
      this.ghostT += dt;
      const f = 0.5 + 0.5 * Math.sin(this.ghostT * 5.2) * Math.sin(this.ghostT * 1.7 + 1);
      this.puppet.alpha = this.baseAlpha * (0.8 + 0.25 * f);
    }
    this.puppet.update(dt);
    this.follow();
    if (this.ghosts) {
      // Bóng sinh ở chỗ con rối đứng lúc đó rồi đứng yên, vẽ ngay dưới tướng (zIndex của root theo y, BattleView đặt trước
      // khi gọi update).
      const g = this.ghostAt;
      g.x = this.root.x + this.body.x; g.y = this.root.y + this.body.y;
      g.sx = this.puppet.scale.x * this.body.scale.x; g.sy = this.puppet.scale.y * this.body.scale.y;
      g.z = this.root.zIndex - 0.5;
      this.ghosts.update(dt, g);
    }
  }

  /**
   * Hào quang theo mốc nuôi: back vào lớp chung dưới mọi con rối, front vào lớp chung trên (BattleView
   * dựng hai lớp để cả sân chỉ thêm hai batch add). Chỉ tướng của đội hình; Cổng, triệu hồi, bù nhìn, quái sóng không có.
   */
  attachGlow(look: GlowLook, under: Container, over: Container, opts: Omit<HeroGlowOpts, 'detached'>) {
    if (this.kind || this.glow) return;
    const g = new HeroGlow(this.puppet, look, { ...opts, detached: true });
    under.addChild(g.back);
    over.addChild(g.front);
    this.glow = g;
  }

  /**
   * Mỗi khung sau update (giây thật): đặt khung hào quang theo con rối (gốc, giật lùi, nảy lúc vào sân), ẩn khi gục, tàng hình,
   * rời sân; dim là hệ số cửa sổ bloom tuyệt kỹ; particles theo chất lượng hiện tại.
   */
  tickGlow(realDt: number, dim: number, particles: boolean) {
    const g = this.glow;
    if (!g) return;
    g.setHidden(!this.alive || this.stealthed || this.gone || !this.root.visible);
    g.setParticles(particles);
    g.dim(dim);
    const bs = this.body.scale;
    g.place(this.root.x + this.body.x, this.root.y + this.body.y, this.puppet.scale.x * bs.x, this.puppet.scale.y * bs.y,
      this.root.alpha * this.body.alpha);
    g.update(realDt);
  }

  /**
   * Bóng mờ đuổi theo động tác: count bóng, cách nhau interval giây (thời gian trận), mỗi bóng đậm alpha rồi mờ hết trong
   * life giây, tô màu color (blend 'add' cho bóng phát sáng). Bóng là bản chép tư thế con rối bằng atlas bóng trắng, pool
   * dựng lần đầu gọi rồi dùng lại; gọi lại giữa chừng thì loạt mới thay loạt cũ chưa sinh hết.
   */
  afterimage(opts: AfterimageOpts) {
    if (this.isGate || !this.root.parent) return;
    this.ghosts ??= new Afterimage(this.puppet, this.root.parent, 8);
    this.ghosts.start(opts);
  }

  /**
   * Trạng thái mỗi khung: choáng, câm lặng đọc thẳng từ sim (sim là nguồn đúng), các loại khác theo sự kiện status.
   * Ẩn thân làm con rối mờ; khiên hết hạn thì bỏ phần khiên trên thanh máu.
   */
  updateStatus(now: number, sim: SimUnit | null, realDt: number) {
    if (sim && this.alive) {
      if (sim.stunUntil > now) this.status.set('stun', sim.stunUntil, now);
      if (sim.silenceUntil > now) this.status.set('silence', sim.silenceUntil, now);
    }
    this.syncStatBuffs(now, sim);
    this.status.update(now, realDt);
    const st = this.alive && this.status.has('stealth', now);
    if (st !== this.stealthed) {
      this.stealthed = st;
      gsap.to(this.puppet, { alpha: this.baseAlpha * (st ? 0.35 : 1), duration: 0.25 });
    }
    if (this.shield > 0 && this.shieldSeen && !this.status.has('shield', now)) this.setShield(0);
  }

  /**
   * Tăng giảm chỉ số đọc thẳng từ sim.buffs: cộng dồn theo chỉ số, dương thì icon tăng, âm thì icon giảm, hạn là buff cùng
   * chiều còn lâu nhất. Giải trừ, hết hạn, chết là icon mất ngay khung sau.
   */
  private syncStatBuffs(now: number, sim: SimUnit | null) {
    const buffs = sim && this.alive ? sim.buffs : null;
    for (let i = 0; i < STAT_ICON_KEYS.length; i++) {
      const k = STAT_ICON_KEYS[i]!;
      let net = 0, upUntil = 0, dnUntil = 0;
      if (buffs) for (const b of buffs) {
        if (b.stat !== k || b.until <= now) continue;
        net += b.value;
        if (b.value > 0) upUntil = Math.max(upUntil, b.until); else if (b.value < 0) dnUntil = Math.max(dnUntil, b.until);
      }
      const up = net > 1e-4, dn = net < -1e-4;
      this.status.sync(UP_KIND[i]!, up ? upUntil : 0, now);
      this.status.sync(DN_KIND[i]!, dn ? dnUntil : 0, now);
    }
  }

  /** Thanh máu, tên đi theo thân. */
  private follow() {
    const x = this.root.x + this.body.x, y = this.root.y + this.body.y;
    if (this.isGate) { this.bar.position.set(x, y); return; }
    this.bar.position.set(x, y + this.barDy);
    this.label.position.set(x, y + this.barDy - this.height - BAR_GAP - 4);
  }

  /** Ẩn tên khi vào hỗn chiến: tướng áp sát nhau thì tên chồng lên nhau, chỉ giữ thanh máu như các game cùng thể loại. */
  hideName(delay: number) {
    if (this.isGate) return;
    gsap.to(this.label, { alpha: 0, duration: 0.4, delay });
  }

  setHp(hp: number) {
    this.hp = hp;
    const w = Math.max(0, (hp / this.snap.maxHp) * this.barW);
    this.hpFill.width = w;
    if (this.hpText) this.hpText.text = `${Math.max(0, Math.round(hp))}`;
    if (this.gateArt) {
      // Ảnh và màu thanh theo phần máu: dưới 0,6 nứt, dưới 0,3 sắp vỡ (gate.json stateThresholds).
      const st = gateStageOf(Math.max(0, hp) / this.snap.maxHp);
      this.gateArt.show(st);
      this.hpFill.tint = GATE_FILL[st];
    }
    this.layoutShield();
    // Phần trắng tụt chậm phía sau cho thấy lượng máu vừa mất.
    gsap.to(this.hpLag, { width: w, duration: 0.45, delay: 0.15, ease: 'power2.out' });
  }

  /** Đặt máu không có vệt trễ (đơn vị sinh ra đã mất máu, bỏ qua trận). */
  private snapHp(hp: number) {
    this.setHp(hp);
    gsap.killTweensOf(this.hpLag);
    this.hpLag.width = this.hpFill.width;
  }

  /** Khiên: phần sáng nối tiếp phần máu, tràn quá đầy thì lùi vào trong thanh (như các game cùng thể loại). */
  setShield(v: number, fromStatus = false) {
    if (fromStatus) this.shieldSeen = true;
    this.shield = Math.max(0, v);
    this.layoutShield();
  }

  private layoutShield() {
    const sw = Math.min(this.barW, (this.shield / this.snap.maxHp) * this.barW);
    this.shieldFill.visible = sw > 0.5;
    if (!this.shieldFill.visible) return;
    const hw = this.hpFill.width;
    this.shieldFill.width = sw;
    this.shieldFill.x = this.barX - this.barW / 2 + Math.min(hw, this.barW - sw);
  }

  setRage(r: number) {
    this.rageFill.width = Math.max(0, Math.min(1, r / 100)) * this.barW;
    this.rageFill.tint = r >= 100 ? RAGE_FULL : RAGE_TINT;
  }

  /**
   * Vòng hồi chiêu Siêu Việt cạnh mép trái thanh máu: p từ 0 tới 1 là tiến độ tới lần tung kế, null thì ẩn (không phải UR,
   * gục). Múi đang tô dở mờ theo phần lẻ; đầy thì cả vòng màu giấy ngà, chấm son giữa vòng và vòng thở nhẹ theo realDt.
   */
  setTc(p: number | null, realDt = 0) {
    if (p === null) { if (this.tcRing) this.tcRing.view.visible = false; this.tcShown = -1; return; }
    if (!this.tcRing) this.tcRing = this.buildTc();
    const r = this.tcRing;
    r.view.visible = true;
    const full = p >= 1;
    if (full) {
      this.tcPulse += realDt;
      r.view.scale.set(1 + 0.12 * Math.max(0, Math.sin(this.tcPulse * 5)));
    } else if (this.tcPulse) { this.tcPulse = 0; r.view.scale.set(1); }
    // Tô lại chỉ khi đổi rõ (1/64 vòng), không ghi tint mỗi khung.
    const q = full ? 1 : Math.floor(p * 64) / 64;
    if (q === this.tcShown) return;
    this.tcShown = q;
    const n = q * TC_SEGS;
    for (let i = 0; i < TC_SEGS; i++) {
      const s = r.segs[i]!;
      const f = Math.max(0, Math.min(1, n - i));
      s.tint = full ? TC_READY : f > 0 ? TC_CHARGE : TC_DIM;
      s.alpha = full ? 1 : f > 0 ? 0.35 + 0.65 * f : 0.7;
    }
    r.dot.visible = full;
  }

  private buildTc() {
    const art = tcArt();
    const view = new Container();
    view.position.set(this.barX - this.barW / 2 - TC_R - 5, this.barTop + 6);
    const disc = new Sprite(art.disc);
    disc.anchor.set(0.5); disc.scale.set(0.25 * (TC_R + 2.5) / TC_R); disc.tint = PAL.outline; disc.alpha = 0.85;
    view.addChild(disc);
    const segs: Sprite[] = [];
    for (let i = 0; i < TC_SEGS; i++) {
      const s = new Sprite(art.seg);
      s.anchor.set(0.5); s.scale.set(0.25);
      // Múi đầu ở đỉnh vòng, tô theo chiều kim đồng hồ.
      s.rotation = -Math.PI / 2 + (i + 0.5) * (Math.PI * 2 / TC_SEGS);
      segs.push(s); view.addChild(s);
    }
    const dot = new Sprite(art.dot);
    dot.anchor.set(0.5); dot.scale.set(0.25); dot.tint = TC_SEAL; dot.visible = false;
    view.addChild(dot);
    this.bar.addChild(view);
    return { view, segs, dot };
  }

  /** flow: 1, 2 là đòn thường cận chiến, đánh xa; 3 là tuyệt kỹ, Siêu Việt (Puppet.play, anims/flow.ts). */
  play(name: AnimName, speed = 1, flow: 0 | 1 | 2 | 3 = 0) {
    if (!this.alive && name !== 'die') return;
    this.puppet.play(name, speed, flow);
  }

  get tint() { return this.baseTint; }

  /**
   * Sự kiện phase của sim (BattleView.onPhase, 0 là pha mở màn): rig có vòng tải trên đầu (HEAD_RING) thì đổi màu vòng theo pha.
   * Tướng khác không làm gì.
   */
  setPhase(phase: number) {
    if (!this.ringArt) return;
    const cfg = HEAD_RING[this.def.id]!;
    const look = cfg.phases[Math.min(phase, cfg.phases.length - 1)] ?? null;
    if (!look && !this.ring) return;
    if (!this.ring) {
      const head = this.puppet.boneTexture('head');
      if (!head) return;
      const tex: Texture[] = [];
      const dashes = cfg.dashes.map(boxes => boxes.map(([x, y, w, h]) => {
        const t = new Texture({ source: head.source, frame: new Rectangle(head.frame.x + x, head.frame.y + y, w, h) });
        tex.push(t);
        return this.puppet.addOverlay('head', t, x, y)!;
      }).filter(Boolean));
      this.ring = { dashes, tex, look: null, t: 0 };
    }
    this.ring.look = look;
    for (const d of this.ring.dashes) for (const s of d) { s.visible = !!look; if (look) s.tint = look.tint; }
    if (look) this.spinRing(0);
    this.puppet.syncOverlays();
  }

  /** Nhịp sáng chạy vòng của vòng tải: vạch đầu nhịp đậm nhất, các vạch sau nhạt dần về look.min. */
  private spinRing(dt: number) {
    const r = this.ring!, look = r.look!, n = r.dashes.length;
    r.t += dt;
    const head = ((r.t * look.spin) % 1 + 1) % 1;
    for (let i = 0; i < n; i++) {
      const behind = (((head * n - i) % n) + n) % n / n;   // 0 là vạch đang sáng, gần 1 là vạch sáng xong lâu nhất
      const a = look.min + (1 - look.min) * (1 - behind) * (1 - behind);
      for (const s of r.dashes[i]!) s.alpha = a;
    }
  }

  /** Boss đổi pha: con rối ngả đỏ dần theo pha (nổi điên). */
  enrage(phase: number) {
    this.baseTint = mixColor(this.origTint, 0xff4a4a, Math.min(0.5, 0.18 * phase));
    if (this.alive) this.puppet.tint = this.baseTint;
  }

  /** Boss Săn Boss đổi pha: 0 màu gốc, 1 pha giữa sẫm lại, 2 pha cuối nổi điên ngả đỏ son trầm (giữ tới hết trận). */
  bossLook(look: 0 | 1 | 2) {
    this.baseTint = look === 2 ? mixColor(this.origTint, HUNT_RAGE, HUNT_RAGE_K) : look === 1 ? mixColor(this.origTint, HUNT_DARK, HUNT_DARK_K) : this.origTint;
    if (this.alive) this.puppet.tint = this.baseTint;
  }

  /**
   * Trúng đòn: chớp trắng (FxStage.hit gọi flash), giật lùi. Đang ra đòn thì không đổi animation (không cắt ngang cú chém);
   * đang diễn chuỗi động tác tuyệt kỹ (AnimDef.chain) cũng vậy, kể cả phần đuôi sau khi chạm.
   */
  hurt(fromX: number, fromY: number, strength = 1, interrupt = true) {
    // Cổng: GateFx đã giật ảnh qua gateLook thì không rung thêm; không có GateFx (trang thử chế độ) thì tự rung nhẹ.
    if (this.isGate) { if (!this.lookDriven) this.shakeGate(strength); return; }
    if (this.alive && interrupt && !this.puppet.chainBusy) this.puppet.play('hit');
    const dx = this.root.x - fromX, dy = this.root.y - fromY;
    const len = Math.hypot(dx, dy) || 1;
    gsap.killTweensOf(this.body);
    gsap.fromTo(this.body, { x: (dx / len) * 14 * strength, y: (dy / len) * 8 * strength }, { x: 0, y: 0, duration: 0.25, ease: 'power2.out' });
  }

  private shakeAt = -1;
  /** Cổng trúng đòn: rung ngang nhẹ vài pixel, không chồng rung khi cả đàn quái cùng đánh. */
  private shakeGate(strength: number) {
    const now = performance.now();
    if (now - this.shakeAt < 120 || !this.alive) return;
    this.shakeAt = now;
    const a = Math.min(6, 2.5 * strength);
    gsap.killTweensOf(this.body);
    this.body.y = 0;
    gsap.fromTo(this.body, { x: a * (Math.random() < 0.5 ? -1 : 1) }, { x: 0, duration: 0.22, ease: 'elastic.out(1.2, 0.3)' });
  }

  dodge() {
    gsap.killTweensOf(this.body);
    gsap.fromTo(this.body, { x: 0 }, { x: 26 * (Math.random() < 0.5 ? -1 : 1), duration: 0.1, yoyo: true, repeat: 1, ease: 'power1.out' });
  }

  /** Vào sân giữa trận: quái sóng đi vào từ mép trên, Cổng nhô lên, đơn vị tạm hiện dần. */
  enter() {
    gsap.killTweensOf([this.body, this.body.scale]);
    if (this.kind === 'wave') {
      gsap.fromTo(this.body, { y: -190, alpha: 0 }, { y: 0, alpha: 1, duration: 0.65, ease: 'power2.out' });
    } else if (this.isGate) {
      gsap.fromTo(this.body, { y: 40, alpha: 0 }, { y: 0, alpha: 1, duration: 0.5, ease: 'back.out(1.6)' });
    } else {
      gsap.fromTo(this.body, { alpha: 0 }, { alpha: 1, duration: 0.45 });
      gsap.fromTo(this.body.scale, { x: 0.55, y: 0.55 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(2)' });
    }
    gsap.fromTo(this.bar, { alpha: 0 }, { alpha: 1, duration: 0.3, delay: 0.25 });
    // Quái thường, triệu hồi, bù nhìn không hiện tên (mười sóng quái hiện tên thì mép trên sân kín chữ); quái đầu đàn thì có.
    if (this.isGate) return;
    if (this.snap.boss) this.hideName(1.2);
    else { gsap.killTweensOf(this.label); this.label.alpha = 0; }
  }

  /** Rời sân không qua cái chết (hết giờ, vỡ, quái đi lọt): mờ dần rồi ẩn hẳn. */
  vanish(reason: 'expire' | 'broken') {
    this.alive = false;
    this.gone = true;
    this.status.clear();
    this.setShield(0);
    gsap.killTweensOf([this.body, this.body.scale, this.root]);
    // Giết tween hiện thanh máu của enter() (trễ 0,25 giây): gục ngay sau khi sinh thì tween đó chạy xong sau và để lại thanh máu lơ lửng.
    gsap.killTweensOf([this.bar, this.label]);
    gsap.to([this.bar, this.label], { alpha: 0, duration: 0.25 });
    if (reason === 'broken') gsap.to(this.body.scale, { x: 1.35, y: 0.35, duration: 0.35, ease: 'power2.in' });
    gsap.to(this.root, { alpha: 0, duration: 0.45, onComplete: () => { this.root.visible = false; } });
  }

  /**
   * Gục. Con rối xám dần về DEAD_GREY trong 0,4 giây và một vệt mực đen loang dưới chân (bung 0,3 lên 1,1
   * trong 0,25 giây rồi tan 0,6 giây) trước khi mờ rời sân như cũ. Tween gsap nên theo tốc độ trận (globalTimeline.timeScale).
   * Đơn vị tạm không mực; instant (bỏ qua trận, snapTo) hoặc giảm chuyển động thì xám ngay, không mực.
   */
  die(instant = false) {
    // Đơn vị tạm gục là rời sân luôn, không nằm lại như tướng.
    if (this.kind === 'summon' || this.kind === 'decoy') { this.vanish('broken'); return; }
    this.alive = false;
    this.status.clear();
    this.setShield(0);
    this.flashLevel = 0; this.puppet.setFlash(0);
    gsap.killTweensOf([this.bar, this.label]);
    gsap.to([this.bar, this.label], { alpha: 0, duration: 0.3 });
    if (this.gateArt) {
      // Cổng vỡ: giữ ảnh sắp vỡ. Có GateFx thì nó mờ ảnh dần qua gateLook; không có thì ngả màu mực bạc, mờ bớt.
      this.gateArt.show(2);
      if (!this.lookDriven) {
        this.gateArt.tint = 0x8a7e72;
        gsap.to(this.root, { alpha: 0.7, duration: 0.6 });
      }
      return;
    }
    this.puppet.play('die');
    const still = instant || motionOff();
    if (still) this.puppet.tint = DEAD_GREY;
    else {
      const from = this.puppet.tint as number, k = { v: 0 };
      gsap.to(k, { v: 1, duration: 0.4, ease: 'power1.out', onUpdate: () => { if (!this.alive) this.puppet.tint = mixColor(from, DEAD_GREY, k.v); } });
      this.inkSplat();
    }
    // Quái sóng gục thì tan hẳn: mười sóng nằm lại thì sân ngập xác.
    gsap.to(this.root, { alpha: this.kind === 'wave' ? 0 : 0.25, duration: 0.6, delay: 0.6 });
    gsap.to(this.shadow, { alpha: 0, duration: 0.6, delay: 0.6 });
  }

  /** Vệt mực loang dưới chân khi gục: một sprite dùng lại cho đơn vị này (mỗi đơn vị gục tối đa vài lần), texture vẽ một lần. */
  private ink: Sprite | null = null;
  private inkSplat() {
    if (!this.ink) {
      this.ink = new Sprite(inkTexture());
      this.ink.anchor.set(0.5);
      this.root.addChildAt(this.ink, 0);
    }
    const s = this.ink, k = (this.big ? 2 : this.snap.boss ? 1.3 : 0.95) * UNIT_K;
    gsap.killTweensOf([s, s.scale]);
    s.visible = true;
    s.alpha = 0.9;
    s.scale.set(0.3 * k);
    gsap.to(s.scale, { x: 1.1 * k, y: 1.1 * k, duration: 0.25, ease: 'power2.out' });
    gsap.to(s, { alpha: 0, duration: 0.6, delay: 0.25, ease: 'power1.in', onComplete: () => { s.visible = false; } });
  }

  revive(hp: number) {
    this.alive = true;
    if (this.ink) { gsap.killTweensOf([this.ink, this.ink.scale]); this.ink.visible = false; }
    this.root.alpha = 1; this.bar.alpha = 1; this.shadow.alpha = 1;
    this.puppet.tint = this.baseTint;
    if (this.gateArt) this.gateArt.tint = 0xffffff;
    this.puppet.play('victory');
    this.setHp(hp);
  }

  /** Đặt thẳng trạng thái cuối (dùng khi bỏ qua trận). */
  snapTo(hp: number) {
    this.ghosts?.clear();
    gsap.killTweensOf(this.body); gsap.killTweensOf(this.hpLag); gsap.killTweensOf(this.body.scale);
    this.body.position.set(0, 0);
    this.body.scale.set(1);
    this.body.alpha = 1;   // bỏ qua giữa lúc mở màn: tween hiện dần đã bị giết, không để tướng tàng hình
    this.status.clear();
    this.setShield(0);
    gsap.killTweensOf(this.puppet);
    this.stealthed = false;
    this.puppet.alpha = this.baseAlpha;
    if (this.gone) { this.root.visible = false; return; }
    this.snapHp(hp);
    if (hp <= 0) {
      if (this.alive) { this.die(true); return; }
      this.bar.alpha = 0; this.label.alpha = 0; this.root.alpha = this.isGate ? 0.7 : this.kind === 'wave' ? 0 : 0.25; this.shadow.alpha = 0;
      if (this.gateArt) { this.gateArt.show(2); if (!this.lookDriven) this.gateArt.tint = 0x8a7e72; }
    } else {
      this.alive = true;
      this.root.alpha = 1; this.bar.alpha = 1; this.shadow.alpha = 1;
      this.puppet.tint = this.baseTint;
      if (this.gateArt) this.gateArt.tint = 0xffffff;
      if (this.puppet.current === 'die') this.puppet.play('idle');
    }
  }

  /** Giết mọi tween đang chạy trên các phần của tướng (gọi trước khi hủy). */
  stop() {
    this.ghosts?.clear();
    gsap.killTweensOf([this.body, this.hpLag, this.bar, this.label, this.root, this.shadow, this.body.scale, this.puppet]);
    if (this.ink) gsap.killTweensOf([this.ink, this.ink.scale]);
  }

  destroy() {
    this.stop();
    this.ghosts?.destroy();
    this.ghosts = null;
    // Hào quang nằm ở lớp chung của sân, không trong root: hủy riêng (mảnh mờ là texture dùng chung, không hủy).
    this.glow?.destroy();
    this.glow = null;
    this.bar.destroy({ children: true });
    this.label.destroy();
    this.root.destroy({ children: true });
    // Texture vạch vòng tải cắt chung nguồn atlas rig: hủy khung, giữ nguồn.
    if (this.ring) { for (const t of this.ring.tex) t.destroy(false); this.ring = null; }
  }
}

/** Màu con rối khi gục: xám mực lạnh thay cho xám trung tính cũ. */
const DEAD_GREY = 0x6b7470;

/** Giảm chuyển động: prefers-reduced-motion hoặc lớp html.motion-off (chất lượng Thấp, tắt chuyển động trong cài đặt). */
function motionOff() {
  if (typeof document !== 'undefined' && document.documentElement.classList.contains('motion-off')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let inkTex: Texture | null = null;
/**
 * Texture vệt mực loang (vẽ một lần, mọi đơn vị dùng chung): một elip dẹt mực đen đậm giữa, vài giọt loang lệch quanh mép và
 * tia bắn ngắn, mép mềm bằng gradient tỏa tròn. Cỡ 160x64 như bóng chân nhưng rộng hơn.
 */
function inkTexture(): Texture {
  if (inkTex) return inkTex;
  const c = document.createElement('canvas');
  c.width = 160; c.height = 64;
  const g = c.getContext('2d')!;
  g.setTransform(1, 0, 0, 0.4, 0, 0);
  const blob = (x: number, y: number, r: number, a: number) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(8,12,11,${a})`); rg.addColorStop(0.6, `rgba(8,12,11,${a * 0.85})`); rg.addColorStop(1, 'rgba(8,12,11,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  };
  blob(80, 80, 58, 0.9);
  // Giọt loang lệch tâm theo vòng, cố định để mọi lần trông giống nhau (không Math.random lúc vẽ).
  const drops: [number, number, number][] = [[-0.3, 50, 22], [0.9, 54, 18], [2.1, 48, 20], [3.0, 56, 16], [4.1, 50, 19], [5.3, 52, 15]];
  for (const [ang, d, r] of drops) blob(80 + Math.cos(ang) * d, 80 + Math.sin(ang) * d, r, 0.75);
  const flecks: [number, number, number][] = [[0.4, 74, 5], [1.6, 70, 4], [2.7, 76, 4.5], [3.7, 72, 3.5], [4.8, 75, 4], [5.8, 70, 3]];
  for (const [ang, d, r] of flecks) blob(80 + Math.cos(ang) * d, 80 + Math.sin(ang) * d, r, 0.7);
  inkTex = Texture.from(c);
  return inkTex;
}

/** Pha màu tướng với trắng để vẫn thấy chi tiết con rối. */
function mixTint(c: number, k: number) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const m = (v: number) => Math.round(v * k + 255 * (1 - k));
  return (m(r) << 16) | (m(g) << 8) | m(b);
}

/** Pha hai màu, k là phần của màu b. */
function mixColor(a: number, b: number, k: number) {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
