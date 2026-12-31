// Đi Làm Lại: phát hiện vắng, thư, bù treo máy, nhân đôi, chuỗi 7 ngày, gọi đi làm lại.
import { describe, expect, it } from 'vitest';
import { comebackData as d } from '@nxt/data';
import { comebackCalls, comebackIdle, comebackView, dayKey, defaultContent, idlePreview, makeCtx, migrate, mockFriendsOf } from '../../src';
import type { Command, Ctx, PlayerState } from '../../src';
import { mustFail, mustOk, setup } from '../helpers';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const content = defaultContent();
/** 10:00 giờ Việt Nam; nghỉ 8 ngày thì qua đợt ra mắt 28/12. */
const T0 = Date.UTC(2026, 11, 24, 3);
const ctxAt = (now: number, extra: Partial<Ctx> = {}): Ctx => ({ ...makeCtx(now, 7, true), ...extra });
const base = (cleared = 30): PlayerState => {
  const { state } = setup({ now: T0 });
  const s = { ...state, campaign: { ...state.campaign, cleared }, items: { ...state.items, vang: 1e9, kinhnghiem: 1e9, phu_thuong: 100 } } as PlayerState;
  return mustOk(s, { kind: 'daily_reset' }, ctxAt(T0)).state;
};
const login = (s: PlayerState, now: number) => mustOk(s, { kind: 'daily_reset' }, ctxAt(now)).state;
const mails = (s: PlayerState) => s.mail.inbox.filter(m => m.source === 'comeback');
const fight: Command = { kind: 'battle_end', mode: 'campaign', win: true, lost: 0, damage: 1, stage: 1 };
const level = (s: PlayerState): Command => ({ kind: 'level_up', heroId: s.lineups.campaign[0]!.heroId });
function workDay(s: PlayerState, now: number): PlayerState {
  let cur = login(s, now);
  for (let i = 0; i < 3; i++) cur = mustOk(cur, fight, ctxAt(now)).state;
  cur = mustOk(cur, { kind: 'gacha_pull', banner: 'thuong', count: 1, pay: 'ticket' } as Command, ctxAt(now)).state;
  return mustOk({ ...cur, heroes: { ...cur.heroes, [s.lineups.campaign[0]!.heroId]: { ...cur.heroes[s.lineups.campaign[0]!.heroId]!, level: 1 } } }, level(s), ctxAt(now)).state;
}

describe('mở đợt', () => {
  it('vắng 6 ngày thì không, 7 ngày thì có, kèm thư', () => {
    expect(login(base(), T0 + 6 * DAY).comeback).toBeUndefined();
    const s = login(base(), T0 + 7 * DAY);
    expect(comebackView(s, { now: T0 + 7 * DAY, content })?.away).toBe(7);
    expect(mails(s)).toHaveLength(1);
  });
  it('chưa qua ải 30 thì không', () => {
    expect(login(base(29), T0 + 20 * DAY).comeback).toBeUndefined();
  });
  it('lệnh hệ thống trong lúc vắng không làm mất dấu nghỉ', () => {
    const now = T0 + 5 * DAY;
    const s = mustOk(base(), { kind: 'friend_heart_in', from: 'x', name: 'X', at: now, heartKind: 'gift' }, ctxAt(now, { system: true })).state;
    expect(login(s, T0 + 8 * DAY).comeback?.run?.away).toBe(8);
  });
  it('đợt sau cách đợt trước từ 30 ngày', () => {
    const s = login(base(), T0 + 8 * DAY);
    const soon = login(s, T0 + 20 * DAY);
    expect(soon.comeback!.run!.at).toBe(T0 + 8 * DAY);
    expect(mails(soon)).toHaveLength(1);
    expect(login(s, T0 + 38 * DAY).comeback!.run!.at).toBe(T0 + 38 * DAY);
  });
  it('thư liệt kê tướng, chương ra mắt đúng khoảng nghỉ', () => {
    const body = mails(login(base(), T0 + 8 * DAY))[0]!.body;
    expect(body).toContain('Chương 11');
    expect(body).toContain(content.sim.heroes['hang_nga']!.name);
    expect(body).not.toContain('Chương 14');
    expect(body).not.toMatch(/[{}]/);
    const late = mails(login(login(base(), T0 + 5 * DAY), T0 + 13 * DAY))[0]!.body;
    expect(late).not.toContain('Chương 11');
    expect(late).toContain(content.sim.heroes['than_cong_bao']!.name);
  });
});

describe('bù và nhân đôi treo máy', () => {
  const now = T0 + 8 * DAY;
  it('bù 4 giờ mỗi ngày vắng theo công thức treo máy, tối đa 72 giờ, một lần', () => {
    const s = login(base(), now);
    const r = mustOk(s, { kind: 'comeback_claim', part: 'idle' }, ctxAt(now));
    const gold = idlePreview(s, now, content).perMinute.find(x => x.item === 'vang')!.qty;
    expect(r.result.reward.find(x => x.item === 'vang')!.qty).toBe(Math.floor(gold * 32 * 60));
    expect(mustFail(r.state, { kind: 'comeback_claim', part: 'idle' }, ctxAt(now))).toMatch(/Đã lĩnh/);
    expect(comebackIdle(s, 60, now, content).hours).toBe(72);
  });
  it('claim_idle gấp đôi trong 3 ngày, quick_idle không', () => {
    const s = login(base(), now);
    const plain = { ...s, comeback: undefined } as unknown as PlayerState;
    const claimAt = (st: PlayerState, t: number) => mustOk(st, { kind: 'claim_idle' }, ctxAt(t));
    const gold = (r: ReturnType<typeof claimAt>) => r.result.reward.find(x => x.item === 'vang')!.qty;
    const a = claimAt(s, now);
    const b = claimAt(plain, now);
    expect(gold(a)).toBe(gold(b) * 2);
    expect(a.state.items['vang']! - s.items['vang']!).toBe(gold(a));
    expect(a.result.meta!['idleBase']).toEqual(b.result.reward);
    expect(gold(claimAt(s, now + 3 * DAY))).toBe(gold(claimAt(plain, now + 3 * DAY)));
    const q = { kind: 'quick_idle' } as Command;
    expect(mustOk(s, q, ctxAt(now)).result.reward).toEqual(mustOk(plain, q, ctxAt(now)).result.reward);
  });
});

describe('chuỗi 7 ngày', () => {
  it('đủ 7 ngày nhận thưởng cuối, lỡ một hôm vẫn tiếp', () => {
    let now = T0 + 8 * DAY;
    let s = login(base(), now);
    expect(mustFail(s, { kind: 'comeback_claim', part: 'day' }, ctxAt(now))).toMatch(/đủ ba việc/);
    for (let i = 0; i < 7; i++) {
      s = workDay(s, now);
      expect(comebackView(s, { now, content })!.done).toBe(i + 1);
      expect(workDay(s, now).comeback!.run!.done).toBe(i + 1);
      if (i === 0) {
        const r = mustOk(s, { kind: 'comeback_claim', part: 'day' }, ctxAt(now));
        expect(r.result.reward).toEqual(d.chain.daily);
        mustFail(r.state, { kind: 'comeback_claim', part: 'day' }, ctxAt(now));
        s = r.state;
      }
      if (i === 5) expect(mustFail(s, { kind: 'comeback_claim', part: 'final' }, ctxAt(now))).toMatch(/6\/7/);
      now += i === 2 ? 2 * DAY : DAY;
    }
    const day = mustOk(s, { kind: 'comeback_claim', part: 'day' }, ctxAt(now));
    expect(day.result.reward.find(x => x.item === 'kimcuong')!.qty).toBe(30 * 6);
    const fin = mustOk(day.state, { kind: 'comeback_claim', part: 'final' }, ctxAt(now));
    expect(fin.result.reward).toEqual([{ item: 'phu_thienthu', qty: 10 }, { item: 'manh_ssr', qty: 1 }]);
    mustFail(fin.state, { kind: 'comeback_claim', part: 'final' }, ctxAt(now));
  });
  it('sang ngày thì đếm lại từ đầu, hết 14 ngày thì đóng', () => {
    const now = T0 + 8 * DAY;
    const s = mustOk(login(base(), now), fight, ctxAt(now)).state;
    expect(comebackView(s, { now, content })!.tasks[0]!.have).toBe(1);
    expect(comebackView(s, { now: now + DAY, content })!.tasks[0]!.have).toBe(0);
    expect(comebackView(s, { now: now + 14 * DAY, content })).toBeNull();
    mustFail(s, { kind: 'comeback_claim', part: 'idle' }, ctxAt(now + 14 * DAY));
  });
});

describe('gọi đi làm lại', () => {
  const call = (to: string): Command => ({ kind: 'comeback_call', to });
  const ext = (id: string, days: number): Partial<Ctx> => ({ ext: { comeback: { target: { id, name: `Bạn ${id}`, lastSeen: T0 - days * DAY } } } });
  it('chỉ gọi người vắng từ 7 ngày, bạn bè hay cùng bang', () => {
    const s = base();
    expect(mustFail(s, call('a'), ctxAt(T0, ext('a', 6)))).toMatch(/vẫn đi làm/);
    expect(mustFail(s, call('a'), ctxAt(T0, { ext: { comeback: { target: null } } }))).toMatch(/bạn bè/);
    const r = mustOk(s, call('a'), ctxAt(T0, ext('a', 7)));
    expect(mustFail(r.state, call('a'), ctxAt(T0, ext('a', 7)))).toMatch(/Đã gọi/);
  });
  it('5 lượt mỗi tuần, sang tuần có lượt mới', () => {
    let s = base();
    for (let i = 0; i < 5; i++) s = mustOk(s, call(`p${i}`), ctxAt(T0, ext(`p${i}`, 9))).state;
    expect(mustFail(s, call('p9'), ctxAt(T0, ext('p9', 9)))).toMatch(/đủ 5 lượt/);
    expect(comebackCalls(s, T0 + 7 * DAY, content).left).toBe(5);
    mustOk(s, call('p9'), ctxAt(T0 + 7 * DAY, ext('p9', 20)));
  });
  it('người vắng quay lại: thư kèm Tim, người gọi nhận thư Tim một lần', () => {
    const back = T0 + 10 * DAY;
    const calledAt = T0 + 9 * DAY;
    const called: Command = { kind: 'comeback_called', from: 'boss', name: 'Sếp', at: calledAt };
    let gone = mustOk(base(), called, ctxAt(calledAt, { system: true })).state;
    gone = login(gone, back);
    expect(mails(gone)[0]!.reward).toEqual(d.call.reward);
    expect(gone.comeback!.returned).toEqual({ at: back, callers: ['boss'] });

    const caller = mustOk(base(), call('gone'), ctxAt(calledAt, ext('gone', 7))).state;
    const tell: Command = { kind: 'comeback_back', from: 'gone', name: 'Bạn', at: back };
    const a = mustOk(caller, tell, ctxAt(back, { system: true })).state;
    expect(mails(a)[0]!.reward).toEqual(d.call.reward);
    const b = mustOk(a, tell, ctxAt(back, { system: true }));
    expect(b.result.meta!['dup']).toBe(true);
    expect(mails(b.state)).toHaveLength(1);
    mustFail(caller, tell, ctxAt(back));
  });
  it('gọi quá 7 ngày mới quay lại, hay người chưa vắng, thì không có Tim', () => {
    const calledAt = T0 + 8 * DAY;
    const s = mustOk(base(), { kind: 'comeback_called', from: 'boss', name: 'Sếp', at: calledAt }, ctxAt(calledAt, { system: true })).state;
    const late = login(s, calledAt + 7 * DAY + HOUR);
    expect(mails(late)[0]!.reward).toEqual([]);
    expect(late.comeback!.returned).toBeUndefined();
    const r = mustOk(base(), { kind: 'comeback_called', from: 'boss', name: 'Sếp', at: T0 }, ctxAt(T0, { system: true }));
    expect(r.result.meta!['dropped']).toBe('active');
  });
  it('offline: bạn giả vẫn đi làm đều nên không gọi được', () => {
    const s = base();
    expect(mustFail(s, call(mockFriendsOf(s, T0)[0]!.card.playerId), ctxAt(T0))).toMatch(/vẫn đi làm/);
  });
});

it('dọn save hỏng', () => {
  const { state } = setup();
  expect(migrate({ ...state, comeback: [] }, T0).comeback).toBeUndefined();
  const s = migrate({ ...state, comeback: { run: { at: T0, done: 99, claimed: 200, counts: ['x', 5] }, sent: [{ id: 'a' }, 3], callers: 'x' } }, T0);
  expect(s.comeback!.run).toMatchObject({ done: 7, claimed: 7, counts: [0, 1, 0], away: 0, idleClaimed: false });
  expect(s.comeback!.sent).toEqual([]);
  expect(dayKey(T0, content.economy.daily)).toBe('2026-12-24');
});
