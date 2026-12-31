// Stunt Hội chiếm app: lệnh stunt_dismiss ("Để sau" ở hộp thoại Thông Báo Cập Nhật), stuntView, thư xin
// lỗi của Thực Tập Sinh khi lượt hết (một lần, chỉ người có điểm), migrate giữ đếm stunt và tiến độ Boss Sự Kiện, mốc máu chung của
// sự kiện boss.shared 'points'. Dùng dữ liệu thật go_quang_cao (18/01 05:00 tới 05:00).
import { describe, expect, it } from 'vitest';
import { eventById } from '@nxt/data';
import { dayKey, makeCtx, migrate } from '../src';
import type { Ctx, PlayerState } from '../src';
import { STUNT_MAIL_SOURCE, stuntView } from '../src/reducers/stunt';
import type { StuntEventProgress } from '../src/reducers/stunt';
import { mustFail, mustOk, setup } from './helpers';

const ID = 'go_quang_cao';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const vn = (iso: string) => Date.parse(`${iso}+07:00`);
const START = vn('2027-01-18T05:00:00');
const END = vn('2027-01-22T05:00:00');
const MID = vn('2027-01-19T10:00:00');
const RUN = `${ID}@2027-01-18`;
const DEF = eventById(ID)!;
const S = DEF.stunt!;

const ctxAt = (now: number): Ctx => makeCtx(now, 7);
const base = (now = MID): PlayerState => ({ ...setup({ now }).state, campaign: { ...setup({ now }).state.campaign, cleared: 120 } });
const dismiss = { kind: 'stunt_dismiss', event: ID } as const;
const gems = (s: PlayerState) => s.items['kimcuong'] ?? 0;
const stuntP = (s: PlayerState, key = ID) => s.events[key] as StuntEventProgress | undefined;

/** State có tiến độ go_quang_cao ở lượt RUN với points điểm (kèm phần thêm tùy chọn). */
const withRun = (s: PlayerState, points: number, extra: Partial<StuntEventProgress> = {}, key = ID): PlayerState => ({
  ...s, events: { ...s.events, [key]: { run: RUN, points, claimed: [], login: 0, loginDay: '', bought: {}, ...extra } as StuntEventProgress }
});

/** Một lệnh rẻ luôn thành công (để chạy phần trước lệnh của apply). */
const noop = { kind: 'set_settings', music: 0.5 } as const;
const stuntMails = (s: PlayerState) => s.mail.inbox.filter(m => m.source === STUNT_MAIL_SOURCE);

describe('dữ liệu stunt của go_quang_cao', () => {
  it('Để sau 5 kim cương, 4 lần mỗi ngày; thư xin lỗi có khóa chữ và quà; boss máu chung theo điểm', () => {
    expect(DEF.theme).toBe('hoi_chiem_app');
    expect(S.dismiss).toEqual([{ item: 'kimcuong', qty: 5 }]);
    expect(S.dismissDaily).toBe(4);
    expect(S.apology.mail).toBe('m_stunt_go_quang_cao');
    expect(DEF.boss!.shared).toBe('points');
  });
});

describe('stunt_dismiss', () => {
  it('trong lượt: cộng kim cương theo dữ liệu, đếm theo ngày game ở tiến độ lượt, meta còn lại', () => {
    const s0 = base();
    const r = mustOk(s0, dismiss, ctxAt(MID));
    expect(r.result.reward).toEqual([{ item: 'kimcuong', qty: 5 }]);
    expect(gems(r.state)).toBe(gems(s0) + 5);
    const today = dayKey(MID, ctxAt(MID).content.economy.daily);
    expect(stuntP(r.state)!.run).toBe(RUN);
    expect(stuntP(r.state)!.stunt).toEqual({ day: today, n: 1 });
    expect(r.result.meta).toMatchObject({ event: ID, run: RUN, n: 1, left: 3 });
  });

  it('hết lượt trong ngày thì từ chối, sang ngày game đếm lại; tiến độ điểm giữ nguyên', () => {
    let s = withRun(base(), 12);
    for (let i = 0; i < S.dismissDaily; i++) s = mustOk(s, dismiss, ctxAt(MID + i * 60_000)).state;
    expect(mustFail(s, dismiss, ctxAt(MID + HOUR))).toMatch(/đủ 4 lần/);
    expect(stuntP(s)!.points).toBe(12);
    // 04:59 hôm sau vẫn là ngày game cũ, 05:00 là ngày mới.
    expect(mustFail(s, dismiss, ctxAt(vn('2027-01-20T04:59:00')))).toMatch(/đủ 4 lần/);
    const next = mustOk(s, dismiss, ctxAt(vn('2027-01-20T05:00:00')));
    expect(stuntP(next.state)!.stunt).toMatchObject({ day: '2027-01-20', n: 1 });
  });

  it('ngoài thời gian lượt thì từ chối', () => {
    expect(mustFail(base(START - 1), dismiss, ctxAt(START - 1))).toMatch(/Hội đã rút/);
    expect(mustFail(base(END), dismiss, ctxAt(END))).toMatch(/Hội đã rút/);
    mustOk(base(START), dismiss, ctxAt(START));
    mustOk(base(END - 1), dismiss, ctxAt(END - 1));
  });

  it('sự kiện không có theme, không có, id hỏng thì từ chối', () => {
    expect(mustFail(base(), { kind: 'stunt_dismiss', event: 'tuan_ruong' }, ctxAt(MID))).toMatch(/không đổi giao diện/);
    expect(mustFail(base(), { kind: 'stunt_dismiss', event: 'khong_co' }, ctxAt(MID))).toMatch(/Không có sự kiện/);
    expect(mustFail(base(), { kind: 'stunt_dismiss', event: 5 as unknown as string }, ctxAt(MID))).toMatch(/không hợp lệ/);
  });

  it('đã tắt giao diện stunt trong Cài đặt thì từ chối', () => {
    const s = base();
    expect(mustFail({ ...s, settings: { ...s.settings, hideStunt: true } }, dismiss, ctxAt(MID))).toMatch(/tắt giao diện/);
    mustOk({ ...s, settings: { ...s.settings, hideStunt: false } }, dismiss, ctxAt(MID));
  });

  it('không cần tính năng sự kiện đã mở (giao diện stunt hiện với mọi người)', () => {
    const fresh = setup({ now: MID, fresh: true }).state;
    expect(gems(mustOk(fresh, dismiss, ctxAt(MID)).state)).toBe(gems(fresh) + 5);
  });
});

describe('stuntView', () => {
  it('ngoài lượt là null; trong lượt có theme, endAt, lượt Để sau còn hôm nay, cờ ẩn', () => {
    const c = ctxAt(MID).content;
    expect(stuntView(base(START - 1), START - 1, c)).toBeNull();
    expect(stuntView(base(END), END, c)).toBeNull();
    const v = stuntView(base(), MID, c)!;
    expect(v).toEqual({
      event: ID, run: RUN, theme: 'hoi_chiem_app', endAt: END, hidden: false, dismissLeft: 4, dismissDaily: 4,
      dismissReward: [{ item: 'kimcuong', qty: 5 }]
    });
    const s = mustOk(base(), dismiss, ctxAt(MID)).state;
    expect(stuntView(s, MID, c)!.dismissLeft).toBe(3);
    expect(stuntView(s, MID + DAY, c)!.dismissLeft).toBe(4);
    expect(stuntView({ ...s, settings: { ...s.settings, hideStunt: true } }, MID, c)!.hidden).toBe(true);
  });
});

describe('thư xin lỗi khi lượt hết', () => {
  it('trước khi hết không gửi; lệnh đầu tiên sau khi hết gửi một thư kèm quà, lệnh sau không gửi nữa', () => {
    const during = mustOk(withRun(base(), 40), noop, ctxAt(END - 1)).state;
    expect(stuntMails(during)).toEqual([]);
    const r = mustOk(withRun(base(), 40), noop, ctxAt(END + HOUR));
    const mails = stuntMails(r.state);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.title).toBe('Xin lỗi vụ Hội chiếm app');
    expect(mails[0]!.body).toContain('Hội dán quảng cáo');
    expect(mails[0]!.reward).toEqual([{ item: 'kimcuong', qty: 20 }]);
    expect(stuntP(r.state)!.stunt?.mailed).toBe(true);
    const again = mustOk(r.state, noop, ctxAt(END + 2 * HOUR));
    expect(stuntMails(again.state)).toHaveLength(1);
  });

  it('giữ đếm Để sau khi đánh dấu đã gửi', () => {
    const r = mustOk(withRun(base(), 3, { stunt: { day: '2027-01-21', n: 2 } } as Partial<StuntEventProgress>), noop, ctxAt(END + HOUR));
    expect(stuntP(r.state)!.stunt).toEqual({ day: '2027-01-21', n: 2, mailed: true });
  });

  it('người không có điểm (chỉ bấm Để sau) hay không có tiến độ không nhận thư', () => {
    const r = mustOk(withRun(base(), 0, { stunt: { day: '2027-01-19', n: 4 } } as Partial<StuntEventProgress>), noop, ctxAt(END + HOUR));
    expect(stuntMails(r.state)).toEqual([]);
    expect(stuntMails(mustOk(base(), noop, ctxAt(END + HOUR)).state)).toEqual([]);
  });

  it('quay lại sau khi hết graceDays: vẫn nhận thư ở lệnh đầu tiên, tiến độ bị dọn ngay sau đó nên không gửi lại', () => {
    const late = END + 5 * DAY;
    const r = mustOk(withRun(base(), 40), noop, ctxAt(late));
    expect(stuntMails(r.state)).toHaveLength(1);
    expect(r.state.events[ID]).toBeUndefined();
    expect(stuntMails(mustOk(r.state, noop, ctxAt(late + HOUR)).state)).toHaveLength(1);
  });

  it('tiến độ của lượt khác (run lệch) không nhận; lệnh hỏng không gửi', () => {
    const odd: PlayerState = { ...base(), events: { [ID]: { run: `${ID}@2026-01-18`, points: 50, claimed: [], login: 0, loginDay: '', bought: {} } } };
    expect(stuntMails(mustOk(odd, noop, ctxAt(END + HOUR)).state)).toEqual([]);
    const bad = mustFail(withRun(base(), 40), { kind: 'set_settings' }, ctxAt(END + HOUR));
    expect(bad).toBeTruthy();
  });
});

describe('mốc máu chung theo điểm (boss.shared points)', () => {
  const ext = (pct: number) => ({ eventBoss: { [ID]: { run: RUN, pct } } });
  const claim = (index: number) => ({ kind: 'event_boss_claim', event: ID, index }) as const;

  it('có điểm trong lượt thì nhận mốc không cần đánh biển, nhận hai lần bị từ chối', () => {
    const s = withRun(base(), 3);
    const c = { ...ctxAt(MID), ext: ext(30) };
    const r = mustOk(s, claim(0), c);
    expect(r.result.reward).toEqual(DEF.boss!.milestones[0]!.reward);
    expect(r.state.events[ID]!.boss).toEqual({ day: '', fights: 0, best: 0, claimed: [0] });
    expect(mustFail(r.state, claim(0), c)).toMatch(/đã nhận/);
    expect(mustFail(r.state, claim(1), c)).toMatch(/chưa tới mốc/);
  });

  it('chưa góp điểm nào thì từ chối', () => {
    expect(mustFail(withRun(base(), 0), claim(0), { ...ctxAt(MID), ext: ext(100) })).toMatch(/góp ít nhất một điểm/);
    expect(mustFail(base(), claim(0), { ...ctxAt(MID), ext: ext(100) })).toMatch(/góp ít nhất một điểm/);
  });

  it('thắng trận trong lượt cộng 1 điểm (1 biển)', () => {
    const r = mustOk(base(), { kind: 'battle_end', mode: 'campaign', win: true, lost: 0, damage: 100 }, ctxAt(MID));
    expect(r.state.events[ID]).toMatchObject({ run: RUN, points: 1 });
  });
});

describe('migrate', () => {
  it('giữ đếm stunt và tiến độ Boss Sự Kiện của lượt; hideStunt chỉ nhận boolean', () => {
    const s = withRun(base(), 9, {
      stunt: { day: '2027-01-19', n: 3, mailed: true }, boss: { day: '2027-01-19', fights: 2, best: 17, claimed: [0, 1] }
    } as Partial<StuntEventProgress>);
    const m = migrate(JSON.parse(JSON.stringify({ ...s, settings: { ...s.settings, hideStunt: true } })), MID);
    expect(stuntP(m)).toMatchObject({ run: RUN, points: 9, stunt: { day: '2027-01-19', n: 3, mailed: true }, boss: { day: '2027-01-19', fights: 2, best: 17, claimed: [0, 1] } });
    expect(m.settings.hideStunt).toBe(true);
    const junk = migrate(JSON.parse(JSON.stringify({
      ...s, settings: { ...s.settings, hideStunt: 'co' },
      events: { [ID]: { run: RUN, points: 1, claimed: [], login: 0, loginDay: '', bought: {}, stunt: { day: 4, n: -2, mailed: 'x' }, boss: { fights: 'a', best: 500, claimed: [1, 'x'] } } }
    })), MID);
    expect(junk.settings.hideStunt).toBeUndefined();
    expect(stuntP(junk)!.stunt).toEqual({ day: '', n: 0 });
    expect(junk.events[ID]!.boss).toEqual({ day: '', fights: 0, best: 100, claimed: [1] });
    const plain = migrate(JSON.parse(JSON.stringify(withRun(base(), 1))), MID);
    expect(plain.events[ID]).toEqual({ run: RUN, points: 1, claimed: [], login: 0, loginDay: '', bought: {} });
  });
});
