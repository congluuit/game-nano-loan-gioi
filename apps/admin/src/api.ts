// Gọi /v1/admin/*. Hợp đồng route và kiểu ở @nxt/core net-admin.ts.
// Địa chỉ API: ?api=<url> (lưu sessionStorage) > VITE_API_URL lúc build > cùng origin. Cùng origin trên Pages thì Pages Function
// functions/v1/admin/[[path]].ts chuyển tiếp sang API kèm header Cf-Access-Jwt-Assertion do Cloudflare Access gắn; dev thì Vite proxy
// /v1 sang API local (vite.config.ts).
// Đăng nhập: sau Access thì không cần gì (GET /v1/admin/me trả email). Dev, staging chưa có Access: nhập ADMIN_DEV_TOKEN, lưu
// sessionStorage, gửi header X-Admin-Token.
// ?mock=1: dùng API giả trong trình duyệt (mock.ts) để chụp màn khi route chưa xong.

import type {
  AdminChatMuteBody,
  AdminChatPage,
  AdminChatReport,
  AdminVirtualActionBody,
  AdminVirtualActionResponse,
  AdminVirtualCheckResponse,
  AdminVirtualCreateBody,
  AdminVirtualCreateResponse,
  AdminVirtualDeleteResponse,
  AdminVirtualListResponse,
  VirtualConfig
} from '@nxt/core';
import type {
  AdminServerCheckBody,
  AdminServerCloseBody,
  AdminServerMergeBody,
  AdminServerRow,
  AdminServerWipeBody,
  MergePreview,
  ServerOpJob,
  ServerOpsResponse
} from '@nxt/core';
import { currentServer } from './servers';

const TOKEN_KEY = 'nxt-admin-token';
const API_KEY = 'nxt-admin-api';
const MOCK_KEY = 'nxt-admin-mock';

function readSession(key: string): string {
  try {
    return sessionStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeSession(key: string, value: string): void {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    /* trình duyệt chặn lưu trữ thì chỉ giữ trong bộ nhớ */
  }
}

// Đọc tham số URL một lần lúc nạp trang.
const params = new URLSearchParams(location.search);
const apiParam = params.get('api');
if (apiParam !== null) writeSession(API_KEY, apiParam.replace(/\/+$/, ''));
const mockParam = params.get('mock');
if (mockParam !== null) writeSession(MOCK_KEY, mockParam === '0' ? '' : '1');

let memToken = readSession(TOKEN_KEY);

/** Gốc API không có dấu / cuối; rỗng là cùng origin. */
export function apiBase(): string {
  return readSession(API_KEY) || String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
}

export function apiLabel(): string {
  if (mockMode()) return 'API giả (mock)';
  return apiBase() || `${location.origin} (cùng origin)`;
}

export function mockMode(): boolean {
  return readSession(MOCK_KEY) === '1';
}

export function devToken(): string {
  return memToken;
}

export function setDevToken(token: string): void {
  memToken = token.trim();
  writeSession(TOKEN_KEY, memToken);
}

/** Lỗi gọi API. status 0 là không tới được máy chủ. */
export class AdminApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly path: string
  ) {
    super(message);
  }

  /** Route chưa có (api-admin-routes chưa viết xong, máy chủ trả 501 hay 404 "Không có route này", hoặc trang HTML). */
  get notReady(): boolean {
    return this.status === 501 || (this.status === 404 && /route|HTML/i.test(this.message));
  }

  get unauthorized(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

/** Câu lỗi đọc được cho người dùng. */
export function errorText(e: unknown): string {
  if (e instanceof AdminApiError) {
    if (e.status === 0) return `Không gọi được ${e.path}: ${e.message}. Kiểm tra địa chỉ API và CORS (ADMIN_ORIGINS).`;
    if (e.notReady) return `Route ${e.path} chưa có trên máy chủ (HTTP ${e.status}: ${e.message}).`;
    if (e.unauthorized) return `Không có quyền (HTTP ${e.status}: ${e.message}).`;
    return `HTTP ${e.status}: ${e.message}`;
  }
  return e instanceof Error ? e.message : String(e);
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** Đường GET không gắn bộ chọn máy chủ (sổ máy chủ, người đăng nhập). */
const NO_SERVER = /^\/v1\/admin\/(servers|me)(\/|\?|$)/;

/**
 * Đường ghi cũng nhận server= (chat: xóa tin, Hệ Thống theo cụm của máy chủ đang chọn, người ảo nói chỉ chọn người ảo của máy chủ
 * đang chọn; Beta: cờ của máy chủ đang chọn).
 */
const WRITE_SERVER = /^\/v1\/admin\/(chat\/(system|world|recruit|say)|beta)(\/|\?|$)/;

/**
 * Gắn query server=<id> của bộ chọn máy chủ vào GET /v1/admin/* (route không lọc được thì bỏ qua tham số) và vài đường
 * ghi theo cụm (WRITE_SERVER).
 */
function withServer(method: Method, path: string): string {
  const server = currentServer();
  if (!server || !path.startsWith('/v1/admin/') || NO_SERVER.test(path) || /[?&]server=/.test(path)) return path;
  if (method !== 'GET' && !WRITE_SERVER.test(path)) return path;
  return `${path}${path.includes('?') ? '&' : '?'}server=${encodeURIComponent(server)}`;
}

async function request<T>(method: Method, rawPath: string, body?: unknown): Promise<T> {
  const path = withServer(method, rawPath);
  if (mockMode()) {
    const { mockRequest } = await import('./mock');
    return mockRequest<T>(method, path, body);
  }
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (memToken) headers['x-admin-token'] = memToken;
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      // Cùng origin trên Pages: trình duyệt gửi cookie CF_Authorization để Access cho qua.
      credentials: apiBase() ? 'omit' : 'same-origin'
    });
  } catch (e) {
    throw new AdminApiError(0, e instanceof Error ? e.message : String(e), path);
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : text.trim().startsWith('<')
          ? 'máy chủ trả trang HTML thay vì JSON'
          : text.slice(0, 200) || res.statusText;
    throw new AdminApiError(res.status, msg, path);
  }
  if (data === null && text) throw new AdminApiError(res.status, 'máy chủ trả trang HTML thay vì JSON', path);
  return data as T;
}

export function adminGet<T>(path: string): Promise<T> {
  return request<T>('GET', path);
}

export function adminPost<T>(path: string, body: unknown = {}): Promise<T> {
  return request<T>('POST', path, body);
}

export function adminPut<T>(path: string, body: unknown): Promise<T> {
  return request<T>('PUT', path, body);
}

export function adminDelete<T>(path: string): Promise<T> {
  return request<T>('DELETE', path);
}

// Người chơi ảo (hợp đồng ở @nxt/core net-virtual.ts)

const VIRTUAL = '/v1/admin/virtual';
const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const virtualApi = {
  list: (f: { batch?: string; q?: string } = {}) => adminGet<AdminVirtualListResponse>(`${VIRTUAL}${qs(f)}`),
  create: (b: AdminVirtualCreateBody) => adminPost<AdminVirtualCreateResponse>(VIRTUAL, b),
  action: (b: AdminVirtualActionBody) => adminPost<AdminVirtualActionResponse>(`${VIRTUAL}/action`, b),
  config: (c: VirtualConfig) => adminPut<VirtualConfig>(`${VIRTUAL}/config`, c),
  remove: (f: { batch?: string; id?: string } = {}) => adminDelete<AdminVirtualDeleteResponse>(`${VIRTUAL}${qs(f)}`),
  check: () => adminGet<AdminVirtualCheckResponse>(`${VIRTUAL}/check`)
};

// Chat thế giới (hợp đồng ở @nxt/core net-chat.ts)

const CHAT = '/v1/admin/chat';

export type AdminChatView = 'world' | 'recruit';

export const chatApi = {
  /** Tin mới nhất của kênh và phòng; before (mốc at, ms) lấy trang tin cũ hơn. */
  page: (channel: AdminChatView, room: number, before?: number) =>
    adminGet<AdminChatPage>(`${CHAT}${qs({ channel, room: String(room), before: before ? String(before) : undefined })}`),
  remove: (channel: string, id: string, room?: number) =>
    adminDelete<{ ok: true }>(`${CHAT}/${encodeURIComponent(channel)}/${encodeURIComponent(id)}${qs({ room: room ? String(room) : undefined })}`),
  /** minutes 0 là gỡ cấm. */
  mute: (b: AdminChatMuteBody) => adminPost<{ ok: true; until: number }>(`${CHAT}/mute`, b),
  reports: () => adminGet<AdminChatReport[]>(`${CHAT}/reports`),
  system: (text: string) => adminPost<{ ok: true }>(`${CHAT}/system`, { text })
};

// Việc máy chủ: gộp, đóng, xóa sạch, Dò rác (hợp đồng ở @nxt/core net-server-ops.ts)

const SERVER_OPS = '/v1/admin/server-ops';
const SERVER_ROWS = '/v1/admin/servers';
const enc = encodeURIComponent;

/** ?mock=1: mock.ts chỉ chuyển /servers sang mockServers.ts, nên GET /server-ops gọi thẳng mock việc nền ở đó. */
async function opsGet<T>(path: string): Promise<T> {
  if (mockMode()) {
    const { mockServerOps } = await import('./mockServers');
    return mockServerOps<T>(path);
  }
  return adminGet<T>(path);
}

export const serverOpsApi = {
  /** Việc đang chạy và các việc gần đây (mới trước). */
  list: () => opsGet<ServerOpsResponse>(SERVER_OPS),
  get: (jobId: string) => opsGet<ServerOpJob>(`${SERVER_OPS}/${enc(jobId)}`),
  wipe: (id: string, b: AdminServerWipeBody) => adminPost<ServerOpJob>(`${SERVER_ROWS}/${enc(id)}/wipe`, b),
  check: (id: string, b: AdminServerCheckBody = {}) => adminPost<ServerOpJob>(`${SERVER_ROWS}/${enc(id)}/check`, b),
  close: (id: string, b: AdminServerCloseBody) => adminPost<AdminServerRow>(`${SERVER_ROWS}/${enc(id)}/close`, b),
  mergePreview: (from: string, into: string) => adminGet<MergePreview>(`${SERVER_ROWS}/merge-preview${qs({ from, into })}`),
  merge: (b: AdminServerMergeBody) => adminPost<ServerOpJob>(`${SERVER_ROWS}/merge`, b)
};
