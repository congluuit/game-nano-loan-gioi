// Hiệu ứng Giữ Cổng: sóng quái xuất hiện qua cổng dịch chuyển ở mép trên, Cổng trúng đòn, Cổng đổi trạng thái
// (rơi mảnh từ public/ui/gate/debris.webp), Cổng vỡ, Chốt Rút đổi chỗ hai tướng.
// Hợp đồng: BattleView tạo một GateFx khi vẽ chế độ defense, thêm `under`, `over` vào world, gọi
// các hàm dưới đây đúng lúc và update(dt) mỗi khung theo thời gian sim. Tùy chọn: áp `gateLook` lên sprite Cổng mỗi khung
// (giật khi trúng đòn, rung khi đổi trạng thái, mờ đi lúc vỡ).
// Màu theo tông Giấy Mực: ngà, đỏ son trầm, nâu mực, chàm; quầng nhỏ, không neon.
// Hiệu năng: mọi hạt đi qua pool của FxStage với priority 0 (nhường đòn đánh khi chạm trần 150); lớp
// riêng là pool sprite cố định (12 cổng, 64 mảnh, 2 vệt đổi chỗ), không cấp phát trong trận. Cổng dịch chuyển dùng chung một
// texture canvas, mảnh vỡ chung debris.webp, nên cả lớp thêm khoảng 2 draw call (3 khi đang có vệt đổi chỗ).
import { Container, Graphics, Sprite } from 'pixi.js';
import type { FxHost, FxStage } from './FxStage';
import { vfx } from './atlas';
import { CHUNKS, PAPER, debrisTex, gateArt, loadGateDebris } from './gateArt';
import type { DebrisName } from './gateArt';

export interface Pt { x: number; y: number }

export interface GateFxHost {
  /** Cổng trên sân (toạ độ world): tâm đáy ảnh Cổng và cỡ hiển thị (public/ui/gate/gate.json `display`). */
  gate: { x: number; y: number; w: number; h: number };
  /** Rung camera, dừng hình: không ghi thì dùng host của FxStage (BattleView đã nối sẵn). */
  shake?(t: number): void;
  hitStop?(ms: number): void;
}

/** Bảng màu Giấy Mực cho hiệu ứng Cổng. */
export const GATE_COLOR = {
  ivory: 0xeadfc4,
  paper: 0xd9c8a2,
  tan: 0x9a8264,
  ink: 0x0e1413,   // mực Sơn Thủy (palette.ts PAL.ink)
  inkBrown: 0x4a3428,
  vermilion: 0xa8402f,
  indigo: 0x46557e,
  indigoDeep: 0x2b3350
} as const;

/** Độ lệch, co giãn, độ mờ BattleView nên áp lên sprite Cổng (cộng vào vị trí gốc, nhân vào scale gốc). */
export interface GateLook { x: number; y: number; sx: number; sy: number; alpha: number }

interface Portal {
  c: Container; disc: Sprite; outer: Sprite; inner: Sprite;
  live: boolean; t: number; delay: number; dur: number; size: number; boss: boolean; pages: number; acc: number;
}

interface Flyer {
  s: Sprite; live: boolean; paper: boolean; t: number; delay: number; life: number;
  vx: number; vy: number; g: number; spin: number; floor: number; landed: boolean;
  sc: number; phase: number; sway: number; flip: number; fall: number;
}

interface Swap {
  g: Graphics; live: boolean; t: number;
  a: { from: Pt; to: Pt }; b: { from: Pt; to: Pt };
}

const PORTALS = 12;
const FLYERS = 64;
const FLAT = 0.42;
/** Cổng dịch chuyển nằm trên mặt đất, vòng mực cao chừng này (px) khi size 1. */
const PORTAL_R = 62;
/** Trúng đòn: hiệu ứng đủ tối đa 1 lần mỗi HIT_GAP giây; giữa hai lần chỉ cộng dồn để lần sau mạnh hơn chút. */
const HIT_GAP = 0.09;
const SWAP_DUR = 0.75;
const BODY = 52;

export class GateFx {
  /** Lớp dưới đơn vị: vòng cổng dịch chuyển trên mặt đất. */
  readonly under = new Container();
  /** Lớp trên đơn vị: mảnh vỡ, chớp trúng đòn, vệt đổi chỗ. */
  readonly over = new Container();
  /** BattleView áp lên sprite Cổng mỗi khung (tùy chọn). */
  readonly gateLook: GateLook = { x: 0, y: 0, sx: 1, sy: 1, alpha: 1 };

  private portals: Portal[] = [];
  private flyers: Flyer[] = [];
  private swaps: Swap[] = [];
  private flyLayer = new Container();
  private clock = 0;
  private lastHit = -1;
  private stacked = 0;
  private hitCount = 0;
  private jolt = { t: 1, dur: 0.2, amp: 0, dir: 1, squash: 0 };
  private broken = -1;

  constructor(readonly fx: FxStage, readonly host: GateFxHost, readonly reduced: boolean) {
    void loadGateDebris();
    for (let i = 0; i < PORTALS; i++) {
      const c = new Container();
      c.visible = false;
      const mk = (frame: 'inkPool' | 'swirl') => { const s = new Sprite(gateArt(frame)); s.anchor.set(0.5); c.addChild(s); return s; };
      const disc = mk('inkPool'), outer = mk('swirl'), inner = mk('swirl');
      disc.tint = GATE_COLOR.ink;
      outer.tint = GATE_COLOR.ivory;
      inner.tint = GATE_COLOR.indigo;
      this.under.addChild(c);
      this.portals.push({ c, disc, outer, inner, live: false, t: 0, delay: 0, dur: 1, size: 1, boss: false, pages: 0, acc: 0 });
    }
    for (let i = 0; i < FLYERS; i++) {
      const s = new Sprite(vfx('shard'));
      s.anchor.set(0.5); s.visible = false;
      this.flyLayer.addChild(s);
      this.flyers.push({ s, live: false, paper: false, t: 0, delay: 0, life: 1, vx: 0, vy: 0, g: 0, spin: 0, floor: 1e9, landed: false, sc: 1, phase: 0, sway: 0, flip: 0, fall: 0 });
    }
    this.over.addChild(this.flyLayer);
    for (let i = 0; i < 2; i++) {
      const g = new Graphics();
      g.visible = false;
      this.over.addChild(g);
      this.swaps.push({ g, live: false, t: 0, a: { from: { x: 0, y: 0 }, to: { x: 0, y: 0 } }, b: { from: { x: 0, y: 0 }, to: { x: 0, y: 0 } } });
    }
  }

  // Sóng xuất hiện

  /** Sóng mới bắt đầu sinh: mở cổng dịch chuyển tại từng điểm sinh (mép trên sân). boss: sóng boss (5, 10). */
  waveSpawn(points: Pt[], boss: boolean): void {
    if (!points.length) return;
    // Sóng boss: cổng gần giữa sân nhất (chỗ boss thường đứng) to hẳn, các cổng khác nhỉnh hơn sóng thường.
    let mid = 0;
    if (boss) for (let i = 1; i < points.length; i++) if (Math.abs(points[i]!.x - 360) < Math.abs(points[mid]!.x - 360)) mid = i;
    points.forEach((p, i) => {
      const big = boss && i === mid;
      this.openPortal(p.x, p.y, big ? 1.7 : boss ? 1.15 : 1, i * 0.05, big ? 1.9 : 1.35, big ? 6 : 2, boss);
    });
    if (boss) {
      const p = points[mid]!;
      const h = this.fxHost();
      if (!this.reduced) h?.shake(0.22);
      this.fx.ring(p.x, p.y, GATE_COLOR.vermilion, 0.4, 3.4, 0.8, FLAT);
      this.fx.groundGlow.play('glow', p.x, p.y, { tint: GATE_COLOR.vermilion, dur: 1.1, sx0: 1.5, sy0: 1.5 * FLAT, sx1: 3.6, sy1: 3.6 * FLAT, a0: 0.32, hold: 0.4 });
      if (!this.reduced) this.fx.dust.burst(p.x, p.y, { count: 8, frame: 'dust', color: GATE_COLOR.tan, alpha: 0.5, speed: [80, 220], life: [0.6, 1.1], flat: 0.3, gravity: -30, drag: 2.5, size: 0.8, size2: 2, fadeIn: 0.15, radius: 40, priority: 0 });
    }
  }

  private openPortal(x: number, y: number, size: number, delay: number, dur: number, pages: number, boss: boolean) {
    const p = this.portals.find(q => !q.live);
    if (!p) return;
    p.live = true; p.t = 0; p.delay = delay; p.dur = this.reduced ? dur * 0.8 : dur; p.size = size; p.boss = boss;
    p.pages = this.reduced ? Math.min(1, pages) : pages; p.acc = 0;
    p.c.position.set(x, y);
    p.c.scale.set(1, FLAT);
    p.c.visible = false;
    p.outer.rotation = Math.random() * Math.PI * 2;
    p.inner.rotation = Math.random() * Math.PI * 2;
    p.inner.tint = boss ? GATE_COLOR.vermilion : GATE_COLOR.indigo;
  }

  private updatePortal(p: Portal, dt: number) {
    if (p.delay > 0) {
      p.delay -= dt;
      if (p.delay > 0) return;
      p.c.visible = true;
      this.portalBurst(p);
    }
    p.t += dt;
    const u = p.t / p.dur;
    if (u >= 1) { p.live = false; p.c.visible = false; return; }
    // Mở 0,22 giây (bật quá cỡ một chút), giữ, khép 0,3 giây cuối.
    const open = Math.min(1, p.t / 0.22);
    const close = Math.min(1, (p.dur - p.t) / 0.3);
    const pop = this.reduced ? open : 1 + 1.15 * Math.pow(open - 1, 3) + 0.15 * Math.pow(open - 1, 2);
    const k = Math.max(0, pop) * (0.4 + 0.6 * close);
    const s = p.size * (PORTAL_R / 100) * k;
    p.disc.scale.set(s);
    p.disc.alpha = 0.82 * close;
    p.outer.scale.set(s * 1.08);
    p.outer.alpha = 0.78 * close;
    p.inner.scale.set(s * 0.72);
    p.inner.alpha = 0.7 * close;
    // Xoáy nhanh lúc mở rồi chậm dần: như trang sách lật ào rồi dừng.
    const spin = this.reduced ? 0.6 : 2 + 7 * Math.max(0, 1 - p.t / 0.8);
    p.outer.rotation += spin * dt;
    p.inner.rotation -= spin * 1.3 * dt;
    // Trang giấy bay ra trong nửa đầu.
    if (p.pages > 0 && p.t < p.dur * 0.55) {
      p.acc += dt * (p.pages / (p.dur * 0.55));
      while (p.acc >= 1 && p.pages > 0) {
        p.acc -= 1; p.pages--;
        const a = Math.random() * Math.PI * 2;
        const r = p.size * PORTAL_R * 0.8;
        this.page(p.c.x + Math.cos(a) * r, p.c.y + Math.sin(a) * r * FLAT - 6, Math.cos(a) * 70, -(200 + Math.random() * 120) * (p.boss ? 1.2 : 1), 1.2 + Math.random() * 0.4, 0.22 + Math.random() * 0.06);
      }
    }
  }

  /** Lúc một cổng bật mở: quầng son nhỏ dưới đất, vòng ngà nở, mẩu giấy vụn. */
  private portalBurst(p: Portal) {
    const x = p.c.x, y = p.c.y, s = p.size;
    this.fx.groundGlow.play('glow', x, y, { tint: GATE_COLOR.vermilion, dur: p.dur * 0.8, sx0: 1.2 * s, sy0: 1.2 * s * FLAT, sx1: 2.2 * s, sy1: 2.2 * s * FLAT, a0: 0.28, hold: 0.5 });
    this.fx.ring(x, y, GATE_COLOR.ivory, 0.3 * s, 1.5 * s, 0.5, FLAT);
    if (!this.reduced) {
      this.fx.dust.burst(x, y - 4, { count: Math.round(4 * s), frame: 'shard', color: GATE_COLOR.ivory, color2: GATE_COLOR.tan, speed: [120, 260], life: [0.45, 0.8], angle: -Math.PI / 2, spread: 2.4, gravity: 520, drag: 1.2, spin: [5, 11], size: 0.32, size2: 0.8, randomRotation: true, radius: 20 * s, priority: 0 });
    }
  }

  // Cổng trúng đòn

  /** Cổng trúng đòn tại điểm chạm; frac là phần máu Cổng còn lại (0..1) sau đòn. */
  gateHit(at: Pt, frac: number): void {
    if (this.broken >= 0) return;
    // 18 quái đánh cùng lúc: tối đa một hiệu ứng mỗi HIT_GAP giây, các đòn giữa chừng dồn vào lần sau (thêm một mẩu giấy).
    if (this.clock - this.lastHit < HIT_GAP) { this.stacked++; return; }
    const extra = Math.min(2, this.stacked);
    this.stacked = 0;
    this.lastHit = this.clock;
    this.hitCount++;
    const low = frac < 0.3;
    // Chớp ngà nhỏ (không trắng chói), lệch về phía đòn tới.
    this.fx.sprites.play('glow', at.x, at.y, { tint: GATE_COLOR.ivory, dur: 0.14, sx0: 0.45, sx1: 0.95, a0: 0.38 });
    if (low) this.fx.sprites.play('glow', at.x, at.y, { tint: GATE_COLOR.vermilion, dur: 0.2, sx0: 0.6, sx1: 1.2, a0: 0.22 });
    const floor = this.host.gate.y - 4;
    if (!this.reduced) {
      this.fx.dust.burst(at.x, at.y, { count: 2 + extra + (low ? 1 : 0), frame: 'shard', color: GATE_COLOR.ivory, color2: GATE_COLOR.paper, speed: [140, 300], life: [0.4, 0.65], angle: -Math.PI / 2, spread: 2.6, gravity: 1100, spin: [6, 12], size: 0.3, size2: 0.7, randomRotation: true, floor, priority: 0 });
      if (low) this.fx.dust.burst(at.x, at.y + 10, { count: 1, frame: 'dust', color: GATE_COLOR.tan, alpha: 0.45, speed: [20, 60], life: [0.5, 0.8], gravity: -30, size: 0.5, size2: 1.4, fadeIn: 0.2, priority: 0 });
      // Cứ vài đòn một trang giấy rời ra (máu càng thấp càng dày).
      if (this.hitCount % (low ? 3 : 5) === 0) this.page(at.x, at.y, (Math.random() - 0.5) * 160, -180 - Math.random() * 80, 1.0, 0.19);
    }
    this.kick(at.x < this.host.gate.x ? 1 : -1, low ? 2.4 : 1.6, 0.16, 0.012);
  }

  // Đổi trạng thái

  /** Cổng đổi ảnh trạng thái (0 nguyên, 1 nứt, 2 sắp vỡ): rơi vài mảnh, rung nhẹ. */
  gateStage(stage: 0 | 1 | 2): void {
    if (stage === 0) { this.broken = -1; return; }
    const { x, y, w, h } = this.host.gate;
    const n = this.reduced ? 2 : stage === 1 ? 4 : 7;
    const kinds: DebrisName[] = stage === 1 ? ['page_torn', 'paper_strip', 'wood_chip', 'page'] : ['book_small', 'wood_chip', 'seal_chip', 'plank', 'page_torn', 'brush_handle', 'paper_strip'];
    for (let i = 0; i < n; i++) {
      const fx = x + (i / Math.max(1, n - 1) - 0.5) * w * 0.8 + (Math.random() - 0.5) * 30;
      const fy = y - h * (0.55 + Math.random() * 0.35);
      const k = kinds[i % kinds.length]!;
      if (PAPER.includes(k)) this.page(fx, fy, (Math.random() - 0.5) * 120, -80 - Math.random() * 100, 1.5, 0.22, k);
      else this.chunk(k, fx, fy, (Math.random() - 0.5) * 140, -120 - Math.random() * 160, 0.26 + Math.random() * 0.06, y - 6 + Math.random() * 18, i * 0.04);
    }
    // Bụi giấy dọc chân Cổng.
    if (!this.reduced) {
      this.fx.dust.burst(x - w * 0.4, y - 14, { count: stage === 1 ? 5 : 8, frame: 'dust', color: GATE_COLOR.paper, alpha: 0.4, speed: [40, 140], life: [0.6, 1.0], line: { dx: w * 0.8, dy: 0 }, flat: 0.3, gravity: -25, drag: 2, size: 0.7, size2: 1.9, fadeIn: 0.2, priority: 0 });
      this.fxHost()?.shake(stage === 1 ? 0.1 : 0.16);
    }
    this.kick(Math.random() < 0.5 ? 1 : -1, stage === 1 ? 3 : 4.5, 0.35, stage === 1 ? 0.02 : 0.035);
  }

  // Cổng vỡ

  /** Cổng hết máu. */
  gateBreak(): void {
    if (this.broken >= 0) return;
    this.broken = this.clock;
    const { x, y, w, h } = this.host.gate;
    const cy = y - h * 0.5;
    const host = this.fxHost();
    if (!this.reduced) { host?.hitStop(90); host?.shake(0.5); }
    // Chớp ngà và quầng son trầm, nhỏ, không phủ màn.
    this.fx.sprites.play('glow', x, cy, { tint: GATE_COLOR.ivory, dur: 0.3, sx0: 2.5, sy0: 1.6, sx1: 5, sy1: 2.6, a0: 0.42 });
    this.fx.sprites.play('glow', x, cy, { tint: GATE_COLOR.vermilion, dur: 0.6, sx0: 2, sy0: 1.2, sx1: 4.5, sy1: 2.2, a0: 0.22 });
    this.fx.groundGlow.play('ringSoft', x, y - 8, { tint: GATE_COLOR.ivory, dur: 0.7, sx0: 0.6, sy0: 0.18, sx1: 4.2, sy1: 1.26, a0: 0.5 });
    this.fx.groundGlow.play('ringSoft', x, y - 8, { tint: GATE_COLOR.vermilion, dur: 0.9, sx0: 0.4, sy0: 0.12, sx1: 3.2, sy1: 0.96, a0: 0.6 });
    // Mảnh sách, gỗ, dấu son văng tung rồi rơi xuống nảy trên đất.
    const nChunk = this.reduced ? 6 : 16;
    for (let i = 0; i < nChunk; i++) {
      const k = CHUNKS[i % CHUNKS.length]!;
      const px = x + (Math.random() - 0.5) * w * 0.7, py = y - h * (0.2 + Math.random() * 0.6);
      const dir = (px - x) / (w * 0.35);
      const sp = this.reduced ? 0.5 : 1;
      this.chunk(k, px, py, (dir * 260 + (Math.random() - 0.5) * 160) * sp, -(320 + Math.random() * 420) * sp, 0.28 + Math.random() * 0.1, y - 10 + Math.random() * 46, Math.random() * 0.06);
    }
    // Trang giấy bay lên cao rồi phấp phới rơi chậm.
    const nPage = this.reduced ? 3 : 12;
    for (let i = 0; i < nPage; i++) {
      const px = x + (Math.random() - 0.5) * w * 0.8, py = y - h * (0.3 + Math.random() * 0.5);
      this.page(px, py, (Math.random() - 0.5) * 300, -(380 + Math.random() * 360) * (this.reduced ? 0.5 : 1), 2.4 + Math.random() * 0.8, 0.22 + Math.random() * 0.08, undefined, i * 0.03);
    }
    // Bụi giấy và bụi gỗ dày.
    if (!this.reduced) {
      this.fx.dust.burst(x, y - h * 0.35, { count: 10, frame: 'dust', color: GATE_COLOR.paper, alpha: 0.5, speed: [90, 280], life: [0.8, 1.4], radius: w * 0.3, gravity: -30, drag: 2.2, size: 0.9, size2: 2.4, fadeIn: 0.15, priority: 0 });
      this.fx.dust.burst(x - w * 0.35, y - 12, { count: 8, frame: 'dust', color: GATE_COLOR.inkBrown, alpha: 0.45, speed: [120, 320], life: [0.7, 1.2], angle: 0, spread: Math.PI * 2, flat: 0.25, line: { dx: w * 0.7, dy: 0 }, gravity: -20, drag: 2.5, size: 0.8, size2: 2.2, fadeIn: 0.15, priority: 0 });
      this.fx.dust.burst(x, cy, { count: 10, frame: 'shard', color: GATE_COLOR.ivory, color2: GATE_COLOR.tan, speed: [200, 520], life: [0.6, 1.0], angle: -Math.PI / 2, spread: 2.8, gravity: 900, spin: [6, 14], size: 0.35, size2: 0.8, randomRotation: true, floor: y + 10, priority: 0 });
    }
    this.kick(1, 6, 0.3, 0.06);
  }

  // Chốt Rút đổi chỗ

  /** Chốt Rút đổi chỗ hai đơn vị: from là vị trí cũ, to là vị trí mới của từng bên. */
  swap(a: { from: Pt; to: Pt }, b: { from: Pt; to: Pt }): void {
    const s = this.swaps.find(q => !q.live) ?? this.swaps[0]!;
    s.live = true; s.t = 0;
    s.a = { from: { ...a.from }, to: { ...a.to } };
    s.b = { from: { ...b.from }, to: { ...b.to } };
    s.g.visible = true;
    // Hai vòng đổi chỗ: xoáy mực nhỏ dưới chân chỗ mới, vòng ngà ở chỗ cũ.
    for (const m of [a, b]) {
      this.openPortal(m.to.x, m.to.y, 0.62, 0.12, 0.85, 0, false);
      this.fx.ring(m.from.x, m.from.y, GATE_COLOR.ivory, 0.9, 0.2, 0.35, FLAT);
      this.fx.ring(m.to.x, m.to.y, GATE_COLOR.indigo, 0.2, 1.4, 0.5, FLAT);
      if (!this.reduced) {
        this.fx.dust.burst(m.from.x, m.from.y - BODY, { count: 4, frame: 'dust', color: GATE_COLOR.indigoDeep, alpha: 0.6, speed: [30, 90], life: [0.4, 0.7], gravity: -40, drag: 2, size: 0.55, size2: 1.5, fadeIn: 0.1, radius: 18, priority: 0 });
        // Giọt mực rơi dọc đường đổi chỗ.
        this.fx.dust.burst(m.from.x, m.from.y - BODY, { count: 5, frame: 'glow', color: GATE_COLOR.indigoDeep, alpha: 0.9, speed: [10, 40], life: [0.35, 0.6], line: { dx: m.to.x - m.from.x, dy: m.to.y - m.from.y }, gravity: 260, size: 0.18, size2: 0.6, priority: 0 });
      }
    }
  }

  private drawSwap(s: Swap) {
    const g = s.g;
    g.clear();
    const u = s.t / SWAP_DUR;
    // Nét vẽ ra trong 0,28 giây, giữ, mờ dần ở 45% cuối.
    const head = this.reduced ? 1 : Math.min(1, s.t / 0.28);
    const fade = u < 0.55 ? 1 : Math.max(0, 1 - (u - 0.55) / 0.45);
    const lines: Array<[{ from: Pt; to: Pt }, number]> = [[s.a, 1], [s.b, -1]];
    for (const [m, side] of lines) {
      const x0 = m.from.x, y0 = m.from.y - BODY, x1 = m.to.x, y1 = m.to.y - BODY;
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
      // Cong ra hai phía ngược nhau: hai vệt cắt chéo như dấu đổi chỗ.
      // Hướng pháp tuyến theo thứ tự hai đầu cố định, để a và b (đi ngược nhau) cong ra hai phía khác nhau.
      const canon = x0 < x1 || (x0 === x1 && y0 < y1) ? 1 : -1;
      const bow = Math.min(90, len * 0.28) * side * canon;
      const cx = (x0 + x1) / 2 - (dy / len) * bow, cy = (y0 + y1) / 2 + (dx / len) * bow;
      const N = 18;
      const n = Math.max(1, Math.round(N * head));
      for (let pass = 0; pass < 2; pass++) {
        let px = x0, py = y0;
        for (let i = 1; i <= n; i++) {
          const t = i / N;
          const qx = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
          const qy = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
          // Nét bút lông: dày ở giữa, nhọn hai đầu.
          const body = Math.sin(Math.PI * Math.min(1, t * 1.05));
          if (pass === 0) g.moveTo(px, py).lineTo(qx, qy).stroke({ color: GATE_COLOR.indigo, width: 4 + 12 * body, alpha: 0.8 * fade, cap: 'round' });
          else g.moveTo(px, py).lineTo(qx, qy).stroke({ color: GATE_COLOR.ivory, width: 1 + 2.5 * body, alpha: 0.8 * fade, cap: 'round' });
          px = qx; py = qy;
        }
      }
    }
  }

  // Mảnh bay

  private take(): Flyer | null {
    return this.flyers.find(f => !f.live) ?? null;
  }

  /** Trang giấy bay lên rồi phấp phới rơi chậm (lật mặt bằng scale.x, đung đưa ngang). */
  private page(x: number, y: number, vx: number, vy: number, life: number, scale: number, name?: DebrisName, delay = 0) {
    const tex = debrisTex(name ?? PAPER[Math.floor(Math.random() * 3)]!);
    if (!tex) {
      this.fx.dust.burst(x, y, { count: 1, frame: 'shard', color: GATE_COLOR.ivory, speed: [Math.abs(vy) * 0.5, Math.abs(vy)], life: [life * 0.6, life], angle: -Math.PI / 2, spread: 1, gravity: 300, drag: 1.5, spin: [3, 6], size: 0.5, size2: 1, randomRotation: true, priority: 0 });
      return;
    }
    const f = this.take();
    if (!f) return;
    f.live = true; f.paper = true; f.t = 0; f.delay = delay; f.life = life;
    f.vx = vx; f.vy = vy; f.g = 620; f.spin = 0; f.floor = 1e9; f.landed = false;
    f.sc = scale; f.phase = Math.random() * Math.PI * 2; f.sway = this.reduced ? 0 : 30 + Math.random() * 30;
    f.flip = this.reduced ? 0 : 5 + Math.random() * 5; f.fall = 70 + Math.random() * 40;
    const s = f.s;
    s.texture = tex; s.tint = 0xffffff;
    s.position.set(x, y); s.rotation = (Math.random() - 0.5) * 1.2; s.scale.set(scale);
    s.alpha = 1; s.visible = delay <= 0;
  }

  /** Mảnh nặng: văng, quay, rơi chạm đất nảy nhẹ, nằm lại một lúc rồi mờ. */
  private chunk(name: DebrisName, x: number, y: number, vx: number, vy: number, scale: number, floor: number, delay = 0) {
    const tex = debrisTex(name);
    if (!tex) {
      this.fx.dust.burst(x, y, { count: 1, frame: Math.random() < 0.5 ? 'rock' : 'rock2', color: 0xffffff, speed: [Math.abs(vy) * 0.6, Math.abs(vy)], life: [0.6, 0.9], angle: -Math.PI / 2, spread: 1.2, gravity: 1500, spin: [5, 10], size: 0.9, size2: 0.9, floor, priority: 0 });
      return;
    }
    const f = this.take();
    if (!f) return;
    f.live = true; f.paper = false; f.t = 0; f.delay = delay; f.life = 1.7 + Math.random() * 0.4;
    f.vx = vx; f.vy = vy; f.g = 1500; f.spin = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 7); f.floor = floor; f.landed = false;
    f.sc = scale; f.phase = 0; f.sway = 0; f.flip = 0; f.fall = 0;
    const s = f.s;
    s.texture = tex; s.tint = 0xffffff;
    s.position.set(x, y); s.rotation = Math.random() * Math.PI * 2; s.scale.set(scale);
    s.alpha = 1; s.visible = delay <= 0;
  }

  private updateFlyer(f: Flyer, dt: number) {
    const s = f.s;
    if (f.delay > 0) { f.delay -= dt; if (f.delay > 0) return; s.visible = true; }
    f.t += dt;
    const u = f.t / f.life;
    if (u >= 1) { f.live = false; s.visible = false; return; }
    if (f.paper) {
      // Lên nhanh, rồi rơi chậm có giới hạn (giấy cản gió), đung đưa và lật.
      f.vy = Math.min(f.vy + f.g * dt, f.fall);
      f.vx *= Math.max(0, 1 - 1.6 * dt);
      s.x += (f.vx + Math.cos(f.t * 3 + f.phase) * f.sway) * dt;
      s.y += f.vy * dt;
      s.rotation += Math.sin(f.t * 2.4 + f.phase) * 1.2 * dt;
      const flip = f.flip ? Math.cos(f.t * f.flip + f.phase) : 1;
      s.scale.set(f.sc * (0.25 + 0.75 * Math.abs(flip)), f.sc);
      s.alpha = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
      return;
    }
    if (!f.landed) {
      f.vy += f.g * dt;
      s.x += f.vx * dt;
      s.y += f.vy * dt;
      s.rotation += f.spin * dt;
      if (s.y >= f.floor && f.vy > 0) {
        s.y = f.floor;
        if (f.vy < 160) { f.landed = true; f.vy = 0; f.vx = 0; }
        else { f.vy *= -0.3; f.vx *= 0.55; f.spin *= 0.4; }
      }
    }
    // Nằm lại trên đất rồi mờ ở 30% cuối.
    s.alpha = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;
  }

  // Giật Cổng

  private kick(dir: number, amp: number, dur: number, squash: number) {
    if (this.reduced) { amp *= 0.3; squash *= 0.3; }
    const j = this.jolt;
    // Đòn mới yếu hơn cú giật đang chạy thì bỏ qua, không cắt ngang cú lớn.
    const live = j.t < j.dur ? j.amp * (1 - j.t / j.dur) : 0;
    if (amp < live) return;
    j.t = 0; j.dur = dur; j.amp = amp; j.dir = dir; j.squash = squash;
  }

  private updateLook(dt: number) {
    const j = this.jolt, L = this.gateLook;
    j.t += dt;
    if (j.t < j.dur) {
      const k = 1 - j.t / j.dur;
      const w = Math.sin(j.t * 70);
      L.x = j.dir * j.amp * k * (j.dur > 0.2 ? w : 1);
      L.y = 0;
      L.sx = 1 + j.squash * k;
      L.sy = 1 - j.squash * k;
    } else { L.x = 0; L.y = 0; L.sx = 1; L.sy = 1; }
    // Vỡ: Cổng sụp xuống và mờ trong 0,35 giây (BattleView có thể đổi sang ảnh gate_2 rồi áp alpha này).
    if (this.broken >= 0) {
      const t = Math.min(1, (this.clock - this.broken) / 0.35);
      L.alpha = 1 - t;
      L.sy *= 1 - 0.25 * t;
    } else L.alpha = 1;
  }

  private fxHost(): Pick<FxHost, 'shake' | 'hitStop'> | null {
    if (this.host.shake && this.host.hitStop) return this.host as Pick<FxHost, 'shake' | 'hitStop'>;
    return (this.fx as unknown as { host?: FxHost }).host ?? null;
  }

  /** Gọi mỗi khung từ BattleView.update. dt tính bằng giây. */
  update(dt: number): void {
    if (dt <= 0) return;
    this.clock += dt;
    for (const p of this.portals) if (p.live) this.updatePortal(p, dt);
    for (const f of this.flyers) if (f.live) this.updateFlyer(f, dt);
    for (const s of this.swaps) {
      if (!s.live) continue;
      s.t += dt;
      if (s.t >= SWAP_DUR) { s.live = false; s.g.clear(); s.g.visible = false; continue; }
      this.drawSwap(s);
    }
    this.updateLook(dt);
  }

  /** Xóa mọi hiệu ứng đang chạy (bỏ qua, xem lại, hủy trận). */
  clear(): void {
    for (const p of this.portals) { p.live = false; p.c.visible = false; }
    for (const f of this.flyers) { f.live = false; f.s.visible = false; }
    for (const s of this.swaps) { s.live = false; s.g.clear(); s.g.visible = false; }
    this.jolt.t = this.jolt.dur;
    this.broken = -1; this.stacked = 0; this.lastHit = -1;
    this.updateLook(0);
    Object.assign(this.gateLook, { x: 0, y: 0, sx: 1, sy: 1, alpha: 1 });
  }

  /** Số đồ đang hiện (trang thử). */
  stats() {
    let portals = 0, flyers = 0, swaps = 0;
    for (const p of this.portals) if (p.live) portals++;
    for (const f of this.flyers) if (f.live) flyers++;
    for (const s of this.swaps) if (s.live) swaps++;
    return { portals, flyers, swaps, hits: this.hitCount };
  }
}
