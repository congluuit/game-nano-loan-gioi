// Hình học sân xem trước: khung nhìn 390x440 và 360x440 như màn Xếp trận, ô nằm trong host, đúng FIELD của sim.
import { describe, expect, it } from 'vitest';
import { FIELD } from '@nxt/sim';
import { PREVIEW_BOTTOM, PREVIEW_TOP, logicalCellCenter, previewScale } from './geom';

const host = (w: number, h: number) => ({ clientWidth: w, clientHeight: h }) as HTMLElement;

describe('sân xem trước: khung nhìn', () => {
  it('390x440: co 0,5, căn giữa ngang, mép trên là PREVIEW_TOP', () => {
    const { s, ox, oy } = previewScale(host(390, 440));
    expect(s).toBeCloseTo(0.5);
    expect(ox).toBeCloseTo(15);
    expect(oy + PREVIEW_TOP * s).toBeCloseTo(0);
    expect(oy + PREVIEW_BOTTOM * s).toBeCloseTo(440);
  });

  it('360x440: vừa khít cả hai chiều', () => {
    const { s, ox, oy } = previewScale(host(360, 440));
    expect(s).toBeCloseTo(0.5);
    expect(ox).toBeCloseTo(0);
    expect(oy).toBeCloseTo(-PREVIEW_TOP * 0.5);
  });

  it('host chưa có cỡ (0x0) dùng 390x440', () => {
    expect(previewScale(host(0, 0))).toEqual(previewScale(host(390, 440)));
  });

  it('mọi ô hai phe nằm trong khung và cách mép ít nhất nửa vòng ô', () => {
    for (const [w, h] of [[390, 440], [360, 440], [414, 470]] as const) {
      const { s, ox, oy } = previewScale(host(w, h));
      for (const side of ['ally', 'enemy'] as const) for (let cell = 0; cell < 9; cell++) {
        const p = logicalCellCenter(cell, side);
        const x = ox + p.x * s, y = oy + p.y * s;
        expect(x).toBeGreaterThanOrEqual(66 * s);
        expect(x).toBeLessThanOrEqual(w - 66 * s);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(h);
      }
    }
  });

  it('ô theo FIELD: hàng 0 là hàng trước, phe ta ở dưới', () => {
    expect(logicalCellCenter(0, 'ally')).toEqual({ x: FIELD.cols[0], y: FIELD.rows[0][0] });
    expect(logicalCellCenter(8, 'ally')).toEqual({ x: FIELD.cols[2], y: FIELD.rows[0][2] });
    expect(logicalCellCenter(4, 'enemy')).toEqual({ x: FIELD.cols[1], y: FIELD.rows[1][1] });
    expect(logicalCellCenter(0, 'ally').y).toBeLessThan(logicalCellCenter(6, 'ally').y);
    expect(logicalCellCenter(0, 'enemy').y).toBeGreaterThan(logicalCellCenter(6, 'enemy').y);
  });
});
