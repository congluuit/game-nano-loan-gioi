// Các bảng của Chợ Phiên: chọn người gánh, chọn đội (giữ sạp hoặc đi giành), luật chợ.
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultContent, marketCarriers, marketMinutes, marketPlace, teamInputOf, unreleasedHeroes } from '@nxt/core';
import type { MarketNeighbor, MarketSlotView, Slot } from '@nxt/core';
import { content, marketData, marketSplit, marketText } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import { t } from '../../../i18n';
import { gameNow, selState, useGame } from '../../store';
import { FitText } from '../FitText';
import { HeroPortraitFrame } from '../HeroFrame';
import { PowerNumber } from '../PowerNumber';
import { Button, Modal, Panel, uiSfx } from '../ui';
import { CrateArt } from './art';
import { crateName } from './battle';

const nameOf = (id: string) => content.heroes[id]?.name ?? id;

function Sheet({ title, testId, onClose, children, action }: { title: ReactNode; testId: string; onClose: () => void; children: ReactNode; action?: ReactNode }) {
  return (
    <Modal onClose={onClose} testId={testId}>
      <Panel tone="ngoc" title={title} className="px-3 pb-3">
        <div className="mk-sheet">{children}</div>
        <div className="mt-2.5 flex gap-2">
          <Button size="md" className="flex-1" sfx="back" onClick={onClose}>{t('market.close')}</Button>
          {action}
        </div>
      </Panel>
    </Modal>
  );
}

function Faces({ ids, on, onPick, note }: { ids: readonly string[]; on: readonly string[]; onPick: (id: string) => void; note?: (id: string) => ReactNode }) {
  return (
    <div className="mk-faces no-scrollbar">
      {ids.map(id => (
        <button key={id} type="button" className={`mk-face ${on.includes(id) ? 'is-on' : ''}`} aria-pressed={on.includes(id)} onClick={() => { uiSfx(); onPick(id); }} data-testid={`market-pick-${id}`}>
          <HeroPortraitFrame heroId={id} fx={false} still className="w-full" />
          <FitText className="mk-face-name">{nameOf(id)}</FitText>
          {note?.(id)}
        </button>
      ))}
    </div>
  );
}

export function CarrierSheet({ slot, busy, onGo, onClose }: { slot: MarketSlotView; busy: boolean; onGo: (hero: string) => void; onClose: () => void }) {
  const state = useGame(selState);
  const c = defaultContent();
  const ids = useMemo(() => marketCarriers(state, { now: gameNow(), content: c })
    .sort((a, b) => marketMinutes(slot.tier, a, c) - marketMinutes(slot.tier, b, c)), [state, slot.tier, c]);
  const [hero, setHero] = useState('');
  const pick = ids.includes(hero) ? hero : '';
  return (
    <Sheet title={t('market.pick_title', { crate: crateName(slot.tier) })} testId="market-carrier" onClose={onClose}
      action={ids.length > 0 && <Button tone="ngoc" size="md" className="flex-[1.6]" disabled={!pick || busy} onClick={() => onGo(pick)} data-testid="market-carrier-go">
        {pick ? t('market.pick_go', { name: nameOf(pick) }) : t('market.pick_go_none')}</Button>}>
      {ids.length ? (
        <>
          <p className="mk-note">{t('market.pick_note')}</p>
          <Faces ids={ids} on={pick ? [pick] : []} onPick={setHero} note={id => <span className="mk-face-n num">{t('market.minutes', { n: Math.round(marketMinutes(slot.tier, id, c)) })}</span>} />
        </>
      ) : <p className="mk-note">{t('market.pick_empty')}</p>}
    </Sheet>
  );
}

export interface RaidPlan { stall: MarketNeighbor; crate: { s: string; i: number; t: number }; debt?: string }

/** raid: đội đi giành; thiếu thì là đội giữ sạp. */
export function TeamSheet({ start, raid, onGo, onClose }: { start: readonly Slot[]; raid?: RaidPlan; onGo: (team: Slot[]) => void; onClose: () => void }) {
  const state = useGame(selState);
  const c = defaultContent();
  const need = marketData.raid.team;
  const all = useMemo(() => {
    const off = unreleasedHeroes(c, gameNow());
    const own = c.heroOrder.filter(h => state.heroes[h] && c.sim.heroes[h] && !off.has(h));
    const power = new Map(teamInputOf(state, own.map(heroId => ({ heroId, cell: 0 })), c).map(u => [u.heroId, teamPower([u], c.sim)]));
    return own.sort((a, b) => (power.get(b) ?? 0) - (power.get(a) ?? 0));
  }, [state.heroes, c]);
  const [ids, setIds] = useState<string[]>(() => start.map(s => s.heroId).filter(h => all.includes(h)).slice(0, need));
  const team = marketPlace(ids, c);
  const power = ids.length ? Math.round(teamPower(teamInputOf(state, team, c), c.sim)) : 0;
  const toggle = (id: string) => setIds(l => (l.includes(id) ? l.filter(x => x !== id) : l.length < need ? [...l, id] : [...l.slice(1), id]));
  return (
    <Sheet title={raid ? t('market.raid_title', { crate: crateName(raid.crate.t) }) : t('market.guard_team')} testId={raid ? 'market-raid' : 'market-guard'} onClose={onClose}
      action={<Button tone={raid ? 'son' : 'ngoc'} size="md" className="flex-[1.4]" disabled={ids.length !== need} onClick={() => onGo(team)} data-testid="market-team-go">
        {t(raid ? 'market.raid_go' : 'market.team_save')}</Button>}>
      {raid ? (
        <>
          <div className="mk-versus">
            <CrateArt tier={raid.crate.t} size={52} />
            <span className="min-w-0 flex-1">
              <b className="block text-[14px]">{t('market.raid_win', { n: marketSplit(raid.crate.t).taken })}</b>
              <span className="mk-note">{t(raid.debt ? 'market.raid_free' : 'market.raid_cost')}</span>
            </span>
          </div>
          <div className="mk-foe">
            <FitText className="mk-foe-name">{raid.stall.name}</FitText>
            {raid.stall.stall.units.map(u => <HeroPortraitFrame key={u.heroId} heroId={u.heroId} skin={u.skin} frame={null} rarity={content.heroes[u.heroId]?.rarity} fx={false} size={40} />)}
            <PowerNumber value={raid.stall.stall.power} size="sm" glyph="sword" target={false} sheen={false} />
          </div>
        </>
      ) : <p className="mk-note">{t('market.guard_team_note', { n: Math.round(marketData.raid.home * 100) })}</p>}
      <div className="mk-team-head"><span>{t(raid ? 'market.raid_team' : 'market.team_title', { n: need })}</span><PowerNumber value={power} size="sm" target={false} sheen={false} /></div>
      <Faces ids={all} on={ids} onPick={toggle} />
    </Sheet>
  );
}

export function RulesSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title={t('market.rules')} testId="market-rules" onClose={onClose}>
      <ul className="mk-rules">{marketText.rule_lines.map(x => <li key={x}>{x}</li>)}</ul>
    </Sheet>
  );
}
