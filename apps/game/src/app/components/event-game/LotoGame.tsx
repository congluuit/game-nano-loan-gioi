// Lô Tô: câu rao, tờ 25 số, dấu đóng số đã kêu. data-testid: loto-call, loto-sheet, loto-verse.
import { useRef, useState } from 'react';
import { LOTO_LINES, lotoView } from '@nxt/core';
import type { GameContent, PlayerState } from '@nxt/core';
import { eventGamesText } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import { audio } from '../../../audio';
import { t } from '../../../i18n';
import { useGame } from '../../store';
import { RewardIcons } from '../event-extra/shared';
import { JadeButton } from '../GameButtons';
import { Portrait } from '../Portrait';
import type { ToastHandle } from '../ui';
import { gameArt } from './art';
import { GameFrame } from './GameFrame';

interface Last { number: number; hit: boolean; lines: number; full: boolean; /** Tờ vừa kín, giữ trên màn tới lượt kêu kế. */ sheet?: number[] }

export function LotoGame({ def, state, now, content }: { def: EventDef; state: PlayerState; now: number; content: GameContent }) {
  const v = lotoView(state, def.id, { now, content })!;
  const [last, setLast] = useState<Last | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useRef<ToastHandle>(null);

  const call = async () => {
    if (busy) return;
    setBusy(true);
    const r = await useGame.getState().dispatchAsync({ kind: 'loto_call', event: def.id });
    setBusy(false);
    if (!r.ok) { toast.current?.show(r.error); return; }
    const m = r.result.meta ?? {};
    const lines = Number(m['lines']), full = m['full'] === true;
    setLast({ number: Number(m['number']), hit: m['hit'] === true, lines, full, ...(full ? { sheet: v.numbers } : {}) });
    audio.play(lines > 0 ? 'ui_reward' : m['hit'] ? 'ui_confirm' : 'ui_click');
    if (full) useGame.getState().showReward(r.result.reward);
    else if (lines > 0) toast.current?.show(<span className="eg-toast">{t('event_games.ui.loto.line')}<RewardIcons reward={r.result.reward} /></span>, 2200);
  };

  const over = v.sheet >= v.max;
  const numbers = last?.sheet ?? v.numbers;
  const called = new Set(last?.sheet ?? v.called);
  const inLine = new Set((last?.sheet ? LOTO_LINES.map((_, i) => i) : v.lines).flatMap(i => LOTO_LINES[i]!));
  const verse = last ? eventGamesText.loto[last.number - 1] : undefined;
  const shown = last?.sheet ? v.sheet : Math.min(v.sheet + 1, v.max);
  const status = last?.full ? t('event_games.ui.loto.full') : v.sure ? t('event_games.ui.loto.sure') : t('event_games.ui.loto.dry', { n: v.toSure });

  return (
    <GameFrame def={def} turns={v.turns} toast={toast}
      prizes={[{ label: t('event_games.ui.loto.perLine'), reward: v.small }, ...v.big.map((reward, i) => ({ label: t('event_games.ui.loto.sheetN', { n: i + 1 }), reward, done: v.sheet > i }))]}
      action={<JadeButton size="lg" disabled={busy || over || v.turns.left <= 0} onClick={() => void call()} data-testid="loto-call">{t('event_games.ui.loto.call')} ({v.turns.left})</JadeButton>}>
      <section className="eg-verse" data-testid="loto-verse" aria-live="polite">
        {verse && last ? (
          <>
            <Portrait heroId={verse.hero} className="eg-verse-face w-14" />
            <p key={`${last.number}-${v.called.length}`}><span>{verse.a}</span><span>{verse.b}</span><small>{last.hit ? t('event_games.ui.loto.hit') : t('event_games.ui.loto.miss', { n: last.number })}</small></p>
            <b key={last.number} className={`eg-ball num ${last.hit ? 'is-hit' : ''}`} aria-label={t('event_games.ui.loto.number', { n: last.number })}>{last.number}</b>
          </>
        ) : <p className="is-idle">{t(over ? 'event_games.ui.loto.done' : 'event_games.ui.loto.start')}</p>}
      </section>
      <section className={`eg-sheet ${over || last?.sheet ? 'is-full' : ''}`} data-testid="loto-sheet" data-sheet={v.sheet}>
        <header><b className="font-brush">{t('event_games.ui.loto.sheet', { n: shown, max: v.max })}</b><span className={v.sure && !over ? 'is-sure' : ''}>{over ? t('event_games.ui.loto.done') : status}</span></header>
        <ol>
          {numbers.map((n, i) => (
            <li key={n} className={`num ${called.has(n) ? 'is-on' : ''} ${inLine.has(i) ? 'is-line' : ''} ${last?.number === n ? 'is-new' : ''}`}>
              {n}
              {called.has(n) && <i aria-hidden style={gameArt.stamp ? { background: `url("${gameArt.stamp}") center / contain no-repeat` } : undefined} />}
            </li>
          ))}
        </ol>
      </section>
    </GameFrame>
  );
}
