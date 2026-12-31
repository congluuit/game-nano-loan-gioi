// Liên trảm (battle/streak.ts): bộ đếm cửa sổ 3 giây và số tính lại từ log sim thật khớp với đếm sống theo Battle.units.
import { describe, expect, it } from 'vitest';
import { Battle, simulateBattle } from '@nxt/sim';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { content, stageDef } from '@nxt/data';
import { bestStreak, fallenHeroes, StreakCounter, streakTarget } from './streak';

const CELLS = [0, 1, 2, 4, 7];
const roster = Object.values(content.heroes).filter(h => !h.monster).map(h => h.id);
const team = (ids: string[], level: number): UnitInput[] => ids.map((heroId, i) => ({ heroId, cell: CELLS[i]!, level }));

describe('StreakCounter', () => {
  it('đếm số gục trong 3 giây và giữ mức cao nhất', () => {
    const c = new StreakCounter();
    expect(c.push(1)).toBe(1);
    expect(c.push(2.5)).toBe(2);
    expect(c.push(4)).toBe(3);      // 1, 2.5, 4 đều trong [1, 4]
    expect(c.push(7.2)).toBe(1);    // 4 đã quá 3 giây
    expect(c.best).toBe(3);
    c.reset();
    expect(c.best).toBe(0);
  });
});

describe('streakTarget', () => {
  it('chỉ địch thật, không đơn vị tạm hay Cổng', () => {
    expect(streakTarget({ side: 1 })).toBe(true);
    expect(streakTarget({ side: 1, spawn: 'wave' })).toBe(true);
    expect(streakTarget({ side: 1, spawn: 'summon' })).toBe(false);
    expect(streakTarget({ side: 1, spawn: 'gate' })).toBe(false);
    expect(streakTarget({ side: 0 })).toBe(false);
  });
});

describe('bestStreak', () => {
  // Đội mạnh gấp địch: chắc chắn có liên trảm.
  const strong: BattleInput = { seed: 7, left: { units: team(roster.slice(0, 5), 120) }, right: stageDef(3).team };
  it('đội mạnh hạ nhanh nhiều địch ra liên trảm từ 2 trở lên', () => {
    const log = simulateBattle(strong, content);
    expect(log.winner).toBe(0);
    expect(bestStreak(log)).toBeGreaterThanOrEqual(2);
    expect(fallenHeroes(log)).toBe(0);
  });

  it('khớp với đếm sống theo chuyển còn sống sang gục của Battle.units (cách HUD đếm)', () => {
    for (let k = 0; k < 4; k++) {
      const input: BattleInput = { seed: 200 + k, left: { units: team(roster.slice(k * 5, k * 5 + 5), 40 + k * 20) }, right: stageDef(10 + k * 7).team };
      const log = simulateBattle(input, content);
      const b = new Battle(input, content);
      const alive = new Map<string, boolean>();
      const c = new StreakCounter();
      while (!b.done) {
        b.step();
        for (const u of b.units) {
          const was = alive.get(u.uid) ?? true;
          if (was && !u.alive && streakTarget(u)) c.push(b.time);
          alive.set(u.uid, u.alive);
        }
      }
      expect(c.best).toBe(bestStreak(log));
    }
  });
});
