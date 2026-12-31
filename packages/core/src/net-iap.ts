// Kiểu dây của mua trong ứng dụng native. Game gọi RevenueCat SDK (platform/purchase-native.ts),
// RevenueCat gọi webhook về server, server đẩy vào hàng đợi PURCHASES rồi cấp quyền lợi trong PlayerActor (purchases/grant.ts).
// appUserID của RevenueCat là playerId của server.
// Route:
//   POST /v1/iap/revenuecat  (không phiên, header Authorization = secret REVENUECAT_WEBHOOK_AUTH)  -> 200 IapWebhookResponse
//                            sai hoặc thiếu Authorization 401; server chưa đặt secret 503.
//   GET  /v1/iap/status?txId= (Bearer)  -> IapStatusResponse   game hỏi đã cấp chưa sau khi SDK báo mua xong
//                            txId là mã giao dịch của cửa hàng (transactionIdentifier của SDK), có hay không có tiền tố "rc:".
//   GET  /v1/iap/products (Bearer)      -> IapProductsResponse map gói trong products.json sang mã sản phẩm của cửa hàng

export interface IapProductsResponse {
  /** id gói của products.json -> mã sản phẩm trên cửa hàng theo nền tảng (online/iap.json). */
  products: Record<string, { android?: string; ios?: string; kind?: 'consumable' | 'non_consumable' }>;
}

export interface IapStatusResponse {
  txId: string;
  /** pending: chưa nhận webhook hoặc đang trong hàng đợi; granted: đã cấp; failed: gói sai, bị từ chối hoặc bị hoàn tiền. */
  status: 'pending' | 'granted' | 'failed';
  product?: string;
  /** Lý do khi failed (chữ cho người, không dùng để rẽ nhánh). */
  error?: string;
}

/** Phản hồi webhook: action cho nhật ký của RevenueCat (queued: đã đẩy hàng đợi, refund: ghi hoàn tiền, ignored: bỏ qua). */
export interface IapWebhookResponse {
  ok: true;
  action: 'queued' | 'refund' | 'ignored';
  reason?: string;
}
