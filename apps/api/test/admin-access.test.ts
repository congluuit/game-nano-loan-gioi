// Khóa /v1/admin/*: requireAdmin với JWT Cloudflare Access (khóa RS256 giả qua setAccessKeyResolver),
// token dev X-Admin-Token theo môi trường, adminCors. Chạy trong Node bằng app.request của Hono, không cần workerd.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import type { CryptoKey as JoseKey } from 'jose';
import type { AppEnv, Env } from '../src/env';
import { adminCors, isDestructive, isSuperAdmin, requireAdmin, requireSuper } from '../src/middleware/admin';
import { accessIssuer, safeEqual, setAccessKeyResolver } from '../src/admin/access';
import { adminRoutes } from '../src/routes/admin';
import { onError } from '../src/routes/errors';

const TEAM = 'ten-team.cloudflareaccess.com';
const ISS = `https://${TEAM}`;
const AUD = 'aud-admin-123';

let good: { privateKey: JoseKey };
let other: { privateKey: JoseKey };

beforeAll(async () => {
  good = await generateKeyPair('RS256');
  other = await generateKeyPair('RS256');
  const pub = { ...(await exportJWK((good as unknown as { publicKey: JoseKey }).publicKey)), kid: 'k1', alg: 'RS256' };
  const jwks = createLocalJWKSet({ keys: [pub] });
  setAccessKeyResolver(issuer => {
    if (issuer !== ISS) throw new Error(`issuer lạ ${issuer}`);
    return jwks;
  });
});

afterAll(() => setAccessKeyResolver(null));

const app = new Hono<AppEnv>();
app.use('/v1/admin/*', adminCors, requireAdmin);
app.get('/v1/admin/me', c => c.json({ email: c.var.adminEmail }));

const env = (over: Partial<Env> = {}): Env => ({
  ENV_NAME: 'dev', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ADMIN_ORIGINS: 'http://localhost:5300,https://admin.nxt.test',
  ADMIN_DEV_TOKEN: 'dev-secret-token', ...over
} as Env);

async function jwt(opts: { aud?: string; iss?: string; key?: JoseKey; exp?: string | number; email?: string | null; cn?: string } = {}) {
  const claims: Record<string, unknown> = {};
  if (opts.email !== null) claims['email'] = opts.email ?? 'lot@example.com';
  if (opts.cn) claims['common_name'] = opts.cn;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(opts.iss ?? ISS)
    .setAudience(opts.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '10m')
    .sign(opts.key ?? good.privateKey);
}

async function me(headers: Record<string, string>, e = env()) {
  const res = await app.request('/v1/admin/me', { headers }, e);
  return { status: res.status, body: (await res.json()) as { email?: string; error?: string } };
}

describe('requireAdmin: Cloudflare Access', () => {
  it('thiếu mọi thông tin đăng nhập thì 401', async () => {
    expect(await me({})).toEqual({ status: 401, body: { error: 'Cần đăng nhập admin' } });
  });

  it('JWT đúng (header hoặc cookie CF_Authorization) thì qua, email vào adminEmail', async () => {
    expect(await me({ 'Cf-Access-Jwt-Assertion': await jwt() })).toEqual({ status: 200, body: { email: 'lot@example.com' } });
    expect((await me({ Cookie: `CF_Authorization=${await jwt({ email: 'a@b.vn' })}` })).body.email).toBe('a@b.vn');
  });

  it('service token của Access (không email) dùng common_name', async () => {
    expect((await me({ 'Cf-Access-Jwt-Assertion': await jwt({ email: null, cn: 'ci.access' }) })).body.email).toBe('service:ci.access');
  });

  it('sai aud, sai iss, hết hạn, ký bằng khóa khác, thiếu danh tính, chuỗi rác đều 401', async () => {
    const past = Math.floor(Date.now() / 1000) - 3600;
    for (const token of [
      await jwt({ aud: 'aud-khac' }),
      await jwt({ iss: 'https://ke-gian.cloudflareaccess.com' }),
      await jwt({ exp: past }),
      await jwt({ key: other.privateKey }),
      await jwt({ email: null }),
      'abc.def.ghi'
    ]) {
      const r = await me({ 'Cf-Access-Jwt-Assertion': token });
      expect(r.status).toBe(401);
      expect(r.body.error).toBe('Thông tin đăng nhập admin không hợp lệ');
    }
  });

  it('ACCESS_AUD nhiều giá trị ngăn dấu phẩy', async () => {
    const e = env({ ACCESS_AUD: 'aud-cu, aud-admin-123' });
    expect((await me({ 'Cf-Access-Jwt-Assertion': await jwt() }, e)).status).toBe(200);
  });

  it('Access chưa cấu hình (team hoặc aud rỗng) thì JWT không được tính', async () => {
    expect((await me({ 'Cf-Access-Jwt-Assertion': await jwt() }, env({ ACCESS_AUD: '' }))).status).toBe(401);
    expect((await me({ 'Cf-Access-Jwt-Assertion': await jwt() }, env({ ACCESS_TEAM_DOMAIN: '' }))).status).toBe(401);
  });

  it('accessIssuer chuẩn hóa tên miền đội', () => {
    expect(accessIssuer('https://ten-team.cloudflareaccess.com/')).toBe(ISS);
    expect(accessIssuer(' ten-team.cloudflareaccess.com ')).toBe(ISS);
  });
});

describe('requireAdmin: token dev', () => {
  it('dev và staging nhận X-Admin-Token đúng secret, adminEmail là dev', async () => {
    expect(await me({ 'X-Admin-Token': 'dev-secret-token' })).toEqual({ status: 200, body: { email: 'dev' } });
    expect((await me({ 'X-Admin-Token': 'dev-secret-token' }, env({ ENV_NAME: 'staging' }))).status).toBe(200);
  });

  it('token sai, production, hay thiếu secret thì 401', async () => {
    expect((await me({ 'X-Admin-Token': 'dev-secret-tokem' })).status).toBe(401);
    expect((await me({ 'X-Admin-Token': 'dev-secret-token' }, env({ ENV_NAME: 'production' }))).status).toBe(401);
    expect((await me({ 'X-Admin-Token': '' }, env({ ADMIN_DEV_TOKEN: '' }))).status).toBe(401);
    expect((await me({ 'X-Admin-Token': 'x' }, env({ ADMIN_DEV_TOKEN: undefined }))).status).toBe(401);
  });

  it('JWT hỏng nhưng token dev đúng vẫn qua (trang admin dev gửi cả hai)', async () => {
    expect((await me({ 'Cf-Access-Jwt-Assertion': 'rac', 'X-Admin-Token': 'dev-secret-token' })).body.email).toBe('dev');
  });

  it('safeEqual', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
    expect(safeEqual('', '')).toBe(true);
  });
});

describe('cheat thử ở production', () => {
  it('POST /v1/admin/players/:id/dev trả 403 trước khi đụng tới D1 hay PlayerActor', async () => {
    const prod = new Hono<AppEnv>();
    prod.onError(onError);
    prod.use('/v1/admin/*', async (c, next) => { c.set('adminEmail', 'a@b.vn'); await next(); });
    prod.route('/v1', adminRoutes);
    const res = await prod.request('/v1/admin/players/u1/dev', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: { kind: 'dev_grant', reward: [] } })
    }, env({ ENV_NAME: 'production' }));
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: string }).error).toContain('dev và staging');
  });
});

describe('requireSuper: việc phá hủy chỉ cho SUPER_ADMINS', () => {
  const sup = new Hono<AppEnv>();
  sup.use('/v1/admin/*', requireAdmin, requireSuper);
  sup.post('/v1/admin/players/:id/delete', c => c.json({ ok: true }));
  sup.post('/v1/admin/servers/merge', c => c.json({ ok: true }));
  sup.post('/v1/admin/servers/:id/wipe', c => c.json({ ok: true }));
  sup.post('/v1/admin/players/:id/ban', c => c.json({ ok: true }));
  sup.delete('/v1/admin/audit', c => c.json({ ok: true }));
  const call = async (method: string, path: string, email: string, e: Env) =>
    (await sup.request(path, { method, headers: { 'Cf-Access-Jwt-Assertion': await jwt({ email }) } }, e)).status;

  it('isDestructive: xóa người chơi, xóa sạch, gộp máy chủ, xóa nhật ký; việc thường thì không', () => {
    expect(isDestructive('POST', '/v1/admin/players/u1/delete')).toBe(true);
    expect(isDestructive('POST', '/v1/admin/servers/s2/wipe')).toBe(true);
    expect(isDestructive('POST', '/v1/admin/servers/merge')).toBe(true);
    expect(isDestructive('DELETE', '/v1/admin/audit')).toBe(true);
    expect(isDestructive('GET', '/v1/admin/audit')).toBe(false);
    expect(isDestructive('POST', '/v1/admin/players/u1/ban')).toBe(false);
  });

  it('isSuperAdmin: rỗng ở production là không ai, ở dev và staging là mọi người; so email không phân biệt hoa thường', () => {
    expect(isSuperAdmin(env({ ENV_NAME: 'production', SUPER_ADMINS: '' }), 'a@b.vn')).toBe(false);
    expect(isSuperAdmin(env({ ENV_NAME: 'staging', SUPER_ADMINS: '' }), 'a@b.vn')).toBe(true);
    expect(isSuperAdmin(env({ ENV_NAME: 'production', SUPER_ADMINS: ' Boss@B.vn , x@y.vn' }), 'boss@b.vn')).toBe(true);
    expect(isSuperAdmin(env({ ENV_NAME: 'staging', SUPER_ADMINS: 'boss@b.vn' }), 'a@b.vn')).toBe(false);
    expect(isSuperAdmin(env({ ENV_NAME: 'staging', SUPER_ADMINS: 'boss@b.vn' }), 'dev')).toBe(true);
    expect(isSuperAdmin(env({ ENV_NAME: 'production', SUPER_ADMINS: 'boss@b.vn' }), undefined)).toBe(false);
  });

  it('production: admin thường bị 403 kèm câu tiếng Việt ở việc phá hủy, vẫn làm được việc thường; super thì qua', async () => {
    const prod = env({ ENV_NAME: 'production', SUPER_ADMINS: 'boss@b.vn' });
    for (const [m, p] of [['POST', '/v1/admin/players/u1/delete'], ['POST', '/v1/admin/servers/merge'], ['POST', '/v1/admin/servers/s2/wipe'], ['DELETE', '/v1/admin/audit']] as const) {
      expect(await call(m, p, 'lot@example.com', prod)).toBe(403);
      expect(await call(m, p, 'boss@b.vn', prod)).toBe(200);
    }
    expect(await call('POST', '/v1/admin/players/u1/ban', 'lot@example.com', prod)).toBe(200);
    const res = await sup.request('/v1/admin/audit', { method: 'DELETE', headers: { 'Cf-Access-Jwt-Assertion': await jwt() } }, prod);
    expect(((await res.json()) as { error: string }).error).toContain('quản trị viên cấp cao');
    expect(await call('DELETE', '/v1/admin/audit', 'boss@b.vn', env({ ENV_NAME: 'production', SUPER_ADMINS: '' }))).toBe(403);
  });
});

describe('DELETE /v1/admin/audit ở production', () => {
  it('chỉ xóa dòng cũ hơn 90 ngày, trả keepDays', async () => {
    const seen: { sql: string; args: unknown[] }[] = [];
    const db = {
      prepare: (sql: string) => {
        const st = {
          args: [] as unknown[],
          bind(...a: unknown[]) { st.args = a; return st; },
          async run() { seen.push({ sql, args: st.args }); return { meta: { changes: 7, last_row_id: 1 } }; }
        };
        return st;
      }
    } as unknown as D1Database;
    const prod = new Hono<AppEnv>();
    prod.onError(onError);
    prod.use('/v1/admin/*', async (c, next) => { c.set('adminEmail', 'boss@b.vn'); await next(); });
    prod.route('/v1', adminRoutes);
    const before = Date.now();
    const res = await prod.request('/v1/admin/audit', { method: 'DELETE' }, env({ ENV_NAME: 'production', DB: db } as Partial<Env>));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: 7, keepDays: 90 });
    expect(seen[0]!.sql).toContain('WHERE at < ?1');
    const cut = Number(seen[0]!.args[0]);
    expect(cut).toBeLessThanOrEqual(before - 90 * 86_400_000 + 5000);
    expect(cut).toBeGreaterThan(before - 91 * 86_400_000);
  });
});

describe('adminCors', () => {
  it('preflight từ origin admin trả header CORS kèm credentials, không cần đăng nhập', async () => {
    const res = await app.request('/v1/admin/me', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5300', 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'x-admin-token' }
    }, env());
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5300');
    expect(res.headers.get('Access-Control-Allow-Credentials')).toBe('true');
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('PUT');
    expect(res.headers.get('Access-Control-Allow-Headers')?.toLowerCase()).toContain('x-admin-token');
  });

  it('origin lạ (kể cả origin của game) không có Access-Control-Allow-Origin', async () => {
    const res = await app.request('/v1/admin/me', { headers: { Origin: 'http://localhost:5291', 'X-Admin-Token': 'dev-secret-token' } }, env());
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
