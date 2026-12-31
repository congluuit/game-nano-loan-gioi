// Phòng Nhân Sự: bot người không nạp 49 ngày bật rRetire (lên đủ sao mọi tướng R, nhận thưởng đủ sao,
// phân rã mảnh R thừa, mua ở Phòng Nhân Sự). Khóa: không âm, có thu nhập Trợ Cấp từ cả hai nguồn, mua được mảnh SSR tự chọn nhưng
// không quá giới hạn tuần (5 mảnh mỗi tuần, đích nhanh thêm 5 đến 10% so với khoảng 80 mảnh SSR quy đổi mỗi tuần của người không nạp).
// Số đo so có và không có Phòng Nhân Sự (trung bình 4 seed)
import { beforeAll, describe, expect, it } from 'vitest';
import { retireData, shopById } from '@nxt/data';
import { expectNoNegative } from '../helpers';
import { simulateDays, type BotRun } from './bot';

declare const console: { log(...args: unknown[]): void };

/** 05:00 giờ Việt Nam thứ Hai (như vong-tuan.test.ts). */
const START = Date.UTC(2026, 10, 15, 22, 0, 0);
const DAYS = 49;

describe('Phòng Nhân Sự: người không nạp 49 ngày', () => {
  let run: BotRun;
  beforeAll(() => {
    run = simulateDays({ profile: 'f2p', days: DAYS, seed: 1, startAt: START, weeklyGate: 240, rRetire: true });
    console.log(`[tướng R] Trợ Cấp theo nguồn ${JSON.stringify(run.income[retireData.currency] ?? {})}; mua ${JSON.stringify(Object.fromEntries(Object.entries(run.shopBuys).filter(([k]) => k.startsWith(retireData.shop))))}`);
  }, 300_000);

  it('chạy hết, không âm', () => {
    expect(run.rows).toHaveLength(DAYS);
    expectNoNegative(run.state);
  });

  it('Trợ Cấp đến từ phân rã mảnh thừa và thưởng đủ sao, cả kỳ khoảng 1.500 đến 3.500', () => {
    const inc = run.income[retireData.currency] ?? {};
    expect(inc['retire_shards'] ?? 0).toBeGreaterThan(0);
    expect(inc['claim_r_collection'] ?? 0).toBeGreaterThan(0);
    const total = Object.values(inc).reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThanOrEqual(1500);
    expect(total).toBeLessThanOrEqual(3500);
  });

  it('mảnh SSR tự chọn mua được nhưng không quá một lượt mỗi tuần', () => {
    const g = shopById[retireData.shop]!.pool.find(x => x.id === 'ssr_chon')!;
    const bought = run.shopBuys[`${retireData.shop}/ssr_chon`] ?? 0;
    expect(bought).toBeGreaterThan(0);
    expect(bought).toBeLessThanOrEqual(g.limit * Math.ceil(DAYS / 7));
  });
});
