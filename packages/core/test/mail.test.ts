// Hộp thư và giftcode: deliverMail gửi thư hệ thống, hết hạn, trần hộp; claim_mail, claim_all_mail, redeem_code, dev_mail.
import { describe, expect, it } from 'vitest';
import { mailTextOf } from '@nxt/data';
import type { MailData } from '@nxt/data';
import { defaultContent, mailInbox, mailUnclaimed, makeCtx } from '../src';
import type { Ctx, Mail, PlayerState } from '../src';
import { deliverMail } from '../src/reducers/mail';
import { expectNoNegative, mustFail, mustOk, NOW, setup } from './helpers';

const DAY = 24 * 60 * 60 * 1000;
const content = defaultContent();

/** Ctx dùng bảng thư khác (thư hệ thống, trần hộp) cạnh dữ liệu thật. */
function ctxMail(patch: Partial<MailData>, now = NOW, dev = false): Ctx {
  return { ...makeCtx(now, 1, dev), content: { ...content, mail: { ...content.mail, ...patch } } };
}

const mail = (id: number, at: number, claimed: boolean, reward = [{ item: 'kimcuong', qty: 10 }]): Mail => ({
  id: `m${id}`, source: 'test', title: 't', body: '', reward, at, expiresAt: at + 30 * DAY, claimed
});

const withInbox = (s: PlayerState, inbox: Mail[], seq = inbox.length): PlayerState => ({ ...s, mail: { ...s.mail, inbox, seq } });

/** Save mới chạy một lệnh bất kỳ để nhận thư hệ thống always. */
function started(now = NOW) {
  const { state } = setup({ now });
  const ctx = makeCtx(now, 1, true);
  return { state: mustOk(state, { kind: 'daily_reset' }, ctx).state, ctx };
}

describe('deliverMail', () => {
  it('save mới nhận thư chào mừng một lần, chép chữ lúc gửi, hạn 30 ngày', () => {
    const { state } = started();
    expect(state.mail.inbox).toHaveLength(1);
    const m = state.mail.inbox[0]!;
    expect(m).toMatchObject({ id: 'm1', source: 'm_welcome', at: NOW, expiresAt: NOW + 30 * DAY, claimed: false });
    expect(m.title).toBe('Chào mừng Chủ Thiên Thư');
    expect(state.mail.delivered).toEqual(['m_welcome']);
    expect(state.mail.seq).toBe(1);
    const again = mustOk(state, { kind: 'set_speed', speed: 2 }, makeCtx(NOW + 1000, 1));
    expect(again.state.mail).toBe(state.mail);
  });

  it('không có gì đổi thì trả đúng object state vào', () => {
    const { state, ctx } = started();
    expect(deliverMail(state, [], ctx)).toBe(state);
  });

  it('thư mốc chương gửi khi qua ải mốc, save cũ đã qua cũng nhận', () => {
    const { state, ctx } = started();
    const s1 = mustOk(state, { kind: 'dev_set_cleared', stage: 29 }, ctx).state;
    expect(s1.mail.delivered).not.toContain('m_chapter1');
    const s2 = mustOk(s1, { kind: 'dev_set_cleared', stage: 95 }, ctx).state;
    expect(s2.mail.delivered).toEqual(['m_welcome', 'm_chapter1', 'm_chapter3']);
    expect(s2.mail.inbox.map(m => m.id)).toEqual(['m1', 'm2', 'm3']);
    const s3 = mustOk(s2, { kind: 'dev_set_cleared', stage: 0 }, ctx).state;
    expect(s3.mail.inbox).toHaveLength(3);
  });

  it('thư theo ngày chỉ gửi trong khoảng from, until', () => {
    const sys: MailData['system'] = [{
      id: 'm_welcome', reward: [{ item: 'kimcuong', qty: 1 }],
      trigger: { kind: 'date', from: '2026-11-05T05:00:00+07:00', until: '2026-11-10T05:00:00+07:00' }
    }];
    const { state } = setup();
    const before = Date.parse('2026-11-05T04:59:00+07:00');
    expect(deliverMail(state, [], ctxMail({ system: sys }, before))).toBe(state);
    const inside = deliverMail(state, [], ctxMail({ system: sys }, before + 2 * 60 * 1000));
    expect(inside.mail.delivered).toEqual(['m_welcome']);
    const after = Date.parse('2026-11-10T05:00:00+07:00');
    expect(deliverMail(state, [], ctxMail({ system: sys }, after))).toBe(state);
  });

  it('dọn thư hết hạn, cả thư đã nhận', () => {
    const { state } = started();
    const s = withInbox(state, [mail(1, NOW, false), mail(2, NOW - 31 * DAY, true), mail(3, NOW - 30 * DAY, false)], 3);
    const out = deliverMail(s, [], makeCtx(NOW, 1));
    expect(out.mail.inbox.map(m => m.id)).toEqual(['m1']);
    expect(out.mail.seq).toBe(3);
  });

  it('quá trần hộp thì bỏ thư đã nhận cũ nhất trước, rồi thư cũ nhất', () => {
    const { state } = started();
    const s = withInbox(state, [mail(1, NOW - 5, false), mail(2, NOW - 4, true), mail(3, NOW - 3, false), mail(4, NOW - 2, true), mail(5, NOW - 1, false)]);
    expect(deliverMail(s, [], ctxMail({ maxInbox: 3 })).mail.inbox.map(m => m.id)).toEqual(['m1', 'm3', 'm5']);
    expect(deliverMail(s, [], ctxMail({ maxInbox: 2 })).mail.inbox.map(m => m.id)).toEqual(['m3', 'm5']);
  });
});

describe('mailInbox, mailUnclaimed', () => {
  it('mới nhất trước, bỏ thư hết hạn, thư không quà không tính chấm đỏ', () => {
    const { state } = started();
    const s = withInbox(state, [mail(1, NOW - DAY, false), mail(2, NOW - DAY, false, []), mail(3, NOW - 40 * DAY, false), mail(4, NOW, true)]);
    expect(mailInbox(s, NOW).map(m => m.id)).toEqual(['m4', 'm2', 'm1']);
    expect(mailInbox(s, NOW)[2]!.daysLeft).toBe(29);
    expect(mailUnclaimed(s, NOW)).toBe(1);
  });
});

describe('claim_mail', () => {
  it('nhận đủ thưởng, đánh dấu đã nhận, phát mail_claimed', () => {
    const { state, ctx } = started();
    const r = mustOk(state, { kind: 'claim_mail', id: 'm1' }, ctx);
    expect(r.result.reward).toEqual([{ item: 'kimcuong', qty: 100 }, { item: 'phu_thuong', qty: 2 }]);
    expect(r.state.items['kimcuong']).toBe((state.items['kimcuong'] ?? 0) + 100);
    expect(r.state.items['phu_thuong']).toBe((state.items['phu_thuong'] ?? 0) + 2);
    expect(r.state.mail.inbox[0]!.claimed).toBe(true);
    expect(r.result.events).toContainEqual({ type: 'mail_claimed', n: 1 });
    expectNoNegative(r.state);
    expect(mustFail(r.state, { kind: 'claim_mail', id: 'm1' }, ctx)).toContain('đã nhận');
  });

  it('từ chối thư không có, hết hạn, không quà', () => {
    const { state, ctx } = started();
    expect(mustFail(state, { kind: 'claim_mail', id: 'm99' }, ctx)).toContain('Không tìm thấy');
    expect(mustFail(state, { kind: 'claim_mail', id: 'm1' }, makeCtx(NOW + 30 * DAY, 1))).toContain('hết hạn');
    const s = withInbox(state, [mail(1, NOW, false, [])]);
    expect(mustFail(s, { kind: 'claim_mail', id: 'm1' }, ctx)).toContain('không kèm quà');
  });
});

describe('claim_all_mail', () => {
  it('gộp thưởng mọi thư nhận được, bỏ qua thư đã nhận và hết hạn', () => {
    const { state, ctx } = started();
    const s = withInbox(state, [
      mail(1, NOW, false), mail(2, NOW, false, [{ item: 'kimcuong', qty: 5 }, { item: 'vang', qty: 7 }]),
      mail(3, NOW, true), mail(4, NOW - 30 * DAY, false), mail(5, NOW, false, [])
    ]);
    const r = mustOk(s, { kind: 'claim_all_mail' }, ctx);
    expect(r.result.reward).toEqual([{ item: 'kimcuong', qty: 15 }, { item: 'vang', qty: 7 }]);
    expect(r.result.meta?.['count']).toBe(2);
    expect(r.result.events).toContainEqual({ type: 'mail_claimed', n: 2 });
    expect(r.state.items['kimcuong']).toBe((s.items['kimcuong'] ?? 0) + 15);
    expect(r.state.mail.inbox.filter(m => m.claimed).map(m => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(r.state.mail.inbox.some(m => m.id === 'm4')).toBe(false);
    expect(mustFail(r.state, { kind: 'claim_all_mail' }, ctx)).toContain('Không còn thư');
  });
});

describe('redeem_code', () => {
  it('mã đúng (không phân biệt hoa thường, khoảng trắng) gửi thư kèm quà, nguồn là id mã', () => {
    const { state, ctx } = started();
    const r = mustOk(state, { kind: 'redeem_code', code: ' nano xeptran ' }, ctx);
    expect(r.result.reward).toEqual([]);
    expect(r.result.meta).toMatchObject({ mail: 'm2', code: 'code_nanoxeptran' });
    const m = r.state.mail.inbox.find(x => x.id === 'm2')!;
    expect(m).toMatchObject({ source: 'code_nanoxeptran', title: mailTextOf('code_nanoxeptran').title, claimed: false, expiresAt: NOW + 30 * DAY });
    expect(m.reward).toEqual([{ item: 'kimcuong', qty: 200 }, { item: 'phu_thienthu', qty: 1 }]);
    expect(r.state.mail.redeemed).toEqual(['code_nanoxeptran']);
    expect(r.state.items).toEqual(state.items);
    const claimed = mustOk(r.state, { kind: 'claim_mail', id: 'm2' }, ctx);
    expect(claimed.state.items['kimcuong']).toBe((state.items['kimcuong'] ?? 0) + 200);
  });

  it('dùng lại bị từ chối, kể cả khi thư đã nhận hay đã bị dọn', () => {
    const { state, ctx } = started();
    const s = mustOk(state, { kind: 'redeem_code', code: 'NANOXEPTRAN' }, ctx).state;
    expect(mustFail(s, { kind: 'redeem_code', code: 'nanoxeptran' }, ctx)).toContain('đã dùng');
    const later = makeCtx(NOW + 40 * DAY, 1);
    const cleaned = mustOk(s, { kind: 'set_speed', speed: 2 }, later).state;
    expect(cleaned.mail.inbox).toHaveLength(0);
    expect(mustFail(cleaned, { kind: 'redeem_code', code: 'NANOXEPTRAN' }, later)).toContain('đã dùng');
  });

  it('mã sai, rỗng, quá dài bị từ chối', () => {
    const { state, ctx } = started();
    expect(mustFail(state, { kind: 'redeem_code', code: 'NANOXEPTRAM' }, ctx)).toContain('Mã không đúng');
    expect(mustFail(state, { kind: 'redeem_code', code: '   ' }, ctx)).toContain('Nhập mã');
    expect(mustFail(state, { kind: 'redeem_code', code: 'X'.repeat(500) }, ctx)).toContain('Mã không đúng');
  });

  it('mã có hạn: còn hạn nhận được, quá hạn bị từ chối', () => {
    const { state, ctx } = started();
    expect(mustOk(state, { kind: 'redeem_code', code: 'chaomung2026' }, ctx).state.mail.redeemed).toEqual(['code_chaomung2026']);
    const late = makeCtx(Date.parse('2027-01-01T05:00:00+07:00'), 1);
    expect(mustFail(state, { kind: 'redeem_code', code: 'chaomung2026' }, late)).toContain('hết hạn');
    expect(mustFail(state, { kind: 'redeem_code', code: 'HETHANROI' }, ctx)).toContain('hết hạn');
  });

  it('hộp đầy vẫn nhận mã, thư cũ nhất đã nhận bị bỏ', () => {
    const { state } = started();
    const full = withInbox(state, Array.from({ length: 3 }, (_, i) => mail(i + 1, NOW - 10 + i, i === 1)), 3);
    const ctx = ctxMail({ maxInbox: 3 });
    const r = mustOk(full, { kind: 'redeem_code', code: 'NANOXEPTRAN' }, ctx);
    expect(r.state.mail.inbox.map(m => m.id)).toEqual(['m1', 'm3', 'm4']);
  });
});

describe('dev_mail', () => {
  it('gửi thư thử mặc định 100 kim cương; từ chối khi không bật dev hay vật phẩm lạ', () => {
    const { state, ctx } = started();
    const r = mustOk(state, { kind: 'dev_mail' }, ctx);
    expect(r.state.mail.inbox.at(-1)).toMatchObject({ id: 'm2', source: 'dev', title: 'Thư thử', reward: [{ item: 'kimcuong', qty: 100 }] });
    const custom = mustOk(state, { kind: 'dev_mail', title: 'Bù lỗi', reward: [{ item: 'vang', qty: 5 }] }, ctx);
    expect(custom.state.mail.inbox.at(-1)).toMatchObject({ title: 'Bù lỗi', reward: [{ item: 'vang', qty: 5 }] });
    expect(mustFail(state, { kind: 'dev_mail' }, makeCtx(NOW, 1, false))).toContain('dev');
    expect(mustFail(state, { kind: 'dev_mail', reward: [{ item: 'khong_co', qty: 1 }] }, ctx)).toContain('khong_co');
    expect(mustFail(state, { kind: 'dev_mail', reward: [{ item: 'vang', qty: -1 }] }, ctx)).toContain('không hợp lệ');
  });
});
