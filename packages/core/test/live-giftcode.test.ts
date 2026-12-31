// Mã quà do admin tạo: redeem_code dùng ctx.ext.giftcode khi server cấp, không có thì bảng băm offline.
import { describe, expect, it } from 'vitest';
import type { Ctx } from '../src';
import { mustFail, mustOk, setup } from './helpers';

const withExt = (ctx: Ctx, giftcode: NonNullable<Ctx['ext']>['giftcode']): Ctx => ({ ...ctx, ext: { giftcode } });

describe('redeem_code với ctx.ext.giftcode', () => {
  it('mã D1 hợp lệ gửi một thư nguồn giftcode, ghi gc:<mã>, meta.giftcode là mã chuẩn hóa', () => {
    const { state, ctx } = setup();
    const c = withExt(ctx, { code: 'TET2027', reward: [{ item: 'kimcuong', qty: 300 }], title: 'Lì xì Tết' });
    const r = mustOk(state, { kind: 'redeem_code', code: ' tet 2027 ' }, c);
    expect(r.result.reward).toEqual([]);
    expect(r.result.meta).toMatchObject({ code: 'gc:TET2027', giftcode: 'TET2027' });
    const m = r.state.mail.inbox.find(x => x.id === r.result.meta?.['mail'])!;
    expect(m).toMatchObject({ source: 'giftcode', title: 'Lì xì Tết', claimed: false });
    expect(m.reward).toEqual([{ item: 'kimcuong', qty: 300 }]);
    expect(r.state.mail.redeemed).toContain('gc:TET2027');
    expect(r.state.items).toEqual(state.items);
  });

  it('dùng lại cùng tài khoản bị từ chối dù server chưa kịp báo', () => {
    const { state, ctx } = setup();
    const c = withExt(ctx, { code: 'TET2027', reward: [{ item: 'kimcuong', qty: 300 }] });
    const s = mustOk(state, { kind: 'redeem_code', code: 'TET2027' }, c).state;
    expect(mustFail(s, { kind: 'redeem_code', code: 'tet2027' }, c)).toContain('đã dùng');
  });

  it('ext có error thì từ chối bằng đúng câu đó', () => {
    const { state, ctx } = setup();
    const c = withExt(ctx, { code: 'HETHAN', error: 'Mã này hết hạn rồi' });
    expect(mustFail(state, { kind: 'redeem_code', code: 'hethan' }, c)).toBe('Mã này hết hạn rồi');
  });

  it('thưởng sai (vật phẩm lạ, số âm, rỗng) bị từ chối', () => {
    const { state, ctx } = setup();
    expect(mustFail(state, { kind: 'redeem_code', code: 'A1' }, withExt(ctx, { code: 'A1', reward: [{ item: 'khong_co', qty: 1 }] }))).toContain('khong_co');
    expect(mustFail(state, { kind: 'redeem_code', code: 'A1' }, withExt(ctx, { code: 'A1', reward: [{ item: 'vang', qty: -1 }] }))).toContain('vang');
    expect(mustFail(state, { kind: 'redeem_code', code: 'A1' }, withExt(ctx, { code: 'A1', reward: [] }))).toContain('không kèm quà');
  });

  it('ext của mã khác hoặc không có ext thì dùng bảng băm offline như cũ', () => {
    const { state, ctx } = setup();
    const c = withExt(ctx, { code: 'TET2027', reward: [{ item: 'kimcuong', qty: 300 }] });
    const r = mustOk(state, { kind: 'redeem_code', code: 'NANOXEPTRAN' }, c);
    expect(r.result.meta).toMatchObject({ code: 'code_nanoxeptran' });
    expect(mustFail(state, { kind: 'redeem_code', code: 'TET2027' }, ctx)).toContain('Mã không đúng');
  });
});
