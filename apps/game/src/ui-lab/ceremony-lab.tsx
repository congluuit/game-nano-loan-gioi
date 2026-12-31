// Trang thử khuôn màn lễ (ưu tiên 5): http://localhost:5280/src/ui-lab/ceremony.html
// Bấm từng nút để chiếu: lên sao, thức tỉnh, siêu việt, đột phá (HeroCeremony), lên hạng (RankUpFx), lên tầng thường và
// mốc (TowerFloorFx), cường hóa mốc (EnhanceFx big). ?show=<khóa> mở thẳng một màn (để chụp), ?reduced=1 bật giảm chuyển động,
// ?hold=1 bỏ mọi hẹn giờ từ 1,8 giây trở lên (tự đóng) để chụp cảnh cuối của màn tự đóng.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Stats } from '@nxt/sim';
import { HeroCeremony } from '../app/components/HeroCeremony';
import { RankUpFx } from '../app/components/RankUpFx';
import { TowerFloorFx } from '../app/components/TowerFx';
import { EnhanceFx } from '../app/components/EnhanceFx';
import { Button } from '../app/components/ui';
import '../app/styles.css';

if (new URLSearchParams(location.search).get('hold') === '1') {
  const st = window.setTimeout.bind(window);
  window.setTimeout = ((fn: TimerHandler, ms?: number, ...a: unknown[]) => ((ms ?? 0) >= 1800 ? 0 : st(fn, ms, ...a))) as typeof window.setTimeout;
}

// Giảm chuyển động như settings.reduceMotion của game: cờ trên gốc (màn lễ mount="screen" dựng vào body, ngoài khung lab).
if (new URLSearchParams(location.search).get('reduced') === '1') document.documentElement.setAttribute('data-reduce-motion', '');

const HERO = 'gia_cat_luong';
const S0: Stats = { hp: 87683, atk: 4058, def: 7033, spd: 102, crit: 0.12, dodge: 0.05, rageGain: 1 };
const S1: Stats = { hp: 91938, atk: 4181, def: 7051, spd: 104.5, crit: 0.13, dodge: 0.05, rageGain: 1.05 };

const SHOWS: Record<string, { label: string; render: (done: () => void) => ReactNode }> = {
  star: { label: 'Lên sao', render: d => <HeroCeremony kind="star" heroId={HERO} before={S0} after={S1} star={{ from: 3, to: 4, max: 5 }} cap={{ from: 300, to: 350 }} skills={[{ slot: 'ultimate', fromLv: 3, toLv: 4 }]} onDone={d} /> },
  awaken: { label: 'Thức tỉnh', render: d => <HeroCeremony kind="awaken" heroId={HERO} before={S0} after={S1} star={{ from: 5, to: 5, max: 5 }} skills={[{ slot: 'passive', fromLv: 1, toLv: 2 }]} onDone={d} /> },
  transcend: { label: 'Siêu Việt', render: d => <HeroCeremony kind="transcend" heroId={HERO} before={S0} after={S1} tier={{ from: 1, to: 2 }} skills={[{ slot: 'ultimate', note: 'Mở chiêu Siêu Việt' }]} onDone={d} /> },
  break: { label: 'Đột phá', render: d => <HeroCeremony kind="break" heroId={HERO} before={S0} after={S1} cap={{ from: 80, to: 100 }} onDone={d} /> },
  rank: { label: 'Lên hạng', render: d => <RankUpFx from="vang" to="bachkim" onDone={d} /> },
  floor: { label: 'Lên tầng', render: d => <TowerFloorFx floor={13} milestone={false} onDone={d} /> },
  milestone: { label: 'Tầng mốc', render: d => <TowerFloorFx floor={10} milestone onDone={d} /> },
  enhance: { label: 'Cường hóa mốc', render: d => (
    <EnhanceFx plus={10} big name="Quạt Lông Vũ" onDone={d}
      stats={[{ label: 'Công', from: '1.240', to: '1.488', delta: '+248' }, { label: 'Chí mạng', from: '4,0%', to: '5,0%', delta: '+1,0%' }]} />
  ) }
};

function Lab() {
  const q = new URLSearchParams(location.search);
  const [show, setShow] = useState<{ k: string; n: number } | null>(q.get('show') ? { k: q.get('show')!, n: 0 } : null);
  const [log, setLog] = useState('');
  return (
    <div className="night-bg h-full w-full">
      <div className="relative mx-auto h-full w-full max-w-[480px] overflow-hidden">
        <div className="p-4">
          <h1 className="title-brush text-[28px]">Màn lễ</h1>
          <p className="mb-3 text-[12px] text-muted">Khuôn Ceremony chung. Chạm trong lúc chiếu để nhảy tới cảnh cuối, chạm nữa để đóng.</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(SHOWS).map(([k, v]) => (
              <Button key={k} tone="ngoc" onClick={() => setShow({ k, n: (show?.n ?? 0) + 1 })}>{v.label}</Button>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-muted" data-testid="lab-log">{log}</p>
        </div>
        {show && SHOWS[show.k] && <div key={show.n}>{SHOWS[show.k]!.render(() => { setLog(`onDone ${show.k} lúc ${Math.round(performance.now())} ms`); setShow(null); })}</div>}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Lab />);
