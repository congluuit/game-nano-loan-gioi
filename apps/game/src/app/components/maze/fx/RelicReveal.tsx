// Hiệu ứng nhận di vật.
// 1) Thẻ lật khi bảng chọn 1 trong 3 hiện ra:
//   {offer.map((id, i) => (
//     <RelicFlipCard key={id} index={i} count={offer.length} rarity={relicRarity(id)} onClick={() => pick(i)}>
//       ...mặt thẻ: RelicArt, tên, mô tả...
//     </RelicFlipCard>
//   ))}
//   Props: index (thứ tự lật, mỗi thẻ trễ RELIC_FLIP_GAP), count (tổng số thẻ, để thẻ đầu gọi tiếng lật cả loạt; bỏ trống thì
//   mỗi thẻ tự kêu), rarity 1..3 (viền tô màu bậc, bậc 3 có vệt mực kim nhũ quét qua một lần), selected (viền dày, nhấc lên),
//   delay (ms trước thẻ đầu), sound (mặc định true), still (bỏ lật, chỉ hiện dần), onClick, className, children (mặt thẻ).
//   Thẻ là button khi có onClick, không thì div. Mặt sau là giấy mực có dấu son vuông.
// 2) Lúc chọn xong một di vật:
//   {taken && <RelicTakeFx relic={def} onDone={() => setTaken(null)} />}
//   Props: relic (MazeRelicDef) hoặc group và rarity; size (cạnh hình, mặc định 96); still; sound; onDone (gọi sau RELIC_TAKE_MS
//   hoặc 260 ms khi still). Phủ toàn khung cha (position absolute, inset 0), chạm để bỏ qua (gọi onDone ngay).
//   Hình di vật dập xuống giữa, vòng mực tô màu bậc nở ra, vệt mực ngang lướt dưới. Tiếng: mazeSfx.relic(rarity).
import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { MazeRelicDef } from '@nxt/data';
import { audio } from '../../../../audio/engine';
import { mazeSfx, cardsPlan } from '../../../../audio/maze';
import { useStillMotion } from '../../InkSweep';
import { RelicArt } from './RelicArt';
import { RELIC_TINT, rarityOf, relicGroupOf } from './relicGroups';
import type { RelicGroup } from './relicGroups';
import { inkTex } from './InkOpenFx';
import './maze-fx.css';

/** Khoảng cách giữa hai thẻ lật (ms), bằng CARD_GAP của tiếng. */
export const RELIC_FLIP_GAP = 160;
export const RELIC_FLIP_MS = 420;
export const RELIC_TAKE_MS = 1100;

export interface RelicFlipCardProps {
  index?: number;
  count?: number;
  rarity?: number;
  selected?: boolean;
  delay?: number;
  sound?: boolean;
  still?: boolean;
  onClick?: () => void;
  className?: string;
  children?: ReactNode;
}

export function RelicFlipCard({ index = 0, count, rarity = 1, selected, delay = 0, sound = true, still, onClick, className = '', children }: RelicFlipCardProps) {
  const osStill = useStillMotion();
  const calm = still ?? osStill;
  const r = rarityOf(rarity);
  const at = delay + index * RELIC_FLIP_GAP;
  useEffect(() => {
    if (!sound || calm) return;
    let stop: (() => void) | undefined;
    if (count !== undefined) {
      if (index === 0) stop = mazeSfx.cards(count, delay / 1000);
    } else {
      const step = cardsPlan(index + 1)[index];
      const t = setTimeout(() => { if (step) audio.play(step.id, { rate: step.rate, variant: index % 3 }); }, at);
      stop = () => clearTimeout(t);
    }
    return () => stop?.();
    // Chạy một lần lúc gắn.
  }, []);
  const style = {
    '--mzfx-tint': RELIC_TINT[r],
    '--mzfx-at': `${at}ms`,
    '--mzfx-stroke': inkTex('stroke')
  } as CSSProperties;
  const cls = `mzfx-card rar-${r}${calm ? ' still' : ''}${selected ? ' selected' : ''} ${className}`;
  const inner = (
    <span className="mzfx-card-inner">
      <span className="mzfx-card-back" aria-hidden="true"><span className="mzfx-seal" /></span>
      <span className="mzfx-card-face">
        {children}
        {r === 3 && !calm && <span className="mzfx-card-sweep" aria-hidden="true" />}
      </span>
    </span>
  );
  return onClick
    ? <button type="button" className={cls} style={style} onClick={onClick} data-sfx="none">{inner}</button>
    : <div className={cls} style={style}>{inner}</div>;
}

export interface RelicTakeFxProps {
  relic?: MazeRelicDef;
  group?: RelicGroup;
  rarity?: number;
  size?: number;
  still?: boolean;
  sound?: boolean;
  onDone?: () => void;
}

export function RelicTakeFx({ relic, group, rarity, size = 96, still, sound = true, onDone }: RelicTakeFxProps) {
  const osStill = useStillMotion();
  const calm = still ?? osStill;
  const r = rarityOf(rarity ?? relic?.rarity ?? 1);
  const g = group ?? relicGroupOf(relic);
  const done = useRef(onDone);
  done.current = onDone;
  const fired = useRef(false);
  const finish = () => { if (!fired.current) { fired.current = true; done.current?.(); } };
  useEffect(() => {
    const stop = sound ? mazeSfx.relic(r) : undefined;
    const t = setTimeout(finish, calm ? 260 : RELIC_TAKE_MS);
    return () => { clearTimeout(t); stop?.(); };
    // Chạy một lần lúc gắn.
  }, []);
  const style = {
    '--mzfx-tint': RELIC_TINT[r],
    '--mzfx-size': `${size}px`,
    '--mzfx-ring': inkTex('ring'),
    '--mzfx-splash': inkTex('splash'),
    '--mzfx-stroke': inkTex('stroke')
  } as CSSProperties;
  return (
    <div className={`mzfx-take rar-${r}${calm ? ' still' : ''}`} style={style} onClick={finish} data-testid="mzfx-take">
      {!calm && <span className="mzfx-l take-splash" aria-hidden="true" />}
      {!calm && <span className="mzfx-l take-ring" aria-hidden="true" />}
      {!calm && <span className="mzfx-l take-stroke" aria-hidden="true" />}
      <RelicArt group={g} rarity={r} size={size} className="mzfx-take-art" />
    </div>
  );
}
