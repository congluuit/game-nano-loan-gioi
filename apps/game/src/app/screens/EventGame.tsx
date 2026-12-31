// Màn trò chơi của sự kiện Lô Tô, Cá Ngựa, Ghép Tranh. store.eventGame là id sự kiện đang mở.
import { useEffect, useState } from 'react';
import { defaultContent, findGame } from '@nxt/core';
import { t } from '../../i18n';
import { HorseGame } from '../components/event-game/HorseGame';
import { LotoGame } from '../components/event-game/LotoGame';
import { PiecesGame } from '../components/event-game/PiecesGame';
import { JadeButton } from '../components/GameButtons';
import { ScreenShell } from '../components/ScreenShell';
import { gameNow, selState, useGame } from '../store';

const GAMES = { loto: LotoGame, ca_ngua: HorseGame, ghep_tranh: PiecesGame };

export function EventGame() {
  const state = useGame(selState);
  const id = useGame(s => s.eventGame);
  const [, tick] = useState(0);
  useEffect(() => { const h = setInterval(() => tick(n => n + 1), 15000); return () => clearInterval(h); }, []);
  const now = gameNow();
  const content = defaultContent();
  const r = findGame(state, id, null, { now, content });
  if (typeof r === 'string') {
    return (
      <ScreenShell className="eg-screen" testId="event-game-none" onBack={() => useGame.getState().openEvents(null)}>
        <div className="eg-none"><p>{t('event_games.ui.none')}</p><JadeButton onClick={() => useGame.getState().openEvents(null)}>{t('event_games.ui.back')}</JadeButton></div>
      </ScreenShell>
    );
  }
  const Game = GAMES[r.def.kind];
  return <Game key={r.run.run} def={r.def} state={state} now={now} content={content} />;
}
