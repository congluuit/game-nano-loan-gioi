// Đường dẫn tài nguyên (giữ src/assets/**). Mọi đường dẫn tài nguyên trong public/ (rigs, ui, vfx, bg,
// audio, battle) đi qua assetUrl để bản build đọc từ domain tài nguyên (R2) theo tên có hash, bản dev đọc thẳng /public.
// Bản build có VITE_ASSET_BASE: build/assets.ts nhúng bảng băm (__NXT_ASSETS__) lúc build, assetUrl('/ui/coin.webp') thành
// '<base>/ui/coin.<hash>.webp'. Đường dẫn không có trong bảng (tên đã có hash do upload viết vào atlas, file thêm sau) thì ghép
// thẳng base. Dev, test và bản build không có VITE_ASSET_BASE (bản native đóng gói tài nguyên) trả nguyên đường dẫn.
// Cách đẩy tài nguyên và số đo

/** Bảng nhúng lúc build: base là domain tài nguyên (không có / cuối), hashes khóa đường dẫn gốc ('/ui/coin.webp') tới hash. */
export interface AssetTable {
  base: string;
  hashes: Record<string, string>;
}

declare const __NXT_ASSETS__: AssetTable | null | undefined;

/** Các thư mục của public/ nằm trên R2. Thư mục khác (icons PWA, offline.html, push-sw.js) ở cùng origin với trang. */
export const R2_DIRS = ['ui', 'rigs', 'vfx', 'bg', 'battle', 'audio'] as const;

const table: AssetTable | null = typeof __NXT_ASSETS__ === 'undefined' ? null : __NXT_ASSETS__;
const DIR_RE = new RegExp(`^/(?:${R2_DIRS.join('|')})/`);

/** Chèn hash trước đuôi file: '/ui/coin.webp' + 'ab12' thành '/ui/coin.ab12.webp'. Dùng chung với build và upload. */
export function hashedPath(path: string, hash: string): string {
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  return dot > slash ? `${path.slice(0, dot)}.${hash}${path.slice(dot)}` : `${path}.${hash}`;
}

/** Đổi đường dẫn tài nguyên public sang URL nạp được. Gọi nhiều lần trên kết quả vẫn an toàn (URL tuyệt đối trả nguyên). */
export function assetUrl(path: string): string {
  if (!table || !path) return path;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return path;
  let p = path.startsWith('/') ? path : `/${path.replace(/^\.\//, '')}`;
  let tail = '';
  const q = p.search(/[?#]/);
  if (q >= 0) { tail = p.slice(q); p = p.slice(0, q); }
  if (!DIR_RE.test(p)) return path;
  const h = table.hashes[p];
  return table.base + (h ? hashedPath(p, h) : p) + tail;
}

/** Đổi mọi giá trị chuỗi của một manifest (khóa tới đường dẫn ảnh) qua assetUrl, bỏ giá trị không phải chuỗi. */
export function assetMap(m: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(m)) if (typeof v === 'string' && v) out[k] = assetUrl(v);
  return out;
}

/** true khi bản này đọc tài nguyên từ domain riêng (R2). */
export const assetsRemote = (): boolean => !!table;

/** Domain tài nguyên ('' khi đọc cùng origin). */
export const assetBase = (): string => table?.base ?? '';
