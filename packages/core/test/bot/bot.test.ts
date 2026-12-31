// Bot (bot.ts): chạy vài ngày ba hồ sơ bằng apply thật, kiểm không lỗi, không tài nguyên âm, tiến độ đi lên,
// cùng seed cho cùng bảng. Bảng 30 ngày đầy đủ in bằng pnpm simulate, không chạy trong test cho nhanh.
import { describe, expect, it } from 'vitest';
import { expectNoNegative } from '../helpers';
import { simulateDays, type BotProfile } from './bot';

const DAYS = 3;

describe('bot mô phỏng ngày', () => {
  for (const profile of ['f2p', 'monthly', 'mid'] as BotProfile[]) {
    it(`${profile}: ${DAYS} ngày chạy hết, không âm, có tiến độ`, () => {
      const run = simulateDays({ profile, days: DAYS, seed: 7 });
      expect(run.rows.map(r => r.day)).toEqual([1, 2, 3]);
      expectNoNegative(run.state);
      for (const r of run.rows) {
        expect(r.profile).toBe(profile);
        expect(r.diamonds).toBeGreaterThanOrEqual(0);
        expect(r.gold).toBeGreaterThanOrEqual(0);
        expect(r.losses).toBeLessThanOrEqual(3);
      }
      const [d1, , d3] = run.rows;
      expect(d1!.stage).toBeGreaterThan(10);
      expect(d3!.stage).toBeGreaterThan(d1!.stage);
      expect(d3!.topLevel).toBeGreaterThan(d1!.topLevel);
      expect(d3!.power).toBeGreaterThan(d1!.power);
      expect(Object.values(run.state.equipment).every(e => e.owner === null || !!run.state.heroes[e.owner])).toBe(true);
      // Có Linh Thú từ ngày qua ải mở tính năng, đã nuôi (cấp lên, có mảnh từ ấp hay tiệm), không ấp bằng Kim Cương.
      expect(run.rows.every(r => r.stage < 55 || r.petStar >= 1)).toBe(true);
      expect(d3!.petLevel).toBeGreaterThan(1);
      expect(d3!.petShardsEarned).toBeGreaterThan(0);
      expect(run.gemSpend['pet_hatch'] ?? 0).toBe(0);
    }, 60_000);
  }

  it('cùng seed cho cùng bảng, hồ sơ nạp có nhiều kim cương hơn ngày 1', () => {
    const a = simulateDays({ profile: 'f2p', days: 1, seed: 3 });
    const b = simulateDays({ profile: 'f2p', days: 1, seed: 3 });
    expect(b.rows).toEqual(a.rows);
    const mid = simulateDays({ profile: 'mid', days: 1, seed: 3 });
    expect(mid.rows[0]!.diamondsEarned).toBeGreaterThan(a.rows[0]!.diamondsEarned);
    expect(mid.state.entitlements.monthlyCardUntil).toBeGreaterThan(0);
    expect(a.state.entitlements.paid).toBe(0);
  }, 60_000);
});
