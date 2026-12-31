// Ảnh thẻ để chia sẻ: khuôn canvas (nền Sơn Thủy, tên game, tiêu đề) và lưu, chia sẻ ảnh. Nơi gọi tự vẽ phần nội dung.
//   const canvas = await drawShareCard({ title, subtitle, footer, draw: async (ctx, area) => { ... } });
//   await shareCanvas(canvas, { fileName: 'doi-hinh', title, text });
// Muốn cho xem trước rồi mới bấm thì dùng ShareCardSheet.tsx.
import { assetUrl } from '../../assets/url';
import { canShareFile, isAbort, isIOS } from './ShareSheet';
import type { ShareNav } from './ShareSheet';

export const SHARE_CARD_W = 1080;
export const SHARE_CARD_H = 1350;

export const CARD_INK = '#1c2826';
export const CARD_PAPER = '#eef1ea';
export const CARD_SON = '#84251a';

export interface CardArea { x: number; y: number; w: number; h: number }

export interface ShareCardOpts {
  title: string;
  subtitle?: string;
  /** Dòng cuối thẻ, ví dụ mã đội. */
  footer?: string;
  width?: number;
  height?: number;
  /** Vẽ nội dung trong area (px của canvas). Được await, nên nạp ảnh bằng loadCardImage ở đây. */
  draw?: (ctx: CanvasRenderingContext2D, area: CardArea) => void | Promise<void>;
}

export type CardFont = 'brush' | 'brush-xl' | 'body';
const FAMILY: Record<CardFont, string> = {
  brush: '"Protest Riot", "Baloo 2", sans-serif',
  'brush-xl': '"Protest Revolution", "Protest Riot", "Baloo 2", sans-serif',
  body: '"Baloo 2", system-ui, sans-serif'
};
export const cardFont = (px: number, kind: CardFont = 'body'): string => `${kind === 'body' ? 800 : 400} ${px}px ${FAMILY[kind]}`;

/** Nạp ảnh cho canvas; tài nguyên ở tên miền khác xin CORS để canvas còn xuất ra được. Lỗi thì null. */
export function loadCardImage(path: string): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = assetUrl(path);
  });
}

/** Phông web chia theo dải ký tự: phải nạp kèm đúng chữ sẽ vẽ, không thì canvas dùng phông dự phòng. */
export async function loadCardFonts(text: string): Promise<void> {
  if (!document.fonts?.load) return;
  await Promise.all((['brush', 'brush-xl', 'body'] as const).map(k => document.fonts.load(cardFont(40, k), text).catch(() => [])));
}

/** Viết một dòng, tự thu nhỏ tới khi vừa maxW. Trả cỡ chữ đã dùng. */
export function cardText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, o: {
  px: number; maxW: number; font?: CardFont; color?: string; align?: CanvasTextAlign; stroke?: string; strokeW?: number;
}): number {
  let px = o.px;
  ctx.font = cardFont(px, o.font);
  while (px > 14 && ctx.measureText(text).width > o.maxW) { px -= 2; ctx.font = cardFont(px, o.font); }
  ctx.textAlign = o.align ?? 'center';
  ctx.textBaseline = 'middle';
  if (o.stroke) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = o.strokeW ?? 8;
    ctx.strokeStyle = o.stroke;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = o.color ?? CARD_INK;
  ctx.fillText(text, x, y);
  return px;
}

/** Cắt dòng theo bề rộng với phông đang đặt ở ctx. */
export function cardLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxW) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** Vẽ ảnh phủ kín khung, cắt phần thừa. */
export function drawCover(ctx: CanvasRenderingContext2D, im: HTMLImageElement, a: CardArea, focusY = 0.5): void {
  const k = Math.max(a.w / im.naturalWidth, a.h / im.naturalHeight);
  const sw = a.w / k, sh = a.h / k;
  ctx.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) * focusY, sw, sh, a.x, a.y, a.w, a.h);
}

export async function drawShareCard(o: ShareCardOpts): Promise<HTMLCanvasElement> {
  const w = o.width ?? SHARE_CARD_W, h = o.height ?? SHARE_CARD_H;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Máy này không vẽ được ảnh thẻ');
  const [bg, logo] = await Promise.all([
    loadCardImage('/ui/bg/app.webp'), loadCardImage('/ui/logo/wordmark.webp'),
    loadCardFonts(`${o.title}${o.subtitle ?? ''}${o.footer ?? ''}0123456789`)
  ]);
  ctx.fillStyle = '#c9d6cf';
  ctx.fillRect(0, 0, w, h);
  if (bg) drawCover(ctx, bg, { x: 0, y: 0, w, h }, 0.12);

  const pad = Math.round(w * 0.05);
  const logoW = Math.round(w * 0.3);
  const logoH = logo ? Math.round(logoW * logo.naturalHeight / logo.naturalWidth) : 0;
  if (logo) ctx.drawImage(logo, w - pad - logoW, pad * 0.7, logoW, logoH);

  const textW = w - pad * 3 - logoW;
  cardText(ctx, o.title, pad, pad + 48, { px: 84, maxW: textW, font: 'brush-xl', align: 'left', stroke: CARD_PAPER, strokeW: 10 });
  if (o.subtitle) cardText(ctx, o.subtitle, pad, pad + 122, { px: 36, maxW: textW, align: 'left', color: CARD_SON });

  const top = Math.max(pad + 165, pad * 0.7 + logoH + 16);
  const foot = o.footer ? 96 : 0;
  await o.draw?.(ctx, { x: pad, y: top, w: w - pad * 2, h: h - top - pad - foot });
  if (o.footer) cardText(ctx, o.footer, w / 2, h - pad - 30, { px: 44, maxW: w - pad * 2, stroke: CARD_PAPER, strokeW: 8 });
  return canvas;
}

export const canvasBlob = (canvas: HTMLCanvasElement): Promise<Blob> => new Promise((res, rej) => {
  try { canvas.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'); } catch (e) { rej(e); }
});

const fileOf = (blob: Blob, name: string) => new File([blob], `${name}.png`, { type: 'image/png' });

/** Máy có bảng chia sẻ nhận được ảnh không. */
export const canShareImage = (): boolean => canShareFile(navigator as ShareNav, fileOf(new Blob(['x'], { type: 'image/png' }), 'x'));

/** Lưu ảnh về máy. false khi trình duyệt chặn mở tab (iOS phải mở ảnh ở tab mới để giữ rồi lưu). */
export async function saveCanvas(canvas: HTMLCanvasElement, fileName: string): Promise<boolean> {
  const ios = isIOS(navigator as ShareNav);
  // iOS chặn cửa sổ mở sau await, nên mở tab trống trước.
  const tab = ios ? window.open('', '_blank') : null;
  if (ios && !tab) return false;
  try {
    const url = URL.createObjectURL(await canvasBlob(canvas));
    if (tab) tab.location.href = url;
    else {
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileName}.png`;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  } catch {
    tab?.close();
    return false;
  }
}

export type ShareCanvasResult = 'share' | 'download' | 'cancel' | 'fail';

/** Mở bảng chia sẻ của máy; máy không nhận ảnh hay bị chặn thì lưu về máy. Không ném lỗi. */
export async function shareCanvas(canvas: HTMLCanvasElement, o: { fileName: string; title: string; text: string }): Promise<ShareCanvasResult> {
  if (canShareImage()) {
    try {
      await navigator.share({ files: [fileOf(await canvasBlob(canvas), o.fileName)], title: o.title, text: o.text });
      return 'share';
    } catch (e) {
      if (isAbort(e)) return 'cancel';
    }
  }
  return (await saveCanvas(canvas, o.fileName)) ? 'download' : 'fail';
}
