// Nội suy spline của con rối (motion.ts): đi đúng qua từng khóa, không vọt quá hai khóa kề, liền vận tốc ở khóa chung.
import { describe, expect, it } from 'vitest';
import { k } from './animKit';
import { ANIMS } from './anims';
import { hermite, smoothKeys } from './motion';
import type { Key } from './types';

/** Lấy mẫu như Puppet.sample, chỉ cho đoạn mượt. */
function at(keys: Key[], t: number) {
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!, b = keys[i]!;
    if (t <= b.t) return b.m0 === undefined ? NaN : hermite(a, b, (t - a.t) / (b.t - a.t));
  }
  return keys[keys.length - 1]!.v;
}

describe('nội suy spline', () => {
  it('đi đúng qua khóa và không vọt quá hai khóa kề', () => {
    const keys = [k(0, 0), k(0.2, 30), k(0.5, 80), k(0.6, 85), k(1, 0)];
    smoothKeys(keys, false);
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1]!, b = keys[i]!, lo = Math.min(a.v, b.v), hi = Math.max(a.v, b.v);
      expect(hermite(a, b, 0)).toBeCloseTo(a.v, 6);
      expect(hermite(a, b, 1)).toBeCloseTo(b.v, 6);
      for (let u = 0; u <= 1; u += 0.05) {
        const v = hermite(a, b, u);
        expect(v).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(v).toBeLessThanOrEqual(hi + 1e-6);
      }
    }
  });

  it('khóa giữa một đoạn đi cùng chiều không còn khựng, khóa đổi chiều thì dừng', () => {
    const keys = [k(0, 0), k(0.2, 30), k(0.5, 80), k(1, 0)];
    smoothKeys(keys, false);
    const e = 1e-4, vel = (t: number) => (at(keys, t + e) - at(keys, t - e)) / (2 * e);
    expect(vel(0.2)).toBeGreaterThan(100);
    expect(Math.abs(vel(0.5 - 2 * e))).toBeLessThan(5);
    // Vận tốc hai bên khóa chung bằng nhau.
    expect((at(keys, 0.2) - at(keys, 0.2 - e)) / e).toBeCloseTo((at(keys, 0.2 + e) - at(keys, 0.2)) / e, 0);
  });

  it('đoạn mượt sau cú bổ ease in còn trôi tiếp, đoạn giữ nguyên giá trị vẫn đứng yên', () => {
    const keys = [k(0, 0), k(0.1, -140, 'out'), k(0.2, -20, 'in'), k(0.32, 0), k(0.5, 0)];
    smoothKeys(keys, false);
    expect(keys[1]!.m0).toBeUndefined();
    expect(keys[3]!.m0).toBeGreaterThan(0);
    expect(keys[4]!.m0).toBe(0);
    expect(at(keys, 0.4)).toBeCloseTo(0, 6);
  });

  it('mọi animation: không đoạn nào vọt quá hai khóa kề', () => {
    const bad: string[] = [];
    for (const [name, a] of Object.entries(ANIMS)) {
      for (const [bone, ch] of Object.entries(a.bones)) {
        for (const [chan, keys] of Object.entries(ch ?? {})) {
          const ks = keys as Key[];
          for (let i = 1; i < ks.length; i++) {
            const p = ks[i - 1]!, b = ks[i]!;
            if (b.m0 === undefined) continue;
            const lo = Math.min(p.v, b.v) - 1e-6, hi = Math.max(p.v, b.v) + 1e-6;
            for (let u = 0; u <= 1.0001; u += 0.1) {
              const v = hermite(p, b, Math.min(1, u));
              if (v < lo || v > hi) { bad.push(`${name}.${bone}.${chan} t=${b.t} v=${v.toFixed(1)} [${p.v}, ${b.v}]`); break; }
            }
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('mọi animation: tiếp tuyến hữu hạn', () => {
    for (const [name, a] of Object.entries(ANIMS)) {
      for (const ch of Object.values(a.bones)) {
        for (const keys of Object.values(ch ?? {})) {
          for (const key of keys as Key[]) {
            if (key.m0 === undefined) continue;
            expect(Number.isFinite(key.m0) && Number.isFinite(key.m1), name).toBe(true);
          }
        }
      }
    }
  });
});
