// Skin đang mặc của một tướng theo save hiện tại. Dùng ở mọi chỗ vẽ tướng phe ta ngoài trận (màn Tướng, danh sách,
// Xếp trận, Nhà). Trong trận đọc UnitInput.skin (heroInput ghi sẵn) thay vì hook này.
import { skinOf } from '@nxt/core';
import { useGame } from '../app/store';

export function useHeroSkin(heroId: string): string | undefined {
  return useGame(s => skinOf(s.state, heroId));
}
