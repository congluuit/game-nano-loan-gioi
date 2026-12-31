// Giờ game: một chỗ duy nhất tính ngày game, đầu ngày game, tuần game theo mốc reset (economy.daily: resetHour giờ địa phương ở múi
// utcOffsetHours). Trước phép này chép tay ở năm chỗ của core (events, weekly, events-chain, live, shops) và Đấu trường
// cứng UTC+7; test/game-time.test.ts so bản cũ với bản này trên dải mốc thời gian.

/** Mốc reset ngày (cùng dạng economy.daily). */
export interface GameDaily { resetHour: number; utcOffsetHours: number }

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Độ dời từ UTC sang "giờ game" (đầu ngày game là 00:00 của giờ đã dời). */
const shiftMs = (daily: GameDaily): number => (daily.utcOffsetHours - daily.resetHour) * HOUR_MS;

/** Chữ ngày theo số ngày kể từ epoch của giờ đã dời. Mỗi lệnh tính ngày game hàng trăm lần (lịch sự kiện, cửa hàng) mà chỉ vài ngày khác nhau. */
const dayText = new Map<number, string>();
const DAY_TEXT_MAX = 2048;

/** Ngày game (YYYY-MM-DD) chứa mốc now. */
export function gameDayKey(now: number, daily: GameDaily): string {
  const index = Math.floor((now + shiftMs(daily)) / DAY_MS);
  const hit = dayText.get(index);
  if (hit !== undefined) return hit;
  const text = formatDay(index * DAY_MS);
  if (dayText.size >= DAY_TEXT_MAX) dayText.clear();
  dayText.set(index, text);
  return text;
}

function formatDay(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Mốc ms bắt đầu ngày game day (YYYY-MM-DD), ngược với gameDayKey; day hỏng thì NaN. */
export function gameDayStart(day: string, daily: GameDaily): number {
  return Date.parse(`${day}T00:00:00Z`) - shiftMs(daily);
}

/** Số ms đã trôi trong ngày game của now (0 là đúng mốc reset). */
export function msIntoGameDay(now: number, daily: GameDaily): number {
  const x = (now + shiftMs(daily)) % DAY_MS;
  return x < 0 ? x + DAY_MS : x;
}

/** Khóa tuần game: ngày game thứ Hai đầu tuần chứa now (YYYY-MM-DD). */
export function gameWeekKey(now: number, daily: GameDaily): string {
  const d = new Date(`${gameDayKey(now, daily)}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // thứ Hai là 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
