// Màn Giải Cân Não: màn chờ, chọn gói, Quầy Tuyển với sân và hàng dự bị, màn VS, tổng kết lượt.
// Mua, khóa, đổi hàng, xếp đội chạy ngay ở máy (dispatch); chỉ vào lượt, chọn gói và vào trận mới chờ mạng.
// data-testid: duel, duel-start, duel-practice, duel-pack-<i>, duel-take, duel-good-<i>, duel-buy-<i>, duel-lock-<i>, duel-reroll,
// duel-fight, duel-coins, duel-summary, duel-claim-<i>.
import { useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { activeFlag, defaultContent, duelBattleInput, duelTeamOf, duelView } from '@nxt/core';
import type { Command, DuelLast, DuelRun, DuelView } from '@nxt/core';
import { content, duelData, duelPrice, duelText } from '@nxt/data';
import type { DuelSlot, Reward } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import { isNetError } from '../../net/sync';
import { t } from '../../i18n';
import { gameNow, selState, useGame } from '../store';
import { ArenaVersus } from '../components/ArenaVersus';
import { FitText } from '../components/FitText';
import { IconTile, KnobButton } from '../components/GameButtons';
import { HeroPortraitFrame } from '../components/HeroFrame';
import { ItemIcon } from '../components/ItemIcon';
import { BoardButton, Leaderboard } from '../components/Leaderboard';
import { PowerNumber } from '../components/PowerNumber';
import { RoleBadge } from '../components/RoleBadge';
import { ScreenShell } from '../components/ScreenShell';
import { RelicIcon } from '../components/maze/MazeTeam';
import { relicName } from '../components/maze/text';
import { Button, Dialog, fmt, Modal, Toast, uiSfx } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { duelArt, DuelCoin, LockGlyph } from '../components/duel/art';
import { DuelField } from '../components/duel/Field';
import { canReplayLast, replayLastFight, startDuelFight } from '../components/duel/fight';
import { FoeSheet, HeroSheet, PoolSheet, rarityOf, RelicLine, RelicSheet, RulesSheet, starOf } from '../components/duel/Info';
import { benchHero, fieldHero } from '../components/duel/moves';
import { assetUrl } from '../../assets/url';
import './duel.css';

const SEEN = 'nxt-duel-seen';
const seenAt = () => { try { return Number(localStorage.getItem(SEEN)) || 0; } catch { return 0; } };
const markSeen = (at: number) => { try { localStorage.setItem(SEEN, String(at)); } catch { /* chỉ là nhớ đã xem */ } };
const reason = (e: string) => e.replace(/^[a-z_]+:\s*/, '');
const nameOf = (id: string) => content.heroes[id]?.name ?? id;

function leftText(ms: number): string {
  const h = Math.max(1, Math.floor(ms / 3_600_000));
  return h >= 24 ? `${Math.floor(h / 24)} ngày ${h % 24} giờ` : `${h} giờ`;
}

function Gifts({ reward, size = 26 }: { reward: Reward; size?: number }) {
  return <span className="du-gifts">{reward.map(r => <span key={r.item} className="du-gift"><ItemIcon item={r.item} qty={r.qty} size={size} /><b className="num">{fmt(r.qty)}</b></span>)}</span>;
}

type Sheet = { kind: 'hero'; id: string; up: number } | { kind: 'relic'; id: string } | { kind: 'rules' | 'pool' | 'foe' | 'quit' | 'spare' | 'board' };

export function Duel() {
  const state = useGame(selState);
  const { dispatch, dispatchAsync, showReward, openShop } = useGame.getState();
  const c = useMemo(() => defaultContent(), []);
  const v = duelView(state, { now: gameNow(), content: c });
  const toast = useRef<ToastHandle>(null);
  const [busy, setBusy] = useState(false);
  // Bảng mở chồng nhau (xem tướng từ bảng đối thủ), đóng thì về bảng dưới.
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [pack, setPack] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [versus, setVersus] = useState(false);
  const [seen, setSeen] = useState(seenAt);
  const open = (s: Sheet) => { uiSfx(); setSheets(l => [...l, s]); };
  const close = () => setSheets(l => l.slice(0, -1));
  const say = (text: ReactNode) => toast.current?.show(text);

  const quick = (cmd: Command): boolean => {
    const r = dispatch(cmd);
    if (!r.ok) say(reason(r.error));
    return r.ok;
  };
  const online = async (cmd: Command) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await dispatchAsync(cmd);
      if (!r.ok) say(isNetError(r) ? t('duel.offline') : reason(r.error));
    } finally { setBusy(false); }
  };
  const claim = (index: number) => {
    const r = dispatch({ kind: 'duel_claim', index });
    if (r.ok) showReward(r.result.reward, []); else say(reason(r.error));
  };

  const run = v.run;
  const summary = !run && v.last && v.last.at !== seen ? v.last : null;
  const fight = () => { if (run) { setVersus(false); startDuelFight(run); } };
  const tryFight = () => {
    if (!run) return;
    if (!run.slots.length) { say(t('duel.need_team')); return; }
    const spare = Math.min(duelData.team - run.slots.length, Object.keys(run.up).length - run.slots.length);
    if (spare > 0 && run.fight === null) open({ kind: 'spare' }); else setVersus(true);
  };

  const view: { title: string; body: ReactNode; action: ReactNode; right?: ReactNode; scroll?: boolean } = summary
    ? {
      title: t('duel.sum_title'),
      body: <Summary last={summary} />,
      action: (
        <div className="du-actions">
          {canReplayLast() && <Button size="md" onClick={replayLastFight} data-testid="duel-replay">{t('duel.sum_clip')}</Button>}
          <Button tone="ngoc" size="md" onClick={() => { markSeen(summary.at); setSeen(summary.at); }} data-testid="duel-summary-close">{t('duel.sum_again')}</Button>
        </div>
      )
    }
    : !run ? {
      title: t('duel.name'),
      body: <Lobby v={v} onClaim={claim} onOpen={kind => open({ kind })} onShop={() => openShop(duelData.shop)} />,
      action: (
        <div className="du-actions">
          <Button size="md" disabled={busy || !v.unlocked} onClick={() => void online({ kind: 'duel_start', practice: true })} data-testid="duel-practice">{t('duel.practice')}</Button>
          <Button tone="son" size="md" disabled={busy || !v.unlocked || v.tickets < 1} onClick={() => void online({ kind: 'duel_start' })} data-testid="duel-start">
            <span className="du-start">{t('duel.start')}<span className="num du-start-n">{t('duel.tickets', { have: v.tickets, cap: v.cap })}</span></span>
          </Button>
        </div>
      )
    }
    : run.phase === 'pick' ? {
      title: t('duel.pick_title'),
      body: <Packs v={v} pick={pack} onPick={setPack} onHero={id => open({ kind: 'hero', id, up: 0 })} />,
      action: <Button tone="ngoc" size="md" disabled={busy} onClick={() => void online({ kind: 'duel_pick', index: pack })} data-testid="duel-take">{t('duel.pick_take')}</Button>,
      right: <QuitKnob onClick={() => open({ kind: 'quit' })} />
    }
    : {
      title: run.practice ? t('duel.practice_tag') : t('duel.name'),
      scroll: false,
      body: (
        <Stall run={run} selected={selected} onSelect={setSelected} onOpen={open} say={say} quick={quick} />
      ),
      action: <Button tone="son" size="md" sfx="none" onClick={tryFight} data-testid="duel-fight">{t('duel.fight')}</Button>,
      right: <QuitKnob onClick={() => open({ kind: 'quit' })} />
    };

  const top = sheets.at(-1);
  return (
    <>
    <ScreenShell title={view.title} show={run ? [] : [duelData.medal]} testId="duel" className="du-screen" scroll={view.scroll ?? true} action={view.action} right={view.right}
      bodyClassName={view.scroll === false ? 'du-body is-run' : 'du-body px-3 pb-3'}>
      <div className="du-bg" aria-hidden style={{ '--du-bg': `url("${duelArt.bg}")` } as CSSProperties} />
      {view.body}

      {top?.kind === 'hero' && <HeroSheet id={top.id} up={top.up} onClose={close} />}
      {top?.kind === 'relic' && <RelicSheet id={top.id} onClose={close} />}
      {top?.kind === 'rules' && <RulesSheet onClose={close} />}
      {top?.kind === 'pool' && <PoolSheet pool={v.pool} onHero={id => open({ kind: 'hero', id, up: 0 })} onClose={close} />}
      {top?.kind === 'foe' && run?.foe && <FoeSheet foe={run.foe} mine={run.relics} onHero={(id, up) => open({ kind: 'hero', id, up })} onClose={close} />}
      {top?.kind === 'board' && <Leaderboard board="duel" art={duelArt.banner} onClose={close} />}
      {top?.kind === 'quit' && run && (
        <Modal onClose={close} testId="duel-quit">
          <Dialog title={t('duel.quit_title')} actions={<>
            <Button onClick={close}>{t('duel.quit_back')}</Button>
            <Button tone="son" onClick={() => { setSheets([]); quick({ kind: 'duel_quit' }); }} data-testid="duel-quit-go">{t('duel.quit_go')}</Button>
          </>}>
            <p>{run.practice ? t('duel.quit_body_practice') : t('duel.quit_body', { n: run.wins })}</p>
          </Dialog>
        </Modal>
      )}
      {top?.kind === 'spare' && run && (
        <Modal onClose={close} testId="duel-spare">
          <Dialog title={t('duel.spare')} actions={<>
            <Button onClick={close}>{t('duel.spare_back')}</Button>
            <Button tone="son" onClick={() => { setSheets([]); setVersus(true); }}>{t('duel.spare_go')}</Button>
          </>}>
            <p>{t('duel.spare_body', { n: duelData.team - run.slots.length })}</p>
          </Dialog>
        </Modal>
      )}
      <Toast ref={toast} />
    </ScreenShell>
      {versus && run?.foe && <Versus run={run} name={state.profile.name} flag={activeFlag(state)} onDone={fight} />}
    </>
  );
}

const QuitKnob = ({ onClick }: { onClick: () => void }) => <KnobButton icon="x" size="sm" className="du-quit" onClick={onClick} aria-label={t('duel.quit')} title={t('duel.quit')} data-testid="duel-quit-open" />;

function inputOf(run: DuelRun) {
  const foe = run.foe!;
  const i = duelBattleInput(duelTeamOf(run), foe, 0, defaultContent());
  return { mine: Math.round(teamPower(i.left.units, content)), theirs: Math.round(teamPower(i.right.units, content)), foe: i.right.units };
}

function Versus({ run, name, flag, onDone }: { run: DuelRun; name: string; flag?: string; onDone: () => void }) {
  const p = useMemo(() => inputOf(run), []);
  const foe = run.foe!;
  return (
    <ArenaVersus name={name} flag={flag} power={p.mine} onDone={onDone} lineup={run.slots.map(s => ({ heroId: s.h, cell: s.c }))}
      opponent={{ slot: 1, tier: t('duel.vs_score', { wins: run.wins, losses: run.losses }), name: foe.name, flag: foe.flag, power: p.theirs, team: p.foe, line: duelText.vs[(run.wins + run.losses) % duelText.vs.length]! }} />
  );
}

function Lobby({ v, onClaim, onOpen, onShop }: {
  v: DuelView; onClaim: (i: number) => void; onOpen: (k: 'rules' | 'pool' | 'board') => void; onShop: () => void;
}) {
  const max = v.milestones.at(-1)!.wins;
  return (
    <div className="du-lobby">
      <p className="du-tagline">{t('duel.tagline')}</p>
      <div className="du-tiles">
        <BoardButton label={t('duel.board')} onClick={() => onOpen('board')} testId="duel-board" />
        <IconTile icon={assetUrl('/ui/icons/ui_codex.webp')} label={t('duel.pool')} onClick={() => onOpen('pool')} data-testid="duel-pool-open" />
        <IconTile icon={assetUrl('/ui/icons/ui_binhthu.webp')} label={t('duel.rules')} onClick={() => onOpen('rules')} data-testid="duel-rules-open" />
        <IconTile icon={assetUrl('/ui/icons/shop.webp')} label={t('duel.shop_tile')} onClick={onShop} data-testid="duel-shop" />
      </div>
      <section className="du-week" aria-label={t('duel.week_track')}>
        <div className="du-week-head">
          <span className="font-brush text-[20px]">{t('duel.week_track')}</span>
          <span className="text-[12px] font-bold">{t('duel.week_left', { time: leftText(v.weekEnd - gameNow()) })}</span>
        </div>
        <div className="du-week-now"><b className="num">{v.weekWins}</b> {t('duel.wins_unit')}</div>
        <div className="du-week-bar"><i style={{ width: `${Math.min(100, (v.weekWins / max) * 100)}%` }} /></div>
        {v.milestones.map(m => (
          <div key={m.index} className={`du-mile ${m.claimed ? 'is-done' : ''}`}>
            <span className="du-mile-n num">{m.wins}</span>
            <Gifts reward={m.reward} />
            <Button size="sm" tone={m.ready ? 'gold' : 'dark'} disabled={!m.ready} onClick={() => onClaim(m.index)} data-testid={`duel-claim-${m.index}`}>
              {m.claimed ? t('duel.claimed') : t('duel.claim')}
            </Button>
          </div>
        ))}
      </section>
      <p className="du-note">{v.tickets < 1 ? t('duel.no_ticket') : t('duel.practice_note')}</p>
    </div>
  );
}

function Packs({ v, pick, onPick, onHero }: { v: DuelView; pick: number; onPick: (i: number) => void; onHero: (id: string) => void }) {
  return (
    <div className="du-packs">
      <p className="du-note">{t('duel.pick_hint')}</p>
      {v.packs.map((p, i) => (
        <div key={i} className={`du-pack ${pick === i ? 'is-on' : ''}`}>
          <button type="button" className="du-pack-head" aria-pressed={pick === i} onClick={() => { uiSfx(); onPick(i); }} data-testid={`duel-pack-${i}`}>
            <span className="font-brush text-[20px]">{duelText.packs[i]}</span>
            <RelicLine id={p.relic} />
          </button>
          <div className="du-faces">
            {p.heroes.map(id => (
              <button key={id} type="button" className="du-face" onClick={() => { onPick(i); onHero(id); }} aria-label={nameOf(id)}>
                <HeroPortraitFrame heroId={id} rarity={rarityOf(id)} frame={null} fx={false} className="w-full" />
                <span className="du-face-role"><RoleBadge role={content.heroes[id]!.role} size={18} /></span>
                <FitText className="du-face-name">{nameOf(id)}</FitText>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Pips({ n, max, kind }: { n: number; max: number; kind: 'win' | 'lose' }) {
  return (
    <span className={`du-pips is-${kind}`} role="img" aria-label={`${t(kind === 'win' ? 'duel.wins' : 'duel.losses')} ${n}/${max}`}>
      <span className="du-pips-label">{t(kind === 'win' ? 'duel.wins' : 'duel.losses')} <b className="num">{n}</b></span>
      <span className="du-pips-row">{Array.from({ length: max }, (_, i) => <i key={i} className={i < n ? 'is-on' : ''} />)}</span>
    </span>
  );
}

function Stall({ run, selected, onSelect, onOpen, say, quick }: {
  run: DuelRun; selected: string | null; onSelect: (id: string | null) => void; onOpen: (s: Sheet) => void; say: (x: ReactNode) => void; quick: (c: Command) => boolean;
}) {
  const locked = run.fight !== null;
  const foe = run.foe!;
  const p = useMemo(() => inputOf(run), [run.slots, run.up, run.relics, foe]);
  const lineup = (slots: DuelSlot[]) => { quick({ kind: 'duel_lineup', slots }); };
  const sel = selected && run.up[selected] !== undefined ? selected : null;
  const onField = !!sel && run.slots.some(s => s.h === sel);
  const act = (id: string) => {
    if (onField) { lineup(benchHero(run.slots, id)); onSelect(null); return; }
    const next = fieldHero(run.slots, id);
    if (next) { lineup(next); onSelect(null); } else say(t('duel.full'));
  };
  return (
    <>
      <div className="du-status">
        <Pips n={run.wins} max={duelData.wins} kind="win" />
        <Pips n={run.losses} max={duelData.losses} kind="lose" />
        <span className="du-coins" data-testid="duel-coins" aria-label={`${t('duel.coins')} ${run.coins}`}><DuelCoin size={24} /><b key={run.coins} className="num du-bump">{run.coins}</b></span>
      </div>
      <DuelField run={run} locked={locked} selected={sel} onSelect={onSelect} onSlots={lineup} onPeek={id => onOpen({ kind: 'hero', id, up: run.up[id] ?? 0 })} onFull={() => say(t('duel.full'))}>
        <button type="button" className="du-foe" onClick={() => onOpen({ kind: 'foe' })} data-testid="duel-foe-open">
          <FitText className="du-foe-name">{foe.name}</FitText>
          <PowerNumber value={p.theirs} size="sm" glyph="sword" target={false} className="is-foe" />
          <span className="du-foe-relics">{foe.relics.map(id => <RelicIcon key={id} id={id} size={20} />)}</span>
        </button>
        <span className="du-mine"><PowerNumber value={p.mine} size="sm" target={false} /></span>
        <button type="button" className="du-mine-relics" onClick={() => onOpen({ kind: 'foe' })} aria-label={`${t('duel.relics')} ${run.relics.length}/${duelData.relicMax}`}>
          {run.relics.map(id => <RelicIcon key={id} id={id} size={24} />)}
        </button>
      </DuelField>
      <div className={`du-line ${locked || sel ? '' : 'is-hint'}`}>
        {locked ? <span>{t('duel.locked_team')}</span> : sel ? (
          <>
            <button type="button" className="du-line-name" onClick={() => onOpen({ kind: 'hero', id: sel, up: run.up[sel] ?? 0 })}>{nameOf(sel)}</button>
            <Button size="sm" tone="ngoc" onClick={() => act(sel)} data-testid="duel-move">{t(onField ? 'duel.to_bench' : 'duel.to_field')}</Button>
            <Button size="sm" onClick={() => { if (quick({ kind: 'duel_sell', heroId: sel })) onSelect(null); }} data-testid="duel-sell">
              {t('duel.sell_short')} <DuelCoin size={16} /><span className="num">{duelData.coins.sell}</span>
            </Button>
          </>
        ) : <span>{t('duel.hint')}</span>}
      </div>
      <div className="du-stall" aria-label={t('duel.stall')}>
        {run.offer.map((g, i) => {
          const price = duelPrice(g);
          const hero = g.kind === 'hero';
          const have = hero ? run.up[g.id] : undefined;
          const lock = run.lock === i;
          const name = hero ? nameOf(g.id) : relicName(g.id);
          return (
            <div key={`${i}-${g.id}`} className={`du-good ${g.sold ? 'is-sold' : ''} ${lock ? 'is-lock' : ''} ${hero ? `is-${rarityOf(g.id).toLowerCase()}` : 'is-relic'}`} data-testid={`duel-good-${i}`}>
              <button type="button" className="du-good-art" disabled={g.sold} onClick={() => onOpen(hero ? { kind: 'hero', id: g.id, up: have ?? 0 } : { kind: 'relic', id: g.id })} aria-label={name}>
                {hero ? <HeroPortraitFrame heroId={g.id} rarity={rarityOf(g.id)} frame={null} fx={false} className="w-full" /> : <RelicIcon id={g.id} size={58} />}
                {hero && <span className="du-face-role"><RoleBadge role={content.heroes[g.id]!.role} size={18} /></span>}
                {have !== undefined && !g.sold && <span className="du-good-up">{t('duel.up_one', { n: starOf(have + 1) })}</span>}
              </button>
              <FitText className="du-good-name">{name}</FitText>
              <button type="button" className="du-buy" disabled={locked || g.sold} aria-disabled={run.coins < price} data-poor={run.coins < price ? '' : undefined} data-sfx="none"
                onClick={() => { if (quick({ kind: 'duel_buy', index: i })) uiSfx('confirm'); }} aria-label={`${name}, ${price} ${t('duel.coins')}`} data-testid={`duel-buy-${i}`}>
                {g.sold ? t('duel.sold') : <><b className="num">{price}</b><DuelCoin size={18} /></>}
              </button>
              {!g.sold && (
                <button type="button" className="du-lock" disabled={locked} aria-pressed={lock} aria-label={t(lock ? 'duel.unlock' : 'duel.lock')}
                  onClick={() => { uiSfx(); if (quick({ kind: 'duel_lock', index: lock ? -1 : i }) && !lock) say(t('duel.lock_on')); }} data-testid={`duel-lock-${i}`}>
                  <span><LockGlyph on={lock} /></span>
                </button>
              )}
            </div>
          );
        })}
        <button type="button" className="du-reroll" disabled={locked} data-poor={run.coins < duelData.coins.reroll ? '' : undefined} data-sfx="none"
          onClick={() => { uiSfx(); quick({ kind: 'duel_reroll' }); }} data-testid="duel-reroll">
          <img src={assetUrl('/ui/buttons/lammoi.webp')} alt="" width={30} height={30} draggable={false} />
          <span>{t('duel.reroll')}</span>
          <span className="du-reroll-cost"><b className="num">{duelData.coins.reroll}</b><DuelCoin size={16} /></span>
        </button>
      </div>
    </>
  );
}

function Summary({ last }: { last: DuelLast }) {
  const line = last.perfect ? 'sum_line_high' : last.wins >= 4 ? 'sum_line_mid' : 'sum_line_low';
  return (
    <div className="du-sum" data-testid="duel-summary">
      <div className="du-sum-score fx-brush-in">{last.perfect ? t('duel.sum_perfect') : t('duel.sum_score', { wins: last.wins, losses: last.losses })}</div>
      {last.perfect && <div className="text-[14px] font-bold">{t('duel.sum_score', { wins: last.wins, losses: last.losses })}</div>}
      <p className="du-tagline">{t(`duel.${line}`)}</p>
      <div className="du-sum-h">{t('duel.sum_team')}</div>
      <div className="du-faces">
        {last.team.slots.map(s => (
          <span key={s.h} className="du-face">
            <HeroPortraitFrame heroId={s.h} rarity={rarityOf(s.h)} frame={null} fx={false} stars={starOf(last.team.up[s.h] ?? 0)} className="w-full" />
            <FitText className="du-face-name">{nameOf(s.h)}</FitText>
          </span>
        ))}
      </div>
      <div className="du-sum-relics">{last.team.relics.map(id => <RelicIcon key={id} id={id} size={36} />)}</div>
      <div className="du-sum-h">{t('duel.sum_reward')}</div>
      {last.practice ? <p className="du-note">{t('duel.sum_practice')}</p> : <Gifts reward={last.reward} size={48} />}
      {canReplayLast() && <p className="du-note">{t('duel.sum_clip_note')}</p>}
    </div>
  );
}
