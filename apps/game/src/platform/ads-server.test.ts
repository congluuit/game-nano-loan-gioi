// Quảng cáo thưởng phía game (ads): chờ token SSV, giữ lượt SSV tới muộn, id quảng cáo, publisher H5.
// Luồng đầy đủ qua server thật ở apps/api/test/ads.test.ts; ở đây fetch giả và phiên giả.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../net/sync', () => ({ currentSession: async () => ({ token: 'tok', expiresAt: 0, playerId: 'p-1' }) }));

const { claimPending, rememberPending, waitAdToken } = await import('./ads-server');
const { TEST_REWARDED, rewardedUnit } = await import('./ads-native');
const { validClient } = await import('./ads-web');

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: k => m.get(k) ?? null,
    key: i => [...m.keys()][i] ?? null,
    removeItem: k => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); }
  };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('ads-server', () => {
  beforeEach(() => { vi.stubGlobal('sessionStorage', memStorage()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('waitAdToken hỏi lại tới khi SSV tới, gửi Bearer', async () => {
    let n = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
      return ++n < 3 ? json(202, { pending: true }) : json(200, { token: 'a1.x', placement: 'idle_double', expiresAt: 1 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const t = await waitAdToken('nonce-aaaaaaaaaaaaaaaa', 1000, 5);
    expect(t?.token).toBe('a1.x');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('waitAdToken hết giờ thì null; phiên mất (410) thì dừng ngay', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(202, { pending: true })));
    expect(await waitAdToken('nonce-aaaaaaaaaaaaaaaa', 30, 10)).toBeNull();
    const gone = vi.fn(async () => json(410, { error: 'hết hạn' }));
    vi.stubGlobal('fetch', gone);
    expect(await waitAdToken('nonce-aaaaaaaaaaaaaaaa', 1000, 5)).toBeNull();
    expect(gone).toHaveBeenCalledTimes(1);
  });

  it('lượt SSV tới muộn: lần sau nhận token không phải xem lại, nhận xong thì bỏ', async () => {
    rememberPending('nonce-bbbbbbbbbbbbbbbb', 'idle_double', Date.now() + 60_000);
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { token: 'a1.late', placement: 'idle_double', expiresAt: 1 })));
    expect((await claimPending('idle_double'))?.token).toBe('a1.late');
    expect(await claimPending('idle_double')).toBeNull();
  });
});

describe('id quảng cáo', () => {
  it('chưa có biến môi trường thì dùng id thử của Google', () => {
    expect(rewardedUnit('android')).toEqual({ adId: TEST_REWARDED.android, testing: true });
    expect(rewardedUnit('ios')).toEqual({ adId: TEST_REWARDED.ios, testing: true });
  });

  it('publisher H5 phải dạng ca-pub-số', () => {
    expect(validClient('ca-pub-1234567890123456')).toBe(true);
    expect(validClient('pub-123')).toBe(false);
    expect(validClient('')).toBe(false);
  });
});
