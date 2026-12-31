// Trang thử hiệu ứng lên tầng ở Tháp Thiên Thư: http://localhost:5190/src/vfx-lab/tower.html
// Nền giả màn Tháp (cột tầng), bấm Tầng thường hoặc Tầng mốc để chiếu TowerFloorFx phủ toàn khung như trong game,
// chọn tháp (màu theo phe), bật tắt giảm chuyển động, Tự lặp để xem liên tục. Chạm vào hiệu ứng để bỏ qua.
// window.__tfx cho script soát: play(tầng, mốc, tháp), freeze(tầng, mốc, tháp, ms) dừng hình để chụp, stats (số lần onDone, thời gian chiếu lần cuối, số lớp phủ đang có).
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { content } from '@nxt/data';
import { TowerFloorFx, TOWER_FX_MS, preloadTowerFx } from '../app/components/TowerFx';
import '../app/styles.css';

interface Fx { key: number; floor: number; milestone: boolean; tower: string; at: number }

const TOWERS = ['main', ...Object.keys(content.factions)];
const towerName = (t: string) => (t === 'main' ? 'Thiên Thư' : content.factions[t]?.name ?? t);

let doneCount = 0;
let lastMs = 0;

function Btn({ children, onClick, on, tone = 'dark', ...rest }: { children: ReactNode; onClick?: () => void; on?: boolean; tone?: string } & Record<string, unknown>) {
  return (
    <button data-sfx="none" className={`btn-${on ? 'gold' : tone} px-3 py-1.5 text-sm rounded-xl`} onClick={onClick} {...rest}>{children}</button>
  );
}

/** Cột tầng giả để nhìn hiệu ứng trên nền gần giống màn Tháp. */
function FakeTower({ floor }: { floor: number }) {
  const rows = Array.from({ length: 7 }, (_, i) => floor + 3 - i);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, paddingTop: 70 }}>
      {rows.map(f => (
        <div key={f} className="font-display" style={{
          width: f === floor ? 220 : 180, padding: '10px 0', textAlign: 'center', borderRadius: 14, fontSize: f === floor ? 22 : 16,
          border: '3px solid #05040d', color: f <= floor ? '#ffcf3f' : '#9a97c9',
          background: f === floor ? 'linear-gradient(180deg, #3a2f8a, #1d1850)' : 'linear-gradient(180deg, #24205a, #15123a)',
          boxShadow: f === floor ? '0 0 16px #ffcf3f88, 0 4px 0 #05040d' : '0 4px 0 #05040d', opacity: f <= 0 ? 0 : 1
        }}>Tầng {f}{f % 10 === 0 ? ', mốc' : ''}</div>
      ))}
    </div>
  );
}

function Lab() {
  const [floor, setFloor] = useState(7);
  const [tower, setTower] = useState('main');
  const [reduced, setReduced] = useState(false);
  const [loop, setLoop] = useState(false);
  const [fx, setFx] = useState<Fx | null>(null);
  const [stats, setStats] = useState({ done: 0, ms: 0, live: 0 });
  const keyRef = useRef(0);
  const loopRef = useRef(loop);
  loopRef.current = loop;

  const play = (f: number, milestone = f % 10 === 0, t = tower) => {
    setFloor(f);
    setFx({ key: ++keyRef.current, floor: f, milestone, tower: t, at: performance.now() });
  };
  const next = () => play(floor + 1);
  const mile = () => play(Math.ceil((floor + 1) / 10) * 10, true);

  const onDone = () => {
    doneCount++;
    lastMs = fx ? Math.round(performance.now() - fx.at) : 0;
    const was = fx;
    setFx(null);
    if (loopRef.current && was) window.setTimeout(() => play(was.floor + 1, undefined, was.tower), 500);
  };

  useEffect(() => { preloadTowerFx(); }, []);
  useEffect(() => {
    const id = window.setInterval(() => {
      const live = document.querySelectorAll('.tfx').length;
      setStats(s => (s.done === doneCount && s.ms === lastMs && s.live === live ? s : { done: doneCount, ms: lastMs, live }));
    }, 100);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    Object.assign(window, {
      __tfx: {
        play: (f: number, m?: boolean, t?: string) => play(f, m ?? f % 10 === 0, t ?? tower),
        // Dừng hình ở mốc ms để chụp: chặn hẹn giờ của lần chiếu này (không tự tắt), rồi dừng mọi animation tại ms.
        freeze: async (f: number, m: boolean, t: string, ms: number) => {
          const orig = window.setTimeout;
          window.setTimeout = (() => 0) as unknown as typeof window.setTimeout;
          play(f, m, t);
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          window.setTimeout = orig;
          document.getAnimations().forEach(a => { a.pause(); a.currentTime = ms; });
          return document.querySelectorAll('.tfx').length;
        },
        get stats() { return { done: doneCount, lastMs, live: document.querySelectorAll('.tfx').length }; }
      }
    });
  });

  return (
    <div data-reduced-motion={reduced ? '' : undefined} className="night-bg" style={{ position: 'relative', minHeight: '100vh', overflow: 'hidden', color: '#e8ecf6' }}>
      <div style={{ position: 'absolute', left: 16, top: 12 }}>
        <h1 className="font-display sticker" style={{ fontSize: 24, color: '#ffcf3f', margin: 0 }}>Lên tầng Tháp</h1>
        <p style={{ fontSize: 11, color: '#9a97c9', margin: '2px 0 0' }}>TowerFloorFx: tầng thường {TOWER_FX_MS.floor} ms, mốc {TOWER_FX_MS.milestone} ms.</p>
      </div>
      <FakeTower floor={floor} />

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '10px 16px 18px', background: 'linear-gradient(180deg, transparent, #05040dcc 25%)' }}>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Btn tone="gold" onClick={next} data-testid="tfx-next">Tầng thường ({floor + 1})</Btn>
          <Btn tone="pink" onClick={mile} data-testid="tfx-mile">Tầng mốc ({Math.ceil((floor + 1) / 10) * 10})</Btn>
        </div>
        <Row label="Tháp">
          {TOWERS.map(t => <Btn key={t} on={tower === t} onClick={() => setTower(t)}>{towerName(t)}</Btn>)}
        </Row>
        <Row label="Tùy chọn">
          <Btn on={reduced} onClick={() => setReduced(v => !v)}>Giảm chuyển động: {reduced ? 'bật' : 'tắt'}</Btn>
          <Btn on={loop} onClick={() => setLoop(v => !v)}>Tự lặp: {loop ? 'bật' : 'tắt'}</Btn>
          <Btn onClick={() => setFloor(7)}>Về tầng 7</Btn>
        </Row>
        <p className="num" style={{ fontSize: 12, color: '#9effc4', textAlign: 'center', margin: '6px 0 0' }}>
          Lớp phủ đang có: {stats.live}, onDone: {stats.done}, lần cuối {stats.ms} ms
        </p>
      </div>

      {fx && <TowerFloorFx key={fx.key} floor={fx.floor} milestone={fx.milestone} tower={fx.tower} onDone={onDone} />}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0 0' }}>
      <span style={{ width: 64, fontSize: 12, color: '#c9d2ea' }}>{label}</span>
      {children}
    </div>
  );
}

const host = document.getElementById('root') as HTMLElement & { __root?: Root };
host.__root ??= createRoot(host);
host.__root.render(<Lab />);
