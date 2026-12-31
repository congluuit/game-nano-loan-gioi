// Hiệu ứng riêng của trang phục lu_bo_chu_re (Lữ Bố Chú Rể Đi Nhầm Đám mục trang phục).
// Tên x_skin_lu_bo_chu_re_<tên>, gọi từ timeline ở battle/vfx/skills/skins/lu_bo_chu_re.json (khóa <id chiêu gốc>@lu_bo_chu_re).
// Cùng mốc chạm, cùng animation với chiêu gốc nên sim và sát thương không đổi; chỉ hình khác:
//   - đòn thường: kích quấn lụa đỏ, mỗi nhát vung để lại một dải lụa bay gợn sóng (lật 3 khung), trúng thì lụa quất và xác pháo;
//   - Phương Thiên Quét Ngang: dải lụa đỏ quét vòng cung trước mặt, chữ Hỷ cắt giấy dưới chân lúc lấy đà, chạm thì chữ Hỷ lớn
//     bung trên cụm địch rồi vỡ thành xác pháo giấy, pháo nổ lách tách quanh cụm;
//   - Xích Thố Đạp Trận: đoàn rước dâu, Xích Thố đeo nơ kéo xe hoa (lật 3 khung phi theo quãng chạy) húc dọc cột, mâm quả rơi
//     xuống từng người bị húc, lụa và xác pháo bay theo xe.
// Texture: sheet trắng xám nền đen ở art/vfx/skins/lu_bo_chu_re/, đóng bằng build.py thành atlas riêng
// public/vfx/skins/lu_bo_chu_re/atlas.webp (R cường độ, G hình), tô dải màu lúc chạy. Phần sáng ghi vào lưới chung của sân
// (FxStage.v2With, không thêm draw call); giấy (xác pháo, chữ Hỷ vỡ, mâm quả) là lưới blend thường riêng trên lớp top để giấy đỏ
// đọc được trên nền sáng, thêm 1 draw call lúc có giấy.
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

const ID = 'lu_bo_chu_re';

// Dải màu (mốc 0 đen cho lớp add; đã hạ bão hòa)
// lụa đỏ son trầm, kim đồng ngà cho chữ Hỷ và đèn; skin_giaydo là giấy đỏ cho lớp blend thường (mốc thấp gần mực đen), dùng chung
// với gia_cat_luong_ong_do.ts (cùng tên cùng mốc, chỉ chiếm một chỗ). Trần dải màu của ramps.ts là 128, đã dùng khoảng 100: thêm dải mới
// phải đếm lại.
registerRamp('skin_lbcr_lua', [[0, 0x000000], [0.2, 0x2a0806], [0.45, 0x8a1e18], [0.7, 0xc4503a], [0.88, 0xe8b08a], [1, 0xfff0e2]]);
registerRamp('skin_lbcr_kim', [[0, 0x000000], [0.2, 0x2a1808], [0.45, 0x86602e], [0.7, 0xc6a26a], [0.88, 0xecdab2], [1, 0xfffaf0]]);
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

/**
 * Hai hệ của atlas skin trên sân này (tạo lười): fx ghi vào lưới chung (lớp mực, đất, sáng), paper là lưới blend thường riêng
 * nằm trên lớp top (giấy đỏ, mâm quả bay qua đầu con rối). null khi v2 tắt hoặc chưa nạp atlas.
 */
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
    s = { fx, paper: new V2Fx(tex, null, null, null, 140, { ink: top, ground: top, glow: top }), run: false };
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
const str = (ev: FxEvent, k: string, d: string) => { const v = ev.params?.[k]; return typeof v === 'string' ? v : d; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const backOut = (x: number) => { const c = 1.9, k = Math.min(1, Math.max(0, x)) - 1; return 1 + (c + 1) * k * k * k + c * k * k; };
const live = (list: UnitView[]) => list.filter(u => u.alive);
const SILK = ['lbcr_silk0', 'lbcr_silk1', 'lbcr_silk2'];
const HORSE = ['lbcr_horse0', 'lbcr_horse1', 'lbcr_horse2'];
/** Nhịp gợn của dải lụa: 0, 1, 2, 1 lặp. */
const WAVE = [0, 1, 2, 1];

function setFrame(el: El, name: string) {
  const f = atlas?.frames[name];
  if (f && el.frame !== f) el.frame = f;
}

/** Chạy fn mỗi khung tới khi trả false hoặc quá end giây. */
function every(stage: FxStage, end: number, fn: (t: number, dt: number) => boolean | void) {
  let t = 0;
  stage.addUpdater(dt => { t += dt; if (t > end) return false; return fn(t, dt) !== false; });
}

/** Hẹn fn sau d giây theo thời gian sim. */
function later(stage: FxStage, d: number, fn: () => void) {
  if (d <= 0) { fn(); return; }
  every(stage, d + 1, t => { if (t >= d) { fn(); return false; } return true; });
}

function centroid(list: UnitView[]): (Pt & { feet: number }) | null {
  const l = live(list);
  if (!l.length) return null;
  let x = 0, y = 0, f = 0;
  for (const u of l) { const c = u.center(); x += c.x; y += c.y; f += u.root.y; }
  return { x: x / l.length, y: y / l.length, feet: f / l.length };
}

/** Lụa gợn: lật khung theo nhịp, w nhân nhẹ theo sóng cho cảm giác dải lụa phập phồng. */
function ripple(stage: FxStage, els: El[], rate: number, end: number) {
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    let any = false;
    for (const [i, e] of els.entries()) {
      if (!e.live) continue;
      any = true;
      setFrame(e, SILK[WAVE[Math.floor(t * rate + i * 1.3) % 4]!]!);
    }
    return any && t < end;
  });
}

/**
 * Xác pháo giấy: mẩu giấy đỏ văng từ (x, y), rơi theo trọng lực có cản, lật mặt (bề ngang co theo cos như tờ
 * giấy xoay trong gió), lắc ngang, nằm lại ở mặt đất feet rồi tan. Lớp giấy blend thường trên top.
 */
function confetti(stage: FxStage, paper: V2Fx, x: number, y: number, feet: number, o: { count: number; speed: [number, number]; up?: number; spread?: number; size?: number; delay?: number; life?: number }) {
  const bits: Array<{ e: El; w: number; ph: number; rate: number; sway: number; land: number }> = [];
  for (let i = 0; i < o.count; i++) {
    const a = -Math.PI / 2 + rnd(-1, 1) * (o.spread ?? 1.6);
    const sp = rnd(o.speed[0], o.speed[1]);
    const e = paper.spawn(x + rnd(-10, 10), y + rnd(-8, 8), {
      frame: `lbcr_conf${i % 6}`, ramp: 'skin_giaydo', size: (o.size ?? 26) * rnd(0.7, 1.25), dur: (o.life ?? 1.5) * rnd(0.8, 1.15),
      delay: (o.delay ?? 0) + rnd(0, 0.05), inten: rnd(1.1, 1.4), inten2: 1.0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.up ?? 0), ay: 820, drag: 2.6,
      rot: rnd(0, 6.28), spin: rnd(-9, 9), from: 0.6, to: 1, grow: 0.15, fadeIn: 0.03, fadeAt: 0.7, soft: 0.25, layer: 'ink', nvx: 0.1, nvy: 0.1
    });
    if (e) bits.push({ e, w: e.w1, ph: rnd(0, 6.28), rate: rnd(8, 16), sway: rnd(30, 70), land: feet + rnd(-14, 18) });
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
      if (e.y >= b.land && e.vy > 0) {
        // Chạm đất: nằm im, xoay chậm lại.
        e.y = b.land; e.vy = 0; e.vx *= 0.5; e.ay = 0; e.spin *= 0.2; b.rate *= 0.15;
      } else if (e.vy > 40) {
        // Đang rơi: chao ngang như tờ giấy.
        e.vx += Math.sin(t * 7 + b.ph) * b.sway * dt * 6;
        e.vy = Math.min(e.vy, 210);
      }
      e.w1 = b.w * Math.max(0.15, Math.abs(Math.cos(b.ph + t * b.rate)));
    }
    return any;
  });
}

/** Một quả pháo giấy nổ ở (x, y): nổ khói sáng, tia, xác pháo bung. */
function popAt(stage: FxStage, s: Sys, x: number, y: number, feet: number, o: { delay?: number; size?: number; ramp: number; bits?: number }) {
  const base = stage.v2;
  if (!base) return;
  const d = o.delay ?? 0, size = o.size ?? 150;
  s.fx.spawn(x, y, { frame: 'lbcr_pop', ramp: o.ramp, size, dur: 0.42, delay: d, inten: 1.2, inten2: 0.5, from: 0.35, to: 1.15, grow: 0.3, fadeIn: 0.02, fadeAt: 0.35, soft: 0.35, rot: rnd(-0.6, 0.6), flipY: Math.random() < 0.5, nvx: -0.8, nvy: -0.8 });
  base.spawn(x, y, { frame: 'dot', ramp: o.ramp, size: size * 0.9, dur: 0.16, delay: d, inten: 1.5, inten2: 0.6, from: 0.3, to: 1.1, grow: 0.25, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
  later(stage, d, () => {
    base.embers(x, y, { count: 4, ramp: o.ramp, angle: -Math.PI / 2, spread: 5, speed: [220, 520], gravity: 500, life: 0.25, size: 30, inten: 1.5 });
    confetti(stage, s.paper, x, y, feet, { count: o.bits ?? 5, speed: [160, 380], up: 120, spread: 2.2, size: 22, life: 1.2 });
  });
}

// Đòn thường: Kích Phương Thiên quấn lụa

/**
 * Một nhát vung (đặt ba lần trong timeline theo ba nhát của combo3): dải lụa đỏ tuột khỏi mũi kích, nằm theo hướng vung, gợn sóng
 * (lật 3 khung) rồi bay lơ lửng chéo lên phía sau, tan dần. params: size, ramp.
 */
function ribbon(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage);
  if (!s) return;
  const ramp = s.fx.ramp(str(ev, 'ramp', 'skin_lbcr_lua'));
  const c = ctx.caster, tip = c.weaponTip(), f = c.facing;
  const size = num(ev, 'size', c.height * 1.3);
  // Hướng vệt: theo hướng mũi kích đang quét (vệt vũ khí), không có thì chéo xuống phía trước.
  const tilt = rnd(-0.5, 0.35);
  const e = s.fx.spawn(tip.x - f * size * 0.25, tip.y, {
    frame: SILK[0], ramp, size, dur: 0.85, inten: 0.95, inten2: 0.6, from: 0.55, to: 1, grow: 0.25, fadeIn: 0.04, fadeAt: 0.45, soft: 0.3,
    rot: f > 0 ? tilt : Math.PI - tilt, flipY: f < 0, vx: -f * 70, vy: -60, drag: 1.4, spin: -f * 0.6, nvx: -1.2 * f, streak: 0.6
  });
  if (e) ripple(stage, [e], 13, 0.9);
  // Lõi sáng mảnh hơn đi kèm cho nhát vung đọc được ở x3.
  s.fx.spawn(tip.x, tip.y, { frame: 'lbcr_sweep', ramp, size: size * 0.7, dur: 0.22, inten: 1.0, inten2: 0.5, from: 0.7, to: 1.05, grow: 0.2, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, rot: f > 0 ? tilt + 0.3 : Math.PI - tilt - 0.3, flipY: f < 0, nvx: -2.5, streak: 0.9 });
}

/** Đòn thường chạm: lụa quất ngang người trúng, một quả pháo nhỏ, vài mẩu xác pháo. */
function ribbonHit(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage);
  if (!s) return;
  const ramp = s.fx.ramp(str(ev, 'ramp', 'skin_lbcr_lua'));
  for (const [i, u] of live(ctx.targets).entries()) {
    const c = u.center();
    const rot = Math.atan2(ctx.dirY, ctx.dirX) + rnd(-0.4, 0.4);
    s.fx.spawn(c.x, c.y, { frame: 'lbcr_sweep', ramp, size: u.height * 1.4, dur: 0.36, delay: i * 0.02, inten: 0.95, inten2: 0.6, from: 0.6, to: 1.1, grow: 0.2, fadeIn: 0.02, fadeAt: 0.3, soft: 0.28, rot, flipY: ctx.dirX < 0, nvx: -2.4, streak: 0.8 });
    popAt(stage, s, c.x + rnd(-20, 20), c.y - u.height * 0.2, u.root.y, { delay: 0.04 + i * 0.03, size: 110, ramp: s.fx.ramp('skin_lbcr_kim'), bits: 4 });
  }
}

// Tuyệt kỹ: Phương Thiên Quét Ngang (lụa đỏ, chữ Hỷ, xác pháo)

/**
 * Lấy đà: chữ Hỷ cắt giấy hiện dưới chân, quay nhanh trên mặt sàn rồi chậm dần; ba dải lụa xoay quanh người cuộn vào (gom),
 * gợn sóng. Đặt ở t = -lead. params: lead, ramp.
 */
function hyGather(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage);
  if (!s) return;
  const lead = Math.max(0.15, -ev.t);
  const ramp = s.fx.ramp(str(ev, 'ramp', 'skin_lbcr_lua'));
  const kim = s.fx.ramp('skin_lbcr_kim');
  const c = ctx.caster, foot = c.root, mid = c.center();
  s.fx.spawn(foot.x, foot.y, { frame: 'lbcr_hy', ramp, size: c.height * 1.3, flat: 0.4, dur: lead + 0.55, inten: 0.95, inten2: 0.6, from: 0.5, to: 1, grow: 0.5, fadeIn: 0.25, fadeAt: 0.7, soft: 0.28, spin: 2 * c.facing, layer: 'ground', nvx: 0.2 });
  s.fx.spawn(foot.x, foot.y, { frame: 'lbcr_hy', ramp: 'ink', size: c.height * 1.35, flat: 0.4, dur: lead + 0.5, alpha: 0.3, from: 0.5, to: 1, grow: 0.5, fadeIn: 0.25, fadeAt: 0.7, layer: 'ink', spin: 2 * c.facing });
  const els: El[] = [];
  for (let i = 0; i < 3; i++) {
    const e = s.fx.spawn(mid.x, mid.y, { frame: SILK[i]!, ramp, size: c.height * 1.25, dur: lead + 0.1, delay: i * 0.03, inten: 1.05, inten2: 1.2, from: 0.7, to: 1, grow: 0.3, fadeIn: 0.25, fadeAt: 0.75, soft: 0.3, nvx: -1, streak: 0.5 });
    if (!e) continue;
    e.orbit = 1; e.ang = (i / 3) * Math.PI * 2; e.w = 7 * c.facing; e.r0 = c.height * 0.85; e.r1 = c.height * 0.3; e.flat = 0.45; e.rotTan = 0;
    els.push(e);
  }
  ripple(stage, els, 14, lead + 0.2);
}

/**
 * Phóng: dải lụa đỏ quét vòng cung trên mặt đất từ sau lưng qua phía người xem ra trước (như vòng quét kích của bản gốc): đầu
 * quét là chuỗi đoạn lụa nối nhau dọc cung elip, mỗi đoạn hiện khi đầu quét đi qua, nằm theo tiếp tuyến, gợn sóng, giữ một lúc
 * rồi bay lên tan như lụa tung. Đặt ở t = -sweep (đầu quét tới phía trước đúng mốc chạm). params: radius, sweep, ramp, flat.
 */
function silkSweep(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage);
  if (!s) return;
  const ramp = s.fx.ramp(str(ev, 'ramp', 'skin_lbcr_lua'));
  const c = ctx.caster, f = c.facing;
  const R = num(ev, 'radius', 230), flat = num(ev, 'flat', 0.38), sweep = Math.max(0.06, num(ev, 'sweep', 0.12));
  const cx = c.root.x, cy = c.root.y - 40;
  // Góc theo hướng mặt: 0 phía trước, 90 phía người xem (dưới màn).
  const a0 = 200 * Math.PI / 180, a1 = -55 * Math.PI / 180, N = 9;
  const els: El[] = [];
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1);
    const a = a0 + (a1 - a0) * k;
    const x = cx + Math.cos(a) * R * f, y = cy + Math.sin(a) * R * flat;
    // Tiếp tuyến của cung theo chiều quét.
    const tx = -Math.sin(a) * f * Math.sign(a1 - a0), ty = Math.cos(a) * flat * Math.sign(a1 - a0);
    const rot = Math.atan2(ty, tx);
    const seg = s.fx.spawn(x, y, {
      frame: SILK[i % 3]!, ramp, size: R * 0.62, dur: 0.75, delay: expoOut(k) * sweep * 0.9 + k * sweep * 0.1, inten: 1.2 - 0.2 * (1 - k), inten2: 0.75,
      from: 0.5, to: 1, grow: 0.18, fadeIn: 0.04, fadeAt: 0.45, soft: 0.28, rot, vy: -45, vx: tx * 40, drag: 1.2, nvx: -1.6, streak: 0.6
    });
    if (seg) els.push(seg);
  }
  ripple(stage, els, 16, 1);
  // Đầu quét sáng: lưỡi lụa lớn ở phía trước đúng lúc chạm.
  s.fx.spawn(cx + f * R * 0.75, cy + R * flat * 0.25, { frame: 'lbcr_sweep', ramp, size: R * 1.45, dur: 0.42, delay: sweep * 0.85, inten: 1.0, inten2: 0.6, from: 0.6, to: 1.1, grow: 0.22, fadeIn: 0.02, fadeAt: 0.35, soft: 0.28, rot: f > 0 ? 0.25 : Math.PI - 0.25, flipY: f < 0, nvx: -2.6 * f, streak: 0.9 });
}

/**
 * Chạm: chữ Hỷ cắt giấy lớn bật nảy (backOut) trên cụm địch, rung, rồi vỡ thành xác pháo giấy bung ra; bốn quả pháo nổ lách tách
 * quanh cụm lệch nhịp; Hỷ sáng nằm lại dưới đất quay chậm dần rồi tan; mỗi người trúng có lụa quất. params: ramp, size.
 */
function hyBurst(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!s || !base) return;
  const ramp = s.fx.ramp(str(ev, 'ramp', 'skin_lbcr_lua'));
  const kim = s.fx.ramp('skin_lbcr_kim');
  const mid = centroid(ctx.targets) ?? { x: p.x, y: p.y, feet: p.feet };
  const size = num(ev, 'size', 220);
  const hx = mid.x, hy = Math.max(170, mid.y - 150);
  // Chữ Hỷ sáng nảy rồi vỡ (tan nhanh bằng erosion khi giấy bung).
  const hy0 = s.fx.spawn(hx, hy, { frame: 'lbcr_hy', ramp: kim, size, dur: 0.62, inten: 1.25, inten2: 1.0, from: 1, to: 1, grow: 0.01, fadeIn: 0.05, fadeAt: 0.55, soft: 0.3, nvx: 0.3 });
  const hyPaper = s.paper.spawn(hx, hy, { frame: 'lbcr_hy', ramp: 'skin_giaydo', size, dur: 0.6, inten: 0.85, inten2: 0.7, alpha: 0.85, from: 1, to: 1, grow: 0.01, fadeIn: 0.05, fadeAt: 0.55, soft: 0.3, layer: 'ink' });
  const b = hy0 ? { w: hy0.w1, h: hy0.h1 } : null;
  every(stage, 0.62, t => {
    const k = t < 0.18 ? backOut(t / 0.18) : 1 + 0.04 * Math.sin((t - 0.18) * 40) * Math.exp(-(t - 0.18) * 8);
    const sc = 0.25 + 0.75 * k;
    for (const e of [hy0, hyPaper]) {
      if (!e?.live || !b) continue;
      e.w1 = e.w0 = b.w * sc; e.h1 = e.h0 = b.h * sc;
      e.rot = Math.sin(t * 18) * 0.05 * Math.exp(-t * 5);
    }
    return true;
  });
  later(stage, 0.36, () => {
    confetti(stage, s.paper, hx, hy, mid.feet, { count: 26, speed: [260, 620], up: 160, spread: 3.1, size: 30, life: 1.7 });
    base.spawn(hx, hy, { frame: 'dot', ramp: kim, size: size * 0.8, dur: 0.24, inten: 1.1, inten2: 0.4, from: 0.4, to: 1.2, grow: 0.3, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
  });
  // Hỷ dưới đất cụm địch, quay rồi chậm lại.
  s.fx.spawn(mid.x, mid.feet, { frame: 'lbcr_hy', ramp, size: size * 1.2, flat: 0.4, dur: 1.2, delay: 0.05, inten: 0.85, inten2: 0.45, from: 0.4, to: 1.05, grow: 0.4, fadeIn: 0.05, fadeAt: 0.5, soft: 0.3, spin: 2.2 * ctx.caster.facing, layer: 'ground', nvx: 0.3 });
  s.fx.spawn(mid.x, mid.feet, { frame: 'lbcr_hy', ramp: 'ink', size: size * 1.25, flat: 0.4, dur: 1.2, delay: 0.05, alpha: 0.28, from: 0.4, to: 1.05, grow: 0.4, fadeIn: 0.05, fadeAt: 0.5, layer: 'ink', spin: 2.2 * ctx.caster.facing });
  // Pháo nổ lách tách quanh cụm.
  for (let i = 0; i < 4; i++) {
    const a = rnd(0, Math.PI * 2), r = rnd(60, 150);
    popAt(stage, s, mid.x + Math.cos(a) * r, mid.y + Math.sin(a) * r * 0.5 - 20, mid.feet + Math.sin(a) * r * 0.3, { delay: 0.08 + i * 0.11 + rnd(0, 0.04), size: rnd(130, 170), ramp: kim, bits: 4 });
  }
  for (const [i, u] of live(ctx.targets).entries()) {
    const c = u.center();
    s.fx.spawn(c.x, c.y, { frame: 'lbcr_sweep', ramp, size: u.height * 1.4, dur: 0.4, delay: i * 0.025, inten: 0.85, inten2: 0.55, from: 0.6, to: 1.1, grow: 0.2, fadeIn: 0.02, fadeAt: 0.3, soft: 0.28, rot: Math.atan2(ctx.dirY, ctx.dirX) + rnd(-0.3, 0.3), flipY: ctx.dirX < 0, nvx: -2.4, streak: 0.8 });
  }
}

// Chiêu thứ 4: Xích Thố Đạp Trận bản rước dâu

/**
 * Đoàn rước dâu: Xích Thố linh thể đeo nơ kéo xe hoa, xuất phát sau lưng Lữ Bố, phi sát đất dọc hướng cột, móng trước tới mục
 * tiêu đầu đúng mốc chạm (arrive = -t), rồi húc lần lượt qua từng người trong cột theo thứ tự gần xa (đọc danh sách trúng thật
 * sau mốc chạm, bám người bị đẩy lùi), qua người cuối phi thêm một quãng rồi tan. Khung phi lật theo quãng đường (3 khung),
 * xe nảy nhẹ theo nhịp vó; lụa, xác pháo, bụi bay theo xe; mỗi người bị húc: pháo nổ, mâm quả rơi từ trên xuống đầu, nảy
 * dẹt rồi tan. params: size, ramp.
 */
function procession(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!s || !base) return;
  const ramp = s.fx.ramp(str(ev, 'ramp', 'skin_lbcr_lua'));
  const kim = s.fx.ramp('skin_lbcr_kim');
  const c = ctx.caster;
  const arrive = Math.max(0.15, -ev.t);
  const size = num(ev, 'size', c.height * 3.2);
  const fr0 = atlas!.frames[HORSE[0]!]!;
  const H = size * fr0.h / fr0.w;
  const first = ctx.targets[0] ?? null;
  const dx0 = first ? first.root.x - c.root.x : c.facing, dy0 = first ? first.root.y - c.root.y : 0;
  const l0 = Math.hypot(dx0, dy0) || 1;
  let dx = dx0 / l0, dy = dy0 / l0;
  const sx = c.root.x - dx * 170, sy = c.root.y - dy * 170;
  const feetOf = (u: UnitView) => ({ x: u.root.x + u.body.x, y: u.root.y });
  // Móng trước ở mép phải khung (khoảng 96% bề ngang, cách tâm 0,44 bề ngang), móng và bánh xe ở 92% chiều cao.
  const HOOF = 0.44 * size, ANC = 0.92;
  const el = s.fx.spawn(sx, sy, { frame: HORSE[0], ramp, size, dur: 4, inten: 1.45, inten2: 1.35, from: 1, to: 1, fadeIn: 0.05, fadeAt: 0.97, soft: 0.3, anchorY: ANC, nvx: -1.4, nvy: 0.1, streak: 0.5 });
  const shadow = base.spawn(sx, sy, { frame: 'puff', ramp: 'ink', size: size * 0.9, flat: 0.18, dur: 4, alpha: 0.3, layer: 'ink', from: 1, to: 1, fadeIn: 0.03, fadeAt: 0.96 });
  if (!el) return;
  const done = new Set<UnitView>();
  let t = 0, nx = sx, ny = sy, dist = 0, dir = dx >= 0 ? 1 : -1, queue: UnitView[] | null = null, run = -1, ending = -1;
  let tTrail = 0, tDust = 0, tConf = 0;
  const SPEED = 560;
  const ram = (u: UnitView, k: number) => {
    done.add(u);
    const f = feetOf(u), cc = u.center();
    popAt(stage, s, cc.x, cc.y - 10, f.y, { size: 180, ramp: kim, bits: 6 });
    base.spawn(f.x, f.y, { frame: 'ring', ramp, size: 180, flat: 0.4, dur: 0.45, inten: 1.0, inten2: 0.45, from: 0.25, to: 1.2, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.7 });
    stage.dust.burst(f.x, f.y - 6, { count: 5, frame: 'dust', color: 0x3a2622, color2: 0x5a4038, alpha: 0.55, speed: [80, 220], life: [0.35, 0.6], spread: Math.PI * 2, flat: 0.35, gravity: -40, drag: 3, size: 0.7, size2: 1.7, priority: 0 });
    trayDrop(stage, s, u, k * 0.04);
    if (k) stage.fire({ t: 0, fx: 'shake', amount: 0.3 }, ctx);
  };
  stage.addUpdater(dt => {
    t += dt;
    let px = nx, py = ny;
    if (t < arrive) {
      const T = first ? feetOf(first) : { x: sx + dx * 520, y: sy + dy * 520 };
      // Tăng tốc từ lúc lấy đà rồi lao (ease in).
      const k = Math.pow(t / arrive, 1.6);
      nx = sx + (T.x - sx) * k; ny = sy + (T.y - sy) * k;
    } else {
      if (first && !done.has(first)) ram(first, 0);
      if (!queue) queue = live(ctx.targets).filter(u => !done.has(u)).sort((a, b) => Math.hypot(a.root.x - c.root.x, a.root.y - c.root.y) - Math.hypot(b.root.x - c.root.x, b.root.y - c.root.y));
      let step = SPEED * dt;
      while (step > 0) {
        const w = queue[0];
        if (w && !w.alive) { queue.shift(); continue; }
        if (w) {
          const f = feetOf(w), ex = f.x - nx, ey = f.y - ny, l = Math.hypot(ex, ey);
          if (l <= step) { nx = f.x; ny = f.y; step -= l; queue.shift(); ram(w, done.size); continue; }
          dx = ex / l; dy = ey / l; nx += dx * step; ny += dy * step; step = 0;
        } else {
          if (run < 0) run = 0;
          nx += dx * step; ny += dy * step; run += step; step = 0;
          if (run > 240 && ending < 0) ending = t;
        }
      }
    }
    const mx = nx - px, my = ny - py;
    if (Math.abs(mx) > 0.3) dir = mx > 0 ? 1 : -1;
    dist += Math.hypot(mx, my);
    // Khung phi theo quãng đường: 0 duỗi, 1 gom chân, 2 đáp; nhịp vó nảy xe.
    const cyc = dist / (size * 0.32);
    const idx = Math.floor(cyc) % 3;
    const bob = Math.abs(Math.sin(cyc * Math.PI)) * size * 0.012;
    const tilt = clamp(Math.atan2(my, Math.abs(mx) || 1), -0.3, 0.3);
    el.rot = dir > 0 ? tilt : Math.PI - tilt; el.flipY = dir < 0; el.ancY = dir < 0 ? 1 - ANC : ANC;
    el.x = nx - dir * HOOF; el.y = ny - bob;
    setFrame(el, HORSE[idx]!);
    if (shadow?.live) { shadow.x = el.x; shadow.y = ny - 2; }
    if (ending >= 0) {
      // Tan: erosion tiến nhanh.
      const k = (t - ending) / 0.35;
      el.i0 = el.i1 = 1.45 * (1 - k);
      if (k >= 1) { el.live = false; if (shadow) shadow.live = false; return false; }
    }
    // Lụa, bụi vó, xác pháo bay sau xe.
    tTrail -= dt; tDust -= dt; tConf -= dt;
    const back = { x: el.x - dir * size * 0.32, y: ny - H * 0.55 };
    if (tTrail <= 0) {
      tTrail = 0.07;
      const r = s.fx.spawn(back.x, back.y + rnd(-20, 20), { frame: SILK[Math.floor(rnd(0, 3))]!, ramp, size: size * rnd(0.22, 0.3), dur: 0.55, inten: 0.95, inten2: 0.6, from: 0.7, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.35, soft: 0.3, rot: dir > 0 ? rnd(-0.3, 0.3) : Math.PI + rnd(-0.3, 0.3), flipY: dir < 0, vx: -dir * 80, vy: -50, drag: 1.5, nvx: -1.4 * dir });
      if (r) ripple(stage, [r], 14, 0.6);
    }
    if (tDust <= 0) {
      tDust = 0.05;
      base.spawn(el.x + dir * size * 0.3, ny - 4, { frame: 'puff', ramp: 'ink', size: size * 0.18, flat: 0.45, dur: 0.5, alpha: 0.24, layer: 'ink', from: 0.6, to: 1.25, fadeIn: 0.05, fadeAt: 0.4, vx: -dir * 50 });
    }
    if (tConf <= 0 && t < arrive + 0.8) {
      tConf = 0.11;
      confetti(stage, s.paper, back.x, back.y - H * 0.2, ny + rnd(-10, 20), { count: 2, speed: [80, 200], up: 80, spread: 1.4, size: 22, life: 1.0 });
    }
    return t < 4;
  }, () => { el.live = false; if (shadow) shadow.live = false; });
}

/** Mâm quả rơi từ trên xuống đầu người bị húc: rơi nhanh dần, chạm thì dẹt nảy hai nhịp, khói giấy và xác pháo, tan. */
function trayDrop(stage: FxStage, s: Sys, u: UnitView, delay: number) {
  const base = stage.v2;
  const h = u.head();
  const size = u.height * 0.8, fall = 0.2, from = 300;
  const land = h.y - 6;
  const kim = s.fx.ramp('skin_lbcr_kim');
  const e = s.paper.spawn(h.x, land - from, { frame: 'lbcr_tray', ramp: 'skin_giaydo', size, dur: fall + 0.75, delay, inten: 1.0, inten2: 0.85, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.72, soft: 0.25, layer: 'ink', anchorY: 1, rot: rnd(-0.25, 0.25) });
  const glow = s.fx.spawn(h.x, land - from, { frame: 'lbcr_tray', ramp: kim, size, dur: fall + 0.75, delay, inten: 0.7, inten2: 0.4, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.7, soft: 0.3, anchorY: 1 });
  if (!e) return;
  const b = { w: e.w1, h: e.h1 }, r0 = e.rot;
  let landed = false;
  every(stage, delay + fall + 0.8, t => {
    const k = t - delay;
    if (k < 0) return true;
    let y: number, sx = 1, sy = 1;
    if (k < fall) { const q = k / fall; y = land - from * (1 - q * q); }
    else {
      y = land;
      if (!landed) {
        landed = true;
        if (base) base.spawn(h.x, land, { frame: 'dot', ramp: kim, size: size * 1.1, dur: 0.2, inten: 1.3, inten2: 0.5, from: 0.4, to: 1.1, grow: 0.3, fadeAt: 0.25, soft: 0.4 });
        confetti(stage, s.paper, h.x, land - size * 0.3, u.root.y, { count: 4, speed: [140, 300], up: 100, spread: 2, size: 22, life: 1.0 });
      }
      // Dẹt rồi bật lại, hai nhịp tắt dần.
      const q = k - fall;
      const w = Math.sin(q * 26) * Math.exp(-q * 7);
      sy = 1 - 0.28 * w; sx = 1 + 0.18 * w;
    }
    for (const x of [e, glow]) {
      if (!x?.live) continue;
      x.y = y; x.w0 = x.w1 = b.w * sx; x.h0 = x.h1 = b.h * sy; x.rot = r0 * (k < fall ? 1 : Math.exp(-(k - fall) * 10));
    }
    return e.live;
  });
}

/** Chạm chiêu thứ 4: lụa xoáy quanh người ra chiêu (tăng Công), chớp lụa ở người đầu. */
function processionHit(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const s = sys(stage), base = stage.v2;
  if (!s || !base) return;
  const ramp = s.fx.ramp(str(ev, 'ramp', 'skin_lbcr_lua'));
  const c = ctx.caster, mid = c.center();
  const els: El[] = [];
  for (let i = 0; i < 2; i++) {
    const e = s.fx.spawn(mid.x, mid.y, { frame: SILK[i]!, ramp, size: c.height * 1.1, dur: 1.1, delay: 0.15 + i * 0.05, inten: 1.0, inten2: 0.6, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.15, fadeAt: 0.5, soft: 0.3, nvx: -1, streak: 0.5, unit: c });
    if (!e) continue;
    e.orbit = 1; e.ang = i * Math.PI; e.w = 6 * c.facing; e.r0 = c.height * 0.25; e.r1 = c.height * 0.6; e.flat = 0.45; e.rotTan = 0;
    els.push(e);
  }
  ripple(stage, els, 12, 1.3);
  // Nơ hoa lụa bật nảy trên ngực (tăng Công), lắc nhẹ rồi tan.
  const h = c.head();
  const bow = s.fx.spawn(h.x, h.y + c.height * 0.3, { frame: 'lbcr_bow', ramp, size: c.height * 0.55, dur: 1.1, delay: 0.12, inten: 1.2, inten2: 0.8, from: 1, to: 1, grow: 0.01, fadeIn: 0.05, fadeAt: 0.6, soft: 0.3, unit: c, nvy: 0.3 });
  if (bow) {
    const b = { w: bow.w1, h: bow.h1 };
    every(stage, 1.3, t => {
      if (!bow.live) return false;
      const k = Math.max(0, t - 0.12);
      const sc = backOut(k / 0.25);
      bow.w0 = bow.w1 = b.w * sc; bow.h0 = bow.h1 = b.h * sc;
      bow.rot = Math.sin(k * 9) * 0.12 * Math.exp(-k * 2.5);
      return true;
    });
  }
}

/** Nạp sẵn atlas khi trận có đơn vị mặc skin này (custom/index.ts SKIN_FX_PRELOAD, BattleView gọi lúc dựng sân). */
export const SKIN_FX_PRELOAD = ensureAtlas;

export const SKIN_FX: Record<string, CustomFx> = {
  x_skin_lu_bo_chu_re_ribbon: ribbon,
  x_skin_lu_bo_chu_re_ribbon_hit: ribbonHit,
  x_skin_lu_bo_chu_re_hy_gather: hyGather,
  x_skin_lu_bo_chu_re_silk_sweep: silkSweep,
  x_skin_lu_bo_chu_re_hy_burst: hyBurst,
  x_skin_lu_bo_chu_re_procession: procession,
  x_skin_lu_bo_chu_re_procession_hit: processionHit
};
