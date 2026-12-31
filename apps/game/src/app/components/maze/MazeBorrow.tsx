// Mượn tướng bạn cho một trận Mê Cung. Cùng nguồn với BorrowSheet (loadHelpers: GET
// /v1/friends/helpers, offline là bạn giả mock:) nhưng vào trận bằng start_battle { mode: 'maze', node, borrow }. Lưới ô là đội
// Mê Cung (đội chiến dịch); ô có tướng thì tướng mượn thay chỗ trong trận đó.
// data-testid: mz-borrow, mz-borrow-offer-<ownerId>-<heroId>, mz-borrow-cell-<n>, mz-borrow-go.
import { useEffect, useMemo, useState } from 'react';
import { content, friendsData } from '@nxt/data';
import type { BorrowOffer } from '@nxt/data';
import { freeBorrowFrom } from '@nxt/core';
import type { Slot } from '@nxt/core';
import { gameNow, selState, useGame } from '../../store';
import { borrowLeft, loadHelpers } from '../../../net/friends';
import { Button, Dialog, Modal, short } from '../kit';
import { FitText } from '../FitText';
import { Portrait } from '../Portrait';
import { startMazeBattle } from './battle';
import { rt } from '../friends/ReferralBind';
import { mt } from './text';
import '../../screens/friends.css';

export function MazeBorrow({ node, lineup, onClose, onStart }: { node: string; lineup: readonly Slot[]; onClose: () => void; onStart?: () => void }) {
  const state = useGame(selState);
  const left = borrowLeft(state);
  const [offers, setOffers] = useState<BorrowOffer[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState<BorrowOffer | null>(null);
  const firstFree = useMemo(() => {
    const used = new Set(lineup.map(s => s.cell));
    for (const c of [3, 4, 5, 6, 7, 8, 0, 1, 2]) if (!used.has(c)) return c;
    return lineup[lineup.length - 1]?.cell ?? 4;
  }, [lineup]);
  const [cell, setCell] = useState(firstFree);

  useEffect(() => {
    let live = true;
    void loadHelpers().then(r => { if (!live) return; if (r.ok) setOffers(r.data); else setErr(r.error); });
    return () => { live = false; };
  }, []);

  const isFree = (o: BorrowOffer) => freeBorrowFrom(state, o.ownerId, gameNow());
  const go = () => {
    if (!pick) return;
    onStart?.();
    const e = startMazeBattle(node, { ownerId: pick.ownerId, heroId: pick.helper.heroId, cell });
    if (e) setErr(e); else onClose();
  };

  return (
    <Modal onClose={onClose} testId="mz-borrow">
      <Dialog title={mt('borrow')}
        actions={<>
          <Button className="flex-1" sfx="back" onClick={onClose}>{mt('close')}</Button>
          <Button tone="son" className="flex-1" disabled={!pick || (left === 0 && !isFree(pick))} onClick={go} data-testid="mz-borrow-go">{mt('fight')}</Button>
        </>}>
        <div className="text-center text-[12px] font-bold"><span className="num">{left}/{friendsData.borrow.perDay}</span></div>
        <div className="fr-offer-list mt-1.5">
          {!offers && !err && <div className="fr-empty">{mt('waiting')}</div>}
          {offers?.map(o => {
            const on = pick?.ownerId === o.ownerId && pick.helper.heroId === o.helper.heroId;
            return (
              <button key={`${o.ownerId}-${o.helper.heroId}`} type="button" className={`fr-offer ${on ? 'is-on' : ''}`} onClick={() => { setPick(o); setErr(null); }}
                data-testid={`mz-borrow-offer-${o.ownerId}-${o.helper.heroId}`}>
                <Portrait heroId={o.helper.heroId} className="w-10 rounded-lg border-2" />
                <span className="min-w-0 flex-1 text-left">
                  <FitText className="text-[13px] font-extrabold leading-tight">{content.heroes[o.helper.heroId]?.name ?? o.helper.heroId}</FitText>
                  <span className="block text-[10.5px] font-bold text-inkmuted">Cấp {o.helper.level}, {o.helper.star} sao, {o.ownerName}</span>
                  {isFree(o) && <span className="block text-[11px] font-extrabold text-ngoc-deep">{rt('borrow_free')}</span>}
                </span>
                <span className="num shrink-0 text-[12px] font-extrabold text-gold-deep">{short(o.helper.power)}</span>
              </button>
            );
          })}
        </div>
        {pick && (
          <div className="fr-grid fr-grid-sm mt-2">
            {Array.from({ length: 9 }, (_, c) => {
              const s = lineup.find(x => x.cell === c);
              const on = c === cell;
              return (
                <button key={c} type="button" className={`fr-cell ${s ? 'is-filled' : ''} ${on ? 'is-on' : ''}`} onClick={() => setCell(c)} data-testid={`mz-borrow-cell-${c}`}>
                  {on ? <Portrait heroId={pick.helper.heroId} className="w-full rounded-lg border-2" />
                    : s && content.heroes[s.heroId] ? <Portrait heroId={s.heroId} className="w-full rounded-lg border-2 opacity-70" /> : null}
                </button>
              );
            })}
          </div>
        )}
        {err && <div className="mz-err mt-1.5">{err}</div>}
      </Dialog>
    </Modal>
  );
}
