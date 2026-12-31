// Gọi route Ra Đề. Đăng đề và nộp trận giải đi qua store.dispatchAsync, không ở đây.
// Bản dev có `?mockugc=1` (nhớ trong sessionStorage, mockugc=0 tắt): danh sách đề giả, trận giải chạy ở máy, không gọi server.
import type { Slot, UgcItem, UgcList, UgcPage } from '@nxt/core';
import { content, ugcData } from '@nxt/data';
import type { UgcTitle } from '@nxt/data';
import { Rng } from '@nxt/sim';
import { gameNow } from '../app/store';
import { call } from './friends';
import type { FriendsResult } from './friends';
import { shownHeroes } from './releasedHeroes';

export type UgcResult<T> = FriendsResult<T>;

export function mockUgc(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    const q = new URLSearchParams(location.search).get('mockugc');
    if (q !== null) sessionStorage.setItem('nxt-mockugc', q);
    return sessionStorage.getItem('nxt-mockugc') === '1';
  } catch { return false; }
}

const STATES: readonly UgcItem['state'][] = ['open', 'hidden', 'closed', 'old'];
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Đề hỏng hoặc có tướng máy này chưa biết thì bỏ. */
export function parseUgcItem(d: unknown): UgcItem | null {
  const x = obj(d), o = obj(x['owner']);
  const title = x['title'], defense = x['defense'], basket = x['basket'];
  if (typeof x['id'] !== 'string' || !Array.isArray(title) || title.length !== 2 || !Array.isArray(defense) || !Array.isArray(basket)) return null;
  const slots = defense.map(s => ({ heroId: String(obj(s)['heroId']), cell: num(obj(s)['cell']) }));
  if (slots.some(s => !content.heroes[s.heroId]) || basket.some(id => typeof id !== 'string' || !content.heroes[id])) return null;
  const text = (k: 'avatar' | 'frame') => (typeof o[k] === 'string' ? { [k]: o[k] } : {});
  return {
    id: x['id'], title: [String(title[0]), String(title[1])], at: num(x['at']),
    owner: { id: typeof o['id'] === 'string' ? o['id'] : '', name: typeof o['name'] === 'string' ? o['name'] : '', ...text('avatar'), ...text('frame') },
    defense: slots, basket: basket as string[], players: num(x['players']), fun: num(x['fun']), hard: num(x['hard']),
    own: x['own'] === true, solved: x['solved'] === true, tried: x['tried'] === true, rated: x['rated'] === true, reported: x['reported'] === true,
    picked: x['picked'] === true, state: STATES.includes(x['state'] as UgcItem['state']) ? (x['state'] as UgcItem['state']) : 'open'
  };
}

const items = (v: unknown): UgcItem[] => (Array.isArray(v) ? v.map(parseUgcItem).filter((x): x is UgcItem => !!x) : []);

async function one(r: Promise<UgcResult<unknown>>): Promise<UgcResult<UgcItem>> {
  const x = await r;
  if (!x.ok) return x;
  const item = parseUgcItem(x.data);
  return item ? { ok: true, data: item } : { ok: false, error: 'Đề này cần bản game mới hơn, tải lại rồi thử nhé' };
}

export async function loadUgc(tab: UgcList, page: number): Promise<UgcResult<UgcPage>> {
  if (mockUgc()) return mockPage(tab, page);
  const r = await call<unknown>(`/v1/ugc/list?tab=${tab}&page=${page}`);
  return r.ok ? { ok: true, data: { items: items(obj(r.data)['items']), more: obj(r.data)['more'] === true } } : r;
}

export async function loadMyUgc(): Promise<UgcResult<UgcItem[]>> {
  if (mockUgc()) return { ok: true, data: mocks().filter(m => m.own) };
  const r = await call<unknown>('/v1/ugc/mine');
  return r.ok ? { ok: true, data: items(obj(r.data)['items']) } : r;
}

export function loadUgcItem(id: string): Promise<UgcResult<UgcItem>> {
  if (mockUgc()) return mockSet(id, {});
  return one(call<unknown>(`/v1/ugc/${encodeURIComponent(id)}`));
}

export function rateUgc(id: string, fun: number, hard: number): Promise<UgcResult<UgcItem>> {
  if (mockUgc()) return mockSet(id, { rated: true, fun, hard });
  return one(call<unknown>(`/v1/ugc/${encodeURIComponent(id)}/rate`, 'POST', { fun, hard }));
}

export async function reportUgc(id: string, reason: string): Promise<UgcResult<unknown>> {
  if (mockUgc()) return mockSet(id, { reported: true });
  return call(`/v1/ugc/${encodeURIComponent(id)}/report`, 'POST', { reason });
}

export async function closeUgc(id: string): Promise<UgcResult<unknown>> {
  if (mockUgc()) return mockSet(id, { state: 'closed' });
  return call(`/v1/ugc/${encodeURIComponent(id)}/close`, 'POST');
}

let mockList: UgcItem[] | null = null;
const MOCK_NAMES = ['Tổ Trưởng Trực Đêm', 'Kế Toán Trưởng', 'Hai Lúa', 'Sếp Tổng', 'Bé Na', 'Thực Tập Sinh'];

function mocks(): UgcItem[] {
  if (mockList) return mockList;
  const rng = new Rng(67), heroes = shownHeroes();
  const some = (n: number): string[] => {
    const left = [...heroes];
    return Array.from({ length: n }, () => left.splice(rng.int(left.length), 1)[0]!);
  };
  return mockList = Array.from({ length: 16 }, (_, i): UgcItem => {
    const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const defense: Slot[] = some(3 + (i % 3)).map(heroId => ({ heroId, cell: cells.splice(rng.int(cells.length), 1)[0]! }));
    const pick = (a: string[]) => a[rng.int(a.length)]!;
    const title: UgcTitle = [pick(ugcData.titles.a), pick(ugcData.titles.b)];
    const players = i % 5 === 3 ? 0 : 3 + rng.int(80);
    const own = i === 4 || i === 9;
    return {
      id: `mock${i}`, title, at: gameNow() - i * 3_600_000, owner: { id: `mock:${i % 6}`, name: MOCK_NAMES[i % 6]! }, defense, basket: some(ugcData.basket),
      players, fun: players ? 2.5 + rng.int(25) / 10 : 0, hard: players ? 1.5 + rng.int(35) / 10 : 0,
      own, solved: i === 2, tried: i === 2 || i === 5, rated: false, reported: false, picked: i % 4 === 0, state: 'open'
    };
  });
}

function mockPage(tab: UgcList, page: number): Promise<UgcResult<UgcPage>> {
  const all = mocks().filter(m => m.state === 'open' && (tab === 'pick' ? m.picked : tab === 'friends' ? !m.own && Number(m.id.slice(4)) % 6 === 2 : true));
  if (tab === 'hot') all.sort((a, b) => b.fun - a.fun);
  const from = page * ugcData.pageSize;
  return Promise.resolve({ ok: true, data: { items: all.slice(from, from + ugcData.pageSize), more: all.length > from + ugcData.pageSize } });
}

export function mockAdd(d: { title: UgcTitle; defense: Slot[]; basket: string[] }): { ok: true } {
  mocks().unshift({
    id: `mock${mocks().length}`, title: d.title, at: gameNow(), owner: { id: 'me', name: '' }, defense: d.defense, basket: d.basket,
    players: 0, fun: 0, hard: 0, own: true, solved: false, tried: false, rated: false, reported: false, picked: false, state: 'open'
  });
  return { ok: true };
}

/** Sửa một đề giả rồi trả về đề mới. */
export function mockSet(id: string, patch: Partial<UgcItem>): Promise<UgcResult<UgcItem>> {
  const list = mocks(), i = list.findIndex(m => m.id === id);
  if (i < 0) return Promise.resolve({ ok: false, error: 'Đề này không còn mở nữa' });
  list[i] = { ...list[i]!, ...patch };
  return Promise.resolve({ ok: true, data: list[i]! });
}
