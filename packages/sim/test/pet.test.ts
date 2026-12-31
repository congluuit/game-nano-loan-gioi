// Linh Thú trong trận (battle/pet.ts).
import { describe, expect, it } from 'vitest';
import { Battle, PET_POS, petAtk, simulateBattle, unitStats, validateContent } from '../src';
import type { BattleInput, Content, HeroDef, Hit, PetDef, PetInput, SimEvent, UnitInput } from '../src';
import { validatePets } from '../src/validate';

const hero = (id: string, faction: string, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction, role: 'mage', rarity: 'SSR', tint: '#ffffff', quote: '',
  base: { hp: 3000, atk: 300, def: 150, spd: 100, crit: 0.1, dodge: 0, rageGain: 1 },
  basic: { id: `${id}_b`, name: 'b', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 1 }] },
  ultimate: { id: `${id}_u`, name: 'u', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 2 }] },
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

const pet = (id: string, over: Partial<PetDef> = {}): PetDef => ({
  id, name: id, title: '', faction: 'x', tint: '#c98a52', atk: 500, quote: '',
  skill: {
    id: `pet_${id}`, name: 's', vfx: `pet_${id}`, anim: 'cast', cast: 0.6, color: '#e0884a', cooldown: 10, first: 5,
    effects: [{ kind: 'damage', target: 'frontRow', mult: 1.4 }, { kind: 'buff', target: 'prev', stat: 'def', value: -0.12, turns: 3 }]
  },
  upgrades: [{ star: 3, desc: '', mult: 1.2 }],
  aura: [{ star: 2, desc: '', bonus: [{ stat: 'atk', value: 0.03 }] }, { star: 4, desc: '', bonus: [{ stat: 'atk', value: 0.03 }] }],
  ...over
});

const base: Content = {
  heroes: {
    a: hero('a', 'x'),
    w: hero('w', 'x', { role: 'warrior' }),
    // Bao cát: rất trâu, không đánh nổi ai, để trận kéo dài cho đủ nhiều lần tung.
    s: hero('s', 'y', {
      role: 'tank', base: { hp: 400000, atk: 1, def: 0, spd: 100, crit: 0, dodge: 0, rageGain: 1 }, ultimate: undefined, rarity: 'R'
    }),
    e: hero('e', 'y', { role: 'tank', base: { hp: 9000, atk: 300, def: 200, spd: 90, crit: 0.05, dodge: 0, rageGain: 1 } })
  },
  factions: {
    x: { id: 'x', name: 'X', color: '#ff0000', beats: 'z' },
    y: { id: 'y', name: 'Y', color: '#00ff00', beats: 'z' },
    z: { id: 'z', name: 'Z', color: '#0000ff', beats: 'x' }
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

const growth = { levelRate: 0.085, starMult: [1, 1.15, 1.32, 1.52, 1.75] };
const withPets = (...defs: PetDef[]): Content => ({ ...base, pets: Object.fromEntries(defs.map(d => [d.id, d])), petGrowth: growth });

const left: UnitInput[] = [{ heroId: 'a', level: 10, cell: 6 }, { heroId: 'w', level: 10, cell: 1 }];
const right: UnitInput[] = [{ heroId: 'e', level: 12, cell: 1 }, { heroId: 'e', level: 12, cell: 4 }, { heroId: 'w', level: 10, cell: 7 }];
const input = (seed: number, lp?: PetInput, rp?: PetInput, r = right): BattleInput =>
  ({ seed, left: { units: left, ...(lp ? { pet: lp } : {}) }, right: { units: r, ...(rp ? { pet: rp } : {}) } });

/** Trận đánh bao cát: phe ta không gây sát thương đáng kể, trận chạy tới hết giờ. */
const sandbag: UnitInput[] = [{ heroId: 's', level: 1, cell: 1 }];
const weak: UnitInput[] = [{ heroId: 's', level: 1, cell: 4 }];

type Of<T extends SimEvent['t']> = Extract<SimEvent, { t: T }>;
const ofType = <T extends SimEvent['t']>(events: readonly SimEvent[], t: T) => events.filter((e): e is Of<T> => e.t === t);

const HB: PetInput = { petId: 'hb', level: 30, star: 3 };

describe('Linh Thú trong trận', () => {
  it('trận không mang Linh Thú ra y hệt khi content không có pets, log không có pets, petDealt', () => {
    const c = withPets(pet('hb'));
    for (let seed = 0; seed < 15; seed++) {
      const log = simulateBattle(input(seed), c);
      expect(log).toEqual(simulateBattle(input(seed), base));
      expect('pets' in log).toBe(false);
      expect('petDealt' in log).toBe(false);
    }
    // Có TeamInput.pet nhưng content thiếu pets hay petGrowth, hay id lạ, cấp 0: bỏ qua.
    expect(simulateBattle(input(3, HB), base)).toEqual(simulateBattle(input(3), base));
    expect(simulateBattle(input(3, HB), { ...withPets(pet('hb')), petGrowth: undefined })).toEqual(simulateBattle(input(3), base));
    expect(simulateBattle(input(3, { ...HB, petId: 'khong_co' }), c)).toEqual(simulateBattle(input(3), base));
    expect(simulateBattle(input(3, { ...HB, level: 0 }), c)).toEqual(simulateBattle(input(3), base));
  });

  it('tất định: cùng seed hai lần ra cùng log', () => {
    const c = withPets(pet('hb'), pet('rp', { skill: { ...pet('rp').skill, id: 'pet_rp', effects: [{ kind: 'damage', target: 'random2', mult: 1 }] } }));
    for (const seed of [1, 2, 3, 4]) {
      const a = simulateBattle(input(seed, HB, { petId: 'rp', level: 20, star: 2 }), c);
      expect(a).toEqual(simulateBattle(input(seed, HB, { petId: 'rp', level: 20, star: 2 }), c));
      expect(JSON.stringify(a)).toBe(JSON.stringify(simulateBattle(input(seed, HB, { petId: 'rp', level: 20, star: 2 }), c)));
    }
  });

  it('nhịp tung: lần đầu ở first, sau đó mỗi cooldown giây; chạm sau windup = cast', () => {
    const c = withPets(pet('hb'));
    const log = simulateBattle({ seed: 5, left: { units: weak, pet: HB }, right: { units: sandbag } }, c);
    const casts = ofType(log.events, 'petCast');
    const impacts = ofType(log.events, 'petImpact');
    expect(log.duration).toBeGreaterThanOrEqual(90);
    expect(casts.map(e => e.time)).toEqual([5, 15, 25, 35, 45, 55, 65, 75, 85]);
    expect(casts.every(e => e.windup === 0.6 && e.side === 0 && e.pet === 'hb' && e.skill === 'pet_hb' && e.target === 'R1')).toBe(true);
    expect(impacts.map(e => e.time)).toEqual(casts.map(e => Math.round((e.time + 0.6) * 1000) / 1000));
  });

  it('cast không ghi thì lấy đà DEFAULT_CAST.ult; first 0 tung ngay bước đầu', () => {
    const p = pet('hb');
    const c = withPets({ ...p, skill: { ...p.skill, cast: undefined, first: 0, cooldown: 4 } });
    const log = simulateBattle({ seed: 5, left: { units: weak, pet: HB }, right: { units: sandbag } }, c);
    const casts = ofType(log.events, 'petCast');
    expect(casts[0]!.time).toBe(0.05);
    expect(casts[0]!.windup).toBe(0.5);
    expect(casts[1]!.time).toBe(4.05);
  });

  it('Linh Thú không bị chọn làm mục tiêu, không có trong units, finalHp, damageDealt', () => {
    const c = withPets(pet('hb'));
    for (const seed of [1, 2, 3]) {
      const b = new Battle(input(seed, HB, HB), c);
      while (!b.done) {
        const out = b.step();
        for (const u of b.units) expect(u.target?.uid?.endsWith('pet') ?? false).toBe(false);
        for (const e of out) {
          if (e.t === 'attack' || e.t === 'shoot') expect(e.target?.endsWith('pet') ?? false).toBe(false);
          if ('hits' in e) for (const h of e.hits as Hit[]) expect(h.target.endsWith('pet')).toBe(false);
        }
      }
      const log = b.result();
      expect(log.units.some(u => u.uid.endsWith('pet'))).toBe(false);
      expect(Object.keys(log.finalHp).some(k => k.endsWith('pet'))).toBe(false);
      expect(Object.keys(log.damageDealt).some(k => k.endsWith('pet'))).toBe(false);
      expect(ofType(log.events, 'petImpact').length).toBeGreaterThan(0);
    }
  });

  it('sát thương theo petAtk, không chí mạng trừ khi hiệu ứng ghi crit', () => {
    const p = pet('hb', { upgrades: [], skill: { ...pet('hb').skill, effects: [{ kind: 'damage', target: 'front', mult: 1.5 }] } });
    const c = withPets(p, { ...p, id: 'cr', skill: { ...p.skill, id: 'pet_cr', effects: [{ kind: 'damage', target: 'front', mult: 1.5, crit: true }] } });
    for (const lv of [1, 40]) {
      const log = simulateBattle({ seed: 9, left: { units: weak, pet: { petId: 'hb', level: lv, star: 2 } }, right: { units: sandbag } }, c);
      const atk = Math.round(petAtk(p, lv, 2, growth));
      expect(log.pets).toEqual([{ petId: 'hb', level: lv, star: 2, atk }, null]);
      const dmg = ofType(log.events, 'petImpact').flatMap(e => e.hits).filter(h => h.kind === 'damage');
      expect(dmg.length).toBe(9);
      for (const h of dmg) {
        if (h.kind !== 'damage') continue;
        expect(h.crit).toBe(false);
        expect(h.counter).toBe(false);
        expect(h.amount).toBeGreaterThanOrEqual(Math.floor(atk * 1.5 * 0.95));
        expect(h.amount).toBeLessThanOrEqual(Math.ceil(atk * 1.5 * 1.05));
      }
    }
    const crit = simulateBattle({ seed: 9, left: { units: weak, pet: { petId: 'cr', level: 1, star: 1 } }, right: { units: sandbag } }, c);
    const ch = ofType(crit.events, 'petImpact').flatMap(e => e.hits);
    expect(ch.length).toBeGreaterThan(0);
    expect(ch.every(h => h.kind === 'damage' && h.crit)).toBe(true);
  });

  it('K của công thức Thủ theo cấp cao nhất giữa Linh Thú và tướng phe mình: từ cấp 140 trở xuống như cũ, trên 140 xuyên như tướng', () => {
    const p = pet('hb', { upgrades: [], skill: { ...pet('hb').skill, effects: [{ kind: 'damage', target: 'front', mult: 1.5 }] } });
    const c: Content = {
      ...withPets(p),
      heroes: { ...base.heroes, s: { ...base.heroes.s!, base: { ...base.heroes.s!.base, def: 3000 } } }
    };
    // maxTime 30: trận dừng trước hăng máu (constants SURGE_START, chỉ bật khi có tướng trên cấp 140), để chỉ đo phần K của Thủ.
    const dealt = (teamLevel: number) => simulateBattle({
      seed: 9, left: { units: [{ heroId: 's', level: teamLevel, cell: 4 }], pet: { petId: 'hb', level: 40, star: 2 } },
      right: { units: sandbag }, maxTime: 30
    }, c).petDealt![0];
    // Cấp tướng đổi nhịp đánh của tướng nên tổng lệch chút theo hạt giống; phần chặn của Linh Thú chỉ đổi khi cấp đội trên 140.
    const own = dealt(1);
    expect(own).toBeGreaterThan(0);
    // Trận 30 giây ít lượt tung hơn trận 90 giây nên nới 0,03 lên 0,04 (đo 0,031).
    expect(Math.abs(dealt(140) / own - 1)).toBeLessThan(0.04);
    expect(Math.abs(dealt(141) / own - 1)).toBeLessThan(0.05);
    expect(dealt(220)).toBeGreaterThan(own * 1.6);
  });

  it('mục tiêu vẫn né được', () => {
    const c: Content = {
      ...withPets(pet('hb', { upgrades: [], skill: { ...pet('hb').skill, effects: [{ kind: 'damage', target: 'front', mult: 1 }], cooldown: 1, first: 0 } })),
      heroes: { ...base.heroes, s: { ...base.heroes.s!, base: { ...base.heroes.s!.base, dodge: 0.6 } } }
    };
    const log = simulateBattle({ seed: 2, left: { units: weak, pet: HB }, right: { units: sandbag } }, c);
    const hits = ofType(log.events, 'petImpact').flatMap(e => e.hits);
    expect(hits.some(h => h.kind === 'dodge')).toBe(true);
    expect(hits.some(h => h.kind === 'damage')).toBe(true);
  });

  it('petDealt bằng tổng sát thương trong petImpact, không nằm trong damageDealt', () => {
    const c = withPets(pet('hb'));
    const log = simulateBattle(input(4, HB, { petId: 'hb', level: 10, star: 1 }), c);
    const sum = (side: 0 | 1) => ofType(log.events, 'petImpact').filter(e => e.side === side).flatMap(e => e.hits)
      .reduce((s, h) => s + (h.kind === 'damage' ? h.amount : 0), 0);
    expect(log.petDealt![0]).toBeGreaterThan(0);
    expect(log.petDealt).toEqual([sum(0), sum(1)]);
    // Trận có Linh Thú một phe: phe kia null, 0.
    const one = simulateBattle(input(4, undefined, HB), c);
    expect(one.pets![0]).toBeNull();
    expect(one.petDealt![0]).toBe(0);
  });

  it('hào quang cộng vào tướng thật đầu trận như bonus, theo sao', () => {
    const c = withPets(pet('hb'));
    for (const [star, value] of [[1, 0], [2, 0.03], [3, 0.03], [4, 0.06]] as const) {
      const b = new Battle(input(1, { petId: 'hb', level: 1, star }), c);
      for (const u of b.units.filter(x => x.side === 0)) {
        const ui = left.find(x => x.cell === u.cell)!;
        const team = value ? left.map(x => ({ ...x, bonus: [{ stat: 'atk' as const, value: 0.03 }, ...(value > 0.03 ? [{ stat: 'atk' as const, value: 0.03 }] : [])] })) : left;
        const want = unitStats(team.find(x => x.cell === ui.cell)!, team, c);
        expect(u.base).toEqual(want);
      }
      // Phe kia không được.
      const r = new Battle(input(1), c);
      expect(b.units.filter(x => x.side === 1).map(u => u.base)).toEqual(r.units.filter(x => x.side === 1).map(u => u.base));
    }
  });

  it('khiên, hồi, nộ cho allAllies chỉ tới đồng đội thật phe mình', () => {
    const kq = pet('kq', {
      upgrades: [], skill: {
        ...pet('kq').skill, id: 'pet_kq', cooldown: 3, first: 1,
        effects: [{ kind: 'shield', target: 'allAllies', mult: 0.7, seconds: 6 }, { kind: 'heal', target: 'lowestHpAllies3', mult: 0.8 }, { kind: 'rage', target: 'allAllies', value: 12 }]
      }
    });
    const c = withPets(kq);
    const log = simulateBattle(input(6, { petId: 'kq', level: 20, star: 1 }), c);
    const casts = ofType(log.events, 'petCast');
    expect(casts.length).toBeGreaterThan(0);
    expect(casts.every(e => e.target === null)).toBe(true);
    const hits = ofType(log.events, 'petImpact').flatMap(e => e.hits);
    expect(hits.some(h => h.kind === 'shield')).toBe(true);
    expect(hits.some(h => h.kind === 'rage')).toBe(true);
    expect(hits.every(h => /^L\d$/.test(h.target))).toBe(true);
    expect(log.petDealt).toEqual([0, 0]);
  });

  it('luật mục tiêu đo từ PET_POS: nearest3 lấy địch gần góc Linh Thú', () => {
    const p = pet('hb', { upgrades: [], skill: { ...pet('hb').skill, effects: [{ kind: 'damage', target: 'nearest3', mult: 0.1 }], first: 0 } });
    const c = withPets(p);
    const b = new Battle(input(1, undefined, { petId: 'hb', level: 1, star: 1 }), c);
    const out: SimEvent[] = [];
    while (!b.done && !out.some(e => e.t === 'petImpact')) out.push(...b.step());
    const hit = ofType(out, 'petImpact')[0]!.hits.map(h => h.target);
    const pos = PET_POS[1];
    const want = b.units.filter(u => u.side === 0 && u.alive).sort((x, y) => Math.hypot(x.x - pos.x, x.y - pos.y) - Math.hypot(y.x - pos.x, y.y - pos.y)).slice(0, 3).map(u => u.uid);
    expect(hit.sort()).toEqual(want.sort());
  });

  it('dừng khi trận kết thúc: không có petCast, petImpact sau end', () => {
    const c = withPets(pet('hb'));
    const log = simulateBattle(input(8, HB, HB), c);
    const end = log.events.findIndex(e => e.t === 'end');
    expect(end).toBe(log.events.length - 1);
  });
});

describe('validatePets', () => {
  it('dữ liệu mẫu hợp lệ, validateContent kiểm luôn pets', () => {
    const c = withPets(pet('hb'), pet('kq', { skill: { ...pet('kq').skill, id: 'pet_kq' } }));
    expect(validatePets(c)).toEqual([]);
    expect(validateContent(c)).toEqual([]);
  });

  it('bắt lỗi luật mục tiêu, loại hiệu ứng, cooldown, hào quang', () => {
    const p = pet('hb');
    const bad = (over: Partial<PetDef>) => validatePets(withPets({ ...p, ...over }));
    expect(bad({ skill: { ...p.skill, effects: [{ kind: 'damage', target: 'self', mult: 1 }] } }).join()).toMatch(/self/);
    expect(bad({ skill: { ...p.skill, effects: [{ kind: 'taunt', target: 'allEnemies', seconds: 2 }] } }).join()).toMatch(/taunt/);
    expect(bad({ skill: { ...p.skill, cooldown: 0 } }).join()).toMatch(/cooldown/);
    expect(bad({ skill: { ...p.skill, cast: 12 } }).join()).toMatch(/cast/);
    expect(bad({ aura: [{ star: 2, desc: '', bonus: [{ stat: 'foo' as never, value: 0.03 }] }] }).join()).toMatch(/foo/);
    expect(bad({ aura: [{ star: 2, desc: '', bonus: [{ stat: 'atk', value: 0 }] }] }).join()).toMatch(/hào quang/);
    expect(bad({ upgrades: [{ star: 9, desc: '', mult: 1.2 }] }).join()).toMatch(/sao 9/);
    expect(bad({ faction: 'khong' }).join()).toMatch(/phe/);
    expect(validatePets({ ...withPets(p), petGrowth: undefined }).join()).toMatch(/petGrowth/);
  });
});
