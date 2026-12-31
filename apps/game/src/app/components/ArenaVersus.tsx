// Màn VS trước trận Đấu trường. BattleScreen chiếu trước khi dựng trận (onDone thì trận mới chạy);
// xem lại không chiếu. Tông Sơn Thủy: hai dải giấy sương trượt vào từ hai phía (đối thủ từ phải ở trên, ta từ trái ở dưới) mang
// tên, lực chiến và chân dung 5 tướng; nét bút mực quệt chéo giữa màn, dấu son VS đóng xuống có rung nhẹ và giọt mực văng,
// câu đối thủ nói bật ra dưới dải đối thủ. Dấu chạm giấy ở 0,84 giây, khớp tiếng nện VERSUS_STAMP_AT của arenaSfx.versus(). Khoảng 2,1 giây rồi tự đóng; chạm bất kỳ lúc nào để bỏ qua; onDone gọi đúng một lần.
// DOM và CSS (arena-fx.css, chỉ animate transform và opacity). Giảm chuyển động (prefers-reduced-motion hoặc tổ tiên có
// data-reduced-motion): không trượt, không rung, không giọt mực, hiện mờ rồi tắt trong 1,6 giây.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { arenaTextOf, flagById } from '@nxt/data';
import type { ArenaOpponent } from '@nxt/data';
import type { Slot } from '@nxt/core';
import { arenaSfx } from '../../audio/arena';
import { preloadPortraits } from './Portrait';
import { HeroPortraitFrame } from './HeroFrame';
import { frameTierOfUnit, rarityOfUnit } from '../rarity';
import type { FrameTier, RarityTier } from '../rarity';
import { inkDrops, roughRect } from './arenaInk';
import './arena-fx.css';
import { FitText } from './FitText';
import { FlagImg } from './FlagImg';
import { PowerNumber } from './PowerNumber';

/** Thời gian chiếu (ms), khớp arena-fx.css. */
export const VERSUS_MS = 2100;
export const VERSUS_REDUCED_MS = 1600;

export interface ArenaVersusProps {
  /** Bot bản điểm (ArenaOpponent) hay chủ ghế bậc thang (ArenaSeatFoe: có rank). */
  opponent: Pick<ArenaOpponent, 'slot' | 'name' | 'power' | 'team' | 'line'> & { rank?: number; flag?: string; /** Nhãn thay tên bậc (Giải Cân Não). */ tier?: string };
  /** Đội tấn công của người chơi (đội chiến dịch). */
  lineup: Slot[];
  power: number;
  /** Tên người chơi (profile.name). */
  name: string;
  /** Id cờ hiệu của người chơi. */
  flag?: string;
  onDone: () => void;
}

const SEAL_EDGE = roughRect(13, 3, 3, 94, 94, 3.2, 10);
const SEAL_RIM = roughRect(29, 11, 11, 78, 78, 1.6, 8);
const DROPS = inkDrops(7, 10);

function prefersReduced(el: Element | null) {
  if (el?.closest('[data-reduced-motion]')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Tướng theo thứ tự ô (hàng trước tới hàng sau), tối đa 5. */
const teamIds = (units: readonly { heroId: string; cell: number }[]) =>
  [...units].sort((a, b) => a.cell - b.cell).slice(0, 5).map(u => u.heroId);

/** Khung bậc và VFX của tướng đối thủ (tính từ đơn vị), tướng ta đọc từ save. */
type FoeLook = Record<string, { frame: FrameTier; rarity: RarityTier }>;

function Band({ side, name, power, tier, heroes, foe, flag }: { side: 'foe' | 'me'; name: string; flag?: string; power: number; tier?: string; heroes: string[]; foe?: FoeLook }) {
  return (
    <div className={`avs-band is-${side}`}>
      <div className="avs-paper">
        <div className="avs-head">
          {flag && flagById(flag) && <FlagImg id={flag} size={34} />}
          <FitText className="avs-name">{name}</FitText>
          <span className="avs-meta">
            {tier && <span className="avs-tier">{tier}</span>}
            <span className="avs-power" title="Lực chiến">
              {side === 'foe'
                ? <PowerNumber value={power} size="md" glyph="sword" target={false} className="is-foe" />
                : <PowerNumber value={power} size="md" target={false} />}
            </span>
          </span>
        </div>
        <div className="avs-team">
          {heroes.map((id, i) => (
            <HeroPortraitFrame key={`${id}-${i}`} heroId={id} className="avs-pt hf-sm" flip={side === 'foe'} frame={foe?.[id]?.frame} rarity={foe?.[id]?.rarity} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ArenaVersus({ opponent, lineup, power, name, flag, onDone }: ArenaVersusProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);
  const [reduced, setReduced] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const firedRef = useRef(false);
  const sfxRef = useRef(false);
  const mine = useMemo(() => teamIds(lineup), [lineup]);
  const theirs = useMemo(() => teamIds(opponent.team), [opponent]);
  const foeLook = useMemo(() => Object.fromEntries(opponent.team.map(u => [u.heroId, { frame: frameTierOfUnit(u), rarity: rarityOfUnit(u) }])) as FoeLook, [opponent]);
  // Đối thủ là chủ ghế (ArenaSeatFoe có rank) thì nhãn là "Hạng N"; bản điểm cũ giữ tên bậc.
  const seatRank = opponent.rank;
  const tier = opponent.tier ?? (typeof seatRank === 'number' && seatRank > 0 ? `Hạng ${seatRank.toLocaleString('vi-VN')}` : arenaTextOf().tiers[opponent.slot]);

  const finish = () => {
    if (firedRef.current) return;
    firedRef.current = true;
    setDone(true);
    doneRef.current();
  };

  // Layout effect: biết giảm chuyển động trước khung đầu. Hẹn giờ thay animationend để vẫn kết thúc khi tab chạy nền.
  useLayoutEffect(() => {
    void preloadPortraits([...mine, ...theirs]);
    const red = prefersReduced(ref.current);
    setReduced(red);
    if (!sfxRef.current) { sfxRef.current = true; arenaSfx.versus(); }
    const id = window.setTimeout(finish, red ? VERSUS_REDUCED_MS : VERSUS_MS);
    return () => window.clearTimeout(id);
  }, []);

  if (done) return null;
  const skip = (e: { stopPropagation: () => void }) => { e.stopPropagation(); finish(); };
  return (
    <div ref={ref} className={`avs${reduced ? ' avs-reduced' : ''}`} onClick={skip} role="status"
      aria-label={`${name} đấu với ${opponent.name}`} data-testid="arena-versus">
      <div className="avs-veil" />
      <div className="avs-stage">
        <svg className="avs-slash" viewBox="0 0 400 44" preserveAspectRatio="none" aria-hidden>
          <path d="M2,26 C60,14 170,8 300,10 C350,11 380,14 398,19 C360,26 300,31 220,33 C140,35 60,33 2,26 Z" />
          <path className="avs-slash-dry" d="M30,20 C120,13 240,12 360,15 M70,31 C150,30 250,27 340,24" />
        </svg>
        <Band side="foe" name={opponent.name} power={opponent.power} tier={tier} heroes={theirs} foe={foeLook} flag={opponent.flag} />
        <Band side="me" name={name} power={power} heroes={mine} flag={flag} />
        {opponent.line && (
          <div className="avs-line"><span>{opponent.line}</span></div>
        )}
        <div className="avs-seal">
          <svg viewBox="0 0 100 100" aria-hidden>
            <path className="avs-seal-body" d={SEAL_EDGE} />
            <path className="avs-seal-rim" d={SEAL_RIM} />
          </svg>
          <span className="avs-seal-text">VS</span>
        </div>
        {!reduced && DROPS.map((p, i) => (
          <i key={i} className="avs-drop" style={{ '--a': `${p.a}deg`, '--d': p.d, '--s': p.s, '--t': p.t } as CSSProperties} />
        ))}
      </div>
      <div className="avs-hint">Chạm để bỏ qua</div>
    </div>
  );
}
