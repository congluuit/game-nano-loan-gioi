// Binh Khí Bản Mệnh: weapon_unlock, weapon_upgrade, weaponView, heroWeaponTalent, Đặt Lại tướng, Truyền Công, migrate.
// Số liệu đọc từ weaponData của @nxt/data (chốt số), không chép số trong JSON.
import { describe, expect, it } from 'vitest';
import { mergeReward, weaponData, weaponEffect, weaponLevelCost } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { heroInput, heroWeaponTalent, migrate, playerCodexBonus, resetRefund, weaponSpent, weaponView } from '../src';
import type { HeroState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, setup } from './helpers';

const { state: fresh, ctx } = setup();
const C = ctx.content;
const D = weaponData;
const MAT = D.material;
const featureStage = C.unlocks.features.find(f => f.id === D.feature)!.stage;
const byRarity = (r: string) => C.heroOrder.find(id => C.sim.heroes[id]!.rarity === r && !C.sim.heroes[id]!.monster)!;
const SSR = byRarity('SSR');
// UR chưa có trong save mẫu (bộ khởi điểm cũ có Tào Tháo, Ngộ Không là UR).
const UR = C.heroOrder.find(id => C.sim.heroes[id]!.rarity === 'UR' && !C.sim.heroes[id]!.monster && !fresh.heroes[id])!;
const SR = byRarity('SR');

const hero = (h: Partial<HeroState>): HeroState => ({ level: 1, star: D.unlockStar, awakened: false, transcend: 0, equip: [], artifactLv: 0, ...h });
const qty = (r: Reward, item: string) => mergeReward(r).find(x => x.item === item)?.qty ?? 0;
const toItems = (r: Reward) => Object.fromEntries(mergeReward(r).map(x => [x.item, x.qty]));
/** Giá từ cấp a lên b (a < b). */
const costRange = (a: number, b: number): Reward => mergeReward(Array.from({ length: b - a }, (_, i) => weaponLevelCost(a + i + 1)).flat());

function save(opts: { cleared?: number; heroes?: Record<string, Partial<HeroState>>; items?: Record<string, number> } = {}): PlayerState {
  const heroes: Record<string, HeroState> = { ...fresh.heroes };
  for (const [id, h] of Object.entries(opts.heroes ?? { [SSR]: {} })) heroes[id] = hero(h);
  return { ...fresh, heroes, items: { ...(opts.items ?? {}) }, campaign: { ...fresh.campaign, cleared: opts.cleared ?? featureStage } };
}

describe('weapon_unlock', () => {
  it('mở được: trừ unlockCost, cấp +0, meta level 0', () => {
    const s = save({ items: toItems(D.unlockCost) });
    const r = mustOk(s, { kind: 'weapon_unlock', heroId: SSR }, ctx);
    expect(r.state.heroes[SSR]!.weapon).toBe(0);
    expect(r.result.meta).toEqual({ level: 0 });
    expect(mergeReward(r.result.cost)).toEqual(mergeReward(D.unlockCost));
    for (const c of mergeReward(D.unlockCost)) expect(r.state.items[c.item] ?? 0).toBe(0);
    expectNoNegative(r.state);
  });

  it('UR và SSR đã Thăng UR đều có Binh Khí', () => {
    expect(mustOk(save({ heroes: { [UR]: {} }, items: toItems(D.unlockCost) }), { kind: 'weapon_unlock', heroId: UR }, ctx).state.heroes[UR]!.weapon).toBe(0);
    expect(mustOk(save({ heroes: { [SSR]: { ascended: true } }, items: toItems(D.unlockCost) }), { kind: 'weapon_unlock', heroId: SSR }, ctx).ok).toBe(true);
  });

  it('từ chối: sai bậc, thiếu sao, thiếu vật liệu, chưa mở tính năng, chưa sở hữu, đã mở', () => {
    const items = toItems(D.unlockCost);
    expect(mustFail(save({ heroes: { [SR]: {} }, items }), { kind: 'weapon_unlock', heroId: SR }, ctx)).toMatch(/không có Binh Khí/);
    expect(mustFail(save({ heroes: { [SSR]: { star: D.unlockStar - 1 } }, items }), { kind: 'weapon_unlock', heroId: SSR }, ctx)).toMatch(new RegExp(`Cần ${D.unlockStar} sao`));
    const short = { ...items, [MAT]: (items[MAT] ?? 0) - 1 };
    expect(mustFail(save({ items: short }), { kind: 'weapon_unlock', heroId: SSR }, ctx)).toMatch(/Không đủ/);
    expect(mustFail(save({ cleared: featureStage - 1, items }), { kind: 'weapon_unlock', heroId: SSR }, ctx)).toMatch(/Mở ở ải/);
    expect(mustFail(save({ heroes: {}, items }), { kind: 'weapon_unlock', heroId: UR }, ctx)).toMatch(/Chưa sở hữu/);
    expect(mustFail(save({ heroes: { [SSR]: { weapon: 0 } }, items }), { kind: 'weapon_unlock', heroId: SSR }, ctx)).toMatch(/đã mở/);
    expect(mustFail(save({ items }), { kind: 'weapon_unlock', heroId: 'khong_co' }, ctx)).toMatch(/Không có tướng/);
  });
});

describe('weapon_upgrade', () => {
  it('mặc định lên 1 cấp, trừ đúng giá cấp 1', () => {
    const s = save({ heroes: { [SSR]: { weapon: 0 } }, items: toItems(weaponLevelCost(1)) });
    const r = mustOk(s, { kind: 'weapon_upgrade', heroId: SSR }, ctx);
    expect(r.state.heroes[SSR]!.weapon).toBe(1);
    expect(r.result.meta).toMatchObject({ level: 1, from: 0, levels: 1, milestones: '', milestone: 0 });
    expectNoNegative(r.state);
  });

  it('rèn nhiều cấp dừng đúng khi thiếu vật liệu, meta mốc vừa qua', () => {
    const m = D.milestones[0]!;
    // Đủ tiền lên tới mốc đầu cộng 2 cấp, thiếu 1 vật liệu cho cấp thứ 3 sau mốc.
    const items = toItems(costRange(0, m + 3));
    items[MAT] = items[MAT]! - 1;
    const s = save({ heroes: { [SSR]: { weapon: 0 } }, items });
    const r = mustOk(s, { kind: 'weapon_upgrade', heroId: SSR, levels: 99 }, ctx);
    expect(r.state.heroes[SSR]!.weapon).toBe(m + 2);
    expect(r.result.meta).toMatchObject({ level: m + 2, from: 0, levels: m + 2, milestones: String(m), milestone: m });
    expect(mergeReward(r.result.cost)).toEqual(costRange(0, m + 2));
    expectNoNegative(r.state);
  });

  it('levels giới hạn số cấp dù còn tiền', () => {
    const s = save({ heroes: { [SSR]: { weapon: 3 } }, items: toItems(costRange(3, 10)) });
    expect(mustOk(s, { kind: 'weapon_upgrade', heroId: SSR, levels: 2 }, ctx).state.heroes[SSR]!.weapon).toBe(5);
  });

  it('chạm trần maxLevel: dừng ở trần, ở trần thì từ chối', () => {
    const s = save({ heroes: { [SSR]: { weapon: D.maxLevel - 2 } }, items: toItems(costRange(D.maxLevel - 2, D.maxLevel + 0)) });
    const r = mustOk(s, { kind: 'weapon_upgrade', heroId: SSR, levels: 10 }, ctx);
    expect(r.state.heroes[SSR]!.weapon).toBe(D.maxLevel);
    expect(r.result.meta).toMatchObject({ milestone: D.milestones[D.milestones.length - 1] });
    expect(mustFail(r.state, { kind: 'weapon_upgrade', heroId: SSR }, ctx)).toMatch(/tối đa/);
  });

  it('từ chối: chưa mở, không lên được cấp nào, levels sai', () => {
    expect(mustFail(save({ items: toItems(costRange(0, 5)) }), { kind: 'weapon_upgrade', heroId: SSR }, ctx)).toMatch(/Chưa mở/);
    expect(mustFail(save({ heroes: { [SSR]: { weapon: 4 } } }), { kind: 'weapon_upgrade', heroId: SSR, levels: 5 }, ctx)).toMatch(/Không đủ/);
    for (const levels of [0, -1, 1.5]) {
      expect(mustFail(save({ heroes: { [SSR]: { weapon: 0 } } }), { kind: 'weapon_upgrade', heroId: SSR, levels }, ctx)).toMatch(/số nguyên/);
    }
  });
});

describe('weaponView', () => {
  it('chưa mở: block theo điều kiện, giá mở, hiệu ứng kế là +0', () => {
    expect(weaponView(save({ heroes: { [SR]: {} } }), SR, C)!.block).toMatch(/SSR, UR/);
    expect(weaponView(save({ cleared: featureStage - 1 }), SSR, C)!.block).toMatch(/Mở ở ải/);
    expect(weaponView(save({ heroes: { [SSR]: { star: D.unlockStar - 1 } } }), SSR, C)!.block).toMatch(/sao/);
    const v = weaponView(save({ items: toItems(D.unlockCost) }), SSR, C)!;
    expect(v).toMatchObject({ eligible: true, featureOpen: true, opened: false, level: 0, block: '', canPay: true, maxLevels: 0 });
    expect(v.cost).toEqual(mergeReward(D.unlockCost));
    expect(v.next).toEqual(weaponEffect(SSR, C.sim.heroes[SSR]!.role, 0));
    expect(v.nextMilestone?.level).toBe(D.milestones[0]);
    expect(weaponView(fresh, 'khong_co', C)).toBeNull();
  });

  it('đã mở: số cấp rèn được với kho hiện có, giá tổng, mốc kế', () => {
    const v = weaponView(save({ heroes: { [SSR]: { weapon: 2 } }, items: toItems(costRange(2, 6)) }), SSR, C)!;
    expect(v).toMatchObject({ opened: true, level: 2, maxLevels: 4, canPay: true });
    expect(v.maxCost).toEqual(costRange(2, 6));
    expect(v.cost).toEqual(mergeReward(weaponLevelCost(3)));
    const top = weaponView(save({ heroes: { [SSR]: { weapon: D.maxLevel } } }), SSR, C)!;
    expect(top).toMatchObject({ block: 'Đã tối đa', cost: null, next: null, nextMilestone: null });
  });
});

describe('heroWeaponTalent và heroInput', () => {
  it('tướng chưa mở: rỗng, UnitInput không có passives và bonus y như trước đây', () => {
    const s = save();
    expect(heroWeaponTalent(s, SSR, C)).toEqual({ bonus: [], passives: [] });
    // Không đồ, Bảo Vật 0: đầu vào chỉ có bonus Lục, không có passives (đúng như trước đây).
    const u = heroInput(s, SSR, 4, C);
    expect(u.bonus).toEqual(playerCodexBonus(s, C));
    expect(u.passives).toBeUndefined();
    expect(Object.keys(u).sort()).toEqual(['awakened', 'bonus', 'cell', 'heroId', 'level', 'star', 'transcend']);
  });

  it('UnitInput.weapon chỉ ghi từ mốc đầu (+10), dưới mốc không có trường', () => {
    const m = D.milestones[0]!;
    expect(heroInput(save({ heroes: { [SSR]: { weapon: m - 1 } } }), SSR, 4, C).weapon).toBeUndefined();
    expect('weapon' in heroInput(save({ heroes: { [SSR]: { weapon: 0 } } }), SSR, 4, C)).toBe(false);
    expect(heroInput(save({ heroes: { [SSR]: { weapon: m } } }), SSR, 4, C).weapon).toBe(m);
    expect(heroInput(save({ heroes: { [SSR]: { weapon: D.maxLevel } } }), SSR, 4, C).weapon).toBe(D.maxLevel);
  });

  it('đã mở: cộng đúng weaponEffect theo vai và cấp', () => {
    const s = save({ heroes: { [SSR]: { weapon: D.maxLevel } } });
    const fx = weaponEffect(SSR, C.sim.heroes[SSR]!.role, D.maxLevel);
    expect(heroWeaponTalent(s, SSR, C)).toEqual({ bonus: fx.bonus, passives: fx.passives });
  });
});

describe('reset_hero hoàn Binh Khí', () => {
  it('hoàn 100% giá mở cộng giá mọi cấp, Binh Khí về chưa mở', () => {
    const lv = D.milestones[0]! + 1;
    const s = save({ heroes: { [SSR]: { level: 30, weapon: lv } } });
    const r = mustOk(s, { kind: 'reset_hero', heroId: SSR }, ctx);
    const spent = mergeReward([...D.unlockCost, ...costRange(0, lv)]);
    expect(weaponSpent(lv)).toEqual(spent);
    expect(r.state.heroes[SSR]!.weapon).toBeUndefined();
    expect(r.state.heroes[SSR]!.level).toBe(1);
    for (const it of mergeReward([...spent, ...resetRefund(30, C.progression)])) {
      expect(r.state.items[it.item] ?? 0, it.item).toBe(qty(spent, it.item) + qty(resetRefund(30, C.progression), it.item));
    }
    // Mở lại và rèn lại đúng cấp cũ tốn đúng phần đã hoàn: không mất, không sinh tài nguyên.
    let t = mustOk(r.state, { kind: 'weapon_unlock', heroId: SSR }, ctx).state;
    t = mustOk(t, { kind: 'weapon_upgrade', heroId: SSR, levels: lv }, ctx).state;
    expect(t.heroes[SSR]!.weapon).toBe(lv);
    expect(t.items[MAT] ?? 0).toBe(0);
  });

  it('tướng cấp 1 còn Binh Khí vẫn Đặt Lại được; không có gì thì từ chối như cũ', () => {
    const r = mustOk(save({ heroes: { [SSR]: { weapon: 0 } } }), { kind: 'reset_hero', heroId: SSR }, ctx);
    expect(r.state.items[MAT]).toBe(qty(D.unlockCost, MAT));
    expect(mustFail(save(), { kind: 'reset_hero', heroId: SSR }, ctx)).toMatch(/cấp 1/);
  });
});

describe('hero_transfer giữ Binh Khí ở tướng', () => {
  it('Binh Khí không đổi chéo, kho Tinh Hồn và vàng không đổi ngoài phần hoàn cấp', () => {
    const s = save({ heroes: { [SSR]: { level: 60, weapon: 7 }, [UR]: { level: 10 } } });
    const r = mustOk(s, { kind: 'hero_transfer', from: SSR, to: UR }, ctx);
    expect(r.state.heroes[SSR]!.weapon).toBe(7);
    expect(r.state.heroes[UR]!.weapon).toBeUndefined();
    expect(r.state.items[MAT] ?? 0).toBe(s.items[MAT] ?? 0);
    expectNoNegative(r.state);
  });
});

describe('migrate', () => {
  it('save cũ không có trường: chưa mở; có trường thì giữ, kẹp trong miền, bậc không có Binh Khí thì bỏ', () => {
    const s = save({ heroes: { [SSR]: { weapon: 5 }, [UR]: { weapon: 999 }, [SR]: { weapon: 3 } } });
    const m = migrate(JSON.parse(JSON.stringify(s)), ctx.now);
    expect(m.heroes[SSR]!.weapon).toBe(5);
    expect(m.heroes[UR]!.weapon).toBe(D.maxLevel);
    expect(m.heroes[SR]!.weapon).toBeUndefined();
    const old = JSON.parse(JSON.stringify(save()));
    expect(migrate(old, ctx.now).heroes[SSR]!.weapon).toBeUndefined();
    expect(m.v).toBe(s.v);
  });
});
