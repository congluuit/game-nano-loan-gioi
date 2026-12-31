// Hiệu ứng lên tầng mới và tầng mốc ở màn Tháp (gom về khuôn Ceremony
// mục 10 ưu tiên 5). Màn Tháp hiện khi store.towerFx có (BattleScreen ghi sau tower_win), gọi onDone khi chiếu xong hoặc
// người chơi chạm (onDone gọi đúng một lần). Giữ props và TOWER_FX_MS cũ nên Tower.tsx và tower-lab không phải đổi.
// Nền lễ chung, chữ "Lên Tầng" dập rồi thu lên, khối nội dung hiện từ dưới mây: số tầng cũ qua mũi tên tới số mới.
// Tầng thường tự đóng sau 1,9 giây. Tầng mốc thêm nhãn "Mốc thưởng" và rương kim nhũ trầm: rương hiện, rung, bật mở,
// vài trang sách bay ra; tự đóng sau 3,2 giây. Chạm trong lúc chiếu thì nhảy tới cảnh cuối, chạm nữa thì đóng.
// tower (tùy chọn): id tháp ('main' hoặc id phe), màu nhấn theo token phe bản trầm; thiếu thì kim nhũ của Tháp Thiên Thư.
import { useLayoutEffect, useMemo } from 'react';
import type { CSSProperties } from 'react';
import { content } from '@nxt/data';
import { towerSfx } from '../../audio/tower';
import { Ceremony, CeremonyBigNum, CeremonyItem, CeremonyLabel, ceremonyReduced } from './Ceremony';
import './towerfx.css';
import { assetUrl } from '../../assets/url';

export interface TowerFloorFxProps {
  /** Tầng vừa lên (tầng đã qua mới). */
  floor: number;
  /** Tầng mốc (chia hết cho milestoneEvery). */
  milestone: boolean;
  onDone: () => void;
  /** Id tháp ('main' hoặc id phe) để lấy màu; không bắt buộc. */
  tower?: string;
}

/** Thời gian tự đóng (ms), khớp towerfx.css và CEREMONY_MS. */
export const TOWER_FX_MS = { floor: 1900, milestone: 3200, reducedFloor: 900, reducedMilestone: 1500 } as const;

const IMG = {
  closed: assetUrl('/vfx/tower/chest_closed.webp'),
  open: assetUrl('/vfx/tower/chest_open.webp'),
  pages: [assetUrl('/vfx/tower/page_1.webp'), assetUrl('/vfx/tower/page_2.webp'), assetUrl('/vfx/tower/page_3.webp')]
};

let preloaded = false;
/** Nạp sẵn ảnh để khung đầu không trống (màn Tháp gọi khi mở, hiệu ứng cũng tự gọi). */
export function preloadTowerFx() {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const src of [IMG.closed, IMG.open, ...IMG.pages]) new Image().src = src;
}

/** Màu nhấn và tên tháp: Tháp Thiên Thư kim nhũ, Tháp Phe theo token phe bản trầm. */
function towerInfo(tower?: string) {
  const f = tower && tower !== 'main' ? content.factions[tower] : undefined;
  return f ? { c: `var(--color-${tower})`, name: `Tháp ${f.name}` } : { c: 'var(--color-gold)', name: 'Tháp Thiên Thư' };
}

/** Trang sách bay ra từ rương: lệch theo hạt giống tầng để render thuần (không Math.random). */
function scatter(n: number, seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return Array.from({ length: n }, (_, i) => ({
    x: (i / Math.max(1, n - 1) - 0.5) * 2 + (rnd() - 0.5) * 0.4,
    y: 0.7 + rnd() * 0.6,
    r: (rnd() - 0.5) * 540,
    t: rnd(),
    k: i % 3
  }));
}

export function TowerFloorFx({ floor, milestone, onDone, tower }: TowerFloorFxProps) {
  const pages = useMemo(() => scatter(6, floor), [floor]);
  const info = towerInfo(tower);

  useLayoutEffect(() => {
    preloadTowerFx();
    return towerSfx.floor(floor, milestone, ceremonyReduced(null));
  }, [floor, milestone]);

  const reduced = typeof document !== 'undefined' && ceremonyReduced(null);
  const auto = reduced ? (milestone ? TOWER_FX_MS.reducedMilestone : TOWER_FX_MS.reducedFloor) : (milestone ? TOWER_FX_MS.milestone : TOWER_FX_MS.floor);
  return (
    <Ceremony key={`${floor}-${milestone}`} title="Lên Tầng" kicker={info.name} accent={info.c} onDone={onDone} autoClose={auto}
      hint={milestone ? 'Chạm để đóng' : 'Chạm để bỏ qua'} ariaLabel={`Lên tầng ${floor}`} testId="tower-fx"
      data={{ milestone: milestone ? '1' : '0' }} className={milestone ? 'tfx-big' : 'tfx-small'}
      style={{ '--tfx-c': info.c } as CSSProperties}
      content={
        <>
          <CeremonyItem i={0}>
            <CeremonyLabel>{milestone ? 'Tầng mốc' : 'Tầng mới'}</CeremonyLabel>
            <CeremonyBigNum from={floor > 1 ? floor - 1 : undefined} to={floor} />
          </CeremonyItem>
          {milestone && (
            <CeremonyItem i={1}>
              <CeremonyLabel>Mốc thưởng</CeremonyLabel>
              <div className="tfx-chest">
                <img className="tfx-chest-closed" src={IMG.closed} alt="" draggable={false} />
                <img className="tfx-chest-open" src={IMG.open} alt="" draggable={false} />
                {pages.map((p, i) => (
                  <img key={i} className="tfx-page" src={IMG.pages[p.k]} alt="" draggable={false}
                    style={{ '--x': p.x, '--y': p.y, '--r': `${p.r}deg`, '--t': p.t } as CSSProperties} />
                ))}
              </div>
            </CeremonyItem>
          )}
        </>
      } />
  );
}
