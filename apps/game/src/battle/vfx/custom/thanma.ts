// Hiệu ứng riêng (fx x_<heroId>_<tên>) của tướng phe Thần Ma, do task VFX phe này viết. Mỗi hàm chạy một lần cho mỗi điểm đặt
// của sự kiện; cần chạy theo thời gian thì dùng stage.addUpdater. Ảnh sinh vật hay vật thể lớn phải là art.
// Art: mỗi tướng một atlas nhỏ public/vfx/<heroId>_fx.webp + .json (cắt bằng art/vfx/<heroId>/build.py), nạp ngầm lúc
// module được nạp trên trình duyệt. Chưa nạp xong thì hiệu ứng bỏ phần ảnh, vẫn chạy phần hạt. Ảnh vẽ blend thường ở lớp over
// (trên con rối) hoặc ground (dưới chân), quầng sáng kèm theo là sprite add ở lớp glow.
// Thời gian: ev.t âm là hẹn trong lúc lấy đà, nên mốc chạm tính theo đồng hồ riêng của hiệu ứng là -ev.t.
// Đồ vật không có mặt mũi (khăn Hỗn Thiên Lăng, Phong Thần Bảng, hành lý, biển chỉ đường) vẽ bằng Graphics.
import { BitmapText, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { UnitView } from '../../UnitView';
import { vfx } from '../atlas';
import type { CastCtx, FxPoint, FxStage } from '../FxStage';
import type { FxEvent } from '../types';
import type { CustomFx } from './types';
import { atlasPack, sheetPack, texPack } from '../packs';
import type { V2Atlas } from '../packs';
import { registerRamp, rampV } from '../material/ramps';
import { mat, VfxBatch } from '../material/VfxBatch';
import type { V2Batch } from '../material/VfxBatch';
import { v2Tex } from '../material/tex';
import type { V2Tex } from '../material/tex';
import { expoOut } from '../material/V2Fx';

// Dải màu riêng của phe Thần Ma (VFX v2). Mốc 0 đen, đã hạ bão hòa, mốc sáng nghiêng về ngà.
registerRamp('tm_dao', [[0, 0x000000], [0.22, 0x2e0e14], [0.5, 0x9a4652], [0.78, 0xd88a86], [1, 0xf0c4bc]]);
registerRamp('tm_tammuoi', [[0, 0x000000], [0.18, 0x2c0406], [0.42, 0xa01e18], [0.66, 0xd85a26], [0.85, 0xf2ae72], [1, 0xfff0dc]]);
registerRamp('tm_nguu', [[0, 0x000000], [0.2, 0x281006], [0.45, 0x843a14], [0.7, 0xc87a3a], [0.88, 0xecc08c], [1, 0xfff2e0]]);
registerRamp('tm_cot', [[0, 0x000000], [0.22, 0x140c26], [0.48, 0x563a86], [0.72, 0xa496cc], [0.9, 0xdedaf0], [1, 0xfdfcff]]);
registerRamp('tm_dan', [[0, 0x000000], [0.2, 0x2a1204], [0.45, 0x944c12], [0.68, 0xd88c2e], [0.86, 0xf2ca82], [1, 0xfff6e2]]);

/** Tướng có atlas art trong public/vfx. */
const SHEETS = ['na_tra', 'ton_ngo_khong', 'nhi_lang_than', 'nguu_ma_vuong', 'bach_long_ma', 'bach_cot_tinh', 'thai_thuong_lao_quan'];
const TEX = new Map<string, Texture>();

// Mỗi sheet một gói (vfx/packs.ts, chủ ở packOwners.ts): nạp trước trận có tướng đó, trả khi lâu không dùng. Chưa có ảnh thì
// hiệu ứng chỉ chạy phần hạt.
for (const hero of SHEETS) {
  const names: string[] = [];
  sheetPack(`/vfx/${hero}_fx`, sheet => {
    for (const n of names.splice(0)) TEX.delete(n);
    if (sheet) for (const [name, t] of Object.entries(sheet.textures)) { TEX.set(name, t); names.push(name); }
  });
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (u: number) => 1 - (1 - u) * (1 - u);
const easeIn = (u: number) => u * u;
/** Nảy quá đà rồi về 1 (bật ra). */
const pop = (u: number) => { const v = clamp01(u); return v < 0.7 ? easeOut(v / 0.7) * 1.15 : 1.15 - 0.15 * ((v - 0.7) / 0.3); };
const num = (ev: FxEvent, key: string, d: number) => { const v = ev.params?.[key]; return typeof v === 'number' ? v : d; };
/** Đồng hồ riêng của hiệu ứng lúc đòn chạm. */
const impactAt = (ev: FxEvent) => Math.max(0, -ev.t);

/** Sprite (neo giữa, hoặc giữa đáy khi bottom), cao h px. null khi ảnh chưa nạp. */
function art(name: string, layer: Container, h: number, bottom = false): Sprite | null {
  const t = TEX.get(name);
  if (!t) return null;
  const s = new Sprite(t);
  s.anchor.set(0.5, bottom ? 1 : 0.5);
  s.scale.set(h / t.height);
  layer.addChild(s);
  return s;
}

/** Quầng sáng add bám theo một art. */
function halo(stage: FxStage, color: number, size: number): Sprite {
  const s = new Sprite(vfx('glow'));
  s.anchor.set(0.5);
  s.blendMode = 'add';
  s.tint = color;
  s.scale.set(size / 64);
  stage.glow.addChild(s);
  return s;
}

/** Chạy fn(t) theo thời gian sim tới dur rồi hủy các object kèm theo. */
function play(stage: FxStage, dur: number, fn: (t: number) => void, own: Array<{ destroy(): void } | null>) {
  let t = 0;
  fn(0);
  stage.addUpdater(dt => { t += dt; fn(Math.min(t, dur)); return t < dur; }, () => { for (const o of own) o?.destroy(); });
}

function center(u: UnitView | null | undefined, fallback: { x: number; y: number }) { return u?.alive === false ? fallback : u ? u.center() : fallback; }

function puff(stage: FxStage, x: number, y: number, color = 0xf2ecff, count = 6, size = 1) {
  stage.dust.burst(x, y, { count, frame: 'dust', color, alpha: 0.7, speed: [60, 200], life: [0.35, 0.6], spread: Math.PI * 2, flat: 0.6, gravity: -60, drag: 3, size: 0.8 * size, size2: 2 * size, fadeIn: 0.1, priority: 0 });
}

function hitOn(stage: FxStage, ctx: CastCtx, u: UnitView, type: Parameters<FxStage['hit']>[0], color: number, power: number) {
  if (!u.alive) return;
  stage.hit(type, u, ctx.caster.root.x, ctx.caster.root.y - ctx.caster.height * 0.5, null, color, power, false, true);
}

// Na Tra

/** Phong Hỏa Luân: hai bánh xe lửa đứng dưới hai bàn chân, quay tít, nhả lửa. params: dur. */
function naTraWheels(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, dur = num(ev, 'dur', 1.2);
  const wheels = [art('na_tra_wheel', stage.over, h * 0.3), art('na_tra_wheel', stage.over, h * 0.3)];
  const glow = halo(stage, 0xff6a1a, h * 0.7);
  let emit = 0;
  play(stage, dur, t => {
    const a = Math.min(clamp01(t / 0.12), clamp01((dur - t) / 0.25));
    const x = c.root.x + c.body.x, y = c.root.y + c.body.y;
    wheels.forEach((w, i) => {
      if (!w) return;
      w.position.set(x + (i ? 0.16 : -0.14) * h * c.facing, y - h * 0.03);
      w.rotation = t * 14 * c.facing;
      w.alpha = a;
      w.scale.y = w.scale.x * (i ? 1 : 0.92);
    });
    glow.position.set(x, y - h * 0.05); glow.alpha = a * 0.55; glow.scale.y = glow.scale.x * 0.45;
    emit += 1;
    if (emit % 5 === 0 && a > 0.5) stage.sparks.burst(x, y - h * 0.04, { count: 1, frame: 'fire', color: 0xffb040, color2: 0xff3010, speed: [30, 90], life: [0.25, 0.4], gravity: -380, size: 0.5, size2: 0.2, radius: h * 0.18, alpha: 0.8, priority: 0 });
  }, [...wheels, glow]);
}

/** Càn Khôn Quyển: vòng vàng ném xoáy tới mục tiêu chính, chạm đúng mốc chạm, nảy về tay. params: fly. */
function naTraRing(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, fly = num(ev, 'fly', 0.3), back = 0.3;
  const ring = art('na_tra_ring', stage.over, h * 0.38);
  const glow = halo(stage, 0xffd040, h * 0.8);
  let struck = false;
  const start = { x: p.x, y: p.y };
  play(stage, fly + back, t => {
    const tgt = ctx.targets[0];
    const end = center(tgt, { x: start.x + 260 * ctx.caster.facing, y: start.y });
    let x: number, y: number;
    if (t <= fly) {
      const u = t / fly;
      x = start.x + (end.x - start.x) * u; y = start.y + (end.y - start.y) * u - Math.sin(u * Math.PI) * h * 0.6;
    } else {
      if (!struck) {
        struck = true;
        stage.sparks.burst(end.x, end.y, { count: 10, frame: 'spark', color: 0xffffff, color2: 0xffc020, speed: [300, 800], life: [0.15, 0.35], gravity: 900, stretch: 0.8, size: 0.55, size2: 0.3, priority: 2 });
        stage.sprites.play('flare', end.x, end.y, { tint: 0xffd040, dur: 0.22, sx0: 0.4, sy0: 0.2, sx1: 1.8, sy1: 0.6, a0: 0.7 });
      }
      const u = (t - fly) / back, home = ctx.caster.center();
      x = end.x + (home.x - end.x) * easeIn(u); y = end.y + (home.y - end.y) * easeIn(u) - Math.sin(u * Math.PI) * h * 0.4;
    }
    const a = t > fly + back * 0.6 ? clamp01((fly + back - t) / (back * 0.4)) : 1;
    if (ring) { ring.position.set(x, y); ring.rotation = t * 18 * ctx.caster.facing; ring.alpha = a; ring.scale.y = ring.scale.x * (0.55 + 0.45 * Math.abs(Math.cos(t * 9))); }
    glow.position.set(x, y); glow.alpha = a * 0.6;
  }, [ring, glow]);
}

/** Hỗn Thiên Lăng: dải lụa đỏ quấn vòng quanh người rồi bung ra. params: dur. */
function naTraSash(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, dur = num(ev, 'dur', 1);
  const g = new Graphics();
  stage.over.addChild(g);
  const N = 16;
  const xs = new Float32Array(N), ys = new Float32Array(N);
  play(stage, dur, t => {
    g.clear();
    const u = t / dur, a = Math.min(clamp01(t / 0.1), clamp01((dur - t) / 0.25));
    if (a <= 0) return;
    const cx = c.root.x + c.body.x, cy = c.root.y + c.body.y - h * 0.5;
    const rx = h * (0.45 + 0.35 * u), ry = h * (0.16 + 0.1 * u);
    for (let i = 0; i < N; i++) {
      const ang = t * 10 * c.facing - i * 0.28;
      xs[i] = cx + Math.cos(ang) * rx;
      ys[i] = cy + Math.sin(ang) * ry - h * 0.25 * Math.sin(u * Math.PI) + Math.sin(i * 0.9 + t * 14) * 5;
    }
    for (const [col, k] of [[0x1a0508, 1.7], [0xd8203c, 1], [0xff8aa0, 0.35]] as const) {
      for (let i = 1; i < N; i++) {
        const w = (1 - i / N) * h * 0.11 * k + (k > 1 ? 3 : 0);
        g.moveTo(xs[i - 1]!, ys[i - 1]!).lineTo(xs[i]!, ys[i]!).stroke({ width: w, color: col, cap: 'round', alpha: a });
      }
    }
  }, [g]);
}

/** Hoa sen nở dưới chân (Na Tra tái sinh từ hoa sen). params: dur. */
function naTraLotus(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, dur = num(ev, 'dur', 1);
  const s = art('na_tra_lotus', stage.ground, h * 0.42);
  const glow = halo(stage, 0xff7ab0, h * 0.9);
  stage.sparks.burst(p.x, p.feet - h * 0.1, { count: 8, frame: 'star', color: 0xffffff, color2: 0xff7ab0, speed: [80, 220], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 2.4, gravity: -120, size: 0.5, size2: 0.1, priority: 0 });
  play(stage, dur, t => {
    const a = clamp01((dur - t) / 0.3);
    const k = pop(t / 0.25);
    if (s) { s.position.set(p.x, p.feet + h * 0.06); s.scale.set((h * 0.42 / s.texture.height) * k); s.alpha = a; }
    glow.position.set(p.x, p.feet - h * 0.05); glow.alpha = a * 0.5; glow.scale.y = glow.scale.x * 0.5;
  }, [s, glow]);
}

// Tôn Ngộ Không

/**
 * Phân thân bằng art. phase rise (at caster): count phân thân bật ra trong làn khói quanh người, nhảy vút lên khỏi màn.
 * phase fall (at target): mỗi mục tiêu một phân thân từ trên trời nện gậy xuống, đứng một nhịp rồi hóa khói. params: drop.
 */
function tnkClones(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, face = ctx.caster.facing;
  if (ev.params?.phase === 'fall') {
    const i = Math.max(0, p.unit ? ctx.targets.indexOf(p.unit) : 0);
    const s = art(`ton_ngo_khong_clone${i % 3}`, stage.over, h * 0.95, true);
    const drop = num(ev, 'drop', 0.1), hold = 0.3, dur = drop + hold + 0.1;
    const tx = p.x - face * h * 0.45;
    let landed = false;
    play(stage, dur, t => {
      if (t < drop) {
        const u = easeIn(t / drop);
        s?.position.set(tx, p.feet - h * 2.4 * (1 - u));
      } else {
        if (!landed) {
          landed = true;
          if (p.unit) hitOn(stage, ctx, p.unit, 'blunt', 0xffd23f, 0.9);
        }
        const k = (t - drop) / hold;
        s?.position.set(tx, p.feet);
        if (s) s.scale.y = Math.abs(s.scale.x) * (k < 0.25 ? 0.82 + 0.72 * k : 1);
        if (t > drop + hold && s) s.alpha = clamp01((dur - t) / 0.1);
      }
      if (s) s.scale.x = Math.abs(s.scale.x) * face;
    }, [s]);
    stage.addUpdater(((acc = 0) => (dt: number) => { acc += dt; if (acc >= drop + hold) { puff(stage, tx, p.feet - h * 0.45, 0xf2ecff, 6); return false; } return true; })());
    return;
  }
  const n = num(ev, 'count', 3), dur = 0.55;
  const offs = [[-0.55, 0], [0.55, -0.05], [0.05, 0.08]];
  for (let i = 0; i < n; i++) {
    const s = art(`ton_ngo_khong_clone${i % 3}`, stage.over, h * 0.85, true);
    const o = offs[i % 3]!, x0 = p.x + o[0]! * h * face, y0 = p.feet + o[1]! * h, delay = i * 0.05;
    puff(stage, x0, y0 - h * 0.4, 0xf2ecff, 5);
    play(stage, dur, t => {
      if (!s) return;
      const u = clamp01((t - delay) / (dur - delay));
      s.visible = t >= delay;
      const k = pop(u / 0.3);
      s.scale.set((h * 0.85 / s.texture.height) * k);
      s.scale.x *= face;
      const up = u < 0.45 ? 0 : easeIn((u - 0.45) / 0.55);
      s.position.set(x0 + up * h * 0.6 * face, y0 - up * h * 3.2);
      s.alpha = 1 - clamp01((u - 0.8) / 0.2);
    }, [s]);
  }
}

// Nhị Lang Thần

/** Thiên Nhãn: mắt thứ ba mở trên đầu (mí từ khép tới mở), nạp sáng, chớp mạnh đúng mốc chạm. params: open, dur. */
function nltEye(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, open = num(ev, 'open', 0.3), dur = num(ev, 'dur', 1), hit = impactAt(ev);
  const s = art('nhi_lang_than_eye', stage.over, h * 0.7);
  const glow = halo(stage, 0x5f8fff, h * 1.1);
  const dy = p.y - c.center().y;
  play(stage, dur, t => {
    const cp = c.center();
    const x = cp.x, y = cp.y + dy;
    const pulse = t >= hit ? Math.max(0, 1 - (t - hit) / 0.25) : 0;
    const k = 1 + 0.3 * pulse;
    const a = clamp01((dur - t) / 0.25);
    if (s) {
      const base = h * 0.7 / s.texture.height;
      s.position.set(x, y);
      s.scale.set(base * k, base * k * Math.max(0.05, easeOut(clamp01(t / open))));
      s.alpha = a;
    }
    glow.position.set(x, y); glow.alpha = a * (0.15 + 0.2 * clamp01(t / hit) + pulse * 0.35);
  }, [s, glow]);
}

/** Hao Thiên Khuyển: chó lao vồng từ chủ tới mục tiêu, cắn (trúng đòn chém), nảy lùi rồi mờ. params: dur (thời gian lao). */
function nltDog(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, fly = num(ev, 'dur', 0.26), back = 0.3;
  const s = art('nhi_lang_than_dog', stage.over, h * 0.62);
  const start = { x: p.x, y: p.y - h * 0.35 };
  let bit = false;
  let last = { x: start.x + 220 * ctx.caster.facing, y: start.y };
  play(stage, fly + back, t => {
    const tgt = ctx.targets[0];
    if (tgt?.alive) last = tgt.center();
    const dir = last.x >= start.x ? 1 : -1;
    let x: number, y: number;
    if (t <= fly) {
      const u = t / fly;
      x = start.x + (last.x - dir * h * 0.25 - start.x) * u; y = start.y + (last.y - start.y) * u - Math.sin(u * Math.PI) * h * 0.55;
    } else {
      if (!bit) {
        bit = true;
        if (tgt) hitOn(stage, ctx, tgt, 'cut', 0xdfe8ff, 1);
      }
      const u = (t - fly) / back;
      x = last.x - dir * h * (0.25 + 0.4 * u); y = last.y - Math.sin(u * Math.PI) * h * 0.25;
    }
    if (s) {
      s.position.set(x, y);
      s.scale.x = Math.abs(s.scale.x) * dir;
      s.rotation = (t <= fly ? (t / fly - 0.5) * 0.5 : -0.2) * dir;
      s.alpha = t > fly ? clamp01((fly + back - t) / (back * 0.6)) : 1;
    }
  }, [s]);
}

// Ngưu Ma Vương, Bạch Long Mã: sinh vật lao qua hàng mục tiêu

/** Sinh vật lao từ sau lưng người ra chiêu qua cụm mục tiêu (tới nơi đúng mốc chạm) rồi vụt đi, bụi cuộn sau vó. */
function charge(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, name: string, height: number, glowColor: number, glowAlpha: number, dust: number, onArrive?: (x: number, y: number) => void, tint = 0xffffff) {
  const h = ctx.caster.height, arrive = num(ev, 'arrive', impactAt(ev) || 0.3), dur = num(ev, 'dur', arrive + 0.3);
  const s = art(name, stage.over, h * height, true);
  if (s) s.tint = tint;
  const glow = halo(stage, glowColor, h * height * 1.6);
  const face = ctx.caster.facing;
  const x0 = p.x - face * h * 1.1, y0 = p.feet;
  let emit = 0, arrived = false;
  play(stage, dur, t => {
    const tc = ctx.targets.length ? ctx.targets.reduce((a, u) => ({ x: a.x + u.root.x / ctx.targets.length, y: a.y + u.root.y / ctx.targets.length }), { x: 0, y: 0 }) : { x: p.x + face * 300, y: p.feet };
    const vx = tc.x - x0, vy = tc.y - y0;
    const u = t / arrive;
    const x = x0 + vx * u, y = y0 + vy * u - Math.abs(Math.sin(t * 22)) * h * 0.05;
    const dir = vx >= 0 ? 1 : -1;
    const a = Math.min(clamp01(t / 0.08), clamp01((dur - t) / 0.18));
    if (s) { s.position.set(x, y); s.scale.x = Math.abs(s.scale.x) * dir; s.alpha = a * 0.95; }
    glow.position.set(x, y - h * height * 0.45); glow.alpha = a * glowAlpha; glow.scale.y = glow.scale.x * 0.55;
    if (!arrived && t >= arrive) { arrived = true; onArrive?.(tc.x, tc.y); }
    if ((emit++ & 3) === 0 && a > 0.3) stage.dust.burst(x - dir * h * 0.4, y - 4, { count: 2, frame: 'dust', color: dust, alpha: 0.6, speed: [40, 140], life: [0.35, 0.6], angle: dir > 0 ? Math.PI : 0, spread: 1.2, flat: 0.4, gravity: -40, drag: 3, size: 0.8, size2: 2, priority: 0 });
  }, [s, glow]);
}

function nmvBull(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  charge(stage, ev, p, ctx, 'nguu_ma_vuong_bull', 1.25, 0xff8a3a, 0.4, 0xa99cb8);
}

/** Bạch Long Mã phi qua, chồng kinh trên lưng văng một hộp kinh rơi trúng đầu mục tiêu. */
function blmHorse(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height;
  charge(stage, ev, p, ctx, 'bach_long_ma_horse', 1.15, 0x5fa8ff, 0.12, 0xdfe8f2, (x, y) => {
    const box = art('bach_long_ma_scroll', stage.over, h * 0.3);
    if (!box) return;
    const fx = x, fy = y - h * 1.1;
    play(stage, 0.6, t => {
      const u = t / 0.6;
      box.position.set(fx + Math.sin(u * 3) * 10, fy - Math.sin(u * Math.PI) * h * 0.5 + u * h * 0.3);
      box.rotation = t * 9;
      box.alpha = clamp01((0.6 - t) / 0.15);
    }, [box]);
  }, 0xb4c4da);
}

// Bạch Cốt Tinh

/** Một lớp mặt nạ hóa thân (cô gái, bà lão, ông lão) hiện cạnh người, rung, nứt, vỡ thành mảnh xương. params: i. */
function bctMask(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, i = num(ev, 'i', 0) % 3, face = c.facing;
  const s = art(`bach_cot_tinh_mask${i}`, stage.over, h * 0.56);
  const off = [[-0.6, -0.15], [0.6, -0.3], [0, -0.65]][i]!;
  const x = p.x + off[0]! * h * face, y = p.y + off[1]! * h;
  const dur = 0.34;
  play(stage, dur, t => {
    if (!s) return;
    const base = h * 0.56 / s.texture.height;
    const crack = t > 0.2 ? Math.sin(t * 90) * 4 : 0;
    s.position.set(x + crack, y);
    s.scale.set(base * pop(t / 0.1));
    s.alpha = t > dur - 0.04 ? 0 : 1;
  }, [s]);
  stage.addUpdater(((acc = 0) => (dt: number) => {
    acc += dt;
    if (acc < dur - 0.04) return true;
    stage.sparks.burst(x, y, { count: 8, frame: 'shard', color: 0xffffff, color2: 0xc9b8ff, speed: [150, 420], life: [0.25, 0.45], gravity: 700, spin: [5, 10], size: 0.5, size2: 0.3, randomRotation: true, priority: 1 });
    stage.dust.burst(x, y, { count: 3, frame: 'dust', color: 0x4b3a6e, alpha: 0.6, speed: [30, 90], life: [0.4, 0.6], gravity: -60, drag: 2, size: 0.7, size2: 1.6, priority: 0 });
    return false;
  })());
}

/** Bàn tay xương trồi lên dưới chân mục tiêu, chộp, rồi lún xuống. params: dur. */
function bctClaw(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, dur = num(ev, 'dur', 0.8);
  const s = art('bach_cot_tinh_claw', stage.over, h * 0.9, true);
  const glow = halo(stage, 0x9a6bff, h * 1.1);
  play(stage, dur, t => {
    const up = Math.min(pop(t / 0.14), clamp01((dur - t) / 0.2));
    if (s) {
      const base = h * 0.9 / s.texture.height;
      s.position.set(p.x + Math.sin(t * 30) * (t < 0.3 ? 3 : 0), p.feet + 6);
      s.scale.set(base, base * up);
      s.rotation = Math.sin(t * 8) * 0.06;
    }
    glow.position.set(p.x, p.feet - h * 0.1); glow.alpha = up * 0.45; glow.scale.y = glow.scale.x * 0.4;
  }, [s, glow]);
}

// Thái Thượng Lão Quân

/** Lò Bát Quái rơi từ trời chụp lên mục tiêu đúng mốc chạm, lò rung, lửa phụt qua cửa lò, rồi tan. params: fall, dur. */
function ttlqFurnace(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, fall = num(ev, 'fall', impactAt(ev) || 0.3), dur = num(ev, 'dur', 1.6);
  const s = art('thai_thuong_lao_quan_furnace', stage.over, h * 1.05, true);
  const glow = halo(stage, 0xff9a2a, h * 1.4);
  const unit = p.unit;
  let landed = false, emit = 0;
  play(stage, dur, t => {
    const x = unit ? unit.root.x + unit.body.x : p.x, feet = unit ? unit.root.y : p.feet;
    const a = clamp01((dur - t) / 0.3);
    let y = feet, sq = 1, rot = 0;
    if (t < fall) y = feet - h * 3 * (1 - easeIn(t / fall));
    else {
      if (!landed) {
        landed = true;
        stage.sparks.burst(x, feet - 10, { count: 10, frame: 'spark', color: 0xffffff, color2: 0xffc04a, speed: [250, 650], life: [0.15, 0.3], angle: -Math.PI / 2, spread: 2.6, gravity: 1200, stretch: 0.7, size: 0.5, size2: 0.25, priority: 2 });
      }
      const k = t - fall;
      sq = k < 0.16 ? 1 - 0.18 * Math.sin((k / 0.16) * Math.PI) : 1;
      rot = Math.sin(k * 26) * 0.05 * clamp01(1 - k / 1.2);
      if ((emit++ % 7) === 0 && a > 0.4) stage.sparks.burst(x, feet - h * 0.2, { count: 2, frame: 'fire', color: 0xffd040, color2: 0xff3010, speed: [60, 180], life: [0.25, 0.45], angle: -Math.PI / 2, spread: 1.6, gravity: -300, size: 0.55, size2: 0.2, alpha: 0.85, priority: 0 });
    }
    if (s) {
      const base = h * 1.05 / s.texture.height;
      s.position.set(x, y + 8);
      s.scale.set(base * (2 - sq), base * sq);
      s.rotation = rot;
      s.alpha = a;
    }
    glow.position.set(x, y - h * 0.25); glow.alpha = landed ? a * 0.5 : 0.15; glow.scale.y = glow.scale.x * 0.6;
  }, [s, glow]);
}

/** Kim đan bay vồng tới từng đồng đội được hồi (không có ai thì nảy tại chỗ), lấp lánh xanh khi tới. params: dur. */
function ttlqPills(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, dur = num(ev, 'dur', 0.5);
  const goals = ctx.allies.length ? ctx.allies.slice(0, 5) : [ctx.caster];
  for (const g of goals) {
    const s = art('thai_thuong_lao_quan_pill', stage.over, h * 0.14);
    const sx = p.x, sy = p.y - h * 0.6;
    let done = false;
    play(stage, dur, t => {
      const u = t / dur, e = g.center();
      if (s) {
        s.position.set(sx + (e.x - sx) * u, sy + (e.y - sy) * u - Math.sin(u * Math.PI) * h * 0.7);
        s.rotation = t * 10;
        s.alpha = u > 0.9 ? (1 - u) * 10 : 1;
      }
      if (!done && t >= dur) {
        done = true;
        stage.sparks.burst(e.x, e.y, { count: 3, frame: 'star', color: 0xffffff, color2: 0x7dff9a, speed: [40, 140], life: [0.3, 0.5], angle: -Math.PI / 2, spread: 1.6, gravity: -140, size: 0.4, size2: 0.1, priority: 0 });
      }
    }, [s]);
  }
}

// Hồng Hài Nhi

/** Tam Muội Chân Hỏa: luồng lửa phun liên tục từ miệng tới cụm mục tiêu, nở to dần theo đường bay. params: dur. */
function hhnBreath(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, dur = num(ev, 'dur', 0.6);
  const ox = p.x - c.center().x, oy = p.y - c.center().y;
  const glow = halo(stage, 0xff6a1a, c.height * 0.9);
  let acc = 0;
  play(stage, dur, t => {
    const m = c.center();
    const x = m.x + ox, y = m.y + oy;
    let tx = x + c.facing * 300, ty = y + 40;
    if (ctx.targets.length) {
      tx = 0; ty = 0;
      for (const u of ctx.targets) { const q = u.center(); tx += q.x / ctx.targets.length; ty += q.y / ctx.targets.length; }
    }
    const dist = Math.hypot(tx - x, ty - y), ang = Math.atan2(ty - y, tx - x);
    const sp = Math.max(500, dist / 0.38);
    const a = clamp01((dur - t) / 0.15);
    glow.position.set(x, y); glow.alpha = a * 0.6;
    acc += 1;
    if (a > 0.2 && (acc & 1) === 0) {
      stage.sparks.burst(x, y, { count: 2, frame: 'fire', color: 0xffe080, color2: 0xff4a10, speed: [sp * 0.85, sp], life: [0.32, 0.4], angle: ang, spread: 0.18, gravity: -120, drag: 0.4, size: 0.8, size2: 2.6, alpha: 0.9, priority: 1 });
    }
  }, [glow]);
}

// Khương Tử Nha

/** Phong Thần Bảng: cuộn giấy mở ra trên đầu, bay tới trên đầu mục tiêu chính, đóng dấu đỏ đúng mốc chạm. params: dur, fly. */
function ktnList(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, dur = num(ev, 'dur', 1.2), fly = num(ev, 'fly', 0.3), hit = impactAt(ev);
  const g = new Graphics();
  stage.over.addChild(g);
  const W = h * 0.85, H = h * 0.5;
  const sx = p.x, sy = p.y;
  play(stage, dur, t => {
    g.clear();
    const a = clamp01((dur - t) / 0.25);
    if (a <= 0) return;
    let x = sx, y = sy;
    const tgt = ctx.targets[0];
    if (t > hit - fly) {
      const e = tgt ? tgt.head() : { x: sx + 240 * c.facing, y: sy };
      const u = easeOut(clamp01((t - (hit - fly)) / fly));
      x = sx + (e.x - sx) * u; y = sy + (e.y - 50 - sy) * u;
    }
    const open = easeOut(clamp01(t / 0.22));
    const w = W * open, x0 = x - w / 2, y0 = y - H / 2;
    g.rect(x0, y0, w, H).fill({ color: 0xf6e7bf, alpha: a }).stroke({ width: 4, color: 0x1a120a, alpha: a });
    for (let i = 0; i < 4; i++) {
      const ly = y0 + H * (0.22 + i * 0.18), lw = w * (i === 3 ? 0.45 : 0.72);
      if (lw > 6) g.moveTo(x - w * 0.36, ly).lineTo(x - w * 0.36 + lw, ly).stroke({ width: 4, color: 0x3a2a1a, alpha: a * 0.85, cap: 'round' });
    }
    for (const rx of [x0, x0 + w]) g.roundRect(rx - 7, y0 - 10, 14, H + 20, 6).fill({ color: 0x9a4a1a, alpha: a }).stroke({ width: 3, color: 0x1a120a, alpha: a });
    if (t >= hit) {
      const k = pop((t - hit) / 0.12);
      const r = H * 0.28 * k;
      g.circle(x + w * 0.22, y + H * 0.12, r).fill({ color: 0xe0202c, alpha: a * 0.9 }).stroke({ width: 3, color: 0x5a0008, alpha: a });
      g.moveTo(x + w * 0.22 - r * 0.5, y + H * 0.12 - r * 0.5).lineTo(x + w * 0.22 + r * 0.5, y + H * 0.12 + r * 0.5)
        .moveTo(x + w * 0.22 + r * 0.5, y + H * 0.12 - r * 0.5).lineTo(x + w * 0.22 - r * 0.5, y + H * 0.12 + r * 0.5)
        .stroke({ width: 5, color: 0xfff0e0, alpha: a, cap: 'round' });
    }
  }, [g]);
}

// Sa Tăng

/** Ba gói hành lý (hòm gỗ, tay nải, va li) văng lên từ chỗ nện, rơi nảy quanh người thành bức tường che. params: dur. */
function saTangLuggage(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, face = ctx.caster.facing, dur = num(ev, 'dur', 1.4);
  const looks = [
    (g: Graphics, s: number) => { g.roundRect(-0.5 * s, -0.8 * s, s, 0.8 * s, 6).fill(0xb06a32).stroke({ width: 4, color: 0x140c06 }); g.rect(-0.5 * s, -0.55 * s, s, 0.12 * s).fill(0xe0b040).stroke({ width: 3, color: 0x140c06 }); },
    (g: Graphics, s: number) => { g.circle(0, -0.42 * s, 0.42 * s).fill(0x3a7ad0).stroke({ width: 4, color: 0x0a1020 }); g.poly([-0.12 * s, -0.86 * s, 0.12 * s, -0.86 * s, 0, -0.98 * s]).fill(0x3a7ad0).stroke({ width: 3, color: 0x0a1020 }); g.circle(-0.12 * s, -0.5 * s, 0.07 * s).fill(0xffffff); },
    (g: Graphics, s: number) => { g.roundRect(-0.42 * s, -0.95 * s, 0.84 * s, 0.95 * s, 10).fill(0xf0c040).stroke({ width: 4, color: 0x1a1206 }); g.roundRect(-0.15 * s, -1.08 * s, 0.3 * s, 0.16 * s, 4).stroke({ width: 4, color: 0x1a1206 }); g.rect(-0.42 * s, -0.5 * s, 0.84 * s, 0.08 * s).fill(0x9a5a20); }
  ];
  const offs = [[0.75, 0.04], [-0.7, 0.02], [0.2, 0.14]];
  looks.forEach((draw, i) => {
    const g = new Graphics();
    draw(g, h * (i === 1 ? 0.34 : 0.3));
    stage.over.addChild(g);
    const o = offs[i]!, x1 = p.x + o[0]! * h * face, y1 = p.feet + o[1]! * h;
    const x0 = p.x + 0.55 * h * face, delay = i * 0.06, air = 0.32;
    play(stage, dur, t => {
      const u = clamp01((t - delay) / air);
      g.visible = t >= delay;
      const bounce = u >= 1 ? Math.abs(Math.sin(Math.min(1, (t - delay - air) / 0.25) * Math.PI)) * h * 0.08 * clamp01(1 - (t - delay - air) / 0.25) : 0;
      g.position.set(x0 + (x1 - x0) * u, p.feet + (y1 - p.feet) * u - Math.sin(u * Math.PI) * h * 0.9 - bounce);
      g.rotation = u < 1 ? (1 - u) * 6 * face : 0;
      g.alpha = clamp01((dur - t) / 0.3);
    }, [g]);
  });
}

// Thổ Địa

/** Ba biển chỉ đường bằng gỗ trồi lên quanh người, mũi tên quay lung tung, đúng mốc chạm cùng chĩa về mục tiêu. params: dur. */
function thoDiaSigns(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, face = ctx.caster.facing, dur = num(ev, 'dur', 1.4), hit = impactAt(ev);
  const offs = [-0.75, 0.75, 1.3];
  offs.forEach((o, i) => {
    const post = new Graphics(), board = new Graphics();
    const L = h * 0.5;
    post.roundRect(-5, -L, 10, L, 3).fill(0x8a5a2a).stroke({ width: 3, color: 0x1a1006 });
    board.poly([0, -h * 0.07, h * 0.24, -h * 0.07, h * 0.33, 0, h * 0.24, h * 0.07, 0, h * 0.07]).fill(0xd9a85a).stroke({ width: 3, color: 0x1a1006 });
    board.moveTo(h * 0.04, 0).lineTo(h * 0.2, 0).stroke({ width: 3, color: 0x5a3a1a, cap: 'round' });
    const box = new Container();
    box.addChild(post, board);
    board.position.set(0, -L * 0.85);
    stage.over.addChild(box);
    const x = p.x + o * h * face, y = p.feet + (i === 2 ? -h * 0.05 : h * 0.03), delay = i * 0.07;
    play(stage, dur, t => {
      const u = clamp01((t - delay) / 0.16);
      box.visible = t >= delay;
      box.position.set(x, y);
      box.scale.set(1, pop(u));
      box.alpha = clamp01((dur - t) / 0.3);
      if (t < hit) board.rotation = Math.sin(t * (9 + i * 3) + i * 2) * 2.6;
      else {
        const tgt = ctx.targets[0];
        const ang = tgt ? Math.atan2(tgt.center().y - (y - L * 0.85), tgt.center().x - x) : (face > 0 ? 0 : Math.PI);
        const k = clamp01((t - hit) / 0.08);
        board.rotation += (ang - board.rotation) * k;
      }
    }, [box]);
  });
}

// Chiêu Siêu Việt
// Tông Giấy Mực: nét mực, giấy ngà, son trầm, vàng đất; không quầng add lớn, không bloom. Art mới ở public/vfx/transcend_a/.

const INK = 0x0e1413, PAPER = 0xf2e5c6, SON = 0xa8402f, OCHRE = 0xc2a24e;

for (const name of ['khuong_tu_nha_carp']) texPack(`/vfx/transcend_a/${name}`, t => { if (t) TEX.set(name, t); else TEX.delete(name); });

/** Sprite một màu (Texture.WHITE) cho nét mực thẳng: dây câu, góc khung ngắm. */
function bar(layer: Container, color: number): Sprite {
  const s = new Sprite(Texture.WHITE);
  s.anchor.set(0, 0.5);
  s.tint = color;
  layer.addChild(s);
  return s;
}

/** Đặt một nét thẳng từ (x0, y0) tới (x1, y1), dày w. */
function line(s: Sprite, x0: number, y0: number, x1: number, y1: number, w: number) {
  s.position.set(x0, y0);
  s.rotation = Math.atan2(y1 - y0, x1 - x0);
  s.width = Math.hypot(x1 - x0, y1 - y0);
  s.height = w;
}

/**
 * Tôn Ngộ Không, Định Thân Pháp: lá bùa vàng dán lên trán mục tiêu, hai vòng nét bút vàng đất siết quanh thân (từ to co về sát
 * người) rồi đứng yên tới hết choáng, chấm sao nhỏ quay quanh đầu. dur.
 */
function tnkBind(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const u = p.unit, dur = num(ev, 'dur', ev.dur ?? 1.0);
  if (!u) return;
  const tag = new Sprite(vfx('talisman'));
  tag.anchor.set(0.5, 0.15);
  stage.top.addChild(tag);
  const rings = [new Sprite(vfx('ring')), new Sprite(vfx('ring'))];
  for (const r of rings) { r.anchor.set(0.5); r.tint = OCHRE; stage.over.addChild(r); }
  play(stage, dur, t => {
    const x = u.root.x + u.body.x, top = u.root.y + u.body.y - u.height;
    const a = Math.min(clamp01(t / 0.06), clamp01((dur - t) / 0.2));
    tag.position.set(x + u.facing * 6, top + 18 - (1 - clamp01(t / 0.1)) * 30);
    tag.rotation = Math.sin(t * 18) * 0.12 * clamp01(1 - t / 0.5) + 0.12 * u.facing;
    tag.scale.set(0.9);
    tag.alpha = a;
    rings.forEach((r, i) => {
      const k = clamp01((t - i * 0.06) / 0.22);
      const s = (2.2 - 1.3 * easeOut(k)) * (u.height / 150);
      r.position.set(x, top + u.height * (0.45 + i * 0.22));
      r.scale.set(s * 0.6, s * 0.18);
      r.alpha = a * clamp01(k * 3);
    });
  }, [tag, ...rings]);
}

/** Na Tra, Phong Hỏa Luân: vệt lửa cháy dọc đường lướt, từ chân người ra chiêu tới mục tiêu đầu, tắt dần từ đầu vệt. dur. */
function naTraTrail(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const dur = num(ev, 'dur', ev.dur ?? 0.6);
  const tgt = ctx.targets[0];
  const x0 = p.x, y0 = p.feet;
  const x1 = tgt ? tgt.root.x : x0 + ctx.caster.facing * 300, y1 = tgt ? tgt.root.y : y0;
  let emit = 0;
  play(stage, dur, t => {
    emit += 1;
    if (emit % 2) return;
    const u = Math.random() * (1 - t / dur);
    stage.sparks.burst(x0 + (x1 - x0) * (t / dur + u * 0.5), y0 + (y1 - y0) * (t / dur + u * 0.5) - 4, {
      count: 1, frame: 'fire', color: 0xd88a4a, color2: 0x7a2a22, speed: [20, 60], life: [0.25, 0.45], gravity: -200,
      size: 0.55, size2: 0.2, radius: 10, alpha: 0.75, priority: 0
    });
  }, []);
}

/**
 * Nhị Lang Thần, Thả Chó Đi Tuần: Hao Thiên Khuyển (art) chạy vòng qua từng mục tiêu theo hàng ngang, mỗi người một lần đớp
 * (trúng chém nhỏ, bụi), rồi chạy vụt ra mép sân. Mốc đớp đầu tiên trùng mốc chạm (t âm của sự kiện). leg: giây mỗi chặng.
 */
function nltPatrol(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, first = Math.max(0.12, impactAt(ev)), leg = num(ev, 'leg', 0.16);
  const s = art('nhi_lang_than_dog', stage.over, h * 0.55);
  const face = ctx.caster.facing;
  const start = { x: p.x + face * h * 0.3, y: p.feet };
  let bitten = -1;
  const total = () => first + leg * Math.max(1, ctx.targets.length) + 0.35;
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    // Chặng: 0 là từ chủ tới người đầu (first giây), i là từ người i-1 tới người i (leg giây), cuối là chạy ra.
    const ts = ctx.targets.filter(u => u.alive).slice().sort((a, b) => (a.root.x - b.root.x) * face);
    const pts = ts.map(u => ({ x: u.root.x - face * h * 0.18, y: u.root.y + 2 }));
    let from = start, to = pts[0] ?? { x: start.x + face * 300, y: start.y }, u = clamp01(t / first), idx = 0;
    if (t > first) {
      const k = (t - first) / leg;
      idx = Math.min(pts.length, Math.floor(k) + 1);
      from = pts[idx - 1] ?? from;
      to = pts[idx] ?? { x: from.x + face * 420, y: from.y - 30 };
      u = clamp01(k - (idx - 1));
    }
    const x = from.x + (to.x - from.x) * u, y = from.y + (to.y - from.y) * u - Math.abs(Math.sin(t * 24)) * h * 0.06;
    const dir = to.x >= from.x ? 1 : -1;
    const end = total();
    if (s) {
      s.position.set(x, y - h * 0.22);
      s.scale.x = Math.abs(s.scale.x) * dir;
      s.alpha = Math.min(clamp01(t / 0.06), clamp01((end - t) / 0.15));
    }
    const n = t >= first ? Math.min(ts.length, Math.floor((t - first) / leg) + 1) : 0;
    while (bitten + 1 < n) {
      bitten++;
      const v = ts[bitten];
      if (v) {
        hitOn(stage, ctx, v, 'cut', 0xdfe8ff, 0.7);
        puff(stage, v.root.x, v.root.y - 6, 0x6e5a50, 4, 0.8);
      }
    }
    if ((Math.floor(t * 40) & 1) === 0) stage.dust.burst(x - dir * h * 0.2, y - 3, { count: 1, frame: 'dust', color: 0x6e5a50, alpha: 0.5, speed: [30, 90], life: [0.3, 0.5], angle: dir > 0 ? Math.PI : 0, spread: 1, flat: 0.4, gravity: -30, drag: 3, size: 0.6, size2: 1.5, priority: 0 });
    return t < end;
  }, () => { s?.destroy(); });
}

/**
 * Bạch Cốt Tinh, Lọc Ảnh Mê Hồn: khung ngắm bốn góc nét mực co từ to về ôm lấy mục tiêu, "tách" ở mốc chạm (chớp giấy ngà
 * trong khung, bốn góc nảy), rồi vài cánh hoa tím nhạt bay quanh đầu như ảnh lọc đẹp. Mốc chạm là t âm của sự kiện.
 */
function bctFilter(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const u = p.unit;
  if (!u) return;
  const shot = Math.max(0.12, impactAt(ev)), dur = shot + 0.7;
  const corners: Sprite[] = [];
  for (let i = 0; i < 8; i++) corners.push(bar(stage.top, INK));
  const flash = new Sprite(Texture.WHITE);
  flash.anchor.set(0.5); flash.tint = PAPER; stage.top.addChild(flash);
  let popped = false;
  play(stage, dur, t => {
    const cx = u.root.x + u.body.x, cy = u.root.y + u.body.y - u.height * 0.52;
    const k = easeOut(clamp01(t / shot));
    const bump = t > shot ? Math.sin(clamp01((t - shot) / 0.15) * Math.PI) * 0.08 : 0;
    const hw = u.height * (0.42 + 0.7 * (1 - k)) * (1 + bump), hh = u.height * (0.6 + 0.7 * (1 - k)) * (1 + bump);
    const L = Math.min(hw, hh) * 0.36;
    const a = Math.min(clamp01(t / 0.08), clamp01((dur - t) / 0.2));
    for (let c = 0; c < 4; c++) {
      const sx = c & 1 ? 1 : -1, sy = c & 2 ? 1 : -1;
      const x = cx + sx * hw, y = cy + sy * hh;
      line(corners[c * 2]!, x, y, x - sx * L, y, 5);
      line(corners[c * 2 + 1]!, x, y, x, y - sy * L, 5);
      corners[c * 2]!.alpha = corners[c * 2 + 1]!.alpha = a * 0.9;
    }
    flash.position.set(cx, cy);
    flash.width = hw * 2; flash.height = hh * 2;
    flash.alpha = t > shot ? 0.28 * clamp01(1 - (t - shot) / 0.1) : 0;
    if (!popped && t >= shot) {
      popped = true;
      stage.sparks.burst(cx, cy - u.height * 0.25, { count: 7, frame: 'petal', color: 0xd9a3b8, color2: 0xaea8cf, speed: [60, 160], life: [0.6, 0.9], gravity: 60, drag: 1.5, size: 0.5, size2: 0.4, spin: [2, 6], randomRotation: true, alpha: 0.9, priority: 1 });
    }
  }, [...corners, flash]);
}

/**
 * Khương Tử Nha, Lưỡi Câu Thẳng: dây câu nét mực võng từ mũi cần tới kẻ cuối hàng, lưỡi câu thẳng đuột treo trước ngực nó.
 * Mốc chạm (t âm của sự kiện): cá chép (art) nhảy vồng khỏi vũng nước dưới chân mục tiêu rồi rơi lại, gợn nước; dây căng và
 * bám theo mục tiêu khi bị kéo lại gần, hết giờ thì đứt mờ. dur.
 */
function ktnLine(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const tgt = ctx.targets[0];
  const hit = Math.max(0.12, impactAt(ev)), dur = num(ev, 'dur', hit + 1.0);
  const segs: Sprite[] = [];
  for (let i = 0; i < 10; i++) segs.push(bar(stage.over, INK));
  const hook = bar(stage.over, 0x6e6a70);
  const fish = art('khuong_tu_nha_carp', stage.top, ctx.caster.height * 0.45);
  let last = tgt ? { x: tgt.root.x, y: tgt.root.y - tgt.height * 0.55 } : { x: ctx.caster.root.x + ctx.caster.facing * 300, y: ctx.caster.root.y - 80 };
  let splashed = false;
  play(stage, dur, t => {
    if (tgt?.alive) last = { x: tgt.root.x + tgt.body.x, y: tgt.root.y + tgt.body.y - tgt.height * 0.55 };
    const tip = ctx.caster.weaponTip();
    const reach = clamp01(t / hit);
    const ex = tip.x + (last.x - tip.x) * easeOut(reach), ey = tip.y + (last.y - tip.y) * easeOut(reach);
    const tight = t > hit + 0.25 ? 1 : 0;
    const sag = (1 - tight) * 60 * reach + tight * 8;
    const a = clamp01((dur - t) / 0.25);
    let px = tip.x, py = tip.y;
    for (let i = 0; i < segs.length; i++) {
      const q = (i + 1) / segs.length;
      const x = tip.x + (ex - tip.x) * q, y = tip.y + (ey - tip.y) * q + Math.sin(q * Math.PI) * sag - Math.sin(q * Math.PI) * 50 * (1 - reach);
      line(segs[i]!, px, py, x, y, 2);
      segs[i]!.alpha = a * 0.9;
      px = x; py = y;
    }
    line(hook, ex, ey, ex, ey + 22, 3);
    hook.alpha = a;
    if (!splashed && t >= hit && tgt) {
      splashed = true;
      stage.ring(tgt.root.x, tgt.root.y, 0x8fb0c0, 0.3, 1.5, 0.45);
      stage.dust.burst(tgt.root.x, tgt.root.y - 6, { count: 8, frame: 'tear', color: 0xa9c4d0, alpha: 0.8, speed: [120, 300], life: [0.35, 0.6], angle: -Math.PI / 2, spread: 1.4, gravity: 900, size: 0.45, size2: 0.3, priority: 1 });
    }
    if (fish) {
      const k = (t - hit) / 0.6;
      const fx = tgt ? tgt.root.x : last.x, fy = tgt ? tgt.root.y : last.y + 60;
      fish.visible = k > 0 && k < 1;
      fish.position.set(fx - ctx.caster.facing * k * 50, fy - 30 - Math.sin(k * Math.PI) * 150);
      fish.rotation = (k - 0.5) * 1.6 * -ctx.caster.facing;
      fish.scale.x = Math.abs(fish.scale.x) * -ctx.caster.facing;
      fish.alpha = clamp01((1 - k) * 5);
    }
  }, [...segs, hook, fish]);
}

// VFX v2: luồng, tia nối, vật rơi bằng vật liệu
// Ba helper dùng chung cho mọi tuyệt kỹ Thần Ma trong timelineV2, đăng ký dưới tên x_<heroId>_<tên> ở cuối file.
// Chưa có atlas v2 (stage.v2 null) thì bỏ qua: timelineV2 chỉ chạy khi v2 bật nên không cần dự phòng.

const str = (ev: FxEvent, key: string, d: string) => { const v = ev.params?.[key]; return typeof v === 'string' ? v : d; };

/** Điểm đích của một mục tiêu theo params.aim: center (mặc định), feet, head. */
function aimAt(u: UnitView, aim: string) {
  if (aim === 'feet') return { x: u.root.x, y: u.root.y - 4 };
  if (aim === 'head') return u.head();
  return u.center();
}

function ends(ctx: CastCtx, p: FxPoint, aim: string, max = 5) {
  const ts = ctx.targets.filter(u => u.alive).slice(0, max);
  return ts.length ? ts.map(u => ({ ...aimAt(u, aim), unit: u })) : [{ x: p.x + ctx.caster.facing * 320, y: p.y, unit: null as UnitView | null }];
}

/**
 * Luồng vật thể bay từ điểm đặt tới từng mục tiêu theo cung (gravity), đầu hướng theo vận tốc, tan khi tới.
 * params: frame, ramp, count (mỗi mục tiêu), rate (giây giữa hai phần tử), fly (giây bay), arc (px vồng lên), size, inten,
 * spread (px lệch điểm xuất phát), rotTan (độ cộng thêm vào hướng bay), spin, aim, layer (glow|ground), stretch.
 */
function v2Stream(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const frame = str(ev, 'frame', 'streak'), ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const n = num(ev, 'count', 4), rate = num(ev, 'rate', 0.05), fly = num(ev, 'fly', 0.3), arc = num(ev, 'arc', 60);
  const size = num(ev, 'size', 70), inten = num(ev, 'inten', 1.3), spread = num(ev, 'spread', 18), rotTan = num(ev, 'rotTan', 0) * DEG2;
  const spin = num(ev, 'spin', 0), stretch = num(ev, 'stretch', 1), layer = str(ev, 'layer', 'glow') as 'glow' | 'ground';
  const orient = str(ev, 'orient', 'vel');
  const list = ends(ctx, p, str(ev, 'aim', 'center'), num(ev, 'max', 5));
  list.forEach((e, j) => {
    for (let i = 0; i < n; i++) {
      const T = fly * (0.85 + Math.random() * 0.3);
      const sx = p.x + (Math.random() - 0.5) * spread, sy = p.y + (Math.random() - 0.5) * spread;
      const tx = e.x + (Math.random() - 0.5) * 24, ty = e.y + (Math.random() - 0.5) * 24;
      // Cung: gia tốc xuống g, vận tốc đầu vừa đủ tới đích sau T giây, đỉnh vồng khoảng arc px.
      const g = (8 * arc) / (T * T) * (0.7 + Math.random() * 0.6);
      const vx = (tx - sx) / T, vy = (ty - sy - 0.5 * g * T * T) / T;
      const el = v.spawn(sx, sy, {
        frame, ramp, size: size * (0.8 + Math.random() * 0.4), stretch, dur: T, delay: (ev.delay ?? 0) + j * 0.03 + i * rate,
        inten, inten2: inten * 0.85, vx, vy, ay: g, from: 0.5, to: 1, grow: 0.3, fadeIn: 0.12, fadeAt: 0.7, soft: 0.3,
        spin, nvx: -2.2, nvy: 0.3, streak: 0.8, layer
      });
      if (!el) continue;
      if (orient === 'none') {
        // Giữ thẳng đứng, chỉ soi gương khi bay sang trái (mảnh vẽ quay mặt sang phải).
        if (vx < 0) { el.rot = Math.PI; el.flipY = true; el.spin = -spin; }
      } else { el.rotVel = spin === 0; el.rotTan = rotTan; }
    }
  });
}

/**
 * Tia nối điểm đặt tới từng mục tiêu: mảnh streak kéo dài (võng thì nhiều đoạn chồng nhau), đầu sáng chạy từ người ra chiêu tới đích, thớ cuộn theo hướng
 * đánh. params: ramp, width, dur, seg (số đoạn khi võng), inten, aim, core (thêm lõi mảnh sáng hơn), sag (px võng), max.
 */
function v2Tether(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const W = num(ev, 'width', 46), dur = num(ev, 'dur', 0.5), N = num(ev, 'seg', 7), inten = num(ev, 'inten', 1.2), sag = num(ev, 'sag', 0);
  const core = ev.params?.core !== false;
  for (const e of ends(ctx, p, str(ev, 'aim', 'center'), num(ev, 'max', 5))) {
    const pt = (q: number) => ({ x: p.x + (e.x - p.x) * q, y: p.y + (e.y - p.y) * q - Math.sin(q * Math.PI) * sag });
    // Thẳng thì một đoạn duy nhất (mảnh streak vuốt nhọn hai đầu nên không lộ mép cắt); võng thì nhiều đoạn chồng gấp đôi.
    const n = sag ? Math.max(3, N) : 1, over = sag ? 2 : 1.12;
    for (let i = 0; i < n; i++) {
      const a = pt(i / n), b = pt((i + 1) / n);
      const L = Math.hypot(b.x - a.x, b.y - a.y) * over, rot = Math.atan2(b.y - a.y, b.x - a.x);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, delay = (ev.delay ?? 0) + i * 0.02;
      for (const [w, k] of core ? [[W, 1], [W * 0.4, 1.25]] as const : [[W, 1]] as const) {
        const el = v.spawn(mx, my, { frame: 'streak', ramp, size: 192, dur, delay, inten: inten * k, inten2: inten * k * 0.75, rot, fadeIn: 0.12, fadeAt: 0.45, soft: 0.35, nvx: -3.2, nvy: 0.15, ns: Math.max(1, L / 160), streak: 0.9 });
        if (el) { el.w0 = L * 0.9; el.w1 = L; el.h0 = w * 0.5; el.h1 = w; el.grow = 0.3; }
      }
    }
    // Đầu sáng chạy từ người ra chiêu tới đích cho thấy hướng đánh.
    const T = 0.12, dx = e.x - p.x, dy = e.y - p.y;
    const head = v.spawn(p.x, p.y, { frame: 'streak', ramp, size: W * 3, dur: T + 0.04, delay: ev.delay ?? 0, inten: inten * 1.3, inten2: inten, vx: dx / T, vy: dy / T, from: 0.6, to: 1, fadeIn: 0.05, fadeAt: 0.7, soft: 0.3, nvx: -4, streak: 1 });
    if (head) head.rotVel = true;
  }
}

/**
 * Vật rơi từ trời xuống từng mục tiêu (cột sáng, vệt rơi): phần tử kéo dài theo chiều rơi, chạm đất đúng mốc chạm.
 * params: frame, ramp, fall (giây), height (px trên đầu), size, inten, count, stretch.
 */
function v2Fall(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const frame = str(ev, 'frame', 'streak'), ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const fall = num(ev, 'fall', 0.2), H = num(ev, 'height', 520), size = num(ev, 'size', 160), inten = num(ev, 'inten', 1.3), n = num(ev, 'count', 1);
  for (const e of ends(ctx, p, 'feet', num(ev, 'max', 5))) {
    for (let i = 0; i < n; i++) {
      const ox = (i - (n - 1) / 2) * 34;
      const el = v.spawn(e.x - ox * 0.4, e.y - H, { frame, ramp, size, stretch: num(ev, 'stretch', 1), dur: fall + 0.06, delay: (ev.delay ?? 0) + i * 0.04, inten, inten2: inten, vx: ox / fall, vy: H / fall, from: 0.7, to: 1, grow: 0.3, fadeIn: 0.15, fadeAt: 0.85, soft: 0.3, nvx: -3, streak: 1 });
      if (el) { el.rotVel = true; el.rotTan = frame === 'streak' ? 0 : -Math.PI / 2; }
    }
  }
}

const DEG2 = Math.PI / 180;

/**
 * Một mảnh vật liệu tại điểm đặt (như fx mat) nhưng soi gương đúng khi người ra chiêu quay mặt sang trái: mat lật dọc nên
 * hoa sen, mắt, đầu lâu bị lộn ngược. params: frame, ramp, size, dur, from, to, flat, rot (độ), spin, inten, fadeIn, fadeAt,
 * layer (glow|ground), ink, rise (px/giây bay lên), follow (bám theo người ở điểm đặt), soft.
 */
function v2Glyph(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const face = ctx.caster.facing >= 0 ? 1 : -1;
  const layer = str(ev, 'layer', 'glow') as 'glow' | 'ground';
  const ramp = v.ramp(str(ev, 'ramp', '') || undefined, color);
  const size = num(ev, 'size', 180), dur = num(ev, 'dur', 0.8), delay = ev.delay ?? 0;
  const from = num(ev, 'from', 0.6), to = num(ev, 'to', 1), flat = num(ev, 'flat', 1);
  const r = num(ev, 'rot', 0) * DEG2, spin = num(ev, 'spin', 0);
  const y = layer === 'ground' ? p.feet : p.y;
  const el = v.spawn(p.x, y, {
    frame: str(ev, 'frame', 'dot'), ramp, size, dur, delay, from, to, flat, grow: num(ev, 'grow', 0.35),
    rot: face > 0 ? r : Math.PI - r, flipY: face < 0, spin: spin * face, inten: num(ev, 'inten', 1.2), inten2: num(ev, 'inten2', num(ev, 'inten', 1.2) * 0.8),
    fadeIn: num(ev, 'fadeIn', 0.12), fadeAt: num(ev, 'fadeAt', 0.5), soft: num(ev, 'soft', 0.28), layer,
    vy: -num(ev, 'rise', 0), nvx: num(ev, 'nvx', 0.3), nvy: num(ev, 'nvy', -0.5), streak: num(ev, 'streak', 0.3),
    unit: ev.params?.follow ? p.unit : null
  });
  if (el && ev.params?.follow && p.unit) { el.ox = p.x - p.unit.root.x; el.oy = y - p.unit.root.y; }
  if (ev.params?.ink) v.spawn(p.x, p.feet, { frame: 'puff', ramp: 'ink', size: size * 1.1, flat: 0.42, dur, delay, alpha: 0.3, layer: 'ink', from, to });
}

// Đát Kỷ, Lục Nhĩ Mi Hầu, Thiết Phiến Công Chúa
// Art ở art/vfx/p32_thanma (prompt, build.py), xuất public/vfx/p32_thanma:
//   mono.webp + mono.json: atlas đơn sắc riêng cùng mã hóa với atlas v2 (R cường độ, G hình): đuôi hồ ly, đầu hồ ly, lửa hồ
//   ly, gương đồng, quạt ba tiêu, luồng gió, lốc. Không thêm mảnh vào atlas v2 dùng chung (hợp đồng), nên ó bộ
//   VfxBatch riêng (ba lưới: mực dưới đất, add dưới con rối, add trên con rối) dùng chung nhiễu và dải màu của v2. Ba lưới
//   chỉ hiện khi có hiệu ứng đang chạy (thêm tối đa 3 draw call lúc đó).
//   pillar.webp, copier.webp, paper.webp: vật thể viền đen blend thường (cột đồng Bào Lạc, máy photocopy, tờ giấy).

registerRamp('tm32_ho', [[0, 0x000000], [0.2, 0x2a0c1e], [0.46, 0x8c3a60], [0.7, 0xd486a6], [0.88, 0xf2c6d4], [1, 0xfff2f4]]);
registerRamp('tm32_tro', [[0, 0x000000], [0.22, 0x1e1a14], [0.48, 0x6a6252], [0.74, 0xb4aa90], [0.9, 0xe2dccb], [1, 0xfaf7ee]]);
registerRamp('tm32_gio', [[0, 0x000000], [0.22, 0x0c2018], [0.48, 0x3e7458], [0.72, 0x8cbc9c], [0.9, 0xd2e8d6], [1, 0xf6fbf4]]);

let mono: V2Atlas | null = null;

// Gói nạp theo trận (vfx/packs.ts). Trả mono thì P32 của sân cũ (WeakMap theo FxStage) không còn dùng: sân mới dựng lại.
atlasPack('/vfx/p32_thanma/mono', a => { mono = a; });
for (const name of ['pillar', 'copier', 'paper']) texPack(`/vfx/p32_thanma/${name}`, t => { if (t) TEX.set('p32_' + name, t); else TEX.delete('p32_' + name); });

interface P32Layers { ink: V2Batch; ground: V2Batch; glow: V2Batch; tex: V2Tex; drawers: Array<(dt: number, L: P32Layers) => boolean>; on: boolean; own: VfxBatch[] }
const P32 = new WeakMap<FxStage, P32Layers>();
const M32 = mat(0);

function p32Layers(stage: FxStage): P32Layers | null {
  const base = v2Tex();
  if (!mono || !base || !stage.v2) return null;
  let L = P32.get(stage);
  if (!L) {
    const tex: V2Tex = { main: mono.main, noise: base.noise, ramp: base.ramp, frames: mono.frames as V2Tex['frames'], meta: {} };
    // Lưới chung của sân (giảm draw call); hết ô atlas thì ba lưới riêng như cũ.
    const views = stage.v2Views(tex);
    if (views) L = { tex, ...views, drawers: [], on: false, own: [] };
    else {
      const ink = new VfxBatch(tex, 'normal', 768), ground = new VfxBatch(tex, 'add', 1024), glow = new VfxBatch(tex, 'add', 1536);
      L = { tex, ink, ground, glow, drawers: [], on: false, own: [ink, ground, glow] };
    }
    P32.set(stage, L);
  }
  const [oi, og, ol] = L.own;
  if (oi && oi.mesh.parent !== stage.ground) stage.ground.addChild(oi.mesh);
  if (og && og.mesh.parent !== stage.ground) stage.ground.addChild(og.mesh);
  if (ol && ol.mesh.parent !== stage.glow) stage.glow.addChild(ol.mesh);
  return L;
}

/** Thêm một hàm vẽ chạy mỗi khung (trả false là xong). Không có art hoặc v2 tắt thì trả false, hiệu ứng bỏ phần vật liệu. */
function draw32(stage: FxStage, fn: (dt: number, L: P32Layers) => boolean): boolean {
  const L = p32Layers(stage);
  if (!L) return false;
  L.drawers.push(fn);
  if (!L.on) {
    L.on = true;
    const flush = () => { for (const b of [L.ink, L.ground, L.glow]) { b.begin(); b.end(); } };
    stage.addUpdater(dt => {
      L.ink.begin(); L.ground.begin(); L.glow.begin();
      for (let i = L.drawers.length - 1; i >= 0; i--) if (!L.drawers[i]!(dt, L)) L.drawers.splice(i, 1);
      L.ink.end(); L.ground.end(); L.glow.end();
      if (L.drawers.length) return true;
      L.on = false;
      return false;
    }, () => { if (L.drawers.length) { L.drawers.length = 0; L.on = false; flush(); } });
  }
  return true;
}

/** Erosion theo vòng đời: hiện bằng erosion lùi trong fadeIn (phần đời), tan dần từ fadeAt. */
function ero(u: number, fadeIn: number, fadeAt: number) {
  if (u < fadeIn) return 1 - expoOut(u / fadeIn);
  if (u > fadeAt) return Math.min(1, Math.pow((u - fadeAt) / (1 - fadeAt), 1.15));
  return 0;
}

function m32(ramp: string, e: number, inten: number, alpha: number, t: number, streak = 0.4): typeof M32 {
  M32.ramp = rampV(ramp); M32.ero = e; M32.soft = 0.3; M32.inten = inten; M32.alpha = alpha;
  M32.nx = t * -0.6; M32.ny = t * 0.25; M32.ns = 1; M32.nsy = 1; M32.streak = streak;
  return M32;
}

/** Một mảnh của atlas ại (x, y), cao h px, soi gương khi mir âm. */
function quad32(b: V2Batch, L: P32Layers, frame: string, x: number, y: number, h: number, rot: number, m: typeof M32, mir = 1, ax = 0.5, ay = 0.5, flat = 1) {
  const r = L.tex.frames[frame];
  if (!r) return;
  b.quad(r, x, y, (h * r.w / r.h) * mir, h * flat, rot, m, ax, ay);
}

/**
 * Đuôi hồ ly uốn theo một đường (mảng điểm), dán cả mảnh tm32_tail: gốc ở đầu mảng, chóp ở cuối. W bề dày (px).
 * Gọi hai lần (mực dưới, add) khi cần đọc được trên nền sáng.
 */
function tailStrip(b: V2Batch, L: P32Layers, xs: Float32Array, ys: Float32Array, n: number, W: number, m: typeof M32, t: number, rootFade = 0) {
  const r = L.tex.frames.tm32_tail;
  if (!r || n < 2) return;
  const a0 = m.alpha;
  b.stripBegin(r);
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
    let dx = xs[i1]! - xs[i0]!, dy = ys[i1]! - ys[i0]!;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const f = i / (n - 1);
    // Gốc đuôi thon (art đã thon sẵn ở hai đầu), nên bề dày giữ đều.
    const hw = W * 0.5;
    // Gốc nhiều đuôi chồng nhau ở cùng một chỗ: mờ dần về gốc để lớp add không cháy trắng.
    m.alpha = rootFade > 0 ? a0 * Math.min(1, f / rootFade) : a0;
    b.stripPointUV(xs[i]! + dy * hw, ys[i]! - dx * hw, xs[i]! - dy * hw, ys[i]! + dx * hw, f, f * 2.2 - t * 0.9, m);
  }
  m.alpha = a0;
  b.stripEnd();
}

const TAIL_N = 16;

/** Gốc chín đuôi: sau hông người ra chiêu. */
function tailRoot(c: UnitView) {
  const h = c.height;
  return { x: c.root.x + c.body.x - c.facing * h * 0.12, y: c.root.y + c.body.y - h * 0.4 };
}

/**
 * Đát Kỷ, Cửu Vĩ Mê Hồn (pha xòe): chín đuôi hồ ly (art đơn sắc tô dải hồ ly) mọc ra sau lưng thành hình quạt, đung đưa
 * lệch nhịp, vẽ dưới con rối; tan dần ở cuối. params: dur, len (phần chiều cao người), ramp, inten.
 */
function dkyTailsFan(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, dur = num(ev, 'dur', 1.5), lenK = num(ev, 'len', 1.0), ramp = str(ev, 'ramp', 'tm32_ho'), inten = num(ev, 'inten', 1.0);
  const xs = new Float32Array(TAIL_N), ys = new Float32Array(TAIL_N);
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur || !c.alive) return false;
    const face = c.facing, h = c.height, base = tailRoot(c);
    for (let k = 0; k < 9; k++) {
      const grow = expoOut(clamp01((t - k * 0.025) / 0.3));
      if (grow <= 0.01) continue;
      const L0 = h * lenK * (0.86 + 0.14 * Math.sin(k * 1.7)) * (0.35 + 0.65 * grow);
      // Quạt từ chếch lên phía trước (-55 độ) qua đỉnh đầu ra hẳn sau lưng (-210 độ).
      const th0 = (-55 - (155 * k) / 8) * DEG2;
      const sway = 0.32 * Math.sin(t * 3.4 + k * 0.8);
      let x = base.x, y = base.y, th = th0;
      for (let i = 0; i < TAIL_N; i++) {
        xs[i] = x; ys[i] = y;
        const s = i / (TAIL_N - 1);
        th = th0 + sway * s * s + 0.35 * s * Math.sign(-90 * DEG2 - th0);
        x += Math.cos(th) * face * (L0 / (TAIL_N - 1));
        y += Math.sin(th) * (L0 / (TAIL_N - 1));
      }
      const u = t / dur, e = ero(u, 0.12, 0.72 + k * 0.012);
      tailStrip(L.ink, L, xs, ys, TAIL_N, L0 * 0.42, m32('ink', e, 1, 0.25, t), t);
      tailStrip(L.ground, L, xs, ys, TAIL_N, L0 * 0.36, m32(ramp, e, inten, 1, t + k, 0.6), t + k * 0.3, 0.5);
    }
    return true;
  });
}

/** Bezier bậc hai. */
const bez = (a: number, b: number, c: number, u: number) => (1 - u) * (1 - u) * a + 2 * (1 - u) * u * b + u * u * c;

/**
 * Đát Kỷ, Cửu Vĩ Mê Hồn (pha quấn): mỗi mục tiêu một chiếc đuôi vươn từ sau lưng Đát Kỷ, vồng qua sân, tới nơi đúng mốc
 * chạm rồi phần chóp cuộn một vòng quanh người mục tiêu, giữ tới hold rồi tan. params: hold, ramp, inten, max.
 */
function dkyTailsLash(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, arrive = Math.max(0.1, impactAt(ev)), hold = num(ev, 'hold', 1.0), ramp = str(ev, 'ramp', 'tm32_ho');
  const inten = num(ev, 'inten', 1.05), max = num(ev, 'max', 3), dur = arrive + hold;
  const N = 26, xs = new Float32Array(N), ys = new Float32Array(N);
  const last = new Map<UnitView, { x: number; y: number; h: number }>();
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    // Đuôi quấn mọc từ đỉnh quạt đuôi sau lưng (không từ hông) để lớp add không phủ lên người Đát Kỷ.
    const r0 = tailRoot(c), h = c.height, base = { x: r0.x - c.facing * h * 0.3, y: r0.y - h * 0.6 };
    const ts = ctx.targets.length ? ctx.targets.slice(0, max) : [];
    ts.forEach((u, j) => {
      if (u.alive || !last.has(u)) last.set(u, { x: u.root.x + u.body.x, y: u.root.y + u.body.y - u.height * 0.5, h: u.height });
      const q = last.get(u)!;
      const ru = clamp01(t / arrive), reach = 1 - (1 - ru) * (1 - ru) * (1 - ru);
      const side = q.x >= base.x ? 1 : -1;
      const ex = q.x - side * q.h * 0.3, ey = q.y + q.h * 0.05;
      const cx = (base.x + ex) / 2 - side * h * 0.2, cy = Math.min(base.y, ey) - h * (0.9 + j * 0.25);
      const rx = q.h * 0.34, ry = q.h * 0.13, a0 = Math.PI, spin = t * 3;
      for (let i = 0; i < N; i++) {
        const s = (i / (N - 1)) * reach;
        if (s < 0.7) {
          const v = s / 0.7;
          xs[i] = bez(base.x, cx, ex, v); ys[i] = bez(base.y, cy, ey, v);
        } else {
          // Cuộn quanh thân: vòng elip nghiêng, từ phía người ra chiêu vòng ra trước rồi ra sau.
          const v = (s - 0.7) / 0.3, a = a0 + side * (v * Math.PI * 1.7 + spin * v);
          xs[i] = q.x + Math.cos(a) * rx;
          ys[i] = q.y + q.h * 0.05 + Math.sin(a) * ry - v * q.h * 0.18;
        }
      }
      const e = ero(t / dur, 0.06, 0.8);
      const W = h * 0.4;
      tailStrip(L.ink, L, xs, ys, N, W * 1.1, m32('ink', e, 1, 0.18, t), t, 0.35);
      tailStrip(L.glow, L, xs, ys, N, W, m32(ramp, e, inten, 1, t + j, 0.6), t + j, 0.35);
    });
    return true;
  });
}

/** Mảnh đơn của atlas ại điểm đặt (bám người hoặc bám mũi vũ khí). params: frame, ramp, size (phần chiều cao người), dur,
 *  inten, layer (glow|ground), aim (weapon|head|point), bob, spin, mirror (1 theo hướng người ra chiêu, -1 ngược), flat, dy. */
function glyph32(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, u = p.unit, dur = num(ev, 'dur', 0.6), frame = str(ev, 'frame', 'tm32_foxhead');
  const ramp = str(ev, 'ramp', 'tm32_ho'), inten = num(ev, 'inten', 1.1), aim = str(ev, 'aim', 'point'), layer = str(ev, 'layer', 'glow');
  const size = num(ev, 'size', 0.5), bob = num(ev, 'bob', 0), spin = num(ev, 'spin', 0), mir = num(ev, 'mirror', 1), flat = num(ev, 'flat', 1);
  const pop0 = num(ev, 'from', 0.6), dy = num(ev, 'dy2', 0);
  const ox = u ? p.x - (u.root.x + u.body.x) : 0, oy = u ? p.y - (u.root.y + u.body.y) : 0;
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const k = t / dur;
    let x = p.x, y = p.y, hh = (u ?? c).height;
    if (aim === 'weapon') { const w = c.weaponTip(); x = w.x; y = w.y; hh = c.height; }
    else if (aim === 'head' && u) { const hd = u.head(); x = hd.x; y = hd.y - u.height * 0.22; }
    else if (u) { x = u.root.x + u.body.x + ox; y = u.root.y + u.body.y + oy; }
    y += dy + Math.sin(t * 6) * bob;
    const g = pop0 + (1 - pop0) * expoOut(clamp01(k / 0.25));
    const b = layer === 'ground' ? L.ground : L.glow;
    const mi = mir * (c.facing >= 0 ? 1 : -1);
    quad32(b, L, frame, x, y, hh * size * g, spin * t * mi, m32(ramp, ero(k, 0.15, 0.6), inten, 1, t, 0.4), mi, 0.5, 0.5, flat);
    return true;
  });
}

/**
 * Đát Kỷ, Bào Lạc: cột đồng (art) trồi lên giữa cụm địch, nện đất ở mốc chạm, thân dưới hồng lên theo nhịp như đang nung
 * (bản add màu than mờ chồng lên, không chói), than hồng bốc, vòng hơi nóng lan dưới chân; hết dur thì lún xuống. params: dur,
 * size (phần chiều cao người).
 */
function dkyPillar(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const h = ctx.caster.height, rise = Math.max(0.12, impactAt(ev)), dur = num(ev, 'dur', 3.6), H = h * num(ev, 'size', 1.55);
  const tex = TEX.get('p32_pillar');
  const s = tex ? new Sprite(tex) : null, heat = tex ? new Sprite(tex) : null;
  if (s && heat) {
    for (const q of [s, heat]) { q.anchor.set(0.5, 1); q.scale.set(H / tex!.height); stage.ground.addChild(q); }
    heat.blendMode = 'add'; heat.tint = 0xc8502a;
  }
  const x = p.x, feet = p.feet + 4;
  let landed = false, beamed = false, emit = 0, ringAt = rise + 0.5;
  puff(stage, x, feet - 6, 0x6e5a50, 8, 1.2);
  play(stage, dur, t => {
    const up = t < rise ? easeIn(t / rise) : 1;
    const down = t > dur - 0.35 ? easeIn((t - (dur - 0.35)) / 0.35) : 0;
    const k = up * (1 - down);
    if (!beamed && t >= rise - 0.1) {
      beamed = true;
      // Tia nắng từ mặt gương chiếu xuống đỉnh cột (nối người ra chiêu với cột).
      beam32(stage, ctx.caster.weaponTip(), { x, y: feet - H * 0.75 }, 'tm_tammuoi', 34, 0.55);
    }
    if (!landed && t >= rise) {
      landed = true;
      stage.dust.burst(x, feet - 4, { count: 10, frame: 'dust', color: 0x6e5a50, alpha: 0.6, speed: [120, 320], life: [0.4, 0.7], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -40, drag: 3, size: 0.8, size2: 2, priority: 0 });
      stage.ring(x, feet, 0xd88a4a, 0.3, 2.4, 0.5);
    }
    if (s && heat) {
      const base = H / tex!.height;
      const shake = t >= rise && t < rise + 0.2 ? Math.sin(t * 90) * 3 : 0;
      for (const q of [s, heat]) { q.position.set(x + shake, feet); q.scale.set(base, base * k); }
      s.alpha = 1;
      heat.alpha = landed ? (0.16 + 0.1 * Math.sin(t * 7)) * (1 - down) : 0;
    }
    if (landed && t < dur - 0.3) {
      if ((emit++ % 6) === 0) stage.sparks.burst(x + (Math.random() - 0.5) * H * 0.3, feet - H * (0.1 + Math.random() * 0.35), { count: 1, frame: 'fire', color: 0xe0904a, color2: 0x8a2a1a, speed: [20, 70], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 0.8, gravity: -160, size: 0.45, size2: 0.15, alpha: 0.8, priority: 0 });
      if (t >= ringAt) { ringAt += 0.7; stage.ring(x, feet, 0xc87a4a, 0.4, 2.2, 0.6); }
    }
  }, [s, heat]);
}

/** Tia sáng vật liệu v2 nối hai điểm (mảnh streak kéo dài, lõi mảnh sáng hơn, đầu sáng chạy từ a tới b). */
function beam32(stage: FxStage, a: { x: number; y: number }, b: { x: number; y: number }, ramp: string, W: number, dur: number) {
  const v = stage.v2;
  if (!v) return;
  const r = v.ramp(ramp), L = Math.hypot(b.x - a.x, b.y - a.y), rot = Math.atan2(b.y - a.y, b.x - a.x);
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  for (const [w, k] of [[W, 1], [W * 0.4, 1.2]] as const) {
    const el = v.spawn(mx, my, { frame: 'streak', ramp: r, size: 192, dur, inten: k, inten2: k * 0.7, rot, fadeIn: 0.15, fadeAt: 0.45, soft: 0.35, nvx: -3, nvy: 0.15, ns: Math.max(1, L / 160), streak: 0.9 });
    if (el) { el.w0 = L * 0.9; el.w1 = L; el.h0 = w * 0.5; el.h1 = w; el.grow = 0.3; }
  }
  const T = 0.12;
  const head = v.spawn(a.x, a.y, { frame: 'streak', ramp: r, size: W * 3, dur: T + 0.04, inten: 1.2, inten2: 1, vx: (b.x - a.x) / T, vy: (b.y - a.y) / T, from: 0.6, to: 1, fadeIn: 0.05, fadeAt: 0.7, soft: 0.3, nvx: -4, streak: 1 });
  if (head) head.rotVel = true;
}

/**
 * Lục Nhĩ Mi Hầu, Hàng Nhái Chính Hãng: máy photocopy (art) bật ra cạnh người ra chiêu, vệt sáng quét qua mặt kính hai lượt,
 * rồi mỗi mục tiêu một tờ giấy nhả ra từ khay bay vồng tới, chạm đúng mốc chạm; máy hóa khói. params: dur.
 */
function lnhCopier(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, face = c.facing, hit = Math.max(0.15, impactAt(ev)), dur = num(ev, 'dur', hit + 0.55);
  // Máy to hơn (0,62 lên 0,85 chiều cao) và đứng lâu hơn sau mốc chạm để nhận ra trong đội đông.
  const CH = h * 0.85;
  const box = art('p32_copier', stage.over, CH, true);
  const scan = new Sprite(Texture.WHITE);
  scan.anchor.set(0.5); scan.tint = 0xf2f0dc; scan.blendMode = 'add'; stage.over.addChild(scan);
  const x = p.x - face * h * 0.7, feet = p.feet - 2;
  const papers: Array<Sprite | null> = [];
  const goals = ctx.targets.length ? ctx.targets.slice(0, 5) : [];
  const fly = Math.min(0.28, hit * 0.7), eject = hit - fly;
  let ejected = false;
  puff(stage, x, feet - h * 0.3, 0xf2ecff, 6);
  play(stage, dur, t => {
    const k = pop(t / 0.12), a = clamp01((dur - t) / 0.15);
    if (box) {
      const base = CH / box.texture.height;
      const thump = t > eject && t < eject + 0.12 ? 1 - 0.08 * Math.sin(((t - eject) / 0.12) * Math.PI) : 1;
      box.position.set(x, feet);
      box.scale.set(base * k * face, base * k * thump);
      box.alpha = a;
    }
    // Vệt sáng quét qua mặt kính (nửa trên của máy), hai lượt trước khi nhả giấy.
    const sw = (t % 0.22) / 0.22;
    scan.visible = t < eject && !!box;
    scan.position.set(x + face * CH * (-0.32 + 0.5 * sw), feet - CH * 0.69);
    scan.width = CH * 0.07; scan.height = CH * 0.22; scan.alpha = 0.55 * Math.sin(sw * Math.PI);
    if (!ejected && t >= eject) {
      ejected = true;
      for (let i = 0; i < goals.length; i++) papers.push(art('p32_paper', stage.top, h * 0.24));
    }
    papers.forEach((s, i) => {
      if (!s) return;
      const g = goals[i]!, e = g.alive ? g.head() : { x: g.root.x, y: g.root.y - g.height * 0.8 };
      const u = clamp01((t - eject - i * 0.02) / fly);
      const sx = x + face * CH * 0.52, sy = feet - CH * 0.48;
      s.position.set(sx + (e.x - sx) * u, sy + (e.y - sy) * u - Math.sin(u * Math.PI) * h * 0.5);
      s.rotation = u * 9 * face;
      s.alpha = u >= 1 ? clamp01(1 - (t - eject - fly) / 0.12) : 1;
    });
  }, [box, scan]);
  stage.addUpdater(((acc = 0, gone = false) => (dt: number) => {
    acc += dt;
    if (!gone && acc >= dur - 0.15) { gone = true; puff(stage, x, feet - h * 0.3, 0xf2ecff, 8); }
    if (acc < dur + 0.2) return true;
    return false;
  })(), () => { for (const s of papers) s?.destroy(); });
}

/**
 * Lục Nhĩ Mi Hầu: khung photocopy ôm mục tiêu (bốn góc nét mực co vào) và vạch sáng quét từ đầu xuống chân trước mốc chạm,
 * như đang bị chép. Mốc chạm là t âm của sự kiện. params: ramp.
 */
function lnhScan(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const u = p.unit;
  if (!u) return;
  const shot = Math.max(0.12, impactAt(ev)), dur = shot + 0.15;
  const corners: Sprite[] = [];
  for (let i = 0; i < 8; i++) corners.push(bar(stage.top, INK));
  const lamp = new Sprite(Texture.WHITE);
  lamp.anchor.set(0.5); lamp.tint = 0xd8e8d0; lamp.blendMode = 'add'; stage.top.addChild(lamp);
  play(stage, dur, t => {
    const cx = u.root.x + u.body.x, cy = u.root.y + u.body.y - u.height * 0.5;
    const k = easeOut(clamp01(t / 0.18));
    const hw = u.height * (0.36 + 0.4 * (1 - k)), hh = u.height * (0.58 + 0.4 * (1 - k));
    const L = Math.min(hw, hh) * 0.3, a = Math.min(clamp01(t / 0.06), clamp01((dur - t) / 0.1));
    for (let q = 0; q < 4; q++) {
      const sx = q & 1 ? 1 : -1, sy = q & 2 ? 1 : -1, x = cx + sx * hw, y = cy + sy * hh;
      line(corners[q * 2]!, x, y, x - sx * L, y, 4);
      line(corners[q * 2 + 1]!, x, y, x, y - sy * L, 4);
      corners[q * 2]!.alpha = corners[q * 2 + 1]!.alpha = a * 0.85;
    }
    const sw = clamp01((t - 0.06) / Math.max(0.08, shot - 0.06));
    lamp.position.set(cx, cy - hh + sw * hh * 2);
    lamp.width = hw * 2; lamp.height = 5; lamp.alpha = t < shot ? 0.7 * a : 0;
  }, [...corners, lamp]);
}

/** Lục Nhĩ Mi Hầu: dấu son "HÀNG NHÁI" đóng xuống trên đầu mục tiêu sau mốc chạm (chữ có trong font nhờ timeline dự phòng). */
function lnhStamp(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const u = p.unit;
  if (!u) return;
  const dur = num(ev, 'dur', 1.3);
  const box = new Container();
  const txt = new BitmapText({ text: str(ev, 'text', 'HÀNG NHÁI'), style: { fontFamily: 'nxt-banner', fontSize: 72 } });
  txt.anchor.set(0.5); txt.tint = SON; txt.scale.set(0.5);
  // Dấu to hơn (0,36 lên 0,5), nền giấy che phần rối sau lưng để chữ son đọc được giữa đám đông.
  // Nền và hai viền son là sprite trắng (không Graphics bo góc): Graphics nhiều đỉnh không gộp batch, mỗi dấu tốn
  // hai draw call, năm dấu trên năm mục tiêu thêm mười. Sprite cùng chữ bitmap gộp chung một lượt vẽ.
  const W = txt.width + 26, H = txt.height + 12;
  const rect = (x: number, y: number, w: number, h: number, color: number, alpha: number) => {
    const s = new Sprite(Texture.WHITE);
    s.position.set(x, y); s.width = w; s.height = h; s.tint = color; s.alpha = alpha;
    box.addChild(s);
  };
  rect(-W / 2, -H / 2, W, H, PAPER, 0.82);
  for (const [b, a, i] of [[6, 0.95, 0], [2, 0.85, 6]] as const) {
    const x0 = -W / 2 + i, y0 = -H / 2 + i * 0.8, w = W - i * 2, h = H - i * 1.6;
    rect(x0, y0, w, b, SON, a); rect(x0, y0 + h - b, w, b, SON, a);
    rect(x0, y0 + b, b, h - b * 2, SON, a); rect(x0 + w - b, y0 + b, b, h - b * 2, SON, a);
  }
  box.addChild(txt);
  stage.top.addChild(box);
  play(stage, dur, t => {
    const hd = u.head();
    const k = clamp01(t / 0.09);
    box.position.set(hd.x, hd.y - u.height * 0.28 + (t > 0.09 && t < 0.2 ? Math.sin(t * 80) * 2 : 0));
    box.scale.set(2.1 - 1.1 * easeIn(k));
    box.rotation = -0.18;
    box.alpha = Math.min(k * 1.5, clamp01((dur - t) / 0.2));
  }, [box]);
}

/** Thiết Phiến Công Chúa: quạt ba tiêu khổng lồ (art đơn sắc tô dải gió) hiện sau lưng, vung từ sau ra trước đúng mốc chạm
 *  rồi tan. params: size, ramp, dur. */
function tpcFan(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, hit = Math.max(0.15, impactAt(ev)), dur = num(ev, 'dur', hit + 0.45), size = num(ev, 'size', 1.5), ramp = str(ev, 'ramp', 'tm32_gio');
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const face = c.facing >= 0 ? 1 : -1, h = c.height;
    const x = c.root.x + c.body.x + face * h * 0.05, y = c.root.y + c.body.y - h * 0.35;
    // Góc (độ, theo hướng mặt): ngả ra sau -75 lúc lấy đà, quét qua đỉnh, chúi ra trước 70 ở mốc chạm.
    const sw = t < hit ? -40 - 35 * easeOut(clamp01(t / (hit * 0.6))) + (t > hit * 0.6 ? 145 * easeIn((t - hit * 0.6) / (hit * 0.4)) : 0) : 70 + 8 * Math.sin((t - hit) * 10) * clamp01(1 - (t - hit) / 0.3);
    const u = t / dur, e = ero(u, 0.15, 0.62);
    quad32(L.ink, L, 'tm32_fan', x, y, h * size * 1.05, sw * DEG2 * face, m32('ink', e, 1, 0.2, t), face, 0.5, 0.95);
    quad32(L.glow, L, 'tm32_fan', x, y, h * size, sw * DEG2 * face, m32(ramp, e, 1.05, 1, t, 0.6), face, 0.5, 0.95);
    return true;
  });
}

/** Thiết Phiến Công Chúa: luồng gió (mảnh tm32_gust) thổi từ người ra chiêu qua hàng trước rồi ra khỏi sân. params: count,
 *  rate, speed, ramp, size. */
function tpcGale(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, n = num(ev, 'count', 8), rate = num(ev, 'rate', 0.035), speed = num(ev, 'speed', 1500), size = num(ev, 'size', 0.55), ramp = str(ev, 'ramp', 'tm32_gio');
  const face = c.facing >= 0 ? 1 : -1, h = c.height;
  const ts = ctx.targets.filter(u => u.alive);
  const ty = ts.length ? ts.reduce((a, u) => a + u.root.y - u.height * 0.4, 0) / ts.length : p.y;
  const tx = ts.length ? ts.reduce((a, u) => a + u.root.x, 0) / ts.length : p.x + face * 300;
  const ang = Math.atan2(ty - p.y, tx - p.x);
  const life = 0.5;
  const els = Array.from({ length: n }, (_, i) => ({ d: i * rate, off: ((i % 2 ? 1 : -1) * (0.15 + 0.85 * Math.random()) * 0.5) * h * 1.6, k: 0.75 + Math.random() * 0.5 }));
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    let alive = false;
    for (const el of els) {
      const lt = t - el.d;
      if (lt < 0) { alive = true; continue; }
      if (lt >= life) continue;
      alive = true;
      const u = lt / life, dist = h * 0.35 + speed * lt;
      const x = p.x + Math.cos(ang) * dist - Math.sin(ang) * el.off, y = p.y + Math.sin(ang) * dist + Math.cos(ang) * el.off * 0.45;
      quad32(L.glow, L, 'tm32_gust', x, y, h * size * el.k, face > 0 ? ang : ang - Math.PI, m32(ramp, ero(u, 0.2, 0.5), num(ev, 'inten', 0.8), 0.85, lt * 3, 0.8), face, 0.5, 0.5);
    }
    return alive;
  });
}

/** Thiết Phiến Công Chúa: lốc gió (mảnh tm32_whirl) cuộn quanh thân mục tiêu, bám theo khi bị thổi lùi, lá bay. params: dur. */
function tpcWhirl(stage: FxStage, ev: FxEvent, p: FxPoint) {
  const u = p.unit;
  if (!u) return;
  const dur = num(ev, 'dur', 0.9), ramp = str(ev, 'ramp', 'tm32_gio');
  stage.sparks.burst(p.x, p.y, { count: 5, frame: 'leaf', color: 0xb4d4a8, color2: 0x5a8a5a, speed: [120, 300], life: [0.5, 0.8], gravity: 80, drag: 1.5, spin: [3, 8], size: 0.5, size2: 0.4, randomRotation: true, alpha: 0.9, priority: 0 });
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const x = u.root.x + u.body.x, y = u.root.y + u.body.y - u.height * 0.45;
    const k = t / dur, e = ero(k, 0.12, 0.55);
    for (let i = 0; i < 2; i++) {
      quad32(L.glow, L, 'tm32_whirl', x, y - i * u.height * 0.28, u.height * (0.42 - i * 0.08) * (0.8 + 0.3 * expoOut(k / 0.3)), 0, m32(ramp, e, 1.0, 1, t * (2 + i), 0.7), i ? -1 : 1, 0.5, 0.5);
    }
    return true;
  });
}

/**
 * Lục Nhĩ Mi Hầu, Thật Giả Khó Phân: bản sao (sim sinh, đứng cách 64 về một bên) hiện ra trong khói tro, vạch sáng chép quét
 * dọc từ người thật sang chỗ bản sao. Mốc chạm (t âm của sự kiện) là lúc sim sinh bản sao.
 */
function lnhTwin(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, hit = Math.max(0.12, impactAt(ev)), dur = hit + 0.3;
  const x0 = c.root.x + c.body.x, feet = c.root.y;
  const x1 = Math.max(70, Math.min(650, c.root.x - 64));
  const lamp = new Sprite(Texture.WHITE);
  lamp.anchor.set(0.5); lamp.tint = 0xe2dccb; lamp.blendMode = 'add'; stage.over.addChild(lamp);
  // Máy photocopy hiện ở chỗ bản sao sắp đứng, rung như đang in, nổ thành khói đúng lúc bản sao ra.
  const box = art('p32_copier', stage.over, h * 0.55, true);
  let done = false;
  play(stage, dur, t => {
    const u = clamp01(t / hit);
    if (box) {
      const base = h * 0.55 / box.texture.height, k = pop(t / 0.12);
      box.position.set(x1 + Math.sin(t * 70) * (t > 0.12 ? 2 : 0), feet);
      box.scale.set(base * k * c.facing, base * k);
      box.visible = t < hit;
    }
    lamp.position.set(x0 + (x1 - x0) * easeOut(u), feet - h * 0.5);
    lamp.width = 5; lamp.height = h * 1.1; lamp.alpha = t < hit ? 0.65 * Math.sin(u * Math.PI * 0.9 + 0.2) : clamp01(1 - (t - hit) / 0.15) * 0.5;
    if (!done && t >= hit) {
      done = true;
      puff(stage, x1, feet - h * 0.45, 0xd8d2c4, 10, 1.2);
      stage.sparks.burst(x1, feet - h * 0.5, { count: 8, frame: 'shard', color: 0xffffff, color2: 0xb4aa90, speed: [120, 320], life: [0.25, 0.45], gravity: 500, spin: [5, 10], size: 0.45, size2: 0.25, randomRotation: true, priority: 0 });
    }
  }, [lamp, box]);
}

// VFX Siêu Việt phe Thần Ma theo chuẩn v2
// Mảnh mới nằm trong chính atlas đơn sắc của lane (mono.webp, tiền tố tm35_, art/vfx/p32_thanma/sheet_tc_*_v1.png): bánh xe lửa,
// vòng kim cô, khung ảnh xương, lưỡi câu thẳng, cột đồng Bào Lạc, nước bắn, Hao Thiên Khuyển 6 khung chạy, bóng sao chép
// Lục Nhĩ, máy photocopy linh thể, sương mê, khẩu độ ống kính, cộng một mặt cắt dây sáng tm35_line vẽ bằng script. Không
// art có màu nào: mọi hình tô dải màu lúc chạy, lớp mực (ink) bên dưới để đọc được trên nền sáng.

// Đồng thau ngả vàng cho bản sao Lục Nhĩ: có sắc hơn tm32_tro (tro xám) để bóng khỉ không thành mảng xám.
registerRamp('tm35_nhai', [[0, 0x000000], [0.22, 0x221406], [0.48, 0x82542a], [0.72, 0xcc9a5a], [0.9, 0xf0d6a6], [1, 0xfff6e4]]);
registerRamp('tm35_khuyen', [[0, 0x000000], [0.2, 0x0c1428], [0.46, 0x3a5490], [0.72, 0x98b0da], [0.9, 0xdae4f4], [1, 0xf8fbff]]);

/** Như quad32 nhưng định cỡ theo bề ngang w (px). */
function quad32w(b: V2Batch, L: P32Layers, frame: string, x: number, y: number, w: number, rot: number, m: typeof M32, mir = 1, ax = 0.5, ay = 0.5, flat = 1) {
  const r = L.tex.frames[frame];
  if (!r) return;
  b.quad(r, x, y, w * mir, (w * r.h / r.w) * flat, rot, m, ax, ay);
}

/** Dây sáng qua các điểm (xs, ys) dày W px, mặt cắt tm35_line, thớ cuộn dọc dây. */
function line32(b: V2Batch, L: P32Layers, xs: Float32Array, ys: Float32Array, n: number, W: number, m: typeof M32, t: number) {
  const r = L.tex.frames.tm35_line;
  if (!r || n < 2) return;
  b.stripBegin(r);
  let s = 0;
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
    let dx = xs[i1]! - xs[i0]!, dy = ys[i1]! - ys[i0]!;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    if (i) s += Math.hypot(xs[i]! - xs[i - 1]!, ys[i]! - ys[i - 1]!);
    const hw = W * 0.5;
    b.stripPoint(xs[i]! + dy * hw, ys[i]! - dx * hw, xs[i]! - dy * hw, ys[i]! + dx * hw, s / 120 - t * 3, m);
  }
  b.stripEnd();
}

/** Tâm mục tiêu còn sống, không thì vị trí cuối đã biết. */
function bodyOf(u: UnitView, k = 0.5) { return { x: u.root.x + u.body.x, y: u.root.y + u.body.y - u.height * k, feet: u.root.y + u.body.y }; }

/**
 * Tôn Ngộ Không, Định Thân Pháp: ba vòng kim cô (tm35_hoop) từ trên trời sập xuống, siết quanh đầu, ngực, gối mục tiêu đúng mốc
 * chạm rồi đứng yên rung nhẹ tới hết choáng; lá bùa (tm_talisman) dán trán; hết giờ ba vòng nổ bung thành đốm vàng.
 * Đặt at target ở t = 0. params: dur, ramp, inten.
 */
function tnkHoops(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const u = p.unit;
  if (!u) return;
  const dur = num(ev, 'dur', 1.1), ramp = str(ev, 'ramp', 'gold'), inten = num(ev, 'inten', 1.0);
  const i0 = Math.max(0, ctx.targets.indexOf(u));
  const v = stage.v2;
  if (v) {
    const hd = u.head();
    const tag = v.spawn(hd.x + u.facing * 4, hd.y + u.height * 0.04, { frame: 'tm_talisman', ramp: v.ramp(ramp), size: u.height * 0.5, dur, delay: 0.08, from: 1.8, to: 1, grow: 0.12, inten: 1.35, inten2: 1.1, fadeIn: 0.04, fadeAt: 0.82, soft: 0.25, rot: 0.12 * u.facing, unit: u, nvy: -0.4 });
    if (tag) tag.spin = 0;
  }
  let t = 0, burst = false;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const b = bodyOf(u, 0), h = u.height;
    for (let j = 0; j < 3; j++) {
      const d = j * 0.05 + i0 * 0.03, q = clamp01((t - d) / 0.2);
      if (q <= 0) continue;
      const land = expoOut(q);
      const yT = b.feet - h * (0.86 - j * 0.3);
      const y = yT - (1 - land) * h * 1.3;
      // Siết: rộng gấp 2,4 lúc rơi, co về sát thân, nảy nhẹ một nhịp rồi rung run như bị trói.
      const squeeze = q >= 1 ? 1 + 0.08 * Math.sin(clamp01((t - d - 0.2) / 0.12) * Math.PI) : 1;
      const w = h * (0.78 - j * 0.08) * (1 + (1 - land) * 1.4) * squeeze + Math.sin(t * 40 + j) * 1.5;
      const e = t > dur - 0.2 ? ero((t - (dur - 0.2)) / 0.2, 0, 0) : 0;
      const k = t > dur - 0.2 ? 1 + 0.5 * expoOut((t - (dur - 0.2)) / 0.2) : 1;
      quad32w(L.glow, L, 'tm35_hoop', b.x, y, w * k, Math.sin(t * 9 + j * 2) * 0.03, m32(ramp, e, inten * (q < 1 ? 1.6 : 1.3), 1, t + j, 0.15));
    }
    if (!burst && t >= dur - 0.2 && v) {
      burst = true;
      v.embers(b.x, b.feet - h * 0.55, { count: 7, ramp: v.ramp(ramp), speed: [160, 420], spread: 6.2, gravity: 300, size: 40, inten: 1.3 });
    }
    return true;
  });
}

/** Na Tra: hai Phong Hỏa Luân (tm35_wheel) quay tít dưới hai bàn chân, bám theo người. params: dur, ramp, size. */
function ntraFeetWheels(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, dur = num(ev, 'dur', 1.0), ramp = str(ev, 'ramp', 'fire'), size = num(ev, 'size', 0.32);
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const h = c.height, x = c.root.x + c.body.x, y = c.root.y + c.body.y, face = c.facing >= 0 ? 1 : -1;
    const e = ero(t / dur, 0.12, 0.75);
    for (let i = 0; i < 2; i++) {
      const wx = x + (i ? 0.17 : -0.13) * h * face, wy = y - h * 0.08;
      quad32w(L.glow, L, 'tm35_wheel', wx, wy, h * size * (i ? 1 : 0.9), t * 22 * face + i, m32(ramp, e, 1.05, 1, t * 2 + i, 0.5));
    }
    return true;
  });
}

/**
 * Na Tra, Phong Hỏa Luân: bánh xe lửa linh thể khổng lồ hiện sau lưng, quay rú tại chỗ, rồi lăn trên đất dọc đường đánh
 * (cột), tới mục tiêu đầu đúng mốc chạm, lăn tiếp qua cả cột (mỗi người một nhịp trúng lửa) và vượt ra, để lại vệt lửa
 * cháy sàn. Đặt at caster, t âm. params: form (giây quay tại chỗ), size (bán kính, phần chiều cao người), over (px lăn
 * tiếp sau mục tiêu cuối), ramp.
 */
function ntraBigWheel(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, face = c.facing >= 0 ? 1 : -1;
  const arrive = Math.max(0.15, impactAt(ev)), form = Math.min(arrive * 0.5, num(ev, 'form', 0.12));
  const R = h * num(ev, 'size', 0.6), over = num(ev, 'over', 260), ramp = str(ev, 'ramp', 'fire');
  const S = { x: c.root.x - face * h * 0.45, y: c.root.y };
  const v = stage.v2;
  const passed = new Set<UnitView>();
  let t = 0, px = S.x, py = S.y, traveled = 0, lastFlame = 0, endT = 9, speed = 0, dirX = face, dirY = 0, M = { x: S.x + face * 300, y: S.y };
  let scorched = false;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= endT) return false;
    const ox = px, oy = py;
    if (t < arrive) {
      const tg = ctx.targets[0];
      if (tg?.alive) M = { x: tg.root.x - face * R * 0.2, y: tg.root.y };
      const u = clamp01((t - form) / (arrive - form));
      // Lăn nhanh dần (gia tốc), tới mục tiêu đầu đúng mốc chạm.
      const k = u * u * 0.5 + u * 0.5;
      px = S.x + (M.x - S.x) * k; py = S.y + (M.y - S.y) * k;
      const D = Math.hypot(M.x - S.x, M.y - S.y);
      speed = Math.max(900, (D * 1.5) / Math.max(0.05, arrive - form));
      if (D > 1) { dirX = (M.x - S.x) / D; dirY = (M.y - S.y) / D; }
    } else {
      if (endT === 9) {
        // Sau mốc chạm biết cả cột: lăn qua người xa nhất thêm over px.
        let far = 0;
        for (const u of ctx.targets) far = Math.max(far, (u.root.x - px) * dirX + (u.root.y - py) * dirY);
        endT = t + (far + over) / speed + 0.18;
      }
      px += dirX * speed * dt; py += dirY * speed * dt;
    }
    traveled += Math.hypot(px - ox, py - oy);
    const spinUp = t < form ? t * 30 : form * 30;
    const rot = face * (spinUp + traveled / R);
    const fadeOut = clamp01((t - (endT - 0.18)) / 0.18);
    const e = t < form ? 1 - expoOut(t / form) : fadeOut > 0 ? Math.pow(fadeOut, 1.2) : 0;
    const cy = py - R * 0.92;
    quad32w(L.ink, L, 'tm35_wheel', px, py - 4, R * 2.3, 0, m32('ink', e, 1, 0.3, t), 1, 0.5, 0.5, 0.3);
    quad32w(L.glow, L, 'tm35_wheel', px, cy, R * 2, rot, m32(ramp, e, 1.25, 1, t * 2, 0.35));
    // Quầng lõi quay ngược cho cảm giác rú máy.
    quad32w(L.glow, L, 'tm35_wheel', px, cy, R * 1.25, -rot * 0.6, m32(ramp, Math.max(e, 0.25), 0.8, 0.7, t * 3, 0.4));
    if (v && t >= form) {
      // Vệt lửa sau bánh: mỗi 34 px một lưỡi lửa bốc từ chỗ bánh chạm đất.
      while (traveled - lastFlame > 34) {
        lastFlame += 34;
        v.spawn(px - dirX * R * 0.6 + (Math.random() - 0.5) * 16, py + (Math.random() - 0.5) * 10, {
          frame: 'lick', ramp: v.ramp(ramp), size: 38 + Math.random() * 30, dur: 0.35 + Math.random() * 0.2, from: 0.4, to: 1, grow: 0.4, anchorY: 1,
          inten: 1.05, inten2: 0.55, fadeIn: 0.08, fadeAt: 0.35, soft: 0.35, vy: -50, rot: -dirX * 0.35, nvy: 2, ns: 0.6, streak: 0.3
        });
      }
    }
    if (t >= arrive) {
      if (!scorched && v) {
        scorched = true;
        const L2 = Math.hypot(px - S.x, py - S.y) + over;
        v.spawn(S.x + dirX * L2 * 0.5, S.y + dirY * L2 * 0.5, { frame: 'streak', ramp: v.ramp('ember'), size: L2, flat: 0.55, dur: 1.4, from: 0.6, to: 1, grow: 0.25, rot: Math.atan2(dirY, dirX), inten: 1.0, inten2: 0.6, fadeIn: 0.1, fadeAt: 0.45, soft: 0.35, layer: 'ground', nvx: -1.5 * face, streak: 0.9 });
      }
      for (const u of ctx.targets) {
        if (passed.has(u)) continue;
        if ((px - u.root.x) * dirX + (py - u.root.y) * dirY < -R * 0.3) continue;
        passed.add(u);
        // Mục tiêu đầu đã có trúng đòn của engine ở mốc chạm; người sau trúng khi bánh lăn qua.
        if (passed.size > 1 && u.alive) hitOn(stage, ctx, u, 'fire', 0xff6a2a, 0.45);
        v?.embers(u.root.x, u.root.y - u.height * 0.3, { count: 6, ramp: v.ramp(ramp), speed: [200, 520], angle: -Math.PI / 2, spread: 2, gravity: 500, size: 44 });
      }
    }
    return true;
  });
}

/**
 * Nhị Lang Thần, Thả Chó Đi Tuần: Hao Thiên Khuyển linh thể (6 khung tm35_dog lật theo thời gian) hiện từ ánh sáng cạnh chủ,
 * phi tới người đầu hàng đúng mốc chạm, chạy tuần qua cả đội địch (mỗi người một cú đớp: trúng chém, đốm buff vỡ), rồi
 * phi vòng về chân chủ và tan. Hai bóng mờ đuổi sau lưng cho thấy tốc độ. Đặt at caster, t âm. params: leg (giây mỗi
 * chặng), size (phần chiều cao người), fps, ramp.
 */
function nltHound(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, first = Math.max(0.15, impactAt(ev)), leg = num(ev, 'leg', 0.15), fps = num(ev, 'fps', 18);
  const ramp = str(ev, 'ramp', 'tm35_khuyen'), size = num(ev, 'size', 0.62), back = 0.32;
  const face = c.facing >= 0 ? 1 : -1;
  const start = { x: c.root.x + face * c.height * 0.3, y: c.root.y + 4 };
  const v = stage.v2;
  const trail: Array<{ x: number; y: number; f: number; d: number }> = [];
  let t = 0, bitten = -1, endT = 9, ret: { x: number; y: number } | null = null;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= endT) return false;
    const h = c.height, H = h * size;
    const ts = ctx.targets.filter(u => u.alive).sort((a, b) => (a.root.x - b.root.x) * face);
    const pts = ts.map(u => ({ x: u.root.x - face * u.height * 0.25, y: u.root.y + 3 }));
    let from = start, to = pts[0] ?? { x: start.x + face * 300, y: start.y }, u = clamp01(t / first), hop = 0;
    if (t > first) {
      const k = (t - first) / leg;
      const idx = Math.floor(k) + 1;
      if (idx < pts.length) { from = pts[idx - 1]!; to = pts[idx]!; u = clamp01(k - (idx - 1)); hop = 1; }
      else {
        // Chặng về: từ người cuối vồng về chân chủ.
        const last = pts[pts.length - 1] ?? to;
        if (!ret) { ret = { x: last.x, y: last.y }; endT = first + leg * Math.max(0, pts.length - 1) + back; }
        from = ret; to = { x: c.root.x + face * h * 0.35, y: c.root.y + 4 };
        u = clamp01((t - (first + leg * Math.max(0, pts.length - 1))) / back); hop = 2.2;
      }
    }
    const x = from.x + (to.x - from.x) * u, y = from.y + (to.y - from.y) * u - Math.sin(u * Math.PI) * h * 0.12 * hop;
    const d = Math.abs(to.x - from.x) < 4 ? face : to.x >= from.x ? 1 : -1;
    const f = Math.floor(t * fps) % 6;
    trail.push({ x, y, f, d });
    if (trail.length > 9) trail.shift();
    const e = t < 0.12 ? 1 - expoOut(t / 0.12) : t > endT - 0.14 ? clamp01((t - (endT - 0.14)) / 0.14) : 0;
    for (const back2 of [8, 4]) {
      const g = trail[trail.length - 1 - back2];
      if (g) quad32(L.glow, L, `tm35_dog${g.f}`, g.x, g.y - H * 0.5, H, 0, m32(ramp, Math.max(e, 0.3 + back2 * 0.04), 0.75, 0.55, t, 0.8), g.d);
    }
    quad32(L.ink, L, `tm35_dog${f}`, x, y - H * 0.47, H * 1.04, 0, m32('ink', e, 1, 0.3, t), d);
    quad32(L.glow, L, `tm35_dog${f}`, x, y - H * 0.5, H, 0, m32(ramp, e, 1.35, 1, t, 0.6), d);
    // Đớp: người thứ i khi tới đích chặng i.
    const n = t >= first ? Math.min(ts.length, Math.floor((t - first) / leg) + 1) : 0;
    while (bitten + 1 < n) {
      bitten++;
      const w = ts[bitten];
      if (!w) continue;
      if (bitten > 0) hitOn(stage, ctx, w, 'cut', 0xdfe8ff, 0.7);
      const q = w.center();
      if (v) {
        v.spawn(q.x, q.y, { frame: 'dot', ramp: v.ramp(ramp), size: w.height * 0.8, dur: 0.2, inten: 1.2, inten2: 0.8, from: 0.4, to: 1.2, grow: 0.25, fadeIn: 0.01, fadeAt: 0.2, soft: 0.4 });
        // Buff bị cắn: đốm sáng bung ra khỏi người.
        v.embers(q.x, q.y - w.height * 0.2, { count: 6, ramp: v.ramp('gold'), speed: [140, 360], angle: -Math.PI / 2, spread: 2.6, gravity: 380, size: 36, inten: 1.2 });
      }
      puff(stage, w.root.x, w.root.y - 6, 0x6e5a50, 4, 0.8);
    }
    if ((Math.floor(t * 30) & 1) === 0 && e < 0.5) stage.dust.burst(x - d * H * 0.4, y - 3, { count: 1, frame: 'dust', color: 0x6e5a50, alpha: 0.5, speed: [30, 90], life: [0.3, 0.5], angle: d > 0 ? Math.PI : 0, spread: 1, flat: 0.4, gravity: -30, drag: 3, size: 0.6, size2: 1.5, priority: 0 });
    return true;
  });
}

/**
 * Bạch Cốt Tinh, Lọc Ảnh Mê Hồn: sương mê (tm35_mist) xoáy quanh mục tiêu, khung ảnh xương (tm35_frame) co từ to về ôm
 * khít người như khung ngắm; "tách" ở mốc chạm (khung nảy, chớp trong khung), rồi khung thành tấm ảnh trôi lên nghiêng
 * và tan. Đặt at target, t âm. params: hold, ramp.
 */
function bctSelfie(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const u = p.unit;
  if (!u) return;
  const shot = Math.max(0.12, impactAt(ev)), hold = num(ev, 'hold', 1.0), dur = shot + hold, ramp = str(ev, 'ramp', 'tm_cot');
  const face = ctx.caster.facing >= 0 ? 1 : -1;
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const h = u.height, b = bodyOf(u, 0.5);
    const em = ero(t / dur, 0.18, 0.72);
    quad32(L.ink, L, 'tm35_mist', b.x, b.y, h * 1.5, t * 1.1, m32('ink', em, 1, 0.22, t), 1, 0.5, 0.5, 0.75);
    quad32(L.ground, L, 'tm35_mist', b.x, b.y + h * 0.15, h * 1.7, -t * 1.6, m32(ramp, em, 0.85, 1, t, 0.3), 1, 0.5, 0.5, 0.75);
    const ts = t - shot;
    let sc = 1.8 - 0.8 * expoOut(clamp01(t / shot)), tilt = 0, yy = b.y - h * 0.05, fe = t < 0.1 ? 1 - expoOut(t / 0.1) : 0, inten = 1.25;
    if (ts >= 0) {
      sc = 1 + 0.12 * Math.sin(clamp01(ts / 0.15) * Math.PI);
      tilt = -0.2 * expoOut(clamp01((ts - 0.15) / 0.4)) * face;
      yy = b.y - h * 0.05 - h * 0.3 * expoOut(clamp01((ts - 0.15) / 0.7));
      fe = ero(ts / hold, 0, 0.5);
      inten = 1.6 - 0.4 * clamp01(ts / 0.25);
    }
    // Khung cao gấp rưỡi người (ảnh khung nằm ngang nên ôm trọn cả thân), mực mờ dưới cho rõ trên nền sáng.
    quad32(L.ink, L, 'tm35_frame', b.x, yy + 3, h * 1.55 * sc, tilt, m32('ink', fe, 1, 0.3, t), 1, 0.5, 0.5);
    quad32(L.glow, L, 'tm35_frame', b.x, yy, h * 1.5 * sc, tilt, m32(ramp, fe, inten, 1, t, 0.15));
    return true;
  });
}

/** Bạch Cốt Tinh: khẩu độ ống kính (tm35_iris) trên tay giơ cao, xoay chậm, sập lại đúng mốc chạm ("tách") rồi mở. params: ramp, size, dur. */
function bctIris(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, shot = Math.max(0.1, impactAt(ev)), dur = num(ev, 'dur', shot + 0.45), ramp = str(ev, 'ramp', 'tm_cot'), size = num(ev, 'size', 0.42);
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const h = c.height, hd = c.head(), face = c.facing >= 0 ? 1 : -1;
    const x = hd.x - face * h * 0.1, y = hd.y - h * 0.5;
    const ts = t - shot;
    const snap = ts >= 0 ? Math.sin(clamp01(ts / 0.12) * Math.PI) : 0;
    const k = expoOut(clamp01(t / 0.15)) * (1 - 0.45 * snap);
    const e = ts > 0.15 ? ero((ts - 0.15) / (dur - shot - 0.15), 0, 0.2) : 0;
    quad32(L.ink, L, 'tm35_iris', x, y + 3, h * size * k * 1.04, t * 1.5 * face + snap * 1.2, m32('ink', e, 1, 0.3, t));
    quad32(L.glow, L, 'tm35_iris', x, y, h * size * k, t * 1.5 * face + snap * 1.2, m32(ramp, e, 1.2 + snap * 0.5, 1, t, 0.2));
    return true;
  });
}

/**
 * Khương Tử Nha, Lưỡi Câu Thẳng: dây câu sáng (mặt cắt tm35_line) phóng từ mũi cần vồng qua sân, lưỡi câu thẳng (tm35_hook)
 * treo đầu dây tới trước ngực mục tiêu đúng mốc chạm; dây căng bật rung khi giật, bám theo mục tiêu bị kéo lại gần, hết
 * giờ thì chùng và tan. Đặt at caster, t âm. params: hold, ramp, width.
 */
function ktnHook(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, hit = Math.max(0.1, impactAt(ev)), hold = num(ev, 'hold', 1.0), dur = hit + hold;
  const ramp = str(ev, 'ramp', 'water'), W = num(ev, 'width', 9);
  const N = 20, xs = new Float32Array(N), ys = new Float32Array(N);
  const tgt = ctx.targets[0];
  let last = tgt ? bodyOf(tgt, 0.55) : { x: c.root.x + c.facing * 320, y: c.root.y - 80, feet: c.root.y };
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const tg = ctx.targets[0] ?? tgt;
    if (tg?.alive) last = bodyOf(tg, 0.55);
    const tip = c.weaponTip(), h = c.height;
    const reach = expoOut(clamp01(t / (hit * 0.9)));
    const ex = tip.x + (last.x - tip.x) * reach, ey = tip.y + (last.y - tip.y) * reach - Math.sin(reach * Math.PI) * h * 0.55 * (1 - clamp01(t / hit));
    const ts = t - hit;
    // Chùng khi bay, căng phựt ở mốc chạm (rung tắt dần), chùng lại lúc tan.
    const sag = ts < 0 ? 40 * reach : 5 + Math.sin(ts * 46) * 16 * Math.exp(-ts * 7) + 50 * clamp01((ts - hold * 0.7) / (hold * 0.3));
    for (let i = 0; i < N; i++) {
      const q = i / (N - 1);
      xs[i] = tip.x + (ex - tip.x) * q;
      ys[i] = tip.y + (ey - tip.y) * q + Math.sin(q * Math.PI) * sag;
    }
    const e = t < 0.05 ? 0.5 : ts > hold * 0.6 ? ero((ts - hold * 0.6) / (hold * 0.4), 0, 0) : 0;
    const flash = ts >= 0 ? Math.exp(-ts * 8) : 0;
    line32(L.glow, L, xs, ys, N, W * (1 + flash * 0.6), m32(ramp, e, 1.05 + flash * 0.5, 1, t, 0.8), t);
    line32(L.glow, L, xs, ys, N, W * 0.35, m32(ramp, e, 1.5, 1, t + 3, 0.8), t * 1.3);
    // Lưỡi câu thẳng treo dọc ở đầu dây (vẽ rộng gấp rưỡi tỉ lệ ảnh cho đọc được ở cỡ điện thoại), lắc theo đà.
    const swing = ts < 0 ? Math.sin(t * 9) * 0.25 : Math.sin(ts * 12) * 0.3 * Math.exp(-ts * 3);
    const hr = L.tex.frames.tm35_hook;
    if (hr) L.glow.quad(hr, ex, ey, h * 0.28, h * 0.85 * (1 + flash * 0.2), swing, m32(ramp, e, 1.45 + flash * 0.5, 1, t, 0.15), 0.5, 0.03);
    return true;
  });
}

/** Mảnh đơn của atlas ọc lên từ đất (neo đáy) rồi tan: nước bắn, cột. params: frame, ramp, size (phần chiều cao người
 *  ở điểm đặt), dur, inten, rise (giây mọc), ink. */
function crown32(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const u = p.unit, frame = str(ev, 'frame', 'tm35_splash'), ramp = str(ev, 'ramp', 'water'), dur = num(ev, 'dur', 0.6);
  const size = num(ev, 'size', 0.9), inten = num(ev, 'inten', 1.1), rise = num(ev, 'rise', 0.12), ink = ev.params?.ink !== false;
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const h = (u ?? ctx.caster).height, x = u ? u.root.x + u.body.x : p.x, y = u ? u.root.y + 4 : p.feet + 4;
    const up = expoOut(clamp01(t / rise)), e = ero(t / dur, 0, 0.45);
    if (ink) quad32(L.ink, L, frame, x, y + 4, h * size * 1.05, 0, m32('ink', e, 1, 0.22, t), 1, 0.5, 1, 0.35 * up);
    quad32(L.glow, L, frame, x, y, h * size, 0, m32(ramp, e, inten, 1, t, 0.4), 1, 0.5, 1, up);
    return true;
  });
}

/**
 * Đát Kỷ, Bào Lạc: cột đồng linh thể (tm35_pillar, tô dải Tam Muội) trồi lên giữa hàng trước, nện đất ở mốc chạm và nung
 * trắng lên, rồi hồng âm ỉ theo nhịp; ba đốm lửa hồ ly (tm32_foxfire) xoay quanh cột; tia nắng từ gương chiếu xuống đỉnh
 * cột lúc nện; hết dur thì tan. Đặt at targetsFeet, t âm. params: dur, size (phần chiều cao người), ramp.
 */
function dkyBaoLac(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, h = c.height, rise = Math.max(0.12, impactAt(ev)), dur = num(ev, 'dur', 3.2), H = h * num(ev, 'size', 2.0);
  const ramp = str(ev, 'ramp', 'tm_tammuoi');
  const x = p.x, feet = p.feet + 6;
  let t = 0, landed = false, beamed = false, ringAt = rise + 0.6;
  puff(stage, x, feet - 6, 0x4a3c34, 8, 1.3);
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const up = t < rise ? easeIn(t / rise) : 1;
    const ts = t - rise;
    const heat = ts < 0 ? 0.7 + 0.45 * up : 1.2 + 0.5 * Math.exp(-ts * 3) + 0.1 * Math.sin(t * 7);
    const e = t < 0.08 ? 1 - expoOut(t / 0.08) : ero(t / dur, 0, 0.86);
    const shake = ts >= 0 && ts < 0.2 ? Math.sin(t * 90) * 3 : 0;
    quad32(L.ink, L, 'tm35_pillar', x + shake, feet, H * 1.03, 0, m32('ink', e, 1, 0.4, t), 1, 0.5, 1, up);
    quad32(L.ground, L, 'tm35_pillar', x + shake, feet, H, 0, m32(ramp, e, heat, 1, t * 0.5, 0.25), 1, 0.5, 1, up);
    if (ts >= 0) {
      // Ba đốm lửa hồ ly quay elip quanh thân cột, trước cột thì vẽ trên con rối, sau cột vẽ dưới.
      for (let i = 0; i < 3; i++) {
        const a = t * 3.2 + (i * Math.PI * 2) / 3, fx = x + Math.cos(a) * H * 0.3, fy = feet - H * (0.3 + 0.18 * i) + Math.sin(a) * H * 0.06;
        const fe = Math.max(e, 1 - expoOut(clamp01(ts / 0.2)));
        quad32(Math.sin(a) > 0 ? L.glow : L.ground, L, 'tm32_foxfire', fx, fy, h * 0.42, Math.cos(a) * 0.2, m32(ramp, fe, 1.05, 1, t + i, 0.4));
      }
    }
    if (!beamed && t >= rise - 0.08) {
      beamed = true;
      beam32(stage, c.weaponTip(), { x, y: feet - H * 0.9 }, ramp, 40, 0.6);
    }
    if (!landed && ts >= 0) {
      landed = true;
      stage.dust.burst(x, feet - 4, { count: 12, frame: 'dust', color: 0x4a3c34, alpha: 0.6, speed: [140, 360], life: [0.4, 0.7], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -40, drag: 3, size: 0.9, size2: 2.2, priority: 0 });
      stage.v2?.embers(x, feet - H * 0.6, { count: 10, ramp: stage.v2.ramp(ramp), speed: [200, 560], spread: 6.2, gravity: 420, size: 48, inten: 1.4 });
    }
    if (landed && t >= ringAt && t < dur - 0.4) {
      ringAt += 0.7;
      stage.v2?.spawn(x, feet, { frame: 'ring', ramp: stage.v2.ramp(ramp), size: H * 1.1, flat: 0.32, dur: 0.6, from: 0.3, to: 1.1, grow: 0.5, inten: 0.8, inten2: 0.5, fadeIn: 0.05, fadeAt: 0.3, layer: 'ground' });
    }
    return true;
  });
}

/**
 * Lục Nhĩ Mi Hầu, Thật Giả Khó Phân: máy photocopy linh thể (tm35_copier) hiện ở chỗ bản sao sắp đứng, vạch quét sáng chạy
 * qua mặt kính, bóng khỉ (tm35_monkey) in dần từ trên xuống ngay cạnh máy; đúng mốc chạm (sim sinh bản sao) máy tan.
 * Đặt at caster, t âm. params: ramp.
 */
function lnhPrint(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, hit = Math.max(0.12, impactAt(ev)), dur = hit + 0.3, ramp = str(ev, 'ramp', 'tm32_tro');
  const x1 = Math.max(70, Math.min(650, c.root.x - 64)), feet = c.root.y;
  const N = 2, xs = new Float32Array(N), ys = new Float32Array(N);
  let t = 0, done = false;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const h = c.height, face = c.facing >= 0 ? 1 : -1;
    const k = pop(t / 0.14), ce = t < hit ? 0 : ero((t - hit) / 0.3, 0, 0);
    // Máy to bằng nửa người, vẽ trên con rối, nền mực đậm phía dưới cho rõ khối máy; rung nhẹ như đang in.
    const cx = x1 - face * h * 0.5 + (t > 0.14 && t < hit ? Math.sin(t * 70) * 1.5 : 0);
    quad32(L.ink, L, 'tm35_copier', cx, feet + 3, h * 0.84 * k, 0, m32('ink', ce, 1, 0.45, t), face, 0.5, 1);
    quad32(L.glow, L, 'tm35_copier', cx, feet, h * 0.8 * k, 0, m32(ramp, ce, 1.1, 1, t, 0.15), face, 0.5, 1);
    // Bóng khỉ in dần: erosion lùi theo thời gian, vạch quét đi từ đầu xuống chân.
    const pu = clamp01(t / hit);
    const me = t < hit ? 1 - pu * 0.85 : ero((t - hit) / 0.3, 0, 0);
    quad32(L.ink, L, 'tm35_monkey', x1, feet + 3, h * 1.07, 0, m32('ink', Math.max(me, ce), 1, 0.45, t), face, 0.5, 1);
    quad32(L.glow, L, 'tm35_monkey', x1, feet, h * 1.05, 0, m32(ramp, Math.max(me, ce), 1.0, 1, t * 2, 0.3), face, 0.5, 1);
    if (t < hit) {
      const sy = feet - h * 1.05 * (1 - pu);
      xs[0] = x1 - h * 0.5; ys[0] = sy; xs[1] = x1 + h * 0.5; ys[1] = sy;
      line32(L.glow, L, xs, ys, N, 10, m32(ramp, 0, 1.6, 1, t, 0.8), t);
    }
    if (!done && t >= hit) {
      done = true;
      puff(stage, x1, feet - h * 0.45, 0xd8d2c4, 10, 1.2);
      stage.v2?.embers(x1, feet - h * 0.5, { count: 8, ramp: stage.v2.ramp(ramp), speed: [160, 420], spread: 6.2, gravity: 300, size: 40 });
    }
    return true;
  });
}

/**
 * Lục Nhĩ Mi Hầu: bóng sao chép (tm35_monkey) hiện quanh kẻ cuối hàng, mỗi bóng một chỗ riêng (hai bóng phía xa trước sau,
 * hai bóng nhảy từ trên chúi xuống), so le thời gian để mỗi lúc chỉ một hai bóng: chớp hiện, lao vào đâm gậy một nhịp (nhịp giữa trùng
 * mốc chạm), lùi và tan. Bóng mực đậm dưới, lớp sáng dải đồng thau có viền sáng của ảnh. Đặt at caster, t âm. params: count,
 * gap (giây giữa hai bóng), ramp, size (phần chiều cao người).
 */
function lnhShadows(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, hit = Math.max(0.15, impactAt(ev)), n = num(ev, 'count', 4), gap = num(ev, 'gap', 0.1), ramp = str(ev, 'ramp', 'tm35_nhai');
  const face = c.facing >= 0 ? 1 : -1, size = num(ev, 'size', 1.0);
  // Bên (-face là phía người ra chiêu), lệch sâu, độ cao mũi gậy lúc xuất hiện (phần chiều cao) và góc chúi của từng bóng.
  // Phía người ra chiêu chỉ có một bóng nhảy cao từ trên xuống, để bóng không đè lên chính Lục Nhĩ khi đứng sát mục tiêu.
  const side = [face, face, face, -face], dep = [0.16, -0.16, 0, 0.04], lift = [0, 0, 0.6, 0.7], tilt = [0, 0, 0.45, 0.5];
  const mid = (n - 1) / 2;
  const els = Array.from({ length: n }, (_, i) => ({ arr: hit + (i - mid) * gap, popped: false, done: false }));
  const tgt0 = ctx.targets[0];
  let last = tgt0 ? bodyOf(tgt0, 0.5) : { x: c.root.x + face * 360, y: c.root.y - c.height * 0.5, feet: c.root.y };
  let t = 0;
  const v = stage.v2;
  draw32(stage, (dt, L) => {
    t += dt;
    const tg = ctx.targets[0] ?? tgt0;
    if (tg?.alive) last = bodyOf(tg, 0.5);
    const h = (tg ?? c).height, H = h * size;
    let alive = false;
    els.forEach((el, i) => {
      const j = i % 4, go = el.arr - 0.16, endT = el.arr + 0.22;
      if (t >= endT) return;
      alive = true;
      if (t < go) return;
      const sd = side[j]!, mir = -sd;
      const reach = t < el.arr ? expoOut((t - go) / 0.16) : 1 - 0.3 * expoOut((t - el.arr) / 0.22);
      // Bóng nhảy từ trên: mũi gậy đi từ cao xuống ngang ngực, thân chúi theo góc tilt.
      const tipX = last.x + sd * h * (0.8 - 0.62 * reach), tipY = last.y + dep[j]! * h - lift[j]! * h * (1 - reach);
      const rot = -sd * tilt[j]! * (1 - 0.5 * reach);
      if (!el.popped) {
        el.popped = true;
        v?.spawn(tipX + sd * H * 0.9, tipY, { frame: 'puff', ramp: v.ramp(ramp), size: h * 0.9, dur: 0.25, inten: 1.0, inten2: 0.6, from: 0.4, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.3 });
      }
      const e = t < go + 0.05 ? 1 - expoOut((t - go) / 0.05) : t > el.arr + 0.05 ? ero((t - el.arr - 0.05) / 0.17, 0, 0) : 0;
      const strike = t >= el.arr ? Math.exp(-(t - el.arr) * 14) : 0;
      quad32(L.ink, L, 'tm35_monkey', tipX, tipY + 3, H * 1.03, rot, m32('ink', e, 1, 0.6, t), mir, 1, 0.41);
      quad32(L.glow, L, 'tm35_monkey', tipX, tipY, H, rot, m32(ramp, e, 0.95 + strike * 0.5, 1, t + i, 0.2), mir, 1, 0.41);
      if (!el.done && t >= el.arr) {
        el.done = true;
        if (v) v.spawn(last.x, last.y, { frame: 'streak', ramp: v.ramp(ramp), size: h * 1.3, dur: 0.2, inten: 1.2, inten2: 0.6, from: 0.5, to: 1.1, grow: 0.25, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, nvx: -3, streak: 1, rot: (sd > 0 ? Math.PI : 0) + rot });
        if (Math.abs(el.arr - hit) > 0.02 && tg?.alive) hitOn(stage, ctx, tg, 'blunt', 0xb4aa90, 0.45);
      }
    });
    return alive;
  });
}

// Hằng Nga, Thân Công Báo, Thái Bạch Kim Tinh
// Mảnh mới tiền tố tm51_ trong cùng atlas đơn sắc của lane (mono.webp, art/vfx/p32_thanma/sheet_p51_*_v1.png, prompt ở
// prompt_p51_*.txt): Thỏ Ngọc giã thuốc 6 khung, báo đen vươn vồ 4 khung, đầu báo mắt xoáy, vuốt báo, trăng rằm, vệt trăng
// khuyết, cuộn thư mời, thư mời có cánh 3 khung, huy hiệu hạng kim cương, sao Kim, vệt phất trần, hoa quế, sơ đồ tuyến dưới,
// làn bột thuốc. Không art có màu: mọi hình tô dải màu lúc chạy, có lớp mực dưới cho nền sáng.

registerRamp('tm51_trang', [[0, 0x000000], [0.22, 0x141a2a], [0.48, 0x56607e], [0.72, 0xa6adc4], [0.9, 0xe2e3ea], [1, 0xfbfaf4]]);
registerRamp('tm51_bao', [[0, 0x000000], [0.25, 0x140810], [0.52, 0x46202e], [0.76, 0x84485a], [0.92, 0xc89098], [1, 0xecd6d2]]);
registerRamp('tm51_kim', [[0, 0x000000], [0.22, 0x0e1a20], [0.48, 0x3c6070], [0.72, 0x8cb0bc], [0.9, 0xd4e6ea], [1, 0xf8fcfc]]);
registerRamp('tm51_thu', [[0, 0x000000], [0.22, 0x221a08], [0.48, 0x786230], [0.72, 0xc2aa6c], [0.9, 0xeadeb2], [1, 0xfffaea]]);

/** Phần đọc được của một viên đạn trong Projectiles (vfx/Projectiles.ts, mảng pool riêng): vị trí đầu đạn mỗi khung. */
interface ShotLike { live: boolean; main: boolean; flying: boolean; target: UnitView | null; x: number; y: number; t: number }

/** Thời gian bay của đạn đòn thường như sim (core.ts: khoảng cách gốc chia 950 px/giây, làm tròn theo bước 0,05 giây). */
function simFlight(a: UnitView, b: UnitView) {
  return Math.max(0.05, Math.round(Math.hypot(a.root.x - b.root.x, a.root.y - b.root.y) / 950 / 0.05) * 0.05);
}

/**
 * Đầu đạn bằng mảnh atlas từ điểm đặt (mũi vũ khí) tới mục tiêu đúng thời gian bay của sim, kèm bóng mờ đuổi sau.
 * Đặt trong muzzle của đạn đòn thường (đạn gốc thu nhỏ làm lõi). params: frame, ramp, size (px), spin (vòng/giây, 0 thì
 * xoay theo hướng bay), arc (px vồng), inten, ghosts.
 */
function fly51(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  const tgt = ctx.targets[0];
  const frame = str(ev, 'frame', 'tm51_crescent'), ramp = str(ev, 'ramp', 'tm51_trang'), size = num(ev, 'size', 90);
  const spin = num(ev, 'spin', 0), arc = num(ev, 'arc', 0), inten = num(ev, 'inten', 1.25), ghosts = num(ev, 'ghosts', 3);
  // Bám đúng viên đạn chính vừa bắn (đạn gốc bay theo flight của sim); không tìm được thì tự bay theo công thức của sim.
  const shot = (stage.projectiles as unknown as { pool?: ShotLike[] }).pool
    ?.filter(s => s.live && s.main && s.target === (tgt ?? null)).sort((a, b) => a.t - b.t)[0] ?? null;
  let fly = tgt ? simFlight(ctx.caster, tgt) : 0.3;
  const from = { x: p.x, y: p.y };
  const last = tgt ? tgt.center() : { x: p.x + ctx.caster.facing * 300, y: p.y };
  const hist: Array<{ x: number; y: number; r: number }> = [];
  let t = 0, px = p.x, py = p.y, dir = Math.atan2(last.y - from.y, last.x - from.x);
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= fly + 0.08) return false;
    if (tgt?.alive) { const c = tgt.center(); last.x = c.x; last.y = c.y; }
    let x: number, y: number;
    if (shot) {
      if (shot.live && shot.flying && shot.target === (tgt ?? null)) { x = shot.x; y = shot.y; fly = t + 0.05; }
      else { x = px; y = py; fly = Math.min(fly, t); }
    } else {
      const u = clamp01(t / fly);
      x = from.x + (last.x - from.x) * u; y = from.y + (last.y - from.y) * u - Math.sin(u * Math.PI) * arc;
    }
    if (Math.hypot(x - px, y - py) > 0.5) dir = Math.atan2(y - py, x - px);
    px = x; py = y;
    const r = spin ? t * spin * Math.PI * 2 : dir;
    hist.push({ x, y, r });
    if (hist.length > ghosts * 2 + 1) hist.shift();
    const e = t > fly ? clamp01((t - fly) / 0.08) : 1 - expoOut(clamp01(t / 0.05));
    for (let g = ghosts; g >= 1; g--) {
      const q = hist[hist.length - 1 - g * 2];
      if (q) quad32(L.glow, L, frame, q.x, q.y, size * (1 - g * 0.12), q.r, m32(ramp, Math.max(e, 0.25 + g * 0.12), inten * 0.7, 0.6, t, 0.7));
    }
    quad32(L.ink, L, frame, x, y + 3, size * 1.08, r, m32('ink', e, 1, 0.22, t));
    quad32(L.glow, L, frame, x, y, size, r, m32(ramp, e, inten, 1, t, 0.5));
    return true;
  });
}

/** Chỗ trăng rằm treo: sau lưng, trên đầu người ra chiêu. */
function moonPos(c: UnitView, height: number) {
  return { x: c.root.x + c.body.x + c.facing * c.height * 0.05, y: c.root.y + c.body.y - c.height * height };
}

/**
 * Hằng Nga, trăng rằm (tm51_moon): mọc từ sau lưng lên cao, nở to (expoOut), xoay rất chậm, chớp sáng ở mốc chạm rồi tan dần.
 * Quầng mờ to hơn vẽ trước. Đặt at caster, t âm. params: size (phần chiều cao người), height, hold, ramp, inten.
 */
function hngMoon(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, at = Math.max(0.12, impactAt(ev)), hold = num(ev, 'hold', 0.9), dur = at + hold;
  const sizeK = num(ev, 'size', 1.0), height = num(ev, 'height', 1.9), ramp = str(ev, 'ramp', 'tm51_trang'), inten = num(ev, 'inten', 0.9);
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const h = c.height, top = moonPos(c, height), u = clamp01(t / at), k = expoOut(u);
    const x = top.x, y = c.root.y + c.body.y - h * 0.6 + (top.y - (c.root.y + c.body.y - h * 0.6)) * k;
    const s = h * sizeK * (0.35 + 0.65 * k) * (t > at ? 1 + 0.08 * Math.exp(-(t - at) * 6) : 1);
    const flare = t > at ? Math.exp(-(t - at) * 5) : 0;
    const e = ero(t / dur, 0.18, 0.72);
    quad32(L.ink, L, 'tm51_moon', x, y + 4, s * 1.05, 0, m32('ink', e, 1, 0.22, t));
    quad32(L.glow, L, 'tm51_moon', x, y, s * 1.45, t * 0.05, m32(ramp, Math.max(e, 0.5), 0.3 + flare * 0.15, 0.45, t, 0.2));
    quad32(L.glow, L, 'tm51_moon', x, y, s, t * 0.12, m32(ramp, e, inten + flare * 0.2, 1, t, 0.25));
    return true;
  });
}

/**
 * Hằng Nga, ánh trăng rọi: từ chỗ trăng rằm (cùng height) một dải sáng (mặt cắt tm35_line) rọi xuống từng đồng minh, nở dần
 * từ trăng xuống người, tan sau. Đặt at caster (hoặc bất kỳ), mỗi đồng minh một dải. params: height, width, dur, ramp, inten.
 */
function hngRays(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, height = num(ev, 'height', 1.9), W = num(ev, 'width', 70), dur = num(ev, 'dur', 0.8);
  const ramp = str(ev, 'ramp', 'tm51_trang'), inten = num(ev, 'inten', 0.7);
  const list = (ctx.allies.length ? ctx.allies : ctx.targets).slice(0, 5);
  const N = 8, xs = new Float32Array(N), ys = new Float32Array(N);
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const m = moonPos(c, height), reach = expoOut(clamp01(t / 0.18)), e = ero(t / dur, 0.1, 0.55);
    list.forEach((a, j) => {
      const q = bodyOf(a, 0.45);
      for (let i = 0; i < N; i++) {
        const s = (i / (N - 1)) * reach;
        xs[i] = m.x + (q.x - m.x) * s; ys[i] = m.y + (q.y - m.y) * s;
      }
      line32(L.glow, L, xs, ys, N, W, m32(ramp, e, inten * 0.6, 0.75, t + j), t + j * 0.2);
      line32(L.glow, L, xs, ys, N, W * 0.35, m32(ramp, e, inten, 1, t + j), t + j * 0.2);
    });
    return true;
  });
}

/**
 * Hoa quế cung trăng (tm51_flower) rơi lả tả quanh các đồng minh, xoay, đung đưa, tan khi chạm vai. Đặt at caster.
 * params: count (mỗi người), dur, size (px), ramp.
 */
function hngPetals(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const list = (ctx.allies.length ? ctx.allies : [ctx.caster]).slice(0, 5);
  const n = num(ev, 'count', 3), dur = num(ev, 'dur', 1.3), size = num(ev, 'size', 44), ramp = str(ev, 'ramp', 'tm51_trang');
  const ps = list.flatMap(a => Array.from({ length: n }, () => ({
    a, ox: (Math.random() - 0.5) * a.height * 0.7, y0: -a.height * (1.05 + Math.random() * 0.5), vy: 70 + Math.random() * 60,
    ph: Math.random() * 6, sp: (Math.random() - 0.5) * 4, d: Math.random() * 0.25
  })));
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    for (const q of ps) {
      const tt = t - q.d;
      if (tt <= 0) continue;
      const u = tt / (dur - q.d), b = bodyOf(q.a, 0);
      const x = b.x + q.ox + Math.sin(tt * 3 + q.ph) * 14, y = b.feet + q.y0 + tt * q.vy;
      quad32(L.glow, L, 'tm51_flower', x, y, size, q.ph + tt * q.sp, m32(ramp, ero(u, 0.15, 0.6), 1.0, 1, tt + q.ph, 0.3));
    }
    return true;
  });
}

/** Thỏ Ngọc đang giã của từng Hằng Nga (fx rabbit), nhịp sim (fx beat) gọi strike để nện đúng lúc, đúng người được hồi. */
const rabbits = new Map<UnitView, { strike: (ally: UnitView | null) => void }>();

/**
 * Hằng Nga, Thỏ Ngọc Giã Thuốc (Mùa 2 kit-that, khớp sim: channel 6 nhịp, nhịp đầu 0,5 giây sau mốc chạm, cứ 1 giây một nhịp,
 * mỗi nhịp hồi đồng minh thấp máu nhất): Thỏ Ngọc linh thể (6 khung tm51_rab0..5 cắt chung một hộp) từ trên trời nhảy xuống cạnh
 * Hằng Nga, chạm đất đúng nhịp đầu (vòng sóng, bụi), rồi giã thuốc: mỗi nhịp chày nện cối thì bột thuốc bốc lên, một đốm thuốc bay
 * vào người được hồi, quầng hồi nở, rồi thỏ nhảy sang đứng sau lưng người đó; hết nhịp thì nhún nhảy về trời và tan. Trận thật
 * nện theo impact `hng_tc_beat` của sim (fx beat gọi strike, đúng người sim hồi); không có (VFX Lab) thì tự nện theo giờ.
 * Đặt at caster, t âm. params: beats, beat (giây), first (giây từ mốc chạm tới nhịp đầu), size, ramp.
 */
function hngRabbit(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const beats = num(ev, 'beats', 6), beat = num(ev, 'beat', 1), out = 0.4, swing = Math.min(beat, 0.42), grace = 0.3;
  const land = impactAt(ev) + num(ev, 'first', 0.5);
  const size = num(ev, 'size', 0.8), ramp = str(ev, 'ramp', 'tm51_trang');
  const caster = ctx.caster;
  const face = caster.facing >= 0 ? 1 : -1;
  const v = stage.v2;
  const dur = land + (beats - 1) * beat + 0.45 + out;
  let t = 0, struck = 0, landed = false, lastStrike = -1;
  const sky = moonPos(caster, 2.1);
  const puffs: Array<{ x: number; y: number; t0: number; to: UnitView }> = [];
  // Người thỏ đứng cạnh: đầu tiên là Hằng Nga, mỗi nhịp đổi sang người vừa được hồi (nhảy một nhịp ngắn).
  let cur: UnitView = caster;
  let hopFrom: { x: number; y: number } | null = null, hopT = 0;
  const spotOf = (u: UnitView) => { const b = bodyOf(u, 0); return { x: b.x - face * u.height * 0.55, y: b.feet + 2 }; };
  let pos = { x: sky.x, y: sky.y };
  /** Lab: người thấp máu nhất trong các đồng minh timeline biết (không có thì chính Hằng Nga). */
  const guess = () => {
    const list = ctx.allies.filter(a => a.alive);
    return list.sort((a, b) => a.hp / Math.max(1, a.snap.maxHp) - b.hp / Math.max(1, b.snap.maxHp))[0] ?? caster;
  };
  const strike = (ally: UnitView | null) => {
    if (struck >= beats || t >= dur) return;
    struck++;
    lastStrike = t;
    const to = ally?.alive ? ally : cur.alive ? cur : caster;
    const h = cur.height, H = h * size;
    const mx = pos.x + face * H * 0.32, my = pos.y - H * 0.12, q = to.center();
    if (v) {
      v.spawn(mx, pos.y, { frame: 'ring', ramp: v.ramp(ramp), size: H * 1.1, flat: 0.4, dur: 0.4, inten: 1, from: 0.3, to: 1.1, fadeAt: 0.3, layer: 'ground' });
      v.spawn(q.x, q.y, { frame: 'dot', ramp: v.ramp(ramp), size: to.height * 0.9, dur: 0.35, inten: 0.9, inten2: 0.6, from: 0.4, to: 1.15, grow: 0.3, fadeAt: 0.3, soft: 0.4, delay: 0.16 });
      v.embers(q.x, q.y + to.height * 0.2, { count: 4, ramp: v.ramp(ramp), speed: [60, 160], angle: -Math.PI / 2, spread: 1.4, gravity: -120, size: 26, inten: 1.1 });
    }
    puffs.push({ x: mx, y: my, t0: t, to });
    if (to !== cur && to.alive) { hopFrom = { ...pos }; hopT = 0; cur = to; }
  };
  rabbits.set(caster, { strike });
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) { if (rabbits.get(caster)?.strike === strike) rabbits.delete(caster); return false; }
    const h = cur.height, H = h * size;
    const spot = spotOf(cur.alive ? cur : caster);
    let f = 2, e = 0;
    if (t < land) {
      // Nhảy xuống theo cung từ chỗ trăng (khung giơ chày, hiện dần), đích là chỗ cạnh Hằng Nga.
      const u = clamp01(t / land);
      pos = { x: sky.x + (spot.x - sky.x) * u, y: sky.y + (spot.y - sky.y) * (u * u) - Math.sin(u * Math.PI) * h * 0.25 };
      e = 1 - expoOut(clamp01(t / (land * 0.5)));
    } else if (struck < beats || t - lastStrike < 0.45) {
      if (!landed) {
        landed = true;
        puff(stage, spot.x, spot.y - 4, 0xd8d4e4, 8, 1.1);
        if (v) v.spawn(spot.x, spot.y, { frame: 'ring', ramp: v.ramp(ramp), size: H * 1.7, flat: 0.4, dur: 0.6, inten: 0.75, from: 0.25, to: 1.2, fadeAt: 0.35, layer: 'ground', spin: 1.2 });
      }
      // Lab (không có nhịp sim): tự nện đúng giờ, trễ grace giây để nhịp sim tới trước thì không nện đôi.
      const due = Math.min(beats, Math.floor((t - land - grace) / beat + 1e-6) + 1);
      while (struck < due) strike(guess());
      // Nhảy sang người vừa được hồi: cung thấp 0,25 giây.
      if (hopFrom) {
        hopT += dt;
        const u = clamp01(hopT / 0.25);
        pos = { x: hopFrom.x + (spot.x - hopFrom.x) * u, y: hopFrom.y + (spot.y - hopFrom.y) * u - Math.sin(u * Math.PI) * h * 0.18 };
        if (u >= 1) hopFrom = null;
      } else pos = spot;
      // Khung: khung 4 (chày chạm cối) đúng lúc nện, 5 rồi 0 sau đó, nghỉ khung 0, giơ chày 1, 2, 3 trong swing trước nhịp kế.
      const since = lastStrike >= 0 ? t - lastStrike : Infinity;
      const next = land + struck * beat - t;
      if (since < swing * 2 / 6) f = 4 + Math.floor(since / (swing / 6));
      else if (struck < beats && next <= swing * 4 / 6) f = Math.min(3, Math.max(0, Math.floor((swing * 4 / 6 - next) / (swing / 6))));
      else f = 0;
    } else {
      // Nhún nhảy về trời và tan.
      const k = clamp01((t - lastStrike - 0.45) / out);
      pos = { x: spot.x - face * h * 0.2 * k, y: spot.y - h * 0.9 * easeOut(k) };
      f = 2;
      e = Math.pow(k, 1.2);
    }
    const { x, y } = pos;
    // Thỏ vẽ trên con rối (đứng lệch sau lưng người được hồi nên ít che), lớp mực dưới cho nền sáng.
    quad32(L.ink, L, `tm51_rab${f}`, x, y + 4, H * 1.04, 0, m32('ink', e, 1, 0.4, t), face, 0.5, 1);
    quad32(L.glow, L, `tm51_rab${f}`, x, y, H, 0, m32(ramp, e, 1.3, 1, t, 0.4), face, 0.5, 1);
    // Bột thuốc: bốc lên khỏi cối rồi trôi vào người được hồi.
    for (let i = puffs.length - 1; i >= 0; i--) {
      const q = puffs[i]!, u = (t - q.t0) / 0.55;
      if (u >= 1) { puffs.splice(i, 1); continue; }
      const c = q.to.center();
      const k = easeIn(clamp01((u - 0.25) / 0.75));
      const px = q.x + (c.x - q.x) * k, py = q.y - h * 0.35 * Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5) * (1 - k) + (c.y - q.y) * k;
      quad32(L.glow, L, 'tm51_powder', px, py, H * (0.42 - 0.18 * k), 0, m32(ramp, ero(u, 0.1, 0.65), 1.1, 1, t + i, 0.5));
    }
    return true;
  });
}

/**
 * Nhịp sim của Thỏ Ngọc (impact hng_tc_beat, BattleView diễn như nội tại tự phát): báo cho thỏ đang giã của Hằng Nga nện ngay vào
 * người sim vừa hồi. Đặt at allies (người được hồi). Không có thỏ (bỏ qua trận, tua) thì thôi, quầng hồi của timeline vẫn chạy.
 */
function hngBeat(_stage: FxStage, _ev: FxEvent, p: FxPoint, ctx: CastCtx) {
  rabbits.get(ctx.caster)?.strike(p.unit ?? ctx.allies[0] ?? null);
}

/**
 * Thân Công Báo, báo đen sau lưng: báo linh thể (tm51_pan0..3 cắt chung một hộp) trườn lên từ bóng sau lưng (khung rình, khung
 * vươn ngực, dưới con rối), rồi vồ tới mỗi mục tiêu (khung vươn vuốt, khung duỗi dài, trên con rối) chạm đúng mốc chạm, giữ
 * một nhịp rồi rút về tan khói. Màu tối: lớp mực đậm dưới, dải tm51_bao. Đặt at caster, t âm. params: max, size, ramp, hold,
 * stagger, lunge (giây vồ).
 */
function tcbPanther(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, at = Math.max(0.2, impactAt(ev)), hold = num(ev, 'hold', 0.25), back = 0.3, stag = num(ev, 'stagger', 0.06);
  const size = num(ev, 'size', 1.2), ramp = str(ev, 'ramp', 'tm51_bao'), lunge = Math.min(at * 0.6, num(ev, 'lunge', 0.24));
  const ts = ctx.targets.slice(0, num(ev, 'max', 1));
  const list = ts.length ? ts : [null];
  const face = c.facing >= 0 ? 1 : -1, v = stage.v2;
  const last = new Map<UnitView, { x: number; feet: number; h: number }>();
  const dur = at + stag * (list.length - 1) + hold + back;
  const hist: Array<Array<{ x: number; y: number; f: number }>> = list.map(() => []);
  let t = 0;
  const hit = new Set<number>();
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const h = c.height, H = h * size;
    list.forEach((u, j) => {
      const tt = t - j * stag, arrive = at;
      if (tt < -1e-6) return;
      if (u && (u.alive || !last.has(u))) { const b = bodyOf(u, 0); last.set(u, { x: b.x, feet: b.feet, h: u.height }); }
      const q = u ? last.get(u)! : { x: c.root.x + face * 300, feet: c.root.y, h };
      const home = { x: c.root.x + c.body.x - face * h * (0.42 + j * 0.12), y: c.root.y + c.body.y - h * (0.18 + j * 0.1) };
      // Điểm chân sau của báo lúc duỗi hết: vuốt tới trước mặt mục tiêu.
      const reachX = q.x - face * (H * 1.25 + q.h * 0.2), reachY = q.feet - q.h * 0.1;
      let x = home.x, y = home.y, f = 0, e = 0, lay: 'ground' | 'glow' = 'ground', sx = 1;
      const l0 = arrive - lunge;
      if (tt < l0) {
        const k = tt / l0;
        f = k < 0.45 ? 0 : 1;
        e = 1 - expoOut(clamp01(k / 0.5));
        y = home.y + h * 0.2 * (1 - expoOut(clamp01(k / 0.6)));
      } else if (tt < arrive + hold) {
        const k = clamp01((tt - l0) / lunge), w = easeIn(k);
        f = k < 0.5 ? 2 : 3; lay = 'glow';
        x = home.x + (reachX - home.x) * w; y = home.y + (reachY - home.y) * w - Math.sin(k * Math.PI) * h * 0.15;
        sx = 1 + 0.25 * Math.sin(k * Math.PI);
        if (k >= 1 && !hit.has(j)) {
          hit.add(j);
          if (v && u) {
            const cc = bodyOf(u, 0.5);
            v.spawn(cc.x, cc.y, { frame: 'dot', ramp: v.ramp(ramp), size: q.h * 0.9, dur: 0.25, inten: 1.2, inten2: 0.7, from: 0.4, to: 1.2, grow: 0.3, fadeAt: 0.25, soft: 0.4 });
          }
          if (u) puff(stage, q.x, q.feet - 6, 0x3a2a34, 5, 1);
        }
      } else {
        const k = clamp01((tt - arrive - hold) / back);
        f = 3; lay = 'glow';
        x = reachX - face * H * 0.6 * easeOut(k); y = reachY;
        e = Math.pow(k, 1.1);
      }
      const hs = hist[j]!;
      hs.push({ x, y, f });
      if (hs.length > 7) hs.shift();
      if (lay === 'glow') for (const g of [6, 3]) {
        const o = hs[hs.length - 1 - g];
        if (o) quad32(L.glow, L, `tm51_pan${o.f}`, o.x, o.y, H, 0, m32(ramp, Math.max(e, 0.35 + g * 0.05), 0.8, 0.5, t, 0.8), face * sx, 0.3, 1);
      }
      // Báo đen: lớp mực đậm (hai lớp) làm thân tối, lớp sáng dải tm51_bao chỉ viền khói và mắt.
      quad32(L.ink, L, `tm51_pan${f}`, x, y + 6, H * 1.08, 0, m32('ink', e, 1, 0.9, t), face * sx, 0.3, 1);
      quad32(L.ink, L, `tm51_pan${f}`, x, y, H, 0, m32('ink', e, 1, 0.7, t + 0.5), face * sx, 0.3, 1);
      quad32(lay === 'glow' ? L.glow : L.ground, L, `tm51_pan${f}`, x, y, H, 0, m32(ramp, e, 1.05, 1, t + j, 0.7), face * sx, 0.3, 1);
    });
    return true;
  });
}

/**
 * Thân Công Báo, huy hiệu hạng (tm51_badge): bật lên trên đầu người ra chiêu (nảy), lắc lư, chớp sáng ở mốc chạm, bốn sao Kim
 * nhỏ quay quanh, tan ở cuối. Đặt at caster, t âm. params: size (phần chiều cao), hold, ramp, dy (phần chiều cao trên đầu).
 */
function tcbBadge(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, at = Math.max(0.12, impactAt(ev)), hold = num(ev, 'hold', 1.0), dur = at + hold;
  const size = num(ev, 'size', 0.7), ramp = str(ev, 'ramp', 'tm51_kim'), dyK = num(ev, 'dy', 1.35);
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const h = c.height, b = bodyOf(c, 0);
    const k = pop(t / (at * 0.8)), flare = t > at ? Math.exp(-(t - at) * 5) : 0;
    const x = b.x, y = b.feet - h * dyK - h * 0.1 * expoOut(clamp01(t / at)) + Math.sin(t * 4) * 4;
    const e = ero(t / dur, 0.15, 0.75), S = h * size * k * (1 + 0.1 * flare);
    quad32(L.ink, L, 'tm51_badge', x, y + 4, S * 1.05, 0, m32('ink', e, 1, 0.25, t));
    quad32(L.glow, L, 'tm51_badge', x, y, S, Math.sin(t * 3) * 0.08, m32(ramp, e, 1.15 + flare * 0.6, 1, t, 0.3));
    for (let i = 0; i < 4; i++) {
      const a = t * 2.4 + (i * Math.PI) / 2;
      quad32(L.glow, L, 'tm51_star', x + Math.cos(a) * S * 0.7, y + Math.sin(a) * S * 0.28, S * (0.22 + 0.06 * Math.sin(t * 9 + i)), a, m32(ramp, e, 1.3, 1, t + i, 0.2));
    }
    return true;
  });
}

/**
 * Thái Bạch Kim Tinh, cuộn thư mời (tm51_scroll): hiện trên đầu, mở cuộn từ giữa ra hai bên, giữ, cuộn lại rồi tan. Đặt at
 * caster, t âm. params: size (bề ngang, phần chiều cao người), hold, ramp, dy.
 */
function tbkScroll(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, open = Math.max(0.12, impactAt(ev) * 0.6), hold = num(ev, 'hold', 0.8), dur = impactAt(ev) + hold;
  const size = num(ev, 'size', 1.1), ramp = str(ev, 'ramp', 'tm51_thu'), dyK = num(ev, 'dy', 1.4);
  let t = 0;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= dur) return false;
    const r = L.tex.frames.tm51_scroll;
    if (!r) return true;
    const h = c.height, b = bodyOf(c, 0), W = h * size, Hh = (W * r.h) / r.w;
    const unroll = t < open ? 0.12 + 0.88 * expoOut(t / open) : t > dur - 0.25 ? 0.12 + 0.88 * (1 - easeIn((t - (dur - 0.25)) / 0.25)) : 1;
    const x = b.x - c.facing * h * 0.1, y = b.feet - h * dyK + Math.sin(t * 3) * 3;
    const e = ero(t / dur, 0.08, 0.85);
    L.ink.quad(r, x, y + 4, W * unroll * 1.03, Hh * 1.05, 0, m32('ink', e, 1, 0.25, t));
    L.glow.quad(r, x, y, W * unroll, Hh, 0, m32(ramp, e, 1.15, 1, t, 0.25));
    return true;
  });
}

/**
 * Thái Bạch Kim Tinh, thư mời bay: lúc lấy đà các phong thư có cánh giấy (tm51_env0..2 lật khung theo thời gian) bay ra từ
 * cuộn thư trên đầu, lượn vòng quanh ông; tới mốc chạm (BattleView điền ctx.allies) mỗi đồng minh nhận một phong bay vồng
 * tới, chạm thì bung dấu son sáng (vòng, đốm) và tan. Đặt at caster, t âm. params: size (px), ramp, arc (phần chiều cao),
 * fly (giây bay tới người nhận), count (số phong lượn lúc chờ), fps.
 */
function tbkLetters(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx) {
  const c = ctx.caster, wait = Math.max(0.1, impactAt(ev)), size = num(ev, 'size', 64), ramp = str(ev, 'ramp', 'tm51_thu');
  const arcK = num(ev, 'arc', 0.7), fly = num(ev, 'fly', 0.32), fps = num(ev, 'fps', 14), n0 = num(ev, 'count', 4), v = stage.v2;
  const dyK = num(ev, 'dy', 0.95);
  type Env = { x: number; y: number; ph: number; to: UnitView | null; sx: number; sy: number; t0: number; done: boolean };
  const env: Env[] = Array.from({ length: n0 }, (_, i) => ({ x: 0, y: 0, ph: (i / n0) * Math.PI * 2, to: null, sx: 0, sy: 0, t0: 0, done: false }));
  let t = 0, sent = false, end = wait + fly + 0.6;
  draw32(stage, (dt, L) => {
    t += dt;
    if (t >= end) return false;
    const h = c.height, b = bodyOf(c, 0), cx = b.x - c.facing * h * 0.1, cy = b.feet - h * dyK;
    if (!sent && t >= wait) {
      sent = true;
      const list = (ctx.allies.length ? ctx.allies : [c]).slice(0, 5);
      while (env.length < list.length) env.push({ x: cx, y: cy, ph: Math.random() * 6, to: null, sx: 0, sy: 0, t0: 0, done: false });
      env.forEach((e, i) => { e.to = list[i] ?? null; e.sx = e.x; e.sy = e.y; e.t0 = t + i * 0.03; if (!e.to) e.done = true; });
      end = t + fly + 0.03 * list.length + 0.3;
    }
    env.forEach((e, i) => {
      const f = Math.floor((t + i * 0.05) * fps) % 3;
      if (!sent || t < e.t0) {
        // Lượn vòng quanh cuộn thư: bay ra từ giữa, vòng elip, nhấp nhô.
        const k = expoOut(clamp01(t / (wait * 0.6)));
        const a = e.ph + t * 3.2;
        e.x = cx + Math.cos(a) * h * 0.6 * k; e.y = cy + Math.sin(a) * h * 0.22 * k + Math.sin(t * 9 + i) * 4;
        const dir = -Math.sin(a) >= 0 ? 1 : -1;
        const ap = 1 - expoOut(clamp01(t / 0.12));
        quad32(L.ink, L, `tm51_env${f}`, e.x, e.y + 3, size * 1.06, 0, m32('ink', ap, 1, 0.2, t), dir);
        quad32(L.glow, L, `tm51_env${f}`, e.x, e.y, size, 0, m32(ramp, ap, 1.15, 1, t + i, 0.4), dir);
        return;
      }
      if (!e.to) return;
      const q = bodyOf(e.to, 0.55), tt = t - e.t0, u = clamp01(tt / fly), w = 1 - (1 - u) * (1 - u);
      if (u >= 1) {
        if (!e.done) {
          e.done = true;
          if (v) {
            v.spawn(q.x, q.y, { frame: 'dot', ramp: v.ramp(ramp), size: e.to.height * 0.75, dur: 0.3, inten: 1.2, inten2: 0.6, from: 0.4, to: 1.2, grow: 0.3, fadeAt: 0.3, soft: 0.4 });
            v.spawn(q.x, q.feet, { frame: 'ring', ramp: v.ramp(ramp), size: e.to.height * 1.2, flat: 0.4, dur: 0.45, inten: 1, from: 0.3, to: 1.1, fadeAt: 0.35, layer: 'ground' });
          }
        }
        const k = clamp01((tt - fly) / 0.22);
        quad32(L.glow, L, 'tm51_env1', q.x, q.y - k * 30, size * (1 + 0.4 * k), 0, m32(ramp, k, 1.2, 1, t + i, 0.3), q.x >= e.sx ? 1 : -1);
        return;
      }
      const x = e.sx + (q.x - e.sx) * w, y = e.sy + (q.y - e.sy) * w - Math.sin(u * Math.PI) * h * arcK;
      const dir = q.x >= e.sx ? 1 : -1, tilt = Math.cos(u * Math.PI) * -0.35 * dir;
      quad32(L.ink, L, `tm51_env${f}`, x, y + 3, size * 1.06, tilt, m32('ink', 0, 1, 0.22, t), dir);
      quad32(L.glow, L, `tm51_env${f}`, x, y, size, tilt, m32(ramp, 0, 1.2, 1, t + i, 0.4), dir);
    });
    return true;
  });
}

export const THANMA_FX: Record<string, CustomFx> = {
  // Hằng Nga, Thân Công Báo, Thái Bạch Kim Tinh.
  x_hang_nga_shot: fly51,
  x_hang_nga_glyph: glyph32,
  x_hang_nga_moon: hngMoon,
  x_hang_nga_rays: hngRays,
  x_hang_nga_petals: hngPetals,
  x_hang_nga_rabbit: hngRabbit,
  x_hang_nga_beat: hngBeat,
  x_hang_nga_tether: v2Tether,
  x_than_cong_bao_glyph: glyph32,
  x_than_cong_bao_panther: tcbPanther,
  x_than_cong_bao_badge: tcbBadge,
  x_than_cong_bao_tether: v2Tether,
  x_than_cong_bao_stream: v2Stream,
  x_thai_bach_kim_tinh_shot: fly51,
  x_thai_bach_kim_tinh_glyph: glyph32,
  x_thai_bach_kim_tinh_scroll: tbkScroll,
  x_thai_bach_kim_tinh_letters: tbkLetters,
  // Siêu Việt phe Thần Ma (timelineV2).
  x_ton_ngo_khong_hoops: tnkHoops,
  x_ton_ngo_khong_glyph32: glyph32,
  x_ton_ngo_khong_tether: v2Tether,
  x_na_tra_feetwheels: ntraFeetWheels,
  x_na_tra_bigwheel: ntraBigWheel,
  x_nhi_lang_than_hound: nltHound,
  x_bach_cot_tinh_selfie: bctSelfie,
  x_bach_cot_tinh_iris: bctIris,
  x_bach_cot_tinh_tether2: v2Tether,
  x_khuong_tu_nha_hook: ktnHook,
  x_khuong_tu_nha_splash: crown32,
  x_khuong_tu_nha_stream: v2Stream,
  x_dat_ky_baolac: dkyBaoLac,
  x_dat_ky_fall: v2Fall,
  x_luc_nhi_mi_hau_print: lnhPrint,
  x_luc_nhi_mi_hau_shadows: lnhShadows,
  x_dat_ky_tails: (s, ev, p, ctx) => (ev.params?.phase === 'lash' ? dkyTailsLash(s, ev, p, ctx) : dkyTailsFan(s, ev, p, ctx)),
  x_dat_ky_glyph: glyph32,
  x_dat_ky_pillar: dkyPillar,
  x_dat_ky_stream: v2Stream,
  x_luc_nhi_mi_hau_copier: lnhCopier,
  x_luc_nhi_mi_hau_scan: lnhScan,
  x_luc_nhi_mi_hau_stamp: lnhStamp,
  x_luc_nhi_mi_hau_twin: lnhTwin,
  x_luc_nhi_mi_hau_glyph: glyph32,
  x_luc_nhi_mi_hau_tether: v2Tether,
  x_thiet_phien_cong_chua_fan: tpcFan,
  x_thiet_phien_cong_chua_gale: tpcGale,
  x_thiet_phien_cong_chua_whirl: tpcWhirl,
  x_thiet_phien_cong_chua_glyph: glyph32,
  x_na_tra_wheels: naTraWheels,
  x_na_tra_ring: naTraRing,
  x_na_tra_sash: naTraSash,
  x_na_tra_lotus: naTraLotus,
  x_ton_ngo_khong_clones: tnkClones,
  x_nhi_lang_than_eye: nltEye,
  x_nhi_lang_than_dog: nltDog,
  x_nguu_ma_vuong_bull: nmvBull,
  x_bach_long_ma_horse: blmHorse,
  x_bach_cot_tinh_mask: bctMask,
  x_bach_cot_tinh_claw: bctClaw,
  x_thai_thuong_lao_quan_furnace: ttlqFurnace,
  x_thai_thuong_lao_quan_pills: ttlqPills,
  x_hong_hai_nhi_breath: hhnBreath,
  x_khuong_tu_nha_list: ktnList,
  x_sa_tang_luggage: saTangLuggage,
  x_tho_dia_signs: thoDiaSigns,
  x_ton_ngo_khong_bind: tnkBind,
  x_na_tra_trail: naTraTrail,
  x_nhi_lang_than_patrol: nltPatrol,
  x_bach_cot_tinh_filter: bctFilter,
  x_khuong_tu_nha_line: ktnLine,
  // VFX v2: luồng, tia nối, vật rơi (timelineV2 của tuyệt kỹ).
  x_duong_tang_chant: v2Stream,
  x_duong_tang_tether: v2Tether,
  x_tru_bat_gioi_stream: v2Stream,
  x_ton_ngo_khong_fall: v2Fall,
  x_ton_ngo_khong_stream: v2Stream,
  x_na_tra_stream: v2Stream,
  x_na_tra_tether: v2Tether,
  x_nhi_lang_than_beam: v2Tether,
  x_nhi_lang_than_stream: v2Stream,
  x_bach_cot_tinh_skulls: v2Stream,
  x_bach_cot_tinh_tether: v2Tether,
  x_khuong_tu_nha_talismans: v2Stream,
  x_khuong_tu_nha_fall: v2Fall,
  x_hong_hai_nhi_flame: v2Stream,
  x_hong_hai_nhi_tether: v2Tether,
  x_nguu_ma_vuong_stream: v2Stream,
  x_thai_thuong_lao_quan_fall: v2Fall,
  x_thai_thuong_lao_quan_stream: v2Stream,
  x_duong_tang_glyph: v2Glyph,
  x_tru_bat_gioi_glyph: v2Glyph,
  x_ton_ngo_khong_glyph: v2Glyph,
  x_na_tra_glyph: v2Glyph,
  x_nhi_lang_than_glyph: v2Glyph,
  x_bach_cot_tinh_glyph: v2Glyph,
  x_khuong_tu_nha_glyph: v2Glyph,
  x_hong_hai_nhi_glyph: v2Glyph,
  x_nguu_ma_vuong_glyph: v2Glyph,
  x_thai_thuong_lao_quan_glyph: v2Glyph
};
