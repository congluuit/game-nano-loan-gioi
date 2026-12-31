// Kiểu state (mục tiêu dài hạn và sưu tầm). Mọi nhánh là trường tùy chọn của PlayerState (thiếu là chưa có tiến độ),
// không tăng STATE_VERSION; migrate.ts dọn bằng cleanDot4 (migrate-dot4.ts).
import type { HeroId } from './state';

/** Rút chốt hằng ngày (reducers/pinpull.ts). won chỉ đúng khi day là ngày game hiện tại. */
export interface PinpullState {
  day: string;
  /** Id màn đã thắng (đã nhận thưởng) trong ngày day. */
  won: string[];
  /** Số ngày tròn (thắng đủ ba màn) liên tiếp tính tới lastFull. */
  streak: number;
  /** Ngày tròn gần nhất; rỗng là chưa có. */
  lastFull: string;
  /** Tổng số ngày tròn. */
  total: number;
}

/** Độ thân mật một tướng. */
export interface HeroIntimacy {
  /** Điểm thân mật cộng dồn. */
  exp: number;
  /** Bậc cao nhất đã nhận thưởng (0 là chưa nhận bậc nào). */
  claimed: number;
  /** Số trận thắng có tướng trong đội (thống kê ở Thiên Thư Lục, không có trần). Thiếu là 0. */
  wins?: number;
}

/** Độ thân mật tướng (reducers/intimacy.ts). Đếm theo ngày chỉ đúng khi day là ngày game hiện tại. */
export interface IntimacyState {
  day: string;
  /** Điểm từ trận đã cộng hôm nay theo tướng (có trần mỗi ngày). */
  battle: Record<HeroId, number>;
  /** Số lần tặng quà hôm nay (mọi tướng). */
  gifts: number;
  heroes: Record<HeroId, HeroIntimacy>;
}

/** Banner tân thủ (reducers/rookie.ts): một lần mỗi tài khoản, quay lại kết quả vài lần rồi chốt. */
export interface RookieState {
  /** Số lần đã quay (lần đầu trả phí, các lần sau là quay lại miễn phí). */
  rolls: number;
  /** Kết quả đang chờ chốt (id tướng theo thứ tự lượt); null là chưa quay hoặc đã chốt. */
  pending: HeroId[] | null;
  /** Đã chốt, banner đóng vĩnh viễn. */
  done: boolean;
}

/** Ải Vô Tận theo mùa (reducers/endless.ts). Mùa cũ hơn mùa đang chạy thì floor đọc thành prev. */
export interface EndlessState {
  season: number;
  /** Tầng cao nhất đã qua trong mùa season. */
  floor: number;
  /** Tầng cuối của mùa leo trước đó (để đi nhanh đầu mùa). */
  prev: number;
  /** Tầng cao nhất mọi mùa. */
  best: number;
}
