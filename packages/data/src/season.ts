// Lịch mùa chung. Mùa nội dung 56 ngày trùng mùa Pass; Đấu trường dời epoch để ranh mùa trùng (số mùa Đấu trường =
// mùa nội dung + arenaOffset). Chủ đề mùa xoay vòng theo cycle, admin đè qua live:events seasons (overrides, core live.ts chép vào).
// Quà Pass theo chủ đề (pass.json themed, monetize.ts passSlotReward) dùng heroes của chủ đề, core chọn tướng
// (reducers/entitlements.ts passThemePick); nhãn mùa ở Đấu trường (reducers/arena.ts arenaView contentSeason, theme).
import seasonJson from './season.json';

export interface SeasonTheme {
  id: string;
  /** Id phe trong factions.json. */
  faction: string;
  name: string;
  tagline: string;
  /** 3 tướng SSR của phe chủ đề cho quà Pass theo chủ đề (pass.json themed); validateSeason đòi đủ trong season.json. */
  heroes?: string[];
}

/** Thông tin hiển thị của chủ đề (view Pass, Đấu trường). */
export interface SeasonThemeInfo { id: string; name: string; tagline: string; faction: string }

export function seasonThemeInfo(t: SeasonTheme): SeasonThemeInfo {
  return { id: t.id, name: t.name, tagline: t.tagline, faction: t.faction };
}

/** Tướng tối thiểu để soát heroes của chủ đề. */
export interface SeasonHeroRef { faction: string; rarity: string }

export interface SeasonData {
  epoch: string;
  days: number;
  /** Mùa Đấu trường = mùa nội dung + arenaOffset (arena.json epoch 2026-01-26). */
  arenaOffset: number;
  cycle: string[];
  themes: SeasonTheme[];
  /** Đè chủ đề theo số mùa (khóa chuỗi số mùa). Không ghi trong JSON: core applyLiveEvents chép từ live:events seasons. */
  overrides?: Record<string, string>;
}

export const seasonData = seasonJson as unknown as SeasonData;

const DAY_MS = 24 * 3600 * 1000;

/** Mùa nội dung tại now (1 trở đi; 0 là trước mùa 1). */
export function contentSeasonAt(now: number, d: SeasonData = seasonData): number {
  const t = now - Date.parse(d.epoch);
  return t < 0 ? 0 : Math.floor(t / (d.days * DAY_MS)) + 1;
}

/** Mốc [start, end) ms của mùa n. */
export function contentSeasonRange(n: number, d: SeasonData = seasonData): { start: number; end: number } {
  const start = Date.parse(d.epoch) + (Math.max(1, n) - 1) * d.days * DAY_MS;
  return { start, end: start + d.days * DAY_MS };
}

/** Tuần thứ mấy trong mùa (1 đến days / 7) tại now; 0 trước mùa 1. */
export function seasonWeekAt(now: number, d: SeasonData = seasonData): number {
  const n = contentSeasonAt(now, d);
  if (n < 1) return 0;
  return Math.floor((now - contentSeasonRange(n, d).start) / (7 * DAY_MS)) + 1;
}

/** Chủ đề của mùa n (đè của admin trước, rồi vòng cycle); id lạ thì về vòng cycle. */
export function seasonThemeOf(n: number, d: SeasonData = seasonData): SeasonTheme {
  const byId = (id: string | undefined) => (id ? d.themes.find(t => t.id === id) : undefined);
  const cyc = d.cycle.length > 0 ? d.cycle[(Math.max(1, n) - 1) % d.cycle.length] : d.themes[0]?.id;
  return byId(d.overrides?.[String(n)]) ?? byId(cyc) ?? d.themes[0]!;
}

/**
 * Lỗi dữ liệu lịch mùa (rỗng là hợp lệ). heroes (tùy chọn, bảng tướng theo id) có thì soát mỗi chủ đề đủ 3 tướng SSR khác nhau
 * của đúng phe chủ đề.
 */
export function validateSeason(d: SeasonData = seasonData, heroes?: Readonly<Record<string, SeasonHeroRef>>): string[] {
  const errs: string[] = [];
  if (!Number.isFinite(Date.parse(d.epoch))) errs.push('epoch hỏng');
  if (!(Number.isInteger(d.days) && d.days >= 7 && d.days % 7 === 0)) errs.push('days phải là bội của 7');
  if (!(Number.isInteger(d.arenaOffset) && d.arenaOffset >= 0)) errs.push('arenaOffset hỏng');
  if (d.themes.length === 0) errs.push('thiếu themes');
  const ids = new Set(d.themes.map(t => t.id));
  if (ids.size !== d.themes.length) errs.push('trùng id chủ đề');
  for (const c of d.cycle) if (!ids.has(c)) errs.push(`cycle có chủ đề lạ ${c}`);
  for (const t of d.themes) {
    if (!t.name || !t.faction) errs.push(`chủ đề ${t.id}: thiếu tên hoặc phe`);
    const hs = t.heroes ?? [];
    if (hs.length !== 3 || new Set(hs).size !== 3) errs.push(`chủ đề ${t.id}: heroes phải là 3 tướng khác nhau`);
    if (!heroes) continue;
    for (const h of hs) {
      const def = heroes[h];
      if (!def) errs.push(`chủ đề ${t.id}: không có tướng ${h}`);
      else if (def.faction !== t.faction || def.rarity !== 'SSR') errs.push(`chủ đề ${t.id}: ${h} phải là SSR phe ${t.faction}`);
    }
  }
  return errs;
}
