// Bảo Vật: artifact_unlock, artifact_upgrade { times }, artifactStatus.
// Số liệu đọc từ ctx.content.artifacts, không chép số trong JSON.
import { describe, expect, it } from 'vitest';
import { artifactCost, artifactEffects, artifactOf, mergeReward } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { artifactStatus, heroInput, unlockLabel } from '../src';
import type { HeroState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, setup } from './helpers';

const { state: fresh, ctx } = setup();
const C = ctx.content;
const A = C.artifacts;
const featureStage = C.unlocks.features.find(f => f.id === A.feature)!.stage;

const LU = 'lu_bo';
const byRarity = (r: string) => C.heroOrder.find(id => C.sim.heroes[id]!.rarity === r && !C.sim.heroes[id]!.monster)!;
const SR = byRarity('SR');
const R = byRarity('R');

const hero = (h: Partial<HeroState>): HeroState => ({ level: 1, star: A.star, awakened: false, transcend: 0, equip: [], artifactLv: 0, ...h });

/** Tổng chi phí từ cấp from lên cấp to (0 là chưa mở). */
function costBetween(from: number, to: number): Reward {
  const out: Reward = [];
  for (let lv = from; lv < to; lv++) out.push(...artifactCost(lv, A)!);
  return mergeReward(out);
}

const toItems = (cost: Reward) => Object.fromEntries(cost.map(c => [c.item, c.qty]));

function save(opts: { cleared?: number; heroes?: Record<string, Partial<HeroState>>; items?: Record<string, number> } = {}): PlayerState {
  const heroes: Record<string, HeroState> = {};
  for (const [id, h] of Object.entries(opts.heroes ?? { [LU]: {} })) heroes[id] = hero(h);
  return {
    ...fresh, heroes,
    items: { ...opts.items },
    campaign: { ...fresh.campaign, cleared: opts.cleared ?? featureStage }
  };
}

describe('artifact_unlock', () => {
  it('tính năng chưa mở thì từ chối bằng chữ khóa', () => {
    const s = save({ cleared: featureStage - 1, items: toItems(A.unlock) });
    expect(mustFail(s, { kind: 'artifact_unlock', heroId: LU }, ctx)).toBe(unlockLabel(A.feature, C));
    expect(artifactStatus(s, LU, ctx)!.unlocked).toBe(false);
  });

  it('chưa sở hữu tướng, chưa đủ sao thì từ chối', () => {
    const s = save({ items: toItems(A.unlock) });
    expect(mustFail(s, { kind: 'artifact_unlock', heroId: SR }, ctx)).toContain('Chưa sở hữu');
    const low = save({ heroes: { [LU]: { star: A.star - 1 } }, items: toItems(A.unlock) });
    expect(mustFail(low, { kind: 'artifact_unlock', heroId: LU }, ctx)).toContain(`${A.star} sao`);
    expect(artifactStatus(low, LU, ctx)!.block).toContain(`${A.star} sao`);
  });

  it('thiếu tài nguyên: thông điệp ghi tên món, cần bao nhiêu, có bao nhiêu', () => {
    const s = save();
    const need = A.unlock[0]!;
    const msg = mustFail(s, { kind: 'artifact_unlock', heroId: LU }, ctx);
    expect(msg).toContain(C.items[need.item]!.name);
    expect(msg).toContain(`cần ${need.qty}, có 0`);
    expect(artifactStatus(s, LU, ctx)!.canPay).toBe(false);
  });

  it('mở: tiêu đúng unlock, lên cấp 1, Bảo Vật cấp 1 vào heroInput; mở lại thì từ chối', () => {
    const s = save({ items: toItems(A.unlock) });
    expect(artifactStatus(s, LU, ctx)).toMatchObject({ lv: 0, block: '', canPay: true });
    const r = mustOk(s, { kind: 'artifact_unlock', heroId: LU }, ctx);
    expect(r.state.heroes[LU]!.artifactLv).toBe(1);
    expect(r.result.cost).toEqual(mergeReward(A.unlock));
    expect(r.result.meta).toMatchObject({ levels: 1, level: 1 });
    expect(r.result.events?.some(e => e.type === 'artifact_upgraded')).toBe(true);
    for (const c of A.unlock) expect(r.state.items[c.item] ?? 0).toBe(0);
    expectNoNegative(r.state);
    const fx = artifactEffects(artifactOf(LU, A)!, 1);
    const u = heroInput(r.state, LU, 0, C);
    for (const b of fx.bonus) expect(u.bonus).toContainEqual(b);
    expect(mustFail(r.state, { kind: 'artifact_unlock', heroId: LU }, ctx)).toContain('đã mở');
  });

  it('R và SR dùng Bảo Vật chung theo vai, mở được khi đủ sao', () => {
    for (const id of [R, SR]) {
      const def = artifactOf(id, A)!;
      expect(def.hero).toBeUndefined();
      expect(def.role).toBe(C.sim.heroes[id]!.role);
      const s = save({ heroes: { [id]: {} }, items: toItems(A.unlock) });
      expect(artifactStatus(s, id, ctx)!.own).toBe(false);
      expect(mustOk(s, { kind: 'artifact_unlock', heroId: id }, ctx).state.heroes[id]!.artifactLv).toBe(1);
    }
    expect(artifactStatus(save(), LU, ctx)!.own).toBe(true);
  });
});

describe('artifact_upgrade', () => {
  it('chưa mở, chưa sở hữu, times sai thì từ chối', () => {
    const s = save({ items: toItems(costBetween(0, A.maxLevel)) });
    expect(mustFail(s, { kind: 'artifact_upgrade', heroId: LU }, ctx)).toContain('Chưa mở');
    expect(mustFail(s, { kind: 'artifact_upgrade', heroId: SR }, ctx)).toContain('Chưa sở hữu');
    const one = save({ heroes: { [LU]: { artifactLv: 1 } }, items: toItems(costBetween(1, A.maxLevel)) });
    mustFail(one, { kind: 'artifact_upgrade', heroId: LU, times: 0 }, ctx);
    mustFail(one, { kind: 'artifact_upgrade', heroId: LU, times: 1.5 }, ctx);
    const locked = { ...one, campaign: { ...one.campaign, cleared: featureStage - 1 } };
    expect(mustFail(locked, { kind: 'artifact_upgrade', heroId: LU }, ctx)).toBe(unlockLabel(A.feature, C));
  });

  it('nâng một cấp tiêu đúng artifactCost(cấp hiện tại)', () => {
    const cost = artifactCost(1, A)!;
    const s = save({ heroes: { [LU]: { artifactLv: 1 } }, items: toItems(cost) });
    const r = mustOk(s, { kind: 'artifact_upgrade', heroId: LU }, ctx);
    expect(r.state.heroes[LU]!.artifactLv).toBe(2);
    expect(r.result.cost).toEqual(mergeReward(cost));
    expect(r.result.meta).toMatchObject({ levels: 1, level: 2 });
    expectNoNegative(r.state);
  });

  it('thiếu tài nguyên ngay cấp đầu thì từ chối với thông điệp rõ', () => {
    const cost = artifactCost(1, A)!;
    const short = Object.fromEntries(cost.map((c, i) => [c.item, i === 0 ? c.qty - 1 : c.qty]));
    const s = save({ heroes: { [LU]: { artifactLv: 1 } }, items: short });
    const msg = mustFail(s, { kind: 'artifact_upgrade', heroId: LU, times: 3 }, ctx);
    expect(msg).toContain(C.items[cost[0]!.item]!.name);
    expect(msg).toContain(`cần ${cost[0]!.qty}, có ${cost[0]!.qty - 1}`);
  });

  it('times dừng khi thiếu tài nguyên: đủ cho 3 cấp mà xin 5 thì lên 3', () => {
    const s = save({ heroes: { [LU]: { artifactLv: 1 } }, items: toItems(costBetween(1, 4)) });
    const r = mustOk(s, { kind: 'artifact_upgrade', heroId: LU, times: 5 }, ctx);
    expect(r.state.heroes[LU]!.artifactLv).toBe(4);
    expect(r.result.meta).toMatchObject({ levels: 3, level: 4 });
    expect(r.result.cost).toEqual(costBetween(1, 4));
    expect(r.result.events?.find(e => e.type === 'artifact_upgraded')?.n).toBe(3);
    expectNoNegative(r.state);
  });

  it('times dừng ở cấp tối đa; đã tối đa thì từ chối, không tiêu gì', () => {
    const all = costBetween(1, A.maxLevel);
    const extra = Object.fromEntries(all.map(c => [c.item, c.qty * 2]));
    const s = save({ heroes: { [LU]: { artifactLv: 1 } }, items: extra });
    const r = mustOk(s, { kind: 'artifact_upgrade', heroId: LU, times: 99 }, ctx);
    expect(r.state.heroes[LU]!.artifactLv).toBe(A.maxLevel);
    expect(r.result.meta).toMatchObject({ levels: A.maxLevel - 1, level: A.maxLevel });
    for (const c of all) expect(r.state.items[c.item]).toBe(c.qty);
    expect(mustFail(r.state, { kind: 'artifact_upgrade', heroId: LU }, ctx)).toContain('tối đa');
    expect(artifactStatus(r.state, LU, ctx)).toMatchObject({ lv: A.maxLevel, cost: null, next: null, canPay: false });
    expectNoNegative(r.state);
  });

  it('artifactStatus khớp lệnh: canPay đúng khi vừa đủ, thiếu một là false', () => {
    const cost = artifactCost(2, A)!;
    const s = save({ heroes: { [LU]: { artifactLv: 2 } }, items: toItems(cost) });
    expect(artifactStatus(s, LU, ctx)).toMatchObject({ lv: 2, block: '', canPay: true, cost });
    const less = { ...s, items: { ...s.items, [cost[0]!.item]: cost[0]!.qty - 1 } };
    expect(artifactStatus(less, LU, ctx)!.canPay).toBe(false);
  });
});
