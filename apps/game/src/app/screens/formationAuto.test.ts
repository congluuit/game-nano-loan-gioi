// Tự xếp của màn Xếp trận (formationAuto.ts): chọn đúng người, đứng đúng hàng, theo luật số người và trận pháp bắt buộc.
import { describe, expect, it } from 'vitest';
import { autoLineup, placeTeam, smartLineup, smartScore, smartTeams } from './formationAuto';
import { comboList, content } from '@nxt/data';
import { isMelee, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import type { AutoPick } from './formationAuto';

const p = (heroId: string, power: number, role: string): AutoPick => ({ heroId, power, role, melee: role === 'tank' || role === 'warrior' || role === 'assassin' });
const rowOf = (cell: number) => Math.floor(cell / 3);

describe('Tự xếp', () => {
  const pool = [p('a', 900, 'mage'), p('b', 800, 'tank'), p('c', 700, 'support'), p('d', 600, 'warrior'), p('e', 500, 'healer'), p('f', 100, 'tank')];

  it('lấy 5 tướng mạnh nhất, cận chiến hàng trước, đánh xa hàng sau, không trùng ô', () => {
    const out = autoLineup(pool, 5);
    expect(out.map(s => s.heroId).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(new Set(out.map(s => s.cell)).size).toBe(5);
    for (const s of out) {
      const melee = s.heroId === 'b' || s.heroId === 'd';
      expect(rowOf(s.cell), s.heroId).toBe(melee ? 0 : rowOf(s.cell) === 1 ? 1 : 2);
    }
    // Đỡ đòn đứng ô giữa hàng trước.
    expect(out.find(s => s.heroId === 'b')!.cell).toBe(1);
  });

  it('đội toàn đánh xa thì thay người yếu nhất bằng tướng cận chiến mạnh nhất còn lại', () => {
    const out = autoLineup([p('x', 900, 'mage'), p('y', 800, 'mage'), p('z', 100, 'tank')], 2);
    expect(out.map(s => s.heroId).sort()).toEqual(['x', 'z']);
    expect(rowOf(out.find(s => s.heroId === 'z')!.cell)).toBe(0);
  });

  it('theo số người tối đa của luật tầng và danh sách rỗng', () => {
    expect(autoLineup(pool, 3)).toHaveLength(3);
    expect(autoLineup([], 5)).toEqual([]);
  });

  it('trận pháp bắt buộc: đứng đủ một hình của trận', () => {
    const snake = [[0, 1, 2], [3, 4, 5], [6, 7, 8]];
    const out = autoLineup(pool, 5, snake);
    const cells = new Set(out.map(s => s.cell));
    expect(snake.some(sh => sh.every(c => cells.has(c)))).toBe(true);
    expect(new Set(out.map(s => s.cell)).size).toBe(5);
  });
});

// Tự xếp thông minh chấm điểm tổ hợp theo lực chiến đã tính thưởng phe, duyên, Hợp Kích, khắc địch, vai trò.

describe('Tự xếp thông minh', () => {
  const ids = ['lu_bo', 'chu_du', 'gia_cat_luong', 'truong_lieu', 'luc_ton', 'vo_tong', 'na_tra', 'kiem_khach_huong_noi'];
  const pool = ids.map(id => ({ heroId: id, power: 1000, melee: isMelee(content.heroes[id]!), role: content.heroes[id]!.role }));
  const makeInput = (slots: readonly { heroId: string; cell: number }[]): UnitInput[] => slots.map(s => ({ heroId: s.heroId, cell: s.cell, level: 40, star: 4 }));

  it('chọn đủ người, ô không trùng, điểm không thấp hơn cách lấy lực chiến cao nhất', () => {
    const r = smartLineup({ pool, max: 5, content, makeInput, combos: comboList.map(c => c.heroes), simulate: false });
    expect(r.slots).toHaveLength(5);
    expect(new Set(r.slots.map(s => s.cell)).size).toBe(5);
    const pick = (hs: string[]) => pool.filter(p => hs.includes(p.heroId));
    const naive = autoLineup(pool, 5);
    const o = { pool, max: 5, content, makeInput, combos: comboList.map(c => c.heroes) };
    expect(smartScore(pick(r.slots.map(s => s.heroId)), makeInput(r.slots), o)).toBeGreaterThanOrEqual(smartScore(pick(naive.map(s => s.heroId)), makeInput(naive), o));
    // Năm tướng Tam Quốc cùng lực chiến danh nghĩa: thưởng phe làm đội cùng phe có lực chiến thật cao hơn.
    expect(teamPower(makeInput(r.slots), content, true)).toBeGreaterThanOrEqual(teamPower(makeInput(naive), content, true));
    expect(r.reasons.join(' ')).toMatch(/Binh Pháp|Liên Quân|Hợp Kích/);
  });

  it('biết địch thì đánh thử, vẫn ra đội hợp lệ', () => {
    const enemy: UnitInput[] = [{ heroId: 'thanh_giong', cell: 1, level: 40, star: 4 }, { heroId: 'son_tinh', cell: 0, level: 40, star: 4 }];
    const r = smartLineup({ pool, max: 5, content, makeInput, enemy });
    expect(r.slots).toHaveLength(5);
    expect(r.slots.some(s => rowOf(s.cell) === 0)).toBe(true);
  });
});

// Chia ba đội cho Đấu trường bậc cao và Bang chiến vòng cuối.
describe('Tự xếp ba đội', () => {
  const makeInput = (slots: readonly { heroId: string; cell: number }[]): UnitInput[] =>
    slots.map(s => ({ heroId: s.heroId, cell: s.cell, level: 20 + (ids.indexOf(s.heroId) * 7) % 60, star: 1 + (ids.indexOf(s.heroId) % 5) }));
  const ids = Object.keys(content.heroes).filter(id => content.heroes[id]!.ultimate).slice(0, 22);
  const pool = ids.map(id => ({ heroId: id, power: teamPower(makeInput([{ heroId: id, cell: 1 }]), content), melee: isMelee(content.heroes[id]!), role: content.heroes[id]!.role }));
  const o = { pool, max: 5, content, makeInput, combos: comboList.map(c => c.heroes) };
  const score = (slots: readonly { heroId: string; cell: number }[]) => smartScore(slots.map(s => pool.find(p => p.heroId === s.heroId)!), makeInput(slots), o);

  it('đủ ba đội năm người, không trùng tướng, đội nào cũng có người đứng trước', () => {
    const teams = smartTeams(o);
    expect(teams.map(t => t.length)).toEqual([5, 5, 5]);
    expect(new Set(teams.flat().map(s => s.heroId)).size).toBe(15);
    for (const t of teams) {
      expect(new Set(t.map(s => s.cell)).size).toBe(5);
      expect(t.some(s => pool.find(p => p.heroId === s.heroId)!.melee)).toBe(true);
    }
  });

  it('đội yếu nhất hơn hẳn cách lấy lần lượt từng đội mạnh nhất, và cho cùng kết quả mỗi lần', () => {
    const teams = smartTeams(o);
    const rest = [...pool];
    const greedy = [0, 1, 2].map(() => {
      const t = autoLineup(rest, 5);
      for (const s of t) rest.splice(rest.findIndex(p => p.heroId === s.heroId), 1);
      return t;
    });
    expect(Math.min(...teams.map(score))).toBeGreaterThan(Math.min(...greedy.map(score)));
    expect(smartTeams(o)).toEqual(teams);
  });

  it('ít tướng thì chia đều, dưới ba người thì chịu', () => {
    expect(smartTeams({ ...o, pool: pool.slice(0, 8) }).map(t => t.length).sort()).toEqual([2, 3, 3]);
    expect(smartTeams({ ...o, pool: pool.slice(0, 2) })).toEqual([]);
  });

  it('nhóm nhỏ: bằng cách chia tốt nhất dò hết', () => {
    const six = pool.slice(0, 6);
    const small = { ...o, pool: six, max: 2 };
    const val = (t: AutoPick[]) => smartScore(t, makeInput(placeTeam(t)), small);
    let best = 0;
    const [a, ...r] = six;
    r.forEach((b, i) => {
      const four = r.filter((_, k) => k !== i);
      for (const k of [1, 2, 3]) best = Math.max(best, Math.min(val([a!, b]), val([four[0]!, four[k]!]), val(four.filter((_, x) => x !== 0 && x !== k))));
    });
    const got = Math.min(...smartTeams(small).map(t => val(t.map(s => six.find(p => p.heroId === s.heroId)!))));
    expect(got).toBeGreaterThanOrEqual(best * 0.97);
  });
});
