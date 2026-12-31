// Chữ dập giữa sân: "Khai Chiến" sau mở màn, "Chiến Thắng", "Thất Bại", "Hết Giờ" lúc
// kết thúc. Thư pháp BitmapFont nxt-ult (Protest Revolution ngà viền mực, cùng font tên chiêu của dải chân dung UltStrip.ts) trên
// một vệt mực loang mờ để đọc được trên nền sáng.
// Nhịp (giây, thời gian Stamp.update nhận): dập 140% về 100% trong 0,18 (alpha lên trong 0,06), giữ 0,27, tan như mực 0,15
// (alpha về 0, chữ nở 1,04, vệt mực nở 1,15). Tổng 0,6. Giảm chuyển động: không dập, không nở, chỉ hiện và mờ.
// BattleView gọi update theo giờ thật (không nhân tốc độ x2, x3: sim không chờ chữ, nên chữ vẫn đứng đủ 0,6 giây ở x3; tạm dừng
// thì đứng theo ticker). Nằm trong container cut-in của BattleView (ngoài root: không rung, không filter).
// Font: nxt-ult do UltStrip cài lười khi font nạp xong (Cache "nxt-ult-bitmap"). Có trong Cache thì thêm chữ còn thiếu bằng
// ensureCharacters; chưa có mà font đã nạp thì tự cài cùng kiểu (UltStrip sẽ dùng lại bản trong Cache); chưa nạp thì dùng
// nxt-banner (cùng Protest Revolution ngà viền mực của host.ts).
import { BitmapFont, BitmapText, Cache, Container, Sprite } from 'pixi.js';
import { FONT_BANNER, tex } from '../host';

export type StampKind = 'start' | 'win' | 'lose' | 'timeout';

export const STAMP_TEXT: Record<StampKind, string> = { start: 'Khai Chiến', win: 'Chiến Thắng', lose: 'Thất Bại', timeout: 'Hết Giờ' };
/** Thắng ngà (màu gốc của font), thua và hết giờ xám mực (tint nhân cả viền: viền mực vẫn tối). */
const STAMP_TINT: Record<StampKind, number> = { start: 0xffffff, win: 0xffffff, lose: 0xa4aaa6, timeout: 0xb7bcb8 };
/** Vệt mực sau chữ: mực Sơn Thủy. */
const INK = 0x0e1413;

/** Nhịp chữ dập, giây. */
export const STAMP = { in: 0.18, fadeIn: 0.06, hold: 0.27, out: 0.15, from: 1.4, grow: 1.04, inkGrow: 1.15, ink: 0.5 } as const;
export const STAMP_TOTAL = STAMP.in + STAMP.hold + STAMP.out;

/** Trạng thái hình tại thời điểm t (giây từ lúc dập), thuần để test. */
export function stampLook(t: number, reduced: boolean): { alpha: number; scale: number; ink: number; done: boolean } {
  if (t >= STAMP_TOTAL) return { alpha: 0, scale: 1, ink: 1, done: true };
  if (t < STAMP.in) {
    const u = t / STAMP.in;
    const e = 1 - (1 - u) * (1 - u) * (1 - u);
    return { alpha: Math.min(1, t / STAMP.fadeIn), scale: reduced ? 1 : STAMP.from + (1 - STAMP.from) * e, ink: 1, done: false };
  }
  if (t < STAMP.in + STAMP.hold) return { alpha: 1, scale: 1, ink: 1, done: false };
  const u = (t - STAMP.in - STAMP.hold) / STAMP.out;
  return { alpha: 1 - u, scale: reduced ? 1 : 1 + (STAMP.grow - 1) * u, ink: reduced ? 1 : 1 + (STAMP.inkGrow - 1) * u, done: false };
}

const FONT_ULT = 'nxt-ult';
const ULT_FAMILY = '"Protest Revolution", "Protest Riot", "Baloo 2", system-ui, sans-serif';
const ALL = Object.values(STAMP_TEXT).join(' ');
let fontReady = false;
let fontLoad: Promise<void> | null = null;

/** Nạp Protest Revolution cho chữ dập (gọi sớm lúc dựng trận). */
export function loadStampFont(): Promise<void> {
  if (fontLoad) return fontLoad;
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  const load = fonts?.load ? fonts.load('400 64px "Protest Revolution"', ALL).then(() => undefined, () => undefined) : Promise.resolve();
  fontLoad = Promise.race([load, new Promise<void>(r => setTimeout(r, 2500))]).then(() => { fontReady = true; });
  return fontLoad;
}

type DynFont = { ensureCharacters?: (chars: string) => void };

function withCase(s: string) {
  let out = '';
  for (const ch of s) for (const c of [ch, ch.toUpperCase(), ch.toLowerCase()]) if (!out.includes(c)) out += c;
  return out;
}

/** Tên font dùng cho chữ dập, đã có đủ chữ. */
function stampFont(): string {
  const chars = withCase(ALL);
  const key = `${FONT_ULT}-bitmap`;
  if (Cache.has(key)) {
    const f = Cache.get<DynFont>(key);
    if (typeof f?.ensureCharacters === 'function') { f.ensureCharacters(chars); return FONT_ULT; }
  }
  if (!fontReady) return FONT_BANNER;
  BitmapFont.install({
    name: FONT_ULT,
    style: { fontFamily: ULT_FAMILY, fontSize: 64, fill: '#f1ead6', stroke: { color: '#0e1413', width: 10, join: 'round' } },
    chars, resolution: 1.5, padding: 8
  });
  return FONT_ULT;
}

export class Stamp {
  readonly view = new Container();
  private text: BitmapText | null = null;
  private ink: Sprite;
  private t = 0;
  private kind: StampKind | null = null;
  private base = 1;
  private inkW = 1;
  private inkH = 1;
  private done: (() => void) | null = null;
  /** Bề ngang dùng được (đơn vị của container cut-in), BattleView đặt lúc layout. */
  width = 600;

  constructor(private reduced: boolean) {
    this.view.eventMode = 'none';
    this.view.visible = false;
    this.ink = new Sprite(tex().glow);
    this.ink.anchor.set(0.5);
    this.ink.tint = INK;
    this.view.addChild(this.ink);
    void loadStampFont();
  }

  get busy() { return this.kind !== null; }
  get showing(): StampKind | null { return this.kind; }

  /** Dập chữ; trả promise xong khi chữ tan hết (hoặc bị clear). */
  show(kind: StampKind): Promise<void> {
    this.finish();
    const font = stampFont();
    if (!this.text || this.text.style.fontFamily !== font) {
      this.text?.destroy();
      this.text = new BitmapText({ text: ' ', style: { fontFamily: font, fontSize: font === FONT_ULT ? 64 : 72 } });
      this.text.anchor.set(0.5);
      this.view.addChild(this.text);
    }
    const tx = this.text;
    tx.text = STAMP_TEXT[kind];
    tx.tint = STAMP_TINT[kind];
    tx.scale.set(1);
    // Chữ chiếm chừng 62% bề ngang màn, không phóng quá 1,9 lần cỡ font.
    this.base = Math.min(1.9, (this.width * 0.62) / Math.max(1, tx.width));
    this.inkW = tx.width * this.base * 1.5 / 64;
    this.inkH = tx.height * this.base * 1.6 / 64;
    this.kind = kind;
    this.t = 0;
    this.view.visible = true;
    this.apply();
    return new Promise<void>(r => { this.done = r; });
  }

  private apply() {
    const l = stampLook(this.t, this.reduced);
    const tx = this.text!;
    tx.alpha = l.alpha;
    tx.scale.set(this.base * l.scale);
    this.ink.alpha = l.alpha * STAMP.ink;
    this.ink.scale.set(this.inkW * l.ink, this.inkH * l.ink);
    if (l.done) this.finish();
  }

  update(dt: number) {
    if (!this.kind) return;
    this.t += dt;
    this.apply();
  }

  private finish() {
    this.kind = null;
    this.view.visible = false;
    const d = this.done;
    this.done = null;
    d?.();
  }

  /** Cắt ngay (Bỏ qua, hủy trận). */
  clear() { this.finish(); }

  destroy() {
    this.finish();
    this.view.destroy({ children: true });
    this.text = null;
  }
}
