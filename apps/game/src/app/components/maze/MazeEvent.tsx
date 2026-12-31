// Ô Sự Kiện Chữ: bảng tình huống với hệ quả từng lựa chọn (mazeView.choices) và bảng kết quả sau khi server quay.
// data-testid: mz-event, mz-event-<i>, mz-event-go, mz-event-err, mz-result, mz-result-line, mz-result-ok.
import { useState } from 'react';
import type { MazeChoiceView } from '@nxt/core';
import { mazeData, mazeEventById, mazeEventFxLine, mazeText } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { Button, Dialog, Modal, short } from '../kit';
import { ItemIcon } from '../ItemIcon';
import { NodeIcon } from './NodeIcon';
import { RelicFace } from './MazeTeam';
import { mt, relicName } from './text';

export function MazeEvent({ id, choices, coins, busy, err, onAnswer, onClose }: {
  id: string; choices: MazeChoiceView[]; coins: number; busy: boolean; err: string | null; onAnswer: (choice: number) => void; onClose: () => void;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const tx = mazeText.events[id];
  if (!tx) return null;
  return (
    <Modal onClose={onClose} testId="mz-event">
      <Dialog title={tx.name} actions={(
        <Button tone="ngoc" className="flex-1" disabled={busy || sel === null} onClick={() => sel !== null && onAnswer(sel)} data-testid="mz-event-go">{mt('event_go')}</Button>
      )}>
        <div className="mz-offer-body">
          <div className="mb-2 flex items-center gap-2.5">
            <NodeIcon kind="event" size={46} />
            <p className="min-w-0 flex-1 text-[13px] font-bold leading-snug">{tx.desc}</p>
          </div>
          <div className="flex flex-col gap-1.5" role="radiogroup" aria-label={tx.name}>
            {choices.map((c, i) => (
              <button key={i} type="button" role="radio" aria-checked={sel === i} disabled={!!c.lock || busy} onClick={() => setSel(i)} data-testid={`mz-event-${i}`}
                className={`mz-pick mz-choice ${sel === i ? 'is-on' : ''} ${c.lock ? 'is-lock' : ''}`}>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-extrabold leading-tight">{tx.choices[i]?.label}</span>
                  {c.lines.map((l, k) => <span key={k} className="mz-choice-line">{l}</span>)}
                  {c.lock && <span className="mz-choice-lock">{c.lock}</span>}
                </span>
                {c.cost > 0 && (
                  <span className="mz-choice-cost" aria-label={mt('event_cost', { n: c.cost })}>
                    <ItemIcon item={mazeData.currency} size={18} detail={false} /><span className="num">{c.cost}</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          {choices.some(c => c.cost > 0) && <p className="mt-1.5 text-center text-[11.5px] font-bold text-inkmuted">{mt('event_have', { n: short(coins) })}</p>}
          {err && <div className="mz-err mt-1.5" data-testid="mz-event-err">{err}</div>}
        </div>
      </Dialog>
    </Modal>
  );
}

export interface EventResult { event: string; choice: number; outcome: number; relic?: string; lost?: string; full?: boolean; gold: number; reward: Reward }

export function MazeEventResult({ r, onClose }: { r: EventResult; onClose: () => void }) {
  const tx = mazeText.events[r.event];
  const fx = mazeEventById[r.event]?.choices[r.choice]?.outcomes[r.outcome]?.fx;
  if (!tx || !fx) return null;
  return (
    <Modal onClose={onClose} testId="mz-result">
      <Dialog title={tx.choices[r.choice]?.label} actions={<Button tone="ngoc" className="flex-1" onClick={onClose} data-testid="mz-result-ok">{mt('leave')}</Button>}>
        <p className="text-center text-[14px] font-bold leading-snug" data-testid="mz-result-line">{tx.choices[r.choice]?.results[r.outcome]}</p>
        <p className="mt-1.5 text-center text-[12.5px] font-extrabold text-ngoc-deep">{mazeEventFxLine(fx, r.gold)}</p>
        {r.lost && <p className="mt-1 text-center text-[12px] font-bold text-inkmuted">{mt('event_lost', { name: relicName(r.lost) })}</p>}
        {r.relic && <div className="mz-pick mt-2"><RelicFace id={r.relic} size={44} /></div>}
        {r.full && <p className="mt-1 text-center text-[12px] font-bold text-inkmuted">{mt('event_full')}</p>}
        {r.reward.length > 0 && (
          <div className="mz-reward">
            {r.reward.map(x => (
              <span key={x.item} className="mz-reward-cell"><ItemIcon item={x.item} qty={x.qty} size={34} /><span className="num">{short(x.qty)}</span></span>
            ))}
          </div>
        )}
      </Dialog>
    </Modal>
  );
}
