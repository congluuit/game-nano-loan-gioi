// Gọi route bang. Hợp đồng ở @nxt/core net-guild.ts (đầu file ghi đủ route).
// Mọi hàm trả GuildResult: ok kèm dữ liệu, hoặc lỗi kèm cờ net (mất mạng, offline) để màn hiện "cần kết nối" và nút Thử lại.
// Lệnh tốn tài nguyên của người chơi (đóng góp, xin và cho mảnh, cửa hàng bang, Boss Bang, kỹ năng bang) không ở đây: đi qua
// store.dispatchAsync. LoadGuildRank đọc bảng xếp hạng bang của cụm.
// Chat: openGuildChat lấy vé bằng POST /v1/guild/chat/ticket rồi mở WebSocket theo GuildChatTicket.url (giao thức
// GuildChatClientMsg, GuildChatServerMsg), ping mỗi 25 giây, rớt thì tự nối lại với vé mới (chờ 1, 2, 4, 8, 15 giây).
// Bản dev có `?mockguild=1` thì mọi hàm dùng dữ liệu giả trong bộ nhớ (không gọi mạng), chat là socket giả có người nói vu vơ,
// để chụp màn khi server chưa có. Dữ liệu giả dựng tất định theo tên.
import type {
  GuildApplicant, GuildChatClientMsg, GuildChatMessage, GuildChatServerMsg, GuildChatTicket, GuildCreateBody, GuildInfo,
  GuildListResponse, GuildMember, GuildRankResponse, GuildMeResponse, GuildPublicResponse, GuildRenameResponse, GuildRole, GuildSettingsBody, GuildShardRequest, GuildSummary
} from '@nxt/core';
import { bossOfDay, content, guildData, guildText, onlineGuildChat, stickerById, stickerFallback } from '@nxt/data';
import { hashSeed } from '@nxt/sim';
import { API_URL, ApiError, apiEnabled, authHeaders } from './api';
import { noteRoleFailure } from './role';
import * as sync from './sync';
import { currentSession, NEED_NET, NET_FAIL } from './sync';
import { shownHeroes } from './releasedHeroes';

export type GuildResult<T> = { ok: true; data: T } | { ok: false; error: string; net?: boolean };

const TIMEOUT_MS = 12000;

/** Sticker meme mặc định khi guild.json chưa khai (core-guild điền danh sách thật). */
export const DEFAULT_STICKERS = [
  'cuoi_lan', 'khoc_thet', 'quat_mo', 'het_to', 'chot_don', 'cam_on', 'xin_manh', 'danh_boss', 'ngu_gat', 'an_mung', 'hoi_cham', 'bai_lay'
] as const;

export function guildStickers(): string[] {
  return guildData.stickers.length ? guildData.stickers : [...DEFAULT_STICKERS];
}

/** Có dùng được tính năng bang không: có backend hoặc đang chạy dữ liệu giả. */
export function guildOnline(): boolean {
  return mockGuild() || apiEnabled();
}

async function call<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<GuildResult<T>> {
  const s = await currentSession();
  if (!s) return { ok: false, error: NEED_NET, net: true };
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  let res: Response;
  try {
    const headers: Record<string, string> = { Accept: 'application/json', ...authHeaders(s, path) };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    res = await fetch(API_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl?.signal });
  } catch {
    return { ok: false, error: NET_FAIL, net: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* thân rỗng */ }
  if (!res.ok) {
    noteRoleFailure(res.status, data);
    const err = data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string' ? (data as { error: string }).error : '';
    if (res.status === 501) return { ok: false, error: 'Máy chủ chưa mở tính năng Bang, thử lại sau nhé.' };
    if (res.status >= 500 || res.status === 429 || res.status === 408) return { ok: false, error: err || NET_FAIL, net: true };
    return { ok: false, error: err || `Lỗi ${res.status}` };
  }
  if (data === null) return { ok: false, error: NET_FAIL, net: true };
  return { ok: true, data: data as T };
}

/**
 * Thao tác bang đổi state người chơi trên server bằng lệnh hệ thống guild_sync (tạo bang trừ phí, vào, rời, đổi chức), state máy
 * chỉ biết ở lần lệnh server kế. sync.ts có refreshState (bước ghép thêm) thì gọi để kéo state server ngay; chưa có thì thôi.
 */
function refreshPlayerState(): void {
  const fn = (sync as Record<string, unknown>)['refreshState'];
  if (typeof fn === 'function') void (fn as () => unknown)();
}

async function post<T>(path: string, body: unknown = {}): Promise<GuildResult<T>> {
  const r = await call<T>(path, 'POST', body);
  if (r.ok && path !== '/v1/guild/chat/ticket') refreshPlayerState();
  return r;
}

export function loadGuild(): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => mockMe());
  return call<GuildMeResponse>('/v1/guild');
}

export function listGuilds(q = '', page = 0): Promise<GuildResult<GuildListResponse>> {
  if (mockGuild()) return mock(() => mockList(q, page));
  const qs = new URLSearchParams();
  if (q.trim()) qs.set('q', q.trim());
  if (page) qs.set('page', String(page));
  const s = qs.toString();
  return call<GuildListResponse>(`/v1/guild/list${s ? `?${s}` : ''}`);
}

/** Một dòng bảng xếp hạng bang (GuildRankResponse của @nxt/core net-guild.ts). */
export type GuildRankRow = GuildRankResponse['guilds'][number];
/** Bảng xếp hạng bang: top của cụm, mine chỉ có khi bang của tôi nằm ngoài top. */
export type GuildRankData = GuildRankResponse;

/** Top bang của cụm theo cấp bang rồi lực chiến (GET /v1/guild/rank). Chỉ vinh danh. */
export function loadGuildRank(): Promise<GuildResult<GuildRankData>> {
  if (mockGuild()) return mock(() => mockRank());
  return call<GuildRankData>('/v1/guild/rank');
}

export function viewGuild(id: string): Promise<GuildResult<GuildPublicResponse>> {
  if (mockGuild()) return mock(() => mockPublic(id));
  return call<GuildPublicResponse>(`/v1/guild/${encodeURIComponent(id)}`);
}

export function createGuild(body: GuildCreateBody): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => mockCreate(body));
  return post<GuildMeResponse>('/v1/guild/create', body);
}

export function joinGuild(guildId: string): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => mockJoin(guildId));
  return post<GuildMeResponse>('/v1/guild/join', { guildId });
}

export function leaveGuild(): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => { M.mine = null; return mockMe(); });
  return post<GuildMeResponse>('/v1/guild/leave');
}

export function kickMember(playerId: string): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => mockEdit(g => { g.members = g.members.filter(m => m.playerId !== playerId); }));
  return post<GuildMeResponse>('/v1/guild/kick', { playerId });
}

export function setMemberRole(playerId: string, role: GuildRole): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => mockEdit(g => mockRole(g, playerId, role)));
  return post<GuildMeResponse>('/v1/guild/role', { playerId, role });
}

export function approveApplicant(playerId: string, accept: boolean): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => mockEdit(g => mockApprove(g, playerId, accept)));
  return post<GuildMeResponse>('/v1/guild/approve', { playerId, accept });
}

export function updateGuildSettings(body: GuildSettingsBody): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => mockEdit(g => { Object.assign(g, body); }));
  return post<GuildMeResponse>('/v1/guild/settings', body);
}

/** Bang trưởng đổi tên miễn phí một lần sau khi bang bị thêm hậu tố lúc gộp máy chủ (guild.renameFree), rồi tải lại bang. */
export async function renameGuild(name: string): Promise<GuildResult<GuildMeResponse>> {
  if (mockGuild()) return mock(() => mockEdit(g => { g.name = name.trim(); delete g.renameFree; }));
  const r = await post<GuildRenameResponse>('/v1/guild/rename', { name });
  if (!r.ok) return r;
  return loadGuild();
}

export function chatTicket(): Promise<GuildResult<GuildChatTicket>> {
  if (mockGuild()) return mock(() => ({ ticket: 'mock', url: 'mock://guildchat', expiresAt: Date.now() + 60000 }));
  return post<GuildChatTicket>('/v1/guild/chat/ticket');
}

// Chat

export type ChatStatus = 'connecting' | 'online' | 'offline';

export interface GuildChatHandlers {
  /** Danh sách tin đầy đủ (hello) mỗi lần nối lại. */
  onHello: (messages: GuildChatMessage[], online: number) => void;
  onMessage: (message: GuildChatMessage, nonce?: string) => void;
  onOnline: (online: number) => void;
  onError: (error: string, nonce?: string) => void;
  onStatus: (status: ChatStatus) => void;
}

export interface GuildChatConn {
  send: (msg: GuildChatClientMsg) => boolean;
  close: () => void;
  /** Nối lại ngay (bỏ chờ). */
  retry: () => void;
}

interface SocketLike {
  send(data: string): void;
  close(): void;
  readyState: number;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}

const BACKOFF = [1000, 2000, 4000, 8000, 15000];
const PING_MS = 25000;

/** Mở chat bang: vé rồi WebSocket, tự nối lại khi rớt. Gọi close khi rời màn. */
export function openGuildChat(h: GuildChatHandlers): GuildChatConn {
  let ws: SocketLike | null = null;
  let closed = false;
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;

  const clearTimers = () => {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  };
  const schedule = () => {
    if (closed) return;
    h.onStatus('offline');
    const wait = BACKOFF[Math.min(attempt, BACKOFF.length - 1)]!;
    attempt++;
    retryTimer = setTimeout(() => { retryTimer = null; void connect(); }, wait);
  };
  const onData = (raw: unknown) => {
    let m: GuildChatServerMsg;
    try { m = JSON.parse(String(raw)) as GuildChatServerMsg; } catch { return; }
    switch (m.t) {
      case 'hello': h.onHello(Array.isArray(m.messages) ? m.messages : [], m.online ?? 0); break;
      case 'msg': h.onMessage(m.message, m.nonce); break;
      case 'online': h.onOnline(m.online); break;
      case 'error': h.onError(m.error, m.nonce); break;
      default: break;
    }
  };
  async function connect(): Promise<void> {
    if (closed) return;
    h.onStatus('connecting');
    const t = await chatTicket();
    if (closed) return;
    if (!t.ok) { h.onError(t.error); schedule(); return; }
    let sock: SocketLike;
    try {
      sock = t.data.url.startsWith('mock://') ? new MockSocket() : (new WebSocket(t.data.url) as unknown as SocketLike);
    } catch {
      schedule();
      return;
    }
    ws = sock;
    sock.onopen = () => {
      if (closed) { sock.close(); return; }
      attempt = 0;
      h.onStatus('online');
      pingTimer = setInterval(() => { if (sock.readyState === 1) sock.send(JSON.stringify({ t: 'ping' } satisfies GuildChatClientMsg)); }, PING_MS);
    };
    sock.onmessage = e => onData(e.data);
    sock.onerror = () => { /* onclose theo sau */ };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      schedule();
    };
  }
  void connect();
  return {
    send: msg => {
      if (!ws || ws.readyState !== 1) return false;
      ws.send(JSON.stringify(msg));
      return true;
    },
    close: () => {
      closed = true;
      clearTimers();
      const s = ws;
      ws = null;
      s?.close();
    },
    retry: () => {
      if (closed || ws) return;
      clearTimers();
      attempt = 0;
      void connect();
    }
  };
}

// Dữ liệu giả (chỉ bản dev, ?mockguild=1)

/** Bật khi chạy bản dev và URL có mockguild=1. */
export function mockGuild(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    const q = new URLSearchParams(location.search).get('mockguild');
    if (q !== null) sessionStorage.setItem('nxt-mockguild', q);
    return (sessionStorage.getItem('nxt-mockguild') ?? '') === '1';
  } catch { return false; }
}

/** Chế độ của dữ liệu giả: 'none' là chưa có bang, 'member' là thành viên, còn lại là bang trưởng (mặc định). */
function mockMode(): 'none' | 'member' | 'leader' {
  try {
    const v = new URLSearchParams(location.search).get('mockrole');
    return v === 'none' || v === 'member' ? v : 'leader';
  } catch { return 'leader'; }
}

const HOUR = 3600000;
const MOCK_NAMES = [
  'MuaNayHoiXui', 'ThayGiaoBaRot', 'ChuTichXomTro', 'BanhMiPhaLau', 'TraDaVoHan', 'CoBaBanXoi', 'AnhBaGacMang', 'TuongQuanLuoi',
  'DaiCaHemSau', 'MeoMapChienThan', 'ChoiCaDem', 'XeOmCongNghe', 'BunDauMamTom', 'ThanhNienNghiem', 'LuongSonSoTay',
  'SuPhuBanVe', 'GiangHoMang', 'KhoaiLangNuong', 'ComTamSuonBi', 'HuTieuGo', 'OngNoiCaMap', 'BaNgoaiGaming'
];
const MOCK_GUILD_NAMES = [
  'Hội Ăn Chực', 'Lương Sơn Cà Phê', 'Phường Treo Máy', 'Bang Ngủ Trưa', 'Xóm Nạp Đầu', 'Tổ Bào Boss',
  'Hội Xin Mảnh', 'Đảng Chốt Đơn', 'Nhà Trọ Tam Quốc', 'Câu Lạc Bộ Quạt Mo', 'Bang Tay Ngắn', 'Đội Về Nhà Ăn Cơm'
];
const MOCK_INTROS = [
  'Vào là có boss bào, ra là có thư thương nhớ.', 'Online mỗi ngày, đóng góp đủ, cãi nhau vừa phải.',
  'Bang chuyên xin mảnh và cho mảnh, chủ yếu là xin.', 'Không yêu cầu gì, chỉ cần biết bấm Đóng góp.',
  'Treo máy là chính, đánh boss là phụ, ăn cơm là quan trọng nhất.', 'Tuyển người có tâm, có tầm, có kim cương càng tốt.'
];

interface MockStore {
  mine: GuildInfo | null;
  pending: string[];
  created: GuildSummary[];
  chat: GuildChatMessage[];
}

const M: MockStore = { mine: null, pending: [], created: [], chat: [] };
let mockInit = false;

function mock<T>(fn: () => T): Promise<GuildResult<T>> {
  return new Promise(resolve => setTimeout(() => {
    try { resolve({ ok: true, data: fn() }); } catch (e) { resolve({ ok: false, error: e instanceof Error ? e.message : String(e) }); }
  }, 180));
}

const heroes = () => shownHeroes().filter(id => !content.heroes[id]?.monster);
const badges = () => guildData.badges.length ? guildData.badges : ['but_long'];

function mockSummary(i: number): GuildSummary {
  const seed = hashSeed(`guild:${i}`);
  const level = 1 + (seed % 7);
  const max = guildData.membersPerLevel[level - 1] ?? guildData.maxMembers;
  return {
    id: `mock-g${i}`, name: MOCK_GUILD_NAMES[i % MOCK_GUILD_NAMES.length]!, badge: badges()[seed % badges().length]!, level,
    memberCount: Math.max(3, max - (seed % 9)), maxMembers: max, leaderName: MOCK_NAMES[(i * 5 + 3) % MOCK_NAMES.length]!,
    intro: MOCK_INTROS[seed % MOCK_INTROS.length]!, joinMode: seed % 3 === 0 ? 'approval' : 'open',
    minStage: [0, 10, 30, 60][seed % 4]!, power: 300000 + (seed % 900000)
  };
}

function mockMembers(count: number, me: GuildRole): GuildMember[] {
  const now = Date.now();
  const hs = heroes();
  const out: GuildMember[] = [];
  for (let i = 0; i < count; i++) {
    const seed = hashSeed(`member:${i}`);
    const isMe = i === (me === 'leader' ? 0 : 4);
    const role: GuildRole = i === 0 ? 'leader' : i <= 2 ? 'officer' : 'member';
    out.push({
      playerId: isMe ? 'mock-me' : `mock-m${i}`,
      name: isMe ? 'Bạn Mới Vào' : MOCK_NAMES[(i * 3) % MOCK_NAMES.length]!,
      avatar: hs[seed % hs.length],
      role: isMe && me === 'member' ? 'member' : role,
      power: 420000 - i * 9000 - (seed % 7000),
      stage: 140 - i * 3 - (seed % 5),
      contribToday: i % 4 === 3 ? 0 : 10 + (seed % 9) * 10,
      contribWeek: 300 - i * 9 + (seed % 40),
      contribTotal: 5000 - i * 120 + (seed % 300),
      lastSeen: i < 6 ? now - (seed % 20) * 60000 : now - (2 + (seed % 70)) * HOUR,
      joinedAt: now - (30 - i) * 24 * HOUR
    });
  }
  return out;
}

function mockRequests(members: GuildMember[]): GuildShardRequest[] {
  const hs = heroes();
  const now = Date.now();
  return [3, 6, 8].map((mi, k) => {
    const m = members[mi % members.length]!;
    const heroId = hs[(hashSeed(`req:${k}`) % hs.length)]!;
    const need = guildData.request.need[content.heroes[heroId]?.rarity ?? 'R'] ?? 10;
    const got = [2, 0, need][k] ?? 0;
    return {
      id: `mock-r${k}`, playerId: m.playerId, name: m.name, heroId, need, got, at: now - (k + 1) * 47 * 60000,
      donors: got > 0 ? [{ playerId: 'mock-m1', name: members[1]!.name, qty: Math.min(got, 3) }] : []
    };
  });
}

function mockInfo(me: GuildRole): GuildInfo {
  const s = mockSummary(1);
  const members = mockMembers(18, me);
  const now = Date.now();
  const bossId = guildData.boss.bosses[0] ?? bossOfDay('2026-11-04');
  const maxHp = 120_000_000;
  const top = members.slice(0, 10).map((m, i) => ({ playerId: m.playerId, name: m.name, damage: Math.round(9_400_000 / (1 + i * 0.45)) }));
  return {
    ...s, name: 'Lương Sơn Cà Phê', badge: 'quat_mo', level: 4, memberCount: members.length, maxMembers: guildData.membersPerLevel[3] ?? 26,
    leaderName: members[0]!.name, joinMode: 'approval', minStage: 30,
    notice: 'Tối nay 20:00 cả bang bào Boss Bang. Ai chưa đóng góp thì đóng góp, ai đóng rồi thì đóng thêm.',
    exp: 9_420, expNext: guildData.levels[4] ?? 15000, createdAt: now - 40 * 24 * HOUR,
    members,
    applicants: me === 'member' ? undefined : [
      { playerId: 'mock-a1', name: 'TanThuMoiNhu', power: 88000, stage: 34, at: now - 25 * 60000 },
      { playerId: 'mock-a2', name: 'HocSinhCuoiCap', power: 152000, stage: 61, at: now - 3 * HOUR }
    ] satisfies GuildApplicant[],
    requests: mockRequests(members),
    boss: { boss: bossId, day: '2026-11-04', maxHp, hp: Math.round(maxHp * 0.42), killed: false, top },
    logs: [
      { at: now - 20 * 60000, kind: 'join', text: `${MOCK_NAMES[7]} vừa vào bang, mang theo một gói hạt dưa.` },
      { at: now - 2 * HOUR, kind: 'level_up', text: 'Bang lên cấp 4. Thêm hai ghế cho người mới.' },
      { at: now - 5 * HOUR, kind: 'role', text: `${members[2]!.name} được phong Phó bang.` }
    ]
  };
}

function ensureMock(): void {
  if (mockInit) return;
  mockInit = true;
  const mode = mockMode();
  if (mode !== 'none') M.mine = mockInfo(mode === 'member' ? 'member' : 'leader');
  // ?Mockguild=1&mockrename=1 giả bang vừa bị thêm hậu tố khi gộp máy chủ (còn lượt đổi tên miễn phí).
  try {
    if (M.mine && new URLSearchParams(location.search).get('mockrename') === '1') Object.assign(M.mine, { name: `${M.mine.name}.S2`, renameFree: true });
  } catch { /* không có location */ }
  const now = Date.now();
  const members = M.mine?.members ?? mockMembers(10, 'member');
  const chat: Array<Omit<GuildChatMessage, 'id' | 'at'>> = [
    { kind: 'system', text: `${MOCK_NAMES[7]} vừa vào bang.` },
    { kind: 'text', playerId: members[1]!.playerId, name: members[1]!.name, avatar: members[1]!.avatar, text: 'Chào người mới, nhớ đóng góp nha.' },
    { kind: 'sticker', playerId: members[3]!.playerId, name: members[3]!.name, avatar: members[3]!.avatar, sticker: 'cam_on' },
    { kind: 'text', playerId: members[2]!.playerId, name: members[2]!.name, avatar: members[2]!.avatar, text: 'Boss còn 42% máu, tối nay dứt điểm.' },
    { kind: 'text', playerId: 'mock-me', name: 'Bạn Mới Vào', text: 'Em xin mảnh Quan Vũ, ai dư cho em ba mảnh.' },
    { kind: 'sticker', playerId: 'mock-me', name: 'Bạn Mới Vào', sticker: 'xin_manh' },
    { kind: 'text', playerId: members[5]!.playerId, name: members[5]!.name, avatar: members[5]!.avatar, text: 'Cho rồi đó, nhớ trả bằng một cái like.' },
    { kind: 'sticker', playerId: members[6]!.playerId, name: members[6]!.name, avatar: members[6]!.avatar, sticker: 'cuoi_lan' }
  ];
  M.chat = chat.map((m, i) => ({ ...m, id: `mock-c${i}`, at: now - (chat.length - i) * 4 * 60000 }));
}

function mockMe(): GuildMeResponse {
  ensureMock();
  return { guild: M.mine ? structuredClone(M.mine) : null, pending: [...M.pending], rejoinAt: 0, serverNow: Date.now() };
}

function mockList(q: string, page: number): GuildListResponse {
  ensureMock();
  const all = [...M.created, ...Array.from({ length: 12 }, (_, i) => mockSummary(i + 2))];
  const k = q.trim().toLowerCase();
  const hit = k ? all.filter(g => g.name.toLowerCase().includes(k)) : all;
  const per = 8;
  return { guilds: hit.slice(page * per, page * per + per), page, more: hit.length > (page + 1) * per };
}

const MOCK_RANK_NAMES = [
  'Hội Ngủ Nướng Tới Trưa', 'Bang Trà Đá Vỉa Hè', 'Phái Cày Đêm', 'Liên Minh Hết Tiền', 'Tổ Dân Phố Số 7', 'Hội Săn Sale',
  'Đoàn Phượt Bằng Ghế', 'Môn Phái Lười', 'Gia Tộc Nợ Bài', 'Hội Mê Gà Rán', 'Câu Lạc Bộ Tan Ca', 'Bang Ăn Vặt Toàn Cầu',
  'Phường Trốn Họp', 'Xóm Bàn Phím Cơ', 'Đội Chờ Lương', 'Hội Kẹt Xe Giờ Cao Điểm', 'Bang Mì Gói Thêm Trứng', 'Tông Phái Deadline',
  'Hội Quên Mật Khẩu', 'Đảng Ngồi Nhầm Ghế'
];

/**
 * Bảng xếp hạng bang giả: 20 bang xếp theo cấp rồi lực chiến. Có bang thì mặc định bang của tôi ở hạng 37 (mine, ngoài top);
 * `&mockrank=top` đặt bang của tôi ở hạng 6 trong top (mine null như server).
 */
function mockRank(): GuildRankData {
  ensureMock();
  const maxLv = Math.max(1, guildData.levels.length);
  const guilds: GuildRankRow[] = MOCK_RANK_NAMES.map((name, i) => {
    const base = mockSummary(i + 20);
    const level = Math.max(1, Math.min(maxLv, maxLv - Math.floor(i / 3)));
    const max = guildData.membersPerLevel[level - 1] ?? guildData.maxMembers;
    return { ...base, id: `mock-rank-${i + 1}`, name, level, maxMembers: max, memberCount: Math.max(5, max - (i % 4)), power: 9_800_000 - i * 312_000 - (hashSeed(name) % 90_000), rank: i + 1 };
  });
  const mine = M.mine;
  if (!mine) return { guilds, mine: null };
  const sum: GuildSummary = {
    id: mine.id, name: mine.name, badge: mine.badge, level: mine.level, memberCount: mine.memberCount, maxMembers: mine.maxMembers,
    leaderName: mine.leaderName, intro: mine.intro, joinMode: mine.joinMode, minStage: mine.minStage,
    power: mine.members.reduce((a, m) => a + m.power, 0)
  };
  let top = false;
  try { top = new URLSearchParams(location.search).get('mockrank') === 'top'; } catch { /* không có location */ }
  if (top) {
    guilds[5] = { ...sum, rank: 6 };
    return { guilds, mine: null };
  }
  return { guilds, mine: { rank: 37, guild: sum } };
}

function mockPublic(id: string): GuildPublicResponse {
  const i = Number(id.replace('mock-g', '')) || 2;
  const s = M.created.find(g => g.id === id) ?? mockSummary(i);
  const members = mockMembers(Math.min(s.memberCount, 12), 'member').map(m => ({
    playerId: m.playerId, name: m.playerId === 'mock-me' ? MOCK_NAMES[9]! : m.name, avatar: m.avatar, role: m.role, power: m.power, stage: m.stage
  }));
  return { guild: { ...s, notice: 'Chào mừng ghé chơi. Đọc nội quy: không có nội quy.', members } };
}

function mockCreate(body: GuildCreateBody): GuildMeResponse {
  ensureMock();
  const info = mockInfo('leader');
  info.id = `mock-new-${Date.now()}`;
  info.name = body.name;
  info.badge = body.badge;
  info.intro = body.intro;
  info.joinMode = body.joinMode;
  info.minStage = body.minStage;
  info.level = 1;
  info.exp = 0;
  info.expNext = guildData.levels[1] ?? 1000;
  info.members = info.members.slice(0, 1).map(m => ({ ...m, playerId: 'mock-me', name: 'Bạn Mới Vào', role: 'leader' as const }));
  info.memberCount = 1;
  info.maxMembers = guildData.membersPerLevel[0] ?? 20;
  info.leaderName = 'Bạn Mới Vào';
  info.applicants = [];
  info.requests = [];
  info.logs = [{ at: Date.now(), kind: 'create', text: `Bang ${body.name} khai trương.` }];
  M.mine = info;
  return mockMe();
}

function mockJoin(id: string): GuildMeResponse {
  ensureMock();
  const pub = mockPublic(id).guild;
  if (pub.joinMode === 'approval') {
    if (!M.pending.includes(id)) M.pending.push(id);
    return { ...mockMe(), applied: true };
  }
  const info = mockInfo('member');
  Object.assign(info, { id: pub.id, name: pub.name, badge: pub.badge, level: pub.level, intro: pub.intro, joinMode: pub.joinMode, minStage: pub.minStage });
  M.mine = info;
  return mockMe();
}

function mockEdit(fn: (g: GuildInfo) => void): GuildMeResponse {
  ensureMock();
  if (M.mine) {
    fn(M.mine);
    M.mine.memberCount = M.mine.members.length;
  }
  return mockMe();
}

function mockRole(g: GuildInfo, id: string, role: GuildRole): void {
  const m = g.members.find(x => x.playerId === id);
  if (!m) return;
  if (role === 'leader') {
    const me = g.members.find(x => x.playerId === 'mock-me');
    if (me) me.role = 'officer';
    g.leaderName = m.name;
  }
  m.role = role;
}

function mockApprove(g: GuildInfo, id: string, accept: boolean): void {
  const a = g.applicants?.find(x => x.playerId === id);
  g.applicants = g.applicants?.filter(x => x.playerId !== id);
  if (!a || !accept) return;
  g.members.push({
    playerId: a.playerId, name: a.name, role: 'member', power: a.power, stage: a.stage, contribToday: 0, contribWeek: 0, contribTotal: 0,
    lastSeen: Date.now(), joinedAt: Date.now()
  });
}

/** Socket giả cho chat: chào bằng tin cũ, dội lại tin gửi, thỉnh thoảng có người nói vu vơ. */
class MockSocket implements SocketLike {
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private n = 0;

  constructor() {
    ensureMock();
    setTimeout(() => {
      if (this.readyState === 3) return;
      this.readyState = 1;
      this.onopen?.();
      this.emit({ t: 'hello', messages: M.chat.slice(-onlineGuildChat.keep), online: 7 });
      this.timer = setInterval(() => this.chatter(), 9000);
    }, 250);
  }

  send(data: string): void {
    const m = JSON.parse(data) as GuildChatClientMsg;
    if (m.t === 'ping') { this.emit({ t: 'pong' }); return; }
    const base = { id: `mock-c${Date.now()}-${this.n++}`, at: Date.now(), playerId: 'mock-me', name: 'Bạn Mới Vào' };
    const msg: GuildChatMessage = m.t === 'send' ? { ...base, kind: 'text', text: m.text }
      : stickerById(m.sticker) ? { ...base, kind: 'text', text: stickerFallback(m.sticker), sticker: m.sticker }
      : { ...base, kind: 'sticker', sticker: m.sticker };
    M.chat.push(msg);
    setTimeout(() => this.emit({ t: 'msg', message: msg, nonce: m.nonce }), 120);
  }

  close(): void {
    this.readyState = 3;
    if (this.timer) clearInterval(this.timer);
  }

  private chatter(): void {
    const members = M.mine?.members ?? [];
    const m = members[1 + (this.n % Math.max(1, members.length - 1))];
    if (!m) return;
    const lines = ['Có ai đánh boss chưa?', 'Đóng góp xong rồi nha bang chủ.', 'Ai dư mảnh Trương Phi không?', 'Hôm nay xui, quay gacha ra toàn R.'];
    const stickers = guildStickers();
    const msg: GuildChatMessage = this.n % 2
      ? { id: `mock-c${Date.now()}-${this.n}`, at: Date.now(), kind: 'sticker', playerId: m.playerId, name: m.name, avatar: m.avatar, sticker: stickers[this.n % stickers.length] }
      : { id: `mock-c${Date.now()}-${this.n}`, at: Date.now(), kind: 'text', playerId: m.playerId, name: m.name, avatar: m.avatar, text: lines[this.n % lines.length] };
    this.n++;
    M.chat.push(msg);
    this.emit({ t: 'msg', message: msg });
  }

  private emit(m: GuildChatServerMsg): void {
    if (this.readyState !== 1) return;
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}

/** Đổi chữ tạm của guild_text (ịch bản) khi chưa có: khóa ui thiếu thì dùng chữ tạm fallback. */
export function guildUi(key: string, fallback: string): string {
  const v = guildText.ui?.[key];
  return typeof v === 'string' && v ? v : fallback;
}

// Lệnh giả (đóng góp, xin và cho mảnh) khi ?mockguild=1

/** Đếm theo ngày của dữ liệu giả (thay state.guild khi chạy mock). */
export const mockDaily = { contributed: [] as string[], requested: false, donated: 0, bossFights: 0 };

type GuildCmd =
  | { kind: 'guild_contribute'; tier: string }
  | { kind: 'guild_request'; heroId: string }
  | { kind: 'guild_donate'; requestId: string; qty: number };

/** Chạy lệnh bang trên dữ liệu giả: không đụng state người chơi, chỉ cập nhật bang giả, trả thưởng như core sẽ trả. */
export function mockGuildCmd(cmd: GuildCmd): { ok: true; reward: Array<{ item: string; qty: number }> } | { ok: false; error: string } {
  ensureMock();
  const g = M.mine;
  if (!g) return { ok: false, error: 'Chưa vào bang' };
  const me = g.members.find(m => m.playerId === 'mock-me');
  if (cmd.kind === 'guild_contribute') {
    const t = guildData.contribute.find(x => x.id === cmd.tier);
    if (!t) return { ok: false, error: 'Mức đóng góp không có' };
    if (mockDaily.contributed.includes(t.id)) return { ok: false, error: 'Hôm nay đã đóng góp mức này' };
    mockDaily.contributed.push(t.id);
    g.exp += t.exp;
    if (me) { me.contribToday += t.exp; me.contribWeek += t.exp; me.contribTotal += t.exp; }
    return { ok: true, reward: t.reward.map(r => ({ item: r.item, qty: r.qty })) };
  }
  if (cmd.kind === 'guild_request') {
    if (mockDaily.requested) return { ok: false, error: 'Hôm nay đã xin mảnh' };
    const rarity = content.heroes[cmd.heroId]?.rarity ?? '';
    const need = guildData.request.need[rarity];
    if (!need) return { ok: false, error: `Không xin được mảnh tướng bậc ${rarity}` };
    mockDaily.requested = true;
    g.requests.unshift({ id: `mock-r${Date.now()}`, playerId: 'mock-me', name: 'Bạn Mới Vào', heroId: cmd.heroId, need, got: 0, at: Date.now(), donors: [] });
    return { ok: true, reward: [] };
  }
  const r = g.requests.find(x => x.id === cmd.requestId);
  if (!r) return { ok: false, error: 'Yêu cầu không còn' };
  const qty = Math.min(cmd.qty, r.need - r.got, guildData.request.donatePerDay - mockDaily.donated);
  if (qty <= 0) return { ok: false, error: 'Không cho thêm được' };
  r.got += qty;
  mockDaily.donated += qty;
  r.donors.push({ playerId: 'mock-me', name: 'Bạn Mới Vào', qty });
  return { ok: true, reward: guildData.request.donateReward.map(x => ({ item: x.item, qty: x.qty * qty })) };
}

/** Boss Bang giả: trừ máu một lượt (chỉ để chụp màn khi chưa có trận thật). */
export function mockBossHit(damage: number): void {
  ensureMock();
  const b = M.mine?.boss;
  if (!b) return;
  b.hp = Math.max(0, b.hp - damage);
  b.killed = b.hp === 0;
  mockDaily.bossFights++;
}

export { ApiError };
