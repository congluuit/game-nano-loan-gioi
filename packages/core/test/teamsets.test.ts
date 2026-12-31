import { describe, expect, it } from 'vitest';
import { teamSetOf } from '@nxt/data';
import { teamSetStatus } from '../src';
import type { PlayerState } from '../src';
import { freshHero } from '../src/migrate';
import { mustFail, mustOk, setup } from './helpers';

const SET = teamSetOf('bt_thuc_ngo')!;

function withSet(state: PlayerState): PlayerState {
  const heroes = { ...state.heroes };
  for (const h of SET.heroes) heroes[h.heroId] ??= freshHero(h.heroId);
  return { ...state, heroes };
}

describe('claim_team_set', () => {
  it('thiếu tướng thì từ chối, status nêu tướng thiếu', () => {
    const { ctx } = setup({ fresh: true });
    const state = setup({ fresh: true }).state;
    const st = teamSetStatus(state).find(s => s.def.id === SET.id)!;
    expect(st.claimable).toBe(false);
    expect(st.missing.length).toBeGreaterThan(0);
    expect(st.combos.map(c => c.id)).toEqual(SET.combos);
    expect(mustFail(state, { kind: 'claim_team_set', id: SET.id }, ctx)).toContain('thiếu');
  });

  it('đủ tướng nhận đúng kim cương, lần hai từ chối', () => {
    const { state: s0, ctx } = setup();
    const state = withSet(s0);
    expect(teamSetStatus(state).find(s => s.def.id === SET.id)!.claimable).toBe(true);
    const before = state.items.kimcuong ?? 0;
    const r = mustOk(state, { kind: 'claim_team_set', id: SET.id }, ctx);
    expect((r.state.items.kimcuong ?? 0) - before).toBe(300);
    expect(r.state.codex.sets).toEqual([SET.id]);
    expect(teamSetStatus(r.state).find(s => s.def.id === SET.id)!.claimed).toBe(true);
    expect(mustFail(r.state, { kind: 'claim_team_set', id: SET.id }, ctx)).toContain('Đã nhận');
  });

  it('save không có codex.sets vẫn chạy, bộ lạ bị từ chối', () => {
    const { state: s0, ctx } = setup();
    const { sets: _drop, ...codex } = { ...s0.codex, sets: undefined };
    const state = withSet({ ...s0, codex });
    expect(teamSetStatus(state).every(s => !s.claimed)).toBe(true);
    mustOk(state, { kind: 'claim_team_set', id: SET.id }, ctx);
    expect(mustFail(state, { kind: 'claim_team_set', id: 'khong_co' }, ctx)).toContain('Không có bộ');
  });
});
