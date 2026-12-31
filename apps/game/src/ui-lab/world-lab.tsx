// Lab đặt mốc tiểu thế giới: http://localhost:5190/src/ui-lab/world.html
// Chọn chương, tranh hiện đúng 390x520 (cỡ trong game ở khung 390). Chạm vào tranh để đặt lần lượt 10 mốc (từ dưới lên), rương
// chương, lối vào đường mòn (chỗ đứng); nút Lùi gỡ điểm vừa đặt; kéo điểm để chỉnh; lưới phần trăm 10% (vạch mảnh 5%). Bản nháp
// nhớ trong localStorage theo máy. Xuất JSON ra clipboard hoặc tải file rồi áp bằng: node tools/world/apply.mjs <file.json>.
// "Xem như game" dựng ChapterWorld thật với tọa độ đang sửa và thanh trượt số ải đã qua để soát cờ, hạt ngọc, chân dung, rương.
// "Chỗ đứng" vẽ cả 10 chỗ chân dung tướng đầu đội đứng (standPoint của ChapterWorld, vòng tím nét đứt có số mốc) để soát không che địa danh.
// Tham số: ?ch=<số chương> mở sẵn chương; ?preview=1 mở sẵn chế độ xem như game; ?stands=1 bật Chỗ đứng.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { campaignWorld, CHAPTERS, heroOrder, STAGES_PER_CHAPTER, stageNumber } from '@nxt/data';
import type { WorldChapter, WorldNodeKind, WorldPoint } from '@nxt/data';
import type { ChapterStatus } from '@nxt/core';
import { ChapterWorld, standPoint } from '../app/components/ChapterWorld';
import { assetUrl } from '../assets/url';
import '../app/styles.css';

const W = 390;
const H = 520;
const STORE = 'nxt.worldLab.v1';
const KEYS = [...Array.from({ length: 10 }, (_, i) => `n${i + 1}`), 'chest', 'stand'] as const;
type Key = (typeof KEYS)[number];
type Draft = Record<Key, WorldPoint | null>;

/** Tên địa danh ghi trong art/ui/world/coords.json (nếu có), để nhắc khi đặt. */
const coordFiles = import.meta.glob('../../../../art/ui/world/coords.json', { eager: true, import: 'default' }) as Record<string, Record<string, { ten?: string[] }>>;
const landmarkNames: Record<string, { ten?: string[] }> = Object.values(coordFiles)[0] ?? {};

const kindOf = (k: number): WorldNodeKind => (k === 10 ? 'boss' : k === 4 || k === 7 ? 'mini' : 'camp');
const round = (v: number) => Math.round(v * 2) / 2;
const clamp = (v: number) => Math.min(100, Math.max(0, v));
const pad = (n: number) => String(n).padStart(2, '0');

function fromWorld(c: WorldChapter): Draft {
  const d = {} as Draft;
  c.nodes.forEach((n, i) => { d[`n${i + 1}` as Key] = { x: n.x, y: n.y }; });
  d.chest = { ...c.chest };
  d.stand = { ...c.stand };
  return d;
}

function loadDrafts(): Record<number, Draft> {
  const base: Record<number, Draft> = {};
  for (const c of campaignWorld.chapters) base[c.id] = fromWorld(c);
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, Draft>;
    for (const [id, d] of Object.entries(saved)) if (base[Number(id)]) base[Number(id)] = { ...base[Number(id)]!, ...d };
  } catch { /* bản nháp hỏng: dùng dữ liệu gốc */ }
  return base;
}

function toChapter(id: number, d: Draft): WorldChapter | null {
  const nodes = KEYS.slice(0, 10).map(k => d[k]);
  if (nodes.some(n => !n) || !d.chest || !d.stand) return null;
  return {
    id,
    art: campaignWorld.chapters.find(c => c.id === id)?.art ?? `ui/world/ch${pad(id)}.webp`,
    nodes: nodes.map((n, i) => ({ x: round(n!.x), y: round(n!.y), kind: kindOf(i + 1) })),
    chest: { x: round(d.chest.x), y: round(d.chest.y) },
    stand: { x: round(d.stand.x), y: round(d.stand.y) }
  };
}

/** Trạng thái chương giả cho xem như game: cleared ải đã qua trong chương. */
function fakeStatus(chapter: number, cleared: number): ChapterStatus {
  const first = stageNumber(chapter, 1);
  const last = first + STAGES_PER_CHAPTER - 1;
  return {
    chapter, first, last, clearedInChapter: cleared, unlocked: true, releaseLocked: false, releaseAt: null,
    done: cleared >= STAGES_PER_CHAPTER, current: cleared < STAGES_PER_CHAPTER ? first + cleared : null,
    chests: [10, 20, 30].map(at => ({ at, stage: first + at - 1, reward: [], claimed: cleared >= at + 3, ready: cleared >= at && cleared < at + 3 }))
  };
}

function label(k: Key) {
  return k === 'chest' ? 'R' : k === 'stand' ? 'Đ' : k.slice(1);
}
function nameOf(k: Key, ch: number) {
  if (k === 'chest') return 'rương chương';
  if (k === 'stand') return 'lối vào đường mòn (chỗ đứng)';
  const i = Number(k.slice(1));
  const ten = landmarkNames[`ch${pad(ch)}`]?.ten?.[i - 1];
  return `mốc ${i}${i === 10 ? ' (boss chương)' : i === 4 || i === 7 ? ' (boss nhỏ)' : ''}${ten ? `: ${ten}` : ''}`;
}

function App() {
  const params = new URLSearchParams(location.search);
  const [ch, setCh] = useState(() => Math.min(CHAPTERS.length, Math.max(1, Number(params.get('ch')) || 1)));
  const [drafts, setDrafts] = useState(loadDrafts);
  const [hist, setHist] = useState<Record<number, Key[]>>({});
  const [grid, setGrid] = useState(true);
  const [preview, setPreview] = useState(params.get('preview') === '1');
  const [stands, setStands] = useState(params.get('stands') === '1');
  const [cleared, setCleared] = useState(4);
  const [note, setNote] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ key: Key; id: number } | null>(null);
  const d = drafts[ch]!;
  const art = assetUrl(`/${campaignWorld.chapters.find(c => c.id === ch)?.art ?? ''}`);
  const [artOk, setArtOk] = useState<boolean | null>(null);
  useEffect(() => {
    setArtOk(null);
    const im = new Image();
    im.onload = () => setArtOk(true);
    im.onerror = () => setArtOk(false);
    im.src = art;
  }, [art]);
  useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(drafts)); } catch { /* đầy bộ nhớ: bỏ qua */ } }, [drafts]);

  const nextKey = KEYS.find(k => !d[k]) ?? null;
  const setPoint = (k: Key, p: WorldPoint | null) => setDrafts(all => ({ ...all, [ch]: { ...all[ch]!, [k]: p } }));
  const at = (e: { clientX: number; clientY: number }): WorldPoint => {
    const r = box.current!.getBoundingClientRect();
    return { x: round(clamp(((e.clientX - r.left) / r.width) * 100)), y: round(clamp(((e.clientY - r.top) / r.height) * 100)) };
  };

  const onBoxDown = (e: RPointerEvent) => {
    if (drag.current || !nextKey || preview) return;
    setPoint(nextKey, at(e));
    setHist(h => ({ ...h, [ch]: [...(h[ch] ?? []), nextKey] }));
  };
  const onDotDown = (k: Key) => (e: RPointerEvent) => {
    e.stopPropagation();
    drag.current = { key: k, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onDotMove = (e: RPointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    setPoint(g.key, at(e));
  };
  const onDotUp = () => { drag.current = null; };

  const undo = () => {
    const h = hist[ch] ?? [];
    const k = h[h.length - 1] ?? [...KEYS].reverse().find(x => d[x]);
    if (!k) return;
    setPoint(k, null);
    setHist(x => ({ ...x, [ch]: h.slice(0, -1) }));
  };
  const clearAll = () => {
    setDrafts(all => ({ ...all, [ch]: Object.fromEntries(KEYS.map(k => [k, null])) as Draft }));
    setHist(h => ({ ...h, [ch]: [] }));
  };
  const reset = () => {
    const c = campaignWorld.chapters.find(x => x.id === ch);
    if (c) setDrafts(all => ({ ...all, [ch]: fromWorld(c) }));
    setHist(h => ({ ...h, [ch]: [] }));
  };

  const exportJson = (all: boolean) => {
    const ids = all ? campaignWorld.chapters.map(c => c.id) : [ch];
    const chapters = ids.map(id => toChapter(id, drafts[id]!)).filter((c): c is WorldChapter => !!c);
    const missing = ids.filter(id => !toChapter(id, drafts[id]!));
    return { text: `${JSON.stringify({ chapters }, null, 1)}\n`, missing };
  };
  const copy = async (all: boolean) => {
    const { text, missing } = exportJson(all);
    try {
      await navigator.clipboard.writeText(text);
      setNote(`Đã chép JSON${missing.length ? `, bỏ chương chưa đủ điểm: ${missing.join(', ')}` : ''}. Lưu thành file rồi chạy node tools/world/apply.mjs <file>.`);
    } catch {
      setNote('Trình duyệt chặn clipboard, dùng nút Tải file.');
    }
  };
  const download = (all: boolean) => {
    const { text, missing } = exportJson(all);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = all ? 'world-all.json' : `world-ch${pad(ch)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setNote(`Đã tải ${a.download}${missing.length ? `, bỏ chương chưa đủ điểm: ${missing.join(', ')}` : ''}. Rồi chạy node tools/world/apply.mjs <file>.`);
  };

  const nodes = KEYS.slice(0, 10).map(k => d[k]);
  const path = useMemo(() => {
    const pts = [d.stand, ...nodes].filter((p): p is WorldPoint => !!p);
    return pts.map((p, i) => `${i ? 'L' : 'M'}${(p.x / 100) * W} ${(p.y / 100) * H}`).join(' ');
  }, [drafts, ch]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = toChapter(ch, d);
  const leader = heroOrder[0]!;

  return (
    <div className="wl-page">
      <style>{CSS}</style>
      <div className="wl-stage">
        {preview && live ? (
          <div className="wl-preview" data-testid="world-lab-preview">
            <ChapterWorld chapter={ch} world={live} status={fakeStatus(ch, cleared)} mode="story" lock={null} selected={null}
              onSelect={() => undefined} onChest={() => undefined} leader={leader} onSwipe={dir => { const c = ch + dir; if (c < 1 || c > CHAPTERS.length) return false; setCh(c); return true; }} />
          </div>
        ) : (
          <div ref={box} className="wl-box" style={{ width: W, height: H }} onPointerDown={onBoxDown} data-testid="world-lab-box">
            {artOk ? <img src={art} alt="" draggable={false} className="wl-art" /> : <div className="wl-art wl-missing">{artOk === false ? `Chưa có tranh ch${pad(ch)}.webp` : 'Đang tải tranh'}</div>}
            {grid && (
              <svg className="wl-grid" viewBox={`0 0 ${W} ${H}`} aria-hidden>
                {Array.from({ length: 19 }, (_, i) => (i + 1) * 5).map(p => (
                  <g key={p} className={p % 10 === 0 ? 'is-major' : ''}>
                    <line x1={(p / 100) * W} y1={0} x2={(p / 100) * W} y2={H} />
                    <line x1={0} y1={(p / 100) * H} x2={W} y2={(p / 100) * H} />
                    {p % 10 === 0 && <text x={(p / 100) * W + 2} y={10}>{p}</text>}
                    {p % 10 === 0 && <text x={2} y={(p / 100) * H - 2}>{p}</text>}
                  </g>
                ))}
                <rect x={0} y={0} width={W} height={H * 0.12} className="wl-sky" />
              </svg>
            )}
            <svg className="wl-path" viewBox={`0 0 ${W} ${H}`} aria-hidden><path d={path} /></svg>
            {stands && live && live.nodes.map((_, i) => {
              const p = standPoint(live, i + 1);
              return <span key={`s${i}`} className="wl-stand" style={{ left: `${p.x}%`, top: `${p.y}%` }} data-testid={`world-lab-stand-${i + 1}`}>{i + 1}</span>;
            })}
            {KEYS.map(k => {
              const p = d[k];
              if (!p) return null;
              return (
                <span key={k} className={`wl-dot is-${k === 'chest' ? 'chest' : k === 'stand' ? 'stand' : kindOf(Number(k.slice(1)))}`}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }} onPointerDown={onDotDown(k)} onPointerMove={onDotMove} onPointerUp={onDotUp}
                  onPointerCancel={onDotUp} data-testid={`world-lab-${k}`} title={`${nameOf(k, ch)} (${p.x}, ${p.y})`}>{label(k)}</span>
              );
            })}
          </div>
        )}
      </div>

      <div className="wl-side">
        <h1 className="title-brush text-gold text-[24px]">Đặt mốc tiểu thế giới</h1>
        <label className="wl-row">
          <span>Chương</span>
          <select value={ch} onChange={e => setCh(Number(e.target.value))} data-testid="world-lab-chapter">
            {CHAPTERS.map(c => <option key={c.id} value={c.id}>{c.id}. {c.name}</option>)}
          </select>
        </label>
        <p className="wl-next" data-testid="world-lab-next">
          {preview ? 'Đang xem như game: kéo thanh để đổi số ải đã qua, vuốt ngang trên tranh để đổi chương.'
            : nextKey ? <>Chạm tranh để đặt <b>{nameOf(nextKey, ch)}</b></> : 'Đủ 12 điểm. Kéo điểm để chỉnh, Lùi để đặt lại điểm cuối.'}
        </p>
        <div className="wl-btns">
          <button type="button" onClick={undo} data-testid="world-lab-undo">Lùi</button>
          <button type="button" onClick={clearAll}>Đặt lại từ đầu</button>
          <button type="button" onClick={reset}>Về dữ liệu gốc</button>
          <button type="button" className={grid ? 'is-on' : ''} onClick={() => setGrid(g => !g)}>Lưới</button>
          <button type="button" className={stands ? 'is-on' : ''} onClick={() => setStands(v => !v)} data-testid="world-lab-stands">Chỗ đứng</button>
          <button type="button" className={preview ? 'is-on' : ''} disabled={!live} onClick={() => setPreview(p => !p)} data-testid="world-lab-preview-toggle">Xem như game</button>
        </div>
        {preview && (
          <label className="wl-row">
            <span>Đã qua <b className="num">{cleared}</b>/30</span>
            <input type="range" min={0} max={30} value={cleared} onChange={e => setCleared(Number(e.target.value))} />
          </label>
        )}
        <div className="wl-btns">
          <button type="button" onClick={() => void copy(false)} data-testid="world-lab-copy">Chép JSON chương này</button>
          <button type="button" onClick={() => void copy(true)}>Chép JSON mọi chương</button>
          <button type="button" onClick={() => download(false)} data-testid="world-lab-download">Tải file chương này</button>
          <button type="button" onClick={() => download(true)}>Tải file mọi chương</button>
        </div>
        {note && <p className="wl-note" data-testid="world-lab-note">{note}</p>}
        <table className="wl-table">
          <tbody>
            {KEYS.map(k => (
              <tr key={k} className={k === nextKey ? 'is-next' : ''}>
                <td className="num">{label(k)}</td>
                <td>{nameOf(k, ch)}</td>
                <td className="num">{d[k] ? `${d[k]!.x}, ${d[k]!.y}` : 'chưa đặt'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const CSS = `
body { background: var(--color-ink); color: var(--color-cream); }
.wl-page { display: flex; flex-wrap: wrap; gap: 16px; padding: 12px; align-items: flex-start; }
.wl-stage { flex: none; }
.wl-box { position: relative; overflow: hidden; border: 2px solid var(--color-outline); touch-action: none; user-select: none; cursor: crosshair; background: #222; }
.wl-preview { width: 390px; border: 2px solid var(--color-outline); }
.wl-art { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.wl-missing { display: grid; place-items: center; color: var(--color-muted); font-weight: 700; }
.wl-grid, .wl-path { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.wl-grid line { stroke: rgba(255, 255, 255, 0.14); stroke-width: 0.5; }
.wl-grid .is-major line { stroke: rgba(255, 255, 255, 0.32); stroke-width: 0.8; }
.wl-grid text { fill: rgba(255, 255, 255, 0.7); font-size: 8px; font-weight: 700; }
.wl-sky { fill: rgba(80, 140, 220, 0.12); }
.wl-path path { fill: none; stroke: rgba(255, 240, 200, 0.75); stroke-width: 2; stroke-dasharray: 5 4; }
.wl-dot { position: absolute; translate: -50% -50%; display: grid; place-items: center; width: 24px; height: 24px; border: 2px solid #0e101e; border-radius: 50%;
  background: #3fae95; color: #0e101e; font-size: 12px; font-weight: 800; cursor: grab; touch-action: none; box-shadow: 0 0 0 2px rgba(255,255,255,0.7); }
.wl-dot.is-mini { background: #e0a040; }
.wl-dot.is-boss { width: 30px; height: 30px; background: #d4563f; color: #fbf0e8; }
.wl-dot.is-chest { border-radius: 6px; background: #e3c46d; }
.wl-dot.is-stand { border-radius: 6px; background: #9db3ff; }
.wl-stand { position: absolute; translate: -50% -88%; display: grid; place-items: center; width: 38px; height: 38px; border: 2px dashed #fbf0e8;
  border-radius: 50%; background: rgba(120, 60, 160, 0.45); color: #fbf0e8; font-size: 12px; font-weight: 800; pointer-events: none; }
.wl-side { flex: 1 1 300px; max-width: 460px; display: flex; flex-direction: column; gap: 8px; }
.wl-row { display: flex; align-items: center; gap: 8px; font-weight: 700; }
.wl-row select, .wl-row input { flex: 1; }
.wl-row select { padding: 4px; border-radius: 6px; background: var(--color-panel); color: var(--color-cream); border: 1px solid var(--color-line); }
.wl-next { min-height: 40px; font-size: 13px; }
.wl-btns { display: flex; flex-wrap: wrap; gap: 6px; }
.wl-btns button { padding: 6px 10px; border: 2px solid var(--color-outline); border-radius: 8px; background: var(--color-panel-2); color: var(--color-cream); font-weight: 700; font-size: 13px; }
.wl-btns button.is-on { background: var(--color-ngoc); color: var(--color-outline); }
.wl-btns button:disabled { opacity: 0.4; }
.wl-note { font-size: 12px; color: var(--color-gold); }
.wl-table { width: 100%; font-size: 12px; border-collapse: collapse; }
.wl-table td { padding: 2px 4px; border-bottom: 1px solid var(--color-line); }
.wl-table tr.is-next td { color: var(--color-gold); font-weight: 800; }
`;

createRoot(document.getElementById('root')!).render(<App />);
