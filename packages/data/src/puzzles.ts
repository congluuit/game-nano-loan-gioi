// Thử Thách Trận Pháp: mỗi ngày một câu đố. Đội cho sẵn (tướng, cấp, sao cố định, không trang bị,
// không Lục), địch cố định, seed cố định; người chơi chỉ chọn ô cho từng tướng. Thắng lần đầu trong ngày nhận reward.
// Số liệu ở puzzles.json; chữ ở text/puzzles.vi.json; logic (nộp lời giải, xem) ở @nxt/core reducers/puzzle.ts.
// Quy ước:
//   - Câu của ngày: puzzleOfDay(ngày game YYYY-MM-DD). Lấy số ngày kể từ epoch chia lấy dư số câu, nên 30 câu xoay
//     vòng không lặp trong 30 ngày liền. Task core-puzzle có thể đổi cách chọn, giữ chữ ký hàm.
//   - Trận của một cách xếp là puzzleInput(câu, cách xếp): phe ta là heroes đặt vào ô người chơi chọn, phe địch là enemy, seed và
//     maxTime của câu, modifiers là PuzzleData.baseModifiers (chung mọi câu: bỏ chí mạng và né của cả hai phe, để thắng thua do
//     chỗ đứng chứ không do may) nối thêm modifiers riêng của câu. Sim tất định nên cùng cách xếp luôn ra cùng kết quả: màn trận chạy đúng input này (phe ta tự
//     động, không tung tay) và core chạy lại bằng simulateBattle để xác thực.
//   - Cách xếp hợp lệ (puzzlePlacementErrors): đặt đủ mọi tướng của câu, mỗi tướng một lần, ô 0 đến 8 không trùng, thỏa rules.
//   - solution là một lời giải mẫu (script vét cạn tìm, test kiểm thắng), không hiện cho người chơi.
//   - lesson là một câu nội bộ nói câu đố dạy điều gì và vì sao lời giải thắng, để ịch bản đặt tiêu đề và gợi ý.
//   - Cách xếp ngây thơ (puzzleNaive): cận chiến lên hàng trước, đánh xa xuống hàng sau, đỡ đòn ở giữa. Câu vừa và khó phải
//     thua với cách xếp này (test kiểm), để người chơi phải nghĩ thêm một bước.
// Thiết kế và kiểm 30 câu bằng script vét cạn: pnpm --filter @nxt/data puzzle (scripts/puzzle.ts).
import { checkLineup, GRID_CELLS, isMelee, MAX_ON_FIELD } from '@nxt/sim';
import type { BattleInput, Content, LineupRule, Modifier, UnitInput } from '@nxt/sim';
import type { Reward } from './items';
import type { FeatureId } from './unlocks';
import puzzlesJson from './puzzles.json';
import puzzleTextJson from './text/puzzles.vi.json';

export interface PuzzleHero {
  heroId: string;
  level: number;
  /** Không ghi thì sao khởi điểm theo bậc. */
  star?: number;
  awakened?: boolean;
}

/** Một ô người chơi chọn cho một tướng của câu đố. */
export interface PuzzleSlot { heroId: string; cell: number }

export interface PuzzleDef {
  /** Dạng p01, p02... */
  id: string;
  /** 1 dễ, 2 vừa, 3 khó. */
  level: 1 | 2 | 3;
  /** Đội cho sẵn, phải xếp hết (tối đa MAX_ON_FIELD). */
  heroes: PuzzleHero[];
  /** Đội địch cố định, đã có ô. */
  enemy: UnitInput[];
  seed: number;
  /** Không ghi thì DEFAULT_MAX_TIME của sim. */
  maxTime?: number;
  modifiers?: Modifier[];
  /** Luật đội hình thêm (ví dụ phải bật một trận pháp). */
  rules?: LineupRule[];
  /** Một lời giải mẫu. */
  solution: PuzzleSlot[];
  /** Câu đố dạy điều gì, vì sao lời giải thắng (nội bộ, không hiện cho người chơi). */
  lesson?: string;
}

export interface PuzzleData {
  /** Tính năng mở (unlocks.json). */
  feature: FeatureId;
  /** Thưởng giải được lần đầu mỗi ngày. */
  reward: Reward;
  /** Ngày gốc (YYYY-MM-DD) để đếm số ngày chọn câu. */
  epoch: string;
  /** Nền trận câu đố (đường dẫn trong public). */
  bg: string;
  /** Luật chung mọi câu, đứng trước modifiers riêng của câu (bỏ chí mạng, né để lời giải không nhờ may). */
  baseModifiers?: Modifier[];
  puzzles: PuzzleDef[];
}

export const puzzleData = puzzlesJson as unknown as PuzzleData;
export const puzzleById: Readonly<Record<string, PuzzleDef>> = Object.fromEntries(puzzleData.puzzles.map(p => [p.id, p]));

const DAY_MS = 86_400_000;

/** Câu đố của ngày game day (YYYY-MM-DD). */
export function puzzleOfDay(day: string, d: PuzzleData = puzzleData): PuzzleDef {
  const n = Math.floor((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${d.epoch}T00:00:00Z`)) / DAY_MS);
  const len = d.puzzles.length;
  const i = Number.isFinite(n) ? ((n % len) + len) % len : 0;
  return d.puzzles[i]!;
}

/** Đội phe ta của một cách xếp: tướng không có trong cách xếp thì bỏ (puzzlePlacementErrors đã báo). */
export function puzzleTeam(p: PuzzleDef, placement: readonly PuzzleSlot[]): UnitInput[] {
  return p.heroes.flatMap(h => {
    const s = placement.find(x => x.heroId === h.heroId);
    return s ? [{ heroId: h.heroId, cell: s.cell, level: h.level, ...(h.star !== undefined ? { star: h.star } : {}), ...(h.awakened ? { awakened: true } : {}) }] : [];
  });
}

/** Trận của câu p với cách xếp placement (quy ước ở đầu file). */
export function puzzleInput(p: PuzzleDef, placement: readonly PuzzleSlot[], d: PuzzleData = puzzleData): BattleInput {
  const modifiers = [...(d.baseModifiers ?? []), ...(p.modifiers ?? [])];
  return {
    seed: p.seed,
    left: { units: puzzleTeam(p, placement) },
    right: { units: p.enemy.map(u => ({ ...u })) },
    ...(p.maxTime ? { maxTime: p.maxTime } : {}),
    ...(modifiers.length ? { modifiers } : {})
  };
}

/** Thứ tự ô khi xếp ngây thơ: hàng trước từ giữa ra, hàng sau từ giữa ra, thiếu chỗ thì hàng giữa. */
const NAIVE_FRONT = [1, 0, 2, 4, 3, 5];
const NAIVE_BACK = [7, 6, 8, 4, 3, 5];
const NAIVE_ROLE: Readonly<Record<string, number>> = { tank: 0, warrior: 1, assassin: 2 };

/**
 * Cách xếp ngây thơ "đỡ đòn trước, đánh xa sau": cận chiến (đỡ đòn trước, rồi chiến binh, sát thủ) vào hàng trước từ ô giữa
 * ra hai bên, đánh xa vào hàng sau từ ô giữa ra; hàng nào quá 3 người thì tràn vào hàng giữa. Cùng vai giữ thứ tự trong đề.
 * Câu có rules mà cách trên phạm luật thì lấy cách xếp hợp lệ gần nó nhất (cận chiến gần hàng trước, đánh xa gần hàng sau
 * nhất, rồi ít ô khác cách trên nhất, rồi ô nhỏ trước).
 */
export function puzzleNaive(p: PuzzleDef, content: Content): PuzzleSlot[] {
  const defs = p.heroes.map((h, i) => ({ id: h.heroId, i, def: content.heroes[h.heroId]! }));
  const melee = defs.filter(d => isMelee(d.def)).sort((a, b) => (NAIVE_ROLE[a.def.role] ?? 3) - (NAIVE_ROLE[b.def.role] ?? 3) || a.i - b.i);
  const ranged = defs.filter(d => !isMelee(d.def));
  const used = new Set<number>();
  const take = (order: readonly number[]) => order.find(c => !used.has(c)) ?? [...Array(GRID_CELLS).keys()].find(c => !used.has(c))!;
  const out = new Map<string, number>();
  for (const d of melee) { const c = take(NAIVE_FRONT); used.add(c); out.set(d.id, c); }
  for (const d of ranged) { const c = take(NAIVE_BACK); used.add(c); out.set(d.id, c); }
  const naive = p.heroes.map(h => ({ heroId: h.heroId, cell: out.get(h.heroId)! }));
  if (!p.rules?.length || checkLineup(puzzleTeam(p, naive), p.rules, content).length === 0) return naive;
  const meleeIds = new Set(melee.map(d => d.id));
  let best: PuzzleSlot[] = naive, bestScore = Infinity;
  const cells: number[] = [];
  const rec = (k: number) => {
    if (k === p.heroes.length) {
      const pl = p.heroes.map((h, j) => ({ heroId: h.heroId, cell: cells[j]! }));
      if (checkLineup(puzzleTeam(p, pl), p.rules!, content).length) return;
      let score = 0;
      for (const s of pl) {
        const row = Math.floor(s.cell / 3);
        score += (meleeIds.has(s.heroId) ? row : 2 - row) * 100 + (s.cell === out.get(s.heroId) ? 0 : 1);
      }
      if (score < bestScore) { bestScore = score; best = pl; }
      return;
    }
    for (let c = 0; c < GRID_CELLS; c++) {
      if (cells.includes(c)) continue;
      cells.push(c); rec(k + 1); cells.pop();
    }
  };
  rec(0);
  return best;
}

/** Lỗi của cách xếp (câu tiếng Việt cho người chơi), rỗng là hợp lệ. */
export function puzzlePlacementErrors(p: PuzzleDef, placement: readonly PuzzleSlot[], content: Content): string[] {
  const errs: string[] = [];
  const ids = new Set(p.heroes.map(h => h.heroId));
  const cells = new Set<number>();
  const placed = new Set<string>();
  for (const s of placement) {
    if (!ids.has(s.heroId)) { errs.push(`Tướng ${content.heroes[s.heroId]?.name ?? s.heroId} không có trong đề.`); continue; }
    if (placed.has(s.heroId)) errs.push(`${content.heroes[s.heroId]?.name ?? s.heroId} bị xếp hai lần.`);
    placed.add(s.heroId);
    if (!(Number.isInteger(s.cell) && s.cell >= 0 && s.cell < GRID_CELLS)) errs.push(`Ô ${s.cell} không hợp lệ.`);
    else if (cells.has(s.cell)) errs.push(`Hai tướng cùng đứng ô ${s.cell}.`);
    cells.add(s.cell);
  }
  const missing = p.heroes.filter(h => !placed.has(h.heroId));
  if (missing.length) errs.push(`Còn phải xếp: ${missing.map(h => content.heroes[h.heroId]?.name ?? h.heroId).join(', ')}.`);
  if (p.rules?.length && errs.length === 0) errs.push(...checkLineup(puzzleTeam(p, placement), p.rules, content));
  return errs;
}

export interface PuzzleText {
  title: string;
  /** Gợi ý một câu, hiện khi người chơi bấm Gợi ý. */
  hint: string;
}

export interface PuzzleTexts {
  name: string;
  tagline: string;
  /** Câu khi giải được. */
  win: string[];
  /** Câu khi thua. */
  lose: string[];
  puzzles: Record<string, PuzzleText>;
}

const puzzleText = puzzleTextJson as unknown as PuzzleTexts;

/** Chữ chung của Thử Thách Trận Pháp. */
export function puzzleTexts(): PuzzleTexts {
  return puzzleText;
}

/** Chữ của câu id; chưa viết thì tiêu đề là "Câu đố" và không gợi ý. */
export function puzzleTextOf(id: string): PuzzleText {
  return puzzleText.puzzles[id] ?? { title: 'Câu đố', hint: '' };
}

/** Lỗi dữ liệu câu đố (rỗng là hợp lệ). Không chạy sim; test của core-puzzle kiểm lời giải mẫu thắng. */
export function validatePuzzles(d: PuzzleData, content: Content, itemIds: ReadonlySet<string>, features: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  if (!features.has(d.feature)) errors.push(`feature ${d.feature} không có`);
  if (Number.isNaN(Date.parse(`${d.epoch}T00:00:00Z`))) errors.push(`epoch ${d.epoch} không phải ngày`);
  if (!d.bg) errors.push('thiếu bg');
  for (const r of d.reward) {
    if (!itemIds.has(r.item)) errors.push(`thưởng ${r.item} không có`);
    if (!(Number.isInteger(r.qty) && r.qty > 0)) errors.push(`thưởng ${r.item} phải nguyên dương`);
  }
  if (d.puzzles.length === 0) errors.push('không có câu đố nào');
  const seen = new Set<string>();
  for (const p of d.puzzles) {
    if (!/^p\d{2,}$/.test(p.id)) errors.push(`câu ${p.id}: id phải dạng p01`);
    if (seen.has(p.id)) errors.push(`câu ${p.id} trùng`);
    seen.add(p.id);
    if (p.heroes.length === 0 || p.heroes.length > MAX_ON_FIELD) errors.push(`câu ${p.id}: phải có 1 đến ${MAX_ON_FIELD} tướng`);
    if (![1, 2, 3].includes(p.level)) errors.push(`câu ${p.id}: level phải là 1, 2 hoặc 3`);
    if (!p.lesson) errors.push(`câu ${p.id}: thiếu lesson`);
    for (const h of p.heroes) {
      if (!content.heroes[h.heroId] || content.heroes[h.heroId]!.monster) errors.push(`câu ${p.id}: tướng ${h.heroId} không có hoặc là quái`);
      if (!(Number.isInteger(h.level) && h.level >= 1)) errors.push(`câu ${p.id}: cấp ${h.heroId} sai`);
    }
    if (new Set(p.heroes.map(h => h.heroId)).size !== p.heroes.length) errors.push(`câu ${p.id}: tướng trùng`);
    if (p.enemy.length === 0 || p.enemy.length > MAX_ON_FIELD) errors.push(`câu ${p.id}: phải có 1 đến ${MAX_ON_FIELD} địch`);
    for (const u of p.enemy) {
      if (!content.heroes[u.heroId]) errors.push(`câu ${p.id}: địch ${u.heroId} không có`);
      if (!(Number.isInteger(u.cell) && u.cell >= 0 && u.cell < GRID_CELLS)) errors.push(`câu ${p.id}: địch ${u.heroId} ô ${u.cell} sai`);
      if (!(Number.isInteger(u.level) && u.level >= 1)) errors.push(`câu ${p.id}: cấp địch ${u.heroId} sai`);
    }
    if (new Set(p.enemy.map(u => u.cell)).size !== p.enemy.length) errors.push(`câu ${p.id}: địch trùng ô`);
    if (!Number.isInteger(p.seed)) errors.push(`câu ${p.id}: seed phải nguyên`);
    const sol = puzzlePlacementErrors(p, p.solution, content);
    if (sol.length) errors.push(`câu ${p.id}: lời giải mẫu sai: ${sol.join(' ')}`);
  }
  return errors;
}
