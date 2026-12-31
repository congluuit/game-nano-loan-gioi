import { describe, expect, it } from 'vitest';
import { fortuneData, fortuneTetDay, fortuneText, itemOrder, profileData, shopData, validateFortune } from '../src';
import type { FortuneData } from '../src';
import holidays from '../src/holidays.json';

const items = new Set(itemOrder);
const shops = new Set(shopData.shops.map(s => s.id));
const plain = (s: string) => s.replace(/[,.:?!"]/g, '').trim().split(/\s+/);

/** Phần vần của một tiếng: bỏ dấu thanh, bỏ phụ âm đầu. */
function rime(w: string): string {
  const s = w.toLowerCase().normalize('NFD').replace(/[\u0300\u0301\u0303\u0309\u0323]/g, '').normalize('NFC');
  return s.replace(/^(ngh|ng|nh|gh|gi(?=[aăâeêoôơuư])|kh|ph|th|tr|ch|qu|[bcdđghklmnprstvx])/, '');
}
/** Vần thông quen tai trong bộ quẻ. */
const NEAR = [
  ['ai', 'oai'], ['anh', 'inh'], ['ong', 'ông', 'ung'], ['e', 'oe', 'ê'], ['a', 'ơ', 'ưa'], ['ăn', 'ân', 'uân'], ['an', 'oan'],
  ['ay', 'ây'], ['ên', 'iên', 'yên'], ['in', 'inh'], ['ô', 'o'], ['ươi', 'ơi', 'ôi'], ['ăm', 'âm'], ['au', 'âu']
];
const rhymes = (a: string, b: string) => a === b || NEAR.some(g => g.includes(a) && g.includes(b));

describe('fortune.json', () => {
  it('hợp lệ, đủ 60 quẻ thường và 20 quẻ Tết', () => {
    expect(validateFortune(items, shops)).toEqual([]);
    expect(fortuneData.slips).toHaveLength(60);
    expect(fortuneData.tetSlips).toHaveLength(20);
    expect(Object.keys(fortuneText.slips)).toHaveLength(80);
  });

  it('validateFortune bắt lỗi', () => {
    const d: FortuneData = JSON.parse(JSON.stringify(fortuneData));
    d.ranks[0]!.weight = 50; d.shops = ['khong_co']; d.slips[0]!.id = d.slips[1]!.id; d.bookReward[0]!.item = 'la';
    expect(validateFortune(items, shops, d)).toHaveLength(4);
  });

  it('quẻ càng xấu lộc càng to, Bình là mức giữa', () => {
    for (const k of ['gold', 'quick', 'ticket', 'shop'] as const) {
      const v = fortuneData.ranks.map(r => r.loc[k]);
      expect([...v].sort((a, b) => a - b)).toEqual(v);
    }
    expect(fortuneData.ranks[2]!.loc).toEqual({ gold: 10, quick: 1, ticket: 1, shop: 10 });
  });

  it('khung que_so mở bằng quà đủ sổ', () => {
    expect(profileData.frames.find(f => f.id === 'que_so')?.unlock.item).toBe(fortuneData.bookReward[0]!.item);
  });
});

describe('chữ quẻ', () => {
  it('thơ lục bát: sáu tiếng, tám tiếng, tiếng thứ sáu hiệp vần', () => {
    const bad: string[] = [];
    for (const [id, s] of Object.entries(fortuneText.slips)) {
      const [a, b] = s.poem.map(plain) as [string[], string[]];
      if (a.length !== 6 || b.length !== 8) { bad.push(`${id} số tiếng ${a.length}/${b.length}`); continue; }
      if (!rhymes(rime(a[5]!), rime(b[5]!))) bad.push(`${id} ${a[5]} / ${b[5]}`);
    }
    expect(bad).toEqual([]);
  });

  it('không trùng tên, trùng câu, không ký hiệu cấm', () => {
    const all = Object.values(fortuneText.slips);
    expect(new Set(all.map(s => s.name)).size).toBe(all.length);
    expect(new Set(all.flatMap(s => [...s.poem, s.note])).size).toBe(all.length * 3);
    expect(JSON.stringify(all)).not.toMatch(/[—–…→•]|\.\.\.|--/);
  });
});

describe('tuần Tết', () => {
  it('mùng 1 khớp lễ tet của holidays.json', () => {
    expect(fortuneData.tet.first[0]).toBe('2027-02-06');
    const dates = holidays.holidays.find(h => h.id === 'tet')!.dates as Record<string, string>;
    for (const f of fortuneData.tet.first) expect(dates[f.slice(0, 4)]).toBe(f.slice(5));
  });
  it('đếm đúng mùng 1 tới mùng 7', () => {
    expect(['2027-02-05', '2027-02-06', '2027-02-12', '2027-02-13'].map(d => fortuneTetDay(d))).toEqual([0, 1, 7, 0]);
  });
});
