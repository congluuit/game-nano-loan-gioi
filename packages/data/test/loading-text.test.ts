// Chữ màn tải (text/loading.vi.json). Luật viết
import { describe, expect, it } from 'vitest';
import { loadingStageText, loadingText } from '../src';

const len = (s: string): number => [...s.normalize('NFC')].length;
/** Gạch dài, "--", emoji, ký hiệu trang trí và dấu ba chấm (màn tải không có lúc ngập ngừng). */
const BAD = /[–—…]|--|\.\.\.|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]/u;

describe('chữ màn tải', () => {
  it('có 25 đến 30 mẹo, không trùng, mỗi câu tối đa 72 ký tự', () => {
    const tips = loadingText.tips;
    expect(tips.length).toBeGreaterThanOrEqual(25);
    expect(tips.length).toBeLessThanOrEqual(30);
    expect(new Set(tips).size).toBe(tips.length);
    for (const t of tips) expect(len(t), t).toBeLessThanOrEqual(72);
  });

  it('không ký tự cấm trong mọi chữ', () => {
    const all = [...loadingText.tips, ...Object.values(loadingText.stages), ...Object.values(loadingText.ui)];
    for (const s of all) {
      expect(s.trim(), 'chuỗi rỗng').not.toBe('');
      expect(BAD.test(s), s).toBe(false);
    }
  });

  it('đủ câu cho các giai đoạn tải, khóa lạ về câu mặc định', () => {
    for (const k of ['default', 'code', 'ui', 'rigs', 'audio', 'done']) expect(loadingText.stages[k], k).toBeTruthy();
    expect(loadingStageText('khong_co')).toBe(loadingText.stages.default);
    expect(loadingStageText(null)).toBe(loadingText.stages.default);
    expect(loadingStageText('rigs')).toBe(loadingText.stages.rigs);
  });
});
