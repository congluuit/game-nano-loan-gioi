// Phần DOM của một công trình trên bản đồ màn Nhà: vùng chạm phủ ảnh công trình, biển tên
// dải mực nhỏ cạnh công trình có chấm đỏ ở đầu, dòng trạng thái, biển "Đang bảo trì" khi khóa, bong bóng việc trên nóc khi có
// chấm đỏ. Ảnh công trình, sương phong ấn, giàn tre, mảnh động vẽ trong cảnh Pixi (scene/HomeScene.ts); chạm hiện câu bảo trì.
// Công trình không có ảnh (rương treo máy, hoặc bản đồ tạm chưa có tranh) giữ ghim kiểu cũ: nội dung seal hoặc dấu triện nhỏ.
// Tọa độ theo phần trăm bản đồ (HomeMap đặt): box là hộp ảnh công trình, không có thì spot là tâm.
import { useLayoutEffect, useRef } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { RedDot } from '../components/RedDot';
import { GameIcon } from '../components/GameIcon';
import type { GameIconId } from '../components/GameIcon';
import type { BuildingDef, MapSpot } from './buildings';
import type { BuildingBox } from './scene/mapData';

export interface BuildingProps {
  def: BuildingDef;
  /** Hộp ảnh công trình (phần trăm bản đồ). Có thì vùng chạm phủ đúng ảnh; không thì ghim đứng ở spot. */
  box: BuildingBox | null;
  spot: MapSpot;
  /** Chỗ biển tên và bong bóng trong hộp ảnh (0 đến 1). */
  labelAt?: [number, number];
  bubbleAt?: [number, number];
  name: string;
  open: boolean;
  /** Dòng trạng thái dưới biển tên khi đã mở (vé còn, tầng...); khóa thì là "Mở ở ải X". */
  status?: string;
  dot?: boolean;
  /** Icon trong bong bóng việc (mặc định icon công trình). */
  bubble?: GameIconId;
  /** Bản đồ tạm chưa có tranh: vẽ thêm mái nhà giả để có chỗ đứng. */
  placeholder?: boolean;
  /** Vừa cuộn tới (mở khóa): biển tên nảy. */
  focus?: boolean;
  /** Bong bóng câu bảo trì đang hiện. */
  tip?: string | null;
  /** Gợi ý người mới: vòng son nhịp quanh công trình. */
  beacon?: boolean;
  /** Nội dung riêng thay ghim (rương treo máy). */
  seal?: ReactNode;
  /** Bỏ data-tutorial khi phần tử khác đang giữ (hộp rương mở). */
  tutorialOff?: boolean;
  onTap: () => void;
}

/** Lề trong của bản đồ cho biển tên: mép phải chừa tab cột icon (SideRail) rộng 22px. */
const EDGE_LEFT = 4;
const EDGE_RIGHT = 34; // Chừa tab kéo cột phải 26px sát mép dưới phải (biển Ải Tinh Anh)

/**
 * Dời biển tên, biển bảo trì và dòng trạng thái của công trình sát mép vào trong bản đồ (vùng chạm vẫn phủ công trình):
 * đo bề rộng chữ thật so với khung .home-map, đặt biến --hb-shift (px) cho CSS. Chạy lại khi đổi cỡ màn hay đổi chữ.
 */
function useEdgeShift(root: RefObject<HTMLDivElement | null>, deps: unknown[]) {
  useLayoutEffect(() => {
    const el = root.current;
    const map = el?.closest('.home-map');
    if (!el || !map) return;
    const fit = () => {
      el.style.setProperty('--hb-shift', '0px');
      const box = map.getBoundingClientRect();
      let shift = 0;
      for (const label of el.querySelectorAll<HTMLElement>('.hb-name, .hb-sign, .hb-status')) {
        const r = label.getBoundingClientRect();
        if (r.right > box.right - EDGE_RIGHT) shift = Math.min(shift, box.right - EDGE_RIGHT - r.right);
        if (r.left < box.left + EDGE_LEFT) shift = Math.max(shift, box.left + EDGE_LEFT - r.left);
      }
      el.style.setProperty('--hb-shift', `${Math.round(shift)}px`);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(map);
    return () => ro.disconnect();
  }, deps);
}

export function Building(p: BuildingProps) {
  const { def, spot, open, box } = p;
  const root = useRef<HTMLDivElement>(null);
  useEdgeShift(root, [p.name, p.status, open, spot.x, spot.w, box?.w]);
  const cls = `hb ${open ? 'is-open' : 'is-locked'} ${p.focus ? 'is-focus' : ''} ${box ? 'has-art' : 'is-pin'}`;
  const style: CSSProperties = box
    ? { left: `${box.x}%`, top: `${box.y}%`, width: `${box.w}%`, height: `${box.h}%` }
    : { left: `${spot.x}%`, top: `${spot.y}%`, width: `${spot.w}%` };
  const label = p.labelAt ?? [0.5, 0.96];
  const bub = p.bubbleAt ?? [0.5, 0.06];
  const tags = (
    <span className="hb-tags" style={box ? { left: `${label[0] * 100}%`, top: `${label[1] * 100}%` } : undefined}>
      <span className="hb-label">
        {p.beacon && box && <span className="hb-beacon" aria-hidden />}
        <span className="hb-name font-brush">{p.name}</span>
        {open && <RedDot on={!!p.dot} className="hb-dot" testId={`map-${def.id}-dot`} />}
      </span>
      {!open && <span className="hb-sign">Đang bảo trì</span>}
      {p.status && <span className={`hb-status ${open ? '' : 'is-lock'}`}>{p.status}</span>}
    </span>
  );
  return (
    <div ref={root} className={cls} style={style} data-building={def.id}>
      {p.placeholder && !box && <span className={`hb-ph ${def.id === 'campaign' ? 'is-gate' : ''}`} aria-hidden />}
      {p.beacon && !box && <span className="hb-beacon" aria-hidden />}
      {box && open && p.dot && !p.seal && (
        <span className="hb-bubble" style={{ left: `${bub[0] * 100}%`, top: `${bub[1] * 100}%` }} aria-hidden>
          <GameIcon id={p.bubble ?? def.icon} size={22} />
        </span>
      )}
      <button type="button" className="hb-hit" onClick={p.onTap} data-sfx="none"
        data-testid={def.testId} data-tutorial={p.tutorialOff ? undefined : def.tutorial} aria-label={p.name}>
        {!box && (
          <span className="hb-pin">
            {p.seal ?? (
              <span className="hb-seal">
                <GameIcon id={def.icon} size={34} label={p.name} />
              </span>
            )}
          </span>
        )}
        {tags}
      </button>
      {p.tip && <span className="hb-tip animate-pop-in" role="status">{p.tip}</span>}
    </div>
  );
}
