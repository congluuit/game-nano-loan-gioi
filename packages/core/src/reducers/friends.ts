// Bạn bè và mượn tướng (số liệu ở @nxt/data friends.ts, friends.json). Danh sách bạn,
// lời mời, thẻ người chơi ở server (D1); reducer chỉ giữ phần riêng của người chơi (state.friends) và đọc ctx.ext.friends.
//   - Đếm theo ngày: state.friends.day lệch ngày game lúc chạy lệnh thì sent, claimed, borrowed, borrowIn đọc như rỗng (onDay).
//     Tướng trợ giúp, hộp Tim, seen không theo ngày.
//   - Server hay offline: ctx.ext.friends có (kể cả {}) là server, hook prepare của api-friends phải luôn điền cho friend_heart_send
//     và start_battle có spec.borrow; thiếu là bản offline, chỉ nhận bạn giả `mock:` (mockFriends của @nxt/data).
//   - friend_set_helpers { heroIds }: tướng đã sở hữu, không trùng, tối đa helperSlots(thẻ tháng còn hạn); mảng rỗng là gỡ hết.
//     meta: helpers (id nối bằng dấu phẩy), slots.
//   - friend_heart_send { to }: mỗi người một lần mỗi ngày game. Server: to phải có trong ext.friends.friendIds. Offline: to là bạn
//     giả của save, bạn giả tặng lại ngay một Tim vào hộp (để tự thử nhận Tim). meta: to, day, at, name (tên người gửi để hook báo
//     người nhận bằng friend_heart_in), mock (offline), back (bạn giả đã tặng lại).
//   - friend_heart_claim: nhận hết Tim được mượn trong hộp và Tim quà tới khi đủ heart.receiveCap của ngày, phần thừa nằm lại hộp
//     (cũ nhận trước). Không có gì nhận được thì từ chối. meta: gift, borrow (số Tim mỗi loại), left (lượt còn trong hộp), cap.
//   - friend_heart_in (chỉ ctx.system): Tim tới hộp. Gọi lặp cùng heartKind, from, at thì bỏ qua (meta.dup). Hộp đầy (inboxMax) hay
//     Tim được mượn quá ownerHeartsCap của ngày thì bỏ lượt đó, vẫn ok (meta.dropped 'full' hay 'cap') để server không gửi lại.
//   - Mượn tướng (start_battle chiến dịch có spec.borrow, reducers/battle.ts gọi resolveBorrow): tính năng mở, borrow.modes có
//     'campaign', ải là ải kế tiếp chưa qua (ải đang kẹt, đánh lại ải cũ không mượn), còn lượt borrow.perDay, ô 0..8. Server lấy
//     tướng đã chụp ở ext.friends.borrow (null, thiếu, khác chủ hay khác tướng thì "Không mượn được tướng này"), offline lấy từ bạn
//     giả. Trùng tướng đang đứng ô khác trong đội thì từ chối; đội đủ MAX_ON_FIELD mà ô trống thì từ chối. Lượt trừ lúc mở trận.
//     battleInputFor dựng đội bằng borrowedCampaignTeam: tướng ở ô bị thay rời sân, tướng mượn vào ô, tướng khách cốt truyện xếp
//     sau. Tướng mượn chỉ sống trong phiên trận nên không vào lực chiến xếp hạng, không lên cấp, không có thưởng riêng.
//     Đánh lại giữ lượt mượn: lượt mượn chiến dịch ghi friends.lastBorrow (ngày, ải, chủ, tướng); mở lại đúng ải đó với
//     đúng chủ và tướng trong cùng ngày game thì không trừ lượt nữa (kể cả đã hết lượt), phiên ghi borrowed.again để server không
//     tặng thêm Tim cho chủ tướng.
import { friendsData, helperSlots, MOCK_FRIEND_PREFIX, mockFriends } from '@nxt/data';
import type { BorrowOffer, FriendsData, FriendsList, MockFriend, MockFriendBase } from '@nxt/data';
import { GRID_CELLS, hashSeed, MAX_ON_FIELD } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { freeBorrowFrom } from '../features/referral';
import { campaignGuests, teamInputOf } from '../heroInput';
import type { BorrowedUnit, BorrowPick, FriendsState, PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { monthlyActive } from './entitlements';
import { grant } from './items';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;
type HeartEntry = FriendsState['inbox'][number];

/** Số khóa friend_heart_in gần nhất giữ để chống gọi lặp. */
export const FRIEND_SEEN_MAX = 200;
/** Độ dài tối đa của playerId và tên nhận ở lệnh. */
const MAX_ID = 64;
const MAX_NAME = 32;

/** Số liệu bạn bè (live content chưa có khối friends nên đọc thẳng @nxt/data). */
const data = (): FriendsData => friendsData;

export function emptyFriends(): FriendsState {
  return { helpers: [], day: '', sent: [], claimed: 0, inbox: [], borrowed: 0, borrowIn: 0, seen: [] };
}

/** Nhánh bạn bè của state (thiếu là rỗng). */
export function friendsOf(state: PlayerState): FriendsState {
  return state.friends ?? emptyFriends();
}

/** Đếm theo ngày đưa về ngày day (lệch ngày thì rỗng). */
function onDay(f: FriendsState, day: string): FriendsState {
  return f.day === day ? f : { ...f, day, sent: [], claimed: 0, borrowed: 0, borrowIn: 0 };
}

const withFriends = (state: PlayerState, friends: FriendsState): PlayerState => ({ ...state, friends });

/** Cộng Tim từ việc khác của bạn bè (tưới cây hộ), chung mức nhận mỗi ngày với Tim quà. tim là số thật sự được cộng. */
export function gainHearts(state: PlayerState, qty: number, ctx: Ctx, d: FriendsData = data()): { state: PlayerState; tim: number } {
  const f = onDay(friendsOf(state), dayKey(ctx.now, ctx.content.economy.daily));
  const tim = Math.min(qty, Math.max(0, d.heart.receiveCap - f.claimed));
  const got = tim > 0 ? grant(state, [{ item: d.heart.item, qty: tim }], ctx) : undefined;
  return got?.ok ? { state: withFriends(got.state, { ...f, claimed: f.claimed + tim }), tim } : { state, tim: 0 };
}

/** Tướng trợ giúp đang hiệu lực: còn sở hữu, cắt theo số ô hiện tại (thẻ tháng hết hạn thì chỉ ô đầu). Hook server đọc để dựng thẻ. */
export function friendHelpers(state: PlayerState, now: number, d: FriendsData = data()): string[] {
  const slots = helperSlots(monthlyActive(state, now), d);
  return friendsOf(state).helpers.filter(id => !!state.heroes[id]).slice(0, slots);
}

/** Việc bạn bè trong ngày game của now, nhìn từ state (hàm thuần cho UI). */
export interface FriendsToday {
  day: string;
  unlocked: boolean;
  helpers: string[];
  slots: number;
  sent: string[];
  /** Tim quà đã nhận hôm nay và trần. */
  claimed: number;
  cap: number;
  /** Hộp Tim (cũ trước), số Tim nhận được ngay nếu bấm nhận bây giờ. */
  inbox: HeartEntry[];
  claimable: number;
  borrowed: number;
  /** Lượt mượn tướng còn hôm nay. */
  borrowLeft: number;
}

export function friendsToday(state: PlayerState, now: number, content: GameContent, d: FriendsData = data()): FriendsToday {
  const day = dayKey(now, content.economy.daily);
  const f = onDay(friendsOf(state), day);
  return {
    day, unlocked: isUnlocked(d.feature, state, content), helpers: friendHelpers(state, now, d), slots: helperSlots(monthlyActive(state, now), d),
    sent: f.sent, claimed: f.claimed, cap: d.heart.receiveCap, inbox: f.inbox, claimable: claimPlan(f, d).tim,
    borrowed: f.borrowed, borrowLeft: Math.max(0, d.borrow.perDay - f.borrowed)
  };
}

// Bạn giả offline

/** Số đo của save để dựng bạn giả: hạt giống theo createdAt, ải đã qua, cấp và sao trung bình đội chiến dịch. */
export function mockFriendBase(state: PlayerState, now: number): MockFriendBase {
  const own = state.lineups.campaign.map(s => state.heroes[s.heroId]).filter((h): h is NonNullable<typeof h> => !!h);
  const avg = (f: (h: (typeof own)[number]) => number) => (own.length ? own.reduce((a, h) => a + f(h), 0) / own.length : 1);
  return {
    seed: hashSeed('friends', state.profile.createdAt), stage: state.campaign.cleared,
    level: Math.round(avg(h => h.level)), star: Math.round(avg(h => h.star)), now
  };
}

/** Bạn giả của save lúc now (offline và ?mockfriends=1). Tên, tướng không đổi theo thời gian; cấp, sao bám đội người chơi. */
export function mockFriendsOf(state: PlayerState, now: number, d: FriendsData = data()): MockFriend[] {
  return mockFriends(mockFriendBase(state, now), d);
}

/** Danh sách bạn dạng GET /v1/friends cho bản offline: chỉ có bạn giả, sentToday theo state. */
export function mockFriendsList(state: PlayerState, now: number, content: GameContent, d: FriendsData = data()): FriendsList {
  const f = onDay(friendsOf(state), dayKey(now, content.economy.daily));
  const since = state.profile.createdAt;
  return {
    friends: mockFriendsOf(state, now, d).map(m => ({ ...m.card, since, sentToday: f.sent.includes(m.card.playerId) })),
    incoming: [], outgoing: [], blocked: [], me: { code: 'OFFLINE' }
  };
}

/** Tướng mượn được dạng GET /v1/friends/helpers cho bản offline (mọi tướng trợ giúp của bạn giả). */
export function mockBorrowOffers(state: PlayerState, now: number, d: FriendsData = data()): BorrowOffer[] {
  return mockFriendsOf(state, now, d).flatMap(m => m.offers);
}

const isMockId = (id: string) => id.startsWith(MOCK_FRIEND_PREFIX);
const cleanId = (x: unknown): string => (typeof x === 'string' && x.length > 0 && x.length <= MAX_ID ? x : '');

// Hộp Tim

const seenKey = (kind: string, from: string, at: number) => `${kind}:${from}:${at}`;

/** Thêm một lượt Tim vào hộp (đã đưa về ngày). dropped: full (hộp đầy), cap (Tim được mượn quá trần ngày), dup (gọi lặp). */
function heartIn(f: FriendsState, e: HeartEntry, d: FriendsData): { f: FriendsState; dropped?: 'full' | 'cap' | 'dup' } {
  const key = seenKey(e.kind, e.from, e.at);
  const seen = f.seen ?? [];
  if (seen.includes(key)) return { f, dropped: 'dup' };
  const nextSeen = [...seen, key].slice(-FRIEND_SEEN_MAX);
  const marked = { ...f, seen: nextSeen };
  if (e.kind === 'borrow' && (f.borrowIn ?? 0) + d.borrow.ownerHearts > d.borrow.ownerHeartsCap) return { f: marked, dropped: 'cap' };
  if (f.inbox.length >= d.heart.inboxMax) return { f: marked, dropped: 'full' };
  const borrowIn = (f.borrowIn ?? 0) + (e.kind === 'borrow' ? d.borrow.ownerHearts : 0);
  return { f: { ...marked, inbox: [...f.inbox, e], borrowIn } };
}

/** Phần nhận được ngay: mọi lượt được mượn, lượt quà cũ trước tới khi đủ trần ngày. */
function claimPlan(f: FriendsState, d: FriendsData): { take: boolean[]; gift: number; borrow: number; tim: number } {
  let room = Math.max(0, d.heart.receiveCap - f.claimed);
  let gift = 0;
  let borrow = 0;
  const take = f.inbox.map(e => {
    if (e.kind === 'borrow') { borrow += d.borrow.ownerHearts; return true; }
    if (room < d.heart.perFriend) return false;
    room -= d.heart.perFriend;
    gift += d.heart.perFriend;
    return true;
  });
  return { take, gift, borrow, tim: gift + borrow };
}

// Lệnh

export function friendSetHelpers(state: PlayerState, cmd: Cmd<'friend_set_helpers'>, ctx: Ctx): ApplyResult {
  const d = data();
  if (!isUnlocked(d.feature, state, ctx.content)) return fail(`Bạn bè ${unlockLabel(d.feature, ctx.content).toLowerCase()}`);
  if (!Array.isArray(cmd.heroIds)) return fail('heroIds phải là danh sách tướng');
  const slots = helperSlots(monthlyActive(state, ctx.now), d);
  if (cmd.heroIds.length > slots) return fail(`Chỉ đặt được ${slots} tướng trợ giúp`);
  const seen = new Set<string>();
  for (const id of cmd.heroIds) {
    if (typeof id !== 'string' || !state.heroes[id]) return fail(`Chưa có tướng ${String(id)}`);
    if (seen.has(id)) return fail('Tướng trợ giúp bị trùng');
    seen.add(id);
  }
  const helpers = [...cmd.heroIds];
  return ok(withFriends(state, { ...friendsOf(state), helpers }), { reward: [], cost: [], meta: { helpers: helpers.join(','), slots } });
}

export function friendHeartSend(state: PlayerState, cmd: Cmd<'friend_heart_send'>, ctx: Ctx): ApplyResult {
  const d = data();
  if (!isUnlocked(d.feature, state, ctx.content)) return fail(`Bạn bè ${unlockLabel(d.feature, ctx.content).toLowerCase()}`);
  const to = cleanId(cmd.to);
  if (!to) return fail('Người nhận không hợp lệ');
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  let f = onDay(friendsOf(state), day);
  if (f.sent.includes(to)) return fail('Hôm nay đã gửi Tim cho người này');
  if (f.sent.length >= d.maxFriends * 2) return fail('Hôm nay đã gửi quá nhiều Tim');
  const ext = ctx.ext?.friends;
  let mock: MockFriend | undefined;
  if (ext) {
    if (!(ext.friendIds ?? []).includes(to)) return fail('Người này không phải bạn');
  } else {
    mock = isMockId(to) ? mockFriendsOf(state, ctx.now, d).find(m => m.card.playerId === to) : undefined;
    if (!mock) return fail('Người này không phải bạn');
  }
  f = { ...f, sent: [...f.sent, to] };
  let back = false;
  if (mock) {
    // Bạn giả tặng lại ngay (bản offline tự thử được hộp Tim).
    const r = heartIn(f, { from: to, name: mock.card.name, at: ctx.now, kind: 'gift' }, d);
    f = r.f;
    back = !r.dropped;
  }
  return ok(withFriends(state, f), {
    reward: [], cost: [], meta: { to, day, at: ctx.now, name: state.profile.name, sent: f.sent.length, ...(mock ? { mock: true, back } : {}) }
  });
}

export function friendHeartClaim(state: PlayerState, _cmd: Cmd<'friend_heart_claim'>, ctx: Ctx): ApplyResult {
  const d = data();
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const f = onDay(friendsOf(state), day);
  if (f.inbox.length === 0) return fail('Hộp Tim trống');
  const plan = claimPlan(f, d);
  if (plan.tim <= 0) return fail(`Hôm nay đã nhận đủ ${d.heart.receiveCap} Tim, mai nhận tiếp`);
  const reward = [{ item: d.heart.item, qty: plan.tim }];
  const inbox = f.inbox.filter((_, i) => !plan.take[i]);
  const g = grant(withFriends(state, { ...f, inbox, claimed: f.claimed + plan.gift }), reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(g.state, { reward, cost: [], meta: { gift: plan.gift, borrow: plan.borrow, left: inbox.length, cap: d.heart.receiveCap } });
}

export function friendHeartIn(state: PlayerState, cmd: Cmd<'friend_heart_in'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh friend_heart_in chỉ server gửi');
  const from = cleanId(cmd.from);
  if (!from) return fail('Người gửi không hợp lệ');
  if (cmd.heartKind !== 'gift' && cmd.heartKind !== 'borrow') return fail(`Loại Tim không hợp lệ: ${String(cmd.heartKind)}`);
  if (!isInt(cmd.at) || cmd.at < 0) return fail('Thời điểm không hợp lệ');
  const name = typeof cmd.name === 'string' ? cmd.name.slice(0, MAX_NAME) : '';
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const r = heartIn(onDay(friendsOf(state), day), { from, name, at: cmd.at, kind: cmd.heartKind }, data());
  if (r.dropped === 'dup') return ok(state, { reward: [], cost: [], meta: { dup: true } });
  return ok(withFriends(state, r.f), {
    reward: [], cost: [], meta: { from, kind: cmd.heartKind, inbox: r.f.inbox.length, ...(r.dropped ? { dropped: r.dropped } : {}) }
  });
}

// Mượn tướng

/** spec.borrow đúng dạng, null là sai dạng. */
export function cleanBorrowPick(x: unknown): BorrowPick | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const ownerId = cleanId(o['ownerId']);
  const heroId = typeof o['heroId'] === 'string' ? o['heroId'] : '';
  const cell = o['cell'];
  if (!ownerId || !heroId || !isInt(cell) || cell < 0 || cell >= GRID_CELLS) return null;
  return { ownerId, heroId, cell };
}

/**
 * Lỗi khi chưa mượn được tướng ở ải chiến dịch stage (rỗng là được; chưa kiểm tướng của ai). UI gọi để ẩn hay khóa nút mượn.
 * pick có thì kiểm thêm ô và trùng tướng trong đội.
 */
export function borrowError(state: PlayerState, stage: number, now: number, content: GameContent, pick?: BorrowPick, d: FriendsData = data()): string {
  if (!isUnlocked(d.feature, state, content)) return `Mượn tướng ${unlockLabel(d.feature, content).toLowerCase()}`;
  if (!d.borrow.modes.includes('campaign')) return 'Chiến dịch không cho mượn tướng';
  if (stage !== state.campaign.cleared + 1) return 'Chỉ mượn tướng ở ải đang kẹt (ải kế tiếp chưa qua)';
  const f = onDay(friendsOf(state), dayKey(now, content.economy.daily));
  if (f.borrowed >= d.borrow.perDay && !(pick && (borrowAgain(state, stage, pick, now, content) || freeBorrowFrom(state, pick.ownerId, now)))) return `Hôm nay đã mượn đủ ${d.borrow.perDay} lần`;
  if (!pick) return '';
  if (!(isInt(pick.cell) && pick.cell >= 0 && pick.cell < GRID_CELLS)) return `Ô ${String(pick.cell)} không hợp lệ (0 đến ${GRID_CELLS - 1})`;
  const slots = state.lineups.campaign;
  if (slots.some(s => s.heroId === pick.heroId && s.cell !== pick.cell)) return 'Tướng mượn trùng tướng đang trong đội';
  const stay = slots.filter(s => s.cell !== pick.cell);
  if (stay.length + 1 > MAX_ON_FIELD) return `Đội đã đủ ${MAX_ON_FIELD} tướng, đặt tướng mượn vào ô đang có tướng`;
  return '';
}

/**
 * Chốt tướng mượn cho start_battle chiến dịch: kiểm borrowError, lấy chỉ số (server ext.friends.borrow, offline bạn giả), tăng
 * friends.borrowed. Trả state đã trừ lượt và BorrowedUnit để ghi vào phiên.
 */
/** Lượt mượn pick ở ải stage là đánh lại lượt mượn chiến dịch đã trừ hôm nay (cùng ngày game, ải, chủ, tướng). */
export function borrowAgain(state: PlayerState, stage: number, pick: BorrowPick, now: number, content: GameContent): boolean {
  const l = friendsOf(state).lastBorrow;
  return !!l && l.day === dayKey(now, content.economy.daily) && l.stage === stage && l.ownerId === pick.ownerId && l.heroId === pick.heroId;
}

export function resolveBorrow(
  state: PlayerState, stage: number, pick: BorrowPick, ctx: Ctx
): { ok: true; state: PlayerState; borrowed: BorrowedUnit } | { ok: false; error: string } {
  const d = data();
  const err = borrowError(state, stage, ctx.now, ctx.content, pick, d);
  if (err) return { ok: false, error: err };
  const ext = ctx.ext?.friends;
  let ownerName: string;
  let unit: UnitInput;
  if (ext) {
    const b = ext.borrow;
    if (!b || b.ownerId !== pick.ownerId || b.heroId !== pick.heroId || b.unit?.heroId !== pick.heroId) {
      return { ok: false, error: 'Không mượn được tướng này' };
    }
    ownerName = b.ownerName;
    unit = b.unit;
  } else {
    const offer = isMockId(pick.ownerId)
      ? mockBorrowOffers(state, ctx.now, d).find(o => o.ownerId === pick.ownerId && o.helper.heroId === pick.heroId)
      : undefined;
    if (!offer) return { ok: false, error: 'Không mượn được tướng này' };
    ownerName = offer.ownerName;
    unit = offer.unit;
  }
  if (!ctx.content.sim.heroes[pick.heroId]) return { ok: false, error: 'Không mượn được tướng này' };
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  const f = onDay(friendsOf(state), day);
  const again = borrowAgain(state, stage, pick, ctx.now, ctx.content);
  const borrowed: BorrowedUnit = { ownerId: pick.ownerId, heroId: pick.heroId, cell: pick.cell, ownerName, unit: { ...unit, cell: pick.cell }, ...(again ? { again: true } : {}) };
  if (again) return { ok: true, state, borrowed };
  const lastBorrow = { day, stage, ownerId: pick.ownerId, heroId: pick.heroId };
  // Tướng của người giới thiệu không tốn lượt trong tuần đầu.
  const cost = freeBorrowFrom(state, pick.ownerId, ctx.now) ? 0 : 1;
  return { ok: true, state: withFriends(state, { ...f, borrowed: f.borrowed + cost, lastBorrow }), borrowed };
}

/**
 * Đội chiến dịch có tướng mượn (battleInputFor): tướng ở ô borrowed.cell rời sân, tướng mượn vào ô đó, khách cốt truyện xếp như
 * khi tướng mượn là người trong đội. Tướng mượn trùng tướng đang ở ô khác thì ném lỗi (đội đổi sau lúc mở trận).
 */
export function borrowedCampaignTeam(state: PlayerState, stage: number, borrowed: BorrowedUnit, content: GameContent): UnitInput[] {
  const slots = state.lineups.campaign;
  if (slots.some(s => s.heroId === borrowed.heroId && s.cell !== borrowed.cell)) throw new Error('Tướng mượn trùng tướng đang trong đội');
  const stay = slots.filter(s => s.cell !== borrowed.cell);
  const withBorrow = { ...state, lineups: { ...state.lineups, campaign: [...stay, { heroId: borrowed.heroId, cell: borrowed.cell }] } };
  return [
    ...teamInputOf(state, stay, content),
    { ...borrowed.unit, heroId: borrowed.heroId, cell: borrowed.cell },
    ...campaignGuests(withBorrow, stage, content)
  ];
}
