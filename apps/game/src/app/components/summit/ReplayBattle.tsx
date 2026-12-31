// Xem lại trận Giải Đỉnh Cao. Chạy lại sim bằng đầu vào trận server trả (GET /v1/summit/match/:id,
// SummitMatchReplay.games) trên app Pixi dùng chung (battle/host.ts) trong một lớp phủ của màn Giải, như Giao Hữu
// (friends/SparBattle.tsx). Không lệnh core, không thưởng, không điều khiển (trận đã đánh, chỉ xem): HUD không có nút tuyệt kỹ,
// màn kết quả có Xem lại, Rạp và Lưu clip, không có Đánh lại.
// Bên trái, bên phải mỗi ván theo summitGameSides của @nxt/data (ván chẵn hạt giống tốt hơn đứng phải). Chuỗi chung kết nhiều
// ván: hàng chip Trận 1, 2, 3 ở trên để chọn ván.
// Người xem (battle/viewer.ts): người xem là một bên của ván thì chữ dập, tiếng, màn kết quả chấm thắng thua theo bên đó (side);
// không phải thì trung lập (spectator): màn kết quả ghi "<tên bên thắng> thắng", không dập Chiến Thắng hay Thất Bại, không kêu.
// Chung kết: trước mỗi ván có màn cut-in DOM (dải mực "Chung kết", hai chân dung trong khung, tên hai bên, số ván) rồi trận mới
// chạy; trong trận có dòng caption riêng ở mép trên (summit.replay.final_caption), kết quả có câu chọn theo seed trong
// final_captions. Xem ở Rạp (và Lưu clip) thì lớp DOM nhường cho tấm tiêu đề Pixi của Theater (TheaterOptions.title: Chung kết,
// tên hai bên, số trận, câu chú thích) và caption cuối trận mode summit_final của captions.json, nên clip quay có đủ chữ.
// data-testid: sm-replay, sm-replay-canvas, sm-replay-games, sm-replay-game-<n>, sm-cutin, sm-final-caption.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { battleGate, defaultContent } from '@nxt/core';
import type { SummitBracket, SummitMatchReplay } from '@nxt/core';
import { captionsData, content, stageDef, summitCaptionMode } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import type { BattleLog, UnitSnap } from '@nxt/sim';
import { selState, useGame } from '../../store';
import { acquireApp, getApp, loadBattleBg } from '../../../battle/host';
import { battleHeroIds, preloadHeroes } from '../../../assets/preload';
import { BattleView } from '../../../battle/BattleView';
import { BattleDirector, ClipRecorder, recorderSupport } from '../../../battle/director';
import type { ClipFile } from '../../../battle/director';
import type { TheaterTitle } from '../../../battle/director/Theater';
import { viewerSideOf } from '../../../battle/viewer';
import type { ViewerSide } from '../../../battle/viewer';
import { audio } from '../../../audio';
import { cinemaSfx } from '../../../audio/cinema';
import { BattleHud } from '../BattleHud';
import type { BattleHudHandle } from '../BattleHud';
import { BattleResult } from '../BattleResult';
import { ShareSheet } from '../ShareSheet';
import { TheaterBar } from '../TheaterBar';
import { FramedPortrait } from '../../screens/Profile';
import { gameSides } from '../../../net/summit';
import { avatarOf, isMe } from './MatchCard';
import { smt, smtRaw, stageName } from './text';

const CUTIN_MS = 1900;
/** Quay thêm chừng này mili giây sau khi trận báo xong để caption cuối trận nằm trọn trong clip (như BattleScreen). */
const CLIP_TAIL_MS = 1500;
/** Xem Rạp không quay: chờ chừng này trước khi hiện màn kết quả cho kịp đọc caption. */
const THEATER_TAIL_MS = 2200;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export function ReplayBattle({ replay, bracket: b, myId = '', onClose }: { replay: SummitMatchReplay; bracket: SummitBracket; myId?: string; onClose: () => void }) {
  const state = useGame(selState);
  const { match } = replay;
  const final = match.stage === 'final';
  const [game, setGame] = useState(0);
  const [run, setRun] = useState(0);
  const [snaps, setSnaps] = useState<UnitSnap[] | null>(null);
  const [result, setResult] = useState<{ log: BattleLog } | null>(null);
  const [theater, setTheater] = useState(false);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<{ file: ClipFile; caption: string | null } | null>(null);
  const [cutin, setCutin] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const hud = useRef<BattleHudHandle>(null);
  const view = useRef<BattleView | null>(null);
  const director = useRef<BattleDirector | null>(null);
  const recorder = useRef<ClipRecorder | null>(null);
  const clipExported = useRef(false);
  const cinemaNext = useRef({ theater: false, record: false });
  const cutinNext = useRef(final);
  const canClip = useMemo(() => recorderSupport().ok, []);
  const bg = useMemo(() => stageDef(Math.max(1, state.campaign.cleared)).chapter.bg, []);
  const gate = battleGate(state, defaultContent(), false);
  const speed = Math.min(state.settings.speed, gate.max) as 1 | 2 | 3;
  const speedNow = useRef(speed);
  speedNow.current = speed;
  const { dispatch } = useGame.getState();

  const cur = replay.games[Math.min(game, replay.games.length - 1)]!;
  const sides = gameSides(match, game);
  const L = b.entrants[sides.left], R = b.entrants[sides.right];
  const names: [string, string] = [L?.name ?? '?', R?.name ?? '?'];
  // Người xem là hạt giống nào trong bảng (không có: trung lập), rồi đứng bên nào của ván này.
  const meSeed = b.entrants.findIndex(e => isMe(e, myId));
  const viewer: ViewerSide = viewerSideOf(sides.left, sides.right, meSeed >= 0 ? meSeed : null);
  const title = `${stageName(match.stage)}${replay.games.length > 1 ? `, ${smt('replay.game', { n: game + 1 })}` : ''}`;
  const heading = smt('replay.heading', { a: names[0], b: names[1] });
  const viewerNow = useRef(viewer);
  viewerNow.current = viewer;
  // Tấm tiêu đề Pixi của Rạp (vào clip): tên vòng (chung kết: chữ cut-in), hai bên và số trận, câu chú thích chung kết.
  const theaterTitle: TheaterTitle = {
    head: final ? smt('replay.final_cutin') : stageName(match.stage),
    sub: `${heading}${replay.games.length > 1 ? `, ${smt('replay.game', { n: game + 1 })}` : ''}`,
    ...(final ? { note: smt('replay.final_caption') } : {})
  };
  const titleNow = useRef(theaterTitle);
  titleNow.current = theaterTitle;

  useEffect(() => {
    let cancelled = false;
    let unsync: (() => void) | null = null;
    let timer = 0;
    setResult(null); setSnaps(null);
    const input = cur.input;
    const cin = cinemaNext.current;
    cinemaNext.current = { theater: false, record: false };
    // Ở Rạp, tấm tiêu đề Pixi thay cut-in DOM (cut-in DOM không vào clip).
    const showCut = cutinNext.current && !cin.theater;
    cutinNext.current = false;
    // Giữ app trận chạy trong lúc màn này dùng (battle/host.ts acquireApp), nhả khi rời.
    const release = acquireApp();
    void Promise.all([getApp(), loadBattleBg(bg), preloadHeroes(battleHeroIds(input))]).then(([app]) => {
      if (cancelled || !host.current) return;
      host.current.appendChild(app.canvas);
      app.resizeTo = host.current;
      app.resize();
      const dir = new BattleDirector({
        theater: cin.theater, camera: false, caption: { mode: summitCaptionMode(match.stage) }, seed: input.seed,
        viewer: viewerNow.current, title: titleNow.current
      });
      director.current = dir;
      setTheater(cin.theater);
      const v = new BattleView(app, input, content, {
        bg, director: dir, replay: true, viewer: viewerNow.current,
        onEnd: log => {
          if (cancelled) return;
          const rec = recorder.current;
          if (rec) {
            recorder.current = null;
            void finishClip(rec, dir).then(() => { if (!cancelled) setResult({ log }); });
          } else if (dir.theaterOn) {
            void sleep(THEATER_TAIL_MS).then(() => { if (!cancelled) setResult({ log }); });
          } else setResult({ log });
        }
      });
      // Rạp và quay clip chạy x1 cho kịp đọc chữ.
      v.setSpeed(cin.theater ? 1 : speedNow.current);
      view.current = v;
      if (cin.record) {
        cinemaSfx.recStart();
        const rec = new ClipRecorder({
          app, frame: () => dir.frameRect(), audio: audio.captureStream(), watermark: captionsData.watermark,
          name: `nano-xep-tran-summit-${match.stage}-${input.seed}`
        });
        recorder.current = rec;
        rec.start();
        setRecording(true);
      }
      if (import.meta.env.DEV) (window as unknown as { __battle?: BattleView }).__battle = v;
      const sync = () => hud.current?.sync(v.battle.units, Math.max(0, Math.ceil((input.maxTime ?? 90) - v.battle.time)), v.battle.time > 0 && !v.battle.done);
      app.ticker.add(sync);
      unsync = () => app.ticker.remove(sync);
      setSnaps(v.battle.snaps);
      // Chung kết: cut-in đứng đủ CUTIN_MS sau khi sân đã dựng (tải lâu cũng không nuốt mất), rồi trận mới chạy.
      if (!showCut) { void v.run(); return; }
      setCutin(true);
      timer = window.setTimeout(() => { if (!cancelled) { setCutin(false); void v.run(); } }, CUTIN_MS);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      setCutin(false);
      recorder.current?.cancel(); recorder.current = null;
      setRecording(false);
      unsync?.();
      director.current = null;
      view.current?.destroy();
      view.current = null;
      void getApp().then(app => { if (app.canvas.parentElement) app.canvas.remove(); });
      release();
    };
  }, [game, run]);

  useEffect(() => { if (!director.current?.theaterOn) view.current?.setSpeed(speed); }, [speed]);

  /** Quay xong: chờ đoạn đuôi cho caption, đóng file, mở bảng chia sẻ. */
  const finishClip = async (rec: ClipRecorder, dir: BattleDirector) => {
    await sleep(CLIP_TAIL_MS);
    setRecording(false);
    try {
      const file = await rec.stop();
      cinemaSfx.recDone();
      clipExported.current = false;
      setClip({ file, caption: dir.caption });
    } catch (e) {
      if (import.meta.env.DEV) console.warn('[summit] quay clip lỗi:', e);
    }
  };

  const onSkip = useCallback(() => { if (view.current && view.current.battle.time > 0) view.current.skip(); }, []);
  const onPause = useCallback((on: boolean) => { view.current?.setPaused(on); }, []);
  const enterTheater = useCallback(() => {
    if (!director.current) return;
    director.current.setTheater(true);
    setTheater(true);
    view.current?.setSpeed(1);
  }, []);
  const exitTheater = () => { director.current?.setTheater(false); setTheater(false); view.current?.setSpeed(speedNow.current); };
  const cancelClip = () => { recorder.current?.cancel(); recorder.current = null; setRecording(false); };
  const again = (theaterOn: boolean, record = false) => { cinemaNext.current = { theater: theaterOn, record }; setClip(null); setRun(r => r + 1); };
  const pickGame = (g: number) => { if (g === game) return; cutinNext.current = final; setGame(g); };
  const onClipDone = () => {
    if (!clipExported.current) { clipExported.current = true; dispatch({ kind: 'client_event', event: 'clip_exported' }); }
    cinemaSfx.shared();
  };
  const lines = smtRaw<string[]>('replay.final_captions') ?? [];
  const endLine = lines.length ? lines[Math.abs(cur.input.seed) % lines.length] : '';
  const winnerLine = result ? smt('replay.winner', { name: names[result.log.winner] }) : '';

  return (
    <div className="absolute inset-0 z-40 bg-ink" data-testid="sm-replay" data-match={match.id} data-game={game} data-viewer={viewer === null ? 'neutral' : viewer}>
      <div ref={host} className="absolute inset-0" data-testid="sm-replay-canvas" />
      <div className={theater ? 'hidden' : 'contents'}>
        {snaps && (
          <BattleHud ref={hud} units={snaps} stageLabel={smt('replay.title')} title={title} chapterName={heading} boss={false}
            speed={speed} maxSpeed={gate.max} canSkip onSpeed={s => dispatch({ kind: 'set_speed', speed: s })} onSkip={onSkip} onPause={onPause}
            onTheater={enterTheater} onLeave={onClose} />
        )}
      </div>
      {final && !result && !cutin && !theater && (
        <div className="sm-final-caption" data-testid="sm-final-caption">{smt('replay.final_caption')}</div>
      )}
      {theater && !result && <TheaterBar recording={recording} onExit={exitTheater} onCancel={cancelClip} />}
      {cutin && (
        <div className="sm-cutin" data-testid="sm-cutin">
          <div className="sm-cutin-band">
            <span className="sm-cutin-title title-brush">{smt('replay.final_cutin')}</span>
            {replay.games.length > 1 && <span className="sm-cutin-game">{smt('replay.game', { n: game + 1 })}</span>}
          </div>
          <div className="sm-cutin-vs">
            <div className="sm-cutin-side is-l">
              <FramedPortrait heroId={avatarOf(L)} frame={L?.frame ?? ''} size={92} />
              <b>{L?.name}</b>
            </div>
            <span className="sm-cutin-x title-brush">{smt('match.vs')}</span>
            <div className="sm-cutin-side is-r">
              <FramedPortrait heroId={avatarOf(R)} frame={R?.frame ?? ''} size={92} />
              <b>{R?.name}</b>
            </div>
          </div>
        </div>
      )}
      {!snaps && !cutin && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="chip animate-pop-in px-4 py-1.5 text-sm text-muted">{heading}</div>
        </div>
      )}
      {result && (
        <BattleResult log={result.log} win={viewer === null || result.log.winner === viewer} gold={0} replay reward={[]}
          {...(viewer === null ? { spectator: { names } } : { side: viewer })}
          quote={winnerLine} loseQuote={winnerLine}
          heading={`${heading}, ${title}`}
          teams={{
            ally: { name: names[0], heroId: avatarOf(L), power: L?.power ?? teamPower(cur.input.left.units, content) },
            foe: { name: names[1], heroId: avatarOf(R), power: R?.power ?? teamPower(cur.input.right.units, content) }
          }}
          onReplay={() => again(false)} onTheater={() => again(true)} onClip={canClip ? () => again(true, true) : undefined}
          onHome={onClose} homeLabel={smt(viewer === null ? 'match.close' : 'replay.home')} />
      )}
      {(replay.games.length > 1 || (final && result)) && (
        <div className="sm-replay-top" data-testid="sm-replay-games">
          {replay.games.length > 1 && replay.games.map((_, i) => (
            <button key={i} type="button" className={`sm-game-chip ${i === game ? 'is-on' : ''}`} onClick={() => pickGame(i)} data-testid={`sm-replay-game-${i + 1}`}>
              {smt('replay.game', { n: i + 1 })}
            </button>
          ))}
          {final && result && endLine && <div className="sm-final-end">{endLine}</div>}
        </div>
      )}
      {clip && <ShareSheet clip={clip.file} caption={clip.caption} onDone={onClipDone} onClose={() => setClip(null)} />}
    </div>
  );
}
