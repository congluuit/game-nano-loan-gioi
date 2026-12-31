// Bản RevenueCat của PurchaseProvider (iap) với SDK giả: logIn theo playerId, mua theo mã cửa hàng, hỏi status server.
import { describe, expect, it } from 'vitest';
import type { IapStatusResponse } from '@nxt/core';
import { createRevenueCatProvider } from './purchase-native';
import type { RcDeps, RcProduct, RcSdk } from './purchase-native';

interface Log { configure: number; logIn: string[]; bought: string[]; restored: number }

function setup(opts: { statuses?: IapStatusResponse['status'][]; fail?: { code: string; userCancelled?: boolean }; player?: string | null } = {}) {
  const log: Log = { configure: 0, logIn: [], bought: [], restored: 0 };
  let player: string | null = opts.player === undefined ? 'p1' : opts.player;
  const statuses = [...(opts.statuses ?? ['pending', 'granted'])];
  const asked: string[] = [];
  const sdk: RcSdk = {
    async configure() { log.configure++; },
    async logIn(o) { log.logIn.push(o.appUserID); },
    async getProducts(o) {
      return { products: o.productIdentifiers.map((id): RcProduct => ({ identifier: id, priceString: `${id} 99.000 đ` })) };
    },
    async purchaseStoreProduct(o) {
      if (opts.fail) throw { message: 'lỗi', ...opts.fail };
      log.bought.push(o.product.identifier);
      return { productIdentifier: o.product.identifier, transaction: { transactionIdentifier: `GPA.${log.bought.length}` } };
    },
    async restorePurchases() { log.restored++; }
  };
  const deps: RcDeps = {
    store: 'android',
    apiKey: 'goog_test',
    sdk,
    session: async () => (player ? { playerId: player, token: `t-${player}` } : null),
    fetchStatus: async (_t, txId) => {
      asked.push(txId);
      return { txId, status: statuses.shift() ?? 'pending' };
    },
    sleep: async () => {},
    data: { products: { the_thang: { android: 'nxt_monthly_card', ios: 'nxt_monthly_card' } }, statusPollMs: 1, statusPollMax: 3 }
  };
  return { provider: createRevenueCatProvider(deps), log, asked, setPlayer: (p: string | null) => { player = p; } };
}

describe('purchase-native (RevenueCat)', () => {
  it('ready cấu hình một lần, logIn bằng playerId, lấy giá cửa hàng', async () => {
    const { provider, log } = setup();
    expect(await provider.ready()).toBe(true);
    expect(await provider.ready()).toBe(true);
    expect(log.configure).toBe(1);
    expect(log.logIn).toEqual(['p1']);
    expect(provider.priceLabel?.('the_thang')).toBe('nxt_monthly_card 99.000 đ');
  });

  it('mua theo mã cửa hàng, trả grant server kèm txId khi server báo đã cấp', async () => {
    const { provider, log, asked } = setup({ statuses: ['pending', 'granted'] });
    const r = await provider.buy('the_thang');
    expect(r).toEqual({ ok: true, product: 'the_thang', grant: 'server', txId: 'GPA.1' });
    expect(log.bought).toEqual(['nxt_monthly_card']);
    expect(asked).toEqual(['GPA.1', 'GPA.1']);
  });

  it('server chưa nhận webhook sau đủ lượt hỏi vẫn ok (server sẽ cấp)', async () => {
    const { provider, asked } = setup({ statuses: [] });
    const r = await provider.buy('the_thang');
    expect(r.ok).toBe(true);
    expect(r.grant).toBe('server');
    expect(asked.length).toBe(3);
  });

  it('server báo failed thì lỗi kèm mã giao dịch', async () => {
    const { provider } = setup({ statuses: ['failed'] });
    const r = await provider.buy('the_thang');
    expect(r.ok).toBe(false);
    expect(r.txId).toBe('GPA.1');
    expect(r.error).toContain('GPA.1');
  });

  it('người chơi hủy: cancelled, không hỏi server', async () => {
    const { provider, asked } = setup({ fail: { code: '1', userCancelled: true } });
    expect(await provider.buy('the_thang')).toEqual({ ok: false, product: 'the_thang', cancelled: true });
    expect(asked).toEqual([]);
  });

  it('gói không có mã cửa hàng, hay chưa có phiên: không gọi SDK mua', async () => {
    const a = setup();
    expect((await a.provider.buy('kc_60')).ok).toBe(false);
    expect(a.log.bought).toEqual([]);
    const b = setup({ player: null });
    const r = await b.provider.buy('the_thang');
    expect(r.ok).toBe(false);
    expect(b.log.bought).toEqual([]);
  });

  it('đổi tài khoản thì logIn lại bằng playerId mới; restore gọi SDK', async () => {
    const { provider, log, setPlayer } = setup();
    await provider.buy('the_thang');
    setPlayer('p2');
    await provider.buy('the_thang');
    await provider.restore?.();
    expect(log.logIn).toEqual(['p1', 'p2']);
    expect(log.restored).toBe(1);
  });
});
