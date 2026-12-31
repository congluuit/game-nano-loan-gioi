import { describe, expect, it } from 'vitest';
import { itemOrder, puzzleData, ugcData, ugcText, ugcTitleText, unlockData, validateUgc } from '../src';
import type { UgcData } from '../src';

const items = new Set<string>(itemOrder);
const errsOf = (f: (d: UgcData) => void): string => {
  const d = JSON.parse(JSON.stringify(ugcData)) as UgcData;
  f(d);
  return validateUgc(items, d).join('; ');
};
const strings = (o: unknown): string[] => (typeof o === 'string' ? [o] : Object.values(o as object).flatMap(strings));

describe('ugc.json', () => {
  it('đúng dữ liệu, mở ở ải 200, 40 đến 60 cụm tên', () => {
    expect(validateUgc(items)).toEqual([]);
    expect(unlockData.features.find(f => f.id === 'ugc')?.stage).toBe(200);
    const n = ugcData.titles.a.length + ugcData.titles.b.length;
    expect(n).toBeGreaterThanOrEqual(40);
    expect(n).toBeLessThanOrEqual(60);
    expect(new Set([...Object.values(ugcText.a), ...Object.values(ugcText.b)]).size).toBe(n);
  });

  it('validateUgc bắt số sai, vật phẩm lạ, cụm thiếu chữ', () => {
    expect(errsOf(d => { d.basket = 5; })).toContain('basket');
    expect(errsOf(d => { d.maxOpen = 0; })).toContain('maxOpen');
    expect(errsOf(d => { d.weekly.maxSolveRate = 0.01; })).toContain('tỷ lệ giải');
    expect(errsOf(d => { d.weekly.minRaters = 1; })).toContain('minRaters');
    expect(errsOf(d => { d.solveReward = [{ item: 'khong_co', qty: 1 }]; })).toContain('khong_co');
    expect(errsOf(d => { d.titles.a.push('a99'); })).toContain('a99');
    expect(errsOf(d => { d.reports.push('la'); })).toContain('la');
  });

  it('thưởng giải đề cả ngày thấp hơn câu đố ngày', () => {
    const kc = (r: { item: string; qty: number }[]) => r.filter(x => x.item === 'kimcuong').reduce((a, x) => a + x.qty, 0);
    expect(kc(ugcData.solveReward) * ugcData.solveRewardsPerDay).toBeLessThan(kc(puzzleData.reward));
  });

  it('chữ không có gạch dài, chữ ba chấm, từ kỹ thuật; tên đề ghép đủ ngắn', () => {
    for (const s of strings(ugcText)) expect(s).not.toMatch(/[\u2013\u2014\u2026]|--|\.\.\.|\b(server|bot|reset|pity|seed)\b/i);
    for (const a of ugcData.titles.a) for (const b of ugcData.titles.b) expect(ugcTitleText([a, b]).length).toBeLessThanOrEqual(56);
    expect(ugcTitleText(['la', 'la'])).toBe('Ra Đề');
  });
});
