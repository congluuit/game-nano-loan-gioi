// Trạng thái và hiệu ứng: mỗi hiệu ứng một ca đúng, tùy chọn của damage và heal, luật mục tiêu mới,
// và bất biến 300 trận ngẫu nhiên với bộ tướng thử dùng đủ hiệu ứng mới. Content tự dựng như battle.test.ts.
import { describe, expect, it } from 'vitest';
import { Battle, CRIT_MULT, DEF_K, DEF_K_LEVEL, DEF_K_POW, HP_SCALE, Rng, simulateBattle, START_RAGE, hasStatus, statusValue } from '../src';
import type { BattleInput, Content, Effect, HeroDef, Hit, SimEvent, SimUnit, StatusKind, UnitInput } from '../src';
import { dealDamage, defK, resolve, runEffects, takeDamage } from '../src/battle/effects';
import { applyControl, damageTakenMult, statusStat, tickStatus } from '../src/battle/status';
import { foesOf, pickTarget, resolveTargets } from '../src/battle/targeting';

const BASE = { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0, dodge: 0, rageGain: 1 };

const hero = (id: string, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role: 'warrior', rarity: 'SR', tint: '#ffffff', quote: '',
  base: BASE,
  basic: { id: `${id}_b`, name: 'b', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 1 }] },
  ultimate: { id: `${id}_u`, name: 'u', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'frontRow', mult: 2 }] },
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});
const skill = (id: string, effects: Effect[]) => ({ id, name: id, vfx: 'magic', color: '#ffffff', effects });

const progression: Content['progression'] = {
  starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
  starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
  rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1 },
  transcendMult: [1, 1.12],
  levelStatRate: 0.085,
  critPerStar: 0.005,
  dodgePerStar: 0.005,
  awakenStatRate: 0.1
};

const content: Content = {
  heroes: {
    a: hero('a'),
    b: hero('b', { base: { ...BASE, atk: 650 } }),
    c: hero('c', { passive: { name: 'revive', desc: '', effect: { kind: 'reviveOnce', hpPct: 0.5 } } }),
    t: hero('t', { role: 'tank', base: { ...BASE, def: 900 } }),
    m: hero('m', { role: 'mage' }),
    k: hero('k', { role: 'control', basic: skill('k_b', [{ kind: 'damage', target: 'front', mult: 0.5 }]) }),
    y: hero('y', { role: 'assassin', base: { ...BASE, dodge: 0.25 } })
  },
  factions: { x: { id: 'x', name: 'X', color: '#ff0000', beats: 'none' } },
  formations: [],
  bonds: [],
  progression
};

type Slot = [heroId: string, cell: number];
const team = (s: Slot[]): UnitInput[] => s.map(([heroId, cell]) => ({ heroId, cell, level: 1 }));
const mk = (left: Slot[], right: Slot[], seed = 1, c: Content = content) => new Battle({ seed, left: { units: team(left) }, right: { units: team(right) } }, c);
const U = (b: Battle, uid: string) => b.units.find(x => x.uid === uid)!;
/** Áp hiệu ứng như một chiêu (không phát impact), trả về hits. */
const cast = (b: Battle, u: SimUnit, effects: Effect[], primary: SimUnit | null = null, ult = false) => {
  const hits: Hit[] = [];
  runEffects(b, u, effects, primary, ult, hits);
  return hits;
};
const statusEvents = (b: Battle) => b.events.filter((e): e is Extract<SimEvent, { t: 'status' }> => e.t === 'status');
const dmgOn = (hits: Hit[], uid: string) => hits.find((h): h is Extract<Hit, { kind: 'damage' }> => h.kind === 'damage' && h.target === uid);
/** Chạy tới thời điểm until, gom sự kiện. */
const runTo = (b: Battle, until: number) => {
  const out: SimEvent[] = [];
  while (!b.done && b.time < until - 1e-9) out.push(...b.step());
  return out;
};

describe('Khiên', () => {
  it('Hit shield khi được khiên, hút sát thương (absorbed), vỡ thì phát status hết hạn', () => {
    const b = mk([['t', 4]], [['a', 4]]);
    const L = U(b, 'L4'), R = U(b, 'R4');
    const amount = Math.round(b.stat(L, 'atk') * HP_SCALE * 0.5);
    expect(cast(b, L, [{ kind: 'shield', target: 'self', mult: 1, seconds: 5 }])).toEqual([{ target: 'L4', kind: 'shield', amount, shield: amount }]);
    expect(statusEvents(b).at(-1)).toEqual({ t: 'status', time: 0, unit: 'L4', status: 'shield', until: 5, value: amount, src: 'L4' });

    const h1: Hit[] = [];
    takeDamage(b, R, L, 100, false, false, h1);
    expect(dmgOn(h1, 'L4')).toMatchObject({ amount: 0, absorbed: 100, hp: L.maxHp, died: false });
    expect(statusValue(L, 'shield', 0)).toBe(amount - 100);

    const h2: Hit[] = [];
    takeDamage(b, R, L, amount, false, false, h2);
    expect(dmgOn(h2, 'L4')).toMatchObject({ amount: 100, absorbed: amount - 100, hp: L.maxHp - 100 });
    expect(hasStatus(L, 'shield', 0)).toBe(false);
    expect(statusEvents(b).at(-1)).toEqual({ t: 'status', time: 0, unit: 'L4', status: 'shield', until: 0 });
  });

  it('pctMaxHp; cùng người gây lấy lượng lớn hơn, khác người gây cộng dồn', () => {
    const b = mk([['t', 4], ['a', 3]], [['a', 4]]);
    const L = U(b, 'L4'), A = U(b, 'L3');
    const big = Math.round(L.maxHp * 0.25);
    expect(cast(b, L, [{ kind: 'shield', target: 'self', pctMaxHp: 0.25, seconds: 4 }])).toEqual([{ target: 'L4', kind: 'shield', amount: big, shield: big }]);
    const small = Math.round(L.maxHp * 0.1);
    expect(cast(b, L, [{ kind: 'shield', target: 'self', pctMaxHp: 0.1, seconds: 4 }])).toEqual([{ target: 'L4', kind: 'shield', amount: 0, shield: big }]);
    const fromA = Math.round(A.maxHp * 0.1);
    L.hp -= 1;
    expect(cast(b, A, [{ kind: 'shield', target: 'lowestHpAlly', pctMaxHp: 0.1, seconds: 2 }]).at(-1)).toMatchObject({ amount: fromA, shield: big + fromA });
    // Bản sắp hết hạn (của A, 2 giây) hút trước.
    const h: Hit[] = [];
    takeDamage(b, U(b, 'R4'), L, fromA, false, false, h);
    expect(L.statuses.filter(s => s.kind === 'shield').map(s => s.src?.uid)).toEqual(['L4']);
  });
});

describe('Khiêu khích', () => {
  it('đổi mục tiêu ngay, pickTarget và luật front buộc về kẻ khiêu khích, đòn lan vẫn lan', () => {
    const b = mk([['t', 1], ['a', 0]], [['a', 4], ['a', 5], ['m', 7]]);
    const T = U(b, 'L1'), A = U(b, 'L0'), R4 = U(b, 'R4');
    R4.target = A;
    cast(b, T, [{ kind: 'taunt', target: 'allEnemies', seconds: 2 }]);
    for (const uid of ['R4', 'R5', 'R7']) {
      const r = U(b, uid);
      expect(r.target).toBe(T);
      expect(pickTarget(b, r)).toBe(T);
      expect(foesOf(b, r)).toEqual([T]);
    }
    expect(resolveTargets(b, R4, 'front', [], A, false)).toEqual([T]);
    expect(resolveTargets(b, R4, 'allEnemies', [], A, false)).toHaveLength(2);
    expect(statusEvents(b).filter(e => e.status === 'taunt').map(e => [e.unit, e.until, e.src])).toEqual([['R4', 2, 'L1'], ['R5', 2, 'L1'], ['R7', 2, 'L1']]);
    b.time = 2;
    expect(foesOf(b, R4)).toHaveLength(2);
  });

  it('trong trận, kẻ bị khiêu khích chỉ đánh người gây cho tới khi hết hạn', () => {
    const b = mk([['t', 1], ['a', 0]], [['a', 4], ['a', 5], ['m', 7]], 3);
    cast(b, U(b, 'L1'), [{ kind: 'taunt', target: 'allEnemies', seconds: 4 }]);
    // Bước 4,0 trạng thái đã hết hạn nên chỉ xét tới bước ngay trước.
    const attacks = runTo(b, 3.95).filter(e => e.t === 'attack' && e.actor.startsWith('R'));
    expect(attacks.length).toBeGreaterThan(2);
    for (const e of attacks) if (e.t === 'attack') expect(e.target).toBe('L1');
  });

  it('khiêu khích mới thay cái cũ; kẻ khiêu khích ngã thì hết', () => {
    const b = mk([['t', 1], ['t', 0]], [['a', 4]]);
    const R = U(b, 'R4');
    cast(b, U(b, 'L1'), [{ kind: 'taunt', target: 'front', seconds: 3 }]);
    cast(b, U(b, 'L0'), [{ kind: 'taunt', target: 'front', seconds: 3 }]);
    expect(R.statuses.filter(s => s.kind === 'taunt').map(s => s.src?.uid)).toEqual(['L0']);
    U(b, 'L0').alive = false;
    expect(foesOf(b, R).map(f => f.uid)).toEqual(['L1']);
  });
});

describe('Mê hoặc', () => {
  it('đánh đồng đội gần nhất, không tung tuyệt kỹ, hết hạn thì quay về đánh địch', () => {
    const b = mk([['k', 4]], [['a', 4], ['a', 7]], 2);
    const R4 = U(b, 'R4');
    cast(b, U(b, 'L4'), [{ kind: 'charm', target: 'front', seconds: 3 }]);
    expect(statusEvents(b).at(-1)).toMatchObject({ unit: 'R4', status: 'charm', until: 3, src: 'L4' });
    expect(pickTarget(b, R4)?.uid).toBe('R7');
    R4.rage = 100;
    const during = runTo(b, 2.95);
    const mine = during.filter(e => e.t === 'attack' && e.actor === 'R4');
    expect(mine.length).toBeGreaterThan(0);
    for (const e of mine) if (e.t === 'attack') { expect(e.target).toBe('R7'); expect(e.ult).toBe(false); }
    const hitAlly = during.some(e => e.t === 'impact' && e.actor === 'R4' && e.hits.some(h => h.kind === 'damage' && h.target === 'R7'));
    expect(hitAlly).toBe(true);
    const after = runTo(b, 6).filter(e => e.t === 'attack' && e.actor === 'R4');
    expect(after.length).toBeGreaterThan(0);
    for (const e of after) if (e.t === 'attack') expect(e.target).toBe('L4');
  });

  it('chance trượt thì Hit resist; không còn đồng đội thì đánh địch như thường, mê hoặc đè khiêu khích', () => {
    const b = mk([['k', 4], ['t', 1]], [['a', 4]]);
    const R = U(b, 'R4');
    expect(cast(b, U(b, 'L4'), [{ kind: 'charm', target: 'front', seconds: 3, chance: 0 }])).toEqual([{ target: 'R4', kind: 'resist' }]);
    cast(b, U(b, 'L4'), [{ kind: 'charm', target: 'front', seconds: 3 }]);
    expect(foesOf(b, R).map(f => f.uid)).toEqual(['L1', 'L4']);
    cast(b, U(b, 'L1'), [{ kind: 'taunt', target: 'front', seconds: 3 }]);
    expect(R.target).toBeNull();
    expect(foesOf(b, R).map(f => f.uid)).toEqual(['L1']);
  });
});

describe('Thiêu, độc', () => {
  it('mỗi giây trừ pct Công người gây, bỏ qua thủ, impact dot_burn từ người gây, không cộng nộ', () => {
    const b = mk([['a', 4]], [['t', 4]]);
    const L = U(b, 'L4'), R = U(b, 'R4');
    cast(b, L, [{ kind: 'dot', target: 'front', dot: 'burn', pct: 0.2, seconds: 3 }]);
    const per = Math.round(b.stat(L, 'atk') * 0.2);
    expect(statusEvents(b).at(-1)).toMatchObject({ unit: 'R4', status: 'burn', until: 3, src: 'L4' });
    const hp0 = R.hp;
    for (const t of [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]) { b.time = t; tickStatus(b, t); }
    const dots = b.events.filter(e => e.t === 'impact');
    expect(dots.map(e => e.time)).toEqual([1, 2, 3]);
    for (const e of dots) {
      expect(e).toMatchObject({ actor: 'L4', skill: 'dot_burn', ult: false });
      if (e.t === 'impact') expect(e.hits).toEqual([{ target: 'R4', kind: 'damage', amount: per, crit: false, counter: false, hp: expect.any(Number), rage: START_RAGE, died: false, revived: false, dot: 'burn' }]);
    }
    expect(R.hp).toBe(hp0 - 3 * per);
    expect(R.statuses).toEqual([]);
  });

  it('khác người gây cộng dồn (mỗi nguồn một impact), cùng người gây làm mới', () => {
    const b = mk([['a', 4], ['b', 3]], [['a', 4]]);
    const R = U(b, 'R4');
    cast(b, U(b, 'L4'), [{ kind: 'dot', target: 'front', dot: 'poison', pct: 0.1, seconds: 2 }]);
    cast(b, U(b, 'L3'), [{ kind: 'dot', target: 'front', dot: 'poison', pct: 0.1, seconds: 2 }]);
    b.time = 0.5;
    cast(b, U(b, 'L4'), [{ kind: 'dot', target: 'front', dot: 'poison', pct: 0.1, seconds: 2 }]);
    expect(R.statuses.map(s => [s.src?.uid, s.until])).toEqual([['L4', 2.5], ['L3', 2]]);
    for (const t of [1, 2, 2.5]) { b.time = t; tickStatus(b, t); }
    const dots = b.events.filter(e => e.t === 'impact').map(e => (e.t === 'impact' ? [e.time, e.actor, e.skill] : []));
    expect(dots).toEqual([[1, 'L4', 'dot_poison'], [1, 'L3', 'dot_poison'], [2, 'L4', 'dot_poison'], [2, 'L3', 'dot_poison']]);
  });

  it('chết vì dot vẫn qua takeDamage: hồi sinh được, gục thì xóa trạng thái', () => {
    const b = mk([['a', 4]], [['c', 4], ['a', 3]]);
    const C = U(b, 'R4'), A = U(b, 'R3');
    cast(b, U(b, 'L4'), [{ kind: 'dot', target: 'allEnemies', dot: 'burn', pct: 0.2, seconds: 3 }]);
    C.hp = 5; A.hp = 5;
    b.time = 1; tickStatus(b, 1);
    const e = b.events.at(-1);
    if (e?.t !== 'impact') throw new Error('không có impact dot');
    expect(dmgOn(e.hits, 'R4')).toMatchObject({ revived: true, died: false, hp: Math.round(C.maxHp * 0.5), dot: 'burn' });
    expect(dmgOn(e.hits, 'R3')).toMatchObject({ died: true, hp: 0, dot: 'burn' });
    expect(A.alive).toBe(false);
    expect(A.statuses).toEqual([]);
  });
});

describe('Chậm, hút máu, rút nộ', () => {
  it('chậm trừ tốc theo phần trăm, cộng dồn có trần', () => {
    const b = mk([['a', 4], ['b', 3]], [['a', 4]]);
    const R = U(b, 'R4');
    const spd = b.stat(R, 'spd');
    cast(b, U(b, 'L4'), [{ kind: 'slow', target: 'front', pct: 0.3, seconds: 4 }]);
    expect(statusStat(b, R, 'spd')).toBeCloseTo(-0.3, 9);
    expect(b.stat(R, 'spd')).toBeCloseTo(spd * 0.7, 9);
    cast(b, U(b, 'L3'), [{ kind: 'slow', target: 'front', pct: 0.6, seconds: 4 }]);
    expect(b.stat(R, 'spd')).toBeCloseTo(spd * 0.3, 9);
    b.time = 4;
    expect(b.stat(R, 'spd')).toBe(spd);
  });

  it('nhịp đánh chậm theo tốc', () => {
    const gap = (slow: boolean) => {
      const b = mk([['a', 4]], [['t', 4]], 4);
      if (slow) cast(b, U(b, 'L4'), [{ kind: 'slow', target: 'self', pct: 0.5, seconds: 20 }]);
      const at = runTo(b, 8).filter(e => e.t === 'attack' && e.actor === 'L4' && !e.ult).map(e => e.time);
      return at[2]! - at[1]!;
    };
    expect(gap(true)).toBeGreaterThan(gap(false) * 1.8);
  });

  it('trạng thái hút máu và tùy chọn lifesteal hồi theo máu thật đã trừ', () => {
    const b = mk([['a', 4]], [['t', 4]]);
    const L = U(b, 'L4');
    cast(b, L, [{ kind: 'lifesteal', target: 'self', pct: 0.4, seconds: 5 }]);
    L.hp = 1000;
    const hits = cast(b, L, [{ kind: 'damage', target: 'front', mult: 1, lifesteal: 0.1 }]);
    const dealt = dmgOn(hits, 'R4')!.amount;
    expect(hits.at(-1)).toEqual({ target: 'L4', kind: 'heal', amount: Math.round(dealt * 0.5), hp: 1000 + Math.round(dealt * 0.5) });
  });

  it('rút nộ, steal cộng cho người tung', () => {
    const b = mk([['a', 4]], [['a', 4]]);
    const L = U(b, 'L4'), R = U(b, 'R4');
    R.rage = 50;
    expect(cast(b, L, [{ kind: 'rageDrain', target: 'front', value: 20, steal: true }])).toEqual([
      { target: 'R4', kind: 'drain', value: 20, rage: 30 },
      { target: 'L4', kind: 'rage', value: 20, rage: START_RAGE + 20 }
    ]);
    R.rage = 5;
    expect(cast(b, L, [{ kind: 'rageDrain', target: 'front', value: 20 }])).toEqual([{ target: 'R4', kind: 'drain', value: 5, rage: 0 }]);
  });
});

describe('Xóa trạng thái', () => {
  it('debuff xóa trạng thái xấu và buff chỉ số âm, giữ trạng thái tốt; count giới hạn theo thứ tự nặng trước', () => {
    const b = mk([['a', 4], ['a', 3]], [['a', 4]]);
    const L = U(b, 'L4'), R = U(b, 'R4');
    cast(b, R, [
      { kind: 'dot', target: 'front', dot: 'burn', pct: 0.1, seconds: 5 },
      { kind: 'slow', target: 'prev', pct: 0.2, seconds: 5 },
      { kind: 'markTarget', target: 'prev', pct: 0.2, seconds: 5 },
      { kind: 'buff', target: 'prev', stat: 'atk', value: -0.2, turns: 2 }
    ], L);
    cast(b, L, [{ kind: 'shield', target: 'self', mult: 1, seconds: 5 }, { kind: 'buff', target: 'self', stat: 'def', value: 0.2, turns: 2 }]);
    expect(cast(b, U(b, 'L3'), [{ kind: 'dispel', target: 'allAllies', what: 'debuff', count: 1 }]).filter(h => h.target === 'L4')).toEqual([{ target: 'L4', kind: 'dispel', removed: ['burn'] }]);
    expect(cast(b, U(b, 'L3'), [{ kind: 'dispel', target: 'allAllies', what: 'debuff' }]).filter(h => h.target === 'L4')).toEqual([{ target: 'L4', kind: 'dispel', removed: ['slow', 'mark'] }]);
    expect(L.buffs.map(x => x.value)).toEqual([0.2]);
    expect(hasStatus(L, 'shield', 0)).toBe(true);
    expect(statusEvents(b).filter(e => e.until === 0).map(e => e.status)).toEqual(['burn', 'slow', 'mark']);
    expect(cast(b, R, [{ kind: 'dispel', target: 'front', what: 'buff' }], L)).toEqual([{ target: 'L4', kind: 'dispel', removed: ['shield'] }]);
    expect(L.buffs).toEqual([]);
  });

  it('xóa mê hoặc thì quay về đánh địch', () => {
    const b = mk([['k', 4]], [['a', 4], ['a', 7]]);
    const R4 = U(b, 'R4');
    cast(b, U(b, 'L4'), [{ kind: 'charm', target: 'front', seconds: 3 }]);
    R4.target = U(b, 'R7');
    cast(b, U(b, 'R7'), [{ kind: 'dispel', target: 'allAllies', what: 'debuff' }]);
    expect(R4.target).toBeNull();
    expect(pickTarget(b, R4)?.uid).toBe('L4');
  });
});

describe('Ghi tên, giảm thương, miễn thương, phản đòn', () => {
  it('ghi tên và giảm thương đổi hệ số sát thương nhận vào', () => {
    const b = mk([['a', 4]], [['a', 4]]);
    const L = U(b, 'L4'), R = U(b, 'R4');
    cast(b, L, [{ kind: 'markTarget', target: 'front', pct: 0.3, seconds: 6 }]);
    expect(damageTakenMult(b, R, L)).toBeCloseTo(1.3, 9);
    cast(b, R, [{ kind: 'status', target: 'self', status: 'reduce', value: 0.5, seconds: 3 }]);
    expect(damageTakenMult(b, R, L)).toBeCloseTo(1.3 * 0.5, 9);
    cast(b, R, [{ kind: 'status', target: 'self', status: 'reduce', value: 0.5, seconds: 3 }], null);
    cast(b, L, [{ kind: 'status', target: 'front', status: 'reduce', value: 0.5, seconds: 3 }]);
    expect(damageTakenMult(b, R, L)).toBeCloseTo(1.3 * 0.2, 9);
  });

  it('ghi tên làm đòn thật mạnh hơn đúng tỷ lệ (không gọi thêm rng)', () => {
    const amount = (mark: boolean) => {
      const b = mk([['a', 4]], [['a', 4]], 9);
      if (mark) cast(b, U(b, 'L4'), [{ kind: 'markTarget', target: 'front', pct: 0.3, seconds: 6 }]);
      return dmgOn(cast(b, U(b, 'L4'), [{ kind: 'damage', target: 'front', mult: 1 }]), 'R4')!.amount;
    };
    expect(Math.abs(amount(true) - amount(false) * 1.3)).toBeLessThanOrEqual(1.15);
  });

  it('miễn thương: Hit immune, máu không đổi, thiêu cũng không vào', () => {
    const b = mk([['a', 4]], [['a', 4]]);
    const L = U(b, 'L4'), R = U(b, 'R4');
    cast(b, R, [{ kind: 'status', target: 'self', status: 'immune', seconds: 2 }]);
    const hp = R.hp;
    expect(cast(b, L, [{ kind: 'damage', target: 'front', mult: 3, hits: 2 }])).toEqual([{ target: 'R4', kind: 'immune' }, { target: 'R4', kind: 'immune' }]);
    cast(b, L, [{ kind: 'dot', target: 'front', dot: 'burn', pct: 0.5, seconds: 2 }]);
    b.time = 1; tickStatus(b, 1);
    expect(b.events.at(-1)).toMatchObject({ t: 'impact', hits: [{ target: 'R4', kind: 'immune' }] });
    expect(R.hp).toBe(hp);
  });

  it('phản đòn: kẻ đánh nhận value phần sát thương, không phản qua lại', () => {
    const b = mk([['a', 4]], [['a', 4]]);
    const L = U(b, 'L4'), R = U(b, 'R4');
    cast(b, R, [{ kind: 'status', target: 'self', status: 'reflect', value: 0.5, seconds: 3 }]);
    cast(b, L, [{ kind: 'status', target: 'self', status: 'reflect', value: 0.5, seconds: 3 }]);
    const hits = cast(b, L, [{ kind: 'damage', target: 'front', mult: 1 }]);
    const dealt = dmgOn(hits, 'R4')!.amount;
    expect(hits.filter(h => h.kind === 'damage').map(h => h.target)).toEqual(['R4', 'L4']);
    expect(dmgOn(hits, 'L4')!.amount).toBe(Math.round(dealt * 0.5));
  });
});

describe('Ẩn thân, miễn khống chế, cường hóa, tự mất máu', () => {
  it('ẩn thân: không bị chọn trừ khi chỉ còn nó; địch đang nhắm nó chọn lại', () => {
    const b = mk([['a', 4]], [['a', 4], ['a', 7]]);
    const L = U(b, 'L4'), R4 = U(b, 'R4');
    L.target = R4;
    L.retargetAt = 99;
    cast(b, R4, [{ kind: 'status', target: 'self', status: 'stealth', seconds: 2 }]);
    expect(L.retargetAt).toBe(0);
    expect(foesOf(b, L).map(f => f.uid)).toEqual(['R7']);
    expect(pickTarget(b, L)?.uid).toBe('R7');
    expect(resolveTargets(b, L, 'allEnemies', [], R4, true).map(f => f.uid)).toEqual(['R7']);
    expect(resolveTargets(b, L, 'front', [], R4, false).map(f => f.uid)).toEqual(['R7']);
    U(b, 'R7').alive = false;
    expect(foesOf(b, L).map(f => f.uid)).toEqual(['R4']);
  });

  it('miễn khống chế chặn choáng, câm, mê hoặc, khiêu khích, chậm bằng Hit immune', () => {
    const b = mk([['k', 4]], [['a', 4]]);
    const L = U(b, 'L4'), R = U(b, 'R4');
    cast(b, R, [{ kind: 'status', target: 'self', status: 'ccImmune', seconds: 3 }]);
    const hits: Hit[] = [];
    applyControl(b, L, { kind: 'control', target: 'front', status: 'stun', turns: 2, chance: 1 }, [R], hits);
    hits.push(...cast(b, L, [
      { kind: 'charm', target: 'front', seconds: 2 },
      { kind: 'taunt', target: 'front', seconds: 2 },
      { kind: 'slow', target: 'front', pct: 0.5, seconds: 2 }
    ]));
    expect(hits).toEqual(Array(4).fill({ target: 'R4', kind: 'immune' }));
    expect(R.stunUntil).toBe(0);
    expect(R.statuses.map(s => s.kind)).toEqual(['ccImmune']);
  });

  it('cường hóa nhân đòn kế tiếp rồi hết; áp trong chiêu thì chỉ tác dụng từ chiêu sau', () => {
    const run = (empower: boolean) => {
      const b = mk([['a', 4]], [['t', 4]], 5);
      const L = U(b, 'L4'), R = U(b, 'R4');
      const sk = skill('emp', [{ kind: 'status', target: 'self', status: 'empower', value: 3, seconds: 9 }, { kind: 'damage', target: 'front', mult: 1 }]);
      const plain = skill('hit', [{ kind: 'damage', target: 'front', mult: 1 }]);
      resolve(b, L, empower ? sk : plain, false, R);
      resolve(b, L, plain, false, R);
      resolve(b, L, plain, false, R);
      const out = b.events.filter(e => e.t === 'impact').map(e => (e.t === 'impact' ? dmgOn(e.hits, 'R4')!.amount : 0));
      return { out, b, L };
    };
    const base = run(false).out, emp = run(true);
    expect(Math.abs(emp.out[0]! - base[0]!)).toBeLessThanOrEqual(0);
    expect(Math.abs(emp.out[1]! - base[1]! * 3)).toBeLessThanOrEqual(2);
    expect(emp.out[2]).toBe(base[2]);
    expect(hasStatus(emp.L, 'empower', 0)).toBe(false);
    expect(statusEvents(emp.b).map(e => [e.status, e.until])).toEqual([['empower', 9], ['empower', 0]]);
  });

  it('tự mất pct máu hiện tại, không chết vì nó', () => {
    const b = mk([['a', 4]], [['a', 4]]);
    const L = U(b, 'L4');
    L.hp = 1000;
    expect(cast(b, L, [{ kind: 'selfDamage', pct: 0.15 }])).toEqual([{ target: 'L4', kind: 'damage', amount: 150, crit: false, counter: false, hp: 850, rage: START_RAGE, died: false, revived: false, self: true }]);
    L.hp = 1;
    expect(cast(b, L, [{ kind: 'selfDamage', pct: 0.9 }])).toEqual([]);
    expect(L.hp).toBe(1);
  });
});

describe('Tùy chọn của damage và heal', () => {
  /** Hai trận giống hệt, cùng seed: đòn a và đòn b chỉ khác tùy chọn, nên tỷ lệ sát thương đúng bằng hệ số. */
  const pair = (a: Effect, bEff: Effect, setup: (b: Battle) => void = () => {}, attacker = 'a') => {
    const one = (eff: Effect) => {
      const b = mk([[attacker, 4]], [['t', 4]], 11);
      setup(b);
      const hits = cast(b, U(b, 'L4'), [eff]);
      return { hit: dmgOn(hits, 'R4')!, hits, b };
    };
    return [one(a), one(bEff)] as const;
  };
  const near = (x: number, y: number, k: number) => expect(Math.abs(y - x * k)).toBeLessThanOrEqual(0.5 + 0.5 * k + 1e-9);
  const D: Effect = { kind: 'damage', target: 'front', mult: 1 };

  it('missingHpBonus theo máu đã mất của mục tiêu', () => {
    const [x, y] = pair(D, { ...D, missingHpBonus: 1 }, b => { const r = U(b, 'R4'); r.hp = r.maxHp / 2; });
    near(x.hit.amount, y.hit.amount, 1.5);
  });
  it('selfMissingHpBonus theo máu đã mất của mình', () => {
    const [x, y] = pair(D, { ...D, selfMissingHpBonus: 1 }, b => { const l = U(b, 'L4'); l.hp = l.maxHp / 4; });
    near(x.hit.amount, y.hit.amount, 1.75);
  });
  it('ignoreDef bỏ qua phần thủ', () => {
    const [x, y] = pair(D, { ...D, ignoreDef: 1 });
    const d = x.b.stat(U(x.b, 'R4'), 'def');
    near(x.hit.amount, y.hit.amount, (d + DEF_K) / DEF_K);
  });
  it('K của công thức Thủ theo cấp bên đánh: giữ DEF_K tới DEF_K_LEVEL, trên đó nhân tỷ lệ hệ số cấp mũ DEF_K_POW', () => {
    const at = (lv: number) => (b: Battle) => { (U(b, 'L4') as { level: number }).level = lv; };
    const [x] = pair(D, D);
    const [y] = pair(D, D, at(DEF_K_LEVEL));
    const [z] = pair(D, D, at(220));
    expect(y.hit.amount).toBe(x.hit.amount);
    expect(defK(x.b, 1)).toBe(DEF_K);
    expect(defK(x.b, DEF_K_LEVEL)).toBe(DEF_K);
    const g = (lv: number) => 1 + 0.085 * (lv - 1);
    const k = DEF_K * (g(220) / g(DEF_K_LEVEL)) ** DEF_K_POW;
    expect(defK(x.b, 220)).toBeCloseTo(k, 6);
    const d = x.b.stat(U(x.b, 'R4'), 'def');
    near(x.hit.amount, z.hit.amount, (k / (d + k)) * ((d + DEF_K) / DEF_K));
  });
  it('thủ âm (giảm thủ chồng quá 100%) kẹp về 0: sát thương như bỏ qua hết thủ', () => {
    const [x, y] = pair({ ...D, ignoreDef: 1 }, D, b => { U(b, 'R4').buffs.push({ stat: 'def', value: -1.6, until: 99 }); });
    expect(y.b.stat(U(y.b, 'R4'), 'def')).toBeLessThan(0);
    expect(y.hit.amount).toBe(x.hit.amount);
  });
  it('statScale cộng stat của mình vào mult', () => {
    const [x, y] = pair(D, { ...D, statScale: { stat: 'dodge', k: 2 } }, undefined, 'y');
    near(x.hit.amount, y.hit.amount, 1 + x.b.stat(U(x.b, 'L4'), 'dodge') * 2);
  });
  it('vsControlled chỉ khi mục tiêu đang bị khống chế', () => {
    const [x, y] = pair(D, { ...D, vsControlled: 0.5 }, b => { U(b, 'R4').stunUntil = 5; });
    near(x.hit.amount, y.hit.amount, 1.5);
    const [p, q] = pair(D, { ...D, vsControlled: 0.5 });
    expect(q.hit.amount).toBe(p.hit.amount);
  });
  it('crit chắc chắn chí mạng', () => {
    const [x, y] = pair(D, { ...D, crit: true });
    expect(x.hit.crit).toBe(false);
    expect(y.hit.crit).toBe(true);
    expect(y.hit.amount / x.hit.amount).toBeGreaterThan(CRIT_MULT * 0.95 / 1.05 - 0.01);
    expect(y.hit.amount / x.hit.amount).toBeLessThan(CRIT_MULT * 1.05 / 0.95 + 0.01);
  });

  it('heal pctMaxHp theo máu tối đa mục tiêu; fromDealt theo sát thương chiêu vừa gây', () => {
    const b = mk([['a', 4], ['a', 3]], [['t', 4]]);
    const L = U(b, 'L4'), A = U(b, 'L3');
    A.hp = 100;
    expect(cast(b, L, [{ kind: 'heal', target: 'lowestHpAlly', mult: 5, pctMaxHp: 0.2 }])).toEqual([{ target: 'L3', kind: 'heal', amount: Math.round(A.maxHp * 0.2), hp: 100 + Math.round(A.maxHp * 0.2) }]);
    L.hp = 100;
    const hits = cast(b, L, [{ kind: 'damage', target: 'front', mult: 1 }, { kind: 'heal', target: 'self', mult: 0, fromDealt: 0.5 }]);
    const dealt = dmgOn(hits, 'R4')!.amount;
    expect(hits.at(-1)).toEqual({ target: 'L4', kind: 'heal', amount: Math.round(dealt * 0.5), hp: 100 + Math.round(dealt * 0.5) });
  });
});

describe('Luật mục tiêu mới', () => {
  // Ta: ô 0, 1, 3, 4, 7. Địch: ô 0, 1, 2, 4, 5 (R5 Công cao nhất).
  const make = () => mk([['a', 0], ['a', 1], ['a', 3], ['a', 4], ['a', 7]], [['a', 0], ['a', 1], ['a', 2], ['a', 4], ['b', 5]]);
  const ids = (xs: SimUnit[]) => xs.map(x => x.uid);
  const T = (b: Battle, uid: string, rule: Parameters<typeof resolveTargets>[2]) => ids(resolveTargets(b, U(b, uid), rule, [], null, false));

  it('nearest3, highestAtkEnemy, enemyColumn', () => {
    const b = make();
    expect(T(b, 'L4', 'nearest3')).toEqual(['R1', 'R0', 'R2']);
    expect(T(b, 'L4', 'highestAtkEnemy')).toEqual(['R5']);
    expect(T(b, 'L4', 'enemyColumn')).toEqual(['R1', 'R4']);
    expect(T(b, 'L3', 'enemyColumn')).toEqual(['R0']);
    // Cột theo vị trí x hiện tại.
    U(b, 'R2').x = 380;
    expect(T(b, 'L4', 'enemyColumn')).toEqual(['R1', 'R2', 'R4']);
  });

  it('lastAttacker: kẻ vừa đánh mình, không có thì như front', () => {
    const b = make();
    const L4 = U(b, 'L4');
    expect(T(b, 'L4', 'lastAttacker')).toEqual(T(b, 'L4', 'front'));
    const h: Hit[] = [];
    takeDamage(b, U(b, 'R5'), L4, 10, false, false, h);
    expect(T(b, 'L4', 'lastAttacker')).toEqual(['R5']);
    U(b, 'R5').alive = false;
    expect(T(b, 'L4', 'lastAttacker')).toEqual(T(b, 'L4', 'front'));
  });

  it('allyColumn, allyRow, allyBehind, lowestHpAllies3', () => {
    const b = make();
    expect(T(b, 'L4', 'allyColumn')).toEqual(['L1', 'L4', 'L7']);
    expect(T(b, 'L4', 'allyRow')).toEqual(['L3', 'L4']);
    expect(T(b, 'L1', 'allyBehind')).toEqual(['L4']);
    expect(T(b, 'L4', 'allyBehind')).toEqual(['L7']);
    expect(T(b, 'L7', 'allyBehind')).toEqual([]);
    expect(T(b, 'L0', 'allyBehind')).toEqual(['L3']);
    U(b, 'L4').alive = false;
    expect(T(b, 'L1', 'allyBehind')).toEqual(['L7']);
    U(b, 'L0').hp *= 0.5; U(b, 'L7').hp *= 0.2; U(b, 'L3').hp *= 0.9;
    expect(T(b, 'L1', 'lowestHpAllies3')).toEqual(['L7', 'L0', 'L3']);
  });
});

// Bất biến

const S = (id: string, effects: Effect[]) => skill(id, effects);
const fuzz: Content = {
  ...content,
  heroes: {
    ...content.heroes,
    f_tank: hero('f_tank', {
      role: 'tank', base: { ...BASE, hp: 4200, def: 260 },
      ultimate: S('f_tank_u', [{ kind: 'shield', target: 'allAllies', mult: 1, seconds: 4 }, { kind: 'taunt', target: 'nearest3', seconds: 2 }]),
      passive: { name: 'p', desc: '', effect: { kind: 'ccResist', chance: 0.3 } }
    }),
    f_charm: hero('f_charm', {
      role: 'control',
      basic: S('f_charm_b', [{ kind: 'damage', target: 'front', mult: 0.8 }, { kind: 'slow', target: 'prev', pct: 0.3, seconds: 2 }]),
      ultimate: S('f_charm_u', [{ kind: 'charm', target: 'random2', seconds: 2, chance: 0.8 }, { kind: 'rageDrain', target: 'allEnemies', value: 20, steal: true }])
    }),
    f_dot: hero('f_dot', {
      role: 'mage',
      basic: S('f_dot_b', [{ kind: 'damage', target: 'front', mult: 0.9 }, { kind: 'dot', target: 'prev', dot: 'burn', pct: 0.15, seconds: 3 }]),
      ultimate: S('f_dot_u', [
        { kind: 'damage', target: 'backRow', mult: 1.5 }, { kind: 'dot', target: 'prev', dot: 'poison', pct: 0.2, seconds: 4 },
        { kind: 'markTarget', target: 'prev', pct: 0.3, seconds: 4 }
      ])
    }),
    f_heal: hero('f_heal', {
      role: 'healer',
      basic: S('f_heal_b', [{ kind: 'heal', target: 'lowestHpAlly', mult: 0.8 }]),
      ultimate: S('f_heal_u', [
        { kind: 'heal', target: 'lowestHpAllies3', mult: 0, pctMaxHp: 0.2 }, { kind: 'dispel', target: 'allAllies', what: 'debuff', count: 2 },
        { kind: 'status', target: 'allyBehind', status: 'immune', seconds: 2 }
      ])
    }),
    f_sin: hero('f_sin', {
      role: 'assassin', base: { ...BASE, crit: 0.2, dodge: 0.15 },
      basic: S('f_sin_b', [{ kind: 'damage', target: 'front', mult: 1, lifesteal: 0.3, vsControlled: 0.5 }]),
      ultimate: S('f_sin_u', [
        { kind: 'selfDamage', pct: 0.1 }, { kind: 'status', target: 'self', status: 'empower', value: 2, seconds: 6 },
        { kind: 'damage', target: 'lastAttacker', mult: 2, missingHpBonus: 1, crit: true }
      ]),
      passive: { name: 'p', desc: '', effect: { kind: 'reviveOnce', hpPct: 0.3 } }
    }),
    f_war: hero('f_war', {
      base: { ...BASE, dodge: 0.1 },
      basic: S('f_war_b', [{ kind: 'damage', target: 'front', mult: 1, statScale: { stat: 'dodge', k: 2 } }]),
      ultimate: S('f_war_u', [
        { kind: 'status', target: 'self', status: 'reflect', value: 0.5, seconds: 4 },
        { kind: 'status', target: 'self', status: 'reduce', value: 0.3, seconds: 4 },
        { kind: 'lifesteal', target: 'self', pct: 0.3, seconds: 4 },
        { kind: 'damage', target: 'enemyColumn', mult: 1.2, ignoreDef: 0.5, selfMissingHpBonus: 1 }
      ])
    }),
    f_sup: hero('f_sup', {
      role: 'support',
      ultimate: S('f_sup_u', [
        { kind: 'status', target: 'allyColumn', status: 'ccImmune', seconds: 3 },
        { kind: 'status', target: 'allyRow', status: 'stealth', seconds: 2 },
        { kind: 'dispel', target: 'allEnemies', what: 'buff' },
        { kind: 'damage', target: 'highestAtkEnemy', mult: 1.5 },
        { kind: 'heal', target: 'self', mult: 0, fromDealt: 0.5 }
      ])
    })
  }
};
const FUZZ_IDS = ['f_tank', 'f_charm', 'f_dot', 'f_heal', 'f_sin', 'f_war', 'f_sup', 'a', 'c'];

function fuzzTeam(rng: Rng): UnitInput[] {
  const n = 1 + rng.int(5);
  const ids = [...FUZZ_IDS];
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const out: UnitInput[] = [];
  for (let i = 0; i < n; i++) {
    const heroId = ids.splice(rng.int(ids.length), 1)[0]!;
    const cell = cells.splice(rng.int(cells.length), 1)[0]!;
    out.push({ heroId, cell, level: 1 + rng.int(40), boss: rng.chance(0.1) });
  }
  return out;
}

describe('Bất biến 300 trận ngẫu nhiên với đủ hiệu ứng mới', () => {
  it('máu trong [0, max], nộ trong [0, 100], thời gian tăng, kết thúc đúng, cùng seed cùng log', { timeout: 60_000 }, () => {
    const rng = new Rng(4242);
    const seenStatus = new Set<StatusKind>();
    const seenHit = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const input: BattleInput = { seed: rng.int(1e9), left: { units: fuzzTeam(rng) }, right: { units: fuzzTeam(rng) } };
      const log = simulateBattle(input, fuzz);
      if (i % 25 === 0) expect(simulateBattle(input, fuzz)).toEqual(log);
      const maxHp: Record<string, number> = Object.fromEntries(log.units.map(u => [u.uid, u.maxHp]));
      const alive = new Set(log.units.filter(u => !u.spawn).map(u => u.uid));
      let last = 0;
      for (const e of log.events) {
        expect(e.time).toBeGreaterThanOrEqual(last);
        last = e.time;
        if (e.t === 'attack') expect(alive.has(e.actor)).toBe(true);
        if (e.t === 'spawn') alive.add(e.unit.uid);
        if (e.t === 'despawn') alive.delete(e.unit);
        if (e.t === 'status') { seenStatus.add(e.status); expect(e.until).toBeGreaterThanOrEqual(e.time); }
        if (e.t !== 'impact' && e.t !== 'pulse') continue;
        if (e.t === 'impact' && e.skill.startsWith('dot_')) seenHit.add(e.skill);
        for (const h of e.hits) {
          seenHit.add(h.kind);
          if (h.kind === 'revive') alive.add(h.target);
          if (h.kind === 'damage' || h.kind === 'heal') {
            expect(h.hp).toBeGreaterThanOrEqual(0);
            expect(h.hp).toBeLessThanOrEqual(maxHp[h.target]!);
            expect(Number.isInteger(h.amount)).toBe(true);
          }
          if (h.kind === 'damage') {
            expect(h.amount).toBeGreaterThanOrEqual(0);
            expect(h.amount + (h.absorbed ?? 0)).toBeGreaterThan(0);
            if (h.absorbed) seenHit.add('absorbed');
            if (h.dot) seenHit.add(`dot:${h.dot}`);
            if (h.died) alive.delete(h.target);
          }
          if (h.kind === 'damage' || h.kind === 'rage' || h.kind === 'drain') {
            expect(h.rage).toBeGreaterThanOrEqual(0);
            expect(h.rage).toBeLessThanOrEqual(100);
          }
          if (h.kind === 'shield') { expect(h.amount).toBeGreaterThanOrEqual(0); expect(h.shield).toBeGreaterThan(0); }
        }
      }
      expect(log.duration).toBeLessThanOrEqual(90 + 1e-6);
      expect(log.events.at(-1)!.t).toBe('end');
      for (const u of log.units) {
        expect(log.finalHp[u.uid]).toBeGreaterThanOrEqual(0);
        expect(log.finalHp[u.uid]).toBeLessThanOrEqual(u.maxHp);
        expect(alive.has(u.uid)).toBe(log.finalHp[u.uid]! > 0);
      }
    }
    // Bộ tướng thử phải đi qua mọi trạng thái và kết quả mới, không thì test bất biến không canh được gì.
    const kinds: StatusKind[] = ['taunt', 'charm', 'slow', 'burn', 'poison', 'mark', 'shield', 'lifesteal', 'immune', 'reflect', 'reduce', 'stealth', 'ccImmune', 'empower'];
    expect(kinds.filter(k => !seenStatus.has(k))).toEqual([]);
    const hitKinds = ['drain', 'shield', 'dispel', 'immune', 'resist', 'absorbed', 'dot:burn', 'dot:poison', 'dot_burn', 'dot_poison'];
    expect(hitKinds.filter(k => !seenHit.has(k))).toEqual([]);
  });
});
