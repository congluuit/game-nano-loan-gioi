// Art của Rạp chiếu: ảnh ở public/vfx/cinema (art/vfx/cinema/build.py cắt từ sheet), hạt phim và chữ
// "Tuyệt đối điện ảnh" vẽ bằng canvas lúc nạp. Thiếu ảnh thì mỗi món có bản vẽ code dự phòng (khung phim, nét mực, dấu son,
// giọt mực) để Rạp vẫn chạy khi mạng chậm. Tông Sơn Thủy (battle/palette.ts); dải phim ảnh sheet vẽ nâu gỗ Giấy Mực nên
// lúc nạp đổi sang đá mực (stoneStrip: theo độ sáng, tối về mực, sáng về giấy sương).
import { Assets, Rectangle, Texture } from 'pixi.js';
import { FLAWLESS_WORDS } from './plan';
import { PAL } from '../../palette';
import { assetUrl } from '../../../assets/url';

export const INK = PAL.ink;
export const PAPER = PAL.paper;
export const VERMILION = PAL.son;

const BASE = '/vfx/cinema/';

interface CinemaJson {
  /** Phần cao (tính từ đáy ảnh dải phim) là mép bút lông rách, phủ lấn vào khung. */
  stripEdge: number;
  /** Ô từng giọt mực trong ink.webp: [x, y, w, h]. */
  ink: Array<[number, number, number, number]>;
}

export interface CinemaTextures {
  /** Dải phim lặp ngang: mép trên là phía ngoài (lỗ phim), mép dưới là phía khung (mép rách). */
  strip: Texture;
  /** Phần cao mép rách ở đáy dải (0 đến 1). */
  stripEdge: number;
  grain: Texture;
  stroke: Texture;
  seal: Texture;
  ink: Texture[];
  /** Bốn chữ, cùng một ảnh nguồn. Cỡ chữ gốc WORD_FONT px. */
  words: Texture[];
  /** Có phải ảnh không (false là bản code dự phòng). */
  fromArt: { strip: boolean; stroke: boolean; seal: boolean; ink: boolean };
}

/** Cỡ chữ gốc trong ảnh chữ (px canvas). */
export const WORD_FONT = 128;
const WORD_FAMILY = '"Protest Revolution", "Protest Riot", "Baloo 2", system-ui, sans-serif';

let fallback: CinemaTextures | null = null;
let loaded: Partial<CinemaTextures> = {};
let loading: Promise<void> | null = null;

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  return c;
}

/** Số giả ngẫu nhiên cố định để hình code mỗi lần dựng giống nhau. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const css = (c: number, a = 1) => `rgba(${c >> 16},${(c >> 8) & 255},${c & 255},${a})`;

/** Hạt phim: chấm mực và chấm giấy thưa, vài vệt xước dọc. Tile 256, phủ đục thấp. */
function grainTexture(): Texture {
  const r = rng(15);
  const c = canvas(256, 256, g => {
    for (let i = 0; i < 900; i++) {
      const light = r() < 0.45;
      g.fillStyle = light ? css(PAPER, 0.25 + r() * 0.35) : css(INK, 0.3 + r() * 0.45);
      const s = r() < 0.9 ? 1 : 2;
      g.fillRect(Math.floor(r() * 256), Math.floor(r() * 256), s, s);
    }
    for (let i = 0; i < 3; i++) {
      g.fillStyle = css(PAPER, 0.18 + r() * 0.15);
      const x = Math.floor(r() * 256), y = Math.floor(r() * 120);
      g.fillRect(x, y, 1, 60 + r() * 136);
    }
  });
  return Texture.from(c);
}

/** Dải phim dự phòng: mực phẳng, một hàng lỗ giấy bo góc, nét nâu sát mép trong. */
function codeStrip(): Texture {
  const r = rng(3);
  return Texture.from(canvas(256, 128, g => {
    g.fillStyle = css(INK); g.fillRect(0, 0, 256, 112);
    for (let y = 0; y < 112; y += 3) { g.fillStyle = css(PAL.panel2, 0.25 + r() * 0.3); g.fillRect(0, y, 256, 1); }
    g.fillStyle = css(PAPER);
    for (let i = 0; i < 8; i++) {
      g.beginPath(); g.roundRect(i * 32 + 8, 22, 16, 22, 4); g.fill();
    }
    g.fillStyle = css(PAL.goldDeep); g.fillRect(0, 92, 256, 3);
    g.fillStyle = css(INK);
    for (let x = 0; x < 256; x += 4) g.fillRect(x, 112, 4, 4 + r() * 12);
  }));
}

function codeStroke(): Texture {
  const r = rng(7);
  return Texture.from(canvas(512, 128, g => {
    g.fillStyle = css(INK);
    g.beginPath(); g.ellipse(60, 64, 52, 46, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(40, 22); g.quadraticCurveTo(300, 26, 500, 52); g.lineTo(505, 76); g.quadraticCurveTo(300, 104, 40, 108); g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 26; i++) {
      const y = 30 + r() * 70, x = 200 + r() * 200;
      g.fillRect(x, y, 80 + r() * 160, 1 + r() * 2);
    }
  }));
}

function codeSeal(): Texture {
  const r = rng(11);
  return Texture.from(canvas(160, 160, g => {
    g.fillStyle = css(VERMILION);
    g.beginPath(); g.roundRect(10, 10, 140, 140, 10); g.fill();
    g.strokeStyle = css(PAPER); g.lineWidth = 5; g.strokeRect(22, 22, 116, 116);
    g.fillStyle = css(PAPER);
    g.fillRect(44, 70, 62, 42);
    g.beginPath(); g.arc(58, 56, 14, 0, Math.PI * 2); g.arc(92, 56, 14, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(106, 82); g.lineTo(124, 72); g.lineTo(124, 110); g.lineTo(106, 100); g.fill();
    g.fillStyle = css(VERMILION);
    g.beginPath(); g.arc(58, 56, 5, 0, Math.PI * 2); g.arc(92, 56, 5, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 70; i++) g.fillRect(10 + r() * 140, 10 + r() * 140, 1 + r() * 4, 1 + r() * 3);
  }));
}

function codeInk(): Texture[] {
  const r = rng(5);
  const c = canvas(64 * 5, 64, g => {
    g.fillStyle = css(INK);
    for (let i = 0; i < 5; i++) {
      const cx = i * 64 + 32, rad = 12 + i * 3;
      g.beginPath(); g.arc(cx, 32, rad, 0, Math.PI * 2); g.fill();
      for (let k = 0; k < 4; k++) {
        const a = r() * Math.PI * 2, d = rad + 4 + r() * 8;
        g.beginPath(); g.arc(cx + Math.cos(a) * d, 32 + Math.sin(a) * d, 1.5 + r() * 2.5, 0, Math.PI * 2); g.fill();
      }
    }
  });
  const t = Texture.from(c);
  return Array.from({ length: 5 }, (_, i) => new Texture({ source: t.source, frame: new Rectangle(i * 64, 0, 64, 64) }));
}

/**
 * Bốn chữ "Tuyệt đối điện ảnh" bút lông khô (Protest Revolution, cùng font chữ rất to của giao diện): ruột giấy ngà,
 * viền mực, bóng son trầm lệch xuống phải. Một canvas, bốn ô.
 */
function wordTextures(): Texture[] {
  const F = WORD_FONT;
  const pad = Math.round(F * 0.22);
  const font = `${F}px ${WORD_FAMILY}`;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = font;
  const ws = FLAWLESS_WORDS.map(w => Math.ceil(probe.measureText(w).width) + pad * 2);
  const h = Math.round(F * 1.55);
  const c = canvas(ws.reduce((a, b) => a + b, 0), h, g => {
    g.font = font;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    let x = 0;
    FLAWLESS_WORDS.forEach((w, i) => {
      const tx = x + pad, ty = h * 0.56;
      g.fillStyle = css(PAL.sonDeep, 0.85); g.fillText(w, tx + F * 0.05, ty + F * 0.06);
      g.strokeStyle = css(INK); g.lineWidth = F * 0.13; g.strokeText(w, tx, ty);
      g.fillStyle = css(PAPER); g.fillText(w, tx, ty);
      x += ws[i]!;
    });
  });
  const t = Texture.from(c);
  let x = 0;
  return ws.map(w => { const tex = new Texture({ source: t.source, frame: new Rectangle(x, 0, w, h) }); x += w; return tex; });
}

function fallbackTextures(): CinemaTextures {
  if (!fallback) {
    fallback = {
      strip: codeStrip(), stripEdge: 0.125, grain: grainTexture(), stroke: codeStroke(), seal: codeSeal(), ink: codeInk(),
      words: wordTextures(), fromArt: { strip: false, stroke: false, seal: false, ink: false }
    };
  }
  return fallback;
}

/** Texture hiện có: ảnh khi đã nạp, không thì bản code. */
export function cinemaTextures(): CinemaTextures {
  const f = fallbackTextures();
  return {
    strip: loaded.strip ?? f.strip,
    stripEdge: loaded.strip ? loaded.stripEdge ?? f.stripEdge : f.stripEdge,
    grain: f.grain,
    stroke: loaded.stroke ?? f.stroke,
    seal: loaded.seal ?? f.seal,
    ink: loaded.ink ?? f.ink,
    words: loaded.words ?? f.words,
    fromArt: { strip: !!loaded.strip, stroke: !!loaded.stroke, seal: !!loaded.seal, ink: !!loaded.ink }
  };
}

/**
 * Dải phim sheet vẽ nâu gỗ (Giấy Mực): chép sang canvas, mỗi điểm lấy độ sáng rồi nội suy giữa mực và giấy sương, giữ alpha
 * (mép rách). Nét đồng ở mép trong hóa xám vừa. Chạy một lần lúc nạp; lỗi đọc điểm (canvas bẩn) thì giữ ảnh gốc.
 */
function stoneStrip(t: Texture): Texture {
  const img = t.source.resource as CanvasImageSource & { width: number; height: number };
  try {
    const c = canvas(img.width, img.height, g => g.drawImage(img, 0, 0));
    const g = c.getContext('2d')!;
    const d = g.getImageData(0, 0, c.width, c.height);
    const p = d.data;
    const lo = [INK >> 16, (INK >> 8) & 255, INK & 255], hi = [PAPER >> 16, (PAPER >> 8) & 255, PAPER & 255];
    for (let i = 0; i < p.length; i += 4) {
      const l = (0.2126 * p[i]! + 0.7152 * p[i + 1]! + 0.0722 * p[i + 2]!) / 255;
      // Kéo giãn nhẹ: nền nâu sẫm (chừng 0,15) về sát mực, lỗ phim ngà (chừng 0,8) về giấy.
      const k = Math.min(1, Math.max(0, (l - 0.06) / 0.72));
      for (let j = 0; j < 3; j++) p[i + j] = Math.round(lo[j]! + (hi[j]! - lo[j]!) * k);
    }
    g.putImageData(d, 0, 0);
    return Texture.from(c);
  } catch {
    return t;
  }
}

/** Dải phim (null khi chưa nạp hoặc lỗi). */
export function loadedStrip(): Texture | null { return loaded.strip ?? null; }

async function loadFont(sample: string) {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts?.load) return;
  const load = fonts.load(`${WORD_FONT}px "Protest Revolution"`, sample).catch(() => undefined);
  await Promise.race([load, new Promise(r => setTimeout(r, 2500))]);
}

/** Nạp art một lần (gọi lại trả cùng Promise). Lỗi từng món thì món đó dùng bản code, không ném. */
export function loadCinemaTextures(): Promise<void> {
  loading ??= (async () => {
    const meta = await fetch(assetUrl(BASE + 'cinema.json')).then(r => (r.ok ? (r.json() as Promise<CinemaJson>) : null)).catch(() => null);
    const tex = (name: string) => (Assets.load(assetUrl(BASE + name)) as Promise<Texture>).catch(() => null);
    const [strip, stroke, seal, ink] = await Promise.all([tex('strip.webp'), tex('stroke.webp'), tex('seal.webp'), meta ? tex('ink.webp') : null, loadFont(FLAWLESS_WORDS.join(' '))]);
    const next: Partial<CinemaTextures> = {};
    if (strip) {
      const st = stoneStrip(strip);
      // Ảnh gốc đã chép sang canvas: trả bộ nhớ bản Assets.
      if (st !== strip) void Assets.unload(assetUrl(BASE + 'strip.webp'));
      st.source.style.addressMode = 'repeat'; next.strip = st; next.stripEdge = meta?.stripEdge ?? 0.125;
    }
    if (stroke) next.stroke = stroke;
    if (seal) next.seal = seal;
    if (ink && meta?.ink.length) next.ink = meta.ink.map(([x, y, w, h]) => new Texture({ source: ink.source, frame: new Rectangle(x, y, w, h) }));
    // Chữ vẽ lại sau khi font nạp xong (bản dự phòng có thể đã vẽ bằng font hệ thống).
    next.words = wordTextures();
    loaded = next;
  })();
  return loading;
}
