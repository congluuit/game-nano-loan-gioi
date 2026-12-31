// Màn Xin Xăm đầu ngày, bản Tết là Gieo Quẻ Đầu Năm.
// data-testid: fortune, fortune-tube, fortune-draw, fortune-card, fortune-pick-<i>, fortune-loc, fortune-share, fortune-book.
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultContent, fortuneView, isUnlocked } from '@nxt/core';
import type { FortuneLoc, PlayerState } from '@nxt/core';
import { FORTUNE_RANKS, fortuneData, fortuneSlip, fortuneText, itemDef } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { audio } from '../../audio';
import { t } from '../../i18n';
import { useAttnMotionOff } from '../attn';
import { gameNow, selState, useGame } from '../store';
import { Button, Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { ScreenShell } from '../components/ScreenShell';
import { drawShareCard } from '../components/shareCard';
import { ShareCardSheet } from '../components/ShareCardSheet';
import { fortuneArt } from '../components/fortune/art';
import { Book } from '../components/fortune/Book';
import { drawSlip, RANK_COLOR, SlipCard } from '../components/fortune/SlipCard';
import { Tube } from '../components/fortune/Tube';
import './fortune.css';

const DROP_MS = 850;
const LOC_ICON: Record<FortuneLoc['kind'], string> = { gold: 'vang', quick: 'kinhnghiem', ticket: 've_vang', shop: 'vang' };
const itemName = (id: string) => itemDef(id)?.name ?? id;

function locDesc(l: FortuneLoc, state: PlayerState): string {
  const c = defaultContent();
  const shops = c.shops.shops.filter(s => fortuneData.shops.includes(s.id) && isUnlocked(s.feature, state, c)).map(s => t(`shops.shops.${s.id}.name`)).join(', ');
  return t(`fortune.loc.${l.kind}.desc`, { n: l.n, shops, item: l.item ? itemName(l.item) : '' });
}

function leftText(ms: number): string {
  const m = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(m / 60);
  return [h ? `${h} giờ` : '', m % 60 ? `${m % 60} phút` : ''].filter(Boolean).join(' ');
}

export function Fortune() {
  const state = useGame(selState);
  const c = useMemo(() => defaultContent(), []);
  const still = useAttnMotionOff();
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const id = setInterval(() => setNow(gameNow()), 15000); return () => clearInterval(id); }, []);
  const at = Math.max(now, gameNow());
  const v = fortuneView(state, { now: at, content: c });
  const [tab, setTab] = useState('draw');
  const [phase, setPhase] = useState<'rest' | 'wait' | 'drop'>('rest');
  const [shaking, setShaking] = useState(false);
  const [flip, setFlip] = useState(false);
  const [ask, setAsk] = useState(false);
  const [note, setNote] = useState<{ id: string; isNew: boolean; lines: string[]; reward: Reward } | null>(null);
  const [share, setShare] = useState(false);
  const toast = useRef<ToastHandle>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const last = v.today[v.today.length - 1];
  const tetMode = v.tetDay > 0;
  // Quẻ vừa xin đứng lại trên bàn; bấm Xin thêm quẻ thì ống xăm quay lại.
  const showCard = phase === 'rest' && !!last && !ask;
  const canDraw = v.unlocked && v.left > 0 && !v.pending;
  const streakItem = fortuneData.streakReward[0]!;

  const draw = async () => {
    if (!canDraw || phase !== 'rest') return;
    setPhase('wait');
    const r = await useGame.getState().dispatchAsync({ kind: 'fortune_draw' });
    if (!r.ok) { setPhase('rest'); toast.current?.show(r.error || t('fortune.ui.error')); return; }
    const m = r.result.meta ?? {};
    const lines = [
      ...(m['streakDone'] ? [t('fortune.ui.streakDone', { max: fortuneData.streakDays, n: streakItem.qty, item: itemName(streakItem.item) })] : []),
      ...(m['bookDone'] ? [t('fortune.ui.bookDone', { item: itemName(fortuneData.bookReward[0]!.item) })] : [])
    ];
    setNote({ id: String(m['slip']), isNew: m['isNew'] === true, lines, reward: r.result.reward });
    const show = () => { setAsk(false); setFlip(!still); setPhase('rest'); audio.play('ui_reward'); };
    if (still) { show(); return; }
    setPhase('drop');
    audio.play('pp_pin', { rate: 0.8 });
    timer.current = window.setTimeout(show, DROP_MS);
  };

  const pick = async (index: number) => {
    const r = await useGame.getState().dispatchAsync({ kind: 'fortune_pick', index });
    if (!r.ok) { toast.current?.show(r.error); return; }
    useGame.getState().showReward([...(note?.reward ?? []), ...r.result.reward]);
    if (note) setNote({ ...note, reward: [] });
  };

  const makeCard = () => drawShareCard({
    title: tetMode ? fortuneText.tetName : fortuneText.name, subtitle: state.profile.name || undefined,
    draw: (ctx, area) => drawSlip(ctx, area, last!.id)
  });
  const lastName = last ? fortuneText.slips[last.id]!.name : '';

  return (
    <ScreenShell className={`ff-screen ${tetMode ? 'is-tet' : ''}`} title={tetMode ? fortuneText.tetName : fortuneText.name} testId="fortune" bodyClassName="ff-body px-3 pb-3"
      tabs={[
        { id: 'draw', label: t('fortune.ui.tabs.draw'), dot: v.unlocked && (v.left > 0 || !!v.pending), testId: 'fortune-tab-draw' },
        { id: 'book', label: t('fortune.ui.tabs.book'), testId: 'fortune-tab-book' }
      ]} tab={tab} onTab={setTab}>
      <div className="ff-bg" aria-hidden style={fortuneArt.bg ? { backgroundImage: `url("${fortuneArt.bg}")` } : undefined}>
        {fortuneArt.smoke && !still && <i className="ff-smoke" style={{ maskImage: `url("${fortuneArt.smoke}")`, WebkitMaskImage: `url("${fortuneArt.smoke}")` }} />}
        {tetMode && fortuneArt.tet && <img className="ff-tet-branch" src={fortuneArt.tet} alt="" draggable={false} />}
        {tetMode && fortuneArt.tetTag && <img className="ff-tet-tag" src={fortuneArt.tetTag} alt="" draggable={false} />}
      </div>

      {tab === 'book' ? <Book view={v} /> : (
        <>
          <div className="ff-top">
            {tetMode && (
              <p className="ff-tet">
                <b>{t('fortune.ui.tetDay', { n: v.tetDay, x: fortuneData.tet.extraDraws })}</b>
                {v.tetDay <= fortuneData.tet.goodDay && <span>{t('fortune.ui.tetGood')}</span>}
              </p>
            )}
            <div className="ff-streak" data-testid="fortune-streak">
              <span className="ff-pips" role="img" aria-label={`${v.streak}/${fortuneData.streakDays}`}>
                {Array.from({ length: fortuneData.streakDays }, (_, i) => <i key={i} className={i < v.streak ? 'is-on' : ''} />)}
              </span>
              <span className="ff-streak-text">{t('fortune.ui.streak', { max: fortuneData.streakDays, item: itemName(streakItem.item) })}</span>
              <ItemIcon item={streakItem.item} size={34} />
            </div>
          </div>

          {showCard ? (
            <div className="ff-result">
              <SlipCard key={last.id} id={last.id} flip={flip} fresh={note?.id === last.id && note.isNew} />
              {note?.id === last.id && note.lines.map(l => <p key={l} className="ff-win" role="status">{l}</p>)}
              {v.pending ? (
                <section className="ff-pick" aria-label={t('fortune.ui.pickTitle')}>
                  <h3 className="font-brush">{t('fortune.ui.pickTitle')}</h3>
                  <div className="ff-pick-row">
                    {v.pending.options.map((l, i) => (
                      <button key={l.kind} type="button" className="ff-loc is-pick" onClick={() => void pick(i)} data-testid={`fortune-pick-${i}`}>
                        <ItemIcon item={l.item ?? LOC_ICON[l.kind]} size={40} detail={false} />
                        <b>{t(`fortune.loc.${l.kind}.name`)}</b>
                        <span>{locDesc(l, state)}</span>
                      </button>
                    ))}
                  </div>
                  <p className="ff-small">{t('fortune.ui.pickNote')}</p>
                </section>
              ) : (
                <section className="ff-picked" data-testid="fortune-loc">
                  <h3 className="font-brush">{t('fortune.ui.picked')}</h3>
                  {v.picked.map((p, i) => (
                    <div key={i} className={`ff-loc is-row ${p.used ? 'is-used' : ''}`}>
                      <ItemIcon item={p.loc.item ?? LOC_ICON[p.loc.kind]} size={36} />
                      <span className="min-w-0 flex-1"><b>{t(`fortune.loc.${p.loc.kind}.name`)}</b><span>{locDesc(p.loc, state)}</span></span>
                      <em>{p.loc.kind === 'ticket' ? t('fortune.ui.got') : p.used ? t('fortune.ui.used') : t('fortune.ui.until', { t: leftText(v.until - at) })}</em>
                    </div>
                  ))}
                  <div className="ff-btns">
                    <Button size="md" onClick={() => setShare(true)} data-testid="fortune-share">{t('fortune.ui.share')}</Button>
                    {canDraw && <Button tone="ngoc" size="md" onClick={() => { setFlip(false); setAsk(true); }} data-testid="fortune-again">{t('fortune.ui.again')}</Button>}
                  </div>
                  {!canDraw && <p className="ff-small">{t('fortune.ui.none')}</p>}
                </section>
              )}
            </div>
          ) : (
            <div className="ff-altar">
              <div className={`ff-stage ${phase === 'drop' ? 'is-drop' : ''}`}>
                <Tube disabled={!canDraw} still={still} busy={phase !== 'rest'} onDraw={() => void draw()} onShaking={setShaking} />
                {phase === 'drop' && <i className="ff-fall" style={fortuneArt.slip ? { background: `url("${fortuneArt.slip}") center / contain no-repeat` } : undefined} aria-hidden />}
              </div>
              <p className="ff-hint" role="status">
                {!v.unlocked ? t('fortune.ui.locked') : phase !== 'rest' ? t('fortune.ui.waiting') : shaking ? t('fortune.ui.shaking') : t(still ? 'fortune.ui.hintStill' : 'fortune.ui.hint')}
              </p>
              <Button tone="ngoc" size="lg" sfx="none" disabled={!canDraw || phase !== 'rest' || shaking} onClick={() => void draw()} data-testid="fortune-draw">{t('fortune.ui.button')}</Button>
              <p className="ff-small">{v.left > 0 ? t('fortune.ui.left', { n: v.left }) : t('fortune.ui.none')}</p>
              <section className="ff-odds" data-testid="fortune-odds" aria-label={t('fortune.ui.odds')}>
                <h3>{t('fortune.ui.odds')}</h3>
                <dl>
                  {FORTUNE_RANKS.map(r => (
                    <div key={r} style={{ borderColor: RANK_COLOR[r] }}>
                      <dt>{fortuneText.ranks[r]}</dt><dd className="num">{Math.round(v.odds[r] * 10) / 10}%</dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
          )}
        </>
      )}
      <Toast ref={toast} />
      {share && last && (
        <ShareCardSheet title={t('fortune.ui.shareTitle')} fileName={`que-${last.id}`} make={makeCard} onClose={() => setShare(false)}
          text={t('fortune.ui.shareText', { name: lastName, rank: fortuneText.ranks[fortuneSlip(last.id)!.rank] })} />
      )}
    </ScreenShell>
  );
}
