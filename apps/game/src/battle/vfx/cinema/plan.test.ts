// Mốc và bố cục "Tuyệt đối điện ảnh": dưới 2,5 giây, dấu chạm sau khi chữ hiện đủ, cụm chữ và dấu nằm trong khung ở mọi cỡ.
import { describe, expect, it } from 'vitest';
import { clipFrame } from '../../director/types';
import { FLAWLESS, FLAWLESS_SECONDS, FLAWLESS_WORDS, flawlessLayout, span } from './plan';

describe('Tuyệt đối điện ảnh', () => {
  it('dưới 2,5 giây, mốc theo thứ tự', () => {
    expect(FLAWLESS_SECONDS).toBeLessThan(2.5);
    const lastWord = FLAWLESS.wordsAt + (FLAWLESS_WORDS.length - 1) * FLAWLESS.wordGap + FLAWLESS.wordDur;
    expect(FLAWLESS.hitAt).toBeGreaterThan(FLAWLESS.stampAt);
    expect(FLAWLESS.hitAt).toBeGreaterThanOrEqual(lastWord - 0.1);
    expect(FLAWLESS.hitAt + FLAWLESS.shake).toBeLessThan(FLAWLESS.holdTo);
  });

  it('chữ có dấu tiếng Việt đủ', () => {
    expect(FLAWLESS_WORDS.join(' ')).toBe('Tuyệt đối điện ảnh');
  });

  for (const [w, h] of [[390, 844], [360, 640], [768, 1024], [1280, 720], [430, 932]] as const) {
    it(`bố cục nằm trong khung ở màn ${w}x${h}`, () => {
      const f = clipFrame(w, h);
      const L = flawlessLayout(f);
      for (const line of L.lines) {
        expect(line.stroke.x).toBeGreaterThanOrEqual(f.x);
        expect(line.stroke.x + line.stroke.w).toBeLessThanOrEqual(f.x + f.w);
        expect(line.stroke.y - line.stroke.h / 2).toBeGreaterThan(f.y);
      }
      expect(L.seal.x + L.seal.size * 0.75).toBeLessThanOrEqual(f.x + f.w);
      expect(L.seal.y + L.seal.size * 0.75).toBeLessThan(f.y + f.h * 0.75);
    });
  }

  it('span kẹp 0 tới 1', () => {
    expect(span(-1, 0, 1)).toBe(0);
    expect(span(0.5, 0, 1)).toBe(0.5);
    expect(span(3, 0, 1)).toBe(1);
    expect(span(1, 1, 0)).toBe(1);
  });
});
