// Mùa theo tháng, Tết đè lên, giờ trong ngày, ma trận lọc màu.
import { describe, expect, it } from 'vitest';
import {
  ambientScene, currentSeason, gradeMatrix, IDENTITY_MATRIX, isTet, lerpMatrix, mulMatrix, sceneMatrix, SEASON_IDS, SEASONS,
  seasonParticles, timeOfDay, TIMES
} from '../src';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
/** Áp ma trận lên màu (0 đến 1). */
const apply = (m: readonly number[], c: [number, number, number]) =>
  [0, 1, 2].map(r => m[r * 5]! * c[0] + m[r * 5 + 1]! * c[1] + m[r * 5 + 2]! * c[2] + m[r * 5 + 4]!);

describe('mùa', () => {
  it('theo tháng', () => {
    expect(currentSeason(at(2026, 3, 15))).toBe('spring');
    expect(currentSeason(at(2026, 6, 1))).toBe('summer');
    expect(currentSeason(at(2026, 11, 3))).toBe('winter');
    expect(currentSeason(at(2026, 9, 1))).toBe('autumn');
    expect(currentSeason(at(2026, 12, 31))).toBe('winter');
    expect(currentSeason(at(2027, 1, 5))).toBe('winter');
  });

  it('Tết đè lên từ 23 tháng Chạp tới mùng 10', () => {
    // Tết Bính Ngọ: mùng 1 là.
    expect(isTet(at(2026, 2, 9))).toBe(false);
    expect(isTet(at(2026, 2, 10))).toBe(true);
    expect(isTet(at(2026, 2, 26))).toBe(true);
    expect(isTet(at(2026, 2, 27))).toBe(false);
    expect(currentSeason(at(2026, 2, 17))).toBe('tet');
    // Tết Mậu Thân rơi vào tháng mùa đông.
    expect(currentSeason(at(2028, 1, 20))).toBe('tet');
    expect(currentSeason(at(2028, 1, 10))).toBe('winter');
  });

  it('ghim mùa thắng lịch, giá trị lạ thì theo lịch', () => {
    expect(currentSeason(at(2026, 6, 1), 'winter')).toBe('winter');
    expect(currentSeason(at(2026, 6, 1), 'auto')).toBe('summer');
    expect(currentSeason(at(2026, 6, 1), 'mua_mua')).toBe('summer');
  });
});

describe('giờ', () => {
  it('sáng 6 đến 16, chiều tà 16 đến 19, đêm còn lại', () => {
    expect(timeOfDay(at(2026, 5, 1, 5))).toBe('night');
    expect(timeOfDay(at(2026, 5, 1, 6))).toBe('day');
    expect(timeOfDay(at(2026, 5, 1, 15))).toBe('day');
    expect(timeOfDay(at(2026, 5, 1, 16))).toBe('dusk');
    expect(timeOfDay(at(2026, 5, 1, 19))).toBe('night');
    expect(TIMES.night.night).toBe(true);
    expect(TIMES.dusk.night).toBe(false);
  });
});

describe('ma trận lọc', () => {
  it('thông số rỗng là ma trận đơn vị, ghép với đơn vị không đổi', () => {
    expect(gradeMatrix({})).toEqual([...IDENTITY_MATRIX]);
    const m = gradeMatrix(SEASONS.winter.grade);
    expect(mulMatrix(m, IDENTITY_MATRIX)).toEqual(m);
    expect(mulMatrix(IDENTITY_MATRIX, m)).toEqual(m);
    expect(lerpMatrix(IDENTITY_MATRIX, m, 1)).toEqual(m);
    expect(lerpMatrix(IDENTITY_MATRIX, m, 0)).toEqual([...IDENTITY_MATRIX]);
  });

  it('khớp hàm CSS: tương phản giữ xám giữa, bão hòa 0 ra xám', () => {
    expect(apply(gradeMatrix({ contrast: 1.5 }), [0.5, 0.5, 0.5]).map(v => +v.toFixed(6))).toEqual([0.5, 0.5, 0.5]);
    const g = apply(gradeMatrix({ saturate: 0 }), [1, 0, 0]);
    expect(g[0]).toBeCloseTo(0.213); expect(g[1]).toBeCloseTo(0.213); expect(g[2]).toBeCloseTo(0.213);
  });

  it('đêm tối hơn và lam hơn ngày, chiều tà ấm hơn', () => {
    const white: [number, number, number] = [1, 1, 1];
    const day = apply(sceneMatrix('autumn', 'day'), white);
    const night = apply(sceneMatrix('autumn', 'night'), white);
    const dusk = apply(sceneMatrix('summer', 'dusk'), white);
    expect(night[0]! + night[1]! + night[2]!).toBeLessThan(day[0]! + day[1]! + day[2]!);
    expect(night[2]! - night[0]!).toBeGreaterThan(0.1);
    expect(dusk[0]! - dusk[2]!).toBeGreaterThan(0.1);
    // Ban ngày không quá tay: trắng vẫn gần trắng.
    for (const s of SEASON_IDS) for (const v of apply(sceneMatrix(s, 'day'), white)) expect(v).toBeGreaterThan(0.75);
  });
});

describe('hạt', () => {
  it('mỗi mùa mỗi giờ có hạt, đông có tuyết, hạ đêm có đom đóm', () => {
    for (const s of SEASON_IDS) for (const t of ['day', 'dusk', 'night'] as const) {
      expect(SEASONS[s].particles[t].length).toBeGreaterThan(0);
      for (const p of SEASONS[s].particles[t]) expect(p.count).toBeGreaterThan(0);
    }
    expect(SEASONS.winter.particles.day[0]!.kind).toBe('snow');
    expect(SEASONS.summer.particles.night.some(p => p.kind === 'fireflies')).toBe(true);
  });

  it('mưa rào mùa hạ tất định, có giờ mưa có giờ không', () => {
    let rain = 0;
    for (let d = 1; d <= 10; d++) for (let h = 6; h < 16; h++) {
      const now = at(2026, 6, d, h);
      const a = seasonParticles('summer', 'day', now), b = seasonParticles('summer', 'day', now);
      expect(a).toEqual(b);
      if (a.some(p => p.kind === 'rain')) rain++;
    }
    expect(rain).toBeGreaterThan(5);
    expect(rain).toBeLessThan(60);
  });

  it('ambientScene gom đủ', () => {
    const s = ambientScene(at(2026, 12, 20, 21));
    expect(s.season).toBe('winter');
    expect(s.tod).toBe('night');
    expect(s.night).toBe(true);
    expect(s.matrix).toHaveLength(20);
    expect(ambientScene(at(2026, 12, 20, 21), 'spring', 'day').season).toBe('spring');
  });
});

describe('chat giả màn Nhà', () => {
  it('câu ngắn, không gạch dài, có tên bot', async () => {
    const { fakeChat, homeChat } = await import('../src');
    expect(homeChat.lines.length).toBeGreaterThanOrEqual(20);
    for (const l of homeChat.lines) {
      expect(l.length).toBeLessThanOrEqual(44);
      expect(l).not.toMatch(/[–—]|--/);
    }
    const c = fakeChat();
    expect(c.name.length).toBeGreaterThan(2);
    expect(homeChat.lines).toContain(c.line);
  });
});
