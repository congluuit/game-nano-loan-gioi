import { describe, expect, it } from 'vitest';
import { duelData } from '@nxt/data';
import { benchHero, dropAt, fieldHero } from './moves';

const team = [{ h: 'a', c: 0 }, { h: 'b', c: 4 }];

describe('xếp đội Giải Cân Não', () => {
  it('đổi chỗ, dời ô, thay người từ dự bị', () => {
    expect(dropAt(team, 'a', 4)).toEqual([{ h: 'a', c: 4 }, { h: 'b', c: 0 }]);
    expect(dropAt(team, 'a', 8)).toEqual([{ h: 'a', c: 8 }, { h: 'b', c: 4 }]);
    expect(dropAt(team, 'x', 4)).toEqual([{ h: 'a', c: 0 }, { h: 'x', c: 4 }]);
    expect(benchHero(team, 'a')).toEqual([{ h: 'b', c: 4 }]);
  });
  it('sân đủ người thì không thêm, vẫn thay được', () => {
    const full = Array.from({ length: duelData.team }, (_, c) => ({ h: `h${c}`, c }));
    expect(dropAt(full, 'x', 8)).toBeNull();
    expect(fieldHero(full, 'ly_quy')).toBeNull();
    expect(dropAt(full, 'x', 0)).toHaveLength(duelData.team);
  });
});
