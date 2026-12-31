// Kiểm lô lỗi client và tính dấu vân tay. Hàm thuần, test ở test/client-error.test.ts.
// Dấu vân tay = sha-256 của kind, message đã chuẩn hóa (số và id hex thay bằng chữ giữ chỗ) và vài khung stack đầu đã chuẩn hóa
// (bỏ origin, query, hash tên file build của Vite, số cột). Nhờ vậy cùng một lỗi ở hai bản build (hash file khác) hay hai máy
// (origin khác: web, capacitor://) vẫn chung một nhóm.
import { CLIENT_ERROR_KINDS } from '@nxt/core';
import type { ClientErrorKind, ClientErrorReport } from '@nxt/core';
import { onlineErrors } from '@nxt/data';

const ANON_RE = /^[A-Za-z0-9_-]{8,64}$/;
const BUILD_RE = /^[A-Za-z0-9._+-]{1,64}$/;
const PLATFORMS = ['web', 'android', 'ios'] as const;
/** Lỗi gộp trùng phía client báo count; chặn trên để một máy không thổi phồng số. */
export const MAX_REPORT_COUNT = 1000;

export interface CleanReport {
  kind: ClientErrorKind;
  message: string;
  stack: string;
  screen: string;
  build: string;
  platform: string;
  at: number;
  count: number;
}

export interface ErrorParse {
  errors: CleanReport[];
  dropped: number;
  anon: string | null;
}

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** Kiểm một lô (đã JSON.parse). Sai khuôn cả lô thì trả câu lỗi; từng lỗi hỏng thì bỏ và đếm dropped. */
export function parseErrorBody(body: unknown, now: number): ErrorParse | string {
  if (!body || typeof body !== 'object') return 'Thân phải là đối tượng';
  const b = body as { errors?: unknown; anon?: unknown };
  if (!Array.isArray(b.errors)) return 'Thiếu errors';
  if (b.errors.length > onlineErrors.maxBatch) return `Tối đa ${onlineErrors.maxBatch} lỗi mỗi lô`;
  const anon = typeof b.anon === 'string' && ANON_RE.test(b.anon) ? b.anon : null;
  const errors: CleanReport[] = [];
  let dropped = 0;
  for (const raw of b.errors) {
    const e = raw as Partial<Record<keyof ClientErrorReport, unknown>> | null;
    if (!e || typeof e !== 'object' || !CLIENT_ERROR_KINDS.includes(e.kind as ClientErrorKind) || typeof e.message !== 'string') {
      dropped++;
      continue;
    }
    const message = cut(e.message.trim(), onlineErrors.maxMessage);
    if (!message) {
      dropped++;
      continue;
    }
    const at = typeof e.at === 'number' && Number.isFinite(e.at) ? e.at : now;
    const count = typeof e.count === 'number' && Number.isFinite(e.count) ? Math.min(MAX_REPORT_COUNT, Math.max(1, Math.floor(e.count))) : 1;
    errors.push({
      kind: e.kind as ClientErrorKind,
      message,
      stack: typeof e.stack === 'string' ? cut(e.stack, onlineErrors.maxStack) : '',
      screen: typeof e.screen === 'string' ? cut(e.screen, onlineErrors.maxScreen) : '',
      build: typeof e.build === 'string' && BUILD_RE.test(e.build) ? e.build : '',
      platform: PLATFORMS.includes(e.platform as (typeof PLATFORMS)[number]) ? (e.platform as string) : 'web',
      // Giờ máy client có thể lệch; lệch quá một ngày thì dùng giờ server.
      at: Math.abs(at - now) > 86_400_000 ? now : Math.floor(at),
      count
    });
  }
  return { errors, dropped, anon };
}

/** Chuẩn hóa message để gom: id hex dài, số thay bằng chữ giữ chỗ, gộp khoảng trắng. */
export function normalizeMessage(message: string): string {
  return message
    .replace(/\b[0-9a-f]{8,}\b/gi, 'H')
    .replace(/\d+/g, 'N')
    .replace(/\s+/g, ' ')
    .trim();
}

const FRAME_RE = /^at\s|@|\.(m?js|cjs|tsx?|jsx?)\b/;

/** Chuẩn hóa một dòng stack: bỏ origin, query, hash tên file build, số cột. */
export function normalizeFrame(line: string): string {
  return line
    .trim()
    .replace(/\b(?:https?|capacitor|file|ionic|blob:https?):\/\/[^/\s)]*/g, '')
    .replace(/\?[^:\s)]*/g, '')
    // Vite đặt tên chunk dạng index-B3xk9_aZ.js hoặc vendor.4f2a9c1b.js: bỏ phần hash.
    .replace(/([A-Za-z0-9_]+)[-.]([A-Za-z0-9_-]{8,})\.(m?js|css)\b/g, (m, name: string, hash: string, ext: string) =>
      /\d/.test(hash) || /[A-Z]/.test(hash) ? `${name}.${ext}` : m
    )
    .replace(/:(\d+):\d+(\)?)$/, ':$1$2');
}

/** Lấy vài khung đầu đã chuẩn hóa (bỏ dòng message đầu của stack V8). */
export function normalizeStack(stack: string, frames = onlineErrors.stackFrames): string[] {
  const out: string[] = [];
  for (const raw of stack.split('\n')) {
    const line = raw.trim();
    if (!line || !FRAME_RE.test(line)) continue;
    out.push(normalizeFrame(line));
    if (out.length >= frames) break;
  }
  return out;
}

/** Dấu vân tay 16 ký tự hex. */
export async function fingerprintOf(kind: ClientErrorKind, message: string, stack: string): Promise<string> {
  const key = [kind, normalizeMessage(message), ...normalizeStack(stack)].join('\n');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest).slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
}
