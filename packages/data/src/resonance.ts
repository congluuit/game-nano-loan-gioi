// Cộng Hưởng Thiên Thư: số liệu ở resonance.json, chữ ở text/resonance.vi.json.
// Logic (Năm Trụ, cấp hiệu dụng, lệnh resonance_set) ở @nxt/core reducers/resonance.ts.
import type { FeatureId } from './unlocks';
import resonanceJson from './resonance.json';
import resonanceTextJson from './text/resonance.vi.json';

export interface ResonanceData {
  feature: FeatureId;
  /** Số tướng làm trụ (Năm Trụ): các tướng cấp cao nhất không nằm trong ô Cộng Hưởng. */
  pillars: number;
  /** Sao tối thiểu để đặt vào ô. */
  minStar: number;
  /** Số ô mở theo chương đang đánh, xếp tăng dần theo chapter; dưới mốc đầu là 0 ô. */
  slots: { chapter: number; count: number }[];
}

export const resonanceData = resonanceJson as unknown as ResonanceData;

/** Số ô Cộng Hưởng mở ở chương đang đánh chapter. */
export function resonanceSlotCount(chapter: number, d: ResonanceData = resonanceData): number {
  let n = 0;
  for (const s of d.slots) if (chapter >= s.chapter) n = s.count;
  return n;
}

/** Tổng số ô khi mở hết. */
export function resonanceMaxSlots(d: ResonanceData = resonanceData): number {
  return d.slots.reduce((m, s) => Math.max(m, s.count), 0);
}

/** Mốc mở ô kế tiếp sau chương chapter (null là đã mở hết). */
export function resonanceNextSlots(chapter: number, d: ResonanceData = resonanceData): { chapter: number; count: number } | null {
  return d.slots.find(s => s.chapter > chapter) ?? null;
}

export interface ResonanceText {
  title: string;
  intro: string;
  pillars: string;
  slot: string;
  empty: string;
  /** {chapter} là chương mở ô. */
  locked: string;
  needPillars: string;
  needStar: string;
  place: string;
  remove: string;
  levelNote: string;
}

const resonanceText = resonanceTextJson as unknown as ResonanceText;

export function resonanceTextOf(): ResonanceText {
  return resonanceText;
}

/** Lỗi dữ liệu Cộng Hưởng (rỗng là hợp lệ). */
export function validateResonance(d: ResonanceData): string[] {
  const errs: string[] = [];
  if (!(Number.isInteger(d.pillars) && d.pillars >= 1)) errs.push('pillars phải nguyên từ 1');
  if (!(d.minStar >= 1)) errs.push('minStar phải từ 1');
  let lastC = 0, lastN = 0;
  for (const s of d.slots) {
    if (!(s.chapter > lastC && s.count > lastN)) errs.push(`slots chương ${s.chapter} phải tăng dần cả chương lẫn số ô`);
    lastC = s.chapter; lastN = s.count;
  }
  return errs;
}
