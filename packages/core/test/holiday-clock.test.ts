// Lễ hằng năm qua 2 năm đồng hồ (ctx.now bước 1 ngày). Mỗi lễ mở, đóng đúng ngày âm dương
// (ngày tính từ luật trong holidays.json, đối chiếu thêm vài ngày đã biết), nhận đăng nhập, mua cửa hàng bằng xu lễ, đánh trận lấy
// điểm ở lễ có points, xu dư đổi vàng đúng một lần sau khi lượt hết quá graceDays, state.events không phình.
import { describe, expect, it } from 'vitest';
import { eventsData, holidayDate, holidaysData } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import { activeEvents, eventsView, freshState, makeCtx } from '../src';
import type { Ctx, PlayerState } from '../src';
import { holidayCoinRollover, HOLIDAY_COIN_SOURCE } from '../src/reducers/events-holiday';
import { expectNoNegative, mustOk, withItems } from './helpers';

const DAY = 24 * 3600_000;
const vn = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+07:00`);
const ymd = (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
const ctxAt = (now: number): Ctx => makeCtx(now, 7, false);
const content = makeCtx(0).content;
const GRACE = eventsData.graceDays * DAY;
const START = vn('2026-11-03');
const DAYS = 731;

function player(now: number): PlayerState {
  const s = freshState(now);
  return { ...s, campaign: { ...s.campaign, cleared: 200 } };
}

/** Lễ nào mở ở ngày game day theo luật của holidays.json (không qua expandHolidays). */
function expectedOpen(day: string): string[] {
  const out: string[] = [];
  const y = Number(day.slice(0, 4));
  for (const h of holidaysData.holidays) {
    for (const yy of [y - 1, y]) {
      const md = holidayDate(h, yy);
      if (!md) continue;
      const first = Date.UTC(yy, md[0] - 1, md[1] - h.before);
      const t = Date.parse(`${day}T00:00:00Z`);
      if (t >= first && t < first + h.days * DAY && vn(new Date(first).toISOString().slice(0, 10), '05:00') >= vn('2026-11-02', '05:00')) out.push(`${h.id}_${yy}`);
    }
  }
  return out.sort();
}

const holidayRuns = (now: number) => activeEvents(now, content).filter(r => r.def.holiday);
const defOf = (id: string): EventDef => eventsData.events.find(e => e.id === id)!;

describe('lễ hằng năm qua 2 năm đồng hồ', () => {
  it('mở đóng đúng ngày, đăng nhập, cửa hàng, điểm, xu dư đổi vàng một lần, state.events không phình', () => {
    let s = player(START);
    const opened = new Map<string, { first: string; last: string; logins: number; bought: number; claimed: number; reached: number }>();
    const mails: { day: string; reward: number; title: string; body: string }[] = [];
    let maxKeys = 0;
    for (let i = 0; i <= DAYS; i++) {
      const now = START + i * DAY;
      const day = ymd(now);
      const ctx = ctxAt(now);
      const seq = s.mail.seq;
      s = mustOk(s, { kind: 'daily_reset' }, ctx).state;
      // Thư xu lễ mới của bước này: nhận ngay để chắc vàng về.
      for (const m of s.mail.inbox.filter(x => Number(x.id.slice(1)) > seq && x.source === HOLIDAY_COIN_SOURCE)) {
        mails.push({ day, reward: m.reward.find(r => r.item === 'vang')?.qty ?? 0, title: m.title, body: m.body });
        const gold = s.items['vang'] ?? 0;
        s = mustOk(s, { kind: 'claim_mail', id: m.id }, ctx).state;
        expect(s.items['vang']).toBe(gold + mails.at(-1)!.reward);
      }

      const live = holidayRuns(now);
      expect(live.map(r => r.def.id).sort(), day).toEqual(expectedOpen(day));
      for (const r of live) {
        const id = r.def.id;
        const o = opened.get(id) ?? { first: day, last: day, logins: 0, bought: 0, claimed: 0, reached: 0 };
        o.last = day;
        opened.set(id, o);
        const view = () => eventsView(s, { now, content }).runs.find(x => x.def.id === id && x.live)!;
        if (view().login?.canClaim) { s = mustOk(s, { kind: 'event_login', event: id }, ctx).state; o.logins++; }
        // Lễ có points: đánh 15 trận thắng mỗi ngày (30 điểm), nhận mốc đạt.
        if (r.def.points) {
          for (let k = 0; k < 15; k++) s = mustOk(s, { kind: 'battle_end', mode: 'campaign', win: true, lost: 0, damage: 100 }, ctx).state;
          for (const m of view().milestones.filter(x => x.reached && !x.claimed)) {
            s = mustOk(s, { kind: 'event_claim', event: id, index: m.index }, ctx).state;
            o.claimed++;
          }
          o.reached = view().milestones.filter(x => x.reached).length;
        }
        // Mua 1 Ấn Thiên Mệnh mỗi ngày còn lượt và đủ xu; lễ không bán Ấn (Ngày Của Mẹ, Mùa Hè) thì mua Phù Thường.
        // Thứ Sáu Đen không còn cửa hàng xu.
        const goods = view().shop?.goods;
        const an = goods?.find(g => g.good.id === 'an_thienmenh') ?? goods?.find(g => g.good.id === 'phu_thuong');
        if (an && an.left > 0 && an.canPay) { s = mustOk(s, { kind: 'event_buy', event: id, good: an.good.id }, ctx).state; o.bought++; }
      }
      // state.events không giữ lượt lễ đã quá graceDays.
      for (const [key, p] of Object.entries(s.events)) {
        const def = defOf(key.replace(/~prev$/, ''));
        if (def?.holiday) expect(Date.parse(def.end!) + GRACE, `${day} ${key} ${p.run}`).toBeGreaterThan(now);
      }
      maxKeys = Math.max(maxKeys, Object.keys(s.events).length);
      expectNoNegative(s);
    }

    // Đủ lễ của 2 năm, mở và đóng đúng ngày đã biết.
    const ids = [...opened.keys()].sort();
    expect(ids).toEqual([
      'dien_anh_2_9_2027', 'dien_anh_2_9_2028', 'dien_anh_30_4_2027', 'dien_anh_30_4_2028', 'doan_ngo_2027', 'doan_ngo_2028',
      'doc_than_2026', 'doc_than_2027', 'halloween_2027', 'halloween_2028', 'mua_he_2027', 'mua_he_2028', 'ngay_me_2027', 'ngay_me_2028', 'noel_2026', 'noel_2027', 'ong_tao_2027', 'ong_tao_2028',
      'phu_nu_2027', 'phu_nu_2028',
      'tet_2027', 'tet_2028', 'that_tich_2027', 'that_tich_2028', 'thieu_nhi_2027', 'thieu_nhi_2028', 'thu_sau_den_2026',
      'thu_sau_den_2027', 'trung_thu_2027', 'trung_thu_2028'
    ]);
    expect(opened.get('tet_2027')).toMatchObject({ first: '2027-02-03', last: '2027-02-16' });
    expect(opened.get('tet_2028')).toMatchObject({ first: '2028-01-23', last: '2028-02-05' });
    expect(opened.get('trung_thu_2027')).toMatchObject({ first: '2027-09-09', last: '2027-09-18' });
    expect(opened.get('trung_thu_2028')).toMatchObject({ first: '2028-09-27', last: '2028-10-06' });
    expect(opened.get('noel_2026')).toMatchObject({ first: '2026-12-24', last: '2027-01-01' });
    expect(opened.get('dien_anh_30_4_2027')).toMatchObject({ first: '2027-04-28', last: '2027-05-04' });
    expect(opened.get('dien_anh_2_9_2028')).toMatchObject({ first: '2028-08-31', last: '2028-09-06' });
    expect(opened.get('halloween_2028')).toMatchObject({ first: '2028-10-25', last: '2028-10-31' });
    expect(opened.get('doc_than_2026')).toMatchObject({ first: '2026-11-10', last: '2026-11-14' });

    // Bot chỉ đánh 15 trận thắng mỗi ngày: lễ có luật thắng trận đủ nặng thì phải đủ mốc; lễ khác (Thứ Sáu Đen tính theo mua hàng,
    // Tết, Trung Thu, Noel cần thêm điểm Boss Sự Kiện) chỉ soát đã nhận đúng mọi mốc đạt được.
    const FULL = new Set(['halloween', 'doc_than', 'dien_anh_30_4']);
    for (const [id, o] of opened) {
      const def = defOf(id);
      expect(o.logins, id).toBe(def.login!.length);
      if (def.shop) expect(o.bought, id).toBeGreaterThan(0);
      if (def.points && FULL.has(def.holiday ?? '')) expect(o.claimed, id).toBe(def.points.milestones.length);
      else if (def.points) expect(o.claimed, id).toBe(o.reached);
    }

    // Mỗi lượt lễ có cửa hàng xu một thư đổi xu, đúng ngày sau khi hết graceDays (lượt cuối, Halloween 2028, cũng đã qua).
    const withShop = [...opened.keys()].filter(id => defOf(id).shop);
    expect(mails).toHaveLength(withShop.length);
    const runEndDays = withShop.map(id => ymd(Date.parse(defOf(id).end!) + GRACE)).sort();
    expect(mails.map(m => m.day).sort()).toEqual(runEndDays);
    for (const m of mails) {
      expect(m.reward).toBeGreaterThan(0);
      expect(m.title).not.toContain('{');
      expect(m.body).not.toContain('{');
    }
    for (const h of holidaysData.holidays) expect(s.items[h.coin] ?? 0, h.coin).toBe(0);
    expect(maxKeys).toBeLessThanOrEqual(12);
  }, 60_000);
});

describe('holidayCoinRollover', () => {
  const tetEnd = Date.parse(defOf('tet_2027').end!);
  const tet = defOf('tet_2027');

  it('còn lượt mở hay trong graceDays thì giữ xu; quá graceDays thì đổi đúng xu x coinGold, một lần', () => {
    const s = withItems(player(vn('2027-02-10')), { xu_tet: 70 });
    expect(holidayCoinRollover(s, ctxAt(vn('2027-02-10')))).toBe(s);
    expect(holidayCoinRollover(s, ctxAt(tetEnd + GRACE - 1))).toBe(s);
    const r = holidayCoinRollover(s, ctxAt(tetEnd + GRACE));
    expect(r.items['xu_tet']).toBeUndefined();
    const mail = r.mail.inbox.at(-1)!;
    expect(mail.source).toBe(HOLIDAY_COIN_SOURCE);
    expect(mail.reward).toEqual([{ item: 'vang', qty: 70 * tet.coinGold! }]);
    expect(mail.body).toContain('70');
    expect(holidayCoinRollover(r, ctxAt(tetEnd + GRACE + DAY))).toBe(r);
  });

  it('xu lễ có trước khi lượt nào kết thúc (ngay sau ngày ra mắt) thì giữ tới khi lễ đầu hết', () => {
    const s = withItems(player(START), { xu_tet: 10, xu_dien_anh: 10 });
    expect(holidayCoinRollover(s, ctxAt(START))).toBe(s);
    // 30/4/2027 hết thì xu_dien_anh đổi, xu_tet đã đổi sau Tết.
    const after = holidayCoinRollover(s, ctxAt(vn('2027-05-07')));
    expect(after.items['xu_tet']).toBeUndefined();
    expect(after.items['xu_dien_anh']).toBeUndefined();
    expect(after.mail.inbox.filter(m => m.source === HOLIDAY_COIN_SOURCE)).toHaveLength(2);
  });

  it('không có xu lễ thì trả đúng state vào; xu chung (Điện Ảnh) giữ khi lễ 2/9 đang mở', () => {
    const none = player(START);
    expect(holidayCoinRollover(none, ctxAt(vn('2028-01-01')))).toBe(none);
    const s = withItems(player(vn('2027-09-03')), { xu_dien_anh: 30 });
    expect(holidayCoinRollover(s, ctxAt(vn('2027-09-03')))).toBe(s);
  });

  it('lệnh hỏng không đổi xu; hai lần chạy cùng lệnh ra cùng state', () => {
    const s = withItems(player(START), { xu_noel: 40 });
    const at = vn('2027-01-05');
    const a = mustOk(s, { kind: 'daily_reset' }, ctxAt(at));
    const b = mustOk(s, { kind: 'daily_reset' }, ctxAt(at));
    expect(a.state).toEqual(b.state);
    expect(a.state.items['xu_noel']).toBeUndefined();
  });
});
