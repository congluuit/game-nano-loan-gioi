// Mẩu dùng chung của hai khối Đua Top và Boss Sự Kiện.
import { itemDef } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { ItemIcon } from '../ItemIcon';
import { short } from '../ui';

/** Thay {khóa} trong chữ mẫu. */
export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

function itemName(id: string): string {
  try { return itemDef(id).name; } catch { return id; }
}

/** Hàng icon thưởng kèm số lượng rút gọn (icon Vàng là Đồng Xu Vàng theo itemIcon('vang')). */
export function RewardIcons({ reward, size = 22 }: { reward: Reward; size?: number }) {
  return (
    <span className="evx-reward">
      {reward.map(r => (
        <span key={r.item} className="evx-reward-cell" title={itemName(r.item)}>
          <ItemIcon item={r.item} qty={r.qty} size={size} />
          <span className="num">{short(r.qty)}</span>
        </span>
      ))}
    </span>
  );
}
