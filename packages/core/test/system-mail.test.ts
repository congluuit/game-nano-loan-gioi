import { describe, expect, it } from 'vitest';
import { freshState, migrate, SERVER_MAIL_PREFIX } from '../src';
import type { Command } from '../src';
import { mustOk, NOW, run, setup } from './helpers';

const mail = (mailId: string): Command => ({
  kind: 'system_mail', mailId, source: 'arena', title: 'Chốt mùa', body: 'Thưởng hạng.', reward: [{ item: 'kimcuong', qty: 50 }]
});

describe('system_mail', () => {
  it('client gửi thì bị từ chối', () => {
    const { state, ctx } = setup();
    const r = run(state, mail('season:arena:1'), ctx);
    expect(r.ok).toBe(false);
  });

  it('ctx.system thêm thư, gửi lại cùng mailId thì bỏ qua', () => {
    const { state, ctx } = setup();
    const sys = { ...ctx, system: true };
    const a = mustOk(state, mail('season:arena:1'), sys);
    const got = a.state.mail.inbox.filter(m => m.id === a.result.meta?.['mail']);
    expect(got).toHaveLength(1);
    expect(got[0]!.reward).toEqual([{ item: 'kimcuong', qty: 50 }]);
    expect(a.state.mail.delivered).toContain(SERVER_MAIL_PREFIX + 'season:arena:1');
    const b = mustOk(a.state, mail('season:arena:1'), sys);
    expect(b.state.mail.inbox).toHaveLength(a.state.mail.inbox.length);
    expect(b.result.meta?.['dup']).toBe(true);
  });

  it('expireDays đặt hạn riêng, vật phẩm lạ bị từ chối', () => {
    const { state, ctx } = setup();
    const sys = { ...ctx, system: true };
    const a = mustOk(state, { ...mail('wb:1'), expireDays: 2 } as Command, sys);
    expect(a.state.mail.inbox.find(m => m.id === a.result.meta?.['mail'])!.expiresAt).toBe(NOW + 2 * 86400000);
    const r = run(state, { ...mail('wb:2'), reward: [{ item: 'khong_co', qty: 1 }] } as Command, sys);
    expect(r.ok).toBe(false);
  });
});

describe('nhánh battle (v16)', () => {
  it('freshState và migrate save cũ có battle rỗng', () => {
    expect(freshState(NOW).battle).toEqual({ session: null, seq: 0, rejects: 0 });
    const old = JSON.parse(JSON.stringify(freshState(NOW))) as Record<string, unknown>;
    delete old['battle'];
    old['v'] = 15;
    expect(migrate(old, NOW).battle).toEqual({ session: null, seq: 0, rejects: 0 });
  });

  it('migrate giữ phiên hợp lệ, bỏ phiên hỏng', () => {
    const s = JSON.parse(JSON.stringify(freshState(NOW))) as Record<string, unknown>;
    const session = { id: 'b3', spec: { mode: 'campaign', stage: 4 }, seed: 99, at: NOW, expiresAt: NOW + 1000 };
    s['battle'] = { session, seq: 3, rejects: 1 };
    expect(migrate(s, NOW).battle).toEqual({ session, seq: 3, rejects: 1 });
    s['battle'] = { session: { ...session, spec: { mode: 'la' } }, seq: 3, rejects: 0 };
    expect(migrate(s, NOW).battle.session).toBeNull();
  });
});
