// Ba khuôn sự kiện có trò chơi: Lô Tô, Cá Ngựa, Ghép Tranh. Luật chung ở event_games.json, chữ ở
// text/event_games.vi.json; lượt và thưởng của từng sự kiện ở EventDef.game. Logic ở @nxt/core features/event-game.ts.
import type { EventDef, EventPointRule } from './events';
import { items } from './items';
import type { ItemId, Reward } from './items';
import json from './event_games.json';
import textJson from './text/event_games.vi.json';

export const EVENT_GAME_KINDS = ['loto', 'ca_ngua', 'ghep_tranh'] as const;
export type EventGameKind = (typeof EVENT_GAME_KINDS)[number];
export const isEventGameKind = (k: unknown): k is EventGameKind => (EVENT_GAME_KINDS as readonly unknown[]).includes(k);

export interface EventGame {
  /** Lượt chơi: start tặng sẵn, rules cộng thêm khi làm việc trong game, tối đa daily lượt mỗi ngày. */
  turns: { rules: EventPointRule[]; daily: number; start: number };
  /** Mua lượt bằng xu, không nhận Kim Cương. */
  buy?: { item: ItemId; qty: number; daily: number };
  /** loto: một hàng. ca_ngua: ô quà. ghep_tranh: một bức. */
  small: Reward;
  /** ca_ngua: ô rương. */
  chest?: Reward;
  /** loto: kín tờ thứ k. ca_ngua: về đích vòng thứ k. ghep_tranh: một phần tử, đủ cả bộ. Hết danh sách là hết thưởng. */
  big: Reward[];
  /** ghep_tranh: bộ tranh trong event_games.json và số mảnh mỗi túi. */
  set?: string;
  perBag?: number;
}

/** Phần game của một lễ trong holidays.json: sự kiện đi kèm, chạy đúng ngày giờ của lễ. */
export type HolidayGame = EventGame & { kind: EventGameKind; art?: string; board?: EventDef['board'] };

export type HorseCell = 'start' | 'blank' | 'gift' | 'chest' | 'back' | 'fwd' | 'again';
const CELLS: readonly HorseCell[] = ['start', 'blank', 'gift', 'chest', 'back', 'fwd', 'again'];

export interface PictureSet { frame: ItemId; pictures: ItemId[] }

export interface EventGamesData {
  /** dryCalls: số lượt không ra hàng trước khi lượt kế chắc chắn trúng. */
  loto: { numbers: number; size: number; dryCalls: number };
  horse: { back: number; fwd: number; cells: HorseCell[] };
  /** owned*: quà thay khi đã có sẵn tranh, khung từ năm trước. */
  pieces: { perPicture: number; swap: number; givePerDay: number; giveThanks: Reward; ownedPicture: Reward; ownedFrame: Reward };
  sets: Record<string, PictureSet>;
}

export const eventGamesData = json as unknown as EventGamesData;

export interface LotoVerse { hero: string; a: string; b: string }
export interface EventGamesText {
  loto: LotoVerse[];
  cells: Record<HorseCell, string>;
  sets: Record<string, string>;
  pictures: Record<string, string>;
}
export const eventGamesText = textJson as unknown as EventGamesText;

/** Khóa chữ của sự kiện đi kèm lễ: bỏ năm khỏi id `<lễ>_<năm>_<kind>`. */
export const holidayGameTextKey = (id: string): string => id.replace(/_\d{4}(?=_)/, '');

const posInt = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;

/** Lỗi của phần game. Dùng chung cho dữ liệu trong repo và sự kiện admin tạo. Loại GameEvent của rules do core soát. */
export function eventGameErrors(e: Pick<EventDef, 'kind' | 'game' | 'points'>, itemOk: (id: string) => boolean): string[] {
  const g = e.game;
  if (!isEventGameKind(e.kind)) return g === undefined ? [] : ['game chỉ đi với kind loto, ca_ngua, ghep_tranh'];
  if (!g || typeof g !== 'object') return [`kind ${e.kind} cần phần game`];
  const errs: string[] = [];
  const bad = (r: unknown) => !Array.isArray(r) || r.length === 0 || r.some(x => !x || !itemOk((x as { item: string }).item) || !posInt((x as { qty: number }).qty));
  const t = g.turns;
  if (!t || !Array.isArray(t.rules) || t.rules.length === 0 || t.rules.some(r => !r || typeof r.event !== 'string' || !posInt(r.points))) errs.push('game.turns cần rules, mỗi luật cộng số lượt nguyên dương');
  if (!t || !posInt(t.daily) || t.daily > 50 || !Number.isInteger(t.start) || t.start < 0 || t.start > 50) errs.push('game.turns daily phải từ 1 tới 50, start từ 0 tới 50');
  if (g.buy !== undefined) {
    if (!g.buy || !itemOk(g.buy.item) || !posInt(g.buy.qty) || !posInt(g.buy.daily)) errs.push('game.buy cần xu có thật, giá và số lần mỗi ngày nguyên dương');
    else if (g.buy.item === 'kimcuong') errs.push('game.buy không bán lượt bằng Kim Cương');
  }
  if (bad(g.small)) errs.push('game.small có thưởng hỏng');
  if (!Array.isArray(g.big) || g.big.length === 0 || g.big.length > 20 || g.big.some(bad)) errs.push('game.big cần 1 tới 20 phần thưởng');
  if (e.kind === 'ca_ngua' ? bad(g.chest) : g.chest !== undefined) errs.push('game.chest là thưởng ô rương, chỉ Cá Ngựa có và phải có');
  if (e.kind === 'ca_ngua' && e.points) errs.push('Cá Ngựa dùng điểm sự kiện để xếp hạng quãng đường, không kèm bảng điểm');
  if (e.kind === 'ghep_tranh') {
    if (!g.set || !eventGamesData.sets[g.set]) errs.push(`game.set không có bộ tranh ${String(g.set)}`);
    if (!posInt(g.perBag) || g.perBag > 5) errs.push('game.perBag phải từ 1 tới 5');
    if (Array.isArray(g.big) && g.big.length !== 1) errs.push('Ghép Tranh chỉ có một phần thưởng big cho cả bộ');
  } else if (g.set !== undefined || g.perBag !== undefined) errs.push('game.set, perBag chỉ dùng cho Ghép Tranh');
  return errs;
}

export function validateEventGames(heroIds: readonly string[], d: EventGamesData = eventGamesData, text: EventGamesText = eventGamesText): string[] {
  const errs: string[] = [];
  const { loto, horse, pieces } = d;
  if (loto.size !== 5 || loto.numbers % loto.size !== 0 || loto.numbers / loto.size < loto.size) errs.push('loto: tờ 5x5, mỗi cột cần ít nhất 5 số');
  if (!posInt(loto.dryCalls)) errs.push('loto: dryCalls phải nguyên dương');
  if (text.loto.length !== loto.numbers) errs.push(`loto: cần ${loto.numbers} câu rao`);
  for (const [i, v] of text.loto.entries()) if (!v.a || !v.b || !heroIds.includes(v.hero)) errs.push(`loto: câu ${i + 1} hỏng`);
  if (horse.cells.length !== 40 || horse.cells[0] !== 'start') errs.push('horse: bàn 40 ô, ô đầu là start');
  horse.cells.forEach((c, i) => {
    if (!CELLS.includes(c) || (c === 'start') !== (i === 0)) errs.push(`horse: ô ${i} lạ`);
    if (c === 'back' && i < horse.back) errs.push(`horse: ô ${i} lùi quá chuồng`);
    if (c === 'fwd' && i + horse.fwd >= horse.cells.length) errs.push(`horse: ô ${i} tiến qua đích`);
  });
  if (!posInt(pieces.perPicture) || !posInt(pieces.swap) || !posInt(pieces.givePerDay)) errs.push('pieces: số phải nguyên dương');
  for (const r of [...pieces.giveThanks, ...pieces.ownedPicture, ...pieces.ownedFrame]) if (!items[r.item] || !posInt(r.qty)) errs.push('pieces: thưởng hỏng');
  const seen = new Set<string>();
  for (const [id, s] of Object.entries(d.sets)) {
    if (s.pictures.length !== 4) errs.push(`bộ ${id}: cần 4 bức`);
    if (!text.sets[id]) errs.push(`bộ ${id}: thiếu tên`);
    for (const p of [...s.pictures, s.frame]) {
      if (items[p]?.type !== 'cosmetic') errs.push(`bộ ${id}: ${p} không phải đồ trang trí`);
      if (seen.has(p)) errs.push(`bộ ${id}: ${p} trùng`);
      seen.add(p);
    }
    for (const p of s.pictures) if (!p.startsWith('nt_tranh_') || !text.pictures[p]) errs.push(`bộ ${id}: tranh ${p} sai id hay thiếu tên`);
  }
  return errs;
}

