// Lực chiến sống (f): mốc tròn lực chiến đội. Vượt mốc thì dải lực chiến diễn "Phá mốc" một lần
// (client lưu mốc đã diễn); chữ ở text/power.vi.json. Không đổi luật game, chỉ là số để hiện.
import powerTextJson from './text/power.vi.json';

/** Mốc lực chiến theo nhịp 1, 5, 10: 10 nghìn, 50 nghìn, 100 nghìn, 500 nghìn, 1 triệu và cứ thế tới 5 tỉ. */
export const POWER_MILESTONES: readonly number[] = Array.from({ length: 13 }, (_, i) => (i % 2 === 0 ? 1 : 5) * 10 ** (4 + Math.floor(i / 2)));

/** Các mốc nằm trong (from, to], từ nhỏ tới lớn. Lực chiến giảm thì không có mốc. */
export function powerMilestonesCrossed(from: number, to: number): number[] {
  return to > from ? POWER_MILESTONES.filter(m => m > from && m <= to) : [];
}

export interface PowerText {
  label: string;
  milestoneStamp: string;
  milestones: Record<string, string>;
  milestoneAny: string[];
  ready: string;
  readyGo: string;
  passed: string;
  drop: string[];
  dropGear: string;
  tugAhead: string[];
  tugBehind: string[];
  tugEven: string;
  holdHint: string;
}

export const powerText: Readonly<PowerText> = powerTextJson as unknown as PowerText;

/** Câu hài của mốc m: câu riêng nếu có, không thì một câu chung (chọn theo mốc cho ổn định), {n} là số mốc. */
export function powerMilestoneLine(m: number): string {
  const own = powerText.milestones[String(m)];
  if (own) return own;
  const any = powerText.milestoneAny;
  const line = any[POWER_MILESTONES.indexOf(m) % Math.max(1, any.length)] ?? '';
  return line.replace('{n}', Math.round(m).toLocaleString('vi-VN'));
}
