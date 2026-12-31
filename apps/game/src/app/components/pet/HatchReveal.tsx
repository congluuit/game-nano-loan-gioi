// Màn mở trứng của Ấp Trứng. Phủ kín màn Linh Thú: trứng (icon Trứng Linh Thú) rung, nứt
// lần lượt, mỗi quả bật ra ô mảnh của chính nó (meta.rolls của pet_hatch, "petId:số" theo thứ tự ấp) kèm tên con; ấp 10 thì thêm
// dòng tổng gom theo con. Ấp 10 có thưởng thêm (meta bonusPet, bonus) thì thêm một ô son "Thưởng ấp 10" sau mười quả. Thiếu rolls thì hiện thẳng phần thưởng gộp. Chạm khi trứng đang rung thì nhảy tới
// lúc hiện mảnh, chạm lần nữa thì đóng.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Reward } from '@nxt/data';
import { petData, petDefs, petShardItem } from '@nxt/data';
import { ItemIcon } from '../ItemIcon';
import { petUiSfx } from '../../../audio/pet';
import { useStillMotion } from '../InkSweep';
import { pt } from './text';

type Phase = 'shake' | 'crack' | 'show';

/** Tên Linh Thú của mảnh manh_<id>, vật phẩm khác thì rỗng. */
const ownerOf = (item: string) => (item.startsWith('manh_') ? petDefs[item.slice(5)]?.name ?? '' : '');

export function HatchReveal({ count, reward, rolls, bonus = null, onClose }: {
  count: 1 | 10; reward: Reward; rolls: Array<{ petId: string; qty: number }>;
  bonus?: { petId: string; qty: number } | null; onClose: () => void;
}) {
  const still = useStillMotion();
  const [phase, setPhase] = useState<Phase>(still ? 'show' : 'shake');
  const closing = useRef(false);
  // Gom theo vật phẩm, giữ thứ tự Linh Thú của petData.order rồi tới vật phẩm khác.
  const total = useMemo(() => {
    const sum = new Map<string, number>();
    for (const r of reward) sum.set(r.item, (sum.get(r.item) ?? 0) + r.qty);
    const rank = (item: string) => { const i = petData.order.indexOf(item.slice(5)); return i < 0 ? 99 : i; };
    return [...sum.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([item, qty]) => ({ item, qty }));
  }, [reward]);
  const perEgg = rolls.length === count ? rolls.map(r => ({ item: petShardItem(r.petId), qty: r.qty })) : null;

  useEffect(() => {
    if (still) return;
    const t1 = window.setTimeout(() => setPhase('crack'), 900);
    const t2 = window.setTimeout(() => { setPhase('show'); petUiSfx('hatch_open'); }, 900 + 260 + count * 70);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [count, still]);

  const tap = () => {
    if (phase !== 'show') { setPhase('show'); petUiSfx('hatch_open'); return; }
    if (closing.current) return;
    closing.current = true;
    onClose();
  };

  const eggSize = count === 10 ? 52 : 120;
  return (
    <div className={`pet-reveal is-${phase}`} data-testid="pet-hatch-reveal" role="dialog" aria-label={pt('hatch.revealTitle')} onClick={tap}>
      <div className="pet-reveal-veil" />
      <div className="pet-reveal-body">
        <div className="pet-reveal-kicker">{pt('hatch.revealKicker', { count })}</div>
        <div className="title-brush brush-xl pet-reveal-title">{pt('hatch.revealTitle')}</div>
        {phase !== 'show' ? (
          <div className={`pet-reveal-eggs ${count === 10 ? 'is-ten' : ''}`}>
            {Array.from({ length: count }, (_, i) => (
              <span key={i} className="pet-reveal-egg" style={{ ['--i' as string]: i }}>
                <ItemIcon item={petData.hatch.egg} size={eggSize} detail={false} />
              </span>
            ))}
          </div>
        ) : (
          <>
            {perEgg && (
              <div className={`pet-reveal-items ${count === 1 ? 'is-one' : ''}`} data-testid="pet-hatch-eggs">
                {perEgg.map((r, i) => (
                  <div key={i} className="pet-reveal-item" style={{ ['--i' as string]: i }}>
                    <ItemIcon item={r.item} qty={r.qty} size={count === 1 ? 96 : 56} showQty />
                    <span>{ownerOf(r.item)}</span>
                  </div>
                ))}
                {bonus && bonus.qty > 0 && (
                  <div className="pet-reveal-item is-bonus" style={{ ['--i' as string]: perEgg.length }} data-testid="pet-hatch-bonus">
                    <span className="pet-reveal-bonus-tag">{pt('hatch.bonusLabel')}</span>
                    <ItemIcon item={petShardItem(bonus.petId)} qty={bonus.qty} size={56} showQty />
                    <span>{petDefs[bonus.petId]?.name ?? bonus.petId}</span>
                  </div>
                )}
              </div>
            )}
            {(!perEgg || count === 10) && (
              <div className="pet-reveal-total" data-testid="pet-hatch-items">
                {total.length === 0 && <p className="pet-note">{pt('hatch.revealEmpty')}</p>}
                {total.map((r, i) => (
                  <div key={r.item} className="pet-reveal-item is-sum" style={{ ['--i' as string]: i }}>
                    <ItemIcon item={r.item} qty={r.qty} size={40} showQty />
                    <span>{ownerOf(r.item)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        <div className="pet-reveal-hint">{phase === 'show' ? pt('hatch.revealClose') : pt('hatch.revealHint')}</div>
      </div>
    </div>
  );
}
