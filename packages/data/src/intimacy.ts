// Độ thân mật tướng. Số liệu ở intimacy.json, chữ ở text/intimacy.vi.json; logic ở @nxt/core reducers/intimacy.ts.
import data from './intimacy.json';
import text from './text/intimacy.vi.json';
import type { Reward } from './items';

export interface IntimacyGift {
  id: string;
  name: string;
  cost: Reward;
  points: number;
}

export interface IntimacyLevelDef {
  points: number;
  /** Thưởng vật phẩm của bậc. */
  reward?: Reward;
  /** Mảnh riêng của chính tướng đó. */
  shards?: number;
}

export interface IntimacyData {
  battlePoints: number;
  battleDailyCap: number;
  giftsPerDay: number;
  gifts: IntimacyGift[];
  levels: IntimacyLevelDef[];
  /** Bậc mở mẩu tiểu sử thứ 1, thứ 2. */
  bioLevels: number[];
  /** Tên bậc 0 tới 5. */
  names: string[];
}

export interface IntimacyText {
  lines: string[];
  bios: string[];
}

export const intimacyData = data as unknown as IntimacyData;
const texts = (text as unknown as { heroes: Record<string, IntimacyText> }).heroes;

/** Bậc ứng với điểm exp (0 tới số bậc). */
export function intimacyLevel(exp: number, d: IntimacyData = intimacyData): number {
  let lv = 0;
  for (const l of d.levels) if (exp >= l.points) lv++;
  return lv;
}

/** Thưởng bậc level (từ 1) của tướng heroId; shardItem dựng id mảnh riêng. */
export function intimacyReward(level: number, heroId: string, shardItem: (heroId: string) => string, d: IntimacyData = intimacyData): Reward {
  const l = d.levels[level - 1];
  if (!l) return [];
  return [...(l.reward ?? []), ...(l.shards ? [{ item: shardItem(heroId), qty: l.shards }] : [])];
}

export function intimacyText(heroId: string): IntimacyText {
  return texts[heroId] ?? { lines: [], bios: [] };
}

export function intimacyGift(id: string, d: IntimacyData = intimacyData): IntimacyGift | undefined {
  return d.gifts.find(g => g.id === id);
}

/** Lỗi dữ liệu; rỗng là đúng. heroIds là mọi tướng chơi được. */
export function validateIntimacy(itemIds: ReadonlySet<string>, heroIds: readonly string[], d: IntimacyData = intimacyData): string[] {
  const errs: string[] = [];
  let prev = 0;
  for (const l of d.levels) {
    if (!(l.points > prev)) errs.push('levels phải tăng dần');
    prev = l.points;
    for (const r of l.reward ?? []) if (!itemIds.has(r.item)) errs.push(`vật phẩm lạ ${r.item}`);
  }
  for (const g of d.gifts) {
    if (!(g.points > 0)) errs.push(`${g.id} points sai`);
    for (const c of g.cost) if (!itemIds.has(c.item)) errs.push(`${g.id} giá lạ ${c.item}`);
  }
  if (d.names.length !== d.levels.length + 1) errs.push('names phải có số bậc cộng 1 phần tử');
  for (const id of heroIds) {
    const t = texts[id];
    if (!t) { errs.push(`thiếu chữ thân mật ${id}`); continue; }
    if (t.lines.length !== d.levels.length) errs.push(`${id} cần ${d.levels.length} câu thoại`);
    if (t.bios.length !== d.bioLevels.length) errs.push(`${id} cần ${d.bioLevels.length} mẩu tiểu sử`);
  }
  return errs;
}
