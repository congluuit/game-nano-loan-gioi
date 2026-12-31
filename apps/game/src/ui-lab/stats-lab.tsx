// Trang thử bảng chỉ số trận (nút Chi tiết ở màn kết quả, BattleStats.tsx): đánh một trận sim thật rồi mở thẳng bảng, không cần
// chơi qua màn. ?seed= đổi trận, ?team=<id,id,...> đổi đội ta (mặc định đội có khống chế, khiên, buff), ?stage= đổi ải địch,
// ?tab=sup|cc mở thẳng tab Hỗ trợ, Khống chế (bấm nút tab).
import { useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { simulateBattle } from '@nxt/sim';
import { content, stageDef } from '@nxt/data';
import { battleStatsOf } from '../battle/stats';
import { BattleStats } from '../app/components/BattleStats';
import '../app/styles.css';

const q = new URLSearchParams(location.search);
const CELLS = [0, 1, 2, 4, 7];
const TEAM = (q.get('team') ?? 'quan_vu,dieu_thuyen,gia_cat_luong,tho_dia,bach_cot_tinh').split(',');

function Lab() {
  const stats = useMemo(() => {
    const left = TEAM.map((heroId, i) => ({ heroId, cell: CELLS[i]!, level: 50 }));
    const log = simulateBattle({ seed: Number(q.get('seed') ?? 7), left: { units: left }, right: stageDef(Number(q.get('stage') ?? 30)).team }, content);
    return { log, st: battleStatsOf(log) };
  }, []);
  useEffect(() => {
    const tab = q.get('tab');
    if (tab) document.querySelector<HTMLButtonElement>(`[data-testid="stats-tab-${tab}"]`)?.click();
  }, []);
  return (
    <div style={{ position: 'relative', height: '100vh' }}>
      <BattleStats stats={stats.st} ally={{ name: 'Đội thử', power: 123456 }} foe={{ name: `Ải ${q.get('stage') ?? 30}` }}
        verdict={stats.log.winner === 0 ? ['win', 'lose'] : ['lose', 'win']} onClose={() => undefined} onReplay={() => undefined} />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Lab />);
