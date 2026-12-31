// Cảnh sân dùng chung cho khu của mình (Dorm.tsx) và khu của bạn (DormVisit.tsx), vẽ hoàn toàn từ DormCard. Mỗi lần mở dựng một
// cảnh Pixi, rời màn thì hủy cả cảnh lẫn con rối.
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import type { DormCard } from '@nxt/core';
import { content, dormData, dormDecor } from '@nxt/data';
import type { DormStationId } from '@nxt/data';
import { tRaw } from '../../../i18n';
import { nextBark } from '../../../story/barks';
import { nextTapLine } from '../../../story/homeBanter';
import { Backdrop, StationArt } from './Backdrop';
import { DecorLayer } from './Furniture';
import { STATION_X, YARD_SIZE, YARD_SLOTS } from './layout';
import { mountDormScene } from './scene';
import type { CrewMember, DormSceneHandle } from './scene';
import { snapshotYard } from './snapshot';

const any = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

/** Câu khi chạm: người đang có ca hay nói chuyện trạm, còn lại dùng giọng riêng của tướng. */
function lineOf(id: string, st: DormStationId | undefined): string {
  const act = st ? tRaw<string[]>(`dorm.stations.${st}.act`) : undefined;
  if (act && Math.random() < 0.5) return any(act);
  return nextBark(id, any(['enter', 'win', 'upgrade'] as const)) ?? nextTapLine();
}

/** Hai người rảnh đầu tiên ngồi vào mỗi món có chỗ ngồi đang bày. */
function seated({ put, crew }: DormCard): CrewMember[] {
  const pairs = Object.entries(put).flatMap(([slot, item]) => {
    const pose = dormDecor(item)?.pair, at = YARD_SLOTS[slot];
    return pose && at ? [{ pose, at, size: YARD_SIZE[item] ?? 1 }] : [];
  });
  const free = crew.filter(m => !m.st);
  return crew.map((m): CrewMember => {
    const i = free.indexOf(m), p = i < 0 ? undefined : pairs[Math.floor(i / 2)];
    if (!p || free.length < 2 * Math.floor(i / 2) + 2) return m;
    return { ...m, seat: { x: p.at.x, y: p.at.foot + 0.015, side: i % 2 ? 1 : -1, size: p.size, pose: p.pose } };
  });
}

export interface StageHandle {
  lane: () => HTMLDivElement | null;
  snapshot: (w: number, h: number) => Promise<HTMLCanvasElement>;
}

export function DormStage({ card, focus, edit = false, sign, onStation, onGift, onReady, yard, children, handle }: {
  card: DormCard;
  /** Trạm nằm giữa màn lúc mở. */
  focus: DormStationId;
  edit?: boolean;
  /** Nội dung biển của trạm. */
  sign: (id: DormStationId) => ReactNode;
  /** Thiếu là chỉ xem. */
  onStation?: (id: DormStationId) => void;
  onGift?: (id: string) => void;
  onReady: (n: number) => void;
  /** Lớp thêm trong sân, cuộn theo sân. */
  yard?: ReactNode;
  children?: ReactNode;
  handle?: Ref<StageHandle>;
}) {
  const root = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), lane = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLDivElement | null>(null), houses = useRef<HTMLDivElement | null>(null);
  const scene = useRef<DormSceneHandle | null>(null);
  const [first] = useState(focus);
  const known = card.crew.filter(m => content.heroes[m.id]);
  const crewKey = JSON.stringify([known, card.put]);
  const crew = useMemo(() => seated({ ...card, crew: known }), [crewKey]);

  useEffect(() => {
    const box = lane.current!, host = world.current!;
    const s = mountDormScene(host, box, { line: lineOf, ...(onGift ? { onGift } : {}), onReady });
    scene.current = s;
    if (import.meta.env.DEV) (window as unknown as { __dorm: unknown }).__dorm = s;
    const shift = () => {
      if (sky.current) sky.current.style.transform = `translate3d(${(-box.scrollLeft * 0.15).toFixed(1)}px, 0, 0)`;
      if (houses.current) houses.current.style.transform = `translate3d(${(-box.scrollLeft * 0.55).toFixed(1)}px, 0, 0)`;
    };
    box.scrollLeft = STATION_X[first] * host.clientWidth - box.clientWidth / 2;
    shift();
    box.addEventListener('scroll', shift, { passive: true });
    return () => { box.removeEventListener('scroll', shift); s.destroy(); scene.current = null; };
  }, []);
  useEffect(() => scene.current?.setCrew(crew), [crew]);

  useImperativeHandle(handle, () => ({
    lane: () => lane.current,
    snapshot: (w, h) => (scene.current ? snapshotYard(root.current!, world.current!, lane.current!, scene.current, w, h) : Promise.reject(new Error('Sân chưa dựng xong')))
  }), []);

  return (
    <div ref={root} className={`dm-scene ${edit ? 'is-edit' : ''}`}>
      <Backdrop name="sky" innerRef={el => { sky.current = el; }} />
      <Backdrop name="houses" innerRef={el => { houses.current = el; }} />
      <div ref={lane} className="dm-lane no-scrollbar" data-testid="dorm-lane">
        <div ref={world} className="dm-world">
          <Backdrop name="yard" />
          <DecorLayer put={card.put} />
          {dormData.stations.map(({ id }) => {
            const inside = <><span className="dm-sign">{sign(id)}</span><StationArt id={id} busy={card.busy.includes(id)} /></>;
            const p = { className: 'dm-station', style: { left: `${STATION_X[id] * 100}%` }, 'data-testid': `dorm-station-${id}` };
            return onStation ? <button key={id} type="button" disabled={edit} onClick={() => onStation(id)} {...p}>{inside}</button> : <div key={id} {...p}>{inside}</div>;
          })}
          {yard}
        </div>
      </div>
      {children}
    </div>
  );
}

/** Nút hình ở đầu sân: icon trên, chữ dưới. */
export function YardTool({ icon, label, onClick, testId, dot, disabled }: { icon: string; label: string; onClick: () => void; testId: string; dot?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" className="dv-tool" onClick={onClick} disabled={disabled} data-testid={testId}>
      <img src={icon} alt="" width={40} height={40} draggable={false} />
      <span>{label}</span>
      {dot}
    </button>
  );
}
