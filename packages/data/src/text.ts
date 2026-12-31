// Chữ hiển thị theo ngôn ngữ: tiểu sử tướng, tên mốc thức tỉnh. Lane Kịch bản điền text/*.vi.json.
import heroTextJson from './text/heroes.vi.json';
import weeklyTextJson from './text/weekly.vi.json';

export interface HeroText {
  /** Ba câu tiểu sử, hài, lõi bền. Rỗng là chưa viết. */
  bio: string[];
  /** Tên mốc thức tỉnh, hiện trên màn Tướng và Lục khi đã thức tỉnh. */
  awakenTitle: string;
}

export const heroText: Readonly<Record<string, HeroText>> = heroTextJson as unknown as Record<string, HeroText>;

/** Tiểu sử của tướng; chưa viết thì trả bản trống để UI hiện chỗ giữ. */
export function heroTextOf(heroId: string): HeroText {
  return heroText[heroId] ?? { bio: [], awakenTitle: '' };
}

const weeklyText = (weeklyTextJson as unknown as { weeks: Record<string, string> }).weeks;

/** Câu giới thiệu Banner Tuần theo UR nổi bật (text/weekly.vi.json); chưa viết thì rỗng. */
export function weeklyTextOf(heroId: string): string {
  return weeklyText[heroId] ?? '';
}
