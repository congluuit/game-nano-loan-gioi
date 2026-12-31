// Mùa 2 con-lai: tướng hẹn giờ (release.json) vào đội bot Đấu trường và bạn giả trợ giúp từ tuần game sau tuần ra mắt,
// thay cho loại vĩnh viễn. Mốc là đầu tuần game (thứ Hai 05:00 giờ Việt Nam) của ngày game day mà core (offline) và
// ArenaLadder (server) cùng dùng để dựng bot ghế, nên hai bên ra cùng một đội.
import { describe, expect, it } from 'vitest';
import { botHeroReady, gameWeekStartAt, gameWeekStartOfDay, mockFriends, releaseData, seatBot, arenaData } from '../src';

const SEASONAL = Object.keys(releaseData.hero);
const vn = (iso: string) => Date.parse(`${iso}+07:00`);

describe('đầu tuần game', () => {
  it('thứ Hai 05:00 giờ Việt Nam của ngày game, giữ nguyên trong tuần', () => {
    const w = vn('2026-12-28T05:00:00');
    for (const day of ['2026-12-28', '2026-12-30', '2027-01-03']) expect(gameWeekStartOfDay(day)).toBe(w);
    expect(gameWeekStartOfDay('2027-01-04')).toBe(vn('2027-01-04T05:00:00'));
    expect(gameWeekStartOfDay('hỏng')).toBeNaN();
  });

  it('theo giờ: trước 05:00 thứ Hai vẫn là tuần trước', () => {
    expect(gameWeekStartAt(vn('2026-12-28T04:59:00'))).toBe(vn('2026-12-21T05:00:00'));
    expect(gameWeekStartAt(vn('2026-12-28T05:00:00'))).toBe(vn('2026-12-28T05:00:00'));
    expect(gameWeekStartAt(vn('2027-01-03T23:00:00'))).toBe(vn('2026-12-28T05:00:00'));
  });
});

describe('botHeroReady', () => {
  it('tướng hẹn giờ vào hồ bot từ tuần game sau tuần ra mắt', () => {
    // Hằng Nga ra mắt 28/12 05:00 (đầu tuần): tuần 28/12 chưa, tuần 04/01 có.
    expect(botHeroReady('hang_nga', gameWeekStartOfDay('2026-12-28'))).toBe(false);
    expect(botHeroReady('hang_nga', gameWeekStartOfDay('2027-01-04'))).toBe(true);
    // Thân Công Báo 04/01: có từ 11/01. Ông Táo 25/01: có từ 01/02.
    expect(botHeroReady('than_cong_bao', gameWeekStartOfDay('2027-01-10'))).toBe(false);
    expect(botHeroReady('than_cong_bao', gameWeekStartOfDay('2027-01-11'))).toBe(true);
    expect(botHeroReady('ong_tao', gameWeekStartOfDay('2027-01-31'))).toBe(false);
    expect(botHeroReady('ong_tao', gameWeekStartOfDay('2027-02-01'))).toBe(true);
  });

  it('không có mốc tuần là cách cũ: mọi tướng hẹn giờ không vào; tướng không hẹn giờ luôn vào', () => {
    for (const id of SEASONAL) expect(botHeroReady(id)).toBe(false);
    expect(botHeroReady('luu_bi')).toBe(true);
    expect(botHeroReady('luu_bi', gameWeekStartOfDay('2020-01-06'))).toBe(true);
  });

  it('nhận bảng hẹn giờ có đè (overrides)', () => {
    const early = { ...releaseData, overrides: { 'hero:ong_tao': '2027-01-04T05:00:00+07:00' } };
    expect(botHeroReady('ong_tao', gameWeekStartOfDay('2027-01-11'), early)).toBe(true);
    expect(botHeroReady('ong_tao', gameWeekStartOfDay('2027-01-11'))).toBe(false);
  });
});

describe('bot ghế theo tuần game', () => {
  const seats = Array.from({ length: 300 }, (_, i) => 1 + i * 3);
  const seasonalIn = (day: string) =>
    new Set(seats.flatMap(s => seatBot(s, day).team.map(u => u.heroId)).filter(id => SEASONAL.includes(id)));

  it('tuần ra mắt chưa có tướng Mùa 2 nào; tuần sau có tướng đã qua tuần ra mắt, chưa có tướng ra mắt sau', () => {
    expect(seasonalIn('2026-12-31').size).toBe(0);
    const jan = seasonalIn('2027-01-06');
    expect(jan.size).toBeGreaterThan(0);
    expect(jan.has('than_cong_bao')).toBe(false);
    expect(jan.has('ong_tao')).toBe(false);
    const feb = seasonalIn('2027-02-03');
    expect(feb.has('ong_tao') || feb.has('than_cong_bao')).toBe(true);
  });

  it('tất định theo (ghế, ngày): cùng ngày cùng đội, trong một tuần chỉ bonus theo tăng trưởng đổi', () => {
    for (const s of [1, 50, 999]) {
      expect(seatBot(s, '2027-02-03')).toEqual(seatBot(s, '2027-02-03'));
      const a = seatBot(s, '2027-02-01').team.map(u => u.heroId);
      const b = seatBot(s, '2027-02-07').team.map(u => u.heroId);
      expect(b).toEqual(a);
    }
  });

  it('trước Mùa 2 đội bot giống hệt cách cũ (lọc mọi tướng hẹn giờ)', () => {
    const day = arenaData.seats.openDay;
    for (const s of [1, 10, 500, 1000]) {
      const team = seatBot(s, day).team;
      expect(team.every(u => !SEASONAL.includes(u.heroId))).toBe(true);
    }
  });
});

describe('bạn giả trợ giúp theo tuần game', () => {
  const base = (seed: number, now: number) => ({ seed, stage: 300, level: 120, star: 6, now });
  const helpers = (now: number) =>
    new Set(Array.from({ length: 80 }, (_, i) => mockFriends(base(i + 1, now)).flatMap(f => f.offers.map(o => o.helper.heroId))).flat());

  it('tuần ra mắt chưa có tướng Mùa 2; vài tuần sau có', () => {
    const before = helpers(vn('2026-12-30T12:00:00'));
    expect(SEASONAL.some(id => before.has(id))).toBe(false);
    const after = helpers(vn('2027-02-10T12:00:00'));
    expect(SEASONAL.some(id => after.has(id))).toBe(true);
  });
});
