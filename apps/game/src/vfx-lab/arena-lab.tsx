// Trang thử hiệu ứng Đấu trường: http://localhost:5238/src/vfx-lab/arena.html
// Nền giả màn trận (nền chương), bấm chiếu màn VS với đối thủ thật sinh từ arenaOpponents (ô dễ, vừa, khó) hoặc hiệu ứng lên
// hạng cho từng cặp hạng liền nhau; bật tắt giảm chuyển động (data-reduced-motion), tự đóng lên hạng, câu đối thủ dài, tiếng.
// window.__arenafx cho script soát: vs(ô), rank(từ, tới), freeze('vs' | 'rank', ms, ô hoặc tới) dừng hình để chụp, stats.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { arenaData, arenaOpponents, arenaRankName } from '@nxt/data';
import type { ArenaOpponent } from '@nxt/data';
import type { Slot } from '@nxt/core';
import { ArenaVersus, VERSUS_MS } from '../app/components/ArenaVersus';
import { RankUpFx, RANKUP_MS, preloadRankBadges } from '../app/components/RankUpFx';
import { audio } from '../audio/engine';
import '../app/styles.css';
import { assetUrl } from '../assets/url';

type Fx =
  | { kind: 'vs'; key: number; opponent: ArenaOpponent; at: number }
  | { kind: 'rank'; key: number; from: string; to: string; at: number };

const BASE = { seed: 4821, power: 85000, points: 1000, level: 40, star: 3 };
const HEROES = ['lu_bo', 'gia_cat_luong', 'tao_thao', 'ton_ngo_khong', 'truong_phi', 'quan_vu', 'trieu_van', 'na_tra', 'vo_tong', 'chu_cuoi'];
/** Đối thủ thật từ arenaOpponents; data-arena đang sửa dở thì dùng bộ giả để trang thử vẫn chạy. */
function opponents(seed: number): ArenaOpponent[] {
  try {
    return arenaOpponents({ ...BASE, seed });
  } catch {
    return [0.85, 1, 1.15].map((k, slot) => ({
      slot, name: ['GM_TapSu_4821', 'KhongNapVanManh', 'ChoBannerMuaDuoc_77'][slot]!, points: 1000, power: BASE.power * k, level: 40,
      team: HEROES.slice(slot * 2, slot * 2 + 5).map((heroId, cell) => ({ heroId, cell: cell * 2, level: 40, star: 3 }) as ArenaOpponent['team'][number]),
      line: 'Thắng tôi xong cứ khoe, tôi không giận.'
    }));
  }
}
const OPPS = opponents(BASE.seed);
const LONG_LINE = 'Đội tôi toàn tướng R mà vẫn leo Bạch Kim, bạn nạp bao nhiêu thì cũng vậy thôi, vào đây ăn hành đi.';
// Đội ta giả: lấy đội bot của một hạt giống khác cho đủ 5 tướng có rig.
const MINE: Slot[] = opponents(77)[1]!.team.map(u => ({ heroId: u.heroId, cell: u.cell }));
const RANKS = arenaData.ranks.map(r => r.id);

let doneCount = 0;
let lastMs = 0;

function Btn({ children, onClick, on, tone = 'dark', ...rest }: { children: ReactNode; onClick?: () => void; on?: boolean; tone?: string } & Record<string, unknown>) {
  return <button data-sfx="none" className={`btn-${on ? 'gold' : tone} px-3 py-1.5 text-sm rounded-xl`} onClick={onClick} {...rest}>{children}</button>;
}

function Lab() {
  const [reduced, setReduced] = useState(new URLSearchParams(location.search).has('reduced'));
  const [auto, setAuto] = useState(false);
  const [long, setLong] = useState(false);
  const [sound, setSound] = useState(false);
  const [fx, setFx] = useState<Fx | null>(null);
  const [stats, setStats] = useState({ done: 0, ms: 0, live: 0 });
  const keyRef = useRef(0);
  const fxRef = useRef(fx);
  fxRef.current = fx;

  const vs = (slot: number) => {
    const o = OPPS[slot]!;
    setFx({ kind: 'vs', key: ++keyRef.current, opponent: long ? { ...o, line: LONG_LINE } : o, at: performance.now() });
  };
  const rank = (from: string, to: string) => setFx({ kind: 'rank', key: ++keyRef.current, from, to, at: performance.now() });
  const onDone = () => {
    doneCount++;
    lastMs = fxRef.current ? Math.round(performance.now() - fxRef.current.at) : 0;
    setFx(null);
  };

  useEffect(() => { void preloadRankBadges(); }, []);
  useEffect(() => {
    const id = window.setInterval(() => {
      const live = document.querySelectorAll('.avs, .rufx').length;
      setStats(s => (s.done === doneCount && s.ms === lastMs && s.live === live ? s : { done: doneCount, ms: lastMs, live }));
    }, 100);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    Object.assign(window, {
      __arenafx: {
        vs: (slot = 1) => vs(slot),
        rank: (from = 'dong', to = 'bac') => rank(from, to),
        // Dừng hình ở mốc ms để chụp: chặn hẹn giờ của lần chiếu này rồi dừng mọi animation tại ms.
        freeze: async (kind: 'vs' | 'rank', ms: number, arg?: number | string) => {
          const orig = window.setTimeout;
          window.setTimeout = (() => 0) as unknown as typeof window.setTimeout;
          if (kind === 'vs') vs(typeof arg === 'number' ? arg : 1);
          else {
            const to = typeof arg === 'string' ? arg : 'bac';
            rank(RANKS[Math.max(0, RANKS.indexOf(to) - 1)]!, to);
          }
          // Lên hạng chờ manifest huy hiệu (Promise, không hẹn giờ khi đã nạp sẵn) trước khi dựng.
          // Chờ bằng hẹn giờ gốc thay requestAnimationFrame: khung trình duyệt ẩn thì rAF không chạy.
          for (let i = 0; i < 40 && !document.querySelector('.avs-stage, .rufx-stage'); i++) {
            await new Promise(r => orig(r, 25));
          }
          window.setTimeout = orig;
          document.getAnimations().forEach(a => { a.pause(); a.currentTime = ms; });
          return document.querySelectorAll('.avs, .rufx').length;
        },
        get stats() { return { done: doneCount, lastMs, live: document.querySelectorAll('.avs, .rufx').length }; }
      }
    });
  });

  const toggleSound = () => {
    if (!sound) audio.init();
    audio.setSettings({ sfx: !sound });
    setSound(!sound);
  };

  return (
    <div data-reduced-motion={reduced ? '' : undefined}
      style={{ position: 'relative', height: '100vh', overflow: 'hidden', color: '#f3e8d0', background: `#17110e url(${assetUrl('/bg/ch03.webp')}) center / cover` }}>
      <div style={{ position: 'absolute', left: 16, top: 12 }}>
        <h1 className="title-brush" style={{ fontSize: 26, margin: 0 }}>Đấu trường</h1>
        <p style={{ fontSize: 11, color: '#e4d0a3', margin: '2px 0 0', textShadow: '0 1px 2px #000' }}>
          ArenaVersus {VERSUS_MS} ms, RankUpFx chiếu {RANKUP_MS.intro} ms rồi chờ chạm.
        </p>
      </div>

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '10px 16px 18px', background: 'linear-gradient(180deg, transparent, #17110ee6 22%)' }}>
        <Row label="Màn VS">
          {OPPS.map((o, i) => <Btn key={i} tone={i === 1 ? 'gold' : 'dark'} onClick={() => vs(i)} data-testid={`vs-${i}`}>Ô {i} ({Math.round(o.power / 1000)}K)</Btn>)}
        </Row>
        <Row label="Lên hạng">
          {RANKS.slice(1).map((to, i) => (
            <Btn key={to} tone="son" onClick={() => rank(RANKS[i]!, to)} data-testid={`rank-${to}`}>{arenaRankName(to)}</Btn>
          ))}
        </Row>
        <Row label="Tùy chọn">
          <Btn on={reduced} onClick={() => setReduced(v => !v)}>Giảm chuyển động</Btn>
          <Btn on={auto} onClick={() => setAuto(v => !v)}>Tự đóng</Btn>
          <Btn on={long} onClick={() => setLong(v => !v)}>Câu dài</Btn>
          <Btn on={sound} onClick={toggleSound}>Tiếng</Btn>
        </Row>
        <p className="num" style={{ fontSize: 12, color: '#9fd3c2', textAlign: 'center', margin: '6px 0 0' }}>
          Lớp phủ đang có: {stats.live}, onDone: {stats.done}, lần cuối {stats.ms} ms
        </p>
      </div>

      {fx?.kind === 'vs' && (
        <ArenaVersus key={fx.key} opponent={fx.opponent} lineup={MINE} power={BASE.power} name="Chủ Thiên Thư" onDone={onDone} />
      )}
      {fx?.kind === 'rank' && (
        <RankUpFx key={fx.key} from={fx.from} to={fx.to} autoClose={auto ? 3200 : undefined} onDone={onDone} />
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0 0' }}>
      <span style={{ width: 64, fontSize: 12, color: '#e4d0a3' }}>{label}</span>
      {children}
    </div>
  );
}

const host = document.getElementById('root') as HTMLElement & { __root?: Root };
host.__root ??= createRoot(host);
host.__root.render(<Lab />);
