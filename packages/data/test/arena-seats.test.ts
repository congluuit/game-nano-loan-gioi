// Đấu trường bậc thang: hàm seat* của arena.ts và bot ghế của arena_bots.ts. Biên của bộ đối thủ (hạng 1, 2, top 20,
// 1.000, 1.001, 5.000, chưa vào), độ rộng khoảng, ngày chơi theo ghế, tăng lực theo tuần, thưởng ngày, kỷ lục, mùa, khóa ngày 21:00
// giờ Việt Nam, dải, bot tất định có UR ở top 10 và tên không trùng. Cân bằng bằng sim ở arena-seats-balance.test.ts.
import { describe, expect, it } from 'vitest';
import { activeFormations, teamPower } from '@nxt/sim';
import {
  arenaData, content, formations, heroes, itemOrder, seatBand, seatBandIndex, seatBestReward, seatBot, seatBotDay, seatBotGrowth, seatBotName,
  seatBotUr, seatDailyReward, seatDayKey, seatNextDailyAt, seatOfDay, seatSeasonReward, seatSpan, seatTargets, unlockData, validateArena
} from '../src';
import type { ArenaData, Reward } from '../src';

const itemIds = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const S = arenaData.seats;
const clone = () => JSON.parse(JSON.stringify(arenaData)) as ArenaData;
const qty = (r: Reward, item: string) => r.reduce((a, x) => a + (x.item === item ? x.qty : 0), 0);
const gems = (r: Reward) => qty(r, 'kimcuong');

/** Bộ đối thủ hợp lệ: giảm dần (ô 0 gần nhất), không trùng, đều trên mình (ngoài bảng: trong bảng), không dưới 1. */
function checkTargets(rank: number, seed: number) {
  const t = seatTargets(rank, seed);
  const top = rank > 0 && rank <= S.size ? rank - 1 : S.size;
  for (let i = 0; i < t.length; i++) {
    expect(t[i]).toBeGreaterThanOrEqual(1);
    expect(t[i]).toBeLessThanOrEqual(top);
    if (i > 0) expect(t[i]).toBeLessThan(t[i - 1]!);
  }
  return t;
}

describe('arena.json khối seats', () => {
  it('validateArena sạch', () => {
    expect(validateArena(arenaData, itemIds, features)).toEqual([]);
  });

  it('validateArena bắt dải thiếu, curve không tăng, daily thiếu dòng 0, best không tăng', () => {
    const cases: [(d: ArenaData) => void, string][] = [
      [d => { d.seats.bands = d.seats.bands.slice(1); }, 'seats.bands'],
      [d => { d.seats.bands[0]!.id = 'khong_co'; }, 'thiếu thưởng mùa khong_co'],
      [d => { d.seats.curve[2]!.rank = d.seats.curve[1]!.rank; }, 'seats.curve'],
      [d => { d.seats.daily = d.seats.daily.slice(0, -1); }, 'maxRank 0'],
      [d => { d.seats.best = [...d.seats.best].reverse(); }, 'seats.best'],
      [d => { d.seats.dayRef[1]!.day = 1; }, 'seats.dayRef']
    ];
    for (const [edit, msg] of cases) {
      const d = clone();
      edit(d);
      expect(validateArena(d, itemIds, features).some(e => e.includes(msg)), msg).toBe(true);
    }
  });

  it('dải theo hạng: Thiên Thư 1 tới 10, Kim Cương 11 tới 50, Bạch Kim tới 150, Vàng tới 400, Bạc tới 1.000, Đồng ngoài bảng', () => {
    const want: [number, string][] = [
      [1, 'thienthu'], [10, 'thienthu'], [11, 'kimcuong'], [50, 'kimcuong'], [51, 'bachkim'], [150, 'bachkim'], [151, 'vang'],
      [400, 'vang'], [401, 'bac'], [1000, 'bac'], [1001, 'dong'], [5000, 'dong'], [0, 'dong']
    ];
    for (const [rank, id] of want) expect(seatBand(rank).id, `hạng ${rank}`).toBe(id);
    expect(seatBandIndex(1)).toBe(0);
    expect(seatBandIndex(0)).toBe(S.bands.length - 1);
    expect(seatSeasonReward(0).band.id).toBe('dong');
    expect(seatSeasonReward(5).reward).toEqual(arenaData.season.rewards['thienthu']);
  });
});

describe('bộ đối thủ seatTargets', () => {
  it('độ rộng khoảng: top 20 là 4, trong bảng max(10, 15%), ngoài bảng và chưa vào 50', () => {
    expect(seatSpan(1)).toBe(S.picks);
    expect(seatSpan(20)).toBe(S.picks);
    expect(seatSpan(21)).toBe(10);
    expect(seatSpan(66)).toBe(10);
    expect(seatSpan(100)).toBe(15);
    expect(seatSpan(1000)).toBe(150);
    expect(seatSpan(1001)).toBe(S.outsideSpan);
    expect(seatSpan(0)).toBe(S.outsideSpan);
  });

  it('hạng 1 không có đối thủ; hạng 2 chỉ có hạng 1; top 20 thấy đúng 4 người ngay trên', () => {
    expect(seatTargets(1, 7)).toEqual([]);
    expect(seatTargets(2, 7)).toEqual([1]);
    expect(seatTargets(3, 7)).toEqual([2, 1]);
    expect(seatTargets(5, 7)).toEqual([4, 3, 2, 1]);
    expect(seatTargets(20, 99)).toEqual([19, 18, 17, 16]);
    expect(seatTargets(12, 3)).toEqual([11, 10, 9, 8]);
  });

  it('hạng 21, 1.000: 4 ô trong khoảng, chia từ gần tới xa, ô cuối là nhảy cóc ở phần tư xa nhất', () => {
    for (const rank of [21, 100, 500, 1000]) {
      const span = seatSpan(rank);
      for (let seed = 1; seed <= 40; seed++) {
        const t = checkTargets(rank, seed);
        expect(t).toHaveLength(4);
        expect(t[3]!).toBeGreaterThanOrEqual(rank - span);
        expect(t[3]!).toBeLessThanOrEqual(rank - Math.floor((3 * span) / 4));
        expect(t[0]!).toBeGreaterThan(rank - Math.ceil(span / 4) - 1);
      }
    }
  });

  it('ngoài bảng (1.001, 5.000, chưa vào) thấy 50 ghế cuối bảng 951 tới 1.000', () => {
    for (const rank of [0, 1001, 1002, 5000]) {
      for (let seed = 1; seed <= 30; seed++) {
        const t = checkTargets(rank, seed);
        expect(t).toHaveLength(4);
        for (const x of t) {
          expect(x).toBeGreaterThanOrEqual(S.size - S.outsideSpan + 1);
          expect(x).toBeLessThanOrEqual(S.size);
        }
      }
    }
  });

  it('mọi hạng từ 1 tới 1.100 với nhiều seed: giảm dần, không trùng, đều nằm trên mình', () => {
    for (let rank = 1; rank <= 1100; rank++) for (const seed of [1, 2, 977, 123456789]) checkTargets(rank, seed);
  });

  it('cùng seed cùng bộ; seed khác ra bộ khác', () => {
    expect(seatTargets(500, 42)).toEqual(seatTargets(500, 42));
    for (const rank of [30, 300, 1000, 0]) {
      const sets = new Set(Array.from({ length: 20 }, (_, i) => seatTargets(rank, i + 1).join(',')));
      expect(sets.size, `hạng ${rank}`).toBeGreaterThan(10);
    }
  });
});

describe('ngày chơi theo ghế, tăng lực theo tuần', () => {
  it('seatBotDay theo curve, giảm dần theo ghế; seatOfDay là nghịch đảo', () => {
    for (const c of S.curve) expect(seatBotDay(c.rank)).toBeCloseTo(c.day, 6);
    expect(seatBotDay(0)).toBe(S.curve[0]!.day);
    expect(seatBotDay(5000)).toBe(S.curve[S.curve.length - 1]!.day);
    for (let s = 2; s <= S.size; s++) expect(seatBotDay(s)).toBeLessThanOrEqual(seatBotDay(s - 1));
    for (const s of [1, 7, 33, 120, 640, 1000]) expect(Math.abs(seatOfDay(seatBotDay(s)) - s)).toBeLessThanOrEqual(Math.max(1, s * 0.01));
    expect(seatOfDay(100)).toBe(1);
    expect(seatOfDay(1)).toBe(S.size);
  });

  it('seatBotGrowth: mặc định 1; có hệ số thì cộng theo tuần trọn từ openDay cho ghế tới growthTop', () => {
    expect(seatBotGrowth(1, '2027-06-01')).toBe(1);
    const d = clone();
    d.seats.growthPerWeek = 0.02;
    expect(seatBotGrowth(1, d.seats.openDay, d)).toBe(1);
    expect(seatBotGrowth(1, '2026-11-01', d)).toBe(1);
    const three = new Date(Date.parse(`${d.seats.openDay}T00:00:00Z`) + 3 * 7 * 86400000 + 86400000).toISOString().slice(0, 10);
    expect(seatBotGrowth(d.seats.growthTop, three, d)).toBeCloseTo(1.06, 9);
    expect(seatBotGrowth(d.seats.growthTop + 1, three, d)).toBe(1);
    expect(seatBotGrowth(1, 'hỏng', d)).toBe(1);
  });
});

describe('thưởng ngày, kỷ lục, khóa ngày 21:00', () => {
  it('thưởng ngày theo hạng: chưa vào không có, ngoài bảng dòng cuối, hạng cao không ít hơn hạng thấp', () => {
    expect(seatDailyReward(0)).toEqual([]);
    expect(seatDailyReward(1)).toEqual(S.daily[0]!.reward);
    expect(seatDailyReward(2)).toEqual(S.daily[1]!.reward);
    expect(seatDailyReward(1000)).toEqual(S.daily.find(x => x.maxRank === 1000)!.reward);
    expect(seatDailyReward(1001)).toEqual(S.daily[S.daily.length - 1]!.reward);
    expect(seatDailyReward(5000)).toEqual(S.daily[S.daily.length - 1]!.reward);
    for (let r = 2; r <= 1001; r++) {
      expect(gems(seatDailyReward(r))).toBeLessThanOrEqual(gems(seatDailyReward(r - 1)));
      expect(qty(seatDailyReward(r), arenaData.currency)).toBeLessThanOrEqual(qty(seatDailyReward(r - 1), arenaData.currency));
    }
  });

  it('kỷ lục: từ ngoài bảng lên hạng 1 khoảng 3.000 kim cương, cộng dồn theo đoạn, không vượt thì rỗng', () => {
    const top = gems(seatBestReward(0, 1));
    expect(top).toBeGreaterThanOrEqual(2700);
    expect(top).toBeLessThanOrEqual(3300);
    expect(seatBestReward(0, 1001)).toEqual([]);
    expect(seatBestReward(0, 5000)).toEqual([]);
    expect(seatBestReward(10, 20)).toEqual([]);
    expect(seatBestReward(7, 7)).toEqual([]);
    expect(gems(seatBestReward(0, 1000))).toBeGreaterThan(0);
    expect(gems(seatBestReward(11, 1))).toBe(10 * S.best[0]!.gems);
    let sum = 0;
    let prev = 0;
    for (const r of [1000, 951, 600, 200, 101, 100, 37, 11, 10, 3, 1]) {
      sum += gems(seatBestReward(prev, r));
      prev = r;
    }
    expect(Math.abs(sum - top)).toBeLessThanOrEqual(11);
  });

  it('khóa ngày đổi đúng 21:00 giờ Việt Nam (14:00 UTC); lần chốt kế tiếp sau now không quá một ngày', () => {
    const t = (iso: string) => Date.parse(iso);
    expect(seatDayKey(t('2026-11-16T13:59:59.999Z'))).toBe('2026-11-15');
    expect(seatDayKey(t('2026-11-16T14:00:00.000Z'))).toBe('2026-11-16');
    expect(seatDayKey(t('2026-11-16T16:59:59.000Z'))).toBe('2026-11-16');
    expect(seatDayKey(t('2026-11-16T17:00:00.000Z'))).toBe('2026-11-16');
    expect(seatNextDailyAt(t('2026-11-16T13:59:59.999Z'))).toBe(t('2026-11-16T14:00:00.000Z'));
    expect(seatNextDailyAt(t('2026-11-16T14:00:00.000Z'))).toBe(t('2026-11-17T14:00:00.000Z'));
    for (let now = t('2026-12-30T00:00:00Z'); now < t('2027-01-03T00:00:00Z'); now += 37 * 60000) {
      const next = seatNextDailyAt(now);
      expect(next).toBeGreaterThan(now);
      expect(next - now).toBeLessThanOrEqual(86400000);
      expect(seatDayKey(next)).not.toBe(seatDayKey(now));
      expect(seatDayKey(next - 1)).toBe(seatDayKey(now));
    }
  });
});

describe('bot ghế seatBot', () => {
  const day = S.openDay;

  it('tất định: cùng ghế cùng ngày cho cùng đội, cùng lực chiến, cùng tên', () => {
    for (const seat of [1, 4, 10, 11, 333, 1000]) {
      const a = seatBot(seat, day);
      expect(seatBot(seat, day)).toEqual(a);
      expect(a.kind).toBe('bot');
      expect(a.seat).toBe(seat);
      expect(a.power).toBe(Math.round(teamPower(a.team, content)));
    }
  });

  it('lực chiến tăng dần lên phía hạng 1, khớp dayRef x scale ở các mốc curve', () => {
    let prev = 0;
    for (const seat of [1000, 700, 500, 300, 200, 150, 100, 70, 50, 30, 10, 5, 3, 2, 1]) {
      const p = seatBot(seat, day).power;
      expect(p, `ghế ${seat}`).toBeGreaterThan(prev);
      prev = p;
    }
    for (const c of S.curve) {
      const ref = S.dayRef.find(r => r.day === c.day);
      if (!ref) continue;
      expect(Math.abs(seatBot(c.rank, day).power / (ref.power * (ref.scale ?? 1)) - 1)).toBeLessThan(0.01);
    }
  });

  it('đội 5 tướng khác nhau, không quái, bật trận pháp của mẫu; top 10 có UR (ghế 1 tới 3 hai UR), ghế 11 trở xuống không', () => {
    const tplCells = arenaData.bot.templates.map(t => ({ f: t.formation, cells: t.slots.slice(0, arenaData.bot.teamSize).map(s => s.cell).sort().join(',') }));
    for (let seat = 1; seat <= 60; seat++) {
      const b = seatBot(seat, day);
      expect(b.team).toHaveLength(arenaData.bot.teamSize);
      expect(new Set(b.team.map(u => u.heroId)).size).toBe(b.team.length);
      for (const u of b.team) expect(heroes[u.heroId]!.monster).toBeFalsy();
      const cells = b.team.map(u => u.cell!).sort().join(',');
      const tpl = tplCells.find(t => t.cells === cells);
      expect(tpl, `ghế ${seat}`).toBeDefined();
      expect(activeFormations(b.team.map(u => u.cell!), formations).some(f => f.id === tpl!.f)).toBe(true);
      const ur = b.team.filter(u => heroes[u.heroId]!.rarity === 'UR').length;
      const want = seat <= 3 ? 2 : seat <= 10 ? 1 : 0;
      expect(ur, `ghế ${seat}`).toBe(want);
      expect(seatBotUr(seatBotDay(seat))).toBe(want);
    }
  });

  it('tên không trùng trong 1.000 ghế, theo luật tên bot (chữ không dấu, số, gạch dưới)', () => {
    const names = Array.from({ length: S.size }, (_, i) => seatBotName(i + 1));
    expect(new Set(names).size).toBe(S.size);
    for (const n of names) expect(n).toMatch(/^[A-Za-z0-9_]+$/);
    expect(seatBot(77, day).name).toBe(seatBotName(77));
  });

  it('tăng lực theo tuần đổi lực chiến, giữ nguyên tướng và tên', () => {
    const d = clone();
    d.seats.growthPerWeek = 0.05;
    const later = new Date(Date.parse(`${d.seats.openDay}T00:00:00Z`) + 14 * 86400000).toISOString().slice(0, 10);
    const a = seatBot(5, d.seats.openDay, d), b = seatBot(5, later, d);
    expect(b.team.map(u => u.heroId)).toEqual(a.team.map(u => u.heroId));
    expect(b.name).toBe(a.name);
    expect(b.power / a.power).toBeCloseTo(1.1, 2);
    expect(seatBot(500, later, d).power).toBe(seatBot(500, d.seats.openDay, d).power);
  });
});
