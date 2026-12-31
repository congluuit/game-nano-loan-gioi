// Bộ nút theo tác vụ. Mỗi họ nút một hình dáng riêng: xem game-buttons.css và trang
// src/ui-lab/buttons.html. Button của kit.tsx đi qua GbButton ở đây (tone son, ngoc, gold, dark, ghost thành Ấn Chiến,
// Ngọc Bài, Kim Nén, Mộc Bài), nên màn cũ đổi kiểu mà không phải sửa.
import { Children, Fragment } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode, Ref } from 'react';
import { FitText } from './FitText';
import { assetUrl } from '../../assets/url';
import { uiSfx } from './kit';
import type { UiSfx } from './kit';
import { RedDot } from './RedDot';
import { Coin, fmt, short as shortNum } from './kit';
import './game-buttons.css';

// ref đi qua props (React 19) để màn ghi thẳng DOM nút, ví dụ nút Bỏ qua ở bảng tạm dừng.
type Base = ButtonHTMLAttributes<HTMLButtonElement> & { sfx?: UiSfx; dot?: boolean; ref?: Ref<HTMLButtonElement> };
type Size = 'sm' | 'md' | 'lg';

export function Gb({ cls, sfx = 'click', dot, className = '', children, onClick, ...rest }: Base & { cls: string }) {
  return (
    <button
      {...rest}
      data-sfx="none"
      className={`gb ${cls} ${className}`}
      onClick={e => { uiSfx(sfx); onClick?.(e); }}
    >
      <span className="gb-face" />
      <span className="gb-in">{fitText(children)}</span>
      {dot && <RedDot />}
    </button>
  );
}
/** Gom các mẩu chữ liền nhau ("Vào trận ", "5-1") vào một FitText để chữ co theo khúc giữa nút; icon, ô giá giữ nguyên. */
export function fitText(children: ReactNode, min = 11): ReactNode {
  const out: ReactNode[] = [];
  let run: (string | number)[] = [];
  const flush = () => {
    if (run.length) out.push(<FitText key={`t${out.length}`} className="gb-txt" min={min}>{run.join('')}</FitText>);
    run = [];
  };
  Children.forEach(children, c => {
    if (typeof c === 'string' || typeof c === 'number') run.push(c);
    else { flush(); if (c != null && c !== false && c !== true) out.push(<Fragment key={`n${out.length}`}>{c}</Fragment>); }
  });
  flush();
  return out;
}
const sizeCls = (s?: Size) => (s === 'sm' ? 'gb-sm' : s === 'lg' ? 'gb-lg' : '');

/**
 * Ấn Chiến: tấm son vát tám góc, icon hai kiếm, chữ bút lông ngắn (Khiêu chiến, Chiến lại, Vào trận). Mỗi màn tối đa một.
 * tag: nhãn nhỏ cùng hàng sau chữ, chỉ icon kèm số (lên hạng <TagIcon src={UP_ICON} />30, giá -1 kèm icon vé), không viết
 * câu dài. sub là tên cũ của tag.
 */
export function SealButton({ tag, sub, wide, children, ...p }: Base & { tag?: ReactNode; sub?: ReactNode; wide?: boolean }) {
  const t = tag ?? sub;
  return (
    <Gb cls={`gb-an ${wide ? 'gb-wide' : ''}`} sfx="confirm" {...p}>
      {children}
      {t != null && t !== false && <span className="gb-tag">{t}</span>}
    </Gb>
  );
}

/** Icon nhỏ trong nhãn của Ấn Chiến (cao bằng chữ nhãn). */
export function TagIcon({ src }: { src: string }) {
  return <img className="gb-tag-icon" src={src} alt="" draggable={false} />;
}
/** Mũi tên lên hạng. */
export const UP_ICON = assetUrl('/ui/buttons/up.webp');

/** Ngọc Bài: thẻ ngọc khuyết góc. Xác nhận, Đi đến, Lên cấp. */
export function JadeButton({ size, ...p }: Base & { size?: Size }) {
  return <Gb cls={`gb-ngoc ${sizeCls(size)}`} sfx="confirm" {...p} />;
}

/**
 * Kim Nén: nén kim nhũ hai đầu nhọn. Nhận thưởng; có price thì là nút Mua kèm ô giá (short: không đủ tiền).
 * Cỡ sm có giá thì chỉ hiện ô giá (chữ đưa vào aria-label), vì ô hẹp không đủ chỗ cho cả hai. Giá từ 100.000 rút gọn (1,3M).
 */
export function GoldButton({ size, price, short, children, ...p }: Base & { size?: Size; price?: number; short?: boolean }) {
  const priceOnly = price != null && size === 'sm';
  const label = typeof children === 'string' ? children : undefined;
  return (
    <Gb cls={`gb-kim ${sizeCls(size)}`} sfx="confirm" aria-label={priceOnly ? label : undefined} {...p}>
      {priceOnly ? null : children}
      {price != null && <span className={`gb-price ${short ? 'is-short' : ''}`}><Coin className="w-5" />{price >= 1e5 ? shortNum(price) : fmt(price)}</span>}
    </Gb>
  );
}

/** Mộc Bài: đá mực trơn. Thôi, Hủy, nút phụ. */
export function StoneButton({ size, ...p }: Base & { size?: Size }) {
  return <Gb cls={`gb-moc ${sizeCls(size)}`} {...p} />;
}

/** Nút Lui: chỉ một mũi tên trái, không tấm nền. children (nếu là chữ) thành aria-label và title thay cho "Quay lại". */
export function BackButton({ children, ...p }: Base) {
  const label = typeof children === 'string' && children ? children : 'Quay lại';
  return <Gb cls="gb-back" sfx="back" aria-label={label} title={label} {...p}><Glyph name="back" /></Gb>;
}

/** Nút Đóng tròn son. corner: ngồi ở góc phải trên của khung cha (cha cần position). */
export function CloseButton({ corner, className = '', ...p }: Base & { corner?: boolean }) {
  return <Gb cls={`gb-dong ${corner ? 'gb-corner' : ''}`} sfx="back" aria-label="Đóng" className={className} {...p}><Glyph name="x" /></Gb>;
}

export type GlyphName = 'x' | 'plus' | 'refresh' | 'info' | 'left' | 'right' | 'back';
/** Núm Tròn: nút icon nhỏ. label: chữ bút lông dưới núm. */
export function KnobButton({ icon, label, jade, size, className = '', ...p }: Base & { icon: GlyphName; label?: ReactNode; jade?: boolean; size?: 'sm' | 'md' }) {
  // Làm mới và Cộng là ảnh vẽ trọn; núm khác dùng đồng xu đá làm nền, nét bút SVG giữ chỗ tới khi có ảnh.
  const art = icon === 'refresh' ? 'is-img is-refresh' : icon === 'plus' ? 'is-img is-plus' : '';
  const btn = <Gb cls={`gb-num ${art} ${jade ? 'is-ngoc' : ''} ${size === 'sm' ? 'gb-sm' : ''}`} className={label ? '' : className} {...p}><Glyph name={icon} /></Gb>;
  return label ? <span className={`gb-num-label ${className}`}>{btn}<span>{label}</span></span> : btn;
}

/** Ô Chức Năng: ô đá vuông, icon vẽ chồm lên mép, dải tên bút lông ở đáy. */
export function IconTile({ icon, label, on, ...p }: Base & { icon: string; label: ReactNode; on?: boolean }) {
  return (
    <Gb cls={`gb-o ${on ? 'is-on' : ''}`} {...p}>
      <img className="gb-icon" src={icon} alt="" draggable={false} />
      <span className="gb-label"><span className="gb-label-in">{fitText(label, 10)}</span></span>
    </Gb>
  );
}

/** Đồng Xu Lọc: icon (ảnh) hoặc chữ. rarColor: đồng xu bậc, viền và chữ theo màu bậc. */
export function FilterCoin({ on, icon, rarColor, children, ...p }: Base & { on?: boolean; icon?: string; rarColor?: string }) {
  const cls = `gb-xu ${on ? 'is-on' : ''} ${icon ? '' : 'is-text'} ${rarColor ? 'is-rar' : ''}`;
  return (
    <Gb cls={cls} aria-pressed={on} style={rarColor ? ({ '--xc': rarColor } as CSSProperties) : undefined} {...p}>
      {icon ? <img src={icon} alt="" draggable={false} /> : children}
    </Gb>
  );
}

/**
 * Lá Cờ Tab: hàng cờ đuôi én treo dưới thanh trục; cờ đang chọn dài hơn và đổi son. Nhãn chữ thuần co tới 11 px rồi xuống
 * hai dòng (fitText). testId đặt data-testid từng cờ; disabled là cờ khóa (vẫn bấm được nếu màn cần báo lý do).
 */
export function FlagTabs<T extends string>({ value, options, onChange, testId, className = '' }: {
  value: T; options: { value: T; label: ReactNode; icon?: string; dot?: boolean; disabled?: boolean; className?: string }[];
  onChange: (v: T) => void; testId?: (v: T) => string; className?: string;
}) {
  return (
    <div className={`gb-coRow ${className}`} role="tablist">
      {options.map(o => (
        <Gb key={o.value} cls={`gb-co ${o.value === value ? 'is-on' : ''} ${o.disabled ? 'is-locked' : ''} ${o.className ?? ''}`} role="tab"
          aria-selected={o.value === value} dot={o.dot} data-testid={testId?.(o.value)} onClick={() => onChange(o.value)}>
          {o.icon && <img src={o.icon} alt="" draggable={false} />}
          {fitText(o.label, 11)}
        </Gb>
      ))}
    </div>
  );
}

// Nét bút cho núm và nút đóng.
function Glyph({ name }: { name: GlyphName }) {
  const s = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const shadow = { ...s, stroke: 'rgba(11,17,16,0.85)' };
  const paths: Record<GlyphName, ReactNode> = {
    x: <><path d="M5 5.5 Q12 11 19 18.5" strokeWidth={4.2} /><path d="M18.5 5 Q12.5 12 5.5 19" strokeWidth={3.4} /></>,
    plus: <><path d="M12 4.5 Q12.4 12 12 19.5" strokeWidth={4} /><path d="M4.5 12.2 Q12 11.6 19.5 12" strokeWidth={3.6} /></>,
    refresh: <><path d="M19 9.5 A7.5 7.5 0 1 0 19.4 14" strokeWidth={3.4} /><path d="M19.6 4.5 L19.4 10 L14 9.6" strokeWidth={3.2} /></>,
    info: <><path d="M12 10.5 Q12.3 15 12 19" strokeWidth={3.8} /><path d="M12 5.6 L12.1 5.8" strokeWidth={4.6} /></>,
    left: <path d="M15 4.5 Q9 10 7.5 12 Q10 15 15 19.5" strokeWidth={4} />,
    right: <path d="M9 4.5 Q15 10 16.5 12 Q14 15 9 19.5" strokeWidth={4} />,
    back: <><path d="M20 12.3 Q13 11.6 5.5 12" strokeWidth={3.6} /><path d="M11.5 5 Q7.5 9 4.6 12 Q7.8 15.2 11.5 19" strokeWidth={3.8} /></>,
  };
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <g {...shadow} transform="translate(0 1.4)" strokeWidth={5}>{paths[name]}</g>
      <g {...s}>{paths[name]}</g>
    </svg>
  );
}
