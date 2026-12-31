// V19: Đấu trường bậc thang. Save v18 đã vào Đấu trường điểm đứng sau bảng bot (rank seats.size + 1), kỷ lục 0, seatDay
// khóa hiện tại, nhận một thư bù chốt sớm mùa đang chạy theo hạng điểm cũ (arenaSeasonEnd), season dời qua mùa đã trả; nạp lại không
// gửi thư lần hai. Save chưa vào giữ chưa vào. Save v19 giữ rank, bestRank, seatDay, foes, run.target hợp lệ, bỏ bản hỏng.
import { describe, expect, it } from 'vitest';
import { arenaData, arenaSeason, arenaSeasonEnd, economy, seatDayKey, seatSeasonReward } from '@nxt/data';
import { apply, freshState, makeCtx, migrate, offlineSeatFoes, STATE_VERSION } from '../src';
import type { PlayerState } from '../src';
import { dayKey } from '../src/reducers/daily';
import { NOW } from './helpers';

const content = makeCtx(NOW, 1).content;
const CUR = arenaSeason(dayKey(NOW, economy.daily), arenaData);
const json = (x: unknown) => JSON.stringify(x);
const arenaMails = (s: PlayerState) => s.mail.inbox.filter(m => m.source === 'arena');
const offer = { seed: 7, power: 50000, points: 1600, level: 40, star: 4 };

function v18(arena: Record<string, unknown>): Record<string, unknown> {
  return { ...freshState(NOW), v: 18, arena: { season: 0, points: 0, best: 0, wins: 0, losses: 0, refreshes: 0, offer: null, history: [], run: null, ...arena } };
}

describe('migrate v18 -> v19 (Đấu trường bậc thang)', () => {
  it('đang có điểm mùa hiện tại: đứng sau bảng bot, thư bù theo hạng điểm cũ, season sang mùa kế; nạp lại không gửi nữa', () => {
    const s = migrate(v18({ season: CUR, points: 1600, best: 1700, wins: 12, losses: 3, refreshes: 9, offer, rivals: [null, null, null] }), NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.arena).toMatchObject({
      rank: arenaData.seats.size + 1, seatDay: seatDayKey(NOW, arenaData), season: CUR + 1, points: 1600, wins: 12, losses: 3, offer: null
    });
    expect(s.arena.bestRank).toBeUndefined();
    expect(s.arena.rivals).toBeUndefined();
    const mails = arenaMails(s);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.reward).toEqual(arenaSeasonEnd(1600, arenaData).reward);
    expect(json(migrate(s, NOW))).toBe(json(s));
    // hết mùa hiện tại: không trả lần hai (season của nhánh đã ở mùa kế)
    const end = makeCtx(NOW + 7 * arenaData.seasonWeeks * 86400000, 1);
    const r = apply(s, { kind: 'claim_arena_season' }, end);
    expect(r.ok).toBe(false);
  });

  it('mùa cũ chưa chốt: thư bù cho mùa đó, season về mùa hiện tại (hết mùa này trả theo hạng)', () => {
    const s = migrate(v18({ season: CUR - 1, points: 1250, best: 1250, refreshes: 2 }), NOW);
    expect(s.arena.season).toBe(CUR);
    expect(arenaMails(s)).toHaveLength(1);
    expect(arenaMails(s)[0]!.reward).toEqual(arenaSeasonEnd(1250, arenaData).reward);
    const end = makeCtx(NOW + 7 * arenaData.seasonWeeks * 86400000, 1);
    const r = apply(s, { kind: 'claim_arena_season' }, end);
    expect(r.ok).toBe(true);
    if (r.ok) expect(arenaMails(r.state).at(-1)!.reward).toEqual(seatSeasonReward(arenaData.seats.size + 1, arenaData).reward);
  });

  it('chưa vào Đấu trường: giữ chưa vào, không thư', () => {
    const s = migrate(v18({}), NOW);
    expect(s.arena.rank).toBeUndefined();
    expect(s.arena.season).toBe(0);
    expect(arenaMails(s)).toHaveLength(0);
  });

  it('save v19 giữ rank, bestRank, seatDay, foes, run.target hợp lệ; bỏ bản hỏng', () => {
    const foes = JSON.parse(json(offlineSeatFoes(300, 3, NOW, content))) as NonNullable<PlayerState['arena']['foes']>;
    const run = { slot: 2, offer, seed: 99, season: CUR, at: NOW - 1, target: foes[2] };
    const good = { ...freshState(NOW), arena: { ...freshState(NOW).arena, season: CUR, rank: 300, bestRank: 250, seatDay: '2026-10-31', foes, run } };
    const s = migrate(good, NOW);
    expect(s.arena).toMatchObject({ rank: 300, bestRank: 250, seatDay: '2026-10-31', foes, run });
    expect(arenaMails(s)).toHaveLength(0);
    expect(json(migrate(s, NOW))).toBe(json(s));
    const bad = migrate({ ...good, arena: { ...good.arena, rank: -4, bestRank: 'x', seatDay: 'hôm qua', foes: [{ ...foes[0], team: [] }], run: { ...run, target: { rank: 0 } } } }, NOW);
    expect(bad.arena.rank).toBeUndefined();
    expect(bad.arena.bestRank).toBeUndefined();
    expect(bad.arena.seatDay).toBeUndefined();
    expect(bad.arena.foes).toBeUndefined();
    expect(bad.arena.run).toEqual({ slot: 2, offer, seed: 99, season: CUR, at: NOW - 1 });
    const brokenFoes = migrate({ ...good, arena: { ...good.arena, foes: [foes[0], { ...foes[1], kind: 'ghost' }] } }, NOW);
    expect(brokenFoes.arena.foes).toBeUndefined();
  });
});
