// Dữ liệu Bảng Phong Thần: ghế offline tất định từ bảng bot Đấu Trường, tướng mạnh nhất của đội, nhánh online (thiếu hero thì
// tải đội, bảng ít người thì ghế trống).
import { describe, expect, it, vi } from 'vitest';
import type { BoardEntry, BoardResponse, BoardTeamResponse } from '@nxt/core';
import { arenaLadder, content } from '@nxt/data';
import { powerOf, unitStats } from '@nxt/sim';

const board = vi.hoisted(() => ({ res: null as BoardResponse | null, teams: {} as Record<string, BoardTeamResponse> }));
vi.mock('./boards', () => ({
  loadBoard: async () => board.res,
  loadBoardTeam: async (_b: string, id: string) => board.teams[id] ?? null,
  mockBoards: () => false
}));

import { heroOfUnits, loadPhongThan, offlineSeats } from './phongThan';

const arena = { season: 4, points: 1300 } as const;
const st = { arena } as unknown as Parameters<typeof offlineSeats>[0];

describe('Bảng Phong Thần, dữ liệu', () => {
  it('offline: ba bot đầu bảng mùa, tất định, tướng SSR khác nhau, lực chiến giảm theo hạng và không dưới mức sàn', () => {
    const a = offlineSeats(st, 50_000, new Set());
    expect(a).toEqual(offlineSeats(st, 50_000, new Set()));
    expect(a.map(s => s.name)).toEqual(arenaLadder(4, 1300).slice(0, 3).map(r => r.name));
    expect(a.map(s => s.rank)).toEqual([1, 2, 3]);
    expect(new Set(a.map(s => s.hero)).size).toBe(3);
    for (const s of a) expect(content.heroes[s.hero!]?.rarity).toBe('SSR');
    expect(a[0]!.power).toBeGreaterThan(a[1]!.power);
    expect(a[1]!.power).toBeGreaterThan(a[2]!.power);
    expect(offlineSeats(st, 0, new Set())[2]!.power).toBeGreaterThan(12_000);
    // Chỉ chọn trong tướng có tranh.
    const only = new Set(['lu_bo', 'quan_vu', 'trieu_van', 'na_tra']);
    for (const s of offlineSeats(st, 1, only)) expect(only.has(s.hero!)).toBe(true);
  });

  it('heroOfUnits: tướng lực chiến cao nhất, bỏ tướng lạ', () => {
    const team = [
      { heroId: 'quan_vu', cell: 1, level: 10, star: 1 },
      { heroId: 'lu_bo', cell: 4, level: 90, star: 5 },
      { heroId: 'khong_co', cell: 7, level: 999 }
    ];
    const known = team.slice(0, 2);
    const p = known.map(u => powerOf(unitStats(u, known, content)));
    expect(heroOfUnits(team)).toBe(p[1]! > p[0]! ? 'lu_bo' : 'quan_vu');
    expect(heroOfUnits([])).toBeUndefined();
  });

  it('offline khi không tải được bảng; online lấy hero của dòng, thiếu thì tải đội, bảng ít người thì ghế trống', async () => {
    board.res = null;
    expect((await loadPhongThan(st, 1000, new Set())).source).toBe('offline');

    const e = (rank: number, extra: Partial<BoardEntry> = {}): BoardEntry => ({ rank, playerId: `p${rank}`, name: `N${rank}`, score: 100 - rank, at: 1, ...extra });
    board.res = { board: 'arena', period: '4', top: [e(1, { hero: 'na_tra', power: 900 }), e(2, { avatar: 'quan_vu' })], me: null, updatedAt: 1 };
    board.teams = { p2: { playerId: 'p2', name: 'N2', power: 777, team: [{ heroId: 'trieu_van', cell: 1, level: 50 }] } };
    const d = await loadPhongThan(st, 1000, new Set());
    expect(d.source).toBe('online');
    expect(d.seats[0]).toMatchObject({ rank: 1, hero: 'na_tra', power: 900 });
    expect(d.seats[1]).toMatchObject({ rank: 2, hero: 'trieu_van', power: 777, avatar: 'quan_vu' });
    expect(d.seats[1]?.entry?.playerId).toBe('p2');
    expect(d.seats[2]).toBeNull();

    // Không có đội, không hero: dùng avatar.
    board.teams = {};
    expect((await loadPhongThan(st, 1000, new Set())).seats[1]?.hero).toBe('quan_vu');
  });
});
