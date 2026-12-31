// client_secret của Sign in with Apple: JWT ES256 ký bằng khóa .p8 (APPLE_PRIVATE_KEY, PKCS#8 PEM) tải ở Apple Developer.
// Header { alg: ES256, kid: APPLE_KEY_ID }, payload { iss: APPLE_TEAM_ID, sub: APPLE_CLIENT_ID (Services ID), aud:
// https://appleid.apple.com, iat, exp }. Apple cho exp tối đa 6 tháng; ở đây ký 30 ngày và giữ trong isolate tới khi
// còn dưới 1 ngày thì ký lại.
import { importPKCS8, SignJWT } from 'jose';
import type { Env } from '../../env';

export const APPLE_ISSUER = 'https://appleid.apple.com';
const LIFETIME_S = 30 * 24 * 3600;
const RENEW_BEFORE_S = 24 * 3600;

type AppleEnv = Pick<Env, 'APPLE_CLIENT_ID' | 'APPLE_TEAM_ID' | 'APPLE_KEY_ID' | 'APPLE_PRIVATE_KEY'>;

let cached: { cacheKey: string; jwt: string; exp: number } | null = null;

/** Secret đặt bằng wrangler secret put thường mất xuống dòng: nhận cả PEM một dòng hoặc \n viết tay. */
export function normalizePem(raw: string): string {
  const text = raw.replace(/\\n/g, '\n').trim();
  const body = text
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '');
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join('\n')}\n-----END PRIVATE KEY-----`;
}

export async function appleClientSecret(env: AppleEnv, nowS = Math.floor(Date.now() / 1000)): Promise<string> {
  const cacheKey = `${env.APPLE_TEAM_ID}|${env.APPLE_CLIENT_ID}|${env.APPLE_KEY_ID}|${env.APPLE_PRIVATE_KEY?.length ?? 0}`;
  if (cached && cached.cacheKey === cacheKey && cached.exp - nowS > RENEW_BEFORE_S) return cached.jwt;
  const key = await importPKCS8(normalizePem(env.APPLE_PRIVATE_KEY ?? ''), 'ES256');
  const exp = nowS + LIFETIME_S;
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: env.APPLE_KEY_ID })
    .setIssuer(env.APPLE_TEAM_ID)
    .setSubject(env.APPLE_CLIENT_ID)
    .setAudience(APPLE_ISSUER)
    .setIssuedAt(nowS)
    .setExpirationTime(exp)
    .sign(key);
  cached = { cacheKey, jwt, exp };
  return jwt;
}
