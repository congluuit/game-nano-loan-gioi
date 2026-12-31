// Cân bằng Mê Cung bằng sim (cách bot đi ở đầu scripts/maze-lib.ts, số đo ở $comment của maze.json, bảng đầy đủ:
// pnpm --filter @nxt/data maze:tune). Đội mẫu ngày 14, 100 lượt mỗi kiểu chơi, hạt giống cố định nên kết quả tất định.
//   - Chọn đường và di vật hợp lý: qua tầng 1 và tầng 2 phần lớn (từ 85%), qua tầng 3 khoảng một nửa (35 tới 70%).
//   - Di vật chọn bừa: tầng 3 tụt rõ (thấp hơn chọn hợp lý ít nhất 15 điểm phần trăm).
//   - Xu một lượt qua hết 3 tầng: Tiệm Mê Cung mua sạch trong 1 tới 2 tuần.
import { describe, expect, it } from 'vitest';
import { mazeData, shopById } from '../src';
import { mazeStats } from '../scripts/maze-lib';

declare const console: { log(...a: unknown[]): void };
const N = 100;
const pct = (x: number) => `${Math.round(x * 100)}%`;

describe('Mê Cung: bot đi lượt với đội mẫu ngày 14', () => {
  const smart = mazeStats(N, 'smart');
  const loose = mazeStats(N, 'randomRelic');

  it('chọn hợp lý: tầng 1, 2 qua phần lớn, tầng 3 khoảng một nửa; di vật bừa tụt rõ ở tầng 3', () => {
    console.log(`hợp lý ${smart.floorRate.map(pct).join(', ')}; di vật bừa ${loose.floorRate.map(pct).join(', ')}`);
    expect(smart.floorRate[0]!).toBeGreaterThanOrEqual(0.9);
    expect(smart.floorRate[1]!).toBeGreaterThanOrEqual(0.85);
    expect(smart.floorRate[2]!).toBeGreaterThanOrEqual(0.35);
    expect(smart.floorRate[2]!).toBeLessThanOrEqual(0.7);
    expect(loose.floorRate[2]!).toBeLessThanOrEqual(smart.floorRate[2]! - 0.15);
  });

  it('xu một lượt qua hết: Tiệm Mê Cung mua sạch trong 1 tới 2 tuần', () => {
    const shop = shopById[mazeData.shop]!;
    const full = shop.pool.reduce((s, g) => s + g.price.qty * g.limit, 0);
    const ratio = full / smart.coinsFull;
    console.log(`xu qua hết ${Math.round(smart.coinsFull)}, trung bình ${Math.round(smart.coins)}, tiệm ${full}, ${ratio.toFixed(2)} tuần`);
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThanOrEqual(2);
  });
});
