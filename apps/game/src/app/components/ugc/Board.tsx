// Sa bàn của Ra Đề: lưới đội giữ đề, lưới đội giải, thẻ tướng để cầm rồi đặt. Kiểu ô dùng chung puzzle.css với Trận Pháp.
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { isMelee } from '@nxt/sim';
import { content, ROLE_NAMES } from '@nxt/data';
import type { Slot } from '@nxt/core';
import { t } from '../../../i18n';
import { FitText, Portrait, uiSfx } from '../ui';
import { placeAt } from './draft';

const ROWS = ['Trước', 'Giữa', 'Sau'];
export const heroName = (id: string): string => content.heroes[id]?.name ?? id;

function Reach({ id }: { id: string }) {
  const h = content.heroes[id];
  if (!h) return null;
  return <span className={`pz-range ${isMelee(h) ? 'is-melee' : 'is-ranged'}`}>{isMelee(h) ? 'Cận' : 'Xa'}</span>;
}

/** Lưới 3x3. foe: hàng trước nằm dưới như khi vào trận. Không có onChange thì chỉ để xem. */
export function Board({ slots, foe, max, held, onHeld, onChange, onFull, testId }: {
  slots: readonly Slot[]; foe?: boolean; max?: number; held?: string | null; testId?: string;
  onHeld?: (id: string | null) => void; onChange?: (s: Slot[]) => void; onFull?: () => void;
}) {
  const tap = (cell: number) => {
    uiSfx();
    const there = slots.find(s => s.cell === cell)?.heroId;
    if (!held) { if (there) onHeld?.(there); return; }
    if (there !== held) {
      const next = placeAt(slots, held, cell, max ?? 9);
      if (!next) { onFull?.(); return; }
      onChange?.(next);
    }
    onHeld?.(null);
  };
  return (
    <div className={`ug-board ${foe ? 'is-foe' : ''} ${onChange ? '' : 'is-view'}`} data-testid={testId}>
      {(foe ? [2, 1, 0] : [0, 1, 2]).flatMap(r => [
        <span key={`l${r}`} className="ug-row font-display">{ROWS[r]}</span>,
        ...[0, 1, 2].map(c => {
          const cell = r * 3 + c, id = slots.find(s => s.cell === cell)?.heroId;
          const inner = id ? (
            <>
              <Portrait heroId={id} flip={foe} className="ug-face shrink-0 rounded-[9px] border-2" />
              <Reach id={id} />
              <FitText className="block w-full px-0.5 text-center text-[11px] font-extrabold leading-tight">{heroName(id)}</FitText>
            </>
          ) : onChange ? <span className="fcell-plus" aria-hidden /> : null;
          return onChange ? (
            <button key={cell} type="button" data-sfx="none" onClick={() => tap(cell)} data-testid={`${testId}-${cell}`} aria-label={id ? heroName(id) : t('ugc.solve.cell', { n: cell + 1 })}
              className={`fcell ${id ? 'is-filled' : ''} ${held && id === held ? 'is-selected' : ''} ${held && !id ? 'is-target' : ''}`}>{inner}</button>
          ) : <div key={cell} className={`fcell ${id ? 'is-filled' : 'is-void'}`}>{inner}</div>;
        })
      ])}
    </div>
  );
}

/** Thẻ tướng bấm được: is-selected khi đang cầm, is-placed khi đã đứng trên sân hay đã vào rổ. */
export function HeroTile({ id, held, placed, mark = t('ugc.solve.placed'), onTap, testId }: {
  id: string; held?: boolean; placed?: boolean; mark?: string; onTap: () => void; testId?: string;
}) {
  return (
    <button type="button" data-sfx="none" onClick={() => { uiSfx(); onTap(); }} data-testid={testId} aria-pressed={!!held || !!placed}
      className={`pz-card ${held ? 'is-selected' : ''} ${placed && !held ? 'is-placed' : ''}`}>
      <Portrait heroId={id} className="mx-auto w-10 rounded-[10px] border-2" />
      <Reach id={id} />
      <FitText className="mt-0.5 block text-[11px] font-extrabold leading-tight">{heroName(id)}</FitText>
      <FitText className="block text-[10px] font-bold leading-tight text-muted">
        {placed ? <span className="text-win">{mark}</span> : ROLE_NAMES[content.heroes[id]?.role ?? '']}
      </FitText>
    </button>
  );
}

export function FrontLine() {
  return <div className="ug-front"><span>{t('ugc.solve.front')}</span></div>;
}

/** Bàn giải: đội giữ đề ở trên, đội mình ở dưới. Dùng cho người giải và cho tác giả tự giải. */
export function SolveBoard({ defense, team, held, onHeld, onTeam, onFull, max }: {
  defense: readonly Slot[]; team: readonly Slot[]; held: string | null; max: number;
  onHeld: (id: string | null) => void; onTeam: (s: Slot[]) => void; onFull: () => void;
}) {
  // Màn thấp: cầm tướng lên thì kéo sân của mình vào tầm tay.
  const mine = useRef<HTMLDivElement>(null);
  useEffect(() => { if (held) mine.current?.scrollIntoView({ block: 'nearest' }); }, [held]);
  return (
    <>
      <Board slots={defense} foe testId="ugc-foe" />
      <FrontLine />
      <div ref={mine}><Board slots={team} max={max} held={held} onHeld={onHeld} onChange={onTeam} onFull={onFull} testId="ugc-cell" /></div>
    </>
  );
}

/** Thanh dưới bàn giải: rổ tướng và nút gỡ. */
export function BasketBar({ basket, team, held, max, onHeld, onTeam, children }: {
  basket: readonly string[]; team: readonly Slot[]; held: string | null; max: number;
  onHeld: (id: string | null) => void; onTeam: (s: Slot[]) => void; children?: ReactNode;
}) {
  const on = (id: string) => team.some(s => s.heroId === id);
  return (
    <div className="pz-bar ug-bar">
      <div className="ug-barhead">
        <p role="status">{held ? t('ugc.solve.hold', { name: heroName(held) }) : `${t('ugc.solve.team')}: ${t('ugc.solve.count', { n: team.length, max })}`}</p>
        {held && on(held)
          ? <button type="button" className="ug-link" onClick={() => { onTeam(team.filter(s => s.heroId !== held)); onHeld(null); }} data-testid="ugc-remove">{t('ugc.solve.remove')}</button>
          : team.length > 0 && <button type="button" className="ug-link" onClick={() => { onTeam([]); onHeld(null); }} data-testid="ugc-clear">{t('ugc.solve.clear')}</button>}
        {children}
      </div>
      <div className="ug-basket" data-testid="ugc-basket">
        {basket.map(id => <HeroTile key={id} id={id} held={held === id} placed={on(id)} onTap={() => onHeld(held === id ? null : id)} testId={`ugc-hero-${id}`} />)}
      </div>
    </div>
  );
}
