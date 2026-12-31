// Đánh nhanh Đấu trường (arena_quick) ở server. Hook Đấu trường khóa ghế như arena_fight, rồi chạy trước đúng trận core sẽ
// chạy (arena/seats.ts quickResolveReq) để xin bậc thang xét chỗ. Ở đây kiểm phần thuần: loại việc, thắng thua hook tính trùng với
// kết quả core khi chạy lệnh với cùng ghế khóa.
import { describe, expect, it } from 'vitest';
import { apply, dayKey, freshState, makeCtx, offlineSeatFoes } from '@nxt/core';
import type { Command, PlayerState } from '@nxt/core';
import { arenaData, economy, unlockData, vipData } from '@nxt/data';
import { quickResolveReq, seatsKind, seatsRequest } from '../src/arena/seats';

const NOW = Date.UTC(2026, 10, 11, 4, 0, 0);
const OPEN = unlockData.features.find(f => f.id === arenaData.feature)!.stage;

function ready(): PlayerState {
  const s = freshState(NOW);
  return {
    ...s, campaign: { ...s.campaign, cleared: OPEN }, daily: { ...s.daily, date: dayKey(NOW, economy.daily) },
    items: { ...s.items, [arenaData.ticket]: 5, vip_exp: vipData.levels[1]!.exp },
    arena: { ...s.arena, wins: 1, rank: 400 }
  };
}

describe('arena_quick ở server', () => {
  it('loại việc quick, khóa ghế như fight', () => {
    const s = ready();
    const cmd: Command = { kind: 'arena_quick', slot: 0 };
    expect(seatsKind(cmd, s, NOW)).toBe('quick');
    const { req } = seatsRequest('quick', cmd, s, 'p1', NOW, true);
    expect(req.lockSlot).toBe(0);
  });

  it('thắng thua hook tính trùng với core chạy lệnh với cùng ghế khóa', () => {
    const s = ready();
    const lock = offlineSeatFoes(400, 7, NOW, makeCtx(NOW, 1).content)[0]!;
    const cmd: Command = { kind: 'arena_quick', slot: 0 };
    const q = quickResolveReq(cmd, s, 'p1', NOW, lock);
    expect(q).not.toBeNull();
    expect(q!.req.resolve).toMatchObject({ targetRank: lock.rank, win: q!.win });
    const rank = q!.win ? lock.rank : 400;
    const ctx = { ...makeCtx(NOW, 999), ext: { arena: { candidates: [], seats: { rank: 400, lock, result: { rank, swapped: q!.win } } } } };
    const r = apply(s, cmd, ctx);
    if (!r.ok) throw new Error(r.error);
    expect(r.result.meta?.['win']).toBe(q!.win);
    expect(r.state.arena.rank).toBe(rank);
  });

  it('không có ghế khóa hay lệnh khác thì không xét', () => {
    expect(quickResolveReq({ kind: 'arena_quick', slot: 0 }, ready(), 'p1', NOW, null)).toBeNull();
    expect(quickResolveReq({ kind: 'arena_fight', slot: 0 }, ready(), 'p1', NOW, null)).toBeNull();
  });
});
