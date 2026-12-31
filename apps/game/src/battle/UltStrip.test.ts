// Dải chân dung tuyệt kỹ: nhịp tối giữ tan, chỗ đứng kẹp trong màn, tên chiêu đẩy vào trong, khung cắt chân dung.
import { describe, expect, it } from 'vitest';
import { HOLD_END, nameX, portraitFrame, STRIP_IN, stripBox, stripLook, ULT, urRainbowAt } from './UltStrip';

describe('stripLook', () => {
  it('tối nền trước, dải hiện sau, tổng chừng 0,8 giây', () => {
    const a = stripLook(ULT.dim * 0.5, HOLD_END, ULT.out);
    expect(a.dim).toBeGreaterThan(0.5);
    expect(a.alpha).toBe(0);
    const b = stripLook(STRIP_IN, HOLD_END, ULT.out);
    expect(b.dim).toBe(1);
    expect(b.alpha).toBe(1);
    expect(b.sx).toBeCloseTo(1);
    expect(HOLD_END + ULT.out).toBeCloseTo(0.81, 2);
    expect(stripLook(HOLD_END + ULT.out, HOLD_END, ULT.out).done).toBe(true);
  });

  it('chữ dập từ 140% về 100%', () => {
    expect(stripLook(ULT.dim + 0.02, HOLD_END, ULT.out).nameS).toBeCloseTo(1.4);
    expect(stripLook(0.4, HOLD_END, ULT.out).nameS).toBeCloseTo(1);
  });

  it('tan sớm khi chạm hay có dải mới: nền sáng lại cùng lúc dải mờ', () => {
    const l = stripLook(0.4 + ULT.gap / 2, 0.4, ULT.gap);
    expect(l.dim).toBeCloseTo(0.5);
    expect(l.alpha).toBeCloseTo(0.5);
    expect(stripLook(0.4 + ULT.gap, 0.4, ULT.gap).done).toBe(true);
  });
});

describe('stripBox', () => {
  const W = 390, H = 844, TOP = H * 0.13;
  it('rộng chừng 1/7 màn, đáy ngay trên đầu tướng', () => {
    const b = stripBox(W, H, 200, 600, TOP);
    expect(b.w).toBe(Math.round(W / 7));
    expect(b.top + b.h).toBeCloseTo(588);
    expect(b.cx).toBe(200);
  });
  it('kẹp trong khung màn khi tướng sát mép', () => {
    const l = stripBox(W, H, 5, 600, TOP);
    expect(l.cx - l.w / 2).toBeGreaterThanOrEqual(0);
    const r = stripBox(W, H, W - 3, 600, TOP);
    expect(r.cx + r.w / 2).toBeLessThanOrEqual(W);
  });
  it('tướng đứng cao: dải co lại và không lên quá dải HUD trên', () => {
    const b = stripBox(W, H, 200, 220, TOP);
    expect(b.top).toBeGreaterThanOrEqual(TOP - 1e-6);
    expect(b.h).toBeGreaterThan(100);
  });
});

describe('nameX', () => {
  it('đẩy tên vào trong khi sát mép', () => {
    expect(nameX(20, 200, 390)).toBe(112);
    expect(nameX(380, 200, 390)).toBe(278);
    expect(nameX(195, 200, 390)).toBe(195);
    expect(nameX(30, 500, 390)).toBe(195);
  });
});

describe('portraitFrame', () => {
  it('giữ tỉ lệ dải và đặt mặt gần đỉnh', () => {
    const f = portraitFrame(160, 711, 56, 220, 0.14, 1);
    expect(f.w / f.h).toBeCloseTo(56 / 220);
    expect(f.y).toBeGreaterThanOrEqual(0);
    expect(f.y + f.h).toBeLessThanOrEqual(711);
    const face = (0.14 * 711 - f.y) / f.h;
    expect(face).toBeGreaterThan(0.15);
    expect(face).toBeLessThan(0.35);
  });
  it('chân dung trượt xuống: khung đi lên khi slide tăng', () => {
    const a = portraitFrame(160, 711, 56, 220, 0.3, 0);
    const b = portraitFrame(160, 711, 56, 220, 0.3, 1);
    expect(a.y).toBeGreaterThan(b.y);
  });
  it('dải quá cao so với ảnh thì cắt hẹp lại', () => {
    const f = portraitFrame(160, 400, 50, 400, 0.14, 1);
    expect(f.h).toBe(400);
    expect(f.w).toBeCloseTo(50);
  });
});

describe('urRainbowAt (UR bảy sắc)', () => {
  it('đi qua bảy màu, vòng lại, nội suy giữa hai màu kề', () => {
    expect(urRainbowAt(0)).toBe(0xd9605a);
    expect(urRainbowAt(1)).toBe(0xd9605a);
    expect(urRainbowAt(-1 / 7)).toBe(0xa96fbe);
    expect(urRainbowAt(3 / 7)).toBe(0x6fb27a);
    const mid = urRainbowAt(0.5 / 7);
    expect(mid).not.toBe(0xd9605a);
    expect(mid).not.toBe(0xe09a4c);
  });
});
