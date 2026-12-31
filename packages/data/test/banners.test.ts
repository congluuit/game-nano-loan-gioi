import { describe, expect, it } from 'vitest';
import { bannerById, gacha, heroes, heroOrder, itemOrder, releaseAt, releaseData, validateBanners, validateWeeklyBanner, weeklyDataSlot } from '../src';
import type { GachaData, WeeklyBannerSlot } from '../src';

describe('Gacha (banners.json)', () => {
  it('hợp lệ', () => {
    expect(validateBanners(gacha, heroOrder, itemOrder)).toEqual([]);
    expect(validateBanners(gacha, heroOrder, itemOrder, heroes)).toEqual([]);
  });
  it('khớp bản thiết kế', () => {
    const tt = bannerById['thienthu']!;
    expect(tt.rates).toEqual({ R: 0.7, SR: 0.25, SSR: 0.05, UR: 0 });
    expect(tt.srEvery).toBe(10);
    expect(tt.ssrPity).toBe(60);
    expect(tt.softFrom).toBe(50);
    expect(bannerById['thuong']!.rates.SSR).toBe(0.01);
    expect(bannerById['thuong']!.freeDaily).toBe(1);
    expect(gacha.wish).toEqual({ every: 100, cost: 3 });
  });
  it('tướng nổi bật của banner giới hạn là SSR (Banner Tuần không ghi featured, core điền theo lịch)', () => {
    for (const b of gacha.banners) if (b.featured) expect(heroes[b.featured]?.rarity).toBe('SSR');
  });
  it('mọi tướng gacha có mảnh riêng để nhận khi trùng', () => {
    const missing = heroOrder.filter(id => !itemOrder.includes(`manh_${id}`));
    expect(missing).toEqual([]);
  });
});

describe('Banner Tuần (banners.json weekly)', () => {
  const w = gacha.weekly!;
  const tuan = bannerById[w.banner]!;
  const withRotation = (rotation: WeeklyBannerSlot[]): GachaData => ({ ...gacha, weekly: { ...w, rotation } });

  it('banner tuan: tỷ lệ, pity UR 90 tăng mềm từ 70, pity SSR 60, bảo đảm SR 10, nhóm tuan, Ước Nguyện, trả phù, mở 16/11', () => {
    expect(tuan.kind).toBe('weekly');
    expect(tuan.rates).toEqual({ R: 0.68, SR: 0.25, SSR: 0.06, UR: 0.01 });
    expect([tuan.urPity, tuan.urSoftFrom, tuan.urSoftStep]).toEqual([90, 70, 0.04]);
    expect([tuan.ssrPity, tuan.srEvery, tuan.featuredShare]).toEqual([60, 10, 0.3]);
    expect(tuan.pityGroup).toBe('tuan');
    expect(tuan.pityFrom).toBe(bannerById['gioihan_na_tra']!.pityGroup);
    expect(tuan.wish).toBe(true);
    expect(tuan.cost).toEqual({ ticket: 'phu_thienthu', gem: null, gem10: null });
    expect(Date.parse(tuan.start!)).toBe(Date.parse(bannerById['gioihan_na_tra']!.end!) + 24 * 3_600_000);
    expect(tuan.featured).toBeUndefined();
  });

  it('lịch 10 tuần: đủ 10 UR khác nhau, SSR tăng tỷ lệ là SSR, không hai tuần liền cùng phe kể cả nối vòng', () => {
    const urs = w.rotation.map(s => s.ur);
    expect(new Set(urs).size).toBe(10);
    expect(new Set(urs)).toEqual(new Set(heroOrder.filter(id => heroes[id]!.rarity === 'UR')));
    for (const s of w.rotation) expect(heroes[s.ssr]!.rarity).toBe('SSR');
    for (let i = 0; i < w.rotation.length; i++) {
      const a = heroes[w.rotation[i]!.ur]!.faction;
      const b = heroes[w.rotation[(i + 1) % w.rotation.length]!.ur]!.faction;
      expect(a, `tuần ${i}`).not.toBe(b);
    }
  });

  it('validateWeeklyBanner bắt UR sai bậc, SSR sai bậc, hai tuần liền cùng phe, nối vòng cùng phe', () => {
    const r = w.rotation;
    const bad = (rot: WeeklyBannerSlot[]) => validateWeeklyBanner(withRotation(rot), heroOrder, heroes);
    expect(bad([{ ...r[0]!, ur: 'lu_bo' }, ...r.slice(1)]).join(' | ')).toMatch(/lu_bo là SSR, cần UR/);
    expect(bad([{ ...r[0]!, ssr: r[1]!.ur }, ...r.slice(1)]).join(' | ')).toMatch(/là UR, cần SSR/);
    const sameFaction = heroOrder.find(id => id !== r[0]!.ur && heroes[id]!.rarity === 'UR' && heroes[id]!.faction === heroes[r[0]!.ur]!.faction)!;
    expect(bad([r[0]!, { ...r[1]!, ur: sameFaction }, ...r.slice(2)]).join(' | ')).toMatch(/\[0\] và \[1\]: hai tuần liền cùng phe/);
    expect(bad([...r.slice(0, -1), { ...r[9]!, ur: sameFaction }]).join(' | ')).toMatch(/\[9\] và \[0\]: hai tuần liền cùng phe/);
    // Không truyền heroInfo thì chỉ kiểm có tướng (packages/data không biết phe).
    expect(validateWeeklyBanner(withRotation([{ ...r[0]!, ur: 'lu_bo' }, ...r.slice(1)]), heroOrder)).toEqual([]);
  });

  it('validateWeeklyBanner đòi banner ra UR có urPity', () => {
    const g = (over: object): GachaData => ({ ...gacha, banners: gacha.banners.map(b => b.id === w.banner ? { ...b, ...over } : b) });
    expect(validateWeeklyBanner(g({ rates: { R: 0.69, SR: 0.25, SSR: 0.06, UR: 0 } }), heroOrder).join(' | ')).toMatch(/rates.UR dương/);
    expect(validateWeeklyBanner(g({ urPity: null }), heroOrder).join(' | ')).toMatch(/cần urPity/);
  });
});

// SSR tăng tỷ lệ mùa 2 đè theo tuần trong dữ liệu (ssrWeeks), vòng 10 UR giữ nguyên.
describe('Banner Tuần mùa 2 (ssrWeeks)', () => {
  const w = gacha.weekly!;
  const S2 = ['hang_nga', 'than_cong_bao', 'ong_tao'];

  it('8 tuần mùa 2: UR theo vòng sẵn có, SSR theo bảng', () => {
    const want: [string, string, string][] = [
      ['2026-12-28', 'tao_thao', 'hang_nga'],
      ['2027-01-04', 'au_co', 'than_cong_bao'],
      ['2027-01-11', 'giao_chu_livestream', 'hang_nga'],
      ['2027-01-18', 'lam_xung', 'than_cong_bao'],
      ['2027-01-25', 'dat_ky', 'ong_tao'],
      ['2027-02-01', 'quan_vu', 'na_tra'],
      ['2027-02-08', 'lac_long_quan', 'ong_tao'],
      ['2027-02-15', 'kiem_thanh_ve_huu', 'ho_tam_nuong']
    ];
    for (const [week, ur, ssr] of want) expect(weeklyDataSlot(w, week), week).toEqual({ ur, ssr });
  });

  it('không đổi lịch đã công bố: tuần trước giữ đúng vòng, tuần ngoài ssrWeeks giữ đúng vòng', () => {
    for (const week of Object.keys(w.ssrWeeks ?? {})) expect(week >= '2026-12-28', week).toBe(true);
    const k = (week: string) => Math.round((Date.parse(`${week}T00:00:00Z`) - Date.parse(`${w.epoch}T00:00:00Z`)) / (7 * 86_400_000));
    for (let i = 0; i < 30; i++) {
      const week = new Date(Date.parse(`${w.epoch}T00:00:00Z`) + i * 7 * 86_400_000).toISOString().slice(0, 10);
      if (w.ssrWeeks?.[week]) continue;
      expect(weeklyDataSlot(w, week), week).toEqual(w.rotation[k(week) % w.rotation.length]);
    }
    expect(weeklyDataSlot(w, '2026-11-09')).toBeNull();
    expect(weeklyDataSlot(w, 'khong-phai')).toBeNull();
  });

  it('ba SSR mới chỉ tăng tỷ lệ từ tuần ra mắt, không vào limitedOnly', () => {
    for (const [week, ssr] of Object.entries(w.ssrWeeks ?? {})) {
      const at = releaseAt(releaseData, 'hero', ssr);
      if (at !== null) expect(Date.parse(`${week}T05:00:00+07:00`), `${week} ${ssr}`).toBeGreaterThanOrEqual(at);
    }
    for (const id of S2) {
      expect(gacha.limitedOnly).not.toContain(id);
      expect(heroes[id]?.rarity, id).toBe('SSR');
      expect(Object.values(w.ssrWeeks ?? {}).filter(x => x === id), id).toHaveLength(2);
    }
  });

  it('validateWeeklyBanner bắt ssrWeeks hỏng', () => {
    const g = (ssrWeeks: Record<string, string>): GachaData => ({ ...gacha, weekly: { ...w, ssrWeeks } });
    expect(validateWeeklyBanner(g({ '2026-12-29': 'hang_nga' }), heroOrder).join(' | ')).toMatch(/thứ Hai/);
    expect(validateWeeklyBanner(g({ '2026-11-09': 'hang_nga' }), heroOrder).join(' | ')).toMatch(/từ epoch/);
    expect(validateWeeklyBanner(g({ '2026-12-28': 'khong_co' }), heroOrder).join(' | ')).toMatch(/không có tướng/);
    expect(validateWeeklyBanner(g({ '2026-12-28': 'tao_thao' }), heroOrder, heroes).join(' | ')).toMatch(/cần SSR/);
    expect(validateWeeklyBanner(g({ '2026-12-28': 'hang_nga' }), heroOrder, heroes)).toEqual([]);
  });
});
