import { describe, expect, it } from 'vitest';
import { content, mergeReward, progression as p } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { heroStats } from '@nxt/sim';
import {
  breakthroughCost, codexPoints, freeResetsLeft, levelCost, levelGoldCost, makeCtx, resetRefund, weekKey
} from '../src';
import type { HeroState, PlayerState, Slot } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const LB = 'lu_bo'; // SSR, khởi điểm 3 sao
const DAY = 24 * 60 * 60 * 1000;

/** Sửa thẳng HeroState cho test (không qua lệnh). */
function withHero(state: PlayerState, heroId: string, patch: Partial<HeroState>): PlayerState {
  return { ...state, heroes: { ...state.heroes, [heroId]: { ...state.heroes[heroId]!, ...patch } } };
}

const qty = (state: PlayerState, item: string) => state.items[item] ?? 0;
const sumOf = (reward: Reward, item: string) => reward.filter(r => r.item === item).reduce((s, r) => s + r.qty, 0);
const RICH = { vang: 1e9, kinhnghiem: 1e9, da_dotpha: 1e5 };

describe('level_up', () => {
  it('trừ đúng vàng và kinh nghiệm, nhánh không liên quan giữ tham chiếu', () => {
    const { state, ctx } = setup();
    const r = mustOk(state, { kind: 'level_up', heroId: LB }, ctx);
    expect(r.state.heroes[LB]!.level).toBe(2);
    expect(r.result.cost).toEqual(levelCost(1, p));
    expect(qty(r.state, 'vang')).toBe(qty(state, 'vang') - 80);
    expect(qty(r.state, 'kinhnghiem')).toBe(qty(state, 'kinhnghiem') - 60);
    expect(r.state.lineups).toBe(state.lineups);
    expect(r.state.heroes[LB]).not.toBe(state.heroes[LB]);
  });

  it('thiếu vàng hoặc kinh nghiệm bị từ chối, nêu rõ thiếu gì', () => {
    const { state, ctx } = setup();
    const noGold = withItems(state, { vang: 0 });
    expect(mustFail(noGold, { kind: 'level_up', heroId: LB }, ctx)).toContain('Không đủ Vàng');
    const noExp = withItems(state, { kinhnghiem: 10 });
    const err = mustFail(noExp, { kind: 'level_up', heroId: LB }, ctx);
    expect(err).toContain('Kinh Nghiệm');
    expect(err).toContain('cần 60, có 10');
  });

  it('từ chối ở mốc đột phá cấp 20', () => {
    const { state, ctx } = setup();
    const s = withItems(withHero(state, LB, { level: 20 }), RICH);
    expect(mustFail(s, { kind: 'level_up', heroId: LB }, ctx)).toContain('đột phá');
  });

  it('từ chối ở trần sao (3 sao cấp 80)', () => {
    const { state, ctx } = setup();
    const s = withItems(withHero(state, LB, { level: 80, star: 3 }), RICH);
    expect(mustFail(s, { kind: 'level_up', heroId: LB }, ctx)).toContain('cần lên sao');
  });

  it('tướng chưa sở hữu bị từ chối', () => {
    const { state, ctx } = setup({ dev: true });
    const s = mustOk(state, { kind: 'dev_remove_hero', heroId: LB }, ctx).state;
    expect(mustFail(s, { kind: 'level_up', heroId: LB }, ctx)).toContain('Chưa sở hữu');
  });
});

describe('level_up_max', () => {
  it('dừng ở mốc đột phá với lý do break, cost gộp đủ', () => {
    const { state, ctx } = setup();
    const s = withItems(state, RICH);
    const r = mustOk(s, { kind: 'level_up_max', heroId: LB }, ctx);
    expect(r.result.meta).toEqual({ levels: 19, level: 20, stop: 'break' });
    const ref = resetRefund(20, p);
    expect(r.result.cost).toEqual(mergeReward(ref));
    expect(qty(r.state, 'vang')).toBe(1e9 - sumOf(ref, 'vang'));
  });

  it('dừng ở trần sao với lý do cap', () => {
    const { state, ctx } = setup();
    const s = withItems(withHero(state, LB, { level: 61, star: 3 }), RICH);
    const r = mustOk(s, { kind: 'level_up_max', heroId: LB }, ctx);
    expect(r.result.meta).toEqual({ levels: 19, level: 80, stop: 'cap' });
  });

  it('dừng khi thiếu tài nguyên với lý do items, không âm', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { vang: 500, kinhnghiem: 1e6 });
    let gold = 500, lv = 1;
    while (gold >= levelGoldCost(lv, p)) gold -= levelGoldCost(lv++, p);
    const r = mustOk(s, { kind: 'level_up_max', heroId: LB }, ctx);
    expect(r.result.meta).toEqual({ levels: lv - 1, level: lv, stop: 'items' });
    expect(qty(r.state, 'vang')).toBe(gold);
    expectNoNegative(r.state);
  });

  it('không lên được cấp nào thì từ chối', () => {
    const { state, ctx } = setup();
    expect(mustFail(withItems(state, { vang: 0 }), { kind: 'level_up_max', heroId: LB }, ctx)).toContain('Không đủ');
    const atBreak = withItems(withHero(state, LB, { level: 40 }), RICH);
    expect(mustFail(atBreak, { kind: 'level_up_max', heroId: LB }, ctx)).toContain('đột phá');
  });
});

describe('breakthrough', () => {
  it('ở cấp 20 tiêu 5 đá và 2000 vàng, ở cấp 40 tiêu 10 đá và 5000 vàng', () => {
    const { state, ctx } = setup();
    const s20 = withItems(withHero(state, LB, { level: 20 }), { da_dotpha: 15, vang: 7000 });
    const r20 = mustOk(s20, { kind: 'breakthrough', heroId: LB }, ctx);
    expect(r20.state.heroes[LB]!.level).toBe(21);
    expect(r20.result.cost).toEqual([{ item: 'da_dotpha', qty: 5 }, { item: 'vang', qty: 2000 }]);
    expect(qty(r20.state, 'da_dotpha')).toBe(10);
    expect(qty(r20.state, 'vang')).toBe(5000);
    const s40 = withHero(r20.state, LB, { level: 40 });
    const r40 = mustOk(s40, { kind: 'breakthrough', heroId: LB }, ctx);
    expect(r40.result.cost).toEqual([{ item: 'da_dotpha', qty: 10 }, { item: 'vang', qty: 5000 }]);
    expect(qty(r40.state, 'da_dotpha')).toBe(0);
    expect(qty(r40.state, 'vang')).toBe(0);
    expectNoNegative(r40.state);
  });

  it('thiếu đá bị từ chối nêu rõ', () => {
    const { state, ctx } = setup();
    const s = withItems(withHero(state, LB, { level: 20 }), { da_dotpha: 4, vang: 1e6 });
    const err = mustFail(s, { kind: 'breakthrough', heroId: LB }, ctx);
    expect(err).toContain('Đá Đột Phá');
    expect(err).toContain('cần 5, có 4');
  });

  it('chưa tới mốc và ở trần sao bị từ chối', () => {
    const { state, ctx } = setup();
    const rich = withItems(state, RICH);
    expect(mustFail(rich, { kind: 'breakthrough', heroId: LB }, ctx)).toContain('chưa tới mốc');
    expect(mustFail(withHero(rich, LB, { level: 80, star: 3 }), { kind: 'breakthrough', heroId: LB }, ctx)).toContain('cần lên sao');
  });
});

describe('star_up', () => {
  it('lên sao bằng mảnh riêng, cấp giữ nguyên', () => {
    const { state, ctx } = setup();
    const s = withItems(withHero(state, LB, { level: 37 }), { manh_lu_bo: 35 });
    const r = mustOk(s, { kind: 'star_up', heroId: LB }, ctx);
    expect(r.state.heroes[LB]!.star).toBe(4);
    expect(r.state.heroes[LB]!.level).toBe(37);
    expect(qty(r.state, 'manh_lu_bo')).toBe(5);
    expect(r.result.cost).toEqual([{ item: 'manh_lu_bo', qty: 30 }]);
  });

  it('thiếu mảnh bị từ chối', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { manh_lu_bo: 29 });
    expect(mustFail(s, { kind: 'star_up', heroId: LB }, ctx)).toContain('cần 30, có 29');
    const s2 = withItems(state, { manh_lu_bo: 15, manh_ssr: 14 });
    expect(mustFail(s2, { kind: 'star_up', heroId: LB, universal: 15 }, ctx)).toContain('Không đủ');
  });

  it('vạn năng quá 50% bị từ chối, đúng 50% được', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { manh_lu_bo: 30, manh_ssr: 30 });
    expect(mustFail(s, { kind: 'star_up', heroId: LB, universal: 16 }, ctx)).toContain('tối đa 15');
    expect(mustFail(s, { kind: 'star_up', heroId: LB, universal: -1 }, ctx)).toContain('không âm');
    expect(mustFail(s, { kind: 'star_up', heroId: LB, universal: 1.5 }, ctx)).toContain('số nguyên');
    const r = mustOk(s, { kind: 'star_up', heroId: LB, universal: 15 }, ctx);
    expect(r.state.heroes[LB]!.star).toBe(4);
    expect(qty(r.state, 'manh_lu_bo')).toBe(15);
    expect(qty(r.state, 'manh_ssr')).toBe(15);
    expect(r.result.cost).toEqual([{ item: 'manh_lu_bo', qty: 15 }, { item: 'manh_ssr', qty: 15 }]);
  });

  it('đã tối đa sao bị từ chối', () => {
    const { state, ctx } = setup();
    const s = withItems(withHero(state, LB, { star: p.starMax.SSR }), { manh_lu_bo: 1000 });
    expect(mustFail(s, { kind: 'star_up', heroId: LB }, ctx)).toContain('đã tối đa sao');
  });
});

describe('awaken', () => {
  const cost = { linh_thucthinh: 20, vang: 200_000 };

  it('cần 5 sao', () => {
    const { state, ctx } = setup();
    const s = withItems(withHero(state, LB, { star: 4 }), cost);
    expect(mustFail(s, { kind: 'awaken', heroId: LB }, ctx)).toContain('Cần 5 sao');
  });

  it('đủ sao, thiếu Linh Thức Tỉnh bị từ chối; đủ thì thức tỉnh một lần', () => {
    const { state, ctx } = setup();
    const s5 = withHero(state, LB, { star: 5 });
    expect(mustFail(withItems(s5, { linh_thucthinh: 19, vang: 200_000 }), { kind: 'awaken', heroId: LB }, ctx)).toContain('Linh Thức Tỉnh');
    const r = mustOk(withItems(s5, cost), { kind: 'awaken', heroId: LB }, ctx);
    expect(r.state.heroes[LB]!.awakened).toBe(true);
    expect(qty(r.state, 'linh_thucthinh')).toBe(0);
    expect(qty(r.state, 'vang')).toBe(0);
    expect(mustFail(withItems(r.state, cost), { kind: 'awaken', heroId: LB }, ctx)).toContain('đã thức tỉnh');
  });
});

describe('reset_hero', () => {
  /** Lên từ cấp 1 tới target bằng chuỗi level_up và breakthrough thật, trả state và tổng chi phí. */
  function climb(state: PlayerState, target: number, ctx: ReturnType<typeof makeCtx>) {
    let s = state;
    const spent: Reward = [];
    while (s.heroes[LB]!.level < target) {
      const lv = s.heroes[LB]!.level;
      const cmd = lv % p.breakthrough.every === 0 ? 'breakthrough' as const : 'level_up' as const;
      const r = mustOk(s, { kind: cmd, heroId: LB }, ctx);
      spent.push(...r.result.cost);
      s = r.state;
    }
    return { state: s, spent: mergeReward(spent) };
  }

  it('hoàn đúng tổng đã tiêu khi lên từ 1 tới cấp đó, sao và thức tỉnh giữ nguyên', () => {
    const { state, ctx } = setup();
    const start = withItems(withHero(state, LB, { star: 5, awakened: true }), { vang: 1e8, kinhnghiem: 1e8, da_dotpha: 1000 });
    const { state: up, spent } = climb(start, 67, ctx);
    expect(sumOf(spent, 'da_dotpha')).toBe(5 + 10 + 20);
    const r = mustOk(up, { kind: 'reset_hero', heroId: LB }, ctx);
    expect(mergeReward(r.result.reward)).toEqual(spent);
    expect(r.result.cost).toEqual([]);
    expect(r.result.meta).toEqual({ free: true, level: 1 });
    expect(r.state.items).toEqual(start.items);
    expect(r.state.heroes[LB]).toEqual({ ...up.heroes[LB]!, level: 1 });
    expect(r.state.heroes[LB]!.star).toBe(5);
    expect(r.state.heroes[LB]!.awakened).toBe(true);
  });

  it('miễn phí 2 lần mỗi tuần rồi tốn 50 kim cương, sang tuần khác lại miễn phí', () => {
    const { state, ctx } = setup();
    const week = weekKey(NOW, ctx.content.economy.daily);
    let s = withItems(withHero(state, LB, { level: 10 }), { kimcuong: 60 });
    const doReset = (st: PlayerState, c = ctx) => mustOk(withHero(st, LB, { level: 10 }), { kind: 'reset_hero', heroId: LB }, c);

    const r1 = doReset(s);
    expect(r1.result.meta!['free']).toBe(true);
    expect(r1.state.heroReset).toEqual({ week, used: 1 });
    const r2 = doReset(r1.state);
    expect(r2.result.meta!['free']).toBe(true);
    expect(r2.state.heroReset).toEqual({ week, used: 2 });
    expect(freeResetsLeft(r2.state, NOW, ctx.content)).toBe(0);

    const r3 = doReset(r2.state);
    expect(r3.result.meta!['free']).toBe(false);
    expect(r3.result.cost).toEqual([{ item: 'kimcuong', qty: 50 }]);
    expect(qty(r3.state, 'kimcuong')).toBe(10);
    expect(r3.state.heroReset).toEqual({ week, used: 2 });
    expect(r3.result.reward).toEqual(resetRefund(10, p));

    s = withHero(r3.state, LB, { level: 10 });
    expect(mustFail(s, { kind: 'reset_hero', heroId: LB }, ctx)).toContain('Kim Cương');

    const nextWeek = makeCtx(NOW + 7 * DAY, 42);
    const r4 = doReset(r3.state, nextWeek);
    expect(r4.result.meta!['free']).toBe(true);
    expect(r4.state.heroReset).toEqual({ week: weekKey(NOW + 7 * DAY, ctx.content.economy.daily), used: 1 });
    expect(qty(r4.state, 'kimcuong')).toBe(10);
    expectNoNegative(r4.state);
  });

  it('đã ở cấp 1 bị từ chối', () => {
    const { state, ctx } = setup();
    expect(mustFail(state, { kind: 'reset_hero', heroId: LB }, ctx)).toContain('cấp 1');
  });
});

describe('claim_codex', () => {
  it('đủ điểm mới nhận, không nhận hai lần, chỉ số lạ bị từ chối', () => {
    const { state, ctx } = setup();
    const p0 = codexPoints(state, ctx.content);
    const idx = p.codex.milestones.findIndex(m => m.points > p0);
    expect(idx).toBeGreaterThanOrEqual(0);
    const m = p.codex.milestones[idx]!;
    expect(mustFail(state, { kind: 'claim_codex', milestone: idx }, ctx)).toContain(`Cần ${m.points} điểm`);

    let s = state;
    for (const id of Object.keys(s.heroes)) {
      const rarity = ctx.content.sim.heroes[id]!.rarity;
      s = withHero(s, id, { star: p.starMax[rarity], awakened: true });
    }
    expect(codexPoints(s, ctx.content)).toBeGreaterThanOrEqual(m.points);
    const r = mustOk(s, { kind: 'claim_codex', milestone: idx }, ctx);
    expect(r.state.codex.claimed).toEqual([idx]);
    expect(r.result.reward).toEqual(mergeReward(m.reward));
    for (const line of m.reward) expect(qty(r.state, line.item)).toBe(qty(s, line.item) + line.qty);
    expect(mustFail(r.state, { kind: 'claim_codex', milestone: idx }, ctx)).toContain('Đã nhận');

    for (const bad of [-1, p.codex.milestones.length, 1.5]) {
      expect(mustFail(s, { kind: 'claim_codex', milestone: bad }, ctx)).toContain('không hợp lệ');
    }
  });
});

describe('unlock_hero và dev_remove_hero', () => {
  it('bỏ tướng khỏi sở hữu và mọi đội hình rồi mở lại bằng mảnh', () => {
    const { state, ctx } = setup({ dev: true });
    let s: PlayerState = { ...state, lineups: { ...state.lineups, defense: [{ heroId: LB, cell: 4 }] } };
    if (!s.lineups.campaign.some(x => x.heroId === LB)) {
      s = mustOk(s, { kind: 'place', heroId: LB, cell: s.lineups.campaign[0]!.cell }, ctx).state;
    }
    const removed = mustOk(s, { kind: 'dev_remove_hero', heroId: LB }, ctx).state;
    expect(LB in removed.heroes).toBe(false);
    for (const lineup of Object.values(removed.lineups) as Slot[][]) expect(lineup.some(x => x.heroId === LB)).toBe(false);
    expect(mustFail(removed, { kind: 'dev_remove_hero', heroId: LB }, ctx)).toContain('Chưa sở hữu');

    expect(mustFail(removed, { kind: 'unlock_hero', heroId: LB }, ctx)).toContain('Không đủ');
    const r = mustOk(withItems(removed, { manh_lu_bo: 35 }), { kind: 'unlock_hero', heroId: LB }, ctx);
    expect(r.state.heroes[LB]).toEqual({ level: 1, star: 3, awakened: false, transcend: 0, equip: [null, null, null, null, null], artifactLv: 0 });
    expect(qty(r.state, 'manh_lu_bo')).toBe(5);
    expect(r.result.cost).toEqual([{ item: 'manh_lu_bo', qty: 30 }]);
  });

  it('tướng đã có hoặc không tồn tại bị từ chối; dev_remove_hero cần dev', () => {
    const { state, ctx } = setup();
    expect(mustFail(withItems(state, { manh_lu_bo: 100 }), { kind: 'unlock_hero', heroId: LB }, ctx)).toContain('Đã sở hữu');
    expect(mustFail(state, { kind: 'unlock_hero', heroId: 'khong_co' }, ctx)).toContain('Không có tướng');
    expect(mustFail(state, { kind: 'dev_remove_hero', heroId: LB }, ctx)).toContain('dev');
  });
});

describe('chỉ số khớp công thức', () => {
  it('hp = round(base.hp × bậc × (1 + 0,085 × (lv - 1)) × sao)', () => {
    const def = content.heroes[LB]!;
    const prog = content.progression;
    const cases: [number, number][] = [[1, 3], [20, 3], [50, 4], [100, 5], [160, 7], [220, 10]];
    for (const [lv, star] of cases) {
      const s = heroStats(def, { level: lv, star }, prog);
      const expected = Math.round(def.base.hp * prog.rarityMult[def.rarity] * (1 + 0.085 * (lv - 1)) * prog.starMult[star]!);
      expect(s.hp, `cấp ${lv} ${star} sao`).toBe(expected);
    }
    const r = content.heroes['vo_tong'] ?? Object.values(content.heroes).find(h => h.rarity === 'R')!;
    const sR = heroStats(r, { level: 30, star: 2 }, prog);
    expect(sR.hp).toBe(Math.round(r.base.hp * prog.rarityMult[r.rarity] * (1 + 0.085 * 29) * prog.starMult[2]!));
  });
});

describe('Lữ Bố từ cấp 1 lên 5 sao cấp 100 rồi thức tỉnh bằng lệnh thật', () => {
  it('đủ tài nguyên tính trước thì dùng vừa hết', () => {
    const { state, ctx } = setup({ dev: true });
    const need = mergeReward([
      ...resetRefund(100, p),
      { item: 'manh_lu_bo', qty: p.starShards.SSR[0]! + p.starShards.SSR[1]! },
      ...p.awaken.cost
    ]);
    let s = mustOk(state, { kind: 'dev_grant', reward: need }, ctx).state;
    const before = { ...s.items };
    let guard = 0;
    while (!(s.heroes[LB]!.level === 100 && s.heroes[LB]!.star === 5)) {
      if (++guard > 50) throw new Error('vòng lặp không dừng');
      const r = mustOk(s, { kind: 'level_up_max', heroId: LB }, ctx);
      s = r.state;
      const stop = r.result.meta!['stop'];
      expect(stop).not.toBe('items');
      const h = s.heroes[LB]!;
      if (h.level === 100 && h.star === 5) break;
      s = mustOk(s, { kind: stop === 'cap' ? 'star_up' : 'breakthrough', heroId: LB }, ctx).state;
      // Sau khi lên sao ở cấp 80, 100 là mốc đột phá: đột phá ngay.
      const h2 = s.heroes[LB]!;
      if (stop === 'cap' && h2.level % p.breakthrough.every === 0 && h2.level < 100) {
        s = mustOk(s, { kind: 'breakthrough', heroId: LB }, ctx).state;
      }
    }
    s = mustOk(s, { kind: 'awaken', heroId: LB }, ctx).state;
    expect(s.heroes[LB]).toMatchObject({ level: 100, star: 5, awakened: true });
    for (const n of need) expect(qty(s, n.item), n.item).toBe(before[n.item]! - n.qty);
    expectNoNegative(s);
    expect(breakthroughCost(100, p)).toEqual([{ item: 'da_dotpha', qty: 60 }, { item: 'vang', qty: 40000 }]);
  });
});

describe('dev_unlock_all_heroes', () => {
  it('mở mọi tướng chưa có ở cấp 1, sao khởi điểm, giữ nguyên tướng đã có; chỉ ở bản dev', () => {
    const { state, ctx } = setup({ dev: true });
    const leveled = { ...state, heroes: { ...state.heroes, lu_bo: { ...state.heroes['lu_bo']!, level: 30 } } };
    const r = mustOk(leveled, { kind: 'dev_unlock_all_heroes' }, ctx);
    expect(Object.keys(r.state.heroes).sort()).toEqual([...ctx.content.heroOrder].sort());
    expect(r.result.meta?.['added']).toBe(ctx.content.heroOrder.length - Object.keys(state.heroes).length);
    expect(r.state.heroes['lu_bo']!.level).toBe(30);
    const fresh = ctx.content.heroOrder.find(id => !state.heroes[id])!;
    const rarity = ctx.content.sim.heroes[fresh]!.rarity;
    expect(r.state.heroes[fresh]).toMatchObject({ level: 1, star: ctx.content.progression.starStart[rarity] });
    expect(mustFail(r.state, { kind: 'dev_unlock_all_heroes' }, ctx)).toContain('mọi tướng');
    expect(mustFail(state, { kind: 'dev_unlock_all_heroes' }, setup().ctx)).toContain('dev');
  });
});
