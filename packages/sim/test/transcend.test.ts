// Chiêu Siêu Việt: mở theo UnitInput.transcend, tự tung theo hồi chiêu không cần nộ, hoãn khi choáng,
// câm lặng; attack và impact mang tc. Đơn vị không có chiêu hay chưa Siêu Việt thì trận giữ nguyên. Content tự dựng như battle.test.ts.
import { describe, expect, it } from 'vitest';
import { Battle, simulateBattle } from '../src';
import type { BattleInput, Content, HeroDef, SimEvent, TranscendSkillDef, UnitInput } from '../src';

const BASE = { hp: 9000, atk: 300, def: 150, spd: 100, crit: 0, dodge: 0, rageGain: 1 };

const tcSkill = (over: Partial<TranscendSkillDef> = {}): TranscendSkillDef => ({
  id: 'u_tc', name: 'tc', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 3 }], ...over
});

const hero = (id: string, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role: 'mage', rarity: 'SSR', tint: '#ffffff', quote: '',
  base: BASE,
  basic: { id: `${id}_b`, name: 'b', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 1 }] },
  ultimate: { id: `${id}_u`, name: 'u', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 2 }] },
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const progression: Content['progression'] = {
  starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
  starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
  rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1 },
  transcendMult: [1, 1.12, 1.24],
  levelStatRate: 0.085,
  critPerStar: 0.005,
  dodgePerStar: 0.005,
  awakenStatRate: 0.1,
  transcendSkill: { unlock: 1, cooldown: 12, first: 6 }
};

const content: Content = {
  heroes: {
    u: hero('u', { transcend: tcSkill() }),
    w: hero('w', { role: 'warrior', transcend: tcSkill({ id: 'w_tc' }) }),
    q: hero('q', { transcend: tcSkill({ id: 'q_tc', cooldown: 5, first: 2 }) }),
    s: hero('s'),
    // Bao cát: chỉ tự hồi máu, không đánh ai, không có tuyệt kỹ (nộ phe ta chỉ đổi theo đòn của chính mình).
    d: hero('d', {
      role: 'tank', rarity: 'SR', base: { ...BASE, hp: 60000 }, ultimate: undefined,
      basic: { id: 'd_b', name: 'b', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'heal', target: 'self', mult: 0.01 }] }
    })
  },
  factions: { x: { id: 'x', name: 'X', color: '#ff0000', beats: 'none' } },
  formations: [],
  bonds: [],
  progression
};

const input = (left: UnitInput[], right: UnitInput[], seed = 7): BattleInput => ({ seed, left: { units: left }, right: { units: right } });
const unit = (heroId: string, cell: number, transcend = 0): UnitInput => ({ heroId, cell, level: 1, star: 10, transcend });
type Attack = Extract<SimEvent, { t: 'attack' }>;
type Impact = Extract<SimEvent, { t: 'impact' }>;
const tcAttacks = (events: readonly SimEvent[], actor = 'L4') =>
  events.filter((e): e is Attack => e.t === 'attack' && !!e.tc && e.actor === actor);
const tcImpacts = (events: readonly SimEvent[], actor = 'L4') =>
  events.filter((e): e is Impact => e.t === 'impact' && !!e.tc && e.actor === actor);

describe('chiêu Siêu Việt', () => {
  it('UR tung lần đầu ở first giây rồi mỗi cooldown giây, attack và impact có tc, ult false', () => {
    const log = simulateBattle(input([unit('u', 4, 1)], [unit('d', 4)]), content);
    const atk = tcAttacks(log.events);
    expect(atk.length).toBeGreaterThanOrEqual(5);
    // Tới giờ mà đang dở đòn thường (0,5 giây) hay tuyệt kỹ (0,94 giây) thì hoãn tới khi xong, không dồn lượt.
    expect(atk[0]!.time).toBeGreaterThanOrEqual(6);
    expect(atk[0]!.time).toBeLessThan(6.6);
    for (let i = 1; i < atk.length; i++) {
      const gap = atk[i]!.time - atk[i - 1]!.time;
      expect(gap).toBeGreaterThanOrEqual(12 - 1e-9);
      expect(gap).toBeLessThan(13);
    }
    for (const a of atk) { expect(a.ult).toBe(false); expect(a.skill).toBe('u_tc'); expect(a.target).toBe('R4'); expect(a.windup).toBe(0.5); }
    const imp = tcImpacts(log.events);
    expect(imp.length).toBe(atk.length);
    imp.forEach((e, i) => {
      expect(e.ult).toBe(false);
      expect(e.skill).toBe('u_tc');
      expect(e.time).toBeCloseTo(atk[i]!.time + 0.5, 6);
      expect(e.hits.some(h => (h.kind === 'damage' || h.kind === 'dodge') && h.target === 'R4')).toBe(true);
    });
    // Đòn thường, tuyệt kỹ không mang tc.
    expect(log.events.filter(e => (e.t === 'attack' || e.t === 'impact') && e.skill !== 'u_tc' && e.tc).length).toBe(0);
  });

  it('SimUnit giữ lịch cho client: tcReadyAt, tcFrom, tcCooldown, tcCasts', () => {
    const b = new Battle(input([unit('u', 4, 1)], [unit('d', 4)]), content);
    const u = b.units.find(x => x.uid === 'L4')!;
    expect(u.skills.transcend?.id).toBe('u_tc');
    expect([u.tcFrom, u.tcReadyAt, u.tcCooldown, u.tcCasts]).toEqual([0, 6, 12, 0]);
    while (!b.done && u.tcCasts === 0) b.step();
    expect(u.tcFrom).toBe(b.time);
    expect(u.tcReadyAt).toBeCloseTo(b.time + 12, 6);
  });

  it('chiêu ghi cooldown và first thì thay số chung', () => {
    const log = simulateBattle(input([unit('q', 4, 1)], [unit('d', 4)]), content);
    const atk = tcAttacks(log.events);
    expect(atk[0]!.time).toBeGreaterThanOrEqual(2);
    expect(atk[0]!.time).toBeLessThan(2.6);
    expect(atk[1]!.time - atk[0]!.time).toBeGreaterThanOrEqual(5 - 1e-9);
    expect(atk[1]!.time - atk[0]!.time).toBeLessThan(5.6);
  });

  it('SSR chưa Siêu Việt, dưới bậc mở, hay tướng không có chiêu thì không tung và trận giữ nguyên', () => {
    const c2: Content = { ...content, progression: { ...progression, transcendSkill: { unlock: 2, cooldown: 12, first: 6 } } };
    const below = simulateBattle(input([unit('u', 4, 1)], [unit('d', 4)]), c2);
    expect(tcAttacks(below.events).length).toBe(0);
    const ssr = simulateBattle(input([unit('u', 4, 0)], [unit('d', 4)]), content);
    expect(tcAttacks(ssr.events).length).toBe(0);
    // Dưới bậc mở: như tướng cùng bậc (cùng transcendMult) mà dữ liệu không có chiêu.
    const noSkill: Content = { ...content, heroes: { ...content.heroes, u: hero('u') } };
    expect(below).toEqual(simulateBattle(input([unit('u', 4, 1)], [unit('d', 4)]), noSkill));
    const b = new Battle(input([unit('s', 4, 3)], [unit('d', 4)]), content);
    const s = b.units.find(x => x.uid === 'L4')!;
    expect(s.skills.transcend).toBeNull();
    expect([s.tcReadyAt, s.tcCooldown]).toEqual([Infinity, 0]);
    // Cùng một trận đấu với tướng không chiêu: bậc Siêu Việt không đổi log (chỉ số do formation nhân transcendMult nên so cùng bậc).
    const plain = simulateBattle(input([unit('s', 4, 0)], [unit('s', 4, 0)], 3), content);
    const plainNoField = simulateBattle(input([{ heroId: 's', cell: 4, level: 1, star: 10 }], [{ heroId: 's', cell: 4, level: 1, star: 10 }], 3), content);
    expect(plain).toEqual(plainNoField);
  });

  it('không cần nộ, không trừ nộ, không chặn tuyệt kỹ', () => {
    const b = new Battle(input([unit('u', 4, 1)], [unit('d', 4)]), content);
    const u = b.units.find(x => x.uid === 'L4')!;
    let checked = 0;
    while (!b.done && b.time < 40) {
      const before = u.rage;
      const out = b.step();
      if (out.some(e => e.t === 'attack' && e.tc)) { expect(u.rage).toBe(before); checked++; }
    }
    expect(checked).toBeGreaterThanOrEqual(2);
    expect(b.events.some(e => e.t === 'attack' && e.ult && e.actor === 'L4')).toBe(true);
  });

  it('đang choáng hoặc câm lặng thì hoãn tới khi hết', () => {
    for (const k of ['stunUntil', 'silenceUntil'] as const) {
      const b = new Battle(input([unit('u', 4, 1)], [unit('d', 4)]), content);
      const u = b.units.find(x => x.uid === 'L4')!;
      u[k] = 9;
      while (!b.done && b.time < 30) b.step();
      const atk = tcAttacks(b.events);
      expect(atk[0]!.time).toBeGreaterThanOrEqual(9);
      expect(atk[0]!.time).toBeLessThan(9.6);
      // Lượt sau tính từ lúc tung thật.
      expect(atk[1]!.time - atk[0]!.time).toBeGreaterThanOrEqual(12 - 1e-9);
    }
  });

  it('bị choáng lúc đang lấy đà thì chiêu vẫn ra như tuyệt kỹ', () => {
    const b = new Battle(input([unit('u', 4, 1)], [unit('d', 4)]), content);
    const u = b.units.find(x => x.uid === 'L4')!;
    while (!b.done && u.tcCasts === 0) b.step();
    expect(u.action?.tc).toBe(true);
    u.stunUntil = b.time + 3;
    while (!b.done && b.time < u.action!.impactAt + 0.01) b.step();
    expect(tcImpacts(b.events).length).toBe(1);
  });

  it('cận chiến áp sát rồi mới tung', () => {
    const log = simulateBattle(input([unit('w', 4, 1)], [unit('d', 4)]), content);
    const atk = tcAttacks(log.events);
    expect(atk.length).toBeGreaterThanOrEqual(3);
    expect(tcImpacts(log.events).every(e => e.hits.some(h => (h.kind === 'damage' || h.kind === 'dodge') && h.target === 'R4'))).toBe(true);
  });

  it('nhiều UR cùng phe: lần tung đầu lệch TC_STAGGER theo thứ tự ô, phe kia tính riêng (ghép)', () => {
    const b = new Battle(input([unit('u', 4, 1), unit('q', 7, 1), unit('u', 1, 1)], [unit('u', 4, 1)]), content);
    const at = (uid: string) => b.units.find(x => x.uid === uid)!.tcReadyAt;
    // Dựng theo ô: L1 (first chung 6), L4 (6 + 0,5), L7 (first riêng 2 + 1); phe phải bắt đầu lại từ 0.
    expect([at('L1'), at('L4'), at('L7'), at('R4')]).toEqual([6, 6.5, 3, 6]);
  });

  it('tất định: chạy lại cùng đầu vào ra đúng log', () => {
    const i = input([unit('u', 4, 2), unit('w', 1, 1)], [unit('u', 4, 1), unit('s', 1)], 11);
    expect(simulateBattle(i, content)).toEqual(simulateBattle(i, content));
  });
});
