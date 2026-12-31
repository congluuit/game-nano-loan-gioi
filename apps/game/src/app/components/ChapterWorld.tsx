// Chiến dịch tiểu thế giới (16). Thay ChapterMap: mỗi chương một tranh
// 780x1040 (public/ui/world/chNN.webp) vẽ ở 390x520 CSS (bề ngang khung, tỉ lệ 3:4), 30 ải gộp thành 10 mốc đặt theo
// packages/data/src/campaign_world.json (phần trăm tranh). Mốc đã qua có dấu triện son, mốc hiện tại có cờ phất, vòng mực thở
// và chân dung tướng đầu đội đứng cạnh, mốc chưa tới phủ sương mỏng kèm ổ khóa nhỏ. Chạm mốc nào cũng xổ ba hạt ngọc (ba ải của
// mốc, ải hiện tại to hơn, data-testid stage-<label>); chạm hạt chọn ải để Campaign hiện khung xem trước. Mốc và ải chưa tới vẫn
// chọn được để xem trước thưởng, khung xem trước khóa nút Vào ải.
// Rương chương (ChestFx) treo ở chest của JSON, một rương cho cả ba mốc 10, 20, 30: hiện rương sắp tới hoặc đang chờ nhận
// (data-testid chest-<at>), ba chấm dưới rương là số rương đã nhận.
// Đổi chương: vuốt ngang trên tranh (ngưỡng 40px, pointer events, tranh theo ngón tay) hoặc núm hai bên tiêu đề; tranh mới trượt
// vào như lật trang 0,25 giây, tranh cũ trượt ra. Chương khóa (ngày mở hay chưa qua chương trước) vẫn xem được tranh xám kèm
// lý do. Tinh Anh: cùng tranh lọc tông đêm, ba mốc son ở chỗ ba ải Tinh Anh (mốc của ải 10, 20, 30), không mốc thường.
// Sống: hai lớp sương fx-mist-layer trôi lệch tốc, khói bốc ở công trình boss và mốc boss nhỏ kế tiếp (spawnParticles), đàn chim
// bay ngang 20 giây một lần, cờ fx-sway, vòng mực fx-breathe. Vừa thắng ải (mở màn thấy số ải đã qua tăng so với lần xem trước,
// ghi trong sessionStorage): chân dung đi từ mốc cũ sang mốc mới 0,8 giây rồi dấu triện dập lên mốc vừa qua. Màn kết quả trận
// vẫn tự hiện thưởng ở BattleScreen nên ở đây không có popup chờ. Đứng yên khi html.motion-off (lớp fx-* tự dừng, phần riêng
// dừng bằng .motion-off ở chapter-world.css), không spawn khói và không đi khi useMotionOff. Vừa sang chương mới thì đi từ lối
// vào đường mòn (stand của JSON) tới mốc 1; qua hết chương thì đứng cạnh công trình boss.
// Tranh chưa về (404) thì dựng tranh tạm: nền trận bg/chNN.webp tối cộng đường mòn SVG nối 10 mốc. Có marks.webp (sheet 4 ô:
// cờ, triện, hạt ngọc, ổ khóa) thì mốc dùng ảnh, chưa có thì vẽ CSS.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as RPointerEvent, ReactNode } from 'react';
import type { ChapterStatus, EliteChapterView } from '@nxt/core';
import { CHAPTERS, stageDef, worldNodeOf, worldNodeStages, WORLD_NODES } from '@nxt/data';
import type { WorldChapter, WorldNode, WorldPoint } from '@nxt/data';
import { Portrait, uiSfx } from './ui';
import { ChestFx } from './ChestFx';
import { spawnParticles, useMotionOff } from './motion';
import { assetUrl } from '../../assets/url';
import './chapter-world.css';

export interface WorldLock {
  /** Lý do khóa ("Chương 13 mở ngày 20/12", "Qua ải 3-30 để mở chương 4"). */
  text: string;
  /** Ngày mở dd/mm khi khóa theo ngày (dấu son to giữa tranh). */
  date: string | null;
}

export interface ChapterWorldProps {
  chapter: number;
  world: WorldChapter;
  status: ChapterStatus;
  mode: 'story' | 'elite';
  /** Chương chưa vào được: tranh xám, không mốc nào chạm được. */
  lock: WorldLock | null;
  /** Ải đang chọn (số thứ tự toàn chiến dịch). */
  selected: number | null;
  onSelect: (stage: number) => void;
  /** Bấm rương chương at (10, 20, 30). */
  onChest: (at: number) => void;
  /** Tướng đầu đội chiến dịch. */
  leader?: string;
  /** Vuốt đổi chương: dir 1 là chương sau. Trả false khi không đổi được (tranh bật về). */
  onSwipe: (dir: 1 | -1) => boolean;
  /** Tinh Anh: ba ải của chương (mốc son theo at). */
  elite?: EliteChapterView;
  /** Hàng đầu (đổi chương, tên, tiến độ) viết trên trời sương của tranh. */
  head?: ReactNode;
  /** Ô nổi ở góc tranh (ô bảng Vượt Ải), nằm ngoài trang lật nên không trượt theo khi đổi chương. */
  corner?: ReactNode;
}

const SEEN_KEY = 'nxt.world.seen';
const pct = (p: WorldPoint): CSSProperties => ({ left: `${p.x}%`, top: `${p.y}%` });
const NODE_W: Record<WorldNode['kind'], number> = { camp: 15, mini: 17, boss: 24 };

/** Ảnh đã thử tải trong phiên: true có, false lỗi; đổi chương qua lại không nháy. */
const seen = new Map<string, boolean>();
function useImageOk(url: string | null) {
  const [ok, setOk] = useState(() => (url ? seen.get(url) ?? null : false));
  useEffect(() => {
    if (!url) { setOk(false); return; }
    const known = seen.get(url);
    setOk(known ?? null);
    if (known !== undefined) return;
    let alive = true;
    const im = new Image();
    im.onload = () => { seen.set(url, true); if (alive) setOk(true); };
    im.onerror = () => { seen.set(url, false); if (alive) setOk(false); };
    im.src = url;
    return () => { alive = false; };
  }, [url]);
  return ok;
}

/** Đường cong Catmull-Rom qua các điểm (đơn vị viewBox 100 x 133,3). */
function trailPath(pts: WorldPoint[]) {
  const p = pts.map(q => ({ x: q.x, y: (q.y * 4) / 3 }));
  if (p.length === 0) return '';
  let d = `M${p[0]!.x} ${p[0]!.y}`;
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[i - 1] ?? p[i]!, p1 = p[i]!, p2 = p[i + 1]!, p3 = p[i + 2] ?? p2;
    d += ` C${(p1.x + (p2.x - p0.x) / 6).toFixed(2)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(2)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(2)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function readSeen(): number | null {
  try { const v = sessionStorage.getItem(SEEN_KEY); return v === null ? null : Number(v); } catch { return null; }
}
function writeSeen(n: number) {
  try { sessionStorage.setItem(SEEN_KEY, String(n)); } catch { /* chế độ riêng tư: bỏ qua */ }
}

/** Bán kính (px ở khung 390x520) coi là thân địa danh của mốc, để chân dung không đứng đè. */
const LANDMARK_R: Record<WorldNode['kind'], number> = { camp: 30, mini: 34, boss: 50 };
const PX = (dx: number, dy: number) => Math.hypot((dx * 390) / 100, (dy * 520) / 100);

/**
 * Chỗ chân dung tướng đầu đội đứng cạnh mốc k (1 đến 10): thử lần lượt các điểm hai bên (ưu tiên phía giữa tranh), hơi thấp hơn
 * mốc, chấm điểm theo khoảng cách từ mặt chân dung (tâm cao hơn chân 17px, bán kính 20px) tới thân các địa danh khác, địa danh
 * của chính mốc, rương và ba hạt ngọc của mốc; lấy điểm đầu tiên đủ thoáng, không có thì điểm thoáng nhất.
 */
export function standPoint(world: WorldChapter, k: number): WorldPoint {
  const n = world.nodes[k - 1]!;
  const obs: { x: number; y: number; r: number }[] = world.nodes.map((o, i) => ({ x: o.x, y: o.y, r: i === k - 1 ? 24 : LANDMARK_R[o.kind] }));
  obs.push({ x: world.chest.x, y: world.chest.y, r: 34 });
  const gy = n.y + (n.y < 30 ? 9 : -9.5);
  for (const dx of [-11, 0, 11]) obs.push({ x: n.x + dx, y: gy + (dx === 0 ? Math.sign(gy - n.y) * 2 : 0), r: 20 });
  const toward = n.x < 50 ? 1 : -1;
  const cands: WorldPoint[] = [];
  // Công trình boss rộng gần nửa tranh: chân dung đứng trước bậc, thấp hơn ba hạt ngọc, không đứng ngang mái.
  const offs = n.kind === 'boss'
    ? [[17, 19], [21, 16], [12, 22], [25, 13]] as const
    : [[12, 5], [12, 1], [14, 8], [10, 10], [15, -2], [9, 13], [17, 4], [6, 15]] as const;
  for (const [dx, dy] of offs) {
    for (const side of [toward, -toward]) cands.push({ x: Math.min(93, Math.max(7, n.x + side * dx)), y: Math.min(96, Math.max(18, n.y + dy)) });
  }
  const score = (p: WorldPoint) => Math.min(...obs.map(o => PX(p.x - o.x, p.y - (17 * 100) / 520 - o.y) - o.r - 20));
  let best = cands[0]!, bestS = -Infinity;
  for (const c of cands) {
    const sc = score(c);
    if (sc >= 4) return c;
    if (sc > bestS) { best = c; bestS = sc; }
  }
  return best;
}

function LockGlyph() {
  return (
    <svg className="cw-lock-svg" viewBox="0 0 12 14" aria-hidden="true">
      <path d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" strokeWidth="1.8" />
      <rect x="1.2" y="5.8" width="9.6" height="7.4" rx="1.8" />
    </svg>
  );
}

function Birds() {
  return (
    <div className="cw-birds" aria-hidden>
      <svg viewBox="0 0 60 22" className="cw-birds-svg">
        <path d="M2 10 Q6 5 10 10 Q14 5 18 10" />
        <path d="M22 4 Q25.5 0 29 4 Q32.5 0 36 4" />
        <path d="M38 15 Q41 11 44 15 Q47 11 50 15" />
      </svg>
    </div>
  );
}

export function ChapterWorld({ chapter, world, status, mode, lock, selected, onSelect, onChest, leader, onSwipe, elite, head, corner }: ChapterWorldProps) {
  const still = useMotionOff();
  const story = mode === 'story';
  const artUrl = assetUrl(`/${world.art}`);
  const artOk = useImageOk(artUrl);
  const fallbackUrl = assetUrl(`/${CHAPTERS[chapter - 1]?.bg ?? 'bg/ch01.webp'}`);
  const marksOk = useImageOk(assetUrl('/ui/world/marks.webp'));

  const cleared = status.first - 1 + status.clearedInChapter;
  const curIdx = status.current !== null ? status.current - status.first + 1 : null;
  const curNode = curIdx !== null ? worldNodeOf(curIdx) : status.done ? WORLD_NODES + 1 : 0;
  const nodeState = (k: number) => (lock ? 'is-locked' : k < curNode ? 'is-done' : k === curNode ? 'is-current' : 'is-locked');

  // Mốc đang xổ ba hạt ngọc: theo ải đang chọn, không thì mốc hiện tại.
  const selNode = selected !== null && selected >= status.first && selected <= status.last ? worldNodeOf(selected - status.first + 1) : null;
  const [openNode, setOpenNode] = useState<number | null>(() => (lock || !story ? null : selNode ?? (curNode <= WORLD_NODES ? curNode : null)));
  useEffect(() => { if (selNode !== null) setOpenNode(selNode); }, [selNode]);
  // Số ải đã qua đổi khi màn đang mở (lab, nhận thưởng): mốc xổ theo mốc hiện tại mới.
  const firstCur = useRef(curNode);
  useEffect(() => {
    if (firstCur.current === curNode) return;
    firstCur.current = curNode;
    if (!lock && story) setOpenNode(curNode <= WORLD_NODES ? curNode : null);
  }, [curNode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Con rối đi: so số ải đã qua với lần xem trước trong phiên.
  const standAt = (): WorldPoint | null => {
    if (lock || !story) return null;
    return standPoint(world, Math.min(Math.max(curNode, 1), WORLD_NODES));
  };
  const target = standAt();
  const [walk, setWalk] = useState<{ from: WorldPoint; stamp: number } | null>(() => {
    const prev = readSeen();
    if (prev === null || still || !target || prev >= cleared || cleared - prev > 3) return null;
    const prevIdx = prev + 1 - status.first + 1;
    // Vừa qua boss chương trước: đi từ lối vào đường mòn (stand) tới mốc 1.
    if (prevIdx < 1) return { from: world.stand, stamp: 0 };
    if (prevIdx > 30) return null;
    const fromNode = worldNodeOf(prevIdx);
    if (fromNode === curNode) return null;
    return { from: standPoint(world, fromNode), stamp: fromNode };
  });
  const [walking, setWalking] = useState(false);
  useEffect(() => { writeSeen(cleared); }, [cleared]);
  useEffect(() => {
    if (!walk) return;
    // Chờ trình duyệt vẽ chỗ cũ (lúc màn trượt vào) rồi mới đổi left, top (transition 0,8 giây).
    const t1 = window.setTimeout(() => setWalking(true), 220);
    const t2 = window.setTimeout(() => setWalk(null), 1700);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pupAt = walk && !walking ? walk.from : target;

  // Lắc nhẹ mốc chưa tới khi chạm (vẫn mở để xem trước thưởng).
  const [shake, setShake] = useState<number | null>(null);
  const shakeT = useRef(0);
  useEffect(() => () => window.clearTimeout(shakeT.current), []);

  // Rương chương: một rương cho ba mốc, hiện rương chờ nhận, không thì rương sắp tới, hết thì rương cuối đã nhận.
  const chest = status.chests.find(c => c.ready) ?? status.chests.find(c => !c.claimed) ?? status.chests[status.chests.length - 1];
  const [opening, setOpening] = useState<number | null>(null);
  const openT = useRef(0);
  useEffect(() => () => window.clearTimeout(openT.current), []);

  // Khói: công trình boss chương (chưa qua) và mốc boss nhỏ kế tiếp; một hai điểm phát, gỡ khi đổi chương.
  const smokeA = useRef<HTMLSpanElement>(null);
  const smokeB = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (still || lock) return;
    const offs: (() => void)[] = [];
    if (smokeA.current) offs.push(spawnParticles(smokeA.current, 'smoke', 3, { spread: 60 }));
    if (smokeB.current) offs.push(spawnParticles(smokeB.current, 'smoke', 2, { spread: 40 }));
    return () => offs.forEach(f => f());
  }, [chapter, still, !!lock, story]); // eslint-disable-line react-hooks/exhaustive-deps
  const miniNext = world.nodes.findIndex((n, i) => n.kind === 'mini' && i + 1 >= curNode);

  // Vuốt đổi chương, lật trang
  const view = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; dx: number; on: boolean } | null>(null);
  const moved = useRef(false);
  const prevCh = useRef(chapter);
  const prevArt = useRef<string>(artOk ? artUrl : fallbackUrl);
  const [turn, setTurn] = useState<{ dir: 1 | -1; art: string; n: number } | null>(null);
  useLayoutEffect(() => {
    if (prevCh.current === chapter) return;
    const dir = chapter > prevCh.current ? 1 : -1;
    prevCh.current = chapter;
    setOpenNode(lock || !story ? null : curNode <= WORLD_NODES ? curNode : null);
    if (still) return;
    setTurn(t => ({ dir, art: prevArt.current, n: (t?.n ?? 0) + 1 }));
    const tm = window.setTimeout(() => setTurn(null), 280);
    return () => window.clearTimeout(tm);
  }, [chapter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { prevArt.current = artOk ? artUrl : fallbackUrl; }, [artOk, artUrl, fallbackUrl]);

  const setDragX = (dx: number) => { if (page.current) page.current.style.transform = dx ? `translateX(${dx}px)` : ''; };
  const onDown = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, on: false };
    moved.current = false;
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) {
        if (Math.abs(dy) > 12) drag.current = null; // cuộn dọc, thôi theo
        return;
      }
      d.on = true;
      moved.current = true;
      try { view.current?.setPointerCapture(e.pointerId); } catch { /* con trỏ đã nhả */ }
      page.current?.classList.add('is-drag');
    }
    d.dx = dx;
    setDragX(dx * 0.55);
  };
  const onUp = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || !d.on) return;
    page.current?.classList.remove('is-drag');
    setDragX(0);
    if (Math.abs(d.dx) >= 40) onSwipe(d.dx < 0 ? 1 : -1);
  };
  const onCancel = () => {
    drag.current = null;
    page.current?.classList.remove('is-drag');
    setDragX(0);
  };

  const pick = (n: number) => { uiSfx(); onSelect(n); };
  const tapNode = (k: number) => {
    if (lock) return;
    const st = nodeState(k);
    if (st === 'is-locked') {
      setShake(k);
      window.clearTimeout(shakeT.current);
      shakeT.current = window.setTimeout(() => setShake(null), 420);
    }
    uiSfx();
    if (openNode === k) { setOpenNode(null); return; }
    setOpenNode(k);
    // Mốc hiện tại chọn ải đang đánh; mốc đã qua chọn ải cuối của mốc (đánh lại); mốc chưa tới chọn ải boss nếu mốc có boss
    // (xem trước thưởng boss), không thì ải cuối.
    const stages = worldNodeStages(k);
    const bossIdx = st === 'is-locked' ? stages.find(i => stageDef(status.first + i - 1).boss) : undefined;
    const idx = k === curNode && curIdx !== null ? curIdx : bossIdx ?? stages[2]!;
    onSelect(status.first + idx - 1);
  };

  // Vẽ
  const trail = useMemo(() => trailPath([{ x: world.nodes[0]!.x, y: 100 }, ...world.nodes]), [world]);
  const doneTrail = useMemo(
    () => (curNode >= 2 ? trailPath([{ x: world.nodes[0]!.x, y: 100 }, ...world.nodes.slice(0, Math.min(curNode, WORLD_NODES))]) : ''),
    [world, curNode]
  );
  const placeholder = artOk === false;
  const bgUrl = placeholder ? fallbackUrl : artUrl;
  const eliteMarks = !story && elite ? elite.stages.map(s => ({ s, node: world.nodes[worldNodeOf(s.at) - 1]! })) : [];

  const gems = (k: number) => {
    const n = world.nodes[k - 1]!;
    const below = n.y < 30;
    return worldNodeStages(k).map((idx, j) => {
      const sn = status.first + idx - 1;
      const s = stageDef(sn);
      const done = sn <= cleared;
      const cur = sn === status.current;
      const p = { x: n.x + (j - 1) * 11, y: n.y + (below ? 9 : -9.5) + (j === 1 ? (below ? 2 : -2) : 0) };
      return (
        <button key={sn} type="button" data-sfx="none" onClick={() => pick(sn)} style={{ ...pct(p), ['--gi' as string]: j }}
          data-testid={`stage-${s.label}`} aria-label={`Ải ${s.label}`}
          className={`cw-gem ${done ? 'is-done' : cur ? 'is-current' : 'is-locked'} ${s.boss ? 'is-boss' : ''} ${selected === sn ? 'is-selected' : ''}`}>
          <span className="cw-gem-in num">{s.idx}</span>
        </button>
      );
    });
  };

  return (
    <div className={`cw ${story ? 'is-story' : 'is-elite'} ${lock ? 'is-gated' : ''} ${marksOk ? 'has-marks' : ''} ${still ? 'is-still' : ''}`}
      style={marksOk ? { ['--cw-marks' as string]: `url(${assetUrl('/ui/world/marks.webp')})` } : undefined}>
      <div ref={view} className="cw-view" data-testid="chapter-map" data-chapter={chapter} data-art={placeholder ? 'placeholder' : artOk ? 'art' : 'loading'}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onCancel}
        onClickCapture={e => { if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; } }}>
        {turn && <div key={`l${turn.n}`} className={`cw-leave ${turn.dir > 0 ? 'to-left' : 'to-right'}`} style={{ backgroundImage: `url(${turn.art})` }} aria-hidden />}
        <div key={chapter} ref={page} className={`cw-page ${turn ? (turn.dir > 0 ? 'in-right' : 'in-left') : ''}`}>
          <div className={`cw-art ${placeholder ? 'is-placeholder' : ''} ${artOk !== null ? 'is-ready' : ''}`} style={{ backgroundImage: `url(${bgUrl})` }} aria-hidden />
          {placeholder && (
            <svg className="cw-trail" viewBox="0 0 100 133.333" preserveAspectRatio="none" aria-hidden>
              <path d={trail} className="cw-trail-edge" vectorEffect="non-scaling-stroke" />
              <path d={trail} className="cw-trail-road" vectorEffect="non-scaling-stroke" />
              {doneTrail && story && !lock && <path d={doneTrail} className="cw-trail-done" vectorEffect="non-scaling-stroke" />}
            </svg>
          )}
          <div className="fx-mist-layer cw-mist" aria-hidden><i /></div>
          <div className="fx-mist-layer cw-mist is-2" aria-hidden><i /></div>
          {!lock && <Birds />}
          {!lock && story && !status.done && <span ref={smokeA} className="cw-smoke" style={pct({ x: world.nodes[9]!.x, y: world.nodes[9]!.y - 6 })} aria-hidden />}
          {!lock && story && miniNext >= 0 && <span ref={smokeB} className="cw-smoke is-small" style={pct({ x: world.nodes[miniNext]!.x, y: world.nodes[miniNext]!.y - 4 })} aria-hidden />}

          {story && world.nodes.map((n, i) => {
            const k = i + 1;
            const st = nodeState(k);
            const w = n.w ?? NODE_W[n.kind];
            const stamp = walk && walk.stamp === k;
            return (
              <button key={k} type="button" data-sfx="none" onClick={() => tapNode(k)} data-testid={`world-node-${k}`} aria-label={`Mốc ${k}`}
                style={{ ...pct(n), ['--nw' as string]: `${w}%` }}
                className={`cw-node is-${n.kind} ${st} ${openNode === k ? 'is-open' : ''} ${shake === k ? 'is-shake' : ''} ${stamp ? 'is-stamp' : ''}`}>
                {st === 'is-done' && <span className="cw-seal"><span className="cw-seal-n num">{k}</span></span>}
                {st === 'is-current' && <>
                  <span className="cw-ring fx-breathe" />
                  <span className="cw-flag fx-sway" aria-hidden><i /></span>
                  <span className="cw-cur-n num">{k}</span>
                </>}
                {st === 'is-locked' && <span className="cw-fog"><LockGlyph /></span>}
                {n.kind === 'boss' && st !== 'is-done' && <span className="cw-tag">Boss</span>}
              </button>
            );
          })}

          {story && !lock && openNode !== null && <div className="cw-gems" key={`g${openNode}`}>{gems(openNode)}</div>}

          {pupAt && leader && (
            <span className={`cw-me ${walking ? 'is-walking' : ''}`} style={pct(pupAt)} data-testid="world-me" aria-hidden>
              <span className="cw-me-shadow" />
              <Portrait heroId={leader} className="cw-me-face" />
            </span>
          )}

          {story && !lock && chest && (
            <button type="button" data-sfx="none" data-testid={`chest-${chest.at}`} style={pct(world.chest)}
              className={`cw-chest ${chest.claimed ? 'is-claimed' : chest.ready ? 'is-ready' : 'is-wait'} ${opening === chest.at ? 'is-opening' : ''}`}
              onClick={() => {
                uiSfx(chest.ready ? 'confirm' : 'click');
                if (chest.ready && !still) {
                  setOpening(chest.at);
                  window.clearTimeout(openT.current);
                  openT.current = window.setTimeout(() => setOpening(null), 1300);
                }
                onChest(chest.at);
              }}>
              <ChestFx phase={opening === chest.at ? 'open' : chest.claimed ? 'empty' : chest.ready ? 'wait' : 'idle'} amp={1.2} still={still} />
              <span className="cw-chest-label">{chest.claimed ? 'Đã nhận' : chest.ready ? 'Nhận' : `Ải ${chest.at}`}</span>
              <span className="cw-chest-pips">{status.chests.map(c => <i key={c.at} className={c.claimed ? 'is-on' : c.ready ? 'is-ready' : ''} />)}</span>
            </button>
          )}

          {eliteMarks.map(({ s, node }, i) => (
            <span key={s.id} className={`cw-elite ${s.stars > 0 ? 'is-won' : s.open ? 'is-open' : 'is-locked'}`} style={pct(node)} data-testid={`world-elite-${i + 1}`} aria-hidden>
              <span className="cw-elite-n num">{i + 1}</span>
              <span className="cw-elite-stars">{[0, 1, 2].map(j => <i key={j} className={j < s.stars ? 'is-on' : ''} />)}</span>
            </span>
          ))}

          {lock && (
            <div className="cw-gate" data-testid="world-gate">
              {lock.date ? <span className="cw-gate-date">Mở ngày <b className="num">{lock.date}</b></span> : <LockGlyph />}
              <span className="cw-gate-text">{lock.text}</span>
            </div>
          )}
        </div>
        {head && <div className="cw-head">{head}</div>}
        {corner && !lock && <div className="cw-corner" onPointerDown={e => e.stopPropagation()}>{corner}</div>}
      </div>
    </div>
  );
}
