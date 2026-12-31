// Bạn bè và mượn tướng phía người chơi: tướng trợ giúp, gửi và nhận Tim theo ngày game, hộp Tim do
// server gửi (friend_heart_in), bạn giả offline, mượn tướng ở start_battle chiến dịch, battleInputFor đặt tướng mượn đúng ô,
// server chạy lại trận có tướng mượn ra đúng trận client đánh, migrate save thiếu friends.
import { describe, expect, it } from 'vitest';
import { friendsData, MOCK_FRIEND_PREFIX } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleLog, UnitInput } from '@nxt/sim';
import {
  battleInputFor, battleStats, borrowError, dayKey, friendHelpers, friendsToday, makeCtx, migrate, mockBorrowOffers, mockFriendsList,
  mockFriendsOf, serverResolved
} from '../src';
import type { BattleSummary, BorrowedUnit, Command, Ctx, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, run, setup } from './helpers';

const { state: base, ctx } = setup();
const c = ctx.content;
const d = friendsData;
const DAY_MS = 24 * 60 * 60 * 1000;
const NEXT = NOW + DAY_MS;
const UNLOCK = 30;

/** Đã mở bạn bè (qua ải UNLOCK), đội DEFAULT_LINEUP cấp 40. */
function opened(cleared = UNLOCK): PlayerState {
  const heroes = { ...base.heroes };
  for (const s of base.lineups.campaign) heroes[s.heroId] = { ...heroes[s.heroId]!, level: 40 };
  return { ...base, heroes, campaign: { ...base.campaign, cleared } };
}
const server = (ext: NonNullable<Ctx['ext']>['friends'], now = NOW, seed = 42): Ctx => ({ ...makeCtx(now, seed), ext: { friends: ext } });
const system = (now = NOW): Ctx => ({ ...makeCtx(now, 7), system: true });
const heartIn = (from: string, at: number, heartKind: 'gift' | 'borrow' = 'gift'): Command => ({ kind: 'friend_heart_in', from, name: `Ten_${from}`, at, heartKind });
const tim = (s: PlayerState) => s.items[d.heart.item] ?? 0;

/** Nạp n lượt Tim quà từ n người khác nhau vào hộp. */
function withGifts(s: PlayerState, n: number, now = NOW): PlayerState {
  let out = s;
  for (let i = 0; i < n; i++) out = mustOk(out, heartIn(`p${i}`, now - i), system(now)).state;
  return out;
}

describe('friend_set_helpers', () => {
  it('chưa mở tính năng thì từ chối', () => {
    expect(mustFail(opened(UNLOCK - 1), { kind: 'friend_set_helpers', heroIds: ['lu_bo'] }, ctx)).toMatch(/Bạn bè/);
  });

  it('tướng sở hữu, không trùng, tối đa 1 ô; thẻ tháng 2 ô; hết thẻ thì chỉ ô đầu còn hiệu lực', () => {
    const s = opened();
    expect(mustFail(s, { kind: 'friend_set_helpers', heroIds: ['khong_co'] }, ctx)).toMatch(/Chưa có tướng/);
    expect(mustFail(s, { kind: 'friend_set_helpers', heroIds: ['lu_bo', 'chu_du'] }, ctx)).toMatch(/Chỉ đặt được 1/);
    const one = mustOk(s, { kind: 'friend_set_helpers', heroIds: ['lu_bo'] }, ctx);
    expect(one.state.friends!.helpers).toEqual(['lu_bo']);
    const monthly: PlayerState = { ...s, entitlements: { ...s.entitlements, monthlyCardUntil: NOW + 10 * DAY_MS } };
    expect(mustFail(monthly, { kind: 'friend_set_helpers', heroIds: ['lu_bo', 'lu_bo'] }, ctx)).toMatch(/trùng/);
    expect(mustFail(monthly, { kind: 'friend_set_helpers', heroIds: ['lu_bo', 'chu_du', 'luu_bi'] }, ctx)).toMatch(/Chỉ đặt được 2/);
    const two = mustOk(monthly, { kind: 'friend_set_helpers', heroIds: ['lu_bo', 'chu_du'] }, ctx).state;
    expect(friendHelpers(two, NOW)).toEqual(['lu_bo', 'chu_du']);
    expect(friendHelpers(two, NOW + 11 * DAY_MS)).toEqual(['lu_bo']);
    expect(mustOk(two, { kind: 'friend_set_helpers', heroIds: [] }, ctx).state.friends!.helpers).toEqual([]);
  });
});

describe('friend_heart_send', () => {
  it('gửi Tim là lệnh chờ server (cần danh sách bạn ở D1)', () => {
    expect(serverResolved('friend_heart_send')).toBe(true);
  });

  it('server: người không phải bạn bị từ chối; bạn thì ghi sent, meta có tên người gửi; gửi lần hai cùng ngày bị từ chối', () => {
    const s = opened();
    const cx = server({ friendIds: ['u_a', 'u_b'] });
    expect(mustFail(s, { kind: 'friend_heart_send', to: 'u_x' }, cx)).toMatch(/không phải bạn/);
    expect(mustFail(s, { kind: 'friend_heart_send', to: `${MOCK_FRIEND_PREFIX}1` }, cx)).toMatch(/không phải bạn/);
    const r = mustOk(s, { kind: 'friend_heart_send', to: 'u_a' }, cx);
    expect(r.state.friends!.sent).toEqual(['u_a']);
    expect(r.state.friends!.inbox).toEqual([]);
    expect(r.result.meta).toMatchObject({ to: 'u_a', at: NOW, name: s.profile.name, day: dayKey(NOW, c.economy.daily) });
    expect(mustFail(r.state, { kind: 'friend_heart_send', to: 'u_a' }, cx)).toMatch(/đã gửi Tim/);
    const b = mustOk(r.state, { kind: 'friend_heart_send', to: 'u_b' }, cx);
    expect(b.state.friends!.sent).toEqual(['u_a', 'u_b']);
    // Ngày game mới đếm lại từ 0.
    const next = mustOk(b.state, { kind: 'friend_heart_send', to: 'u_a' }, server({ friendIds: ['u_a'] }, NEXT));
    expect(next.state.friends!.sent).toEqual(['u_a']);
    expect(next.state.friends!.day).toBe(dayKey(NEXT, c.economy.daily));
  });

  it('offline: chỉ nhận bạn giả của save, bạn giả tặng lại ngay một Tim vào hộp', () => {
    const s = opened();
    const mocks = mockFriendsOf(s, NOW);
    expect(mocks.length).toBeGreaterThanOrEqual(5);
    expect(mustFail(s, { kind: 'friend_heart_send', to: 'u_a' }, ctx)).toMatch(/không phải bạn/);
    expect(mustFail(s, { kind: 'friend_heart_send', to: `${MOCK_FRIEND_PREFIX}99` }, ctx)).toMatch(/không phải bạn/);
    const to = mocks[0]!.card.playerId;
    const r = mustOk(s, { kind: 'friend_heart_send', to }, ctx);
    expect(r.result.meta).toMatchObject({ to, mock: true, back: true });
    expect(r.state.friends!.inbox).toEqual([{ from: to, name: mocks[0]!.card.name, at: NOW, kind: 'gift' }]);
    expect(mustFail(r.state, { kind: 'friend_heart_send', to }, ctx)).toMatch(/đã gửi Tim/);
    const list = mockFriendsList(r.state, NOW, c);
    expect(list.friends.find(f => f.playerId === to)!.sentToday).toBe(true);
    expect(list.friends.filter(f => f.sentToday)).toHaveLength(1);
  });
});

describe('friend_heart_in (hệ thống)', () => {
  it('client gửi thì từ chối; gọi lặp cùng from, at, kind thì bỏ qua', () => {
    const s = opened();
    expect(mustFail(s, heartIn('u_a', NOW), ctx)).toMatch(/server/);
    const r = mustOk(s, heartIn('u_a', NOW), system());
    expect(r.state.friends!.inbox).toHaveLength(1);
    const dup = mustOk(r.state, heartIn('u_a', NOW), system());
    expect(dup.result.meta).toMatchObject({ dup: true });
    expect(dup.state).toBe(r.state);
    // Đã nhận rồi vẫn nhớ khóa, gọi lặp không vào hộp lại.
    const claimed = mustOk(r.state, { kind: 'friend_heart_claim' }, ctx).state;
    expect(mustOk(claimed, heartIn('u_a', NOW), system()).result.meta).toMatchObject({ dup: true });
    // Khác at hay khác loại là lượt mới.
    expect(mustOk(r.state, heartIn('u_a', NOW, 'borrow'), system()).state.friends!.inbox).toHaveLength(2);
    expect(mustFail(s, { kind: 'friend_heart_in', from: '', name: 'x', at: NOW, heartKind: 'gift' }, system())).toMatch(/không hợp lệ/);
    expect(mustFail(s, { kind: 'friend_heart_in', from: 'u', name: 'x', at: NOW, heartKind: 'qua' as 'gift' }, system())).toMatch(/không hợp lệ/);
  });

  it('Tim được mượn tối đa ownerHeartsCap mỗi ngày; hộp đầy thì bỏ lượt mới', () => {
    let s = opened();
    const cap = d.borrow.ownerHeartsCap / d.borrow.ownerHearts;
    for (let i = 0; i < cap; i++) s = mustOk(s, heartIn(`b${i}`, NOW + i, 'borrow'), system()).state;
    const over = mustOk(s, heartIn('bx', NOW + 99, 'borrow'), system());
    expect(over.result.meta).toMatchObject({ dropped: 'cap' });
    expect(over.state.friends!.inbox).toHaveLength(cap);
    // Ngày mới lại nhận.
    expect(mustOk(over.state, heartIn('by', NEXT, 'borrow'), system(NEXT)).state.friends!.inbox).toHaveLength(cap + 1);
    const full = withGifts(opened(), d.heart.inboxMax);
    const drop = mustOk(full, heartIn('pz', NOW + 1), system());
    expect(drop.result.meta).toMatchObject({ dropped: 'full' });
    expect(drop.state.friends!.inbox).toHaveLength(d.heart.inboxMax);
  });
});

describe('friend_heart_claim', () => {
  it('hộp trống thì từ chối', () => {
    expect(mustFail(opened(), { kind: 'friend_heart_claim' }, ctx)).toMatch(/trống/);
  });

  it('nhận tối đa 30 Tim quà mỗi ngày, phần thừa giữ lại; Tim được mượn không tính trần; hôm sau nhận tiếp', () => {
    let s = withGifts(opened(), 35);
    s = mustOk(s, heartIn('owner', NOW, 'borrow'), system()).state;
    expect(friendsToday(s, NOW, c).claimable).toBe(d.heart.receiveCap + d.borrow.ownerHearts);
    const r = mustOk(s, { kind: 'friend_heart_claim' }, ctx);
    expect(tim(r.state) - tim(s)).toBe(d.heart.receiveCap + d.borrow.ownerHearts);
    expect(r.result.reward).toEqual([{ item: 'tim', qty: d.heart.receiveCap + d.borrow.ownerHearts }]);
    expect(r.result.meta).toMatchObject({ gift: 30, borrow: d.borrow.ownerHearts, left: 5 });
    expect(r.state.friends!.claimed).toBe(30);
    // Lượt cũ nhận trước: còn lại là 5 lượt gửi sớm nhất theo thứ tự vào hộp (p30 tới p34).
    expect(r.state.friends!.inbox.map(e => e.from)).toEqual(['p30', 'p31', 'p32', 'p33', 'p34']);
    expect(mustFail(r.state, { kind: 'friend_heart_claim' }, ctx)).toMatch(/đủ 30 Tim/);
    // Tim được mượn tới sau khi đủ trần vẫn nhận được.
    const lent = mustOk(r.state, heartIn('owner2', NOW + 5, 'borrow'), system()).state;
    const r2 = mustOk(lent, { kind: 'friend_heart_claim' }, ctx);
    expect(r2.result.meta).toMatchObject({ gift: 0, borrow: d.borrow.ownerHearts, left: 5 });
    const r3 = mustOk(r2.state, { kind: 'friend_heart_claim' }, makeCtx(NEXT, 1));
    expect(r3.result.meta).toMatchObject({ gift: 5, left: 0 });
    expect(r3.state.friends!.claimed).toBe(5);
    expectNoNegative(r3.state);
  });
});

describe('mượn tướng ở chiến dịch', () => {
  const STAGE = UNLOCK + 1;
  const spec = (pick: { ownerId: string; heroId: string; cell: number }) => ({ mode: 'campaign' as const, stage: STAGE, borrow: pick });
  const summaryOf = (log: BattleLog): BattleSummary => ({ winner: log.winner, duration: log.duration, ...battleStats(log) });

  function offer(s: PlayerState) {
    const inTeam = new Set(s.lineups.campaign.map(x => x.heroId));
    return mockBorrowOffers(s, NOW).find(o => !inTeam.has(o.helper.heroId))!;
  }

  it('offline: mượn tướng bạn giả, phiên giữ chỉ số đã chụp, lượt trừ lúc mở trận; mượn hai lần một ngày bị từ chối', () => {
    const s = opened();
    const o = offer(s);
    const pick = { ownerId: o.ownerId, heroId: o.helper.heroId, cell: 1 };
    const r = mustOk(s, { kind: 'start_battle', spec: spec(pick) }, ctx);
    const session = r.state.battle.session!;
    expect(session.spec).toEqual(spec(pick));
    expect(session.borrowed).toEqual({ ...pick, ownerName: o.ownerName, unit: { ...o.unit, cell: 1 } });
    expect(r.state.friends!.borrowed).toBe(1);
    expect(r.result.meta).toMatchObject({ borrowOwner: o.ownerId, borrowHero: o.helper.heroId, borrowMock: true });
    expect(friendsToday(r.state, NOW, c).borrowLeft).toBe(0);
    // Đánh lại đúng lượt mượn (cùng ải, chủ, tướng) trong ngày: không trừ lượt, phiên ghi again.
    const retry = mustOk(r.state, { kind: 'start_battle', spec: spec(pick) }, ctx);
    expect(retry.state.friends!.borrowed).toBe(1);
    expect(retry.state.battle.session!.borrowed).toMatchObject({ ...pick, again: true });
    expect(battleInputFor(retry.state, retry.state.battle.session!, c).left.units.find(u => u.cell === 1)!.heroId).toBe(pick.heroId);
    // Tướng khác, chủ khác hay ải khác thì là lượt mượn mới, đã hết lượt nên từ chối.
    const other = mockBorrowOffers(s, NOW).find(x => x.helper.heroId !== pick.heroId && !s.lineups.campaign.some(y => y.heroId === x.helper.heroId));
    if (other) expect(mustFail(r.state, { kind: 'start_battle', spec: spec({ ownerId: other.ownerId, heroId: other.helper.heroId, cell: 1 }) }, ctx)).toMatch(/đã mượn đủ/);
    expect(mustFail(r.state, { kind: 'start_battle', spec: spec({ ...pick, ownerId: 'mock:khac' }) }, ctx)).toMatch(/đã mượn đủ/);
    // Hôm sau lượt cũ hết hiệu lực: mượn lại là lượt mới, trừ lượt.
    expect(mustOk(r.state, { kind: 'start_battle', spec: spec(pick) }, makeCtx(NEXT, 3)).state.battle.session!.borrowed!.again).toBeUndefined();
    // Không mượn thì vẫn đánh được.
    mustOk(r.state, { kind: 'start_battle', spec: { mode: 'campaign', stage: STAGE } }, ctx);
    // Ngày mới mượn lại được.
    const again = mustOk(r.state, { kind: 'start_battle', spec: spec(pick) }, makeCtx(NEXT, 3));
    expect(again.state.friends!.borrowed).toBe(1);
  });

  it('battleInputFor đặt tướng mượn vào đúng ô, tướng ở ô đó rời sân; ô trống thì thêm khi đội chưa đủ', () => {
    const s = opened();
    const o = offer(s);
    const r = mustOk(s, { kind: 'start_battle', spec: spec({ ownerId: o.ownerId, heroId: o.helper.heroId, cell: 1 }) }, ctx);
    const left = battleInputFor(r.state, r.state.battle.session!, c).left.units;
    const at1 = left.filter(u => u.cell === 1);
    expect(at1).toHaveLength(1);
    expect(at1[0]).toMatchObject({ heroId: o.helper.heroId, level: o.unit.level, star: o.unit.star });
    expect(left.some(u => u.heroId === 'lu_bo')).toBe(false);
    expect(left).toHaveLength(s.lineups.campaign.length);
    // Đội 4 người, mượn vào ô trống.
    const four: PlayerState = { ...s, lineups: { ...s.lineups, campaign: s.lineups.campaign.filter(x => x.cell !== 1) } };
    const r4 = mustOk(four, { kind: 'start_battle', spec: spec({ ownerId: o.ownerId, heroId: o.helper.heroId, cell: 2 }) }, ctx);
    const left4 = battleInputFor(r4.state, r4.state.battle.session!, c).left.units;
    expect(left4).toHaveLength(5);
    expect(left4.find(u => u.cell === 2)!.heroId).toBe(o.helper.heroId);
  });

  it('từ chối: chưa mở, ải đã qua, ô sai, trùng tướng trong đội, đội đủ mà ô trống, tướng không có ở bạn giả', () => {
    const s = opened();
    const o = offer(s);
    const pick = { ownerId: o.ownerId, heroId: o.helper.heroId, cell: 1 };
    expect(mustFail(opened(UNLOCK - 1), { kind: 'start_battle', spec: { ...spec(pick), stage: UNLOCK } }, ctx)).toMatch(/Mượn tướng/);
    expect(mustFail(s, { kind: 'start_battle', spec: { ...spec(pick), stage: 5 } }, ctx)).toMatch(/ải đang kẹt/);
    expect(mustFail(s, { kind: 'start_battle', spec: spec({ ...pick, cell: 9 }) }, ctx)).toMatch(/không hợp lệ/);
    // Tướng mượn trùng tướng đang đứng ô khác.
    const dupTeam: PlayerState = { ...s, lineups: { ...s.lineups, campaign: [...s.lineups.campaign.filter(x => x.cell !== 0), { heroId: o.helper.heroId, cell: 0 }] } };
    const heroes = { ...dupTeam.heroes, [o.helper.heroId]: { ...s.heroes['lu_bo']!, star: 3 } };
    expect(mustFail({ ...dupTeam, heroes }, { kind: 'start_battle', spec: spec(pick) }, ctx)).toMatch(/trùng tướng/);
    expect(borrowError({ ...dupTeam, heroes }, STAGE, NOW, c, pick)).toMatch(/trùng tướng/);
    // Đội đủ 5, ô 2 trống.
    expect(mustFail(s, { kind: 'start_battle', spec: spec({ ...pick, cell: 2 }) }, ctx)).toMatch(/đủ 5 tướng/);
    expect(mustFail(s, { kind: 'start_battle', spec: spec({ ...pick, heroId: 'tao_thao_khong_co' }) }, ctx)).toMatch(/Không mượn được/);
    expect(mustFail(s, { kind: 'start_battle', spec: spec({ ...pick, ownerId: 'u_that' }) }, ctx)).toMatch(/Không mượn được/);
    expect(borrowError(s, STAGE, NOW, c)).toBe('');
  });

  it('server: lấy tướng đã chụp từ ext.friends.borrow; null, thiếu hay khác tướng thì "Không mượn được tướng này"', () => {
    const s = opened();
    const unit: UnitInput = { heroId: 'tao_thao', level: 55, star: 5, cell: 0, awakened: true };
    const b: BorrowedUnit = { ownerId: 'u_owner', heroId: 'tao_thao', cell: 0, ownerName: 'Chu_Tuong', unit };
    const pick = { ownerId: 'u_owner', heroId: 'tao_thao', cell: 4 };
    expect(mustFail(s, { kind: 'start_battle', spec: spec(pick) }, server({ borrow: null }))).toBe('Không mượn được tướng này');
    expect(mustFail(s, { kind: 'start_battle', spec: spec(pick) }, server({}))).toBe('Không mượn được tướng này');
    expect(mustFail(s, { kind: 'start_battle', spec: spec({ ...pick, heroId: 'chu_cuoi' }) }, server({ borrow: b }))).toBe('Không mượn được tướng này');
    // Server không đi nhánh bạn giả.
    const m = offer(s);
    expect(mustFail(s, { kind: 'start_battle', spec: spec({ ownerId: m.ownerId, heroId: m.helper.heroId, cell: 1 }) }, server({ borrow: null }))).toBe('Không mượn được tướng này');
    const r = mustOk(s, { kind: 'start_battle', spec: spec(pick) }, server({ borrow: b }));
    expect(r.state.battle.session!.borrowed).toEqual({ ...pick, ownerName: 'Chu_Tuong', unit: { ...unit, cell: 4 } });
    expect(r.result.meta).toMatchObject({ borrowOwner: 'u_owner', borrowHero: 'tao_thao', borrowOwnerName: 'Chu_Tuong' });
    expect(r.result.meta!['borrowMock']).toBeUndefined();
  });

  it('server chạy lại trận có tướng mượn ra đúng trận client đánh; tướng mượn không vào đội của state', () => {
    const s = opened();
    const unit: UnitInput = { heroId: 'tao_thao', level: 60, star: 6, cell: 0, awakened: true };
    const cx = server({ borrow: { ownerId: 'u_owner', heroId: 'tao_thao', cell: 0, ownerName: 'Chu_Tuong', unit } });
    const started = mustOk(s, { kind: 'start_battle', spec: spec({ ownerId: 'u_owner', heroId: 'tao_thao', cell: 4 }) }, cx);
    const session = started.state.battle.session!;
    // Client dựng trận từ state server trả (qua JSON như mạng).
    const clientState = migrate(JSON.parse(JSON.stringify(started.state)), NOW);
    expect(clientState.battle.session).toEqual(session);
    const log = simulateBattle(battleInputFor(clientState, clientState.battle.session!, c), c.sim);
    const r = run(started.state, { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: summaryOf(log) }, server({}, NOW + 60_000));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.result.meta!['rejected']).toBeUndefined();
    expect(r.result.meta!['win']).toBe(log.winner === 0);
    expect(r.state.lineups.campaign).toEqual(s.lineups.campaign);
    expect(r.state.heroes['tao_thao']).toEqual(s.heroes['tao_thao']);
    expect(r.state.battle.session).toBeNull();
    const left = battleInputFor(started.state, session, c).left.units;
    expect(left.find(u => u.cell === 4)).toMatchObject({ heroId: 'tao_thao', level: 60, star: 6, awakened: true });
  });
});

describe('migrate friends', () => {
  it('save cũ không có friends thì dựng rỗng, không đổi STATE_VERSION', () => {
    const raw = JSON.parse(JSON.stringify(opened())) as Record<string, unknown>;
    delete raw['friends'];
    const m = migrate(raw, NOW);
    expect(m.friends).toEqual({ helpers: [], day: '', sent: [], claimed: 0, inbox: [], borrowed: 0, borrowIn: 0, seen: [] });
    expect(m.v).toBe(base.v);
  });

  it('lọc dữ liệu hỏng: tướng trợ giúp chưa sở hữu hay trùng, lượt hộp sai, số âm', () => {
    const raw = JSON.parse(JSON.stringify(opened())) as Record<string, unknown>;
    raw['friends'] = {
      helpers: ['lu_bo', 'lu_bo', 'khong_co', 5], day: '2026-11-01', sent: ['a', 'a', 3], claimed: -4, borrowed: 2.7,
      inbox: [{ from: 'a', name: 'A', at: 5, kind: 'gift' }, { from: 'b', at: 'x', kind: 'gift' }, { from: 'c', name: 'C', at: 9, kind: 'la' }, null],
      seen: ['gift:a:5', 7]
    };
    const f = migrate(raw, NOW).friends!;
    expect(f).toEqual({
      helpers: ['lu_bo'], day: '2026-11-01', sent: ['a'], claimed: 0, inbox: [{ from: 'a', name: 'A', at: 5, kind: 'gift' }], borrowed: 2, borrowIn: 0,
      seen: ['gift:a:5']
    });
  });

  it('phiên trận giữ tướng mượn; spec có borrow mà tướng mượn hỏng thì bỏ phiên', () => {
    const s = opened();
    const o = mockBorrowOffers(s, NOW).find(x => !s.lineups.campaign.some(y => y.heroId === x.helper.heroId))!;
    const started = mustOk(s, { kind: 'start_battle', spec: { mode: 'campaign', stage: UNLOCK + 1, borrow: { ownerId: o.ownerId, heroId: o.helper.heroId, cell: 1 } } }, ctx).state;
    expect(migrate(JSON.parse(JSON.stringify(started)), NOW).battle.session).toEqual(started.battle.session);
    const raw = JSON.parse(JSON.stringify(started)) as { battle: { session: { borrowed: unknown } } };
    raw.battle.session.borrowed = { ownerId: 'x', heroId: 'khong_co', cell: 1, unit: {} };
    expect(migrate(raw, NOW).battle.session).toBeNull();
  });
});
