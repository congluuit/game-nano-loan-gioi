// Gọi API backend. Không có URL thì game chạy offline như trước (chỉ localStorage).
// URL lấy từ VITE_API_URL; bản dev cho đè bằng ?api=<url> (nhớ trong sessionStorage) để không phải sửa .env dùng chung.
// Route ở apps/api/src/index.ts, kiểu ở @nxt/core net.ts. createApi nhận fetch riêng để test dùng server giả.
import type { BoardResponse, BoardTeamResponse, CmdRequest, CmdResponse, StateResponse, WorldBossResponse } from '@nxt/core';
import type { BoardId } from '@nxt/data';
import { guestBody, setGuestClock } from './device';
import type { GuestBody } from './device';
import { noteRoleError, roleExempt, roleHeaders, roleRejectCode } from './role';

function resolveApiUrl(): string {
  const env = (import.meta.env.VITE_API_URL ?? '').trim();
  if (!import.meta.env.DEV || typeof location === 'undefined') return env;
  try {
    const q = new URLSearchParams(location.search).get('api');
    if (q !== null) sessionStorage.setItem('nxt-api', q);
    return (sessionStorage.getItem('nxt-api') ?? env).trim();
  } catch {
    return env;
  }
}

export const API_URL = resolveApiUrl().replace(/\/+$/, '');

/** Có backend để đồng bộ không. false là chế độ offline. */
export function apiEnabled(): boolean {
  return API_URL !== '';
}

export interface Session { token: string; expiresAt: number; playerId: string }

export interface ContentInfo { version: string; changed: boolean }

/** status 0 là lỗi mạng (không tới được server, hết giờ chờ), -1 là lỗi phía máy (không ký được).
 *  code, serverNow lấy từ thân lỗi của server (auth trả code "clock_skew", "replay" kèm serverNow). */
export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public serverNow?: number) {
    super(message);
  }
}

/** Lỗi đáng thử lại sau (mất mạng, server quá tải hoặc lỗi tạm). */
export function retryable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  return e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;
}

/** Server từ chối nhân vật đang chọn (403 role_invalid, role_blocked): không thử lại, về màn Chọn máy chủ. */
export function isRoleError(e: unknown): boolean {
  return e instanceof ApiError && roleRejectCode(e.status, e.code) !== null;
}

/**
 * Header phiên cho request vào game: Bearer của tài khoản kèm X-Role của nhân vật đang chọn. Route đăng nhập, danh
 * sách máy chủ, danh sách và tạo nhân vật không gửi X-Role (roleExempt).
 */
export function authHeaders(s: Pick<Session, 'token'>, path = ''): Record<string, string> {
  return { Authorization: `Bearer ${s.token}`, ...(roleExempt(path) ? {} : roleHeaders()) };
}

/** Ném ApiError từ phản hồi lỗi; 403 nhân vật bị từ chối thì báo store (role.ts noteRoleError). */
export function apiFailure(status: number, data: unknown): ApiError {
  const d = (data && typeof data === 'object' ? data : {}) as { error?: unknown; code?: unknown; serverNow?: unknown };
  const msg = typeof d.error === 'string' ? d.error : `HTTP ${status}`;
  const code = typeof d.code === 'string' ? d.code : undefined;
  noteRoleError(status, code, msg);
  return new ApiError(status, msg, code, typeof d.serverNow === 'number' ? d.serverNow : undefined);
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface ApiClient {
  guestLogin(body: GuestBody): Promise<Session>;
  refreshSession(s: Session): Promise<Session>;
  fetchState(s: Session): Promise<StateResponse>;
  sendCmd(s: Session, req: CmdRequest): Promise<CmdResponse>;
  fetchContentVersion(have: string): Promise<ContentInfo>;
  /** Bảng xếp hạng, đội người trong bảng, boss thế giới (kiểu ở @nxt/core net.ts). */
  fetchBoard(s: Session, board: BoardId): Promise<BoardResponse>;
  fetchBoardTeam(s: Session, board: BoardId, playerId: string): Promise<BoardTeamResponse>;
  fetchWorldBoss(s: Session): Promise<WorldBossResponse>;
}

const TIMEOUT_MS = 12000;

export function createApi(base: string, fetchFn: FetchFn = (i, r) => fetch(i, r)): ApiClient {
  async function call<T>(path: string, init: RequestInit & { session?: Session }): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.session) Object.assign(headers, authHeaders(init.session, path));
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
    let res: Response;
    try {
      res = await fetchFn(base + path, { method: init.method ?? 'GET', headers, body: init.body, signal: ctl?.signal });
    } catch (e) {
      throw new ApiError(0, e instanceof Error ? e.message : 'Lỗi mạng');
    } finally {
      if (timer) clearTimeout(timer);
    }
    let data: unknown = null;
    try { data = await res.json(); } catch { /* thân rỗng hoặc không phải JSON */ }
    if (!res.ok) throw apiFailure(res.status, data);
    if (data === null) throw new ApiError(res.status || 502, 'Server trả thân rỗng');
    return data as T;
  }

  return {
    guestLogin: body => call<Session>('/v1/auth/guest', { method: 'POST', body: JSON.stringify(body) }),
    refreshSession: s => call<Session>('/v1/auth/refresh', { method: 'POST', body: '{}', session: s }),
    fetchState: s => call<StateResponse>('/v1/state', { session: s }),
    sendCmd: (s, req) => call<CmdResponse>('/v1/cmd', { method: 'POST', body: JSON.stringify(req), session: s }),
    fetchBoard: (s, board) => call<BoardResponse>(`/v1/board/${board}`, { session: s }),
    fetchBoardTeam: (s, board, id) => call<BoardTeamResponse>(`/v1/board/${board}/team/${encodeURIComponent(id)}`, { session: s }),
    fetchWorldBoss: s => call<WorldBossResponse>('/v1/worldboss', { session: s }),
    fetchContentVersion: async have => {
      const r = await call<{ version?: unknown; changed?: unknown }>(`/v1/content?have=${encodeURIComponent(have)}`, {});
      return { version: typeof r.version === 'string' ? r.version : '', changed: r.changed === true };
    }
  };
}

/** Client mặc định theo API_URL (dùng ở sync.ts). */
export const api: ApiClient = createApi(API_URL);

function storage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** Đăng nhập khách bằng khóa thiết bị (device.ts). Server báo lệch giờ hoặc chữ ký trùng thì ký lại theo giờ server, một lần. */
export async function guestLogin(client: ApiClient = api, store: Storage | null = storage()): Promise<Session> {
  const sign = async () => {
    try { return await guestBody(store); } catch (e) { throw new ApiError(-1, e instanceof Error ? e.message : 'Không ký được'); }
  };
  try {
    return await client.guestLogin(await sign());
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || (e.code !== 'clock_skew' && e.code !== 'replay') || e.serverNow === undefined) throw e;
    setGuestClock(e.serverNow);
    return client.guestLogin(await sign());
  }
}

export const refreshSession = (s: Session): Promise<Session> => api.refreshSession(s);
export const fetchState = (s: Session): Promise<StateResponse> => api.fetchState(s);
export const sendCmd = (s: Session, req: CmdRequest): Promise<CmdResponse> => api.sendCmd(s, req);
export const fetchContentVersion = (have: string): Promise<ContentInfo> => api.fetchContentVersion(have);
