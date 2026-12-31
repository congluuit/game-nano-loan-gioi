// OAuth Google, Apple, Zalo chạy trong workerd thật qua createTestHarness với D1 cục bộ và provider giả
// (test/oauth-worker.ts). Đi đủ luồng như trình duyệt: start -> mở url -> provider gọi callback -> finish bằng ticket.
import { generateKeyPairSync } from 'node:crypto';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { AuthFinishResponse } from '@nxt/core';
import type { Env } from '../src/env';
import { createDeviceKey, signGuest } from '../src/auth/device';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'http://api.test';
const GAME = 'http://game.test';
let server: TestHarness;

const appleKey = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

async function db(): Promise<D1Database> {
  return (await server.getWorker<Env>().getEnv()).DB;
}

async function migrate(): Promise<void> {
  const dir = join(ROOT, 'migrations');
  const d1 = await db();
  for (const f of (await readdir(dir)).filter(n => n.endsWith('.sql')).sort()) {
    const text = (await readFile(join(dir, f), 'utf8')).replace(/^--.*$/gm, '');
    const stmts = text.split(/;\s*(?:\n|$)/).map(s => s.trim()).filter(Boolean);
    if (stmts.length) await d1.batch(stmts.map((s: string) => d1.prepare(s)));
  }
}

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [
      {
        config: {
          name: 'nxt-oauth-test',
          main: './test/oauth-worker.ts',
          compatibility_date: '2026-10-01',
          compatibility_flags: ['nodejs_compat'],
          vars: {
            ENV_NAME: 'dev',
            AUTH_SECRET: 'nxt-oauth-test-secret-0123456789abcdef',
            ALLOWED_ORIGINS: `${GAME},http://localhost:5293`,
            PUBLIC_API_URL: API,
            GOOGLE_CLIENT_ID: 'google-client',
            GOOGLE_CLIENT_SECRET: 'google-secret',
            APPLE_CLIENT_ID: 'com.example.nxt.web',
            APPLE_TEAM_ID: 'TEAM123',
            APPLE_KEY_ID: 'APPLEKEY1',
            // Như khi dán qua wrangler secret put: một dòng, xuống dòng viết \n.
            APPLE_PRIVATE_KEY: appleKey.replace(/\n/g, '\\n'),
            ZALO_APP_ID: 'zalo-app',
            ZALO_APP_SECRET: 'zalo-secret',
          },
          d1_databases: [{ binding: 'DB', database_name: 'nxt-oauth-test', database_id: 'nxt-oauth-test' }],
        },
      },
    ],
  });
  await server.listen();
  await migrate();
}, 60_000);

afterAll(async () => {
  await server?.close();
});

// Tiện ích

type Json = Record<string, any>;

async function call(method: string, path: string, opts: { body?: unknown; token?: string; env?: Json; form?: Record<string, string> } = {}) {
  const headers: Record<string, string> = {};
  let body: string | undefined;
  if (opts.form) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(opts.form).toString();
  } else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.env) headers['x-test-env'] = JSON.stringify(opts.env);
  const res = await server.fetch(`${API}${path}`, { method, headers, body, redirect: 'manual' });
  const text = await res.text();
  let json: Json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: res.status, json, location: res.headers.get('location') };
}

async function guest(): Promise<{ token: string; playerId: string }> {
  const dev = await createDeviceKey();
  const ts = Date.now();
  const r = await call('POST', '/v1/auth/guest', {
    body: { deviceId: dev.deviceId, publicKey: dev.publicKey, ts, sig: await signGuest(dev.keyPair.privateKey, dev.deviceId, ts) },
  });
  expect(r.status).toBe(200);
  return { token: r.json.token, playerId: r.json.playerId };
}

const b64url = (s: string) => Buffer.from(s).toString('base64url');

interface Who {
  sub: string;
  email?: string;
  name?: string;
}

/** start -> đọc url provider -> dựng code giả mang danh tính, nonce, challenge từ url (như provider thật làm). */
async function start(provider: 'google' | 'apple' | 'zalo', mode: 'link' | 'login', token?: string, returnTo = `${GAME}/play?x=1`) {
  const r = await call('POST', '/v1/auth/oauth/start', { body: { provider, mode, returnTo }, token });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  const url = new URL(r.json.url);
  const q = url.searchParams;
  return { url, state: q.get('state')!, nonce: q.get('nonce') ?? undefined, challenge: q.get('code_challenge') ?? undefined };
}

function codeFor(s: { nonce?: string; challenge?: string }, who: Who, extra: Json = {}): string {
  return b64url(JSON.stringify({ ...who, nonce: s.nonce, challenge: s.challenge, ...extra }));
}

async function callback(provider: 'google' | 'apple' | 'zalo', params: Record<string, string>) {
  if (provider === 'apple') return call('POST', `/v1/auth/oauth/callback/apple`, { form: params });
  return call('GET', `/v1/auth/oauth/callback/${provider}?${new URLSearchParams(params)}`);
}

function ticketOf(location: string | null): string {
  const u = new URL(location ?? '');
  expect(u.origin).toBe(GAME);
  expect(u.searchParams.get('oauth_error')).toBeNull();
  return u.searchParams.get('oauth')!;
}

function errorOf(location: string | null): string | null {
  return new URL(location ?? '').searchParams.get('oauth_error');
}

/** Đi trọn luồng web, trả kết quả finish. */
async function flow(provider: 'google' | 'apple' | 'zalo', mode: 'link' | 'login', who: Who, token?: string, finishToken = token) {
  const s = await start(provider, mode, token);
  const cb = await callback(provider, { code: codeFor(s, who), state: s.state });
  expect([302, 303]).toContain(cb.status);
  const ticket = ticketOf(cb.location);
  const fin = await call('POST', '/v1/auth/oauth/finish', { body: { ticket }, token: finishToken });
  expect(fin.status, JSON.stringify(fin.json)).toBe(200);
  return { ticket, res: fin.json as AuthFinishResponse };
}

async function whoami(token: string) {
  const res = await server.fetch(`${API}/v1/whoami`, { headers: { authorization: `Bearer ${token}` } });
  return { status: res.status, json: (await res.json()) as Json };
}

async function isGuest(playerId: string): Promise<number> {
  const row = await (await db()).prepare('select "isGuest" from "user" where "id" = ?').bind(playerId).first<{ isGuest: number }>();
  return Number(row?.isGuest);
}

// Test

describe('danh sách provider và provider tắt', () => {
  it('liệt kê provider đủ cấu hình', async () => {
    const r = await call('GET', '/v1/auth/providers');
    expect(r.json.providers).toEqual(['google', 'apple', 'zalo']);
  });

  it('thiếu secret hoặc client id thì provider tắt, start trả provider_disabled', async () => {
    const env = { GOOGLE_CLIENT_SECRET: '', ZALO_APP_ID: '', APPLE_PRIVATE_KEY: '' };
    const r = await call('GET', '/v1/auth/providers', { env });
    expect(r.json.providers).toEqual([]);
    const g = await guest();
    const s = await call('POST', '/v1/auth/oauth/start', { body: { provider: 'google', mode: 'link', returnTo: `${GAME}/` }, token: g.token, env });
    expect(s.status).toBe(403);
    expect(s.json.code).toBe('provider_disabled');
  });

  it('provider tắt giữa chừng thì callback quay về game với oauth_error', async () => {
    const g = await guest();
    const s = await start('google', 'link', g.token);
    const cb = await call('GET', `/v1/auth/oauth/callback/google?${new URLSearchParams({ code: codeFor(s, { sub: 'x' }), state: s.state })}`, {
      env: { GOOGLE_CLIENT_SECRET: '' },
    });
    expect(errorOf(cb.location)).toBe('provider_disabled');
  });
});

describe('start', () => {
  it('url Google có state, nonce, PKCE S256 và redirect_uri đúng', async () => {
    const g = await guest();
    const s = await start('google', 'link', g.token);
    expect(s.url.origin + s.url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const q = s.url.searchParams;
    expect(q.get('client_id')).toBe('google-client');
    expect(q.get('redirect_uri')).toBe(`${API}/v1/auth/oauth/callback/google`);
    expect(q.get('code_challenge_method')).toBe('S256');
    expect(q.get('scope')).toBe('openid email profile');
    expect(s.state).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('url Apple dùng form_post, url Zalo v4 có code_challenge', async () => {
    const g = await guest();
    const a = await start('apple', 'link', g.token);
    expect(a.url.origin + a.url.pathname).toBe('https://appleid.apple.com/auth/authorize');
    expect(a.url.searchParams.get('response_mode')).toBe('form_post');
    expect(a.url.searchParams.get('scope')).toBe('name email');
    const z = await start('zalo', 'link', g.token);
    expect(z.url.origin + z.url.pathname).toBe('https://oauth.zaloapp.com/v4/permission');
    expect(z.url.searchParams.get('app_id')).toBe('zalo-app');
    expect(z.url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('returnTo lạ bị từ chối', async () => {
    const g = await guest();
    for (const returnTo of ['https://evil.test/steal', 'javascript:alert(1)', `${GAME}.evil.test/`, 'not a url', 42]) {
      const r = await call('POST', '/v1/auth/oauth/start', { body: { provider: 'google', mode: 'link', returnTo }, token: g.token });
      expect(r.status, String(returnTo)).toBe(400);
      expect(r.json.code).toBe('bad_return');
    }
  });

  it('vỏ native quay về nxt://open/<đường>, ticket nằm trong link đó, finish được', async () => {
    const g = await guest();
    const s = await start('google', 'link', g.token, 'nxt://open/account');
    const cb = await callback('google', { code: codeFor(s, { sub: 'g-native-return', email: 'nat@gmail.test' }), state: s.state });
    expect(cb.status).toBe(302);
    const back = new URL(cb.location ?? '');
    expect(`${back.protocol}//${back.host}${back.pathname}`).toBe('nxt://open/account');
    const ticket = back.searchParams.get('oauth')!;
    expect(ticket).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    const fin = await call('POST', '/v1/auth/oauth/finish', { body: { ticket }, token: g.token });
    expect(fin.status).toBe(200);
    expect(fin.json.playerId).toBe(g.playerId);
    for (const returnTo of ['nxt://evil/account', 'nxt:open/account', 'nxt://u@open/a', 'nxt:///open/a', 'nxtx://open/a']) {
      const r = await call('POST', '/v1/auth/oauth/start', { body: { provider: 'google', mode: 'link', returnTo }, token: g.token });
      expect(r.json.code, returnTo).toBe('bad_return');
    }
  });

  it('link cần Bearer, thân sai trả bad_request', async () => {
    const r = await call('POST', '/v1/auth/oauth/start', { body: { provider: 'google', mode: 'link', returnTo: `${GAME}/` } });
    expect(r.status).toBe(401);
    expect(r.json.code).toBe('unauthorized');
    const bad = await call('POST', '/v1/auth/oauth/start', { body: { provider: 'facebook', mode: 'link', returnTo: `${GAME}/` } });
    expect(bad.json.code).toBe('bad_request');
  });
});

describe('link và login Google', () => {
  it('link giữ nguyên playerId và phiên, ticket chỉ dùng một lần; login ở máy khác chuyển sang tài khoản đó', async () => {
    const a = await guest();
    const { ticket, res } = await flow('google', 'link', { sub: 'g-100', email: 'an@gmail.test', name: 'An' }, a.token);
    expect(res.playerId).toBe(a.playerId);
    expect(res.switched).toBe(false);
    expect(res.token).toBe(a.token);
    expect(res.conflict).toBeUndefined();
    expect(res.providers).toEqual([{ provider: 'google', email: 'an@gmail.test', name: 'An', linkedAt: expect.any(Number) }]);
    expect(await isGuest(a.playerId)).toBe(0);

    const again = await call('POST', '/v1/auth/oauth/finish', { body: { ticket }, token: a.token });
    expect(again.status).toBe(400);
    expect(again.json.code).toBe('bad_ticket');

    // Thiết bị mới, khách mới, đăng nhập bằng cùng tài khoản Google.
    const b = await guest();
    const login = await flow('google', 'login', { sub: 'g-100', name: 'An Nguyen' }, b.token);
    expect(login.res.playerId).toBe(a.playerId);
    expect(login.res.switched).toBe(true);
    expect(login.res.token).not.toBe(b.token);
    expect(login.res.providers[0]).toMatchObject({ provider: 'google', email: 'an@gmail.test', name: 'An Nguyen' });
    expect((await whoami(login.res.token)).json.playerId).toBe(a.playerId);
  });

  it('login bằng tài khoản chưa gắn: gắn vào khách đang chơi, không có phiên thì tạo tài khoản mới', async () => {
    const c = await guest();
    const r1 = await flow('google', 'login', { sub: 'g-200' }, c.token);
    expect(r1.res.playerId).toBe(c.playerId);
    expect(r1.res.switched).toBe(false);

    const r2 = await flow('google', 'login', { sub: 'g-201' });
    expect(r2.res.switched).toBe(true);
    expect(r2.res.playerId).not.toBe(c.playerId);
    expect(await isGuest(r2.res.playerId)).toBe(0);
    expect((await whoami(r2.res.token)).json.playerId).toBe(r2.res.playerId);
  });

  it('link tài khoản Google đã gắn với người khác: trả conflict, không gắn; switch true thì đổi sang', async () => {
    const owner = await guest();
    await flow('google', 'link', { sub: 'g-300' }, owner.token);
    const d = await guest();
    const s = await start('google', 'link', d.token);
    const cb = await callback('google', { code: codeFor(s, { sub: 'g-300' }), state: s.state });
    const ticket = ticketOf(cb.location);

    const fin = await call('POST', '/v1/auth/oauth/finish', { body: { ticket }, token: d.token });
    const res = fin.json as AuthFinishResponse;
    expect(res.playerId).toBe(d.playerId);
    expect(res.token).toBe(d.token);
    expect(res.switched).toBe(false);
    expect(res.providers).toEqual([]);
    expect(res.conflict).toEqual({ playerId: owner.playerId, name: '', stage: 0 });
    expect(await isGuest(d.playerId)).toBe(1);

    const sw = await call('POST', '/v1/auth/oauth/finish', { body: { ticket, switch: true }, token: d.token });
    expect(sw.json.playerId).toBe(owner.playerId);
    expect(sw.json.switched).toBe(true);
    expect(sw.json.conflict).toBeUndefined();
    const used = await call('POST', '/v1/auth/oauth/finish', { body: { ticket, switch: true } });
    expect(used.json.code).toBe('bad_ticket');
  });

  it('ticket gắn với phiên lúc start: phiên khác hay không phiên đều bị từ chối, ticket vẫn còn cho chủ', async () => {
    const owner = await guest();
    const other = await guest();
    const s = await start('google', 'login', owner.token);
    const cb = await callback('google', { code: codeFor(s, { sub: 'g-500' }), state: s.state });
    const ticket = ticketOf(cb.location);

    const stolen = await call('POST', '/v1/auth/oauth/finish', { body: { ticket }, token: other.token });
    expect(stolen.status).toBe(401);
    expect(stolen.json.code).toBe('unauthorized');
    const anon = await call('POST', '/v1/auth/oauth/finish', { body: { ticket, switch: true } });
    expect(anon.status).toBe(401);

    const fin = await call('POST', '/v1/auth/oauth/finish', { body: { ticket }, token: owner.token });
    expect(fin.status).toBe(200);
    expect(fin.json.playerId).toBe(owner.playerId);
  });

  it('link Google thứ hai vào tài khoản đã có Google: provider_taken', async () => {
    const e = await guest();
    await flow('google', 'link', { sub: 'g-400' }, e.token);
    const s = await start('google', 'link', e.token);
    const cb = await callback('google', { code: codeFor(s, { sub: 'g-401' }), state: s.state });
    expect(errorOf(cb.location)).toBe('provider_taken');
  });
});

describe('callback lỗi', () => {
  it('state lạ, state dùng lại, state của provider khác đều bad_state', async () => {
    const unknown = await callback('google', { code: 'x', state: 'A'.repeat(43) });
    expect(unknown.status).toBe(400);
    expect(unknown.json.code).toBe('bad_state');

    const g = await guest();
    const s = await start('google', 'link', g.token);
    const ok = await callback('google', { code: codeFor(s, { sub: 'g-500' }), state: s.state });
    expect(ok.status).toBe(302);
    const replay = await callback('google', { code: codeFor(s, { sub: 'g-500' }), state: s.state });
    expect(replay.json.code).toBe('bad_state');

    const z = await start('zalo', 'link', g.token);
    const cross = await callback('google', { code: codeFor(z, { sub: 'g-501' }), state: z.state });
    expect(cross.json.code).toBe('bad_state');
  });

  it('state quá hạn bị từ chối', async () => {
    const g = await guest();
    const s = await start('google', 'link', g.token);
    await (await db())
      .prepare('update "verification" set "expiresAt" = ? where "identifier" = ?')
      .bind(new Date(Date.now() - 1000).toISOString(), `nxt-oauth-state:${s.state}`)
      .run();
    const cb = await callback('google', { code: codeFor(s, { sub: 'g-600' }), state: s.state });
    expect(cb.json.code).toBe('bad_state');
  });

  it('người dùng hủy, nonce sai, PKCE sai, aud sai đều quay về game với mã lỗi và không gắn', async () => {
    const g = await guest();
    const s1 = await start('google', 'link', g.token);
    expect(errorOf((await callback('google', { error: 'access_denied', state: s1.state })).location)).toBe('denied');

    const s2 = await start('google', 'link', g.token);
    expect(errorOf((await callback('google', { code: codeFor(s2, { sub: 'g-700' }, { nonce: 'khac' }), state: s2.state })).location)).toBe('bad_id_token');

    const s3 = await start('google', 'link', g.token);
    expect(errorOf((await callback('google', { code: codeFor(s3, { sub: 'g-700' }, { challenge: 'sai' }), state: s3.state })).location)).toBe('token_failed');

    const s4 = await start('google', 'link', g.token);
    expect(errorOf((await callback('google', { code: codeFor(s4, { sub: 'g-700' }, { aud: 'client-khac' }), state: s4.state })).location)).toBe('bad_id_token');

    const s5 = await start('google', 'link', g.token, `${GAME}/play?oauth=cu&keep=1#hash`);
    const loc = new URL((await callback('google', { error: 'access_denied', state: s5.state })).location!);
    expect(loc.searchParams.get('keep')).toBe('1');
    expect(loc.searchParams.get('oauth')).toBeNull();
    expect(loc.hash).toBe('');

    const acc = await (await db()).prepare('select count(*) as n from "account" where "userId" = ?').bind(g.playerId).first<{ n: number }>();
    expect(Number(acc?.n)).toBe(0);
  });
});

describe('Apple và Zalo', () => {
  it('Apple form_post: client secret ES256, tên lấy từ trường user, trả 303', async () => {
    const g = await guest();
    const s = await start('apple', 'link', g.token);
    const user = JSON.stringify({ name: { firstName: 'Binh', lastName: 'Tran' }, email: 'b@privaterelay.appleid.test' });
    const cb = await callback('apple', { code: codeFor(s, { sub: 'apple-001.abc', email: 'b@privaterelay.appleid.test' }), state: s.state, user });
    expect(cb.status).toBe(303);
    const fin = await call('POST', '/v1/auth/oauth/finish', { body: { ticket: ticketOf(cb.location) }, token: g.token });
    expect(fin.json.playerId).toBe(g.playerId);
    expect(fin.json.providers).toEqual([{ provider: 'apple', email: 'b@privaterelay.appleid.test', name: 'Binh Tran', linkedAt: expect.any(Number) }]);

    const s2 = await start('apple', 'link', g.token);
    const bad = await callback('apple', { code: codeFor(s2, { sub: 'apple-002' }, { nonce: 'sai' }), state: s2.state });
    expect(errorOf(bad.location)).toBe('bad_id_token');
  });

  it('Zalo v4: PKCE, secret_key, id và tên qua Graph API', async () => {
    const g = await guest();
    const { res } = await flow('zalo', 'link', { sub: '8848123456789', name: 'Chi Zalo' }, g.token);
    expect(res.playerId).toBe(g.playerId);
    expect(res.providers).toEqual([{ provider: 'zalo', name: 'Chi Zalo', linkedAt: expect.any(Number) }]);

    const s = await start('zalo', 'link', g.token);
    const bad = await callback('zalo', { code: codeFor(s, { sub: '1' }, { challenge: 'sai' }), state: s.state });
    expect(errorOf(bad.location)).toBe('token_failed');

    const calls = (await call('GET', '/test/calls')).json;
    expect(calls['graph.zalo.me/v2.0/me']).toBeGreaterThanOrEqual(1);
  });
});

describe('native id token', () => {
  async function idToken(provider: 'google' | 'apple', sub: string, nonce?: string) {
    return (await call('POST', '/test/idtoken', { body: { provider, sub, nonce } })).json.idToken as string;
  }

  it('Google native login, nonce thô hoặc SHA-256 hex; sai nonce bị từ chối', async () => {
    const owner = await guest();
    await flow('google', 'link', { sub: 'g-native' }, owner.token);
    const g = await guest();
    const r = await call('POST', '/v1/auth/native/google', { body: { idToken: await idToken('google', 'g-native', 'n1'), nonce: 'n1', mode: 'login' }, token: g.token });
    expect(r.json.playerId).toBe(owner.playerId);
    expect(r.json.switched).toBe(true);

    const hashed = createHash('sha256').update('n2').digest('hex');
    const a = await guest();
    const r2 = await call('POST', '/v1/auth/native/apple', { body: { idToken: await idToken('apple', 'apple-native', hashed), nonce: 'n2', mode: 'link' }, token: a.token });
    expect(r2.json.playerId).toBe(a.playerId);
    expect(r2.json.providers[0].provider).toBe('apple');

    const bad = await call('POST', '/v1/auth/native/google', { body: { idToken: await idToken('google', 'g-native', 'n3'), nonce: 'khac', mode: 'login' } });
    expect(bad.json.code).toBe('bad_id_token');
    const zalo = await call('POST', '/v1/auth/native/zalo', { body: { idToken: 'x'.repeat(30), mode: 'login' } });
    expect(zalo.json.code).toBe('provider_disabled');
  });
});

describe('unlink và logout', () => {
  it('gỡ được khi còn thiết bị khách, isGuest về 1', async () => {
    const g = await guest();
    await flow('google', 'link', { sub: 'g-800' }, g.token);
    await flow('zalo', 'link', { sub: 'z-800' }, g.token);
    const r1 = await call('POST', '/v1/auth/unlink', { body: { provider: 'google' }, token: g.token });
    expect(r1.json.providers.map((p: Json) => p.provider)).toEqual(['zalo']);
    const r2 = await call('POST', '/v1/auth/unlink', { body: { provider: 'zalo' }, token: g.token });
    expect(r2.json.providers).toEqual([]);
    expect(await isGuest(g.playerId)).toBe(1);
    const again = await call('POST', '/v1/auth/unlink', { body: { provider: 'zalo' }, token: g.token });
    expect(again.status).toBe(404);
    expect(again.json.code).toBe('not_linked');
    // Gỡ xong thì tài khoản Google đó gắn được vào người khác.
    const other = await guest();
    expect((await flow('google', 'link', { sub: 'g-800' }, other.token)).res.conflict).toBeUndefined();
  });

  it('không cho gỡ provider cuối của tài khoản không có thiết bị khách', async () => {
    const { res } = await flow('zalo', 'login', { sub: 'z-900' });
    const t = res.token;
    const blocked = await call('POST', '/v1/auth/unlink', { body: { provider: 'zalo' }, token: t });
    expect(blocked.status).toBe(409);
    expect(blocked.json.code).toBe('last_login');
    await flow('google', 'link', { sub: 'g-900' }, t);
    const ok = await call('POST', '/v1/auth/unlink', { body: { provider: 'zalo' }, token: t });
    expect(ok.json.providers.map((p: Json) => p.provider)).toEqual(['google']);
    expect((await call('POST', '/v1/auth/unlink', { body: { provider: 'google' } })).status).toBe(401);
  });

  it('logout hủy phiên', async () => {
    const g = await guest();
    expect((await whoami(g.token)).status).toBe(200);
    const r = await call('POST', '/v1/auth/logout', { token: g.token });
    expect(r.json).toEqual({ ok: true });
    expect((await whoami(g.token)).status).toBe(401);
    expect((await call('POST', '/v1/auth/logout')).status).toBe(401);
  });
});
