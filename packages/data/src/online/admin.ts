// Admin và live-ops.
import data from './admin.json';

export interface OnlineAdminData {
  /** Số thư gửi song song mỗi lô khi gửi hàng loạt. */
  mailBatch: number;
  /** Mỗi nhịp chạy job thư (waitUntil sau POST, mỗi lần GET trạng thái, cron) chạy tối đa chừng này ms rồi nhường. */
  mailStepMs: number;
  /** Số id tối đa trong danh sách người nhận gửi tay. */
  mailMaxTargets: number;
  /** Số mã tối đa sinh một lần. */
  giftcodeMaxCount: number;
  /** Số ký tự ngẫu nhiên sau tiền tố của mã sinh tự động. */
  giftcodeRandomLen: number;
  /** Số dòng nhật ký admin giữ. */
  auditKeep: number;
  /** Cache cờ khóa tài khoản trong isolate (giây); khóa ở isolate khác có hiệu lực chậm nhất chừng này. */
  banCacheSec: number;
  /** Cache của GET /v1/live (giây, cả KV cacheTtl và Cache-Control). */
  liveCacheSec: number;
  /** Số dòng tối đa khi tìm người chơi. */
  playerSearchLimit: number;
}

export const onlineAdmin = data as unknown as OnlineAdminData;
