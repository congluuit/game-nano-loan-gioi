// Sân của lượt Giải Cân Não: dùng lại sân xem trước và cách kéo thả của màn Xếp trận, thêm hàng ghế dự bị.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { defaultContent } from '@nxt/core';
import type { DuelRun } from '@nxt/core';
import { content, duelData, isFront } from '@nxt/data';
import type { DuelSlot } from '@nxt/data';
import { assetUrl } from '../../../assets/url';
import { createBattlePreview } from '../../../battle/preview';
import type { BattlePreview, PreviewUnit } from '../../../battle/preview';
import { t } from '../../../i18n';
import { useHeroDrag } from '../../screens/formationDrag';
import type { DragSource, DropTarget } from '../../screens/formationDrag';
import { useGame } from '../../store';
import { FitText } from '../FitText';
import { HeroPortraitFrame } from '../HeroFrame';
import { useMotionOff } from '../motion';
import { Portrait } from '../Portrait';
import { uiSfx } from '../ui';
import { DUEL_STAGE } from './art';
import { rarityOf, starOf } from './Info';
import { benchHero, dropAt, fieldHero } from './moves';
import '../../screens/formation.css';

export interface FieldProps {
  run: DuelRun;
  locked: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onSlots: (slots: DuelSlot[]) => void;
  onPeek: (id: string) => void;
  onFull: () => void;
  /** Đè lên sân: tên đối thủ, nút xem đội. */
  children?: ReactNode;
}

export function DuelField({ run, locked, selected, onSelect, onSlots, onPeek, onFull, children }: FieldProps) {
  const host = useRef<HTMLDivElement>(null);
  const pv = useRef<BattlePreview | null>(null);
  const [tick, setTick] = useState(0);
  const quality = useGame(s => s.state.settings.quality);
  const still = useMotionOff();
  const { slots, foe } = run;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let alive = true;
    let made: BattlePreview | null = null;
    createBattlePreview(el, { bg: DUEL_STAGE, content: defaultContent(), quality, reducedMotion: still, mode: 'arena', maxUnits: duelData.team }).then(p => {
      if (!alive) { p.destroy(); return; }
      made = pv.current = p;
      setTick(n => n + 1);
    }).catch(e => console.warn('Sân xem trước lỗi', e));
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { made?.resize(); setTick(n => n + 1); }) : null;
    ro?.observe(el);
    return () => { alive = false; ro?.disconnect(); if (pv.current === made) pv.current = null; made?.destroy(); };
  }, [quality, still]);

  const units: PreviewUnit[] = [
    ...slots.map(s => ({ uid: s.h, heroId: s.h, side: 'ally' as const, cell: s.c, star: starOf(run.up[s.h] ?? 0) })),
    ...(foe?.slots ?? []).map(s => ({ uid: `${s.h}#${run.wins}-${run.losses}`, heroId: s.h, side: 'enemy' as const, cell: s.c, star: starOf(foe!.up[s.h] ?? 0) }))
  ];
  const key = JSON.stringify(units);
  useEffect(() => { pv.current?.setUnits(units); }, [key, tick]);

  const cellAt = (x: number, y: number) => {
    const r = host.current?.getBoundingClientRect();
    return r && pv.current ? pv.current.pickCell(x - r.left, y - r.top) : null;
  };
  const put = (id: string, cell: number) => {
    const next = dropAt(slots, id, cell);
    if (!next) { pv.current?.shake(cell); onFull(); return; }
    onSlots(next);
    onSelect(null);
  };
  const onDrop = (src: DragSource, to: DropTarget) => {
    if (!to || locked) return;
    uiSfx();
    if (to.kind === 'cell') put(src.heroId, to.cell);
    else if (src.from === 'cell') onSlots(benchHero(slots, src.heroId));
  };
  const { drag, over, ghost, pos, bind, justDragged } = useHeroDrag(null, onDrop, () => onSelect(null), s => onPeek(s.heroId), cellAt);

  const tapCell = (cell: number) => {
    if (justDragged()) return;
    const there = slots.find(s => s.c === cell);
    uiSfx();
    if (selected && !locked && there?.h !== selected) { put(selected, cell); return; }
    onSelect(there && there.h !== selected ? there.h : null);
    if (there) pv.current?.pulse(there.h);
  };
  const tapBench = (id: string) => {
    if (justDragged()) return;
    uiSfx();
    if (!locked && !selected && slots.length < duelData.team) { const next = fieldHero(slots, id); if (next) { onSlots(next); return; } }
    onSelect(selected === id ? null : id);
  };
  const down = (e: ReactPointerEvent) => {
    const c = cellAt(e.clientX, e.clientY);
    const s = c === null ? undefined : slots.find(x => x.c === c);
    if (s) bind({ heroId: s.h, from: 'cell' }).onPointerDown(e);
  };

  const held = drag?.heroId ?? selected;
  const heldCell = slots.find(s => s.h === held)?.c;
  const target = over?.kind === 'cell' ? over.cell : null;
  const hint = held && !locked ? (isFront(held) ? [0, 1, 2] : [6, 7, 8]).filter(c => !slots.some(s => s.c === c)) : [];
  const marks = JSON.stringify([hint, heldCell ?? null, target]);
  useEffect(() => {
    pv.current?.highlight('hint', hint);
    pv.current?.highlight('pick', heldCell === undefined ? [] : [heldCell]);
    pv.current?.highlight('target', target === null ? [] : [target]);
  }, [marks, tick]);

  const at = (cell: number, side: 'ally' | 'enemy'): CSSProperties => {
    const p = pv.current?.cellCenter(cell, side);
    return p ? { left: p.x, top: p.y } : { display: 'none' };
  };
  const bench = Object.keys(run.up).filter(id => !slots.some(s => s.h === id));

  return (
    <>
      <div className={`fm-stage du-stage ${drag ? 'is-dragging' : ''}`} data-drop-stage data-testid="duel-stage"
        style={{ '--fm-bg': `url("${assetUrl(`/${DUEL_STAGE}`)}")` } as CSSProperties}>
        <div ref={host} className="fm-stage-host" data-preview-top="150" onPointerDown={down} onDragStart={e => e.preventDefault()} onContextMenu={e => e.preventDefault()}
          onClick={e => { const c = cellAt(e.clientX, e.clientY); if (c !== null) tapCell(c); }} />
        <div className="fm-stage-over">
          {slots.map(s => (
            <span key={s.h} className="fm-cell" style={at(s.c, 'ally')} data-testid={`duel-cell-${s.c}`}>
              <HeroPortraitFrame heroId={s.h} rarity={rarityOf(s.h)} frame={null} fx={false} className="fm-fallback hf-sm" />
              <span className="fm-unit-foot"><span className="fm-unit-lv">{t('duel.star', { n: starOf(run.up[s.h] ?? 0) })}</span></span>
            </span>
          ))}
          {foe?.slots.map(s => (
            <span key={`e${s.h}`} className="fm-cell is-enemy" style={at(s.c, 'enemy')}>
              <HeroPortraitFrame heroId={s.h} rarity={rarityOf(s.h)} frame={null} fx={false} flip className="fm-fallback hf-sm" />
              <span className="fm-unit-foot"><span className="fm-unit-lv">{t('duel.star', { n: starOf(foe.up[s.h] ?? 0) })}</span></span>
            </span>
          ))}
          {children}
        </div>
      </div>
      <div className="du-bench" data-drop-bench data-testid="duel-bench" aria-label={t('duel.bench')}>
        {Array.from({ length: duelData.bench }, (_, i) => {
          const id = bench[i];
          return id ? (
            <button key={id} type="button" data-sfx="none" className={`du-seat ${selected === id ? 'is-on' : ''}`} onClick={() => tapBench(id)} {...bind({ heroId: id, from: 'bench' })}
              aria-label={content.heroes[id]!.name} data-testid={`duel-bench-${i}`}>
              <HeroPortraitFrame heroId={id} rarity={rarityOf(id)} frame={null} fx={false} className="w-full" />
              <span className="du-seat-star">{t('duel.star', { n: starOf(run.up[id] ?? 0) })}</span>
            </button>
          ) : <span key={i} className="du-seat is-empty">{i === bench.length && <FitText>{t(i === 0 ? 'duel.bench' : 'duel.bench_empty')}</FitText>}</span>;
        })}
      </div>
      {drag && createPortal(
        <div ref={ghost} className="fm-ghost" style={{ transform: `translate(${pos.current.x}px, ${pos.current.y}px) translate(-50%, -112%) rotate(-4deg)` }}>
          <Portrait heroId={drag.heroId} className="w-16 rounded-xl border-2" />
        </div>, document.body
      )}
    </>
  );
}
