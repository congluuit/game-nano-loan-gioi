// Mặc tốt nhất tính hiệu ứng bộ (setScore, loadoutScore, bestLoadout): không phá bộ 4 món khi bộ đáng giá hơn phần chỉ số
// món lẻ, phá khi món mới hơn hẳn, gom đủ bộ từ kho; tướng không có tuyệt kỹ không tính hiệu ứng bộ cần tuyệt kỹ.
import { describe, expect, it } from 'vitest';
import { EQUIP_SLOTS, equipment as data, equipSetById } from '@nxt/data';
import type { EquipRarity, EquipSlot } from '@nxt/data';
import { addEquips, bestLoadout, gearScore, loadoutScore, makeCtx, rollEquip, scoreOptsOf, setScore } from '../src';
import type { EquipState, PlayerState } from '../src';
import { mustFail, mustOk, NOW, setup } from './helpers';

const H1 = 'lu_bo';
const B = makeCtx(NOW, 11, true);

/** Món không có dòng phụ để điểm so sánh chỉ phụ thuộc bậc, phẩm, plus. */
function bare(slot: EquipSlot, o: { tier?: number; rarity?: EquipRarity; set?: string; plus?: number } = {}): EquipState {
  const eq = rollEquip({ tier: o.tier ?? 3, source: 'dev', rarity: o.rarity ?? 'rare', set: o.set ?? 'vanphong', slot }, B);
  return { ...eq, subs: [], plus: o.plus ?? 0 };
}

function put(state: PlayerState, ...eqs: EquipState[]) {
  const r = addEquips(state, eqs);
  expect(r.overflow).toHaveLength(0);
  return { state: r.state, ids: r.ids };
}

/** Mặc lần lượt các món cho H1. */
function wear(state: PlayerState, ids: readonly string[]) {
  const { ctx } = setup();
  let s = state;
  for (const id of ids) s = mustOk(s, { kind: 'equip', heroId: H1, equipId: id }, ctx).state;
  return s;
}

describe('setScore, loadoutScore', () => {
  it('bộ 2 món, 4 món cộng dồn; 3 món chỉ có phần 2 món', () => {
    const two = setScore({ vanphong: 2 }, data);
    const three = setScore({ vanphong: 3 }, data);
    const four = setScore({ vanphong: 4 }, data);
    expect(two).toBeGreaterThan(0);
    expect(three).toBe(two);
    expect(four).toBeGreaterThan(two);
    expect(setScore({ vanphong: 1, phongbat: 1 }, data)).toBe(0);
  });

  it('mọi bộ 4 món có nội tại đều có điểm quy đổi', () => {
    for (const s of data.sets) expect(setScore({ [s.id]: 4 }, data), s.id).toBeGreaterThan(setScore({ [s.id]: 2 }, data));
  });

  it('tướng không có tuyệt kỹ: bộ needsUlt và Hồi Nộ tính 0', () => {
    expect(equipSetById['vanphong']!.four.needsUlt).toBe(true);
    expect(setScore({ vanphong: 4 }, data, { noUlt: true })).toBe(0);
    expect(setScore({ treomay: 4 }, data, { noUlt: true })).toBe(setScore({ treomay: 4 }, data));
    const { ctx } = setup();
    expect(scoreOptsOf(H1, ctx.content)).toEqual({ noUlt: false });
    const rHero = Object.values(ctx.content.sim.heroes).find(h => h.rarity === 'R' && !h.monster)!;
    expect(scoreOptsOf(rHero.id, ctx.content)).toEqual({ noUlt: true });
  });

  it('loadoutScore là tổng gearScore cộng setScore', () => {
    const items = EQUIP_SLOTS.map(slot => bare(slot));
    const sum = items.reduce((a, eq) => a + gearScore(eq, data), 0);
    expect(loadoutScore(items, data)).toBeCloseTo(sum + setScore({ vanphong: 4 }, data), 1);
  });
});

describe('equip_best tính hiệu ứng bộ', () => {
  it('không phá bộ 4 món khi món lẻ chỉ hơn chút', () => {
    const { state, ctx } = setup();
    const set4 = EQUIP_SLOTS.map(slot => bare(slot, { tier: 3 }));
    const better = bare('weapon', { tier: 4, set: 'phongbat' });
    const gain = gearScore(better, data) - gearScore(set4[0]!, data);
    // Điều kiện để ca thử có nghĩa: món lẻ tốt hơn, nhưng hơn ít hơn phần bộ 4 món bị mất.
    expect(gain).toBeGreaterThan(0);
    expect(gain).toBeLessThan(setScore({ vanphong: 4 }, data) - setScore({ vanphong: 3 }, data));
    const { state: s0, ids } = put(state, ...set4, better);
    const s1 = wear(s0, ids.slice(0, 4));
    expect(mustFail(s1, { kind: 'equip_best', heroId: H1 }, ctx)).toContain('tốt nhất');
  });

  it('phá bộ khi món mới hơn hẳn giá trị bộ', () => {
    const { state, ctx } = setup();
    const set4 = EQUIP_SLOTS.map(slot => bare(slot, { tier: 1, rarity: 'common' }));
    const better = bare('weapon', { tier: 8, rarity: 'legendary', set: 'phongbat' });
    const { state: s0, ids } = put(state, ...set4, better);
    const s1 = wear(s0, ids.slice(0, 4));
    const r = mustOk(s1, { kind: 'equip_best', heroId: H1 }, ctx);
    expect(r.state.heroes[H1]!.equip[0]).toBe(ids[4]);
    expect(r.result.meta).toEqual({ changed: 1 });
  });

  it('gom đủ bộ 4 món từ kho thay vì món lẻ điểm cao hơn chút', () => {
    const { state, ctx } = setup();
    const set4 = EQUIP_SLOTS.map(slot => bare(slot, { tier: 3 }));
    const lone = bare('weapon', { tier: 3, set: 'phongbat', plus: 2 });
    expect(gearScore(lone, data)).toBeGreaterThan(gearScore(set4[0]!, data));
    const { state: s0, ids } = put(state, lone, ...set4);
    const r = mustOk(s0, { kind: 'equip_best', heroId: H1 }, ctx);
    expect(r.state.heroes[H1]!.equip.slice(0, 4)).toEqual(ids.slice(1));
    expect(r.result.meta).toEqual({ changed: 4 });
  });

  it('tướng không có tuyệt kỹ chọn món lẻ vì bộ Văn Phòng vô dụng với nó', () => {
    const set4 = EQUIP_SLOTS.map(slot => bare(slot, { tier: 3 }));
    const lone = bare('weapon', { tier: 3, set: 'phongbat', plus: 2 });
    const cands = EQUIP_SLOTS.map((_, i) => [{ id: `v${i}`, eq: set4[i]! }]);
    cands[0]!.push({ id: 'lone', eq: lone });
    const current = [null, null, null, null];
    expect(bestLoadout(cands, current, data)).toEqual(['v0', 'v1', 'v2', 'v3']);
    expect(bestLoadout(cands, current, data, { noUlt: true })).toEqual(['lone', 'v1', 'v2', 'v3']);
  });

  it('bằng điểm thì giữ món đang mặc', () => {
    const a = bare('helmet', { tier: 2, set: 'treomay' });
    const b = { ...a };
    const cands = [[], [], [{ id: 'moi', eq: b }, { id: 'cu', eq: a }], []];
    expect(bestLoadout(cands, [null, null, 'cu', null], data)).toEqual([null, null, 'cu', null]);
  });
});
