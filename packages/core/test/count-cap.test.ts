// Trần số lượt của lệnh nhiều lượt (shop_buy, event_buy, open_chest, càn quét): số nguyên từ 1 tới MAX_COUNT, kiểm trước khi trừ.
import { describe, expect, it } from 'vitest';
import { countError, MAX_COUNT } from '../src/reducers/util';
import { mustFail, setup } from './helpers';

const { state, ctx } = setup();

describe('countError', () => {
  it('nhận 1 tới MAX_COUNT, từ chối số lẻ, số nhỏ hơn 1, quá trần, không phải số', () => {
    expect(MAX_COUNT).toBe(999);
    for (const n of [1, 2, MAX_COUNT]) expect(countError(n, 'lượt mua'), String(n)).toBe('');
    for (const n of [0, -1, 1.5, MAX_COUNT + 1, 1e9, Number.NaN, Infinity, '3', null]) expect(countError(n, 'lượt mua'), String(n)).not.toBe('');
  });

  it('shop_buy và open_chest từ chối count quá trần trước khi chạy vòng lặp', () => {
    expect(mustFail(state, { kind: 'shop_buy', shop: 'bat_ky', slot: 0, count: 1e9 }, ctx)).toMatch(/tối đa 999/);
    expect(mustFail(state, { kind: 'shop_buy', shop: 'bat_ky', slot: 0, count: 2.5 }, ctx)).toMatch(/số nguyên dương/);
    const chest = Object.keys(ctx.content.chests)[0]!;
    const rich = { ...state, items: { ...state.items, [chest]: 5000 } };
    expect(mustFail(rich, { kind: 'open_chest', chestId: chest, count: 1000 }, ctx)).toMatch(/tối đa 999/);
  });
});
