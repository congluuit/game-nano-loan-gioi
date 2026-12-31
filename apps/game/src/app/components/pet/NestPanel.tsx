// Tab Ổ Linh Thú của màn Linh Thú: Linh Thực đang có trong ổ trên trần (perHour x capHours), thanh đầy,
// giờ đầy (giờ Việt Nam) hay "Ổ đầy rồi", Linh Thực đang có trong túi, nút Nhận (Kim Nén). Số từ nestView của model.ts, đồng hồ
// do màn truyền now (tick mỗi 30 giây).
import type { PlayerState } from '@nxt/core';
import { petData } from '@nxt/data';
import { fmt, GoldButton } from '../ui';
import { ItemIcon } from '../ItemIcon';
import type { NestView } from './model';
import { clockVN, pt } from './text';

export function NestPanel({ state, nest, now, busy, onCollect }: {
  state: PlayerState; nest: NestView; now: number; busy: boolean; onCollect: () => void;
}) {
  const food = petData.nest.food;
  const pct = nest.max > 0 ? Math.min(1, nest.food / nest.max) : 0;
  const status = !nest.started ? pt('nest.notStarted')
    : nest.full ? pt('nest.full')
    : nest.food === 0 ? pt('nest.empty')
    : pt('nest.fullAt', { time: clockVN(nest.fullAt ?? now, now) });
  return (
    <div className="pet-nest" data-testid="pet-nest">
      <div className="pet-nest-hero panel">
        <div className={`pet-nest-pile ${nest.full ? 'is-full' : ''}`}><ItemIcon item={food} qty={nest.food} size={84} /></div>
        <div className="min-w-0 flex-1">
          <div className="pet-hatch-line"><span className="text-muted">{pt('nest.have')}</span>
            <b className="num" data-testid="pet-nest-food">{fmt(nest.food)}<small className="text-muted">/{fmt(nest.max)}</small></b></div>
          <span className="pet-bar is-gold"><span style={{ transform: `scaleX(${pct})` }} className={nest.full ? 'is-full' : ''} /></span>
          <div className={`pet-nest-status ${nest.full ? 'text-gold' : 'text-muted'}`} data-testid="pet-nest-status">{status}</div>
        </div>
      </div>
      <GoldButton className="pet-nest-btn" sfx="none" disabled={busy || nest.food <= 0} dot={nest.food >= nest.perHour} onClick={onCollect} data-testid="pet-nest-collect">
        {pt('nest.collect')}
      </GoldButton>
      <p className="pet-note">{pt('nest.lead', { perHour: nest.perHour, cap: nest.capHours })}</p>
      <div className="pet-hatch-line is-box panel">
        <span className="flex items-center gap-2"><ItemIcon item={food} size={28} />{pt('nest.food')}</span>
        <b className="num">{fmt(state.items[food] ?? 0)}</b>
      </div>
    </div>
  );
}
