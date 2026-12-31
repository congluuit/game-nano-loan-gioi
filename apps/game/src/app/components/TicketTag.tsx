// Nhãn giá vé trên nút vào trận (Ấn Chiến): "-1" kèm icon vé, cùng hàng sau chữ việc (lớp gb-tag của bộ nút).
// Dùng được trong cả Button tone="son" lẫn SealButton vì chỉ là span mang lớp gb-tag.
import { itemIcon } from '@nxt/data';
import { assetUrl } from '../../assets/url';
import { TagIcon, UP_ICON } from './GameButtons';

export function TicketTag({ item, n = 1 }: { item: string; n?: number }) {
  const icon = itemIcon(item);
  return <span className="gb-tag">-{n}{icon && <TagIcon src={assetUrl(icon)} />}</span>;
}

/** Nhãn lên hạng: mũi tên lên kèm số hạng leo được khi thắng (Khiêu chiến ở Đấu trường). */
export function ClimbTag({ n }: { n: number | string }) {
  return <span className="gb-tag"><TagIcon src={UP_ICON} />{n}</span>;
}
