// Khóa đích kinh tế vòng tuần (9) bằng bot thật (bot.ts), người không nạp
// vào game thứ Hai (ngày Banner Tuần mở), seed 1, 49 ngày, chiến thuật tích và xả của bot.ts.
// Đo ở (pnpm simulate --start 2026-11-16,2027-02-03 --seeds 1.4 --days 56): không có cổng thì người mới dồn quà tân thủ
// (khoảng 75 đến 90 phù tuần đầu, 190 phù hết tuần 4) vào Banner Tuần nên có UR ngày 8 đến 10 (tuần 2) với mọi seed; pity UR 90 nhỏ hơn
// số phù tuần 1 cộng tuần 2 nên không chỉnh nguồn hay tỷ lệ nào trong vùng dữ liệu kéo được về tuần 5. Đề xuất cổng mở Banner Tuần ở
// ải 210 (hết chương 7, người không nạp khoảng ngày 14 đến 16): trước cổng phù vào banner Thiên Thư như người chơi từ ngày ra mắt
// 02/11 (trước 16/11). Core chưa có cổng nên test giả lập bằng BotOptions.weeklyGate.
// cổng thật (unlocks.json) dời lên ải 240 theo người dùng, vì bot chơi đủ chế độ qua ải 210 từ ngày 7.
import { beforeAll, describe, expect, it } from 'vitest';
import { releaseData } from '@nxt/data';
import { setLiveEvents } from '../../src';
import { expectNoNegative } from '../helpers';
import { simulateDays, type BotRun } from './bot';

declare const console: { log(...args: unknown[]): void };

/** 05:00 giờ Việt Nam thứ Hai. */
const START = Date.UTC(2026, 10, 15, 22, 0, 0);
const GATE = 240;
const DAYS = 49;

/**
 * Kim cương kiếm mỗi tuần của người không nạp trước đây (commit c70fd3d, bot cùng cách chơi, vào game,
 * trung bình seed 1 tới 4). Tuần 5 trở đi thấp vì đã qua hết ải 300 (thu nhập lần đầu qua ải hết).
 */
// Gốc đo lại ở main với nội dung Mùa 2 khóa (ca dưới), vì gốc trước đây (9362.5, 4525,
// 4975, 4112.5, 2437.5, 2350, 1962.5) chưa có các nguồn đã duyệt sau đó: lễ hằng năm (Noel tuần 7), vòng tuần 8 ô và
// Tân Thủ. Đo lại: tuần 1 tới 4 +6,7% so gốc cũ, cả 7 tuần +12,6% (tuần 5 Tuần Linh Thú +48%, tuần 7 Noel và Tuần Rương
// +70%). Từ đây test bắt lệch so với mốc này; kinh tế có Mùa 2 đo ở.
const BASE_WEEKS = [10395, 5770, 3596, 4762, 3618, 1996, 3335];
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const week = (day: number | null) => (day === null ? Infinity : Math.ceil(day / 7));

describe('vòng tuần: người không nạp 49 ngày (bot, cổng Banner Tuần ải 240)', () => {
  let run: BotRun;
  const gems: number[] = [];
  beforeAll(() => {
    run = simulateDays({ profile: 'f2p', days: DAYS, seed: 1, startAt: START, weeklyGate: GATE });
    for (const r of run.rows) gems[Math.floor((r.day - 1) / 7)] = (gems[Math.floor((r.day - 1) / 7)] ?? 0) + r.diamondsEarned;
    console.log(`[vòng tuần] Linh Thú có ngày ${run.petDay}, ngày 30 ${run.rows[29]!.petStar} sao, đủ 5 sao ngày ${run.petMaxStarDay}`);
    console.log(`[vòng tuần] UR đầu ngày ${run.firstUrDay}, Ấn đủ ngày ${run.anFullDay}, Thăng UR ngày ${run.ascendDay}; kim cương từng tuần ${gems.join(', ')} (gốc ${BASE_WEEKS.join(', ')}); phù kiếm ${run.rows.at(-1)!.ticketsEarned}`);
  }, 300_000);

  it('chạy hết, không âm, có quay Banner Tuần sau cổng', () => {
    expect(run.rows).toHaveLength(DAYS);
    expectNoNegative(run.state);
    expect(run.state.gacha.pulls['tuan'] ?? 0).toBeGreaterThan(60);
  });

  // Nhóm B, bot chơi đủ chế độ: một seed là may rủi gacha (seed 1 ra UR ngày 13, chỉ đổi đồ Đi Công Tác thì ngày 26),
  // nên xét trung vị 4 seed như mua2-tan-thu.test.ts, cùng ngưỡng tuần 3 tới 6, không seed nào quá tuần 6.
  // Tiệm Vàng Dư: 8 seed có tiệm trung vị ngày 30, không tiệm ngày 29,5; Phù Thường mua thêm đổi thứ tự số ngẫu nhiên
  // nên seed 2 từ ngày 35 sang ngày 45 dù vàng vẫn dư. Trần từng seed nới lên tuần 7, trung vị giữ nguyên.
  it('UR đầu tiên tuần 3 đến 6 (trung vị 4 seed, không seed nào quá tuần 7)', () => {
    const runs = [run, ...[2, 3, 4].map(seed => simulateDays({ profile: 'f2p', days: DAYS, seed, startAt: START, weeklyGate: GATE }))];
    const urWeeks = runs.map(r => week(r.firstUrDay)).sort((a, b) => a - b);
    console.log(`[vòng tuần] UR đầu tuần theo seed ${urWeeks.join(', ')}`);
    const median = (urWeeks[1]! + urWeeks[2]!) / 2;
    expect(median).toBeGreaterThanOrEqual(3);
    expect(median).toBeLessThanOrEqual(6);
    for (const w of urWeeks) expect(w).toBeLessThanOrEqual(7);
  }, 600_000);

  it('Ấn Thiên Mệnh gom đủ giá Thăng UR (60) khoảng tuần 6 đến 7', () => {
    expect(week(run.anFullDay)).toBeGreaterThanOrEqual(6);
    expect(week(run.anFullDay)).toBeLessThanOrEqual(7);
  });

  // Bot nuôi Linh Thú theo nguồn thật (bot.ts pet). Đo 60 ngày 3 seed: người không nạp
  // đủ 5 sao ngày 29 tới 49, đa số tuần 6; ngày 30 luôn có ít nhất 4 sao. Dùng lại lượt 49 ngày ở trên nên không tốn thêm thời gian.
  it('Linh Thú có từ ngày qua ải 55, ngày 30 ít nhất 4 sao, đủ 5 sao trong tuần 5 tới 7', () => {
    const open = run.rows.find(r => r.stage >= 55)!.day;
    expect(run.petDay).toBe(open);
    expect(run.rows[29]!.petStar).toBeGreaterThanOrEqual(4);
    expect(run.petMaxStarDay).not.toBeNull();
    expect(week(run.petMaxStarDay)).toBeGreaterThanOrEqual(5);
    expect(week(run.petMaxStarDay)).toBeLessThanOrEqual(7);
  });

  // Gốc BASE_WEEKS là trung bình seed 1 tới 4 nên đo cũng lấy trung bình 4 seed (App: một seed lệch tới 11,5%
  // trong khi trung bình 4 seed là +4,2% tuần 1 tới 4, +9,2% cả 7 tuần).
  // Gốc đo trước khi có Linh Thú nên phép so dùng bot tắt Linh Thú (pets: false). Linh Thú làm đội mạnh hơn, qua ải sớm
  // hơn (ải ngày 14 trung bình 191 lên 221) nên dồn kim cương qua ải lần đầu về tuần 1 tới 4 (+6,7% thành +15,0%, trung bình 4
  // seed) nhưng tổng 7 tuần gần như không đổi (+25,6% thành +26,5%): đó là dời sớm, không phải thêm nguồn. Ca riêng bên dưới giữ
  // điều đó: seed 1 có Linh Thú so với tắt Linh Thú, tổng 7 tuần lệch không quá 5%.
  const gemsOf = (r: BotRun) => {
    const g: number[] = [];
    for (const row of r.rows) g[Math.floor((row.day - 1) / 7)] = (g[Math.floor((row.day - 1) / 7)] ?? 0) + row.diamondsEarned;
    return g;
  };
  const off: number[][] = [];
  it('kim cương kiếm lệch không quá 10% so với trước đây (tuần 1 tới 4 và cả 7 tuần, trung bình seed 1 tới 4, tắt Linh Thú)', () => {
    // Gốc chỉ có 300 ải và roster 85, nên phép so khóa nội dung Mùa 2 (chương 11 tới 15 mở 28/12, ngày 43 của bot, cho lại
    // kim cương qua ải lần đầu ở tuần 7; tướng mùa vào hồ). Kinh tế có Mùa 2 đo ở.
    const FAR = '2099-01-01T05:00:00+07:00';
    const release = Object.fromEntries(['hero', 'chapter'].flatMap(k => Object.keys(releaseData[k as 'hero' | 'chapter']).map(id => [`${k}:${id}`, FAR])));
    setLiveEvents({ week: '2026-11-16', events: [], at: 0, release });
    try {
      // Bot chơi đủ sự kiện (Tân Thủ, Boss Sự Kiện); gốc đo ở khi bot chưa chơi các phần đó nên phép so
      // tắt fullEvents (mua2-tan-thu.test.ts so người mới có đủ sự kiện).
      for (const seed of [1, 2, 3, 4]) off.push(gemsOf(simulateDays({ profile: 'f2p', days: DAYS, seed, startAt: START, weeklyGate: GATE, pets: false, fullEvents: false })));
    } finally {
      setLiveEvents(null);
    }
    const avg = BASE_WEEKS.map((_, i) => sum(off.map(a => a[i] ?? 0)) / off.length);
    console.log(`[vòng tuần] kim cương trung bình 4 seed (tắt Linh Thú) ${avg.map(x => Math.round(x)).join(', ')}`);
    expect(Math.abs(sum(avg.slice(0, 4)) / sum(BASE_WEEKS.slice(0, 4)) - 1)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(sum(avg) / sum(BASE_WEEKS) - 1)).toBeLessThanOrEqual(0.1);
  }, 400_000);

  it('Linh Thú chỉ dời kim cương qua ải sớm hơn: tổng 7 tuần seed 1 lệch không quá 5% so với tắt Linh Thú', () => {
    // off[0] chạy với nội dung Mùa 2 khóa (ca trên), còn gems chạy nội dung thật, nên đo lại bản tắt Linh Thú cùng nội dung với gems.
    const base = gemsOf(simulateDays({ profile: 'f2p', days: DAYS, seed: 1, startAt: START, weeklyGate: GATE, pets: false }));
    console.log(`[vòng tuần] seed 1 kim cương 7 tuần có Linh Thú ${Math.round(sum(gems))}, tắt ${Math.round(sum(base))}`);
    expect(Math.abs(sum(gems) / sum(base) - 1)).toBeLessThanOrEqual(0.05);
  }, 300_000);
});
