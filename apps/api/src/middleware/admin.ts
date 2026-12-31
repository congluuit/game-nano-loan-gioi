// Khóa /v1/admin/*. Cloudflare Access: kiểm JWT ở header
// Cf-Access-Jwt-Assertion (hoặc cookie CF_Authorization) bằng khóa công khai của ACCESS_TEAM_DOMAIN (/cdn-cgi/access/certs), aud
// phải là ACCESS_AUD; email người dùng đặt vào c.var.adminEmail. Dev, staging: header X-Admin-Token bằng secret ADMIN_DEV_TOKEN
// (thiếu secret là tắt; production không bao giờ nhận). adminCors: CORS riêng cho trang admin theo ADMIN_ORIGINS (gồm preflight
// OPTIONS, cho gửi cookie Access).
// requireSuper chặn việc phá hủy (xóa người chơi, xóa sạch, gộp máy chủ, xóa nhật ký) với người ngoài SUPER_ADMINS.
import { cors } from 'hono/cors';
import { getCookie } from 'hono/cookie';
import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from '../env';
import { errorJson } from '../routes/errors';
import { safeEqual, verifyAccessJwt } from '../admin/access';

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const env = c.env;
  const jwt = c.req.header('Cf-Access-Jwt-Assertion') || getCookie(c, 'CF_Authorization') || '';
  let jwtError = '';
  if (jwt && env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) {
    try {
      const { email } = await verifyAccessJwt(jwt, env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD);
      c.set('adminEmail', email);
      return next();
    } catch (e) {
      jwtError = e instanceof Error ? e.message : String(e);
    }
  }
  const token = c.req.header('X-Admin-Token') ?? '';
  const secret = env.ADMIN_DEV_TOKEN ?? '';
  if (token && secret && env.ENV_NAME !== 'production' && safeEqual(token, secret)) {
    c.set('adminEmail', 'dev');
    return next();
  }
  if (jwtError) console.warn('admin: JWT Access bị từ chối:', jwtError);
  return errorJson(c, 401, jwt || token ? 'Thông tin đăng nhập admin không hợp lệ' : 'Cần đăng nhập admin');
};

/** Câu 403 cho admin thường bấm việc phá hủy (trang admin hiện nguyên câu). */
export const SUPER_ONLY_TEXT = 'Việc này chỉ quản trị viên cấp cao làm được (danh sách SUPER_ADMINS). Nhờ người có quyền làm giúp.';

/**
 * Người đang thao tác có quyền làm việc phá hủy không. SUPER_ADMINS rỗng: production không ai, dev và staging mọi người. Token dev
 * (adminEmail 'dev', chỉ có ngoài production) luôn được.
 */
export function isSuperAdmin(env: AppEnv['Bindings'], email: string | undefined): boolean {
  const list = (env.SUPER_ADMINS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (env.ENV_NAME !== 'production' && (list.length === 0 || email === 'dev')) return true;
  return !!email && list.includes(email.toLowerCase());
}

export const superDenied = (c: Context<AppEnv>) => errorJson(c, 403, SUPER_ONLY_TEXT);

/** Việc phá hủy: phương thức và đường (sau /v1). Thêm route phá hủy mới thì thêm vào đây. */
const DESTRUCTIVE: ReadonlyArray<readonly [string, RegExp]> = [
  ['POST', /^\/v1\/admin\/players\/[^/]+\/delete\/?$/],
  ['POST', /^\/v1\/admin\/servers\/[^/]+\/wipe\/?$/],
  ['POST', /^\/v1\/admin\/servers\/merge\/?$/],
  ['DELETE', /^\/v1\/admin\/audit\/?$/]
];

export function isDestructive(method: string, path: string): boolean {
  return DESTRUCTIVE.some(([m, re]) => m === method && re.test(path));
}

/** Gắn sau requireAdmin cho /v1/admin/*: việc phá hủy mà người thao tác không có quyền cấp cao thì 403. */
export const requireSuper: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (isDestructive(c.req.method, c.req.path) && !isSuperAdmin(c.env, c.var.adminEmail)) return superDenied(c);
  return next();
};

const originSets = new Map<string, Set<string>>();
function adminOrigins(list: string): Set<string> {
  let set = originSets.get(list);
  if (!set) {
    set = new Set(list.split(',').map(s => s.trim()).filter(Boolean));
    originSets.set(list, set);
  }
  return set;
}

export const adminCors: MiddlewareHandler<AppEnv> = (c, next) =>
  cors({
    origin: origin => (adminOrigins(c.env.ADMIN_ORIGINS ?? '').has(origin) ? origin : null),
    allowHeaders: ['Content-Type', 'X-Admin-Token', 'Cf-Access-Jwt-Assertion'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    credentials: true,
    maxAge: 600
  })(c, next);
