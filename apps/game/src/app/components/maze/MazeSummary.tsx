// Tóm tắt tuần Mê Cung, hộp hỏi lại Bỏ lượt, khung Quét Nhanh.
// Thưởng đã nhận trong lượt tính lại từ các ô đã qua (mazeNodeReward theo loại và tầng), chỉ để xem.
// data-testid: mz-summary, mz-summary-floors, mz-summary-reward, mz-abandon-ask, mz-abandon-yes, mz-sweep-box, mz-sweep-go.
import { mazeData, mazeDataFor, mazeFloor, mazeNodeReward } from '@nxt/data';
import type { Reward } from '@nxt/data';
import type { MazeRunStatus, MazeState } from '@nxt/core';
import { Button, Dialog, Modal, short } from '../kit';
import { ItemIcon } from '../ItemIcon';
import { RelicIcon } from './MazeTeam';
import { duration } from './view';
import { mt, relicName } from './text';

/** Thưởng của các ô đã qua trong lượt run (cộng theo vật phẩm). */
export function runReward(run: MazeState): Reward {
  const d = mazeDataFor(run.season);
  const seen = new Set(run.visited);
  const sum = new Map<string, number>();
  for (let f = 0; f <= Math.min(run.floor, d.floors - 1); f++) {
    for (const n of mazeFloor(run.seed, f, d).nodes) {
      if (!seen.has(n.id)) continue;
      for (const r of mazeNodeReward(n.kind, f, d)) sum.set(r.item, (sum.get(r.item) ?? 0) + r.qty);
    }
  }
  return [...sum].map(([item, qty]) => ({ item, qty })) as Reward;
}

function RewardRow({ reward }: { reward: Reward }) {
  if (reward.length === 0) return null;
  return (
    <div className="mz-reward" data-testid="mz-summary-reward">
      {reward.map(r => (
        <span key={r.item} className="mz-reward-cell"><ItemIcon item={r.item} qty={r.qty} size={34} /><span className="num">{short(r.qty)}</span></span>
      ))}
    </div>
  );
}

export function MazeSummary({ run, status, msLeft, onClose }: { run: MazeState; status: MazeRunStatus; msLeft: number; onClose: () => void }) {
  const line = status === 'swept' ? mt('summary_swept') : status === 'cleared' ? mt('summary_all') : status === 'lost' ? mt('summary_lost')
    : status === 'ended' ? mt('summary_abandoned') : mt('summary_part');
  return (
    <Modal onClose={onClose} testId="mz-summary">
      <Dialog title={mt('summary_title')} actions={<Button tone="ngoc" className="flex-1" onClick={onClose}>{mt('close')}</Button>}>
        <div className="text-center">
          <div className="font-brush text-[22px]" data-testid="mz-summary-floors">{mt('summary_cleared', { n: run.cleared, max: mazeDataFor(run.season).floors })}</div>
          <p className="mt-0.5 text-[12.5px] font-bold text-inkmuted">{line}</p>
        </div>
        {status !== 'swept' && <RewardRow reward={runReward(run)} />}
        {run.relics.length > 0 && <>
          <div className="mz-sec">{mt('summary_relics')}</div>
          <div className="flex flex-wrap justify-center gap-1.5">
            {run.relics.map(id => <span key={id} title={relicName(id)}><RelicIcon id={id} size={30} /></span>)}
          </div>
        </>}
        <p className="mt-2 text-center text-[11.5px] font-bold text-inkmuted">{mt('summary_next', { time: duration(msLeft) })}</p>
      </Dialog>
    </Modal>
  );
}

export function AbandonAsk({ busy, onYes, onNo }: { busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <Modal onClose={onNo} testId="mz-abandon-ask">
      <Dialog title={mt('abandon_title')} actions={<>
        <Button className="flex-1" sfx="back" onClick={onNo}>{mt('abandon_no')}</Button>
        <Button tone="son" className="gb-plain flex-1" disabled={busy} onClick={onYes} data-testid="mz-abandon-yes">{mt('abandon_yes')}</Button>
      </>}>
        <p className="text-center text-[13.5px] font-bold">{mt('abandon_line')}</p>
      </Dialog>
    </Modal>
  );
}

/** Khung Quét Nhanh ở đầu bản đồ khi quét được (tuần trước qua hết, tuần này chưa đi ô nào): thưởng xem trước và nút quét. */
export function SweepBox({ best, reward, busy, onSweep, lock = '' }: { best: number; reward: Reward; busy: boolean; onSweep: () => void; lock?: string }) {
  return (
    <div className="mz-sweep" data-testid="mz-sweep-box">
      <span className="min-w-0 flex-1">
        <span className="block text-[11.5px] font-bold leading-tight">{mt('sweep_hint', { n: best, pct: Math.round(mazeData.sweep.rate * 100) })}</span>
        <span className="mt-0.5 flex flex-wrap gap-1.5">
          {reward.map(r => <span key={r.item} className="mz-sweep-cell"><ItemIcon item={r.item} qty={r.qty} size={22} detail={false} /><span className="num">{short(r.qty)}</span></span>)}
        </span>
      </span>
      {/* Quét Nhanh mở theo VIP (sweep.json), khóa thì nút ghi rõ cấp mở. */}
      <Button tone="gold" size="sm" disabled={busy || !!lock} onClick={onSweep} data-testid="mz-sweep-go">{lock || mt('sweep')}</Button>
    </div>
  );
}
