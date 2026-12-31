// Lễ hằng năm (holidays.json, holidays.ts). Bảng âm lịch khớp scripts/lunar.ts (thuật toán Hồ Ngọc Đức) và
// TET_DAYS của seasons.ts, expandHolidays trải đúng lịch, validateHolidays bắt dữ liệu hỏng, bản trải dùng chữ của lễ.
// Lễ Ông Táo (23 tháng Chạp), Thứ Sáu Đen 1 ngày giảm 50%, quà lễ và boss hợp lễ.
import { describe, expect, it } from 'vitest';
import { chests, content, eventById, eventsData, eventTextOf, expandHolidays, HOLIDAY_YEARS, holidayDate, holidaysData, isTet, items, nthWeekday, releaseAt, releaseData, validateHolidays } from '../src';
import type { HolidayRule, HolidaysData } from '../src';
import { chapToSolar, doanNgoDay, lunarMonths, midAutumnDay, ongTaoDay, tetDay, thatTichDay } from '../scripts/lunar';

const [Y0, Y1] = HOLIDAY_YEARS;
const years = Array.from({ length: Y1 - Y0 + 1 }, (_, i) => Y0 + i);
const rule = (id: string): HolidayRule => holidaysData.holidays.find(h => h.id === id)!;
const IDS = ['tet', 'dien_anh_30_4', 'dien_anh_2_9', 'trung_thu', 'halloween', 'doc_than', 'noel', 'thu_sau_den', 'phu_nu', 'thieu_nhi', 'doan_ngo', 'that_tich', 'ong_tao', 'ngay_me', 'mua_he'];
// Lễ tháng 5 và 7: Ấn Thiên Mệnh từ lễ cả năm đã đúng 30 nên hai lễ này có cửa hàng mà không bán Ấn.
const NO_AN = ['ngay_me', 'mua_he'];

describe('âm lịch (scripts/lunar.ts)', () => {
  it('ngày đã biết: Tết và Trung Thu vài năm gần, năm nhuận', () => {
    expect(tetDay(2023)).toBe('01-22');
    expect(tetDay(2024)).toBe('02-10');
    expect(tetDay(2025)).toBe('01-29');
    expect(midAutumnDay(2024)).toBe('09-17');
    // 2025 nhuận tháng 6: rằm tháng 8 lùi sang 06/10.
    expect(midAutumnDay(2025)).toBe('10-06');
    expect(lunarMonths(2025).filter(m => m.leap).map(m => m.month)).toEqual([6]);
    // 2023 nhuận tháng 2.
    expect(lunarMonths(2023).filter(m => m.leap).map(m => m.month)).toEqual([2]);
    // Năm không nhuận có 12 tháng.
    expect(lunarMonths(2024)).toHaveLength(12);
  });

  it('holidays.json dates của Tết, Trung Thu, Đoan Ngọ, Thất Tịch, Ông Táo đúng bảng tính lại, đủ 2026 đến 2040', () => {
    for (const y of years) {
      expect(rule('ong_tao').dates![String(y)], `Ông Táo ${y}`).toBe(ongTaoDay(y));
      expect(rule('tet').dates![String(y)], `Tết ${y}`).toBe(tetDay(y));
      expect(rule('trung_thu').dates![String(y)], `Trung Thu ${y}`).toBe(midAutumnDay(y));
      expect(rule('doan_ngo').dates![String(y)], `Đoan Ngọ ${y}`).toBe(doanNgoDay(y));
      expect(rule('that_tich').dates![String(y)], `Thất Tịch ${y}`).toBe(thatTichDay(y));
    }
  });

  it('Đoan Ngọ (5/5 âm) và Thất Tịch (7/7 âm) các năm đã biết, năm nhuận tháng 6 lấy tháng thường', () => {
    expect(doanNgoDay(2024)).toBe('06-10');
    expect(doanNgoDay(2025)).toBe('05-31');
    expect(thatTichDay(2024)).toBe('08-10');
    // 2025 nhuận tháng 6 nên Thất Tịch lùi tới 29/08.
    expect(thatTichDay(2025)).toBe('08-29');
    expect(doanNgoDay(2026)).toBe('06-19');
    expect(thatTichDay(2026)).toBe('08-19');
  });

  it('23 tháng Chạp (Ông Táo) các năm đã biết, luôn trước mùng 1 Tết đúng 7 ngày', () => {
    // Ông Táo 2023 là 14/01, 2024 là 02/02, 2025 là 22/01, 2026 là 10/02; mùa 2 của game.
    expect(ongTaoDay(2023)).toBe('01-14');
    expect(ongTaoDay(2024)).toBe('02-02');
    expect(ongTaoDay(2025)).toBe('01-22');
    expect(ongTaoDay(2026)).toBe('02-10');
    expect(ongTaoDay(2027)).toBe('01-30');
    // 2033 nhuận tháng 11 (tháng Chạp vẫn là tháng thường, ngay trước Tết 2034).
    expect(lunarMonths(2034).filter(m => m.leap).map(m => m.month)).toEqual([11]);
    expect(ongTaoDay(2034)).toBe('02-11');
    expect(chapToSolar(2027, 1)).toBe('01-08');
    // Tháng Chạp 29 hoặc 30 ngày: 23 tháng Chạp cách mùng 1 Tết 7 hoặc 8 ngày.
    for (const y of years) {
      const gap = (Date.parse(`${y}-${tetDay(y)}T00:00:00Z`) - Date.parse(`${y}-${ongTaoDay(y)}T00:00:00Z`)) / 86_400_000;
      expect([7, 8], `${y}`).toContain(gap);
    }
  });

  it('mùng 1 Tết khớp TET_DAYS của seasons.ts (qua isTet: dịp Tết từ 7 ngày trước tới 9 ngày sau mùng 1)', () => {
    // isTet đọc ngày theo giờ máy: trưa giờ máy của ngày y-m-d.
    const at = (y: number, mmdd: string, shift: number) => {
      const [m, d] = mmdd.split('-').map(Number) as [number, number];
      return new Date(y, m - 1, d + shift, 12).getTime();
    };
    const tetOf = (y: number, mmdd: string) => isTet(at(y, mmdd, -7)) && !isTet(at(y, mmdd, -8)) && isTet(at(y, mmdd, 9)) && !isTet(at(y, mmdd, 10));
    // 2030: mùng 1 theo giờ +7 là 02/02 (sóc 23:07 giờ Việt Nam ngày 02/02, sang 03/02 theo giờ Bắc Kinh); seasons.ts đã sửa theo.
    for (const y of years) {
      const ours = rule('tet').dates![String(y)]!;
      expect(tetOf(y, ours), `Tết ${y}`).toBe(true);
    }
  });
});

describe('holidays.json', () => {
  it('validateHolidays sạch, đủ 15 lễ', () => {
    expect(validateHolidays()).toEqual([]);
    expect(holidaysData.holidays.map(h => h.id)).toEqual(IDS);
  });

  it('mỗi lễ: art khóa le_<id> (Tết là tet), xu riêng, đăng nhập ra xu lễ, cửa hàng có ít Ấn Thiên Mệnh có giới hạn', () => {
    // Thứ Sáu Đen 1 ngày không có cửa hàng xu.
    expect(holidaysData.holidays.filter(h => !h.event.shop).map(h => h.id)).toEqual(['thu_sau_den']);
    for (const h of holidaysData.holidays) {
      expect(h.event.art, h.id).toBe(h.id === 'tet' ? 'tet' : `le_${h.id}`);
      if (!h.event.shop) continue;
      expect(h.event.shop.currency, h.id).toBe(h.coin);
      const an = h.event.shop!.goods.find(g => g.reward.some(r => r.item === 'an_thienmenh'))!;
      if (NO_AN.includes(h.id)) { expect(an, h.id).toBeUndefined(); continue; }
      expect(an, h.id).toBeDefined();
      expect(an.limit * an.reward[0]!.qty, h.id).toBeLessThanOrEqual(5);
    }
    // Điện Ảnh 30/4 và 2/9 chung xu, hai lễ riêng; các lễ khác mỗi lễ một xu.
    expect(rule('dien_anh_30_4').coin).toBe('xu_dien_anh');
    expect(rule('dien_anh_2_9').coin).toBe('xu_dien_anh');
    expect(new Set(holidaysData.holidays.map(h => h.coin)).size).toBe(14);
    // Lễ mới dùng xu xu_<id> có sẵn trong items.json; thêm xu_ong_tao (Xu Cá Chép).
    for (const id of ['thu_sau_den', 'phu_nu', 'thieu_nhi', 'doan_ngo', 'that_tich', 'ong_tao', 'ngay_me', 'mua_he']) expect(rule(id).coin).toBe(`xu_${id}`);
  });

  it('validateHolidays bắt dữ liệu hỏng', () => {
    const patch = (id: string, p: Partial<HolidayRule>): HolidaysData => ({ ...holidaysData, holidays: holidaysData.holidays.map(h => (h.id === id ? { ...h, ...p } : h)) });
    const bad = (d: HolidaysData) => validateHolidays(d).join('\n');
    expect(bad(patch('halloween', { coin: 'phu_thuong' }))).toContain('không phải vật phẩm currency');
    expect(bad(patch('halloween', { coin: 'khong_co' }))).toContain('không phải vật phẩm currency');
    expect(bad(patch('halloween', { coin: 'xu_noel' }))).toContain('cửa hàng phải tiêu xu xu_noel');
    expect(bad(patch('halloween', { month: 2, day: 30 }))).toContain('không có thật');
    expect(bad(patch('halloween', { days: 2, before: 6 }))).toContain('days');
    const { ['2033']: _drop, ...dates } = rule('tet').dates!;
    expect(bad(patch('tet', { dates }))).toContain('năm 2033');
    expect(bad(patch('tet', { dates: { ...rule('tet').dates!, '2031': '06-23' } }))).toContain('lệch xa');
    expect(bad(patch('noel', { event: { ...rule('noel').event, start: '2026-12-24T05:00:00+07:00' } as HolidayRule['event'] }))).toContain('không có start');
    expect(bad(patch('noel', { event: { ...rule('noel').event, login: [[{ item: 'kimcuong', qty: 1 }]] } }))).toContain('không ra xu');
    // 2/9 dời lên 03/05 chồng lượt 30/4 (chung xu).
    expect(bad(patch('dien_anh_2_9', { month: 5, day: 3 }))).toContain('chồng lượt');
    expect(bad({ ...holidaysData, holidays: [...holidaysData.holidays, rule('tet')] })).toContain('trùng lễ tet');
    expect(bad(patch('thu_sau_den', { nth: 5 }))).toContain('nth');
    expect(bad(patch('thu_sau_den', { weekday: 7 }))).toContain('weekday');
    expect(bad(patch('thu_sau_den', { month: 13 }))).toContain('tháng 13');
    expect(bad(patch('halloween', { nth: 2 }))).toContain('chỉ lễ nth_weekday');
    // Luật chủ đề lễ.
    const ev = (id: string, p: Partial<HolidayRule['event']>) => patch(id, { event: { ...rule(id).event, ...p } });
    expect(bad(patch('halloween', { gift: 'kimcuong' }))).toContain('quà lễ');
    expect(bad(patch('halloween', { gift: 'qua_noel' }))).toContain('quà đăng nhập chưa có quà lễ qua_noel');
    expect(bad(ev('halloween', { boss: { ...rule('halloween').event.boss!, team: ['nguu_ma_vuong'] } }))).toContain('không hợp lễ');
    expect(bad(patch('halloween', { bossHeroes: undefined }))).toContain('phải ghi bossHeroes');
    expect(bad(patch('doc_than', { bossHeroes: ['bach_cot_tinh'] }))).toContain('không ghi bossHeroes');
    expect(bad(ev('halloween', { art: '' }))).toContain('thiếu art');
    expect(bad(ev('thu_sau_den', { login: [[{ item: 'qua_thu_sau_den', qty: 1 }, { item: 'xu_thu_sau_den', qty: 10 }]] }))).toContain('không có cửa hàng mà vẫn thưởng xu');
    const noGift = (m: { at: number; reward: { item: string; qty: number }[] }) => ({ ...m, reward: m.reward.filter(r => r.item !== 'qua_doc_than') });
    expect(bad(ev('doc_than', { points: { ...rule('doc_than').event.points!, milestones: rule('doc_than').event.points!.milestones.map(noGift) } }))).toContain('mốc điểm và mốc boss chưa có quà lễ');
    const shop = rule('doc_than').event.shop!;
    const giftGood = { id: 'qua', reward: [{ item: 'qua_doc_than', qty: 1 }], cost: [{ item: 'xu_doc_than', qty: 30 }], limit: 1 };
    expect(bad(ev('doc_than', { shop: { ...shop, goods: [...shop.goods, giftGood] } }))).toContain('đứng đầu');
    expect(validateHolidays(ev('doc_than', { shop: { ...shop, goods: [giftGood, ...shop.goods] } }))).toEqual([]);
  });
});

describe('expandHolidays', () => {
  const runs = eventsData.events.filter(e => e.holiday);

  it('mỗi lễ một bản mỗi năm từ ngày ra mắt tới 2040, id <lễ>_<năm>, mở đóng 05:00 giờ Việt Nam', () => {
    for (const r of runs) {
      expect(r.id).toBe(`${r.holiday}_${r.id.slice(-4)}`);
      expect(r.start).toMatch(/^\d{4}-\d{2}-\d{2}T05:00:00\+07:00$/);
      expect(r.end).toMatch(/^\d{4}-\d{2}-\d{2}T05:00:00\+07:00$/);
      expect(r.coinGold).toBe(rule(r.holiday!).event.shop ? rule(r.holiday!).coinGold : undefined);
      expect(Date.parse(r.end!) - Date.parse(r.start!)).toBe(rule(r.holiday!).days * 86_400_000);
    }
    for (const id of IDS) for (let y = 2027; y <= Y1; y++) expect(eventById(`${id}_${y}`), `${id}_${y}`).toBeDefined();
    // 2026: Ngày Độc Thân (mở 10/11), Noel (mở 24/12) và Thứ Sáu Đen (27/11) còn sau ngày ra mắt; Halloween 2026 đóng 01/11 nên bỏ;
    // Ông Táo 2026 (10/02) đã qua.
    expect(runs.filter(r => r.id.endsWith('_2026')).map(r => r.id)).toEqual(['doc_than_2026', 'noel_2026', 'thu_sau_den_2026']);
    expect(runs).toHaveLength(IDS.length * (Y1 - 2027 + 1) + 3);
  });

  it('tet_2027 giữ đúng lịch đã công bố, Noel qua năm theo năm bắt đầu', () => {
    expect(eventById('tet_2027')).toMatchObject({ start: '2027-02-03T05:00:00+07:00', end: '2027-02-17T05:00:00+07:00', holiday: 'tet', art: 'tet' });
    expect(eventById('noel_2026')).toMatchObject({ start: '2026-12-24T05:00:00+07:00', end: '2027-01-02T05:00:00+07:00' });
    expect(eventById('doc_than_2026')).toMatchObject({ start: '2026-11-10T05:00:00+07:00', end: '2026-11-15T05:00:00+07:00', art: 'le_doc_than' });
    expect(eventById('trung_thu_2027')).toMatchObject({ start: '2027-09-09T05:00:00+07:00', end: '2027-09-19T05:00:00+07:00' });
    expect(eventById('dien_anh_30_4_2027')).toMatchObject({ start: '2027-04-28T05:00:00+07:00', end: '2027-05-05T05:00:00+07:00' });
    expect(eventById('halloween_2027')).toMatchObject({ start: '2027-10-25T05:00:00+07:00', end: '2027-11-01T05:00:00+07:00' });
    // Thứ Sáu Đen 1 ngày (05:00 tới 28/11 05:00), không có cửa hàng xu nên không có coinGold.
    expect(eventById('thu_sau_den_2026')).toMatchObject({ start: '2026-11-27T05:00:00+07:00', end: '2026-11-28T05:00:00+07:00', art: 'le_thu_sau_den' });
    expect(eventById('thu_sau_den_2026')!.coinGold).toBeUndefined();
    // Ông Táo 2027 (23 tháng Chạp là 30/01) mở 29/01 05:00 tới 02/02 05:00, xong trước khi Tết mở 03/02.
    expect(eventById('ong_tao_2027')).toMatchObject({ start: '2027-01-29T05:00:00+07:00', end: '2027-02-02T05:00:00+07:00', art: 'le_ong_tao', coinGold: 50 });
    expect(Date.parse(eventById('ong_tao_2027')!.end!)).toBeLessThanOrEqual(Date.parse(eventById('tet_2027')!.start!));
    expect(eventById('phu_nu_2027')).toMatchObject({ start: '2027-03-07T05:00:00+07:00', end: '2027-03-10T05:00:00+07:00' });
    expect(eventById('thieu_nhi_2027')).toMatchObject({ start: '2027-05-31T05:00:00+07:00', end: '2027-06-05T05:00:00+07:00' });
    expect(eventById('doan_ngo_2027')).toMatchObject({ start: '2027-06-08T05:00:00+07:00', end: '2027-06-11T05:00:00+07:00' });
    expect(eventById('that_tich_2027')).toMatchObject({ start: '2027-08-07T05:00:00+07:00', end: '2027-08-10T05:00:00+07:00' });
    // Lễ tháng 5 và 7: Ngày Của Mẹ 2027 là Chủ Nhật 09/5 (mở 07/5), Lễ Hội Mùa Hè 15/7 (mở 13/7), mỗi lễ 5 ngày.
    expect(eventById('ngay_me_2027')).toMatchObject({ start: '2027-05-07T05:00:00+07:00', end: '2027-05-12T05:00:00+07:00', art: 'le_ngay_me', coinGold: 50 });
    expect(eventById('mua_he_2027')).toMatchObject({ start: '2027-07-13T05:00:00+07:00', end: '2027-07-18T05:00:00+07:00', art: 'le_mua_he', coinGold: 50 });
  });

  it('bản trải là bản sao, không dùng chung mảng của mẫu', () => {
    const a = eventById('tet_2027')!;
    const b = eventById('tet_2028')!;
    expect(a.login).toEqual(b.login);
    expect(a.login).not.toBe(b.login);
    expect(a.login).not.toBe(rule('tet').event.login);
  });

  it('không có from thì trải cả lượt đã qua', () => {
    const all = expandHolidays({ holidays: holidaysData.holidays }, 2026, 2026).map(e => e.id);
    expect(all).toEqual(IDS.map(id => `${id}_2026`));
  });

  it('chữ của bản trải theo lễ (def.holiday)', () => {
    for (const r of runs.slice(0, 12)) {
      expect(eventTextOf(r.id).name, r.id).not.toBe(r.id);
      expect(eventTextOf(r.id)).toEqual(eventTextOf(r.holiday!));
    }
    expect(eventTextOf('tet_2027').shop).toBeTruthy();
  });
});

describe('nth_weekday (Thứ Sáu Đen)', () => {
  it('nthWeekday: thứ n trong tháng, lần cuối, tháng không có lần thứ 5', () => {
    // Thứ Sáu thứ tư của tháng 11.
    expect(nthWeekday(2026, 11, 5, 4)).toEqual([11, 27]);
    expect(nthWeekday(2027, 11, 5, 4)).toEqual([11, 26]);
    expect(nthWeekday(2028, 11, 5, 4)).toEqual([11, 24]);
    expect(nthWeekday(2029, 11, 5, 4)).toEqual([11, 23]);
    // Ngày đầu tháng đúng thứ cần tìm: là Chủ Nhật.
    expect(nthWeekday(2026, 3, 0, 1)).toEqual([3, 1]);
    // Lần cuối: thứ Hai cuối tháng 5/2027 là 31/05; thứ Sáu cuối tháng 2/2028 (nhuận) là 25/02.
    expect(nthWeekday(2027, 5, 1, -1)).toEqual([5, 31]);
    expect(nthWeekday(2028, 2, 5, -1)).toEqual([2, 25]);
    // Tháng 2/2026 không có Chủ Nhật thứ 5; tham số hỏng.
    expect(nthWeekday(2026, 2, 0, 5)).toBeNull();
    expect(nthWeekday(2026, 11, 7, 1)).toBeNull();
    expect(nthWeekday(2026, 11, 5, 0)).toBeNull();
  });

  it('Thứ Sáu Đen luôn rơi vào thứ Sáu từ 22 tới 28/11, chạy 1 ngày tới sáng thứ Bảy', () => {
    const h = rule('thu_sau_den');
    for (const y of years) {
      const [m, d] = holidayDate(h, y)!;
      expect(m).toBe(11);
      expect(d).toBeGreaterThanOrEqual(22);
      expect(d).toBeLessThanOrEqual(28);
      expect(new Date(Date.UTC(y, m - 1, d)).getUTCDay()).toBe(5);
      const e = eventById(`thu_sau_den_${y}`)!;
      expect(new Date(e.end!).getUTCDay()).toBe(5); // 05:00 +07:00 thứ Bảy là 22:00 UTC thứ Sáu
      expect(Date.parse(e.end!) - Date.parse(e.start!)).toBe(86_400_000);
    }
  });

  it('Thứ Sáu Đen giảm 50% và làm mới miễn phí 1 lần mọi cửa hàng (shop *); không bảng điểm, không cửa hàng xu, quà là Túi Mua Sắm', () => {
    const e = rule('thu_sau_den').event;
    expect(e.boosts).toEqual([
      { kind: 'shop_discount', shop: '*', pct: 50, maxSaved: 600 },
      { kind: 'shop_free_refresh', shop: '*', count: 1 }
    ]);
    expect(e.points).toBeUndefined();
    expect(e.shop).toBeUndefined();
    expect(e.login).toEqual([[{ item: 'qua_thu_sau_den', qty: 1 }]]);
    expect(rule('thu_sau_den')).toMatchObject({ days: 1, before: 0 });
  });
});

describe('Đua Top và Boss Sự Kiện của lễ', () => {
  const sim = content.heroes;

  it('board ở Tết, Trung Thu, Noel; boss ở Tết, Halloween, Trung Thu, Noel; boss đầu đội hợp lễ', () => {
    expect(holidaysData.holidays.filter(h => h.event.board).map(h => h.id)).toEqual(['tet', 'trung_thu', 'noel']);
    expect(holidaysData.holidays.filter(h => h.event.boss).map(h => h.id)).toEqual(['tet', 'trung_thu', 'halloween', 'noel']);
    expect(rule('halloween').event.boss!.team[0]).toBe('bach_cot_tinh');
    // Tết Niên Thú, Noel Ông Già Tuyết Hàng Nhái, Trung Thu Chú Cuội có Hằng Nga hộ tống.
    expect(rule('tet').event.boss!.team).toEqual(['nien_thu', 'hong_hai_nhi', 'tru_bat_gioi']);
    expect(rule('noel').event.boss!.team).toEqual(['ong_gia_tuyet_nhai', 'xe_keo_nguoc', 'bot_dem_tim']);
    expect(rule('trung_thu').event.boss!.team).toEqual(['chu_cuoi', 'hang_nga', 'thang_bom']);
    for (const h of holidaysData.holidays.filter(x => x.event.boss)) {
      expect(h.bossHeroes, h.id).toContain(h.event.boss!.team[0]);
      for (const id of h.bossHeroes!) expect(sim[id], `${h.id} ${id}`).toBeDefined();
    }
  });

  it('boss: team là id tướng hay quái có thật, không trùng; 3 lượt mỗi ngày; mốc máu chung tăng dần tới 100', () => {
    for (const h of holidaysData.holidays) {
      const b = h.event.boss;
      if (!b) continue;
      expect(b.team.length, h.id).toBeGreaterThan(0);
      expect(new Set(b.team).size, h.id).toBe(b.team.length);
      for (const id of b.team) expect(sim[id], `${h.id} ${id}`).toBeDefined();
      // Tướng hẹn giờ (Hằng Nga ra mắt) chỉ vào đội boss của lượt mở sau ngày ra mắt.
      for (const id of b.team) for (const y of years) {
        const run = eventById(`${h.id}_${y}`);
        const at = releaseAt(releaseData, 'hero', id);
        if (run && at !== null) expect(Date.parse(run.start!), `${h.id}_${y} ${id}`).toBeGreaterThanOrEqual(at);
      }
      expect(b.fightsPerDay, h.id).toBe(3);
      expect(b.hp, h.id).toBeGreaterThanOrEqual(10_000_000);
      expect(b.pointsPerPct, h.id).toBeGreaterThan(0);
      expect(h.event.points, `${h.id}: boss cộng điểm vào bảng điểm`).toBeDefined();
      let last = 0;
      for (const m of b.milestones) {
        expect(m.pct, h.id).toBeGreaterThan(last);
        last = m.pct;
      }
      expect(last, h.id).toBe(100);
    }
  });

  it('board: hạng tăng dần, thưởng vừa phải (hạng 1 dưới 1.200 kim cương quy đổi, không Ấn Thiên Mệnh, không xu lễ)', () => {
    const boards = [...holidaysData.holidays.filter(h => h.event.board).map(h => ({ id: h.id, coin: h.coin as string, b: h.event.board! })),
      { id: 'tich_tieu', coin: '', b: eventById('tich_tieu')!.board! }];
    expect(boards).toHaveLength(4);
    const gem: Record<string, number> = { kimcuong: 1, vang: 1 / 375, phu_thienthu: 300 };
    for (const { id, coin, b } of boards) {
      let last = 0;
      for (const r of b.rewards) {
        expect(r.upTo, id).toBeGreaterThan(last);
        last = r.upTo;
        for (const x of r.reward) {
          expect(x.item, id).not.toBe('an_thienmenh');
          expect(x.item, id).not.toBe(coin);
          expect(gem[x.item], `${id} ${x.item}`).toBeDefined();
        }
      }
      const top = b.rewards[0]!.reward.reduce((s, x) => s + x.qty * gem[x.item]!, 0);
      expect(top, id).toBeLessThan(1200);
    }
  });
});

describe('Ngày Độc Thân đội một người', () => {
  it('thắng trận chỉ mang một tướng cộng thêm điểm (battle_end win true team 1), cộng dồn với luật thắng thường', () => {
    const rules = rule('doc_than').event.points!.rules;
    const solo = rules.find(r => r.event === 'battle_end' && r.filter?.team === 1)!;
    expect(solo.filter).toEqual({ win: true, team: 1 });
    expect(solo.points).toBeGreaterThan(0);
    expect(rules.some(r => r.event === 'battle_end' && r.filter?.win === true && r.filter.team === undefined)).toBe(true);
  });
});

describe('Lễ nào ra lễ nấy (quà lễ)', () => {
  it('mỗi lễ một quà lễ qua_<lễ> (Điện Ảnh 30/4 và 2/9 chung Hộp Bỏng Ngô), rương chỉ có phần cố định', () => {
    for (const h of holidaysData.holidays) {
      const want = h.id.startsWith('dien_anh') ? 'qua_dien_anh' : `qua_${h.id}`;
      expect(h.gift, h.id).toBe(want);
      expect(items[h.gift]?.type, h.id).toBe('chest');
      expect(items[h.gift]?.icon, h.id).toBe(`/ui/items/${want}.webp`);
      expect(chests[h.gift]!.pool ?? [], h.id).toEqual([]);
      expect(chests[h.gift]!.fixed!.length, h.id).toBeGreaterThan(0);
    }
    expect(new Set(holidaysData.holidays.map(h => h.gift)).size).toBe(14);
  });

  it('quà lễ ở quà đăng nhập và ở mốc (mốc điểm hay mốc máu chung) của mọi lễ có mốc', () => {
    const has = (r: { item: string }[], g: string) => r.some(x => x.item === g);
    for (const h of holidaysData.holidays) {
      const e = eventById(`${h.id}_2027`)!;
      expect(e.login!.some(r => has(r, h.gift)), h.id).toBe(true);
      const prizes = [...(e.points?.milestones ?? []), ...(e.boss?.milestones ?? [])].map(m => m.reward);
      if (prizes.length) expect(prizes.some(r => has(r, h.gift)), h.id).toBe(true);
    }
  });

  it('Ông Táo: cửa hàng bán mảnh Ông Táo, chỉ ở lượt mở sau ngày ra mắt của Ông Táo; mốc gọi là trang báo cáo', () => {
    const good = rule('ong_tao').event.shop!.goods.find(g => g.reward.some(r => r.item === 'manh_ong_tao'));
    expect(good).toBeDefined();
    const at = releaseAt(releaseData, 'hero', 'ong_tao')!;
    expect(at).toBe(Date.parse('2027-01-25T05:00:00+07:00'));
    for (const y of years) {
      const run = eventById(`ong_tao_${y}`);
      if (run) expect(Date.parse(run.start!), `ong_tao_${y}`).toBeGreaterThanOrEqual(at);
    }
    expect(eventTextOf('ong_tao_2027').milestone).toContain('báo cáo');
    expect(eventTextOf('ong_tao_2027').currency).toBe('Xu Cá Chép');
  });
});
