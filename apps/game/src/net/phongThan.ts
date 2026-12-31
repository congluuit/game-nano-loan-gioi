// Dữ liệu Bảng Phong Thần (đề xuất 1): ba người đứng đầu, mỗi người một tướng mạnh nhất.
// Nguồn: bảng Đấu Trường mùa của server (chưa có bảng lực chiến riêng). Dòng bảng có `hero` (tướng lực chiến cao nhất trong
// đội phòng thủ, server tính ở board-core); dòng thiếu thì tải đội (loadBoardTeam) và tự tính, vẫn thiếu thì dùng avatar.
// Online mà bảng ít hơn ba người thì ghế còn lại trống (không trộn bot với người thật).
// Offline (không có phiên hay lỗi mạng): ba bot đầu bảng Đấu Trường bot của mùa (arenaLadder, như tab Bảng ở màn Đấu Trường),
// tướng chọn tất định theo tên bot trong các tướng SSR có tranh, lực chiến bằng lực chiến đội người chơi nhân 1,85, 1,55, 1,35.
// Bản dev `?mockboards=1` đi qua loadBoard nên có dữ liệu giả (net/boards.ts, có hero).
import type { BoardEntry, PlayerState } from '@nxt/core';
import { arenaLadder, content } from '@nxt/data';
import { hashSeed, powerOf, unitStats } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { loadBoard, loadBoardTeam, mockBoards } from './boards';
import { shownHeroes } from './releasedHeroes';

export interface PhongSeat {
  rank: 1 | 2 | 3;
  name: string;
  /** Tướng đứng bục (tranh splash); null là không biết, khung vẽ chân dung avatar nếu có. */
  hero: string | null;
  avatar?: string;
  power: number;
  /** Dòng bảng thật (online, mock): có thì chạm xem đội được. */
  entry?: BoardEntry;
}

export interface PhongData {
  source: 'online' | 'mock' | 'offline';
  /** Ba ghế theo hạng 1, 2, 3; null là ghế trống. */
  seats: (PhongSeat | null)[];
}

const known = (id: string | undefined): id is string => !!id && !!content.heroes[id] && !content.heroes[id]!.monster;

/** Tướng có lực chiến cao nhất trong đội (bằng nhau thì người đứng trước), như board-core phía server. */
export function heroOfUnits(team: readonly UnitInput[]): string | undefined {
  const list = team.filter(u => known(u.heroId));
  let best: string | undefined;
  let bestPower = -1;
  for (const u of list) {
    let p: number;
    try { p = powerOf(unitStats(u, list, content)); } catch { continue; }
    if (p > bestPower) { bestPower = p; best = u.heroId; }
  }
  return best;
}

const POWER_SCALE = [1.85, 1.55, 1.35];
const OFFLINE_BASE_POWER = 12_000;

/** Ba ghế offline từ bảng bot Đấu Trường của mùa; heroes là danh sách tướng có tranh để chọn. */
export function offlineSeats(state: Pick<PlayerState, 'arena'>, myPower: number, splash: ReadonlySet<string>): PhongSeat[] {
  const season = Math.max(1, state.arena.season || 1);
  const ladder = arenaLadder(season, state.arena.points || 1000).slice(0, 3);
  const pool = shownHeroes().filter(id => known(id) && content.heroes[id]!.rarity === 'SSR' && (splash.size === 0 || splash.has(id)));
  const used = new Set<string>();
  const base = Math.max(OFFLINE_BASE_POWER, myPower);
  return ladder.map((row, i) => {
    let k = hashSeed(`phongthan:${season}:${row.name}`) % Math.max(1, pool.length);
    while (pool.length > used.size && used.has(pool[k]!)) k = (k + 1) % pool.length;
    const hero = pool[k] ?? null;
    if (hero) used.add(hero);
    const jitter = 1 + ((hashSeed(`phongthan-p:${row.name}`) % 60) - 30) / 1000;
    return { rank: (i + 1) as 1 | 2 | 3, name: row.name, hero, avatar: hero ?? undefined, power: Math.round(base * POWER_SCALE[i]! * jitter) };
  });
}

/** Ghế từ dòng bảng thật; thiếu hero thì tải đội để tính. */
async function seatOf(e: BoardEntry): Promise<PhongSeat> {
  let hero = known(e.hero) ? e.hero : undefined;
  let power = e.power ?? 0;
  if (!hero) {
    const t = await loadBoardTeam('arena', e.playerId);
    if (t) { hero = heroOfUnits(t.team); power ||= t.power; }
  }
  hero ??= known(e.avatar) ? e.avatar : undefined;
  return { rank: e.rank as 1 | 2 | 3, name: e.name, hero: hero ?? null, avatar: e.avatar, power, entry: e };
}

export async function loadPhongThan(state: Pick<PlayerState, 'arena'>, myPower: number, splash: ReadonlySet<string>): Promise<PhongData> {
  const res = await loadBoard('arena');
  if (!res) return { source: 'offline', seats: offlineSeats(state, myPower, splash) };
  const top = res.top.filter(e => e.rank >= 1 && e.rank <= 3);
  const seats = await Promise.all([1, 2, 3].map(r => {
    const e = top.find(x => x.rank === r);
    return e ? seatOf(e) : Promise.resolve(null);
  }));
  return { source: mockBoards() ? 'mock' : 'online', seats };
}
