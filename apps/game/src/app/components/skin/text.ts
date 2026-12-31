// Chữ khung trang phục: packages/data/src/text/skins.vi.json khóa ui, đọc qua sk('<khóa>')
// (t('skins.ui.<khóa>')). Tên, danh hiệu, mô tả, câu nói của từng skin lấy qua skinTextOf(id) của @nxt/data.
import { t } from '../../../i18n';
import { fmt } from '../kit';

export const sk = (key: string, vars?: Record<string, string | number>) => t(`skins.ui.${key}`, vars);

/** Giá gói gọn kiểu "49K đ", "99K đ" (cùng cách màn Pass ghi giá Pass). Không tròn nghìn thì ghi đủ số. */
export function priceShort(vnd: number): string {
  return vnd >= 1000 && vnd % 1000 === 0 ? `${fmt(vnd / 1000)}K đ` : `${fmt(vnd)} đ`;
}
