// Hiệu ứng riêng (fx x_<heroId>_<tên>) của tướng phe Đất Việt, do task VFX phe này viết. Mỗi hàm chạy một lần cho mỗi điểm đặt
// của sự kiện; cần chạy theo thời gian thì dùng stage.addUpdater. Ảnh sinh vật hay vật thể lớn phải là art.
// Art của phe ở public/vfx/<heroId>_*.webp (cắt bằng art/vfx/<heroId>/build.py), nạp lười lần đầu module được import; ảnh chưa
// nạp xong hoặc thiếu thì vẽ tạm bằng Graphics để trận vẫn đọc được. Mỗi lần gọi chỉ tạo vài Sprite, hủy khi xong.
// Bảng tướng, chiêu, hiệu ứng
import { BitmapText, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { FxPoint, FxStage, CastCtx } from '../FxStage';
import type { UnitView } from '../../UnitView';
import { vfx } from '../atlas';
import type { CustomFx } from './types';
import type { FxEvent } from '../types';
import { expoOut, V2Fx } from '../material/V2Fx';
import { mat } from '../material/VfxBatch';
import { registerRamp, rampV } from '../material/ramps';
import { texPack } from '../packs';
import { dragonSkinTex } from '../Dragon';
// Ông Táo ở file riêng, atlas riêng public/vfx/p51/ong_tao/.
import { ONG_TAO_FX } from './heroes/ong_tao';

// Art

const ART = [
  'son_tinh_mountain', 'tam_bird_up', 'tam_bird_down', 'tam_thi', 'thuy_tinh_serpent', 'thach_sanh_lute',
  'mai_an_tiem_melon', 'mai_an_tiem_slice', 'lang_lieu_banh_chung', 'lang_lieu_banh_giay', 'coc_kien_troi_cloud', 'so_dua_shell',
  // Chiêu Siêu Việt: art/vfx/transcend_b/build.py.
  'transcend_b/thanh_giong_horse', 'transcend_b/son_tinh_elephant', 'transcend_b/tam_shoe'
] as const;
type ArtName = (typeof ART)[number];
const art = new Map<ArtName, Texture>();
// Mỗi ảnh một gói (vfx/packs.ts, chủ ở packOwners.ts): nạp trước trận có tướng dùng nó, không nạp lúc mở game, trả khi lâu
// không dùng. Thiếu ảnh thì vẽ tạm bằng Graphics.
for (const n of ART) texPack(`/vfx/${n}`, t => { if (t) art.set(n, t); else art.delete(n); });

/** Sprite art (neo giữa đáy hoặc giữa), cao đúng h px; chưa có art thì dùng hình vẽ tạm. */
function artSprite(name: ArtName, h: number, fallback: () => Graphics, anchorY = 0.5): Container {
  const t = art.get(name);
  if (t) {
    const s = new Sprite(t);
    s.anchor.set(0.5, anchorY);
    s.scale.set(h / t.height);
    return s;
  }
  const g = fallback();
  const b = g.getLocalBounds();
  g.position.set(-(b.x + b.width / 2), -(b.y + b.height * anchorY));
  const c = new Container();
  c.addChild(g);
  c.scale.set(h / Math.max(1, b.height));
  return c;
}

// Tiện ích

const DEG = Math.PI / 180;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (u: number) => 1 - (1 - u) * (1 - u);
const backOut = (u: number) => { const c = 1.7; const v = u - 1; return 1 + (c + 1) * v * v * v + c * v * v; };

/** Chạy fn(t, u) mỗi khung trong dur giây (u = t / dur), rồi gỡ các view. */
function timed(stage: FxStage, dur: number, views: Container[], fn: (t: number, u: number) => void) {
  let t = 0;
  fn(0, 0);
  stage.addUpdater(dt => {
    t += dt;
    fn(Math.min(t, dur), clamp01(t / dur));
    return t < dur;
  }, () => { for (const v of views) v.destroy({ children: true }); });
}

function centroid(units: UnitView[]) {
  let x = 0, y = 0;
  for (const u of units) { const c = u.center(); x += c.x; y += c.y; }
  return { x: x / units.length, y: y / units.length };
}

/** Tâm cụm mục tiêu, chưa có mục tiêu thì trước mặt người ra chiêu. */
function aimPoint(ctx: CastCtx) {
  if (ctx.targets.length) return centroid(ctx.targets);
  const c = ctx.caster.center();
  return { x: c.x + 260 * ctx.caster.facing, y: c.y };
}

/** Vật bay vồng từ (x0, y0) tới (x1, y1) cao h, quay spin vòng. */
function arcPos(x0: number, y0: number, x1: number, y1: number, h: number, u: number) {
  return { x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * h };
}

function heart(color: number, s: number) {
  const g = new Graphics();
  g.moveTo(0, 6 * s).bezierCurveTo(-14 * s, -4 * s, -6 * s, -14 * s, 0, -6 * s).bezierCurveTo(6 * s, -14 * s, 14 * s, -4 * s, 0, 6 * s)
    .fill(color).stroke({ color: 0x1a0d14, width: 2 });
  return g;
}

/**
 * Vật xoay vòng trên đầu một đơn vị (choáng, mê, nghĩ không ra): elip dẹt, vật phía sau nhỏ và mờ hơn, bám theo đơn vị nếu nó
 * bị hất đi. make(i) tạo từng vật.
 */
function orbit(stage: FxStage, p: FxPoint, dur: number, count: number, layer: Container, make: (i: number) => Container) {
  const items: Container[] = [];
  for (let i = 0; i < count; i++) { const v = make(i); layer.addChild(v); items.push(v); }
  const unit = p.unit;
  const base = unit ? unit.center() : { x: p.x, y: p.y };
  const ox = p.x - base.x, oy = p.y - base.y;
  timed(stage, dur, items, (t, u) => {
    const c = unit ? unit.center() : base;
    const fade = u < 0.1 ? u / 0.1 : u > 0.82 ? (1 - u) / 0.18 : 1;
    for (let i = 0; i < count; i++) {
      const a = t * 5.2 + (i / count) * Math.PI * 2;
      const depth = (Math.sin(a) + 1) / 2;
      const v = items[i]!;
      v.position.set(c.x + ox + Math.cos(a) * 36, c.y + oy + Math.sin(a) * 11);
      v.scale.set(0.75 + depth * 0.4);
      v.alpha = fade * (0.55 + depth * 0.45);
    }
  });
}

// Hình vẽ tạm khi chưa có art

const OUT = 0x14101a;
const g0 = () => new Graphics();
const fbMountain = () => g0().poly([-120, 0, -40, -170, 0, -130, 50, -200, 130, 0]).fill(0x6f8f4a).stroke({ color: OUT, width: 6 })
  .poly([30, -170, 50, -200, 70, -165]).fill(0xeaf4ff);
const fbBird = () => g0().ellipse(0, 0, 34, 18).fill(0xffd84a).stroke({ color: OUT, width: 4 })
  .poly([-10, -6, -40, -40, 10, -10]).fill(0xffe680).stroke({ color: OUT, width: 3 }).poly([32, -4, 48, 0, 32, 4]).fill(0xff8a3a);
const fbThi = () => g0().circle(0, 0, 22).fill(0xffb21e).stroke({ color: OUT, width: 4 }).rect(-4, -30, 8, 10).fill(0x4f7a2a);
const fbSerpent = () => g0().poly([-50, 0, -30, -120, 10, -220, 70, -240, 60, -200, 20, -160, 10, 0]).fill(0x3fb0ff).stroke({ color: OUT, width: 6 });
const fbLute = () => g0().roundRect(-10, -120, 20, 120, 6).fill(0x8a5a2b).stroke({ color: OUT, width: 4 }).circle(0, 20, 40).fill(0xc58a3c).stroke({ color: OUT, width: 5 });
const fbMelon = () => g0().ellipse(0, 0, 60, 46).fill(0x2f9a3a).stroke({ color: OUT, width: 6 });
const fbSlice = () => g0().poly([-30, -10, 30, -10, 0, 30]).fill(0xff4a4a).stroke({ color: 0x2f9a3a, width: 6 });
const fbChung = () => g0().rect(-30, -30, 60, 60).fill(0x4f8f2a).stroke({ color: OUT, width: 5 });
const fbGiay = () => g0().circle(0, 0, 30).fill(0xf6f2e6).stroke({ color: OUT, width: 5 });
const fbCloud = () => g0().ellipse(0, 0, 130, 50).fill(0x5a6274).stroke({ color: OUT, width: 6 });
const fbShell = () => g0().circle(0, 0, 50).fill(0x7a5236).stroke({ color: OUT, width: 6 });
const fbHorse = () => g0().ellipse(0, -70, 90, 34).fill(0x5a6270).stroke({ color: OUT, width: 6 })
  .poly([60, -90, 110, -130, 130, -110, 90, -70]).fill(0x5a6270).stroke({ color: OUT, width: 5 });
const fbElephant = () => g0().ellipse(0, -90, 110, 70).fill(0x8a7c70).stroke({ color: OUT, width: 6 })
  .rect(-80, -40, 30, 40).fill(0x8a7c70).rect(50, -40, 30, 40).fill(0x8a7c70);
const fbShoe = () => g0().poly([-50, 0, -50, -24, 30, -24, 56, -40, 50, 0]).fill(0x9a4038).stroke({ color: OUT, width: 4 });

// Chiêu Siêu Việt

/** Cung vàng vẽ bằng canvas một lần: thân cong dựng đứng (dây ở bên trái), viền mực. Trắng ngà để tint. */
let bowTex: Texture | null = null;
function bowTexture() {
  if (bowTex) return bowTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 220;
  const g = c.getContext('2d')!;
  g.lineCap = 'round';
  for (const [col, w] of [['#14101a', 15], ['#c9a35e', 8], ['#e8d3a0', 3]] as const) {
    g.strokeStyle = col; g.lineWidth = w;
    g.beginPath(); g.moveTo(12, 10); g.quadraticCurveTo(70, 110, 12, 210); g.stroke();
  }
  g.fillStyle = '#7a3a2a'; g.strokeStyle = '#14101a'; g.lineWidth = 3;
  g.beginPath(); g.roundRect(30, 96, 16, 28, 4); g.fill(); g.stroke();
  bowTex = Texture.from(c);
  return bowTex;
}

/** Thạch Sanh, Bắn Đại Bàng: cung vàng hiện ở nắm tay, dây kéo căng theo params.pull giây rồi bật về. params.dur, params.pull. */
const thsBow: CustomFx = (stage, ev, _p, ctx) => {
  const c = ctx.caster, face = c.facing;
  const dur = Number(ev.params?.dur ?? 0.75), pull = Number(ev.params?.pull ?? 0.34);
  const s = new Sprite(bowTexture());
  s.anchor.set(0.3, 0.5);
  const str = new Graphics();
  stage.over.addChild(str, s);
  const h = c.height * 0.85, k = h / 220;
  timed(stage, dur, [s, str], (t, u) => {
    const hp = c.hand();
    const fade = t < 0.06 ? t / 0.06 : u > 0.8 ? (1 - u) / 0.2 : 1;
    s.position.set(hp.x, hp.y);
    s.scale.set(k * face, k);
    s.alpha = fade;
    const top = { x: hp.x + (12 - 19) * k * face, y: hp.y - 100 * k }, bot = { x: top.x, y: hp.y + 100 * k };
    // dây: kéo dần về sau tới lúc buông, buông thì rung hai nhịp rồi thẳng
    const draw = t < pull ? easeOut(t / pull) : Math.max(0, Math.cos((t - pull) * 60) * Math.exp(-(t - pull) * 18)) * 0.25;
    const mx = top.x - face * h * 0.45 * draw;
    str.clear().moveTo(top.x, top.y).lineTo(mx, hp.y).lineTo(bot.x, bot.y).stroke({ color: 0xf2e6c8, width: 2.5, alpha: fade });
  });
};

/** Thánh Gióng, Ngựa Sắt Phun Lửa: ngựa sắt (art) phi từ sau lưng người ra chiêu qua cụm mục tiêu, tới tâm cụm sau
 *  params.arrive giây (đặt bằng khoảng từ mốc gọi tới mốc chạm), phun lửa về trước suốt đường chạy, vụt ra xa rồi mờ.
 *  params.dur (tổng giây), params.height (cao ngựa so với chiều cao tướng). */
const tgHorse: CustomFx = (stage, ev, _p, ctx, color) => {
  const c = ctx.caster, face = c.facing;
  const arrive = Number(ev.params?.arrive ?? 0.22), dur = Number(ev.params?.dur ?? 0.62);
  const h = c.height * Number(ev.params?.height ?? 1.05);
  const horse = artSprite('transcend_b/thanh_giong_horse', h, fbHorse, 0.92);
  const dust = new Sprite(vfx('glow'));
  dust.anchor.set(0.5); dust.tint = color; dust.blendMode = 'add';
  stage.glow.addChild(dust);
  stage.over.addChild(horse);
  const aim = aimPoint(ctx);
  const x0 = c.root.x - face * 240, y0 = c.root.y;
  const tx = aim.x, ty = ctx.targets.length ? ctx.targets.reduce((a, u) => a + u.root.y, 0) / ctx.targets.length : c.root.y;
  const vx = (tx - x0) / arrive, vy = (ty - y0) / arrive;
  const base = horse.scale.x;
  let puffs = 0;
  timed(stage, dur, [horse, dust], (t, u) => {
    const x = x0 + vx * t, y = y0 + Math.min(t, arrive * 1.6) * vy;
    const gallop = Math.abs(Math.sin(t * 26)) * h * 0.08;
    const fade = t < 0.06 ? t / 0.06 : u > 0.75 ? (1 - u) / 0.25 : 1;
    horse.position.set(x, y - gallop);
    horse.scale.set(base * face, base);
    horse.rotation = face * Math.sin(t * 26) * 0.06;
    horse.alpha = fade;
    dust.position.set(x + face * h * 0.55, y - h * 0.62);
    dust.scale.set(1.3); dust.alpha = 0.22 * fade;
    if (t > puffs * 0.035 && u < 0.8) {
      puffs++;
      // lửa phun từ miệng ngựa ra trước, bụi và than rơi dưới vó
      stage.sparks.burst(x + face * h * 0.62, y - h * 0.62, {
        count: 3, color: 0xffd9a0, color2: color, frame: 'fire', speed: [260, 480], life: [0.18, 0.32],
        angle: face > 0 ? 0.25 : Math.PI - 0.25, spread: 0.5, gravity: -120, size: 0.7, size2: 0.25, priority: 0
      });
      stage.dust.burst(x - face * h * 0.3, y, {
        count: 2, color: 0x9a8a78, frame: 'dust', speed: [40, 120], life: [0.3, 0.5], angle: -Math.PI / 2, spread: 2,
        gravity: -30, drag: 3, size: 0.5, size2: 1.4, alpha: 0.55, priority: 0
      });
    }
  });
};

/** Sơn Tinh, Bốc Đồi Đắp Đê: voi chín ngà (art) hiện sau lưng, chồm lên rồi dậm xuống sau params.stomp giây, đất cuộn
 *  thành dải đê chạy tới cụm mục tiêu. params.dur, params.stomp, params.height. */
const stElephant: CustomFx = (stage, ev, _p, ctx, color) => {
  const c = ctx.caster, face = c.facing;
  const stomp = Number(ev.params?.stomp ?? 0.34), dur = Number(ev.params?.dur ?? 0.95);
  const h = c.height * Number(ev.params?.height ?? 1.25);
  const el = artSprite('transcend_b/son_tinh_elephant', h, fbElephant, 0.97);
  stage.over.addChild(el);
  const x = c.root.x - face * c.height * 0.55, y = c.root.y - 6;
  const base = el.scale.x;
  const aim = aimPoint(ctx);
  let rolled = 0;
  timed(stage, dur, [el], (t, u) => {
    const grow = easeOut(clamp01(t / 0.14));
    const fade = u > 0.78 ? (1 - u) / 0.22 : 1;
    let rot = 0, sq = 1;
    if (t < stomp) rot = -0.2 * easeOut(clamp01((t - 0.06) / (stomp - 0.06)));
    else { const v = clamp01((t - stomp) / 0.08); rot = -0.2 * (1 - v) + 0.04 * v; sq = 1 - 0.08 * Math.sin(clamp01((t - stomp) / 0.18) * Math.PI); }
    el.position.set(x, y);
    el.rotation = rot * face;
    el.scale.set(base * face * (0.7 + 0.3 * grow) * (2 - sq), base * (0.7 + 0.3 * grow) * sq);
    el.alpha = grow * fade;
    // sau cú dậm: đất đá cuộn dọc đường tới cụm mục tiêu trong 0,22 giây
    if (t >= stomp && rolled < 6 && t - stomp > rolled * 0.04) {
      const f = (rolled + 1) / 6;
      const px = c.root.x + (aim.x - c.root.x) * f, py = c.root.y + ((ctx.targets[0]?.root.y ?? c.root.y) - c.root.y) * f;
      rolled++;
      stage.dust.burst(px, py, {
        count: 3, color: 0x8d7a5e, frame: 'dust', speed: [60, 180], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 1.6,
        gravity: -40, drag: 3, size: 0.8, size2: 2, alpha: 0.7, priority: 0
      });
      stage.dust.burst(px, py - 10, {
        count: 2, color: 0xffffff, frame: 'rock2', speed: [220, 420], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 0.9,
        gravity: 1700, spin: [5, 12], size: 0.7, size2: 0.7, floor: py + 4, priority: 0
      });
      stage.ring(px, py, color, 0.2, 0.9, 0.35, 0.35);
    }
  });
};

/** Tấm, Chiếc Hài Cung Phi: chiếc hài thêu (art) rơi xoay từ trời xuống điểm đặt sau params.fall giây, nảy một nhịp, lấp
 *  lánh rồi mờ. params.fall, params.dur, params.size (bề ngang so với chiều cao tướng). */
const tamShoe: CustomFx = (stage, ev, p, ctx, color) => {
  const fall = Number(ev.params?.fall ?? 0.24), dur = Number(ev.params?.dur ?? 0.9);
  const w = ctx.caster.height * Number(ev.params?.size ?? 0.55);
  const s = artSprite('transcend_b/tam_shoe', w * 0.5, fbShoe, 0.9);
  const glow = new Sprite(vfx('glow'));
  glow.anchor.set(0.5); glow.tint = color; glow.blendMode = 'add';
  stage.glow.addChild(glow);
  stage.over.addChild(s);
  const base = s.scale.x, face = ctx.caster.facing;
  let landed = false;
  timed(stage, dur, [s, glow], (t, u) => {
    let y: number, rot: number;
    if (t < fall) { const f = t / fall; y = p.feet - 420 * (1 - f * f); rot = (1 - f) * 5; }
    else { const f = clamp01((t - fall) / 0.22); y = p.feet - Math.sin(f * Math.PI) * 30; rot = 0; }
    if (!landed && t >= fall) {
      landed = true;
      stage.sparks.burst(p.x, p.feet - 20, { count: 8, color: 0xfff2c8, color2: color, frame: 'star', speed: [80, 220], life: [0.3, 0.5], gravity: -60, size: 0.5, size2: 0.1, priority: 1 });
    }
    const fade = u > 0.8 ? (1 - u) / 0.2 : 1;
    s.position.set(p.x, y);
    s.rotation = rot * face;
    s.scale.set(base * face, base);
    s.alpha = fade;
    glow.position.set(p.x, y - w * 0.12);
    glow.scale.set(1.1); glow.alpha = (t < fall ? 0.15 : 0.32) * fade;
  });
};

// VFX v2 (bước V3 phe Đất Việt)
// Engine chưa có stream và tether, nên phe tự vẽ ở đây bằng V2Fx: dải nối vẽ vào VfxBatch qua móc pre của
// V2Fx (nối chuỗi với móc có sẵn, không ghi đè), vật bay dọc đường cong là phần tử V2Fx được dời mỗi khung bằng addUpdater.
// Mọi thứ nằm trong ba lớp VfxBatch có sẵn nên không thêm draw call.

// Dải màu riêng, mốc 0 đen, đã hạ bão hòa.
registerRamp('dv_trang', [[0, 0x000000], [0.2, 0x10221a], [0.45, 0x3f7658], [0.7, 0x9cc8a0], [0.88, 0xdcefd4], [1, 0xfbfff6]]);
registerRamp('dv_tre', [[0, 0x000000], [0.2, 0x10220a], [0.45, 0x386a18], [0.68, 0x76a43a], [0.86, 0xc4d888], [1, 0xf6fae0]]);
registerRamp('dv_nui', [[0, 0x000000], [0.22, 0x1a1c0c], [0.46, 0x4e5a24], [0.7, 0x8c9a52], [0.88, 0xd2d6a6], [1, 0xfbfae8]]);
registerRamp('dv_dua', [[0, 0x000000], [0.2, 0x2a0812], [0.45, 0x922a3a], [0.7, 0xd86a6c], [0.88, 0xf4c2b6], [1, 0xfff4ee]]);
registerRamp('dv_giay', [[0, 0x000000], [0.2, 0x281a0c], [0.45, 0x765630], [0.7, 0xc2a06a], [0.88, 0xeadab2], [1, 0xfffaf0]]);

type V2El = NonNullable<ReturnType<V2Fx['spawn']>>;
type Drawer = (v: V2Fx) => void;
const drawers = new Map<V2Fx, Set<Drawer>>();

/** Thêm một hàm vẽ chạy trong V2Fx.update (sau begin, trước các phần tử); trả hàm gỡ. */
function addDrawer(v: V2Fx, d: Drawer) {
  let s = drawers.get(v);
  if (!s) {
    const set = s = new Set();
    drawers.set(v, set);
    const prev = v.pre;
    v.pre = x => { prev?.(x); for (const f of set) f(x); };
  }
  s.add(d);
  return () => { s!.delete(d); };
}

const pt = (x: number, y: number) => ({ x, y });
type Pt = { x: number; y: number };

/** Điểm nguồn trên người ra chiêu: chân (ground), ngực, đầu (dy âm thêm). */
function casterPt(ctx: CastCtx, ground: boolean, dy = 0, dx = 0): Pt {
  const c = ctx.caster;
  if (ground) return pt(c.root.x + dx * c.facing, c.root.y + dy);
  const m = c.center();
  return pt(m.x + dx * c.facing, m.y + dy);
}

/** Điểm trên đường cong bậc hai từ a tới b, phồng lên trên h px ở giữa. */
function curve(a: Pt, b: Pt, h: number, f: number, o: Pt) {
  o.x = a.x + (b.x - a.x) * f;
  o.y = a.y + (b.y - a.y) * f - h * 4 * f * (1 - f);
  return o;
}

/**
 * Dải nối người ra chiêu với điểm đặt (fx x_<id>_link). Đầu dải chạy tới đích trong dur giây (expoOut), giữ hold, tan từ
 * đuôi (phía người ra chiêu) về đầu trong fade. layer ground: dải nằm trên sàn từ chân tới chân, có vệt mực dưới.
 * width, height (độ phồng), amplitude (rung ngang), velocity (tốc độ chảy thớ), power (cường độ), params.rev (từ đích về
 * người ra chiêu), params.srcDy, params.srcDx (dời điểm nguồn).
 */
function link(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color);
  const ground = ev.layer === 'ground';
  const go = ev.dur ?? 0.22, hold = ev.hold ?? 0.45, fade = ev.fade ?? 0.45, delay = ev.delay ?? 0;
  const W = ev.width ?? 36, H = ev.height ?? (ground ? 0 : 40), wob = ev.amplitude ?? 0, flow = ev.velocity ?? 2.2;
  const inten = ev.power ?? 1.2, rev = ev.params?.rev === true;
  const sdy = Number(ev.params?.srcDy ?? 0), sdx = Number(ev.params?.srcDx ?? 0);
  const unit = p.unit, off = unit ? pt(p.x - unit.root.x, (ground ? p.feet : p.y) - unit.root.y) : null;
  const fixed = pt(p.x, ground ? p.feet : p.y);
  const m = mat(ramp), inkV = rampV('ink');
  const A = pt(0, 0), B = pt(0, 0), P = pt(0, 0), Q = pt(0, 0);
  const total = delay + go + hold + fade;
  let t = 0;
  const draw: Drawer = vv => {
    const tt = t - delay;
    if (tt <= 0) return;
    const s = casterPt(ctx, ground, sdy, sdx);
    const d = unit && off ? pt(unit.root.x + off.x, unit.root.y + off.y) : fixed;
    if (rev) { A.x = d.x; A.y = d.y; B.x = s.x; B.y = s.y; } else { A.x = s.x; A.y = s.y; B.x = d.x; B.y = d.y; }
    const head = expoOut(Math.min(1, tt / go));
    const fu = tt > go + hold ? (tt - go - hold) / fade : 0;
    const N = 26;
    const layers: Array<[number, number, 'ink' | 'ground' | 'glow', number]> = [[W, inten, ground ? 'ground' : 'glow', 1], [W * 0.38, inten * 1.25, ground ? 'ground' : 'glow', 0.8]];
    if (ground) layers.unshift([W * 1.2, 1, 'ink', 0.3]);
    let len = 0;
    for (const [wid, it, layer, alpha] of layers) {
      const bt = layer === 'ink' ? vv.ink : layer === 'ground' ? vv.ground : vv.glow;
      bt.stripBegin(vv.tex.frames.band);
      len = 0;
      curve(A, B, H, 0, Q);
      for (let i = 0; i <= N; i++) {
        const f = (i / N) * head;
        curve(A, B, H, Math.min(1, f + 0.01), P);
        let tx = P.x - Q.x, ty = P.y - Q.y;
        curve(A, B, H, f, P);
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        // Pháp tuyến; dải nằm trên sàn thì ép theo phối cảnh.
        let nx = -ty, ny = tx;
        if (ground) { nx = -ty / 0.42; ny = tx * 0.42; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl; }
        const w = Math.sin(f * 9 + tt * 14) * wob * 4 * f * (1 - f);
        const cx = P.x + nx * w, cy = P.y + ny * w;
        const taper = Math.min(1, f * 5) * Math.min(1, (head - f) * 7 + (head >= 0.999 ? 0.35 : 0)) * (0.65 + 0.35 * Math.min(1, (1 - f) * 3));
        const hw = wid * 0.5 * Math.max(0.05, taper);
        const ero = Math.min(1, Math.max(0, fu * 1.7 - f * 0.7));
        m.ramp = layer === 'ink' ? inkV : ramp; m.ero = Math.min(1, 0.12 + ero); m.soft = 0.35;
        m.inten = it * (0.7 + 0.45 * f); m.alpha = alpha;
        m.ny = 0.31 + tt * 0.2; m.nsy = 0.9; m.streak = 0.75;
        bt.stripPoint(cx + nx * hw, cy + ny * hw, cx - nx * hw, cy - ny * hw, len / 170 - tt * flow, m);
        len += Math.hypot(P.x - Q.x, P.y - Q.y);
        Q.x = P.x; Q.y = P.y;
      }
      bt.stripEnd();
    }
  };
  const off2 = addDrawer(v, draw);
  stage.addUpdater(dt => { t += dt; return t < total; }, off2);
}

/**
 * Luồng vật bay dọc đường cong từ người ra chiêu tới điểm đặt (fx x_<id>_stream): count vật, cách nhau interval giây, bay
 * trong dur giây (nhanh dần), tới nơi thì tan. v2frame, size, height (độ vồng), spin, power, params.orient (xoay theo hướng
 * bay, góc gốc params.rotTan độ), params.trail (rắc đốm dọc đường), params.rev (bay về người ra chiêu), params.srcDy.
 */
function stream(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color);
  const n = ev.count ?? 3, gap = ev.interval ?? 0.06, fly = ev.dur ?? 0.35, H = ev.height ?? 60, delay = ev.delay ?? 0;
  const orient = ev.params?.orient === true, rotTan = Number(ev.params?.rotTan ?? 0) * DEG, trail = ev.params?.trail === true;
  const rev = ev.params?.rev === true, sdy = Number(ev.params?.srcDy ?? 0);
  const unit = p.unit, off = unit ? pt(p.x - unit.root.x, p.y - unit.root.y) : null;
  const items: Array<{ e: V2El | null; t0: number; h: number; jx: number; jy: number }> = [];
  for (let i = 0; i < n; i++) items.push({ e: null, t0: delay + i * gap, h: H * (0.7 + Math.random() * 0.6) * (i % 2 ? -0.5 : 1), jx: (Math.random() - 0.5) * 30, jy: (Math.random() - 0.5) * 30 });
  const P = pt(0, 0), Q = pt(0, 0);
  let t = 0, lastTrail = 0;
  const end = delay + (n - 1) * gap + fly * 1.5;
  stage.addUpdater(dt => {
    t += dt;
    const s = casterPt(ctx, false, sdy);
    const d = unit && off ? pt(unit.root.x + off.x, unit.root.y + off.y) : pt(p.x, p.y);
    const A = rev ? d : s, B = rev ? s : d;
    for (const it of items) {
      const tt = t - it.t0;
      if (tt < 0) continue;
      if (!it.e) {
        it.e = v.spawn(A.x, A.y, {
          frame: ev.v2frame ?? 'dot', size: (ev.size ?? 60) * (0.85 + Math.random() * 0.3), dur: fly * 1.45, ramp, inten: ev.power ?? 1.25, inten2: (ev.power ?? 1.25) * 0.75,
          from: 0.4, to: 1, grow: 0.25, fadeIn: 0.1, fadeAt: 0.66, soft: 0.3, spin: (ev.spin?.[0] ?? 0) * ctx.caster.facing, rot: Math.random() * 0.6 - 0.3,
          flipY: ctx.caster.facing < 0, nvx: -1.5, streak: 0.5, layer: ev.layer === 'ground' ? 'ground' : 'glow'
        });
        if (!it.e) continue;
      }
      const e = it.e;
      if (!e.live || tt > fly * 1.45) continue;
      const u = Math.min(1, tt / fly);
      const f = Math.pow(u, 1.35);
      const ax = A.x + it.jx * (1 - f), ay = A.y + it.jy * (1 - f);
      curve(pt(ax, ay), B, it.h, f, P);
      curve(pt(ax, ay), B, it.h, Math.min(1, f + 0.02), Q);
      if (u < 1) { e.x = P.x; e.y = P.y; if (orient) e.rot = Math.atan2(Q.y - P.y, Q.x - P.x) + rotTan; }
      if (trail && u < 1 && t - lastTrail > 0.025) {
        lastTrail = t;
        v.spawn(P.x, P.y, { frame: 'dot', size: (ev.size ?? 60) * 0.45, dur: 0.3, ramp, inten: 1.1, inten2: 0.6, from: 1, to: 0.4, fadeIn: 0.02, fadeAt: 0.2, soft: 0.4, nvy: -1 });
      }
    }
    return t < end;
  });
}

/**
 * Hàng mảnh trồi lên từ đất dọc đường cột từ người ra chiêu qua cụm mục tiêu (fx x_<id>_rise; tre của Thánh Gióng): start,
 * length, spacing (px), interval (giây mỗi mảnh), height (cao mảnh), hold (thời gian sống), v2frame.
 */
function rise(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color);
  const c = ctx.caster, face = c.facing;
  let dx = ctx.dirX, dy = ctx.dirY;
  if (ctx.targets.length) {
    let gx = 0, gy = 0;
    for (const u of ctx.targets) { gx += u.root.x; gy += u.root.y; }
    const ddx = gx / ctx.targets.length - c.root.x, ddy = gy / ctx.targets.length - c.root.y;
    const l = Math.hypot(ddx, ddy);
    if (l > 1) { dx = ddx / l; dy = ddy / l; }
  }
  if (!dx && !dy) { dx = face; dy = 0; }
  const start = ev.start ?? 60, L = ev.length ?? 520, sp = ev.spacing ?? 46, gap = ev.interval ?? 0.025, H = ev.height ?? 170, life = ev.hold ?? 0.9;
  const n = Math.max(1, Math.floor((L - start) / sp));
  for (let i = 0; i < n; i++) {
    const d = start + i * sp, side = (i % 2 ? 1 : -1) * (6 + Math.random() * 10);
    const x = c.root.x + dx * d - dy * side, y = c.root.y + dy * d + dx * side * 0.4;
    const h = H * (0.7 + Math.random() * 0.45) * (0.75 + 0.25 * Math.sin((i / n) * Math.PI));
    v.spawn(x, y + 4, { frame: ev.v2frame ?? 'lick', size: h, anchorY: 1, dur: life, delay: (ev.delay ?? 0) + i * gap, ramp, inten: ev.power ?? 1.2, inten2: (ev.power ?? 1.2) * 0.7, from: 0.15, to: 1, grow: 0.3, fadeIn: 0.06, fadeAt: 0.55, soft: 0.3, rot: (Math.random() - 0.5) * 0.25, flipY: Math.random() < 0.5, nvy: 1.2, nvx: 0, ns: 0.8, streak: 0.6 });
    v.spawn(x, y, { frame: 'puff', size: h * 0.55, flat: 0.4, dur: life * 0.9, delay: (ev.delay ?? 0) + i * gap, ramp: rampV('ink'), alpha: 0.26, from: 0.4, to: 1, fadeIn: 0.05, fadeAt: 0.5, layer: 'ink' });
  }
}

/** Vật lả tả rơi hoặc bay lên quanh điểm đặt (fx x_<id>_fall): count, radius, height (độ cao xuất phát), dur, v2frame, gravity âm là bay lên. */
function fall(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color);
  const n = ev.count ?? 6, R = ev.radius ?? 90, H = ev.height ?? 120, life = ev.dur ?? 1.1, up = (ev.gravity ?? 1) < 0;
  for (let i = 0; i < n; i++) {
    const x = p.x + (Math.random() * 2 - 1) * R, y = (up ? p.feet : p.y - H) + (Math.random() - 0.5) * 30;
    const sp = (ev.speed?.[0] ?? 50) + Math.random() * ((ev.speed?.[1] ?? 110) - (ev.speed?.[0] ?? 50));
    v.spawn(x, y, {
      frame: ev.v2frame ?? 'dot', size: (ev.size ?? 40) * (0.7 + Math.random() * 0.6), dur: life * (0.75 + Math.random() * 0.5), delay: (ev.delay ?? 0) + Math.random() * (ev.interval ?? 0.4),
      ramp, inten: ev.power ?? 1.1, inten2: (ev.power ?? 1.1) * 0.7, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.15, fadeAt: 0.55, soft: 0.3,
      vy: up ? -sp : sp, vx: (Math.random() - 0.5) * 60, drag: 0.6, spin: (Math.random() - 0.5) * 4, rot: Math.random() * 6.28, flipY: Math.random() < 0.5, nvy: -0.4
    });
  }
  void ctx;
}

// Lạc Long Quân, Âu Cơ
// Mảnh riêng (rồng nước, bọc trứng, quả trứng, dãy núi, sóng lớn, bọt nước) nằm ở atlas p32_datviet/fx (art/vfx/p32_datviet,
// nạp cùng art rồng trong Dragon.ts, skin 'water'), không nằm trong atlas v2 dùng chung, nên V2Fx chung của sân không vẽ được.
// Mỗi FxStage có thêm một V2Fx riêng trên atlas đó (tạo lười lần đầu, ba lớp gắn vào ground và glow của sân), chỉ cập nhật khi
// còn phần tử; lớp rỗng tự ẩn nên lúc không dùng không tốn draw call. Atlas chưa nạp thì các hàm dưới bỏ qua phần mảnh riêng.

const own = new WeakMap<FxStage, { v: V2Fx; running: boolean }>();

function dvFx(stage: FxStage): V2Fx | null {
  let o = own.get(stage);
  if (!o) {
    const t = dragonSkinTex('water');
    if (!t || !stage.v2) return null;
    // Lưới chung của sân (FxStage.v2With): chung draw call với v2 chung và các phe khác.
    o = { v: stage.v2With(t, 320), running: false };
    own.set(stage, o);
  }
  if (!o.running) {
    const oo = o;
    oo.running = true;
    stage.addUpdater(dt => {
      oo.v.update(dt);
      if (oo.v.count > 0) return true;
      oo.running = false;
      return false;
    }, () => { oo.v.clear(); oo.running = false; });
  }
  return o.v;
}

/** Hướng đánh (đơn vị) từ người ra chiêu tới tâm cụm mục tiêu; chưa có mục tiêu thì theo hướng mặt. */
function aimDir(ctx: CastCtx) {
  const c = ctx.caster;
  let dx = ctx.dirX, dy = ctx.dirY;
  if (ctx.targets.length) {
    let gx = 0, gy = 0;
    for (const u of ctx.targets) { gx += u.root.x; gy += u.root.y; }
    const ddx = gx / ctx.targets.length - c.root.x, ddy = gy / ctx.targets.length - c.root.y, l = Math.hypot(ddx, ddy);
    if (l > 1) { dx = ddx / l; dy = ddy / l; }
  }
  if (!dx && !dy) { dx = c.facing; dy = 0; }
  return { dx, dy };
}

/** Sóng (mảnh cong về bên phải) đứng trên đất ở (x, y): mặt quay theo face (lật ngang bằng xoay 180 độ và lật dọc). */
function waveOpts(face: number): { rot: number; anchorY: number; flipY: boolean } {
  return face >= 0 ? { rot: 0, anchorY: 1, flipY: false } : { rot: Math.PI, anchorY: 0, flipY: true };
}

/**
 * Lạc Long Quân, Diệt Ngư Tinh, lúc rồng nước quét qua (fx x_lac_long_quan_splash, at target): bọt nước bung trên người trúng,
 * một ngọn sóng dựng sau lưng rồi đổ, gợn nước kép dưới chân. size nhân cỡ, power cường độ.
 */
function llqSplash(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color), k = ev.size ?? 1, it = ev.power ?? 1.1, d = ev.delay ?? 0;
  const face = ctx.caster.facing;
  v.spawn(p.x, p.y, { frame: 'dv_splash', ramp, size: 150 * k, from: 0.35, to: 1.15, grow: 0.3, dur: 0.55, delay: d, fadeIn: 0.04, fadeAt: 0.3, soft: 0.3, inten: it * 0.95, inten2: it * 0.5, rot: Math.random() * 6.28, spin: 1.5 * face, nvy: -1 });
  const w = waveOpts(face);
  v.spawn(p.x + face * 18, p.feet + 6, { frame: 'dv_wave', ramp, size: 150 * k, from: 0.3, to: 1.05, grow: 0.35, dur: 0.75, delay: d, fadeIn: 0.06, fadeAt: 0.45, soft: 0.3, inten: it, inten2: it * 0.55, ...w, nvy: 1.2, streak: 0.5 });
  v.spawn(p.x, p.feet, { frame: 'ring', ramp, size: 170 * k, flat: 0.38, from: 0.3, to: 1.2, dur: 0.6, delay: d, fadeAt: 0.35, inten: it * 0.95, layer: 'ground' });
  v.spawn(p.x, p.feet, { frame: 'ring', ramp, size: 220 * k, flat: 0.38, from: 0.3, to: 1.3, dur: 0.8, delay: d + 0.14, fadeAt: 0.35, inten: it * 0.8, layer: 'ground' });
  v.spawn(p.x, p.feet, { frame: 'puff', ramp: rampV('ink'), alpha: 0.28, size: 190 * k, flat: 0.36, from: 0.5, to: 1.1, dur: 0.9, delay: d, fadeAt: 0.5, layer: 'ink' });
}

/**
 * Lạc Long Quân, Năm Mươi Con Xuống Biển (fx x_lac_long_quan_flood, at caster): một hàng count ngọn sóng (mỗi đứa một con
 * sóng) dàn ngang sân, trồi lên sau lưng người ra chiêu rồi cuồn cuộn tràn qua cả sân theo hướng đánh tới quá hàng cuối địch,
 * để lại vệt nước dưới đất. width bề ngang hàng sóng, length quãng tràn (px), dur thời gian tràn, params.lead (giây) lúc
 * hàng sóng chạm tâm cụm mục tiêu tính từ lúc bắt đầu (đặt bằng |t| của sự kiện để chạm đúng mốc).
 */
function llqFlood(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color), it = ev.power ?? 1;
  const c = ctx.caster, face = c.facing;
  const { dx, dy } = aimDir(ctx);
  const px = -dy, py = dx;
  const n = ev.count ?? 9, span = ev.width ?? 560, go = ev.dur ?? 0.9;
  // Quãng tràn: từ sau lưng người ra chiêu tới quá cụm mục tiêu một đoạn.
  let reach = ev.length ?? 0;
  if (!reach) {
    let far = 260;
    for (const u of ctx.targets) far = Math.max(far, (u.root.x - c.root.x) * dx + (u.root.y - c.root.y) * dy);
    reach = far + 160;
  }
  const back = 60, lead = Number(ev.params?.lead ?? 0.3);
  // Tốc độ để hàng sóng tới tâm cụm (hoặc 70% quãng) đúng lead giây, rồi chạy tiếp hết quãng trong go giây.
  const w = waveOpts(face);
  const items: Array<{ e: V2El | null; off: number; d0: number; sz: number; t0: number; puff: number }> = [];
  for (let i = 0; i < n; i++) {
    const f = n > 1 ? i / (n - 1) - 0.5 : 0;
    items.push({ e: null, off: f * span + (Math.random() - 0.5) * 24, d0: -back + (Math.random() - 0.5) * 30 - Math.abs(f) * 40, sz: (0.85 + Math.random() * 0.35) * (ev.size ?? 135), t0: Math.random() * 0.08, puff: 0 });
  }
  const sx = c.root.x, sy = c.root.y;
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    for (const s of items) {
      const tt = t - s.t0;
      if (tt < 0) continue;
      const u = Math.min(1, tt / go);
      // Dồn sức lúc đầu (chậm, sóng dâng), rồi tràn nhanh: tới 55% quãng ở lead giây.
      const f = tt < lead ? 0.55 * Math.pow(tt / lead, 1.6) : 0.55 + 0.45 * ((tt - lead) / Math.max(0.05, go - lead));
      const d = s.d0 + (reach + back) * Math.min(1.05, f);
      const x = sx + dx * d + px * s.off, y = sy + dy * d + py * s.off;
      if (!s.e) {
        s.e = v.spawn(x, y, { frame: 'dv_wave', ramp, size: s.sz, from: 0.25, to: 1, grow: 0.3, dur: go + 0.15, fadeIn: 0.1, fadeAt: 0.72, soft: 0.3, inten: it * 1.05, inten2: it * 0.7, ...w, nvy: 1.4, streak: 0.5 });
        if (!s.e) continue;
      }
      if (u < 1) { s.e.x = x; s.e.y = y; }
      // Vệt nước dưới chân sóng (ít, ưu tiên thấp: pool riêng 160).
      if (u < 0.95 && tt - s.puff > 0.07) {
        s.puff = tt;
        v.spawn(x, y, { frame: 'puff', ramp, size: s.sz * 0.9, flat: 0.32, from: 0.6, to: 1.15, dur: 0.6, fadeIn: 0.1, fadeAt: 0.35, inten: it * 0.55, layer: 'ground', nvx: -0.8 });
        if (Math.random() < 0.5) v.spawn(x + (Math.random() - 0.5) * 40, y - s.sz * 0.6, { frame: 'dot', ramp, size: 16 + Math.random() * 10, dur: 0.45, fadeIn: 0.05, fadeAt: 0.5, inten: it * 1.1, vx: (Math.random() - 0.5) * 120 + dx * 200, vy: -160 - Math.random() * 120, ay: 1100 });
      }
    }
    return t < go + 0.3;
  });
  // Nước dâng dưới chân lúc gom.
  v.spawn(sx, sy, { frame: 'ring', ramp, size: 260, flat: 0.38, from: 0.2, to: 1.2, dur: 0.6, fadeAt: 0.35, inten: it, layer: 'ground' });
  v.spawn(sx, sy, { frame: 'puff', ramp: rampV('ink'), alpha: 0.25, size: 280, flat: 0.34, from: 0.4, to: 1.2, dur: 0.9, fadeAt: 0.5, layer: 'ink' });
}

/**
 * Âu Cơ, Bọc Trăm Trứng, pha gom (fx x_au_co_eggsac, at caster): bọc trứng trồi lên trên đầu, phồng dần, lắc lư; tới
 * params.open giây (đặt bằng |t| để trùng mốc chạm) thì bung ra thành chớp sáng và bọt (trứng bay đi ở x_au_co_egg).
 */
function aucSac(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color), it = ev.power ?? 1;
  const c = ctx.caster, H = c.height;
  const open = Number(ev.params?.open ?? 0.42), size = ev.size ?? 130;
  const at = () => { const m = c.center(); return { x: m.x + c.facing * 6, y: m.y - H * 0.95 }; };
  const a0 = at();
  const sac = v.spawn(a0.x, a0.y, { frame: 'dv_eggsac', ramp, size, from: 0.15, to: 1, grow: 0.8, dur: open + 0.12, fadeIn: 0.15, fadeAt: 0.86, soft: 0.25, inten: it * 1.05, inten2: it * 1.2, nvy: -0.4, ns: 0.6 });
  const halo = v.spawn(a0.x, a0.y, { frame: 'dot', ramp, size: size * 1.9, from: 0.3, to: 1, grow: 0.8, dur: open + 0.12, fadeIn: 0.2, fadeAt: 0.8, inten: it * 0.55, layer: 'ground' });
  let t = 0, burst = false;
  stage.addUpdater(dt => {
    t += dt;
    const a = at();
    if (sac?.live) { sac.x = a.x; sac.y = a.y; sac.rot = Math.sin(t * 9) * 0.08 * Math.min(1, t * 3); }
    if (halo?.live) { halo.x = a.x; halo.y = a.y + 10; }
    if (!burst && t >= open) {
      burst = true;
      v.spawn(a.x, a.y, { frame: 'dot', ramp, size: size * 1.2, from: 0.3, to: 1.1, dur: 0.3, fadeIn: 0.02, fadeAt: 0.2, inten: it * 0.75 });
      v.spawn(a.x, a.y, { frame: 'ring', ramp, size: size * 1.9, from: 0.25, to: 1.1, dur: 0.45, fadeAt: 0.3, inten: it * 0.7 });
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
        v.spawn(a.x, a.y, { frame: 'dot', ramp, size: 14 + Math.random() * 8, dur: 0.5, fadeAt: 0.5, inten: it * 1.1, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260 - 80, drag: 2.5, ay: 400 });
      }
    }
    return t < open + 0.15;
  });
}

/**
 * Âu Cơ, Bọc Trăm Trứng, lúc chạm (fx x_au_co_egg, at allies): một quả trứng bay vồng từ chỗ bọc trên đầu Âu Cơ tới từng đồng
 * đội nhận khiên trong dur giây, tới nơi nở thành vỏ trứng mờ bọc lấy người (khiên) giữ hold giây rồi tan, vòng sáng dưới chân.
 */
function aucEgg(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color), it = ev.power ?? 1;
  const c = ctx.caster, H = c.height, fly = ev.dur ?? 0.32, hold = ev.hold ?? 1.2;
  const unit = p.unit;
  const self = unit === c;
  const m0 = c.center();
  const A = pt(m0.x + c.facing * 6, m0.y - H * 0.95);
  const egg = self ? null : v.spawn(A.x, A.y, { frame: 'dv_egg', ramp, size: 34, from: 0.6, to: 1, dur: fly + 0.04, fadeIn: 0.05, fadeAt: 0.92, inten: it * 1.2, spin: 6 * c.facing });
  const P = pt(0, 0);
  let t = 0, landed = false, trailT = 0;
  const go = self ? 0 : fly;
  stage.addUpdater(dt => {
    t += dt;
    const B = unit ? unit.center() : pt(p.x, p.y);
    if (egg?.live && t < go) {
      curve(A, B, 70, Math.pow(t / go, 1.2), P);
      egg.x = P.x; egg.y = P.y;
      if (t - trailT > 0.03) { trailT = t; v.spawn(P.x, P.y, { frame: 'dot', ramp, size: 18, dur: 0.25, fadeAt: 0.2, inten: it * 0.9, from: 1, to: 0.4 }); }
    }
    if (!landed && t >= go) {
      landed = true;
      const h = unit ? unit.height : H;
      const o = { unit: unit ?? null };
      // Vỏ trứng bọc người: hai lớp (vỏ mờ và viền sáng nở ra), bám theo người nếu bị hất.
      v.spawn(B.x, B.y - h * 0.08, { frame: 'dv_egg', ramp, size: h * 1.45, from: 0.55, to: 1, grow: 0.25, dur: hold, fadeIn: 0.08, fadeAt: 0.7, soft: 0.35, inten: it * 0.36, inten2: it * 0.3, alpha: 0.8, nvy: -0.3, ns: 0.7, ...o });
      v.spawn(B.x, B.y - h * 0.08, { frame: 'dv_egg', ramp, size: h * 1.5, from: 0.9, to: 1.18, grow: 0.5, dur: 0.4, fadeIn: 0.02, fadeAt: 0.25, inten: it * 0.42, ...o });
      const fx = unit ? unit.root.x : p.x, fy = unit ? unit.root.y : p.feet;
      v.spawn(fx, fy, { frame: 'ring', ramp, size: h * 1.3, flat: 0.38, from: 0.3, to: 1.1, dur: 0.6, fadeAt: 0.35, inten: it * 0.9, layer: 'ground' });
    }
    return t < go + 0.05;
  });
}

/**
 * Âu Cơ, Năm Mươi Con Lên Núi (fx x_au_co_mountain, at allies): một dãy núi mờ trồi lên sau lưng từng đồng đội được hồi (lớp
 * đất, dưới con rối), đứng hold giây rồi lún và tan, sương dưới chân; params.rise thời gian trồi.
 */
function aucMountain(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp, color), it = ev.power ?? 1;
  const unit = p.unit, h = unit ? unit.height : ctx.caster.height;
  const x = unit ? unit.root.x : p.x, y0 = (unit ? unit.root.y : p.feet) - 4;
  const rise = Number(ev.params?.rise ?? 0.3), dur = (ev.hold ?? 1.1) + rise, face = unit?.facing ?? ctx.caster.facing;
  const size = (ev.size ?? 1.7) * h;
  const mtn = v.spawn(x, y0 + 40, { frame: 'dv_mountain', ramp, size, from: 0.75, to: 1, grow: 0.5, dur, delay: ev.delay ?? 0, fadeIn: 0.12, fadeAt: 0.6, soft: 0.3, inten: it, inten2: it * 0.7, anchorY: 1, layer: 'ground', nvx: 0.2, ns: 0.8, flipY: false, rot: 0 });
  v.spawn(x, y0, { frame: 'puff', ramp: rampV('ink'), alpha: 0.3, size: size * 0.8, flat: 0.3, from: 0.5, to: 1.05, dur: dur * 0.9, delay: ev.delay ?? 0, fadeAt: 0.55, layer: 'ink' });
  v.spawn(x, y0, { frame: 'puff', ramp, size: size * 0.75, flat: 0.28, from: 0.4, to: 1.1, dur: dur * 0.8, delay: (ev.delay ?? 0) + 0.05, fadeIn: 0.15, fadeAt: 0.5, inten: it * 0.5, layer: 'ground', nvx: -0.6 });
  if (!mtn) return;
  void face;
  let t = -(ev.delay ?? 0);
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    const u = Math.min(1, t / rise);
    const sink = t > dur * 0.75 ? (t - dur * 0.75) / (dur * 0.25) : 0;
    if (mtn.live) mtn.y = y0 + 40 * (1 - expoOut(u)) + sink * 26;
    return t < dur;
  });
}

// Chiêu Siêu Việt v2
// Mọi hình là mảnh đơn sắc của atlas p32_datviet (sheet_tc_a, b, c, cắt ở build_dragon_water.py), tô dải màu lúc
// chạy; không còn art màu transcend_b. Sinh vật chạy hay bay (ngựa sắt, chim Lạc) lật khung theo thời gian (flipbook: đổi
// mảnh của phần tử V2Fx mỗi khung), sinh vật còn lại (đại bàng, voi) diễn bằng xoay, nảy, co giãn. Dải trên sàn và dải nối
// vẽ vào V2Fx chung của sân (luôn cập nhật), phần tử mảnh riêng vẽ vào V2Fx của atlas phe (dvFx).
// Lưu ý: trước mốc chạm ctx.targets chỉ có mục tiêu chính, ctx.allies rỗng; tới mốc chạm mới đủ danh sách (FxStage.impact).

// dv_sat: sắt nguội xám lam (thân ngựa), tách khỏi màu lửa phun.
registerRamp('dv_sat', [[0, 0x000000], [0.2, 0x10141c], [0.45, 0x3e4b58], [0.68, 0x8e9cab], [0.86, 0xd4dce2], [1, 0xfff2e2]]);
registerRamp('dv_hai', [[0, 0x000000], [0.2, 0x221a0a], [0.45, 0x7a6432], [0.7, 0xcab676], [0.88, 0xefe2b8], [1, 0xfffbef]]);
registerRamp('dv_bien', [[0, 0x000000], [0.2, 0x041a2e], [0.45, 0x145a86], [0.68, 0x3a98bc], [0.86, 0x9cd6e6], [1, 0xf0fbff]]);
// dv_tien: bình minh trên núi (đỏ đất sang cam đào sang vàng kem), ấm và tương phản cho chiêu UR của Âu Cơ.
registerRamp('dv_tien', [[0, 0x000000], [0.16, 0x261010], [0.4, 0x7e3e2e], [0.62, 0xc88a62], [0.82, 0xf0d0a0], [1, 0xfff8ea]]);

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const prm = (ev: FxEvent, k: string, d: number) => { const v = Number(ev.params?.[k]); return Number.isFinite(v) ? v : d; };
/** Mảnh của atlas phe theo tên; thiếu thì đốm sáng. */
const frameOf = (v: V2Fx, name: string) => v.tex.frames[name] ?? v.tex.frames.dot;
/** Góc xoay và cờ lật cho mảnh vẽ nhìn sang phải: quay sang trái thì xoay 180 độ và lật dọc (bằng lật ngang). a: nghiêng. */
const faced = (face: number, a = 0) => (face >= 0 ? { rot: a, flipY: false } : { rot: Math.PI - a, flipY: true });
/** Neo dọc tương ứng khi lật (xoay 180 độ đưa đáy lên đỉnh). */
const ancFor = (face: number, ay: number) => (face >= 0 ? ay : 1 - ay);
/** Mục tiêu còn sống (đủ danh sách sau mốc chạm). */
const foes = (ctx: CastCtx) => ctx.targets.filter(u => u.alive);
const mates = (ctx: CastCtx) => (ctx.allies.length ? ctx.allies : [ctx.caster]).filter(u => u.alive);

/**
 * Dải sáng từ A tới B (hàm lấy điểm, đọc lại mỗi khung để bám người): đầu dải chạy tới B trong go giây (expoOut), giữ hold,
 * tan từ A về B trong fade. ground: nằm trên sàn theo phối cảnh, có mực dưới. Vẽ vào V2Fx chung của sân.
 */
interface StripO { go: number; hold: number; fade: number; width: number; ramp: number; inten: number; flow: number; ground: boolean; wob?: number; bulge?: number; delay?: number }
function strip(stage: FxStage, A: () => Pt, B: () => Pt, o: StripO) {
  const v = stage.v2;
  if (!v) return;
  const m = mat(o.ramp), inkV = rampV('ink');
  const P = pt(0, 0), Q = pt(0, 0);
  const total = (o.delay ?? 0) + o.go + o.hold + o.fade;
  let t = 0;
  const draw: Drawer = vv => {
    const tt = t - (o.delay ?? 0);
    if (tt <= 0) return;
    const a = A(), b = B();
    const head = expoOut(Math.min(1, tt / o.go));
    const fu = tt > o.go + o.hold ? (tt - o.go - o.hold) / o.fade : 0;
    const N = 24;
    const layers: Array<[number, number, 'ink' | 'ground' | 'glow', number]> = [[o.width, o.inten, o.ground ? 'ground' : 'glow', 1], [o.width * 0.4, o.inten * 1.2, o.ground ? 'ground' : 'glow', 0.8]];
    if (o.ground) layers.unshift([o.width * 1.15, 1, 'ink', 0.3]);
    for (const [wid, it, layer, alpha] of layers) {
      const bt = layer === 'ink' ? vv.ink : layer === 'ground' ? vv.ground : vv.glow;
      bt.stripBegin(vv.tex.frames.band);
      let len = 0;
      curve(a, b, o.bulge ?? 0, 0, Q);
      for (let i = 0; i <= N; i++) {
        const f = (i / N) * head;
        curve(a, b, o.bulge ?? 0, Math.min(1, f + 0.01), P);
        let tx = P.x - Q.x, ty = P.y - Q.y;
        curve(a, b, o.bulge ?? 0, f, P);
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        let nx = -ty, ny = tx;
        if (o.ground) { nx = -ty / 0.42; ny = tx * 0.42; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl; }
        const w = Math.sin(f * 9 + tt * 14) * (o.wob ?? 0) * 4 * f * (1 - f);
        const cx = P.x + nx * w, cy = P.y + ny * w;
        const taper = Math.min(1, f * 5) * Math.min(1, (head - f) * 7 + (head >= 0.999 ? 0.35 : 0)) * (0.7 + 0.3 * Math.min(1, (1 - f) * 3));
        const hw = wid * 0.5 * Math.max(0.05, taper);
        const ero = Math.min(1, Math.max(0, fu * 1.7 - f * 0.7));
        m.ramp = layer === 'ink' ? inkV : o.ramp; m.ero = Math.min(1, 0.12 + ero); m.soft = 0.35;
        m.inten = it * (0.75 + 0.4 * f); m.alpha = alpha;
        m.ny = 0.31 + tt * 0.2; m.nsy = 0.9; m.streak = 0.75;
        bt.stripPoint(cx + nx * hw, cy + ny * hw, cx - nx * hw, cy - ny * hw, len / 170 - tt * o.flow, m);
        len += Math.hypot(P.x - Q.x, P.y - Q.y);
        Q.x = P.x; Q.y = P.y;
      }
      bt.stripEnd();
    }
  };
  const off = addDrawer(v, draw);
  stage.addUpdater(dt => { t += dt; return t < total; }, off);
}

/** Đầu hàng mục tiêu theo hướng mặt (x gần người ra chiêu nhất) và khoảng dọc của hàng; chưa có mục tiêu thì trước mặt. */
function rowOf(ctx: CastCtx) {
  const c = ctx.caster, face = c.facing, ts = foes(ctx).length ? foes(ctx) : ctx.targets;
  if (!ts.length) return { x: c.root.x + face * 300, top: c.root.y - 60, bot: c.root.y + 60, mid: c.root.y, h: c.height };
  let x = ts[0]!.root.x, top = Infinity, bot = -Infinity, h = 0;
  for (const u of ts) { x = face > 0 ? Math.min(x, u.root.x) : Math.max(x, u.root.x); top = Math.min(top, u.root.y); bot = Math.max(bot, u.root.y); h = Math.max(h, u.height); }
  return { x, top, bot, mid: (top + bot) / 2, h };
}

/**
 * Thánh Gióng, Ngựa Sắt Phun Lửa (fx x_thanh_giong_steed, at caster): ngựa sắt linh thể (6 khung phi nước đại) phi trên
 * không từ xa phía sau tới trên đầu người ra chiêu, tới nơi sau params.arrive giây thì chồm lên, phun luồng lửa chéo xuống quét dọc hàng từ
 * params.blast giây (đặt bằng |t| sự kiện để luồng lửa lớn trùng mốc chạm) trong params.sweep giây, rồi xông thẳng qua hàng
 * (hất lùi, chúi xuống) và tan. size cỡ ngựa (px), ramp thân ngựa.
 */
function tgSteed(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_sat', color), fire = v.ramp('fire'), inkV = rampV('ink');
  const c = ctx.caster, face = c.facing, H = c.height;
  const arrive = prm(ev, 'arrive', 0.3), blast = prm(ev, 'blast', 0.42), sweep = prm(ev, 'sweep', 0.3), size = ev.size ?? H * 2.5;
  const charge = blast + sweep * 0.7, total = charge + 0.42;
  const f0 = frameOf(v, 'tg_horse0');
  const asp = f0.h / Math.max(1, f0.w);
  const hw = size, hh = size * asp;
  const x0 = c.root.x - face * (hw + 140), y0 = c.root.y - H * 1.3;
  const f = faced(face);
  const horse = v.spawn(x0, y0, { frame: 'tg_horse0', ramp, size, dur: total, fadeIn: 0.12, fadeAt: 0.84, soft: 0.3, inten: 1.7, inten2: 1.5, from: 0.85, to: 1, grow: 0.2, anchorY: ancFor(face, 0.94), ...f, nvx: -1.6 * face, nvy: 0.2, ns: 0.9, streak: 0.4 });
  const shadow = v.spawn(x0, y0, { frame: 'puff', ramp: inkV, alpha: 0.32, size: hw * 0.8, flat: 0.22, dur: total, fadeIn: 0.1, fadeAt: 0.8, layer: 'ink' });
  const jet = v.spawn(x0, y0, { frame: 'tg_breath', ramp: fire, size: 300, dur: total, fadeIn: 0.05, fadeAt: 0.97, soft: 0.3, inten: 0.95, inten2: 0.95, alpha: 0, nvx: -3 * face, ns: 0.8, streak: 0.8, ...f });
  if (!horse) return;
  // Miệng ngựa trong mảnh (phần bề ngang, phần chiều cao tính từ đỉnh).
  const MX = 0.9, MY = 0.3;
  // Chỗ chồm phun: phi trên không, sau lưng và cao hơn đầu người ra chiêu để không che ai; lửa phun chéo xuống hàng địch.
  const stopX = c.root.x - face * hw * 0.3, stopY = c.root.y - H * 0.95;
  let t = 0, acc = 0, dustAcc = 0, burst = false, cx = x0, cy = y0, tilt = 0;
  const P = pt(0, 0);
  stage.addUpdater(dt => {
    t += dt;
    if (!horse.live) return false;
    const Rn = rowOf(ctx);
    // Đường chạy: phi tới chỗ đứng, chồm phun lửa, rồi xông qua hàng.
    let gallop = true;
    if (t < arrive) {
      const u = t / arrive, k = 1 - Math.pow(1 - u, 1.7);
      cx = x0 + (stopX - x0) * k; cy = y0 + (stopY - y0) * k;
      tilt = -0.05 * Math.sin(u * Math.PI);
    } else if (t < charge) {
      gallop = false;
      const u = (t - arrive) / Math.max(0.05, charge - arrive);
      tilt = -0.26 * Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5) * (u > 0.8 ? (1 - u) / 0.2 : 1);
      cx = stopX - face * 10 * Math.sin(u * Math.PI); cy = stopY;
    } else {
      cx += face * 980 * dt; cy += 420 * dt; tilt = 0.22;
    }
    const bob = gallop ? Math.abs(Math.sin(t * 17)) * hh * 0.06 : 0;
    horse.x = cx; horse.y = cy - bob;
    const fr = faced(face, tilt);
    horse.rot = fr.rot;
    horse.frame = frameOf(v, 'tg_horse' + (gallop ? Math.floor(t * 17) % 6 : 2));
    if (shadow?.live) { shadow.x = cx; shadow.y = Math.max(cy, c.root.y - 10); }
    // Miệng ngựa trên màn: điểm (MX, MY) của mảnh quanh neo (giữa, đáy), xoay theo độ nghiêng thật.
    const lx = (MX - 0.5) * hw * face, ly = (MY - 0.94) * hh;
    const a = tilt * face;
    P.x = horse.x + lx * Math.cos(a) - ly * Math.sin(a); P.y = horse.y + lx * Math.sin(a) + ly * Math.cos(a);
    // Luồng lửa: nhỏ khi đang phi, bùng to quét dọc hàng từ blast.
    let aimX = P.x + face * 200, aimY = P.y + 40, power = 0;
    if (t >= blast - 0.12 && t < charge + 0.05) {
      const s = Math.min(1, Math.max(0, (t - blast + 0.04) / sweep));
      aimX = Rn.x + face * 20; aimY = Rn.top - 30 + (Rn.bot - Rn.top + 60) * s;
      power = t < blast ? (t - blast + 0.12) / 0.12 : t > charge ? 1 - (t - charge) / 0.05 : 1;
    } else if (t > arrive * 0.4 && t < blast - 0.12) power = 0.35;
    if (jet?.live) {
      const dx = aimX - P.x, dy = aimY - P.y, L = Math.hypot(dx, dy) + 70;
      const ang = Math.atan2(dy, dx);
      const len = L * (0.55 + 0.45 * power);
      jet.x = P.x + Math.cos(ang) * len * 0.5; jet.y = P.y + Math.sin(ang) * len * 0.5;
      jet.rot = ang; jet.flipY = face < 0;
      jet.w0 = jet.w1 = len; jet.h0 = jet.h1 = len * (jet.frame.h / Math.max(1, jet.frame.w)) * (0.8 + 0.5 * power);
      jet.alpha = Math.max(0, power);
      // Lưỡi lửa và khói bung dọc luồng.
      acc += dt;
      while (power > 0.2 && acc > 0.03) {
        acc -= 0.03;
        const sp = rnd(700, 1000) * (0.5 + 0.5 * power);
        const jx = Math.cos(ang + rnd(-0.12, 0.12)), jy = Math.sin(ang + rnd(-0.12, 0.12));
        v.spawn(P.x, P.y, { frame: 'puff', ramp: fire, size: rnd(60, 100) * (0.5 + power), from: 0.3, to: 1.3, grow: 0.6, dur: rnd(0.3, 0.42), fadeIn: 0.05, fadeAt: 0.35, soft: 0.35, inten: 0.68, inten2: 0.4, vx: jx * sp, vy: jy * sp, drag: 3.2, rot: rnd(0, 6.28), spin: rnd(-3, 3), nvy: 1.5 });
        v.spawn(P.x, P.y, { frame: 'lick', ramp: fire, size: rnd(70, 120) * (0.5 + power), from: 0.5, to: 1.2, dur: rnd(0.22, 0.32), fadeIn: 0.05, fadeAt: 0.3, soft: 0.35, inten: 0.78, inten2: 0.5, vx: jx * sp * 0.9, vy: jy * sp * 0.9, drag: 2.5, rot: ang + Math.PI / 2, nvy: 2, streak: 0.3 });
      }
      if (power <= 0.2) acc = 0;
    }
    // Vệt gió sau lưng và than bay từ bờm khi phi.
    dustAcc += dt;
    if (gallop && t < total - 0.15 && dustAcc > 0.05) {
      dustAcc = 0;
      v.spawn(cx - face * hw * 0.3, cy - hh * rnd(0.2, 0.6), { frame: 'streak', ramp, size: hw * rnd(0.4, 0.6), stretch: 0.4, dur: rnd(0.22, 0.32), inten: 1.1, inten2: 0.5, vx: -face * 120, from: 0.7, to: 1.1, fadeIn: 0.05, fadeAt: 0.3, soft: 0.35, ...faced(face), nvx: -3, streak: 1 });
      v.spawn(cx - face * hw * 0.2, cy - hh * rnd(0.5, 0.85), { frame: 'dot', ramp: fire, size: rnd(14, 24), dur: rnd(0.3, 0.5), fadeAt: 0.4, inten: 1.3, vx: -face * rnd(120, 260), vy: rnd(-160, -60), ay: -100 });
    }
    // Lúc lửa trùm hàng: vòng lửa và chớp dưới hàng.
    if (!burst && t >= blast) {
      burst = true;
      v.spawn(Rn.x, Rn.mid, { frame: 'ring', ramp: fire, size: (Rn.bot - Rn.top) + 300, flat: 0.42, from: 0.3, to: 1.15, dur: 0.6, fadeAt: 0.35, inten: 1.1, layer: 'ground' });
      v.spawn(Rn.x, Rn.mid, { frame: 'puff', ramp: inkV, alpha: 0.35, size: (Rn.bot - Rn.top) + 320, flat: 0.4, from: 0.5, to: 1.1, dur: 1.2, fadeAt: 0.55, layer: 'ink' });
    }
    return t < total;
  });
}

/**
 * Lửa cháy dọc hàng trúng đòn (fx x_thanh_giong_rowfire, at caster): dải lửa nằm trên sàn quét từ đầu hàng tới cuối hàng (cùng
 * nhịp luồng lửa của ngựa), lưỡi lửa bốc dưới chân từng người, cháy lại hold giây (thiêu đốt).
 */
function tgRowFire(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const base = stage.v2;
  if (!base) return;
  const ramp = base.ramp(ev.ramp ?? 'fire', color), face = ctx.caster.facing;
  const go = ev.dur ?? 0.24, hold = ev.hold ?? 0.7, it = ev.power ?? 1.1;
  const R = rowOf(ctx);
  strip(stage, () => pt(rowOf(ctx).x + face * 20, rowOf(ctx).top - 70), () => pt(rowOf(ctx).x + face * 20, rowOf(ctx).bot + 70), { go, hold, fade: 0.5, width: ev.width ?? 120, ramp, inten: it, flow: 2.4, ground: true, wob: 6 });
  for (const u of foes(ctx)) base.flames(u.root.x, u.root.y, { count: 4, radius: 40, height: 110, dur: hold, life: 0.6, ramp, inten: it * 0.85, delay: ((u.root.y - R.top) / Math.max(1, R.bot - R.top)) * go });
}

/** Đường cung (bậc hai) qua ba điểm a, giữa m, b ở phần f. */
function bez(a: Pt, m: Pt, b: Pt, f: number, o: Pt) {
  const k = 1 - f;
  o.x = k * k * a.x + 2 * k * f * m.x + f * f * b.x; o.y = k * k * a.y + 2 * k * f * m.y + f * f * b.y;
  return o;
}

/**
 * Thạch Sanh, Bắn Đại Bàng (fx x_thach_sanh_lightbow, at caster): cung ánh sáng hiện ở tay cầm, dây kéo căng cùng mũi tên thần
 * gác trên dây, buông lúc params.pull giây, tên bay params.fly giây tới chỗ đại bàng (trên đầu mục tiêu chính), để lại vệt
 * sáng. params.dur tổng thời gian cung, ramp dải cung và tên.
 */
function thsLightBow(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage), base = stage.v2;
  if (!v || !base) return;
  const ramp = v.ramp(ev.ramp ?? 'gold', color);
  const c = ctx.caster, face = c.facing;
  const dur = prm(ev, 'dur', 0.75), pull = prm(ev, 'pull', 0.32), fly = prm(ev, 'fly', 0.06);
  const H = c.height, bh = H * 0.95;
  const m = mat(ramp);
  const A = pt(0, 0), B = pt(0, 0), M = pt(0, 0), N = pt(0, 0), P = pt(0, 0);
  const arrow = v.spawn(0, 0, { frame: 'ths_arrow', ramp, size: H * 1.05, dur: pull + fly + 0.05, fadeIn: 0.25, fadeAt: 0.96, soft: 0.3, inten: 1.3, inten2: 1.4, nvx: -2 * face, streak: 0.5 });
  const glow = v.spawn(0, 0, { frame: 'dot', ramp, size: 90, dur: pull + 0.08, fadeIn: 0.3, fadeAt: 0.85, inten: 0.9, inten2: 1.3, from: 0.5, to: 1.4, grow: 0.95 });
  const aim = () => { const u = ctx.targets[0]; if (!u) return pt(c.root.x + face * 420, c.root.y - H * 1.4); const q = u.center(); return pt(q.x, q.y - u.height * 0.95); };
  let t = 0, shot = false, from = pt(0, 0), tail = 0;
  const draw: Drawer = vv => {
    if (t > dur) return;
    const fade = t < 0.08 ? t / 0.08 : t > dur - 0.15 ? (dur - t) / 0.15 : 1;
    const hp = c.hand();
    // Cung dựng chéo, bụng cung về phía địch; dây kéo về sau tới lúc buông, buông thì rung tắt.
    const tip = 0.3 * face;
    A.x = hp.x - Math.sin(tip) * bh * 0.5 - face * 8; A.y = hp.y - bh * 0.5;
    B.x = hp.x + Math.sin(tip) * bh * 0.5 - face * 8; B.y = hp.y + bh * 0.5;
    M.x = hp.x + face * bh * 0.42; M.y = hp.y;
    const draw0 = t < pull ? expoOut(t / pull) : Math.max(0, Math.cos((t - pull) * 55) * Math.exp(-(t - pull) * 16)) * 0.2;
    N.x = hp.x - face * bh * 0.38 * draw0; N.y = hp.y;
    for (const [wid, it, alpha] of [[16, 1.1, 1], [6, 1.5, 0.9]] as const) {
      vv.glow.stripBegin(vv.tex.frames.band);
      for (let i = 0; i <= 18; i++) {
        const f = i / 18;
        bez(A, M, B, f, P);
        const q = bez(A, M, B, Math.min(1, f + 0.02), pt(0, 0));
        let tx = q.x - P.x, ty = q.y - P.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        const w = wid * (0.45 + 0.55 * Math.sin(f * Math.PI)) * 0.5;
        m.ramp = ramp; m.ero = 0.12 + (1 - fade) * 0.8; m.soft = 0.3; m.inten = it; m.alpha = alpha; m.ny = t * 0.4; m.nsy = 0.9; m.streak = 0.6;
        vv.glow.stripPoint(P.x - ty * w, P.y + tx * w, P.x + ty * w, P.y - tx * w, f * 2 - t * 2, m);
      }
      vv.glow.stripEnd();
    }
    // Dây: hai đoạn thẳng qua điểm kéo.
    for (const [s, e] of [[A, N], [N, B]] as const) {
      vv.glow.stripBegin(vv.tex.frames.band);
      for (let i = 0; i <= 1; i++) {
        const q = i ? e : s;
        let tx = e.x - s.x, ty = e.y - s.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        m.ramp = ramp; m.ero = 0.1 + (1 - fade) * 0.8; m.soft = 0.3; m.inten = 1.3; m.alpha = 0.9;
        vv.glow.stripPoint(q.x - ty * 2.2, q.y + tx * 2.2, q.x + ty * 2.2, q.y - tx * 2.2, i, m);
      }
      vv.glow.stripEnd();
    }
    // Vệt tên sau khi buông: dải mảnh từ cung tới đầu tên, tan dần.
    if (shot && t - pull < 0.35) {
      const k = Math.min(1, (t - pull) / fly), tg = aim();
      const hx = from.x + (tg.x - from.x) * k, hy = from.y + (tg.y - from.y) * k;
      const e2 = Math.min(1, (t - pull) / 0.35);
      let tx = hx - from.x, ty = hy - from.y; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      vv.glow.stripBegin(vv.tex.frames.band);
      for (let i = 0; i <= 8; i++) {
        const f = i / 8, x = from.x + (hx - from.x) * f, y = from.y + (hy - from.y) * f, w = 9 * f;
        m.ramp = ramp; m.ero = Math.min(1, 0.1 + e2 * 1.2 - f * 0.4); m.soft = 0.35; m.inten = 1.4; m.alpha = 1; m.streak = 1;
        vv.glow.stripPoint(x - ty * w, y + tx * w, x + ty * w, y - tx * w, f * 3 - t * 4, m);
      }
      vv.glow.stripEnd();
    }
  };
  const off = addDrawer(base, draw);
  stage.addUpdater(dt => {
    t += dt;
    const tg = aim();
    if (!shot) {
      const hp = c.hand();
      const ang = Math.atan2(tg.y - hp.y, tg.x - hp.x);
      const pullK = expoOut(Math.min(1, t / pull));
      const L = H * 1.05;
      const nx = hp.x - face * bh * 0.38 * pullK;
      if (arrow?.live) { arrow.x = nx + Math.cos(ang) * L * 0.45; arrow.y = hp.y + Math.sin(ang) * L * 0.45; arrow.rot = ang; }
      if (glow?.live) { glow.x = hp.x + Math.cos(ang) * L * 0.5; glow.y = hp.y + Math.sin(ang) * L * 0.5; }
      if (t >= pull) {
        shot = true; from = pt(hp.x, hp.y);
        v.spawn(hp.x, hp.y, { frame: 'ring', ramp, size: 160, from: 0.2, to: 1.2, dur: 0.3, fadeAt: 0.3, inten: 1.2, flat: 0.5, rot: ang });
        v.spawn(hp.x, hp.y, { frame: 'dot', ramp, size: 120, from: 0.4, to: 1.2, dur: 0.18, fadeAt: 0.3, inten: 1.2 });
      }
    } else if (arrow?.live) {
      const k = Math.min(1, (t - pull) / fly);
      const ang = Math.atan2(tg.y - from.y, tg.x - from.x);
      arrow.x = from.x + (tg.x - from.x) * k + Math.cos(ang) * H * 0.2; arrow.y = from.y + (tg.y - from.y) * k + Math.sin(ang) * H * 0.2; arrow.rot = ang;
      tail += dt;
      while (tail > 0.012) { tail -= 0.012; v.spawn(arrow.x, arrow.y, { frame: 'streak', ramp, size: H * 0.9, stretch: 0.35, dur: 0.2, fadeAt: 0.2, inten: 1.2, rot: ang, nvx: -3, streak: 1 }); }
    }
    return t < dur;
  }, off);
}

/**
 * Thạch Sanh (fx x_thach_sanh_eagle, at target): đại bàng linh thể sà xuống từ trời cao phía sau mục tiêu, vỗ cánh, tới chỗ
 * lơ lửng trên đầu mục tiêu sau params.arrive giây (bằng |t|, trùng lúc mũi tên tới); trúng tên thì nổ lông, lộn nhào rơi
 * thẳng xuống người mục tiêu rồi tan. size sải cánh (px).
 */
function thsEagle(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_hai', color), gold = v.ramp('gold');
  const face = ctx.caster.facing, dir = -face;
  const unit = p.unit, h = unit?.height ?? ctx.caster.height;
  const arrive = prm(ev, 'arrive', 0.36), size = ev.size ?? h * 2.1, total = arrive + 0.62;
  const hover = () => { const q = unit ? unit.center() : pt(p.x, p.y); return pt(q.x, q.y - h * 0.95); };
  const f = faced(dir);
  const e = v.spawn(p.x, p.y, { frame: 'ths_eagle', ramp, size, dur: total, fadeIn: 0.2, fadeAt: 0.8, soft: 0.3, inten: 1.3, inten2: 1.0, from: 0.5, to: 1, grow: 0.5, ...f, nvx: 1.2 * dir, nvy: -0.4, streak: 0.3 });
  const shade = v.spawn(p.x, p.feet, { frame: 'puff', ramp: rampV('ink'), alpha: 0.28, size: size * 0.6, flat: 0.25, dur: total, fadeIn: 0.3, fadeAt: 0.8, layer: 'ink' });
  if (!e) return;
  const w0 = e.w1, h0 = e.h1;
  let t = 0, struck = false, fx = 0, fy = 0, vy = 0, spin = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (!e.live) return false;
    const hv = hover();
    if (t < arrive) {
      // Sà theo cung từ trên cao phía sau mục tiêu về chỗ lơ lửng, chậm dần.
      const u = t / arrive, k = 1 - Math.pow(1 - u, 2.2);
      const sx = hv.x - dir * 260, sy = hv.y - 380;
      e.x = sx + (hv.x - sx) * k; e.y = sy + (hv.y - sy) * k - Math.sin(k * Math.PI) * 40;
      const flap = Math.sin(t * 30);
      e.w0 = e.w1 = w0; e.h0 = e.h1 = h0 * (0.82 + 0.18 * flap);
      e.rot = faced(dir, 0.35 * (1 - k) + 0.08 * flap).rot;
    } else {
      if (!struck) {
        struck = true; fx = e.x; fy = e.y; vy = -80; spin = 0;
        v.spawn(fx, fy, { frame: 'dot', ramp: gold, size: size * 0.9, from: 0.3, to: 1.2, dur: 0.25, fadeAt: 0.25, inten: 1.3 });
        v.spawn(fx, fy, { frame: 'ring', ramp: gold, size: size * 1.1, from: 0.2, to: 1.2, dur: 0.4, fadeAt: 0.3, inten: 1.1, flat: 0.6 });
        for (let i = 0; i < 12; i++) {
          const a = rnd(0, 6.28), sp = rnd(220, 520);
          v.spawn(fx, fy, { frame: 'wispThin', ramp, size: rnd(40, 70), dur: rnd(0.6, 1.0), fadeAt: 0.5, inten: 1.1, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, drag: 3, ay: 260, rot: rnd(0, 6.28), spin: rnd(-6, 6), nvy: -1 });
        }
      }
      // Lộn nhào rơi xuống người mục tiêu.
      const u = t - arrive;
      vy += 3600 * dt; spin += 9 * dt;
      const target = unit ? unit.center().y : p.y;
      fy = Math.min(target, fy + vy * dt);
      e.x = fx + dir * 30 * Math.min(1, u * 4); e.y = fy;
      e.rot = faced(dir, 0.35 + spin).rot;
      const sq = fy >= target ? Math.max(0.3, 1 - (u - 0.25) * 3) : 1;
      e.w0 = e.w1 = w0 * (1 - u * 0.4); e.h0 = e.h1 = h0 * sq * (1 - u * 0.4);
    }
    if (shade?.live) { shade.x = e.x; shade.y = unit ? unit.root.y : p.feet; }
    return t < total;
  });
}

/**
 * Thạch Sanh (fx x_thach_sanh_loot, at allies): túi đồ của đại bàng vỡ ra, đồ quý (đốm vàng và một chiếc lông) bay vồng từ
 * mục tiêu chính về từng đồng đội, tới nơi thì hồi máu (vòng và đốm bay lên). delay theo thứ tự đồng đội.
 */
function thsLoot(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'gold', color), heal = v.ramp('jade');
  const unit = p.unit, src = ctx.targets[0];
  if (!unit) return;
  const S = src ? src.center() : ctx.caster.center();
  const idx = Math.max(0, ctx.allies.indexOf(unit)), fly = ev.dur ?? 0.42, d0 = idx * 0.05;
  const items: Array<{ e: V2El | null; h: number; d: number }> = [];
  for (let i = 0; i < 3; i++) items.push({ e: v.spawn(S.x, S.y, { frame: i === 2 ? 'wispThin' : 'dot', ramp, size: i === 2 ? 46 : 26, dur: fly + 0.05, delay: d0 + i * 0.05, fadeIn: 0.1, fadeAt: 0.9, inten: 1.3, spin: 8 }), h: rnd(90, 160), d: d0 + i * 0.05 });
  let t = 0, done = false;
  const P = pt(0, 0);
  stage.addUpdater(dt => {
    t += dt;
    const B = unit.center();
    for (const it of items) {
      const u = (t - it.d) / fly;
      if (!it.e?.live || u < 0) continue;
      curve(S, B, it.h, Math.min(1, Math.pow(u, 1.2)), P);
      it.e.x = P.x; it.e.y = P.y;
    }
    if (!done && t >= d0 + fly + 0.1) {
      done = true;
      v.spawn(unit.root.x, unit.root.y, { frame: 'ring', ramp: heal, size: unit.height * 1.3, flat: 0.38, from: 0.3, to: 1.1, dur: 0.6, fadeAt: 0.35, inten: 1.1, layer: 'ground' });
      v.spawn(B.x, B.y, { frame: 'dot', ramp: heal, size: unit.height * 1.1, from: 0.4, to: 1.1, dur: 0.4, fadeAt: 0.3, inten: 0.8 });
      for (let i = 0; i < 5; i++) v.spawn(B.x + rnd(-30, 30), B.y + rnd(0, 40), { frame: 'dot', ramp: heal, size: rnd(14, 22), dur: rnd(0.6, 0.9), delay: i * 0.05, fadeAt: 0.5, inten: 1.2, vy: rnd(-140, -80), drag: 1 });
    }
    return t < d0 + fly + 0.15;
  });
}

/**
 * Tấm, Chiếc Hài Cung Phi (fx x_tam_slipper, at caster): chiếc hài trắng phát sáng thật to rơi từ trời xuống trước mặt người ra
 * chiêu (dx px), vừa rơi vừa xoay chậm một vòng quanh trục đứng (bóp bề ngang theo cos, lật mặt khi qua nửa vòng), quầng sáng
 * đập nhịp và lấp lánh chữ thập quanh hài; chạm đất sau params.fall giây (bằng |t|): chớp tròn, ba cột sáng, hai vòng sáng
 * lớn tỏa ra trùm cả đội, vòng trống đồng vàng, sợi sáng nối hài với từng đồng đội; rồi hài nâng lên lơ lửng và tan sau
 * params.hold giây. size bề ngang hài (px).
 */
function tamSlipper(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage), base = stage.v2;
  if (!v || !base) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_hai', color), gold = v.ramp('gold');
  const c = ctx.caster, face = c.facing, H = c.height;
  const fall = prm(ev, 'fall', 0.34), hold = prm(ev, 'hold', 0.95), size = ev.size ?? H * 2.1, total = fall + hold;
  const DROP = 600;
  // Chỗ rơi: trước mặt người ra chiêu (giữa đội và địch, dx px), ngang tâm đội theo chiều dọc khi đã biết đội.
  const land = () => {
    const m = ctx.allies.length ? ctx.allies : null;
    let y = p.feet;
    if (m) { y = 0; for (const u of m) y += u.root.y; y = y / m.length + 4; }
    return pt(p.x, y);
  };
  const L0 = land();
  const f = faced(face);
  const shoe = v.spawn(L0.x, L0.y - DROP, { frame: 'tam_shoe', ramp, size, dur: total, fadeIn: 0.2, fadeAt: 0.84, soft: 0.3, inten: 1.75, inten2: 1.5, anchorY: ancFor(face, 0.9), ...f, nvy: -0.5, streak: 0.2 });
  const halo = v.spawn(L0.x, L0.y - DROP, { frame: 'dot', ramp, size: size * 1.25, dur: total, fadeIn: 0.25, fadeAt: 0.78, inten: 0.75, inten2: 0.6 });
  const shade = v.spawn(L0.x, L0.y, { frame: 'puff', ramp: rampV('ink'), alpha: 0.3, size: size * 0.7, flat: 0.25, from: 0.3, to: 1, grow: 0.9, dur: total, fadeIn: 0.3, fadeAt: 0.8, layer: 'ink' });
  if (!shoe) return;
  const w0 = shoe.w1, h0 = shoe.h1, hw0 = halo ? halo.w1 : 0;
  let t = 0, landed = false, sp = 0, tw = 0;
  /** Lấp lánh chữ thập: hai vệt mảnh chéo nhau, bung rồi tắt nhanh. */
  const twinkle = (x: number, y: number, k: number) => {
    for (const r of [0, Math.PI / 2]) v.spawn(x, y, { frame: 'streak', ramp, size: 70 * k, stretch: 0.35, rot: r + 0.3, from: 0.2, to: 1, grow: 0.4, dur: 0.32, fadeIn: 0.05, fadeAt: 0.35, inten: 1.5, inten2: 1.0, nvx: -2, streak: 1 });
    v.spawn(x, y, { frame: 'dot', ramp, size: 26 * k, from: 0.3, to: 1, dur: 0.3, fadeAt: 0.4, inten: 1.5 });
  };
  stage.addUpdater(dt => {
    t += dt;
    if (!shoe.live) return false;
    const L = land();
    let x: number, y: number, a: number, turn = 1;
    if (t < fall) {
      const u = t / fall;
      x = L.x + Math.sin(u * Math.PI * 1.6) * 50 * (1 - u); y = L.y - DROP * (1 - Math.pow(u, 1.6));
      a = Math.sin(u * Math.PI * 1.6 + 0.5) * 0.3 * (1 - u);
      // Xoay chậm một vòng quanh trục đứng, tới lúc chạm đất thì quay mặt đúng như ban đầu.
      turn = Math.cos(u * Math.PI * 2);
      sp += dt; tw += dt;
      if (sp > 0.03) { sp = 0; v.spawn(x + rnd(-30, 30), y - h0 * 0.4, { frame: 'dot', ramp, size: rnd(12, 22), dur: rnd(0.4, 0.7), fadeAt: 0.4, inten: 1.35, vy: rnd(-60, 10), vx: rnd(-40, 40) }); }
      if (tw > 0.07) { tw = 0; twinkle(x + rnd(-w0 * 0.45, w0 * 0.45), y - h0 * rnd(0.1, 0.9), rnd(0.7, 1.1)); }
    } else {
      const u = t - fall;
      if (!landed) {
        landed = true;
        const ms = mates(ctx);
        const span = ms.reduce((s2, m) => Math.max(s2, Math.abs(m.root.y - L.y) / 0.4, Math.abs(m.root.x - L.x)), 80);
        v.spawn(L.x, L.y - h0 * 0.4, { frame: 'dot', ramp, size: size * 1.6, from: 0.3, to: 1.2, dur: 0.32, fadeIn: 0.02, fadeAt: 0.25, inten: 0.8 });
        v.spawn(L.x, L.y, { frame: 'ring', ramp, size: span * 2 + 260, flat: 0.4, from: 0.12, to: 1.1, dur: 0.8, fadeAt: 0.45, inten: 1.45, layer: 'ground' });
        v.spawn(L.x, L.y, { frame: 'ring', ramp: gold, size: span * 1.6 + 200, flat: 0.4, from: 0.15, to: 1.0, dur: 1.2, delay: 0.1, fadeAt: 0.5, inten: 1.2, layer: 'ground', spin: 0.5 });
        v.spawn(L.x, L.y, { frame: 'dot', ramp, size: span * 2 + 260, flat: 0.4, from: 0.3, to: 1.05, dur: 1.1, fadeIn: 0.05, fadeAt: 0.5, inten: 0.32, layer: 'ground' });
        v.spawn(L.x, L.y, { frame: 'puff', ramp: rampV('ink'), alpha: 0.3, size: span * 2 + 240, flat: 0.36, from: 0.5, to: 1.05, dur: 1.2, fadeAt: 0.55, layer: 'ink' });
        base.sigil(L.x, L.y, { frame: 'dv_drum', size: span * 1.2 + 180, ramp: base.ramp('gold'), inten: 1.15, dur: 1.3, spin: 0.6 * face });
        for (const [dx2, sz, it] of [[0, 640, 1.3], [-24, 420, 0.9], [24, 420, 0.9]] as const) v.spawn(L.x + dx2, L.y - sz * 0.42, { frame: 'streak', ramp, size: sz, stretch: 0.55, rot: -Math.PI / 2, from: 0.4, to: 1.1, dur: 0.7, fadeAt: 0.35, inten: it });
        for (let i = 0; i < 14; i++) { const a2 = rnd(0, 6.28), s2 = rnd(180, 420); v.spawn(L.x, L.y - h0 * 0.5, { frame: 'dot', ramp, size: rnd(14, 26), dur: rnd(0.5, 0.9), fadeAt: 0.5, inten: 1.35, vx: Math.cos(a2) * s2, vy: Math.sin(a2) * s2 * 0.5 - 160, drag: 2.5 }); }
        for (let i = 0; i < 4; i++) twinkle(L.x + rnd(-w0 * 0.5, w0 * 0.5), L.y - h0 * rnd(0.2, 1.0), 1.3);
        // Sợi sáng từ hài tới từng đồng đội (vầng sáng che đội).
        for (const m of ms) strip(stage, () => pt(shoe.live ? shoe.x : L.x, (shoe.live ? shoe.y : L.y) - h0 * 0.45), () => m.center(), { go: 0.16, hold: 0.45, fade: 0.4, width: 26, ramp: base.ramp('gold'), inten: 1.2, flow: 2.6, ground: false, bulge: 60 });
      }
      // Nảy một nhịp rồi nâng lên lơ lửng, xoay nhẹ, lấp lánh thưa.
      x = L.x; y = L.y - Math.sin(Math.min(1, u / 0.2) * Math.PI) * 24 - expoOut(Math.max(0, u - 0.2) / 0.6) * 46;
      a = Math.sin(u * 4) * 0.06;
      tw += dt;
      if (tw > 0.16 && u < hold * 0.7) { tw = 0; twinkle(x + rnd(-w0 * 0.45, w0 * 0.45), y - h0 * rnd(0.1, 0.8), 0.9); }
    }
    // turn < 0: đang quay lưng (lật mặt), bề ngang bóp theo |cos|.
    const fr = faced(turn >= 0 ? face : -face, a);
    shoe.x = x; shoe.y = y; shoe.rot = fr.rot; shoe.flipY = fr.flipY;
    shoe.ancY = ancFor(turn >= 0 ? face : -face, 0.9);
    shoe.w0 = shoe.w1 = w0 * Math.max(0.12, Math.abs(turn));
    shoe.h0 = shoe.h1 = h0;
    if (halo?.live) { const k = 0.9 + 0.12 * Math.sin(t * 18); halo.x = x; halo.y = y - h0 * 0.45; halo.w0 = halo.w1 = halo.h0 = halo.h1 = hw0 * k; }
    if (shade?.live) { shade.x = x; shade.y = L.y; }
    return t < total;
  });
}

/**
 * Tấm (fx x_tam_badge, at allies): chiếc hài nhỏ bật lên trên đầu từng đồng đội (dấu "được ưu tiên"), bóng sáng che người
 * (khiên) và đốm vàng bay lên (tăng công). dur thời gian.
 */
function tamBadge(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_hai', color);
  const unit = p.unit, h = unit?.height ?? ctx.caster.height, dur = ev.dur ?? 1.1, d = (ctx.allies.indexOf(unit as UnitView) + 1) * 0.04;
  const face = unit?.facing ?? ctx.caster.facing;
  const B = unit ? unit.head() : pt(p.x, p.y - h * 0.5);
  const badge = v.spawn(B.x, B.y - 30, { frame: 'tam_shoe', ramp, size: h * 0.6, dur, delay: d, from: 0.3, to: 1, grow: 0.25, fadeIn: 0.1, fadeAt: 0.7, inten: 1.45, inten2: 1.25, ...faced(face, -0.2), unit, nvy: -0.5 });
  const c = unit ? unit.center() : pt(p.x, p.y);
  v.spawn(c.x, c.y, { frame: 'dot', ramp, size: h * 1.6, dur: dur * 1.1, delay: d, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.12, fadeAt: 0.6, inten: 0.42, inten2: 0.35, alpha: 0.9, unit, nvy: -0.4, ns: 0.6 });
  v.spawn(p.x, p.feet, { frame: 'ring', ramp, size: h * 1.4, flat: 0.38, from: 0.3, to: 1.1, dur: 0.7, delay: d, fadeAt: 0.4, inten: 1.0, layer: 'ground' });
  for (let i = 0; i < 6; i++) v.spawn(c.x + rnd(-h * 0.3, h * 0.3), p.feet - rnd(0, 20), { frame: 'streak', ramp, size: rnd(60, 100), stretch: 0.25, rot: -Math.PI / 2, dur: rnd(0.5, 0.8), delay: d + 0.1 + i * 0.06, fadeAt: 0.4, inten: 1.2, vy: rnd(-260, -160), nvx: -3, streak: 1 });
  if (!badge) return;
  let t = -d;
  stage.addUpdater(dt => { t += dt; if (t > 0 && badge.live) badge.oy = (unit ? B.y - unit.root.y : 0) - 48 - Math.sin(t * 6) * 6; return t < dur; });
}

/**
 * Sơn Tinh, Bốc Đồi Đắp Đê (fx x_son_tinh_beast, at caster): voi linh thể chồm hai chân trước sau lưng người ra chiêu, giữ thế
 * rướn, dậm xuống lúc params.stomp giây (bằng |t|): ngả người tới trước, nén, đất nổ dưới chân. size cao voi (px).
 */
function stBeast(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'earth', color), earth = v.ramp('earth');
  const c = ctx.caster, face = c.facing, H = c.height;
  const stomp = prm(ev, 'stomp', 0.44), total = stomp + prm(ev, 'after', 0.7), size = ev.size ?? H * 2.4;
  // Sau lưng và lùi sâu (phía trên màn) để thân voi không chìm sau con rối; vẽ trên con rối, mờ như linh thể.
  const x = c.root.x - face * H * 0.55, y = c.root.y - H * 0.3;
  const e = v.spawn(x, y + 60, { frame: 'sti_elephant', ramp, size, dur: total, fadeIn: 0.18, fadeAt: 0.72, soft: 0.3, inten: 1.5, inten2: 1.3, anchorY: ancFor(face, 0.95), ...faced(face), nvy: -0.3, streak: 0.25 });
  v.spawn(x, y, { frame: 'puff', ramp: rampV('ink'), alpha: 0.3, size: size * 0.75, flat: 0.25, dur: total, fadeIn: 0.15, fadeAt: 0.7, layer: 'ink' });
  if (!e) return;
  const w0 = e.w1, h0 = e.h1;
  let t = 0, hit = false;
  stage.addUpdater(dt => {
    t += dt;
    if (!e.live) return false;
    let a: number, sy = 1, dy = 0;
    if (t < stomp) {
      const u = t / stomp;
      dy = 60 * (1 - expoOut(u * 1.6));
      a = -0.16 * Math.sin(Math.min(1, u * 1.3) * Math.PI * 0.5) - 0.03 * Math.sin(t * 22) * u;
    } else {
      const u = Math.min(1, (t - stomp) / 0.1);
      a = -0.16 + 0.42 * expoOut(u);
      sy = 1 - 0.1 * Math.sin(Math.min(1, (t - stomp) / 0.22) * Math.PI);
      if (!hit) {
        hit = true;
        const fx = x + face * size * 0.32;
        v.spawn(fx, y, { frame: 'ring', ramp: earth, size: 360, flat: 0.4, from: 0.2, to: 1.2, dur: 0.6, fadeAt: 0.35, inten: 1.15, layer: 'ground' });
        v.spawn(fx, y, { frame: 'puff', ramp: earth, size: 260, flat: 0.4, from: 0.4, to: 1.2, dur: 0.7, fadeAt: 0.4, inten: 0.8, layer: 'ground', nvx: -0.5 });
        for (let i = 0; i < 8; i++) { const a2 = rnd(-Math.PI, 0); v.spawn(fx + rnd(-40, 40), y, { frame: 'puff', ramp: rampV('ink'), alpha: 0.35, size: rnd(70, 120), flat: 0.5, from: 0.4, to: 1.3, dur: 0.7, fadeAt: 0.4, layer: 'ink', vx: Math.cos(a2) * 260, vy: Math.sin(a2) * 60, drag: 3 }); }
      }
    }
    e.y = y + dy;
    e.rot = faced(face, a).rot;
    e.w0 = e.w1 = w0 * (2 - sy); e.h0 = e.h1 = h0 * sy;
    return t < total;
  });
}

/**
 * Sơn Tinh (fx x_son_tinh_hill, at targetFeet): đồi đất trồi vọt lên dưới chân từng mục tiêu (hất lùi), đứng một lúc rồi lún,
 * vòng chấn và bụi đất. size bề ngang đồi (phần chiều cao mục tiêu).
 */
function stHill(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_nui', color), earth = v.ramp('earth');
  const unit = p.unit, h = unit?.height ?? ctx.caster.height, size = (ev.size ?? 1.5) * h, dur = ev.dur ?? 0.9, d = ev.delay ?? 0;
  const x = unit ? unit.root.x : p.x, y = p.feet + 2;
  const e = v.spawn(x, y + 50, { frame: 'dv_mountain', ramp, size, dur, delay: d, fadeIn: 0.06, fadeAt: 0.62, soft: 0.3, inten: 1.0, inten2: 0.8, from: 0.6, to: 1, grow: 0.2, anchorY: 1, layer: 'ground', nvy: 0.6, streak: 0.3 });
  v.spawn(x, y, { frame: 'ring', ramp: earth, size: size * 1.2, flat: 0.38, from: 0.2, to: 1.15, dur: 0.5, delay: d, fadeAt: 0.3, inten: 1.1, layer: 'ground' });
  v.spawn(x, y, { frame: 'puff', ramp: rampV('ink'), alpha: 0.35, size: size * 1.1, flat: 0.35, from: 0.5, to: 1.1, dur: dur, delay: d, fadeAt: 0.5, layer: 'ink' });
  for (let i = 0; i < 5; i++) v.spawn(x + rnd(-size * 0.3, size * 0.3), y - rnd(10, 40), { frame: 'dot', ramp: earth, size: rnd(16, 26), dur: rnd(0.5, 0.8), delay: d, fadeAt: 0.6, inten: 1.1, vx: rnd(-160, 160), vy: rnd(-520, -320), ay: 1600 });
  if (!e) return;
  let t = -d;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    if (!e.live) return false;
    const sink = t > dur * 0.6 ? (t - dur * 0.6) / (dur * 0.4) : 0;
    e.y = y + 50 * (1 - expoOut(t / 0.12)) + sink * 40;
    return t < dur;
  });
}

/**
 * Sơn Tinh (fx x_son_tinh_dike, at allies): một đoạn đê đất trồi lên trước mặt từng đồng đội (khiên), đứng hold giây rồi lún.
 * size bề ngang đê (phần chiều cao đồng đội), dx khoảng cách trước mặt.
 */
function stDike(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_nui', color);
  const unit = p.unit, h = unit?.height ?? ctx.caster.height, face = ctx.caster.facing;
  const size = (ev.size ?? 1.3) * h, hold = ev.hold ?? 1.1, d = (Math.max(0, ctx.allies.indexOf(unit as UnitView))) * 0.05;
  const x = (unit ? unit.root.x : p.x) + face * h * prm(ev, 'ahead', 0.5), y = p.feet + 10;
  const e = v.spawn(x, y + 40, { frame: 'sti_dike', ramp, size, dur: hold, delay: d, fadeIn: 0.08, fadeAt: 0.7, soft: 0.3, inten: 1.2, inten2: 1.0, from: 0.7, to: 1, grow: 0.25, anchorY: 1, layer: 'glow', nvx: 0.3 * face, streak: 0.3 });
  v.spawn(x, y, { frame: 'puff', ramp: rampV('ink'), alpha: 0.32, size: size * 0.9, flat: 0.3, dur: hold, delay: d, fadeAt: 0.6, layer: 'ink' });
  v.spawn(x, y, { frame: 'puff', ramp, size: size * 0.9, flat: 0.3, from: 0.4, to: 1.1, dur: 0.6, delay: d, fadeAt: 0.3, inten: 0.5, layer: 'ground', nvx: -0.5 });
  const c = unit ? unit.center() : pt(p.x, p.y);
  v.spawn(c.x, c.y, { frame: 'dot', ramp, size: h * 1.4, dur: hold, delay: d + 0.12, from: 0.6, to: 1, fadeIn: 0.2, fadeAt: 0.6, inten: 0.24, alpha: 0.8, unit, ns: 0.6 });
  if (!e) return;
  let t = -d;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    if (!e.live) return false;
    const sink = t > hold * 0.7 ? (t - hold * 0.7) / (hold * 0.3) : 0;
    e.y = y + 40 * (1 - expoOut(t / 0.16)) + sink * 30;
    return t < hold;
  });
}

/**
 * Thủy Tinh, Lũ Về Theo Cột (fx x_thuy_tinh_flood, at caster): ba lớp sóng lũ (một ngọn sóng lớn và hai sóng nhỏ) dâng sau lưng
 * người ra chiêu rồi cuộn dọc cột, ngọn đầu tới mục tiêu gần nhất đúng params.lead giây (bằng |t|), chạy tiếp quá mục tiêu xa
 * nhất rồi đổ; dải nước dưới sàn theo cột, bọt văng. size cao sóng lớn (px).
 */
function ttiFlood(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage), base = stage.v2;
  if (!v || !base) return;
  const ramp = v.ramp(ev.ramp ?? 'water', color);
  const c = ctx.caster, face = c.facing, H = c.height;
  const lead = prm(ev, 'lead', 0.3), size = ev.size ?? H * 2.6, it = ev.power ?? 1;
  const sx = c.root.x, sy = c.root.y;
  // Hướng cột: tới mục tiêu chính (đủ danh sách sau mốc chạm thì lấy xa nhất).
  const span = () => {
    const ts = foes(ctx).length ? foes(ctx) : ctx.targets;
    let near = 260, far = 420, dx = face, dy = 0;
    if (ts.length) {
      const t0 = ts[0]!; const l = Math.hypot(t0.root.x - sx, t0.root.y - sy) || 1; dx = (t0.root.x - sx) / l; dy = (t0.root.y - sy) / l;
      near = Infinity; far = 0;
      for (const u of ts) { const d = (u.root.x - sx) * dx + (u.root.y - sy) * dy; near = Math.min(near, d); far = Math.max(far, d); }
    }
    return { near, far, dx, dy };
  };
  const s0 = span();
  const w = waveOpts(face);
  const rows: Array<{ e: V2El | null; frame: string; sz: number; off: number; lag: number; side: number; puff: number }> = [
    { e: null, frame: 'dv_bigwave', sz: size, off: 0, lag: 0, side: 0, puff: 0 },
    { e: null, frame: 'dv_wave', sz: size * 0.5, off: -70, lag: 0.05, side: -38, puff: 0 },
    { e: null, frame: 'dv_wave', sz: size * 0.45, off: -40, lag: 0.08, side: 40, puff: 0 }
  ];
  const back = 90, go = lead + 0.32;
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    const S = span();
    for (const r of rows) {
      const tt = t - r.lag;
      if (tt < 0) continue;
      // Tới mục tiêu gần nhất ở lead giây (chậm lúc dâng, nhanh dần), rồi lao tiếp quá mục tiêu xa nhất.
      const d = tt < lead ? -back + (S.near - r.sz * 0.25 + back) * Math.pow(tt / lead, 1.5) : S.near - r.sz * 0.25 + (S.far + 200 - S.near) * Math.min(1.1, (tt - lead) / (go - lead));
      const x = sx + S.dx * (d + r.off) - S.dy * r.side, y = sy + S.dy * (d + r.off) + S.dx * r.side * 0.5 + 6;
      if (!r.e) {
        r.e = v.spawn(x, y, { frame: r.frame, ramp, size: r.sz, from: 0.3, to: 1, grow: 0.35, dur: go + 0.2, fadeIn: 0.12, fadeAt: 0.72, soft: 0.3, inten: it * 1.05, inten2: it * 0.75, ...w, nvy: 1.4, streak: 0.5 });
        if (!r.e) continue;
      }
      if (r.e.live) { r.e.x = x; r.e.y = y; }
      if (tt - r.puff > 0.045 && tt < go) {
        r.puff = tt;
        v.spawn(x - face * r.sz * 0.2, y, { frame: 'puff', ramp, size: r.sz * 0.6, flat: 0.32, from: 0.6, to: 1.15, dur: 0.6, fadeIn: 0.1, fadeAt: 0.35, inten: it * 0.6, layer: 'ground', nvx: -0.8 });
        v.spawn(x + face * r.sz * 0.2, y - r.sz * 0.45 * (r.frame === 'dv_bigwave' ? 0.6 : 1), { frame: 'dot', ramp, size: rnd(14, 26), dur: 0.5, fadeAt: 0.5, inten: it * 1.2, vx: face * rnd(80, 260), vy: rnd(-320, -160), ay: 1200 });
      }
    }
    return t < go + 0.3;
  });
  // Nước dâng dưới chân lúc gom, dải nước trên sàn theo cột tới quá mục tiêu xa nhất.
  v.spawn(sx, sy, { frame: 'ring', ramp, size: 280, flat: 0.38, from: 0.2, to: 1.2, dur: 0.6, fadeAt: 0.35, inten: it, layer: 'ground' });
  strip(stage, () => pt(sx - s0.dx * 40, sy - s0.dy * 40), () => { const S = span(); return pt(sx + S.dx * (S.far + 200), sy + S.dy * (S.far + 200)); }, { go: lead + 0.15, hold: 0.55, fade: 0.5, width: ev.width ?? 130, ramp, inten: 0.7, flow: 3.2, ground: true, wob: 10 });
}

/**
 * Lạc Long Quân, Năm Mươi Con Xuống Biển (fx x_lac_long_quan_sea, at caster): biển dâng sau lưng (ba ngọn sóng lớn) và hai hàng
 * sóng con (mỗi đứa một con sóng, count ngọn) tràn qua cả sân theo hướng đánh, hàng đầu tới hàng địch gần nhất đúng params.lead
 * giây (bằng |t|), cuốn qua hàng cuối rồi đổ; vệt nước và bọt dưới chân sóng. width bề ngang sân phủ (px).
 */
function llqSea(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_bien', color), foam = v.ramp('water'), it = ev.power ?? 1;
  const c = ctx.caster, face = c.facing, H = c.height;
  const { dx, dy } = aimDir(ctx);
  const px = -dy, py = dx;
  const n = ev.count ?? 14, span = ev.width ?? 640, lead = prm(ev, 'lead', 0.36), go = lead + 0.45;
  const sx = c.root.x, sy = c.root.y;
  const reach = () => {
    let near = 240, far = 380;
    const ts = foes(ctx).length ? foes(ctx) : ctx.targets;
    if (ts.length) { near = Infinity; far = 0; for (const u of ts) { const d = (u.root.x - sx) * dx + (u.root.y - sy) * dy; near = Math.min(near, d); far = Math.max(far, d); } }
    return { near, far };
  };
  const w = waveOpts(face);
  type Wv = { e: V2El | null; frame: string; off: number; d0: number; sz: number; t0: number; puff: number; big: boolean };
  const waves: Wv[] = [];
  for (let i = 0; i < 3; i++) waves.push({ e: null, frame: 'dv_bigwave', off: (i - 1) * span * 0.36, d0: -260 - (i % 2) * 40, sz: H * rnd(2.6, 3.0), t0: i * 0.05, puff: 0, big: true });
  for (let r = 0; r < 2; r++) for (let i = 0; i < n / 2; i++) {
    const f = (i + (r ? 0.5 : 0)) / (n / 2 - 0.5) - 0.5;
    waves.push({ e: null, frame: 'dv_wave', off: f * span + rnd(-14, 14), d0: -90 - r * 80 - Math.abs(f) * 30 + rnd(-15, 15), sz: H * rnd(0.85, 1.15) * (r ? 0.85 : 1), t0: rnd(0, 0.08) + r * 0.05, puff: 0, big: false });
  }
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    const R = reach();
    for (const s of waves) {
      const tt = t - s.t0;
      if (tt < 0) continue;
      const hitD = R.near - (s.big ? 160 : 30);
      const d = tt < lead ? s.d0 + (hitD - s.d0) * Math.pow(tt / lead, 1.6) : hitD + (R.far + 260 - hitD) * Math.min(1.1, (tt - lead) / (go - lead));
      const x = sx + dx * d + px * s.off, y = sy + dy * d + py * s.off * 0.5 + (s.big ? -8 : 4);
      if (!s.e) {
        s.e = v.spawn(x, y, { frame: s.frame, ramp: s.big ? ramp : foam, size: s.sz, from: 0.25, to: 1, grow: 0.35, dur: go + 0.2 - s.t0, fadeIn: 0.12, fadeAt: s.big ? 0.66 : 0.74, soft: 0.3, inten: it * (s.big ? 0.8 : 0.85), inten2: it * 0.55, ...w, nvy: 1.4, streak: 0.5, layer: s.big ? 'ground' : 'glow' });
        if (!s.e) continue;
      }
      if (s.e.live) { s.e.x = x; s.e.y = y; }
      if (tt < go && tt - s.puff > (s.big ? 0.06 : 0.1)) {
        s.puff = tt;
        v.spawn(x, y, { frame: 'puff', ramp: foam, size: s.sz * (s.big ? 0.5 : 0.8), flat: 0.32, from: 0.6, to: 1.15, dur: 0.6, fadeIn: 0.1, fadeAt: 0.35, inten: it * 0.35, layer: 'ground', nvx: -0.8 });
        if (!s.big && Math.random() < 0.5) v.spawn(x + rnd(-20, 20), y - s.sz * 0.6, { frame: 'dot', ramp: foam, size: rnd(14, 24), dur: 0.45, fadeAt: 0.5, inten: it * 1.2, vx: dx * rnd(120, 260), vy: rnd(-280, -140), ay: 1100 });
      }
    }
    return t < go + 0.3;
  });
  v.spawn(sx, sy, { frame: 'ring', ramp: foam, size: 300, flat: 0.38, from: 0.2, to: 1.2, dur: 0.6, fadeAt: 0.35, inten: it, layer: 'ground' });
  v.spawn(sx, sy, { frame: 'puff', ramp: rampV('ink'), alpha: 0.25, size: 320, flat: 0.34, from: 0.4, to: 1.2, dur: 0.9, fadeAt: 0.5, layer: 'ink' });
}

/**
 * Lạc Long Quân (fx x_lac_long_quan_whirl, at targetFeet): xoáy nước nằm dưới chân từng địch (làm chậm), mở ra nhanh, xoay
 * suốt dur giây rồi tan, bọt sủi quanh mép. size theo chiều cao mục tiêu.
 */
function llqWhirl(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_bien', color), foam = v.ramp('water');
  const unit = p.unit, h = unit?.height ?? ctx.caster.height, dur = ev.dur ?? 1.3, size = (ev.size ?? 1.6) * h, d = ev.delay ?? 0;
  const o = { unit: unit ?? null };
  v.spawn(p.x, p.feet, { frame: 'llq_whirl', ramp, size, flat: 0.4, from: 0.3, to: 1, grow: 0.3, dur, delay: d, fadeIn: 0.12, fadeAt: 0.6, soft: 0.3, inten: ev.power ?? 1.1, inten2: 0.8, spin: -5 * ctx.caster.facing, layer: 'ground', ...o });
  v.spawn(p.x, p.feet, { frame: 'puff', ramp: rampV('ink'), alpha: 0.3, size: size * 1.05, flat: 0.38, dur, delay: d, fadeAt: 0.6, layer: 'ink', ...o });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.28;
    v.spawn(p.x + Math.cos(a) * size * 0.4, p.feet + Math.sin(a) * size * 0.16, { frame: 'dot', ramp: foam, size: rnd(14, 22), dur: rnd(0.5, 0.8), delay: d + 0.2 + i * 0.12, fadeAt: 0.5, inten: 1.2, vy: rnd(-90, -50) });
  }
}

/**
 * Âu Cơ, Năm Mươi Con Lên Núi (fx x_au_co_flock, at caster): count chim Lạc linh thể (3 khung vỗ cánh) bay vòng trên đầu người
 * ra chiêu suốt pha gom, tới params.launch giây (bằng |t|) thì mỗi con bay vồng tới một đồng đội (đủ danh sách sau mốc chạm),
 * lượn một vòng trên đầu, rắc đốm hồi máu rồi vút lên trời tan. size sải cánh (px).
 */
function aucFlock(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_tien', color), heal = v.ramp('dv_trang');
  const c = ctx.caster, H = c.height;
  const n = ev.count ?? 5, launch = prm(ev, 'launch', 0.42), fly = prm(ev, 'fly', 0.36), circle = prm(ev, 'circle', 0.5), size = ev.size ?? H * 1.35;
  const total = launch + fly + circle + 0.45;
  type B = { e: V2El | null; ph: number; r: number; to: UnitView | null; from: Pt; lx: number; px: number; py: number; healed: boolean; trail: number };
  const birds: B[] = [];
  for (let i = 0; i < n; i++) birds.push({ e: v.spawn(c.root.x, c.root.y - H * 1.4, { frame: 'auc_bird0', ramp, size: size * rnd(0.85, 1.1), dur: total - i * 0.03, delay: i * 0.04, fadeIn: 0.25, fadeAt: 0.86, soft: 0.3, inten: 1.5, inten2: 1.3, nvx: -1.2, streak: 0.4 }), ph: (i / n) * 6.28, r: rnd(100, 140), to: null, from: pt(0, 0), lx: 0, px: 0, py: 0, healed: false, trail: 0 });
  let t = 0;
  const P = pt(0, 0);
  stage.addUpdater(dt => {
    t += dt;
    const m = c.center();
    const allies = mates(ctx);
    birds.forEach((b, i) => {
      const e = b.e;
      if (!e?.live) return;
      let x: number, y: number;
      if (t < launch) {
        // Bay vòng elip trên đầu, nâng dần.
        const a = b.ph + t * 5.5;
        x = m.x + Math.cos(a) * b.r; y = m.y - H * (0.95 + 0.25 * Math.min(1, t * 3)) + Math.sin(a) * b.r * 0.32;
      } else {
        if (!b.to) { b.to = allies[i % allies.length] ?? c; b.from = pt(e.x, e.y); }
        const tc = b.to.center(), top = pt(tc.x, tc.y - b.to.height * 0.95);
        const u = t - launch;
        if (u < fly) { curve(b.from, top, 120, Math.pow(u / fly, 1.1), P); x = P.x; y = P.y; }
        else if (u < fly + circle) {
          const a = ((u - fly) / circle) * 6.28 + b.ph;
          x = top.x + Math.cos(a) * 60; y = top.y + Math.sin(a) * 18;
          if (!b.healed) {
            b.healed = true;
            const to = b.to;
            v.spawn(to.root.x, to.root.y, { frame: 'ring', ramp: heal, size: to.height * 1.3, flat: 0.38, from: 0.3, to: 1.1, dur: 0.6, fadeAt: 0.35, inten: 1.1, layer: 'ground' });
            for (let k = 0; k < 4; k++) v.spawn(tc.x + rnd(-24, 24), tc.y + rnd(0, 40), { frame: 'dot', ramp: heal, size: rnd(14, 22), dur: rnd(0.6, 0.9), delay: k * 0.05, fadeAt: 0.5, inten: 1.2, vy: rnd(-150, -80), drag: 1 });
          }
        } else { const k = u - fly - circle; x = top.x + 60 + k * 200; y = top.y - k * k * 900 - k * 160; }
      }
      const vx = x - b.px;
      b.px = x; b.py = y;
      const dir = Math.abs(vx) > 0.4 ? Math.sign(vx) : c.facing;
      e.x = x; e.y = y;
      const fr = faced(dir, 0);
      e.rot = fr.rot; e.flipY = fr.flipY;
      e.frame = frameOf(v, 'auc_bird' + [0, 1, 2, 1][Math.floor(t * 14 + i) % 4]);
      b.trail += dt;
      if (b.trail > 0.05) { b.trail = 0; v.spawn(x - dir * size * 0.3, y, { frame: 'streak', ramp, size: size * 0.5, stretch: 0.3, dur: 0.25, fadeAt: 0.2, inten: 1.0, rot: dir > 0 ? 0 : Math.PI, flipY: dir < 0, nvx: -3, streak: 1 }); }
    });
    return t < total;
  });
}

/**
 * Âu Cơ (fx x_au_co_range, at caster): dãy núi lớn trồi vọt lên sau cả đội (phía trên màn, lớp đất, dưới con rối) cùng một
 * dãy núi xa mờ hơn lệch sau lưng (hai lớp chiều sâu), viền sáng chân núi, biển mây dạt hai bên, đứng hold giây rồi lún và
 * tan; params.rise thời gian trồi. size bề ngang (px), power cường độ.
 */
function aucRange(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_tien', color);
  const c = ctx.caster, face = c.facing, H = c.height;
  const ms = mates(ctx);
  let bx = 0, by = 0, minX = Infinity, maxX = -Infinity;
  for (const u of ms) { bx += u.root.x; by += u.root.y; minX = Math.min(minX, u.root.x); maxX = Math.max(maxX, u.root.x); }
  bx /= ms.length; by /= ms.length;
  // Sau lưng đội theo chiều sâu (phía trên màn), giữa đội theo bề ngang.
  const x = bx + face * H * 0.35, y = Math.min(...ms.map(u => u.root.y)) - 20;
  const rise = prm(ev, 'rise', 0.26), hold = ev.hold ?? 1.3, dur = rise + hold, size = ev.size ?? Math.max(700, (maxX - minX) + H * 5);
  const it = ev.power ?? 1.15;
  const fx0 = x - face * size * 0.28, fy0 = y - 34;
  const far = v.spawn(fx0, fy0 + 90, { frame: 'auc_range', ramp, size: size * 0.8, dur: dur - 0.05, delay: 0.06, fadeIn: 0.15, fadeAt: 0.68, soft: 0.3, inten: it * 0.55, inten2: it * 0.5, anchorY: 1, layer: 'ground', nvx: -0.1, ns: 0.8 });
  const e = v.spawn(x, y + 150, { frame: 'auc_range', ramp, size, dur, fadeIn: 0.1, fadeAt: 0.72, soft: 0.3, inten: it, inten2: it * 0.85, anchorY: 1, layer: 'ground', nvx: 0.15, ns: 0.8 });
  // Viền sáng chân núi: dải sáng ngang nở ra lúc núi vọt lên.
  v.spawn(x, y - 6, { frame: 'streak', ramp, size: size * 1.05, stretch: 1.4, from: 0.3, to: 1.05, grow: 0.3, dur: rise + 0.5, fadeIn: 0.05, fadeAt: 0.45, inten: it * 1.1, layer: 'ground', nvx: -2, streak: 1 });
  // Biển mây dạt hai bên chân núi.
  for (let i = 0; i < 6; i++) {
    const k = (i - 2.5) / 2.5;
    v.spawn(x + k * size * 0.42, y + rnd(-6, 14), { frame: 'puff', ramp, size: size * 0.3, flat: 0.32, from: 0.5, to: 1.25, dur: dur * 0.85, delay: 0.04 + Math.abs(k) * 0.08, fadeIn: 0.15, fadeAt: 0.5, inten: it * 0.42, layer: 'ground', vx: k * 70, nvx: -0.5 * Math.sign(k || 1) });
  }
  v.spawn(bx, by, { frame: 'puff', ramp: rampV('ink'), alpha: 0.3, size: size * 0.85, flat: 0.3, dur, fadeAt: 0.6, layer: 'ink' });
  void p;
  if (!e) return;
  let t = 0;
  stage.addUpdater(dt => {
    t += dt;
    if (!e.live) return false;
    const sink = t > dur * 0.75 ? (t - dur * 0.75) / (dur * 0.25) : 0;
    // Vọt lên quá đà một chút rồi lắng (backOut), rung nhẹ lúc trồi.
    const k = Math.min(1, t / rise);
    e.y = y + 150 * (1 - backOut(k)) + sink * 50 + (t < rise ? Math.sin(t * 50) * 3 : 0);
    if (far?.live) far.y = fy0 + 90 * (1 - expoOut(Math.min(1, Math.max(0, t - 0.06) / (rise * 1.3)))) + sink * 40;
    return t < dur;
  });
}

/** Khoảng xa nhất từ người ra chiêu tới một đồng đội (px, trục dọc quy theo phối cảnh sàn), tối thiểu 160. */
function teamReach(ctx: CastCtx) {
  const c = ctx.caster;
  return mates(ctx).reduce((r, u) => Math.max(r, Math.hypot(u.root.x - c.root.x, (u.root.y - c.root.y) / 0.4)), 160);
}

/**
 * Âu Cơ (fx x_au_co_cloudwave, at caster): sóng mây hồi máu, vòng mây và hai vòng sáng nằm trên sàn tỏa từ chân Âu Cơ ra quá
 * cả đội trong dur giây, mây cuộn dạt theo hướng tỏa. count số cụm mây, power cường độ.
 */
function aucCloudWave(stage: FxStage, ev: FxEvent, _p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_tien', color), it = ev.power ?? 1;
  const c = ctx.caster, x = c.root.x, y = c.root.y, go = ev.dur ?? 0.55;
  const R = teamReach(ctx) * 0.75 + 90;
  const n = ev.count ?? 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd(-0.1, 0.1);
    const sp = R / go;
    v.spawn(x, y, { frame: 'puff', ramp, size: rnd(130, 180), flat: 0.42, from: 0.4, to: 1.3, grow: 0.6, dur: go + 0.35, fadeIn: 0.06, fadeAt: 0.5, inten: it * 0.6, layer: 'ground', vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.4, drag: 1.2, rot: rnd(0, 6.28), spin: rnd(-1.5, 1.5), nvx: -0.8 });
  }
  v.spawn(x, y, { frame: 'ring', ramp, size: R * 1.7, flat: 0.4, from: 0.08, to: 1, grow: 0.7, dur: go + 0.3, fadeAt: 0.55, inten: it * 1.2, layer: 'ground' });
  v.spawn(x, y, { frame: 'ring', ramp, size: R * 1.3, flat: 0.4, from: 0.08, to: 1, grow: 0.8, dur: go + 0.5, delay: 0.1, fadeAt: 0.55, inten: it * 0.85, layer: 'ground' });
  v.spawn(x, y, { frame: 'puff', ramp: rampV('ink'), alpha: 0.26, size: R * 1.7, flat: 0.38, from: 0.2, to: 1, grow: 0.7, dur: go + 0.5, fadeAt: 0.55, layer: 'ink' });
}

/**
 * Âu Cơ (fx x_au_co_bless, at allies): cột sáng ấm dựng trên từng đồng đội được hồi máu (một cột lớn, hai cột mảnh), chớp ở
 * thân, đốm sáng bay lên, ngọn núi nhỏ mờ sau chân làm dấu tăng thủ. delay cộng thêm theo thứ tự đồng đội.
 */
function aucBless(stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) {
  const v = dvFx(stage);
  if (!v) return;
  const ramp = v.ramp(ev.ramp ?? 'dv_tien', color), it = ev.power ?? 1;
  const unit = p.unit, h = unit?.height ?? ctx.caster.height;
  const d = (ev.delay ?? 0) + Math.max(0, ctx.allies.indexOf(unit as UnitView)) * 0.05;
  const fx = unit ? unit.root.x : p.x, fy = p.feet;
  const o = { unit: unit ?? null };
  for (const [dx2, sz, k, w] of [[0, h * 3.2, 1.25, 0.6], [-h * 0.2, h * 2.2, 0.8, 0.35], [h * 0.2, h * 2.2, 0.8, 0.35]] as const) {
    v.spawn(fx + dx2, fy - sz * 0.42, { frame: 'streak', ramp, size: sz, stretch: w, rot: -Math.PI / 2, from: 0.3, to: 1.1, grow: 0.3, dur: 0.75, delay: d, fadeIn: 0.04, fadeAt: 0.4, inten: it * k, nvx: -3, streak: 1, ...o });
  }
  const c = unit ? unit.center() : pt(p.x, p.y);
  v.spawn(c.x, c.y, { frame: 'dot', ramp, size: h * 1.5, from: 0.4, to: 1.1, dur: 0.4, delay: d, fadeAt: 0.3, inten: it * 0.85, ...o });
  v.spawn(fx, fy, { frame: 'ring', ramp, size: h * 1.6, flat: 0.38, from: 0.3, to: 1.1, dur: 0.7, delay: d, fadeAt: 0.4, inten: it * 1.1, layer: 'ground', ...o });
  v.spawn(fx, fy - 4, { frame: 'dv_mountain', ramp, size: h * 1.5, anchorY: 1, from: 0.6, to: 1, grow: 0.25, dur: 1.2, delay: d + 0.08, fadeIn: 0.12, fadeAt: 0.6, inten: it * 0.6, layer: 'ground', ...o });
  for (let i = 0; i < 6; i++) v.spawn(c.x + rnd(-h * 0.3, h * 0.3), fy - rnd(0, 30), { frame: 'dot', ramp, size: rnd(14, 24), dur: rnd(0.6, 1.0), delay: d + i * 0.05, fadeAt: 0.5, inten: it * 1.3, vy: rnd(-200, -110), drag: 1 });
}

// Hiệu ứng

export const DATVIET_FX: Record<string, CustomFx> = {
  x_ong_tao_slap: ONG_TAO_FX.x_ong_tao_slap,
  x_ong_tao_leap: ONG_TAO_FX.x_ong_tao_leap,
  x_ong_tao_carphit: ONG_TAO_FX.x_ong_tao_carphit,
  x_ong_tao_shield: ONG_TAO_FX.x_ong_tao_shield,
  x_ong_tao_ledger: ONG_TAO_FX.x_ong_tao_ledger,
  x_ong_tao_pages: ONG_TAO_FX.x_ong_tao_pages,
  x_ong_tao_seal: ONG_TAO_FX.x_ong_tao_seal,
  x_ong_tao_audit: ONG_TAO_FX.x_ong_tao_audit,
  // Chú Cuội: sao vàng quay trên đầu kẻ tin chuyện bịa (choáng).
  x_chu_cuoi_stars: (stage, ev, p, _ctx, color) => {
    orbit(stage, p, ev.dur ?? 1.2, ev.count ?? 4, stage.glow, () => {
      const s = new Sprite(vfx('star'));
      s.anchor.set(0.5); s.tint = color; s.blendMode = 'add';
      return s;
    });
  },

  // Thạch Sanh: cây đàn thần hiện ra trước ngực, rung theo nhịp gảy, quầng sáng sau đàn.
  x_thach_sanh_lute: (stage, ev, p, ctx, color) => {
    const h = ctx.caster.height * 0.85;
    const face = ctx.caster.facing;
    const lute = artSprite('thach_sanh_lute', h, fbLute);
    const halo = new Sprite(vfx('glow'));
    halo.anchor.set(0.5); halo.tint = color; halo.blendMode = 'add';
    stage.glow.addChild(halo);
    stage.over.addChild(lute);
    const dur = ev.dur ?? 1.1;
    const unit = ctx.caster;
    const c0 = unit.center();
    const ox = p.x - c0.x, oy = p.y - c0.y;
    const s0 = Math.abs(lute.scale.y);
    timed(stage, dur, [lute, halo], (t, u) => {
      const c = unit.center();
      const pop = backOut(clamp01(t / 0.18));
      const fade = u > 0.85 ? (1 - u) / 0.15 : 1;
      // Rung theo nhịp gảy (khoảng 7,5 nhịp mỗi giây), tắt dần trong mỗi nhịp.
      const strum = Math.sin(t * 34) * Math.max(0, 1 - ((t * 7.5) % 1) * 2.2) * 4;
      lute.position.set(c.x + ox, c.y + oy + strum);
      lute.scale.set(s0 * pop * face, s0 * pop);
      lute.rotation = face * (-28 + strum) * DEG;
      lute.alpha = fade;
      halo.position.set(lute.x, lute.y);
      halo.scale.set(1.6 + Math.sin(t * 12) * 0.15);
      halo.alpha = 0.35 * fade;
    });
  },

  // Thạch Sanh: tim hồng quay trên đầu kẻ bị tiếng đàn mê hoặc.
  x_thach_sanh_spell: (stage, ev, p, _ctx, color) => {
    orbit(stage, p, ev.dur ?? 1.4, ev.count ?? 3, stage.over, () => heart(color, 1));
  },

  // Tấm: chim vàng anh bay ra từ sau lưng, lượn vòng trên đầu đồng đội rồi bay vút lên, rắc lông vàng.
  x_tam_bird: (stage, ev, p, ctx, color) => {
    const H = ctx.caster.height;
    const face = ctx.caster.facing;
    const h = H * 0.72;
    const up = artSprite('tam_bird_up', h, fbBird);
    const down = artSprite('tam_bird_down', h, fbBird);
    // Hai khung cắt từ cùng một sheet: dùng chung tỉ lệ để cánh cụp không phình to hơn cánh xòe.
    down.scale.copyFrom(up.scale);
    const glow = new Sprite(vfx('glow'));
    glow.anchor.set(0.5); glow.tint = color; glow.blendMode = 'add';
    stage.glow.addChild(glow);
    stage.over.addChild(up, down);
    const dur = ev.dur ?? 1.6;
    const x0 = p.x - 180 * face, y0 = p.y - H * 0.9;
    let lastX = x0, featherT = 0.1;
    const sx = up.scale.x, sy = up.scale.y;
    timed(stage, dur, [up, down, glow], (t, u) => {
      const a = ctx.allies.length ? centroid(ctx.allies) : { x: p.x + 120 * face, y: p.y - H * 0.5 };
      let x: number, y: number;
      if (u < 0.3) {
        const k = easeOut(u / 0.3);
        x = x0 + (p.x - x0) * k; y = y0 + (p.y - H * 1.45 - y0) * k - Math.sin(k * Math.PI) * 60;
      } else if (u < 0.78) {
        const k = (u - 0.3) / 0.48;
        const cx = (p.x + a.x) / 2, cy = Math.min(p.y, a.y) - H * 1.15;
        const rx = Math.max(110, Math.abs(a.x - p.x) * 0.6), ry = 46;
        const ang = Math.PI + k * Math.PI * 2 * face;
        x = cx + Math.cos(ang) * rx * face; y = cy + Math.sin(ang) * ry;
        const j = clamp01((u - 0.3) / 0.08);
        x = (p.x) * (1 - j) + x * j; y = (p.y - H * 1.45) * (1 - j) + y * j;
      } else {
        const k = (u - 0.78) / 0.22;
        const sx0 = (p.x + a.x) / 2 - Math.max(110, Math.abs(a.x - p.x) * 0.6) * face, sy0 = Math.min(p.y, a.y) - H * 1.15;
        x = sx0 + 320 * face * k; y = sy0 - 280 * k * k;
      }
      const vx = x - lastX; lastX = x;
      const dir = Math.abs(vx) > 0.3 ? Math.sign(vx) : face;
      const flapUp = Math.floor(t / 0.085) % 2 === 0;
      const fade = u > 0.85 ? (1 - u) / 0.15 : u < 0.06 ? u / 0.06 : 1;
      for (const s of [up, down]) {
        s.position.set(x, y);
        s.scale.set(sx * dir, sy);
        s.alpha = fade;
      }
      up.visible = flapUp; down.visible = !flapUp;
      glow.position.set(x, y); glow.scale.set(1.3); glow.alpha = 0.3 * fade;
      if (t >= featherT && u < 0.85) {
        featherT = t + 0.13;
        stage.dust.burst(x, y + 10, { count: 1, color: 0xffe9a0, frame: 'feather', speed: [20, 60], life: [0.7, 1.1], angle: Math.PI / 2, spread: Math.PI, gravity: 90, drag: 1.5, spin: [2, 6], size: 0.55, size2: 0.55, randomRotation: true, priority: 0 });
        stage.sparks.burst(x, y, { count: 1, color: 0xffffff, color2: color, frame: 'star', speed: [10, 40], life: [0.3, 0.5], size: 0.35, size2: 0.1, priority: 0 });
      }
    });
  },

  // Tấm: quả thị thơm hiện ra, lắc lư, rồi tan thành sao (xóa trạng thái xấu, khiên cho đồng đội).
  x_tam_thi: (stage, ev, p, _ctx, color) => {
    const fruit = artSprite('tam_thi', 64, fbThi);
    stage.over.addChild(fruit);
    const s0 = fruit.scale.x;
    const dur = ev.dur ?? 0.8;
    let popped = false;
    timed(stage, dur, [fruit], (t, u) => {
      const pop = backOut(clamp01(t / 0.2));
      fruit.position.set(p.x, p.y - Math.sin(t * 6) * 4);
      fruit.rotation = Math.sin(t * 9) * 0.18;
      fruit.scale.set(s0 * pop);
      fruit.alpha = u > 0.8 ? (1 - u) / 0.2 : 1;
      if (!popped && u > 0.8) {
        popped = true;
        stage.sparks.burst(p.x, p.y, { count: 6, color: 0xffffff, color2: color, frame: 'star', speed: [60, 200], life: [0.3, 0.6], size: 0.45, size2: 0.1, priority: 0 });
      }
    });
  },

  // Sơn Tinh: núi có mặt giận dữ trồi lên từ mặt đất (sau lưng, cao thêm theo nhịp), hoặc đỉnh núi nhỏ đâm lên dưới chân địch
  // (params.peak). Vẽ ở lớp ground nên nằm sau con rối.
  x_son_tinh_mountain: (stage, ev, p, ctx, color) => {
    const peak = ev.params?.peak === true;
    const H = ctx.caster.height * 1.9 * (ev.size ?? 1);
    const face = ctx.caster.facing;
    const m = artSprite('son_tinh_mountain', H, fbMountain, 1);
    stage.ground.addChild(m);
    const s0 = Math.abs(m.scale.y);
    const dur = ev.dur ?? 1.5;
    const rise = peak ? 0.12 : 0.32;
    let landed = false;
    timed(stage, dur, [m], (t, u) => {
      const k = rise > 0 ? clamp01(t / rise) : 1;
      // Núi to dâng hai nhịp: lên 75% rồi cao thêm.
      const grow = peak ? backOut(k) : t < rise ? easeOut(k) * 0.78 : 0.78 + backOut(clamp01((t - rise - 0.12) / 0.25)) * 0.22;
      const sink = u > 0.8 ? (u - 0.8) / 0.2 : 0;
      m.position.set(p.x, p.feet + sink * H * 0.25 + (peak ? 0 : Math.sin(t * 40) * (t < rise + 0.4 ? 2 : 0)));
      m.scale.set(s0 * face * (0.9 + grow * 0.1), s0 * Math.max(0.02, grow) * (1 - sink * 0.6));
      m.alpha = 1 - sink;
      if (!landed && t >= rise) {
        landed = true;
        stage.dust.burst(p.x, p.feet, { count: peak ? 3 : 6, color: 0xa99cb8, frame: 'dust', alpha: 0.6, speed: [80, 240], life: [0.4, 0.8], spread: Math.PI * 2, flat: 0.3, drag: 3, size: 0.7, size2: 2, fadeIn: 0.1, radius: peak ? 30 : 70, priority: 0 });
        stage.ring(p.x, p.feet, color, 0.4, peak ? 1.4 : 2.4, 0.45, 0.35);
      }
    });
  },

  // Thủy Tinh: thủy quái bằng nước trồi lên trước mặt, lắc lư, rồi lao chúi vào cụm địch sau params.strike giây và vỡ tung.
  x_thuy_tinh_serpent: (stage, ev, p, ctx, color) => {
    const H = ctx.caster.height * 1.6;
    const face = ctx.caster.facing;
    const s = artSprite('thuy_tinh_serpent', H, fbSerpent, 1);
    const halo = new Sprite(vfx('glow'));
    halo.anchor.set(0.5); halo.tint = color; halo.blendMode = 'add';
    stage.glow.addChild(halo);
    stage.over.addChild(s);
    const s0 = Math.abs(s.scale.y);
    const dur = ev.dur ?? 1.3;
    const strike = Number(ev.params?.strike ?? 0.22);
    const lunge = 0.2;
    let splashed = false, sprayT = 0.03;
    timed(stage, dur, [s, halo], (t, u) => {
      if (t < strike) {
        const k = easeOut(clamp01(t / Math.max(0.05, strike)));
        s.position.set(p.x, p.feet);
        s.scale.set(s0 * face, s0 * Math.max(0.05, k));
        s.rotation = face * Math.sin(t * 14) * 0.05;
        s.alpha = 1;
      } else if (t < strike + lunge) {
        const k = (t - strike) / lunge;
        const a = aimPoint(ctx);
        s.position.set(p.x + (a.x - p.x) * k * 0.85, p.feet + (a.y + ctx.caster.height * 0.5 - p.feet) * k);
        s.rotation = face * k * 70 * DEG;
        s.scale.set(s0 * face * (1 + k * 0.2), s0 * (1 + k * 0.2));
      } else {
        if (!splashed) {
          splashed = true;
          const a = aimPoint(ctx);
          stage.sparks.burst(a.x, a.y, { count: 14, color: 0xe0f7ff, color2: color, frame: 'tear', speed: [250, 600], life: [0.4, 0.7], angle: -Math.PI / 2, spread: Math.PI * 0.9, gravity: 1400, size: 0.7, size2: 0.4, radius: 60 });
        }
        const k = clamp01((t - strike - lunge) / 0.25);
        s.alpha = 1 - k;
        s.scale.set(s0 * face * (1.2 + k * 0.3), s0 * (1.2 - k * 0.5));
      }
      halo.position.set(s.x, s.y - H * 0.5 * Math.abs(s.scale.y / s0));
      halo.scale.set(2.2); halo.alpha = 0.25 * s.alpha;
      if (t < strike && t >= sprayT) {
        sprayT = t + 0.06;
        stage.sparks.burst(p.x, p.feet - 10, { count: 2, color: 0xe0f7ff, color2: color, frame: 'tear', speed: [120, 320], life: [0.3, 0.5], angle: -Math.PI / 2, spread: 1.2, gravity: 1200, size: 0.5, size2: 0.3, radius: 30, priority: 0 });
      }
      if (u >= 1) halo.alpha = 0;
    });
  },

  // Trạng Quỳnh: dấu hỏi to quay trên đầu kẻ nghĩ không ra câu đố (choáng).
  x_trang_quynh_puzzle: (stage, ev, p, _ctx, color) => {
    orbit(stage, p, ev.dur ?? 1.4, ev.count ?? 3, stage.over, () => {
      // BitmapText trên phông nxt-ui đã cài (chữ trắng viền mực, tô bằng tint; '?' có sẵn trong phông) thay cho Text canvas
      // mỗi lần ra chiêu.
      const t = new BitmapText({ text: '?', style: { fontFamily: 'nxt-ui', fontSize: 34 } });
      t.anchor.set(0.5); t.tint = color;
      return t;
    });
  },

  // Mai An Tiêm: quả dưa hấu nhấc từ ngực lên qua đầu, lắc vì nặng, sau dur giây quật xuống trước mặt và vỡ.
  x_mai_an_tiem_melon: (stage, ev, p, ctx, color) => {
    const H = ctx.caster.height;
    const face = ctx.caster.facing;
    const m = artSprite('mai_an_tiem_melon', H * 0.5, fbMelon);
    stage.over.addChild(m);
    const s0 = Math.abs(m.scale.y);
    const dur = ev.dur ?? 0.36;
    const drop = 0.08;
    let burst = false;
    const unit = ctx.caster;
    timed(stage, dur + drop, [m], t => {
      const x = unit.root.x + unit.body.x, feet = unit.root.y + unit.body.y;
      if (t < dur) {
        const k = easeOut(clamp01(t / (dur * 0.55)));
        m.position.set(x + face * (20 - 10 * k) + (k >= 1 ? Math.sin(t * 40) * 4 : 0), feet - H * (0.45 + 0.75 * k));
        m.rotation = Math.sin(t * 22) * 0.08 * k;
        m.scale.set(s0 * face * (0.7 + 0.3 * k), s0 * (0.7 + 0.3 * k));
      } else {
        const k = (t - dur) / drop;
        m.position.set(x + face * 70 * k, feet - H * 1.2 + (H * 1.2 - 30) * k * k);
        m.rotation = face * k * 0.6;
        if (!burst && k >= 0.999) {
          burst = true;
          m.visible = false;
          const bx = x + face * 70, by = feet - 30;
          stage.sparks.burst(bx, by, { count: 10, color: 0xff7b7b, color2: color, frame: 'tear', speed: [220, 520], life: [0.35, 0.6], angle: -Math.PI / 2, spread: Math.PI, gravity: 1400, size: 0.6, size2: 0.35 });
          stage.dust.burst(bx, by, { count: 6, color: 0x2b1a12, frame: 'shard', speed: [180, 420], life: [0.4, 0.7], angle: -Math.PI / 2, spread: Math.PI, gravity: 1500, spin: [6, 12], size: 0.35, size2: 0.3, randomRotation: true, floor: feet + 4, priority: 0 });
          stage.dust.burst(bx, by, { count: 4, color: 0x3fae4a, frame: 'shard', speed: [200, 460], life: [0.4, 0.7], angle: -Math.PI / 2, spread: Math.PI, gravity: 1500, spin: [6, 12], size: 0.6, size2: 0.5, randomRotation: true, floor: feet + 4, priority: 0 });
        }
      }
    });
  },

  // Mai An Tiêm: miếng dưa hấu bay vồng từ chỗ dưa vỡ tới từng đồng đội.
  x_mai_an_tiem_slice: (stage, ev, p, ctx) => {
    const face = ctx.caster.facing;
    const s = artSprite('mai_an_tiem_slice', ctx.caster.height * 0.22, fbSlice);
    stage.over.addChild(s);
    const s0 = Math.abs(s.scale.y);
    const x0 = ctx.caster.root.x + face * 70, y0 = ctx.caster.root.y - 40;
    const dur = ev.dur ?? 0.5;
    timed(stage, dur, [s], (t, u) => {
      const q = arcPos(x0, y0, p.x, p.y, 130, u);
      s.position.set(q.x, q.y);
      s.rotation = t * 9 * face;
      s.scale.set(s0 * face, s0);
      s.alpha = u > 0.9 ? (1 - u) / 0.1 : 1;
    });
  },

  // Lang Liêu: bánh chưng vuông và bánh giầy tròn hiện trên mâm qua đầu, sau dur giây tách thành bánh nhỏ bay tới từng đồng đội.
  x_lang_lieu_cakes: (stage, ev, p, ctx, color) => {
    const H = ctx.caster.height * (ev.size ?? 1);
    const face = ctx.caster.facing;
    const chung = artSprite('lang_lieu_banh_chung', H * 0.42, fbChung);
    const giay = artSprite('lang_lieu_banh_giay', H * 0.36, fbGiay);
    const halo = new Sprite(vfx('glow'));
    halo.anchor.set(0.5); halo.tint = color; halo.blendMode = 'add';
    stage.glow.addChild(halo);
    stage.over.addChild(chung, giay);
    const sc = Math.abs(chung.scale.y), sg = Math.abs(giay.scale.y);
    const hold = ev.dur ?? 0.2;
    const fly = 0.45;
    const minis: Container[] = [];
    let tossed = false;
    const unit = ctx.caster;
    timed(stage, hold + fly, [chung, giay, halo], t => {
      const x = unit.root.x + unit.body.x, y = unit.root.y + unit.body.y - H * 1.3;
      const pop = backOut(clamp01(t / 0.18));
      const fade = t > hold ? 1 - clamp01((t - hold) / 0.2) : 1;
      chung.position.set(x - 44 * face, y + Math.sin(t * 8) * 3);
      giay.position.set(x + 44 * face, y + Math.cos(t * 8) * 3);
      chung.scale.set(sc * pop * face, sc * pop); giay.scale.set(sg * pop * face, sg * pop);
      chung.alpha = giay.alpha = fade;
      halo.position.set(x, y); halo.scale.set(2.2 * pop); halo.alpha = 0.35 * fade;
      if (!tossed && t >= hold) {
        tossed = true;
        ctx.allies.forEach((a, i) => {
          const mini = artSprite(i % 2 ? 'lang_lieu_banh_giay' : 'lang_lieu_banh_chung', H * 0.14, i % 2 ? fbGiay : fbChung);
          stage.over.addChild(mini);
          minis.push(mini);
          const ms = Math.abs(mini.scale.y);
          const x0 = x, y0 = y;
          timed(stage, fly, [mini], (tt, u) => {
            const c = a.center();
            const q = arcPos(x0, y0, c.x, c.y, 90, u);
            mini.position.set(q.x, q.y);
            mini.rotation = tt * 6;
            mini.scale.set(ms * face, ms);
            mini.alpha = u > 0.9 ? (1 - u) / 0.1 : 1;
          });
        });
        stage.sparks.burst(x, y, { count: 6, color: 0xffffff, color2: color, frame: 'star', speed: [60, 200], life: [0.3, 0.6], size: 0.45, size2: 0.1, priority: 0 });
      }
    });
  },

  // Cóc Kiện Trời: lưỡi cóc hồng dài vụt từ miệng tới mục tiêu rồi rụt về.
  x_coc_kien_troi_tongue: (stage, ev, _p, ctx, color) => {
    const g = new Graphics();
    stage.over.addChild(g);
    const dur = ev.dur ?? 0.3;
    const unit = ctx.caster;
    const target = ctx.targets[0] ?? null;
    timed(stage, dur, [g], (_t, u) => {
      const h = unit.head();
      const mx = h.x + unit.facing * unit.height * 0.12, my = h.y + unit.height * 0.32;
      const tc = target ? target.center() : { x: mx + 220 * unit.facing, y: my };
      const ext = u < 0.35 ? easeOut(u / 0.35) : u < 0.5 ? 1 : 1 - easeOut((u - 0.5) / 0.5);
      const ex = mx + (tc.x - mx) * ext, ey = my + (tc.y - my) * ext;
      const sag = Math.sin(ext * Math.PI) * 14;
      g.clear();
      g.moveTo(mx, my).quadraticCurveTo((mx + ex) / 2, (my + ey) / 2 + sag, ex, ey).stroke({ color: OUT, width: 13, cap: 'round' });
      g.moveTo(mx, my).quadraticCurveTo((mx + ex) / 2, (my + ey) / 2 + sag, ex, ey).stroke({ color, width: 8, cap: 'round' });
      g.circle(ex, ey, 9).fill(color).stroke({ color: OUT, width: 3 });
    });
  },

  // Cóc Kiện Trời: mây giông có mặt ông trời cau có hiện trên cụm địch, trút mưa, chớp hai lần.
  x_coc_kien_troi_cloud: (stage, ev, p, ctx, color) => {
    const cloud = artSprite('coc_kien_troi_cloud', ctx.caster.height * 0.75, fbCloud);
    stage.over.addChild(cloud);
    const s0 = Math.abs(cloud.scale.y);
    const dur = ev.dur ?? 1.5;
    const w = ctx.caster.height * 1.1;
    let dropT = 0.1;
    timed(stage, dur, [cloud], (t, u) => {
      const pop = backOut(clamp01(t / 0.2));
      const fade = u > 0.82 ? (1 - u) / 0.18 : 1;
      cloud.position.set(p.x + Math.sin(t * 3) * 6, p.y + Math.sin(t * 5) * 3);
      cloud.scale.set(s0 * pop, s0 * pop);
      cloud.alpha = fade;
      const flick = (t > 0.12 && t < 0.18) || (t > 0.62 && t < 0.67);
      cloud.tint = flick ? 0xffffff : 0xdde4f0;
      // Mưa rơi từ đáy mây, phát dọc một đoạn ngang tâm ở giữa mây.
      if (t >= dropT && u < 0.8) {
        dropT = t + 0.06;
        stage.dust.burst(p.x - w / 2, p.y + ctx.caster.height * 0.25, { count: 1, color, frame: 'tear', speed: [700, 900], life: [0.35, 0.45], angle: Math.PI / 2, spread: 0.08, line: { dx: w, dy: 0 }, size: 0.5, size2: 0.4, alpha: 0.85, priority: 0 });
      }
    });
  },

  // Cóc Kiện Trời: nộ của địch hóa thành quả cầu tím bay về cóc (hút nộ).
  x_coc_kien_troi_drain: (stage, ev, p, ctx, color) => {
    const dur = ev.dur ?? 0.6;
    const orbs: Sprite[] = [];
    for (let i = 0; i < 3; i++) {
      const s = new Sprite(vfx('glow'));
      s.anchor.set(0.5); s.tint = color; s.blendMode = 'add'; s.scale.set(0.5);
      stage.glow.addChild(s);
      orbs.push(s);
    }
    const unit = ctx.caster;
    let arrived = false;
    timed(stage, dur, orbs, (_t, u) => {
      const c = unit.center();
      for (let i = 0; i < 3; i++) {
        const k = clamp01((u - i * 0.12) / 0.64);
        const q = arcPos(p.x, p.y, c.x, c.y, 70 + i * 25, easeOut(k));
        orbs[i]!.position.set(q.x, q.y);
        orbs[i]!.alpha = k <= 0 || k >= 1 ? 0 : 0.9;
        orbs[i]!.scale.set(0.45 + Math.sin(k * Math.PI) * 0.25);
      }
      if (!arrived && u > 0.85) {
        arrived = true;
        stage.sparks.burst(c.x, c.y, { count: 4, color: 0xffffff, color2: color, frame: 'spark', speed: [80, 220], life: [0.2, 0.4], stretch: 0.6, size: 0.4, size2: 0.15, priority: 0 });
      }
    });
  },

  // Sọ Dừa: vỏ dừa to bọc lấy người, lăn lông lốc tới hàng trước địch đúng mốc chạm, nảy lên rồi lăn về, bung ra.
  x_so_dua_shell: (stage, ev, p, ctx) => {
    const H = ctx.caster.height;
    const r = H * 0.34;
    const face = ctx.caster.facing;
    const shell = artSprite('so_dua_shell', r * 2, fbShell);
    stage.over.addChild(shell);
    const s0 = Math.abs(shell.scale.y);
    const go = ev.dur ?? 0.32;
    const back = Number(ev.params?.back ?? 0.42);
    const unit = ctx.caster;
    let ang = 0, lastX = p.x, puffT = 0;
    timed(stage, go + back + 0.1, [shell], t => {
      const home = { x: unit.root.x + unit.body.x, y: unit.root.y + unit.body.y };
      const a = ctx.targets.length ? centroid(ctx.targets) : { x: home.x + 240 * face, y: home.y - H * 0.5 };
      const ax = a.x - face * r * 0.6, ay = a.y + H * 0.5;
      let x: number, y: number, sc = 1;
      if (t < 0.08) { x = home.x; y = home.y; sc = backOut(t / 0.08); }
      else if (t < go) { const k = (t - 0.08) / (go - 0.08); x = home.x + (ax - home.x) * k * k; y = home.y + (ay - home.y) * k; }
      else if (t < go + back) {
        const k = (t - go) / back;
        x = ax + (home.x - ax) * easeOut(k); y = ay + (home.y - ay) * k - Math.sin(Math.min(1, k * 2.5) * Math.PI) * 60;
      } else { x = home.x; y = home.y; sc = 1 - (t - go - back) / 0.1; }
      ang += (x - lastX) / r;
      shell.position.set(x, y - r);
      shell.rotation = ang;
      shell.scale.set(s0 * Math.max(0, sc) * face, s0 * Math.max(0, sc));
      if (Math.abs(x - lastX) > 2 && t - puffT > 0.05) {
        puffT = t;
        stage.dust.burst(x, y, { count: 1, color: 0xa99cb8, frame: 'dust', alpha: 0.55, speed: [30, 90], life: [0.3, 0.5], angle: -Math.PI / 2, spread: 1.4, flat: 0.4, drag: 3, size: 0.5, size2: 1.4, priority: 0 });
      }
      lastX = x;
    });
  },

  // Chiêu Siêu Việt
  x_thanh_giong_horse: tgHorse,
  x_thach_sanh_bow: thsBow,
  x_tam_shoe: tamShoe,
  x_son_tinh_elephant: stElephant,

  // VFX v2 tuyệt kỹ (timelineV2): dải nối, luồng vật bay, tre trồi, vật rơi
  x_chu_cuoi_link: link,
  x_chu_cuoi_stream: stream,
  x_chu_cuoi_fall: fall,
  x_thanh_giong_link: link,
  x_thanh_giong_rise: rise,
  x_thanh_giong_fall: fall,
  x_thach_sanh_link: link,
  x_thach_sanh_stream: stream,
  x_tam_link: link,
  x_tam_stream: stream,
  x_tam_fall: fall,
  x_son_tinh_link: link,
  x_son_tinh_fall: fall,
  x_thuy_tinh_link: link,
  x_thuy_tinh_stream: stream,
  x_trang_quynh_link: link,
  x_trang_quynh_stream: stream,
  x_mai_an_tiem_link: link,
  x_mai_an_tiem_fall: fall,
  x_lang_lieu_link: link,
  x_lang_lieu_stream: stream,
  x_lang_lieu_fall: fall,
  x_luc_van_tien_link: link,
  x_coc_kien_troi_link: link,
  x_coc_kien_troi_fall: fall,

  x_lac_long_quan_splash: llqSplash,
  x_lac_long_quan_flood: llqFlood,
  x_lac_long_quan_link: link,
  x_lac_long_quan_fall: fall,
  x_au_co_eggsac: aucSac,
  x_au_co_egg: aucEgg,
  x_au_co_mountain: aucMountain,
  x_au_co_link: link,
  x_au_co_stream: stream,
  x_au_co_fall: fall,

  // Siêu Việt v2
  x_thanh_giong_steed: tgSteed,
  x_thanh_giong_rowfire: tgRowFire,
  x_thach_sanh_lightbow: thsLightBow,
  x_thach_sanh_eagle: thsEagle,
  x_thach_sanh_loot: thsLoot,
  x_tam_slipper: tamSlipper,
  x_tam_badge: tamBadge,
  x_son_tinh_beast: stBeast,
  x_son_tinh_hill: stHill,
  x_son_tinh_dike: stDike,
  x_thuy_tinh_flood: ttiFlood,
  x_lac_long_quan_sea: llqSea,
  x_lac_long_quan_whirl: llqWhirl,
  x_au_co_flock: aucFlock,
  x_au_co_range: aucRange,
  x_au_co_cloudwave: aucCloudWave,
  x_au_co_bless: aucBless
};
