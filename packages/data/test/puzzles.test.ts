// Thử Thách Trận Pháp: 30 câu hợp lệ, lời giải mẫu thắng, cách xếp ngây thơ của câu vừa và khó thua, câu theo ngày
// xoay vòng không lặp. Vét cạn mọi cách xếp (tỷ lệ thắng) nằm ở scripts/puzzle.ts, không ở đây, để test chạy nhanh.
import { describe, expect, it } from 'vitest';
import { simulateBattle } from '@nxt/sim';
import { content, itemOrder, puzzleData, puzzleInput, puzzleNaive, puzzleOfDay, puzzlePlacementErrors, puzzleTeam, unlockData, validatePuzzles } from '../src';
import type { PuzzleData, PuzzleDef } from '../src';
import { evaluate } from '../scripts/puzzle-lib';
import manifest from '../../../apps/game/public/rigs/manifest.json';

const validate = (d: PuzzleData) => validatePuzzles(d, content, new Set(itemOrder), new Set(unlockData.features.map(f => f.id)));
const win = (p: PuzzleDef, pl = p.solution) => simulateBattle(puzzleInput(p, pl), content).winner === 0;

describe('puzzles.json', () => {
  it('hợp lệ', () => {
    expect(validate(puzzleData)).toEqual([]);
  });

  it('30 câu p01 đến p30, khó dần: 10 dễ, 12 vừa, 8 khó', () => {
    expect(puzzleData.puzzles.map(p => p.id)).toEqual(Array.from({ length: 30 }, (_, i) => `p${String(i + 1).padStart(2, '0')}`));
    const levels = puzzleData.puzzles.map(p => p.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(levels.filter(l => l === 1)).toHaveLength(10);
    expect(levels.filter(l => l === 2)).toHaveLength(12);
    expect(levels.filter(l => l === 3)).toHaveLength(8);
  });

  it('tướng của đề và địch đều có rig, seed không trùng', () => {
    const rigged = new Set(manifest as string[]);
    for (const p of puzzleData.puzzles) {
      for (const h of p.heroes) expect(rigged.has(h.heroId), `${p.id} ${h.heroId}`).toBe(true);
      for (const u of p.enemy) expect(rigged.has(u.heroId) || content.heroes[u.heroId]!.monster, `${p.id} địch ${u.heroId}`).toBe(true);
    }
    expect(new Set(puzzleData.puzzles.map(p => p.seed)).size).toBe(puzzleData.puzzles.length);
  });

  it('lời giải mẫu mỗi câu thắng, và thắng phần lớn seed khác (không nhờ may)', () => {
    for (const p of puzzleData.puzzles) {
      expect(win(p), `${p.id} lời giải mẫu thua`).toBe(true);
      expect(evaluate(p, p.solution, content, 10).extra, `${p.id} lời giải mẫu chỉ thắng nhờ seed`).toBeGreaterThanOrEqual(7);
    }
  }, 30000);   // 330 trận sim, khoảng 5 giây: quá hạn 5 giây mặc định khi máy chạy nhiều session cùng lúc.

  it('câu vừa và khó: cách xếp ngây thơ (đỡ đòn trước, đánh xa sau) thua', () => {
    for (const p of puzzleData.puzzles.filter(x => x.level > 1)) {
      const naive = puzzleNaive(p, content);
      expect(puzzlePlacementErrors(p, naive, content), p.id).toEqual([]);
      expect(win(p, naive), `${p.id} ngây thơ thắng`).toBe(false);
    }
  });

  it('validatePuzzles bắt lỗi: id, cấp, tướng lạ, địch trùng ô, ô sai, lời giải sai, thiếu lesson', () => {
    const bad: PuzzleData = JSON.parse(JSON.stringify(puzzleData));
    bad.puzzles[0]!.id = 'x1';
    bad.puzzles[1]!.heroes[0]!.heroId = 'khong_co';
    bad.puzzles[2]!.enemy[1]!.cell = bad.puzzles[2]!.enemy[0]!.cell;
    bad.puzzles[3]!.enemy[0]!.cell = 9;
    bad.puzzles[4]!.solution = bad.puzzles[4]!.solution.slice(1);
    delete bad.puzzles[5]!.lesson;
    bad.puzzles[6]!.level = 4 as 1;
    bad.reward = [{ item: 'khong_co', qty: 1 }];
    const errs = validate(bad);
    for (const s of ['id phải dạng', 'không có hoặc là quái', 'địch trùng ô', 'ô 9 sai', 'lời giải mẫu sai', 'thiếu lesson', 'level phải', 'thưởng khong_co']) {
      expect(errs.some(e => e.includes(s)), s).toBe(true);
    }
  });
});

describe('puzzlePlacementErrors, puzzleTeam, puzzleInput', () => {
  const p = puzzleData.puzzles[0]!;

  it('báo thiếu tướng, xếp hai lần, trùng ô, ô sai, tướng lạ', () => {
    const [a, b] = p.solution;
    expect(puzzlePlacementErrors(p, p.solution, content)).toEqual([]);
    expect(puzzlePlacementErrors(p, p.solution.slice(1), content).join(' ')).toContain('Còn phải xếp');
    expect(puzzlePlacementErrors(p, [...p.solution, { heroId: a!.heroId, cell: 8 }], content).join(' ')).toContain('hai lần');
    expect(puzzlePlacementErrors(p, p.solution.map(s => (s === b ? { ...s, cell: a!.cell } : s)), content).join(' ')).toContain('cùng đứng');
    expect(puzzlePlacementErrors(p, p.solution.map(s => (s === a ? { ...s, cell: -1 } : s)), content).join(' ')).toContain('không hợp lệ');
    expect(puzzlePlacementErrors(p, [...p.solution, { heroId: 'khong_co', cell: 8 }], content).join(' ')).toContain('không có trong đề');
  });

  it('câu có rules thì báo vi phạm luật', () => {
    const ruled = puzzleData.puzzles.find(x => x.rules?.length);
    if (!ruled) return;
    expect(puzzlePlacementErrors(ruled, ruled.solution, content)).toEqual([]);
    const cells = [0, 4, 8, 2, 6];
    const broken = ruled.heroes.map((h, i) => ({ heroId: h.heroId, cell: cells[i]! }));
    if (puzzlePlacementErrors(ruled, broken, content).length) expect(puzzlePlacementErrors(ruled, broken, content).join(' ')).toContain('Phải');
  });

  it('puzzleTeam giữ cấp, sao của đề; puzzleInput dùng seed, luật chung và luật riêng của câu', () => {
    const team = puzzleTeam(p, p.solution);
    expect(team.map(u => u.heroId)).toEqual(p.heroes.map(h => h.heroId));
    for (const u of team) expect(u.level).toBe(p.heroes.find(h => h.heroId === u.heroId)!.level);
    const input = puzzleInput(p, p.solution);
    expect(input.seed).toBe(p.seed);
    expect(input.right.units).toEqual(p.enemy);
    expect(input.modifiers?.slice(0, puzzleData.baseModifiers?.length ?? 0)).toEqual(puzzleData.baseModifiers ?? []);
    const modded = puzzleData.puzzles.find(x => x.modifiers?.length);
    if (modded) expect(puzzleInput(modded, modded.solution).modifiers).toEqual([...(puzzleData.baseModifiers ?? []), ...modded.modifiers!]);
  });
});

describe('puzzleOfDay', () => {
  it('30 ngày liền nhau ra 30 câu khác nhau, ngày thứ 31 quay lại', () => {
    const day = (k: number) => new Date(Date.parse(`${puzzleData.epoch}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
    for (const start of [0, 7, 29, 400, -45]) {
      const ids = Array.from({ length: 30 }, (_, k) => puzzleOfDay(day(start + k)).id);
      expect(new Set(ids).size).toBe(30);
      expect(puzzleOfDay(day(start + 30)).id).toBe(ids[0]);
    }
    expect(puzzleOfDay(puzzleData.epoch).id).toBe('p01');
  });

  it('ngày hỏng thì lấy câu đầu', () => {
    expect(puzzleOfDay('khong-phai-ngay').id).toBe(puzzleData.puzzles[0]!.id);
  });
});
