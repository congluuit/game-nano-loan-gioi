// Dải chân dung tuyệt kỹ (ưu tiên 1): thay băng màu chéo giữa màn. Một dải dọc
// hẹp (khoảng 1/7 màn) mọc ngay trên đầu tướng tung chiêu, kẹp trong khung màn, mép trên rách nét mực, nền mực; trong dải là
// chân dung cắt dọc từ tranh ngầu (public/ui/splash, khung cắt theo CROP), tên chiêu thư pháp Protest Revolution ngà viền
// mực nằm ngang qua dải, đẩy vào trong khi sát mép.
// Nhịp (ULT): tối nền 0,08 giây, dải mở 0,08 giây, giữ 0,5 giây (chân dung trượt nhẹ xuống), tan 0,15 giây; lúc chiêu chạm
// thì BattleView chớp sáng 1 đến 2 khung (impact trả true) và dải tan luôn. Tuyệt kỹ mới tới khi dải đang đứng thì vào hàng
// đợi: dải cũ đứng đủ ULT.minShow rồi tan trong ULT.gap giây (nền sáng lại), dải mới vào ngay sau, nên nhiều tuyệt kỹ nối
// nhau thành cao trào thay vì phải giãn cách.
// Dải không tự làm tối hay làm chậm trận: dim (0 tới 1) và caster để BattleView tô nền, tướng; onStart báo lúc một dải thật
// sự bắt đầu (tiếng cut-in, slow-mo 0,7). Chạy theo giây thật do BattleView đưa vào (update), không dùng GSAP, để Bỏ qua
// (giết mọi tween) không làm kẹt dải giữa chừng.
// Vẽ: ảnh chân dung là canvas nhỏ (rộng PORTRAIT_W) cắt sẵn từ tranh lúc nạp, không giữ cả tranh 960x1280 trên GPU; mép rách
// là texture canvas vẽ bằng code dùng chung. Mọi phần cùng blend thường, chừng 5 texture nên gộp chung một draw call.
// Bản UR ("dải son, chữ tên to hơn"): tướng UR thật (bậc dữ liệu, heroTier) có dải
// rộng hơn (URW), viền son sẫm, mép rách trên tô son, nét son ở cả hai mép kèm chỉ đồng trầm; tên chiêu to hơn chừng 1,2
// lần nằm trên một dải son quệt ngang (đầu đuôi là mép rách xoay dọc), hai chỉ đồng trầm trên dưới, chữ dập 160%.
// Cùng hai texture (WHITE, mép rách), blend thường, nên không thêm draw call. SSR đã Siêu Việt vẫn dải thường.
import { BitmapFont, BitmapText, Cache, Container, Rectangle, Sprite, Texture } from 'pixi.js';
import type { Content } from '@nxt/sim';
import { FONT_BANNER } from './host';
import { assetUrl } from '../assets/url';

/** Nhịp và mức của dải (giây thật nhân tốc độ trận, kẹp ở x2). */
export const ULT = {
  dim: 0.08, grow: 0.08, hold: 0.5, out: 0.15,
  /** Dải cũ tan nhanh khi có dải mới chờ, nền sáng lại trong chừng này. */
  gap: 0.1,
  /** Dải đứng ít nhất chừng này (tính từ lúc bắt đầu) trước khi nhường dải mới hay tan vì chạm. */
  minShow: 0.32,
  /** Chờ trong hàng đợi lâu hơn chừng này thì bỏ: khoảnh khắc đã qua. */
  stale: 0.7,
  /** Chiêu chạm muộn (đà dài) trong chừng này sau khi dải tan vẫn chớp. */
  late: 0.45,
  /** Chớp lúc chạm: cộng sáng (blend add) và thời gian tắt. */
  flash: 0.3, flashDur: 0.05,
  /** Trận chậm còn chừng này lúc dải đứng. */
  slow: 0.7,
  /** Mức tối khi dim = 1: nền còn 50%, tướng khác còn 75%; tướng tung chiêu, VFX, số bay giữ sáng. */
  bgDim: 0.5, unitDim: 0.25
} as const;

export const STRIP_IN = ULT.dim + ULT.grow;
export const HOLD_END = STRIP_IN + ULT.hold;

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const easeOut = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;

export interface StripLook {
  /** Độ tối nền, tướng (0 sáng, 1 tối hết mức). */
  dim: number;
  alpha: number;
  /** Bề ngang dải lúc mở (0 tới 1). */
  sx: number;
  nameA: number;
  nameS: number;
  /** Tiến độ trượt chân dung (0 tới 1). */
  slide: number;
  done: boolean;
}

/** Hình của dải ở t giây kể từ lúc bắt đầu, tan từ outAt trong outDur giây. Thuần, có test. */
export function stripLook(t: number, outAt: number, outDur: number): StripLook {
  const g = (t - ULT.dim) / ULT.grow;
  let dim = t < ULT.dim ? easeOut(t / ULT.dim) : 1;
  let alpha = clamp(g, 0, 1);
  let nameA = clamp((t - ULT.dim - 0.02) / 0.06, 0, 1);
  const sx = 0.2 + 0.8 * easeOut(g);
  // Chữ dập: 140% về 100% trong 0,18 giây.
  const nameS = 1 + 0.4 * (1 - easeOut((t - ULT.dim - 0.02) / 0.18));
  const slide = clamp((t - STRIP_IN) / (HOLD_END + ULT.out - STRIP_IN), 0, 1);
  let done = false;
  if (t >= outAt) {
    const u = clamp((t - outAt) / Math.max(0.01, outDur), 0, 1);
    dim *= 1 - u; alpha *= 1 - u; nameA *= 1 - u;
    done = u >= 1 - 1e-6;
  }
  return { dim, alpha, sx, nameA, nameS, slide, done };
}

export interface StripBox { cx: number; top: number; w: number; h: number }

/** Dải UR: rộng chừng 1/6 màn (thường 1/7), chữ tên chừng 1/9 màn (thường 1/11), chữ dập 160% (thường 140%). */
export const URW = { div: 6, min: 54, max: 140, name: 9, nameMin: 30, nameMax: 62, stamp: 0.6 } as const;

/**
 * Chỗ đứng của dải trên màn (pixel màn hình): tâm theo x của tướng, đáy ngay trên đầu, cao chừng 26% màn; kẹp trong khung
 * màn và dưới dải HUD trên (minTop). Tướng đứng cao (phe địch hàng trên) thì dải co lại tới 75% rồi mới hạ xuống đè lên tướng.
 */
export function stripBox(sw: number, sh: number, headX: number, headY: number, minTop: number, ur = false): StripBox {
  const w = Math.round(ur ? clamp(sw / URW.div, URW.min, URW.max) : clamp(sw / 7, 46, 120));
  const full = clamp(sh * 0.26, 140, 340);
  let bottom = Math.min(headY - 12, sh - 8);
  let h = Math.max(full * 0.75, Math.min(full, bottom - minTop));
  let top = bottom - h;
  if (top < minTop) { top = minTop; bottom = top + h; }
  if (bottom > sh - 8) h = Math.max(40, sh - 8 - top);
  const half = w / 2 + 6;
  return { cx: clamp(headX, half, sw - half), top, w, h };
}

/** Tâm x của tên chiêu: theo dải, đẩy vào trong khi sát mép (chừa pad mỗi bên). */
export function nameX(cx: number, nameW: number, sw: number, pad = 12) {
  const half = nameW / 2 + pad;
  return half * 2 >= sw ? sw / 2 : clamp(cx, half, sw - half);
}

/**
 * Khung lấy trên ảnh chân dung (texW x texH, đã cắt dọc) cho dải boxW x boxH: đủ cao theo tỉ lệ dải, mặt (fy, phần chiều cao)
 * nằm chừng 26% từ đỉnh dải; slide 0 tới 1 là chân dung trượt xuống 5% bề cao khung. Ảnh thấp hơn tỉ lệ dải thì cắt hẹp lại.
 */
export function portraitFrame(texW: number, texH: number, boxW: number, boxH: number, fy: number, slide: number) {
  let fw = texW, fh = texW * boxH / Math.max(1, boxW);
  if (fh > texH) { fh = texH; fw = texH * boxW / Math.max(1, boxH); }
  const y0 = clamp(fy * texH - 0.26 * fh, 0, texH - fh);
  const y = clamp(y0 + 0.05 * fh * (1 - slide), 0, texH - fh);
  return { x: (texW - fw) / 2, y, w: fw, h: fh };
}

// Chân dung

/**
 * Khung cắt theo tướng: [tâm mặt x, tâm mặt y] theo phần bề rộng, bề cao tranh ngầu. Mặc định [0,5; 0,14] hợp gần hết tranh
 * (mặt ở giữa, trên cùng); chỉ ghi tướng lệch. Đo bằng lưới 10% trên tranh.
 */
export const CROP: Record<string, [number, number]> = {
  coc_kien_troi: [0.36, 0.3], hoa_vinh: [0.42, 0.13], hoang_cai: [0.4, 0.1], lao_dien_nui_sau: [0.52, 0.12],
  thich_khach_phong_bat: [0.46, 0.1], tieu_luu_manh: [0.46, 0.12], tieu_su_mat_hang: [0.46, 0.08], yen_thanh: [0.3, 0.12],
  hong_hai_nhi: [0.45, 0.14], nu_hiep_lai_nhai: [0.44, 0.12], thoi_thien: [0.45, 0.22], truong_phi: [0.45, 0.16],
  vo_tong: [0.46, 0.14]
};
const CROP_DEFAULT: [number, number] = [0.5, 0.14];
/** Bề rộng lát cắt dọc theo phần bề rộng tranh. */
const SLICE = 0.3;
const PORTRAIT_W = 160;

interface Portrait { tex: Texture; fy: number }
const portraits = new Map<string, Promise<Portrait | null>>();
const ready = new Map<string, Portrait>();
let manifest: Promise<Set<string>> | null = null;

/** Có tranh ngầu id trong ui/splash/manifest.json (TcCutin hỏi trước khi nạp tranh skin, tránh 404). */
export function splashHas(id: string): Promise<boolean> { return splashIds().then(ids => ids.has(id)); }

function splashIds() {
  manifest ??= fetch(assetUrl('/ui/splash/manifest.json'))
    .then(r => (r.ok ? r.json() as Promise<string[]> : []))
    .then(ids => new Set(ids), () => new Set<string>());
  return manifest;
}

/** Cắt lát dọc quanh mặt từ tranh ngầu vào canvas nhỏ; ảnh gốc bỏ ngay sau khi vẽ. */
function loadPortrait(heroId: string): Promise<Portrait | null> {
  let p = portraits.get(heroId);
  if (p) return p;
  p = splashIds().then(async ids => {
    if (!ids.has(heroId)) return null;
    const img = new Image();
    img.decoding = 'async';
    img.src = assetUrl(`/ui/splash/${heroId}.webp`);
    await img.decode();
    const [fx, fy] = CROP[heroId] ?? CROP_DEFAULT;
    const sw = Math.round(img.naturalWidth * SLICE);
    const sx = clamp(Math.round(img.naturalWidth * fx - sw / 2), 0, img.naturalWidth - sw);
    const c = document.createElement('canvas');
    c.width = PORTRAIT_W; c.height = Math.round(PORTRAIT_W * img.naturalHeight / sw);
    const g = c.getContext('2d')!;
    // Tranh ngầu khá rực: hạ bão hòa nhẹ cho hợp tông Sơn Thủy (trình duyệt không có ctx.filter thì bỏ qua).
    g.filter = 'saturate(0.85)';
    g.drawImage(img, sx, 0, sw, img.naturalHeight, 0, 0, c.width, c.height);
    const base = Texture.from(c);
    const tex = new Texture({ source: base.source, frame: new Rectangle(0, 0, c.width, c.height) });
    const out = { tex, fy };
    ready.set(heroId, out);
    return out;
  }).catch(() => null);
  portraits.set(heroId, p);
  return p;
}

// Mép rách nét mực (vẽ bằng code)

let capTex: Texture | null = null;
/** Mép trên của dải: phần dưới (từ CAP_EDGE trở xuống) đặc, mép trên lởm chởm có lông bút, vệt khô và đốm mực. Trắng để tô. */
const CAP_EDGE = 0.55;
function cap(): Texture {
  if (capTex) return capTex;
  const W = 160, H = 64, base = H * CAP_EDGE;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  let s = 977;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 3) g.lineTo(x, base + Math.sin(x * 0.085) * 4 + Math.sin(x * 0.21 + 1.3) * 2.5 + (rnd() - 0.5) * 6);
  g.lineTo(W, H);
  g.closePath();
  g.fill();
  // Lông bút: tam giác mảnh vuốt nhọn lên trên.
  for (let i = 0; i < 9; i++) {
    const x = 6 + rnd() * (W - 12), h = 6 + rnd() * 20, w = 1.5 + rnd() * 3.5;
    g.beginPath();
    g.moveTo(x - w, base + 4); g.lineTo(x + w, base + 4); g.lineTo(x + (rnd() - 0.5) * 8, base - h);
    g.closePath(); g.fill();
  }
  // Đốm mực văng phía trên mép.
  for (let i = 0; i < 7; i++) {
    g.beginPath();
    g.arc(rnd() * W, base - 6 - rnd() * 18, 0.8 + rnd() * 1.8, 0, Math.PI * 2);
    g.fill();
  }
  // Vệt khô: khoét vài sợi mảnh sát mép cho thấy nét chổi.
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 12; i++) {
    g.globalAlpha = 0.45 + rnd() * 0.5;
    g.beginPath();
    g.ellipse(rnd() * W, base + 3 + rnd() * 12, 5 + rnd() * 14, 0.6 + rnd() * 1.1, (rnd() - 0.5) * 0.2, 0, Math.PI * 2);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  capTex = Texture.from(c);
  return capTex;
}

// Chữ tên chiêu

const FONT_ULT = 'nxt-ult';
const ULT_FAMILY = '"Protest Revolution", "Protest Riot", "Baloo 2", system-ui, sans-serif';
const ULT_SIZE = 64;
const BANNER_SIZE = 72;
let ultChars = '';
let ultFontLoad: Promise<void> | null = null;
let ultFontReady = false;

function loadUltFont(sample: string) {
  if (ultFontLoad) return ultFontLoad;
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  const load = fonts?.load ? fonts.load(`400 ${ULT_SIZE}px "Protest Revolution"`, sample).then(() => undefined, () => undefined) : Promise.resolve();
  // Không có font (trang thiếu @font-face như vfx.html, mạng chậm) thì sau 2,5 giây dùng font dự phòng trong chuỗi.
  ultFontLoad = Promise.race([load, new Promise<void>(r => setTimeout(r, 2500))]).then(() => { ultFontReady = true; });
  return ultFontLoad;
}

let ultFont: { ensureCharacters(chars: string): void } | null = null;

/**
 * Cài BitmapFont tên chiêu lần đầu, các lần sau chỉ thêm chữ còn thiếu vào font đã cài. Trả true nếu vừa cài (chữ đang hiện
 * phải dựng lại bằng font mới). Font chưa nạp xong thì không cài.
 * Trước đây cài một lần với tên chiêu của mọi tướng và gỡ ra cài lại khi thiếu chữ. Pixi đo kerning theo
 * từng cặp chữ (chữ mới nhân mọi chữ đã có, mỗi cặp hai lần measureText), gần 200 chữ hoa thường tốn khoảng 0,8 giây ở máy
 * dev và 3 giây khi bóp CPU 4 lần, ngay lúc dựng trận đầu. Giờ chỉ cài chữ của các tướng trong trận (prepare) và thêm dần.
 */
function ensureUltFont(text: string): boolean {
  if (!ultFontReady) return false;
  let add = '';
  for (const ch of text + ' ') {
    for (const c of [ch, ch.toUpperCase(), ch.toLowerCase()]) if (!ultChars.includes(c) && !add.includes(c)) add += c;
  }
  if (!add) return false;
  ultChars += add;
  if (ultFont) { ultFont.ensureCharacters(add); return false; }
  // Cache của Pixi sống suốt trang còn ultFont sống theo module. Module nạp lần hai (HMR, script QA import lại
  // BattleView rồi dựng trận thứ hai) có ultFont null trong khi font đã cài: dùng lại font trong Cache thay vì cài lại (cài lại
  // làm Pixi cảnh báo "[Cache] already has key: nxt-ult-bitmap").
  const cached = Cache.has(`${FONT_ULT}-bitmap`) ? Cache.get<{ ensureCharacters?: (chars: string) => void }>(`${FONT_ULT}-bitmap`) : null;
  if (cached && typeof cached.ensureCharacters === 'function') {
    ultFont = cached as { ensureCharacters(chars: string): void };
    ultFont.ensureCharacters(ultChars);
    return true;
  }
  ultFont = BitmapFont.install({
    name: FONT_ULT,
    style: { fontFamily: ULT_FAMILY, fontSize: ULT_SIZE, fill: '#f1ead6', stroke: { color: '#0e1413', width: 10, join: 'round' } },
    chars: ultChars, resolution: 1.5, padding: 8
  }) as unknown as { ensureCharacters(chars: string): void };
  return true;
}

// Dải

/** Mực Sơn Thủy, nét nhấn mép trong theo phe: ngọc trầm cho ta, son cho địch. */
const INK = 0x0e1413;
const ACCENT = [0x5f9d8c, 0xc8402c] as const;
const BORDER = 3;
/** Bản UR: son trầm (không đỏ tươi), son sẫm cho viền, đồng trầm cho chỉ (không vàng chói). */
const UR_SON = 0xa8402f, UR_BRONZE = 0x9c7a44;
/** Nền dải UR: mực tím sẫm trung tính (không đỏ) để bảy sắc nổi. */
const UR_INK = 0x241f2e;
/**
 * UR bảy sắc: dải son sau tên và nét viền mép kia đổi sắc chạy qua bảy màu trong lúc dải hiện (khớp RARITY_RAINBOW,
 * --grad-ur), để UR khác hẳn tông đỏ son, kim nhũ của SSR. Chỉ đồng giữ nguyên.
 */
const UR_RAINBOW = [0xd9605a, 0xe09a4c, 0xd8c552, 0x6fb27a, 0x4f9fc0, 0x6f78c8, 0xa96fbe] as const;
/** Màu bảy sắc ở vị trí f (0 tới 1, vòng lại), nội suy tuyến tính giữa hai màu kề. Thuần, có test. */
export function urRainbowAt(f: number): number {
  const n = UR_RAINBOW.length;
  const x = (((f % 1) + 1) % 1) * n;
  const i = Math.floor(x), k = x - i;
  const a = UR_RAINBOW[i % n]!, b = UR_RAINBOW[(i + 1) % n]!;
  const ch = (sh: number) => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export interface UltReq {
  uid: string; heroId: string; side: 0 | 1; name: string; full: boolean;
  /** Khóa art (skinArtId): tướng mặc skin có tranh skin thì dải dùng tranh skin, chưa có thì tranh gốc. */
  art?: string;
  /** Tướng UR thật (bậc dữ liệu): dải son, chữ to hơn. */
  ur?: boolean;
}
interface Run extends UltReq { t: number; outAt: number; outDur: number; flashed: boolean }
interface Wait extends UltReq { age: number }

export class UltStrip {
  readonly view = new Container();
  private box = new Container();
  private ink = new Sprite(Texture.WHITE);
  private face = new Sprite(Texture.EMPTY);
  private top = new Sprite(Texture.EMPTY);
  private foot = new Sprite(Texture.EMPTY);
  private edge = new Sprite(Texture.WHITE);
  /** Phần riêng của bản UR: nét son mép kia, chỉ đồng hai mép, dải son sau tên (thân, hai đầu rách, hai chỉ đồng). */
  private edge2 = new Sprite(Texture.WHITE);
  private gild = new Sprite(Texture.WHITE);
  private gild2 = new Sprite(Texture.WHITE);
  private sash = new Container();
  private sashBody = new Sprite(Texture.WHITE);
  private sashL = new Sprite(Texture.EMPTY);
  private sashR = new Sprite(Texture.EMPTY);
  private sashTop = new Sprite(Texture.WHITE);
  private sashBot = new Sprite(Texture.WHITE);
  private name: BitmapText;
  private nameFont = FONT_BANNER;
  private cur: Run | null = null;
  private queue: Wait[] = [];
  private pos = { x: 0, y: 0 };
  private lookDim = 0;
  /** Dải vừa tan: uid và giây đã trôi từ lúc tan, để chiêu chạm muộn vẫn được chớp (ULT.late). */
  private last: { uid: string; since: number; flashed: boolean } | null = null;
  /** Mép trên vùng đặt dải (phần chiều cao màn), dưới dải HUD trên; Săn Boss thấp hơn vì có BossHud. */
  minTop = 0.13;

  constructor(
    private screen: () => { width: number; height: number },
    /** Đầu tướng trên màn (pixel, không tính rung); null khi tướng đã rời sân. */
    private locate: (uid: string) => { x: number; y: number } | null,
    /** Một dải thật sự bắt đầu (sau hàng đợi): BattleView phát tiếng, làm chậm trận. */
    private onStart: (r: UltReq) => void,
    private reduced: boolean,
    content: Content,
    /** Tướng có mặt trong trận: chỉ cài sẵn chữ tên chiêu của họ (thiếu thì cài cho mọi tướng như cũ). */
    heroIds?: Iterable<string>
  ) {
    const ids = heroIds ? [...heroIds] : Object.keys(content.heroes);
    const names = ids.map(id => content.heroes[id]?.ultimate?.name ?? '').join('');
    void loadUltFont(names).then(() => ensureUltFont(names));
    this.ink.tint = INK;
    this.top.tint = INK; this.foot.tint = INK;
    this.top.anchor.set(0.5, CAP_EDGE); this.foot.anchor.set(0.5, CAP_EDGE);
    this.edge.alpha = 0.9;
    this.edge2.tint = UR_SON; this.gild.tint = UR_BRONZE; this.gild2.tint = UR_BRONZE;
    this.gild.alpha = 0.85; this.gild2.alpha = 0.85;
    this.box.addChild(this.ink, this.face, this.edge, this.edge2, this.gild, this.gild2, this.top, this.foot);
    this.sashBody.tint = UR_SON; this.sashL.tint = UR_SON; this.sashR.tint = UR_SON;
    this.sashBody.anchor.set(0.5); this.sashL.anchor.set(0.5, CAP_EDGE); this.sashR.anchor.set(0.5, CAP_EDGE);
    this.sashL.rotation = -Math.PI / 2; this.sashR.rotation = Math.PI / 2;
    this.sashTop.tint = UR_BRONZE; this.sashBot.tint = UR_BRONZE;
    this.sashTop.anchor.set(0.5); this.sashBot.anchor.set(0.5);
    this.sash.addChild(this.sashBody, this.sashL, this.sashR, this.sashTop, this.sashBot);
    this.edge2.visible = this.gild.visible = this.gild2.visible = this.sash.visible = false;
    this.name = this.makeName(FONT_BANNER);
    this.view.addChild(this.box, this.sash, this.name);
    this.view.visible = false;
  }

  /** Nạp trước chân dung (gọi lúc dựng trận cho mọi tướng); không chặn. */
  preload(heroId: string, art?: string) { void loadPortrait(heroId); if (art && art !== heroId) void loadPortrait(art); }
  /** Đã có chân dung để hiện dải ngay. */
  has(heroId: string, art?: string) { return ready.has(heroId) || (!!art && ready.has(art)); }
  /** Đang có dải hoặc dải chờ. */
  get busy() { return !!this.cur || this.queue.length > 0; }
  /** uid tướng đang tung chiêu của dải đang hiện (giữ sáng), null khi không có. */
  get caster() { return this.cur?.uid ?? null; }
  /** Độ tối hiện tại cho nền và tướng (0 tới 1). */
  get dim() { return this.lookDim; }
  get alpha() { return this.view.visible ? this.box.alpha : 0; }

  push(r: UltReq) {
    if (!this.cur) { this.start(r); return; }
    this.queue.push({ ...r, age: 0 });
    if (this.queue.length > 2) this.queue.shift();
  }

  /** Tuyệt kỹ của uid vừa chạm: dải của nó đang hiện thì tan (sau minShow) và trả true để BattleView chớp sáng. */
  impact(uid: string): boolean {
    const c = this.cur;
    if (!c || c.uid !== uid || c.flashed) {
      // Chạm khi dải còn trong hàng đợi: khoảnh khắc đã qua, bỏ dải đó.
      this.queue = this.queue.filter(q => q.uid !== uid);
      const l = this.last;
      if (l && l.uid === uid && !l.flashed && l.since <= ULT.late) { l.flashed = true; return true; }
      return false;
    }
    c.flashed = true;
    if (c.t < c.outAt) { c.outAt = Math.max(c.t, ULT.minShow); c.outDur = ULT.out; }
    return true;
  }

  /** dt: giây thật (đã nhân tốc độ trận). */
  update(dt: number) {
    for (const q of this.queue) q.age += dt;
    if (this.last) this.last.since += dt;
    const c = this.cur;
    if (!c) { this.lookDim = 0; return; }
    c.t += dt;
    // Có dải chờ: dải đang hiện đứng đủ minShow rồi tan nhanh trong gap.
    if (this.queue.length && c.t < c.outAt) {
      const at = Math.max(c.t, ULT.minShow);
      if (at + ULT.gap < c.outAt + c.outDur) { c.outAt = at; c.outDur = ULT.gap; }
    }
    const look = stripLook(c.t, c.outAt, c.outDur);
    if (look.done) {
      this.last = { uid: c.uid, since: 0, flashed: c.flashed };
      this.cur = null;
      this.view.visible = false;
      this.lookDim = 0;
      let next: Wait | undefined;
      while ((next = this.queue.shift())) if (next.age <= ULT.stale && this.locate(next.uid)) break;
      if (next) { this.start(next); this.update(0); }
      return;
    }
    this.lookDim = look.dim;
    this.draw(c, look);
    if (c.ur) {
      // Một vòng bảy sắc mỗi 1,6 giây; mép kia lệch nửa vòng để dải và viền không cùng màu.
      const f = c.t / 1.6;
      this.sashBody.tint = this.sashL.tint = this.sashR.tint = urRainbowAt(f);
      this.edge2.tint = urRainbowAt(f + 0.5);
      this.edge.tint = urRainbowAt(f + 0.25);
      this.top.tint = urRainbowAt(f + 0.75);
    }
  }

  /** Cắt ngay (Bỏ qua, bật Bỏ hoạt ảnh giữa chừng, hủy trận). */
  drop() {
    this.cur = null;
    this.queue.length = 0;
    this.last = null;
    this.lookDim = 0;
    this.view.visible = false;
  }

  destroy() {
    this.drop();
    // Chân dung và mép rách là cache dùng chung giữa các trận: chỉ hủy sprite, không hủy texture.
    this.view.destroy({ children: true });
  }

  private makeName(font: string) {
    const t = new BitmapText({ text: ' ', style: { fontFamily: font, fontSize: font === FONT_ULT ? ULT_SIZE : BANNER_SIZE } });
    t.anchor.set(0.5);
    if (font === FONT_BANNER) t.tint = 0xf1ead6;
    this.nameFont = font;
    return t;
  }

  private start(r: UltReq) {
    // Trang phục: tranh skin nếu đã nạp, không thì tranh gốc.
    const key = r.art && ready.has(r.art) ? r.art : r.heroId;
    const p = ready.get(key);
    if (!p) return;
    const at = this.locate(r.uid);
    if (at) { this.pos.x = at.x; this.pos.y = at.y; }
    const ur = !!r.ur;
    this.cur = { uid: r.uid, heroId: r.heroId, art: key, side: r.side, name: r.name, full: r.full, ur, t: 0, outAt: HOLD_END, outDur: ULT.out, flashed: false };
    this.face.texture = p.tex;
    this.top.texture = cap(); this.foot.texture = cap();
    this.sashL.texture = cap(); this.sashR.texture = cap();
    this.edge.tint = ur ? urRainbowAt(0) : ACCENT[r.side];
    this.ink.tint = ur ? UR_INK : INK;
    this.top.tint = ur ? urRainbowAt(0.5) : INK;
    this.edge2.visible = this.gild.visible = this.gild2.visible = this.sash.visible = ur;
    // Font thư pháp nạp xong (hoặc thiếu chữ của chiêu tạm) thì dựng lại chữ.
    const font = ultFontReady ? FONT_ULT : FONT_BANNER;
    if (ensureUltFont(r.name) || font !== this.nameFont) {
      const idx = this.view.getChildIndex(this.name);
      this.name.destroy();
      this.name = this.makeName(font);
      this.view.addChildAt(this.name, idx);
    }
    this.name.text = r.name || ' ';
    this.view.visible = true;
    this.onStart(r);
  }

  private draw(c: Run, look: StripLook) {
    const s = this.screen();
    const at = this.locate(c.uid);
    if (at) { this.pos.x = at.x; this.pos.y = at.y; }
    const ur = !!c.ur;
    const b = stripBox(s.width, s.height, this.pos.x, this.pos.y, s.height * this.minTop, ur);
    const p = ready.get(c.art ?? c.heroId)!;
    const src = p.tex.source;
    const f = portraitFrame(src.width, src.height, b.w, b.h, p.fy, this.reduced ? 1 : look.slide);
    const fr = p.tex.frame;
    if (fr.x !== f.x || fr.y !== f.y || fr.width !== f.w || fr.height !== f.h) {
      fr.x = f.x; fr.y = f.y; fr.width = f.w; fr.height = f.h;
      p.tex.update();
    }
    this.box.position.set(b.cx, b.top);
    this.box.scale.x = this.reduced ? 1 : look.sx;
    this.box.alpha = look.alpha;
    this.ink.position.set(-b.w / 2 - BORDER, 0); this.ink.width = b.w + BORDER * 2; this.ink.height = b.h;
    this.face.position.set(-b.w / 2, 0); this.face.width = b.w; this.face.height = b.h;
    const capW = (b.w + BORDER * 2) * 1.08;
    const capH = capW * 64 / 160;
    this.top.position.set(0, 0); this.top.width = capW; this.top.height = capH;
    this.foot.position.set(0, b.h); this.foot.width = capW; this.foot.height = capH * 0.6; this.foot.scale.y *= -1;
    // Nét nhấn ở mép trong (phía giữa màn).
    const inner = b.cx < s.width / 2 ? 1 : -1;
    this.edge.position.set(inner * (b.w / 2) - (inner > 0 ? 2 : 0), b.h * 0.08);
    this.edge.width = 2; this.edge.height = b.h * 0.86;
    if (ur) {
      // Nét son dày hơn ở cả hai mép, chỉ đồng trầm mảnh sát trong.
      this.edge.width = 3;
      this.edge2.position.set(-inner * (b.w / 2) - (inner < 0 ? 3 : 0), b.h * 0.08);
      this.edge2.width = 3; this.edge2.height = b.h * 0.86; this.edge2.alpha = 0.9;
      this.gild.position.set(-b.w / 2 + 4, b.h * 0.04); this.gild.width = 1; this.gild.height = b.h * 0.92;
      this.gild2.position.set(b.w / 2 - 5, b.h * 0.04); this.gild2.width = 1; this.gild2.height = b.h * 0.92;
    }
    // Tên chiêu: cỡ chữ chừng 1/11 bề ngang màn (UR 1/9), co cho vừa màn, nằm ngang qua phần dưới dải.
    const n = this.name;
    const base = this.nameFont === FONT_ULT ? ULT_SIZE : BANNER_SIZE;
    n.scale.set(1);
    const want = ur ? clamp(s.width / URW.name, URW.nameMin, URW.nameMax) : clamp(s.width / 11, 26, 56);
    const k = Math.min(want / base, (s.width - (ur ? 56 : 24)) / Math.max(1, n.width));
    const stamp = ur ? 1 + (look.nameS - 1) * (URW.stamp / 0.4) : look.nameS;
    const w1 = Math.max(1, n.width);
    // UR: chữ dập to nhưng không tràn khỏi màn.
    const ns = Math.min(k * (this.reduced ? 1 : stamp), ur ? Math.max(k, (s.width - 40) / w1) : Infinity);
    n.scale.set(ns);
    const nw = n.width / ns * k;
    const nx = nameX(b.cx, nw, s.width, ur ? 26 : 12), ny = b.top + b.h * 0.72;
    n.position.set(nx, ny);
    n.alpha = look.nameA;
    if (ur) {
      // Dải son quệt ngang sau tên: mở trong 0,12 giây cùng lúc chữ dập, dày chừng 0,8 cỡ chữ, rộng hơn chữ, hai đầu rách.
      const fs = want, sh = fs * 0.8, sw = Math.min(s.width - 8, nw + fs * 0.7);
      const open = this.reduced ? 1 : easeOut((c.t - ULT.dim) / 0.12);
      const bw = Math.max(1, sw * open);
      this.sash.position.set(clamp(nx, sw / 2 + 4, s.width - sw / 2 - 4), ny + fs * 0.04);
      this.sash.alpha = Math.min(look.alpha, 1) * 0.94;
      this.sashBody.width = bw; this.sashBody.height = sh;
      for (const [sp, dir] of [[this.sashL, -1], [this.sashR, 1]] as const) {
        sp.position.set(dir * bw / 2, 0);
        sp.width = sh * 1.05; sp.height = sh * 0.42;
      }
      for (const [sp, dy] of [[this.sashTop, -1], [this.sashBot, 1]] as const) {
        sp.position.set(dy * fs * 0.08, dy * (sh / 2 + 3));
        sp.width = bw * 0.9; sp.height = 2; sp.alpha = 0.9;
      }
    }
  }
}
