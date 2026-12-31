// Ảnh VFX tô màu sẵn cho khung tướng động (HeroFrame.tsx).
// Texture VFX là ảnh trắng nền đen (public/ui/frames/fx_<tên>.webp). Dùng thẳng làm mask-image luminance trên
// phần tử đang chạy thì Chrome vẽ lại mặt nạ mỗi khung: lưới 90 thẻ tụt từ 144 xuống 37 khung mỗi giây (đo). Nên tô
// màu một lần bằng canvas: độ sáng thành alpha, nhân dải màu của từng kiểu (sương theo bậc, khí mực theo bậc, lửa kim nhũ, lửa
// bảy sắc), xuất data URL, gắn biến --hf-i-<kiểu> trên gốc. Lớp VFX chỉ còn background-image trượt bằng transform.
// Texture chưa có: vẽ texture tạm bằng mã (lưỡi lửa, đám sương) cùng hình học hợp đồng (lặp ngang, chân lửa ở 78% chiều cao).
// Chỗ đổi khi giao file: FX_TEXTURES.
import { assetUrl } from '../../assets/url';
import { RARITY_COLOR, RARITY_RAINBOW, RARITY_TIERS } from '../rarity';
import type { RarityTier } from '../rarity';

export type TextureName = 'mist' | 'flame' | 'corona' | 'spark';

/**
 * Chỗ đổi texture: tên các file public/ui/frames/fx_<tên>.webp đã có. Có tên ở đây thì nạp file thật (CORS, như mặt nạ) thay
 * texture tạm vẽ bằng mã. Không dò file lúc chạy để console không có lỗi 404 khi file chưa về.
 */
export const FX_TEXTURES: readonly TextureName[] = ['mist', 'flame', 'corona', 'spark'];

type Rgb = [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] * t + b[0] * (1 - t), a[1] * t + b[1] * (1 - t), a[2] * t + b[2] * (1 - t)];
const css = (c: Rgb, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`;
const PAPER: Rgb = hex('#f1ead8');
const INK: Rgb = hex('#0e1413');
const MISTY: Rgb = hex('#e9f3ec');

/** Texture tạm: lưỡi lửa lặp ngang, chân ở 78% chiều cao, ngọn nhọn cong. Trả kênh độ sáng 0..1. */
function fakeFlame(w: number, h: number): Float32Array {
  const a = new Float32Array(w * h);
  const base = h * 0.78;
  const n = 12;
  for (let k = 0; k < n; k++) {
    const cx = ((k + 0.5) / n) * w + Math.sin(k * 7.1) * w * 0.012;
    const tall = h * (0.42 + 0.3 * (0.5 + 0.5 * Math.sin(k * 2.3)));
    const wid = w * (0.03 + 0.012 * (0.5 + 0.5 * Math.cos(k * 3.7)));
    for (let y = 0; y < h; y++) {
      const t = Math.min(1, Math.max(0, (base - y) / tall));
      if (y > base + h * 0.12) continue;
      const half = wid * Math.pow(1 - t, 0.8) + 0.6;
      const off = Math.sin(t * 5 + k) * wid * 0.9 * t;
      const fall = y > base ? Math.max(0, 1 - (y - base) / (h * 0.12)) : 1;
      for (const dx of [-w, 0, w]) {
        const x0 = Math.max(0, Math.floor(cx + dx + off - half * 2.5));
        const x1 = Math.min(w - 1, Math.ceil(cx + dx + off + half * 2.5));
        for (let x = x0; x <= x1; x++) {
          const d = (x - cx - dx - off) / half;
          const v = Math.exp(-d * d) * Math.pow(1 - t, 0.55) * fall;
          const i = y * w + x;
          if (v > a[i]!) a[i] = v;
        }
      }
    }
  }
  return a;
}

/** Texture tạm: dải sương ở giữa chiều cao, đám mây dẹt lặp ngang. */
function fakeMist(w: number, h: number): Float32Array {
  const a = new Float32Array(w * h);
  const n = 18;
  for (let k = 0; k < n; k++) {
    const cx = ((k + 0.5) / n) * w;
    const cy = h * (0.5 + 0.12 * Math.sin(k * 2.9));
    const rx = w * (0.05 + 0.025 * (0.5 + 0.5 * Math.sin(k * 1.7)));
    const ry = h * (0.16 + 0.06 * (0.5 + 0.5 * Math.cos(k * 2.2)));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let dxm = Math.abs(x - cx);
        dxm = Math.min(dxm, w - dxm);
        const e = (dxm / rx) ** 2 + ((y - cy) / ry) ** 2;
        if (e < 6) a[y * w + x]! += 0.55 * Math.exp(-e);
      }
    }
  }
  // Mờ dần về đen ở mép trên và dưới như texture thật, để dải không bị cắt ngang.
  for (let y = 0; y < h; y++) {
    const win = Math.sin((Math.PI * (y + 0.5)) / h) ** 2;
    for (let x = 0; x < w; x++) a[y * w + x] = Math.min(1, a[y * w + x]!) * win;
  }
  return a;
}

/** Kênh độ sáng 0..1 của ảnh đã nạp. */
function lumOf(img: HTMLImageElement): { w: number; h: number; a: Float32Array } | null {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g || !c.width) return null;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const a = new Float32Array(c.width * c.height);
  for (let i = 0; i < a.length; i++) a[i] = (d[i * 4]! * 0.299 + d[i * 4 + 1]! * 0.587 + d[i * 4 + 2]! * 0.114) / 255;
  return { w: c.width, h: c.height, a };
}

type Out = Record<string, HTMLCanvasElement | null>;

/** Tô: nền là dải màu paint vẽ lên canvas, alpha nhân kênh độ sáng. Trả canvas (apply đổi thành blob URL). */
function tint(src: { w: number; h: number; a: Float32Array }, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void): HTMLCanvasElement | null {
  const c = document.createElement('canvas');
  c.width = src.w;
  c.height = src.h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  paint(g, src.w, src.h);
  const img = g.getImageData(0, 0, src.w, src.h);
  const d = img.data;
  // Alpha theo độ sáng mũ 1,35: lõi giữ đặc, khói mỏng trong hơn để khung không bị một mảng màu phẳng che.
  for (let i = 0; i < src.a.length; i++) d[i * 4 + 3] = Math.round(d[i * 4 + 3]! * Math.pow(src.a[i]!, 1.35));
  g.putImageData(img, 0, 0);
  return c;
}

/**
 * Ảnh một dải cạnh: hai ô texture nối ngang (lệch offset phần ô, lớp b lệch nửa ô để hai lớp không trùng ngọn), hai đầu mờ dần
 * 22% về trong suốt. Dải cạnh không trượt texture (cha cần cắt, mà clip-path hay mặt nạ trên cha của phần tử chạy làm lưới chậm dần,
 * overflow để lộ đầu cắt thẳng), chỉ đung đưa, vươn và nhấp sáng, nên độ mờ hai đầu nướng sẵn vào ảnh được.
 */
function edgeImage(t: HTMLCanvasElement | null, offset: number): HTMLCanvasElement | null {
  if (!t) return null;
  const c = document.createElement('canvas');
  c.width = t.width * 2;
  c.height = t.height;
  const g = c.getContext('2d');
  if (!g) return null;
  const o = Math.round(offset * t.width);
  for (let x = -o; x < c.width; x += t.width) g.drawImage(t, x, 0);
  g.globalCompositeOperation = 'destination-in';
  // Đầu ngọn (mép trên ảnh) mờ hẳn về trong suốt, chân dưới cũng mờ: mép ngoài vòng lửa không thành đường thẳng.
  const tip = g.createLinearGradient(0, 0, 0, c.height);
  tip.addColorStop(0, 'rgba(0,0,0,0)');
  tip.addColorStop(0.38, 'rgba(0,0,0,1)');
  tip.addColorStop(0.9, 'rgba(0,0,0,1)');
  tip.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = tip;
  g.fillRect(0, 0, c.width, c.height);
  const fade = g.createLinearGradient(0, 0, c.width, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.22, 'rgba(0,0,0,1)');
  fade.addColorStop(0.78, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** Ghi hai lớp ảnh dải cạnh (a, b) của một kiểu. */
function edgePair(out: Out, key: string, t: HTMLCanvasElement | null) {
  out[key] = edgeImage(t, 0);
  out[`${key}-b`] = edgeImage(t, 0.5);
}

/** Dải dọc từ chân (đáy) tới ngọn (đỉnh): stops [vị trí tính từ đáy 0..1, màu]. */
const vertical = (stops: [number, string][]) => (g: CanvasRenderingContext2D, w: number, h: number) => {
  const gr = g.createLinearGradient(0, h, 0, 0);
  for (const [p, c] of stops) gr.addColorStop(p, c);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
};

/** Màu lửa: một màu bậc, chân sáng đặc pha giấy, giữa là màu bậc trầm, đầu ngọn chìm dần (không chói). */
const GREY: Rgb = hex('#7d8a86');
function flameStyles(src: { w: number; h: number; a: Float32Array }, out: Out) {
  const one = (c: Rgb) => vertical([[0.1, css(mix(c, PAPER, 0.5))], [0.38, css(mix(c, GREY, 0.78))], [0.75, css(mix(c, INK, 0.6), 0.8)], [1, css(mix(c, INK, 0.45), 0.5)]]);
  for (const r of RARITY_TIERS) edgePair(out, `flame2-${r.toLowerCase()}`, tint(src, one(hex(RARITY_COLOR[r]))));
  // Bậc 3: lửa kim nhũ trầm.
  edgePair(out, 'flame3', tint(src, vertical([[0.1, '#f6e8c4'], [0.38, '#d6b260'], [0.72, 'rgba(166,118,52,0.85)'], [1, 'rgba(120,80,40,0.5)']])));
  // Bậc 4: ngà ánh hồng sen (màu UR); dải bảy sắc là vệt quét riêng mỗi 4 giây (hero-frame.css), không phủ lên lửa.
  edgePair(out, 'flame4', tint(src, one(mix(hex(RARITY_COLOR.UR), PAPER, 0.55))));
}

function mistStyles(src: { w: number; h: number; a: Float32Array }, out: Out) {
  for (const r of RARITY_TIERS) {
    const c = r === 'UR' ? hex(RARITY_RAINBOW[4]!) : hex(RARITY_COLOR[r]);
    edgePair(out, `mist-${r.toLowerCase()}`, tint(src, vertical([[0, css(mix(c, MISTY, 0.5))], [1, css(mix(c, MISTY, 0.5))]])));
  }
}

/**
 * Gắn ảnh lên gốc bằng blob URL (chuỗi ngắn). Không dùng data URL: biến CSS mang chuỗi trăm KB thì mỗi lần tính lại style khi cuộn
 * (lớp is-vis, is-fx bật tắt) trình duyệt phân tích lại cả chuỗi; màn Tướng thật tụt còn 6 đến 11 khung mỗi giây (đo).
 */
function apply(out: Out) {
  const root = document.documentElement.style;
  for (const [k, c] of Object.entries(out)) {
    if (!c) continue;
    c.toBlob(b => {
      if (!b) return;
      const prev = urls.get(k);
      const url = URL.createObjectURL(b);
      urls.set(k, url);
      root.setProperty(`--hf-i-${k}`, `url("${url}")`);
      if (prev) URL.revokeObjectURL(prev);
    }, 'image/png');
  }
}
const urls = new Map<string, string>();

function load(name: TextureName): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = assetUrl(`/ui/frames/fx_${name}.webp`);
  });
}

let built = false;

/** Dựng ảnh VFX một lần (texture tạm ngay, texture thật khi nạp xong) và gắn biến CSS --hf-i-* lên gốc. */
export function ensureFxImages() {
  if (built || typeof document === 'undefined') return;
  built = true;
  try {
    const out: Out = {};
    if (!FX_TEXTURES.includes('flame')) flameStyles({ w: 256, h: 96, a: fakeFlame(256, 96) }, out);
    if (!FX_TEXTURES.includes('mist')) mistStyles({ w: 256, h: 64, a: fakeMist(256, 64) }, out);
    apply(out);
  } catch { /* canvas không dùng được (môi trường test): lớp VFX không có nền, khung vẫn hiện */ }
  for (const name of FX_TEXTURES) {
    void load(name).then(im => {
      const src = im && lumOf(im);
      if (!src) return;
      const out: Out = {};
      if (name === 'flame') flameStyles(src, out);
      else if (name === 'mist') mistStyles(src, out);
      else if (name === 'corona') {
        // Quầng tia ngà ánh hồng sen (một màu; dải bảy sắc chỉ là vệt quét mỗi 4 giây).
        out['corona'] = tint(src, (g, w, h) => { g.fillStyle = css(mix(hex(RARITY_COLOR.UR), PAPER, 0.35)); g.fillRect(0, 0, w, h); });
      } else if (name === 'spark') out['spark'] = tint(src, (g, w, h) => { g.fillStyle = '#fff6dc'; g.fillRect(0, 0, w, h); });
      apply(out);
    }).catch(() => undefined);
  }
}

/** Kiểu ảnh của lớp sau khung theo bậc VFX và bậc tướng. */
export function fxImageKey(tier: number, rarity: RarityTier): string {
  const r = rarity.toLowerCase();
  return tier === 1 ? `mist-${r}` : tier === 2 ? `flame2-${r}` : tier === 3 ? 'flame3' : 'flame4';
}
