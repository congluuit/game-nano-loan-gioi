// Luật biến đổi: rowSlow, ultPower, thorns, escalate, hazard, ultLock.
// Content tự dựng như modes.test.ts để test không phụ thuộc dữ liệu thật đang cân bằng.
import { describe, expect, it } from 'vitest';
import { Battle, ULT_RAGE, simulateBattle, statusValue } from '../src';
import type { BattleInput, BattleLog, Content, Effect, HeroDef, Hit, Modifier, SimEvent, SkillDef } from '../src';
import { resolve, takeDamage } from '../src/battle/effects';
import { addStatus } from '../src/battle/status';

const skill = (id: string, effects: Effect[]): SkillDef => ({ id, name: id, vfx: 'melee', color: '#ffffff', effects });
const hero = (id: string, faction: string, role: HeroDef['role'], base: Partial<HeroDef['base']>, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction, role, rarity: 'SR', tint: '#ffffff', quote: '',
  base: { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0.05, rageGain: 1, ...base },
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'frontRow', mult: 2 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const content: Content = {
  heroes: {
    tank: hero('tank', 'x', 'tank', { hp: 5000, atk: 350, def: 300, spd: 90 }),
    war: hero('war', 'x', 'warrior', { hp: 3500, atk: 550, def: 180, spd: 105 }),
    mage: hero('mage', 'y', 'mage', { hp: 2200, atk: 600, def: 100 }, {
      ultimate: skill('mage_u', [{ kind: 'damage', target: 'allEnemies', mult: 1.2 }])
    }),
    heal: hero('heal', 'y', 'healer', { hp: 2400, atk: 450, def: 120 }, {
      basic: skill('heal_b', [{ kind: 'heal', target: 'lowestHpAlly', mult: 1 }]),
      ultimate: skill('heal_u', [{ kind: 'heal', target: 'allAllies', mult: 1.5 }])
    }),
    guard: hero('guard', 'y', 'support', { hp: 2600, atk: 400, def: 140 }, {
      ultimate: skill('guard_u', [
        { kind: 'shield', target: 'allAllies', mult: 1, seconds: 6 },
        { kind: 'dot', target: 'allEnemies', dot: 'burn', pct: 0.2, seconds: 3 }
      ])
    }),
    // Máu trâu để trận kéo dài, đủ nhịp cho escalate, hazard, ultLock.
    rock: hero('rock', 'y', 'tank', { hp: 30000, atk: 120, def: 400, spd: 95 })
  },
  factions: {
    x: { id: 'x', name: 'Phe X', color: '#ff0000', beats: 'none' },
    y: { id: 'y', name: 'Phe Y', color: '#00ff00', beats: 'none' }
  },
  formations: [],
  bonds: [],
  progression: {
    starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
    starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
    rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1 },
    transcendMult: [1, 1.12],
    levelStatRate: 0.085,
    critPerStar: 0.005,
    dodgePerStar: 0.005,
    awakenStatRate: 0.1
  }
};

type Pulse = Extract<SimEvent, { t: 'pulse' }>;
type Impact = Extract<SimEvent, { t: 'impact' }>;
const pulses = (log: { events: SimEvent[] }, source: string) => log.events.filter((e): e is Pulse => e.t === 'pulse' && e.source === source);
const impacts = (log: BattleLog) => log.events.filter((e): e is Impact => e.t === 'impact');
const ultAttacks = (log: BattleLog, side: 'L' | 'R') =>
  log.events.filter((e): e is Extract<SimEvent, { t: 'attack' }> => e.t === 'attack' && e.ult && e.actor.startsWith(side));
const with_ = (input: BattleInput, ...modifiers: Modifier[]): BattleInput => ({ ...input, modifiers });
const unit = (b: Battle, uid: string) => b.units.find(u => u.uid === uid)!;
const lastImpact = (b: Battle) => b.events.filter((e): e is Impact => e.t === 'impact').at(-1)!;

const base: BattleInput = {
  seed: 5,
  left: { units: [{ heroId: 'tank', level: 5, cell: 1 }, { heroId: 'war', level: 5, cell: 0 }, { heroId: 'heal', level: 5, cell: 7 }] },
  right: { units: [{ heroId: 'war', level: 5, cell: 1 }, { heroId: 'mage', level: 5, cell: 4 }, { heroId: 'tank', level: 5, cell: 0 }] }
};
/** Trận dài: hai bên có một tảng đá máu trâu. */
const long: BattleInput = {
  seed: 9,
  maxTime: 90,
  left: { units: [{ heroId: 'rock', level: 5, cell: 1 }, { heroId: 'war', level: 5, cell: 0 }, { heroId: 'mage', level: 5, cell: 7 }] },
  right: { units: [{ heroId: 'rock', level: 5, cell: 1 }, { heroId: 'war', level: 5, cell: 2 }, { heroId: 'mage', level: 5, cell: 4 }] }
};
const plain = simulateBattle(base, content);
const plainLong = simulateBattle(long, content);

describe('rowSlow', () => {
  const input = with_(base, { kind: 'rowSlow', side: 0, row: 2, pct: 0.4 });

  it('chỉ đơn vị phe đó vào trận ở hàng đó chậm, đi đâu cũng mang theo', () => {
    const b = new Battle(input, content);
    const back = unit(b, 'L7');
    expect(b.stat(back, 'spd')).toBeCloseTo(back.base.spd * 0.6);
    for (const uid of ['L0', 'L1', 'R0', 'R1', 'R4']) {
      const u = unit(b, uid);
      expect(b.stat(u, 'spd')).toBeCloseTo(u.base.spd);
    }
    back.x = 100; back.y = 300;
    expect(b.stat(back, 'spd')).toBeCloseTo(back.base.spd * 0.6);
    // Hàng của phe kia không bị.
    const other = new Battle(with_(base, { kind: 'rowSlow', side: 1, row: 1, pct: 0.5 }), content);
    expect(other.stat(unit(other, 'R4'), 'spd')).toBeCloseTo(unit(other, 'R4').base.spd * 0.5);
    expect(other.stat(unit(other, 'R1'), 'spd')).toBeCloseTo(unit(other, 'R1').base.spd);
    expect(other.stat(unit(other, 'L1'), 'spd')).toBeCloseTo(unit(other, 'L1').base.spd);
  });

  it('đơn vị sinh giữa trận không chịu dù mang ô hàng đó', () => {
    const b = new Battle(input, content);
    const owner = unit(b, 'L7');
    const s = b.spawn({ kind: 'summon', side: 0, heroId: 'war', x: 300, y: 1000, level: 5, owner, until: 10 });
    expect(s.cell).toBe(7);
    expect(b.stat(s, 'spd')).toBeCloseTo(s.base.spd);
    const w = b.spawn({ kind: 'wave', side: 0, heroId: 'war', x: 300, y: 1000, level: 5, cell: 8 });
    expect(b.stat(w, 'spd')).toBeCloseTo(w.base.spd);
  });

  it('đổi nhịp đánh của hàng đó, đổi kết quả', () => {
    const log = simulateBattle(input, content);
    const gaps = (l: BattleLog, uid: string) => {
      const ts = l.events.filter(e => e.t === 'attack' && e.actor === uid && !e.ult).map(e => e.time);
      return ts.length > 1 ? (ts[ts.length - 1]! - ts[0]!) / (ts.length - 1) : 0;
    };
    expect(gaps(log, 'L7')).toBeGreaterThan(gaps(plain, 'L7') * 1.3);
    expect(log.events).not.toEqual(plain.events);
  });
});

describe('ultPower', () => {
  /** Hai trận mới y hệt (cùng seed, chưa bước nào): áp cùng một chiêu, so kết quả. */
  const pair = (mods: Modifier[], input: BattleInput = base) => [new Battle(input, content), new Battle(with_(input, ...mods), content)] as const;
  const amounts = (hits: Hit[], kind: 'damage' | 'heal' | 'shield') =>
    hits.flatMap(h => (h.kind === kind ? [h.amount] : []));

  it('sát thương tuyệt kỹ nhân (1 + pct), đòn thường không đổi', () => {
    const [p, m] = pair([{ kind: 'ultPower', side: 0, pct: -0.3 }]);
    const hp = new Array<Hit>(), hm = new Array<Hit>();
    resolve(p, unit(p, 'L0'), unit(p, 'L0').skills.basic, false, unit(p, 'R0'));
    resolve(m, unit(m, 'L0'), unit(m, 'L0').skills.basic, false, unit(m, 'R0'));
    const basicP = lastImpact(p), basicM = lastImpact(m);
    expect(basicM.hits).toEqual(basicP.hits);
    resolve(p, unit(p, 'L0'), unit(p, 'L0').skills.ultimate!, true, unit(p, 'R0'));
    resolve(m, unit(m, 'L0'), unit(m, 'L0').skills.ultimate!, true, unit(m, 'R0'));
    hp.push(...lastImpact(p).hits);
    hm.push(...lastImpact(m).hits);
    const a = amounts(hp, 'damage'), b = amounts(hm, 'damage');
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBe(a.length);
    a.forEach((x, i) => expect(Math.abs(b[i]! - x * 0.7)).toBeLessThanOrEqual(1));
    // Hệ số không còn dính lại sau tuyệt kỹ.
    expect(unit(m, 'L0').mem['mod.ultPower']).toBeUndefined();
  });

  it('hồi máu, khiên, thiêu của tuyệt kỹ cũng nhân; phe kia không đổi', () => {
    const input: BattleInput = { ...base, left: { units: [...base.left.units, { heroId: 'guard', level: 5, cell: 4 }] } };
    const [p, m] = pair([{ kind: 'ultPower', side: 0, pct: 0.5 }, { kind: 'ultPower', side: 1, pct: 0 }], input);
    for (const b of [p, m]) for (const u of b.units) if (u.side === 0) u.hp = 1;
    resolve(p, unit(p, 'L7'), unit(p, 'L7').skills.ultimate!, true, unit(p, 'R0'));
    resolve(m, unit(m, 'L7'), unit(m, 'L7').skills.ultimate!, true, unit(m, 'R0'));
    const healP = amounts(lastImpact(p).hits, 'heal'), healM = amounts(lastImpact(m).hits, 'heal');
    expect(healP.length).toBe(4);
    healP.forEach((x, i) => expect(Math.abs(healM[i]! - x * 1.5)).toBeLessThanOrEqual(1));
    resolve(p, unit(p, 'L4'), unit(p, 'L4').skills.ultimate!, true, unit(p, 'R0'));
    resolve(m, unit(m, 'L4'), unit(m, 'L4').skills.ultimate!, true, unit(m, 'R0'));
    const shP = amounts(lastImpact(p).hits, 'shield'), shM = amounts(lastImpact(m).hits, 'shield');
    expect(shP.length).toBeGreaterThan(0);
    shP.forEach((x, i) => expect(Math.abs(shM[i]! - x * 1.5)).toBeLessThanOrEqual(1));
    const burn = (b: Battle) => statusValue(unit(b, 'R0'), 'burn', b.time);
    expect(burn(m)).toBeCloseTo(burn(p) * 1.5);
    // Tuyệt kỹ phe phải (pct 0) như không có luật (so cả phần khiên hút vì khiên phe trái đã khác).
    resolve(p, unit(p, 'R4'), unit(p, 'R4').skills.ultimate!, true, unit(p, 'L1'));
    resolve(m, unit(m, 'R4'), unit(m, 'R4').skills.ultimate!, true, unit(m, 'L1'));
    const raw = (b: Battle) => lastImpact(b).hits.flatMap(h => (h.kind === 'damage' ? [h.amount + (h.absorbed ?? 0)] : []));
    expect(raw(m)).toEqual(raw(p));
    expect(raw(p).some(x => x > 0)).toBe(true);
  });

  it('cả trận: mọi thứ y hệt tới tuyệt kỹ đầu của phe đó, rồi tuyệt kỹ đó đổi đúng tỉ lệ', () => {
    const log = simulateBattle(with_(base, { kind: 'ultPower', side: 0, pct: -0.3 }), content);
    const first = (l: BattleLog) => l.events.findIndex(e => e.t === 'impact' && e.ult && e.actor.startsWith('L'));
    const i = first(plain);
    expect(i).toBeGreaterThan(0);
    expect(first(log)).toBe(i);
    expect(log.events.slice(0, i)).toEqual(plain.events.slice(0, i));
    const a = amounts((plain.events[i] as Impact).hits, 'damage'), b = amounts((log.events[i] as Impact).hits, 'damage');
    expect(b.length).toBe(a.length);
    a.forEach((x, k) => expect(Math.abs(b[k]! - x * 0.7)).toBeLessThanOrEqual(1));
  });
});

describe('thorns', () => {
  const input = with_(base, { kind: 'thorns', side: 1, pct: 0.2 });

  it('phản pct phần trừ vào máu lên kẻ đánh, phát pulse thorns', () => {
    const b = new Battle(input, content);
    const atk = unit(b, 'L0'), dst = unit(b, 'R1');
    const hp0 = atk.hp;
    const hits: Hit[] = [];
    takeDamage(b, atk, dst, 1000, false, false, hits);
    expect(dst.maxHp - dst.hp).toBe(1000);
    const ps = pulses(b, 'thorns');
    expect(ps).toHaveLength(1);
    expect(ps[0]!.hits).toEqual([expect.objectContaining({ target: 'L0', kind: 'damage', amount: 200, hp: hp0 - 200 })]);
    expect(atk.hp).toBe(hp0 - 200);
    // Hits của đòn gốc chỉ có phần của người bị đánh.
    expect(hits.every(h => h.target === 'R1')).toBe(true);
    // Khiên hút 600 thì chỉ phản theo 400 trừ vào máu.
    addStatus(b, dst, 'shield', 5, 600, null);
    takeDamage(b, atk, dst, 1000, false, false, []);
    expect(pulses(b, 'thorns')[1]!.hits[0]).toMatchObject({ target: 'L0', amount: 80 });
  });

  it('không phản dot, phản đòn, và phe không có luật', () => {
    const b = new Battle(input, content);
    const atk = unit(b, 'L0'), dst = unit(b, 'R1');
    takeDamage(b, atk, dst, 1000, false, false, [], undefined, { dot: 'burn' });
    takeDamage(b, atk, dst, 1000, false, false, [], undefined, { reflected: true });
    takeDamage(b, dst, atk, 1000, false, false, []);
    expect(pulses(b, 'thorns')).toHaveLength(0);
  });

  it('cả trận: pulse thorns chỉ trúng phe đánh vào, không đi kèm thiêu', () => {
    const withBurn: BattleInput = with_({ ...base, left: { units: [...base.left.units, { heroId: 'guard', level: 5, cell: 4 }] } },
      { kind: 'thorns', side: 1, pct: 0.2 });
    const log = simulateBattle(withBurn, content);
    const ps = pulses(log, 'thorns');
    expect(ps.length).toBeGreaterThan(0);
    for (const p of ps) for (const h of p.hits) expect(h.target.startsWith('L')).toBe(true);
    // Mỗi pulse thorns đi ngay trước impact chứa đòn gây ra nó (cùng thời điểm), không bao giờ trước impact thiêu.
    const burns = impacts(log).filter(e => e.skill === 'dot_burn');
    expect(burns.length).toBeGreaterThan(0);
    for (let i = 0; i < log.events.length; i++) {
      const e = log.events[i]!;
      if (e.t !== 'pulse' || e.source !== 'thorns') continue;
      const next = log.events.slice(i + 1).find(x => x.t === 'impact') as Impact | undefined;
      expect(next?.skill).not.toBe('dot_burn');
    }
    expect(log.events).not.toEqual(simulateBattle({ ...withBurn, modifiers: [] }, content).events);
  });
});

describe('escalate', () => {
  const input = with_(long, { kind: 'escalate', side: 1, every: 10, stat: 'atk', value: 0.1 });

  it('từ giây every cứ every giây cộng dồn vào stat phe đó, phát pulse', () => {
    const b = new Battle(input, content);
    const r = unit(b, 'R1'), l = unit(b, 'L1');
    while (b.time < 9.95) b.step();
    expect(b.stat(r, 'atk')).toBeCloseTo(r.base.atk);
    while (b.time < 10 - 1e-9) b.step();
    expect(b.stat(r, 'atk')).toBeCloseTo(r.base.atk * 1.1);
    while (b.time < 20 - 1e-9) b.step();
    expect(b.stat(r, 'atk')).toBeCloseTo(r.base.atk * 1.2);
    expect(b.stat(l, 'atk')).toBeCloseTo(l.base.atk);
  });

  it('nhịp và hình dạng pulse', () => {
    const log = simulateBattle(input, content);
    expect(log.duration).toBeGreaterThan(30);
    const ps = pulses(log, 'escalate');
    expect(ps.length).toBe(Math.floor(log.duration / 10 + 1e-9));
    ps.forEach((p, i) => {
      expect(p.time).toBeCloseTo((i + 1) * 10);
      expect(p.hits.length).toBeGreaterThan(0);
      for (const h of p.hits) expect(h).toEqual({ target: expect.stringMatching(/^R/), kind: 'buff', stat: 'atk', value: 0.1, turns: 0 });
    });
    expect(log.events).not.toEqual(plainLong.events);
  });

  it('hp nâng máu tối đa theo máu lúc vào trận', () => {
    const b = new Battle(with_(long, { kind: 'escalate', side: 0, every: 5, stat: 'hp', value: 0.1 }), content);
    const u = unit(b, 'L1');
    const max0 = u.maxHp;
    while (b.time < 10 - 1e-9) b.step();
    expect(u.maxHp).toBe(max0 + 2 * Math.round(max0 * 0.1));
  });
});

describe('hazard', () => {
  it('đúng nhịp, mất pct máu tối đa, cả hai phe khi không ghi side', () => {
    const log = simulateBattle(with_(long, { kind: 'hazard', every: 8, pct: 0.05 }), content);
    const ps = pulses(log, 'hazard');
    expect(ps.length).toBe(Math.floor(log.duration / 8 + 1e-9));
    const maxHp = new Map(log.units.map(u => [u.uid, u.maxHp]));
    ps.forEach((p, i) => {
      expect(p.time).toBeCloseTo((i + 1) * 8);
      for (const h of p.hits) {
        if (h.kind !== 'damage') throw new Error('hit lạ');
        expect(h.amount).toBe(Math.min(Math.round(maxHp.get(h.target)! * 0.05), h.amount + h.hp - 1));
        expect(h.died).toBe(false);
        expect(h.hp).toBeGreaterThanOrEqual(1);
      }
    });
    const first = ps[0]!.hits.map(h => h.target);
    expect(first.some(t => t.startsWith('L')) && first.some(t => t.startsWith('R'))).toBe(true);
    expect(log.events).not.toEqual(plainLong.events);
  });

  it('bỏ qua khiên và miễn thương, không làm gục, chỉ phe side khi có ghi', () => {
    const b = new Battle(with_(long, { kind: 'hazard', side: 0, every: 8, pct: 0.05 }), content);
    while (b.time < 7.9 - 1e-9) b.step();
    const shielded = unit(b, 'L1'), low = unit(b, 'L0');
    addStatus(b, shielded, 'immune', 5, 0, null);
    addStatus(b, shielded, 'shield', 5, 99999, null);
    addStatus(b, low, 'immune', 5, 0, null);
    low.hp = 3;
    const hp0 = shielded.hp;
    while (b.time < 8 - 1e-9) b.step();
    const p = pulses(b, 'hazard');
    expect(p).toHaveLength(1);
    const amount = Math.round(shielded.maxHp * 0.05);
    expect(p[0]!.hits.find(h => h.target === 'L1')).toMatchObject({ kind: 'damage', amount, hp: hp0 - amount });
    expect(statusValue(shielded, 'shield', b.time)).toBe(99999);
    expect(p[0]!.hits.find(h => h.target === 'L0')).toMatchObject({ amount: 2, hp: 1, died: false });
    expect(low.alive).toBe(true);
    expect(p[0]!.hits.every(h => h.target.startsWith('L'))).toBe(true);
    // Còn 1 máu thì nhịp sau bỏ qua.
    while (b.time < 16 - 1e-9) b.step();
    if (low.hp === 1) expect(pulses(b, 'hazard')[1]!.hits.some(h => h.target === 'L0')).toBe(false);
  });
});

describe('ultLock', () => {
  const input = with_(long, { kind: 'ultLock', side: 0, until: 20 });

  it('phe đó không tung trước until, tung được sau; phe kia không bị', () => {
    expect(ultAttacks(plainLong, 'L').some(e => e.time < 20)).toBe(true);
    const log = simulateBattle(input, content);
    expect(ultAttacks(log, 'L').some(e => e.time < 20)).toBe(false);
    expect(ultAttacks(log, 'L').some(e => e.time >= 20 && e.time < 22)).toBe(true);
    expect(ultAttacks(log, 'R').some(e => e.time < 20)).toBe(true);
  });

  it('nộ vẫn tích; lệnh tung tay trước until bị bỏ, sau until thì tung', () => {
    const b = new Battle(input, content);
    b.input({ kind: 'auto', on: false });
    let full = b.units.find(u => u.side === 0 && u.skills.ultimate && u.rage >= ULT_RAGE);
    while (!full && b.time < 19) {
      b.step();
      full = b.units.find(u => u.side === 0 && u.skills.ultimate && u.rage >= ULT_RAGE);
    }
    expect(full).toBeDefined();
    b.input({ kind: 'ult', uid: full!.uid });
    const ev = b.step();
    expect(full!.ultRequested).toBe(false);
    expect(ev.some(e => e.t === 'attack' && e.ult && e.actor === full!.uid)).toBe(false);
    while (b.time < 20 - 1e-9) b.step();
    expect(b.events.some(e => e.t === 'attack' && e.ult && e.actor.startsWith('L'))).toBe(false);
    b.input({ kind: 'ult', uid: full!.uid });
    let fired = false;
    for (let i = 0; i < 40 && !fired; i++) fired = b.step().some(e => e.t === 'attack' && e.ult && e.actor === full!.uid);
    expect(fired).toBe(true);
  });
});

describe('tất định và tương thích', () => {
  const all: Modifier[] = [
    { kind: 'rowSlow', side: 0, row: 0, pct: 0.3 },
    { kind: 'ultPower', side: 0, pct: -0.3 },
    { kind: 'thorns', side: 1, pct: 0.2 },
    { kind: 'escalate', side: 1, every: 10, stat: 'atk', value: 0.1 },
    { kind: 'hazard', every: 8, pct: 0.05 },
    { kind: 'ultLock', side: 0, until: 20 }
  ];

  it('cùng input cùng BattleLog, chạy lại theo inputs ra đúng trận', () => {
    for (const input of [with_(base, ...all), with_(long, ...all)]) {
      const a = simulateBattle(input, content);
      expect(simulateBattle(input, content)).toEqual(a);
      expect(simulateBattle({ ...input, inputs: a.inputs }, content)).toEqual(a);
    }
  });

  it('luật mới mà không có tác dụng (pct 0, until 0) cho kết quả y như không luật', () => {
    const noop: Modifier[] = [
      { kind: 'rowSlow', side: 0, row: 0, pct: 0 },
      { kind: 'ultPower', side: 0, pct: 0 },
      { kind: 'thorns', side: 1, pct: 0 },
      { kind: 'ultLock', side: 0, until: 0 }
    ];
    expect(simulateBattle(with_(base, ...noop), content)).toEqual(plain);
    expect(simulateBattle(with_(long, ...noop), content)).toEqual(plainLong);
  });
});
