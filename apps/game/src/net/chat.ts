// Gọi route chat thế giới và chat riêng. Hợp đồng ở @nxt/core net-chat.ts (đầu file ghi route).
//   - openChat: vé (POST /v1/chat/ticket { channel } hay POST /v1/dm/ticket { with }) rồi WebSocket theo ChatTicket.url, ping mỗi
//     25 giây, rớt thì tự nối lại với vé mới (chờ 1, 2, 4, 8, 15, 30 giây), máy báo có mạng lại thì nối ngay. Lỗi vé không phải lỗi
//     mạng (chưa mở tính năng, không phải bạn) thì dừng, báo 'closed'.
//   - listDm (GET /v1/dm), reportChat (POST /v1/chat/report), applyGuild (POST /v1/guild/join qua net/guild.ts).
//   - Bóng chat màn Nhà: homeChatLine trả một câu thật gần nhất của kênh Thế Giới khi có server (bộ nhớ đệm), không có thì câu giả
//     fakeChat. Bộ đệm nạp từ màn Chat và tự làm mới tối đa 5 phút một lần: thử GET /v1/chat/recent (đề xuất cho api-chat), chưa có
//     route thì lấy vé, đọc tin chào (hello) rồi đóng socket ngay.
// Bản dev có `?mockchat=1` (nhớ trong sessionStorage, `mockchat=0` tắt; `mockchat=mute` thử bị cấm chat) thì mọi hàm dùng dữ liệu
// giả trong bộ nhớ, socket giả có người nói vu vơ, tin tuyển bang, tin Hệ Thống, chặn gửi nhanh và che từ cấm như server.
import type {
  ChatAttach, ChatChannel, ChatClientMsg, ChatMessage, ChatReportBody, ChatServerMsg, ChatTicket, DmThread
} from '@nxt/core';
import { canUseSticker, defaultContent, isUnlocked } from '@nxt/core';
import { botNames, content, fakeChat, onlineGuildChat, onlineWorldChat, stickerById, stickerFallback } from '@nxt/data';
import type { FriendCard } from '@nxt/data';
import { hashSeed } from '@nxt/sim';
import { useGame } from '../app/store';
import { API_URL, apiEnabled, authHeaders } from './api';
import { noteRoleFailure } from './role';
import { currentSession, NEED_NET, NET_FAIL } from './sync';
import { joinGuild, loadGuild } from './guild';
import { loadFriends, suggestPlayers } from './friends';
import { shownHeroes } from './releasedHeroes';

export type ChatResult<T> = { ok: true; data: T } | { ok: false; error: string; net?: boolean };
export type ChatStatus = 'connecting' | 'online' | 'offline' | 'closed';
/** Đích nối: phòng Thế Giới (kèm Hệ Thống), phòng Tuyển Bang, hay hội thoại riêng với một người. */
export type ChatTarget = { kind: 'world' } | { kind: 'recruit' } | { kind: 'dm'; with: string };

const TIMEOUT_MS = 12000;
const BACKOFF = [1000, 2000, 4000, 8000, 15000, 30000];
const PING_MS = 25000;

/** Bản dev có `?mockchat=1` (hay `mute`): chat giả, không gọi mạng. */
export function mockChat(): boolean {
  return mockChatMode() !== '';
}

function mockChatMode(): '' | '1' | 'mute' {
  if (!import.meta.env.DEV) return '';
  try {
    const q = new URLSearchParams(location.search).get('mockchat');
    if (q !== null) sessionStorage.setItem('nxt-mockchat', q);
    const v = sessionStorage.getItem('nxt-mockchat') ?? '';
    return v === '1' || v === 'mute' ? v : '';
  } catch { return ''; }
}

/** Có chat được không: có backend hoặc đang chạy chat giả. */
export function chatOnline(): boolean {
  return mockChat() || apiEnabled();
}

/** Tính năng chat thế giới đã mở theo ải chưa. */
export function chatUnlocked(state = useGame.getState().state): boolean {
  return isUnlocked(onlineWorldChat.feature, state, defaultContent());
}

/** playerId của mình: phiên server, chat giả là 'mock-me'. */
export async function myChatId(): Promise<string> {
  if (mockChat()) return MOCK_ME;
  return (await currentSession())?.playerId ?? '';
}

async function call<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<ChatResult<T> & { status?: number }> {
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
    if (res.status === 501 || res.status === 404) return { ok: false, error: err || 'Máy chủ chưa mở chat, thử lại sau nhé.', status: res.status };
    if (res.status >= 500 || res.status === 429 || res.status === 408) return { ok: false, error: err || NET_FAIL, net: true, status: res.status };
    return { ok: false, error: err || `Lỗi ${res.status}`, status: res.status };
  }
  return { ok: true, data: (data ?? {}) as T };
}

const later = <T>(fn: () => T, ms = 160): Promise<ChatResult<T>> =>
  new Promise(resolve => setTimeout(() => {
    try { resolve({ ok: true, data: fn() }); } catch (e) { resolve({ ok: false, error: e instanceof Error ? e.message : String(e) }); }
  }, ms));

// Kiểm hình dạng (tin hỏng bị bỏ)

export function isChatMessage(m: unknown): m is ChatMessage {
  const x = m as Partial<ChatMessage> | null;
  return !!x && typeof x.id === 'string' && typeof x.at === 'number' && typeof x.channel === 'string' && typeof x.kind === 'string';
}

export function parseDmThreads(d: unknown): DmThread[] {
  const list = Array.isArray(d) ? d : Array.isArray((d as { threads?: unknown })?.threads) ? (d as { threads: unknown[] }).threads : [];
  return list.filter((t): t is DmThread => {
    const x = t as Partial<DmThread> | null;
    return !!x && !!x.with && typeof x.with.playerId === 'string' && typeof x.with.name === 'string';
  }).map(t => ({ ...t, unread: Math.max(0, Number(t.unread) || 0), last: isChatMessage(t.last) ? t.last : undefined }));
}

// Route

export function chatTicket(target: ChatTarget): Promise<ChatResult<ChatTicket>> {
  if (mockChat()) return later(() => ({ ticket: 'mock', url: `mock://${target.kind}${target.kind === 'dm' ? `/${target.with}` : ''}`, expiresAt: Date.now() + 60000, room: target.kind === 'dm' ? 0 : 1 }), 120);
  if (target.kind === 'dm') return call<ChatTicket>('/v1/dm/ticket', 'POST', { with: target.with });
  return call<ChatTicket>('/v1/chat/ticket', 'POST', { channel: target.kind });
}

export function listDm(): Promise<ChatResult<DmThread[]>> {
  if (mockChat()) return mockReady().then(() => later(() => mockThreads()));
  return call<unknown>('/v1/dm').then(r => (r.ok ? { ok: true, data: parseDmThreads(r.data) } : r));
}

export function reportChat(body: ChatReportBody): Promise<ChatResult<unknown>> {
  if (mockChat()) return later(() => ({}));
  return call('/v1/chat/report', 'POST', body);
}

/** Xin vào bang từ tin Tuyển Bang: route join (bang duyệt đơn thì applied). */
export async function applyGuild(guildId: string): Promise<ChatResult<{ applied: boolean }>> {
  if (mockChat()) return later(() => ({ applied: true }));
  const r = await joinGuild(guildId);
  return r.ok ? { ok: true, data: { applied: !!r.data.applied || !r.data.guild } } : r;
}

/** Thẻ bang của mình để kèm tin tuyển (GET /v1/guild). Chat giả dùng bang giả theo tên trong save. */
export async function myGuildCard(): Promise<ChatResult<Extract<ChatAttach, { kind: 'guild' }>>> {
  if (mockChat()) {
    const g = useGame.getState().state.guild;
    return later(() => ({ kind: 'guild' as const, guildId: g?.id || 'mock-mine', name: g?.name || 'Hội Treo Máy Văn Phòng', badge: 'quat_mo', members: 14, minStage: 30 }));
  }
  const r = await loadGuild();
  if (!r.ok) return r;
  const g = r.data.guild;
  if (!g) return { ok: false, error: 'Sếp chưa có bang.' };
  return { ok: true, data: { kind: 'guild', guildId: g.id, name: g.name, badge: g.badge, members: g.memberCount, minStage: g.minStage } };
}

/** Được đăng tin tuyển không: đang ở trong bang (server tự kèm thẻ bang của người gửi; chat giả thì luôn được để thử). */
export function canRecruit(state = useGame.getState().state): boolean {
  return mockChat() || !!state.guild?.id;
}

// Nối WebSocket

export interface ChatHandlers {
  /** Danh sách tin đầy đủ (hello) mỗi lần nối lại. */
  onHello: (messages: ChatMessage[], info: { online: number; room: number; muteUntil?: number }) => void;
  onMessage: (message: ChatMessage, nonce?: string) => void;
  onDeleted: (id: string) => void;
  onOnline: (online: number) => void;
  onError: (error: string, nonce?: string, retryAt?: number) => void;
  onStatus: (status: ChatStatus) => void;
}

export interface ChatConn {
  send: (msg: ChatClientMsg) => boolean;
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

/** Thời gian chờ trước lần nối lại thứ attempt (0 là lần đầu sau khi rớt). */
export function backoffMs(attempt: number): number {
  return BACKOFF[Math.min(Math.max(0, attempt), BACKOFF.length - 1)]!;
}

/** Đọc một khung server; khung hỏng trả null. */
export function parseServerMsg(raw: unknown): ChatServerMsg | null {
  let m: unknown;
  try { m = JSON.parse(String(raw)); } catch { return null; }
  if (!m || typeof m !== 'object' || typeof (m as { t?: unknown }).t !== 'string') return null;
  return m as ChatServerMsg;
}

/** Mở một kênh: vé rồi WebSocket, tự nối lại khi rớt. Gọi close khi rời màn. */
export function openChat(target: ChatTarget, h: ChatHandlers): ChatConn {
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
    const wait = backoffMs(attempt);
    attempt++;
    retryTimer = setTimeout(() => { retryTimer = null; void connect(); }, wait);
  };
  const onData = (raw: unknown) => {
    const m = parseServerMsg(raw);
    if (!m) return;
    switch (m.t) {
      case 'hello': h.onHello((Array.isArray(m.messages) ? m.messages : []).filter(isChatMessage), { online: m.online ?? 0, room: m.room ?? 0, muteUntil: m.muteUntil }); break;
      case 'msg': if (isChatMessage(m.message)) h.onMessage(m.message, m.nonce); break;
      case 'deleted': h.onDeleted(m.id); break;
      case 'online': h.onOnline(m.online); break;
      case 'error': h.onError(m.error, m.nonce, m.retryAt); break;
      default: break;
    }
  };
  async function connect(): Promise<void> {
    if (closed) return;
    h.onStatus('connecting');
    const t = await chatTicket(target);
    if (closed) return;
    if (!t.ok) {
      h.onError(t.error);
      // Lỗi không phải mạng (chưa mở, không phải bạn, bị chặn): thử lại cũng vậy, dừng hẳn.
      if (t.net) schedule(); else h.onStatus('closed');
      return;
    }
    let sock: SocketLike;
    try {
      sock = t.data.url.startsWith('mock://') ? new MockSocket(target) : (new WebSocket(t.data.url) as unknown as SocketLike);
    } catch {
      schedule();
      return;
    }
    ws = sock;
    sock.onopen = () => {
      if (closed) { sock.close(); return; }
      attempt = 0;
      h.onStatus('online');
      pingTimer = setInterval(() => { if (sock.readyState === 1) sock.send(JSON.stringify({ t: 'ping' } satisfies ChatClientMsg)); }, PING_MS);
    };
    sock.onmessage = e => { if (ws === sock) onData(e.data); };
    sock.onerror = () => { /* onclose theo sau */ };
    sock.onclose = () => {
      if (ws !== sock) return;
      ws = null;
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      schedule();
    };
  }
  const wake = () => { if (!closed && !ws) { clearTimers(); attempt = 0; void connect(); } };
  if (typeof window !== 'undefined') window.addEventListener('online', wake);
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
      if (typeof window !== 'undefined') window.removeEventListener('online', wake);
      const s = ws;
      ws = null;
      s?.close();
    },
    retry: wake
  };
}

// Bóng chat màn Nhà

const HOME_REFRESH_MS = 5 * 60000;
const HOME_MAX_LEN = 48;
const homeCache: ChatMessage[] = [];
let homeFetchedAt = 0;
let homeBusy = false;
let restMissing = false;
const homeShown: string[] = [];

/** Ghi tin Thế Giới vào bộ đệm của màn Nhà (màn Chat gọi mỗi khi nhận tin). */
export function rememberWorld(list: ChatMessage[]): void {
  for (const m of list) {
    if (m.channel !== 'world' || m.kind !== 'text' || !m.text || !m.name || m.masked) continue;
    if (homeCache.some(x => x.id === m.id)) continue;
    homeCache.push(m);
  }
  homeCache.sort((a, b) => a.at - b.at);
  if (homeCache.length > 30) homeCache.splice(0, homeCache.length - 30);
}

/** Lấy vài tin Thế Giới mới nhất: route REST nếu server có, không thì vé, hello rồi đóng. */
async function refreshHome(): Promise<void> {
  if (homeBusy) return;
  homeBusy = true;
  homeFetchedAt = Date.now();
  try {
    if (!mockChat() && !restMissing) {
      const r = await call<{ messages?: unknown }>(`/v1/chat/recent?channel=world&limit=12`);
      if (r.ok) { rememberWorld((Array.isArray(r.data.messages) ? r.data.messages : []).filter(isChatMessage)); return; }
      if (r.status === 404 || r.status === 501) restMissing = true; else return;
    }
    await new Promise<void>(resolve => {
      const stop = setTimeout(() => { c.close(); resolve(); }, 10000);
      const c = openChat({ kind: 'world' }, {
        onHello: msgs => { rememberWorld(msgs); clearTimeout(stop); c.close(); resolve(); },
        onMessage: () => {}, onDeleted: () => {}, onOnline: () => {}, onError: () => {},
        onStatus: s => { if (s === 'closed' || s === 'offline') { clearTimeout(stop); c.close(); resolve(); } }
      });
    });
  } finally {
    homeBusy = false;
  }
}

/** Câu cho bóng chat màn Nhà: tin thật gần đây khi có server và đã mở chat, không thì câu giả của @nxt/data. */
export function homeChatLine(rnd: () => number = Math.random): { name: string; line: string } {
  const real = chatOnline() && chatUnlocked();
  if (real && Date.now() - homeFetchedAt > HOME_REFRESH_MS) void refreshHome();
  if (real) {
    const pool = homeCache.slice(-12).filter(m => (m.text ?? '').length <= HOME_MAX_LEN && !homeShown.includes(m.id));
    if (pool.length) {
      const m = pool[Math.floor(rnd() * pool.length)]!;
      homeShown.push(m.id);
      if (homeShown.length > 8) homeShown.shift();
      return { name: m.name!, line: m.text! };
    }
  }
  return fakeChat(rnd);
}

/** Test: xóa bộ đệm màn Nhà. */
export function resetHomeChat(): void {
  homeCache.length = 0; homeShown.length = 0; homeFetchedAt = 0; homeBusy = false; restMissing = false;
}

// Từ cấm (bản giả che như server)

/** Che từ cấm bằng sao (bản giả; server che thật). */
export function maskBanned(text: string, banned: readonly string[] = onlineGuildChat.banned): { text: string; masked: boolean } {
  let out = text;
  let masked = false;
  for (const w of banned) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^\\p{L}\\p{N}])`, 'giu');
    out = out.replace(re, (_all, pre: string, word: string) => { masked = true; return pre + '*'.repeat([...word].length); });
  }
  return { text: out, masked };
}

// Dữ liệu giả (chỉ bản dev, ?mockchat=1)

const MOCK_ME = 'mock-me';
const MIN = 60000;

interface Speaker { playerId: string; name: string; avatar: string; code: string; frame?: string }

interface MockDb {
  speakers: Speaker[];
  friends: Speaker[];
  world: ChatMessage[];
  recruit: ChatMessage[];
  dm: Map<string, ChatMessage[]>;
  unread: Map<string, number>;
  lastSent: number;
  lastText: string;
  n: number;
}
let M: MockDb | null = null;
let mockLoading: Promise<void> | null = null;

const MOCK_WORLD = [
  'Ai đánh Đấu trường giờ này không, tôi nhường nửa đội',
  'Vừa quay mười lần, ra chín mảnh với một cái thở dài',
  'Ải 3-12 qua kiểu gì vậy mọi người, kẹt hai ngày rồi',
  'Treo máy cả đêm, sáng dậy lên đúng một cấp',
  'Lữ Bố của tôi không mập, do máy tôi màn hình rộng',
  'Có bang nào nhận người ngủ trưa giỏi không',
  'Mẹ gọi về ăn cơm, ai giữ hộ cái rank',
  'Mê Cung tầng ba có cái boss thở ra toàn chữ',
  'Ai cho tôi xin một like tinh thần',
  'Đội toàn tướng hồi máu, đánh tới Tết chưa xong',
  'Thiên Thư Lục của tôi đọc mãi không thấy chương lương',
  'Vừa bị Gia Cát Lượng quạt bay khỏi bản đồ'
];
const MOCK_GUILDS = [
  { name: 'Hội Ăn Chực', badge: 'quat_mo', members: 18, minStage: 30, text: 'Bang ăn chực tuyển người biết rửa bát và đánh boss.' },
  { name: 'Phường Treo Máy', badge: 'den_long', members: 24, minStage: 50, text: 'Treo máy là chính, đóng góp là phụ, cãi nhau là không.' },
  { name: 'Lương Sơn Cà Phê', badge: 'trong_dong', members: 11, minStage: 30, text: 'Thiếu người pha cà phê và người bào Boss Bang. Vào đi.' },
  { name: 'Nhà Trọ Tam Quốc', badge: 'chuong_dong', members: 27, minStage: 80, text: 'Phòng còn ba giường, có điều hòa, có Boss Bang tối thứ Bảy.' }
];
const MOCK_SYSTEM = [
  '{name} vừa chiêu mộ được Đường Tăng bậc UR. Cả server xin vía.',
  '{name} lọt top 10 Đấu trường. Đề nghị các vị trong top 10 dè chừng.',
  '{name} vừa ra UR Tôn Ngộ Không sau đúng một lần quay. Có người đang khóc ở đâu đó.'
];

const heroesPlayable = () => shownHeroes().filter(id => !content.heroes[id]?.monster);

/** Người nói giả: bạn bè và gợi ý của net/friends (bạn giả `mock:`, mở hồ sơ được), thiếu thì tên bot. */
function mockReady(): Promise<void> {
  if (M) return Promise.resolve();
  mockLoading ??= (async () => {
    let cards: FriendCard[] = [];
    let friends: FriendCard[] = [];
    try {
      const [f, s] = await Promise.all([loadFriends(), suggestPlayers()]);
      if (f.ok) friends = f.data.friends;
      if (s.ok) cards = s.data;
    } catch { /* dùng tên bot */ }
    const hs = heroesPlayable();
    const fromCard = (c: FriendCard): Speaker => ({ playerId: c.playerId, name: c.name, avatar: c.avatar ?? hs[hashSeed(c.playerId) % hs.length]!, code: c.code });
    const speakers = [...cards, ...friends].map(fromCard);
    for (let i = 0; speakers.length < 8 && i < botNames.names.length; i++) {
      const n = botNames.names[(i * 5 + 2) % botNames.names.length]!;
      speakers.push({ playerId: `mockchat:${i}`, name: n.name, avatar: hs[(i * 7) % hs.length]!, code: `MC${String(1000 + i * 37)}` });
    }
    const frames = ['suong', 'truc', 'ngoc', 'son'];
    speakers.forEach((s, i) => { if (i % 3 === 1) s.frame = frames[i % frames.length]; });
    M = buildMock(speakers, friends.map(fromCard));
  })();
  return mockLoading;
}

function speakerMsg(s: Speaker, channel: ChatChannel, at: number, id: string, extra: Partial<ChatMessage>): ChatMessage {
  return { id, at, channel, kind: 'text', playerId: s.playerId, name: s.name, avatar: s.avatar, code: s.code, ...(s.frame ? { frame: s.frame } : {}), ...extra };
}

function sysMsg(name: string, at: number, i: number): ChatMessage {
  return { id: `mock-sys-${i}-${at}`, at, channel: 'system', kind: 'system', text: MOCK_SYSTEM[i % MOCK_SYSTEM.length]!.replace('{name}', name) };
}

function buildMock(speakers: Speaker[], friends: Speaker[]): MockDb {
  const now = Date.now();
  const hs = heroesPlayable();
  const sp = (i: number) => speakers[i % speakers.length]!;
  const world: ChatMessage[] = [];
  for (let i = 0; i < 22; i++) {
    const at = now - (22 - i) * 3 * MIN;
    if (i % 7 === 3) { world.push(sysMsg(sp(i + 2).name, at, i)); continue; }
    const s = sp(i);
    if (i === 9) { world.push(speakerMsg(s, 'world', at, `mock-w${i}`, { kind: 'sticker', sticker: 'cuoi_lan', text: undefined })); continue; }
    const extra: Partial<ChatMessage> = { text: MOCK_WORLD[i % MOCK_WORLD.length] };
    if (i === 12) extra.attach = { kind: 'hero', heroId: hs[3 % hs.length]!, star: 6, level: 112, power: 48210, awakened: true };
    if (i === 16) {
      extra.attach = { kind: 'team', power: 231400, formation: 'truong_xa', units: hs.slice(4, 9).map((heroId, k) => ({ heroId, cell: [0, 1, 2, 4, 7][k]!, star: 5, level: 90 + k })) };
      extra.text = 'Đội này qua được Tháp tầng 60, chê nhẹ thôi';
    }
    if (i === 18) { extra.text = 'Đ** gì mà khó thế này'; extra.masked = true; }
    if (i === 19) extra.attach = { kind: 'clip', clipId: 'mock-clip-1', caption: 'Ba giây cuối lật kèo, xem chậm sẽ thấy tôi cũng bất ngờ' };
    world.push(speakerMsg(s, 'world', at, `mock-w${i}`, extra));
  }
  world.push({ id: 'mock-w-me', at: now - 2 * MIN, channel: 'world', kind: 'text', playerId: MOCK_ME, name: 'Bạn', text: 'Chào cả nhà, người mới vào làm quen' });
  const recruit = MOCK_GUILDS.map((g, i) => speakerMsg(sp(i + 3), 'recruit', now - (MOCK_GUILDS.length - i) * 17 * MIN, `mock-r${i}`, {
    text: g.text,
    attach: { kind: 'guild', guildId: `mock-g${i + 2}`, name: g.name, badge: g.badge, members: g.members, minStage: g.minStage }
  }));
  const dm = new Map<string, ChatMessage[]>();
  const unread = new Map<string, number>();
  friends.slice(0, 3).forEach((f, i) => {
    const lines = i === 0
      ? [['them', 'Sếp ơi cho mượn Quan Vũ đánh ải cái'], ['me', 'Mượn thì được, nhớ trả kèm một Tim'], ['them', 'Đã tặng hai Tim, coi như trả lãi']]
      : i === 1 ? [['them', 'Tối nay đánh Boss Bang không'], ['them', 'Tôi mang trà, sếp mang đội']]
      : [['me', 'Hôm qua Giao Hữu thua sếp, hôm nay đòi lại']];
    dm.set(f.playerId, lines.map(([who, text], k) => who === 'me'
      ? { id: `mock-dm-${i}-${k}`, at: now - (lines.length - k) * (i + 1) * 9 * MIN, channel: 'dm' as const, kind: 'text' as const, playerId: MOCK_ME, name: 'Bạn', text }
      : speakerMsg(f, 'dm', now - (lines.length - k) * (i + 1) * 9 * MIN, `mock-dm-${i}-${k}`, { text })));
    if (i < 2) unread.set(f.playerId, i === 0 ? 1 : 2);
  });
  return { speakers, friends, world, recruit, dm, unread, lastSent: 0, lastText: '', n: 0 };
}

function mockThreads(): DmThread[] {
  const m = M!;
  return m.friends.filter(f => m.dm.has(f.playerId)).map(f => {
    const list = m.dm.get(f.playerId)!;
    return { with: { playerId: f.playerId, name: f.name, avatar: f.avatar, code: f.code, ...(f.frame ? { frame: f.frame } : {}) }, last: list[list.length - 1], unread: m.unread.get(f.playerId) ?? 0 };
  }).sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0));
}

/** Socket giả: chào bằng tin cũ, dội lại tin gửi (chặn gửi nhanh, chặn lặp, che từ cấm), thỉnh thoảng có người nói. */
class MockSocket implements SocketLike {
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private target: ChatTarget) {
    void mockReady().then(() => setTimeout(() => this.open(), 220));
  }

  private open(): void {
    if (this.readyState === 3) return;
    const m = M!;
    this.readyState = 1;
    this.onopen?.();
    const t = this.target;
    const messages = t.kind === 'world' ? m.world : t.kind === 'recruit' ? m.recruit : (m.dm.get(t.with) ?? []);
    if (t.kind === 'dm') m.unread.delete(t.with);
    const muteUntil = mockChatMode() === 'mute' ? Date.now() + 14 * MIN : undefined;
    this.emit({ t: 'hello', room: t.kind === 'dm' ? 0 : 1, messages: messages.slice(-onlineWorldChat.keep), online: t.kind === 'dm' ? 2 : 137, ...(muteUntil ? { muteUntil } : {}) });
    if (t.kind !== 'dm') this.timer = setInterval(() => this.chatter(), t.kind === 'world' ? 7000 : 15000);
  }

  send(data: string): void {
    const msg = JSON.parse(data) as ChatClientMsg;
    if (msg.t === 'ping') { this.emit({ t: 'pong' }); return; }
    const m = M!;
    const now = Date.now();
    const t = this.target;
    if (mockChatMode() === 'mute') { this.emit({ t: 'error', error: 'Sếp đang bị cấm chat.', nonce: msg.nonce, retryAt: now + 14 * MIN }); return; }
    const text = msg.t === 'send' ? msg.text.trim() : '';
    if (t.kind !== 'dm') {
      const wait = m.lastSent + onlineWorldChat.cooldownSec * 1000;
      if (now < wait) { this.emit({ t: 'error', error: 'Gửi nhanh quá, đợi chút.', nonce: msg.nonce, retryAt: wait }); return; }
      if (text && text === m.lastText) { this.emit({ t: 'error', error: 'Câu này vừa nói rồi, đổi câu khác đi.', nonce: msg.nonce }); return; }
    }
    const max = t.kind === 'dm' ? onlineWorldChat.dmMaxLen : onlineWorldChat.maxLen;
    if ([...text].length > max) { this.emit({ t: 'error', error: `Tin dài quá ${max} ký tự.`, nonce: msg.nonce }); return; }
    m.lastSent = now;
    m.lastText = text;
    const channel: ChatChannel = t.kind === 'dm' ? 'dm' : t.kind;
    const base = { id: `mock-me-${now}-${m.n++}`, at: now, channel, playerId: MOCK_ME, name: useGame.getState().state.profile.name || 'Bạn',
      avatar: useGame.getState().state.profile.avatar, frame: useGame.getState().state.profile.frame };
    let out: ChatMessage;
    if (msg.t === 'sticker') {
      // Như apps/api/src/chat/sticker.ts: sticker Tiệm Meme phải đang có, đi dưới dạng tin chữ kèm sticker.
      const meme = !!stickerById(msg.sticker);
      if (meme && !canUseSticker(useGame.getState().state, msg.sticker)) { this.emit({ t: 'error', error: 'Chưa có sticker này, ghé Tiệm Meme nhé', nonce: msg.nonce }); return; }
      out = meme ? { ...base, kind: 'text', text: stickerFallback(msg.sticker), sticker: msg.sticker } : { ...base, kind: 'sticker', sticker: msg.sticker };
    }
    else {
      const mk = maskBanned(text);
      out = { ...base, kind: 'text', text: mk.text, ...(mk.masked ? { masked: true } : {}), ...(msg.attach ? { attach: msg.attach } : {}) };
    }
    const list = t.kind === 'world' ? m.world : t.kind === 'recruit' ? m.recruit : (m.dm.get(t.with) ?? m.dm.set(t.with, []).get(t.with)!);
    list.push(out);
    setTimeout(() => this.emit({ t: 'msg', message: out, nonce: msg.nonce }), 140);
    if (t.kind === 'dm') {
      const f = m.friends.find(x => x.playerId === t.with);
      if (f) setTimeout(() => {
        const reply = speakerMsg(f, 'dm', Date.now(), `mock-dm-r${Date.now()}`, { text: ['Ok sếp', 'Để tôi ăn cơm xong đã', 'Nghe hợp lý, nhưng không'][m.n % 3] });
        list.push(reply);
        this.emit({ t: 'msg', message: reply });
      }, 2400);
    }
  }

  close(): void {
    this.readyState = 3;
    if (this.timer) clearInterval(this.timer);
  }

  private chatter(): void {
    const m = M!;
    const k = m.n++;
    const s = m.speakers[(k * 3 + 1) % m.speakers.length]!;
    const now = Date.now();
    let msg: ChatMessage;
    if (this.target.kind === 'recruit') {
      const g = MOCK_GUILDS[k % MOCK_GUILDS.length]!;
      msg = speakerMsg(s, 'recruit', now, `mock-r-${now}`, { text: g.text, attach: { kind: 'guild', guildId: `mock-g${(k % 4) + 2}`, name: g.name, badge: g.badge, members: g.members + (k % 3), minStage: g.minStage } });
      m.recruit.push(msg);
    } else if (k % 5 === 4) {
      msg = sysMsg(s.name, now, k);
      m.world.push(msg);
    } else if (k % 4 === 2) {
      msg = speakerMsg(s, 'world', now, `mock-w-${now}`, { kind: 'sticker', sticker: ['cuoi_lan', 'khoc_thet', 'an_mung', 'hoi_cham'][k % 4] });
      m.world.push(msg);
    } else {
      msg = speakerMsg(s, 'world', now, `mock-w-${now}`, { text: MOCK_WORLD[(k * 5) % MOCK_WORLD.length] });
      m.world.push(msg);
    }
    this.emit({ t: 'msg', message: msg });
    if (k % 6 === 5) this.emit({ t: 'online', online: 130 + (k % 15) });
  }

  private emit(m: ChatServerMsg): void {
    if (this.readyState !== 1) return;
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}

/** Test: xóa dữ liệu giả. */
export function resetMockChat(): void { M = null; mockLoading = null; }

export type { ChatAttach, ChatMessage, DmThread };
