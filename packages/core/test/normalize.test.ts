import { describe, expect, it } from 'vitest';
import { standardData, validateStandard } from '@nxt/data';
import { defaultContent, normalizeTeam, normalizeUnit } from '../src';

const c = defaultContent();

describe('mức chuẩn', () => {
  it('dữ liệu hợp lệ', () => {
    expect(validateStandard(standardData, Object.keys(c.sim.heroes))).toEqual([]);
  });
  it('mọi tướng cùng cấp, sao; mua trùng cộng sao tới mức cao nhất', () => {
    const t = normalizeTeam([{ heroId: 'luu_bi', cell: 4 }, { heroId: 'lu_bo', cell: 0, up: 1 }, { heroId: 'chu_du', cell: 5, up: 99 }], c);
    expect(t.units.map(u => [u.level, u.star])).toEqual([[120, 5], [120, 6], [120, 9]]);
    expect(t.combo && t.synergy).toBe(true);
    expect(t.pet).toBeUndefined();
  });
  it('quái và id lạ bị từ chối', () => {
    const monster = Object.values(c.sim.heroes).find(h => h.monster)!;
    expect(() => normalizeUnit({ heroId: monster.id, cell: 0 }, c)).toThrow();
    expect(() => normalizeUnit({ heroId: 'khong_co', cell: 0 }, c)).toThrow();
  });
});
