// Bản đồ một tầng Mê Cung: cuộn dọc, hàng đầu ở đáy, boss tầng ở đỉnh, đường nối giữa các ô vẽ bằng SVG.
// Bước vào ô thì chiếu InkOpenFx (art-maze) trên ô đó. Ô theo loại (NodeIcon) và trạng thái: đã qua (mờ, có dấu son), đang đứng (vòng son), đi được (nhún nhẹ, viền ngọc), chưa tới (xám),
// bỏ lỡ (rất mờ). Mở màn thì cuộn tới hàng đang đứng. Nền tầng: public/ui/maze/bg_floor_<n>.webp của art-maze, chưa có thì nền mực.
// data-testid: mz-map, mz-node-<id> (data-status, data-kind).
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { uiSfx } from '../kit';
import { assetUrl } from '../../../assets/url';
import { NodeIcon } from './NodeIcon';
import { InkOpenFx } from './fx';
import { nodeName } from './text';
import type { MazeUiNode } from './view';

/** Chiều cao một hàng (px) và lề trên dưới của bản đồ. */
const ROW_H = 92;
const PAD = 54;

/** Lệch nhẹ theo id để ô không thẳng hàng như bàn cờ (tất định). */
function jitter(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 9) - 4) * 0.9;
}

export function MazeMap({ nodes, rows, width, floor, bgFloor = floor + 1, onTap, opening, onOpened }: {
  nodes: MazeUiNode[]; rows: number; width: number; floor: number; /** Số ảnh nền bg_floor_<n>. */ bgFloor?: number; onTap: (n: MazeUiNode) => void;
  /** Ô vừa bước vào: chiếu hiệu ứng mở ô (InkOpenFx của art-maze, tự kêu tiếng). */
  opening?: { id: string; kind: MazeUiNode['kind']; key: number } | null;
  onOpened?: () => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const height = PAD * 2 + ROW_H * Math.max(0, rows - 1);

  // Tọa độ từng ô: x phần trăm bề rộng, y px từ đỉnh (hàng 0 ở đáy).
  const pos = useMemo(() => {
    const byRow = new Map<number, MazeUiNode[]>();
    for (const n of nodes) byRow.set(n.row, [...(byRow.get(n.row) ?? []), n]);
    const out = new Map<string, { x: number; y: number }>();
    for (const [row, list] of byRow) {
      const y = height - PAD - row * ROW_H;
      for (const n of list) {
        const x = list.length === 1 ? 50 : ((n.col + 0.5) / Math.max(1, width)) * 76 + 12;
        out.set(n.id, { x: Math.max(12, Math.min(88, x + jitter(n.id))), y: y + jitter(`${n.id}y`) * 1.2 });
      }
    }
    return out;
  }, [nodes, width, height]);

  // Cuộn tới hàng đang đứng (chưa vào thì đáy) khi mở màn hay đổi tầng.
  const focusRow = nodes.find(n => n.status === 'here')?.row ?? 0;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const y = height - PAD - focusRow * ROW_H;
    el.scrollTop = Math.max(0, y - el.clientHeight * 0.62);
  }, [floor, focusRow, height]);

  const status = new Map(nodes.map(n => [n.id, n.status]));
  const edges: { key: string; a: { x: number; y: number }; b: { x: number; y: number }; tone: string }[] = [];
  for (const n of nodes) {
    const a = pos.get(n.id);
    if (!a) continue;
    for (const to of n.next) {
      const b = pos.get(to);
      if (!b) continue;
      const s1 = n.status, s2 = status.get(to);
      const tone = (s1 === 'done' || s1 === 'here') && (s2 === 'done' || s2 === 'here') ? 'is-walked'
        : s1 === 'here' && s2 === 'open' ? 'is-open'
        : s2 === 'missed' || s1 === 'missed' ? 'is-missed' : '';
      edges.push({ key: `${n.id}>${to}`, a, b, tone });
    }
  }

  const bg = assetUrl(`/ui/maze/bg_floor_${bgFloor}.webp`);
  return (
    <div ref={scroller} className="mz-map-scroll" data-testid="mz-map">
      <div className="mz-map" style={{ height, '--mz-bg': `url("${bg}")` } as CSSProperties}>
        <svg className="mz-edges" width="100%" height={height} aria-hidden>
          {edges.map(e => (
            <line key={e.key} className={`mz-edge ${e.tone}`} x1={`${e.a.x}%`} y1={e.a.y} x2={`${e.b.x}%`} y2={e.b.y} />
          ))}
        </svg>
        {nodes.map(n => {
          const p = pos.get(n.id)!;
          const big = n.kind === 'boss';
          return (
            <button key={n.id} type="button" data-sfx="none" data-testid={`mz-node-${n.id}`} data-status={n.status} data-kind={n.kind}
              className={`mz-node is-${n.status} kind-${n.kind} ${big ? 'is-big' : ''}`} style={{ left: `${p.x}%`, top: p.y }}
              aria-label={`${nodeName(n.kind)}, ${n.status}`}
              onClick={() => { uiSfx(n.status === 'open' || n.status === 'here' ? 'click' : 'none'); onTap(n); }}>
              <span className="mz-node-disc">
                <NodeIcon kind={n.kind} size={big ? 52 : 38} />
                {opening?.id === n.id && <InkOpenFx key={opening.key} kind={opening.kind} size={big ? 150 : 124} onDone={onOpened} />}
              </span>
              {n.status === 'done' && <span className="mz-node-stamp" />}
              {(n.status === 'open' || n.status === 'here' || big) && <span className="mz-node-label">{nodeName(n.kind)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
