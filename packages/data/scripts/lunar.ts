// Âm lịch Việt Nam: sinh bảng ngày dương của mùng 1 Tết và rằm tháng 8 (Trung Thu) cho holidays.json;
// Thêm mùng 5 tháng 5 (Tết Đoan Ngọ) và mùng 7 tháng 7 (Thất Tịch). Tháng có nhuận thì lấy tháng thường.
// Thêm 23 tháng Chạp (tiễn Ông Công Ông Táo): tháng 12 âm nằm trước Tết nên đổi riêng bằng chapToSolar.
// Cách dùng (trong packages/data): node scripts/run.mjs scripts/lunar.ts [năm đầu] [năm cuối], mặc định 2026 đến 2040. Script in
// khối "dates" của các lễ âm lịch, chép vào holidays.json (test holidays-lunar.test.ts tính lại và so từng ngày).
// Thuật toán theo bài "Thuật toán tính âm lịch" của Hồ Ngọc Đức (luật lịch Việt Nam, múi giờ +7), công thức thiên văn rút gọn
// trong "Astronomical Algorithms" của Jean Meeus. Mã amlich gốc của Hồ Ngọc Đức chỉ cho phép dùng phi thương mại nên file này
// không chép mã đó: tự viết lại theo luật lịch và công thức (công thức, hằng số thiên văn là sự kiện khoa học), rồi đối chiếu
// kết quả với bản amlich công khai (github.com/vanng822/amlich) cho 1900 đến 2100 khi viết (khớp mọi Tết và Trung Thu).
// Luật lịch:
//   1. Ngày đầu tháng âm là ngày (giờ +7) chứa điểm sóc.
//   2. Tháng 11 âm là tháng chứa ngày Đông chí (kinh độ mặt trời 270 độ).
//   3. Từ tháng 11 năm trước tới tháng 11 năm nay có 13 tháng thì năm có tháng nhuận: tháng nhuận là tháng đầu tiên sau tháng 11
//      không chứa trung khí (kinh độ mặt trời bội của 30 độ); tháng nhuận mang số của tháng trước nó.
// Chỉ dùng cho năm 1900 đến 2100 (sai số công thức rút gọn nhỏ hơn nhiều so với một ngày ở khoảng này).

const TZ = 7;
const RAD = Math.PI / 180;
/** Số ngày Julius của điểm sóc số 0 (sóc đầu năm 1900) và chu kỳ sóc vọng trung bình. */
const K0_JD = 2415021.076998695;
const SYNODIC = 29.530588853;

/** Số ngày Julius (nguyên) của ngày dương y-m-d (lịch Gregory). */
export function julianDay(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000) + 2440588;
}

/** Ngày dương [năm, tháng, ngày] của số ngày Julius jd. */
export function fromJulianDay(jd: number): [number, number, number] {
  const t = new Date((jd - 2440588) * 86_400_000);
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
}

/** Thời điểm (ngày Julius, giờ quốc tế) của điểm sóc thứ k tính từ sóc đầu năm 1900 (Meeus, công thức rút gọn). */
function newMoonJd(k: number): number {
  const t = k / 1236.85;
  const t2 = t * t;
  const t3 = t2 * t;
  const sin = (deg: number) => Math.sin(deg * RAD);
  const mean = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3 + 0.00033 * sin(166.56 + 132.87 * t - 0.009173 * t2);
  const sun = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
  const moon = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
  const lat = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;
  const terms: [number, number][] = [
    [0.1734 - 0.000393 * t, sun], [0.0021, 2 * sun], [-0.4068, moon], [0.0161, 2 * moon], [-0.0004, 3 * moon],
    [0.0104, 2 * lat], [-0.0051, sun + moon], [-0.0074, sun - moon], [0.0004, 2 * lat + sun], [-0.0004, 2 * lat - sun],
    [-0.0006, 2 * lat + moon], [0.001, 2 * lat - moon], [0.0005, 2 * moon + sun]
  ];
  const corr = terms.reduce((s, [a, deg]) => s + a * sin(deg), 0);
  const deltaT = t < -11
    ? 0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
    : -0.000278 + 0.000265 * t + 0.000262 * t2;
  return mean + corr - deltaT;
}

/** Ngày (số ngày Julius, theo giờ +7) chứa điểm sóc thứ k. */
function newMoonDay(k: number): number {
  return Math.floor(newMoonJd(k) + 0.5 + TZ / 24);
}

/** Kinh độ mặt trời (độ, 0 đến 360) tại thời điểm jd (Meeus, độ chính xác 0,01 độ). */
function sunLongitude(jd: number): number {
  const t = (jd - 2451545) / 36525;
  const t2 = t * t;
  const m = 357.5291 + 35999.0503 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
  const l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
  const c = (1.9146 - 0.004817 * t - 0.000014 * t2) * Math.sin(m * RAD) + (0.019993 - 0.000101 * t) * Math.sin(2 * m * RAD) + 0.00029 * Math.sin(3 * m * RAD);
  const l = (l0 + c) % 360;
  return l < 0 ? l + 360 : l;
}

/** Cung trung khí (0 đến 11, mỗi cung 30 độ) của mặt trời lúc 0 giờ (giờ +7) ngày day. */
function sunSector(day: number): number {
  return Math.floor(sunLongitude(day - 0.5 - TZ / 24) / 30);
}

/** Số thứ tự k của điểm sóc mở tháng chứa ngày day. */
function lunationOf(day: number): number {
  let k = Math.floor((day - K0_JD) / SYNODIC);
  while (newMoonDay(k + 1) <= day) k++;
  while (newMoonDay(k) > day) k--;
  return k;
}

/**
 * Điểm sóc k mở tháng 11 âm của năm dương y: tháng chứa Đông chí. Đông chí rơi vào 21 hoặc 22/12, nên tháng 11 là tháng chứa
 * ngày 31/12 nếu lúc mở tháng đó mặt trời chưa qua 270 độ, ngược lại là tháng trước.
 */
function month11(y: number): number {
  const k = lunationOf(julianDay(y, 12, 31));
  return sunSector(newMoonDay(k)) >= 9 ? k - 1 : k;
}

export interface LunarMonth {
  /** Số tháng âm 1 đến 12. */
  month: number;
  leap: boolean;
  /** Số ngày Julius của mùng 1. */
  start: number;
}

/**
 * Các tháng âm từ tháng 11 năm y - 1 tới hết tháng 10 năm y (12 hoặc 13 tháng), đủ để lấy mùng 1 Tết (tháng 1) và rằm tháng 8
 * của năm âm bắt đầu trong năm dương y.
 */
export function lunarMonths(y: number): LunarMonth[] {
  const a = month11(y - 1);
  const b = month11(y);
  const count = b - a;
  // Năm nhuận: tháng nhuận là tháng đầu tiên sau tháng 11 mà cung trung khí lúc mở tháng không đổi so với lúc mở tháng sau.
  let leapAt = -1;
  if (count === 13) {
    for (let i = 1; i < 13; i++) {
      if (sunSector(newMoonDay(a + i)) === sunSector(newMoonDay(a + i + 1))) { leapAt = i; break; }
    }
  }
  const out: LunarMonth[] = [];
  let num = 11;
  for (let i = 0; i < count; i++) {
    const leap = i === leapAt;
    if (i > 0 && !leap) num = num === 12 ? 1 : num + 1;
    out.push({ month: num, leap, start: newMoonDay(a + i) });
  }
  return out;
}

/** Ngày dương 'MM-DD' của ngày âm day tháng month (không nhuận) trong năm âm bắt đầu ở năm dương y. */
export function lunarToSolar(y: number, month: number, day: number): string {
  const months = lunarMonths(y);
  // Tháng 11, 12 đầu danh sách thuộc năm âm trước; tháng 1 tới 10 là của năm âm y.
  const first = months.findIndex(m => m.month === 1 && !m.leap);
  const target = months.slice(first).find(m => m.month === month && !m.leap);
  if (!target) throw new Error(`Không tìm thấy tháng ${month} năm âm ${y}`);
  const [yy, mm, dd] = fromJulianDay(target.start + day - 1);
  if (yy !== y) throw new Error(`Ngày ${day}/${month} năm âm ${y} rơi sang năm dương ${yy}`);
  return `${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/**
 * Ngày dương 'MM-DD' của ngày day tháng Chạp (tháng 12 âm, không nhuận) đứng ngay trước mùng 1 Tết năm dương y. Tháng
 * Chạp thuộc năm âm trước nhưng luôn rơi vào tháng 1 hoặc 2 dương của năm y (Tết sớm nhất 21/01 nên 23 tháng Chạp sớm nhất khoảng
 * 13/01), nên lễ tháng Chạp đặt theo năm y như Tết. lunarToSolar không đổi được tháng này vì chỉ tìm từ tháng 1 trở đi.
 */
export function chapToSolar(y: number, day: number): string {
  const months = lunarMonths(y);
  const first = months.findIndex(m => m.month === 1 && !m.leap);
  const chap = months.slice(0, first).reverse().find(m => m.month === 12 && !m.leap);
  if (!chap) throw new Error(`Không tìm thấy tháng Chạp trước Tết năm ${y}`);
  const [yy, mm, dd] = fromJulianDay(chap.start + day - 1);
  if (yy !== y || chap.start + day - 1 >= months[first]!.start) throw new Error(`Ngày ${day} tháng Chạp trước Tết ${y} rơi ra ngoài năm hay ngoài tháng`);
  return `${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/** Mùng 1 Tết năm âm bắt đầu trong năm dương y. */
export const tetDay = (y: number): string => lunarToSolar(y, 1, 1);
/** Rằm tháng 8 (Trung Thu). */
export const midAutumnDay = (y: number): string => lunarToSolar(y, 8, 15);
/** Mùng 5 tháng 5 (Tết Đoan Ngọ). */
export const doanNgoDay = (y: number): string => lunarToSolar(y, 5, 5);
/** Mùng 7 tháng 7 (Thất Tịch). */
export const thatTichDay = (y: number): string => lunarToSolar(y, 7, 7);

/** 23 tháng Chạp (tiễn Ông Công Ông Táo) trước Tết năm y. */
export const ongTaoDay = (y: number): string => chapToSolar(y, 23);

/** Bảng { năm: 'MM-DD' } từ năm from tới to của hàm f. */
export function lunarTable(f: (y: number) => string, from: number, to: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (let y = from; y <= to; y++) out[String(y)] = f(y);
  return out;
}

export function main(args: string[]): number {
  const from = Number(args[0] ?? 2026);
  const to = Number(args[1] ?? 2040);
  if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 1900 && to <= 2100 && from <= to)) return 1;
  const log = (globalThis as unknown as { console: { log(s: string): void } }).console.log;
  log(JSON.stringify({ tet: lunarTable(tetDay, from, to), trung_thu: lunarTable(midAutumnDay, from, to), doan_ngo: lunarTable(doanNgoDay, from, to), that_tich: lunarTable(thatTichDay, from, to), ong_tao: lunarTable(ongTaoDay, from, to) }, null, 2));
  return 0;
}
