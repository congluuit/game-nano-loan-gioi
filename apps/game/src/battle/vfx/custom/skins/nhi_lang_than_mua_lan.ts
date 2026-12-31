// Hiệu ứng riêng của trang phục nhi_lang_than_mua_lan, Nhị Lang Thần Múa Lân (mục
// trang phục). Tên x_skin_nhi_lang_than_mua_lan_<tên>, gọi từ timeline ở battle/vfx/skills/skins/nhi_lang_than_mua_lan.json. Cùng
// anim, mốc chạm với chiêu gốc (nlt_basic, nlt_ult, nlt_tc), chỉ khác hình:
//   đòn thường  Hao Thiên Khuyển đội đầu lân phi từ chân chủ tới mục tiêu đúng thời gian bay của sim (chuỗi 3 khung phi lật
//               theo quãng chạy), tới nơi vồ đớp, ba vệt cào và giấy hoa bung;
//   tuyệt kỹ    trống chầu hiện cạnh Nhị Lang Thần đánh ba nhịp lấy đà, đầu lân khổng lồ (4 khung: ngậm, chớp mắt, há, đớp)
//               kéo thân vải lân bay tới cột địch, há miệng đúng nhịp, đớp ở mốc chạm rồi lắc đầu đớp thêm hai nhịp theo hai
//               lần trúng phụ của chiêu gốc, lui về và tan;
//   Siêu Việt   hai câu đối đỏ rơi từ trời cắm hai bên cụm địch, dây pháo nổ lách tách từ dưới lên, câu đối mở cuộn (3 khung),
//               mốc chạm cả hai nổ thành giấy hoa mai, mưa hoa trùm cả đội địch.
// Texture: sheet trắng xám nền đen ở art/vfx/skins/nhi_lang_than_mua_lan/, đóng bằng build.py cùng thư mục
// thành atlas riêng public/vfx/skins/nhi_lang_than_mua_lan/atlas.webp (R cường độ, G hình), tô dải màu lúc chạy. Phần sáng ghi
// vào lưới chung của sân (FxStage.v2With, không thêm draw call); vật thể (đầu lân, trống, thân vải, câu đối, dây pháo, giấy hoa)
// là lưới blend thường riêng trên lớp top để đỏ trầm, đồng xỉn đọc được trên nền sáng, thêm 1 draw call lúc có vật. Atlas nạp
// lười ở lần gọi đầu (trận không ai mặc skin thì không tải) hoặc lúc dựng sân qua SKIN_FX_PRELOAD.
import type { CastCtx, FxPoint, FxStage } from '../../FxStage';
import type { FxEvent } from '../../types';
import type { CustomFx } from '../types';
import type { UnitView } from '../../../UnitView';
import { expoOut, sineInOut, V2Fx } from '../../material/V2Fx';
import { VfxBatch } from '../../material/VfxBatch';
import type { V2Tex } from '../../material/tex';
import { registerRamp } from '../../material/ramps';
import { atlasPack } from '../../packs';
import type { V2Atlas } from '../../packs';

const ID = 'nhi_lang_than_mua_lan';

// Dải màu (mốc 0 đen cho lớp add; hạ bão hòa, đồng xỉn không vàng chanh)
// sk_nll_lan: linh thể đỏ trầm sang ngà (chó, ánh đớp); sk_nll_kim: đồng xỉn ngà (ánh trống, pháo, viền giấy); sk_nll_mat: vật
// thể blend thường (đầu lân, trống, thân vải, dây pháo), mốc thấp gần mực để nét trong đọc như nét vẽ; skin_giaydo: giấy đỏ câu
// đối, giấy hoa, cùng tên cùng mốc với lu_bo_chu_re.ts (chỉ chiếm một chỗ trong texture dải).
registerRamp('sk_nll_lan', [[0, 0x000000], [0.2, 0x2a0c08], [0.45, 0x8a2a1c], [0.7, 0xc87a4a], [0.88, 0xe8c896], [1, 0xfaf0dc]]);
registerRamp('sk_nll_kim', [[0, 0x000000], [0.2, 0x2a1a08], [0.45, 0x86602e], [0.7, 0xc4a066], [0.88, 0xe8d6aa], [1, 0xfbf6e8]]);
registerRamp('sk_nll_mat', [[0, 0x1a0a08], [0.28, 0x5a1810], [0.52, 0xa43a24], [0.72, 0xd09656], [0.88, 0xecd6a6], [1, 0xfaf2e0]]);
registerRamp('skin_giaydo', [[0, 0x140806], [0.25, 0x3a0c08], [0.45, 0x86211a], [0.75, 0xb4402e], [1, 0xd0785e]]);

// Atlas riêng (nạp lười)

let atlas: V2Atlas | null = null;
// Gói nạp theo trận (vfx/packs.ts, chủ là id skin trong packOwners.ts): preloadHeroes nạp sẵn khi đội hình có người mặc skin.
const pack = atlasPack(`/vfx/skins/${ID}/atlas`, a => { atlas = a; });
function ensureAtlas() {
  void pack.ensure();
}

interface Sys { fx: V2Fx; mat: V2Fx; run: boolean }
const perStage = new WeakMap<FxStage, Sys>();

/** Hai hệ của atlas skin trên sân này (tạo lười): fx ghi vào lưới chung, mat là lưới blend thường trên lớp top. */
function sys(stage: FxStage): Sys | null {
  const base = stage.v2;
  ensureAtlas();
  if (!base || !atlas) return null;
  let s = perStage.get(stage);
  if (!s) {
    const tex = { main: atlas.main, noise: base.tex.noise, ramp: base.tex.ramp, frames: atlas.frames, meta: {} } as unknown as V2Tex;
    const fx = stage.v2With(tex, 160);
    const top = new VfxBatch(tex, 'normal', 1536);
    stage.top.addChild(top.mesh);
    s = { fx, mat: new V2Fx(tex, null, null, null, 160, { ink: top, ground: top, glow: top }), run: false };
    perStage.set(stage, s);
  }
  const st = s;
  if (!st.run) {
    st.run = true;
    stage.addUpdater(dt => { st.fx.update(dt); st.mat.update(dt); return st.fx.count + st.mat.count > 0; },
      () => { st.run = false; st.fx.clear(); st.mat.clear(); });
  }
  return st;
}

// Tiện ích

type El = NonNullable<ReturnType<V2Fx['spawn']>>;
interface Pt { x: number; y: number }

const num = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'number' ? v : d; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const backOut = (x: number) => { const c = 1.9, k = clamp(x, 0, 1) - 1; return 1 + (c + 1) * k * k * k + c * k * k; };
const live = (list: UnitView[]) => list.filter(u => u.alive);
const TAU = Math.PI * 2;

function setFrame(el: El | null | undefined, name: string) {
  const f = atlas?.frames[name];
  if (el && f && el.frame !== f) el.frame = f;
}

/** Đặt cỡ theo cỡ gốc nhân k (bỏ pha bung). */
function sizeTo(el: El, base: { w: number; h: number }, k: number, ky = k) { el.w0 = el.w1 = base.w * k; el.h0 = el.h1 = base.h * ky; }

/** Chạy fn mỗi khung theo thời gian chiêu: t (giây so với mốc chạm), bắt đầu ở -lead, dừng khi vượt end hoặc fn trả false. */
function timed(stage: FxStage, lead: number, end: number, fn: (t: number, dt: number) => boolean | void) {
  let t = -lead;
  stage.addUpdater(dt => { t += dt; if (t > end) return false; return fn(t, dt) !== false; });
}

/** Hẹn fn sau d giây. */
function later(stage: FxStage, d: number, fn: () => void) {
  if (d <= 0) { fn(); return; }
  let t = 0;
  stage.addUpdater(dt => { t += dt; if (t >= d) { fn(); return false; } return true; });
}

function centroid(list: UnitView[]): (Pt & { feet: number }) | null {
  const l = live(list);
  if (!l.length) return null;
  let x = 0, y = 0, f = 0;
  for (const u of l) { const c = u.center(); x += c.x; y += c.y; f += u.root.y; }
  return { x: x / l.length, y: y / l.length, feet: f / l.length };
}

/** Xoay, lật cho mảnh vẽ nhìn sang phải đi theo hướng dir (1 phải, -1 trái). */
function face(el: El, dir: number, tilt = 0) {
  el.rot = dir > 0 ? tilt : Math.PI - tilt;
  el.flipY = dir < 0;
}

/** Vết mực mờ dưới đất (đọc được trên nền Sơn Thủy sáng). */
function inkAt(base: V2Fx, x: number, y: number, size: number, dur: number, alpha = 0.24, delay = 0) {
  base.spawn(x, y, { frame: 'puff', ramp: 'ink', size, flat: 0.4, dur, delay, alpha, layer: 'ink', from: 0.6, to: 1.05, fadeIn: 0.1, fadeAt: 0.5 });
}

/**
 * Giấy hoa (mẩu giấy đỏ, cánh mai) bung từ một điểm, bay lên rồi rơi chao như tờ giấy, chạm đất nằm im rồi phai. Lưới blend
 * thường. o.flowers: tỉ lệ cánh mai trong số mẩu.
 */
function confetti(stage: FxStage, mat: V2Fx, x: number, y: number, feet: number,
  o: { count: number; speed: [number, number]; up?: number; spread?: number; angle?: number; size?: number; delay?: number; life?: number; flowers?: number }) {
  const bits: Array<{ e: El; w: number; ph: number; rate: number; sway: number; land: number }> = [];
  const hasConf = !!atlas?.frames.nll_conf0, hasPetal = !!atlas?.frames.nll_petal0;
  for (let i = 0; i < o.count; i++) {
    const a = (o.angle ?? -Math.PI / 2) + rnd(-1, 1) * (o.spread ?? 1.6);
    const sp = rnd(o.speed[0], o.speed[1]);
    const flower = Math.random() < (o.flowers ?? 0.4);
    const frame = flower ? (hasPetal && i % 3 ? `nll_petal${i % 6}` : 'nll_flower') : hasConf ? `nll_conf${i % 6}` : 'nll_flower';
    const e = mat.spawn(x + rnd(-10, 10), y + rnd(-8, 8), {
      frame, ramp: flower ? 'sk_nll_mat' : 'skin_giaydo', size: (o.size ?? 26) * rnd(0.7, 1.25) * (flower ? 1.1 : 1), dur: (o.life ?? 1.5) * rnd(0.8, 1.15),
      delay: (o.delay ?? 0) + rnd(0, 0.05), inten: flower ? rnd(0.95, 1.1) : rnd(1.1, 1.4), inten2: flower ? 0.9 : 1.0,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up ?? 0), ay: 820, drag: 2.6,
      rot: rnd(0, TAU), spin: rnd(-9, 9), from: 0.6, to: 1, grow: 0.15, fadeIn: 0.03, fadeAt: 0.7, soft: 0.25, layer: 'ink', nvx: 0.1, nvy: 0.1
    });
    if (e) bits.push({ e, w: e.w1, ph: rnd(0, TAU), rate: rnd(8, 16), sway: rnd(30, 70), land: feet + rnd(-14, 18) });
  }
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    let any = false;
    for (const b of bits) {
      const e = b.e;
      if (!e.live) continue;
      any = true;
      if (e.delay > 0) continue;
      if (e.y >= b.land && e.vy > 0) { e.y = b.land; e.vy = 0; e.vx *= 0.5; e.ay = 0; e.spin *= 0.2; b.rate *= 0.15; }
      else if (e.vy > 40) { e.vx += Math.sin(t * 7 + b.ph) * b.sway * dt * 6; e.vy = Math.min(e.vy, 210); }
      e.w1 = b.w * Math.max(0.15, Math.abs(Math.cos(b.ph + t * b.rate)));
    }
    return any;
  });
}

/** Pháo nổ một tiếng: chớp đồng, tia, vài mẩu giấy đỏ. */
function pop(stage: FxStage, s: Sys, x: number, y: number, feet: number, size = 110, delay = 0, bits = 3) {
  const base = stage.v2;
  if (!base) return;
  base.spawn(x, y, { frame: 'dot', ramp: 'sk_nll_kim', size, dur: 0.18, delay, inten: 1.15, inten2: 0.4, from: 0.3, to: 1.1, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
  base.spawn(x, y, { frame: 'st_star', ramp: 'sk_nll_kim', size: size * 0.9, dur: 0.16, delay, inten: 1.1, inten2: 0.3, from: 0.4, to: 1.1, rot: rnd(0, TAU), fadeIn: 0.01, fadeAt: 0.2 });
  if (bits > 0) later(stage, delay, () => confetti(stage, s.mat, x, y, feet, { count: bits, speed: [160, 340], up: 80, spread: 2.4, size: 22, life: 1.0, flowers: 0.2 }));
}

// Đòn thường: Hao Thiên Khuyển đội đầu lân

const DOG = ['nll_dog0', 'nll_dog1', 'nll_dog2', 'nll_dog1'];

/** Chó đang chạy theo mục tiêu: impact của đạn (doghit) gọi để chó vồ ngay nếu đạn sim tới trước (Lab, Xem thử bay cố định 0,3 giây). */
const running = new Map<UnitView, () => void>();

/**
 * Chó đội đầu lân (fx dog, đặt ở muzzle của đạn, at weapon): hiện ở chân trước Nhị Lang Thần, phi sát đất tới mục tiêu theo tốc
 * độ đạn của sim (950 px/giây, nên trận thật tới đúng lúc impact), khung phi lật theo quãng chạy (mỗi khung một sải), nảy theo
 * nhịp vó, bóng mực dưới chân; impact tới trước thì chó phóng nốt quãng còn lại trong 0,07 giây; tới nơi đổi sang khung vồ, chồm
 * lên rồi tan. params: size (dài thân theo chiều cao tướng).
 */
function dog(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!base) return;
  const c = ctx.caster, u = ctx.targets[0] ?? null;
  const dir0 = u ? (u.root.x >= c.root.x ? 1 : -1) : c.facing >= 0 ? 1 : -1;
  const flight = u ? Math.max(0.05, Math.hypot(u.root.x - c.root.x, u.root.y - c.root.y) / 950) : 0.3;
  const W = c.height * num(ev, 'size', 1.5);
  const start = { x: c.root.x + dir0 * c.height * 0.25, y: c.root.y + 2 };
  if (!s) {
    base.spawn(start.x, start.y - 30, { frame: 'dot', ramp: 'sk_nll_lan', size: 70, dur: flight, inten: 1.2, vx: dir0 * 600, fadeAt: 0.8 });
    return;
  }
  const opts = { size: W, dur: 9, from: 1, to: 1, grow: 0.01, fadeIn: 0.01, fadeAt: 0.99, soft: 0.25 } as const;
  const shadow = s.fx.spawn(start.x, start.y, { ...opts, frame: DOG[0], ramp: 'ink', alpha: 0.38, layer: 'ink', anchorY: 0.95 });
  const body = s.fx.spawn(start.x, start.y, { ...opts, frame: DOG[0], ramp: 'sk_nll_lan', inten: 1.5, inten2: 1.4, anchorY: 0.95, nvx: -0.8 });
  // Lớp vẽ blend thường đỏ trầm mờ dưới lớp sáng để chó đọc được trên nền sân sáng.
  const paint = s.mat.spawn(start.x, start.y, { ...opts, frame: DOG[0], ramp: 'sk_nll_mat', inten: 1.1, inten2: 1.0, alpha: 0.6, layer: 'ink', anchorY: 0.95 });
  const els = [shadow, paint, body].filter((e): e is El => !!e);
  const bw = body ? { w: body.w1, h: body.h1 } : { w: W, h: W * 0.5 };
  let t = 0, q = 0, rate = 1 / flight, dist = 0, acc = 0, pounce = -1;
  let last = { ...start };
  const stride = Math.max(40, W * 0.3);
  if (u) running.set(u, () => { if (q < 1) rate = Math.max(rate, (1 - q) / 0.07); });
  const finish = () => { if (u && running.get(u)) running.delete(u); for (const e of els) e.live = false; };
  stage.addUpdater(dt => {
    t += dt;
    if (!els.some(e => e.live)) { finish(); return false; }
    const end = u ? { x: u.root.x - dir0 * u.height * 0.3, y: u.root.y + 2 } : { x: start.x + dir0 * 300, y: start.y };
    let x: number, y: number, frame: string, alpha = Math.min(1, t / 0.06);
    if (q < 1) {
      q = Math.min(1, q + rate * dt);
      x = lerp(start.x, end.x, q);
      y = lerp(start.y, end.y, q) - Math.abs(Math.sin(dist / stride * Math.PI)) * W * 0.05;
      dist += Math.hypot(x - last.x, y - last.y);
      frame = DOG[Math.floor(dist / stride) & 3]!;
    } else {
      // Vồ: khung há miệng, lao thêm một đoạn ngắn và chồm lên, rồi tan.
      if (pounce < 0) {
        pounce = t;
        if (u) running.delete(u);
        base.spawn(end.x + dir0 * W * 0.15, end.y - (u?.height ?? 100) * 0.5, { frame: 'dot', ramp: 'sk_nll_lan', size: W * 0.6, dur: 0.18, inten: 1.2, inten2: 0.4, from: 0.4, to: 1.1, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
      }
      const k = Math.min(1, (t - pounce) / 0.24);
      x = end.x + dir0 * k * W * 0.3; y = end.y - Math.sin(k * Math.PI) * W * 0.14;
      frame = 'nll_pounce';
      alpha = 1 - Math.max(0, (k - 0.55) / 0.45);
      if (k >= 1) { finish(); return false; }
    }
    last = { x, y };
    for (const e of els) {
      e.x = x + (e === shadow ? dir0 * 4 : 0); e.y = y + (e === shadow ? 5 : 0);
      setFrame(e, frame);
      // Khung vồ cắt hộp riêng: giữ chiều ngang theo thân chó.
      if (frame === 'nll_pounce') { const f = atlas!.frames.nll_pounce!; sizeTo(e, { w: bw.w, h: bw.w * f.h / f.w }, 1.05); }
      else sizeTo(e, bw, 1);
      face(e, dir0);
      e.alpha = alpha * (e === shadow ? 0.38 : e === paint ? 0.6 : 1);
    }
    acc += dt;
    if (acc > 0.035 && q < 1) {
      acc = 0;
      base.spawn(x - dir0 * W * 0.35, y - W * 0.2, { frame: 'dot', ramp: 'sk_nll_lan', size: rnd(16, 26), dur: rnd(0.25, 0.4), inten: 1.1, inten2: 0.5, from: 1, to: 0.4, fadeIn: 0.05, fadeAt: 0.35, soft: 0.3, vx: -dir0 * 60, vy: -40, drag: 1.5 });
      stage.dust.burst(x - dir0 * W * 0.25, y - 2, { count: 1, frame: 'dust', color: 0x6e5a50, alpha: 0.45, speed: [30, 90], life: [0.25, 0.45], angle: dir0 > 0 ? Math.PI : 0, spread: 1, flat: 0.4, gravity: -30, drag: 3, size: 0.5, size2: 1.3, priority: 0 });
    }
    return true;
  });
}

/** Chạm đòn thường (fx doghit, impact của đạn, at target): ba vệt cào chéo, ánh đớp, giấy hoa bung, vòng nhỏ dưới chân. */
function dogHit(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 130);
  const dir = ctx.dirX >= 0 ? 1 : -1;
  if (p.unit) running.get(p.unit)?.();
  if (s) {
    const cl = s.fx.spawn(p.x, p.y - 6, { frame: 'nll_claw', ramp: 'sk_nll_kim', size, dur: 0.34, inten: 1.3, inten2: 0.6, from: 0.7, to: 1.08, grow: 0.25, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, nvx: -2, streak: 0.6 });
    if (cl) face(cl, dir, -0.35);
    confetti(stage, s.mat, p.x, p.y - 10, p.feet, { count: 7, speed: [180, 420], up: 120, spread: 1.8, size: 24, life: 1.2, flowers: 0.45 });
  }
  base.spawn(p.x, p.y, { frame: 'dot', ramp: 'sk_nll_lan', size: size * 1.1, dur: 0.22, inten: 1.1, inten2: 0.4, from: 0.4, to: 1.15, grow: 0.3, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
  base.spawn(p.x, p.feet, { frame: 'ring', ramp: 'sk_nll_kim', size: 140, flat: 0.42, dur: 0.4, inten: 0.9, inten2: 0.35, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
  inkAt(base, p.x, p.feet, 110, 0.6, 0.2);
}

// Tuyệt kỹ: trống chầu và đầu lân khổng lồ

/** Nhịp trống lấy đà (giây so với mốc chạm). Mốc chạm là tiếng trống thứ tư đi cùng cú đớp. */
const DRUM = [-0.4, -0.27, -0.14, 0];
/** Hai lần trúng phụ của chiêu gốc nlt_ult (hit ở 0,2 và 0,4): đầu lân đớp thêm hai nhịp. */
const CHOMPS = [0.2, 0.4];

/**
 * Trống chầu (fx drum, at caster, t = -lead): mặt trống hiện cạnh Nhị Lang Thần phía sau lưng, mỗi nhịp trống nảy to (backOut),
 * vòng sóng trống lan ra, vòng chấn dưới chân; tan sau cú đớp. params: lead, size.
 */
function drum(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!base) return;
  const c = ctx.caster, dir = c.facing >= 0 ? 1 : -1;
  const lead = num(ev, 'lead', 0.42), size = num(ev, 'size', c.height * 0.75);
  const pos = () => ({ x: c.root.x - dir * c.height * 0.55, y: c.root.y - c.height * 0.95 });
  const p0 = pos();
  const el = s?.fx.spawn(p0.x, p0.y, { frame: 'nll_drum', ramp: 'sk_nll_kim', size, dur: lead + 0.75, inten: 1.05, inten2: 0.9, from: 0.4, to: 1, grow: 0.25, fadeIn: 0.1, fadeAt: 0.75, soft: 0.25 }) ?? null;
  const b = el ? { w: el.w1, h: el.h1 } : null;
  let beat = 0;
  timed(stage, lead, 0.75, t => {
    const q = pos();
    while (beat < DRUM.length && t >= DRUM[beat]!) {
      const big = beat === DRUM.length - 1;
      const bt = DRUM[beat]!;
      beat++;
      if (el && b) {
        let tt = 0;
        stage.addUpdater(dt => { tt += dt; if (!el.live) return false; const k = 1 + (big ? 0.28 : 0.18) * Math.sin(Math.min(1, tt / 0.16) * Math.PI) * (1 - tt * 2); sizeTo(el, b, Math.max(1, k)); return tt < 0.16; });
      }
      base.spawn(q.x, q.y, { frame: 'ring', ramp: 'sk_nll_kim', size: size * (big ? 2.4 : 1.7), dur: 0.35, inten: 1.0, inten2: 0.3, from: 0.45, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.25, soft: 0.35 });
      base.spawn(q.x, q.y, { frame: 'dot', ramp: 'sk_nll_kim', size: size * 0.9, dur: 0.14, inten: 0.9, inten2: 0.3, from: 0.6, to: 1.1, fadeIn: 0.01, fadeAt: 0.2, soft: 0.45 });
      base.spawn(c.root.x, c.root.y, { frame: 'ring', ramp: 'sk_nll_lan', size: big ? 260 : 170, flat: 0.42, dur: 0.4, inten: 0.85, inten2: 0.3, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
      if (s && bt < 0) {
        // Dùi trống: một vệt chéo nhỏ quất vào mặt trống.
        const st = s.fx.spawn(q.x + dir * size * 0.3, q.y - size * 0.3, { frame: 'nll_claw', ramp: 'sk_nll_kim', size: size * 0.55, dur: 0.14, inten: 1.0, inten2: 0.4, from: 0.8, to: 1, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3 });
        if (st) face(st, -dir, 0.6);
      }
    }
    if (el?.live) { el.x = q.x; el.y = q.y + Math.sin((t + lead) * 20) * 1.5; }
  });
}

/**
 * Đầu lân khổng lồ (fx lion, at casterCenter, t = -lead): hiện sau lưng trên đầu Nhị Lang Thần (ngậm cười, chớp mắt một nhịp),
 * nhịp trống thứ ba thì há miệng lao tới cụm địch kéo theo thân vải lân gợn sóng, đớp đúng mốc chạm (khung đớp, lắc đầu, rung),
 * há rồi đớp thêm hai nhịp ở hai lần trúng phụ, lui lên và tan. Vẽ bằng lưới blend thường (đỏ trầm, đồng xỉn) với quầng linh thể
 * cộng sáng bên dưới và bóng mực dưới đất. params: lead, size (theo chiều cao tướng).
 */
function lion(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!base) return;
  const c = ctx.caster, dir = c.facing >= 0 ? 1 : -1;
  const lead = num(ev, 'lead', 0.42);
  const S = c.height * num(ev, 'size', 2.0);
  const home = () => { const cc = c.center(); return { x: cc.x - dir * c.height * 0.2, y: cc.y - c.height * 0.95 }; };
  const goal = () => { const m = centroid(ctx.targets); return m ? { x: m.x - dir * S * 0.1, y: m.y - S * 0.28 } : { x: c.root.x + dir * 380, y: c.root.y - c.height }; };
  if (!s) {
    const h = home();
    base.spawn(h.x, h.y, { frame: 'dot', ramp: 'sk_nll_lan', size: S * 0.6, dur: lead + 0.4, inten: 1.1, fadeIn: 0.2, fadeAt: 0.7 });
    return;
  }
  const h0 = home();
  const dur = lead + 0.95;
  const common = { size: S, dur, from: 1, to: 1, grow: 0.01, fadeIn: 0.12, fadeAt: 0.85, soft: 0.28 } as const;
  const cloth = s.mat.spawn(h0.x, h0.y, { ...common, frame: 'nll_cloth', ramp: 'sk_nll_mat', size: S * 0.8, inten: 1.1, inten2: 1.0, alpha: 0.88, layer: 'ink' });
  const aura = s.fx.spawn(h0.x, h0.y, { ...common, frame: 'nll_lan0', ramp: 'sk_nll_lan', size: S * 1.12, inten: 0.75, inten2: 0.6, nvx: -0.6 });
  const head = s.mat.spawn(h0.x, h0.y, { ...common, frame: 'nll_lan0', ramp: 'sk_nll_mat', inten: 1.15, inten2: 1.05, alpha: 0.95, layer: 'glow' });
  const shadow = base.spawn(h0.x, c.root.y, { ...common, frame: 'puff', ramp: 'ink', size: S * 0.9, flat: 0.35, alpha: 0.26, layer: 'ink' });
  const hb = head ? { w: head.w1, h: head.h1 } : { w: S, h: S };
  const cb = cloth ? { w: cloth.w1, h: cloth.h1 } : { w: S, h: S * 0.4 };
  let chomp = 0, acc = 0;
  let pos = { ...h0 };
  timed(stage, lead, 0.95, (t, dt) => {
    if (!head?.live) return false;
    const hm = home(), g = goal();
    // Đường đi: lơ lửng sau lưng tới nhịp trống thứ ba, lao tới cụm địch tới mốc chạm, giữ, rồi lui lên.
    let target: Pt, k = 1, frame = 'nll_lan0', tilt = 0;
    if (t < -0.16) {
      target = { x: hm.x, y: hm.y - Math.sin((t + lead) * 9) * 6 };
      k = 0.55 + 0.25 * expoOut((t + lead) / Math.max(0.05, lead - 0.16));
      if (t > -0.31 && t < -0.24) frame = 'nll_lan3';
    } else if (t < 0) {
      const q = sineInOut((t + 0.16) / 0.16);
      target = { x: lerp(hm.x, g.x, q), y: lerp(hm.y, g.y, q) - Math.sin(q * Math.PI) * 40 };
      k = 0.8 + 0.22 * q; frame = 'nll_lan1'; tilt = -0.12 * (1 - q);
    } else if (t < 0.62) {
      target = g; k = 1.02;
      frame = 'nll_lan2';
      // Lắc đầu sau mỗi cú đớp; trước mỗi cú đớp phụ há ra một chút.
      for (const ct of CHOMPS) if (t > ct - 0.09 && t < ct) frame = 'nll_lan1';
      tilt = Math.sin(t * 38) * 0.08 * Math.exp(-((t % 0.2) * 10));
    } else {
      const q = (t - 0.62) / 0.33;
      target = { x: lerp(g.x, hm.x, q * 0.5), y: lerp(g.y, hm.y - 60, q) };
      k = 1.02 - 0.25 * q; frame = q < 0.4 ? 'nll_lan3' : 'nll_lan0';
    }
    pos = { x: lerp(pos.x, target.x, Math.min(1, dt * (t < 0 && t > -0.16 ? 40 : 18))), y: lerp(pos.y, target.y, Math.min(1, dt * (t < 0 && t > -0.16 ? 40 : 18))) };
    // Cú đớp ở mốc chạm và hai cú phụ: nảy cỡ, rung.
    while (chomp <= CHOMPS.length && t >= (chomp === 0 ? 0 : CHOMPS[chomp - 1]!)) {
      const at = chomp === 0 ? 0 : CHOMPS[chomp - 1]!;
      chomp++;
      const m = centroid(ctx.targets);
      if (m) {
        base.spawn(m.x, m.y, { frame: 'dot', ramp: 'sk_nll_lan', size: S * 0.75, dur: 0.22, inten: 1.15, inten2: 0.4, from: 0.4, to: 1.15, grow: 0.3, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
        if (at > 0) confetti(stage, s.mat, m.x, m.y - 20, m.feet, { count: 6, speed: [200, 420], up: 160, spread: 2.2, size: 26, life: 1.1, flowers: 0.5 });
      }
    }
    const sinceChomp = Math.min(...[0, ...CHOMPS].map(ct => (t >= ct ? t - ct : 9)));
    const punch = sinceChomp < 0.14 ? 1 + 0.1 * Math.sin(sinceChomp / 0.14 * Math.PI) : 1;
    for (const e of [head, aura]) {
      if (!e?.live) continue;
      setFrame(e, frame);
      e.x = pos.x; e.y = pos.y;
      sizeTo(e, hb, k * punch * (e === aura ? 1.1 : 1));
      face(e, dir, tilt);
    }
    if (cloth?.live) {
      // Thân vải sau gáy, gợn sóng theo thời gian, dài ra khi lao.
      const stretch = t > -0.16 && t < 0.05 ? 1.25 : 1;
      cloth.x = pos.x - dir * hb.w * k * 0.62; cloth.y = pos.y + hb.h * k * 0.12 + Math.sin((t + lead) * 12) * 6;
      sizeTo(cloth, cb, k * stretch, k * (1 + 0.08 * Math.sin((t + lead) * 16)));
      face(cloth, dir, Math.sin((t + lead) * 9) * 0.08);
    }
    if (shadow?.live) { shadow.x = pos.x; shadow.y = t >= 0 ? (centroid(ctx.targets)?.feet ?? c.root.y) : c.root.y; }
    acc += dt;
    if (acc > 0.05 && t > -0.2 && t < 0.5) {
      acc = 0;
      base.spawn(pos.x - dir * hb.w * k * 0.45 + rnd(-20, 20), pos.y + rnd(-hb.h * 0.3, hb.h * 0.3), { frame: 'dot', ramp: 'sk_nll_kim', size: rnd(16, 28), dur: rnd(0.3, 0.5), inten: 1.1, inten2: 0.5, from: 1, to: 0.4, fadeIn: 0.05, fadeAt: 0.35, soft: 0.3, vx: -dir * 90, vy: -30, drag: 1.5 });
    }
    return true;
  });
}

/**
 * Chạm tuyệt kỹ (fx lionhit, at targetsFeet): vòng trống lan dưới cụm địch, trên từng người ánh đớp, vệt răng (vệt cào) và
 * giấy hoa bung. params: size.
 */
function lionHit(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 320), dir = ctx.dirX >= 0 ? 1 : -1;
  if (s) s.fx.spawn(p.x, p.feet, { frame: 'nll_drum', ramp: 'sk_nll_kim', size: size * 0.9, flat: 0.42, dur: 0.8, inten: 0.85, inten2: 0.35, from: 0.4, to: 1.1, grow: 0.4, fadeIn: 0.02, fadeAt: 0.4, soft: 0.3, spin: 1.6 * dir, layer: 'ground' });
  base.spawn(p.x, p.feet, { frame: 'ring', ramp: 'sk_nll_lan', size, flat: 0.42, dur: 0.55, inten: 1.0, inten2: 0.4, from: 0.25, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
  inkAt(base, p.x, p.feet, size * 0.95, 1.0, 0.24);
  for (const [i, u] of live(ctx.targets).entries()) {
    const cc = u.center();
    if (s) {
      const cl = s.fx.spawn(cc.x, cc.y, { frame: 'nll_claw', ramp: 'sk_nll_kim', size: u.height * 1.1, dur: 0.36, delay: i * 0.03, inten: 1.25, inten2: 0.55, from: 0.7, to: 1.08, grow: 0.25, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, nvx: -2 });
      if (cl) face(cl, dir, 1.2);
      confetti(stage, s.mat, cc.x, cc.y - 10, u.root.y, { count: 6, speed: [180, 420], up: 140, spread: 2, size: 26, life: 1.3, flowers: 0.45, delay: i * 0.03 });
    }
  }
}

// Siêu Việt: câu đối cắm hai bên sân, nổ giấy hoa

const SCROLL = ['nll_scroll0', 'nll_scroll1', 'nll_scroll2'];

/**
 * Hai câu đối (fx couplets, at caster, t = -lead): rơi từ trời (cuộn chặt, rơi nhanh dần) cắm xuống hai bên cụm địch lệch nhịp,
 * bụi đất, vòng chấn, vết nứt mực; dây pháo treo cạnh nổ lách tách từ dưới lên; câu đối mở cuộn (3 khung) và đung đưa; mốc
 * chạm cả hai nổ thành giấy hoa mai, mưa hoa trùm mọi người trúng, giấy câu đối tan dần. params: lead, height (theo tướng).
 */
function couplets(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!base) return;
  const c = ctx.caster, dir = c.facing >= 0 ? 1 : -1;
  const lead = num(ev, 'lead', 0.4);
  const ts = live(ctx.targets);
  const H = c.height * num(ev, 'height', 2.6);
  // Hai bên cụm địch theo trục ngang màn hình; không có ai thì trước mặt.
  let x0 = c.root.x + dir * 260, x1 = c.root.x + dir * 520, feet = c.root.y;
  if (ts.length) {
    x0 = Math.min(...ts.map(u => u.root.x)); x1 = Math.max(...ts.map(u => u.root.x));
    feet = ts.reduce((a, u) => a + u.root.y, 0) / ts.length;
  }
  const margin = 95;
  const sides = [{ x: x0 - margin, land: -0.2 }, { x: x1 + margin, land: -0.12 }];
  if (!s) {
    for (const sd of sides) base.spawn(sd.x, feet - H * 0.5, { frame: 'dot', ramp: 'sk_nll_lan', size: 120, dur: lead + 0.3, delay: lead + sd.land, inten: 1.1, fadeAt: 0.6 });
    return;
  }
  // Ba khung cắt chung một hộp (đỉnh trục treo cùng chỗ): hộp kéo dọc cho câu đối dài và hẹp.
  const fr = atlas!.frames[SCROLL[2]!]!;
  const KX = 0.78, KY = 1.3;
  const W = H / KY * fr.w / fr.h * KX;
  const UNROLL = 0.12;
  for (const [i, sd] of sides.entries()) {
    const hang = lead + sd.land - UNROLL;
    const common = { size: H, dur: lead + 1.05, from: 1, to: 1, grow: 0.01, fadeIn: 0.05, fadeAt: 0.9, soft: 0.25, anchorY: 1 } as const;
    const glow = s.fx.spawn(sd.x, feet - 900, { ...common, frame: SCROLL[0], ramp: 'sk_nll_kim', inten: 0.5, inten2: 0.35, nvx: 0.2 });
    const paper = s.mat.spawn(sd.x, feet - 900, { ...common, frame: SCROLL[0], ramp: 'skin_giaydo', inten: 1.05, inten2: 1.0, layer: 'glow' });
    const crack = s.mat.spawn(sd.x, feet - 900, { ...common, frame: 'nll_crackers', ramp: 'sk_nll_mat', size: H * 0.45, inten: 1.0, inten2: 0.95, anchorY: 0, layer: 'glow' });
    const bw = H / KY * fr.w / fr.h;
    const cf = crack ? { w: crack.w1, h: crack.h1 } : null;
    let landed = false, popped = 0, gone = false;
    timed(stage, lead, 1.05, t => {
      const since = t - sd.land;
      let bottom: number, frame = SCROLL[0]!, sway = 0;
      if (t + lead < hang) {
        // Rơi cuộn chặt từ trời, chậm lại tới chỗ treo (trục trên cao ngang đầu cụm địch).
        const q = clamp((t + lead) / hang, 0, 1);
        bottom = lerp(feet - 900, feet + 6, 1 - (1 - q) * (1 - q) * (1 - q));
        sway = Math.sin((t + lead) * 14 + i) * 0.05;
      } else if (since < 0) {
        // Mở cuộn xuống: trục dưới lao xuống đất.
        bottom = feet + 6;
        frame = SCROLL[since < -UNROLL / 2 ? 1 : 2]!;
      } else {
        if (!landed) {
          landed = true;
          base.spawn(sd.x, feet, { frame: 'ring', ramp: 'sk_nll_kim', size: 240, flat: 0.42, dur: 0.45, inten: 1.0, inten2: 0.35, from: 0.3, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
          inkAt(base, sd.x, feet, 200, 1.4, 0.32);
          stage.dust.burst(sd.x, feet - 4, { count: 8, frame: 'dust', color: 0x6e5a50, alpha: 0.55, speed: [60, 200], life: [0.35, 0.6], angle: -Math.PI / 2, spread: 3, flat: 0.4, gravity: -20, drag: 3, size: 0.8, size2: 2, priority: 1 });
          base.spawn(sd.x, feet - 20, { frame: 'dot', ramp: 'sk_nll_kim', size: 170, dur: 0.2, inten: 1.0, inten2: 0.3, from: 0.4, to: 1.1, fadeIn: 0.01, fadeAt: 0.2, soft: 0.45 });
        }
        // Cắm xuống nảy nhẹ, đung đưa tắt dần.
        bottom = feet + 6 + Math.sin(Math.min(1, since / 0.1) * Math.PI) * 8;
        frame = SCROLL[2]!;
        sway = Math.sin(since * 16) * 0.05 * Math.exp(-since * 5);
        // Dây pháo nổ từ dưới lên tới mốc chạm.
        const n = Math.floor(clamp(since / Math.max(0.05, -sd.land), 0, 1) * 6);
        while (popped < n && crack && cf) {
          popped++;
          pop(stage, s, crack.x + rnd(-6, 6), crack.y + cf.h * (1 - popped / 7), feet, 90, 0, 2);
        }
      }
      for (const e of [glow, paper]) {
        if (!e?.live) continue;
        setFrame(e, frame);
        sizeTo(e, { w: bw, h: H / KY }, KX, KY);
        e.x = sd.x; e.y = bottom; e.rot = sway;
      }
      const topY = bottom - H;
      if (crack?.live && cf) { crack.x = sd.x + (i ? 1 : -1) * W * 0.62; crack.y = topY + H * 0.06; crack.rot = sway * 2 + Math.sin((t + lead) * 11) * 0.03; sizeTo(crack, cf, 1); }
      if (t >= 0 && !gone) {
        // Mốc chạm: câu đối nổ thành giấy hoa, giấy và dây pháo tan nhanh.
        gone = true;
        for (const e of [glow, paper, crack]) if (e?.live) { e.dur = e.t + 0.22; e.fadeAt = e.t / e.dur; }
      }
      return true;
    });
  }
  // Mốc chạm: hai chùm giấy hoa lớn ở hai câu đối, mưa hoa trên cả đội địch.
  later(stage, lead, () => {
    const st = sys(stage);
    if (!st) return;
    for (const [i, sd] of sides.entries()) {
      const cy = feet - H * 0.55;
      st.fx.spawn(sd.x, cy, { frame: 'nll_bloom', ramp: 'sk_nll_kim', size: H * 1.15, dur: 0.6, delay: i * 0.05, inten: 1.2, inten2: 0.45, from: 0.3, to: 1.15, grow: 0.3, fadeIn: 0.01, fadeAt: 0.4, soft: 0.3, rot: rnd(0, TAU), spin: 1.2 });
      st.mat.spawn(sd.x, cy, { frame: 'nll_bloom', ramp: 'skin_giaydo', size: H * 0.9, dur: 0.5, delay: i * 0.05, inten: 1.1, inten2: 0.9, alpha: 0.8, from: 0.3, to: 1.2, grow: 0.3, fadeIn: 0.01, fadeAt: 0.35, soft: 0.3, layer: 'ink' });
      confetti(stage, st.mat, sd.x, cy, feet, { count: 22, speed: [260, 640], up: 200, spread: 3.1, size: 30, life: 1.8, flowers: 0.55, delay: i * 0.05 });
    }
    const m = centroid(ctx.targets);
    if (m) {
      base.spawn(m.x, m.feet, { frame: 'ring', ramp: 'sk_nll_lan', size: Math.abs(x1 - x0) + 380, flat: 0.42, dur: 0.6, inten: 1.0, inten2: 0.4, from: 0.25, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
      st.fx.spawn(m.x, m.feet, { frame: 'nll_flower', ramp: 'sk_nll_kim', size: Math.abs(x1 - x0) + 260, flat: 0.42, dur: 1.1, inten: 0.8, inten2: 0.3, from: 0.4, to: 1.05, grow: 0.4, fadeIn: 0.02, fadeAt: 0.45, soft: 0.3, spin: 1.8 * dir, layer: 'ground' });
    }
    // Mưa hoa: cánh mai rơi chao từ trên cao xuống khắp cụm địch.
    const span = Math.max(220, Math.abs(x1 - x0) + 160);
    const cx = (x0 + x1) / 2;
    for (let k = 0; k < 4; k++) {
      later(stage, 0.08 + k * 0.12, () => {
        const st2 = sys(stage);
        if (st2) confetti(stage, st2.mat, cx + rnd(-span / 2, span / 2), feet - H * 1.1, feet, { count: 7, speed: [40, 140], up: 0, angle: Math.PI / 2, spread: 1.2, size: 30, life: 1.6, flowers: 0.85 });
      });
    }
    for (const [i, u] of live(ctx.targets).entries()) {
      const cc = u.center();
      st.fx.spawn(cc.x, cc.y, { frame: 'nll_bloom', ramp: 'sk_nll_kim', size: u.height * 1.3, dur: 0.45, delay: 0.04 + i * 0.03, inten: 1.1, inten2: 0.4, from: 0.3, to: 1.1, grow: 0.3, fadeIn: 0.01, fadeAt: 0.35, soft: 0.3, rot: rnd(0, TAU) });
      pop(stage, st, cc.x + rnd(-20, 20), cc.y - u.height * 0.2, u.root.y, 120, 0.06 + i * 0.04, 4);
    }
  });
}

/** Nạp sẵn atlas khi trận có đơn vị mặc skin này (custom/index.ts SKIN_FX_PRELOAD, BattleView gọi lúc dựng sân). */
export const SKIN_FX_PRELOAD = ensureAtlas;

export const SKIN_FX: Record<string, CustomFx> = {
  [`x_skin_${ID}_dog`]: dog,
  [`x_skin_${ID}_doghit`]: dogHit,
  [`x_skin_${ID}_drum`]: drum,
  [`x_skin_${ID}_lion`]: lion,
  [`x_skin_${ID}_lionhit`]: lionHit,
  [`x_skin_${ID}_couplets`]: couplets
};
