// Hàm thuần của phần trang phục ở client, không đụng store hay DOM nên test được ở node.
import { skinOfItem } from '@nxt/data';

/** Id skin trong phần thưởng (theo vật phẩm skin_<id>), giữ thứ tự, không trùng. */
export function skinsFromReward(reward: readonly { item: string; qty: number }[]): string[] {
  const out: string[] = [];
  for (const r of reward) {
    const s = skinOfItem(r.item);
    if (s && !out.includes(s.id)) out.push(s.id);
  }
  return out;
}
