// Lệnh claim_quests_all (người mới): nhận hết một tab Nhiệm vụ cho kết quả như bấm Nhận từng cái.
import { describe, expect, it } from 'vitest';
import { makeCtx, questBoard } from '../src';
import type { Ctx, PlayerState } from '../src';
import { mustFail, mustOk, setup } from './helpers';

const MON = Date.UTC(2026, 10, 2, 3, 0, 0);
const at = (dev = false): Ctx => makeCtx(MON, 42, dev);

function start(cleared = 30): PlayerState {
  const { state } = setup({ now: MON });
  return { ...state, campaign: { ...state.campaign, cleared } };
}

/** Đặt mọi nhiệm vụ ngày (không dùng chỉ số state) đủ mục tiêu. */
function dailyDone(state: PlayerState): PlayerState {
  const ctx = at(true);
  let s = state;
  for (const d of ctx.content.quests.daily) if (!d.metric) s = mustOk(s, { kind: 'dev_quest', id: d.id, value: d.target }, ctx).state;
  return s;
}

describe('claim_quests_all', () => {
  it('daily: nhận mọi nhiệm vụ ngày đã xong rồi các rương mốc đủ điểm, giống bấm từng cái', () => {
    const ctx = at();
    const s = dailyDone(start());
    const board = questBoard(s, ctx);
    const ready = board.daily.filter(q => q.done && !q.claimed && !q.locked).map(q => q.def.id);
    expect(ready.length).toBeGreaterThan(1);

    // Bấm từng cái.
    let one = s;
    for (const id of ready) one = mustOk(one, { kind: 'claim_quest', id }, ctx).state;
    const points = one.quests.activity;
    const opened = ctx.content.quests.activity.milestones.map((m, i) => ({ m, i })).filter(x => x.m.at <= points);
    for (const { i } of opened) one = mustOk(one, { kind: 'claim_activity', scope: 'daily', index: i }, ctx).state;

    const all = mustOk(s, { kind: 'claim_quests_all', scope: 'daily' }, ctx);
    expect(all.state.quests).toEqual(one.quests);
    expect(all.state.items).toEqual(one.items);
    expect(all.result.meta?.['count']).toBe(ready.length + opened.length);
    const gained = (all.result.events ?? []).filter(e => e.type === 'activity_gained').reduce((a, e) => a + e.n, 0);
    expect(gained).toBe(points);
    expect((all.result.events ?? []).filter(e => e.type === 'quest_claimed')).toHaveLength(ready.length);
    expect(mustFail(all.state, { kind: 'claim_quests_all', scope: 'daily' }, ctx)).toContain('Chưa có gì');
  });

  it('weekly: nhận các rương tuần đủ điểm', () => {
    const ctx = at();
    expect(mustFail(start(), { kind: 'claim_quests_all', scope: 'weekly' }, ctx)).toContain('Chưa có gì');
    const s = mustOk(dailyDone(start()), { kind: 'claim_quests_all', scope: 'daily' }, ctx).state;
    const n = questBoard(s, ctx).weeklyMilestones.filter(m => m.ready).length;
    expect(n).toBeGreaterThan(0);
    const r = mustOk(s, { kind: 'claim_quests_all', scope: 'weekly' }, ctx);
    expect(r.result.meta?.['count']).toBe(n);
    expect(questBoard(r.state, ctx).weeklyMilestones.filter(m => m.ready)).toHaveLength(0);
  });

  it('achievements: một chuỗi đạt nhiều bậc thì nhận lần lượt hết', () => {
    const dev = at(true);
    const ctx = at();
    const s = mustOk(start(), { kind: 'dev_quest', id: 'a_flawless', value: 1000 }, dev).state;
    const tiers = ctx.content.quests.achievements.find(a => a.id === 'a_flawless')!.tiers.filter(t => t.target <= 1000).length;
    const r = mustOk(s, { kind: 'claim_quests_all', scope: 'achievements' }, ctx);
    expect(r.state.quests.achClaimed['a_flawless']).toBe(tiers);
    expect(Number(r.result.meta?.['count'])).toBeGreaterThanOrEqual(tiers);
    expect(questBoard(r.state, ctx).achievements.filter(a => a.ready)).toHaveLength(0);
  });

  it('Nhiệm vụ chưa mở hoặc loại lạ thì từ chối', () => {
    const ctx = at();
    expect(mustFail(start(0), { kind: 'claim_quests_all', scope: 'daily' }, ctx)).toContain('Nhiệm vụ');
    expect(mustFail(start(), { kind: 'claim_quests_all', scope: 'x' } as never, ctx)).toContain('không hợp lệ');
  });
});
