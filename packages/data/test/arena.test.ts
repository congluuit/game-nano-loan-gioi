// Đấu trường bản bot: dữ liệu hợp lệ, mùa, hạng, bot tất định quanh lực chiến người chơi, trận bot chạy được bằng sim,
// bảng xếp hạng bot; đội bot theo mẫu trận pháp; cân bằng bằng sim (tỷ lệ thắng theo ô, hết giờ, hạng cuối mùa, cửa hàng).
import { describe, expect, it } from 'vitest';
import { activeFormations, simulateBattle, teamPower } from '@nxt/sim';
import {
  arenaBotPower, arenaBotStar, arenaData, arenaFightReward, arenaLadder, arenaOpponents, arenaRankIndex, arenaRankOf, arenaSeason, arenaSeasonDaysLeft,
  arenaSeasonEnd, arenaSeasonStart, content, DEFAULT_LINEUP, formations, heroes, itemOrder, shopById, unlockData, validateArena
} from '../src';
import type { ArenaData, ArenaOfferBase } from '../src';
import { DAYS, dayReport, sampleOf, seasonReport, TARGET_WIN, tierStats } from '../scripts/arena-lib';
import type { DayReport } from '../scripts/arena-lib';

const itemIds = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const left = DEFAULT_LINEUP.map(u => ({ ...u, level: 40, star: 4 }));
const base: ArenaOfferBase = { seed: 12345, power: teamPower(left, content), points: 1000, level: 40, star: 4 };

describe('arena.json', () => {
  it('validateArena sạch', () => {
    expect(validateArena(arenaData, itemIds, features)).toEqual([]);
  });

  it('validateArena bắt hạng không tăng', () => {
    const d = JSON.parse(JSON.stringify(arenaData)) as ArenaData;
    d.ranks = [{ id: 'dong', points: 0 }, { id: 'bac', points: 0 }];
    expect(validateArena(d, itemIds, features).some(e => e.includes('không tăng'))).toBe(true);
  });

  it('mùa theo seasonWeeks tuần từ epoch', () => {
    const w = arenaData.seasonWeeks;
    expect(arenaSeason(arenaData.epoch)).toBe(1);
    expect(arenaSeason(arenaSeasonStart(2))).toBe(2);
    expect(Date.parse(`${arenaSeasonStart(2)}T00:00:00Z`) - Date.parse(`${arenaData.epoch}T00:00:00Z`)).toBe(w * 7 * 86400000);
    expect(arenaSeasonDaysLeft(arenaData.epoch)).toBe(w * 7);
    expect(arenaSeason('hỏng')).toBe(1);
  });

  it('hạng theo điểm, thắng cộng thua trừ, hết mùa có thưởng và điểm đầu mùa', () => {
    expect(arenaRankIndex(0)).toBe(0);
    expect(arenaRankOf(arenaData.ranks[1]!.points).id).toBe(arenaData.ranks[1]!.id);
    for (const t of arenaData.tiers) {
      expect(t.win).toBeGreaterThan(0);
      expect(t.lose).toBeLessThanOrEqual(0);
    }
    const end = arenaSeasonEnd(arenaData.ranks[2]!.points);
    expect(end.rank.id).toBe(arenaData.ranks[2]!.id);
    expect(end.reward.length).toBeGreaterThan(0);
    expect(end.reset).toBeLessThanOrEqual(arenaData.ranks[2]!.points);
    expect(arenaFightReward(true, 90).some(r => r.item === arenaData.currency)).toBe(true);
  });

  it('5 trận thắng đối thủ bậc vừa từ điểm khởi đầu lên hạng thứ hai', () => {
    expect(arenaRankIndex(arenaData.startPoints + 5 * arenaData.tiers[1]!.win)).toBeGreaterThanOrEqual(1);
  });

  it('ba đối thủ tất định, lực chiến theo bậc, đội hợp lệ, trận chạy được bằng sim', () => {
    const a = arenaOpponents(base);
    expect(a).toEqual(arenaOpponents(base));
    expect(a).toHaveLength(3);
    expect(a[0]!.power).toBeLessThan(a[1]!.power);
    expect(a[1]!.power).toBeLessThan(a[2]!.power);
    for (const [i, o] of a.entries()) {
      expect(o.slot).toBe(i);
      expect(o.name.length).toBeGreaterThan(0);
      expect(o.team).toHaveLength(arenaData.bot.teamSize);
      expect(new Set(o.team.map(u => u.heroId)).size).toBe(o.team.length);
      expect(new Set(o.team.map(u => u.cell)).size).toBe(o.team.length);
      for (const u of o.team) expect(heroes[u.heroId]?.monster).toBeFalsy();
      expect(o.team.filter(u => heroes[u.heroId]!.role === 'healer').length).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(a[1]!.power / base.power - arenaData.tiers[1]!.power)).toBeLessThan(0.05);
    const log = simulateBattle({ seed: 3, mode: 'arena', maxTime: arenaData.maxTime, left: { units: left }, right: { units: a[1]!.team } }, content);
    expect(log.duration).toBeLessThanOrEqual(arenaData.maxTime + 0.1);
    expect(arenaOpponents({ ...base, seed: 999 })[0]!.team).not.toEqual(a[0]!.team);
  });

  it('bảng xếp hạng bot tất định theo mùa, xếp điểm giảm dần; cửa hàng Danh Vọng bán bằng xu_dautruong', () => {
    const l = arenaLadder(3, 1500);
    expect(l).toEqual(arenaLadder(3, 1500));
    expect(l).toHaveLength(arenaData.ladder.size);
    for (let i = 1; i < l.length; i++) expect(l[i - 1]!.points).toBeGreaterThanOrEqual(l[i]!.points);
    const shop = shopById['danh_vong'];
    expect(shop?.feature).toBe(arenaData.feature);
    for (const g of shop!.pool) expect(g.price.item).toBe(arenaData.currency);
  });
});

describe('đội bot', () => {
  it('theo mẫu đội: bật trận pháp, không hồi máu, chỉ bậc trong rarities, sao theo bậc, thức tỉnh theo cấp', () => {
    const rar = new Set(arenaData.bot.rarities);
    const tplCells = arenaData.bot.templates.map(t => t.slots.map(s => s.cell).sort().join(','));
    for (const [level, star] of [[30, 3], [50, 5], [70, 5], [100, 7]] as const) {
      for (let seed = 0; seed < 20; seed++) {
        for (const o of arenaOpponents({ seed, power: 100000, points: 1000, level, star })) {
          expect(tplCells).toContain(o.team.map(u => u.cell).sort().join(','));
          expect(activeFormations(o.team.map(u => u.cell), formations).length).toBeGreaterThan(0);
          expect(o.team.filter(u => heroes[u.heroId]!.role === 'healer').length).toBeLessThanOrEqual(arenaData.bot.healers);
          for (const u of o.team) {
            const h = heroes[u.heroId]!;
            expect(rar.has(h.rarity)).toBe(true);
            expect(u.star).toBe(arenaBotStar(h.rarity, star));
            expect(!!u.awakened).toBe(u.star! >= 5 && level >= arenaData.bot.awakenLevel);
          }
        }
      }
    }
  });

  it('ba tên khác nhau; hạng cao gặp bot mạnh hơn theo ranks.power', () => {
    for (let seed = 0; seed < 30; seed++) expect(new Set(arenaOpponents({ ...base, seed }).map(o => o.name)).size).toBe(3);
    const top = arenaData.ranks[arenaData.ranks.length - 1]!;
    const hi = arenaOpponents({ ...base, points: top.points });
    const lo = arenaOpponents(base);
    for (let i = 0; i < 3; i++) {
      expect(arenaBotPower({ ...base, points: top.points }, i) / arenaBotPower(base, i)).toBeCloseTo(top.power ?? 1, 5);
      expect(hi[i]!.power).toBeGreaterThan(lo[i]!.power);
    }
    for (let i = 1; i < arenaData.ranks.length; i++) expect(arenaData.ranks[i]!.power ?? 1).toBeGreaterThanOrEqual(arenaData.ranks[i - 1]!.power ?? 1);
  });
});

describe('luật trận Đấu trường', () => {
  it('giảm thủ hai phe như nhau, chỉ dùng loại luật sim có', () => {
    const def = (side: 0 | 1) => arenaData.modifiers.filter(m => m.kind === 'stat' && m.stat === 'def' && m.side === side).reduce((a, m) => a + (m.kind === 'stat' ? m.value : 0), 0);
    expect(def(0)).toBeLessThan(0);
    expect(def(1)).toBe(def(0));
    expect(def(0)).toBeGreaterThanOrEqual(-1);
  });
});

describe('bảng xếp hạng bot', () => {
  it('tên không trùng, điểm trải đều quanh người chơi, không âm khi điểm thấp', () => {
    const { size, spread } = arenaData.ladder;
    for (const [season, points] of [[1, 1500], [2, 2700], [3, 100]] as const) {
      const l = arenaLadder(season, points);
      expect(new Set(l.map(r => r.name)).size).toBe(size);
      const lo = Math.max(0, points - spread);
      for (const r of l) {
        expect(r.points).toBeGreaterThanOrEqual(lo);
        expect(r.points).toBeLessThanOrEqual(lo + 2 * spread);
      }
      const step = (2 * spread) / size;
      for (let i = 1; i < l.length; i++) expect(l[i - 1]!.points - l[i]!.points).toBeLessThanOrEqual(2 * step + 1);
    }
  });
});

// Cân bằng bằng sim (scripts/arena-lib.ts, bảng đầy đủ: pnpm --filter @nxt/data arena). Ít hạt giống hơn script nên ngưỡng nới.
describe('cân bằng Đấu trường theo đội mẫu ngày N', () => {
  const SEEDS_TEST = 12;
  const reports = new Map<number, DayReport>();
  const reportOf = (day: number) => {
    if (!reports.has(day)) reports.set(day, dayReport(day, SEEDS_TEST));
    return reports.get(day)!;
  };

  it('tỷ lệ thắng ở hạng khởi điểm gộp các ngày gần 85, 60, 35%, giảm dần theo ô; phần lớn trận phân thắng bại trước 90 giây', () => {
    // Hạng khởi điểm đo riêng với nhiều bộ đối thủ hơn (đường thắng theo lực chiến dốc nên ít hạt giống thì ồn).
    const rs = DAYS.map(day => ({ start: [0, 1, 2].map(slot => tierStats(sampleOf(day), slot, arenaData.startPoints, 32)) }));
    const avg = (f: (r: (typeof rs)[number]) => number) => rs.reduce((a, r) => a + f(r), 0) / rs.length;
    const win = [0, 1, 2].map(slot => avg(r => r.start[slot]!.win));
    for (const [slot, w] of win.entries()) expect(Math.abs(w - TARGET_WIN[slot]!)).toBeLessThan(0.12);
    expect(win[0]!).toBeGreaterThan(win[1]!);
    expect(win[1]!).toBeGreaterThan(win[2]!);
    const timeout = avg(r => r.start.reduce((a, t) => a + t.timeout, 0) / 3);
    expect(timeout).toBeLessThan(0.1);
    // Ngày 3 và 7 gần như không hết giờ; trận thắng luôn trước 90 giây.
    for (const r of rs.slice(0, 2)) for (const t of r.start) expect(t.timeout).toBeLessThan(0.15);
  }, 120000);

  // Thưởng lượt fight hạ còn 20 và 10 cho Đấu trường bậc thang (thu nhập tuần và cửa hàng Danh Vọng đo ở
  // arena-seats-balance.test.ts), nên bản điểm không còn kiểm thu nhập tuần. Bỏ cả khối này ở App.
  it('một mùa luôn đánh ô vừa: người mới và người lâu năm cuối mùa ở Vàng hoặc Bạch Kim', () => {
    const grids = new Map(DAYS.map(day => [day, reportOf(day).grid] as const));
    const s = seasonReport(grids);
    const ok = ['vang', 'bachkim'];
    expect(ok).toContain(s.fresh.vua.rank);
    expect(ok).toContain(s.veteran.vua.rank);
  }, 120000);
});
