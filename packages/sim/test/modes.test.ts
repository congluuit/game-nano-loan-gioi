// Chế độ trận: defense có Cổng và sóng quái, boss nhiều pha, luật biến đổi, luật đội hình.
// Content tự dựng (quái là HeroDef monster: true) để test không phụ thuộc dữ liệu thật đang cân bằng.
import { describe, expect, it } from 'vitest';
import { Battle, checkLineup, simulateBattle } from '../src';
import type { BattleInput, BattleLog, Content, Effect, HeroDef, Hit, SimEvent, SkillDef, UnitInput, Wave } from '../src';
import { checkPhase } from '../src/battle/phases';
import { DEFAULT_GATE_HP, GATE_CELL, GATE_POS, FIELD_UNIT_CAP } from '../src/battle/waves';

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
    regen: hero('regen', 'x', 'warrior', { hp: 3500, atk: 500, def: 160 }, {
      passive: { name: 'hồi', desc: '', effect: { kind: 'regenInColumn', column: 1, pct: 0.08 } }
    }),
    // Đánh xa máu trâu, gần như không gây sát thương: quái đi ngang không bị chặn.
    wall: hero('wall', 'y', 'mage', { hp: 40000, atk: 20, def: 800, dodge: 0 }),
    // Đỡ đòn máu trâu, gần như không gây sát thương: đứng chặn đường quái.
    bulwark: hero('bulwark', 'x', 'tank', { hp: 40000, atk: 20, def: 800, dodge: 0 }),
    goblin: hero('goblin', 'quai', 'warrior', { hp: 1600, atk: 260, def: 80 }, { monster: true }),
    archer: hero('archer', 'quai', 'mage', { hp: 1100, atk: 300, def: 60 }, { monster: true }),
    boss: hero('boss', 'quai', 'tank', { hp: 3500, atk: 380, def: 200, spd: 90 }, {
      monster: true,
      phases: [
        { hpBelow: 0.75, name: 'Pha 1', line: 'Mới khởi động thôi', basic: skill('boss_b1', [{ kind: 'damage', target: 'frontRow', mult: 1 }]), bonus: [{ stat: 'atk', value: 0.2 }] },
        { hpBelow: 0.5, name: 'Pha 2', ultimate: skill('boss_u2', [{ kind: 'damage', target: 'allEnemies', mult: 1.5 }]), rage: 100 },
        { hpBelow: 0.25, name: 'Nổi điên', basic: skill('boss_b3', [{ kind: 'damage', target: 'front', mult: 1.6 }]), bonus: [{ stat: 'spd', value: 0.5 }, { stat: 'hp', value: 0.05 }] }
      ]
    })
  },
  factions: {
    x: { id: 'x', name: 'Phe X', color: '#ff0000', beats: 'y' },
    y: { id: 'y', name: 'Phe Y', color: '#00ff00', beats: 'x' },
    quai: { id: 'quai', name: 'Quái', color: '#888888', beats: 'none' }
  },
  formations: [{ id: 'truong_xa', name: 'Trường Xà Trận', sub: '', shapes: [[0, 1, 2]], bonus: [{ stat: 'spd', value: 0.1 }] }],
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

const team = (level: number): UnitInput[] => [
  { heroId: 'war', level, cell: 0 }, { heroId: 'tank', level, cell: 1 }, { heroId: 'mage', level, cell: 7 }, { heroId: 'heal', level, cell: 8 }
];

/** 10 sóng cách nhau 5 giây, mỗi sóng 2 quái (sóng lẻ có cung thủ), cột xoay vòng. */
const tenWaves = (level: number): Wave[] => Array.from({ length: 10 }, (_, i) => ({
  at: i * 5,
  units: [
    { heroId: 'goblin', level, cell: i % 3 },
    { heroId: i % 2 ? 'archer' : 'goblin', level, cell: 6 + ((i + 1) % 3) }
  ]
}));

type Impact = Extract<SimEvent, { t: 'impact' }>;
const impacts = (log: BattleLog) => log.events.filter((e): e is Impact => e.t === 'impact');
/** Số đòn trúng (damage) từ actor thỏa from lên target thỏa to. */
const damageHits = (log: BattleLog, from: (uid: string) => boolean, to: (uid: string) => boolean) =>
  impacts(log).filter(e => from(e.actor)).flatMap(e => e.hits).filter(h => h.kind === 'damage' && to(h.target)).length;

describe('Chế độ defense: Giữ Cổng', () => {
  const winInput: BattleInput = { seed: 7, mode: 'defense', gate: { hp: 20000 }, waves: tenWaves(1), left: { units: team(20) }, right: { units: [] } };

  it('Cổng là đơn vị bất động của phe trái ở mép dưới giữa sân', () => {
    const b = new Battle(winInput, content);
    const gate = b.units.find(u => u.gate)!;
    expect(gate.side).toBe(0);
    expect([gate.x, gate.y]).toEqual([GATE_POS.x, GATE_POS.y]);
    expect(gate.maxHp).toBe(20000);
    expect(gate.rage).toBe(0);
    const snap = b.snaps.find(s => s.uid === gate.uid)!;
    expect(snap).toMatchObject({ spawn: 'gate', side: 0, cell: GATE_CELL, maxHp: 20000 });
    // Không ghi gate thì dùng máu mặc định.
    const plain = new Battle({ ...winInput, gate: undefined }, content);
    expect(plain.units.find(u => u.gate)!.maxHp).toBe(DEFAULT_GATE_HP);
  });

  it('10 sóng: phát wave rồi sinh quái ở mép trên đúng cột, thắng khi hết sóng mà Cổng còn', () => {
    const log = simulateBattle(winInput, content);
    expect(log.mode).toBe('defense');
    expect(log.winner).toBe(0);
    const waves = log.events.filter((e): e is Extract<SimEvent, { t: 'wave' }> => e.t === 'wave');
    expect(waves.map(w => w.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(waves.every(w => w.total === 10)).toBe(true);
    waves.forEach((w, i) => expect(w.time).toBeGreaterThanOrEqual(i * 5));
    // Mỗi sự kiện wave theo sau là 2 spawn quái, cột theo cell % 3, ở nửa trên sân.
    for (const w of waves) {
      const at = log.events.indexOf(w);
      const spawns = log.events.slice(at + 1, at + 3) as Array<Extract<SimEvent, { t: 'spawn' }>>;
      expect(spawns.map(s => s.t)).toEqual(['spawn', 'spawn']);
      const def = tenWaves(1)[w.index - 1]!;
      expect(spawns.map(s => s.unit.heroId)).toEqual(def.units.map(u => u.heroId));
      for (const [k, s] of spawns.entries()) {
        expect(s.unit.spawn).toBe('wave');
        expect(s.unit.side).toBe(1);
        expect(s.x).toBe([190, 360, 530][def.units[k]!.cell % 3]);
        expect(s.y).toBeLessThan(400);
      }
    }
    expect(log.units.filter(u => u.spawn === 'wave')).toHaveLength(20);
    expect(log.score).toEqual({ gateHp: log.finalHp.Lg1, gateMaxHp: 20000, wavesCleared: 10, wavesTotal: 10 });
    expect(log.finalHp.Lg1).toBeGreaterThan(0);
    expect(log.events.at(-1)).toMatchObject({ t: 'end', winner: 0 });
    // Tất định.
    expect(simulateBattle(winInput, content)).toEqual(log);
  });

  it('quái không bị chặn đi thẳng tới Cổng: Cổng vỡ là thua dù tướng ta còn sống', () => {
    const input: BattleInput = {
      seed: 7, mode: 'defense', gate: { hp: 4000 }, waves: tenWaves(10),
      left: { units: [{ heroId: 'wall', level: 1, cell: 6 }] }, right: { units: [] }
    };
    const log = simulateBattle(input, content);
    expect(log.winner).toBe(1);
    expect(log.finalHp.Lg1).toBe(0);
    expect(log.finalHp.L6).toBeGreaterThan(0);
    expect(log.duration).toBeLessThan(90);
    expect(damageHits(log, a => a.startsWith('Rw'), t => t === 'Lg1')).toBeGreaterThan(0);
    expect(log.score).toMatchObject({ gateHp: 0, gateMaxHp: 4000, wavesTotal: 10 });
    expect(log.score!.wavesCleared).toBeLessThan(10);
  });

  it('đỡ đòn đứng chặn đường thì quái đánh nó thay vì Cổng; hết giờ là thua', () => {
    const input: BattleInput = {
      seed: 3, mode: 'defense', maxTime: 20, gate: { hp: 5000 },
      waves: [{ at: 0, units: [{ heroId: 'goblin', level: 1, cell: 1 }] }],
      left: { units: [{ heroId: 'bulwark', level: 1, cell: 1 }] }, right: { units: [] }
    };
    const log = simulateBattle(input, content);
    expect(log.duration).toBe(20);
    expect(log.winner).toBe(1);
    expect(log.finalHp.Lg1).toBe(5000);
    expect(damageHits(log, a => a.startsWith('Rw'), t => t === 'L1')).toBeGreaterThan(0);
    expect(damageHits(log, a => a.startsWith('Rw'), t => t === 'Lg1')).toBe(0);
    expect(log.score).toMatchObject({ gateHp: 5000, wavesCleared: 0, wavesTotal: 1 });
  });

  it('quái được ghi bonus (độ khó) và sóng xếp theo at dù đầu vào lộn xộn', () => {
    const input: BattleInput = {
      seed: 1, mode: 'defense', maxTime: 3,
      waves: [
        { at: 2, units: [{ heroId: 'goblin', level: 1, cell: 2, bonus: [{ stat: 'hp', value: 1 }] }] },
        { at: 1, units: [{ heroId: 'goblin', level: 1, cell: 0 }] }
      ],
      left: { units: [{ heroId: 'wall', level: 1, cell: 6 }] }, right: { units: [] }
    };
    const log = simulateBattle(input, content);
    const spawns = log.events.filter((e): e is Extract<SimEvent, { t: 'spawn' }> => e.t === 'spawn' && e.unit.spawn === 'wave');
    expect(spawns.map(s => s.unit.cell)).toEqual([0, 2]);
    const [plain, strong] = spawns.map(s => s.unit);
    // Máu gốc làm tròn trước khi nhân HP_SCALE nên lệch được 1, 2 đơn vị.
    expect(Math.abs(strong!.maxHp - plain!.maxHp * 2)).toBeLessThanOrEqual(2);
    expect(log.units.find(u => u.uid === strong!.uid)!.maxHp).toBe(strong!.maxHp);
  });

  it('hoãn sóng: đơn vị trên sân cộng sóng mới không vượt FIELD_UNIT_CAP, sóng chờ tới khi đủ chỗ, tất định', () => {
    // 6 sóng 5 quái mỗi giây, phe ta là tường máu trâu gần như không đánh: không hoãn thì sân lên 30 quái.
    const waves: Wave[] = Array.from({ length: 6 }, (_, i) => ({
      at: i, units: [0, 1, 2, 3, 4].map(c => ({ heroId: 'goblin', level: 1, cell: c }))
    }));
    const input: BattleInput = {
      seed: 5, mode: 'defense', maxTime: 40, gate: { hp: 1e9 }, waves,
      left: { units: [{ heroId: 'bulwark', level: 1, cell: 1 }, { heroId: 'mage', level: 30, cell: 7 }] }, right: { units: [] }
    };
    const b = new Battle(input, content);
    let peak = 0;
    while (!b.done) {
      b.step();
      const all = b.units.filter(u => u.alive && !u.gate).length;
      peak = Math.max(peak, all);
    }
    expect(peak).toBeLessThanOrEqual(FIELD_UNIT_CAP);
    const log = b.result();
    const ev = log.events.filter((e): e is Extract<SimEvent, { t: 'wave' }> => e.t === 'wave');
    // Phe ta 2 người: ba sóng đầu sinh đúng giờ (2 + 10 + 5 = 17), sóng 4 (2 + 15 + 5 > 18) phải chờ.
    ev.slice(0, 3).forEach((w, i) => expect(w.time).toBeLessThanOrEqual(i + 0.2));
    expect(ev.length).toBeGreaterThanOrEqual(4);
    expect(ev[3]!.time).toBeGreaterThan(3.2);
    expect(JSON.stringify(simulateBattle(input, content))).toBe(JSON.stringify(log));
  });

  it('không ghi maxTime thì trận kéo tới sóng cuối cộng 40 giây, ít nhất 90', () => {
    const late = (at: number): Wave => ({ at, units: [{ heroId: 'goblin', level: 1, cell: 0 }] });
    expect(new Battle({ ...winInput, waves: [late(0), late(80)] }, content).maxTime).toBe(120);
    expect(new Battle({ ...winInput, waves: [late(0), late(10)] }, content).maxTime).toBe(90);
    expect(new Battle({ ...winInput, maxTime: 30 }, content).maxTime).toBe(30);
  });
});

describe('Chế độ boss: pha và điểm sát thương', () => {
  const bossInput = (level: number): BattleInput => ({
    seed: 3, mode: 'boss', left: { units: team(level) }, right: { units: [{ heroId: 'boss', level: 10, cell: 4, boss: true }] }
  });

  it('trận 60 giây, qua 3 pha đúng thứ tự, chiêu đổi theo pha', () => {
    const b = new Battle(bossInput(10), content);
    expect(b.maxTime).toBe(60);
    b.runToEnd();
    const log = b.result();
    expect(log.duration).toBeLessThanOrEqual(60);
    const phases = log.events.filter((e): e is Extract<SimEvent, { t: 'phase' }> => e.t === 'phase');
    expect(phases.map(p => [p.unit, p.phase, p.name])).toEqual([['R4', 1, 'Pha 1'], ['R4', 2, 'Pha 2'], ['R4', 3, 'Nổi điên']]);
    expect(phases[0]!.line).toBe('Mới khởi động thôi');
    expect(phases[0]!.time).toBeLessThan(phases[1]!.time);
    expect(phases[1]!.time).toBeLessThan(phases[2]!.time);
    // Chiêu của boss theo từng khoảng thời gian.
    const bossAttacks = log.events.filter((e): e is Extract<SimEvent, { t: 'attack' }> => e.t === 'attack' && e.actor === 'R4');
    const [t1, t2, t3] = phases.map(p => p.time) as [number, number, number];
    const basicIn = (a: number, z: number) => new Set(bossAttacks.filter(e => !e.ult && e.time > a && e.time <= z).map(e => e.skill));
    expect([...basicIn(0, t1)]).toEqual(['boss_b']);
    expect([...basicIn(t1, t3)]).toEqual(['boss_b1']);
    for (const s of basicIn(t3, 99)) expect(s).toBe('boss_b3');
    for (const e of bossAttacks.filter(x => x.ult)) expect(e.skill).toBe(e.time >= t2 ? 'boss_u2' : 'boss_u');
    // Pha 2 cộng 100 nộ nên boss tung boss_u2 ngay sau khi vào pha.
    expect(bossAttacks.some(e => e.ult && e.skill === 'boss_u2')).toBe(true);
    const boss = b.units.find(u => u.uid === 'R4')!;
    expect(boss.phase).toBe(3);
    expect([boss.skills.basic.id, boss.skills.ultimate!.id]).toEqual(['boss_b3', 'boss_u2']);
  });

  it('một đòn tụt qua nhiều mốc: vào pha sâu nhất, đủ sự kiện, bonus cộng dồn; hồi máu không lùi pha', () => {
    const b = new Battle(bossInput(10), content);
    const boss = b.units.find(u => u.uid === 'R4')!;
    const atk = boss.base.atk, spd = boss.base.spd;
    boss.rage = 0;
    boss.hp = Math.round(boss.maxHp * 0.1);
    const hits: Hit[] = [];
    checkPhase(b, boss, hits);
    const phases = b.events.filter((e): e is Extract<SimEvent, { t: 'phase' }> => e.t === 'phase');
    expect(phases.map(p => p.phase)).toEqual([1, 2, 3]);
    expect(new Set(phases.map(p => p.time)).size).toBe(1);
    expect(boss.phase).toBe(3);
    expect([boss.skills.basic.id, boss.skills.ultimate!.id]).toEqual(['boss_b3', 'boss_u2']);
    expect(boss.base.atk).toBe(Math.round(atk * 1.2));
    expect(boss.base.spd).toBeCloseTo(spd * 1.5);
    expect(boss.rage).toBe(100);
    const heal = Math.round(boss.maxHp * 0.05);
    expect(hits).toEqual([
      { target: 'R4', kind: 'rage', value: 100, rage: 100 },
      { target: 'R4', kind: 'heal', amount: heal, hp: Math.round(boss.maxHp * 0.1) + heal }
    ]);
    boss.hp = boss.maxHp;
    checkPhase(b, boss, []);
    expect(b.events.filter(e => e.t === 'phase')).toHaveLength(3);
    expect(boss.phase).toBe(3);
  });

  it('bossDamage là sát thương thật phe trái gây lên boss', () => {
    // Boss sống tới hết giờ: bằng tổng đòn trúng boss của phe trái.
    const alive = simulateBattle(bossInput(4), content);
    expect(alive.mode).toBe('boss');
    expect(alive.finalHp.R4).toBeGreaterThan(0);
    expect(alive.duration).toBe(60);
    const sum = impacts(alive).filter(e => e.actor.startsWith('L')).flatMap(e => e.hits)
      .reduce((s, h) => s + (h.kind === 'damage' && h.target === 'R4' ? h.amount : 0), 0);
    expect(sum).toBeGreaterThan(0);
    expect(alive.score).toEqual({ bossDamage: sum });
    // Boss gục: đòn kết liễu chỉ tính tới hết máu, nên điểm bằng máu tối đa (boss không hồi máu).
    const dead = simulateBattle({ seed: 2, mode: 'boss', left: { units: team(20) }, right: { units: [{ heroId: 'goblin', level: 1, cell: 4, boss: true }] } }, content);
    expect(dead.winner).toBe(0);
    expect(dead.score).toEqual({ bossDamage: dead.units.find(u => u.uid === 'R4')!.maxHp });
  });
});

describe('Luật biến đổi (modifiers)', () => {
  const base: BattleInput = {
    seed: 5,
    left: { units: [{ heroId: 'tank', level: 5, cell: 1 }, { heroId: 'war', level: 5, cell: 0 }, { heroId: 'heal', level: 5, cell: 7 }] },
    right: { units: [{ heroId: 'war', level: 5, cell: 1 }, { heroId: 'mage', level: 5, cell: 4 }, { heroId: 'goblin', level: 5, cell: 0 }] }
  };
  const plain = simulateBattle(base, content);
  const heals = (log: BattleLog) => impacts(log).flatMap(e => e.hits).filter(h => h.kind === 'heal').length;

  it('trận không có modifier không ghi mode, score', () => {
    expect(plain.mode).toBeUndefined();
    expect(plain.score).toBeUndefined();
  });

  it('stat: cộng chỉ số đúng phe, đổi kết quả', () => {
    const input: BattleInput = { ...base, modifiers: [{ kind: 'stat', side: 1, stat: 'spd', value: 0.3 }] };
    const b = new Battle(input, content);
    const r = b.units.find(u => u.uid === 'R1')!, l = b.units.find(u => u.uid === 'L1')!;
    expect(b.stat(r, 'spd')).toBeCloseTo(r.base.spd * 1.3);
    expect(b.stat(l, 'spd')).toBeCloseTo(l.base.spd);
    expect(simulateBattle(input, content).events).not.toEqual(plain.events);
  });

  it('stat hp: máu tối đa phe đó nhân lên từ đầu trận, snap khớp', () => {
    const log = simulateBattle({ ...base, modifiers: [{ kind: 'stat', side: 1, stat: 'hp', value: 0.5 }] }, content);
    for (const u of log.units) {
      const before = plain.units.find(p => p.uid === u.uid)!.maxHp;
      expect(u.maxHp).toBe(u.side === 1 ? Math.round(before * 1.5) : before);
    }
    expect(log.finalHp).not.toEqual(plain.finalHp);
  });

  it('noHeal: không hồi máu từ chiêu, hồi máu định kỳ của nội tại cũng dừng', () => {
    expect(heals(plain)).toBeGreaterThan(0);
    const log = simulateBattle({ ...base, modifiers: [{ kind: 'noHeal' }] }, content);
    expect(heals(log)).toBe(0);
    expect(log.finalHp).not.toEqual(plain.finalHp);
    const withRegen: BattleInput = { ...base, left: { units: [{ heroId: 'regen', level: 5, cell: 1 }, { heroId: 'war', level: 5, cell: 0 }] } };
    expect(simulateBattle(withRegen, content).events.some(e => e.t === 'regen')).toBe(true);
    expect(simulateBattle({ ...withRegen, modifiers: [{ kind: 'noHeal' }] }, content).events.some(e => e.t === 'regen')).toBe(false);
  });

  it('ragePulse: mỗi every giây phe đó được nộ, phát pulse', () => {
    const log = simulateBattle({ ...base, modifiers: [{ kind: 'ragePulse', side: 1, every: 10, value: 10 }] }, content);
    const pulses = log.events.filter((e): e is Extract<SimEvent, { t: 'pulse' }> => e.t === 'pulse');
    expect(pulses.length).toBeGreaterThan(0);
    expect(pulses.length).toBe(Math.floor(log.duration / 10 + 1e-9));
    pulses.forEach((p, i) => {
      expect(p.time).toBeCloseTo((i + 1) * 10);
      expect(p.source).toBe('ragePulse');
      expect(p.hits.length).toBeGreaterThan(0);
      for (const h of p.hits) expect(h).toMatchObject({ kind: 'rage', value: 10 });
      expect(p.hits.every(h => h.target.startsWith('R'))).toBe(true);
    });
    expect(log.events).not.toEqual(plain.events);
  });

  it('slowZone: ai đứng trong vùng bị giảm tốc, cả hai phe, đổi kết quả', () => {
    const input: BattleInput = { ...base, modifiers: [{ kind: 'slowZone', x: 360, y: 640, r: 260, pct: 0.4 }] };
    const b = new Battle(input, content);
    const inside = b.units.find(u => u.uid === 'R4')!;     // 360, 430: cách tâm 210
    const outside = b.units.find(u => u.uid === 'L7')!;    // 360, 1050: cách tâm 410
    expect(b.stat(inside, 'spd')).toBeCloseTo(inside.base.spd * 0.6);
    expect(b.stat(outside, 'spd')).toBeCloseTo(outside.base.spd);
    outside.y = 700;
    expect(b.stat(outside, 'spd')).toBeCloseTo(outside.base.spd * 0.6);
    expect(simulateBattle(input, content).events).not.toEqual(plain.events);
  });
});

describe('Luật đội hình (checkLineup)', () => {
  const lineup: UnitInput[] = [
    { heroId: 'tank', level: 1, cell: 0 }, { heroId: 'war', level: 1, cell: 1 }, { heroId: 'mage', level: 1, cell: 2 }, { heroId: 'heal', level: 1, cell: 4 }
  ];

  it('đội hợp lệ thì không có lỗi', () => {
    expect(checkLineup(lineup, [], content)).toEqual([]);
    expect(checkLineup(lineup, [
      { kind: 'requireFormation', id: 'truong_xa' }, { kind: 'banRole', role: 'assassin' }, { kind: 'banFaction', faction: 'quai' }, { kind: 'maxHeroes', n: 4 }
    ], content)).toEqual([]);
  });

  it('requireFormation', () => {
    const off = lineup.map(u => (u.cell === 2 ? { ...u, cell: 5 } : u));
    expect(checkLineup(off, [{ kind: 'requireFormation', id: 'truong_xa' }], content)).toEqual(['Phải xếp đúng Trường Xà Trận.']);
  });

  it('banRole', () => {
    expect(checkLineup(lineup, [{ kind: 'banRole', role: 'healer' }], content)).toEqual(['Không được dùng tướng hồi máu: heal.']);
  });

  it('banFaction', () => {
    expect(checkLineup(lineup, [{ kind: 'banFaction', faction: 'y' }], content)).toEqual(['Không được dùng tướng phe Phe Y: mage, heal.']);
  });

  it('maxHeroes', () => {
    expect(checkLineup(lineup, [{ kind: 'maxHeroes', n: 3 }], content)).toEqual(['Chỉ được xếp tối đa 3 tướng, đội đang có 4.']);
  });

  it('onlyFaction', () => {
    expect(checkLineup(lineup, [{ kind: 'onlyFaction', faction: 'x' }], content)).toEqual(['Chỉ được dùng tướng phe Phe X, cần bỏ ra: mage, heal.']);
    expect(checkLineup(lineup.slice(0, 2), [{ kind: 'onlyFaction', faction: 'x' }], content)).toEqual([]);
  });

  it('nhiều luật vi phạm thì mỗi luật một câu, theo thứ tự luật', () => {
    const errs = checkLineup(lineup, [{ kind: 'maxHeroes', n: 2 }, { kind: 'banRole', role: 'tank' }], content);
    expect(errs).toHaveLength(2);
    expect(errs[0]).toContain('tối đa 2');
    expect(errs[1]).toContain('đỡ đòn: tank');
  });
});
