// Cá Ngựa: 40 ô chạy quanh khung 11x11, xúc xắc và lời ô ở giữa. data-testid: horse-roll, horse-board, horse-event.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { horseView } from '@nxt/core';
import type { GameContent, PlayerState } from '@nxt/core';
import { eventGamesText } from '@nxt/data';
import type { EventDef, HorseCell } from '@nxt/data';
import { audio } from '../../../audio';
import { t } from '../../../i18n';
import { useAttnMotionOff } from '../../attn';
import { useGame } from '../../store';
import { RewardIcons } from '../event-extra/shared';
import { JadeButton } from '../GameButtons';
import type { ToastHandle } from '../ui';
import { gameArt } from './art';
import { GameFrame } from './GameFrame';

const SIDE = 11;
const STEP_MS = 150;
/** Ô thứ i nằm quanh viền, từ góc dưới trái, đi ngược lên rồi vòng theo chiều kim đồng hồ. */
const spot = (i: number): [number, number] => {
  const n = SIDE - 1;
  if (i < n) return [0, n - i];
  if (i < 2 * n) return [i - n, 0];
  if (i < 3 * n) return [n, i - 2 * n];
  return [4 * n - i, n];
};
const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function CellIcon({ cell }: { cell: HorseCell }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  switch (cell) {
    case 'gift': return <svg viewBox="0 0 24 24" {...p}><path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7C9 2 5 4 8 7M12 7c3-5 7-3 4 0" /></svg>;
    case 'chest': return <svg viewBox="0 0 24 24" {...p}><path d="M3 11h18v9H3zM3 11c0-8 18-8 18 0M10 10h4v5h-4z" /></svg>;
    case 'back': return <svg viewBox="0 0 24 24" {...p}><path d="M9 5 4 10l5 5M4 10h10c8 0 8 10 0 10h-3" /></svg>;
    case 'fwd': return <svg viewBox="0 0 24 24" {...p}><path d="m5 5 7 7-7 7M12 5l7 7-7 7" /></svg>;
    case 'again': return <svg viewBox="0 0 24 24" {...p}><path d="M5 5h14v14H5zM9 9h.1M15 15h.1M15 9h.1M9 15h.1" /></svg>;
    case 'start': return <svg viewBox="0 0 24 24" {...p}><path d="M3 11 12 4l9 7M6 10v10h12V10M10 20v-6h4v6" /></svg>;
    default: return null;
  }
}

function Horse() {
  return gameArt.horse ? <img src={gameArt.horse} alt="" draggable={false} /> : (
    <svg viewBox="0 0 48 48" aria-hidden>
      <path d="M13 43c0-10 4-13 5-18-4 2-8 3-10 0-2-4 5-8 8-13l1-7 6 5c10 1 16 9 15 20l-1 13z" fill="#b9543f" stroke="#0b1110" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M24 10c8 4 10 12 8 22" fill="none" stroke="#e8dcc4" strokeWidth="4" strokeLinecap="round" />
      <circle cx="19" cy="17" r="2.2" fill="#0b1110" />
      <path d="M12 43h27" stroke="#0b1110" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

interface Last { dice: number; cell: HorseCell; land: number; lap: number; reward: import('@nxt/data').Reward }

export function HorseGame({ def, state, now, content }: { def: EventDef; state: PlayerState; now: number; content: GameContent }) {
  const v = horseView(state, def.id, { now, content })!;
  const still = useAttnMotionOff();
  const [at, setAt] = useState<number | null>(null);
  const [rolling, setRolling] = useState(false);
  const [last, setLast] = useState<Last | null>(null);
  const toast = useRef<ToastHandle>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const n = v.cells.length;
  const pos = at ?? v.pos;

  const roll = async () => {
    if (rolling) return;
    setRolling(true);
    setAt(v.pos);
    const r = await useGame.getState().dispatchAsync({ kind: 'horse_roll', event: def.id });
    if (!alive.current) { if (r.ok && r.result.reward.length) useGame.getState().showReward(r.result.reward); return; }
    if (!r.ok) { setAt(null); setRolling(false); toast.current?.show(r.error); return; }
    const m = r.result.meta ?? {};
    const x: Last = { dice: Number(m['dice']), cell: m['cell'] as HorseCell, land: Number(m['land']), lap: Number(m['lap']), reward: r.result.reward };
    setLast({ ...x, cell: 'blank', lap: 0, reward: [] });
    const wait = (ms: number) => new Promise(ok => setTimeout(ok, ms));
    if (!still) {
      await wait(420);
      for (let k = 1; k <= x.dice && alive.current; k++) { setAt((v.pos + k) % n); audio.play('ui_click', { rate: 0.9 + k * 0.05 }); await wait(STEP_MS); }
      if (Number(m['pos']) !== x.land) await wait(320);
    }
    if (alive.current) { setAt(null); setLast(x); setRolling(false); }
    if (x.lap > 0 && x.reward.length > 0) useGame.getState().showReward(x.reward);
    else if (x.reward.length > 0) audio.play('ui_reward');
  };

  const [cx, cy] = spot(pos);
  const free = v.laps >= v.max;
  return (
    <GameFrame def={def} turns={v.turns} toast={toast}
      prizes={[
        { label: t('event_games.ui.horse.giftCell'), reward: v.small }, { label: t('event_games.ui.horse.chestCell'), reward: v.chest },
        ...v.big.map((reward, i) => ({ label: t('event_games.ui.horse.lapN', { n: i + 1 }), reward, done: v.laps > i }))
      ]}
      action={<JadeButton size="lg" disabled={rolling || v.turns.left <= 0} onClick={() => void roll()} data-testid="horse-roll">{t('event_games.ui.horse.roll')} ({v.turns.left})</JadeButton>}>
      <section className="eg-horse" data-testid="horse-board" data-pos={v.pos} data-laps={v.laps} style={gameArt.board ? { backgroundImage: `url("${gameArt.board}")` } : undefined}>
        {v.cells.map((c, i) => {
          const [x, y] = spot(i);
          return (
            <span key={i} className={`eg-cell is-${c} ${i === pos ? 'is-here' : ''}`} style={{ gridColumn: x + 1, gridRow: y + 1 }}
              role="img" aria-label={`${t('event_games.ui.horse.cell', { n: i })}: ${eventGamesText.cells[c]}`}><CellIcon cell={c} /></span>
          );
        })}
        <span className={`eg-token ${still ? 'is-still' : ''}`} style={{ '--x': cx, '--y': cy } as CSSProperties}><Horse /></span>
        <div className="eg-mid">
          <b className="font-brush">{free ? t('event_games.ui.horse.freeLap', { n: v.laps + 1 }) : t('event_games.ui.horse.lap', { n: v.laps + 1, max: v.max })}</b>
          <span key={`${last?.dice}-${v.turns.left}`} className={`eg-dice ${rolling && !still ? 'is-roll' : ''}`} role="img" aria-label={last ? t('event_games.ui.horse.rolled', { n: last.dice }) : undefined}>
            {Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[last?.dice ?? 1]!.includes(i) ? 'is-on' : ''} />)}
          </span>
          <p data-testid="horse-event" aria-live="polite">
            {!last ? t(pos > 0 ? 'event_games.ui.horse.cell' : 'event_games.ui.horse.start', { n: pos }) : last.lap > 0 ? t('event_games.ui.horse.lapDone', { n: last.lap })
              : last.cell === 'blank' ? t('event_games.ui.horse.rolled', { n: last.dice }) : eventGamesText.cells[last.cell]}
          </p>
          {last && last.reward.length > 0 ? <RewardIcons reward={last.reward} size={26} />
            : free ? <small>{t('event_games.ui.horse.noReward', { n: v.max })}</small>
              : <small className="eg-next">{t('event_games.ui.horse.lapN', { n: v.laps + 1 })}<RewardIcons reward={v.big[v.laps]!} size={24} /></small>}
        </div>
      </section>
    </GameFrame>
  );
}
