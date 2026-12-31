// Các bảng xem của Giải Cân Não: tướng, di vật, luật, bể tướng tuần, đội đối thủ.
import type { ReactNode } from 'react';
import type { DuelFoe } from '@nxt/core';
import { content, duelData, duelRelics, duelText, mazeRelicEffectLines, ROLE_NAMES, standardData } from '@nxt/data';
import { t } from '../../../i18n';
import { Button, Modal, Panel } from '../ui';
import { FitText } from '../FitText';
import { FlagImg } from '../FlagImg';
import { HeroPortraitFrame } from '../HeroFrame';
import { RoleBadge } from '../RoleBadge';

import { RelicIcon } from '../maze/MazeTeam';
import { relicDesc, relicName } from '../maze/text';

export const rarityOf = (id: string) => content.heroes[id]!.rarity;
export const starOf = (up: number) => standardData.star + up;

function Sheet({ title, onClose, testId, children, actions }: { title: ReactNode; onClose: () => void; testId: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <Modal onClose={onClose} testId={testId}>
      <Panel tone="ngoc" title={title} className="px-3 pb-3">
        <div className="du-sheet no-scrollbar">{children}</div>
        <div className="mt-2.5 flex gap-2">
          {actions}
          <Button size="md" className="flex-1" sfx="back" onClick={onClose}>{t('duel.close')}</Button>
        </div>
      </Panel>
    </Modal>
  );
}

export function RelicLine({ id }: { id: string }) {
  return (
    <div className="du-relic-line">
      <RelicIcon id={id} size={40} />
      <span className="min-w-0 flex-1">
        <b className="block text-[14px] leading-tight">{relicName(id)}</b>
        <span className="block text-[12px] font-bold leading-snug text-muted">{mazeRelicEffectLines(id, duelRelics).join('. ')}</span>
      </span>
    </div>
  );
}

export function HeroSheet({ id, up, onClose }: { id: string; up: number; onClose: () => void }) {
  const h = content.heroes[id]!;
  return (
    <Sheet title={h.name} onClose={onClose} testId="duel-hero">
      <div className="flex items-center gap-2.5">
        <HeroPortraitFrame heroId={id} rarity={rarityOf(id)} frame={0} fx={false} size={72} stars={starOf(up)} />
        <div className="min-w-0 flex-1 text-[13px] font-bold">
          <div className="text-muted">{h.title}</div>
          <div className="mt-1 flex items-center gap-1.5"><RoleBadge role={h.role} size={20} />{ROLE_NAMES[h.role]}, {content.factions[h.faction]?.name ?? h.faction}</div>
        </div>
      </div>
      {h.ultimate && <div className="fm-peek-box"><div className="fm-peek-h">{h.ultimate.name}</div>{h.ultimate.sub && <p>{h.ultimate.sub}</p>}</div>}
      <div className="fm-peek-box"><div className="fm-peek-h">{h.passive.name}</div><p>{h.passive.desc}</p></div>
      {content.bonds.filter(b => b.heroes.includes(id)).map(b => (
        <div key={b.id} className="fm-peek-box"><div className="fm-peek-h">{b.name}</div><p>{b.heroes.map(x => content.heroes[x]?.name ?? x).join(', ')}</p></div>
      ))}
    </Sheet>
  );
}

export function RelicSheet({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <Sheet title={t('duel.relics')} onClose={onClose} testId="duel-relic">
      <RelicLine id={id} />
      <p className="text-[12px] font-bold text-muted">{relicDesc(id)}</p>
    </Sheet>
  );
}

/** Đội và di vật của hai bên trước trận. */
export function FoeSheet({ foe, mine, onHero, onClose }: { foe: DuelFoe; mine: readonly string[]; onHero: (id: string, up: number) => void; onClose: () => void }) {
  return (
    <Sheet title={foe.name} onClose={onClose} testId="duel-foe">
      {foe.flag && <div className="flex justify-center"><FlagImg id={foe.flag} size={36} /></div>}
      <div className="du-faces">
        {foe.slots.map(s => (
          <button key={s.h} type="button" className="du-face" onClick={() => onHero(s.h, foe.up[s.h] ?? 0)} aria-label={content.heroes[s.h]!.name}>
            <HeroPortraitFrame heroId={s.h} rarity={rarityOf(s.h)} frame={0} fx={false} flip stars={starOf(foe.up[s.h] ?? 0)} className="w-full" />
            <FitText className="du-face-name">{content.heroes[s.h]!.name}</FitText>
          </button>
        ))}
      </div>
      <div className="fm-peek-h">{t('duel.foe_relics')}</div>
      {foe.relics.length ? foe.relics.map(id => <RelicLine key={id} id={id} />) : <p className="text-[12px] font-bold text-muted">{t('duel.relics_none')}</p>}
      <div className="fm-peek-h">{t('duel.relics_mine')}</div>
      {mine.length ? mine.map(id => <RelicLine key={id} id={id} />) : <p className="text-[12px] font-bold text-muted">{t('duel.relics_none')}</p>}
    </Sheet>
  );
}

export function RulesSheet({ onClose }: { onClose: () => void }) {
  const v = { win: duelData.coins.win, lose: duelData.coins.lose, time: duelData.maxTime, wins: duelData.wins, losses: duelData.losses };
  return (
    <Sheet title={t('duel.rules')} onClose={onClose} testId="duel-rules">
      <ol className="du-rules">{duelText.rule_lines.map((_, i) => <li key={i}>{t(`duel.rule_lines.${i}`, v)}</li>)}</ol>
    </Sheet>
  );
}

export function PoolSheet({ pool, onHero, onClose }: { pool: readonly string[]; onHero: (id: string) => void; onClose: () => void }) {
  return (
    <Sheet title={t('duel.pool')} onClose={onClose} testId="duel-pool">
      <p className="text-[12px] font-bold text-muted">{t('duel.pool_note', { n: pool.length })}</p>
      <div className="du-pool">
        {pool.map(id => (
          <button key={id} type="button" className="du-face" onClick={() => onHero(id)} aria-label={content.heroes[id]!.name}>
            <HeroPortraitFrame heroId={id} rarity={rarityOf(id)} frame={0} fx={false} still className="w-full" />
            <FitText className="du-face-name">{content.heroes[id]!.name}</FitText>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
