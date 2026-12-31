// Bạn bè và mượn tướng. Số liệu ở friends.json (lý do số ở $comment); logic Tim, tướng trợ
// giúp, mượn tướng ở @nxt/core reducers/friends.ts; danh sách bạn, lời mời, tìm, gợi ý ở server (apps/api routes/friends.ts, D1).
// Quy ước:
//   - Danh sách tối đa maxFriends bạn; lời mời hết hạn sau inviteDays ngày; gợi ý suggest người cùng tầm ải online trong
//     onlineDays ngày.
//   - Tim: mỗi ngày game gửi heart.perFriend Tim cho mỗi bạn; nhận vào hộp (tối đa heart.inboxMax lượt), bấm nhận Tim quà tối đa
//     heart.receiveCap mỗi ngày, phần thừa nằm lại hộp.
//   - Tướng trợ giúp: helper.slots ô (thẻ tháng helper.slotsMonthly). Người khác mượn từ bạn hay người lạ gợi ý, chỉ số chụp
//     lúc mượn, dùng ở borrow.modes, borrow.perDay lần mỗi ngày; chủ tướng nhận borrow.ownerHearts Tim mỗi lần được mượn, tối đa
//     borrow.ownerHeartsCap Tim mỗi ngày (không tính vào trần receiveCap).
//   - Mã người chơi: 8 ký tự in hoa không nhầm lẫn (bỏ 0, O, 1, I), server cấp, hiện ở hồ sơ, dùng để tìm.
//   - Bạn giả (mockFriends): playerId `mock:<n>`, sinh tất định theo hạt giống của save cho bản offline và cờ ?mockfriends=1.
//     Mọi lượt quay của Rng (số bạn, tên, ải lệch, tướng, độ lệch cấp và sao) không phụ thuộc tiến độ, nên tên và tướng của bạn
//     giả giữ nguyên suốt save (trừ khi sang tuần game có tướng hẹn giờ mới vào hồ trợ giúp); cấp, sao, lực chiến bám theo đội
//     của người chơi lúc gọi.
import { hashSeed, Rng, teamPower } from '@nxt/sim';
import type { Rarity, UnitInput } from '@nxt/sim';
import { botNames } from './arena';
import { botHeroReady, gameWeekStartAt } from './arena_bots';
import { gacha } from './banners';
import { content, heroes, heroOrder } from './content';
import type { ItemId } from './items';
import { progression } from './progression';
import { MAX_STAGE } from './stages';
import type { FeatureId } from './unlocks';
import friendsJson from './friends.json';

export interface FriendsMockDef {
  /** Số bạn giả từ min tới max (gồm hai đầu). */
  min: number;
  max: number;
  /** Bậc tướng trợ giúp của bạn giả; ssrChance là tỷ lệ chọn SSR khi có cả SR và SSR. */
  rarities: Rarity[];
  ssrChance: number;
  /** Tỷ lệ bạn giả có thẻ tháng (helper.slotsMonthly tướng trợ giúp). */
  monthly: number;
  /** Độ lệch [thấp, cao] (số nguyên, gồm hai đầu) so với cấp, sao trung bình đội chiến dịch và ải đã qua của người chơi. */
  levelSpread: [number, number];
  starSpread: [number, number];
  stageSpread: [number, number];
  /** Lần cuối online lùi ngẫu nhiên tới ngần này giờ. */
  lastSeenHours: number;
}

export interface FriendsData {
  feature: FeatureId;
  maxFriends: number;
  inviteDays: number;
  suggest: number;
  onlineDays: number;
  heart: { item: ItemId; perFriend: number; receiveCap: number; inboxMax: number };
  helper: { slots: number; slotsMonthly: number };
  borrow: { perDay: number; modes: string[]; ownerHearts: number; ownerHeartsCap: number };
  /** Id cửa hàng Tiệm Tình Bạn (shops.json). */
  shop: string;
  mock: FriendsMockDef;
}

export const friendsData = friendsJson as unknown as FriendsData;

/** Tướng trợ giúp người khác thấy: chỉ số đã tính sẵn để mượn (UnitInput), cấp, sao, lực chiến một mình. */
export interface FriendHelper {
  heroId: string;
  level: number;
  star: number;
  power: number;
}

/** Thẻ người chơi ở danh sách bạn, tìm, gợi ý (server dựng từ bảng player_card ở D1). */
export interface FriendCard {
  playerId: string;
  /** Mã người chơi (xem đầu file). */
  code: string;
  name: string;
  avatar?: string;
  frame?: string;
  /** Lực chiến đội chiến dịch, ải cao nhất đã qua. */
  power: number;
  stage: number;
  /** Lần cuối chạy lệnh (ms). */
  lastSeen: number;
  guild?: string;
  /** Id cờ hiệu, câu chào đang dùng (profile.json). */
  flag?: string;
  greeting?: string;
  helpers: FriendHelper[];
}

/** Trả lời GET /v1/friends. */
export interface FriendsList {
  friends: Array<FriendCard & { since: number; sentToday: boolean }>;
  incoming: Array<FriendCard & { at: number }>;
  outgoing: Array<FriendCard & { at: number }>;
  blocked: FriendCard[];
  /** Mã của chính mình. */
  me: { code: string };
}

/** Một tướng có thể mượn (GET /v1/friends/helpers): của bạn hay người lạ gợi ý, kèm chỉ số đã chụp. */
export interface BorrowOffer {
  ownerId: string;
  ownerName: string;
  friend: boolean;
  helper: FriendHelper;
  unit: UnitInput;
}

/** Số ô tướng trợ giúp theo có thẻ tháng hay không. */
export function helperSlots(monthly: boolean, d: FriendsData = friendsData): number {
  return monthly ? d.helper.slotsMonthly : d.helper.slots;
}

/** Bạn giả cho bản offline và cờ ?mockfriends=1 (playerId bắt đầu bằng 'mock:'). */
export const MOCK_FRIEND_PREFIX = 'mock:';

/** Số đo người chơi để dựng bạn giả (core mockFriendBase dựng từ state). */
export interface MockFriendBase {
  /** Hạt giống của save (core: hashSeed theo profile.createdAt). */
  seed: number;
  /** Ải đã qua. */
  stage: number;
  /** Cấp, sao trung bình đội chiến dịch (làm tròn). */
  level: number;
  star: number;
  /** Giờ hiện tại (ms): lastSeen và tuần game của hồ tướng trợ giúp (tướng hẹn giờ vào từ tuần sau tuần ra mắt). */
  now: number;
}

/** Một bạn giả: thẻ như server trả và các tướng mượn được (cùng thứ tự helpers của thẻ). */
export interface MockFriend {
  card: FriendCard;
  offers: BorrowOffer[];
}

const HOUR_MS = 60 * 60 * 1000;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
/** Số nguyên ngẫu nhiên trong [a, b] gồm hai đầu. */
const between = (rng: Rng, [a, b]: readonly [number, number]) => a + rng.int(b - a + 1);

/**
 * Tướng gacha bậc rarity có thể làm tướng trợ giúp của bạn giả (bỏ quái và tướng chỉ có ở banner giới hạn). Tướng hẹn giờ vào từ tuần
 * game sau tuần ra mắt (botHeroReady với đầu tuần game chứa now, như đội bot Đấu trường; loại vĩnh viễn). Không có now
 * (kiểm dữ liệu) là hồ không có tướng hẹn giờ nào.
 */
function helperPool(rarity: Rarity, now?: number): string[] {
  const limited = new Set(gacha.limitedOnly);
  const week = now === undefined ? undefined : gameWeekStartAt(now);
  return heroOrder.filter(id => heroes[id]?.rarity === rarity && !heroes[id]?.monster && !limited.has(id) && botHeroReady(id, week));
}

/** Tên bạn giả không trùng trong danh sách (như botName của Đấu trường). */
function mockName(rng: Rng, taken: Set<string>): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const n = botNames.names[rng.int(botNames.names.length)]!;
    out = n.suffix ? `${n.name}_${1000 + rng.int(9000)}` : n.name;
    if (!taken.has(out)) break;
  }
  while (taken.has(out)) out = `${out.replace(/_\d+$/, '')}_${1000 + rng.int(9000)}`;
  taken.add(out);
  return out;
}

/** UnitInput của tướng trợ giúp bạn giả: cấp, sao bám đội người chơi cộng độ lệch đã quay, kẹp theo bậc và trần cấp của sao. */
export function mockHelperUnit(heroId: string, base: Pick<MockFriendBase, 'level' | 'star'>, dLevel: number, dStar: number): UnitInput {
  const rarity = heroes[heroId]?.rarity ?? 'SR';
  const star = clamp(Math.round(base.star) + dStar, progression.starStart[rarity], progression.starMax[rarity]);
  const cap = progression.levelCapByStar[star] ?? progression.levelCapByStar[progression.levelCapByStar.length - 1]!;
  const level = clamp(Math.round(base.level) + dLevel, 1, cap);
  const awakened = star >= progression.awaken.star;
  return { heroId, level, star, cell: 0, ...(awakened ? { awakened: true } : {}) };
}

/**
 * Bạn giả tất định theo base.seed: d.mock.min tới d.mock.max bạn `mock:1`, `mock:2`... Thẻ có lực chiến khoảng 5 lần tướng trợ giúp
 * mạnh nhất, ải lệch stageSpread, lastSeen lùi tới lastSeenHours giờ. Mỗi bạn 1 tướng trợ giúp (thẻ tháng 2), không trùng nhau trong
 * một bạn; offers giữ UnitInput để mượn (cell 0, core đặt ô lúc mở trận).
 */
export function mockFriends(base: MockFriendBase, d: FriendsData = friendsData): MockFriend[] {
  const m = d.mock;
  const rng = new Rng(hashSeed('mockfriends', base.seed >>> 0));
  const count = m.min + rng.int(m.max - m.min + 1);
  const taken = new Set<string>();
  const pools = new Map<Rarity, string[]>(m.rarities.map(r => [r, helperPool(r, base.now)]));
  const out: MockFriend[] = [];
  for (let i = 1; i <= count; i++) {
    const playerId = `${MOCK_FRIEND_PREFIX}${i}`;
    const name = mockName(rng, taken);
    const stage = clamp(Math.max(0, base.stage) + between(rng, m.stageSpread), 1, MAX_STAGE);
    const recent = rng.int(Math.max(1, m.lastSeenHours * 60)) * 60_000;
    // Bạn thứ hai luôn vắng 9 ngày để thử nút Gọi đi làm.
    const seenAgo = i === 2 ? 9 * 86_400_000 : recent;
    const monthly = rng.chance(m.monthly);
    const slots = helperSlots(monthly, d);
    const powerMult = 4.6 + rng.next() * 0.8;
    const offers: BorrowOffer[] = [];
    const used = new Set<string>();
    for (let k = 0; k < slots; k++) {
      const ssr = m.rarities.includes('SSR') && (m.rarities.length === 1 || rng.chance(m.ssrChance));
      const rarity: Rarity = ssr ? 'SSR' : m.rarities.find(r => r !== 'SSR') ?? m.rarities[0]!;
      const pool = (pools.get(rarity) ?? []).filter(id => !used.has(id));
      const dLevel = between(rng, m.levelSpread);
      const dStar = between(rng, m.starSpread);
      if (pool.length === 0) continue;
      const heroId = pool[rng.int(pool.length)]!;
      used.add(heroId);
      const unit = mockHelperUnit(heroId, base, dLevel, dStar);
      const helper: FriendHelper = { heroId, level: unit.level, star: unit.star ?? 1, power: Math.round(teamPower([unit], content)) };
      offers.push({ ownerId: playerId, ownerName: name, friend: true, helper, unit });
    }
    const top = Math.max(0, ...offers.map(o => o.helper.power));
    const card: FriendCard = {
      playerId, code: `MOCK${String(i).padStart(4, '0')}`, name, avatar: offers[0]?.helper.heroId,
      power: Math.round(top * powerMult), stage, lastSeen: base.now - seenAgo, helpers: offers.map(o => o.helper)
    };
    out.push({ card, offers });
  }
  return out;
}

export function validateFriends(
  d: FriendsData, itemIds: ReadonlySet<string>, features: ReadonlySet<string>, shopIds?: ReadonlySet<string>
): string[] {
  const errs: string[] = [];
  if (!features.has(d.feature)) errs.push(`tính năng ${d.feature} không có trong unlocks.json`);
  if (!itemIds.has(d.heart.item)) errs.push(`vật phẩm Tim ${d.heart.item} không có`);
  if (shopIds && !shopIds.has(d.shop)) errs.push(`cửa hàng ${d.shop} không có trong shops.json`);
  for (const [k, v] of Object.entries({ maxFriends: d.maxFriends, inviteDays: d.inviteDays, suggest: d.suggest, onlineDays: d.onlineDays })) {
    if (!(Number.isInteger(v) && v > 0)) errs.push(`${k} phải nguyên dương`);
  }
  const h = d.heart;
  if (!(Number.isInteger(h.perFriend) && h.perFriend > 0 && Number.isInteger(h.receiveCap) && h.receiveCap > 0)) errs.push('heart không hợp lệ');
  if (!(Number.isInteger(h.inboxMax) && h.inboxMax >= h.receiveCap)) errs.push('heart.inboxMax phải nguyên và không dưới receiveCap');
  if (!(d.helper.slots >= 1 && d.helper.slotsMonthly >= d.helper.slots)) errs.push('helper không hợp lệ');
  const b = d.borrow;
  if (!(b.perDay >= 1 && b.ownerHearts >= 0 && b.modes.length > 0)) errs.push('borrow không hợp lệ');
  if (!(Number.isInteger(b.ownerHeartsCap) && b.ownerHeartsCap >= b.ownerHearts)) errs.push('borrow.ownerHeartsCap phải nguyên và không dưới ownerHearts');
  const m = d.mock;
  if (!(Number.isInteger(m.min) && m.min >= 1 && Number.isInteger(m.max) && m.max >= m.min && m.max <= d.maxFriends)) errs.push('mock.min, mock.max không hợp lệ');
  if (m.rarities.length === 0 || m.rarities.some(r => helperPool(r).length < d.helper.slotsMonthly)) errs.push('mock.rarities thiếu tướng');
  for (const k of ['levelSpread', 'starSpread', 'stageSpread'] as const) {
    const [a, z] = m[k];
    if (!(Number.isInteger(a) && Number.isInteger(z) && a <= z)) errs.push(`mock.${k} phải là [thấp, cao] nguyên`);
  }
  if (!(m.ssrChance >= 0 && m.ssrChance <= 1 && m.monthly >= 0 && m.monthly <= 1 && m.lastSeenHours > 0)) errs.push('mock tỷ lệ không hợp lệ');
  return errs;
}
