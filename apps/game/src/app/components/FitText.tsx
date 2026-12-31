// Chữ tự co vừa bề rộng khung, quá cỡ tối thiểu thì xuống dòng. Không cắt chữ, không ba chấm.
// Cách làm học từ ba thư viện mở: fitty (tính thẳng cỡ mới = cỡ gốc nhân chỗ có chia chỗ cần, kẹp min max, gom việc đo
// và ghi thành từng đợt để không giật bố cục), use-fit-text (ResizeObserver trên khung, đo lại khi font tải xong),
// react-textfit (chế độ một dòng rồi mới cho nhiều dòng). Không chép mã, viết lại gọn cho React 19 và khung 390 px.
// Cỡ gốc lấy từ CSS của phần tử (utility text-[26px], cqw...), nên chỉ cần thay thẻ, giữ nguyên lớp cũ.
import { createElement, useLayoutEffect, useRef } from 'react';
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

interface Fit { root: HTMLElement; inner: HTMLElement; min?: number; ratio: number; floor: number; key: string; width: number }

const fits = new Map<HTMLElement, Fit>();
const pending = new Set<Fit>();
let queued = false;
let ro: ResizeObserver | null = null;

function observer() {
  if (ro || typeof ResizeObserver === 'undefined') return ro;
  ro = new ResizeObserver(entries => {
    for (const e of entries) {
      const f = fits.get(e.target as HTMLElement);
      // Chỉ đo lại khi bề rộng đổi: đổi cỡ chữ làm khung cao lên, không cần đo lần nữa.
      if (f && Math.abs(e.contentRect.width - f.width) > 0.5) pending.add(f);
    }
    flush();
  });
  // Font bút lông tải xong thì chữ rộng ra, đo lại tất cả.
  document.fonts?.addEventListener?.('loadingdone', () => { for (const f of fits.values()) pending.add(f); flush(); });
  return ro;
}

function schedule(f: Fit) {
  pending.add(f);
  if (!queued) { queued = true; queueMicrotask(flush); }
}

/** Đo và đặt cỡ theo đợt: ghi hết, đọc hết, rồi ghi hết, để mỗi đợt chỉ tính bố cục một lần. */
function flush() {
  queued = false;
  const list = [...pending].filter(f => f.root.isConnected);
  pending.clear();
  if (!list.length) return;
  for (const f of list) { f.root.style.fontSize = ''; f.root.classList.remove('is-wrap'); }
  const m = list.map(f => {
    const cs = getComputedStyle(f.root);
    // offsetWidth không tính transform của cha (popup đang bật lên) nên tỉ lệ đúng cả lúc đang chạy hoạt ảnh.
    const avail = f.root.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return { base: parseFloat(cs.fontSize), avail, need: f.inner.offsetWidth, width: f.root.clientWidth };
  });
  list.forEach((f, i) => {
    const { base, avail, need, width } = m[i]!;
    f.width = width;
    if (avail <= 0 || need <= avail + 0.5) return;
    const min = f.min ?? Math.max(f.floor, base * f.ratio);
    // Bớt 1% cho phần không co theo em (viền px, làm tròn offsetWidth).
    const size = Math.floor(base * (avail / need) * 0.99 * 4) / 4;
    if (size >= min) f.root.style.fontSize = `${size}px`;
    else { f.root.style.fontSize = `${Math.min(base, min)}px`; f.root.classList.add('is-wrap'); }
  });
}

type Tag = 'span' | 'div' | 'h1' | 'h2' | 'h3' | 'p' | 'b' | 'strong' | 'label';

/**
 * Chữ một dòng tự co cho vừa khung; nhỏ tới cỡ tối thiểu mà vẫn tràn thì xuống dòng (cân hai dòng).
 * - Khung phải có bề rộng do bố cục quyết định (block, flex-1 min-w-0, w-full, max-width...). Mặc định là block.
 * - min: cỡ tối thiểu theo px. Bỏ trống thì lấy ratio (mặc định 0.72) nhân cỡ gốc, không dưới floor (mặc định 9 px;
 *   thẻ cỡ theo cqw như HeroCard đặt floor 0 để co theo tỉ lệ).
 * - Bên trong có lề 0.08em hai bên cho nét viền và nét bút tràn (title-brush, sticker) khỏi bị cắt.
 * Không dùng trong thành phần render mỗi khung hình (HUD trận): đổi chữ thì mới đo lại, nhưng mỗi lần đo là một lần tính bố cục.
 */
export function FitText({ as = 'span', min, ratio = 0.72, floor = 9, className = '', style, children, ...rest }: HTMLAttributes<HTMLElement> & {
  as?: Tag; min?: number; ratio?: number; floor?: number; className?: string; style?: CSSProperties; children?: ReactNode;
}) {
  const root = useRef<HTMLElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const fit = useRef<Fit | null>(null);

  useLayoutEffect(() => {
    const r = root.current, i = inner.current;
    if (!r || !i) return;
    const f: Fit = { root: r, inner: i, min, ratio, floor, key: '', width: -1 };
    fit.current = f;
    fits.set(r, f);
    observer()?.observe(r);
    return () => { fits.delete(r); ro?.unobserve(r); pending.delete(f); fit.current = null; };
  }, []);

  // Mỗi lần render: chữ, lớp hoặc cỡ tối thiểu đổi thì đo lại; không đổi thì bỏ qua.
  useLayoutEffect(() => {
    const f = fit.current;
    if (!f) return;
    f.min = min; f.ratio = ratio; f.floor = floor;
    const key = `${f.inner.textContent}|${className}|${min}|${ratio}|${floor}`;
    if (key !== f.key) { f.key = key; schedule(f); }
  });

  return createElement(as, { ...rest, ref: root, className: `fit-text ${className}`, style },
    <span ref={inner} className="fit-text-in">{children}</span>);
}
