// Chiến dịch 30 ải mỗi chương (chương 1 đến 10 thêm chương 11 đến 15): win_stage v2, claim_chapter_chest, chapterStatus.
import { describe, expect, it } from 'vitest';
import { stageNumber } from '@nxt/data';
import { chapterStatus, nodeStatus } from '../src';
import type { PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, setup } from './helpers';

const withCleared = (state: PlayerState, cleared: number, chestsClaimed: number[] = []): PlayerState =>
  ({ ...state, campaign: { ...state.campaign, cleared, chestsClaimed } });

describe('win_stage v2', () => {
  it('lần đầu qua ải: vàng stageGold và stageFirstClear (kim cương 20 ải thường, 100 ải boss)', () => {
    const { state, ctx } = setup();
    const eco = ctx.content.economy.stage;
    for (const stage of [stageNumber(1, 9), stageNumber(1, 10), stageNumber(2, 30)]) {
      const ready = withCleared(state, stage - 1);
      const r = mustOk(ready, { kind: 'win_stage', stage }, ctx);
      const gem = ctx.content.stageIsBoss(stage) ? eco.bossFirstClearGem : eco.firstClearGem;
      expect(r.state.campaign.cleared).toBe(stage);
      expect(r.state.items['vang']).toBe((ready.items['vang'] ?? 0) + ctx.content.stageGold(stage));
      expect(r.state.items['kimcuong']).toBe((ready.items['kimcuong'] ?? 0) + gem);
      expect(r.result.reward).toEqual([{ item: 'vang', qty: ctx.content.stageGold(stage) }, ...ctx.content.stageFirstClear(stage)]);
      expect(r.result.meta?.['firstClear']).toBe(true);
    }
    expect(eco.firstClearGem).toBe(20);
    expect(eco.bossFirstClearGem).toBe(100);
  });

  it('đánh lại ải cũ: 20% vàng, không kim cương, cleared giữ nguyên', () => {
    const { state, ctx } = setup();
    const ready = withCleared(state, 45);
    const stage = stageNumber(1, 30);
    const r = mustOk(ready, { kind: 'win_stage', stage }, ctx);
    const gold = Math.round(ctx.content.stageGold(stage) * ctx.content.economy.stage.replayGoldRate);
    expect(ctx.content.economy.stage.replayGoldRate).toBe(0.2);
    expect(r.result.reward).toEqual([{ item: 'vang', qty: gold }]);
    expect(r.state.items['kimcuong']).toBe(ready.items['kimcuong']);
    expect(r.state.campaign.cleared).toBe(45);
    expect(r.result.meta?.['firstClear']).toBe(false);
  });

  it('không nhảy ải: chỉ đánh được tới cleared + 1', () => {
    const { state, ctx } = setup();
    const ready = withCleared(state, 29);
    expect(mustFail(ready, { kind: 'win_stage', stage: 31 }, ctx)).toContain('Chưa mở ải');
    expect(mustOk(ready, { kind: 'win_stage', stage: 30 }, ctx).state.campaign.cleared).toBe(30);
  });
});

describe('claim_chapter_chest', () => {
  it('đủ điều kiện: cấp đúng phần thưởng của chapters.json, ghi số thứ tự ải mốc', () => {
    const { state, ctx } = setup();
    const def = ctx.content.campaign.chapters[1]!;
    for (const chest of def.chests) {
      const stage = stageNumber(def.id, chest.at);
      const ready = withCleared(state, stage);
      const r = mustOk(ready, { kind: 'claim_chapter_chest', chapter: def.id, at: chest.at }, ctx);
      expect(r.result.reward).toEqual(chest.reward);
      for (const { item, qty } of chest.reward) expect(r.state.items[item]).toBe((ready.items[item] ?? 0) + qty);
      expect(r.state.campaign.chestsClaimed).toEqual([stage]);
      expect(r.state.campaign.cleared).toBe(stage);
      expectNoNegative(r.state);
    }
  });

  it('nhận hai lần bị từ chối, rương khác cùng chương vẫn nhận được', () => {
    const { state, ctx } = setup();
    const ready = withCleared(state, stageNumber(1, 30));
    const once = mustOk(ready, { kind: 'claim_chapter_chest', chapter: 1, at: 10 }, ctx).state;
    expect(mustFail(once, { kind: 'claim_chapter_chest', chapter: 1, at: 10 }, ctx)).toContain('Đã nhận');
    const twice = mustOk(once, { kind: 'claim_chapter_chest', chapter: 1, at: 30 }, ctx).state;
    expect(twice.campaign.chestsClaimed).toEqual([10, 30]);
  });

  it('chưa qua ải mốc thì từ chối, vừa qua thì nhận được', () => {
    const { state, ctx } = setup();
    const stage = stageNumber(3, 20);
    expect(mustFail(withCleared(state, stage - 1), { kind: 'claim_chapter_chest', chapter: 3, at: 20 }, ctx)).toContain('Chưa qua');
    mustOk(withCleared(state, stage), { kind: 'claim_chapter_chest', chapter: 3, at: 20 }, ctx);
  });

  it('chương sai, mốc không có rương, số không nguyên đều từ chối', () => {
    const { state, ctx } = setup();
    const ready = withCleared(state, ctx.content.maxStage);
    for (const chapter of [0, ctx.content.campaign.chapters.length + 1, 1.5, Number.NaN]) {
      expect(mustFail(ready, { kind: 'claim_chapter_chest', chapter, at: 10 }, ctx)).toContain('Không có chương');
    }
    for (const at of [0, 5, 15, 31, 10.5]) {
      expect(mustFail(ready, { kind: 'claim_chapter_chest', chapter: 1, at }, ctx)).toContain('không có rương');
    }
  });

  it('mọi rương của mọi chương nhận được đúng một lần, không vật phẩm nào âm', () => {
    const { state, ctx } = setup();
    let s = withCleared(state, ctx.content.maxStage);
    let count = 0;
    for (const def of ctx.content.campaign.chapters) {
      for (const chest of def.chests) {
        s = mustOk(s, { kind: 'claim_chapter_chest', chapter: def.id, at: chest.at }, ctx).state;
        count++;
      }
    }
    expect(s.campaign.chestsClaimed).toHaveLength(count);
    expect(new Set(s.campaign.chestsClaimed).size).toBe(count);
    expectNoNegative(s);
  });
});

describe('chapterStatus', () => {
  it('chương ngoài khoảng trả null', () => {
    const { state, ctx } = setup();
    expect(chapterStatus(state, 0, ctx.content)).toBeNull();
    expect(chapterStatus(state, ctx.content.campaign.chapters.length + 1, ctx.content)).toBeNull();
  });

  it('người mới: chương 1 mở, đang ở ải 1, rương chưa sẵn; chương 2 khóa', () => {
    const { state, ctx } = setup();
    const c1 = chapterStatus(state, 1, ctx.content)!;
    expect(c1).toMatchObject({ chapter: 1, first: 1, last: 30, clearedInChapter: 0, unlocked: true, done: false, current: 1 });
    expect(c1.chests.map(c => [c.at, c.stage, c.ready, c.claimed])).toEqual([[10, 10, false, false], [20, 20, false, false], [30, 30, false, false]]);
    const c2 = chapterStatus(state, 2, ctx.content)!;
    expect(c2).toMatchObject({ first: 31, last: 60, unlocked: false, current: null, clearedInChapter: 0 });
  });

  it('giữa chương 2: đếm ải đã qua, rương mốc 10 sẵn, đã nhận thì claimed', () => {
    const { state, ctx } = setup();
    const s = withCleared(state, stageNumber(2, 14), [stageNumber(1, 10)]);
    const c1 = chapterStatus(s, 1, ctx.content)!;
    expect(c1).toMatchObject({ done: true, clearedInChapter: 30, current: null });
    expect(c1.chests.map(c => [c.ready, c.claimed])).toEqual([[false, true], [true, false], [true, false]]);
    const c2 = chapterStatus(s, 2, ctx.content)!;
    expect(c2).toMatchObject({ unlocked: true, done: false, clearedInChapter: 14, current: stageNumber(2, 15) });
    expect(c2.chests.map(c => c.ready)).toEqual([true, false, false]);
  });

  it('qua ải boss chương thì chương sau mở, chương này xong', () => {
    const { state, ctx } = setup();
    const s = withCleared(state, stageNumber(3, 30));
    expect(chapterStatus(s, 3, ctx.content)).toMatchObject({ done: true, current: null });
    expect(chapterStatus(s, 4, ctx.content)).toMatchObject({ unlocked: true, current: stageNumber(4, 1), clearedInChapter: 0 });
  });
});

describe('nodeStatus', () => {
  it('mốc 4 chương 1: ba ải 10 đến 12, boss nhỏ, chứa rương ải 10, thưởng lần đầu gộp đủ ba ải khi chưa tới', () => {
    const { state, ctx } = setup();
    const s = nodeStatus(withCleared(state, 2), 1, 4, ctx.content)!;
    expect(s.stages.map(x => x.idx)).toEqual([10, 11, 12]);
    expect(s.kind).toBe('mini');
    expect(s.reached).toBe(false);
    expect(s.chest?.at).toBe(10);
    const gold = [10, 11, 12].reduce((sum, i) => sum + ctx.content.stageGold(stageNumber(1, i)), 0);
    expect(s.pendingFirstClear.find(r => r.item === 'vang')?.qty).toBe(gold);
    expect(s.pendingFirstClear.find(r => r.item === 'kimcuong')?.qty).toBe(100 + 20 + 20);
    expect(s.nextChest).toEqual({ at: 10, stagesLeft: 8 });
  });

  it('qua một phần mốc thì chỉ gộp ải chưa qua; qua hết thì rỗng, rương chờ nhận có stagesLeft 0', () => {
    const { state, ctx } = setup();
    const mid = nodeStatus(withCleared(state, 10), 1, 4, ctx.content)!;
    expect(mid.reached).toBe(true);
    expect(mid.stages.map(x => x.cleared)).toEqual([true, false, false]);
    expect(mid.stages[1]!.current).toBe(true);
    expect(mid.pendingFirstClear.find(r => r.item === 'kimcuong')?.qty).toBe(40);
    expect(mid.chest?.ready).toBe(true);
    expect(mid.nextChest).toEqual({ at: 10, stagesLeft: 0 });
    const done = nodeStatus(withCleared(state, 12, [10]), 1, 4, ctx.content)!;
    expect(done.done).toBe(true);
    expect(done.pendingFirstClear).toEqual([]);
    expect(done.nextChest).toEqual({ at: 20, stagesLeft: 8 });
  });

  it('mốc 10 là boss chương, mốc thường không có rương; mốc ngoài khoảng trả null', () => {
    const { state, ctx } = setup();
    const boss = nodeStatus(state, 2, 10, ctx.content)!;
    expect(boss.kind).toBe('boss');
    expect(boss.stages[2]!.chapterBoss).toBe(true);
    expect(boss.chest?.at).toBe(30);
    expect(boss.reached).toBe(false);
    expect(nodeStatus(state, 1, 2, ctx.content)!.chest).toBeNull();
    expect(nodeStatus(state, 1, 2, ctx.content)!.kind).toBe('camp');
    expect(nodeStatus(state, 1, 11, ctx.content)).toBeNull();
    expect(nodeStatus(state, 1, 0, ctx.content)).toBeNull();
  });
});
