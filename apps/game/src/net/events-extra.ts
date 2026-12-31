// Đua Top và Boss Sự Kiện trong thẻ sự kiện.
// Route do apps/api/src/routes/events.ts trả: GET /v1/events/board/:event (bảng của lượt đang chạy, dạng như BoardResponse của
// ) Và GET /v1/events/boss/:event (EventBossState ở @nxt/core net-admin.ts). Offline (không có backend), chưa đăng nhập
// được hay lỗi mạng thì trả null, panel tự hiện chữ offline. Bản dev có `?mockboards=1` (cờ chung với bảng xếp hạng) thì
// dùng dữ liệu giả dựng tất định, không gọi mạng; máu chung giả cộng dồn theo lượt đánh trong tab (noteMockBossFight).
import type { BoardEntry, EventBossState } from '@nxt/core';
import { content } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import { hashSeed } from '@nxt/sim';
import { API_URL, apiEnabled, authHeaders } from './api';
import { mockBoards } from './boards';
import { currentSession } from './sync';
import { shownHeroes } from './releasedHeroes';

const TIMEOUT_MS = 10000;

/** Bảng Đua Top của một lượt. me null là chưa có điểm trên bảng. */
export interface EventBoardData {
  top: BoardEntry[];
  me: BoardEntry | null;
  updatedAt?: number;
  endsAt?: number;
}

async function get(path: string): Promise<unknown> {
  const s = await currentSession();
  if (!s) return null;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetch(API_URL + path, { headers: { Accept: 'application/json', ...authHeaders(s, path) }, signal: ctl?.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function entry(v: unknown): BoardEntry | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o['playerId'] !== 'string') return null;
  return {
    rank: num(o['rank']),
    playerId: o['playerId'],
    name: typeof o['name'] === 'string' ? o['name'] : '?',
    avatar: typeof o['avatar'] === 'string' ? o['avatar'] : undefined,
    frame: typeof o['frame'] === 'string' ? o['frame'] : undefined,
    score: num(o['score']),
    at: num(o['at'])
  };
}

/** Đọc thân bảng phòng server trả thiếu trường: top phải là mảng, dòng hỏng bị bỏ. */
export function parseEventBoard(v: unknown): EventBoardData | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o['top'])) return null;
  const top = o['top'].map(entry).filter((e): e is BoardEntry => e !== null);
  return {
    top, me: entry(o['me']),
    updatedAt: typeof o['updatedAt'] === 'number' ? o['updatedAt'] : undefined,
    endsAt: typeof o['endsAt'] === 'number' ? o['endsAt'] : undefined
  };
}

export function parseEventBoss(v: unknown): EventBossState | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o['event'] !== 'string') return null;
  const hpMax = num(o['hpMax']);
  const hpLost = num(o['hpLost']);
  const pct = typeof o['pct'] === 'number' ? o['pct'] : hpMax > 0 ? Math.floor((hpLost / hpMax) * 100) : 0;
  return {
    event: o['event'], run: typeof o['run'] === 'string' ? o['run'] : '', hpMax, hpLost,
    pct: Math.max(0, Math.min(100, Math.floor(pct))), fighters: num(o['fighters']),
    // Máu chung theo điểm (stunt Gỡ Quảng Cáo) và cờ đã gỡ xong.
    ...(o['shared'] === 'points' || o['shared'] === 'damage' ? { shared: o['shared'] } : {}),
    ...(o['cleared'] === true ? { cleared: true } : {})
  };
}

/** Bảng Đua Top của lượt sự kiện eventId đang chạy; null khi offline hay lỗi. myPoints chỉ dùng cho bản giả. */
export async function loadEventBoard(eventId: string, myPoints = 0): Promise<EventBoardData | null> {
  if (mockBoards()) return mockEventBoard(eventId, myPoints);
  return parseEventBoard(await get(`/v1/events/board/${encodeURIComponent(eventId)}`));
}

/** Máu chung Boss Sự Kiện của lượt đang chạy; null khi offline hay lỗi. */
export async function loadEventBoss(def: EventDef, run: string): Promise<EventBossState | null> {
  if (mockBoards()) return mockEventBoss(def, run);
  return parseEventBoss(await get(`/v1/events/boss/${encodeURIComponent(def.id)}`));
}

/** Lời xin mảnh Ghép Tranh của bạn bè, người cùng bang và số mảnh đang chờ tôi nhận. */
export interface EventPiecesData {
  asks: { to: string; name: string; avatar: string; piece: number; day: string; from: 'friend' | 'guild' }[];
  ready: number[];
}

/** null khi lỗi mạng hay chưa đăng nhập. */
export async function loadEventPieces(eventId: string): Promise<EventPiecesData | null> {
  if (mockBoards()) return { asks: MOCK_ASKS.map((piece, i) => ({ to: `mock-${i}`, name: MOCK_NAMES[i]!, avatar: shownHeroes()[i]!, piece, day: '', from: i % 2 ? 'guild' : 'friend' })), ready: [] };
  const v = await get(`/v1/events/pieces/${encodeURIComponent(eventId)}`);
  if (!v || typeof v !== 'object') return null;
  const o = v as Partial<EventPiecesData>;
  return Array.isArray(o.asks) && Array.isArray(o.ready) ? { asks: o.asks, ready: o.ready } : null;
}

/** Có hỏi được server không (bản giả tính là có). Panel dùng để chọn hiện chữ offline ngay, khỏi chờ. */
export function eventExtraOnline(): boolean {
  return mockBoards() || apiEnabled();
}

// Dữ liệu giả (chỉ bản dev, ?mockboards=1)

const MOCK_ASKS = [4, 20, 33];

const MOCK_NAMES = [
  'MuaNayHoiXui', 'ThayGiaoBaRot', 'ChuTichXomTro', 'BanhMiPhaLau', 'TraDaVoHan', 'CoBaBanXoi', 'AnhBaGacMang', 'TuongQuanLuoi',
  'DaiCaHemSau', 'MeoMapChienThan', 'ChoiCaDem', 'NguoiYeuCuDauTruong', 'XeOmCongNghe', 'BunDauMamTom'
];

function mockEventBoard(eventId: string, myPoints: number): EventBoardData {
  const now = Date.now();
  const heroes = shownHeroes().filter(id => !content.heroes[id]?.monster);
  const first = 4800 + (hashSeed(eventId) % 900);
  const top: BoardEntry[] = Array.from({ length: 10 }, (_, i) => {
    const seed = hashSeed(`${eventId}:${i}`);
    return {
      rank: i + 1, playerId: `mock-ev-${i + 1}`, name: MOCK_NAMES[(i * 5 + eventId.length) % MOCK_NAMES.length]!,
      avatar: heroes[seed % heroes.length], score: Math.max(1, first - i * 310 - (seed % 120)), at: now - i * 60000
    };
  });
  // Điểm của tôi lấy từ save: lọt top thì chen vào đúng chỗ, không thì hạng giả theo khoảng cách tới hạng 10.
  const score = Math.max(myPoints, 0);
  let me: BoardEntry | null = null;
  if (score > 0) {
    const idx = top.findIndex(e => e.score < score);
    const rank = idx >= 0 ? idx + 1 : 11 + Math.floor((top[9]!.score - score) / 37);
    me = { rank, playerId: 'mock-me', name: 'Bạn Mới Vào', avatar: heroes[0], score, at: now };
    if (idx >= 0) {
      top.splice(idx, 0, me);
      top.length = 10;
      top.forEach((e, i) => { e.rank = i + 1; });
    }
  }
  return { top, me, updatedAt: now - 60000 };
}

const mockLost: Record<string, number> = {};

/** Bản giả cộng phần trăm máu tối đa người chơi vừa bào vào máu chung của tab. */
export function noteMockBossFight(eventId: string, run: string, pct: number): void {
  if (!mockBoards()) return;
  const k = `${eventId}|${run}`;
  mockLost[k] = (mockLost[k] ?? 0) + Math.max(0, pct);
}

function mockEventBoss(def: EventDef, run: string): EventBossState {
  const hpMax = def.boss?.hp ?? 100_000_000;
  const k = `${def.id}|${run}`;
  // Cả máy chủ đã bào sẵn 41 phần trăm (đủ qua mốc đầu ở phần lớn bảng mốc), phần của tôi cộng thêm theo tỉ lệ nhỏ.
  const pct = Math.min(100, 41 + Math.floor((mockLost[k] ?? 0) / 4));
  return { event: def.id, run, hpMax, hpLost: Math.round((hpMax * pct) / 100), pct, fighters: 1287 };
}
