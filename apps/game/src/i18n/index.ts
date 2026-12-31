// Khung i18n: t('home.buildings.tower.name') đọc chữ từ packages/data/src/text/<file>.<lang>.json, đoạn đầu khóa là tên file.
// Hiện chỉ có vi. Thêm tiếng Anh: đặt <file>.en.json cạnh file vi cùng cây khóa, thiếu khóa nào thì rơi về vi rồi về chính khóa.
// Chỗ thay `{tên}` lấy từ vars; không có trong vars thì giữ nguyên để dễ thấy chỗ thiếu.
// Chưa dời chữ cứng trong app sang đây (danh sách ở `node tools/i18n/scan.mjs`), màn mới nên gọi t() thay vì viết thẳng.

export type Lang = 'vi' | 'en';
export const LANGS: Lang[] = ['vi', 'en'];

type Tree = { [k: string]: unknown };

const files = import.meta.glob<Tree>('../../../../packages/data/src/text/*.json', { eager: true, import: 'default' });

const dicts: Record<Lang, Record<string, Tree>> = { vi: {}, en: {} };
for (const [path, json] of Object.entries(files)) {
  const m = /\/([a-z_]+)\.(vi|en)\.json$/.exec(path);
  if (m?.[1] && m[2]) dicts[m[2] as Lang][m[1]] = json;
}

let lang: Lang = 'vi';

/** Đổi ngôn ngữ (gọi theo settings.lang); mã lạ thì về vi. */
export function setLang(l: string): void {
  lang = (LANGS as string[]).includes(l) ? (l as Lang) : 'vi';
}

export function getLang(): Lang {
  return lang;
}

function lookup(l: Lang, key: string): unknown {
  const [file, ...rest] = key.split('.');
  let cur: unknown = file ? dicts[l][file] : undefined;
  for (const k of rest) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Tree)[k];
  }
  return cur;
}

/** Giá trị thô theo khóa (chuỗi, mảng, đối tượng) ở ngôn ngữ hiện tại, thiếu thì lấy bản vi. */
export function tRaw<T = unknown>(key: string): T | undefined {
  const v = lookup(lang, key);
  return (v === undefined && lang !== 'vi' ? lookup('vi', key) : v) as T | undefined;
}

/** Chữ theo khóa dạng `file.a.b`; mảng thì lấy phần tử bằng số (`home.unlock.tower.0`). Thiếu thì trả lại khóa. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const v = tRaw(key);
  const s = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : key;
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}

/** Khóa có chữ ở ngôn ngữ đã cho không (để test và trang thử soát bản dịch). */
export function hasKey(key: string, l: Lang = lang): boolean {
  return typeof lookup(l, key) === 'string';
}

/** Tên các file chữ đã nạp theo ngôn ngữ. */
export function textFiles(l: Lang = 'vi'): string[] {
  return Object.keys(dicts[l]).sort();
}
