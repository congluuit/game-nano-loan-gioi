// Mùa 2: móc sim bỏ kit xấp xỉ của 5 tướng Mùa 2. channel (Thỏ Ngọc 6 nhịp), heal
// pctMissingHp, healPower, duyên healTaken, onFoeCharmed, charmedKillRage qua TranscendSkillDef.passives, luật mục tiêu
// highestAtkAllies2 và lowRarityAllies, rowBonus minAllies và steady, ledger (sổ trả đòn), rampAtk perTarget.
import { describe, expect, it } from 'vitest';
import { Battle, simulateBattle, unitStats, validateContent } from '../src';
import type { BondDef, Content, Effect, HeroDef, Hit, PassiveEffect, SimEvent, SkillDef, TranscendSkillDef } from '../src';
import { runEffects } from '../src/battle/effects';
import { addStatus } from '../src/battle/status';
import { resolveTargets } from '../src/battle/targeting';
import { knock } from '../src/battle/movement';
import type { SimUnit } from '../src/battle/state';
import { HP_SCALE } from '../src/battle/constants';

type Impact = Extract<SimEvent, { t: 'impact' }>;
type Ledger = Extract<SimEvent, { t: 'ledger' }>;

const STATS = { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0, dodge: 0, rageGain: 1 };
const skill = (id: string, effects: Effect[]): SkillDef => ({ id, name: id, vfx: 'melee', color: '#ffffff', effects });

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

const make = (heroes: HeroDef[], bonds: BondDef[] = []): Content => ({
  heroes: Object.fromEntries(heroes.map(h => [h.id, h])),
  factions: { x: { id: 'x', name: 'X', color: '#ff0000', beats: 'y' }, y: { id: 'y', name: 'Y', color: '#00ff00', beats: 'z' } },
  formations: [],
  bonds,
  progression: {
    starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
    starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
    rarityMult: { R: 1, SR: 1, SSR: 1, UR: 1 },
    transcendMult: [1, 1],
    levelStatRate: 0.085,
    critPerStar: 0,
    dodgePerStar: 0,
    awakenStatRate: 0.1,
    transcendSkill: { unlock: 1, cooldown: 12, first: 6 }
  }
});

// Bao cát: không gây sát thương đáng kể.
const dummy = hero('dummy', { faction: 'y' }, { hp: 60000, atk: 1 });
const team = (...u: Array<[string, number]>) => ({ units: u.map(([heroId, cell]) => ({ heroId, cell, level: 1 })) });
const impacts = (events: SimEvent[]) => events.filter((e): e is Impact => e.t === 'impact');
const unit = (b: Battle, uid: string) => b.units.find(u => u.uid === uid)!;
const runUntil = (b: Battle, t: number) => { while (!b.done && b.time < t - 1e-9) b.step(); };
const ids = (xs: SimUnit[]) => xs.map(x => x.uid);
const healOf = (hits: Hit[], uid: string) => hits.filter(h => h.kind === 'heal' && h.target === uid).reduce((s, h) => s + (h.kind === 'heal' ? h.amount : 0), 0);
/** Lượng hồi theo Công của heal mult (chưa kẹp máu). */
const atkHeal = (atk: number, mult: number) => atk * mult * HP_SCALE * 0.5;

describe('channel: Thỏ Ngọc giã thuốc theo nhịp', () => {
  const tc: TranscendSkillDef = {
    ...skill('hn_tc', [{ kind: 'channel', every: 1, count: 6, first: 0.5, effects: [{ kind: 'heal', target: 'lowestHpAlly', mult: 0.35 }] }]),
    cooldown: 30, first: 1
  };
  const c = make([hero('hn', { rarity: 'SSR', role: 'healer', range: 'ranged', transcend: tc }), hero('mate', {}, { hp: 9000 }), dummy]);
  const left = { units: [{ heroId: 'hn', cell: 7, level: 1, transcend: 1 }, { heroId: 'mate', cell: 1, level: 1 }] };

  it('6 nhịp cách nhau 1 giây từ 0,5 giây sau lần chạm, mỗi nhịp hồi người thấp máu nhất 35% Công', () => {
    const b = new Battle({ seed: 1, left, right: team(['dummy', 1]) }, c);
    // Đồng đội mất máu để có chỗ hồi.
    const mate = unit(b, 'L1');
    mate.hp = Math.round(mate.maxHp * 0.3);
    runUntil(b, 12);
    const tcHit = impacts(b.events).find(e => e.skill === 'hn_tc')!;
    expect(tcHit).toBeDefined();
    expect(tcHit.hits).toEqual([]);
    const beats = impacts(b.events).filter(e => e.skill === 'hn_tc_beat');
    expect(beats.length).toBe(6);
    beats.forEach((e, i) => expect(e.time).toBeCloseTo(tcHit.time + 0.5 + i, 5));
    const want = Math.round(atkHeal(unit(b, 'L7').base.atk, 0.35));
    for (const e of beats) {
      expect(e.actor).toBe('L7');
      expect(e.ult).toBe(false);
      expect(healOf(e.hits, 'L1')).toBe(want);
    }
  });

  it('nhịp vẫn chạy khi người tung bị choáng và đã gục', () => {
    const b = new Battle({ seed: 2, left, right: team(['dummy', 1]) }, c);
    unit(b, 'L1').hp = 100;
    runUntil(b, 3);
    const tcHit = impacts(b.events).find(e => e.skill === 'hn_tc');
    expect(tcHit).toBeDefined();
    const hn = unit(b, 'L7');
    hn.stunUntil = 99;
    runUntil(b, tcHit!.time + 2.6);
    hn.alive = false; hn.hp = 0; hn.state = 'dead';
    runUntil(b, tcHit!.time + 6);
    expect(impacts(b.events).filter(e => e.skill === 'hn_tc_beat').length).toBe(6);
  });

  it('kiểm dữ liệu: channel cần every, count hợp lệ, không lồng nhau', () => {
    const bad = make([hero('z', { rarity: 'SSR', transcend: { ...skill('z_tc', [{ kind: 'channel', every: 0, count: 30, effects: [{ kind: 'ledger', seconds: 5, pct: 0.3 }] }]) } })]);
    const errs = validateContent(bad).join('\n');
    expect(errs).toContain('channel cần every');
    expect(errs).toContain('channel cần count');
    expect(errs).toContain('không lồng channel');
  });
});

describe('hồi máu Mùa 2: máu đã mất, healPower, duyên healTaken', () => {
  it('pctMissingHp cộng phần máu đã mất của từng người vào phần theo Công', () => {
    const c = make([hero('h'), hero('m'), dummy]);
    const b = new Battle({ seed: 3, left: team(['h', 4], ['m', 1]), right: team(['dummy', 4]) }, c);
    const m = unit(b, 'L1');
    m.hp = 1000;
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'L4'), [{ kind: 'heal', target: 'lowestHpAlly', mult: 0.2, pctMissingHp: 0.06 }], null, false, hits);
    expect(healOf(hits, 'L1')).toBe(Math.round(atkHeal(b.stat(unit(b, 'L4'), 'atk'), 0.2) + (m.maxHp - 1000) * 0.06));
  });

  it('healPower: +30% từ giây 30, +15% lên người dưới 30% máu, cộng dồn', () => {
    const c = make([hero('h', withPassive({ kind: 'healPower', value: 0.3, after: 30 }, [{ kind: 'healPower', value: 0.15, below: 0.3 }])), hero('m'), dummy]);
    const b = new Battle({ seed: 4, left: team(['h', 4], ['m', 1]), right: team(['dummy', 4]) }, c);
    const m = unit(b, 'L1');
    const heal = () => { const hits: Hit[] = []; runEffects(b, unit(b, 'L4'), [{ kind: 'heal', target: 'lowestHpAlly', mult: 0.2 }], null, false, hits); return healOf(hits, 'L1'); };
    const base = atkHeal(b.stat(unit(b, 'L4'), 'atk'), 0.2);
    m.hp = Math.round(m.maxHp * 0.5);
    expect(heal()).toBe(Math.round(base));
    m.hp = Math.round(m.maxHp * 0.2);
    expect(heal()).toBe(Math.round(base * 1.15));
    b.time = 30;
    m.hp = Math.round(m.maxHp * 0.5);
    expect(heal()).toBe(Math.round(base * 1.3));
    m.hp = Math.round(m.maxHp * 0.2);
    expect(heal()).toBe(Math.round(base * 1.45));
  });

  it('duyên healTaken: cả đội có duyên nhận thêm 10% hồi, chỉ số không đổi; đội kia không', () => {
    const bond: BondDef = { id: 'ct', name: 'Cung Trăng', sub: '', heroes: ['h', 'm'], bonus: [], healTaken: 0.1 };
    const c = make([hero('h'), hero('m'), hero('o'), dummy], [bond]);
    const b = new Battle({ seed: 5, left: team(['h', 4], ['m', 1], ['o', 2]), right: team(['h', 4], ['o', 2]) }, c);
    for (const id of ['L2', 'R2']) unit(b, id).hp = 1000;
    const heal = (caster: string, target: string) => { const hits: Hit[] = []; runEffects(b, unit(b, caster), [{ kind: 'heal', target: 'lowestHpAlly', mult: 0.2 }], null, false, hits); return healOf(hits, target); };
    const atk = b.stat(unit(b, 'L4'), 'atk');
    expect(b.stat(unit(b, 'R4'), 'atk')).toBe(atk);
    expect(heal('L4', 'L2')).toBe(Math.round(atkHeal(atk, 0.2) * 1.1));
    expect(heal('R4', 'R2')).toBe(Math.round(atkHeal(atk, 0.2)));
    expect(unitStats({ heroId: 'o', cell: 2, level: 1 }, team(['h', 4], ['m', 1], ['o', 2]).units, c)).toEqual(
      unitStats({ heroId: 'o', cell: 2, level: 1 }, team(['h', 4], ['o', 2]).units, c));
    const bad = make([hero('h'), hero('m')], [{ ...bond, healTaken: 0.9 }]);
    expect(validateContent(bad).join('\n')).toContain('healTaken');
  });
});

describe('Thân Công Báo: onFoeCharmed, charmedKillRage', () => {
  const buff: Effect = { kind: 'buff', target: 'self', stat: 'atk', value: 0.06, turns: 25 };
  const tcb = hero('tcb', withPassive({ kind: 'onFoeCharmed', max: 5, effects: [buff] }));
  const charmer = hero('ch');
  it('mỗi địch bị mê hoặc (do đồng đội) thì +6% Công, tối đa 5 lần; đồng đội bị mê hoặc thì không', () => {
    const c = make([tcb, charmer, dummy]);
    const b = new Battle({ seed: 6, left: team(['tcb', 7], ['ch', 1]), right: team(['dummy', 0], ['dummy', 1], ['dummy', 2]) }, c);
    const t = unit(b, 'L7');
    for (let i = 0; i < 4; i++) {
      const hits: Hit[] = [];
      runEffects(b, unit(b, 'L1'), [{ kind: 'charm', target: 'allEnemies', seconds: 1 }], null, true, hits);
    }
    expect(t.buffs.filter(x => x.stat === 'atk').length).toBe(5);
    expect(b.stat(t, 'atk')).toBeCloseTo(t.base.atk * 1.3, 6);
    expect(b.events.filter(e => e.t === 'proc' && e.unit === 'L7').length).toBe(5);
    // Phe địch mê hoặc đồng đội của hắn: không tính.
    const c2 = make([tcb, charmer, dummy]);
    const b2 = new Battle({ seed: 6, left: team(['tcb', 7], ['dummy', 1]), right: team(['ch', 1]) }, c2);
    runEffects(b2, unit(b2, 'R1'), [{ kind: 'charm', target: 'allEnemies', seconds: 1 }], null, true, []);
    expect(unit(b2, 'L7').buffs.length).toBe(0);
  });

  it('charmedKillRage chỉ bật khi chiêu Siêu Việt mở: người hạ địch đang bị mê hoặc được 15 nộ', () => {
    const tc: TranscendSkillDef = { ...skill('tcb_tc', [{ kind: 'charm', target: 'front', seconds: 1.5 }]), cooldown: 60, first: 60, passives: [{ kind: 'charmedKillRage', value: 15 }] };
    const c = make([hero('tcb2', { rarity: 'SSR', transcend: tc }), hero('killer'), hero('weak', { faction: 'y' }, { hp: 10 })]);
    const run = (transcend: number) => {
      const b = new Battle({ seed: 7, left: { units: [{ heroId: 'tcb2', cell: 7, level: 1, transcend }, { heroId: 'killer', cell: 1, level: 1 }] }, right: team(['weak', 1], ['weak', 4]) }, c);
      const k = unit(b, 'L1'), w = unit(b, 'R1');
      addStatus(b, w, 'charm', 5, 0, unit(b, 'L7'));
      k.rage = 0;
      const hits: Hit[] = [];
      runEffects(b, k, [{ kind: 'damage', target: 'front', mult: 5 }], w, false, hits);
      expect(w.alive).toBe(false);
      return { rage: k.rage, hits };
    };
    const on = run(1), off = run(0);
    expect(on.rage).toBe(15);
    expect(on.hits.some(h => h.kind === 'rage' && h.target === 'L1' && h.value === 15)).toBe(true);
    expect(off.rage).toBe(0);
  });
});

describe('Thái Bạch Kim Tinh: luật mục tiêu đồng minh', () => {
  it('highestAtkAllies2: 2 đồng đội khác Công cao nhất; lowRarityAllies: bậc R, SR kể cả mình', () => {
    const c = make([
      hero('tb'), hero('lo', { rarity: 'R' }, { atk: 300 }), hero('hi', { rarity: 'SSR' }, { atk: 900 }), hero('mid', { rarity: 'UR' }, { atk: 700 }),
      hero('big', {}, { atk: 5000 }), dummy
    ]);
    const b = new Battle({ seed: 8, left: team(['tb', 7], ['lo', 0], ['hi', 1], ['mid', 2]), right: team(['dummy', 4]) }, c);
    const T = (rule: Parameters<typeof resolveTargets>[2]) => ids(resolveTargets(b, unit(b, 'L7'), rule, [], null, false));
    expect(T('highestAtkAllies2')).toEqual(['L1', 'L2']);
    expect(T('lowRarityAllies').sort()).toEqual(['L0', 'L7']);
    unit(b, 'L0').buffs.push({ stat: 'atk', value: 3, until: 99 });
    expect(T('highestAtkAllies2')).toEqual(['L0', 'L1']);
  });
});

describe('Ông Táo: Kiềng Ba Chân, sổ báo cáo', () => {
  const kieng: PassiveEffect = { kind: 'rowBonus', rows: [{ row: 0, minAllies: 2, steady: true, bonus: [{ stat: 'def', value: 0.2 }] }] };
  const c = make([hero('ot', { role: 'tank', ...withPassive(kieng) }), hero('m'), hero('hitter', { faction: 'y' }, { atk: 800 }), dummy]);

  it('hàng trước cùng ít nhất 2 đồng minh: +20% Thủ và miễn hất; thiếu người thì không', () => {
    const full = team(['ot', 1], ['m', 0], ['m', 2]);
    full.units[2]!.heroId = 'hitter';
    const s3 = unitStats({ heroId: 'ot', cell: 1, level: 1 }, full.units, c);
    const s2 = unitStats({ heroId: 'ot', cell: 1, level: 1 }, team(['ot', 1], ['m', 0], ['m', 4]).units, c);
    expect(s3.def).toBe(Math.round(s2.def * 1.2));
    const b3 = new Battle({ seed: 9, left: full, right: team(['dummy', 4]) }, c);
    const b2 = new Battle({ seed: 9, left: team(['ot', 1], ['m', 0], ['m', 4]), right: team(['dummy', 4]) }, c);
    for (const [b, moved] of [[b3, false], [b2, true]] as const) {
      const o = unit(b, 'L1');
      const before = { x: o.x, y: o.y };
      knock(b, unit(b, 'R4'), o, 120);
      expect(!!o.motion, `di chuyển ${moved}`).toBe(moved);
      if (!moved) expect({ x: o.x, y: o.y }).toEqual(before);
    }
  });

  it('ledger: ghi sát thương phe mình nhận trong 5 giây, hết giờ trả 30% chia đều lên địch thật còn sống', () => {
    const b = new Battle({ seed: 10, left: team(['ot', 1], ['m', 4]), right: team(['dummy', 0], ['dummy', 2]) }, c);
    runEffects(b, unit(b, 'L1'), [{ kind: 'ledger', seconds: 5, pct: 0.3 }], null, false, []);
    const open = b.events.filter((e): e is Ledger => e.t === 'ledger');
    expect(open.map(e => e.phase)).toEqual(['open']);
    expect(open[0]!.until).toBeCloseTo(5, 6);
    const ledger = () => b.events.filter((e): e is Ledger => e.t === 'ledger');
    // Hai địch đánh hai đồng minh trong lúc sổ mở (qua takeDamage như đòn thật).
    const hitBy = (src: string, dst: string, mult: number) => runEffects(b, unit(b, src), [{ kind: 'damage', target: 'front', mult }], unit(b, dst), false, []);
    unit(b, 'R0').base.atk = 800;
    unit(b, 'R2').base.atk = 800;
    hitBy('R0', 'L1', 1);
    hitBy('R2', 'L4', 1.5);
    unit(b, 'R0').base.atk = 1;
    unit(b, 'R2').base.atk = 1;
    b.step();
    const adds = ledger().filter(e => e.phase === 'add');
    expect(adds.length).toBe(1);
    expect(adds[0]!.time).toBeCloseTo(b.time, 6);
    const add = adds[0]!.add!;
    expect(add.map(a => `${a.src}>${a.target}`).sort()).toEqual(['R0>L1', 'R2>L4']);
    const total = add.reduce((s, a) => s + a.amount, 0);
    expect(adds[0]!.total).toBe(total);
    // Mở rồi đánh đúng phần thật: số ghi bằng tổng sát thương đã trừ (không có khiên).
    expect(total).toBe(unit(b, 'L1').maxHp - unit(b, 'L1').hp + unit(b, 'L4').maxHp - unit(b, 'L4').hp);
    const hp0 = unit(b, 'R0').hp, hp2 = unit(b, 'R2').hp;
    runUntil(b, 5.2);
    const pay = ledger().find(e => e.phase === 'pay')!;
    expect(pay).toBeDefined();
    expect(pay.time).toBeCloseTo(5, 1);
    // Bao cát đánh 1 Công trong 5 giây cũng được ghi: tổng lúc trả lớn hơn tổng lần đầu chút ít.
    expect(pay.total).toBeGreaterThanOrEqual(total);
    expect(pay.total).toBeLessThan(total + 200);
    const each = Math.round(pay.total * 0.3 / 2);
    const dmg = pay.hits.filter(h => h.kind === 'damage');
    expect(dmg.map(h => h.target).sort()).toEqual(['R0', 'R2']);
    for (const h of dmg) if (h.kind === 'damage') expect(h.amount).toBe(each);
    // Bao cát đánh 1 Công nên máu gần như chỉ mất phần trả.
    expect(hp0 - unit(b, 'R0').hp).toBeGreaterThanOrEqual(each);
    expect(hp2 - unit(b, 'R2').hp).toBeGreaterThanOrEqual(each);
    // Hết giờ thì không ghi nữa.
    const n = ledger().length;
    hitBy('R0', 'L1', 1);
    b.step();
    expect(ledger().length).toBe(n);
    expect(ledger().filter(e => e.phase === 'add').every(e => e.time <= pay.time + 1e-9)).toBe(true);
  });

  it('ledger: người tung gục trước khi hết giờ thì sổ bỏ, không trả', () => {
    const b = new Battle({ seed: 11, left: team(['ot', 1], ['m', 4]), right: team(['dummy', 0]) }, c);
    runEffects(b, unit(b, 'L1'), [{ kind: 'ledger', seconds: 5, pct: 0.3 }], null, false, []);
    runEffects(b, unit(b, 'R0'), [{ kind: 'damage', target: 'front', mult: 50 }], unit(b, 'L4'), false, []);
    const o = unit(b, 'L1');
    o.alive = false; o.hp = 0; o.state = 'dead';
    runUntil(b, 6);
    const phases = b.events.filter((e): e is Ledger => e.t === 'ledger').map(e => e.phase);
    expect(phases).toContain('drop');
    expect(phases).not.toContain('pay');
  });
});

describe('Đại Hiệp Đòi Nợ: lãi theo con nợ', () => {
  const ramp = (perTarget: boolean): PassiveEffect => ({ kind: 'rampAtk', skipFirst: false, perTurn: 0.05, maxStacks: 4, perTarget });
  it('đòn liên tiếp cùng mục tiêu cộng lãi, đổi mục tiêu thì về 1; sát thương theo số lãi', () => {
    const c = make([hero('dh', withPassive(ramp(true))), dummy]);
    const b = new Battle({ seed: 12, left: team(['dh', 4]), right: team(['dummy', 0], ['dummy', 2]) }, c);
    const u = unit(b, 'L4'), a = unit(b, 'R0'), z = unit(b, 'R2');
    const seq: number[] = [];
    // Đòn thường chạm qua resolve như core.impact (đếm lãi trước khi áp hiệu ứng).
    const hit = (t: SimUnit) => (b as unknown as { impact(u: SimUnit, a: unknown): void }).impact(u, { skill: u.skills.basic, ult: false, impactAt: 0, endAt: 0, target: t });
    for (const t of [a, a, a, a, a, z, z, a]) { hit(t); seq.push(u.mem.p_rampN!); }
    expect(seq).toEqual([1, 2, 3, 4, 5, 1, 2, 1]);
    // Cùng seed, cùng trạng thái: 4 lãi (trần) so với 1 lãi đúng tỷ lệ 1,2 / 1,05.
    const dmgAt = (n: number) => {
      const bb = new Battle({ seed: 20, left: team(['dh', 4]), right: team(['dummy', 0]) }, c);
      const uu = unit(bb, 'L4'), t = unit(bb, 'R0');
      uu.mem.p_rampT = t.index; uu.mem.p_rampN = n - 1;
      const hp = t.hp;
      (bb as unknown as { impact(u: SimUnit, a: unknown): void }).impact(uu, { skill: uu.skills.basic, ult: false, impactAt: 0, endAt: 0, target: t });
      return hp - t.hp;
    };
    expect(dmgAt(9) / dmgAt(1)).toBeCloseTo(1.2 / 1.05, 2);
  });

  it('trận chỉ dùng nội tại cũ cho kết quả như nhau giữa hai lần chạy (tất định)', () => {
    const c = make([hero('old', withPassive(ramp(false))), dummy]);
    const input = { seed: 13, left: team(['old', 4]), right: team(['dummy', 4]), maxTime: 20 };
    expect(JSON.stringify(simulateBattle(input, c))).toBe(JSON.stringify(simulateBattle(input, c)));
  });
});
