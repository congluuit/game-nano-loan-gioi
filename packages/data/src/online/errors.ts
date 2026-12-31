// Giới hạn báo lỗi client.
import data from './errors.json';

export interface OnlineErrorsData {
  /** Số lỗi tối đa mỗi lô POST /v1/errors. */
  maxBatch: number;
  /** Cắt message, stack, screen về chừng này ký tự (server cắt lại, client cũng cắt để lô nhỏ). */
  maxMessage: number;
  maxStack: number;
  maxScreen: number;
  /** Thân request lớn hơn chừng này byte thì trả 413. */
  maxBody: number;
  /** Mẫu gần nhất giữ cho mỗi nhóm. */
  samplesPerGroup: number;
  /** Số khung stack đầu dùng tính dấu vân tay. */
  stackFrames: number;
  /** Cron xóa nhóm không gặp lại sau chừng này ngày, mẫu cũ hơn sampleKeepDays. */
  keepDays: number;
  sampleKeepDays: number;
  /** Client: trần lỗi khác nhau gửi mỗi phút, tổng mỗi phiên, chờ gom lô (ms). */
  clientPerMinute: number;
  clientMaxPerSession: number;
  clientFlushMs: number;
}

export const onlineErrors = data as unknown as OnlineErrorsData;
