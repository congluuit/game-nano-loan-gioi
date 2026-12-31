// Vé phát mỗi ngày và mua vé: refillTickets, ticketBuyCost, buy_ticket. Số liệu đọc từ ctx.content (items.json, unlocks.json).
import { describe, expect, it } from 'vitest';
import { apply, dayKey, makeCtx, ticketBuyCost, ticketBuyCounter } from '../src';
import type { Ctx, PlayerState } from '../src';
import { refillTickets } from '../src/reducers/tickets';
import { unlockStage } from '../src/unlocks';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const DAY = 24 * 60 * 60 * 1000;
const TICKET = 've_vang';

const withCleared = (state: PlayerState, cleared: number): PlayerState => ({ ...state, campaign: { ...state.campaign, cleared } });
const today = (ctx: Ctx) => dayKey(ctx.now, ctx.content.economy.daily);
const dayBefore = (ctx: Ctx, days: number) => dayKey(ctx.now - days * DAY, ctx.content.economy.daily);
const withTicketDate = (state: PlayerState, item: string, date: string): PlayerState => ({ ...state, tickets: { ...state.tickets, [item]: date } });

/** Vé có feature, daily, cap (ve_vang) và ải mở tính năng của nó. */
function ticketDef(ctx: Ctx) {
  const def = ctx.content.items[TICKET]!;
  return { def, daily: def.daily!, cap: def.cap!, gem: def.buyGem!, stage: unlockStage(def.feature!, ctx.content) };
}

describe('refillTickets', () => {
  it('tính năng khóa thì không phát, trả đúng object đầu vào', () => {
    const { state, ctx } = setup();
    const { stage } = ticketDef(ctx);
    const locked = withCleared(state, stage - 1);
    expect(refillTickets(locked, ctx)).toBe(locked);
    expect(locked.items[TICKET] ?? 0).toBe(0);
  });

  it('vé có ngay khi qua ải mở tính năng (win_stage chạy refill sau lệnh)', () => {
    const { state, ctx } = setup();
    const { daily, stage } = ticketDef(ctx);
    const r = mustOk(withCleared(state, stage - 1), { kind: 'win_stage', stage }, ctx);
    expect(r.state.items[TICKET]).toBe(daily);
    expect(r.state.tickets[TICKET]).toBe(today(ctx));
  });

  it('chưa phát lần nào thì phát đúng 1 ngày; cùng ngày gọi lại không đổi', () => {
    const { state, ctx } = setup();
    const { daily, stage } = ticketDef(ctx);
    const first = refillTickets(withCleared(state, stage), ctx);
    expect(first.items[TICKET]).toBe(daily);
    expect(refillTickets(first, ctx)).toBe(first);
  });

  it('vắng nhiều ngày thì cộng daily mỗi ngày, không vượt cap', () => {
    const { state, ctx } = setup();
    const { daily, cap, stage } = ticketDef(ctx);
    const base = withCleared(state, stage);
    for (const days of [1, 2, 3, 30]) {
      const s = refillTickets(withTicketDate(base, TICKET, dayBefore(ctx, days)), ctx);
      expect(s.items[TICKET]).toBe(Math.min(cap, daily * days));
      expect(s.tickets[TICKET]).toBe(today(ctx));
    }
    const some = refillTickets(withItems(withTicketDate(base, TICKET, dayBefore(ctx, 1)), { [TICKET]: cap - 1 }), ctx);
    expect(some.items[TICKET]).toBe(cap);
  });

  it('đang có từ cap trở lên (vé mua) thì không cộng, không cắt, chỉ ghi ngày', () => {
    const { state, ctx } = setup();
    const { cap, stage } = ticketDef(ctx);
    const s = withItems(withTicketDate(withCleared(state, stage), TICKET, dayBefore(ctx, 5)), { [TICKET]: cap + 3 });
    const r = refillTickets(s, ctx);
    expect(r.items[TICKET]).toBe(cap + 3);
    expect(r.tickets[TICKET]).toBe(today(ctx));
  });

  it('ngày phát gần nhất ở tương lai (đồng hồ lùi) thì không phát', () => {
    const { state, ctx } = setup();
    const { stage } = ticketDef(ctx);
    const future = withTicketDate(withCleared(state, stage), TICKET, dayKey(ctx.now + 2 * DAY, ctx.content.economy.daily));
    const all = Object.fromEntries(Object.values(ctx.content.items).filter(d => d.feature && d.daily).map(d => [d.id, future.tickets[TICKET]!]));
    const s = { ...future, tickets: all };
    expect(refillTickets(s, ctx)).toBe(s);
  });

  it('chỉ phát vé có feature đã mở; vé có daily mà không có feature không phát', () => {
    const { state, ctx } = setup();
    const s = refillTickets(withCleared(state, ctx.content.maxStage), ctx);
    for (const def of Object.values(ctx.content.items)) {
      if (!def.daily) continue;
      if (def.feature) expect(s.items[def.id], def.id).toBe(def.daily);
      else expect(s.items[def.id] ?? 0, def.id).toBe(state.items[def.id] ?? 0);
    }
    const mid = refillTickets(withCleared(state, ticketDef(ctx).stage), ctx);
    for (const def of Object.values(ctx.content.items)) {
      if (!def.feature || !def.daily) continue;
      const open = ticketDef(ctx).stage >= unlockStage(def.feature, ctx.content);
      expect(mid.items[def.id] ?? 0, def.id).toBe(open ? def.daily : 0);
      expect(mid.tickets[def.id] !== undefined, def.id).toBe(open);
    }
  });

  it('sang ngày mới thì lệnh bất kỳ cũng phát vé', () => {
    const { state, ctx } = setup();
    const { daily, stage } = ticketDef(ctx);
    const s0 = refillTickets(withCleared(state, stage), ctx);
    const next = makeCtx(NOW + DAY, 1);
    const r = mustOk(s0, { kind: 'daily_reset' }, next);
    expect(r.state.items[TICKET]).toBe(2 * daily);
  });
});

describe('buy_ticket', () => {
  function ready(gem = 10_000) {
    const { state, ctx } = setup();
    const { stage } = ticketDef(ctx);
    return { state: withItems(refillTickets(withCleared(state, stage), ctx), { kimcuong: gem }), ctx };
  }

  it('giá theo lần trong ngày từ buyGem, hết bảng thì từ chối', () => {
    const { state, ctx } = ready();
    const { gem } = ticketDef(ctx);
    let s = state;
    for (let i = 0; i < gem.length; i++) {
      expect(ticketBuyCost(s, TICKET, ctx)).toEqual({ cost: { item: 'kimcuong', qty: gem[i] }, left: gem.length - i });
      const r = mustOk(s, { kind: 'buy_ticket', item: TICKET }, ctx);
      expect(r.result.cost).toEqual([{ item: 'kimcuong', qty: gem[i] }]);
      expect(r.result.reward).toEqual([{ item: TICKET, qty: 1 }]);
      expect(r.state.items['kimcuong']).toBe(s.items['kimcuong']! - gem[i]!);
      expect(r.state.items[TICKET]).toBe(s.items[TICKET]! + 1);
      expect(r.state.daily.counters[ticketBuyCounter(TICKET)]).toBe(i + 1);
      expect(r.result.events?.some(e => e.type === 'ticket_bought')).toBe(true);
      s = r.state;
    }
    expect(ticketBuyCost(s, TICKET, ctx)).toEqual({ cost: null, left: 0 });
    expect(mustFail(s, { kind: 'buy_ticket', item: TICKET }, ctx)).toContain('Hết lượt');
    expectNoNegative(s);
  });

  it('sang ngày mới thì lượt mua tính lại từ đầu', () => {
    const { state, ctx } = ready();
    const { gem } = ticketDef(ctx);
    let s = state;
    for (let i = 0; i < gem.length; i++) s = mustOk(s, { kind: 'buy_ticket', item: TICKET }, ctx).state;
    const next = makeCtx(NOW + DAY, 1);
    expect(ticketBuyCost(s, TICKET, next).cost).toEqual({ item: 'kimcuong', qty: gem[0] });
    mustOk(s, { kind: 'buy_ticket', item: TICKET }, next);
  });

  it('vé mua giữ trên trần, sang ngày sau không bị cắt', () => {
    const { state, ctx } = ready();
    const { cap } = ticketDef(ctx);
    const full = withItems(state, { [TICKET]: cap });
    const r = mustOk(full, { kind: 'buy_ticket', item: TICKET }, ctx);
    expect(r.state.items[TICKET]).toBe(cap + 1);
    const later = mustOk(r.state, { kind: 'daily_reset' }, makeCtx(NOW + 3 * DAY, 1));
    expect(later.state.items[TICKET]).toBe(cap + 1);
  });

  it('thiếu kim cương, vé khóa, vật phẩm không bán, id lạ đều bị từ chối', () => {
    const { state, ctx } = ready(0);
    const { gem, stage } = ticketDef(ctx);
    expect(mustFail(withItems(state, { kimcuong: gem[0]! - 1 }), { kind: 'buy_ticket', item: TICKET }, ctx)).toContain('Không đủ kim cương');
    expect(mustFail(withItems(withCleared(state, stage - 1), { kimcuong: 999 }), { kind: 'buy_ticket', item: TICKET }, ctx)).toContain('mở ở ải');
    expect(mustFail(state, { kind: 'buy_ticket', item: 'vang' }, ctx)).toContain('không bán');
    expect(mustFail(state, { kind: 'buy_ticket', item: 'khong_co' }, ctx)).toContain('Không có');
  });

  it('cùng state cùng ctx cho cùng kết quả', () => {
    const { state } = ready();
    const a = apply(state, { kind: 'buy_ticket', item: TICKET }, makeCtx(NOW, 7));
    const b = apply(state, { kind: 'buy_ticket', item: TICKET }, makeCtx(NOW, 7));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.ok).toBe(true);
  });

  it('mua lúc ngày mới chưa phát: vé phát trước rồi mới cộng vé mua', () => {
    const { state, ctx } = ready();
    const { daily, cap } = ticketDef(ctx);
    const s = withItems(withTicketDate(state, TICKET, dayBefore(ctx, 1)), { [TICKET]: cap - 1 });
    const r = mustOk(s, { kind: 'buy_ticket', item: TICKET }, ctx);
    expect(r.state.items[TICKET]).toBe(Math.min(cap, cap - 1 + daily) + 1);
  });
});
