import { describe, expect, it } from 'vitest';
import { BETA_WELCOME_GRANT, SYSTEM_GRANT_PREFIX } from '../src';
import type { Command } from '../src';
import { mustOk, run, setup } from './helpers';

const g = (grantId: string, qty = 10000): Command => ({ kind: 'system_grant', grantId, source: 'beta', reward: [{ item: 'kimcuong', qty }] });

describe('system_grant', () => {
  it('client gửi thì bị từ chối', () => {
    const { state, ctx } = setup();
    expect(run(state, g(BETA_WELCOME_GRANT), ctx).ok).toBe(false);
  });

  it('ctx.system cộng thẳng vào kho, cùng grantId gửi lại thì bỏ qua', () => {
    const { state, ctx } = setup();
    const sys = { ...ctx, system: true };
    const before = state.items['kimcuong'] ?? 0;
    const a = mustOk(state, g(BETA_WELCOME_GRANT), sys);
    expect(a.state.items['kimcuong']).toBe(before + 10000);
    expect(a.result.reward).toEqual([{ item: 'kimcuong', qty: 10000 }]);
    expect(a.state.mail.delivered).toContain(SYSTEM_GRANT_PREFIX + BETA_WELCOME_GRANT);
    const b = mustOk(a.state, g(BETA_WELCOME_GRANT), sys);
    expect(b.state.items['kimcuong']).toBe(before + 10000);
    expect(b.result.meta?.['dup']).toBe(true);
  });

  it('grantId khác thì cấp tiếp; vật phẩm lạ, số âm, thưởng rỗng bị từ chối', () => {
    const { state, ctx } = setup();
    const sys = { ...ctx, system: true };
    const a = mustOk(state, g('beta:admin:1', 500), sys);
    const b = mustOk(a.state, g('beta:admin:2', 500), sys);
    expect((b.state.items['kimcuong'] ?? 0) - (state.items['kimcuong'] ?? 0)).toBe(1000);
    expect(run(state, { kind: 'system_grant', grantId: 'x', source: 'beta', reward: [{ item: 'khong_co', qty: 1 }] }, sys).ok).toBe(false);
    expect(run(state, g('y', -5), sys).ok).toBe(false);
    expect(run(state, { kind: 'system_grant', grantId: 'z', source: 'beta', reward: [] }, sys).ok).toBe(false);
    expect(run(state, g(''), sys).ok).toBe(false);
  });
});
