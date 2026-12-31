// Hợp đồng nền tảng (27;  Mỗi khả năng (mua, quảng cáo, push, app native) có
// interface ở đây, bản cài theo nền tảng ở file riêng của từng task, platform/index.ts chọn bản theo nền tảng đang chạy.
//   purchase-native.ts (iap)    RevenueCat trên Android, iOS
//   purchase-web.ts (web-payment) cổng web của server (/v1/pay), không có server thì null
//   ads-native.ts (ads)         AdMob rewarded, SSV
//   ads-web.ts (ads)            Google H5 Games Ads (Ad Placement API)
//   push-native.ts, push-web.ts (push)  FCM qua @capacitor/push-notifications, web push của PWA
//   app-native.ts (cap-build)   deep link, nút Back Android, status bar, splash
//   fake.ts bản giả của bản dev và khi chưa có nền tảng thật (thanh toán giả "Bản thử", quảng cáo giả),
//                               bản "không có" (id 'none') khi môi trường không cho bản giả (production), luật ở policy.ts
import type { AdPlacement } from '@nxt/core';

export type PlatformId = 'web' | 'android' | 'ios';

export interface PurchaseResult {
  ok: boolean;
  product: string;
  /** Người chơi tự hủy: không báo lỗi. */
  cancelled?: boolean;
  error?: string;
  /**
   * local: chưa có server, gọi dispatch grant_product với opts.purchased (bản giả, offline dev).
   * server: server đã hoặc sẽ cấp qua webhook; game chỉ cần refreshState (có txId để hỏi /v1/iap/status, /v1/pay/order/:id).
   */
  grant?: 'local' | 'server';
  txId?: string;
}

export interface PurchaseProvider {
  /** none: chưa mở bán ở môi trường này (UI khóa nút mua). */
  id: 'fake' | 'revenuecat' | 'web' | 'none' | 'beta';
  /** Sẵn sàng bán (SDK đã cấu hình, server có cổng). */
  ready(): Promise<boolean>;
  /** Giá hiển thị theo cửa hàng (native có giá địa phương); không có thì dùng giá VND của products.json. */
  priceLabel?(product: string): string | undefined;
  buy(product: string): Promise<PurchaseResult>;
  /** Khôi phục giao dịch (iOS bắt buộc có nút). */
  restore?(): Promise<void>;
}

export interface AdResult {
  ok: boolean;
  /** Bằng chứng server cấp (gửi kèm lệnh qua opts.adToken). Không có server thì rỗng và ok nghĩa là adWatched cục bộ. */
  token?: string;
  cancelled?: boolean;
  /** Không có quảng cáo để xem (hết kho, chặn quảng cáo): UI hiện câu xin lỗi, không trừ lượt. */
  noFill?: boolean;
  error?: string;
}

export interface AdProvider {
  /** none: không có quảng cáo ở môi trường này (UI ẩn nút xem quảng cáo). */
  id: 'fake' | 'admob' | 'h5' | 'none' | 'beta';
  ready(): Promise<boolean>;
  showRewarded(placement: AdPlacement): Promise<AdResult>;
}

export interface PushProvider {
  id: 'fcm' | 'webpush' | 'none';
  /** Trình duyệt hoặc máy có hỗ trợ (web push cần PWA đã cài trên iOS 16.4 trở lên). */
  supported(): boolean;
  /** Xin quyền và đăng ký token với server (/v1/push/token). false khi bị từ chối hoặc không hỗ trợ. */
  enable(): Promise<boolean>;
  disable(): Promise<void>;
}
