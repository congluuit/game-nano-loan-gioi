// Tháp tự leo (climbPlan.ts, TowerClimb.tsx): trận thật chạy không vẽ rồi nộp bằng submit_battle như trận thường, reducer
// chạy lại trận và phát thưởng tầng; kịch bản rút gọn lấy số từ BattleLog; câu thoại đúng giọng và độ dài.
import { describe, expect, it } from 'vitest';
import { apply, battleInputFor, battleStats, defaultContent, freshState, makeCtx } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { MAIN_TOWER, towerFloor } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import { clashFromLog, isStreakMark, LOSS_LINES, lossLine, mergeReward, rulesKey, STREAK_LINES, streakLine } from './climbPlan';

const NOW = Date.UTC(2026, 10, 1, 3, 0, 0);
const content = defaultContent();

function ready(): PlayerState {
  const s = freshState(NOW);
  // Tướng khởi điểm cấp 1 thua cả tầng 1: nâng cấp như người chơi đã qua 300 ải.
  const heroes = Object.fromEntries(Object.entries(s.heroes).map(([id, h]) => [id, { ...h, level: 60 }]));
  return {
    ...s,
    heroes,
    campaign: { ...s.campaign, cleared: 300 },
    lineups: {
      ...s.lineups,
      tower: [
        { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 4 },
        { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
      ]
    }
  };
}

/** Một tầng như TowerClimb làm: start_battle, sim không vẽ, submit_battle. */
function fightFloor(state: PlayerState, floor: number, seed: number, forge = false) {
  const ctx = makeCtx(NOW + seed * 1000, seed);
  const started = apply(state, { kind: 'start_battle', spec: { mode: 'tower', tower: MAIN_TOWER, floor } }, ctx);
  if (!started.ok) throw new Error(started.error);
  const session = started.state.battle.session!;
  const log = simulateBattle(battleInputFor(started.state, session, content), content.sim);
  const winner = forge ? (log.winner === 0 ? 1 : 0) : log.winner;
  const sub = apply(started.state, {
    kind: 'submit_battle', battleId: session.id, inputs: log.inputs ?? [],
    summary: { winner, duration: log.duration, ...battleStats(log) }
  }, ctx);
  return { log, sub };
}

describe('tự leo: trận thật và lệnh như trận thường', () => {
  it('ba tầng liền: thắng theo sim, reducer lên tầng và phát thưởng', () => {
    let state = ready();
    let total: { item: string; qty: number }[] = [];
    for (let floor = 1; floor <= 3; floor++) {
      const { log, sub } = fightFloor(state, floor, floor);
      expect(log.winner).toBe(0);
      if (!sub.ok) throw new Error(sub.error);
      expect(sub.result.meta?.['win']).toBe(true);
      expect(sub.result.meta?.['rejected']).toBeUndefined();
      expect(sub.state.tower.floor).toBe(floor);
      expect(sub.result.reward).toEqual(towerFloor(floor, content.tower)!.reward);
      total = mergeReward(total, sub.result.reward);
      state = sub.state;
    }
    // Cộng dồn đúng tổng thưởng ba tầng.
    const want = [1, 2, 3].reduce((acc, f) => mergeReward(acc, towerFloor(f, content.tower)!.reward), [] as { item: string; qty: number }[]);
    expect(total).toEqual(want);
  });

  it('tóm tắt sai với trận thật thì bị từ chối, không lên tầng', () => {
    const { sub } = fightFloor(ready(), 1, 7, true);
    if (!sub.ok) throw new Error(sub.error);
    expect(sub.result.meta?.['rejected']).toBe(true);
    expect(sub.state.tower.floor).toBe(0);
  });

  it('kịch bản rút gọn: hai đội từ log, mỗi bên một đòn với số thật, bên thắng đánh sau', () => {
    const { log } = fightFloor(ready(), 1, 3);
    const plan = clashFromLog(log);
    expect(plan.left.map(u => u.heroId)).toEqual(['tru_bat_gioi', 'lu_bo', 'gia_cat_luong', 'chu_du', 'luu_bi']);
    expect(plan.right.length).toBe(towerFloor(1, content.tower)!.team.units.length);
    expect(plan.win).toBe(true);
    expect(plan.script.winner).toBe(0);
    expect(plan.script.strikes.length).toBeGreaterThan(0);
    expect(plan.script.strikes.at(-1)!.side).toBe(0);
    for (const s of plan.script.strikes) {
      expect(s.amount).toBeGreaterThan(0);
      const actors = s.side === 0 ? plan.left : plan.right;
      const targets = s.side === 0 ? plan.right : plan.left;
      expect(actors[s.actor]).toBeDefined();
      expect(targets[s.target]).toBeDefined();
    }
  });
});

describe('tự leo: luật tầng và câu thoại', () => {
  it('tầng 11 có luật khác tầng 10 nên tự leo dừng ở đó', () => {
    const t10 = towerFloor(10, content.tower)!;
    const t11 = towerFloor(11, content.tower)!;
    expect(rulesKey(t11.rules)).not.toBe(rulesKey(t10.rules));
    expect(t11.rules.length).toBeGreaterThan(0);
    expect(rulesKey(towerFloor(9, content.tower)!.rules)).toBe(rulesKey(t10.rules));
  });

  it('chỉ nói ở mốc thắng liền', () => {
    expect([1, 2, 3, 4, 5, 6, 10, 20, 25, 30, 40].filter(isStreakMark)).toEqual([3, 5, 10, 20, 30, 40]);
    expect(streakLine(4, 1)).toBeNull();
    expect(streakLine(5, 1)).not.toBeNull();
    expect(LOSS_LINES).toContain(lossLine(12345));
  });

  it('15 đến 20 câu, mỗi câu ngắn, không gạch dài, không emoji', () => {
    const all = [...STREAK_LINES, ...LOSS_LINES];
    expect(all.length).toBeGreaterThanOrEqual(15);
    expect(all.length).toBeLessThanOrEqual(20);
    for (const l of all) {
      expect(l.text.length).toBeLessThanOrEqual(50);
      expect(l.text).not.toMatch(/--|—|–|\.\.\.|…/);
      expect(l.text).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});
