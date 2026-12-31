// Phần thuần của chat bang: lọc từ cấm, giới hạn gửi, kiểm sticker, làm sạch chữ.
// Không đụng Durable Object nên test chạy thẳng trong Node (test/guild-chat.test.ts).

/** Chuẩn hóa một chuỗi để so từ cấm: NFC rồi bỏ dấu, đ thành d, chữ thường. Giữ nguyên độ dài (mỗi đơn vị UTF-16 ra một). */
export function foldText(text: string): string {
  let out = '';
  for (const ch of text) {
    let n = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    if (ch === 'đ' || ch === 'Đ') n = 'd';
    // Ký tự đổi độ dài khi gập (hiếm) thì giữ nguyên để vị trí khớp với chữ gốc.
    out += n.length === ch.length ? n : ch;
  }
  return out;
}

const ALNUM = 'a-z0-9';

/** Biên dịch danh sách từ cấm thành biểu thức: so theo nguyên từ, các từ trong một cụm cách nhau bởi khoảng trắng hay dấu câu. */
export function compileBanned(banned: readonly string[]): RegExp | null {
  const parts: string[] = [];
  for (const raw of banned) {
    const words = foldText(raw.normalize('NFC')).split(/[^a-z0-9]+/).filter(Boolean);
    if (!words.length) continue;
    parts.push(words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(`[^${ALNUM}]+`));
  }
  if (!parts.length) return null;
  // Cụm dài khớp trước để "dit me" không bị "dit" cắt ngang (khi cả hai cùng có).
  parts.sort((a, b) => b.length - a.length);
  return new RegExp(`(?<![${ALNUM}])(?:${parts.join('|')})(?![${ALNUM}])`, 'g');
}

/** Thay từ cấm trong text bằng dấu sao (chỉ chữ và số, khoảng trắng giữa cụm giữ nguyên). Trả chữ mới và có thay hay không. */
export function maskBanned(text: string, re: RegExp | null): { text: string; masked: boolean } {
  if (!re) return { text, masked: false };
  const folded = foldText(text);
  const chars = Array.from(text);
  // Vị trí UTF-16 sang chỉ số ký tự để thay đúng chỗ khi chữ có emoji (cặp surrogate).
  const unitToChar: number[] = [];
  chars.forEach((ch, i) => {
    for (let k = 0; k < ch.length; k++) unitToChar.push(i);
  });
  let masked = false;
  re.lastIndex = 0;
  for (const m of folded.matchAll(re)) {
    masked = true;
    const start = m.index;
    for (let u = start; u < start + m[0].length; u++) {
      const ci = unitToChar[u]!;
      if (/[a-z0-9]/.test(foldText(chars[ci]!))) chars[ci] = '*';
    }
  }
  return { text: masked ? chars.join('') : text, masked };
}

// Ký tự điều khiển, ký tự vô hình và đảo chiều chữ (C0, C1, U+200B..U+200F, U+2028..U+202E, U+2060..U+206F, U+FEFF).
const INVISIBLE = new RegExp('[' + [[0x00, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x206f], [0xfeff, 0xfeff]]
  .map(([a, b]) => `${String.fromCharCode(a!)}-${String.fromCharCode(b!)}`).join('') + ']', 'g');

/** Làm sạch chữ người gửi: NFC, ký tự điều khiển thành khoảng trắng, gộp khoảng trắng, cắt hai đầu. */
export function cleanText(text: string): string {
  return text
    .normalize('NFC')
    .replace(INVISIBLE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Độ dài tính theo ký tự (emoji tính một). */
export const charLength = (s: string): number => Array.from(s).length;

export type TextCheck = { ok: true; text: string; masked: boolean } | { ok: false; error: string };

/** Kiểm và lọc một tin chữ. */
export function checkText(raw: unknown, maxLen: number, re: RegExp | null): TextCheck {
  if (typeof raw !== 'string') return { ok: false, error: 'Tin không hợp lệ' };
  const text = cleanText(raw);
  if (!text) return { ok: false, error: 'Tin trống' };
  if (charLength(text) > maxLen) return { ok: false, error: `Tin dài quá ${maxLen} ký tự` };
  const m = maskBanned(text, re);
  return { ok: true, text: m.text, masked: m.masked };
}

/** Sticker hợp lệ: có trong danh sách guild.json; danh sách rỗng thì nhận mọi id chữ thường, số, gạch dưới. */
export function validSticker(id: unknown, list: readonly string[]): id is string {
  if (typeof id !== 'string' || !/^[a-z0-9_]{1,32}$/.test(id)) return false;
  return list.length === 0 || list.includes(id);
}

export const RATE_WINDOW_MS = 60_000;

/** Còn gửi được không: số tin trong 60 giây gần nhất (times là mốc gửi của người đó) phải dưới perMinute. */
export function rateAllowed(times: readonly number[], now: number, perMinute: number): boolean {
  let n = 0;
  for (const t of times) if (t > now - RATE_WINDOW_MS && t <= now) n++;
  return n < perMinute;
}

/** Nonce client gửi kèm để khớp tin của mình: chuỗi ngắn, không thì bỏ. */
export function cleanNonce(n: unknown): string | undefined {
  return typeof n === 'string' && n.length > 0 && n.length <= 64 ? n : undefined;
}
