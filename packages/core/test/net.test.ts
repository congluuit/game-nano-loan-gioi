import { describe, expect, it } from 'vitest';
import { apply, applyPatch, diffState, freshState, makeCtx, stableStringify, stateHash } from '../src';

const T0 = Date.UTC(2026, 10, 4, 3, 0, 0);

describe('net: băm và vá state', () => {
  it('stableStringify không phụ thuộc thứ tự khóa', () => {
    expect(stableStringify({ b: 1, a: [1, { y: 2, x: 1 }] })).toBe(stableStringify({ a: [1, { x: 1, y: 2 }], b: 1 }));
    expect(stableStringify({ a: undefined, b: 1 })).toBe('{"b":1}');
  });

  it('cùng state cùng hash, khác state khác hash', () => {
    const a = freshState(T0);
    const b = JSON.parse(JSON.stringify(a));
    expect(stateHash(a)).toBe(stateHash(b));
    b.items.vang = (b.items.vang ?? 0) + 1;
    expect(stateHash(a)).not.toBe(stateHash(b));
  });

  it('diff rồi áp patch ra đúng state sau lệnh, không sửa state cũ', () => {
    const a = freshState(T0);
    const before = stableStringify(a);
    const r = apply(a, { kind: 'claim_idle' }, makeCtx(T0 + 3 * 3600_000, 7));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const patch = diffState(a, r.state);
    expect(patch.length).toBeGreaterThan(0);
    const b = applyPatch(a, patch);
    expect(stateHash(b)).toBe(stateHash(r.state));
    expect(stableStringify(a)).toBe(before);
  });

  it('patch xóa khóa', () => {
    const a = freshState(T0);
    const b = JSON.parse(JSON.stringify(a));
    b.items = { ...b.items, them: 5 };
    const p1 = diffState(a, b);
    expect(stateHash(applyPatch(a, p1))).toBe(stateHash(b));
    const p2 = diffState(b, a);
    expect(p2.some(op => 'del' in op)).toBe(true);
    expect(stateHash(applyPatch(b, p2))).toBe(stateHash(a));
  });
});
