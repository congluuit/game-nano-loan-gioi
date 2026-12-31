import { describe, expect, it } from 'vitest';
import { revealPos, stepToward } from './brush';

describe('stepToward', () => {
  it('đi dần tới đích, không vượt', () => {
    let v = 0;
    for (let i = 0; i < 200; i++) v = stepToward(v, 62, 16);
    expect(v).toBe(62);
    expect(stepToward(10, 62, 16)).toBeGreaterThan(10);
    expect(stepToward(10, 62, 16)).toBeLessThan(62);
  });
  it('đích thấp hơn thì về ngay (lượt tải mới)', () => {
    expect(stepToward(80, 0, 16)).toBe(0);
  });
});

describe('revealPos', () => {
  it('kẹp trong 0..100', () => {
    expect(revealPos(0)).toBe('100%');
    expect(revealPos(100)).toBe('0%');
    expect(revealPos(140)).toBe('0%');
    expect(revealPos(-5)).toBe('100%');
  });
});
