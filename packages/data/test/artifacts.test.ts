// Bảo Vật: dữ liệu hợp lệ, Bảo Vật của từng tướng, hiệu ứng theo cấp, chi phí; thêm luật viết hiệu ứng
// (tier 1, 5, 10, desc khớp số, chỉ dùng nội tại sim áp được từ UnitInput), Lữ Bố hất xa gấp đôi trong trận, và ngưỡng cân bằng
// (cách đo ở scripts/artifact-lib.ts, bảng đầy đủ: pnpm --filter @nxt/data artifact).
import { describe, expect, it } from 'vitest';
import { simulateBattle, validatePassive } from '@nxt/sim';
import type { PassiveEffect, SimEvent, UnitInput } from '@nxt/sim';
import { artifactCost, artifactData, artifactEffects, artifactOf, artifactTier, content, heroes, itemOrder, validateArtifacts } from '../src';
import { artifactRow, starEq, teamRow, withArtifact } from '../scripts/artifact-lib';

const ROLES = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'];

describe('artifacts.json', () => {
  it('validateArtifacts sạch', () => {
    expect(validateArtifacts(artifactData, itemOrder, ROLES)).toEqual([]);
  });

  it('mọi tướng gacha có Bảo Vật, SSR và UR có Bảo Vật riêng', () => {
    for (const h of Object.values(heroes)) {
      if (h.monster) { expect(artifactOf(h.id)).toBeUndefined(); continue; }
      const a = artifactOf(h.id);
      expect(a, h.id).toBeDefined();
      if (h.rarity === 'SSR' || h.rarity === 'UR') expect(a!.hero).toBe(h.id);
      else expect(a!.role).toBe(h.role);
    }
  });

  it('hiệu ứng theo cấp, cấp 0 rỗng, chi phí đủ tới cấp tối đa', () => {
    const a = artifactOf('lu_bo')!;
    expect(artifactEffects(a, 0)).toEqual({ bonus: [], passives: [] });
    expect(artifactEffects(a, 1).passives.length).toBeGreaterThan(0);
    expect(artifactCost(0)).toEqual(artifactData.unlock);
    for (let lv = 1; lv < artifactData.maxLevel; lv++) expect(artifactCost(lv), `cấp ${lv}`).not.toBeNull();
    expect(artifactCost(artifactData.maxLevel)).toBeNull();
  });

  it('nội tại của mọi tier qua được validatePassive của sim', () => {
    for (const a of artifactData.artifacts) {
      for (const t of a.tiers) {
        const errs = t.passives.flatMap(p => validatePassive(`${a.id} tier ${t.at}`, p, content));
        expect(errs).toEqual([]);
      }
    }
  });
});

// Nội tại chỉ số tĩnh: sim đọc cả trong UnitInput.passives (formation.passiveBonuses), nhưng Bảo Vật vẫn không dùng
// để chỉ số Bảo Vật nằm cả ở stats (bonus), lực chiến và bảng đo không phải tính thêm đường nội tại.
const STATIC_KINDS: ReadonlySet<string> = new Set(['selfStat', 'allyStat', 'statPerOtherFaction']);

/** Mọi số trong nội tại (kể cả đuôi số của luật mục tiêu như random2), cùng các dạng desc hay viết: phần trăm, phần tăng của hệ số. */
function numbersOf(x: unknown, out: Set<number> = new Set()): Set<number> {
  const add = (n: number) => out.add(Math.round(n * 10) / 10);
  if (typeof x === 'number') { add(x); add(x * 100); add((x - 1) * 100); }
  else if (typeof x === 'string') { const m = /(\d+)$/.exec(x); if (m) add(Number(m[1])); }
  else if (Array.isArray(x)) for (const v of x) numbersOf(v, out);
  else if (x && typeof x === 'object') for (const v of Object.values(x)) numbersOf(v, out);
  return out;
}
const numbersInDesc = (desc: string) => [...desc.matchAll(/\d+(?:,\d+)?/g)].map(m => Number(m[0].replace(',', '.')));

describe('hiệu ứng Bảo Vật', () => {
  it('mỗi Bảo Vật có tier ở cấp 1, 5, 10, tier nào cũng có hiệu ứng, chỉ số mỗi cấp dương và vừa phải', () => {
    for (const a of artifactData.artifacts) {
      expect(a.tiers.map(t => t.at), a.id).toEqual([1, 5, 10]);
      for (const t of a.tiers) expect(t.passives.length, `${a.id} tier ${t.at}`).toBeGreaterThan(0);
      expect(a.stats.length, a.id).toBeGreaterThan(0);
      for (const s of a.stats) {
        expect(s.value, `${a.id} ${s.stat}`).toBeGreaterThan(0);
        // Cấp tối đa không quá 15% một chỉ số phần trăm, 5% chí mạng hay né.
        expect(s.value * artifactData.maxLevel, `${a.id} ${s.stat}`).toBeLessThanOrEqual(s.stat === 'crit' || s.stat === 'dodge' ? 0.05 : 0.15);
      }
    }
  });

  it('Bảo Vật chung theo vai nhẹ hơn Bảo Vật riêng cùng vai về chỉ số', () => {
    for (const a of artifactData.artifacts) {
      if (!a.role) continue;
      for (const own of artifactData.artifacts.filter(o => o.hero && heroes[o.hero]!.role === a.role)) {
        const sum = (x: typeof a) => x.stats.reduce((s, b) => s + b.value, 0);
        expect(sum(a), `${a.id} so với ${own.id}`).toBeLessThan(sum(own));
      }
    }
  });

  it('chỉ dùng nội tại sim áp được từ UnitInput; skillMod chỉ sửa chiêu tướng mang có thật', () => {
    for (const a of artifactData.artifacts) {
      const carriers = a.hero ? [heroes[a.hero]!] : Object.values(heroes).filter(h => !h.monster && (h.rarity === 'R' || h.rarity === 'SR') && h.role === a.role);
      for (const t of a.tiers) {
        for (const p of t.passives as PassiveEffect[]) {
          expect(STATIC_KINDS.has(p.kind), `${a.id} tier ${t.at}: ${p.kind}`).toBe(false);
          if (p.kind !== 'skillMod') continue;
          // Bảo Vật chung dùng cho cả tướng R (không có tuyệt kỹ) nên chỉ được sửa đòn thường.
          if (a.role) expect(p.skill, `${a.id} tier ${t.at}`).toBe('basic');
          for (const h of carriers) expect(p.skill === 'basic' || !!h[p.skill], `${a.id}: ${h.id} không có ${p.skill}`).toBe(true);
        }
      }
    }
  });

  it('desc khớp số: mọi con số trong chữ có trong nội tại của tier, chữ không có gạch dài', () => {
    for (const a of artifactData.artifacts) {
      for (const t of a.tiers) {
        const nums = numbersOf(t.passives);
        for (const n of numbersInDesc(t.desc)) expect(nums.has(n), `${a.id} tier ${t.at}: số ${n} trong "${t.desc}"`).toBe(true);
        expect(/[–—]|--/.test(t.desc), `${a.id} tier ${t.at}`).toBe(false);
        expect(t.desc.endsWith('.'), `${a.id} tier ${t.at}`).toBe(true);
      }
    }
  });

  it('tier sau khác tier trước (mạnh dần theo mốc cấp)', () => {
    for (const a of artifactData.artifacts) {
      for (let i = 1; i < a.tiers.length; i++) {
        expect(JSON.stringify(a.tiers[i]!.passives), `${a.id} tier ${a.tiers[i]!.at}`).not.toBe(JSON.stringify(a.tiers[i - 1]!.passives));
        expect(a.tiers[i]!.desc, a.id).not.toBe(a.tiers[i - 1]!.desc);
      }
    }
  });

  it('Lữ Bố: Phương Thiên Quét Ngang hất văng xa gấp đôi ngay từ cấp 1', () => {
    const a = artifactOf('lu_bo')!;
    expect(artifactTier(a, 1)!.passives).toContainEqual({ kind: 'skillMod', skill: 'ultimate', knockback: 2 });
    type Knock = Extract<SimEvent, { t: 'knockback' }>;
    const first = (lv: number) => {
      const lb: UnitInput = withArtifact({ heroId: 'lu_bo', cell: 1, level: 30, star: 5 }, lv, false, a);
      const log = simulateBattle({
        seed: 7, maxTime: 30,
        left: { units: [lb] },
        right: { units: [{ heroId: 'son_tinh', cell: 1, level: 30, star: 5, bonus: [{ stat: 'hp', value: 3 }] }] }
      }, content);
      const e = log.events.find((x): x is Knock => x.t === 'knockback' && x.actor === 'L1');
      return e ? Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y) : 0;
    };
    const off = first(0), on = first(1);
    expect(off).toBeGreaterThan(0);
    expect(on).toBeCloseTo(off * 2, 6);
  });

  it('dấu vân tay trận không Bảo Vật giữ nguyên: Bảo Vật cấp 0 không đổi đầu vào', () => {
    const u: UnitInput = { heroId: 'lu_bo', cell: 1, level: 10 };
    expect(withArtifact(u, 0)).toBe(u);
    for (const a of artifactData.artifacts) expect(artifactEffects(a, 0), a.id).toEqual({ bonus: [], passives: [] });
  });
});

// Ngưỡng cân bằng (đo với 32 hạt giống, bảng ở $comment của artifacts.json). Test chạy ít hạt giống nên ngưỡng rộng hơn
// bảng: chỉ chặn cấu hình hỏng hẳn (Bảo Vật làm yếu đi, hoặc một món vượt xa mốc lên một sao).
//   - Cả đội mang Bảo Vật cấp 10: thắng đội không Bảo Vật, lực chiến tăng 3 tới 15%, chênh máu trong 0,3 tới 2 lần mốc cả đội lên
//     một sao. Chỉ dùng các đội không hòa gần hết giờ (xem TEAMS ở artifact-lib).
//   - Từng món cấp 10 trên một tướng: chênh máu không quá mốc tướng đó lên một sao (âm vì nhiễu thì coi là 0) cộng 0,2, điểm thắng dưới 95%.
describe('cân bằng Bảo Vật', () => {
  it('cả đội mang Bảo Vật cấp 10 mạnh hơn vừa phải, quanh một sao', { timeout: 180_000 }, () => {
    for (const team of ['ssr_b', 'ssr_d', 'ssr_e']) {
      const r = teamRow(team, 8, [10]);
      const top = r.art[10]!;
      expect(top.score, team).toBeGreaterThan(0.55);
      expect(r.power, team).toBeGreaterThan(1.03);
      expect(r.power, team).toBeLessThan(1.15);
      const eq = starEq(top, r.star);
      expect(eq, team).toBeGreaterThan(0.3);
      expect(eq, team).toBeLessThan(2);
    }
  });

  it('không Bảo Vật nào vượt trội hẳn so với tướng mang nó lên một sao', { timeout: 300_000 }, () => {
    for (const a of artifactData.artifacts) {
      const r = artifactRow(a, 8);
      expect(r.full.margin, `${r.id}: chênh ${r.full.margin.toFixed(3)}, lên 1 sao ${r.star.margin.toFixed(3)}`).toBeLessThan(Math.max(0, r.star.margin) + 0.2);
      expect(r.full.score, r.id).toBeLessThan(0.95);
    }
  });
});
