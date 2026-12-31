// Nộ giữ qua trận (Mê Cung): UnitInput.rage là nộ lúc vào trận (kẹp 0 đến nộ đầy, tướng không tuyệt kỹ luôn 0),
// BattleLog.finalRage là nộ cuối theo uid (đơn vị đã ngã là 0). Không ghi rage thì trận y như cũ (nộ khởi đầu START_RAGE).
import { describe, expect, it } from 'vitest';
import { simulateBattle } from '../src';
import type { BattleInput, Content, Effect, HeroDef, SkillDef, UnitInput } from '../src';
import { START_RAGE, ULT_RAGE } from '../src/battle/constants';

const skill = (id: string, effects: Effect[]): SkillDef => ({ id, name: id, vfx: 'melee', color: '#ffffff', effects });
const hero = (id: string, role: HeroDef['role'], base: Partial<HeroDef['base']>, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role, rarity: 'SR', tint: '#ffffff', quote: '',
  base: { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0.05, rageGain: 1, ...base },
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'frontRow', mult: 3 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const content: Content = {
  heroes: {
    war: hero('war', 'warrior', { hp: 3500, atk: 700, def: 180, spd: 105 }),
    mage: hero('mage', 'mage', { hp: 2200, atk: 900, def: 100 }),
    plain: hero('plain', 'tank', { hp: 4000, atk: 300, def: 220 }, { ultimate: null as unknown as HeroDef['ultimate'] }),
    foe: hero('foe', 'warrior', { hp: 3200, atk: 650, def: 170 })
  },
  factions: { x: { id: 'x', name: 'X', color: '#fff', beats: 'y' } },
  formations: [],
  bonds: [],
  progression: {
    starStart: { R: 1, SR: 2, SSR: 3, UR: 3 }, starMult: [0, 1, 1.1, 1.2, 1.35, 1.5], rarityMult: { R: 1, SR: 1.1, SSR: 1.2, UR: 1.2 },
    transcendMult: [1], levelStatRate: 0.05, critPerStar: 0, dodgePerStar: 0, awakenStatRate: 0.1
  }
};

const mine = (over: Partial<UnitInput>[] = []): UnitInput[] => [
  { heroId: 'war', cell: 1, level: 30, ...over[0] },
  { heroId: 'mage', cell: 7, level: 30, ...over[1] },
  { heroId: 'plain', cell: 4, level: 30, ...over[2] }
];
const foes: UnitInput[] = [{ heroId: 'foe', cell: 1, level: 31 }, { heroId: 'foe', cell: 4, level: 31 }, { heroId: 'mage', cell: 7, level: 30 }];
const input = (left: UnitInput[], seed = 11): BattleInput => ({ seed, left: { units: left }, right: { units: foes } });

describe('nộ giữ qua trận (UnitInput.rage, BattleLog.finalRage)', () => {
  it('rage là nộ lúc vào trận, kẹp 0 đến nộ đầy; tướng không tuyệt kỹ luôn 0', () => {
    const log = simulateBattle(input(mine([{ rage: 60 }, { rage: 500 }, { rage: 80 }])), content);
    const snap = (uid: string) => log.units.find(u => u.uid === uid)!;
    expect(snap('L1').rage).toBe(60);
    expect(snap('L7').rage).toBe(ULT_RAGE);
    expect(snap('L4').rage).toBe(0);
    const neg = simulateBattle(input(mine([{ rage: -10 }])), content);
    expect(neg.units.find(u => u.uid === 'L1')!.rage).toBe(0);
  });

  it('không ghi rage thì nộ đầu là START_RAGE và trận y như cũ (cùng log với rage undefined)', () => {
    const a = simulateBattle(input(mine()), content);
    const b = simulateBattle(input(mine([{ rage: undefined }, { rage: undefined }, { rage: undefined }])), content);
    expect(a.units.find(u => u.uid === 'L1')!.rage).toBe(START_RAGE);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    // rage bằng START_RAGE cũng ra đúng trận cũ.
    const c = simulateBattle(input(mine([{ rage: START_RAGE }, { rage: START_RAGE }])), content);
    expect(c.winner).toBe(a.winner);
    expect(c.duration).toBe(a.duration);
    expect(c.finalHp).toEqual(a.finalHp);
  });

  it('finalRage có đủ uid, trong 0 đến nộ đầy, đơn vị ngã là 0', () => {
    const log = simulateBattle(input(mine()), content);
    expect(log.finalRage).toBeDefined();
    for (const u of log.units) {
      const r = log.finalRage![u.uid]!;
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(ULT_RAGE);
      if ((log.finalHp[u.uid] ?? 0) <= 0) expect(r).toBe(0);
    }
  });

  it('vào trận nộ đầy thì tung tuyệt kỹ sớm hơn, trận khác đi; chạy lại qua JSON ra cùng kết quả', () => {
    const base = simulateBattle(input(mine()), content);
    const full = input(mine([{ rage: ULT_RAGE }, { rage: ULT_RAGE }]));
    const log = simulateBattle(full, content);
    const firstUlt = (l: typeof log) => l.events.find(e => e.t === 'attack' && e.ult && e.actor.startsWith('L'))?.time ?? Infinity;
    expect(firstUlt(log)).toBeLessThan(firstUlt(base));
    const again = simulateBattle(JSON.parse(JSON.stringify(full)) as BattleInput, content);
    expect(again.winner).toBe(log.winner);
    expect(again.finalHp).toEqual(log.finalHp);
    expect(again.finalRage).toEqual(log.finalRage);
  });
});
