// Hiệu ứng riêng (fx x_<heroId>_<tên>) của tướng phe quái và boss, do task VFX phe này viết. Mỗi hàm chạy một lần cho mỗi điểm đặt
// của sự kiện; cần chạy theo thời gian thì dùng stage.addUpdater. Ảnh sinh vật hay vật thể lớn phải là art.
// Tuyệt kỹ riêng của 7 boss Săn Boss, tông Giấy Mực: nét mực vẽ bằng
// texture canvas của BossFx (vfx/bossArt.ts), blend thường, không quầng sáng. Mọi nét đi qua một pool mực theo FxStage
// (InkPool: tối đa INK_CAP sprite, tạo dần lần đầu cần, dùng lại sau đó, không cấp phát khi đã đủ), hai lớp con trong
// stage.ground (nằm trên đất) và stage.over (trên con rối), mỗi lớp một batch. Tuyệt kỹ chạy trong cửa sổ bloom (ngưỡng 0,72) nên
// nét sáng dùng màu giấy 0xd9c8a2, không dùng ngà, để không bị thổi trắng.
import { Container, Sprite } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { CastCtx, FxStage } from '../FxStage';
import type { FxEvent } from '../types';
import { vfx } from '../atlas';
import { BOSS_COLOR, bossArt, groundTurn } from '../bossArt';
import type { BossArtFrame } from '../bossArt';
import type { CustomFx } from './types';
import type { UnitView } from '../../UnitView';
import type { V2Fx, V2Opts } from '../material/V2Fx';
import type { V2Rect, V2Tex } from '../material/tex';
import { registerRamp, rampV } from '../material/ramps';
import { atlasPack } from '../packs';
import type { V2Atlas } from '../packs';

// Pool mực

const INK_CAP = 128;
const FLAT = 0.42;

interface Ink {
  s: Sprite; live: boolean; t: number; delay: number; dur: number;
  x: number; y: number; vx: number; vy: number; g: number; drag: number;
  s0: number; s1: number; grow: number; sx: number; flat: number;
  a0: number; fadeIn: number; hold: number; rot: number; swing: number; spin: number;
}

interface InkOpts {
  tint?: number; delay?: number; dur?: number;
  from?: number; to?: number; grow?: number; sx?: number; flat?: number;
  alpha?: number; fadeIn?: number; hold?: number; rot?: number; swing?: number; spin?: number;
  vx?: number; vy?: number; g?: number; drag?: number;
  ax?: number; ay?: number;
}

class InkPool {
  readonly ground = new Container();
  readonly over = new Container();
  private inks: Ink[] = [];
  private running = false;

  constructor(private stage: FxStage) {
    stage.ground.addChild(this.ground);
    stage.over.addChild(this.over);
  }

  play(layer: 'ground' | 'over', tex: Texture, x: number, y: number, o: InkOpts) {
    let q = this.inks.find(k => !k.live);
    if (!q) {
      if (this.inks.length >= INK_CAP) return;
      const s = new Sprite(tex);
      q = { s, live: false, t: 0, delay: 0, dur: 1, x: 0, y: 0, vx: 0, vy: 0, g: 0, drag: 0, s0: 1, s1: 1, grow: 0.25, sx: 1, flat: 1, a0: 1, fadeIn: 0, hold: 0, rot: 0, swing: 0, spin: 0 };
      this.inks.push(q);
    }
    const parent = layer === 'ground' ? this.ground : this.over;
    if (q.s.parent !== parent) parent.addChild(q.s);
    q.live = true; q.t = 0; q.delay = o.delay ?? 0; q.dur = o.dur ?? 0.6;
    q.x = x; q.y = y; q.vx = o.vx ?? 0; q.vy = o.vy ?? 0; q.g = o.g ?? 0; q.drag = o.drag ?? 0;
    q.s0 = o.from ?? 0.4; q.s1 = o.to ?? 1; q.grow = Math.max(0.01, o.grow ?? 0.3); q.sx = o.sx ?? 1; q.flat = o.flat ?? 1;
    q.a0 = o.alpha ?? 0.9; q.fadeIn = o.fadeIn ?? 0; q.hold = o.hold ?? 0.3;
    q.rot = o.rot ?? 0; q.swing = o.swing ?? 0; q.spin = o.spin ?? 0;
    const s = q.s;
    s.texture = tex;
    s.anchor.set(o.ax ?? 0.5, o.ay ?? 0.5);
    s.tint = o.tint ?? BOSS_COLOR.ink;
    s.visible = false;
    if (!this.running) {
      this.running = true;
      this.stage.addUpdater(dt => this.update(dt), () => this.reset());
    }
  }

  private update(dt: number) {
    let any = false;
    for (const q of this.inks) {
      if (!q.live) continue;
      any = true;
      if (q.delay > 0) { q.delay -= dt; if (q.delay > 0) continue; }
      q.t += dt;
      if (q.t >= q.dur) { q.live = false; q.s.visible = false; continue; }
      const u = q.t / q.dur;
      q.vy += q.g * dt;
      if (q.drag) { const k = Math.max(0, 1 - q.drag * dt); q.vx *= k; q.vy *= k; }
      q.x += q.vx * dt; q.y += q.vy * dt;
      const g = 1 - (1 - Math.min(1, u / q.grow)) ** 2;
      const sc = q.s0 + (q.s1 - q.s0) * g;
      const rot = q.rot + q.swing * (1 - g) + q.spin * q.t;
      const s = q.s;
      s.visible = true;
      s.position.set(q.x, q.y);
      if (q.flat !== 1) groundTurn(s, rot, sc * q.sx, sc, q.flat);
      else { s.skew.set(0, 0); s.rotation = rot; s.scale.set(sc * q.sx, sc); }
      const fin = q.fadeIn > 0 ? Math.min(1, q.t / q.fadeIn) : 1;
      s.alpha = q.a0 * fin * (u < q.hold ? 1 : Math.max(0, 1 - (u - q.hold) / Math.max(0.01, 1 - q.hold)));
    }
    if (!any) this.running = false;
    return any;
  }

  /** FxStage.clear gọi qua dispose: tắt hết nét đang chạy. */
  private reset() {
    for (const q of this.inks) { q.live = false; q.s.visible = false; }
    this.running = false;
  }
}

const pools = new WeakMap<FxStage, InkPool>();
function ink(stage: FxStage): InkPool {
  let p = pools.get(stage);
  if (!p) { p = new InkPool(stage); pools.set(stage, p); }
  return p;
}

/** Hai lớp mực của tuyệt kỹ boss trên một FxStage (trang thử đo draw call); chưa dùng thì null. */
export function bossInkLayers(stage: FxStage): Container[] | null {
  const p = pools.get(stage);
  return p ? [p.ground, p.over] : null;
}

const art = (f: BossArtFrame) => bossArt(f);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const num = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'number' ? v : d; };
const col = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'string' ? parseInt(v.replace('#', ''), 16) : d; };

/** Hướng từ người ra chiêu tới điểm (đơn vị), không có thì theo hướng mặt. */
function dirTo(ctx: CastCtx, x: number, y: number) {
  const c = ctx.caster.center();
  const dx = x - c.x, dy = y - c.y, l = Math.hypot(dx, dy);
  return l > 1 ? { x: dx / l, y: dy / l } : { x: ctx.caster.facing, y: 0 };
}

// Nét chung của boss

/** Lấy đà: giọt mực từ quanh boss hút về thân, vòng bút dưới chân co lại. Đặt at caster. */
const gather: CustomFx = (stage, ev, p, ctx) => {
  const pool = ink(stage);
  const r = ctx.caster.height * 0.32;
  const cy = p.y - ctx.caster.height * 0.5;
  const tint = col(ev, 'tint', BOSS_COLOR.ink);
  const dur = num(ev, 'dur', 0.45);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rnd(-0.2, 0.2);
    const d = r * rnd(1.8, 2.6);
    const x0 = p.x + Math.cos(a) * d, y0 = cy + Math.sin(a) * d * 0.6;
    const k = 1 / dur;
    pool.play('over', art('drop'), x0, y0, { tint, dur, from: 0.45, to: 0.2, grow: 1, vx: (p.x - x0) * k, vy: (cy - y0) * k, rot: Math.atan2(cy - y0, p.x - x0) - Math.PI / 2, alpha: 0.85, fadeIn: 0.1, hold: 0.7, delay: i * 0.015 });
  }
  pool.play('ground', art('enso'), p.x, p.feet, { tint: col(ev, 'ring', BOSS_COLOR.vermilion), dur: dur + 0.15, from: (r * 2.6) / 100, to: (r * 1.2) / 100, grow: 1, flat: FLAT, alpha: 0.6, fadeIn: 0.1, hold: 0.6, rot: rnd(0, 6), spin: -2.5 });
};

/** Gầm: các cung sóng âm nét bút lan từ miệng boss về phía mục tiêu. Đặt at caster. params: count, color, reach. */
const roar: CustomFx = (stage, ev, p, ctx) => {
  const pool = ink(stage);
  const c = ctx.caster;
  const mx = c.root.x, my = c.root.y - c.height * 0.72;
  const aim = ctx.targets.length ? ctx.targets.reduce((s, t) => ({ x: s.x + t.root.x / ctx.targets.length, y: s.y + t.root.y / ctx.targets.length }), { x: 0, y: 0 }) : { x: mx, y: my + 300 };
  const d = dirTo(ctx, aim.x, aim.y - 40);
  const rot = Math.atan2(d.y, d.x) + Math.PI / 2;
  const n = num(ev, 'count', 4);
  const reach = num(ev, 'reach', 2.2);
  const tint = col(ev, 'tint', BOSS_COLOR.ink);
  for (let i = 0; i < n; i++) {
    // Cung nét bút: tâm cung neo ở miệng (anchor dưới ô), nở ra như sóng âm.
    pool.play('over', art('seg'), mx, my, { tint: i % 2 ? BOSS_COLOR.vermilion : tint, delay: i * 0.11, dur: 0.6, from: 0.35, to: reach, grow: 1, ax: 0.5, ay: 1.3125, rot, alpha: i % 2 ? 0.6 : 0.85, hold: 0.25 });
  }
};

/** Vết vuốt: ba nét quệt chéo song song vẽ nhanh trên thân mục tiêu, lót son. Đặt at target. */
const claw: CustomFx = (stage, ev, p) => {
  const pool = ink(stage);
  const ang = num(ev, 'angle', -55) * Math.PI / 180;
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  const len = num(ev, 'size', 1);
  for (let i = 0; i < 3; i++) {
    const off = (i - 1) * 16;
    const x = p.x - Math.cos(ang) * 50 * len + nx * off, y = p.y - Math.sin(ang) * 50 * len + ny * off;
    pool.play('over', art('streak'), x + 3, y + 3, { tint: BOSS_COLOR.vermilion, delay: i * 0.05, dur: 0.55, from: 0.1 * len, to: 0.55 * len, sx: 1, grow: 0.18, ax: 0.05, ay: 0.5, rot: ang, alpha: 0.65, hold: 0.4 });
    pool.play('over', art('streak'), x, y, { tint: BOSS_COLOR.ink, delay: i * 0.05, dur: 0.5, from: 0.1 * len, to: 0.5 * len, sx: 1, grow: 0.18, ax: 0.05, ay: 0.5, rot: ang, alpha: 0.9, hold: 0.4 });
  }
};

/** Vết mực bắn nhỏ trên thân mục tiêu (cuối mỗi tuyệt kỹ). Đặt at target. */
const splash: CustomFx = (stage, ev, p) => {
  const pool = ink(stage);
  const tint = col(ev, 'tint', BOSS_COLOR.ink);
  pool.play('over', art(Math.random() < 0.5 ? 'splatA' : 'splatC'), p.x, p.y, { tint, dur: 0.4, from: 0.2, to: num(ev, 'size', 0.7), grow: 0.25, rot: rnd(0, 6), alpha: 0.8, hold: 0.2 });
  for (let i = 0; i < 3; i++) {
    const a = rnd(-Math.PI, 0);
    const v = rnd(140, 260);
    pool.play('over', art('drop'), p.x, p.y, { tint, dur: 0.45, from: 0.4, to: 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 900, rot: a + Math.PI / 2, alpha: 0.9, hold: 0.5 });
  }
};

// Từng boss

/** Yêu Quái Giật Lag, Đứng... Hình: vòng tải bằng chấm ngà quay giật trước ngực mục tiêu (đứng hình chờ tải). Đặt at target. */
const lagSpinner: CustomFx = (stage, ev, p) => {
  const pool = ink(stage);
  const cx = p.x, cy = p.y;
  const turns = num(ev, 'turns', 2);
  const R = 24;
  const steps = 8 * turns;
  for (let k = 0; k < steps; k++) {
    // Mỗi bước 0,09 giây, khựng hai lần giữa chừng như máy treo.
    const lag = k > 11 ? 0.36 : k > 5 ? 0.18 : 0;
    const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
    const lead = k % 8 === 0;
    pool.play('over', art('dot'), cx + Math.cos(a) * R + 1.5, cy + Math.sin(a) * R + 1.5, { tint: BOSS_COLOR.ink, delay: k * 0.09 + lag, dur: 0.5, from: 0.5, to: 0.28, grow: 1, alpha: 0.7, hold: 0.15 });
    pool.play('over', art('dot'), cx + Math.cos(a) * R, cy + Math.sin(a) * R, { tint: lead ? BOSS_COLOR.vermilion : BOSS_COLOR.paper, delay: k * 0.09 + lag, dur: 0.5, from: 0.42, to: 0.22, grow: 1, alpha: 0.95, hold: 0.15 });
  }
  // Khung đứng hình: vòng nét bút ngà quanh vòng tải, giữ suốt lúc tải.
  pool.play('over', art('enso'), cx, cy, { tint: BOSS_COLOR.paper, dur: 0.9 * turns, from: 0.42, to: 0.45, grow: 0.2, alpha: 0.55, hold: 0.8, rot: rnd(0, 6) });
};

/** Yêu Quái Giật Lag, Nhảy... Khung Hình: thân mục tiêu "rách hình" thành các dải nét quệt ngang nhảy lệch. Đặt at target. */
const lagGlitch: CustomFx = (stage, ev, p) => {
  const pool = ink(stage);
  const unit = p.unit;
  const h = unit ? unit.height : 110;
  const top = (unit ? unit.root.y : p.y + h / 2) - h;
  const n = num(ev, 'count', 7);
  for (let i = 0; i < n; i++) {
    const y = top + (i + 0.5) * (h / n);
    const shift = rnd(-26, 26);
    const delay = Math.floor(rnd(0, 4)) * 0.06;
    pool.play('over', art('streak'), p.x - 40 + shift, y, { tint: i % 3 === 0 ? BOSS_COLOR.indigo : BOSS_COLOR.ink, delay, dur: 0.24, from: 0.42, to: 0.42, sx: rnd(0.8, 1.4), grow: 0.01, ax: 0, ay: 0.5, alpha: 0.85, hold: 0.7 });
    pool.play('over', art('streak'), p.x - 30 - shift, y + 4, { tint: BOSS_COLOR.paper, delay: delay + 0.12, dur: 0.18, from: 0.3, to: 0.3, sx: rnd(0.6, 1.1), grow: 0.01, ax: 0, ay: 0.5, alpha: 0.5, hold: 0.6 });
  }
};

/** Thằng Đếm Người, Đếm Lại Từ Đầu: vạch đếm nét bút ngà hiện lần lượt cạnh thân mục tiêu, vạch chéo son gạch đi (đếm lại). Đặt at target. */
const tally: CustomFx = (stage, ev, p) => {
  const pool = ink(stage);
  const unit = p.unit;
  const cx = p.x + (unit ? unit.height * 0.32 : 34), cy = unit ? unit.root.y - unit.height * 0.55 : p.y;
  const n = num(ev, 'count', 3);
  const stroke = (x: number, y: number, rot: number, delay: number, dur: number, tint: number, grow: number, from: number) => {
    pool.play('over', art('streak'), x + 2, y + 2, { tint: BOSS_COLOR.ink, delay, dur, from, to: 0.3, grow, ax: 0, ay: 0.5, rot, alpha: 0.75, hold: 0.7 });
    pool.play('over', art('streak'), x, y, { tint, delay, dur, from, to: 0.3, grow, ax: 0, ay: 0.5, rot, alpha: 0.95, hold: 0.7 });
  };
  for (let i = 0; i < n; i++) stroke(cx - 14 + i * 13, cy + 26, -Math.PI / 2 + rnd(-0.08, 0.08), i * 0.13, 1.15 - i * 0.13, BOSS_COLOR.paper, 0.12, 0.05);
  // Gạch chéo son: đếm sai, đếm lại.
  stroke(cx - 24, cy + 18, -0.5, n * 0.13 + 0.05, 0.75, BOSS_COLOR.vermilion, 0.15, 0.05);
};

/** Thằng Đếm Người, Báo Cáo Quý: xấp giấy báo cáo rơi xuống mục tiêu, chạm thân thì đóng dấu son. Đặt at target. */
const report: CustomFx = (stage, ev, p) => {
  const pool = ink(stage);
  const n = num(ev, 'count', 3);
  const fall = 0.35;
  for (let i = 0; i < n; i++) {
    const x0 = p.x + rnd(-30, 30), y0 = p.y - 220 - i * 30;
    pool.play('over', art(i % 2 ? 'paperA' : 'paperB'), x0, y0, { tint: BOSS_COLOR.paper, delay: i * 0.07, dur: fall + 0.5, from: 0.8, to: 0.8, vx: (p.x - x0) / fall + rnd(-20, 20), vy: (p.y - y0) / fall, drag: 0, rot: rnd(-0.6, 0.6), spin: rnd(-3, 3), alpha: 1, hold: 0.6 });
  }
  pool.play('over', art('splatC'), p.x, p.y, { tint: BOSS_COLOR.vermilion, delay: fall + 0.05, dur: 0.6, from: 0.7, to: 0.45, grow: 0.15, rot: rnd(0, 6), alpha: 0.9, hold: 0.5 });
};

/** Đại Bàng Tinh, Vỗ Cánh Gọi Bão: xoáy nét bút quay nhanh quanh chân mục tiêu, lông vũ mực cuốn theo. Đặt at targetFeet. */
const storm: CustomFx = (stage, ev, p) => {
  const pool = ink(stage);
  for (let i = 0; i < 2; i++) {
    pool.play('ground', art('enso'), p.x, p.feet, { tint: i ? BOSS_COLOR.indigo : BOSS_COLOR.ink, delay: i * 0.08, dur: 0.8, from: 0.25, to: 0.75 - i * 0.2, grow: 0.5, flat: 0.5, rot: rnd(0, 6), spin: i ? -9 : 7, alpha: 0.75, hold: 0.4 });
  }
  const feather = vfx('feather');
  for (let i = 0; i < 4; i++) {
    const a = rnd(0, Math.PI * 2);
    pool.play('over', feather, p.x + Math.cos(a) * 40, p.feet - 20 - rnd(0, 60), { tint: BOSS_COLOR.inkBrown, delay: rnd(0, 0.2), dur: 0.8, from: 0.6, to: 0.5, vx: -Math.sin(a) * 160, vy: rnd(-120, -40), drag: 1.5, rot: a, spin: rnd(-8, 8), alpha: 0.9, hold: 0.5 });
  }
};

/** Xe Kéo Ngược, Kéo Về Bãi: dây kéo bằng chuỗi chấm mực từ boss tới mục tiêu rút về, vệt bánh trượt dưới chân mục tiêu. Đặt at target. */
const tow: CustomFx = (stage, ev, p, ctx) => {
  const pool = ink(stage);
  const c = ctx.caster.center();
  const dx = c.x - p.x, dy = c.y - p.y, len = Math.hypot(dx, dy) || 1;
  const n = Math.max(6, Math.round(len / 34));
  const dur = num(ev, 'dur', 0.55);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    // Chấm trên dây chạy về phía boss (dây rút), chấm gần mục tiêu đi xa nhất.
    pool.play('over', art('dot'), p.x + dx * u, p.y + dy * u, { tint: i === 0 ? BOSS_COLOR.vermilion : BOSS_COLOR.inkBrown, dur, from: i === 0 ? 0.7 : 0.38, to: 0.3, grow: 1, vx: (dx * (1 - u) * 0.6) / dur, vy: (dy * (1 - u) * 0.6) / dur, alpha: 0.9, hold: 0.55 });
  }
  // Vệt bánh trượt: hai dải song song kéo dài theo hướng bị kéo.
  const nx = -dy / len, ny = dx / len;
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      pool.play('ground', art('streak'), p.x + nx * side * 16 + (dx / len) * k * 40, p.feet + ny * side * 6 + (dy / len) * k * 40 * FLAT, { tint: BOSS_COLOR.ink, delay: 0.08 + k * 0.06, dur: 1.4, from: 0.3, to: 0.32, sx: 1.1, grow: 0.1, ax: 0, ay: 0.5, rot: Math.atan2((dy / len) * FLAT, dx / len), alpha: 0.75, hold: 0.5 });
    }
  }
};

/** Chốt Rút, Rút Chốt Đổi Chỗ: dải giấy chốt bật khỏi mục tiêu bay lên, vòng chàm xoáy dưới chân. Đặt at target. */
const pin: CustomFx = (stage, ev, p) => {
  const pool = ink(stage);
  const tint = col(ev, 'tint', BOSS_COLOR.indigo);
  pool.play('ground', art('enso'), p.x, p.feet, { tint, dur: 0.7, from: 0.2, to: 0.6, grow: 0.4, flat: FLAT, rot: rnd(0, 6), spin: 8, alpha: 0.8, hold: 0.4 });
  pool.play('over', art('paperB'), p.x + 6, p.y - 10, { tint: BOSS_COLOR.paper, dur: 0.9, from: 0.55, to: 0.5, vx: rnd(-90, 90), vy: -330, g: 700, rot: rnd(-0.4, 0.4), spin: rnd(-10, 10), alpha: 1, hold: 0.6 });
  pool.play('over', art('dot'), p.x, p.y - 10, { tint: BOSS_COLOR.vermilion, dur: 0.35, from: 0.3, to: 1.1, grow: 0.5, alpha: 0.7, hold: 0.1 });
};

// 6 quái Mùa 2
// Bản Cập Nhật 2 (boss cuối mùa, 4 pha đổi luật), Niên Thú (Boss Sự Kiện Tết), Ông Già Tuyết Hàng Nhái (Boss Sự Kiện Noel),
// Thiên Binh Tăng Ca, Thiên Tướng Chấm Công, Thông Báo Cập Nhật. Khác 7 boss Giấy Mực ở trên: hiệu ứng VFX v2, texture
// trắng xám trên nền đen ở art/vfx/monsters_s2/, đóng bằng build.py cùng thư mục thành atlas riêng
// public/vfx/monsters_s2/atlas.webp (R cường độ, G hình), tô dải màu lúc chạy, dải đã hạ bão hòa. V2Fx của atlas
// này ghi vào lưới chung của sân (FxStage.v2With) nên không thêm draw call. Atlas nạp lười ở lần gọi đầu; chưa về thì dùng mảnh
// chung của atlas v2. VFX chuyển pha (khóa phase_<heroId>_<pha> trong skills/monsters.json, BattleView.onPhase chạy như nội tại).

registerRamp('mq_cap', [[0, 0x000000], [0.2, 0x08202a], [0.45, 0x2a6c7c], [0.7, 0x6fb0b8], [0.88, 0xbfe2e2], [1, 0xf2fbfa]]);
registerRamp('mq_noel', [[0, 0x000000], [0.2, 0x2a0c0a], [0.45, 0x8a3428], [0.7, 0xc8785a], [0.88, 0xecc8a8], [1, 0xfbf2e6]]);
registerRamp('mq_nien', [[0, 0x000000], [0.2, 0x1a1222], [0.45, 0x4e3e66], [0.7, 0x8e7fa6], [0.88, 0xd2cade], [1, 0xf6f4fa]]);
registerRamp('mq_son', [[0, 0x000000], [0.2, 0x2a0806], [0.45, 0x7c2418], [0.7, 0xb85a40], [0.88, 0xe2b494], [1, 0xfaeee2]]);
const RQ = {
  cap: rampV('mq_cap'), noel: rampV('mq_noel'), nien: rampV('mq_nien'), son: rampV('mq_son'),
  silver: rampV('silver'), ink: rampV('ink'), frost: rampV('frost')
};
const rampOf = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'string' ? rampV(v) : d; };

// Gói nạp theo trận (vfx/packs.ts, chủ ở packOwners.ts: 6 quái Mùa 2); lần gọi fx đầu cũng tự nạp. Chưa có atlas: dùng mảnh chung.
let s2: V2Atlas | null = null;
const s2Pack = atlasPack('/vfx/monsters_s2/atlas', a => { s2 = a; });
function ensureS2() { void s2Pack.ensure(); }

const s2Stage = new WeakMap<FxStage, { fx: V2Fx; run: boolean }>();
/** V2Fx của atlas quái Mùa 2 trên sân này (tạo lười), ghi vào lưới chung. null khi v2 tắt hoặc atlas chưa nạp. */
function sv(stage: FxStage): V2Fx | null {
  ensureS2();
  const base = stage.v2;
  if (!base || !s2) return null;
  let s = s2Stage.get(stage);
  if (!s) {
    const tex = { main: s2.main, noise: base.tex.noise, ramp: base.tex.ramp, frames: s2.frames, meta: {} } as unknown as V2Tex;
    s = { fx: stage.v2With(tex, 200), run: false };
    s2Stage.set(stage, s);
  }
  const st = s;
  if (!st.run) {
    st.run = true;
    stage.addUpdater(dt => { st.fx.update(dt); return st.fx.count > 0; }, () => { st.run = false; st.fx.clear(); });
  }
  return st.fx;
}

type El = NonNullable<ReturnType<V2Fx['spawn']>>;
interface Pt { x: number; y: number }
const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Bật quá đà rồi về (cỡ hộp thoại nảy): 0 tới 1 với vọt 1,7. */
const backOut = (x: number) => { const c = 1.7, u = clamp(x, 0, 1) - 1; return 1 + (c + 1) * u * u * u + c * u * u; };
const liveUnits = (list: UnitView[]) => list.filter(u => u.alive);
const feetOf = (u: UnitView): Pt => { const c = u.center(); return { x: c.x, y: c.y + u.height * 0.5 }; };
function centroid(list: UnitView[]): Pt | null {
  const l = liveUnits(list);
  if (!l.length) return null;
  let x = 0, y = 0;
  for (const u of l) { const c = u.center(); x += c.x; y += c.y; }
  return { x: x / l.length, y: y / l.length };
}
const aimOf = (ctx: CastCtx, from: Pt, far = 380): Pt => centroid(ctx.targets) ?? { x: from.x + ctx.dirX * far, y: from.y + ctx.dirY * far };
/** Góc và cờ lật cho mảnh vẽ nhìn sang phải đi theo hướng (dx, dy). */
function faceRot(dx: number, dy: number, fallback: number, tilt = 0.5) {
  const dir = Math.abs(dx) > 2 ? Math.sign(dx) : fallback;
  const a = clamp(Math.atan2(dy, Math.abs(dx) || 1), -tilt, tilt);
  return { dir, rot: dir > 0 ? a : Math.PI - a, flipY: dir < 0 };
}
/** Chạy fn theo thời gian chiêu: t so với mốc gọi, từ 0 tới end, dừng sớm khi fn trả false. */
function timed(stage: FxStage, end: number, fn: (t: number, dt: number) => boolean | void) {
  let t = 0;
  stage.addUpdater(dt => { t += dt; if (t > end) return false; return fn(t, dt) !== false; });
}
/** Mảnh atlas Mùa 2 nếu đã nạp, không thì mảnh chung (frame dự phòng) của atlas v2. */
function put(stage: FxStage, x: number, y: number, frame: string, o: V2Opts, fallback = 'dot'): El | null {
  const v = sv(stage), base = stage.v2;
  if (v && s2?.frames[frame]) return v.spawn(x, y, { ...o, frame });
  if (!base) return null;
  return base.spawn(x, y, { ...o, frame: fallback });
}
/** Cỡ gốc của phần tử (để nảy theo hệ số). */
const sizeOf = (el: El) => ({ w: el.w1, h: el.h1 });
/** Nảy cỡ phần tử theo hệ số k(t) suốt dur giây (hộp thoại bật ra, chuông rung). */
function pulse(stage: FxStage, el: El, dur: number, k: (t: number) => number) {
  const b = sizeOf(el);
  timed(stage, dur, t => {
    if (!el.live) return false;
    const s = k(t);
    el.w0 = el.w1 = b.w * s; el.h0 = el.h1 = b.h * s;
  });
}
function inkAt(base: V2Fx, x: number, y: number, size: number, dur: number, alpha = 0.22, delay = 0) {
  base.spawn(x, y, { frame: 'puff', ramp: RQ.ink, size, flat: 0.4, dur, delay, alpha, layer: 'ink', from: 0.6, to: 1.05, fadeIn: 0.1, fadeAt: 0.5 });
}
function mote(base: V2Fx, x: number, y: number, ramp: number, size = 16, vx = 0, vy = -40) {
  base.spawn(x + rnd(-6, 6), y + rnd(-6, 6), { frame: 'dot', ramp, size: size * rnd(0.7, 1.3), dur: rnd(0.3, 0.5), inten: 1.05, inten2: 0.5, from: 1, to: 0.4, fadeIn: 0.05, fadeAt: 0.35, soft: 0.3, vx, vy, drag: 1.5 });
}
/** Vòng sóng mỏng sát đất. */
function groundRing(base: V2Fx, x: number, y: number, ramp: number, size: number, dur = 0.5, delay = 0, inten = 0.9) {
  base.spawn(x, y, { frame: 'ring', ramp, size, flat: 0.42, dur, delay, inten, inten2: 0.35, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
}
/** Mảnh hộp thoại vỡ bay tung ra (mảnh vỡ dùng chung). */
function shatter(stage: FxStage, x: number, y: number, ramp: number, size: number, delay = 0) {
  const base = stage.v2;
  if (!base) return;
  put(stage, x, y, 's2_shards', { ramp, size, dur: 0.55, delay, inten: 1.05, inten2: 0.45, from: 0.7, to: 1.35, grow: 0.35, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: rnd(-0.2, 0.2) }, 'st_shards');
  for (let i = 0; i < 7; i++) {
    const a = rnd(0, TAU), sp = rnd(160, 380);
    base.spawn(x, y, { frame: 'st_shards', ramp, size: rnd(18, 30), dur: rnd(0.4, 0.6), delay, inten: 1.1, inten2: 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, ay: 600, drag: 1, spin: rnd(-12, 12), fadeIn: 0.01, fadeAt: 0.5 });
  }
}

/** Điểm giữa sân giữa boss và phe kia (chỗ đặt thanh tải, hộp thoại lớn của VFX chuyển pha), kẹp trong sân. */
function midField(c: Pt, aim: Pt): Pt {
  return { x: clamp((c.x + aim.x) / 2, 180, 540), y: clamp((c.y + aim.y) / 2 - 40, 170, 1100) };
}

// Thanh tải (crop theo phần trăm)

/**
 * Thanh tải lơ lửng: khung mờ cả thanh và phần đã tải sáng hơn, cắt theo fill(t) (0..1) mỗi khung. Mảnh s2_bar vẽ sẵn khoảng 90%
 * phần ruột nên phần sáng cắt tới fill * 0,9. Trả hàm dừng sớm.
 */
function loadingBar(stage: FxStage, x: number, y: number, width: number, dur: number, ramp: number, fill: (t: number) => number, delay = 0) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const f = v ? s2?.frames.s2_bar : undefined;
  if (!v || !f) {
    base.spawn(x, y, { frame: 'band', ramp, size: width, dur, delay, inten: 0.9, fadeIn: 0.15, fadeAt: 0.8 });
    return;
  }
  const frame = v.spawn(x, y, { frame: 's2_bar', ramp, size: width, dur, delay, inten: 0.55, inten2: 0.5, from: 0.85, to: 1, grow: 0.2, fadeIn: 0.12, fadeAt: 0.82, soft: 0.25 });
  const crop: V2Rect = { ...f };
  const fillEl = v.spawn(x, y, { frame: 's2_bar', ramp, size: width, dur, delay, inten: 1.2, inten2: 1.1, from: 1, to: 1, grow: 0.01, fadeIn: 0.12, fadeAt: 0.82, soft: 0.25, nvx: -1.6 });
  if (!fillEl || !frame) return;
  fillEl.frame = crop;
  const full = { w: fillEl.w1, h: fillEl.h1 };
  let t = -delay;
  stage.addUpdater(dt => {
    t += dt;
    if (!fillEl.live) return false;
    const k = clamp(fill(Math.max(0, t)), 0.001, 1);
    crop.u1 = f.u0 + (f.u1 - f.u0) * k; crop.w = f.w * k;
    fillEl.w0 = fillEl.w1 = full.w * k; fillEl.h0 = fillEl.h1 = full.h;
    fillEl.x = frame.x - full.w / 2 + full.w * k / 2; fillEl.y = frame.y;
    return true;
  });
}

// Bản Cập Nhật 2

/** Vòng tải tám thanh sau đầu boss (fx halo, at casterCenter): bung ra, quay từng nấc như máy đang tải. params: dur, size, rev (quay ngược). */
const bcnHalo: CustomFx = (stage, ev, p, ctx) => {
  const dur = num(ev, 'dur', 1.1), size = num(ev, 'size', 150), ramp = rampOf(ev, 'ramp', RQ.cap);
  const c = ctx.caster;
  const el = put(stage, p.x, p.y - c.height * 0.42, 's2_spinner', { ramp, size, dur, inten: 1.05, inten2: 0.8, from: 0.4, to: 1, grow: 0.25, fadeIn: 0.08, fadeAt: 0.75, soft: 0.28 }, 'sigil');
  if (!el) return;
  const rev = num(ev, 'rev', 0) ? -1 : 1;
  timed(stage, dur, t => {
    if (!el.live) return false;
    // Quay từng nấc 1/8 vòng (nhịp tải), nhanh dần.
    const steps = Math.floor(t * (8 + t * 10));
    el.rot = rev * steps * TAU / 8;
    const cc = c.center();
    el.x = cc.x; el.y = cc.y - c.height * 0.42;
  });
};

/**
 * Hộp thoại rơi xuống từng mục tiêu rồi vỡ (fx notehit, at target): hộp thoại hiện trên đầu, rơi đập xuống người, vỡ thành mảnh,
 * mũi tên tải về cắm xuống, vòng sóng dưới chân. params: size, ramp.
 */
const bcnNoteHit: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.cap), size = num(ev, 'size', 120);
  const el = put(stage, p.x, p.y - 150, 's2_dialog', { ramp, size, dur: 0.24, inten: 1.2, inten2: 1.1, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.04, fadeAt: 0.9, soft: 0.25, vy: 620 }, 'st_reticle');
  if (el) el.ay = 1600;
  shatter(stage, p.x, p.y - 10, ramp, size * 1.3, 0.2);
  put(stage, p.x, p.y - 40, 's2_down', { ramp, size: size * 0.8, dur: 0.5, delay: 0.18, inten: 1.1, inten2: 0.5, from: 0.9, to: 1, grow: 0.2, fadeIn: 0.02, fadeAt: 0.45, soft: 0.3, vy: 140 }, 'st_chevron');
  groundRing(base, p.x, p.feet, ramp, 170, 0.5, 0.2);
  inkAt(base, p.x, p.feet, 130, 0.8, 0.2, 0.2);
};

/** Mũi tên giảm sức mạnh đập xuống (fx nerf, at target) và thanh tải trên đầu tụt dần (dấu markTarget). params: size. */
const bcnNerf: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.cap), size = num(ev, 'size', 150);
  const el = put(stage, p.x, p.y - 190, 's2_down', { ramp, size, dur: 0.32, inten: 1.2, inten2: 1, from: 0.7, to: 1.05, grow: 0.3, fadeIn: 0.03, fadeAt: 0.85, soft: 0.25, vy: 500 }, 'st_chevron');
  if (el) el.ay = 1800;
  groundRing(base, p.x, p.feet, ramp, 200, 0.55, 0.22);
  base.typeHit('blunt', p.x, p.y, p.feet, p.unit?.height ?? 120, ctx.dirX, ctx.dirY, 0.9, ramp, false);
  // Thanh tải nhỏ trên đầu tụt từ đầy xuống (bị gắn dấu, nhận thêm sát thương 5 giây).
  const u = p.unit;
  if (u) loadingBar(stage, p.x, p.y - u.height * 0.72, 96, 1.6, ramp, t => 1 - Math.min(1, t / 1.3) * 0.75, 0.25);
};

/**
 * Lùi Bản (fx rollback, at target): vòng mũi tên lùi quay ngược dưới chân từng tướng bị đổi chỗ, vòng tải quay ngược trên đầu,
 * hai người được nối bằng dải tia trong lúc bay đổi chỗ (đọc vị trí mỗi khung). params: size.
 */
const bcnRollback: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.cap), size = num(ev, 'size', 190);
  const u = p.unit;
  const ring = put(stage, p.x, p.feet, 's2_undo', { ramp, size, flat: 0.42, dur: 0.9, inten: 1.1, inten2: 0.55, from: 0.4, to: 1.05, grow: 0.35, fadeIn: 0.02, fadeAt: 0.55, soft: 0.28, spin: -3, layer: 'ground' }, 'sigil');
  const halo = u ? put(stage, p.x, p.y - u.height * 0.6, 's2_spinner', { ramp, size: 70, dur: 0.9, inten: 1, inten2: 0.6, from: 0.5, to: 1, fadeIn: 0.05, fadeAt: 0.6 }, 'sigil') : null;
  inkAt(base, p.x, p.feet, 150, 0.9, 0.2);
  if (u) timed(stage, 0.9, t => {
    const f = feetOf(u);
    if (ring?.live) { ring.x = f.x; ring.y = f.y; }
    if (halo?.live) { const c = u.center(); halo.x = c.x; halo.y = c.y - u.height * 0.6; halo.rot = -Math.floor(t * 14) * TAU / 8; }
    if (t < 0.5 && Math.random() < 0.5) mote(base, f.x + rnd(-40, 40), f.y - rnd(0, 50), ramp, 14, 0, -60);
  });
  // Dải nối giữa hai người đổi chỗ (chỉ vẽ một lần, ở mục tiêu đầu).
  const [a, b] = liveUnits(ctx.targets);
  if (a && b && u === a) {
    const N = 9;
    const dots: El[] = [];
    for (let i = 0; i < N; i++) { const d = base.spawn(p.x, p.y, { frame: 'dot', ramp, size: 22, dur: 0.6, inten: 1.1, inten2: 0.6, fadeIn: 0.05, fadeAt: 0.6 }); if (d) dots.push(d); }
    timed(stage, 0.6, t => {
      const ca = a.center(), cb = b.center();
      for (let i = 0; i < dots.length; i++) {
        const k = (i + 0.5) / dots.length, w = Math.sin(k * Math.PI) * 40;
        dots[i]!.x = lerp(ca.x, cb.x, k); dots[i]!.y = lerp(ca.y, cb.y, k) - w - Math.sin(t * 20 + i) * 4;
      }
    });
  }
};

/** Đòn thường Vá Nóng chạm (fx patchhit, at target): hộp thoại nhỏ nảy trên người rồi vỡ, mũi tên tải về nhỏ. */
const bcnPatchHit: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.cap), size = num(ev, 'size', 70);
  const el = put(stage, p.x, p.y - 20, 's2_dialog', { ramp, size, dur: 0.36, inten: 1.35, inten2: 1.1, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.7, soft: 0.25 }, 'st_reticle');
  if (el) pulse(stage, el, 0.3, t => 0.2 + 0.8 * backOut(t / 0.16));
  shatter(stage, p.x, p.y - 20, ramp, size * 1.1, 0.24);
  groundRing(base, p.x, p.feet, ramp, 110, 0.4);
};

/**
 * Pha mở màn Đang Tải 99% (fx loading, at caster): thanh tải lớn giữa sân chạy nhanh tới 99% rồi kẹt (nhích nhích, nhấp nháy), vòng
 * tải quay sau lưng boss, chấm tải chạy vòng dưới chân phe GM. params: dur, width.
 */
const bcnLoading: CustomFx = (stage, ev, _p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const dur = num(ev, 'dur', 4.5), width = num(ev, 'width', 330), ramp = rampOf(ev, 'ramp', RQ.cap);
  const c = ctx.caster.center();
  const aim = aimOf(ctx, c, 300);
  const mid = midField(c, aim);
  loadingBar(stage, mid.x, mid.y, width, dur, ramp, t => t < 0.7 ? 0.99 * (1 - Math.pow(1 - t / 0.7, 3)) : 0.97 + 0.02 * ((Math.floor(t * 3) % 2)));
  put(stage, mid.x - width * 0.62, mid.y, 's2_spinner', { ramp, size: 64, dur, inten: 1, inten2: 0.8, from: 0.4, to: 1, grow: 0.2, fadeIn: 0.1, fadeAt: 0.82, spin: 7 }, 'sigil');
  bcnHalo(stage, { ...ev, params: { dur: Math.min(dur, 2.4), size: 170 } }, { x: ctx.caster.center().x, y: ctx.caster.center().y, feet: ctx.caster.root.y, unit: ctx.caster }, ctx, 0);
  for (const u of liveUnits(ctx.targets)) {
    const f = feetOf(u);
    put(stage, f.x, f.y, 's2_spinner', { ramp, size: 140, flat: 0.42, dur: 1.4, inten: 1.15, inten2: 0.4, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.6, spin: 4, layer: 'ground' }, 'sigil');
  }
};

/**
 * Pha Bản Vá 2.1 (fx dialog, at caster): hộp thoại lớn bật ra giữa sân (nảy quá đà), đứng một nhịp, rồi vỡ tung, mảnh rơi
 * xuống phe GM; mũi tên giảm trên mỗi tướng GM (tuyệt kỹ bị giảm 25%). params: size.
 */
const bcnDialogBreak: CustomFx = (stage, ev, _p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 260), ramp = rampOf(ev, 'ramp', RQ.cap);
  const c = ctx.caster.center();
  const aim = aimOf(ctx, c, 300);
  const mid = midField(c, aim);
  const el = put(stage, mid.x, mid.y, 's2_dialog', { ramp, size, dur: 0.95, inten: 1.05, inten2: 0.95, from: 1, to: 1, grow: 0.01, fadeIn: 0.03, fadeAt: 0.93, soft: 0.25, nvx: -0.6 }, 'st_reticle');
  if (el) pulse(stage, el, 0.95, t => (t < 0.85 ? 0.15 + 0.85 * backOut(t / 0.22) : 1 + (t - 0.85) * 2) * (1 + Math.sin(t * 40) * 0.01 * (t > 0.6 ? 1 : 0)));
  shatter(stage, mid.x, mid.y, ramp, size * 1.4, 0.9);
  for (const [i, u] of liveUnits(ctx.targets).entries()) {
    const cc = u.center();
    // Mảnh rơi xuống trúng từng người, mũi tên giảm trên đầu.
    base.spawn(mid.x + rnd(-40, 40), mid.y, { frame: 'st_shards', ramp, size: 34, dur: 0.4, delay: 0.92 + i * 0.03, inten: 1.1, vx: (cc.x - mid.x) / 0.38, vy: (cc.y - mid.y) / 0.38 - 120, ay: 600, spin: rnd(-10, 10), fadeIn: 0.01, fadeAt: 0.7 });
    put(stage, cc.x, cc.y - u.height * 0.55, 's2_down', { ramp, size: 84, dur: 0.75, delay: 1.25 + i * 0.03, inten: 1.3, inten2: 0.6, from: 0.5, to: 1, grow: 0.25, fadeIn: 0.03, fadeAt: 0.6, vy: 50 }, 'st_chevron');
  }
};

/**
 * Pha Bản Vá 2.2 Sự Kiện Giới Hạn (fx event, at caster): thanh tải vọt tới 100% rồi nổ, hộp thoại nhỏ bật trên đầu mọi người hai
 * phe (sân độc mỗi 3 giây), mũi tên đi lên quanh boss (mạnh dần). params: width.
 */
const bcnEvent: CustomFx = (stage, ev, _p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const width = num(ev, 'width', 300), ramp = rampOf(ev, 'ramp', RQ.cap), hot = rampOf(ev, 'hot', RQ.son);
  const cv = ctx.caster, c = cv.center();
  const aim = aimOf(ctx, c, 300);
  const mid = midField(c, aim);
  loadingBar(stage, mid.x, mid.y, width, 0.9, hot, t => Math.min(1, 0.3 + t * 1.2));
  shatter(stage, mid.x, mid.y, hot, width * 0.8, 0.62);
  groundRing(base, mid.x, mid.y + 260, hot, 520, 0.8, 0.62, 0.8);
  const all = [...liveUnits(ctx.targets), cv];
  for (const [i, u] of all.entries()) {
    const cc = u.center();
    const el = put(stage, cc.x, cc.y - u.height * 0.62, 's2_dialog', { ramp: u === cv ? ramp : hot, size: 100, dur: 0.75, delay: 0.7 + i * 0.04, inten: 1.4, inten2: 1.2, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.7 }, 'st_reticle');
    if (el) { const d = 0.7 + i * 0.04; pulse(stage, el, 0.7 + d, t => t < d ? 0.01 : 0.2 + 0.8 * backOut((t - d) / 0.18)); }
  }
  // Mũi tên lên quanh boss: dùng mảnh tải về lật ngược.
  for (let k = 0; k < 4; k++) {
    const x = c.x + rnd(-50, 50);
    put(stage, x, c.y + 30, 's2_down', { ramp, size: 72, dur: 0.7, delay: 0.75 + k * 0.12, inten: 1.1, inten2: 0.5, from: 0.6, to: 1, fadeIn: 0.05, fadeAt: 0.5, vy: -160, rot: Math.PI }, 'st_chevron');
  }
};

/**
 * Pha Bản Vá 2.3 Hoàn Tác (fx undo, at caster): vòng mũi tên lùi khổng lồ dưới cả sân quay ngược, thanh tải tua ngược từ đầy về
 * rỗng, mảnh vỡ của các bản vá bay ngược vào boss (gỡ mọi luật). params: size, width.
 */
const bcnUndo: CustomFx = (stage, ev, _p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 560), width = num(ev, 'width', 300), ramp = rampOf(ev, 'ramp', RQ.cap);
  const cv = ctx.caster, c = cv.center();
  const aim = aimOf(ctx, c, 300);
  const mid = midField(c, aim);
  put(stage, mid.x, mid.y + 60, 's2_undo', { ramp, size, flat: 0.42, dur: 1.3, inten: 1.0, inten2: 0.45, from: 0.5, to: 1.05, grow: 0.3, fadeIn: 0.05, fadeAt: 0.55, soft: 0.3, spin: -2.6, layer: 'ground' }, 'sigil');
  inkAt(base, mid.x, mid.y + 60, size * 0.9, 1.3, 0.18);
  loadingBar(stage, mid.x, mid.y - 90, width, 1.25, ramp, t => Math.max(0.02, 1 - t / 1.0));
  bcnHalo(stage, { ...ev, params: { dur: 1.3, size: 170, rev: 1 } }, { x: c.x, y: c.y, feet: cv.root.y, unit: cv }, ctx, 0);
  // Mảnh bay ngược về boss (tua lại).
  for (let i = 0; i < 14; i++) {
    const a = rnd(0, TAU), r = rnd(160, 300);
    const x0 = c.x + Math.cos(a) * r, y0 = c.y + Math.sin(a) * r * 0.6;
    base.spawn(x0, y0, { frame: 'st_shards', ramp, size: rnd(20, 34), dur: 0.5, delay: i * 0.03, inten: 1.05, inten2: 0.7, vx: (c.x - x0) / 0.5, vy: (c.y - y0) / 0.5, spin: rnd(-8, 8), fadeIn: 0.1, fadeAt: 0.8 });
  }
};

// Thông Báo Cập Nhật

/** Đòn thường Hiện Giữa Màn Hình (fx pop, at target): hộp thoại bật ra ngay trước mặt mục tiêu, nảy, vòng nảy, rồi tắt. */
const tbcnPop: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.cap), size = num(ev, 'size', 92);
  const el = put(stage, p.x, p.y - 26, 's2_dialog', { ramp, size, dur: 0.5, inten: 1.3, inten2: 1.1, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.7, soft: 0.25 }, 'st_reticle');
  if (el) pulse(stage, el, 0.5, t => 0.15 + 0.85 * backOut(t / 0.18));
  put(stage, p.x, p.y - 26, 's2_pop', { ramp, size: size * 1.6, dur: 0.35, inten: 1.0, inten2: 0.4, from: 0.5, to: 1.2, grow: 0.4, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3 }, 'ring');
  groundRing(base, p.x, p.feet, ramp, 100, 0.35);
};

/**
 * Tuyệt kỹ Nhắc Lại Sau Năm Phút (fx nag, at target, t = -0.52): hộp thoại bật ra trên đầu mục tiêu theo ba nhịp nảy của con rối
 * (to dần), đồng hồ năm phút quay kim bên cạnh, nhịp cuối đập xuống người rồi vỡ. params: size.
 */
const tbcnNag: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.cap), hot = rampOf(ev, 'hot', RQ.son), size = num(ev, 'size', 110);
  const u = p.unit;
  const beats = [0, 0.24, 0.52];
  const el = put(stage, p.x, p.y - 120, 's2_dialog', { ramp, size, dur: 0.6, inten: 1.3, inten2: 1.2, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.95, soft: 0.25 }, 'st_reticle');
  if (el) {
    const b = sizeOf(el);
    timed(stage, 0.6, t => {
      if (!el.live) return false;
      let s = 0.3, lastB = 0;
      for (const [i, bt] of beats.entries()) if (t >= bt) { lastB = bt; s = (0.55 + i * 0.25) * backOut((t - bt) / 0.14); }
      // Nhịp cuối rơi đập xuống người.
      const drop = t > 0.44 ? Math.min(1, (t - 0.44) / 0.08) : 0;
      el.w0 = el.w1 = b.w * s; el.h0 = el.h1 = b.h * s;
      const cc = u ? u.center() : p;
      el.x = cc.x; el.y = lerp(cc.y - 120, cc.y - 10, drop * drop);
      void lastB;
    });
  }
  const clock = put(stage, p.x + 70, p.y - 150, 's2_clock', { ramp: hot, size: 62, dur: 0.85, inten: 1, inten2: 0.7, from: 0.4, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.75 }, 'sigil');
  if (clock) timed(stage, 0.85, t => { if (!clock.live) return false; clock.rot = Math.sin(t * 30) * 0.12; });
  stage.addUpdater((() => { let t = 0; let done = false; return (dt: number) => { t += dt; if (!done && t >= 0.52) { done = true; shatter(stage, p.x, p.y - 10, ramp, size * 1.4); groundRing(base, p.x, p.feet, hot, 190, 0.5); inkAt(base, p.x, p.feet, 140, 0.8); } return !done; }; })());
};

// Thiên Binh Tăng Ca

/** Hơi ngáp (fx yawn, at casterCenter): làn hơi ngáp phả ra từ miệng về phía trước, bọt nhỏ trôi. params: size, dur. */
const tbtcYawn: CustomFx = (stage, ev, _p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.silver), size = num(ev, 'size', 120), dur = num(ev, 'dur', 0.9);
  const c = ctx.caster, face = c.facing;
  const cc = c.center();
  const mouth = { x: cc.x + face * c.height * 0.08, y: cc.y - c.height * 0.36 };
  const el = put(stage, mouth.x, mouth.y, 's2_yawn', { ramp, size, dur, inten: 1.25, inten2: 0.8, from: 0.3, to: 1.2, grow: 0.6, fadeIn: 0.12, fadeAt: 0.55, soft: 0.35, vx: face * 70, vy: -12, drag: 0.6, flipY: face < 0, rot: face < 0 ? Math.PI : 0, nvx: -0.5 }, 'puff');
  void el;
  for (let i = 0; i < 4; i++) base.spawn(mouth.x, mouth.y, { frame: 'st_bubble', ramp, size: rnd(12, 22), dur: rnd(0.6, 0.9), delay: 0.1 + i * 0.1, inten: 0.9, inten2: 0.4, vx: face * rnd(40, 110), vy: rnd(-60, -20), drag: 0.8, fadeIn: 0.1, fadeAt: 0.5 });
};

/** Nhát chọc giáo uể oải (fx poke, at target): bóng giáo linh thể đâm ngắn vào người, chớp nhỏ. */
const tbtcPoke: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.silver), size = num(ev, 'size', 150);
  const face = ctx.caster.facing;
  put(stage, p.x - face * 40, p.y, 's2_spear', { ramp, size, dur: 0.22, inten: 1.1, inten2: 0.5, from: 0.7, to: 1, grow: 0.2, fadeIn: 0.01, fadeAt: 0.35, soft: 0.3, vx: face * 260, flipY: face < 0, rot: face < 0 ? Math.PI : 0, nvx: -2 }, 'streak');
  put(stage, p.x, p.y, 's2_pop', { ramp, size: 90, dur: 0.25, inten: 0.95, inten2: 0.3, from: 0.4, to: 1.1, grow: 0.4, fadeIn: 0.01, fadeAt: 0.3 }, 'ring');
};

/** Ngáp lây (fx contagious, at target): làn hơi ngáp nhỏ bốc lên từ miệng người bị lây, bọt nhỏ. */
const tbtcContagious: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.silver);
  const u = p.unit;
  const y = u ? u.center().y - u.height * 0.32 : p.y - 40;
  put(stage, p.x, y, 's2_yawn', { ramp, size: 70, dur: 0.7, inten: 0.8, inten2: 0.5, from: 0.3, to: 1, grow: 0.5, fadeIn: 0.1, fadeAt: 0.5, soft: 0.35, vy: -30 }, 'puff');
  for (let i = 0; i < 3; i++) base.spawn(p.x, y, { frame: 'st_bubble', ramp, size: rnd(10, 16), dur: 0.6, delay: i * 0.08, inten: 0.85, vx: rnd(-30, 30), vy: rnd(-70, -40), fadeIn: 0.1, fadeAt: 0.5 });
};

/**
 * Tuyệt kỹ Ở Lại Trực Thay (fx overtime, at caster): giáo cắm đất làm sóng chấn, sáu bóng giáo cắm vòng quanh như hàng rào trực,
 * đồng hồ trên đầu quay kim vùn vụt (tăng ca), vòng nối tới ba địch bị khiêu khích. params: size.
 */
const tbtcOvertime: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.silver), warm = rampOf(ev, 'warm', RQ.cap), size = num(ev, 'size', 220);
  const c = ctx.caster;
  const f = { x: p.x, y: p.feet };
  groundRing(base, f.x, f.y, ramp, size * 1.3, 0.6);
  base.typeHit('blunt', f.x, f.y - 20, f.y, c.height, 0, 1, 1, ramp, true);
  inkAt(base, f.x, f.y, size, 1.4, 0.2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    const x = f.x + Math.cos(a) * size * 0.5, y = f.y + Math.sin(a) * size * 0.2;
    const sp = put(stage, x, y - 220, 's2_spear', { ramp, size: 110, dur: 1.3, delay: 0.04 * i, inten: 1, inten2: 0.6, from: 1, to: 1, grow: 0.01, fadeIn: 0.03, fadeAt: 0.65, soft: 0.3, rot: Math.PI / 2, vy: 1400, nvx: 0 }, 'streak');
    // Cắm xuống đất thì dừng.
    if (sp) timed(stage, 1.3, () => { if (!sp.live) return false; if (sp.y >= y - 50) { sp.y = y - 50; sp.vy = 0; } });
    groundRing(base, x, y, ramp, 60, 0.4, 0.16 + 0.04 * i);
  }
  const clock = put(stage, p.x, p.y - c.height * 1.05, 's2_clock', { ramp: warm, size: 86, dur: 1.5, inten: 1.05, inten2: 0.8, from: 0.4, to: 1, grow: 0.25, fadeIn: 0.08, fadeAt: 0.75, soft: 0.25 }, 'sigil');
  if (clock) timed(stage, 1.5, t => { if (!clock.live) return false; const cc = c.center(); clock.x = cc.x; clock.y = cc.y - c.height * 0.85; clock.rot = Math.sin(t * 22) * 0.1; });
  for (const u of liveUnits(ctx.targets)) {
    const tf = feetOf(u);
    groundRing(base, tf.x, tf.y, warm, 120, 0.5, 0.2);
  }
};

// Thiên Tướng Chấm Công

/** Quẹt vân tay chạm (fx finger, at target): vân tay hiện trên thân, tia quét chạy từ trên xuống, chớp nhỏ. params: size, fail (1 là máy không nhận: vân tay vỡ). */
const ttccFinger: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.cap), size = num(ev, 'size', 80), fail = num(ev, 'fail', 0);
  put(stage, p.x, p.y - 10, 's2_finger', { ramp, size, dur: 0.55, inten: 1.05, inten2: 0.7, from: 0.7, to: 1, grow: 0.25, fadeIn: 0.02, fadeAt: 0.6, soft: 0.25 }, 'sigil');
  const scan = put(stage, p.x, p.y - 10 - size * 0.55, 's2_scan', { ramp, size: size * 1.5, dur: 0.4, inten: 1.1, inten2: 0.8, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.7, soft: 0.3, vy: size * 2.6 }, 'band');
  void scan;
  if (fail) shatter(stage, p.x, p.y - 10, rampOf(ev, 'hot', RQ.son), size * 1.2, 0.35);
};

/**
 * Tuyệt kỹ Chấm Đi Muộn (fx late, at target, t = -0.4): đồng hồ to hiện trên đầu mục tiêu, kim quay vụt qua giờ, rồi vân tay
 * khổng lồ đóng xuống đúng mốc chạm, hai tia quét chéo, vòng sóng dưới chân. params: size.
 */
const ttccLate: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.cap), hot = rampOf(ev, 'hot', RQ.son), size = num(ev, 'size', 150);
  const u = p.unit;
  const clock = put(stage, p.x, p.y - 140, 's2_clock', { ramp: hot, size: 100, dur: 0.7, inten: 1.05, inten2: 0.8, from: 0.3, to: 1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.7, soft: 0.25 }, 'sigil');
  if (clock) timed(stage, 0.7, t => { if (!clock.live) return false; const cc = u ? u.center() : p; clock.x = cc.x; clock.y = cc.y - 140; clock.rot = t * 9; });
  let done = false, t = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (done || t < 0.4) return !done;
    done = true;
    const cc = u ? u.center() : p;
    const fg = put(stage, cc.x, cc.y - 260, 's2_finger', { ramp, size, dur: 0.75, inten: 1.15, inten2: 0.6, from: 1.3, to: 1, grow: 0.2, fadeIn: 0.02, fadeAt: 0.55, soft: 0.25 }, 'sigil');
    if (fg) { fg.vy = 2400; timed(stage, 0.75, () => { if (!fg.live) return false; if (fg.y >= cc.y) { fg.y = cc.y; fg.vy = 0; } }); }
    for (const s of [-1, 1]) put(stage, cc.x, cc.y, 's2_scan', { ramp, size: size * 1.6, dur: 0.45, delay: 0.12, inten: 1.1, inten2: 0.5, from: 0.6, to: 1.2, grow: 0.3, fadeIn: 0.02, fadeAt: 0.4, rot: s * 0.5 }, 'band');
    groundRing(base, cc.x, p.feet, hot, 200, 0.55, 0.1);
    inkAt(base, cc.x, p.feet, 150, 0.9, 0.22, 0.1);
    return false;
  });
};

// Ông Già Tuyết Hàng Nhái

/** Bông tuyết rơi lả tả quanh điểm (dư âm chung của Ông Già Tuyết). */
function snow(stage: FxStage, x: number, y: number, n: number, spread: number, delay = 0) {
  for (let i = 0; i < n; i++) {
    put(stage, x + rnd(-spread, spread), y - rnd(0, spread * 0.6), 's2_flake', { ramp: RQ.silver, size: rnd(14, 26), dur: rnd(0.8, 1.3), delay: delay + rnd(0, 0.3), inten: 1.0, inten2: 0.5, vx: rnd(-20, 20), vy: rnd(30, 70), spin: rnd(-3, 3), fadeIn: 0.1, fadeAt: 0.55 }, 'st_star');
  }
}

/**
 * Chuông giả rung ở mũi gậy (fx bell, at weapon, t = -lead): chuông lục lạc hiện ở đầu gậy kẹo lắc qua lại theo nhịp rung, vòng
 * âm phát mỗi nhịp, bông tuyết rơi. params: lead.
 */
const ogtnBell: CustomFx = (stage, ev, _p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.45), ramp = rampOf(ev, 'ramp', RQ.noel);
  const c = ctx.caster;
  const tip0 = c.weaponTip();
  const el = put(stage, tip0.x, tip0.y, 's2_bell', { ramp, size: 80, dur: lead + 0.08, inten: 1.6, inten2: 1.4, from: 0.5, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.85, soft: 0.25 }, 'st_star');
  let next = 0;
  timed(stage, lead + 0.08, t => {
    const tip = c.weaponTip();
    if (el?.live) { el.x = tip.x; el.y = tip.y + 18; el.rot = Math.sin(t * 34) * 0.5; }
    if (t >= next && t < lead) {
      next += 0.11;
      base.spawn(tip.x, tip.y + 10, { frame: 'ring', ramp, size: 70, dur: 0.3, inten: 0.85, inten2: 0.3, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3 });
    }
  });
  snow(stage, tip0.x, tip0.y, 3, 40);
};

/** Gõ chuông trúng (fx bellhit, at target): chuông to nảy trên người, sóng âm ba vòng, bông tuyết bung. */
const ogtnBellHit: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.noel);
  const el = put(stage, p.x, p.y - 40, 's2_bell', { ramp, size: 110, dur: 0.45, inten: 1.6, inten2: 1.0, from: 1, to: 1, grow: 0.01, fadeIn: 0.01, fadeAt: 0.55, soft: 0.25, vy: -60 }, 'st_star');
  if (el) { pulse(stage, el, 0.45, t => 0.3 + 0.7 * backOut(t / 0.14)); timed(stage, 0.45, t => { if (!el.live) return false; el.rot = Math.sin(t * 40) * 0.45 * (1 - t / 0.45); }); }
  for (let k = 0; k < 3; k++) base.spawn(p.x, p.y - 40, { frame: 'ring', ramp, size: 80 + k * 26, dur: 0.3, delay: k * 0.07, inten: 0.6, inten2: 0.2, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3 });
  snow(stage, p.x, p.y - 30, 4, 50, 0.05);
  groundRing(base, p.x, p.feet, ramp, 120, 0.4);
};

/** Túi quà rỗng mở ra sau vai (fx sack, at caster): túi há miệng, phụt bụi, không có gì bên trong. params: dur, size. */
const ogtnSack: CustomFx = (stage, ev, _p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const dur = num(ev, 'dur', 0.8), size = num(ev, 'size', 120), ramp = rampOf(ev, 'ramp', RQ.noel);
  const c = ctx.caster, face = c.facing;
  const cc = c.center();
  const at = { x: cc.x - face * c.height * 0.2, y: cc.y - c.height * 0.48 };
  const el = put(stage, at.x, at.y, 's2_sack', { ramp, size, dur, inten: 1.5, inten2: 1.2, from: 0.3, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.75, soft: 0.25, flipY: face < 0, rot: face < 0 ? Math.PI : 0, nvx: -0.3 }, 'puff');
  if (el) pulse(stage, el, dur, t => 0.3 + 0.7 * backOut(t / 0.2));
  // Miệng túi phụt bụi xám (rỗng).
  for (let i = 0; i < 6; i++) base.spawn(at.x + face * 30, at.y - 30, { frame: 'puff', ramp: RQ.silver, size: rnd(30, 50), dur: rnd(0.5, 0.8), delay: 0.15 + i * 0.04, inten: 0.7, inten2: 0.3, vx: face * rnd(30, 90), vy: rnd(-90, -40), drag: 1.2, fadeIn: 0.05, fadeAt: 0.4 });
};

/**
 * Xe Kéo Tuần Lộc, Kéo Cả Đoàn (fx tow, at target, t = -lead): móc kéo bay từ gậy kẹo tới mục tiêu (xích chấm nối theo), móc
 * trúng đúng mốc chạm; mục tiêu bị kéo về phía boss (sim knock khoảng cách âm) trên một chiếc xe trượt tuyết linh thể, xích
 * căng bám người suốt lúc trượt, tuyết tung và vệt trượt dưới chân. params: lead, size.
 */
const ogtnTow: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.3), ramp = rampOf(ev, 'ramp', RQ.noel);
  const c = ctx.caster, face = c.facing;
  const u = p.unit;
  const from = c.weaponTip();
  const hook = put(stage, from.x, from.y, 's2_hook', { ramp: RQ.silver, size: 130, dur: lead + 0.9, inten: 1.6, inten2: 1.4, from: 0.6, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.85, soft: 0.25, flipY: face < 0 }, 'st_chevron');
  const N = 10;
  const chain: El[] = [];
  for (let i = 0; i < N; i++) { const d = base.spawn(from.x, from.y, { frame: 'dot', ramp, size: 15, dur: lead + 0.9, inten: 1.05, inten2: 0.7, fadeIn: 0.05, fadeAt: 0.85 }); if (d) chain.push(d); }
  let sleigh: El | null = null, last: Pt | null = null, acc = 0;
  timed(stage, lead + 0.9, (t, dt) => {
    const tip = c.weaponTip();
    const tc = u ? u.center() : { x: p.x, y: p.y };
    const k = clamp(t / lead, 0, 1), kk = k * k * (3 - 2 * k);
    const hx = lerp(tip.x, tc.x, kk), hy = lerp(tip.y, tc.y, kk) - Math.sin(k * Math.PI) * 50;
    if (hook?.live) { hook.x = hx; hook.y = hy; hook.rot = Math.atan2(tc.y - tip.y, tc.x - tip.x) * 0.3; }
    for (let i = 0; i < chain.length; i++) {
      const q = (i + 1) / (N + 1);
      const sag = Math.sin(q * Math.PI) * (t < lead ? 30 : 12);
      chain[i]!.x = lerp(tip.x, hx, q); chain[i]!.y = lerp(tip.y, hy, q) + sag;
    }
    if (t >= lead && u) {
      const f = feetOf(u);
      if (!sleigh) {
        sleigh = put(stage, f.x, f.y - 22, 's2_sleigh', { ramp: RQ.silver, size: 170, dur: 0.9, inten: 1.6, inten2: 1.2, from: 0.5, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.6, soft: 0.28, flipY: face > 0, rot: face > 0 ? Math.PI : 0 }, 'band');
        groundRing(base, f.x, f.y, ramp, 150, 0.45);
        snow(stage, f.x, f.y - 40, 5, 50);
      }
      if (sleigh?.live) { sleigh.x = f.x; sleigh.y = f.y - 22; }
      acc += dt;
      if (last && acc > 0.035 && Math.hypot(f.x - last.x, f.y - last.y) > 2) {
        acc = 0;
        base.spawn(f.x, f.y, { frame: 'streak', ramp: RQ.silver, size: 60, flat: 0.4, dur: 0.6, inten: 0.6, inten2: 0.2, fadeIn: 0.02, fadeAt: 0.3, layer: 'ground', rot: Math.atan2(f.y - last.y, f.x - last.x) });
        mote(base, f.x, f.y - 10, RQ.silver, 16, rnd(-40, 40), -50);
      }
      last = f;
    }
  });
};

/**
 * Phiếu Giảm Giá Hết Hạn (fx coupons, at caster, t = -lead): một cơn bão phiếu giảm giá bay từ túi quà ra cuốn về phía mọi mục tiêu,
 * xoay lật; chạm thì phiếu dán lên người, vòng sương lạnh (làm chậm), tuyết rơi. params: lead, count.
 */
const ogtnCoupons: CustomFx = (stage, ev, _p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.4), n = num(ev, 'count', 3), ramp = rampOf(ev, 'ramp', RQ.noel);
  const c = ctx.caster, face = c.facing;
  const cc = c.center();
  const src = { x: cc.x - face * c.height * 0.2, y: cc.y - c.height * 0.45 };
  const targets = liveUnits(ctx.targets);
  for (const [ti, u] of targets.entries()) {
    for (let i = 0; i < n; i++) {
      const delay = rnd(0, 0.12) + ti * 0.02;
      const dur = lead - delay;
      const el = put(stage, src.x, src.y, 's2_coupon', { ramp, size: rnd(52, 66), dur: dur + 0.35, delay, inten: 1.45, inten2: 1.2, from: 0.6, to: 1, grow: 0.2, fadeIn: 0.04, fadeAt: 0.85, soft: 0.25 }, 'sh_talisman');
      if (!el) continue;
      const off = { x: rnd(-28, 28), y: rnd(-40, 20) }, arc = rnd(60, 140), sp = rnd(8, 14) * (Math.random() < 0.5 ? -1 : 1);
      let t = -delay;
      stage.addUpdater(dt => {
        t += dt;
        if (!el.live) return false;
        if (t < 0) return true;
        const tc = u.center();
        const k = clamp(t / dur, 0, 1);
        if (k < 1) {
          el.x = lerp(src.x, tc.x + off.x, k); el.y = lerp(src.y, tc.y + off.y, k) - Math.sin(k * Math.PI) * arc;
          el.rot += sp * dt;
        } else { el.x = tc.x + off.x; el.y = tc.y + off.y; }
        return true;
      });
    }
  }
};

/** Phiếu chạm (fx couponhit, at target): vòng sương lạnh dưới chân (chậm 3 giây), vòng nảy, tuyết. */
const ogtnCouponHit: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.noel);
  put(stage, p.x, p.y, 's2_pop', { ramp, size: 120, dur: 0.3, inten: 1, inten2: 0.3, from: 0.4, to: 1.1, grow: 0.4, fadeIn: 0.01, fadeAt: 0.3 }, 'ring');
  put(stage, p.x, p.feet, 's2_flake', { ramp: RQ.frost, size: 150, flat: 0.42, dur: 1.0, inten: 0.8, inten2: 0.35, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.55, spin: 2.2, layer: 'ground' }, 'st_frost');
  snow(stage, p.x, p.y - 20, 4, 50);
};

/**
 * Nội tại Túi Quà Rỗng (fx empty, at caster): túi quà giơ cao há miệng, lộn ngược dốc ra không có gì ngoài bụi; ba tướng gần
 * nhất thở dài (hơi xám trên đầu, ở fx sigh).
 */
const ogtnEmpty: CustomFx = (stage, ev, p, ctx) => {
  ogtnSack(stage, { ...ev, params: { dur: 1.1, size: 140 } }, p, ctx, 0);
};
const ogtnSigh: CustomFx = (stage, _ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const u = p.unit;
  const y = u ? u.center().y - u.height * 0.45 : p.y - 60;
  base.spawn(p.x, y, { frame: 'puff', ramp: RQ.silver, size: 50, dur: 0.8, inten: 0.75, inten2: 0.3, from: 0.4, to: 1.1, grow: 0.5, vy: -30, fadeIn: 0.1, fadeAt: 0.4 });
};

// Niên Thú

/** Vồ cào (fx claws, at target): ba vết vuốt lớn chém chéo theo hướng vồ, mép tan, bụi đất. params: size. */
const nienClaws: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.nien), size = num(ev, 'size', 130);
  const face = ctx.caster.facing;
  put(stage, p.x, p.y - 10, 's2_claw', { ramp, size, dur: 0.42, inten: 1.15, inten2: 0.5, from: 0.6, to: 1.08, grow: 0.25, fadeIn: 0.01, fadeAt: 0.35, soft: 0.3, flipY: face < 0, rot: face < 0 ? Math.PI : 0, nvx: -2 }, 'gh_claw');
  groundRing(base, p.x, p.feet, ramp, 130, 0.4);
  inkAt(base, p.x, p.feet, 110, 0.7);
};

/**
 * Gầm Đầu Năm, Cắn Liều lúc lấy đà (fx roar, at casterCenter): đầu Niên Thú linh thể bung ra trước mặt, há miệng gầm về phía hàng
 * trước, sóng âm cung lan ra từng đợt tới mục tiêu. params: lead, size, waves.
 */
const nienRoar: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.2), size = num(ev, 'size', 220), waves = num(ev, 'waves', 4), ramp = rampOf(ev, 'ramp', RQ.nien);
  const c = ctx.caster, face = c.facing;
  const aim = aimOf(ctx, p, 300);
  const fr = faceRot(aim.x - p.x, aim.y - p.y, face, 0.35);
  const head = { x: p.x + fr.dir * 60, y: p.y - c.height * 0.2 };
  const el = put(stage, head.x, head.y, 's2_nienhead', { ramp, size, dur: lead + 0.75, inten: 1.05, inten2: 0.7, from: 0.5, to: 1.1, grow: 0.3, fadeIn: 0.08, fadeAt: 0.7, soft: 0.28, rot: fr.rot, flipY: fr.flipY, vx: fr.dir * 40, nvx: -0.8 }, 'dragonHead');
  void el;
  for (let i = 0; i < waves; i++) {
    const delay = lead * 0.4 + i * 0.09;
    const dx = aim.x - head.x, dy = aim.y - head.y, L = Math.hypot(dx, dy) || 1;
    base.spawn(head.x + fr.dir * 50, head.y, { frame: 'tq_roar', ramp, size: 110 + i * 20, dur: 0.42, delay, inten: 0.95, inten2: 0.3, from: 0.5, to: 1.4, grow: 0.6, vx: dx / L * 620, vy: dy / L * 620, rot: fr.rot, flipY: fr.flipY, fadeIn: 0.02, fadeAt: 0.4 });
  }
  base.wisp(p.x, p.y, { count: 3, radius: 80, dur: lead + 0.2, speed: 6 * face, size: 110, ramp, inten: 0.85, inward: true });
};

/** Gầm trúng (fx roarhit, at targetFeet): vòng sóng âm dưới chân, bụi văng theo hướng hất lùi. */
const nienRoarHit: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.nien);
  groundRing(base, p.x, p.feet, ramp, 190, 0.5);
  base.spawn(p.x, p.y, { frame: 'dv_sound', ramp, size: 120, dur: 0.35, inten: 0.95, inten2: 0.3, from: 0.4, to: 1.2, grow: 0.4, fadeIn: 0.01, fadeAt: 0.3, rot: ctx.caster.facing < 0 ? Math.PI : 0 });
  inkAt(base, p.x, p.feet, 120, 0.8);
};

/**
 * Cắn Liều (fx bite, at target): hàm trên và hàm dưới khổng lồ hiện quanh mục tiêu, đớp hai nhịp (há ra, sập lại), nhịp sau sập
 * mạnh, chớp ở chỗ răng chạm. params: size.
 */
const nienBite: CustomFx = (stage, ev, p) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.nien), size = num(ev, 'size', 150);
  const u = p.unit;
  const o = { ramp, size, dur: 0.62, inten: 1.35, inten2: 1.0, from: 1, to: 1, grow: 0.01, fadeIn: 0.04, fadeAt: 0.7, soft: 0.25 };
  const up = put(stage, p.x, p.y - 60, 's2_jawup', o, 'gh_claw');
  const dn = put(stage, p.x, p.y + 40, 's2_jawdn', o, 'gh_claw');
  let flashed = 0;
  timed(stage, 0.62, t => {
    const cc = u ? u.center() : p;
    // Hai nhịp: há (khe 80), sập ở 0,16; há lại, sập mạnh ở 0,36.
    const gap = t < 0.16 ? lerp(80, 6, (t / 0.16) ** 2) : t < 0.26 ? lerp(6, 70, (t - 0.16) / 0.1) : t < 0.36 ? lerp(70, 0, ((t - 0.26) / 0.1) ** 2) : 0;
    if (up?.live) { up.x = cc.x; up.y = cc.y - 24 - gap * 0.6; }
    if (dn?.live) { dn.x = cc.x; dn.y = cc.y + 24 + gap * 0.4; }
    if ((t >= 0.16 && flashed === 0) || (t >= 0.36 && flashed === 1)) {
      flashed++;
      base.spawn(cc.x, cc.y, { frame: 'dot', ramp, size: flashed === 2 ? 130 : 80, dur: 0.22, inten: 1.2, inten2: 0.5, from: 0.5, to: 1.2, grow: 0.3, fadeIn: 0.01, fadeAt: 0.3 });
    }
  });
  inkAt(base, p.x, p.feet, 120, 0.8, 0.2, 0.3);
};

/** Cuộn Tròn Giả Ngủ (fx curl, at caster): bong bóng ngủ to bọc quanh thân (khiên), bọt nhỏ bay lên, vòng gọi ba địch gần nhất. */
const nienCurl: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.nien), dur = num(ev, 'dur', 1.6);
  const c = ctx.caster;
  const cc = c.center();
  const bub = base.spawn(cc.x, cc.y + c.height * 0.12, { frame: 'st_bubble', ramp, size: c.height * 0.95, dur, inten: 0.8, inten2: 0.6, from: 0.4, to: 1, grow: 0.25, fadeIn: 0.1, fadeAt: 0.8, soft: 0.3 });
  if (bub) timed(stage, dur, t => { if (!bub.live) return false; const s = 1 + Math.sin(t * 6) * 0.04; const k = c.height * 0.95 * s; bub.w0 = bub.w1 = k; bub.h0 = bub.h1 = k; });
  for (let i = 0; i < 5; i++) base.spawn(cc.x + rnd(-30, 30), cc.y - c.height * 0.2, { frame: 'st_bubble', ramp, size: rnd(14, 24), dur: 0.9, delay: 0.2 + i * 0.18, inten: 0.85, inten2: 0.4, vx: rnd(-20, 30), vy: rnd(-70, -40), fadeIn: 0.1, fadeAt: 0.5 });
  base.sigil(p.x, p.feet, { size: 200, dur: dur * 0.8, spin: 1.5, ramp, inten: 0.8 });
  for (const u of liveUnits(ctx.targets)) { const f = feetOf(u); groundRing(base, f.x, f.y, ramp, 110, 0.5, 0.15); }
};

/**
 * Pha Nghe Tiếng Trống (fx drums, at caster): ba trống hội hiện quanh Niên Thú, mỗi trống đập hai nhịp (nảy, vòng âm), Niên Thú
 * run (bóng thân giật). params: size.
 */
const nienDrums: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.son), size = num(ev, 'size', 100);
  const c = ctx.caster;
  const cc = c.center();
  const spots = [{ x: -1.1, y: -0.55 }, { x: 0, y: -1.05 }, { x: 1.1, y: -0.55 }];
  for (const [i, s] of spots.entries()) {
    const x = cc.x + s.x * c.height * 0.55, y = cc.y + s.y * c.height * 0.55;
    const el = put(stage, x, y, 's2_drum', { ramp, size, dur: 1.4, delay: i * 0.08, inten: 1.3, inten2: 1.1, from: 1, to: 1, grow: 0.01, fadeIn: 0.06, fadeAt: 0.78, soft: 0.25 }, 'dv_drum');
    const d = i * 0.08;
    if (el) pulse(stage, el, 1.4 + d, t => t < d ? 0.01 : 0.3 + 0.7 * backOut((t - d) / 0.15) + (Math.max(0, 1 - Math.abs(t - d - 0.45) * 14) + Math.max(0, 1 - Math.abs(t - d - 0.8) * 14)) * 0.18);
    for (const beat of [0.45, 0.8]) base.spawn(x, y, { frame: 'ring', ramp, size: size * 1.6, dur: 0.35, delay: d + beat, inten: 0.85, inten2: 0.3, from: 0.4, to: 1.2, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3 });
  }
  groundRing(base, p.x, p.feet, ramp, 260, 0.6, 0.45);
};

/**
 * Pha Thấy Câu Đối Đỏ (fx couplets, at caster): hai câu đối đỏ (trơn, không chữ) buông xuống hai bên Niên Thú, phấp phới, pháo
 * hoa giấy đỏ rơi. params: size.
 */
const nienCouplets: CustomFx = (stage, ev, p, ctx) => {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', RQ.son), size = num(ev, 'size', 170);
  const c = ctx.caster;
  const cc = c.center();
  for (const s of [-1, 1]) {
    const x = cc.x + s * c.height * 0.72;
    const el = put(stage, x, cc.y - 80, 's2_scroll', { ramp, size, dur: 1.6, delay: s > 0 ? 0.1 : 0, inten: 1, inten2: 0.85, from: 1, to: 1, grow: 0.01, fadeIn: 0.05, fadeAt: 0.78, soft: 0.25, nvy: 0.3 }, 'ls_board');
    if (el) {
      const b = sizeOf(el);
      timed(stage, 1.6, t => {
        if (!el.live) return false;
        // Buông xuống: cao từ 0 lên đủ (mép trên giữ chỗ), rồi phấp phới.
        const k = backOut(Math.min(1, t / 0.3));
        el.h0 = el.h1 = b.h * Math.max(0.02, k); el.y = cc.y - 80 - b.h * (1 - k) * 0.5;
        el.rot = Math.sin(t * 5 + s) * 0.05;
      });
    }
  }
  for (let i = 0; i < 12; i++) base.spawn(cc.x + rnd(-120, 120), cc.y - c.height * 0.9, { frame: 'st_shards', ramp, size: rnd(12, 20), dur: rnd(0.9, 1.3), delay: 0.2 + rnd(0, 0.4), inten: 1, inten2: 0.5, vx: rnd(-30, 30), vy: rnd(60, 120), spin: rnd(-8, 8), fadeIn: 0.05, fadeAt: 0.6 });
  groundRing(base, p.x, p.feet, ramp, 240, 0.6);
};

/** Nạp sẵn atlas quái Mùa 2 (gọi lúc dựng sân có quái này; lần gọi fx đầu cũng tự nạp). */
/** Nạp sẵn atlas VFX theo id quái (BattleView gọi lúc dựng sân, như SKIN_FX_PRELOAD), để lần tung chiêu và pha mở màn đầu đã có hình. */
export const MONSTER_FX_PRELOAD: Record<string, () => void> = Object.fromEntries(
  ['ban_cap_nhat_2', 'nien_thu', 'ong_gia_tuyet_nhai', 'thien_binh_tang_ca', 'thien_tuong_cham_cong', 'thong_bao_cap_nhat'].map(id => [id, ensureS2]));

export const MONSTER_FX: Record<string, CustomFx> = {
  // Lấy đà và vết mực cuối chiêu dùng chung cho 7 boss.
  x_yeu_quai_giat_lag_gather: gather,
  x_yeu_quai_giat_lag_splash: splash,
  x_thang_dem_nguoi_gather: gather,
  x_thang_dem_nguoi_splash: splash,
  x_dai_bang_tinh_gather: gather,
  x_dai_bang_tinh_splash: splash,
  x_chan_tinh_gather: gather,
  x_chan_tinh_splash: splash,
  x_ho_canh_duong_cuong_gather: gather,
  x_ho_canh_duong_cuong_splash: splash,
  x_xe_keo_nguoc_gather: gather,
  x_xe_keo_nguoc_splash: splash,
  x_chot_rut_gather: gather,
  x_chot_rut_splash: splash,
  x_yeu_quai_giat_lag_spinner: lagSpinner,
  x_yeu_quai_giat_lag_glitch: lagGlitch,
  x_thang_dem_nguoi_tally: tally,
  x_thang_dem_nguoi_report: report,
  x_dai_bang_tinh_claw: claw,
  x_dai_bang_tinh_storm: storm,
  x_chan_tinh_roar: roar,
  x_ho_canh_duong_cuong_roar: roar,
  x_ho_canh_duong_cuong_claw: claw,
  x_xe_keo_nguoc_tow: tow,
  x_chot_rut_pin: pin,
  // 6 quái Mùa 2.
  x_ban_cap_nhat_2_halo: bcnHalo,
  x_ban_cap_nhat_2_notehit: bcnNoteHit,
  x_ban_cap_nhat_2_nerf: bcnNerf,
  x_ban_cap_nhat_2_rollback: bcnRollback,
  x_ban_cap_nhat_2_patchhit: bcnPatchHit,
  x_ban_cap_nhat_2_loading: bcnLoading,
  x_ban_cap_nhat_2_dialog: bcnDialogBreak,
  x_ban_cap_nhat_2_event: bcnEvent,
  x_ban_cap_nhat_2_undo: bcnUndo,
  x_thong_bao_cap_nhat_pop: tbcnPop,
  x_thong_bao_cap_nhat_nag: tbcnNag,
  x_thien_binh_tang_ca_yawn: tbtcYawn,
  x_thien_binh_tang_ca_poke: tbtcPoke,
  x_thien_binh_tang_ca_contagious: tbtcContagious,
  x_thien_binh_tang_ca_overtime: tbtcOvertime,
  x_thien_tuong_cham_cong_finger: ttccFinger,
  x_thien_tuong_cham_cong_late: ttccLate,
  x_ong_gia_tuyet_nhai_bell: ogtnBell,
  x_ong_gia_tuyet_nhai_bellhit: ogtnBellHit,
  x_ong_gia_tuyet_nhai_sack: ogtnSack,
  x_ong_gia_tuyet_nhai_tow: ogtnTow,
  x_ong_gia_tuyet_nhai_coupons: ogtnCoupons,
  x_ong_gia_tuyet_nhai_couponhit: ogtnCouponHit,
  x_ong_gia_tuyet_nhai_empty: ogtnEmpty,
  x_ong_gia_tuyet_nhai_sigh: ogtnSigh,
  x_nien_thu_claws: nienClaws,
  x_nien_thu_roar: nienRoar,
  x_nien_thu_roarhit: nienRoarHit,
  x_nien_thu_bite: nienBite,
  x_nien_thu_curl: nienCurl,
  x_nien_thu_drums: nienDrums,
  x_nien_thu_couplets: nienCouplets
};

