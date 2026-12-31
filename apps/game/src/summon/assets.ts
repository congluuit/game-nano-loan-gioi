// Tài nguyên của màn lật thẻ: khung thẻ 3 bậc, mặt sau, nền chiêu mộ (ảnh của ở public/ui/cards/, chưa có
// thì vẽ bằng canvas 2D làm dự phòng), tranh ngầu theo manifest splash, tia sáng, font chữ bitmap riêng cho thẻ.
// Ảnh khung, mặt sau, nền và texture vẽ bằng code giữ suốt đời trang (vài texture, dùng lại mỗi lần mở màn). Tranh ngầu
// do CardReveal nạp và gỡ khi destroy.
import { Assets, BitmapFont, Rectangle, Texture } from 'pixi.js';
import type { Rarity } from '@nxt/sim';
import { content } from '@nxt/data';
import { GACHA_SSR_LINES, HERO_BARKS } from '../story/barks';
import { assetUrl } from '../assets/url';

/** Kích thước gốc của thẻ (khớp ảnh 360x520 của art-cards). Mọi tọa độ trong thẻ tính theo hệ này, tâm ở giữa. */
export const CARD_W = 360;
export const CARD_H = 520;

export interface Rect { x: number; y: number; w: number; h: number }

// Màu bậc bản Giấy Mực, khớp app/rarity.ts.
export const RARITY_COLOR: Record<Rarity, number> = { R: 0x5aa392, SR: 0x9a72c0, SSR: 0xe5b142, UR: 0xd0609e };
/** Màu chữ bậc, sáng hơn màu viền một chút để đọc được trên nền tối. */
export const RARITY_TEXT: Record<Rarity, number> = { R: 0xa6d7c6, SR: 0xcdb4e4, SSR: 0xf6d987, UR: 0xf0b6d6 };

export const FONT_CARD = 'nxt-card';

export interface SummonKit {
  /** Mặt trước theo bậc: khung có ô chân dung trong suốt. */
  frame: Record<Rarity, Texture>;
  /** Ô chân dung trong khung (hệ CARD_W x CARD_H, góc trên trái). */
  window: Record<Rarity, Rect>;
  /** Tấm nhãn bậc và dải tên giấy của khung ảnh (cards.json `frames.<bậc>.tier`, `.name`); null khi khung vẽ bằng code. */
  tier: Record<Rarity, Rect | null>;
  name: Record<Rarity, Rect | null>;
  back: Texture;
  bg: Texture;
  /** true khi khung, mặt sau là ảnh thật của art-cards (không vẽ thêm viền bằng code lên mặt sau). */
  art: boolean;
  /** Viền trắng bo góc phủ quanh thẻ, tô màu theo bậc bằng tint. */
  rim: Texture;
  /** Quạt tia sáng trắng (blend add, tô bằng tint). */
  rays: Texture;
  /** Nền sau chân dung: quầng trắng mờ dần, tô màu phe. */
  halo: Texture;
}

const DEFAULT_WINDOW: Rect = { x: 22, y: 22, w: 316, h: 356 };

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  return Texture.from(c);
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Vẽ dự phòng

/** Mặt sau thẻ Thiên Thư: nền đêm, cuốn sách mở có ấn tròn phát sáng, chữ THIÊN THƯ. Viền màu bậc phủ riêng. */
function drawBack(): Texture {
  return canvasTexture(CARD_W, CARD_H, g => {
    roundRect(g, 4, 4, CARD_W - 8, CARD_H - 8, 30);
    const lg = g.createLinearGradient(0, 0, 0, CARD_H);
    lg.addColorStop(0, '#45322a'); lg.addColorStop(0.5, '#34261f'); lg.addColorStop(1, '#1e1511');
    g.fillStyle = lg; g.fill();
    g.lineWidth = 8; g.strokeStyle = '#1b110b'; g.stroke();
    // Lưới chấm mờ.
    g.save(); g.clip();
    g.fillStyle = 'rgba(224,172,69,0.12)';
    for (let y = 24; y < CARD_H; y += 22) for (let x = (y / 22) % 2 ? 24 : 35; x < CARD_W; x += 22) g.fillRect(x, y, 3, 3);
    g.restore();
    // Khung trong.
    roundRect(g, 26, 26, CARD_W - 52, CARD_H - 52, 18);
    g.lineWidth = 4; g.strokeStyle = 'rgba(224,172,69,0.55)'; g.stroke();
    // Quầng giữa.
    const cx = CARD_W / 2, cy = 228;
    const rg = g.createRadialGradient(cx, cy, 10, cx, cy, 150);
    rg.addColorStop(0, 'rgba(224,172,69,0.4)'); rg.addColorStop(1, 'rgba(224,172,69,0)');
    g.fillStyle = rg; g.fillRect(0, 60, CARD_W, 340);
    // Cuốn sách mở: hai trang nghiêng, viền đen dày, tô hai sắc độ.
    g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = '#1b110b';
    const page = (dir: number) => {
      g.beginPath();
      g.moveTo(cx, cy - 46);
      g.quadraticCurveTo(cx + dir * 50, cy - 70, cx + dir * 104, cy - 52);
      g.lineTo(cx + dir * 104, cy + 52);
      g.quadraticCurveTo(cx + dir * 50, cy + 34, cx, cy + 58);
      g.closePath();
      g.fillStyle = dir < 0 ? '#fff3c4' : '#ffe08a'; g.fill(); g.stroke();
      g.lineWidth = 3; g.strokeStyle = 'rgba(58,22,0,0.45)';
      for (let k = 0; k < 4; k++) {
        const yy = cy - 28 + k * 20;
        g.beginPath(); g.moveTo(cx + dir * 22, yy - 4); g.quadraticCurveTo(cx + dir * 55, yy - 14, cx + dir * 88, yy - 6); g.stroke();
      }
      g.lineWidth = 7; g.strokeStyle = '#1b110b';
    };
    page(-1); page(1);
    // Ấn tròn trên gáy sách.
    g.beginPath(); g.arc(cx, cy - 92, 30, 0, Math.PI * 2);
    g.fillStyle = '#c4452f'; g.fill(); g.lineWidth = 6; g.stroke();
    g.beginPath(); g.arc(cx, cy - 92, 14, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    // Chữ.
    g.font = '800 46px "Baloo 2", system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = '#1b110b'; g.strokeText('THIÊN THƯ', cx, 392);
    g.fillStyle = '#e0ac45'; g.fillText('THIÊN THƯ', cx, 392);
    g.font = '700 22px "Baloo 2", system-ui, sans-serif';
    g.fillStyle = 'rgba(232,236,246,0.7)'; g.fillText('chạm để lật', cx, 440);
  });
}

/** Khung mặt trước theo bậc: viền đen, viền trong màu bậc, dải tên dưới, ô chân dung trong suốt. */
function drawFrame(r: Rarity): Texture {
  const col = css(RARITY_COLOR[r]);
  const w = DEFAULT_WINDOW;
  return canvasTexture(CARD_W, CARD_H, g => {
    // Thân khung chừa ô chân dung (evenodd).
    g.beginPath();
    const R = 30;
    g.moveTo(4 + R, 4); g.arcTo(CARD_W - 4, 4, CARD_W - 4, CARD_H - 4, R); g.arcTo(CARD_W - 4, CARD_H - 4, 4, CARD_H - 4, R);
    g.arcTo(4, CARD_H - 4, 4, 4, R); g.arcTo(4, 4, CARD_W - 4, 4, R); g.closePath();
    g.moveTo(w.x + 14, w.y); g.arcTo(w.x, w.y, w.x, w.y + w.h, 14); g.arcTo(w.x, w.y + w.h, w.x + w.w, w.y + w.h, 14);
    g.arcTo(w.x + w.w, w.y + w.h, w.x + w.w, w.y, 14); g.arcTo(w.x + w.w, w.y, w.x, w.y, 14); g.closePath();
    const lg = g.createLinearGradient(0, 0, 0, CARD_H);
    lg.addColorStop(0, '#45322a'); lg.addColorStop(1, '#2a1e18');
    g.fillStyle = lg; g.fill('evenodd');
    // Viền ngoài đen, viền trong màu bậc.
    roundRect(g, 4, 4, CARD_W - 8, CARD_H - 8, R);
    g.lineWidth = 8; g.strokeStyle = '#1b110b'; g.stroke();
    roundRect(g, 12, 12, CARD_W - 24, CARD_H - 24, 24);
    g.lineWidth = r === 'R' ? 4 : 6; g.strokeStyle = col; g.stroke();
    // Viền ô chân dung.
    roundRect(g, w.x, w.y, w.w, w.h, 14);
    g.lineWidth = 6; g.strokeStyle = '#1b110b'; g.stroke();
    roundRect(g, w.x - 4, w.y - 4, w.w + 8, w.h + 8, 17);
    g.lineWidth = 2; g.strokeStyle = col; g.stroke();
    // Dải tên: vệt sáng mảnh ở mép trên.
    g.fillStyle = col; g.globalAlpha = 0.5; g.fillRect(34, w.y + w.h + 16, CARD_W - 68, 3); g.globalAlpha = 1;
    // SR, SSR: góc trang trí (đinh tán viền đen).
    if (r !== 'R') {
      for (const [x, y] of [[22, 22], [CARD_W - 22, 22], [22, CARD_H - 22], [CARD_W - 22, CARD_H - 22]] as const) {
        g.beginPath(); g.arc(x, y, r === 'SSR' || r === 'UR' ? 13 : 10, 0, Math.PI * 2);
        g.fillStyle = col; g.fill(); g.lineWidth = 5; g.strokeStyle = '#1b110b'; g.stroke();
        g.beginPath(); g.arc(x - 3, y - 3, 3.5, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fill();
      }
    }
    if (r === 'SSR' || r === 'UR') {
      // Mái vàng hai bên dải tên.
      g.fillStyle = col; g.strokeStyle = '#1b110b'; g.lineWidth = 5;
      for (const dir of [-1, 1]) {
        const x0 = CARD_W / 2 + dir * 150, y0 = w.y + w.h + 52;
        g.beginPath(); g.moveTo(x0, y0 - 18); g.lineTo(x0 + dir * 14, y0); g.lineTo(x0, y0 + 18); g.lineTo(x0 - dir * 14, y0); g.closePath();
        g.fill(); g.stroke();
      }
    }
  });
}

/** Nền màn lật thẻ dự phòng tông Sơn Thủy: sương lam ở trên, đá mực lam xám ở dưới, sương sáng nhẹ giữa. */
function drawBg(): Texture {
  return canvasTexture(720, 1280, g => {
    const lg = g.createLinearGradient(0, 0, 0, 1280);
    lg.addColorStop(0, '#8fa8a2'); lg.addColorStop(0.45, '#32443f'); lg.addColorStop(1, '#0e1413');
    g.fillStyle = lg; g.fillRect(0, 0, 720, 1280);
    const mist = g.createRadialGradient(360, 620, 30, 360, 620, 520);
    mist.addColorStop(0, 'rgba(238,241,234,0.16)'); mist.addColorStop(0.6, 'rgba(143,139,192,0.06)'); mist.addColorStop(1, 'rgba(143,139,192,0)');
    g.fillStyle = mist; g.fillRect(0, 0, 720, 1280);
    // Vòng ấn Thiên Thư mờ ở giữa.
    g.strokeStyle = 'rgba(216,187,114,0.12)'; g.lineWidth = 3;
    for (const rr of [210, 260, 330]) { g.beginPath(); g.arc(360, 620, rr, 0, Math.PI * 2); g.stroke(); }
  });
}

function drawRim(): Texture {
  const P = 20;
  return canvasTexture(CARD_W + P * 2, CARD_H + P * 2, g => {
    g.shadowColor = 'white'; g.shadowBlur = 16;
    roundRect(g, P + 3, P + 3, CARD_W - 6, CARD_H - 6, 30);
    g.lineWidth = 8; g.strokeStyle = 'white'; g.stroke();
    g.shadowBlur = 0;
    g.lineWidth = 5; g.stroke();
  });
}

function drawRays(): Texture {
  return canvasTexture(512, 512, g => {
    const n = 14;
    g.translate(256, 256);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, wdt = i % 2 ? 0.07 : 0.12;
      g.beginPath(); g.moveTo(0, 0);
      g.arc(0, 0, 256, a - wdt, a + wdt); g.closePath();
      const rg = g.createRadialGradient(0, 0, 20, 0, 0, 256);
      rg.addColorStop(0, `rgba(255,255,255,${i % 2 ? 0.55 : 0.85})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg; g.fill();
    }
  });
}

function drawHalo(): Texture {
  return canvasTexture(128, 128, g => {
    const rg = g.createRadialGradient(64, 60, 4, 64, 64, 90);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0.12)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  });
}

// Nạp

function parseRect(v: unknown): Rect | null {
  if (Array.isArray(v) && v.length === 4 && v.every(n => typeof n === 'number')) return { x: v[0] as number, y: v[1] as number, w: v[2] as number, h: v[3] as number };
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const w = o.w ?? o.width, h = o.h ?? o.height;
    if ([o.x, o.y, w, h].every(n => typeof n === 'number')) return { x: o.x as number, y: o.y as number, w: w as number, h: h as number };
  }
  return null;
}

function windowOf(o: Record<string, unknown> | undefined): Rect | null {
  if (!o) return null;
  return parseRect(o.portrait) ?? parseRect(o.window) ?? parseRect(o.slot);
}

type Meta = { window: Record<Rarity, Rect>; tier: Record<Rarity, Rect | null>; name: Record<Rarity, Rect | null> };

/** Đọc cards.json của art-cards. Ô chân dung chung hoặc riêng theo bậc, quy về hệ CARD_W x CARD_H; kèm nhãn bậc, dải tên. */
function parseMeta(json: unknown): Meta {
  const o = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const sx = CARD_W / (typeof o.w === 'number' ? o.w : typeof o.width === 'number' ? o.width : CARD_W);
  const sy = CARD_H / (typeof o.h === 'number' ? o.h : typeof o.height === 'number' ? o.height : CARD_H);
  const base = windowOf(o) ?? DEFAULT_WINDOW;
  const frames = (o.frames ?? {}) as Record<string, Record<string, unknown>>;
  const scale = (w: Rect): Rect => ({ x: w.x * sx, y: w.y * sy, w: w.w * sx, h: w.h * sy });
  const out: Meta = { window: {} as Meta['window'], tier: {} as Meta['tier'], name: {} as Meta['name'] };
  // UR chưa có khung riêng trong cards.json thì mượn vùng của SSR (khung UR làm ở).
  for (const r of ['R', 'SR', 'SSR', 'UR'] as const) {
    const f = frames[r] ?? frames[r.toLowerCase()] ?? (r === 'UR' ? frames.SSR ?? frames.ssr : undefined);
    out.window[r] = scale(windowOf(f) ?? base);
    const t = parseRect(f?.tier), n = parseRect(f?.name);
    out.tier[r] = t ? scale(t) : null;
    out.name[r] = n ? scale(n) : null;
  }
  return out;
}

async function tryLoad(url: string): Promise<Texture | null> {
  try { return (await Assets.load<Texture>(url)) ?? null; } catch { return null; }
}


let kit: Promise<SummonKit> | null = null;

/** Nạp một lần mỗi trang. Gọi sau getApp() (texture vẽ bằng canvas cần renderer sẵn sàng để tải lên GPU khi vẽ). */
export function loadKit(): Promise<SummonKit> {
  kit ??= (async () => {
    let meta: unknown = null;
    try {
      const res = await fetch(assetUrl('/ui/cards/cards.json'));
      // Vite dev trả index.html cho đường dẫn không có file: chỉ nhận JSON thật.
      if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) meta = await res.json();
    } catch { /* chưa có ảnh thẻ */ }
    const [fr, fsr, fssr, back, bg, fur] = meta
      ? await Promise.all(['frame_r', 'frame_sr', 'frame_ssr', 'back', 'bg_summon', 'frame_ur'].map(n => tryLoad(assetUrl(`/ui/cards/${n}.webp`))))
      : [null, null, null, null, null, null];
    const art = !!(fr && fsr && fssr && back);
    const none = { R: null, SR: null, SSR: null, UR: null };
    const m: Meta = art ? parseMeta(meta) : { window: { R: DEFAULT_WINDOW, SR: DEFAULT_WINDOW, SSR: DEFAULT_WINDOW, UR: DEFAULT_WINDOW }, tier: none, name: none };
    // Thiếu một trong các khung thì dùng trọn bộ vẽ bằng code để ba bậc cùng một kiểu.
    return {
      // UR dùng frame_ur nếu nạp được (khung riêng làm lại ở), thiếu thì mượn khung SSR.
      frame: art ? { R: fr!, SR: fsr!, SSR: fssr!, UR: fur ?? fssr! } : { R: drawFrame('R'), SR: drawFrame('SR'), SSR: drawFrame('SSR'), UR: drawFrame('UR') },
      window: m.window,
      tier: m.tier,
      name: m.name,
      back: art ? back! : drawBack(),
      bg: bg ?? drawBg(),
      art,
      rim: drawRim(),
      rays: drawRays(),
      halo: drawHalo()
    };
  })();
  return kit;
}

// Tranh ngầu

let splashIds: Promise<Set<string>> | null = null;

/** Danh sách tướng có tranh ngầu (public/ui/splash/manifest.json, cùng nguồn với HeroSplash). */
export function splashManifest(): Promise<Set<string>> {
  splashIds ??= fetch(assetUrl('/ui/splash/manifest.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((ids: string[]) => new Set(Array.isArray(ids) ? ids : []))
    .catch(() => new Set<string>());
  return splashIds;
}

export const splashUrl = (heroId: string) => assetUrl(`/ui/splash/${heroId}.webp`);

/**
 * Cắt nửa trên của tranh (mặt và thân trên nằm ở phần trên) cho vừa tỷ lệ ô: cao frac chiều cao tranh,
 * lệch xuống top. Texture con, hủy riêng không đụng nguồn.
 */
export function cropTop(t: Texture, aspect: number, top = 0.03, frac = 0.6): Texture {
  const W = t.frame.width, H = t.frame.height;
  let h = Math.min(H * frac, W / aspect), w = h * aspect;
  if (w > W) { w = W; h = W / aspect; }
  const x = t.frame.x + (W - w) / 2;
  const y = t.frame.y + Math.min(H - h, H * top);
  return new Texture({ source: t.source, frame: new Rectangle(x, y, w, h) });
}

// Font

const LABELS = 'MỚI NỔI BẬT +0123456789 mảnh R SR SSR Lật Hết Chạm thẻ để lật Chạm để đóng THIÊN THƯ Tướng mới Trùng ...!?,.:"()-';

let fontReady: Promise<void> | null = null;

/** Font bitmap riêng của màn lật thẻ: tên, danh hiệu, câu thoại gacha của mọi tướng và nhãn. Cài một lần mỗi trang. */
export function installCardFont(): Promise<void> {
  fontReady ??= (async () => {
    const heroes = Object.values(content.heroes).filter(h => !h.monster);
    const gacha = [...Object.values(HERO_BARKS).flatMap(b => b.gacha ?? []), ...Object.values(GACHA_SSR_LINES).flat()];
    const text = heroes.map(h => h.name + h.title).join('') + gacha.join('') + LABELS;
    const set = new Set<string>();
    for (const ch of text) { set.add(ch); set.add(ch.toUpperCase()); set.add(ch.toLowerCase()); }
    const chars = [...set].join('');
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.load) {
      const load = fonts.load('800 48px "Baloo 2"', chars).catch(() => undefined);
      await Promise.race([load, new Promise(r => setTimeout(r, 2500))]);
    }
    BitmapFont.install({
      name: FONT_CARD,
      style: { fontFamily: '"Baloo 2", system-ui, sans-serif', fontSize: 48, fontWeight: '800', fill: '#ffffff', stroke: { color: '#1b110b', width: 8, join: 'round' } },
      chars, resolution: 2, padding: 4
    });
  })();
  return fontReady;
}
