// Hiệu ứng riêng của Đại Hiệp Đòi Nợ (R warrior, Giang Hồ). Tên x_dai_hiep_doi_no_<tên>, gọi từ
// timeline dhdn_basic ở battle/vfx/skills/giangho.json, gộp vào GIANGHO_FX ở custom/giangho.ts.
//   đòn thường Gõ Cửa  hai nhịp "cốc cốc": nhịp đầu chớp nhỏ ở bàn tính, nhịp sau vệt quét hạt bàn tính rồi chớp gõ cửa trên
//                      mục tiêu, hạt bàn tính bật khỏi khung bay tung tóe, nảy một nhịp trên đất rồi tan;
//   dấu lãi            nội tại Lãi Mẹ Đẻ Lãi Con (rampAtk perTarget: mỗi đòn thường liên tiếp vào cùng một con nợ +5% Công,
//                      tối đa 4 lần, đổi con nợ thì về 0 như sim đếm ở kit2.countRamp): sau mỗi đòn một đồng xu lỗ vuông rơi
//                      chồng lên cột xu trên đầu hắn (1 tới 4 đồng), dấu cộng bút lông nảy cạnh cột và chữ lãi đang có; đủ 4
//                      lần thì cột thành chồng xu lớn, chữ "Lãi chồng lãi!"; đổi con nợ thì chữ "Nợ mới" và cột về 1 đồng.
// Texture: sheet trắng xám nền đen art/vfx/p51/dai_hiep_doi_no/, atlas public/vfx/p51/dai_hiep_doi_no/ (heroAtlas.ts).
import type { CastCtx, FxPoint, FxStage } from '../../FxStage';
import type { FxEvent } from '../../types';
import type { CustomFx } from '../types';
import type { UnitView } from '../../../UnitView';
import type { V2Fx } from '../../material/V2Fx';
import { rampV } from '../../material/ramps';
import { heroAtlas } from './heroAtlas';

const A = heroAtlas('dai_hiep_doi_no', 96);

// Gỗ, xu: dải earth (nâu ngà, không vàng chói); mực son của dấu cộng: p51_son (heroAtlas.ts).
const R = { go: rampV('earth'), son: rampV('p51_son'), ink: rampV('ink') };
const num = (ev: FxEvent, k: string, d: number) => { const v = ev.params?.[k]; return typeof v === 'number' ? v : d; };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

/** Mỗi lần cộng lãi +5% Công, tối đa 4 lần (dữ liệu nội tại rampAtk của tướng). */
const PER = 5, MAX = 4;
/** Số đòn thường liên tiếp vào cùng con nợ của từng đơn vị và con nợ đó (UnitView mới mỗi trận nên tự về 0). */
const stacks = new WeakMap<UnitView, { n: number; debtor: UnitView | null }>();

function inkAt(base: V2Fx, x: number, y: number, size: number, dur: number, alpha = 0.2) {
  base.spawn(x, y, { frame: 'puff', ramp: R.ink, size, flat: 0.4, dur, alpha, layer: 'ink', from: 0.6, to: 1.05, fadeIn: 0.1, fadeAt: 0.5 });
}

/** Một hạt bàn tính văng theo trọng lực, nảy một nhịp ở mặt đất floor rồi tan. */
function bead(stage: FxStage, v: V2Fx, x: number, y: number, floor: number, vx: number, vy: number, size: number) {
  const el = v.spawn(x, y, { frame: 'dh_bead', ramp: R.go, size, dur: 0.9, inten: 1.15, inten2: 0.8, from: 0.8, to: 1, grow: 0.1, fadeIn: 0.02, fadeAt: 0.75, soft: 0.22, rot: rnd(0, TAU), spin: rnd(-14, 14) });
  if (!el) return;
  let px = x, py = y, bx = vx, by = vy, bounced = false;
  stage.addUpdater(dt => {
    if (!el.live) return false;
    by += 1500 * dt;
    px += bx * dt; py += by * dt;
    if (py > floor && by > 0) {
      py = floor;
      if (bounced) { by = 0; bx *= 0.5; } else { bounced = true; by = -by * 0.38; bx *= 0.6; el.spin *= 0.5; }
    }
    el.x = px; el.y = py;
    return true;
  });
}

/**
 * Gõ cửa (fx knock, at target): vệt quét hạt bàn tính theo hướng đòn, chớp gõ cửa trên mục tiêu, hạt bàn tính tung tóe nảy trên
 * đất, bụi gỗ. params: size, beads.
 */
function knock(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 130), n = num(ev, 'beads', 6), face = ctx.caster.facing;
  const hx = p.x - face * 18, hy = p.y - 8;
  if (v) {
    v.spawn(hx - face * 30, hy - 20, { frame: 'dh_swipe', ramp: R.go, size: size * 1.4, dur: 0.22, inten: 1.0, inten2: 0.4, from: 0.8, to: 1.05, grow: 0.2, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, rot: face > 0 ? 0.5 : Math.PI - 0.5, flipY: face < 0, nvx: -2 });
    v.spawn(hx, hy, { frame: 'dh_knock', ramp: R.go, size, dur: 0.24, inten: 1.1, inten2: 0.45, from: 0.4, to: 1.15, grow: 0.25, fadeIn: 0.01, fadeAt: 0.25, soft: 0.3, rot: rnd(0, TAU) });
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + face * rnd(-0.2, 1.1);
      const sp = rnd(220, 420);
      bead(stage, v, hx, hy, p.feet + rnd(-8, 8), Math.cos(a) * sp, Math.sin(a) * sp, rnd(20, 28));
    }
  } else {
    base.spawn(hx, hy, { frame: 'dot', ramp: R.go, size: size * 0.8, dur: 0.2, inten: 1.3, from: 0.4, to: 1.2, fadeAt: 0.25 });
  }
  base.spawn(hx, hy, { frame: 'dot', ramp: R.go, size: size * 1.1, dur: 0.18, inten: 1.0, inten2: 0.3, from: 0.4, to: 1.2, fadeIn: 0.01, fadeAt: 0.2 });
  inkAt(base, p.x, p.feet, 110, 0.6);
}

/** Nhịp gõ đầu (fx tap, at weapon): chớp nhỏ ở khung bàn tính, hai hạt lách cách. */
function tap(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const v = A.fx(stage), base = stage.v2;
  if (!base) return;
  const size = num(ev, 'size', 70);
  if (v) v.spawn(p.x, p.y, { frame: 'dh_knock', ramp: R.go, size, dur: 0.16, inten: 1.1, inten2: 0.4, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.01, fadeAt: 0.25, soft: 0.3, rot: rnd(0, TAU) });
  else base.spawn(p.x, p.y, { frame: 'dot', ramp: R.go, size, dur: 0.15, inten: 1.1, fadeAt: 0.3 });
}

/**
 * Dấu lãi (fx interest, at caster): cột xu trên đầu, đồng mới rơi xuống chồng lên (nảy nhẹ), dấu cộng son nảy cạnh cột, chữ
 * "Lãi +n%". Đủ MAX lần thì thay bằng chồng xu lớn và chữ "Lãi chồng lãi!". params: hold.
 */
function interest(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const base = stage.v2;
  if (!base) return;
  const c = ctx.caster, face = c.facing;
  // Con nợ là mục tiêu của đòn (ctx.targets[0], cùng mục tiêu sim đếm); đổi con nợ thì lãi tính lại từ 1.
  const debtor = ctx.targets[0] ?? null;
  const was = stacks.get(c);
  const fresh = !!was && was.debtor !== debtor;
  const n = Math.min(MAX, (was && !fresh ? was.n : 0) + 1);
  stacks.set(c, { n: (was && !fresh ? was.n : 0) + 1, debtor });
  const hold = num(ev, 'hold', 0.95);
  const top = () => { const h = c.head(); return { x: h.x - face * 4, y: h.y - c.height * 0.32 }; };
  const t0 = top();
  stage.text(n >= MAX ? 'Lãi chồng lãi!' : fresh ? 'Nợ mới' : `Lãi +${n * PER}%`, t0.x + face * 6, t0.y - 70, 0xd8b48c, n >= MAX ? 30 : 26, hold);
  const v = A.fx(stage);
  if (!v) { base.spawn(t0.x, t0.y, { frame: 'dot', ramp: R.go, size: 40, dur: hold, inten: 1.1, fadeAt: 0.7, unit: c }); return; }
  const els: Array<{ el: NonNullable<ReturnType<V2Fx['spawn']>>; dy: number; drop: number }> = [];
  const coin = { ramp: R.go, inten: 1.15, inten2: 0.9, from: 1, to: 1, grow: 0.01, fadeIn: 0.05, fadeAt: 0.78, soft: 0.25, dur: hold };
  if (n >= MAX) {
    const el = v.spawn(t0.x, t0.y, { ...coin, frame: 'dh_stack', size: 66 });
    if (el) els.push({ el, dy: -6, drop: 60 });
  } else {
    // Đồng xu nhìn nghiêng (ép dọc) xếp chồng, đồng mới nhất rơi từ trên xuống.
    for (let i = 0; i < n; i++) {
      const el = v.spawn(t0.x, t0.y, { ...coin, frame: 'dh_coin', size: 48, flat: 0.55 });
      if (el) els.push({ el, dy: -i * 11, drop: i === n - 1 ? 50 : 0 });
    }
  }
  const plus = v.spawn(t0.x + face * 36, t0.y - 14, { frame: 'dh_plus', ramp: R.son, size: 38, dur: hold * 0.8, inten: 1.2, inten2: 0.7, from: 0.3, to: 1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.6, soft: 0.25, rot: 0.15 });
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    const q = top();
    for (const e of els) {
      if (!e.el.live) continue;
      // Rơi 0,16 giây rồi nảy một nhịp nhỏ.
      const u = Math.min(1, t / 0.16);
      const bounce = t > 0.16 && t < 0.3 ? Math.sin((t - 0.16) / 0.14 * Math.PI) * 6 : 0;
      e.el.x = q.x; e.el.y = q.y + e.dy - e.drop * (1 - u * u) - bounce;
    }
    if (plus?.live) { plus.x = q.x + face * 36; plus.y = q.y - 14 - t * 24; }
    return t < hold + 0.1;
  });
}

export const DAI_HIEP_DOI_NO_FX = {
  x_dai_hiep_doi_no_tap: tap,
  x_dai_hiep_doi_no_knock: knock,
  x_dai_hiep_doi_no_interest: interest
} satisfies Record<string, CustomFx>;
