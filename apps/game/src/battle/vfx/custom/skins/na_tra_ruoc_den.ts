// Hiệu ứng riêng của trang phục na_tra_ruoc_den, Na Tra Rước Đèn Trung Thu (mục trang
// phục). Tên x_skin_na_tra_ruoc_den_<tên>, gọi từ timeline ở battle/vfx/skills/skins/na_tra_ruoc_den.json. Cùng nhịp trúng đòn với
// chiêu gốc (ntra_basic, ntra_ult, ntra_tc), chỉ khác hình:
//   đòn thường  thương phóng đèn ông sao xoay tới mục tiêu, chạm thì bung ánh nến và giấy vụn;
//   tuyệt kỹ    sáu cánh tay linh thể cầm sáu lồng đèn quay vòng quanh người như đèn kéo quân, đèn kéo quân lục giác xoay trên
//               đầu, vòng bóng hình kéo quân quay dưới chân; ba nhịp chạm mỗi nhịp hai lồng đèn phóng tới, rồi vòng kéo quân trải
//               dưới cụm địch, lồng đèn thả bay lên làm dư âm;
//   Thiên Mệnh  Phong Hỏa Luân thành hai đèn ông sao dưới chân, trăng rằm hiện trên sân, đàn lồng đèn cá chép lượn vòng quanh Na
//               Tra rồi lao dọc cột, chạm đúng mốc, bơi chậm dần lên phía trăng rồi tan.
// Texture: sheet trắng xám nền đen ở art/vfx/skins/na_tra_ruoc_den/, đóng bằng build.py cùng thư mục thành
// atlas riêng public/vfx/skins/na_tra_ruoc_den/atlas.webp (R cường độ, G hình như atlas v2), tô dải màu lúc chạy. V2Fx của atlas này
// ghi vào lưới chung của sân (FxStage.v2With) nên không thêm draw call. Atlas nạp lười ở lần gọi đầu (trận không ai mặc skin
// thì không tải); chưa về thì dùng mảnh chung của atlas v2.
// Dải màu tra sẵn thành số lúc nạp module (rampV ngoài withRampOverride), nên tô ultRamp chung của trang phục không đè dải riêng.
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

const ID = 'na_tra_ruoc_den';

// Dải màu (mốc 0 đen, hạ bão hòa, ánh nến dịu không chói)
registerRamp('sk_ntra_den', [[0, 0x000000], [0.2, 0x2a1008], [0.45, 0x8c3f1c], [0.7, 0xd48c4a], [0.88, 0xecc994], [1, 0xfaf0dc]]);
registerRamp('sk_ntra_ca', [[0, 0x000000], [0.2, 0x2a0c08], [0.45, 0x86301e], [0.7, 0xc66a46], [0.88, 0xe8b894], [1, 0xfaeee2]]);
// Ánh trăng dùng lại dải pet_moon (bạc ngà, custom/pets.ts) vì texture dải màu chỉ có 96 hàng; tra lười ở lần dùng đầu vì pets.ts
// có thể nạp sau file này.
let moonV = -1;
const R = {
  den: rampV('sk_ntra_den'), ca: rampV('sk_ntra_ca'), ink: rampV('ink'),
  get trang() { if (moonV < 0) moonV = rampV('pet_moon'); return moonV; }
};
const rampOf = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'string' ? rampV(v) : d; };

// Atlas riêng (nạp lười)

let atlas: V2Atlas | null = null;
// Gói nạp theo trận (vfx/packs.ts, chủ là id skin trong packOwners.ts): preloadHeroes nạp sẵn khi đội hình có người mặc skin.
const pack = atlasPack(`/vfx/skins/${ID}/atlas`, a => { atlas = a; });
function ensureAtlas() {
  void pack.ensure();
}

const perStage = new WeakMap<FxStage, { fx: V2Fx; run: boolean }>();
/** V2Fx của atlas skin trên sân này (tạo lười), ghi vào lưới chung. null khi v2 tắt hoặc chưa nạp atlas. */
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

/** Chân của đơn vị kể cả lúc thân đang lướt (center tính cả body). */
const feetOf = (u: UnitView): Pt => { const c = u.center(); return { x: c.x, y: c.y + u.height * 0.5 }; };

function centroid(list: UnitView[]): Pt | null {
  const l = live(list);
  if (!l.length) return null;
  let x = 0, y = 0;
  for (const u of l) { const c = u.center(); x += c.x; y += c.y; }
  return { x: x / l.length, y: y / l.length };
}

/** Điểm nhắm: tâm mục tiêu, không có thì trước mặt theo hướng chiêu. */
const aimOf = (ctx: CastCtx, from: Pt, far = 380): Pt => centroid(ctx.targets) ?? { x: from.x + ctx.dirX * far, y: from.y + ctx.dirY * far };

/** Góc xoay và cờ lật cho mảnh nhìn sang phải đi theo hướng (dx, dy): gần nằm ngang, nghiêng tối đa tilt rad. */
function faceRot(dx: number, dy: number, fallback: number, tilt = 0.5) {
  const dir = Math.abs(dx) > 2 ? Math.sign(dx) : fallback;
  const a = clamp(Math.atan2(dy, Math.abs(dx) || 1), -tilt, tilt);
  return { dir, rot: dir > 0 ? a : Math.PI - a, flipY: dir < 0 };
}

function setFrame(el: El, name: string) {
  const f = atlas?.frames[name];
  if (f && el.frame !== f) el.frame = f;
}

/** Đặt cỡ hiện tại (bỏ pha bung) theo cỡ gốc nhân k. */
function sizeTo(el: El, base: { w: number; h: number }, k: number) { el.w0 = el.w1 = base.w * k; el.h0 = el.h1 = base.h * k; }

/** Chạy fn theo thời gian chiêu: t (giây) so với mốc chạm, bắt đầu ở -lead, dừng khi vượt end hoặc fn trả false. */
function timed(stage: FxStage, lead: number, end: number, fn: (t: number, dt: number) => boolean | void) {
  let t = -lead;
  stage.addUpdater(dt => {
    t += dt;
    if (t > end) return false;
    return fn(t, dt) !== false;
  });
}

/** Vết mực mờ dưới đất (đọc được trên nền Sơn Thủy sáng). */
function inkAt(base: V2Fx, x: number, y: number, size: number, dur: number, alpha = 0.24, delay = 0) {
  base.spawn(x, y, { frame: 'puff', ramp: R.ink, size, flat: 0.4, dur, delay, alpha, layer: 'ink', from: 0.6, to: 1.05, fadeIn: 0.1, fadeAt: 0.5 });
}

/** Đốm sáng nến nhỏ trôi (bụi sáng sau đèn bay). */
function mote(base: V2Fx, x: number, y: number, ramp: number, size = 16, vx = 0, vy = -40) {
  base.spawn(x + rnd(-6, 6), y + rnd(-6, 6), { frame: 'dot', ramp, size: size * rnd(0.7, 1.3), dur: rnd(0.3, 0.5), inten: 1.1, inten2: 0.5, from: 1, to: 0.4, fadeIn: 0.05, fadeAt: 0.35, soft: 0.3, vx, vy, drag: 1.5 });
}

/** Ánh nến và giấy vụn bung ở một điểm (dấu chạm chung của skin). */
function lanternPop(stage: FxStage, x: number, y: number, size: number, ramp = R.den, delay = 0) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  if (v) v.spawn(x, y, { frame: 'ntd_burst', ramp, size, dur: 0.45, delay, inten: 0.8, inten2: 0.4, from: 0.45, to: 1.15, grow: 0.4, fadeIn: 0.02, fadeAt: 0.32, soft: 0.32, rot: rnd(0, TAU), spin: rnd(-1.5, 1.5) });
  else base.spawn(x, y, { frame: 'dot', ramp, size: size * 0.8, dur: 0.3, delay, inten: 1.1, inten2: 0.5, from: 0.4, to: 1.2, grow: 0.3, fadeIn: 0.02, fadeAt: 0.25 });
  base.embers(x, y, { count: 4, ramp, speed: [140, 320], gravity: 260, life: 0.4, size: 30, inten: 1.05 });
}

// Đòn thường: thương phóng đèn ông sao

/**
 * Đèn ông sao (fx star, at weapon, t = -lead): hiện ở mũi thương, xoay tít bay vồng thấp tới mục tiêu đúng mốc chạm, kéo đuôi
 * bụi nến; tới nơi bung to rồi tan (dấu chạm ở fx starhit). params: lead, size.
 */
function star(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.2), size = num(ev, 'size', 84), ramp = rampOf(ev, 'ramp', R.den);
  const from = { x: p.x, y: p.y };
  const el = v
    ? v.spawn(from.x, from.y, { frame: 'ntd_star', ramp, size, dur: lead + 0.12, inten: 1.35, inten2: 1.2, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.12, fadeAt: 0.9, soft: 0.3, spin: 13 * ctx.caster.facing, nvx: -1.2 })
    : base.spawn(from.x, from.y, { frame: 'dot', ramp, size: size * 0.8, dur: lead + 0.1, inten: 1.3, from: 0.5, to: 1, fadeAt: 0.9 });
  if (!el) return;
  let acc = 0;
  timed(stage, lead, 0.12, (t, dt) => {
    if (!el.live) return false;
    const aim = aimOf(ctx, from);
    const u = clamp((t + lead) / lead, 0, 1), k = sineInOut(u);
    el.x = lerp(from.x, aim.x, k); el.y = lerp(from.y, aim.y, k) - Math.sin(u * Math.PI) * 38;
    acc += dt;
    if (acc > 0.025 && u < 1) { acc = 0; mote(base, el.x, el.y, ramp, 18, -ctx.dirX * 60, -30); }
    if (t >= 0) { el.live = false; return false; }
  });
}

/** Chạm đèn ông sao (fx starhit, at target): sao bung to xoay chậm, ánh nến và giấy vụn, vòng sáng nhỏ dưới chân. */
function starHit(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', R.den), size = num(ev, 'size', 84);
  if (v) v.spawn(p.x, p.y, { frame: 'ntd_star', ramp, size: size * 1.2, dur: 0.38, inten: 1.0, inten2: 0.5, from: 0.9, to: 1.6, grow: 0.5, fadeIn: 0.01, fadeAt: 0.2, soft: 0.35, spin: 4, nvx: -1.5 });
  lanternPop(stage, p.x, p.y, size * 1.9, ramp);
  base.spawn(p.x, p.feet, { frame: 'ring', ramp, size: 150, flat: 0.42, dur: 0.45, inten: 0.95, inten2: 0.4, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
  inkAt(base, p.x, p.feet, 130, 0.7, 0.2);
}

// Tuyệt kỹ: sáu tay sáu lồng đèn như đèn kéo quân

const KQ = ['ntd_kq0', 'ntd_kq1', 'ntd_kq2'];
/** Ba nhịp chạm của chiêu gốc (giây so với mốc chạm), mỗi nhịp hai lồng đèn phóng đi. */
const BEATS = [-0.22, -0.14, 0];

/**
 * Sáu tay lồng đèn (fx arms, at casterCenter, t = -lead): đèn kéo quân lục giác hiện trên đầu xoay nhanh dần (chuỗi 3 khung lật,
 * lục giác nên lặp liền), sáu cánh tay linh thể mỗi tay một lồng đèn quay vòng quanh người trên mặt elip như vành kéo quân, vòng
 * bóng hình kéo quân quay dưới chân. Mỗi nhịp chạm hai tay vươn dài, hai lồng đèn phóng tới mục tiêu. params: lead, reach (px tay),
 * size (đèn kéo quân).
 */
function arms(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.42), reach = num(ev, 'reach', 120), kqSize = num(ev, 'size', 150);
  const c = ctx.caster, H = c.height, face = c.facing;
  const ramp = rampOf(ev, 'ramp', R.den);
  const feet = feetOf(c);
  base.wisp(p.x, p.y, { count: 4, radius: 80, dur: lead, speed: 5 * face, size: 110, ramp, inten: 0.9, inward: true });
  base.sigil(feet.x, feet.y, { size: 210, dur: lead + 0.7, spin: 1.2 * face, ramp, inten: 0.85 });
  if (!v) {
    for (const b of BEATS) base.spawn(p.x, p.y, { frame: 'dot', ramp, size: 120, dur: 0.25, delay: lead + b, inten: 1.1, fadeAt: 0.3 });
    return;
  }
  // Vòng bóng hình kéo quân dưới chân: quay trong mặt sàn.
  v.spawn(feet.x, feet.y, { frame: 'ntd_ring', ramp, size: 270, flat: 0.42, dur: lead + 0.75, inten: 1.0, inten2: 0.6, from: 0.6, to: 1.05, grow: 0.3, fadeIn: 0.15, fadeAt: 0.7, soft: 0.3, spin: 1.6 * face, layer: 'ground' });
  // Đèn kéo quân trên đầu.
  const kq = v.spawn(p.x, p.y - H * 0.85, { frame: KQ[0], ramp, size: kqSize, dur: lead + 0.8, inten: 1.05, inten2: 0.9, from: 0.3, to: 1, grow: 0.35, fadeIn: 0.2, fadeAt: 0.72, soft: 0.3, nvy: 0.4 });
  // Sáu tay linh thể (dải trăng nhạt, như bóng) mỗi tay xách một lồng đèn ấm ở đầu tay; góc quanh người tính mỗi khung.
  const N = 6, FLAT = 0.5;
  const armRamp = rampOf(ev, 'armRamp', R.trang);
  const hands: El[] = [], lamps: Array<El | null> = [];
  for (let i = 0; i < N; i++) {
    const a = v.spawn(p.x, p.y, { frame: 'ntd_arm', ramp: armRamp, size: reach, dur: lead + 0.55, delay: i * 0.025, inten: 0.95, inten2: 0.75, from: 1, to: 1, grow: 0.01, fadeIn: 0.25, fadeAt: 0.62, soft: 0.32, nvx: -0.8 });
    if (!a) continue;
    hands.push(a);
    lamps.push(v.spawn(p.x, p.y, { frame: 'ntd_lantern', ramp, size: 44, dur: lead + 0.55, delay: i * 0.025, inten: 1.2, inten2: 1.0, from: 0.5, to: 1, grow: 0.3, fadeIn: 0.2, fadeAt: 0.66, soft: 0.3 }));
  }
  const armBase = hands[0] ? { w: hands[0].w1, h: hands[0].h1 } : { w: reach, h: reach * 0.4 };
  let ang = Math.random() * TAU, beat = 0, kqPhase = 0, acc = 0;
  const thrust = new Float32Array(N), gone = new Float32Array(N);
  const tips: Pt[] = Array.from({ length: N }, () => ({ x: p.x, y: p.y }));
  timed(stage, lead, 0.62, (t, dt) => {
    const cc = c.center();
    // Quay nhanh dần tới mốc chạm (vành kéo quân), chậm lại sau.
    const spin = t < 0 ? lerp(1.8, 6.5, sineInOut((t + lead) / lead)) : 6.5 * Math.max(0.15, 1 - t / 0.5);
    ang += spin * dt * face;
    for (let i = 0; i < hands.length; i++) {
      const el = hands[i]!;
      thrust[i] = Math.max(0, thrust[i]! - dt * 5);
      gone[i] = Math.max(0, gone[i]! - dt);
      const th = ang + i * TAU / N;
      const gx = Math.cos(th), gy = Math.sin(th) * FLAT;
      const len = Math.hypot(gx, gy) || 1;
      const k = 1 + 0.45 * expoOut(thrust[i]!);
      const L = armBase.w * k * (0.55 + 0.45 * len);
      // Tay mọc ra từ thân (vai ở gần tâm), quay vòng; tay phía sau mờ hơn.
      el.x = cc.x + gx / len * L * 0.5; el.y = cc.y - 4 + gy / len * L * 0.5;
      const fr = faceRot(gx, gy, 1, 1.4);
      el.rot = fr.rot; el.flipY = fr.flipY;
      el.w0 = el.w1 = L; el.h0 = el.h1 = armBase.h * (0.9 + 0.1 * k);
      el.alpha = gy < 0 ? 0.55 : 0.9;
      const tip = tips[i]!;
      tip.x = cc.x + gx / len * L * 0.86; tip.y = cc.y - 4 + gy / len * L * 0.86 + 14;
      const lp = lamps[i];
      if (lp?.live) {
        lp.x = tip.x; lp.y = tip.y; lp.rot = Math.sin((t + lead) * 9 + i) * 0.25;
        // Lồng đèn vừa phóng đi thì đầu tay trống một lúc rồi đèn mới hiện lại.
        lp.alpha = (gy < 0 ? 0.65 : 1) * (gone[i]! > 0 ? 0 : 1);
      }
    }
    // Nhịp chạm: hai tay ở phía mục tiêu vươn ra, hai lồng đèn rời tay phóng tới.
    while (beat < BEATS.length && t >= BEATS[beat]! - 0.06) {
      const aim = aimOf(ctx, cc);
      const want = Math.atan2((aim.y - cc.y) / FLAT, aim.x - cc.x);
      const order = [...Array(hands.length).keys()].filter(i => gone[i]! <= 0)
        .sort((x, y) => Math.abs(angDiff(ang + x * TAU / N, want)) - Math.abs(angDiff(ang + y * TAU / N, want)));
      for (const i of order.slice(0, 2)) {
        thrust[i] = 1; gone[i] = 0.18;
        flyLantern(stage, v, base, { ...tips[i]! }, ctx, 0.07 + (i % 2) * 0.02, ramp);
      }
      beat++;
    }
    if (kq?.live) {
      // Đèn kéo quân xoay theo cùng nhịp: 3 khung một phần ba mặt, nhanh dần.
      kqPhase += spin * 0.55 * dt;
      setFrame(kq, KQ[Math.floor(kqPhase * 3) % 3]!);
      kq.x = cc.x; kq.y = cc.y - H * 0.85 - Math.sin((t + lead) * 3) * 6;
    }
    acc += dt;
    if (acc > 0.06 && t < 0.3) { acc = 0; const tp = tips[Math.floor(rnd(0, N))]!; mote(base, tp.x, tp.y, ramp, 16, 0, -50); }
  });
}

const angDiff = (a: number, b: number) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/** Một lồng đèn tròn phóng từ đầu tay tới mục tiêu chính trong dur giây rồi bung ánh nến. */
function flyLantern(stage: FxStage, v: V2Fx, base: V2Fx, from: Pt, ctx: CastCtx, dur: number, ramp: number) {
  const el = v.spawn(from.x, from.y, { frame: 'ntd_lantern', ramp, size: 56, dur: dur + 0.05, inten: 1.15, inten2: 1.0, from: 0.7, to: 1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.92, soft: 0.3, spin: rnd(-6, 6) });
  if (!el) return;
  let t = 0;
  const aim0 = aimOf(ctx, from);
  const aim = { x: aim0.x + rnd(-24, 24), y: aim0.y + rnd(-30, 20) };
  stage.addUpdater(dt => {
    t += dt;
    const u = Math.min(1, t / dur), k = u * u;
    el.x = lerp(from.x, aim.x, k); el.y = lerp(from.y, aim.y, k) - Math.sin(u * Math.PI) * 26;
    mote(base, el.x, el.y, ramp, 12, 0, -20);
    if (u >= 1) { el.live = false; lanternPop(stage, aim.x, aim.y, 90, ramp); return false; }
    return el.live;
  });
}

/**
 * Chạm Tam Đầu Lục Tý (fx kqhit, at targetsFeet): vòng bóng hình kéo quân lớn trải dưới cụm địch quay nhanh rồi chậm dần, ánh
 * nến bung trên từng người, lưỡi lửa nến thấp; dư âm lồng đèn thả bay lên từ chỗ trúng.
 */
function kqHit(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', R.den), size = num(ev, 'size', 340);
  if (v) v.spawn(p.x, p.feet, { frame: 'ntd_ring', ramp, size, flat: 0.42, dur: 1.1, inten: 1.1, inten2: 0.55, from: 0.4, to: 1.1, grow: 0.4, fadeIn: 0.02, fadeAt: 0.45, soft: 0.3, spin: 1.4 * ctx.caster.facing, layer: 'ground' });
  base.spawn(p.x, p.feet, { frame: 'ring', ramp, size: size * 0.9, flat: 0.42, dur: 0.55, inten: 1.0, inten2: 0.4, from: 0.25, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
  inkAt(base, p.x, p.feet, size * 0.95, 1.1, 0.24);
  for (const [i, u] of live(ctx.targets).entries()) {
    const cc = u.center();
    lanternPop(stage, cc.x, cc.y, 130, ramp, i * 0.03);
    base.flames(u.root.x, u.root.y, { count: 3, radius: 36, height: 70, dur: 0.3, life: 0.55, ramp, inten: 0.9, delay: 0.05 });
    // Dư âm: hai lồng đèn nhỏ thả bay lên, lắc nhẹ.
    if (v) for (let k = 0; k < 2; k++) {
      const x0 = cc.x + rnd(-36, 36);
      const el = v.spawn(x0, cc.y - 20, { frame: 'ntd_lantern', ramp, size: rnd(34, 44), dur: 1.3, delay: 0.15 + k * 0.12 + i * 0.04, inten: 1.0, inten2: 0.6, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.15, fadeAt: 0.55, soft: 0.3, vy: -70, drag: 0.4 });
      if (el) { const ph = rnd(0, TAU); let t = 0; stage.addUpdater(dt => { t += dt; if (!el.live) return false; el.rot = Math.sin(t * 4 + ph) * 0.18; el.x = x0 + Math.sin(t * 2.2 + ph) * 10; return true; }); }
    }
  }
}

// Thiên Mệnh: Phong Hỏa Luân thành đèn ông sao, đàn cá chép dưới trăng

/**
 * Hai đèn ông sao dưới chân thay bánh xe lửa (fx feetstars, at caster): xoay tít theo chân lúc lướt tới, lướt về, rơi bụi nến
 * khi chạy. params: dur, size.
 */
function feetStars(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const dur = num(ev, 'dur', 1.05), size = num(ev, 'size', 62), ramp = rampOf(ev, 'ramp', R.den);
  const c = ctx.caster, face = c.facing;
  const els: El[] = [];
  for (let i = 0; i < 2; i++) {
    const f = feetOf(c);
    const el = v
      ? v.spawn(f.x, f.y, { frame: 'ntd_star', ramp, size, dur, inten: 1.05, inten2: 0.9, from: 0.4, to: 1, grow: 0.25, fadeIn: 0.12, fadeAt: 0.8, soft: 0.3, spin: (14 + i * 3) * face })
      : base.spawn(f.x, f.y, { frame: 'dot', ramp, size, dur, inten: 1.1, fadeAt: 0.8 });
    if (el) els.push(el);
  }
  let t = 0, acc = 0, last = feetOf(c);
  stage.addUpdater(dt => {
    t += dt;
    const f = feetOf(c);
    for (const [i, el] of els.entries()) { el.x = f.x + (i ? 22 : -22) * face; el.y = f.y - 10 + (i ? 4 : -2); }
    const moved = Math.hypot(f.x - last.x, f.y - last.y);
    last = f;
    acc += dt;
    if (acc > 0.03 && (moved > 2 || acc > 0.1)) { acc = 0; mote(base, f.x, f.y - 10, ramp, 18, -face * 80, -30); }
    return t < dur && els.some(e => e.live);
  });
}

/** Chỗ trăng: trên cao giữa người tung và mục tiêu, kẹp trong sân. */
function moonPos(ctx: CastCtx): Pt {
  const c = ctx.caster.center();
  const a = aimOf(ctx, c, 420);
  return { x: clamp((c.x + a.x) / 2, 160, 560), y: clamp(Math.min(c.y, a.y) - 300, 150, 1100) };
}

/** Trăng rằm (fx moon, at caster): hiện dần trên cao, quầng mờ, đứng suốt chiêu rồi tan. params: dur, size. */
function moon(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const dur = num(ev, 'dur', 1.9), size = num(ev, 'size', 250), ramp = rampOf(ev, 'ramp', R.trang);
  const m = moonPos(ctx);
  base.spawn(m.x, m.y, { frame: 'dot', ramp, size: size * 2.1, dur, inten: 0.42, inten2: 0.3, from: 0.8, to: 1.05, grow: 0.5, fadeIn: 0.22, fadeAt: 0.7, soft: 0.4, vy: -8 });
  if (v) v.spawn(m.x, m.y, { frame: 'ntd_moon', ramp, size, dur, inten: 0.7, inten2: 0.6, from: 0.92, to: 1, grow: 0.6, fadeIn: 0.25, fadeAt: 0.72, soft: 0.25, vy: -8, nvx: 0.08, nvy: 0.04 });
  else base.spawn(m.x, m.y, { frame: 'dot', ramp, size, dur, inten: 1, fadeIn: 0.25, fadeAt: 0.72, vy: -8 });
}

const CARP = ['ntd_carp0', 'ntd_carp1', 'ntd_carp2', 'ntd_carp1'];

/**
 * Đàn lồng đèn cá chép (fx carps, at caster, t = -lead): hiện quanh Na Tra lượn một vòng, rồi lao dọc cột tới mục tiêu (con đầu
 * tới đúng mốc chạm), bơi tiếp chậm dần, lượn lên phía trăng rồi tan. Thân uốn bằng chuỗi khung (đuôi lên, thẳng, đuôi xuống)
 * lật nhanh theo tốc độ bơi; mũi hướng theo đường bơi. params: lead, count, size.
 */
function carps(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.36), n = num(ev, 'count', 6), size = num(ev, 'size', 128);
  const ramp = rampOf(ev, 'ramp', R.ca), glow = R.den;
  const c = ctx.caster, face = c.facing;
  const c0 = c.center();
  base.wisp(c0.x, c0.y, { count: 4, radius: 90, dur: lead, speed: 6 * face, size: 120, ramp: glow, inten: 0.9, inward: true });
  if (!v) return;
  const mp = moonPos(ctx);
  const fish: Array<{ el: El; off: number; ph: number; delay: number; x: number; y: number; px: number; py: number }> = [];
  for (let i = 0; i < n; i++) {
    const el = v.spawn(c0.x, c0.y, { frame: CARP[0], ramp, size: size * rnd(0.85, 1.08), dur: lead + 1.25, delay: 0, inten: 1.3, inten2: 1.1, from: 0.5, to: 1, grow: 0.3, fadeIn: 0.15, fadeAt: 0.78, soft: 0.2, nvx: -0.35, nvy: 0.05 });
    if (el) fish.push({ el, off: (i - (n - 1) / 2) * 52, ph: (i / n) * TAU, delay: (i % 3) * 0.035 + Math.floor(i / 3) * 0.05, x: c0.x, y: c0.y, px: c0.x, py: c0.y });
  }
  const dart = 0.17;
  let acc = 0;
  timed(stage, lead, 1.25, (t, dt) => {
    const cc = c.center();
    const aim = aimOf(ctx, cc, 420);
    // Pháp tuyến của hướng bơi (dọc cột) để xếp đàn thành hàng rộng.
    const ux = ctx.dirX, uy = ctx.dirY, nx = -uy, ny = ux;
    for (const f of fish) {
      const el = f.el;
      if (!el.live) continue;
      const tt = t - f.delay;
      let x: number, y: number;
      const orbit = (tt + lead) * 7 * face + f.ph;
      const ox = cc.x + Math.cos(orbit) * 95, oy = cc.y - 10 + Math.sin(orbit) * 42;
      const tgt = { x: aim.x + nx * f.off, y: aim.y + ny * f.off * 0.6 };
      if (tt < -dart) { x = ox; y = oy; }
      else if (tt < 0) {
        const k = (tt + dart) / dart;
        const kk = k * k * (3 - 2 * k);
        x = lerp(ox, tgt.x, kk); y = lerp(oy, tgt.y, kk) - Math.sin(k * Math.PI) * 30;
      } else {
        // Bơi qua mục tiêu, chậm dần, lượn sóng, nổi dần về phía trăng.
        const s = 1 - Math.exp(-tt * 2.6);
        const d = s * 330;
        const rise = sineInOut(tt / 1.1);
        x = tgt.x + ux * d + Math.sin(tt * 7 + f.ph) * 18 * nx;
        y = tgt.y + uy * d + Math.sin(tt * 7 + f.ph) * 18 * ny;
        x = lerp(x, mp.x + f.off * 2.6, rise * 0.5); y = lerp(y, mp.y + 110 + Math.abs(f.off) * 0.8, rise * 0.55);
      }
      f.px = f.x; f.py = f.y; f.x = x; f.y = y;
      el.x = x; el.y = y;
      const vx = (f.x - f.px) / Math.max(1e-4, dt), vy = (f.y - f.py) / Math.max(1e-4, dt);
      const sp = Math.hypot(vx, vy);
      if (sp > 20) { const r = faceRot(vx, vy, face, 0.6); el.rot = r.rot; el.flipY = r.flipY; }
      // Uốn thân: nhịp quẫy nhanh theo tốc độ.
      const hz = clamp(4 + sp / 140, 4, 16);
      setFrame(el, CARP[Math.floor((tt + lead) * hz + f.ph * 2) & 3]!);
    }
    acc += dt;
    if (acc > 0.045) {
      acc = 0;
      for (const f of fish) if (f.el.live && f.el.alpha > 0) mote(base, f.x - Math.cos(f.el.rot) * 30, f.y, glow, 15, 0, -25);
    }
  });
}

/** Chạm Phong Hỏa Luân bản đèn (fx tchit, at target): gợn ánh trăng dưới chân, ánh nến bung, vảy sáng rơi. */
function tcHit(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', R.den);
  for (let k = 0; k < 2; k++) base.spawn(p.x, p.feet, { frame: 'ring', ramp: R.trang, size: 190 + k * 70, flat: 0.42, dur: 0.6, delay: k * 0.12, inten: 0.85, inten2: 0.3, from: 0.3, to: 1.1, grow: 0.6, fadeIn: 0.02, fadeAt: 0.35, layer: 'ground' });
  lanternPop(stage, p.x, p.y, 190, ramp);
  inkAt(base, p.x, p.feet, 160, 0.9, 0.22);
}

/** Nạp sẵn atlas khi trận có đơn vị mặc skin này (custom/index.ts SKIN_FX_PRELOAD, BattleView gọi lúc dựng sân). */
export const SKIN_FX_PRELOAD = ensureAtlas;

export const SKIN_FX: Record<string, CustomFx> = {
  [`x_skin_${ID}_star`]: star,
  [`x_skin_${ID}_starhit`]: starHit,
  [`x_skin_${ID}_arms`]: arms,
  [`x_skin_${ID}_kqhit`]: kqHit,
  [`x_skin_${ID}_feetstars`]: feetStars,
  [`x_skin_${ID}_moon`]: moon,
  [`x_skin_${ID}_carps`]: carps,
  [`x_skin_${ID}_tchit`]: tcHit
};
