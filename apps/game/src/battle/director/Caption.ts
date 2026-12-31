// Phụ đề và caption của Rạp: dòng phụ đề câu thoại tướng kiểu phim ở đáy khung 9:16,
// caption cuối trận chọn bằng pickCaption của @nxt/data (captions.json, vỏ theo mùa có cờ season) hiện trên một tấm giấy dó.
// Vẽ bằng Pixi Text (đủ dấu tiếng Việt, đổi chữ vài giây một lần nên không cần BitmapFont), chạy theo thời gian thật do
// Theater đưa vào (update(dt)), không dùng GSAP để Bỏ qua (giết mọi tween) không làm kẹt chữ giữa chừng.
import { Container, Graphics, Text } from 'pixi.js';
import { heroes, pickCaption } from '@nxt/data';
import type { CaptionContext } from '@nxt/data';
import type { DirectorUnit, Rect } from './types';

// Màu và font Sơn Thủy
export const INK = 0x0e1413, OUTLINE = 0x0b1110, PAPER = 0xeef1ea, PAPER2 = 0xdce4dc, PAPER3 = 0xb4c2b8;
export const INKBROWN = 0x1c2826, CREAM = 0xeef3ec, GOLD_DEEP = 0x8c7234, SON = 0xc8402c, SON_DEEP = 0x84251a;
/** Tên tướng trên phụ đề theo phe: ngọc trầm cho ta, son nhạt cho địch. */
export const SIDE_NAME = [0x7cc0ad, 0xdf7a5e] as const;
export const FONT_BODY = '"Baloo 2", system-ui, sans-serif';
export const FONT_BRUSH = '"Protest Riot", "Baloo 2", system-ui, sans-serif';
export const FONT_BRUSH_XL = '"Protest Revolution", "Protest Riot", "Baloo 2", system-ui, sans-serif';

/** Nạp trước font của Rạp (Pixi Text vẽ bằng canvas: font chưa tải thì chữ ra font dự phòng). */
export function loadTheaterFonts(): Promise<void> {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts?.load) return Promise.resolve();
  const sample = 'Tướng Rạp Chiếu Tuyệt đối điện ảnh';
  return Promise.all([
    fonts.load('400 40px "Protest Revolution"', sample), fonts.load('400 32px "Protest Riot"', sample),
    fonts.load('700 20px "Baloo 2"', sample), fonts.load('800 20px "Baloo 2"', sample)
  ]).then(() => undefined, () => undefined);
}

// Tiện ích thuần
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
export const easeInOut = (x: number) => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
export const easeBack = (x: number) => { const c = 1.6, t = clamp01(x) - 1; return 1 + (c + 1) * t * t * t + c * t * t; };

/** Ngưỡng thắng sát nút: máu trung bình phe thắng dưới 25%. */
export const CLOSE_HP = 0.25;

/** Chữ caption cuối trận cho ngữ cảnh ctx (cùng seed cùng chữ), null nếu dữ liệu không có câu hợp. */
export function endCaption(ctx: CaptionContext, seed: number): string | null {
  return pickCaption(ctx, seed)?.text ?? null;
}

/** Thắng sát nút: tổng máu tướng phe thắng (tướng gục tính 0, chia theo số tướng) dưới CLOSE_HP. Không có tướng thì xét mọi đơn vị. */
export function closeWin(units: readonly DirectorUnit[], winner: 0 | 1 | null): boolean {
  if (winner === null) return false;
  let side = units.filter(u => u.side === winner && u.hero);
  if (!side.length) side = units.filter(u => u.side === winner);
  if (!side.length) return false;
  let sum = 0;
  for (const u of side) sum += u.alive ? u.hp : 0;
  return sum / side.length < CLOSE_HP;
}

/** Số giây một câu phụ đề đứng trên màn: câu dài đứng lâu hơn, 2 tới 4,2 giây. */
export function subtitleSeconds(text: string) { return clamp(1.5 + text.length * 0.05, 2, 4.2); }

/** Gói chữ trong maxW với các dòng dài gần bằng nhau (không để một chữ lẻ ở dòng cuối). */
function balanceWrap(t: Text, maxW: number, fs: number) {
  const s = t.style;
  s.wordWrap = false;
  const one = t.width;
  s.wordWrap = true;
  const lines = Math.ceil(one / maxW);
  s.wordWrapWidth = lines <= 1 ? maxW : Math.min(maxW, (one / lines) * 1.15 + fs);
}

/** Tên hiển thị của tướng, rỗng nếu không phải tướng trong dữ liệu (triệu hồi, boss riêng). */
export function heroName(heroId: string) { return heroes[heroId]?.name ?? ''; }

// Phụ đề

export interface SubtitleLine {
  name: string;
  text: string;
  side: 0 | 1;
  /** Giây chờ trước khi hiện (câu tuyệt kỹ chờ cut-in lớn rút đi). */
  delay: number;
  /** Hiện ngay, bỏ hàng chờ (câu thắng cuối trận). */
  force: boolean;
}

/** Câu đang hiện đứng ít nhất chừng này giây trước khi câu kế thay. */
const SUB_MIN = 1.1;
const SUB_IN = 0.18, SUB_OUT = 0.35;
const SUB_QUEUE = 3;

/** Phụ đề kiểu phim ở đáy khung: tên tướng nhỏ bút lông phía trên, câu thoại một hoặc hai dòng chữ ngà viền mực. */
export class Subtitles {
  readonly view = new Container();
  private name: Text;
  private line: Text;
  private queue: SubtitleLine[] = [];
  private t = 0;
  private life = 0;
  private on = false;
  private f: Rect = { x: 0, y: 0, w: 390, h: 693 };
  private fs = 20;

  constructor() {
    this.name = new Text({ text: ' ', style: { fontFamily: FONT_BRUSH, fontSize: 14, fill: SIDE_NAME[0], letterSpacing: 0.5,
      stroke: { color: OUTLINE, width: 4, join: 'round' } } });
    this.name.anchor.set(0.5, 1);
    this.line = new Text({ text: ' ', style: { fontFamily: FONT_BODY, fontWeight: '700', fontSize: 20, fill: CREAM, align: 'center',
      wordWrap: true, breakWords: true, wordWrapWidth: 320, lineHeight: 24, stroke: { color: OUTLINE, width: 4.5, join: 'round' },
      dropShadow: { color: 0x000000, alpha: 0.45, blur: 2, distance: 2, angle: Math.PI / 2 } } });
    this.line.anchor.set(0.5, 1);
    this.view.addChild(this.name, this.line);
    this.view.visible = false;
  }

  push(l: SubtitleLine) {
    if (l.force) this.queue.length = 0;
    this.queue.push(l);
    while (this.queue.length > SUB_QUEUE) this.queue.shift();
  }

  clear() { this.queue.length = 0; this.on = false; this.view.visible = false; }

  layout(f: Rect) {
    this.f = f;
    this.fs = clamp(f.w * 0.05, 15, 30);
    const ns = this.name.style;
    ns.fontSize = Math.round(this.fs * 0.74); ns.stroke = { color: OUTLINE, width: Math.max(3, this.fs * 0.2), join: 'round' };
    if (this.on) this.fit();
    this.place();
  }

  update(dt: number) {
    for (const q of this.queue) q.delay -= dt;
    const head = this.queue[0];
    if (head && head.delay <= 0 && (!this.on || head.force || this.t >= SUB_MIN)) { this.queue.shift(); this.show(head); }
    if (!this.on) return;
    this.t += dt;
    if (this.t >= this.life) { this.on = false; this.view.visible = false; return; }
    this.view.alpha = Math.min(clamp01(this.t / SUB_IN), clamp01((this.life - this.t) / SUB_OUT));
    this.view.y = (1 - easeOut(this.t / 0.3)) * this.fs * 0.35;
  }

  private show(l: SubtitleLine) {
    this.name.text = l.name || ' ';
    this.name.visible = !!l.name;
    this.name.style.fill = SIDE_NAME[l.side];
    this.line.text = l.text;
    this.fit();
    this.place();
    this.t = 0;
    this.life = subtitleSeconds(l.text);
    this.on = true;
    this.view.visible = true;
    this.view.alpha = 0;
  }

  /** Cỡ chữ câu thoại: co dần tới khi gói trong hai dòng; câu hai dòng ngắt cân (không để một chữ lẻ ở dòng dưới). */
  private fit() {
    const s = this.line.style;
    const maxW = this.f.w * 0.84;
    let fs = this.fs;
    for (let i = 0; i < 4; i++) {
      s.fontSize = Math.round(fs); s.lineHeight = Math.round(fs * 1.22);
      s.stroke = { color: OUTLINE, width: Math.max(3, fs * 0.22), join: 'round' };
      balanceWrap(this.line, maxW, fs);
      if (this.line.height <= fs * 1.22 * 2.3) break;
      fs *= 0.88;
    }
  }

  private place() {
    const f = this.f;
    this.line.position.set(f.x + f.w / 2, f.y + f.h * 0.925);
    this.name.position.set(f.x + f.w / 2, this.line.y - this.line.height - this.fs * 0.05);
  }
}

// Caption cuối trận

/** Caption cuối trận: tấm giấy dó viền mực mở ra như cuộn thư, chữ bút lông nâu mực, dấu son nhỏ ở góc. Đứng tới khi hủy. */
export class CaptionCard {
  readonly view = new Container();
  private card = new Graphics();
  private seal = new Graphics();
  private text: Text;
  private t = 0;
  private delay = 0;
  private on = false;
  private shown = false;
  private onShow: (() => void) | null = null;
  private f: Rect = { x: 0, y: 0, w: 390, h: 693 };
  private fs = 22;

  constructor() {
    this.text = new Text({ text: ' ', style: { fontFamily: FONT_BRUSH, fontSize: 22, fill: INKBROWN, align: 'center', wordWrap: true,
      wordWrapWidth: 280, lineHeight: 28, letterSpacing: 0.5 } });
    this.text.anchor.set(0.5);
    this.view.addChild(this.card, this.text, this.seal);
    this.view.visible = false;
  }

  /** Hiện caption sau delay giây; onShow gọi đúng lúc tấm giấy mở (tiếng caption). */
  show(text: string, delay: number, onShow?: () => void) {
    this.text.text = text;
    this.delay = delay;
    this.t = 0;
    this.on = true;
    this.shown = false;
    this.onShow = onShow ?? null;
    this.view.visible = false;
    this.layout(this.f);
  }

  clear() { this.on = false; this.view.visible = false; }

  layout(f: Rect) {
    this.f = f;
    this.fs = clamp(f.w * 0.06, 16, 36);
    const s = this.text.style;
    s.fontSize = Math.round(this.fs); s.lineHeight = Math.round(this.fs * 1.28);
    balanceWrap(this.text, f.w * 0.72, this.fs);
    this.view.position.set(f.x + f.w / 2, f.y + f.h * 0.7);
    if (this.on) this.draw();
  }

  update(dt: number) {
    if (!this.on) return;
    if (this.delay > 0) { this.delay -= dt; if (this.delay > 0) return; }
    if (!this.shown) { this.shown = true; this.view.visible = true; this.onShow?.(); }
    this.t += dt;
    const t = this.t;
    this.view.alpha = clamp01(t / 0.12);
    this.card.scale.x = 0.2 + 0.8 * easeBack(t / 0.34);
    this.text.alpha = clamp01((t - 0.2) / 0.22);
    const k = clamp01((t - 0.4) / 0.16);
    this.seal.alpha = k;
    this.seal.scale.set(1 + 0.8 * (1 - easeOut(k)));
  }

  private draw() {
    const fs = this.fs;
    const w = Math.max(this.text.width + fs * 1.8, this.f.w * 0.5), h = this.text.height + fs * 1.1;
    const r = fs * 0.3;
    const g = this.card;
    g.clear();
    g.roundRect(-w / 2 + 2, -h / 2 + 4, w, h, r).fill({ color: INK, alpha: 0.45 });   // bóng khối xuống dưới
    g.roundRect(-w / 2, -h / 2, w, h, r).fill(PAPER).stroke({ width: Math.max(2, fs * 0.1), color: OUTLINE });
    const i = fs * 0.22;
    g.roundRect(-w / 2 + i, -h / 2 + i, w - i * 2, h - i * 2, r * 0.6).stroke({ width: 1, color: PAPER3 });
    // Mép ố: hai vệt giấy sẫm ở hai đầu như cuộn thư cũ.
    g.rect(-w / 2 + i, -h / 2 + i, fs * 0.35, h - i * 2).fill({ color: PAPER2, alpha: 0.9 });
    g.rect(w / 2 - i - fs * 0.35, -h / 2 + i, fs * 0.35, h - i * 2).fill({ color: PAPER2, alpha: 0.9 });
    const q = fs * 1.05;
    const sg = this.seal;
    sg.clear();
    sg.roundRect(-q / 2, -q / 2, q, q, q * 0.12).fill({ color: SON, alpha: 0.92 }).stroke({ width: 1, color: SON_DEEP });
    sg.roundRect(-q / 2 + q * 0.14, -q / 2 + q * 0.14, q * 0.72, q * 0.72, q * 0.06).stroke({ width: Math.max(1, q * 0.06), color: PAPER, alpha: 0.85 });
    sg.circle(0, 0, q * 0.17).stroke({ width: Math.max(1, q * 0.07), color: PAPER, alpha: 0.85 });
    sg.position.set(w / 2 - q * 0.25, h / 2 - q * 0.2);
    sg.rotation = -0.12;
  }
}
