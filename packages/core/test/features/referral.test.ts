// Tuyển Dụng Nội Bộ: gói chào, mốc theo người, mốc tổng, trần 10 người, mượn tướng miễn phí, kinh tế.
import { describe, expect, it } from 'vitest';
import { referralData as d } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { defaultContent, FEATURE_KEYS, freeBorrowFrom, idlePreview, migrate, mockBorrowOffers, referralBindLeft, referralView } from '../../src';
import type { Ctx, PlayerState } from '../../src';
import { value } from '../../../data/test/events-free';
import { mustFail, mustOk, NOW, setup } from '../helpers';

const DAY = 86_400_000;
const content = defaultContent();
const sys = (ctx: Ctx): Ctx => ({ ...ctx, system: true });
const at30 = () => {
  const { state, ctx } = setup();
  return { ctx, state: { ...state, campaign: { ...state.campaign, cleared: 30 } } as PlayerState };
};
const invite = (s: PlayerState, ctx: Ctx, id: string, stage: number, o: { paid?: boolean; counted?: boolean; at?: number } = {}) =>
  mustOk(s, { kind: 'referral_invitee', from: id, name: `Bạn ${id}`, at: o.at ?? NOW, stage, paid: !!o.paid, counted: o.counted ?? true }, sys(ctx)).state;
const qty = (r: Reward, item: string) => r.find(x => x.item === item)?.qty ?? 0;

describe('gói chào người mới', () => {
  it('cấp một lần, gọi lặp không cấp thêm và không đổi người giới thiệu', () => {
    const { state, ctx } = setup({ fresh: true });
    const a = mustOk(state, { kind: 'referral_bind', from: 'p1', name: 'Sếp', at: NOW }, sys(ctx));
    expect(a.result.reward).toEqual(d.welcome);
    expect(qty(a.result.reward, 'phu_thuong')).toBe(10);
    expect(a.state.items['kimcuong']! - (state.items['kimcuong'] ?? 0)).toBe(200);
    const b = mustOk(a.state, { kind: 'referral_bind', from: 'p2', name: 'Khác', at: NOW + 1 }, sys(ctx));
    expect(b.result.meta?.['dup']).toBe(true);
    expect(b.state.items).toEqual(a.state.items);
    expect(b.state.referral?.by?.id).toBe('p1');
  });
  it('người chơi không tự gửi được lệnh hệ thống', () => {
    const { state, ctx } = setup();
    expect(mustFail(state, { kind: 'referral_bind', from: 'p1', name: '', at: NOW }, ctx)).toMatch(/server/);
    expect(mustFail(state, { kind: 'referral_invitee', from: 'p1', name: '', at: NOW, stage: 300, paid: true, counted: true }, ctx)).toMatch(/server/);
  });
  it('hạn nhập mã là 7 ngày từ lúc tạo nhân vật', () => {
    const { state } = setup({ fresh: true });
    expect(referralBindLeft(state, NOW)).toBe(7 * DAY);
    expect(referralBindLeft(state, NOW + 7 * DAY)).toBe(0);
  });
});

describe('thưởng người mời', () => {
  it('chưa mở tính năng, chưa tới mốc, người lạ thì từ chối', () => {
    const { state, ctx } = setup();
    expect(mustFail(invite(state, ctx, 'a', 30), { kind: 'referral_claim', from: 'a' }, ctx)).toMatch(/30/);
    const s = invite(at30().state, ctx, 'a', 29);
    expect(mustFail(s, { kind: 'referral_claim', from: 'a' }, ctx)).toMatch(/Chưa có mốc/);
    expect(mustFail(s, { kind: 'referral_claim', from: 'b' }, ctx)).toMatch(/không có trong danh sách/);
    expect(mustFail(s, { kind: 'referral_claim' }, ctx)).toMatch(/Cần chọn/);
  });
  it('từng mốc nhận một lần, gộp nhiều mốc trong một lượt', () => {
    const { state, ctx } = at30();
    let s = invite(state, ctx, 'a', 30);
    const r1 = mustOk(s, { kind: 'referral_claim', from: 'a' }, ctx);
    expect(r1.result.reward).toEqual(d.steps[0]!.reward);
    mustFail(r1.state, { kind: 'referral_claim', from: 'a' }, ctx);
    s = invite(r1.state, ctx, 'a', 240, { paid: true });
    const r2 = mustOk(s, { kind: 'referral_claim', from: 'a' }, ctx);
    expect(r2.result.meta?.['count']).toBe(3);
    expect(qty(r2.result.reward, 'manh_ssr')).toBe(5);
    expect(qty(r2.result.reward, 'phu_thienthu')).toBe(2);
  });
  it('tiến độ báo lặp hay tới muộn không làm lùi, không cộng hai lần', () => {
    const { state, ctx } = at30();
    let s = invite(state, ctx, 'a', 120, { paid: true });
    s = invite(s, ctx, 'a', 30);
    expect(s.referral!.invitees).toHaveLength(1);
    expect(s.referral!.invitees[0]).toMatchObject({ stage: 120, paid: true });
  });
  it('mốc tổng: đủ 10 người qua ải 120 có khung, mỗi mốc một lần', () => {
    const { state, ctx } = at30();
    let s = state;
    for (let i = 0; i < 9; i++) s = invite(s, ctx, `p${i}`, 120, { at: NOW + i });
    expect(mustFail(s, { kind: 'referral_claim', total: 10 }, ctx)).toMatch(/đang có 9/);
    s = invite(s, ctx, 'p9', 120, { at: NOW + 9 });
    const r = mustOk(s, { kind: 'referral_claim', total: 10 }, ctx);
    expect(r.state.items['khung_tuyen_dung']).toBe(1);
    expect(mustFail(r.state, { kind: 'referral_claim', total: 10 }, ctx)).toMatch(/đã nhận/);
    mustFail(r.state, { kind: 'referral_claim', total: 4 }, ctx);
  });
  it('người thứ 11 chỉ cho Tim, người không tính thưởng không chiếm chỗ', () => {
    const { state, ctx } = at30();
    let s = invite(state, ctx, 'cung_may', 240, { counted: false, at: NOW - 1 });
    for (let i = 0; i < 11; i++) s = invite(s, ctx, `p${i}`, 30, { at: NOW + i });
    expect(mustFail(s, { kind: 'referral_claim', from: 'cung_may' }, ctx)).toMatch(/không tính thưởng/);
    expect(mustOk(s, { kind: 'referral_claim', from: 'p9' }, ctx).result.reward).toEqual(d.steps[0]!.reward);
    expect(mustOk(s, { kind: 'referral_claim', from: 'p10' }, ctx).result.reward).toEqual(d.extra);
    expect(referralView(s, content).counted).toBe(10);
  });
  it('danh sách đầy thì bỏ người mới, vẫn trả ok', () => {
    const { state, ctx } = at30();
    let s = state;
    for (let i = 0; i < d.listMax; i++) s = invite(s, ctx, `p${i}`, 1, { at: NOW + i });
    expect(invite(s, ctx, 'thua', 1).referral!.invitees).toHaveLength(d.listMax);
  });
});

describe('mượn tướng của người giới thiệu', () => {
  it('không tốn lượt trong 7 ngày, sau đó tính như thường', () => {
    const { state, ctx } = at30();
    const offers = mockBorrowOffers(state, NOW).filter(o => !state.lineups.campaign.some(x => x.heroId === o.helper.heroId));
    const boss = offers[0]!;
    const other = offers.find(o => o.ownerId !== boss.ownerId)!;
    const s0: PlayerState = { ...state, referral: { by: { id: boss.ownerId, name: 'Sếp', at: NOW }, invitees: [], totals: [] } };
    const cell = state.lineups.campaign[0]!.cell;
    const go = (o: typeof boss) => ({ kind: 'start_battle' as const, spec: { mode: 'campaign' as const, stage: 31, borrow: { ownerId: o.ownerId, heroId: o.helper.heroId, cell } } });
    const free = mustOk(s0, go(boss), ctx).state;
    expect(free.friends!.borrowed).toBe(0);
    const used = mustOk({ ...free, battle: s0.battle }, go(other), ctx).state;
    expect(used.friends!.borrowed).toBe(1);
    mustOk({ ...used, battle: s0.battle }, go(boss), ctx);
    expect(freeBorrowFrom(s0, boss.ownerId, NOW + 7 * DAY)).toBe(false);
    expect(freeBorrowFrom(s0, other.ownerId, NOW)).toBe(false);
  });
});

describe('dọn save', () => {
  it('nhánh hỏng thì bỏ, phần tử hỏng thì lọc', () => {
    const { state } = setup();
    expect(FEATURE_KEYS).toContain('referral');
    expect(migrate({ ...state, referral: 'x' }, NOW).referral).toBeUndefined();
    const s = migrate({
      ...state,
      referral: { by: { id: 5 }, totals: [1, 1, 99, 'a'], invitees: [null, { id: 'a', at: 1, stage: -4, claimed: ['s30', 's30', 'la'] }, { id: 'a', at: 2 }, { id: '' }] }
    }, NOW);
    expect(s.referral).toEqual({ totals: [1], invitees: [{ id: 'a', name: '', at: 1, stage: 0, paid: false, counted: false, claimed: ['s30'] }] });
  });
  it('save không có nhánh thì không thêm', () => {
    expect(migrate(setup().state, NOW).referral).toBeUndefined();
  });
});

describe('kinh tế', () => {
  it('mời đủ 10 người không vượt một tuần treo máy cộng nhiệm vụ ở giữa game (ải 120)', () => {
    const { state } = setup();
    const mid = { ...state, campaign: { ...state.campaign, cleared: 120 } } as PlayerState;
    const perMinute = idlePreview(mid, NOW, content).perMinute;
    const idle = value(perMinute.map(x => ({ item: x.item, qty: x.qty * 60 * 24 * 7 })));
    const q = content.quests;
    // Vật phẩm chưa có giá quy đổi tính 0, nên mốc so chỉ thấp hơn thực tế.
    const known = (r: Reward) => r.reduce((n, x) => n + (value([x]) || 0), 0);
    const quests = 7 * q.activity.milestones.reduce((s, m) => s + known(m.reward), 0) + q.weekly.milestones.reduce((s, m) => s + known(m.reward), 0);
    // Tim: 30 Tim đổi 1 Phù Thường (cửa hàng Tim), khung chỉ để đeo.
    const worth = (r: Reward) => value(r.filter(x => x.item !== 'tim' && x.item !== 'khung_tuyen_dung')) + qty(r, 'tim') * 80 / 30;
    const total = d.maxCounted * d.steps.reduce((s, x) => s + worth(x.reward), 0) + d.totals.reduce((s, t) => s + worth(t.reward), 0);
    // Đo: 15.033 so với 27.182 treo máy cộng nhiệm vụ.
    expect(Number.isFinite(total)).toBe(true);
    expect(total).toBeLessThanOrEqual(idle + quests);
  });
});
