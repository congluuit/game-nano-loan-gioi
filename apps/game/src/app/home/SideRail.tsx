// Lớp cố định trên bản đồ màn Nhà (bố cục học ui-ref-1-nha, xoay khác): một hàng
// icon ưu đãi không khung thu gọn được (OfferRow, dưới HUD đỉnh), cột phải banner sự kiện dọc (ảnh banner) và cột
// icon tròn mực không nhãn (SideRail, nhãn chỉ hiện khi mở).
// Không đọc store: Home tính sẵn mục, chấm đỏ, mốc hết hạn rồi truyền vào. Icon ưu đãi là ảnh art-events qua EventArt.
// Offer-fx.css: mỗi 4 đến 6 giây một icon có chấm đỏ nổ chùm tia mực vàng nhạt 0,8 giây,
// một lần chỉ một icon; banner dọc thỉnh thoảng có vệt sáng lướt. Tắt theo useAttnMotionOff.
import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { RedDot } from '../components/RedDot';
import { GameIcon } from '../components/GameIcon';
import type { GameIconId } from '../components/GameIcon';
import { EventArt } from '../screens/Topup';
import { FitText } from '../components/FitText';
import { useEventArt } from '../components/EventCard';
import { useAttnMotionOff } from '../attn';
import './offer-fx.css';

/** Đồng hồ đếm ngược gọn: "2 ngày 4 giờ", "3 giờ 12 phút", "12 phút 30 giây". */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} ngày ${h} giờ`;
  if (h > 0) return `${h} giờ ${m} phút`;
  return `${m} phút ${s % 60} giây`;
}

/** Đồng hồ một vế cho chỗ hẹp (banner dọc 62 đến 78px): "4 ngày", "3 giờ", "12 phút". */
export function countdownShort(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} ngày`;
  if (h > 0) return `${h} giờ`;
  return `${m} phút`;
}

export interface OfferItem {
  key: string;
  /** Khóa ảnh trong public/ui/events/manifest.json. */
  art: string;
  label: string;
  /** Mốc hết hạn (ms giờ game). Chỉ còn dưới 24 giờ mới hiện đồng hồ 9px dưới nhãn. */
  endsAt?: number;
  dot?: boolean;
  testId?: string;
  onClick: () => void;
}

/** Hàng ưu đãi tối đa sáu icon; từ thứ 7 trở đi chỉ còn ở màn Sự kiện. */
export const OFFER_MAX = 6;
/** Đồng hồ chỉ hiện khi còn dưới một ngày, dạng gọn "18:38" (giờ:phút) cho vừa 9px dưới icon 46px. */
const OFFER_CLOCK_MS = 24 * 3600_000;
const clockShort = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60000));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** Trạng thái thu gọn hàng ưu đãi nhớ ở localStorage (settings của core chưa có chỗ, store ngoài vùng). */
const OFFER_FOLD_KEY = 'nxt-home-offers-fold';
const readFold = () => { try { return localStorage.getItem(OFFER_FOLD_KEY) === '1'; } catch { return false; } };
const writeFold = (v: boolean) => { try { localStorage.setItem(OFFER_FOLD_KEY, v ? '1' : '0'); } catch { /* chế độ riêng tư */ } };

const BURST_MS = 800;
const BURST_GAP_MS = 4000;
const BURST_JITTER_MS = 2000;

/** Chùm tia: 12 tia dài ngắn xen kẽ, 6 hạt mực bắn chéo giữa các tia. Góc và độ dài cố định nên mọi lần nổ giống nhau. */
const RAYS = Array.from({ length: 12 }, (_, i) => ({ a: i * 30 + (i % 2 ? 8 : 0), l: i % 3 === 0 ? 1 : i % 3 === 1 ? 0.7 : 0.85 }));
const DOTS = Array.from({ length: 6 }, (_, i) => ({ a: i * 60 + 22, d: i % 2 ? 40 : 50 }));

function OfferBurst() {
  return (
    <span className="offer-burst" aria-hidden data-testid="offer-burst">
      <span className="offer-burst-ring" />
      {RAYS.map((r, i) => <i key={i} className="offer-ray" style={{ '--a': `${r.a}deg`, '--l': r.l } as CSSProperties} />)}
      {DOTS.map((d, i) => <i key={`d${i}`} className="offer-dot" style={{ '--a': `${d.a}deg`, '--d': `${d.d}px` } as CSSProperties} />)}
    </span>
  );
}

/** Chọn icon nổ: mỗi 4 đến 6 giây một icon có chấm đỏ (không có thì icon đầu), khác icon vừa nổ nếu còn icon khác. n đổi mỗi lần để dựng lại chùm. */
function useOfferBurst(items: OfferItem[], off: boolean) {
  const [burst, setBurst] = useState<{ key: string; n: number } | null>(null);
  // Không icon nào có chấm đỏ thì nổ icon đầu (ở Nhà là Nạp Đầu, như ưu đãi nạp ở game tham khảo).
  const dotted = items.filter(o => o.dot);
  const dotKeys = (dotted.length ? dotted : items.slice(0, 1)).map(o => o.key).join('|');
  useEffect(() => {
    setBurst(null);
    if (off || !dotKeys) return;
    const keys = dotKeys.split('|');
    let last = '';
    let n = 0;
    let t = 0;
    let end = 0;
    const plan = (first: boolean) => {
      t = window.setTimeout(fire, (first ? 1200 : BURST_GAP_MS) + Math.random() * BURST_JITTER_MS);
    };
    const fire = () => {
      if (!document.hidden) {
        const pool = keys.length > 1 ? keys.filter(k => k !== last) : keys;
        last = pool[Math.floor(Math.random() * pool.length)]!;
        setBurst({ key: last, n: ++n });
        end = window.setTimeout(() => setBurst(null), BURST_MS);
      }
      plan(false);
    };
    plan(true);
    return () => { window.clearTimeout(t); window.clearTimeout(end); };
  }, [dotKeys, off]);
  return burst;
}

/**
 * Một hàng tối đa sáu icon 46px không khung, nhãn thư pháp ngà viền mực, đồng hồ chỉ khi còn dưới 24 giờ, chấm son. Nút mũi
 * tên ở đầu hàng thu gọn hàng (nhớ ở localStorage); thu gọn thì chỉ còn mũi tên. Giữ lớp .home-offers (HomeCrew né bóng chat)
 * và testId home-offers; HomeMap đo .home-mid nên hàng thu gọn thì mặt nạ biển tên công trình tự dời lên.
 */
export function OfferRow({ items, now }: { items: OfferItem[]; now: number }) {
  const shown = items.slice(0, OFFER_MAX);
  const [fold, setFold] = useState(readFold);
  const off = useAttnMotionOff();
  const burst = useOfferBurst(fold ? [] : shown, off);
  const toggle = () => setFold(f => { writeFold(!f); return !f; });
  const anyDot = shown.some(o => o.dot);
  return (
    <div className={`home-offers ${fold ? 'is-fold' : ''}`} data-testid="home-offers">
      <button type="button" className="home-offers-toggle" onClick={toggle} aria-expanded={!fold}
        aria-label={fold ? 'Mở hàng ưu đãi' : 'Thu hàng ưu đãi'} data-testid="home-offers-toggle">
        <GameIcon id={fold ? 'ui_expand' : 'ui_collapse'} size={18} label={fold ? 'Mở' : 'Thu'} />
        <RedDot on={fold && anyDot} className="-right-1 -top-1" />
      </button>
      {!fold && shown.map(o => {
        const left = o.endsAt === undefined ? Infinity : o.endsAt - now;
        return (
          <button key={o.key} type="button" className="home-offer" onClick={o.onClick} data-testid={o.testId}>
            <span className={`home-offer-icon${burst?.key === o.key ? ' is-burst' : ''}`}>
              <EventArt id={o.art} className="h-full w-full" fallback={<span className="home-offer-ph" />} />
              {burst?.key === o.key && <OfferBurst key={burst.n} />}
              <RedDot on={!!o.dot} className="right-0 top-0 z-[2]" />
            </span>
            <FitText className="home-offer-label font-brush" min={8.5}>{o.label}</FitText>
            {left < OFFER_CLOCK_MS && <span className="home-offer-note num">{clockShort(left)}</span>}
          </button>
        );
      })}
    </div>
  );
}

export interface RailBanner {
  key: string;
  /** Khóa art trong public/ui/events/manifest.json. Có bản dọc <art>_tall (sinh riêng cho khung 3:4) thì lấp đầy khung;
   *  chưa có thì dùng ảnh ngang 3:1, canh về phía cụm chính bên phải (banner_header.txt đặt cụm chính ở 60 phần trăm phải). */
  art?: string;
  title: string;
  note?: string;
  dot?: boolean;
  onClick: () => void;
}

export interface RailIcon {
  key: string;
  icon: GameIconId;
  label: string;
  dot?: boolean;
  testId?: string;
  onClick: () => void;
}

function BannerArt({ art }: { art?: string }) {
  const tall = useEventArt(art ? `${art}_tall` : undefined);
  const wide = useEventArt(art);
  const src = tall ?? wide;
  return (
    <span className={`home-banner-art ${tall ? 'is-tall' : ''}`} style={src ? { backgroundImage: `url(${src})` } : undefined}
      data-testid={art ? `home-banner-art-${art}` : undefined} />
  );
}

/** Cột icon tự thu lại sau chừng này mili giây không chạm. */
const RAIL_IDLE_MS = 6000;

/**
 * Cột phải: banner sự kiện dọc ở trên (cạnh hàng ưu đãi), cột icon tròn mực ở góc dưới phải.:
 * đóng mặc định, chỉ còn tab chevron sát mép phải (chấm đỏ khi có mục cần xem) vì công trình bên phải bản đồ nằm ở x 76 đến
 * 86 phần trăm; chạm tab thì cả cột trượt ra: icon tròn mực 36px kèm nhãn thư pháp bên trái, tự thu sau RAIL_IDLE_MS hoặc
 * khi chạm lại tab (phải đóng mở được cả cột, không chỉ bật tắt nhãn).
 */
export function SideRail({ banners, icons, children }: { banners: RailBanner[]; icons: RailIcon[]; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [touch, setTouch] = useState(0);
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setOpen(false), RAIL_IDLE_MS);
    return () => window.clearTimeout(t);
  }, [open, touch]);
  const anyDot = icons.some(r => r.dot);
  const still = useAttnMotionOff();
  return (
    <>
      {banners.length > 0 && (
        <div className="home-banners" data-testid="home-banners">
          {banners.map((b, i) => (
            <button key={b.key} type="button" className="home-banner" onClick={b.onClick} data-testid={`home-banner-${b.key}`}>
              <BannerArt art={b.art} />
              {/* Vệt sáng lướt qua banner, chu kỳ dài, mỗi banner lệch pha để không lướt cùng lúc với nhau. */}
              {!still && <span className="home-banner-sheen" aria-hidden style={{ '--sheen-delay': `${-(i * 4.3 + 2)}s` } as CSSProperties} />}
              <span className="home-banner-title font-brush">{b.title}</span>
              {b.note && <span className="home-banner-note num">{b.note}</span>}
              <RedDot on={!!b.dot} className="-right-1 -top-1" />
            </button>
          ))}
        </div>
      )}
      <button type="button" className={`home-rail-tab ${open ? 'is-open' : ''}`} onClick={() => setOpen(o => !o)}
        aria-expanded={open} aria-label={open ? 'Thu cột' : 'Mở cột'} data-testid="home-rail-tab">
        <span className="home-rail-chev" aria-hidden />
        <RedDot on={anyDot && !open} className="-left-1 -top-1" />
      </button>
      <div className={`home-rail ${open ? 'is-open' : ''}`} data-testid="home-rail" aria-hidden={!open}
        onPointerDown={() => setTouch(n => n + 1)}>
        {icons.map(r => (
          <button key={r.key} type="button" className="home-rail-btn" onClick={() => { setOpen(false); r.onClick(); }}
            data-testid={r.testId} tabIndex={open ? 0 : -1}>
            <span className="home-rail-label font-brush">{r.label}</span>
            <span className="home-rail-disc">
              <GameIcon id={r.icon} size={28} label={r.label} />
              <RedDot on={!!r.dot} className="-right-1 -top-1" />
            </span>
          </button>
        ))}
        {children}
      </div>
    </>
  );
}
