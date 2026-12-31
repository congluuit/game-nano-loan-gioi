// Bảng chủ đề sân sống: nền trận nào dùng bộ hạt nào và cảnh tiền mực nào.
// Tra theo đường dẫn nền BattleView đang dùng (cb.bg), nên Săn Boss, Giữ Cổng, Đấu trường, Tháp, Tinh Anh, phó bản tự chọn đúng
// theo nền của chế độ (boss.json, gate.json, tower.json... đều trỏ về bg/chNN.webp hay bg/dg_*.webp). Thuần dữ liệu, có test.
// Preset hạt: số hạt ở chất lượng Cao, Stage nhân hệ số chất lượng (Tự động 0,75, Thấp 0) rồi kẹp tổng STAGE_MAX_PARTICLES.
// Cảnh tiền: ảnh public/battle/fg/<bộ>.webp.
import type { PixiSpec } from '../../ambient/pixiCore';

export type FgSet = 'tung' | 'chua' | 'dao' | 'thanh' | 'lua' | 'may';

export type StagePreset = 'petals' | 'jade' | 'leaves' | 'fireflies' | 'motes' | 'embers' | 'paper' | 'rain' | 'mistThick' | 'snow';

export interface StageTheme {
  particles: StagePreset;
  /** Bộ cảnh tiền mực, null là không có. */
  fg: FgSet | null;
}

/** Trần hạt trong trận. */
export const STAGE_MAX_PARTICLES = 40;

export const STAGE_PRESET: Record<StagePreset, PixiSpec[]> = {
  /** Cánh đào rơi chéo nhẹ. */
  petals: [{ kind: 'petals', count: 22, wind: 0.25 }],
  /** Hạt ngọc mây bay lên, vài đám sương. */
  jade: [{ kind: 'jade', count: 20 }, { kind: 'mist', count: 2 }],
  /** Lá vàng rơi. */
  leaves: [{ kind: 'leaves', count: 20, wind: 0.2 }],
  fireflies: [{ kind: 'fireflies', count: 18 }],
  /** Hạt sáng lơ lửng. */
  motes: [{ kind: 'motes', count: 22 }],
  /** Tro than bốc lên. */
  embers: [{ kind: 'embers', count: 26, wind: 0.15 }],
  /** Bụi giấy quảng cáo. */
  paper: [{ kind: 'paper', count: 16, wind: 0.35 }],
  /** Mưa xiên. */
  rain: [{ kind: 'rain', count: 40, wind: -0.15 }],
  /** Sương dày: đám sương lớn trôi, thêm hạt sáng mờ. */
  mistThick: [{ kind: 'mist', count: 6 }, { kind: 'motes', count: 10 }],
  /** Tuyết sáng. */
  snow: [{ kind: 'snow', count: 30, wind: 0.1 }]
};

/**
 * Theo chương (chapters.json, bg/chNN.webp). Hạt; cảnh tiền theo bảng của art-battle
 * Bộ cảnh theo chương: 1, 4 đào; 2, 11, 15 mây; 3, 7 tùng; 5, 6, 8 chùa; 9, 10, 12, 14 thành; 13 lửa.
 */
export const CHAPTER_THEME: Record<number, StageTheme> = {
  1: { particles: 'petals', fg: 'dao' },
  2: { particles: 'jade', fg: 'may' },
  3: { particles: 'leaves', fg: 'tung' },
  4: { particles: 'petals', fg: 'dao' },
  5: { particles: 'fireflies', fg: 'chua' },
  6: { particles: 'fireflies', fg: 'chua' },
  7: { particles: 'leaves', fg: 'tung' },
  8: { particles: 'motes', fg: 'chua' },
  9: { particles: 'embers', fg: 'thanh' },
  10: { particles: 'paper', fg: 'thanh' },
  11: { particles: 'jade', fg: 'may' },
  12: { particles: 'rain', fg: 'thanh' },
  13: { particles: 'embers', fg: 'lua' },
  14: { particles: 'mistThick', fg: 'thanh' },
  15: { particles: 'snow', fg: 'may' }
};

/** Nền phó bản (dungeons.json): kho bạc lấp lánh hạt sáng, lò luyện và lò rèn tro than. */
const DUNGEON_THEME: Record<string, StageTheme> = {
  dg_kho_bac: { particles: 'motes', fg: 'chua' },
  dg_lo_luyen: { particles: 'embers', fg: 'lua' },
  dg_lo_ren: { particles: 'embers', fg: 'lua' }
};

/** Nền vẽ bằng code (không có ảnh): sương lam, hạt sáng mờ, không cảnh tiền. */
export const FALLBACK_THEME: StageTheme = { particles: 'motes', fg: null };

/** Số chương từ đường dẫn nền ("bg/ch09.webp" ra 9), không phải nền chương thì null. */
export function chapterOfBg(bg?: string): number | null {
  const m = bg?.match(/(?:^|\/)ch(\d{1,2})\.webp$/);
  return m ? Number(m[1]) : null;
}

/** Chủ đề sân cho nền đang dùng. */
export function themeForBg(bg?: string): StageTheme {
  const ch = chapterOfBg(bg);
  if (ch !== null && CHAPTER_THEME[ch]) return CHAPTER_THEME[ch]!;
  const dg = bg?.match(/(?:^|\/)(dg_[a-z_]+)\.webp$/)?.[1];
  if (dg && DUNGEON_THEME[dg]) return DUNGEON_THEME[dg]!;
  return FALLBACK_THEME;
}

/** Bộ hạt của chủ đề, đã kẹp tổng theo trần (giữ thứ tự, cắt phần sau). */
export function stageParticles(theme: StageTheme, max = STAGE_MAX_PARTICLES): PixiSpec[] {
  let left = max;
  const out: PixiSpec[] = [];
  for (const p of STAGE_PRESET[theme.particles]) {
    const n = Math.min(left, p.count);
    if (n > 0) out.push({ ...p, count: n });
    left -= n;
  }
  return out;
}

/** Hệ số số hạt theo chất lượng trận (perf.ts battlePrefs.quality) và cờ giảm chuyển động: Cao 1, Tự động 0,75, Thấp 0. */
export function stageFactor(quality: 'auto' | 'high' | 'low', reduced: boolean): number {
  if (reduced || quality === 'low') return 0;
  return quality === 'high' ? 1 : 0.75;
}
