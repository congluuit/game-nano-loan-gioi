// Dữ liệu Bang: guild.json hợp lệ, sticker đúng 12 id, Boss Bang xoay khác Săn Boss, máu chung, thưởng
// lượt, cấp bang, và cân kinh tế cửa hàng bang so với thu nhập Công Đức (lý do số ở $comment của guild.json).
import { describe, expect, it } from 'vitest';
import {
  bossData, bossMaxHpAt, bossOfDay, bossRefPower, GUILD_CURRENCY, guildBossFightReward, guildBossMaxHp, guildBossOfDay, guildBossPct,
  guildData, guildDonateReward, guildExpNext, guildLevelOf, guildMaxMembers, guildRequestNeed, itemOrder, shopById, shopData,
  validateGuild
} from '../src';
import type { GuildData, Reward } from '../src';

const items = new Set(itemOrder);
const bosses = new Set(bossData.bosses.map(b => b.id));
const shops = new Set(shopData.shops.map(s => s.id));
const check = (d: GuildData) => validateGuild(d, items, bosses, shops);
const qtyOf = (r: Reward, item: string) => r.filter(x => x.item === item).reduce((s, x) => s + x.qty, 0);
const g = guildData;

describe('guild.json', () => {
  it('hợp lệ', () => {
    expect(check(g)).toEqual([]);
  });

  it('sticker đúng 12 id đã chốt', () => {
    expect(g.stickers).toEqual([
      'cuoi_lan', 'khoc_thet', 'quat_mo', 'het_to', 'chot_don', 'cam_on', 'xin_manh', 'danh_boss', 'ngu_gat', 'an_mung', 'hoi_cham', 'bai_lay'
    ]);
  });

  it('bắt lỗi: boss lạ, cửa hàng lạ, cấp không tăng, mức trùng', () => {
    expect(check({ ...g, boss: { ...g.boss, bosses: ['khong_co'] } }).some(e => e.includes('khong_co'))).toBe(true);
    expect(check({ ...g, shop: 'khong_co' }).some(e => e.includes('shop'))).toBe(true);
    expect(check({ ...g, levels: [0, 5, 5, 9, 10, 11, 12, 13, 14, 15] }).some(e => e.includes('không tăng'))).toBe(true);
    expect(check({ ...g, contribute: [g.contribute[0]!, g.contribute[0]!] }).some(e => e.includes('trùng'))).toBe(true);
  });

  it('Boss Bang xoay đủ 7 con và không trùng Săn Boss cùng ngày', () => {
    const seen = new Set<string>();
    for (let k = 0; k < 14; k++) {
      const day = new Date(Date.UTC(2026, 10, 2 + k)).toISOString().slice(0, 10);
      const b = guildBossOfDay(day);
      seen.add(b);
      expect(b, day).not.toBe(bossOfDay(day));
    }
    expect(seen.size).toBe(g.boss.bosses.length);
  });

  it('máu chung: hpShare x tổng máu riêng, sàn minHp', () => {
    const m = { power: bossRefPower(150), stage: 150 };
    const one = bossMaxHpAt(m.power, m.stage);
    expect(guildBossMaxHp(Array.from({ length: 20 }, () => m))).toBe(Math.round(g.boss.hpShare * 20 * one));
    expect(guildBossMaxHp([])).toBe(g.boss.minHp);
    // Bang 20 người đúng đường cong, mỗi người hai lượt khoảng 26% máu riêng: ngã khi khoảng 2/3 sức ra đánh đủ.
    const need = g.boss.hpShare / (2 * 0.26);
    expect(need).toBeGreaterThan(0.5);
    expect(need).toBeLessThan(0.8);
  });

  it('thưởng lượt theo phần trăm máu tham chiếu, kẹp pctCap', () => {
    const ref = 1_000_000;
    const base = qtyOf(g.boss.rewardPerFight, GUILD_CURRENCY);
    const per = qtyOf(g.boss.perPct, GUILD_CURRENCY);
    expect(qtyOf(guildBossFightReward(0, ref, 150), GUILD_CURRENCY)).toBe(base);
    expect(qtyOf(guildBossFightReward(260_000, ref, 150), GUILD_CURRENCY)).toBe(base + 26 * per);
    expect(guildBossPct(ref * 10, ref)).toBe(g.boss.pctCap);
    expect(qtyOf(guildBossFightReward(ref * 10, ref, 150), GUILD_CURRENCY)).toBe(base + g.boss.pctCap * per);
    expect(qtyOf(guildBossFightReward(0, ref, 150), 'vang')).toBeGreaterThan(0);
  });

  it('cấp bang, chỗ, xin mảnh', () => {
    expect(guildLevelOf(0)).toBe(1);
    expect(guildLevelOf(g.levels[1]! - 1)).toBe(1);
    expect(guildLevelOf(g.levels[1]!)).toBe(2);
    expect(guildLevelOf(10 ** 9)).toBe(g.levels.length);
    expect(guildExpNext(1)).toBe(g.levels[1]);
    expect(guildExpNext(g.levels.length)).toBe(0);
    expect(guildMaxMembers(1)).toBe(g.membersPerLevel[0]);
    expect(guildMaxMembers(99)).toBe(g.maxMembers);
    expect(guildRequestNeed('SSR')).toBe(0);
    expect(guildRequestNeed('SR')).toBeGreaterThan(0);
    expect(g.request.donateMax).toBe(3);
    expect(qtyOf(guildDonateReward(3), GUILD_CURRENCY)).toBe(3 * qtyOf(g.request.donateReward, GUILD_CURRENCY));
  });
});

// Cân kinh tế (5.10, 8). Thành viên chăm không nạp, đúng đường cong (cách tính ở $comment của guild.json).
describe('cân kinh tế bang', () => {
  const tier = (id: string) => g.contribute.find(t => t.id === id)!;
  const daily =
    qtyOf(tier('vang').reward, GUILD_CURRENCY) + qtyOf(tier('kimcuong').reward, GUILD_CURRENCY)
    + g.boss.fightsPerDay * (qtyOf(g.boss.rewardPerFight, GUILD_CURRENCY) + 26 * qtyOf(g.boss.perPct, GUILD_CURRENCY))
    + qtyOf(guildDonateReward(3), GUILD_CURRENCY)
    + 0.5 * qtyOf(g.boss.killReward, GUILD_CURRENCY);
  const weekly = 7 * daily;
  const shop = shopById[g.shop]!;

  it('cửa hàng bang trả bằng Công Đức, bán Tinh Thể Siêu Việt và mảnh SR', () => {
    expect(shop.refresh.kind).toBe('weekly');
    expect(shop.pool.every(x => x.price.item === GUILD_CURRENCY)).toBe(true);
    expect(shop.pool.some(x => x.item === 'tinh_sieuviet')).toBe(true);
    expect(shop.pool.some(x => x.item === 'manh_sr' || x.shard === 'SR')).toBe(true);
  });

  it('mua sạch một tuần tốn 1 đến 2 tuần thu nhập', () => {
    const total = shop.pool.reduce((s, x) => s + x.price.qty * x.limit, 0);
    const ratio = total / weekly;
    expect(weekly).toBeGreaterThan(900);
    expect(weekly).toBeLessThan(1300);
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThanOrEqual(2);
  });

  it('Tinh Thể Siêu Việt: bang là nguồn chính, hai viên một tuần dưới một tuần thu nhập', () => {
    const t = shop.pool.find(x => x.item === 'tinh_sieuviet')!;
    const arena = shopById['danh_vong']!.pool.find(x => x.item === 'tinh_sieuviet')!;
    expect(t.limit * t.qty).toBeGreaterThan(arena.limit * arena.qty);
    expect(t.price.qty * t.limit).toBeLessThan(weekly);
  });

  it('đóng góp kim cương nhỏ so với thu nhập kim cương ổn định', () => {
    expect(qtyOf(tier('kimcuong').cost, 'kimcuong')).toBeLessThanOrEqual(30);
  });
});
