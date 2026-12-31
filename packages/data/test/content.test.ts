import { describe, expect, it } from 'vitest';
import { DEFAULT_MAX_TIME, Rng, simulateBattle, validateContent, validateLineup } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { content, DEFAULT_LINEUP, heroOrder, MAX_STAGE, monsterOrder, stageDef } from '../src';

describe('Dữ liệu nội dung', () => {
  it('hợp lệ', () => {
    expect(validateContent(content)).toEqual([]);
  });
  it('đủ tướng, 5 phe, quái tách khỏi danh sách tướng', () => {
    expect(heroOrder.length).toBeGreaterThanOrEqual(12);
    expect(Object.keys(content.factions).length).toBe(5);
    for (const id of heroOrder) expect(content.heroes[id]!.monster ?? false).toBe(false);
    for (const id of monsterOrder) expect(content.heroes[id]!.monster).toBe(true);
  });
  it('đội hình mặc định hợp lệ', () => {
    expect(validateLineup(DEFAULT_LINEUP, content)).toEqual([]);
  });
  it('mọi ải sinh được và đội địch hợp lệ', () => {
    for (let n = 1; n <= MAX_STAGE; n++) {
      const s = stageDef(n);
      expect(validateLineup(s.team.units, content)).toEqual([]);
      expect(s.team.units.length).toBeGreaterThan(0);
      if (s.boss) expect(s.team.units.some(u => u.boss)).toBe(true);
    }
  });
  it('ải tất định', () => {
    expect(stageDef(17)).toEqual(stageDef(17));
  });
});

// Đội ngẫu nhiên hợp lệ để dò lỗi engine bằng số đông.
function randomTeam(rng: Rng): UnitInput[] {
  const n = 1 + rng.int(5);
  const ids = [...heroOrder];
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const team: UnitInput[] = [];
  for (let i = 0; i < n; i++) {
    const heroId = ids.splice(rng.int(ids.length), 1)[0]!;
    const cell = cells.splice(rng.int(cells.length), 1)[0]!;
    team.push({ heroId, cell, level: 1 + rng.int(40), boss: rng.chance(0.1) });
  }
  return team;
}

describe('Bất biến của engine qua 600 trận ngẫu nhiên', () => {
  // 600 trận mất khoảng 2,5 giây trên máy dev; hạn rộng vì nhiều session chạy test cùng lúc.
  it('không lỗi, máu trong [0, max], nộ trong [0, 100], thời gian tăng dần, kết thúc đúng', { timeout: 30_000 }, () => {
    const rng = new Rng(2026);
    for (let i = 0; i < 600; i++) {
      const log = simulateBattle({ seed: rng.int(1e9), left: { units: randomTeam(rng) }, right: { units: randomTeam(rng) } }, content);
      const maxHp: Record<string, number> = Object.fromEntries(log.units.map(u => [u.uid, u.maxHp]));
      const alive = new Set(log.units.filter(u => !u.spawn).map(u => u.uid));
      let last = 0;
      for (const e of log.events) {
        expect(e.time).toBeGreaterThanOrEqual(last);
        last = e.time;
        if (e.t === 'attack') expect(alive.has(e.actor)).toBe(true);
        // Đơn vị sinh giữa trận, rời sân, hồi sinh.
        if (e.t === 'spawn') alive.add(e.unit.uid);
        if (e.t === 'despawn') alive.delete(e.unit);
        if (e.t === 'impact' || e.t === 'pulse') {
          for (const h of e.hits) {
            if (h.kind === 'revive') alive.add(h.target);
            if (h.kind === 'damage' || h.kind === 'heal') {
              expect(h.hp).toBeGreaterThanOrEqual(0);
              expect(h.hp).toBeLessThanOrEqual(maxHp[h.target]!);
            }
            if (h.kind === 'damage') {
              // Khiên hút trọn đòn thì amount 0, phần bị hút nằm ở absorbed.
              expect(h.amount).toBeGreaterThanOrEqual(0);
              expect(h.amount + (h.absorbed ?? 0)).toBeGreaterThan(0);
              expect(h.rage).toBeGreaterThanOrEqual(0);
              expect(h.rage).toBeLessThanOrEqual(100);
              if (h.died) alive.delete(h.target);
            }
          }
        }
      }
      expect(log.duration).toBeLessThanOrEqual(DEFAULT_MAX_TIME + 1e-6);
      expect(log.events.at(-1)!.t).toBe('end');
      // Người còn sống theo log khớp với máu cuối.
      for (const u of log.units) expect(alive.has(u.uid)).toBe(log.finalHp[u.uid]! > 0);
    }
  });
});
