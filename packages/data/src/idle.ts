// Treo máy theo chương: số liệu ở idle.json, file này chỉ ép kiểu, tra bảng và kiểm tra.
// Dùng phần trang bị và Đá Cường Hóa; (treo máy v2) thêm vàng, kinh nghiệm, Đá Đột Phá mỗi phút theo ải,
// trần theo chương, nhận nhanh bằng kim cương và quảng cáo nhân đôi. Bảng kinh nghiệm theo ngày ở test/idle.test.ts.
import idleJson from './idle.json';

export interface IdleChapterDef {
  chapter: number;
  /** Trần thời gian treo máy (giờ) khi ải cao nhất thuộc chương này. */
  capHours: number;
  /** Vàng mỗi phút ở ải đầu và ải cuối chương, ải giữa nội suy tuyến tính. */
  gold: [number, number];
  /** Kinh nghiệm tướng mỗi phút, cách tính như gold. */
  exp: [number, number];
  /** Đá Đột Phá mỗi phút (0 là chưa rơi). */
  breakStones: number;
  /** Trọng số bậc trang bị rơi, khóa là bậc dạng chuỗi ("1" đến "8"). */
  tiers: Record<string, number>;
  /** Đá Cường Hóa mỗi phút treo máy (0 là chưa rơi). */
  stonesPerMinute: number;
}

export interface IdleData {
  /** Nhận nhanh: số giờ thưởng mỗi lần, giá kim cương lần 1, 2, 3... trong ngày (độ dài mảng là số lượt). */
  quick: {
    hours: number;
    /** Số lượt miễn phí mỗi ngày, dùng trước các lượt trả kim cương; thiếu là 0. */
    free?: number;
    gem: number[];
  };
  /** Quảng cáo nhân đôi: số lần mỗi ngày, hệ số nhân. */
  ad: { perDay: number; mult: number };
  /** Trang bị rơi khi đã qua ải fromStage: mỗi phút xác suất perMinute ra một món, tối đa maxPerClaim món mỗi lần nhận. */
  equip: { fromStage: number; perMinute: number; maxPerClaim: number };
  /** Theo chương tăng dần; chương vượt bảng dùng dòng cuối. */
  chapters: IdleChapterDef[];
}

export const idleData = idleJson as unknown as IdleData;

/** Dòng bảng của chương (chương vượt bảng dùng dòng cuối, nhỏ hơn dòng đầu dùng dòng đầu). */
export function idleChapter(chapter: number, d: IdleData = idleData): IdleChapterDef {
  let row = d.chapters[0]!;
  for (const c of d.chapters) if (chapter >= c.chapter) row = c;
  return row;
}

/** Số mỗi phút ở một ải (chưa làm tròn). Đá Cường Hóa giữ tên stones như bảng. */
export interface IdleRate {
  gold: number;
  exp: number;
  breakStones: number;
  stones: number;
  capHours: number;
}

/**
 * Thưởng mỗi phút khi ải cao nhất đã qua là stage, thuộc chương chapter (mỗi chương stagesPerChapter ải).
 * Ải đầu chương lấy số đầu, ải cuối chương lấy số cuối, ải 0 (chưa qua ải nào) tính như ải đầu chương 1.
 */
export function idleRate(stage: number, chapter: number, stagesPerChapter: number, d: IdleData = idleData): IdleRate {
  const row = idleChapter(chapter, d);
  const first = (row.chapter - 1) * stagesPerChapter + 1;
  const t = stagesPerChapter > 1 ? Math.max(0, Math.min(1, (stage - first) / (stagesPerChapter - 1))) : 1;
  const lerp = ([a, b]: [number, number]) => a + (b - a) * t;
  return { gold: lerp(row.gold), exp: lerp(row.exp), breakStones: row.breakStones, stones: row.stonesPerMinute, capHours: row.capHours };
}

const pair = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'number' && Number.isFinite(x) && x >= 0) && v[0] <= v[1];

/** Lỗi dữ liệu treo máy (rỗng là hợp lệ). maxTier là bậc trang bị cao nhất có trong tiers.json. */
export function validateIdle(d: IdleData, maxTier: number): string[] {
  const errors: string[] = [];
  if (!(d.equip.perMinute >= 0 && d.equip.perMinute <= 1)) errors.push('equip.perMinute phải trong [0, 1]');
  if (!(d.equip.maxPerClaim >= 0)) errors.push('equip.maxPerClaim âm');
  if (!(d.quick.hours > 0)) errors.push('quick.hours phải dương');
  if (d.quick.free !== undefined && !(Number.isInteger(d.quick.free) && d.quick.free >= 0)) errors.push('quick.free phải nguyên, không âm');
  if (d.quick.gem.some(g => !Number.isInteger(g) || g <= 0)) errors.push('quick.gem phải là số nguyên dương');
  if (d.quick.gem.some((g, i) => i > 0 && g < d.quick.gem[i - 1]!)) errors.push('quick.gem phải không giảm');
  if (!(Number.isInteger(d.ad.perDay) && d.ad.perDay >= 0)) errors.push('ad.perDay phải nguyên, không âm');
  if (!(Number.isInteger(d.ad.mult) && d.ad.mult >= 1)) errors.push('ad.mult phải nguyên, từ 1');
  if (d.chapters.length === 0) errors.push('chapters rỗng');
  for (let i = 0; i < d.chapters.length; i++) {
    const c = d.chapters[i]!;
    const prev = i > 0 ? d.chapters[i - 1]! : null;
    if (prev && c.chapter <= prev.chapter) errors.push(`chương ${c.chapter}: phải tăng dần`);
    const keys = Object.keys(c.tiers);
    if (keys.length === 0) errors.push(`chương ${c.chapter}: không có bậc rơi`);
    for (const k of keys) {
      const t = Number(k);
      if (!Number.isInteger(t) || t < 1 || t > maxTier) errors.push(`chương ${c.chapter}: bậc ${k} sai`);
      if (!((c.tiers[k] ?? 0) > 0)) errors.push(`chương ${c.chapter}: trọng số bậc ${k} phải dương`);
    }
    if (!(c.stonesPerMinute >= 0)) errors.push(`chương ${c.chapter}: stonesPerMinute âm`);
    if (!(c.breakStones >= 0)) errors.push(`chương ${c.chapter}: breakStones âm`);
    if (!(c.capHours > 0)) errors.push(`chương ${c.chapter}: capHours phải dương`);
    if (!pair(c.gold)) errors.push(`chương ${c.chapter}: gold phải là [đầu, cuối] không âm, không giảm`);
    if (!pair(c.exp)) errors.push(`chương ${c.chapter}: exp phải là [đầu, cuối] không âm, không giảm`);
    // Qua ải không bao giờ làm treo máy chậm đi.
    if (prev && pair(prev.gold) && pair(c.gold) && c.gold[0] < prev.gold[1]) errors.push(`chương ${c.chapter}: gold đầu chương thấp hơn cuối chương trước`);
    if (prev && pair(prev.exp) && pair(c.exp) && c.exp[0] < prev.exp[1]) errors.push(`chương ${c.chapter}: exp đầu chương thấp hơn cuối chương trước`);
    if (prev && c.breakStones < prev.breakStones) errors.push(`chương ${c.chapter}: breakStones giảm`);
    if (prev && c.stonesPerMinute < prev.stonesPerMinute) errors.push(`chương ${c.chapter}: stonesPerMinute giảm`);
    if (prev && c.capHours < prev.capHours) errors.push(`chương ${c.chapter}: capHours giảm`);
  }
  return errors;
}
