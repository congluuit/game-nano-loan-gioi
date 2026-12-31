// Gọi route tài khoản và OAuth. Hợp đồng ở @nxt/core net-account.ts.
// Liên kết và đăng nhập trên thiết bị mới đi bằng chuyển trang: startOAuth gọi /v1/auth/oauth/start (returnTo là trang hiện tại),
// nhớ { provider, mode } ở sessionStorage rồi mở url của provider. Provider quay về trang game kèm ?oauth=<ticket> (hoặc
// ?oauth_error=). handleOAuthReturn (gọi một lần lúc mở app, trước hoặc song song startSync) xóa tham số khỏi URL,
// gọi /v1/auth/oauth/finish rồi để kết quả cho màn Tài khoản đọc bằng takeOAuthOutcome (trả về khác null thì store mở màn
// 'account'). Kết quả:
//   linked    gắn thêm provider vào tài khoản đang chơi (phiên giữ nguyên hoặc server cấp token mới).
//   switched  đăng nhập tài khoản khác: thay phiên rồi tải lại trang (sync đăng nhập bằng phiên mới, lấy state server).
//   conflict  provider đã gắn với người chơi khác: màn hỏi đổi sang tài khoản đó (switchToConflict) hay giữ máy này.
//   error     lỗi provider hoặc server.
// Đổi phiên (switched, đăng xuất): game chưa có lối thay phiên của Syncer đang chạy nên làm bằng cách ghi phiên mới vào
// localStorage "nxt-session", bỏ hàng đợi lệnh và save máy (thuộc tài khoản cũ, không được gửi hay chuyển lên tài khoản mới),
// rồi tải lại trang. Đăng xuất còn xóa khóa thiết bị (bản ghi IndexedDB nxt-auth, localStorage nxt-device) nên lần đăng nhập
// khách kế tiếp là tài khoản khách mới.
// Vỏ native (Capacitor): returnTo là NATIVE_OAUTH_RETURN (nxt://open/account) vì trang game là https://localhost hay
// capacitor://localhost, trình duyệt ngoài không quay về được. Trang provider mở ở trình duyệt hệ thống (Capacitor tự đưa điều
// hướng ra tên miền lạ sang trình duyệt ngoài), link quay về vào platform/app-native.ts, app tải lại trang kèm ?oauth= rồi
// handleOAuthReturn chạy như trên web. { provider, mode } nhớ ở localStorage thay vì sessionStorage vì Android có thể dừng
// tiến trình app trong lúc người chơi ở trình duyệt.
// Bản dev: ?mockaccount=<kịch bản> chạy toàn bộ màn bằng dữ liệu giả trong sessionStorage, không gọi server, không xóa gì
// (để chụp màn khi server chưa xong). Kịch bản: 1 hoặc guest (khách), linked (đã gắn Google), conflict (liên kết sẽ trùng),
// deleting (đang chờ xóa). ?mockaccount=0 tắt.
import type {
  AccountResponse, AuthFinishResponse, AuthProvider, LinkedProvider, OAuthErrorCode, OAuthFinishBody, OAuthStartBody, PasswordAuthResponse,
  PasswordBody, PasswordErrorCode
} from '@nxt/core';
import { ACCOUNT_DELETE_CONFIRM, normalizeUsername } from '@nxt/core';
import { Capacitor } from '@capacitor/core';
import { onlineAccount } from '@nxt/data';
import { API_URL, ApiError, apiEnabled, authHeaders, guestLogin } from './api';
import type { Session } from './api';
import { currentSession, LINKED_KEY, QUEUE_KEY, SESSION_KEY, markLinked, resumeSync } from './sync';
import { roleScopedKey, setCurrentRole } from './role';

export type { AccountResponse, AuthProvider, LinkedProvider };

export const PROVIDERS: AuthProvider[] = ['google', 'apple', 'zalo'];
export const PROVIDER_NAME: Record<AuthProvider, string> = { google: 'Google', apple: 'Apple', zalo: 'Zalo' };

/** Chữ người chơi phải gõ để xóa tài khoản (so sau khi bỏ dấu, viết hoa). Server nhận { confirm: ACCOUNT_DELETE_CONFIRM }. */
export const DELETE_WORD = 'XÓA';

const SAVE_KEY = 'nxt-save';
const PENDING_KEY = 'nxt-oauth-pending';
const NOTE_KEY = 'nxt-oauth-note';
const MOCK_KEY = 'nxt-mockaccount';
const MOCK_STATE_KEY = 'nxt-mockaccount-state';
const TIMEOUT_MS = 12000;
const DAY = 86_400_000;

export const NEED_ONLINE = 'Việc này cần kết nối mạng. Kiểm tra mạng rồi thử lại nhé.';

// Bộ nhớ

function ss(): Storage | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
}
function ls(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}
function get(st: Storage | null, k: string): string | null {
  try { return st?.getItem(k) ?? null; } catch { return null; }
}
function put(st: Storage | null, k: string, v: string): void {
  try { st?.setItem(k, v); } catch { /* bị chặn */ }
}
function del(st: Storage | null, k: string): void {
  try { st?.removeItem(k); } catch { /* bị chặn */ }
}
function readJson<T>(st: Storage | null, k: string): T | null {
  const raw = get(st, k);
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}

// Dữ liệu giả

type MockScenario = 'guest' | 'linked' | 'conflict' | 'deleting';

function resolveMock(): MockScenario | null {
  if (!import.meta.env.DEV || typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search).get('mockaccount');
  if (q !== null) {
    if (q === '0' || q === '') { del(ss(), MOCK_KEY); del(ss(), MOCK_STATE_KEY); return null; }
    const sc: MockScenario = q === 'linked' || q === 'conflict' || q === 'deleting' ? q : 'guest';
    if (get(ss(), MOCK_KEY) !== sc) del(ss(), MOCK_STATE_KEY);
    put(ss(), MOCK_KEY, sc);
  }
  const v = get(ss(), MOCK_KEY);
  return v === 'guest' || v === 'linked' || v === 'conflict' || v === 'deleting' ? v : null;
}

const mock = resolveMock();

/** Đang chạy dữ liệu giả (?mockaccount). */
export function accountMock(): boolean {
  return mock !== null;
}

function mockFresh(sc: MockScenario): AccountResponse {
  const now = Date.now();
  const google: LinkedProvider = { provider: 'google', email: 'thanhtran@example.com', name: 'Thánh Trận', linkedAt: now - 12 * DAY };
  return {
    playerId: 'mock_player_7f3a',
    isGuest: sc === 'guest' || sc === 'conflict',
    providers: sc === 'linked' || sc === 'deleting' ? [google] : [],
    createdAt: now - 40 * DAY,
    deleteAt: sc === 'deleting' ? now + 5 * DAY + 7 * 3600_000 : null,
    imported: true,
    serverNow: now
  };
}

function mockState(): AccountResponse {
  const s = readJson<AccountResponse>(ss(), MOCK_STATE_KEY);
  if (s && typeof s.playerId === 'string') return { ...s, serverNow: Date.now() };
  const f = mockFresh(mock ?? 'guest');
  put(ss(), MOCK_STATE_KEY, JSON.stringify(f));
  return f;
}

function mockSave(a: AccountResponse): AccountResponse {
  put(ss(), MOCK_STATE_KEY, JSON.stringify(a));
  return { ...a, serverNow: Date.now() };
}

const mockWait = (ms = 350) => new Promise<void>(r => setTimeout(r, ms));

// Gọi server

async function call<T>(path: string, init: { method?: string; body?: unknown; session?: Session | null } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.session) Object.assign(headers, authHeaders(init.session, path));
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: ctl?.signal
    });
  } catch (e) {
    throw new ApiError(0, e instanceof Error ? e.message : 'Lỗi mạng');
  } finally {
    if (timer) clearTimeout(timer);
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* thân rỗng */ }
  if (!res.ok) {
    const d = (data && typeof data === 'object' ? data : {}) as { error?: unknown; code?: unknown };
    throw new ApiError(res.status, typeof d.error === 'string' ? d.error : `HTTP ${res.status}`, typeof d.code === 'string' ? d.code : undefined);
  }
  if (data === null) throw new ApiError(res.status || 502, 'Server trả thân rỗng');
  return data as T;
}

async function session(): Promise<Session> {
  const s = await currentSession();
  if (!s) throw new ApiError(online() ? 503 : 0, 'Chưa đăng nhập được máy chủ');
  return s;
}

/** Có backend (hoặc dữ liệu giả) để làm việc tài khoản không. */
export function accountAvailable(): boolean {
  return mock !== null || apiEnabled();
}

/** Trình duyệt báo có mạng. */
export function online(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Câu báo lỗi cho người chơi. */
export function accountError(e: unknown): string {
  if (!online()) return NEED_ONLINE;
  if (e instanceof ApiError) {
    if (e.status === 0) return 'Không kết nối được máy chủ. Thử lại sau ít giây nhé.';
    const byCode = e.code ? CODE_TEXT[e.code as OAuthErrorCode] : undefined;
    if (byCode) return byCode;
    if (e.status === 501) return 'Máy chủ chưa mở tính năng này.';
    if (e.status === 429) return 'Bấm hơi nhanh, chờ chút rồi thử lại.';
    if (e.status >= 500) return 'Máy chủ đang trục trặc, thử lại sau nhé.';
    return e.message;
  }
  return e instanceof Error ? e.message : 'Có lỗi lạ, thử lại sau nhé.';
}

/** Câu báo theo OAuthErrorCode (@nxt/core net-account.ts), dùng cho ?oauth_error= và lỗi JSON của route auth. */
const CODE_TEXT: Partial<Record<OAuthErrorCode, string>> = {
  denied: 'Đã hủy đăng nhập. Muốn liên kết thì bấm lại nhé.',
  bad_state: 'Phiên đăng nhập quá hạn, bấm lại lần nữa nhé.',
  bad_ticket: 'Phiên đăng nhập quá hạn, bấm lại lần nữa nhé.',
  provider_disabled: 'Cách đăng nhập này đang tạm tắt.',
  not_linked: 'Tài khoản này chưa gắn với người chơi nào. Liên kết ở máy cũ trước rồi đăng nhập ở đây nhé.',
  provider_taken: 'Người chơi này đã gắn một tài khoản khác cùng loại. Gỡ cái cũ trước rồi gắn lại.',
  last_login: 'Đây là cách đăng nhập cuối cùng, gỡ đi là không vào lại được nên không gỡ được.',
  unauthorized: 'Phiên chơi hết hạn, mở lại game rồi thử nhé.'
};

/** Provider server đang bật. */
export async function fetchProviders(): Promise<AuthProvider[]> {
  if (mock) { await mockWait(150); return [...PROVIDERS]; }
  const r = await call<{ providers?: unknown }>('/v1/auth/providers');
  const list = Array.isArray(r.providers) ? r.providers : [];
  return PROVIDERS.filter(p => list.includes(p));
}

export async function loadAccount(): Promise<AccountResponse> {
  if (mock) { await mockWait(); return mockState(); }
  const r = await call<AccountResponse>('/v1/account', { session: await session() });
  markLinked(Array.isArray(r.providers) && r.providers.length > 0);
  return r;
}

export async function unlinkProvider(provider: AuthProvider): Promise<LinkedProvider[]> {
  if (mock) {
    await mockWait();
    const a = mockState();
    const providers = a.providers.filter(p => p.provider !== provider);
    mockSave({ ...a, providers, isGuest: providers.length === 0 });
    return providers;
  }
  const r = await call<{ providers: LinkedProvider[] }>('/v1/auth/unlink', { body: { provider }, session: await session() });
  return r.providers;
}

/** Bỏ dấu, viết hoa, bỏ khoảng trắng thừa để so chữ xác nhận. */
export function normalizeWord(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function deleteWordOk(typed: string): boolean {
  return normalizeWord(typed) === normalizeWord(DELETE_WORD);
}

export async function requestDelete(): Promise<AccountResponse> {
  if (mock) {
    await mockWait();
    return mockSave({ ...mockState(), deleteAt: Date.now() + onlineAccount.deleteDays * DAY });
  }
  return call<AccountResponse>('/v1/account/delete', { body: { confirm: ACCOUNT_DELETE_CONFIRM }, session: await session() });
}

export async function cancelDelete(): Promise<AccountResponse> {
  if (mock) { await mockWait(); return mockSave({ ...mockState(), deleteAt: null }); }
  return call<AccountResponse>('/v1/account/delete/cancel', { body: {}, session: await session() });
}

/** Số ngày chờ trước khi xóa thật (online/account.json). */
export function deleteDays(): number {
  return onlineAccount.deleteDays;
}

// Đổi phiên

/** Bỏ dấu vết tài khoản cũ ở máy (hàng đợi lệnh, save) rồi tải lại trang. session null là để sync đăng nhập khách. */
function restartWith(s: Session | null, linked = false): void {
  const st = ls();
  if (s) put(st, SESSION_KEY, JSON.stringify({ token: s.token, expiresAt: s.expiresAt, playerId: s.playerId }));
  else del(st, SESSION_KEY);
  // Đổi sang tài khoản qua provider là tài khoản đã liên kết; về khách (đăng xuất) thì bỏ dấu.
  markLinked(linked);
  // Hàng đợi, save của nhân vật đang chọn (khóa hậu tố) và chính nhân vật thuộc tài khoản cũ: bỏ, chọn lại máy chủ.
  del(st, roleScopedKey(QUEUE_KEY, st));
  del(st, roleScopedKey(SAVE_KEY, st));
  setCurrentRole(null, st);
  del(st, QUEUE_KEY);
  del(st, SAVE_KEY);
  if (typeof location !== 'undefined') location.reload();
}

/** Xóa khóa thiết bị: lần đăng nhập khách sau sinh khóa mới, thành tài khoản khách mới. */
async function forgetDevice(): Promise<void> {
  del(ls(), 'nxt-device');
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>(resolve => {
    try {
      const req = indexedDB.open('nxt-auth', 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('device')) req.result.createObjectStore('device'); };
      req.onerror = () => resolve();
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction('device', 'readwrite');
          tx.objectStore('device').delete('current');
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => { db.close(); resolve(); };
        } catch { db.close(); resolve(); }
      };
    } catch { resolve(); }
  });
}

/** Đăng xuất: hủy phiên ở server, quên khóa thiết bị, về tài khoản khách mới. */
export async function logout(): Promise<void> {
  if (mock) { await mockWait(); mockSave(mockFresh('guest')); return; }
  const s = await session();
  const out = s.playerId;
  try { await call('/v1/auth/logout', { body: {}, session: s }); } catch (e) {
    // Phiên đã hết hạn thì coi như đã đăng xuất; lỗi mạng thì báo, không xóa gì.
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
  }
  // Đăng nhập khách lại bằng khóa máy này: server trả tài khoản khách ban đầu của máy. Nếu đó chính là tài khoản vừa đăng xuất
  // (máy gốc đã liên kết) thì quên khóa để thành khách mới; khác thì dùng luôn (máy mới về lại khách cũ của nó).
  del(ls(), SESSION_KEY);
  let g: Session | null = null;
  try { g = await guestLogin(); } catch { g = null; }
  if (!g || g.playerId === out) {
    await forgetDevice();
    restartWith(null);
  } else {
    restartWith(g);
  }
}

// OAuth

interface Pending { provider: AuthProvider; mode: OAuthStartBody['mode']; at: number }

export type OAuthOutcome =
  | { kind: 'linked'; provider: AuthProvider; providers: LinkedProvider[] }
  | { kind: 'switched'; provider: AuthProvider }
  | { kind: 'conflict'; provider: AuthProvider; conflict: NonNullable<AuthFinishResponse['conflict']>; ticket: string; at: number }
  | { kind: 'error'; message: string };

let outcome: OAuthOutcome | null = null;
const listeners = new Set<() => void>();

function setOutcome(o: OAuthOutcome | null): void {
  outcome = o;
  for (const fn of listeners) fn();
}

/** Lấy kết quả OAuth chờ hiện (một lần). */
export function takeOAuthOutcome(): OAuthOutcome | null {
  const o = outcome;
  outcome = null;
  return o;
}

export function onOAuthOutcome(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** returnTo của OAuth trong vỏ native: scheme riêng (AndroidManifest, Info.plist), server cho phép ở auth/oauth/routes.ts. */
export const NATIVE_OAUTH_RETURN = 'nxt://open/account';
/** Pending quá chừng này thì bỏ (state OAuth ở server sống 10 phút). */
const PENDING_MS = 15 * 60_000;

function isNative(): boolean {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}

/** Trang quay về sau OAuth: native là NATIVE_OAUTH_RETURN, web là trang hiện tại bỏ tham số oauth. */
export function oauthReturnTo(native = isNative()): string {
  return native ? NATIVE_OAUTH_RETURN : cleanUrl();
}

/** Nơi nhớ { provider, mode } trong lúc ở trang provider. */
function pendingStore(): Storage | null {
  return isNative() ? ls() : ss();
}

function takePending(): Pending | null {
  const st = pendingStore();
  const p = readJson<Pending>(st, PENDING_KEY);
  del(st, PENDING_KEY);
  return p && Date.now() - p.at < PENDING_MS ? p : null;
}

/** Trang hiện tại bỏ tham số oauth (returnTo trên web). */
function cleanUrl(): string {
  const u = new URL(location.href);
  u.searchParams.delete('oauth');
  u.searchParams.delete('oauth_error');
  return u.toString();
}

/**
 * Mở OAuth bằng chuyển trang. mode link gắn provider vào tài khoản đang chơi, login đăng nhập tài khoản đã liên kết.
 * Trả về khi không mở được (lỗi), còn thành công thì trang đã chuyển đi.
 */
export async function startOAuth(provider: AuthProvider, mode: OAuthStartBody['mode']): Promise<void> {
  const pending: Pending = { provider, mode, at: Date.now() };
  put(pendingStore(), PENDING_KEY, JSON.stringify(pending));
  if (mock) {
    await mockWait(250);
    const u = new URL(cleanUrl());
    u.searchParams.set('oauth', `mock-${provider}-${mode}`);
    location.assign(u.toString());
    return;
  }
  const s = mode === 'link' ? await session() : await currentSession();
  const body: OAuthStartBody = { provider, mode, returnTo: oauthReturnTo() };
  const r = await call<{ url?: unknown }>('/v1/auth/oauth/start', { body, session: s });
  if (typeof r.url !== 'string' || !/^https?:\/\//.test(r.url)) throw new ApiError(502, 'Server trả đường dẫn đăng nhập sai');
  // Native: url của provider là tên miền lạ nên Capacitor mở bằng trình duyệt hệ thống, WebView giữ nguyên trang game
  // (Google chặn đăng nhập trong WebView). Web: chuyển trang như cũ.
  location.assign(r.url);
}

function mockFinish(provider: AuthProvider, mode: Pending['mode']): OAuthOutcome {
  const a = mockState();
  if (mode === 'link' && mock === 'conflict') {
    return { kind: 'conflict', provider, conflict: { playerId: 'mock_other_19c2', name: 'Tào Tháo Đi Chợ', stage: 87 }, ticket: 'mock', at: Date.now() };
  }
  const lp: LinkedProvider = {
    provider,
    email: provider === 'zalo' ? undefined : `thanhtran.${provider}@example.com`,
    name: provider === 'zalo' ? 'Thánh Trận Zalo' : 'Thánh Trận',
    linkedAt: Date.now()
  };
  if (mode === 'login') {
    mockSave({ ...mockFresh('linked'), providers: [lp] });
    return { kind: 'switched', provider };
  }
  const providers = [...a.providers.filter(p => p.provider !== provider), lp];
  mockSave({ ...a, providers, isGuest: false });
  return { kind: 'linked', provider, providers };
}

/**
 * App gọi một lần lúc mở app. Có ?oauth=<ticket> hoặc ?oauth_error= thì xóa khỏi URL, hoàn tất đăng nhập rồi trả kết quả
 * (store nên mở màn 'account' khi khác null). Đăng nhập tài khoản khác thì thay phiên và tải lại trang, kết quả hiện sau khi tải.
 */
export function handleOAuthReturn(): Promise<OAuthOutcome | null> {
  returning ??= oauthReturn();
  return returning;
}

let returning: Promise<OAuthOutcome | null> | null = null;

async function oauthReturn(): Promise<OAuthOutcome | null> {
  if (typeof location === 'undefined') return null;
  // Sau khi tải lại vì đổi tài khoản: báo đã đăng nhập.
  const note = readJson<OAuthOutcome>(ss(), NOTE_KEY);
  if (note) {
    del(ss(), NOTE_KEY);
    setOutcome(note);
    return note;
  }
  const q = new URLSearchParams(location.search);
  const ticket = q.get('oauth');
  const err = q.get('oauth_error');
  if (ticket === null && err === null) return null;
  try { history.replaceState(history.state, '', cleanUrl()); } catch { /* không đổi được URL: kệ */ }
  const pending = takePending();
  const provider: AuthProvider = pending && PROVIDERS.includes(pending.provider) ? pending.provider : 'google';
  const mode = pending?.mode ?? 'link';
  let o: OAuthOutcome;
  if (err !== null || !ticket) {
    o = { kind: 'error', message: oauthErrorText(err ?? '') };
  } else if (mock) {
    o = mockFinish(provider, mode);
  } else {
    try {
      const s = await currentSession();
      const r = await call<AuthFinishResponse>('/v1/auth/oauth/finish', { body: { ticket } satisfies OAuthFinishBody, session: s });
      if (r.conflict) {
        o = { kind: 'conflict', provider, conflict: r.conflict, ticket, at: Date.now() };
      } else if (r.switched || (s && r.playerId !== s.playerId)) {
        put(ss(), NOTE_KEY, JSON.stringify({ kind: 'switched', provider } satisfies OAuthOutcome));
        restartWith({ token: r.token, expiresAt: r.expiresAt, playerId: r.playerId }, true);
        return null;
      } else {
        if (r.token && r.token !== s?.token) put(ls(), SESSION_KEY, JSON.stringify({ token: r.token, expiresAt: r.expiresAt, playerId: r.playerId }));
        o = { kind: 'linked', provider, providers: r.providers ?? [] };
        markLinked((r.providers ?? []).length > 0);
        resumeSync();
      }
    } catch (e) {
      o = { kind: 'error', message: accountError(e) };
    }
  }
  setOutcome(o);
  return o;
}

function oauthErrorText(code: string): string {
  return CODE_TEXT[code as OAuthErrorCode] ?? 'Đăng nhập không thành, thử lại sau nhé.';
}

/** Ticket của lần finish trả conflict còn dùng được để đổi sang tài khoản kia trong chừng này (server giữ 2 phút). */
const SWITCH_MS = 110_000;

/** Hộp thoại trùng tài khoản: chọn đổi sang tài khoản đã liên kết kia. Tải lại trang khi xong. */
export async function switchToConflict(o: Extract<OAuthOutcome, { kind: 'conflict' }>): Promise<void> {
  if (mock) {
    await mockWait();
    mockSave({ ...mockFresh('linked'), playerId: o.conflict.playerId });
    setOutcome({ kind: 'switched', provider: o.provider });
    return;
  }
  // Finish lại cùng ticket với switch true (trong 2 phút) để nhận phiên của tài khoản kia; quá hạn thì đăng nhập lại bằng provider.
  if (Date.now() - o.at < SWITCH_MS) {
    try {
      const r = await call<AuthFinishResponse>('/v1/auth/oauth/finish', {
        body: { ticket: o.ticket, switch: true } satisfies OAuthFinishBody, session: await currentSession()
      });
      put(ss(), NOTE_KEY, JSON.stringify({ kind: 'switched', provider: o.provider } satisfies OAuthOutcome));
      restartWith({ token: r.token, expiresAt: r.expiresAt, playerId: r.playerId }, true);
      return;
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'bad_ticket') throw e;
    }
  }
  await startOAuth(o.provider, 'login');
}

// Màn chào: chọn cách vào game
// Lần đầu chạm màn chào hiện bảng chọn (app/components/account/LoginPanel.tsx): đăng nhập tên tài khoản và mật khẩu, đăng ký,
// Google, hoặc Chơi ngay bằng tài khoản khách của máy (sync đã đăng nhập khách sẵn lúc mở app). Chọn xong ghi CHOICE_KEY để
// lần sau chạm là vào thẳng. Đã liên kết (LINKED_KEY) cũng coi như đã chọn.

const CHOICE_KEY = 'nxt-login-choice';
/** sessionStorage: vừa đăng nhập và tải lại trang, màn chào tự vào game. */
const ENTER_KEY = 'nxt-enter-after-login';
/** localStorage (sống qua trang Google và qua vỏ native): bấm Google từ bảng ở màn chào, lúc quay về thì vào Nhà thay vì màn Tài khoản. */
const FROM_TITLE_KEY = 'nxt-login-from-title';

/** Chạm màn chào có cần hỏi cách vào game không. */
export function loginNeeded(): boolean {
  if (!accountAvailable()) return false;
  if (mock) return get(ss(), CHOICE_KEY) === null;
  return get(ls(), CHOICE_KEY) === null && get(ls(), LINKED_KEY) !== '1';
}

export function setLoginChoice(choice: 'guest' | 'account'): void {
  put(mock ? ss() : ls(), CHOICE_KEY, choice);
}

/** Một lần sau khi tải lại vì đổi tài khoản: true thì màn chào vào game luôn. */
export function takeEnterAfterLogin(): boolean {
  const v = get(ss(), ENTER_KEY) !== null;
  del(ss(), ENTER_KEY);
  return v;
}

/** Bấm Google ở màn chào: ghi dấu rồi mở OAuth login. */
export async function startOAuthFromTitle(provider: AuthProvider): Promise<void> {
  put(ls(), FROM_TITLE_KEY, String(Date.now()));
  try {
    await startOAuth(provider, 'login');
  } catch (e) {
    del(ls(), FROM_TITLE_KEY);
    throw e;
  }
}

let titleError: string | null = null;

/** Lỗi Google khi quay về màn chào: store.ts ghi, màn chào mở lại bảng kèm lỗi (đọc một lần). */
export function setTitleLoginError(msg: string): void { titleError = msg; }
export function takeTitleLoginError(): string | null { const m = titleError; titleError = null; return m; }

/** Kết quả OAuth có phải từ bảng ở màn chào không (đọc một lần, dấu quá 15 phút thì bỏ). */
export function takeOAuthFromTitle(): boolean {
  const at = Number(get(ls(), FROM_TITLE_KEY) ?? 0);
  del(ls(), FROM_TITLE_KEY);
  return at > 0 && Date.now() - at < PENDING_MS;
}

/** Câu báo theo PasswordErrorCode. Lỗi luật tên, mật khẩu thì server đã ghi rõ trong error. */
const PASSWORD_TEXT: Partial<Record<PasswordErrorCode, string>> = {
  username_taken: 'Tên tài khoản này đã có người dùng, chọn tên khác nhé.',
  bad_credentials: 'Sai tên tài khoản hoặc mật khẩu.'
};

export function passwordErrorText(e: unknown): string {
  if (e instanceof ApiError && e.code && PASSWORD_TEXT[e.code as PasswordErrorCode]) return PASSWORD_TEXT[e.code as PasswordErrorCode]!;
  return accountError(e);
}

const MOCK_USERS_KEY = 'nxt-mockaccount-users';

async function mockPassword(kind: 'login' | 'register', username: string, password: string): Promise<PasswordAuthResponse> {
  await mockWait();
  const users = readJson<Record<string, string>>(ss(), MOCK_USERS_KEY) ?? { demo: 'demo123' };
  if (kind === 'register') {
    if (users[username]) throw new ApiError(409, 'Tên tài khoản đã có người dùng', 'username_taken');
    users[username] = password;
    put(ss(), MOCK_USERS_KEY, JSON.stringify(users));
    mockSave({ ...mockState(), isGuest: false });
    return { token: 'mock-token-000000', expiresAt: Date.now() + 30 * DAY, playerId: mockState().playerId, username, switched: false };
  }
  if (users[username] !== password) throw new ApiError(401, 'Sai tên tài khoản hoặc mật khẩu', 'bad_credentials');
  return { token: 'mock-token-000000', expiresAt: Date.now() + 30 * DAY, playerId: mockState().playerId, username, switched: false };
}

/**
 * Đăng nhập hoặc đăng ký bằng tên tài khoản và mật khẩu. Trả 'stay' khi vẫn là tài khoản đang chơi (khách vừa đặt tên, hoặc
 * đăng nhập đúng người đang chơi): màn chào vào game luôn. Đổi sang tài khoản khác thì thay phiên và tải lại trang (không trả về).
 */
export async function passwordAuth(kind: 'login' | 'register', username: string, password: string): Promise<'stay'> {
  const body: PasswordBody = { username: normalizeUsername(username), password };
  let r: PasswordAuthResponse;
  if (mock) {
    r = await mockPassword(kind, body.username, password);
  } else {
    const s = await currentSession();
    r = await call<PasswordAuthResponse>(`/v1/auth/password/${kind}`, { body, session: s });
  }
  setLoginChoice('account');
  if (r.switched) {
    put(ss(), ENTER_KEY, '1');
    restartWith({ token: r.token, expiresAt: r.expiresAt, playerId: r.playerId }, true);
    return new Promise<'stay'>(() => undefined);
  }
  if (!mock) {
    put(ls(), SESSION_KEY, JSON.stringify({ token: r.token, expiresAt: r.expiresAt, playerId: r.playerId }));
    markLinked(true);
    // Đang dừng đồng bộ vì phiên hết hạn: có phiên mới thì gửi tiếp hàng đợi.
    resumeSync();
  }
  return 'stay';
}
