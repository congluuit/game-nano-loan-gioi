// Phòng Nhân Sự: phân rã mảnh R, cho tướng R nghỉ việc, thưởng sưu tầm, quầy đổi chọn tướng.
import { describe, expect, it } from 'vitest';
import { retireData } from '@nxt/data';
import type { Rarity } from '@nxt/sim';
import {
  rCollectable, retireBlock, retireExcess, retireHeroYield, retireView, shardChoices, shardsSpent, shopView
} from '../src';
import type { PlayerState } from '../src';
import { freshHero } from '../src/migrate';
import { resetRefund } from '../src/reducers/progression';
import { expectNoNegative, mustFail, mustOk, setup, withItems } from './helpers';

const { state: base, ctx } = setup();
const c = ctx.content;
const p = c.progression;
const CUR = retireData.currency;
const rarityOf = (id: string) => c.sim.heroes[id]!.rarity as Rarity;
const team = new Set(base.lineups.campaign.map(s => s.heroId));
const R = c.heroOrder.filter(id => rarityOf(id) === 'R' && !team.has(id));
const SR = c.heroOrder.find(id => rarityOf(id) === 'SR')!;
const [A, B] = [R[0]!, R[1]!];
const shard = (id: string) => `manh_${id}`;

/** State có tướng id ở sao star, cấp level (không trong đội nào). */
function own(s: PlayerState, id: string, star: number, level = 1, extra: Partial<PlayerState['heroes'][string]> = {}): PlayerState {
  return { ...s, heroes: { ...s.heroes, [id]: { ...freshHero(id), star, level, ...extra } } };
}

describe('mảnh thừa và giá trị', () => {
  it('mảnh đã tiêu tính cả mở tướng và các lần lên sao; R đủ 5 sao là 120 mảnh', () => {
    expect(shardsSpent('R', p.starStart.R, c)).toBe(p.unlockShards.R);
    const full = p.unlockShards.R + p.starShards.R.reduce((a, b) => a + b, 0);
    expect(shardsSpent('R', p.starMax.R, c)).toBe(full);
    expect(full).toBe(120);
  });

  it('mảnh thừa là phần vượt số còn cần để mở và lên đủ sao', () => {
    let s = withItems(base, { [shard(A)]: 500 });
    const { [A]: _a, ...rest } = s.heroes;
    s = { ...s, heroes: rest };
    expect(retireExcess(s, A, c)).toBe(500 - 120);
    s = own(s, A, 3);
    expect(retireExcess(s, A, c)).toBe(500 - (120 - shardsSpent('R', 3, c)));
    s = own(s, A, p.starMax.R);
    expect(retireExcess(s, A, c)).toBe(500);
  });
});

describe('retire_shards', () => {
  it('phân rã ra perShard Trợ Cấp mỗi mảnh, trừ đúng mảnh', () => {
    const s = withItems(own(base, A, 5), { [shard(A)]: 40, [shard(B)]: 7 });
    const r = mustOk(s, { kind: 'retire_shards', shards: [{ heroId: A, qty: 30 }, { heroId: B, qty: 7 }] }, ctx);
    expect(r.state.items[CUR]).toBe((s.items[CUR] ?? 0) + 37 * retireData.perShard);
    expect(r.state.items[shard(A)]).toBe(10);
    expect(r.state.items[shard(B)] ?? 0).toBe(0);
    expectNoNegative(r.state);
  });

  it('từ chối mảnh SR, quá số đang có, số không nguyên dương, trùng tướng, danh sách rỗng', () => {
    const s = withItems(base, { [shard(A)]: 10, [shard(SR)]: 50 });
    expect(mustFail(s, { kind: 'retire_shards', shards: [{ heroId: SR, qty: 10 }] }, ctx)).toContain('tướng R');
    expect(mustFail(s, { kind: 'retire_shards', shards: [{ heroId: A, qty: 11 }] }, ctx)).toContain('chỉ có 10');
    expect(mustFail(s, { kind: 'retire_shards', shards: [{ heroId: A, qty: 0 }] }, ctx)).toContain('nguyên dương');
    expect(mustFail(s, { kind: 'retire_shards', shards: [{ heroId: A, qty: 1.5 }] }, ctx)).toContain('nguyên dương');
    expect(mustFail(s, { kind: 'retire_shards', shards: [{ heroId: A, qty: 1 }, { heroId: A, qty: 1 }] }, ctx)).toContain('hai lần');
    expect(mustFail(s, { kind: 'retire_shards', shards: [] }, ctx)).toContain('Chưa chọn');
  });
});

describe('retire_heroes', () => {
  it('bỏ tướng, nhận tiền theo mảnh đã tiêu, hoàn 100% cấp và thức tỉnh', () => {
    const s = own(base, A, 5, 30, { awakened: true });
    const y = retireHeroYield(s, A, c);
    expect(y.currency).toBe(120 * retireData.perShard);
    const r = mustOk(s, { kind: 'retire_heroes', heroIds: [A] }, ctx);
    expect(r.state.heroes[A]).toBeUndefined();
    expect(r.state.items[CUR]).toBe((s.items[CUR] ?? 0) + 120);
    const refund = [...resetRefund(30, p), ...p.awaken.cost];
    for (const e of refund) {
      const want = refund.filter(x => x.item === e.item).reduce((a, x) => a + x.qty, 0);
      expect(r.state.items[e.item] ?? 0, e.item).toBe((s.items[e.item] ?? 0) + want);
    }
    // Chiêu mộ lại: mở bằng mảnh là tướng mới cấp 1, sao khởi điểm.
    const back = mustOk(withItems(r.state, { [shard(A)]: p.unlockShards.R }), { kind: 'unlock_hero', heroId: A }, ctx);
    expect(back.state.heroes[A]).toMatchObject({ level: 1, star: p.starStart.R, awakened: false });
  });

  it('nghỉ việc nhiều tướng một lần; trang bị về kho', () => {
    let s = own(own(base, A, 2), B, 1);
    const eqId = Object.keys(s.equipment)[0];
    if (eqId) {
      s = { ...s, equipment: { ...s.equipment, [eqId]: { ...s.equipment[eqId]!, owner: A } } };
      const slot = 0;
      s = { ...s, heroes: { ...s.heroes, [A]: { ...s.heroes[A]!, equip: s.heroes[A]!.equip.map((x, i) => (i === slot ? eqId : x)) } } };
    }
    const r = mustOk(s, { kind: 'retire_heroes', heroIds: [A, B] }, ctx);
    expect(r.result.meta).toMatchObject({ heroes: 2 });
    expect(r.state.heroes[A]).toBeUndefined();
    expect(r.state.heroes[B]).toBeUndefined();
    if (eqId) expect(r.state.equipment[eqId]!.owner).toBeNull();
  });

  it('không cho nghỉ tướng đang trong đội, đi công tác, Cộng Hưởng, trợ giúp bạn bè, đội Mê Cung; không cho SR', () => {
    const s = own(base, A, 3);
    const inTeam: PlayerState = { ...s, lineups: { ...s.lineups, tower: [{ heroId: A, cell: 0 }] } };
    expect(mustFail(inTeam, { kind: 'retire_heroes', heroIds: [A] }, ctx)).toContain('đội hình');
    const campaignHero = base.lineups.campaign.find(x => rarityOf(x.heroId) === 'R')?.heroId;
    if (campaignHero) expect(mustFail(base, { kind: 'retire_heroes', heroIds: [campaignHero] }, ctx)).toContain('đội hình');
    const away: PlayerState = { ...s, expeditions: { ...s.expeditions, runs: [{ heroes: [A] } as never] } };
    expect(mustFail(away, { kind: 'retire_heroes', heroIds: [A] }, ctx)).toContain('công tác');
    const helper: PlayerState = { ...s, friends: { ...(s.friends ?? { helpers: [], day: '', sent: [], claimed: 0, inbox: [], borrowed: 0 }), helpers: [A] } };
    expect(mustFail(helper, { kind: 'retire_heroes', heroIds: [A] }, ctx)).toContain('trợ giúp');
    const withSr = own(base, SR, 3);
    if (!team.has(SR)) expect(mustFail(withSr, { kind: 'retire_heroes', heroIds: [SR] }, ctx)).toContain('không phải tướng R');
    expect(mustFail(s, { kind: 'retire_heroes', heroIds: [A, A] }, ctx)).toContain('trùng');
    expect(mustFail(s, { kind: 'retire_heroes', heroIds: [B] }, ctx)).toContain('Chưa sở hữu');
    // Một tướng bị chặn thì cả lệnh không chạy.
    const both = own(inTeam, B, 2);
    const r = mustFail(both, { kind: 'retire_heroes', heroIds: [B, A] }, ctx);
    expect(r).toContain('đội hình');
    expect(retireBlock(both, B, ctx.now, c)).toBeNull();
  });

  it('không nhân hệ số tiền sự kiện (lệnh hoàn trả)', () => {
    const s = own(base, A, 5, 30);
    const r = mustOk(s, { kind: 'retire_heroes', heroIds: [A] }, ctx);
    expect(r.state.items[CUR]).toBe((s.items[CUR] ?? 0) + 120);
  });
});

describe('claim_r_collection', () => {
  it('nhận một lần cho mỗi tướng R đủ sao, nghỉ việc rồi lên lại không nhận nữa', () => {
    const s = own(own(base, A, p.starMax.R), B, 3);
    expect(rCollectable(s, c)).toEqual([A]);
    const r = mustOk(s, { kind: 'claim_r_collection' }, ctx);
    for (const e of retireData.collection.reward) expect(r.state.items[e.item] ?? 0).toBe((s.items[e.item] ?? 0) + e.qty);
    expect(r.state.codex.rFull).toEqual([A]);
    expect(mustFail(r.state, { kind: 'claim_r_collection' }, ctx)).toContain('Chưa có');
    const gone = mustOk(r.state, { kind: 'retire_heroes', heroIds: [A] }, ctx).state;
    const again = own(gone, A, p.starMax.R);
    expect(rCollectable(again, c)).toEqual([]);
  });
});

describe('retireView', () => {
  it('liệt kê tướng R có hoặc có mảnh, kèm lý do chặn', () => {
    const s = withItems(own(base, A, 5), { [shard(A)]: 30, [shard(B)]: 4 });
    const { [B]: _b, ...rest } = s.heroes;
    const rows = retireView({ ...s, heroes: rest }, ctx.now, c);
    const a = rows.find(r => r.heroId === A)!;
    expect(a).toMatchObject({ owned: true, star: 5, excess: 30, block: null, heroYield: 120 });
    const b = rows.find(r => r.heroId === B)!;
    expect(b.owned).toBe(false);
    expect(b.block).toContain('Chưa sở hữu');
    expect(rows.every(r => rarityOf(r.heroId) === 'R')).toBe(true);
  });
});

describe('Phòng Nhân Sự: mảnh tự chọn', () => {
  const shop = retireData.shop;
  const at = (s: PlayerState) => ({ ...s, campaign: { ...s.campaign, cleared: 100 } });

  it('món chọn tướng không có tướng sẵn, mua phải gửi heroId đúng bậc', () => {
    const s = withItems(at(base), { [CUR]: 5000 });
    const v = shopView(s, shop, { now: ctx.now, content: c })!;
    expect(v.unlocked).toBe(true);
    const ssr = v.offers.find(o => o.good.id === 'ssr_chon')!;
    expect(ssr.item).toBeUndefined();
    expect(ssr.heroId).toBeUndefined();
    const pick = shardChoices('SSR', c, ctx.now)[0]!;
    expect(mustFail(s, { kind: 'shop_buy', shop, slot: ssr.slot }, ctx)).toContain('chọn tướng');
    expect(mustFail(s, { kind: 'shop_buy', shop, slot: ssr.slot, heroId: SR }, ctx)).toContain('không bán');
    for (const lim of c.gacha.limitedOnly) expect(shardChoices('SSR', c, ctx.now)).not.toContain(lim);
    const r = mustOk(s, { kind: 'shop_buy', shop, slot: ssr.slot, heroId: pick, count: ssr.limit! }, ctx);
    expect(r.state.items[shard(pick)]).toBe((s.items[shard(pick)] ?? 0) + ssr.qty * ssr.limit!);
    expect(r.state.items[CUR]).toBe(5000 - ssr.price.qty * ssr.limit!);
    expect(mustFail(r.state, { kind: 'shop_buy', shop, slot: ssr.slot, heroId: pick }, ctx)).toContain('còn 0 lượt');
    const plain = v.offers.find(o => !o.good.choose)!;
    expect(mustFail(s, { kind: 'shop_buy', shop, slot: plain.slot, heroId: pick }, ctx)).toContain('không cho chọn tướng');
  });
});
