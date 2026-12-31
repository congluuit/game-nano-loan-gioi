import { describe, expect, it } from 'vitest';
import {
  activeBonds, activeFormations, Battle, CC_SEC_PER_TURN, DEFAULT_MAX_TIME, KNOCK_TIME, KNOCKBACK, LEAP_DELAY,
  MELEE_REACH, Rng, simulateBattle, TICK, validateLineup
} from '../src';
import type { Content, HeroDef, SimEvent } from '../src';
import { takeDamage } from '../src/battle/effects';

const hero = (id: string, faction: string, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction, role: 'warrior', rarity: 'SR', tint: '#ffffff', quote: '',
  base: { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0.05, rageGain: 1 },
  basic: { id: `${id}_b`, name: 'b', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 1 }] },
  ultimate: { id: `${id}_u`, name: 'u', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'frontRow', mult: 2 }] },
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const content: Content = {
  heroes: {
    a: hero('a', 'x'),
    b: hero('b', 'y', { base: { hp: 2500, atk: 600, def: 100, spd: 130, crit: 0.2, dodge: 0.1, rageGain: 1 } }),
    c: hero('c', 'x', { passive: { name: 'revive', desc: '', effect: { kind: 'reviveOnce', hpPct: 0.5 } } })
  },
  factions: {
    x: { id: 'x', name: 'X', color: '#ff0000', beats: 'y' },
    y: { id: 'y', name: 'Y', color: '#00ff00', beats: 'x' }
  },
  formations: [{ id: 'row', name: 'row', sub: '', shapes: [[0, 1, 2]], bonus: [{ stat: 'spd', value: 0.1 }] }],
  bonds: [{ id: 'ab', name: 'ab', sub: '', heroes: ['a', 'b'], bonus: [{ stat: 'atk', value: 0.1 }] }],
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

describe('Rng', () => {
  it('cùng seed cho cùng dãy số', () => {
    const r1 = new Rng(42), r2 = new Rng(42);
    for (let i = 0; i < 100; i++) expect(r1.next()).toBe(r2.next());
  });
  it('luôn nằm trong [0, 1)', () => {
    const r = new Rng(7);
    for (let i = 0; i < 10000; i++) { const v = r.next(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});

describe('Trận pháp và duyên', () => {
  it('bật trận pháp khi phủ kín hình', () => {
    expect(activeFormations([0, 1, 2], content.formations).map(f => f.id)).toEqual(['row']);
    expect(activeFormations([0, 1, 5], content.formations)).toEqual([]);
  });
  it('bật duyên khi đủ thành viên', () => {
    expect(activeBonds(['a', 'b'], content.bonds).map(b => b.id)).toEqual(['ab']);
    expect(activeBonds(['a', 'c'], content.bonds)).toEqual([]);
  });
  it('bắt lỗi đội hình', () => {
    expect(validateLineup([{ heroId: 'a', level: 1, cell: 0 }, { heroId: 'a', level: 1, cell: 0 }], content).length).toBeGreaterThan(0);
    expect(validateLineup([{ heroId: 'a', level: 1, cell: 9 }], content).length).toBeGreaterThan(0);
    expect(validateLineup([{ heroId: 'a', level: 1, cell: 4 }], content)).toEqual([]);
  });
});

describe('simulateBattle (hỗn chiến thời gian thực)', () => {
  const input = {
    seed: 123,
    left: { units: [{ heroId: 'a', level: 1, cell: 0 }, { heroId: 'b', level: 1, cell: 1 }, { heroId: 'c', level: 1, cell: 2 }] },
    right: { units: [{ heroId: 'a', level: 1, cell: 1 }, { heroId: 'b', level: 1, cell: 4 }] }
  };

  it('tất định: cùng đầu vào cho cùng log', () => {
    expect(simulateBattle(input, content)).toEqual(simulateBattle(input, content));
  });

  it('thứ tự đầu vào không ảnh hưởng kết quả', () => {
    const shuffled = { ...input, left: { units: [...input.left.units].reverse() } };
    expect(simulateBattle(shuffled, content)).toEqual(simulateBattle(input, content));
  });

  it('kết thúc với người thắng, máu không âm', () => {
    const log = simulateBattle(input, content);
    expect([0, 1]).toContain(log.winner);
    expect(log.events.at(-1)).toEqual({ t: 'end', time: log.duration, winner: log.winner });
    for (const hp of Object.values(log.finalHp)) expect(hp).toBeGreaterThanOrEqual(0);
    const losers = log.units.filter(u => u.side !== log.winner);
    if (log.duration < DEFAULT_MAX_TIME) for (const u of losers) expect(log.finalHp[u.uid]).toBe(0);
  });

  it('cận chiến lao vào nhau rồi mới chém', () => {
    const b = new Battle({ seed: 5, left: { units: [{ heroId: 'a', level: 1, cell: 4 }] }, right: { units: [{ heroId: 'a', level: 1, cell: 4 }] } }, content);
    const [l, r] = b.units;
    const gap0 = Math.hypot(l!.x - r!.x, l!.y - r!.y);
    let firstAttack = -1;
    while (!b.done && firstAttack < 0) {
      for (const e of b.step()) if (e.t === 'attack') firstAttack = b.time;
    }
    expect(gap0).toBeGreaterThan(300);
    expect(firstAttack).toBeGreaterThan(0.3);
    expect(Math.hypot(l!.x - r!.x, l!.y - r!.y)).toBeLessThan(MELEE_REACH * 1.4);
  });

  it('đánh xa đứng lại bắn, đạn bay rồi mới chạm', () => {
    const ranged: Content = { ...content, heroes: { ...content.heroes, m: hero('m', 'x', { role: 'mage' }) } };
    const b = new Battle({ seed: 9, left: { units: [{ heroId: 'm', level: 1, cell: 7 }] }, right: { units: [{ heroId: 'a', level: 1, cell: 7 }] } }, ranged);
    let shot: { time: number; flight: number } | null = null;
    let landed = -1;
    while (!b.done && landed < 0) {
      for (const e of b.step()) {
        if (e.t === 'shoot' && !shot) shot = { time: e.time, flight: e.flight };
        if (e.t === 'impact' && e.actor === 'L7' && shot) landed = e.time;
      }
    }
    expect(shot).not.toBeNull();
    expect(landed).toBeCloseTo(shot!.time + shot!.flight, 5);
  });

  it('đầy nộ thì tung tuyệt kỹ', () => {
    const log = simulateBattle(input, content);
    expect(log.events.some(e => e.t === 'attack' && e.ult)).toBe(true);
  });

  it('hồi sinh đúng một lần', () => {
    // c đứng một mình trước hai địch nên chắc chắn bị hạ ít nhất một lần.
    const solo = { left: { units: [{ heroId: 'c', level: 1, cell: 0 }] }, right: { units: [{ heroId: 'a', level: 3, cell: 0 }, { heroId: 'b', level: 3, cell: 1 }] } };
    let revives = 0;
    for (let s = 0; s < 100; s++) {
      const log = simulateBattle({ ...solo, seed: s }, content);
      const n = log.events.flatMap(e => (e.t === 'impact' ? e.hits : [])).filter(h => h.kind === 'damage' && h.revived && h.target === 'L0').length;
      expect(n).toBeLessThanOrEqual(1);
      revives += n;
    }
    expect(revives).toBeGreaterThan(75);
  });

  it('hết giờ thì bên phòng thủ thắng', () => {
    const tanky: Content = { ...content, heroes: { ...content.heroes, t: hero('t', 'x', { base: { hp: 999999, atk: 1, def: 9999, spd: 100, crit: 0, dodge: 0, rageGain: 1 } }) } };
    const log = simulateBattle({ seed: 1, maxTime: 5, left: { units: [{ heroId: 't', level: 1, cell: 0 }] }, right: { units: [{ heroId: 't', level: 1, cell: 0 }] } }, tanky);
    expect(log.duration).toBeCloseTo(5, 5);
    expect(log.winner).toBe(1);
  });
});

describe('Vị trí và sự kiện mới', () => {
  const pos: Content = {
    ...content,
    heroes: {
      ...content.heroes,
      s: hero('s', 'x', { role: 'assassin' }),
      m: hero('m', 'y', { role: 'mage', basic: { id: 'm_b', name: 'b', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'damage', target: 'back', mult: 1 }] } }),
      t: hero('t', 'y', { role: 'tank' }),
      k: hero('k', 'y', {
        role: 'control',
        basic: { id: 'k_b', name: 'b', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 0.5 }, { kind: 'control', target: 'prev', status: 'stun', turns: 1, chance: 1 }] }
      })
    },
    formations: [
      ...content.formations,
      { id: 'col', name: 'col', sub: '', shapes: [[1, 4, 7]], bonus: [], live: { kind: 'guard', pct: 0.5 } },
      { id: 'diag', name: 'diag', sub: '', shapes: [[0, 8]], bonus: [], live: { kind: 'echo', rage: 30 } }
    ]
  };
  const run = (b: Battle, until: (e: SimEvent) => boolean) => {
    while (!b.done) for (const e of b.step()) if (until(e)) return e;
    return null;
  };

  it('bước đầu phát trận pháp và duyên kèm tướng đứng đúng hình', () => {
    const b = new Battle({ seed: 1, left: { units: [{ heroId: 'a', level: 1, cell: 0 }, { heroId: 'b', level: 1, cell: 1 }, { heroId: 'c', level: 1, cell: 2 }] }, right: { units: [{ heroId: 'a', level: 1, cell: 4 }] } }, pos);
    const first = b.step();
    expect(first).toContainEqual({ t: 'formation', time: TICK, side: 0, id: 'row', units: ['L0', 'L1', 'L2'] });
    expect(first).toContainEqual({ t: 'bond', time: TICK, side: 0, id: 'ab', units: ['L0', 'L1'] });
    expect(b.step().some(e => e.t === 'formation' || e.t === 'bond')).toBe(false);
  });

  it('sát thủ nhảy vào tướng đánh xa đứng sâu nhất', () => {
    const b = new Battle({ seed: 2, left: { units: [{ heroId: 's', level: 1, cell: 1 }] }, right: { units: [{ heroId: 'a', level: 1, cell: 1 }, { heroId: 'm', level: 1, cell: 7 }, { heroId: 'b', level: 1, cell: 8 }] } }, pos);
    const e = run(b, x => x.t === 'dash');
    expect(e).toMatchObject({ t: 'dash', actor: 'L1', target: 'R7', reason: 'leap' });
    if (e?.t !== 'dash') throw new Error();
    expect(e.time).toBeGreaterThanOrEqual(LEAP_DELAY);
    const s = b.units.find(u => u.uid === 'L1')!;
    expect(s.state).toBe('dash');
    while (b.time < e.time + e.duration + TICK / 2) b.step();
    const m = b.units.find(u => u.uid === 'R7')!;
    expect(Math.hypot(s.x - m.x, s.y - m.y)).toBeLessThan(MELEE_REACH * 1.3);
  });

  it('đánh xa chỉ chọn mục tiêu trong tầm', () => {
    const b = new Battle({ seed: 3, left: { units: [{ heroId: 'm', level: 1, cell: 4 }] }, right: { units: [{ heroId: 'a', level: 1, cell: 1 }, { heroId: 'b', level: 1, cell: 7 }] } }, pos);
    b.step();
    // R7 sâu nhất nhưng ở ngoài tầm, nên bắn R1 ở hàng trước.
    expect(b.units.find(u => u.uid === 'L4')!.target?.uid).toBe('R1');
  });

  it('cận chiến bị tướng đỡ đòn hút về', () => {
    const b = new Battle({ seed: 4, left: { units: [{ heroId: 'a', level: 1, cell: 1 }] }, right: { units: [{ heroId: 'b', level: 1, cell: 1 }, { heroId: 't', level: 1, cell: 4 }] } }, pos);
    b.step();
    expect(b.units.find(u => u.uid === 'L1')!.target?.uid).toBe('R4');
  });

  it('cận chiến ở hàng sau giữ hậu khi còn đồng đội đứng trước', () => {
    const b = new Battle({ seed: 5, left: { units: [{ heroId: 'm', level: 1, cell: 1 }, { heroId: 'a', level: 1, cell: 7 }] }, right: { units: [{ heroId: 'b', level: 1, cell: 7 }] } }, pos);
    const a = b.units.find(u => u.uid === 'L7')!;
    const y0 = a.y;
    for (let i = 0; i < 10; i++) b.step();
    expect(a.state).toBe('hold');
    expect(a.y).toBe(y0);
    b.runToEnd();
    expect(a.holding).toBe(false);
    expect(a.holdEnd).not.toBeNull();
    // Một mình ở hàng sau thì không có ai để giữ hậu cho.
    const solo = new Battle({ seed: 5, left: { units: [{ heroId: 'a', level: 1, cell: 7 }] }, right: { units: [{ heroId: 'b', level: 1, cell: 7 }] } }, pos);
    solo.step(); solo.step();
    expect(solo.units[0]!.state).toBe('move');
  });

  it('giữ hậu: người cùng cột phía trước ngã thì lên thay, người cột khác ngã thì vẫn giữ', () => {
    const b = new Battle({ seed: 5, left: { units: [{ heroId: 'm', level: 1, cell: 0 }, { heroId: 'm', level: 1, cell: 1 }, { heroId: 'a', level: 1, cell: 7 }] }, right: { units: [{ heroId: 'b', level: 1, cell: 7 }] } }, pos);
    const at = (uid: string) => b.units.find(u => u.uid === uid)!;
    const l0 = at('L0'), l1 = at('L1'), a = at('L7');
    const foe = b.units.find(u => u.side === 1)!;
    for (let i = 0; i < 4; i++) b.step();
    expect(a.state).toBe('hold');
    takeDamage(b, foe, l0, 1e9, false, false, []);
    b.step();
    expect(a.holding).toBe(true);
    takeDamage(b, foe, l1, 1e9, false, false, []);
    b.step();
    expect(a.holding).toBe(false);
    expect(a.holdEnd).toBe('fallen');
    expect(b.time).toBeLessThan(1);
    b.step();
    expect(a.state).toBe('move');
  });

  it('giữ hậu: địch toàn đánh xa thì không ai lao tới để chặn, lên ngay', () => {
    const b = new Battle({ seed: 5, left: { units: [{ heroId: 'm', level: 1, cell: 1 }, { heroId: 'a', level: 1, cell: 7 }] }, right: { units: [{ heroId: 'm', level: 1, cell: 1 }, { heroId: 'm', level: 1, cell: 4 }] } }, pos);
    const a = b.units.find(u => u.uid === 'L7')!;
    expect(a.holding).toBe(true);
    b.step();
    expect(a.holding).toBe(false);
    expect(a.holdEnd).toBe('clear');
    b.step();
    expect(a.state).toBe('move');
  });

  it('đủ nộ thì lướt tới tung tuyệt kỹ, trúng tuyệt kỹ cận chiến thì bị hất văng', () => {
    const b = new Battle({ seed: 6, left: { units: [{ heroId: 'a', level: 1, cell: 4 }] }, right: { units: [{ heroId: 'c', level: 1, cell: 4 }] } }, pos);
    b.units[0]!.rage = 100;
    const dash = run(b, e => e.t === 'dash');
    expect(dash).toMatchObject({ actor: 'L4', target: 'R4', reason: 'ult' });
    const kb = run(b, e => e.t === 'knockback');
    if (kb?.t !== 'knockback') throw new Error('không bị hất');
    expect(kb).toMatchObject({ unit: 'R4', actor: 'L4', duration: KNOCK_TIME });
    expect(Math.hypot(kb.to.x - kb.from.x, kb.to.y - kb.from.y)).toBeCloseTo(KNOCKBACK, 0);
    const r = b.units[1]!;
    expect(r.state).toBe('knocked');
    // Bước cuối của cú hất tướng đã chạm đất rồi đi tiếp, nên đo ở bước ngay trước.
    while (b.time < kb.time + KNOCK_TIME - TICK - TICK / 2) b.step();
    expect(Math.hypot(r.x - kb.from.x, r.y - kb.from.y)).toBeGreaterThan(KNOCKBACK * 0.9);
    b.step();
    expect(r.motion).toBeNull();
  });

  it('khống chế kèm thời hạn để client vẽ trạng thái', () => {
    const b = new Battle({ seed: 7, left: { units: [{ heroId: 'k', level: 1, cell: 4 }] }, right: { units: [{ heroId: 'a', level: 1, cell: 4 }] } }, pos);
    const e = run(b, x => x.t === 'impact' && x.hits.some(h => h.kind === 'control'));
    if (e?.t !== 'impact') throw new Error('không có khống chế');
    const h = e.hits.find(x => x.kind === 'control');
    expect(h).toMatchObject({ kind: 'control', status: 'stun', turns: 1, duration: CC_SEC_PER_TURN });
    if (h?.kind !== 'control') throw new Error();
    expect(h.until).toBeCloseTo(e.time + CC_SEC_PER_TURN, 5);
    expect(b.units[1]!.stunUntil).toBe(h.until);
  });

  it('Tam Tài: người đứng trước trong cột đỡ thay người phía sau', () => {
    const log = simulateBattle({
      seed: 8,
      left: { units: [{ heroId: 'a', level: 1, cell: 1 }, { heroId: 'b', level: 1, cell: 4 }, { heroId: 'm', level: 1, cell: 7 }] },
      right: { units: [{ heroId: 's', level: 3, cell: 3 }, { heroId: 'm', level: 3, cell: 6 }, { heroId: 'c', level: 3, cell: 0 }] }
    }, pos);
    const guarded = log.events.flatMap(e => (e.t === 'impact' ? e.hits : [])).filter(h => h.kind === 'damage' && h.guard);
    expect(guarded.length).toBeGreaterThan(0);
    for (const h of guarded) {
      if (h.kind !== 'damage') continue;
      expect(['L1', 'L4']).toContain(h.target);
      expect(Number(h.guard!.slice(1))).toBeGreaterThan(Number(h.target.slice(1)));
    }
  });

  it('duyên và trận pháp echo: tung tuyệt kỹ thì đồng đội được nộ', () => {
    const log = simulateBattle({ seed: 9, left: { units: [{ heroId: 'a', level: 1, cell: 0 }, { heroId: 'b', level: 1, cell: 8 }] }, right: { units: [{ heroId: 'c', level: 2, cell: 4 }] } }, pos);
    const ult = log.events.find(e => e.t === 'impact' && e.ult && e.actor === 'L0');
    if (ult?.t !== 'impact') throw new Error('không có tuyệt kỹ');
    const rage = ult.hits.filter(h => h.kind === 'rage' && h.target === 'L8');
    expect(rage.map(h => h.kind === 'rage' && h.reason).sort()).toEqual(['bond', 'formation']);
  });
});

describe('Tung tuyệt kỹ bằng tay', () => {
  const duel = {
    seed: 31,
    left: { units: [{ heroId: 'a', level: 3, cell: 0 }, { heroId: 'b', level: 3, cell: 1 }, { heroId: 'c', level: 3, cell: 2 }] },
    right: { units: [{ heroId: 'a', level: 4, cell: 0 }, { heroId: 'b', level: 4, cell: 1 }, { heroId: 'c', level: 4, cell: 4 }] }
  };
  const ultsBy = (events: SimEvent[], side: 'L' | 'R') => events.filter(e => e.t === 'attack' && e.ult && e.actor.startsWith(side));

  it('không có lệnh: log không có lệnh, giống hệt khi truyền danh sách rỗng', () => {
    const log = simulateBattle(duel, content);
    expect(log.inputs).toEqual([]);
    expect(simulateBattle({ ...duel, inputs: [] }, content)).toEqual(log);
  });

  it('tắt tự động mà không chạm thì phe ta không tung tuyệt kỹ nào, phe địch vẫn tung', () => {
    const b = new Battle(duel, content);
    b.input({ kind: 'auto', on: false });
    // Lệnh cho tướng chưa đầy nộ bị bỏ qua, không treo lại tới lúc đầy.
    for (const u of b.units) if (u.side === 0) b.input({ kind: 'ult', uid: u.uid });
    while (!b.done) b.step();
    expect(b.auto).toBe(false);
    expect(ultsBy(b.events, 'L')).toEqual([]);
    expect(ultsBy(b.events, 'R').length).toBeGreaterThan(0);
    expect(b.result().inputs.map(c => c.tick)).toEqual([1, 1, 1, 1]);
  });

  it('chạm khi đầy nộ thì tung, rồi chạy lại với lệnh đã ghi cho đúng trận đó', () => {
    const b = new Battle(duel, content);
    b.input({ kind: 'auto', on: false });
    const asked = new Map<string, number>();
    let casts = 0;
    while (!b.done && b.time < 20) {
      for (const e of b.step()) if (e.t === 'attack' && e.ult && asked.has(e.actor)) { casts++; asked.delete(e.actor); }
      for (const u of b.units) {
        if (u.side !== 0 || !u.alive || u.rage < 100 || asked.has(u.uid) || u.stunUntil > b.time || u.silenceUntil > b.time) continue;
        b.input({ kind: 'ult', uid: u.uid });
        asked.set(u.uid, b.time);
      }
      // Lệnh hợp lệ chờ khoảng nghỉ, chờ đòn đang dở, chờ áp sát, nhưng không treo mãi.
      for (const [uid, t] of asked) if (b.units.find(u => u.uid === uid)!.alive) expect(b.time - t).toBeLessThan(6);
    }
    b.input({ kind: 'ult', uid: 'R0' });   // lệnh cho phe địch: ghi lại nhưng không có tác dụng
    b.runToEnd();
    const log = b.result();
    expect(casts).toBeGreaterThan(0);
    // Nút bỏ qua bật lại tự động và ghi lệnh đó.
    expect(log.inputs.at(-1)).toMatchObject({ kind: 'auto', on: true });
    expect(simulateBattle({ ...duel, inputs: log.inputs }, content)).toEqual(log);
    // Xem lại rồi bấm bỏ qua giữa chừng vẫn ra đúng kết quả cũ.
    const replay = new Battle({ ...duel, inputs: log.inputs }, content);
    for (let i = 0; i < 150; i++) replay.step();
    replay.runToEnd();
    expect(replay.result()).toEqual(log);
  });
});

describe('Kỹ năng theo bậc', () => {
  it('tướng không có tuyệt kỹ (R) không tích nộ, không tung tuyệt kỹ, kể cả khi được cộng nộ', () => {
    const { ultimate: _u, ...noUlt } = hero('r', 'x', { rarity: 'R' });
    const giver = hero('g', 'x', { basic: { id: 'g_b', name: 'b', vfx: 'magic', color: '#ffffff', effects: [{ kind: 'rage', target: 'allAllies', value: 50 }] } });
    const c: Content = { ...content, heroes: { ...content.heroes, r: noUlt, g: giver } };
    const log = simulateBattle({ seed: 5, left: { units: [{ heroId: 'r', level: 30, cell: 1 }, { heroId: 'g', level: 30, cell: 7 }] }, right: { units: [{ heroId: 'a', level: 30, cell: 1 }] } }, c);
    const rUid = log.units.find(u => u.heroId === 'r')!.uid;
    expect(log.events.some(e => e.t === 'attack' && e.actor === rUid && e.ult)).toBe(false);
    expect(log.events.some(e => e.t === 'attack' && e.actor === rUid && !e.ult)).toBe(true);
    for (const e of log.events) if (e.t === 'impact') for (const h of e.hits) if (h.target === rUid && 'rage' in h) expect(h.rage).toBe(0);
  });
});
