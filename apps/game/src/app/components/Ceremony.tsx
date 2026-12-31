// Khuôn màn lễ chung (ưu tiên 5): Đột Phá, Lên sao, Thức tỉnh, Siêu Việt,
// Lên hạng đấu trường, Lên tầng tháp, Cường hóa mốc đều chạy chung một nền và một nhịp, chỉ đổi chữ tiêu đề và khối nội dung.
// Nhịp (ms, khớp ceremony.css): 0 tối màn, 200 nền lễ hiện, 300 cột giấy ngà mờ mọc dọc giữa, 400 chữ thư pháp dập vào giữa
// (130 đến 150% về 100%, rung một khung), 760 chữ thu lên phần trên và mây ngà cuộn ra hai bên, 820 chớp ngà nhẹ,
// 1000 đến 1400 khối nội dung hiện từ dưới mây, mỗi phần tử .cer-item cách nhau 70 ms (đặt --i), 1500 "Chạm để đóng".
// Chạm trong lúc chiếu thì nhảy tới cảnh cuối, chạm lần nữa thì đóng (mờ 260 ms) rồi gọi onDone đúng một lần; autoClose (ms)
// thì tự đóng. Không có nút xác nhận.
// Phủ: mặc định absolute kín khung cha (màn Tháp, nền Modal); mount="screen" thì dựng vào body, cố định cột 480 px giữa
// màn (dùng khi chỗ gọi là khung nhỏ, ví dụ thẻ món của EnhanceFx). Nền lễ là một ảnh dùng chung
// (public/ui/ux/ceremony/ceremony_bg.webp), đổi bằng prop bg; thiếu ảnh thì còn nền đá mực và vệt mực vẽ bằng CSS.
// Giảm chuyển động (useStillMotion của InkSweep: settings.reduceMotion, quality low, prefers-reduced-motion; thêm
// data-reduce-motion trên gốc hoặc data-reduced-motion ở tổ tiên): không dập, không mây, không chớp; mọi phần chỉ mờ vào.
// Chữ dập dùng StampText của InkSweep (140% về 100% trong STAMP_MS, trễ 400 ms), khung .cer-title-wrap lo phần thu lên.
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { StampText, useStillMotion } from './InkSweep';
import './ceremony.css';
import { assetUrl } from '../../assets/url';

export const CEREMONY_BG = assetUrl('/ui/ux/ceremony/ceremony_bg.webp');

/** Thời gian (ms), khớp ceremony.css: intro là lúc mọi animation hữu hạn đã xong; out là lúc mờ đi khi đóng. */
export const CEREMONY_MS = { intro: 1500, reduced: 420, out: 260 } as const;

export interface CeremonyProps {
  /** Chữ thư pháp lớn: "Lên Sao", "Đột Phá", "Tầng 10". */
  title: ReactNode;
  /** Dòng nhỏ trên dải mực ở đỉnh (tên tướng, tên tháp); không bắt buộc. */
  kicker?: ReactNode;
  /** Khối nội dung hiện từ dưới mây. Bọc từng phần trong CeremonyItem (hoặc lớp .cer-item với --i) để bật lần lượt. */
  content?: ReactNode;
  onDone: () => void;
  /** Ảnh nền lễ; mặc định CEREMONY_BG. */
  bg?: string;
  /** Màu nhấn của màn (vạch, nhãn, quầng nhẹ); mặc định kim nhũ. */
  accent?: string;
  /** Tự đóng sau bấy nhiêu ms kể từ lúc mở; không ghi thì chờ chạm. */
  autoClose?: number;
  /** "inline": absolute kín khung cha (mặc định). "screen": dựng vào body, cột giữa màn. */
  mount?: 'inline' | 'screen';
  /** Chữ gợi ý dưới đáy. */
  hint?: string;
  /** Gọi một lần khi chữ dập chạm (để màn gọi phát tiếng đúng nhịp); chạm bỏ qua trước đó thì gọi ngay. */
  onStamp?: () => void;
  /** Mốc riêng của màn gọi (ví dụ tiếng nện lúc huy hiệu chạm): chạy ở at ms (giảm chuyển động: reducedAt, mặc định at),
   *  chạm bỏ qua trước đó thì chạy ngay; mỗi mốc chạy đúng một lần, đóng trước thì thôi. */
  cues?: CeremonyCue[];
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
  testId?: string;
  /** Thuộc tính data-* thêm vào gốc (giữ data-testid, data-rank... của màn cũ). */
  data?: Record<string, string>;
}

export interface CeremonyCue { at: number; reducedAt?: number; run: () => void }

/** Lúc chữ dập chạm (ms): StampText trễ 400 cộng STAMP_MS 180. */
export const CEREMONY_STAMP_AT = { full: 580, reduced: 0 } as const;

export function ceremonyReduced(el: Element | null) {
  if (el?.closest('[data-reduced-motion],[data-reduce-motion]')) return true;
  if (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-reduce-motion')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let preloaded = '';
/** Nạp sẵn nền lễ (màn gọi có thể gọi khi mở để khung đầu không trống). */
export function preloadCeremony(bg = CEREMONY_BG) {
  if (preloaded === bg || typeof Image === 'undefined') return;
  preloaded = bg;
  new Image().src = bg;
}

/** Mây ngà cuộn: một dải mây dẹt có hai cuộn xoắn ở đầu, vẽ bằng SVG (không cần ảnh). */
function Cloud({ side }: { side: 'l' | 'r' }) {
  return (
    <svg className={`cer-cloud cer-cloud-${side}`} viewBox="0 0 220 70" aria-hidden="true">
      <path className="cer-cloud-body" d="M8,52 C10,36 30,30 44,38 C46,22 70,16 82,30 C92,12 124,12 132,30 C144,18 170,22 172,38 C188,32 210,40 212,54 C180,60 40,62 8,52 Z" />
      <path className="cer-cloud-curl" d="M44,38 C40,30 48,24 54,28 C59,31 56,38 50,37 M132,30 C128,22 138,17 143,22 C147,27 141,32 137,29 M172,38 C170,31 178,28 182,32" />
      <path className="cer-cloud-tail" d="M212,54 C200,62 186,62 176,58 M8,52 C2,46 4,40 10,40" />
    </svg>
  );
}

export function Ceremony({
  title, kicker, content, onDone, bg = CEREMONY_BG, accent, autoClose, mount = 'inline', hint = 'Chạm để đóng',
  onStamp, cues, className = '', style, ariaLabel, testId, data
}: CeremonyProps) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useStillMotion();
  const [reduced, setReduced] = useState(still);
  const [phase, setPhase] = useState<'play' | 'out' | 'done'>('play');
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const cueRef = useRef<CeremonyCue[]>([]);
  cueRef.current = [{ at: CEREMONY_STAMP_AT.full, reducedAt: CEREMONY_STAMP_AT.reduced, run: () => onStamp?.() }, ...(cues ?? [])];
  const fired = useRef(new Set<number>());
  const timers = useRef<number[]>([]);
  const closing = useRef(false);
  const start = useRef(0);

  const fire = (i: number) => {
    if (fired.current.has(i) || closing.current) return;
    fired.current.add(i);
    cueRef.current[i]?.run();
  };
  const fireAll = () => cueRef.current.forEach((_, i) => fire(i));
  const clearTimers = () => { timers.current.forEach(t => window.clearTimeout(t)); timers.current = []; };

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    clearTimers();
    setPhase('out');
    window.setTimeout(() => { setPhase('done'); doneRef.current(); }, CEREMONY_MS.out);
  };

  // Layout effect: biết reduced motion trước khi vẽ khung đầu. Hẹn giờ thay animationend để vẫn chạy khi tab nền.
  useLayoutEffect(() => {
    preloadCeremony(bg);
    const red = still || ceremonyReduced(ref.current);
    setReduced(red);
    start.current = performance.now();
    timers.current = cueRef.current.map((c, i) => window.setTimeout(() => fire(i), red ? (c.reducedAt ?? c.at) : c.at));
    if (autoClose) timers.current.push(window.setTimeout(close, Math.max(autoClose, red ? CEREMONY_MS.reduced : CEREMONY_MS.intro)));
    return clearTimers;
  }, []);

  if (phase === 'done') return null;

  const tap = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    const intro = reduced ? CEREMONY_MS.reduced : CEREMONY_MS.intro;
    if (performance.now() - start.current < intro - 80) {
      // Nhảy tới cảnh cuối: kết thúc mọi animation hữu hạn (mây trôi, gợi ý nhấp nháy là vô hạn thì để nguyên).
      for (const a of ref.current?.getAnimations({ subtree: true }) ?? []) {
        const end = a.effect?.getComputedTiming().endTime;
        if (typeof end === 'number' && Number.isFinite(end)) a.finish();
      }
      start.current = -1e9;
      fireAll();
      return;
    }
    close();
  };

  const dataAttrs = Object.fromEntries(Object.entries(data ?? {}).map(([k, v]) => [`data-${k}`, v]));
  const cls = `cer${mount === 'screen' ? ' cer-screen' : ''}${reduced ? ' cer-reduced' : ''}${phase === 'out' ? ' is-out' : ''} ${className}`;
  const node = (
    <div ref={ref} className={cls} style={{ ...(accent ? { '--cer-c': accent } : null), ...style } as CSSProperties}
      onClick={tap} role="status" aria-label={ariaLabel} data-testid={testId} {...dataAttrs}>
      <div className="cer-dark" />
      <div className="cer-bg" style={{ backgroundImage: `url("${bg}")` }} />
      <div className="cer-ink" />
      <div className="cer-column" />
      {!reduced && <div className="cer-flash" />}
      <div className="cer-title-wrap">
        {kicker && <div className="cer-kicker">{kicker}</div>}
        <StampText delay={400} className="cer-title title-brush brush-xl">{title}</StampText>
      </div>
      {!reduced && (
        <div className="cer-clouds">
          <Cloud side="l" />
          <Cloud side="r" />
        </div>
      )}
      <div className="cer-content">{content}</div>
      <div className="cer-hint">{hint}</div>
    </div>
  );
  return mount === 'screen' && typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}

// Mảnh nội dung dùng chung (HeroCeremony, RankUpFx, TowerFx, EnhanceFx)

/** Bọc một phần của khối nội dung để bật lần lượt: i là thứ tự (0, 1, 2...). */
export function CeremonyItem({ i, children, className = '' }: { i: number; children: ReactNode; className?: string }) {
  return <div className={`cer-item ${className}`} style={{ '--i': i } as CSSProperties}>{children}</div>;
}

/** Nhãn đặt trên vệt cọ mực ngang: "Giới hạn cấp", "Tăng thuộc tính", "Kỹ năng tăng". */
export function CeremonyLabel({ children }: { children: ReactNode }) {
  return <div className="cer-label"><span>{children}</span></div>;
}

/** Số trước và sau kèm mũi tên mực ("300 sang 350"); chỉ có to thì chỉ hiện số mới to. */
export function CeremonyBigNum({ from, to }: { from?: ReactNode; to: ReactNode }) {
  return (
    <div className="cer-bignum">
      {from !== undefined && (
        <>
          <span className="cer-bignum-from num">{from}</span>
          <svg className="cer-arrow" viewBox="0 0 40 20" aria-hidden="true"><path d="M2,10 C14,8 24,9 32,10 M26,4 L36,10 L26,16" /></svg>
        </>
      )}
      <span className="cer-bignum-to num">{to}</span>
    </div>
  );
}

export interface CeremonyStatRow {
  label: ReactNode;
  from: string;
  to: string;
  /** Phần cộng hiện ở cột giữa bằng chữ thư pháp ngọc ("+4.255"); trống thì để trống. */
  delta?: string;
}

/** Bảng chỉ số trước sau: cột trái số cũ, giữa "+x" chữ thư pháp ngọc nổi, phải số mới. */
export function CeremonyStats({ rows }: { rows: CeremonyStatRow[] }) {
  return (
    <div className="cer-stats">
      {rows.map((r, i) => (
        <div key={i} className="cer-stat" style={{ '--j': i } as CSSProperties}>
          <span className="cer-stat-name">{r.label}</span>
          <span className="cer-stat-from num">{r.from}</span>
          <span className="cer-stat-bar">{r.delta && <b className="num">{r.delta}</b>}</span>
          <span className="cer-stat-to num">{r.to}</span>
        </div>
      ))}
    </div>
  );
}

/** Hai ô cạnh nhau qua mũi tên (icon chiêu cũ và mới, huy hiệu cũ và mới); lẻ một ô thì chỉ hiện ô đó. */
export function CeremonySwap({ from, to, caption }: { from?: ReactNode; to: ReactNode; caption?: ReactNode }) {
  return (
    <div className="cer-swap">
      <div className="cer-swap-row">
        {from !== undefined && (
          <>
            <div className="cer-swap-from">{from}</div>
            <svg className="cer-arrow" viewBox="0 0 40 20" aria-hidden="true"><path d="M2,10 C14,8 24,9 32,10 M26,4 L36,10 L26,16" /></svg>
          </>
        )}
        <div className="cer-swap-to">{to}</div>
      </div>
      {caption && <div className="cer-swap-cap">{caption}</div>}
    </div>
  );
}
