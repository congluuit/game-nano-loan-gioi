// Tab Dự đoán của Giải Đỉnh Cao: khung xu (số đang có, luật phát mỗi ngày và trần, gấp đôi khi trúng),
// danh sách trận còn nhận (MatchCard có nút Dự đoán; trận của chính mình không đoán được nên không vào danh sách), Xem thêm khi dài; Dự đoán của tôi (thẻ
// trận kèm dòng đã đặt, chờ, trúng nhận, trật mất). PredictSheet: hộp chọn bên (ô đang chọn Ngọc Bài, ô khác Mộc Bài), số xu
// (bậc từ min tới max), nút Đặt gửi summit_predict (net/summit.ts predictSummit).
// data-testid: sm-predict, sm-coins, sm-open, sm-open-more, sm-mine, sm-sheet, sm-pick-<0|1>, sm-amount-<n>, sm-send.
import { useState } from 'react';
import type { SummitBracket, SummitMatch, SummitPrediction } from '@nxt/core';
import { summitData } from '@nxt/data';
import { Dialog, JadeButton, Modal, StoneButton } from '../ui';
import { openForPredict } from '../../../net/summit';
import { MatchCard, mineMatch, pairNo } from './MatchCard';
import { PredictCoin } from './art';
import { clock, smt } from './text';

const PAGE = 8;

/** Bậc số xu đặt: min, vài mốc tròn, max (lọc trùng, không quá số đang có trừ khi chưa đủ min). */
export function amountSteps(min = summitData.predict.min, max = summitData.predict.max): number[] {
  const mid = [20, 50].filter(x => x > min && x < max);
  return [...new Set([min, ...mid, max])];
}

export function CoinBox({ coins }: { coins: number }) {
  const p = summitData.predict;
  return (
    <div className="sm-coinbox" data-testid="sm-coins" data-coins={coins}>
      <PredictCoin size={34} />
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-extrabold text-muted">{smt('coins')}</div>
        <b className="num font-brush text-[22px] leading-none text-gold">{coins}</b>
      </div>
      <div className="sm-coinbox-hint">{smt('coins_hint', { daily: p.daily, cap: p.cap, payout: p.payout })}</div>
    </div>
  );
}

export function PredictPanel({ bracket: b, predictions, myId, now, coins, onPredict, onReplay }: {
  bracket: SummitBracket; predictions: SummitPrediction[] | null; myId: string; now: number; coins: number;
  onPredict: (m: SummitMatch) => void; onReplay: (m: SummitMatch) => void;
}) {
  const [more, setMore] = useState(false);
  const placed = new Map((predictions ?? []).map(p => [p.matchId, p]));
  const open = b.matches.filter(m => openForPredict(m, now) && !placed.has(m.id) && !mineMatch(m, b, myId)).sort((x, y) => x.at - y.at);
  const shown = more ? open : open.slice(0, PAGE);
  const byId = new Map(b.matches.map(m => [m.id, m]));
  return (
    <div data-testid="sm-predict">
      <CoinBox coins={coins} />
      <div className="sm-sub font-brush">{smt('predict.title')}</div>
      <div className="flex flex-col gap-2" data-testid="sm-open">
        {shown.length === 0 && <div className="sm-empty">{smt('predict.empty')}</div>}
        {shown.map(m => (
          <MatchCard key={m.id} match={m} bracket={b} myId={myId} now={now} onPredict={onPredict} compact />
        ))}
        {!more && open.length > PAGE && (
          <StoneButton size="sm" className="self-center" onClick={() => setMore(true)} data-testid="sm-open-more">{smt('predict.more', { n: open.length - PAGE })}</StoneButton>
        )}
      </div>
      <div className="sm-sub font-brush">{smt('predict.mine')}</div>
      <div className="flex flex-col gap-2" data-testid="sm-mine">
        {predictions === null && <div className="sm-empty">{smt('loading')}</div>}
        {predictions?.length === 0 && <div className="sm-empty">{smt('predict.mine_empty')}</div>}
        {predictions?.map(p => {
          const m = byId.get(p.matchId);
          return m
            ? <MatchCard key={p.matchId} match={m} bracket={b} myId={myId} now={now} prediction={p} onReplay={onReplay} compact />
            : <div key={p.matchId} className="sm-mypick is-pending">{pairNo(p.matchId) ? `${smt('match.pair', { n: pairNo(p.matchId)! })}: ` : ''}{smt('predict.bet', { n: p.amount, name: p.pick === 0 ? 'A' : 'B' })}</div>;
        })}
      </div>
    </div>
  );
}

export function PredictSheet({ match: m, bracket: b, coins, busy, onSend, onClose }: {
  match: SummitMatch; bracket: SummitBracket; coins: number; busy: boolean;
  onSend: (pick: 0 | 1, amount: number) => void; onClose: () => void;
}) {
  const steps = amountSteps();
  const [pick, setPick] = useState<0 | 1 | null>(null);
  const [amount, setAmount] = useState(() => steps.filter(s => s <= coins).pop() ?? steps[0]!);
  const A = b.entrants[m.a], B = b.entrants[m.b];
  const short = coins < summitData.predict.min;
  const win = amount * summitData.predict.payout;
  return (
    <Modal onClose={onClose} testId="sm-sheet">
      <Dialog title={smt('predict.pick')} actions={
        <>
          <StoneButton className="flex-1" onClick={onClose}>{smt('predict.cancel')}</StoneButton>
          <JadeButton className="flex-1" disabled={busy || short || pick === null || amount > coins} onClick={() => pick !== null && onSend(pick, amount)} data-testid="sm-send">
            {smt('predict.send')}
          </JadeButton>
        </>
      }>
        <div className="sm-sheet-when">{smt('predict.until', { time: clock(m.predictUntil) })}</div>
        <div className="sm-pick-row">
          {([0, 1] as const).map(side => {
            const e = side === 0 ? A : B;
            const Btn = pick === side ? JadeButton : StoneButton;
            return <Btn key={side} size="sm" className="flex-1" onClick={() => setPick(side)} data-testid={`sm-pick-${side}`}>{e?.name ?? '?'}</Btn>;
          })}
        </div>
        <div className="sm-amount-row">
          {steps.map(s => {
            const Btn = amount === s ? JadeButton : StoneButton;
            return <Btn key={s} size="sm" disabled={s > coins} onClick={() => setAmount(s)} data-testid={`sm-amount-${s}`}>{s}</Btn>;
          })}
        </div>
        <div className="sm-sheet-line">
          <PredictCoin size={16} />
          {short ? smt('predict.no_coins') : pick === null ? smt('predict.need_pick') : smt('predict.win_line', { n: amount, win })}
        </div>
      </Dialog>
    </Modal>
  );
}
