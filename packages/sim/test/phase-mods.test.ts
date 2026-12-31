// Luật đổi giữa trận: BossPhase.modifiers có duration, clearModifiers,
// HeroDef.startModifiers và startPhase; sự kiện rules cho client. Content tự dựng như modifiers-more.test.ts.
import { describe, expect, it } from 'vitest';
import { Battle, hashSeed, simulateBattle } from '../src';
import type { BattleInput, BattleLog, BossPhase, Content, Effect, HeroDef, Modifier, PhaseModifier, SimEvent, SkillDef } from '../src';
import { ultLocked, ultPowerMult } from '../src/battle/modifiers';

const skill = (id: string, effects: Effect[]): SkillDef => ({ id, name: id, vfx: 'melee', color: '#ffffff', effects });
const hero = (id: string, faction: string, role: HeroDef['role'], base: Partial<HeroDef['base']>, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction, role, rarity: 'SR', tint: '#ffffff', quote: '',
  base: { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0.05, rageGain: 1, ...base },
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'frontRow', mult: 2 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const heroes: Record<string, HeroDef> = {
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
  rock: hero('rock', 'y', 'tank', { hp: 30000, atk: 120, def: 400, spd: 95 }),
  // Boss pha kiểu cũ (không luật): vân tay phải giữ nguyên.
  boss: hero('boss', 'quai', 'tank', { hp: 9000, atk: 380, def: 200, spd: 90 }, {
    monster: true,
    phases: [
      { hpBelow: 0.75, name: 'Pha 1', line: 'Mới khởi động thôi', bonus: [{ stat: 'atk', value: 0.2 }] },
      { hpBelow: 0.5, name: 'Pha 2', ultimate: skill('boss_u2', [{ kind: 'damage', target: 'allEnemies', mult: 1.5 }]), rage: 100 },
      { hpBelow: 0.25, name: 'Nổi điên', bonus: [{ stat: 'spd', value: 0.5 }, { stat: 'hp', value: 0.05 }] }
    ]
  })
};

const contentOf = (extra: Record<string, HeroDef> = {}): Content => ({
  heroes: { ...heroes, ...extra },
  factions: {
    x: { id: 'x', name: 'Phe X', color: '#ff0000', beats: 'none' },
    y: { id: 'y', name: 'Phe Y', color: '#00ff00', beats: 'none' },
    quai: { id: 'quai', name: 'Quái', color: '#888888', beats: 'none' }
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
});
const content = contentOf();

const base: BattleInput = {
  seed: 5,
  left: { units: [{ heroId: 'tank', level: 5, cell: 1 }, { heroId: 'war', level: 5, cell: 0 }, { heroId: 'heal', level: 5, cell: 7 }] },
  right: { units: [{ heroId: 'war', level: 5, cell: 1 }, { heroId: 'mage', level: 5, cell: 4 }, { heroId: 'tank', level: 5, cell: 0 }] }
};
const long: BattleInput = {
  seed: 9,
  maxTime: 90,
  left: { units: [{ heroId: 'rock', level: 5, cell: 1 }, { heroId: 'regen', level: 5, cell: 4 }, { heroId: 'mage', level: 5, cell: 7 }] },
  right: { units: [{ heroId: 'rock', level: 5, cell: 1 }, { heroId: 'war', level: 5, cell: 2 }, { heroId: 'heal', level: 5, cell: 4 }] }
};
const bossFight = (seed: number): BattleInput => ({
  seed, mode: 'boss',
  left: { units: [{ heroId: 'tank', level: 8, cell: 1 }, { heroId: 'war', level: 8, cell: 0 }, { heroId: 'mage', level: 8, cell: 6 }, { heroId: 'heal', level: 8, cell: 8 }] },
  right: { units: [{ heroId: 'boss', level: 8, cell: 4, boss: true }] }
});

/** Mỗi loại luật một mẫu (đủ 10 loại) để soi trận cũ và luật thêm giữa trận. */
const SAMPLE: Record<Modifier['kind'], Modifier> = {
  stat: { kind: 'stat', side: 1, stat: 'atk', value: 0.3 },
  noHeal: { kind: 'noHeal' },
  ragePulse: { kind: 'ragePulse', side: 0, every: 3, value: 20 },
  slowZone: { kind: 'slowZone', x: 360, y: 640, r: 200, pct: 0.4 },
  rowSlow: { kind: 'rowSlow', side: 0, row: 0, pct: 0.3 },
  ultPower: { kind: 'ultPower', side: 0, pct: -0.5 },
  thorns: { kind: 'thorns', side: 1, pct: 0.3 },
  escalate: { kind: 'escalate', side: 1, every: 4, stat: 'atk', value: 0.1 },
  hazard: { kind: 'hazard', every: 3, pct: 0.04 },
  ultLock: { kind: 'ultLock', side: 0, until: 8 }
};
const KINDS = Object.keys(SAMPLE) as Modifier['kind'][];

const print = (log: BattleLog) => JSON.stringify([log.winner, log.duration, log.finalHp, log.finalRage, log.damageDealt, log.events.filter(e => e.t !== 'proc'), log.units]);

describe('Trận không có pha đổi luật giữ nguyên kết quả', () => {
  it('vân tay trận luật gốc (đủ 10 loại, gộp) và boss pha kiểu cũ', () => {
    const parts: string[] = [];
    for (const k of KINDS) {
      parts.push(print(simulateBattle({ ...base, modifiers: [SAMPLE[k]] }, content)));
      parts.push(print(simulateBattle({ ...long, modifiers: [SAMPLE[k]] }, content)));
    }
    parts.push(print(simulateBattle({ ...long, modifiers: KINDS.map(k => SAMPLE[k]) }, content)));
    parts.push(print(simulateBattle(base, content)));
    for (const seed of [1, 2, 3]) parts.push(print(simulateBattle(bossFight(seed), content)));
    parts.push(print(simulateBattle({ ...bossFight(4), modifiers: [SAMPLE.hazard, SAMPLE.noHeal, SAMPLE.escalate] }, content)));
    // Chụp lại (SIM_VERSION 2): Math.hypot đổi sang Math.sqrt nên vị trí lệch cỡ sai số làm tròn.
    expect(hashSeed(...parts)).toBe(908601846);
    // Các trận boss trong vân tay đi qua pha thật (lưới an toàn có nghĩa).
    expect(phasesOf(simulateBattle(bossFight(1), content).events).length).toBeGreaterThan(0);
  });
});

// Luật đổi giữa trận

type Rules = Extract<SimEvent, { t: 'rules' }>;
type Phase = Extract<SimEvent, { t: 'phase' }>;
function rulesOf(events: readonly SimEvent[]) { return events.filter((e): e is Rules => e.t === 'rules'); }
function phasesOf(events: readonly SimEvent[]) { return events.filter((e): e is Phase => e.t === 'phase'); }
const unit = (b: Battle, uid: string) => b.units.find(u => u.uid === uid)!;
const kinds = (b: Battle) => b.mods.map(x => x.m.kind);
/** Chạy tới khi pred đúng (hoặc hết trận). */
const runUntil = (b: Battle, pred: (b: Battle) => boolean) => { while (!b.done && !pred(b)) b.step(); };

/** Boss kiểu Bản Cập Nhật 2, máu trâu để trận đi qua đủ 4 pha. */
const PHASES: BossPhase[] = [
  { hpBelow: 0.75, name: 'Bản Vá 2.1', modifiers: [{ kind: 'ultPower', side: 0, pct: -0.25, duration: 12 }] },
  { hpBelow: 0.5, name: 'Bản Vá 2.2', modifiers: [{ kind: 'hazard', every: 3, pct: 0.02 }, { kind: 'escalate', side: 1, every: 4, stat: 'atk', value: 0.04 }] },
  { hpBelow: 0.25, name: 'Bản Vá 2.3', clearModifiers: true, modifiers: [{ kind: 'noHeal', duration: 8 }] }
];
const bcn = hero('bcn', 'quai', 'tank', { hp: 9000, atk: 300, def: 200, spd: 90 }, {
  monster: true,
  startModifiers: [{ kind: 'ultLock', side: 0, until: 6 }],
  startPhase: { name: 'Đang Tải 99%', line: 'Vui lòng không tắt máy' },
  phases: PHASES
});
const c2 = contentOf({ bcn });
const bcnFight = (seed: number, modifiers?: Modifier[]): BattleInput => ({
  seed, mode: 'boss', maxTime: 120,
  left: { units: [{ heroId: 'tank', level: 10, cell: 1 }, { heroId: 'war', level: 10, cell: 0 }, { heroId: 'mage', level: 10, cell: 6 }, { heroId: 'heal', level: 10, cell: 8 }] },
  right: { units: [{ heroId: 'bcn', level: 10, cell: 4, boss: true }] },
  ...(modifiers ? { modifiers } : {})
});

describe('Pha đổi luật (Bản Cập Nhật 2 thử)', () => {
  const log = simulateBattle(bcnFight(3), c2);
  const rules = rulesOf(log.events);
  const phases = phasesOf(log.events);

  it('trận đi qua pha mở màn và đủ 3 pha', () => {
    expect(phases.map(p => p.phase)).toEqual([0, 1, 2, 3]);
    expect(phases[0]).toMatchObject({ unit: 'R4', name: 'Đang Tải 99%', line: 'Vui lòng không tắt máy', time: 0.05 });
  });

  it('startModifiers áp từ giây 0, báo ở bước đầu (rules start ngay)', () => {
    const b = new Battle(bcnFight(3), c2);
    expect(kinds(b)).toEqual(['ultLock']);
    expect(b.mods[0]!.m).toEqual({ kind: 'ultLock', side: 0, until: 6 });
    const first = b.step();
    const i = first.findIndex(e => e.t === 'phase');
    expect(first[i + 1]).toEqual({ t: 'rules', time: 0.05, reason: 'start', unit: 'R4', add: [{ id: 1, mod: { kind: 'ultLock', side: 0, until: 6 }, until: 6 }] });
    // Không ai phe ta tung tuyệt kỹ trước giây 6 dù nộ đầy.
    for (const u of b.units) if (u.side === 0) u.rage = 100;
    runUntil(b, x => x.time >= 5.95);
    expect(b.events.some(e => e.t === 'attack' && e.ult && e.actor.startsWith('L'))).toBe(false);
  });

  it('luật hết hạn đúng giây và báo expire', () => {
    const lock = rules.find(r => r.reason === 'expire' && r.remove?.includes(1))!;
    expect(lock.time).toBeCloseTo(6, 6);
    const p1 = rules.find(r => r.reason === 'phase' && r.add?.[0]?.mod.kind === 'ultPower')!;
    const id = p1.add![0]!.id;
    expect(p1.add![0]!.until).toBeCloseTo(p1.time + 12, 6);
    const exp = rules.find(r => r.reason === 'expire' && r.remove?.includes(id));
    // Pha 3 có thể tới trước khi hết 12 giây: khi đó luật bị gỡ ở pha 3, không còn expire.
    const p3 = rules.find(r => r.reason === 'phase' && r.remove?.includes(id));
    expect(!!exp !== !!p3).toBe(true);
    if (exp) expect(exp.time).toBeCloseTo(p1.time + 12, 6);
  });

  it('rules phase đi ngay sau phase cùng thời điểm, đúng luật từng pha', () => {
    for (const n of [1, 2, 3]) {
      const i = log.events.findIndex(e => e.t === 'phase' && e.phase === n);
      const r = log.events[i + 1] as Rules;
      expect(r.t).toBe('rules');
      expect(r.reason).toBe('phase');
      expect(r.time).toBe(log.events[i]!.time);
      expect(r.add!.map(a => a.mod.kind)).toEqual(PHASES[n - 1]!.modifiers!.map(m => m.kind));
      // duration không lọt vào mod gửi client.
      for (const a of r.add!) expect('duration' in a.mod).toBe(false);
    }
  });

  it('clearModifiers gỡ mọi luật boss đã thêm còn chạy, không gỡ luật gốc; luật cũ thôi tác dụng', () => {
    const base0: Modifier = { kind: 'stat', side: 1, stat: 'def', value: 0.1 };
    const b = new Battle(bcnFight(3, [base0]), c2);
    runUntil(b, x => unit(x, 'R4').phase >= 2);
    expect(kinds(b)).toEqual(expect.arrayContaining(['stat', 'hazard', 'escalate']));
    runUntil(b, x => x.events.some(e => e.t === 'pulse' && e.source === 'escalate'));
    expect(unit(b, 'R4').mem['mod.esc.atk']).toBeGreaterThan(0);
    const live = b.mods.filter(x => x.owner).map(x => x.id);
    runUntil(b, x => unit(x, 'R4').phase >= 3);
    const r = rulesOf(b.events).at(-1)!;
    expect(r.reason).toBe('phase');
    expect([...r.remove!].sort()).toEqual([...live].sort());
    expect(kinds(b)).toEqual(['stat', 'noHeal']);
    expect(b.mods[0]!.m).toBe(base0);
    // Lạm phát trả lại phần đã cộng dồn; Sân Độc thôi nhịp.
    expect(unit(b, 'R4').mem['mod.esc.atk']).toBeUndefined();
    const t3 = b.time;
    runUntil(b, x => x.time >= t3 + 7);
    expect(b.events.some(e => e.t === 'pulse' && (e.source === 'hazard' || e.source === 'escalate') && e.time > t3)).toBe(false);
    if (!b.done) {
      expect(b.mem['mod.noHeal']).toBe(1);
      expect(b.nextRegen).toBe(Infinity);
    }
    runUntil(b, x => x.time >= t3 + 8.05);
    if (!b.done) {
      expect(b.mem['mod.noHeal']).toBeUndefined();
      expect(b.nextRegen % 4).toBe(0);
      expect(b.nextRegen).toBeGreaterThan(t3 + 8);
    }
  });

  it('tất định: cùng seed cùng kết quả, seed khác chạy được', () => {
    expect(print(simulateBattle(bcnFight(3), c2))).toBe(print(log));
    for (const s of [1, 2, 7, 11]) {
      const a = simulateBattle(bcnFight(s), c2);
      expect(print(a)).toBe(print(simulateBattle(bcnFight(s), c2)));
      expect(rulesOf(a.events).length).toBeGreaterThan(0);
    }
  });

  it('trận không có luật boss không phát rules', () => {
    for (const k of KINDS) expect(rulesOf(simulateBattle({ ...long, modifiers: [SAMPLE[k]] }, content).events)).toEqual([]);
    expect(rulesOf(simulateBattle(bossFight(1), content).events)).toEqual([]);
  });
});

/** Boss vào pha ngay đòn đầu (hpBelow 0.999), pha thêm các luật mods. */
function earlyBoss(mods: PhaseModifier[]): Content {
  const h = hero('early', 'quai', 'tank', { hp: 20000, atk: 250, def: 250, spd: 90 }, { monster: true, phases: [{ hpBelow: 0.999, modifiers: mods }] });
  return contentOf({ early: h });
}
const earlyFight: BattleInput = {
  seed: 4, mode: 'boss', maxTime: 90,
  left: { units: [{ heroId: 'tank', level: 6, cell: 0 }, { heroId: 'war', level: 6, cell: 2 }, { heroId: 'regen', level: 6, cell: 4 }, { heroId: 'mage', level: 6, cell: 7 }] },
  right: { units: [{ heroId: 'early', level: 6, cell: 4, boss: true }] }
};
/** Dựng trận, chạy tới lúc pha thêm luật; trả trận và giây vào pha. */
function enter(mods: PhaseModifier[]) {
  const b = new Battle(earlyFight, earlyBoss(mods));
  runUntil(b, x => rulesOf(x.events).length > 0);
  return { b, t0: rulesOf(b.events)[0]!.time };
}

describe('Luật thêm giữa trận chạy như luật gốc (đủ 10 loại)', () => {
  const L = (b: Battle) => b.units.filter(u => u.side === 0 && u.alive);

  it('stat: cộng chỉ số phe side từ lúc vào pha', () => {
    const { b } = enter([SAMPLE.stat]);
    const boss = unit(b, 'R4');
    expect(b.stat(boss, 'atk')).toBeCloseTo(boss.base.atk * 1.3, 6);
  });

  it('stat hp: nâng máu tối đa giữ tỷ lệ, hết hạn trả lại', () => {
    const hpMod: PhaseModifier = { kind: 'stat', side: 0, stat: 'hp', value: 0.5, duration: 5 };
    const max0 = new Battle(earlyFight, earlyBoss([hpMod])).units.filter(u => u.side === 0).map(u => u.maxHp);
    const { b, t0 } = enter([hpMod]);
    b.units.filter(u => u.side === 0).forEach((u, i) => { if (u.alive) expect(u.maxHp).toBe(Math.round(max0[i]! * 1.5)); });
    runUntil(b, x => x.time >= t0 + 5);
    const exp = rulesOf(b.events).at(-1)!;
    expect(exp.reason).toBe('expire');
    expect(exp.time).toBeCloseTo(t0 + 5, 6);
    b.units.filter(u => u.side === 0).forEach((u, i) => { if (u.alive) expect(u.maxHp).toBe(max0[i]); });
  });

  it('noHeal: cấm hồi từ lúc vào pha', () => {
    const { b, t0 } = enter([SAMPLE.noHeal]);
    runUntil(b, x => x.time >= t0 + 20);
    expect(b.events.some(e => e.time > t0 && (e.t === 'regen' || (e.t === 'impact' && e.hits.some(h => h.kind === 'heal' && h.amount > 0))))).toBe(false);
  });

  it('ragePulse, escalate, hazard: nhịp đầu ở giây vào pha cộng every', () => {
    for (const k of ['ragePulse', 'escalate', 'hazard'] as const) {
      const m = SAMPLE[k] as Extract<Modifier, { every: number }>;
      const { b, t0 } = enter([m]);
      runUntil(b, x => x.time >= t0 + m.every * 2 + 0.05);
      const ps = b.events.filter(e => e.t === 'pulse' && e.source === k).map(e => e.time);
      expect(ps.length).toBeGreaterThanOrEqual(2);
      expect(ps[0]).toBeCloseTo(t0 + m.every, 6);
      expect(ps[1]).toBeCloseTo(t0 + m.every * 2, 6);
    }
  });

  it('slowZone, rowSlow: giảm tốc', () => {
    const { b } = enter([{ kind: 'slowZone', x: 360, y: 640, r: 5000, pct: 0.4 }]);
    const u = L(b)[0]!;
    expect(b.stat(u, 'spd')).toBeCloseTo(u.base.spd * 0.6, 6);
    const r = enter([SAMPLE.rowSlow]).b;
    const front = r.units.find(x => x.side === 0 && x.cell === 0)!;
    const back = r.units.find(x => x.side === 0 && x.cell === 7)!;
    expect(r.stat(front, 'spd')).toBeCloseTo(front.base.spd * 0.7, 6);
    expect(r.stat(back, 'spd')).toBeCloseTo(back.base.spd, 6);
  });

  it('ultPower: nhân tuyệt kỹ phe side', () => {
    const { b } = enter([SAMPLE.ultPower]);
    expect(ultPowerMult(b, L(b)[0]!)).toBeCloseTo(0.5, 9);
    expect(ultPowerMult(b, unit(b, 'R4'))).toBe(1);
  });

  it('thorns: phản đòn sau khi vào pha', () => {
    const { b, t0 } = enter([SAMPLE.thorns]);
    runUntil(b, x => x.time >= t0 + 5);
    expect(b.events.some(e => e.t === 'pulse' && e.source === 'thorns' && e.time >= t0)).toBe(true);
  });

  it('ultLock: until tính từ giây vào pha, hết khóa thì báo expire', () => {
    const { b, t0 } = enter([{ kind: 'ultLock', side: 0, until: 5 }]);
    const add = rulesOf(b.events)[0]!.add![0]!;
    expect(add.mod).toEqual({ kind: 'ultLock', side: 0, until: t0 + 5 });
    expect(add.until).toBe(t0 + 5);
    for (const u of L(b)) u.rage = 100;
    expect(ultLocked(b, L(b)[0]!, b.time)).toBe(true);
    runUntil(b, x => x.time >= t0 + 4.95);
    expect(b.events.some(e => e.t === 'attack' && e.ult && e.actor.startsWith('L') && e.time > t0)).toBe(false);
    runUntil(b, x => x.time >= t0 + 5);
    expect(ultLocked(b, L(b)[0]!, b.time)).toBe(false);
    expect(rulesOf(b.events).at(-1)).toMatchObject({ reason: 'expire', remove: [add.id] });
  });

  it('escalate hết hạn trả phần cộng dồn', () => {
    const { b, t0 } = enter([{ kind: 'escalate', side: 1, every: 2, stat: 'atk', value: 0.1, duration: 7 }]);
    runUntil(b, x => x.time >= t0 + 6.5);
    expect(unit(b, 'R4').mem['mod.esc.atk']).toBeCloseTo(0.3, 9);
    runUntil(b, x => x.time >= t0 + 7);
    expect(unit(b, 'R4').mem['mod.esc.atk']).toBeUndefined();
    expect(b.mods).toEqual([]);
  });
});
