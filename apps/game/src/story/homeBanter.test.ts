import { describe, expect, it } from 'vitest';
import { heroes } from '@nxt/data';
import { COMMON_BANTER, HERO_BANTER, HOME_TAP_LINES, MAX_BANTER, heroBanterFor, pickBanter } from './homeBanter';

const BANNED = /--|[–—→•★☆✓✔✕✖❌✅]|\p{Extended_Pictographic}|\.\.\.|…/u;

describe('homeBanter', () => {
  const all = [
    ...HERO_BANTER.flatMap(p => [p.ask, p.reply]),
    ...COMMON_BANTER.flatMap(p => [p.ask, p.reply]),
    ...HOME_TAP_LINES
  ];

  it('đủ khoảng ba mươi cặp', () => {
    expect(HERO_BANTER.length + COMMON_BANTER.length).toBeGreaterThanOrEqual(30);
  });

  it('câu ngắn, không ký tự cấm, không thừa khoảng trắng', () => {
    for (const t of all) {
      expect(t.length, t).toBeLessThanOrEqual(MAX_BANTER);
      expect(BANNED.test(t), t).toBe(false);
      expect(t, t).toBe(t.trim());
    }
  });

  it('cặp riêng dùng id tướng có thật, hai người khác nhau', () => {
    for (const p of HERO_BANTER) {
      expect(heroes[p.a], p.a).toBeTruthy();
      expect(heroes[p.b], p.b).toBeTruthy();
      expect(p.a).not.toBe(p.b);
    }
  });

  it('chọn cặp riêng đúng thứ tự người nói, cặp chung cho tướng bất kỳ', () => {
    expect(heroBanterFor(['luu_bi', 'tru_bat_gioi', 'x']).length).toBeGreaterThan(0);
    let own = 0;
    for (let i = 0; i < 40; i++) {
      const r = pickBanter('tru_bat_gioi', 'luu_bi');
      expect(new Set([r.first, r.second])).toEqual(new Set(['tru_bat_gioi', 'luu_bi']));
      if (r.ask.startsWith('Bát Giới')) { own++; expect(r.first).toBe('luu_bi'); }
    }
    expect(own).toBeGreaterThan(0);
    const c = pickBanter('a_khong_co', 'b_khong_co');
    expect(c.ask.length).toBeGreaterThan(0);
  });
});
