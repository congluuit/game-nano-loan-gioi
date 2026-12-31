// Máu đặt sẵn cho đơn vị đầu trận (Săn Boss): UnitInput.maxHp thay máu tính từ chỉ số, UnitInput.hp là máu lúc vào
// trận (boss giữ máu đã mất từ các lượt trước trong ngày). Sát thương lên boss (score.bossDamage) không vượt máu lúc vào trận.
import { describe, expect, it } from 'vitest';
import { simulateBattle, teamPower } from '../src';
import type { BattleInput, Content, Effect, HeroDef, SkillDef } from '../src';

const skill = (id: string, effects: Effect[]): SkillDef => ({ id, name: id, vfx: 'melee', color: '#ffffff', effects });
const hero = (id: string, role: HeroDef['role'], base: Partial<HeroDef['base']>, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role, rarity: 'SR', tint: '#ffffff', quote: '',
  base: { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0.05, rageGain: 1, ...base },
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'frontRow', mult: 2 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const content: Content = {
  heroes: {
    war: hero('war', 'warrior', { hp: 3500, atk: 900, def: 180, spd: 105 }),
    mage: hero('mage', 'mage', { hp: 2200, atk: 1000, def: 100 }),
    boss: hero('boss', 'tank', { hp: 3500, atk: 200, def: 200, spd: 90 }, {
      monster: true,
      phases: [
        { hpBelow: 0.7, name: 'Hai', bonus: [{ stat: 'atk', value: 0.2 }] },
        { hpBelow: 0.4, name: 'Điên', rage: 100 }
      ]
    })
  },
  factions: { x: { id: 'x', name: 'X', color: '#fff', beats: 'y' } },
  formations: [],
  bonds: [],
  progression: {
    starStart: { R: 1, SR: 2, SSR: 3, UR: 3 }, starMult: [0, 1, 1.1, 1.2, 1.35, 1.5], rarityMult: { R: 1, SR: 1.1, SSR: 1.2, UR: 1.2 },
    transcendMult: [1], levelStatRate: 0.05, critPerStar: 0, dodgePerStar: 0, awakenStatRate: 0.1
  }
};

const left = { units: [{ heroId: 'war', cell: 1, level: 30 }, { heroId: 'mage', cell: 7, level: 30 }] };
const input = (boss: Partial<BattleInput['right']['units'][number]>): BattleInput => ({
  seed: 7, mode: 'boss', left, right: { units: [{ heroId: 'boss', cell: 4, level: 30, boss: true, ...boss }] }
});

describe('máu đặt sẵn (UnitInput.maxHp, hp)', () => {
  it('maxHp thay máu tính từ chỉ số, không đổi lực chiến', () => {
    const log = simulateBattle(input({ maxHp: 1_000_000 }), content);
    const b = log.units.find(u => u.heroId === 'boss')!;
    expect(b.maxHp).toBe(1_000_000);
    expect(b.hp).toBe(1_000_000);
    const u = { heroId: 'boss', cell: 4, level: 30, boss: true };
    expect(teamPower([{ ...u, maxHp: 1_000_000 }], content)).toBe(teamPower([u], content));
  });

  it('hp là máu lúc vào trận, kẹp 1 đến maxHp; bossDamage không vượt máu lúc vào trận', () => {
    const log = simulateBattle(input({ maxHp: 200_000, hp: 30_000 }), content);
    const b = log.units.find(u => u.heroId === 'boss')!;
    expect(b.maxHp).toBe(200_000);
    expect(b.hp).toBe(30_000);
    expect(log.score?.bossDamage).toBeLessThanOrEqual(30_000);
    expect(log.score?.bossDamage).toBeGreaterThan(0);
    const low = simulateBattle(input({ maxHp: 200_000, hp: -5 }), content).units.find(u => u.heroId === 'boss')!;
    expect(low.hp).toBe(1);
    const high = simulateBattle(input({ maxHp: 200_000, hp: 900_000 }), content).units.find(u => u.heroId === 'boss')!;
    expect(high.hp).toBe(200_000);
  });

  it('vào trận dưới mốc pha thì đổi pha ở đòn trúng đầu tiên', () => {
    const log = simulateBattle(input({ maxHp: 1_000_000, hp: 350_000 }), content);
    const phases = log.events.filter(e => e.t === 'phase');
    expect(phases.map(e => (e.t === 'phase' ? e.phase : 0)).slice(0, 2)).toEqual([1, 2]);
  });

  it('trận boss 60 giây: boss quá trâu thì hết giờ, phe ta thua, có sát thương', () => {
    const log = simulateBattle(input({ maxHp: 50_000_000 }), content);
    expect(log.duration).toBeCloseTo(60, 0);
    expect(log.winner).toBe(1);
    expect(log.score?.bossDamage).toBeGreaterThan(0);
  });
});
