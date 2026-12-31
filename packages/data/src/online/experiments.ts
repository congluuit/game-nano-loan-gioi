// Thử nghiệm A/B mặc định. KV đè lên khi admin sửa.
// Kiểu và logic chia nhóm ở @nxt/core net-experiments.ts.
import data from './experiments.json';

export interface OnlineExperimentVariant {
  id: string;
  /** Trọng số tương đối (không cần cộng đủ 100). */
  weight: number;
  /** tutorial: id bước bỏ qua. */
  skip?: string[];
  /** first_topup_price: tổng nạp (VND) để mở Nạp Đầu. Không có thì theo products.json. */
  minPrice?: number;
  /** Mô tả ngắn cho admin. */
  note?: string;
}

export interface OnlineExperiment {
  name: string;
  enabled: boolean;
  startAt: number | null;
  endAt: number | null;
  round: number;
  variants: OnlineExperimentVariant[];
}

export const onlineExperiments = data as unknown as {
  buckets: number;
  experiments: Record<'tutorial' | 'first_topup_price', OnlineExperiment>;
};
