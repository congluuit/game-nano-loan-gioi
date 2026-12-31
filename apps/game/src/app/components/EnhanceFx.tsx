// Hiệu ứng cường hóa thành công: phủ lên thẻ món ở màn Kho, chạy một lần rồi gọi onDone.
// plus là cấp mới; mốc (plus chia hết cho 5 hoặc tới cấp tối đa) thì big true, hiệu ứng to hơn. Chạy bằng DOM và CSS
// (enhance-fx.css, chỉ animate transform và opacity), không dựng Pixi riêng; dưới 1 giây; tôn trọng prefers-reduced-motion.
// ui-equipment gắn: <EnhanceFx key={lần} plus={...} big={...} onDone={...} /> bên trong khung tương đối của thẻ món.
// Giữ nút cường hóa: đổi key mỗi lần để React tháo bản cũ (cả hẹn giờ của nó) rồi dựng bản mới, không chồng đống.
// Không tự phát tiếng: màn Kho gọi equipSfx.enhance(plus, big) cùng lúc gắn.
// Ưu tiên 5: cấp mốc (big) mở thêm màn lễ chung Ceremony dựng vào body (cột giữa màn):
// chữ "Cường Hóa", số cấp cũ qua mũi tên tới cấp mới, tên món và bảng chỉ số nếu chỗ gọi truyền. Khi đó onDone gọi lúc
// người chơi chạm đóng màn lễ (hoặc tự đóng sau ENHANCE_CEREMONY_MS), không phải lúc hiệu ứng thẻ xong. Cấp thường giữ
// hiệu ứng nhỏ trên thẻ như cũ để giữ nút cường hóa liên tục vẫn nhanh.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Ceremony, CeremonyBigNum, CeremonyItem, CeremonyLabel, CeremonyStats } from './Ceremony';
import type { CeremonyStatRow } from './Ceremony';
import './enhance-fx.css';

export interface EnhanceFxProps {
  plus: number;
  big?: boolean;
  onDone?: () => void;
  /** Tên món hiện ở dòng nhỏ trên tiêu đề màn lễ (chỉ cấp mốc); không bắt buộc. */
  name?: ReactNode;
  /** Bảng chỉ số trước sau cho màn lễ (chỉ cấp mốc); không bắt buộc. */
  stats?: CeremonyStatRow[];
  /** Ô món (EquipCard) đặt giữa màn lễ; không bắt buộc. */
  icon?: ReactNode;
}

/** Màn lễ cấp mốc tự đóng sau bấy nhiêu ms nếu không chạm. */
export const ENHANCE_CEREMONY_MS = 2600;

/** Thời gian chạy (ms), khớp với enhance-fx.css. */
const ENHANCE_FX_MS = { small: 520, big: 920, reduced: 360 } as const;

/** Màu mốc theo tông Sơn Thủy: +5 ngọc, +10 son, +15 kim nhũ ngả son. Cấp thường dùng kim nhũ nhạt. */
function tone(plus: number, big: boolean) {
  if (!big) return { c: '#e6d39c', c2: 'var(--color-gold)' };
  if (plus >= 15) return { c: 'var(--color-gold)', c2: 'var(--color-son)' };
  if (plus >= 10) return { c: '#e0735a', c2: 'var(--color-son)' };
  return { c: '#8fd0bb', c2: 'var(--color-ngoc)' };
}

function prefersReduced(el: Element | null) {
  if (el?.closest('[data-reduced-motion]')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Tia lửa tỏa ra: góc đều, độ dài và cỡ lệch theo hạt giống plus để render thuần (không Math.random). */
function sparks(n: number, seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 360 + rnd() * (300 / n);
    return { a, d: 0.75 + rnd() * 0.5, w: 0.7 + rnd() * 0.6, t: rnd() * 0.08 };
  });
}

export function EnhanceFx({ plus, big = false, onDone, name, stats, icon }: EnhanceFxProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);
  const [reduced, setReduced] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const list = useMemo(() => sparks(big ? 14 : 7, plus + (big ? 100 : 0)), [plus, big]);

  // Layout effect: biết reduced motion trước khi vẽ khung đầu, không lóe bản đầy đủ.
  useLayoutEffect(() => {
    const red = prefersReduced(ref.current);
    setReduced(red);
    const ms = red ? ENHANCE_FX_MS.reduced : big ? ENHANCE_FX_MS.big : ENHANCE_FX_MS.small;
    // Hẹn giờ thay cho animationend: vẫn chạy khi tab nền hoặc animation bị trình duyệt bỏ.
    const id = window.setTimeout(() => { setDone(true); if (!big) doneRef.current?.(); }, ms);
    return () => window.clearTimeout(id);
  }, [big]);

  const { c, c2 } = tone(plus, big);
  const ceremony = big && (
    <Ceremony title="Cường Hóa" kicker={name} accent={c2} mount="screen" autoClose={ENHANCE_CEREMONY_MS}
      onDone={() => doneRef.current?.()} ariaLabel={`Cường hóa lên +${plus}`} testId="enhance-ceremony" data={{ plus: String(plus) }}
      content={
        <>
          <CeremonyItem i={0}>
            <CeremonyLabel>Mốc cường hóa</CeremonyLabel>
            {icon && <div className="enh-cer-icon">{icon}</div>}
            <CeremonyBigNum from={plus > 1 ? `+${plus - 1}` : undefined} to={`+${plus}`} />
          </CeremonyItem>
          {stats && stats.length > 0 && (
            <CeremonyItem i={1}>
              <CeremonyLabel>Tăng thuộc tính</CeremonyLabel>
              <CeremonyStats rows={stats} />
            </CeremonyItem>
          )}
        </>
      } />
  );
  if (done) return ceremony || null;
  const style = { '--enh-c': c, '--enh-c2': c2 } as CSSProperties;
  const cls = `enh-fx ${big ? 'enh-big' : 'enh-small'}${reduced ? ' enh-reduced' : ''}`;
  return (
    <>
    {ceremony}
    <div ref={ref} className={cls} style={style} aria-hidden="true">
      <div className="enh-flash" />
      <div className="enh-rim" />
      {big && <div className="enh-rays" />}
      <div className="enh-ring" />
      {big && <div className="enh-ring enh-ring-2" />}
      <div className="enh-sweep" />
      {!reduced && list.map((p, i) => (
        <i key={i} className="enh-spark" style={{ '--a': `${p.a}deg`, '--d': p.d, '--w': p.w, '--t': `${p.t}s` } as CSSProperties} />
      ))}
      <div className="enh-num"><span data-t={`+${plus}`}>+{plus}</span></div>
    </div>
    </>
  );
}
