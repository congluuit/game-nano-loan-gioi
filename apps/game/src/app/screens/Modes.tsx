// Màn Chiến: tab Chiến của thanh đáy gom mọi chế độ đánh thành lưới thẻ tranh,
// học màn gom chế độ Trên là tranh đầu màn với chữ "Chiến" thư pháp dọc góc trái;
// dưới là hai cột thẻ tranh. Chưa mở thì tranh đen trắng kèm "Ải N mở".
// Không mượn ảnh công trình của Nhà: thẻ dùng tranh riêng public/ui/modes/<id>.webp 640x400,
// tranh đầu màn public/ui/modes/header.webp 1170x660 (mặt nhân vật nửa phải, chữ "Chiến" giữ mép trái) do sinh.
// Ảnh nào chưa có thì onError rơi về ảnh tạm cũ (công trình ở Nhà, tranh màn, tranh ngầu tướng đầu đội), không kiểm manifest.
// Chấm đỏ thẻ: Chiến dịch (rương chương), Tinh Anh, Tháp, Phó bản, Săn Boss, Đấu trường, Đi Công Tác, Giữ Cổng, Trận Pháp.
// Chạm thẻ gọi đúng hàm mở màn mà công trình ở Nhà gọi (Home.tsx openBuilding); Giải Đỉnh Cao và Bang chiến dùng go như lối
// vào cũ (Đấu trường, màn Bang). Đỉnh màn là TabHud (TopHud nối store) trên màn mực mờ.
// data-testid: modes, modes-<screen> (modes-campaign, modes-elite, ...), modes-<screen>-dot.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAttnMotionOff } from '../attn';
import { duelArt } from '../components/duel/art';
import { marketArt } from '../components/market/art';
import { dormBanner } from '../components/dorm/art';
import { arenaView, defaultContent, dormView, duelView, endlessView, isUnlocked, marketView, towerView, unlockStage } from '@nxt/core';
import type { FeatureId } from '@nxt/data';
import { MAX_STAGE, stageDef } from '@nxt/data';
import { gameNow, useGame } from '../store';
import { useRedDots } from '../redDots';
import type { RedDots } from '../redDots';
import { TabHud } from '../components/TopHud';
import { RootBack } from '../components/ScreenShell';
import { RedDot } from '../components/RedDot';
import { splashUrl, useHasSplash } from '../components/HeroSplash';
import { assetUrl } from '../../assets/url';
import './modes.css';

type ModeId = 'campaign' | 'elite' | 'tower' | 'dungeons' | 'boss' | 'arena' | 'expedition' | 'maze' | 'gate' | 'puzzle' | 'summit' | 'guild_war' | 'endless' | 'duel' | 'market' | 'dorm';

interface ModeDef {
  id: ModeId;
  name: string;
  /** Tính năng khóa (unlocks.json); không có là mở sẵn. */
  feature?: FeatureId;
  /** Ảnh tạm khi tranh riêng public/ui/modes/<id>.webp chưa có. */
  art: string;
  dot?: keyof RedDots;
}

const B = (id: string) => `/ui/home/b/${id}.webp`;

// Thứ tự và: Chiến dịch trước, chế độ mở sớm trước, chế độ mạng cuối.
const MODES: ModeDef[] = [
  { id: 'campaign', name: 'Chiến Dịch', art: B('campaign'), dot: 'chapter' },
  { id: 'elite', name: 'Tinh Anh', feature: 'elite', art: B('elite'), dot: 'elite' },
  { id: 'tower', name: 'Tháp Thiên Thư', feature: 'tower', art: B('tower'), dot: 'tower' },
  { id: 'dungeons', name: 'Phó Bản', feature: 'dungeon_gold', art: B('dungeons'), dot: 'dungeons' },
  { id: 'boss', name: 'Săn Boss', feature: 'world_boss', art: B('boss'), dot: 'boss' },
  { id: 'arena', name: 'Đấu Trường', feature: 'arena', art: B('arena'), dot: 'arena' },
  { id: 'duel', name: 'Giải Cân Não', feature: 'duel', art: '/ui/modes/summit.webp', dot: 'duel' },
  { id: 'market', name: 'Chợ Phiên', feature: 'market', art: '/bg/ch04.webp', dot: 'market' },
  { id: 'dorm', name: 'Khu Tập Thể', feature: 'dorm', art: '/bg/ch01.webp', dot: 'dorm' },
  { id: 'expedition', name: 'Đi Công Tác', feature: 'expedition', art: B('expedition'), dot: 'expedition' },
  { id: 'maze', name: 'Mê Cung', feature: 'maze', art: '/ui/maze/bg_floor_1.webp', dot: 'maze' },
  { id: 'endless', name: 'Ải Vô Tận', feature: 'endless', art: '/bg/ch15.webp', dot: 'endless' },
  { id: 'gate', name: 'Giữ Cổng', feature: 'gate', art: B('gate'), dot: 'gate' },
  { id: 'puzzle', name: 'Trận Pháp', feature: 'puzzle', art: B('puzzle'), dot: 'puzzle' },
  { id: 'summit', name: 'Giải Đỉnh Cao', feature: 'summit', art: '/ui/summit/bg.webp' },
  { id: 'guild_war', name: 'Bang Chiến', feature: 'guild_war', art: '/ui/guildwar/bg_map.webp' }
];

/** Tranh riêng của màn Chiến. */
const modeArt = (id: string) => (id === 'duel' ? duelArt.banner : id === 'market' ? marketArt.banner : id === 'dorm' ? dormBanner : assetUrl(`/ui/modes/${id}.webp`));

/** Ảnh có ảnh tạm: tranh riêng lỗi tải (chưa sinh) thì đổi sang fallback, lỗi tiếp thì giữ nguyên (nền thẻ còn sương mực). */
function ArtImg({ src, fallback, className, eager }: { src: string; fallback: string; className: string; eager?: boolean }) {
  const [bad, setBad] = useState(false);
  return (
    <img className={`${className}${bad ? ' is-fallback' : ''}`} src={bad ? fallback : src} alt="" draggable={false}
      loading={eager ? undefined : 'lazy'} decoding="async" onError={() => { if (!bad) setBad(true); }} />
  );
}

// Mỗi thẻ một lớp động rẻ, tối đa 4 phần tử, chỉ chạy khi thẻ trong khung nhìn (lớp is-live do
// IntersectionObserver gắn thẳng vào DOM, không re-render). Vị trí cờ, khói, đom đóm đo trên tranh 640x400 của art-chien.
type Pt = { x: number; y: number };
const FX: Partial<Record<ModeId, { flags?: Pt[]; smoke?: Pt[]; flies?: Pt[]; clouds?: number }>> = {
  campaign: { flags: [{ x: 44, y: 21 }, { x: 92, y: 19 }] },
  arena: { flags: [{ x: 24, y: 36 }] },
  boss: { smoke: [{ x: 34, y: 50 }, { x: 46, y: 47 }] },
  dungeons: { smoke: [{ x: 42, y: 52 }, { x: 84, y: 54 }] },
  maze: { flies: [{ x: 30, y: 40 }, { x: 62, y: 30 }, { x: 52, y: 66 }] },
  summit: { clouds: 2 },
  endless: { clouds: 2 }
};
const FLAG = assetUrl('/ui/home/p/flag_red.webp');
const at = (p: Pt, i: number) => ({ '--x': `${p.x}%`, '--y': `${p.y}%`, '--i': i } as CSSProperties);

/** Lớp động của một thẻ: sương trôi chung cho mọi thẻ, cộng cờ phất, khói, đom đóm hay mây theo chế độ. */
function CardFx({ id }: { id: ModeId }) {
  const f = FX[id] ?? {};
  return (
    <span className="md-fx" aria-hidden>
      <span className="md-mist" />
      {f.flags?.map((p, i) => <img key={`f${i}`} className="md-flag" src={FLAG} alt="" draggable={false} style={at(p, i)} />)}
      {f.smoke?.map((p, i) => <span key={`s${i}`} className="md-smoke" style={at(p, i)} />)}
      {f.flies?.map((p, i) => <span key={`d${i}`} className="md-fly" style={at(p, i)} />)}
      {Array.from({ length: f.clouds ?? 0 }, (_, i) => <span key={`c${i}`} className="md-cloud" style={{ '--i': i } as CSSProperties} />)}
    </span>
  );
}

/** Tranh đầu màn: tranh riêng header.webp; chưa có thì tranh ngầu tướng đầu đội hình, rồi tranh nền app. */
function ModesHero({ heroId }: { heroId: string }) {
  const has = useHasSplash(heroId);
  const fallback = has && heroId ? splashUrl(heroId) : assetUrl('/ui/bg/app.webp');
  return (
    <div className="modes-hero">
      <ArtImg className="modes-hero-art" src={modeArt('header')} fallback={fallback} eager />
      <div className="modes-hero-shade" aria-hidden />
      <h1 className="modes-title brush-xl">Chiến</h1>
      <div className="modes-top"><TabHud /></div>
    </div>
  );
}

export function Modes() {
  const g = useGame();
  const state = g.state;
  const dots = useRedDots();
  const gc = defaultContent();

  // Dòng phụ rẻ lấy từ state: ải chiến dịch kế, tầng tháp đã qua, vé đấu trường.
  const subs = useMemo(() => {
    const now = gameNow();
    const out: Partial<Record<ModeId, string>> = {};
    out.campaign = `Ải ${stageDef(Math.min(MAX_STAGE, state.campaign.cleared + 1)).label}`;
    const floor = isUnlocked('tower', state, gc) ? towerView(state, { now, content: gc }).main.floor : 0;
    if (floor > 0) out.tower = `Tầng ${floor}`;
    if (isUnlocked('arena', state, gc)) out.arena = `Còn ${arenaView(state, { now, content: gc }).tickets} vé`;
    if (isUnlocked('duel', state, gc)) {
      const v = duelView(state, { now, content: gc });
      out.duel = v.run ? `Đang ${v.run.wins} thắng, ${v.run.losses} thua` : `Còn ${v.tickets} vé`;
    }
    if (isUnlocked('market', state, gc)) {
      const v = marketView(state, { now, content: gc });
      out.market = v.ready > 0 ? `${v.ready} kiện chờ nhận` : v.slots.some(s => s.status === 'idle') ? 'Có kiện chờ giao' : 'Đang gánh hàng';
    }
    if (isUnlocked('dorm', state, gc)) {
      const v = dormView(state, { now, content: gc }), busy = v.stations.reduce((n, s) => n + s.jobs.length, 0);
      out.dorm = v.ready > 0 ? `${v.ready} ca xong chờ thu` : busy > 0 ? `${busy} người đang làm` : 'Chưa giao việc';
    }
    if (isUnlocked('endless', state, gc)) {
      const v = endlessView(state, { now, content: gc });
      out.endless = v.lock || (v.floor > 0 ? `Tầng ${v.floor}` : `Mùa ${v.season}`);
    }
    return out;
  }, [state, gc]);

  const open = (id: ModeId) => {
    switch (id) {
      case 'campaign': return g.openCampaign();
      case 'elite': return g.openElite();
      case 'tower': return g.openTower();
      case 'dungeons': return g.openDungeons();
      case 'boss': return g.openBoss();
      case 'arena': return g.openArena();
      case 'expedition': return g.openExpedition();
      case 'gate': return g.openGate();
      case 'puzzle': return g.openPuzzle();
      case 'maze': case 'summit': case 'guild_war': case 'endless': case 'duel': case 'market': case 'dorm': return g.go(id);
    }
  };

  const lead = state.lineups.campaign.find(s => s && s.heroId)?.heroId ?? '';
  const still = useAttnMotionOff();
  const scroller = useRef<HTMLDivElement>(null);

  // Thẻ trong khung nhìn mới chạy lớp động; tranh đầu màn dịch chậm theo cuộn (0,3 lần quãng cuộn, chỉ transform).
  useEffect(() => {
    const box = scroller.current;
    if (!box || still) return;
    const cards = [...box.querySelectorAll<HTMLElement>('.modes-card')];
    const io = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(es => {
      for (const e of es) (e.target as HTMLElement).classList.toggle('is-live', e.isIntersecting);
    }, { root: box, rootMargin: '40px 0px' });
    cards.forEach(c => (io ? io.observe(c) : c.classList.add('is-live')));
    const art = box.querySelector<HTMLElement>('.modes-hero-art');
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = Math.min(box.scrollTop, 400);
        if (art) art.style.transform = y > 0 ? `translate3d(0, ${(y * 0.3).toFixed(1)}px, 0)` : '';
      });
    };
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      io?.disconnect();
      box.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      cards.forEach(c => c.classList.remove('is-live'));
      if (art) art.style.transform = '';
    };
  }, [still]);

  return (
    <div className={`night-bg flex h-full flex-col${still ? ' is-still' : ''}`} data-testid="modes">
      <div ref={scroller} className="modes-scroll no-scrollbar">
        <ModesHero heroId={lead} />
        <div className="modes-grid">
          {MODES.map(m => {
            const unlocked = !m.feature || isUnlocked(m.feature, state, gc);
            const sub = unlocked ? subs[m.id] : `Ải ${stageDef(unlockStage(m.feature!, gc)).label} mở`;
            const hot = unlocked && !!m.dot && !!dots[m.dot];
            return (
              <button key={m.id} type="button" className={`modes-card${unlocked ? '' : ' is-locked'}${hot ? ' has-dot fx-breathe' : ''}`} data-testid={`modes-${m.id}`}
                disabled={!unlocked} onClick={() => open(m.id)}>
                <ArtImg className="modes-card-art" src={modeArt(m.id)} fallback={assetUrl(m.art)} />
                {unlocked && !still && <CardFx id={m.id} />}
                <span className="modes-card-shade" aria-hidden />
                <span className="modes-card-text">
                  <span className="modes-card-name font-brush">{m.name}</span>
                  {sub && <span className="modes-card-sub num">{sub}</span>}
                </span>
                {unlocked && m.dot && <RedDot on={!!dots[m.dot]} testId={`modes-${m.id}-dot`} className="modes-dot" />}
              </button>
            );
          })}
        </div>
      </div>
      {/* màn gốc phủ kín như màn con, nút Về tròn góc dưới trái (không còn thanh tab). */}
      <div className="shell-dock safe-bottom">
        <RootBack />
      </div>
    </div>
  );
}
