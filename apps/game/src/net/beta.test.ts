// Beta test phía game: betaPurchase, betaAd gọi đúng route kèm Bearer, lỗi server thành ApiError có status
// và code; betaOn theo API và cờ live. Luồng thật qua server ở apps/api/test/beta*.
import { afterEach, describe, expect, it, vi } from 'vitest';

let api = true;
let flags: Record<string, unknown> = {};
vi.mock('./sync', () => ({ currentSession: async () => ({ token: 'tok', expiresAt: 0, playerId: 'p-1' }) }));
vi.mock('./live', () => ({ liveFlag: (k: string) => flags[k] }));
vi.mock('./api', async orig => ({ ...(await orig<typeof import('./api')>()), apiEnabled: () => api }));

const { betaAd, betaOn, betaPurchase } = await import('./beta');
const { ApiError } = await import('./api');

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
  api = true;
  flags = {};
});

describe('betaOn', () => {
  it('chỉ bật khi có API và cờ beta đúng true', () => {
    expect(betaOn()).toBe(false);
    flags = { beta: 1 };
    expect(betaOn()).toBe(false);
    flags = { beta: true };
    expect(betaOn()).toBe(true);
    api = false;
    expect(betaOn()).toBe(false);
  });
});

describe('betaPurchase', () => {
  it('POST /v1/beta/purchase kèm Bearer và gói, trả biên lai', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json(200, { ok: true, product: 'gems_1', txId: 'beta:abc' }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await betaPurchase('gems_1');
    expect(r).toEqual({ ok: true, product: 'gems_1', txId: 'beta:abc' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url.endsWith('/v1/beta/purchase')).toBe(true);
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(String(init?.body))).toEqual({ product: 'gems_1' });
  });

  it('409 giữ chữ server, 403 giữ code beta_off, mạng hỏng thành status 0', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(409, { error: 'Gói này đã hết lượt tuần này' })));
    await expect(betaPurchase('weekly')).rejects.toMatchObject({ status: 409, message: 'Gói này đã hết lượt tuần này' });
    vi.stubGlobal('fetch', vi.fn(async () => json(403, { error: 'Beta đã tắt', code: 'beta_off' })));
    await expect(betaPurchase('weekly')).rejects.toMatchObject({ status: 403, code: 'beta_off' });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    const e = await betaPurchase('weekly').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as InstanceType<typeof ApiError>).status).toBe(0);
  });

  it('thân rỗng khi 200 là lỗi', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200 })));
    await expect(betaPurchase('gems_1')).rejects.toBeInstanceOf(ApiError);
  });
});

describe('betaAd', () => {
  it('POST /v1/beta/ad kèm placement, trả adToken', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json(200, { token: 'a1.beta', placement: 'idle_double', expiresAt: 9 }));
    vi.stubGlobal('fetch', fetchMock);
    const r = await betaAd('idle_double');
    expect(r.token).toBe('a1.beta');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url.endsWith('/v1/beta/ad')).toBe(true);
    expect(JSON.parse(String(init?.body))).toEqual({ placement: 'idle_double' });
  });

  it('hết lượt trong ngày (429) ném ApiError kèm chữ server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(429, { error: 'Hôm nay xem đủ rồi' })));
    await expect(betaAd('idle_double')).rejects.toMatchObject({ status: 429, message: 'Hôm nay xem đủ rồi' });
  });
});
