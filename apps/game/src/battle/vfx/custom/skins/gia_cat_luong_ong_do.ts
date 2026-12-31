// Hiệu ứng riêng của trang phục gia_cat_luong_ong_do (Gia Cát Lượng Ông Đồ Ngày Tết; mục
// trang phục). Tên x_skin_gia_cat_luong_ong_do_<tên>, gọi từ timeline ở battle/vfx/skills/skins/gia_cat_luong_ong_do.json (khóa
// <id chiêu gốc>@gia_cat_luong_ong_do). Cùng mốc chạm, cùng animation với chiêu gốc nên sim và sát thương không đổi; chỉ hình khác:
//   - đòn thường: bút lông vẩy một chùm giọt mực (một giọt lớn, năm giọt nhỏ) bay vồng tới địch (đầu đạn gốc ẩn, giọt mực bay đúng thời gian bay của sim),
//     trúng thì mực loang trên người và dưới chân;
//   - Mượn Gió Đông: chữ Phong viết dần từng nét trước mặt (lật 3 khung), lúc chạm chữ bay tới cụm địch phóng to rồi tan thành
//     gió; gió cuốn giấy điều bay qua sân, giấy xoáy quanh từng địch, mực loang dưới chân;
//   - Bát Trận Đồ: giấy dó trải dưới cụm địch, bàn cờ tám quẻ được viết dần bằng mực tàu (lật 3 khung), hai câu đối dựng lên hai
//     bên cụm (cuộn mở từ đất lên), vòng ensō mực dưới chân từng địch suốt lúc bị chậm.
// Texture: sheet trắng xám nền đen ở art/vfx/skins/gia_cat_luong_ong_do/ (trắng là độ đậm mực), đóng bằng build.py thành atlas
// riêng public/vfx/skins/gia_cat_luong_ong_do/atlas.webp, tô dải màu lúc chạy. Mực, giấy là blend thường (mực dưới đất ghi vào lớp
// mực của lưới chung; mực, giấy bay qua đầu ghi vào lưới blend thường riêng trên lớp top, thêm 1 draw call lúc có); mỗi nét mực có
// bản sáng nhạt (dải son) ở lớp add để còn đọc được trên nền tối.
import type { CastCtx, FxPoint, FxStage } from '../../FxStage';
import type { FxEvent } from '../../types';
import type { CustomFx } from '../types';
import type { UnitView } from '../../../UnitView';
import { expoOut, V2Fx } from '../../material/V2Fx';
import { VfxBatch } from '../../material/VfxBatch';
import type { V2Tex } from '../../material/tex';
import { registerRamp } from '../../material/ramps';
import { atlasPack } from '../../packs';
import type { V2Atlas } from '../../packs';

const ID = 'gia_cat_luong_ong_do';

// Dải màu
// Mực tàu dùng dải gốc 'ink' (blend thường, cường độ cao là mực đậm); giấy dó ngà dùng dải gốc 'holy' ở cường độ cao.
// son: lớp add son trầm sang ngà (giống ultRamp của skin); skin_giaydo: giấy điều, câu đối giấy đỏ chữ mực (build.py lấp hình
// cuộn giấy, chữ là chỗ cường độ thấp nên ra gần mực đen), dùng chung với lu_bo_chu_re.ts (cùng tên cùng mốc, một chỗ). Trần dải
// màu của ramps.ts là 128, đã dùng khoảng 100: thêm dải mới phải đếm lại.
registerRamp('skin_gclod_son', [[0, 0x000000], [0.2, 0x2a0c08], [0.45, 0x6e2a20], [0.7, 0xb87050], [0.88, 0xe2c4a0], [1, 0xfaf0dc]]);
registerRamp('skin_giaydo', [[0, 0x140806], [0.25, 0x3a0c08], [0.45, 0x86211a], [0.75, 0xb4402e], [1, 0xd0785e]]);

// Atlas riêng

let atlas: V2Atlas | null = null;
// Gói nạp theo trận (vfx/packs.ts, chủ là id skin trong packOwners.ts): preloadHeroes nạp sẵn khi đội hình có người mặc skin.
const pack = atlasPack(`/vfx/skins/${ID}/atlas`, a => { atlas = a; });
/**
 * Nạp atlas lười ở lần gọi hiệu ứng đầu (trận không ai mặc skin không tải). Lần đầu chưa về thì hiệu ứng riêng bỏ qua, chiêu vẫn
 * có vệt vũ khí, trúng đòn và phần sự kiện chuẩn của timeline; đòn thường đầu tiên thường kích nạp nên tuyệt kỹ đã có atlas.
 */
function ensureAtlas() {
  void pack.ensure();
}

interface Sys { fx: V2Fx; paper: V2Fx; run: boolean }
const perStage = new WeakMap<FxStage, Sys>();

/** Hai hệ của atlas skin trên sân (tạo lười): fx ghi vào lưới chung; paper là lưới blend thường riêng trên lớp top. */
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
    s = { fx, paper: new V2Fx(tex, null, null, null, 120, { ink: top, ground: top, glow: top }), run: false };
    perStage.set(stage, s);
  }
  const st = s;
  if (!st.run) {
    st.run = true;
    stage.addUpdater(dt => { st.fx.update(dt); st.paper.update(dt); return st.fx.count + st.paper.count > 0; },
      () => { st.run = false; st.fx.clear(); st.paper.clear(); });
  }
  return st;
}

// Tiện ích

type El = NonNullable<ReturnType<V2Fx['spawn']>>;
interface Pt { x: number; y: number }

const num = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'number' ? v : d; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const backOut = (x: number) => { const c = 1.7, k = Math.min(1, Math.max(0, x)) - 1; return 1 + (c + 1) * k * k * k + c * k * k; };
const live = (list: UnitView[]) => list.filter(u => u.alive);
const PHONG = ['gclod_phong0', 'gclod_phong1', 'gclod_phong2'];
const BOARD = ['gclod_board0', 'gclod_board1', 'gclod_board2'];
const MUC = 'ink', SON = 'skin_gclod_son', DIEU = 'skin_giaydo';

function setFrame(el: El | null | undefined, name: string) {
  const f = atlas?.frames[name];
  if (el && f && el.frame !== f) el.frame = f;
}

function every(stage: FxStage, end: number, fn: (t: number, dt: number) => boolean | void) {
  let t = 0;
  stage.addUpdater(dt => { t += dt; if (t > end) return false; return fn(t, dt) !== false; });
}

function centroid(list: UnitView[]): (Pt & { feet: number }) | null {
  const l = live(list);
  if (!l.length) return null;
  let x = 0, y = 0, f = 0;
  for (const u of l) { const c = u.center(); x += c.x; y += c.y; f += u.root.y; }
  return { x: x / l.length, y: y / l.length, feet: f / l.length };
}

/** Mực loang dưới đất (lớp mực của lưới chung, dưới con rối): loang rộng dần rồi phai. */
function inkPool(s: Sys, x: number, y: number, size: number, o: { dur?: number; delay?: number; alpha?: number } = {}) {
  s.fx.spawn(x, y, { frame: 'gclod_bloom', ramp: MUC, size, flat: 0.42, dur: o.dur ?? 1.4, delay: o.delay, inten: 0.95, inten2: 0.8, alpha: o.alpha ?? 0.75, from: 0.35, to: 1.1, grow: 0.7, fadeIn: 0.04, fadeAt: 0.55, soft: 0.3, layer: 'ink', rot: rnd(0, 6.28), nvx: 0.05, nvy: 0.05 });
}

/** Giọt mực văng (lớp giấy trên top): bay theo vận tốc, trọng lực, dãn theo hướng bay. */
function drops(s: Sys, x: number, y: number, o: { count: number; angle: number; spread: number; speed: [number, number]; size?: number; gravity?: number; delay?: number; life?: number }) {
  for (let i = 0; i < o.count; i++) {
    const a = o.angle + rnd(-0.5, 0.5) * o.spread, sp = rnd(o.speed[0], o.speed[1]);
    const e = s.paper.spawn(x, y, { frame: `gclod_drop${i % 4}`, ramp: MUC, size: (o.size ?? 26) * rnd(0.6, 1.2), stretch: 1.2, dur: (o.life ?? 0.55) * rnd(0.8, 1.2), delay: o.delay, inten: 1.0, inten2: 0.9, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay: o.gravity ?? 900, drag: 1.2, from: 1, to: 0.7, grow: 0.5, fadeIn: 0.02, fadeAt: 0.6, soft: 0.25, layer: 'ink' });
    if (e) { e.rotVel = true; e.rotTan = Math.PI / 2; }
  }
}

/** Tờ giấy điều bay trong gió: lật mặt (bề ngang co theo cos), xoay, lắc. */
function flutter(stage: FxStage, els: Array<{ e: El; w: number; ph: number; rate: number }>, end: number) {
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    let any = false;
    for (const p of els) {
      if (!p.e.live) continue;
      any = true;
      p.e.w1 = p.w * Math.max(0.12, Math.abs(Math.cos(p.ph + t * p.rate)));
    }
    return any && t < end;
  });
}

function paperSheet(s: Sys, x: number, y: number, o: { size: number; dur: number; delay?: number; vx?: number; vy?: number; ay?: number; drag?: number; spin?: number }) {
  const e = s.paper.spawn(x, y, { frame: 'gclod_paper', ramp: DIEU, size: o.size, dur: o.dur, delay: o.delay, inten: rnd(0.75, 1.0), inten2: 0.7, vx: o.vx, vy: o.vy, ay: o.ay, drag: o.drag, rot: rnd(0, 6.28), spin: o.spin ?? rnd(-6, 6), from: 0.6, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.7, soft: 0.25, layer: 'ink', nvx: 0.1 });
  return e ? { e, w: e.w1, ph: rnd(0, 6.28), rate: rnd(7, 13) } : null;
}

// Đòn thường: bút lông vẩy giọt mực

/**
 * Lúc bắn (muzzle của đạn, đầu đạn gốc đã ẩn): nét vẩy mực ở đầu bút, một giọt lớn và năm giọt nhỏ bay vồng tới mục tiêu đúng thời
 * gian bay của sim (khoảng cách chân tới chân chia 950 px/giây), giọt nhỏ lệch nhịp theo sau. params: size.
 */
function flick(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage);
  if (!s) return;
  const c = ctx.caster, tip = c.weaponTip();
  const u = ctx.targets[0];
  const end = u ? u.center() : { x: tip.x + c.facing * 300, y: tip.y };
  const flight = u ? Math.max(0.05, Math.hypot(u.root.x - c.root.x, u.root.y - c.root.y) / 950) : 0.3;
  const ang = Math.atan2(end.y - tip.y, end.x - tip.x);
  const size = num(ev, 'size', 1);
  // Nét vẩy ở đầu bút, hướng về mục tiêu.
  s.paper.spawn(tip.x, tip.y, { frame: 'gclod_flick', ramp: MUC, size: 120 * size, dur: 0.28, inten: 1, inten2: 0.8, from: 0.6, to: 1.05, grow: 0.3, fadeIn: 0.02, fadeAt: 0.35, soft: 0.3, rot: ang, layer: 'ink' });
  s.fx.spawn(tip.x, tip.y, { frame: 'gclod_flick', ramp: SON, size: 120 * size, dur: 0.24, inten: 0.9, inten2: 0.4, from: 0.6, to: 1.05, grow: 0.3, fadeIn: 0.02, fadeAt: 0.3, soft: 0.35, rot: ang });
  const arcH = Math.min(90, Math.hypot(end.x - tip.x, end.y - tip.y) * 0.18);
  const list: Array<{ e: El; lag: number; off: number; k: number }> = [];
  for (let i = 0; i < 6; i++) {
    const big = i === 0;
    const e = s.paper.spawn(tip.x, tip.y, { frame: `gclod_drop${i % 4}`, ramp: MUC, size: (big ? 64 : rnd(22, 34)) * size, stretch: 1.25, dur: flight + 0.12, inten: 1, inten2: 1, from: 0.5, to: 1, grow: 0.15, fadeIn: 0.02, fadeAt: 0.92, soft: 0.25, layer: 'ink' });
    const g = big ? s.fx.spawn(tip.x, tip.y, { frame: 'dot', ramp: SON, size: 70 * size, dur: flight + 0.05, inten: 0.8, inten2: 0.6, from: 0.6, to: 1, fadeIn: 0.05, fadeAt: 0.9, soft: 0.4 }) : null;
    if (e) list.push({ e, lag: big ? 0 : i * 0.03, off: big ? 0 : rnd(-26, 26), k: big ? 1 : rnd(0.9, 1.05) });
    if (g) list.push({ e: g, lag: 0, off: 0, k: 1 });
  }
  every(stage, flight + 0.2, t => {
    for (const d of list) {
      if (!d.e.live) continue;
      const q = Math.min(1.05, Math.max(0, (t - d.lag) / flight) * d.k);
      const x = tip.x + (end.x - tip.x) * q, y = tip.y + (end.y - tip.y) * q - Math.sin(Math.min(1, q) * Math.PI) * arcH + d.off * Math.sin(q * Math.PI);
      const vx = x - d.e.x, vy = y - d.e.y;
      if (Math.abs(vx) + Math.abs(vy) > 0.2) d.e.rot = Math.atan2(vy, vx) + Math.PI / 2;
      d.e.x = x; d.e.y = y;
      if (q >= 1 && d.e.t < d.e.dur - 0.04) d.e.t = d.e.dur - 0.04;
    }
    return true;
  });
}

/** Giọt mực chạm: mực loang nở trên thân, giọt bắn tóe, vũng mực dưới chân loang rồi phai. */
function splat(stage: FxStage, _ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const s = sys(stage);
  if (!s) return;
  const list = live(ctx.targets);
  const targets = list.length ? list : [];
  const one = (x: number, y: number, feet: number, h: number) => {
    s.paper.spawn(x, y, { frame: 'gclod_bloom', ramp: MUC, size: h * 0.62, dur: 0.6, inten: 0.95, inten2: 0.7, alpha: 0.85, from: 0.25, to: 1, grow: 0.25, fadeIn: 0.02, fadeAt: 0.35, soft: 0.3, rot: rnd(0, 6.28), layer: 'ink' });
    s.fx.spawn(x, y, { frame: 'gclod_bloom', ramp: SON, size: h * 0.7, dur: 0.35, inten: 0.9, inten2: 0.3, from: 0.3, to: 1.05, grow: 0.25, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, rot: rnd(0, 6.28) });
    drops(s, x, y, { count: 5, angle: -Math.PI / 2, spread: 3.4, speed: [160, 360], size: 20, gravity: 1100, life: 0.5 });
    inkPool(s, x, feet, h * 0.9, { dur: 1.3, delay: 0.08 });
  };
  if (!targets.length) { one(p.x, p.y, p.feet, 160); return; }
  for (const u of targets) { const c = u.center(); one(c.x, c.y, u.root.y, u.height); }
}

// Tuyệt kỹ: Mượn Gió Đông (chữ Phong, gió cuốn giấy điều, mực loang)


/**
 * Lấy đà: chữ Phong được viết dần trước mặt, trên đầu bút (khung 0, 1, 2 theo một phần ba thời gian lấy đà), vòng ensō mực dưới
 * chân. Mốc chạm: chữ bay vụt tới tâm cụm địch, phóng to rồi tan thành gió. Đặt ở t = -lead. params: size.
 */
function phongWrite(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage);
  if (!s) return;
  const lead = Math.max(0.15, -ev.t);
  const c = ctx.caster, f = c.facing;
  const size = num(ev, 'size', c.height * 1.25);
  const x0 = c.root.x + f * c.height * 0.55, y0 = c.root.y - c.height * 1.05;
  ensoUnder(s, c.root.x, c.root.y, c.height * 1.7, lead + 0.5, f);
  const el = s.paper.spawn(x0, y0, { frame: PHONG[0], ramp: MUC, size, dur: lead + 0.5, inten: 1, inten2: 1, from: 0.9, to: 1, grow: 0.3, fadeIn: 0.12, fadeAt: 0.75, soft: 0.25, layer: 'ink' });
  const glow = s.fx.spawn(x0, y0, { frame: PHONG[0], ramp: SON, size: size * 1.04, dur: lead + 0.5, inten: 0.75, inten2: 1.1, from: 0.9, to: 1, grow: 0.3, fadeIn: 0.12, fadeAt: 0.75, soft: 0.3 });
  const b = el ? { w: el.w1, h: el.h1 } : null;
  let fly: { x: number; y: number } | null = null;
  every(stage, lead + 0.5, t => {
    const k = t / lead;
    const fr = PHONG[k < 0.34 ? 0 : k < 0.68 ? 1 : 2]!;
    setFrame(el, fr); setFrame(glow, fr);
    if (t < lead) {
      // Lơ lửng nhẹ trong lúc viết, giọt mực rơi từ nét mới.
      for (const e of [el, glow]) if (e?.live) { e.y = y0 + Math.sin(t * 6) * 3; }
      if (Math.random() < 0.18) drops(s, x0 + rnd(-size * 0.3, size * 0.3), y0 + rnd(-size * 0.2, size * 0.3), { count: 1, angle: Math.PI / 2, spread: 0.4, speed: [10, 40], size: 16, gravity: 700, life: 0.5 });
      return true;
    }
    // Sau chạm: bay tới cụm, phóng to, tan.
    if (!fly) fly = centroid(ctx.targets) ?? { x: x0 + f * 360, y: y0 };
    const q = expoOut((t - lead) / 0.22);
    const sc = 1 + 0.8 * q;
    for (const e of [el, glow]) {
      if (!e?.live || !b) continue;
      e.x = x0 + (fly.x - x0) * q; e.y = y0 + (fly.y - 40 - y0) * q;
      e.w0 = e.w1 = b.w * sc; e.h0 = e.h1 = b.h * sc;
    }
    return true;
  });
}

/** Vòng ensō mực dưới chân (lớp mực) kèm bản son nhạt (lớp đất), quay trên mặt sàn rồi chậm dần. */
function ensoUnder(s: Sys, x: number, y: number, size: number, dur: number, face: number, delay = 0) {
  s.fx.spawn(x, y, { frame: 'gclod_enso', ramp: MUC, size, flat: 0.4, dur, delay, inten: 1, inten2: 0.9, alpha: 0.7, from: 0.7, to: 1, grow: 0.4, fadeIn: 0.15, fadeAt: 0.7, soft: 0.25, layer: 'ink', spin: 1.2 * face });
  s.fx.spawn(x, y, { frame: 'gclod_enso', ramp: SON, size: size * 1.02, flat: 0.4, dur, delay, inten: 0.85, inten2: 0.5, from: 0.7, to: 1, grow: 0.4, fadeIn: 0.15, fadeAt: 0.65, soft: 0.3, layer: 'ground', spin: 1.2 * face, nvx: 0.2 });
}

/**
 * Phóng: gió đông thổi từ người ra chiêu qua sân về cụm địch: dải gió (atlas v2 chung, dải son) cuốn mười tờ giấy điều bay lật
 * mặt, tới cụm thì xoáy. Đặt ở t = -fly. params: sheets.
 */
function gale(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!s || !base) return;
  const son = base.ramp(SON);
  const fly = Math.max(0.1, -ev.t);
  const c = ctx.caster, from = c.center();
  const aim = centroid(ctx.targets) ?? { x: from.x + c.facing * 360, y: from.y - 200, feet: from.y };
  const ang = Math.atan2(aim.y - from.y, aim.x - from.x);
  const dist = Math.hypot(aim.x - from.x, aim.y - from.y);
  for (let i = 0; i < 6; i++) {
    const off = rnd(-70, 70);
    const nx = -Math.sin(ang) * off, ny = Math.cos(ang) * off;
    base.spawn(from.x + nx, from.y + ny, { frame: i % 2 ? 'wispThin' : 'streak', ramp: son, size: rnd(200, 280), stretch: i % 2 ? 1 : 0.45, dur: fly + 0.35, delay: i * 0.025, inten: 0.95, inten2: 0.5, vx: Math.cos(ang) * dist / fly, vy: Math.sin(ang) * dist / fly, drag: 1.5, from: 0.6, to: 1.15, grow: 0.3, fadeIn: 0.05, fadeAt: 0.4, soft: 0.35, rot: ang + (i % 2 ? Math.PI : 0), nvx: -3, streak: 1 });
  }
  const sheets: Array<{ e: El; w: number; ph: number; rate: number }> = [];
  const n = num(ev, 'sheets', 10);
  for (let i = 0; i < n; i++) {
    const off = rnd(-90, 90), lag = rnd(0, 0.08);
    const nx = -Math.sin(ang) * off, ny = Math.cos(ang) * off;
    const sp = dist / (fly + 0.1) * rnd(0.85, 1.15);
    const p = paperSheet(s, from.x + nx, from.y + ny, { size: rnd(40, 60), dur: fly + 1.0, delay: lag, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 60, ay: 120, drag: 1.3 });
    if (p) sheets.push(p);
  }
  flutter(stage, sheets, fly + 1.2);
}

/**
 * Chạm Mượn Gió Đông: mỗi địch một xoáy gió son, ba tờ giấy điều quay quanh thân rồi rơi, mực loang dưới chân; vũng mực lớn
 * dưới cụm; đồng đội được tăng tốc: một tờ giấy điều bay tới, gió nhẹ quanh thân.
 */
function galeHit(stage: FxStage, _ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!s || !base) return;
  const son = base.ramp(SON);
  const mid = centroid(ctx.targets) ?? { x: p.x, y: p.y, feet: p.feet };
  inkPool(s, mid.x, mid.feet, 420, { dur: 1.6, alpha: 0.55 });
  const sheets: Array<{ e: El; w: number; ph: number; rate: number }> = [];
  for (const [j, u] of live(ctx.targets).entries()) {
    const c = u.center();
    base.wisp(c.x, c.y, { count: 3, radius: u.height * 0.45, flat: 0.5, dur: 0.9, speed: (j % 2 ? -9 : 9), size: 120, ramp: son, inten: 1.05, delay: j * 0.03, unit: u });
    for (let k = 0; k < 3; k++) {
      const q = paperSheet(s, c.x, c.y, { size: rnd(36, 50), dur: 1.3, delay: j * 0.03 + k * 0.05 });
      if (!q) continue;
      q.e.orbit = 1; q.e.ang = (k / 3) * Math.PI * 2 + rnd(0, 1); q.e.w = (j % 2 ? -8 : 8); q.e.r0 = u.height * 0.25; q.e.r1 = u.height * 0.7; q.e.flat = 0.5;
      q.e.unit = u; q.e.ox = c.x - u.root.x; q.e.oy = c.y - u.root.y; q.e.ay = 0;
      sheets.push(q);
    }
    inkPool(s, u.root.x, u.root.y, u.height * 1.1, { dur: 1.3, delay: 0.06 + j * 0.03 });
  }
  for (const [j, u] of live(ctx.allies).entries()) {
    const c = u.center();
    base.wisp(c.x, c.y, { count: 2, radius: 50, flat: 0.5, dur: 0.8, speed: 5, size: 90, ramp: son, inten: 0.9, delay: 0.1 + j * 0.03, unit: u });
    const q = paperSheet(s, c.x, c.y - u.height * 0.6, { size: 34, dur: 0.9, delay: 0.1 + j * 0.03, vy: -40, ay: 60, drag: 1 });
    if (q) sheets.push(q);
  }
  flutter(stage, sheets, 1.6);
}

// Chiêu thứ 4: Bát Trận Đồ (bàn cờ tám quẻ mực tàu, câu đối)

/**
 * Lấy đà: hai vòng quạt bút vẽ trên không, giọt mực văng theo đầu bút rơi xuống; vòng ensō dưới chân. Đặt ở t = -lead.
 */
function brushDraw(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage);
  if (!s) return;
  const lead = Math.max(0.15, -ev.t);
  const c = ctx.caster;
  ensoUnder(s, c.root.x, c.root.y, c.height * 1.6, lead + 0.6, c.facing);
  let acc = 0;
  every(stage, lead, (_t, dt) => {
    acc += dt;
    if (acc >= 0.05) {
      acc = 0;
      const tip = c.weaponTip();
      drops(s, tip.x, tip.y, { count: 1, angle: -Math.PI / 2 + rnd(-1, 1), spread: 1, speed: [60, 160], size: 20, gravity: 900, life: 0.5 });
    }
    return true;
  });
}

/**
 * Chạm Bát Trận Đồ: giấy dó trải dưới cụm địch, bàn cờ tám quẻ viết dần bằng mực tàu (lật 3 khung trong 0,3 giây), quay trên mặt
 * sàn rồi chậm dần; hai câu đối cuộn mở từ đất lên ở hai bên cụm, đứng tới lúc tan; vòng ensō dưới chân từng địch suốt lúc bị
 * chậm; mực bắn khi bàn cờ hiện; đồng đội được giảm sát thương có ensō son nhỏ. params: dur, radius.
 */
function battran(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!s || !base) return;
  const dur = num(ev, 'dur', 2.5), FLAT = 0.42;
  const tg = live(ctx.targets);
  const cx = p.x, cy = p.feet;
  let R = 160;
  for (const u of tg) R = Math.max(R, Math.hypot(u.root.x - cx, (u.root.y - cy) / FLAT) + 70);
  R = Math.min(R, num(ev, 'radius', 270));
  const face = ctx.caster.facing;
  // Giấy dó trải: mảng giấy ngà nhạt dưới bàn cờ.
  base.spawn(cx, cy, { frame: 'puff', ramp: 'holy', size: R * 2.5, flat: FLAT, dur, alpha: 0.45, inten: 1.25, inten2: 1.1, layer: 'ink', from: 0.5, to: 1, grow: 0.3, fadeIn: 0.08, fadeAt: 0.75, soft: 0.3 });
  const board = s.fx.spawn(cx, cy, { frame: BOARD[0], ramp: MUC, size: R * 2.1, flat: FLAT, dur, inten: 1, inten2: 0.95, alpha: 0.85, from: 0.92, to: 1, grow: 0.3, fadeIn: 0.06, fadeAt: 0.78, soft: 0.25, layer: 'ink', spin: 0.3 * face });
  const glow = s.fx.spawn(cx, cy, { frame: BOARD[0], ramp: SON, size: R * 2.14, flat: FLAT, dur, inten: 0.9, inten2: 0.6, from: 0.92, to: 1, grow: 0.3, fadeIn: 0.06, fadeAt: 0.72, soft: 0.3, layer: 'ground', spin: 0.3 * face, nvx: 0.15 });
  every(stage, 0.4, t => { const fr = BOARD[t < 0.12 ? 0 : t < 0.26 ? 1 : 2]!; setFrame(board, fr); setFrame(glow, fr); return true; });
  // Mực bắn quanh mép lúc trận hiện.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    drops(s, cx + Math.cos(a) * R * 0.9, cy + Math.sin(a) * R * FLAT * 0.9 - 8, { count: 2, angle: -Math.PI / 2, spread: 1.2, speed: [120, 240], size: 18, gravity: 1000, life: 0.4, delay: i * 0.03 });
  }
  // Câu đối hai bên.
  const left = Math.max(80, cx - R * 0.98), right = Math.min(640, cx + R * 0.98);
  scroll(stage, s, left, cy + 10, 'gclod_scroll0', dur, 0.1);
  scroll(stage, s, right, cy + 10, 'gclod_scroll1', dur, 0.18);
  // Ensō dưới chân từng địch (chậm), giấy điều nhỏ rơi.
  tg.forEach((u, j) => {
    ensoUnder(s, u.root.x, u.root.y, u.height * 0.95, Math.min(3, dur + 0.4), j % 2 ? -1 : 1, 0.15 + j * 0.04);
  });
  for (const [j, u] of live(ctx.allies).entries()) {
    s.fx.spawn(u.root.x, u.root.y, { frame: 'gclod_enso', ramp: SON, size: u.height * 0.85, flat: 0.4, dur: 1.4, delay: 0.25 + j * 0.03, inten: 0.95, inten2: 0.5, from: 0.5, to: 1, grow: 0.4, fadeIn: 0.1, fadeAt: 0.6, soft: 0.3, layer: 'ground', spin: 1.6 });
  }
}

/**
 * Một câu đối dựng lên ở (x, feet): neo chân, cao từ 0 lên đủ (backOut) như cuộn giấy mở từ đất lên, lắc nhẹ trong gió, đứng tới
 * cuối rồi tan. Giấy đỏ chữ nhũ ở lớp giấy (top), bản son nhạt ở lớp add.
 */
function scroll(stage: FxStage, s: Sys, x: number, feet: number, frame: string, dur: number, delay: number) {
  const f = atlas?.frames[frame];
  if (!f) return;
  const H = 250, W = H * f.w / f.h;
  const paper = s.paper.spawn(x, feet, { frame, ramp: 'skin_giaydo', size: H, dur, delay, inten: 1.3, inten2: 1.25, from: 1, to: 1, grow: 0.01, fadeIn: 0.03, fadeAt: 0.8, soft: 0.25, anchorY: 1, layer: 'ink' });
  const glow = s.fx.spawn(x, feet, { frame, ramp: SON, size: H * 1.02, dur, delay, inten: 0.55, inten2: 0.35, from: 1, to: 1, grow: 0.01, fadeIn: 0.03, fadeAt: 0.75, soft: 0.3, anchorY: 1 });
  every(stage, delay + dur, t => {
    const k = t - delay;
    if (k < 0) {
      for (const e of [paper, glow]) if (e?.live) { e.h0 = e.h1 = 1; }
      return true;
    }
    const up = backOut(k / 0.32);
    const sway = Math.sin(k * 3.2) * 0.03 * Math.min(1, k * 3);
    for (const e of [paper, glow]) {
      if (!e?.live) continue;
      e.w0 = e.w1 = W; e.h0 = e.h1 = Math.max(1, H * up); e.rot = sway;
    }
    return !!paper?.live;
  });
  stage.v2?.spawn(x, feet, { frame: 'puff', ramp: 'ink', size: W * 2.2, flat: 0.35, dur: 0.7, delay, alpha: 0.3, layer: 'ink', from: 0.4, to: 1.2, grow: 0.5, fadeIn: 0.05, fadeAt: 0.4 });
}

/** Nạp sẵn atlas khi trận có đơn vị mặc skin này (custom/index.ts SKIN_FX_PRELOAD, BattleView gọi lúc dựng sân). */
export const SKIN_FX_PRELOAD = ensureAtlas;

export const SKIN_FX: Record<string, CustomFx> = {
  x_skin_gia_cat_luong_ong_do_flick: flick,
  x_skin_gia_cat_luong_ong_do_splat: splat,
  x_skin_gia_cat_luong_ong_do_phong: phongWrite,
  x_skin_gia_cat_luong_ong_do_gale: gale,
  x_skin_gia_cat_luong_ong_do_gale_hit: galeHit,
  x_skin_gia_cat_luong_ong_do_brush: brushDraw,
  x_skin_gia_cat_luong_ong_do_battran: battran
};
