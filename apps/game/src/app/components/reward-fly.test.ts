import { describe, expect, it } from 'vitest';
import { quad, targetSelectors } from './reward-fly';

describe('targetSelectors', () => {
  it('tiền tệ chỉ bay về viên tiền', () => {
    expect(targetSelectors('vang')).toEqual(['[data-fly-target="vang"]', '[data-testid="currency-vang"]']);
  });
  it('món khác thêm nút Tướng làm đích dự phòng', () => {
    const list = targetSelectors('manh_ssr');
    expect(list[0]).toBe('[data-fly-target="manh_ssr"]');
    expect(list).toContain('[data-testid="to-heroes"]');
  });
});

describe('quad', () => {
  it('đi từ điểm đầu tới điểm cuối', () => {
    const a = { x: 0, y: 0 }, c = { x: 50, y: -40 }, b = { x: 100, y: 0 };
    expect(quad(a, c, b, 0)).toEqual(a);
    expect(quad(a, c, b, 1)).toEqual(b);
    expect(quad(a, c, b, 0.5).y).toBeLessThan(0);
  });
});
