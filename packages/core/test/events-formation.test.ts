// Tuần Trận Pháp: boost formation của events.json làm lại phần "trận pháp chỉ định +50%" bỏ ở. Phiên trận ghi
// at lúc start_battle nên battleInputFor dựng thêm luật stat phe ta theo giờ đó: client và server ra cùng BattleInput.
import { describe, expect, it } from 'vitest';
import { activeFormations } from '@nxt/sim';
import { battleInputFor, eventFormationBoost, FORMATION_BOOST_MODES, formationBoostModifiers, makeCtx } from '../src';
import type { PlayerState } from '../src';
import { mustOk, setup } from './helpers';

const vn = (iso: string) => Date.parse(`${iso}+07:00`);
/** Giữa lượt Tuần Trận Pháp (thứ Hai 05:00 tới thứ Hai sau). */
const IN = vn('2026-11-25T12:00:00');
/** Tuần sau đó (Tuần Đấu Trường), không có boost formation. */
const OUT = vn('2026-12-02T12:00:00');

const { state: fresh, ctx } = setup();
const c = ctx.content;

/** Đội chiến dịch đứng đúng hình đầu tiên của trận pháp id (đủ người thì phần còn lại ở ô trống khác). */
function standIn(s: PlayerState, id: string): PlayerState {
  const def = c.sim.formations.find(f => f.id === id)!;
  const shape = def.shapes[0]!;
  const heroes = s.lineups.campaign.map(x => x.heroId);
  const rest = Array.from({ length: 9 }, (_, i) => i).filter(i => !shape.includes(i));
  const slots = heroes.slice(0, shape.length).map((heroId, i) => ({ heroId, cell: shape[i]! }));
  return { ...s, lineups: { ...s.lineups, campaign: slots.concat(heroes.slice(shape.length, shape.length + 1).map((heroId, i) => ({ heroId, cell: rest[i]! }))) } };
}

describe('Tuần Trận Pháp: trận pháp chỉ định mạnh thêm', () => {
  it('chỉ có trong lượt Tuần Trận Pháp, trận pháp xoay theo tuần, pct 0,5', () => {
    const fb = eventFormationBoost(IN, c)!;
    expect(fb).not.toBeNull();
    expect(fb.event).toBe('tuan_tran_phap');
    expect(fb.pct).toBe(0.5);
    expect(c.sim.formations.some(f => f.id === fb.formation)).toBe(true);
    expect(eventFormationBoost(OUT, c)).toBeNull();
  });

  it('đội đứng đúng trận pháp chỉ định thì trận PvE có thêm luật stat phe ta bằng nửa thưởng chỉ số; đứng sai hay ngoài tuần thì không', () => {
    const fb = eventFormationBoost(IN, c)!;
    const def = c.sim.formations.find(f => f.id === fb.formation)!;
    const s0 = standIn({ ...fresh, campaign: { ...fresh.campaign, cleared: 5 } }, fb.formation);
    expect(activeFormations(s0.lineups.campaign.map(x => x.cell), c.sim.formations).map(f => f.id)).toContain(fb.formation);
    const r = mustOk(s0, { kind: 'start_battle', spec: { mode: 'campaign', stage: 6 } }, makeCtx(IN, 7));
    const input = battleInputFor(r.state, r.state.battle.session!, c);
    const want = def.bonus.map(b => ({ kind: 'stat', side: 0, stat: b.stat, value: b.value * 0.5 }));
    for (const m of want) expect(input.modifiers).toContainEqual(m);
    // Cùng phiên dựng lại (server chạy lại) ra cùng đầu vào dù giờ máy chủ đã sang tuần khác.
    expect(battleInputFor(r.state, r.state.battle.session!, makeCtx(OUT, 7).content)).toEqual(input);
    // Ngoài tuần: không có luật thêm.
    const out = mustOk(s0, { kind: 'start_battle', spec: { mode: 'campaign', stage: 6 } }, makeCtx(OUT, 7));
    expect(battleInputFor(out.state, out.state.battle.session!, c).modifiers ?? []).not.toContainEqual(want[0]);
    // Đội không đứng trận pháp chỉ định: không có luật thêm.
    const other = c.sim.formations.find(f => f.id !== fb.formation && !f.shapes.some(sh => def.shapes.some(d => d.every(x => sh.includes(x)))))!;
    const s1 = standIn(s0, other.id);
    if (!activeFormations(s1.lineups.campaign.map(x => x.cell), c.sim.formations).some(f => f.id === fb.formation)) {
      expect(formationBoostModifiers(s1.lineups.campaign.map(x => ({ heroId: x.heroId, cell: x.cell, level: 1 })), IN, c)).toEqual([]);
    }
  });

  it('chỉ áp trận PvE, không áp đấu người', () => {
    for (const m of ['arena', 'guild_war'] as const) expect(FORMATION_BOOST_MODES.has(m)).toBe(false);
    for (const m of ['campaign', 'tower', 'dungeon', 'elite', 'boss', 'gate'] as const) expect(FORMATION_BOOST_MODES.has(m)).toBe(true);
  });
});
