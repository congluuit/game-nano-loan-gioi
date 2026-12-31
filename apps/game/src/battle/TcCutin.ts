// Cut-in chiêu Siêu Việt (thay dải mực nhỏ ở mép trên): Siêu Việt phải nhìn uy hơn tuyệt kỹ thường, nên có màn
// giới thiệu riêng lớn hơn dải chân dung của tuyệt kỹ (UltStrip). Một băng mực chéo vắt ngang giữa màn, chân dung lớn của
// người tung (lát cắt tranh ngầu public/ui/splash, dùng chung bộ nạp của ComboCutin) lao vào từ phía phe mình, vệt tốc chạy
// ngược trong băng, chữ "Siêu Việt" (tướng UR: "Thiên Mệnh", dải tên và chỉ viền bảy sắc) trên dấu son, tên chiêu thư pháp dập từ 180% xuống trên dải màu
// của chiêu, câu sub nhỏ bên dưới. Lúc tên dập: chớp trắng trong băng và onStamp (BattleView rung màn). Tan bằng cách băng
// trượt tiếp theo hướng lao và mờ đi. Cả cut-in chừng 1,1 giây (giây thật nhân tốc độ trận, kẹp x2).
// Như ComboCutin: chạy theo giây thật do BattleView đưa vào (update), không dùng GSAP; dim cho BattleView tô tối nền, caster
// giữ sáng; onStart báo lúc bắt đầu (tiếng cut-in, chậm trận). Đang bận thì push trả false: BattleView dùng dải mực cũ.
// Giảm chuyển động: không trượt, không dập, không vệt tốc, chỉ hiện và tan.
import { Container, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { comboPortrait } from './ComboCutin';
import { CROP, splashHas, urRainbowAt } from './UltStrip';
import { assetUrl } from '../assets/url';

// Chân dung độ phân giải cao (riêng cut-in này)

/** Băng phủ cả bề ngang màn nên lát mặt bị phóng 2 đến 3 lần: nạp tranh rộng HI_W thay vì 360 của ComboCutin. Chỉ tướng có
 *  Siêu Việt trong trận (BattleView gọi preload). Chưa nạp xong thì dùng tạm chân dung của ComboCutin nếu có. */
const HI_W = 720;
interface Portrait { tex: Texture; fx: number; fy: number }
const hiLoads = new Map<string, Promise<Portrait | null>>();
const hiReady = new Map<string, Portrait>();
/** checked: hỏi manifest trước khi nạp (tranh skin có thể chưa vẽ); tướng gốc nạp thẳng như cũ. */
function loadHi(heroId: string, checked = false): Promise<Portrait | null> {
  let p = hiLoads.get(heroId);
  if (p) return p;
  p = (async () => {
    if (checked && !(await splashHas(heroId))) return null;
    const img = new Image();
    img.decoding = 'async';
    img.src = assetUrl(`/ui/splash/${heroId}.webp`);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = Math.min(HI_W, img.naturalWidth); c.height = Math.round(c.width * img.naturalHeight / img.naturalWidth);
    const g = c.getContext('2d')!;
    g.filter = 'saturate(0.85)';
    g.drawImage(img, 0, 0, c.width, c.height);
    const base = Texture.from(c);
    const [fx, fy] = CROP[heroId] ?? [0.5, 0.14];
    const out = { tex: new Texture({ source: base.source, frame: new Rectangle(0, 0, c.width, c.height) }), fx, fy };
    hiReady.set(heroId, out);
    return out;
  })().catch(() => null);
  hiLoads.set(heroId, p);
  return p;
}
function portraitOf(heroId: string): Portrait | null { return hiReady.get(heroId) ?? comboPortrait(heroId); }

export const TC_CUT = {
  dim: 0.1,
  /** Băng mở ra và chân dung lao vào. */
  slide: 0.22,
  /** Tên dập vào ở mốc này, dập trong stamp giây. */
  nameAt: 0.2, stamp: 0.16,
  /** Tan từ outAt trong out giây. */
  outAt: 0.95, out: 0.18,
  /** Đứng ít nhất chừng này trước khi tan vì chiêu đã chạm. */
  minShow: 0.75,
  /** Mức tối nền khi dim = 1 (đậm hơn dải tuyệt kỹ 0,5). */
  bgDim: 0.62,
  /** Chậm trận khi cut-in đứng. */
  slow: 0.5,
  /** Có cut-in chờ: cut-in đang đứng tan sớm sau chừng này (tên đã đọc được). */
  hurry: 0.5,
  /** Chờ lâu hơn chừng này thì bỏ lượt cut-in, BattleView hiện dải mực nhỏ thay. */
  stale: 1.1,
  /**
   * Thiên Mệnh của tướng UR: chờ được lâu hơn, kể cả lúc dải tuyệt kỹ hay Hợp Kích đang hiện (blocked), để chiêu
   * Thiên Mệnh luôn có cut-in lớn. Từ khi SSR, UR có chuỗi động tác nhiều nhịp, tuyệt kỹ chiếm màn dày nên trước đây Thiên Mệnh
   * hay rơi về dải mực nhỏ.
   */
  staleUr: 3.2,
  /** Cut-in nối sau cut-in khác: tan từ mốc này, nền tối nhân chained (sân không tối liền 1,5 giây). */
  chainOut: 0.62, chained: 0.55,
  /** Tuyệt kỹ hay Hợp Kích tung lúc cut-in đứng: cut-in tan sớm sau chừng này để dải tuyệt kỹ không bị che. */
  yieldAt: 0.32
} as const;

export const TC_CUT_SECONDS = TC_CUT.outAt + TC_CUT.out;

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
/** Trộn hai màu RGB theo k (0 là a, 1 là b). */
function mix(a: number, b: number, k: number) {
  const ch = (sh: number) => Math.round(((a >> sh) & 255) * (1 - k) + ((b >> sh) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
const easeOut = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;

export interface TcLook {
  dim: number;
  alpha: number;
  /** Băng mở (0 tới 1) theo bề cao. */
  open: number;
  /** Chân dung lao vào (0 ngoài mép, 1 đã vào chỗ). */
  slide: number;
  nameA: number;
  nameS: number;
  /** Dải màu sau tên mở ra. */
  sash: number;
  /** Chớp trong băng lúc dập tên (0 tới 1). */
  flash: number;
  /** Băng trượt đi lúc tan (0 tới 1). */
  exit: number;
  done: boolean;
}

/** Hình của cut-in ở t giây, tan từ outAt trong outDur giây. Thuần, có test. */
export function tcLook(t: number, reduced = false, outAt: number = TC_CUT.outAt, outDur: number = TC_CUT.out): TcLook {
  let dim = easeOut(t / TC_CUT.dim);
  let alpha = clamp(t / 0.06, 0, 1);
  const open = reduced ? 1 : easeOut(t / 0.12);
  const slide = reduced ? 1 : easeOut(t / TC_CUT.slide);
  const nt = t - (reduced ? 0.04 : TC_CUT.nameAt);
  let nameA = clamp(nt / 0.05, 0, 1);
  const nameS = reduced ? 1 : 1 + 0.8 * (1 - easeOut(nt / TC_CUT.stamp));
  const sash = reduced ? (nt > 0 ? 1 : 0) : easeOut((nt - 0.04) / 0.14);
  const flash = reduced || nt < 0 ? 0 : clamp(1 - (nt - TC_CUT.stamp * 0.6) / 0.14, 0, 1) * clamp(nt / (TC_CUT.stamp * 0.6), 0, 1);
  let exit = 0, done = false;
  if (t >= outAt) {
    const u = clamp((t - outAt) / Math.max(0.01, outDur), 0, 1);
    dim *= 1 - u; alpha *= 1 - u; nameA *= 1 - u;
    exit = reduced ? 0 : easeOut(u);
    done = u >= 1 - 1e-6;
  }
  return { dim, alpha, open, slide, nameA, nameS, sash, flash, exit, done };
}

/**
 * Khung lấy trên tranh (texW x texH) cho ô boxW x boxH (ô ngang, dẹt): lấy đủ bề ngang tranh để lát không quá mỏng, tâm mặt
 * (fx, fy theo phần bề rộng, bề cao, bảng CROP của UltStrip) nằm chừng FACE_Y từ đỉnh ô; slide 0 tới 1 là tranh trôi 4% bề
 * rộng khung về phía giữa màn. Thuần, có test. (Khung của ComboCutin đặt mặt ở 34% một lát rất mỏng nên cắt ngang mắt.)
 */
export function tcFrame(texW: number, texH: number, boxW: number, boxH: number, fx: number, fy: number, slide: number, dir: 1 | -1) {
  let fw = texW, fh = fw * boxH / Math.max(1, boxW);
  if (fh > texH) { fh = texH; fw = fh * boxW / Math.max(1, boxH); }
  const drift = 0.04 * fw * (1 - slide) * dir;
  const x = clamp(fx * texW - fw / 2 - drift, 0, texW - fw);
  const y = clamp(fy * texH - FACE_Y * fh, 0, texH - fh);
  return { x, y, w: fw, h: fh };
}

/** Tâm mặt nằm chừng này phần bề cao ô chân dung tính từ đỉnh (tên chiêu ở nửa dưới). */
export const FACE_Y = 0.38;

export interface TcBox {
  /** Tâm băng, bề cao băng, góc nghiêng. */
  cx: number; cy: number; h: number; angle: number;
  /** Bề ngang ô chân dung (theo trục băng). */
  panelW: number;
  nameSize: number; subSize: number; tagSize: number;
}

/** Bố cục theo màn (px). Băng cao chừng 30% màn, tâm hơi trên giữa, nghiêng nhẹ; chân dung chiếm hơn nửa bề ngang màn. */
export function tcBox(sw: number, sh: number, minTop = 0.13): TcBox {
  const h = Math.round(clamp(sh * 0.34, 200, 420));
  const cy = Math.round(clamp(sh * 0.42, sh * minTop + h / 2 + 10, sh - h / 2 - 8));
  return {
    cx: sw / 2, cy, h, angle: -0.1,
    panelW: Math.round(sw * 0.6),
    nameSize: Math.round(clamp(sw / 7.4, 34, 80)),
    subSize: Math.round(clamp(sw / 26, 13, 21)),
    tagSize: Math.round(clamp(sw / 24, 14, 22))
  };
}

// Mép rách (vẽ bằng code, trắng để tô), riêng cho cut-in này

let edgeTex: Texture | null = null;
const EDGE_SOLID = 0.5;
/** Mép rách ngang: nửa dưới đặc, mép trên lởm chởm có lông bút (xoay hoặc lật cho mép dưới). */
function edge(): Texture {
  if (edgeTex) return edgeTex;
  const W = 512, H = 40, base = H * EDGE_SOLID;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  let s = 9173;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 4) g.lineTo(x, base + Math.sin(x * 0.05) * 3 + Math.sin(x * 0.17 + 1.3) * 2 + (rnd() - 0.5) * 5);
  g.lineTo(W, H);
  g.closePath();
  g.fill();
  for (let i = 0; i < 18; i++) {
    const x = 6 + rnd() * (W - 12), l = 4 + rnd() * 12, w = 1.5 + rnd() * 3;
    g.beginPath();
    g.moveTo(x - w, base + 3); g.lineTo(x + w, base + 3); g.lineTo(x + (rnd() - 0.5) * 8, base - l);
    g.closePath(); g.fill();
  }
  edgeTex = Texture.from(c);
  return edgeTex;
}

// Chữ

/** Font thư pháp tên chiêu Siêu Việt, Thiên Mệnh; dải mực nhỏ của BattleView (khi bỏ hoạt ảnh hay đang có dải khác) dùng chung. */
export const NAME_FAMILY = '"Protest Revolution", "Protest Riot", "Baloo 2", system-ui, sans-serif';
const SUB_FAMILY = '"Baloo 2", system-ui, sans-serif';
let fontLoad: Promise<void> | null = null;
export function loadFonts(sample: string) {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts?.load) return Promise.resolve();
  fontLoad = Promise.all([fonts.load(`400 64px "Protest Revolution"`, sample), fonts.load(`700 20px "Baloo 2"`, 'Siêu Việt Thiên Mệnh')]).then(() => undefined, () => undefined);
  return fontLoad;
}
function setSize(t: Text, size: number) { if (t.style.fontSize !== size) t.style.fontSize = size; }

/** Mực, ngà Sơn Thủy; son, đồng trầm như dải Thiên Mệnh UR. */
const INK = 0x0e1413, IVORY = 0xf1ead6, SON = 0xa8402f, SON_DEEP = 0x6e2018, BRONZE = 0x9c7a44;
const LINES = 16;
/** Ô chân dung dài tối đa chừng này lần bề cao (màn rộng). */
const PANEL_RATIO = 2.4;

export interface TcReq {
  uid: string; heroId: string; side: 0 | 1;
  /** Khóa art (skinArtId): tranh skin khi đã nạp, không thì tranh gốc. */
  art?: string;
  name: string; sub: string;
  /** Màu chiêu (dải sau tên, chỉ màu trong băng, vệt tốc). */
  color: number;
  /** Tướng UR: nhãn "Thiên Mệnh", dải son, chỉ đồng. */
  ur: boolean;
}

interface Run extends TcReq { t: number; outAt: number; flashed: boolean; stamped: boolean; chained: boolean }

export class TcCutin {
  readonly view = new Container();
  private shade = new Sprite(Texture.WHITE);
  private band = new Container();
  private ink = new Sprite(Texture.WHITE);
  private edgeTop = new Sprite(Texture.EMPTY);
  private edgeBot = new Sprite(Texture.EMPTY);
  private lineTop = new Sprite(Texture.WHITE);
  private lineBot = new Sprite(Texture.WHITE);
  private streaks: { s: Sprite; y: number; w: number; v: number; x: number }[] = [];
  private panel = new Container();
  private face = new Sprite(Texture.EMPTY);
  private rim = new Sprite(Texture.EMPTY);
  private faceTex: Texture | null = null;
  private faceHero = '';
  private flashS = new Sprite(Texture.WHITE);
  private veil = new Sprite(Texture.WHITE);
  private sash = new Sprite(Texture.WHITE);
  private sashUnder = new Sprite(Texture.WHITE);
  private seal = new Sprite(Texture.WHITE);
  private tag = new Text({ text: 'Siêu Việt', style: { fontFamily: SUB_FAMILY, fontSize: 18, fontWeight: '800', fill: IVORY, letterSpacing: 3, padding: 4 } });
  private name = new Text({ text: ' ', style: { fontFamily: NAME_FAMILY, fontSize: 72, fill: IVORY, stroke: { color: INK, width: 10, join: 'round' }, padding: 10 } });
  private sub = new Text({ text: ' ', style: { fontFamily: SUB_FAMILY, fontSize: 19, fontWeight: '600', wordWrap: true, wordWrapWidth: 360, align: 'center', fill: 0xe6dcc4, stroke: { color: INK, width: 4, join: 'round' }, padding: 4 } });
  private cur: Run | null = null;
  /** Siêu Việt tới lúc cut-in khác đang đứng: chờ nối tiếp (tối đa 2), wait là giây đã chờ. */
  private queue: { r: TcReq; wait: number }[] = [];
  private lookDim = 0;
  minTop = 0.13;

  constructor(
    private screen: () => { width: number; height: number },
    private reduced: boolean,
    /** Cut-in bắt đầu: BattleView phát tiếng, làm chậm trận. */
    private onStart: (r: TcReq) => void = () => {},
    /** Tên dập xuống: BattleView rung màn. */
    private onStamp: (r: TcReq) => void = () => {},
    /** Cut-in chờ quá TC_CUT.stale bị bỏ: BattleView hiện dải mực nhỏ cho chiêu đó. */
    private onSkip: (r: TcReq) => void = () => {}
  ) {
    this.shade.tint = 0x000000;
    this.ink.tint = INK; this.ink.anchor.set(0.5);
    for (const e of [this.edgeTop, this.edgeBot]) { e.anchor.set(0.5, EDGE_SOLID); e.tint = INK; }
    this.edgeBot.scale.y = -1;
    for (const l of [this.lineTop, this.lineBot]) l.anchor.set(0.5);
    for (let i = 0; i < LINES; i++) {
      const s = new Sprite(Texture.WHITE);
      s.anchor.set(0.5); s.blendMode = 'add';
      this.streaks.push({ s, y: 0, w: 0, v: 0, x: 0 });
    }
    this.rim.anchor.set(0.5, EDGE_SOLID);
    this.panel.addChild(this.face, this.rim);
    this.flashS.anchor.set(0.5); this.flashS.blendMode = 'add';
    this.veil.anchor.set(0.5, 1); this.veil.tint = INK;
    this.band.addChild(this.ink, this.panel, this.veil, ...this.streaks.map(k => k.s), this.lineTop, this.lineBot, this.edgeTop, this.edgeBot, this.flashS);
    this.sash.anchor.set(0.5); this.sashUnder.anchor.set(0.5);
    this.seal.anchor.set(0.5);
    this.tag.anchor.set(0.5);
    this.name.anchor.set(0.5);
    this.sub.anchor.set(0.5, 0);
    this.view.addChild(this.shade, this.band, this.sashUnder, this.sash, this.name, this.seal, this.tag, this.sub);
    this.view.visible = false;
  }

  preload(heroId: string, art?: string) { void loadHi(heroId); if (art && art !== heroId) void loadHi(art, true); }

  get busy() { return !!this.cur || this.queue.length > 0; }
  get dim() { return this.lookDim; }
  get caster() { return this.cur?.uid ?? null; }
  get current() { return this.cur ? { uid: this.cur.uid, name: this.cur.name, t: this.cur.t } : null; }

  /**
   * Bắt đầu cut-in. Đang có cut-in khác thì xếp hàng nối tiếp (cut-in đang đứng tan sớm sau TC_CUT.hurry); hàng đã đủ 2 thì
   * trả false (BattleView dùng dải mực nhỏ thay).
   */
  push(r: TcReq): boolean {
    if (this.cur || this.blocked()) {
      if (this.queue.length >= 2) return false;
      this.queue.push({ r, wait: 0 });
      return true;
    }
    this.begin(r);
    return true;
  }

  /** BattleView gắn: dải tuyệt kỹ hay Hợp Kích đang hiện hoặc đang chờ. Lúc đó cut-in không mở mới, lượt Thiên Mệnh chờ tới lượt. */
  blocked: () => boolean = () => false;

  private staleOf(q: { r: TcReq }): number { return q.r.ur ? TC_CUT.staleUr : TC_CUT.stale; }

  private begin(r: TcReq, chained = false) {
    this.cur = { ...r, t: 0, outAt: chained ? TC_CUT.chainOut : TC_CUT.outAt, flashed: false, stamped: false, chained };
    // Trang phục: tranh skin nếu đã nạp, không thì tranh gốc.
    this.setFace(r.art && r.art !== r.heroId && portraitOf(r.art) ? r.art : r.heroId);
    this.edgeTop.texture = edge(); this.edgeBot.texture = edge(); this.rim.texture = edge();
    this.name.text = r.name || ' ';
    this.sub.text = r.sub || ' ';
    this.tag.text = r.ur ? 'Thiên Mệnh' : 'Siêu Việt';
    this.name.style.fontFamily = NAME_FAMILY;
    void loadFonts(r.name).then(() => { if (this.cur === null) return; this.name.style.fontFamily = NAME_FAMILY; this.sub.style.fontFamily = SUB_FAMILY; });
    const accent = r.ur ? SON : mix(r.color, INK, 0.45);
    this.sash.tint = accent;
    this.sashUnder.tint = r.ur ? SON_DEEP : INK;
    this.seal.tint = r.ur ? SON : SON_DEEP;
    this.lineTop.tint = this.lineBot.tint = r.ur ? BRONZE : r.color;
    this.rim.tint = INK;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const k of this.streaks) {
      k.y = rnd() * 2 - 1; k.w = 0.15 + rnd() * 0.35; k.v = 1.6 + rnd() * 1.8; k.x = rnd() * 2 - 1;
      k.s.tint = rnd() < 0.5 ? IVORY : r.color;
    }
    this.view.visible = true;
    this.onStart(r);
  }

  /** Tuyệt kỹ hoặc Hợp Kích vừa tung: cut-in đang đứng tan sớm (sau TC_CUT.yieldAt), lượt chờ về dải mực nhỏ. */
  yieldTo() {
    const c = this.cur;
    if (c && c.t < c.outAt) c.outAt = Math.max(c.t, TC_CUT.yieldAt);
    // Lượt Siêu Việt SSR về dải mực nhỏ như cũ; lượt Thiên Mệnh UR giữ lại, mở sau khi dải tuyệt kỹ xong.
    const keep = this.queue.filter(q => q.r.ur);
    for (const q of this.queue) if (!q.r.ur) this.onSkip(q.r);
    this.queue = keep;
  }

  /** Chiêu của uid vừa chạm: lần đầu trả true (BattleView chớp sáng), cut-in tan sau minShow. */
  impact(uid: string): boolean {
    const c = this.cur;
    if (!c || c.uid !== uid || c.flashed) return false;
    c.flashed = true;
    if (c.t < c.outAt) c.outAt = Math.max(c.t, TC_CUT.minShow);
    return true;
  }

  update(dt: number) {
    for (const q of this.queue) q.wait += dt;
    const c = this.cur;
    if (!c) {
      this.lookDim = 0;
      // Lượt đang chờ dải tuyệt kỹ: hết chặn thì mở, chờ quá lâu thì về dải mực nhỏ.
      while (this.queue.length && this.queue[0]!.wait > this.staleOf(this.queue[0]!)) this.onSkip(this.queue.shift()!.r);
      if (this.queue.length && !this.blocked()) { this.begin(this.queue.shift()!.r); this.update(0); }
      return;
    }
    c.t += dt;
    if (this.queue.length && c.t < c.outAt) c.outAt = Math.max(c.t, TC_CUT.hurry);
    const look = tcLook(c.t, this.reduced, c.outAt, TC_CUT.out);
    if (!c.stamped && c.t >= TC_CUT.nameAt + TC_CUT.stamp * 0.6) { c.stamped = true; this.onStamp(c); }
    if (look.done) {
      this.cur = null;
      this.view.visible = false;
      this.lookDim = 0;
      // Lượt chờ quá lâu: khoảnh khắc đã qua, trả về dải mực nhỏ.
      while (this.queue.length && this.queue[0]!.wait > this.staleOf(this.queue[0]!)) this.onSkip(this.queue.shift()!.r);
      if (this.blocked()) return;
      const next = this.queue.shift();
      if (next) { this.begin(next.r, true); this.update(0); }
      return;
    }
    this.lookDim = look.dim * (c.chained ? TC_CUT.chained : 1);
    this.draw(c, look, dt);
  }

  drop() {
    this.cur = null;
    this.queue.length = 0;
    this.lookDim = 0;
    this.view.visible = false;
  }

  destroy() {
    this.drop();
    this.faceTex?.destroy(false);
    this.view.destroy({ children: true });
  }

  private setFace(heroId: string) {
    this.faceHero = heroId;
    const pr = portraitOf(heroId);
    if (!pr) { void loadHi(heroId); this.face.texture = Texture.EMPTY; this.faceTex = null; return; }
    this.faceTex?.destroy(false);
    this.faceTex = new Texture({ source: pr.tex.source, frame: pr.tex.frame.clone() });
    this.face.texture = this.faceTex;
  }

  private draw(c: Run, look: TcLook, dt: number) {
    const s = this.screen();
    const sw = s.width, sh = s.height;
    const b = tcBox(sw, sh, this.minTop);
    const dir = c.side === 0 ? 1 : -1;
    this.shade.width = sw; this.shade.height = sh;
    this.shade.alpha = look.dim * TC_CUT.bgDim * (c.chained ? TC_CUT.chained : 1);
    // Băng chéo: dài hơn đường chéo màn để hai đầu luôn khuất; lúc tan trượt tiếp theo hướng lao.
    const L = Math.hypot(sw, sh) * 1.3;
    const h = b.h * look.open;
    this.band.position.set(b.cx + dir * look.exit * sw * 1.1, b.cy);
    this.band.rotation = b.angle * dir;
    this.band.alpha = look.alpha;
    this.ink.width = L; this.ink.height = h; this.ink.alpha = 0.95;
    const eh = 26;
    this.edgeTop.position.set(0, -h / 2); this.edgeTop.width = L; this.edgeTop.height = eh;
    this.edgeBot.position.set(0, h / 2); this.edgeBot.width = L; this.edgeBot.height = -eh;
    this.lineTop.position.set(0, -h / 2 + 7); this.lineTop.width = L; this.lineTop.height = c.ur ? 3 : 2; this.lineTop.alpha = 0.9;
    this.lineBot.position.set(0, h / 2 - 7); this.lineBot.width = L; this.lineBot.height = c.ur ? 3 : 2; this.lineBot.alpha = 0.9;
    // Vệt tốc chạy ngược hướng lao, mờ dần khi băng đứng yên.
    const speedA = this.reduced ? 0 : 0.25 + 0.55 * (1 - look.slide);
    for (const k of this.streaks) {
      k.x -= dir * k.v * dt * (1.5 - look.slide);
      if (k.x < -1.2) k.x += 2.4; else if (k.x > 1.2) k.x -= 2.4;
      k.s.position.set(k.x * L * 0.45, k.y * h * 0.42);
      k.s.width = k.w * sw * (1.6 - look.slide); k.s.height = 2 + Math.abs(k.y) * 3;
      k.s.alpha = speedA * (0.5 + 0.5 * Math.abs(k.y));
    }
    // Chân dung lát ngang qua mặt, lao vào từ phía phe tung rồi trôi nhẹ. Màn điện thoại: phủ kín băng. Màn rộng: ô dài tối
    // đa PANEL_RATIO lần bề cao (không giãn mặt quá mức), nằm phía phe tung, mép trong rách nối vào nền mực.
    // Chưa có ảnh, hoặc ảnh cao vừa nạp xong khi đang dùng ảnh tạm: dựng lại.
    const hi = hiReady.get(this.faceHero);
    if ((!this.faceTex && portraitOf(this.faceHero)) || (hi && this.faceTex && this.faceTex.source !== hi.tex.source)) this.setFace(this.faceHero);
    const ph = Math.max(1, h - 6);
    const pw = Math.min(sw * 1.15, ph * PANEL_RATIO);
    const full = pw >= sw * 1.15 - 1;
    const home = full ? -pw / 2 : dir > 0 ? -sw / 2 - 20 : sw / 2 + 20 - pw;
    const out = home - dir * sw * 0.6;
    this.panel.position.set(out + (home - out) * look.slide, -ph / 2);
    this.panel.alpha = Math.min(1, look.slide * 1.6);
    const pr = portraitOf(this.faceHero);
    if (this.faceTex && pr) {
      const src = pr.tex.source;
      const f = tcFrame(src.width, src.height, pw, ph, pr.fx, pr.fy, look.slide, dir as 1 | -1);
      const fr = this.faceTex.frame;
      if (fr.x !== f.x || fr.y !== f.y || fr.width !== f.w || fr.height !== f.h) {
        fr.x = f.x; fr.y = f.y; fr.width = f.w; fr.height = f.h;
        this.faceTex.update();
      }
      this.face.position.set(0, 0); this.face.width = pw; this.face.height = ph;
      this.face.visible = true;
    } else this.face.visible = false;
    this.rim.visible = !full;
    if (!full) {
      const inner = dir > 0 ? pw : 0;
      this.rim.position.set(inner, ph / 2);
      this.rim.rotation = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.rim.width = ph * 1.05; this.rim.height = 44;
    }
    // Màn mực phủ phần dưới băng cho tên chiêu đọc rõ trên chân dung, chừa mặt ở nửa trên.
    this.veil.position.set(0, h * 0.5); this.veil.width = L; this.veil.height = h * 0.44; this.veil.alpha = 0.8;
    // Chớp trong băng lúc tên dập.
    this.flashS.width = L; this.flashS.height = h;
    this.flashS.tint = c.ur ? 0xffe2c8 : IVORY;
    this.flashS.alpha = look.flash * 0.6;
    // UR: dải tên và chỉ viền chạy bảy sắc như dải tuyệt kỹ UR (quy ước màu bậc).
    if (c.ur) {
      const f = c.t * 0.7;
      this.sash.tint = urRainbowAt(f);
      this.lineTop.tint = urRainbowAt(f + 0.25);
      this.lineBot.tint = urRainbowAt(f + 0.75);
    }
    // Tên chiêu to giữa băng, nửa dưới, nghiêng theo băng một chút; trượt đi cùng băng lúc tan.
    const ex = dir * look.exit * sw * 1.1;
    const nx = b.cx + ex;
    const ny = b.cy + b.h * 0.25;
    const rot = b.angle * dir * 0.7;
    // Dấu son "Siêu Việt" (UR: "Thiên Mệnh") đứng ngay trước tên trên cùng một hàng, trong màn mực nửa dưới: không đè mặt
    // trong chân dung (vị trí mặt mỗi tranh mỗi khác). Hàng dấu cộng tên căn giữa băng.
    setSize(this.tag, b.tagSize);
    const sealW = this.tag.width + b.tagSize * 1.2, gap = b.tagSize * 0.7;
    const n = this.name;
    setSize(n, b.nameSize);
    n.scale.set(1);
    const room = sw - 36;
    const fit = Math.min(1, (room - sealW - gap) / Math.max(1, n.width));
    const nw = n.width * fit;
    const left = nx - (sealW + gap + nw) / 2;
    const ax = Math.cos(rot), ay = Math.sin(rot);
    const along = (d: number) => [nx + ax * d, ny + ay * d] as const;
    const [cxN, cyN] = along(left + sealW + gap + nw / 2 - nx);
    n.scale.set(fit * look.nameS);
    n.rotation = rot;
    n.position.set(cxN, cyN);
    n.alpha = look.nameA;
    const sashW = Math.min(sw * 1.1, nw + b.nameSize * 0.9) * Math.max(0.02, look.sash);
    const sashH = b.nameSize * fit * 0.8;
    this.sash.position.set(cxN, cyN + b.nameSize * fit * 0.05); this.sash.rotation = rot;
    this.sash.width = sashW; this.sash.height = sashH; this.sash.alpha = look.nameA * 0.9;
    this.sashUnder.position.set(cxN - dir * 7, cyN + b.nameSize * fit * 0.15); this.sashUnder.rotation = rot;
    this.sashUnder.width = sashW * 1.03; this.sashUnder.height = sashH * 1.05; this.sashUnder.alpha = look.nameA * 0.9;
    const [tx, ty] = along(left + sealW / 2 - nx);
    this.tag.position.set(tx, ty); this.tag.rotation = rot; this.tag.alpha = look.nameA;
    this.seal.position.set(tx, ty); this.seal.rotation = rot;
    this.seal.width = sealW; this.seal.height = b.tagSize * 1.5;
    this.seal.alpha = look.nameA * 0.95;
    const room2 = room;
    const u = this.sub;
    setSize(u, b.subSize);
    if (u.style.wordWrapWidth !== room2) u.style.wordWrapWidth = room2;
    u.position.set(nx, ny + sashH * 0.62); u.rotation = n.rotation;
    u.alpha = look.nameA;
  }
}
