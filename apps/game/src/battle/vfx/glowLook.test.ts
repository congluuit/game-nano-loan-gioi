// Bậc hào quang theo Binh Khí và Siêu Việt, bảy sắc cho UR, màu phe giảm bão hòa.
import { describe, expect, it } from 'vitest';
import { content, skinData, weaponData } from '@nxt/data';
import type { HeroDef } from '@nxt/sim';
import { GLOW_IVORY, GLOW_NONE, glowColor, glowOf, hasGlow } from './glowLook';
import { skinTone } from './skinTone';

const heroes = Object.values(content.heroes as Record<string, HeroDef>);
const SSR = heroes.find(h => h.rarity === 'SSR' && !h.monster)!;
const UR = heroes.find(h => h.rarity === 'UR' && !h.monster)!;
const [M1, M2, M3] = weaponData.milestones as [number, number, number];
const sat = (c: number) => {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  return Math.max(r, g, b) - Math.min(r, g, b);
};

describe('glowOf', () => {
  it('chưa tới mốc nào: GLOW_NONE', () => {
    expect(glowOf({ heroId: SSR.id }, SSR)).toBe(GLOW_NONE);
    expect(glowOf({ heroId: SSR.id, weapon: M1 - 1, transcend: 0 }, SSR)).toBe(GLOW_NONE);
    expect(hasGlow(GLOW_NONE)).toBe(false);
  });

  it('vũ khí theo mốc Binh Khí +10, +20, +30', () => {
    expect(glowOf({ heroId: SSR.id, weapon: M1 }, SSR).weapon).toBe(1);
    expect(glowOf({ heroId: SSR.id, weapon: M2 - 1 }, SSR).weapon).toBe(1);
    expect(glowOf({ heroId: SSR.id, weapon: M2 }, SSR).weapon).toBe(2);
    expect(glowOf({ heroId: SSR.id, weapon: M3 }, SSR).weapon).toBe(3);
    expect(glowOf({ heroId: SSR.id, weapon: M3 }, SSR).body).toBe(0);
  });

  it('quầng theo Siêu Việt 1 đến 2, 3 đến 4, 5', () => {
    const b = (t: number) => glowOf({ heroId: SSR.id, transcend: t }, SSR).body;
    expect([b(0), b(1), b(2), b(3), b(4), b(5)]).toEqual([0, 1, 1, 2, 2, 3]);
  });

  it('bảy sắc: UR hoặc SSR đã Thăng UR, chỉ khi có quầng', () => {
    expect(glowOf({ heroId: UR.id, weapon: M3 }, UR).prism).toBe(false);
    expect(glowOf({ heroId: UR.id, transcend: 1 }, UR).prism).toBe(true);
    expect(glowOf({ heroId: SSR.id, transcend: 1 }, SSR).prism).toBe(false);
    expect(glowOf({ heroId: SSR.id, transcend: 1, ascended: true }, SSR).prism).toBe(true);
  });

  it('màu phe trộn về ngà: dịu hơn màu gốc, không trắng', () => {
    for (const f of Object.values(content.factions)) {
      const raw = parseInt(f.color.slice(1), 16);
      const c = glowColor({ faction: f.id });
      expect(sat(c), f.id).toBeLessThan(sat(raw));
      expect(c, f.id).not.toBe(0xffffff);
      expect(c, f.id).not.toBe(GLOW_IVORY);
    }
  });

  it('skin có tone thì đổi màu', () => {
    const s = skinData.skins.find(x => content.heroes[x.heroId]);
    if (!s) return;
    const def = content.heroes[s.heroId] as HeroDef;
    const tone = skinTone(s.id)!;
    expect(glowOf({ heroId: def.id, transcend: 1 }, def, tone).color).toBe(tone.color(glowColor(def)));
  });
});
