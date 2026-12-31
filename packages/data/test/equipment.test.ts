import { describe, expect, it } from 'vitest';
import { content, EQUIP_SLOTS, equipment, equipSetById, idleChapter, idleData, itemOrder, maxTierAt, validateEquipment, validateIdle } from '../src';

describe('Trang bị (equipment/*.json)', () => {
  it('hợp lệ', () => {
    expect(validateEquipment(equipment, itemOrder, content)).toEqual([]);
  });
  it('khớp bản thiết kế', () => {
    expect(equipment.slots.map(s => s.main)).toEqual(['atk', 'hp', 'def', 'spd']);
    expect(equipment.tiers.map(t => t.chapter)).toEqual([1, 2, 4, 6, 8, 10, 14, 18]);
    expect(equipment.mainGrowth).toBe(1.35);
    expect(equipment.enhance.maxPlus).toBe(15);
    expect(equipment.enhance.rate).toBe(0.06);
    expect(equipment.rarities.map(r => r.subs)).toEqual([0, 1, 2, 3, 4]);
    expect(equipment.drops.rarityWeights.idle).toEqual({ common: 50, uncommon: 30, rare: 15, epic: 4.5, legendary: 0.5 });
    expect(equipSetById['vanphong']!.four.passive).toEqual([{ kind: 'battleStart', effects: [{ kind: 'rage', target: 'self', value: 30 }] }]);
    expect(equipSetById['napdau']!.event).toBe(true);
  });
  it('7 bộ x 4 ô = 28 mẫu món, id dạng <bộ>_<ô>', () => {
    expect(equipment.defOrder).toHaveLength(28);
    for (const s of equipment.sets) for (const slot of EQUIP_SLOTS) expect(equipment.defs[`${s.id}_${slot}`]?.slot).toBe(slot);
  });
  it('bậc mở theo chương', () => {
    expect(maxTierAt(1)).toBe(1);
    expect(maxTierAt(3)).toBe(2);
    expect(maxTierAt(10)).toBe(6);
    expect(maxTierAt(99)).toBe(8);
  });
});

describe('Treo máy (idle.json)', () => {
  it('hợp lệ', () => {
    expect(validateIdle(idleData, equipment.tiers.length)).toEqual([]);
  });
  it('chương ngoài bảng dùng dòng gần nhất', () => {
    expect(idleChapter(0).chapter).toBe(1);
    expect(idleChapter(99).chapter).toBe(idleData.chapters[idleData.chapters.length - 1]!.chapter);
  });
  it('bậc rơi không vượt bậc đã mở ở chương', () => {
    for (const c of idleData.chapters) for (const t of Object.keys(c.tiers)) expect(Number(t)).toBeLessThanOrEqual(maxTierAt(c.chapter));
  });
});
