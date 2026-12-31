// Điều khoản, chính sách riêng tư, tuổi (legal.json và text/legal.vi.json). Văn bản đầy
// đủ (bản nháp, cần người có chuyên môn soát), bản rút gọn cho màn trong game ở text/legal.vi.json. Màn ở apps/game
// screens/Legal.tsx, lệnh accept_legal ở @nxt/core reducers/legal.ts.
import data from './legal.json';
import textJson from './text/legal.vi.json';

export interface LegalData {
  /** Bản điều khoản hiện hành; state.legal.version nhỏ hơn thì phải chấp nhận lại. */
  version: number;
  /** Tuổi tối thiểu (năm hiện tại theo giờ Việt Nam trừ năm sinh). */
  minAge: number;
  /** Dưới tuổi này màn Điều khoản bắt xác nhận cha, mẹ hoặc người giám hộ đồng ý (chỉ phía UI, lệnh không mang cờ). */
  parentAge: number;
  /** Năm sinh cũ hơn số tuổi này thì coi là khai bừa, từ chối. */
  oldestAge: number;
  /** Ngày cập nhật điều khoản (YYYY-MM-DD), hiện ở màn. */
  updatedAt: string;
  /** Văn bản còn là bản nháp chưa soát: màn hiện dòng nhắc. */
  draft: boolean;
}

export interface LegalSection { h: string; p: string[] }
export interface LegalDoc { title: string; sections: LegalSection[] }
export interface LegalText {
  ui: Record<string, string>;
  docs: { terms: LegalDoc; privacy: LegalDoc };
}

export const legalData = data as unknown as LegalData;
export const legalText = textJson as unknown as LegalText;

/** Lệch giờ Việt Nam (UTC+7): năm tính tuổi đổi lúc 00:00 giờ Việt Nam. */
const VN_OFFSET_MS = 7 * 3_600_000;

/** Năm hiện tại theo giờ Việt Nam. */
export function legalYear(now: number): number {
  return new Date(now + VN_OFFSET_MS).getUTCFullYear();
}

/** Tuổi theo năm (năm nay trừ năm sinh). Không biết ngày sinh nên người sinh cuối năm được tính dư tối đa một tuổi. */
export function legalAge(birthYear: number, now: number): number {
  return legalYear(now) - birthYear;
}

export type BirthYearCheck = 'ok' | 'invalid' | 'under';

/** Kiểm năm sinh: số nguyên, không ở tương lai, không cũ hơn oldestAge; dưới minAge là 'under'. */
export function checkBirthYear(birthYear: number, now: number, d: LegalData = legalData): BirthYearCheck {
  if (!Number.isInteger(birthYear)) return 'invalid';
  const age = legalAge(birthYear, now);
  if (age < 0 || age > d.oldestAge) return 'invalid';
  return age < d.minAge ? 'under' : 'ok';
}

/** Kiểm dữ liệu và chữ: số dương, tuổi tăng dần, ngày đúng dạng, đủ khóa chữ màn dùng, mục văn bản không rỗng. */
export function validateLegal(d: LegalData = legalData, t: LegalText = legalText): string[] {
  const errs: string[] = [];
  if (!Number.isInteger(d.version) || d.version < 1) errs.push('version phải là số nguyên từ 1');
  if (!Number.isInteger(d.minAge) || d.minAge < 1) errs.push('minAge phải là số nguyên dương');
  if (!(d.parentAge >= d.minAge)) errs.push('parentAge phải từ minAge trở lên');
  if (!(d.oldestAge > d.parentAge)) errs.push('oldestAge phải lớn hơn parentAge');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.updatedAt) || Number.isNaN(Date.parse(d.updatedAt))) errs.push('updatedAt phải là YYYY-MM-DD');
  for (const k of LEGAL_UI_KEYS) if (!t.ui[k]) errs.push(`thiếu chữ ui.${k}`);
  for (const key of ['terms', 'privacy'] as const) {
    const doc = t.docs[key];
    if (!doc?.title) { errs.push(`thiếu docs.${key}.title`); continue; }
    if (!doc.sections.length) errs.push(`docs.${key} không có mục nào`);
    doc.sections.forEach((s, i) => {
      if (!s.h || !s.p.length || s.p.some(p => !p.trim())) errs.push(`docs.${key} mục ${i + 1} rỗng`);
    });
  }
  return errs;
}

/** Khóa chữ màn Điều khoản bắt buộc có. */
export const LEGAL_UI_KEYS = [
  'gateTitle', 'reviewTitle', 'gateIntro', 'updateIntro', 'tabTerms', 'tabPrivacy', 'updated', 'draft', 'rating', 'ratingNote', 'playWarning',
  'birthLabel', 'birthPlaceholder', 'birthAge', 'birthInvalid', 'underAge', 'agreeTerms', 'parentConsent', 'accept', 'acceptedAt', 'done'
] as const;
