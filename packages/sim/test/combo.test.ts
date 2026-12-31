// Hợp Kích (battle/combo.ts).
import { describe, expect, it } from 'vitest';
import { Battle, simulateBattle, validateContent } from '../src';
import type { BattleInput, ComboDef, Content, HeroDef, SimEvent } from '../src';

const hero = (id: string, faction: string, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction, role: 'mage', rarity: 'SSR', tint: '#ffffff', quote: '',
  base: { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0, rageGain: 1 },
  basic: { id: `${id}_b`, name: 'b', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 1 }] },
  ultimate: { id: `${id}_u`, name: 'u', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 2 }] },
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const PAIR: ComboDef = {
  id: 'hk_pq', name: 'PQ', sub: '', heroes: ['p', 'q'], vfx: 'combo_hk_pq', color: '#aa5533',
  extra: [{ kind: 'damage', target: 'lowestHpEnemy', mult: 0.5 }]
};

const base: Content = {
  heroes: {
    p: hero('p', 'x'),
    q: hero('q', 'x', { ultimate: { id: 'q_u', name: 'u', vfx: 'melee', color: '#ffffff', cast: 0.8, effects: [{ kind: 'damage', target: 'front', mult: 2.5 }] } }),
    w: hero('w', 'x', { role: 'warrior' }),
    e: hero('e', 'y', { role: 'tank', base: { hp: 9000, atk: 300, def: 200, spd: 90, crit: 0.05, dodge: 0, rageGain: 1 } })
  },
  factions: {
    x: { id: 'x', name: 'X', color: '#ff0000', beats: 'z' },
    y: { id: 'y', name: 'Y', color: '#00ff00', beats: 'z' },
    z: { id: 'z', name: 'Z', color: '#0000ff', beats: 'x' }
  },
  formations: [],
  bonds: [{ id: 'pq', name: 'pq', sub: '', heroes: ['p', 'q'], bonus: [] }],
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

const withCombos = (rules: Partial<NonNullable<Content['combos']>['rules']> = {}, pair: Partial<ComboDef> = {}): Content => ({
  ...base, combos: { rules: { partnerRage: 80, maxPerBattle: 2, mult: 1.15, ...rules }, list: [{ ...PAIR, ...pair }] }
});

const left = [{ heroId: 'p', level: 10, cell: 6 }, { heroId: 'q', level: 10, cell: 8 }, { heroId: 'w', level: 10, cell: 1 }];
const right = [{ heroId: 'e', level: 12, cell: 1 }, { heroId: 'e', level: 12, cell: 4 }, { heroId: 'w', level: 10, cell: 7 }];
const input = (seed: number, combo: boolean): BattleInput => ({ seed, left: { units: left, combo }, right: { units: right } });

const comboAttacks = (events: readonly SimEvent[]) => events.filter((e): e is Extract<SimEvent, { t: 'attack' }> => e.t === 'attack' && !!e.combo);

/** Battle dựng sẵn, đặt nộ hai người trong cặp rồi chạy tới tuyệt kỹ đầu tiên của p. */
function firstUlt(c: Content, rage: { p: number; q: number }, setup?: (b: Battle) => void, combo = true) {
  const b = new Battle({ seed: 7, left: { units: left, combo }, right: { units: right } }, c);
  const P = b.units.find(u => u.uid === 'L6')!, Q = b.units.find(u => u.uid === 'L8')!;
  P.rage = rage.p;
  Q.rage = rage.q;
  setup?.(b);
  const out: SimEvent[] = [];
  while (!b.done && !out.some(e => e.t === 'attack' && e.ult)) out.push(...b.step());
  return { b, P, Q, events: out };
}

describe('Hợp Kích', () => {
  it('tất định: cùng seed hai lần ra cùng log', () => {
    const c = withCombos();
    for (const seed of [1, 2, 3]) expect(simulateBattle(input(seed, true), c)).toEqual(simulateBattle(input(seed, true), c));
  });

  it('đội tắt cờ ra y hệt trận không có combos', () => {
    for (let seed = 0; seed < 20; seed++) {
      const off = simulateBattle(input(seed, false), withCombos());
      expect(off).toEqual(simulateBattle(input(seed, false), base));
      expect(comboAttacks(off.events)).toEqual([]);
    }
  });

  it('bật cờ mà nội dung không có combos thì như cũ', () => {
    for (let seed = 0; seed < 5; seed++) expect(simulateBattle(input(seed, true), base)).toEqual(simulateBattle(input(seed, false), base));
  });

  it('cờ chỉ của phe ghi: phe phải bật thì phe trái không Hợp Kích', () => {
    const c = withCombos();
    const log = simulateBattle({ seed: 4, left: { units: left }, right: { units: left, combo: true } }, c);
    const atk = comboAttacks(log.events);
    expect(atk.length).toBeGreaterThan(0);
    expect(atk.every(e => e.actor.startsWith('R'))).toBe(true);
  });

  it('người kia đủ nộ thì cả hai cùng tung, cùng mục tiêu, về 0 nộ, có extra', () => {
    const { b, P, Q, events } = firstUlt(withCombos(), { p: 100, q: 80 });
    const atk = events.filter((e): e is Extract<SimEvent, { t: 'attack' }> => e.t === 'attack' && e.ult);
    expect(atk.map(e => [e.actor, e.combo, e.partner])).toEqual([['L6', 'hk_pq', 'L8'], ['L8', 'hk_pq', 'L6']]);
    expect(atk[0]!.time).toBe(atk[1]!.time);
    expect(atk[0]!.target).toBe(atk[1]!.target);
    expect(atk[1]!.windup).toBe(0.8);
    expect(P.rage).toBe(0);
    expect(Q.rage).toBe(0);
    expect(P.ults).toBe(1);
    expect(Q.ults).toBe(1);
    expect(b.lastUltAt).toBe(atk[0]!.time);
    // Chạy tới khi phần của q (cast 0,8) chạm: extra phát sau đó, actor là người mở.
    const later: SimEvent[] = [];
    while (!b.done && !later.some(e => e.t === 'impact' && e.skill === 'hk_pq')) later.push(...b.step());
    const imps = later.filter((e): e is Extract<SimEvent, { t: 'impact' }> => e.t === 'impact' && !!e.combo);
    expect(imps.map(e => [e.actor, e.skill, e.ult])).toEqual([['L6', 'p_u', true], ['L8', 'q_u', true], ['L6', 'hk_pq', false]]);
    expect(imps[2]!.time).toBe(imps[1]!.time);
    expect(imps[2]!.hits.some(h => h.kind === 'damage')).toBe(true);
    // Hai người không chia nộ duyên cho nhau trong lần Hợp Kích.
    expect(imps.flatMap(e => e.hits).some(h => h.kind === 'rage' && h.reason === 'bond')).toBe(false);
  });

  it('người kia dưới partnerRage thì tung riêng như cũ', () => {
    const { events, Q } = firstUlt(withCombos(), { p: 100, q: 79 });
    const atk = events.filter(e => e.t === 'attack' && e.ult);
    expect(atk.length).toBe(1);
    expect(comboAttacks(events)).toEqual([]);
    expect(Q.rage).toBeGreaterThanOrEqual(79);
  });

  it('người kia choáng, câm lặng, mê hoặc, bị luật khóa thì không Hợp Kích', () => {
    const cases: Array<(b: Battle) => void> = [
      b => { b.units.find(u => u.uid === 'L8')!.stunUntil = 99; },
      b => { b.units.find(u => u.uid === 'L8')!.silenceUntil = 99; },
      b => { const q = b.units.find(u => u.uid === 'L8')!; q.statuses.push({ kind: 'charm', until: 99, value: 0, src: b.units.find(u => u.side === 1)! }); }
    ];
    for (const setup of cases) expect(comboAttacks(firstUlt(withCombos(), { p: 100, q: 100 }, setup).events)).toEqual([]);
  });

  it('đội tắt cờ thì không Hợp Kích dù đủ điều kiện', () => {
    expect(comboAttacks(firstUlt(withCombos(), { p: 100, q: 100 }, undefined, false).events)).toEqual([]);
  });

  it('hủy đòn thường đang lấy đà của người kia', () => {
    const c = withCombos();
    const b = new Battle({ seed: 3, left: { units: left, combo: true }, right: { units: right } }, c);
    const P = b.units.find(u => u.uid === 'L6')!, Q = b.units.find(u => u.uid === 'L8')!;
    // Chạy tới lúc q đang lấy đà đòn thường, rồi cho p đầy nộ.
    while (!b.done && !(Q.action && !Q.action.ult && Q.state === 'windup')) b.step();
    Q.rage = 90;
    P.rage = 100;
    const out: SimEvent[] = [];
    while (!b.done && !out.some(e => e.t === 'attack' && e.ult)) out.push(...b.step());
    expect(comboAttacks(out).length).toBe(2);
    expect(Q.action?.ult).toBe(true);
    expect(Q.action?.combo).toBeDefined();
  });

  it('sát thương hai tuyệt kỹ nhân mult, extra không nhân', () => {
    const hitsOf = (c: Content) => {
      const { b } = firstUlt(c, { p: 100, q: 80 });
      const out: SimEvent[] = [];
      while (!b.done && !out.some(e => e.t === 'impact' && e.skill === 'hk_pq')) out.push(...b.step());
      return out.filter((e): e is Extract<SimEvent, { t: 'impact' }> => e.t === 'impact' && !!e.combo)
        .map(e => e.hits.filter(h => h.kind === 'damage').reduce((s, h) => s + (h.kind === 'damage' ? h.amount + (h.absorbed ?? 0) : 0), 0));
    };
    const one = hitsOf(withCombos({ mult: 1 }));
    const big = hitsOf(withCombos({ mult: 1 }, { mult: 1.5 }));
    expect(one.length).toBe(3);
    expect(big[0]! / one[0]!).toBeCloseTo(1.5, 1);
    expect(big[1]! / one[1]!).toBeCloseTo(1.5, 1);
    expect(big[2]).toBe(one[2]);
  });

  it('giới hạn maxPerBattle mỗi cặp mỗi trận', () => {
    for (const max of [1, 2]) {
      const c = withCombos({ partnerRage: 1, maxPerBattle: max });
      let seen = 0;
      for (let seed = 0; seed < 10; seed++) {
        const log = simulateBattle({ ...input(seed, true), maxTime: 120 }, c);
        const runs = comboAttacks(log.events).filter(e => e.actor === 'L6' || e.actor === 'L8').length / 2;
        expect(runs).toBeLessThanOrEqual(max);
        seen = Math.max(seen, runs);
      }
      expect(seen).toBe(max);
    }
  });

  it('lệnh tay của người mở (tự động tắt) cũng bật Hợp Kích', () => {
    const c = withCombos();
    const b = new Battle({ seed: 11, left: { units: left, combo: true }, right: { units: right } }, c);
    b.input({ kind: 'auto', on: false });
    b.step();
    const P = b.units.find(u => u.uid === 'L6')!, Q = b.units.find(u => u.uid === 'L8')!;
    P.rage = 100;
    Q.rage = 85;
    for (let i = 0; i < 5; i++) b.step();
    expect(P.rage).toBe(100);
    b.input({ kind: 'ult', uid: 'L6' });
    const out: SimEvent[] = [];
    for (let i = 0; i < 5 && !out.some(e => e.t === 'attack' && e.ult); i++) out.push(...b.step());
    expect(comboAttacks(out).map(e => e.actor)).toEqual(['L6', 'L8']);
    expect(Q.rage).toBe(0);
  });

  it('chạy lại từ lệnh đã ghi ra cùng log', () => {
    const c = withCombos();
    const b = new Battle({ seed: 13, left: { units: left, combo: true }, right: { units: right } }, c);
    b.input({ kind: 'auto', on: false });
    for (let i = 0; i < 200 && !b.done; i++) {
      b.step();
      const P = b.units.find(u => u.uid === 'L6')!;
      if (P.rage >= 100 && P.alive) b.input({ kind: 'ult', uid: 'L6' });
    }
    b.runToEnd();
    const log = b.result();
    const again = simulateBattle({ seed: 13, left: { units: left, combo: true }, right: { units: right }, inputs: log.inputs }, c);
    expect(again).toEqual(log);
  });
});

describe('validateContent kiểm Hợp Kích', () => {
  it('nội dung đúng không lỗi', () => {
    expect(validateContent(withCombos())).toEqual([]);
  });
  it('bắt tướng lạ, trùng tướng, bậc thấp, trùng id, extra sai', () => {
    const c = withCombos();
    const bad: Content = {
      ...c,
      heroes: { ...c.heroes, r: hero('r', 'x', { rarity: 'SR' }) },
      combos: {
        rules: c.combos!.rules,
        list: [
          PAIR,
          { ...PAIR },
          { ...PAIR, id: 'hk_a', heroes: ['p', 'p'] },
          { ...PAIR, id: 'hk_b', heroes: ['p', 'zz'] },
          { ...PAIR, id: 'hk_c', heroes: ['p', 'r'] },
          { ...PAIR, id: 'hk_d', extra: [{ kind: 'damage', target: 'prev', mult: 1 }] },
          { ...PAIR, id: 'hk_e', mult: 0.5 }
        ]
      }
    };
    const errs = validateContent(bad).join('\n');
    expect(errs).toContain('hk_pq: trùng id');
    expect(errs).toContain('hk_a: cần hai tướng khác nhau');
    expect(errs).toContain('hk_b: tướng lạ zz');
    expect(errs).toContain('hk_c: r cần bậc SSR hoặc UR');
    expect(errs).toContain("hk_d extra dùng 'prev'");
    expect(errs).toContain('hk_e: mult');
  });
});
