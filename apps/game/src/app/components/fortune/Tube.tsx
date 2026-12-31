// Ống xăm: giữ để lắc, thả thì xin quẻ. Chạm nhanh hay bấm Enter là lắc hộ một nhịp rồi xin luôn.
import { useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { audio } from '../../../audio';
import { t } from '../../../i18n';
import { useGame } from '../../store';
import { fortuneArt } from './art';

const TICK_MS = 115;
const MIN_SHAKE_MS = 700;

/** Thẻ trong ống tạm: [x, độ nhô, nghiêng]. */
const STICKS: [number, number, number][] = [
  [44, 34, -9], [56, 20, -6], [68, 30, -3], [80, 12, -1], [92, 26, 2], [104, 16, 4], [116, 31, 7], [50, 46, -5], [74, 42, -2], [98, 44, 3], [110, 48, 6]
];

function TubeDraft() {
  return (
    <svg viewBox="0 0 170 220" className="ff-tube-art" aria-hidden>
      <g stroke="#0b1110" strokeWidth="3" strokeLinejoin="round">
        {STICKS.map(([x, y, r]) => (
          <g key={x} className="ff-stick" transform={`rotate(${r} ${x} 120)`}>
            <rect x={x - 5} y={y} width="11" height="110" rx="4" fill="#c9b283" />
            <rect x={x - 5} y={y} width="11" height="17" rx="4" fill="#a5432f" />
          </g>
        ))}
        <path d="M30 92 Q85 112 140 92 L134 204 Q85 220 36 204 Z" fill="#b39a68" />
        <path d="M30 92 Q85 112 140 92 L138.500 110 Q85 130 31.500 110 Z" fill="#7d6540" />
        <path d="M33 178 Q85 196 137 178 L135.500 192 Q85 210 34.500 192 Z" fill="#7d6540" />
        <rect x="66" y="132" width="38" height="38" rx="3" fill="#a5432f" transform="rotate(-3 85 151)" />
      </g>
      <path d="M50 116 L53 184 M118 116 L115 184" stroke="#7d6540" strokeWidth="2.500" fill="none" />
    </svg>
  );
}

export function Tube({ disabled, still, busy, onDraw, onShaking }: {
  disabled: boolean; still: boolean; busy: boolean; onDraw: () => void; onShaking: (on: boolean) => void;
}) {
  const [shaking, setShaking] = useState(false);
  const since = useRef(0);
  const tick = useRef(0);
  const wait = useRef(0);

  const stop = () => {
    window.clearInterval(tick.current);
    window.clearTimeout(wait.current);
    tick.current = 0;
    setShaking(false);
    onShaking(false);
  };
  useEffect(() => () => { window.clearInterval(tick.current); window.clearTimeout(wait.current); }, []);

  const start = () => {
    if (disabled || busy || tick.current) return false;
    since.current = performance.now();
    if (!still) setShaking(true);
    onShaking(true);
    const click = () => {
      audio.play('pp_pin', { gain: 0.45, rate: 1.25 + Math.random() * 0.5 });
      if (!still && useGame.getState().state.settings.vibrate) navigator.vibrate?.(10);
    };
    click();
    tick.current = window.setInterval(click, TICK_MS);
    return true;
  };
  const release = () => {
    if (!tick.current) return;
    const left = still ? 0 : Math.max(0, MIN_SHAKE_MS - (performance.now() - since.current));
    wait.current = window.setTimeout(() => { stop(); onDraw(); }, left);
  };
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !start()) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* Con trỏ giả lập không giữ được. */ }
  };

  return (
    <button type="button" className={`ff-tube ${shaking ? 'is-shaking' : ''} ${busy ? 'is-busy' : ''}`} disabled={disabled} aria-label={t('fortune.ui.tube')}
      data-testid="fortune-tube" onPointerDown={down} onPointerUp={release} onPointerCancel={stop}
      onContextMenu={e => e.preventDefault()} onClick={e => { if (e.detail === 0 && start()) release(); }}>
      {fortuneArt.tube ? <img className="ff-tube-art" src={fortuneArt.tube} alt="" width={340} height={440} draggable={false} /> : <TubeDraft />}
    </button>
  );
}
