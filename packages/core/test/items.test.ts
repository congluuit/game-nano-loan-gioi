import { describe, expect, it } from 'vitest';
import { grant, rollChest, spend } from '../src/reducers/items';
import { expectNoNegative, mustFail, mustOk, setup, withItems } from './helpers';

describe('grant và spend', () => {
  it('grant cộng đúng và gộp dòng trùng', () => {
    const { state, ctx } = setup();
    const r = grant(state, [{ item: 'vang', qty: 10 }, { item: 'vang', qty: 5 }, { item: 'kimcuong', qty: 3 }], ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.items['vang']).toBe((state.items['vang'] ?? 0) + 15);
    expect(r.state.items['kimcuong']).toBe((state.items['kimcuong'] ?? 0) + 3);
    expect(state.items['kimcuong']).toBe(0);
  });

  it('grant từ chối item lạ, số âm và số lẻ', () => {
    const { state, ctx } = setup();
    expect(grant(state, [{ item: 'khong_co', qty: 1 }], ctx).ok).toBe(false);
    expect(grant(state, [{ item: 'vang', qty: -1 }], ctx).ok).toBe(false);
    expect(grant(state, [{ item: 'vang', qty: 1.5 }], ctx).ok).toBe(false);
    expect(grant(state, [{ item: 'vang', qty: Number.NaN }], ctx).ok).toBe(false);
  });

  it('grant danh sách rỗng hoặc toàn qty 0 không đổi state', () => {
    const { state, ctx } = setup();
    const r = grant(state, [{ item: 'vang', qty: 0 }], ctx);
    expect(r.ok && r.state).toBe(state);
  });

  it('spend trừ đúng khi đủ và trả null khi thiếu', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { vang: 100 });
    const ok = spend(s, [{ item: 'vang', qty: 60 }, { item: 'vang', qty: 40 }], ctx);
    expect(ok?.items['vang']).toBe(0);
    expect(spend(s, [{ item: 'vang', qty: 101 }], ctx)).toBeNull();
    expect(spend(s, [{ item: 'kimcuong', qty: 1 }], ctx)).toBeNull();
    expect(spend(s, [{ item: 'khong_co', qty: 1 }], ctx)).toBeNull();
    expect(spend(s, [{ item: 'vang', qty: -5 }], ctx)).toBeNull();
    expect(spend(s, [{ item: 'vang', qty: 0.5 }], ctx)).toBeNull();
    expect(s.items['vang']).toBe(100);
  });
});

describe('open_chest', () => {
  it('rương fixed ra đúng nội dung và trừ đúng số rương', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { ruong_tanthu: 2 });
    const def = ctx.content.chests['ruong_tanthu']!;
    const r = mustOk(s, { kind: 'open_chest', chestId: 'ruong_tanthu' }, ctx);
    expect(r.result.cost).toEqual([{ item: 'ruong_tanthu', qty: 1 }]);
    expect(r.result.reward).toEqual(def.fixed);
    expect(r.state.items['ruong_tanthu']).toBe(1);
    for (const f of def.fixed!) expect(r.state.items[f.item]).toBe((s.items[f.item] ?? 0) + f.qty);
  });

  it('mở nhiều rương fixed một lúc nhân đúng số lượng', () => {
    const { state, ctx } = setup();
    const s = withItems(state, { ruong_tanthu: 3 });
    const def = ctx.content.chests['ruong_tanthu']!;
    const r = mustOk(s, { kind: 'open_chest', chestId: 'ruong_tanthu', count: 3 }, ctx);
    expect(r.state.items['ruong_tanthu']).toBe(0);
    for (const f of def.fixed!) expect(r.state.items[f.item]).toBe((s.items[f.item] ?? 0) + f.qty * 3);
  });

  it('rương pool luôn ra item trong pool với số lượng trong khoảng', () => {
    const def = setup().ctx.content.chests['ruong_vang_nho']!;
    const allowed = new Map<string, [number, number]>();
    for (const p of def.pool!) {
      const [lo, hi] = Array.isArray(p.qty) ? p.qty : [p.qty, p.qty];
      const cur = allowed.get(p.item);
      allowed.set(p.item, cur ? [Math.min(cur[0], lo), Math.max(cur[1], hi)] : [lo, hi]);
    }
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const { state, ctx } = setup({ seed });
      const s = withItems(state, { ruong_vang_nho: 1 });
      const r = mustOk(s, { kind: 'open_chest', chestId: 'ruong_vang_nho' }, ctx);
      expect(r.result.reward.length).toBeGreaterThan(0);
      for (const g of r.result.reward) {
        const range = allowed.get(g.item);
        expect(range, `item ${g.item} không có trong pool`).toBeDefined();
        expect(Number.isInteger(g.qty)).toBe(true);
        expect(g.qty).toBeGreaterThanOrEqual(range![0]);
        expect(g.qty).toBeLessThanOrEqual(range![1]);
        seen.add(g.item);
      }
      expect(r.state.items['ruong_vang_nho']).toBe(0);
      expectNoNegative(r.state);
    }
    // 200 seed thì mục trọng số 5% (kim cương) cũng phải xuất hiện ít nhất một lần.
    expect(seen.has('kimcuong')).toBe(true);
  });

  it('rollChest với cùng seed cho cùng kết quả', () => {
    const a = setup({ seed: 99 }).ctx;
    const b = setup({ seed: 99 }).ctx;
    const def = a.content.chests['ruong_vang_nho']!;
    expect(rollChest(def, a)).toEqual(rollChest(def, b));
  });

  it('từ chối khi thiếu rương, rương lạ, count không hợp lệ', () => {
    const { state, ctx } = setup();
    expect(mustFail(state, { kind: 'open_chest', chestId: 'ruong_tanthu' }, ctx)).toContain('Không đủ');
    const s = withItems(state, { ruong_tanthu: 1 });
    expect(mustFail(s, { kind: 'open_chest', chestId: 'ruong_tanthu', count: 2 }, ctx)).toContain('Không đủ');
    expect(mustFail(s, { kind: 'open_chest', chestId: 'vang' }, ctx)).toContain('Không có rương');
    expect(mustFail(s, { kind: 'open_chest', chestId: 'ruong_tanthu', count: 0 }, ctx)).toContain('nguyên dương');
    expect(mustFail(s, { kind: 'open_chest', chestId: 'ruong_tanthu', count: 1.5 }, ctx)).toContain('nguyên dương');
    expect(mustFail(s, { kind: 'open_chest', chestId: 'ruong_tanthu', count: -1 }, ctx)).toContain('nguyên dương');
    expect(s.items['ruong_tanthu']).toBe(1);
  });
});

describe('dev_grant', () => {
  it('cấp đúng khi ctx.dev bật, từ chối item lạ', () => {
    const { state, ctx } = setup({ dev: true });
    const r = mustOk(state, { kind: 'dev_grant', reward: [{ item: 'kimcuong', qty: 50 }, { item: 'kimcuong', qty: 50 }] }, ctx);
    expect(r.state.items['kimcuong']).toBe(100);
    expect(r.result.reward).toEqual([{ item: 'kimcuong', qty: 100 }]);
    expect(mustFail(state, { kind: 'dev_grant', reward: [{ item: 'xyz', qty: 1 }] }, ctx)).toContain('Không có vật phẩm');
    expect(mustFail(state, { kind: 'dev_grant', reward: [{ item: 'vang', qty: -1 }] }, ctx)).toContain('không hợp lệ');
  });

  it('bị từ chối khi không có ctx.dev', () => {
    const { state, ctx } = setup({ dev: false });
    mustFail(state, { kind: 'dev_grant', reward: [{ item: 'vang', qty: 1 }] }, ctx);
  });
});
