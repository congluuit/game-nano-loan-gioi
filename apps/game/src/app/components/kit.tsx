// Thành phần nền của bộ giao diện. Cách dùng và ví dụ
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, MouseEvent, ReactNode } from 'react';
import { audio } from '../../audio';
import { markErrorShown } from '../cmdError';
import { FitText } from './FitText';
import { Gb } from './GameButtons';
import './toast.css';
import { assetUrl } from '../../assets/url';
import { itemIcon } from '@nxt/data';

// Âm bấm
// Cài bộ mở khóa âm thanh (gọi nhiều lần vẫn an toàn). AudioContext chỉ được tạo ở lần chạm đầu tiên.
audio.init();
export type UiSfx = 'click' | 'confirm' | 'back' | 'reward' | 'none';
const SFX = { click: 'ui_click', confirm: 'ui_confirm', back: 'ui_back', reward: 'ui_reward' } as const;
/** Phát âm giao diện. Dùng cho nút tự vẽ không đi qua Button. */
export function uiSfx(kind: UiSfx = 'click') { if (kind !== 'none') audio.play(SFX[kind]); }

export const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN');
/** Rút gọn số lớn: 12.400 thành 12,4K. */
export const short = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',')}M`
    : n >= 1e4 ? `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace('.', ',')}K` : fmt(n);

// Nút
/** Tông nút (tông Sơn Thủy): ngoc ngọc bích (nút chính), gold kim nhũ (nhận thưởng, mua), son (vào trận),
 * dark đá mực (phụ), ghost trong suốt trên tranh. pink và cyan là tên cũ của son và ngoc, cùng kiểu. */
export type Tone = 'gold' | 'son' | 'ngoc' | 'pink' | 'cyan' | 'dark' | 'ghost';
const SIZES = { sm: 'px-3 py-1.5 text-sm rounded-[10px]', md: 'px-4 py-2.5 text-base', lg: 'px-5 py-3.5 text-xl' } as const;

/**
 * sfx: âm khi bấm, mặc định nút kim nhũ kêu "xác nhận", nút khác kêu "bấm".
 * Nút tự phát âm và gắn data-sfx="none" để bộ nghe click toàn cục (installUiSounds, nếu có cài) không kêu lần nữa.
 */
export function Button({ tone = 'dark', size = 'md', shine: _shine, block, sfx, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: Tone; size?: keyof typeof SIZES; shine?: boolean; block?: boolean; sfx?: UiSfx;
}) {
  // Từ mặt nút là ảnh vẽ của bộ nút theo tác vụ (GameButtons.tsx). shine bỏ qua: tấm ảnh không có vệt quét.
  const fam = TONE_FAMILY[tone];
  const sz = size === 'sm' ? 'gb-sm' : size === 'lg' ? 'gb-lg' : '';
  return (
    <Gb cls={`${fam} ${sz} ${block ? 'w-full' : ''}`} sfx={sfx ?? (tone === 'gold' || tone === 'son' || tone === 'pink' ? 'confirm' : 'click')} className={className} {...rest}>
      {children}
    </Gb>
  );
}
const TONE_FAMILY: Record<Tone, string> = { son: 'gb-an', pink: 'gb-an', ngoc: 'gb-ngoc', cyan: 'gb-ngoc', gold: 'gb-kim', dark: 'gb-moc', ghost: 'gb-moc' };

// Khung
/** Khung đá mực. corners: thêm góc mây mực (lớp frame-corners). title: dải lụa trục ngọc vắt ngang đầu khung. */
export function Panel({ tone, title, corners, className = '', children, style }: {
  tone?: 'gold' | 'son' | 'ngoc' | 'pink' | 'cyan'; title?: ReactNode; corners?: boolean; className?: string; children?: ReactNode; style?: CSSProperties;
}) {
  return (
    <div className={`panel ${tone ? `panel-${tone}` : ''} ${corners ? 'frame-corners' : ''} ${title ? 'mt-3 pt-5' : ''} ${className}`} style={style}>
      {title && <Ribbon>{title}</Ribbon>}
      {children}
    </div>
  );
}

/** Dải lụa vắt ngang đầu khung (lớp ribbon, đặt trong panel hoặc paper). Chữ dài tự co rồi xuống dòng, không cắt. */
export function Ribbon({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return <div className={`ribbon ${className}`}><FitText min={12}>{children}</FitText></div>;
}

// Thanh
export type BarKind = 'hp' | 'enemy' | 'rage' | 'gold';
/** Thanh tĩnh, render theo props. Thanh đổi mỗi khung hình (HUD trận) thì dùng setBar với ref, không qua React. */
export function Bar({ value, kind = 'hp', className = 'h-3', trail }: { value: number; kind?: BarKind; className?: string; trail?: boolean }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className={`bar bar-${kind} ${kind === 'hp' ? hpClass(v) : ''} ${className}`}>
      {trail && <div className="bar-trail" style={{ transform: `scaleX(${v})` }} />}
      <div className="bar-fill" style={{ transform: `scaleX(${v})` }} />
    </div>
  );
}
const hpClass = (v: number) => (v <= 0.3 ? 'is-low' : v <= 0.6 ? 'is-mid' : '');

/** Cập nhật thanh trực tiếp lên DOM. el là phần tử .bar. Trả về giá trị đã đặt để nơi gọi so sánh lần sau. */
export function setBar(el: HTMLElement, v: number) {
  v = Math.max(0, Math.min(1, v));
  const t = `scaleX(${v.toFixed(3)})`;
  for (const c of el.children) (c as HTMLElement).style.transform = t;
  if (el.classList.contains('bar-hp')) {
    el.classList.toggle('is-low', v <= 0.3);
    el.classList.toggle('is-mid', v > 0.3 && v <= 0.6);
  }
  return v;
}

// Tiền tệ
export function Coin({ className = 'w-5' }: { className?: string }) {
  return <img src={assetUrl('/ui/coin.webp')} alt="" draggable={false} className={`inline-block aspect-square shrink-0 ${className}`} />;
}

/** compact: rút gọn số từ 10.000 (12,4K, 2,5M) cho chỗ hẹp như TopBar; số đủ nằm ở title. */
export function GoldChip({ amount, testId, compact }: { amount: number; testId?: string; compact?: boolean }) {
  return (
    <div className="chip shrink-0 py-0.5 pl-1 pr-3 text-[15px] text-gold num" data-testid={testId} title={compact ? fmt(amount) : undefined}>
      <Coin className="-my-1 w-6" />
      {compact ? short(amount) : fmt(amount)}
    </div>
  );
}

/**
 * Ô kinh nghiệm tướng cùng kiểu với GoldChip: ảnh bình trơn (đổi theo lượng như iconTiers của items.json), không khung ô
 * vật phẩm, cùng lề, cỡ chữ; chỉ khác màu chữ ngọc. Trước đây dùng ItemIcon nên có khung bậc, lệch với ô vàng bên cạnh.
 */
export function ExpChip({ amount, testId, compact }: { amount: number; testId?: string; compact?: boolean }) {
  const icon = itemIcon('kinhnghiem', amount);
  return (
    <div className="chip shrink-0 py-0.5 pl-1 pr-3 text-[15px] text-ngoc num" data-testid={testId} title={compact ? `Kinh nghiệm ${fmt(amount)}` : 'Kinh nghiệm'}>
      {icon && <img src={assetUrl(icon)} alt="" draggable={false} className="-my-1 inline-block aspect-square w-6 shrink-0 object-contain" />}
      {compact ? short(amount) : fmt(amount)}
    </div>
  );
}

// Lớp phủ
/** Hộp thoại giữa màn hình, nền mực lam. Khung bật lên bằng animation pop-in. Bên trong thường là Panel hoặc Dialog. */
export function Modal({ children, onClose, className = '', testId }: { children: ReactNode; onClose?: () => void; className?: string; testId?: string }) {
  return (
    <div className="modal-veil absolute inset-0 z-30 grid place-items-center px-4" onClick={onClose} data-testid={testId}>
      <div className={`w-full max-w-sm animate-pop-in ${className}`} onClick={e => e.stopPropagation()}>{children}</div>
    </div>
  );
}

export interface ToastHandle { show: (text: ReactNode, ms?: number) => void }
/** Số dải tối đa trong cột; dải thứ sáu đẩy dải cũ nhất ra. */
const TOAST_MAX = 5;
/** Thời gian mờ dần trước khi gỡ (khớp toast-out ở toast.css). */
const TOAST_OUT_MS = 380;
/**
 * Thông báo nổi ngắn (toast.css): dải mực chữ ngà ở giữa màn. Gọi nhiều lần thì các dải chồng
 * thành cột tối đa TOAST_MAX, dải mới ở dưới, cột neo theo đáy nên dải cũ trượt lên; mỗi dải sống ms rồi trượt lên mờ đi.
 * Dùng: const t = useRef<ToastHandle>(null); <Toast ref={t}/>; t.current?.show('...').
 * className cũ (top-24, top-28...) chỉ còn ý nghĩa với lớp không phải top-*: vị trí dọc giờ luôn là giữa màn.
 */
export const Toast = forwardRef<ToastHandle, { className?: string }>(function Toast({ className = '' }, ref) {
  const [msgs, setMsgs] = useState<{ text: ReactNode; key: number; out?: boolean }[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Set<number>());
  const later = useCallback((fn: () => void, ms: number) => {
    const t = window.setTimeout(() => { timers.current.delete(t); fn(); }, ms);
    timers.current.add(t);
  }, []);
  const show = useCallback((text: ReactNode, ms = 1600) => {
    markErrorShown(); // màn đã tự báo: câu lỗi chung của lệnh vừa bị từ chối (app/cmdError.ts) không hiện chồng
    const key = ++seq.current;
    setMsgs(list => [...list, { text, key }].slice(-TOAST_MAX));
    later(() => setMsgs(list => list.map(m => (m.key === key ? { ...m, out: true } : m))), Math.max(400, ms - TOAST_OUT_MS));
    later(() => setMsgs(list => list.filter(m => m.key !== key)), ms);
  }, [later]);
  useImperativeHandle(ref, () => ({ show }), [show]);
  useEffect(() => () => { for (const t of timers.current) clearTimeout(t); }, []);
  if (msgs.length === 0) return null;
  const extra = className.split(/\s+/).filter(c => c && !/^top-/.test(c)).join(' ');
  return (
    <div className={`toast-stack ${extra}`} role="status" aria-live="polite">
      {msgs.map(m => (
        <div key={m.key} className={`toast-slot${m.out ? ' is-out' : ''}`}>
          {/* Câu dài xuống dòng trong khung 390 px thay vì tràn ngang. */}
          <div className="toast">{m.text}</div>
        </div>
      ))}
    </div>
  );
});

/** Nhóm nút chọn một (ví dụ tốc độ x1 x2 x3). */
export function Segmented<T extends string | number>({ value, options, onChange, testId }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; testId?: (v: T) => string;
}) {
  return (
    <div className="seg">
      {options.map(o => (
        <button key={String(o.value)} onClick={() => { uiSfx(); onChange(o.value); }} data-sfx="none" data-testid={testId?.(o.value)}
          className={o.value === value ? 'is-on' : undefined}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Hàng tab dạng thẻ (lớp tab-row, tab): tab đang chọn là tờ giấy sương nhô lên. children của mỗi tab có thể kèm RedDot. */
export function Tabs<T extends string | number>({ value, options, onChange, testId, className = '' }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; testId?: (v: T) => string; className?: string;
}) {
  return (
    <div className={`tab-row ${className}`} role="tablist">
      {options.map(o => (
        <button key={String(o.value)} type="button" role="tab" aria-selected={o.value === value} data-sfx="none" data-testid={testId?.(o.value)}
          className={`tab ${o.value === value ? 'is-on' : ''}`} onClick={() => { if (o.value !== value) { uiSfx(); onChange(o.value); } }}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Hộp thoại chuẩn đặt trong Modal: cuộn lụa giấy sương có hai trục ngọc trên dưới (lớp silk), tiêu đề bút lông mực
 * giữa hai nét kẻ, hàng nút đáy. */
export function Dialog({ title, children, actions, className = '' }: { title?: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={`silk ${className}`}>
      {title && <div className="silk-title">{title}</div>}
      <div className="text-[15px] leading-snug">{children}</div>
      {actions && <div className="mt-3 flex gap-2">{actions}</div>}
    </div>
  );
}
