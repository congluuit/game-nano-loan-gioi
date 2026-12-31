// Gọi route Bạn bè.
// Mọi hàm trả FriendsResult: ok kèm dữ liệu, hoặc lỗi kèm cờ net (mất mạng) để màn hiện Thử lại.
// Tặng Tim, nhận Tim, đặt tướng trợ giúp, mượn tướng là lệnh core (friend_*, start_battle) đi qua store, không ở đây.
// Chạy local (không có backend, hoặc bản dev có `?mockfriends=1`, nhớ trong sessionStorage, `mockfriends=0` tắt): danh sách bạn
// là bạn giả `mock:` dựng tất định theo tiến độ người chơi, giữ trong bộ nhớ của tab. Lệnh core offline nhận bạn giả qua tiền tố
// MOCK_FRIEND_PREFIX (bạn của core mockFriendsOf, người lạ tạm ở cuối file).
import type { BorrowOffer, FriendCard, FriendHelper, FriendsList } from '@nxt/data';
import { botNames, content, friendsData, MOCK_FRIEND_PREFIX, stageDef } from '@nxt/data';
import * as nxtCore from '@nxt/core';
import { campaignPower, gameNow, useGame } from '../app/store';
import { hashSeed, Rng, teamPower } from '@nxt/sim';
import type { PetInput, UnitInput } from '@nxt/sim';
import { API_URL, apiEnabled, authHeaders } from './api';
import { noteRoleFailure } from './role';
import { currentSession, NEED_NET, NET_FAIL } from './sync';
import { shownHeroes } from './releasedHeroes';

export type FriendsResult<T> = { ok: true; data: T } | { ok: false; error: string; net?: boolean };
export type FriendRow = FriendsList['friends'][number];
/** pet: Linh Thú đang mang của người đó lúc ghi thẻ, Giao Hữu đặt vào right.pet; thiếu là không mang. */
export interface FriendTeam { card: FriendCard; team: UnitInput[]; formation?: string; pet?: PetInput }
export type ReportReason = 'name' | 'cheat' | 'spam';

const TIMEOUT_MS = 12000;

/** Bản dev có `?mockfriends=1`: dùng bạn giả cả khi có backend. */
export function mockFriends(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    const q = new URLSearchParams(location.search).get('mockfriends');
    if (q !== null) sessionStorage.setItem('nxt-mockfriends', q);
    return (sessionStorage.getItem('nxt-mockfriends') ?? '') === '1';
  } catch { return false; }
}

/** Danh sách bạn chạy ở máy (bạn giả): không có backend hoặc đang bật mockfriends. */
export function friendsLocal(): boolean {
  return mockFriends() || !apiEnabled();
}

export async function call<T>(path: string, method: 'GET' | 'POST' = 'GET', body?: unknown): Promise<FriendsResult<T>> {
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
    if (res.status === 501 || res.status === 404) return { ok: false, error: err || 'Máy chủ chưa mở tính năng Bạn bè, thử lại sau nhé.' };
    if (res.status >= 500 || res.status === 429 || res.status === 408) return { ok: false, error: err || NET_FAIL, net: true };
    return { ok: false, error: err || `Lỗi ${res.status}` };
  }
  return { ok: true, data: (data ?? {}) as T };
}

const local = <T>(fn: () => T | string): Promise<FriendsResult<T>> => {
  const r = fn();
  return Promise.resolve(typeof r === 'string' ? { ok: false, error: r } : { ok: true, data: r });
};

// Hình dạng trả lời: dòng hỏng bị bỏ

const isCard = (c: unknown): c is FriendCard => {
  const x = c as Partial<FriendCard> | null;
  return !!x && typeof x.playerId === 'string' && typeof x.name === 'string';
};
const card = <T extends FriendCard>(c: T): T => ({
  ...c, code: c.code ?? '', power: Number(c.power) || 0, stage: Number(c.stage) || 0, lastSeen: Number(c.lastSeen) || 0,
  helpers: Array.isArray(c.helpers) ? c.helpers.filter(h => h && typeof h.heroId === 'string' && !!content.heroes[h.heroId]) : []
});
const cards = <T extends FriendCard>(a: unknown): T[] => (Array.isArray(a) ? a.filter(isCard).map(c => card(c as T)) : []);

export function parseFriendsList(d: unknown): FriendsList {
  const x = (d ?? {}) as Partial<FriendsList>;
  return {
    friends: cards<FriendRow>(x.friends).map(f => ({ ...f, since: Number(f.since) || 0, sentToday: !!f.sentToday })),
    incoming: cards<FriendsList['incoming'][number]>(x.incoming),
    outgoing: cards<FriendsList['outgoing'][number]>(x.outgoing),
    blocked: cards<FriendCard>(x.blocked),
    me: { code: typeof x.me?.code === 'string' ? x.me.code : '' }
  };
}

// Route

export function loadFriends(): Promise<FriendsResult<FriendsList>> {
  if (friendsLocal()) return local(() => localList());
  return call<unknown>('/v1/friends').then(r => (r.ok ? { ok: true, data: parseFriendsList(r.data) } : r));
}

/** Gửi lời mời theo mã hay playerId. */
export function requestFriend(to: string): Promise<FriendsResult<unknown>> {
  if (friendsLocal()) return local(() => localRequest(to));
  return call('/v1/friends/request', 'POST', { to });
}
export function acceptFriend(from: string): Promise<FriendsResult<unknown>> {
  if (friendsLocal()) return local(() => localMove(from, 'accept'));
  return call('/v1/friends/accept', 'POST', { from });
}
export function declineFriend(from: string): Promise<FriendsResult<unknown>> {
  if (friendsLocal()) return local(() => localMove(from, 'decline'));
  return call('/v1/friends/decline', 'POST', { from });
}
export function removeFriend(id: string): Promise<FriendsResult<unknown>> {
  if (friendsLocal()) return local(() => localMove(id, 'remove'));
  return call('/v1/friends/remove', 'POST', { id });
}
export function blockPlayer(id: string): Promise<FriendsResult<unknown>> {
  if (friendsLocal()) return local(() => localMove(id, 'block'));
  return call('/v1/friends/block', 'POST', { id });
}
export function unblockPlayer(id: string): Promise<FriendsResult<unknown>> {
  if (friendsLocal()) return local(() => localMove(id, 'unblock'));
  return call('/v1/friends/unblock', 'POST', { id });
}
export function reportPlayer(id: string, reason: ReportReason): Promise<FriendsResult<unknown>> {
  if (friendsLocal()) return local(() => ({}));
  return call('/v1/friends/report', 'POST', { id, reason });
}
export function searchPlayers(q: string): Promise<FriendsResult<FriendCard[]>> {
  if (friendsLocal()) return local(() => localSearch(q));
  return call<unknown>(`/v1/friends/search?q=${encodeURIComponent(q)}`).then(r => (r.ok ? { ok: true, data: cards<FriendCard>(r.data) } : r));
}
export function suggestPlayers(): Promise<FriendsResult<FriendCard[]>> {
  if (friendsLocal()) return local(() => localSuggest());
  return call<unknown>('/v1/friends/suggest').then(r => (r.ok ? { ok: true, data: cards<FriendCard>(r.data) } : r));
}
/** Đội phòng thủ đã tính chỉ số của một người (hồ sơ bạn, Giao Hữu). */
export function loadFriendTeam(id: string): Promise<FriendsResult<FriendTeam>> {
  if (friendsLocal()) return local(() => localTeam(id));
  return call<FriendTeam>(`/v1/friends/team/${encodeURIComponent(id)}`).then(r => {
    if (!r.ok) return r;
    const d = r.data as Partial<FriendTeam>;
    if (!isCard(d.card) || !Array.isArray(d.team)) return { ok: false, error: 'Đội hình trả về bị hỏng' };
    const team = d.team.filter(u => u && typeof u.heroId === 'string' && !!content.heroes[u.heroId] && typeof u.cell === 'number');
    const pet = nxtCore.cleanPetInput(d.pet, { sim: content });
    return { ok: true, data: { card: card(d.card), team, ...(d.formation ? { formation: d.formation } : {}), ...(pet ? { pet } : {}) } };
  });
}
/** Tướng mượn được: bạn trước, người lạ gợi ý sau. */
export function loadHelpers(): Promise<FriendsResult<BorrowOffer[]>> {
  if (friendsLocal()) return local(() => localHelpers());
  return call<unknown>('/v1/friends/helpers').then(r => {
    if (!r.ok) return r;
    const list = Array.isArray(r.data) ? (r.data as BorrowOffer[]) : [];
    return { ok: true, data: list.filter(o => o && typeof o.ownerId === 'string' && o.helper && !!content.heroes[o.helper.heroId] && o.unit) };
  });
}

// Bạn giả (local)
// Bạn: bạn giả của core (mockFriendsOf, playerId `mock:1`, `mock:2`), vì lệnh friend_heart_send và mượn tướng offline chỉ nhận đúng các
// bạn đó (core tự kiểm). Người lạ (lời mời, tìm, gợi ý) là danh sách tạm của file này, playerId `mock:s<n>`; nhận lời người lạ thì
// họ vào danh sách nhưng core offline không nhận Tim gửi họ. Core chưa có hàm bạn giả thì bạn cũng lấy từ danh sách tạm.

interface LocalDb {
  me: string;
  strangers: FriendCard[];
  /** Người lạ đã kết bạn, lời mời đến, đi (playerId, lúc). */
  added: Map<string, number>;
  incoming: Map<string, number>;
  outgoing: Map<string, number>;
  /** Bạn giả của core bị gỡ hay chặn. */
  removed: Set<string>;
  blocked: Set<string>;
}
let db: LocalDb | null = null;

/** Số nguyên ngẫu nhiên trong [a, b]. */
const ri = (rng: Rng, a: number, b: number) => a + rng.int(b - a + 1);

const MOCK_GUILDS = ['Hội Treo Máy', 'Bang Không Nạp', 'Nhà Có Mèo'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function codeOf(seed: number): string {
  const rng = new Rng(seed);
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_CHARS[ri(rng, 0, CODE_CHARS.length - 1)];
  return s;
}

/** Tướng chơi được (không phải quái), theo thứ tự danh sách tướng. */
const playable = () => shownHeroes().filter(id => { const h = content.heroes[id] as { monster?: boolean } | undefined; return !!h && !h.monster; });

/** Tướng trợ giúp dạng đầu vào sim (người lạ giả): cấp, sao, không bonus. */
function helperUnit(h: FriendHelper, cell = 0): UnitInput {
  return { heroId: h.heroId, cell, level: h.level, star: h.star };
}

/** 30 người lạ cùng tầm ải (tên bot Đấu trường), tất định theo thứ tự. */
function makeStrangers(prefix: string, count: number): FriendCard[] {
  const st = useGame.getState().state;
  const stage = Math.max(1, st.campaign.cleared);
  const now = gameNow();
  const mine = Math.max(1000, campaignPower(st));
  const heroes = playable();
  return Array.from({ length: count }, (_, i) => {
    const rng = new Rng(hashSeed(i + 1, 3838));
    const n = botNames.names[(i * 7 + 3) % botNames.names.length]!;
    const name = n.suffix ? `${n.name}_${ri(rng, 1000, 9999)}` : n.name;
    const helper: FriendHelper = { heroId: heroes[ri(rng, 0, heroes.length - 1)]!, level: Math.max(1, Math.round(stage * 0.9) + ri(rng, -5, 5)), star: ri(rng, 3, 6), power: 0 };
    helper.power = Math.round(teamPower([helperUnit(helper)], content));
    return {
      playerId: `${prefix}${i + 1}`, code: codeOf(hashSeed(i, 77)), name, avatar: heroes[ri(rng, 0, heroes.length - 1)],
      power: Math.round(mine * (0.7 + rng.next() * 0.6)), stage: Math.max(1, stage + ri(rng, -12, 12)),
      lastSeen: i % 4 === 0 ? now - ri(rng, 0, 4) * 60000 : now - ri(rng, 1, 70) * 3600000,
      ...(i % 3 === 0 ? { guild: MOCK_GUILDS[(i / 3) % MOCK_GUILDS.length] } : {}),
      helpers: [helper]
    };
  });
}

function ensureDb(): LocalDb {
  if (db) return db;
  const st = useGame.getState().state;
  const now = gameNow();
  const strangers = makeStrangers(`${MOCK_FRIEND_PREFIX}s`, 30);
  db = {
    me: codeOf(hashSeed(st.profile.name, 11)), strangers,
    added: new Map(), removed: new Set(), blocked: new Set(),
    incoming: new Map(strangers.slice(0, 2).map((c, i) => [c.playerId, now - (i + 1) * 3 * 3600000])),
    outgoing: new Map(strangers.slice(2, 3).map(c => [c.playerId, now - 86400000]))
  };
  return db;
}

type St = ReturnType<typeof useGame.getState>['state'];
type CoreMock = { card: FriendCard; offers: BorrowOffer[] };
const coreFn = (name: string): ((...a: unknown[]) => unknown) | null => {
  const f = (nxtCore as Record<string, unknown>)[name];
  return typeof f === 'function' ? (f as (...a: unknown[]) => unknown) : null;
};
let fallbackFriends: FriendCard[] | null = null;

/** Bạn giả gốc: của core nếu có, không thì 8 người lạ tạm `mock:f<n>`. */
function baseFriends(st: St): CoreMock[] {
  const fn = coreFn('mockFriendsOf');
  if (fn) {
    try {
      const r = fn(st, gameNow()) as CoreMock[];
      if (Array.isArray(r)) return r.filter(m => m && isCard(m.card)).map(m => ({ card: card(m.card), offers: Array.isArray(m.offers) ? m.offers : [] }));
    } catch { /* khác chữ ký thì dùng bạn tạm */ }
  }
  fallbackFriends ??= makeStrangers(`${MOCK_FRIEND_PREFIX}f`, 8);
  return fallbackFriends.map(c => ({
    card: c, offers: c.helpers.map(h => ({ ownerId: c.playerId, ownerName: c.name, friend: true, helper: h, unit: helperUnit(h) }))
  }));
}

/** Mọi người giả theo id: bạn gốc và người lạ. */
function everyone(st: St, d: LocalDb): FriendCard[] {
  return [...baseFriends(st).map(m => m.card), ...d.strangers];
}
const byId = (all: FriendCard[], id: string) => all.find(c => c.playerId === id || c.code === id.trim().toUpperCase());

function localFriendCards(st: St, d: LocalDb): Array<FriendCard & { since: number }> {
  const since = st.profile.createdAt || gameNow();
  const base = baseFriends(st).map(m => m.card).filter(c => !d.removed.has(c.playerId) && !d.blocked.has(c.playerId)).map(c => ({ ...c, since }));
  const extra = [...d.added].map(([id, at]) => { const c = d.strangers.find(x => x.playerId === id); return c ? { ...c, since: at } : null; })
    .filter((x): x is FriendCard & { since: number } => !!x);
  return [...base, ...extra];
}

function localList(): FriendsList {
  const d = ensureDb();
  const st = useGame.getState().state;
  const sent = sentToday(st);
  const all = everyone(st, d);
  const pick = (m: Map<string, number>) => [...m].map(([id, at]) => { const c = byId(all, id); return c ? { ...c, at } : null; })
    .filter((x): x is FriendCard & { at: number } => !!x);
  return {
    friends: localFriendCards(st, d).map(c => ({ ...c, sentToday: sent.includes(c.playerId) })).sort((a, b) => b.lastSeen - a.lastSeen),
    incoming: pick(d.incoming),
    outgoing: pick(d.outgoing),
    blocked: [...d.blocked].map(id => byId(all, id)).filter((c): c is FriendCard => !!c),
    me: { code: d.me }
  };
}

const isFriend = (st: St, d: LocalDb, id: string) => localFriendCards(st, d).some(c => c.playerId === id);

function localRequest(to: string): unknown {
  const d = ensureDb();
  const st = useGame.getState().state;
  const c = byId(everyone(st, d), to);
  if (!c) return 'Không tìm thấy người chơi này';
  if (d.blocked.has(c.playerId)) return 'Sếp đang chặn người này';
  if (isFriend(st, d, c.playerId)) return 'Hai người đã là bạn';
  if (localFriendCards(st, d).length >= friendsData.maxFriends) return `Danh sách đủ ${friendsData.maxFriends} bạn rồi`;
  // Bạn gốc bị gỡ thì kết lại ngay; người đang mời mình thì thành bạn luôn; còn lại vào hàng chờ.
  if (d.removed.delete(c.playerId)) return {};
  if (d.incoming.delete(c.playerId)) { d.added.set(c.playerId, gameNow()); return {}; }
  d.outgoing.set(c.playerId, gameNow());
  return {};
}

function localMove(id: string, how: 'accept' | 'decline' | 'remove' | 'block' | 'unblock'): unknown {
  const d = ensureDb();
  const st = useGame.getState().state;
  if (how === 'accept') {
    if (!d.incoming.has(id)) return 'Lời mời không còn';
    if (localFriendCards(st, d).length >= friendsData.maxFriends) return `Danh sách đủ ${friendsData.maxFriends} bạn rồi`;
    d.incoming.delete(id); d.added.set(id, gameNow());
  } else if (how === 'decline') {
    d.incoming.delete(id); d.outgoing.delete(id);
  } else if (how === 'remove') {
    d.added.delete(id); d.removed.add(id);
  } else if (how === 'block') {
    d.added.delete(id); d.incoming.delete(id); d.outgoing.delete(id); d.removed.add(id); d.blocked.add(id);
  } else d.blocked.delete(id);
  return {};
}

function localSearch(q: string): FriendCard[] {
  const d = ensureDb();
  const s = q.trim().toLowerCase();
  if (s.length < 2) return [];
  return everyone(useGame.getState().state, d)
    .filter(c => !d.blocked.has(c.playerId) && (c.code.toLowerCase() === s || c.name.toLowerCase().includes(s))).slice(0, 20);
}

let suggestTurn = -1;
function localSuggest(): FriendCard[] {
  const d = ensureDb();
  const st = useGame.getState().state;
  const recent = gameNow() - friendsData.onlineDays * 86400000;
  const free = d.strangers.filter(c => !isFriend(st, d, c.playerId) && !d.blocked.has(c.playerId) && !d.outgoing.has(c.playerId) && c.lastSeen >= recent);
  // Mỗi lần gọi xoay một vòng để nút Đổi lượt ra người khác.
  suggestTurn = (suggestTurn + 3) % Math.max(1, free.length);
  return [...free.slice(suggestTurn), ...free.slice(0, suggestTurn)].slice(0, friendsData.suggest);
}

function localTeam(id: string): FriendTeam | string {
  const d = ensureDb();
  const st = useGame.getState().state;
  const c = byId(everyone(st, d), id);
  if (!c) return 'Không tìm thấy người chơi này';
  // Đội phòng thủ giả: đội địch của ải người đó đang đứng (đã cân theo ải), tướng trợ giúp thay vào ô đầu; bỏ tên và cờ boss.
  const team: UnitInput[] = stageDef(Math.max(1, c.stage)).team.units.map(u => {
    const { boss: _b, name: _n, maxHp: _m, hp: _h, ...rest } = u;
    return rest;
  });
  const base = baseFriends(st).find(m => m.card.playerId === c.playerId);
  const h = base?.offers[0]?.unit ?? (c.helpers[0] ? helperUnit(c.helpers[0]) : null);
  if (h && team[0] && !team.some(u => u.heroId === h.heroId)) team[0] = { ...h, cell: team[0].cell };
  return { card: { flag: 'meo_luoi', greeting: 'moi_tra', ...c, power: Math.round(teamPower(team, content)) }, team };
}

function localHelpers(): BorrowOffer[] {
  const d = ensureDb();
  const st = useGame.getState().state;
  const ids = new Set(localFriendCards(st, d).map(c => c.playerId));
  // Core offline chỉ cho mượn tướng của bạn giả gốc (mockBorrowOffers), nên chỉ liệt kê các tướng đó.
  return baseFriends(st).filter(m => ids.has(m.card.playerId)).flatMap(m => m.offers.map(o => ({ ...o, friend: true })));
}

// Phần đọc state của core (Tim, tướng trợ giúp, lượt mượn)

/** Ngày game hôm nay (cùng cách core đếm theo ngày). */
export function friendsDay(now = gameNow()): string {
  return nxtCore.dayKey(now, nxtCore.defaultContent().economy.daily);
}
/** friendsToday của core nếu có (đủ luật: Tim được mượn không tính trần). */
function coreToday(st: St, now: number): { sent?: string[]; claimable?: number; claimed?: number; cap?: number; borrowLeft?: number } | null {
  const fn = coreFn('friendsToday');
  if (!fn) return null;
  try { return fn(st, now, nxtCore.defaultContent()) as ReturnType<typeof coreToday>; } catch { return null; }
}
/** Ai đã được tặng Tim hôm nay. */
export function sentToday(st: St, now = gameNow()): string[] {
  const f = st.friends;
  return f && f.day === friendsDay(now) ? f.sent : [];
}
/**
 * Hộp Tim: pending là số lượt chờ trong hộp, claimable là số Tim bấm Nhận hết lấy được ngay (core friendsToday: Tim được mượn không
 * tính trần), left là trần Tim quà hôm nay còn lại.
 */
export function heartBox(st: St, now = gameNow()): { pending: number; claimable: number; claimed: number; left: number; cap: number } {
  const f = st.friends;
  const cap = friendsData.heart.receiveCap;
  const claimed = f && f.day === friendsDay(now) ? f.claimed : 0;
  const pending = f?.inbox.length ?? 0;
  const left = Math.max(0, cap - claimed);
  const t = coreToday(st, now);
  const claimable = typeof t?.claimable === 'number' ? t.claimable : Math.min(pending * friendsData.heart.perFriend, left);
  return { pending, claimable, claimed, left, cap };
}
/** Lượt mượn tướng còn hôm nay. */
export function borrowLeft(st: St, now = gameNow()): number {
  const t = coreToday(st, now);
  if (typeof t?.borrowLeft === 'number') return t.borrowLeft;
  const f = st.friends;
  const used = f && f.day === friendsDay(now) ? f.borrowed : 0;
  return Math.max(0, friendsData.borrow.perDay - used);
}

/** Test: xóa bạn giả trong bộ nhớ. */
export function resetLocalFriends(): void { db = null; suggestTurn = -1; fallbackFriends = null; }
