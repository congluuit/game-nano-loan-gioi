// Instance better-auth trên D1. better-auth 1.7 nhận thẳng binding D1 (Kysely D1 dialect có sẵn), không cần Drizzle.
// Binding chỉ có trong request nên instance dựng theo env; giữ lại trong isolate khi gặp đúng binding DB đó
// để không dựng lại mỗi request (cách thường gặp là createAuth(env) mỗi request, ở đây thêm bộ nhớ đệm).
import { betterAuth } from 'better-auth';
import type { BetterAuthOptions } from 'better-auth';
import { bearer } from 'better-auth/plugins/bearer';
import type { Env } from '../env';
import { guestDevice } from './guest-plugin';

/** Phiên sống 30 ngày, chỉ gia hạn qua POST /v1/auth/refresh. */
export const SESSION_DAYS = 30;
export const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

/** Chỉ dùng khi ENV_NAME là dev và chưa đặt AUTH_SECRET trong .dev.vars. */
const DEV_SECRET = 'nxt-dev-secret-chi-dung-cho-wrangler-dev-local-0001';

export function authOptions(env: Pick<Env, 'DB' | 'ENV_NAME' | 'AUTH_SECRET' | 'ALLOWED_ORIGINS'>) {
  const secret = env.AUTH_SECRET || (env.ENV_NAME === 'dev' ? DEV_SECRET : '');
  if (!secret) throw new Error('Thiếu AUTH_SECRET (wrangler secret put AUTH_SECRET)');
  return {
    appName: 'NANO Loạn Giới',
    basePath: '/v1/auth',
    secret,
    database: env.DB,
    trustedOrigins: (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean),
    telemetry: { enabled: false },
    emailAndPassword: { enabled: false },
    session: {
      expiresIn: SESSION_SECONDS,
      // Không tự gia hạn khi đọc phiên: đường /cmd chỉ đọc D1, expiresAt client giữ luôn đúng.
      disableSessionRefresh: true,
    },
    // Mặc định better-auth đọc x-forwarded-for; chỉ CF-Connecting-IP là chắc chắn có, thiếu thì session.ipAddress rỗng.
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    plugins: [bearer(), guestDevice()],
  } satisfies BetterAuthOptions;
}

function createAuth(env: Env) {
  return betterAuth(authOptions(env));
}

export type Auth = ReturnType<typeof createAuth>;

let cached: { db: D1Database; secret: string; auth: Auth } | null = null;

export function getAuth(env: Env): Auth {
  if (cached && cached.db === env.DB && cached.secret === env.AUTH_SECRET) return cached.auth;
  const auth = createAuth(env);
  cached = { db: env.DB, secret: env.AUTH_SECRET, auth };
  return auth;
}
