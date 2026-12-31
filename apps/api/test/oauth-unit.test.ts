// Phần thuần của OAuth chạy trong Node: client secret Apple, PEM một dòng, provider bật tắt, returnTo.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { importSPKI, jwtVerify } from 'jose';
import { appleClientSecret, normalizePem } from '../src/auth/oauth/apple-secret';
import { enabledProviders, nativeEnabled, redirectUri } from '../src/auth/oauth/providers';
import type { ProviderEnv } from '../src/auth/oauth/providers';
import { checkReturnTo } from '../src/auth/oauth/routes';
import { pkceChallenge } from '../src/auth/oauth/store';

const kp = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const pub = kp.publicKey.export({ type: 'spki', format: 'pem' }).toString();

const full: ProviderEnv = {
  PUBLIC_API_URL: 'https://api.example.test/',
  GOOGLE_CLIENT_ID: 'g',
  GOOGLE_CLIENT_SECRET: 'gs',
  APPLE_CLIENT_ID: 'com.x.web',
  APPLE_TEAM_ID: 'T',
  APPLE_KEY_ID: 'K',
  APPLE_PRIVATE_KEY: pem,
  ZALO_APP_ID: 'z',
  ZALO_APP_SECRET: 'zs',
};

describe('client secret Apple', () => {
  it('JWT ES256 đúng header, claim, chữ ký kiểm được bằng khóa công khai', async () => {
    const now = 1_800_000_000;
    const jwt = await appleClientSecret({ ...full, APPLE_PRIVATE_KEY: pem.replace(/\n/g, '\\n') }, now);
    const { payload, protectedHeader } = await jwtVerify(jwt, await importSPKI(pub, 'ES256'), {
      issuer: 'T',
      audience: 'https://appleid.apple.com',
      currentDate: new Date(now * 1000),
    });
    expect(protectedHeader).toMatchObject({ alg: 'ES256', kid: 'K' });
    expect(payload.sub).toBe('com.x.web');
    expect(payload.exp! - payload.iat!).toBe(30 * 24 * 3600);
  });

  it('normalizePem nhận PEM một dòng, có hoặc không có \\n', () => {
    const oneLine = pem.replace(/\n/g, ' ');
    expect(normalizePem(oneLine)).toBe(normalizePem(pem));
    expect(normalizePem(pem.replace(/\n/g, '\\n')).trim()).toBe(pem.trim());
  });
});

describe('provider bật tắt', () => {
  it('đủ cấu hình là bật, thiếu một thứ là tắt', () => {
    expect(enabledProviders(full)).toEqual(['google', 'apple', 'zalo']);
    expect(enabledProviders({ ...full, GOOGLE_CLIENT_SECRET: undefined, APPLE_KEY_ID: '', ZALO_APP_ID: ' ' })).toEqual([]);
    expect(nativeEnabled({ ...full, GOOGLE_CLIENT_SECRET: '' }, 'google')).toBe(true);
    expect(nativeEnabled(full, 'zalo')).toBe(false);
  });

  it('redirect_uri bỏ dấu / thừa của PUBLIC_API_URL', () => {
    expect(redirectUri(full, 'zalo')).toBe('https://api.example.test/v1/auth/oauth/callback/zalo');
  });
});

describe('returnTo', () => {
  const allowed = 'http://localhost:5293, https://game.example.test';
  it('chỉ nhận origin trong ALLOWED_ORIGINS, bỏ hash', () => {
    expect(checkReturnTo(allowed, 'https://game.example.test/a?b=1#c')).toBe('https://game.example.test/a?b=1');
    expect(checkReturnTo(allowed, 'http://localhost:5293/?skip=title')).toBe('http://localhost:5293/?skip=title');
    for (const bad of ['http://localhost:5294/', 'https://game.example.test.evil.test/', 'https://user@evil.test/', '//game.example.test/', '']) {
      expect(() => checkReturnTo(allowed, bad), bad).toThrow();
    }
  });

  it('nhận link scheme nxt://open/<đường> của vỏ native, chặn host hay dạng khác', () => {
    expect(checkReturnTo(allowed, 'nxt://open/account')).toBe('nxt://open/account');
    expect(checkReturnTo(allowed, 'nxt://open/account?a=1#x')).toBe('nxt://open/account?a=1');
    for (const bad of ['nxt://evil/account', 'nxt://OPEN/account', 'nxt:open/account', 'nxt:///open/a', 'nxt://u:p@open/a', 'nxt://open:1/a', 'nxtx://open/a']) {
      expect(() => checkReturnTo(allowed, bad), bad).toThrow();
    }
  });
});

describe('PKCE', () => {
  it('challenge là base64url(SHA-256(verifier)) không đệm, khớp node:crypto', async () => {
    const v = 'dBjftJeZ4CQP1-hJ6TWZZJjGfLNFwLy9Ys0btvE6RRu';
    const expected = createHash('sha256').update(v).digest('base64url');
    expect(await pkceChallenge(v)).toBe(expected);
    expect(expected).not.toContain('=');
  });
});
