// Bản đồ màn Nhà cuộn dọc (màn Nhà ba lớp): Thành Thiên Thư trên núi sương, đọc
// public/ui/home/map.json (scene/mapData.ts). Mặt đất, công trình rời, mảnh động, sương phong ấn, giàn tre, người gác, hạt
// mùa và lọc màu vẽ trên một canvas Pixi (scene/HomeScene.ts); DOM chỉ giữ biển tên, chấm đỏ, bong bóng việc, vùng chạm
// (giữ data-testid, data-tutorial). Chưa có tranh thì vẽ nền tạm bằng CSS và ghim kiểu cũ theo FALLBACK_SPOTS.
// Cuộn: khung cuộn gốc của trình duyệt (chạm), chuột kéo được trên máy tính; một khối rỗng cao bằng bản đồ tạo quãng cuộn.
// Lớp dính cỡ khung nhìn chứa canvas và lớp DOM bản đồ; lớp DOM dời bằng transform theo scrollTop trong sự kiện scroll và
// cảnh Pixi đọc scrollTop trong khung vẽ, cả hai trước cùng một lần vẽ nên chữ không lệch tranh. Vị trí cuộn giữ lại khi rời
// Nhà rồi quay về. unlockFocus của store (UnlockPopup ghi): cuộn tới công trình, cảnh diễn mở khóa, rồi setUnlockFocus(null).
// Con rối đội hình (HomeCrew, ux-ambient) và sương trôi, chim (HomeFx) gắn vào lớp DOM bản đồ như trước; hạt mùa của HomeFx
// tắt (leaves 0) vì cảnh Pixi đã có hạt theo khung nhìn, lọc màu của HomeFx chỉ áp cho canvas con rối và nền tạm.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { buildingTextOf } from '@nxt/data';
import { useGame } from '../store';
import { homeSfx } from '../../audio';
import { motionOff } from '../../ambient/motion';
import { Building } from './Building';
import { buildingFor, BUILDINGS, FALLBACK_ROAD, FALLBACK_SPOTS } from './buildings';
import type { BuildingId, MapSpot } from './buildings';
import type { GameIconId } from '../components/GameIcon';
import { mountHomeCrew } from './HomeCrew';
import { mountHomeFx } from './HomeFx';
import { buildingBox, knownHomeMap, loadHomeMap, spotFrom } from './scene/mapData';
import type { HomeMap3 } from './scene/mapData';
import { HomeScene } from './scene/HomeScene';
import './home.css';

export interface MapEntry {
  id: BuildingId;
  open: boolean;
  status?: string;
  dot?: boolean;
  /** Icon bong bóng việc trên nóc khi có chấm đỏ (mặc định icon công trình). */
  bubble?: GameIconId;
  /** Nội dung thay ghim (rương treo máy). */
  seal?: ReactNode;
  tutorialOff?: boolean;
}

export interface HomeMapProps {
  entries: MapEntry[];
  /** Chạm công trình đã mở. Công trình khóa thì bản đồ tự hiện câu bảo trì. */
  onOpen: (id: BuildingId) => void;
  /** Tướng đội hình cho lớp con rối đi dạo. */
  crew: string[];
  /** Skin đang mặc của đội (nối dấu phẩy), đổi thì dựng lại đoàn tướng đi lại. */
  crewSkins?: string;
  /** Người mới: mở màn ở giữa quảng trường và cổng thành, vòng son ở cổng thành. */
  newbie: boolean;
  /** Giảm chuyển động: cuộn không trượt. */
  still: boolean;
  /** Câu bảo trì theo công trình (đã chọn một câu). */
  lockedLine: (id: BuildingId) => string;
}

/** Vị trí cuộn lần trước (px) để quay về Nhà không bị nhảy về giữa. */
let lastScroll: number | null = null;
const CLEAR_MS = 1500;
/** Khoảng trời trên và đất dưới bản đồ (px) để công trình sát mép cuộn ra khỏi lớp cố định (hồ sơ, ưu đãi, Chính tuyến). */
const PAD_TOP = 130;
const PAD_BOTTOM = 96;
/** Tâm vùng nhìn rõ giữa lớp cố định trên và dưới, tính từ đỉnh khung cuộn. */
const focusCenter = (h: number) => h / 2 + 50;
const TIP_MS = 2800;
/** Chạm công trình: chờ cảnh diễn phóng 104% rồi mới chuyển màn. */
const PRESS_MS = 120;

export function HomeMap({ entries, onOpen, crew, crewSkins = '', newbie, still, lockedLine }: HomeMapProps) {
  const [data, setData] = useState<HomeMap3 | null>(knownHomeMap());
  const scroller = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const crewHost = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<HomeScene | null>(null);
  const timers = useRef<number[]>([]);
  const [view, setView] = useState({ w: 0, h: 0 });
  const [tip, setTip] = useState<{ id: BuildingId; text: string } | null>(null);
  const [focusId, setFocusId] = useState<BuildingId | null>(null);
  const unlockFocus = useGame(s => s.unlockFocus);

  useEffect(() => {
    let live = true;
    void loadHomeMap().then(d => { if (live) setData(d); });
    return () => { live = false; };
  }, []);

  // Cỡ khung nhìn: đổi xoay máy, đổi cỡ cửa sổ thì tính lại cỡ bản đồ.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setView(v => (v.w === el.clientWidth && v.h === el.clientHeight ? v : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hasArt = !!data && data.tiles.length > 0;
  const size = useMemo(() => {
    if (!data || view.w === 0) return null;
    // Chưa có tranh: bản đồ tạm cao khoảng 1,9 màn. Có tranh: theo aspect, thấp quá thì phóng phủ.
    const aspect = hasArt ? data.aspect : Math.max(data.aspect, (1.9 * view.h) / view.w);
    let w = view.w;
    let h = w * aspect;
    const minH = view.h * 1.5;
    if (h < minH) { h = minH; w = h / aspect; }
    return { w, h, left: (view.w - w) / 2 };
  }, [data, view, hasArt]);

  // Đáy lớp cố định trên (hồ sơ, lưới ưu đãi của Home) tính từ đỉnh khung cuộn. Lưới ưu đãi có thể xuống hai hàng (Pass, Sự kiện)
  // nên đo thật thay vì số cứng; không thấy lưới thì giữ mặc định trong home.css.
  useLayoutEffect(() => {
    const el = scroller.current, layer = labels.current;
    const hud = el?.parentElement?.querySelector<HTMLElement>('.home-mid');
    if (!el || !layer || !hud) return;
    const measure = () => layer.style.setProperty('--hud-cut', `${Math.round(hud.getBoundingClientRect().bottom - el.getBoundingClientRect().top)}px`);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(hud);
    ro.observe(el);
    return () => ro.disconnect();
  }, [size !== null]);

  const spotOf = (id: BuildingId): MapSpot => (data && spotFrom(data, id)) ?? FALLBACK_SPOTS[id];

  // Lớp DOM bản đồ (và nền tạm) dời theo cuộn; gọi trong sự kiện scroll để cùng khung với cảnh Pixi.
  const sync = () => {
    const el = scroller.current;
    if (!el) return;
    const tf = `translate3d(0, ${PAD_TOP - el.scrollTop}px, 0)`;
    if (canvas.current) canvas.current.style.transform = tf;
    if (under.current) under.current.style.transform = tf;
  };
  useLayoutEffect(sync);

  // Lớp DOM nằm trong lớp dính nên scrollIntoView gốc (TutorialHost gọi trên vùng chạm) không cuộn bản đồ: thay bằng cuộn
  // khung cuộn sao cho công trình vào giữa vùng nhìn rõ (chỉ khi đang khuất một phần).
  useLayoutEffect(() => {
    const el = scroller.current, layer = canvas.current;
    if (!el || !layer || !size) return;
    for (const hit of layer.querySelectorAll<HTMLElement>('.hb-hit')) {
      hit.scrollIntoView = () => {
        const r = hit.getBoundingClientRect(), v = el.getBoundingClientRect();
        if (r.top >= v.top + 230 && r.bottom <= v.bottom - 150) return;
        const y = el.scrollTop + (r.top + r.bottom) / 2 - v.top - focusCenter(view.h);
        el.scrollTop = Math.max(0, Math.min(y, PAD_TOP + size.h + PAD_BOTTOM - view.h));
        sync();
      };
    }
  });

  // Mở màn: vị trí cũ nếu vừa rời Nhà; người mới nhìn quảng trường và cổng thành; còn lại theo startY.
  const placed = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !size) return;
    // Đổi cỡ (xoay máy, đổi cửa sổ): giữ đúng chỗ đang xem theo tỷ lệ bản đồ.
    if (placed.current !== null) {
      if (placed.current !== size.h) el.scrollTop = PAD_TOP + (el.scrollTop - PAD_TOP) * (size.h / placed.current);
      placed.current = size.h;
      sync();
      return;
    }
    placed.current = size.h;
    let top: number;
    if (lastScroll !== null) top = lastScroll;
    else if (newbie) {
      const a = spotOf('idle').y, b = spotOf('campaign').y;
      top = PAD_TOP + ((a + b * 2) / 3 / 100) * size.h - focusCenter(view.h);
    } else top = PAD_TOP + ((data?.startY ?? 50) / 100) * size.h - focusCenter(view.h);
    el.scrollTop = Math.max(0, Math.min(top, PAD_TOP + size.h + PAD_BOTTOM - view.h));
    sync();
  }, [size]);
  useEffect(() => () => { if (scroller.current) lastScroll = scroller.current.scrollTop; }, []);

  // Cảnh Pixi: dựng một lần khi có dữ liệu và cỡ, đổi cỡ thì resize (bề rộng bản đồ đổi thì cảnh tự dựng lại).
  const sceneEntries = entries.map(e => ({ id: e.id, open: e.open, dot: e.dot }));
  const layout = size ? { viewW: view.w, viewH: view.h, mapW: size.w, mapH: size.h, left: size.left, padTop: PAD_TOP } : null;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const entriesRef = useRef(sceneEntries);
  entriesRef.current = sceneEntries;
  useEffect(() => {
    const host = stage.current;
    if (!host || !data || !hasArt || !layoutRef.current) return;
    let dead = false;
    void HomeScene.create({
      map: data, host, layout: layoutRef.current, entries: entriesRef.current,
      scrollTop: () => scroller.current?.scrollTop ?? 0,
      onScroll: () => {}
    }).then(s => {
      if (dead) { s.destroy(); return; }
      scene.current = s;
      s.setEntries(entriesRef.current);
      if (import.meta.env.DEV) (window as unknown as { __homeScene: unknown }).__homeScene = s;
    });
    return () => { dead = true; scene.current?.destroy(); scene.current = null; };
  }, [data, hasArt, !!size]);
  useEffect(() => { if (layout) scene.current?.resize(layout); }, [view.w, view.h, size?.w, size?.h, size?.left]);
  const entryKey = sceneEntries.map(e => `${e.id}${e.open ? 1 : 0}${e.dot ? 1 : 0}`).join();
  useEffect(() => { scene.current?.setEntries(entriesRef.current); }, [entryKey]);

  // Mở khóa: cuộn tới công trình, cảnh diễn sương tan và nảy, xóa unlockFocus.
  useEffect(() => {
    if (!unlockFocus || !size) return;
    const b = buildingFor(unlockFocus);
    const { setUnlockFocus } = useGame.getState();
    if (!b) { setUnlockFocus(null); return; }
    const el = scroller.current;
    const y = PAD_TOP + (spotOf(b.id).y / 100) * size.h - focusCenter(view.h);
    el?.scrollTo({ top: Math.max(0, Math.min(y, PAD_TOP + size.h + PAD_BOTTOM - view.h)), behavior: still ? 'auto' : 'smooth' });
    setFocusId(b.id);
    homeSfx.unlock();
    setUnlockFocus(null);
    // Cảnh có thể chưa dựng xong (vừa vào Nhà từ popup mở khóa): đợi một nhịp rồi diễn.
    const play = (n = 0) => {
      if (scene.current) scene.current.unlock(b.id, CLEAR_MS);
      else if (n < 20) timers.current.push(window.setTimeout(() => play(n + 1), 150));
    };
    // Hẹn giờ không gắn vào cleanup của effect này: setUnlockFocus(null) chạy lại effect ngay và sẽ hủy chúng.
    timers.current.forEach(clearTimeout);
    timers.current = [window.setTimeout(() => setFocusId(null), 3200)];
    play();
  }, [unlockFocus, size]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (!tip) return;
    const t = window.setTimeout(() => setTip(null), TIP_MS);
    return () => clearTimeout(t);
  }, [tip]);

  // Lớp con rối (home-life): host phủ cả bản đồ, gắn lại khi đội hình đổi.
  const crewKey = crew.join(',') + '|' + crewSkins;
  useEffect(() => {
    const host = crewHost.current;
    if (!host || !size) return;
    const h = mountHomeCrew(host, crew);
    return () => h.destroy();
  }, [crewKey, !!size]);

  // Sương trôi và chim (HomeFx) trong lớp DOM bản đồ, dưới biển tên. Hạt mùa và lọc mặt đất do cảnh Pixi lo.
  useEffect(() => {
    const host = canvas.current;
    if (!host || !size) return;
    const fx = mountHomeFx(host, {
      top: 1, leaves: hasArt ? 0 : undefined,
      grade: () => [...host.querySelectorAll<HTMLElement>('.hl-crew-canvas'), ...(under.current ? [under.current] : [])]
    });
    return () => fx.destroy();
  }, [!!size, hasArt]);

  // Kéo bằng chuột trên máy tính (chạm dùng cuộn gốc). Kéo quá 6 px thì nuốt cú click kế tiếp.
  const drag = useRef<{ y: number; top: number; moved: boolean } | null>(null);
  const swallow = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !scroller.current) return;
    drag.current = { y: e.clientY, top: scroller.current.scrollTop, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !scroller.current) return;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dy) > 6) d.moved = true;
    if (d.moved) scroller.current.scrollTop = d.top - dy;
  };
  const onPointerUp = () => {
    if (drag.current?.moved) swallow.current = true;
    drag.current = null;
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (swallow.current) { swallow.current = false; e.stopPropagation(); e.preventDefault(); }
  };

  const tap = (en: MapEntry) => {
    if (en.open) {
      homeSfx.pin(en.id);
      setTip(null);
      const s = scene.current;
      if (s && !still && !motionOff() && data?.buildings[en.id]?.art) {
        s.press(en.id);
        window.setTimeout(() => onOpen(en.id), PRESS_MS);
      } else onOpen(en.id);
      return;
    }
    homeSfx.locked();
    setTip(t => (t?.id === en.id ? null : { id: en.id, text: lockedLine(en.id) }));
  };

  const byId = new Map(entries.map(e => [e.id, e]));

  return (
    <div ref={scroller} className={`home-map no-scrollbar ${still ? 'is-still' : ''}`} data-testid="home-map"
      onScroll={sync} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={onPointerUp}
      onClickCapture={onClickCapture}>
      {size && (
        <>
          <div ref={stage} className="home-stage" style={{ height: view.h, marginBottom: -view.h }}>
            {!hasArt && (
              <div ref={under} className="home-map-under" style={{ width: size.w, height: size.h, left: size.left }}>
                <FallbackArt spotOf={spotOf} paths={data?.paths} />
              </div>
            )}
            {/* Lớp che chữ: biển tên, bong bóng, ghim mờ dần khi trôi vào dải lớp cố định trên (--hud-cut), không chồng chữ lên hàng ưu đãi. */}
            <div ref={labels} className="home-map-labels">
            <div ref={canvas} className="home-map-canvas" style={{ width: size.w, height: size.h, left: size.left }}>
              <div ref={crewHost} className="home-crew-host" />
              {BUILDINGS.map(b => {
                const en = byId.get(b.id);
                if (!en) return null;
                const art = data?.buildings[b.id];
                const box = hasArt && art?.art && data ? buildingBox(data, b.id) : null;
                return (
                  <Building key={b.id} def={b} box={box} spot={spotOf(b.id)} labelAt={art?.label} bubbleAt={art?.bubble}
                    name={buildingTextOf(b.textKey).name} bubble={en.bubble}
                    open={en.open} status={en.status} dot={en.dot} seal={en.seal} tutorialOff={en.tutorialOff}
                    placeholder={!hasArt} focus={focusId === b.id}
                    tip={tip?.id === b.id ? tip.text : null} beacon={newbie && b.id === 'campaign'}
                    onTap={() => tap(en)} />
                );
              })}
            </div>
            </div>
          </div>
          <div className="home-map-sheet" style={{ height: PAD_TOP + size.h + PAD_BOTTOM }} />
        </>
      )}
    </div>
  );
}

/** Tranh tạm khi chưa có map.json: núi xa nhạt, sương ngang, con đường giấy nối công trình. Chỉ là chỗ đứng cho ghim. */
function FallbackArt({ spotOf, paths }: { spotOf: (id: BuildingId) => MapSpot; paths?: [number, number][][] }) {
  // Có paths ở map.json thì vẽ theo đó (đường thẳng gãy khúc đã đủ dày đặc); không thì nối công trình theo FALLBACK_ROAD.
  const road = useMemo(() => {
    if (paths?.length) return paths.map(p => p.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ')).join(' ');
    const pts = FALLBACK_ROAD.map(id => spotOf(id));
    let d = '';
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!;
      const my = (a.y + b.y) / 2;
      d += `M${a.x} ${a.y} C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y} `;
    }
    return d;
  }, [spotOf, paths]);
  return (
    <div className="home-map-fallback" aria-hidden>
      <span className="hmf-mount is-far" />
      <span className="hmf-mount is-near" />
      <span className="hmf-band" style={{ top: '22%' }} />
      <span className="hmf-band is-alt" style={{ top: '44%' }} />
      <span className="hmf-plaza" style={{ top: `${spotOf('idle').y}%` }} />
      <span className="hmf-wall" style={{ top: `${spotOf('campaign').y}%` }} />
      <svg className="hmf-road" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path className="is-edge" d={road} vectorEffect="non-scaling-stroke" />
        <path d={road} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
