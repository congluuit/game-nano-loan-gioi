// Xin Xăm đầu ngày và Gieo Quẻ Đầu Năm. Số liệu ở @nxt/data fortune.json.
//   - fortune_draw: một lượt mỗi ngày game (tuần Tết thêm tet.extraDraws), ra một quẻ kèm hai Lộc Ngày. Quẻ trước chưa chọn lộc thì
//     chưa xin tiếp được. Ghi sổ, tính chuỗi và trao quà chuỗi, quà đủ sổ ngay ở lệnh này.
//   - fortune_pick: chọn một trong hai lộc của quẻ vừa ra. Vé cấp ngay; ba loại kia có hạn tới giờ đổi ngày.
//   - Vàng treo máy cộng ở after, giá nhận nhanh và giá cửa hàng đọc qua fortuneQuick, fortuneShopPct (reducers/idle.ts, shops.ts).
import { FORTUNE_LOCS, fortuneData, fortuneSlip, fortuneTetDay, gameDayStart, mergeReward } from '@nxt/data';
import type { FortuneLocKind, FortuneRank, FortuneSlipDef, Reward } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState } from '../state';
import type { FeatureModule } from './types';
import { dayKey } from '../reducers/daily';
import { grant } from '../reducers/items';
import { fail, isInt, ok } from '../reducers/util';
import { isUnlocked, unlockLabel } from '../unlocks';

const DAY_MS = 86_400_000;
const GOLD = 'vang';

export interface FortuneLoc { kind: FortuneLocKind; n: number; /** Vé phó bản của lộc ticket. */ item?: string }
export interface FortuneDraw {
  id: string;
  options: FortuneLoc[];
  /** Chỉ số lộc đã chọn trong options. */
  picked?: number;
  /** quick: số lượt nhận nhanh đã dùng lúc chọn, các lượt thêm chen vào ngay sau đó. */
  quickAt?: number;
  /** shop: đã mua món được giảm. */
  used?: boolean;
}
export interface FortuneState {
  /** Ngày game của today. */
  day: string;
  today: FortuneDraw[];
  /** Lộc vàng treo máy: giữ qua ngày tới lần nhận rương kế, vì phần treo trong hạn vẫn được cộng. */
  gold: { n: number; from: number; until: number }[];
  book: string[];
  tet: string[];
  /** Tổng lần xin quẻ thường. */
  total: number;
  streak: number;
  lastDay: string;
  /** Đã nhận quà đủ sổ. */
  full: boolean;
}

export type FortuneCommand =
  | { kind: 'fortune_draw' }
  | { kind: 'fortune_pick'; index: number }
  /** reset: trả lượt hôm nay. book: đặt sổ còn ngần này quẻ thường đầu tiên và tổng lần xin bằng số đó. */
  | { kind: 'dev_fortune'; reset?: boolean; book?: number };

const EMPTY: FortuneState = { day: '', today: [], gold: [], book: [], tet: [], total: 0, streak: 0, lastDay: '', full: false };
const of = (s: PlayerState): FortuneState => s.fortune ?? EMPTY;

function todayDraws(state: PlayerState, now: number, content: GameContent): FortuneDraw[] {
  const f = state.fortune;
  return f && f.day === dayKey(now, content.economy.daily) ? f.today : [];
}

const pickedLoc = (d: FortuneDraw): FortuneLoc | undefined => (d.picked === undefined ? undefined : d.options[d.picked]);

// Lộc đang có hiệu lực

/** Lượt nhận nhanh thêm: tổng số lượt, và số lượt đã dùng quy về bảng giá thường (free: lượt kế là lượt thêm). */
export function fortuneQuick(state: PlayerState, used: number, now: number, content: GameContent): { extra: number; used: number; free: boolean } {
  let extra = 0;
  let u = used;
  let free = false;
  const list = todayDraws(state, now, content);
  for (let i = list.length - 1; i >= 0; i--) {
    const d = list[i]!;
    const l = pickedLoc(d);
    if (l?.kind !== 'quick') continue;
    extra += l.n;
    if (free) continue;
    const at = d.quickAt ?? 0;
    if (u >= at + l.n) u -= l.n;
    else if (u >= at) free = true;
  }
  return { extra, used: u, free };
}

const shopLoc = (d: FortuneDraw) => { const l = pickedLoc(d); return l?.kind === 'shop' && !d.used ? l : undefined; };

/** Phần trăm giảm của lộc cho món giá vàng ở cửa hàng id (0 là không có hay đã dùng). Hai lộc thì mỗi lần mua dùng một, lộc to trước. */
export function fortuneShopPct(state: PlayerState, now: number, id: string, content: GameContent): number {
  if (!fortuneData.shops.includes(id)) return 0;
  return Math.max(0, ...todayDraws(state, now, content).map(d => shopLoc(d)?.n ?? 0));
}

/** Đánh dấu đã dùng lộc giảm giá pct phần trăm. */
export function fortuneShopUsed(state: PlayerState, pct: number): PlayerState {
  const f = of(state);
  const i = f.today.findIndex(d => shopLoc(d)?.n === pct);
  if (i < 0) return state;
  return { ...state, fortune: { ...f, today: f.today.map((d, k) => (k === i ? { ...d, used: true } : d)) } };
}

/** Vàng cộng thêm trên base vàng gốc, treo từ from trong span ms (span 0: tính tại thời điểm from). */
function goldBonus(gold: FortuneState['gold'], base: number, from: number, span: number): number {
  let share = 0;
  for (const g of gold) {
    const part = span > 0
      ? Math.max(0, Math.min(from + span, g.until) - Math.max(from, g.from)) / span
      : (from >= g.from && from < g.until ? 1 : 0);
    share += part * g.n;
  }
  return Math.floor((base * share) / 100);
}

// Xem

export interface FortuneView {
  unlocked: boolean;
  /** Ngày thứ mấy của tuần Tết, 0 là ngày thường. */
  tetDay: number;
  left: number;
  max: number;
  today: FortuneDraw[];
  /** Quẻ đang chờ chọn lộc. */
  pending: FortuneDraw | null;
  /** Lộc đã chọn hôm nay, theo thứ tự. */
  picked: { loc: FortuneLoc; used: boolean }[];
  /** Giờ đổi ngày (ms). */
  until: number;
  streak: number;
  /** Phần trăm từng hạng của lượt kế. */
  odds: Record<FortuneRank, number>;
  /** Lượt kế chắc chắn ra quẻ chưa có trong sổ. */
  onlyNew: boolean;
  /** Số lần xin nữa thì chỉ ra quẻ mới (0 là đã tới). */
  toOnlyNew: number;
  book: string[];
  tet: string[];
}

/** Quẻ có thể ra ở lượt kế và trọng số từng hạng. */
function poolOf(f: FortuneState, tetDay: number): { slips: FortuneSlipDef[]; weight: Record<FortuneRank, number>; onlyNew: boolean } {
  const d = fortuneData;
  const missing = d.slips.filter(s => !f.book.includes(s.id));
  const onlyNew = tetDay === 0 && f.total >= d.bookDraws && missing.length > 0;
  const slips = tetDay > 0 ? d.tetSlips : onlyNew ? missing : d.slips;
  const good = tetDay > 0 && tetDay <= d.tet.goodDay ? d.tet.goodRanks : null;
  const weight = {} as Record<FortuneRank, number>;
  for (const r of d.ranks) {
    const can = (!good || good.includes(r.id)) && slips.some(s => s.rank === r.id);
    weight[r.id] = can ? (tetDay > 0 ? r.tet : r.weight) : 0;
  }
  return { slips, weight, onlyNew };
}

export function fortuneView(state: PlayerState, opts: { now: number; content: GameContent }): FortuneView {
  const { now, content } = opts;
  const daily = content.economy.daily;
  const day = dayKey(now, daily);
  const f = of(state);
  const today = todayDraws(state, now, content);
  const tetDay = fortuneTetDay(day);
  const max = fortuneData.drawsPerDay + (tetDay > 0 ? fortuneData.tet.extraDraws : 0);
  const { weight, onlyNew } = poolOf(f, tetDay);
  const total = Object.values(weight).reduce((a, b) => a + b, 0);
  const odds = Object.fromEntries(Object.entries(weight).map(([k, w]) => [k, (w * 100) / total])) as Record<FortuneRank, number>;
  return {
    unlocked: isUnlocked('fortune', state, content),
    tetDay, max, left: Math.max(0, max - today.length), today,
    pending: today.find(x => x.picked === undefined) ?? null,
    picked: today.flatMap(x => { const loc = pickedLoc(x); return loc ? [{ loc, used: !!x.used }] : []; }),
    until: gameDayStart(day, daily) + DAY_MS,
    streak: f.lastDay === day || f.lastDay === dayKey(now - DAY_MS, daily) ? f.streak : 0,
    odds, onlyNew, toOnlyNew: Math.max(0, fortuneData.bookDraws - f.total),
    book: f.book, tet: f.tet
  };
}

// Lệnh

function rollOptions(state: PlayerState, rank: FortuneRank, taken: FortuneLocKind[], ctx: Ctx): FortuneLoc[] {
  const { content } = ctx;
  const size = fortuneData.ranks.find(r => r.id === rank)!.loc;
  // Chỉ đưa lộc dùng được lúc này; vé thì giữ được nên lúc nào cũng có.
  const open = FORTUNE_LOCS.filter(k => {
    if (k === 'quick') return isUnlocked('idle_quick', state, content);
    if (k === 'shop') return content.shops.shops.some(s => fortuneData.shops.includes(s.id) && isUnlocked(s.feature, state, content));
    return true;
  });
  const fresh = open.filter(k => !taken.includes(k));
  const bag = fresh.length >= 2 ? fresh : open;
  const first = bag.splice(ctx.rng.int(bag.length), 1)[0]!;
  const second = bag[ctx.rng.int(bag.length)]!;
  return [first, second].map(kind => {
    if (kind !== 'ticket') return { kind, n: size[kind] };
    const tickets = fortuneData.tickets.filter(t => isUnlocked(t.feature as Parameters<typeof isUnlocked>[0], state, content));
    return { kind, n: size.ticket, item: tickets.length > 0 ? tickets[ctx.rng.int(tickets.length)]!.item : fortuneData.tickets[0]!.item };
  });
}

function draw(state: PlayerState, ctx: Ctx): ApplyResult {
  const { content, now } = ctx;
  const v = fortuneView(state, { now, content });
  if (!v.unlocked) return fail(`Xin Xăm ${unlockLabel('fortune', content).toLowerCase()}`);
  if (v.pending) return fail('Chọn lộc của quẻ vừa rồi trước đã');
  if (v.left <= 0) return fail('Hôm nay xin quẻ rồi, mai quay lại');

  const f = of(state);
  const day = dayKey(now, content.economy.daily);
  const { slips, weight } = poolOf(f, v.tetDay);
  let x = ctx.rng.next() * Object.values(weight).reduce((a, b) => a + b, 0);
  let rank: FortuneRank | undefined;
  for (const r of fortuneData.ranks) {
    if (weight[r.id] <= 0) continue;
    rank = r.id;
    if (x < weight[r.id]) break;
    x -= weight[r.id];
  }
  let same = slips.filter(s => s.rank === rank);
  if (v.tetDay > 0) {
    const unseen = same.filter(s => !f.tet.includes(s.id));
    if (unseen.length > 0) same = unseen;
  }
  const slip = same[ctx.rng.int(same.length)]!;
  const options = rollOptions(state, slip.rank, v.picked.map(p => p.loc.kind), ctx);

  const list = v.tetDay > 0 ? 'tet' : 'book';
  const isNew = !f[list].includes(slip.id);
  const firstToday = f.lastDay !== day;
  const streak = firstToday ? (v.streak % fortuneData.streakDays) + 1 : f.streak;
  const next: FortuneState = {
    ...f, day, today: [...v.today, { id: slip.id, options }], lastDay: day, streak,
    total: f.total + (v.tetDay > 0 ? 0 : 1),
    [list]: isNew ? [...f[list], slip.id] : f[list]
  };
  const reward: Reward = [];
  const streakDone = firstToday && streak === fortuneData.streakDays;
  if (streakDone) reward.push(...fortuneData.streakReward);
  const bookDone = !f.full && next.book.length >= fortuneData.slips.length;
  if (bookDone) { reward.push(...fortuneData.bookReward); next.full = true; }
  const granted = grant({ ...state, fortune: next }, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward: mergeReward(reward), cost: [], meta: { slip: slip.id, isNew, streak, streakDone, bookDone } });
}

function pick(state: PlayerState, index: number, ctx: Ctx): ApplyResult {
  const { content, now } = ctx;
  const v = fortuneView(state, { now, content });
  if (!v.pending) return fail('Chưa có quẻ nào chờ chọn lộc');
  const loc = isInt(index) ? v.pending.options[index] : undefined;
  if (!loc) return fail(`Không có lộc ${String(index)}`);
  const f = of(state);
  const quickUsed = state.daily.date === f.day ? (state.daily.counters['idle_quick'] ?? 0) : 0;
  const today = f.today.map(d => (d === v.pending ? { ...d, picked: index, ...(loc.kind === 'quick' ? { quickAt: quickUsed } : {}) } : d));
  const gold = loc.kind === 'gold' ? [...f.gold, { n: loc.n, from: now, until: v.until }] : f.gold;
  const reward: Reward = loc.kind === 'ticket' ? [{ item: loc.item!, qty: loc.n }] : [];
  const granted = grant({ ...state, fortune: { ...f, today, gold } }, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost: [], meta: { loc: loc.kind, n: loc.n } });
}

function dev(state: PlayerState, cmd: Extract<FortuneCommand, { kind: 'dev_fortune' }>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_fortune chỉ chạy ở bản dev');
  let f = of(state);
  if (cmd.reset) f = { ...f, today: [], gold: [] };
  if (isInt(cmd.book) && cmd.book >= 0) f = { ...f, book: fortuneData.slips.slice(0, cmd.book).map(s => s.id), total: cmd.book, full: false };
  return ok({ ...state, fortune: f }, { reward: [], cost: [] });
}

/** Cộng vàng của lộc vào rương treo máy và nhận nhanh, tính trên thưởng gốc (meta.idleBase) để không nhân chồng tính năng khác. */
function after(start: PlayerState, cmd: Command, routed: ApplyResult & { ok: true }, ctx: Ctx): ApplyResult {
  if (cmd.kind !== 'claim_idle' && cmd.kind !== 'quick_idle') return routed;
  const f = routed.state.fortune;
  if (!f || f.gold.length === 0) return routed;
  const meta = routed.result.meta ?? {};
  const base = (meta['idleBase'] as unknown as Reward | undefined) ?? routed.result.reward;
  const amount = base.reduce((a, r) => a + (r.item === GOLD ? r.qty : 0), 0);
  const claim = cmd.kind === 'claim_idle';
  const span = claim ? Number(meta['elapsedMs']) || 0 : 0;
  const bonus = claim && span <= 0 ? 0 : goldBonus(f.gold, amount, claim ? start.idle.lastClaimAt : ctx.now, span);
  // Rương vừa nhận xong thì lộc đã hết hạn không còn phần treo nào để cộng.
  const gold = claim ? f.gold.filter(g => g.until > ctx.now) : f.gold;
  let state = gold.length === f.gold.length ? routed.state : { ...routed.state, fortune: { ...f, gold } };
  if (bonus <= 0) return state === routed.state ? routed : { ...routed, state };
  const extra: Reward = [{ item: GOLD, qty: bonus }];
  const granted = grant(state, extra, ctx);
  if (!granted.ok) return routed;
  state = granted.state;
  return ok(state, { ...routed.result, reward: mergeReward([...routed.result.reward, ...extra]), meta: { ...meta, idleBase: base as unknown as string, fortuneGold: bonus } });
}

// Dọn save

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const count = (x: unknown): number => (isInt(x) && x > 0 ? x : 0);
const text = (x: unknown): string => (typeof x === 'string' ? x : '');

function cleanLoc(x: unknown): FortuneLoc | null {
  if (!isObj(x) || !FORTUNE_LOCS.includes(x['kind'] as FortuneLocKind)) return null;
  const kind = x['kind'] as FortuneLocKind;
  const top = Math.max(...fortuneData.ranks.map(r => r.loc[kind]));
  const n = Math.min(top, count(x['n']));
  if (n === 0) return null;
  if (kind !== 'ticket') return { kind, n };
  const item = fortuneData.tickets.find(t => t.item === x['item'])?.item;
  return item ? { kind, n, item } : null;
}

function cleanDraw(x: unknown): FortuneDraw | null {
  if (!isObj(x) || !fortuneSlip(text(x['id'])) || !Array.isArray(x['options'])) return null;
  const options = x['options'].map(cleanLoc);
  if (options.length !== 2 || options.some(o => o === null)) return null;
  const picked = x['picked'] === 0 || x['picked'] === 1 ? x['picked'] : undefined;
  return {
    id: text(x['id']), options: options as FortuneLoc[],
    ...(picked !== undefined ? { picked } : {}),
    ...(picked !== undefined && isInt(x['quickAt']) ? { quickAt: count(x['quickAt']) } : {}),
    ...(x['used'] === true ? { used: true } : {})
  };
}

function clean(s: PlayerState, raw: Record<string, unknown>): void {
  const r = raw['fortune'];
  delete s.fortune;
  if (!isObj(r)) return;
  const ids = (x: unknown, from: FortuneSlipDef[]) => from.filter(q => Array.isArray(x) && x.includes(q.id)).map(q => q.id);
  const book = ids(r['book'], fortuneData.slips);
  const max = fortuneData.drawsPerDay + fortuneData.tet.extraDraws;
  const today = Array.isArray(r['today']) ? r['today'].slice(0, max).map(cleanDraw) : [];
  const top = Math.max(...fortuneData.ranks.map(x => x.loc.gold));
  const gold = (Array.isArray(r['gold']) ? r['gold'] : []).flatMap(g => {
    if (!isObj(g) || !Number.isFinite(g['from']) || !Number.isFinite(g['until'])) return [];
    const from = g['from'] as number;
    const until = Math.min(g['until'] as number, from + DAY_MS);
    const n = Math.min(top, count(g['n']));
    return n > 0 && until > from ? [{ n, from, until }] : [];
  });
  s.fortune = {
    day: text(r['day']), today: today.filter((d): d is FortuneDraw => d !== null), gold,
    book, tet: ids(r['tet'], fortuneData.tetSlips),
    total: Math.max(book.length, count(r['total'])), streak: Math.min(fortuneData.streakDays, count(r['streak'])),
    lastDay: text(r['lastDay']), full: r['full'] === true
  };
}

export const fortuneFeature: FeatureModule<FortuneCommand> = {
  kinds: ['fortune_draw', 'fortune_pick', 'dev_fortune'],
  apply(state: PlayerState, cmd: FortuneCommand, ctx: Ctx): ApplyResult {
    switch (cmd.kind) {
      case 'fortune_draw': return draw(state, ctx);
      case 'fortune_pick': return pick(state, cmd.index, ctx);
      case 'dev_fortune': return dev(state, cmd, ctx);
    }
  },
  after,
  clean
};
