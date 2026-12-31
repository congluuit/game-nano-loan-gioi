// So hai ảnh bằng canvas trong trình duyệt đang mở sẵn (không cần thư viện giải mã PNG, JPG trong Node).
// Một điểm ảnh tính là khác khi kênh lệch nhiều nhất vượt NOISE: ảnh chuẩn lưu JPG chất lượng 80 nên lệch vài đơn vị là nhiễu nén.
// Ảnh diff: nền là ảnh mới mờ xám, điểm khác tô đỏ.
import type { Page } from './shots';

export const NOISE = 40;

export interface DiffResult {
  /** Phần trăm điểm ảnh khác; 100 khi khác cỡ. */
  pct: number;
  /** PNG ảnh diff (base64, không có tiền tố data:), null khi không khác điểm nào hoặc khác cỡ. */
  png: string | null;
  size: string;
}

const dataUrl = (buf: Buffer, type: string) => `data:${type};base64,${buf.toString('base64')}`;
const typeOf = (file: string) => (file.endsWith('.png') ? 'image/png' : 'image/jpeg');

export async function diffImages(page: Page, before: Buffer, beforeFile: string, after: Buffer, afterFile: string): Promise<DiffResult> {
  const a = JSON.stringify(dataUrl(before, typeOf(beforeFile)));
  const b = JSON.stringify(dataUrl(after, typeOf(afterFile)));
  return page.evaluate(`(async () => {
    const load = src => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('ảnh hỏng')); i.src = src; });
    const [A, B] = await Promise.all([load(${a}), load(${b})]);
    const size = A.naturalWidth + 'x' + A.naturalHeight + ' / ' + B.naturalWidth + 'x' + B.naturalHeight;
    if (A.naturalWidth !== B.naturalWidth || A.naturalHeight !== B.naturalHeight) return { pct: 100, png: null, size };
    const w = A.naturalWidth, h = A.naturalHeight;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(A, 0, 0); const pa = x.getImageData(0, 0, w, h).data;
    x.clearRect(0, 0, w, h); x.drawImage(B, 0, 0); const pb = x.getImageData(0, 0, w, h).data;
    const out = x.createImageData(w, h); const po = out.data;
    let n = 0;
    for (let i = 0; i < pa.length; i += 4) {
      const d = Math.max(Math.abs(pa[i] - pb[i]), Math.abs(pa[i + 1] - pb[i + 1]), Math.abs(pa[i + 2] - pb[i + 2]));
      if (d > ${NOISE}) { n++; po[i] = 230; po[i + 1] = 20; po[i + 2] = 30; }
      else { const v = 170 + ((pb[i] + pb[i + 1] + pb[i + 2]) / 3) * 0.33; po[i] = v; po[i + 1] = v; po[i + 2] = v; }
      po[i + 3] = 255;
    }
    if (n === 0) return { pct: 0, png: null, size };
    x.putImageData(out, 0, 0);
    return { pct: n / (w * h) * 100, png: c.toDataURL('image/png').split(',')[1], size };
  })()`) as Promise<DiffResult>;
}
