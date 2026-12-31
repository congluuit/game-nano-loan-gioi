// Người không nạp vào game thứ Hai (ngày mở Mùa 2) giữ đích tân thủ như nhóm 16/11 của
// vong-tuan.test.ts: kim cương tuần 1 tới 4, UR đầu tuần 3 tới 6, Ấn đủ giá Thăng UR tuần 6 tới 7,
// tiến độ ải không chậm hơn người mới mùa 1. Bot chơi đủ sự kiện (bot.ts fullEvents), 42 ngày, seed 1 tới 4.
// Bảo đảm SSR nổi bật ở banner giới hạn và Banner Tuần: mọi thay đổi làm lượt quay dùng số ngẫu nhiên khác đi đều
// xáo kết quả từng seed. Đo 8 seed: UR đầu ngày 13 tới 36 với luật cũ, 12 tới 37 với luật mới (trung bình 22,8 và 24), nên 2 seed
// cố định không đủ: UR đầu xét trung vị 4 seed trong tuần 3 tới 6 và không seed nào quá tuần 6.
// Đo ở (4 seed, 56 ngày): kim cương tuần 1 tới 4 cộng lại 24.474 tới 29.457, trung bình 4 seed +9,8% so gốc BASE_WEEKS
// (vong-tuan, nhóm 16/11 không có Tân Thủ, Boss Sự Kiện); tắt fullEvents còn +2,7%. Phần hơn là Tân Thủ, đuôi Noel và Năm Mới (lễ
// chơi trọn 1,5 tới 2 lần sự kiện tuần, có Boss Sự Kiện cộng điểm) rơi vào tuần 1 của nhóm này, và chương 11 tới 13 đã mở nên người
// mới không đứng ở ải 300 (ngày 30 ở ải 292 tới 380). Ngưỡng ±15% theo cùng cách đọc của vong-tuan (từng seed lệch tới 20%).
// tách hai phép đo, vì gốc BASE_WEEKS đo trước khi có Linh Thú, các chế độ nhóm B, sự kiện Mùa 2 và.
//   Khung gốc (tắt những thứ đó): 26.632, +8,6%, UR đầu ngày 15 tới 18. Giữ nguyên ngưỡng cũ, để giá và thưởng gốc không trượt.
//   Chơi đủ: 35.877, +46%, UR đầu ngày 8 tới 23. Tắt riêng từng phần: chế độ nhóm B còn 27.505 còn 29.301, sự kiện còn 30.814,
//   Linh Thú còn 32.322. Phần lớn là thưởng qua ải lần đầu và rương chương (19.100 cho cả 450 ải, có hạn) lấy sớm hơn vì đội mạnh
//   nhanh hơn: tuần 5, 6 chỉ còn 3.479 và 2.661. Mức chơi đủ có trần riêng để thứ thêm sau này không đẩy lên nữa.
//   Cùng ngày, người dùng chọn cho UR ra chậm lại: cổng Banner Tuần từ ải 210 lên 240 (unlocks.json). Chơi đủ, 4 seed: kim cương
//   34.515, UR đầu ngày 13, 15, 17, 22; 8 seed: ngày 10 tới 26, giữa khoảng 19. Dời tiếp lên 270 không chậm thêm.
import { beforeAll, describe, expect, it } from 'vitest';
import { expectNoNegative } from '../helpers';
import { simulateDays, type BotRun } from './bot';

declare const console: { log(...args: unknown[]): void };

/** 05:00 giờ Việt Nam thứ Hai. */
const START = Date.UTC(2026, 11, 27, 22, 0, 0);
const DAYS = 42;
/** Gốc kim cương tuần 1 tới 4 của người mới mùa 1 (vong-tuan.test.ts BASE_WEEKS, nhóm 16/11). */
const BASE_1_4 = 10395 + 5770 + 3596 + 4762;
const week = (day: number | null) => (day === null ? Infinity : Math.ceil(day / 7));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** Bot chỉ chơi những gì có lúc đo BASE_WEEKS. */
const CORE_ONLY = { legacyModes: true, fullEvents: false, pets: false, dot4: false };
const gems28 = (runs: BotRun[]) => sum(runs.map(r => sum(r.rows.slice(0, 28).map(x => x.diamondsEarned)))) / runs.length;
const median = (runs: BotRun[]) => {
  const w = runs.map(r => week(r.firstUrDay)).sort((a, b) => a - b);
  return (w[1]! + w[2]!) / 2;
};

describe('Tân thủ, khung gốc (tắt chế độ và sự kiện thêm sau khi đo gốc)', () => {
  const runs: BotRun[] = [];
  beforeAll(() => {
    for (const seed of [1, 2, 3, 4]) runs.push(simulateDays({ profile: 'f2p', days: DAYS, seed, startAt: START, ...CORE_ONLY }));
  }, 600_000);

  it('kim cương tuần 1 tới 4 (trung bình 4 seed) lệch không quá 15% so với người mới mùa 1', () => {
    const avg = gems28(runs);
    console.log(`[tân thủ khung gốc] kim cương tuần 1 tới 4 trung bình ${Math.round(avg)}, gốc ${BASE_1_4} (${Math.round((avg / BASE_1_4 - 1) * 1000) / 10}%)`);
    expect(Math.abs(avg / BASE_1_4 - 1)).toBeLessThanOrEqual(0.15);
  });

  it('UR đầu tuần 3 tới 6 (trung vị 4 seed)', () => {
    expect(median(runs)).toBeGreaterThanOrEqual(3);
    expect(median(runs)).toBeLessThanOrEqual(6);
  });
});

describe('Mùa 2: tân thủ vào ngày mở mùa giữ đích tân thủ (bot 42 ngày, seed 1 tới 4)', () => {
  const runs: BotRun[] = [];
  beforeAll(() => {
    for (const seed of [1, 2, 3, 4]) runs.push(simulateDays({ profile: 'f2p', days: DAYS, seed, startAt: START }));
    for (const [i, r] of runs.entries()) {
      const g: number[] = [];
      for (const row of r.rows) g[Math.floor((row.day - 1) / 7)] = (g[Math.floor((row.day - 1) / 7)] ?? 0) + row.diamondsEarned;
      console.log(`[tân thủ mùa 2] seed ${i + 1}: kim cương từng tuần ${g.join(', ')}; ải ngày 7, 14, 30, 42: ${[7, 14, 30, 42].map(d => r.rows[d - 1]!.stage).join(', ')}; UR đầu ngày ${r.firstUrDay}, Ấn đủ ngày ${r.anFullDay}`);
    }
  }, 600_000);

  it('chạy hết, không âm', () => {
    for (const r of runs) {
      expect(r.rows).toHaveLength(DAYS);
      expectNoNegative(r.state);
    }
  });

  it('kim cương tuần 1 tới 4 chơi đủ không quá 1,55 lần người mới mùa 1', () => {
    const avg = gems28(runs);
    console.log(`[tân thủ mùa 2] kim cương tuần 1 tới 4 trung bình ${Math.round(avg)}, gốc ${BASE_1_4} (${Math.round((avg / BASE_1_4 - 1) * 1000) / 10}%)`);
    expect(avg / BASE_1_4).toBeLessThanOrEqual(1.55);
    expect(avg / BASE_1_4).toBeGreaterThanOrEqual(0.85);
  });

  it('chơi đủ: UR đầu không seed nào trong tuần 1, trung vị tuần 3 tới 6; Ấn đủ giá Thăng UR tuần 6 tới 7', () => {
    expect(median(runs)).toBeGreaterThanOrEqual(3);
    expect(median(runs)).toBeLessThanOrEqual(6);
    for (const r of runs) {
      expect(week(r.firstUrDay)).toBeGreaterThanOrEqual(2);
      expect(week(r.firstUrDay)).toBeLessThanOrEqual(6);
      expect(week(r.anFullDay)).toBeGreaterThanOrEqual(6);
      expect(week(r.anFullDay)).toBeLessThanOrEqual(7);
    }
  });

  it('tiến độ ải không chậm hơn người mới mùa 1 (ngày 7 từ 142, ngày 30 từ 265)', () => {
    for (const r of runs) {
      expect(r.rows[6]!.stage).toBeGreaterThanOrEqual(142);
      expect(r.rows[29]!.stage).toBeGreaterThanOrEqual(265);
    }
  });
});
