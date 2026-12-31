import { describe, expect, it } from 'vitest';
import { CHAPTER_THEME, FALLBACK_THEME, STAGE_MAX_PARTICLES, STAGE_PRESET, chapterOfBg, stageFactor, stageParticles, themeForBg } from './theme';
import { STAMP, STAMP_TOTAL, stampLook } from './Stamp';

describe('theme sân sống', () => {
  it('đủ 15 chương, preset hạt theo hợp đồng', () => {
    const want: Record<number, string> = {
      1: 'petals', 4: 'petals', 2: 'jade', 11: 'jade', 3: 'leaves', 7: 'leaves', 5: 'fireflies', 6: 'fireflies', 8: 'motes',
      9: 'embers', 13: 'embers', 10: 'paper', 12: 'rain', 14: 'mistThick', 15: 'snow'
    };
    for (let ch = 1; ch <= 15; ch++) expect(CHAPTER_THEME[ch]?.particles).toBe(want[ch]);
  });

  it('cảnh tiền theo bảng của art-battle', () => {
    const fg = (ch: number) => CHAPTER_THEME[ch]?.fg;
    expect([1, 4].map(fg)).toEqual(['dao', 'dao']);
    expect([2, 11, 15].map(fg)).toEqual(['may', 'may', 'may']);
    expect([3, 7].map(fg)).toEqual(['tung', 'tung']);
    expect([5, 6, 8].map(fg)).toEqual(['chua', 'chua', 'chua']);
    expect([9, 10, 12, 14].map(fg)).toEqual(['thanh', 'thanh', 'thanh', 'thanh']);
    expect(fg(13)).toBe('lua');
  });

  it('tra theo đường dẫn nền của mọi chế độ', () => {
    expect(chapterOfBg('bg/ch09.webp')).toBe(9);
    expect(chapterOfBg('/bg/ch13.webp')).toBe(13);
    expect(chapterOfBg('bg/dg_lo_ren.webp')).toBeNull();
    expect(themeForBg('bg/ch12.webp').particles).toBe('rain');
    expect(themeForBg('bg/dg_kho_bac.webp').particles).toBe('motes');
    expect(themeForBg('bg/dg_lo_luyen.webp').fg).toBe('lua');
    expect(themeForBg(undefined)).toBe(FALLBACK_THEME);
    expect(themeForBg('bg/la.webp')).toBe(FALLBACK_THEME);
  });

  it('không preset nào vượt trần 40 hạt sau khi kẹp', () => {
    for (const k of Object.keys(STAGE_PRESET) as (keyof typeof STAGE_PRESET)[]) {
      const n = stageParticles({ particles: k, fg: null }).reduce((s, p) => s + p.count, 0);
      expect(n).toBeLessThanOrEqual(STAGE_MAX_PARTICLES);
      expect(n).toBeGreaterThan(0);
    }
    expect(stageParticles({ particles: 'rain', fg: null }, 10)).toEqual([{ kind: 'rain', count: 10, wind: -0.15 }]);
  });

  it('hệ số chất lượng: Thấp và giảm chuyển động tắt', () => {
    expect(stageFactor('high', false)).toBe(1);
    expect(stageFactor('auto', false)).toBe(0.75);
    expect(stageFactor('low', false)).toBe(0);
    expect(stageFactor('high', true)).toBe(0);
  });
});

describe('chữ dập', () => {
  it('dập 140% về 100% trong 0,18 giây, giữ, tan 0,15, tổng 0,6', () => {
    expect(STAMP_TOTAL).toBeCloseTo(0.6, 5);
    expect(stampLook(0, false).scale).toBeCloseTo(1.4, 5);
    expect(stampLook(0, false).alpha).toBe(0);
    expect(stampLook(STAMP.in, false)).toMatchObject({ alpha: 1, scale: 1 });
    expect(stampLook(0.3, false)).toMatchObject({ alpha: 1, scale: 1, done: false });
    const end = stampLook(STAMP_TOTAL - 1e-6, false);
    expect(end.alpha).toBeLessThan(0.01);
    expect(end.scale).toBeCloseTo(1.04, 3);
    expect(stampLook(STAMP_TOTAL, false).done).toBe(true);
  });

  it('giảm chuyển động: không dập, không nở', () => {
    expect(stampLook(0.05, true).scale).toBe(1);
    expect(stampLook(0.55, true).scale).toBe(1);
    expect(stampLook(0.55, true).ink).toBe(1);
  });
});
