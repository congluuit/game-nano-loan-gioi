// Mực quét (luật 1, mục 10 ưu tiên 4): mảng giấy hoặc mực có mép rách bút lông quét ngang từ trái sang phải để mở
// một màn phủ, rút ngược về trái khi đóng. Kèm chữ thư pháp dập (StampText, luật 2) và nhãn dải mực (InkLabel, luật 7).
// Mọi hình mép rách vẽ bằng SVG sinh trong code (không cần ảnh), chuyển động chỉ đổi transform, mask-position, opacity.
// API dùng lại (RewardPopup, BattleResult, UnlockPopup, màn lễ Ceremony):
//   <InkSweep open={!closing} tone="paper" onClosed={onClose}>...nội dung nằm trên mảng giấy...</InkSweep>
//     open      true: quét mở (0,2 giây, nhanh vào chậm ra). Đổi sang false: rút về trái rồi gọi onClosed một lần.
//     tone      'paper' giấy ngà có vệt mực và vệt lam phía sau (mặc định), 'ink' dải mực xanh đen, 'son' dải son trầm.
//     ms        thời lượng quét, mặc định INK_SWEEP_MS (200). Biến CSS --ink-ms có sẵn cho con bên trong canh nhịp.
//     delay     trễ trước khi quét (ms).
//     still     bỏ chuyển động (mặc định theo useStillMotion()); khi đó mở và đóng tức thì, onClosed gọi ngay.
//     className, style, testId  gắn lên khung ngoài. Khung là block, rộng 100% cha; cao theo nội dung (đệm trên dưới cho mép rách).
//     Mép rách trên dưới cao cố định theo biến CSS --ink-edge (mặc định 44px), phần giữa giãn theo nội dung.
//   <StampText delay={120} className="title-brush brush-xl text-[44px]">Chiến Thắng</StampText>
//     Chữ dập: 140% về 100% trong 0,18 giây, rung một khung khi chạm. as đổi thẻ (mặc định span, display inline-block).
//   <InkLabel tilt={-8} delay={300}>Gánh team</InkLabel>
//     Nhãn chữ ngà trên vệt cọ mực ngang, xiên theo tilt độ, quét mở từ trái như InkSweep thu nhỏ.
//   useStillMotion()  true khi settings.reduceMotion, settings.quality là low hoặc prefers-reduced-motion.
//   useInkClose()     trả [closing, close]: close() bật closing (đưa vào open={!closing}), onClosed của InkSweep gọi onClose thật.
//                     Dùng khi màn cha đóng bằng chạm hoặc Escape mà vẫn muốn thấy giấy rút về.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties, ElementType, ReactNode } from 'react';
import { useGame } from '../store';
import './ink-sweep.css';

/** Thời lượng quét mặc định (ms): 0,15 đến 0,25 giây. */
export const INK_SWEEP_MS = 200;
/** Thời lượng chữ dập (ms). */
export const STAMP_MS = 180;

export type InkTone = 'paper' | 'ink' | 'son';

const REDUCED = '(prefers-reduced-motion: reduce)';

/** Bỏ chuyển động trang trí: cài đặt giảm chuyển động, chất lượng thấp, hoặc hệ điều hành xin giảm chuyển động. */
export function useStillMotion(): boolean {
  const setting = useGame(s => s.state.settings.reduceMotion || s.state.settings.quality === 'low');
  const [os, setOs] = useState(() => typeof matchMedia === 'function' && matchMedia(REDUCED).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(REDUCED);
    const on = () => setOs(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return setting || os;
}

/** Đóng có rút giấy: close() bật closing; truyền open={!closing} và onClosed={onClose} vào InkSweep. Gọi close nhiều lần chỉ tính một. */
export function useInkClose(): [boolean, () => void] {
  const [closing, setClosing] = useState(false);
  const close = useCallback(() => setClosing(true), []);
  return [closing, close];
}

// Hình mép rách (SVG sinh một lần lúc nạp module, cố định theo seed)

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number) => Math.round(n * 10) / 10;

/**
 * Mép ngang rách: đi từ x0 tới x1 quanh đường y, gợn mềm (đường cong Catmull-Rom qua các điểm lệch nhỏ) và thỉnh thoảng một
 * lưỡi mực tròn đầu (dir: +1 lưỡi chĩa xuống, -1 chĩa lên). Trả chuỗi lệnh path (không có M đầu, điểm đầu là (x0, y)).
 */
function raggedH(r: () => number, x0: number, x1: number, y: number, amp: number, tongue: number, dir: number) {
  const n = Math.max(6, Math.round(Math.abs(x1 - x0) / 46));
  const pts: [number, number][] = [[x0, y]];
  for (let i = 1; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const long = i < n && r() < 0.16;
    pts.push([x + (i < n ? (r() - 0.5) * 14 : 0), y + (r() - 0.5) * amp * 2 + (long ? dir * tongue * (0.6 + r() * 0.4) : 0)]);
  }
  const out: string[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    out.push(`C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`);
  }
  return out.join(' ');
}

/** Mép dọc rách kiểu lưỡi lửa chĩa sang phải (mép đầu của giấy đang quét): từ y0 xuống y1 quanh đường x. */
function tonguesV(r: () => number, x: number, y0: number, y1: number, reach: number) {
  const out: string[] = [];
  const n = y1 - y0 > 60 ? 7 : 3;
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const ya = y0 + i * h;
    const tipY = ya + h * (0.35 + r() * 0.3);
    const tipX = x + reach * (0.2 + r() * r() * 0.8);
    const yb = ya + h;
    // Lưỡi: phình ra mũi nhọn rồi thắt lại về gốc, mép trên dài và cong như vệt cọ kéo.
    out.push(`C${f(x + reach * 0.15)} ${f(ya + h * 0.05)} ${f(tipX - reach * 0.25)} ${f(tipY - h * 0.25)} ${f(tipX)} ${f(tipY)}`);
    out.push(`C${f(tipX - reach * 0.3)} ${f(tipY + h * 0.08)} ${f(x + reach * 0.1)} ${f(yb - h * 0.1)} ${f(x - r() * reach * 0.06)} ${f(yb)}`);
  }
  return out.join(' ');
}

const svgUri = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}' preserveAspectRatio='none'>${body}</svg>`)}")`;

/**
 * Mặt nạ quét: ảnh rộng 2500, đặc từ 0 tới 1000, lưỡi rách 1000 tới 1250, sau đó trong suốt. Với mask-size 250% 100%,
 * mask-position-x 0% thấy toàn phần đặc (mở hết), 100% thấy toàn phần trong (đóng hết); mép rách chạy ngang ở giữa.
 */
const SWEEP_MASK = (() => {
  const r = rng(7);
  return svgUri(2500, 100, `<path d='M0 -2 L1000 -2 ${tonguesV(r, 1000, -2, 102, 250)} L0 102 Z' fill='#000'/>`);
})();
/** Mặt nạ mép rách dùng lại ngoài InkSweep (chuyển màn ScreenTransition, tờ giấy PaperSheet). */
export const INK_SWEEP_MASK = SWEEP_MASK;

/** Một dải rách (trên dưới lồi lõm, đầu phải có lưỡi) trong khung 1000 x 300. */
function bandPath(seed: number, top: number, bottom: number, right: number, amp: number, tongue: number) {
  const r = rng(seed);
  return `M-5 ${top} ${raggedH(r, -5, right, top, amp, tongue, -1)} ${tonguesV(r, right, top, bottom, 1000 - right + 10)} `
    + `L${right} ${bottom} ${raggedH(r, right, -5, bottom, amp, tongue, 1)} Z`;
}

const TONE_FILL: Record<InkTone, { back: string; mid: string; face: string; vein: string }> = {
  // Giấy ngà (paper token), vệt mực xanh đen và vệt lam sương phía sau, gân giấy sương.
  paper: { back: '#0e1413', mid: '#5d7c74', face: '#e8ebe2', vein: '#c9d2c8' },
  // Dải mực: thân mực xanh đen, vệt lam và vệt ngà mờ phía sau.
  ink: { back: '#b4c2b8', mid: '#3c524d', face: '#141c1b', vein: '#22302e' },
  // Dải son trầm: thân son sẫm, vệt mực phía sau.
  son: { back: '#0e1413', mid: '#5a1d15', face: '#8a2c1e', vein: '#9c3a29' }
};

const BAND_BG: Record<InkTone, string> = Object.fromEntries((Object.keys(TONE_FILL) as InkTone[]).map(t => {
  const c = TONE_FILL[t];
  const body =
    `<path d='${bandPath(11, 12, 290, 930, 6, 22)}' fill='${c.back}' opacity='0.9'/>` +
    `<path d='${bandPath(23, 26, 278, 955, 6, 16)}' fill='${c.mid}'/>` +
    `<path d='${bandPath(37, 42, 262, 900, 4, 9)}' fill='${c.face}'/>` +
    // Hai gân cọ nhạt chạy ngang trên mặt giấy cho có vân.
    `<path d='M60 92 Q300 80 520 96 T880 90' stroke='${c.vein}' stroke-width='5' fill='none' stroke-linecap='round' opacity='0.7'/>` +
    `<path d='M120 214 Q360 226 600 210 T860 220' stroke='${c.vein}' stroke-width='4' fill='none' stroke-linecap='round' opacity='0.6'/>`;
  return [t, svgUri(1000, 300, body)];
})) as Record<InkTone, string>;

/** Vệt cọ mực cho nhãn: thân mực, hai đầu xơ cọ. */
const LABEL_BG = (() => {
  const r = rng(53);
  const d = `M4 14 ${raggedH(r, 4, 196, 14, 3, 5, -1)} ${tonguesV(r, 196, 14, 58, 14)} L196 58 ${raggedH(r, 196, 4, 58, 3, 5, 1)} Z`;
  return svgUri(220, 72, `<path d='${d}' fill='#0e1413'/><path d='M14 30 Q90 24 186 32' stroke='#3c524d' stroke-width='3' fill='none' opacity='0.8'/>`);
})();

// Thành phần

type Phase = 'opening' | 'open' | 'closing' | 'closed';

export interface InkSweepProps {
  open: boolean;
  tone?: InkTone;
  ms?: number;
  delay?: number;
  still?: boolean;
  onClosed?: () => void;
  className?: string;
  style?: CSSProperties;
  testId?: string;
  children?: ReactNode;
}

export function InkSweep({ open, tone = 'paper', ms = INK_SWEEP_MS, delay = 0, still, onClosed, className = '', style, testId, children }: InkSweepProps) {
  const auto = useStillMotion();
  const calm = still ?? auto;
  const [phase, setPhase] = useState<Phase>(open ? (calm ? 'open' : 'opening') : 'closed');
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  const fired = useRef(false);
  // Dựng sẵn ở trạng thái đóng thì không chạy rút giấy, không gọi onClosed.
  const shown = useRef(open);

  useEffect(() => {
    if (open) {
      shown.current = true;
      fired.current = false;
      setPhase(p => (p === 'open' ? p : calm ? 'open' : 'opening'));
      return;
    }
    if (!shown.current) return;
    if (calm) {
      setPhase('closed');
      if (!fired.current) { fired.current = true; closedRef.current?.(); }
      return;
    }
    setPhase('closing');
    // Lưới an toàn: tab chạy nền (animationend không tới) vẫn đóng đúng giờ.
    const t = window.setTimeout(() => {
      setPhase('closed');
      if (!fired.current) { fired.current = true; closedRef.current?.(); }
    }, ms + 120);
    return () => window.clearTimeout(t);
  }, [open, calm, ms]);

  const onEnd = (e: React.AnimationEvent) => {
    if (e.target !== e.currentTarget) return;
    if (phase === 'opening') setPhase('open');
    else if (phase === 'closing') {
      setPhase('closed');
      if (!fired.current) { fired.current = true; closedRef.current?.(); }
    }
  };

  return (
    <div
      className={`ink-sweep tone-${tone} ${className}`}
      data-state={phase}
      data-testid={testId}
      style={{ ['--ink-ms' as string]: `${ms}ms`, ['--ink-delay' as string]: `${delay}ms`, ['--ink-mask' as string]: SWEEP_MASK, ['--ink-band' as string]: BAND_BG[tone], ...style }}
      onAnimationEnd={onEnd}
    >
      <div className="ink-sweep-body">{children}</div>
    </div>
  );
}

export interface StampTextProps {
  as?: ElementType;
  delay?: number;
  className?: string;
  style?: CSSProperties;
  testId?: string;
  children?: ReactNode;
}

/** Chữ thư pháp dập: 140% về 100% trong STAMP_MS, rung một khung khi chạm. Kiểu chữ do className (title-brush, brush-xl...). */
export function StampText({ as: Tag = 'span', delay = 0, className = '', style, testId, children }: StampTextProps) {
  const still = useStillMotion();
  return (
    <Tag className={`ink-stamp ${still ? 'is-still' : ''} ${className}`} data-testid={testId} style={{ ['--stamp-delay' as string]: `${delay}ms`, ...style }}>
      {children}
    </Tag>
  );
}

export interface InkLabelProps {
  tilt?: number;
  delay?: number;
  className?: string;
  style?: CSSProperties;
  testId?: string;
  children?: ReactNode;
}

/** Nhãn dải mực xiên: chữ ngà trên vệt cọ mực, quét mở từ trái. */
export function InkLabel({ tilt = 0, delay = 0, className = '', style, testId, children }: InkLabelProps) {
  const still = useStillMotion();
  return (
    <span className={`ink-label ${still ? 'is-still' : ''} ${className}`} data-testid={testId}
      style={{ ['--ink-tilt' as string]: `${tilt}deg`, ['--ink-delay' as string]: `${delay}ms`, ['--ink-mask' as string]: SWEEP_MASK, ['--ink-label' as string]: LABEL_BG, ...style }}>
      <span className="ink-label-in">{children}</span>
    </span>
  );
}
