import { describe, expect, it } from 'vitest';
import { campaign, economy, equipment, idleChapter, idleData, idleRate, MAX_STAGE, progression, stageChapterId, validateIdle } from '../src';
import type { IdleData } from '../src';
declare const console: { log(...a: unknown[]): void };

const PER = campaign.stagesPerChapter;
const rateAt = (stage: number) => idleRate(stage, stageChapterId(stage), PER);

describe('Treo máy v2 (idle.json)', () => {
  it('hợp lệ', () => {
    expect(validateIdle(idleData, equipment.tiers.length)).toEqual([]);
  });

  it('trần 12 giờ, 24 giờ từ chương 5, nhận nhanh 2 giờ, 1 lượt miễn phí rồi giá 50, 100, 200, quảng cáo 2 lần x2', () => {
    for (let ch = 1; ch <= 10; ch++) expect(idleChapter(ch).capHours).toBe(ch >= 5 ? 24 : 12);
    expect(idleData.quick).toEqual({ hours: 2, free: 1, gem: [50, 100, 200] });
    expect(idleData.ad).toEqual({ perDay: 2, mult: 2 });
  });

  it('Đá Đột Phá chỉ từ chương 2', () => {
    expect(rateAt(0).breakStones).toBe(0);
    expect(rateAt(PER).breakStones).toBe(0);
    expect(rateAt(PER + 1).breakStones).toBeGreaterThan(0);
  });

  it('thưởng mỗi phút không giảm theo ải, ải đầu và cuối chương đúng hai đầu bảng', () => {
    let prev = rateAt(0);
    for (let s = 1; s <= MAX_STAGE; s++) {
      const r = rateAt(s);
      for (const k of ['gold', 'exp', 'breakStones', 'stones', 'capHours'] as const) expect(r[k]).toBeGreaterThanOrEqual(prev[k] - 1e-9);
      prev = r;
    }
    const ch3 = idleChapter(3);
    expect(rateAt(2 * PER + 1).gold).toBe(ch3.gold[0]);
    expect(rateAt(3 * PER).exp).toBe(ch3.exp[1]);
    expect(rateAt(0).gold).toBe(idleChapter(1).gold[0]);
  });

  it('validateIdle bắt lỗi số liệu', () => {
    const bad: IdleData = JSON.parse(JSON.stringify(idleData));
    bad.quick.gem = [100, 50];
    bad.quick.free = -1;
    bad.ad.mult = 0;
    bad.chapters[1]!.exp = [10, 5];
    bad.chapters[2]!.capHours = 0;
    bad.chapters[3]!.breakStones = 0;
    const errs = validateIdle(bad, equipment.tiers.length);
    expect(errs.some(e => e.includes('quick.gem'))).toBe(true);
    expect(errs.some(e => e.includes('quick.free'))).toBe(true);
    expect(errs.some(e => e.includes('ad.mult'))).toBe(true);
    expect(errs.some(e => e.includes('chương 2: exp'))).toBe(true);
    expect(errs.some(e => e.includes('chương 3: capHours'))).toBe(true);
    expect(errs.some(e => e.includes('chương 4: breakStones'))).toBe(true);
  });
});

/**
 * Bảng tính kinh nghiệm theo ngày. Giả định người chơi chăm của bảng: nhận treo máy 2 lần 12 giờ mỗi ngày,
 * cả hai lần xem quảng cáo nhân đôi (idle.ad.perDay lần x idle.ad.mult lấy đây làm chuẩn vì bot chơi
 * như vậy; Bỏ Quảng Cáo cho cùng kết quả), không nhận nhanh, không tính rương chương, Lò Luyện hay nhiệm vụ. Không xem quảng cáo
 * thì kinh nghiệm, vàng treo máy còn một nửa.
 * Ải cao nhất lúc nhận nội suy tuyến tính theo mốc: hết chương 1 cuối ngày 1, chương 3 ngày 3,
 * chương 5 ngày 7, chương 7 ngày 14, chương 10 ngày 30. Cả đội 5 tướng lên đều, đột phá khi đủ đá.
 *
 * Đá Đột Phá cộng theo kỳ vọng vì core quay phần lẻ mỗi lần nhận (đá không nhân quảng cáo trong bảng này). Kết quả với idle.json
 * hiện tại (chạy với --silent=false để in):
 *   ngày  ải   kinh nghiệm  cấp  Đá Đột Phá  vàng treo máy  vàng cần cho cấp
 *   1     30         86.360   12           0        137.048            87.970
 *   2     60        436.924   20          11        660.810           347.520   (cấp 20 chờ đá đột phá)
 *   3     90      1.039.736   30          25      1.565.030           981.580
 *   5     120     2.518.464   40          54      3.786.400         2.140.395
 *   7     150     4.187.470   50          83      6.286.634         3.758.075
 *   10    176     6.855.436   60         128     10.301.546         6.161.735
 *   14    210    10.581.802   71         191     15.893.258         9.436.120
 *   21    249    17.689.280   80         304     26.537.576        13.038.980   (cấp 80 chờ đá đột phá)
 *   30    300    28.132.492  100         457     42.207.688        23.333.655
 * Nhận nhanh (lần 2 giờ) là phần thêm cho người chơi chăm, không tính ở đây; bot tính đủ mọi nguồn.
 */
const DAY_STAGE: [number, number][] = [[0, 0], [1, 30], [3, 90], [7, 150], [14, 210], [30, 300]];
const TEAM = 5;

function stageAtDay(day: number): number {
  for (let i = 1; i < DAY_STAGE.length; i++) {
    const [d0, s0] = DAY_STAGE[i - 1]!;
    const [d1, s1] = DAY_STAGE[i]!;
    if (day <= d1) return Math.round(s0 + ((s1 - s0) * (day - d0)) / (d1 - d0));
  }
  return DAY_STAGE[DAY_STAGE.length - 1]![1];
}

const expCost = (lv: number) => Math.round(progression.level.expBase * lv ** progression.level.expExp);
const goldCost = (lv: number) => Math.round(progression.level.goldBase * lv ** progression.level.goldExp);

/** Cấp cả đội đạt được với tổng kinh nghiệm và Đá Đột Phá (vàng không chặn), kèm vàng đã tiêu để tới cấp đó. */
function teamLevel(exp: number, stones: number) {
  const bt = progression.breakthrough;
  let lv = 1, gold = 0;
  for (;;) {
    if (lv % bt.every === 0) {
      const k = lv / bt.every - 1;
      const need = (bt.stones[k] ?? Infinity) * TEAM;
      if (stones < need) break;
      stones -= need;
      gold += (bt.gold[k] ?? 0) * TEAM;
      lv++;
      continue;
    }
    const need = expCost(lv) * TEAM;
    if (exp < need) break;
    exp -= need;
    gold += goldCost(lv) * TEAM;
    lv++;
  }
  return { lv, gold };
}

function simulate(days: number) {
  const rows: { day: number; stage: number; exp: number; level: number; stones: number; gold: number; goldNeed: number }[] = [];
  let exp = economy.starter.items['kinhnghiem'] ?? 0, stones = 0, gold = 0;
  for (let half = 1; half <= days * 2; half++) {
    const day = half / 2;
    const stage = stageAtDay(day);
    const r = rateAt(stage);
    const minutes = Math.min(12, r.capHours) * 60;
    // Lần nhận thứ 1 hay 2 trong ngày; idle.ad.perDay lần đầu mỗi ngày được nhân đôi.
    const ad = (half % 2 === 1 ? 1 : 2) <= idleData.ad.perDay ? idleData.ad.mult : 1;
    exp += Math.floor(minutes * r.exp) * ad;
    gold += Math.floor(minutes * r.gold) * ad;
    stones += minutes * r.breakStones; // core rơi đá theo kỳ vọng (phần lẻ quay một lần), cộng dồn đúng kỳ vọng
    if (Number.isInteger(day)) {
      const t = teamLevel(exp, Math.floor(stones));
      rows.push({ day, stage, exp, level: t.lv, stones: Math.floor(stones), gold, goldNeed: t.gold });
    }
  }
  return rows;
}

describe('Kinh nghiệm treo máy theo ngày', () => {
  const rows = simulate(30);
  const at = (d: number) => rows.find(r => r.day === d)!;

  it('in bảng', () => {
    const f = (n: number) => Math.round(n).toLocaleString('vi-VN');
    const lines = ['ngày  ải   kinh nghiệm  cấp  Đá Đột Phá  vàng treo máy  vàng cần cho cấp'];
    for (const d of [1, 2, 3, 5, 7, 10, 14, 21, 30]) {
      const r = at(d);
      lines.push(`${String(d).padEnd(5)} ${String(r.stage).padEnd(4)} ${f(r.exp).padStart(12)}  ${String(r.level).padStart(3)}  ${String(r.stones).padStart(10)}  ${f(r.gold).padStart(13)}  ${f(r.goldNeed).padStart(16)}`);
    }
    console.log(lines.join('\n'));
    expect(rows).toHaveLength(30);
  });

  it('đội 5 tướng khoảng cấp 12 cuối ngày 1, 30 ngày 3, 50 ngày 7', () => {
    expect(at(1).level).toBeGreaterThanOrEqual(11);
    expect(at(1).level).toBeLessThanOrEqual(14);
    expect(at(3).level).toBeGreaterThanOrEqual(28);
    expect(at(3).level).toBeLessThanOrEqual(33);
    expect(at(7).level).toBeGreaterThanOrEqual(48);
    expect(at(7).level).toBeLessThanOrEqual(53);
    expect(at(14).level).toBeGreaterThanOrEqual(66);
    expect(at(30).level).toBeGreaterThanOrEqual(95);
  });

  it('Đá Đột Phá đủ cho các mốc đột phá tương ứng, không thừa quá 30%', () => {
    const bt = progression.breakthrough;
    const needFor = (lv: number) => {
      let n = 0;
      for (let k = 0; (k + 1) * bt.every < lv; k++) n += bt.stones[k]! * TEAM;
      return n;
    };
    for (const [d, lv] of [[3, 30], [7, 50], [14, 70], [30, 100]] as const) {
      expect(at(d).stones).toBeGreaterThanOrEqual(needFor(lv));
      expect(at(d).stones).toBeLessThanOrEqual(needFor(lv) * 1.3);
    }
  });

  it('vàng treo máy đủ trả chi phí lên cấp và đột phá (vàng không là nút thắt)', () => {
    for (const d of [1, 3, 7, 14, 30]) expect(at(d).gold).toBeGreaterThanOrEqual(at(d).goldNeed);
  });
});
