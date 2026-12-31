// Lịch mùa chung (season.json) trùng mùa Pass và ranh mùa Đấu trường (arena.json epoch dời 2026-01-26), chủ đề
// có đủ 3 tướng SSR đúng phe, quà Pass theo chủ đề giữ giá trị (ô theo chủ đề ngang ô gốc, nhánh miễn phí, trả phí đổi không quá 3%).
import { describe, expect, it } from 'vitest';
import type { Reward } from '../src';
import {
  arenaData, arenaSeason, arenaSeasonStart, contentSeasonAt, contentSeasonRange, economy, heroes, passData, passSeasonAt, passSeasonRange,
  passSlotReward, seasonData, seasonThemeOf, validateSeason
} from '../src';

const HOUR = 3_600_000;
/** Ngày game (YYYY-MM-DD) của mốc ms theo giờ reset (khớp dayKey của core). */
const dayOf = (ms: number) => {
  const { utcOffsetHours, resetHour } = economy.daily;
  return new Date(ms + (utcOffsetHours - resetHour) * HOUR).toISOString().slice(0, 10);
};

describe('lịch mùa chung', () => {
  it('season.json hợp lệ, chủ đề đủ 3 SSR đúng phe', () => {
    expect(validateSeason(seasonData, heroes)).toEqual([]);
    const bad = { ...seasonData, themes: seasonData.themes.map((t, i) => (i === 0 ? { ...t, heroes: ['ton_ngo_khong', 'lu_bo', 'lu_bo'] } : t)) };
    const errs = validateSeason(bad, heroes);
    expect(errs.some(e => e.includes('3 tướng khác nhau'))).toBe(true);
    expect(errs.some(e => e.includes('ton_ngo_khong phải là SSR phe'))).toBe(true);
  });

  it('mùa nội dung n từ 1 tới 20 trùng mùa Pass và ranh mùa Đấu trường số n + arenaOffset', () => {
    expect(passData.epoch).toBe(seasonData.epoch);
    expect(passData.seasonDays).toBe(seasonData.days);
    expect(arenaData.seasonWeeks * 7).toBe(seasonData.days);
    for (let n = 1; n <= 20; n++) {
      const r = contentSeasonRange(n);
      expect(passSeasonRange(n)).toEqual(r);
      const a = n + seasonData.arenaOffset;
      expect(arenaSeasonStart(a)).toBe(dayOf(r.start));
      expect(arenaSeasonStart(a + 1)).toBe(dayOf(r.end));
      for (const t of [r.start, r.start + HOUR, r.end - HOUR]) {
        expect(contentSeasonAt(t)).toBe(n);
        expect(passSeasonAt(t)).toBe(n);
        expect(arenaSeason(dayOf(t))).toBe(a);
      }
      expect(arenaSeason(dayOf(r.start - HOUR))).toBe(a - 1);
    }
  });

  it('dời epoch Đấu trường không đổi số mùa ở; mùa 6 hết đúng ranh mùa Pass', () => {
    const old = { ...arenaData, epoch: '2026-01-05' };
    expect(arenaData.epoch).toBe('2026-01-26');
    expect(arenaSeason('2026-11-05', old)).toBe(6);
    expect(arenaSeason('2026-11-05')).toBe(arenaSeason('2026-11-05', old));
    expect(arenaSeasonStart(7)).toBe('2026-12-28');
    expect(arenaSeason('2026-12-27')).toBe(6);
    expect(arenaSeason('2026-12-28')).toBe(7);
    expect(dayOf(passSeasonRange(1).end)).toBe('2026-12-28');
  });

  it('chủ đề xoay vòng 5 phe, đè của admin thắng, id lạ về vòng', () => {
    const ids = Array.from({ length: 10 }, (_, i) => seasonThemeOf(i + 1).id);
    expect(ids.slice(0, 5)).toEqual(seasonData.cycle);
    expect(ids.slice(5)).toEqual(seasonData.cycle);
    const d = { ...seasonData, overrides: { '3': 'dat_viet', '4': 'khong_co' } };
    expect(seasonThemeOf(3, d).id).toBe('dat_viet');
    expect(seasonThemeOf(4, d).id).toBe(seasonData.cycle[3]);
  });
});

describe('quà Pass theo chủ đề', () => {
  // Giá quy đổi như monetize-balance.test.ts; mảnh riêng tướng SSR tính như Mảnh Vạn Năng SSR.
  const GEM: Record<string, number> = {
    kimcuong: 1, vang: 80 / 30000, kinhnghiem: 200 / 50000, phu_thuong: 100, phu_thienthu: 300, manh_ssr: 80, manh_sr: 40,
    da_dotpha: 200 / 30, linh_thucthinh: 500, manh_x: 80
  };
  const value = (r: Reward) => r.reduce((a, x) => a + GEM[x.item]! * x.qty, 0);
  const track = (t: 'free' | 'premium', shard: string | null) =>
    Array.from({ length: passData.levels }, (_, i) => value(passSlotReward(t, i + 1, shard))).reduce((a, x) => a + x, 0);
  /** Tổng quy đổi hai nhánh trước đây (cấp 25 miễn phí 50 kim cương, cấp 50 trả phí 50 Mảnh Vạn Năng SSR). */
  const OLD_FREE = 4816.67;
  const OLD_PREMIUM = 17033.33;

  it('có ô miễn phí và ô trả phí chọn 1 trong 3; ô theo chủ đề ngang ô gốc dự phòng', () => {
    const themed = passData.themed ?? [];
    expect(themed.some(s => s.track === 'free')).toBe(true);
    expect(themed.some(s => s.track === 'premium' && s.level === passData.levels && s.pick)).toBe(true);
    for (const s of themed) {
      expect(value(passSlotReward(s.track, s.level, 'manh_x')), `${s.track} ${s.level}`).toBeCloseTo(value(passData[s.track][s.level - 1]!), 6);
      expect(passSlotReward(s.track, s.level, 'manh_x').find(x => x.item === 'manh_x')!.qty).toBe(s.shards);
    }
    // Cấp 50 trả phí đủ mở tướng SSR (30 mảnh).
    expect(themed.find(s => s.pick)!.shards).toBeGreaterThanOrEqual(30);
  });

  it('nhánh miễn phí, trả phí đổi không quá 3% so với trước đây', () => {
    for (const shard of ['manh_x', null]) {
      expect(Math.abs(track('free', shard) / OLD_FREE - 1)).toBeLessThanOrEqual(0.03);
      expect(Math.abs(track('premium', shard) / OLD_PREMIUM - 1)).toBeLessThanOrEqual(0.03);
    }
  });
});
