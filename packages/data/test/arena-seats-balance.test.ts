// Cân bằng Đấu trường bậc thang bằng sim (lý do và cách đo ở đầu scripts/arena-seats-lib.ts, bảng đầy đủ:
// pnpm --filter @nxt/data arena:seats). Luật trận Đấu trường (modifiers), đội người chơi bật Hợp Kích.
//   - dayRef trong arena.json khớp số đo đội mẫu ngày 3, 7, 14, 21, 30, 45, 60.
//   - Đội mẫu ngày N thắng bot dựng ở ngày N 40 tới 60%; đội đúng đường cong ngày N + 7 thắng bot ngày N từ 75% (đường thắng theo
//     lực chiến rất dốc nên đo được 83 tới 100%; mức 75% rơi vào khoảng ngày N + 1 tới N + 3).
//   - Một người chơi đều 5 vé mỗi ngày từ ngoài bảng ở ngày 3: hạng cuối ngày 7, 14, 21, 30, 33 trong khoảng nửa tới 1,5 lần hạng
//     đúng đường cong (seatOfDay); Danh Vọng mỗi tuần (thưởng lượt, nhảy cóc, thưởng ngày, phần thưởng mùa) lệch 860 không quá 15%;
//     cửa hàng Danh Vọng mua sạch trong 1 tới 2 tuần.
import { describe, expect, it } from 'vitest';
import { arenaData, seatOfDay, shopById } from '../src';
import { climb, measureDayRef, sameDayWin, SEAT_DAYS, seatTeamAt, weeklyCoins, winVsDay } from '../scripts/arena-seats-lib';

declare const console: { log(...a: unknown[]): void };
const G = globalThis as unknown as { process?: { env: Record<string, string | undefined> } };
const TUNE = !!G.process?.env['NXT_ARENA_SEATS_TUNE'];
/** Bot mỗi nhóm hạt giống (WIN_TAGS 6 nhóm): mỗi ngày 384 đội bot khác nhau, vì khác mẫu đội, khác tướng cho kết quả rất khác. */
const N = 64;
const WEEK = 860;

describe('Đấu trường bậc thang: đội mẫu ngày N và bot theo ghế', () => {
  it('dayRef trong arena.json khớp số đo đội mẫu', () => {
    for (const day of SEAT_DAYS) {
      const m = measureDayRef(day);
      const r = arenaData.seats.dayRef.find(x => x.day === day);
      expect(r, `ngày ${day}`).toBeDefined();
      expect(Math.abs(r!.power / m.power - 1), `ngày ${day}`).toBeLessThan(0.01);
      expect(r!.level).toBe(m.level);
      expect(r!.star).toBe(m.star);
      expect(!!r!.ur).toBe(!!m.ur);
    }
  });

  it('đội mẫu ngày N thắng bot ngày N 40 tới 60%; ngày N + 7 từ 75%; thêm ngày thì không thắng ít hơn', () => {
    const rows: string[] = [];
    for (const [i, day] of SEAT_DAYS.entries()) {
      const same = sameDayWin(day, N);
      const next = i < SEAT_DAYS.length - 1 ? winVsDay(seatTeamAt(day + 7), day, N, arenaData, 3) : 1;
      rows.push(`ngày ${day}: ${Math.round(same * 100)}%, ngày ${day + 7}: ${Math.round(next * 100)}%`);
      expect(same, `ngày ${day}`).toBeGreaterThanOrEqual(0.4);
      expect(same, `ngày ${day}`).toBeLessThanOrEqual(0.6);
      expect(next, `ngày ${day} + 7`).toBeGreaterThanOrEqual(0.75);
      expect(next).toBeGreaterThanOrEqual(same);
    }
    if (TUNE) console.log(rows.join('\n'));
  }, 120000);
});

describe('Đấu trường bậc thang: leo 30 ngày và thu nhập tuần', () => {
  const runs = [1, 2].map(seed => climb(3, 35, seed));

  it('5 vé mỗi ngày từ ngoài bảng ngày 3: hạng theo kịp đường cong', () => {
    for (const c of runs) {
      for (const day of [7, 14, 21, 30, 33]) {
        const rank = c.days.find(r => r.day === day)!.rank;
        const want = seatOfDay(day);
        if (TUNE) console.log(`ngày ${day}: hạng ${rank}, đường cong ${want}`);
        expect(rank, `ngày ${day}`).toBeGreaterThanOrEqual(Math.floor(want / 2));
        expect(rank, `ngày ${day}`).toBeLessThanOrEqual(Math.ceil(want * 1.5));
      }
    }
  }, 120000);

  it('Danh Vọng mỗi tuần lệch 860 không quá 15%; cửa hàng Danh Vọng mua sạch trong 1 tới 2 tuần', () => {
    const all: number[] = [];
    for (const c of runs) {
      const w = weeklyCoins(c);
      if (TUNE) console.log(`Danh Vọng từng tuần: ${w.join(', ')}`);
      expect(w).toHaveLength(5);
      for (const x of w) {
        expect(x).toBeGreaterThanOrEqual(WEEK * 0.85);
        expect(x).toBeLessThanOrEqual(WEEK * 1.15);
      }
      all.push(...w);
    }
    const avg = all.reduce((a, x) => a + x, 0) / all.length;
    const shop = shopById['danh_vong']!.pool.reduce((a, g) => a + g.price.qty * (g.limit || 1), 0);
    expect(shop / avg).toBeGreaterThanOrEqual(1);
    expect(shop / avg).toBeLessThanOrEqual(2);
  }, 120000);

  it('kim cương 30 ngày đầu: kỷ lục dưới 2.000 (cả bảng 3.000), thưởng ngày dưới 700', () => {
    for (const c of runs) {
      const days = c.days.slice(0, 30);
      const best = days.reduce((a, r) => a + r.bestGems, 0), daily = days.reduce((a, r) => a + r.dailyGems, 0);
      if (TUNE) console.log(`kim cương 30 ngày: kỷ lục ${best}, thưởng ngày ${daily}`);
      expect(best).toBeGreaterThan(1000);
      expect(best).toBeLessThan(2000);
      expect(daily).toBeLessThan(700);
    }
  });
});
