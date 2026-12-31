// Thưởng vừa nhận bay từ nút hay ô nguồn về viên tiền ở hàng tiền đỉnh, dùng flyTo của motion-kit.
// Món không có viên tiền đang thấy (data-fly-target) thì flyTo tự bỏ qua; tắt chuyển động thì không bay.
import type { Reward } from '@nxt/data';
import { flyTo } from '../components/motion';

/** Bay tối đa ba loại đầu của phần thưởng, số hạt theo số lượng (3 đến 8). */
export function flyReward(from: Element | null, reward: Reward): void {
  if (!from) return;
  for (const r of reward.slice(0, 3)) {
    if (r.qty <= 0) continue;
    const count = Math.max(3, Math.min(8, Math.round(Math.log10(r.qty + 1) * 2)));
    void flyTo(from, r.item, r.item, { count });
  }
}
