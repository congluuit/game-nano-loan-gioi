// Dữ liệu Bạn bè: friends.json hợp lệ, bạn giả tất định theo save và bám tiến độ, Tiệm Tình Bạn cân
// với thu nhập Tim của người đều 30 bạn (lý do số ở $comment của friends.json và khối tinh_ban trong shops.json).
import { describe, expect, it } from 'vitest';
import {
  expeditionData, friendsData, gacha, heroes, helperSlots, itemOrder, MOCK_FRIEND_PREFIX, mockFriends, progression, shopById, shopData, shopTextOf,
  unlockData, validateFriends
} from '../src';
import type { FriendsData, MockFriendBase } from '../src';

const items = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const shops = new Set(shopData.shops.map(s => s.id));
const check = (d: FriendsData) => validateFriends(d, items, features, shops);
const d = friendsData;
const NOW = Date.UTC(2026, 10, 5, 3, 0, 0);
const base = (o: Partial<MockFriendBase> = {}): MockFriendBase => ({ seed: 12345, stage: 60, level: 40, star: 4, now: NOW, ...o });

describe('friends.json', () => {
  it('hợp lệ, số chốt theo thiết kế (30 bạn, nhận 30 Tim, 1 ô trợ giúp, thẻ tháng 2, mượn 1 lần mỗi ngày)', () => {
    expect(check(d)).toEqual([]);
    expect([d.maxFriends, d.heart.receiveCap, d.helper.slots, d.helper.slotsMonthly, d.borrow.perDay]).toEqual([30, 30, 1, 2, 1]);
    expect(helperSlots(false)).toBe(1);
    expect(helperSlots(true)).toBe(2);
    expect(d.borrow.modes).toContain('campaign');
  });

  it('bắt lỗi: vật phẩm Tim lạ, cửa hàng lạ, hộp nhỏ hơn trần nhận, mock lệch ngược', () => {
    expect(check({ ...d, heart: { ...d.heart, item: 'khong_co' } }).length).toBeGreaterThan(0);
    expect(check({ ...d, shop: 'khong_co' }).some(e => e.includes('khong_co'))).toBe(true);
    expect(check({ ...d, heart: { ...d.heart, inboxMax: 10 } }).some(e => e.includes('inboxMax'))).toBe(true);
    expect(check({ ...d, mock: { ...d.mock, levelSpread: [5, -3] } }).some(e => e.includes('levelSpread'))).toBe(true);
    expect(check({ ...d, mock: { ...d.mock, max: 40 } }).some(e => e.includes('mock.min'))).toBe(true);
  });
});

describe('bạn giả offline (mockFriends)', () => {
  it('5 đến 8 bạn mock:<n>, tên không trùng, mỗi bạn 1 hay 2 tướng trợ giúp không trùng, có unit để mượn', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const list = mockFriends(base({ seed }));
      expect(list.length).toBeGreaterThanOrEqual(d.mock.min);
      expect(list.length).toBeLessThanOrEqual(d.mock.max);
      expect(new Set(list.map(m => m.card.name)).size).toBe(list.length);
      list.forEach((m, i) => {
        expect(m.card.playerId).toBe(`${MOCK_FRIEND_PREFIX}${i + 1}`);
        expect(m.offers.length).toBeGreaterThanOrEqual(1);
        expect(m.offers.length).toBeLessThanOrEqual(d.helper.slotsMonthly);
        expect(new Set(m.offers.map(o => o.helper.heroId)).size).toBe(m.offers.length);
        expect(m.card.helpers).toEqual(m.offers.map(o => o.helper));
        for (const o of m.offers) {
          const h = heroes[o.helper.heroId]!;
          expect(d.mock.rarities).toContain(h.rarity);
          expect(gacha.limitedOnly).not.toContain(o.helper.heroId);
          expect(o.ownerId).toBe(m.card.playerId);
          expect(o.ownerName).toBe(m.card.name);
          expect(o.unit.heroId).toBe(o.helper.heroId);
          expect(o.helper.power).toBeGreaterThan(0);
          expect(o.unit.star!).toBeGreaterThanOrEqual(progression.starStart[h.rarity]);
          expect(o.unit.star!).toBeLessThanOrEqual(progression.starMax[h.rarity]);
          expect(o.unit.level).toBeLessThanOrEqual(progression.levelCapByStar[o.unit.star!]!);
        }
        expect(m.card.lastSeen).toBeLessThanOrEqual(NOW);
        expect(m.card.power).toBeGreaterThan(0);
      });
    }
  });

  it('tất định theo seed; tên, tướng giữ nguyên khi người chơi mạnh lên, cấp và lực chiến tăng theo', () => {
    expect(mockFriends(base())).toEqual(mockFriends(base()));
    expect(mockFriends(base({ seed: 1 })).map(m => m.card.name)).not.toEqual(mockFriends(base({ seed: 2 })).map(m => m.card.name));
    const early = mockFriends(base({ stage: 30, level: 25, star: 3 }));
    const late = mockFriends(base({ stage: 210, level: 120, star: 7 }));
    expect(late.map(m => m.card.name)).toEqual(early.map(m => m.card.name));
    expect(late.map(m => m.offers.map(o => o.helper.heroId))).toEqual(early.map(m => m.offers.map(o => o.helper.heroId)));
    const sum = (l: typeof early) => l.reduce((a, m) => a + m.offers.reduce((b, o) => b + o.helper.power, 0), 0);
    expect(sum(late)).toBeGreaterThan(sum(early) * 2);
    for (const m of early) expect(m.offers.every(o => Math.abs(o.unit.level - 25) <= 5)).toBe(true);
  });
});

describe('Tiệm Tình Bạn (tinh_ban)', () => {
  const shop = shopById[d.shop]!;

  it('có cửa hàng, có chữ, mở cùng tính năng bạn bè, làm mới tuần, mọi món bằng Tim có giới hạn', () => {
    expect(shop).toBeDefined();
    expect(shopTextOf(shop.id).name).toBe('Tiệm Tình Bạn');
    expect(shop.feature).toBe(d.feature);
    expect(shop.refresh.kind).toBe('weekly');
    for (const g of shop.pool) {
      expect(g.price.item, g.id).toBe(d.heart.item);
      expect(g.limit, g.id).toBeGreaterThan(0);
    }
    const sold = new Set(shop.pool.map(g => g.item));
    for (const it of ['phu_thuong', 'manh_r', 'manh_sr', expeditionData.rush.item]) expect(sold.has(it), it).toBe(true);
  });

  it('người đều 30 bạn (30 Tim quà mỗi ngày, được mượn 3 lần mỗi ngày) tiêu sạch tiệm trong khoảng 2 tuần thu nhập', () => {
    const weekly = 7 * (d.maxFriends * d.heart.perFriend + 3 * d.borrow.ownerHearts);
    const full = shop.pool.reduce((s, g) => s + g.price.qty * g.limit, 0);
    const ratio = full / weekly;
    const msg = `mua sạch ${full} Tim, thu nhập ${weekly} Tim mỗi tuần, tỷ lệ ${ratio.toFixed(2)}`;
    expect(ratio, msg).toBeGreaterThanOrEqual(1.6);
    expect(ratio, msg).toBeLessThanOrEqual(2.4);
    // Người nhận đủ trần mỗi ngày không vượt trần nhận vì trần đúng bằng số bạn tối đa.
    expect(d.heart.receiveCap).toBe(d.maxFriends * d.heart.perFriend);
    // Phù thường ở Tiệm Tình Bạn đủ cả tuần chỉ tốn chưa tới một tuần Tim, để người ít bạn vẫn có món chính.
    const phu = shop.pool.find(g => g.item === 'phu_thuong')!;
    expect(phu.price.qty * phu.limit).toBeLessThan(weekly);
  });
});
