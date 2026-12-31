// Ba provider OAuth tự viết (không dùng socialProviders của better-auth vì luồng game khác: game và API khác origin nên
// không dựa cookie, link và login có quy tắc conflict riêng, kết quả trao qua ticket một lần).
// Google: OpenID Connect, code + PKCE S256 + nonce. Đổi code ở oauth2.googleapis.com/token, kiểm id_token bằng JWKS
//   (iss accounts.google.com, aud GOOGLE_CLIENT_ID, nonce khớp). Cần GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET.
// Apple: Sign in with Apple web, response_mode form_post (callback là POST), scope "name email", nonce. client_secret là
//   JWT ES256 (apple-secret.ts). Kiểm id_token bằng JWKS appleid.apple.com/auth/keys. Tên chỉ có ở lần đầu, trong trường
//   form `user`. Cần APPLE_CLIENT_ID (Services ID), APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY.
// Zalo: Social API OAuth v4 có PKCE (developers.zalo.me, mục User Access Token v4): xin quyền ở oauth.zaloapp.com/v4/permission
//   (app_id, redirect_uri, code_challenge = base64url(SHA-256(code_verifier)) không đệm, state); đổi code bằng POST
//   form-urlencoded tới oauth.zaloapp.com/v4/access_token (header secret_key, thân code, app_id, grant_type,
//   code_verifier); lấy id, tên qua graph.zalo.me/v2.0/me?fields=id,name (header access_token). Lỗi Zalo trả HTTP 200
//   kèm error khác 0. Zalo không cấp email. Cần ZALO_APP_ID và ZALO_APP_SECRET.
import { createLocalJWKSet, jwtVerify } from 'jose';
import type { JSONWebKeySet, JWTPayload } from 'jose';
import type { AuthProvider } from '@nxt/core';
import type { Env } from '../../env';
import { APPLE_ISSUER, appleClientSecret } from './apple-secret';
import { OAuthError } from './errors';
import { oauthFetch, readJson } from './http';

export const PROVIDERS: readonly AuthProvider[] = ['google', 'apple', 'zalo'];

export const isProvider = (v: unknown): v is AuthProvider => typeof v === 'string' && (PROVIDERS as readonly string[]).includes(v);

export const GOOGLE = {
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  jwks: 'https://www.googleapis.com/oauth2/v3/certs',
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
} as const;

export const APPLE = {
  authorize: 'https://appleid.apple.com/auth/authorize',
  token: 'https://appleid.apple.com/auth/token',
  jwks: 'https://appleid.apple.com/auth/keys',
  issuer: APPLE_ISSUER,
} as const;

export const ZALO = {
  authorize: 'https://oauth.zaloapp.com/v4/permission',
  token: 'https://oauth.zaloapp.com/v4/access_token',
  me: 'https://graph.zalo.me/v2.0/me',
} as const;

export type ProviderEnv = Pick<
  Env,
  | 'PUBLIC_API_URL'
  | 'GOOGLE_CLIENT_ID'
  | 'GOOGLE_CLIENT_SECRET'
  | 'APPLE_CLIENT_ID'
  | 'APPLE_TEAM_ID'
  | 'APPLE_KEY_ID'
  | 'APPLE_PRIVATE_KEY'
  | 'ZALO_APP_ID'
  | 'ZALO_APP_SECRET'
>;

const has = (v: string | undefined): boolean => typeof v === 'string' && v.trim() !== '';

/** Provider bật cho luồng web: đủ client id và secret (thiếu một thứ là tắt). */
export function webEnabled(env: ProviderEnv, p: AuthProvider): boolean {
  if (p === 'google') return has(env.GOOGLE_CLIENT_ID) && has(env.GOOGLE_CLIENT_SECRET);
  if (p === 'apple') return has(env.APPLE_CLIENT_ID) && has(env.APPLE_TEAM_ID) && has(env.APPLE_KEY_ID) && has(env.APPLE_PRIVATE_KEY);
  return has(env.ZALO_APP_ID) && has(env.ZALO_APP_SECRET);
}

/** Provider bật cho id token native: chỉ cần client id để kiểm aud. Zalo native chưa làm. */
export function nativeEnabled(env: ProviderEnv, p: AuthProvider): boolean {
  if (p === 'google') return has(env.GOOGLE_CLIENT_ID);
  if (p === 'apple') return has(env.APPLE_CLIENT_ID);
  return false;
}

export function enabledProviders(env: ProviderEnv): AuthProvider[] {
  return PROVIDERS.filter(p => webEnabled(env, p));
}

export function redirectUri(env: Pick<Env, 'PUBLIC_API_URL'>, p: AuthProvider): string {
  return `${(env.PUBLIC_API_URL ?? '').replace(/\/+$/, '')}/v1/auth/oauth/callback/${p}`;
}

/** Danh tính lấy được từ provider. sub là id ổn định của người dùng ở provider đó (account.accountId). */
export interface Identity {
  sub: string;
  email?: string;
  name?: string;
}

export interface AuthorizeParams {
  state: string;
  /** base64url(SHA-256(verifier)). */
  challenge: string;
  nonce: string;
}

export function authorizeUrl(env: ProviderEnv, p: AuthProvider, a: AuthorizeParams): string {
  const redirect = redirectUri(env, p);
  let url: URL;
  if (p === 'google') {
    url = new URL(GOOGLE.authorize);
    url.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: redirect,
      response_type: 'code',
      scope: 'openid email profile',
      state: a.state,
      nonce: a.nonce,
      code_challenge: a.challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
  } else if (p === 'apple') {
    url = new URL(APPLE.authorize);
    url.search = new URLSearchParams({
      client_id: env.APPLE_CLIENT_ID,
      redirect_uri: redirect,
      response_type: 'code',
      response_mode: 'form_post',
      scope: 'name email',
      state: a.state,
      nonce: a.nonce,
    }).toString();
  } else {
    url = new URL(ZALO.authorize);
    url.search = new URLSearchParams({
      app_id: env.ZALO_APP_ID,
      redirect_uri: redirect,
      code_challenge: a.challenge,
      state: a.state,
    }).toString();
  }
  return url.toString();
}

// JWKS (giữ trong isolate 1 giờ, gặp kid lạ thì tải lại một lần)

const JWKS_TTL_MS = 3600_000;
const jwksCache = new Map<string, { set: ReturnType<typeof createLocalJWKSet>; at: number }>();

async function loadJwks(url: string, force: boolean): Promise<ReturnType<typeof createLocalJWKSet>> {
  const hit = jwksCache.get(url);
  if (hit && !force && Date.now() - hit.at < JWKS_TTL_MS) return hit.set;
  const res = await oauthFetch(url);
  const json = res.ok ? await readJson(res) : null;
  if (!json || !Array.isArray(json.keys)) throw new OAuthError('provider_error', 'Không tải được khóa của provider', 502);
  const set = createLocalJWKSet(json as unknown as JSONWebKeySet);
  jwksCache.set(url, { set, at: Date.now() });
  return set;
}

/** Xóa bộ nhớ đệm JWKS (test dùng). */
export function clearJwksCache(): void {
  jwksCache.clear();
}

async function verifyJwt(token: string, jwksUrl: string, issuer: string | readonly string[], audience: string): Promise<JWTPayload> {
  for (const force of [false, true]) {
    const keys = await loadJwks(jwksUrl, force);
    try {
      const { payload } = await jwtVerify(token, keys, { issuer: issuer as string | string[], audience, clockTolerance: 60 });
      return payload;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'ERR_JWKS_NO_MATCHING_KEY' && !force) continue;
      throw new OAuthError('bad_id_token', 'id token không hợp lệ');
    }
  }
  throw new OAuthError('bad_id_token', 'id token không hợp lệ');
}

async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * nonce: luồng web so bằng nguyên văn. Native cho phép claim là SHA-256 hex của nonce thô (cách plugin
 * Sign in with Apple trên iOS hay dùng); không gửi nonce thì bỏ qua (chỉ cho native).
 */
async function checkNonce(payload: JWTPayload, nonce: string | undefined, allowHashed: boolean): Promise<void> {
  if (nonce === undefined) return;
  const claim = typeof payload.nonce === 'string' ? payload.nonce : '';
  if (claim === nonce) return;
  if (allowHashed && claim === (await sha256Hex(nonce))) return;
  throw new OAuthError('bad_id_token', 'nonce không khớp');
}

const str = (v: unknown, max = 200): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

function identityFromClaims(payload: JWTPayload): Identity {
  const sub = str(payload.sub, 255);
  if (!sub) throw new OAuthError('bad_id_token', 'id token thiếu sub');
  return { sub, email: str(payload.email), name: str(payload.name) };
}

export async function verifyGoogleIdToken(env: ProviderEnv, idToken: string, nonce: string | undefined, native = false): Promise<Identity> {
  const payload = await verifyJwt(idToken, GOOGLE.jwks, GOOGLE.issuers, env.GOOGLE_CLIENT_ID);
  await checkNonce(payload, nonce, native);
  return identityFromClaims(payload);
}

export async function verifyAppleIdToken(env: ProviderEnv, idToken: string, nonce: string | undefined, native = false): Promise<Identity> {
  const payload = await verifyJwt(idToken, APPLE.jwks, APPLE.issuer, env.APPLE_CLIENT_ID);
  await checkNonce(payload, nonce, native);
  return identityFromClaims(payload);
}

// Đổi code

export interface ExchangeInput {
  code: string;
  verifier: string;
  nonce: string;
  /** Apple: trường form `user` (JSON, chỉ có ở lần đầu người dùng cho phép). */
  appleUser?: string;
}

function form(body: Record<string, string>): URLSearchParams {
  return new URLSearchParams(body);
}

async function postForm(url: string, body: URLSearchParams, headers: Record<string, string> = {}): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await oauthFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', ...headers },
      body: body.toString(),
    });
  } catch {
    throw new OAuthError('provider_error', 'Không gọi được provider', 502);
  }
  const json = await readJson(res);
  if (!res.ok || !json) throw new OAuthError('token_failed', 'Provider từ chối mã đăng nhập');
  return json;
}

function appleUserName(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = JSON.parse(raw) as { name?: { firstName?: unknown; lastName?: unknown } };
    const parts = [str(u?.name?.firstName, 80), str(u?.name?.lastName, 80)].filter(Boolean);
    return parts.length ? parts.join(' ') : undefined;
  } catch {
    return undefined;
  }
}

export async function exchangeCode(env: ProviderEnv, p: AuthProvider, input: ExchangeInput): Promise<Identity> {
  const redirect = redirectUri(env, p);
  if (p === 'google') {
    const json = await postForm(
      GOOGLE.token,
      form({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET ?? '',
        code: input.code,
        code_verifier: input.verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirect,
      }),
    );
    const idToken = str(json.id_token, 8192);
    if (!idToken) throw new OAuthError('token_failed', 'Google không trả id token');
    return verifyGoogleIdToken(env, idToken, input.nonce);
  }
  if (p === 'apple') {
    const json = await postForm(
      APPLE.token,
      form({
        client_id: env.APPLE_CLIENT_ID,
        client_secret: await appleClientSecret(env),
        code: input.code,
        grant_type: 'authorization_code',
        redirect_uri: redirect,
      }),
    );
    const idToken = str(json.id_token, 8192);
    if (!idToken) throw new OAuthError('token_failed', 'Apple không trả id token');
    const id = await verifyAppleIdToken(env, idToken, input.nonce);
    return { ...id, name: id.name ?? appleUserName(input.appleUser) };
  }
  // Zalo
  const json = await postForm(
    ZALO.token,
    form({ code: input.code, app_id: env.ZALO_APP_ID, grant_type: 'authorization_code', code_verifier: input.verifier }),
    { secret_key: env.ZALO_APP_SECRET ?? '' },
  );
  const accessToken = str(json.access_token, 4096);
  if (!accessToken) throw new OAuthError('token_failed', 'Zalo từ chối mã đăng nhập');
  return zaloProfile(accessToken);
}

async function zaloProfile(accessToken: string): Promise<Identity> {
  let res: Response;
  try {
    res = await oauthFetch(`${ZALO.me}?fields=id,name`, { headers: { access_token: accessToken, accept: 'application/json' } });
  } catch {
    throw new OAuthError('provider_error', 'Không gọi được Zalo', 502);
  }
  const json = await readJson(res);
  const errCode = json ? Number(json.error ?? 0) : -1;
  const id = json ? (typeof json.id === 'number' ? String(json.id) : str(json.id, 64)) : undefined;
  if (!res.ok || errCode !== 0 || !id) throw new OAuthError('userinfo_failed', 'Không lấy được thông tin Zalo');
  return { sub: id, name: str(json?.name) };
}
