// Xu lễ dư đổi vàng. Nối vào apply.ts: chạy trước lệnh, sau weeklyRollover.
//   holidayCoinRollover(state, ctx): xu lễ là shop.currency của sự kiện có coinGold (bản trải lễ hằng năm của @nxt/data holidays.ts,
//     kể cả bản admin đặt tay). Người chơi còn xu đó mà không còn lượt nào dùng xu đó đang mở hay còn trong graceDays tại ctx.now, và
//     đã có ít nhất một lượt như thế kết thúc quá graceDays, thì trừ hết xu, gửi một thư hệ thống kèm xu x coinGold vàng (coinGold của
//     lượt kết thúc gần nhất; 0 thì chỉ trừ xu, không thư). Hai lễ chung xu (Điện Ảnh 30/4 và 2/9) đổi sau lượt nào hết trước.
//     Hàm thuần theo ctx.now (client và server ra cùng kết quả), không cần trường state mới; lệnh hỏng thì apply bỏ cả phần đổi, lệnh
//     thành công kế tiếp làm lại y hệt. Không có gì đổi thì trả đúng state vào.
// Chữ thư: text/mail.vi.json khóa m_holiday_coin ({coin} tên xu như màn Sự kiện hiện, {n} số xu, {gold} số vàng); thiếu thì dùng
// HOLIDAY_COIN_TEXT.
import { eventTextOf, mailTextOf } from '@nxt/data';
import type { EventDef, EventsData } from '@nxt/data';
import type { Ctx } from '../ctx';
import type { PlayerState } from '../state';
import { addMail } from './mail';

const DAY_MS = 24 * 60 * 60 * 1000;
const GOLD = 'vang';

/** Khóa chữ thư xu lễ dư đổi vàng trong text/mail.vi.json. */
export const HOLIDAY_COIN_MAIL = 'm_holiday_coin';
/** Nguồn thư (Mail.source). */
export const HOLIDAY_COIN_SOURCE = 'holiday_coin';
const HOLIDAY_COIN_TEXT = {
  title: '{coin} dư đã quy ra vàng',
  body: 'Lễ đã qua, sếp còn {n} {coin} chưa tiêu. Phòng kế toán đổi thành {gold} vàng, hẹn sếp lễ năm sau.'
};

/** Một lượt dùng xu lễ: mốc ms mở, đóng và sự kiện. */
interface CoinRun { startAt: number; endAt: number; def: EventDef }

/** Các lượt cố định (có start, end hợp lệ) của mỗi xu lễ, dựng một lần cho mỗi bộ dữ liệu sự kiện. */
const cache = new WeakMap<EventsData, Map<string, CoinRun[]>>();

function coinRuns(d: EventsData): Map<string, CoinRun[]> {
  let m = cache.get(d);
  if (m) return m;
  m = new Map();
  const coins = new Set(d.events.filter(e => e.coinGold !== undefined && e.shop).map(e => e.shop!.currency));
  for (const e of d.events) {
    const coin = e.shop?.currency;
    if (!coin || !coins.has(coin)) continue;
    const list = m.get(coin) ?? [];
    // Sự kiện tuần tiêu xu lễ (không có start, end) coi như luôn mở: xu đó không bao giờ bị đổi.
    const startAt = e.start ? Date.parse(e.start) : -Infinity;
    const endAt = e.end ? Date.parse(e.end) : Infinity;
    if (Number.isNaN(startAt) || Number.isNaN(endAt) || !(startAt < endAt)) continue;
    list.push({ startAt, endAt, def: e });
    m.set(coin, list);
  }
  cache.set(d, m);
  return m;
}

/**
 * Xu lễ dư đổi vàng qua thư khi không còn lượt nào của xu đó mở hay trong graceDays (mô tả đầu file). Chạy trước reducer của mọi
 * lệnh trong apply.
 */
export function holidayCoinRollover(state: PlayerState, ctx: Ctx): PlayerState {
  const d = ctx.content.events;
  const grace = Math.max(0, d.graceDays) * DAY_MS;
  let out = state;
  for (const [coin, runs] of coinRuns(d)) {
    const xu = Math.floor(out.items[coin] ?? 0);
    if (!(xu > 0)) continue;
    const now = ctx.now;
    if (runs.some(r => r.startAt <= now && now < r.endAt + grace)) continue;
    let last: CoinRun | null = null;
    for (const r of runs) if (r.endAt + grace <= now && (!last || r.endAt > last.endAt)) last = r;
    if (!last) continue;
    const items = { ...out.items };
    delete items[coin];
    const gold = xu * Math.max(0, Math.floor(last.def.coinGold ?? 0));
    let mail = out.mail;
    if (gold > 0) {
      const t = mailTextOf(HOLIDAY_COIN_MAIL);
      const text = t.title === HOLIDAY_COIN_MAIL ? HOLIDAY_COIN_TEXT : t;
      const name = eventTextOf(last.def.id).currency || ctx.content.items[coin]?.name || coin;
      const fill = (s: string) => s.replace(/\{coin\}/g, name).replace(/\{n\}/g, String(xu)).replace(/\{gold\}/g, String(gold));
      mail = addMail(mail, HOLIDAY_COIN_SOURCE, fill(text.title), fill(text.body), [{ item: GOLD, qty: gold }], ctx).mail;
    }
    out = { ...out, items, mail };
  }
  return out;
}
