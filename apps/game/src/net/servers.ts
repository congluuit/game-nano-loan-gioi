// Máy chủ và nhân vật phía game. Hợp đồng ở @nxt/core net-servers.ts.
//   GET  /v1/servers            công khai                 -> ServersResponse
//   GET  /v1/roles              Bearer, không X-Role      -> RolesResponse
//   POST /v1/roles {serverId}   Bearer, không X-Role      -> CreateRoleResponse (lỗi { error, code }: server_full, server_closed, role_exists)
//   GET  /v1/roles/name?name=   Bearer, X-Role            -> RoleNameCheckResponse
// Nhân vật đang chọn lưu ở role.ts ('nxt-role'); store.ts enterRole đổi save máy và hàng đợi theo nhân vật rồi startSync.
// Game có máy chủ khi có API_URL. Bản dev chạy được màn Chọn máy chủ không cần API bằng ?mockservers=<kịch bản> (nhớ trong
// sessionStorage, mockservers=0 tắt): 1 hay new (tài khoản chưa có nhân vật), roles (có nhân vật cũ ở Alpha và một nhân vật ở S1),
// down (Alpha bảo trì). Dữ liệu giả không gọi server; enterRole chỉ đổi save máy (không startSync).
import type {
  CreateRoleResponse, RoleInfo, RoleNameCheckResponse, RolesResponse, ServerCrowd, ServerErrorCode, ServerInfo, ServersResponse
} from '@nxt/core';
import { ALPHA_SERVER_ID, roleNameKey } from '@nxt/core';
import { API_URL, ApiError, apiEnabled, apiFailure, authHeaders } from './api';
import type { Session } from './api';
import { activateRoles, currentRole, setCurrentRole } from './role';
import type { StoredRole } from './role';
import { currentSession } from './sync';
import { t } from '../i18n';

export type { RoleInfo, ServerCrowd, ServerInfo };

const TIMEOUT_MS = 12000;
const MOCK_KEY = 'nxt-mockservers';
const MOCK_STATE_KEY = 'nxt-mockservers-state';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// Gọi server

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface ServersApi {
  listServers(): Promise<ServersView>;
  listRoles(s: Session): Promise<RolesView>;
  createRole(s: Session, serverId: string): Promise<CreateRoleView>;
  checkName(s: Session, name: string): Promise<RoleNameCheckResponse>;
}

/** Client route máy chủ; fetchFn riêng để test dùng server giả. */
export function createServersApi(base: string, fetchFn: FetchFn = (i, r) => fetch(i, r)): ServersApi {
  async function call<T>(path: string, init: { method?: string; body?: unknown; session?: Session } = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (init.session) Object.assign(headers, authHeaders(init.session, path));
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
    let res: Response;
    try {
      res = await fetchFn(base + path, {
        method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), signal: ctl?.signal
      });
    } catch (e) {
      throw new ApiError(0, e instanceof Error ? e.message : 'Lỗi mạng');
    } finally {
      if (timer) clearTimeout(timer);
    }
    let data: unknown = null;
    try { data = await res.json(); } catch { /* thân rỗng */ }
    if (!res.ok) throw apiFailure(res.status, data);
    if (data === null) throw new ApiError(res.status || 502, 'Server trả thân rỗng');
    return data as T;
  }
  return {
    listServers: async () => normServers(await call<unknown>('/v1/servers')),
    listRoles: async s => normRoles(await call<unknown>('/v1/roles', { session: s })),
    createRole: async (s, serverId) => {
      const r = await call<CreateRoleResponse>('/v1/roles', { method: 'POST', body: { serverId }, session: s });
      const role = normRole(r?.role);
      if (!role) throw new ApiError(502, 'Server trả nhân vật sai');
      return { role, skipTutorial: r.skipTutorial === true };
    },
    checkName: async (s, name) => {
      const r = await call<Partial<RoleNameCheckResponse>>(`/v1/roles/name?name=${encodeURIComponent(name)}`, { session: s });
      return { name: typeof r.name === 'string' ? r.name : name, available: r.available === true };
    }
  };
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
const num = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : d);

const CROWDS: readonly ServerCrowd[] = ['free', 'busy', 'full', 'maintenance', 'soon'];

/** urOpenAt (UR mở theo tuổi máy chủ) đi kèm máy chủ hay nhân vật khi api-servers gửi; thiếu thì không có. */
function urOpenAtOf(x: Record<string, unknown>): number | undefined {
  return typeof x.urOpenAt === 'number' && Number.isFinite(x.urOpenAt) ? x.urOpenAt : undefined;
}

export type ServerView = ServerInfo & { urOpenAt?: number };
export type RoleView = RoleInfo & { urOpenAt?: number };
export type ServersView = Omit<ServersResponse, 'servers'> & { servers: ServerView[] };
export type RolesView = Omit<RolesResponse, 'roles'> & { roles: RoleView[] };
export type CreateRoleView = Omit<CreateRoleResponse, 'role'> & { role: RoleView };

export function normServers(raw: unknown): ServersView {
  const r = isObj(raw) ? raw : {};
  const list = Array.isArray(r.servers) ? r.servers : [];
  const servers: ServerView[] = [];
  for (const x of list) {
    if (!isObj(x) || typeof x.id !== 'string' || !x.id) continue;
    const crowd = CROWDS.includes(x.crowd as ServerCrowd) ? (x.crowd as ServerCrowd) : 'free';
    const ur = urOpenAtOf(x);
    servers.push({
      id: x.id, name: str(x.name, x.id), status: (str(x.status, 'open') as ServerInfo['status']), crowd, openAt: num(x.openAt),
      isNew: x.isNew === true, recommended: x.recommended === true, beta: x.beta === true, ...(ur !== undefined ? { urOpenAt: ur } : {})
    });
  }
  return { servers, recommended: str(r.recommended), serverNow: num(r.serverNow, Date.now()) };
}

function normRole(x: unknown): RoleView | null {
  if (!isObj(x) || typeof x.roleId !== 'string' || !x.roleId || typeof x.serverId !== 'string') return null;
  const ur = urOpenAtOf(x);
  return {
    roleId: x.roleId, serverId: x.serverId, serverName: str(x.serverName, x.serverId), name: str(x.name), stage: num(x.stage),
    power: num(x.power), lastSeenAt: num(x.lastSeenAt), createdAt: num(x.createdAt), ...(ur !== undefined ? { urOpenAt: ur } : {})
  };
}

export function normRoles(raw: unknown): RolesView {
  const r = isObj(raw) ? raw : {};
  const roles = (Array.isArray(r.roles) ? r.roles : []).map(normRole).filter((x): x is RoleView => x !== null);
  return { roles, legalVersion: num(r.legalVersion) };
}

// Dữ liệu giả (bản dev)

type MockScenario = 'new' | 'roles' | 'down';

function ss(): Storage | null {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; }
}
function sget(k: string): string | null {
  try { return ss()?.getItem(k) ?? null; } catch { return null; }
}
function sput(k: string, v: string | null): void {
  try { if (v === null) ss()?.removeItem(k); else ss()?.setItem(k, v); } catch { /* bị chặn */ }
}

function resolveMock(): MockScenario | null {
  if (!import.meta.env.DEV || typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search).get('mockservers');
  if (q !== null) {
    if (q === '0' || q === '') { sput(MOCK_KEY, null); sput(MOCK_STATE_KEY, null); return null; }
    const sc: MockScenario = q === 'roles' || q === 'down' ? q : 'new';
    if (sget(MOCK_KEY) !== sc) sput(MOCK_STATE_KEY, null);
    sput(MOCK_KEY, sc);
  }
  const v = sget(MOCK_KEY);
  return v === 'new' || v === 'roles' || v === 'down' ? v : null;
}

const mock = resolveMock();

/** Màn Chọn máy chủ đang chạy dữ liệu giả (?mockservers). */
export function serversMock(): boolean {
  return mock !== null;
}

/** Game có máy chủ: có API_URL hoặc dữ liệu giả. false thì bỏ qua màn Chọn máy chủ, chạy như bản offline cũ. */
export function serverMode(): boolean {
  return apiEnabled() || mock !== null;
}

// Bật khóa lưu và header theo nhân vật ngay lúc nạp (store.ts import module này trước khi dựng persist).
activateRoles(serverMode());

/** Id tài khoản giả: nhân vật cũ ở Alpha có roleId trùng id này (dùng lại save máy không hậu tố). */
const MOCK_USER = 'mock_user';
const MOCK_TAKEN = ['Lữ Bố Đi Chợ', 'Tào Tháo Ngủ Gật', 'Chí Phèo Mê Gacha'];

interface MockState { roles: RoleView[] }

function mockServers(now: number): ServersView {
  const down = mock === 'down';
  const servers: ServerView[] = [
    { id: 's3', name: 'S3 Lạc Việt', status: 'soon', crowd: 'soon', openAt: now + 2 * HOUR + 14 * 60_000, isNew: true, recommended: false, beta: false },
    { id: 's2', name: 'S2 Đào Viên', status: 'open', crowd: 'free', openAt: now - 3 * DAY, isNew: true, recommended: true, beta: false, urOpenAt: now + 25 * DAY },
    { id: 's1', name: 'S1 Thiên Thư', status: 'full', crowd: 'full', openAt: now - 30 * DAY, isNew: false, recommended: false, beta: false, urOpenAt: now - 2 * DAY },
    { id: 's0', name: 'S0 Lương Sơn', status: 'open', crowd: 'busy', openAt: now - 60 * DAY, isNew: false, recommended: false, beta: false, urOpenAt: 0 },
    {
      id: ALPHA_SERVER_ID, name: 'Alpha Test', status: down ? 'maintenance' : 'open', crowd: down ? 'maintenance' : 'busy',
      openAt: 0, isNew: false, recommended: false, beta: true, urOpenAt: 0
    }
  ];
  return { servers, recommended: 's2', serverNow: now };
}

function mockState(): MockState {
  const raw = sget(MOCK_STATE_KEY);
  if (raw) {
    try { const s = JSON.parse(raw) as MockState; if (Array.isArray(s.roles)) return s; } catch { /* làm lại */ }
  }
  const now = Date.now();
  const st: MockState = {
    roles: mock === 'roles' || mock === 'down' ? [
      { roleId: MOCK_USER, serverId: ALPHA_SERVER_ID, serverName: 'Alpha Test', name: 'Thánh Trận', stage: 47, power: 18350, lastSeenAt: now - 3 * HOUR, createdAt: now - 20 * DAY, urOpenAt: 0 },
      { roleId: 'r_mock_s1', serverId: 's1', serverName: 'S1 Thiên Thư', name: 'Lữ Bố Treo Máy', stage: 12, power: 4210, lastSeenAt: now - 2 * DAY, createdAt: now - 6 * DAY, urOpenAt: now - 2 * DAY }
    ] : []
  };
  sput(MOCK_STATE_KEY, JSON.stringify(st));
  return st;
}

const mockWait = (ms = 300) => new Promise<void>(r => setTimeout(r, ms));

const mockApi: ServersApi = {
  listServers: async () => { await mockWait(); return mockServers(Date.now()); },
  listRoles: async () => { await mockWait(); return { roles: mockState().roles, legalVersion: 0 }; },
  createRole: async (_s, serverId) => {
    await mockWait(450);
    const st = mockState();
    const srv = mockServers(Date.now()).servers.find(x => x.id === serverId);
    if (!srv) throw new ApiError(404, 'Không có máy chủ này', 'server_unknown');
    if (st.roles.some(r => r.serverId === serverId)) throw new ApiError(409, 'Đã có nhân vật ở máy chủ này', 'role_exists');
    if (srv.crowd === 'full') throw new ApiError(409, 'Máy chủ đã đầy', 'server_full');
    if (srv.status !== 'open') throw new ApiError(403, 'Máy chủ chưa mở', 'server_closed');
    const now = Date.now();
    const role: RoleView = {
      roleId: `r_mock_${serverId}`, serverId, serverName: srv.name, name: '', stage: 0, power: 0, lastSeenAt: now, createdAt: now,
      ...(srv.urOpenAt !== undefined ? { urOpenAt: srv.urOpenAt } : {})
    };
    const skip = st.roles.length > 0;
    sput(MOCK_STATE_KEY, JSON.stringify({ roles: [...st.roles, role] } satisfies MockState));
    return { role, skipTutorial: skip };
  },
  checkName: async (_s, name) => {
    await mockWait(150);
    const k = roleNameKey(name);
    return { name, available: !MOCK_TAKEN.some(t => roleNameKey(t) === k) };
  }
};

const MOCK_SESSION: Session = { token: 'mock', expiresAt: Number.MAX_SAFE_INTEGER, playerId: MOCK_USER };

// Dùng trong app

const realApi = createServersApi(API_URL);
const client = (): ServersApi => (mock ? mockApi : realApi);

async function session(): Promise<Session> {
  if (mock) return MOCK_SESSION;
  const s = await currentSession();
  if (!s) throw new ApiError(online() ? 503 : 0, 'Chưa đăng nhập được máy chủ');
  return s;
}

function online(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function fetchServers(): Promise<ServersView> {
  return client().listServers();
}

export async function fetchRoles(): Promise<RolesView> {
  return client().listRoles(await session());
}

export async function createRole(serverId: string): Promise<CreateRoleView> {
  return client().createRole(await session(), serverId);
}

/** Tên còn trống trong cụm của nhân vật đang chơi không. Bản không máy chủ luôn trống. */
export async function checkRoleName(name: string): Promise<RoleNameCheckResponse> {
  if (!serverMode()) return { name, available: true };
  return client().checkName(await session(), name);
}

/** Id tài khoản đang đăng nhập (session.playerId), để nhận ra nhân vật cũ roleId = userId. */
export async function accountUserId(): Promise<string | undefined> {
  if (mock) return MOCK_USER;
  try { return (await currentSession())?.playerId; } catch { return undefined; }
}

/**
 * Bản ghi nhân vật để lưu ở 'nxt-role'. first: nhân vật tạo sớm nhất của tài khoản (hay nhân vật cũ roleId = userId) mới được
 * chuyển save máy lên server.
 */
export function storedRoleOf(role: RoleView, all: readonly RoleView[], userId: string | undefined, server?: ServerView): StoredRole {
  const oldest = [...all, role].reduce((a, b) => (b.createdAt < a.createdAt ? b : a), role);
  const first = role.roleId === userId || oldest.roleId === role.roleId;
  const ur = role.urOpenAt ?? server?.urOpenAt;
  return {
    roleId: role.roleId, serverId: role.serverId, serverName: role.serverName || server?.name || role.serverId,
    ...(userId ? { userId } : {}), ...(first ? { first: true } : {}), ...(ur !== undefined ? { urOpenAt: ur } : {}),
    ...(server?.beta ? { beta: true } : {})
  };
}

/** Nhân vật lần trước (màn chào hiện "Máy chủ: <tên>"). Bản không máy chủ là null. */
export function lastRole(): StoredRole | null {
  return serverMode() ? currentRole() : null;
}

/** Quên nhân vật đang chọn (đổi tài khoản, server báo nhân vật không còn). */
export function forgetRole(): void {
  setCurrentRole(null);
}

// Báo lỗi

/** Câu báo theo mã lỗi (servers.errors.<code> ở packages/data/src/text/servers.vi.json); name là tên máy chủ nếu biết. */
export function serverCodeText(code: ServerErrorCode | 'maintenance' | 'soon' | 'network' | 'unknown', name = ''): string {
  return t(`servers.errors.${code}`, { name: name || 'này' });
}

const KNOWN_CODES: readonly string[] = [
  'bad_request', 'unauthorized', 'server_unknown', 'server_full', 'server_closed', 'role_exists', 'role_invalid', 'role_blocked', 'name_taken'
];

/** Câu báo cho lỗi gọi route máy chủ, nhân vật. */
export function serverErrorText(e: unknown, name = ''): string {
  if (!online()) return serverCodeText('network');
  if (e instanceof ApiError) {
    if (e.code && KNOWN_CODES.includes(e.code)) return serverCodeText(e.code as ServerErrorCode, name);
    if (e.status === 0 || e.status >= 500 || e.status === 404 || e.status === 501) return serverCodeText('network');
    if (e.status === 401) return serverCodeText('unauthorized');
    return e.message || serverCodeText('unknown');
  }
  return serverCodeText('unknown');
}

/** Lời báo chờ màn Chọn máy chủ hiện (server từ chối nhân vật giữa chừng). Đọc một lần. */
let pendingNotice: string | null = null;
export function setServerNotice(msg: string | null): void { pendingNotice = msg; }
export function takeServerNotice(): string | null { const m = pendingNotice; pendingNotice = null; return m; }

/** sessionStorage: vừa đổi sang nhân vật khác và tải lại trang (store.ts enterRole), màn chào tự vào nhân vật đó. */
const ENTER_ROLE_KEY = 'nxt-enter-role';
export function setEnterOnLoad(): void { sput(ENTER_ROLE_KEY, '1'); }
export function takeEnterOnLoad(): boolean {
  const v = sget(ENTER_ROLE_KEY) !== null;
  sput(ENTER_ROLE_KEY, null);
  return v;
}

// Tên

/**
 * Gợi ý tên ngẫu nhiên còn trống: thử tối đa tries tên do gen sinh, hỏi check từng tên (bỏ tên trùng nhau). Hỏi lỗi (mất mạng)
 * thì trả tên đang thử (server kiểm lại lúc đặt). Hết lượt mà tên nào cũng có người dùng thì trả null.
 */
export async function suggestFreeName(gen: () => string, check: (name: string) => Promise<boolean>, tries = 5): Promise<string | null> {
  const tried = new Set<string>();
  for (let i = 0; i < tries * 3 && tried.size < tries; i++) {
    const n = gen();
    const k = roleNameKey(n);
    if (tried.has(k)) continue;
    tried.add(k);
    try {
      if (await check(n)) return n;
    } catch {
      return n;
    }
  }
  return null;
}

/** Thời gian còn lại tới lúc mở: "2 giờ 14 phút", "3 ngày 5 giờ", "45 giây" (servers.soon.*). */
export function countdownText(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return t('servers.soon.days', { d, h });
  if (h > 0) return t('servers.soon.hours', { h, m });
  if (m > 0) return t('servers.soon.minutes', { m, s });
  return t('servers.soon.seconds', { s });
}

/** Lần chơi cuối: "Vừa chơi", "3 giờ trước", "2 ngày trước" (servers.mine.lastSeen.*). */
export function agoText(at: number, now: number): string {
  if (!at) return '';
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return t('servers.mine.lastSeen.now');
  if (s < 3600) return t('servers.mine.lastSeen.minutes', { n: Math.floor(s / 60) });
  if (s < 86400) return t('servers.mine.lastSeen.hours', { n: Math.floor(s / 3600) });
  return t('servers.mine.lastSeen.days', { n: Math.floor(s / 86400) });
}
