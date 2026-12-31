// Biên lai và hoàn tiền (việc để lại): admin xem biên lai IAP,
// đơn thanh toán web, lỗi cấp quyền lợi; hoàn tiền thu hồi quyền lợi trong PlayerActor (objects/player-purchase.ts).
// Route (apps/api/src/routes/admin-purchases.ts, đã qua Access):
//   GET  /v1/admin/purchases?status=&player=&days=&source=   -> AdminPurchaseList
//   GET  /v1/admin/purchases/:txId                           -> AdminPurchaseDetail
//   POST /v1/admin/purchases/:txId/regrant  AdminRegrantBody -> AdminPurchaseAction (cấp lại khi cấp lỗi, chống trùng)
//   POST /v1/admin/purchases/:txId/refund   AdminRefundBody  -> AdminPurchaseAction (ghi hoàn tiền tay rồi thu hồi)
// txId là mã biên lai (rc:..., web:..., fake:...); đơn web chưa có biên lai dùng "order:<orderId>".
import type { Reward } from '@nxt/data';
import type { AdminAuditRow } from './net-admin';

export type AdminPurchaseSource = 'iap' | 'web' | 'beta';

/** granted đã cấp (kể cả đã cấp lại), pending chờ cấp, failed cấp lỗi, refunded đã hoàn tiền, unpaid đơn web chưa trả tiền. */
export type AdminPurchaseStatus = 'granted' | 'pending' | 'failed' | 'refunded' | 'unpaid';

/** Kết quả thu hồi trong PlayerActor: revoked đã thu hồi, not_granted chưa từng cấp (chặn cấp về sau). */
export type RefundOutcome = 'revoked' | 'not_granted';

export interface RefundRevoke {
  outcome: RefundOutcome;
  /** Đã trừ thật khỏi kho (vật phẩm, kim cương, điểm VIP). */
  revoked: Reward;
  /** Phần không trừ được vì người chơi đã tiêu (ghi nợ, gắn cờ cho admin). */
  shortfall: Reward;
  /** Từng việc đã làm hay bỏ qua, chữ cho người đọc. */
  notes: string[];
}

export interface AdminRefundInfo extends RefundRevoke {
  reason: string;
  /** 'store' khi cửa hàng báo hoàn tiền, email admin khi hoàn tay. */
  by: string;
  at: number;
}

export interface AdminPurchaseRow {
  txId: string;
  source: AdminPurchaseSource;
  /** Nguồn gốc ghi ở biên lai: revenuecat, web, fake. */
  rawSource: string;
  playerId: string;
  product: string;
  amountVnd: number;
  at: number;
  status: AdminPurchaseStatus;
  error: string;
  refundedAt: number | null;
  refund: AdminRefundInfo | null;
  /** Đơn web (pay_orders) gắn với biên lai. */
  orderId?: string;
  orderStatus?: string;
  gateway?: string;
  /** Lần cấp lại gần nhất của admin. */
  regrantTxId?: string;
  regrantStatus?: 'pending' | 'granted' | 'failed';
  regrantError?: string;
  canRegrant: boolean;
  canRefund: boolean;
}

export interface AdminPurchaseList {
  rows: AdminPurchaseRow[];
  since: number;
  /** Có thêm dòng ngoài giới hạn trả về. */
  truncated: boolean;
}

export interface AdminPurchaseDetail {
  row: AdminPurchaseRow;
  /** Dòng gốc D1 (purchases, pay_orders, refunds, các lần cấp lại) để soát. */
  raw: Record<string, unknown>;
  audit: AdminAuditRow[];
}

export interface AdminRegrantBody {
  reason?: string;
}

export interface AdminRefundBody {
  reason: string;
}

export interface AdminPurchaseAction {
  ok: true;
  row: AdminPurchaseRow;
  duplicate?: boolean;
  regrantTxId?: string;
}
