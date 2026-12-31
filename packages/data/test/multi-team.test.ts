// Số liệu lượt ba đội: ngưỡng hạng, ba đội của bot, tuần cuối mùa Bang chiến, sao theo tỉ số, validate bắt số sai.
import { describe, expect, it } from 'vitest';
import { teamPower } from '@nxt/sim';
import {
  arenaData, content, guildWarData, guildWarMultiStars, guildWarMultiWeek, itemOrder, seatBot, seatBotExtra, seatMulti, unlockData, validateArena, validateGuildWar
} from '../src';

const items = new Set(itemOrder);
const features = new Set(unlockData.features.map(f => f.id));
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const week = (i: number) => new Date(Date.parse(`${guildWarData.epoch}T00:00:00Z`) + i * 7 * 864e5).toISOString().slice(0, 10);

describe('Đấu trường', () => {
  it('từ hạng Kim Cương trở lên, chưa vào bảng thì không', () => {
    expect(arenaData.seats.bands.some(b => b.maxRank === arenaData.seats.multi.maxRank)).toBe(true);
    expect([0, 1, 50, 51].map(r => seatMulti(r))).toEqual([false, true, true, false]);
  });

  it('ba đội của bot không trùng tướng, đội sau yếu hơn, cùng ngày ra cùng đội', () => {
    for (const seat of [1, 7, 20, 49]) {
      const b = seatBot(seat, '2026-11-02');
      const extra = seatBotExtra(seat, '2026-11-02');
      const teams = [b.team, ...extra];
      const ids = teams.flat().map(u => u.heroId);
      expect(new Set(ids).size, `ghế ${seat}`).toBe(ids.length);
      const p = teams.map(t => teamPower(t, content));
      arenaData.seats.multi.botPower.forEach((k, i) => {
        expect(p[i + 1]! / p[0]!).toBeGreaterThan(k * 0.8);
        expect(p[i + 1]! / p[0]!).toBeLessThan(k * 1.25);
      });
      expect(seatBotExtra(seat, '2026-11-02')).toEqual(extra);
    }
  });

  it('validateArena bắt multi hỏng', () => {
    const bad = clone(arenaData);
    bad.seats.multi.waitMs = 0;
    expect(validateArena(bad, items, features).length).toBeGreaterThan(0);
  });
});

describe('Bang chiến', () => {
  it('chỉ tuần cuối của mùa', () => {
    const weeks = Array.from({ length: guildWarData.seasonWeeks * 2 }, (_, i) => guildWarMultiWeek(week(i)));
    expect(weeks).toEqual(weeks.map((_, i) => (i + 1) % guildWarData.seasonWeeks === 0));
  });

  it('sao theo tỉ số', () => {
    expect(guildWarMultiStars([true, true])).toBe(3);
    expect(guildWarMultiStars([true, false, true])).toBe(2);
    expect(guildWarMultiStars([false, true, false])).toBe(0);
    const bad = clone(guildWarData);
    bad.multi.close = 9;
    expect(validateGuildWar(bad, items, features).length).toBeGreaterThan(0);
  });
});
