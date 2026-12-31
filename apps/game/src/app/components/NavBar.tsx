// Thanh điều hướng đáy màn kiểu dải tranh sơn thủy (navbar.css). Năm tab Tướng, Chiến,
// Nhà, Xếp trận, Chiêu Mộ (Nhà ở giữa); mỗi tab là một mảnh cảnh vẽ (public/ui/icons/nav_*.webp 320x200, chân cảnh sát mép
// dưới) đặt theo chiều cao nên năm mảnh đứng liền trên dải tranh thành một bức dài. Ảnh không vuông nên dùng <img> chứ không
// qua GameIcon. Nhãn thư pháp ngà viền mực bên dưới.
// Báo tab bằng ánh sáng, không ô nền. Tab đang chọn là cảnh có màu, đốm đèn lồng nhỏ nhấp
// nháy, nhãn vàng nhạt to hơn; tab khác xám mực. Chuyển sang tab khác thì tab mới "bật đèn" 0,25 giây (chỉ khi tab đổi thật).
// Tab có feature chưa mở khóa (unlocks.json) thì xám và ghi ải mở thay cho chữ. Tab Chiến không khóa (gom Chiến dịch,
// mở từ đầu). Chấm đỏ theo app/redDots.ts: tab Chiến sáng khi một chế độ trong màn Chiến có việc.
// Sương trôi ngang 40 giây trên dải (fx-mist), tab Chiến sáng thì hai lá cờ son phất
// (lớp cờ cắt từ nav_battle.webp, NavFlags), tab Chiêu Mộ sáng thì khói hương bốc từ lư (spawnParticles smoke 2 hạt).
// Vệt mực loang khi chạm và chấm đỏ thở là của motion.css. Đứng yên theo .motion-off.
import { defaultContent, isUnlocked, unlockStage } from '@nxt/core';
import type { FeatureId } from '@nxt/data';
import { stageDef } from '@nxt/data';
import { useEffect, useRef, useState } from 'react';
import { useGame } from '../store';
import type { Screen } from '../store';
import { useRedDots } from '../redDots';
import type { RedDots } from '../redDots';
import { useAttnMotionOff } from '../attn';
import { assetUrl } from '../../assets/url';
import { RedDot } from './RedDot';
import { spawnParticles } from './motion';
import './navbar.css';

interface Tab { screen: Screen; label: string; scene: string; testId: string; feature?: FeatureId }

const TABS: Tab[] = [
  { screen: 'heroes', label: 'Tướng', scene: 'nav_heroes', testId: 'to-heroes', feature: 'heroes' },
  { screen: 'modes', label: 'Chiến', scene: 'nav_battle', testId: 'to-modes' },
  { screen: 'home', label: 'Nhà', scene: 'nav_home', testId: 'to-home' },
  { screen: 'formation', label: 'Xếp trận', scene: 'nav_formation', testId: 'to-formation', feature: 'formation' },
  { screen: 'summon', label: 'Chiêu Mộ', scene: 'nav_summon', testId: 'to-summon', feature: 'summon' }
];

/** Chấm đỏ tab Chiến: chế độ nào trong màn Chiến có việc (cờ sẵn có ở redDots.ts). */
export function modesDot(d: RedDots): boolean {
  // Ghép: thêm cờ Tháp, Phó bản, rương chương (redDots.ts).
  return d.elite || d.puzzle || d.gate || d.boss || d.arena || d.expedition || d.tower || d.dungeons || d.chapter;
}

function tabDot(screen: Screen, d: RedDots): boolean {
  if (screen === 'summon') return d.summon;
  if (screen === 'heroes') return d.heroes;
  if (screen === 'modes') return modesDot(d);
  return false;
}

/** Tab đang chọn của lần dựng trước, để biết lần này có phải vừa đổi tab không. */
let lastActive: Screen | null = null;

function Scene({ id }: { id: string }) {
  return <img className="nav-scene" src={assetUrl(`/ui/icons/${id}.webp`)} alt="" draggable={false} decoding="async" />;
}

/**
 * Hai lá cờ son của cảnh Chiến phất: hai bản sao ảnh nav_battle.webp chồng khít lên cảnh, mỗi bản cắt đúng một lá cờ bằng
 * clip-path (tọa độ trên ảnh 320x200: cờ trái x 86..148, y 26..72, cán x 85; cờ phải x 236..284, y 26..80, cán x 235) rồi
 * nghiêng skewY quanh chỗ buộc cờ vào cán (fx-sway). Chỉ dựng khi tab Chiến sáng.
 */
function NavFlags() {
  const src = assetUrl('/ui/icons/nav_battle.webp');
  return (
    <span className="nav-flags" aria-hidden>
      <img className="nav-flag is-l fx-sway" src={src} alt="" draggable={false} decoding="async" />
      <img className="nav-flag is-r fx-sway" src={src} alt="" draggable={false} decoding="async" />
    </span>
  );
}

/** Khói hương cảnh Chiêu Mộ: điểm phát ở miệng lư (ảnh 320x200: x 164, y 100), 2 hạt khói. */
function NavSmoke() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => (ref.current ? spawnParticles(ref.current, 'smoke', 2, { spread: 0 }) : undefined), []);
  return <span ref={ref} className="nav-smoke" aria-hidden />;
}

export function NavBar({ active }: { active: Screen }) {
  const go = useGame(s => s.go);
  const state = useGame(s => s.state);
  const dots = useRedDots();
  const gc = defaultContent();
  const still = useAttnMotionOff();
  const [lightUp] = useState(() => lastActive !== null && lastActive !== active);
  useEffect(() => { lastActive = active; }, [active]);
  return (
    <nav className={`nav-strip fx-mist safe-bottom${still ? ' is-still' : ''}`}>
      <div className="nav-row">
        {TABS.map(t => {
          const on = t.screen === active;
          const open = !t.feature || isUnlocked(t.feature, state, gc);
          if (!open) {
            return (
              <button key={t.screen} type="button" data-testid={t.testId} disabled className="nav-tab is-locked" aria-label={t.label}>
                <Scene id={t.scene} />
                <span className="nav-label is-stage num">Ải {stageDef(unlockStage(t.feature!, gc)).label}</span>
              </button>
            );
          }
          return (
            <button key={t.screen} type="button" data-testid={t.testId} onClick={() => go(t.screen)}
              className={`nav-tab ${on ? `is-on${lightUp ? ' is-lighting' : ''}` : 'is-off'}`} aria-current={on ? 'page' : undefined}>
              <Scene id={t.scene} />
              {on && !still && t.screen === 'modes' && <NavFlags />}
              {on && !still && t.screen === 'summon' && <NavSmoke />}
              {on && <span className="nav-lantern" aria-hidden />}
              <span className="nav-label">{t.label}</span>
              <RedDot on={tabDot(t.screen, dots)} testId={`nav-${t.screen}-dot`} className="nav-dot" />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
