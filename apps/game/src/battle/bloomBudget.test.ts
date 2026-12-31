// Giới hạn bloom: tối đa 0,5 giây mỗi tuyệt kỹ, nhiều tuyệt kỹ liền nhau gộp một lần.
import { describe, expect, it } from 'vitest';
import { BLOOM_FADE_MS, BLOOM_GAP_MS, BLOOM_WINDOW_MS, BloomBudget } from './bloomBudget';

describe('BloomBudget', () => {
  it('mở cửa sổ 0,5 giây rồi tắt', () => {
    const b = new BloomBudget();
    expect(BLOOM_WINDOW_MS).toBe(500);
    expect(b.request(1000)).toBe('open');
    expect(b.active(1000)).toBe(true);
    expect(b.active(1499)).toBe(true);
    expect(b.active(1500)).toBe(false);
  });

  it('tuyệt kỹ chạm trong cửa sổ gộp vào, không kéo dài cửa sổ', () => {
    const b = new BloomBudget();
    b.request(0);
    expect(b.request(300)).toBe('in');
    expect(b.active(600)).toBe(false);
    expect(b.opened).toBe(1);
  });

  it('chạm trong lúc nghỉ thì gộp vào lần trước, hết nghỉ mới mở lần mới', () => {
    const b = new BloomBudget();
    b.request(0);
    expect(b.request(BLOOM_WINDOW_MS + 200)).toBe('merged');
    expect(b.active(BLOOM_WINDOW_MS + 200)).toBe(false);
    expect(b.request(BLOOM_WINDOW_MS + BLOOM_GAP_MS - 1)).toBe('merged');
    expect(b.request(BLOOM_WINDOW_MS + BLOOM_GAP_MS)).toBe('open');
    expect(b.opened).toBe(2);
    expect(b.merged).toBe(2);
  });

  it('tuyệt kỹ chạm liên tục: bloom bật không quá một phần ba thời gian', () => {
    const b = new BloomBudget();
    let on = 0;
    const total = 60_000;
    for (let t = 0; t < total; t += 10) {
      if (t % 250 === 0) b.request(t);   // bốn tuyệt kỹ mỗi giây
      if (b.active(t)) on += 10;
    }
    expect(on / total).toBeLessThanOrEqual(BLOOM_WINDOW_MS / (BLOOM_WINDOW_MS + BLOOM_GAP_MS) + 0.01);
    expect(on / total).toBeGreaterThan(0.3);
  });

  it('mờ dần trong đoạn cuối cửa sổ', () => {
    const b = new BloomBudget();
    b.request(0);
    expect(b.level(0)).toBe(1);
    expect(b.level(BLOOM_WINDOW_MS - BLOOM_FADE_MS)).toBe(1);
    expect(b.level(BLOOM_WINDOW_MS - BLOOM_FADE_MS / 2)).toBeCloseTo(0.5);
    expect(b.level(BLOOM_WINDOW_MS)).toBe(0);
    expect(b.untilFade(100)).toBeCloseTo((BLOOM_WINDOW_MS - BLOOM_FADE_MS - 100) / 1000);
    expect(b.untilFade(BLOOM_WINDOW_MS)).toBe(0);
  });

  it('reset bỏ cửa sổ đang mở và lần nghỉ', () => {
    const b = new BloomBudget();
    b.request(0);
    b.reset();
    expect(b.active(100)).toBe(false);
    expect(b.request(100)).toBe('open');
  });
});
