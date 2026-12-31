// Kiểm dữ liệu hẹn giờ release.json và validateRelease.
import { describe, expect, it } from 'vitest';
import { campaign, heroOrder, isReleasedAt, productData, releaseAt, releaseData, skinData, validateRelease } from '../src';
import type { ReleaseData } from '../src';

const at = (iso: string) => Date.parse(iso);

describe('release.json', () => {
  it('hợp lệ: ngày ISO có múi giờ, tướng là tướng gacha; chương, skin, gói kiểm khi dữ liệu đã có', () => {
    const chapters = campaign.chapters.map(c => c.id);
    const skins = skinData.skins.map(s => s.id);
    const products = productData.products.map(p => p.id);
    // Chương 11 tới 15, skin và gói Mùa 2 do task dữ liệu khác thêm: chỉ kiểm tồn tại khi đã có đủ.
    const has = (list: readonly (string | number)[], ids: string[]) => ids.every(id => list.map(String).includes(id));
    const errs = validateRelease(releaseData, {
      heroes: heroOrder,
      ...(has(chapters, Object.keys(releaseData.chapter)) ? { chapters } : {}),
      ...(has(skins, Object.keys(releaseData.skin)) ? { skins } : {}),
      ...(has(products, Object.keys(releaseData.product)) ? { products } : {})
    });
    expect(errs).toEqual([]);
  });

  it('ngày ra mắt đã chốt (7)', () => {
    expect(releaseAt(releaseData, 'hero', 'hang_nga')).toBe(at('2026-12-28T05:00:00+07:00'));
    expect(releaseAt(releaseData, 'hero', 'than_cong_bao')).toBe(at('2027-01-04T05:00:00+07:00'));
    expect(releaseAt(releaseData, 'hero', 'ong_tao')).toBe(at('2027-01-25T05:00:00+07:00'));
    expect(releaseAt(releaseData, 'chapter', 15)).toBe(at('2027-01-18T05:00:00+07:00'));
    expect(releaseAt(releaseData, 'hero', 'chu_du')).toBeNull();
    expect(isReleasedAt(releaseData, 'hero', 'hang_nga', at('2026-12-28T04:59:59+07:00'))).toBe(false);
    expect(isReleasedAt(releaseData, 'hero', 'hang_nga', at('2026-12-28T05:00:00+07:00'))).toBe(true);
  });

  it('đè của admin thắng dữ liệu', () => {
    const d: ReleaseData = { ...releaseData, overrides: { 'hero:hang_nga': '2027-02-01T05:00:00+07:00' } };
    expect(releaseAt(d, 'hero', 'hang_nga')).toBe(at('2027-02-01T05:00:00+07:00'));
    expect(isReleasedAt(d, 'hero', 'hang_nga', at('2027-01-01T00:00:00+07:00'))).toBe(false);
  });
});

describe('validateRelease', () => {
  const base: ReleaseData = { hero: {}, chapter: {}, skin: {}, product: {} };

  it('bắt ngày hỏng, thiếu múi giờ', () => {
    const errs = validateRelease({ ...base, hero: { a: '2026-12-28', b: '2026-12-28T05:00:00', c: 'mai' } });
    expect(errs).toHaveLength(3);
    expect(errs[0]).toContain('ISO có múi giờ');
  });

  it('bắt khóa không có thật theo danh sách truyền vào, bỏ trống thì không kiểm tồn tại', () => {
    const d: ReleaseData = {
      hero: { x: '2026-12-28T05:00:00+07:00' },
      chapter: { '16': '2026-12-28T05:00:00+07:00', 'abc': '2026-12-28T05:00:00+07:00' },
      skin: { s: '2026-12-28T05:00:00+07:00' },
      product: { p: '2026-12-28T05:00:00+07:00' }
    };
    const errs = validateRelease(d, { heroes: ['y'], chapters: [1, 2, 15], skins: ['s'] });
    expect(errs.some(e => e.includes('hero:x'))).toBe(true);
    expect(errs.some(e => e.includes('chapter:16'))).toBe(true);
    expect(errs.some(e => e.includes('chapter:abc') && e.includes('số nguyên dương'))).toBe(true);
    expect(errs.some(e => e.includes('skin:'))).toBe(false);
    expect(errs.some(e => e.includes('product:'))).toBe(false);
    expect(validateRelease(d)).toEqual(['chapter:abc: chương phải là số nguyên dương']);
  });

  it('bắt overrides sai dạng và thiếu mục', () => {
    const d = { hero: {}, chapter: {}, skin: {}, overrides: { 'abc': '2026-12-28T05:00:00+07:00', 'hero:x': 'sai' } } as unknown as ReleaseData;
    const errs = validateRelease(d);
    expect(errs).toContain('release thiếu mục product');
    expect(errs.some(e => e.startsWith('overrides abc'))).toBe(true);
    expect(errs.some(e => e.startsWith('overrides hero:x'))).toBe(true);
  });
});
