// Khu Tập Thể: số liệu, sở thích của mọi tướng, chữ.
import { describe, expect, it } from 'vitest';
import { content, DORM_POINTS_CAP, dormData, dormSlots, eventGamesData, dormExp, dormPct, dormStation, dormText, dormWork, heroOrder, intimacyData, itemOrder, items, unlockData, validateDorm } from '../src';
import type { DormData } from '../src';

const ids = new Set(itemOrder);
const heroes = heroOrder.map(id => content.heroes[id]!);
const check = (over: Partial<DormData> = {}, list = heroes) => validateDorm(ids, list, { ...dormData, ...over });

describe('dorm.json', () => {
  it('đúng kiểu, mở ở ải 35, theo số đã chốt', () => {
    expect(check()).toEqual([]);
    expect(unlockData.features.find(f => f.id === 'dorm')?.stage).toBe(35);
    expect(dormData).toMatchObject({ perStation: 2, hours: [4, 8], hobbyPct: 20, bondPct: 5, crew: 6, meal: { perDay: 3, pct: 0.1 } });
  });

  it('mọi tướng chơi được có hobby, chia đều ba trạm; thiếu, lạ hay lệch thì báo', () => {
    for (const h of heroes) expect(['bep', 'vuon', 'san'], h.id).toContain(h.hobby);
    expect(check({}, [...heroes, { ...heroes[0]!, id: 'tuong_moi', hobby: undefined as unknown as string }])).toEqual(['tuong_moi thiếu hobby']);
    expect(check({}, heroes.map(h => (h.hobby === 'san' ? { ...h, hobby: 'bep' } : h)))[0]).toMatch(/chia lệch/);
  });

  it('bắt số sai và chế độ không được mang Cơm Hộp', () => {
    expect(check({ hours: [8, 4] })).toHaveLength(1);
    expect(check({ meal: { ...dormData.meal, modes: ['campaign', 'arena', 'boss'] } })).toHaveLength(2);
    expect(check({ stations: dormData.stations.map(s => (s.id === 'bep' ? { ...s, item: 'khong_co' } : s)) }).length).toBeGreaterThan(0);
  });

  it('công thức: đúng sở thích +20%, mỗi bậc thân mật +5%', () => {
    expect(dormPct('bep', 'bep', 0)).toBe(20);
    expect(dormPct('bep', 'san', 3)).toBe(15);
    expect(dormPct('bep', 'bep', 5)).toBe(45);
    expect(dormWork(8, 45)).toBe(1160);
    expect(dormExp(dormStation('san')!, dormWork(4, 20), 100)).toBe(1200);
  });

  it('Giỏ Rau bằng một Bánh Mì, mỗi ngày làm ra ít hơn số lượt tặng', () => {
    const point = (id: string) => intimacyData.gifts.find(g => g.id === id)!.points;
    expect(point('gio_rau')).toBe(point('banh_mi'));
    const most = (dormData.perStation * dormWork(24, dormPct('vuon', 'vuon', intimacyData.levels.length))) / (dormStation('vuon')!.hoursPerItem! * 100);
    expect(most).toBeLessThan(intimacyData.giftsPerDay);
  });

  it('nội thất: 12 ô sân, 6 ô tường, mức tối đa 5%, đủ tranh Ghép Tranh, chỉ mua Vàng cũng tới mức tối đa', () => {
    const { decor } = dormData;
    expect([dormSlots('san').length, dormSlots('tuong').length]).toEqual([12, 6]);
    expect([decor.maxPoints, DORM_POINTS_CAP]).toEqual([500, 500]);
    expect(decor.items.filter(x => x.from === 'ghep_tranh').map(x => x.item)).toEqual(Object.values(eventGamesData.sets).flatMap(s => s.pictures));
    const best = (zone: string, n: number) => decor.items.filter(x => x.zone === zone && x.price?.item === 'vang').map(x => x.points).sort((a, b) => b - a).slice(0, n).reduce((a, b) => a + b, 0);
    expect(best('san', 12) + best('tuong', 6)).toBeGreaterThanOrEqual(decor.maxPoints);
    for (const x of decor.items) expect(items[x.item]?.type, x.item).toBe('cosmetic');
  });

  it('bắt nội thất và nâng cấp sai: quá 5%, trùng món, giá bằng kim cương, giá giảm', () => {
    const { decor } = dormData, first = decor.items[0]!;
    const bad = (over: Partial<DormData['decor']>) => check({ decor: { ...decor, ...over } });
    expect(bad({ maxPoints: 501 })).toHaveLength(1);
    expect(bad({ items: [...decor.items, first] })).toEqual(['nội thất trùng']);
    expect(bad({ items: [{ ...first, price: { item: 'kimcuong', qty: 10 } }] })).toHaveLength(1);
    expect(bad({ items: [{ ...first, price: undefined }] })).toHaveLength(1);
    expect(bad({ slots: { ...decor.slots, san: { open: 4, price: [5, 3] } } })).toHaveLength(1);
    expect(check({ upgrade: { pct: 2, price: [3, 2] } })).toHaveLength(1);
  });

  it('chữ sạch', () => {
    const text = JSON.stringify(dormText) + dormData.decor.items.map(x => items[x.item]!.name + items[x.item]!.desc).join() + items['com_hop']!.desc + items['gio_rau']!.desc;
    expect(text).not.toMatch(/—|–|--|…|\.\.\.|\bserver\b|\breset\b|\bpity\b|trần/i);
    for (const s of Object.values(dormText.stations)) expect(s.act.length).toBeGreaterThanOrEqual(3);
  });
});
