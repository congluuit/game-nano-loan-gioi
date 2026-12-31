// Lối vào Giải Đỉnh Cao ở màn Đấu trường: dải đá có cúp, tên giải, giai đoạn và đồng hồ theo lịch của
// @nxt/data (summitAt, không gọi mạng), nút Đi đến (Ngọc Bài). Chưa mở (dưới ải mở tính năng) thì nút xám kèm ải cần qua.
// data-testid: summit-entry, summit-entry-go.
import { useEffect, useState } from 'react';
import { defaultContent, isUnlocked, unlockStage } from '@nxt/core';
import { summitAt } from '@nxt/data';
import { gameNow, useGame } from '../../store';
import { JadeButton } from '../ui';
import { Trophy } from './art';
import { countdown, phaseName, smt } from './text';
import '../../screens/summit.css';

export function SummitEntry({ onOpen }: { onOpen: () => void }) {
  const unlocked = useGame(s => isUnlocked('summit', s.state, defaultContent()));
  const [now, setNow] = useState(gameNow);
  useEffect(() => {
    const t = window.setInterval(() => setNow(gameNow()), 30000);
    return () => clearInterval(t);
  }, []);
  const at = summitAt(now);
  return (
    <div className={`sm-entry ${unlocked ? '' : 'is-locked'}`} data-testid="summit-entry" data-phase={at.phase}>
      <Trophy size={46} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="font-brush text-[17px] text-cream">{smt('title')}</div>
        <div className="text-[11px] font-bold text-muted">
          {unlocked
            ? <>{phaseName(at.phase)}. {smt(`next.${at.phase}`, { time: countdown(at.nextAt, now) })}</>
            : smt('entry_locked', { stage: unlockStage('summit', defaultContent()) })}
        </div>
      </div>
      <JadeButton size="sm" disabled={!unlocked} onClick={onOpen} data-testid="summit-entry-go">{smt('entry')}</JadeButton>
    </div>
  );
}
