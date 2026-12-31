// Dãy sao của tướng: star sao sáng trên max ô. Vẽ bằng SVG (không dùng ký tự icon).
// Dùng ở thẻ tướng (size nhỏ) và màn Tướng chi tiết (size lớn).
// awakened: sao sáng đổi sang đỏ son ánh vàng (đã thức tỉnh). pop: sao mới nhất bật lên khi gắn (màn lễ).
// Tông Sơn Thủy: sao sáng kim nhũ bóng kim nhũ sẫm, viền mực, không quầng sáng.
// Sao động lấp lánh, gọn 10 sao:
//   - Hàng từ 6 ô trở lên chia 5 và 5 bằng một khe nhỏ (cùng một hàng). Ô chưa có là hốc mực mờ.
//   - Glowing (fx: "như heartbeat, phồng nhẹ rồi về, lấp lánh nhẹ quanh sao"): mỗi sao đã có đập hai nhịp
//     (1,12 rồi 1,06) và quầng sáng mềm sau sao sáng lên theo nhịp kèm chấm lấp lánh nhỏ ở mép, chu kỳ 2,5 đến 4 giây lệch pha
//     theo chỉ số và theo hàng; hàng đủ (star bằng max, từ 10 ô) thêm 2 hạt sáng (fx_spark) bay lên. Không có vệt quét.
//     fx 'self' tự chạy (chi tiết tướng, màn lễ), 'sched' chỉ chạy khi tổ tiên có lớp is-fx của bộ lập lịch HeroFrame (thẻ,
//     khung trong lưới), 'off' đứng yên. Mặc định 'self' khi max từ 5, 'off' với dãy 1 hay 3 sao (sao ải, nhãn sao đơn).
//   - Lên sao: sao mới bung từ 0 kèm vòng sáng và 4 tia (lớp is-star-up 0,7 giây). Chạy cả khi fx 'sched' (việc một lần).
//   - size 'em': cỡ sao theo font-size của cha (thẻ đặt bằng cqw để 10 sao vừa thẻ ở 360 và 390).
//   Chỉ transform, opacity; đứng yên khi html.motion-off, data-reduce-motion, prefers-reduced-motion (star-row.css).
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import './hero-upgrade.css';
import './star-row.css';

const STAR_PATH = 'M12 2.5l2.9 6.2 6.8.8-5 4.7 1.3 6.8L12 17.6 6 21l1.3-6.8-5-4.7 6.8-.8z';
/** Vệt sáng nhỏ ở cánh trên bên trái, cho sao sáng có khối kiểu cel. */
const SHINE_PATH = 'M9.4 9.6l2.1-4.4 1 2.2z';

const LIT = { fill: 'var(--color-gold)', shade: 'var(--color-gold-deep)', shine: 'var(--color-cream)' };
const LIT_AWAKENED = { fill: 'var(--color-son)', shade: 'var(--color-son-deep)', shine: 'var(--color-gold)' };
/** Hốc mực mờ cho ô chưa có. */
const HOLE = 'rgba(11, 17, 16, 0.55)';
const OUTLINE = 'var(--color-outline)';

export type StarFx = 'self' | 'sched' | 'off';

/** Chu kỳ và lệch pha lấp lánh theo chỉ số sao (tất định, không đồng loạt). */
const twinkle = (i: number) => ({ '--tw': `${(2.5 + ((i * 37) % 16) / 10).toFixed(2)}s`, '--td': `${(-((i * 53) % 30) / 10).toFixed(1)}s` }) as CSSProperties;

export function StarRow({ star, max, size = 14, className = '', awakened = false, pop = false, next, fx }: {
  star: number; max: number; size?: number | 'em'; className?: string; awakened?: boolean; pop?: boolean;
  /** Xem trước: sao từ star tới next - 1 vẽ sáng mờ và nhịp nhẹ, cho hộp thoại Lên sao. */
  next?: number;
  /** Lấp lánh: 'self' tự chạy, 'sched' theo is-fx của tổ tiên, 'off' đứng yên. Mặc định 'self' khi max từ 5. */
  fx?: StarFx;
}) {
  const c = awakened ? LIT_AWAKENED : LIT;
  const gradId = awakened ? 'nxt-star-aw' : 'nxt-star';
  const mode: StarFx = fx ?? (max >= 5 ? 'self' : 'off');
  const big = size === 'em' ? false : size >= 16;
  const px = size === 'em' ? '1em' : size;
  // Lên sao: các ô từ upFrom tới star - 1 có is-star-up 0,7 giây. pop: sao mới nhất bung lúc gắn.
  const prev = useRef(star);
  const [upFrom, setUpFrom] = useState<number | null>(pop ? Math.max(0, star - 1) : null);
  useEffect(() => {
    const p = prev.current;
    prev.current = star;
    if (star > p) setUpFrom(p);
  }, [star]);
  useEffect(() => {
    if (upFrom === null) return;
    const id = window.setTimeout(() => setUpFrom(null), 750);
    return () => window.clearTimeout(id);
  }, [upFrom]);
  const full = max >= 10 && star >= max;
  // Lệch pha riêng mỗi hàng (ngẫu nhiên lúc gắn) để các thẻ trong lưới không nhấp cùng nhịp.
  const [offset] = useState(() => `${(Math.random() * 4).toFixed(2)}s`);
  const split = max > 5;
  return (
    <span className={`sr sr-${mode} ${full ? 'is-full' : ''} ${awakened ? 'is-aw' : ''} inline-flex items-center ${className}`}
      style={mode !== 'off' ? { '--to': offset } as CSSProperties : undefined} role="img" aria-label={`${star} trên ${max} sao`}>
      {Array.from({ length: max }, (_, i) => {
        const soon = next !== undefined && i >= star && i < next;
        const lit = i < star || soon;
        const up = upFrom !== null && i >= upFrom && i < star;
        return (
          <span key={i} className={`sr-s ${i < star ? 'is-lit' : ''} ${up ? 'is-star-up' : ''} ${split && i === 5 ? 'sr-gap' : ''}`}
            style={i < star && mode !== 'off' ? twinkle(i) : undefined}>
            <svg width={px} height={px} viewBox="0 0 24 24" aria-hidden="true" className={soon ? 'hu-star-soon' : undefined}>
              {lit && i === 0 && (
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0.45" style={{ stopColor: c.fill }} />
                    <stop offset="0.46" style={{ stopColor: c.shade }} />
                  </linearGradient>
                </defs>
              )}
              <path d={STAR_PATH} style={{ fill: lit ? (big ? `url(#${gradId})` : c.fill) : HOLE, stroke: OUTLINE, strokeOpacity: lit ? 1 : 0.7 }}
                strokeWidth={big ? 2.2 : 2} strokeLinejoin="round" />
              {lit && big && <path d={SHINE_PATH} style={{ fill: c.shine }} opacity={0.85} />}
            </svg>
            {i < star && mode !== 'off' && <i className="sr-glow" aria-hidden />}
          </span>
        );
      })}
      {full && mode !== 'off' && (
        <>
          <i className="sr-spark" aria-hidden />
          <i className="sr-spark" aria-hidden />
        </>
      )}
    </span>
  );
}
