// Vé phát mỗi ngày và mua thêm vé. Vé là vật phẩm (items.json kiểu ticket) có daily, cap, feature, buyGem.
//   - refillTickets: apply gọi sau mỗi lệnh thành công (trước khi nhiệm vụ đếm). Với mỗi vé có feature đã mở: tickets[id] khác
//     ngày game hiện tại (dayKey(ctx.now)) thì cộng daily cho mỗi ngày đã qua kể từ lần phát trước (chưa phát lần nào tính 1 ngày),
//     không vượt cap (đang có từ cap trở lên thì không cộng, không trừ), rồi ghi tickets[id] là ngày hiện tại.
//     Nhờ vậy vé có ngay khi vừa mở tính năng, và vắng mặt nhiều ngày thì tích tới cap.
//     Ngày phát gần nhất nằm sau ngày hiện tại (đồng hồ bị lùi) thì không phát, giữ nguyên ngày cũ để không phát hai lần.
//   - buy_ticket: mua 1 vé bằng kim cương buyGem[lần trong ngày], đếm ở daily.counters[ticketBuyCounter(id)]; vé mua không bị cap.
//   - Lệnh tiêu vé (buy_ticket, dungeon_win, dungeon_sweep) phát vé còn thiếu trước khi kiểm tra, để số vé màn hình thấy
//     (dungeonView cũng tính phần phát còn thiếu) khớp với số lệnh dùng.
import type { ItemId, Reward, RewardEntry } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { grant, spend } from './items';
import { fail, ok } from './util';

const GEM_ITEM = 'kimcuong';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Khóa đếm lượt mua vé trong ngày (daily.counters). */
export const ticketBuyCounter = (item: ItemId) => `ticket_buy:${item}`;

/** Số ngày từ ngày game last tới today (khóa YYYY-MM-DD); last hỏng hoặc chưa có tính là 1 ngày. */
function daysBetween(last: string | undefined, today: string): number {
  if (last === undefined) return 1;
  const a = Date.parse(`${last}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 1;
  return Math.round((b - a) / DAY_MS);
}

/** Phần thân của refillTickets, chỉ cần now và content (dungeonView dùng để hiện số vé sau khi phát). */
export function refillAt(state: PlayerState, now: number, content: GameContent): PlayerState {
  const today = dayKey(now, content.economy.daily);
  let items: Record<ItemId, number> | null = null;
  let tickets: Record<ItemId, string> | null = null;
  for (const def of Object.values(content.items)) {
    if (!def.feature || !(def.daily! > 0)) continue;
    const last = state.tickets[def.id];
    if (last === today) continue;
    if (!isUnlocked(def.feature, state, content)) continue;
    const days = daysBetween(last, today);
    if (days <= 0) continue;
    const have = (items ?? state.items)[def.id] ?? 0;
    const add = Math.max(0, Math.min(def.daily! * days, (def.cap ?? def.daily!) - have));
    if (add > 0) {
      items ??= { ...state.items };
      items[def.id] = have + add;
    }
    tickets ??= { ...state.tickets };
    tickets[def.id] = today;
  }
  if (!items && !tickets) return state;
  return { ...state, ...(items ? { items } : {}), ...(tickets ? { tickets } : {}) };
}

/** Phát vé mỗi ngày còn thiếu (xem đầu file). Không đổi gì thì trả lại đúng state đầu vào. */
export function refillTickets(state: PlayerState, ctx: Ctx): PlayerState {
  return refillAt(state, ctx.now, ctx.content);
}

/** Số lần đã mua vé item trong ngày game của now (daily.date khác ngày thì coi như 0). */
function boughtToday(state: PlayerState, item: ItemId, now: number, content: GameContent): number {
  return state.daily.date === dayKey(now, content.economy.daily) ? (state.daily.counters[ticketBuyCounter(item)] ?? 0) : 0;
}

/** Giá mua vé lần kế và số lượt còn trong ngày lúc now; cost null là hết lượt hoặc vé không bán. */
export function ticketBuyCost(state: PlayerState, item: ItemId, opts: { now: number; content: GameContent }): { cost: RewardEntry | null; left: number } {
  const table = opts.content.items[item]?.buyGem;
  if (!table || table.length === 0) return { cost: null, left: 0 };
  const used = boughtToday(state, item, opts.now, opts.content);
  const gem = table[used];
  return { cost: gem === undefined ? null : { item: GEM_ITEM, qty: gem }, left: Math.max(0, table.length - used) };
}

export function buyTicket(state: PlayerState, cmd: Extract<Command, { kind: 'buy_ticket' }>, ctx: Ctx) {
  const def = typeof cmd.item === 'string' ? ctx.content.items[cmd.item] : undefined;
  if (!def) return fail(`Không có vật phẩm ${String(cmd.item)}`);
  if (!def.buyGem || def.buyGem.length === 0) return fail(`${def.name} không bán`);
  if (def.feature && !isUnlocked(def.feature, state, ctx.content)) {
    return fail(`${def.name} ${unlockLabel(def.feature, ctx.content).toLowerCase()}`);
  }
  const base = refillTickets(state, ctx);
  const { cost: price } = ticketBuyCost(base, def.id, ctx);
  if (!price) return fail(`Hết lượt mua ${def.name} hôm nay`);
  const cost: Reward = [price];
  const paid = spend(base, cost, ctx);
  if (!paid) return fail(`Không đủ kim cương (cần ${price.qty}, có ${base.items[GEM_ITEM] ?? 0})`);
  const reward: Reward = [{ item: def.id, qty: 1 }];
  const granted = grant(paid, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const date = dayKey(ctx.now, ctx.content.economy.daily);
  const key = ticketBuyCounter(def.id);
  const counters = granted.state.daily.date === date ? granted.state.daily.counters : {};
  const bought = (counters[key] ?? 0) + 1;
  const next: PlayerState = { ...granted.state, daily: { date, counters: { ...counters, [key]: bought } } };
  return ok(next, { reward, cost, meta: { bought } });
}
