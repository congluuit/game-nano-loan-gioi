// Lời khuyên xếp trận có luật đội hình: mỗi luật vi phạm một lời khuyên warn trỏ đúng ô.
// Content tự dựng như modes.test.ts để không phụ thuộc dữ liệu thật. Lời khuyên vị trí không luật đã có test ở packages/data/test/position.test.ts.
import { describe, expect, it } from 'vitest';
import { checkLineup, formationMissing, hasAreaDamage, lineupAdvice, ruleBans } from '../src';
import type { Content, Effect, HeroDef, LineupRule, SkillDef, UnitInput, Wave } from '../src';

const skill = (id: string, effects: Effect[]): SkillDef => ({ id, name: id, vfx: 'melee', color: '#ffffff', effects });
const hero = (id: string, faction: string, role: HeroDef['role']): HeroDef => ({
  id, name: id, title: '', faction, role, rarity: 'SR', tint: '#ffffff', quote: '',
  base: { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0.05, rageGain: 1 },
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'frontRow', mult: 2 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } }
});

const content: Content = {
  heroes: {
    tank: hero('tank', 'x', 'tank'),
    war: hero('war', 'x', 'warrior'),
    mage: hero('mage', 'y', 'mage'),
    heal: hero('heal', 'y', 'healer'),
    sin: hero('sin', 'x', 'assassin')
  },
  factions: {
    x: { id: 'x', name: 'Phe X', color: '#ff0000', beats: 'y' },
    y: { id: 'y', name: 'Phe Y', color: '#00ff00', beats: 'x' }
  },
  formations: [{ id: 'truong_xa', name: 'Trường Xà Trận', sub: '', shapes: [[0, 1, 2], [3, 4, 5], [6, 7, 8]], bonus: [{ stat: 'spd', value: 0.1 }] }],
  bonds: [],
  progression: {
    starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
    starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
    rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1 },
    transcendMult: [1, 1.12],
    levelStatRate: 0.085,
    critPerStar: 0.005,
    dodgePerStar: 0.005,
    awakenStatRate: 0.1
  }
};

// Cận chiến hàng trước, đánh xa hàng sau: không luật thì "Đúng bài".
const good: UnitInput[] = [
  { heroId: 'tank', level: 1, cell: 0 }, { heroId: 'war', level: 1, cell: 1 }, { heroId: 'mage', level: 1, cell: 7 }, { heroId: 'heal', level: 1, cell: 8 }
];
const warns = (team: UnitInput[], rules: LineupRule[]) => lineupAdvice(team, content, [], rules).filter(a => a.level === 'warn');

describe('lineupAdvice có luật', () => {
  it('không luật hoặc luật rỗng thì kết quả như cũ', () => {
    const base = lineupAdvice(good, content);
    expect(base[0]?.level).toBe('good');
    expect(lineupAdvice(good, content, [], [])).toEqual(base);
  });

  it('đội đạt mọi luật thì không thêm lời khuyên', () => {
    const rules: LineupRule[] = [{ kind: 'banRole', role: 'assassin' }, { kind: 'maxHeroes', n: 4 }];
    expect(lineupAdvice(good, content, [], rules)).toEqual(lineupAdvice(good, content));
  });

  it('banRole: warn đứng đầu, trỏ ô tướng phạm, câu như checkLineup', () => {
    const rules: LineupRule[] = [{ kind: 'banRole', role: 'healer' }];
    const all = lineupAdvice(good, content, [], rules);
    expect(all[0]).toEqual({ level: 'warn', text: checkLineup(good, rules, content)[0], cells: [8] });
    expect(all.some(a => a.level === 'good')).toBe(false);
  });

  it('banFaction và onlyFaction trỏ đúng các ô', () => {
    expect(warns(good, [{ kind: 'banFaction', faction: 'y' }])[0]!.cells).toEqual([7, 8]);
    expect(warns(good, [{ kind: 'onlyFaction', faction: 'y' }])[0]!.cells).toEqual([0, 1]);
  });

  it('maxHeroes: câu nói số tướng cần gỡ, không trỏ ô', () => {
    const [a] = warns(good, [{ kind: 'maxHeroes', n: 3 }]);
    expect(a!.text).toContain('Gỡ bớt 1 tướng');
    expect(a!.cells).toEqual([]);
  });

  it('requireFormation: gợi ý ô còn thiếu của hình gần đủ nhất', () => {
    const [a] = warns(good, [{ kind: 'requireFormation', id: 'truong_xa' }]);
    expect(a!.cells).toEqual([2]);
    expect(a!.text).toContain('Phải xếp đúng Trường Xà Trận.');
    expect(a!.text).toContain('hàng trước cột 3');
    const lit = good.map(u => (u.heroId === 'mage' ? { ...u, cell: 2 } : u));
    expect(warns(lit, [{ kind: 'requireFormation', id: 'truong_xa' }])).toEqual([]);
  });

  it('nhiều luật vi phạm thì mỗi luật một lời khuyên theo thứ tự luật', () => {
    const rules: LineupRule[] = [{ kind: 'maxHeroes', n: 2 }, { kind: 'banRole', role: 'tank' }];
    const w = warns(good, rules);
    expect(w).toHaveLength(2);
    expect(w[0]!.text).toContain('tối đa 2');
    expect(w[1]!.cells).toEqual([0]);
  });

  it('đội rỗng thì không có lời khuyên', () => {
    expect(lineupAdvice([], content, [], [{ kind: 'requireFormation', id: 'truong_xa' }])).toEqual([]);
  });
});

// Nhánh Giữ Cổng. mage, heal có tuyệt kỹ frontRow nên tính là đánh lan.
const solo = (id: string, role: HeroDef['role']): HeroDef => ({
  ...hero(id, 'x', role), ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'front', mult: 2 }]), basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }])
});
const gc: Content = {
  ...content,
  heroes: { ...content.heroes, tank1: solo('tank1', 'tank'), war1: solo('war1', 'warrior'), mage1: solo('mage1', 'mage') }
};
const at = (heroId: string, cell: number): UnitInput => ({ heroId, level: 1, cell });
const gate = (team: UnitInput[], waves?: Wave[], rules: LineupRule[] = []) => lineupAdvice(team, gc, [], rules, { mode: 'defense', waves });
const ids = (team: UnitInput[], waves?: Wave[]) => gate(team, waves).map(a => `${a.level}:${a.id}`);
const crowd: Wave[] = [{ at: 3, units: [0, 1, 2, 3].map(c => at('war', c)) }];
const thin: Wave[] = [{ at: 3, units: [0, 1, 2].map(c => at('war', c)) }];
// Đỡ đòn, chiến binh hàng trước cột 1, 2; đánh xa hàng sau phủ cột 3.
const gateGood = [at('war', 0), at('tank', 1), at('heal', 6), at('mage', 8)];

describe('lineupAdvice chế độ defense', () => {
  it('chế độ khác defense giữ y kết quả cũ, không có id', () => {
    const base = lineupAdvice(good, content);
    expect(lineupAdvice(good, content, [], [], {})).toEqual(base);
    expect(lineupAdvice(good, content, [], [], { mode: 'campaign' })).toEqual(base);
    expect(base.every(a => !('id' in a))).toBe(true);
  });

  it('cận chiến trước, đánh xa sau sát Cổng, đủ cột, có đánh lan: gate.good', () => {
    expect(ids(gateGood)).toEqual(['good:gate.good']);
    expect(ids(gateGood, crowd)).toEqual(['good:gate.good']);
  });

  it('đỡ đòn đứng sau: warn gate.guardBack trỏ ô; chiến binh hàng giữa chỉ tip; chiến binh hàng sau giữ Cổng thì không nhắc', () => {
    const a = gate([at('war', 0), at('tank', 7), at('heal', 6), at('mage', 2)]).find(x => x.id === 'gate.guardBack');
    expect(a).toMatchObject({ level: 'warn', cells: [7] });
    const b = gate([at('tank', 0), at('war', 4), at('heal', 6), at('mage', 8)]).find(x => x.id === 'gate.guardBack');
    expect(b).toMatchObject({ level: 'tip', cells: [4] });
    expect(ids([at('tank', 0), at('war', 7), at('heal', 6), at('mage', 8), at('sin', 2)])).not.toContain('tip:gate.guardBack');
  });

  it('đánh xa hàng trước khi có cận chiến đứng sau: tip gate.rangedFront trỏ cả hai bên', () => {
    const a = gate([at('mage', 0), at('tank', 1), at('war', 8), at('heal', 6)]).find(x => x.id === 'gate.rangedFront');
    expect(a).toMatchObject({ level: 'tip', cells: [0, 8] });
  });

  it('đánh xa hàng giữa: warn gate.rangedMid trỏ ô đó và ô hàng sau còn trống; hàng sau kín thì tip', () => {
    const a = gate([at('war', 0), at('tank', 1), at('mage', 5), at('heal', 6)]).find(x => x.id === 'gate.rangedMid');
    expect(a).toMatchObject({ level: 'warn', cells: [5, 7, 8] });
    const full = [at('war', 0), at('tank', 1), at('mage', 5), at('heal', 6), at('sin', 7), at('war1', 8)];
    expect(gate(full).find(x => x.id === 'gate.rangedMid')?.level).toBe('tip');
  });

  it('cột không ai đứng: warn gate.openColumn trỏ ô hàng trước của cột; sát thủ không tính là chặn', () => {
    const a = gate([at('war', 0), at('tank', 1), at('heal', 4), at('mage', 7), at('sin', 2)]).find(x => x.id === 'gate.openColumn');
    expect(a).toMatchObject({ level: 'warn', cells: [2] });
    expect(a!.text).toContain('cột 3');
  });

  it('không cận chiến nào: warn gate.noGuard', () => {
    expect(ids([at('mage', 6), at('heal', 7), at('sin', 8)])).toContain('warn:gate.noGuard');
  });

  it('thiếu đánh lan: warn gate.noAoe khi sóng đông hoặc chưa biết sóng, sóng thưa thì thôi', () => {
    const solos = [at('war1', 0), at('tank1', 1), at('mage1', 8)];
    expect(ids(solos)).toContain('warn:gate.noAoe');
    expect(ids(solos, crowd)).toContain('warn:gate.noAoe');
    expect(ids(solos, thin)).not.toContain('warn:gate.noAoe');
  });

  it('luật đội hình vẫn đứng đầu, không có good khi phạm luật; bỏ qua sát thủ địch', () => {
    const all = gate(gateGood, undefined, [{ kind: 'banRole', role: 'healer' }]);
    expect(all[0]).toMatchObject({ level: 'warn', cells: [6] });
    expect(all.some(a => a.level === 'good')).toBe(false);
    expect(lineupAdvice(gateGood, gc, [at('sin', 4)], [], { mode: 'defense' })).toEqual(gate(gateGood));
  });

  it('hasAreaDamage theo mục tiêu đòn', () => {
    expect(hasAreaDamage(gc.heroes['mage']!)).toBe(true);
    expect(hasAreaDamage(gc.heroes['mage1']!)).toBe(false);
  });
});

describe('ruleBans, formationMissing', () => {
  it('ruleBans chỉ cấm theo vai và phe', () => {
    const tank = content.heroes['tank']!;
    expect(ruleBans({ kind: 'banRole', role: 'tank' }, tank)).toBe(true);
    expect(ruleBans({ kind: 'banFaction', faction: 'x' }, tank)).toBe(true);
    expect(ruleBans({ kind: 'onlyFaction', faction: 'x' }, tank)).toBe(false);
    expect(ruleBans({ kind: 'onlyFaction', faction: 'y' }, tank)).toBe(true);
    expect(ruleBans({ kind: 'maxHeroes', n: 1 }, tank)).toBe(false);
  });

  it('formationMissing chọn hình thiếu ít ô nhất', () => {
    expect(formationMissing('truong_xa', [3, 4, 8], content)).toEqual([5]);
    expect(formationMissing('truong_xa', [0, 1, 2], content)).toEqual([]);
    expect(formationMissing('khong_co', [0], content)).toEqual([]);
  });
});
