// Kiểm JWT của Cloudflare Access. Access đặt trước /v1/admin/* gửi header Cf-Access-Jwt-Assertion (và cookie
// CF_Authorization); chữ ký RS256 bằng khóa công khai ở https://<team>/cdn-cgi/access/certs, iss là https://<team>, aud là AUD
// của ứng dụng Access. Tài liệu: developers.cloudflare.com/cloudflare-one/identity/authorization-cookie/validating-json/.
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { JWTVerifyGetKey } from 'jose';

/** Bộ khóa theo issuer, giữ trong isolate (jose tự cache và tải lại khi gặp kid lạ). */
const keySets = new Map<string, JWTVerifyGetKey>();
/** Test đặt bộ khóa giả (createLocalJWKSet) thay cho tải từ mạng. */
let keyResolver: ((issuer: string) => JWTVerifyGetKey) | null = null;

export function setAccessKeyResolver(fn: ((issuer: string) => JWTVerifyGetKey) | null): void {
  keyResolver = fn;
  keySets.clear();
}

/** "ten-team.cloudflareaccess.com", "https://ten-team.cloudflareaccess.com/" đều thành https://ten-team.cloudflareaccess.com. */
export function accessIssuer(teamDomain: string): string {
  return `https://${teamDomain.trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
}

function keysFor(issuer: string): JWTVerifyGetKey {
  if (keyResolver) return keyResolver(issuer);
  let set = keySets.get(issuer);
  if (!set) {
    set = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`), { cooldownDuration: 60_000, cacheMaxAge: 3_600_000 });
    keySets.set(issuer, set);
  }
  return set;
}

/** ACCESS_AUD có thể ghi nhiều AUD ngăn bằng dấu phẩy (nhiều ứng dụng Access cùng gọi API). */
export const accessAudiences = (aud: string): string[] => aud.split(',').map(s => s.trim()).filter(Boolean);

/**
 * Kiểm token, trả danh tính admin: email của người dùng, hoặc `service:<common_name>` với service token của Access.
 * Sai chữ ký, sai iss, sai aud, hết hạn hay thiếu danh tính đều ném lỗi.
 */
export async function verifyAccessJwt(token: string, teamDomain: string, aud: string): Promise<{ email: string }> {
  const issuer = accessIssuer(teamDomain);
  const audience = accessAudiences(aud);
  if (!teamDomain.trim() || audience.length === 0) throw new Error('Access chưa cấu hình');
  const { payload } = await jwtVerify(token, keysFor(issuer), { issuer, audience, algorithms: ['RS256'], clockTolerance: 30 });
  const email = typeof payload['email'] === 'string' && payload['email']
    ? payload['email']
    : typeof payload['common_name'] === 'string' && payload['common_name'] ? `service:${payload['common_name']}` : '';
  if (!email) throw new Error('JWT thiếu email');
  return { email };
}

/** So chuỗi không lộ thời gian theo vị trí ký tự khác (token dev). */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
