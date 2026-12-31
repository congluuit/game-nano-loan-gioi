// Kiểu dây của thanh toán web. Lớp trừu tượng cổng (apps/api/src/payment/gateway.ts),
// bản giả "fake" để thử trọn luồng, hướng dẫn nối cổng của nhà phát hành ở docs. Cấp quyền lợi đi chung đường với IAP
// (purchases/grant.ts, txId tiền tố "web:" hoặc "fake:"). Game gọi qua apps/game/src/net/payment.ts.
// Route:
//   POST /v1/pay/order  PayOrderBody (Bearer)        -> PayOrderResponse   tạo đơn, trả URL trang thanh toán của cổng
//   GET  /v1/pay/order/:id (Bearer)                  -> PayOrderView       game hỏi trạng thái khi quay về
//   POST /v1/pay/webhook/:gateway (không phiên)      -> theo cổng          cổng báo kết quả, server kiểm chữ ký rồi cấp
//   GET  /v1/pay/fake/checkout?order= (không phiên)  -> trang HTML giả     chỉ khi PAY_GATEWAY = fake

export type PayOrderStatus = 'created' | 'paid' | 'failed' | 'expired';

export interface PayOrderBody {
  /** id gói trong products.json. */
  product: string;
  /** URL trang game để quay về sau khi thanh toán (origin phải thuộc ALLOWED_ORIGINS). */
  returnTo: string;
}

export interface PayOrderResponse {
  orderId: string;
  /** Mở URL này (location.assign hoặc cửa sổ mới) để trả tiền. */
  checkoutUrl: string;
  amountVnd: number;
  expiresAt: number;
}

export interface PayOrderView {
  orderId: string;
  product: string;
  status: PayOrderStatus;
  amountVnd: number;
}
