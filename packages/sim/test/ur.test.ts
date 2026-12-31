// Bậc UR: tướng UR dùng chiêu transcend (Chiêu Thiên Mệnh) từ 1 sao không cần
// UnitInput.transcend; mỗi bậc Siêu Việt của UR giảm hồi urCut giây; SSR giữ luật cũ (chỉ mở khi Siêu Việt). Content tự dựng.
import { describe, expect, it } from 'vitest';
import { hasTcSkill, heroStats, simulateBattle, tcCooldownOf } from '../src';
import type { BattleInput, Content, HeroDef, SimEvent, TranscendSkillDef, UnitInput } from '../src';

const BASE = { hp: 9000, atk: 300, def: 150, spd: 100, crit: 0, dodge: 0, rageGain: 1 };

const tcSkill = (over: Partial<TranscendSkillDef> = {}): TranscendSkillDef => ({
  id: 'u_tc', name: 'tc', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 3 }], ...over
});

const hero = (id: string, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role: 'mage', rarity: 'SSR', tint: '#ffffff', quote: '',
  base: BASE,
  basic: { id: `${id}_b`, name: 'b', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 1 }] },
  ultimate: { id: `${id}_u`, name: 'u', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 2 }] },
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const progression: Content['progression'] = {
  starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
  starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
  rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1.08 },
  transcendMult: [1, 1.12, 1.24, 1.36, 1.48, 1.6],
  levelStatRate: 0.085,
  critPerStar: 0.005,
  dodgePerStar: 0.005,
  awakenStatRate: 0.1,
  transcendSkill: { unlock: 1, cooldown: 12, first: 6, urCut: 0.5 }
};

const content: Content = {
  heroes: {
    ur: hero('ur', { rarity: 'UR', transcend: tcSkill({ id: 'ur_tc' }) }),
    ss: hero('ss', { transcend: tcSkill({ id: 'ss_tc' }) }),
    // Bao cát: chỉ tự hồi máu, không đánh ai, không có tuyệt kỹ.
    d: hero('d', {
      role: 'tank', rarity: 'SR', base: { ...BASE, hp: 90000 }, ultimate: undefined,
      basic: { id: 'd_b', name: 'b', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'heal', target: 'self', mult: 0.01 }] }
    })
  },
  factions: { x: { id: 'x', name: 'X', color: '#ff0000', beats: 'none' } },
  formations: [],
  bonds: [],
  progression
};

type Attack = Extract<SimEvent, { t: 'attack' }>;
const input = (left: UnitInput[], right: UnitInput[], seed = 7): BattleInput => ({ seed, left: { units: left }, right: { units: right } });
const unit = (heroId: string, cell: number, star = 3, transcend?: number): UnitInput => ({ heroId, cell, level: 1, star, transcend });
const tcAttacks = (events: readonly SimEvent[], actor = 'L4') =>
  events.filter((e): e is Attack => e.t === 'attack' && !!e.tc && e.actor === actor);
const gaps = (atk: Attack[]) => atk.slice(1).map((a, i) => a.time - atk[i]!.time);

describe('bậc UR trong sim', () => {
  it('UR 3 sao không Siêu Việt vẫn tung Chiêu Thiên Mệnh, lần đầu ở giây first, rồi mỗi cooldown giây', () => {
    const atk = tcAttacks(simulateBattle(input([unit('ur', 4)], [unit('d', 4)]), content).events);
    expect(atk.length).toBeGreaterThanOrEqual(4);
    expect(atk[0]!.skill).toBe('ur_tc');
    expect(atk[0]!.time).toBeGreaterThanOrEqual(6);
    expect(atk[0]!.time).toBeLessThan(6.6);
    for (const g of gaps(atk)) { expect(g).toBeGreaterThanOrEqual(12 - 1e-9); expect(g).toBeLessThan(13); }
  });

  it('SSR chưa Siêu Việt không có chiêu thứ 4 (luật cũ), Siêu Việt 1 thì có', () => {
    expect(tcAttacks(simulateBattle(input([unit('ss', 4, 10)], [unit('d', 4)]), content).events)).toHaveLength(0);
    expect(tcAttacks(simulateBattle(input([unit('ss', 4, 10, 1)], [unit('d', 4)]), content).events).length).toBeGreaterThan(0);
  });

  it('mỗi bậc Siêu Việt của UR giảm hồi Thiên Mệnh 0,5 giây; SSR Siêu Việt giữ hồi gốc', () => {
    const atk = tcAttacks(simulateBattle(input([unit('ur', 4, 10, 4)], [unit('d', 4)]), content).events);
    expect(atk.length).toBeGreaterThanOrEqual(5);
    for (const g of gaps(atk)) { expect(g).toBeGreaterThanOrEqual(10 - 1e-9); expect(g).toBeLessThan(11.5); }
    expect(Math.min(...gaps(atk))).toBeLessThan(10.6);
    const ssr = tcAttacks(simulateBattle(input([unit('ss', 4, 10, 4)], [unit('d', 4)]), content).events);
    for (const g of gaps(ssr)) expect(g).toBeGreaterThanOrEqual(12 - 1e-9);
  });

  it('hasTcSkill, tcCooldownOf theo bậc', () => {
    const { ur, ss, d } = content.heroes;
    expect(hasTcSkill(ur!, 0, progression)).toBe(true);
    expect(hasTcSkill(ss!, 0, progression)).toBe(false);
    expect(hasTcSkill(ss!, 1, progression)).toBe(true);
    expect(hasTcSkill(d!, 5, progression)).toBe(false);
    const ts = progression.transcendSkill;
    expect(tcCooldownOf(ur!, ur!.transcend!, 0, ts)).toBe(12);
    expect(tcCooldownOf(ur!, ur!.transcend!, 5, ts)).toBe(9.5);
    expect(tcCooldownOf(ur!, tcSkill({ cooldown: 14 }), 2, ts)).toBe(13);
    expect(tcCooldownOf(ss!, ss!.transcend!, 5, ts)).toBe(12);
    // Không có urCut thì không giảm; không xuống dưới 1 giây.
    expect(tcCooldownOf(ur!, ur!.transcend!, 5, { unlock: 1, cooldown: 12, first: 6 })).toBe(12);
    expect(tcCooldownOf(ur!, tcSkill({ cooldown: 2 }), 5, ts)).toBe(1);
  });

  it('hệ số bậc UR nhân vào Máu, Công, Thủ như SSR nhân 1', () => {
    const a = heroStats(content.heroes.ur!, { level: 50, star: 5 }, progression);
    const b = heroStats(content.heroes.ss!, { level: 50, star: 5 }, progression);
    expect(a.hp / b.hp).toBeCloseTo(1.08, 3);
    expect(a.atk / b.atk).toBeCloseTo(1.08, 2);
    expect(a.crit).toBe(b.crit);
  });
});
