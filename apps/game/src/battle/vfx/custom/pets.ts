// Chiêu Linh Thú. Mỗi chiêu là bốn pha: lấy đà (bóng linh thể khổng lồ của chính
// con thú hiện sau lưng Linh Thú, xoáy gom), phóng (bóng lao hay gầm về phía mục tiêu), chạm (dấu trên từng người trúng), dư âm
// (vết trên đất, bóng tan). Bóng linh thể có animation thật: chuỗi 3 khung lật theo thời gian (đầu hổ ngậm, gầm nửa, gầm hết cỡ;
// đại bàng vỗ cánh; cóc phồng má rồi phun; chó trời há hàm rồi cắn; rùa quạt chân bơi).
// Texture: sheet trắng xám nền đen ở art/vfx/pets/, đóng bằng art/vfx/pets/build.py thành atlas riêng
// public/vfx/pets/atlas.webp (R cường độ, G hình như atlas v2), tô dải màu lúc chạy. Hệ V2Fx của atlas này ghi vào lưới chung của
// sân (FxStage.v2With), nên không thêm draw call ngoài ba lớp v2 sẵn có.
// Người tung là Linh Thú, không phải tướng: BattleView dựng ngữ cảnh với caster giả (petCaster) có root ở PET_POS, weaponTip là
// castPoint của PetView, center là tâm thân. Trước lúc chạm, ctx.targets là mục tiêu chính của petCast và ctx.allies là mọi
// đồng đội còn đứng; lúc chạm FxStage thay bằng danh sách thật từ hits.
// Mỗi chiêu hai hiệu ứng: x_pet_<id> (đặt ở t = -lead, chạy cả lấy đà, phóng và giữ bóng tới khi tan) và x_pet_<id>_hit (t = 0,
// dấu trúng và dư âm). Hai hàm chia trạng thái qua WeakMap theo ngữ cảnh chiêu.
import type { CastCtx, FxPoint, FxStage } from '../FxStage';
import type { FxEvent } from '../types';
import type { CustomFx } from './types';
import type { UnitView } from '../../UnitView';
import { expoOut, sineInOut } from '../material/V2Fx';
import type { V2Fx } from '../material/V2Fx';
import type { V2Tex } from '../material/tex';
import { registerRamp, rampV } from '../material/ramps';
import { atlasPack } from '../packs';
import type { V2Atlas } from '../packs';

// Dải màu (mốc 0 đen, đã hạ bão hòa)
// pet_ho hổ phách đất, pet_dieu lam trời nhạt, pet_coc đồng thau xỉn, pet_khuyen tím trăng, pet_quy ngọc lục, pet_moon bạc ngà.
registerRamp('pet_ho', [[0, 0x000000], [0.2, 0x2a1206], [0.45, 0x8a4a1c], [0.68, 0xcf8a4a], [0.86, 0xf0c890], [1, 0xfff3e2]]);
registerRamp('pet_dieu', [[0, 0x000000], [0.2, 0x0a1a2a], [0.45, 0x3a6a90], [0.68, 0x86aed0], [0.86, 0xcfe2f0], [1, 0xf6fbff]]);
registerRamp('pet_coc', [[0, 0x000000], [0.2, 0x261c06], [0.45, 0x7a6020], [0.68, 0xc2a050], [0.86, 0xe8d6a0], [1, 0xfff8e8]]);
registerRamp('pet_khuyen', [[0, 0x000000], [0.2, 0x160e2a], [0.45, 0x4e3c8a], [0.68, 0x9484cc], [0.86, 0xd4ccf0], [1, 0xfbf8ff]]);
registerRamp('pet_quy', [[0, 0x000000], [0.2, 0x062218], [0.45, 0x226e54], [0.68, 0x6aaa8c], [0.86, 0xbfe2cc], [1, 0xf4fff8]]);
registerRamp('pet_moon', [[0, 0x000000], [0.25, 0x1c1a22], [0.5, 0x6c6878], [0.75, 0xc8c2d0], [1, 0xfffbf0]]);

// Atlas riêng

// Gói nạp theo trận (vfx/packs.ts): BattleView xin gói khi trận có Linh Thú, pv() cũng tự xin lần gọi đầu. Chưa có atlas thì
// chiêu chỉ còn phần sáng của atlas v2 chung.
let atlas: V2Atlas | null = null;
const atlasHandle = atlasPack('/vfx/pets/atlas', a => { atlas = a; });

/** Đã nạp atlas Linh Thú chưa (Lab hiện ghi chú khi chưa). */
export function petFxReady() { return atlas !== null; }

const perStage = new WeakMap<FxStage, { fx: V2Fx; run: boolean }>();
/** V2Fx của atlas Linh Thú trên sân này (tạo lười), ghi vào lưới chung. null khi v2 tắt hoặc chưa nạp atlas. */
function pv(stage: FxStage): V2Fx | null {
  void atlasHandle.ensure();
  const base = stage.v2;
  if (!base || !atlas) return null;
  let s = perStage.get(stage);
  if (!s) {
    const tex = { main: atlas.main, noise: base.tex.noise, ramp: base.tex.ramp, frames: atlas.frames, meta: {} } as unknown as V2Tex;
    s = { fx: stage.v2With(tex, 96), run: false };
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
const str = (ev: FxEvent, k: string, d: string) => { const v = ev.params?.[k]; return typeof v === 'string' ? v : d; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Kẹp tâm bóng linh thể cỡ size vào bề ngang sân 720 (Linh Thú đứng sát mép, bóng không lấn ra ngoài màn). */
const inField = (x: number, size: number) => clamp(x, size * 0.42, 720 - size * 0.42);
/** Như inField theo chiều dọc sân 1280 (Linh Thú phe trên đứng sát mép trên). */
const inFieldY = (y: number, size: number) => clamp(y, size * 0.4, 1280 - size * 0.4);

/** Trạng thái chung của một lần tung giữa hai hiệu ứng (bóng linh thể, điểm trăng...). */
const casts = new WeakMap<CastCtx, { spirit?: El; moon?: Pt & { el?: El }; frames?: string[]; mouth?: Pt }>();
const stateOf = (ctx: CastCtx) => { let s = casts.get(ctx); if (!s) { s = {}; casts.set(ctx, s); } return s; };

const live = (list: UnitView[]) => list.filter(u => u.alive);

/** Tâm cụm (giữa thân) của danh sách, rỗng thì null. */
function centroid(list: UnitView[]): Pt | null {
  const l = live(list);
  if (!l.length) return null;
  let x = 0, y = 0;
  for (const u of l) { const c = u.center(); x += c.x; y += c.y; }
  return { x: x / l.length, y: y / l.length };
}

/** Điểm nhắm: tâm cụm mục tiêu, không có thì phía trước Linh Thú theo hướng chiêu. */
function aimOf(ctx: CastCtx, from: Pt): Pt {
  return centroid(ctx.targets) ?? { x: from.x + ctx.dirX * 460, y: from.y + ctx.dirY * 460 };
}

/** Tâm đội ta (đồng minh còn đứng), không có thì trước mặt Linh Thú. */
function alliesOf(ctx: CastCtx, from: Pt): Pt {
  return centroid(ctx.allies) ?? { x: from.x - ctx.caster.facing * 200, y: from.y - 200 };
}

/** Góc xoay và cờ lật cho mảnh vẽ nhìn sang phải đi theo hướng (dx, dy): giữ gần nằm ngang, nghiêng tối đa tilt rad. */
function faceRot(dx: number, dy: number, fallback: number, tilt = 0.45) {
  const dir = Math.abs(dx) > 4 ? Math.sign(dx) : fallback;
  const a = clamp(Math.atan2(dy, Math.abs(dx) || 1), -tilt, tilt);
  return { dir, rot: dir > 0 ? a : Math.PI - a, flipY: dir < 0 };
}

/** Đặt khung i trong chuỗi lật (bỏ qua khung thiếu trong atlas). */
function setFrame(el: El, name: string) {
  const f = atlas?.frames[name];
  if (f && el.frame !== f) el.frame = f;
}

/** Đổi cỡ đích của phần tử theo tỉ lệ k so với cỡ gốc (bung xong thì cỡ là w1, h1). */
function rescale(el: El, base: { w: number; h: number }, k: number) { el.w1 = base.w * k; el.h1 = base.h * k; }

/**
 * Chạy fn theo thời gian chiêu: t tính bằng giây so với mốc chạm (bắt đầu ở -lead), dừng khi t vượt end hoặc fn trả false.
 */
function timed(stage: FxStage, lead: number, end: number, fn: (t: number, dt: number) => boolean | void) {
  let t = -lead;
  stage.addUpdater(dt => {
    t += dt;
    if (t > end) return false;
    return fn(t, dt) !== false;
  });
}

/** Bóng linh thể: mảnh lớn của chuỗi lật, đời đủ dài từ lúc hiện tới lúc tan (tan bắt đầu ở mốc fade, giây sau chạm). */
function spawnSpirit(v: V2Fx, frame: string, x: number, y: number, o: { ramp: number; size: number; lead: number; fade: number; tail?: number; rot?: number; flipY?: boolean; inten?: number }): El | null {
  const tail = o.tail ?? 0.4;
  const dur = o.lead + o.fade + tail;
  return v.spawn(x, y, {
    frame, ramp: o.ramp, size: o.size, dur, inten: o.inten ?? 1.1, inten2: (o.inten ?? 1.1) * 0.85, from: 0.6, to: 1, grow: 0.3,
    fadeIn: Math.min(0.3, 0.32 / dur), fadeAt: (o.lead + o.fade) / dur, soft: 0.32, rot: o.rot ?? 0, flipY: o.flipY ?? false,
    nvx: -0.7, nvy: 0.12, streak: 0.35
  });
}

/** Vết mực mờ dưới đất (đọc được trên nền Sơn Thủy sáng). */
function inkAt(base: V2Fx, x: number, y: number, size: number, dur: number, delay = 0, alpha = 0.26) {
  base.spawn(x, y, { frame: 'puff', ramp: rampV('ink'), size, flat: 0.4, dur, delay, alpha, layer: 'ink', from: 0.6, to: 1.05, fadeIn: 0.1, fadeAt: 0.5 });
}

// Hổ Báo: Hổ Gầm Trường Bản (cụm trước, giảm Thủ)

const HO = ['pet_ho_head0', 'pet_ho_head1', 'pet_ho_head2'];

/**
 * Đầu hổ linh thể hiện trên lưng Linh Thú, ngậm miệng gom khí (xoáy co vào, vòng ấn dưới chân), gầm nửa rồi gầm hết cỡ đúng lúc
 * chạm, chồm tới và rung; bốn vòng sóng gầm phóng từ miệng tới cụm trước. params: lead, size, ramp, waves.
 */
function hoBao(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_ho'));
  const lead = num(ev, 'lead', 0.6), size = num(ev, 'size', 360);
  const cp = ctx.caster.weaponTip(), foot = ctx.caster.root;
  const aim = aimOf(ctx, cp);
  const dx = aim.x - cp.x, dy = aim.y - cp.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  const hx = inField(cp.x + ux * 70, size), hy = inFieldY(cp.y - size * 0.32 + uy * 30, size);
  const f = faceRot(dx, dy, ctx.caster.facing, 0.5);
  base.wisp(cp.x, cp.y, { count: 4, radius: 110, flat: 0.5, dur: lead, speed: 5 * ctx.caster.facing, size: 130, ramp, inten: 1.1, inward: true });
  base.sigil(foot.x, foot.y, { size: 230, dur: lead + 0.5, spin: 1.2 * ctx.caster.facing, ramp, inten: 1.0 });
  if (!v) return;
  const head = spawnSpirit(v, HO[0]!, hx, hy, { ramp, size, lead, fade: 0.42, rot: f.rot, flipY: f.flipY });
  if (!head) return;
  stateOf(ctx).spirit = head;
  const b = { w: head.w1, h: head.h1 };
  const waves = num(ev, 'waves', 4);
  const mouth = { x: hx + ux * size * 0.28, y: hy + uy * size * 0.28 + size * 0.06 };
  stateOf(ctx).mouth = mouth;
  // Vòng sóng gầm: sinh lệch nhau, bay từ miệng tới cụm, nở to dần; vòng đầu tới đúng mốc chạm.
  const travel = Math.max(80, Math.hypot(aim.x - mouth.x, aim.y - mouth.y));
  const fly = 0.16;
  for (let i = 0; i < waves; i++) {
    const delay = Math.max(0, lead - fly + i * 0.06 - 0.02);
    v.spawn(mouth.x, mouth.y, {
      frame: 'pet_ho_roar', ramp, size: 190, dur: fly + 0.22, delay, inten: 0.95 - i * 0.14, inten2: 0.4, from: 0.35, to: 1.3, grow: 0.9,
      vx: ux * travel / fly, vy: uy * travel / fly, drag: 3.2, fadeIn: 0.05, fadeAt: 0.35, soft: 0.4, rot: Math.atan2(uy, ux) + Math.PI, nvx: -2.4, streak: 0.8
    });
  }
  let shook = false;
  timed(stage, lead, 0.9, t => {
    if (!head.live) return false;
    const k = (t + lead) / lead;                        // 0 lúc hiện, 1 lúc chạm
    setFrame(head, t < -lead * 0.42 ? HO[0]! : t < -0.07 ? HO[1]! : HO[2]!);
    // Lùi lại lấy đà rồi chồm tới lúc gầm, rung nhẹ khi gầm.
    const back = t < -0.07 ? -sineInOut(k) * 26 : -26 + expoOut((t + 0.07) / 0.18) * 70;
    const jit = t > -0.07 && t < 0.35 ? (Math.random() - 0.5) * 7 : 0;
    head.x = hx + ux * back + jit; head.y = hy + uy * back + jit * 0.6;
    rescale(head, b, t < -0.07 ? 1 - 0.05 * sineInOut(k) : 1 + 0.08 * Math.max(0, 1 - Math.abs(t - 0.04) / 0.25));
    if (!shook && t >= -0.07) { shook = true; base.spawn(mouth.x, mouth.y, { frame: 'dot', ramp, size: 220, dur: 0.3, inten: 1.2, inten2: 0.6, from: 0.3, to: 1.2, grow: 0.3, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 }); }
  });
}

/** Chạm Hổ Gầm: sóng chấn dưới cụm, ba vết vuốt và mảnh giáp vỡ trên từng người, dư âm vết vuốt nằm trên đất. */
function hoBaoHit(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_ho'));
  const mid = centroid(ctx.targets);
  const feet = live(ctx.targets).reduce((s, u) => s + u.root.y, 0) / Math.max(1, live(ctx.targets).length) || p.feet;
  base.spawn(mid?.x ?? p.x, feet, { frame: 'ring', ramp, size: 420, flat: 0.4, dur: 0.6, inten: 1.2, inten2: 0.5, from: 0.2, to: 1.25, grow: 0.6, fadeIn: 0.01, fadeAt: 0.35, soft: 0.35, layer: 'ground', nvx: 0.8 });
  inkAt(base, mid?.x ?? p.x, feet, 380, 1.1);
  for (const [i, u] of live(ctx.targets).entries()) {
    const c = u.center();
    const tilt = rnd(-0.35, 0.25) + (ctx.dirX > 0 ? 0 : Math.PI);
    if (v) {
      v.spawn(c.x, c.y, { frame: 'pet_ho_claw', ramp, size: 190, dur: 0.42, delay: i * 0.03, inten: 1.35, inten2: 0.7, from: 0.5, to: 1.08, grow: 0.18, fadeIn: 0.02, fadeAt: 0.3, soft: 0.28, rot: tilt, nvx: -2, streak: 0.8 });
      v.spawn(c.x, c.y - 6, { frame: 'pet_ho_shards', ramp, size: 150, dur: 0.55, delay: 0.05 + i * 0.03, inten: 1.15, inten2: 0.6, from: 0.35, to: 1.35, grow: 0.5, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, spin: rnd(-2, 2) });
      // Dư âm: vết vuốt nằm trên đất dưới chân, tan chậm.
      v.spawn(u.root.x, u.root.y, { frame: 'pet_ho_claw', ramp, size: 150, flat: 0.42, dur: 1.1, delay: 0.18, inten: 0.9, inten2: 0.5, from: 0.9, to: 1, grow: 0.1, fadeIn: 0.08, fadeAt: 0.45, soft: 0.35, rot: tilt, layer: 'ground', nvx: -0.3 });
    }
    base.embers(c.x, c.y, { count: 4, ramp, angle: Math.atan2(ctx.dirY, ctx.dirX), spread: 1.4, speed: [240, 560], gravity: 900, life: 0.35, size: 44, inten: 1.3 });
  }
}

// Thần Điêu: Điêu Sà Cuồng Phong (hàng sau, hất lùi)

const DIEU = ['pet_dieu0', 'pet_dieu1', 'pet_dieu2'];
const FLAP = [0, 1, 2, 1];

/**
 * Đại bàng linh thể bay lên trên Linh Thú vỗ cánh (chuỗi 4 nhịp), gom gió, rồi sà theo đường cong xuống hàng sau: dang cánh lượn,
 * gần tới thì quặp cánh thò móng, chạm đúng mốc, vọt lên tan. Vệt gió kéo sau lưng. params: lead, size, ramp, dive (giây sà).
 */
function thanDieu(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_dieu'));
  const lead = num(ev, 'lead', 0.7), size = num(ev, 'size', 380), dive = Math.min(lead * 0.8, num(ev, 'dive', 0.34));
  const cp = ctx.caster.weaponTip(), foot = ctx.caster.root;
  const aim = aimOf(ctx, cp);
  const s0 = { x: inField(cp.x - ctx.dirX * 40, size), y: inFieldY(cp.y - size * 0.45, size) };
  const ctrl = { x: lerp(s0.x, aim.x, 0.55), y: Math.min(s0.y, aim.y) - 130 };
  base.wisp(cp.x, cp.y, { count: 4, radius: 120, flat: 0.45, dur: lead, speed: 6 * ctx.caster.facing, size: 140, ramp, inten: 1.0, inward: true });
  base.sigil(foot.x, foot.y, { size: 220, dur: lead + 0.3, spin: 1.6 * ctx.caster.facing, ramp, inten: 0.9 });
  if (!v) return;
  const f0 = faceRot(aim.x - s0.x, 0, ctx.caster.facing, 0.3);
  const bird = spawnSpirit(v, DIEU[0]!, s0.x, s0.y, { ramp, size, lead, fade: 0.12, tail: 0.32, rot: f0.rot, flipY: f0.flipY });
  if (!bird) return;
  stateOf(ctx).spirit = bird;
  let px = s0.x, py = s0.y, acc = 0, exitVx = 0, exitVy = 0;
  timed(stage, lead, 0.5, (t, dt) => {
    if (!bird.live) return false;
    let x: number, y: number, frame: number;
    if (t < -dive) {
      // Bay tại chỗ vỗ cánh, nhấp nhô theo nhịp vỗ.
      const ph = (t + lead) * 9;
      frame = FLAP[Math.floor(ph) % 4]!;
      x = s0.x; y = s0.y - Math.sin(ph * Math.PI / 2) * 10 + (1 - expoOut((t + lead) / 0.3)) * 50;
    } else if (t <= 0) {
      // Sà theo đường cong bậc hai, nhanh dần.
      const u = Math.pow((t + dive) / dive, 1.5);
      const a = 1 - u;
      x = a * a * s0.x + 2 * a * u * ctrl.x + u * u * aim.x;
      y = a * a * s0.y + 2 * a * u * ctrl.y + u * u * aim.y;
      frame = t > -0.08 ? 2 : 1;
    } else {
      // Sau chạm: vọt tiếp theo hướng sà, ngóc lên, chậm dần.
      exitVx *= Math.exp(-4 * dt); exitVy = exitVy * Math.exp(-4 * dt) - 900 * dt;
      x = px + exitVx * dt; y = py + exitVy * dt;
      frame = Math.floor(t * 10) % 2 === 0 ? 0 : 1;
    }
    const vx = (x - px) / Math.max(1e-4, dt), vy = (y - py) / Math.max(1e-4, dt);
    if (t <= 0) { exitVx = vx; exitVy = vy; }
    if (Math.hypot(x - px, y - py) > 0.5) {
      const f = faceRot(x - px, y - py, f0.dir, t > -dive ? 0.75 : 0.25);
      bird.rot = f.rot; bird.flipY = f.flipY;
    }
    bird.x = x; bird.y = y; px = x; py = y;
    setFrame(bird, DIEU[frame]!);
    // Vệt gió sau lưng lúc sà.
    if (t > -dive && t < 0.15) {
      acc += dt;
      while (acc >= 0.028) {
        acc -= 0.028;
        base.spawn(x - Math.cos(bird.rot) * size * 0.25, y - Math.sin(bird.rot) * size * 0.1, {
          frame: 'wispThin', ramp, size: size * rnd(0.45, 0.6), dur: rnd(0.22, 0.32), inten: 0.9, inten2: 0.5, from: 0.7, to: 1.1, grow: 0.3,
          fadeIn: 0.05, fadeAt: 0.3, soft: 0.35, rot: Math.atan2(vy, vx) + Math.PI, nvx: -3, streak: 1
        });
      }
    }
  });
}

/** Chạm Điêu Sà: móng quặp và lốc gió trên từng người, lông vũ bung bay chậm, vệt hất lùi theo hướng sà. */
function thanDieuHit(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_dieu'));
  const rot = Math.atan2(ctx.dirY, ctx.dirX);
  for (const [i, u] of live(ctx.targets).entries()) {
    const c = u.center();
    const f = faceRot(ctx.dirX, ctx.dirY, 1, 0.6);
    if (v) {
      v.spawn(c.x, c.y, { frame: 'pet_dieu_talon', ramp, size: 170, dur: 0.38, delay: i * 0.03, inten: 1.3, inten2: 0.7, from: 0.6, to: 1.1, grow: 0.2, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, rot: f.rot, flipY: f.flipY, nvx: -1.5, streak: 0.6 });
      v.spawn(u.root.x, u.root.y - 30, { frame: 'pet_dieu_gust', ramp, size: 280, dur: 0.75, delay: 0.04 + i * 0.03, inten: 1.05, inten2: 0.5, from: 0.4, to: 1.2, grow: 0.5, fadeIn: 0.03, fadeAt: 0.4, soft: 0.35, rot: f.rot, flipY: f.flipY, vx: ctx.dirX * 90, vy: ctx.dirY * 90, drag: 2, nvx: -2.4, streak: 0.8 });
      for (let k = 0; k < 4; k++) {
        const a = rot + rnd(-1.4, 1.4);
        const sp = rnd(120, 300);
        v.spawn(c.x, c.y, { frame: 'pet_dieu_feather', ramp, size: rnd(60, 90), dur: rnd(0.9, 1.3), delay: 0.03 + k * 0.02, inten: 1.0, inten2: 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, ay: 160, drag: 2.4, rot: rnd(0, Math.PI * 2), spin: rnd(-4, 4), from: 0.8, to: 1, fadeIn: 0.04, fadeAt: 0.55, soft: 0.3 });
      }
    }
    base.spawn(c.x, c.y, { frame: 'streak', ramp, size: 260, stretch: 0.5, dur: 0.3, delay: i * 0.03, inten: 1.0, inten2: 0.5, from: 0.5, to: 1.15, grow: 0.3, fadeAt: 0.3, soft: 0.35, rot, vx: ctx.dirX * 220, vy: ctx.dirY * 220, nvx: -3, streak: 1 });
    inkAt(base, u.root.x, u.root.y, 200, 0.9, i * 0.03);
  }
}

// Cóc Ngậm Xu: Mưa Xu Chia Đều (cả đội địch nhẹ, cộng nộ cả đội ta)

const COC = ['pet_coc0', 'pet_coc1', 'pet_coc2'];

/** Đồng xu xoay quanh trục dọc: bề ngang co theo cos, gần cạnh thì đổi sang khung đồng xu nghiêng. */
function spinCoins(stage: FxStage, coins: Array<{ el: El; w: number; h: number; ph: number; rate: number }>, end: number) {
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    let any = false;
    for (const c of coins) {
      if (!c.el.live) continue;
      any = true;
      const k = Math.cos(c.ph + t * c.rate);
      const edge = Math.abs(k) < 0.28;
      setFrame(c.el, edge ? 'pet_coc_coinEdge' : 'pet_coc_coin');
      c.el.h1 = c.h; c.el.w1 = edge ? c.w * 0.9 : c.w * Math.max(0.3, Math.abs(k));
    }
    return any && t < end;
  });
}

function coin(v: V2Fx, x: number, y: number, o: { ramp: number; size: number; dur: number; delay?: number; vx?: number; vy?: number; ay?: number; drag?: number; layer?: 'glow' | 'ground'; flat?: number; inten?: number }) {
  const el = v.spawn(x, y, { frame: 'pet_coc_coin', ramp: o.ramp, size: o.size, dur: o.dur, delay: o.delay, inten: o.inten ?? 1.2, inten2: 0.8, vx: o.vx, vy: o.vy, ay: o.ay, drag: o.drag, from: 1, to: 1, grow: 0.01, fadeIn: 0.04, fadeAt: 0.7, soft: 0.25, layer: o.layer, flat: o.flat, nvx: 0.6 });
  return el ? { el, w: el.w1, h: el.h1, ph: rnd(0, 6.28), rate: rnd(9, 15) } : null;
}

/**
 * Cóc linh thể ngồi sau Linh Thú ngậm xu, phồng má phồng họng (nảy theo nhịp thở), há miệng phun một vòi xu vồng lên trời phía
 * địch; xu rơi xuống từng người đúng mốc chạm. params: lead, size, ramp, rain (xu mỗi người).
 */
function cocVang(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_coc'));
  const lead = num(ev, 'lead', 0.6), size = num(ev, 'size', 330);
  const cp = ctx.caster.weaponTip(), foot = ctx.caster.root;
  const aim = aimOf(ctx, cp);
  const dx = aim.x - cp.x, dy = aim.y - cp.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
  const tx = inField(cp.x - ux * 20, size), ty = inFieldY(cp.y - size * 0.3, size);
  const f = faceRot(dx, 0, ctx.caster.facing, 0.2);
  base.sigil(foot.x, foot.y, { size: 220, dur: lead + 0.4, spin: 1.0 * ctx.caster.facing, ramp, inten: 1.0 });
  base.wisp(cp.x, cp.y, { count: 3, radius: 100, flat: 0.5, dur: lead, speed: 4 * ctx.caster.facing, size: 110, ramp, inten: 0.9, inward: true });
  if (!v) return;
  const toad = spawnSpirit(v, COC[0]!, tx, ty, { ramp, size, lead, fade: 0.45, rot: f.rot, flipY: f.flipY });
  if (!toad) return;
  stateOf(ctx).spirit = toad;
  const b = { w: toad.w1, h: toad.h1 };
  const mouth = { x: tx + f.dir * size * 0.3, y: ty + size * 0.05 };
  stateOf(ctx).mouth = mouth;
  const coins: Array<{ el: El; w: number; h: number; ph: number; rate: number }> = [];
  // Vòi xu phun vồng lên phía địch (chỉ để nhìn), rồi mưa xu rơi đúng chỗ từng mục tiêu.
  for (let i = 0; i < 9; i++) {
    const a = Math.atan2(uy, ux) + rnd(-0.5, 0.5) - 0.5 * f.dir;
    const sp = rnd(700, 1100);
    const c = coin(v, mouth.x, mouth.y, { ramp, size: rnd(46, 64), dur: 0.55, delay: lead - 0.06 + i * 0.012, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 300, ay: 1200 });
    if (c) coins.push(c);
  }
  spinCoins(stage, coins, lead + 1);
  base.spawn(mouth.x, mouth.y, { frame: 'puff', ramp, size: 200, dur: 0.4, delay: lead - 0.07, inten: 1.0, inten2: 0.5, from: 0.3, to: 1.2, grow: 0.4, fadeIn: 0.02, fadeAt: 0.3, soft: 0.4, vx: ux * 200, vy: uy * 200, drag: 4 });
  timed(stage, lead, 0.9, t => {
    if (!toad.live) return false;
    const k = (t + lead) / lead;
    setFrame(toad, t < -lead * 0.6 ? COC[0]! : t < -0.07 ? COC[1]! : COC[2]!);
    // Phồng: nảy hai nhịp to dần; phun: giật lùi một chút rồi về.
    let s = 1;
    if (t >= -lead * 0.6 && t < -0.07) s = 1 + 0.06 * sineInOut((t + lead * 0.6) / (lead * 0.53)) + 0.025 * Math.sin((t + lead) * 38);
    else if (t >= -0.07) s = 1.04 - 0.04 * expoOut((t + 0.07) / 0.3);
    rescale(toad, b, s);
    toad.x = tx - (t >= -0.07 && t < 0.2 ? f.dir * 14 * Math.sin((t + 0.07) / 0.27 * Math.PI) : 0);
    toad.y = ty - Math.sin(k * Math.PI * 2) * 4;
  });
}

/** Chạm Mưa Xu: xu rơi trúng đầu từng địch, nổ bụi sáng, xu nằm lại trên đất; xu nhỏ bay tới đồng đội được cộng nộ. */
function cocVangHit(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_coc'));
  const per = num(ev, 'rain', 3);
  const coins: Array<{ el: El; w: number; h: number; ph: number; rate: number }> = [];
  for (const [i, u] of live(ctx.targets).entries()) {
    const c = u.center();
    if (v) {
      // Rơi từ trên cao xuống đầu: lệch nhau một chút, cái đầu chạm ngay.
      for (let k = 0; k < per; k++) {
        const fall = 0.16, h = 360;
        const x = c.x + rnd(-26, 26);
        const cc = coin(v, x, c.y - h - 30, { ramp, size: rnd(54, 70), dur: fall + 0.05, delay: Math.max(0, k * 0.07 + i * 0.02 - 0.04), vy: h / fall, ay: 600 });
        if (cc) coins.push(cc);
      }
      v.spawn(c.x, c.y - 10, { frame: 'pet_coc_puff', ramp, size: 170, dur: 0.5, delay: 0.03 + i * 0.02, inten: 1.15, inten2: 0.6, from: 0.4, to: 1.25, grow: 0.5, fadeIn: 0.02, fadeAt: 0.35, soft: 0.35 });
      // Xu nằm lại trên đất, nảy nhẹ rồi tan.
      for (let k = 0; k < 2; k++) {
        const cc = coin(v, u.root.x + rnd(-40, 40), u.root.y + rnd(-8, 10), { ramp, size: 44, dur: 1.1, delay: 0.12 + k * 0.05, layer: 'ground', flat: 0.5, inten: 0.85 });
        if (cc) cc.rate = rnd(2, 4);
      }
    }
    base.embers(c.x, c.y - 20, { count: 3, ramp, angle: -Math.PI / 2, spread: 2.2, speed: [180, 380], gravity: 1100, life: 0.4, size: 34, inten: 1.3 });
  }
  if (v) {
    // Nộ cho đồng đội: xu nhỏ vồng từ miệng cóc tới từng người, tới nơi thì lóe và đốm sáng bay lên.
    const from = stateOf(ctx).mouth ?? ctx.caster.weaponTip();
    for (const [i, u] of live(ctx.allies).entries()) {
      const c = u.center();
      const fly = 0.32;
      const cc = coin(v, from.x, from.y, { ramp, size: 40, dur: fly, delay: i * 0.04, vx: (c.x - from.x) / fly, vy: (c.y - from.y) / fly - 0.5 * 1500 * fly, ay: 1500 });
      if (cc) coins.push(cc);
      v.spawn(c.x, c.y, { frame: 'pet_coc_puff', ramp, size: 120, dur: 0.6, delay: fly + i * 0.04, inten: 1.0, inten2: 0.5, from: 0.4, to: 1.1, grow: 0.4, fadeIn: 0.03, fadeAt: 0.4, soft: 0.35, vy: -40 });
      base.embers(c.x, c.y + 20, { count: 3, ramp, angle: -Math.PI / 2, spread: 0.8, speed: [80, 200], gravity: -120, life: 0.6, size: 28, inten: 1.2 });
    }
  }
  spinCoins(stage, coins, 1.6);
  void p;
}

// Hao Thiên Khuyển: Thiên Cẩu Thực Nguyệt (cắn địch Công cao nhất, xóa buff, ghi tên)

const KHUYEN = ['pet_khuyen0', 'pet_khuyen1', 'pet_khuyen2'];

/**
 * Trăng khuyết hiện trên đầu mục tiêu; đầu chó trời linh thể hiện sau Linh Thú, há hàm gầm gừ (rung), rồi chồm theo đường vồng
 * tới mục tiêu, khép hàm và cắn đúng mốc chạm, ghì lắc đầu rồi tan. params: lead, size, ramp, leap (giây chồm).
 */
function khuyen(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_khuyen'));
  const lead = num(ev, 'lead', 0.55), size = num(ev, 'size', 330), leap = Math.min(lead * 0.8, num(ev, 'leap', 0.28));
  const cp = ctx.caster.weaponTip(), foot = ctx.caster.root;
  const t0 = live(ctx.targets)[0];
  const aim = t0 ? t0.center() : aimOf(ctx, cp);
  const s0 = { x: inField(cp.x - ctx.dirX * 30, size), y: inFieldY(cp.y - size * 0.3, size) };
  const dx = aim.x - s0.x, dy = aim.y - s0.y;
  const f = faceRot(dx, dy, ctx.caster.facing, 0.55);
  // Hàm ghì vào mục tiêu: lệch đầu lùi lại một chút theo hướng chồm để răng nằm đúng thân.
  const d = Math.hypot(dx, dy) || 1;
  const end = { x: aim.x - dx / d * size * 0.18, y: aim.y - dy / d * size * 0.18 };
  base.sigil(foot.x, foot.y, { size: 210, dur: lead + 0.3, spin: -1.4 * ctx.caster.facing, ramp, inten: 0.95 });
  if (!v) return;
  const moonRamp = base.ramp('pet_moon');
  const moonAt = { x: aim.x + ctx.dirX * 40, y: Math.max(140, aim.y - 290) };
  const moon = v.spawn(moonAt.x, moonAt.y, { frame: 'pet_khuyen_moon', ramp: moonRamp, size: 200, dur: lead + 1.5, inten: 1.0, inten2: 0.7, from: 0.7, to: 1, grow: 0.5, fadeIn: 0.18, fadeAt: 0.72, soft: 0.3, rot: -0.3, spin: 0.08, nvx: 0.15 });
  stateOf(ctx).moon = { ...moonAt, el: moon ?? undefined };
  const dog = spawnSpirit(v, KHUYEN[0]!, s0.x, s0.y, { ramp, size, lead, fade: 0.32, rot: f.rot, flipY: f.flipY });
  if (!dog) return;
  stateOf(ctx).spirit = dog;
  const baseRot = f.rot;
  timed(stage, lead, 0.75, t => {
    if (!dog.live) return false;
    let x: number, y: number;
    if (t < -leap) {
      // Gầm gừ: rung nhẹ, rụt về.
      const k = (t + lead) / Math.max(0.05, lead - leap);
      x = s0.x - ctx.dirX * 18 * sineInOut(k) + (Math.random() - 0.5) * 4;
      y = s0.y - ctx.dirY * 18 * sineInOut(k) + (Math.random() - 0.5) * 4;
      dog.rot = baseRot;
    } else if (t <= 0) {
      const u = sineInOut((t + leap) / leap);
      x = lerp(s0.x, end.x, u); y = lerp(s0.y, end.y, u) - Math.sin(u * Math.PI) * 90;
      dog.rot = baseRot + (f.flipY ? 1 : -1) * Math.sin(u * Math.PI) * 0.25;
    } else {
      // Ghì cắn: lắc đầu tắt dần.
      const w = Math.exp(-t * 6);
      x = end.x + Math.sin(t * 60) * 8 * w; y = end.y;
      dog.rot = baseRot + Math.sin(t * 46) * 0.14 * w;
    }
    dog.x = x; dog.y = y;
    setFrame(dog, t < -0.07 ? KHUYEN[0]! : t < -0.015 ? KHUYEN[1]! : KHUYEN[2]!);
  });
}

/** Chạm Thiên Cẩu: vết răng trên người trúng, mảnh buff vỡ văng, trăng bị nuốt (vòng nhật thực), dấu nhật thực trên đầu. */
function khuyenHit(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_khuyen'));
  const moonRamp = base.ramp('pet_moon');
  const st = stateOf(ctx);
  for (const [i, u] of live(ctx.targets).entries()) {
    const c = u.center();
    if (v) {
      v.spawn(c.x, c.y, { frame: 'pet_khuyen_bite', ramp, size: 170, dur: 0.6, delay: i * 0.03, inten: 1.35, inten2: 0.7, from: 0.75, to: 1.05, grow: 0.15, fadeIn: 0.02, fadeAt: 0.4, soft: 0.28, rot: Math.atan2(ctx.dirY, ctx.dirX) * 0.3, nvx: -0.6 });
      // Dấu ghi tên: vòng nhật thực nhỏ lơ lửng trên đầu, xoay chậm.
      const h = u.head();
      v.spawn(h.x, h.y - 26, { frame: 'pet_khuyen_eclipse', ramp, size: 96, dur: 1.8, delay: 0.12, inten: 1.05, inten2: 0.7, from: 0.3, to: 1, grow: 0.3, fadeIn: 0.1, fadeAt: 0.7, soft: 0.3, spin: 1.2, unit: u, nvx: 0.3 });
    }
    base.spawn(c.x, c.y, { frame: 'dot', ramp, size: 180, dur: 0.24, inten: 1.3, inten2: 0.7, from: 0.4, to: 1.15, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
    // Mảnh buff bị xóa: tia trắng ngà văng tỏa tròn.
    base.embers(c.x, c.y, { count: 7, ramp: moonRamp, angle: -Math.PI / 2, spread: 6.2, speed: [260, 620], gravity: 500, life: 0.38, size: 40, inten: 1.5 });
    inkAt(base, u.root.x, u.root.y, 190, 1.0);
  }
  if (v && st.moon) {
    // Trăng bị nuốt: vòng nhật thực che lên trăng, trăng tối lại.
    v.spawn(st.moon.x, st.moon.y, { frame: 'pet_khuyen_eclipse', ramp, size: 230, dur: 1.2, inten: 1.2, inten2: 0.6, from: 0.4, to: 1.05, grow: 0.35, fadeIn: 0.04, fadeAt: 0.55, soft: 0.3, spin: 0.6, nvx: 0.4 });
    const m = st.moon.el;
    if (m?.live) { m.i0 = 0.55; m.i1 = 0.35; }
  }
}

// Kim Quy: Mai Rùa Hộ Quốc (khiên cả đội, hồi 3 người thấp máu)

const QUY = ['pet_quy0', 'pet_quy1', 'pet_quy2'];

/**
 * Rùa thần linh thể bơi lên từ sau Linh Thú tới trên đầu đội ta (quạt chân theo nhịp), ngẩng đầu gọi đúng mốc chạm; mai rùa
 * khổng lồ hiện dưới đất quanh đội, tấm khiên lục giác bay từ rùa tới từng đồng đội. params: lead, size, ramp.
 */
function kimQuy(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_quy'));
  const lead = num(ev, 'lead', 0.7), size = num(ev, 'size', 360);
  const cp = ctx.caster.weaponTip(), foot = ctx.caster.root;
  const team = alliesOf(ctx, cp);
  const s0 = { x: inField(cp.x, size), y: inFieldY(cp.y - 40, size) };
  const s1 = { x: team.x, y: team.y - 160 };
  base.sigil(foot.x, foot.y, { size: 220, dur: lead + 0.2, spin: 0.8 * ctx.caster.facing, ramp, inten: 0.95 });
  base.wisp(cp.x, cp.y, { count: 3, radius: 100, flat: 0.5, dur: lead, speed: 3.5 * ctx.caster.facing, size: 120, ramp, inten: 0.9, inward: true });
  if (!v) return;
  const f0 = faceRot(s1.x - s0.x, s1.y - s0.y, ctx.caster.facing, 0.35);
  const turtle = spawnSpirit(v, QUY[0]!, s0.x, s0.y, { ramp, size, lead, fade: 0.5, tail: 0.45, rot: f0.rot, flipY: f0.flipY });
  if (!turtle) return;
  stateOf(ctx).spirit = turtle;
  // Mai rùa trên đất quanh đội: hiện ngay trước mốc chạm, quay nhanh trên mặt sàn (mảnh dẹt có spin, V2Fx PLANE_TURN) rồi
  // chậm dần và tan (vòng AoE lớn quay nhanh rồi biến mất, không xoay chậm trượt ngang).
  v.spawn(team.x, team.y + 70, { frame: 'pet_quy_shell', ramp, size: 560, flat: 0.42, dur: 1.25, delay: Math.max(0, lead - 0.18), inten: 1.05, inten2: 0.6, from: 0.7, to: 1.02, grow: 0.3, fadeIn: 0.1, fadeAt: 0.5, soft: 0.3, spin: 2.4 * ctx.caster.facing, layer: 'ground', nvx: 0.15 });
  inkAt(base, team.x, team.y + 70, 560, 1.25, Math.max(0, lead - 0.18), 0.22);
  const swim = Math.max(0.1, lead - 0.12);
  timed(stage, lead, 1.0, t => {
    if (!turtle.live) return false;
    const k = Math.min(1, (t + lead) / swim);
    const e = sineInOut(k);
    turtle.x = lerp(s0.x, s1.x, e);
    turtle.y = lerp(s0.y, s1.y, e) - Math.sin(e * Math.PI) * 60 + Math.sin((t + lead) * 7) * 4;
    if (t < -0.1) setFrame(turtle, QUY[Math.floor((t + lead) * 7) % 2 === 0 ? 0 : 2]!);
    else if (t < 0.45) setFrame(turtle, QUY[1]!);
    else { setFrame(turtle, QUY[Math.floor(t * 7) % 2 === 0 ? 0 : 2]!); turtle.y -= (t - 0.45) * 60; }
  });
  // Tấm khiên lục giác bay tới từng đồng đội, tới đúng mốc chạm.
  const fly = Math.min(0.3, lead * 0.5);
  for (const [i, u] of live(ctx.allies).entries()) {
    const c = u.center();
    v.spawn(s1.x, s1.y, { frame: 'pet_quy_hex', ramp, size: 70, dur: fly, delay: Math.max(0, lead - fly) + i * 0.015, inten: 1.2, inten2: 0.9, vx: (c.x - s1.x) / fly, vy: (c.y - s1.y) / fly, from: 0.6, to: 1.2, grow: 0.8, fadeIn: 0.1, fadeAt: 0.85, soft: 0.25, spin: 5 });
  }
}

/** Chạm Mai Rùa: khiên lục giác dựng trước thân từng đồng đội, vòng gợn nước dưới chân (hồi), bụi sáng bốc lên. */
function kimQuyHit(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const v = pv(stage), base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(str(ev, 'ramp', 'pet_quy'));
  for (const [i, u] of live(ctx.allies).entries()) {
    const c = u.center();
    if (v) {
      v.spawn(c.x, c.y, { frame: 'pet_quy_hex', ramp, size: u.height * 1.05, dur: 1.0, delay: i * 0.025, inten: 1.0, inten2: 0.55, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.04, fadeAt: 0.5, soft: 0.3, unit: u, nvx: 0.2, nvy: -0.3 });
      for (let k = 0; k < 2; k++) v.spawn(u.root.x, u.root.y, { frame: 'pet_quy_ripple', ramp, size: 220, flat: 0.45, dur: 0.8, delay: 0.05 + k * 0.18 + i * 0.025, inten: 1.0, inten2: 0.45, from: 0.3, to: 1.15, grow: 0.7, fadeIn: 0.02, fadeAt: 0.35, soft: 0.35, layer: 'ground', nvx: 0.4 });
    }
    base.spawn(c.x, c.y, { frame: 'ring', ramp, size: u.height * 1.3, flat: 0.95, dur: 0.45, delay: i * 0.025, inten: 1.0, inten2: 0.5, from: 0.3, to: 1.05, grow: 0.5, fadeAt: 0.3, soft: 0.35, nvx: 0.6 });
    base.embers(c.x, c.y + 30, { count: 3, ramp, angle: -Math.PI / 2, spread: 0.9, speed: [70, 180], gravity: -100, life: 0.7, size: 26, inten: 1.2 });
  }
}

export const PETS_FX: Record<string, CustomFx> = {
  x_pet_ho_bao: hoBao,
  x_pet_ho_bao_hit: hoBaoHit,
  x_pet_than_dieu: thanDieu,
  x_pet_than_dieu_hit: thanDieuHit,
  x_pet_coc_vang: cocVang,
  x_pet_coc_vang_hit: cocVangHit,
  x_pet_hao_thien_khuyen: khuyen,
  x_pet_hao_thien_khuyen_hit: khuyenHit,
  x_pet_kim_quy: kimQuy,
  x_pet_kim_quy_hit: kimQuyHit
};
