// Lưu nhiều đội (reducers/savedTeams.ts): mỗi chế độ 3 ô có tên, lưu, dùng, đổi tên, xóa; bỏ tướng không còn dùng được.
import { describe, expect, it } from 'vitest';
import { lineupOf, SAVED_TEAMS, savedTeamsOf, TEAM_NAME_MAX } from '../src';
import { mustFail, mustOk, setup } from './helpers';

describe('Đội đã lưu', () => {
  it('lưu đội chiến dịch vào ô 1, đổi đội rồi dùng lại ô 1', () => {
    const { state: s0, ctx } = setup();
    const before = lineupOf(s0, 'campaign');
    const { state: s1 } = mustOk(s0, { kind: 'save_team', lineup: 'campaign', index: 0, name: '  Đội  leo tháp ' }, ctx);
    const t = savedTeamsOf(s1, 'campaign');
    expect(t).toHaveLength(SAVED_TEAMS);
    expect(t[0]!.name).toBe('Đội leo tháp');
    expect(t[0]!.slots).toEqual(before);
    expect(t[1]).toBeNull();
    const { state: s2 } = mustOk(s1, { kind: 'set_lineup', lineup: 'campaign', slots: [before[0]!] }, ctx);
    expect(lineupOf(s2, 'campaign')).toHaveLength(1);
    const { state: s3 } = mustOk(s2, { kind: 'load_team', lineup: 'campaign', index: 0 }, ctx);
    expect(lineupOf(s3, 'campaign')).toEqual(before);
  });

  it('mỗi chế độ ô riêng, tên mặc định, giữ tên cũ khi lưu đè', () => {
    const { state: s0, ctx } = setup();
    const { state: s1 } = mustOk(s0, { kind: 'set_lineup', lineup: 'boss', slots: lineupOf(s0, 'campaign').slice(0, 2) }, ctx);
    const { state: s2 } = mustOk(s1, { kind: 'save_team', lineup: 'boss', index: 2 }, ctx);
    expect(savedTeamsOf(s2, 'boss')[2]!.name).toBe('Đội 3');
    expect(savedTeamsOf(s2, 'campaign').every(x => x === null)).toBe(true);
    const { state: s3 } = mustOk(s2, { kind: 'rename_team', lineup: 'boss', index: 2, name: 'Dồn công' }, ctx);
    const { state: s4 } = mustOk(s3, { kind: 'save_team', lineup: 'boss', index: 2 }, ctx);
    expect(savedTeamsOf(s4, 'boss')[2]!.name).toBe('Dồn công');
    const { state: s5 } = mustOk(s4, { kind: 'clear_team', lineup: 'boss', index: 2 }, ctx);
    expect(savedTeamsOf(s5, 'boss')[2]).toBeNull();
    expect(s5.savedTeams?.boss).toBeUndefined();
  });

  it('từ chối ô sai, đội trống, ô chưa lưu, tên quá dài', () => {
    const { state: s0, ctx } = setup();
    expect(mustFail(s0, { kind: 'save_team', lineup: 'campaign', index: 3 }, ctx)).toContain('Ô đội');
    expect(mustFail(s0, { kind: 'save_team', lineup: 'tower', index: 0 }, ctx)).toContain('trống');
    expect(mustFail(s0, { kind: 'load_team', lineup: 'campaign', index: 1 }, ctx)).toContain('chưa lưu');
    expect(mustFail(s0, { kind: 'save_team', lineup: 'campaign', index: 0, name: 'x'.repeat(TEAM_NAME_MAX + 1) }, ctx)).toContain('Tên');
  });

  it('dùng đội có tướng không còn sở hữu thì bỏ tướng đó, báo số người bị bỏ', () => {
    const { state: s0, ctx } = setup();
    const { state: s1 } = mustOk(s0, { kind: 'save_team', lineup: 'campaign', index: 0 }, ctx);
    const gone = lineupOf(s1, 'campaign')[0]!.heroId;
    const heroes = { ...s1.heroes };
    delete heroes[gone];
    const s2 = { ...s1, heroes, lineups: { ...s1.lineups, campaign: [] } };
    const r = mustOk(s2, { kind: 'load_team', lineup: 'campaign', index: 0 }, ctx);
    expect(lineupOf(r.state, 'campaign').some(s => s.heroId === gone)).toBe(false);
    expect(r.result.meta?.dropped).toBe(1);
  });

  it('save hỏng (ô sai hình) coi như chưa lưu', () => {
    const { state: s0 } = setup();
    const bad = { ...s0, savedTeams: { campaign: [{ name: 1 }, 'x', null] as never } };
    expect(savedTeamsOf(bad, 'campaign')).toEqual([null, null, null]);
  });
});
