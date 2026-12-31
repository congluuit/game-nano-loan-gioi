// Hiệu ứng riêng của trang phục thanh_giong_thuc_tinh, Phù Đổng Thức Tỉnh (mục trang
// phục). Tên x_skin_thanh_giong_thuc_tinh_<tên>, gọi từ timeline ở battle/vfx/skills/skins/thanh_giong_thuc_tinh.json. Cùng nhịp
// trúng đòn với chiêu gốc (tg_basic, tg_ult, tg_tc), chỉ khác hình:
//   đòn thường  roi sắt quật vòng cung nện xuống, tóe vụn sắt, nứt đất nhỏ;
//   tuyệt kỹ    Nhổ Tre thành bụi tre ngà nhổ cả gốc: nhấc lên lấy đà (cong về sau), quật ngang trên mặt sàn từ phía người xem vào
//               dọc cột (thẳng, rồi cong về trước), dải quét để lại trên đất, lá tre bay, nằm lại dọc cột rồi tan;
//   Thiên Mệnh  Ngựa Sắt Phun Lửa thành bóng Phù Đổng khổng lồ cưỡi ngựa sắt phi qua sân (chuỗi 3 khung phi), mũi ngựa phun khói
//               than, tro bay, vết móng sắt in đất dọc đường phi, qua hàng trước đúng mốc chạm thì lửa xỉn cháy dọc hàng.
// Texture: sheet trắng xám nền đen ở art/vfx/skins/thanh_giong_thuc_tinh/, đóng bằng build.py cùng thư mục
// thành atlas riêng public/vfx/skins/thanh_giong_thuc_tinh/atlas.webp, tô dải màu lúc chạy; V2Fx ghi vào lưới chung của sân
// (FxStage.v2With). Atlas nạp lười ở lần gọi đầu; chưa về thì dùng mảnh chung của atlas v2. Dải màu tra sẵn thành số lúc nạp
// module, nên tô ultRamp chung của trang phục không đè dải riêng.
import type { CastCtx, FxPoint, FxStage } from '../../FxStage';
import type { FxEvent } from '../../types';
import type { CustomFx } from '../types';
import type { UnitView } from '../../../UnitView';
import { expoOut, sineInOut } from '../../material/V2Fx';
import type { V2Fx } from '../../material/V2Fx';
import type { V2Tex } from '../../material/tex';
import { registerRamp, rampV } from '../../material/ramps';
import { atlasPack } from '../../packs';
import type { V2Atlas } from '../../packs';

const ID = 'thanh_giong_thuc_tinh';

// Dải màu (mốc 0 đen, hạ bão hòa; lửa xỉn không chói)
// sk_tg_sat sắt xám lam theo ultRamp của skin, sk_tg_tre tre ngà, sk_tg_lua lửa than xỉn; khói tro dùng lại dải gốc silver (texture
// dải màu chỉ có 96 hàng).
registerRamp('sk_tg_sat', [[0, 0x000000], [0.2, 0x0d1114], [0.45, 0x33424d], [0.72, 0x8fa3ad], [1, 0xe8eef0]]);
registerRamp('sk_tg_tre', [[0, 0x000000], [0.2, 0x1c1a0c], [0.45, 0x6a6638], [0.7, 0xb6b286], [0.88, 0xdcd8b6], [1, 0xf6f4e8]]);
registerRamp('sk_tg_lua', [[0, 0x000000], [0.2, 0x240c06], [0.45, 0x763218], [0.7, 0xb2643a], [0.88, 0xd4a478], [1, 0xeedcc8]]);
const R = { sat: rampV('sk_tg_sat'), tre: rampV('sk_tg_tre'), lua: rampV('sk_tg_lua'), khoi: rampV('silver'), ink: rampV('ink') };
const rampOf = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'string' ? rampV(v) : d; };

// Atlas riêng (nạp lười)

let atlas: V2Atlas | null = null;
// Gói nạp theo trận (vfx/packs.ts, chủ là id skin trong packOwners.ts): preloadHeroes nạp sẵn khi đội hình có người mặc skin.
const pack = atlasPack(`/vfx/skins/${ID}/atlas`, a => { atlas = a; });
function ensureAtlas() {
  void pack.ensure();
}

const perStage = new WeakMap<FxStage, { fx: V2Fx; run: boolean }>();
function sv(stage: FxStage): V2Fx | null {
  ensureAtlas();
  const base = stage.v2;
  if (!base || !atlas) return null;
  let s = perStage.get(stage);
  if (!s) {
    const tex = { main: atlas.main, noise: base.tex.noise, ramp: base.tex.ramp, frames: atlas.frames, meta: {} } as unknown as V2Tex;
    s = { fx: stage.v2With(tex, 128), run: false };
    perStage.set(stage, s);
  }
  const st = s;
  if (!st.run) {
    st.run = true;
    stage.addUpdater(dt => { st.fx.update(dt); return st.fx.count > 0; }, () => { st.run = false; st.fx.clear(); });
  }
  return st.fx;
}

// Tiện ích

type El = NonNullable<ReturnType<V2Fx['spawn']>>;
interface Pt { x: number; y: number }

const num = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'number' ? v : d; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const live = (list: UnitView[]) => list.filter(u => u.alive);
const TAU = Math.PI * 2;
/** Ép dọc của mặt sàn (như vòng ấn, dải quét). */
const FLAT = 0.42;

function setFrame(el: El, name: string) {
  const f = atlas?.frames[name];
  if (f && el.frame !== f) el.frame = f;
}

function timed(stage: FxStage, lead: number, end: number, fn: (t: number, dt: number) => boolean | void) {
  let t = -lead;
  stage.addUpdater(dt => {
    t += dt;
    if (t > end) return false;
    return fn(t, dt) !== false;
  });
}

function inkAt(base: V2Fx, x: number, y: number, size: number, dur: number, alpha = 0.26, delay = 0) {
  base.spawn(x, y, { frame: 'puff', ramp: R.ink, size, flat: 0.4, dur, delay, alpha, layer: 'ink', from: 0.6, to: 1.05, fadeIn: 0.1, fadeAt: 0.5 });
}

/** Mảnh vụn bay (sắt, lá) dùng mảnh của atlas skin, rơi theo trọng lực, xoay. */
function debris(v: V2Fx | null, base: V2Fx, frame: string, x: number, y: number, o: { count: number; ramp: number; size: number; angle: number; spread: number; speed: [number, number]; gravity: number; life: number; spin?: number; delay?: number }) {
  for (let i = 0; i < o.count; i++) {
    const a = o.angle + (Math.random() - 0.5) * o.spread, sp = rnd(o.speed[0], o.speed[1]);
    const opts = { ramp: o.ramp, size: o.size * rnd(0.6, 1.2), dur: o.life * rnd(0.75, 1.25), delay: o.delay ?? 0, inten: 1.0, inten2: 0.6, from: 1, to: 0.8, fadeIn: 0.03, fadeAt: 0.55, soft: 0.25, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay: o.gravity, drag: 1.6, rot: rnd(0, TAU), spin: rnd(-1, 1) * (o.spin ?? 8) };
    if (v) v.spawn(x, y, { frame, ...opts });
    else base.spawn(x, y, { frame: 'streak', ...opts, size: opts.size * 0.6 });
  }
}

/** Đầu hàng mục tiêu theo hướng mặt và khoảng dọc của hàng; chưa có mục tiêu thì trước mặt. */
function rowOf(ctx: CastCtx) {
  const c = ctx.caster, face = c.facing;
  const ts = live(ctx.targets).length ? live(ctx.targets) : ctx.targets;
  if (!ts.length) return { x: c.root.x + face * 320, top: c.root.y - 60, bot: c.root.y + 60, mid: c.root.y };
  let x = ts[0]!.root.x, top = Infinity, bot = -Infinity;
  for (const u of ts) { x = face > 0 ? Math.min(x, u.root.x) : Math.max(x, u.root.x); top = Math.min(top, u.root.y); bot = Math.max(bot, u.root.y); }
  return { x, top, bot, mid: (top + bot) / 2 };
}

// Đòn thường: roi sắt

/** Vệt quật roi sắt (fx swing, at weapon): cung sắt xám lam quét xuống về phía mục tiêu. */
function swing(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', R.sat), face = ctx.caster.facing;
  base.spawn(p.x, p.y + 10, { frame: 'slashArc', ramp, size: num(ev, 'size', 190), dur: 0.24, inten: 1.2, inten2: 0.6, from: 0.7, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.3, soft: 0.25, rot: face > 0 ? 0.5 : Math.PI - 0.5, flipY: face < 0, spin: 3 * face, nvx: -2.5 * face, streak: 0.9 });
}

/**
 * Roi sắt nện (fx whip, at target): dấu quật cong kèm sao chạm xoay theo hướng đòn, chùm vụn sắt văng rồi rơi, tia lửa xỉn ngắn,
 * vòng chấn nhỏ và vết mực dưới chân.
 */
function whip(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', R.sat), face = ctx.caster.facing;
  const ang = Math.atan2(ctx.dirY, ctx.dirX);
  if (v) {
    v.spawn(p.x, p.y, { frame: 'tgt_strike', ramp, size: 190, dur: 0.38, inten: 1.25, inten2: 0.55, from: 0.6, to: 1.08, grow: 0.2, fadeIn: 0.01, fadeAt: 0.28, soft: 0.25, rot: face > 0 ? ang + 0.3 : ang - 0.3 + Math.PI, flipY: face < 0, nvx: -2, streak: 0.8 });
    v.spawn(p.x, p.y, { frame: 'tgt_shards', ramp, size: 150, dur: 0.42, delay: 0.02, inten: 1.1, inten2: 0.5, from: 0.4, to: 1.35, grow: 0.45, fadeIn: 0.02, fadeAt: 0.3, soft: 0.25, rot: rnd(0, TAU), spin: rnd(-2, 2) });
  } else base.spawn(p.x, p.y, { frame: 'dot', ramp, size: 150, dur: 0.25, inten: 1.2, fadeAt: 0.2 });
  debris(v, base, 'tgt_shard', p.x, p.y, { count: 4, ramp, size: 34, angle: ang - Math.PI / 2 * 0.6, spread: 2.2, speed: [220, 460], gravity: 1500, life: 0.5, spin: 14 });
  base.embers(p.x, p.y, { count: 5, ramp: R.lua, angle: ang, spread: 1.6, speed: [260, 560], gravity: 900, life: 0.3, size: 34, inten: 1.1 });
  base.spawn(p.x, p.feet, { frame: 'ring', ramp, size: 140, flat: FLAT, dur: 0.4, inten: 1.0, inten2: 0.4, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
  inkAt(base, p.x, p.feet, 120, 0.7, 0.24);
}

// Tuyệt kỹ: bụi tre ngà quật ngang

const TRE = ['tgt_bamboo0', 'tgt_bamboo1', 'tgt_bamboo2'];

/**
 * Bụi tre ngà (fx clump, at caster, t = -lead): nhổ lên cả gốc bên người, nhấc cao dần trong lúc lấy đà (khung cong về sau,
 * nằm chếch về phía người xem), rồi quật ngang trên mặt sàn quanh gốc trong tay vào nằm dọc cột (khung thẳng giữa cú quật,
 * cong về trước khi chạm), dải quét để lại trên đất. Nằm dọc cột nảy nhẹ rồi tan; lá tre bay khắp đường quét.
 * params: lead, swing (giây quật), length (px, mặc định theo cột 560), from (độ, góc đầu quét so với hướng cột trên mặt sàn).
 */
function clump(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.5), sw = num(ev, 'swing', 0.13), L = num(ev, 'length', 520);
  const ramp = rampOf(ev, 'ramp', R.tre);
  const c = ctx.caster, face = c.facing, H = c.height;
  // Góc cột trên mặt sàn (bỏ ép dọc), góc đầu quét lệch về phía người xem (y lớn hơn).
  const psi = Math.atan2(ctx.dirY / FLAT, ctx.dirX);
  const off = num(ev, 'from', 115) * Math.PI / 180;
  const theta0 = psi + off * (Math.cos(psi) >= 0 ? 1 : -1);
  const pivot = (): Pt => ({ x: c.root.x + Math.cos(psi) * 26, y: c.root.y + Math.sin(psi) * 26 * FLAT });
  base.wisp(c.center().x, c.center().y, { count: 3, radius: 70, dur: lead, speed: 5 * face, size: 110, ramp, inten: 0.9, inward: true });
  if (!v) {
    base.band(pivot().x, pivot().y, { radius: L * 0.55, flat: FLAT, a0: theta0, a1: psi, sweep: sw, hold: 0.4, fade: 0.4, width: 90, ramp, delay: lead - sw });
    return;
  }
  const el = v.spawn(pivot().x, pivot().y, { frame: TRE[0], ramp, size: L, dur: lead + 0.9, inten: 1.05, inten2: 0.85, from: 1, to: 1, grow: 0.01, fadeIn: 0.25, fadeAt: 0.68, soft: 0.3, nvx: -0.6, streak: 0.3 });
  if (!el) return;
  const asp = el.frame.h / Math.max(1, el.frame.w);
  let banded = false, landed = false, leafAcc = 0;
  timed(stage, lead, 0.9, (t, dt) => {
    if (!el.live) return false;
    let th: number, lift: number, k: number, frame: string;
    const ts = -sw;                         // lúc bắt đầu quật
    if (t < ts) {
      const u = (t + lead) / (lead - sw);
      th = theta0 + 0.12 * Math.sin(u * Math.PI) * Math.sign(off);
      lift = H * (0.15 + 0.5 * sineInOut(u));
      k = 0.55 + 0.45 * expoOut(u * 1.4);
      frame = TRE[0]!;
    } else if (t < 0) {
      const u = (t - ts) / sw, e = u * u;   // nhanh dần như cú quật
      th = lerp(theta0, psi, e);
      lift = H * 0.65 * (1 - e);
      k = 1;
      frame = u < 0.55 ? TRE[1]! : TRE[2]!;
    } else {
      // Nằm dọc cột, nảy nhẹ hai lần rồi đứng.
      th = psi + Math.sin(t * 30) * 0.03 * Math.exp(-t * 8);
      lift = Math.abs(Math.sin(t * 16)) * 18 * Math.exp(-t * 7);
      k = 1;
      frame = t < 0.08 ? TRE[2]! : TRE[1]!;
    }
    if (!banded && t >= ts) {
      banded = true;
      const pv = pivot();
      base.band(pv.x, pv.y, { radius: L * 0.45, flat: FLAT, a0: theta0, a1: psi, sweep: sw, hold: 0.3, fade: 0.4, width: 80, ramp, inten: 0.75 });
    }
    if (!landed && t >= 0) {
      landed = true;
      const pv = pivot();
      inkAt(base, pv.x + Math.cos(psi) * L * 0.5, pv.y + Math.sin(psi) * L * 0.5 * FLAT, L * 0.9, 1.1, 0.28);
    }
    setFrame(el, frame);
    // Hình chiếu của bụi tre nằm trên mặt sàn ở góc th: gốc ở pivot, ngọn ra xa.
    const gx = Math.cos(th), gy = Math.sin(th) * FLAT;
    const glen = Math.hypot(gx, gy) || 1;
    const len = L * k * (0.4 + 0.6 * glen);
    const pv = pivot();
    el.x = pv.x + (gx / glen) * len * 0.5; el.y = pv.y + (gy / glen) * len * 0.5 - lift - L * k * asp * 0.28;
    const right = gx >= 0;
    const a = Math.atan2(gy, Math.abs(gx) || 1e-3);
    el.rot = right ? a : Math.PI - a; el.flipY = !right;
    el.w0 = el.w1 = len; el.h0 = el.h1 = L * k * asp;
    // Lá bay theo ngọn khi quật và lúc chạm.
    leafAcc += dt;
    if (t > ts - 0.05 && t < 0.25 && leafAcc > 0.03) {
      leafAcc = 0;
      const tipX = pv.x + (gx / glen) * len * rnd(0.5, 0.95), tipY = pv.y + (gy / glen) * len * rnd(0.5, 0.95) - lift - rnd(10, 60);
      debris(v, base, 'tgt_leaf', tipX, tipY, { count: 1, ramp, size: 46, angle: -Math.PI / 2 + rnd(-0.8, 0.8), spread: 0.6, speed: [80, 240], gravity: 220, life: 1.0, spin: 5 });
    }
  });
}

/** Chạm Nhổ Tre bản tre ngà (fx clumphit, at target): vòng tre dưới chân, lá bung, đất vụn, gió lá xoáy nhẹ. */
function clumpHit(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', R.tre);
  base.spawn(p.x, p.feet, { frame: 'ring', ramp, size: 190, flat: FLAT, dur: 0.55, inten: 1.0, inten2: 0.4, from: 0.3, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.35, layer: 'ground' });
  debris(v, base, 'tgt_leaf', p.x, p.y, { count: 5, ramp, size: 54, angle: -Math.PI / 2, spread: 2.4, speed: [160, 380], gravity: 420, life: 0.9, spin: 6 });
  base.wisp(p.x, p.y, { count: 2, radius: 60, dur: 0.6, speed: 6 * ctx.caster.facing, size: 100, ramp, inten: 0.85 });
  inkAt(base, p.x, p.feet, 140, 0.8, 0.22);
}

/**
 * Lá tre rơi (fx leaffall, at target): lá lớn rơi chậm đung đưa qua lại trên đầu từng người rồi nằm trên đất tan. params: count.
 */
function leafFall(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const v = sv(stage), base = stage.v2;
  if (!base || !v) return;
  const ramp = rampOf(ev, 'ramp', R.tre), n = num(ev, 'count', 3);
  for (let i = 0; i < n; i++) {
    const x0 = p.x + rnd(-70, 70), y0 = p.y - rnd(90, 150), floor = p.feet + rnd(-8, 8);
    const el = v.spawn(x0, y0, { frame: 'tgt_leaf', ramp, size: rnd(40, 56), dur: 1.4, delay: i * 0.12, inten: 0.95, inten2: 0.6, from: 0.7, to: 1, grow: 0.2, fadeIn: 0.12, fadeAt: 0.62, soft: 0.25, rot: rnd(0, TAU) });
    if (!el) continue;
    const ph = rnd(0, TAU);
    let t = -i * 0.12, y = y0;
    stage.addUpdater(dt => {
      t += dt;
      if (!el.live) return false;
      if (t < 0) return true;
      y = Math.min(floor, y + dt * 120);
      el.y = y; el.x = x0 + Math.sin(t * 3.4 + ph) * 26;
      el.rot = Math.sin(t * 3.4 + ph) * 0.7 + ph;
      return true;
    });
  }
}

// Thiên Mệnh: Phù Đổng cưỡi ngựa sắt phi qua sân

const NGUA = ['tgt_horse1', 'tgt_horse2', 'tgt_horse0', 'tgt_horse2'];

/**
 * Bóng Phù Đổng khổng lồ cưỡi ngựa sắt (fx steed, at caster, t = -lead): hiện từ khói than sau lưng người tung, phi nước đại
 * (chuỗi khung co chân, vươn chân, bay) nhanh dần dọc hướng tới hàng trước, qua hàng đúng mốc chạm rồi phi tiếp ra khỏi sân và
 * tan. Mũi ngựa phun khói than, tro bay từ bờm, vết móng sắt in đất dọc đường (ửng than rồi nguội thành vết mực). params: lead,
 * size (px chiều ngang ngựa), exit (giây phi sau chạm).
 */
function steed(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.45), exit = num(ev, 'exit', 0.5);
  const c = ctx.caster, face = c.facing, H = c.height;
  const size = num(ev, 'size', H * 3.3);
  const ramp = rampOf(ev, 'ramp', R.sat);
  const x0 = c.root.x - face * size * 0.55;
  // Khói than tụ sau lưng lúc bóng hiện.
  for (let i = 0; i < 3; i++) smoke(v, base, x0 + rnd(-40, 40), c.root.y - H * rnd(0.3, 0.9), 150, 0.9, -face * 30, -40, i * 0.05);
  if (!v) {
    base.spawn(x0, c.root.y - H, { frame: 'dot', ramp, size: size * 0.6, dur: lead + exit, inten: 0.9, vx: face * 1200, fadeAt: 0.8 });
    return;
  }
  const pose = { anchorY: face > 0 ? 0.93 : 0.07, flipY: face < 0, rot: face > 0 ? 0 : Math.PI };
  // Bóng tối cùng hình nằm dưới (lớp mực) để bóng sắt đọc được trên nền sáng.
  const dark = v.spawn(x0, c.root.y, { frame: NGUA[0], ramp: R.ink, layer: 'ink', alpha: 0.55, size, dur: lead + exit, from: 0.85, to: 1, grow: 0.25, fadeIn: 0.14, fadeAt: 0.78, soft: 0.3, ...pose });
  const el = v.spawn(x0, c.root.y, { frame: NGUA[0], ramp, size, dur: lead + exit, inten: 1.7, inten2: 1.5, from: 0.85, to: 1, grow: 0.25, fadeIn: 0.14, fadeAt: 0.8, soft: 0.25, ...pose, nvx: -1.4 * face, nvy: 0.15, streak: 0.4 });
  const shadow = base.spawn(x0, c.root.y, { frame: 'puff', ramp: R.ink, alpha: 0.3, size: size * 0.75, flat: 0.2, dur: lead + exit, fadeIn: 0.1, fadeAt: 0.8, layer: 'ink' });
  if (!el) return;
  const fw = el.w1, fh = el.h1;
  // Mũi ngựa trong mảnh (phần ngang, phần dọc từ đỉnh).
  const MX = 0.9, MY = 0.5;
  let x = x0, y = c.root.y, smokeAcc = 0, hoofAcc = 0, hoofSide = 0, cross = false;
  timed(stage, lead, exit, (t, dt) => {
    if (!el.live) return false;
    const R0 = rowOf(ctx);
    const D = Math.max(80, Math.abs(R0.x - x0));
    const vmax = (D * 1.6) / lead;
    if (t < 0) {
      const u = (t + lead) / lead;
      x = x0 + face * D * Math.pow(u, 1.6);
      y = lerp(c.root.y, R0.mid, sineInOut(u));
    } else {
      x += face * vmax * dt;
      y = lerp(y, R0.mid, 0.1);
    }
    const ph = (t + lead) * 13;
    const bob = Math.abs(Math.sin(ph * Math.PI * 0.5)) * fh * 0.05;
    el.x = x; el.y = y - bob;
    setFrame(el, NGUA[Math.floor(ph) & 3]!);
    if (dark?.live) { dark.x = el.x + face * 4; dark.y = el.y + 3; setFrame(dark, NGUA[Math.floor(ph) & 3]!); }
    if (shadow?.live) { shadow.x = x; shadow.y = y; }
    const mx = x + face * (MX - 0.5) * fw, my = y - bob - (0.93 - MY) * fh;
    smokeAcc += dt;
    if (smokeAcc > 0.045) {
      smokeAcc = 0;
      smoke(v, base, mx, my, rnd(70, 110), rnd(0.5, 0.75), face * 120, -30, 0);
      base.spawn(x - face * fw * rnd(0.05, 0.35), y - fh * rnd(0.4, 0.75), { frame: 'dot', ramp: R.lua, size: rnd(10, 18), dur: rnd(0.4, 0.7), inten: 1.1, inten2: 0.4, fadeAt: 0.4, vx: -face * rnd(120, 280), vy: rnd(-120, -30), ay: 60, drag: 1.2 });
    }
    // Vết móng sắt: mỗi nhịp phi hai vết lệch nhau, ửng than rồi nguội.
    hoofAcc += dt;
    if (hoofAcc > 0.075) {
      hoofAcc = 0;
      hoofSide ^= 1;
      const hx = x - face * fw * rnd(0.05, 0.25), hy = y + (hoofSide ? 12 : -10);
      v.spawn(hx, hy, { frame: 'tgt_hoof', ramp: R.lua, size: 62, flat: FLAT, dur: 1.4, inten: 1.0, inten2: 0.25, from: 1.15, to: 1, grow: 0.15, fadeIn: 0.02, fadeAt: 0.4, soft: 0.3, rot: face > 0 ? Math.PI / 2 : -Math.PI / 2, layer: 'ground' });
      base.spawn(hx, hy, { frame: 'puff', ramp: R.ink, size: 58, flat: FLAT, dur: 1.6, alpha: 0.32, from: 0.8, to: 1, fadeIn: 0.05, fadeAt: 0.55, layer: 'ink' });
      base.spawn(hx, hy, { frame: 'puff', ramp: R.khoi, size: 70, flat: 0.5, dur: 0.5, inten: 0.6, inten2: 0.2, from: 0.4, to: 1.2, fadeAt: 0.3, vy: -20, layer: 'glow' });
    }
    if (!cross && t >= 0) {
      cross = true;
      base.spawn(R0.x, R0.mid, { frame: 'ring', ramp, size: (R0.bot - R0.top) + 280, flat: FLAT, dur: 0.6, inten: 1.0, inten2: 0.4, from: 0.3, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.35, layer: 'ground' });
    }
  });
}

/** Cuộn khói than: lớp khói add xám tro và lớp mực tối dưới để đọc được trên nền sáng. */
function smoke(v: V2Fx | null, base: V2Fx, x: number, y: number, size: number, dur: number, vx: number, vy: number, delay: number) {
  const o = { size, dur, delay, from: 0.45, to: 1.25, grow: 0.7, fadeIn: 0.06, fadeAt: 0.4, soft: 0.4, vx, vy, drag: 1.4, rot: rnd(-0.4, 0.4), spin: rnd(-0.5, 0.5), nvy: -0.6 };
  if (v) v.spawn(x, y, { frame: 'tgt_smoke', ramp: R.khoi, inten: 0.7, inten2: 0.3, ...o });
  else base.spawn(x, y, { frame: 'puff', ramp: R.khoi, inten: 0.6, inten2: 0.25, ...o });
  base.spawn(x, y, { frame: 'puff', ramp: R.ink, alpha: 0.16, layer: 'ink', ...o });
}

/**
 * Lửa xỉn cháy dọc hàng (fx rowfire, at caster): lúc ngựa qua hàng, mỗi người trúng một lưỡi lửa than (mảnh skin) bốc lên, khói
 * tro cuộn, lửa nhỏ cháy âm ỉ suốt thời gian thiêu đốt. params: hold (giây cháy âm ỉ).
 */
function rowFire(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const hold = num(ev, 'hold', 2.2), ramp = rampOf(ev, 'ramp', R.lua);
  const R0 = rowOf(ctx);
  for (const u of live(ctx.targets)) {
    const d = clamp((u.root.y - R0.top) / Math.max(1, R0.bot - R0.top), 0, 1) * 0.08;
    if (v) v.spawn(u.root.x, u.root.y + 6, { frame: 'tgt_flame', ramp, size: 150, dur: 0.9, delay: d, inten: 0.95, inten2: 0.5, from: 0.4, to: 1.1, grow: 0.4, anchorY: 0.92, fadeIn: 0.05, fadeAt: 0.45, soft: 0.35, nvy: 1.4, ns: 0.8, streak: 0.3 });
    base.flames(u.root.x, u.root.y, { count: 5, radius: 34, height: 70, dur: hold, life: 0.6, ramp, inten: 0.8, delay: 0.2 + d });
    smoke(v, base, u.root.x + rnd(-20, 20), u.root.y - u.height * 0.6, 120, 0.9, 0, -60, 0.1 + d);
    inkAt(base, u.root.x, u.root.y, 130, 1.4, 0.26, d);
  }
}

/** Nạp sẵn atlas khi trận có đơn vị mặc skin này (custom/index.ts SKIN_FX_PRELOAD, BattleView gọi lúc dựng sân). */
export const SKIN_FX_PRELOAD = ensureAtlas;

export const SKIN_FX: Record<string, CustomFx> = {
  [`x_skin_${ID}_swing`]: swing,
  [`x_skin_${ID}_whip`]: whip,
  [`x_skin_${ID}_clump`]: clump,
  [`x_skin_${ID}_clumphit`]: clumpHit,
  [`x_skin_${ID}_leaffall`]: leafFall,
  [`x_skin_${ID}_steed`]: steed,
  [`x_skin_${ID}_rowfire`]: rowFire
};
