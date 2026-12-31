// Rương treo máy ở màn Nhà (tách từ Home ở bước 0, treo máy v2 ở). Mọi số lấy từ idlePreview của
// @nxt/core, màn không tự tính. Đội hình chiến dịch "làm việc" trong IdleCrew (một canvas Pixi), vàng rơi khi nhận.
// Nhận nhanh hỏi xác nhận trước khi trừ kim cương; lượt đầu mỗi ngày miễn phí (idle.quick.free).
// useIdleActions gom các lệnh nhận để popup WelcomeBack (quay lại sau khi vắng) dùng chung. Quảng cáo nhân đôi ở là quảng cáo giả: đếm ngược vài giây,
// xong mới bấm nhận được, rồi dispatch claim_idle { ad: true } với adWatched (store cấp ctx.ad).
// Nút quảng cáo gọi adProvider (platform/index.ts). Bản fake (offline, chưa có mạng quảng cáo) giữ modal
// quảng cáo giả rồi gửi adWatched; AdMob, H5 Games Ads thì showRewarded('idle_double'), xong gửi claim_idle kèm adToken của server
// (không có token thì adWatched). Hết quảng cáo (noFill) báo xin lỗi, không trừ lượt. Nhạc tắt quanh lúc xem: phát sự kiện window
// 'nxt-ad-start', 'nxt-ad-end' (ads-web cũng phát), App.tsx nghe để hạ, trả âm lượng.
// Task prod-fallback: adProvider() là 'none' (production chưa có mạng quảng cáo, platform/policy.ts) thì không vẽ nút quảng cáo,
// nút Nhận nhanh chiếm cả hàng; đã mua Bỏ Quảng Cáo thì vẫn hiện nút "Tự nhân" (khóa, chỉ để báo) vì claim_idle tự nhân đôi.
// Có vàng chờ thì rương nhún và cứ 6 giây rung một đợt tăng dần, rương càng đầy
// rung càng mạnh (--amp); nhận xong thì rương bật lên, nắp hất ra sau, đồng xu bung khỏi miệng rương rồi bay về viên vàng ở đỉnh
// màn (reward-fly.ts). Rương vẽ bằng ChestFx (ba mảnh closed, body, lid). Tắt chuyển động (useAttnMotionOff, html.motion-off) thì đứng yên, không bay.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { defaultContent, idlePreview, unlockLabel } from '@nxt/core';
import type { Command, CommandResult, IdlePreview } from '@nxt/core';
import type { Reward } from '@nxt/data';
import { t } from '../../i18n';
import { tutorialEvent } from '../../story';
import { selState, useGame } from '../store';
import { adProvider } from '../../platform';
import type { AdResult } from '../../platform';
import type { CmdOpts } from '../../net/sync';
import { IdleCrew } from './IdleCrew';
import { ItemIcon } from './ItemIcon';
import { Bar, Button, Coin, fmt, Modal, Panel } from './ui';
import { flyRewards } from './reward-fly';
import { ChestFx } from './ChestFx';
import { useAttnMotionOff } from '../attn';
import './idle.css';
import { assetUrl } from '../../assets/url';

function useNow(ms: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

const hhmm = (ms: number) => {
  const m = Math.floor(ms / 60000);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const qtyOf = (r: Reward, item: string) => r.find(x => x.item === item)?.qty ?? 0;
/** Số mỗi phút: số lớn làm tròn, số lẻ (đá) giữ hai chữ số. */
const rate = (n: number) => (n >= 10 ? fmt(n) : n.toLocaleString('vi-VN', { maximumFractionDigits: 2 }));
/** Số đồng xu rơi theo lượng vàng nhận. */
const coinsFor = (gold: number) => Math.min(30, 8 + Math.round(Math.log10(Math.max(1, gold)) * 4));

/** Hàng icon thưởng (vàng, kinh nghiệm, đá) kèm số món trang bị kỳ vọng. */
function RewardRow({ reward, equip, size = 40 }: { reward: Reward; equip: number; size?: number }) {
  return (
    <div className="idle-rewards">
      {reward.map(r => <ItemIcon key={r.item} item={r.item} qty={r.qty} size={size} showQty />)}
      {equip >= 0.5 && <span className="idle-equip chip">khoảng {fmt(equip)} trang bị</span>}
    </div>
  );
}

const FAKE_ADS = [
  { brand: 'Nước Tăng Lực Thiên Thư', line: 'Uống một lon, treo máy gấp đôi. Tác dụng phụ: treo máy gấp đôi.' },
  { brand: 'Khóa Học Làm Giàu Từ Treo Máy', line: 'Học phí 0 đồng, học xong vẫn 0 đồng nhưng có chứng chỉ.' },
  { brand: 'Ghế Công Thái Học Lữ Bố', line: 'Ngồi êm tới mức quên luôn đang bị đánh lén.' },
  { brand: 'Ví Điện Tử Bát Giới Pay', line: 'Hoàn tiền 200% vào bụng. Bụng không trả lại.' }
];
const AD_SECONDS = 5;

/** Quảng cáo giả: đếm ngược, nút nhận khóa tới khi hết giờ. Thoát sớm thì không nhận gì. */
function FakeAd({ mult, onDone, onCancel }: { mult: number; onDone: () => void; onCancel: () => void }) {
  const [ad] = useState(() => FAKE_ADS[Math.floor(Math.random() * FAKE_ADS.length)]!);
  const [left, setLeft] = useState(AD_SECONDS);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft(l => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <Modal testId="idle-ad-modal">
      <Panel tone="son" title="Quảng cáo" corners className="p-4">
        <div className="idle-ad">
          <div className="idle-ad-tag">QC</div>
          <div className="title-brush text-[24px] text-gold">{ad.brand}</div>
          <div className="mt-1 text-sm font-bold text-inkbrown">{ad.line}</div>
          <div className="idle-ad-fine">Quảng cáo giả để thử. Bản native dùng mạng quảng cáo thật.</div>
        </div>
        <Bar value={(AD_SECONDS - left) / AD_SECONDS} kind="gold" className="mt-3 h-2.5" />
        <div className="mt-3 flex gap-2">
          <Button tone="ghost" size="sm" className="shrink-0 text-muted" onClick={onCancel} data-testid="idle-ad-cancel">Thoát</Button>
          <Button tone="gold" block disabled={left > 0} onClick={onDone} sfx="reward" data-testid="idle-ad-claim">
            {left > 0 ? `Bỏ qua sau ${left} giây` : `Nhận thưởng x${mult}`}
          </Button>
        </div>
      </Panel>
    </Modal>
  );
}

function QuickConfirm({ idle, gems, onOk, onCancel }: { idle: IdlePreview; gems: number; onOk: () => void; onCancel: () => void }) {
  const price = idle.quick.gem ?? 0;
  const short = gems < price;
  return (
    <Modal onClose={onCancel} testId="idle-quick-modal">
      <Panel tone="ngoc" corners title={`Nhận nhanh ${idle.quick.hours} giờ`} className="p-4">
        <div className="text-center text-sm font-bold text-muted">Nhận ngay {idle.quick.hours} giờ thưởng theo ải hiện tại. Rương đang treo vẫn giữ nguyên.</div>
        <div className="well mt-3 p-2.5">
          <RewardRow reward={idle.quick.reward} equip={idle.quick.equipExpected} size={44} />
        </div>
        <div className="mt-2 text-center text-[12px] font-bold text-muted">
          {idle.quick.cozyGold > 0 && <span className="block text-cream">{t('dorm.decor.idle', { n: fmt(idle.quick.cozyGold) })}</span>}
          Lượt còn hôm nay <span className="num text-cream">{idle.quick.left}</span> / {idle.quick.max}
        </div>
        <div className="mt-3 flex gap-2">
          <Button tone="dark" className="shrink-0" onClick={onCancel}>Thôi</Button>
          <Button tone="gold" block disabled={short} onClick={onOk} sfx="reward" data-testid="idle-quick-confirm">
            {price === 0
              ? 'Nhận miễn phí'
              : <span className="inline-flex items-center gap-1.5">Nhận với <ItemIcon item="kimcuong" size={22} /> <span className="num">{fmt(price)}</span></span>}
          </Button>
        </div>
        {short && <div className="mt-2 text-center text-[12px] font-bold text-lose">Thiếu kim cương: có {fmt(gems)}, cần {fmt(price)}.</div>}
      </Panel>
    </Modal>
  );
}

/**
 * Các lệnh nhận rương treo máy (Nhận, nhận nhanh, quảng cáo nhân đôi) dùng chung cho hộp IdleChest và popup WelcomeBack
 * chờ máy chủ, quảng cáo thật hay giả, hộp xác nhận nhận nhanh. after chạy khi lệnh xong; modalNode là hộp thoại cần
 * vẽ (đưa ra body bằng portal).
 */
export function useIdleActions(idle: IdlePreview, toast: (text: ReactNode) => void, after: (result: CommandResult, tag: string) => void) {
  const { dispatchAsync } = useGame.getState();
  const gems = useGame(s => s.state.items['kimcuong'] ?? 0);
  const [modal, setModal] = useState<'quick' | 'ad' | null>(null);
  /** Đang chờ máy chủ nhận rương (thưởng treo máy do server quay): khóa các nút nhận. */
  const [pending, setPending] = useState(false);

  /** Gửi lệnh nhận và chờ kết quả (offline chạy ngay ở máy); lỗi thì báo, xong thì diễn. */
  const run = async (cmd: Command, tag: string, opts?: CmdOpts) => {
    if (pending) return false;
    setPending(true);
    const r = await dispatchAsync(cmd, opts);
    setPending(false);
    if (!r.ok) { toast(r.error); return false; }
    after(r.result, tag);
    return true;
  };
  const claim = async () => {
    const done = await run({ kind: 'claim_idle' }, '');
    if (done) tutorialEvent({ kind: 'idle', action: 'claim' });
    return done;
  };
  const quick = () => {
    setModal(null);
    void run({ kind: 'quick_idle' }, idle.quick.gem === 0 ? ', nhận nhanh miễn phí' : ', nhận nhanh');
  };
  const adClaim = (opts: CmdOpts = { adWatched: true }) => {
    setModal(null);
    return run({ kind: 'claim_idle', ad: true }, `, nhân ${idle.ad.mult}`, opts);
  };
  /** Quảng cáo thật (AdMob, H5): xem xong mới gửi lệnh; bản fake mở modal quảng cáo giả như cũ. */
  const watchAd = async () => {
    const prov = adProvider();
    if (prov.id === 'fake') { setModal('ad'); return; }
    if (pending) return;
    setPending(true);
    window.dispatchEvent(new Event('nxt-ad-start'));
    let r: AdResult;
    try {
      r = await prov.showRewarded('idle_double');
    } catch (e) {
      r = { ok: false, error: e instanceof Error ? e.message : 'Quảng cáo gặp lỗi, thử lại sau nhé.' };
    } finally {
      window.dispatchEvent(new Event('nxt-ad-end'));
    }
    setPending(false);
    if (r.ok) void adClaim(r.token ? { adToken: r.token } : { adWatched: true });
    else if (r.noFill) toast('Hiện chưa có quảng cáo, thử lại sau nhé');
    else if (!r.cancelled && r.error) toast(r.error);
  };
  const noAdNet = useMemo(() => adProvider().id === 'none', []);
  const modalNode = modal ? createPortal(
    <div className="idle-portal">
      {modal === 'quick'
        ? <QuickConfirm idle={idle} gems={gems} onOk={quick} onCancel={() => setModal(null)} />
        : <FakeAd mult={idle.ad.mult} onDone={() => void adClaim()} onCancel={() => setModal(null)} />}
    </div>,
    document.body
  ) : null;
  return { pending, claim, openQuick: () => setModal('quick'), watchAd, noAdNet, modalNode };
}

export function IdleChest({ toast }: { toast: (text: ReactNode) => void }) {
  const state = useGame(selState);
  const { dispatch, showReward } = useGame.getState();
  const now = useNow(1000);
  const c = defaultContent();
  const idle = idlePreview(state, now, c);
  const gold = qtyOf(idle.reward, 'vang');
  const goldPerMinute = qtyOf(idle.perMinute, 'vang');
  const expPerMinute = qtyOf(idle.perMinute, 'kinhnghiem');
  const hasLoot = idle.reward.length > 0;
  const [burst, setBurst] = useState({ n: 0, coins: 18 });
  const heroIds = state.lineups.campaign.map(s => s.heroId);
  const chestRef = useRef<HTMLDivElement>(null);
  const motionOff = useAttnMotionOff();
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    if (!opening) return;
    const id = window.setTimeout(() => setOpening(false), 1300);
    return () => window.clearTimeout(id);
  }, [opening, burst.n]);
  /** Rương càng đầy rung càng mạnh: 0,6 khi vừa có vàng tới 1,4 khi đầy. */
  const amp = (0.6 + 0.8 * Math.min(1, idle.elapsedMs / Math.max(1, idle.capMs))).toFixed(2);

  /** Sau khi nhận: vàng rơi, rương nảy; có trang bị hoặc vật phẩm lạ thì popup, chỉ vàng và kinh nghiệm thì toast. */
  const after = (result: CommandResult, tag: string) => {
    const g = qtyOf(result.reward, 'vang');
    if (g > 0) setBurst(b => ({ n: b.n + 1, coins: coinsFor(g) }));
    // Đồng xu bung khỏi miệng rương (CSS, chest-fx-coins) rồi bay về viên vàng bằng flyTo của motion-kit (reward-fly.ts).
    const box = chestRef.current?.getBoundingClientRect();
    if (g > 0) setOpening(true);
    if (g > 0 && box && !motionOff) {
      const mouth = { left: box.left + box.width * 0.2, top: box.top + box.height * 0.3, width: box.width * 0.6, height: box.height * 0.2 };
      window.setTimeout(() => {
        void flyRewards([{ item: 'vang', rect: mouth, count: Math.min(12, Math.max(6, Math.round(coinsFor(g) / 2))) }], { ms: 520, size: 22 });
      }, 260);
    }
    const equips = result.equips ?? [];
    const extra = result.reward.some(x => x.item !== 'vang' && x.item !== 'kinhnghiem');
    const overflow = Number(result.meta?.overflow ?? 0);
    // Có rương bật và xu bay thì popup thưởng chờ hết nhịp đó (0,6 giây) mới hiện, để thấy rương.
    if (equips.length > 0 || extra) {
      if (g > 0 && !motionOff) window.setTimeout(() => showReward(result.reward, equips), 600);
      else showReward(result.reward, equips);
    }
    toast(overflow > 0
      ? `Kho đầy, ${overflow} món rơi đã phân rã thành bụi. Dọn kho đi chủ tướng.`
      : g > 0
        ? <span className="flex items-center gap-1.5"><Coin className="w-5" />+{fmt(g)} vàng{tag}. Treo máy là nghề.</span>
        : 'Rương trống. Treo thêm chút nữa.');
  };

  const { pending, claim, openQuick, watchAd, noAdNet, modalNode } = useIdleActions(idle, toast, after);
  const showAd = idle.autoDouble || !noAdNet;
  const quickOff = pending || !idle.quick.unlocked || idle.quick.gem === null;
  const adOff = pending || !idle.ad.unlocked || idle.ad.left <= 0 || !hasLoot || idle.autoDouble;

  return (
    <Panel tone="gold" title="Rương treo máy" corners className="p-3">
      <div className="idle-stage">
        <IdleCrew heroIds={heroIds} burst={burst.n} coins={burst.coins} />
        <div ref={chestRef} data-testid="idle-chest" className={`idle-chest ${opening ? 'is-opening' : hasLoot && !pending ? 'is-waiting' : ''}`}>
          <ChestFx phase={opening ? 'open' : hasLoot && !pending ? 'wait' : 'idle'} amp={Number(amp)} still={motionOff} />
        </div>
        <div className="idle-stage-gold">
          <Coin className="w-6" />
          <span className="font-display sticker-sm num text-[24px] text-gold" data-testid="idle-gold">{fmt(gold)}</span>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-bold text-muted">
        <span>Mỗi phút: <span className="num text-cream">{rate(goldPerMinute)}</span> vàng, <span className="num text-cream">{rate(expPerMinute)}</span> kinh nghiệm</span>
        {idle.cozyGold > 0 && <span className="num text-cream" data-testid="idle-cozy">{t('dorm.decor.idle', { n: fmt(idle.cozyGold) })}</span>}
      </div>
      <Bar value={idle.elapsedMs / idle.capMs} kind="gold" className="mt-1 h-3" />
      <div className="mt-0.5 flex justify-between text-[11px] font-bold text-muted">
        <span>Đã treo <span className="num text-cream">{hhmm(idle.elapsedMs)}</span> / {hhmm(idle.capMs)}{idle.full && <span className="text-lose">, rương đầy</span>}</span>
        <span>Chứa tối đa {Math.round(idle.capMs / 3_600_000)} giờ</span>
      </div>

      {/* Hàng icon luôn gắn theo các loại thưởng của ải (số 0 khi rương trống), không gắn lại mỗi lần nhận. */}
      <div className="well mt-2 p-2" data-testid="idle-rewards">
        <RewardRow reward={idle.perMinute.map(x => ({ item: x.item, qty: qtyOf(idle.reward, x.item) }))} equip={idle.equipExpected} />
      </div>

      <div className="mt-2.5 flex gap-2">
        <Button tone="gold" block shine={gold > 0} disabled={!hasLoot || pending} onClick={() => void claim()} sfx="reward" data-testid="claim" data-tutorial="idle-chest">{pending ? 'Đang nhận' : 'Nhận'}</Button>
        {import.meta.env.DEV && (
          <Button tone="ghost" size="sm" className="shrink-0 text-xs text-muted" onClick={() => dispatch({ kind: 'dev_skip_time', ms: 3600_000 })} title="Chỉ có ở bản dev">Tua 1 giờ</Button>
        )}
      </div>
      <div className={`mt-2 grid gap-2 ${showAd ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <Button tone={idle.quick.unlocked ? 'ngoc' : 'dark'} size="sm" disabled={quickOff} onClick={openQuick} data-testid="idle-quick" className="idle-sub-btn">
          <span className="idle-sub-title">Nhận nhanh {idle.quick.hours} giờ</span>
          <span className="idle-sub-note">
            {!idle.quick.unlocked ? unlockLabel('idle_quick', c)
              : idle.quick.gem === null ? 'Hết lượt hôm nay'
                : idle.quick.gem === 0 ? <span data-testid="idle-quick-free">Miễn phí, còn {idle.quick.left}/{idle.quick.max}</span>
                : <><ItemIcon item="kimcuong" size={16} /><span className="num">{fmt(idle.quick.gem)}</span><span className="ml-1">còn {idle.quick.left}/{idle.quick.max}</span></>}
          </span>
        </Button>
        {showAd && <Button tone={idle.ad.unlocked ? 'gold' : 'dark'} size="sm" disabled={adOff} onClick={() => void watchAd()} data-testid="idle-ad" className="idle-sub-btn">
          <span className="idle-sub-title">{idle.autoDouble ? `Tự nhân ${idle.ad.mult}` : `Quảng cáo x${idle.ad.mult}`}</span>
          <span className="idle-sub-note">
            {idle.autoDouble ? 'Bỏ Quảng Cáo: mỗi lần nhận tự nhân đôi'
              : !idle.ad.unlocked ? unlockLabel('idle_ad', c)
              : idle.ad.left <= 0 ? 'Hết lượt hôm nay'
                : `Nhân đôi lần nhận, còn ${idle.ad.left}/${idle.ad.max}`}
          </span>
        </Button>}
      </div>

      {/* Hộp thoại phủ cả màn: Panel và khung cuộn của Nhà đều có position, nên đưa ra body bằng portal. */}
      {modalNode}
    </Panel>
  );
}
