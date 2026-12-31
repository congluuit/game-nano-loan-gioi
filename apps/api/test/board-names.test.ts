// Kỳ của bảng (names.ts), số liệu boards.json, dòng gửi bảng của hook (hooks/leaderboard.ts) với lệnh core thật. Vitest thường.
import { describe, expect, it } from 'vitest';
import { apply, dayKey, freshState, makeCtx, withLineup } from '@nxt/core';
import type { CmdResult, PlayerState } from '@nxt/core';
import { arenaSeason, boardRewardOf, economy, endlessData, gateData, gateWaveAt, gateWeek, items, onlineBoards, validateOnlineBoards, campaignBoardParts, campaignBoardScore } from '@nxt/data';
import { boardName, boardPeriod, boardPeriodEndsAt, boardPeriodRange, gameDayStart, previousBoardPeriod } from '../src/names';
import { leaderboardPublishes } from '../src/objects/hooks/leaderboard';
import { periodLabel } from '../src/objects/board-settle';

const H = 3_600_000;
const D = 24 * H;
/** 12:00 giờ Việt Nam (thứ Tư). */
const NOW = Date.parse('2026-11-04T05:00:00Z');

describe('kỳ của bảng', () => {
  it('boardPeriod: số mùa, forever, số tuần Giữ Cổng, ngày game', () => {
    const day = dayKey(NOW, economy.daily);
    expect(day).toBe('2026-11-04');
    expect(boardPeriod('arena', NOW)).toBe(String(arenaSeason(day)));
    expect(boardPeriod('tower', NOW)).toBe('forever');
    expect(boardPeriod('gate', NOW)).toBe(String(gateWeek(day)));
    expect(boardPeriod('boss', NOW)).toBe('2026-11-04');
    expect(boardName('gate', boardPeriod('gate', NOW))).toBe(`gate:${gateWeek(day)}`);
  });

  it('đổi kỳ đúng mốc 05:00 giờ Việt Nam (22:00 UTC)', () => {
    const reset = gameDayStart('2026-11-05');
    expect(reset).toBe(Date.parse('2026-11-04T22:00:00Z'));
    expect(boardPeriod('boss', reset - 1)).toBe('2026-11-04');
    expect(boardPeriod('boss', reset)).toBe('2026-11-05');
    expect(boardPeriodEndsAt('boss', '2026-11-04')).toBe(reset);
  });

  it('tuần Giữ Cổng và mùa đấu trường: khoảng liền nhau, chứa now, kỳ trước nối đúng', () => {
    for (const board of ['gate', 'arena', 'boss'] as const) {
      const p = boardPeriod(board, NOW);
      const r = boardPeriodRange(board, p)!;
      expect(r.start).toBeLessThanOrEqual(NOW);
      expect(r.end).toBeGreaterThan(NOW);
      expect(boardPeriod(board, r.start)).toBe(p);
      expect(boardPeriod(board, r.end - 1)).toBe(p);
      expect(boardPeriod(board, r.end)).not.toBe(p);
      const prev = previousBoardPeriod(board, NOW)!;
      expect(boardPeriodRange(board, prev)!.end).toBe(r.start);
    }
    const g = boardPeriodRange('gate', boardPeriod('gate', NOW))!;
    expect(g.end - g.start).toBe(7 * D);
    // Tuần Giữ Cổng bắt đầu thứ Hai 05:00 như gateWeek (epoch là thứ Hai).
    expect(new Date(g.start + 7 * H).getUTCDay()).toBe(1);
    expect(gateWeek(dayKey(g.start, economy.daily), gateData)).toBe(Number(boardPeriod('gate', NOW)));
  });

  it('mùa Ải Vô Tận: 28 ngày, trước ngày mở là mùa 0, khoảng nối liền', () => {
    const open = Date.parse(endlessData.epoch);
    expect(boardPeriod('endless', NOW)).toBe('0');
    expect(boardPeriod('endless', open)).toBe('1');
    expect(boardPeriodRange('endless', '1')).toEqual({ start: open, end: open + 28 * D });
    expect(previousBoardPeriod('endless', open + 28 * D)).toBe('1');
    expect(boardPeriodRange('endless', 'abc')).toBeNull();
  });

  it('bảng trọn đời không có kỳ trước, không kết thúc; khóa hỏng thì null', () => {
    expect(boardPeriodRange('tower', 'forever')).toBeNull();
    expect(boardPeriodEndsAt('tower', 'forever')).toBeUndefined();
    expect(previousBoardPeriod('tower', NOW)).toBeNull();
    expect(boardPeriodRange('arena', 'abc')).toBeNull();
    expect(boardPeriodRange('gate', '-1')).toBeNull();
    expect(boardPeriodRange('boss', 'abc')).toBeNull();
  });

  it('periodLabel: ngày thành dd/mm/yyyy, số giữ nguyên', () => {
    expect(periodLabel('2026-11-04')).toBe('04/11/2026');
    expect(periodLabel('43')).toBe('43');
  });
});

describe('boards.json', () => {
  it('hợp lệ: bậc tăng dần, vật phẩm có thật, bảng có thưởng thì có chữ thư', () => {
    expect(validateOnlineBoards(new Set(Object.keys(items)))).toEqual([]);
  });

  it('boardRewardOf: bậc đầu có upTo lớn hơn hoặc bằng hạng, ngoài bậc thì rỗng, tháp không thưởng', () => {
    const tiers = onlineBoards.boards.gate.rewards!;
    expect(boardRewardOf('gate', 1)).toEqual(tiers[0]!.reward);
    expect(boardRewardOf('gate', tiers[0]!.upTo + 1)).toEqual(tiers[1]!.reward);
    expect(boardRewardOf('gate', tiers.at(-1)!.upTo)).toEqual(tiers.at(-1)!.reward);
    expect(boardRewardOf('gate', tiers.at(-1)!.upTo + 1)).toEqual([]);
    expect(boardRewardOf('gate', 0)).toEqual([]);
    expect(boardRewardOf('tower', 1)).toEqual([]);
    expect(onlineBoards.boards.arena.mode).toBe('set');
  });
});

describe('hook leaderboard: dòng gửi bảng', () => {
  const ctx = makeCtx(NOW, 7, true);
  const run = (s: PlayerState, cmd: Parameters<typeof apply>[1]) => {
    const r = apply(s, cmd, ctx);
    if (!r.ok) throw new Error(r.error);
    return r;
  };
  const noResult: CmdResult = { reward: [], cost: [] };
  const base = (): PlayerState => {
    const s = freshState(NOW);
    return { ...s, profile: { ...s.profile, name: 'Người Thử', avatar: 'av_a', frame: 'fr_b' } };
  };

  it('tầng tháp tăng thì gửi tầng mới lên tower:forever kèm hồ sơ và đội tháp; không tăng thì không gửi', () => {
    const s0 = base();
    const heroes = Object.keys(s0.heroes);
    const s1 = withLineup(s0, 'tower', [{ heroId: heroes[0]!, cell: 1 }]);
    const r = run(s1, { kind: 'dev_set_tower', tower: 'main', floor: 12 });
    const out = leaderboardPublishes(s1, r.state, r.result, 'p1', NOW);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ board: 'tower', period: 'forever', entry: { playerId: 'p1', name: 'Người Thử', avatar: 'av_a', frame: 'fr_b', score: 12, at: NOW } });
    expect(out[0]!.entry.team).toHaveLength(1);
    expect(out[0]!.entry.power).toBeGreaterThan(0);
    expect(leaderboardPublishes(r.state, r.state, noResult, 'p1', NOW)).toEqual([]);
    const down = run(r.state, { kind: 'dev_set_tower', tower: 'main', floor: 3 });
    expect(leaderboardPublishes(r.state, down.state, down.result, 'p1', NOW)).toEqual([]);
  });

  it('thắng ải mới thì gửi số ải đã qua lên campaign:forever kèm đội chiến dịch; đánh lại ải cũ không gửi', () => {
    const s0 = base();
    const r = run(s0, { kind: 'win_stage', stage: s0.campaign.cleared + 1 });
    const out = leaderboardPublishes(s0, r.state, r.result, 'p3', NOW);
    expect(out).toHaveLength(1);
    // win_stage thẳng (không qua trận xác thực) không có thời gian: tính chậm nhất.
    expect(out[0]).toMatchObject({ board: 'campaign', period: 'forever', entry: { playerId: 'p3', name: 'Người Thử', score: campaignBoardScore(r.state.campaign.cleared), at: NOW } });
    const again = run(r.state, { kind: 'win_stage', stage: 1 });
    expect(leaderboardPublishes(r.state, again.state, again.result, 'p3', NOW)).toEqual([]);
    // Thắng qua submit_battle có meta.time: ải mới gửi kèm thời gian; đánh lại đúng ải xa nhất cũng gửi (phá kỷ lục thời gian),
    // đánh lại ải thấp hơn hay thua thì không.
    const top = r.state.campaign.cleared;
    const timed = (stage: number, win = true): CmdResult => ({ reward: [], cost: [], meta: { stage, win, time: 41.25 } });
    expect(leaderboardPublishes(r.state, r.state, timed(top), 'p3', NOW)[0]!.entry.score).toBe(campaignBoardScore(top, 41.25));
    expect(leaderboardPublishes(r.state, r.state, timed(top - 1), 'p3', NOW)).toEqual([]);
    expect(leaderboardPublishes(r.state, r.state, timed(top, false), 'p3', NOW)).toEqual([]);
  });

  it('Ải Vô Tận: lên tầng thì gửi điểm gộp tầng, thời gian lên bảng của mùa; sang mùa cũng gửi; đứng yên thì không', () => {
    const s0 = base();
    const at = (season: number, floor: number): PlayerState => ({ ...s0, endless: { season, floor, prev: 0, best: floor } });
    const win: CmdResult = { reward: [], cost: [], meta: { win: true, floor: 7, time: 33.3 } };
    const out = leaderboardPublishes(at(1, 6), at(1, 7), win, 'p9', NOW);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ board: 'endless', period: '1', entry: { playerId: 'p9', score: campaignBoardScore(7, 33.3) } });
    expect(leaderboardPublishes(s0, at(1, 20), noResult, 'p9', NOW)[0]!.entry.score).toBe(campaignBoardScore(20));
    expect(leaderboardPublishes(at(1, 40), at(2, 3), noResult, 'p9', NOW)[0]).toMatchObject({ period: '2', entry: { score: campaignBoardScore(3) } });
    expect(leaderboardPublishes(at(1, 7), at(1, 7), noResult, 'p9', NOW)).toEqual([]);
  });

  it('điểm Vượt Ải: ải xa hơn luôn trên, bằng ải thì nhanh hơn trên, thời gian không rõ là chậm nhất; tách lại đúng', () => {
    expect(campaignBoardScore(31, 89.9)).toBeGreaterThan(campaignBoardScore(30, 0));
    expect(campaignBoardScore(30, 20)).toBeGreaterThan(campaignBoardScore(30, 20.1));
    expect(campaignBoardScore(30, 90)).toBeGreaterThan(campaignBoardScore(30));
    expect(campaignBoardParts(campaignBoardScore(30, 41.25))).toEqual({ stage: 30, time: 41.3 });
    expect(campaignBoardParts(campaignBoardScore(30))).toEqual({ stage: 30, time: null });
    expect(campaignBoardParts(0)).toEqual({ stage: 0, time: null });
  });

  it('nộp lượt Giữ Cổng thì gửi điểm lượt lên tuần của lượt, đội cổng rỗng thì dùng đội chiến dịch', () => {
    const diff = gateData.difficulties[0]!;
    const s0 = { ...base(), campaign: { ...base().campaign, cleared: diff.unlockStage }, items: { ...base().items, [gateData.ticket]: 3 } };
    const started = run(s0, { kind: 'gate_start', difficulty: diff.id }).state;
    const r = run(started, { kind: 'gate_submit', difficulty: diff.id, waves: 6, gateHp: 0, time: gateWaveAt(7, gateData) + 4, win: false });
    const score = r.result.meta?.['score'];
    expect(typeof score).toBe('number');
    const out = leaderboardPublishes(started, r.state, r.result, 'p2', NOW);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ board: 'gate', period: String(started.gate.run!.week), entry: { score, playerId: 'p2' } });
    expect(out[0]!.entry.team?.length).toBe(started.lineups.campaign.filter(x => started.heroes[x.heroId]).length);
    // Lượt mở tuần trước, nộp sau mốc đổi tuần: vẫn tính vào tuần của lượt.
    const old = { ...started, gate: { ...started.gate, run: { ...started.gate.run!, week: started.gate.run!.week - 1 } } };
    const late = leaderboardPublishes(old, r.state, r.result, 'p2', NOW + 7 * D);
    expect(late[0]!.period).toBe(String(started.gate.run!.week - 1));
    // Đóng lượt không có điểm (dev_set_gate clearRun): không gửi.
    const cleared = run(started, { kind: 'dev_set_gate', difficulty: diff.id, clearRun: true });
    expect(leaderboardPublishes(started, cleared.state, cleared.result, 'p2', NOW)).toEqual([]);
  });
});
