// Nhóm kit: kiểu nội tại, luật mục tiêu, hiệu ứng mới (bỏ xấp xỉ),
// SpawnSpec nhận tiến trình, chỉ số tĩnh từ UnitInput.passives, sự kiện ngồi chờ, Hit.at, hăng máu. Mọi ca tất định.
import { describe, expect, it } from 'vitest';
import { Battle, simulateBattle, unitStats } from '../src';
import type { Content, Effect, HeroDef, Hit, PassiveEffect, SimEvent, SkillDef, UnitInput } from '../src';
import { runEffects } from '../src/battle/effects';
import { resolveTargets } from '../src/battle/targeting';
import { SURGE_DMG, SURGE_EVERY, SURGE_START } from '../src/battle/constants';
import { FIELD_UNIT_CAP } from '../src/battle/waves';
import type { SimUnit } from '../src/battle/state';

type Impact = Extract<SimEvent, { t: 'impact' }>;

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
const withPassive = (effect: PassiveEffect): Partial<HeroDef> => ({ passive: { name: 'p', desc: '', effect } });
const make = (heroes: HeroDef[]): Content => ({
  heroes: Object.fromEntries(heroes.map(h => [h.id, h])),
  factions: { x: { id: 'x', name: 'X', color: '#ff0000', beats: 'y' } },
  formations: [],
  bonds: [],
  progression: {
    starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
    starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
    rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1 },
    transcendMult: [1, 1.12, 1.24],
    levelStatRate: 0.085,
    critPerStar: 0,
    dodgePerStar: 0,
    awakenStatRate: 0.1,
    transcendSkill: { unlock: 1, cooldown: 12, first: 6 }
  }
});
const dummy = hero('dummy', {}, { hp: 60000, atk: 1 });
const team = (...u: Array<[string, number]>) => ({ units: u.map(([heroId, cell]) => ({ heroId, cell, level: 1 })) });
const unit = (b: Battle, uid: string) => b.units.find(u => u.uid === uid)!;
const impacts = (events: SimEvent[]) => events.filter((e): e is Impact => e.t === 'impact');
const ids = (xs: SimUnit[]) => xs.map(x => x.uid);
const runUntil = (b: Battle, t: number) => { while (!b.done && b.time < t - 1e-9) b.step(); };

describe('SpawnSpec nhận thức tỉnh, Siêu Việt, bonus', () => {
  const c = make([hero('a'), dummy]);
  it('chỉ số đơn vị sinh giữa trận tính thêm thức tỉnh, Siêu Việt, bonus rồi mới nhân statPct', () => {
    const b = new Battle({ seed: 1, left: team(['a', 4]), right: team(['dummy', 4]) }, c);
    const owner = unit(b, 'L4');
    const plain = b.spawn({ kind: 'summon', side: 0, owner, heroId: 'a', x: 300, y: 900, level: 1, star: 2 });
    const grown = b.spawn({
      kind: 'summon', side: 0, owner, heroId: 'a', x: 300, y: 900, level: 1, star: 2, awakened: true, transcend: 1,
      bonus: [{ stat: 'atk', value: 0.5 }], statPct: 0.4
    });
    // 1,1 thức tỉnh x 1,12 Siêu Việt x 1,5 bonus x 0,4.
    expect(grown.base.atk).toBe(Math.round(Math.round(plain.base.atk * 1.1 * 1.12) * 1.5 * 0.4));
    expect(grown.awakened).toBe(true);
    expect(grown.transcend).toBe(1);
    expect(grown.extraBonus).toEqual([{ stat: 'atk', value: 0.5 }]);
    expect(plain.awakened).toBe(false);
  });

  it('bản sao (summon clone) chép tiến trình người tung, có tuyệt kỹ và tự tung khi đủ nộ', () => {
    const cloner = hero('cl', {
      ultimate: skill('cl_u', [{ kind: 'summon', heroId: 'cl', seconds: 6, statPct: 0.4, clone: true, rage: 100 }])
    });
    const cc = make([cloner, dummy]);
    const b = new Battle({ seed: 3, left: { units: [{ heroId: 'cl', cell: 4, level: 10, awakened: true, transcend: 1, rage: 100, bonus: [{ stat: 'hp', value: 0.2 }] }] }, right: team(['dummy', 4]) }, cc);
    const casts: string[] = [];
    let clone: SimUnit | undefined;
    while (!b.done && b.time < 4) {
      for (const e of b.step()) {
        if (e.t === 'attack' && e.ult) casts.push(e.actor);
        if (e.t === 'spawn' && !clone) clone = unit(b, e.unit.uid);
      }
    }
    expect(clone).toBeDefined();
    expect(clone!.temp?.ult).toBe(true);
    expect(clone!.awakened).toBe(true);
    expect(clone!.transcend).toBe(1);
    // Bản sao vào sân 100 nộ thì tự tung tuyệt kỹ của chính nó.
    expect(casts).toContain(clone!.uid);
  });
});

describe('chỉ số tĩnh từ UnitInput.passives và allyStat lọc', () => {
  const c = make([hero('a'), hero('b'), hero('girl', { tags: ['nu'] }),
    hero('fan', withPassive({ kind: 'allyStat', stat: 'def', value: 0.1, sameRow: true, tag: 'nu' }))]);
  it('selfStat, allyStat trong UnitInput.passives được tính như nội tại của tướng', () => {
    const me: UnitInput = { heroId: 'a', cell: 1, level: 1, passives: [{ kind: 'selfStat', stat: 'atk', value: 0.2 }] };
    const mate: UnitInput = { heroId: 'b', cell: 4, level: 1, passives: [{ kind: 'allyStat', stat: 'hp', value: 0.1 }] };
    const base = unitStats({ heroId: 'a', cell: 1, level: 1 }, [{ heroId: 'a', cell: 1, level: 1 }], c);
    const s = unitStats(me, [me, mate], c);
    expect(s.atk).toBe(Math.round(base.atk * 1.2));
    expect(s.hp).toBe(Math.round(base.hp * 1.1));
    // Người mang allyStat không tự hưởng.
    expect(unitStats(mate, [me, mate], c).hp).toBe(base.hp);
    // Tất định: gọi lại ra đúng số.
    expect(unitStats(me, [me, mate], c)).toEqual(s);
  });

  it('allyStat sameRow, tag: chỉ đồng đội nữ cùng hàng', () => {
    const fan: UnitInput = { heroId: 'fan', cell: 1, level: 1 };
    const girlRow: UnitInput = { heroId: 'girl', cell: 0, level: 1 };
    const girlBack: UnitInput = { heroId: 'girl', cell: 7, level: 1 };
    const boyRow: UnitInput = { heroId: 'b', cell: 2, level: 1 };
    const t = [fan, girlRow, boyRow];
    const def0 = unitStats(boyRow, [boyRow], c).def;
    expect(unitStats(girlRow, t, c).def).toBe(Math.round(def0 * 1.1));
    expect(unitStats(boyRow, t, c).def).toBe(def0);
    expect(unitStats(girlBack, [fan, girlBack], c).def).toBe(def0);
  });
});

describe('nội tại mới', () => {
  it('silenceImmune: câm lặng không bám, choáng vẫn bám', () => {
    const c = make([hero('mute', withPassive({ kind: 'silenceImmune' })), hero('a')]);
    const b = new Battle({ seed: 1, left: team(['a', 4]), right: team(['mute', 4]) }, c);
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'L4'), [
      { kind: 'control', target: 'front', status: 'silence', turns: 1, chance: 1 },
      { kind: 'control', target: 'prev', status: 'stun', turns: 1, chance: 1 }
    ], unit(b, 'R4'), false, hits);
    expect(hits.map(h => h.kind)).toEqual(['immune', 'control']);
    expect(unit(b, 'R4').silenceUntil).toBe(0);
    expect(unit(b, 'R4').stunUntil).toBeGreaterThan(0);
  });

  it('onDeath: lần đầu gục cả đội nhận nộ, một lần mỗi trận; onAllyDeath: đồng đội gục thì cộng Công, tối đa max', () => {
    const c = make([
      hero('ins', withPassive({ kind: 'onDeath', effects: [{ kind: 'rage', target: 'allAllies', value: 30 }] }), { hp: 100 }),
      hero('hot', withPassive({ kind: 'onAllyDeath', effects: [{ kind: 'buff', target: 'self', stat: 'atk', value: 0.3, turns: 25 }], max: 1 })),
      hero('k', {}, { atk: 99999 }), dummy
    ]);
    const b = new Battle({ seed: 1, left: team(['ins', 1], ['hot', 4]), right: team(['k', 4]) }, c);
    const hot = unit(b, 'L4'), ins = unit(b, 'L1');
    const rage0 = hot.rage;
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'R4'), [{ kind: 'damage', target: 'lowestHpEnemy', mult: 10 }], null, false, hits);
    expect(ins.alive).toBe(false);
    expect(hot.rage).toBe(rage0 + 30 + 3 * 0);
    expect(hot.buffs.filter(x => x.stat === 'atk' && x.value === 0.3).length).toBe(1);
    // Hồi sinh rồi gục lại: không trả nộ lần hai, onAllyDeath hết lượt (max 1).
    ins.alive = true; ins.hp = 1;
    runEffects(b, unit(b, 'R4'), [{ kind: 'damage', target: 'lowestHpEnemy', mult: 10 }], null, false, hits);
    expect(ins.alive).toBe(false);
    expect(hot.rage).toBe(rage0 + 30);
    expect(hot.buffs.filter(x => x.stat === 'atk' && x.value === 0.3).length).toBe(1);
  });

  it('critTakenReduce: chí mạng nhận vào nhỏ hơn đúng phần giảm', () => {
    const c = make([hero('bell', withPassive({ kind: 'critTakenReduce', value: 0.2 }), { hp: 90000 }), hero('plain', {}, { hp: 90000 }), hero('a')]);
    const dealt = (id: string) => {
      const b = new Battle({ seed: 5, left: team(['a', 4]), right: team([id, 4]) }, c);
      const hits: Hit[] = [];
      runEffects(b, unit(b, 'L4'), [{ kind: 'damage', target: 'front', mult: 1, crit: true }], unit(b, 'R4'), false, hits);
      return (hits[0] as Extract<Hit, { kind: 'damage' }>).amount;
    };
    expect(dealt('bell') / dealt('plain')).toBeCloseTo(0.8, 2);
  });
});

describe('luật mục tiêu mới', () => {
  const c = make([hero('a'), hero('b'), dummy]);
  it('allyFrontRow: đồng đội ở hàng trước nhất còn sống', () => {
    const b = new Battle({ seed: 1, left: team(['a', 1], ['b', 2], ['dummy', 7]), right: team(['dummy', 4]) }, c);
    expect(ids(resolveTargets(b, unit(b, 'L7'), 'allyFrontRow', [], null, false))).toEqual(['L1', 'L2']);
    unit(b, 'L1').alive = false; unit(b, 'L2').alive = false;
    expect(ids(resolveTargets(b, unit(b, 'L7'), 'allyFrontRow', [], null, false))).toEqual(['L7']);
  });

  it('enemyAttackingLowestAlly: địch đang nhắm đồng đội thấp máu nhất', () => {
    const b = new Battle({ seed: 1, left: team(['a', 1], ['b', 7]), right: team(['a', 0], ['b', 2]) }, c);
    const low = unit(b, 'L7');
    low.hp = 10;
    unit(b, 'R2').target = low;
    unit(b, 'R0').target = unit(b, 'L1');
    expect(ids(resolveTargets(b, unit(b, 'L1'), 'enemyAttackingLowestAlly', [], null, true))).toEqual(['R2']);
    // Không ai nhắm người đó thì địch gần người đó nhất.
    unit(b, 'R2').target = null;
    expect(resolveTargets(b, unit(b, 'L1'), 'enemyAttackingLowestAlly', [], null, true).length).toBe(1);
  });
});

describe('dashThrough (Trương Liêu)', () => {
  it('lướt xuyên hàng địch tới sau địch xa nhất, trúng địch trên đường, phát dash through', () => {
    const c = make([hero('a'), dummy]);
    const b = new Battle({ seed: 1, left: team(['a', 1]), right: team(['dummy', 1], ['dummy', 7]) }, c);
    const me = unit(b, 'L1');
    const y0 = me.y;
    const hits: Hit[] = [];
    const n = b.events.length;
    runEffects(b, me, [{ kind: 'dashThrough', target: 'front' }, { kind: 'damage', target: 'prev', mult: 1, knockback: 0 }], unit(b, 'R1'), true, hits);
    const dash = b.events.slice(n).find(e => e.t === 'dash');
    expect(dash && dash.t === 'dash' && dash.reason).toBe('through');
    expect(new Set(hits.filter(h => h.kind === 'damage').map(h => h.target))).toEqual(new Set(['R1', 'R7']));
    runUntil(b, 1);
    // Phe trái đi lên (y nhỏ dần): đứng lại sau địch hàng sau.
    expect(me.y).toBeLessThan(unit(b, 'R7').y);
    expect(me.y).toBeLessThan(y0);
  });
});

describe('sự kiện cho client', () => {
  it('delayedStart phát passive_<id> lúc ngồi và passive_<id>_done (buff) lúc uống xong', () => {
    const c = make([hero('tea', withPassive({ kind: 'delayedStart', seconds: 2, reduce: 0.5, bonus: [{ stat: 'atk', value: 0.4 }] })), dummy]);
    const log = simulateBattle({ seed: 1, left: team(['tea', 4]), right: team(['dummy', 4]), maxTime: 5 }, c);
    const ps = impacts(log.events).filter(e => e.skill.startsWith('passive_tea'));
    expect(ps.map(e => [e.skill, e.time])).toEqual([['passive_tea', 0.05], ['passive_tea_done', 2]]);
    expect(ps[1]!.hits).toEqual([{ target: 'L4', kind: 'buff', stat: 'atk', value: 0.4, turns: 0 }]);
  });

  it('chainDamage, damage beat ghi Hit.at chia nhịp số bay', () => {
    const c = make([hero('a'), dummy]);
    const b = new Battle({ seed: 1, left: team(['a', 4]), right: team(['dummy', 0], ['dummy', 1], ['dummy', 2]) }, c);
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'L4'), [{ kind: 'chainDamage', target: 'front', mult: 1, jumps: 2 }], unit(b, 'R0'), true, hits);
    expect(hits.filter(h => h.kind === 'damage').map(h => (h as { at?: number }).at)).toEqual([undefined, 0.12, 0.24]);
    const h2: Hit[] = [];
    runEffects(b, unit(b, 'L4'), [{ kind: 'damage', target: 'front', mult: 0.1, hits: 3, beat: 0.2 }], unit(b, 'R1'), false, h2);
    expect(h2.map(h => (h as { at?: number }).at)).toEqual([undefined, 0.2, 0.4]);
  });
});

describe('hăng máu', () => {
  const c = make([hero('a', {}, { hp: 40000, atk: 100 }), hero('b', {}, { hp: 40000, atk: 100 })]);
  const fight = (level: number, mode?: 'boss') => simulateBattle({
    seed: 7, left: { units: [{ heroId: 'a', cell: 4, level }] }, right: { units: [{ heroId: 'b', cell: 4, level }] }, ...(mode ? { mode } : {})
  }, c);

  it('chỉ bật khi có tướng trên cấp 140, nấc theo SURGE_START và SURGE_EVERY, tất định', () => {
    const lo = fight(140), hi = fight(141);
    expect(lo.events.some(e => e.t === 'surge')).toBe(false);
    const s = hi.events.filter((e): e is Extract<SimEvent, { t: 'surge' }> => e.t === 'surge');
    expect(s.length).toBeGreaterThan(1);
    expect(s[0]!.time).toBeCloseTo(SURGE_START, 6);
    expect(s[1]!.time).toBeCloseTo(SURGE_START + SURGE_EVERY, 6);
    expect(s[0]!.dmg).toBeCloseTo(1 + SURGE_DMG, 6);
    expect(s[0]!.level).toBe(1);
    expect(JSON.stringify(fight(141))).toBe(JSON.stringify(hi));
    // Chế độ boss không hăng máu.
    expect(fight(141, 'boss').events.some(e => e.t === 'surge')).toBe(false);
  });

  it('trước SURGE_START hai trận cấp 140 và 141 cùng nhịp (chỉ khác số do cấp)', () => {
    const hi = fight(141);
    const before = hi.events.filter(e => e.time < SURGE_START);
    expect(before.some(e => e.t === 'surge')).toBe(false);
    const dmgAfter = impacts(hi.events).filter(e => e.time > SURGE_START + SURGE_EVERY * 2).flatMap(e => e.hits)
      .filter((h): h is Extract<Hit, { kind: 'damage' }> => h.kind === 'damage' && !h.dot);
    const dmgBefore = impacts(before).flatMap(e => e.hits).filter((h): h is Extract<Hit, { kind: 'damage' }> => h.kind === 'damage' && !h.dot);
    const avg = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0) / Math.max(1, xs.length);
    expect(avg(dmgAfter)).toBeGreaterThan(avg(dmgBefore) * 1.5);
  });
});

describe('Giữ Cổng: quái gọi thêm quái tôn trọng FIELD_UNIT_CAP', () => {
  it('quái gọi Bot liên tục mà sân không vượt trần, tất định', () => {
    const c = make([
      hero('caller', { role: 'support', ...withPassive({ kind: 'everyNSeconds', seconds: 1, effects: [{ kind: 'summon', heroId: 'bot', seconds: 30, count: 3, statPct: 0.5 }] }) }, { hp: 9000, atk: 1 }),
      hero('bot', {}, { hp: 9000, atk: 1 }),
      hero('wall', { role: 'tank' }, { hp: 900000, atk: 1 })
    ]);
    // Tướng R dưới 2 sao khóa nội tại, quái SR 2 sao nên nội tại gọi chạy.
    const waves = Array.from({ length: 4 }, (_, i) => ({ at: i * 2, units: [0, 1, 2].map(cell => ({ heroId: 'caller', level: 1, cell })) }));
    const input = { seed: 3, mode: 'defense' as const, maxTime: 30, gate: { hp: 1e9 }, waves, left: { units: [{ heroId: 'wall', level: 1, cell: 1 }] }, right: { units: [] } };
    const b = new Battle(input, c);
    let peak = 0, summons = 0;
    while (!b.done) {
      for (const e of b.step()) if (e.t === 'spawn' && e.unit.spawn === 'summon') summons++;
      peak = Math.max(peak, b.units.filter(u => u.alive && !u.gate).length);
    }
    expect(summons).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(FIELD_UNIT_CAP);
    expect(JSON.stringify(simulateBattle(input, c))).toBe(JSON.stringify(b.result()));
  });
});
