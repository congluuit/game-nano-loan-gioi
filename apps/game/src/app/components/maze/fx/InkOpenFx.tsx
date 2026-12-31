// Hiệu ứng mở ô Mê Cung: vệt mực lan dưới ô, vòng mực nở ra, làn mực khói bay lên rồi tan.
// Texture trắng nền trong ở public/vfx/maze/ink_*.webp làm mask, màu tô bằng CSS (mặc định theo loại ô).
//   <div style={{ position: 'relative' }}>
//     <NodeIcon kind={kind} />
//     {opening && <InkOpenFx kind={kind} onDone={() => setOpening(false)} />}
//   </div>
// Props:
//   kind      loại ô, chọn màu mực và cao độ tiếng (mazeSfx.open). Bỏ trống thì màu mực xanh đen, không kêu.
//   tint      màu mực riêng (ghi đè màu theo loại).
//   size      cạnh vùng hiệu ứng px, đặt giữa phần tử cha (mặc định 120, gấp khoảng 2,5 lần icon 48).
//   delay     trễ trước khi chạy (ms).
//   sound     false thì không tự gọi tiếng (mặc định true).
//   still     bỏ chuyển động (mặc định theo useStillMotion): chỉ còn một vệt mực mờ hiện rồi tắt trong 220 ms.
//   onDone    gọi một lần khi xong (INK_OPEN_MS, hoặc 220 ms khi still).
// Phần tử gốc pointer-events none, position absolute, nên cha cần position relative.
import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { MazeNodeKind } from '@nxt/data';
import { assetUrl } from '../../../../assets/url';
import { mazeSfx } from '../../../../audio/maze';
import { useStillMotion } from '../../InkSweep';
import './maze-fx.css';

/** Thời lượng đủ (ms), khớp keyframes trong maze-fx.css. */
export const INK_OPEN_MS = 720;
export const INK_OPEN_STILL_MS = 220;

/** Màu mực theo loại ô: trận mực xanh đen, tinh anh và boss son trầm, ô thưởng ngọc, kim nhũ hay tím sương. */
export const INK_TINT: Readonly<Record<MazeNodeKind, string>> = {
  battle: '#1b2625',
  elite: '#84251a',
  boss: '#84251a',
  chest: '#8c7234',
  spring: '#1d6150',
  merchant: '#8c7234',
  relic: '#6f6aa3',
  camp: '#32443f',
  event: '#32443f'
};

export const inkTex = (name: 'splash' | 'ring' | 'puff' | 'stroke') => `url("${assetUrl(`/vfx/maze/ink_${name}.webp`)}")`;

export interface InkOpenFxProps {
  kind?: MazeNodeKind;
  tint?: string;
  size?: number;
  delay?: number;
  sound?: boolean;
  still?: boolean;
  onDone?: () => void;
}

export function InkOpenFx({ kind, tint, size = 120, delay = 0, sound = true, still, onDone }: InkOpenFxProps) {
  const osStill = useStillMotion();
  const calm = still ?? osStill;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    let stopSound: (() => void) | undefined;
    if (sound && kind) timers.push(setTimeout(() => { stopSound = mazeSfx.open(kind); }, delay));
    timers.push(setTimeout(() => done.current?.(), delay + (calm ? INK_OPEN_STILL_MS : INK_OPEN_MS)));
    return () => { for (const t of timers) clearTimeout(t); stopSound?.(); };
    // Chạy một lần mỗi lần gắn; muốn chạy lại thì đổi key.
  }, []);
  const style = {
    width: size,
    height: size,
    '--mzfx-ink': tint ?? (kind ? INK_TINT[kind] : '#1b2625'),
    '--mzfx-delay': `${delay}ms`,
    '--mzfx-splash': inkTex('splash'),
    '--mzfx-ring': inkTex('ring'),
    '--mzfx-puff': inkTex('puff')
  } as CSSProperties;
  return (
    <span className={`mzfx-open${calm ? ' still' : ''}`} style={style} aria-hidden="true" data-testid="mzfx-open">
      <span className="mzfx-l splash" />
      {!calm && <span className="mzfx-l ring" />}
      {!calm && <span className="mzfx-l puff" />}
    </span>
  );
}
