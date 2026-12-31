import { describe, expect, it } from 'vitest';
import { FACE_Y, TC_CUT, TC_CUT_SECONDS, tcBox, tcFrame, tcLook } from './TcCutin';

describe('tcLook', () => {
  it('tối nền, dập tên rồi tan đúng nhịp', () => {
    expect(tcLook(0).dim).toBe(0);
    expect(tcLook(TC_CUT.dim).dim).toBeCloseTo(1);
    expect(tcLook(TC_CUT.nameAt - 0.01).nameA).toBe(0);
    const stamp = tcLook(TC_CUT.nameAt + 0.01);
    expect(stamp.nameS).toBeGreaterThan(1.5);
    expect(tcLook(TC_CUT.nameAt + TC_CUT.stamp + 0.05).nameS).toBeCloseTo(1, 2);
    expect(tcLook(TC_CUT_SECONDS + 0.01).done).toBe(true);
    expect(tcLook(TC_CUT.outAt - 0.01).done).toBe(false);
  });
  it('giảm chuyển động: không trượt, không dập', () => {
    const l = tcLook(0.3, true);
    expect(l.slide).toBe(1);
    expect(l.nameS).toBe(1);
    expect(l.flash).toBe(0);
  });
});

describe('tcBox', () => {
  it('băng nằm dưới vùng HUD trên và trong màn điện thoại', () => {
    const b = tcBox(390, 844, 0.13);
    expect(b.cy - b.h / 2).toBeGreaterThan(844 * 0.13);
    expect(b.cy + b.h / 2).toBeLessThan(844);
    expect(b.nameSize).toBeGreaterThanOrEqual(34);
  });
});

describe('tcFrame', () => {
  it('mặt nằm trong khung, gần FACE_Y từ đỉnh, lát không quá mỏng', () => {
    // Tranh 720x960, mặt mặc định [0,5; 0,14]; ô màn rộng 2,4 lần và ô điện thoại 1,6 lần.
    for (const [bw, bh] of [[480, 200], [448, 280]] as const) {
      const f = tcFrame(720, 960, bw, bh, 0.5, 0.14, 1, 1);
      const faceY = (0.14 * 960 - f.y) / f.h;
      expect(faceY).toBeGreaterThan(0.2);
      expect(faceY).toBeLessThan(FACE_Y + 0.01);
      expect(f.h).toBeGreaterThan(960 * 0.25);
      expect(f.w / f.h).toBeCloseTo(bw / bh, 3);
    }
  });
});
