// Soát tiếng Binh Khí và Thiên Phú: âm wp_* sinh sạch, rèn cao dần trong chặng, mốc +10 +20 +30 tách riêng
// và to dần, rèn nhiều cấp gộp nhát búa và kêu mốc cao nhất, chọn nút cao dần theo tầng.
import { describe, expect, it } from 'vitest';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import { FORGE_GAP, FORGE_MANY_MAX, forgeManyPlan, forgePlan, forgeRate, milestoneOf, milestonePlan, pickPlan } from './weapon';

describe('tiếng Binh Khí và Thiên Phú', () => {
  it('đủ bảy âm nhóm weapon, sinh ra không câm, không vượt đỉnh', () => {
    const ids = SOUND_IDS.filter(id => SOUNDS[id].group === 'weapon').sort();
    expect(ids).toEqual(['wp_forge', 'wp_mile_10', 'wp_mile_20', 'wp_mile_30', 'wp_talent_pick', 'wp_talent_reset', 'wp_unlock']);
    for (const id of ids) {
      for (const buf of generate(id).data) {
        let peak = 0;
        for (const x of buf) {
          expect(Number.isFinite(x), id).toBe(true);
          peak = Math.max(peak, Math.abs(x));
        }
        expect(peak, id).toBeGreaterThan(0.05);
        expect(peak, id).toBeLessThanOrEqual(1);
      }
    }
  }, 30_000); // sinh âm nặng: chạy cùng cả bộ test lúc máy bận quá 5 giây mặc định

  it('mốc +10 +20 +30 to dần và ưu tiên dần', () => {
    const m = ['wp_mile_10', 'wp_mile_20', 'wp_mile_30'] as const;
    for (let i = 1; i < m.length; i++) {
      expect(SOUNDS[m[i]!].db).toBeGreaterThan(SOUNDS[m[i - 1]!].db);
      expect(SOUNDS[m[i]!].pri).toBeGreaterThanOrEqual(SOUNDS[m[i - 1]!].pri);
    }
  });

  it('rèn một cấp: cao dần trong chặng, chạm mốc thì kêu tiếng mốc', () => {
    expect(forgeRate(1)).toBe(1);
    expect(forgeRate(9)).toBeGreaterThan(forgeRate(1));
    expect(forgeRate(11)).toBeGreaterThan(forgeRate(1));
    expect(forgeRate(21)).toBeGreaterThan(forgeRate(11));
    expect(forgeRate(0)).toBe(forgeRate(1));
    expect(forgePlan(7).map(s => s.id)).toEqual(['wp_forge']);
    expect(forgePlan(10).map(s => s.id)).toEqual(['wp_mile_10']);
    expect(forgePlan(20).map(s => s.id)).toEqual(['wp_mile_20']);
    expect(forgePlan(30, 0.2)).toEqual([{ id: 'wp_mile_30', rate: 1, at: 0.2 }]);
    expect(milestoneOf(15)).toBeNull();
    expect(milestonePlan(15)).toEqual([]);
  });

  it('rèn nhiều cấp: tối đa vài nhát búa rồi mốc cao nhất vượt qua, không lên cấp thì im', () => {
    expect(forgeManyPlan(5, 5)).toEqual([]);
    expect(forgeManyPlan(6, 3)).toEqual([]);
    const few = forgeManyPlan(3, 6);
    expect(few.map(s => s.id)).toEqual(['wp_forge', 'wp_forge', 'wp_forge']);
    expect(few.map(s => s.at)).toEqual([0, FORGE_GAP, 2 * FORGE_GAP]);
    const big = forgeManyPlan(8, 23, 0.1);
    expect(big.filter(s => s.id === 'wp_forge').length).toBe(FORGE_MANY_MAX);
    expect(big[big.length - 1]!.id).toBe('wp_mile_20');
    expect(forgeManyPlan(0, 30).at(-1)!.id).toBe('wp_mile_30');
    expect(forgeManyPlan(10, 12).some(s => s.id !== 'wp_forge')).toBe(false);
  });

  it('chọn nút Thiên Phú cao dần theo tầng, tầng ngoài bảng thì kẹp', () => {
    const r = [0, 1, 2, 3].map(t => pickPlan(t)[0]!.rate);
    for (let i = 1; i < r.length; i++) expect(r[i]).toBeGreaterThan(r[i - 1]!);
    expect(pickPlan(-3)).toEqual(pickPlan(0));
    expect(pickPlan(99)[0]!.rate).toBe(pickPlan(5)[0]!.rate);
    expect(pickPlan(0)[0]!.id).toBe('wp_talent_pick');
  });
});
