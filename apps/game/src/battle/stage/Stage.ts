// Sân sống: các lớp làm sân trận động mà không đụng sim.
// Ba container BattleView gắn vào:
//  - back (trong world, ngay trên ảnh nền và vòng ô đứng, dưới lớp ground): hạt theo chương và chim (blend thường, gộp chung
//    batch với ảnh nền và vết nứt thường của lớp ground: thêm 0 draw call).
//  - veil (trong world, ngay dưới render group lớp con rối, trên ground, dấu luật, BossFx.under, GateFx.under): mây ở nửa trên
//    tranh và hai dải sương trôi ngược chiều, blend screen. Đặt sát mép render group nên luôn đúng một batch riêng (thêm 1); đặt
//    ngay trên ảnh nền thì tách đôi batch nền với vết nứt thường của ground, thêm 2 ở khung đánh nhau (đo).
//    back và veil nằm trong world nên theo camera (cả camera đạo diễn, rung).
//  - front (trong world ngay trên lớp con rối, dưới thanh máu, tên, VFX và số bay): cảnh tiền mực ở đáy màn. Container được
//    biến đổi ngược với world mỗi khung (pin) nên toạ độ bên trong là px màn hình: cảnh tiền neo theo khung màn, không rung,
//    không co theo camera; khi camera đạo diễn rời camera của BattleView thì dịch cùng chiều nội dung sân 0,15 lần và phóng
//    0,15 lần độ phóng, nên đọc như lớp gần ống kính. Đặt ngay sau render group lớp con rối để gộp chung batch với thanh máu
//    Cùng blend thường: không thêm draw call (để ở root sau world thì thêm một, đo).
// Đồng hồ: giờ thật nhân hệ số chậm của trận (slowMo, đòn kết liễu), không nhân tốc độ x2, x3 (sương, mây, hạt ở x3 vẫn trôi
// đều như x1, không cuống) và không dừng theo hit-stop. Tạm dừng thì ticker Pixi đứng nên mọi lớp đứng theo.
// Chất lượng Thấp hoặc giảm chuyển động: không hạt, không sương, không mây, không chim; cảnh tiền giữ, đứng yên (không dịch).
// Tô tối: BattleView gọi tint(c) cùng màu tô ảnh nền (bgLook: pha boss, ngả son, tối dải chân dung).
// Texture nạp lười lúc dựng (Assets giữ trong bộ nhớ đệm giữa các trận); lớp nào thiếu ảnh thì bỏ lớp đó, lớp có ảnh hiện dần
// 0,5 giây. Mây chưa có cloud.webp thì tạm dùng fx_mist.
import { Assets, Container, Graphics, Rectangle, Sprite, Texture, TilingSprite } from 'pixi.js';
import type { Renderer } from 'pixi.js';
import { createAmbientCore } from '../../ambient/pixiCore';
import type { AmbientCore } from '../../ambient/pixiCore';
import { assetUrl } from '../../assets/url';
import { COLS_X, ENEMY_ROWS_Y, LOGICAL_H, LOGICAL_W, PLAYER_ROWS_Y } from '../layout';
import type { Quality } from '../perf';
import { STAGE_MAX_PARTICLES, stageFactor, stageParticles, themeForBg } from './theme';
import type { FgSet, StageTheme } from './theme';

export interface StageOpts {
  renderer: Renderer;
  /** Ảnh nền đang dùng (cb.bg), chọn chủ đề theo theme.ts. */
  bg?: string;
  mode: 'normal' | 'defense' | 'boss';
  /** Giảm chuyển động (BattleView.reduced: prefers-reduced-motion hoặc data-reduced-motion của app). */
  reduced: boolean;
  /** Chất lượng trận hiện tại (battlePrefs.quality), đọc mỗi khung để đổi giữa trận có hiệu lực. */
  quality: () => Quality;
  /** Lề world ngoài 720x1280 thay cho lề theo mode (sân xem trước đây: khung nhìn rộng hơn 720 thì cần lề ngang). */
  pad?: { x: number; y: number };
  /** Phần cảnh tiền chìm dưới đáy khung (mặc định STAGE.fg.sink 0,04). Sân xem trước khung thấp 440 px cho chìm sâu hơn để cành
   *  hai góc không che ô hàng sau, vẫn giữ cành ở mép. */
  fgSink?: number;
}

/** Camera như BattleView đặt cho world (trước khi cộng rung). */
export interface StageCam { scale: number; ox: number; oy: number }

/** Thông số đã chốt và */
export const STAGE = {
  mist: { tint: 0xdfe8e3, alpha: [0.12, 0.08], period: [40, 60] },
  cloud: { tint: 0xe6ece9, alpha: 0.2, period: 110, top: 8, h: 300 },
  bird: { every: 25, first: 5, cross: 10, fps: 9, size: 34, alpha: 0.78, flock: 3 },
  /** Cảnh tiền: rộng hơn màn 6% để dịch không hở mép, chìm 4% dưới đáy; hệ số dịch theo camera đạo diễn. */
  fg: { over: 1.06, sink: 0.04, parallax: 0.15 },
  /** Vòng ô đứng: độ đậm như nền cũ đã ghép (host.ts drawGrid 0,22), mờ về 0 trong 0,4 giây sau mở màn. */
  grid: { alpha: 0.22, fade: 0.4 },
  fadeIn: 0.5
} as const;

/** Lề world ngoài 720x1280 cho chế độ camera lùi (Săn Boss, Giữ Cổng) để lớp phủ kín khung nhìn. */
const PAD = { normal: { x: 0, y: 0 }, defense: { x: 240, y: 260 }, boss: { x: 240, y: 260 } } as const;

const texCache = new Map<string, Promise<Texture | null>>();
/** Nạp texture một lần mỗi trang; lỗi (chưa có ảnh) trả null, lần sau thử lại. */
function loadTex(path: string): Promise<Texture | null> {
  let p = texCache.get(path);
  if (!p) {
    p = Assets.load<Texture>(assetUrl(path)).then(t => t ?? null, () => { texCache.delete(path); return null; });
    texCache.set(path, p);
  }
  return p;
}

/** Nạp sẵn texture sân của một nền (gọi được trước khi dựng trận để lớp hiện ngay khung đầu). */
export function preloadStage(bg?: string): Promise<unknown> {
  const th = themeForBg(bg);
  return Promise.all([loadTex(MIST), loadTex(CLOUD), loadTex(BIRD), th.fg ? loadTex(fgPath(th.fg)) : null]);
}

const MIST = '/ui/frames/fx_mist.webp';
const CLOUD = '/battle/fg/cloud.webp';
const BIRD = '/battle/fg/bird.webp';
const fgPath = (s: FgSet) => `/battle/fg/${s}.webp`;

/** Vòng elip ô lưới 3x3 hai bên (trước đây ghép thẳng vào texture nền ở host.ts). */
export function makeGrid(alpha: number = STAGE.grid.alpha): Graphics {
  const g = new Graphics();
  for (const ys of [ENEMY_ROWS_Y, PLAYER_ROWS_Y]) for (const y of ys) for (const x of COLS_X) g.ellipse(x, y, 66, 20);
  g.stroke({ color: 0xdce8e0, width: 2, alpha });
  return g;
}

/** span: bề rộng một ô lặp (px world), để quấn tilePosition không trôi mãi. */
interface Band { s: TilingSprite; speed: number; alpha: number; span: number }
interface Bird { s: Sprite; dx: number; dy: number; ph: number }

function drift(b: Band, dt: number) {
  const p = b.s.tilePosition;
  p.x = (p.x + b.speed * dt) % b.span;
}

export class Stage {
  /** Lớp trong world ngay trên ảnh nền: hạt, chim (blend thường, gộp batch với ảnh nền). */
  readonly back = new Container();
  /** Lớp trong world ngay dưới render group con rối: mây và hai dải sương (blend screen, đúng một batch). */
  readonly veil = new Container();
  /** Lớp cảnh tiền mực, toạ độ px màn hình (xem pin). */
  readonly front = new Container();
  readonly theme: StageTheme;
  private normal = new Container();
  private screen = this.veil;
  private amb: AmbientCore;
  private mist: Band[] = [];
  private cloud: Band | null = null;
  private birdTex: Texture[] | null = null;
  private birds: Bird[] = [];
  private flock = { t: 0, next: STAGE.bird.first as number, on: false, dir: 1, y: 0, n: 0 };
  private fg: Sprite | null = null;
  private fgBase = { x: 0, y: 0, s: 1 };
  private screenSize = { w: 1, h: 1 };
  private fade = 0;
  private lastQuality: Quality;
  private on: boolean;
  private tintC = 0xffffff;
  private dead = false;
  private readonly pad: { x: number; y: number };

  constructor(private opts: StageOpts) {
    this.theme = themeForBg(opts.bg);
    this.pad = opts.pad ?? PAD[opts.mode];
    this.back.eventMode = 'none';
    this.veil.eventMode = 'none';
    this.front.eventMode = 'none';
    this.screen.blendMode = 'screen';
    this.back.addChild(this.normal);
    this.lastQuality = opts.quality();
    this.on = this.factor() > 0;
    this.amb = createAmbientCore(opts.renderer, {
      particles: stageParticles(this.theme), factor: () => this.factor(), scale: 1.6, max: STAGE_MAX_PARTICLES
    });
    this.amb.view.position.set(-this.pad.x, -this.pad.y);
    this.amb.resize(LOGICAL_W + this.pad.x * 2, LOGICAL_H + this.pad.y * 2);
    this.normal.addChild(this.amb.view);
    this.back.alpha = 0;
    this.veil.alpha = 0;
    void this.load();
  }

  private factor() { return stageFactor(this.opts.quality(), this.opts.reduced); }

  /** Số hạt đang sống (đo, trang thử). */
  get particles() { return this.amb.count(); }
  /** Lớp đang chạy (chất lượng cho phép, không giảm chuyển động). */
  get active() { return this.on; }

  private async load() {
    const th = this.theme;
    const [mist, cloud, bird, fg] = await Promise.all([loadTex(MIST), loadTex(CLOUD), loadTex(BIRD), th.fg ? loadTex(fgPath(th.fg)) : null]);
    if (this.dead) return;
    if (mist) this.buildMist(mist);
    const ct = cloud ?? mist;
    if (ct) this.buildCloud(ct, !cloud);
    if (bird) this.buildBirds(bird);
    // Giữ Cổng: Cổng đứng sát đáy màn ngay trên hàng chân dung, cảnh tiền sẽ che Cổng, nên không dùng.
    if (fg && this.opts.mode !== 'defense') this.buildFg(fg);
    this.applyOn();
    this.applyTint();
    this.layout(this.screenSize.w, this.screenSize.h);
  }

  private repeat(t: Texture) {
    t.source.addressMode = 'repeat';
    return t;
  }

  private buildMist(t: Texture) {
    const x0 = -this.pad.x, w = LOGICAL_W + this.pad.x * 2;
    // Hai dải: dải giữa sân đậm hơn trôi sang phải 40 giây một vòng; dải rộng nhạt hơn trôi sang trái 60 giây.
    const bands: Array<[number, number, number, number, number]> = [
      [330, 1010, STAGE.mist.alpha[0], STAGE.mist.period[0], 1],
      [230 - this.pad.y * 0.5, 1130 + this.pad.y * 0.5, STAGE.mist.alpha[1], STAGE.mist.period[1], -1]
    ];
    for (const [y0, y1, alpha, period, dir] of bands) {
      const s = new TilingSprite({ texture: this.repeat(t), width: w, height: y1 - y0 });
      s.position.set(x0, y0);
      const sx = 2.2 + (dir < 0 ? 0.6 : 0);
      s.tileScale.set(sx, (y1 - y0) / t.height);
      s.tilePosition.x = dir < 0 ? 310 : 0;
      s.tint = STAGE.mist.tint;
      s.alpha = alpha;
      this.screen.addChild(s);
      this.mist.push({ s, speed: dir * (t.width * sx) / period, alpha, span: t.width * sx });
    }
  }

  private buildCloud(t: Texture, fallback: boolean) {
    const c = STAGE.cloud;
    const s = new TilingSprite({ texture: this.repeat(t), width: LOGICAL_W + this.pad.x * 2, height: c.h });
    s.position.set(-this.pad.x, c.top);
    const sx = fallback ? 2.4 : 1.1;
    s.tileScale.set(sx, c.h / t.height);
    s.tint = c.tint;
    // fx_mist tạm thay mây: sáng hơn mây mực nên hạ bớt.
    const alpha = fallback ? c.alpha * 0.7 : c.alpha;
    s.alpha = alpha;
    this.screen.addChildAt(s, 0);
    this.cloud = { s, speed: (t.width * sx) / c.period, alpha, span: t.width * sx };
  }

  private buildBirds(t: Texture) {
    const fw = t.width / 4;
    this.birdTex = [0, 1, 2, 3].map(i => new Texture({ source: t.source, frame: new Rectangle(t.frame.x + i * fw, t.frame.y, fw, t.frame.height) }));
    const k = STAGE.bird.size / fw;
    for (let i = 0; i < STAGE.bird.flock; i++) {
      const s = new Sprite(this.birdTex[i % 4]);
      s.anchor.set(0.5);
      s.scale.set(k * (1 - i * 0.12));
      s.alpha = STAGE.bird.alpha;
      s.visible = false;
      this.normal.addChild(s);
      // Đội hình chữ V lỏng: con đầu, hai con lệch sau.
      this.birds.push({ s, dx: -i * 34, dy: (i % 2 ? -1 : 1) * i * 11, ph: i * 1.3 });
    }
  }

  private buildFg(t: Texture) {
    const s = new Sprite(t);
    s.anchor.set(0.5, 1);
    this.front.addChild(s);
    this.fg = s;
  }

  /** Bật, tắt các lớp động theo chất lượng và giảm chuyển động; cảnh tiền luôn còn. */
  private applyOn() {
    for (const b of this.mist) b.s.visible = this.on;
    if (this.cloud) this.cloud.s.visible = this.on;
    if (!this.on) for (const b of this.birds) b.s.visible = false;
  }

  private applyTint() {
    const c = this.tintC;
    this.back.tint = c;
    this.veil.tint = c;
    if (this.fg) this.fg.tint = c;
  }

  /** Màu tô cùng ảnh nền (BattleView.applyBgLook). */
  tint(c: number) {
    if (c === this.tintC) return;
    this.tintC = c;
    this.applyTint();
  }

  /** Khung màn hình đổi (BattleView.layout). */
  layout(w: number, h: number) {
    this.screenSize = { w, h };
    const fg = this.fg;
    if (!fg) return;
    const tw = fg.texture.width || 1;
    const s = (w * STAGE.fg.over) / tw;
    const fh = fg.texture.height * s;
    this.fgBase = { x: w / 2, y: h + fh * (this.opts.fgSink ?? STAGE.fg.sink), s };
    fg.scale.set(s);
    fg.position.set(this.fgBase.x, this.fgBase.y);
  }

  /**
   * Mỗi khung. dt: giây thật nhân hệ số chậm. pose: camera khung này (camera đạo diễn nếu có), base: camera của BattleView.
   */
  update(dt: number, pose: StageCam, base: StageCam) {
    if (this.dead) return;
    const q = this.opts.quality();
    if (q !== this.lastQuality) {
      this.lastQuality = q;
      const on = this.factor() > 0;
      this.amb.refresh();
      if (on !== this.on) { this.on = on; this.applyOn(); }
    }
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / STAGE.fadeIn); this.back.alpha = this.fade; this.veil.alpha = this.fade; if (this.fg) this.fg.alpha = this.fade; }
    if (this.on) {
      this.amb.update(dt);
      for (const b of this.mist) drift(b, dt);
      if (this.cloud) drift(this.cloud, dt);
      if (this.birdTex) this.updateBirds(dt);
    }
    this.parallax(pose, base);
  }

  private updateBirds(dt: number) {
    const f = this.flock, B = STAGE.bird;
    f.t += dt;
    if (!f.on) {
      if (f.t < f.next) return;
      f.on = true; f.t = 0; f.n++;
      f.dir = f.n % 2 ? 1 : -1;
      f.y = 70 + Math.random() * 150;
    }
    const u = f.t / B.cross;
    if (u >= 1) {
      f.on = false; f.t = 0; f.next = B.every - B.cross;
      for (const b of this.birds) b.s.visible = false;
      return;
    }
    const span = LOGICAL_W + 2 * (this.pad.x + 120);
    const x = -this.pad.x - 120 + span * u;
    const tex = this.birdTex!;
    for (const b of this.birds) {
      const s = b.s;
      s.visible = true;
      const bx = f.dir > 0 ? x + b.dx : LOGICAL_W - x - b.dx;
      s.position.set(bx, f.y + b.dy + Math.sin(f.t * 2.1 + b.ph) * 6 - u * 30);
      s.scale.x = Math.abs(s.scale.x) * f.dir;
      s.texture = tex[Math.floor(f.t * B.fps + b.ph * 2) % 4]!;
    }
  }

  /** Giữ toạ độ của front là px màn hình: biến đổi ngược với world (gọi sau khi BattleView đặt vị trí, tỉ lệ, rung của world). */
  pin(world: { x: number; y: number; scale: { x: number; y: number } }) {
    const sx = world.scale.x || 1, sy = world.scale.y || 1;
    this.front.scale.set(1 / sx, 1 / sy);
    this.front.position.set(-world.x / sx, -world.y / sy);
  }

  /** Trang thử: cho đàn chim bay ngay (từ giữa đường bay). */
  labBirds() {
    if (!this.birdTex) return;
    if (!this.flock.on) Object.assign(this.flock, { on: true, t: 2.5, n: this.flock.n + 1, dir: 1, y: 150 });
  }

  /** Cảnh tiền dịch theo độ lệch của camera đạo diễn so với camera BattleView (giảm chuyển động: đứng yên). */
  private parallax(pose: StageCam, base: StageCam) {
    const fg = this.fg;
    if (!fg) return;
    const { w } = this.screenSize;
    const b = this.fgBase;
    if (this.opts.reduced || (pose.scale === base.scale && pose.ox === base.ox && pose.oy === base.oy)) {
      fg.position.set(b.x, b.y); fg.scale.set(b.s);
      return;
    }
    const k = STAGE.fg.parallax;
    // Điểm world đang ở giữa màn theo hai camera; nội dung sân dịch bao nhiêu px màn thì cảnh tiền dịch k lần chừng đó.
    const cx = w / 2, cy = this.screenSize.h / 2;
    const dwx = (cx - pose.ox) / pose.scale - (cx - base.ox) / base.scale;
    const dwy = (cy - pose.oy) / pose.scale - (cy - base.oy) / base.scale;
    const fh = fg.texture.height * b.s;
    const mx = w * (STAGE.fg.over - 1) / 2;
    const dx = Math.max(-mx, Math.min(mx, -dwx * pose.scale * k));
    const dy = Math.max(-fh * STAGE.fg.sink, Math.min(fh * 0.25, -dwy * pose.scale * k));
    const z = Math.max(1, Math.min(1.2, 1 + (pose.scale / base.scale - 1) * k));
    fg.scale.set(b.s * z);
    fg.position.set(b.x + dx, b.y + dy);
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.amb.destroy();
    // Texture nạp qua Assets dùng lại giữa các trận: chỉ gỡ sprite, không hủy texture. Khung chim là Texture con, hủy được.
    for (const t of this.birdTex ?? []) t.destroy(false);
    this.back.destroy({ children: true });
    this.veil.destroy({ children: true });
    this.front.destroy({ children: true });
  }
}
