import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';

/** Kéo thả tướng ở màn Xếp trận. Cách kích hoạt theo PointerSensor và TouchSensor của dnd-kit:
 *  con rối trên sân (host sân touch-action none) bắt đầu kéo khi rê quá DIST px.
 *  Đích không còn là lưới DOM mà là sân xem trước; phần tử có data-drop-stage hỏi resolveCell(x, y)
 *  (pickCell của BattlePreview theo tọa độ trong host) ra ô 0 tới 8 hay null. Phần tử data-drop-cell vẫn được nhận (lab cũ). Thẻ ở dải tướng cuộn ngang (strip) thì khóa theo trục:
 *  rê dọc (lên sân) là cầm tướng, rê ngang là cuộn dải (cảm ứng: trình duyệt tự cuộn nhờ touch-action pan-x rồi pointercancel;
 *  chuột: tự cuộn scrollLeft theo con trỏ). Giữ yên LONG_MS (chuột hay cảm ứng, ô lưới hay dải) là xem chi tiết nhanh (onLongPress).
 *  Bóng tướng đi theo ngón tay được dời bằng ref, không render lại màn mỗi lần rê; chỉ đổi state khi bắt đầu, đổi ô đích, thả. */

export interface DragSource { heroId: string; from: 'cell' | 'bench' }
export type DropTarget = { kind: 'cell'; cell: number } | { kind: 'bench' } | null;

const DIST = 6;
/** Giữ yên bao lâu thì mở chi tiết nhanh của tướng. */
const LONG_MS = 450;
const HOLD_SLOP = 8;
/** Vùng sát mép trên, dưới của khung cuộn mà rê vào thì tự cuộn (kéo từ băng ghế lên lưới). */
const EDGE = 64;
const EDGE_SPEED = 14;

interface Pending {
  src: DragSource;
  pointerId: number;
  x0: number;
  y0: number;
  strip: boolean;
  timer: number | null;
  /** Đang rê chuột ngang để cuộn dải: phần tử cuộn và x lần trước. */
  pan: { el: HTMLElement; x: number } | null;
}

/** Tổ tiên gần nhất cuộn ngang được. */
function scrollParentX(el: HTMLElement | null): HTMLElement | null {
  for (let n = el; n; n = n.parentElement) {
    const ox = getComputedStyle(n).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth) return n;
  }
  return null;
}

/** Ô dưới điểm (tọa độ màn) trên sân xem trước, null nếu ngoài sân. */
export type StageResolver = (clientX: number, clientY: number, host: HTMLElement) => number | null;

function targetAt(x: number, y: number, stage?: StageResolver): DropTarget {
  const el = document.elementFromPoint(x, y);
  const host = stage ? el?.closest<HTMLElement>('[data-drop-stage]') : null;
  if (host && stage) {
    const c = stage(x, y, host);
    return c == null ? null : { kind: 'cell', cell: c };
  }
  const cell = el?.closest<HTMLElement>('[data-drop-cell]');
  if (cell) return { kind: 'cell', cell: Number(cell.dataset.dropCell) };
  if (el?.closest('[data-drop-bench]')) return { kind: 'bench' };
  return null;
}
const sameTarget = (a: DropTarget, b: DropTarget) =>
  a === b || (!!a && !!b && a.kind === b.kind && (a.kind !== 'cell' || a.cell === (b as { cell: number }).cell));

export function useHeroDrag(scroller: RefObject<HTMLElement | null> | null, onDrop: (src: DragSource, target: DropTarget) => void,
  onStart?: (src: DragSource) => void, onLongPress?: (src: DragSource) => void, stage?: StageResolver) {
  const [drag, setDrag] = useState<DragSource | null>(null);
  const [over, setOver] = useState<DropTarget>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0, y: 0 });
  const pending = useRef<Pending | null>(null);
  const active = useRef<DragSource | null>(null);
  const overRef = useRef<DropTarget>(null);
  const endedAt = useRef(0);
  const raf = useRef(0);
  const cbs = useRef({ onDrop, onStart, onLongPress, stage });
  cbs.current = { onDrop, onStart, onLongPress, stage };
  const cleanup = useRef<() => void>(() => {});

  const moveGhost = () => {
    const g = ghost.current;
    if (g) g.style.transform = `translate(${pos.current.x}px, ${pos.current.y}px) translate(-50%, -112%) rotate(-4deg)`;
  };
  const retarget = () => {
    const t = targetAt(pos.current.x, pos.current.y, cbs.current.stage);
    if (!sameTarget(t, overRef.current)) { overRef.current = t; setOver(t); }
  };
  // Tự cuộn khi rê sát mép bên trong khung cuộn, ô đích tính lại theo vị trí ngón tay sau khi cuộn. Ngón tay ở ngoài khung
  // (đang ở dải tướng ghim dưới đáy, thanh trên) thì không cuộn.
  const edgeScroll = () => {
    raf.current = 0;
    const sc = scroller?.current;
    if (!active.current || !sc) return;
    const r = sc.getBoundingClientRect();
    const y = pos.current.y;
    const inside = y >= r.top && y <= r.bottom;
    const dy = !inside ? 0 : y < r.top + EDGE ? -EDGE_SPEED * (1 - (y - r.top) / EDGE)
      : y > r.bottom - EDGE ? EDGE_SPEED * (1 - (r.bottom - y) / EDGE) : 0;
    if (dy) {
      const before = sc.scrollTop;
      sc.scrollTop += dy;
      if (sc.scrollTop !== before) retarget();
    }
    raf.current = requestAnimationFrame(edgeScroll);
  };

  const activate = () => {
    const p = pending.current;
    if (!p) return;
    if (p.timer !== null) clearTimeout(p.timer);
    pending.current = null;
    active.current = p.src;
    overRef.current = null;
    setDrag(p.src);
    setOver(null);
    cbs.current.onStart?.(p.src);
    navigator.vibrate?.(8);
    retarget();
    raf.current = requestAnimationFrame(edgeScroll);
  };

  const finish = (drop: boolean) => {
    const src = active.current;
    const t = overRef.current;
    cleanup.current();
    if (src) {
      endedAt.current = performance.now();
      active.current = null;
      overRef.current = null;
      setDrag(null);
      setOver(null);
      if (drop) cbs.current.onDrop(src, t);
    }
  };

  useEffect(() => () => cleanup.current(), []);

  /** Cú chạm vừa kết thúc một lần kéo, một lần cuộn bằng chuột hay mở chi tiết nhanh thì bỏ qua click đi kèm. */
  const justDragged = () => performance.now() - endedAt.current < 350;

  /** Gắn vào phần tử kéo được. strip: phần tử nằm trong dải cuộn ngang, khóa theo trục (xem đầu file). */
  const bind = (src: DragSource, strip = false) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (pending.current || active.current) return;
      pos.current = { x: e.clientX, y: e.clientY };
      const p: Pending = { src, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, strip, timer: null, pan: null };
      pending.current = p;
      // Giữ yên đủ lâu: mở chi tiết nhanh, bỏ lượt kéo này, click đi kèm cũng bỏ.
      p.timer = window.setTimeout(() => {
        if (pending.current !== p) return;
        p.timer = null;
        cleanup.current();
        endedAt.current = performance.now();
        cbs.current.onLongPress?.(p.src);
      }, LONG_MS);
      const host = e.currentTarget as HTMLElement;

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== p.pointerId) return;
        pos.current = { x: ev.clientX, y: ev.clientY };
        if (active.current) { moveGhost(); retarget(); return; }
        if (p.pan) { p.pan.el.scrollLeft -= ev.clientX - p.pan.x; p.pan.x = ev.clientX; return; }
        const dx = Math.abs(ev.clientX - p.x0), dy = Math.abs(ev.clientY - p.y0);
        if (p.timer !== null && Math.hypot(dx, dy) > DIST) { clearTimeout(p.timer); p.timer = null; }
        if (!p.strip) { if (Math.hypot(dx, dy) > DIST) { activate(); moveGhost(); } return; }
        if (dy > DIST && dy > dx) { activate(); moveGhost(); return; }
        if (dx > HOLD_SLOP) {
          if (p.timer !== null) { clearTimeout(p.timer); p.timer = null; }
          const el = ev.pointerType === 'mouse' ? scrollParentX(host) : null;
          if (el) { p.pan = { el, x: ev.clientX }; endedAt.current = performance.now(); }
          else finish(false);
        }
      };
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== p.pointerId) return;
        // Vừa rê chuột cuộn dải thì click đi kèm không được tính là chạm tướng.
        if (p.pan) endedAt.current = performance.now();
        finish(true);
      };
      const onCancel = (ev: PointerEvent) => { if (ev.pointerId === p.pointerId) finish(false); };
      // Đang kéo thì chặn cuộn của trình duyệt (listener không passive, đăng ký trước touchmove đầu tiên).
      const onTouchMove = (ev: TouchEvent) => { if (active.current) ev.preventDefault(); };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      cleanup.current = () => {
        if (pending.current?.timer != null) clearTimeout(pending.current.timer);
        pending.current = null;
        if (raf.current) cancelAnimationFrame(raf.current);
        raf.current = 0;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('touchmove', onTouchMove);
        cleanup.current = () => {};
      };
    },
    // Ảnh trong thẻ không được kéo kiểu HTML5 (sẽ cướp con trỏ), giữ lâu không bật menu ảnh.
    onDragStart: (e: { preventDefault(): void }) => e.preventDefault(),
    onContextMenu: (e: { preventDefault(): void }) => { if (pending.current || active.current || justDragged()) e.preventDefault(); }
  });

  return { drag, over, ghost, pos, bind, justDragged };
}
