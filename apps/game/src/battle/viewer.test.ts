// Người xem trận (xem lại Giải Đỉnh Cao): chấm thắng thua theo bên của người xem, trung lập thì chỉ nói bên nào thắng.
import { describe, expect, it } from 'vitest';
import { endStampFor, neutralTitle, resultSoundFor, resultView, titleNameSize, viewerOutcome, viewerSideOf } from './viewer';

describe('viewer', () => {
  it('viewerSideOf: bên trái, bên phải, hay trung lập', () => {
    expect(viewerSideOf(3, 7, 3)).toBe(0);
    expect(viewerSideOf(3, 7, 7)).toBe(1);
    expect(viewerSideOf(3, 7, 5)).toBeNull();
    expect(viewerSideOf(3, 7, null)).toBeNull();
    expect(viewerSideOf(3, 7, undefined)).toBeNull();
    expect(viewerSideOf(0, 1, -1)).toBeNull();
  });

  it('resultView: người xem là một bên thì chấm theo bên đó', () => {
    expect(resultView(0, 0)).toEqual({ side: 0, neutral: false, won: true });
    expect(resultView(1, 0)).toEqual({ side: 0, neutral: false, won: false });
    expect(resultView(1, 1)).toEqual({ side: 1, neutral: false, won: true });
    expect(resultView(0, 1)).toEqual({ side: 1, neutral: false, won: false });
  });

  it('resultView: trung lập lấy bên thắng làm phe hiện, tiêu đề có tên bên thắng', () => {
    const names: [string, string] = ['Tào Tháo', 'Lưu Bị'];
    expect(resultView(0, null, names)).toEqual({ side: 0, neutral: true, won: true, title: 'Tào Tháo thắng', name: 'Tào Tháo' });
    expect(resultView(1, null, names)).toEqual({ side: 1, neutral: true, won: true, title: 'Lưu Bị thắng', name: 'Lưu Bị' });
    expect(neutralTitle(1)).toBe('Bên phải thắng');
    expect(neutralTitle(0, ['  ', 'B'])).toBe('Bên trái thắng');
  });

  it('chữ tiêu đề không có ký hiệu cấm', () => {
    for (const t of [neutralTitle(0, ['A', 'B']), neutralTitle(1)]) expect(t).not.toMatch(/[–—]|--|\.\.\.|…/);
  });

  it('endStampFor: hết giờ vẫn là Hết Giờ, trung lập không dập thắng thua', () => {
    expect(endStampFor(0, 0, false)).toBe('win');
    expect(endStampFor(1, 0, false)).toBe('lose');
    expect(endStampFor(1, 1, false)).toBe('win');
    expect(endStampFor(0, 1, false)).toBe('lose');
    expect(endStampFor(0, null, false)).toBeNull();
    expect(endStampFor(1, null, false)).toBeNull();
    expect(endStampFor(1, 0, true)).toBe('timeout');
    expect(endStampFor(1, null, true)).toBe('timeout');
    // Giữ Cổng: ta thắng lúc hết giờ là thắng (giữ đúng cách cũ).
    expect(endStampFor(0, 0, true, true)).toBe('win');
  });

  it('resultSoundFor: trung lập không kêu', () => {
    expect(resultSoundFor(0, 0)).toBe('win');
    expect(resultSoundFor(0, 1)).toBe('lose');
    expect(resultSoundFor(1, null)).toBeNull();
  });

  it('viewerOutcome: caption và Tuyệt đối điện ảnh theo người xem', () => {
    const all = () => true;
    expect(viewerOutcome(0, 0, all)).toEqual({ neutral: false, win: true, flawless: true });
    expect(viewerOutcome(0, 0, () => false)).toEqual({ neutral: false, win: true, flawless: false });
    expect(viewerOutcome(0, 1, all)).toEqual({ neutral: false, win: false, flawless: false });
    expect(viewerOutcome(1, 1, s => s === 1)).toEqual({ neutral: false, win: true, flawless: true });
    expect(viewerOutcome(1, null, all)).toEqual({ neutral: true, win: false, flawless: false });
    expect(viewerOutcome(null, 0, all).win).toBe(false);
  });

  it('titleNameSize: tên dài nhỏ lại, kẹp từ 16 tới 30', () => {
    expect(titleNameSize('Tào Tháo')).toBe(30);
    expect(titleNameSize('ThuaLaMeThanhCong_525')).toBeLessThan(30);
    expect(titleNameSize('x'.repeat(80))).toBe(16);
    expect(titleNameSize('')).toBe(30);
  });
});
