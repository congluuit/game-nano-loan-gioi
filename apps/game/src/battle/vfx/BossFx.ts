// Hiệu ứng Săn Boss. Hợp đồng: viết thân gọi.
// BattleView (mode 'boss') tạo một BossFx, thêm `under`, `over` vào world (under nằm dưới các đơn vị, over trên), gọi các hàm
// dưới đây đúng lúc và update(dt) mỗi khung theo thời gian sim:
//   - appear(boss): đầu trận, boss hiện ra (bụi mực, vệt bút lông quanh chân).
//   - phase(boss, phase, last): sự kiện sim 'phase' (BattleView vẫn hiện băng pha, rung, chậm như mọi trận có boss). last là pha
//     cuối (nổi điên): quầng giận quanh boss giữ tới hết trận (aura(true)).
//   - slam(boss, targets): tuyệt kỹ của boss chạm (impact ult của boss): sóng chấn trên mặt đất tới các điểm trúng.
//   - hit(at, big): đòn của ta trúng boss; big là chí mạng hoặc tuyệt kỹ (vệt mực bắn, giới hạn tần suất).
//   - kill(boss): boss gục (vỡ mực, giấy bay).
//   - clear(): xóa hết (đánh lại, bỏ qua); destroy(): hủy.
// BossFx giữ tham chiếu tới object BossBody truyền vào gần nhất và đọc lại x, y, r mỗi lần update: BattleView truyền cùng một
// object và cập nhật nó mỗi khung thì quầng giận đi theo boss.
// Màu theo tông Giấy Mực: ngà, đỏ son trầm, nâu mực, chàm; không neon, không vật phát sáng chói.
// Sinh vật, linh thú trong hiệu ứng (nếu có) phải là ảnh, không vẽ bằng code.
// Hiệu năng: hạt đi qua pool của FxStage (priority 0), lớp riêng là pool sprite cố định (96 vết dưới đất,
// 24 vết trên thân, 48 mảnh bay, 6 vệt chấn, 5 sprite quầng), mọi sprite chung một texture canvas (bossArt) và blend thường,
// nên under và over mỗi lớp 1 draw call. Không cấp phát trong trận.
import { Container, Sprite } from 'pixi.js';
import type { FxHost, FxStage } from './FxStage';
import { BOSS_COLOR, bossArt, groundTurn } from './bossArt';
import type { BossArtFrame } from './bossArt';
import { debrisTex, loadGateDebris, PAPER } from './gateArt';

export interface Pt { x: number; y: number }

/** Boss trên sân (toạ độ world): tâm đáy và bán kính thân đã nhân cỡ hiển thị. */
export interface BossBody { x: number; y: number; r: number }

/** Một vết vẽ nở rồi mờ (vết mực, vòng bút, nét quệt). */
interface Stamp {
  s: Sprite; live: boolean; t: number; delay: number; dur: number;
  s0: number; s1: number; flat: number; a0: number; hold: number; grow: number;
  rot: number; swing: number; spin: number; sx: number;
}

interface StampOpts {
  tint?: number; dur?: number; delay?: number;
  /** Cỡ đầu, cỡ cuối (scale), nở trong grow phần đầu vòng đời (nhanh rồi chậm). */
  from?: number; to?: number; grow?: number;
  /** Ép trục y (nằm trên mặt đất); 1 là đứng. */
  flat?: number;
  alpha?: number;
  /** Phần vòng đời giữ nguyên độ mờ trước khi mờ dần. */
  hold?: number;
  rot?: number;
  /** Góc quét thêm lúc đầu, về 0 khi nở xong (nét bút quét vòng). */
  swing?: number;
  spin?: number;
  /** Bề rộng riêng theo trục x (nhân thêm vào scale x), cho nét quệt dài. */
  sx?: number;
}

/** Mảnh bay: giọt mực (đạn đạo, chạm đất để lại vết) hoặc mảnh giấy (phấp phới rơi chậm). */
interface Flyer {
  s: Sprite; live: boolean; paper: boolean; t: number; delay: number; life: number;
  vx: number; vy: number; g: number; floor: number; land: number;
  sc: number; phase: number; sway: number; flip: number; fall: number; spin: number;
}

/** Sóng chấn chạy trên mặt đất từ chân boss tới một điểm trúng, để lại vệt mực nứt. */
interface Runner {
  live: boolean; t: number; dur: number; x0: number; y0: number; x1: number; y1: number; acc: number; n: number;
}

const GROUND = 96;
const OVER = 24;
const FLYERS = 48;
const RUNNERS = 6;
const FLAT = 0.42;
/** Bán kính vẽ của từng mảnh khi scale 1 (px), để đổi bán kính mong muốn ra scale. */
const R_SPLAT = 50;
const R_ENSO = 100;
const R_SMOKE = 56;
/** Trúng đòn: tối đa một hiệu ứng mỗi HIT_GAP giây (đòn lớn BIG_GAP), đòn giữa chừng dồn vào lần sau. */
const HIT_GAP = 0.08;
const BIG_GAP = 0.05;
/** Quầng giận: một làn khói mực mỗi WISP giây. */
const WISP = 0.24;
const SPLATS: readonly BossArtFrame[] = ['splatA', 'splatB', 'splatC'];

const easeOut = (u: number) => 1 - (1 - u) * (1 - u);

export class BossFx {
  /** Dưới đơn vị: vết mực trên đất, vòng bút, quầng giận, vệt sóng chấn. */
  readonly under = new Container();
  /** Trên đơn vị: vết mực bắn khi trúng đòn, giọt mực, mảnh giấy bay. */
  readonly over = new Container();

  private ground: Stamp[] = [];
  private top: Stamp[] = [];
  private flyers: Flyer[] = [];
  private runners: Runner[] = [];
  private auraLayer = new Container();
  private auraRing: Sprite;
  private auraRing2: Sprite;
  private auraSmoke: Sprite[] = [];
  private aur = { on: false, k: 0, t: 0, wisp: 0, spin: 0 };
  private body: BossBody | null = null;
  private clock = 0;
  private lastHit = -1;
  private lastBig = -1;
  private stacked = 0;
  private hitCount = 0;
  private hitCalls = 0;

  constructor(readonly fx: FxStage, readonly reduced = false) {
    void loadGateDebris();
    const mk = (parent: Container) => { const s = new Sprite(bossArt('splatA')); s.anchor.set(0.5); s.visible = false; parent.addChild(s); return s; };
    const stamp = (s: Sprite): Stamp => ({ s, live: false, t: 0, delay: 0, dur: 1, s0: 1, s1: 1, flat: 1, a0: 1, hold: 0, grow: 0.25, rot: 0, swing: 0, spin: 0, sx: 1 });
    // Quầng nằm dưới vết mực: khói son phía sau thân, hai vòng bút dưới chân.
    this.under.addChild(this.auraLayer);
    for (let i = 0; i < 3; i++) {
      const s = mk(this.auraLayer);
      s.texture = bossArt('smoke');
      this.auraSmoke.push(s);
    }
    this.auraRing2 = mk(this.auraLayer);
    this.auraRing = mk(this.auraLayer);
    this.auraRing.texture = bossArt('enso');
    this.auraRing2.texture = bossArt('enso');
    // Sprite quầng luôn bật, ẩn hiện theo cả lớp.
    for (const s of [...this.auraSmoke, this.auraRing, this.auraRing2]) s.visible = true;
    this.auraLayer.visible = false;
    for (let i = 0; i < GROUND; i++) this.ground.push(stamp(mk(this.under)));
    for (let i = 0; i < OVER; i++) this.top.push(stamp(mk(this.over)));
    for (let i = 0; i < FLYERS; i++) {
      this.flyers.push({ s: mk(this.over), live: false, paper: false, t: 0, delay: 0, life: 1, vx: 0, vy: 0, g: 0, floor: 1e9, land: 0, sc: 1, phase: 0, sway: 0, flip: 0, fall: 0, spin: 0 });
    }
    for (let i = 0; i < RUNNERS; i++) this.runners.push({ live: false, t: 0, dur: 0.3, x0: 0, y0: 0, x1: 0, y1: 0, acc: 0, n: 0 });
  }

  // Boss xuất hiện

  appear(boss: BossBody): void {
    this.body = boss;
    const { x, y, r } = boss;
    const red = this.reduced;
    // Vũng mực loang dưới chân, nét bút enso quét vòng quanh (nâu mực), vòng son mảnh hơn quét ngược chiều theo sau.
    this.stampGround('splatA', x, y, { tint: BOSS_COLOR.ink, from: 0.3, to: (r * 1.5) / R_SPLAT, grow: 0.12, dur: 2.2, hold: 0.45, alpha: 0.7, flat: FLAT, rot: Math.random() * 6 });
    this.stampGround('enso', x, y, { tint: BOSS_COLOR.inkBrown, from: (r * 1.7) / R_ENSO, to: (r * 1.45) / R_ENSO, grow: 0.3, dur: 1.9, hold: 0.5, alpha: 0.9, flat: FLAT, rot: -0.4, swing: red ? 0 : -2.4 });
    this.stampGround('enso', x, y, { tint: BOSS_COLOR.vermilion, delay: 0.14, from: (r * 2.1) / R_ENSO, to: (r * 1.85) / R_ENSO, grow: 0.3, dur: 1.6, hold: 0.4, alpha: 0.55, flat: FLAT, rot: 2.6, swing: red ? 0 : 2.2 });
    this.ivoryRing(x, y, r * 0.6, r * 2.4, 0.55, 0.45);
    // Giọt mực văng thấp quanh chân rồi đọng lại thành vết nhỏ.
    this.spray(x, y - r * 0.3, y, red ? 3 : 8, 160, 320, -0.35, 0.95, r * 0.8);
    if (!red) {
      this.fx.dust.burst(x, y - 4, { count: 10, frame: 'dust', color: BOSS_COLOR.inkBrown, alpha: 0.55, speed: [90, 240], life: [0.7, 1.2], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -25, drag: 2.4, size: 0.9, size2: 2.3, fadeIn: 0.15, radius: r * 0.6, priority: 0 });
      this.fx.dust.burst(x, y - 6, { count: 4, frame: 'dust', color: BOSS_COLOR.paper, alpha: 0.35, speed: [40, 120], life: [0.8, 1.3], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -30, drag: 2, size: 0.8, size2: 2, fadeIn: 0.2, radius: r * 0.8, priority: 0 });
      this.host()?.shake(0.2);
    }
  }

  // Chuyển pha

  phase(boss: BossBody, _phase: number, last: boolean): void {
    this.body = boss;
    const { x, y, r } = boss;
    const red = this.reduced;
    const cy = y - r * 1.1;
    // Vẩy mực: giọt mực tung từ thân ra bốn phía, rơi xuống đất thành vết; pha cuối dày hơn và có giọt son.
    this.spray(x, cy, y, red ? 4 : last ? 16 : 11, 220, 460, -Math.PI / 2, Math.PI * 1.6, r * 0.3);
    if (last) this.spray(x, cy, y, red ? 2 : 6, 200, 400, -Math.PI / 2, Math.PI * 1.4, r * 0.3, BOSS_COLOR.vermilion);
    this.stampTop(SPLATS[Math.floor(Math.random() * 3)]!, x, cy, { tint: BOSS_COLOR.ink, from: 0.4, to: (r * 1.3) / R_SPLAT, grow: 0.2, dur: 0.42, alpha: 0.5, rot: Math.random() * 6 });
    // Vòng chấn: nét enso nở rộng trên mặt đất, vòng ngà mảnh đi theo.
    this.stampGround('enso', x, y, { tint: last ? BOSS_COLOR.vermilion : BOSS_COLOR.ink, from: (r * 1.2) / R_ENSO, to: (r * 4.4) / R_ENSO, grow: 1, dur: 0.75, alpha: 0.8, flat: FLAT, rot: Math.random() * 6, spin: 1.2 });
    this.stampGround('enso', x, y, { tint: BOSS_COLOR.inkBrown, delay: 0.1, from: (r * 0.9) / R_ENSO, to: (r * 3.2) / R_ENSO, grow: 1, dur: 0.7, alpha: 0.6, flat: FLAT, rot: Math.random() * 6, spin: -1.4 });
    this.ivoryRing(x, y, r * 0.8, r * 4, 0.6, 0.5);
    this.stampGround('splatB', x, y, { tint: BOSS_COLOR.ink, from: 0.4, to: (r * 1.7) / R_SPLAT, grow: 0.1, dur: 2, hold: 0.4, alpha: 0.55, flat: FLAT, rot: Math.random() * 6 });
    if (!red) {
      this.fx.dust.burst(x, y - 6, { count: last ? 12 : 8, frame: 'dust', color: BOSS_COLOR.inkBrown, alpha: 0.5, speed: [140, 340], life: [0.6, 1.0], angle: 0, spread: Math.PI * 2, flat: 0.28, gravity: -20, drag: 2.6, size: 0.8, size2: 2.1, fadeIn: 0.1, radius: r * 0.5, priority: 0 });
      const h = this.host();
      h?.shake(last ? 0.45 : 0.3);
      if (last) h?.hitStop(70);
    }
    if (last) this.aura(true, boss);
  }

  // Quầng giận (pha cuối)

  /** Bật tắt quầng giận (pha cuối). */
  aura(on: boolean, boss?: BossBody): void {
    if (boss) this.body = boss;
    if (on === this.aur.on) return;
    this.aur.on = on;
    if (on) { this.aur.t = 0; this.aur.wisp = 0; }
  }

  private updateAura(dt: number) {
    const a = this.aur;
    a.k = a.on ? Math.min(1, a.k + dt / 0.5) : Math.max(0, a.k - dt / 0.4);
    const vis = a.k > 0 && !!this.body;
    this.auraLayer.visible = vis;
    if (!vis) return;
    a.t += dt;
    const { x, y, r } = this.body!;
    const k = easeOut(a.k), t = a.t;
    // Hai vòng bút dưới chân quay ngược chiều, thở nhẹ.
    const breathe = 1 + 0.05 * Math.sin(t * 2.6);
    const ring = this.auraRing, ring2 = this.auraRing2;
    a.spin += (this.reduced ? 0.15 : 0.45) * dt;
    const k1 = ((r * 1.9) / R_ENSO) * breathe * (0.7 + 0.3 * k), k2 = ((r * 2.35) / R_ENSO) / breathe;
    ring.position.set(x, y);
    groundTurn(ring, a.spin, k1, k1, FLAT);
    ring.tint = BOSS_COLOR.vermilion;
    ring.alpha = k * (0.55 + 0.12 * Math.sin(t * 3.1));
    ring2.position.set(x, y);
    groundTurn(ring2, 2 - a.spin * 0.7, k2, k2, FLAT);
    ring2.tint = BOSS_COLOR.inkBrown;
    ring2.alpha = k * 0.45;
    // Khói son sẫm sau thân: ba đám lệch nhau, phồng xẹp lệch nhịp.
    for (let i = 0; i < 3; i++) {
      const s = this.auraSmoke[i]!;
      const ph = t * (0.9 + i * 0.23) + i * 2.1;
      // Hai đám hai bên vai, một đám trên đầu, to hơn thân để lộ ra quanh viền boss.
      const sc = ((r * (1.15 + 0.1 * i)) / R_SMOKE) * (1 + 0.08 * Math.sin(ph));
      const side = (i - 1) * r * 0.75;
      s.position.set(x + side + Math.sin(ph * 0.7) * r * 0.15, y - r * (i === 1 ? 2.1 : 1.2) + Math.cos(ph) * r * 0.08);
      s.scale.set(sc * 1.1, sc);
      s.rotation = ph * 0.15;
      s.tint = i === 1 ? BOSS_COLOR.inkBrown : i === 0 ? BOSS_COLOR.vermilion : BOSS_COLOR.vermilionDeep;
      s.alpha = k * (i === 1 ? 0.35 : 0.5);
    }
    // Làn khói mực bốc lên quanh thân (hạt priority 0, nhường đòn đánh khi đông).
    if (!this.reduced && a.on) {
      a.wisp += dt;
      while (a.wisp >= WISP) {
        a.wisp -= WISP;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.fx.dust.burst(x + side * r * (0.4 + Math.random() * 0.5), y - r * (0.2 + Math.random() * 1.2), { count: 1, frame: 'dust', color: Math.random() < 0.6 ? BOSS_COLOR.vermilionDeep : BOSS_COLOR.ink, alpha: 0.4, speed: [10, 40], life: [0.8, 1.3], angle: -Math.PI / 2, spread: 0.6, gravity: -70, drag: 1.2, size: 0.5, size2: 1.5, fadeIn: 0.25, priority: 0 });
      }
    }
  }

  // Đòn lớn của boss

  slam(boss: BossBody, targets: Pt[]): void {
    this.body = boss;
    const { x, y, r } = boss;
    this.stampGround('enso', x, y, { tint: BOSS_COLOR.ink, from: (r * 1.1) / R_ENSO, to: (r * 3.6) / R_ENSO, grow: 1, dur: 0.55, alpha: 0.75, flat: FLAT, rot: Math.random() * 6, spin: 2 });
    this.stampGround('splatC', x, y, { tint: BOSS_COLOR.ink, from: 0.5, to: (r * 1.3) / R_SPLAT, grow: 0.08, dur: 1.6, hold: 0.35, alpha: 0.5, flat: FLAT, rot: Math.random() * 6 });
    for (const p of targets.slice(0, RUNNERS)) {
      const q = this.runners.find(k => !k.live);
      if (!q) break;
      const dist = Math.hypot(p.x - x, p.y - y);
      q.live = true; q.t = 0; q.acc = 0; q.n = 0;
      q.dur = Math.max(0.14, Math.min(0.34, dist / 1500));
      // Sóng xuất phát từ mép thân boss, không từ giữa chân.
      const ux = (p.x - x) / (dist || 1), uy = (p.y - y) / (dist || 1);
      q.x0 = x + ux * r * 0.7; q.y0 = y + uy * r * 0.7 * FLAT;
      q.x1 = p.x; q.y1 = p.y;
    }
    if (!this.reduced) this.host()?.shake(0.35);
  }

  private updateRunner(q: Runner, dt: number) {
    const prev = Math.min(1, q.t / q.dur);
    q.t += dt;
    const u = Math.min(1, q.t / q.dur);
    const dx = q.x1 - q.x0, dy = q.y1 - q.y0, len = Math.hypot(dx, dy) || 1;
    // Mỗi STEP px một nét quệt nứt dọc đường, lệch trái phải xen kẽ, kèm bụi mỗi nét thứ hai.
    const STEP = 24;
    q.acc += (u - prev) * len;
    const ang = Math.atan2(dy, dx);
    while (q.acc >= STEP) {
      q.acc -= STEP;
      q.n++;
      const at = Math.min(1, ((q.n * STEP) / len));
      const side = q.n % 2 ? 1 : -1;
      const px = q.x0 + dx * at + (-dy / len) * side * 5, py = q.y0 + dy * at + (dx / len) * side * 5;
      this.stampGround('streak', px, py, { tint: BOSS_COLOR.ink, from: 0.3, to: 0.34, sx: 0.8 + Math.random() * 0.4, grow: 0.1, dur: 1.1, hold: 0.45, alpha: 0.8, rot: ang + side * 0.12 });
      if (!this.reduced && q.n % 2 === 0) this.fx.dust.burst(px, py - 4, { count: 1, frame: 'dust', color: BOSS_COLOR.tan, alpha: 0.4, speed: [20, 60], life: [0.4, 0.7], gravity: -30, drag: 2, size: 0.5, size2: 1.2, fadeIn: 0.1, priority: 0 });
    }
    if (u >= 1) {
      q.live = false;
      this.impactAt(q.x1, q.y1);
    }
  }

  /** Sóng chấn tới điểm trúng: vết mực bắn trên đất, vòng son nở, bụi, vài giọt bật lên. */
  private impactAt(x: number, y: number) {
    this.stampGround('splatB', x, y, { tint: BOSS_COLOR.ink, from: 0.3, to: 0.95, grow: 0.12, dur: 1.4, hold: 0.4, alpha: 0.7, flat: FLAT, rot: Math.random() * 6 });
    this.stampGround('enso', x, y, { tint: BOSS_COLOR.vermilion, from: 0.25, to: 0.85, grow: 1, dur: 0.45, alpha: 0.7, flat: FLAT, rot: Math.random() * 6, spin: 3 });
    this.spray(x, y - 8, y, this.reduced ? 1 : 3, 120, 260, -Math.PI / 2, 1.6, 10);
    if (!this.reduced) this.fx.dust.burst(x, y - 4, { count: 4, frame: 'dust', color: BOSS_COLOR.inkBrown, alpha: 0.45, speed: [80, 200], life: [0.5, 0.8], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -20, drag: 2.5, size: 0.6, size2: 1.6, fadeIn: 0.1, priority: 0 });
  }

  // Ta trúng boss

  hit(at: Pt, big: boolean): void {
    this.hitCalls++;
    // 5 tướng đánh cùng lúc: đòn thường tối đa một hiệu ứng mỗi HIT_GAP giây, đòn lớn mỗi BIG_GAP; đòn bị gộp dồn vào lần sau.
    if (this.clock - (big ? this.lastBig : this.lastHit) < (big ? BIG_GAP : HIT_GAP)) { this.stacked++; return; }
    const extra = Math.min(2, this.stacked);
    this.stacked = 0;
    if (big) this.lastBig = this.clock; else this.lastHit = this.clock;
    this.hitCount++;
    const frame = SPLATS[this.hitCount % 3]!;
    const rot = Math.random() * Math.PI * 2;
    if (big) this.stampTop(frame, at.x, at.y, { tint: BOSS_COLOR.vermilion, from: 0.45, to: 1.25, grow: 0.22, dur: 0.5, alpha: 0.6, rot: rot + 1 });
    this.stampTop(frame, at.x, at.y, { tint: BOSS_COLOR.ink, from: big ? 0.35 : 0.22, to: big ? 0.95 : 0.55, grow: 0.25, dur: big ? 0.42 : 0.3, alpha: 0.85, rot });
    // Giọt mực: đòn lớn rơi xuống đất thành vết (nếu biết chân boss), đòn thường chỉ văng rồi mờ.
    const floor = big && this.body ? this.body.y : 0;
    this.spray(at.x, at.y, floor, this.reduced ? 1 : (big ? 5 : 2) + extra, 150, big ? 380 : 280, -Math.PI / 2, 2.6, 6);
    if (big && !this.reduced) {
      this.paper(at.x, at.y, (Math.random() - 0.5) * 220, -200 - Math.random() * 120, 1.3, 0.5);
      this.fx.dust.burst(at.x, at.y, { count: 2, frame: 'dust', color: BOSS_COLOR.inkBrown, alpha: 0.45, speed: [40, 110], life: [0.4, 0.7], gravity: -30, drag: 2, size: 0.5, size2: 1.3, fadeIn: 0.08, priority: 0 });
    }
  }

  // Boss gục

  kill(boss: BossBody): void {
    this.body = boss;
    this.aura(false);
    const { x, y, r } = boss;
    const red = this.reduced;
    const cy = y - r * 1.1;
    const h = this.host();
    if (!red) { h?.hitStop(110); h?.shake(0.55); }
    // Thân vỡ thành mực: hai vết lớn chồng lên thân (son dưới, mực trên), mờ nhanh để thấy boss ngã.
    this.stampTop('splatA', x, cy, { tint: BOSS_COLOR.vermilion, from: 0.6, to: (r * 2.6) / R_SPLAT, grow: 0.18, dur: 0.75, alpha: 0.55, rot: Math.random() * 6 });
    this.stampTop('splatB', x, cy, { tint: BOSS_COLOR.ink, from: 0.5, to: (r * 2.1) / R_SPLAT, grow: 0.15, dur: 0.6, alpha: 0.8, rot: Math.random() * 6 });
    // Mực đổ loang thành vũng lớn, vết bắn tỏa quanh chân, hai vòng chấn.
    this.stampGround('splatA', x, y, { tint: BOSS_COLOR.ink, from: 0.6, to: (r * 2.2) / R_SPLAT, grow: 0.1, dur: 3.2, hold: 0.55, alpha: 0.75, flat: FLAT, rot: Math.random() * 6 });
    const n = red ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const d = r * (1.3 + Math.random() * 1.3);
      this.stampGround(SPLATS[i % 3]!, x + Math.cos(a) * d, y + Math.sin(a) * d * FLAT, { tint: i % 3 === 0 ? BOSS_COLOR.vermilionDeep : BOSS_COLOR.ink, delay: 0.05 + Math.random() * 0.15, from: 0.2, to: 0.55 + Math.random() * 0.5, grow: 0.1, dur: 2.6, hold: 0.5, alpha: 0.75, flat: FLAT, rot: Math.random() * 6 });
    }
    this.stampGround('enso', x, y, { tint: BOSS_COLOR.ink, from: (r * 1.2) / R_ENSO, to: (r * 5.5) / R_ENSO, grow: 1, dur: 0.9, alpha: 0.85, flat: FLAT, rot: Math.random() * 6, spin: 1.5 });
    this.stampGround('enso', x, y, { tint: BOSS_COLOR.vermilion, delay: 0.12, from: (r * 0.8) / R_ENSO, to: (r * 4) / R_ENSO, grow: 1, dur: 0.85, alpha: 0.65, flat: FLAT, rot: Math.random() * 6, spin: -1.8 });
    this.ivoryRing(x, y, r, r * 5, 0.8, 0.55);
    // Giọt mực tung khắp nơi rồi đọng thành vết; trang giấy bay cao rồi phấp phới rơi.
    this.spray(x, cy, y, red ? 6 : 20, 260, 620, -Math.PI / 2, Math.PI * 1.8, r * 0.5);
    this.spray(x, cy, y, red ? 2 : 6, 220, 500, -Math.PI / 2, Math.PI * 1.5, r * 0.4, BOSS_COLOR.vermilion);
    const pages = red ? 3 : 12;
    for (let i = 0; i < pages; i++) {
      const px = x + (Math.random() - 0.5) * r * 1.6, py = cy + (Math.random() - 0.5) * r;
      this.paper(px, py, (Math.random() - 0.5) * 340, -(380 + Math.random() * 380) * (red ? 0.5 : 1), 2.3 + Math.random() * 0.9, 0.55 + Math.random() * 0.2, i * 0.03);
    }
    if (!red) {
      this.fx.dust.burst(x, cy, { count: 12, frame: 'dust', color: BOSS_COLOR.ink, alpha: 0.5, speed: [100, 300], life: [0.8, 1.4], radius: r * 0.6, gravity: -30, drag: 2.2, size: 1, size2: 2.6, fadeIn: 0.12, priority: 0 });
      this.fx.dust.burst(x - r, y - 8, { count: 8, frame: 'dust', color: BOSS_COLOR.paper, alpha: 0.4, speed: [100, 260], life: [0.7, 1.2], angle: 0, spread: Math.PI * 2, flat: 0.25, line: { dx: r * 2, dy: 0 }, gravity: -20, drag: 2.5, size: 0.8, size2: 2.2, fadeIn: 0.15, priority: 0 });
    }
  }

  // Dụng cụ

  /** Vòng nét bút màu ngà nở trên mặt đất (blend thường, không quầng sáng): nét sáng để sóng đọc được trên nền đêm. */
  private ivoryRing(x: number, y: number, r0: number, r1: number, dur: number, alpha: number) {
    this.stampGround('enso', x, y, { tint: BOSS_COLOR.ivory, from: r0 / R_ENSO, to: r1 / R_ENSO, grow: 1, dur, alpha, flat: FLAT, rot: Math.random() * 6, spin: 1 });
  }

  private stampGround(frame: BossArtFrame, x: number, y: number, o: StampOpts) { this.stamp(this.ground, frame, x, y, o); }
  private stampTop(frame: BossArtFrame, x: number, y: number, o: StampOpts) { this.stamp(this.top, frame, x, y, o); }

  private stamp(pool: Stamp[], frame: BossArtFrame, x: number, y: number, o: StampOpts) {
    // Pool đầy thì lấy vết sắp hết nhất (vết cũ trên đất nhường vết mới).
    let q = pool.find(k => !k.live);
    if (!q) {
      q = pool[0]!;
      for (const k of pool) if (k.t / k.dur > q.t / q.dur) q = k;
    }
    q.live = true; q.t = 0; q.delay = o.delay ?? 0; q.dur = o.dur ?? 1;
    q.s0 = o.from ?? 0.5; q.s1 = o.to ?? 1; q.grow = Math.max(0.01, o.grow ?? 0.25);
    q.flat = o.flat ?? 1; q.a0 = o.alpha ?? 1; q.hold = o.hold ?? 0;
    q.rot = o.rot ?? 0; q.swing = o.swing ?? 0; q.spin = o.spin ?? 0; q.sx = o.sx ?? 1;
    const s = q.s;
    s.texture = bossArt(frame);
    s.tint = o.tint ?? BOSS_COLOR.ink;
    s.position.set(x, y);
    s.visible = q.delay <= 0;
    this.drawStamp(q);
  }

  private drawStamp(q: Stamp) {
    const s = q.s;
    const u = Math.min(1, q.t / q.dur);
    const g = easeOut(Math.min(1, u / q.grow));
    const sc = q.s0 + (q.s1 - q.s0) * g;
    const rot = q.rot + q.swing * (1 - g) + q.spin * q.t;
    if (q.flat !== 1) groundTurn(s, rot, sc * q.sx, sc, q.flat);
    else { s.skew.set(0, 0); s.scale.set(sc * q.sx, sc); s.rotation = rot; }
    s.alpha = u < q.hold ? q.a0 : q.a0 * Math.max(0, 1 - (u - q.hold) / Math.max(0.01, 1 - q.hold));
  }

  /** Giọt mực tỏa từ (x, y) quanh góc angle với độ tỏa spread; floor > 0 thì rơi tới đó đọng thành vết. */
  private spray(x: number, y: number, floor: number, count: number, v0: number, v1: number, angle: number, spread: number, radius: number, tint: number = BOSS_COLOR.ink) {
    for (let i = 0; i < count; i++) {
      const f = this.flyers.find(k => !k.live);
      if (!f) return;
      const a = angle + (Math.random() - 0.5) * spread;
      const v = v0 + Math.random() * (v1 - v0);
      const ox = (Math.random() - 0.5) * 2 * radius, oy = (Math.random() - 0.5) * radius * 0.5;
      f.live = true; f.paper = false; f.t = 0; f.delay = 0; f.life = 1.6;
      f.vx = Math.cos(a) * v; f.vy = Math.sin(a) * v; f.g = 1100; f.spin = 0;
      // Chỗ đọng lệch lên xuống quanh mặt đất để vết không thẳng hàng.
      f.floor = floor > 0 ? floor + (Math.random() - 0.4) * 40 : 1e9;
      f.land = floor > 0 ? 1 : 0;
      f.sc = 0.35 + Math.random() * 0.35;
      const s = f.s;
      s.texture = bossArt('drop');
      s.tint = tint; s.alpha = 0.95; s.skew.set(0, 0);
      s.position.set(x + ox, y + oy);
      s.scale.set(f.sc);
      s.visible = true;
      if (!f.land) f.life = 0.45 + Math.random() * 0.2;
    }
  }

  /** Mảnh giấy bay lên rồi phấp phới rơi chậm (ảnh trang của Cổng nếu đã nạp, không thì mảnh giấy vẽ). */
  private paper(x: number, y: number, vx: number, vy: number, life: number, scale: number, delay = 0) {
    const f = this.flyers.find(k => !k.live);
    if (!f) return;
    const deb = Math.random() < 0.5 ? debrisTex(PAPER[Math.floor(Math.random() * PAPER.length)]!) : null;
    f.live = true; f.paper = true; f.t = 0; f.delay = delay; f.life = life;
    f.vx = vx; f.vy = vy; f.g = 620; f.floor = 1e9; f.land = 0;
    f.sc = deb ? scale * 0.42 : scale; f.phase = Math.random() * Math.PI * 2;
    f.sway = this.reduced ? 0 : 30 + Math.random() * 30;
    f.flip = this.reduced ? 0 : 5 + Math.random() * 5; f.fall = 70 + Math.random() * 40;
    const s = f.s;
    s.texture = deb ?? bossArt(Math.random() < 0.5 ? 'paperA' : 'paperB');
    s.tint = deb ? 0xffffff : BOSS_COLOR.ivory;
    s.skew.set(0, 0);
    s.position.set(x, y); s.rotation = (Math.random() - 0.5) * 1.2; s.scale.set(f.sc);
    s.alpha = 1; s.visible = delay <= 0;
  }

  private updateFlyer(f: Flyer, dt: number) {
    const s = f.s;
    if (f.delay > 0) { f.delay -= dt; if (f.delay > 0) return; s.visible = true; }
    f.t += dt;
    const u = f.t / f.life;
    if (u >= 1) { f.live = false; s.visible = false; return; }
    if (f.paper) {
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
    f.vy += f.g * dt;
    s.x += f.vx * dt;
    s.y += f.vy * dt;
    // Giọt kéo dài theo tốc độ, đầu tròn đi trước.
    const sp = Math.hypot(f.vx, f.vy);
    s.rotation = Math.atan2(f.vy, f.vx) - Math.PI / 2;
    s.scale.set(f.sc, f.sc * (0.8 + Math.min(0.8, sp / 900)));
    if (f.land && f.vy > 0 && s.y >= f.floor) {
      f.live = false; s.visible = false;
      this.stampGround(Math.random() < 0.5 ? 'dot' : 'splatC', s.x, f.floor, { tint: s.tint, from: 0.1, to: f.sc * (0.45 + Math.random() * 0.35), grow: 0.15, dur: 1.8, hold: 0.5, alpha: 0.8, flat: FLAT, rot: Math.random() * 6 });
      return;
    }
    if (!f.land) s.alpha = 0.95 * (1 - u * u);
  }

  private host(): Pick<FxHost, 'shake' | 'hitStop'> | null {
    return (this.fx as unknown as { host?: FxHost }).host ?? null;
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.clock += dt;
    for (const pool of [this.ground, this.top]) for (const q of pool) {
      if (!q.live) continue;
      if (q.delay > 0) { q.delay -= dt; if (q.delay > 0) continue; q.s.visible = true; }
      q.t += dt;
      if (q.t >= q.dur) { q.live = false; q.s.visible = false; continue; }
      this.drawStamp(q);
    }
    for (const f of this.flyers) if (f.live) this.updateFlyer(f, dt);
    for (const q of this.runners) if (q.live) this.updateRunner(q, dt);
    this.updateAura(dt);
  }

  clear(): void {
    for (const q of this.ground) { q.live = false; q.s.visible = false; }
    for (const q of this.top) { q.live = false; q.s.visible = false; }
    for (const f of this.flyers) { f.live = false; f.s.visible = false; }
    for (const q of this.runners) q.live = false;
    this.aur.on = false; this.aur.k = 0;
    this.auraLayer.visible = false;
    this.body = null;
    this.stacked = 0; this.lastHit = -1; this.lastBig = -1;
  }

  destroy(): void {
    this.under.destroy({ children: true });
    this.over.destroy({ children: true });
  }

  /** Số đồ đang hiện (trang thử). */
  stats() {
    let ground = 0, top = 0, flyers = 0, runners = 0;
    for (const q of this.ground) if (q.live) ground++;
    for (const q of this.top) if (q.live) top++;
    for (const f of this.flyers) if (f.live) flyers++;
    for (const q of this.runners) if (q.live) runners++;
    return { ground, top, flyers, runners, aura: this.aur.on, hits: this.hitCount, hitCalls: this.hitCalls };
  }
}

