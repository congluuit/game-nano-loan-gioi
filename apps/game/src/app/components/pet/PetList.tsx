// Hàng 5 thẻ Linh Thú ở đầu màn Linh Thú: tranh thẻ nhỏ, sao và cấp khi đã có, thanh mảnh tới mốc mở khi
// chưa có (thẻ mờ), dấu "Đang mang" cho con theo đội, chấm son khi đủ mảnh mở hay lên sao. Chạm thẻ là chọn con xem chi tiết.
import { factions } from '@nxt/data';
import { StarRow } from '../StarRow';
import { RedDot } from '../RedDot';
import { FitText } from '../FitText';
import { PetArt } from './PetArt';
import type { PetCardView } from './model';
import { MAX_STAR } from './model';
import { pt } from './text';

export function PetList({ cards, selected, onSelect }: { cards: PetCardView[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <div className="pet-list" role="listbox" aria-label={pt('title')}>
      {cards.map(v => (
        <button key={v.id} type="button" role="option" aria-selected={v.id === selected}
          className={`pet-thumb ${v.id === selected ? 'is-on' : ''} ${v.owned ? '' : 'is-locked'}`}
          style={{ ['--fc' as string]: `var(--color-${v.def.faction})` }}
          data-testid={`pet-thumb-${v.id}`} onClick={() => onSelect(v.id)}>
          <span className="pet-thumb-top">
            <PetArt id={v.id} className="pet-thumb-art" />
            {v.active && <span className="pet-thumb-seal">{pt('list.active')}</span>}
          </span>
          <span className="pet-thumb-foot">
            <FitText className="pet-thumb-name" min={9}>{v.def.name}</FitText>
            {v.owned
              ? <StarRow star={v.star} max={MAX_STAR} size={9} />
              : <span className="pet-shardbar" aria-label={`${v.shards}/${v.need}`}>
                  <span className="pet-shardbar-fill" style={{ transform: `scaleX(${Math.min(1, v.shards / Math.max(1, v.need))})` }} />
                  <span className="pet-shardbar-num">{v.shards}/{v.need}</span>
                </span>}
          </span>
          <span className="sr-only">{factions[v.def.faction]?.name}</span>
          {(v.canUnlock || v.canStar) && <RedDot className="right-0.5 top-0.5" />}
        </button>
      ))}
    </div>
  );
}
