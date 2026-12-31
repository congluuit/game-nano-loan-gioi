// Hiệu ứng cho 21 tướng mới: mỗi Effect và PassiveEffect mới có ca đúng, validateContent bắt tham số sai.
import { describe, expect, it } from 'vitest';
import { Battle, simulateBattle, unitStats, validateContent } from '../src';
import type { Content, Effect, HeroDef, Hit, PassiveEffect, SimEvent, SkillDef } from '../src';
import { dealDamage, resolve, runEffects } from '../src/battle/effects';
import { passiveDamageMult, passiveStat, passiveTakenMult } from '../src/battle/passives';
import { addStatus, hasStatus } from '../src/battle/status';
import { pickTarget } from '../src/battle/targeting';
import { brandedBy } from '../src/battle/kit';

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
const withPassive = (effect: PassiveEffect, extra?: PassiveEffect[]): Partial<HeroDef> =>
  ({ passive: { name: 'p', desc: '', effect, ...(extra ? { extra } : {}) } });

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
    awakenStatRate: 0.1,
    transcendSkill: { unlock: 1, cooldown: 12, first: 6 }
  }
});

const dummy = hero('dummy', {}, { hp: 60000, atk: 1 });
const team = (...u: Array<[string, number]>) => ({ units: u.map(([heroId, cell]) => ({ heroId, cell, level: 1 })) });
const impacts = (events: SimEvent[]) => events.filter((e): e is Impact => e.t === 'impact');
const unit = (b: Battle, uid: string) => b.units.find(u => u.uid === uid)!;
const runUntil = (b: Battle, t: number) => { while (!b.done && b.time < t - 1e-9) b.step(); };
const dmgHits = (hits: Hit[]) => hits.filter((h): h is Extract<Hit, { kind: 'damage' }> => h.kind === 'damage');
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);

describe('chainDamage', () => {
  const c = make([hero('a'), dummy]);
  // Hàng trước địch (ô 0, 1, 2) cách nhau 170 px; ô 8 cách ô 2 tới 260 px.
  const right = team(['dummy', 0], ['dummy', 1], ['dummy', 2], ['dummy', 8]);

  it('lan sang địch gần chưa trúng, dừng khi ngoài bán kính, prev là mọi địch đã trúng', () => {
    const b = new Battle({ seed: 1, left: team(['a', 4]), right }, c);
    const u = unit(b, 'L4');
    const hits: Hit[] = [];
    runEffects(b, u, [
      { kind: 'chainDamage', target: 'front', mult: 1, jumps: 5 },
      { kind: 'dot', target: 'prev', dot: 'burn', pct: 0.1, seconds: 3 }
    ], unit(b, 'R0'), false, hits);
    expect(dmgHits(hits).map(h => h.target)).toEqual(['R0', 'R1', 'R2']);
    for (const id of ['R0', 'R1', 'R2']) expect(hasStatus(unit(b, id), 'burn', b.time)).toBe(true);
    expect(hasStatus(unit(b, 'R8'), 'burn', b.time)).toBe(false);
  });

  it('radius rộng hơn thì lan tới ô 8, jumps giới hạn số bước, growth tăng sát thương mỗi bước', () => {
    const b = new Battle({ seed: 2, left: team(['a', 4]), right }, c);
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'L4'), [{ kind: 'chainDamage', target: 'front', mult: 1, jumps: 3, radius: 300, growth: 1 }], unit(b, 'R0'), false, hits);
    const d = dmgHits(hits);
    expect(d.map(h => h.target)).toEqual(['R0', 'R1', 'R2', 'R8']);
    expect(d[3]!.amount / d[0]!.amount).toBeGreaterThan(3.5);
    const b2 = new Battle({ seed: 2, left: team(['a', 4]), right }, c);
    const h2: Hit[] = [];
    runEffects(b2, unit(b2, 'L4'), [{ kind: 'chainDamage', target: 'front', mult: 1, jumps: 1, radius: 300 }], unit(b2, 'R0'), false, h2);
    expect(dmgHits(h2)).toHaveLength(2);
  });
});

describe('copyLastUlt', () => {
  const c = make([
    hero('ape', { ultimate: skill('ape_u', [{ kind: 'copyLastUlt', mult: 1.5, fallback: 'monk' }]) }),
    hero('monk', { ultimate: skill('monk_u', [{ kind: 'rage', target: 'self', value: 7 }]) }),
    hero('foe', { ultimate: skill('foe_u', [{ kind: 'rage', target: 'allAllies', value: 33 }, { kind: 'damage', target: 'front', mult: 2 }]) }),
    dummy
  ]);

  it('phe địch chưa tung thì dùng tuyệt kỹ của fallback', () => {
    const b = new Battle({ seed: 3, left: team(['ape', 4], ['dummy', 3]), right: team(['foe', 4]) }, c);
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'L4'), c.heroes.ape!.ultimate!.effects, unit(b, 'R4'), true, hits);
    expect(hits).toEqual([expect.objectContaining({ kind: 'rage', target: 'L4', value: 7 })]);
  });

  it('chép tuyệt kỹ địch vừa tung: hiệu ứng tính từ người chép, sát thương nhân mult', () => {
    const b = new Battle({ seed: 4, left: team(['ape', 4], ['dummy', 3]), right: team(['foe', 4], ['dummy', 3]) }, c);
    const foe = unit(b, 'R4');
    resolve(b, foe, foe.skills.ultimate!, true, unit(b, 'L4'));
    const hits: Hit[] = [];
    runEffects(b, unit(b, 'L4'), c.heroes.ape!.ultimate!.effects, foe, true, hits);
    const rage = hits.filter(h => h.kind === 'rage').map(h => h.target).sort();
    expect(rage).toEqual(['L3', 'L4']);
    const own = dmgHits(hits).find(h => h.target === 'R4')!;
    // So với cùng tuyệt kỹ do chính địch tung lên L4 (cùng chỉ số): khoảng 1,5 lần.
    const b2 = new Battle({ seed: 4, left: team(['ape', 4], ['dummy', 3]), right: team(['foe', 4], ['dummy', 3]) }, c);
    const h2: Hit[] = [];
    runEffects(b2, unit(b2, 'R4'), [{ kind: 'damage', target: 'front', mult: 2 }], unit(b2, 'L4'), true, h2);
    const ratio = own.amount / dmgHits(h2)[0]!.amount;
    expect(ratio).toBeGreaterThan(1.3);
    expect(ratio).toBeLessThan(1.7);
  });

  it('ape đấu ape không chép lồng nhau, trận chạy tới cuối', () => {
    const log = simulateBattle({ seed: 5, left: team(['ape', 3], ['ape', 4]), right: team(['ape', 4], ['foe', 3]) }, c);
    expect(log.events.at(-1)!.t).toBe('end');
  });
});

describe('brand và detonateBrands', () => {
  const c = make([hero('gc'), dummy]);

  it('gắn dấu lên toàn địch, nổ gây sát thương mỗi địch mang dấu rồi mất dấu', () => {
    const b = new Battle({ seed: 6, left: team(['gc', 4]), right: team(['dummy', 0], ['dummy', 1], ['dummy', 2]) }, c);
    const u = unit(b, 'L4');
    const none: Hit[] = [];
    runEffects(b, u, [{ kind: 'detonateBrands', mult: 1 }], null, false, none);
    expect(none).toEqual([]);
    runEffects(b, u, [{ kind: 'brand', target: 'allEnemies', seconds: 5 }], null, false, []);
    expect(b.events.filter(e => e.t === 'status' && e.status === 'mark' && e.src === 'L4')).toHaveLength(3);
    for (const id of ['R0', 'R1', 'R2']) expect(brandedBy(b, unit(b, id), u)).toBe(true);
    const hits: Hit[] = [];
    runEffects(b, u, [{ kind: 'detonateBrands', mult: 1.2 }, { kind: 'slow', target: 'prev', pct: 0.2, seconds: 2 }], null, false, hits);
    expect(dmgHits(hits).map(h => h.target).sort()).toEqual(['R0', 'R1', 'R2']);
    for (const id of ['R0', 'R1', 'R2']) {
      expect(brandedBy(b, unit(b, id), u)).toBe(false);
      expect(hasStatus(unit(b, id), 'slow', b.time)).toBe(true);
    }
  });

  it('dấu hết hạn thì không nổ', () => {
    const b = new Battle({ seed: 7, left: team(['gc', 4]), right: team(['dummy', 1]) }, c);
    const u = unit(b, 'L4');
    runEffects(b, u, [{ kind: 'brand', target: 'allEnemies', seconds: 1 }], null, false, []);
    runUntil(b, 1.5);
    const hits: Hit[] = [];
    runEffects(b, u, [{ kind: 'detonateBrands', mult: 1 }], null, false, hits);
    expect(dmgHits(hits).filter(h => h.target === 'R1')).toHaveLength(0);
  });
});

describe('stealBuff', () => {
  const c = make([hero('bom'), dummy]);

  it('lấy trạng thái tốt trước, rồi buff chỉ số dương, giữ hạn còn lại', () => {
    const b = new Battle({ seed: 8, left: team(['bom', 4]), right: team(['dummy', 4]) }, c);
    const u = unit(b, 'L4'), t = unit(b, 'R4');
    addStatus(b, t, 'reduce', 5, 0.3, t);
    t.buffs.push({ stat: 'atk', value: 0.2, until: b.time + 6 });
    t.buffs.push({ stat: 'def', value: -0.1, until: b.time + 6 });
    const h1: Hit[] = [];
    runEffects(b, u, [{ kind: 'stealBuff', target: 'front' }], t, false, h1);
    expect(hasStatus(t, 'reduce', b.time)).toBe(false);
    expect(hasStatus(u, 'reduce', b.time)).toBe(true);
    expect(t.buffs).toHaveLength(2);
    runEffects(b, u, [{ kind: 'stealBuff', target: 'front' }], t, false, []);
    expect(t.buffs).toEqual([expect.objectContaining({ stat: 'def', value: -0.1 })]);
    expect(u.buffs).toEqual([expect.objectContaining({ stat: 'atk', value: 0.2 })]);
    // Hết thứ để lấy thì không làm gì.
    const h3: Hit[] = [];
    runEffects(b, u, [{ kind: 'stealBuff', target: 'front', count: 3 }], t, false, h3);
    expect(h3).toEqual([]);
  });

  it('lấy khiên: chuyển phần còn lại', () => {
    const b = new Battle({ seed: 9, left: team(['bom', 4]), right: team(['dummy', 4]) }, c);
    const u = unit(b, 'L4'), t = unit(b, 'R4');
    addStatus(b, t, 'shield', 5, 800, t);
    const hits: Hit[] = [];
    runEffects(b, u, [{ kind: 'stealBuff', target: 'front' }], t, false, hits);
    expect(hits).toContainEqual(expect.objectContaining({ target: 'L4', kind: 'shield', amount: 800, shield: 800 }));
    expect(hasStatus(t, 'shield', b.time)).toBe(false);
  });
});

describe('pull', () => {
  const c = make([hero('h3n', { role: 'control' }), dummy]);

  it('kéo địch hàng sau lên trước hàng trước của phe nó, phát knockback', () => {
    const b = new Battle({ seed: 10, left: team(['h3n', 7]), right: team(['dummy', 7], ['dummy', 1]) }, c);
    const t = unit(b, 'R7');
    const y0 = t.y;
    runEffects(b, unit(b, 'L7'), [{ kind: 'pull', target: 'back' }], null, false, []);
    expect(b.events.some(e => e.t === 'knockback' && e.unit === 'R7' && e.actor === 'L7')).toBe(true);
    expect(t.motion!.to.y).toBeCloseTo(610);
    expect(t.motion!.to.x).toBeCloseTo(t.x);
    expect(y0).toBe(300);
    // Đã đứng vượt lên trước rồi thì không kéo.
    unit(b, 'R1').y = 650;
    runEffects(b, unit(b, 'L7'), [{ kind: 'pull', target: 'front' }], unit(b, 'R1'), false, []);
    expect(unit(b, 'R1').motion).toBeNull();
  });

  it('distance giới hạn quãng, boss chỉ một nửa', () => {
    const b = new Battle({ seed: 11, left: team(['h3n', 7]), right: { units: [{ heroId: 'dummy', cell: 7, level: 1, boss: true }] } }, c);
    runEffects(b, unit(b, 'L7'), [{ kind: 'pull', target: 'back', distance: 200 }], null, false, []);
    expect(unit(b, 'R7').motion!.to.y).toBeCloseTo(400);
  });
});

describe('damage perFoe, sure', () => {
  const c = make([hero('a'), hero('slick', {}, { dodge: 0.6, hp: 60000 }), dummy]);

  it('perFoe nhân theo số địch còn sống', () => {
    const b = new Battle({ seed: 12, left: team(['a', 4]), right: team(['dummy', 0], ['dummy', 1], ['dummy', 2]) }, c);
    const u = unit(b, 'L4'), t = unit(b, 'R1');
    const base: Hit[] = [], more: Hit[] = [];
    for (let i = 0; i < 20; i++) dealDamage(b, u, t, { kind: 'damage', target: 'front', mult: 1 }, base);
    for (let i = 0; i < 20; i++) dealDamage(b, u, t, { kind: 'damage', target: 'front', mult: 1, perFoe: 0.1 }, more);
    const r = sum(dmgHits(more).map(h => h.amount)) / sum(dmgHits(base).map(h => h.amount));
    expect(r).toBeCloseTo(1.3, 1);
  });

  it('sure không bị né', () => {
    const b = new Battle({ seed: 13, left: team(['a', 4]), right: team(['slick', 4]) }, c);
    const u = unit(b, 'L4'), t = unit(b, 'R4');
    const plain: Hit[] = [], sure: Hit[] = [];
    for (let i = 0; i < 40; i++) dealDamage(b, u, t, { kind: 'damage', target: 'front', mult: 0.1 }, plain);
    for (let i = 0; i < 40; i++) dealDamage(b, u, t, { kind: 'damage', target: 'front', mult: 0.1, sure: true }, sure);
    expect(plain.some(h => h.kind === 'dodge')).toBe(true);
    expect(sure.every(h => h.kind === 'damage')).toBe(true);
  });
});

describe('delayedStart', () => {
  const c = make([
    hero('tea', withPassive({ kind: 'delayedStart', seconds: 8, reduce: 0.5, bonus: [{ stat: 'atk', value: 0.4 }] })),
    dummy
  ]);

  it('ngồi chờ không ra đòn, giảm sát thương nhận; hết giờ thì đánh và cộng chỉ số', () => {
    const b = new Battle({ seed: 14, left: team(['tea', 1]), right: team(['dummy', 1]) }, c);
    const u = unit(b, 'L1');
    runUntil(b, 7.9);
    expect(b.events.some(e => e.t === 'attack' && e.actor === 'L1')).toBe(false);
    expect(passiveTakenMult(b, u)).toBe(0.5);
    expect(passiveStat(b, u, 'atk')).toBe(0);
    runUntil(b, 12);
    expect(b.events.some(e => e.t === 'attack' && e.actor === 'L1')).toBe(true);
    expect(passiveTakenMult(b, u)).toBe(1);
    expect(passiveStat(b, u, 'atk')).toBeCloseTo(0.4);
  });
});

describe('chỉ số tĩnh: factionAllyStat, withAlly, rowBonus', () => {
  const c = make([
    hero('boss_ls', withPassive({ kind: 'factionAllyStat', bonus: [{ stat: 'atk', value: 0.1 }, { stat: 'def', value: 0.1 }] })),
    hero('mate'),
    hero('stranger', { faction: 'y' }),
    hero('wife', withPassive({ kind: 'withAlly', heroId: 'mate', bonus: [{ stat: 'atk', value: 0.15 }] })),
    hero('dragon', withPassive({ kind: 'withAlly', heroId: 'wife', team: true, bonus: [{ stat: 'hp', value: 0.1 }] })),
    hero('scholar', withPassive({ kind: 'rowBonus', rows: [{ row: 2, bonus: [{ stat: 'atk', value: 0.15 }] }, { row: 0, bonus: [{ stat: 'def', value: -0.1 }] }] }))
  ]);
  const st = (units: Array<[string, number]>, id: string) => {
    const t = team(...units).units;
    return unitStats(t.find(u => u.heroId === id)!, t, c);
  };
  const plain = (id: string) => st([[id, 4]], id);

  it('factionAllyStat cho đồng đội cùng phe, không cho phe khác và không cho chính mình', () => {
    const u = [['boss_ls', 0], ['mate', 1], ['stranger', 2]] as Array<[string, number]>;
    expect(st(u, 'mate').atk).toBe(Math.round(plain('mate').atk * 1.1));
    expect(st(u, 'stranger').atk).toBe(plain('stranger').atk);
    expect(st(u, 'boss_ls').atk).toBe(plain('boss_ls').atk);
  });

  it('withAlly: có tướng đó mới cộng; team thì cả đội', () => {
    expect(st([['wife', 0], ['mate', 1]], 'wife').atk).toBe(Math.round(plain('wife').atk * 1.15));
    expect(st([['wife', 0], ['stranger', 1]], 'wife').atk).toBe(plain('wife').atk);
    const u = [['dragon', 0], ['wife', 1], ['stranger', 2]] as Array<[string, number]>;
    expect(st(u, 'stranger').hp).toBe(Math.round(plain('stranger').hp * 1.1));
    expect(st(u, 'dragon').hp).toBe(Math.round(plain('dragon').hp * 1.1));
    expect(st([['dragon', 0], ['stranger', 2]], 'stranger').hp).toBe(plain('stranger').hp);
  });

  it('rowBonus theo hàng xuất phát', () => {
    expect(st([['scholar', 7]], 'scholar').atk).toBe(Math.round(plain('scholar').atk * 1.15));
    expect(st([['scholar', 1]], 'scholar').def).toBe(Math.round(plain('scholar').def * 0.9));
    expect(st([['scholar', 4]], 'scholar').atk).toBe(plain('scholar').atk);
  });
});

describe('allyKillStack', () => {
  const c = make([
    hero('killer', {}, { atk: 20000 }),
    hero('lt', withPassive({ kind: 'allyKillStack', max: 2, effects: [{ kind: 'buff', target: 'self', stat: 'atk', value: 0.05, turns: 99 }] }), { atk: 1 }),
    hero('weak', {}, { hp: 50, atk: 1 })
  ]);

  it('đồng đội hạ địch thì cộng, có trần max', () => {
    const b = new Battle({ seed: 15, left: team(['killer', 1], ['lt', 7]), right: team(['weak', 0], ['weak', 1], ['weak', 2]) }, c);
    b.runToEnd();
    const kills = impacts(b.events).flatMap(e => e.hits).filter(h => h.kind === 'damage' && h.died).length;
    expect(kills).toBe(3);
    expect(unit(b, 'L7').buffs.filter(x => x.stat === 'atk' && x.value === 0.05)).toHaveLength(2);
    expect(unit(b, 'L1').buffs).toHaveLength(0);
  });
});

describe('evadeFirstUlt', () => {
  const c = make([hero('ape', withPassive({ kind: 'evadeFirstUlt' })), hero('caster')]);

  it('né chắc mọi đòn của tuyệt kỹ đầu tiên, tuyệt kỹ sau trúng như thường; đòn thường không tính', () => {
    const b = new Battle({ seed: 16, left: team(['ape', 4]), right: team(['caster', 4]) }, c);
    const ape = unit(b, 'L4'), cs = unit(b, 'R4');
    const eff: Effect = { kind: 'damage', target: 'front', mult: 1 };
    const basic: Hit[] = [];
    dealDamage(b, cs, ape, eff as Extract<Effect, { kind: 'damage' }>, basic);
    expect(basic[0]!.kind).toBe('damage');
    cs.ults = 1;
    cs.action = { skill: cs.skills.ultimate!, ult: true, impactAt: b.time, endAt: b.time + 1, target: ape };
    const first: Hit[] = [];
    for (let i = 0; i < 3; i++) dealDamage(b, cs, ape, eff as Extract<Effect, { kind: 'damage' }>, first);
    expect(first.map(h => h.kind)).toEqual(['dodge', 'dodge', 'dodge']);
    cs.ults = 2;
    const second: Hit[] = [];
    dealDamage(b, cs, ape, eff as Extract<Effect, { kind: 'damage' }>, second);
    expect(second[0]!.kind).toBe('damage');
  });
});

describe('lowRageBonus, focusFireBonus', () => {
  const c = make([
    hero('tl', withPassive({ kind: 'lowRageBonus', below: 50, value: 0.15 })),
    hero('stone', withPassive({ kind: 'focusFireBonus', value: 0.1 })),
    hero('mate'),
    dummy
  ]);

  it('lowRageBonus theo nộ mục tiêu', () => {
    const b = new Battle({ seed: 17, left: team(['tl', 4]), right: team(['dummy', 4]) }, c);
    const u = unit(b, 'L4'), t = unit(b, 'R4');
    t.rage = 30;
    expect(passiveDamageMult(b, u, t)).toBeCloseTo(1.15);
    t.rage = 60;
    expect(passiveDamageMult(b, u, t)).toBe(1);
  });

  it('focusFireBonus: đồng đội khác cũng nhắm mục tiêu thì cả đội được cộng', () => {
    const b = new Battle({ seed: 18, left: team(['stone', 7], ['mate', 1]), right: team(['dummy', 0], ['dummy', 1]) }, c);
    b.step();
    const stone = unit(b, 'L7'), mate = unit(b, 'L1'), t0 = unit(b, 'R0'), t1 = unit(b, 'R1');
    stone.target = t1;
    mate.target = t1;
    expect(passiveDamageMult(b, mate, t1)).toBeCloseTo(1.1);
    expect(passiveDamageMult(b, stone, t1)).toBeCloseTo(1.1);
    expect(passiveDamageMult(b, mate, t0)).toBe(1);
    stone.target = t0;
    expect(passiveDamageMult(b, mate, t1)).toBe(1);
  });
});

describe('targetedLast', () => {
  const c = make([hero('mage', { role: 'mage' }), hero('shy', withPassive({ kind: 'targetedLast', seconds: 8 }), { hp: 60000 }), dummy]);

  it('trong thời gian nội tại địch nhắm người khác trước, hết giờ thì như thường', () => {
    const b = new Battle({ seed: 19, left: team(['mage', 4]), right: team(['shy', 1], ['dummy', 0]) }, c);
    b.step();
    const m = unit(b, 'L4');
    expect(pickTarget(b, m)!.uid).toBe('R0');
    const lone = new Battle({ seed: 19, left: team(['mage', 4]), right: team(['shy', 1]) }, c);
    lone.step();
    expect(pickTarget(lone, unit(lone, 'L4'))!.uid).toBe('R1');
    runUntil(b, 8.2);
    const m2 = unit(b, 'L4');
    const near = [unit(b, 'R0'), unit(b, 'R1')].sort((a, z) => Math.hypot(a.x - m2.x, a.y - m2.y) - Math.hypot(z.x - m2.x, z.y - m2.y))[0]!;
    expect(pickTarget(b, m2)!.uid).toBe(near.uid);
  });
});

describe('firstUltSooner', () => {
  const c = make([
    hero('dt', withPassive({ kind: 'firstUltSooner', seconds: 2, rage: 20 })),
    hero('ur', { rarity: 'SSR', transcend: { ...skill('ur_tc', [{ kind: 'damage', target: 'front', mult: 1 }]) } }),
    hero('r', { rarity: 'R', ultimate: undefined }),
    dummy
  ]);

  it('đầu trận cả đội được nộ (trừ tướng không có tuyệt kỹ), Siêu Việt lần đầu sớm hơn', () => {
    const left = { units: [{ heroId: 'dt', cell: 3, level: 1 }, { heroId: 'ur', cell: 4, level: 1, transcend: 1 }, { heroId: 'r', cell: 5, level: 1, star: 2 }] };
    const b = new Battle({ seed: 20, left, right: team(['dummy', 4]) }, c);
    const ur = unit(b, 'L4');
    const before = ur.tcReadyAt;
    b.step();
    expect(ur.tcReadyAt).toBeCloseTo(before - 2);
    const imp = impacts(b.events).find(e => e.skill === 'passive_dt')!;
    expect(imp.hits.map(h => h.target).sort()).toEqual(['L3', 'L4']);
    expect(unit(b, 'L5').rage).toBe(0);
  });
});

describe('onHit every, everyNSeconds chance', () => {
  const c = make([
    hero('ak', withPassive({ kind: 'onHit', every: 3, effects: [{ kind: 'rage', target: 'self', value: 1 }] })),
    hero('lb', withPassive({ kind: 'everyNSeconds', seconds: 1, chance: 0.5, effects: [{ kind: 'heal', target: 'self', mult: 0, pctMaxHp: 0.01 }] })),
    dummy
  ]);

  it('onHit every: chỉ đòn trúng thứ 3, 6...', () => {
    const b = new Battle({ seed: 21, left: team(['ak', 1]), right: team(['dummy', 1]) }, c);
    runUntil(b, 20);
    const hitsOn = impacts(b.events).filter(e => e.actor === 'L1' && e.skill === 'ak_b' && e.hits.some(h => h.kind === 'damage' && h.target === 'R1')).length;
    const procs = b.events.filter(e => e.t === 'proc' && e.unit === 'L1').length;
    expect(hitsOn).toBeGreaterThan(6);
    expect(procs).toBe(Math.floor(hitsOn / 3));
  });

  it('everyNSeconds chance: chỉ một phần số nhịp', () => {
    const b = new Battle({ seed: 22, left: team(['lb', 1]), right: team(['dummy', 1]) }, c);
    runUntil(b, 30.01);
    const n = impacts(b.events).filter(e => e.skill === 'passive_lb').length;
    expect(n).toBeGreaterThan(5);
    expect(n).toBeLessThan(25);
  });
});

describe('validateContent cho tham số', () => {
  it('bắt tham số sai', () => {
    const c = make([
      hero('bad1', {
        ultimate: skill('bad1_u', [
          { kind: 'chainDamage', target: 'front', mult: 1, jumps: 0 },
          { kind: 'copyLastUlt', mult: 1, fallback: 'khong_co' },
          { kind: 'detonateBrands', mult: 0 },
          { kind: 'pull', target: 'back', distance: -5 },
          { kind: 'damage', target: 'front', mult: 1, perFoe: 2 }
        ])
      }),
      hero('bad2', withPassive({ kind: 'delayedStart', seconds: 0, reduce: 1, bonus: [] }, [
        { kind: 'withAlly', heroId: 'khong_co', bonus: [{ stat: 'atk', value: 0.1 }] },
        { kind: 'factionAllyStat', faction: 'z', bonus: [{ stat: 'atk', value: 0.1 }] },
        { kind: 'rowBonus', rows: [] },
        { kind: 'onHit', every: 1, effects: [{ kind: 'rage', target: 'self', value: 1 }] },
        { kind: 'everyNSeconds', seconds: 2, chance: 0, effects: [{ kind: 'rage', target: 'self', value: 1 }] },
        { kind: 'allyKillStack', effects: [] },
        { kind: 'focusFireBonus', value: 0 },
        { kind: 'firstUltSooner', seconds: 0, rage: 0 }
      ]))
    ]);
    const errs = validateContent(c).join('\n');
    for (const k of ['chainDamage', 'copyLastUlt', 'detonateBrands', 'pull', 'perFoe', 'delayedStart', 'withAlly', 'factionAllyStat', 'rowBonus',
      'onHit', 'everyNSeconds', 'allyKillStack', 'focusFireBonus', 'firstUltSooner']) {
      expect(errs, k).toContain(k);
    }
  });
});
