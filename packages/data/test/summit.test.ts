// Giải Đỉnh Cao: summit.json hợp lệ, lịch tuần và giai đoạn, chia bảng kiểu rắn, vòng bảng, xếp hạng
// bảng, cây loại trực tiếp đủ 64 và thiếu người, seed và đầu vào trận, thưởng vòng, xu dự đoán, cân Tiệm Dự Đoán.
import { describe, expect, it } from 'vitest';
import {
  arenaData, itemOrder, shopById, shopData, summitAt, summitBattleInput, summitDailyCoins, summitData, summitGameInput,
  summitGameResult, summitGameSides, summitGamesOf, summitGroupCount, summitGroupMatches, summitGroups, summitKnockout,
  summitKnockoutStageOf, summitNextAt, summitNextRound, summitPayout, summitPredictUntil, summitReached, summitReward,
  summitSchedule, summitSeed, summitStandings, summitWeekOf, unlockData, validateSummit
} from '../src';
import type { SummitData, SummitMatchPlan, SummitStage } from '../src';

const items = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const shops = new Set(shopData.shops.map(s => s.id));
const check = (d: SummitData) => validateSummit(d, items, features, shops);
const d = summitData;
const HOUR = 3600000;
/** Mốc ms của giờ Việt Nam (UTC+7) ngày day, giờ h, phút m. */
const vn = (day: string, h: number, m = 0) => Date.parse(`${day}T00:00:00Z`) + (h - 7) * HOUR + m * 60000;
const WEEK = '2026-11-02';

/** Chạy trọn loại trực tiếp từ vòng đầu, người thắng do pick chọn; trả mọi vòng. */
function playOut(first: SummitMatchPlan[], pick: (m: SummitMatchPlan) => number = m => m.a): SummitMatchPlan[][] {
  const rounds: SummitMatchPlan[][] = [];
  let round = first;
  while (round.length > 0) {
    round = round.map(m => ({ ...m, winner: pick(m) }));
    rounds.push(round);
    round = summitNextRound(round, WEEK);
  }
  return rounds;
}

describe('summit.json', () => {
  it('hợp lệ, tính năng ải 75 cùng Đấu trường, xu chỉ dùng ở Tiệm Dự Đoán', () => {
    expect(check(d)).toEqual([]);
    expect(unlockData.features.find(f => f.id === d.feature)!.stage).toBe(75);
    expect(shopData.shops.filter(s => s.pool.some(g => g.price.item === d.predict.currency)).map(s => s.id)).toEqual([d.shop]);
  });

  it('bắt lỗi: lịch ngược, giờ trước đổi ngày, best of chẵn, predict hỏng, thưởng không tăng, shop lạ', () => {
    const has = (x: SummitData, msg: string) => expect(check(x).some(e => e.includes(msg)), msg).toBe(true);
    has({ ...d, schedule: { ...d.schedule, knockout: 4 } }, 'thứ tự ngày');
    has({ ...d, schedule: { ...d.schedule, groupHours: [3, 16, 20] } }, 'groupHours');
    has({ ...d, schedule: { ...d.schedule, knockoutHours: [12, 16] } }, 'knockoutHours');
    has({ ...d, schedule: { ...d.schedule, semiHour: 21 } }, 'chung kết sau bán kết');
    has({ ...d, finalBestOf: 2 }, 'finalBestOf');
    has({ ...d, predict: { ...d.predict, max: 5 } }, 'predict');
    has({ ...d, rewards: { ...d.rewards, semi: [{ item: 'kimcuong', qty: 100 }] } }, 'rewards.semi');
    has({ ...d, rewards: { ...d.rewards, group: [{ item: 'khong_co', qty: 1 }] } }, 'khong_co');
    has({ ...d, shop: 'khong_co' }, 'shop');
    has({ ...d, size: 32 }, '32');
  });
});

describe('lịch', () => {
  it('tuần theo ngày game thứ Hai, đổi lúc thứ Hai 05:00', () => {
    expect(summitWeekOf(vn('2026-11-06', 10))).toBe(WEEK);
    expect(summitWeekOf(vn('2026-11-02', 5))).toBe(WEEK);
    expect(summitWeekOf(vn('2026-11-02', 4, 59))).toBe('2026-10-26');
    expect(summitWeekOf(vn('2026-11-09', 4, 59))).toBe(WEEK);
    expect(summitWeekOf(vn('2026-11-09', 5))).toBe('2026-11-09');
  });

  it('giờ chốt, vòng bảng thứ Sáu, loại trực tiếp thứ Bảy, bán kết và chung kết Chủ Nhật 20:00', () => {
    const sc = summitSchedule(WEEK);
    expect(sc.startAt).toBe(vn('2026-11-02', 5));
    expect(sc.endAt).toBe(vn('2026-11-09', 5));
    expect(sc.lockAt).toBe(vn('2026-11-06', 5));
    expect(sc.groupAt).toEqual([vn('2026-11-06', 12), vn('2026-11-06', 16), vn('2026-11-06', 20)]);
    expect(sc.knockoutAt).toEqual({
      top32: vn('2026-11-07', 12), top16: vn('2026-11-07', 16), quarter: vn('2026-11-07', 20),
      semi: vn('2026-11-08', 16), final: vn('2026-11-08', 20)
    });
    expect(summitPredictUntil(sc.knockoutAt.final)).toBe(vn('2026-11-08', 19, 55));
  });

  it('giai đoạn và mốc kế đúng ranh', () => {
    const at = (day: string, h: number, m = 0) => summitAt(vn(day, h, m));
    expect(at('2026-11-02', 5)).toMatchObject({ week: WEEK, phase: 'idle', next: 'locked', nextAt: vn('2026-11-06', 5) });
    expect(at('2026-11-06', 4, 59).phase).toBe('idle');
    expect(at('2026-11-06', 5)).toMatchObject({ phase: 'locked', next: 'groups', nextAt: vn('2026-11-06', 12) });
    expect(at('2026-11-06', 12)).toMatchObject({ phase: 'groups', next: 'knockout', nextAt: vn('2026-11-07', 5) });
    expect(at('2026-11-07', 4, 59).phase).toBe('groups');
    expect(at('2026-11-07', 5)).toMatchObject({ phase: 'knockout', next: 'final', nextAt: vn('2026-11-08', 5) });
    expect(at('2026-11-08', 19, 59)).toMatchObject({ phase: 'final', next: 'done', nextAt: vn('2026-11-08', 20) });
    expect(at('2026-11-08', 20)).toMatchObject({ phase: 'done', next: 'idle', nextAt: vn('2026-11-09', 5) });
    expect(at('2026-11-09', 4, 59)).toMatchObject({ week: WEEK, phase: 'done' });
    expect(at('2026-11-09', 5)).toMatchObject({ week: '2026-11-09', phase: 'idle' });
    expect(summitNextAt(vn('2026-11-06', 13))).toBe(vn('2026-11-07', 5));
  });
});

describe('vòng bảng', () => {
  it('64 người: 16 bảng 4 người kiểu rắn, mỗi người đúng một bảng', () => {
    const g = summitGroups(64);
    expect(g).toHaveLength(16);
    expect(g.every(x => x.length === 4)).toBe(true);
    expect(g[0]).toEqual([0, 31, 32, 63]);
    expect(g[15]).toEqual([15, 16, 47, 48]);
    expect(g.flat().sort((a, b) => a - b)).toEqual([...Array(64).keys()]);
    // Tổng hạt giống mỗi bảng bằng nhau: bảng đều sức.
    expect(new Set(g.map(x => x.reduce((a, b) => a + b, 0))).size).toBe(1);
  });

  it('96 trận vòng tròn, mỗi cặp trong bảng một trận, ba lượt theo giờ, id duy nhất, a là hạt giống tốt hơn', () => {
    const g = summitGroups(64);
    const ms = summitGroupMatches(WEEK, g);
    expect(ms).toHaveLength(96);
    expect(new Set(ms.map(m => m.id)).size).toBe(96);
    expect(ms.every(m => m.a < m.b && m.stage === 'group' && m.winner === null)).toBe(true);
    const sc = summitSchedule(WEEK);
    for (let r = 0; r < 3; r++) {
      const round = ms.filter(m => m.at === sc.groupAt[r]);
      expect(round).toHaveLength(32);
      // Mỗi người đánh đúng một trận mỗi lượt.
      expect(new Set(round.flatMap(m => [m.a, m.b])).size).toBe(64);
      expect(round.every(m => m.predictUntil === sc.groupAt[r]! - d.predict.closeMinutes * 60000)).toBe(true);
    }
    const a = ms.filter(m => m.id.startsWith('A')).map(m => `${m.a}-${m.b}`).sort();
    expect(a).toEqual(['0-31', '0-32', '0-63', '31-32', '31-63', '32-63'].sort());
    expect(ms[0]!.id).toBe('A1-1');
    // Lượt cuối hai người mạnh nhất bảng gặp nhau.
    expect(ms.find(m => m.id === 'A3-1')).toMatchObject({ a: 0, b: 31 });
  });

  it('xếp hạng bảng: thắng, rồi tổng tướng còn sống, rồi thời gian trận thắng, rồi hạt giống', () => {
    const members = [0, 1, 2, 3];
    const res = [
      { a: 0, b: 3, winner: 3, aliveA: 0, aliveB: 2, time: 40 },
      { a: 1, b: 2, winner: 1, aliveA: 3, aliveB: 0, time: 30 },
      { a: 0, b: 2, winner: 0, aliveA: 4, aliveB: 0, time: 35 },
      { a: 1, b: 3, winner: 1, aliveA: 1, aliveB: 0, time: 50 },
      { a: 0, b: 1, winner: 0, aliveA: 1, aliveB: 0, time: 60 },
      { a: 2, b: 3, winner: 3, aliveA: 0, aliveB: 2, time: 45 }
    ];
    const st = summitStandings(members, res);
    // 0, 1, 3 đều 2 thắng; tướng còn sống 0: 5, 1: 4, 3: 4; 1 và 3 bằng thì 1 đứng trên vì thời gian thắng 80 ít hơn 85.
    expect(st.map(s => s.seed)).toEqual([0, 1, 3, 2]);
    expect(st[0]).toEqual({ seed: 0, wins: 2, losses: 1, alive: 5, time: 95 });
    expect(st[1]).toMatchObject({ seed: 1, wins: 2, alive: 4, time: 80 });
    expect(st[2]).toMatchObject({ seed: 3, wins: 2, alive: 4, time: 85 });
    // Bằng hết thì hạt giống nhỏ hơn đứng trên; trận ngoài bảng bị bỏ qua.
    expect(summitStandings([5, 4], [{ a: 4, b: 9, winner: 4, aliveA: 3, aliveB: 0, time: 10 }]).map(s => s.seed)).toEqual([4, 5]);
  });
});

describe('loại trực tiếp', () => {
  it('đủ 64: vòng 32 nhất gặp nhì bảng kế bên, nhất nhì một bảng ở hai nửa, chạy tới chung kết', () => {
    const g = summitGroups(64);
    const ko = summitKnockout(g, WEEK);
    expect(ko).toHaveLength(16);
    expect(ko.map(m => m.id)).toEqual([...Array(16).keys()].map(i => `top32-${i + 1}`));
    // A1 (0) gặp B2 (30), nửa dưới B1 (1) gặp A2 (31).
    expect(ko[0]).toMatchObject({ a: 0, b: 30, stage: 'top32', at: summitSchedule(WEEK).knockoutAt.top32 });
    expect(ko[8]).toMatchObject({ a: 1, b: 31 });
    expect(new Set(ko.flatMap(m => [m.a, m.b])).size).toBe(32);
    const top = new Set(ko.slice(0, 8).flatMap(m => [m.a, m.b]));
    for (const grp of g) expect(top.has(grp[0]!) !== top.has(grp[1]!)).toBe(true);
    const rounds = playOut(ko);
    expect(rounds.map(r => r.length)).toEqual([16, 8, 4, 2, 1]);
    expect(rounds.map(r => r[0]!.stage)).toEqual(['top32', 'top16', 'quarter', 'semi', 'final']);
    expect(rounds[4]![0]).toMatchObject({ id: 'final-1', a: 0, b: 1, at: vn('2026-11-08', 20) });
    expect(rounds[3]!.map(m => m.id)).toEqual(['semi-1', 'semi-2']);
    // Vòng chưa đánh xong không sinh vòng kế; chung kết không có vòng kế.
    expect(summitNextRound(ko, WEEK)).toEqual([]);
    expect(summitNextRound(rounds[4]!, WEEK)).toEqual([]);
  });

  it('thiếu người: ít bảng hơn, loại trực tiếp bắt đầu muộn, giờ theo vòng', () => {
    expect([64, 63, 50, 32, 31, 20, 16, 10, 8, 5, 4, 3, 2, 1, 0].map(n => summitGroupCount(n)))
      .toEqual([16, 16, 16, 16, 8, 8, 8, 4, 4, 2, 2, 1, 1, 0, 0]);
    expect([32, 16, 8, 4, 2].map(summitKnockoutStageOf)).toEqual(['top32', 'top16', 'quarter', 'semi', 'final']);
    for (const n of [50, 33, 20, 9, 5, 3, 2]) {
      const g = summitGroups(n);
      expect(g.flat().sort((a, b) => a - b), `n=${n}`).toEqual([...Array(n).keys()]);
      expect(g.every(x => x.length >= 2 && x.length <= 4), `n=${n}`).toBe(true);
      const ms = summitGroupMatches(WEEK, g);
      const pairs = g.reduce((s, x) => s + (x.length * (x.length - 1)) / 2, 0);
      expect(ms, `n=${n}`).toHaveLength(pairs);
      expect(new Set(ms.map(m => m.id)).size).toBe(ms.length);
      const rounds = playOut(summitKnockout(g, WEEK));
      expect(rounds[rounds.length - 1]!.map(m => m.stage), `n=${n}`).toEqual(['final']);
      expect(new Set(rounds[0]!.flatMap(m => [m.a, m.b])).size).toBe(g.length * 2);
    }
    const ko20 = summitKnockout(summitGroups(20), WEEK);
    expect(ko20).toHaveLength(8);
    expect(ko20[0]).toMatchObject({ id: 'top16-1', stage: 'top16', at: vn('2026-11-07', 16) });
    expect(summitKnockout(summitGroups(3), WEEK)).toEqual([expect.objectContaining({ id: 'final-1', a: 0, b: 1 })]);
    expect(summitGroups(1)).toEqual([]);
    expect(summitKnockout([], WEEK)).toEqual([]);
  });

  it('vòng xa nhất của từng người', () => {
    const g = summitGroups(64);
    const rounds = playOut(summitKnockout(g, WEEK));
    const all = rounds.flat();
    expect(summitReached(0, all)).toBe('champion');
    expect(summitReached(1, all)).toBe('final');
    expect(summitReached(30, all)).toBe('top32');
    expect(summitReached(63, all)).toBe('group');
    const count = new Map<SummitStage, number>();
    for (let s = 0; s < 64; s++) count.set(summitReached(s, all), (count.get(summitReached(s, all)) ?? 0) + 1);
    expect(Object.fromEntries(count)).toEqual({ champion: 1, final: 1, semi: 2, quarter: 4, top16: 8, top32: 16, group: 32 });
  });
});

describe('trận', () => {
  it('seed tất định theo tuần, trận, ván và salt', () => {
    const s = summitSeed(WEEK, 'A1-1', 0, 'muoi');
    expect(summitSeed(WEEK, 'A1-1', 0, 'muoi')).toBe(s);
    expect(summitSeed(WEEK, 'A1-2', 0, 'muoi')).not.toBe(s);
    expect(summitSeed('2026-11-09', 'A1-1', 0, 'muoi')).not.toBe(s);
    expect(summitSeed(WEEK, 'A1-1', 1, 'muoi')).not.toBe(s);
    expect(summitSeed(WEEK, 'A1-1', 0, 'tieu')).not.toBe(s);
  });

  it('chung kết 3 ván cần 2, trận khác 1 ván; ván chẵn a đứng phải, ván lẻ đổi bên', () => {
    expect(summitGamesOf('final')).toEqual({ bestOf: 3, need: 2 });
    expect(summitGamesOf('semi')).toEqual({ bestOf: 1, need: 1 });
    expect(summitGameSides({ a: 2, b: 9 }, 0)).toEqual({ left: 9, right: 2 });
    expect(summitGameSides({ a: 2, b: 9 }, 1)).toEqual({ left: 2, right: 9 });
  });

  it('đầu vào trận theo luật Đấu trường, hai phe Hợp Kích; kết quả đọc đúng bên', () => {
    const unit = (heroId: string) => ({ heroId, level: 1, star: 1, cell: 0 } as never);
    const input = summitBattleInput([unit('x')], [unit('y')], 7);
    expect(input).toMatchObject({ seed: 7, mode: 'arena', maxTime: arenaData.maxTime, left: { combo: true }, right: { combo: true } });
    expect(input.modifiers).toEqual(arenaData.modifiers);
    const g = summitGameInput(WEEK, 'muoi', { id: 'final-1', a: 0, b: 1 }, 1, s => [unit(`h${s}`)]);
    expect(g).toMatchObject({ left: 0, right: 1 });
    expect(g.input.seed).toBe(summitSeed(WEEK, 'final-1', 1, 'muoi'));
    expect((g.input.left.units[0] as { heroId: string }).heroId).toBe('h0');
    const log = {
      winner: 0 as const, duration: 41.234,
      units: [
        { uid: 'l1', side: 0, spawn: undefined }, { uid: 'l2', side: 0 }, { uid: 'l3', side: 0, spawn: 'summon' }, { uid: 'r1', side: 1 }
      ] as never,
      finalHp: { l1: 100, l2: 0, l3: 50, r1: 0 }
    };
    // Ván 0: b (9) bên trái thắng, còn 1 tướng (đơn vị triệu hồi không tính).
    expect(summitGameResult({ a: 2, b: 9 }, 0, log)).toEqual({ a: 2, b: 9, winner: 9, aliveA: 0, aliveB: 1, time: 41.23 });
    expect(summitGameResult({ a: 2, b: 9 }, 1, log)).toMatchObject({ winner: 2, aliveA: 1, aliveB: 0 });
  });
});

describe('thưởng và xu dự đoán', () => {
  it('thưởng theo vòng, vô địch có khung', () => {
    expect(summitReward('champion')).toEqual([{ item: 'kimcuong', qty: 1500 }, { item: 'khung_vodich', qty: 1 }]);
    expect(summitReward('group')).toEqual([{ item: 'kimcuong', qty: 150 }]);
    // Bản sao: sửa kết quả không đổi dữ liệu.
    summitReward('group')[0]!.qty = 1;
    expect(d.rewards.group[0]!.qty).toBe(150);
  });

  it('trả xu: đúng gấp đôi, sai mất', () => {
    expect(summitPayout(50, true)).toBe(100);
    expect(summitPayout(50, false)).toBe(0);
  });

  it('xu mỗi ngày có trần', () => {
    expect(summitDailyCoins(0)).toBe(100);
    expect(summitDailyCoins(450)).toBe(50);
    expect(summitDailyCoins(500)).toBe(0);
    expect(summitDailyCoins(900)).toBe(0);
  });
});

// Cân Tiệm Dự Đoán ($comment của summit.json). Người chăm: vào game mỗi ngày (7 x daily, chưa chạm trần vì tiêu xu
// cuối tuần), đặt hết xu vào các lượt thứ Sáu, thứ Bảy, Chủ Nhật, trúng tỷ lệ p; xu kỳ vọng sau mỗi lượt nhân 2p.
describe('cân Tiệm Dự Đoán', () => {
  const shop = shopById[d.shop]!;
  const total = shop.pool.reduce((s, x) => s + x.price.qty * x.limit, 0);
  const income = (p: number) => {
    const sc = summitSchedule(WEEK);
    const slots = [...sc.groupAt, sc.knockoutAt.top32, sc.knockoutAt.top16, sc.knockoutAt.quarter, sc.knockoutAt.semi, sc.knockoutAt.final];
    // Số trận mỗi lượt giới hạn tiền đặt: lượt bảng 32, vòng 32 16, vòng 16 8, tứ kết 4, bán kết 2, chung kết 1.
    const matches = [32, 32, 32, 16, 8, 4, 2, 1];
    let coins = 5 * d.predict.daily;
    let day = 5;
    slots.forEach((t, i) => {
      const dow = new Date(t + 7 * HOUR).getUTCDay();
      if (dow !== day) { coins += d.predict.daily; day = dow; }
      const bet = Math.min(coins, matches[i]! * d.predict.max);
      coins += bet * (2 * p - 1);
    });
    return coins;
  };

  it('tiệm tuần, tiền xu dự đoán, quà nhỏ, không bán kim cương hay mảnh SSR', () => {
    expect(shop.refresh.kind).toBe('weekly');
    expect(shop.feature).toBe(d.feature);
    expect(shop.pool.every(x => x.price.item === d.predict.currency && x.limit > 0)).toBe(true);
    for (const item of ['vang', 'da_dotpha', 'phu_thuong', 'manh_r']) expect(shop.pool.some(x => x.item === item), item).toBe(true);
    const banned = ['kimcuong', 'manh_ssr', 'manh_sr', 'phu_thienthu', 'phu_phe', 'linh_thucthinh', 'tinh_sieuviet', 'khung_vodich'];
    expect(shop.pool.filter(x => banned.includes(x.item ?? '') || x.shard === 'SSR' || x.shard === 'SR' || x.equip)).toEqual([]);
  });

  it('người trúng một nửa mua phần lớn tiệm trong một tuần, người trúng 65% mua sạch', () => {
    expect(income(0.5)).toBe(7 * d.predict.daily);
    const ratio = total / income(0.5);
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThanOrEqual(1.3);
    expect(income(0.65)).toBeGreaterThan(total);
  });
});
