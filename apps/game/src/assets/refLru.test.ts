// Sổ đếm tham chiếu và LRU (refLru.ts): thứ tự trả là cũ nhất trước, không bao giờ trả khóa còn người dùng hay khóa được giữ,
// tập trận gần nhất giữ đúng KEEP trận.
import { describe, expect, it } from 'vitest';
import { RecentSets, RefLru } from './refLru';

describe('RefLru', () => {
  it('trả cũ nhất trước, giữ tối đa cap khóa rảnh', () => {
    const b = new RefLru();
    for (const k of ['a', 'b', 'c', 'd']) b.add(k);
    expect(b.idle()).toBe(4);
    expect(b.victims(2)).toEqual(['a', 'b']);
    expect(b.victims(4)).toEqual([]);
    // touch đưa a lên mới nhất.
    b.touch('a');
    expect(b.victims(2)).toEqual(['b', 'c']);
  });

  it('không bao giờ trả khóa còn người dùng', () => {
    const b = new RefLru();
    for (const k of ['a', 'b', 'c']) b.add(k);
    b.retain('a'); b.retain('a'); b.retain('b');
    expect(b.victims(0)).toEqual(['c']);
    b.release('a');
    expect(b.victims(0)).toEqual(['c']);
    b.release('a');
    // a vừa thả là mới dùng nhất nên đứng sau c.
    expect(b.victims(0)).toEqual(['c', 'a']);
    // Thả quá tay không xuống dưới 0, retain lại vẫn giữ được.
    b.release('a'); b.retain('a');
    expect(b.count('a')).toBe(1);
    expect(b.victims(0)).toEqual(['c']);
  });

  it('khóa được giữ (vừa xin) không bị trả, trả thay khóa khác nếu đủ', () => {
    const b = new RefLru();
    for (const k of ['a', 'b', 'c', 'd']) b.add(k);
    expect(b.victims(2, new Set(['a']))).toEqual(['b', 'c']);
    expect(b.victims(0, new Set(['a', 'b', 'c', 'd']))).toEqual([]);
  });

  it('khóa lạ bỏ qua, delete gỡ hẳn', () => {
    const b = new RefLru();
    b.retain('x'); b.release('x'); b.touch('x');
    expect(b.has('x')).toBe(false);
    b.add('a'); b.delete('a');
    expect(b.idle()).toBe(0);
    expect(b.victims(0)).toEqual([]);
  });

  it('lặp dựng và hủy con rối nhiều lần không làm rig sống bị trả', () => {
    const b = new RefLru();
    for (let i = 0; i < 40; i++) b.add(`r${i}`);
    b.retain('r0');
    for (let n = 0; n < 100; n++) { b.retain('r5'); b.release('r5'); }
    const out = b.victims(24);
    expect(out).toHaveLength(15);
    expect(out).not.toContain('r0');
    // r5 vừa dùng (mới nhất) nên không nằm trong nhóm cũ nhất.
    expect(out).not.toContain('r5');
  });
});

describe('RecentSets', () => {
  it('giữ đúng keep trận gần nhất, add ghi vào trận đang chạy', () => {
    const r = new RecentSets(3);
    r.begin(['a']);
    r.begin(['b']);
    r.add('x');
    r.begin(['c']);
    expect(['a', 'b', 'c', 'x'].map(k => r.has(k))).toEqual([true, true, true, true]);
    r.begin(['d']);
    expect(r.has('a')).toBe(false);
    expect(r.has('x')).toBe(true);
    r.begin([]);
    expect(r.has('b')).toBe(false);
    expect(r.has('x')).toBe(false);
    expect(r.has('d')).toBe(true);
  });

  it('add trước trận đầu không lỗi', () => {
    const r = new RecentSets(2);
    r.add('a');
    expect(r.has('a')).toBe(true);
  });
});
