// Hiệu ứng riêng của Ông Táo (SSR tank, Đất Việt). Tên x_ong_tao_<tên>, gọi từ timeline ở
// battle/vfx/skills/datviet.json (otao_basic, otao_ult, otao_tc), gộp vào DATVIET_FX ở custom/datviet.ts.
//   đòn thường  quật cá chép: bóng cá linh thể in bẹt lên mục tiêu, vương miện nước bắn, vảy cá văng, giọt nước rơi;
//   tuyệt kỹ    Cá Chép Chầu Trời: cá chép linh thể vọt khỏi tay ông, vồng lên trời quẫy đuôi, bổ xuống hàng trước đúng mốc
//               chạm, nước bắn trên từng người, rồi cá bật lên bơi thẳng lên trời mà tan; khiên vảy cá dựng trước ông, vảy cá
//               bay vòng quanh người;
//   Siêu Việt   Báo Cáo Cuối Năm: sổ báo cáo khổng lồ mở trên đầu ông, lật trang rào rào; dấu son đóng dưới chân ba địch bị
//               gọi tên kèm nét gạch sổ; sổ nhỏ treo trên đầu ông suốt lúc sổ mở, chạy theo sự kiện ledger của sim (Mùa 2
//               kit-that): đồng minh bị đánh thì một tờ giấy bay vào sổ và kẻ gây bị gạch tên, hết giờ sổ trả đòn lên đúng
//               các địch sim trừ máu rồi gập đóng dấu; Ông Táo ngã thì sổ tan không trả.
// Cá chép ở đây là cá sống bằng nước và ánh sáng (vảy to, râu dài, vây lụa), khác lồng đèn cá chép giấy của skin Na Tra Rước
// Đèn (custom/skins/na_tra_ruoc_den.ts). Texture: sheet trắng xám nền đen ở art/vfx/p51/ong_tao/, atlas
// public/vfx/p51/ong_tao/ (heroAtlas.ts), tô dải màu lúc chạy.
import type { CastCtx, FxPoint, FxStage } from '../../FxStage';
import type { FxEvent } from '../../types';
import type { SimEvent } from '@nxt/sim';
import type { CustomFx } from '../types';
import type { UnitView } from '../../../UnitView';
import { expoOut, sineInOut } from '../../material/V2Fx';
import type { V2Fx } from '../../material/V2Fx';
import { rampV } from '../../material/ramps';
import { heroAtlas } from './heroAtlas';

const A = heroAtlas('ong_tao');

// Dải tra sẵn thành số (ngoài withRampOverride, skin sau này không đè dải riêng). Đăng ký ở heroAtlas.ts.
const R = { ca: rampV('p51_ca'), nuoc: rampV('p51_nuoc'), so: rampV('p51_so'), son: rampV('p51_son'), ink: rampV('ink') };
const rampOf = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'string' ? rampV(v) : d; };
const num = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'number' ? v : d; };

type El = NonNullable<ReturnType<V2Fx['spawn']>>;
interface Pt { x: number; y: number }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const live = (list: UnitView[]) => list.filter(u => u.alive);
const TAU = Math.PI * 2;

function centroid(list: UnitView[]): Pt | null {
  const l = live(list);
  if (!l.length) return null;
  let x = 0, y = 0;
  for (const u of l) { const c = u.center(); x += c.x; y += c.y; }
  return { x: x / l.length, y: y / l.length };
}
const aimOf = (ctx: CastCtx, from: Pt, far = 360): Pt => centroid(ctx.targets) ?? { x: from.x + ctx.dirX * far, y: from.y + ctx.dirY * far };

/** Góc xoay và cờ lật cho mảnh nhìn sang phải đi theo hướng (dx, dy). */
function faceRot(dx: number, dy: number, fallback: number, tilt = 0.9) {
  const dir = Math.abs(dx) > 2 ? Math.sign(dx) : fallback;
  const a = clamp(Math.atan2(dy, Math.abs(dx) || 1), -tilt, tilt);
  return { dir, rot: dir > 0 ? a : Math.PI - a, flipY: dir < 0 };
}

function setFrame(el: El, name: string) {
  const f = A.frame(name);
  if (f && el.frame !== f) el.frame = f;
}

/** Chạy fn theo thời gian chiêu: t (giây) so với mốc chạm, bắt đầu ở -lead, dừng khi vượt end hoặc fn trả false. */
function timed(stage: FxStage, lead: number, end: number, fn: (t: number, dt: number) => boolean | void) {
  let t = -lead;
  stage.addUpdater(dt => {
    t += dt;
    if (t > end) return false;
    return fn(t, dt) !== false;
  });
}

function inkAt(base: V2Fx, x: number, y: number, size: number, dur: number, alpha = 0.22, delay = 0) {
  base.spawn(x, y, { frame: 'puff', ramp: R.ink, size, flat: 0.4, dur, delay, alpha, layer: 'ink', from: 0.6, to: 1.05, fadeIn: 0.1, fadeAt: 0.5 });
}

/** Giọt nước nhỏ (đuôi sau cá, bọt văng). */
function drop(base: V2Fx, x: number, y: number, size = 14, vx = 0, vy = -40) {
  base.spawn(x + rnd(-8, 8), y + rnd(-8, 8), { frame: 'dot', ramp: R.nuoc, size: size * rnd(0.7, 1.3), dur: rnd(0.3, 0.5), inten: 1.05, inten2: 0.5, from: 1, to: 0.4, fadeIn: 0.04, fadeAt: 0.35, soft: 0.3, vx, vy, ay: 420, drag: 0.8 });
}

/** Vảy cá văng ra từ một điểm, rơi theo trọng lực, xoay. */
function scales(stage: FxStage, x: number, y: number, n: number, size: number, delay = 0) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + rnd(-1.2, 1.2), sp = rnd(160, 340);
    const o = { ramp: R.ca, size: size * rnd(0.7, 1.2), dur: rnd(0.5, 0.75), delay, inten: 1.1, inten2: 0.6, from: 0.6, to: 1, grow: 0.15, fadeIn: 0.02, fadeAt: 0.55, soft: 0.25, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ay: 900, drag: 0.6, rot: rnd(0, TAU), spin: rnd(-9, 9) };
    if (v) v.spawn(x, y, { ...o, frame: 'ot_scale' });
    else base.spawn(x, y, { ...o, frame: 'dot', size: o.size * 0.6 });
  }
}

/** Vương miện nước bắn ở chân một điểm (neo đáy), giọt văng, vòng gợn dưới đất, vệt mực. */
function splash(stage: FxStage, x: number, feet: number, size: number, delay = 0) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  if (v) v.spawn(x, feet + 6, { frame: 'ot_splash', ramp: R.nuoc, size, dur: 0.55, delay, inten: 0.9, inten2: 0.4, from: 0.35, to: 1.1, grow: 0.3, fadeIn: 0.01, fadeAt: 0.35, soft: 0.3, anchorY: 1, nvy: -1.2 });
  else base.spawn(x, feet - size * 0.3, { frame: 'puff', ramp: R.nuoc, size: size * 0.8, dur: 0.45, delay, inten: 1, from: 0.4, to: 1.1, fadeAt: 0.35 });
  base.spawn(x, feet, { frame: 'ring', ramp: R.nuoc, size: size * 1.05, flat: 0.4, dur: 0.6, delay, inten: 0.9, inten2: 0.3, from: 0.25, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
  base.embers(x, feet - size * 0.25, { count: 6, ramp: R.nuoc, speed: [160, 380], angle: -90, spread: 120, gravity: 1100, life: 0.5, size: 22, inten: 1.0 });
  inkAt(base, x, feet, size * 0.9, 0.8, 0.2, delay);
}

// Đòn thường: quật cá chép

/**
 * Quật cá (fx slap, at target): bóng cá linh thể in bẹt lên mục tiêu theo hướng quật (chúi xuống), vương miện nước bắn dưới
 * chân, vảy văng. params: size.
 */
function slap(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 150), face = ctx.caster.facing;
  if (v) {
    // Cá nằm ngang chúi đầu xuống phía trước người quật, in bẹt rồi bật nhẹ.
    v.spawn(p.x - face * 10, p.y - 10, { frame: 'ot_carp1', ramp: R.ca, size, dur: 0.3, inten: 1.2, inten2: 0.5, from: 1.15, to: 0.95, grow: 0.2, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: face > 0 ? 0.6 : Math.PI - 0.6, flipY: face < 0, nvx: -1.5 });
  }
  splash(stage, p.x, p.feet, size * 1.05);
  scales(stage, p.x, p.y, 3, 30);
  base.spawn(p.x, p.y, { frame: 'dot', ramp: R.nuoc, size: size * 0.9, dur: 0.2, inten: 1.1, inten2: 0.4, from: 0.4, to: 1.1, fadeIn: 0.01, fadeAt: 0.2 });
}

// Tuyệt kỹ: Cá Chép Chầu Trời

const CARP = ['ot_carp0', 'ot_carp1', 'ot_carp2', 'ot_carp1'];

/**
 * Cá chép chầu trời (fx leap, at caster, t = -lead): cá linh thể vọt khỏi tay ông, vồng lên cao phía trên giữa sân quẫy đuôi
 * (chuỗi 3 khung lật theo tốc độ), bổ xuống tâm hàng trước đúng mốc chạm, bật lên bơi thẳng lên trời, to dần rồi tan. Giọt nước
 * rơi theo đuôi. params: lead, size, height.
 */
function leap(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.45), size = num(ev, 'size', 240), height = num(ev, 'height', 300);
  const c = ctx.caster, face = c.facing;
  const from = c.hand();
  base.wisp(from.x, from.y, { count: 4, radius: 80, dur: lead * 0.6, speed: 5 * face, size: 110, ramp: R.nuoc, inten: 0.9, inward: true });
  splash(stage, from.x, c.root.y, 150);
  const el = v
    ? v.spawn(from.x, from.y, { frame: CARP[0], ramp: R.ca, size: size * 0.55, dur: lead + 0.95, inten: 1.3, inten2: 1.1, from: 1, to: 1, grow: 0.01, fadeIn: 0.08, fadeAt: 0.82, soft: 0.22, nvx: -0.4 })
    : base.spawn(from.x, from.y, { frame: 'dot', ramp: R.ca, size: size * 0.5, dur: lead + 0.6, inten: 1.2, fadeAt: 0.8 });
  if (!el) return;
  const base0 = { w: el.w1, h: el.h1 };
  let px = from.x, py = from.y, acc = 0, phase = 0;
  const k0 = 0.55;
  timed(stage, lead, 0.95, (t, dt) => {
    if (!el.live) return false;
    const aim = aimOf(ctx, c.center());
    const apex = { x: lerp(from.x, aim.x, 0.42), y: Math.min(from.y, aim.y) - height };
    let x: number, y: number, k: number;
    const u = (t + lead) / lead; // 0..1 tới mốc chạm
    if (t < 0) {
      // Hai đoạn: vọt lên đỉnh (60% thời gian) rồi bổ xuống tâm mục tiêu.
      if (u < 0.6) {
        const s = sineInOut(u / 0.6);
        x = lerp(from.x, apex.x, s); y = lerp(from.y, apex.y, expoOut(u / 0.6));
      } else {
        const s = (u - 0.6) / 0.4, e = s * s;
        x = lerp(apex.x, aim.x, e); y = lerp(apex.y, aim.y, e);
      }
      k = lerp(k0, 1, sineInOut(u));
    } else {
      // Bật lên bơi thẳng lên trời, to dần, uốn lượn nhẹ.
      const s = 1 - Math.exp(-t * 2.4);
      x = aim.x + Math.sin(t * 6) * 22 * face; y = aim.y - s * 620;
      k = 1 + t * 0.6;
    }
    el.x = x; el.y = y;
    el.w0 = el.w1 = base0.w * k / k0; el.h0 = el.h1 = base0.h * k / k0;
    const vx = (x - px) / Math.max(1e-4, dt), vy = (y - py) / Math.max(1e-4, dt);
    px = x; py = y;
    const sp = Math.hypot(vx, vy);
    if (sp > 20) { const r = faceRot(vx, vy, face, 1.35); el.rot = r.rot; el.flipY = r.flipY; }
    phase += dt * clamp(5 + sp / 120, 5, 16);
    setFrame(el, CARP[Math.floor(phase) & 3]!);
    acc += dt;
    if (acc > 0.03) { acc = 0; drop(base, x - Math.cos(el.rot) * size * 0.3, y, 16, -vx * 0.1, -vy * 0.1); }
  });
}

/** Chạm cá chép (fx carphit, at target): nước bắn lớn trên từng người, vảy văng, sóng gợn hai vòng. params: size. */
function carpHit(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 220);
  splash(stage, p.x, p.feet, size);
  scales(stage, p.x, p.y - 10, 5, 34, 0.02);
  base.spawn(p.x, p.feet, { frame: 'ring', ramp: R.nuoc, size: size * 1.5, flat: 0.4, dur: 0.75, delay: 0.1, inten: 0.8, inten2: 0.3, from: 0.3, to: 1.1, grow: 0.6, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
}

/**
 * Khiên vảy cá (fx shield, at caster): khiên tròn vảy cá dựng phía trước ông, bung rồi đứng, vảy cá bay vòng quanh người trên
 * mặt elip, vòng ấn dưới chân. params: hold, size.
 */
function shield(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  const hold = num(ev, 'hold', 1.2), size = num(ev, 'size', 190), ramp = rampOf(ev, 'ramp', R.ca);
  const c = ctx.caster, face = c.facing, H = c.height;
  const cc = c.center();
  base.sigil(cc.x, c.root.y, { size: 230, dur: hold + 0.3, spin: 1.1 * face, ramp, inten: 0.8 });
  if (!v) { base.spawn(cc.x, cc.y, { frame: 'ring', ramp, size, dur: hold, inten: 1, fadeAt: 0.7 }); return; }
  const sh = v.spawn(cc.x + face * H * 0.32, cc.y, { frame: 'ot_shield', ramp, size, dur: hold + 0.25, inten: 0.8, inten2: 0.5, alpha: 0.75, from: 0.3, to: 1, grow: 0.25, fadeIn: 0.05, fadeAt: 0.75, soft: 0.3, nvy: -0.3 });
  const N = 7, ring: El[] = [];
  for (let i = 0; i < N; i++) {
    const e = v.spawn(cc.x, cc.y, { frame: 'ot_scale', ramp, size: 32, dur: hold + 0.2, delay: i * 0.03, inten: 0.85, inten2: 0.6, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.15, fadeAt: 0.7, soft: 0.25 });
    if (e) ring.push(e);
  }
  let ang = rnd(0, TAU);
  timed(stage, 0, hold + 0.25, (t, dt) => {
    const q = c.center();
    if (sh?.live) { sh.x = q.x + face * H * 0.32; sh.y = q.y + Math.sin(t * 5) * 3; }
    ang += dt * 4.2 * face;
    for (let i = 0; i < ring.length; i++) {
      const e = ring[i]!, th = ang + i * TAU / N;
      e.x = q.x + Math.cos(th) * H * 0.55; e.y = q.y + 6 + Math.sin(th) * H * 0.2;
      e.rot = th + Math.PI / 2;
      e.alpha = Math.sin(th) < 0 ? 0.5 : 1;
    }
  });
}

// Siêu Việt: Báo Cáo Cuối Năm

const BOOK = ['ot_book0', 'ot_book1', 'ot_book2'];
/** Vị trí sổ lớn: trên đầu ông, nhích về phía địch. */
const bookPos = (c: UnitView): Pt => { const q = c.center(); return { x: q.x + c.facing * 18, y: q.y - c.height * 1.4 }; };

/**
 * Sổ báo cáo khổng lồ (fx ledger, at caster, t = -lead): hiện trên đầu ông, lật trang nhanh dần (chuỗi 3 khung), tờ giấy bung
 * ra hai bên; ở mốc chạm sổ bừng lên rồi thu nhỏ dần (sổ nhỏ do fx audit giữ tiếp). Trận đồ chữ dưới chân, gió giấy cuộn vào.
 * params: lead, size.
 */
function ledger(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  const lead = num(ev, 'lead', 0.45), size = num(ev, 'size', 240);
  const c = ctx.caster, face = c.facing;
  const b0 = bookPos(c), cc = c.center();
  base.sigil(cc.x, c.root.y, { size: 330, dur: lead + 1.0, spin: 0.9 * face, ramp: R.so, inten: 0.95 });
  base.wisp(b0.x, b0.y, { count: 6, radius: 140, dur: lead, speed: 6 * face, size: 140, ramp: R.so, inten: 0.9, inward: true });
  base.spawn(b0.x, b0.y, { frame: 'dot', ramp: R.so, size: size * 1.3, dur: lead + 0.75, inten: 0.3, inten2: 0.2, from: 0.4, to: 1, grow: 0.4, fadeIn: 0.2, fadeAt: 0.6, soft: 0.4 });
  if (!v) return;
  const bk = v.spawn(b0.x, b0.y, { frame: BOOK[0], ramp: R.so, size, dur: lead + 0.75, inten: 1.05, inten2: 0.95, from: 0.2, to: 1, grow: 0.3, fadeIn: 0.12, fadeAt: 0.8, soft: 0.25, nvy: -0.3 });
  if (!bk) return;
  const full = { w: bk.w1, h: bk.h1 };
  let phase = 0, acc = 0, flared = false;
  timed(stage, lead, 0.75, (t, dt) => {
    if (!bk.live) return false;
    const b = bookPos(c);
    const hz = t < 0 ? lerp(5, 16, sineInOut((t + lead) / lead)) : Math.max(3, 16 - t * 22);
    phase += dt * hz;
    setFrame(bk, BOOK[Math.floor(phase) % 3]!);
    const k = t < 0 ? 1 : lerp(1, 0.35, sineInOut(t / 0.75));
    bk.w0 = bk.w1 = full.w * k; bk.h0 = bk.h1 = full.h * k;
    bk.x = b.x; bk.y = b.y + Math.sin((t + lead) * 4) * 5 - (t > 0 ? t * 30 : 0);
    if (t >= 0 && !flared) {
      flared = true;
      bk.i0 = bk.i1 = 1.25;
      base.spawn(b.x, b.y, { frame: 'ring', ramp: R.so, size: size * 1.0, dur: 0.5, inten: 0.75, inten2: 0.3, from: 0.3, to: 1.2, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3 });
    } else if (flared) bk.i0 = bk.i1 = Math.max(1.05, bk.i0 - dt * 1.5);
    acc += dt;
    if (acc > (t < 0 ? 0.05 : 0.12) && t < 0.3) {
      acc = 0;
      const side = Math.random() < 0.5 ? -1 : 1;
      v.spawn(b.x + side * full.w * 0.25 * k, b.y - 10, { frame: 'ot_page', ramp: R.so, size: rnd(40, 60), dur: rnd(0.5, 0.8), inten: 1.0, inten2: 0.6, from: 0.5, to: 1, grow: 0.3, fadeIn: 0.05, fadeAt: 0.55, soft: 0.3, vx: side * rnd(120, 260), vy: rnd(-220, -80), ay: 260, drag: 1.2, rot: rnd(0, TAU), spin: rnd(-6, 6) });
    }
  });
}

/** Một tờ giấy bay vồng từ a tới điểm đích (hàm đích tính lại mỗi khung) trong dur giây; tới nơi gọi done. */
function flyPage(stage: FxStage, v: V2Fx, from: Pt, to: () => Pt, dur: number, size: number, ramp: number, arc: number, done?: (p: Pt) => void, delay = 0) {
  const el = v.spawn(from.x, from.y, { frame: 'ot_page', ramp, size, dur: delay + dur + 0.05, inten: 1.15, inten2: 1.0, from: 0.6, to: 1, grow: 0.2, fadeIn: 0.04, fadeAt: 0.93, soft: 0.25, spin: rnd(-8, 8) });
  if (!el) return;
  let t = -delay;
  stage.addUpdater(dt => {
    t += dt;
    if (!el.live) return false;
    if (t < 0) { el.x = from.x; el.y = from.y; return true; }
    const u = Math.min(1, t / dur), e = sineInOut(u), q = to();
    el.x = lerp(from.x, q.x, e); el.y = lerp(from.y, q.y, e) - Math.sin(u * Math.PI) * arc;
    if (u >= 1) { el.live = false; done?.(q); return false; }
    return true;
  });
}

/**
 * Trang sổ dán lên đồng minh (fx pages, at allies): tờ giấy bay từ sổ tới ngực từng người, áp vào thành vòng chữ ghi sổ mờ
 * quanh người rồi tan (dấu phản đòn). params: dur.
 */
function pages(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  const dur = num(ev, 'dur', 0.32);
  const u = p.unit;
  const to = () => (u ? u.center() : { x: p.x, y: p.y });
  const from = bookPos(ctx.caster);
  const land = (q: Pt) => {
    if (v) v.spawn(q.x, q.y, { frame: 'ot_page', ramp: R.so, size: 90, dur: 0.6, inten: 1.0, inten2: 0.4, from: 1, to: 1.5, grow: 0.5, fadeIn: 0.01, fadeAt: 0.25, soft: 0.35, unit: u });
    base.spawn(q.x, q.y, { frame: 'ring', ramp: R.so, size: (u?.height ?? 140) * 1.1, flat: 0.9, dur: 0.5, inten: 0.9, inten2: 0.3, from: 0.4, to: 1.05, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, unit: u });
    base.sigil(q.x, u ? u.root.y : p.feet, { size: 130, dur: 1.0, spin: 1.4, ramp: R.so, inten: 0.75 });
  };
  if (v) flyPage(stage, v, from, to, dur, 56, R.so, 60, land, rnd(0, 0.08));
  else land(to());
}

/**
 * Dấu son ghi tên (fx seal, at target): con dấu tròn đóng mạnh xuống đất dưới địch bị khiêu khích (từ to về đúng cỡ), nét bút
 * gạch sổ chéo qua người, rung nhẹ. params: size.
 */
function seal(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 170), face = ctx.caster.facing;
  if (v) {
    v.spawn(p.x, p.feet, { frame: 'ot_seal', ramp: R.son, size, flat: 0.42, dur: 1.3, inten: 1.15, inten2: 0.6, from: 1.8, to: 1, grow: 0.12, fadeIn: 0.01, fadeAt: 0.7, soft: 0.25, layer: 'ground' });
    v.spawn(p.x, p.y - 6, { frame: 'ot_stroke', ramp: R.son, size: size * 0.95, dur: 0.6, delay: 0.06, inten: 1.2, inten2: 0.5, from: 0.5, to: 1.05, grow: 0.15, fadeIn: 0.01, fadeAt: 0.45, soft: 0.25, rot: face > 0 ? 0 : Math.PI, flipY: face < 0, nvx: -1.2 });
  } else {
    base.spawn(p.x, p.feet, { frame: 'ring', ramp: R.son, size, flat: 0.42, dur: 0.9, inten: 1.1, from: 1.4, to: 1, fadeAt: 0.6, layer: 'ground' });
  }
  base.spawn(p.x, p.feet, { frame: 'ring', ramp: R.son, size: size * 1.4, flat: 0.42, dur: 0.45, inten: 0.9, inten2: 0.3, from: 0.4, to: 1.2, grow: 0.4, fadeIn: 0.01, fadeAt: 0.3, layer: 'ground' });
  inkAt(base, p.x, p.feet, size, 1.2, 0.26);
}

/** Sổ đang treo trên đầu một Ông Táo (fx audit), nhận sự kiện ledger của sim qua ongTaoLedger. */
interface Book {
  stage: FxStage; v: V2Fx; base: V2Fx; bk: El; caster: UnitView;
  /** Đã nhận sự kiện sim (trận thật): không tự gập theo giờ nữa. */
  live: boolean;
  closed: boolean;
  flip: number;
  cool: number;
  /** Kẻ đã bị ghi tên (nguồn sát thương), để lúc trả có đích khi sim chưa có hit (Lab). */
  named: UnitView[];
}
const books = new Map<UnitView, Book>();

/** Lật một trang sổ. */
const flipBook = (b: Book) => { b.flip = 0.18; };

/** Một khoản ghi: tờ giấy bay từ đồng minh bị đánh vào sổ, dấu gạch son nhỏ lóe trên kẻ gây (ghi tên). */
function recordFx(b: Book, ally: UnitView | null, src: UnitView | null) {
  flipBook(b);
  const to = () => bookPos(b.caster);
  if (ally?.alive) { const c = ally.center(); flyPage(b.stage, b.v, { x: c.x, y: c.y - 20 }, () => { const q = to(); return { x: q.x, y: q.y + 30 }; }, 0.22, 40, R.so, 40); }
  if (src?.alive) {
    const q = src.center();
    b.v.spawn(q.x, q.y - 10, { frame: 'ot_stroke', ramp: R.son, size: 80, dur: 0.3, inten: 1.0, inten2: 0.4, from: 0.5, to: 1, grow: 0.2, fadeIn: 0.01, fadeAt: 0.3, soft: 0.25, rot: rnd(-0.5, 0.5) });
    if (!b.named.includes(src)) b.named.push(src);
  }
}

/** Trả đòn: sổ bừng, mỗi địch một tờ giấy bay từ sổ tới, nổ nét gạch son; rồi sổ gập đóng dấu. */
function payFx(b: Book, foes: UnitView[]) {
  if (b.closed) return;
  const { v, base } = b;
  const from = bookPos(b.caster);
  base.spawn(from.x, from.y + 40, { frame: 'ring', ramp: R.son, size: 200, dur: 0.45, inten: 0.9, inten2: 0.3, from: 0.3, to: 1.2, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3 });
  foes.filter(f => f.alive).forEach((f, i) => {
    flyPage(b.stage, v, { x: from.x, y: from.y + 40 }, () => f.center(), 0.24, 52, R.so, 70, pt => {
      v.spawn(pt.x, pt.y, { frame: 'ot_stroke', ramp: R.son, size: 140, dur: 0.4, inten: 1.25, inten2: 0.4, from: 0.5, to: 1.1, grow: 0.2, fadeIn: 0.01, fadeAt: 0.3, soft: 0.25, rot: rnd(-0.6, 0.6) });
      base.embers(pt.x, pt.y, { count: 4, ramp: R.so, speed: [120, 280], gravity: 300, life: 0.4, size: 22, inten: 1 });
    }, i * 0.05);
  });
  close(b, true);
}

/** Gập sổ: stamp true thì đóng dấu son (đã trả), không thì tan (Ông Táo ngã, sổ bỏ). */
function close(b: Book, stamp: boolean) {
  if (b.closed) return;
  b.closed = true;
  setFrame(b.bk, BOOK[0]!);
  if (stamp) b.v.spawn(b.bk.x, b.bk.y, { frame: 'ot_seal', ramp: R.son, size: 80, dur: 0.5, inten: 1.2, inten2: 0.5, from: 1.6, to: 0.9, grow: 0.15, fadeIn: 0.01, fadeAt: 0.4, soft: 0.25 });
  b.bk.fadeAt = 0;
  b.bk.dur = Math.min(b.bk.dur, b.bk.t + (stamp ? 0.45 : 0.25));
  if (books.get(b.caster) === b) books.delete(b.caster);
}

/**
 * Sự kiện ledger của sim (BattleView nối): 'add' mỗi khoản một tờ giấy từ đồng minh bị đánh bay vào sổ và dấu gạch trên kẻ gây,
 * 'pay' sổ trả đòn lên đúng các địch trong hits, 'drop' sổ tan. find tra UnitView theo uid.
 */
export function ongTaoLedger(e: Extract<SimEvent, { t: 'ledger' }>, find: (uid: string) => UnitView | null) {
  const caster = find(e.unit);
  const b = caster ? books.get(caster) : undefined;
  if (!b) return;
  b.live = true;
  // Khoản ghi: mỗi bước sim tối đa 4 tờ, các bước dồn sát nhau thì nghỉ 0,12 giây cho khỏi rối.
  if (e.phase === 'add') {
    if (b.cool > 0) return;
    b.cool = 0.12;
    for (const a of (e.add ?? []).slice(0, 4)) recordFx(b, find(a.target), find(a.src));
  }
  else if (e.phase === 'pay') {
    const foes = e.hits.map(h => find(h.target)).filter((u): u is UnitView => !!u);
    payFx(b, foes.filter((u, i) => foes.indexOf(u) === i));
  } else if (e.phase === 'drop') close(b, false);
}

/**
 * Sổ báo cáo (fx audit, at caster): sổ nhỏ treo trên đầu ông suốt lúc sổ mở. Trận thật đi theo sự kiện ledger của sim
 * OngTaoLedger: khoản ghi thì lật trang, giấy bay vào sổ; hết giờ sổ trả đòn lên đúng các địch sim trừ máu rồi gập đóng dấu;
 * Ông Táo ngã thì sổ tan. Không có sự kiện (VFX Lab) thì hết dur giây tự trả lên mục tiêu của chiêu. params: dur, size.
 */
function audit(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = A.fx(stage), base = stage.v2;
  if (!base || !v) return;
  const dur = num(ev, 'dur', 5), size = num(ev, 'size', 96);
  const c = ctx.caster;
  const b0 = bookPos(c);
  // Hạn sổ dài hơn dur một chút để sự kiện trả tới kịp (trận thật), gập theo sự kiện.
  const bk = v.spawn(b0.x, b0.y + 40, { frame: BOOK[0], ramp: R.so, size, dur: dur + 1.2, inten: 1.05, inten2: 1.0, from: 0.6, to: 1, grow: 0.15, fadeIn: 0.06, fadeAt: 0.97, soft: 0.25, nvy: -0.3 });
  if (!bk) return;
  const old = books.get(c);
  if (old) close(old, false);
  const b: Book = { stage, v, base, bk, caster: c, live: false, closed: false, flip: 0, cool: 0, named: [] };
  books.set(c, b);
  timed(stage, 0, dur + 1.2, (t, dt) => {
    if (!bk.live) { if (books.get(c) === b) books.delete(c); return false; }
    if (!c.alive && !b.closed) close(b, false);
    const q = c.center();
    bk.x = q.x + c.facing * 18; bk.y = q.y - c.height * 1.05 + Math.sin(t * 2.5) * 4;
    b.cool -= dt;
    if (b.flip > 0) { b.flip -= dt; setFrame(bk, BOOK[1 + (b.flip > 0.09 ? 0 : 1)]!); if (b.flip <= 0) setFrame(bk, BOOK[0]!); }
    // Lab: không có sự kiện sim thì tự trả lên mục tiêu của chiêu khi hết giờ.
    if (!b.live && !b.closed && t >= dur) payFx(b, live(ctx.targets).length ? live(ctx.targets) : b.named);
    // Trận thật lỡ mất sự kiện trả (bỏ qua trận, tua) thì gập cho gọn.
    if (b.live && !b.closed && t >= dur + 1) close(b, false);
  });
}

export const ONG_TAO_FX = {
  x_ong_tao_slap: slap,
  x_ong_tao_leap: leap,
  x_ong_tao_carphit: carpHit,
  x_ong_tao_shield: shield,
  x_ong_tao_ledger: ledger,
  x_ong_tao_pages: pages,
  x_ong_tao_seal: seal,
  x_ong_tao_audit: audit
} satisfies Record<string, CustomFx>;
