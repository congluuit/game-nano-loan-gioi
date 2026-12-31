// Tab Tiệm của màn Bang: cửa hàng bang trong shops.json (tiền xu_bang, Công Đức), core-guild khai.
// Dùng shopView của @nxt/core và ô ShopSlot của màn Cửa hàng; mua bằng shop_buy qua dispatchAsync (core kiểm đang ở bang).
// Đồng hồ tới lần làm mới tuần. data-testid: guild-shop, guild-shop-reset, guild-shop-buy, guild-shop-buy-ok.
import { useEffect, useState } from 'react';
import { defaultContent, shopView } from '@nxt/core';
import type { ShopOffer } from '@nxt/core';
import { maxTierAt } from '@nxt/data';
import { gameNow, useGame } from '../../store';
import { Button, Dialog, fmt, Modal } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { OfferArt, offerName, PriceIcon, ShopSlot } from '../ShopSlot';
import { reason, ui } from './common';
import '../../screens/shop.css';

/** Id cửa hàng bang: cửa hàng có món trả bằng xu_bang. */
export function guildShopId(): string | null {
  return defaultContent().shops.shops.find(s => s.pool.some(g => g.price.item === 'xu_bang'))?.id ?? null;
}

function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  if (d > 0) return `${d} ngày ${h} giờ`;
  const m = Math.floor((s % 3600) / 60);
  return `${h} giờ ${m} phút`;
}

export function GuildShop({ toast }: { toast: (t: string) => void }) {
  const state = useGame(s => s.state);
  const [now, setNow] = useState(gameNow());
  const [buying, setBuying] = useState<ShopOffer | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(gameNow()), 30000); return () => clearInterval(t); }, []);
  const c = defaultContent();
  const id = guildShopId();
  const view = id ? shopView(state, id, { now, content: c }) : null;
  const tier = maxTierAt(c.stageChapter(state.campaign.cleared), c.equipment);
  const have = state.items['xu_bang'] ?? 0;

  if (!view) {
    return <div className="gd-empty mx-3 mt-4" data-testid="guild-shop">{ui('shop_soon', 'Tiệm bang đang bày hàng, quay lại sau nhé.')}</div>;
  }
  const buy = async (o: ShopOffer) => {
    setBusy(true);
    const r = await useGame.getState().dispatchAsync({ kind: 'shop_buy', shop: view.def.id, slot: o.slot, count: 1 });
    setBusy(false);
    setBuying(null);
    if (!r.ok) { toast(reason(r.error)); return; }
    useGame.getState().showReward(r.result.reward, r.result.equips ?? []);
  };
  return (
    <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-6" data-testid="guild-shop">
      <div className="gd-shop-head">
        <span className="font-brush text-[18px] leading-none">{ui('shop_title', 'Tiệm Công Đức')}</span>
        <span className="gd-xu"><ItemIcon item="xu_bang" size={20} /><b className="num">{fmt(have)}</b></span>
      </div>
      <p className="gd-hint !mt-1" data-testid="guild-shop-reset">
        {ui('shop_sub', 'Công Đức có từ đóng góp, cho mảnh và Boss Bang.')}
        {view.nextRefreshAt ? <> Làm mới sau <b className="num">{countdown(view.nextRefreshAt - now)}</b>.</> : null}
      </p>
      <div className="shop-grid mt-2">
        {view.offers.map((o, i) => <ShopSlot key={o.slot} offer={o} tier={tier} have={state.items[o.price.item] ?? 0} index={i} onOpen={setBuying} />)}
      </div>
      {buying && (
        <Modal onClose={() => setBuying(null)} testId="guild-shop-buy">
          <Dialog title={offerName(buying, tier)}>
            <div className="flex items-center gap-3">
              <OfferArt offer={buying} tier={tier} size={64} />
              <div className="min-w-0 flex-1 text-[13px]">
                Nhận <b className="num">x{fmt(buying.qty)}</b>. Giá <PriceIcon item={buying.price.item} size={16} /> <b className="num">{fmt(buying.price.qty)}</b>
                {buying.left !== null && <div className="text-inkmuted">Còn mua được <b className="num">{buying.left}</b> lần trong kỳ.</div>}
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              <Button className="flex-1" onClick={() => setBuying(null)}>Thôi</Button>
              <Button className="flex-1" tone="gold" data-testid="guild-shop-buy-ok"
                disabled={busy || buying.left === 0 || (state.items[buying.price.item] ?? 0) < buying.price.qty}
                onClick={() => void buy(buying)}>{buying.left === 0 ? 'Hết hàng' : 'Mua'}</Button>
            </div>
          </Dialog>
        </Modal>
      )}
    </div>
  );
}
