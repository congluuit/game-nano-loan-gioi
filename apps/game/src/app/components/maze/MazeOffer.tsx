// Bảng chọn ở ô Mê Cung: di vật 1 trong 3 (thẻ lật RelicFlipCard của art-maze, có Bỏ qua), trại lính đánh
// thuê (1 trong 3 tướng thuê, có Bỏ qua), thương nhân (bình thuốc, di vật, lính thuê; giá xu Mê Cung theo offer.prices, thiếu xu thì
// mờ; mua nhiều món được, Đi tiếp để rời). Chọn gửi maze_pick { index }, bỏ qua hay rời gửi maze_pick { index: -1 }. Lỗi hiện dưới bảng.
// data-testid: mz-offer (data-kind trên thân), mz-offer-<i>, mz-offer-buy-<i>, mz-offer-go, mz-offer-skip, mz-offer-err.
import { useState } from 'react';
import type { MazeView } from '@nxt/core';
import { content, mazeData, ROLE_NAMES } from '@nxt/data';
import { Button, Dialog, Modal, short } from '../kit';
import { FitText } from '../FitText';
import { Portrait } from '../Portrait';
import { ItemIcon } from '../ItemIcon';
import { RARITY_COLOR } from '../../rarity';
import { RelicFlipCard } from './fx';
import { lineOf, mt } from './text';
import { RelicFace, RelicIcon, relicRarity } from './MazeTeam';
import { merchantGood, merchantHealPct } from './goods';
import { NodeIcon } from './NodeIcon';

type Offer = NonNullable<MazeView['offer']>;

function HeroLine({ heroId }: { heroId: string }) {
  const h = content.heroes[heroId];
  return (
    <span className="mz-relic-face">
      <Portrait heroId={heroId} className="w-12 rounded-lg border-2" />
      <span className="min-w-0 flex-1 text-left">
        <FitText className="text-[14px] font-extrabold leading-tight">{h?.name ?? heroId}</FitText>
        <span className="mz-pick-desc">
          {h ? <><b style={{ color: RARITY_COLOR[h.rarity] }}>{h.rarity.toUpperCase()}</b>, {ROLE_NAMES[h.role] ?? h.role}, {content.factions[h.faction]?.name ?? h.faction}</> : null}
        </span>
      </span>
    </span>
  );
}

export function MazeOffer({ offer, coins, busy, err, seed, onPick, onClose }: {
  offer: Offer; coins: number; busy: boolean; err: string | null; seed: number; onPick: (index: number) => void; onClose: () => void;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const title = offer.kind === 'relic' ? mt('relic_title') : offer.kind === 'camp' ? mt('camp_title') : mt('merchant_title');
  const hint = lineOf(offer.kind === 'relic' ? 'relicPick' : offer.kind === 'camp' ? 'camp' : 'merchant', seed);

  const body = offer.kind === 'relic' ? (
    <div className="flex flex-col gap-2">
      {offer.ids.map((id, i) => (
        <RelicFlipCard key={id} index={i} count={offer.ids.length} rarity={relicRarity(id)} selected={sel === i} onClick={() => setSel(i)}>
          <span className="mz-flip-face" data-testid={`mz-offer-${i}`}><RelicFace id={id} size={44} /></span>
        </RelicFlipCard>
      ))}
    </div>
  ) : offer.kind === 'camp' ? (
    <div className="flex flex-col gap-1.5">
      {offer.ids.map((id, i) => (
        <button key={id} type="button" className={`mz-pick ${sel === i ? 'is-on' : ''}`} onClick={() => setSel(i)} data-testid={`mz-offer-${i}`}>
          <HeroLine heroId={id} />
        </button>
      ))}
    </div>
  ) : (
    <div className="flex flex-col gap-1.5">
      {offer.ids.map((id, i) => {
        const g = merchantGood(id);
        const price = offer.prices?.[i] ?? 0;
        const lack = coins < price;
        return (
          <div key={id} className={`mz-pick ${lack ? 'is-lack' : ''}`} data-testid={`mz-offer-${i}`}>
            {g.kind === 'relic' && g.relic ? <RelicFace id={g.relic} size={40} compact />
              : g.kind === 'merc' && g.hero ? <HeroLine heroId={g.hero} />
              : (
                <span className="mz-relic-face">
                  <NodeIcon kind="spring" size={40} />
                  <span className="min-w-0 flex-1 text-left">
                    <FitText className="text-[14px] font-extrabold leading-tight">{g.name}</FitText>
                    <span className="mz-pick-desc">{mt('merchant_heal_desc', { pct: merchantHealPct() })}</span>
                  </span>
                </span>
              )}
            <Button tone="gold" size="sm" className="shrink-0" disabled={busy || lack} onClick={() => onPick(i)} data-testid={`mz-offer-buy-${i}`}>
              <span className="flex flex-col items-center leading-none">
                <span className="flex items-center gap-1"><ItemIcon item={mazeData.currency} size={16} detail={false} /><span className="num">{short(price)}</span></span>
                <span className="mt-0.5 text-[10px]">{lack ? mt('merchant_lack') : mt('merchant_buy')}</span>
              </span>
            </Button>
          </div>
        );
      })}
    </div>
  );

  return (
    <Modal onClose={onClose} testId="mz-offer">
      <Dialog title={title} actions={offer.kind === 'merchant' ? (
        <Button tone="ngoc" className="flex-1" disabled={busy} onClick={() => onPick(-1)} data-testid="mz-offer-skip">{mt('leave')}</Button>
      ) : (<>
        <Button className="flex-1" sfx="back" disabled={busy} onClick={() => onPick(-1)} data-testid="mz-offer-skip">{mt('skip')}</Button>
        <Button tone="ngoc" className="flex-1" disabled={busy || sel === null} onClick={() => sel !== null && onPick(sel)} data-testid="mz-offer-go">{mt('pick')}</Button>
      </>)}>
        <div data-kind={offer.kind} className="mz-offer-body">
          {hint && <p className="mb-1.5 text-center text-[12px] font-bold text-inkmuted">{hint}</p>}
          {offer.kind === 'merchant' && (
            <div className="mb-1.5 flex items-center justify-center gap-1 text-[12.5px] font-extrabold">
              <ItemIcon item={mazeData.currency} size={18} detail={false} /><span className="num">{short(coins)}</span>
            </div>
          )}
          {body}
          {err && <div className="mz-err mt-1.5" data-testid="mz-offer-err">{err}</div>}
        </div>
      </Dialog>
    </Modal>
  );
}

export { RelicIcon };
