// Nhà cung cấp Beta: mua trả PurchaseResult grant 'server' kèm txId; lỗi trả ok false với chữ cho UI;
// quảng cáo trả token ngay. net/beta.ts giả ở đây, phần gọi API có test riêng ở net/beta.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../net/api';

const betaPurchase = vi.fn();
const betaAd = vi.fn();
vi.mock('../net/beta', () => ({ betaPurchase: (p: string) => betaPurchase(p), betaAd: (p: string) => betaAd(p), betaOn: () => true }));

const { betaAdProvider, betaPurchaseProvider, betaText } = await import('./beta');

afterEach(() => {
  betaPurchase.mockReset();
  betaAd.mockReset();
});

describe('betaPurchaseProvider', () => {
  it('id beta, luôn sẵn sàng', async () => {
    expect(betaPurchaseProvider.id).toBe('beta');
    expect(await betaPurchaseProvider.ready()).toBe(true);
  });

  it('mua xong trả grant server và txId của server', async () => {
    betaPurchase.mockResolvedValue({ ok: true, product: 'gems_1', txId: 'beta:1' });
    expect(await betaPurchaseProvider.buy('gems_1')).toEqual({ ok: true, product: 'gems_1', grant: 'server', txId: 'beta:1' });
    expect(betaPurchase).toHaveBeenCalledWith('gems_1');
  });

  it('409 trả chữ của server, không cancelled', async () => {
    betaPurchase.mockRejectedValue(new ApiError(409, 'Đã có Bỏ Quảng Cáo rồi'));
    const r = await betaPurchaseProvider.buy('no_ads');
    expect(r).toEqual({ ok: false, product: 'no_ads', error: 'Đã có Bỏ Quảng Cáo rồi' });
  });

  it('403 beta_off và lỗi mạng trả câu trong text', async () => {
    betaPurchase.mockRejectedValue(new ApiError(403, 'Beta off', 'beta_off'));
    expect((await betaPurchaseProvider.buy('gems_1')).error).toBe(betaText().off);
    betaPurchase.mockRejectedValue(new ApiError(0, 'Failed to fetch'));
    expect((await betaPurchaseProvider.buy('gems_1')).error).toBe(betaText().network);
  });
});

describe('betaAdProvider', () => {
  it('trả token ngay', async () => {
    betaAd.mockResolvedValue({ token: 'a1.beta', placement: 'idle_double', expiresAt: 1 });
    expect(await betaAdProvider.showRewarded('idle_double')).toEqual({ ok: true, token: 'a1.beta' });
    expect(betaAd).toHaveBeenCalledWith('idle_double');
  });

  it('lỗi trả ok false kèm chữ server', async () => {
    betaAd.mockRejectedValue(new ApiError(429, 'Hôm nay xem đủ rồi'));
    expect(await betaAdProvider.showRewarded('idle_double')).toEqual({ ok: false, error: 'Hôm nay xem đủ rồi' });
  });
});

describe('betaText', () => {
  it('đủ chữ, không rỗng, không gạch dài', () => {
    const t = betaText();
    for (const v of Object.values(t)) {
      expect(typeof v).toBe('string');
      expect(v.length).toBeGreaterThan(0);
      expect(/[–—]/.test(v)).toBe(false);
    }
  });
});
