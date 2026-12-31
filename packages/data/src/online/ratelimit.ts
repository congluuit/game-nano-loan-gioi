// Giới hạn tần suất. Trần thật của binding Cloudflare nằm trong
// wrangler.toml ([[ratelimits]]), số ở đây cho lớp chặn trong code (theo tài khoản) và test.
import data from './ratelimit.json';

export interface OnlineRateLimitData {
  /** Lệnh /v1/cmd mỗi phút theo tài khoản. */
  cmdPerMinute: number;
  /** /v1/auth/* mỗi phút theo IP. */
  authPerMinute: number;
  /** Route đọc (bảng xếp hạng, boss thế giới) mỗi phút theo tài khoản. */
  readPerMinute: number;
  /** Lớp chặn dồn dập trong bộ nhớ isolate: lệnh /v1/cmd tối đa mỗi giây theo tài khoản. */
  cmdBurstPerSecond: number;
  /** Retry-After (giây) khi binding báo vượt trần, bằng period của [[ratelimits]]. */
  retryAfterSec: number;
}

export const onlineRateLimit: OnlineRateLimitData = data;
