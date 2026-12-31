// Vệt vũ khí đổi màu theo Binh Khí: dưới +20 giữ nguyên, +20 ngả màu phe, +30 đậm hơn; vệt tắt (alpha 0) vẫn tắt.
// Cấp đọc từ UnitInput.weapon cho cả hai phe; không ghi trường thì cấp 0.
import { describe, expect, it } from 'vitest';
import { content } from '@nxt/data';
import { DEFAULT_TRAIL } from './WeaponTrail';
import { unitWeaponLevel, weaponTrail } from './weaponGlow';

const hero = Object.values(content.heroes).find(h => h.rarity === 'SSR')!;
const base = { ...DEFAULT_TRAIL, color: '#808080' };
const dist = (a: string, b: string) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return [16, 8, 0].reduce((s, k) => s + Math.abs(((x >> k) & 255) - ((y >> k) & 255)), 0);
};

describe('weaponTrail', () => {
  it('dưới +20 giữ nguyên kiểu vệt', () => {
    expect(weaponTrail(base, hero.id, 0)).toBe(base);
    expect(weaponTrail(base, hero.id, 19)).toBe(base);
  });

  it('+20 ngả màu phe, +30 gần màu phe hơn và dài hơn', () => {
    const tint = content.factions[hero.faction]!.color.toLowerCase();
    const s20 = weaponTrail(base, hero.id, 20);
    const s30 = weaponTrail(base, hero.id, 30);
    expect(s20.color).not.toBe(base.color);
    expect(dist(s30.color, tint)).toBeLessThan(dist(s20.color, tint));
    expect(dist(s20.color, tint)).toBeLessThan(dist(base.color, tint));
    expect(s30.life).toBeGreaterThan(s20.life);
    expect(s20.life).toBeGreaterThan(base.life);
  });

  it('vệt đang tắt thì không bật lại', () => {
    const off = { ...base, alpha: 0 };
    expect(weaponTrail(off, hero.id, 30)).toBe(off);
  });

  it('cấp đọc từ UnitInput.weapon: không ghi, hỏng, âm là 0', () => {
    expect(unitWeaponLevel({})).toBe(0);
    expect(unitWeaponLevel({ weapon: undefined })).toBe(0);
    expect(unitWeaponLevel({ weapon: Number.NaN })).toBe(0);
    expect(unitWeaponLevel({ weapon: -3 })).toBe(0);
    expect(unitWeaponLevel({ weapon: 25 })).toBe(25);
  });

  it('phe nào cũng đổi màu theo cùng trường (đơn vị địch mang weapon 30)', () => {
    const foe = { heroId: hero.id, weapon: 30 };
    expect(weaponTrail(base, foe.heroId, unitWeaponLevel(foe))).not.toBe(base);
  });
});
