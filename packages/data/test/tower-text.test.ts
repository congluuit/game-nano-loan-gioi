// Chữ Tháp Thiên Thư, Tháp Phe (text/tower.vi.json), Thử Thách Trận Pháp (text/puzzles.vi.json) và chủ tiệm Trang Thiên Thư
// (text/shops.vi.json). Luật viết
import { describe, expect, it } from 'vitest';
import { factionTowerData, puzzleData, puzzleTexts, shopTextOf, towerData, towerTextOf } from '../src';
import towerTextJson from '../src/text/tower.vi.json';
import puzzleTextJson from '../src/text/puzzles.vi.json';
import shopTextJson from '../src/text/shops.vi.json';

const len = (s: string): number => [...s.normalize('NFC')].length;
/** Gạch dài, "--", emoji và ký hiệu trang trí hay gặp (mũi tên, chấm tròn, sao, dấu tích). */
const BAD = /[–—]|--|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]/u;

/** Mọi chuỗi trong một cây JSON, bỏ $comment. */
function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') strings(v, out);
  return out;
}

const filled = (s: string | undefined): boolean => !!s && s.trim() !== '';

describe('Chữ Tháp Thiên Thư và Tháp Phe', () => {
  const t = towerTextOf();

  it('có tên, tagline; số tên khoảng bằng số bands, mỗi tên tối đa 30 ký tự', () => {
    expect(filled(t.name)).toBe(true);
    expect(filled(t.tagline)).toBe(true);
    expect(t.bands).toHaveLength(towerData.bands.length);
    t.bands.forEach((name, i) => {
      expect(filled(name), `khoảng ${i}`).toBe(true);
      expect(len(name), name).toBeLessThanOrEqual(30);
    });
    expect(new Set(t.bands).size).toBe(t.bands.length);
  });

  it('câu lên tầng, câu tầng mốc đủ số và tối đa 60 ký tự', () => {
    expect(t.climb.length).toBeGreaterThanOrEqual(6);
    expect(t.milestone.length).toBeGreaterThanOrEqual(4);
    for (const s of [...t.climb, ...t.milestone]) {
      expect(filled(s), s).toBe(true);
      expect(len(s), s).toBeLessThanOrEqual(60);
    }
  });

  it('đủ tên, tagline cho mọi Tháp Phe, không thừa khóa', () => {
    const ids = factionTowerData.towers.map(x => x.faction).sort();
    expect(Object.keys(t.factions).sort()).toEqual(ids);
    for (const id of ids) {
      const f = t.factions[id]!;
      expect(filled(f.name), id).toBe(true);
      expect(filled(f.tagline), id).toBe(true);
      expect(len(f.tagline), id).toBeLessThanOrEqual(72);
    }
  });
});

describe('Chữ Thử Thách Trận Pháp', () => {
  const p = puzzleTexts();

  it('có tên, tagline nói luật chung, câu thắng thua tối đa 60 ký tự', () => {
    expect(filled(p.name)).toBe(true);
    expect(p.tagline).toContain('chí mạng');
    expect(p.tagline).toContain('né');
    expect(p.win.length).toBeGreaterThanOrEqual(4);
    expect(p.lose.length).toBeGreaterThanOrEqual(4);
    for (const s of [...p.win, ...p.lose]) {
      expect(filled(s), s).toBe(true);
      expect(len(s), s).toBeLessThanOrEqual(60);
    }
  });

  it('mọi câu đố có tiêu đề tối đa 28 ký tự và gợi ý tối đa 110 ký tự', () => {
    for (const q of puzzleData.puzzles) {
      const x = p.puzzles[q.id];
      expect(filled(x?.title), q.id).toBe(true);
      expect(filled(x?.hint), q.id).toBe(true);
      expect(len(x!.title), `${q.id}: ${x!.title}`).toBeLessThanOrEqual(28);
      expect(len(x!.hint), `${q.id}: ${x!.hint}`).toBeLessThanOrEqual(110);
      expect(x!.hint, `${q.id} lộ số ô`).not.toMatch(/ô \d/);
    }
    expect(Object.keys(p.puzzles).sort()).toEqual(puzzleData.puzzles.map(q => q.id).sort());
  });
});

describe('Chủ tiệm Trang Thiên Thư', () => {
  it('có tên, tagline tối đa 72 ký tự, 6 câu chủ tiệm tối đa 72 ký tự', () => {
    const s = shopTextOf('trang_thien_thu');
    expect(s.name).not.toBe('trang_thien_thu');
    expect(filled(s.tagline)).toBe(true);
    expect(len(s.tagline)).toBeLessThanOrEqual(72);
    expect(s.keeper).toHaveLength(6);
    for (const line of s.keeper) {
      expect(filled(line), line).toBe(true);
      expect(len(line), line).toBeLessThanOrEqual(72);
    }
  });
});

describe('Ký tự cấm', () => {
  it('không gạch dài, "--", emoji, ký hiệu trang trí', () => {
    const shop = (shopTextJson as unknown as { shops: Record<string, unknown> }).shops.trang_thien_thu;
    for (const s of [...strings(towerTextJson), ...strings(puzzleTextJson), ...strings(shop)]) expect(BAD.test(s), s).toBe(false);
  });
});
