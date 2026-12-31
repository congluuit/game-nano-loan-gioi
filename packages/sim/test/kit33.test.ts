// Bỏ xấp xỉ kit. Luật mục tiêu highestAtkEnemies2, lowestHpAllies2,
// highestHpEnemy (kể cả chiêu Siêu Việt nhắm đúng địch đó), khiên perHit và ofTarget, firstUltSooner ultSeconds, extraAttack every.
import { describe, expect, it } from 'vitest';
import { Battle, validateContent } from '../src';
import type { Content, Effect, HeroDef, Hit, PassiveEffect, SimEvent, SkillDef } from '../src';
import { runEffects } from '../src/battle/effects';
import { addStatus, statusValue } from '../src/battle/status';
import { resolveTargets } from '../src/battle/targeting';
import type { SimUnit } from '../src/battle/state';

type Impact = Extract<SimEvent, { t: 'impact' }>;
type Attack = Extract<SimEvent, { t: 'attack' }>;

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
const withPassive = (effect: PassiveEffect, extra?: PassiveEffect[]): Partial<HeroDef> =>
  ({ passive: { name: 'p', desc: '', effect, ...(extra ? { extra } : {}) } });

const make = (heroes: HeroDef[]): Content => ({
  heroes: Object.fromEntries(heroes.map(h => [h.id, h])),
  factions: { x: { id: 'x', name: 'X', color: '#ff0000', beats: 'x' } },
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
    awakenStatRate: 0.1,
    transcendSkill: { unlock: 1, cooldown: 12, first: 6 }
  }
});

// Bao cát: không gây sát thương đáng kể.
const dummy = hero('dummy', {}, { hp: 60000, atk: 1 });
const team = (...u: Array<[string, number]>) => ({ units: u.map(([heroId, cell]) => ({ heroId, cell, level: 1 })) });
const impacts = (events: SimEvent[]) => events.filter((e): e is Impact => e.t === 'impact');
const unit = (b: Battle, uid: string) => b.units.find(u => u.uid === uid)!;
const runUntil = (b: Battle, t: number) => { while (!b.done && b.time < t - 1e-9) b.step(); };
const ids = (xs: SimUnit[]) => xs.map(x => x.uid);
const T = (b: Battle, uid: string, rule: Parameters<typeof resolveTargets>[2]) => ids(resolveTargets(b, unit(b, uid), rule, [], null, false));

describe('luật mục tiêu', () => {
  const c = make([
    hero('a'), hero('lo', {}, { atk: 300 }), hero('mid', {}, { atk: 700 }), hero('hi', {}, { atk: 900 }), dummy,
    hero('fat', {}, { hp: 9000 })
  ]);

  it('highestAtkEnemies2: đúng 2 địch Công cao nhất, không lấy địch thứ 3', () => {
    const b = new Battle({ seed: 1, left: team(['a', 4]), right: team(['lo', 0], ['hi', 1], ['a', 2], ['mid', 7]) }, c);
    expect(T(b, 'L4', 'highestAtkEnemies2')).toEqual(['R1', 'R7']);
    // Buff Công đổi thứ hạng (Công động, không phải Công gốc).
    unit(b, 'R0').buffs.push({ stat: 'atk', value: 3, until: 99 });
    expect(T(b, 'L4', 'highestAtkEnemies2')).toEqual(['R0', 'R1']);
    // Chỉ còn một địch thì một.
    for (const id of ['R0', 'R1', 'R2']) unit(b, id).alive = false;
    expect(T(b, 'L4', 'highestAtkEnemies2')).toEqual(['R7']);
  });

  it('chiêu mê hoặc 2 địch Công cao nhất: sát thương, mê hoặc, ghi tên cùng đúng 2 người đó', () => {
    const b = new Battle({ seed: 2, left: team(['a', 4]), right: team(['lo', 0], ['hi', 1], ['a', 2], ['mid', 7]) }, c);
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'L4'), [
      { kind: 'damage', target: 'highestAtkEnemies2', mult: 0.5 },
      { kind: 'charm', target: 'prev', seconds: 1.4 },
      { kind: 'markTarget', target: 'prev', pct: 0.2, seconds: 1.4 }
    ], unit(b, 'R0'), true, hits);
    const dmg = [...new Set(hits.filter(h => h.kind === 'damage').map(h => h.target))].sort();
    expect(dmg).toEqual(['R1', 'R7']);
    for (const id of ['R1', 'R7']) {
      const u = unit(b, id);
      expect(u.statuses.some(s => s.kind === 'charm')).toBe(true);
      expect(u.statuses.some(s => s.kind === 'mark')).toBe(true);
    }
    for (const id of ['R0', 'R2']) expect(unit(b, id).statuses.length).toBe(0);
  });

  it('lowestHpAllies2: 2 đồng đội thấp máu nhất theo tỷ lệ', () => {
    const b = new Battle({ seed: 3, left: team(['a', 0], ['a', 1], ['a', 3], ['a', 4], ['a', 7]), right: team(['dummy', 4]) }, c);
    unit(b, 'L0').hp *= 0.5; unit(b, 'L7').hp *= 0.2; unit(b, 'L3').hp *= 0.9;
    expect(T(b, 'L1', 'lowestHpAllies2')).toEqual(['L7', 'L0']);
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'L1'), [{ kind: 'heal', target: 'lowestHpAllies2', mult: 0, pctMaxHp: 0.05 }], null, true, hits);
    expect(hits.filter(h => h.kind === 'heal').map(h => h.target)).toEqual(['L7', 'L0']);
  });

  it('highestHpEnemy: máu hiện tại cao nhất; bị khiêu khích thì kẻ khiêu khích', () => {
    const b = new Battle({ seed: 4, left: team(['a', 4]), right: team(['a', 0], ['fat', 7], ['a', 2]) }, c);
    expect(T(b, 'L4', 'highestHpEnemy')).toEqual(['R7']);
    const fat = unit(b, 'R7');
    fat.hp = 100;
    expect(T(b, 'L4', 'highestHpEnemy')).toEqual(['R0']);
    addStatus(b, unit(b, 'L4'), 'taunt', 3, 0, unit(b, 'R2'));
    expect(T(b, 'L4', 'highestHpEnemy')).toEqual(['R2']);
  });

  it('chiêu Siêu Việt mở đầu bằng highestHpEnemy: người tung nhắm và áp sát địch máu cao nhất, attack và impact cùng mục tiêu', () => {
    const tc = { ...skill('ltn_tc', [
      { kind: 'damage', target: 'highestHpEnemy', mult: 0.4, hits: 2, knockback: 0 },
      { kind: 'damage', target: 'prev', mult: 0.45, knockback: 0 },
      { kind: 'control', target: 'prev', status: 'stun', turns: 0.6, chance: 1 }
    ]) };
    const cc = make([hero('lt', { rarity: 'SSR', transcend: tc }), hero('small', {}, { hp: 20000, atk: 1 }), dummy]);
    const left = { units: [{ heroId: 'lt', cell: 1, level: 1, transcend: 1 }] };
    const b = new Battle({ seed: 5, left, right: team(['small', 1], ['dummy', 7]) }, cc);
    b.runToEnd();
    const atk = b.events.filter((e): e is Attack => e.t === 'attack' && !!e.tc && e.actor === 'L1');
    expect(atk.length).toBeGreaterThan(0);
    expect(atk[0]!.target).toBe('R7');
    const imp = impacts(b.events).find(e => e.tc && e.actor === 'L1')!;
    const targets = new Set(imp.hits.filter(h => h.kind === 'damage' || h.kind === 'control').map(h => h.target));
    expect([...targets]).toEqual(['R7']);
    // Đòn thường trước Siêu Việt vẫn đánh địch phía trước.
    const basic = b.events.find((e): e is Attack => e.t === 'attack' && e.actor === 'L1' && !e.tc)!;
    expect(basic.target).toBe('R1');
  });
});

describe('khiên perHit, ofTarget', () => {
  const c = make([hero('a'), hero('tank', {}, { hp: 9000 }), dummy]);

  it('perHit: mỗi địch trúng đòn cộng phần máu tối đa của người tung; miễn thương và đồng đội không tính', () => {
    // Hàng trước địch đứng sát nhau để frontRow trúng cả ba.
    const b = new Battle({ seed: 6, left: team(['a', 1]), right: team(['dummy', 0], ['dummy', 1], ['dummy', 2]) }, c);
    const u = unit(b, 'L1');
    for (const id of ['R0', 'R2']) { const r = unit(b, id); r.x = unit(b, 'R1').x + (id === 'R0' ? -40 : 40); r.y = unit(b, 'R1').y; }
    const eff: Effect[] = [{ kind: 'damage', target: 'frontRow', mult: 1 }, { kind: 'shield', target: 'self', perHit: 0.06, seconds: 4 }];
    let hits: Hit[] = [];
    runEffects(b, u, eff, unit(b, 'R1'), true, hits);
    expect(new Set(hits.filter(h => h.kind === 'damage').map(h => h.target)).size).toBe(3);
    expect(statusValue(u, 'shield', b.time)).toBe(Math.round(u.maxHp * 0.18));
    // Hai địch miễn thương: chỉ một địch trúng, khiên 6% (khiên cũ cùng nguồn lớn hơn thì giữ, nên xóa trước).
    u.statuses = [];
    for (const id of ['R0', 'R2']) addStatus(b, unit(b, id), 'immune', 3, 0, unit(b, id));
    hits = [];
    runEffects(b, u, eff, unit(b, 'R1'), true, hits);
    expect(statusValue(u, 'shield', b.time)).toBe(Math.round(u.maxHp * 0.06));
    // Không trúng ai: không có khiên.
    u.statuses = [];
    addStatus(b, unit(b, 'R1'), 'immune', 3, 0, unit(b, 'R1'));
    hits = [];
    runEffects(b, u, eff, unit(b, 'R1'), true, hits);
    expect(statusValue(u, 'shield', b.time)).toBe(0);
    expect(hits.some(h => h.kind === 'shield')).toBe(false);
  });

  it('perHit chỉ đếm hit của chính lần tung (hits đã có sẵn trước đó không tính)', () => {
    const b = new Battle({ seed: 7, left: team(['a', 1]), right: team(['dummy', 1], ['dummy', 7]) }, c);
    const u = unit(b, 'L1');
    const hits: Hit[] = [{ target: 'R7', kind: 'damage', amount: 5, crit: false, counter: false, hp: 1, rage: 0, died: false, revived: false }];
    runEffects(b, u, [{ kind: 'damage', target: 'front', mult: 1 }, { kind: 'shield', target: 'self', perHit: 0.06, seconds: 4 }], unit(b, 'R1'), true, hits);
    expect(statusValue(u, 'shield', b.time)).toBe(Math.round(u.maxHp * 0.06));
  });

  it('ofTarget: khiên theo máu tối đa của từng người nhận; không ghi thì theo người tung', () => {
    const b = new Battle({ seed: 8, left: team(['a', 4], ['tank', 1]), right: team(['dummy', 4]) }, c);
    const a = unit(b, 'L4'), tk = unit(b, 'L1');
    runEffects(b, a, [{ kind: 'shield', target: 'allAllies', pctMaxHp: 0.15, ofTarget: true, seconds: 5 }], null, true, []);
    expect(statusValue(a, 'shield', b.time)).toBe(Math.round(a.maxHp * 0.15));
    expect(statusValue(tk, 'shield', b.time)).toBe(Math.round(tk.maxHp * 0.15));
    expect(tk.maxHp).toBeGreaterThan(a.maxHp * 2);
    const b2 = new Battle({ seed: 8, left: team(['a', 4], ['tank', 1]), right: team(['dummy', 4]) }, c);
    runEffects(b2, unit(b2, 'L4'), [{ kind: 'shield', target: 'allAllies', pctMaxHp: 0.15, seconds: 5 }], null, true, []);
    expect(statusValue(unit(b2, 'L1'), 'shield', b2.time)).toBe(Math.round(unit(b2, 'L4').maxHp * 0.15));
  });
});

describe('firstUltSooner ultSeconds', () => {
  const c = make([
    hero('dt', withPassive({ kind: 'firstUltSooner', seconds: 0, rage: 0, ultSeconds: 2 })),
    hero('fast', {}, { spd: 145 }),
    hero('r', { rarity: 'R', ultimate: undefined }),
    dummy
  ]);

  it('mỗi người có tuyệt kỹ được nộ bằng 2 giây đánh thường của chính mình', () => {
    const left = { units: [{ heroId: 'dt', cell: 3, level: 1 }, { heroId: 'fast', cell: 4, level: 1 }, { heroId: 'r', cell: 5, level: 1, star: 2 }] };
    const b = new Battle({ seed: 9, left, right: team(['dummy', 4]) }, c);
    b.step();
    const imp = impacts(b.events).find(e => e.skill === 'passive_dt')!;
    const got = Object.fromEntries(imp.hits.map(h => [h.target, h.kind === 'rage' ? h.value : -1]));
    // Tốc 100: nhịp 1,45 giây, 2 giây là 13,8 nộ; Tốc 145: nhịp 1 giây, 20 nộ. Tướng R không có nộ.
    expect(got).toEqual({ L3: 14, L4: 20 });
    expect(unit(b, 'L5').rage).toBe(0);
  });

  it('tuyệt kỹ đầu tới sớm hơn khoảng 2 giây so với không có nội tại', () => {
    const firstUlt = (passive: boolean) => {
      const cc = make([hero('dt', passive ? withPassive({ kind: 'firstUltSooner', seconds: 0, rage: 0, ultSeconds: 2 }) : {}), dummy]);
      const b = new Battle({ seed: 10, left: team(['dt', 1]), right: team(['dummy', 1]) }, cc);
      runUntil(b, 30);
      return b.events.find((e): e is Attack => e.t === 'attack' && e.ult && e.actor === 'L1')!.time;
    };
    const d = firstUlt(false) - firstUlt(true);
    expect(d).toBeGreaterThan(1.2);
    expect(d).toBeLessThan(3);
  });
});

describe('extraAttack every', () => {
  const c = make([
    hero('htn', withPassive({ kind: 'extraAttack', chance: 1, every: 3 }, [
      { kind: 'onHit', every: 3, effects: [{ kind: 'rage', target: 'self', value: 1 }] }
    ]), { crit: 0 }),
    dummy
  ]);

  it('đòn thường trúng thứ 3, 6... đánh thêm một đòn trọn; đòn thêm không làm lệch nhịp onHit every', () => {
    const b = new Battle({ seed: 11, left: team(['htn', 1]), right: team(['dummy', 1]) }, c);
    runUntil(b, 30);
    const imps = impacts(b.events).filter(e => e.actor === 'L1' && e.skill === 'htn_b');
    const extras = b.events.filter((e): e is Attack => e.t === 'attack' && e.actor === 'L1' && e.windup === 0);
    const main = imps.length - extras.length;
    expect(main).toBeGreaterThanOrEqual(9);
    expect(extras.length).toBe(Math.floor(main / 3));
    // Nội tại onHit every 3 kích đúng ở đòn chính thứ 3, 6...
    const procs = b.events.filter(e => e.t === 'proc' && e.unit === 'L1').length;
    expect(procs).toBe(Math.floor(main / 3));
    // Đòn thêm là đòn thường trọn: sát thương ngang đòn chính (rung 0,95 tới 1,05).
    const amt = (e: Impact) => e.hits.find(h => h.kind === 'damage')!;
    const idx = imps.findIndex((e, i) => i > 0 && e.time === imps[i - 1]!.time);
    const a = amt(imps[idx - 1]!), x = amt(imps[idx]!);
    if (a.kind === 'damage' && x.kind === 'damage') expect(x.amount / a.amount).toBeGreaterThan(0.85);
  });
});

describe('validateContent', () => {
  it('bắt tham số sai, nhận skillMod nối hiệu ứng bằng prev', () => {
    const bad = make([
      hero('a', { ultimate: skill('a_u', [{ kind: 'damage', target: 'frontRow', mult: 1 }, { kind: 'shield', target: 'self', perHit: 0.5, seconds: 4 }]) }),
      hero('b', withPassive({ kind: 'extraAttack', chance: 1, every: 1 })),
      hero('c', withPassive({ kind: 'firstUltSooner', seconds: 0, rage: 0, ultSeconds: 7 })),
      hero('d', withPassive({ kind: 'firstUltSooner', seconds: 0, rage: 0, ultSeconds: 0 }))
    ]);
    const errs = validateContent(bad);
    expect(errs.some(e => e.startsWith('a') && e.includes('perHit'))).toBe(true);
    expect(errs.some(e => e.startsWith('b') && e.includes('every'))).toBe(true);
    expect(errs.some(e => e.startsWith('c') && e.includes('ultSeconds'))).toBe(true);
    expect(errs.some(e => e.startsWith('d') && e.includes('firstUltSooner'))).toBe(true);
    const ok = make([hero('a', withPassive({ kind: 'skillMod', skill: 'basic', effects: [{ kind: 'buff', target: 'prev', stat: 'def', value: 0.1, turns: 0.75 }] }))]);
    expect(validateContent(ok)).toEqual([]);
  });
});
