// Vét cạn câu đố Thử Thách Trận Pháp: liệt kê mọi cách xếp hợp lệ, chạy sim, đếm cách thắng. Dùng bởi scripts/puzzle.ts.
//   - Một cách xếp là một ô cho mỗi tướng của đề (chỉnh hợp n ô trong 9), lọc theo rules của đề (checkLineup).
//   - "Thắng chắc" là thắng với seed của đề và thắng phần lớn các seed phụ: lời giải phải có lý do, không nhờ may seed.
//   - Họ ngây thơ: mọi cách xếp mà cận chiến đứng hàng trên đánh xa (cận chiến không ai ở hàng sau, đánh xa không ai ở
//     hàng trước); puzzleNaive là một đại diện của họ này.
import { activeFormations, colOf, GRID_CELLS, hashSeed, isMelee, rowOf, simulateBattle } from '@nxt/sim';
import type { Content } from '@nxt/sim';
import { puzzleInput, puzzlePlacementErrors } from '../src/puzzles';
import type { PuzzleDef, PuzzleSlot } from '../src/puzzles';

/** Mọi cách xếp hợp lệ của đề (thứ tự cố định: tướng thứ nhất chạy ô chậm nhất). */
export function allPlacements(p: PuzzleDef, content: Content): PuzzleSlot[][] {
  const out: PuzzleSlot[][] = [];
  const cells: number[] = [];
  const used = new Set<number>();
  const rec = (i: number) => {
    if (i === p.heroes.length) {
      const pl = p.heroes.map((h, k) => ({ heroId: h.heroId, cell: cells[k]! }));
      if (!p.rules?.length || puzzlePlacementErrors(p, pl, content).length === 0) out.push(pl);
      return;
    }
    for (let c = 0; c < GRID_CELLS; c++) {
      if (used.has(c)) continue;
      used.add(c); cells.push(c);
      rec(i + 1);
      used.delete(c); cells.pop();
    }
  };
  rec(0);
  return out;
}

/** Seed phụ thứ k của đề để đo độ chắc của một cách xếp. */
export function extraSeed(p: PuzzleDef, k: number): number {
  return hashSeed('puzzle_extra', p.id, k);
}

/** Cách xếp thắng với seed s không. */
export function winsWith(p: PuzzleDef, pl: readonly PuzzleSlot[], content: Content, seed = p.seed): boolean {
  return simulateBattle({ ...puzzleInput(p, pl), seed }, content).winner === 0;
}

/** Kết quả một cách xếp: thắng seed của đề, số seed phụ thắng. */
export interface PlacementResult { win: boolean; extra: number }

export function evaluate(p: PuzzleDef, pl: readonly PuzzleSlot[], content: Content, extraSeeds: number): PlacementResult {
  const win = winsWith(p, pl, content);
  let extra = 0;
  for (let k = 0; k < extraSeeds; k++) if (winsWith(p, pl, content, extraSeed(p, k))) extra++;
  return { win, extra };
}

/** Thắng chắc: thắng seed của đề và ít nhất 2/3 số seed phụ. */
export function solid(r: PlacementResult, extraSeeds: number): boolean {
  return r.win && r.extra * 3 >= extraSeeds * 2;
}

/** Cách xếp thuộc họ ngây thơ (cận chiến không ở hàng sau, đánh xa không ở hàng trước, mọi cận chiến đứng trên mọi đánh xa). */
export function isNaiveFamily(p: PuzzleDef, pl: readonly PuzzleSlot[], content: Content): boolean {
  const rows = pl.map(s => ({ melee: isMelee(content.heroes[s.heroId]!), row: rowOf(s.cell) }));
  const m = rows.filter(r => r.melee).map(r => r.row);
  const r = rows.filter(x => !x.melee).map(x => x.row);
  if (m.some(x => x === 2) && r.length > 0) return false;
  if (r.some(x => x === 0) && m.length > 0) return false;
  return m.every(a => r.every(b => a < b));
}

/** Khóa ngắn của cách xếp, ví dụ "tru_bat_gioi@1 lu_bo@0". */
export function placementKey(pl: readonly PuzzleSlot[]): string {
  return pl.map(s => `${s.heroId}@${s.cell}`).join(' ');
}

/** Lưới 3x3 nhìn từ phía ta (hàng trước ở trên, như màn Xếp trận lật ngược thì ngược lại): mỗi ô 4 chữ đầu tên. */
export function gridOf(pl: readonly PuzzleSlot[], short: (id: string) => string): string[] {
  const at = new Map(pl.map(s => [s.cell, short(s.heroId)]));
  return [0, 1, 2].map(r => [0, 1, 2].map(c => (at.get(r * 3 + c) ?? '.').padEnd(6)).join(''));
}

/** Tên ngắn từ id: hai chữ cái đầu mỗi âm tiết, tối đa 6 ký tự. */
export function shortName(id: string): string {
  return id.split('_').map(w => w.slice(0, 2)).join('').slice(0, 6);
}

/** Đặc điểm của một cách xếp (để tìm điều kiện chung của nhóm mạnh nhất). */
export function placementFeatures(p: PuzzleDef, pl: readonly PuzzleSlot[], content: Content): string[] {
  const out: string[] = [];
  for (const s of pl) {
    const n = shortName(s.heroId);
    out.push(`${n} hàng ${rowOf(s.cell)}`, `${n} cột ${colOf(s.cell)}`, `${n} ô ${s.cell}`);
    for (const e of p.enemy) if (colOf(e.cell) === colOf(s.cell)) out.push(`${n} đối diện ${shortName(e.heroId)}`);
  }
  for (const f of activeFormations(pl.map(s => s.cell), content.formations)) out.push(`trận ${f.id}`);
  for (const a of pl) for (const b of pl) {
    if (a !== b && colOf(a.cell) === colOf(b.cell) && rowOf(b.cell) > rowOf(a.cell)) out.push(`${shortName(b.heroId)} sau ${shortName(a.heroId)}`);
  }
  const melee = pl.filter(s => isMelee(content.heroes[s.heroId]!));
  if (melee.some(s => rowOf(s.cell) === 2)) out.push('có cận chiến hàng sau');
  if (new Set(pl.map(s => colOf(s.cell))).size === pl.length) out.push('không ai chung cột');
  const deepest = Math.max(...pl.map(s => rowOf(s.cell)));
  const back = pl.filter(s => rowOf(s.cell) === deepest);
  if (back.length === 1) out.push(`${shortName(back[0]!.heroId)} sâu nhất`);
  return out;
}
