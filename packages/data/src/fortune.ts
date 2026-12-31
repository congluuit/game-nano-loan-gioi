// Xin Xăm đầu ngày và Gieo Quẻ Đầu Năm. Số liệu ở fortune.json, chữ ở text/fortune.vi.json, luật ở @nxt/core
// features/fortune.ts.
import type { Reward } from './items';
import fortuneJson from './fortune.json';
import textJson from './text/fortune.vi.json';

export type FortuneRank = 'dai_cat' | 'cat' | 'binh' | 'hung' | 'dai_hung';
export const FORTUNE_RANKS: readonly FortuneRank[] = ['dai_cat', 'cat', 'binh', 'hung', 'dai_hung'];
export type FortuneLocKind = 'gold' | 'quick' | 'ticket' | 'shop';
export const FORTUNE_LOCS: readonly FortuneLocKind[] = ['gold', 'quick', 'ticket', 'shop'];

export interface FortuneRankDef {
  id: FortuneRank;
  /** Phần trăm ra ngày thường, ngày Tết (mỗi cột tổng 100). */
  weight: number;
  tet: number;
  /** gold, shop: phần trăm; quick: số lượt; ticket: số vé. */
  loc: Record<FortuneLocKind, number>;
}
export interface FortuneSlipDef { id: string; rank: FortuneRank }

export interface FortuneData {
  feature: string;
  drawsPerDay: number;
  ranks: FortuneRankDef[];
  shops: string[];
  /** Vé phó bản theo tính năng mở; vé đầu dùng khi chưa mở phó bản nào. */
  tickets: { feature: string; item: string }[];
  /** Xin đủ ngần này lần quẻ thường thì các lần sau chỉ ra quẻ chưa có, tới khi đủ sổ. */
  bookDraws: number;
  bookReward: Reward;
  streakDays: number;
  streakReward: Reward;
  tet: { days: number; extraDraws: number; goodDay: number; goodRanks: FortuneRank[]; first: string[] };
  slips: FortuneSlipDef[];
  tetSlips: FortuneSlipDef[];
}
export interface FortuneText {
  ranks: Record<FortuneRank, string>;
  loc: Record<FortuneLocKind, { name: string; desc: string }>;
  name: string;
  tetName: string;
  slips: Record<string, { name: string; poem: string[]; note: string }>;
}

export const fortuneData = fortuneJson as unknown as FortuneData;
export const fortuneText = textJson as unknown as FortuneText;

const DAY_MS = 86_400_000;

/** Ngày thứ mấy của tuần Tết (mùng 1 là 1) theo ngày game YYYY-MM-DD; 0 là ngoài tuần Tết. */
export function fortuneTetDay(day: string, d: FortuneData = fortuneData): number {
  const at = Date.parse(`${day}T00:00:00Z`);
  for (const f of d.tet.first) {
    const n = Math.round((at - Date.parse(`${f}T00:00:00Z`)) / DAY_MS) + 1;
    if (n >= 1 && n <= d.tet.days) return n;
  }
  return 0;
}

export function fortuneSlip(id: string, d: FortuneData = fortuneData): FortuneSlipDef | undefined {
  return d.slips.find(s => s.id === id) ?? d.tetSlips.find(s => s.id === id);
}

/** Lỗi dữ liệu xin xăm; rỗng là đúng. */
export function validateFortune(itemIds: ReadonlySet<string>, shopIds: ReadonlySet<string>, d: FortuneData = fortuneData, text: FortuneText = fortuneText): string[] {
  const errs: string[] = [];
  const natural = (n: number) => Number.isInteger(n) && n > 0;
  if (!natural(d.drawsPerDay) || !natural(d.streakDays) || !natural(d.bookDraws)) errs.push('số lượt, số ngày chuỗi hay bookDraws sai');
  if (d.ranks.map(r => r.id).join() !== FORTUNE_RANKS.join()) errs.push('ranks phải đủ năm hạng đúng thứ tự');
  for (const col of ['weight', 'tet'] as const) {
    if (d.ranks.reduce((a, r) => a + r[col], 0) !== 100) errs.push(`tổng ${col} khác 100`);
  }
  for (const r of d.ranks) {
    if (!(r.weight > 0) || !(r.tet > 0)) errs.push(`${r.id} tỷ lệ phải dương`);
    if (FORTUNE_LOCS.some(k => !natural(r.loc[k])) || r.loc.gold > 50 || r.loc.shop > 50) errs.push(`${r.id} độ lớn lộc sai`);
  }
  for (const s of d.shops) if (!shopIds.has(s)) errs.push(`cửa hàng lạ ${s}`);
  if (!d.tickets.length) errs.push('thiếu tickets');
  for (const id of [...d.tickets.map(t => t.item), ...d.bookReward.map(r => r.item), ...d.streakReward.map(r => r.item)]) {
    if (!itemIds.has(id)) errs.push(`vật phẩm lạ ${id}`);
  }
  if (!natural(d.tet.days) || !(d.tet.extraDraws >= 0) || !d.tet.goodRanks.length) errs.push('tet sai số');
  for (const f of d.tet.first) if (!Number.isFinite(Date.parse(`${f}T00:00:00Z`))) errs.push(`mùng 1 sai ngày ${f}`);
  const ids = new Set<string>();
  for (const s of [...d.slips, ...d.tetSlips]) {
    if (ids.has(s.id)) errs.push(`trùng quẻ ${s.id}`);
    ids.add(s.id);
    if (!FORTUNE_RANKS.includes(s.rank)) errs.push(`${s.id} hạng lạ`);
    const w = text.slips[s.id];
    if (!w || !w.name || w.poem.length !== 2 || !w.note) errs.push(`${s.id} thiếu chữ`);
  }
  for (const id of FORTUNE_RANKS) {
    if (![d.slips, d.tetSlips].every(l => l.some(s => s.rank === id))) errs.push(`hạng ${id} thiếu quẻ`);
  }
  return errs;
}
