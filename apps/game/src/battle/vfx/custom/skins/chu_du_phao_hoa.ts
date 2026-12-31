// Hiệu ứng riêng của trang phục chu_du_phao_hoa, Chu Du Pháo Hoa Giao Thừa (mục trang
// phục). Tên x_skin_chu_du_phao_hoa_<tên>, gọi từ timeline ở battle/vfx/skills/skins/chu_du_phao_hoa.json. Cùng anim, mốc chạm với
// chiêu gốc (cd_basic, cd_ult, cd_tc), chỉ khác hình: lửa của Chu Du thành pháo hoa giao thừa.
//   đòn thường  quả pháo phóng từ chùm ống pháo, bay vòng cung đúng thời gian bay của sim, chạm thì nổ một bông hoa nhỏ;
//   tuyệt kỹ    châm ngòi, cả chùm ống phụt từng quả lên trời, dàn pháo hoa cúc nổ thành hàng trên đầu hàng địch đúng mốc chạm,
//               rủ liễu, mưa kim tuyến rơi xuống người trúng;
//   Siêu Việt   đồng hồ đếm ngược hiện trên trời, kim nhảy ba nấc theo ba chữ số 3, 2, 1 viết bằng que pháo bông; tới mốc chạm
//               đồng hồ vỡ, cả bầu trời nổ pháo hoa nhiều đợt, pháo phụt từ dưới sân lên, mưa kim tuyến phủ cả đội địch.
// Texture: sheet trắng xám nền đen ở art/vfx/skins/chu_du_phao_hoa/, đóng bằng build.py cùng thư mục thành
// atlas riêng public/vfx/skins/chu_du_phao_hoa/atlas.webp (R cường độ, G hình như atlas v2), tô dải màu lúc chạy. V2Fx của atlas này
// ghi vào lưới chung của sân (FxStage.v2With) nên không thêm draw call. Atlas nạp lười ở lần gọi đầu (trận không ai mặc skin thì
// không tải); chưa về thì dùng mảnh chung của atlas v2.
// Dải màu tra sẵn thành số lúc nạp module (rampV ngoài withRampOverride), nên tô ultRamp chung của trang phục không đè dải riêng.
import type { CastCtx, FxPoint, FxStage } from '../../FxStage';
import type { FxEvent } from '../../types';
import type { CustomFx } from '../types';
import type { UnitView } from '../../../UnitView';
import { expoOut } from '../../material/V2Fx';
import type { V2Fx } from '../../material/V2Fx';
import type { V2Tex } from '../../material/tex';
import { registerRamp, rampV } from '../../material/ramps';
import { atlasPack } from '../../packs';
import type { V2Atlas } from '../../packs';
import { LOGICAL_W } from '../../../layout';

const ID = 'chu_du_phao_hoa';

// Dải màu (mốc 0 đen, hạ bão hòa: đỏ son trầm, vàng đồng xỉn, nấc cuối ngà)
registerRamp('sk_cdph_son', [[0, 0x000000], [0.2, 0x2a0c08], [0.45, 0x8a2e1e], [0.7, 0xc46a44], [0.88, 0xe6be98], [1, 0xf8ecde]]);
registerRamp('sk_cdph_dong', [[0, 0x000000], [0.2, 0x22160a], [0.45, 0x7a5428], [0.7, 0xbc8e52], [0.88, 0xe0c696], [1, 0xf6eedc]]);
const R = { son: rampV('sk_cdph_son'), dong: rampV('sk_cdph_dong'), ink: rampV('ink') };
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
    s = { fx: stage.v2With(tex, 160), run: false };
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
/** Nảy quá đà rồi về (backOut), cho chữ số và mặt đồng hồ bật ra. */
const backOut = (k: number) => { const s = 2.2; const u = k - 1; return 1 + (s + 1) * u * u * u + s * u * u; };

function centroid(list: UnitView[]): Pt | null {
  const l = live(list);
  if (!l.length) return null;
  let x = 0, y = 0;
  for (const u of l) { const c = u.center(); x += c.x; y += c.y; }
  return { x: x / l.length, y: y / l.length };
}

/** Điểm nhắm: tâm mục tiêu, không có thì trước mặt theo hướng chiêu. */
const aimOf = (ctx: CastCtx, from: Pt, far = 380): Pt => centroid(ctx.targets) ?? { x: from.x + ctx.dirX * far, y: from.y + ctx.dirY * far };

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

/** Vết khói mực mờ dưới đất (đọc được trên nền Sơn Thủy sáng). */
function inkAt(base: V2Fx, x: number, y: number, size: number, dur: number, alpha = 0.22, delay = 0) {
  base.spawn(x, y, { frame: 'puff', ramp: R.ink, size, flat: 0.4, dur, delay, alpha, layer: 'ink', from: 0.6, to: 1.05, fadeIn: 0.1, fadeAt: 0.5 });
}

/** Hạt kim tuyến nhỏ trôi (đuôi pháo, bụi sáng). */
function mote(base: V2Fx, x: number, y: number, ramp: number, size = 14, vx = 0, vy = 30) {
  base.spawn(x + rnd(-4, 4), y + rnd(-4, 4), { frame: 'dot', ramp, size: size * rnd(0.7, 1.3), dur: rnd(0.25, 0.45), inten: 1.15, inten2: 0.5, from: 1, to: 0.35, fadeIn: 0.03, fadeAt: 0.3, soft: 0.3, vx, vy, ay: 160, drag: 1.2 });
}

const BURST = ['cdph_burst0', 'cdph_burst1', 'cdph_burst2'];

/**
 * Một bông pháo hoa cúc nổ tại (x, y): chuỗi 3 khung lật (chớm nổ, nở tròn, rủ liễu) theo thời gian, cỡ nở dần, rủ thì trôi
 * xuống; lõi chớp nhỏ, hạt kim tuyến rơi. Không có atlas thì chỉ chớp chấm chung.
 */
function bloom(stage: FxStage, x: number, y: number, size: number, ramp: number, delay = 0, life = 0.95) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  base.spawn(x, y, { frame: 'dot', ramp, size: size * 0.45, dur: 0.22, delay, inten: 1.3, inten2: 0.4, from: 0.3, to: 1.2, grow: 0.3, fadeIn: 0.01, fadeAt: 0.2, soft: 0.35 });
  if (!v) return;
  const el = v.spawn(x, y, { frame: BURST[0], ramp, size: size * 0.6, dur: life, delay, inten: 1.25, inten2: 0.55, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.55, soft: 0.28, nvy: 0.3 });
  if (!el) return;
  const bw = el.w1 / 0.6, bh = el.h1 / 0.6;
  const rot = rnd(-0.25, 0.25);
  el.rot = rot;
  let t = -delay;
  let shed = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (!el.live) return false;
    if (t < 0) return true;
    const u = t / life;
    // Khung: 0 tới 0,1 chớm nổ, 0,1 tới 0,45 nở tròn, sau đó rủ liễu; cỡ bung nhanh rồi nở chậm.
    setFrame(el, BURST[u < 0.1 ? 0 : u < 0.45 ? 1 : 2]!);
    sizeTo(el, { w: bw, h: bh }, lerp(0.55, 1, expoOut(Math.min(1, u / 0.35))) + 0.08 * u);
    if (u > 0.45) el.y = y + (u - 0.45) * 60;
    shed += dt;
    if (u > 0.2 && u < 0.85 && shed > 0.05) { shed = 0; mote(base, x + rnd(-0.4, 0.4) * size, y + rnd(-0.1, 0.4) * size, ramp, 12, rnd(-20, 20), 40); }
    return true;
  });
}

/** Quả pháo bay từ a tới b trong dur giây theo cung cao arc (px), mũi theo hướng bay, kéo hạt kim tuyến; tới nơi gọi done. */
function rocket(stage: FxStage, a: Pt, b: Pt, dur: number, arc: number, ramp: number, size: number, delay = 0, done?: () => void) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const el = v
    ? v.spawn(a.x, a.y, { frame: 'cdph_rocket', ramp, size, dur: dur + 0.04, delay, inten: 1.3, inten2: 1.1, from: 0.6, to: 1, grow: 0.2, fadeIn: 0.04, fadeAt: 0.94, soft: 0.25, nvx: -1.4 })
    : base.spawn(a.x, a.y, { frame: 'dot', ramp, size: size * 0.3, dur: dur + 0.04, delay, inten: 1.3, fadeAt: 0.94 });
  let t = -delay, acc = 0, px = a.x, py = a.y, fired = false;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    const u = Math.min(1, t / dur);
    const x = lerp(a.x, b.x, u), y = lerp(a.y, b.y, u) - Math.sin(u * Math.PI) * arc;
    if (el?.live) {
      el.x = x; el.y = y;
      if (Math.abs(x - px) + Math.abs(y - py) > 0.3) el.rot = Math.atan2(y - py, x - px);
    }
    acc += dt;
    if (acc > 0.02 && u < 1) { acc = 0; mote(base, x, y, ramp, 12, -(x - px) * 8, -(y - py) * 8 + 20); }
    px = x; py = y;
    if (u >= 1) {
      if (el) el.live = false;
      if (!fired) { fired = true; done?.(); }
      return false;
    }
    return true;
  });
}

// Đòn thường: quả pháo vòng cung nổ hoa nhỏ

/**
 * Quả pháo (fx shot, at weapon, ở muzzle của đạn): phụt từ chùm ống pháo, bay vòng cung tới mục tiêu đúng thời gian bay của sim
 * (khoảng cách chân tới chân chia 950 px/giây như PROJECTILE_SPEED), ngòi xì kim tuyến ở miệng ống. params: size, arc.
 */
function shot(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const base = stage.v2;
  if (!base) return;
  const c = ctx.caster, tip = c.weaponTip();
  const u = ctx.targets[0];
  const end = u ? u.center() : { x: tip.x + c.facing * 300, y: tip.y };
  const flight = u ? Math.max(0.05, Math.hypot(u.root.x - c.root.x, u.root.y - c.root.y) / 950) : 0.3;
  const ramp = rampOf(ev, 'ramp', R.son);
  const dist = Math.hypot(end.x - tip.x, end.y - tip.y);
  // Ngòi xì ở miệng ống.
  base.embers(tip.x, tip.y, { count: 4, ramp: R.dong, speed: [60, 180], angle: -Math.PI / 2, spread: 2.2, gravity: 300, life: 0.3, size: 22, inten: 1.05 });
  base.spawn(tip.x, tip.y, { frame: 'dot', ramp: R.dong, size: 70, dur: 0.18, inten: 1.1, inten2: 0.3, from: 0.4, to: 1.1, fadeIn: 0.01, fadeAt: 0.2 });
  rocket(stage, tip, end, flight, num(ev, 'arc', Math.min(150, dist * 0.32 + 30)), ramp, num(ev, 'size', 96));
}

/** Chạm quả pháo (fx pop, at target): bông hoa pháo nhỏ nổ trên thân (chuỗi lật cỡ nhỏ), hoa mẫu đơn chớp, kim tuyến rơi. */
function pop(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', R.son), size = num(ev, 'size', 150);
  bloom(stage, p.x, p.y - 10, size, ramp, 0, 0.6);
  if (v) v.spawn(p.x, p.y - 10, { frame: 'cdph_peony', ramp: R.dong, size: size * 0.55, dur: 0.3, inten: 1.1, inten2: 0.3, from: 0.4, to: 1.05, grow: 0.3, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: rnd(0, TAU), spin: 2 });
  base.embers(p.x, p.y, { count: 4, ramp, speed: [100, 260], gravity: 420, life: 0.45, size: 22, inten: 1.0 });
  inkAt(base, p.x, p.feet, 110, 0.6, 0.18);
}

// Tuyệt kỹ: dàn pháo hoa nổ thành hàng trên đầu địch

/** Hàng điểm nổ trên đầu cụm mục tiêu: trải đều theo bề ngang cụm (rộng tối thiểu), cao hơn đỉnh đầu cao nhất. */
function skyRow(ctx: CastCtx, n: number, lift: number): Pt[] {
  const l = live(ctx.targets);
  const c0 = ctx.caster.center();
  const pts = l.length ? l.map(u => u.center()) : [aimOf(ctx, c0)];
  let x0 = Math.min(...pts.map(q => q.x)), x1 = Math.max(...pts.map(q => q.x));
  const top = Math.min(...(l.length ? l.map(u => u.center().y - u.height * 0.55) : pts.map(q => q.y - 80)));
  const mid = (x0 + x1) / 2, half = Math.max(150, (x1 - x0) / 2 + 60);
  x0 = clamp(mid - half, 60, LOGICAL_W - 60); x1 = clamp(mid + half, 60, LOGICAL_W - 60);
  // Địch ở sát mép trên sân (hàng địch phía trên màn) thì hàng nổ hạ xuống ngang ngực để không ra ngoài khung.
  const y = Math.max(200, top - lift);
  return Array.from({ length: n }, (_, i) => ({ x: lerp(x0, x1, n > 1 ? i / (n - 1) : 0.5) + rnd(-12, 12), y: y + (i % 2 ? -26 : 0) + rnd(-10, 10) }));
}

/**
 * Dàn pháo (fx barrage, at caster, t = -lead): châm ngòi ở chùm ống (ngòi xì, vòng đồng dưới chân), rồi từng quả phụt lên trời
 * theo nhịp, vồng cao tới hàng điểm trên đầu địch, tới nơi đúng mốc chạm thì nổ cúc lần lượt trái sang phải; mưa kim tuyến rủ
 * xuống người trúng. params: lead, count, size, lift.
 */
function barrage(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.42), n = num(ev, 'count', 6), size = num(ev, 'size', 300), lift = num(ev, 'lift', 120);
  const c = ctx.caster, face = c.facing;
  const feet = { x: c.root.x, y: c.root.y };
  base.sigil(feet.x, feet.y, { size: 200, dur: lead + 0.6, spin: 1.4 * face, ramp: R.dong, inten: 0.85 });
  base.wisp(c.center().x, c.center().y, { count: 3, radius: 70, dur: lead, speed: 5 * face, size: 100, ramp: R.son, inten: 0.85, inward: true });
  // Ngòi xì suốt lúc lấy đà ở mũi chùm ống.
  timed(stage, lead, -0.12, (t, dt) => {
    const tip = c.weaponTip();
    if (Math.random() < dt * 40) base.embers(tip.x, tip.y, { count: 1, ramp: R.dong, speed: [60, 200], angle: -Math.PI / 2, spread: 2.6, gravity: 320, life: 0.3, size: 18, inten: 1.05 });
    void t;
  });
  // Hàng điểm nổ lấy lúc phóng (cụm có thể đổi khi impact cập nhật danh sách trúng, chỗ nổ vẫn ở trên đầu cụm cũ là đủ).
  const row = skyRow(ctx, n, lift);
  // Quả i phóng ở -lead + 0,06 + i * 0,035 và tới nơi ở -0,05 + i * 0,05 (nổ lần lượt quanh mốc chạm).
  for (let i = 0; i < n; i++) {
    const launch = -lead + 0.06 + i * 0.035, arrive = -0.05 + i * 0.05;
    const dst = row[i]!;
    const ramp = i % 2 ? R.dong : R.son;
    timed(stage, lead, launch + 0.1, t => {
      if (t < launch) return true;
      const tip = c.weaponTip();
      base.spawn(tip.x, tip.y, { frame: 'dot', ramp: R.dong, size: 60, dur: 0.14, inten: 1.1, inten2: 0.3, from: 0.4, to: 1, fadeIn: 0.01, fadeAt: 0.2 });
      rocket(stage, tip, dst, arrive - launch, 140 + i * 12, ramp, 110, 0, () => {
        bloom(stage, dst.x, dst.y, size * rnd(0.9, 1.1), ramp, 0, 1.0);
        if (v) {
          v.spawn(dst.x, dst.y, { frame: 'cdph_ring', ramp: R.dong, size: size * 0.7, dur: 0.45, inten: 1.0, inten2: 0.3, from: 0.5, to: 1.15, grow: 0.3, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: rnd(0, TAU) });
          // Mưa kim tuyến rủ từ chỗ nổ xuống đầu người.
          v.spawn(dst.x, dst.y + size * 0.42, { frame: 'cdph_rain', ramp, size: size * 0.75, dur: 1.0, delay: 0.12, inten: 0.95, inten2: 0.35, from: 0.85, to: 1, grow: 0.5, fadeIn: 0.12, fadeAt: 0.45, soft: 0.3, vy: 50, nvy: 0.8 });
        }
      });
      return false;
    });
  }
}

/** Chạm Hỏa Thiêu Xích Bích bản pháo hoa (fx ulthit, at targetsFeet): hoa mẫu đơn trên từng người, kim tuyến, khói mực dưới chân. */
function ultHit(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const ramp = rampOf(ev, 'ramp', R.son);
  base.spawn(p.x, p.feet, { frame: 'ring', ramp: R.dong, size: num(ev, 'size', 360), flat: 0.42, dur: 0.6, inten: 1.0, inten2: 0.35, from: 0.3, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
  for (const [i, u] of live(ctx.targets).entries()) {
    const cc = u.center();
    const d = 0.04 + i * 0.05;
    if (v) v.spawn(cc.x, cc.y, { frame: 'cdph_peony', ramp, size: 120, dur: 0.4, delay: d, inten: 1.1, inten2: 0.35, from: 0.4, to: 1.1, grow: 0.3, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: rnd(0, TAU), spin: 2.5 });
    base.embers(cc.x, cc.y - 20, { count: 3, ramp: R.dong, speed: [60, 180], gravity: 360, life: 0.5, size: 20, inten: 1.0 });
    inkAt(base, u.root.x, u.root.y, 150, 1.0, 0.2, d);
  }
}

// Siêu Việt: đồng hồ đếm ngược 3, 2, 1 rồi nổ cả bầu trời

const DIGITS = ['cdph_n3', 'cdph_n2', 'cdph_n1'];
/** Chỗ đồng hồ: trên cao giữa người tung và cụm địch, kẹp trong sân. */
function clockPos(ctx: CastCtx): Pt {
  const c = ctx.caster.center();
  const a = aimOf(ctx, c, 420);
  // Khoảng trống giữa hai đội, nhích lên phía trên một chút.
  return { x: clamp((c.x + a.x) / 2, 170, LOGICAL_W - 170), y: Math.max(180, (c.y + a.y) / 2 - 60) };
}

/**
 * Đếm ngược (fx countdown, at caster, t = -lead): mặt đồng hồ bật ra trên trời (backOut), kim phút nhảy ba nấc (mỗi nấc 30 độ, nảy
 * quá đà) theo ba chữ số 3, 2, 1 viết bằng que pháo bông bật lên trước mặt đồng hồ; tới mốc chạm kim chạm số mười hai, đồng hồ
 * phồng lên vỡ thành vòng kim tuyến. params: lead, size.
 */
function countdown(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.42), size = num(ev, 'size', 300);
  const m = clockPos(ctx);
  base.spawn(m.x, m.y, { frame: 'dot', ramp: R.dong, size: size * 1.7, dur: lead + 0.35, inten: 0.4, inten2: 0.25, from: 0.6, to: 1, grow: 0.4, fadeIn: 0.15, fadeAt: 0.75, soft: 0.45 });
  if (!v) {
    for (let i = 0; i < 3; i++) base.spawn(m.x, m.y, { frame: 'dot', ramp: R.son, size: size * 0.6, dur: 0.14, delay: i * lead / 3, inten: 1.2, fadeAt: 0.5 });
    return;
  }
  const face = v.spawn(m.x, m.y, { frame: 'cdph_clock', ramp: R.dong, size, dur: lead + 0.3, inten: 1.0, inten2: 0.8, from: 1, to: 1, grow: 0.01, fadeIn: 0.06, fadeAt: 0.8, soft: 0.25 });
  const hand = v.spawn(m.x, m.y, { frame: 'cdph_hand', ramp: R.son, size: size * 0.48, dur: lead + 0.3, inten: 1.25, inten2: 1.0, from: 1, to: 1, grow: 0.01, fadeIn: 0.06, fadeAt: 0.8, soft: 0.25 });
  const faceBase = face ? { w: face.w1, h: face.h1 } : null;
  const handBase = hand ? { w: hand.w1, h: hand.h1 } : null;
  // Ba chữ số, mỗi chữ một phần ba lấy đà.
  const step = lead / 3;
  const digits: Array<El | null> = DIGITS.map((f, i) => v.spawn(m.x, m.y, { frame: f, ramp: i === 2 ? R.son : R.dong, size: size * 0.62, dur: step + 0.08, delay: i * step, inten: 1.35, inten2: 0.9, from: 1, to: 1, grow: 0.01, fadeIn: 0.02, fadeAt: 0.7, soft: 0.25 }));
  const dBase = digits.map(d => d ? { w: d.w1, h: d.h1 } : null);
  // Kim: vòng trục ở 7,5% bề dài tính từ trái; xoay quanh trục bằng cách dời tâm mảnh theo hướng kim.
  const PIV = 0.5 - 0.075;
  const angAt = (t: number) => {
    // Ba nấc 30 độ từ chín giờ (-180 độ) về mười hai giờ (-90 độ) đúng mốc chạm; mỗi nấc nảy quá đà (backOut) trong 35% nhịp.
    const k = (t + lead) / step;
    const i = Math.floor(k);
    const pos = t >= 0 ? 3 : i < 1 ? 0 : (i - 1) + backOut(Math.min(1, (k - i) / 0.35));
    return -Math.PI + pos * Math.PI / 6;
  };
  let lastI = -1;
  timed(stage, lead, 0.32, t => {
    const k = (t + lead) / lead;
    if (face?.live && faceBase) sizeTo(face, faceBase, t < 0 ? 0.6 + 0.4 * backOut(Math.min(1, k * 2.4)) : 1 + t * 2.2);
    if (face) face.alpha = t < 0 ? 1 : Math.max(0, 1 - t / 0.25);
    if (hand?.live && handBase) {
      const a = t < 0 ? angAt(t) : -Math.PI / 2;
      hand.rot = a;
      const L = handBase.w * PIV;
      hand.x = m.x + Math.cos(a) * L; hand.y = m.y + Math.sin(a) * L;
      hand.alpha = t < 0 ? 1 : Math.max(0, 1 - t / 0.2);
    }
    // Chữ số bật lên rồi co về (backOut), mỗi lần đổi chữ thì xì kim tuyến quanh mặt đồng hồ.
    const i = Math.min(2, Math.floor((t + lead) / step));
    for (let j = 0; j < 3; j++) {
      const d = digits[j], b = dBase[j];
      if (!d?.live || !b) continue;
      const local = (t + lead - j * step) / step;
      if (local >= 0) sizeTo(d, b, 1.35 - 0.35 * backOut(Math.min(1, local * 2.2)));
    }
    if (i !== lastI && t < 0) {
      lastI = i;
      for (let q = 0; q < 6; q++) { const a = rnd(0, TAU); mote(base, m.x + Math.cos(a) * size * 0.46, m.y + Math.sin(a) * size * 0.46, R.dong, 16, Math.cos(a) * 120, Math.sin(a) * 120); }
    }
    if (t >= 0 && lastI < 3) {
      lastI = 3;
      // Mười hai giờ: đồng hồ vỡ thành vòng kim tuyến lớn, chớp lõi.
      v.spawn(m.x, m.y, { frame: 'cdph_ring', ramp: R.dong, size: size * 1.2, dur: 0.6, inten: 1.2, inten2: 0.3, from: 0.6, to: 1.5, grow: 0.25, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3 });
      bloom(stage, m.x, m.y, size * 1.6, R.son, 0, 1.2);
      base.embers(m.x, m.y, { count: 10, ramp: R.dong, speed: [200, 480], gravity: 380, life: 0.7, size: 26, inten: 1.1 });
    }
  });
}

/**
 * Nổ cả bầu trời (fx sky, at caster, t = 0): nhiều đợt pháo hoa cúc và vòng phủ nửa trên sân và trên đầu cả đội địch (cỡ to
 * hơn tuyệt kỹ), pháo phụt từ mép dưới sân lên nổ trễ, mưa kim tuyến phủ xuống từng địch, hoa mẫu đơn trên người trúng, khói mực
 * dưới chân. params: count, size, dur.
 */
function sky(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = sv(stage), base = stage.v2;
  if (!base) return;
  const n = num(ev, 'count', 12), size = num(ev, 'size', 380), dur = num(ev, 'dur', 1.1);
  const tg = live(ctx.targets);
  const c0 = ctx.caster.center();
  const ref = centroid(tg) ?? aimOf(ctx, c0);
  const top = tg.length ? Math.min(...tg.map(u => u.center().y - u.height * 0.6)) : ref.y - 120;
  // Bầu trời: dải cao 380 px trên đầu địch, rộng cả sân; địch sát mép trên sân thì dải hạ xuống phủ cả hàng địch.
  const yLo = Math.max(top - 40, 320), yHi = Math.max(100, yLo - 380);
  for (let i = 0; i < n; i++) {
    const x = lerp(70, LOGICAL_W - 70, (i + 0.5) / n) + rnd(-30, 30);
    const y = rnd(yHi, yLo);
    const d = (i % 4) * (dur / 4) + rnd(0, 0.08);
    const ramp = i % 3 === 1 ? R.dong : R.son;
    bloom(stage, x, y, size * rnd(0.75, 1.15), ramp, d, 1.1);
    if (v && i % 2 === 0) v.spawn(x, y, { frame: 'cdph_ring', ramp: R.dong, size: size * 0.8, dur: 0.5, delay: d + 0.05, inten: 1.0, inten2: 0.3, from: 0.5, to: 1.2, grow: 0.3, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: rnd(0, TAU) });
  }
  // Pháo phụt từ mép dưới sân lên (phía người tung), nổ trễ thành vòng thứ hai.
  for (let i = 0; i < 5; i++) {
    const x0 = lerp(120, LOGICAL_W - 120, i / 4) + rnd(-20, 20);
    const from = { x: x0, y: c0.y + 80 };
    const to = { x: x0 + rnd(-40, 40), y: rnd(yHi, yLo) };
    rocket(stage, from, to, 0.32, 0, i % 2 ? R.dong : R.son, 84, 0.05 + i * 0.07, () => bloom(stage, to.x, to.y, size * 0.85, i % 2 ? R.dong : R.son, 0, 1.0));
  }
  // Mưa kim tuyến và hoa trên từng địch.
  for (const [i, u] of tg.entries()) {
    const cc = u.center();
    const d = 0.05 + (i % 5) * 0.06;
    if (v) {
      v.spawn(cc.x, cc.y - u.height * 0.6, { frame: 'cdph_rain', ramp: i % 2 ? R.dong : R.son, size: 260, dur: 1.2, delay: d + 0.15, inten: 1.0, inten2: 0.35, from: 0.85, to: 1, grow: 0.5, fadeIn: 0.12, fadeAt: 0.45, soft: 0.3, vy: 60, nvy: 0.8 });
      v.spawn(cc.x, cc.y, { frame: 'cdph_peony', ramp: R.son, size: 130, dur: 0.4, delay: d, inten: 1.15, inten2: 0.35, from: 0.4, to: 1.15, grow: 0.3, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: rnd(0, TAU), spin: 2.5 });
    }
    base.embers(cc.x, cc.y - 30, { count: 3, ramp: R.dong, speed: [60, 200], gravity: 380, life: 0.6, size: 22, inten: 1.05 });
    inkAt(base, u.root.x, u.root.y, 170, 1.2, 0.22, d);
  }
}

/** Nạp sẵn atlas khi trận có đơn vị mặc skin này (custom/index.ts SKIN_FX_PRELOAD, BattleView gọi lúc dựng sân). */
export const SKIN_FX_PRELOAD = ensureAtlas;

export const SKIN_FX: Record<string, CustomFx> = {
  [`x_skin_${ID}_shot`]: shot,
  [`x_skin_${ID}_pop`]: pop,
  [`x_skin_${ID}_barrage`]: barrage,
  [`x_skin_${ID}_ulthit`]: ultHit,
  [`x_skin_${ID}_countdown`]: countdown,
  [`x_skin_${ID}_sky`]: sky
};
