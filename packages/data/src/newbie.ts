// Luồng người mới: đội hai tướng khởi đầu và tướng khách cốt truyện đánh cùng ở mấy ải đầu.
// Số liệu ở newbie.json. Ghép khách vào đội là việc của @nxt/core (campaignTeam trong heroInput.ts) để client và server
// dựng cùng một trận.
import newbieJson from './newbie.json';

export interface NewbieSlot { heroId: string; cell: number }

/** Tướng khách: vào đội ở ải from đến to (số thứ tự toàn chiến dịch, gồm cả hai đầu), cấp cố định, sao khởi điểm theo bậc. */
export interface NewbieGuest { heroId: string; from: number; to: number; level: number; cell: number }

export interface NewbieData {
  /** Đội chiến dịch của save mới. */
  lineup: NewbieSlot[];
  guests: NewbieGuest[];
  /** Thứ tự ô thử khi ô của khách đã có người. */
  fallback: number[];
}

export const newbie = newbieJson as unknown as NewbieData;

/** Khách theo cốt truyện ở ải stage (chưa lọc theo đội người chơi). */
export function guestsAt(stage: number, data: NewbieData = newbie): NewbieGuest[] {
  return data.guests.filter(g => stage >= g.from && stage <= g.to);
}

/** Lỗi dữ liệu luồng người mới (rỗng là hợp lệ). heroIds là tướng gacha, starter là economy.starter.heroes. */
export function validateNewbie(d: NewbieData, heroIds: readonly string[], starter: readonly string[]): string[] {
  const errors: string[] = [];
  const cells = new Set<number>();
  for (const s of d.lineup) {
    if (!starter.includes(s.heroId)) errors.push(`lineup: ${s.heroId} không nằm trong economy.starter.heroes`);
    if (!(Number.isInteger(s.cell) && s.cell >= 0 && s.cell <= 8) || cells.has(s.cell)) errors.push(`lineup: ô ${s.cell} sai hoặc trùng`);
    cells.add(s.cell);
  }
  for (const g of d.guests) {
    const at = `khách ${g.heroId} ải ${g.from}-${g.to}`;
    if (!heroIds.includes(g.heroId)) errors.push(`${at}: không có tướng`);
    if (starter.includes(g.heroId)) errors.push(`${at}: trùng tướng khởi đầu`);
    if (!(Number.isInteger(g.from) && g.from >= 1 && g.to >= g.from)) errors.push(`${at}: khoảng ải sai`);
    if (!(Number.isInteger(g.level) && g.level >= 1)) errors.push(`${at}: cấp phải nguyên dương`);
    if (!(Number.isInteger(g.cell) && g.cell >= 0 && g.cell <= 8)) errors.push(`${at}: ô sai`);
  }
  const sorted = [...d.fallback].sort((a, b) => a - b);
  if (sorted.join() !== '0,1,2,3,4,5,6,7,8') errors.push('fallback phải gồm đủ 9 ô 0 đến 8, mỗi ô một lần');
  return errors;
}
