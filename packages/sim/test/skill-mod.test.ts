// Nội tại skillMod: Bảo Vật sửa chiêu qua UnitInput.passives. mult nhân sát thương, knockback nhân
// khoảng hất (hất mặc định của tuyệt kỹ cận chiến, knockback ghi trong damage, hiệu ứng knock), effects nối sau, chiêu khác giữ
// nguyên, nhiều dòng nhân dồn. Content tự dựng như equip.test.ts.
import { describe, expect, it } from 'vitest';
import { simulateBattle, validateContent, validatePassive } from '../src';
import type { BattleLog, Content, Effect, HeroDef, PassiveEffect, SimEvent, SkillDef, UnitInput } from '../src';
import { KNOCKBACK } from '../src/battle/constants';

type Impact = Extract<SimEvent, { t: 'impact' }>;
type Knock = Extract<SimEvent, { t: 'knockback' }>;

// Chí mạng, né đều 0 để số liệu sạch.
const STATS = { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0, dodge: 0, rageGain: 1 };

const skill = (id: string, effects: Effect[], vfx = 'melee'): SkillDef => ({ id, name: id, vfx, color: '#ffffff', effects });

const hero = (id: string, over: Partial<HeroDef> = {}, stats: Partial<HeroDef['base']> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role: 'warrior', rarity: 'SSR', tint: '#ffffff', quote: '',
  base: { ...STATS, ...stats },
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'front', mult: 2 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const make = (heroes: HeroDef[]): Content => ({
  heroes: Object.fromEntries(heroes.map(h => [h.id, h])),
  factions: {
    x: { id: 'x', name: 'X', color: '#ff0000', beats: 'y' },
    y: { id: 'y', name: 'Y', color: '#00ff00', beats: 'x' }
  },
  formations: [],
  bonds: [],
  progression: {
    starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
    starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
    rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1 },
    transcendMult: [1, 1.12],
    levelStatRate: 0.085,
    critPerStar: 0,
    dodgePerStar: 0,
    awakenStatRate: 0.1
  }
});

const dummy = hero('dummy', { ultimate: undefined, rarity: 'R' }, { hp: 400000, atk: 1 });
const C = make([
  hero('a'),
  hero('k', { ultimate: skill('k_u', [{ kind: 'damage', target: 'front', mult: 2, knockback: 100 }]) }),
  hero('n', { basic: skill('n_b', [{ kind: 'damage', target: 'front', mult: 1 }, { kind: 'knock', target: 'prev', distance: 40 }]) }),
  dummy
]);

const solo = (seed: number, u: Partial<UnitInput> & { heroId: string }, maxTime = 25) => ({
  seed, maxTime,
  left: { units: [{ cell: 1, level: 1, ...u }] },
  right: { units: [{ heroId: 'dummy', cell: 1, level: 1 }] }
});
const impactsOf = (log: BattleLog, skillId: string) =>
  log.events.filter((e): e is Impact => e.t === 'impact' && e.actor === 'L1' && e.skill === skillId);
const damages = (e: Impact) => e.hits.filter(h => h.kind === 'damage').map(h => (h.kind === 'damage' ? h.amount : 0));
const knocks = (log: BattleLog) => log.events.filter((e): e is Knock => e.t === 'knockback' && e.actor === 'L1');
const len = (e: Knock) => Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y);

const mod = (skill: 'basic' | 'ultimate' | 'transcend', o: { mult?: number; knockback?: number; effects?: Effect[] }): PassiveEffect =>
  ({ kind: 'skillMod', skill, ...o });

describe('skillMod: dữ liệu', () => {
  it('content tự dựng hợp lệ, validatePassive nhận đủ ba trường', () => {
    expect(validateContent(C)).toEqual([]);
    expect(validatePassive('t', mod('ultimate', { mult: 1.2, knockback: 2, effects: [{ kind: 'rage', target: 'self', value: 10 }] }), C)).toEqual([]);
    expect(validatePassive('t', mod('basic', {}), C).length).toBeGreaterThan(0);
  });

  it('không có skillMod hợp chiêu thì trận giữ nguyên từng sự kiện', () => {
    const off = simulateBattle(solo(3, { heroId: 'a' }), C);
    const tc = simulateBattle(solo(3, { heroId: 'a', passives: [mod('transcend', { mult: 3, knockback: 3 })] }), C);
    expect(tc.events).toEqual(off.events);
  });
});

describe('skillMod: mult', () => {
  it('đòn thường nhân đúng mult, tuyệt kỹ giữ nguyên, cùng seed cùng đường rng', () => {
    const off = simulateBattle(solo(11, { heroId: 'a' }), C);
    const on = simulateBattle(solo(11, { heroId: 'a', passives: [mod('basic', { mult: 1.5 })] }), C);
    const a = impactsOf(off, 'a_b'), b = impactsOf(on, 'a_b');
    expect(a.length).toBeGreaterThan(3);
    expect(b.length).toBe(a.length);
    for (let i = 0; i < a.length; i++) {
      const x = damages(a[i]!)[0]!, y = damages(b[i]!)[0]!;
      expect(Math.abs(y - x * 1.5)).toBeLessThanOrEqual(1);
    }
    const ua = impactsOf(off, 'a_u'), ub = impactsOf(on, 'a_u');
    expect(ua.length).toBeGreaterThan(0);
    expect(ub.map(damages)).toEqual(ua.map(damages));
  });

  it('nhiều dòng cùng chiêu nhân dồn', () => {
    const one = simulateBattle(solo(12, { heroId: 'a', passives: [mod('ultimate', { mult: 1.5 })] }), C);
    const two = simulateBattle(solo(12, { heroId: 'a', passives: [mod('ultimate', { mult: 1.2 }), mod('ultimate', { mult: 1.25 })] }), C);
    const x = impactsOf(one, 'a_u'), y = impactsOf(two, 'a_u');
    expect(x.length).toBeGreaterThan(0);
    for (let i = 0; i < x.length; i++) expect(Math.abs(damages(y[i]!)[0]! - damages(x[i]!)[0]!)).toBeLessThanOrEqual(1);
  });
});

describe('skillMod: knockback', () => {
  it('tuyệt kỹ cận chiến không ghi knockback: hất KNOCKBACK, nhân 2 thì xa gấp đôi', () => {
    const off = knocks(simulateBattle(solo(21, { heroId: 'a' }), C));
    const on = knocks(simulateBattle(solo(21, { heroId: 'a', passives: [mod('ultimate', { knockback: 2 })] }), C));
    expect(off.length).toBeGreaterThan(0);
    expect(len(off[0]!)).toBeCloseTo(KNOCKBACK, 6);
    expect(len(on[0]!)).toBeCloseTo(KNOCKBACK * 2, 6);
    expect(on[0]!.duration).toBeGreaterThan(off[0]!.duration);
  });

  it('knockback ghi sẵn trong damage cũng nhân', () => {
    const on = knocks(simulateBattle(solo(22, { heroId: 'k', passives: [mod('ultimate', { knockback: 1.5 })] }), C));
    expect(on.length).toBeGreaterThan(0);
    expect(len(on[0]!)).toBeCloseTo(150, 6);
  });

  it('hiệu ứng knock của đòn thường nhân', () => {
    const off = knocks(simulateBattle(solo(23, { heroId: 'n' }), C));
    const on = knocks(simulateBattle(solo(23, { heroId: 'n', passives: [mod('basic', { knockback: 2 })] }), C));
    expect(len(off[0]!)).toBeCloseTo(40, 6);
    expect(len(on[0]!)).toBeCloseTo(80, 6);
  });
});

describe('skillMod: effects', () => {
  it('nối sau hiệu ứng của chiêu, theo thứ tự, chỉ ở chiêu được ghi', () => {
    const extra: Effect[] = [{ kind: 'rage', target: 'self', value: 7 }, { kind: 'buff', target: 'self', stat: 'atk', value: 0.05, turns: 1 }];
    const log = simulateBattle(solo(31, { heroId: 'a', passives: [mod('ultimate', { effects: extra })] }), C);
    const u = impactsOf(log, 'a_u');
    expect(u.length).toBeGreaterThan(0);
    for (const e of u) {
      const kinds = e.hits.map(h => h.kind);
      expect(kinds.indexOf('damage')).toBeLessThan(kinds.indexOf('rage'));
      expect(kinds.indexOf('rage')).toBeLessThan(kinds.indexOf('buff'));
    }
    for (const e of impactsOf(log, 'a_b')) expect(e.hits.some(h => h.kind === 'rage' || h.kind === 'buff')).toBe(false);
  });

  it('effects có damage gây thêm đòn lên mục tiêu', () => {
    const log = simulateBattle(solo(32, { heroId: 'a', passives: [mod('basic', { effects: [{ kind: 'damage', target: 'front', mult: 0.3 }] })] }), C);
    for (const e of impactsOf(log, 'a_b')) expect(damages(e).length).toBe(2);
  });
});
