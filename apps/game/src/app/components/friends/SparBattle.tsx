// Giao Hữu: đánh đội phòng thủ của bạn (GET /v1/friends/team/:id) bằng đội chiến dịch của mình.
// Không lệnh core, không vé, không thưởng. Trận dựng như trận Đấu trường thật (mode arena, cả hai đội có Hợp Kích)
// với seed ngẫu nhiên, chạy trên app Pixi dùng chung (battle/host.ts) trong một lớp phủ của màn Bạn bè, nên store không cần phiên.
// Màn kết quả có Xem lại và Xem Rạp (dựng lại đúng trận theo lệnh đã ghi), Đánh lại là seed mới.
// Hai bên mang Linh Thú như Đấu trường: phe ta con đang mang (petInputOf), phe bạn con trên thẻ (foe.pet).
// data-testid: fr-spar-battle, fr-spar-canvas.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { battleGate, defaultContent, petInputOf } from '@nxt/core';
import { content, stageDef } from '@nxt/data';
import { hashSeed, teamPower } from '@nxt/sim';
import type { Battle, BattleCommand, BattleInput, BattleLog, UnitSnap } from '@nxt/sim';
import { lineupInput, selState, useGame } from '../../store';
import type { FriendTeam } from '../../../net/friends';
import { acquireApp, getApp, loadBattleBg } from '../../../battle/host';
import { battleHeroIds, preloadHeroes } from '../../../assets/preload';
import { BattleView } from '../../../battle/BattleView';
import { BattleDirector } from '../../../battle/director';
import { BattleHud } from '../BattleHud';
import type { BattleHudHandle } from '../BattleHud';
import { BattleResult } from '../BattleResult';
import { TheaterBar } from '../TheaterBar';
import { ft } from './common';

const inputOf = (b: Battle | undefined): ((c: BattleCommand) => void) | null =>
  b && typeof b.input === 'function' ? (c: BattleCommand) => b.input(c) : null;

function sparInput(foe: FriendTeam): BattleInput {
  const st = useGame.getState().state;
  const pet = petInputOf(st, defaultContent());
  return {
    seed: hashSeed(Date.now(), Math.random()) >>> 0, mode: 'arena',
    left: { units: lineupInput(st), combo: true, ...(pet ? { pet } : {}) }, right: { units: foe.team, combo: true, ...(foe.pet ? { pet: foe.pet } : {}) }
  };
}

export function SparBattle({ foe, onClose }: { foe: FriendTeam; onClose: () => void }) {
  const state = useGame(selState);
  const [input, setInput] = useState(() => sparInput(foe));
  const [run, setRun] = useState(0);
  const [snaps, setSnaps] = useState<UnitSnap[] | null>(null);
  const [result, setResult] = useState<{ win: boolean; log: BattleLog; replay: boolean } | null>(null);
  const [theater, setTheater] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const hud = useRef<BattleHudHandle>(null);
  const view = useRef<BattleView | null>(null);
  const director = useRef<BattleDirector | null>(null);
  const replaying = useRef(false);
  const theaterNext = useRef(false);
  const replayInput = useRef<BattleInput | null>(null);
  const bg = useMemo(() => stageDef(Math.max(1, state.campaign.cleared)).chapter.bg, []);
  const gate = battleGate(state, defaultContent(), false);
  const speed = Math.min(state.settings.speed, gate.max) as 1 | 2 | 3;
  const speedNow = useRef(speed);
  speedNow.current = speed;
  const { dispatch } = useGame.getState();

  useEffect(() => {
    let cancelled = false;
    let unsync: (() => void) | null = null;
    setResult(null); setSnaps(null);
    const replay = replaying.current;
    const runInput = replay && replayInput.current ? replayInput.current : input;
    const cin = replay && theaterNext.current;
    theaterNext.current = false;
    // Giữ app trận chạy trong lúc màn này dùng (battle/host.ts acquireApp), nhả khi rời.
    const release = acquireApp();
    void Promise.all([getApp(), loadBattleBg(bg), preloadHeroes(battleHeroIds(runInput))]).then(([app]) => {
      if (cancelled || !host.current) return;
      host.current.appendChild(app.canvas);
      app.resizeTo = host.current;
      app.resize();
      const dir = new BattleDirector({ theater: cin, camera: false, caption: { mode: 'arena' }, seed: runInput.seed });
      director.current = dir;
      setTheater(cin);
      const v = new BattleView(app, runInput, content, {
        bg, director: dir,
        onEnd: log => {
          if (!replay) replayInput.current = log.inputs?.length ? { ...input, inputs: log.inputs } : input;
          if (!cancelled) setResult({ win: log.winner === 0, log, replay });
        }
      });
      const send = inputOf(v.battle);
      if (send && !replay && !useGame.getState().state.settings.auto) send({ kind: 'auto', on: false });
      v.setSpeed(speedNow.current);
      view.current = v;
      if (import.meta.env.DEV) (window as unknown as { __battle?: BattleView }).__battle = v;
      const sync = () => hud.current?.sync(v.battle.units, Math.max(0, Math.ceil((runInput.maxTime ?? 90) - v.battle.time)), v.battle.time > 0 && !v.battle.done);
      app.ticker.add(sync);
      unsync = () => app.ticker.remove(sync);
      setSnaps(v.battle.snaps);
      void v.run();
    });
    return () => {
      cancelled = true;
      unsync?.();
      director.current = null;
      view.current?.destroy();
      view.current = null;
      void getApp().then(app => { if (app.canvas.parentElement) app.canvas.remove(); });
      release();
    };
  }, [input, run]);

  useEffect(() => { view.current?.setSpeed(speed); }, [speed]);

  const onSkip = useCallback(() => { if (view.current && view.current.battle.time > 0) view.current.skip(); }, []);
  const onPause = useCallback((on: boolean) => { view.current?.setPaused(on); }, []);
  const auto = state.settings.auto;
  const control = useMemo(() => (!replaying.current ? {
    auto,
    onAuto: (on: boolean) => { dispatch({ kind: 'set_auto', auto: on }); inputOf(view.current?.battle)?.({ kind: 'auto', on }); },
    onUlt: (uid: string) => { inputOf(view.current?.battle)?.({ kind: 'ult', uid }); }
  } : undefined), [auto, run]);
  const enterTheater = useCallback(() => {
    if (!director.current) return;
    director.current.setTheater(true);
    setTheater(true);
  }, []);
  const exitTheater = () => { director.current?.setTheater(false); setTheater(false); };
  const replay = (cinema: boolean) => { replaying.current = true; theaterNext.current = cinema; setRun(r => r + 1); };
  const fresh = () => { replaying.current = false; replayInput.current = null; setInput(sparInput(foe)); };
  const title = ft('spar.title');

  return (
    <div className="absolute inset-0 z-40 bg-ink" data-testid="fr-spar-battle">
      <div ref={host} className="absolute inset-0" data-testid="fr-spar-canvas" />
      <div className={theater ? 'hidden' : 'contents'}>
        {snaps && (
          <BattleHud ref={hud} units={snaps} stageLabel={title} title={title} chapterName={foe.card.name} boss={false}
            speed={speed} maxSpeed={gate.max} canSkip onSpeed={s => dispatch({ kind: 'set_speed', speed: s })} onSkip={onSkip} onPause={onPause}
            control={control} onTheater={enterTheater} onLeave={onClose} />
        )}
      </div>
      {theater && !result && <TheaterBar recording={false} onExit={exitTheater} onCancel={() => undefined} />}
      {!snaps && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="chip animate-pop-in px-4 py-1.5 text-sm text-muted">{ft('spar.heading', { name: foe.card.name })}</div>
        </div>
      )}
      {result && (
        <BattleResult log={result.log} win={result.win} gold={0} replay={result.replay}
          heading={ft('spar.heading', { name: foe.card.name })}
          note={ft('spar.note')}
          teams={{ ally: { power: teamPower(input.left.units, content) }, foe: { name: foe.card.name, power: teamPower(input.right.units, content) } }}
          onReplay={() => replay(false)} onTheater={() => replay(true)}
          onRetry={fresh}
          onHome={onClose} homeLabel={ft('spar.home')} />
      )}
    </div>
  );
}
