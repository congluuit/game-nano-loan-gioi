// Hiệu ứng riêng (fx x_<heroId>_<tên>) của tướng phe Giang Hồ, do task VFX phe này viết. Mỗi hàm chạy một lần cho mỗi điểm đặt
// của sự kiện; cần chạy theo thời gian thì dùng stage.addUpdater. Ảnh sinh vật hay vật thể lớn phải là art.
// Đạo cụ (dép, bát, chuông, vò rượu, chén, thùng hàng, mặt nạ, bao tải) là art ở public/vfx/<heroId>_*.webp, cắt từ
// art/vfx/giangho/props_v1.png bằng build_props.py. Hình nhỏ không có mặt mũi (tim, đồng xu, thái cực, băng dán, bóng
// thoại) vẽ bằng canvas lúc dùng lần đầu. Đốm sáng bay (hút nộ, hút máu, dòng rượu) mượn pool sprite add của FxStage, đạo cụ
// và chữ dùng pool riêng của file này (cấp một lần cho mỗi FxStage, trả lại khi xong hoặc khi clear).
// Tham số chung qua ev: dur, size (nhân cỡ), count, color, color2, height, params.
import { BitmapText, Container, Sprite, Texture } from 'pixi.js';
import type { CastCtx, FxStage } from '../FxStage';
import type { UnitView } from '../../UnitView';
import type { FxEvent } from '../types';
import type { VfxFrame } from '../atlas';
import type { CustomFx } from './types';
import { atlasPack, texPack } from '../packs';
import type { PackHandle, V2Atlas } from '../packs';
import { registerRamp } from '../material/ramps';
import type { RampName } from '../material/ramps';
import { expoOut, V2Fx } from '../material/V2Fx';
import { mat } from '../material/VfxBatch';
import type { V2Rect, V2Tex } from '../material/tex';
// Đại Hiệp Đòi Nợ ở file riêng, atlas riêng public/vfx/p51/dai_hiep_doi_no/.
import { DAI_HIEP_DOI_NO_FX } from './heroes/dai_hiep_doi_no';

// Dải màu riêng của phe (VFX v2)
// Mốc 0 đen, bậc giữa là màu chủ đạo của chiêu, mốc cuối ngà gần trắng (chỉ hiện ở chỗ chồng lớp). Đã hạ bão hòa.
/** Ngụy Quân Tử: lam tím nhạt, sắc "chính khí" giả. */
registerRamp('gh_quantu', [[0, 0x000000], [0.2, 0x10123a], [0.45, 0x3e4c9a], [0.68, 0x8a9ad8], [0.86, 0xcdd4f4], [1, 0xf8f9ff]]);
/** Công Tử Si Tình: hồng đỏ thẫm của tình đơn phương (đậm hơn sakura). */
registerRamp('gh_tinh', [[0, 0x000000], [0.2, 0x2e0612], [0.45, 0x9a2446], [0.68, 0xd8667e], [0.86, 0xf4bcc6], [1, 0xfff4f4]]);
/** Tiểu Lưu Manh: đồng cũ (tiền giật được). */
registerRamp('gh_dong', [[0, 0x000000], [0.2, 0x2a1406], [0.45, 0x8e5220], [0.68, 0xcc8c4a], [0.86, 0xeccb96], [1, 0xfff6e6]]);
/** Hòa Thượng Thiếu Lâm: nghệ cà sa, cam vàng trầm. */
registerRamp('gh_thieulam', [[0, 0x000000], [0.18, 0x301606], [0.42, 0x9c5a10], [0.66, 0xdc9634], [0.85, 0xf4d28c], [1, 0xfff8e8]]);
/** Nữ Hiệp Lải Nhải: tím hồng lan (không trùng sakura của Ni Cô). */
registerRamp('gh_lainhai', [[0, 0x000000], [0.2, 0x26082a], [0.45, 0x86307e], [0.68, 0xc670b8], [0.86, 0xecbce2], [1, 0xfff4fc]]);
/** Kiếm Thánh Về Hưu: thép bạc xám của kiếm ý, ngả lam rất nhẹ (frost quá xanh, holy quá vàng). */
registerRamp('gh_huu', [[0, 0x000000], [0.2, 0x141a20], [0.45, 0x4e5c68], [0.68, 0x96a6b2], [0.86, 0xd6e0e8], [1, 0xfafcff]]);
// Siêu Việt v2: bốn dải theo màu chiêu _tc trong dữ liệu tướng.
/** Kiếm Khách, Đã Xem: lam thép xám (#6ea2bf), lạnh hơn gh_huu, nhạt hơn frost. */
registerRamp('gh_xem', [[0, 0x000000], [0.2, 0x0a1824], [0.45, 0x2c6080], [0.68, 0x72a8c4], [0.86, 0xc6e0ec], [1, 0xf6fbff]]);
/** Lão Điên, Mưa Dép Lê: tím cà nhạt (#a58cbe). */
registerRamp('gh_dep', [[0, 0x000000], [0.2, 0x1c1028], [0.45, 0x5c4482], [0.68, 0xa48cc0], [0.86, 0xdccdea], [1, 0xfbf6ff]]);
/** Bang Chủ, Đả Cẩu Bổng Pháp: tre già vàng rêu (#a8885e ngả lục). */
registerRamp('gh_truc', [[0, 0x000000], [0.2, 0x221a08], [0.45, 0x6c6630], [0.68, 0xb0a66a], [0.86, 0xe4dcb0], [1, 0xfffbec]]);
/** Ni Cô, Tụng Kinh Cấp Tốc: hồng trầm ngả vàng hương (#cfaabb), khác sakura của tuyệt kỹ. */
registerRamp('gh_kinh', [[0, 0x000000], [0.2, 0x2a1018], [0.45, 0x88485c], [0.68, 0xcca8b8], [0.86, 0xf0dce0], [1, 0xfffaf4]]);

// Texture

const PROPS = [
  'lao_dien_nui_sau_slipper', 'bang_chu_an_xin_bowl', 'hoa_thuong_thieu_lam_bell', 'tieu_nhi_rot_ruou_jar',
  'tieu_nhi_rot_ruou_cup', 'tieu_su_mat_hang_crate', 'nguy_quan_tu_mask', 'tieu_luu_manh_sack'
] as const;
type PropName = typeof PROPS[number];

const propTex = new Map<PropName, Texture>();

// Texture xám trắng nền đen (art/vfx/p32_giangho, build.py), tô màu bằng tint lúc dùng. Món vật
// thể (lọ thuốc, kiếm gỗ, ngón cái, viên thuốc) đặc ruột, vẽ blend thường; kiếm ý và dấu Người Xem là vùng sáng.
const P32 = ['lbg_vial', 'ktv_woodsword', 'ktv_jian', 'gcm_eye', 'gcm_like', 'lbg_pill'] as const;
type P32Name = typeof P32[number];
const p32Tex = new Map<P32Name, Texture>();

// Mỗi ảnh một gói (vfx/packs.ts, chủ ở packOwners.ts): nạp trước trận có tướng dùng nó, trả khi lâu không dùng. prop(), p32()
// vẫn gọi nạp lười nếu gói chưa có (trận không qua preloadHeroes); chưa về thì hiệu ứng dùng hình thay bằng code hoặc bỏ món đó.
const propPack = new Map<string, PackHandle>(PROPS.map(n => [n, texPack(`/vfx/${n}`, t => { if (t) propTex.set(n, t); else propTex.delete(n); })]));
const p32Pack = new Map<string, PackHandle>(P32.map(n => [n, texPack(`/vfx/p32_giangho/${n}`, t => { if (t) p32Tex.set(n, t); else p32Tex.delete(n); })]));

type DrawnName = 'heart' | 'heartL' | 'heartR' | 'coin' | 'taiji' | 'tape' | 'bubble' | 'frame';
const drawn = new Map<DrawnName, Texture>();

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.lineJoin = 'round'; g.lineCap = 'round';
  draw(g);
  return Texture.from(c);
}

function heartPath(g: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  g.beginPath();
  g.moveTo(cx, cy + s * 0.9);
  g.bezierCurveTo(cx - s * 1.25, cy + s * 0.05, cx - s * 0.95, cy - s * 0.95, cx, cy - s * 0.35);
  g.bezierCurveTo(cx + s * 0.95, cy - s * 0.95, cx + s * 1.25, cy + s * 0.05, cx, cy + s * 0.9);
  g.closePath();
}

/** Hình vẽ bằng code theo phong cách con rối: viền đen dày, tô cel hai sắc. */
function tex(name: DrawnName): Texture {
  let t = drawn.get(name);
  if (t) return t;
  switch (name) {
    case 'heart':
    case 'heartL':
    case 'heartR':
      t = canvas(128, 120, g => {
        if (name !== 'heart') {
          // Nửa trái hoặc phải theo đường nứt răng cưa.
          g.beginPath();
          const crack = [[64, 0], [56, 30], [70, 52], [54, 76], [66, 98], [64, 120]];
          if (name === 'heartL') { g.moveTo(0, 0); for (const [x, y] of crack) g.lineTo(x!, y!); g.lineTo(0, 120); }
          else { g.moveTo(128, 0); for (const [x, y] of crack) g.lineTo(x!, y!); g.lineTo(128, 120); }
          g.closePath(); g.clip();
        }
        heartPath(g, 64, 58, 50);
        g.fillStyle = '#ff4f86'; g.fill();
        g.save(); g.clip();
        heartPath(g, 52, 50, 40); g.fillStyle = '#ff86ad'; g.fill();
        g.beginPath(); g.ellipse(40, 34, 10, 6, -0.6, 0, Math.PI * 2); g.fillStyle = '#ffe3ee'; g.fill();
        g.restore();
        heartPath(g, 64, 58, 50); g.lineWidth = 7; g.strokeStyle = '#111'; g.stroke();
      });
      break;
    case 'coin':
      t = canvas(72, 72, g => {
        g.beginPath(); g.arc(36, 36, 31, 0, Math.PI * 2); g.fillStyle = '#e8a925'; g.fill();
        g.beginPath(); g.arc(32, 32, 24, 0, Math.PI * 2); g.fillStyle = '#ffd25a'; g.fill();
        g.beginPath(); g.arc(36, 36, 31, 0, Math.PI * 2); g.lineWidth = 5; g.strokeStyle = '#111'; g.stroke();
        g.fillStyle = '#5a3a08'; g.fillRect(28, 28, 16, 16);
        g.lineWidth = 3.5; g.strokeRect(28, 28, 16, 16);
      });
      break;
    case 'taiji':
      t = canvas(256, 256, g => {
        const c = 128, r = 116;
        g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fillStyle = '#f2fffb'; g.fill();
        g.beginPath(); g.arc(c, c, r, -Math.PI / 2, Math.PI / 2); g.arc(c, c + r / 2, r / 2, Math.PI / 2, -Math.PI / 2, true); g.arc(c, c - r / 2, r / 2, Math.PI / 2, -Math.PI / 2, false);
        g.fillStyle = '#18323a'; g.fill();
        g.beginPath(); g.arc(c, c - r / 2, r / 7, 0, Math.PI * 2); g.fillStyle = '#f2fffb'; g.fill();
        g.beginPath(); g.arc(c, c + r / 2, r / 7, 0, Math.PI * 2); g.fillStyle = '#18323a'; g.fill();
        g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.lineWidth = 9; g.strokeStyle = '#111'; g.stroke();
      });
      break;
    case 'tape':
      t = canvas(150, 110, g => {
        const strip = (rot: number) => {
          g.save(); g.translate(75, 55); g.rotate(rot);
          g.fillStyle = '#e9dcb4'; g.fillRect(-66, -15, 132, 30);
          g.fillStyle = '#cbbb8c'; g.fillRect(-66, 5, 132, 10);
          g.lineWidth = 5; g.strokeStyle = '#111'; g.strokeRect(-66, -15, 132, 30);
          g.restore();
        };
        strip(0.32); strip(-0.32);
      });
      break;
    case 'bubble':
      t = canvas(180, 120, g => {
        g.beginPath();
        g.ellipse(90, 50, 80, 42, 0, 0, Math.PI * 2);
        g.moveTo(40, 80); g.lineTo(24, 114); g.lineTo(70, 88);
        // Nền tím nhạt dưới ngưỡng bloom 0,72: trong tuyệt kỹ bloom bật cả cửa sổ, nền trắng bị thổi nhòe cả chữ.
        g.fillStyle = '#b6aed4'; g.fill();
        g.lineWidth = 6; g.strokeStyle = '#111'; g.stroke();
        g.beginPath(); g.ellipse(90, 50, 80, 42, 0, 0, Math.PI * 2); g.fillStyle = '#b6aed4'; g.fill();
      });
      break;
    case 'frame':
      // Khung ảnh chụp (bốn góc vuông) cho Thích Khách tạo dáng.
      t = canvas(160, 120, g => {
        g.lineWidth = 9; g.strokeStyle = '#ffffff';
        const L = 34;
        for (const [x, y, dx, dy] of [[8, 8, 1, 1], [152, 8, -1, 1], [8, 112, 1, -1], [152, 112, -1, -1]] as const) {
          g.beginPath(); g.moveTo(x + dx * L, y); g.lineTo(x, y); g.lineTo(x, y + dy * L); g.stroke();
        }
      });
      break;
  }
  drawn.set(name, t!);
  return t!;
}

// Pool riêng

interface Layer { normal: Container; add: Container; sprites: Sprite[]; glows: Sprite[]; texts: BitmapText[]; inks: BitmapText[] }
const layers = new WeakMap<FxStage, Layer>();

function layer(stage: FxStage): Layer {
  let l = layers.get(stage);
  if (l) return l;
  const normal = new Container(), add = new Container();
  const sprites: Sprite[] = [], glows: Sprite[] = [], texts: BitmapText[] = [], inks: BitmapText[] = [];
  // Mưa kiếm của Kiếm Thánh cần tới 30 kiếm gỗ cùng lúc (5 mục tiêu, 3 đợt, 2 cây), dấu Người Xem 5 đến 10 cái.
  for (let i = 0; i < 48; i++) { const s = new Sprite(Texture.WHITE); s.anchor.set(0.5); s.visible = false; normal.addChild(s); sprites.push(s); }
  for (let i = 0; i < 24; i++) { const s = new Sprite(Texture.WHITE); s.anchor.set(0.5); s.blendMode = 'add'; s.visible = false; add.addChild(s); glows.push(s); }
  stage.over.addChild(normal);
  stage.glow.addChild(add);
  l = { normal, add, sprites, glows, texts, inks };
  layers.set(stage, l);
  return l;
}

function takeSprite(stage: FxStage, t: Texture, addBlend = false): Sprite | null {
  const l = layer(stage);
  const s = (addBlend ? l.glows : l.sprites).find(q => !q.visible);
  if (!s) return null;
  s.texture = t; s.visible = true; s.alpha = 1; s.rotation = 0; s.tint = 0xffffff; s.scale.set(1); s.anchor.set(0.5);
  return s;
}

/**
 * Chữ trong pool riêng. ink: chữ mực tối không viền (trong bóng thoại), còn lại chữ trắng viền đen tô bằng tint.
 * BitmapText trên phông đã cài lúc dựng app (host.ts: nxt-ui chữ trắng viền mực, nxt-bark chữ trắng không viền
 * tô tối bằng tint) như thanma.ts, thay cho Text canvas: đổi chữ giữa trận không vẽ lại canvas và nạp lại texture mỗi lần.
 * Ký tự chưa có trong phông thì Pixi vẽ thêm vào trang phông một lần ở lần dùng đầu. Cỡ 40 giữ nguyên phép tính cỡ cũ.
 */
function takeText(stage: FxStage, text: string, color: number, size: number, ink = false): BitmapText | null {
  const l = layer(stage);
  const pool = ink ? l.inks : l.texts;
  let t = pool.find(q => !q.visible);
  if (!t) {
    if (pool.length >= 8) return null;
    t = new BitmapText({ text: ' ', style: { fontFamily: ink ? 'nxt-bark' : 'nxt-ui', fontSize: 40 } });
    t.anchor.set(0.5);
    l.normal.addChild(t);
    pool.push(t);
  }
  t.text = text; t.tint = ink ? 0x1c1430 : color; t.visible = true; t.alpha = 1; t.rotation = 0; t.scale.set(size);
  // Đưa lên trên cùng để chữ mới không bị đạo cụ che; đã ở trên cùng thì không đụng cây con (đổi thứ tự dựng lại lô vẽ).
  if (l.normal.children[l.normal.children.length - 1] !== t) l.normal.setChildIndex(t, l.normal.children.length - 1);
  return t;
}

const hide = (s: { visible: boolean }) => () => { s.visible = false; };

/** Chạy step(u) trong dur giây sau delay giây (thời gian sim). done gọi khi xong hoặc khi FxStage.clear(). */
function run(stage: FxStage, dur: number, step: (u: number) => void, done?: () => void, delay = 0) {
  let t = -delay;
  stage.addUpdater(dt => {
    t += dt;
    if (t < 0) return true;
    const u = Math.min(1, t / dur);
    step(u);
    return u < 1;
  }, done);
}

const out3 = (u: number) => 1 - (1 - u) * (1 - u) * (1 - u);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const num = (ev: FxEvent, key: string, d: number) => (typeof ev.params?.[key] === 'number' ? ev.params[key] as number : d);
const str = (ev: FxEvent, key: string, d: string) => (typeof ev.params?.[key] === 'string' ? ev.params[key] as string : d);

/** Đơn vị cỡ: chiều cao người ra chiêu trên sân. */
const unitH = (ctx: CastCtx) => ctx.caster.height;

// Khối dựng

/**
 * Đốm sáng bay theo đường cong bậc hai từ from tới to (to đọc lại mỗi khung vì đơn vị còn di chuyển). Mượn pool sprite add
 * của FxStage. arc: độ vồng lên (px), lệch ngang ngẫu nhiên để dòng đốm không trùng nhau.
 */
function motes(stage: FxStage, from: { x: number; y: number }, to: () => { x: number; y: number }, o: {
  count: number; color: number; frame?: VfxFrame; dur?: number; gap?: number; arc?: number; size?: number; spread?: number; delay?: number;
}) {
  const dur = o.dur ?? 0.45, gap = o.gap ?? 0.04, arc = o.arc ?? 60, size = o.size ?? 0.45, spread = o.spread ?? 24;
  for (let i = 0; i < o.count; i++) {
    const d = (o.delay ?? 0) + i * gap;
    const sx = from.x + rand(-spread, spread), sy = from.y + rand(-spread, spread);
    const bend = rand(0.5, 1.2) * arc, side = rand(-0.5, 0.5) * arc;
    const s = stage.sprites.play(o.frame ?? 'glow', sx, sy, { tint: o.color, dur: dur + 0.02, delay: d, sx0: size, sx1: size * 0.6, a0: 1, a1: 0.6, ease: 0 });
    if (!s) return;
    run(stage, dur, u => {
      const p = to();
      const mx = (sx + p.x) / 2 + side, my = Math.min(sy, p.y) - bend;
      const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
      s.x = a * sx + b * mx + c * p.x;
      s.y = a * sy + b * my + c * p.y;
    }, undefined, d);
  }
}

/** Đạo cụ rơi từ trên xuống điểm đặt, nảy, nằm một lúc rồi mờ (chuông úp, thùng hàng, dép). */
function drop(stage: FxStage, s: Sprite, x: number, y: number, o: { h: number; fall: number; hold: number; spin?: number; w: number; bounce?: number; onLand?: () => void }) {
  const sc = o.w / s.texture.width;
  s.scale.set(sc); s.x = x; s.y = y - o.h;
  let landed = false;
  const total = o.fall + o.hold + 0.25;
  run(stage, total, u => {
    const t = u * total;
    if (t < o.fall) {
      const f = t / o.fall;
      s.y = y - o.h * (1 - f * f);
      s.rotation = (o.spin ?? 0) * f;
      return;
    }
    if (!landed) { landed = true; o.onLand?.(); }
    const k = t - o.fall;
    // Nảy: bẹp rồi bật, vồng lên một nhịp nhỏ.
    const sq = k < 0.08 ? 1 - 0.25 * (k / 0.08) : k < 0.2 ? 0.75 + 0.3 * ((k - 0.08) / 0.12) : 1.05 - 0.05 * Math.min(1, (k - 0.2) / 0.1);
    s.scale.set(sc * (2 - sq), sc * sq);
    s.y = y - (o.bounce ?? 0) * Math.max(0, Math.sin(Math.min(1, k / 0.3) * Math.PI));
    s.rotation = (o.spin ?? 0) * (1 - Math.min(1, k / 0.2));
    s.alpha = t > o.fall + o.hold ? 1 - (t - o.fall - o.hold) / 0.25 : 1;
  }, hide(s));
}

/** Chữ hài nổi lên trên điểm đặt, bật to rồi trôi lên mờ dần. */
function popText(stage: FxStage, x: number, y: number, text: string, color: number, size = 0.8, dur = 0.9, delay = 0, tilt = 0) {
  const t = takeText(stage, text, color, 0.01);
  if (!t) return;
  t.x = x; t.y = y; t.rotation = tilt; t.alpha = 0;
  run(stage, dur, u => {
    const pop = u < 0.15 ? out3(u / 0.15) * 1.2 : 1.2 - 0.2 * Math.min(1, (u - 0.15) / 0.1);
    t.scale.set(size * pop);
    t.y = y - 30 * u;
    t.alpha = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
  }, hide(t), delay);
}

function prop(stage: FxStage, name: PropName, fallback: DrawnName | null): Sprite | null {
  void propPack.get(name)?.ensure();
  const t = propTex.get(name) ?? (fallback ? tex(fallback) : null);
  return t ? takeSprite(stage, t) : null;
}

// Hiệu ứng từng tướng

/** Ngụy Quân Tử: mặt nạ hai mặt hiện trên đầu, lật qua lật lại (mặt quân tử, mặt tiểu nhân) rồi bay lên tan. */
const nqtMask: CustomFx = (stage, ev, p, ctx) => {
  const s = prop(stage, 'nguy_quan_tu_mask', null);
  if (!s) return;
  const w = unitH(ctx) * 0.62 * (ev.size ?? 1), sc = w / s.texture.width, dur = ev.dur ?? 1.1;
  const flips = num(ev, 'flips', 2);
  run(stage, dur, u => {
    const pop = u < 0.12 ? out3(u / 0.12) : 1;
    s.scale.set(sc * pop * Math.cos(u * Math.PI * 2 * flips), sc * pop);
    s.x = p.x; s.y = p.y - 26 * u;
    s.alpha = u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1;
  }, hide(s));
  stage.sprites.play('glow', p.x, p.y, { tint: 0xc7d2ff, dur: dur * 0.5, sx0: 0.6, sx1: 1.6, a0: 0.5 });
};

/** Hút ngầm: đốm tím từ từng đồng minh lén bay về người ra chiêu (Quân Tử Chi Giao hút nộ, Bang Chủ hút máu). */
const siphonTo: CustomFx = (stage, ev, p, ctx, color) => {
  const c = ctx.caster;
  motes(stage, { x: p.x, y: p.y }, () => c.center(), { count: ev.count ?? 5, color, frame: ev.frame ?? 'glow', dur: ev.dur ?? 0.5, gap: 0.05, arc: ev.height ?? 70, size: ev.size ?? 0.42 });
};

/**
 * Đạn tới đồng minh (đòn thường và tuyệt kỹ hồi máu). Sự kiện attack của sim chỉ biết địch đang nhắm, người được hồi chỉ
 * biết lúc impact, nên đạn phóng ở mốc 0 với at allies (p.unit là người được hồi), bay ev.dur giây; hiệu ứng tới đặt sau
 * đúng chừng ấy. Đạn theo ev.projectile, điểm bắn là mũi vũ khí hoặc giữa thân (params.from = 'center').
 */
const shotToAlly: CustomFx = (stage, ev, p, ctx, color) => {
  if (!p.unit || p.unit === ctx.caster) return;
  const c = ctx.caster;
  const from = ev.params?.from === 'center' ? c.center() : c.weaponTip();
  stage.projectiles.launch(ev.projectile ?? { kind: 'orb' }, { caster: c, from: { x: from.x, y: from.y + (ev.dy ?? 0) }, target: p.unit, dur: ev.dur ?? 0.22, color, noImpact: true });
};

/** Lão Điên: dép từ trên trời rơi bộp vào đầu từng mục tiêu, nảy văng ra. */
const ldnsSlippers: CustomFx = (stage, ev, p, ctx) => {
  const n = ev.count ?? 1;
  for (let i = 0; i < n; i++) {
    const s = prop(stage, 'lao_dien_nui_sau_slipper', null);
    if (!s) return;
    const w = unitH(ctx) * 0.42 * (ev.size ?? 1), sc = w / s.texture.width;
    const head = p.unit ? p.unit.head() : { x: p.x, y: p.y - 40 };
    const delay = i * 0.12 + rand(0, 0.06);
    const side = (Math.random() < 0.5 ? -1 : 1) * rand(60, 140);
    const h = ev.height ?? 320;
    const fall = 0.28, fly = 0.42;
    s.alpha = 0;
    run(stage, fall + fly, u => {
      const t = u * (fall + fly);
      s.alpha = 1;
      s.scale.set(sc);
      if (t < fall) {
        const f = t / fall;
        s.x = head.x + side * 0.15 * (1 - f); s.y = head.y - h * (1 - f * f); s.rotation = 6 * f;
      } else {
        const f = (t - fall) / fly;
        s.x = head.x + side * f; s.y = head.y - 90 * Math.sin(f * Math.PI) + 60 * f * f; s.rotation = 6 + 10 * f * Math.sign(side);
        s.alpha = 1 - f * f;
      }
    }, hide(s), delay);
    stage.sprites.play('flare', head.x, head.y, { tint: 0xffe6a8, dur: 0.16, delay: delay + fall, sx0: 0.3, sx1: 1.0, sy0: 0.3, sy1: 0.6, a0: 0.8 });
    stage.sprites.play('star', head.x, head.y - 10, { tint: 0xffffff, dur: 0.3, delay: delay + fall, sx0: 0.3, sx1: 0.9, a0: 1, spin: 8 });
  }
};

/** Nộ bị chửi mất: đốm tím bốc khỏi người mục tiêu, bay lên rồi vỡ. */
const ldnsDrain: CustomFx = (stage, ev, p, _ctx, color) => {
  motes(stage, { x: p.x, y: p.y }, () => ({ x: p.x + rand(-6, 6), y: p.y - 150 }), { count: ev.count ?? 4, color, dur: ev.dur ?? 0.55, gap: 0.05, arc: 20, size: 0.4, spread: 20 });
};

/** Lão Điên: câu chửi (ký hiệu chửi thề) văng ra từ miệng theo hướng địch. */
const ldnsCurse: CustomFx = (stage, ev, p, ctx, color) => {
  const words = str(ev, 'words', '@#!|%$&!|#*@?|!!!').split('|');
  const n = ev.count ?? 4;
  for (let i = 0; i < n; i++) {
    const t = takeText(stage, words[i % words.length]!, color, 0.01);
    if (!t) return;
    const ang = rand(-0.5, 0.25), sp = rand(260, 420), size = rand(0.55, 0.85) * (ev.size ?? 1), delay = i * 0.09;
    const face = ctx.caster.facing;
    t.x = p.x; t.y = p.y; t.alpha = 0;
    run(stage, 0.75, u => {
      t.alpha = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
      t.scale.set(size * (u < 0.15 ? out3(u / 0.15) : 1));
      t.x = p.x + Math.cos(ang) * sp * u * face;
      t.y = p.y + Math.sin(ang) * sp * u;
      t.rotation = ang * 0.6 * face + Math.sin(u * 20) * 0.08;
    }, hide(t), delay);
  }
};

/** Bang Chủ: cái bát xin cơm hiện trên đầu cụm mục tiêu, lắc lắc chìa ra xin. */
const bcaxBowl: CustomFx = (stage, ev, p, ctx) => {
  const s = prop(stage, 'bang_chu_an_xin_bowl', null);
  if (!s) return;
  const w = unitH(ctx) * 0.8 * (ev.size ?? 1), sc = w / s.texture.width, dur = ev.dur ?? 1.1;
  stage.sprites.play('glow', p.x, p.y, { tint: 0xff6b5a, dur, sx0: 1.2, sx1: 2.2, a0: 0.35 });
  run(stage, dur, u => {
    const pop = u < 0.15 ? out3(u / 0.15) : 1;
    s.scale.set(sc * pop);
    s.x = p.x; s.y = p.y - 10 * Math.sin(u * Math.PI);
    s.rotation = Math.sin(u * Math.PI * 6) * 0.18 * (1 - u);
    s.alpha = u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1;
  }, hide(s));
};

/** Hòa Thượng: chuông vàng to từ trời úp xuống người, nảy, ngân vòng sóng vàng ba lần rồi tan. */
const httlBell: CustomFx = (stage, ev, p, ctx, color) => {
  const s = prop(stage, 'hoa_thuong_thieu_lam_bell', null);
  if (!s) return;
  const h = unitH(ctx);
  const w = h * 1.05 * (ev.size ?? 1);
  s.anchor.set(0.5, 1);
  const hold = ev.hold ?? 0.8;
  drop(stage, s, p.x, p.feet + 6, {
    h: h * 2.2, fall: 0.22, hold, w, bounce: 10,
    onLand: () => {
      stage.ring(p.x, p.feet, color, 0.4, 3.2, 0.5, 0.34);
      stage.crack(p.x, p.feet, color, 0.9, 1.2);
      for (let i = 0; i < 3; i++) stage.sprites.play('ring', p.x, p.feet - h * 0.5, { tint: color, dur: 0.45, delay: i * 0.22, sx0: 0.5, sy0: 0.5, sx1: 2.4, sy1: 2.4, a0: 0.7 });
    }
  });
};

/** Đạo Sĩ: vòng thái cực nằm trên mặt đất quay chậm, nở ra, quầng ngọc phát sáng quanh. */
const dsvdTaiji: CustomFx = (stage, ev, p, ctx, color) => {
  const s = takeSprite(stage, tex('taiji'));
  if (!s) return;
  const dur = ev.dur ?? 1.4, size = unitH(ctx) * 2.2 * (ev.size ?? 1) / 256, flat = ev.flat ?? 0.36;
  const dir = ev.params?.reverse ? -1 : 1;
  // Đĩa thái cực nằm dưới con rối: chuyển sprite xuống lớp ground trong lúc chạy, xong trả về lớp của file này.
  stage.ground.addChild(s);
  stage.groundGlow.play('ringSoft', p.x, p.feet, { tint: color, dur, sx0: size * 1.4, sy0: size * 1.4 * flat, sx1: size * 2.4, sy1: size * 2.4 * flat, a0: 0.9 });
  run(stage, dur, u => {
    const g = u < 0.2 ? out3(u / 0.2) : 1;
    s.x = p.x; s.y = p.feet;
    spinFlat(s, dir * u * Math.PI * 2.4, size * g, flat);
    s.alpha = (u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1) * 0.85;
  }, () => { s.visible = false; s.skew.set(0, 0); layer(stage).normal.addChild(s); });
};

/**
 * Đĩa nằm trên mặt đất quay quanh tâm: ma trận "xoay góc a rồi ép dẹt theo y". Pixi dựng ma trận từ scale, rotation, skew
 * (scale trước rồi xoay), nên viết lại thành scale và skew tương đương với rotation 0.
 */
function spinFlat(s: Sprite, a: number, size: number, flat: number) {
  // Ma trận mong muốn (a, b, c, d) = size * (cos a, flat sin a, -sin a, flat cos a). Với rotation 0 thì Pixi cho
  // a = sx cos(skewY), b = sx sin(skewY), c = sy sin(skewX), d = sy cos(skewX).
  const A = size * Math.cos(a), B = size * flat * Math.sin(a), C = -size * Math.sin(a), D = size * flat * Math.cos(a);
  const sx = Math.hypot(A, B), sy = Math.hypot(C, D);
  const skx = Math.atan2(C, D), sky = Math.atan2(B, A);
  s.scale.set(sx, sy);
  s.rotation = 0;
  s.skew.set(skx, sky);
}

/** Tiểu Nhị: vò rượu hiện trên tay giơ cao, nghiêng rót, dòng rượu vàng vồng tới từng đồng minh, bắn tung ở chỗ chén. */
const tnrrJar: CustomFx = (stage, ev, p, ctx) => {
  const s = prop(stage, 'tieu_nhi_rot_ruou_jar', null);
  if (!s) return;
  const w = unitH(ctx) * 0.55 * (ev.size ?? 1), sc = w / s.texture.width, dur = ev.dur ?? 1.0;
  const face = ctx.caster.facing;
  run(stage, dur, u => {
    const tip = ctx.caster.weaponTip();
    const pop = u < 0.12 ? out3(u / 0.12) : 1;
    s.scale.set(sc * pop * face, sc * pop);
    s.x = tip.x; s.y = tip.y;
    s.rotation = face * (u < 0.3 ? 0 : Math.min(1, (u - 0.3) / 0.2) * 1.9);
    s.alpha = u > 0.85 ? 1 - (u - 0.85) / 0.15 : 1;
  }, hide(s));
};

const tnrrStream: CustomFx = (stage, ev, p, ctx, color) => {
  const tip = ctx.caster.weaponTip();
  motes(stage, tip, () => ({ x: p.x, y: p.y - 10 }), { count: ev.count ?? 9, color, frame: 'tear', dur: ev.dur ?? 0.5, gap: 0.035, arc: ev.height ?? 110, size: ev.size ?? 0.38, spread: 6 });
  const cup = prop(stage, 'tieu_nhi_rot_ruou_cup', null);
  if (!cup) return;
  const sc = unitH(ctx) * 0.26 / cup.texture.width;
  cup.alpha = 0;
  run(stage, 0.9, u => {
    cup.alpha = u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1;
    cup.scale.set(sc * (u < 0.15 ? out3(u / 0.15) : 1));
    cup.x = p.x; cup.y = p.y - 50 - 8 * Math.sin(u * Math.PI);
  }, hide(cup), 0.2);
};

/** Tiêu Sư: thùng hàng rơi đập xuống chân mục tiêu, nảy, vỡ bụi gỗ. */
const tsmhCrate: CustomFx = (stage, ev, p, ctx, color) => {
  const s = prop(stage, 'tieu_su_mat_hang_crate', null);
  if (!s) return;
  s.anchor.set(0.5, 0.9);
  const h = unitH(ctx);
  drop(stage, s, p.x, p.feet, {
    h: h * 2.4, fall: 0.25, hold: ev.hold ?? 0.5, w: h * 0.62 * (ev.size ?? 1), spin: rand(-0.4, 0.4), bounce: 16,
    onLand: () => {
      stage.dust.burst(p.x, p.feet - 6, { count: 8, frame: 'dust', color: 0xa99cb8, alpha: 0.6, speed: [90, 280], life: [0.45, 0.8], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -40, drag: 3, size: 0.75, size2: 1.9, fadeIn: 0.1, radius: 14, priority: 0 });
      stage.dust.burst(p.x, p.feet - 20, { count: 5, frame: 'rock2', color: 0xc8a070, speed: [260, 520], life: [0.5, 0.8], angle: -Math.PI / 2, spread: 1.7, gravity: 1800, spin: [6, 14], size: 0.8, size2: 0.8, floor: p.feet + 4, priority: 0 });
      stage.ring(p.x, p.feet, color, 0.3, 1.8, 0.35, 0.34);
    }
  });
};

/** Tiểu Lưu Manh: đồng xu văng khỏi túi mục tiêu, vồng bay về người cướp. */
const tlmCoins: CustomFx = (stage, ev, p, ctx) => {
  const n = ev.count ?? 4, c = ctx.caster;
  for (let i = 0; i < n; i++) {
    const s = takeSprite(stage, tex('coin'));
    if (!s) return;
    const sc = unitH(ctx) * 0.13 * (ev.size ?? 1) / 72, dur = ev.dur ?? 0.55, d = i * 0.05;
    const sx = p.x + rand(-14, 14), sy = p.y + rand(-14, 14), bend = rand(80, 150), spin = rand(10, 18);
    s.alpha = 0;
    run(stage, dur, u => {
      const to = c.center();
      const mx = (sx + to.x) / 2, my = Math.min(sy, to.y) - bend;
      const a = (1 - u) * (1 - u), b = 2 * u * (1 - u), cc = u * u;
      s.alpha = u > 0.85 ? 1 - (u - 0.85) / 0.15 : 1;
      s.x = a * sx + b * mx + cc * to.x; s.y = a * sy + b * my + cc * to.y;
      s.scale.set(sc * Math.cos(u * spin), sc);
    }, hide(s), d);
  }
};

/** Tiểu Lưu Manh: bao tải đồ cướp phồng lên trên vai rồi bị vác chạy. */
const tlmSack: CustomFx = (stage, ev, p, ctx) => {
  const s = prop(stage, 'tieu_luu_manh_sack', null);
  if (!s) return;
  const w = unitH(ctx) * 0.6 * (ev.size ?? 1), sc = w / s.texture.width, dur = ev.dur ?? 0.9;
  const c = ctx.caster;
  run(stage, dur, u => {
    const h = c.head();
    const g = u < 0.2 ? out3(u / 0.2) : 1 + 0.08 * Math.sin(u * 30) * (1 - u);
    s.scale.set(sc * g * c.facing, sc * g);
    s.x = h.x - c.facing * w * 0.35; s.y = h.y + 10;
    s.alpha = u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1;
  }, hide(s));
};

/** Công Tử Si Tình: trái tim to đập hai nhịp trên người được hồi, tim nhỏ bay lên. */
const ctstHeart: CustomFx = (stage, ev, p, ctx) => {
  const s = takeSprite(stage, tex('heart'));
  if (!s) return;
  const sc = unitH(ctx) * 0.7 * (ev.size ?? 1) / 128, dur = ev.dur ?? 1.0;
  stage.sprites.play('glow', p.x, p.y, { tint: 0xff6fa0, dur, sx0: 1.0, sx1: 2.4, a0: 0.45 });
  run(stage, dur, u => {
    const beat = 1 + 0.18 * Math.max(0, Math.sin(u * Math.PI * 4)) * (1 - u);
    const pop = u < 0.12 ? out3(u / 0.12) : 1;
    s.scale.set(sc * pop * beat);
    s.x = p.x; s.y = p.y - 20 - 20 * u;
    s.alpha = u > 0.75 ? 1 - (u - 0.75) / 0.25 : 1;
  }, hide(s));
  ctstHearts(stage, { ...ev, count: 4, size: 0.5 }, p, ctx, 0);
};

/** Tim nhỏ lượn lên (đòn thường, nội tại). */
const ctstHearts: CustomFx = (stage, ev, p, ctx) => {
  const n = ev.count ?? 3;
  for (let i = 0; i < n; i++) {
    const s = takeSprite(stage, tex('heart'));
    if (!s) return;
    const sc = unitH(ctx) * 0.2 * (ev.size ?? 1) / 128 * rand(0.7, 1.1), d = i * 0.08, x0 = p.x + rand(-26, 26), ph = rand(0, 6);
    s.alpha = 0;
    run(stage, 0.8, u => {
      s.scale.set(sc * (u < 0.15 ? out3(u / 0.15) : 1));
      s.x = x0 + Math.sin(ph + u * 9) * 10; s.y = p.y - 90 * u;
      s.alpha = u > 0.6 ? 1 - (u - 0.6) / 0.4 : 1;
    }, hide(s), d);
  }
};

/** Công Tử Si Tình: tim trên đầu mình nứt đôi, hai nửa rơi xuống (tự mất máu vì yêu). */
const ctstBroken: CustomFx = (stage, ev, p, ctx) => {
  const sc = unitH(ctx) * 0.42 * (ev.size ?? 1) / 128, dur = ev.dur ?? 1.0;
  for (const side of [-1, 1] as const) {
    const s = takeSprite(stage, tex(side < 0 ? 'heartL' : 'heartR'));
    if (!s) return;
    run(stage, dur, u => {
      s.scale.set(sc * (u < 0.1 ? out3(u / 0.1) : 1));
      const f = Math.max(0, (u - 0.3) / 0.7);
      s.x = p.x + side * (4 + 40 * f); s.y = p.y + 200 * f * f;
      s.rotation = side * 1.2 * f;
      s.alpha = u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1;
    }, hide(s));
  }
};

/** Bóng thoại bay từ người ra chiêu tới mục tiêu, trong có chữ (Nữ Hiệp Lải Nhải, Kiếm Khách "..."). */
function bubble(stage: FxStage, from: { x: number; y: number }, to: () => { x: number; y: number }, text: string, size: number, dur: number, delay: number, fly: boolean) {
  const b = takeSprite(stage, tex('bubble'));
  const t = b ? takeText(stage, text, 0xffffff, 1, true) : null;
  if (!b || !t) { if (b) b.visible = false; return; }
  // Bóng thoại co giãn theo bề ngang chữ: chữ cao khoảng 20% cỡ bóng (chữ ngắn như "..." thì to hơn), bóng rộng hơn
  // chữ 40%.
  const ts = size * (text.length <= 3 ? 0.34 : 0.2) / 40;
  const bx = Math.max(size, t.width * ts * 1.4) / 180, by = size * 0.62 / 120;
  b.alpha = 0; t.alpha = 0;
  run(stage, dur, u => {
    const p = to();
    const f = fly ? Math.min(1, u / 0.6) : 0;
    const e = out3(f);
    const x = from.x + (p.x - from.x) * e, y = from.y + (p.y - from.y) * e - Math.sin(f * Math.PI) * 30;
    const pop = u < 0.12 ? out3(u / 0.12) : 1;
    b.scale.set(bx * pop, by * pop); b.x = x; b.y = y;
    t.scale.set(ts * pop); t.x = x; t.y = y - by * 10 * pop;
    const a = u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1;
    b.alpha = a; t.alpha = a;
  }, () => { b.visible = false; t.visible = false; }, delay);
}

const nhlnBubbles: CustomFx = (stage, ev, p, ctx) => {
  const words = str(ev, 'words', 'Nói nốt|Ý là...|Khoan đã|Nghe nè').split('|');
  const n = ev.count ?? 2;
  const h = ctx.caster.head();
  for (let i = 0; i < n; i++) {
    const lift = 60 + i * unitH(ctx) * 0.32, side = (i % 2 ? 1 : -1) * 18;
    bubble(stage, { x: h.x, y: h.y - 10 }, () => ({ x: p.x + side, y: p.y - lift }), words[i % words.length]!, unitH(ctx) * 0.85 * (ev.size ?? 1), ev.dur ?? 0.8, i * 0.14, true);
  }
};

/** Kiếm Khách: bóng thoại ngắn đứng trên đầu (ngại, không nói nên lời). */
const kkhnDots: CustomFx = (stage, ev, p, ctx) => {
  const h = ctx.caster.head();
  bubble(stage, { x: h.x + 16 * ctx.caster.facing, y: h.y - 24 }, () => ({ x: 0, y: 0 }), str(ev, 'text', 'Ừm'), unitH(ctx) * 0.6 * (ev.size ?? 1), ev.dur ?? 0.9, 0, false);
};

/** Nữ Hiệp: băng dán chéo đóng lên miệng mục tiêu (câm lặng). */
const nhlnTape: CustomFx = (stage, ev, p, ctx) => {
  const s = takeSprite(stage, tex('tape'));
  if (!s) return;
  const head = p.unit ? p.unit.head() : { x: p.x, y: p.y - 40 };
  const sc = unitH(ctx) * 0.5 * (ev.size ?? 1) / 150, dur = ev.dur ?? 1.2;
  run(stage, dur, u => {
    const st = u < 0.1 ? 1.8 - 0.8 * out3(u / 0.1) : 1;
    s.scale.set(sc * st);
    s.x = head.x; s.y = head.y + 40;
    s.alpha = u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1;
  }, hide(s));
};

/** Thích Khách: đèn chớp máy ảnh lóe quanh người, khung ảnh hiện một nhịp. */
const tkpbCamera: CustomFx = (stage, ev, p, ctx) => {
  const n = ev.count ?? 4, h = unitH(ctx);
  for (let i = 0; i < n; i++) {
    const x = p.x + rand(-1, 1) * h * 0.7, y = p.y + rand(-0.9, 0.2) * h, d = i * (ev.interval ?? 0.12);
    stage.sprites.play('flare', x, y, { tint: 0xffffff, dur: 0.16, delay: d, sx0: 0.3, sy0: 0.3, sx1: 1.3, sy1: 0.5, a0: 1 });
    stage.sprites.play('star', x, y, { tint: 0xfff4c0, dur: 0.22, delay: d, sx0: 0.2, sx1: 0.9, a0: 1, spin: 6 });
  }
  if (ev.params?.frame === false) return;
  const f = takeSprite(stage, tex('frame'), true);
  if (!f) return;
  const sc = h * 1.2 / 160;
  const c = ctx.caster.center();
  run(stage, ev.dur ?? 0.5, u => {
    f.scale.set(sc * (1.25 - 0.25 * out3(Math.min(1, u / 0.2))));
    f.x = c.x; f.y = c.y;
    f.alpha = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4;
  }, hide(f));
};

// Chiêu Siêu Việt

/** Lão Điên Núi Sau, Mưa Dép Lê: count chiếc dép xoáy ốc quanh người, cuốn lên trời thành lốc rồi vụt mất khỏi mép trên
 *  (rơi xuống ở fx x_lao_dien_nui_sau_slippers). dur, params.radius. */
const ldnsSwirl: CustomFx = (stage, ev, _p, ctx) => {
  const n = ev.count ?? 6, dur = ev.dur ?? 0.45, r = num(ev, 'radius', 70);
  const c = ctx.caster, h = unitH(ctx);
  for (let i = 0; i < n; i++) {
    const s = prop(stage, 'lao_dien_nui_sau_slipper', null);
    if (!s) return;
    const sc = h * 0.3 / s.texture.width, a0 = (i / n) * Math.PI * 2, delay = i * 0.03;
    s.alpha = 0;
    run(stage, dur, u => {
      const a = a0 + u * 10;
      const rad = r * (0.5 + u);
      s.x = c.root.x + Math.cos(a) * rad;
      s.y = c.root.y - h * 0.3 - u * u * 520 + Math.sin(a) * rad * 0.3;
      s.rotation = a * 1.5;
      s.scale.set(sc * (Math.sin(a) > 0 ? 1 : 0.8));
      s.alpha = u < 0.1 ? u / 0.1 : u > 0.8 ? (1 - u) / 0.2 : 1;
    }, hide(s), delay);
  }
};

/** Chữ hài (bản của phe, dùng khi fx text chung chưa có runtime): text, color, size, dur, rot (độ). */
const gText: CustomFx = (stage, ev, p, ctx, color) => {
  popText(stage, p.x, p.y, ev.text ?? '!', color, ev.size ?? 0.7, ev.dur ?? 0.9, 0, (ev.rot ?? 0) * Math.PI / 180 * ctx.caster.facing);
};

// VFX v2 của phe: luồng, tia nối, chớp
// Engine chưa có fx stream, tether: làm tạm ở đây bằng phần tử V2Fx. Đường bay là cung Bezier bậc hai A, M, B; vì
// P(t) = A + 2(M - A)s + (A - 2M + B)s² với s = t / T, nên vận tốc đầu 2(M - A)/T và gia tốc hằng 2(A - 2M + B)/T² vẽ đúng
// cung đó bằng chuyển động sẵn có của phần tử (không cần updater mỗi khung).

const vNum = (ev: FxEvent, key: string, d: number) => num(ev, key, d);
const vRamp = (ev: FxEvent) => (ev.ramp ?? undefined) as RampName | undefined;

// Siêu Việt v2: atlas riêng public/vfx/p32_giangho/atlas.{webp,json}, cùng mã hóa với atlas v2 (R cường độ,
// G hình), đóng bằng art/vfx/p32_giangho/build_atlas.py từ sheet nền đen. Mảnh tên gh32_* (dấu tích, bóng thoại, dép,
// dấu chân chó, gậy trúc, vòng gậy, tràng hạt, vòng kinh, mõ, vòng kiếm trận, hồ lô, đèn sân khấu, khung ngắm, kiếm ý, mắt,
// ngón cái, viên thuốc, lọ thuốc, kiếm gỗ). Mỗi FxStage có một V2Fx thứ hai dùng atlas này với nhiễu, dải màu của atlas v2;
// lưới chỉ vẽ khi có mảnh sống, updater tự dừng khi hết mảnh. Mảnh gh32_* đưa qua v2Stream, v2Stick tự chọn V2Fx này.
// Gói nạp theo trận (vfx/packs.ts); chưa có atlas thì bỏ phần mảnh riêng, phần v2 chung vẫn chạy.
let g32: V2Atlas | null = null;
atlasPack('/vfx/p32_giangho/atlas', a => { g32 = a; });

/**
 * Đĩa nằm trên mặt phẳng (vòng kinh, tràng hạt, vòng kiếm trận, vòng gậy) quay quanh trục đứng: xoay trong mặt phẳng rồi
 * mới ép dẹt. V2Fx.spawn xoay quad sau khi ép dẹt (elip quay nghiêng), nên đĩa vẽ riêng ở đây
 * bằng dải hai cột của VfxBatch (stripPointUV, bốn góc tự tính), trong hook pre của V2Fx Giang Hồ, cùng một draw call.
 */
interface Disc {
  live: boolean; frame: V2Rect; layer: 'ink' | 'ground' | 'glow';
  t: number; delay: number; dur: number; x: number; y: number; unit: UnitView | null; ox: number; oy: number;
  s0: number; s1: number; grow: number; flat: number; ang: number; spin: number;
  ramp: number; i0: number; i1: number; alpha: number; fadeIn: number; fadeAt: number; soft: number; nvx: number; nvy: number; n0: number;
}
interface G32 { fx: V2Fx; run: boolean; dt: number; discs: Disc[] }
const g32fx = new WeakMap<FxStage, G32>();
const discMat = mat(0);

function drawDiscs(s: G32) {
  const dt = s.dt, v = s.fx, m = discMat;
  for (const d of s.discs) {
    if (!d.live) continue;
    if (d.delay > 0) { d.delay -= dt; if (d.delay > 0) continue; }
    d.t += dt;
    const u = d.t / d.dur;
    if (u >= 1) { d.live = false; continue; }
    d.ang += d.spin * dt;
    const x = d.unit ? d.unit.root.x + d.ox : d.x, y = d.unit ? d.unit.root.y + d.oy : d.y;
    const g = expoOut(Math.min(1, u / Math.max(0.01, d.grow)));
    const S = d.s0 + (d.s1 - d.s0) * g, f = d.frame, k = S / Math.max(f.w, f.h);
    const hw = f.w * k / 2, hh = f.h * k / 2, c = Math.cos(d.ang), sn = Math.sin(d.ang);
    let ero = 0;
    if (u < d.fadeIn) ero = 1 - expoOut(u / d.fadeIn);
    else if (u > d.fadeAt) ero = Math.pow((u - d.fadeAt) / (1 - d.fadeAt), 1.15);
    m.ramp = d.ramp; m.ero = ero; m.soft = d.soft; m.inten = d.i0 + (d.i1 - d.i0) * u; m.alpha = d.alpha;
    m.nx = d.n0 + d.nvx * d.t; m.ny = d.n0 * 0.7 + d.nvy * d.t; m.ns = 1; m.nsy = 1; m.streak = 0;
    const px = (a: number, b: number) => x + a * c - b * sn, py = (a: number, b: number) => y + (a * sn + b * c) * d.flat;
    const bt = d.layer === 'ink' ? v.ink : d.layer === 'ground' ? v.ground : v.glow;
    bt.stripBegin(f);
    bt.stripPointUV(px(-hw, -hh), py(-hw, -hh), px(-hw, hh), py(-hw, hh), 0, m.nx, m);
    bt.stripPointUV(px(hw, -hh), py(hw, -hh), px(hw, hh), py(hw, hh), 1, m.nx + 1, m);
    bt.stripEnd();
  }
}

/** V2Fx của atlas Giang Hồ trên stage này (tạo lười), chạy theo thời gian sim. null khi v2 tắt hoặc atlas chưa nạp. */
function g32State(stage: FxStage): G32 | null {
  const base = stage.v2;
  if (!base || !g32) return null;
  let s = g32fx.get(stage);
  if (!s) {
    const t = { main: g32.main, noise: base.tex.noise, ramp: base.tex.ramp, frames: g32.frames, meta: {} } as unknown as V2Tex;
    // Vạn Kiếm Quy Hưu cần tới khoảng 130 mảnh cùng lúc (5 mục tiêu, 12 kiếm bay, kiếm cắm lại). Lưới chung của sân.
    const ns: G32 = { fx: stage.v2With(t, 200), run: false, dt: 0, discs: [] };
    ns.fx.pre = () => drawDiscs(ns);
    g32fx.set(stage, ns);
    s = ns;
  }
  const st = s;
  if (!st.run) {
    st.run = true;
    stage.addUpdater(dt => { st.dt = dt; st.fx.update(dt); return st.fx.count > 0 || st.discs.some(d => d.live); }, () => {
      st.run = false; st.fx.clear();
      for (const d of st.discs) d.live = false;
    });
  }
  return st;
}
function gh32(stage: FxStage): V2Fx | null { return g32State(stage)?.fx ?? null; }

/**
 * Đĩa gh32 nằm phẳng quay quanh trục đứng (xem Disc). size (px cạnh dài), flat, spin (rad/giây), from, to, grow, dur, delay,
 * inten, inten2, alpha, fadeIn, fadeAt, soft, layer, unit (bám chân người), nvx, nvy.
 */
function disc(stage: FxStage, frame: string, x: number, y: number, o: {
  size: number; flat?: number; spin?: number; ang?: number; from?: number; to?: number; grow?: number; dur?: number; delay?: number; ramp: number;
  inten?: number; inten2?: number; alpha?: number; fadeIn?: number; fadeAt?: number; soft?: number; layer?: 'ink' | 'ground' | 'glow';
  unit?: UnitView | null; nvx?: number; nvy?: number;
}) {
  const s = g32State(stage);
  const f = g32?.frames[frame];
  if (!s || !f) return;
  let d = s.discs.find(k => !k.live);
  if (!d) {
    if (s.discs.length >= 24) return;
    d = {} as Disc;
    s.discs.push(d);
  }
  const unit = o.unit ?? null;
  Object.assign(d, {
    live: true, frame: f, layer: o.layer ?? 'ground', t: 0, delay: o.delay ?? 0, dur: o.dur ?? 1, x, y, unit,
    ox: unit ? x - unit.root.x : 0, oy: unit ? y - unit.root.y : 0,
    s0: o.size * (o.from ?? 0.6), s1: o.size * (o.to ?? 1), grow: o.grow ?? 0.3, flat: o.flat ?? 0.4, ang: o.ang ?? rand(0, TAU), spin: o.spin ?? 1,
    ramp: o.ramp, i0: o.inten ?? 1, i1: o.inten2 ?? (o.inten ?? 1) * 0.8, alpha: o.alpha ?? 1, fadeIn: o.fadeIn ?? 0.12, fadeAt: o.fadeAt ?? 0.6,
    soft: o.soft ?? 0.3, nvx: o.nvx ?? 0.3, nvy: o.nvy ?? 0.1, n0: Math.random()
  });
}
const isG32 = (f: string | undefined) => !!f && f.startsWith('gh32_');
/** V2Fx vẽ được mảnh f: atlas Giang Hồ cho gh32_*, còn lại atlas v2 chung. */
const vfxOf = (stage: FxStage, f: string | undefined) => (isG32(f) ? gh32(stage) : stage.v2);

/**
 * Luồng vật bay từ người ra chiêu tới điểm đặt (hoặc ngược lại khi params.back): kiếm khí, chưởng, tim, sóng âm, đốm.
 * ev: v2frame, ramp, count, dur (thời gian bay mỗi vật), interval (giãn cách phóng), size, height (độ vồng), spread
 * (lệch ngang ngẫu nhiên), power, stretch, delay. params: from ('center' | 'weapon' | 'feet'), back, orient ('vel' | 'up'),
 * rot (độ, cộng thêm vào hướng bay), trail (vệt kéo theo, 0..1), pop (cỡ chớp lúc tới, 0 là không), land ('ground' thì
 * điểm tới là chân), ink (vệt mực dưới đường bay).
 */
const v2Stream: CustomFx = (stage, ev, p, ctx, color) => {
  // Vật bay là mảnh gh32_* thì vẽ ở V2Fx của atlas Giang Hồ; vệt kéo, chớp tới, mực vẫn ở atlas v2 chung.
  const vb = stage.v2, v = vfxOf(stage, ev.v2frame);
  if (!v || !vb) return;
  // at allies gồm cả người ra chiêu: không bay từ mình tới mình.
  if (p.unit === ctx.caster) return;
  const ramp = v.ramp(vRamp(ev), color);
  const c = ctx.caster;
  const fromMode = str(ev, 'from', 'center');
  const src = fromMode === 'weapon' ? c.weaponTip() : fromMode === 'feet' ? { x: c.root.x, y: c.root.y } : c.center();
  const dst = str(ev, 'land', '') === 'ground' ? { x: p.x, y: p.feet } : { x: p.x, y: p.y };
  const back = ev.params?.back === true;
  const A = back ? dst : src, B = back ? src : dst;
  const n = ev.count ?? 6, T = ev.dur ?? 0.32, gap = ev.interval ?? 0.035, size = ev.size ?? 90;
  const arc = ev.height ?? 50, spread = ev.spread ?? 30, inten = ev.power ?? 1.2;
  const orient = str(ev, 'orient', 'vel'), rotOff = vNum(ev, 'rot', 0) * Math.PI / 180;
  const trail = vNum(ev, 'trail', 0), pop = vNum(ev, 'pop', 0);
  const base = ev.delay ?? 0;
  for (let i = 0; i < n; i++) {
    const d = base + i * gap;
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1;
    // Điểm giữa vồng lên và lệch ngang (pháp tuyến của đường nối), mỗi vật một chút khác.
    const nx = -dy / L, ny = dx / L;
    const side = rand(-1, 1) * spread, up = arc * rand(0.6, 1.3);
    const ax0 = A.x + rand(-spread, spread) * 0.4, ay0 = A.y + rand(-spread, spread) * 0.4;
    const mx = (ax0 + B.x) / 2 + nx * side, my = (ay0 + B.y) / 2 + ny * side - up;
    const T2 = T * rand(0.9, 1.1);
    const vx = 2 * (mx - ax0) / T2, vy = 2 * (my - ay0) / T2;
    const accX = 2 * (ax0 - 2 * mx + B.x) / (T2 * T2), accY = 2 * (ay0 - 2 * my + B.y) / (T2 * T2);
    const flip = B.x < A.x;
    const e = v.spawn(ax0, ay0, {
      frame: ev.v2frame ?? 'streak', size: size * rand(0.85, 1.15), stretch: ev.stretch ?? 1, dur: T2 + 0.06, delay: d, ramp,
      inten, inten2: inten * 0.85, vx, vy, ax: accX, ay: accY, from: 0.55, to: 1, grow: 0.25, fadeIn: 0.12, fadeAt: 0.82,
      soft: 0.3, nvx: -2.5, nvy: 0, streak: 0.6, flipY: orient === 'vel' && flip, rot: orient === 'up' ? (flip ? -rotOff : rotOff) : 0
    });
    if (!e) return;
    if (orient === 'vel') { e.rotVel = true; e.rotTan = flip ? -rotOff : rotOff; }
    if (orient === 'spin') e.spin = rand(8, 14) * (flip ? -1 : 1);
    if (trail > 0) {
      const t = vb.spawn(ax0, ay0, { frame: 'streak', size: size * 1.6 * trail, stretch: 0.7, dur: T2 + 0.04, delay: d + 0.015, ramp, inten: inten * 0.8, inten2: inten * 0.5, vx, vy, ax: accX, ay: accY, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.1, fadeAt: 0.6, soft: 0.35, nvx: -3, streak: 1 });
      if (t) t.rotVel = true;
    }
    if (pop > 0) vb.spawn(B.x, B.y, { frame: 'dot', size: pop, dur: 0.22, delay: d + T2 * 0.95, ramp, inten: inten * 1.05, inten2: 0.7, from: 0.4, to: 1.1, grow: 0.25, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4, nvy: -1.2 });
  }
  if (ev.params?.ink === true) {
    const mx = (A.x + B.x) / 2, my = (c.root.y + p.feet) / 2;
    vb.spawn(mx, my, { frame: 'puff', size: Math.hypot(B.x - A.x, B.y - A.y) * 0.9, flat: 0.25, dur: n * gap + T + 0.3, delay: base, ramp: 'ink', alpha: 0.22, from: 0.7, to: 1, fadeIn: 0.15, fadeAt: 0.6, layer: 'ink', rot: Math.atan2(B.y - A.y, B.x - A.x) });
  }
};

/**
 * Tia nối người ra chiêu với điểm đặt: một vệt sáng kéo giãn theo đường nối, thớ chảy về phía mục tiêu, lõi mảnh chồng lên.
 * ev: ramp, width (px), dur, power, delay. params: from ('center' | 'weapon'), core (0 tắt lõi).
 */
const v2Tether: CustomFx = (stage, ev, p, ctx, color) => {
  const v = stage.v2;
  if (!v) return;
  const ramp = v.ramp(vRamp(ev), color);
  const c = ctx.caster;
  const A = str(ev, 'from', 'center') === 'weapon' ? c.weaponTip() : c.center();
  const dx = p.x - A.x, dy = p.y - A.y, L = Math.hypot(dx, dy);
  if (L < 10) return;
  const rot = Math.atan2(dy, dx), mx = (A.x + p.x) / 2, my = (A.y + p.y) / 2;
  const W = ev.width ?? 34, dur = ev.dur ?? 0.45, inten = ev.power ?? 1.15, delay = ev.delay ?? 0;
  // Mảnh streak 192x32: size là bề dài, stretch đưa bề dày về W.
  const st = (w: number) => w / (L * 32 / 192);
  v.spawn(mx, my, { frame: 'streak', size: L * 1.08, stretch: st(W), dur, delay, ramp, inten, inten2: inten * 0.7, rot, from: 0.3, to: 1, grow: 0.18, fadeIn: 0.04, fadeAt: 0.45, soft: 0.35, nvx: -3.2, streak: 1 });
  if (vNum(ev, 'core', 1) > 0) v.spawn(mx, my, { frame: 'streak', size: L, stretch: st(W * 0.32), dur: dur * 0.8, delay, ramp, inten: inten * 1.3, inten2: inten * 0.8, rot, from: 0.3, to: 1, grow: 0.15, fadeIn: 0.03, fadeAt: 0.4, soft: 0.3, nvx: -4.5, streak: 1 });
};

/**
 * Mảnh v2 bám theo người (p.unit) cho đúng chỗ khi con rối di chuyển, thêm xoay và trôi: vòng thái cực dưới chân, tim trên
 * đầu, sen nở. ev: v2frame, ramp, size, flat, from, to, dur, spin, power, alpha, layer, fadeIn, fadeAt, delay, dy.
 * params: rise (px trôi lên trong đời), feet (đặt ở chân).
 */
const v2Stick: CustomFx = (stage, ev, p, ctx, color) => {
  const v = vfxOf(stage, ev.v2frame);
  if (!v) return;
  const ramp = v.ramp(vRamp(ev), color);
  const face = ctx.caster.facing;
  const y = ev.params?.feet === true ? p.feet : p.y;
  const dur = ev.dur ?? 1;
  v.spawn(p.x, y, {
    frame: ev.v2frame ?? 'dot', ramp, size: ev.size, dur, delay: ev.delay ?? 0, from: ev.from ?? 0.6, to: ev.to ?? 1, flat: ev.flat ?? 1,
    rot: (ev.rot ?? 0) * Math.PI / 180 * face, spin: (ev.spin?.[0] ?? 0) * face, inten: ev.power ?? 1.15, alpha: ev.alpha,
    layer: ev.layer === 'ground' ? 'ground' : 'glow', fadeIn: ev.fadeIn ?? 0.15, fadeAt: ev.fadeAt ?? 0.55, soft: 0.3,
    vy: -vNum(ev, 'rise', 0) / dur, nvx: (ev.velocity ?? 0.3) * face, nvy: -0.4, unit: p.unit, flipY: face < 0 && ev.layer !== 'ground'
  });
};

// Kiếm Thánh Về Hưu, Giáo Chủ Livestream, Lang Băm Giang Hồ

const DEG = Math.PI / 180;
const hexNum = (c: string | undefined, d: number) => (c ? parseInt(c.replace('#', ''), 16) : d);

/** Sprite từ texture trong pool riêng (add cho vùng sáng). Ảnh chưa nạp thì null (bỏ món đó). */
function p32(stage: FxStage, name: P32Name, addBlend = false): Sprite | null {
  void p32Pack.get(name)?.ensure();
  const t = p32Tex.get(name);
  return t ? takeSprite(stage, t, addBlend) : null;
}

// Kiếm Thánh: ngồi uống trà (nội tại delayedStart, nhóm kit)
// Sim phát impact passive_kiem_thanh_ve_huu lúc bắt đầu ngồi (bước đầu trận) và passive_kiem_thanh_ve_huu_done lúc uống xong
// (packages/sim/src/battle/passives.ts), nên chén trà sống đúng bằng giờ ngồi của sim, đổi dữ liệu seconds không phải sửa ở đây.

/** Chén trà đang cầm của từng Kiếm Thánh: xong thì tea.done = true để vòng cập nhật thu chén. */
const teas = new WeakMap<UnitView, { done: boolean }>();

/**
 * Kiếm Thánh ngồi uống trà: chén (đạo cụ chén của Tiểu Nhị) nâng lên kề miệng theo nhịp, khói trà bốc lên, chữ "Uống trà đã".
 * Sống tới khi có passive_kiem_thanh_ve_huu_done (ktvTeaDone), tướng gục, hoặc tối đa ev.dur giây (mặc định 20).
 */
const ktvTea: CustomFx = (stage, ev, _p, ctx) => {
  const c = ctx.caster;
  const old = teas.get(c);
  if (old) old.done = true;
  const st = { done: false };
  teas.set(c, st);
  const s = prop(stage, 'tieu_nhi_rot_ruou_cup', null);
  const h = unitH(ctx), w = h * 0.2 * (ev.size ?? 1), maxDur = ev.dur ?? 20;
  if (s) { s.scale.set(w / s.texture.width); s.alpha = 0; }
  let t = 0, puff = 0;
  const hd0 = c.head();
  popText(stage, hd0.x, hd0.y - h * 0.32, str(ev, 'text', 'Uống trà đã'), 0xd6e2ea, 0.42, 1.1, 0.1);
  stage.addUpdater(dt => {
    t += dt;
    if (st.done || !c.alive || t > maxDur) return false;
    const hd = c.head();
    // Nhịp nhấp trà: mỗi 2,4 giây nâng chén lên kề miệng 0,6 giây rồi hạ xuống ngang ngực.
    const k = (t % 2.4) / 0.6, lift = k < 1 ? Math.sin(k * Math.PI) : 0;
    const x = hd.x + c.facing * h * (0.16 - 0.06 * lift), y = hd.y + h * (0.32 - 0.22 * lift);
    if (s) {
      s.x = x; s.y = y; s.rotation = -c.facing * 0.5 * lift;
      s.alpha = Math.min(1, t / 0.2);
    }
    puff -= dt;
    if (puff <= 0) {
      puff = 0.32;
      stage.sparks.burst(x, y - w * 0.4, { count: 1, frame: 'dust', color: 0xe8eef2, alpha: 0.35, speed: [14, 30], life: [0.9, 1.3], angle: -Math.PI / 2, spread: 0.5, gravity: -30, size: 0.35, size2: 0.9, priority: 0 });
    }
    return true;
  }, () => { if (s) s.visible = false; });
};

/** Kiếm Thánh uống xong: chén bay lên tan, kính lão lóe, quầng bạc quanh người, chữ "Hết giờ nghỉ". */
const ktvTeaDone: CustomFx = (stage, ev, _p, ctx, color) => {
  const c = ctx.caster;
  const st = teas.get(c);
  if (st) st.done = true;
  const hd = c.head(), h = unitH(ctx);
  const s = prop(stage, 'tieu_nhi_rot_ruou_cup', null);
  if (s) {
    const sc = h * 0.2 / s.texture.width, x0 = hd.x + c.facing * h * 0.16, y0 = hd.y + h * 0.32;
    run(stage, 0.45, u => {
      s.scale.set(sc * (1 - 0.4 * u)); s.x = x0 + c.facing * 40 * u; s.y = y0 - 90 * out3(u); s.rotation = c.facing * 6 * u; s.alpha = 1 - u;
    }, hide(s));
  }
  ktvGlint(stage, ev, _p, ctx, color);
  stage.sprites.play('ringSoft', c.root.x, c.root.y, { tint: 0xd6e0e8, dur: 0.5, sx0: 0.4, sx1: 2.2, sy0: 0.15, sy1: 0.8, a0: 0.8 });
  stage.sprites.play('glow', hd.x, hd.y + h * 0.3, { tint: 0xd6e0e8, dur: 0.45, sx0: 0.6, sx1: 2.2, a0: 0.6 });
  popText(stage, hd.x, hd.y - h * 0.32, str(ev, 'text', 'Hết giờ nghỉ'), 0xd6e0e8, 0.46, 1.0, 0.05);
};

/**
 * Nhóm kit: móc đồng bộ dấu Người Xem theo sim. Sim phát status 'mark' có src khi gắn dấu brand (until là hạn thật)
 * và khi nổ (until bằng time). Gọi từ BattleView.onStatus với sự kiện status 'mark' có src (chưa nối, xem báo cáo nhóm kit):
 * dấu đang vẽ của đúng người gắn lấy hạn theo sim; nổ ở sim thì dấu biến mất kể cả khi timeline chiêu không gọi pop.
 */
export function gcmBrandSync(e: { time: number; unit: string; until: number; src?: string }, viewOf: (uid: string) => UnitView | null) {
  if (!e.src) return;
  const u = viewOf(e.unit);
  if (!u) return;
  const mk = markStage ? marks.get(markStage)?.get(u)?.find(m => m.by === e.src && !m.popped) : undefined;
  if (mk) mk.left = Math.max(0, e.until - e.time);
}
/** FxStage vẽ dấu gần nhất (một trận một FxStage), để gcmBrandSync tìm. */
let markStage: FxStage | null = null;

/** Kiếm Thánh: kính lão lóe một cái (đẩy gọng kính ngắm địch). */
const ktvGlint: CustomFx = (stage, ev, _p, ctx) => {
  const c = ctx.caster, h = c.head();
  const x = h.x + c.facing * unitH(ctx) * 0.07, y = h.y + unitH(ctx) * 0.03, d = ev.delay ?? 0.12;
  stage.sprites.play('flare', x, y, { tint: 0xe8f0f6, dur: 0.22, delay: d, sx0: 0.2, sy0: 0.2, sx1: 1.1, sy1: 0.35, a0: 1 });
  stage.sprites.play('star', x, y, { tint: 0xffffff, dur: 0.3, delay: d, sx0: 0.15, sx1: 0.75, a0: 1, spin: 7 });
};

/**
 * Kiếm Thánh, Kiếm Ý Lương Hưu: một đường kiếm thẳng theo cột (dirX, dirY của ngữ cảnh, như sim tính đường cột dài
 * params.length). Kiếm ý (art) phóng dọc đường trong params.fly giây, sau lưng nó vạch sáng v2 vẽ dần từng đoạn, vệt mực dưới
 * đất; mục tiêu nào kiếm đi qua thì lóe vệt cắt ngang đúng lúc đó. ev: ramp, width, dur, power.
 */
const ktvLine: CustomFx = (stage, ev, _p, ctx, color) => {
  const c = ctx.caster;
  const L = num(ev, 'length', 560), fly = num(ev, 'fly', 0.16), W = ev.width ?? 30, dur = ev.dur ?? 0.55, inten = (ev.power ?? 1.15) * 0.8;
  const o = c.center();
  // Hướng cột tính chân tới chân như sim (dirX, dirY của ngữ cảnh đo từ chân tới giữa thân nên chếch lên trời).
  let dx = c.facing as number, dy = 0;
  if (ctx.targets.length) {
    let fx = 0, fy = 0;
    for (const t of ctx.targets) { fx += t.root.x; fy += t.root.y; }
    dx = fx / ctx.targets.length - c.root.x; dy = fy / ctx.targets.length - c.root.y;
  }
  const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
  const rot = Math.atan2(dy, dx);
  const v = stage.v2;
  if (v) {
    const ramp = v.ramp(vRamp(ev), color);
    const N = 6, seg = L / N;
    const st = (w: number) => w / (seg * 1.1 * 32 / 192);
    for (let i = 0; i < N; i++) {
      const mx = o.x + dx * seg * (i + 0.5), my = o.y + dy * seg * (i + 0.5), d = fly * (i + 0.5) / N;
      v.spawn(mx, my, { frame: 'streak', size: seg * 1.1, stretch: st(W), dur: dur - d * 0.5, delay: d, ramp, inten, inten2: inten * 0.6, rot, from: 0.6, to: 1, grow: 0.1, fadeIn: 0.02, fadeAt: 0.35, soft: 0.35, nvx: -3.5, streak: 1 });
      v.spawn(mx, my, { frame: 'streak', size: seg * 1.05, stretch: st(W * 0.3), dur: (dur - d * 0.5) * 0.7, delay: d, ramp, inten: inten * 1.1, inten2: inten * 0.8, rot, from: 0.6, to: 1, grow: 0.1, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, nvx: -5, streak: 1 });
    }
    // Vệt mực dọc đường cột dưới đất, cho nền Sơn Thủy sáng.
    v.spawn(c.root.x + dx * L * 0.5, c.root.y + dy * L * 0.5, { frame: 'puff', size: L, flat: 0.12, dur: dur + 0.5, ramp: 'ink', alpha: 0.26, from: 0.6, to: 1, fadeIn: 0.1, fadeAt: 0.5, layer: 'ink', rot });
  }
  // Kiếm ý phóng dọc đường (giữ tua kiếm luôn ở dưới khi quay sang trái).
  const s = p32(stage, 'ktv_jian', true);
  if (s) {
    const w = unitH(ctx) * 1.5 * (ev.size ?? 1), sc = w / s.texture.width;
    s.tint = 0xdfe8ee; s.rotation = rot; s.anchor.set(0.85, 0.5);
    run(stage, fly + 0.22, u => {
      const t = u * (fly + 0.22), f = Math.min(1, t / fly);
      const along = L * out3(f) + (t > fly ? (t - fly) * 300 : 0);
      s.x = o.x + dx * along; s.y = o.y + dy * along;
      s.scale.set(sc * (0.7 + 0.3 * Math.min(1, f * 2)), sc * (dx < 0 ? -1 : 1));
      s.alpha = t < fly ? 1 : Math.max(0, 1 - (t - fly) / 0.22);
    }, hide(s));
  }
  // Lóe cắt trên từng người đúng lúc kiếm đi qua.
  for (const t of ctx.targets) {
    const q = t.center();
    const along = Math.max(0, (q.x - o.x) * dx + (q.y - o.y) * dy);
    const u = Math.min(1, along / L);
    // Nghịch đảo out3 để ra thời điểm kiếm tới chỗ đó.
    const d = fly * (1 - Math.cbrt(1 - u));
    stage.sprites.play('flare', q.x, q.y, { tint: 0xc8d6e2, dur: 0.18, delay: d, sx0: 0.4, sy0: 0.3, sx1: 1.6, sy1: 0.35, a0: 0.9, rot });
  }
};

/**
 * Kiếm Thánh, Vạn Kiếm Quy Hưu (gom): count kiếm gỗ (art) trồi lên quanh chân, xoay ốc một nhịp rồi vút thẳng lên trời
 * ra khỏi mép trên. dur, params.radius.
 */
const ktvSwarm: CustomFx = (stage, ev, _p, ctx) => {
  const n = ev.count ?? 8, dur = ev.dur ?? 0.42, r = num(ev, 'radius', 80);
  const c = ctx.caster, h = unitH(ctx);
  const v = stage.v2;
  for (let i = 0; i < n; i++) {
    const s = p32(stage, 'ktv_woodsword');
    if (!s) return;
    const sc = h * 0.5 / s.texture.width, a0 = (i / n) * Math.PI * 2, delay = i * 0.025;
    s.tint = 0xc49a6c; s.anchor.set(0.5); s.alpha = 0;
    const x0 = c.root.x, y0 = c.root.y - h * 0.15;
    run(stage, dur, u => {
      const a = a0 + u * 5;
      const rad = r * (1 - 0.6 * u);
      s.x = x0 + Math.cos(a) * rad;
      s.y = y0 + Math.sin(a) * rad * 0.3 - u * u * u * 900;
      // Mũi chĩa lên trời, nghiêng theo vòng xoay.
      s.rotation = -Math.PI / 2 + Math.sin(a) * 0.25;
      s.scale.set(sc * (u < 0.15 ? out3(u / 0.15) : 1));
      s.alpha = u < 0.12 ? u / 0.12 : u > 0.85 ? (1 - u) / 0.15 : 1;
    }, hide(s), delay);
    // Vệt sáng bám theo lúc vút lên.
    if (v) v.spawn(x0 + Math.cos(a0 + 3) * r * 0.5, y0 - 200, { frame: 'streak', size: 260, stretch: 0.5, dur: 0.22, delay: delay + dur * 0.6, ramp: v.ramp('gh_huu'), inten: 1, inten2: 0.6, rot: -Math.PI / 2, vy: -1400, from: 0.5, to: 1, grow: 0.2, fadeAt: 0.4, soft: 0.3, nvx: -3, streak: 1 });
  }
};

/**
 * Kiếm Thánh, Vạn Kiếm Quy Hưu (rơi): mỗi mục tiêu params.waves đợt, mỗi đợt count kiếm gỗ (art) cắm chéo từ trời xuống
 * quanh chân trong params.fall giây, rung rồi nằm lại params.hold giây, mờ và lún. Lúc cắm: bụi đất, mảnh sáng v2, tia lửa
 * nhỏ. Đợt cách nhau params.gap giây (sim đánh 3 nhịp trong một impact, đây là phần nhìn).
 */
const ktvRain: CustomFx = (stage, ev, p, ctx) => {
  const waves = num(ev, 'waves', 3), gap = num(ev, 'gap', 0.2), per = ev.count ?? 2, fall = num(ev, 'fall', 0.13), hold = num(ev, 'hold', 0.45);
  const h = unitH(ctx), v = stage.v2;
  const ramp = v ? v.ramp('gh_huu') : 0;
  for (let w = 0; w < waves; w++) {
    for (let i = 0; i < per; i++) {
      const s = p32(stage, 'ktv_woodsword');
      if (!s) return;
      const delay = w * gap + i * 0.05 + rand(0, 0.03);
      const side = (i % 2 ? 1 : -1) * rand(10, 34) + rand(-6, 6);
      const tilt = side * 0.008 + rand(-0.3, 0.3);
      const gx = p.x + side, gy = p.feet + rand(-6, 8);
      const sc = h * 0.5 / s.texture.width;
      // Mũi kiếm ở phải ảnh: neo ở mũi, quay 90 độ cho mũi chúc xuống.
      s.tint = 0xc49a6c; s.anchor.set(0.95, 0.5); s.alpha = 0;
      const sx = gx - Math.sin(tilt) * 420, sy = gy - Math.cos(tilt) * 420;
      let landed = false;
      run(stage, fall + hold + 0.25, u => {
        const t = u * (fall + hold + 0.25);
        s.rotation = Math.PI / 2 - tilt;
        s.scale.set(sc);
        if (t < fall) {
          const f = t / fall;
          s.x = sx + (gx - sx) * f * f; s.y = sy + (gy - sy) * f * f; s.alpha = Math.min(1, f * 3);
          return;
        }
        if (!landed) {
          landed = true;
          stage.dust.burst(gx, gy - 4, { count: 3, frame: 'dust', color: 0xa99a84, alpha: 0.55, speed: [60, 180], life: [0.35, 0.6], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -30, drag: 3, size: 0.5, size2: 1.5, fadeIn: 0.1, radius: 8, priority: 0 });
          stage.sparks.burst(gx, gy - 8, { count: 3, frame: 'spark', color: 0xffffff, color2: 0xd6e0e8, speed: [160, 340], life: [0.12, 0.22], angle: -Math.PI / 2, spread: 2.2, gravity: 600, stretch: 0.8, size: 0.4, size2: 0.2, priority: 0 });
          if (v) v.spawn(gx, gy - h * 0.18, { frame: 'dot', size: 90, dur: 0.2, ramp, inten: 1.15, inten2: 0.6, from: 0.4, to: 1.1, grow: 0.25, fadeIn: 0.01, fadeAt: 0.3, soft: 0.4, nvy: -1 });
        }
        const k = t - fall;
        // Cắm xuống rung rung rồi lún dần, mờ ở cuối.
        const wob = Math.sin(k * 60) * 0.08 * Math.max(0, 1 - k / 0.25);
        s.rotation = Math.PI / 2 - tilt + wob;
        s.x = gx; s.y = gy + 14 + Math.max(0, k - hold) * 60;
        s.alpha = k > hold ? Math.max(0, 1 - (k - hold) / 0.25) : 1;
      }, hide(s), delay);
      // Vệt sáng rơi theo kiếm (v2, gộp batch).
      if (v) v.spawn((sx + gx) / 2, (sy + gy) / 2, { frame: 'streak', size: 300, stretch: 0.45, dur: fall + 0.06, delay, ramp, inten: 0.9, inten2: 0.5, rot: Math.PI / 2 - tilt, from: 0.5, to: 1, grow: 0.3, fadeIn: 0.2, fadeAt: 0.5, soft: 0.3, nvx: -3, streak: 1 });
    }
  }
};

/** Dấu Người Xem đang gắn: ai gắn, sprite, hạn (giây sim còn lại), đã nổ chưa. Khóa theo đơn vị bị gắn. */
interface ViewerMark { by: string; s: Sprite; left: number; popped: boolean }
const marks = new WeakMap<FxStage, Map<UnitView, ViewerMark[]>>();
function markList(stage: FxStage, u: UnitView) {
  let m = marks.get(stage);
  if (!m) marks.set(stage, m = new Map());
  markStage = stage;
  let l = m.get(u);
  if (!l) m.set(u, l = []);
  return l;
}

/**
 * Giáo Chủ, Lên Sóng: gắn dấu Người Xem (art mắt trong màn điện thoại) lơ lửng trên đầu mục tiêu dur giây sim (dữ liệu sim:
 * brand 10 giây). Sim không phát dấu cho VFX lúc nổ nên file này tự nhớ: chiêu kế của cùng giáo chủ gọi
 * x_giao_chu_livestream_pop để nổ. Gắn lại khi đang có thì gia hạn. Mục tiêu gục thì dấu mờ đi.
 */
const gcmMark: CustomFx = (stage, ev, p, ctx, color) => {
  const u = p.unit;
  if (!u || u === ctx.caster) return;
  const by = ctx.caster.snap.uid, dur = ev.dur ?? 10;
  const list = markList(stage, u);
  const old = list.find(m => m.by === by && !m.popped && m.left > 0);
  if (old) { old.left = dur; return; }
  const s = p32(stage, 'gcm_eye');
  if (!s) return;
  const sc = unitH(ctx) * 0.4 * (ev.size ?? 1) / s.texture.height;
  s.tint = color; s.alpha = 0;
  const mk: ViewerMark = { by, s, left: dur, popped: false };
  list.push(mk);
  let t = 0;
  const off = rand(0, 6);
  stage.addUpdater(dt => {
    if (mk.popped) return false;
    t += dt; mk.left -= dt;
    const hd = u.head();
    const pop = t < 0.18 ? out3(t / 0.18) * 1.25 : 1.25 - 0.25 * Math.min(1, (t - 0.18) / 0.12);
    // Nháy mắt: mỗi khoảng 2 giây co dọc một nhịp ngắn.
    const blink = ((t + off) % 2.2) < 0.12 ? 0.35 : 1;
    s.scale.set(sc * pop, sc * pop * blink);
    s.x = hd.x; s.y = hd.y - unitH(ctx) * 0.36 + Math.sin((t + off) * 2.6) * 4;
    const fade = !u.alive || !u.root.visible ? 0 : mk.left < 0.4 ? mk.left / 0.4 : 1;
    s.alpha = Math.min(1, t / 0.12) * fade * 0.95;
    if (mk.left <= 0 || (!u.alive && t > 0.3)) return false;
    return true;
  }, () => {
    s.visible = false;
    const i = list.indexOf(mk);
    if (i >= 0) list.splice(i, 1);
  });
};

/**
 * Giáo Chủ: nổ dấu Người Xem của chính giáo chủ này trên mục tiêu (nếu còn): mắt bung to rồi vỡ, mảnh tím, chớp v2, chữ.
 * Gọi ở mốc 0 của tuyệt kỹ và Thiên Mệnh (sim nổ dấu trước khi đánh và gắn dấu mới). params.text.
 */
const gcmPop: CustomFx = (stage, ev, p, ctx, color) => {
  const u = p.unit;
  if (!u) return;
  const list = marks.get(stage)?.get(u);
  const mk = list?.find(m => m.by === ctx.caster.snap.uid && !m.popped && m.left > 0);
  if (!mk) return;
  mk.popped = true;
  const s = mk.s, x = s.x, y = s.y, sc = s.scale.x;
  s.visible = true;
  run(stage, 0.28, f => {
    s.scale.set(sc * (1 + 0.9 * out3(f)));
    s.alpha = 1 - f;
    s.x = x; s.y = y;
  }, () => {
    s.visible = false;
    const i = list!.indexOf(mk);
    if (i >= 0) list!.splice(i, 1);
  });
  stage.sparks.burst(x, y, { count: 7, frame: 'shard', color: 0xffffff, color2: color, speed: [220, 460], life: [0.25, 0.45], spread: Math.PI * 2, gravity: 500, size: 0.5, size2: 0.2, randomRotation: true, priority: 1 });
  const v = stage.v2;
  if (v) {
    const ramp = v.ramp(vRamp(ev), color);
    v.spawn(x, y, { frame: 'dot', size: 100, dur: 0.24, ramp, inten: 1.1, inten2: 0.6, from: 0.3, to: 1.2, grow: 0.2, fadeIn: 0.01, fadeAt: 0.3, soft: 0.4 });
    v.spawn(x, y, { frame: 'ring', size: 110, dur: 0.3, ramp, inten: 0.8, inten2: 0.4, from: 0.3, to: 1.3, grow: 0.3, fadeAt: 0.3, soft: 0.3 });
  }
  const txt = str(ev, 'text', '');
  if (txt) popText(stage, x, y - 24, txt, 0xe2d4f4, 0.42, 0.8, 0.05);
};

/** Giáo Chủ: chấm đỏ "đang quay" nhấp nháy bám đầu điện thoại (mũi vũ khí) trong dur giây. */
const gcmRec: CustomFx = (stage, ev, _p, ctx) => {
  const c = ctx.caster, dur = ev.dur ?? 1.4;
  const dot = stage.sprites.play('glow', 0, 0, { tint: 0xd25a46, dur: dur + 0.05, sx0: 0.32, a0: 1, a1: 1, ease: 0 });
  const ring = stage.sprites.play('ring', 0, 0, { tint: 0xe08070, dur: dur + 0.05, sx0: 0.3, a0: 0.8, a1: 0.8, ease: 0 });
  run(stage, dur, u => {
    const tip = c.weaponTip();
    const on = Math.floor(u * dur / 0.25) % 2 === 0;
    if (dot) { dot.x = tip.x; dot.y = tip.y; dot.alpha = on ? 1 : 0.25; }
    if (ring) {
      const k = (u * dur / 0.5) % 1;
      ring.x = tip.x; ring.y = tip.y; ring.scale.set(0.25 + 0.6 * k); ring.alpha = (1 - k) * 0.7;
    }
  }, () => { if (dot) dot.alpha = 0; if (ring) ring.alpha = 0; });
};

/**
 * Giáo Chủ: thả tương tác bay lên từ điểm đặt: ngón cái (art, blend thường) xen tim (v2 gh_heart). count, dur, params.like
 * (tỉ lệ ngón cái 0..1, mặc định 0,5).
 */
const gcmReact: CustomFx = (stage, ev, p, ctx, color) => {
  const n = ev.count ?? 4, dur = ev.dur ?? 0.9, like = num(ev, 'like', 0.5), h = unitH(ctx);
  const v = stage.v2;
  for (let i = 0; i < n; i++) {
    const d = i * 0.08 + rand(0, 0.04), x0 = p.x + rand(-0.4, 0.4) * h, y0 = p.y - rand(0.2, 0.6) * h, ph = rand(0, 6);
    if (Math.random() < like) {
      const s = p32(stage, 'gcm_like');
      if (!s) continue;
      const sc = h * 0.2 / s.texture.width * rand(0.85, 1.1);
      s.tint = 0xe8d8f0; s.alpha = 0;
      run(stage, dur, u => {
        s.scale.set(sc * (u < 0.15 ? out3(u / 0.15) : 1) * ctx.caster.facing, sc * (u < 0.15 ? out3(u / 0.15) : 1));
        s.x = x0 + Math.sin(ph + u * 8) * 8; s.y = y0 - 110 * u;
        s.alpha = u > 0.65 ? 1 - (u - 0.65) / 0.35 : Math.min(1, u * 8);
      }, hide(s), d);
    } else if (v) {
      v.spawn(x0, y0, { frame: 'gh_heart', size: h * 0.24 * rand(0.8, 1.1), dur, delay: d, ramp: v.ramp(vRamp(ev) ?? 'sakura', color), inten: 1.1, inten2: 0.8, vy: -120 / dur, from: 0.4, to: 1, grow: 0.2, fadeIn: 0.1, fadeAt: 0.6, soft: 0.3, nvx: 0.3 });
    }
  }
};

/** Giáo Chủ, đòn thường Bình Luận Dạo: một bình luận ngắn bật lên trên đầu người trúng. params.words (cách nhau |). */
const gcmComment: CustomFx = (stage, ev, p, ctx, color) => {
  const words = str(ev, 'words', 'Hóng|Xàm|Gạch!|Hay|Ủa?').split('|');
  const h = p.unit ? p.unit.head() : { x: p.x, y: p.y };
  popText(stage, h.x + rand(-14, 14), h.y + (ev.dy ?? -30), words[Math.floor(Math.random() * words.length)]!, color, ev.size ?? 0.4, ev.dur ?? 0.7, 0, rand(-0.12, 0.12) * ctx.caster.facing);
};

/**
 * Giáo Chủ, Ma Công Trực Tiếp: chùm sáng từ điện thoại quét ngang cụm hàng trước. Cụm là mục tiêu đứng trong
 * params.radius (sim CLEAVE_RADIUS 150 của frontRow) quanh mục tiêu gần giáo chủ nhất; đầu chùm chạy từ đầu này sang đầu kia
 * cụm trong dur giây, đi qua ai thì người đó lóe. Chùm vẽ lại mỗi khung bằng vệt v2 sống rất ngắn (vài phần tử cùng lúc).
 * ev: ramp, width, dur, power.
 */
const gcmBeam: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = stage.v2;
  const c = ctx.caster;
  if (!ctx.targets.length) return;
  const R = num(ev, 'radius', 150), dur = ev.dur ?? 0.42, W = ev.width ?? 34, inten = ev.power ?? 1.15;
  let main = ctx.targets[0]!, best = Infinity;
  for (const t of ctx.targets) { const d = Math.hypot(t.root.x - c.root.x, t.root.y - c.root.y); if (d < best) { best = d; main = t; } }
  const row = ctx.targets.filter(t => Math.hypot(t.root.x - main.root.x, t.root.y - main.root.y) <= R);
  // Quét theo phương vuông góc với hướng nhìn (ngang sân): sắp theo x.
  row.sort((a, b) => a.root.x - b.root.x);
  const first = row[0]!.center(), last = row[row.length - 1]!.center();
  const pad = unitH(ctx) * 0.35;
  const ax = first.x - pad, bx = last.x + pad;
  const ramp = v ? v.ramp(vRamp(ev), color) : 0;
  const hit = new Set<UnitView>();
  let acc = 0;
  run(stage, dur, u => {
    const e = sineInOutLocal(u);
    const tx = ax + (bx - ax) * e;
    const ty = first.y + (last.y - first.y) * e;
    const tip = c.weaponTip();
    const dx = tx - tip.x, dy = ty - tip.y, L = Math.hypot(dx, dy) || 1;
    // Mỗi khung (khoảng 1/60 giây) một cặp vệt sống 0,05 giây: thân chùm rộng và lõi mảnh.
    acc += 1;
    if (v) {
      const rot = Math.atan2(dy, dx), mx = (tip.x + tx) / 2, my = (tip.y + ty) / 2;
      const st = (w: number) => w / (L * 32 / 192);
      v.spawn(mx, my, { frame: 'streak', size: L * 1.05, stretch: st(W), dur: 0.06, ramp, inten, inten2: inten * 0.8, rot, from: 1, to: 1, grow: 0.01, fadeIn: 0.01, fadeAt: 0.5, soft: 0.35, nvx: -4, streak: 1 });
      v.spawn(mx, my, { frame: 'streak', size: L, stretch: st(W * 0.3), dur: 0.05, ramp, inten: inten * 1.35, inten2: inten, rot, from: 1, to: 1, grow: 0.01, fadeIn: 0.01, fadeAt: 0.5, soft: 0.3, nvx: -6, streak: 1 });
      v.spawn(tx, ty, { frame: 'dot', size: W * 2.6, dur: 0.07, ramp, inten: inten * 1.2, inten2: inten, from: 1, to: 1, grow: 0.01, fadeIn: 0.01, fadeAt: 0.5, soft: 0.4 });
    }
    // Vệt cháy dưới đất theo đầu chùm.
    if (v && acc % 3 === 0) v.spawn(tx, ty + unitH(ctx) * 0.45, { frame: 'puff', size: W * 3, flat: 0.3, dur: 0.6, ramp, inten: 0.8, inten2: 0.3, from: 0.6, to: 1, fadeIn: 0.05, fadeAt: 0.3, soft: 0.4, layer: 'ground' });
    for (const t of row) {
      if (hit.has(t)) continue;
      const q = t.center();
      if (Math.abs(q.x - tx) < 22 || (row.length === 1 && u > 0.5)) {
        hit.add(t);
        stage.sprites.play('flare', q.x, q.y, { tint: 0xefe4fa, dur: 0.18, sx0: 0.4, sy0: 0.4, sx1: 2, sy1: 0.5, a0: 1 });
        stage.sparks.burst(q.x, q.y, { count: 5, frame: 'spark', color: 0xffffff, color2: color, speed: [200, 420], life: [0.15, 0.3], spread: Math.PI * 2, gravity: 300, stretch: 0.6, size: 0.45, size2: 0.2, priority: 1 });
      }
    }
  });
};
const sineInOutLocal = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));

/** Lang Băm: một lọ thuốc (art) tung từ tay không vồng lên trời, xoay, vụt khỏi mép trên (rơi xuống ở x_..._vial). */
const lbgLob: CustomFx = (stage, ev, _p, ctx) => {
  const s = p32(stage, 'lbg_vial');
  if (!s) return;
  const c = ctx.caster, h = unitH(ctx);
  const sc = h * 0.3 * (ev.size ?? 1) / s.texture.height, dur = ev.dur ?? 0.36;
  const hd = c.head();
  const x0 = hd.x - c.facing * h * 0.15, y0 = hd.y - h * 0.05, side = c.facing * rand(30, 90);
  s.tint = hexNum(ev.color, 0xa8b888); s.alpha = 0;
  run(stage, dur, u => {
    s.scale.set(sc);
    s.x = x0 + side * u; s.y = y0 - 760 * u * u - 80 * u;
    s.rotation = u * 9 * c.facing;
    s.alpha = Math.min(1, u * 6);
  }, hide(s));
};

/**
 * Lang Băm, Thuốc Gia Truyền: lọ thuốc rơi từ trời xuống đầu mục tiêu trong params.fall giây, vỡ: mảnh gốm, bọt và khói
 * độc v2, vũng độc nằm lại dưới chân. delay ngẫu nhiên nhỏ để ba lọ không chạm cùng khung.
 */
const lbgVial: CustomFx = (stage, ev, p, ctx, color) => {
  const s = p32(stage, 'lbg_vial');
  if (!s) return;
  const h = unitH(ctx), fall = num(ev, 'fall', 0.16), delay = (ev.delay ?? 0) + rand(0, 0.06);
  const hd = p.unit ? p.unit.head() : { x: p.x, y: p.y - 40 };
  const sc = h * 0.34 * (ev.size ?? 1) / s.texture.height, spin = rand(-8, 8);
  s.tint = hexNum(ev.color, 0xa8b888); s.alpha = 0;
  const v = stage.v2;
  run(stage, fall, u => {
    s.scale.set(sc);
    s.x = hd.x + (1 - u) * 40; s.y = hd.y - 460 * (1 - u * u) - 10;
    s.rotation = spin * u;
    s.alpha = Math.min(1, u * 5);
  }, () => {
    s.visible = false;
    stage.dust.burst(hd.x, hd.y - 6, { count: 6, frame: 'shard', color: 0xb8c4a0, speed: [180, 380], life: [0.35, 0.6], angle: -Math.PI / 2, spread: 2.6, gravity: 1300, spin: [6, 14], size: 0.55, size2: 0.5, randomRotation: true, floor: p.feet + 4, priority: 1 });
    stage.sparks.burst(hd.x, hd.y, { count: 6, frame: 'bub', color: 0xd8ecb4, color2: color, speed: [60, 200], life: [0.4, 0.8], angle: -Math.PI / 2, spread: 2, gravity: -160, drag: 2, size: 0.45, size2: 0.7, priority: 0 });
    if (v) {
      const ramp = v.ramp(vRamp(ev) ?? 'poison', color);
      v.spawn(hd.x, hd.y, { frame: 'puff', size: h * 0.7, dur: 0.7, ramp, inten: 0.8, inten2: 0.4, from: 0.4, to: 1.2, grow: 0.25, fadeIn: 0.02, fadeAt: 0.35, soft: 0.4, nvy: -0.8, vy: -30 });
      v.spawn(hd.x, hd.y, { frame: 'dot', size: h * 0.4, dur: 0.16, ramp, inten: 0.9, inten2: 0.5, from: 0.4, to: 1.1, grow: 0.2, fadeIn: 0.01, fadeAt: 0.3, soft: 0.4 });
    }
  }, delay);
};

/**
 * Lang Băm, Thuốc Đặc Trị: viên thuốc (art) vồng từ hồ lô tới từng đồng minh được hồi (at allies), tới nơi lấp lánh và
 * vòng xanh. Đồng minh là chính lão thì viên thuốc bật lên rồi rơi vào miệng. dur (thời gian bay).
 */
const lbgPill: CustomFx = (stage, ev, p, ctx, color) => {
  const u = p.unit;
  if (!u) return;
  const s = p32(stage, 'lbg_pill');
  if (!s) return;
  const c = ctx.caster, h = unitH(ctx), dur = ev.dur ?? 0.38;
  const from = c.weaponTip();
  const sc = h * 0.12 * (ev.size ?? 1) / s.texture.width, bend = u === c ? 160 : rand(110, 170), spin = rand(10, 16);
  s.tint = hexNum(ev.color, 0xb8d49c); s.alpha = 0;
  run(stage, dur, f => {
    const to = u.center();
    const mx = (from.x + to.x) / 2, my = Math.min(from.y, to.y) - bend;
    const a = (1 - f) * (1 - f), b = 2 * f * (1 - f), cc = f * f;
    s.x = a * from.x + b * mx + cc * to.x; s.y = a * from.y + b * my + cc * to.y;
    s.rotation = f * spin;
    s.scale.set(sc);
    s.alpha = Math.min(1, f * 6);
  }, () => {
    s.visible = false;
    const q = u.center();
    stage.sprites.play('star', q.x, q.y - 10, { tint: 0xf2fae6, dur: 0.35, sx0: 0.2, sx1: 1.0, a0: 1, spin: 6 });
    stage.sprites.play('glow', q.x, q.y, { tint: color, dur: 0.4, sx0: 0.6, sx1: 1.8, a0: 0.6 });
    stage.ring(u.root.x, u.root.y, color, 0.3, 1.6, 0.4, 0.34);
  });
};

// Chiêu Siêu Việt VFX v2
// Mọi hình là mảnh gh32_* của atlas Giang Hồ (texture trắng xám, tô dải màu lúc chạy), vẽ ở V2Fx thứ hai (gh32); phần sáng
// phụ (vệt, chớp, vòng, mực) ở atlas v2 chung. Atlas chưa nạp thì hàm bỏ qua phần mảnh riêng. Mốc t trong timelineV2 tính
// theo khung động tác của anim <heroId>_tc (t = 0 là khung chạm hit 0,44 của anim, đã co giãn theo windup của sim).

const TAU = Math.PI * 2;

/** Gọi fn sau d giây sim (bụi, hạt cũ cần chạy đúng lúc vật chạm đất). Bị clear thì thôi. */
function later(stage: FxStage, d: number, fn: () => void) {
  let t = -d;
  stage.addUpdater(dt => { t += dt; if (t < 0) return true; fn(); return false; });
}

/** Góc và cờ lật để một mảnh vẽ cho hướng phải lật ngang khi người ra chiêu quay trái (gương qua trục dọc). */
const mirror = (rot: number, face: number) => (face > 0 ? { rot, flipY: false } : { rot: Math.PI - rot, flipY: true });

/**
 * Kiếm Khách, Đã Xem (gom): bóng thoại "đang soạn tin" (gh32_bubble, ba chấm sáng chớp lần lượt) nổi cạnh đầu rồi tan, không
 * gửi gì. dur, size, params.cycles (số vòng chớp ba chấm).
 */
const kkhnTyping: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = gh32(stage);
  if (!v) return;
  const c = ctx.caster, h = unitH(ctx), face = c.facing, ramp = v.ramp(vRamp(ev), color), dur = ev.dur ?? 0.5;
  const hd = c.head();
  const x = hd.x + face * h * 0.34, y = hd.y - h * 0.3, w = h * 0.78 * (ev.size ?? 1);
  const m = mirror(0, face);
  v.spawn(x, y, { frame: 'gh32_bubble', size: w, dur, ramp, inten: 0.95, inten2: 0.8, from: 0.4, to: 1, grow: 0.16, fadeIn: 0.1, fadeAt: 0.72, soft: 0.3, unit: c, nvx: 0.3, ...m });
  // Ba chấm trong ảnh nằm ở 0,41 chiều cao bóng, cách nhau 0,205 bề ngang.
  const cyc = num(ev, 'cycles', 2);
  for (let k = 0; k < cyc; k++) {
    for (let i = 0; i < 3; i++) {
      v.spawn(x + (i - 1) * w * 0.205 * face, y - w * 0.067, { frame: 'dot', size: w * 0.2, dur: 0.12, delay: 0.06 + (k * 3 + i) * 0.055, ramp, inten: 1.5, inten2: 1, from: 0.6, to: 1.1, grow: 0.3, fadeIn: 0.02, fadeAt: 0.4, soft: 0.35, unit: c });
    }
  }
};

/**
 * Kiếm Khách, Đã Xem (chạm): nhát kiếm in thành dấu "đã xem" hai dấu tích (gh32_tick) to hơn thân mục tiêu, bung nhanh, nằm
 * lại một lúc rồi tan; hai vệt chém theo nét dài của dấu tích, chớp và tia văng. size (nhân cỡ), dur.
 */
const kkhnSeen: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const u = p.unit, h = u ? u.height : unitH(ctx);
  const q = u ? u.center() : { x: p.x, y: p.y };
  const ramp = v.ramp(vRamp(ev), color), S = h * 2.1 * (ev.size ?? 1), dur = ev.dur ?? 1.1;
  const x = q.x, y = q.y - h * 0.3;
  v.spawn(x, y, { frame: 'gh32_tick', size: S, dur, ramp, inten: 1.5, inten2: 1.1, from: 0.55, to: 1.05, grow: 0.1, fadeIn: 0.03, fadeAt: 0.6, soft: 0.22, rot: -0.06, nvx: -0.8, unit: u });
  // Nét dài của dấu tích chếch lên phải khoảng 52 độ: hai vệt chém dọc nét đó, lệch nhau như hai dấu.
  const A = -0.9;
  for (let i = 0; i < 2; i++) {
    const ox = (i ? 0.08 : -0.02) * S, oy = (i ? 0.12 : -0.14) * S;
    vb.spawn(x + ox, y + oy, { frame: 'streak', size: S * 1.25, stretch: 0.5, dur: 0.2, delay: 0.03 + i * 0.05, ramp, inten: 1.0, inten2: 0.6, rot: A, from: 0.5, to: 1.1, grow: 0.15, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, nvx: -4, streak: 1 });
  }
  vb.embers(x, y, { count: 9, ramp, angle: A, spread: 1.1, speed: [420, 980], gravity: 700, life: 0.32, size: 54, inten: 1.4 });
  vb.spawn(q.x, u ? u.root.y : p.feet, { frame: 'puff', ramp: 'ink', size: S * 0.8, flat: 0.32, dur: dur, alpha: 0.3, from: 0.6, to: 1, fadeIn: 0.05, fadeAt: 0.5, layer: 'ink' });
};

/**
 * Kiếm Khách, Đã Xem (dư âm, câm lặng): bóng thoại của mục tiêu bật lên trên đầu, một vệt kiếm chém ngang qua, bóng thoại
 * vỡ tan (không cho trả lời). params.cut (giây tới nhát chém).
 */
const kkhnMute: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const u = p.unit;
  if (!u) return;
  const h = u.height, face = -ctx.caster.facing, ramp = v.ramp(vRamp(ev), color);
  const hd = u.head(), w = h * 0.7 * (ev.size ?? 1), cut = num(ev, 'cut', 0.2);
  const x = hd.x + face * h * 0.2, y = hd.y - h * 0.32;
  v.spawn(x, y, { frame: 'gh32_bubble', size: w, dur: cut + 0.22, ramp, inten: 0.95, inten2: 1.1, from: 0.4, to: 1, grow: 0.2, fadeIn: 0.1, fadeAt: cut / (cut + 0.22), soft: 0.18, unit: u, ...mirror(0, face) });
  vb.spawn(x, y, { frame: 'streak', size: w * 1.7, stretch: 0.5, dur: 0.2, delay: cut, ramp, inten: 1.5, inten2: 0.9, rot: -0.18 * face, from: 0.5, to: 1.1, grow: 0.15, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, nvx: -4, streak: 1 });
  vb.embers(x, y, { count: 6, ramp, angle: -0.18, spread: 0.6, speed: [300, 700], gravity: 800, life: 0.3, size: 40, inten: 1.3 });
};

/**
 * Lão Điên, Mưa Dép Lê (gom): count dép lê (gh32_slipper) quay vòng quanh người như lốc trong dur giây, rồi văng thẳng lên
 * trời ra khỏi mép trên (vệt sáng kéo theo). params.radius.
 */
const ldnsWhirl: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const c = ctx.caster, h = unitH(ctx), face = c.facing, ramp = v.ramp(vRamp(ev), color);
  const n = ev.count ?? 6, dur = ev.dur ?? 0.34, R = num(ev, 'radius', h * 0.62);
  const x0 = c.root.x, y0 = c.root.y - h * 0.42, w = 11 * face;
  for (let i = 0; i < n; i++) {
    const d = i * 0.02, a0 = (i / n) * TAU;
    const e = v.spawn(x0, y0, { frame: 'gh32_slipper', size: h * 0.6, dur, delay: d, ramp, inten: 1.35, inten2: 1.4, from: 0.5, to: 1, grow: 0.25, fadeIn: 0.2, fadeAt: 0.94, soft: 0.3, nvx: -1 });
    if (!e) return;
    e.orbit = 1; e.ang = a0; e.w = w; e.r0 = R * 0.45; e.r1 = R; e.flat = 0.38; e.rotTan = Math.PI / 2;
    // Hết vòng quay: dép bay vút lên trời từ đúng chỗ đó.
    const a1 = a0 + w * dur, ex = x0 + Math.cos(a1) * R, ey = y0 + Math.sin(a1) * R * 0.38;
    v.spawn(ex, ey, { frame: 'gh32_slipper', size: h * 0.6, dur: 0.32, delay: d + dur, ramp, inten: 1.4, inten2: 1.1, vx: Math.cos(a1) * 120, vy: -900, ay: -5200, spin: 16 * face, rot: a1, from: 1, to: 0.9, fadeIn: 0.01, fadeAt: 0.7, soft: 0.3, nvx: -2 });
    vb.spawn(ex, ey - 120, { frame: 'streak', size: 300, stretch: 0.45, dur: 0.24, delay: d + dur + 0.04, ramp, inten: 0.95, inten2: 0.5, rot: -Math.PI / 2, vy: -1500, from: 0.5, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.4, soft: 0.3, nvx: -3, streak: 1 });
  }
};

/**
 * Lão Điên, Mưa Dép Lê (chạm): mỗi mục tiêu params.waves đợt (sim đánh 2 nhịp), mỗi đợt count dép xoay tít rơi từ trời trong
 * params.fall giây. Chiếc đầu đập bốp vào đầu rồi nảy văng ra, các chiếc sau cắm xuống quanh chân để lại dấu đế dép trên
 * đất, bụi, vòng sóng. Đợt cách nhau params.gap giây.
 */
const ldnsRain: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const u = p.unit, h = u ? u.height : unitH(ctx), face = ctx.caster.facing, ramp = v.ramp(vRamp(ev), color);
  const waves = num(ev, 'waves', 2), gap = num(ev, 'gap', 0.28), per = ev.count ?? 3, fall = num(ev, 'fall', 0.16);
  const S = h * 0.8 * (ev.size ?? 1);
  for (let w = 0; w < waves; w++) {
    for (let i = 0; i < per; i++) {
      const d = (ev.delay ?? 0) + w * gap + i * 0.06 + rand(0, 0.03);
      const head = i === 0;
      const hd = u ? u.head() : { x: p.x, y: p.y - h * 0.7 };
      const tx = head ? hd.x : p.x + rand(-0.65, 0.65) * h, ty = head ? hd.y - h * 0.06 : p.feet + rand(-6, 8);
      const sx = tx + rand(-50, 50) - face * 70, sy = ty - 560;
      const vy0 = 900, ay = 2 * (ty - sy - vy0 * fall) / (fall * fall);
      const sp = (Math.random() < 0.5 ? -1 : 1) * rand(14, 22);
      v.spawn(sx, sy, { frame: 'gh32_slipper', size: S, dur: fall, delay: d, ramp, inten: 1.4, inten2: 1.4, vx: (tx - sx) / fall, vy: vy0, ay, spin: sp, rot: rand(0, TAU), from: 0.85, to: 1, grow: 0.3, fadeIn: 0.2, fadeAt: 0.98, soft: 0.3, nvx: -1.5 });
      // Vệt rơi ngắn bám theo dép (cùng vận tốc, gia tốc), nằm lùi phía trên.
      const tr = vb.spawn(sx, sy - S * 0.6, { frame: 'streak', size: S * 1.6, stretch: 0.4, dur: fall, delay: d, ramp, inten: 0.8, inten2: 0.6, vx: (tx - sx) / fall, vy: vy0, ay, from: 0.8, to: 1, grow: 0.2, fadeIn: 0.2, fadeAt: 0.7, soft: 0.35, nvx: -3, streak: 1 });
      if (tr) tr.rotVel = true;
      const L = d + fall;
      if (head) {
        // Bốp vào đầu: chớp, tia văng hình sao, dép nảy văng ngược ra.
        const side = Math.random() < 0.5 ? -1 : 1;
        vb.spawn(tx, ty, { frame: 'dot', size: h * 0.95, dur: 0.18, delay: L, ramp, inten: 1.35, inten2: 0.7, from: 0.4, to: 1.15, grow: 0.2, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
        v.spawn(tx, ty, { frame: 'gh32_slipper', size: S, dur: 0.5, delay: L, ramp, inten: 1.35, inten2: 1.0, vx: side * rand(220, 320), vy: -460, ay: 2000, spin: side * 15, rot: rand(0, TAU), from: 1, to: 0.9, fadeIn: 0.01, fadeAt: 0.55, soft: 0.3, nvx: -1.5 });
        later(stage, L, () => vb.embers(tx, ty, { count: 6, ramp, speed: [220, 520], gravity: 900, life: 0.32, size: 40, inten: 1.4 }));
      } else {
        // Cắm xuống đất: dấu đế dép nằm phẳng trên đất, bụi, vòng sóng nhỏ.
        disc(stage, 'gh32_slipper', tx, ty, { size: S * 1.05, flat: 0.5, layer: 'ground', dur: 0.95, delay: L, ramp, inten: 1.3, inten2: 0.8, ang: rand(-0.6, 0.6), spin: 0, from: 1.2, to: 1, grow: 0.12, fadeIn: 0.01, fadeAt: 0.45 });
        vb.spawn(tx, ty, { frame: 'ring', size: h * 0.8, flat: 0.4, dur: 0.3, delay: L, ramp, inten: 0.7, inten2: 0.4, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.6 });
        later(stage, L, () => stage.dust.burst(tx, ty - 4, { count: 3, frame: 'dust', color: 0xa99cb8, alpha: 0.5, speed: [60, 180], life: [0.35, 0.6], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -30, drag: 3, size: 0.5, size2: 1.4, fadeIn: 0.1, radius: 8, priority: 0 }));
      }
    }
  }
};

/** Bang Chủ, Đả Cẩu Bổng Pháp: vòng gậy xoay tít (gh32_whirl) trước người, bám theo người, quay ngược chiều mặt. dur, size. */
const bcaxWhirl: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = gh32(stage);
  if (!v) return;
  const c = ctx.caster, h = unitH(ctx), face = c.facing, ramp = v.ramp(vRamp(ev), color);
  v.spawn(c.root.x + face * h * 0.38, c.root.y - h * 0.42, { frame: 'gh32_whirl', size: h * 1.15 * (ev.size ?? 1), dur: ev.dur ?? 0.4, ramp, inten: 1.0, inten2: 1.1, from: 0.5, to: 1.05, grow: 0.2, fadeIn: 0.12, fadeAt: 0.75, soft: 0.3, spin: -17 * face, unit: c, nvx: -2 });
};

/**
 * Bang Chủ, Đả Cẩu Bổng Pháp (chạm): gậy trúc thần (gh32_staff) dài tới hết hàng trước hất chéo lên từ dưới, để lại quạt bóng
 * gậy (params.count bóng trong params.sweep giây), bóng cuối sáng nhất nằm lại một nhịp, vệt cung và chớp ở đầu gậy.
 * Gốc quay là tay người ra chiêu. params: from, to (độ, dương là chúc xuống).
 */
const bcaxSweep: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const c = ctx.caster, h = unitH(ctx), face = c.facing, ramp = v.ramp(vRamp(ev), color);
  const pv = c.hand();
  let far = h * 2.4;
  for (const t of ctx.targets) far = Math.max(far, Math.abs(t.root.x - pv.x) + h * 0.7);
  const len = Math.min(h * 4.6, far);
  const N = Math.max(3, ev.count ?? 5), T = num(ev, 'sweep', 0.12);
  const a0 = num(ev, 'from', 34) * DEG, a1 = num(ev, 'to', -38) * DEG;
  for (let k = 0; k < N; k++) {
    const f = k / (N - 1), a = a0 + (a1 - a0) * (1 - (1 - f) * (1 - f));
    const A = face > 0 ? a : Math.PI - a;
    const last = k === N - 1;
    const cx = pv.x + Math.cos(A) * len * 0.5, cy = pv.y + Math.sin(A) * len * 0.5;
    v.spawn(cx, cy, { frame: 'gh32_staff', size: len, stretch: 2.0, dur: last ? 0.42 : 0.1, delay: f * T, ramp, inten: last ? 1.35 : 0.45 + 0.35 * f, inten2: last ? 0.8 : 0.3, rot: A, from: 1, to: 1, grow: 0.1, fadeIn: 0.02, fadeAt: last ? 0.4 : 0.2, soft: 0.3, nvx: -3, streak: 0.6 });
    if (last) {
      const tx = pv.x + Math.cos(A) * len, ty = pv.y + Math.sin(A) * len;
      vb.spawn(tx, ty, { frame: 'dot', size: h * 0.7, dur: 0.2, delay: f * T, ramp, inten: 1.0, inten2: 0.6, from: 0.4, to: 1.1, grow: 0.25, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
    }
  }
  // Vệt cung lớn theo đường đầu gậy đi qua.
  const am = (a0 + a1) / 2, Am = face > 0 ? am : Math.PI - am;
  vb.spawn(pv.x + Math.cos(Am) * len * 0.62, pv.y + Math.sin(Am) * len * 0.62, { frame: 'slashArc', size: len * 0.95, dur: 0.38, delay: T * 0.5, ramp, inten: 0.8, inten2: 0.5, rot: face > 0 ? -0.2 : Math.PI + 0.2, flipY: face < 0, from: 0.7, to: 1.1, grow: 0.2, fadeIn: 0.02, fadeAt: 0.3, soft: 0.3, nvx: -2.4, streak: 0.9 });
};

/**
 * Bang Chủ (dư âm, "chó nào cũng tự giác chạy"): dấu chân chó (gh32_paw) hiện lần lượt trên đất sau lưng mục tiêu, chạy xa
 * khỏi người ra chiêu theo hướng bị đẩy lùi. count, params.step (giây giữa hai dấu).
 */
const bcaxPaws: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage);
  if (!v) return;
  const u = p.unit, h = u ? u.height : unitH(ctx), ramp = v.ramp(vRamp(ev), color);
  const c = ctx.caster;
  let dx = p.x - c.root.x, dy = (p.feet - c.root.y) * 0.5;
  const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
  const n = ev.count ?? 6, step = num(ev, 'step', 0.07), rot = Math.atan2(dy, dx) + Math.PI / 2;
  for (let k = 0; k < n; k++) {
    const along = h * 0.35 + k * h * 0.3, side = (k % 2 ? 1 : -1) * h * 0.11;
    const x = p.x + dx * along - dy * side, y = p.feet + dy * along * 0.5 + dx * side * 0.4;
    disc(stage, 'gh32_paw', x, y, { size: h * 0.36, flat: 0.55, layer: 'ground', dur: 0.9, delay: (ev.delay ?? 0) + k * step, ramp, inten: 1.3, inten2: 0.8, ang: rot, spin: 0, from: 1.3, to: 1, grow: 0.12, fadeIn: 0.02, fadeAt: 0.45 });
  }
};

/**
 * Ni Cô, Tụng Kinh Cấp Tốc (gom): mõ (gh32_mo) hiện cạnh người, gõ params.knocks nhịp dồn dập (mỗi nhịp mõ nảy sáng, vòng
 * sóng nhỏ). params: first (giây tới nhịp đầu), gap. dur, size.
 */
const ncnmMo: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const c = ctx.caster, h = unitH(ctx), face = c.facing, ramp = v.ramp(vRamp(ev), color);
  const x = c.root.x - face * h * 0.62, y = c.root.y - h * 0.34, S = h * 0.85 * (ev.size ?? 1);
  const m = mirror(0, face), dur = ev.dur ?? 0.5;
  v.spawn(x, y, { frame: 'gh32_mo', size: S, dur, ramp, inten: 1.45, inten2: 1.2, from: 0.5, to: 1, grow: 0.15, fadeIn: 0.12, fadeAt: 0.78, soft: 0.3, unit: c, nvx: 0.4, ...m });
  const n = num(ev, 'knocks', 4), first = num(ev, 'first', 0.04), gap = num(ev, 'gap', 0.073);
  for (let k = 0; k < n; k++) {
    const d = first + k * gap;
    v.spawn(x, y, { frame: 'gh32_mo', size: S, dur: 0.1, delay: d, ramp, inten: 1.4, inten2: 0.9, from: 1.14, to: 1, grow: 0.6, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, unit: c, ...m });
    vb.spawn(x, y - S * 0.05, { frame: 'ring', size: S * 1.05, dur: 0.2, delay: d, ramp, inten: 0.55, inten2: 0.3, from: 0.3, to: 1.1, grow: 0.4, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35 });
  }
};

/**
 * Ni Cô (chạm ở từng đồng minh được hồi): vòng kinh văn (gh32_sutra) quay dưới chân, tràng hạt (gh32_mala) quay quanh thân
 * làm khiên, sen nở (gh_lotus) và đốm sáng bay lên, cột sáng mảnh. dur.
 */
const ncnmBless: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const u = p.unit;
  // Người ra chiêu đã có cao trào riêng (fx _climax), không chồng thêm bộ khiên.
  if (!u || u === ctx.caster) return;
  const h = u.height, face = ctx.caster.facing, ramp = v.ramp(vRamp(ev), color), dur = ev.dur ?? 1.4, d = ev.delay ?? 0;
  const q = u.center();
  disc(stage, 'gh32_sutra', u.root.x, u.root.y, { size: h * 2.3, flat: 0.4, layer: 'ground', dur, delay: d, ramp, inten: 1.3, inten2: 0.85, from: 0.3, to: 1, grow: 0.25, fadeIn: 0.08, fadeAt: 0.62, spin: 4 * face, unit: u, nvx: 0.4 });
  disc(stage, 'gh32_mala', q.x, q.y + h * 0.1, { size: h * 1.45, flat: 0.34, layer: 'glow', dur: dur + 0.2, delay: d + 0.05, ramp, inten: 1.15, inten2: 0.8, from: 0.4, to: 1, grow: 0.3, fadeIn: 0.1, fadeAt: 0.66, spin: -3.2 * face, unit: u, nvx: 0.3 });
  // Sen nở lớn dưới chân (lớp đất, dưới con rối: người được hồi đứng trên đài sen), bung từ nụ.
  vb.spawn(u.root.x, u.root.y - h * 0.18, { frame: 'gh_lotus', size: h * 1.6, layer: 'ground', dur: dur * 0.9, delay: d, ramp, inten: 1.15, inten2: 0.75, from: 0.15, to: 1.05, grow: 0.45, fadeIn: 0.06, fadeAt: 0.6, soft: 0.3, unit: u, nvy: -0.6 });
  vb.spawn(u.root.x, u.root.y + 6 - h * 1.1, { frame: 'streak', size: h * 2.4, stretch: 2, dur: 0.55, delay: d, ramp, inten: 1.0, inten2: 0.5, rot: -Math.PI / 2, from: 0.6, to: 1, grow: 0.25, fadeIn: 0.04, fadeAt: 0.4, soft: 0.35, nvx: 1.6, streak: 1 });
  later(stage, d + 0.05, () => vb.embers(q.x, q.y, { count: 8, ramp, angle: -Math.PI / 2, spread: 1.4, speed: [100, 280], gravity: -120, life: 0.7, size: 34, inten: 1.5 }));
};

/**
 * Ni Cô (cao trào, mốc dựng kiếm): vòng kinh khổng lồ trải đất quanh người bung ra, vòng kinh đứng sau lưng như hào quang
 * quay, sen lớn nở dưới chân, cột sáng từ mũi kiếm lên trời, vòng sóng và đốm sáng. size (nhân cỡ).
 */
const ncnmClimax: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const c = ctx.caster, h = unitH(ctx), face = c.facing, ramp = v.ramp(vRamp(ev), color), k = ev.size ?? 1;
  const x = c.root.x, y = c.root.y, q = c.center();
  disc(stage, 'gh32_sutra', x, y, { size: h * 4.4 * k, flat: 0.38, layer: 'ground', dur: 1.2, ramp, inten: 1.15, inten2: 0.65, from: 0.25, to: 1.05, grow: 0.3, fadeIn: 0.02, fadeAt: 0.55, spin: 2.4 * face, nvx: 0.5 });
  disc(stage, 'gh32_sutra', q.x, q.y - h * 0.15, { size: h * 2.2 * k, flat: 1, layer: 'ground', dur: 1.1, ramp, inten: 0.85, inten2: 0.55, from: 0.4, to: 1.05, grow: 0.3, fadeIn: 0.05, fadeAt: 0.55, spin: -2.2 * face, unit: c, nvx: 0.4 });
  vb.spawn(x, y - h * 0.2, { frame: 'gh_lotus', size: h * 2.2 * k, layer: 'ground', dur: 1.2, ramp, inten: 1.0, inten2: 0.7, from: 0.15, to: 1.05, grow: 0.4, fadeIn: 0.04, fadeAt: 0.6, soft: 0.3, unit: c, nvy: -0.6 });
  const tip = c.weaponTip();
  vb.spawn(tip.x, tip.y - h * 1.6, { frame: 'streak', size: h * 3.4, stretch: 2.6, rot: -Math.PI / 2, dur: 0.6, ramp, inten: 1.25, inten2: 0.6, from: 0.5, to: 1, grow: 0.2, fadeIn: 0.02, fadeAt: 0.4, soft: 0.35, nvx: 2, streak: 1 });
  vb.spawn(tip.x, tip.y, { frame: 'dot', size: h * 1.2, dur: 0.22, ramp, inten: 1.2, inten2: 0.6, from: 0.4, to: 1.1, grow: 0.2, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
  vb.spawn(x, y, { frame: 'ring', size: h * 4.8 * k, flat: 0.38, dur: 0.55, ramp, inten: 0.9, inten2: 0.4, from: 0.2, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.8 });
  vb.embers(q.x, q.y, { count: 12, ramp, angle: -Math.PI / 2, spread: 2.2, speed: [160, 420], gravity: -160, life: 0.8, size: 36, inten: 1.5 });
};

/**
 * Kiếm Thánh, Vạn Kiếm Quy Hưu (gom): count kiếm ý (gh32_jian) trồi lên quanh người, mũi chĩa trời, vút lên khỏi mép trên
 * (thành kiếm trận trên trời ở fx _sky). params.radius.
 */
const ktvRise: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const c = ctx.caster, h = unitH(ctx), ramp = v.ramp(vRamp(ev), color);
  const n = ev.count ?? 10, R = num(ev, 'radius', h * 0.75);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, d = i * 0.022;
    const x = c.root.x + Math.cos(a) * R, y = c.root.y + Math.sin(a) * R * 0.3 - h * 0.25;
    v.spawn(x, y, { frame: 'gh32_jian', size: h * 1.3, rot: -Math.PI / 2, dur: 0.42, delay: d, ramp, inten: 1.1, inten2: 1.0, vy: -150, ay: -4800, from: 0.6, to: 1, grow: 0.25, fadeIn: 0.25, fadeAt: 0.75, soft: 0.3, nvx: -2.5, streak: 0.6 });
    vb.spawn(x, y - h * 0.9, { frame: 'streak', size: h * 2, stretch: 0.4, dur: 0.22, delay: d + 0.22, ramp, inten: 0.9, inten2: 0.5, rot: -Math.PI / 2, vy: -1600, from: 0.5, to: 1, grow: 0.2, fadeIn: 0.05, fadeAt: 0.4, soft: 0.3, nvx: -3, streak: 1 });
  }
};

/**
 * Kiếm Thánh (kiếm trận trên trời): vòng kiếm trận (gh32_swordwheel) nằm nghiêng trên cao phía trên cụm mục tiêu, bung ra,
 * quay ngày càng sáng tới lúc trút kiếm, bóng mực dưới đất báo vùng đánh. dur, size, params.lift (phần chiều cao).
 */
const ktvSky: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const h = unitH(ctx), face = ctx.caster.facing, ramp = v.ramp(vRamp(ev), color), dur = ev.dur ?? 1.4;
  const S = h * 3.4 * (ev.size ?? 1), y = p.y - h * num(ev, 'lift', 1.75);
  disc(stage, 'gh32_swordwheel', p.x, y, { size: S, flat: 0.3, dur, ramp, inten: 0.95, inten2: 1.15, from: 0.3, to: 1.05, grow: 0.3, fadeIn: 0.15, fadeAt: 0.66, spin: 3.2 * face, layer: 'glow', nvx: 0.4 });
  vb.spawn(p.x, y, { frame: 'ring', size: S * 1.05, flat: 0.3, dur: dur * 0.8, ramp, inten: 0.8, inten2: 0.6, from: 0.3, to: 1.1, grow: 0.35, fadeIn: 0.1, fadeAt: 0.6, soft: 0.35, nvx: 0.6 });
  vb.spawn(p.x, p.feet, { frame: 'puff', ramp: 'ink', size: S * 0.9, flat: 0.3, dur, alpha: 0.26, from: 0.5, to: 1, fadeIn: 0.2, fadeAt: 0.6, layer: 'ink' });
};

/**
 * Kiếm Thánh (chạm ở từng mục tiêu): params.waves đợt (sim đánh 3 nhịp), mỗi đợt count kiếm ý rơi chéo từ kiếm trận xuống
 * trong params.fall giây; chiếc đầu xuyên giữa thân, các chiếc sau cắm đất quanh chân, cắm lại params.hold giây rồi tan.
 * Lúc cắm: chớp, vòng sóng (chiếc đầu mỗi đợt), bụi. Đợt cách nhau params.gap giây.
 */
const ktvVolley: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const u = p.unit, h = u ? u.height : unitH(ctx), face = ctx.caster.facing, ramp = v.ramp(vRamp(ev), color);
  const waves = num(ev, 'waves', 3), gap = num(ev, 'gap', 0.17), per = ev.count ?? 4, fall = num(ev, 'fall', 0.11), hold = num(ev, 'hold', 0.35);
  const len = h * 1.15 * (ev.size ?? 1);
  for (let w = 0; w < waves; w++) {
    for (let i = 0; i < per; i++) {
      const d = (ev.delay ?? 0) + w * gap + i * 0.03 + rand(0, 0.02);
      const body = i === 0;
      const gx = body ? p.x : (u ? u.root.x : p.x) + rand(-0.5, 0.5) * h, gy = body ? p.y : p.feet + rand(-6, 10);
      const sx = gx - face * rand(110, 200), sy = gy - 560;
      const A = Math.atan2(gy - sy, gx - sx), ca = Math.cos(A), sa = Math.sin(A);
      // Mũi kiếm ở đầu phải của mảnh: dời tâm lùi nửa thân để mũi chạm đúng điểm.
      const bx = gx - ca * len * 0.42, by = gy - sa * len * 0.42;
      const ox = sx - ca * len * 0.42, oy = sy - sa * len * 0.42;
      v.spawn(ox, oy, { frame: 'gh32_jian', size: len, rot: A, dur: fall, delay: d, ramp, inten: 1.25, inten2: 1.25, vx: (bx - ox) / fall, vy: (by - oy) / fall, from: 1, to: 1, fadeIn: 0.25, fadeAt: 0.98, soft: 0.3, nvx: -4, streak: 0.8 });
      vb.spawn((sx + gx) / 2, (sy + gy) / 2, { frame: 'streak', size: 560, stretch: 0.32, dur: fall + 0.06, delay: d, ramp, inten: 0.85, inten2: 0.5, rot: A, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.3, fadeAt: 0.5, soft: 0.3, nvx: -3, streak: 1 });
      const L = d + fall;
      v.spawn(bx, by, { frame: 'gh32_jian', size: len, rot: A, dur: body ? 0.16 : hold, delay: L, ramp, inten: 1.05, inten2: 0.6, from: 1, to: 1, fadeIn: 0.01, fadeAt: 0.45, soft: 0.3, nvx: -1.5 });
      vb.spawn(gx, gy - 4, { frame: 'dot', size: body ? h * 0.8 : 70, dur: 0.18, delay: L, ramp, inten: 1.2, inten2: 0.6, from: 0.4, to: 1.1, grow: 0.25, fadeIn: 0.01, fadeAt: 0.3, soft: 0.4 });
      if (i === 1) vb.spawn(u ? u.root.x : p.x, p.feet, { frame: 'ring', size: h * 1.5, flat: 0.4, dur: 0.4, delay: L, ramp, inten: 1.0, inten2: 0.5, from: 0.3, to: 1.1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.6 });
      if (!body && i === per - 1) later(stage, L, () => stage.dust.burst(gx, gy - 4, { count: 3, frame: 'dust', color: 0xa99a84, alpha: 0.5, speed: [60, 180], life: [0.35, 0.6], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -30, drag: 3, size: 0.5, size2: 1.4, fadeIn: 0.1, radius: 8, priority: 0 }));
    }
  }
};

/**
 * Kiếm Thánh (cao trào): một thanh kiếm ý khổng lồ cắm thẳng từ trời xuống giữa cụm mục tiêu trong params.fall giây, cắm lại
 * rồi tan; vòng kiếm trận trải dưới đất quanh chỗ cắm, chớp lớn, vòng sóng, tia văng. size (nhân cỡ).
 */
const ktvGiant: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const h = unitH(ctx), face = ctx.caster.facing, ramp = v.ramp(vRamp(ev), color);
  const len = h * 3.6 * (ev.size ?? 1), fall = num(ev, 'fall', 0.12), d = ev.delay ?? 0;
  const gx = p.x, gy = p.feet, cy = gy - len * 0.42;
  v.spawn(gx, cy - 760, { frame: 'gh32_jian', size: len, stretch: 1.3, rot: Math.PI / 2, dur: fall, delay: d, ramp, inten: 1.3, inten2: 1.3, vy: 760 / fall, from: 1, to: 1, fadeIn: 0.3, fadeAt: 0.98, soft: 0.3, nvx: -4, streak: 0.8 });
  vb.spawn(gx, cy - 380, { frame: 'streak', size: 900, stretch: 0.6, rot: Math.PI / 2, dur: fall + 0.08, delay: d, ramp, inten: 0.9, inten2: 0.5, from: 0.6, to: 1, grow: 0.3, fadeIn: 0.3, fadeAt: 0.5, soft: 0.3, nvx: -3, streak: 1 });
  const L = d + fall;
  v.spawn(gx, cy, { frame: 'gh32_jian', size: len, stretch: 1.3, rot: Math.PI / 2, dur: 0.8, delay: L, ramp, inten: 1.1, inten2: 0.7, from: 1, to: 1, fadeIn: 0.01, fadeAt: 0.45, soft: 0.3, nvx: -2 });
  disc(stage, 'gh32_swordwheel', gx, gy, { size: h * 4.2, flat: 0.36, layer: 'ground', dur: 1.05, delay: L, ramp, inten: 0.8, inten2: 0.5, from: 0.35, to: 1.1, grow: 0.25, fadeIn: 0.02, fadeAt: 0.5, spin: 2 * face, nvx: 0.5 });
  vb.spawn(gx, gy, { frame: 'ring', size: h * 4.6, flat: 0.38, dur: 0.6, delay: L, ramp, inten: 0.7, inten2: 0.4, from: 0.2, to: 1.15, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, soft: 0.35, layer: 'ground', nvx: 0.8 });
  vb.spawn(gx, gy - h * 0.4, { frame: 'dot', size: h * 1.7, dur: 0.22, delay: L, ramp, inten: 1.0, inten2: 0.5, from: 0.4, to: 1.15, grow: 0.25, fadeIn: 0.01, fadeAt: 0.25, soft: 0.4 });
  vb.spawn(gx, gy, { frame: 'puff', ramp: 'ink', size: h * 3.6, flat: 0.34, dur: 1.2, delay: L, alpha: 0.32, from: 0.5, to: 1.1, fadeIn: 0.05, fadeAt: 0.45, layer: 'ink' });
  later(stage, L, () => {
    vb.embers(gx, gy - h * 0.3, { count: 12, ramp, speed: [300, 800], gravity: 1100, life: 0.4, size: 52, inten: 1.4 });
    stage.dust.burst(gx, gy - 6, { count: 8, frame: 'dust', color: 0xa99a84, alpha: 0.55, speed: [120, 340], life: [0.45, 0.8], angle: 0, spread: Math.PI * 2, flat: 0.3, gravity: -30, drag: 3, size: 0.7, size2: 1.9, fadeIn: 0.1, radius: 20, priority: 0 });
  });
};

/**
 * Giáo Chủ, Ma Công Trực Tiếp: khung ngắm máy quay (gh32_frame) zoom vào mục tiêu (từ to xuống vừa thân), bám người, chấm
 * ghi hình nhấp nháy ở góc. params.snap (giây tới lúc "chụp": khung lóe sáng), size, dur.
 */
const gcmFrame: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const u = p.unit, h = u ? u.height : unitH(ctx), ramp = v.ramp(vRamp(ev), color), dur = ev.dur ?? 1.0;
  const q = u ? u.center() : { x: p.x, y: p.y };
  const S = h * 1.75 * (ev.size ?? 1), from = num(ev, 'zoom', 2.6);
  v.spawn(q.x, q.y, { frame: 'gh32_frame', size: S, dur, ramp, inten: 1.1, inten2: 0.9, from, to: 1, grow: 0.4, fadeIn: 0.06, fadeAt: 0.8, soft: 0.3, unit: u, nvx: 0.5 });
  const snap = num(ev, 'snap', -1);
  if (snap >= 0) v.spawn(q.x, q.y, { frame: 'gh32_frame', size: S, dur: 0.16, delay: snap, ramp, inten: 1.25, inten2: 0.9, from: 1.08, to: 1, grow: 0.5, fadeIn: 0.01, fadeAt: 0.3, soft: 0.3, unit: u });
  // Chấm "đang quay" ở góc trên trái của khung (khung 256 x 180).
  for (let k = 0; k < Math.floor(dur / 0.3); k++) {
    vb.spawn(q.x - S * 0.36, q.y - S * 0.24, { frame: 'dot', size: S * 0.11, dur: 0.16, delay: 0.1 + k * 0.3, ramp: 'blood', inten: 1.3, inten2: 1, from: 1, to: 1, fadeIn: 0.05, fadeAt: 0.6, soft: 0.35, unit: u });
  }
};

/**
 * Giáo Chủ: hai đèn sân khấu (gh32_spot) treo trên cao hai bên mục tiêu, chùm sáng quét qua quét lại rồi chụm vào mục tiêu ở
 * cuối đời. dur, size, params: spread (phần chiều cao, khoảng cách đèn), aim (0 là chụm, 1 là bắt đầu ngoài cụm), swing.
 */
const gcmSpots: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const h = unitH(ctx), ramp = v.ramp(vRamp(ev), color), dur = ev.dur ?? 0.7, d = ev.delay ?? 0;
  const spread = num(ev, 'spread', 1.4), swing = num(ev, 'swing', 1.7), lift = num(ev, 'lift', 2.5);
  for (const s of [-1, 1]) {
    const lx = p.x + s * h * spread, ly = p.feet - h * lift;
    const aim = (tx: number) => Math.atan2(-(tx - lx), p.feet - ly);
    const r0 = aim(p.x + s * h * swing), r1 = aim(p.x - s * h * 0.15);
    const Lc = Math.hypot(p.x - lx, p.feet - ly) * 1.12;
    v.spawn(lx, ly, { frame: 'gh32_spot', size: Lc, anchorY: 0.03, dur, delay: d, ramp, inten: 0.8, inten2: 1.0, rot: r0, spin: (r1 - r0) / dur, from: 0.9, to: 1, grow: 0.2, fadeIn: 0.12, fadeAt: 0.82, soft: 0.35, nvy: 0.8 });
    vb.spawn(lx, ly, { frame: 'dot', size: h * 0.5, dur, delay: d, ramp, inten: 1.3, inten2: 1.1, from: 0.6, to: 1, grow: 0.2, fadeIn: 0.1, fadeAt: 0.8, soft: 0.4 });
  }
};

/**
 * Giáo Chủ (chạm): mưa tương tác bay lên từ điểm đặt: tim (gh_heart) xen ngón cái (gh32_like), lượn và trôi lên. count, dur,
 * params.like (tỉ lệ ngón cái).
 */
const gcmHearts: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!vb) return;
  const h = p.unit ? p.unit.height : unitH(ctx), ramp = vb.ramp(vRamp(ev), color), n = ev.count ?? 6, dur = ev.dur ?? 0.9;
  const like = num(ev, 'like', 0.34);
  for (let i = 0; i < n; i++) {
    const d = (ev.delay ?? 0) + i * 0.05 + rand(0, 0.03);
    const x0 = p.x + rand(-0.55, 0.55) * h, y0 = p.y + rand(-0.25, 0.3) * h;
    const o = { dur: dur * rand(0.85, 1.15), delay: d, ramp, inten: 1.3, inten2: 1.0, vx: rand(-40, 40), vy: -rand(140, 220), from: 0.4, to: 1, grow: 0.2, fadeIn: 0.1, fadeAt: 0.6, soft: 0.3, nvx: 0.3, rot: rand(-0.25, 0.25) };
    if (v && Math.random() < like) v.spawn(x0, y0, { frame: 'gh32_like', size: h * 0.38, ...o });
    else vb.spawn(x0, y0, { frame: 'gh_heart', size: h * 0.36 * rand(0.8, 1.15), ...o });
  }
};

/**
 * Lang Băm, Thuốc Đặc Trị: hồ lô thần (gh32_gourd) hiện trên đầu, lắc mạnh params.shake giây (cho thuốc ngấm), bay tới trên
 * đầu mục tiêu chính trong params.fly giây, chúc miệng xuống rưới thuốc params.pour giây (khói thuốc chảy xuống người).
 */
const lbgGourd: CustomFx = (stage, ev, _p, ctx, color) => {
  const v = gh32(stage), vb = stage.v2;
  if (!v || !vb) return;
  const c = ctx.caster, h = unitH(ctx), face = c.facing, ramp = v.ramp(vRamp(ev), color);
  const T1 = num(ev, 'shake', 0.32), T2 = num(ev, 'fly', 0.14), T3 = num(ev, 'pour', 0.5), S = h * 1.25 * (ev.size ?? 1);
  const tgt = ctx.targets[0] ?? null;
  const total = T1 + T2 + T3;
  const e = v.spawn(c.root.x, c.root.y - h * 1.45, { frame: 'gh32_gourd', size: S, dur: total, ramp, inten: 1.4, inten2: 1.2, from: 0.5, to: 1, grow: 0.08, fadeIn: 0.06, fadeAt: 0.86, soft: 0.3, nvy: -0.6, flipY: face < 0 });
  if (!e) return;
  // Miệng hồ lô trong ảnh ở phía trên phải (ảnh nghiêng 45 độ): rot -45 độ là đứng thẳng, 120 độ là chúc miệng xuống trước.
  const upright = -Math.PI / 4, pourRot = 2.1;
  const mouth = (x: number, y: number, r: number) => {
    const mx = 0.26 * S, my = -0.3 * S;
    return { x: x + (mx * Math.cos(r) - my * Math.sin(r)) * (face > 0 ? 1 : -1), y: y + mx * Math.sin(r) + my * Math.cos(r) };
  };
  let t = 0, acc = 0;
  stage.addUpdater(dt => {
    if (!e.live) return false;
    t += dt;
    const hx = c.root.x + face * h * 0.1, hy = c.root.y - h * 1.45;
    const tx = tgt ? tgt.root.x - face * h * 0.15 : hx + face * 260, ty = tgt ? tgt.root.y - tgt.height * 1.55 : hy;
    let x: number, y: number, r: number;
    if (t < T1) {
      x = hx; y = hy; r = upright + Math.sin(t * 46) * 0.32;
    } else if (t < T1 + T2) {
      const f = sineInOutLocal((t - T1) / T2);
      x = hx + (tx - hx) * f; y = hy + (ty - hy) * f - Math.sin(f * Math.PI) * h * 0.5; r = upright + (pourRot - upright) * f;
    } else {
      x = tx; y = ty; r = pourRot + Math.sin(t * 20) * 0.08;
      acc += dt;
      // Khói thuốc chảy từ miệng xuống người mục tiêu.
      while (acc >= 0.03) {
        acc -= 0.03;
        const m = mouth(x, y, r);
        vb.spawn(m.x + rand(-6, 6), m.y, { frame: 'puff', size: h * rand(0.32, 0.46), dur: 0.42, ramp, inten: 0.95, inten2: 0.5, vx: rand(-20, 20), vy: rand(320, 420), from: 0.4, to: 1.1, grow: 0.5, fadeIn: 0.1, fadeAt: 0.4, soft: 0.4, nvy: -1.2, ns: 1.4 });
      }
    }
    e.x = x; e.y = y;
    const mm = mirror(r, face);
    e.rot = mm.rot;
    return true;
  });
};

/**
 * Đĩa gh32 nằm phẳng quay quanh trục đứng, bám người ở điểm đặt (vòng kinh, tràng hạt, vòng kiếm trận dưới chân).
 * ev: v2frame, ramp, size, flat, spin[0] (rad/giây, theo hướng mặt), from, to, dur, delay, power, alpha, fadeIn, fadeAt, layer,
 * velocity (cuộn nhiễu). params: feet (đặt ở chân), ink (vệt mực dưới).
 */
const g32Disc: CustomFx = (stage, ev, p, ctx, color) => {
  const v = gh32(stage);
  if (!v) return;
  const face = ctx.caster.facing, size = ev.size ?? 200, flat = ev.flat ?? 0.4;
  const y = ev.params?.feet === true ? p.feet : p.y;
  disc(stage, ev.v2frame ?? 'gh32_sutra', p.x, y, {
    size, flat, spin: (ev.spin?.[0] ?? 1) * face, from: ev.from, to: ev.to, dur: ev.dur, delay: ev.delay, ramp: v.ramp(vRamp(ev), color),
    inten: ev.power, alpha: ev.alpha, fadeIn: ev.fadeIn, fadeAt: ev.fadeAt, layer: ev.layer === 'ground' ? 'ground' : 'glow', unit: p.unit, nvx: ev.velocity ?? 0.3
  });
  if (ev.params?.ink === true) stage.v2?.spawn(p.x, p.feet, { frame: 'puff', ramp: 'ink', size: size * 1.05, flat, dur: ev.dur, delay: ev.delay, alpha: 0.28, from: 0.7, to: 1, fadeIn: 0.15, fadeAt: 0.6, layer: 'ink' });
};

export const GIANGHO_FX: Record<string, CustomFx> = {
  x_dai_hiep_doi_no_tap: DAI_HIEP_DOI_NO_FX.x_dai_hiep_doi_no_tap,
  x_dai_hiep_doi_no_knock: DAI_HIEP_DOI_NO_FX.x_dai_hiep_doi_no_knock,
  x_dai_hiep_doi_no_interest: DAI_HIEP_DOI_NO_FX.x_dai_hiep_doi_no_interest,
  // Siêu Việt v2.
  x_kiem_khach_huong_noi_typing: kkhnTyping,
  x_kiem_khach_huong_noi_seen: kkhnSeen,
  x_kiem_khach_huong_noi_mute: kkhnMute,
  x_lao_dien_nui_sau_whirl: ldnsWhirl,
  x_lao_dien_nui_sau_rain: ldnsRain,
  x_bang_chu_an_xin_whirl: bcaxWhirl,
  x_bang_chu_an_xin_sweep: bcaxSweep,
  x_bang_chu_an_xin_paws: bcaxPaws,
  x_ni_co_nga_mi_mo: ncnmMo,
  x_ni_co_nga_mi_bless: ncnmBless,
  x_ni_co_nga_mi_climax: ncnmClimax,
  x_kiem_thanh_ve_huu_rise: ktvRise,
  x_kiem_thanh_ve_huu_sky: ktvSky,
  x_kiem_thanh_ve_huu_volley: ktvVolley,
  x_kiem_thanh_ve_huu_giant: ktvGiant,
  x_kiem_thanh_ve_huu_disc: g32Disc,
  x_ni_co_nga_mi_disc: g32Disc,
  x_bang_chu_an_xin_disc: g32Disc,
  x_giao_chu_livestream_frame: gcmFrame,
  x_giao_chu_livestream_spots: gcmSpots,
  x_giao_chu_livestream_hearts: gcmHearts,
  x_lang_bam_giang_ho_gourd: lbgGourd,
  x_lang_bam_giang_ho_stick: v2Stick,
  x_kiem_thanh_ve_huu_glint: ktvGlint,
  // Nhóm kit: nội tại ngồi uống trà theo sự kiện sim.
  x_kiem_thanh_ve_huu_tea: ktvTea,
  x_kiem_thanh_ve_huu_teadone: ktvTeaDone,
  x_kiem_thanh_ve_huu_line: ktvLine,
  x_kiem_thanh_ve_huu_swarm: ktvSwarm,
  x_kiem_thanh_ve_huu_rain: ktvRain,
  x_kiem_thanh_ve_huu_text: gText,
  x_kiem_thanh_ve_huu_stream: v2Stream,
  x_giao_chu_livestream_mark: gcmMark,
  x_giao_chu_livestream_pop: gcmPop,
  x_giao_chu_livestream_rec: gcmRec,
  x_giao_chu_livestream_react: gcmReact,
  x_giao_chu_livestream_comment: gcmComment,
  x_giao_chu_livestream_beam: gcmBeam,
  x_giao_chu_livestream_stream: v2Stream,
  x_giao_chu_livestream_tether: v2Tether,
  x_giao_chu_livestream_text: gText,
  x_lang_bam_giang_ho_lob: lbgLob,
  x_lang_bam_giang_ho_vial: lbgVial,
  x_lang_bam_giang_ho_pill: lbgPill,
  x_lang_bam_giang_ho_tape: nhlnTape,
  x_lang_bam_giang_ho_stream: v2Stream,
  x_lang_bam_giang_ho_text: gText,
  // VFX v2 (timelineV2): luồng, tia nối, mảnh bám người. Một hàm dùng chung, mỗi tướng một tên để dữ liệu đọc rõ.
  x_nguy_quan_tu_stream: v2Stream,
  x_nguy_quan_tu_stick: v2Stick,
  x_kiem_khach_huong_noi_stream: v2Stream,
  x_kiem_khach_huong_noi_tether: v2Tether,
  x_lao_dien_nui_sau_stream: v2Stream,
  x_lao_dien_nui_sau_stick: v2Stick,
  x_bang_chu_an_xin_stream: v2Stream,
  x_bang_chu_an_xin_stick: v2Stick,
  x_ni_co_nga_mi_stream: v2Stream,
  x_ni_co_nga_mi_stick: v2Stick,
  x_cong_tu_si_tinh_stream: v2Stream,
  x_cong_tu_si_tinh_stick: v2Stick,
  x_tieu_luu_manh_stream: v2Stream,
  x_tieu_luu_manh_tether: v2Tether,
  x_hoa_thuong_thieu_lam_stream: v2Stream,
  x_hoa_thuong_thieu_lam_stick: v2Stick,
  x_dao_si_vo_dang_stream: v2Stream,
  x_dao_si_vo_dang_stick: v2Stick,
  x_nu_hiep_lai_nhai_stream: v2Stream,
  x_nu_hiep_lai_nhai_tether: v2Tether,
  x_nu_hiep_lai_nhai_stick: v2Stick,
  x_nguy_quan_tu_mask: nqtMask,
  x_nguy_quan_tu_siphon: siphonTo,
  x_nguy_quan_tu_text: gText,
  x_kiem_khach_huong_noi_dots: kkhnDots,
  x_kiem_khach_huong_noi_text: gText,
  x_lao_dien_nui_sau_slippers: ldnsSlippers,
  x_lao_dien_nui_sau_swirl: ldnsSwirl,
  x_lao_dien_nui_sau_drain: ldnsDrain,
  x_lao_dien_nui_sau_curse: ldnsCurse,
  x_lao_dien_nui_sau_text: gText,
  x_bang_chu_an_xin_bowl: bcaxBowl,
  x_bang_chu_an_xin_siphon: siphonTo,
  x_bang_chu_an_xin_text: gText,
  x_ni_co_nga_mi_shot: shotToAlly,
  x_ni_co_nga_mi_text: gText,
  x_cong_tu_si_tinh_heart: ctstHeart,
  x_cong_tu_si_tinh_hearts: ctstHearts,
  x_cong_tu_si_tinh_broken: ctstBroken,
  x_cong_tu_si_tinh_shot: shotToAlly,
  x_cong_tu_si_tinh_text: gText,
  x_tieu_luu_manh_coins: tlmCoins,
  x_tieu_luu_manh_sack: tlmSack,
  x_tieu_luu_manh_text: gText,
  x_hoa_thuong_thieu_lam_bell: httlBell,
  x_hoa_thuong_thieu_lam_text: gText,
  x_dao_si_vo_dang_taiji: dsvdTaiji,
  x_dao_si_vo_dang_text: gText,
  x_nu_hiep_lai_nhai_bubbles: nhlnBubbles,
  x_nu_hiep_lai_nhai_tape: nhlnTape,
  x_nu_hiep_lai_nhai_text: gText,
  x_tieu_su_mat_hang_crate: tsmhCrate,
  x_tieu_su_mat_hang_text: gText,
  x_tieu_nhi_rot_ruou_jar: tnrrJar,
  x_tieu_nhi_rot_ruou_stream: tnrrStream,
  x_tieu_nhi_rot_ruou_text: gText,
  x_thich_khach_phong_bat_camera: tkpbCamera,
  x_thich_khach_phong_bat_text: gText
};
