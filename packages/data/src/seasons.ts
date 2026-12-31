// Mùa và giờ trong ngày. Mùa theo tháng của giờ máy, Tết đè lên theo bảng ngày mùng 1 âm
// lịch cố định 2025 đến 2040 (từ 23 tháng Chạp tới mùng 10); giờ: sáng 6 đến 16, chiều tà 16 đến 19, đêm 19 đến 6.
// Mỗi mùa và giờ có:
//   - particles: hạt không khí theo giờ (AmbientLayer ở apps/game/src/ambient vẽ), count là số hạt ở chất lượng Cao.
//   - grade: thông số lọc màu (sáng, tương phản, bão hòa, nhuộm nhân, nâng vùng tối). gradeMatrix() đổi thành ma trận 5x4
//     (hàng r, g, b, a; cột cuối là độ dời 0 đến 1), dùng chung cho DOM (SVG feColorMatrix) và Pixi (ColorMatrixFilter.matrix),
//     nên hai bên ra cùng một màu. Công thức sáng, tương phản, bão hòa đúng như hàm CSS cùng tên (Filter Effects spec).
// Lọc của một cảnh = lọc mùa rồi lọc giờ: sceneMatrix(season, tod).
// API:
//   currentSeason(now, pin?)  -> SeasonId   (pin là settings.homeSeason; 'auto' hoặc bỏ trống là theo lịch)
//   timeOfDay(now)            -> TimeOfDay
//   ambientScene(now, pin?)   -> { season, tod, night, particles, matrix }   (gọi với gameNow() để đồng hồ dev tới được)
//   isTet(now), SEASON_IDS, SEASONS, TIMES, gradeMatrix(g), mulMatrix(a, b), lerpMatrix(a, b, t), IDENTITY_MATRIX

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter' | 'tet';
export type TimeOfDay = 'day' | 'dusk' | 'night';
/** Ghim mùa trong cài đặt: 'auto' là theo lịch thật. */
export type SeasonPin = 'auto' | SeasonId;

/** Loại hạt AmbientLayer vẽ được. */
export type AmbientKind = 'leaves' | 'petals' | 'snow' | 'fireflies' | 'embers' | 'rain' | 'mist';

export interface ParticleSpec {
  kind: AmbientKind;
  /** Số hạt ở chất lượng Cao trên một khung nhìn (Tự động nhân hệ số của AmbientLayer). */
  count: number;
  /** Gió ngang, -1 đến 1 (dương thổi sang phải). */
  wind?: number;
}

export interface Grade {
  brightness?: number;
  contrast?: number;
  saturate?: number;
  /** Nhuộm nhân: [r, g, b, độ mạnh 0 đến 1]. */
  tint?: [number, number, number, number];
  /** Cộng vào mọi kênh (0 đến 1), nâng vùng tối cho ra màu đêm hoặc sương lạnh. */
  lift?: [number, number, number];
}

export interface SeasonDef {
  id: SeasonId;
  name: string;
  grade: Grade;
  particles: Record<TimeOfDay, ParticleSpec[]>;
}

export interface TimeDef {
  id: TimeOfDay;
  name: string;
  grade: Grade;
  /** Đèn lồng, cửa sổ (mảnh glow) bật. */
  night: boolean;
}

export const SEASON_IDS: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter', 'tet'];
export const SEASON_PINS: readonly SeasonPin[] = ['auto', ...SEASON_IDS];

export const SEASONS: Record<SeasonId, SeasonDef> = {
  spring: {
    id: 'spring', name: 'Xuân',
    grade: { brightness: 1.04, saturate: 1.04, tint: [1, 0.95, 0.93, 0.22] },
    particles: {
      day: [{ kind: 'petals', count: 16, wind: 0.3 }],
      dusk: [{ kind: 'petals', count: 12, wind: 0.3 }],
      night: [{ kind: 'petals', count: 6, wind: 0.2 }, { kind: 'fireflies', count: 6 }]
    }
  },
  tet: {
    id: 'tet', name: 'Tết',
    grade: { brightness: 1.03, saturate: 1.06, tint: [1, 0.91, 0.86, 0.26] },
    particles: {
      day: [{ kind: 'petals', count: 22, wind: 0.35 }],
      dusk: [{ kind: 'petals', count: 16, wind: 0.35 }, { kind: 'embers', count: 6 }],
      night: [{ kind: 'petals', count: 8, wind: 0.25 }, { kind: 'embers', count: 10 }]
    }
  },
  summer: {
    id: 'summer', name: 'Hạ',
    grade: { brightness: 1.02, contrast: 1.07, saturate: 1.1 },
    particles: {
      day: [{ kind: 'leaves', count: 4, wind: 0.2 }],
      dusk: [{ kind: 'fireflies', count: 10 }],
      night: [{ kind: 'fireflies', count: 16 }]
    }
  },
  autumn: {
    id: 'autumn', name: 'Thu',
    grade: { contrast: 1.02, tint: [1, 0.91, 0.76, 0.32] },
    particles: {
      day: [{ kind: 'leaves', count: 18, wind: 0.25 }],
      dusk: [{ kind: 'leaves', count: 14, wind: 0.3 }],
      night: [{ kind: 'leaves', count: 8, wind: 0.2 }, { kind: 'fireflies', count: 5 }]
    }
  },
  winter: {
    id: 'winter', name: 'Đông',
    grade: { brightness: 1.04, contrast: 0.96, saturate: 0.72, tint: [0.9, 0.96, 1, 0.38], lift: [0.015, 0.025, 0.045] },
    particles: {
      day: [{ kind: 'snow', count: 40, wind: 0.35 }],
      dusk: [{ kind: 'snow', count: 36, wind: 0.4 }],
      night: [{ kind: 'snow', count: 30, wind: 0.3 }]
    }
  }
};

/** Mưa rào nghiêng mùa hạ: ban ngày, giờ nào mưa chọn tất định theo ngày và giờ (khoảng 1 giờ trong 5). */
const SUMMER_RAIN: ParticleSpec = { kind: 'rain', count: 50, wind: 0.5 };

export const TIMES: Record<TimeOfDay, TimeDef> = {
  day: { id: 'day', name: 'Ban ngày', grade: {}, night: false },
  dusk: { id: 'dusk', name: 'Chiều tà', grade: { brightness: 0.93, contrast: 1.04, saturate: 1.04, tint: [1, 0.82, 0.64, 0.42] }, night: false },
  night: { id: 'night', name: 'Ban đêm', grade: { brightness: 0.64, contrast: 1.05, saturate: 0.72, tint: [0.62, 0.72, 1, 0.55], lift: [0, 0.012, 0.04] }, night: true }
};

/** Mùng 1 Tết âm lịch (giờ Việt Nam), tháng tính từ 1. */
const TET_DAYS: readonly [number, number, number][] = [
  [2025, 1, 29], [2026, 2, 17], [2027, 2, 6], [2028, 1, 26], [2029, 2, 13], [2030, 2, 2], [2031, 1, 23], [2032, 2, 11],
  [2033, 1, 31], [2034, 2, 19], [2035, 2, 8], [2036, 1, 28], [2037, 2, 15], [2038, 2, 4], [2039, 1, 24], [2040, 2, 12]
];
/** 23 tháng Chạp là 7 ngày trước mùng 1 (tháng Chạp có thể 29 hay 30 ngày, lệch một ngày không đáng kể); hết mùng 10. */
const TET_BEFORE = 7;
const TET_AFTER = 9;

const dayNum = (y: number, m: number, d: number) => Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);

/** Có đang trong dịp Tết (theo ngày giờ máy) không. Năm ngoài bảng thì không. */
export function isTet(now: number): boolean {
  const t = new Date(now);
  const n = dayNum(t.getFullYear(), t.getMonth() + 1, t.getDate());
  return TET_DAYS.some(([y, m, d]) => { const k = dayNum(y, m, d); return n >= k - TET_BEFORE && n <= k + TET_AFTER; });
}

/** Mùa theo tháng: Xuân 2 đến 4, Hạ 5 đến 7, Thu 8 đến 10, Đông 11 đến 1; Tết đè lên. pin khác 'auto' thì dùng pin. */
export function currentSeason(now: number, pin?: SeasonPin | string): SeasonId {
  if (pin && pin !== 'auto' && (SEASON_IDS as readonly string[]).includes(pin)) return pin as SeasonId;
  if (isTet(now)) return 'tet';
  const m = new Date(now).getMonth() + 1;
  if (m >= 2 && m <= 4) return 'spring';
  if (m >= 5 && m <= 7) return 'summer';
  if (m >= 8 && m <= 10) return 'autumn';
  return 'winter';
}

export function timeOfDay(now: number): TimeOfDay {
  const h = new Date(now).getHours();
  if (h >= 6 && h < 16) return 'day';
  if (h >= 16 && h < 19) return 'dusk';
  return 'night';
}

/** Ma trận 5x4 theo hàng (r, g, b, a), cột thứ 5 là độ dời 0 đến 1. */
export type ColorMatrix = number[];

export const IDENTITY_MATRIX: readonly number[] = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

/** Ghép hai ma trận: áp a trước rồi b (kết quả = b x a). */
export function mulMatrix(a: readonly number[], b: readonly number[]): ColorMatrix {
  const out = new Array<number>(20).fill(0);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 5; c++) {
      let v = c === 4 ? b[r * 5 + 4]! : 0;
      for (let k = 0; k < 4; k++) v += b[r * 5 + k]! * a[k * 5 + c]!;
      out[r * 5 + c] = v;
    }
  }
  return out;
}

export function lerpMatrix(a: readonly number[], b: readonly number[], t: number): ColorMatrix {
  return a.map((v, i) => v + (b[i]! - v) * t);
}

const diag = (r: number, g: number, b: number, o: [number, number, number] = [0, 0, 0]): ColorMatrix =>
  [r, 0, 0, 0, o[0], 0, g, 0, 0, o[1], 0, 0, b, 0, o[2], 0, 0, 0, 1, 0];

/** Thông số lọc ra ma trận: bão hòa, tương phản, sáng, nhuộm, nâng (theo thứ tự đó). */
export function gradeMatrix(g: Grade): ColorMatrix {
  let m: ColorMatrix = [...IDENTITY_MATRIX];
  if (g.saturate !== undefined && g.saturate !== 1) {
    const s = g.saturate;
    m = mulMatrix(m, [
      0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0, 0,
      0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0, 0,
      0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0, 0,
      0, 0, 0, 1, 0
    ]);
  }
  if (g.contrast !== undefined && g.contrast !== 1) {
    const c = g.contrast, o = 0.5 - 0.5 * c;
    m = mulMatrix(m, diag(c, c, c, [o, o, o]));
  }
  if (g.brightness !== undefined && g.brightness !== 1) m = mulMatrix(m, diag(g.brightness, g.brightness, g.brightness));
  if (g.tint) {
    const [r, gg, b, a] = g.tint;
    m = mulMatrix(m, diag(1 - a + a * r, 1 - a + a * gg, 1 - a + a * b));
  }
  if (g.lift) m = mulMatrix(m, diag(1, 1, 1, g.lift));
  return m;
}

const SEASON_M = new Map<SeasonId, ColorMatrix>();
const TIME_M = new Map<TimeOfDay, ColorMatrix>();

/** Lọc màu của một cảnh: mùa rồi giờ. */
export function sceneMatrix(season: SeasonId, tod: TimeOfDay): ColorMatrix {
  let s = SEASON_M.get(season);
  if (!s) { s = gradeMatrix(SEASONS[season].grade); SEASON_M.set(season, s); }
  let t = TIME_M.get(tod);
  if (!t) { t = gradeMatrix(TIMES[tod].grade); TIME_M.set(tod, t); }
  return mulMatrix(s, t);
}

/** Hạt của mùa theo giờ; mùa hạ ban ngày thỉnh thoảng thêm mưa rào (tất định theo ngày và giờ để không nhấp nháy khi dựng lại). */
export function seasonParticles(season: SeasonId, tod: TimeOfDay, now: number): ParticleSpec[] {
  const base = SEASONS[season].particles[tod];
  if (season !== 'summer' || tod !== 'day') return base;
  const t = new Date(now);
  const key = t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate();
  const rainy = ((key * 31 + t.getHours()) * 2654435761 >>> 0) % 5 === 0;
  return rainy ? [...base, SUMMER_RAIN] : base;
}

export interface AmbientScene {
  season: SeasonId;
  tod: TimeOfDay;
  night: boolean;
  particles: ParticleSpec[];
  matrix: ColorMatrix;
}

export function ambientScene(now: number, pin?: SeasonPin | string, todOverride?: TimeOfDay): AmbientScene {
  const season = currentSeason(now, pin);
  const tod = todOverride ?? timeOfDay(now);
  return { season, tod, night: TIMES[tod].night, particles: seasonParticles(season, tod, now), matrix: sceneMatrix(season, tod) };
}
