// Tài khoản. api-account giữ deleteDays, save-migration giữ khối import (thêm trường trần theo tiến độ khi cần).
import data from './account.json';

export interface OnlineAccountData {
  /** Hẹn xóa tài khoản sau bấy nhiêu ngày (hủy được trong thời gian này). */
  deleteDays: number;
  import: OnlineImportData;
}

/**
 * Trần chuyển save local (save-migration, checkImport của @nxt/core import.ts). Mọi bảng số dài bằng stages, đọc qua importCap:
 * nội suy tuyến tính theo ải đã qua, ngoài khoảng lấy mốc đầu hoặc cuối. Nguồn số và hệ số dư ghi ở $comment của account.json.
 */
export interface OnlineImportData {
  /** Cỡ save tối đa nhận (byte JSON). */
  maxBytes: number;
  /** Mốc ải đã qua, tăng dần, mốc đầu là 0. */
  stages: number[];
  /** Trần tồn kho theo id vật phẩm. */
  items: Record<string, number[]>;
  /** Trần vật phẩm không có trong items (trừ mảnh riêng manh_<tướng> dùng heroShard). */
  itemDefault: number[];
  /** Sàn của mọi trần vật phẩm, floors đè theo id. */
  itemFloor: number;
  floors: Record<string, number>;
  heroShard: number[];
  /** Số tướng sở hữu, cấp, sao, bậc Siêu Việt tối đa. */
  heroes: number[];
  level: number[];
  star: number[];
  transcend: number[];
  /** Bậc và cấp cường hóa trang bị tối đa. */
  equipTier: number[];
  equipPlus: number[];
  /** Tầng tháp chính và Tháp Phe tối đa. */
  tower: number[];
  /** Lực đội nhân hệ số này phải không dưới lực địch ở ải đã qua. */
  powerSlack: number;
  /** Chỉ số trang bị được vượt công thức sinh bấy nhiêu lần. */
  equipSlack: number;
}

/** Trần theo ải đã qua của một bảng import (nội suy tuyến tính, làm tròn xuống). */
export function importCap(table: readonly number[], stage: number, d: OnlineImportData = onlineAccount.import): number {
  const st = d.stages;
  if (table.length === 0) return 0;
  if (!(stage > st[0]!)) return table[0]!;
  for (let i = 1; i < st.length && i < table.length; i++) {
    if (stage <= st[i]!) {
      const a = st[i - 1]!, b = st[i]!;
      const t = b > a ? (stage - a) / (b - a) : 1;
      return Math.floor(table[i - 1]! + (table[i]! - table[i - 1]!) * t);
    }
  }
  return table[Math.min(table.length, st.length) - 1]!;
}

export const onlineAccount = data as unknown as OnlineAccountData;
