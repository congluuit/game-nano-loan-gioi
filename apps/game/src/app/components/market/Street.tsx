// Dãy sạp cuộn ngang và đường gánh hàng của sạp đang chọn. Mỗi lúc chỉ dựng con rối cho một sạp, nhiều nhất bằng số kiện một phiên.
import { memo, useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { defaultContent, marketMinutes } from '@nxt/core';
import type { MarketNeighbor, MarketStall } from '@nxt/core';
import { marketData } from '@nxt/data';
import { t } from '../../../i18n';
import { uiSfx } from '../kit';
import { FitText } from '../FitText';
import { RunnerRig } from '../loading/RunnerRig';
import { Portrait } from '../Portrait';
import { PowerNumber } from '../PowerNumber';
import { CrateArt, StallArt } from './art';

type Crate = MarketStall['crates'][number];

export interface StallItem { id: string; name: string; own?: boolean; friend?: boolean; debt?: boolean; stall: MarketNeighbor['stall'] }

export function Lane({ items, selected, now, onSelect }: { items: StallItem[]; selected: string; now: number; onSelect: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const reveal = (id: string, smooth: boolean) => {
    const lane = box.current, el = lane?.querySelector<HTMLElement>(`[data-stall="${CSS.escape(id)}"]`);
    if (lane && el) lane.scrollTo({ left: el.offsetLeft - (lane.clientWidth - el.clientWidth) / 2, behavior: smooth ? 'smooth' : 'instant' });
  };
  useEffect(() => reveal(selected, false), [items.length]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // Chọn sạp đứng giữa khi tay đã thả, tránh dựng con rối cho mọi sạp lướt qua.
  const settle = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const lane = box.current;
      if (!lane) return;
      const mid = lane.scrollLeft + lane.clientWidth / 2;
      let best = '', gap = Infinity;
      for (const el of lane.querySelectorAll<HTMLElement>('[data-stall]')) {
        const d = Math.abs(el.offsetLeft + el.clientWidth / 2 - mid);
        if (d < gap) { gap = d; best = el.dataset['stall']!; }
      }
      if (best && best !== selected) onSelect(best);
    }, 140);
  };
  return (
    <div ref={box} className="mk-lane no-scrollbar" onScroll={settle} data-testid="market-lane">
      {items.map(n => {
        const moving = n.stall.crates.filter(c => c.end > now).length;
        const tag = n.own ? '' : n.debt ? t('market.tag_debt') : n.friend ? t('market.tag_friend') : '';
        return (
          <button key={n.id} type="button" data-stall={n.id} className={`mk-stall ${n.id === selected ? 'is-on' : ''}`} aria-pressed={n.id === selected}
            onClick={() => { uiSfx(); onSelect(n.id); reveal(n.id, true); }} data-testid={n.own ? 'market-stall-own' : `market-stall-${n.id}`}>
            <span className="mk-stall-pic">
              <StallArt level={n.stall.level} />
              {n.stall.units[0] && <span className="mk-stall-face"><Portrait heroId={n.stall.units[0].heroId} className="w-full" /></span>}
              {tag && <span className={`mk-tag ${n.debt ? 'is-debt' : ''}`}>{tag}</span>}
              {moving > 0 && <span className="mk-stall-n"><CrateArt tier={3} size={20} /><b className="num">{moving}</b></span>}
            </span>
            <span className="mk-plate"><FitText>{n.own ? t('market.my_stall') : n.name}</FitText></span>
            <PowerNumber value={n.stall.power} size="sm" target={false} sheen={false} />
          </button>
        );
      })}
    </div>
  );
}

const Porter = memo(function Porter({ hero, tier, still }: { hero: string; tier: number; still: boolean }) {
  return (
    <>
      <RunnerRig heroId={hero} size={70} still={still} pace={1.3} />
      <span className="mk-pole" aria-hidden><i /><CrateArt tier={tier} size={24} /><CrateArt tier={tier} size={24} /></span>
    </>
  );
});

/** Quãng đường đã gánh, 0 đến 1. */
function progress(c: Crate, now: number): number {
  const whole = marketMinutes(c.t, c.h, defaultContent()) * 60_000;
  return Math.min(1, Math.max(0, 1 - (c.end - now) / whole));
}

export function Road({ crates, now, still, empty }: { crates: readonly Crate[]; now: number; still: boolean; empty: string }) {
  const [awake, setAwake] = useState(!document.hidden);
  useEffect(() => {
    const on = () => setAwake(!document.hidden);
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  // Người sắp tới đi đầu; mỗi người cách nhau một quãng để các kiện giao cùng lúc không đè lên nhau.
  const list = [...crates].sort((a, b) => b.end - a.end).slice(0, marketData.slots);
  const gap = 0.07, free = 1 - gap * (list.length - 1);
  return (
    <div className={`mk-road ${still ? 'is-still' : ''}`} aria-hidden={list.length > 0} data-testid="market-road">
      {list.length === 0 && <p className="mk-road-empty">{empty}</p>}
      {list.map((c, i) => (
        <span key={`${c.s}-${c.i}`} className="mk-porter" style={{ '--p': i * gap + progress(c, now) * free, '--row': i % 3, zIndex: i % 3 } as CSSProperties}>
          <Porter hero={c.h} tier={c.t} still={still || !awake} />
        </span>
      ))}
    </div>
  );
}
