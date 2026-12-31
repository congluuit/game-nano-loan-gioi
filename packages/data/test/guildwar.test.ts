// Dữ liệu Bang chiến: guildwar.json hợp lệ, lịch tuần và giờ chuyển giai đoạn, mùa, sao, thưởng lượt
// (chỉ phần sao tăng thêm), thưởng tuần, điểm mùa, cân Tiệm Bang Chiến so với thu nhập Huy Chương (lý do số ở $comment), tên bang ảo.
import { describe, expect, it } from 'vitest';
import {
  economy, guildWarAt, guildWarAttackReward, guildWarData, guildWarDayOf, guildWarDayStart, guildWarMaxStars, guildWarNextAt,
  guildWarPhantomNames, guildWarPhaseOf, guildWarPoints, guildWarStars, guildWarWeekOfSeason, guildWarWeekReward, itemOrder, shopById, shopData,
  unlockData, validateGuildWar
} from '../src';
import type { GuildWarData, Reward } from '../src';

const items = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const shops = new Set(shopData.shops.map(s => s.id));
const check = (d: GuildWarData) => validateGuildWar(d, items, features, shops);
const d = guildWarData;
const CUR = d.currency;
const qtyOf = (r: Reward, item: string) => r.filter(x => x.item === item).reduce((s, x) => s + x.qty, 0);
const HOUR = 3600000;
/** Mốc ms của giờ Việt Nam (UTC+7) ngày day, giờ h, phút m. */
const vn = (day: string, h: number, m = 0) => Date.parse(`${day}T00:00:00Z`) + (h - 7) * HOUR + m * 60000;

describe('guildwar.json', () => {
  it('hợp lệ', () => {
    expect(check(d)).toEqual([]);
  });

  it('bắt lỗi: lịch thiếu ngày, epoch không phải thứ Hai, bảng sao không giảm, shop lạ, điểm ngược', () => {
    expect(check({ ...d, schedule: { ...d.schedule, rest: [] } }).some(e => e.includes('7 ngày'))).toBe(true);
    expect(check({ ...d, epoch: '2026-11-03' }).some(e => e.includes('thứ Hai'))).toBe(true);
    expect(check({ ...d, stars: [{ alive: 2, stars: 2 }, { alive: 3, stars: 3 }] }).some(e => e.includes('giảm dần'))).toBe(true);
    expect(check({ ...d, shop: 'khong_co' }).some(e => e.includes('shop'))).toBe(true);
    expect(check({ ...d, points: { win: 10, lose: 20, perStar: 1 } }).some(e => e.includes('points'))).toBe(true);
    expect(check({ ...d, attackReward: { ...d.attackReward, lose: [{ item: 'khong_co', qty: 1 }] } }).some(e => e.includes('khong_co'))).toBe(true);
  });

  it('tính năng mở ở ải 80, tiền chỉ dùng ở Tiệm Bang Chiến', () => {
    expect(unlockData.features.find(f => f.id === d.feature)!.stage).toBe(80);
    const users = shopData.shops.filter(s => s.pool.some(g => g.price.item === CUR)).map(s => s.id);
    expect(users).toEqual([d.shop]);
  });
});

describe('lịch tuần', () => {
  it('thứ Hai ghi danh, thứ Ba tới thứ Sáu đánh, thứ Bảy công bố, Chủ Nhật nghỉ; khóa tuần là thứ Hai', () => {
    // 2026-11-09 là thứ Hai.
    const want = ['register', 'battle', 'battle', 'battle', 'battle', 'result', 'rest'];
    for (let k = 0; k < 7; k++) {
      const day = new Date(Date.UTC(2026, 10, 9 + k)).toISOString().slice(0, 10);
      const p = guildWarPhaseOf(day);
      expect(p.phase, day).toBe(want[k]);
      expect(p.week, day).toBe('2026-11-09');
    }
    expect(guildWarPhaseOf('2026-11-16').week).toBe('2026-11-16');
  });

  it('mùa 4 tuần từ epoch, trùng mốc mùa nội dung; trước epoch là mùa 1; ngày sai dạng không ném lỗi', () => {
    expect(guildWarPhaseOf(d.epoch).season).toBe(1);
    expect(guildWarPhaseOf('2026-11-29').season).toBe(1);
    expect(guildWarPhaseOf('2026-11-30').season).toBe(2);
    expect(guildWarPhaseOf('2026-12-28').season).toBe(3);
    expect(guildWarPhaseOf('2026-10-01').season).toBe(1);
    expect(guildWarPhaseOf('rác').phase).toBe('register');
    expect(guildWarWeekOfSeason('2026-11-02')).toBe(1);
    expect(guildWarWeekOfSeason('2026-11-23')).toBe(4);
    expect(guildWarWeekOfSeason('2026-11-30')).toBe(1);
    // Mùa nội dung 56 ngày (season.json) chứa đúng hai mùa Bang chiến.
    expect(d.seasonWeeks * 7 * 2).toBe(56);
  });

  it('ngày game đổi lúc 05:00 giờ Việt Nam', () => {
    expect(economy.daily).toEqual({ resetHour: 5, utcOffsetHours: 7 });
    expect(guildWarDayOf(vn('2026-11-10', 4, 59))).toBe('2026-11-09');
    expect(guildWarDayOf(vn('2026-11-10', 5, 0))).toBe('2026-11-10');
    expect(guildWarDayStart('2026-11-10')).toBe(vn('2026-11-10', 5));
  });

  it('giai đoạn chuyển đúng lúc đổi ngày game, nextAt là mốc giai đoạn kế', () => {
    // Thứ Hai 04:59 sáng còn là Chủ Nhật nghỉ, giai đoạn kế là ghi danh lúc 05:00.
    const a = guildWarAt(vn('2026-11-09', 4, 59));
    expect([a.day, a.phase, a.next]).toEqual(['2026-11-08', 'rest', 'register']);
    expect(a.nextAt).toBe(vn('2026-11-09', 5));
    // Thứ Hai 05:00: ghi danh tới thứ Ba 05:00.
    const b = guildWarAt(vn('2026-11-09', 5));
    expect([b.phase, b.next, b.week]).toEqual(['register', 'battle', '2026-11-09']);
    expect(b.nextAt).toBe(vn('2026-11-10', 5));
    // Thứ Ba tới thứ Sáu đánh, giai đoạn kế là thứ Bảy 05:00.
    for (const day of ['2026-11-10', '2026-11-12', '2026-11-13']) {
      expect(guildWarAt(vn(day, 12)).phase).toBe('battle');
      expect(guildWarNextAt(vn(day, 12))).toBe(vn('2026-11-14', 5));
    }
    // Thứ Bảy 04:59 sáng vẫn đánh (đêm thứ Sáu).
    expect(guildWarAt(vn('2026-11-14', 4, 59)).phase).toBe('battle');
    expect(guildWarAt(vn('2026-11-14', 5)).phase).toBe('result');
    expect(guildWarNextAt(vn('2026-11-14', 23))).toBe(vn('2026-11-15', 5));
    expect(guildWarNextAt(vn('2026-11-15', 23))).toBe(vn('2026-11-16', 5));
  });
});

describe('sao, thưởng lượt, thưởng tuần, điểm mùa', () => {
  it('sao theo số tướng còn sống, thua 0 sao', () => {
    expect(guildWarStars(false, 5)).toBe(0);
    expect([0, 1, 2, 3, 4, 5, 6].map(n => guildWarStars(true, n))).toEqual([0, 1, 2, 2, 3, 3, 3]);
    expect(guildWarMaxStars()).toBe(3);
  });

  it('thưởng lượt chỉ tính phần sao tăng thêm của ô', () => {
    const per = qtyOf(d.attackReward.perStar, CUR);
    const lose = qtyOf(d.attackReward.lose, CUR);
    expect(per).toBeGreaterThan(lose);
    const r = (s: number, p: number) => guildWarAttackReward(s, p);
    expect(r(3, 0)).toEqual({ gained: 3, reward: [{ item: CUR, qty: 3 * per }] });
    expect(r(3, 1).gained).toBe(2);
    expect(qtyOf(r(3, 1).reward, CUR)).toBe(2 * per);
    expect(r(2, 2)).toEqual({ gained: 0, reward: [{ item: CUR, qty: lose }] });
    expect(r(1, 3).gained).toBe(0);
    expect(qtyOf(r(0, 0).reward, CUR)).toBe(lose);
    // Đánh lại ô đã có sao không hơn lấy ô mới: ba sao một lượt bằng ba lượt mỗi lượt thêm một sao.
    expect(qtyOf(r(3, 0).reward, CUR)).toBe(qtyOf(r(1, 0).reward, CUR) + qtyOf(r(2, 1).reward, CUR) + qtyOf(r(3, 2).reward, CUR));
  });

  it('thưởng tuần: thắng hơn thua, cộng theo sao, người không đánh không nhận', () => {
    const w = d.weekReward;
    expect(w.minAttacks).toBe(1);
    expect(guildWarWeekReward(true, 5, 0)).toEqual([]);
    const win = guildWarWeekReward(true, 4, 8);
    const lose = guildWarWeekReward(false, 4, 8);
    expect(qtyOf(win, CUR)).toBe(qtyOf(w.win, CUR) + 4 * qtyOf(w.perStar, CUR));
    expect(qtyOf(lose, CUR)).toBe(qtyOf(w.lose, CUR) + 4 * qtyOf(w.perStar, CUR));
    expect(qtyOf(win, CUR)).toBeGreaterThan(qtyOf(lose, CUR));
    expect(qtyOf(win, 'kimcuong')).toBeGreaterThan(qtyOf(lose, 'kimcuong'));
    // Gộp dòng trùng item: một dòng Huy Chương.
    expect(win.filter(x => x.item === CUR)).toHaveLength(1);
    expect(qtyOf(guildWarWeekReward(false, 0, 1), CUR)).toBe(qtyOf(w.lose, CUR));
  });

  it('điểm mùa: bên thắng một cặp luôn hơn bên thua cùng cặp', () => {
    expect(guildWarPoints(true, 0)).toBe(d.points.win);
    expect(guildWarPoints(false, 10)).toBe(d.points.lose + 10 * d.points.perStar);
    // Bên thắng có sao không ít hơn bên thua.
    for (const s of [0, 10, 45, 90]) expect(guildWarPoints(true, s)).toBeGreaterThan(guildWarPoints(false, s));
  });
});

// Cân Tiệm Bang Chiến (8). Người đánh đủ 2 lượt x 4 ngày, góp myStars sao (khoảng 4: bang 20 người chỉ có
// 60 sao chia 160 lượt), lượt còn lại không thêm sao; một lượt thêm tối đa 3 sao.
describe('cân Tiệm Bang Chiến', () => {
  const attacks = d.attacksPerDay * d.schedule.battle.length;
  const income = (win: boolean | 0.5, myStars: number) => {
    const starAttacks = Math.ceil(myStars / 2);
    const perAttack = qtyOf(guildWarAttackReward(myStars, 0).reward, CUR) + (attacks - starAttacks) * qtyOf(d.attackReward.lose, CUR);
    const week = win === 0.5
      ? (qtyOf(guildWarWeekReward(true, myStars, attacks), CUR) + qtyOf(guildWarWeekReward(false, myStars, attacks), CUR)) / 2
      : qtyOf(guildWarWeekReward(win, myStars, attacks), CUR);
    return perAttack + week;
  };
  const shop = shopById[d.shop]!;
  const total = shop.pool.reduce((s, x) => s + x.price.qty * x.limit, 0);

  it('tiệm tuần, trả bằng Huy Chương, mở cùng Bang chiến, bán Tinh Thể Siêu Việt, mảnh SR, Linh Thức Tỉnh, đá; mọi món có giới hạn', () => {
    expect(shop.refresh.kind).toBe('weekly');
    expect(shop.feature).toBe(d.feature);
    expect(shop.pool.every(x => x.price.item === CUR && x.limit > 0)).toBe(true);
    for (const item of ['tinh_sieuviet', 'linh_thucthinh', 'da_dotpha', 'manh_sr']) expect(shop.pool.some(x => x.item === item), item).toBe(true);
    expect(shop.pool.some(x => x.shard === 'SR')).toBe(true);
  });

  it('người đánh đủ lượt mua sạch tiệm trong 1 đến 2 tuần', () => {
    expect(attacks).toBe(8);
    const typical = income(0.5, 4);
    expect(typical).toBeGreaterThan(330);
    expect(typical).toBeLessThan(450);
    expect(total / typical).toBeGreaterThanOrEqual(1.2);
    expect(total / typical).toBeLessThanOrEqual(1.8);
    // Bang thắng chăm (8 sao) khoảng 1 tuần, bang thua lười (2 sao) khoảng 2 tuần.
    expect(total / income(true, 8)).toBeGreaterThanOrEqual(0.9);
    expect(total / income(false, 2)).toBeLessThanOrEqual(2.2);
    // Người chỉ đánh lượt đầu tuần (1 lượt thua, không sao) nhận rất ít: phải ra trận đều.
    const lazy = qtyOf(d.attackReward.lose, CUR) + qtyOf(guildWarWeekReward(false, 0, 1), CUR);
    expect(lazy / typical).toBeLessThan(0.5);
  });

  it('Tinh Thể Siêu Việt: một viên mỗi tuần, ít hơn cửa hàng Công Đức, không quá nửa tuần thu nhập', () => {
    const t = shop.pool.find(x => x.item === 'tinh_sieuviet')!;
    const guild = shopById['cong_duc']!.pool.find(x => x.item === 'tinh_sieuviet')!;
    expect(t.limit * t.qty).toBe(1);
    expect(t.limit * t.qty).toBeLessThan(guild.limit * guild.qty);
    expect(t.price.qty / income(0.5, 4)).toBeLessThanOrEqual(0.5);
  });

  it('Linh Thức Tỉnh ít: một viên mỗi tuần', () => {
    const l = shop.pool.find(x => x.item === 'linh_thucthinh')!;
    expect(l.limit * l.qty).toBe(1);
  });
});

describe('Tên bang ảo', () => {
  it('đủ nhiều, không trùng, dài như tên bang thật (guild.json name), không gạch dài', () => {
    expect(guildWarPhantomNames.length).toBeGreaterThanOrEqual(12);
    expect(new Set(guildWarPhantomNames).size).toBe(guildWarPhantomNames.length);
    for (const n of guildWarPhantomNames) {
      const len = Array.from(n.trim()).length;
      expect(n).toBe(n.trim());
      expect(len).toBeGreaterThanOrEqual(2);
      expect(len).toBeLessThanOrEqual(14);
      expect(n).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
