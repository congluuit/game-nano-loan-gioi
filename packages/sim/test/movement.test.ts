// Đổi chỗ, bù nhìn, triệu hồi, lùi về, hồi sinh nhiều người, hất và kéo; bất biến 300 trận ngẫu nhiên.
import { describe, expect, it } from 'vitest';
import { Battle, DEFAULT_MAX_TIME, FIELD, HP_SCALE, KNOCK_TIME, heroStats, Rng, simulateBattle, TICK } from '../src';
import type { BattleInput, Content, Effect, HeroDef, Hit, SimEvent, SimUnit, UnitInput } from '../src';
import {
  BACK_SPEED, BURST_SKILL, DECOY_GAP, DECOY_TAUNT_RADIUS, KNOCK_MAX_TIME, REVIVE_STAND, SUMMON_GAP, SWAP_TIME, knock, knockTime
} from '../src/battle/movement';
import { takeDamage } from '../src/battle/effects';

const STATS = { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0.05, rageGain: 1 };
const DUMMY = { hp: 200000, atk: 1, def: 150, spd: 100, crit: 0, dodge: 0, rageGain: 1 };
const skill = (id: string, effects: Effect[]) => ({ id, name: id, vfx: 'magic', color: '#ffffff', effects });

const hero = (id: string, role: HeroDef['role'], over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role, rarity: 'SR', tint: '#ffffff', quote: '', base: STATS,
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'frontRow', mult: 2 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});
const ult = (id: string, role: HeroDef['role'], effects: Effect[], over: Partial<HeroDef> = {}) =>
  hero(id, role, { ultimate: skill(`${id}_u`, effects), ...over });

const heroes: Record<string, HeroDef> = {
  a: hero('a', 'warrior'),
  b: hero('b', 'warrior', { faction: 'y', base: { ...STATS, hp: 2500, atk: 600, spd: 130, crit: 0.2, dodge: 0.1 } }),
  t: hero('t', 'tank', { base: { ...STATS, hp: 4200, atk: 380, def: 220 } }),
  m: hero('m', 'mage', { faction: 'y' }),
  c: hero('c', 'warrior', { passive: { name: 'revive', desc: '', effect: { kind: 'reviveOnce', hpPct: 0.5 } } }),
  // Hình nộm: máu rất dày, đánh như gãi, để trận không kết thúc giữa test.
  dm: hero('dm', 'warrior', { faction: 'y', base: DUMMY }),
  dr: hero('dr', 'mage', { faction: 'y', base: DUMMY }),
  z: hero('z', 'warrior', { faction: 'y', base: DUMMY, passive: { name: 'cc', desc: '', effect: { kind: 'ccResist', chance: 1 } } }),
  w: ult('w', 'support', [{ kind: 'swap', target: 'front' }]),
  w2: ult('w2', 'support', [{ kind: 'swap', target: 'random2' }], { faction: 'y' }),
  d: ult('d', 'control', [{ kind: 'decoy', hpPct: 50, seconds: 3, stun: 1.6, radius: 2000 }]),
  d2: ult('d2', 'control', [{ kind: 'decoy', hpPct: 0.02, seconds: 5, stun: 1.6, radius: 250 }], { faction: 'y' }),
  s: ult('s', 'mage', [{ kind: 'summon', heroId: 'a', seconds: 4, count: 2, statPct: 0.5 }]),
  r: ult('r', 'warrior', [{ kind: 'damage', target: 'front', mult: 2, knockback: 0 }, { kind: 'dashBack' }], { faction: 'y' }),
  v: ult('v', 'healer', [{ kind: 'multiRevive', count: 2, hpPct: 0.4 }]),
  p: ult('p', 'mage', [{ kind: 'damage', target: 'front', mult: 1 }, { kind: 'knock', target: 'prev', distance: -120 }]),
  p2: ult('p2', 'mage', [{ kind: 'knock', target: 'front', distance: -1000 }]),
  f: ult('f', 'mage', [{ kind: 'knock', target: 'front', distance: 260 }], { faction: 'y' })
};

const content: Content = {
  heroes,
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
    critPerStar: 0.005,
    dodgePerStar: 0.005,
    awakenStatRate: 0.1
  }
};

const battle = (left: UnitInput[], right: UnitInput[], seed = 1) => new Battle({ seed, left: { units: left }, right: { units: right } }, content);
const L = (heroId: string, cell: number, level = 1, extra: Partial<UnitInput> = {}): UnitInput => ({ heroId, cell, level, ...extra });
const unit = (b: Battle, uid: string) => {
  const u = b.units.find(x => x.uid === uid);
  if (!u) throw new Error(`không có ${uid}`);
  return u;
};
const dist = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);

/** Chạy tới sự kiện đầu tiên thỏa pred; trả về sự kiện đó và mọi sự kiện của bước đó. */
function until<T extends SimEvent['t']>(b: Battle, t: T, pred: (e: Extract<SimEvent, { t: T }>) => boolean = () => true, maxTime = 60) {
  while (!b.done && b.time < maxTime) {
    const step = b.step();
    for (const e of step) if (e.t === t && pred(e as Extract<SimEvent, { t: T }>)) return { e: e as Extract<SimEvent, { t: T }>, step };
  }
  throw new Error(`không thấy sự kiện ${t}`);
}

/** Bước tới khi u hết bay (tối đa n bước). */
function land(b: Battle, u: SimUnit, n = 30) {
  for (let i = 0; i < n && u.motion; i++) b.step();
  expect(u.motion).toBeNull();
}

describe('swap: đổi chỗ', () => {
  it('luật chỉ ra 1 người thì đổi với địch đứng sâu nhất; bay SWAP_TIME giây, trong lúc bay không ra đòn', () => {
    const b = battle([L('w', 7)], [L('dm', 1), L('dr', 7)]);
    unit(b, 'L7').rage = 100;
    const { e } = until(b, 'swap');
    expect(e).toMatchObject({ actor: 'L7', a: 'R1', b: 'R7', duration: SWAP_TIME });
    const a = unit(b, 'R1'), c = unit(b, 'R7');
    // Mỗi bên bay từ chỗ của mình tới chỗ của bên kia.
    expect(a.motion?.from).toEqual(e.bTo);
    expect(a.motion?.to).toEqual(e.aTo);
    expect(c.motion?.from).toEqual(e.aTo);
    expect(c.motion?.to).toEqual(e.bTo);
    expect(a.state).toBe('knocked');
    const acted: SimEvent[] = [];
    while (a.motion || c.motion) {
      for (const x of b.step()) if (x.t === 'attack' && (x.actor === 'R1' || x.actor === 'R7')) acted.push(x);
    }
    expect(acted).toEqual([]);
    expect(b.time).toBeLessThanOrEqual(e.time + SWAP_TIME + TICK + 1e-9);
    // Chạm đất xong có thể đã nhích một bước và bị đẩy nhẹ.
    expect(dist(a, e.aTo)).toBeLessThan(20);
    expect(dist(c, e.bTo)).toBeLessThan(20);
  });

  it('luật chỉ ra 2 người thì đổi chỗ 2 người đó', () => {
    const b = battle([L('w2', 7)], [L('dm', 0), L('dm', 1), L('dr', 7)], 4);
    unit(b, 'L7').rage = 100;
    const { e } = until(b, 'swap');
    expect(e.a).not.toBe(e.b);
    expect(e.a.startsWith('R') && e.b.startsWith('R')).toBe(true);
    expect(unit(b, e.a).motion?.to).toEqual(e.aTo);
    expect(unit(b, e.b).motion?.to).toEqual(e.bTo);
  });
});

describe('decoy: bù nhìn', () => {
  it('hiện cạnh người tung, khiêu khích địch gần, không ra đòn, hết giờ thì nổ choáng (ccResist cưỡng được) rồi rời sân', () => {
    const b = battle([L('d', 7, 20)], [L('dm', 1), L('z', 2), L('dr', 7)], 2);
    while (b.time < 1.5) b.step();   // đợi địch tới gần
    const owner = unit(b, 'L7');
    owner.rage = 100;
    const { e: sp, step } = until(b, 'spawn');
    expect(sp.unit).toMatchObject({ spawn: 'decoy', owner: 'L7', heroId: 'd', side: 0 });
    expect(sp.unit.maxHp).toBe(Math.round(owner.maxHp * 50));
    expect(sp.unit.hp).toBe(sp.unit.maxHp);
    const decoy = unit(b, sp.unit.uid);
    expect(decoy.temp).toMatchObject({ kind: 'decoy', owner });
    expect(Math.abs(dist(sp, owner) - DECOY_GAP)).toBeLessThan(6);
    // Khiêu khích lên địch quanh bù nhìn, người gây là bù nhìn.
    const taunts = step.filter(x => x.t === 'status' && x.status === 'taunt');
    expect(taunts.length).toBeGreaterThan(0);
    for (const x of taunts) {
      if (x.t !== 'status') continue;
      expect(x.src).toBe(decoy.uid);
      expect(x.unit.startsWith('R')).toBe(true);
      expect(dist(unit(b, x.unit), decoy)).toBeLessThan(DECOY_TAUNT_RADIUS + 20);
    }
    // Chạy tới lúc bù nhìn rời sân.
    const seen: SimEvent[] = [];
    let gone: Extract<SimEvent, { t: 'despawn' }> | null = null;
    let last: SimEvent[] = [];
    while (!gone) {
      last = b.step();
      seen.push(...last);
      for (const x of last) if (x.t === 'despawn' && x.unit === decoy.uid) gone = x;
    }
    expect(seen.some(x => x.t === 'attack' && x.actor === decoy.uid)).toBe(false);
    expect(gone.reason).toBe('expire');
    expect(gone.time - sp.time).toBeGreaterThanOrEqual(3 - 1e-9);
    expect(gone.time - sp.time).toBeLessThanOrEqual(3 + TICK + 1e-9);
    // Nổ ngay trước khi rời sân: choáng mọi địch trong bán kính, z có ccResist chắc chắn cưỡng được.
    const i = last.findIndex(x => x.t === 'despawn' && x.unit === decoy.uid);
    const boom = last[i - 1];
    if (boom?.t !== 'impact') throw new Error('bù nhìn không nổ');
    expect(boom).toMatchObject({ actor: decoy.uid, skill: BURST_SKILL, ult: false });
    const byTarget = new Map(boom.hits.map(h => [h.target, h]));
    expect(byTarget.get('R2')).toEqual({ target: 'R2', kind: 'resist' });
    for (const uid of ['R1', 'R7']) {
      const h = byTarget.get(uid);
      if (h?.kind !== 'control') throw new Error(`${uid} không bị choáng`);
      expect(h.status).toBe('stun');
      expect(h.duration).toBeCloseTo(1.6, 6);
      expect(unit(b, uid).stunUntil).toBeCloseTo(boom.time + 1.6, 6);
    }
    expect(decoy.alive).toBe(false);
    expect(decoy.hp).toBe(0);
    expect(b.done).toBe(false);
  });

  it('vỡ thì cuối bước nổ choáng địch trong bán kính, gỡ khiêu khích, despawn broken; trận không kết thúc vì bù nhìn', () => {
    const b = battle([L('d2', 7, 10)], [L('dm', 1), L('dm', 2), L('dr', 7)], 3);
    while (b.time < 1.5) b.step();
    unit(b, 'L7').rage = 100;
    const { e: sp, step } = until(b, 'spawn');
    const decoy = unit(b, sp.unit.uid);
    const taunted = step.flatMap(x => (x.t === 'status' && x.status === 'taunt' ? [x.unit] : []));
    for (let i = 0; i < 10; i++) b.step();
    const hits: Hit[] = [];
    takeDamage(b, unit(b, 'R1'), decoy, decoy.hp, false, false, hits);
    expect(hits[0]).toMatchObject({ target: decoy.uid, kind: 'damage', died: true });
    const ev = b.step();
    const iBoom = ev.findIndex(x => x.t === 'impact' && x.actor === decoy.uid);
    const iGone = ev.findIndex(x => x.t === 'despawn' && x.unit === decoy.uid);
    expect(iBoom).toBeGreaterThanOrEqual(0);
    expect(iGone).toBeGreaterThan(iBoom);
    expect(ev[iGone]).toMatchObject({ reason: 'broken' });
    const boom = ev[iBoom]!;
    if (boom.t !== 'impact') throw new Error();
    expect(boom.skill).toBe(BURST_SKILL);
    // Đúng những địch còn sống trong bán kính 250 (vị trí sau bước là vị trí lúc nổ: nổ ở cuối bước).
    const inside = b.units.filter(u => u.alive && u.side === 1 && dist(u, decoy) <= 250).map(u => u.uid).sort();
    expect(boom.hits.map(h => h.target).sort()).toEqual(inside);
    for (const h of boom.hits) expect(h.kind).toBe('control');
    // Khiêu khích treo vào bù nhìn bị gỡ ngay.
    for (const uid of taunted) {
      expect(ev).toContainEqual({ t: 'status', time: b.time, unit: uid, status: 'taunt', until: b.time, src: decoy.uid });
      expect(unit(b, uid).statuses.some(s => s.kind === 'taunt' && s.src === decoy)).toBe(false);
    }
    expect(b.done).toBe(false);
    // Không nổ lần hai.
    for (let i = 0; i < 5; i++) expect(b.step().some(x => x.t === 'impact' && x.actor === decoy.uid)).toBe(false);
  });

  it('không bị hất, kéo', () => {
    const b = battle([L('a', 7)], [L('dm', 1)]);
    b.step();
    const owner = unit(b, 'R1');
    const decoy = b.spawn({ kind: 'decoy', side: 1, owner, def: heroes.dm!, x: 360, y: 500, level: 1, until: 99, hp: 100 });
    knock(b, unit(b, 'L7'), decoy, 120);
    expect(decoy.motion).toBeNull();
  });
});

describe('summon: triệu hồi', () => {
  it('sinh count đơn vị quanh người tung, chỉ số theo cấp sao người tung nhân statPct, chỉ đánh thường, hết giờ rời sân', () => {
    const b = battle([L('s', 7, 10, { star: 3 })], [L('dm', 1)], 5);
    const owner = unit(b, 'L7');
    owner.rage = 100;
    const { step } = until(b, 'spawn');
    const spawns = step.filter((x): x is Extract<SimEvent, { t: 'spawn' }> => x.t === 'spawn');
    expect(spawns).toHaveLength(2);
    const raw = heroStats(heroes.a!, { level: 10, star: 3 }, content.progression);
    for (const sp of spawns) {
      expect(sp.unit).toMatchObject({ spawn: 'summon', owner: 'L7', heroId: 'a', level: 10, side: 0 });
      expect(sp.unit.stats.atk).toBe(Math.round(raw.atk * 0.5));
      expect(sp.unit.maxHp).toBe(Math.round(Math.round(raw.hp * 0.5) * HP_SCALE));
      expect(Math.abs(dist(sp, owner) - SUMMON_GAP)).toBeLessThan(6);
    }
    expect(spawns[0]!.x).toBeLessThan(spawns[1]!.x);
    const summons = spawns.map(sp => unit(b, sp.unit.uid));
    // Đầy nộ cũng không tung tuyệt kỹ.
    for (const u of summons) u.rage = 100;
    const seen: SimEvent[] = [];
    const left = new Set(summons.map(u => u.uid));
    const gone: Extract<SimEvent, { t: 'despawn' }>[] = [];
    while (left.size) {
      for (const x of b.step()) {
        seen.push(x);
        if (x.t === 'despawn' && left.has(x.unit)) { left.delete(x.unit); gone.push(x); }
      }
    }
    const attacks = seen.filter(x => x.t === 'attack' && summons.some(u => u.uid === x.actor));
    expect(attacks.length).toBeGreaterThan(0);
    expect(attacks.every(x => x.t === 'attack' && !x.ult)).toBe(true);
    for (const g of gone) {
      expect(g.reason).toBe('expire');
      expect(g.time - spawns[0]!.time).toBeGreaterThanOrEqual(4 - 1e-9);
      expect(g.time - spawns[0]!.time).toBeLessThanOrEqual(4 + TICK + 1e-9);
    }
  });

  it('người thật một phe gục hết thì trận kết thúc dù đơn vị tạm phe đó còn sống', () => {
    const b = battle([L('s', 7, 10)], [L('dm', 1)], 6);
    const owner = unit(b, 'L7');
    owner.rage = 100;
    until(b, 'spawn');
    const summons = b.units.filter(u => u.temp);
    expect(summons).toHaveLength(2);
    takeDamage(b, unit(b, 'R1'), owner, owner.hp, false, false, []);
    const ev = b.step();
    expect(b.done).toBe(true);
    expect(b.winner).toBe(1);
    expect(ev.at(-1)).toMatchObject({ t: 'end', winner: 1 });
    expect(summons.every(u => u.alive)).toBe(true);
  });

  it('đơn vị triệu hồi gục vì sát thương thì despawn broken cuối bước, không tính thắng thua', () => {
    const b = battle([L('s', 7, 10)], [L('dm', 1)], 7);
    unit(b, 'L7').rage = 100;
    until(b, 'spawn');
    const [s1, s2] = b.units.filter(u => u.temp);
    takeDamage(b, unit(b, 'R1'), s1!, s1!.hp, false, false, []);
    takeDamage(b, unit(b, 'R1'), s2!, s2!.hp, false, false, []);
    const ev = b.step();
    expect(ev.filter(x => x.t === 'despawn')).toEqual([
      { t: 'despawn', time: b.time, unit: s1!.uid, reason: 'broken' },
      { t: 'despawn', time: b.time, unit: s2!.uid, reason: 'broken' }
    ]);
    expect(b.done).toBe(false);
  });
});

describe('dashBack: lùi về', () => {
  it('đánh xong lùi về ô xuất phát, phát dash reason back trước impact', () => {
    const b = battle([L('r', 1, 5)], [L('dm', 1)], 8);
    const r = unit(b, 'L1');
    r.rage = 100;
    const { e, step } = until(b, 'dash', x => x.reason === 'back');
    expect(e).toMatchObject({ actor: 'L1', target: null, to: { x: 360, y: 790 } });
    expect(r.home).toEqual({ x: 360, y: 790 });
    expect(e.duration).toBeCloseTo(Math.min(0.5, Math.max(0.15, dist(e.from, e.to) / BACK_SPEED)), 9);
    const iDash = step.indexOf(e);
    const iHit = step.findIndex(x => x.t === 'impact' && x.actor === 'L1' && x.ult);
    expect(iHit).toBeGreaterThan(iDash);
    expect(r.state).toBe('dash');
    land(b, r);
    expect(dist(r, r.home)).toBeLessThan(15);
  });
});

describe('multiRevive: hồi sinh nhiều người', () => {
  it('hồi count đồng đội thật đã gục, mỗi người một lần mỗi trận, đứng dậy tại chỗ', () => {
    const b = battle([L('a', 0), L('t', 1), L('m', 2), L('v', 7, 10)], [L('dm', 4)], 9);
    const foe = unit(b, 'R4');
    const v = unit(b, 'L7');
    b.step();
    const dead = ['L0', 'L1', 'L2'].map(uid => unit(b, uid));
    for (const u of dead) takeDamage(b, foe, u, u.hp, false, false, []);
    const summon = b.spawn({ kind: 'summon', side: 0, owner: v, heroId: 'a', x: 300, y: 1000, level: 1, until: 99 });
    takeDamage(b, foe, summon, summon.hp, false, false, []);
    const where = dead.map(u => ({ x: u.x, y: u.y }));
    v.rage = 100;
    const { e } = until(b, 'impact', x => x.actor === 'L7' && x.ult);
    const revives = e.hits.filter(h => h.kind === 'revive');
    expect(revives).toEqual([
      { target: 'L0', kind: 'revive', hp: Math.round(dead[0]!.maxHp * 0.4) },
      { target: 'L1', kind: 'revive', hp: Math.round(dead[1]!.maxHp * 0.4) }
    ]);
    expect(dead.map(u => u.alive)).toEqual([true, true, false]);
    expect(summon.alive).toBe(false);
    expect({ x: dead[0]!.x, y: dead[0]!.y }).toEqual(where[0]);
    expect(dead[0]!.busyUntil).toBeCloseTo(e.time + REVIVE_STAND, 9);
    // Hạ L0 lần nữa: lần tung sau chỉ còn L2 được hồi.
    takeDamage(b, foe, dead[0]!, dead[0]!.hp, false, false, []);
    v.rage = 100;
    const next = until(b, 'impact', x => x.actor === 'L7' && x.ult).e;
    expect(next.hits.filter(h => h.kind === 'revive').map(h => h.target)).toEqual(['L2']);
    expect(dead[0]!.alive).toBe(false);
  });
});

describe('knock: hất và kéo', () => {
  it('distance âm kéo mục tiêu về phía người tung', () => {
    const b = battle([L('p', 7)], [L('dm', 1)], 10);
    const p = unit(b, 'L7');
    p.rage = 100;
    const { e } = until(b, 'knockback');
    expect(e).toMatchObject({ unit: 'R1', actor: 'L7' });
    expect(dist(e.from, e.to)).toBeCloseTo(120, 6);
    expect(dist(e.from, p) - dist(e.to, p)).toBeCloseTo(120, 0);
    expect(e.duration).toBeCloseTo(knockTime(120), 9);
  });

  it('kéo quá đà thì dừng ở sát thân người tung', () => {
    const b = battle([L('p2', 7)], [L('dm', 1)], 11);
    const p = unit(b, 'L7');
    p.rage = 100;
    const { e } = until(b, 'knockback');
    const t = unit(b, 'R1');
    expect(dist(e.to, p)).toBeCloseTo(p.radius + t.radius, 0);
  });

  it('hất xa bay lâu hơn KNOCK_TIME nhưng không quá KNOCK_MAX_TIME; boss chỉ bị một nửa', () => {
    const b = battle([L('f', 7)], [L('dm', 1)], 12);
    unit(b, 'L7').rage = 100;
    const { e } = until(b, 'knockback');
    expect(dist(e.from, e.to)).toBeCloseTo(260, 6);
    expect(e.duration).toBeGreaterThan(KNOCK_TIME);
    expect(e.duration).toBeLessThanOrEqual(KNOCK_MAX_TIME);
    const boss = battle([L('f', 7)], [L('dm', 1, 1, { boss: true })], 12);
    unit(boss, 'L7').rage = 100;
    const kb = until(boss, 'knockback').e;
    expect(dist(kb.from, kb.to)).toBeCloseTo(130, 6);
  });
});

// Bất biến

const POOL = ['a', 'b', 't', 'm', 'c', 'w', 'w2', 'd', 'd2', 's', 'r', 'v', 'p', 'f'];

function randomTeam(rng: Rng): UnitInput[] {
  const n = 1 + rng.int(5);
  const ids = [...POOL];
  const cells = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const team: UnitInput[] = [];
  for (let i = 0; i < n; i++) {
    const heroId = ids.splice(rng.int(ids.length), 1)[0]!;
    const cell = cells.splice(rng.int(cells.length), 1)[0]!;
    team.push({ heroId, cell, level: 1 + rng.int(40), star: 1 + rng.int(7), boss: rng.chance(0.1) });
  }
  return team;
}

describe('Bất biến 300 trận ngẫu nhiên có hiệu ứng di chuyển, đơn vị tạm', () => {
  it('máu trong [0, max], nộ trong [0, 100], thời gian tăng, kết thúc đúng, tất định', { timeout: 60_000 }, () => {
    const rng = new Rng(3003);
    const count: Record<string, number> = {};
    const bump = (k: string) => { count[k] = (count[k] ?? 0) + 1; };
    for (let i = 0; i < 300; i++) {
      const input: BattleInput = { seed: rng.int(1e9), left: { units: randomTeam(rng) }, right: { units: randomTeam(rng) } };
      let log;
      if (i % 10 === 0) {
        // Chạy từng bước: vị trí luôn trong sân, máu nộ trong khoảng; rồi so với chạy một mạch để thấy tất định.
        const b = new Battle(input, content);
        const bad: string[] = [];
        const e = 1e-6;
        while (!b.done) {
          b.step();
          for (const u of b.units) {
            if (!u.alive) continue;
            if (u.x < FIELD.minX - e || u.x > FIELD.maxX + e || u.y < FIELD.minY - e || u.y > FIELD.maxY + e
              || !(u.hp > 0 && u.hp <= u.maxHp) || u.rage < 0 || u.rage > 100) bad.push(`${b.time} ${u.uid} ${u.x},${u.y} ${u.hp} ${u.rage}`);
          }
        }
        expect(bad).toEqual([]);
        log = b.result();
        expect(simulateBattle(input, content)).toEqual(log);
      } else {
        log = simulateBattle(input, content);
      }
      const maxHp: Record<string, number> = Object.fromEntries(log.units.map(u => [u.uid, u.maxHp]));
      const kind = new Map<string, string>();
      const alive = new Set(log.units.filter(u => !u.spawn).map(u => u.uid));
      const died = new Set<string>();
      let last = 0;
      log.events.forEach((e, k) => {
        expect(e.time).toBeGreaterThanOrEqual(last);
        last = e.time;
        switch (e.t) {
          case 'attack':
            expect(alive.has(e.actor)).toBe(true);
            expect(kind.get(e.actor)).not.toBe('decoy');
            if (kind.has(e.actor)) expect(e.ult).toBe(false);
            break;
          case 'spawn':
            bump(`spawn_${e.unit.spawn}`);
            expect(['summon', 'decoy']).toContain(e.unit.spawn);
            expect(alive.has(e.unit.owner!)).toBe(true);
            expect(e.unit.hp).toBe(e.unit.maxHp);
            kind.set(e.unit.uid, e.unit.spawn!);
            alive.add(e.unit.uid);
            break;
          case 'despawn':
            bump(`despawn_${e.reason}`);
            expect(kind.has(e.unit)).toBe(true);
            if (e.reason === 'expire') expect(alive.has(e.unit)).toBe(true);
            else expect(died.has(e.unit)).toBe(true);
            alive.delete(e.unit);
            break;
          case 'swap':
            bump('swap');
            expect(e.a).not.toBe(e.b);
            expect(alive.has(e.a) && alive.has(e.b)).toBe(true);
            expect(e.duration).toBe(0.3);
            break;
          case 'dash':
            if (e.reason === 'back') bump('back');
            expect(alive.has(e.actor)).toBe(true);
            break;
          case 'knockback':
            bump('knock');
            expect(alive.has(e.unit)).toBe(true);
            expect(kind.get(e.unit)).not.toBe('decoy');
            break;
          case 'impact': case 'pulse': {
            if (e.t === 'impact' && e.skill === BURST_SKILL) {
              bump('burst');
              expect(kind.get(e.actor)).toBe('decoy');
              expect(log.events[k + 1]).toMatchObject({ t: 'despawn', unit: e.actor });
            }
            for (const h of e.hits) {
              if (h.kind === 'revive') {
                bump('revive');
                expect(alive.has(h.target)).toBe(false);
                expect(kind.has(h.target)).toBe(false);
                expect(h.hp).toBeGreaterThan(0);
                expect(h.hp).toBeLessThanOrEqual(maxHp[h.target]!);
                alive.add(h.target);
              }
              if (h.kind === 'damage' || h.kind === 'heal') {
                expect(h.hp).toBeGreaterThanOrEqual(0);
                expect(h.hp).toBeLessThanOrEqual(maxHp[h.target]!);
              }
              if (h.kind === 'damage') {
                expect(h.amount).toBeGreaterThan(0);
                expect(h.rage).toBeGreaterThanOrEqual(0);
                expect(h.rage).toBeLessThanOrEqual(100);
                if (h.died) { alive.delete(h.target); died.add(h.target); }
              }
              if (h.kind === 'control') expect(h.duration).toBeGreaterThan(0);
            }
            break;
          }
        }
      });
      expect(log.duration).toBeLessThanOrEqual(DEFAULT_MAX_TIME + 1e-6);
      expect(log.events.at(-1)).toEqual({ t: 'end', time: log.duration, winner: log.winner });
      for (const u of log.units) expect(alive.has(u.uid)).toBe(log.finalHp[u.uid]! > 0);
      // Kết thúc trước giờ: phe thua hết người thật, phe thắng còn người thật (đơn vị tạm không tính).
      if (log.duration < DEFAULT_MAX_TIME - 1e-6) {
        const real = log.units.filter(u => !u.spawn);
        expect(real.filter(u => u.side !== log.winner).every(u => log.finalHp[u.uid] === 0)).toBe(true);
        expect(real.some(u => u.side === log.winner && log.finalHp[u.uid]! > 0)).toBe(true);
      }
    }
    // Mọi hiệu ứng đều thật sự chạy trong mẫu.
    for (const k of ['spawn_summon', 'spawn_decoy', 'despawn_expire', 'despawn_broken', 'swap', 'back', 'knock', 'burst', 'revive']) {
      expect(count[k] ?? 0, k).toBeGreaterThan(0);
    }
  });
});
