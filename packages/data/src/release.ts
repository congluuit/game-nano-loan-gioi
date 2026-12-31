// Nội dung hẹn giờ theo mùa. Số liệu ở release.json; luật lọc ở packages/core/src/release.ts.
// Viết kiểu và hàm đọc ngày; viết kiểm dữ liệu (validateRelease) và mọi chỗ lọc.
import releaseJson from './release.json';

/** Loại nội dung hẹn giờ. Khóa đè của admin là `<loại>:<id>` (chương dùng số chương làm id). */
export type ReleaseKind = 'hero' | 'chapter' | 'skin' | 'product';
export const RELEASE_KINDS: readonly ReleaseKind[] = ['hero', 'chapter', 'skin', 'product'];

export interface ReleaseData {
  hero: Record<string, string>;
  chapter: Record<string, string>;
  skin: Record<string, string>;
  product: Record<string, string>;
  /** Đè theo khóa `<loại>:<id>` (ISO). Không ghi trong JSON: core applyLiveEvents chép từ live:events release. */
  overrides?: Record<string, string>;
}

export const releaseData = releaseJson as unknown as ReleaseData;

export const releaseKey = (kind: ReleaseKind, id: string | number): string => `${kind}:${id}`;

/** Mốc ra mắt (ms) của một nội dung, null là không hẹn giờ (đã ra mắt từ trước). Đè của admin thắng dữ liệu. */
export function releaseAt(d: ReleaseData, kind: ReleaseKind, id: string | number): number | null {
  const iso = d.overrides?.[releaseKey(kind, id)] ?? d[kind][String(id)];
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Đã ra mắt lúc now chưa (không hẹn giờ là đã ra mắt). */
export function isReleasedAt(d: ReleaseData, kind: ReleaseKind, id: string | number, now: number): boolean {
  const t = releaseAt(d, kind, id);
  return t === null || now >= t;
}

/** ISO có múi giờ (Z hay +07:00), như start, end của sự kiện. */
const RELEASE_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Danh sách id có thật để kiểm khóa của release.json. Bỏ trống loại nào thì không kiểm tồn tại loại đó (skin, gói Mùa 2 do task dữ
 * liệu khác thêm sau; chương 11 tới 15 cũng vậy), vẫn kiểm ngày.
 */
export interface ReleaseKnown {
  /** Tướng gacha (heroOrder), không phải quái. */
  heroes?: readonly string[];
  /** Số chương có trong chapters.json. */
  chapters?: readonly number[];
  skins?: readonly string[];
  products?: readonly string[];
}

/**
 * Kiểm dữ liệu hẹn giờ: đủ bốn loại, mỗi giá trị là ISO có múi giờ đọc được, khóa có thật theo danh sách truyền vào (chương là số
 * nguyên dương), overrides nếu có thì khóa đúng dạng `<loại>:<id>`. Trả danh sách lỗi tiếng Việt, rỗng là hợp lệ.
 */
export function validateRelease(d: ReleaseData, known: ReleaseKnown = {}): string[] {
  const errs: string[] = [];
  const badIso = (v: unknown) => typeof v !== 'string' || !RELEASE_ISO_RE.test(v) || !Number.isFinite(Date.parse(v));
  const lists: Record<ReleaseKind, readonly (string | number)[] | undefined> = {
    hero: known.heroes, chapter: known.chapters, skin: known.skins, product: known.products
  };
  const label: Record<ReleaseKind, string> = { hero: 'tướng', chapter: 'chương', skin: 'trang phục', product: 'gói' };
  for (const kind of RELEASE_KINDS) {
    const map = d[kind];
    if (!map || typeof map !== 'object' || Array.isArray(map)) { errs.push(`release thiếu mục ${kind}`); continue; }
    const list = lists[kind];
    const have = list ? new Set(list.map(String)) : null;
    for (const [id, iso] of Object.entries(map)) {
      if (badIso(iso)) errs.push(`${kind}:${id}: ngày ${String(iso)} không phải ISO có múi giờ (2026-12-28T05:00:00+07:00)`);
      if (kind === 'chapter' && !/^[1-9]\d*$/.test(id)) errs.push(`chapter:${id}: chương phải là số nguyên dương`);
      else if (have && !have.has(id)) errs.push(`${kind}:${id}: không có ${label[kind]} ${id}`);
    }
  }
  for (const [k, iso] of Object.entries(d.overrides ?? {})) {
    const kind = k.slice(0, k.indexOf(':')) as ReleaseKind;
    if (k.indexOf(':') < 1 || !RELEASE_KINDS.includes(kind) || k.length <= kind.length + 1) errs.push(`overrides ${k}: khóa phải là <loại>:<id>`);
    if (badIso(iso)) errs.push(`overrides ${k}: ngày ${String(iso)} không phải ISO có múi giờ`);
  }
  return errs;
}
