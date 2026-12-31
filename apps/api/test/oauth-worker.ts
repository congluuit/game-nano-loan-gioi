// Worker cho oauth.test.ts: route /v1/auth (khách và OAuth) cùng provider giả thay cho Google, Apple, Zalo.
// Provider giả nhận "code" là base64url(JSON) do test tự dựng: { sub, email?, name?, nonce?, challenge? }. Endpoint token
// kiểm PKCE (SHA-256 của code_verifier phải bằng challenge), client secret, rồi ký id token RS256 bằng khóa sinh lúc chạy,
// JWKS phục vụ khóa công khai tương ứng. Zalo giả trả access_token mang danh tính, Graph /me đọc lại từ header access_token.
// Header X-Test-Env: JSON đè biến env cho một yêu cầu (thử provider tắt mà không cần worker thứ hai).
import { Hono } from 'hono';
import { decodeJwt, decodeProtectedHeader, exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { CryptoKey as JoseKey, JWK } from 'jose';
import type { AppEnv, Env } from '../src/env';
import { authRoutes, requireSession } from '../src/auth';
import { setOAuthFetch } from '../src/auth/oauth/http';
import { base64urlDecode, base64urlEncode } from '../src/auth/device';

let keys: { priv: JoseKey; jwk: JWK } | null = null;
async function signer() {
  if (!keys) {
    const kp = await generateKeyPair('RS256');
    keys = { priv: kp.privateKey, jwk: { ...(await exportJWK(kp.publicKey)), kid: 'fake-1', alg: 'RS256', use: 'sig' } };
  }
  return keys;
}

/** Số lần gọi từng endpoint giả (test đọc qua /test/calls). */
const calls: Record<string, number> = {};
const hit = (k: string) => (calls[k] = (calls[k] ?? 0) + 1);

interface FakeCode {
  sub: string;
  email?: string;
  name?: string;
  nonce?: string;
  challenge?: string;
  /** Ký id token với aud, iss khác để thử kiểm sai. */
  aud?: string;
  iss?: string;
}

function decodeCode(code: string): FakeCode | null {
  try {
    return JSON.parse(new TextDecoder().decode(base64urlDecode(code))) as FakeCode;
  } catch {
    return null;
  }
}

async function pkceOk(verifier: string | null, challenge: string | undefined): Promise<boolean> {
  if (!verifier || !challenge) return false;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64urlEncode(d) === challenge;
}

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });

async function idToken(c: FakeCode, iss: string, aud: string): Promise<string> {
  const { priv } = await signer();
  const claims: Record<string, unknown> = { email: c.email, name: c.name };
  if (c.nonce !== undefined) claims.nonce = c.nonce;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'fake-1' })
    .setIssuer(c.iss ?? iss)
    .setAudience(c.aud ?? aud)
    .setSubject(c.sub)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(priv);
}

async function fakeFetch(input: string, init?: RequestInit): Promise<Response> {
  const url = new URL(input);
  const form = typeof init?.body === 'string' ? new URLSearchParams(init.body) : new URLSearchParams();
  const headers = new Headers(init?.headers);
  const key = `${url.host}${url.pathname}`;
  hit(key);
  switch (key) {
    case 'www.googleapis.com/oauth2/v3/certs':
    case 'appleid.apple.com/auth/keys':
      return json({ keys: [(await signer()).jwk] });
    case 'oauth2.googleapis.com/token': {
      const code = decodeCode(form.get('code') ?? '');
      if (!code || form.get('client_secret') !== 'google-secret' || !form.get('redirect_uri')?.endsWith('/v1/auth/oauth/callback/google')) {
        return json({ error: 'invalid_grant' }, 400);
      }
      if (!(await pkceOk(form.get('code_verifier'), code.challenge))) return json({ error: 'invalid_grant', error_description: 'pkce' }, 400);
      return json({ access_token: 'g-at', id_token: await idToken(code, 'https://accounts.google.com', form.get('client_id') ?? '') });
    }
    case 'appleid.apple.com/auth/token': {
      const code = decodeCode(form.get('code') ?? '');
      const secret = form.get('client_secret') ?? '';
      let ok = false;
      try {
        const h = decodeProtectedHeader(secret);
        const p = decodeJwt(secret);
        ok = h.alg === 'ES256' && h.kid === 'APPLEKEY1' && p.iss === 'TEAM123' && p.sub === form.get('client_id') && p.aud === 'https://appleid.apple.com';
      } catch {
        ok = false;
      }
      if (!code || !ok) return json({ error: 'invalid_client' }, 400);
      return json({ access_token: 'a-at', id_token: await idToken(code, 'https://appleid.apple.com', form.get('client_id') ?? '') });
    }
    case 'oauth.zaloapp.com/v4/access_token': {
      const code = decodeCode(form.get('code') ?? '');
      // Zalo trả HTTP 200 kèm error khác 0 khi sai.
      if (!code || headers.get('secret_key') !== 'zalo-secret' || form.get('app_id') !== 'zalo-app' || form.get('grant_type') !== 'authorization_code') {
        return json({ error: -14002, error_name: 'Invalid code', error_description: 'invalid' });
      }
      if (!(await pkceOk(form.get('code_verifier'), code.challenge))) return json({ error: -5010, error_name: 'Invalid code verifier' });
      return json({ access_token: base64urlEncode(new TextEncoder().encode(JSON.stringify(code))), refresh_token: 'r', expires_in: '3600' });
    }
    case 'graph.zalo.me/v2.0/me': {
      const code = decodeCode(headers.get('access_token') ?? '');
      if (!code) return json({ error: 452, message: 'Session key invalid' });
      return json({ id: code.sub, name: code.name, error: 0, message: 'Success' });
    }
  }
  return json({ error: 'not_found' }, 404);
}

setOAuthFetch(fakeFetch);

const app = new Hono<AppEnv>();
app.use('*', async (c, next) => {
  const over = c.req.header('X-Test-Env');
  if (over) c.env = { ...c.env, ...(JSON.parse(over) as Partial<Env>) };
  await next();
});
app.route('/v1/auth', authRoutes);
app.use('/v1/whoami', requireSession);
app.get('/v1/whoami', c => c.json({ playerId: c.var.playerId }));
app.get('/test/calls', c => c.json(calls));
// id token như SDK native trả (thử /v1/auth/native/:provider).
app.post('/test/idtoken', async c => {
  const b = await c.req.json<FakeCode & { provider: 'google' | 'apple' }>();
  const iss = b.provider === 'google' ? 'https://accounts.google.com' : 'https://appleid.apple.com';
  const aud = b.provider === 'google' ? c.env.GOOGLE_CLIENT_ID : c.env.APPLE_CLIENT_ID;
  return c.json({ idToken: await idToken(b, iss, aud) });
});

export default app;
