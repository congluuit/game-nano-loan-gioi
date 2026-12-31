// Thăng UR: SSR nào thăng được, điều kiện, chi phí, danh hiệu sau khi thăng. Số ở ascend.json.
import type { Reward } from './items';
import ascendData_ from './ascend.json';

export interface AscendHeroDef {
  heroId: string;
  /** Danh hiệu thay HeroDef.title sau khi thăng. */
  title: string;
  /** Câu thoại lúc thăng (nghi thức ở màn Tướng chi tiết). */
  line: string;
  /** Giây hồi Chiêu Thiên Mệnh khi đã thăng (không ghi thì như chiêu thứ 4 của tướng). Dùng để cân bằng. */
  cooldown?: number;
}

export interface AscendData {
  /** Sao tối thiểu. */
  star: number;
  /** Cần đã thức tỉnh. */
  awakened: boolean;
  cost: Reward;
  heroes: AscendHeroDef[];
}

export const ascendData = ascendData_ as AscendData;

/** Định nghĩa thăng UR của tướng; undefined là tướng này không thăng được. */
export function ascendOf(heroId: string): AscendHeroDef | undefined {
  return ascendData.heroes.find(h => h.heroId === heroId);
}
