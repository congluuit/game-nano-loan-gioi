// Thu nhập Giữ Cổng theo ngày và giá cửa hàng Gạch Cổng (dùng chung cho scripts/gate.ts và test/gate.test.ts).
// Người chơi đúng đường cong (mẫu tham chiếu chương c ở ải gốc c x 30) mỗi ngày đánh 2 vé vào độ khó cho nhiều Gạch Cổng nhất
// trong các độ khó đã mở; thu nhập tuần là 14 lượt. Cửa hàng Gạch Cổng làm mới tuần: mua sạch phải tốn hơn một tuần thu nhập.
import { gateData, items, shopById } from '../src';
import type { GateData } from '../src';
import { CHAPTER_REFS } from './campaign-lib';
import { gateStats, refStage, SEEDS, xuPerRun } from './gate-lib';

/** Vé mỗi ngày (items.json ve_thuthanh). */
export const ticketsPerDay = (d: GateData = gateData): number => items[d.ticket]?.daily ?? 2;

export interface IncomeRow { day: number; chapter: number; stage: number; best: string; perRun: number; perWeek: number; line: string }

/** Từ chương 3 (Giữ Cổng mở ở ải 60) tới chương 10: độ khó lời nhất của mẫu tham chiếu và Gạch Cổng mỗi tuần. */
export function incomeTable(seeds = SEEDS, d: GateData = gateData): IncomeRow[] {
  const rows: IncomeRow[] = [];
  for (const s of CHAPTER_REFS) {
    const stage = refStage(s.chapter);
    const open = d.difficulties.filter(x => stage >= x.unlockStage);
    if (!open.length) continue;
    let best = '', perRun = -1;
    const parts: string[] = [];
    for (const diff of open) {
      const x = xuPerRun(diff.id, gateStats(diff.id, stage, s, seeds, d).runs, d);
      parts.push(`${diff.id} ${x.toFixed(0)}`);
      if (x > perRun) { perRun = x; best = diff.id; }
    }
    const perWeek = perRun * ticketsPerDay(d) * 7;
    rows.push({
      day: s.day, chapter: s.chapter, stage, best, perRun, perWeek,
      line: `ngày ${s.day} (ải ${stage}): Gạch mỗi lượt ${parts.join(', ')}; chọn ${best}, ${Math.round(perWeek)} mỗi tuần`
    });
  }
  return rows;
}

/** Giá mua sạch cửa hàng Gạch Cổng một kỳ ở ải đã qua stage (món có minStage cao hơn chưa bày). */
export function shopBuyout(stage: number): number {
  const shop = shopById['gach_cong']!;
  return shop.pool.filter(g => (g.minStage ?? 0) <= stage).reduce((a, g) => a + g.price.qty * (g.limit || 1), 0);
}
