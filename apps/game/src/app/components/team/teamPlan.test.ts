import { describe, expect, it } from 'vitest';
import { decodeTeam, decodeTeams, encodeTeam, freshState } from '@nxt/core';
import type { PlayerState, TeamCode } from '@nxt/core';
import { content } from '@nxt/data';
import { heroNames, planTeam, planTeams } from './teamPlan';

const hero = freshState(0).heroes[Object.keys(freshState(0).heroes)[0]!]!;
const have = (...ids: string[]): PlayerState => ({ ...freshState(0), heroes: Object.fromEntries(ids.map(id => [id, hero])) });
const team: TeamCode = {
  slots: [{ heroId: 'lu_bo', cell: 0 }, { heroId: 'quan_vu', cell: 1 }, { heroId: 'gia_cat_luong', cell: 6 }], petId: 'coc_vang'
};

describe('planTeam', () => {
  it('đủ tướng: đúng đội đã mã hóa ở save khác', () => {
    const r = decodeTeam(`qua ải nhờ đội này ${encodeTeam(team.slots, team.petId)}`);
    if (!r.ok) throw new Error(r.error);
    const p = planTeam(have('lu_bo', 'quan_vu', 'gia_cat_luong'), r.team, [], 5);
    expect([...p.slots].sort((a, b) => a.cell - b.cell)).toEqual(team.slots);
    expect(p.pet).toEqual({ id: 'coc_vang', owned: false, active: false });
  });

  it('thiếu tướng thì kể tên và xếp phần còn lại đúng ô', () => {
    const p = planTeam(have('lu_bo', 'gia_cat_luong'), team, [], 5);
    expect(p.missing).toEqual(['quan_vu']);
    expect(heroNames(p.missing)).toBe(content.heroes['quan_vu']!.name);
    expect(p.slots).toEqual([team.slots[0], team.slots[2]]);
  });

  it('theo luật tầng: cấm phe, giới hạn số tướng', () => {
    const s = have('lu_bo', 'quan_vu', 'gia_cat_luong');
    const faction = content.heroes['lu_bo']!.faction;
    expect(planTeam(s, team, [{ kind: 'banFaction', faction }], 5).banned).toContain('lu_bo');
    const p = planTeam(s, team, [], 2);
    expect(p.slots).toHaveLength(2);
    expect(p.over).toEqual(['gia_cat_luong']);
  });
});

describe('Chép ba đội', () => {
  const t1: TeamCode = { slots: [{ heroId: 'lu_bo', cell: 1 }, { heroId: 'chu_du', cell: 7 }] };
  const t2: TeamCode = { slots: [{ heroId: 'vo_tong', cell: 0 }, { heroId: 'chu_du', cell: 8 }] };
  const t3: TeamCode = { slots: [{ heroId: 'na_tra', cell: 2 }] };

  it('đọc đủ ba mã nối nhau, kể cả lẫn trong câu chat', () => {
    const codes = [t1, t2, t3].map(t => encodeTeam(t.slots)!);
    expect(decodeTeams(codes.join(' '), 3)).toEqual([t1, t2, t3]);
    expect(decodeTeams(`ba đội nè: ${codes.join(', ')} chép đi`, 3)).toEqual([t1, t2, t3]);
    expect(decodeTeams(codes[0]!, 3)).toEqual([t1]);
    expect(decodeTeams('không có gì', 3)).toEqual([]);
  });

  it('tướng trùng chỉ ở đội đầu, tướng chưa có thì báo thiếu', () => {
    const r = planTeams(have('lu_bo', 'chu_du', 'vo_tong'), [t1, t2, t3], 5);
    expect(r.dup).toEqual(['chu_du']);
    expect(r.plans.map(p => p.slots.map(s => s.heroId))).toEqual([['lu_bo', 'chu_du'], ['vo_tong'], []]);
    expect(r.plans[2]!.missing).toEqual(['na_tra']);
  });
});
