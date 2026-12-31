// Phụ đề và caption của Rạp: thắng sát nút theo máu phe thắng, thời gian câu phụ đề đứng trên màn.
import { describe, expect, it } from 'vitest';
import { closeWin, subtitleSeconds } from './Caption';
import type { DirectorUnit } from './types';

const u = (side: 0 | 1, hp: number, o: Partial<DirectorUnit> = {}): DirectorUnit =>
  ({ uid: `${side}-${hp}-${Math.random()}`, heroId: 'luu_bi', side, x: 0, y: 0, h: 100, alive: hp > 0, hp, hero: true, big: false, ...o });

describe('closeWin', () => {
  it('máu trung bình phe thắng dưới 25% là sát nút', () => {
    expect(closeWin([u(0, 0.1), u(0, 0.2), u(0, 0), u(1, 0)], 0)).toBe(true);
    expect(closeWin([u(0, 0.9), u(0, 0.5), u(1, 0)], 0)).toBe(false);
  });

  it('chỉ tính tướng thật khi phe thắng có tướng', () => {
    expect(closeWin([u(0, 0.1), u(0, 1, { hero: false })], 0)).toBe(true);
  });

  it('không có bên thắng thì không sát nút', () => {
    expect(closeWin([u(0, 0.05)], null)).toBe(false);
  });
});

describe('subtitleSeconds', () => {
  it('câu dài đứng lâu hơn, trong khoảng 2 tới 4,2 giây', () => {
    expect(subtitleSeconds('Hi')).toBe(2);
    expect(subtitleSeconds('x'.repeat(200))).toBe(4.2);
    expect(subtitleSeconds('x'.repeat(40))).toBeGreaterThan(subtitleSeconds('x'.repeat(20)));
  });
});
