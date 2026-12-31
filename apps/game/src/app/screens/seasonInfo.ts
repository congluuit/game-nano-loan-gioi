// Mùa nội dung cho giao diện: số mùa, chủ đề (tên, câu giới thiệu, phe), màu nhấn theo token phe
// (var(--color-<phe>) ở styles.css), mốc đầu và cuối mùa. Lấy từ lịch mùa chung của @nxt/data (season.ts, content.season có đè của
// admin); view của core có trường mùa riêng (core-mua: PassView, ArenaView) thì trường đó thắng, đọc an toàn vì có thể chưa có.
import { contentSeasonAt, contentSeasonRange, seasonThemeOf } from '@nxt/data';
import type { SeasonData, SeasonTheme } from '@nxt/data';

/** Phe có token màu giao diện (--color-<phe>). */
const FACTION_TOKENS = new Set(['tamquoc', 'giangho', 'luongson', 'thanma', 'datviet']);

export interface SeasonInfo {
  /** Mùa nội dung (1 trở đi). */
  n: number;
  theme: SeasonTheme;
  name: string;
  tagline: string;
  /** Màu nhấn: var(--color-<phe>), phe lạ là var(--color-gold). */
  accent: string;
  startAt: number;
  endAt: number;
}

type Loose = Record<string, unknown> | null | undefined;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * Mùa nội dung tại now. view là view của core (có thể có contentSeason, seasonEndAt, theme { id, name, tagline, faction }).
 * Trước mùa 1 (now trước epoch) trả null.
 */
export function seasonInfo(now: number, season: SeasonData | undefined, view?: unknown): SeasonInfo | null {
  if (!season) return null;
  const v = (view && typeof view === 'object' ? view : null) as Loose;
  const vt = (v?.['theme'] && typeof v['theme'] === 'object' ? v['theme'] : null) as Loose;
  const n = num(v?.['contentSeason']) ?? contentSeasonAt(now, season);
  if (n < 1) return null;
  const base = seasonThemeOf(n, season);
  const theme: SeasonTheme = {
    ...base,
    id: str(vt?.['id']) || base.id,
    faction: str(vt?.['faction']) || base.faction,
    name: str(vt?.['name']) || base.name,
    tagline: str(vt?.['tagline']) || base.tagline
  };
  const range = contentSeasonRange(n, season);
  return {
    n, theme, name: theme.name, tagline: theme.tagline,
    accent: FACTION_TOKENS.has(theme.faction) ? `var(--color-${theme.faction})` : 'var(--color-gold)',
    startAt: range.start,
    endAt: num(v?.['seasonEndAt']) ?? range.end
  };
}
