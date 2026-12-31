// Chuyển save local lên server một lần. Hợp đồng ImportBody, ImportResponse ở
// @nxt/core net-account.ts, server ở apps/api routes/import.ts.
// Vấn đề: lúc mở app có backend, net/sync.ts lấy state server làm nguồn thật và thay state store (zustand persist ghi lại
// 'nxt-save'), nên save máy từ trước khi có server mất ngay lần kết nối đầu. Cách giữ:
//   - Lúc nạp module (trước khi store gọi startSync), có backend mà chưa chuyển xong thì chụp nguyên 'nxt-save' sang
//     IMPORT_SAVE_KEY. Bản chụp sống tới khi server trả lời dứt khoát, nên mất mạng giữa chừng thì lần mở sau gửi lại đúng save cũ.
//   - maybeImportLocal() phải được gọi và chờ xong TRƯỚC startSync: nó gửi bản chụp, server (nếu nhận) thay state; rồi startSync
//     tải state đã chuyển. Lỗi mạng hay server tạm lỗi thì tự thử lại (backoff 1 giây nhân đôi tới 30 giây, có mạng lại thì thử
//     ngay) chứ không trả về, để sync không kịp đè save. Trong lúc chờ, game vẫn chơi được: lệnh vào hàng đợi lạc quan của sync,
//     tới lúc startSync thì chạy lại trên state đã chuyển rồi gửi. Riêng server trả lỗi 5 lần, hay chưa có route (404, 405, 501
//     của bản deploy cũ), thì trả null giữ bản chụp để sync vẫn chạy; lần mở sau thử lại.
//   - Chỉ gửi khi save máy có tiến độ (checkImport của core nhận, tức đã qua ít nhất một ải); server tự từ chối nếu tài khoản đã
//     chuyển hoặc đã có tiến độ. Có câu trả lời dứt khoát (ok, already_imported, server_has_progress, invalid, too_large) thì ghi
//     IMPORT_DONE_KEY và xóa bản chụp, không gửi lại nữa.
// Kết quả trả về để App hiện thông báo (importMessage). null là không có gì để báo (offline, đã xong từ trước, save trống).
import { checkImport, defaultContent } from '@nxt/core';
import type { ImportBody, ImportResponse } from '@nxt/core';
import { onlineAccount } from '@nxt/data';
import { API_URL, apiEnabled, authHeaders, guestLogin } from './api';
import type { Session } from './api';
import { SESSION_KEY, currentSession } from './sync';

/** Save của store (zustand persist, store.ts). */
export const SAVE_KEY = 'nxt-save';
/** Bản chụp save máy chờ chuyển: { json, at }. */
export const IMPORT_SAVE_KEY = 'nxt-import-save';
/** Đã xong: { at, code, flags }. Có khóa này thì không chụp, không gửi nữa. */
export const IMPORT_DONE_KEY = 'nxt-import-done';

const BACKOFF_MIN = 1000;
const BACKOFF_MAX = 30000;
const TIMEOUT_MS = 20000;
/** Server trả lỗi (không phải mất mạng) chừng này lần thì thôi thử trong lần mở app này. */
const SERVER_TRIES = 5;
/** Server chưa có route chuyển save (bản deploy cũ, stub 501): thôi ngay. */
const MISSING_ROUTE: readonly number[] = [404, 405, 501];

type ImportFail = Extract<ImportResponse, { ok: false }>;
const FINAL_CODES: readonly ImportFail['code'][] = ['already_imported', 'server_has_progress', 'invalid', 'too_large'];

/** Lỗi tạm (mạng, 5xx, 429): thử lại sau. */
export class TempError extends Error {
  constructor(message: string, readonly status = 0) { super(message); }
}

export interface ImportDeps {
  enabled: () => boolean;
  storage: Storage | null;
  /** Phiên hiện tại (đăng nhập khách nếu chưa có); null khi chưa lấy được (coi như lỗi tạm). */
  session: () => Promise<Session | null>;
  /** Đăng nhập lại khi server báo 401. */
  relogin: () => Promise<Session>;
  /** Gửi POST /v1/account/import. Trả ImportResponse khi server trả lời dứt khoát, ném TempError khi nên thử lại. */
  post: (s: Session, body: ImportBody) => Promise<ImportResponse>;
  now: () => number;
  /** Chờ trước lần thử lại (test thay bằng chờ 0). */
  wait: (ms: number) => Promise<void>;
  /** Số lần thử tối đa; mặc định không giới hạn (chờ tới khi có mạng). */
  maxTries?: number;
}

function read(st: Storage | null, k: string): string | null {
  try { return st?.getItem(k) ?? null; } catch { return null; }
}
function write(st: Storage | null, k: string, v: string): void {
  try { st?.setItem(k, v); } catch { /* đầy hoặc bị chặn */ }
}
function remove(st: Storage | null, k: string): void {
  try { st?.removeItem(k); } catch { /* như trên */ }
}

/** Chụp 'nxt-save' sang IMPORT_SAVE_KEY nếu chưa chuyển xong và chưa có bản chụp. Trả true nếu có bản chụp sau khi gọi. */
export function snapshotLocalSave(st: Storage | null, now: number): boolean {
  if (read(st, IMPORT_DONE_KEY) !== null) return false;
  if (read(st, IMPORT_SAVE_KEY) !== null) return true;
  const json = read(st, SAVE_KEY);
  if (json === null) return false;
  write(st, IMPORT_SAVE_KEY, JSON.stringify({ json, at: now }));
  return read(st, IMPORT_SAVE_KEY) !== null;
}

function finish(st: Storage | null, now: number, res: ImportResponse): ImportResponse {
  write(st, IMPORT_DONE_KEY, JSON.stringify({ at: now, code: res.ok ? 'ok' : res.code, flags: res.ok ? res.flags : [] }));
  remove(st, IMPORT_SAVE_KEY);
  return res;
}

/** Bản chụp chờ gửi: save đã đọc (JSON) và lúc chụp; hỏng thì null. */
function pending(st: Storage | null): { save: unknown; json: string; savedAt: number } | null {
  const raw = read(st, IMPORT_SAVE_KEY);
  if (raw === null) return null;
  try {
    const p = JSON.parse(raw) as { json?: unknown; at?: unknown };
    if (typeof p.json !== 'string') return null;
    return { save: JSON.parse(p.json) as unknown, json: p.json, savedAt: typeof p.at === 'number' ? p.at : 0 };
  } catch {
    return null;
  }
}

/** Gửi save máy lên một lần nếu cần. Xem chú thích đầu file về thứ tự gọi với startSync. */
export async function runImport(deps: ImportDeps): Promise<ImportResponse | null> {
  const st = deps.storage;
  if (!deps.enabled() || read(st, IMPORT_DONE_KEY) !== null) return null;
  snapshotLocalSave(st, deps.now());
  const p = pending(st);
  if (!p) {
    // Không có save máy (người chơi mới) hay bản chụp hỏng: không còn gì để chuyển.
    finish(st, deps.now(), { ok: false, error: 'Không có save máy', code: 'invalid' });
    return null;
  }
  // Kiểm ở máy trước: save trống (chưa qua ải nào) hay rác thì không gửi, không báo.
  if (!checkImport(p.save, defaultContent(), deps.now()).ok) {
    finish(st, deps.now(), { ok: false, error: 'Save máy không có tiến độ', code: 'invalid' });
    return null;
  }
  const bytes = new TextEncoder().encode(p.json).length + 64;
  if (bytes > onlineAccount.import.maxBytes) {
    return finish(st, deps.now(), { ok: false, error: 'Save máy quá lớn để chuyển', code: 'too_large' });
  }

  const body: ImportBody = { save: p.save, savedAt: p.savedAt || deps.now() };
  let attempt = 0;
  let serverErrors = 0;
  let relogged = false;
  for (;;) {
    attempt++;
    try {
      const s = await deps.session();
      if (!s) throw new TempError('Chưa đăng nhập được');
      let res: ImportResponse;
      try {
        res = await deps.post(s, body);
      } catch (e) {
        if (!(e instanceof TempError) || e.status !== 401 || relogged) throw e;
        relogged = true;
        res = await deps.post(await deps.relogin(), body);
      }
      if (res.ok || FINAL_CODES.includes(res.code)) return finish(st, deps.now(), res);
      throw new TempError(res.error);
    } catch (e) {
      // Mất mạng thì chờ mãi (sync cũng không kết nối được nên không đè save). Server chưa có route (bản cũ) hay lỗi kéo dài
      // thì thôi, giữ bản chụp cho lần mở sau, để sync vẫn chạy được.
      const status = e instanceof TempError ? e.status : 0;
      if (MISSING_ROUTE.includes(status)) return null;
      if (status !== 0 && ++serverErrors >= SERVER_TRIES) return null;
      if (deps.maxTries !== undefined && attempt >= deps.maxTries) return null;
      await deps.wait(Math.min(BACKOFF_MAX, BACKOFF_MIN * 2 ** (attempt - 1)));
    }
  }
}

/** POST thật qua fetch. Trả lời có code dứt khoát (kể cả 4xx) là ImportResponse; mạng, 5xx, 401, thân lạ là TempError. */
export async function postImport(s: Session, body: ImportBody, base = API_URL, fetchFn: typeof fetch = (i, r) => fetch(i, r)): Promise<ImportResponse> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  let res: Response;
  try {
    res = await fetchFn(`${base}/v1/account/import`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...authHeaders(s, '/v1/account/import') },
      body: JSON.stringify(body),
      signal: ctl?.signal
    });
  } catch (e) {
    throw new TempError(e instanceof Error ? e.message : 'Lỗi mạng');
  } finally {
    if (timer) clearTimeout(timer);
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* thân rỗng */ }
  const d = (data && typeof data === 'object' ? data : {}) as Partial<ImportResponse> & { code?: unknown; error?: unknown; flags?: unknown; hash?: unknown };
  if (res.ok && d.ok === true) return { ok: true, flags: Array.isArray(d.flags) ? d.flags.filter((f): f is string => typeof f === 'string') : [], hash: typeof d.hash === 'string' ? d.hash : '' };
  if (d.ok === false && FINAL_CODES.includes(d.code as ImportFail['code'])) {
    return { ok: false, error: typeof d.error === 'string' ? d.error : `HTTP ${res.status}`, code: d.code as ImportFail['code'] };
  }
  throw new TempError(typeof d.error === 'string' ? d.error : `HTTP ${res.status}`, res.status);
}

/** Câu báo cho người chơi sau khi chuyển (App hiện bằng toast hay popup). */
export function importMessage(res: ImportResponse): string {
  if (res.ok) {
    return res.flags.some(f => f.startsWith('cap:'))
      ? 'Đã chuyển tiến độ trên máy lên tài khoản. Vài chỗ vượt mức hợp lý theo ải đã qua nên được chỉnh lại.'
      : 'Đã chuyển tiến độ trên máy lên tài khoản. Từ giờ chơi máy nào cũng giữ.';
  }
  switch (res.code) {
    case 'already_imported': return 'Tài khoản này đã nhận save từ máy khác rồi, giữ tiến độ trên máy chủ.';
    case 'server_has_progress': return 'Tài khoản đã có tiến độ trên máy chủ nên giữ tiến độ đó, save cũ trên máy không chuyển.';
    case 'too_large': return 'Save trên máy quá lớn nên không chuyển được, giữ tiến độ trên máy chủ.';
    default: return 'Save trên máy bị hỏng nên không chuyển được, giữ tiến độ trên máy chủ.';
  }
}

function appStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** Chờ ms hoặc tới khi trình duyệt báo có mạng lại. */
function waitOnline(ms: number): Promise<void> {
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(t);
      if (typeof window !== 'undefined') window.removeEventListener('online', done);
      resolve();
    };
    const t = setTimeout(done, ms);
    if (typeof window !== 'undefined') window.addEventListener('online', done);
  });
}

async function relogin(): Promise<Session> {
  const s = await guestLogin();
  write(appStorage(), SESSION_KEY, JSON.stringify({ token: s.token, expiresAt: s.expiresAt, playerId: s.playerId }));
  return s;
}

// Chụp ngay lúc nạp module, trước khi startSync kịp thay state store.
if (apiEnabled()) snapshotLocalSave(appStorage(), Date.now());

let running: Promise<ImportResponse | null> | null = null;

/**
 * Gọi một lần lúc mở app, chờ xong rồi mới startSync. Offline (không có API_URL), đã chuyển, hay save máy trống thì trả null ngay.
 * Gọi nhiều lần trả cùng một lời hứa.
 */
export function maybeImportLocal(): Promise<ImportResponse | null> {
  running ??= runImport({
    enabled: apiEnabled,
    storage: appStorage(),
    session: currentSession,
    relogin,
    post: (s, b) => postImport(s, b),
    now: () => Date.now(),
    wait: waitOnline
  });
  return running;
}

/** Bản dev: xóa dấu đã chuyển để thử lại (bản chụp chụp lại từ 'nxt-save' hiện tại ở lần gọi sau). */
export function resetImportMark(): void {
  const st = appStorage();
  remove(st, IMPORT_DONE_KEY);
  remove(st, IMPORT_SAVE_KEY);
  running = null;
}
