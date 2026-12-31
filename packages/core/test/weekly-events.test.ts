// Vòng sự kiện tuần chạy qua nhiều tuần bằng ctx.now. Bốn sự kiện lớp cố định mở lượt mới mỗi
// tuần, mốc mảnh UR lấy UR nổi bật của Banner Tuần trong tuần lượt chạy (lịch weekly trong banners.json), gem_spent và ticket_spent
// cộng Tích Tiêu, Tuần Chiêu Mộ nhân đôi Tích Quay và thêm suất Quầy Phù, events.off tắt đúng tuần, xu tuần dư đổi vàng qua thư.
import { describe, expect, it } from 'vitest';
import { eventsData } from '@nxt/data';
import type { EventsData } from '@nxt/data';
import { activeEvents, eventsView, freshState, makeCtx, migrate, shopView, STATE_VERSION } from '../src';
import type { Ctx, GameContent, GameEvent, PlayerState } from '../src';
import { stampEventWeek, trackEventPoints, weeklyRollover } from '../src/reducers/events';
import { mustFail, mustOk, withItems } from './helpers';

const DAY = 24 * 3600_000;
const WEEK = 7 * DAY;
const vn = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+07:00`);
/** Trưa thứ Ba tuần thứ k kể từ 2026-11-16 (tuần đầu của Banner Tuần và lớp cố định). */
const at = (k: number, extra = 0) => vn('2026-11-17') + k * WEEK + extra;
const monday = (k: number) => new Date(Date.parse('2026-11-16T00:00:00Z') + k * WEEK).toISOString().slice(0, 10);
const FIXED = ['tich_quay', 'tich_tieu', 'tich_nap', 'doi_thuong_tuan'];

const base = makeCtx(0).content;
const ctxAt = (now: number, opts: { content?: GameContent; system?: boolean } = {}): Ctx => {
  const x = makeCtx(now, 42, false);
  return { ...x, ...(opts.content ? { content: opts.content } : {}), ...(opts.system ? { system: true } : {}) };
};
const withEvents = (patch: Partial<EventsData>): GameContent => ({ ...base, events: { ...base.events, ...patch } });
/** UR nổi bật tuần k theo lịch dữ liệu (không qua core). */
const urOf = (k: number) => base.gacha.weekly!.rotation[k % base.gacha.weekly!.rotation.length]!.ur;

function player(now: number): PlayerState {
  const s = freshState(now);
  return { ...s, campaign: { ...s.campaign, cleared: 250 } }; // Qua ải 240 để mở Banner Tuần
}
const withPoints = (s: PlayerState, id: string, k: number, points: number): PlayerState => ({
  ...s, events: { ...s.events, [id]: { run: `${id}@${monday(k)}`, points, claimed: [], login: 0, loginDay: '', bought: {} } }
});
const pts = (s: PlayerState, id: string) => s.events[id]?.points ?? 0;
const ev = (type: GameEvent['type'], n: number, tags?: GameEvent['tags']): GameEvent => ({ type, n, ...(tags ? { tags } : {}) });

describe('lịch lớp cố định qua 3 tuần', () => {
  it('mỗi tuần có đủ 4 sự kiện cố định, lượt mới theo thứ Hai, nhóm Tuần này đếm tới thứ Hai sau', () => {
    for (const k of [0, 1, 2]) {
      const now = at(k);
      const runs = activeEvents(now, base).filter(r => r.def.repeat === 'weekly' && !r.def.launch); // ra_mat_ur không thuộc lớp cố định
      expect(runs.map(r => r.def.id).sort()).toEqual([...FIXED].sort());
      for (const r of runs) {
        expect(r.run).toBe(`${r.def.id}@${monday(k)}`);
        expect(r.startAt).toBe(vn(monday(k), '05:00'));
      }
      const view = eventsView(player(now), { now, content: base });
      expect(view.thisWeek?.ids.sort()).toEqual([...FIXED].sort());
      expect(view.thisWeek?.endAt).toBe(vn(monday(k + 1), '05:00'));
      for (const id of ['tich_quay', 'tich_tieu']) expect(view.runs.find(r => r.def.id === id)!.featured).toBe(urOf(k));
    }
  });

  it('trước tuần 16/11 không có lớp cố định', () => {
    expect(activeEvents(vn('2026-11-12'), base).some(r => r.def.repeat)).toBe(false);
  });

  it('events.off tắt đúng sự kiện ở đúng tuần, tuần khác vẫn chạy', () => {
    const content = withEvents({ off: { [monday(1)]: ['tich_tieu', 'tuan_tran_phap'] } });
    const ids = (k: number) => activeEvents(at(k), content).map(r => r.def.id);
    expect(ids(1)).not.toContain('tich_tieu');
    expect(ids(1)).not.toContain('tuan_tran_phap');
    expect(ids(1)).toContain('tich_quay');
    expect(ids(0)).toContain('tich_tieu');
    expect(ids(2)).toContain('tich_tieu');
    // Tuần bị tắt không cộng điểm.
    const r = trackEventPoints(player(at(1)), [ev('gem_spent', 500, { cmd: 'shop_buy' })], ctxAt(at(1), { content }));
    expect(pts(r, 'tich_tieu')).toBe(0);
  });
});

describe('mốc mảnh UR theo tuần lượt chạy', () => {
  it('Tích Quay mốc 60 và Tích Tiêu mốc cuối trao 10 mảnh UR nổi bật của từng tuần', () => {
    const tqLast = eventsData.events.find(e => e.id === 'tich_quay')!.points!.milestones.length - 1;
    const ttLast = eventsData.events.find(e => e.id === 'tich_tieu')!.points!.milestones.length - 1;
    const ttAt = eventsData.events.find(e => e.id === 'tich_tieu')!.points!.milestones[ttLast]!.at;
    for (const k of [0, 1, 2]) {
      const now = at(k);
      const ur = urOf(k);
      const s = withPoints(withPoints(player(now), 'tich_quay', k, 60), 'tich_tieu', k, ttAt);
      const a = mustOk(s, { kind: 'event_claim', event: 'tich_quay', index: tqLast }, ctxAt(now));
      expect(a.result.reward).toContainEqual({ item: `manh_${ur}`, qty: 10 });
      expect(a.result.meta).toMatchObject({ featured: ur });
      expect(a.state.items[`manh_${ur}`]).toBe(10);
      const b = mustOk(a.state, { kind: 'event_claim', event: 'tich_tieu', index: ttLast }, ctxAt(now));
      expect(b.result.reward).toEqual([{ item: `manh_${ur}`, qty: 10 }]);
      expect(b.state.items[`manh_${ur}`]).toBe(20);
    }
    expect(new Set([0, 1, 2].map(urOf)).size).toBe(3);
  });

  it('nhận trong graceDays của tuần sau vẫn là UR tuần cũ', () => {
    const s = withPoints(player(at(0)), 'tich_quay', 0, 60);
    const graceNow = vn(monday(1), '08:00');
    const r = mustOk(s, { kind: 'event_claim', event: 'tich_quay', index: 4 }, ctxAt(graceNow));
    expect(r.result.reward).toContainEqual({ item: `manh_${urOf(0)}`, qty: 10 });
    expect(r.result.reward.some(x => x.item === `manh_${urOf(1)}`)).toBe(false);
  });

  it('lượt mới ghi điểm khi lượt cũ còn mốc chưa nhận: tiến độ cũ giữ ở id~prev, vẫn nhận được trong grace rồi tự dọn', () => {
    const s = withPoints(player(at(0)), 'tich_quay', 0, 60);
    const graceNow = vn(monday(1), '08:00');
    const pulled = trackEventPoints(s, [ev('gacha_pulled', 5, { banner: 'tuan' })], ctxAt(graceNow));
    expect(pulled.events['tich_quay']).toMatchObject({ run: `tich_quay@${monday(1)}`, points: 5 });
    expect(pulled.events['tich_quay~prev']).toMatchObject({ run: `tich_quay@${monday(0)}`, points: 60 });
    const view = eventsView(pulled, { now: graceNow, content: base });
    expect(view.runs.filter(r => r.def.id === 'tich_quay').map(r => r.live).sort()).toEqual([false, true]);
    const r = mustOk(pulled, { kind: 'event_claim', event: 'tich_quay', index: 4 }, ctxAt(graceNow));
    expect(r.result.reward).toContainEqual({ item: `manh_${urOf(0)}`, qty: 10 });
    expect(r.state.events['tich_quay~prev']!.claimed).toEqual([4]);
    expect(r.state.events['tich_quay']!.points).toBe(5);
    // Mốc 0 (10 lượt): lượt mới mới có 5 điểm nên nhận ở lượt cũ.
    const r0 = mustOk(r.state, { kind: 'event_claim', event: 'tich_quay', index: 0 }, ctxAt(graceNow));
    expect(r0.state.events['tich_quay~prev']!.claimed).toEqual([0, 4]);
    // Qua graceDays thì tiến độ cũ bị dọn.
    const later = mustOk(r0.state, { kind: 'daily_reset' }, ctxAt(vn(monday(1), '08:00') + 2 * DAY));
    expect(later.state.events['tich_quay~prev']).toBeUndefined();
    expect(later.state.events['tich_quay']!.points).toBe(5);
  });

  it('lượt cũ đã nhận hết mốc thì lượt mới ghi đè như cũ, không giữ id~prev', () => {
    const s = withPoints(player(at(0)), 'tich_quay', 0, 5);
    const r = trackEventPoints(s, [ev('gacha_pulled', 3, { banner: 'tuan' })], ctxAt(at(1)));
    expect(r.events['tich_quay~prev']).toBeUndefined();
    expect(r.events['tich_quay']!.points).toBe(3);
  });

  it('Đổi Thưởng Tuần: món mảnh UR ra mảnh UR tuần này, tiêu xu', () => {
    const now = at(1);
    const s = withItems(player(now), { xu_tuan: 400 });
    const r = mustOk(s, { kind: 'event_buy', event: 'doi_thuong_tuan', good: 'manh_ur' }, ctxAt(now));
    expect(r.result.reward).toEqual([{ item: `manh_${urOf(1)}`, qty: 5 }]);
    expect(r.result.cost).toEqual([{ item: 'xu_tuan', qty: 300 }]);
    expect(r.state.items['xu_tuan']).toBe(100);
    expect(mustFail(r.state, { kind: 'event_buy', event: 'doi_thuong_tuan', good: 'manh_ur' }, ctxAt(now))).toContain('còn 0 lượt');
  });

  it('không có UR nổi bật (lịch Banner Tuần trống) thì từ chối mốc, món mảnh UR; mốc thường vẫn nhận', () => {
    const now = at(0);
    const content: GameContent = { ...base, gacha: { ...base.gacha, weekly: { ...base.gacha.weekly!, rotation: [] } } };
    const s = withItems(withPoints(player(now), 'tich_quay', 0, 60), { xu_tuan: 400 });
    expect(mustFail(s, { kind: 'event_claim', event: 'tich_quay', index: 4 }, ctxAt(now, { content }))).toContain('chưa có UR nổi bật');
    expect(mustFail(s, { kind: 'event_buy', event: 'doi_thuong_tuan', good: 'manh_ur' }, ctxAt(now, { content }))).toContain('chưa có UR nổi bật');
    mustOk(s, { kind: 'event_claim', event: 'tich_quay', index: 0 }, ctxAt(now, { content }));
    // Màn Sự kiện không đếm mốc bị chặn vào chấm đỏ.
    const run = eventsView(s, { now, content }).runs.find(r => r.def.id === 'tich_quay')!;
    expect(run.featured).toBeNull();
    expect(run.claimable).toBe(4);
  });

  it('máy chủ còn khóa UR: bỏ phần mảnh UR, mốc còn thưởng khác vẫn nhận, mốc và món chỉ có mảnh thì khóa', () => {
    const now = at(0);
    const ur = urOf(0);
    const lockedAt = (t: number): Ctx => ({ ...ctxAt(t), ext: { server: { id: 's1', urOpenAt: t + WEEK } } });
    const tt = eventsData.events.find(e => e.id === 'tich_tieu')!.points!.milestones;
    const ttLast = tt.length - 1;
    const s = withItems(withPoints(withPoints(player(now), 'tich_quay', 0, 60), 'tich_tieu', 0, tt[ttLast]!.at), { xu_tuan: 400 });

    const a = mustOk(s, { kind: 'event_claim', event: 'tich_quay', index: 4 }, lockedAt(now));
    expect(a.result.reward.some(r => r.item.startsWith('manh_'))).toBe(false);
    expect(a.result.reward).toContainEqual({ item: 'xu_tuan', qty: 100 });
    expect(a.result.meta?.['featured']).toBeUndefined();
    expect(mustFail(s, { kind: 'event_claim', event: 'tich_tieu', index: ttLast }, lockedAt(now))).toContain('Máy chủ chưa mở UR');
    expect(mustFail(s, { kind: 'event_buy', event: 'doi_thuong_tuan', good: 'manh_ur' }, lockedAt(now))).toContain('Máy chủ chưa mở UR');

    // Màn Sự kiện: vẫn biết UR của tuần (chữ), nhưng thưởng hiện không có mảnh và mốc chỉ có mảnh không tính chấm đỏ.
    const view = eventsView(s, { now, content: base, ext: lockedAt(now).ext });
    const tq = view.runs.find(r => r.def.id === 'tich_quay')!;
    expect(tq.urLocked).toBe(true);
    expect(tq.featured).toBe(ur);
    expect(tq.milestones[4]!.resolved).toEqual([{ item: 'xu_tuan', qty: 100 }]);
    const ttRun = view.runs.find(r => r.def.id === 'tich_tieu')!;
    expect(ttRun.milestones[ttLast]!.resolved).toEqual([]);
    const unlockedView = eventsView(s, { now, content: base });
    expect(ttRun.claimable).toBe(unlockedView.runs.find(r => r.def.id === 'tich_tieu')!.claimable - 1);
    expect(unlockedView.runs.find(r => r.def.id === 'tich_quay')!.urLocked).toBeUndefined();

    // Tới mốc mở UR thì như cũ.
    const open: Ctx = { ...ctxAt(now), ext: { server: { id: 's1', urOpenAt: now } } };
    const b = mustOk(s, { kind: 'event_claim', event: 'tich_quay', index: 4 }, open);
    expect(b.result.reward).toContainEqual({ item: `manh_${ur}`, qty: 10 });
  });
});

describe('gem_spent, ticket_spent cộng Tích Tiêu', () => {
  const now = at(0);
  const ctx = ctxAt(now);
  const slot = (s: PlayerState, good: string) => shopView(s, 'quay_phu', { now, content: base })!.offers.find(o => o.good.id === good)!.slot;

  it('Quầy Phù: gem_spent theo giá, tags cmd', () => {
    const s = withItems(player(now), { kimcuong: 1000 });
    const r = mustOk(s, { kind: 'shop_buy', shop: 'quay_phu', slot: slot(s, 'thienthu_1'), count: 2 }, ctx);
    expect(r.result.events).toContainEqual({ type: 'gem_spent', n: 600, tags: { cmd: 'shop_buy' } });
    expect(pts(r.state, 'tich_tieu')).toBe(600);
  });

  it('quay bằng phù: ticket_spent một lần với n là số phù, Tích Tiêu cộng giá phù', () => {
    const s = withItems(player(now), { phu_thienthu: 10 });
    const r = mustOk(s, { kind: 'gacha_pull', banner: 'thienthu', count: 10, pay: 'ticket' }, ctx);
    const spent = (r.result.events ?? []).filter(e => e.type === 'ticket_spent');
    expect(spent).toEqual([{ type: 'ticket_spent', n: 10, tags: { item: 'phu_thienthu', cmd: 'gacha_pull' } }]);
    expect(pts(r.state, 'tich_tieu')).toBe(3000);
  });

  it('nhận nhanh treo máy, mua vé, làm mới Chợ Đen đều phát gem_spent', () => {
    let s = withItems(player(now), { kimcuong: 5000 });
    // Lượt đầu mỗi ngày miễn phí (idle.quick.free): không tiêu kim cương, không phát gem_spent.
    const free = mustOk(s, { kind: 'quick_idle' }, ctx);
    expect(free.result.cost).toEqual([]);
    s = free.state;
    const quick = mustOk(s, { kind: 'quick_idle' }, ctx);
    const gemOf = (r: { result: { events?: GameEvent[] } }) => (r.result.events ?? []).filter(e => e.type === 'gem_spent').reduce((a, e) => a + e.n, 0);
    expect(gemOf(quick)).toBe(quick.result.cost.find(c => c.item === 'kimcuong')!.qty);
    s = quick.state;
    const ticket = mustOk(s, { kind: 'buy_ticket', item: 've_vang' }, ctx);
    expect(gemOf(ticket)).toBeGreaterThan(0);
    s = ticket.state;
    const refresh = mustOk(s, { kind: 'shop_refresh', shop: 'cho_den' }, ctx);
    expect(gemOf(refresh)).toBe(refresh.result.cost.find(c => c.item === 'kimcuong')?.qty ?? 0);
    expect(pts(refresh.state, 'tich_tieu')).toBe(5000 - (refresh.state.items['kimcuong'] ?? 0));
  });

  it('lệnh không tiêu kim cương hay phù không phát', () => {
    const r = mustOk(player(now), { kind: 'daily_reset' }, ctx);
    expect((r.result.events ?? []).some(e => e.type === 'gem_spent' || e.type === 'ticket_spent')).toBe(false);
  });
});

describe('Tuần Chiêu Mộ và Tích Nạp', () => {
  // Tuần 16/11 là ô Tuần Chiêu Mộ của vòng xoay (epoch 02/11, k = 2); tuần 23/11 là Tuần Trận Pháp.
  it('Tuần Chiêu Mộ nhân đôi điểm Tích Quay, tuần khác không', () => {
    expect(activeEvents(at(0), base).map(r => r.def.id)).toContain('tuan_chieu_mo');
    const pulls = [ev('gacha_pulled', 10, { banner: 'tuan' })];
    expect(pts(trackEventPoints(player(at(0)), pulls, ctxAt(at(0))), 'tich_quay')).toBe(20);
    expect(pts(trackEventPoints(player(at(1)), pulls, ctxAt(at(1))), 'tich_quay')).toBe(10);
    // Banner khác không tính Tích Quay.
    expect(pts(trackEventPoints(player(at(0)), [ev('gacha_pulled', 10, { banner: 'thienthu' })], ctxAt(at(0))), 'tich_quay')).toBe(0);
  });

  it('Tuần Chiêu Mộ thêm suất Phù Thiên Thư lẻ ở Quầy Phù', () => {
    const lim = (k: number) => shopView(player(at(k)), 'quay_phu', { now: at(k), content: base })!.offers.find(o => o.good.id === 'thienthu_1')!.limit;
    const def = base.shops.shops.find(s => s.id === 'quay_phu')!.pool.find(g => g.id === 'thienthu_1')!;
    expect(lim(0)).toBe(def.limit + 2);
    expect(lim(1)).toBe(def.limit);
    const now = at(0);
    let s = withItems(player(now), { kimcuong: 10_000 });
    const slot = shopView(s, 'quay_phu', { now, content: base })!.offers.find(o => o.good.id === 'thienthu_1')!.slot;
    s = mustOk(s, { kind: 'shop_buy', shop: 'quay_phu', slot, count: def.limit + 2 }, ctxAt(now)).state;
    expect(mustFail(s, { kind: 'shop_buy', shop: 'quay_phu', slot, count: 1 }, ctxAt(now))).toContain('còn 0 lượt');
  });

  it('Tích Nạp chỉ cộng khi ctx.system', () => {
    const now = at(1);
    const e = [ev('topup_gems', 990, { product: 'x', price: 99000 })];
    expect(pts(trackEventPoints(player(now), e, ctxAt(now)), 'tich_nap')).toBe(0);
    expect(pts(trackEventPoints(player(now), e, ctxAt(now, { system: true })), 'tich_nap')).toBe(990);
  });
});

describe('xu tuần dư đổi vàng', () => {
  const gold = eventsData.weeklyCoin!.gold;

  it('sang tuần mới: xu đổi vàng qua thư, ghi tuần mới; cùng tuần không đổi', () => {
    const s = { ...withItems(player(at(0)), { xu_tuan: 150 }), eventWeek: monday(0) };
    expect(weeklyRollover(s, ctxAt(at(0, DAY)))).toBe(s);
    const r = mustOk(s, { kind: 'daily_reset' }, ctxAt(at(1)));
    expect(r.state.items['xu_tuan'] ?? 0).toBe(0);
    expect(r.state.eventWeek).toBe(monday(1));
    const mail = r.state.mail.inbox.find(m => m.source === 'weekly_coin')!;
    expect(mail.source).toBe('weekly_coin');
    expect(mail.reward).toEqual([{ item: 'vang', qty: 150 * gold }]);
    expect(mail.body).toContain('150');
    expect(mail.body).toContain(String(150 * gold));
    const claimed = mustOk(r.state, { kind: 'claim_mail', id: mail.id }, ctxAt(at(1)));
    expect(claimed.state.items['vang']).toBe((r.state.items['vang'] ?? 0) + 150 * gold);
  });

  it('eventWeek rỗng (lần đầu) chỉ ghi tuần, không đổi; không có xu thì không đụng state', () => {
    const s = withItems(player(at(1)), { xu_tuan: 80 });
    expect(s.eventWeek).toBe('');
    const r = weeklyRollover(s, ctxAt(at(1)));
    expect(r.items['xu_tuan']).toBe(80);
    expect(r.eventWeek).toBe(monday(1));
    const none = player(at(1));
    expect(weeklyRollover(none, ctxAt(at(3)))).toBe(none);
    expect(stampEventWeek(none, ctxAt(at(3)))).toBe(none);
  });

  it('xu vừa nhận ở tuần có eventWeek cũ được đóng dấu tuần này, không bị đổi ở lệnh kế', () => {
    // Tuần 0 đã đổi xong (eventWeek tuần 0, hết xu); tuần 2 mới nhận xu từ mốc Tích Quay.
    const s = withPoints({ ...player(at(2)), eventWeek: monday(0) }, 'tich_quay', 2, 10);
    const r = mustOk(s, { kind: 'event_claim', event: 'tich_quay', index: 0 }, ctxAt(at(2)));
    expect(r.state.items['xu_tuan']).toBe(100);
    expect(r.state.eventWeek).toBe(monday(2));
    const again = mustOk(r.state, { kind: 'daily_reset' }, ctxAt(at(2, DAY)));
    expect(again.state.items['xu_tuan']).toBe(100);
  });

  it('xu nhận từ mốc tuần cũ trong graceDays giữ tới thứ Hai sau', () => {
    // Thứ Hai tuần 1, 08:00: lệnh đầu tiên đổi xu tuần 0, rồi nhận mốc 10 lượt của lượt tuần 0 (grace) ra 100 xu.
    const graceNow = vn(monday(1), '08:00');
    const s = withPoints({ ...withItems(player(at(0)), { xu_tuan: 40 }), eventWeek: monday(0) }, 'tich_quay', 0, 10);
    const r = mustOk(s, { kind: 'event_claim', event: 'tich_quay', index: 0 }, ctxAt(graceNow));
    expect(r.state.items['xu_tuan']).toBe(100);
    expect(r.state.mail.inbox.filter(m => m.source === 'weekly_coin').map(m => m.reward)).toEqual([[{ item: 'vang', qty: 40 * gold }]]);
    expect(r.state.eventWeek).toBe(monday(1));
    const next = mustOk(r.state, { kind: 'daily_reset' }, ctxAt(at(2)));
    expect(next.state.items['xu_tuan'] ?? 0).toBe(0);
    expect(next.state.mail.inbox.filter(m => m.source === 'weekly_coin').at(-1)!.reward).toEqual([{ item: 'vang', qty: 100 * gold }]);
  });

  it('đồng hồ qua 3 tuần liền: mỗi tuần xu dư của tuần trước đổi đúng một lần', () => {
    let s = { ...player(at(0)), eventWeek: '' };
    const mails = () => s.mail.inbox.filter(m => m.source === 'weekly_coin').length;
    for (const k of [0, 1, 2]) {
      s = withPoints(s, 'tich_quay', k, 10);
      s = mustOk(s, { kind: 'event_claim', event: 'tich_quay', index: 0 }, ctxAt(at(k))).state;
      expect(s.eventWeek).toBe(monday(k));
      expect(mails()).toBe(k);
      s = mustOk(s, { kind: 'daily_reset' }, ctxAt(at(k, DAY))).state;
      expect(mails()).toBe(k);
    }
    s = mustOk(s, { kind: 'daily_reset' }, ctxAt(at(3))).state;
    expect(mails()).toBe(3);
  });

  it('lệnh hỏng không đổi xu (bỏ cả phần đổi), giống nhau giữa hai lần chạy', () => {
    const s = { ...withItems(player(at(0)), { xu_tuan: 150 }), eventWeek: monday(0) };
    mustFail(s, { kind: 'event_claim', event: 'tich_quay', index: 99 }, ctxAt(at(1)));
    const a = mustOk(s, { kind: 'daily_reset' }, ctxAt(at(1)));
    const b = mustOk(s, { kind: 'daily_reset' }, ctxAt(at(1)));
    expect(a.state).toEqual(b.state);
  });
});

describe('migrate v18', () => {
  it('save v17 không có eventWeek nạp được, eventWeek rỗng, lệnh đầu chạy bình thường', () => {
    const v17 = { ...withItems(player(at(0)), { xu_tuan: 30 }), v: 17 } as Record<string, unknown>;
    delete v17['eventWeek'];
    const s = migrate(v17, at(0));
    expect(s.v).toBe(STATE_VERSION);
    expect(s.eventWeek).toBe('');
    expect(s.items['xu_tuan']).toBe(30);
    const r = mustOk(s, { kind: 'daily_reset' }, ctxAt(at(0)));
    expect(r.state.eventWeek).toBe(monday(0));
    expect(r.state.items['xu_tuan']).toBe(30);
  });

  it('eventWeek sai kiểu về rỗng', () => {
    const s = migrate({ ...freshState(at(0)), eventWeek: 42 }, at(0));
    expect(s.eventWeek).toBe('');
  });
});
