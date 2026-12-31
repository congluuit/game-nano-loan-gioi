// Chữ Săn Boss (text/boss.vi.json), chữ pha và quote của 7 boss (heroes/monsters.json), chủ tiệm Vảy Boss (mục vay_boss
// của text/shops.vi.json). Luật viết
import { describe, expect, it } from 'vitest';
import { bossData, bossTextOf, heroes, shopTextOf } from '../src';
import bossTextJson from '../src/text/boss.vi.json';

const len = (s: string): number => [...s.normalize('NFC')].length;
/** Gạch dài, "--", emoji và ký hiệu trang trí hay gặp (mũi tên, chấm tròn, sao, dấu tích). */
const BAD = /[–—]|--|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]/u;
/** Chỗ trống mẫu câu còn sót: {x}, %s, ${...}, XXX, ... */
const HOLE = /[{}]|%s|\$\{|\bXXX\b|\bTODO\b/;
const WEEKDAYS = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ Nhật'];

function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') strings(v, out);
  return out;
}

function line(s: string | undefined, maxLen: number, at: string): void {
  expect(!!s && s.trim() !== '', at).toBe(true);
  expect(len(s!), `${at}: ${s}`).toBeLessThanOrEqual(maxLen);
  expect(s, at).not.toMatch(/ {2}|^ | $/);
}

function lines(list: string[], min: number, max: number, maxLen: number, at: string): void {
  expect(list.length, at).toBeGreaterThanOrEqual(min);
  expect(list.length, at).toBeLessThanOrEqual(max);
  for (const s of list) line(s, maxLen, at);
  expect(new Set(list).size, at).toBe(list.length);
}

describe('chữ Săn Boss', () => {
  const t = bossTextOf();

  it('tên, tagline, hết vé, boss gục, lời khuyên', () => {
    line(t.name, 16, 'name');
    line(t.tagline, 72, 'tagline');
    line(t.noTicket, 60, 'noTicket');
    expect(t.noTicket).toContain('Vé Săn Boss');
    line(t.defeated, 60, 'defeated');
    lines(t.tips, 3, 6, 64, 'tips');
  });

  it('mỗi boss của rotation có câu giới thiệu và đúng thứ', () => {
    expect(Object.keys(t.bosses).sort()).toEqual([...bossData.rotation].sort());
    bossData.rotation.forEach((id, i) => {
      line(t.bosses[id]?.intro, 60, `intro ${id}`);
      expect(t.bosses[id]?.weekday, id).toBe(WEEKDAYS[i]);
    });
  });

  it('tên mốc đủ theo bosses.json, ngắn, không trùng', () => {
    lines(t.milestones, bossData.milestones.length, bossData.milestones.length, 12, 'milestones');
  });

  it('câu hết trận và kỷ lục', () => {
    lines(t.result.kill, 3, 5, 60, 'kill');
    lines(t.result.timeUp, 3, 5, 60, 'timeUp');
    lines(t.result.lose, 3, 5, 60, 'lose');
    lines(t.record, 3, 5, 60, 'record');
    const all = [...t.result.kill, ...t.result.timeUp, ...t.result.lose, ...t.record];
    expect(new Set(all).size).toBe(all.length);
  });

  it('tên pha, câu đổi pha, quote của 7 boss', () => {
    for (const id of bossData.rotation) {
      const h = heroes[id]!;
      line(h.quote, 60, `quote ${id}`);
      expect(h.phases?.length ?? 0, id).toBeGreaterThan(0);
      const names = new Set<string>();
      for (const p of h.phases ?? []) {
        line(p.name, 16, `pha ${id}`);
        line(p.line, 49, `câu pha ${id}`);
        names.add(p.name!);
      }
      expect(names.size, id).toBe(h.phases!.length);
    }
  });

  it('chủ tiệm Vảy Boss', () => {
    const s = shopTextOf('vay_boss');
    line(s.name, 16, 'vay_boss.name');
    line(s.tagline, 90, 'vay_boss.tagline');
    lines(s.keeper, 6, 6, 72, 'vay_boss.keeper');
  });

  it('không chỗ trống, không gạch dài, emoji, ký hiệu trang trí', () => {
    const all = [
      ...strings(bossTextJson),
      ...bossData.rotation.flatMap(id => [heroes[id]!.quote ?? '', ...(heroes[id]!.phases ?? []).flatMap(p => [p.name ?? '', p.line ?? ''])]),
      ...strings(shopTextOf('vay_boss'))
    ];
    for (const s of all) {
      expect(s, s).not.toMatch(BAD);
      expect(s, s).not.toMatch(HOLE);
    }
  });
});
