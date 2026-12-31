// Phó bản tài nguyên: dungeonView, dungeon_win, dungeon_sweep, dev_set_dungeon.
// Số liệu (bậc, thưởng, vé, ải mở) đọc từ ctx.content, không chép cứng, vì dungeons.json còn được cân lại.
import { describe, expect, it } from 'vitest';
import { mergeReward, stageDef } from '@nxt/data';
import type { DungeonDef } from '@nxt/data';
import { apply, dungeonView, makeCtx } from '../src';
import type { Ctx, PlayerState } from '../src';
import { refillTickets } from '../src/reducers/tickets';
import { unlockStage } from '../src/unlocks';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const withCleared = (state: PlayerState, cleared: number): PlayerState => ({ ...state, campaign: { ...state.campaign, cleared } });
// Càn quét mở ở VIP 2 (sweep.json), save thắng bậc trong test có sẵn điểm VIP để càn quét được.
const withTop = (state: PlayerState, id: string, topTier: number): PlayerState =>
  ({ ...state, items: { ...state.items, vip_exp: 100 }, dungeons: { ...state.dungeons, [id]: { topTier } } });

const dungeon = (ctx: Ctx, id: string): DungeonDef => ctx.content.dungeons.dungeons.find(d => d.id === id)!;
/** Phó bản chỉ có thưởng cố định (không drops, không equips) để so số chính xác. */
const plainDungeon = (ctx: Ctx) => ctx.content.dungeons.dungeons.find(d => d.tiers.every(t => !t.drops?.length && !t.equips))!;
/** Phó bản có trang bị rơi. */
const equipDungeon = (ctx: Ctx) => ctx.content.dungeons.dungeons.find(d => d.tiers.some(t => t.equips))!;

/** State đã qua mọi ải, đã phát vé hôm nay, cộng thêm vé tickets cho phó bản def. */
function ready(def?: (ctx: Ctx) => DungeonDef, extra = 0) {
  const { state, ctx } = setup();
  const d = (def ?? plainDungeon)(ctx);
  const s = refillTickets(withCleared(state, ctx.content.maxStage), ctx);
  return { state: withItems(s, { [d.ticket]: (s.items[d.ticket] ?? 0) + extra }), ctx, def: d };
}

const scale = (reward: { item: string; qty: number }[], n: number) => reward.map(r => ({ item: r.item, qty: r.qty * n }));

describe('dungeonView', () => {
  it('phó bản lạ trả null', () => {
    const { state, ctx } = setup();
    expect(dungeonView(state, 'khong_co', ctx)).toBeNull();
  });

  it('tính năng khóa: unlocked false, mọi bậc khóa "Qua ải ..." theo nhãn stageDef, không có vé', () => {
    const { state, ctx } = setup();
    for (const def of ctx.content.dungeons.dungeons) {
      const v = dungeonView(withCleared(state, 0), def.id, ctx)!;
      expect(v.unlocked).toBe(false);
      expect(v.tickets).toBe(0);
      v.tiers.forEach((t, i) => {
        const need = Math.max(def.tiers[i]!.stage, unlockStage(def.feature, ctx.content));
        expect(t.open).toBe(false);
        expect(t.canFight).toBe(false);
        expect(t.lock).toBe(`Qua ải ${stageDef(need).label}`);
      });
    }
  });

  it('vừa mở tính năng: vé đã tính phần phát hôm nay, bậc 1 đánh được, bậc sau ghi lý do khóa', () => {
    const { state, ctx } = setup();
    const def = plainDungeon(ctx);
    const v = dungeonView(withCleared(state, def.tiers[1]!.stage), def.id, ctx)!;
    expect(v.unlocked).toBe(true);
    expect(v.tickets).toBe(ctx.content.items[def.ticket]!.daily);
    expect(v.tiers[0]).toMatchObject({ tier: 1, open: true, cleared: false, canFight: true, canSweep: false, lock: '' });
    expect(v.tiers[1]!.lock).toBe('Thắng bậc 1 trước');
    expect(v.tiers[2]!.lock).toBe(`Qua ải ${stageDef(def.tiers[2]!.stage).label}`);
    expect(v.buyCost).toEqual({ item: 'kimcuong', qty: ctx.content.items[def.ticket]!.buyGem![0] });
    expect(v.buyLeft).toBe(ctx.content.items[def.ticket]!.buyGem!.length);
  });

  it('đã thắng bậc: cleared, canSweep khi còn vé; hết vé thì không đánh, không quét', () => {
    const { state, ctx, def } = ready();
    const s = withTop(state, def.id, 3);
    const v = dungeonView(s, def.id, ctx)!;
    expect(v.topTier).toBe(3);
    expect(v.tiers.slice(0, 4).map(t => t.open)).toEqual([true, true, true, true]);
    expect(v.tiers.slice(0, 4).map(t => t.canSweep)).toEqual([true, true, true, false]);
    expect(v.tiers[4]!.lock).toBe('Thắng bậc 4 trước');
    const empty = dungeonView(withItems(s, { [def.ticket]: 0 }), def.id, ctx)!;
    expect(empty.tiers.some(t => t.canFight || t.canSweep)).toBe(false);
  });
});

describe('dungeon_win', () => {
  it('thắng bậc 1: trừ 1 vé, thưởng đúng bảng, nâng topTier, firstClear; thắng lại không firstClear', () => {
    const { state, ctx, def } = ready();
    const t = def.tiers[0]!;
    const before = state.items[def.ticket]!;
    const r = mustOk(state, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx);
    expect(r.state.items[def.ticket]).toBe(before - 1);
    expect(r.result.cost).toEqual([{ item: def.ticket, qty: 1 }]);
    expect(r.result.reward).toEqual(mergeReward(t.reward));
    for (const x of t.reward) expect(r.state.items[x.item]).toBe((state.items[x.item] ?? 0) + x.qty);
    expect(r.state.dungeons[def.id]).toEqual({ topTier: 1 });
    expect(r.result.meta?.['firstClear']).toBe(true);
    expect(r.result.events?.find(e => e.type === 'dungeon_cleared')).toMatchObject({ n: 1, tags: { dungeon: def.id, tier: 1, sweep: false } });
    const again = mustOk(r.state, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx);
    expect(again.result.meta?.['firstClear']).toBe(false);
    expect(again.state.dungeons[def.id]).toEqual({ topTier: 1 });
    expectNoNegative(again.state);
  });

  it('thắng bậc mới nhất mở bậc kế, đánh lại bậc thấp không hạ topTier', () => {
    const { state, ctx, def } = ready(undefined, 5);
    let s = state;
    for (let tier = 1; tier <= 3; tier++) s = mustOk(s, { kind: 'dungeon_win', dungeon: def.id, tier }, ctx).state;
    expect(s.dungeons[def.id]!.topTier).toBe(3);
    s = mustOk(s, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx).state;
    expect(s.dungeons[def.id]!.topTier).toBe(3);
  });

  it('bậc khóa, chưa đủ ải, tính năng khóa, phó bản lạ, bậc ngoài khoảng đều bị từ chối', () => {
    const { state, ctx, def } = ready();
    expect(mustFail(state, { kind: 'dungeon_win', dungeon: def.id, tier: 2 }, ctx)).toContain('Thắng bậc 1 trước');
    const low = withTop(withCleared(state, def.tiers[1]!.stage - 1), def.id, 1);
    expect(mustFail(low, { kind: 'dungeon_win', dungeon: def.id, tier: 2 }, ctx)).toContain(`Qua ải ${stageDef(def.tiers[1]!.stage).label}`);
    const locked = withCleared(state, unlockStage(def.feature, ctx.content) - 1);
    expect(mustFail(locked, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx)).toContain('mở ở ải');
    expect(mustFail(state, { kind: 'dungeon_win', dungeon: 'khong_co', tier: 1 }, ctx)).toContain('Không có phó bản');
    for (const tier of [0, def.tiers.length + 1, 1.5, Number.NaN]) {
      expect(mustFail(state, { kind: 'dungeon_win', dungeon: def.id, tier }, ctx)).toContain('Bậc phải là số nguyên');
    }
  });

  it('hết vé thì từ chối, không âm', () => {
    const { state, ctx, def } = ready();
    const empty = withItems(state, { [def.ticket]: 0 });
    expect(mustFail(empty, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx)).toContain('Không đủ vé');
    let s = state;
    for (let i = 0; i < state.items[def.ticket]!; i++) s = mustOk(s, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx).state;
    expect(s.items[def.ticket]).toBe(0);
    mustFail(s, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx);
    expectNoNegative(s);
  });

  it('thua không gửi dungeon_win nên không mất vé (battle_end thua không đụng vé)', () => {
    const { state, ctx, def } = ready();
    const r = mustOk(state, { kind: 'battle_end', mode: 'dungeon', win: false, lost: 5, damage: 100 }, ctx);
    expect(r.state.items[def.ticket]).toBe(state.items[def.ticket]);
    expect(r.state.dungeons[def.id]).toBeUndefined();
  });

  it('sang ngày mới mà chưa có lệnh nào phát vé: dungeon_win phát vé trước rồi mới trừ', () => {
    const { state, ctx, def } = ready();
    const daily = ctx.content.items[def.ticket]!.daily!;
    const empty = withItems(state, { [def.ticket]: 0 });
    const tomorrow = makeCtx(NOW + 24 * 60 * 60 * 1000, 3);
    expect(dungeonView(empty, def.id, tomorrow)!.tickets).toBe(daily);
    const r = mustOk(empty, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, tomorrow);
    expect(r.state.items[def.ticket]).toBe(daily - 1);
  });

  it('sự kiện dungeon_cleared làm nhiệm vụ ngày d_dungeon tăng', () => {
    const { state, ctx, def } = ready(undefined, 3);
    const quest = ctx.content.quests.daily.find(q => q.event === 'dungeon_cleared')!;
    expect(quest).toBeDefined();
    const r1 = mustOk(state, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx);
    expect(r1.state.quests.daily[quest.id]).toBe(1);
    const r2 = mustOk(r1.state, { kind: 'dungeon_win', dungeon: def.id, tier: 1 }, ctx);
    expect(r2.state.quests.daily[quest.id]).toBe(Math.min(2, quest.target));
  });

  it('phó bản có drops và equips: món vào kho, result.equips, drops chỉ ra món trong bảng', () => {
    const { state, ctx, def } = ready(equipDungeon, 10);
    const tier = def.tiers.findIndex(t => t.equips) + 1;
    const t = def.tiers[tier - 1]!;
    const s = withTop(state, def.id, tier - 1);
    const r = mustOk(s, { kind: 'dungeon_win', dungeon: def.id, tier }, ctx);
    expect(r.result.equips).toHaveLength(t.equips!.count);
    for (const id of r.result.equips!) expect(r.state.equipment[id]).toMatchObject({ tier: t.equips!.tier, owner: null, plus: 0 });
    expect(r.result.meta?.['overflow']).toBe(0);
    const allowed = new Set([...t.reward, ...(t.drops ?? [])].map(x => x.item));
    for (const x of r.result.reward) expect(allowed.has(x.item), x.item).toBe(true);
  });

  it('kho đầy: món đổi ra phần phân rã, meta.overflow là số món tràn', () => {
    const { state, ctx, def } = ready(equipDungeon, 10);
    const tier = def.tiers.findIndex(t => t.equips) + 1;
    const t = def.tiers[tier - 1]!;
    const full: PlayerState = { ...withTop(state, def.id, tier - 1), equipBag: { ...state.equipBag, cap: Object.keys(state.equipment).length } };
    const r = mustOk(full, { kind: 'dungeon_win', dungeon: def.id, tier }, ctx);
    expect(r.result.equips).toBeUndefined();
    expect(r.result.meta?.['overflow']).toBe(t.equips!.count);
    expect(Object.keys(r.state.equipment).length).toBe(Object.keys(full.equipment).length);
    const fixed = new Set(t.reward.map(x => x.item));
    expect(r.result.reward.some(x => !fixed.has(x.item) && !(t.drops ?? []).some(d => d.item === x.item))).toBe(true);
    expectNoNegative(r.state);
  });

  it('cùng state cùng ctx cho cùng kết quả', () => {
    const { state, def } = ready(equipDungeon, 5);
    const tier = def.tiers.findIndex(t => t.equips) + 1;
    const s = withTop(state, def.id, tier - 1);
    const a = apply(s, { kind: 'dungeon_win', dungeon: def.id, tier }, makeCtx(NOW, 11));
    const b = apply(s, { kind: 'dungeon_win', dungeon: def.id, tier }, makeCtx(NOW, 11));
    expect(a.ok).toBe(true);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('dungeon_sweep', () => {
  it('càn quét nhiều lượt: trừ count vé, thưởng count lần, sự kiện n bằng count', () => {
    const { state, ctx, def } = ready(undefined, 4);
    const s = withTop(state, def.id, 2);
    const count = 3;
    const r = mustOk(s, { kind: 'dungeon_sweep', dungeon: def.id, tier: 2, count }, ctx);
    expect(r.state.items[def.ticket]).toBe(s.items[def.ticket]! - count);
    expect(r.result.cost).toEqual([{ item: def.ticket, qty: count }]);
    expect(r.result.reward).toEqual(mergeReward(scale(def.tiers[1]!.reward, count)));
    expect(r.result.meta?.['count']).toBe(count);
    expect(r.state.dungeons[def.id]).toEqual({ topTier: 2 });
    expect(r.result.events?.find(e => e.type === 'dungeon_cleared')).toMatchObject({ n: count, tags: { dungeon: def.id, tier: 2, sweep: true } });
    const quest = ctx.content.quests.daily.find(q => q.event === 'dungeon_cleared')!;
    expect(r.state.quests.daily[quest.id]).toBe(Math.min(count, quest.target));
    expectNoNegative(r.state);
  });

  it('bậc chưa thắng, count sai, thiếu vé đều bị từ chối', () => {
    const { state, ctx, def } = ready();
    const s = withTop(state, def.id, 2);
    expect(mustFail(s, { kind: 'dungeon_sweep', dungeon: def.id, tier: 3, count: 1 }, ctx)).toContain('chưa thắng');
    for (const count of [0, -1, 1.5, Number.NaN]) {
      expect(mustFail(s, { kind: 'dungeon_sweep', dungeon: def.id, tier: 1, count }, ctx)).toContain('nguyên dương');
    }
    const have = s.items[def.ticket]!;
    expect(mustFail(s, { kind: 'dungeon_sweep', dungeon: def.id, tier: 1, count: have + 1 }, ctx)).toContain('Không đủ vé');
    const all = mustOk(s, { kind: 'dungeon_sweep', dungeon: def.id, tier: 1, count: have }, ctx);
    expect(all.state.items[def.ticket]).toBe(0);
    const locked = withCleared(s, unlockStage(def.feature, ctx.content) - 1);
    expect(mustFail(locked, { kind: 'dungeon_sweep', dungeon: def.id, tier: 1, count: 1 }, ctx)).toContain('mở ở ải');
  });

  it('càn quét phó bản có trang bị: mỗi lượt rơi đủ món, kho đầy giữa chừng thì phần dư phân rã', () => {
    const { state, ctx, def } = ready(equipDungeon, 10);
    const tier = def.tiers.findIndex(t => t.equips) + 1;
    const per = def.tiers[tier - 1]!.equips!.count;
    const count = 4;
    const room = 2;
    const s: PlayerState = { ...withTop(state, def.id, tier), equipBag: { ...state.equipBag, cap: Object.keys(state.equipment).length + room } };
    const r = mustOk(s, { kind: 'dungeon_sweep', dungeon: def.id, tier, count }, ctx);
    expect(r.result.equips).toHaveLength(Math.min(room, per * count));
    expect(r.result.meta?.['overflow']).toBe(Math.max(0, per * count - room));
    const a = apply(s, { kind: 'dungeon_sweep', dungeon: def.id, tier, count }, makeCtx(NOW, 5));
    const b = apply(s, { kind: 'dungeon_sweep', dungeon: def.id, tier, count }, makeCtx(NOW, 5));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('drops quay theo chance: qua nhiều lượt số lượng nằm trong khoảng 0 đến count x qty', () => {
    const { state, ctx, def } = ready(equipDungeon, 30);
    const tier = def.tiers.findIndex(t => t.drops?.length) + 1;
    const t = def.tiers[tier - 1]!;
    const s = withTop(state, def.id, tier);
    const count = 30;
    const r = mustOk(s, { kind: 'dungeon_sweep', dungeon: def.id, tier, count }, ctx);
    for (const d of t.drops!) {
      const got = r.result.reward.find(x => x.item === d.item)?.qty ?? 0;
      const fixed = t.reward.find(x => x.item === d.item)?.qty ?? 0;
      expect(got - fixed * count).toBeGreaterThanOrEqual(0);
      expect(got - fixed * count).toBeLessThanOrEqual(d.qty * count);
      if (d.chance < 1) expect(got - fixed * count).toBeLessThan(d.qty * count);
    }
  });
});

describe('dev_set_dungeon', () => {
  it('đặt topTier để thử càn quét; cần dev, phó bản có, bậc trong 0 đến số bậc', () => {
    const { state, ctx } = setup({ dev: true });
    const def = dungeon(ctx, ctx.content.dungeons.dungeons[0]!.id);
    const r = mustOk(state, { kind: 'dev_set_dungeon', dungeon: def.id, topTier: def.tiers.length }, ctx);
    expect(r.state.dungeons[def.id]).toEqual({ topTier: def.tiers.length });
    expect(mustOk(r.state, { kind: 'dev_set_dungeon', dungeon: def.id, topTier: 0 }, ctx).state.dungeons[def.id]).toEqual({ topTier: 0 });
    expect(mustFail(state, { kind: 'dev_set_dungeon', dungeon: def.id, topTier: def.tiers.length + 1 }, ctx)).toContain('Bậc phải');
    expect(mustFail(state, { kind: 'dev_set_dungeon', dungeon: def.id, topTier: -1 }, ctx)).toContain('Bậc phải');
    expect(mustFail(state, { kind: 'dev_set_dungeon', dungeon: 'khong_co', topTier: 1 }, ctx)).toContain('Không có phó bản');
    const prod = setup();
    expect(mustFail(prod.state, { kind: 'dev_set_dungeon', dungeon: def.id, topTier: 1 }, prod.ctx)).toContain('bản dev');
  });
});
