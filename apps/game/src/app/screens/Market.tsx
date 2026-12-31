// Màn Chợ Phiên: dãy sạp cuộn ngang, đường gánh hàng, sáu kiện của sạp nhà hoặc kiện giành được ở sạp đang chọn; tab Sổ Nợ.
// Không có mạng vẫn xem được sạp nhà, xếp đội giữ sạp. data-testid: market, market-lane, market-slot-<i>, market-assign, market-collect,
// market-raid-<i>, market-watch, market-debt-<i>.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultContent, marketAutoPicks, marketSlotError, marketStall, marketView } from '@nxt/core';
import type { Command, MarketDebt, MarketNeighbor, MarketSlotView, MarketView, Slot } from '@nxt/core';
import { content, marketData, marketText } from '@nxt/data';
import { t } from '../../i18n';
import { dropStreet, loadStreet, marketCmd, marketOnline } from '../../net/market';
import { isNetError, refreshState } from '../../net/sync';
import { assetUrl } from '../../assets/url';
import { useAttnMotionOff } from '../attn';
import { gameNow, selState, useGame } from '../store';
import { FitText } from '../components/FitText';
import { IconTile, KnobButton } from '../components/GameButtons';
import { HeroPortraitFrame } from '../components/HeroFrame';
import { ItemIcon } from '../components/ItemIcon';
import { Portrait } from '../components/Portrait';
import { ScreenShell } from '../components/ScreenShell';
import { Button, Toast, uiSfx } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { CrateArt, marketArt } from '../components/market/art';
import { crateName, startRaid } from '../components/market/battle';
import { CarrierSheet, RulesSheet, TeamSheet } from '../components/market/Sheets';
import type { RaidPlan } from '../components/market/Sheets';
import { Lane, Road } from '../components/market/Street';
import type { StallItem } from '../components/market/Street';
import './market.css';

const OWN = 'own';
const reason = (e: string) => e.replace(/^[a-z_]+:\s*/, '');

function timeText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return m ? t('market.hours', { h, m }) : t('market.hours_only', { h });
}

type Open = { kind: 'carry'; slot: number } | { kind: 'defense' } | { kind: 'rules' } | { kind: 'raid'; plan: RaidPlan };
type Street = { state: 'loading' | 'error' | 'ready'; items: MarketNeighbor[] };

export function Market() {
  const state = useGame(selState);
  const { dispatch, showReward, openShop } = useGame.getState();
  const c = useMemo(() => defaultContent(), []);
  const [now, setNow] = useState(gameNow);
  const [tab, setTab] = useState('street');
  const [sel, setSel] = useState(OWN);
  const [open, setOpen] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const online = marketOnline();
  const [street, setStreet] = useState<Street>({ state: online ? 'loading' : 'ready', items: [] });
  const toast = useRef<ToastHandle>(null);
  const still = useAttnMotionOff();
  const say = (x: ReactNode) => toast.current?.show(x);
  const v = marketView(state, { now, content: c });

  useEffect(() => {
    const id = window.setInterval(() => setNow(gameNow()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async (force = false) => {
    if (!online || !v.unlocked) return;
    setStreet(s => (s.items.length ? s : { ...s, state: 'loading' }));
    // Kiện bị giành thì server ghi thẳng vào state chủ sạp, không kéo về thì Sổ Nợ vẫn trống.
    void refreshState();
    const r = await loadStreet(force);
    if (alive.current) setStreet(s => (r.ok ? { state: 'ready', items: r.data } : { ...s, state: 'error' }));
  }, [online, v.unlocked]);
  useEffect(() => { void load(); }, [load, v.session.id]);

  const run = async (cmd: Command): Promise<boolean> => {
    if (busy) return false;
    if (!online) { say(t('market.offline')); return false; }
    setBusy(true);
    try {
      const r = await marketCmd(cmd);
      if (!r.ok) { say(isNetError(r) ? t('market.offline') : reason(r.error)); return false; }
      showReward(r.result.reward, []);
      setNow(gameNow());
      return true;
    } finally { if (alive.current) setBusy(false); }
  };

  const mine = marketStall(state, { now, content: c });
  const items: StallItem[] = [{ id: OWN, name: state.profile.name, own: true, stall: mine }, ...street.items];
  const cur = items.find(x => x.id === sel) ?? items[0]!;
  const picks = useMemo(() => marketAutoPicks(state, { now: gameNow(), content: c }), [state, c, v.session.id]);
  const idle = v.slots.some(s => s.status === 'idle');
  const debtOf = (id: string) => v.debts.find(d => d.by === id && !d.used)?.id;
  const raid = (n: MarketNeighbor, crate: RaidPlan['crate'], debt = debtOf(n.id)) => {
    if (!debt && v.raidsLeft < 1) { say(t('market.raid_none')); return; }
    uiSfx();
    setOpen({ kind: 'raid', plan: { stall: n, crate, ...(debt ? { debt } : {}) } });
  };
  const guard = async (n: MarketNeighbor) => {
    if (await run({ kind: 'market_guard', friend: n.id })) { say(t('market.watch_done', { name: n.name })); dropStreet(); void load(true); }
  };

  const action = tab !== 'street' ? undefined
    : !v.unlocked ? undefined
    : cur.own ? (v.ready > 0
      ? <Button tone="gold" size="md" disabled={busy} onClick={() => void run({ kind: 'market_collect' })} data-testid="market-collect">{t('market.collect')}</Button>
      : <Button tone="ngoc" size="md" disabled={busy || !idle} onClick={() => { if (picks.length) void run({ kind: 'market_assign', picks }); else say(t('market.assign_noone')); }} data-testid="market-assign">{t('market.assign_all')}</Button>)
      : <Button size="md" onClick={() => setSel(OWN)} data-testid="market-home">{t('market.my_stall')}</Button>;

  const moving = cur.stall.crates.filter(x => x.end > now);
  return (
    <ScreenShell title={t('market.name')} show={[marketData.coin]} testId="market" className="mk-screen" scroll={false} bodyClassName="mk-body"
      tabs={[{ id: 'street', label: t('market.tabs.street') }, { id: 'debts', label: t('market.tabs.debts'), dot: online && v.debts.some(d => !d.used), testId: 'market-tab-debts' }]}
      tab={tab} onTab={setTab} action={action}
      right={tab === 'street' && online && v.unlocked ? <KnobButton icon="refresh" size="sm" onClick={() => void load(true)} aria-label={t('market.refresh')} title={t('market.refresh')} data-testid="market-refresh" /> : undefined}>
      <img className="mk-bg" src={marketArt.bg} alt="" draggable={false} />
      {!v.unlocked ? <p className="mk-empty">{v.label}</p> : tab === 'debts' ? <Debts v={v} now={now} street={street.items} online={online} onRaid={raid} /> : (
        <>
          <p className="mk-session">
            <span>{t('market.session_left', { name: marketText.sessions[v.session.index] ?? '', time: timeText(v.session.end - now) })}</span>
            <span>{t('market.raids_left', { n: v.raidsLeft, max: marketData.raid.perDay })}</span>
          </p>
          <Lane items={items} selected={cur.id} now={now} onSelect={setSel} />
          <Road key={cur.id} crates={moving} now={now} still={still} empty={cur.own ? t('market.road_empty') : t('market.neighbor_idle')} />
          <div className="mk-panel no-scrollbar">
            {!online && <p className="mk-note">{t('market.offline_note')}</p>}
            {cur.own
              ? <Own v={v} now={now} onSlot={s => { uiSfx(); setOpen({ kind: 'carry', slot: s.slot }); }} />
              : <Neighbor n={cur as MarketNeighbor} now={now} watched={v.watched} busy={busy} debt={!!debtOf(cur.id)} onRaid={x => raid(cur as MarketNeighbor, x)} onWatch={() => void guard(cur as MarketNeighbor)} />}
            {cur.own && online && street.state === 'loading' && <p className="mk-note">{t('market.neighbor_loading')}</p>}
            {cur.own && street.state === 'error' && (
              <p className="mk-note mk-row"><span className="flex-1">{t('market.neighbor_error')}</span><Button size="sm" onClick={() => void load(true)}>{t('market.retry')}</Button></p>
            )}
            {cur.own && online && street.state === 'ready' && street.items.length === 0 && <p className="mk-note">{t('market.neighbor_none')}</p>}
            {cur.own && (
              <div className="mk-tiles">
                <IconTile icon={assetUrl('/ui/icons/shop.webp')} label={t('market.shop')} onClick={() => openShop(marketData.shop)} data-testid="market-shop" />
                <IconTile icon={assetUrl('/ui/icons/nav_formation.webp')} label={t('market.defense')} onClick={() => setOpen({ kind: 'defense' })} data-testid="market-defense" />
                <IconTile icon={assetUrl('/ui/icons/ui_binhthu.webp')} label={t('market.rules')} onClick={() => setOpen({ kind: 'rules' })} data-testid="market-rules-open" />
              </div>
            )}
          </div>
        </>
      )}
      {open?.kind === 'carry' && v.slots[open.slot] && (
        <CarrierSheet slot={v.slots[open.slot]!} busy={busy} onClose={() => setOpen(null)}
          onGo={hero => { void run({ kind: 'market_assign', picks: [{ slot: open.slot, hero }] }).then(ok => { if (ok) setOpen(null); }); }} />
      )}
      {open?.kind === 'defense' && <TeamSheet start={v.defense} onClose={() => setOpen(null)} onGo={team => {
        const r = dispatch({ kind: 'market_set_defense', team });
        say(r.ok ? t('market.team_saved') : reason(r.error));
        if (r.ok) setOpen(null);
      }} />}
      {open?.kind === 'raid' && <TeamSheet start={v.team.length ? v.team : v.defense} raid={open.plan} onClose={() => setOpen(null)}
        onGo={(team: Slot[]) => startRaid(open.plan.stall, open.plan.crate, team, open.plan.debt)} />}
      {open?.kind === 'rules' && <RulesSheet onClose={() => setOpen(null)} />}
      <Toast ref={toast} />
    </ScreenShell>
  );
}

function safeText(v: MarketView, now: number): string {
  if (v.lostToday >= marketData.raid.lostPerDay) return t('market.safe_full', { n: marketData.raid.lostPerDay });
  if (v.shield > now) return t('market.safe_shield', { time: timeText(v.shield - now) });
  return v.watch ? t('market.safe_guard', { name: v.watch.name, time: timeText(v.watch.until - now) }) : '';
}

function Own({ v, now, onSlot }: { v: MarketView; now: number; onSlot: (s: MarketSlotView) => void }) {
  const safe = safeText(v, now);
  return (
    <>
      {safe && <p className="mk-note is-safe">{safe}</p>}
      <div className="mk-crates">
        {v.slots.map(s => {
          const line = s.status === 'idle' ? t('market.minutes', { n: s.minutes }) : s.status === 'carrying' ? timeText(s.crate!.end - now) : t(`market.${s.status}`);
          return (
            <button key={s.slot} type="button" className={`mk-crate is-${s.status} is-t${s.tier}`} disabled={s.status !== 'idle'} onClick={() => onSlot(s)}
              aria-label={`${crateName(s.tier)}, ${t('market.tier', { n: s.tier })}, ${s.coins} Xu Chợ, ${line}`} data-testid={`market-slot-${s.slot}`}>
              <span className="mk-crate-pic">
                <CrateArt tier={s.tier} size={46} />
                {s.crate && <span className="mk-crate-hero"><Portrait heroId={s.crate.h} className="w-full" /></span>}
              </span>
              <FitText className="mk-crate-name">{crateName(s.tier)}</FitText>
              <span className="mk-crate-line"><span className="num">{line}</span><span className="mk-coin"><ItemIcon item={marketData.coin} size={16} showQty={false} detail={false} /><b className="num">{s.coins}</b></span></span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function Neighbor({ n, now, watched, busy, debt, onRaid, onWatch }: {
  n: MarketNeighbor; now: number; watched: boolean; busy: boolean; debt: boolean; onRaid: (c: RaidPlan['crate']) => void; onWatch: () => void;
}) {
  const crates = n.stall.crates.filter(x => x.end > now).sort((a, b) => b.t - a.t);
  const safe = n.stall.safe > now;
  return (
    <>
      {safe && <p className="mk-note is-safe">{t('market.neighbor_safe')}</p>}
      {n.friend && (
        <div className="mk-row">
          <span className="mk-note flex-1">{t(watched ? 'market.watch_used' : 'market.watch_note')}</span>
          <Button size="sm" tone="ngoc" disabled={busy || watched || !crates.length} onClick={onWatch} data-testid="market-watch">{t('market.watch')}</Button>
        </div>
      )}
      {crates.map(x => {
        const why = marketSlotError(x, now);
        return (
          <div key={`${x.s}-${x.i}`} className={`mk-prey is-t${x.t}`}>
            <CrateArt tier={x.t} size={44} />
            <HeroPortraitFrame heroId={x.h} frame={null} rarity={content.heroes[x.h]?.rarity} fx={false} size={40} />
            <span className="mk-prey-text"><FitText className="mk-crate-name">{crateName(x.t)}</FitText><span className="mk-note">{t('market.carrying', { time: timeText(x.end - now) })}</span></span>
            {why ? <span className="mk-prey-no">{t(why === 'cheap' ? 'market.low_tier' : 'market.soon')}</span>
              : <Button size="sm" tone="son" disabled={safe} onClick={() => onRaid(x)} data-testid={`market-raid-${x.i}`}>{t(debt ? 'market.debt_go' : 'market.raid')}</Button>}
          </div>
        );
      })}
    </>
  );
}

function Debts({ v, now, street, online, onRaid }: {
  v: MarketView; now: number; street: MarketNeighbor[]; online: boolean; onRaid: (n: MarketNeighbor, c: RaidPlan['crate'], debt: string) => void;
}) {
  if (!v.debts.length) return <div className="mk-empty"><b className="font-brush text-[20px]">{t('market.debts_empty')}</b><p>{t('market.debts_empty_note')}</p></div>;
  const best = (d: MarketDebt) => {
    const n = street.find(x => x.id === d.by);
    const crate = n && n.stall.safe <= now ? n.stall.crates.filter(x => !marketSlotError(x, now)).sort((a, b) => b.t - a.t)[0] : undefined;
    return n && crate ? { n, crate } : null;
  };
  return (
    <div className="mk-debts no-scrollbar">
      <p className="mk-note">{t(online ? 'market.debt_note' : 'market.offline')}</p>
      {[...v.debts].reverse().map((d, i) => {
        const go = d.used ? null : best(d);
        return (
          <div key={d.id} className={`mk-debt ${d.used ? 'is-done' : ''}`}>
            <CrateArt tier={d.t} size={44} />
            <span className="mk-prey-text">
              <b>{t('market.debt_line', { name: d.name, crate: crateName(d.t) })}</b>
              {!d.used && <span className="mk-note">{t('market.debt_left', { time: debtLeft(d.at + marketData.debt.days * 86_400_000 - now) })}</span>}
            </span>
            {d.used ? <span className="mk-prey-no">{t(d.paid ? 'market.debt_paid' : 'market.debt_used')}</span>
              : go ? <Button size="sm" tone="son" onClick={() => onRaid(go.n, go.crate, d.id)} data-testid={`market-debt-${i}`}>{t('market.debt_go')}</Button>
              : <span className="mk-prey-no">{t('market.debt_wait')}</span>}
          </div>
        );
      })}
    </div>
  );
}

const debtLeft = (ms: number): string => (ms >= 86_400_000 ? t('market.days', { d: Math.floor(ms / 86_400_000), h: Math.floor((ms % 86_400_000) / 3_600_000) }) : timeText(ms));
