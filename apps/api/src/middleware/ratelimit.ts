// Giới hạn tần suất. Theo tài khoản (c.var.playerId) cho /v1/cmd và route đọc,
// theo IP (CF-Connecting-IP) cho /v1/auth/*. Binding Cloudflare RL_CMD, RL_AUTH, RL_READ (wrangler.toml [[ratelimits]],
// trần khớp packages/data online/ratelimit.json). Vượt trần trả 429 JSON { error } kèm Retry-After.
// Binding thiếu (test, môi trường lạ) thì cho qua. /v1/cmd có thêm lớp chặn dồn dập rẻ đếm trong bộ nhớ isolate.
// Route đọc không có phiên (/v1/servers) khóa theo IP. /v1/account/import có giới hạn riêng (rateLimitImport) chặt hơn.
import type { Context, MiddlewareHandler } from 'hono';
import { onlineRateLimit } from '@nxt/data';
import type { AppEnv } from '../env';

type Binding = 'RL_CMD' | 'RL_AUTH' | 'RL_READ';

const tooMany = (c: Context<AppEnv>, retryAfterSec: number) => {
  c.header('Retry-After', String(retryAfterSec));
  return c.json({ error: 'Thao tác quá nhanh, thử lại sau ít giây' }, 429);
};

const limiter =
  (binding: Binding, keyOf: (c: Context<AppEnv>) => string): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const rl = c.env[binding] as RateLimit | undefined;
    if (rl && typeof rl.limit === 'function') {
      const { success } = await rl.limit({ key: keyOf(c) });
      if (!success) return tooMany(c, onlineRateLimit.retryAfterSec);
    }
    await next();
  };

// Cửa sổ 1 giây theo tài khoản. Mỗi isolate đếm riêng nên chỉ là lớp rẻ chặn spam vòng lặp, trần thật ở binding.
const burst = new Map<string, { sec: number; n: number }>();

/** Trả true khi playerId đã vượt cmdBurstPerSecond trong giây hiện tại. Xuất để test. */
export const burstExceeded = (playerId: string, nowMs: number): boolean => {
  const sec = Math.floor(nowMs / 1000);
  const e = burst.get(playerId);
  if (!e || e.sec !== sec) {
    if (burst.size > 10_000) burst.clear();
    burst.set(playerId, { sec, n: 1 });
    return false;
  }
  e.n += 1;
  return e.n > onlineRateLimit.cmdBurstPerSecond;
};

export const resetBurstForTest = () => burst.clear();

const ipOf = (c: Context<AppEnv>) => c.req.header('CF-Connecting-IP') ?? 'unknown';

const cmdLimiter = limiter('RL_CMD', c => `cmd:${c.var.playerId}`);

export const rateLimitCmd: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (burstExceeded(c.var.playerId, Date.now())) return tooMany(c, 1);
  return cmdLimiter(c, next);
};
export const rateLimitAuth = limiter('RL_AUTH', c => `auth:${ipOf(c)}`);
// Route công khai (/v1/servers) không có phiên nên không có playerId: khóa theo IP, không thì mọi người dùng chung một xô.
export const rateLimitRead = limiter('RL_READ', c => (c.var.playerId ? `read:${c.var.playerId}` : `read:ip:${ipOf(c)}`));

/** Số lần POST /v1/account/import tối đa mỗi phút mỗi tài khoản ở lớp đếm trong isolate (binding RL_AUTH là lớp ngoài, 10 mỗi phút). */
export const IMPORT_PER_MINUTE = 3;
const importWindow = new Map<string, { min: number; n: number }>();

/** Trả true khi playerId đã chuyển save quá IMPORT_PER_MINUTE lần trong phút hiện tại. Xuất để test. */
export const importExceeded = (playerId: string, nowMs: number): boolean => {
  const min = Math.floor(nowMs / 60_000);
  const e = importWindow.get(playerId);
  if (!e || e.min !== min) {
    if (importWindow.size > 10_000) importWindow.clear();
    importWindow.set(playerId, { min, n: 1 });
    return false;
  }
  e.n += 1;
  return e.n > IMPORT_PER_MINUTE;
};

export const resetImportForTest = () => importWindow.clear();

// Chuyển save nặng (thân tới 512 KB, chạy checkImport) nên chặt hơn route đọc: dùng chung binding RL_AUTH (trần 10 mỗi phút) với
// tiền tố khóa riêng theo tài khoản, thêm lớp đếm rẻ trong isolate IMPORT_PER_MINUTE lần mỗi phút.
const importLimiter = limiter('RL_AUTH', c => `import:${c.var.playerId}`);

export const rateLimitImport: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (importExceeded(c.var.playerId, Date.now())) return tooMany(c, onlineRateLimit.retryAfterSec);
  return importLimiter(c, next);
};
