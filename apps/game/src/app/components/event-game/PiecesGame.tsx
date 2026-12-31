// Ghép Tranh: bốn bức 3x3, đổi mảnh thừa, xin và tặng qua bạn bè, bang. data-testid: piece-open, piece-pic-<i>, piece-<i>, piece-swap,
// piece-ask, piece-take, piece-give-<người>.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { piecesView } from '@nxt/core';
import type { Command, GameContent, PlayerState } from '@nxt/core';
import { eventGamesText } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import { assetUrl } from '../../../assets/url';
import { audio } from '../../../audio';
import { t } from '../../../i18n';
import { eventExtraOnline, loadEventPieces } from '../../../net/events-extra';
import type { EventPiecesData } from '../../../net/events-extra';
import { useGame } from '../../store';
import { JadeButton, StoneButton } from '../GameButtons';
import { splashUrl, useHasSplash } from '../HeroSplash';
import { Portrait } from '../Portrait';
import type { ToastHandle } from '../ui';
import { gameArt, PICTURE_HERO } from './art';
import { GameFrame } from './GameFrame';

const PER = 9;
const nameOf = (item: string) => eventGamesText.pictures[item] ?? item;

function usePicture(item: string): string {
  const hero = PICTURE_HERO[item] ?? 'thanh_giong';
  const has = useHasSplash(hero);
  return gameArt.picture(item) ?? (has ? splashUrl(hero) : assetUrl(`/ui/card-thumbs/${hero}.webp`));
}

function Thumb({ item, count, done, on, onClick, index }: { item: string; count: number; done: boolean; on: boolean; onClick: () => void; index: number }) {
  const src = usePicture(item);
  return (
    <button type="button" className={`eg-thumb ${on ? 'is-on' : ''} ${done ? 'is-done' : ''}`} aria-pressed={on} aria-label={nameOf(item)} onClick={onClick} data-testid={`piece-pic-${index}`}>
      <img src={src} alt="" draggable={false} style={{ opacity: 0.25 + (count / PER) * 0.75 }} />
      <span className="num">{count}/{PER}</span>
    </button>
  );
}

type Net = 'off' | 'loading' | 'error' | EventPiecesData;

export function PiecesGame({ def, state, now, content }: { def: EventDef; state: PlayerState; now: number; content: GameContent }) {
  const v = piecesView(state, def.id, { now, content })!;
  const [tab, setTab] = useState(() => Math.max(0, v.pictures.findIndex(p => !p.done)));
  const [sel, setSel] = useState<number | null>(null);
  const [fresh, setFresh] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [net, setNet] = useState<Net>(() => (eventExtraOnline() ? 'loading' : 'off'));
  const toast = useRef<ToastHandle>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(async () => {
    if (!eventExtraOnline()) return;
    const d = await loadEventPieces(def.id);
    if (alive.current) setNet(d ?? 'error');
  }, [def.id]);
  useEffect(() => { void load(); }, [load]);

  const pic = v.pictures[tab]!;
  const src = usePicture(pic.item);
  // Tranh tướng dùng tạm có tỉ lệ 3:4, chỉ lấy phần vuông phía trên.
  const tall = gameArt.picture(pic.item) ? 1 : 4 / 3;
  const say = (i: number) => t('event_games.ui.pieces.got', { n: (i % PER) + 1, name: nameOf(v.pictures[Math.floor(i / PER)]!.item) });

  const run = async (cmd: Command) => {
    if (busy) return false;
    setBusy(true);
    const r = await useGame.getState().dispatchAsync(cmd);
    if (!alive.current) return r.ok;
    setBusy(false);
    if (!r.ok) { toast.current?.show(r.error); return false; }
    const m = r.result.meta ?? {};
    const list = (k: string) => String(m[k] ?? '').split(',').filter(Boolean).map(Number);
    const got = list('got'), isNew = list('isNew');
    setFresh(isNew);
    if (got.length > 0) {
      const show = isNew[0] ?? got[0]!;
      setTab(Math.floor(show / PER));
      setSel(null);
      if (got.length === 1) toast.current?.show(`${say(show)}. ${t(isNew.length ? 'event_games.ui.pieces.gotNew' : 'event_games.ui.pieces.gotDup')}`);
      audio.play(isNew.length ? 'ui_confirm' : 'ui_click');
    }
    if (r.result.reward.length > 0) useGame.getState().showReward(r.result.reward);
    return true;
  };
  const social = async (cmd: Command) => { await run(cmd); void load(); };

  const left = v.turns.left;
  const pick = sel !== null ? sel - tab * PER : null;
  const picked = pick !== null && pick >= 0 && pick < PER ? pic.have[pick]! : null;
  const asked = v.asked !== null ? { n: (v.asked % PER) + 1, name: nameOf(v.pictures[Math.floor(v.asked / PER)]!.item) } : null;
  const data = typeof net === 'object' ? net : null;

  return (
    <GameFrame def={def} turns={v.turns} toast={toast}
      prizes={[{ label: t('event_games.ui.pieces.perPicture'), reward: v.small }, ...v.pictures.map(p => ({ label: nameOf(p.item), reward: [{ item: p.item, qty: 1 }], done: p.done })),
        { label: t('event_games.ui.pieces.all'), reward: [...v.big, { item: v.frame, qty: 1 }], done: v.full }]}
      action={<JadeButton size="lg" disabled={busy || v.full || left <= 0} onClick={() => void run({ kind: 'piece_open', event: def.id })} data-testid="piece-open">{t('event_games.ui.pieces.open')} ({left})</JadeButton>}>
      <div className="eg-thumbs">
        {v.pictures.map((p, i) => <Thumb key={p.item} item={p.item} index={i} count={p.count} done={p.done} on={i === tab} onClick={() => { setTab(i); setSel(null); audio.play('ui_click'); }} />)}
      </div>
      <section className={`eg-picture ${pic.done ? 'is-done' : ''}`} data-testid="piece-board">
        <h2 className="font-brush">{nameOf(pic.item)}</h2>
        <div className="eg-pieces">
          {pic.have.map((n, i) => {
            const id = tab * PER + i;
            return (
              <button key={id} type="button" className={`eg-piece ${n > 0 ? 'is-have' : ''} ${sel === id ? 'is-sel' : ''} ${fresh.includes(id) ? 'is-new' : ''}`} onClick={() => setSel(sel === id ? null : id)} data-testid={`piece-${id}`}
                aria-label={n > 0 ? `${t('event_games.ui.pieces.have', { n })}` : t('event_games.ui.pieces.missing', { n: i + 1 })}
                style={n > 0 ? { backgroundImage: `url("${src}")`, '--px': `${(i % 3) * 50}%`, '--py': `${(Math.floor(i / 3) / (3 * tall - 1)) * 100}%`, '--ph': `${tall * 300}%` } as CSSProperties : undefined}>
                {n === 0 && <span className="num">{i + 1}</span>}
                {n > 1 && <b className="num">x{n}</b>}
              </button>
            );
          })}
        </div>
      </section>
      {v.full ? <p className="eg-line">{t('event_games.ui.pieces.allDone')}</p> : (
        <div className="eg-pick" data-testid="piece-pick">
          <p>{picked === null ? t('event_games.ui.pieces.pick') : picked > 0 ? t('event_games.ui.pieces.have', { n: picked }) : t('event_games.ui.pieces.missing', { n: pick! + 1 })}
            <small>{t('event_games.ui.pieces.spare', { n: v.spare })}</small></p>
          {picked === 0 && (
            <>
              <StoneButton size="sm" disabled={busy || v.spare < v.swap} onClick={() => void run({ kind: 'piece_swap', event: def.id, want: sel! })} data-testid="piece-swap">{t('event_games.ui.pieces.swap', { n: v.swap })}</StoneButton>
              {net !== 'off' && <StoneButton size="sm" disabled={busy || v.asked !== null} onClick={() => void social({ kind: 'piece_ask', event: def.id, piece: sel! })} data-testid="piece-ask">{t(v.asked !== null ? 'event_games.ui.pieces.askDone' : 'event_games.ui.pieces.ask')}</StoneButton>}
            </>
          )}
        </div>
      )}
      <section className="eg-social" data-testid="piece-social">
        {data && data.ready.length > 0 ? (
          <div className="eg-ask"><span>{t('event_games.ui.pieces.askedGot')}</span><JadeButton size="sm" disabled={busy} onClick={() => void social({ kind: 'piece_take', event: def.id })} data-testid="piece-take">{t('event_games.ui.pieces.take')}</JadeButton></div>
        ) : asked && !v.askGot && <p>{t('event_games.ui.pieces.asked', asked)}</p>}
        {net === 'off' ? <p>{t('event_games.ui.pieces.offline')}</p> : net === 'loading' ? <p>{t('event_games.ui.pieces.loading')}</p>
          : net === 'error' ? <div className="eg-ask"><span>{t('event_games.ui.pieces.error')}</span><StoneButton size="sm" onClick={() => { setNet('loading'); void load(); }}>{t('event_games.ui.pieces.retry')}</StoneButton></div>
            : (
              <>
                <h3>{t('event_games.ui.pieces.friends')}<small>{t('event_games.ui.pieces.giveLeft', { n: v.giveLeft })}</small></h3>
                {net.asks.length === 0 && <p>{t('event_games.ui.pieces.noAsk')}</p>}
                {net.asks.map(a => {
                  const have = v.pictures[Math.floor(a.piece / PER)]?.have[a.piece % PER] ?? 0;
                  return (
                    <div key={`${a.to}:${a.day}`} className="eg-ask">
                      <Portrait heroId={a.avatar} className="w-9" />
                      <span><b>{a.name}</b><small>{t('event_games.ui.pieces.wants', { from: t(`event_games.ui.pieces.${a.from}`), n: (a.piece % PER) + 1, name: nameOf(v.pictures[Math.floor(a.piece / PER)]?.item ?? '') })}</small></span>
                      <StoneButton size="sm" disabled={busy || have < 2 || v.giveLeft <= 0} onClick={() => void social({ kind: 'piece_give', event: def.id, to: a.to, day: a.day })} data-testid={`piece-give-${a.to}`}>
                        {t(have < 2 ? 'event_games.ui.pieces.noSpare' : 'event_games.ui.pieces.give')}
                      </StoneButton>
                    </div>
                  );
                })}
              </>
            )}
      </section>
    </GameFrame>
  );
}
