// Nội tại kích hoạt: mỗi loại PassiveEffect mới có ca đúng, cùng bất biến 300 trận ngẫu nhiên
// với bộ tướng thử có đủ các loại nội tại mới.
import { describe, expect, it } from 'vitest';
import { Battle, CC_SEC_PER_TURN, DEFAULT_MAX_TIME, Rng, simulateBattle, TICK, validateContent } from '../src';
import type { BattleLog, Content, Effect, HeroDef, Hit, PassiveEffect, SimEvent, SkillDef, StatKey, UnitInput } from '../src';
import { dealDamage, takeDamage } from '../src/battle/effects';
import { ccDurationMult, passiveDamageMult, passiveStat, shareDamage, tryRevive } from '../src/battle/passives';
import { addStatus } from '../src/battle/status';

type Impact = Extract<SimEvent, { t: 'impact' }>;

// Chí mạng, né đều 0 (kể cả phần cộng theo sao) để số liệu sạch; ca nào cần thì tự đặt.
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
    awakenStatRate: 0.1
  }
});

const dummy = hero('dummy', {}, { hp: 60000, atk: 1 });
const team = (...u: Array<[string, number]>) => ({ units: u.map(([heroId, cell]) => ({ heroId, cell, level: 1 })) });
const impacts = (events: SimEvent[]) => events.filter((e): e is Impact => e.t === 'impact');
const unit = (b: Battle, uid: string) => b.units.find(u => u.uid === uid)!;
const runUntil = (b: Battle, t: number) => { while (!b.done && b.time < t - 1e-9) b.step(); };
const passiveImpacts = (events: SimEvent[], heroId: string) => impacts(events).filter(e => e.skill === `passive_${heroId}`);

describe('onKill', () => {
  const c = make([
    hero('k', withPassive({ kind: 'onKill', effects: [{ kind: 'rage', target: 'self', value: 40 }] }), { atk: 2000 }),
    hero('weak', {}, { hp: 50, atk: 1 }),
    dummy
  ]);

  it('hạ địch thì áp hiệu ứng, gộp ngay sau cú hạ trong cùng impact', () => {
    const log = simulateBattle({ seed: 11, left: team(['k', 4]), right: team(['weak', 0], ['weak', 1], ['weak', 2]) }, c);
    let kills = 0;
    for (const e of impacts(log.events)) {
      e.hits.forEach((h, i) => {
        if (h.kind !== 'damage' || !h.died) return;
        expect(e.actor).toBe('L4');
        kills++;
        expect(e.hits[i + 1]).toMatchObject({ kind: 'rage', target: 'L4', value: 40 });
      });
    }
    expect(kills).toBe(3);
    expect(impacts(log.events).flatMap(e => e.hits).filter(h => h.kind === 'rage' && h.value === 40)).toHaveLength(3);
  });

  it('hạ đơn vị tạm hay đồng đội không tính', () => {
    const b = new Battle({ seed: 12, left: team(['k', 4], ['weak', 3]), right: team(['dummy', 4]) }, c);
    b.step();
    const k = unit(b, 'L4'), foe = unit(b, 'R4');
    const s = b.spawn({ kind: 'summon', side: 1, heroId: 'weak', x: 360, y: 400, level: 1, owner: foe, until: 99 });
    const hits: Hit[] = [];
    takeDamage(b, k, s, 1e9, false, false, hits);
    takeDamage(b, k, unit(b, 'L3'), 1e9, false, false, hits);
    expect(hits.filter(h => h.kind === 'rage')).toEqual([]);
    takeDamage(b, k, foe, 1e9, false, false, hits);
    expect(hits.at(-1)).toMatchObject({ kind: 'rage', target: 'L4', value: 40 });
  });
});

describe('onDodge', () => {
  const c = make([
    hero('n', withPassive({
      kind: 'onDodge',
      effects: [{ kind: 'rage', target: 'self', value: 15 }, { kind: 'buff', target: 'front', stat: 'atk', value: -0.05, turns: 1 }]
    }), { dodge: 0.6, hp: 20000 }),
    hero('a')
  ]);

  it('né được thì áp hiệu ứng, front là kẻ vừa đánh', () => {
    const log = simulateBattle({ seed: 21, maxTime: 30, left: team(['n', 4]), right: team(['a', 4]) }, c);
    let dodges = 0;
    for (const e of impacts(log.events)) {
      e.hits.forEach((h, i) => {
        if (h.kind !== 'dodge' || h.target !== 'L4') return;
        dodges++;
        expect(e.hits[i + 1]).toMatchObject({ kind: 'rage', target: 'L4', value: 15 });
        expect(e.hits[i + 2]).toMatchObject({ kind: 'buff', target: e.actor, stat: 'atk', value: -0.05 });
      });
    }
    expect(dodges).toBeGreaterThan(5);
    const rage = impacts(log.events).flatMap(e => e.hits).filter(h => h.kind === 'rage' && h.target === 'L4' && h.value === 15);
    expect(rage).toHaveLength(dodges);
  });
});

describe('onHit', () => {
  const debuff: Effect = { kind: 'buff', target: 'front', stat: 'def', value: -0.1, turns: 1 };
  const c = make([
    hero('h', withPassive({ kind: 'onHit', effects: [debuff] })),
    hero('h30', withPassive({ kind: 'onHit', effects: [debuff], chance: 0.3 })),
    hero('slip', {}, { hp: 30000, atk: 1, dodge: 0.3 }),
    hero('weak', {}, { hp: 50, atk: 1 })
  ]);
  const marks = (e: Impact) => e.hits.filter(h => h.kind === 'buff' && h.stat === 'def' && h.value === -0.1);

  it('đòn thường trúng thì áp lên kẻ vừa trúng; né thì không; tuyệt kỹ không kích', () => {
    const log = simulateBattle({ seed: 31, maxTime: 40, left: team(['h', 4]), right: team(['slip', 4]) }, c);
    let landed = 0, missed = 0, ults = 0;
    for (const e of impacts(log.events)) {
      if (e.actor !== 'L4') continue;
      if (e.ult) { ults++; expect(marks(e)).toEqual([]); continue; }
      if (e.hits.some(h => h.kind === 'damage' && h.target === 'R4')) {
        landed++;
        expect(marks(e).map(h => h.target)).toEqual(['R4']);
      } else {
        missed++;
        expect(marks(e)).toEqual([]);
      }
    }
    expect(landed).toBeGreaterThan(5);
    expect(missed).toBeGreaterThan(0);
    expect(ults).toBeGreaterThan(0);
  });

  it('chance: chỉ một phần đòn trúng kích hoạt', () => {
    let landed = 0, fired = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const log = simulateBattle({ seed, maxTime: 40, left: team(['h30', 4]), right: team(['slip', 4]) }, c);
      for (const e of impacts(log.events)) {
        if (e.actor !== 'L4' || e.ult) continue;
        if (e.hits.some(h => h.kind === 'damage' && h.target === 'R4')) landed++;
        fired += marks(e).length;
      }
    }
    expect(landed).toBeGreaterThan(100);
    expect(fired / landed).toBeGreaterThan(0.18);
    expect(fired / landed).toBeLessThan(0.42);
  });

  it('kẻ vừa trúng đã gục thì hiệu ứng không trượt sang địch khác', () => {
    const log = simulateBattle({ seed: 32, left: team(['h', 4]), right: team(['weak', 3], ['weak', 4], ['weak', 5]) }, c);
    let kills = 0;
    for (const e of impacts(log.events)) {
      if (e.actor !== 'L4' || e.ult) continue;
      const died = e.hits.filter(h => h.kind === 'damage' && h.died);
      kills += died.length;
      if (died.length) expect(marks(e)).toEqual([]);
    }
    expect(kills).toBe(3);
  });
});

describe('onHurt', () => {
  const thorns: PassiveEffect = { kind: 'onHurt', effects: [{ kind: 'damage', target: 'front', mult: 0.3 }] };
  const c = make([hero('t', withPassive(thorns), { hp: 20000 }), hero('t2', withPassive(thorns), { hp: 20000 }), hero('a')]);
  const damages = (e: Impact) => e.hits.filter(h => h.kind === 'damage').length;

  it('bị đánh trúng thì phản lại kẻ vừa đánh, gộp trong cùng impact', () => {
    const log = simulateBattle({ seed: 41, maxTime: 30, left: team(['t', 4]), right: team(['a', 4]) }, c);
    let struck = 0;
    for (const e of impacts(log.events)) {
      if (e.actor !== 'R4') continue;
      e.hits.forEach((h, i) => {
        if (h.kind !== 'damage' || h.target !== 'L4') return;
        struck++;
        expect(e.hits[i + 1]).toMatchObject({ kind: 'damage', target: 'R4' });
      });
    }
    expect(struck).toBeGreaterThan(5);
  });

  it('hai bên cùng có gai: dây chuyền dừng ở độ sâu giới hạn, trận vẫn kết thúc', () => {
    const log = simulateBattle({ seed: 42, left: team(['t2', 4]), right: team(['t', 4]) }, c);
    expect(log.events.at(-1)!.t).toBe('end');
    const counts = impacts(log.events).map(damages);
    // Đòn gốc, gai, gai đáp lại; tầng thứ tư bị chặn.
    expect(Math.max(...counts)).toBe(3);
  });
});

describe('everyNSeconds', () => {
  const c = make([
    hero('e', withPassive({ kind: 'everyNSeconds', seconds: 3, effects: [{ kind: 'rage', target: 'self', value: 7 }] })),
    dummy
  ]);

  it('mỗi 3 giây, bắt đầu từ giây 3, phát impact riêng', () => {
    const log = simulateBattle({ seed: 51, maxTime: 20, left: team(['e', 4]), right: team(['dummy', 4]) }, c);
    const ticks = passiveImpacts(log.events, 'e');
    expect(ticks).toHaveLength(6);
    ticks.forEach((e, i) => {
      expect(e.time).toBeCloseTo(3 * (i + 1), 6);
      expect(e).toMatchObject({ actor: 'L4', ult: false, hits: [{ kind: 'rage', target: 'L4', value: 7 }] });
    });
  });

  it('quái vào sân giữa trận tính nhịp từ lúc vào; đơn vị tạm không chạy nội tại', () => {
    const b = new Battle({ seed: 52, maxTime: 20, left: team(['dummy', 4]), right: team(['dummy', 4]) }, c);
    runUntil(b, 1);
    const at = b.time;
    const w = b.spawn({ kind: 'wave', side: 1, heroId: 'e', x: 360, y: 300, level: 1 });
    b.spawn({ kind: 'summon', side: 1, heroId: 'e', x: 300, y: 300, level: 1, owner: unit(b, 'R4'), until: 99 });
    runUntil(b, 8);
    const ticks = passiveImpacts(b.events, 'e');
    expect(ticks.map(e => e.actor)).toEqual([w.uid, w.uid]);
    // Sinh giữa hai bước nên nhịp tính từ bước kế tiếp.
    expect(ticks[0]!.time).toBeGreaterThanOrEqual(at + 3 - 1e-9);
    expect(ticks[0]!.time).toBeLessThanOrEqual(at + 3 + TICK + 1e-9);
  });
});

describe('battleStart', () => {
  const c = make([
    hero('s', withPassive({ kind: 'battleStart', effects: [{ kind: 'buff', target: 'self', stat: 'atk', value: 0.3, turns: 2.5 }] })),
    dummy
  ]);

  it('bước đầu áp hiệu ứng (công +30% trong 10 giây), chỉ một lần', () => {
    const b = new Battle({ seed: 61, left: team(['s', 4]), right: team(['dummy', 4]) }, c);
    const first = b.step();
    expect(first.find(e => e.t === 'impact')).toMatchObject({
      t: 'impact', time: TICK, actor: 'L4', skill: 'passive_s', ult: false, hits: [{ kind: 'buff', target: 'L4', stat: 'atk', value: 0.3 }]
    });
    const s = unit(b, 'L4');
    runUntil(b, 9.9);
    expect(b.stat(s, 'atk')).toBeCloseTo(s.base.atk * 1.3, 6);
    runUntil(b, 10.2);
    expect(b.stat(s, 'atk')).toBeCloseTo(s.base.atk, 6);
    expect(passiveImpacts(b.events, 's')).toHaveLength(1);
  });
});

describe('lowHp', () => {
  const c = make([
    hero('l', withPassive({ kind: 'lowHp', below: 0.5, effects: [{ kind: 'heal', target: 'self', mult: 2 }] }), { hp: 2000 }),
    hero('a'),
    dummy
  ]);

  it('máu tụt dưới mốc vì một đòn: áp ngay trong đòn đó, một lần mỗi trận', () => {
    const log = simulateBattle({ seed: 71, left: team(['l', 4]), right: team(['a', 3], ['a', 4], ['a', 5]) }, c);
    const max = log.units.find(u => u.uid === 'L4')!.maxHp;
    const found: Array<{ e: Impact; i: number }> = [];
    for (const e of impacts(log.events)) e.hits.forEach((h, i) => { if (h.kind === 'heal' && h.target === 'L4') found.push({ e, i }); });
    expect(found).toHaveLength(1);
    const { e, i } = found[0]!;
    expect(e.actor.startsWith('R')).toBe(true);
    const before = e.hits[i - 1];
    if (before?.kind !== 'damage') throw new Error('heal không đi ngay sau cú làm tụt máu');
    expect(before.target).toBe('L4');
    expect(before.hp / max).toBeLessThan(0.5);
  });

  it('máu tụt ngoài đòn đánh: cuối bước phát impact riêng, rồi không lặp lại', () => {
    const b = new Battle({ seed: 72, left: team(['l', 4]), right: team(['dummy', 4]) }, c);
    b.step();
    const l = unit(b, 'L4');
    l.hp = Math.floor(l.maxHp * 0.3);
    const ev = b.step().filter(e => e.t === 'impact' && e.skill === 'passive_l');
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ actor: 'L4', hits: [{ kind: 'heal', target: 'L4' }] });
    l.hp = 1;
    for (let k = 0; k < 5; k++) expect(b.step().some(e => e.t === 'impact' && e.skill === 'passive_l')).toBe(false);
  });
});

describe('whileAloneInRow', () => {
  const c = make([
    hero('w', withPassive({ kind: 'whileAloneInRow', bonus: [{ stat: 'atk', value: 0.5 }, { stat: 'crit', value: 0.2 }] })),
    hero('a'),
    dummy
  ]);

  it('chỉ cộng khi không còn đồng đội thật nào cùng hàng xuất phát', () => {
    const b = new Battle({ seed: 81, left: team(['w', 0], ['a', 1], ['dummy', 3]), right: team(['dummy', 4]) }, c);
    b.step();
    const w = unit(b, 'L0');
    expect(passiveStat(b, w, 'atk')).toBe(0);
    unit(b, 'L1').alive = false;
    expect(passiveStat(b, w, 'atk')).toBeCloseTo(0.5, 9);
    expect(passiveStat(b, w, 'crit')).toBeCloseTo(0.2, 9);
    expect(passiveStat(b, w, 'def')).toBe(0);
    expect(b.stat(w, 'atk')).toBeCloseTo(w.base.atk * 1.5, 6);
    expect(b.stat(w, 'crit')).toBeCloseTo(w.base.crit + 0.2, 9);
    // Đơn vị tạm đứng cùng hàng không tính là đồng đội.
    b.spawn({ kind: 'summon', side: 0, heroId: 'a', x: 300, y: 800, level: 1, owner: w, until: 99 });
    expect(passiveStat(b, w, 'atk')).toBeCloseTo(0.5, 9);
  });
});

describe('vsControlled', () => {
  const c = make([hero('v', withPassive({ kind: 'vsControlled', value: 0.6 })), hero('a', {}, { hp: 60000 })]);

  it('nhân thêm khi mục tiêu đang bị choáng, câm, mê hoặc hoặc chậm', () => {
    const b = new Battle({ seed: 91, left: team(['v', 4], ['a', 3]), right: team(['a', 4]) }, c);
    b.step();
    const v = unit(b, 'L4'), plain = unit(b, 'L3'), foe = unit(b, 'R4');
    expect(passiveDamageMult(b, v, foe)).toBe(1);
    foe.stunUntil = b.time + 1;
    expect(passiveDamageMult(b, v, foe)).toBeCloseTo(1.6, 9);
    expect(passiveDamageMult(b, plain, foe)).toBe(1);
    foe.stunUntil = 0;
    foe.silenceUntil = b.time + 1;
    expect(passiveDamageMult(b, v, foe)).toBeCloseTo(1.6, 9);
    foe.silenceUntil = 0;
    addStatus(b, foe, 'charm', 1, 0, v);
    expect(passiveDamageMult(b, v, foe)).toBeCloseTo(1.6, 9);
    foe.statuses = [];
    addStatus(b, foe, 'slow', 1, 0.3, v);
    expect(passiveDamageMult(b, v, foe)).toBeCloseTo(1.6, 9);
    foe.statuses = [];
    expect(passiveDamageMult(b, v, foe)).toBe(1);
  });

  it('sát thương thật tăng đúng hệ số', () => {
    const b = new Battle({ seed: 92, left: team(['v', 4]), right: team(['a', 4]) }, c);
    b.step();
    const v = unit(b, 'L4'), foe = unit(b, 'R4');
    const eff = { kind: 'damage', target: 'front', mult: 1 } as const;
    const amount = () => {
      const hits: Hit[] = [];
      dealDamage(b, v, foe, eff, hits);
      const h = hits[0];
      return h?.kind === 'damage' ? h.amount : 0;
    };
    const base = amount();
    foe.stunUntil = b.time + 1;
    const ratio = amount() / base;
    expect(ratio).toBeGreaterThan(1.6 * 0.95 / 1.05 - 0.01);
    expect(ratio).toBeLessThan(1.6 * 1.05 / 0.95 + 0.01);
  });
});

describe('columnAllyDamageShare', () => {
  const c = make([hero('g', withPassive({ kind: 'columnAllyDamageShare', pct: 0.4 }), { hp: 20000 }), hero('a'), hero('x')]);
  const eff = { kind: 'damage', target: 'front', mult: 1 } as const;

  it('gánh phần sát thương của đồng đội cùng cột, ghi guard như Tam Tài', () => {
    const b = new Battle({ seed: 101, left: team(['g', 1], ['a', 7], ['x', 3]), right: team(['a', 4]) }, c);
    b.step();
    const g = unit(b, 'L1'), back = unit(b, 'L7'), side = unit(b, 'L3'), foe = unit(b, 'R4');
    const hits: Hit[] = [];
    dealDamage(b, foe, back, eff, hits);
    expect(hits).toHaveLength(2);
    const [s, h] = hits;
    expect(s).toMatchObject({ kind: 'damage', target: 'L1', guard: 'L7' });
    expect(h).toMatchObject({ kind: 'damage', target: 'L7' });
    if (s?.kind !== 'damage' || h?.kind !== 'damage') throw new Error();
    expect(s.amount / (s.amount + h.amount)).toBeCloseTo(0.4, 2);
    expect(g.hp).toBe(g.maxHp - s.amount);
    // Khác cột, hoặc chính người gánh bị đánh: không chia.
    for (const t of [side, g]) {
      const one: Hit[] = [];
      dealDamage(b, foe, t, eff, one);
      expect(one).toHaveLength(1);
    }
    // Người gánh đã gục thì thôi.
    g.alive = false;
    const none: Hit[] = [];
    dealDamage(b, foe, back, eff, none);
    expect(none).toHaveLength(1);
  });
});

describe('firstUltBonus', () => {
  const c = make([hero('f', withPassive({ kind: 'firstUltBonus', mult: 2 })), dummy]);

  it('tuyệt kỹ đầu tiên nhân mult; các lần sau và đòn thường không', () => {
    const log = simulateBattle({ seed: 111, left: team(['f', 4]), right: team(['dummy', 4]) }, c);
    const mine = impacts(log.events).filter(e => e.actor === 'L4');
    const amount = (e: Impact) => {
      const h = e.hits.find(x => x.kind === 'damage' && x.target === 'R4');
      return h?.kind === 'damage' ? h.amount : 0;
    };
    const ults = mine.filter(e => e.ult).map(amount);
    expect(ults.length).toBeGreaterThanOrEqual(3);
    expect(ults[0]! / ults[1]!).toBeGreaterThan(1.75);
    expect(ults[0]! / ults[1]!).toBeLessThan(2.25);
    expect(ults[2]! / ults[1]!).toBeGreaterThan(0.85);
    expect(ults[2]! / ults[1]!).toBeLessThan(1.15);
    const basics = mine.filter(e => !e.ult).map(amount);
    expect(Math.max(...basics) / Math.min(...basics)).toBeLessThan(1.15);
  });
});

describe('ccDurationBonus', () => {
  const stunBasic = skill('c_b', [{ kind: 'damage', target: 'front', mult: 0.5 }, { kind: 'control', target: 'prev', status: 'stun', turns: 1, chance: 1 }]);
  const c = make([hero('c', { basic: stunBasic, ...withPassive({ kind: 'ccDurationBonus', pct: 0.5 }) }), dummy]);

  it('khống chế do tướng này gây dài thêm pct', () => {
    const log = simulateBattle({ seed: 121, maxTime: 15, left: team(['c', 4]), right: team(['dummy', 4]) }, c);
    const ctl = impacts(log.events).flatMap(e => e.hits).filter(h => h.kind === 'control');
    expect(ctl.length).toBeGreaterThan(0);
    for (const h of ctl) if (h.kind === 'control') expect(h.duration).toBeCloseTo(CC_SEC_PER_TURN * 1.5, 9);
    const b = new Battle({ seed: 122, left: team(['c', 4]), right: team(['dummy', 4]) }, c);
    expect(ccDurationMult(b, unit(b, 'L4'))).toBeCloseTo(1.5, 9);
    expect(ccDurationMult(b, unit(b, 'R4'))).toBe(1);
  });
});

describe('multiRevive', () => {
  const c = make([
    hero('r', withPassive({ kind: 'multiRevive', times: 3, hpPct: [0.5, 0.3] })),
    hero('r2', withPassive({ kind: 'reviveOnce', hpPct: 0.6 }, [{ kind: 'multiRevive', times: 2, hpPct: [0.2] }])),
    hero('a', {}, { atk: 900 })
  ]);
  const revivals = (log: BattleLog) => impacts(log.events).flatMap(e => e.hits)
    .flatMap(h => (h.kind === 'damage' && h.target === 'L4' && h.revived ? [h.hp] : []));
  const enemies = team(['a', 3], ['a', 4], ['a', 5]);

  it('hồi sinh tối đa times lần, máu theo hpPct (hết mảng dùng phần tử cuối), rồi gục thật', () => {
    const log = simulateBattle({ seed: 131, left: team(['r', 4]), right: enemies }, c);
    const max = log.units.find(u => u.uid === 'L4')!.maxHp;
    expect(revivals(log)).toEqual([0.5, 0.3, 0.3].map(p => Math.round(max * p)));
    expect(log.finalHp.L4).toBe(0);
    expect(log.winner).toBe(1);
  });

  it('xét sau reviveOnce', () => {
    const log = simulateBattle({ seed: 132, left: team(['r2', 4]), right: enemies }, c);
    const max = log.units.find(u => u.uid === 'L4')!.maxHp;
    expect(revivals(log)).toEqual([0.6, 0.2, 0.2].map(p => Math.round(max * p)));
    expect(log.finalHp.L4).toBe(0);
  });
});

describe('Không có nội tại mới', () => {
  it('các móc trả giá trị trung tính, không phát impact nội tại', () => {
    const c = make([hero('a'), hero('o', withPassive({ kind: 'selfStat', stat: 'atk', value: 0.1 }))]);
    const b = new Battle({ seed: 141, left: team(['a', 1], ['o', 4]), right: team(['a', 4]) }, c);
    for (let k = 0; k < 100; k++) b.step();
    const u = unit(b, 'L1'), ally = unit(b, 'L4'), foe = unit(b, 'R4');
    for (const k of ['hp', 'atk', 'def', 'spd', 'crit', 'dodge', 'rageGain'] as StatKey[]) {
      expect(passiveStat(b, u, k)).toBe(0);
      expect(passiveStat(b, ally, k)).toBe(0);
    }
    expect(passiveDamageMult(b, u, foe)).toBe(1);
    expect(ccDurationMult(b, ally)).toBe(1);
    const hits: Hit[] = [];
    expect(shareDamage(b, foe, ally, 123, hits)).toBe(123);
    expect(hits).toEqual([]);
    expect(tryRevive(b, u)).toBe(false);
    expect(impacts(b.events).filter(e => e.skill.startsWith('passive_'))).toEqual([]);
  });
});

// Bất biến

// Bộ tướng thử: mỗi loại nội tại mới ít nhất một tướng, có tướng mang nhiều nội tại cùng loại, có phản ứng dây chuyền.
const ranged = (id: string, role: HeroDef['role'], over: Partial<HeroDef>, stats: Partial<HeroDef['base']> = {}) =>
  hero(id, { role, basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }], 'magic'), ...over }, stats);

const KIT = make([
  hero('qv', {
    ultimate: skill('qv_u', [{ kind: 'damage', target: 'column', mult: 2.2, missingHpBonus: 0.5 }]),
    ...withPassive({ kind: 'onKill', effects: [{ kind: 'buff', target: 'self', stat: 'atk', value: 0.08, turns: 99 }] },
      [{ kind: 'onKill', effects: [{ kind: 'damage', target: 'random1', mult: 0.8 }] }])
  }, { crit: 0.1 }),
  hero('yt', {
    role: 'assassin',
    ...withPassive({ kind: 'onDodge', effects: [{ kind: 'rage', target: 'self', value: 15 }] },
      [{ kind: 'selfStat', stat: 'dodge', value: 0.2 }, { kind: 'onDodge', effects: [{ kind: 'damage', target: 'front', mult: 0.4 }] }])
  }, { dodge: 0.25, crit: 0.15 }),
  hero('ht', withPassive({ kind: 'onHit', chance: 0.3, effects: [{ kind: 'control', target: 'front', status: 'stun', turns: 0.5, chance: 1 }] })),
  hero('ltt', {
    role: 'tank',
    ...withPassive({ kind: 'onHurt', effects: [{ kind: 'heal', target: 'self', mult: 0.05 }] },
      [{ kind: 'onHurt', effects: [{ kind: 'damage', target: 'front', mult: 0.2 }] }])
  }, { hp: 4500, def: 250 }),
  ranged('nlt', 'mage', withPassive({ kind: 'everyNSeconds', seconds: 8, effects: [{ kind: 'damage', target: 'lowestHpEnemy', mult: 1.2 }] })),
  hero('tt', {
    role: 'assassin',
    ...withPassive({
      kind: 'battleStart',
      effects: [{ kind: 'status', target: 'self', status: 'stealth', seconds: 2 }, { kind: 'buff', target: 'self', stat: 'atk', value: 0.3, turns: 2.5 }]
    })
  }),
  hero('tp', {
    role: 'tank',
    ultimate: skill('tp_u', [{ kind: 'taunt', target: 'allEnemies', seconds: 2 }, { kind: 'damage', target: 'frontRow', mult: 1 }]),
    ...withPassive({
      kind: 'lowHp', below: 0.3,
      effects: [{ kind: 'status', target: 'self', status: 'reduce', seconds: 3, value: 0.4 }, { kind: 'heal', target: 'self', mult: 1 }]
    }, [{ kind: 'reviveOnce', hpPct: 0.3 }])
  }, { hp: 4500 }),
  ranged('mat', 'support', {
    ultimate: skill('mat_u', [{ kind: 'heal', target: 'allAllies', mult: 0.8 }, { kind: 'rage', target: 'allAllies', value: 15 }], 'magic'),
    ...withPassive({ kind: 'whileAloneInRow', bonus: (['atk', 'def', 'spd', 'crit', 'dodge'] as StatKey[]).map(stat => ({ stat, value: 0.2 })) })
  }),
  hero('blm', {
    basic: skill('blm_b', [{ kind: 'damage', target: 'front', mult: 1 }, { kind: 'slow', target: 'prev', pct: 0.3, seconds: 2 }]),
    ...withPassive({ kind: 'vsControlled', value: 0.5 })
  }),
  hero('st', {
    role: 'tank',
    ultimate: skill('st_u', [{ kind: 'shield', target: 'allyColumn', pctMaxHp: 0.1, seconds: 4 }, { kind: 'damage', target: 'front', mult: 1 }]),
    ...withPassive({ kind: 'columnAllyDamageShare', pct: 0.3 })
  }, { hp: 5000, def: 250 }),
  ranged('tth', 'mage', {
    ultimate: skill('tth_u', [{ kind: 'damage', target: 'allEnemies', mult: 1.1 }, { kind: 'dot', target: 'prev', dot: 'burn', pct: 0.1, seconds: 4 }], 'magic'),
    ...withPassive({ kind: 'firstUltBonus', mult: 1.5 })
  }),
  ranged('nh', 'control', {
    basic: skill('nh_b', [{ kind: 'damage', target: 'front', mult: 0.8 }, { kind: 'control', target: 'prev', status: 'silence', turns: 1, chance: 0.3 }], 'magic'),
    ultimate: skill('nh_u', [{ kind: 'charm', target: 'random1', seconds: 2 }, { kind: 'control', target: 'frontRow', status: 'stun', turns: 1, chance: 0.6 }], 'magic'),
    ...withPassive({ kind: 'ccDurationBonus', pct: 0.3 })
  }),
  ranged('bct', 'control', withPassive({ kind: 'multiRevive', times: 3, hpPct: [0.2, 0.15, 0.1] }, [
    { kind: 'everyNSeconds', seconds: 5, effects: [{ kind: 'rageDrain', target: 'random2', value: 10, steal: true }] }
  ])),
  ranged('hd', 'healer', {
    ultimate: skill('hd_u', [{ kind: 'heal', target: 'lowestHpAllies3', mult: 1.2 }, { kind: 'dispel', target: 'prev', what: 'debuff', count: 1 }], 'magic'),
    ...withPassive({ kind: 'everyNSeconds', seconds: 4, effects: [{ kind: 'heal', target: 'lowestHpAlly', mult: 0.4 }] },
      [{ kind: 'lowHp', below: 0.4, effects: [{ kind: 'shield', target: 'self', pctMaxHp: 0.2, seconds: 4 }] }])
  })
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
    out.push({ heroId, cell, level: 1 + rng.int(40), star: 1 + rng.int(7), awakened: rng.chance(0.2), boss: rng.chance(0.1) });
  }
  return out;
}

function checkLog(log: BattleLog) {
  const maxHp: Record<string, number> = Object.fromEntries(log.units.map(u => [u.uid, u.maxHp]));
  const alive = new Set(log.units.filter(u => !u.spawn).map(u => u.uid));
  let last = 0;
  for (const e of log.events) {
    expect(e.time).toBeGreaterThanOrEqual(last);
    last = e.time;
    if (e.t === 'attack') expect(alive.has(e.actor)).toBe(true);
    if (e.t === 'spawn') alive.add(e.unit.uid);
    if (e.t === 'despawn') alive.delete(e.unit);
    if (e.t === 'impact' && e.skill.startsWith('passive_')) expect(alive.has(e.actor)).toBe(true);
    if (e.t !== 'impact' && e.t !== 'pulse') continue;
    // Phản ứng dây chuyền có giới hạn: một impact không phình ra vô hạn.
    expect(e.hits.length).toBeLessThan(200);
    for (const h of e.hits) {
      if (h.kind === 'revive') alive.add(h.target);
      if (h.kind === 'damage' || h.kind === 'heal') {
        expect(h.hp).toBeGreaterThanOrEqual(0);
        expect(h.hp).toBeLessThanOrEqual(maxHp[h.target]!);
      }
      if (h.kind === 'damage' || h.kind === 'rage' || h.kind === 'drain') {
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
  // Thua trước giờ thì mọi tướng thật của phe thua đã gục.
  if (log.duration < DEFAULT_MAX_TIME - 1e-6) {
    for (const u of log.units) if (!u.spawn && u.side !== log.winner) expect(log.finalHp[u.uid]).toBe(0);
  }
}

describe('Bất biến qua 300 trận với đủ nội tại mới', () => {
  it('bộ tướng thử hợp lệ', () => {
    expect(validateContent(KIT)).toEqual([]);
  });

  it('máu trong [0, max], nộ trong [0, 100], thời gian tăng, kết thúc đúng, tất định, không treo', { timeout: 60_000 }, () => {
    const rng = new Rng(4004);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const input = { seed: rng.int(1e9), left: { units: randomTeam(rng) }, right: { units: randomTeam(rng) } };
      const log = simulateBattle(input, KIT);
      checkLog(log);
      if (i % 25 === 0) expect(simulateBattle(input, KIT)).toEqual(log);
      for (const e of log.events) if (e.t === 'impact' && e.skill.startsWith('passive_')) seen.add(e.skill);
    }
    // Nội tại tự phát của bộ thử đều đã chạy ít nhất một lần.
    for (const id of ['nlt', 'tt', 'bct', 'hd']) expect(seen.has(`passive_${id}`)).toBe(true);
  });
});
