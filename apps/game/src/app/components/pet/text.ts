// Chữ màn Linh Thú. Chữ khung ở packages/data/src/text/pets.vi.json, đọc qua pt('<khóa>')
// (t('pets.<khóa>')). Tên, danh hiệu, câu, chiêu, mô tả nâng cấp và hào quang lấy thẳng từ pets.json qua petDefs.
import { t } from '../../../i18n';

export const pt = (key: string, vars?: Record<string, string | number>) => t(`pets.${key}`, vars);

/** Giờ Việt Nam của mốc at kiểu "21:30", qua nửa đêm so với now thì thêm "mai". */
export function clockVN(at: number, now: number): string {
  const d = new Date(at + 7 * 3600000);
  const n = new Date(now + 7 * 3600000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const sameDay = d.getUTCFullYear() === n.getUTCFullYear() && d.getUTCMonth() === n.getUTCMonth() && d.getUTCDate() === n.getUTCDate();
  return pt(sameDay ? 'time.today' : 'time.tomorrow', { hh, mm });
}
