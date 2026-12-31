// Nhóm B: four.scoreAs của bộ 4 món là giá trị đo bằng sim (scripts/set-lib.ts), vì lực chiến tính nội tại bộ 4 món
// qua scoreAs (UnitInput.powerBonus). Đo lại khi đổi nội tại bộ hay kit tướng làm lệch: pnpm --filter @nxt/data exec tsx
// scripts/sets.ts, ghi số mới vào sets.json và lý do ở equipment.ts.
// Số đo lúc chốt (16 seed, mười đội, chênh máu và điểm thắng thua): Văn Phòng 0,03 và 0,06; Phông Bạt 0,09 và 0,10; Treo Máy 0,39 và
// 0,26; Chuyển Việc 0,14 và 0,10; Đa Nghi 0,03 và 0,04; Gánh Team 0,22 và 0,36; Nạp Đầu 0,02 và 0,04. scoreAs ghi trung bình hai số.
// Ngưỡng: scoreAs nằm giữa hai cách đo nới thêm 0,05 mỗi phía (hai cách đo lệch nhau tới 0,14 ở Treo Máy, Gánh Team vì quy đổi
// tuyến tính không đúng hẳn khi điểm gần 1 hay stat dò yếu), và thứ tự giữa bộ rất mạnh với bộ rất yếu không đảo.
import { describe, expect, it } from 'vitest';
import { measureSet, setsWithPassive } from '../scripts/set-lib';
import type { SetRow } from '../scripts/set-lib';

const SLACK = 0.05;

describe('bộ 4 món: scoreAs khớp giá trị đo bằng sim', () => {
  const rows: SetRow[] = [];
  it('đo đủ bộ có nội tại', () => {
    for (const s of setsWithPassive()) rows.push(measureSet(s, 16));
    expect(rows.length).toBe(setsWithPassive().length);
    expect(rows.length).toBeGreaterThanOrEqual(7);
  }, 300_000);

  it('scoreAs mỗi bộ nằm trong khoảng hai cách đo, nới 0,05', () => {
    for (const r of rows) {
      const lo = Math.min(r.measured, r.byScore) - SLACK;
      const hi = Math.max(r.measured, r.byScore) + SLACK;
      expect(r.current, `${r.id}: ghi ${r.current}, đo ${r.measured} và ${r.byScore}`).toBeGreaterThanOrEqual(lo);
      expect(r.current, `${r.id}: ghi ${r.current}, đo ${r.measured} và ${r.byScore}`).toBeLessThanOrEqual(hi);
    }
  });

  it('nội tại bộ nào cũng có ích (điểm trên 0,5), Treo Máy mạnh hơn Văn Phòng và Nạp Đầu', () => {
    for (const r of rows) expect(r.winPassive, r.id).toBeGreaterThan(0.5);
    const by = Object.fromEntries(rows.map(r => [r.id, r]));
    expect(by['treomay']!.winPassive).toBeGreaterThan(by['vanphong']!.winPassive);
    expect(by['treomay']!.winPassive).toBeGreaterThan(by['napdau']!.winPassive);
  });
});
