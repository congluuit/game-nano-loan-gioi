// Cân bằng Linh Thú trong trận. Cách đo ở scripts/pet-lib.ts, bảng đầy đủ:
// node scripts/run.mjs scripts/pet.ts --sim 8 --win (trong packages/data). Số đo ghi ở $balance của pets.json.
//   - Soi gương 6 đội mẫu, hai bên cùng mang Linh Thú ở mức người không nạp ngày 14, 30, 42 (sao theo nguồn đề xuất, cấp theo
//     cấp tướng kẹp trần sao): giá trị Linh Thú (sát thương, hoặc hồi cộng khiên dùng được với Kim Quy) chia giá trị cả đội.
//     Trung bình ba mốc mỗi con trong 8 đến 12%; từng mốc trong 5 đến 14% (Kim Quy ngày 14 thấp vì hồi bị kẹp máu tối đa).
//   - Đội có Linh Thú đánh chính đội đó không Linh Thú: có Linh Thú phải thắng hơn hẳn nửa, nhưng không tuyệt đối.
import { describe, expect, it } from 'vitest';
import { petData } from '../src';
import { PET_SAMPLES, PET_TEAMS, petRow, petWin } from '../scripts/pet-lib';

declare const console: { log(...a: unknown[]): void };

const SEEDS = 6;

describe('Linh Thú: phần giá trị trong trận', () => {
  it('mỗi con trung bình 8 đến 12% giá trị đội ở ngày 14, 30, 42; từng mốc 5 đến 14%', { timeout: 300_000 }, () => {
    for (const id of petData.order) {
      const rows = PET_SAMPLES.map(s => petRow(id, s, SEEDS));
      console.log(`${id}: ${rows.map(r => `ngày ${r.day} ${(r.share * 100).toFixed(1)}%`).join(', ')}`);
      const avg = rows.reduce((a, r) => a + r.share, 0) / rows.length;
      expect(avg, id).toBeGreaterThanOrEqual(0.08);
      expect(avg, id).toBeLessThanOrEqual(0.12);
      for (const r of rows) {
        expect(r.share, `${id} ngày ${r.day}`).toBeGreaterThanOrEqual(0.05);
        expect(r.share, `${id} ngày ${r.day}`).toBeLessThanOrEqual(0.14);
        expect(r.casts, `${id} ngày ${r.day}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('có Linh Thú thắng hơn nửa nhưng không tuyệt đối (ngày 30)', { timeout: 300_000 }, () => {
    const s = PET_SAMPLES.find(x => x.day === 30)!;
    for (const id of petData.order) {
      const w = PET_TEAMS.reduce((a, t) => a + petWin(id, s, t, 4), 0) / PET_TEAMS.length;
      console.log(`${id}: thắng ${(w * 100).toFixed(1)}%`);
      expect(w, id).toBeGreaterThan(0.55);
      expect(w, id).toBeLessThan(0.95);
    }
  });
});
