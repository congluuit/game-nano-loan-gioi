// Thiên Phú: talent_pick, talent_reset, talentView, Đặt Lại tướng, Truyền Công, migrate, heroWeaponTalent.
// Cây và số đọc từ talentData của @nxt/data, không chép số trong JSON.
import { describe, expect, it } from 'vitest';
import { talentData, talentEffect, talentPoints, talentSpent, talentTreeOf } from '@nxt/data';
import { heroTalentPoints, heroWeaponTalent, migrate, talentView, transferPreview } from '../src';
import type { HeroState, PlayerState } from '../src';
import { mustFail, mustOk, setup } from './helpers';

const { state: fresh, ctx } = setup();
const C = ctx.content;
const P = C.progression;
const U = talentData.unlockLevel;
const SSR = C.heroOrder.find(id => C.sim.heroes[id]!.rarity === 'SSR' && !C.sim.heroes[id]!.monster && talentTreeOf(C.sim.heroes[id]!.role))!;
const OTHER = C.heroOrder.find(id => id !== SSR && C.sim.heroes[id]!.rarity === 'SSR' && !C.sim.heroes[id]!.monster)!;
const ROLE = C.sim.heroes[SSR]!.role;
const TREE = talentTreeOf(ROLE)!;
const [B0, B1] = TREE.branches;
const TOP = P.levelCapByStar[P.levelCapByStar.length - 1]!;
/** Cấp đủ điểm cho hai nút đầu của nhánh đầu. */
const LV = Math.min(TOP, U + 20);

const hero = (h: Partial<HeroState>): HeroState => ({ level: LV, star: 10, awakened: false, transcend: 0, equip: [], artifactLv: 0, ...h });
function save(heroes: Record<string, Partial<HeroState>> = { [SSR]: {} }): PlayerState {
  const hs: Record<string, HeroState> = { ...fresh.heroes };
  for (const [id, h] of Object.entries(heroes)) hs[id] = hero(h);
  return { ...fresh, heroes: hs, items: {} };
}

describe.runIf(U > 0 && !!TREE)('Thiên Phú', () => {
  it('điểm theo cấp lưu: dưới cấp mở là 0', () => {
    expect(heroTalentPoints(hero({ level: U - 1 }), P)).toBe(0);
    expect(heroTalentPoints(hero({}), P)).toBe(talentPoints(LV));
    expect(heroTalentPoints(hero({}), P)).toBeGreaterThan(0);
  });

  it('talent_pick: chọn nút gốc rồi nút kế, meta điểm', () => {
    let s = save();
    const r = mustOk(s, { kind: 'talent_pick', heroId: SSR, node: B0!.nodes[0]!.id }, ctx);
    expect(r.state.heroes[SSR]!.talents).toEqual([B0!.nodes[0]!.id]);
    expect(r.result.meta).toMatchObject({ node: B0!.nodes[0]!.id, points: talentPoints(LV), used: B0!.nodes[0]!.cost });
    s = mustOk(r.state, { kind: 'talent_pick', heroId: SSR, node: B0!.nodes[1]!.id }, ctx).state;
    expect(s.heroes[SSR]!.talents).toEqual([B0!.nodes[0]!.id, B0!.nodes[1]!.id]);
  });

  it('talent_pick từ chối: chưa đủ cấp, nút sai, thiếu nút trước, đã chọn, thiếu điểm, chưa sở hữu', () => {
    const root = B0!.nodes[0]!.id;
    expect(mustFail(save({ [SSR]: { level: U - 1 } }), { kind: 'talent_pick', heroId: SSR, node: root }, ctx)).toMatch(new RegExp(`Cần cấp ${U}`));
    expect(mustFail(save(), { kind: 'talent_pick', heroId: SSR, node: 'khong_co' }, ctx)).toMatch(/không có/);
    expect(mustFail(save(), { kind: 'talent_pick', heroId: SSR, node: B0!.nodes[1]!.id }, ctx)).toMatch(/nút trước/);
    expect(mustFail(save({ [SSR]: { talents: [root] } }), { kind: 'talent_pick', heroId: SSR, node: root }, ctx)).toMatch(/rồi/);
    // Vừa đủ cấp mở (điểm ít hơn giá nút gốc đắt nhất) thì thiếu điểm.
    const pricey = TREE.branches.flatMap(b => b.nodes).filter(n => !n.requires?.length).sort((a, b) => b.cost - a.cost)[0]!;
    if (talentPoints(U) < pricey.cost) {
      expect(mustFail(save({ [SSR]: { level: U } }), { kind: 'talent_pick', heroId: SSR, node: pricey.id }, ctx)).toMatch(/điểm/);
    }
    const notOwned = C.heroOrder.find(id => !fresh.heroes[id] && id !== SSR && !C.sim.heroes[id]!.monster)!;
    expect(mustFail(save(), { kind: 'talent_pick', heroId: notOwned, node: root }, ctx)).toMatch(/Chưa sở hữu/);
  });

  it('talent_reset: miễn phí, xóa hết; chưa chọn thì từ chối', () => {
    const picks = [B0!.nodes[0]!.id, B1!.nodes[0]!.id];
    const r = mustOk(save({ [SSR]: { talents: picks } }), { kind: 'talent_reset', heroId: SSR }, ctx);
    expect(r.state.heroes[SSR]!.talents).toBeUndefined();
    expect(r.result.cost).toEqual([]);
    expect(r.result.meta).toEqual({ points: talentSpent(ROLE, picks) });
    expect(mustFail(save(), { kind: 'talent_reset', heroId: SSR }, ctx)).toMatch(/Chưa chọn/);
  });

  it('talentView: điểm, trạng thái từng nút', () => {
    const v = talentView(save({ [SSR]: { talents: [B0!.nodes[0]!.id] } }), SSR, C)!;
    expect(v).toMatchObject({ hasTree: true, unlocked: true, points: talentPoints(LV), used: B0!.nodes[0]!.cost, canReset: true });
    expect(v.left).toBe(v.points - v.used);
    const node = (id: string) => v.branches.flatMap(b => b.nodes).find(n => n.id === id)!;
    expect(node(B0!.nodes[0]!.id).state).toBe('picked');
    expect(node(B0!.nodes[1]!.id).state).toBe(B0!.nodes[1]!.cost <= v.left ? 'open' : 'locked');
    expect(node(B0!.nodes[2]!.id)).toMatchObject({ state: 'locked' });
    expect(node(B0!.nodes[2]!.id).reason).not.toBe('');
    const low = talentView(save({ [SSR]: { level: U - 1 } }), SSR, C)!;
    expect(low.unlocked).toBe(false);
    expect(low.branches.flatMap(b => b.nodes).every(n => n.state === 'locked')).toBe(true);
    expect(talentView(fresh, 'khong_co', C)).toBeNull();
  });

  it('heroWeaponTalent cộng talentEffect của các nút đã chọn', () => {
    const picks = [B0!.nodes[0]!.id, B1!.nodes[0]!.id];
    expect(heroWeaponTalent(save({ [SSR]: { talents: picks } }), SSR, C)).toEqual(talentEffect(ROLE, picks));
  });

  it('reset_hero xóa Thiên Phú', () => {
    const r = mustOk(save({ [SSR]: { talents: [B0!.nodes[0]!.id] } }), { kind: 'reset_hero', heroId: SSR }, ctx);
    expect(r.state.heroes[SSR]!.talents).toBeUndefined();
  });

  it('hero_transfer: tướng xuống dưới cấp mở mất nút (báo trước), tướng còn đủ giữ nút', () => {
    const picks = [B0!.nodes[0]!.id];
    const s = save({ [SSR]: { talents: picks }, [OTHER]: { level: 30 } });
    const pv = transferPreview(s, SSR, OTHER, C);
    expect(pv.ok).toBe(true);
    expect(pv.from!.talentsCleared).toBe(true);
    const r = mustOk(s, { kind: 'hero_transfer', from: SSR, to: OTHER }, ctx);
    expect(r.state.heroes[SSR]!.talents).toBeUndefined();
    expect(r.state.items).toEqual(mustOk(save({ [SSR]: {}, [OTHER]: { level: 30 } }), { kind: 'hero_transfer', from: SSR, to: OTHER }, ctx).state.items);
    // Hai tướng cùng trên cấp mở: đổi cấp mà điểm vẫn đủ thì giữ nút.
    const t = save({ [SSR]: { level: LV, talents: picks }, [OTHER]: { level: U + 5 } });
    const r2 = mustOk(t, { kind: 'hero_transfer', from: SSR, to: OTHER }, ctx);
    expect(r2.state.heroes[SSR]!.talents).toEqual(picks);
    expect(transferPreview(t, SSR, OTHER, C).from!.talentsCleared).toBe(false);
  });

  it('migrate giữ nút có trong cây, bỏ nút lạ và trùng', () => {
    const root = B0!.nodes[0]!.id;
    const s = save({ [SSR]: { talents: [root, root, 'khong_co'] } });
    expect(migrate(JSON.parse(JSON.stringify(s)), ctx.now).heroes[SSR]!.talents).toEqual([root]);
    expect(migrate(JSON.parse(JSON.stringify(save())), ctx.now).heroes[SSR]!.talents).toBeUndefined();
  });
});
