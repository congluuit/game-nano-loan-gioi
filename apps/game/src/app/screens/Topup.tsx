// Màn Nạp. Mở bằng openTopup của store; focusTopup trước đó để mở đúng tab và
// cuộn tới mục (màn Pass gọi focusTopup('pass')). Tông Giấy Mực (kit), lớp riêng ở topup.css (tiền tố tp-).
// Từ trên xuống: dải VIP (dấu cấp, thanh tới cấp kế, bấm sang tab VIP); câu giới thiệu và dấu "Bản thử"; bốn tab:
//   - Ưu đãi: Nạp Đầu (Lữ Bố, câu hài, Đi nạp hoặc Nhận), Thẻ Tháng (còn ngày, nhận kim cương hôm nay, mua hoặc gia hạn),
//     Pass Mùa (hai gói), Quỹ Trưởng Thành (mốc theo ải), Bỏ Quảng Cáo.
//   - Kim cương: gói kim cương có nhãn lần đầu gấp đôi.
//   - Gói: Gói Ngày, Tuần, Tháng kèm lượt còn trong kỳ.
//   - VIP: cấp, thanh, quyền lợi đang có, mười mốc với quyền lợi mới và quà mốc nhận một lần.
// Nút Mua mở hộp xác nhận (bản giả ghi rõ bản thử, monetizeTextOf().topup.fake) rồi mua qua purchaseProvider() (xem khối
// App ngay dưới); bản giả vẫn gửi dispatch({ kind: 'grant_product', product }, { purchased: true }). Lệnh khác: claim_first_topup,
// claim_monthly, claim_fund { index }, claim_vip { level }. Dữ liệu topupView(state, { now: gameNow(), content }) của @nxt/core.
// Âm: topupSfx.buy khi mua xong, topupSfx.vipUp khi lên cấp VIP, topupSfx.daily khi nhận Thẻ Tháng, Quỹ, quà VIP, Nạp Đầu.
// Thưởng hiện bằng showReward. Màn không tự kiểm tra luật: nút Mua theo ProductView.available, lý do từ chối lấy từ lỗi của core.
// Icon art ở public/ui/events/manifest.json (khóa icon_topup, icon_vip, icon_pass, badge_pass_premium); thiếu thì không vẽ.
// data-testid: topup, topup-fake, topup-vip-strip, topup-tab-<tab>, topup-first, topup-first-claim, topup-monthly,
// topup-monthly-claim, topup-pass, topup-fund, topup-fund-claim-<i>, topup-noads, product-<id>, topup-buy-<id>, topup-confirm,
// topup-confirm-ok, topup-vip-<cấp>, topup-vip-claim-<cấp>.
// Nút Mua gọi purchaseProvider.buy(id) (platform/index.ts). grant 'local' (bản giả, offline) chạy
// grant_product với purchased như cũ; grant 'server' (RevenueCat, cổng web) thì refreshState rồi chờ purchases[gói].total tăng mới
// hiện thưởng. Cổng web rời trang: mốc trước khi mua giữ ở sessionStorage (nxt-topup-mark), App gọi resumeWebPurchase lúc quay về
// rồi queuePurchaseResult(r) và mở màn này. Đang mua thì khóa mọi nút giá. Dấu "Bản thử" chỉ hiện khi nhà cung cấp là fake.
// iOS có nút Khôi phục giao dịch (restore rồi refreshState). data-testid thêm: topup-restore, topup-busy.
// Task prod-fallback: nhà cung cấp 'none' (production chưa có cổng, không được dùng bản giả, xem platform/policy.ts) thì mọi nút giá
// thành nút khóa "Sắp mở" (data-closed), dòng giới thiệu đổi thành CLOSED_NOTE kèm dấu topup-closed; VIP, Pass, Quỹ, Nạp Đầu vẫn
// xem và nhận quà như thường.
// Beta test: nhà cung cấp 'beta' (Admin bật Beta, platform/index.ts chọn trước mọi bản khác kể cả 'none') thì một lần
// bấm nút giá là mua luôn, không mở hộp xác nhận; nút ghi betaText().buy, dòng giới thiệu là betaText().intro kèm dấu "Bản Beta"
// Server cấp ngay (grant 'server') nên đi tiếp luồng finishServer như cổng web. Cờ live đổi lúc đang mở màn thì
// chọn lại nhà cung cấp (onLive).
// Tab Trang phục (gói kind skin): ảnh thẻ skin 3:4 (SkinCardImg), tên skin và tướng, giá hay dấu "Đã có", nút
// Thử mở Phòng Thay Đồ ở màn Tướng (openWardrobe). Mua xong gói skin thì chiếu màn mở skin mới (SkinUnlock) thay popup thưởng.
// focusTopup('skins') mở thẳng tab này. Ảnh thẻ và nút Thử mở lớp phủ Xem thử (SkinPreview: tranh, động tác, chiêu) có nút Mua;
// queueSkinBuy(gói) trước khi mở màn (Phòng Thay Đồ bấm Mua trong Xem thử) thì màn mở sẵn tab này và bắt đầu mua gói đó.
// data-testid: topup-tab-skins, topup-skins, product-<id>, topup-skin-try-<id>.
// Gói chưa ra mắt (release.json product) và gói skin của skin chưa ra mắt (release.json skin)
// không hiện ở mọi tab, không mua được kể cả qua queueSkinBuy. Đồng hồ là gameNow như topupView; luật bán thật vẫn ở core.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultContent, passOf, skinOfProduct, skinOwned, topupView, vipLevel } from '@nxt/core';
import type { PlayerState, ProductView, TopupView } from '@nxt/core';
import { content, itemDef, monetizeTextOf, stageDef } from '@nxt/data';
import type { Reward, VipPerks } from '@nxt/data';
import { platformId, purchaseProvider } from '../../platform';
import type { PurchaseProvider, PurchaseResult } from '../../platform';
import { refreshState } from '../../net/sync';
import { gameNow, selState, useGame } from '../store';
import { useAttnMotionOff } from '../attn';
import { Button, Modal, Toast, fmt, short, uiSfx } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { Portrait } from '../components/Portrait';
import { FirstTopupPopup } from '../components/FirstTopupPopup';
import { ItemIcon } from '../components/ItemIcon';
import { ScreenShell } from '../components/ScreenShell';
import { RedDot } from '../components/RedDot';
import { topupSfx } from '../../audio/events';
import './topup.css';
import { assetUrl } from '../../assets/url';
import { experimentVariants } from '../../net/experiments';
import { onLive } from '../../net/live';
import { roleScopedKey } from '../../net/role';
import { betaText } from '../../platform/beta';
import { SkinCardImg } from '../components/skin/SkinCard';
import { SkinUnlock } from '../components/skin/SkinUnlock';
import { SkinPreview } from '../components/skin/SkinPreview';
import { useMockSkin } from '../components/skin/mock';
import { sk } from '../components/skin/text';
import { skinTextOf } from '@nxt/data';
import { released } from './releaseUi';

// Dùng chung với màn Pass

/** Thay {khóa} trong chữ bằng giá trị. */
export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Thời gian còn: từ một ngày ghi "3 ngày 5 giờ", dưới một ngày ghi giờ:phút:giây. */
export function timeLeft(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  if (d > 0) return `${d} ngày ${h} giờ`;
  const m = Math.floor((s % 3600) / 60);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(s % 60)}`;
}

let artManifest: Promise<Record<string, string>> | null = null;
const artKnown: Record<string, string> = {};

/** Đọc public/ui/events/manifest.json một lần: khóa tới đường ảnh (chuỗi, hoặc object có src hay path). */
function loadArt(): Promise<Record<string, string>> {
  artManifest ??= fetch(assetUrl('/ui/events/manifest.json'))
    .then(r => (r.ok ? r.json() : {}))
    .then((m: Record<string, unknown>) => {
      for (const [k, v] of Object.entries(m ?? {})) {
        const src = typeof v === 'string' ? v : v && typeof v === 'object' ? (v as { src?: string; path?: string }).src ?? (v as { path?: string }).path : undefined;
        if (src) artKnown[k] = assetUrl(src.startsWith('/') ? src : `/ui/events/${src}`);
      }
      return artKnown;
    })
    .catch(() => artKnown);
  return artManifest;
}

/** Ảnh art sự kiện và quyền lợi theo khóa manifest; chưa có ảnh thì không vẽ gì (hoặc fallback). */
export function EventArt({ id, className = '', fallback = null }: { id: string; className?: string; fallback?: ReactNode }) {
  const [src, setSrc] = useState<string | undefined>(() => artKnown[id]);
  useEffect(() => {
    let live = true;
    void loadArt().then(k => { if (live) setSrc(k[id]); });
    return () => { live = false; };
  }, [id]);
  if (!src) return <>{fallback}</>;
  return <img src={src} alt="" draggable={false} className={`object-contain ${className}`} />;
}

type TopupTab = 'offers' | 'gems' | 'packs' | 'skins' | 'vip';
type Section = 'first' | 'monthly' | 'pass' | 'fund' | 'noads' | 'gems' | 'packs' | 'skins' | 'vip';
const SECTION_TAB: Record<Section, TopupTab> = {
  first: 'offers', monthly: 'offers', pass: 'offers', fund: 'offers', noads: 'offers', gems: 'gems', packs: 'packs', skins: 'skins', vip: 'vip'
};

/** Tab đang mở giữ qua các lần vào màn; focusTopup đặt tab và mục cần cuộn tới cho lần mở kế. */
let lastTab: TopupTab = 'offers';
let pendingSection: Section | null = null;
/** Gói skin chờ mua khi màn mở (Mua trong Xem thử ở Phòng Thay Đồ). */
let pendingSkinBuy: string | null = null;
export function queueSkinBuy(product: string) {
  pendingSkinBuy = product;
  focusTopup('skins');
}
export function focusTopup(section: Section) {
  lastTab = SECTION_TAB[section];
  pendingSection = section;
}

// Mua qua nhà cung cấp (27)

/** Mốc trước khi mua: purchases[gói].total và cấp VIP lúc bấm, để biết server đã cấp chưa và có lên VIP không. */
interface BuyMark { product: string; total: number; vip: number; first: boolean }
const MARK_KEY = 'nxt-topup-mark';
/** Khóa theo nhân vật đang chơi (net/role.ts). */
const markKey = () => roleScopedKey(MARK_KEY, sessionStorage);
/** Server cấp qua hàng đợi nên có thể chậm hơn lúc cổng báo xong: hỏi lại state tối đa từng này lần. */
const SETTLE_TRIES = 5;
const SETTLE_GAP_MS = 1500;

const totalOf = (s: PlayerState, product: string) => s.entitlements.purchases[product]?.total ?? 0;
const markOf = (s: PlayerState, pv: ProductView): BuyMark =>
  ({ product: pv.def.id, total: totalOf(s, pv.def.id), vip: vipLevel(s, defaultContent()), first: pv.firstDouble });

function saveMark(m: BuyMark): void {
  try { sessionStorage.setItem(markKey(), JSON.stringify(m)); } catch { /* bộ nhớ khóa: quay về chỉ báo chữ */ }
}
function takeMark(product: string): BuyMark | null {
  try {
    const key = markKey();
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    const m = raw ? (JSON.parse(raw) as BuyMark) : null;
    return m && m.product === product && typeof m.total === 'number' ? m : null;
  } catch {
    return null;
  }
}

/** Thưởng của gói như grant_product cấp: grants (kim cương nhân đôi lần đầu nếu có) cộng điểm VIP. */
function productReward(product: string, first: boolean): Reward {
  const gc = defaultContent();
  const def = gc.products.products.find(p => p.id === product);
  if (!def) return [];
  const grants = first && def.firstDouble ? def.grants.map(g => (g.item === 'kimcuong' ? { ...g, qty: g.qty * 2 } : g)) : def.grants;
  const vip = Math.floor(def.price * gc.products.vipPerVnd);
  return vip > 0 ? [...grants, { item: 'vip_exp', qty: vip }] : [...grants];
}

/** Kéo state server tới khi thấy gói đã cấp (purchases[gói].total tăng). Không có mốc thì kéo một lần. */
async function settleServer(mark: BuyMark | null): Promise<boolean> {
  for (let i = 0; i < (mark ? SETTLE_TRIES : 1); i++) {
    if (i > 0) await new Promise(r => setTimeout(r, SETTLE_GAP_MS));
    await refreshState();
    if (mark && totalOf(useGame.getState().state, mark.product) > mark.total) return true;
  }
  return false;
}

/** Kết quả mua chờ màn Nạp báo (cổng web quay về). App gọi rồi mở màn; màn đang mở thì nhận ngay. */
let queued: PurchaseResult | null = null;
let onQueued: (() => void) | null = null;
export function queuePurchaseResult(r: PurchaseResult): void {
  queued = r;
  onQueued?.();
}

/** Giá hiện trên nút (giá cửa hàng của RevenueCat nếu có) và gói đang mua (khóa mọi nút giá). */
const BuyCtx = createContext<{ price: (pv: ProductView) => string; busy: string | null; closed: boolean }>({ price: pv => vnd(pv.def.price), busy: null, closed: false });

/** Câu khi chưa mở bán (nhà cung cấp 'none'). */
const CLOSED_NOTE = 'Quầy nạp đang dọn hàng, sắp mở. VIP, Pass vẫn tích và nhận quà như thường.';

// Mảnh nhỏ

const vnd = (n: number) => `${fmt(n)} đ`;
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');

function RewardRow({ reward, size = 26, className = '' }: { reward: Reward; size?: number; className?: string }) {
  return (
    <span className={`tp-reward ${className}`}>
      {reward.map(r => (
        <span key={r.item} className="tp-reward-cell" title={itemDef(r.item).name}>
          <ItemIcon item={r.item} qty={r.qty} size={size} />
          <span className="num">{short(r.qty)}</span>
        </span>
      ))}
    </span>
  );
}

/** Dấu son "Đã mua", "Đã nhận". */
function Stamp({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`tp-stamp ${className}`}>{children}</span>;
}

/** Lượt còn của gói: "Hôm nay còn 1". */
function limitLabel(pv: ProductView): string {
  const l = pv.def.limit;
  if (!l || pv.left === null) return '';
  return fill(monetizeTextOf().topup.limit[l.per], { n: pv.left });
}

/** Nút giá của gói: mua được thì nút vàng ghi giá, không thì dấu lý do. */
function BuyButton({ pv, onBuy, tone = 'gold', block, shine }: { pv: ProductView | undefined; onBuy: (pv: ProductView) => void; tone?: 'gold' | 'son' | 'ngoc'; block?: boolean; shine?: boolean }) {
  const { price, busy, closed } = useContext(BuyCtx);
  if (!pv) return null;
  if (!pv.available) {
    return <span className="tp-blocked" data-testid={`topup-buy-${pv.def.id}`} data-blocked="1">{pv.block || monetizeTextOf().topup.bought}</span>;
  }
  if (closed) {
    return (
      <Button tone="dark" size="sm" sfx="none" block={block} disabled data-testid={`topup-buy-${pv.def.id}`} data-closed="1" className="tp-price tp-closed">
        <span>Sắp mở</span>
      </Button>
    );
  }
  return (
    <Button tone={tone} size="sm" sfx="none" block={block} disabled={busy !== null} onClick={() => { uiSfx(); onBuy(pv); }}
      data-testid={`topup-buy-${pv.def.id}`} data-busy={busy === pv.def.id || undefined} className={`tp-price ${shine && busy === null ? 'fx-shine' : ''}`}>
      {busy === pv.def.id ? <span>Đang xử lý</span> : <span className="num">{price(pv)}</span>}
    </Button>
  );
}

/** Chữ quyền lợi VIP: "Tốc độ x2", "Treo máy thêm 4 giờ". */
function perkLabels(perks: VipPerks | Required<VipPerks>): string[] {
  const t = monetizeTextOf().vip.perks;
  const out: string[] = [];
  if (perks.speed2) out.push(t.speed2);
  if (perks.speed3) out.push(t.speed3);
  if (perks.skip) out.push(t.skip);
  if (perks.idleHours) out.push(fill(t.idleHours, { n: perks.idleHours }));
  if (perks.quickExtra) out.push(fill(t.quickExtra, { n: perks.quickExtra }));
  return out;
}

/** Câu chào theo cấp VIP (vip.lines chia đều mười cấp). */
function vipLine(level: number): string {
  const lines = monetizeTextOf().vip.lines;
  if (level <= 0 || lines.length === 0) return '';
  const max = defaultContent().vip.levels.length;
  return lines[Math.min(lines.length - 1, Math.floor(((level - 1) * lines.length) / Math.max(1, max)))] ?? '';
}

function VipSeal({ level, size = 'md' }: { level: number; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`tp-vip-seal is-${size} ${level > 0 ? '' : 'is-zero'}`}>
      <span className="tp-vip-seal-cap">VIP</span>
      <span className="tp-vip-seal-n num">{level}</span>
    </span>
  );
}

function vipProgress(v: TopupView['vip']): { pct: number; label: string } {
  const t = monetizeTextOf().vip;
  if (!v.next) return { pct: 1, label: 'Đã tới VIP cao nhất' };
  const levels = defaultContent().vip.levels;
  const base = levels.find(l => l.level === v.level)?.exp ?? 0;
  const span = Math.max(1, v.next.exp - base);
  return { pct: Math.min(1, Math.max(0, (v.exp - base) / span)), label: fill(t.next, { n: fmt(Math.max(0, v.next.exp - v.exp)), level: v.next.level }) };
}

// Hộp xác nhận thanh toán giả

function BuyDialog({ pv, mode, onConfirm, onClose }: { pv: ProductView; mode: PurchaseProvider['id']; onConfirm: () => void; onClose: () => void }) {
  const text = monetizeTextOf();
  const { price } = useContext(BuyCtx);
  const gc = defaultContent();
  const t = text.products[pv.def.id];
  const vip = Math.floor(pv.def.price * gc.products.vipPerVnd);
  const grants = pv.firstDouble ? pv.def.grants.map(g => (g.item === 'kimcuong' ? { ...g, qty: g.qty * 2 } : g)) : pv.def.grants;
  const lim = limitLabel(pv);
  return (
    <Modal onClose={onClose} testId="topup-confirm">
      <div className="panel panel-gold frame-corners tp-confirm">
        <div className="ribbon">{t?.name ?? pv.def.id}</div>
        <div className="paper tp-confirm-body">
          <p className="tp-confirm-desc">{t?.desc ?? ''}</p>
          {grants.length > 0 && (
            <div className="tp-confirm-row">
              <span className="tp-confirm-label">Nhận ngay</span>
              <RewardRow reward={grants} size={30} />
            </div>
          )}
          {pv.firstDouble && <div className="tp-confirm-double">{text.topup.firstDouble}</div>}
          <div className="tp-confirm-row">
            <span className="tp-confirm-label">Điểm VIP</span>
            <b className="num">+{fmt(vip)}</b>
          </div>
          {lim && <div className="tp-confirm-row"><span className="tp-confirm-label">Lượt</span><b>{lim}</b></div>}
          <div className="tp-confirm-price">
            <span className="tp-confirm-label">Giá</span>
            <b className="num">{price(pv)}</b>
          </div>
        </div>
        {mode === 'fake' && <div className="tp-fake-seal" data-testid="topup-confirm-fake">{text.topup.fake}</div>}
        {mode === 'web' && <p className="tp-confirm-note">Game mở trang thanh toán, trả xong sẽ tự quay về đây.</p>}
        {mode === 'revenuecat' && <p className="tp-confirm-note">Thanh toán qua cửa hàng của máy, quà về túi khi cửa hàng báo xong.</p>}
        <div className="mt-3 flex gap-2">
          <Button tone="dark" className="flex-1" sfx="back" onClick={onClose}>Thôi</Button>
          <Button tone="gold" className="flex-[2]" sfx="none" onClick={onConfirm} data-testid="topup-confirm-ok">{mode === 'fake' ? 'Thanh toán thử' : 'Thanh toán'}</Button>
        </div>
      </div>
    </Modal>
  );
}

// Màn

export function Topup() {
  const state = useGame(selState);
  const still = useAttnMotionOff();
  const { dispatch, showReward, openPass } = useGame.getState();
  const gc = useMemo(() => defaultContent(), []);
  const [now, setNow] = useState(() => gameNow());
  const viewNow = Math.max(now, gameNow());
  const view = topupView(state, { now: viewNow, content: gc, ext: { experiments: experimentVariants() } }); // Ngưỡng Nạp Đầu theo nhóm
  // Chỉ gói đã ra mắt (gói skin còn xét ngày ra mắt của skin).
  const products = view.products.filter(p => {
    if (!released('product', p.def.id, viewNow)) return false;
    const skin = skinOfProduct(p.def.id);
    return !skin || released('skin', skin.id, viewNow);
  });
  const text = monetizeTextOf();
  const toast = useRef<ToastHandle>(null);
  const body = useRef<HTMLDivElement>(null);
  const [tab, setTabState] = useState<TopupTab>(lastTab);
  const [buying, setBuying] = useState<ProductView | null>(null);
  const [firstOpen, setFirstOpen] = useState(false);
  /** Skin vừa mua, chiếu màn mở skin mới; gói skin đang xem thử. */
  const [unlockSkin, setUnlockSkin] = useState<string | null>(null);
  const [preview, setPreview] = useState<ProductView | null>(null);
  useMockSkin();
  const [liveTick, setLiveTick] = useState(0);
  useEffect(() => onLive(() => setLiveTick(t => t + 1)), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const provider = useMemo(() => purchaseProvider(), [liveTick]);
  const beta = provider.id === 'beta';
  /** Gói đang mua ('restore' khi đang khôi phục): khóa mọi nút giá. */
  const [busy, setBusy] = useState<string | null>(null);
  const [priceTick, setPriceTick] = useState(0);
  const buyCtx = useMemo(() => ({
    price: (p: ProductView) => (provider.id === 'beta' ? betaText().buy : provider.priceLabel?.(p.def.id) ?? vnd(p.def.price)),
    busy,
    closed: provider.id === 'none',
    tick: priceTick
  }), [provider, busy, priceTick]);

  // RevenueCat: cấu hình SDK, đăng nhập theo phiên và nạp giá cửa hàng khi mở màn; nạp xong vẽ lại để nút ghi giá địa phương.
  useEffect(() => {
    if (provider.id !== 'revenuecat') return;
    let live = true;
    void provider.ready().then(() => { if (live) setPriceTick(t => t + 1); });
    return () => { live = false; };
  }, [provider]);

  // Cổng web quay về (App gọi resumeWebPurchase rồi queuePurchaseResult): báo kết quả ở màn này.
  useEffect(() => {
    const drain = () => {
      const r = queued;
      queued = null;
      if (!r) return;
      if (r.ok) {
        setBusy(r.product || 'pay');
        void finishServer(r.product, takeMark(r.product)).finally(() => setBusy(null));
      } else if (!r.cancelled) {
        takeMark(r.product);
        fail(r.error || 'Thanh toán chưa xong.');
      } else {
        takeMark(r.product);
      }
    };
    onQueued = drain;
    drain();
    return () => { if (onQueued === drain) onQueued = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ngày đổi lúc đang mở màn (Thẻ Tháng nhận lại, lượt Gói Ngày): tính lại mỗi phút là đủ.
  useEffect(() => {
    const t = setInterval(() => setNow(gameNow()), 30_000);
    return () => clearInterval(t);
  }, []);

  const setTab = (t: TopupTab) => {
    lastTab = t;
    setTabState(t);
    body.current?.scrollTo({ top: 0 });
  };

  // focusTopup: cuộn tới mục đã hẹn sau lần vẽ đầu.
  useLayoutEffect(() => {
    const s = pendingSection;
    pendingSection = null;
    if (!s) return;
    body.current?.querySelector(`[data-section="${s}"]`)?.scrollIntoView({ block: 'start' });
  }, []);

  const pv = (id: string) => products.find(p => p.def.id === id);
  const nameOf = (id: string) => text.products[id]?.name ?? id;
  const fail = (err: string) => { uiSfx(); toast.current?.show(<span className="text-lose">{reason(err)}</span>); };

  /** Mua xong: âm, báo lên VIP hay đã mở gói không có quà, rồi popup thưởng. */
  const celebrate = (product: string, vipBefore: number, vipAfter: number, reward: Reward) => {
    topupSfx.buy();
    // Gói trang phục: màn mở skin mới thay popup thưởng (điểm VIP vẫn báo bằng dòng lên VIP).
    const skin = skinOfProduct(product);
    if (skin) {
      if (vipAfter > vipBefore) {
        topupSfx.vipUp(vipAfter);
        toast.current?.show(`Lên ${fill(text.vip.level, { level: vipAfter })}. ${vipLine(vipAfter)}`, 2800);
      }
      setUnlockSkin(skin.id);
      return;
    }
    if (vipAfter > vipBefore) {
      topupSfx.vipUp(vipAfter);
      toast.current?.show(`Lên ${fill(text.vip.level, { level: vipAfter })}. ${vipLine(vipAfter)}`, 2800);
    } else if (reward.length === 0 || reward.every(r => r.item === 'vip_exp')) {
      toast.current?.show(`Đã mở ${nameOf(product)}`);
    }
    showReward(reward);
  };

  /** Server cấp (RevenueCat, cổng web): kéo state tới khi thấy gói, chưa thấy thì báo quà sẽ tự về. */
  const finishServer = async (product: string, mark: BuyMark | null) => {
    const granted = await settleServer(mark);
    if (granted && mark) {
      celebrate(product, mark.vip, vipLevel(useGame.getState().state, gc), productReward(product, mark.first));
      return;
    }
    topupSfx.buy();
    toast.current?.show(mark
      ? `${provider.id === 'beta' ? 'Đã nhận' : 'Đã thanh toán'} ${nameOf(product)}. Máy chủ đang cấp quà, lát nữa vào lại màn Nạp là thấy.`
      : `Đã mua ${nameOf(product)}. Quà đã về túi.`, 3200);
  };

  const confirmBuy = () => {
    const p = buying;
    setBuying(null);
    if (p) void buyNow(p);
  };

  /** Nút giá: Beta mua ngay một lần bấm, bản khác mở hộp xác nhận. */
  const inflight = useRef(false);
  const startBuy = (p: ProductView) => {
    if (provider.id !== 'beta') { setBuying(p); return; }
    // Bấm hai lần liền trước khi kịp vẽ lại: chỉ một lệnh mua.
    if (inflight.current) return;
    inflight.current = true;
    void buyNow(p).finally(() => { inflight.current = false; });
  };

  const buyNow = async (p: ProductView) => {
    if (busy) return;
    const id = p.def.id;
    // Gói đã hết lượt hay đã có quyền lợi thì nút không hiện; kiểm lại theo state mới nhất vì server từ chối sau khi đã trừ tiền.
    const fresh = topupView(useGame.getState().state, { now: gameNow(), content: gc }).products.find(x => x.def.id === id);
    if (!fresh?.available) { fail(fresh?.block || text.topup.bought); return; }
    const mark = markOf(useGame.getState().state, fresh);
    if (provider.id === 'web') saveMark(mark);
    setBusy(id);
    let r: PurchaseResult;
    try {
      r = await provider.buy(id);
    } catch (e) {
      r = { ok: false, product: id, error: e instanceof Error ? e.message : String(e) };
    }
    if (r.ok && r.grant !== 'server') {
      setBusy(null);
      const d = dispatch({ kind: 'grant_product', product: id }, { purchased: true });
      if (!d.ok) { fail(d.error); return; }
      celebrate(id, mark.vip, vipLevel(d.state, gc), d.result.reward);
      return;
    }
    if (r.ok) {
      await finishServer(id, mark);
      setBusy(null);
      return;
    }
    setBusy(null);
    if (!r.cancelled) fail(r.error || 'Chưa mua được, thử lại sau nhé.');
  };

  // Mua trong Xem thử ở Phòng Thay Đồ hẹn gói, màn mở thì bắt đầu mua luôn (hộp xác nhận hay Beta một bấm).
  useEffect(() => {
    const id = pendingSkinBuy;
    pendingSkinBuy = null;
    const p = id ? products.find(x => x.def.id === id) : undefined;
    if (p?.available && provider.id !== 'none') startBuy(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restore = async () => {
    if (busy || !provider.restore) return;
    setBusy('restore');
    try {
      await provider.restore();
      await refreshState();
      toast.current?.show('Đã khôi phục giao dịch. Gói đã mua mà chưa nhận sẽ về túi.', 3000);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Chưa khôi phục được, thử lại sau nhé.');
    } finally {
      setBusy(null);
    }
  };

  const claim = (cmd: Parameters<typeof dispatch>[0], done?: string) => {
    const r = dispatch(cmd);
    if (!r.ok) { fail(r.error); return; }
    topupSfx.daily();
    if (done) toast.current?.show(done);
    showReward(r.result.reward);
  };

  const fundReady = view.fund.owned ? view.fund.milestones.filter(m => m.reached && !m.claimed).length : 0;
  const offersDot = view.firstTopup.claimable > 0 || view.monthly.canClaim || fundReady > 0;
  const vipDot = view.vip.claimable.length > 0;
  const gems = products.filter(p => p.def.kind === 'gems');
  // Gói lễ (ProductDef.holiday, chỉ bày khi lễ đang chạy) lên đầu tab Gói.
  const packs = products.filter(p => p.def.kind === 'pack').sort((a, b) => Number(!!b.def.holiday) - Number(!!a.def.holiday));
  const skinPacks = products.filter(p => p.def.kind === 'skin');
  const prog = vipProgress(view.vip);

  return (
    <BuyCtx.Provider value={buyCtx}>
    {/* Khung màn con; năm tab Nạp xuống hàng đáy cạnh nút Về. */}
    <ScreenShell className={`tp-screen ${still ? 'is-still' : ''}`} title={text.topup.title} scroll={false}
      tabs={[
        { id: 'offers', label: 'Ưu đãi', dot: offersDot, testId: 'topup-tab-offers' },
        { id: 'gems', label: 'Kim cương', testId: 'topup-tab-gems' },
        { id: 'packs', label: 'Gói', testId: 'topup-tab-packs' },
        { id: 'skins', label: sk('topupTab'), testId: 'topup-tab-skins' },
        { id: 'vip', label: 'VIP', dot: vipDot, testId: 'topup-tab-vip' }
      ]}
      tab={tab} onTab={t => setTab(t as TopupTab)}>

      {/* Dải VIP */}
      <button type="button" className="panel tp-vip-strip mx-3" data-sfx="none" onClick={() => { uiSfx(); setTab('vip'); }} data-testid="topup-vip-strip">
        <EventArt id="icon_vip" className="tp-vip-strip-icon" fallback={<VipSeal level={view.vip.level} size="sm" />} />
        <span className="min-w-0 flex-1 text-left">
          <span className="flex items-baseline gap-1.5">
            <b className="font-brush text-[16px] leading-none text-gold">{fill(text.vip.level, { level: view.vip.level })}</b>
            <span className="tp-vip-strip-exp num">{fmt(view.vip.exp)} điểm</span>
          </span>
          <span className="tp-bar"><span className="tp-bar-fill" style={{ transform: `scaleX(${prog.pct.toFixed(4)})` }} /></span>
          <span className="tp-vip-strip-next">{prog.label}</span>
        </span>
        <RedDot on={vipDot} className="right-1 top-1" />
      </button>

      <div className="tp-intro mx-3">
        <span className="min-w-0 flex-1">{provider.id === 'none' ? CLOSED_NOTE : beta ? betaText().intro : text.topup.intro}</span>
        {provider.id === 'none' && <span className="tp-closed-tag" data-testid="topup-closed">Nạp sắp mở</span>}
        {provider.id === 'fake' && <span className="tp-fake" data-testid="topup-fake">{text.topup.fake}</span>}
        {beta && <span className="tp-beta" data-testid="topup-beta">{betaText().badge}</span>}
        {busy && <span className="tp-busy" data-testid="topup-busy">{busy === 'restore' ? 'Đang khôi phục' : 'Đang xử lý'}</span>}
      </div>

      <div ref={body} className="no-scrollbar tp-body mt-2 flex-1 overflow-y-auto px-3 pb-4" data-testid="topup" data-tab={tab} data-provider={provider.id}>
        {!view.unlocked && <div className="paper tp-empty">Màn Nạp chưa mở.</div>}

        {tab === 'offers' && (
          <>
            <FirstTopupCard view={view} onOpen={() => { uiSfx(); setFirstOpen(true); }} />
            <MonthlyCard view={view} pv={pv('the_thang')} onBuy={startBuy} onClaim={() => claim({ kind: 'claim_monthly' })} />
            <PassCard premium={passOf(state, now, gc).premium} items={[pv('pass_mua'), pv('pass_mua_plus')]}
              onBuy={startBuy} onOpenPass={() => { uiSfx(); openPass(); }} />
            <FundCard view={view} pv={pv('quy_truong_thanh')} cleared={state.campaign.cleared} onBuy={startBuy} onClaim={i => claim({ kind: 'claim_fund', index: i })} />
            <div className="panel tp-card" data-section="noads" data-testid="topup-noads">
              <div className="tp-card-head">
                <span className="tp-card-title font-brush">{text.noAds.title}</span>
                {view.noAds && <Stamp>Đã có</Stamp>}
              </div>
              <p className="tp-card-desc">{text.noAds.desc}</p>
              {!view.noAds && <div className="tp-card-foot"><span className="flex-1" /><BuyButton pv={pv('bo_quang_cao')} onBuy={startBuy} /></div>}
            </div>
          </>
        )}

        {tab === 'gems' && (
          <div data-section="gems">
            <div className="tp-gems">
              {gems.map(p => {
                const gem = p.def.grants.find(g => g.item === 'kimcuong')?.qty ?? 0;
                return (
                  <div key={p.def.id} className="paper tp-gem" data-testid={`product-${p.def.id}`}>
                    {p.firstDouble && <span className="tp-double">{text.topup.firstDouble}</span>}
                    {/* Ba hạt lấp lánh bay chậm quanh kim cương. */}
                    <span className="tp-gem-art">
                      <ItemIcon item="kimcuong" qty={gem} size={50} />
                      <i className="tp-spark" aria-hidden="true" /><i className="tp-spark" aria-hidden="true" /><i className="tp-spark" aria-hidden="true" />
                    </span>
                    <span className="tp-gem-name">{nameOf(p.def.id)}</span>
                    <span className="tp-gem-qty num">{fmt(gem)}{p.firstDouble && <span className="tp-gem-bonus"> +{fmt(gem)}</span>}</span>
                    <BuyButton pv={p} onBuy={startBuy} block shine />
                  </div>
                );
              })}
            </div>
            {gems.length === 0 && <div className="paper tp-empty">Chưa có gói kim cương.</div>}
            <p className="tp-foot">Nạp từ {vnd(view.firstTopup.minPrice)} là mở quà Nạp Đầu. Mỗi {fmt(1 / gc.products.vipPerVnd)} đ cộng 1 điểm VIP.</p>
          </div>
        )}

        {tab === 'packs' && (
          <div className="space-y-2.5" data-section="packs">
            {packs.map(p => {
              const lim = limitLabel(p);
              return (
                <div key={p.def.id} className={`panel tp-card tp-pack ${p.def.holiday ? 'tp-pack-holiday' : ''} ${p.available ? '' : 'is-sold'}`} data-testid={`product-${p.def.id}`}>
                  {p.def.holiday && <EventArt id={`le_${p.def.holiday}`} className="tp-pack-art" />}
                  <div className="tp-card-head">
                    <span className="tp-card-title font-brush">{nameOf(p.def.id)}</span>
                    {p.def.holiday && <span className="tp-pack-tag">Chỉ trong lễ</span>}
                    {lim && <span className={`tp-limit ${p.left === 0 ? 'is-zero' : ''}`}>{lim}</span>}
                  </div>
                  <p className="tp-card-desc">{text.products[p.def.id]?.desc}</p>
                  <div className="tp-card-foot">
                    <RewardRow reward={p.def.grants} size={30} className="flex-1" />
                    <BuyButton pv={p} onBuy={startBuy} />
                  </div>
                </div>
              );
            })}
            {packs.length === 0 && <div className="paper tp-empty">Chưa có gói nào.</div>}
          </div>
        )}

        {tab === 'skins' && (
          <div data-section="skins" data-testid="topup-skins">
            <p className="paper tp-skin-intro">{sk('topupIntro')}</p>
            <div className="tp-skins">
              {skinPacks.map(p => <SkinPackCard key={p.def.id} pv={p} state={state} onBuy={startBuy} onTry={() => setPreview(p)} />)}
            </div>
            {skinPacks.length === 0 && <div className="paper tp-empty">{sk('topupEmpty')}</div>}
          </div>
        )}

        {tab === 'vip' && <VipTab view={view} onClaim={lv => claim({ kind: 'claim_vip', level: lv })} />}

        {platformId() === 'ios' && provider.restore && (
          <div className="tp-restore-row">
            <button type="button" className="tp-link tp-restore" data-sfx="none" disabled={busy !== null}
              onClick={() => { uiSfx(); void restore(); }} data-testid="topup-restore">Khôi phục giao dịch</button>
          </div>
        )}
      </div>

      <Toast ref={toast} className="top-28" />
      {buying && provider.id !== 'none' && <BuyDialog pv={buying} mode={provider.id} onConfirm={() => void confirmBuy()} onClose={() => setBuying(null)} />}
      {preview && skinOfProduct(preview.def.id) && (
        <SkinPreview heroId={skinOfProduct(preview.def.id)!.heroId} skinId={skinOfProduct(preview.def.id)!.id} onClose={() => setPreview(null)}
          owned={skinOwned(state, skinOfProduct(preview.def.id)!.id)}
          buy={preview.available && provider.id !== 'none'
            ? { price: buyCtx.price(preview), disabled: busy !== null, onBuy: () => { const p = preview; setPreview(null); startBuy(p); } }
            : undefined} />
      )}
      {unlockSkin && <SkinUnlock skinId={unlockSkin} onDone={() => setUnlockSkin(null)} />}
      {firstOpen && <FirstTopupPopup onClose={() => setFirstOpen(false)} onGo={() => { setFirstOpen(false); setTab('gems'); }} />}
    </ScreenShell>
    </BuyCtx.Provider>
  );
}

// Tab Trang phục

/** Thẻ một gói skin: ảnh thẻ 3:4, tên skin, tướng, giá hay "Đã có"; ảnh và nút Thử mở lớp phủ Xem thử. */
function SkinPackCard({ pv, state, onBuy, onTry }: { pv: ProductView; state: PlayerState; onBuy: (pv: ProductView) => void; onTry: () => void }) {
  const def = skinOfProduct(pv.def.id);
  if (!def) return null;
  const text = skinTextOf(def.id);
  const owned = skinOwned(state, def.id);
  const hero = content.heroes[def.heroId];
  const tryOn = () => { uiSfx(); onTry(); };
  return (
    <div className={`panel tp-skin ${owned ? 'is-owned' : ''}`} data-testid={`product-${pv.def.id}`} style={{ '--sk-tint': def.tint } as React.CSSProperties}>
      <button type="button" data-sfx="none" className="tp-skin-art" onClick={tryOn} aria-label={`${sk('topupTry')} ${text.name}`}>
        <SkinCardImg heroId={def.heroId} skinId={def.id} />
      </button>
      <div className="tp-skin-name font-brush">{text.name}</div>
      <div className="tp-skin-hero">{hero?.name ?? def.heroId}{text.title ? `, ${text.title}` : ''}</div>
      <div className="tp-skin-foot">
        <Button tone="dark" size="sm" sfx="none" onClick={tryOn} data-testid={`topup-skin-try-${pv.def.id}`} className="tp-skin-try">{sk('topupTry')}</Button>
        {owned ? <span className="tp-skin-own">{sk('owned')}</span> : <BuyButton pv={pv} onBuy={onBuy} />}
      </div>
    </div>
  );
}

// Các khối ở tab Ưu đãi

/** Thẻ Nạp Đầu gọn: chân dung, câu đùa, một dòng trạng thái; chạm thẻ hay nút Xem mở FirstTopupPopup. */
function FirstTopupCard({ view, onOpen }: { view: TopupView; onOpen: () => void }) {
  const text = monetizeTextOf();
  const f = view.firstTopup;
  const hero = content.heroes[f.hero];
  const next = f.tiers.filter(t => t.status === 'wait').sort((x, y) => x.inDays - y.inDays)[0];
  const line = f.state === 0 ? `Đã nạp ${fmt(view.paid)}/${vnd(f.minPrice)}, nhận ${hero?.name ?? f.hero} và quà ba ngày`
    : f.claimable > 0 ? `Có ${f.claimable} mốc quà chờ nhận`
    : f.state === 1 && next ? (next.inDays <= 1 ? 'Mai có quà ngày kế' : `Quà kế mở sau ${next.inDays} ngày`)
    : 'Đã nhận đủ ba mốc';
  return (
    <button type="button" className={`panel panel-son frame-corners tp-first ${f.state === 2 ? 'is-done' : ''}`} data-sfx="none" onClick={onOpen}
      data-section="first" data-testid="topup-first" data-state={f.state}>
      <Portrait heroId={f.hero} className="tp-first-face" />
      <span className="min-w-0 flex-1 text-left">
        <span className="tp-card-head">
          <span className="tp-card-title font-brush">{text.firstTopup.title}</span>
          {f.state === 2 && <Stamp>Đã nhận</Stamp>}
        </span>
        <span className="tp-first-desc">{text.firstTopup.desc}</span>
        <span className="tp-first-line">{line}</span>
      </span>
      {/* Cả thẻ là nút nên "Xem" chỉ mượn mặt Ngọc Bài cỡ sm (không lồng button trong button). */}
      <span className="gb gb-ngoc gb-sm tp-first-open" aria-hidden><span className="gb-face" /><span className="gb-in">Xem</span><RedDot on={f.claimable > 0} /></span>
    </button>
  );
}

function MonthlyCard({ view, pv, onBuy, onClaim }: { view: TopupView; pv: ProductView | undefined; onBuy: (p: ProductView) => void; onClaim: () => void }) {
  const text = monetizeTextOf();
  const mc = defaultContent().products.monthlyCard;
  const m = view.monthly;
  const now = pv?.def.grants.find(g => g.item === 'kimcuong')?.qty ?? 0;
  return (
    <div className={`panel tp-card ${m.active ? 'panel-gold' : ''}`} data-section="monthly" data-testid="topup-monthly" data-active={m.active || undefined}>
      <div className="tp-card-head">
        <EventArt id="icon_monthly" className="tp-card-icon" />
        <span className="tp-card-title font-brush">{text.monthlyCard.title}</span>
        {m.active && <span className="tp-days">{fill(text.monthlyCard.left, { n: m.daysLeft })}</span>}
      </div>
      <p className="tp-card-desc">{text.monthlyCard.desc}</p>
      <div className="tp-perks">
        {now > 0 && <span className="tp-perk">Mua là có <b className="num">{fmt(now)}</b> kim cương</span>}
        <span className="tp-perk"><b className="num">{fmt(m.gemDaily)}</b> kim cương mỗi ngày, {mc.days} ngày</span>
        <span className="tp-perk">Treo máy thêm <b className="num">{mc.idleHours}</b> giờ</span>
        <span className="tp-perk">Thêm <b className="num">{mc.quickExtra}</b> lượt nhận nhanh</span>
      </div>
      <div className="tp-card-foot">
        {m.active
          ? m.canClaim
            ? <Button tone="gold" size="sm" sfx="none" className="relative flex-1" onClick={onClaim} data-testid="topup-monthly-claim">{fill(text.monthlyCard.daily, { n: m.gemDaily })}<RedDot /></Button>
            : <span className="tp-card-note flex-1" data-testid="topup-monthly-claimed">Hôm nay nhận rồi, mai quay lại.</span>
          : <span className="tp-card-note flex-1">{text.products['the_thang']?.desc}</span>}
        <BuyButton pv={pv} onBuy={onBuy} tone={m.active ? 'ngoc' : 'gold'} />
      </div>
      {m.active && pv?.available && <div className="tp-card-hint">Mua thêm thì cộng nối {mc.days} ngày.</div>}
    </div>
  );
}

function PassCard({ premium, items, onBuy, onOpenPass }: {
  premium: boolean; items: (ProductView | undefined)[]; onBuy: (p: ProductView) => void; onOpenPass: () => void;
}) {
  const text = monetizeTextOf();
  const list = items.filter((p): p is ProductView => !!p);
  return (
    <div className="panel tp-card" data-section="pass" data-testid="topup-pass">
      <div className="tp-card-head">
        <EventArt id="icon_pass" className="tp-card-icon" />
        <span className="tp-card-title font-brush">{text.pass.title}</span>
        {premium && <Stamp>Đã mở</Stamp>}
        <button type="button" className="tp-link" data-sfx="none" onClick={onOpenPass} data-testid="topup-open-pass">Xem pass</button>
      </div>
      <p className="tp-card-desc">{text.pass.intro}</p>
      <div className="space-y-1.5">
        {list.map(p => (
          <div key={p.def.id} className="paper tp-row" data-testid={`product-${p.def.id}`}>
            <span className="min-w-0 flex-1">
              <b className="block text-[13.5px] leading-tight">{text.products[p.def.id]?.name ?? p.def.id}</b>
              <span className="block text-[11.5px] font-bold leading-tight text-inkmuted">{text.products[p.def.id]?.desc}</span>
            </span>
            <BuyButton pv={p} onBuy={onBuy} tone="gold" />
          </div>
        ))}
      </div>
    </div>
  );
}

function FundCard({ view, pv, cleared, onBuy, onClaim }: {
  view: TopupView; pv: ProductView | undefined; cleared: number; onBuy: (p: ProductView) => void; onClaim: (index: number) => void;
}) {
  const text = monetizeTextOf();
  const f = view.fund;
  const total = f.milestones.reduce((s, m) => s + (m.reward.find(r => r.item === 'kimcuong')?.qty ?? 0), 0);
  return (
    <div className="panel tp-card" data-section="fund" data-testid="topup-fund" data-owned={f.owned || undefined}>
      <div className="tp-card-head">
        <span className="tp-card-title font-brush">{text.growthFund.title}</span>
        {f.owned && <Stamp>Đã mua</Stamp>}
        {total > 0 && <span className="tp-days">Tổng <span className="num">{fmt(total)}</span> kim cương</span>}
      </div>
      <p className="tp-card-desc">{text.growthFund.desc}</p>
      <div className="tp-fund">
        {f.milestones.map(m => {
          const ready = f.owned && m.reached && !m.claimed;
          return (
            <div key={m.index} className={`paper tp-fund-cell ${m.claimed ? 'is-done' : ready ? 'is-ready' : m.reached ? 'is-reached' : ''}`}>
              <span className="tp-fund-at">{fill(text.growthFund.at, { stage: stageDef(m.stage).label })}</span>
              <RewardRow reward={m.reward} size={24} />
              {m.claimed
                ? <Stamp className="is-sm">Đã nhận</Stamp>
                : ready
                  ? <Button tone="gold" size="sm" sfx="none" className="tp-fund-btn relative" onClick={() => onClaim(m.index)} data-testid={`topup-fund-claim-${m.index}`}>Nhận<RedDot /></Button>
                  : <span className="tp-fund-wait">{m.reached ? 'Mua quỹ để nhận' : 'Chưa qua'}</span>}
            </div>
          );
        })}
      </div>
      <div className="tp-card-foot">
        <span className="tp-card-note flex-1">Đang ở ải <b className="num">{cleared > 0 ? stageDef(cleared).label : 'chưa qua ải nào'}</b></span>
        {!f.owned && <BuyButton pv={pv} onBuy={onBuy} />}
      </div>
    </div>
  );
}

// Tab VIP

function VipTab({ view, onClaim }: { view: TopupView; onClaim: (level: number) => void }) {
  const text = monetizeTextOf();
  const v = view.vip;
  const levels = defaultContent().vip.levels;
  const prog = vipProgress(v);
  const have = perkLabels(v.perks);
  const line = vipLine(v.level);
  return (
    <div data-section="vip">
      <div className="panel panel-gold frame-corners tp-vip-head" data-testid="topup-vip-head">
        <VipSeal level={v.level} size="lg" />
        <div className="min-w-0 flex-1">
          {line && <div className="tp-vip-line font-brush">{line}</div>}
          <div className="tp-vip-exp"><span className="num text-gold">{fmt(v.exp)}</span> điểm VIP</div>
          <span className="tp-bar"><span className="tp-bar-fill" style={{ transform: `scaleX(${prog.pct.toFixed(4)})` }} /></span>
          <div className="tp-vip-next">{prog.label}</div>
        </div>
      </div>
      <p className="tp-foot mt-2">{text.vip.intro}</p>
      <div className="tp-vip-have">
        {have.length > 0 ? have.map(h => <span key={h} className="tp-perk is-on">{h}</span>) : <span className="tp-card-note">Chưa có quyền lợi VIP nào.</span>}
      </div>

      <div className="mt-2 space-y-2">
        {levels.map(l => {
          const claimed = v.claimed.includes(l.level);
          const ready = v.claimable.includes(l.level);
          const reached = v.level >= l.level;
          const perks = perkLabels(l.perks);
          return (
            <div key={l.level} className={`paper tp-vip-row ${reached ? 'is-reached' : ''} ${l.level === v.level ? 'is-here' : ''}`} data-testid={`topup-vip-${l.level}`}>
              <VipSeal level={l.level} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="tp-vip-row-exp">Từ <span className="num">{fmt(l.exp)}</span> điểm</span>
                {perks.length > 0
                  ? <span className="tp-vip-row-perks">{perks.map(p => <span key={p} className="tp-perk is-paper">{p}</span>)}</span>
                  : <span className="tp-vip-row-none">Thêm quà mốc</span>}
                <RewardRow reward={l.reward} size={22} className="mt-0.5" />
              </span>
              {claimed
                ? <Stamp className="is-sm">Đã nhận</Stamp>
                : ready
                  ? <Button tone="gold" size="sm" sfx="none" className="relative" onClick={() => onClaim(l.level)} data-testid={`topup-vip-claim-${l.level}`}>Nhận<RedDot /></Button>
                  : <span className="tp-vip-row-lock">{reached ? '' : 'Chưa đạt'}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
