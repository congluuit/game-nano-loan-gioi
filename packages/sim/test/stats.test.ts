// Chỉ số tướng theo tiến trình và lực chiến. Sim không phụ thuộc @nxt/data nên dựng tướng mẫu ở đây;
// bản chạy trên toàn bộ tướng thật nằm ở packages/data/test/balance.test.ts.
import { describe, expect, it } from 'vitest';
import { heroStats, powerOf, teamPower, unitStats } from '../src';
import type { Content, Growth, HeroDef, ProgressionDef, Rarity, Stats, UnitInput } from '../src';

const prog: ProgressionDef = {
  starStart: { R: 1, SR: 2, SSR: 3, UR: 3 },
  starMult: [0, 1, 1.12, 1.26, 1.42, 1.6, 1.8, 2.02, 2.26, 2.52, 2.8],
  rarityMult: { R: 0.82, SR: 0.91, SSR: 1, UR: 1 },
  transcendMult: [1, 1.12, 1.24, 1.36, 1.48, 1.6],
  levelStatRate: 0.085,
  critPerStar: 0.005,
  dodgePerStar: 0.005,
  awakenStatRate: 0.1
};

const hero = (id: string, rarity: Rarity, base: Stats, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role: 'warrior', rarity, tint: '#ffffff', quote: '',
  base,
  basic: { id: `${id}_b`, name: 'b', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'front', mult: 1 }] },
  ultimate: { id: `${id}_u`, name: 'u', vfx: 'melee', color: '#ffffff', effects: [{ kind: 'damage', target: 'frontRow', mult: 2 }] },
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});

// Ba bậc, chỉ số gốc đủ kiểu: máu dày, công cao, nhanh, chí mạng cao.
const heroes: HeroDef[] = [
  hero('r_tank', 'R', { hp: 4200, atk: 260, def: 220, spd: 85, crit: 0.05, dodge: 0.02, rageGain: 1 }),
  hero('sr_mage', 'SR', { hp: 2600, atk: 520, def: 110, spd: 105, crit: 0.12, dodge: 0.05, rageGain: 1.2 }),
  hero('ssr_assassin', 'SSR', { hp: 2900, atk: 610, def: 120, spd: 140, crit: 0.25, dodge: 0.15, rageGain: 1 }),
  hero('ssr_support', 'SSR', { hp: 3300, atk: 380, def: 160, spd: 110, crit: 0.08, dodge: 0.08, rageGain: 1.5 })
];

const content: Content = {
  heroes: Object.fromEntries(heroes.map(h => [h.id, h])),
  factions: { x: { id: 'x', name: 'X', color: '#ff0000', beats: 'x' } },
  formations: [{ id: 'row', name: 'row', sub: '', shapes: [[0, 1, 2]], bonus: [{ stat: 'hp', value: 0.1 }] }],
  bonds: [],
  progression: prog
};

const STAR_MAX: Record<Rarity, number> = { R: 5, SR: 7, SSR: 10, UR: 10 };
const power = (def: HeroDef, g: Growth) => powerOf(heroStats(def, g, prog));

describe('heroStats', () => {
  const ssr = heroes[2]!;

  it('khớp công thức với số cụ thể', () => {
    // SSR cấp 30, 5 sao: hệ số 1 × (1 + 0,085 × 29) × 1,6 = 5,544.
    const s = heroStats(ssr, { level: 30, star: 5 }, prog);
    expect(s.hp).toBe(Math.round(2900 * 5.544));
    expect(s.atk).toBe(Math.round(610 * 5.544));
    expect(s.def).toBe(Math.round(120 * 5.544));
    expect(s.spd).toBeCloseTo(140 + 29 * 0.5);
    expect(s.crit).toBeCloseTo(0.25 + 0.005 * 4);
    expect(s.dodge).toBeCloseTo(0.15 + 0.005 * 4);
    expect(s.rageGain).toBe(1);
    expect({ hp: s.hp, atk: s.atk, def: s.def }).toEqual({ hp: 16078, atk: 3382, def: 665 });

    // R cấp 1 sao khởi điểm: chỉ nhân hệ số bậc 0,82.
    const r = heroStats(heroes[0]!, { level: 1 }, prog);
    expect(r).toEqual({ hp: Math.round(4200 * 0.82), atk: Math.round(260 * 0.82), def: Math.round(220 * 0.82), spd: 85, crit: 0.05, dodge: 0.02, rageGain: 1 });

    // SR thiếu sao thì lấy sao khởi điểm 2: hệ số 0,91 × 1,12.
    const sr = heroStats(heroes[1]!, { level: 1 }, prog);
    expect(sr.hp).toBe(Math.round(2600 * 0.91 * 1.12));
    expect(sr.crit).toBeCloseTo(0.12 + 0.005);
  });

  it('thức tỉnh nhân Máu, Công, Thủ; Siêu Việt nhân transcendMult; Chí mạng, Né, Hồi nộ không đổi', () => {
    const plain = heroStats(ssr, { level: 100, star: 10 }, prog);
    const k = 1 + 0.085 * 99;
    expect(plain.hp).toBe(Math.round(2900 * k * 2.8));
    const aw = heroStats(ssr, { level: 100, star: 10, awakened: true }, prog);
    expect(aw.hp).toBe(Math.round(2900 * k * 2.8 * 1.1));
    expect(aw.atk).toBe(Math.round(610 * k * 2.8 * 1.1));
    expect(aw.def).toBe(Math.round(120 * k * 2.8 * 1.1));
    const tr = heroStats(ssr, { level: 100, star: 10, awakened: true, transcend: 3 }, prog);
    expect(tr.atk).toBe(Math.round(610 * k * 2.8 * 1.1 * 1.36));
    for (const s of [aw, tr]) {
      expect(s.crit).toBe(plain.crit);
      expect(s.dodge).toBe(plain.dodge);
      expect(s.rageGain).toBe(plain.rageGain);
      expect(s.spd).toBe(plain.spd);
    }
  });

  it('boss nhân thêm Máu 3, Công 1,25, Thủ giữ nguyên', () => {
    const n = heroStats(ssr, { level: 20, star: 4 }, prog);
    const b = heroStats(ssr, { level: 20, star: 4, boss: true }, prog);
    const m = (1 + 0.085 * 19) * 1.42;
    expect(b.hp).toBe(Math.round(2900 * m * 3));
    expect(b.atk).toBe(Math.round(610 * m * 1.25));
    expect(b.def).toBe(n.def);
  });

  it('sao và Siêu Việt vượt bảng giữ hệ số cuối', () => {
    expect(heroStats(ssr, { level: 1, star: 12 }, prog).hp).toBe(heroStats(ssr, { level: 1, star: 10 }, prog).hp);
    expect(heroStats(ssr, { level: 1, star: 10, transcend: 9 }, prog).hp).toBe(heroStats(ssr, { level: 1, star: 10, transcend: 5 }, prog).hp);
  });
});

describe('Lực chiến tăng đơn điệu theo tiến trình', () => {
  it('tăng sao từ 1 tới sao tối đa của bậc (và tới 10)', () => {
    for (const h of heroes) {
      for (const level of [1, 40, 120]) {
        for (let star = 2; star <= 10; star++) {
          expect(power(h, { level, star }), `${h.id} cấp ${level} sao ${star}`).toBeGreaterThan(power(h, { level, star: star - 1 }));
        }
      }
      expect(STAR_MAX[h.rarity]).toBeGreaterThanOrEqual(prog.starStart[h.rarity]);
    }
  });

  it('tăng cấp', () => {
    for (const h of heroes) {
      for (const star of [1, STAR_MAX[h.rarity]]) {
        for (let level = 2; level <= 220; level++) {
          expect(power(h, { level, star }), `${h.id} sao ${star} cấp ${level}`).toBeGreaterThan(power(h, { level: level - 1, star }));
        }
      }
    }
  });

  it('thức tỉnh và Siêu Việt', () => {
    for (const h of heroes) {
      for (const level of [1, 100, 220]) {
        const g = { level, star: 10 };
        expect(power(h, { ...g, awakened: true })).toBeGreaterThan(power(h, g));
        for (let t = 1; t <= 5; t++) {
          expect(power(h, { ...g, awakened: true, transcend: t })).toBeGreaterThan(power(h, { ...g, awakened: true, transcend: t - 1 }));
        }
      }
    }
  });

  it('lực chiến đội tăng khi một tướng lên sao', () => {
    const team: UnitInput[] = heroes.map((h, i) => ({ heroId: h.id, level: 30, cell: i }));
    const up = team.map(u => u.heroId === 'ssr_assassin' ? { ...u, star: 5 } : u);
    expect(teamPower(up, content)).toBeGreaterThan(teamPower(team, content));
  });
});

describe('unitStats cộng bonus ngoài tướng', () => {
  const team: UnitInput[] = [
    { heroId: 'r_tank', level: 10, cell: 0 },
    { heroId: 'sr_mage', level: 10, cell: 1 },
    { heroId: 'ssr_assassin', level: 10, cell: 2 }
  ];

  it('không có bonus thì bằng heroStats cộng trận pháp', () => {
    const s = unitStats(team[2]!, team, content);
    const h = heroStats(content.heroes.ssr_assassin!, team[2]!, prog);
    expect(s.hp).toBe(Math.round(h.hp * 1.1));
    expect(s.atk).toBe(h.atk);
  });

  it('bonus phần trăm cộng dồn với trận pháp, bonus phẳng cộng thẳng', () => {
    const u: UnitInput = { ...team[2]!, bonus: [{ stat: 'hp', value: 0.05 }, { stat: 'atk', value: 0.1 }, { stat: 'crit', value: 0.03 }] };
    const t = [team[0]!, team[1]!, u];
    const h = heroStats(content.heroes.ssr_assassin!, u, prog);
    const s = unitStats(u, t, content);
    expect(s.hp).toBe(Math.round(h.hp * (1 + 0.1 + 0.05)));
    expect(s.atk).toBe(Math.round(h.atk * 1.1));
    expect(s.crit).toBeCloseTo(h.crit + 0.03);
    expect(powerOf(s)).toBeGreaterThan(powerOf(unitStats(team[2]!, team, content)));
    // Bonus của một tướng không lan sang đồng đội.
    expect(unitStats(team[0]!, t, content)).toEqual(unitStats(team[0]!, team, content));
  });

  it('sao và thức tỉnh truyền qua UnitInput', () => {
    const u: UnitInput = { ...team[2]!, star: 6, awakened: true };
    const s = unitStats(u, [team[0]!, team[1]!, u], content);
    expect(s.atk).toBe(Math.round(610 * (1 + 0.085 * 9) * 1.8 * 1.1));
  });
});
