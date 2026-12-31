// Gọi Chợ Phiên. Giao kiện, giành, trông hộ là lệnh core qua marketCmd; ở đây thêm danh sách sạp hàng xóm.
// Bản dev có `?mockmarket=1` (nhớ trong sessionStorage, mockmarket=0 tắt): hàng xóm giả, lệnh chạy ở máy như thể có server.
import { apply, defaultContent, makeCtx, marketMinutes } from '@nxt/core';
import type { ApplyResult, Command, MarketExt, MarketNeighbor } from '@nxt/core';
import { content, economy, marketData, marketSession } from '@nxt/data';
import { hashSeed, Rng } from '@nxt/sim';
import { gameNow, useGame } from '../app/store';
import { apiEnabled } from './api';
import { call } from './friends';
import type { FriendsResult } from './friends';
import { shownHeroes } from './releasedHeroes';

export function mockMarket(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    const q = new URLSearchParams(location.search).get('mockmarket');
    if (q !== null) sessionStorage.setItem('nxt-mockmarket', q);
    return sessionStorage.getItem('nxt-mockmarket') === '1';
  } catch { return false; }
}

export const marketOnline = (): boolean => apiEnabled() || mockMarket();

let cached: { key: string; at: number; items: MarketNeighbor[] } | null = null;
const FRESH_MS = 60_000;

/** Danh sách nhớ một phút để đổi tab, vào lại màn không đọc lại server. */
export async function loadStreet(force = false): Promise<FriendsResult<MarketNeighbor[]>> {
  if (mockMarket()) return { ok: true, data: mocks() };
  const key = marketSession(gameNow(), economy.daily).id;
  if (!force && cached?.key === key && Date.now() - cached.at < FRESH_MS) return { ok: true, data: cached.items };
  const r = await call<{ items?: MarketNeighbor[] }>('/v1/market/street');
  if (!r.ok) return r;
  // Tướng máy này chưa biết thì bỏ kiện, bỏ người giữ đó.
  const items = (Array.isArray(r.data.items) ? r.data.items : []).map(n => ({
    ...n, stall: { ...n.stall, crates: n.stall.crates.filter(c => content.heroes[c.h]), units: n.stall.units.filter(u => content.heroes[u.heroId]) }
  }));
  cached = { key, at: Date.now(), items };
  return { ok: true, data: items };
}

export function dropStreet(): void { cached = null; }

export async function marketCmd(cmd: Command): Promise<ApplyResult> {
  const g = useGame.getState();
  if (!mockMarket()) return g.dispatchAsync(cmd);
  const ext: MarketExt = cmd.kind === 'market_guard' ? { guard: { name: mocks().find(n => n.id === cmd.friend)?.name ?? '' } } : {};
  const r = apply(g.state, cmd, { ...makeCtx(gameNow(), Date.now() >>> 0), dev: true, ext: { market: ext } });
  if (r.ok) useGame.setState({ state: r.state });
  return r;
}

const NAMES = ['Tổ Trưởng Trực Đêm', 'Kế Toán Trưởng', 'Hai Lúa', 'Bé Na', 'Sếp Tổng', 'Thực Tập Sinh', 'Chị Hàng Xôi'];
let mockList: { s: string; items: MarketNeighbor[] } | null = null;

function mocks(): MarketNeighbor[] {
  const now = gameNow(), s = marketSession(now, economy.daily).id, c = defaultContent();
  if (mockList?.s === s) return mockList.items;
  const rng = new Rng(hashSeed('mock-market', s)), heroes = shownHeroes();
  const debts = useGame.getState().state.market?.debts ?? [];
  const items = NAMES.map((name, i): MarketNeighbor => {
    const pick = Array.from({ length: 6 }, (_, k) => heroes[(i * 11 + k * 7) % heroes.length]!);
    const crates = pick.slice(0, i === 5 ? 0 : 3 + (i % 4)).map((h, k) => {
      const t = 1 + rng.int(5);
      return { s, i: k, t, h, end: now + Math.round(marketMinutes(t, h, c) * 60_000 * (0.25 + rng.next() * 0.7)) };
    });
    return {
      id: `mock-${i}`, name, ...(i < 2 ? { friend: true } : {}), ...(debts.some(d => d.by === `mock-${i}`) ? { debt: true } : {}),
      stall: {
        crates, units: pick.slice(0, marketData.raid.team).map((heroId, k) => ({ heroId, cell: [1, 0, 7][k]!, level: 40 + i * 10 })), power: 42_000 + i * 9_000,
        until: Math.max(0, ...crates.map(x => x.end)), safe: i === 3 ? now + 50 * 60_000 : 0, level: 1 + (i % 3)
      }
    };
  });
  mockList = { s, items };
  return items;
}
