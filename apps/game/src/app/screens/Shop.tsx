// Màn Cửa hàng. Mở bằng openShop(tab?) của store.
// Tab theo cửa hàng (tab khóa ghi ải mở), biển hiệu kèm câu chủ tiệm ngẫu nhiên, đồng hồ tới lần làm mới tự động, nút Làm mới
// có giá và số lần còn (tốn kim cương thì hỏi lại), thanh tiền tệ của tab, lưới ô hàng. Bấm ô mở khung mua: mô tả, thanh kéo
// số lượng, tổng giá, chọn bộ và ô cho món trang bị chọn bộ. Mua xong hiện RewardPopup (kèm trang bị) và kêu shopSfx.
// Dữ liệu: shopView(state, id, { now: gameNow(), content }) của @nxt/core; lệnh shop_buy, shop_refresh. Màn không tự kiểm tra
// luật: số mua tối đa trên thanh kéo chỉ để gợi ý, lý do từ chối lấy từ lỗi của core.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { bagFree, defaultContent, isGuildShop, shardChoices, shopView, unlockLabel } from '@nxt/core';
import type { ShopOffer, ShopView } from '@nxt/core';
import { content, EQUIP_SLOTS, equipment, equipRarityById, itemDef, maxTierAt, shopTextOf } from '@nxt/data';
import type { EquipSlot, ItemId } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import { Button, JadeButton, Modal, Segmented, StoneButton, Toast, fmt } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { useAttnMotionOff } from '../attn';
import { flyReward } from './flyReward';
import { ItemIcon } from '../components/ItemIcon';
import { Portrait } from '../components/Portrait';
import { OfferArt, offerName, PriceIcon, SHARD_COLOR, ShopSlot } from '../components/ShopSlot';
import { slotName, equipRarityColor, setColor } from '../components/EquipCard';
import { shopSfx } from '../../audio/shop';
import { NEED_NET, NET_FAIL } from '../../net/sync';
import './shop.css';

/** Không giới hạn lượt và giá rất rẻ thì thanh kéo vẫn dừng ở đây. */
const MAX_PER_BUY = 99;
/** Tiền chính luôn có trên thanh nếu tab chỉ dùng ít loại tiền. */
const BASE_CURRENCIES: readonly ItemId[] = ['vang', 'kimcuong'];
/** Màu chữ và viền trong của biển hiệu theo cửa hàng (token Sơn Thủy); cửa hàng mới không có thì dùng mận. */
const SIGN_COLOR: Record<string, string> = {
  tap_hoa: 'var(--color-gold)', tiem_vang: 'var(--color-gold)', tiem_meme: 'var(--color-ngoc)', cho_den: 'var(--color-son)', manh_tuong: 'var(--color-ngoc)', can_nao: 'var(--color-ngoc)', cho_phien: 'var(--color-gold)', xuong_ren: 'color-mix(in srgb, var(--color-son) 50%, var(--color-gold))'
};

/** Lỗi của core có dạng "<lệnh>: <lý do>", người chơi chỉ cần lý do. */
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');
const pick = <T,>(list: readonly T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** Đếm ngược: quá một ngày ghi "2 ngày 5 giờ", dưới một ngày ghi giờ:phút:giây. */
function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  if (d > 0) return `${d} ngày ${h} giờ`;
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s % 60)}`;
}

/** Loại tiền của tab: tiền giá các món và tiền làm mới, đủ ba ô thì thôi, ít hơn thì thêm vàng, kim cương lên đầu. */
function tabCurrencies(v: ShopView): ItemId[] {
  const used = [...new Set([...v.def.pool.map(g => g.price.item), ...(v.def.manual ? [v.def.manual.item] : [])])];
  const extra = used.filter(id => !BASE_CURRENCIES.includes(id));
  return extra.length >= 3 ? extra.slice(0, 3) : [...BASE_CURRENCIES, ...extra].slice(0, 3);
}

/** Bậc hiếm 1 đến 5 cho shopSfx.buy: trang bị tính 4. */
const offerRarity = (o: ShopOffer) => (o.good.equip ? 4 : o.item ? itemDef(o.item).rarity : 1);

/** Câu nói ngẫu nhiên của chủ tiệm, đổi khi mở tab, mua, làm mới. */
function useKeeperLine(shop: string) {
  const [line, setLine] = useState('');
  const next = () => {
    const lines = shopTextOf(shop).keeper;
    if (lines.length === 0) { setLine(''); return; }
    setLine(prev => (lines.length > 1 ? pick(lines.filter(l => l !== prev)) ?? '' : lines[0]!));
  };
  // Đổi tab thì đổi câu.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(next, [shop]);
  return [line, next] as const;
}

export function Shop() {
  const state = useGame(selState);
  const shopTab = useGame(s => s.shopTab);
  const dispatch = useGame(s => s.dispatch);
  const dispatchAsync = useGame(s => s.dispatchAsync);
  const showReward = useGame(s => s.showReward);
  const openShop = useGame(s => s.openShop);
  const toast = useRef<ToastHandle>(null);
  const still = useAttnMotionOff();
  const c = defaultContent();

  // Đồng hồ đếm ngược chạy mỗi giây; hàng của kỳ mới tự hiện vì shopView tính theo now.
  const [now, setNow] = useState(gameNow);
  useEffect(() => {
    const t = window.setInterval(() => setNow(gameNow()), 1000);
    return () => clearInterval(t);
  }, []);

  // Cửa hàng Bang, Tiệm Bang Chiến chỉ hiện khi đang ở bang (isGuildShop); rời bang thì tiền vẫn giữ, vào bang lại là thấy.
  const views = c.shops.shops
    .filter(s => state.guild.id !== '' || !isGuildShop(s.id, c))
    .map(s => shopView(state, s.id, { now, content: c })!);
  const view = views.find(v => v.def.id === shopTab) ?? views.find(v => v.unlocked) ?? views[0]!;
  const id = view.def.id;
  const text = shopTextOf(id);
  const [keeper, nextKeeper] = useKeeperLine(id);
  const [buyingSlot, setBuyingSlot] = useState<number | null>(null);
  const [askRefresh, setAskRefresh] = useState(false);
  /** Đang chờ máy chủ xác nhận lượt mua (món trang bị do server quay). */
  const [paying, setPaying] = useState(false);

  const tier = maxTierAt(c.stageChapter(state.campaign.cleared), c.equipment);
  const tierOf = (o: ShopOffer) => (o.good.equip ? (o.good.equip.tier === 'max' ? tier : o.good.equip.tier) : 0);
  const buying = buyingSlot === null ? null : view.offers.find(o => o.slot === buyingSlot) ?? null;

  // Sang kỳ mới khi đang mở tab: kêu tiếng làm mới, báo hàng mới, đóng khung mua của hàng kỳ cũ.
  const lastPeriod = useRef({ id, period: view.period });
  useEffect(() => {
    const p = lastPeriod.current;
    lastPeriod.current = { id, period: view.period };
    if (p.id !== id || p.period === view.period || !view.unlocked) return;
    shopSfx.refresh();
    nextKeeper();
    setBuyingSlot(null);
    toast.current?.show('Hàng mới về');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, view.period, view.unlocked]);

  const switchTab = (to: string) => {
    if (to === id) return;
    shopSfx.tab();
    setBuyingSlot(null);
    openShop(to);
  };

  // hint: lý do màn đoán trước (thiếu tiền, kho đầy, chưa chọn bộ), dễ đọc hơn lỗi của core; lệnh vẫn gửi, core quyết định.
  const buy = async (o: ShopOffer, count: number, hint: string, set?: string, equipSlot?: EquipSlot, heroId?: string) => {
    if (paying) return;
    setPaying(true);
    const r = await dispatchAsync({ kind: 'shop_buy', shop: id, slot: o.slot, count, ...(set ? { set } : {}), ...(equipSlot ? { equipSlot } : {}), ...(heroId ? { heroId } : {}) });
    setPaying(false);
    if (!r.ok) {
      shopSfx.deny();
      toast.current?.show(r.error === NEED_NET || r.error === NET_FAIL ? r.error : hint || reason(r.error));
      return;
    }
    shopSfx.buy(count, offerRarity(o));
    // Hàng mua xong bay từ ô hàng về viên tiền tương ứng ở đỉnh (món không có viên tiền thì thôi).
    flyReward(document.querySelector(`[data-testid="shop-slot-${o.slot}"]`), r.result.reward);
    setBuyingSlot(null);
    nextKeeper();
    showReward(r.result.reward, r.result.equips ?? []);
  };

  const doRefresh = () => {
    setAskRefresh(false);
    const cost = view.refreshCost;
    const lack = cost ? cost.qty - (state.items[cost.item] ?? 0) : 0;
    const r = dispatch({ kind: 'shop_refresh', shop: id });
    if (!r.ok) {
      shopSfx.deny();
      toast.current?.show(cost && lack > 0 ? `Thiếu ${fmt(lack)} ${itemDef(cost.item).name}` : reason(r.error));
      return;
    }
    shopSfx.refresh();
    nextKeeper();
    toast.current?.show('Đã làm mới hàng');
  };
  const onRefresh = () => {
    if (!view.refreshCost) { shopSfx.deny(); toast.current?.show('Hết lượt làm mới hôm nay'); return; }
    if (view.refreshCost.item === 'kimcuong' && view.refreshCost.qty > 0) setAskRefresh(true);
    else doRefresh();
  };

  const signColor = SIGN_COLOR[id] ?? 'var(--color-man)';

  return (
    // Khung màn con, 12 tiệm là tab viên ở đáy (cuộn ngang, tiệm đang chọn tự cuộn vào khung); tiền của tiệm lên đỉnh.
    <ScreenShell testId="shop" ambient="mist" className={`shop-shell ${still ? 'is-still' : ''}`} title="Cửa hàng" show={view.unlocked ? tabCurrencies(view) : undefined} scroll={false}
      tabs={views.map(v => ({ id: v.def.id, label: shopTextOf(v.def.id).name, testId: `shop-tab-${v.def.id}` }))}
      tab={id} onTab={switchTab}>
      <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-4">
        <div className="shop-sign" style={{ '--sign': signColor } as CSSProperties}>
          {id === 'quay_phu' && <span className="sh-mist" aria-hidden="true" />}
          <div className="shop-sign-board">
            <div className="shop-sign-name title-brush">{text.name}</div>
            <div className="shop-sign-tag">{text.tagline}</div>
          </div>
          {view.unlocked && keeper && (
            <div key={keeper} className="shop-keeper" data-testid="shop-keeper">{keeper}</div>
          )}
        </div>

        {!view.unlocked ? (
          <div className="shop-locked panel" data-testid="shop-locked">
            <div className="title-brush text-2xl text-gold">Chưa mở cửa</div>
            <div className="mt-1 text-sm text-muted">{unlockLabel(view.def.feature, c) || 'Chưa mở'}</div>
          </div>
        ) : (
          <>
            <div className="shop-refresh-row">
              <div className="shop-timer" data-testid="shop-timer">
                {view.nextRefreshAt === null
                  ? <span className="text-muted">Hàng cố định, không tự làm mới</span>
                  : <>Làm mới sau <b className="num text-ngoc">{countdown(view.nextRefreshAt - now)}</b></>}
              </div>
              {view.def.manual && (
                <JadeButton size="sm" className="shop-refresh" sfx="none" onClick={onRefresh}
                  aria-disabled={!view.refreshCost} data-testid="shop-refresh">
                  <span className="shop-refresh-label">Làm mới</span>
                  {view.refreshCost && view.refreshCost.qty === 0
                    ? <span className="shop-refresh-cost">Miễn phí</span>
                    : view.refreshCost
                    ? <span className="shop-refresh-cost"><ItemIcon item={view.refreshCost.item} size={18} /><span className="num">{fmt(view.refreshCost.qty)}</span></span>
                    : <span className="shop-refresh-cost">Hết lượt</span>}
                  <span className="shop-refresh-left num" data-testid="shop-refresh-left">Còn {view.refreshLeft}</span>
                </JadeButton>
              )}
            </div>

            {view.offers.length === 0 ? (
              <div className="shop-empty panel">Kệ trống trơn. Chủ tiệm đi lấy hàng rồi.</div>
            ) : (
              <div key={`${id}:${view.period}:${state.shops[id]?.rolls ?? 0}`} className="shop-grid" data-testid="shop-grid">
                {view.offers.map((o, i) => (
                  <ShopSlot key={o.slot} offer={o} tier={tierOf(o)} have={state.items[o.price.item] ?? 0} index={i}
                    onOpen={x => setBuyingSlot(x.slot)} />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {buying && (
        <BuyDialog offer={buying} tier={tierOf(buying)} paying={paying} onBuy={(...a) => void buy(...a)} onClose={() => setBuyingSlot(null)} />
      )}
      {askRefresh && view.refreshCost && (
        <Modal onClose={() => setAskRefresh(false)} testId="shop-refresh-confirm">
          <div className="panel panel-ngoc p-4 text-center">
            <div className="title-brush text-2xl text-ngoc">Làm mới hàng?</div>
            <div className="mt-2 flex items-center justify-center gap-1.5 text-base font-extrabold">
              Tốn <ItemIcon item={view.refreshCost.item} size={24} /><span className="num">{fmt(view.refreshCost.qty)}</span> {itemDef(view.refreshCost.item).name}
            </div>
            <div className="mt-1 text-[12px] text-muted">Còn {view.refreshLeft} lần hôm nay. Lượt mua của kỳ này tính lại từ đầu.</div>
            <div className="mt-4 flex gap-2">
              <Button tone="dark" className="flex-1" sfx="back" onClick={() => setAskRefresh(false)}>Thôi</Button>
              <Button tone="ngoc" className="flex-1" sfx="none" onClick={doRefresh} data-testid="shop-refresh-ok">Làm mới</Button>
            </div>
          </div>
        </Modal>
      )}
      <Toast ref={toast} className="top-28" />
    </ScreenShell>
  );
}

// Khung mua

const RANDOM_SLOT = 'random' as const;
type SlotChoice = EquipSlot | typeof RANDOM_SLOT;

function BuyDialog({ offer: o, tier, paying, onBuy, onClose }: {
  offer: ShopOffer;
  tier: number;
  /** Đang chờ máy chủ: khóa nút Mua. */
  paying: boolean;
  onBuy: (o: ShopOffer, count: number, hint: string, set?: string, equipSlot?: EquipSlot, heroId?: string) => void;
  onClose: () => void;
}) {
  const state = useGame(selState);
  // Món mảnh tự chọn (Phòng Nhân Sự): người mua chọn tướng cùng bậc; tướng đang có lên đầu, nhiều sao trước.
  const chooseRarity = o.good.shard && o.good.choose ? o.good.shard : null;
  const choices = useMemo(() => {
    if (!chooseRarity) return [];
    const list = shardChoices(chooseRarity, defaultContent(), gameNow());
    const rank = (id: string) => (state.heroes[id] ? 100 + state.heroes[id]!.star : 0);
    return [...list].sort((a, b) => rank(b) - rank(a));
  }, [chooseRarity, state.heroes]);
  const [pickHero, setPickHero] = useState<string | null>(null);
  const have = state.items[o.price.item] ?? 0;
  const equip = o.good.equip;
  const sets = useMemo(() => equipment.sets.filter(s => !s.event), []);
  // Bộ cố định của món (equip.set): không cần chọn bộ, chỉ chọn ô khi choose.
  const fixedSet = equip?.set ?? null;
  const [set, setSet] = useState<string | null>(fixedSet);
  const [slot, setSlot] = useState<SlotChoice>(RANDOM_SLOT);

  // Số mua tối đa để gợi ý trên thanh kéo: lượt còn, số mua nổi, ô kho trống (trang bị). Ít nhất 1 để thanh không vỡ.
  const afford = Math.floor(have / Math.max(1, o.price.qty));
  const caps = [o.left ?? MAX_PER_BUY, afford, equip ? bagFree(state) : MAX_PER_BUY, MAX_PER_BUY];
  const max = Math.max(1, Math.min(...caps));
  const [count, setCount] = useState(1);
  const n = Math.min(count, max);
  const total = o.price.qty * n;
  const lack = Math.max(0, total - have);

  const soldOut = o.left === 0;
  const bagFull = !!equip && bagFree(state) === 0;
  const needSet = !!equip?.choose && !set;
  const priceName = itemDef(o.price.item).name;
  const block = soldOut ? 'Món này hết hàng trong kỳ'
    : bagFull ? 'Kho trang bị đầy, phân rã bớt rồi mua'
    : lack > 0 ? `Thiếu ${fmt(lack)} ${priceName}`
    : needSet ? 'Chọn một bộ trước đã'
    : chooseRarity && !pickHero ? 'Chọn một tướng trước đã' : '';

  const confirm = () => {
    onBuy(o, n, block, equip?.choose && !fixedSet ? set ?? undefined : undefined, equip?.choose && slot !== RANDOM_SLOT ? slot : undefined, pickHero ?? undefined);
  };

  const heroKey = o.heroId ?? pickHero ?? undefined;
  const hero = heroKey ? content.heroes[heroKey] : undefined;
  const chosen = set ? sets.find(s => s.id === set) : undefined;

  return (
    <Modal onClose={onClose} testId="shop-buy">
      <div className="shop-buy panel">
        <div className="shop-buy-head">
          <OfferArt offer={o} tier={tier} size={72} />
          <div className="min-w-0 flex-1">
            <div className="shop-buy-name font-display">{offerName(o, tier)}</div>
            {hero && (
              <div className="text-[12px] font-extrabold" style={{ color: SHARD_COLOR[hero.rarity] }}>
                {hero.rarity} {content.factions[hero.faction]?.name ?? ''}
                <span className="text-muted">, {state.heroes[heroKey!] ? 'đã có tướng' : 'chưa có tướng'}</span>
              </div>
            )}
            {equip && (
              <div className="text-[12px] font-extrabold" style={{ color: equip.rarity ? equipRarityColor(equip.rarity) : undefined }}>
                {equip.rarity ? equipRarityById[equip.rarity]?.name : 'Phẩm ngẫu nhiên'} bậc T{tier}
              </div>
            )}
            <div className="mt-0.5 text-[11px] font-bold text-muted">
              Mỗi lượt nhận {equip ? '1 món' : `x${fmt(o.qty)}`}
              {(o.item ?? (heroKey ? `manh_${heroKey}` : undefined)) && <>, đang có <span className="num text-cream">{fmt(state.items[o.item ?? `manh_${heroKey}`] ?? 0)}</span></>}
            </div>
          </div>
        </div>

        <p className="shop-buy-desc">{describe(o, hero?.name)}</p>

        {chooseRarity && (
          <div className="shop-heroes" data-testid="shop-heroes">
            <div className="shop-buy-label">Chọn tướng {chooseRarity}</div>
            <div className="shop-hero-grid no-scrollbar">
              {choices.map(id => (
                <button key={id} type="button" data-sfx="none" data-testid={`shop-hero-${id}`}
                  className={`shop-hero ${pickHero === id ? 'is-on' : ''}`} onClick={() => { shopSfx.tab(); setPickHero(id); }}>
                  <Portrait heroId={id} className="shop-hero-face" />
                  <span className="shop-hero-name">{content.heroes[id]?.name ?? id}</span>
                  <span className="shop-hero-own">{state.heroes[id] ? `${state.heroes[id]!.star} sao` : 'chưa có'}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {equip?.choose && (
          <div className="shop-sets" data-testid="shop-sets">
            <div className="shop-buy-label">{fixedSet ? `Bộ ${chosen?.name ?? fixedSet}` : 'Chọn bộ'}</div>
            {!fixedSet && <div className="shop-set-grid">
              {sets.map(s => (
                <button key={s.id} type="button" data-sfx="none" data-testid={`shop-set-${s.id}`}
                  className={`shop-set ${set === s.id ? 'is-on' : ''}`} style={{ '--set': setColor(s.id) } as CSSProperties}
                  onClick={() => { shopSfx.tab(); setSet(s.id); }}>
                  <span className="shop-set-dot" />{s.name}
                </button>
              ))}
            </div>}
            {chosen ? (
              <div className="shop-set-info">
                <div className="eq-set-line"><span className="eq-set-count">2 món</span><span>{chosen.two.desc}</span></div>
                <div className="eq-set-line"><span className="eq-set-count">4 món</span><span>{chosen.four.desc}</span></div>
              </div>
            ) : (
              <div className="shop-set-info text-muted">Bấm một bộ để xem hiệu ứng 2 món và 4 món.</div>
            )}
            <div className="shop-buy-label mt-2">Ô trang bị</div>
            <Segmented<SlotChoice> value={slot} onChange={setSlot} testId={v => `shop-eqslot-${v}`}
              options={[{ value: RANDOM_SLOT, label: 'Ngẫu nhiên' }, ...EQUIP_SLOTS.map(s => ({ value: s as SlotChoice, label: slotName(s) }))]} />
          </div>
        )}

        {!soldOut && (
          <div className="shop-qty">
            <div className="shop-buy-label">
              Số lượt {o.left !== null && <span className="text-muted">(còn {o.left} lượt)</span>}
            </div>
            <div className="shop-qty-row">
              <StoneButton size="sm" className="shop-qty-step" disabled={n <= 1} onClick={() => setCount(Math.max(1, n - 1))} aria-label="Bớt một">-</StoneButton>
              <input type="range" className="shop-qty-range" min={1} max={max} step={1} value={n} disabled={max <= 1}
                style={{ '--fill': `${max > 1 ? ((n - 1) / (max - 1)) * 100 : 100}%` } as CSSProperties}
                onChange={e => setCount(Number(e.target.value))} aria-label="Số lượt mua" data-testid="shop-qty" />
              <StoneButton size="sm" className="shop-qty-step" disabled={n >= max} onClick={() => setCount(Math.min(max, n + 1))} aria-label="Thêm một">+</StoneButton>
              <StoneButton size="sm" className="shop-qty-max" disabled={n >= max} onClick={() => setCount(max)} data-testid="shop-qty-max">Tối đa</StoneButton>
            </div>
            <div className="shop-qty-n num" data-testid="shop-qty-n">x{n}</div>
          </div>
        )}

        <div className="shop-total">
          <span className="text-muted">Tổng</span>
          <PriceIcon item={o.price.item} size={24} />
          <span className={`num ${lack > 0 ? 'text-lose' : 'text-gold'}`} data-testid="shop-total">{fmt(total)}</span>
          <span className="ml-auto text-[11px] text-muted">Có <span className="num text-cream">{fmt(have)}</span></span>
        </div>
        {block && <div className="shop-block" data-testid="shop-block">{block}</div>}

        <div className="mt-3 flex gap-2">
          <Button tone="dark" className="flex-1" sfx="back" onClick={onClose} data-testid="shop-buy-close">Đóng</Button>
          <Button tone="gold" className="flex-1" sfx="none" disabled={soldOut || paying} onClick={confirm} data-testid="shop-buy-ok">
            {soldOut ? 'Hết hàng' : paying ? 'Đang mua' : 'Mua'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/** Dòng mô tả trong khung mua. */
function describe(o: ShopOffer, heroName?: string): string {
  if (o.heroId) return `Mảnh riêng của ${heroName ?? o.heroId}. Gom đủ mảnh để mở tướng hoặc nâng sao.`;
  if (o.good.shard && o.good.choose) {
    return heroName
      ? `Mảnh riêng của ${heroName}. Gom đủ mảnh để mở tướng hoặc nâng sao.`
      : `Mảnh riêng của một tướng ${o.good.shard} bạn chọn bên dưới. Tướng chỉ có ở banner giới hạn thì không bán.`;
  }
  const eq = o.good.equip;
  if (eq) {
    if (eq.set) {
      const name = equipment.sets.find(x => x.id === eq.set)?.name ?? eq.set;
      return eq.choose
        ? `Rèn ngay lúc mua, luôn ra bộ ${name}. Ô trang bị chọn được hoặc để ngẫu nhiên, dòng phụ quay ngẫu nhiên.`
        : `Rèn ngay lúc mua, luôn ra bộ ${name}. Ô và dòng phụ ngẫu nhiên.`;
    }
    return eq.choose
      ? 'Rèn ngay lúc mua theo bộ bạn chọn. Ô trang bị chọn được hoặc để ngẫu nhiên, dòng phụ quay ngẫu nhiên.'
      : 'Rèn ngay lúc mua: bộ, ô và dòng phụ ngẫu nhiên.';
  }
  return o.item ? itemDef(o.item).desc ?? '' : '';
}
