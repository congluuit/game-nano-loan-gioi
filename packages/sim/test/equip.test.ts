// Nội tại bộ trang bị 4 món: critDamage, extraAttack qua UnitInput.passives, cùng bất biến
// 300 trận ngẫu nhiên khi nhiều đơn vị mang nội tại bộ. Content tự dựng như passives.test.ts.
import { describe, expect, it } from 'vitest';
import { Battle, DEFAULT_MAX_TIME, Rng, simulateBattle, validateContent, validatePassive } from '../src';
import type { BattleLog, Content, Effect, HeroDef, PassiveEffect, SimEvent, SkillDef, UnitInput } from '../src';
import { CRIT_MULT } from '../src/battle/constants';

type Impact = Extract<SimEvent, { t: 'impact' }>;
type Attack = Extract<SimEvent, { t: 'attack' }>;

// Chí mạng, né đều 0 để số liệu sạch; ca nào cần thì tự cộng qua bonus.
const STATS = { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0, dodge: 0, rageGain: 1 };

const skill = (id: string, effects: Effect[], vfx = 'melee'): SkillDef => ({ id, name: id, vfx, color: '#ffffff', effects });

const hero = (id: string, over: Partial<HeroDef> = {}, stats: Partial<HeroDef['base']> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role: 'warrior', rarity: 'SR', tint: '#ffffff', quote: '',
  base: { ...STATS, ...stats },
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'frontRow', mult: 2 }]),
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

const CRIT_25: PassiveEffect = { kind: 'critDamage', value: 0.25 };
const EXTRA = (chance: number): PassiveEffect => ({ kind: 'extraAttack', chance });

const dummy = hero('dummy', { ultimate: undefined }, { hp: 200000, atk: 1 });
const C = make([hero('a'), hero('r', { role: 'mage', basic: skill('r_b', [{ kind: 'damage', target: 'front', mult: 1 }], 'magic') }), dummy]);

const solo = (seed: number, u: Partial<UnitInput> & { heroId: string }, maxTime = 20) => ({
  seed, maxTime,
  left: { units: [{ cell: 1, level: 1, ...u }] },
  right: { units: [{ heroId: 'dummy', cell: 1, level: 1 }] }
});
const impactsOf = (log: BattleLog, uid: string, skillId: string) =>
  log.events.filter((e): e is Impact => e.t === 'impact' && e.actor === uid && e.skill === skillId);
const attacksOf = (log: BattleLog, uid: string) => log.events.filter((e): e is Attack => e.t === 'attack' && e.actor === uid && !e.ult);
const firstDamage = (e: Impact) => e.hits.find(h => h.kind === 'damage')!;

describe('critDamage', () => {
  it('chí mạng mạnh thêm đúng (1 + value), cùng seed cùng đường rng', () => {
    const off = simulateBattle(solo(11, { heroId: 'a', bonus: [{ stat: 'crit', value: 1 }] }), C);
    const on = simulateBattle(solo(11, { heroId: 'a', bonus: [{ stat: 'crit', value: 1 }], passives: [CRIT_25] }), C);
    const a = impactsOf(off, 'L1', 'a_b'), b = impactsOf(on, 'L1', 'a_b');
    expect(a.length).toBeGreaterThan(3);
    expect(b.length).toBe(a.length);
    for (let i = 0; i < a.length; i++) {
      const x = firstDamage(a[i]!), y = firstDamage(b[i]!);
      expect(x.kind === 'damage' && x.crit && y.kind === 'damage' && y.crit).toBe(true);
      if (x.kind !== 'damage' || y.kind !== 'damage') continue;
      expect(y.amount / x.amount).toBeCloseTo(1.25, 2);
    }
  });

  it('hai nội tại cộng value', () => {
    const off = simulateBattle(solo(12, { heroId: 'a', bonus: [{ stat: 'crit', value: 1 }] }), C);
    const on = simulateBattle(solo(12, { heroId: 'a', bonus: [{ stat: 'crit', value: 1 }], passives: [CRIT_25, { kind: 'critDamage', value: 0.15 }] }), C);
    const x = firstDamage(impactsOf(off, 'L1', 'a_b')[0]!), y = firstDamage(impactsOf(on, 'L1', 'a_b')[0]!);
    if (x.kind !== 'damage' || y.kind !== 'damage') throw new Error('thiếu sát thương');
    expect(y.amount / x.amount).toBeCloseTo(1.4, 2);
  });

  it('không chí mạng thì không đổi gì, log y hệt', () => {
    const off = simulateBattle(solo(13, { heroId: 'a' }), C);
    const on = simulateBattle(solo(13, { heroId: 'a', passives: [CRIT_25] }), C);
    expect(on).toEqual(off);
  });

  it('chỉ áp lên CRIT_MULT, chí mạng gốc vẫn là CRIT_MULT', () => {
    // So đòn không chí mạng (crit 0) với đòn chí mạng (crit 1) cùng seed: tỷ lệ là CRIT_MULT * 1,25.
    const plain = simulateBattle(solo(14, { heroId: 'a', passives: [CRIT_25] }), C);
    const crit = simulateBattle(solo(14, { heroId: 'a', bonus: [{ stat: 'crit', value: 1 }], passives: [CRIT_25] }), C);
    const x = firstDamage(impactsOf(plain, 'L1', 'a_b')[0]!), y = firstDamage(impactsOf(crit, 'L1', 'a_b')[0]!);
    if (x.kind !== 'damage' || y.kind !== 'damage') throw new Error('thiếu sát thương');
    expect(y.amount / x.amount).toBeCloseTo(CRIT_MULT * 1.25, 2);
  });
});

describe('extraAttack', () => {
  it('chance 1: mỗi đòn thường có đúng một đòn thêm (attack windup 0 rồi impact cùng lúc), đòn thêm không tự kích lại', () => {
    const log = simulateBattle(solo(21, { heroId: 'a', passives: [EXTRA(1)] }), C);
    const atk = attacksOf(log, 'L1');
    const normal = atk.filter(e => e.windup > 0), extra = atk.filter(e => e.windup === 0);
    expect(normal.length).toBeGreaterThan(3);
    // Đòn cuối có thể chưa kịp chạm khi hết giờ.
    expect(extra.length).toBeGreaterThanOrEqual(normal.length - 1);
    expect(extra.length).toBeLessThanOrEqual(normal.length);
    const ev = log.events;
    for (const x of extra) {
      const i = ev.indexOf(x);
      // Ngay trước là impact của đòn chính, ngay sau là impact của đòn thêm, cùng thời điểm, cùng chiêu.
      const before = ev[i - 1]!, after = ev[i + 1]!;
      expect(before.t === 'impact' && before.actor === 'L1' && before.skill === 'a_b' && before.time === x.time).toBe(true);
      expect(after.t === 'impact' && after.actor === 'L1' && after.skill === 'a_b' && after.time === x.time).toBe(true);
      expect(x.target).toBe('R1');
      if (after.t === 'impact') expect(after.hits.some(h => h.kind === 'damage' && h.target === 'R1')).toBe(true);
      // Không có đòn thêm thứ hai nối theo.
      const next = ev[i + 2];
      expect(next !== undefined && next.t === 'attack' && next.actor === 'L1' && next.windup === 0 && next.time === x.time).toBe(false);
    }
    expect(impactsOf(log, 'L1', 'a_b').length).toBe(normal.length + extra.length);
  });

  it('đánh xa: đòn thêm tới ngay khi đạn đầu chạm', () => {
    const log = simulateBattle(solo(22, { heroId: 'r', passives: [EXTRA(1)] }), C);
    const extra = attacksOf(log, 'L1').filter(e => e.windup === 0);
    const shots = log.events.filter(e => e.t === 'shoot' && e.actor === 'L1');
    expect(shots.length).toBeGreaterThan(3);
    expect(extra.length).toBeGreaterThanOrEqual(shots.length - 1);
  });

  it('chance 0,3: khoảng 30% đòn thường có đòn thêm', () => {
    let normal = 0, extra = 0;
    for (let s = 0; s < 40; s++) {
      const atk = attacksOf(simulateBattle(solo(100 + s, { heroId: 'a', passives: [EXTRA(0.3)] }, 30), C), 'L1');
      normal += atk.filter(e => e.windup > 0).length;
      extra += atk.filter(e => e.windup === 0).length;
    }
    expect(normal).toBeGreaterThan(300);
    expect(extra / normal).toBeGreaterThan(0.22);
    expect(extra / normal).toBeLessThan(0.38);
  });

  it('đòn né thì không có đòn thêm', () => {
    const dodgy = make([hero('a'), hero('dummy', { ultimate: undefined }, { hp: 200000, atk: 1, dodge: 0.5 })]);
    const log = simulateBattle(solo(23, { heroId: 'a', passives: [EXTRA(1)] }), dodgy);
    const ev = log.events;
    let dodged = 0;
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i]!;
      if (e.t !== 'impact' || e.actor !== 'L1') continue;
      const hit = e.hits.some(h => h.kind === 'damage' && h.target === 'R1');
      const next = ev[i + 1];
      const followed = next !== undefined && next.t === 'attack' && next.actor === 'L1' && next.windup === 0;
      if (!hit) { dodged++; expect(followed).toBe(false); }
    }
    expect(dodged).toBeGreaterThan(2);
  });

  it('không có nội tại: log y hệt khi không truyền passives', () => {
    const a = simulateBattle(solo(24, { heroId: 'a' }), C);
    const b = simulateBattle(solo(24, { heroId: 'a', passives: [] }), C);
    expect(b).toEqual(a);
  });

  it('đòn thêm không cộng nộ ra đòn, không tính vào actions', () => {
    const b = new Battle(solo(25, { heroId: 'a', passives: [EXTRA(1)] }), C);
    const plain = new Battle(solo(25, { heroId: 'a' }), C);
    while (b.time < 3 - 1e-9) { b.step(); plain.step(); }
    const u = b.units.find(x => x.uid === 'L1')!, p = plain.units.find(x => x.uid === 'L1')!;
    expect(u.actions).toBe(p.actions);
    expect(u.rage).toBe(p.rage);
  });
});

describe('validatePassive', () => {
  it('kiểm miền của critDamage và extraAttack', () => {
    expect(validatePassive('x', CRIT_25, C)).toEqual([]);
    expect(validatePassive('x', EXTRA(0.2), C)).toEqual([]);
    expect(validatePassive('x', EXTRA(1), C)).toEqual([]);
    expect(validatePassive('x', { kind: 'critDamage', value: 0 }, C)).toHaveLength(1);
    expect(validatePassive('x', { kind: 'critDamage', value: 1.5 }, C)).toHaveLength(1);
    expect(validatePassive('x', { kind: 'extraAttack', chance: 0 }, C)).toHaveLength(1);
    expect(validatePassive('x', { kind: 'extraAttack', chance: 1.2 }, C)).toHaveLength(1);
    expect(validatePassive('x', { kind: 'extraAttack', chance: Number.NaN }, C)).toHaveLength(1);
  });

  it('validateContent bắt nội tại sai của tướng', () => {
    const bad = make([hero('a', { passive: { name: 'p', desc: '', effect: { kind: 'extraAttack', chance: 2 } } })]);
    expect(validateContent(bad).some(s => s.includes('extraAttack'))).toBe(true);
  });
});

// Bất biến

// Nội tại 6 bộ 4 món như sets.json (sim không đọc @nxt/data nên chép hình dạng; số không cần khớp).
const SETS: PassiveEffect[][] = [
  [{ kind: 'battleStart', effects: [{ kind: 'rage', target: 'self', value: 30 }] }],
  [{ kind: 'critDamage', value: 0.25 }],
  [{ kind: 'everyNSeconds', seconds: 4, effects: [{ kind: 'heal', target: 'self', mult: 0, pctMaxHp: 0.02 }] }],
  [{ kind: 'extraAttack', chance: 0.2 }],
  [{ kind: 'onDodge', effects: [{ kind: 'rage', target: 'self', value: 10 }] }],
  [{ kind: 'columnAllyDamageShare', pct: 0.08 }],
  [{ kind: 'firstUltBonus', mult: 1.3 }]
];

const ranged = (id: string, role: HeroDef['role'], over: Partial<HeroDef> = {}, stats: Partial<HeroDef['base']> = {}) =>
  hero(id, { role, basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }], 'magic'), ...over }, stats);

const KIT = make([
  hero('w1', {}, { crit: 0.2 }),
  hero('w2', { faction: 'y', passive: { name: 'p', desc: '', effect: { kind: 'onHit', chance: 0.3, effects: [{ kind: 'rage', target: 'self', value: 5 }] } } }),
  hero('t1', { role: 'tank', passive: { name: 'p', desc: '', effect: { kind: 'onHurt', effects: [{ kind: 'damage', target: 'front', mult: 0.2 }] } } }, { hp: 5000, def: 250 }),
  hero('as', { role: 'assassin' }, { dodge: 0.2, crit: 0.25 }),
  hero('rr', { rarity: 'R', ultimate: undefined }),
  ranged('m1', 'mage', { ultimate: skill('m1_u', [{ kind: 'damage', target: 'allEnemies', mult: 1.1 }], 'magic') }),
  ranged('h1', 'healer', { faction: 'y', ultimate: skill('h1_u', [{ kind: 'heal', target: 'allAllies', mult: 0.8 }], 'magic') }),
  ranged('rm', 'mage', { rarity: 'R', ultimate: undefined, passive: { name: 'p', desc: '', effect: { kind: 'rampAtk', skipFirst: true, perTurn: 0.1 } } })
]);
const KIT_IDS = Object.keys(KIT.heroes);

function randomTeam(rng: Rng): UnitInput[] {
  const n = 1 + rng.int(5);
  const ids = [...KIT_IDS];
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const out: UnitInput[] = [];
  for (let i = 0; i < n; i++) {
    const heroId = ids.splice(rng.int(ids.length), 1)[0]!;
    const cell = cells.splice(rng.int(cells.length), 1)[0]!;
    // Đa số mang một bộ, đôi khi hai bộ (thử cộng dồn), đôi khi không mang.
    const k = rng.int(10);
    const passives = k < 2 ? undefined : k < 8 ? SETS[rng.int(SETS.length)] : [...SETS[rng.int(SETS.length)]!, ...SETS[rng.int(SETS.length)]!];
    out.push({
      heroId, cell, level: 1 + rng.int(40), star: 1 + rng.int(7), awakened: rng.chance(0.2),
      bonus: [{ stat: 'crit', value: rng.next() * 0.3 }, { stat: 'dodge', value: rng.next() * 0.2 }],
      ...(passives ? { passives } : {})
    });
  }
  return out;
}

function checkLog(log: BattleLog) {
  const maxHp: Record<string, number> = Object.fromEntries(log.units.map(u => [u.uid, u.maxHp]));
  const alive = new Set(log.units.map(u => u.uid));
  let last = 0;
  for (const e of log.events) {
    expect(e.time).toBeGreaterThanOrEqual(last);
    last = e.time;
    if (e.t === 'attack') expect(alive.has(e.actor)).toBe(true);
    if (e.t !== 'impact') continue;
    for (const h of e.hits) {
      if (h.kind === 'revive') alive.add(h.target);
      if (h.kind === 'damage' || h.kind === 'heal') {
        expect(h.hp).toBeGreaterThanOrEqual(0);
        expect(h.hp).toBeLessThanOrEqual(maxHp[h.target]!);
      }
      if (h.kind === 'damage' || h.kind === 'rage') {
        expect(h.rage).toBeGreaterThanOrEqual(0);
        expect(h.rage).toBeLessThanOrEqual(100);
      }
      if (h.kind === 'damage') {
        if (!h.absorbed) expect(h.amount).toBeGreaterThan(0);
        if (h.died) alive.delete(h.target);
      }
    }
  }
  expect(log.duration).toBeLessThanOrEqual(DEFAULT_MAX_TIME + 1e-6);
  expect(log.events.at(-1)).toEqual({ t: 'end', time: log.duration, winner: log.winner });
  for (const u of log.units) expect(alive.has(u.uid)).toBe(log.finalHp[u.uid]! > 0);
  if (log.duration < DEFAULT_MAX_TIME - 1e-6) {
    for (const u of log.units) if (u.side !== log.winner) expect(log.finalHp[u.uid]).toBe(0);
  }
}

describe('Bất biến qua 300 trận khi nhiều đơn vị mang nội tại bộ', () => {
  it('bộ tướng thử và nội tại bộ hợp lệ', () => {
    expect(validateContent(KIT)).toEqual([]);
    for (const s of SETS) for (const p of s) expect(validatePassive('set', p, KIT)).toEqual([]);
  });

  it('máu, nộ trong miền, thời gian tăng, kết thúc đúng, tất định, có đòn thêm', { timeout: 60_000 }, () => {
    const rng = new Rng(5005);
    let extras = 0;
    for (let i = 0; i < 300; i++) {
      const input = { seed: rng.int(1e9), left: { units: randomTeam(rng) }, right: { units: randomTeam(rng) } };
      const log = simulateBattle(input, KIT);
      checkLog(log);
      if (i % 25 === 0) expect(simulateBattle(input, KIT)).toEqual(log);
      extras += log.events.filter(e => e.t === 'attack' && !e.ult && e.windup === 0).length;
    }
    expect(extras).toBeGreaterThan(50);
  });
});
