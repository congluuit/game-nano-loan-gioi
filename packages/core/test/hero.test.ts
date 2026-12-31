import { describe, expect, it } from 'vitest';
import { MAX_ON_FIELD } from '@nxt/sim';
import type { PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, setup, withItems } from './helpers';

function offField(state: PlayerState): string {
  const on = new Set(state.lineups.campaign.map(s => s.heroId));
  const id = Object.keys(state.heroes).find(h => !on.has(h));
  if (!id) throw new Error('Cần một tướng chưa lên sân để test');
  return id;
}

function cellOf(state: PlayerState, heroId: string): number {
  const s = state.lineups.campaign.find(x => x.heroId === heroId);
  if (!s) throw new Error(`${heroId} không ở trên sân`);
  return s.cell;
}

describe('place và remove', () => {
  it('đội hình mặc định đã đầy: đặt tướng mới vào ô trống bị từ chối', () => {
    const { state, ctx } = setup();
    expect(state.lineups.campaign.length).toBe(MAX_ON_FIELD);
    const used = new Set(state.lineups.campaign.map(s => s.cell));
    const empty = [0, 1, 2, 3, 4, 5, 6, 7, 8].find(c => !used.has(c))!;
    expect(mustFail(state, { kind: 'place', heroId: offField(state), cell: empty }, ctx)).toContain(`${MAX_ON_FIELD}`);
  });

  it('bỏ một tướng rồi đặt tướng mới vào ô trống', () => {
    const { state, ctx } = setup();
    const first = state.lineups.campaign[0]!;
    const removed = mustOk(state, { kind: 'remove', heroId: first.heroId }, ctx).state;
    expect(removed.lineups.campaign.length).toBe(MAX_ON_FIELD - 1);
    expect(removed.lineups.campaign.some(s => s.heroId === first.heroId)).toBe(false);
    const newbie = offField(removed);
    const placed = mustOk(removed, { kind: 'place', heroId: newbie, cell: first.cell }, ctx).state;
    expect(placed.lineups.campaign.length).toBe(MAX_ON_FIELD);
    expect(cellOf(placed, newbie)).toBe(first.cell);
  });

  it('dời tướng đang trên sân sang ô trống', () => {
    const { state, ctx } = setup();
    const a = state.lineups.campaign[0]!;
    const removed = mustOk(state, { kind: 'remove', heroId: state.lineups.campaign[1]!.heroId }, ctx).state;
    const freed = state.lineups.campaign[1]!.cell;
    const moved = mustOk(removed, { kind: 'place', heroId: a.heroId, cell: freed }, ctx).state;
    expect(cellOf(moved, a.heroId)).toBe(freed);
    expect(moved.lineups.campaign.length).toBe(MAX_ON_FIELD - 1);
  });

  it('ô có người và tướng đang trên sân: đổi chỗ', () => {
    const { state, ctx } = setup();
    const [a, b] = state.lineups.campaign as [typeof state.lineups.campaign[0], typeof state.lineups.campaign[0]];
    const r = mustOk(state, { kind: 'place', heroId: a.heroId, cell: b.cell }, ctx).state;
    expect(cellOf(r, a.heroId)).toBe(b.cell);
    expect(cellOf(r, b.heroId)).toBe(a.cell);
    expect(r.lineups.campaign.length).toBe(MAX_ON_FIELD);
  });

  it('ô có người và tướng chưa lên sân: thay thế, số tướng không đổi', () => {
    const { state, ctx } = setup();
    const target = state.lineups.campaign[2]!;
    const newbie = offField(state);
    const r = mustOk(state, { kind: 'place', heroId: newbie, cell: target.cell }, ctx).state;
    expect(cellOf(r, newbie)).toBe(target.cell);
    expect(r.lineups.campaign.some(s => s.heroId === target.heroId)).toBe(false);
    expect(r.lineups.campaign.length).toBe(MAX_ON_FIELD);
  });

  it('đặt vào đúng ô đang đứng thì không đổi gì', () => {
    const { state, ctx } = setup();
    const a = state.lineups.campaign[0]!;
    const r = mustOk(state, { kind: 'place', heroId: a.heroId, cell: a.cell }, ctx);
    expect(r.state.lineups.campaign).toEqual(state.lineups.campaign);
    expect(r.result.meta?.['changed']).toBe(false);
  });

  it('ô ngoài 0..8 hoặc không nguyên, tướng lạ bị từ chối', () => {
    const { state, ctx } = setup();
    const a = state.lineups.campaign[0]!.heroId;
    mustFail(state, { kind: 'place', heroId: a, cell: -1 }, ctx);
    mustFail(state, { kind: 'place', heroId: a, cell: 9 }, ctx);
    mustFail(state, { kind: 'place', heroId: a, cell: 1.5 }, ctx);
    expect(mustFail(state, { kind: 'place', heroId: 'khong_ai', cell: 0 }, ctx)).toContain('Không có tướng');
  });

  it('remove tướng không ở trên sân không đổi gì', () => {
    const { state, ctx } = setup();
    const r = mustOk(state, { kind: 'remove', heroId: offField(state) }, ctx);
    expect(r.state.lineups.campaign).toEqual(state.lineups.campaign);
    expect(r.result.meta?.['changed']).toBe(false);
  });
});

describe('win_stage', () => {
  it('lần đầu qua ải thường: đủ vàng, kim cương firstClearGem, cleared tăng', () => {
    const { state, ctx } = setup();
    const eco = ctx.content.economy.stage;
    expect(ctx.content.stageIsBoss(1)).toBe(false);
    const r = mustOk(state, { kind: 'win_stage', stage: 1 }, ctx);
    const gold = ctx.content.stageGold(1);
    expect(r.state.campaign.cleared).toBe(1);
    expect(r.state.items['vang']).toBe((state.items['vang'] ?? 0) + gold);
    expect(r.state.items['kimcuong']).toBe((state.items['kimcuong'] ?? 0) + eco.firstClearGem);
    expect(r.result.meta?.['firstClear']).toBe(true);
    expect(r.result.reward).toEqual([{ item: 'vang', qty: gold }, { item: 'kimcuong', qty: eco.firstClearGem }]);
  });

  it('đánh lại: chỉ vàng theo replayGoldRate, không kim cương, cleared giữ nguyên', () => {
    const { state, ctx } = setup();
    const eco = ctx.content.economy.stage;
    const first = mustOk(state, { kind: 'win_stage', stage: 1 }, ctx).state;
    const r = mustOk(first, { kind: 'win_stage', stage: 1 }, ctx);
    const expected = Math.round(ctx.content.stageGold(1) * eco.replayGoldRate);
    expect(r.state.campaign.cleared).toBe(1);
    expect(r.state.items['vang']).toBe((first.items['vang'] ?? 0) + expected);
    expect(r.state.items['kimcuong']).toBe(first.items['kimcuong']);
    expect(r.result.meta?.['firstClear']).toBe(false);
    expect(r.result.reward).toEqual([{ item: 'vang', qty: expected }]);
  });

  it('ải boss lần đầu thưởng bossFirstClearGem', () => {
    const { state, ctx } = setup({ dev: true });
    const eco = ctx.content.economy.stage;
    let boss = 1;
    while (!ctx.content.stageIsBoss(boss)) boss++;
    const ready = mustOk(state, { kind: 'dev_set_cleared', stage: boss - 1 }, ctx).state;
    const r = mustOk(ready, { kind: 'win_stage', stage: boss }, ctx);
    expect(r.state.items['kimcuong']).toBe((ready.items['kimcuong'] ?? 0) + eco.bossFirstClearGem);
    expect(r.state.campaign.cleared).toBe(boss);
  });

  it('không cho nhảy quá cleared + 1, từ chối stage ngoài 1..maxStage', () => {
    const { state, ctx } = setup();
    expect(mustFail(state, { kind: 'win_stage', stage: 2 }, ctx)).toContain('Chưa mở ải');
    mustFail(state, { kind: 'win_stage', stage: 0 }, ctx);
    mustFail(state, { kind: 'win_stage', stage: ctx.content.maxStage + 1 }, ctx);
    mustFail(state, { kind: 'win_stage', stage: 1.5 }, ctx);
  });

  it('qua ải cuối cùng rồi đánh lại không vượt maxStage', () => {
    // Sau ngày mở chương cuối (release.json chapter), không thì ải cuối còn khóa theo ngày.
    const { state, ctx } = setup({ dev: true, now: Date.UTC(2028, 0, 1) });
    const max = ctx.content.maxStage;
    const ready = mustOk(state, { kind: 'dev_set_cleared', stage: max - 1 }, ctx).state;
    const r = mustOk(ready, { kind: 'win_stage', stage: max }, ctx).state;
    expect(r.campaign.cleared).toBe(max);
    const again = mustOk(r, { kind: 'win_stage', stage: max }, ctx);
    expect(again.state.campaign.cleared).toBe(max);
    expect(again.result.meta?.['firstClear']).toBe(false);
  });
});

describe('set_speed, set_auto, dev_set_cleared', () => {
  it('set_speed nhận 1, 2, 3 và từ chối giá trị khác', () => {
    const { state, ctx } = setup();
    for (const speed of [1, 2, 3] as const) {
      expect(mustOk(state, { kind: 'set_speed', speed }, ctx).state.settings.speed).toBe(speed);
    }
    mustFail(state, { kind: 'set_speed', speed: 4 as 1 }, ctx);
    mustFail(state, { kind: 'set_speed', speed: 0 as 1 }, ctx);
  });

  it('set_auto đổi cờ, từ chối giá trị không phải boolean', () => {
    const { state, ctx } = setup();
    expect(mustOk(state, { kind: 'set_auto', auto: false }, ctx).state.settings.auto).toBe(false);
    expect(mustOk(state, { kind: 'set_auto', auto: true }, ctx).state.settings.auto).toBe(true);
    mustFail(state, { kind: 'set_auto', auto: 'yes' as unknown as boolean }, ctx);
  });

  it('dev_set_cleared trong 0..maxStage, từ chối ngoài khoảng và khi không có ctx.dev', () => {
    const { state, ctx } = setup({ dev: true });
    expect(mustOk(state, { kind: 'dev_set_cleared', stage: 0 }, ctx).state.campaign.cleared).toBe(0);
    expect(mustOk(state, { kind: 'dev_set_cleared', stage: ctx.content.maxStage }, ctx).state.campaign.cleared).toBe(ctx.content.maxStage);
    mustFail(state, { kind: 'dev_set_cleared', stage: -1 }, ctx);
    mustFail(state, { kind: 'dev_set_cleared', stage: ctx.content.maxStage + 1 }, ctx);
    mustFail(state, { kind: 'dev_set_cleared', stage: 2.5 }, ctx);
    const prod = setup({ dev: false });
    mustFail(prod.state, { kind: 'dev_set_cleared', stage: 3 }, prod.ctx);
  });
});

describe('đội theo khóa', () => {
  it('place, remove, set_lineup ghi đúng đội của khóa, không đụng đội chiến dịch', () => {
    const { state, ctx } = setup();
    const camp = state.lineups.campaign;
    const a = mustOk(state, { kind: 'place', heroId: 'lu_bo', cell: 4, lineup: 'tower' }, ctx).state;
    expect(a.lineups.tower).toEqual([{ heroId: 'lu_bo', cell: 4 }]);
    expect(a.lineups.campaign).toEqual(camp);
    const b = mustOk(a, { kind: 'place', heroId: 'lu_bo', cell: 2, lineup: 'faction:tamquoc' }, ctx).state;
    expect(b.tower.factionLineups['tamquoc']).toEqual([{ heroId: 'lu_bo', cell: 2 }]);
    expect(b.lineups.tower).toEqual([{ heroId: 'lu_bo', cell: 4 }]);
    const c = mustOk(b, { kind: 'remove', heroId: 'lu_bo', lineup: 'tower' }, ctx).state;
    expect(c.lineups.tower).toEqual([]);
    const d = mustOk(c, { kind: 'set_lineup', lineup: 'tower', slots: camp }, ctx).state;
    expect(d.lineups.tower).toEqual(camp);
    mustFail(state, { kind: 'place', heroId: 'lu_bo', cell: 0, lineup: 'faction:khong_co' as 'tower' }, ctx);
  });

  it('set_lineup từ chối tướng chưa có, trùng tướng, trùng ô, quá số người', () => {
    const { state, ctx } = setup();
    const lu = { heroId: 'lu_bo', cell: 0 };
    mustFail(state, { kind: 'set_lineup', lineup: 'tower', slots: [{ heroId: 'khong_co', cell: 0 }] }, ctx);
    mustFail(state, { kind: 'set_lineup', lineup: 'tower', slots: [lu, { ...lu, cell: 1 }] }, ctx);
    mustFail(state, { kind: 'set_lineup', lineup: 'tower', slots: [lu, { heroId: 'chu_du', cell: 0 }] }, ctx);
    const six = Object.keys(state.heroes).slice(0, MAX_ON_FIELD + 1).map((heroId, cell) => ({ heroId, cell }));
    mustFail(state, { kind: 'set_lineup', lineup: 'tower', slots: six }, ctx);
    expect(mustOk(state, { kind: 'set_lineup', lineup: 'tower', slots: [] }, ctx).state.lineups.tower).toEqual([]);
  });
});
