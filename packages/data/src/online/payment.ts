// Thanh toán web.
import data from './payment.json';

export interface OnlinePaymentData {
  orderMinutes: number;
  pollMs: number;
  pollMax: number;
}

export const onlinePayment = data as unknown as OnlinePaymentData;
