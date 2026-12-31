// Lịch lễ hằng năm. Mỗi lễ có luật ngày (dương lịch tháng, ngày cố định;
// âm lịch theo bảng ngày dương từng năm 2026 đến 2040 sinh bằng scripts/lunar.ts theo thuật toán âm lịch Hồ Ngọc Đức), số ngày mở
// trước ngày lễ (before) và số ngày chạy (days), một mẫu sự kiện (EventDef không có id, start, end) và xu riêng. thêm luật
// nth_weekday (thứ trong tuần lần thứ n của tháng, như Thứ Sáu Đen) và lễ có Đua Top (board), Boss Sự Kiện (boss) trong mẫu.
// expandHolidays(d, fromYear, toYear) trả các bản sự kiện cố định id `<lễ>_<năm>` có start, end (05:00 giờ Việt Nam, ISO có múi giờ),
// holiday = id lễ, coinGold, nên core xử lý như sự kiện cố định sẵn có (khóa lượt `<id>@<ngày>`, grace, admin manual). Năm của id là
// năm của ngày lễ (lễ qua năm như Noel và Năm Mới đặt theo năm bắt đầu). Lượt mở trước d.from (ngày ra mắt) bị bỏ. eventsData.events
// gồm events.json cộng bản trải của HOLIDAY_YEARS. Xu dư đổi vàng: core reducers/events-holiday.ts.
// 6.4, 6.6: lễ Ông Công Ông Táo (23 tháng Chạp, scripts/lunar.ts chapToSolar); lễ
// nào ra lễ nấy: mỗi lễ có quà lễ gift (vật phẩm chest qua_<lễ>, rương trong chests.json mở ra đúng giá trị phần món chung nó thay)
// ở quà đăng nhập và mốc; lễ có Boss Sự Kiện ghi bossHeroes (boss đầu đội hợp lễ). Lễ được phép không có cửa hàng xu (Thứ Sáu Đen
// 1 ngày): khi đó không thưởng xu lễ và bản trải không có coinGold.
import holidaysJson from './holidays.json';
import type { EventDef, EventKind } from './events';
import type { HolidayGame } from './event_games';
import { chests, items } from './items';
import type { ItemId, Reward } from './items';

export interface HolidayRule {
  id: string;
  /**
   * solar: month, day dương lịch cố định; lunar: dates[năm] = 'MM-DD' dương lịch của ngày lễ năm đó. Nth_weekday là thứ
   * weekday (0 Chủ Nhật tới 6 thứ Bảy) thứ nth trong month (nth -1 là lần cuối), như Thứ Sáu Đen (month 11, weekday 5, nth 4).
   */
  kind: 'solar' | 'lunar' | 'nth_weekday';
  month?: number;
  day?: number;
  weekday?: number;
  nth?: number;
  dates?: Record<string, string>;
  /** Mở sớm chừng này ngày trước ngày lễ. */
  before: number;
  /** Số ngày chạy (tính cả ngày mở). */
  days: number;
  /**
   * Xu riêng của lễ (cửa hàng lễ tiêu xu này, icon xu hiện ở thẻ); xu dư khi lượt hết (quá graceDays) tự đổi coinGold vàng mỗi xu
   * qua thư. Lễ không có cửa hàng (Thứ Sáu Đen) vẫn giữ xu để có icon, nhưng không thưởng xu này.
   */
  coin: ItemId;
  coinGold: number;
  /**
   * Quà lễ, vật phẩm loại chest có rương trong chests.json, phát ở quà đăng nhập và (lễ có bảng điểm
   * hay Boss Sự Kiện) ở mốc. Rương mở ra đúng giá trị phần món chung nó thay nên kinh tế lễ không đổi. Cửa hàng xu có bán quà lễ
   * thì quà lễ đứng đầu.
   */
  gift: ItemId;
  /**
   * Id tướng hay quái được làm boss đầu đội Boss Sự Kiện của lễ (hợp chủ đề lễ: Tết Niên Thú, Noel Ông Già Tuyết Hàng
   * Nhái, Trung Thu Chú Cuội hay Hằng Nga, Halloween Bạch Cốt Tinh). Lễ có event.boss thì bắt buộc, boss.team[0] phải nằm trong đây.
   */
  bossHeroes?: string[];
  /** Mẫu sự kiện: mọi trường của EventDef trừ id, start, end, holiday. */
  event: Omit<EventDef, 'id' | 'start' | 'end' | 'holiday'>;
  /** Trò chơi chạy cùng lễ, trải thành sự kiện riêng (expandHolidayGames) nên thẻ lễ giữ nguyên. */
  game?: HolidayGame;
}

export interface HolidaysData {
  /** Ngày ra mắt (YYYY-MM-DD): lượt lễ mở trước ngày này không trải (đã qua lúc game mở). */
  from?: string;
  holidays: HolidayRule[];
}

export const holidaysData = holidaysJson as unknown as HolidaysData;

/** Năm được trải vào eventsData (bảng âm lịch có tới 2040). */
export const HOLIDAY_YEARS: readonly [number, number] = [2026, 2040];

const DAY_MS = 86_400_000;
/** Giờ mở, đóng lễ: 05:00 giờ Việt Nam (mốc reset ngày game). */
const OPEN_TIME = 'T05:00:00+07:00';
const MMDD = /^(\d{2})-(\d{2})$/;
const ID_RE = /^[a-z][a-z0-9_]*[a-z0-9]$/;
const KINDS: readonly EventKind[] = ['points', 'milestone', 'shop', 'login', 'double'];
const GAME_KINDS: readonly EventKind[] = ['loto', 'ca_ngua', 'ghep_tranh'];

/** [tháng, ngày] dương lịch của ngày lễ năm y; null nếu lễ âm lịch không có ngày năm đó hay dữ liệu hỏng. */
export function holidayDate(h: HolidayRule, y: number): [number, number] | null {
  if (h.kind === 'solar') return Number.isInteger(h.month) && Number.isInteger(h.day) ? [h.month!, h.day!] : null;
  if (h.kind === 'nth_weekday') return nthWeekday(y, h.month, h.weekday, h.nth);
  const m = MMDD.exec(h.dates?.[String(y)] ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * [tháng, ngày] của thứ weekday (0 Chủ Nhật tới 6 thứ Bảy) lần thứ nth trong tháng month năm y (nth -1 là lần cuối);
 * null nếu tham số hỏng hay tháng không có lần đó (lần thứ 5).
 */
export function nthWeekday(y: number, month: number | undefined, weekday: number | undefined, nth: number | undefined): [number, number] | null {
  if (!Number.isInteger(month) || month! < 1 || month! > 12 || !Number.isInteger(weekday) || weekday! < 0 || weekday! > 6) return null;
  if (!Number.isInteger(nth) || !(nth === -1 || (nth! >= 1 && nth! <= 5))) return null;
  const days = new Date(Date.UTC(y, month!, 0)).getUTCDate();
  if (nth === -1) {
    const lastDow = new Date(Date.UTC(y, month! - 1, days)).getUTCDay();
    return [month!, days - ((lastDow - weekday! + 7) % 7)];
  }
  const firstDow = new Date(Date.UTC(y, month! - 1, 1)).getUTCDay();
  const day = 1 + ((weekday! - firstDow + 7) % 7) + (nth! - 1) * 7;
  return day <= days ? [month!, day] : null;
}

/** Ngày YYYY-MM-DD cách ngày y-m-d chừng offset ngày. */
function shiftDay(y: number, m: number, d: number, offset: number): string {
  return new Date(Date.UTC(y, m - 1, d) + offset * DAY_MS).toISOString().slice(0, 10);
}

/** Khoảng chạy [start, end) ISO của lễ h năm y; null nếu không có ngày. */
export function holidayRange(h: HolidayRule, y: number): { start: string; end: string } | null {
  const md = holidayDate(h, y);
  if (!md) return null;
  return { start: `${shiftDay(y, md[0], md[1], -h.before)}${OPEN_TIME}`, end: `${shiftDay(y, md[0], md[1], h.days - h.before)}${OPEN_TIME}` };
}

/** Id bản trải của lễ holiday năm y. */
export const holidayRunId = (holiday: string, y: number): string => `${holiday}_${y}`;

export function expandHolidays(d: HolidaysData, fromYear: number, toYear: number): EventDef[] {
  const from = d.from ? Date.parse(`${d.from}${OPEN_TIME}`) : -Infinity;
  const out: EventDef[] = [];
  for (const h of d.holidays) {
    for (let y = fromYear; y <= toYear; y++) {
      const r = holidayRange(h, y);
      if (!r || Date.parse(r.start) < from) continue;
      // Lễ không có cửa hàng xu thì không có coinGold (validateEvents đòi coinGold đi cùng cửa hàng).
      out.push({ ...structuredCloneJson(h.event), id: holidayRunId(h.id, y), start: r.start, end: r.end, holiday: h.id, ...(h.event.shop ? { coinGold: h.coinGold } : {}) });
    }
  }
  return out;
}

/** Sự kiện trò chơi đi kèm từng bản lễ, id `<lễ>_<năm>_<kind>`, cùng giờ mở và đóng với lễ. */
export function expandHolidayGames(d: HolidaysData, fromYear: number, toYear: number): EventDef[] {
  const games = new Map(d.holidays.flatMap(h => (h.game ? [[h.id, h] as const] : [])));
  return expandHolidays({ ...d, holidays: [...games.values()] }, fromYear, toYear).map(e => {
    const { kind, art, board, ...game } = structuredCloneJson(games.get(e.holiday!)!.game!);
    const banner = art ?? e.art;
    return { id: `${e.id}_${kind}`, kind, ...(banner ? { art: banner } : {}), start: e.start!, end: e.end!, gameOf: e.id, game, ...(board ? { board } : {}) };
  });
}

/** Bản sao sâu của mẫu sự kiện (dữ liệu JSON thuần) để các bản trải không dùng chung mảng. */
function structuredCloneJson<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/** Mọi item trong một Reward. */
const itemsOf = (r: Reward | undefined) => (r ?? []).map(x => x.item);

/**
 * Lỗi dữ liệu lễ (rỗng là hợp lệ). Luật ngày (dương lịch tháng ngày có thật; âm lịch đủ ngày mọi năm của HOLIDAY_YEARS, đúng dạng,
 * tăng theo năm), before, days, xu là vật phẩm currency có thật, coinGold, mẫu sự kiện (không có id, start, end, repeat, from,
 * holiday; có đăng nhập ra xu lễ; cửa hàng tiêu đúng xu lễ; vật phẩm có thật), hai lễ chung xu không chồng lượt. Phần còn lại của
 * mẫu (luật điểm, mốc, món) do validateEvents soát trên bản trải.
 * Luật chủ đề lễ: xu có icon; mẫu có art; quà lễ gift là chest có rương, có ở quà đăng nhập và ở mốc
 * điểm hay mốc boss khi lễ có; quà lễ bán ở cửa hàng thì đứng đầu; lễ có boss thì có bossHeroes và boss đầu đội nằm trong đó (tướng
 * có thật do test soát vì data ở đây không đọc bảng tướng); lễ không có cửa hàng thì không thưởng xu lễ.
 */
export function validateHolidays(d: HolidaysData = holidaysData): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  const [y0, y1] = HOLIDAY_YEARS;
  if (d.from !== undefined && !(/^\d{4}-\d{2}-\d{2}$/.test(d.from) && Number.isFinite(Date.parse(`${d.from}${OPEN_TIME}`)))) errs.push(`from hỏng ${d.from}`);
  for (const h of d.holidays) {
    const p = `lễ ${h.id}`;
    if (!ID_RE.test(h.id)) errs.push(`${p}: id phải là chữ thường, số, gạch dưới`);
    if (ids.has(h.id)) errs.push(`trùng lễ ${h.id}`);
    ids.add(h.id);
    if (h.kind === 'solar') {
      const ok = Number.isInteger(h.month) && Number.isInteger(h.day) && h.month! >= 1 && h.month! <= 12 && h.day! >= 1
        && new Date(Date.UTC(2025, h.month! - 1, h.day!)).getUTCDate() === h.day; // năm không nhuận: không nhận 29/2
      if (!ok) errs.push(`${p}: ngày dương ${h.month}/${h.day} không có thật`);
      if (h.dates) errs.push(`${p}: lễ dương lịch không có dates`);
    } else if (h.kind === 'lunar') {
      if (h.month !== undefined || h.day !== undefined) errs.push(`${p}: lễ âm lịch không có month, day`);
      let last = '';
      for (let y = y0; y <= y1; y++) {
        const s = h.dates?.[String(y)];
        const m = MMDD.exec(s ?? '');
        const iso = `${y}-${s}`;
        if (!m || !(new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso)) { errs.push(`${p}: thiếu hay sai ngày năm ${y}`); continue; }
        // Cùng lễ âm lịch các năm lệch nhau không quá 40 ngày (một tháng âm cộng nhuận).
        if (last && Math.abs(Date.parse(`2000-${s}T00:00:00Z`) - Date.parse(`2000-${last}T00:00:00Z`)) > 40 * DAY_MS) errs.push(`${p}: ngày năm ${y} lệch xa năm trước`);
        last = s!;
      }
    } else if (h.kind === 'nth_weekday') {
      if (h.day !== undefined || h.dates) errs.push(`${p}: lễ nth_weekday không có day, dates`);
      if (!(Number.isInteger(h.month) && h.month! >= 1 && h.month! <= 12)) errs.push(`${p}: tháng ${h.month} không có thật`);
      if (!(Number.isInteger(h.weekday) && h.weekday! >= 0 && h.weekday! <= 6)) errs.push(`${p}: weekday phải từ 0 tới 6`);
      if (!(Number.isInteger(h.nth) && (h.nth === -1 || (h.nth! >= 1 && h.nth! <= 4)))) errs.push(`${p}: nth phải từ 1 tới 4 hoặc -1 (lần thứ 5 không năm nào cũng có)`);
    } else errs.push(`${p}: kind lạ ${String(h.kind)}`);
    if (h.kind !== 'nth_weekday' && (h.weekday !== undefined || h.nth !== undefined)) errs.push(`${p}: chỉ lễ nth_weekday có weekday, nth`);
    if (!(Number.isInteger(h.before) && h.before >= 0)) errs.push(`${p}: before phải nguyên không âm`);
    if (!(Number.isInteger(h.days) && h.days > h.before && h.days <= 31)) errs.push(`${p}: days phải nguyên, lớn hơn before, tối đa 31`);
    if (items[h.coin]?.type !== 'currency') errs.push(`${p}: xu ${h.coin} không phải vật phẩm currency có thật`);
    else if (!items[h.coin]!.icon) errs.push(`${p}: xu ${h.coin} chưa có icon`);
    if (!(Number.isInteger(h.coinGold) && h.coinGold >= 0)) errs.push(`${p}: coinGold phải nguyên không âm`);
    const e = h.event as Partial<EventDef>;
    if (!e || typeof e !== 'object') { errs.push(`${p}: thiếu mẫu sự kiện`); continue; }
    for (const k of ['id', 'start', 'end', 'repeat', 'from', 'holiday', 'coinGold', 'schedule'] as const) if (e[k] !== undefined) errs.push(`${p}: mẫu sự kiện không có ${k}`);
    if (!e.kind || !KINDS.includes(e.kind)) errs.push(`${p}: kind sự kiện lạ ${String(e.kind)}`);
    if (!e.art) errs.push(`${p}: mẫu sự kiện thiếu art (banner ngang, dọc)`);
    const prizes = [...(e.points?.milestones ?? []).map(m => m.reward), ...(e.boss?.milestones ?? []).map(m => m.reward)];
    if (!e.login?.length) errs.push(`${p}: thiếu quà đăng nhập`);
    else if (e.shop && !e.login.some(r => itemsOf(r).includes(h.coin))) errs.push(`${p}: quà đăng nhập không ra xu ${h.coin}`);
    if (e.shop) {
      if (e.shop.currency !== h.coin) errs.push(`${p}: cửa hàng phải tiêu xu ${h.coin}`);
      for (const g of e.shop.goods) for (const c of g.cost) if (c.item !== h.coin) errs.push(`${p}: món ${g.id} trả bằng ${c.item}, không phải xu lễ`);
      const at = e.shop.goods.findIndex(g => itemsOf(g.reward).includes(h.gift));
      if (at > 0) errs.push(`${p}: quà lễ ${h.gift} bán ở cửa hàng phải đứng đầu`);
    } else if ([...(e.login ?? []), ...prizes].some(r => itemsOf(r).includes(h.coin))) errs.push(`${p}: lễ không có cửa hàng mà vẫn thưởng xu ${h.coin}`);
    // Luật chủ đề lễ: quà lễ, boss hợp lễ.
    if (items[h.gift]?.type !== 'chest' || !chests[h.gift]) errs.push(`${p}: quà lễ ${String(h.gift)} phải là vật phẩm chest có rương trong chests.json`);
    else {
      if (!(e.login ?? []).some(r => itemsOf(r).includes(h.gift))) errs.push(`${p}: quà đăng nhập chưa có quà lễ ${h.gift}`);
      if (prizes.length > 0 && !prizes.some(r => itemsOf(r).includes(h.gift))) errs.push(`${p}: mốc điểm và mốc boss chưa có quà lễ ${h.gift}`);
    }
    if (e.boss) {
      if (!h.bossHeroes?.length) errs.push(`${p}: lễ có Boss Sự Kiện phải ghi bossHeroes`);
      else if (!h.bossHeroes.includes(e.boss.team[0] ?? '')) errs.push(`${p}: boss đầu đội ${String(e.boss.team[0])} không hợp lễ (bossHeroes ${h.bossHeroes.join(', ')})`);
    } else if (h.bossHeroes) errs.push(`${p}: không có Boss Sự Kiện thì không ghi bossHeroes`);
    if (h.game && !GAME_KINDS.includes(h.game.kind)) errs.push(`${p}: kind trò chơi lạ ${String(h.game.kind)}`);
    if (h.game?.buy && h.game.buy.item !== h.coin) errs.push(`${p}: lượt chơi phải mua bằng xu ${h.coin}`);
    const all = [...(e.login ?? []).flat(), ...prizes.flat(), ...(e.shop?.goods ?? []).flatMap(g => [...g.reward, ...g.cost])];
    for (const r of all) if (!items[r.item]) errs.push(`${p}: vật phẩm lạ ${r.item}`);
  }
  // Hai lễ chung xu không được chồng lượt (xu dư đổi vàng khi không còn lượt nào của xu đó).
  for (let y = y0; y <= y1; y++) {
    const runs = d.holidays.map(h => ({ h, r: holidayRange(h, y) })).filter(x => x.r);
    for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) {
      const a = runs[i]!;
      const b = runs[j]!;
      if (a.h.coin !== b.h.coin) continue;
      if (Date.parse(a.r!.start) < Date.parse(b.r!.end) && Date.parse(b.r!.start) < Date.parse(a.r!.end)) errs.push(`lễ ${a.h.id} và ${b.h.id} chung xu mà chồng lượt năm ${y}`);
    }
  }
  return errs;
}
