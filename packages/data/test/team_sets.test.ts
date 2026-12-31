import { describe, expect, it } from 'vitest';
import { comboList, heroes, teamSets } from '../src';

const DASH = /[–—]|--/;

describe('team_sets.json (Binh Thư)', () => {
  it('id không trùng, đủ 3 hạng', () => {
    expect(new Set(teamSets.map(s => s.id)).size).toBe(teamSets.length);
    for (const t of ['khoidau', 'trungky', 'caothu']) expect(teamSets.some(s => s.tier === t)).toBe(true);
  });

  for (const s of teamSets) {
    describe(s.id, () => {
      it('5 tướng tồn tại, khác nhau, ô 0 đến 8 không trùng', () => {
        expect(s.heroes).toHaveLength(5);
        for (const h of s.heroes) expect(heroes[h.heroId], h.heroId).toBeDefined();
        expect(new Set(s.heroes.map(h => h.heroId)).size).toBe(5);
        for (const h of s.heroes) expect(Number.isInteger(h.cell) && h.cell >= 0 && h.cell <= 8).toBe(true);
        expect(new Set(s.heroes.map(h => h.cell)).size).toBe(5);
      });

      it('đúng một đỡ đòn ở hàng trước, có hỗ trợ hoặc hồi máu', () => {
        const tanks = s.heroes.filter(h => heroes[h.heroId]!.role === 'tank');
        expect(tanks, 'số tank').toHaveLength(1);
        expect(tanks[0]!.cell, 'tank hàng trước').toBeLessThan(3);
        const sup = s.heroes.some(h => ['support', 'healer'].includes(heroes[h.heroId]!.role));
        if (!sup) expect(s.tips.join(' '), 'thiếu hỗ trợ mà lời khuyên không nói').toMatch(/hỗ trợ|hồi máu/i);
      });

      it('Hợp Kích tồn tại, cả hai tướng trong bộ, số lượng theo hạng', () => {
        const ids = new Set(s.heroes.map(h => h.heroId));
        for (const c of s.combos) {
          const def = comboList.find(x => x.id === c);
          expect(def, c).toBeDefined();
          for (const h of def!.heroes) expect(ids.has(h), `${c} ${h}`).toBe(true);
        }
        const want = { khoidau: 0, trungky: 1, caothu: 2 }[s.tier];
        expect(s.combos).toHaveLength(want);
        if (s.tier === 'caothu') {
          const [a, b] = s.combos.map(c => comboList.find(x => x.id === c)!.heroes);
          expect(a!.some(h => b!.includes(h)), 'hai Hợp Kích chung người').toBe(false);
        }
      });

      it('lời khuyên 3 câu, không gạch dài, không ba chấm; thưởng hợp lệ', () => {
        expect(s.tips).toHaveLength(3);
        for (const t of [s.name, s.sub, ...s.tips]) {
          expect(DASH.test(t), t).toBe(false);
          expect(/\.\.\.|…/.test(t), t).toBe(false);
        }
        expect(s.reward.length).toBeGreaterThan(0);
        for (const r of s.reward) expect(r.qty).toBeGreaterThan(0);
      });
    });
  }
});
