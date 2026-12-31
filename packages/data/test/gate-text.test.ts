// Chữ Giữ Cổng Thiên Thư (text/gate.vi.json) và chủ tiệm Gạch Cổng (mục gach_cong của text/shops.vi.json). Luật viết ở
// Các mục waves, enter, record chưa có trong GateText nên đọc thẳng từ JSON.
import { describe, expect, it } from 'vitest';
import { gateData, gateTextOf, shopTextOf } from '../src';
import gateTextJson from '../src/text/gate.vi.json';
import shopTextJson from '../src/text/shops.vi.json';

const len = (s: string): number => [...s.normalize('NFC')].length;
/** Gạch dài, "--", emoji và ký hiệu trang trí hay gặp (mũi tên, chấm tròn, sao, dấu tích). */
const BAD = /[–—]|--|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]/u;
/** Chỗ trống mẫu câu còn sót: {x}, %s, ${...}, XXX, ... */
const HOLE = /[{}]|%s|\$\{|\bXXX\b|\bTODO\b/;

function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') strings(v, out);
  return out;
}

const filled = (s: string | undefined): boolean => !!s && s.trim() !== '';

interface GateExtra {
  waves: { normal: string[]; boss: string[]; final: string[] };
  enter: Record<string, string[]>;
  record: string[];
}
const extra = gateTextJson as unknown as GateExtra;

function lines(list: string[], min: number, max: number, maxLen: number, at: string): void {
  expect(list.length, at).toBeGreaterThanOrEqual(min);
  expect(list.length, at).toBeLessThanOrEqual(max);
  for (const s of list) {
    expect(filled(s), at).toBe(true);
    expect(len(s), s).toBeLessThanOrEqual(maxLen);
    expect(s, s).not.toMatch(/ {2}|^ | $/);
  }
  expect(new Set(list).size, at).toBe(list.length);
}

describe('Chữ Giữ Cổng Thiên Thư', () => {
  const t = gateTextOf();

  it('có tên, tagline tối đa 72 ký tự', () => {
    expect(filled(t.name)).toBe(true);
    expect(len(t.name)).toBeLessThanOrEqual(24);
    expect(filled(t.tagline)).toBe(true);
    expect(len(t.tagline)).toBeLessThanOrEqual(72);
  });

  it('đủ độ khó của gate.json: tên tối đa 12 ký tự, không trùng; câu tối đa 60 ký tự', () => {
    expect(Object.keys(t.difficulties).sort()).toEqual(gateData.difficulties.map(d => d.id).sort());
    for (const d of gateData.difficulties) {
      const x = t.difficulties[d.id]!;
      expect(filled(x.name), d.id).toBe(true);
      expect(filled(x.desc), d.id).toBe(true);
      expect(len(x.name), x.name).toBeLessThanOrEqual(12);
      expect(len(x.desc), x.desc).toBeLessThanOrEqual(60);
    }
    expect(new Set(Object.values(t.difficulties).map(x => x.name)).size).toBe(gateData.difficulties.length);
  });

  it('lời khuyên 3 đến 6 câu tối đa 60 ký tự, nói đủ đỡ đòn, đánh xa, cột hở', () => {
    lines(t.tips, 3, 6, 60, 'tips');
    const all = t.tips.join(' ');
    expect(all).toMatch(/Đỡ đòn/i);
    expect(all).toMatch(/Đánh xa/i);
    expect(all).toMatch(/cột/i);
  });

  it('câu báo sóng: thường 4 đến 8, boss 3 đến 6, sóng cuối 2 đến 4, tối đa 40 ký tự', () => {
    lines(extra.waves.normal, 4, 8, 40, 'waves.normal');
    lines(extra.waves.boss, 3, 6, 40, 'waves.boss');
    lines(extra.waves.final, 2, 4, 40, 'waves.final');
    expect(extra.waves.final.join(' ')).toContain('Chốt Rút');
  });

  it('câu vào sóng có cho mọi quái và boss của gate.json, 2 đến 4 câu tối đa 60 ký tự', () => {
    const ids = new Set([...gateData.waves.pool, ...gateData.waves.bosses.flatMap(b => b.heroes)]);
    for (const id of ids) expect(extra.enter[id], id).toBeDefined();
    for (const [id, list] of Object.entries(extra.enter)) lines(list, 2, 4, 60, id);
  });

  it('thắng, thua 6 đến 10 câu, Cổng vỡ 4 đến 8, kỷ lục 3 đến 6, tối đa 60 ký tự, không trùng', () => {
    lines(t.win, 6, 10, 60, 'win');
    lines(t.lose, 6, 10, 60, 'lose');
    lines(t.broken, 4, 8, 60, 'broken');
    lines(extra.record, 3, 6, 60, 'record');
    const all = [...t.win, ...t.lose, ...t.broken, ...extra.record];
    expect(new Set(all).size).toBe(all.length);
    expect(filled(t.noTicket)).toBe(true);
    expect(len(t.noTicket)).toBeLessThanOrEqual(60);
  });

  it('không còn chỗ trống mẫu câu', () => {
    for (const s of strings(gateTextJson)) expect(HOLE.test(s), s).toBe(false);
  });
});

describe('Chủ tiệm Gạch Cổng', () => {
  it('có tên, tagline tối đa 72 ký tự, 6 câu chủ tiệm tối đa 72 ký tự', () => {
    const s = shopTextOf('gach_cong');
    expect(s.name).not.toBe('gach_cong');
    expect(filled(s.tagline)).toBe(true);
    expect(len(s.tagline)).toBeLessThanOrEqual(72);
    lines(s.keeper, 6, 6, 72, 'keeper');
    for (const line of s.keeper) expect(HOLE.test(line), line).toBe(false);
  });
});

describe('Ký tự cấm', () => {
  it('không gạch dài, "--", emoji, ký hiệu trang trí', () => {
    const shop = (shopTextJson as unknown as { shops: Record<string, unknown> }).shops.gach_cong;
    for (const s of [...strings(gateTextJson), ...strings(shop)]) expect(BAD.test(s), s).toBe(false);
  });
});
