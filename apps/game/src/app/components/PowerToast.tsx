// Dải lực chiến (17.4 c, e, f, g, h; nhịp 17.5). Nghe powerChange của store:
//   - Dải mực mép rách giữa màn: nhãn "Lực chiến", số bánh xe (PowerNumber) và phần cộng ngọc cộng dồn cả đợt (giữ lên cấp,
//     bấm liên tiếp): lệnh mới trong 0,8 giây sau lệnh trước thì gộp, phần cộng nhún nhẹ.
//   - Bảng tối đa 4 dòng cố định (Máu, Công, Thủ, Tốc), dòng không đổi thì ẩn, phần cộng mỗi dòng cũng chạy và cộng dồn.
//   - Phá mốc (POWER_MILESTONES, chỉ lực chiến đội, mỗi mốc một lần lưu ở powerMarks): dấu son dập, dải rung một khung,
//     hạt bung, câu hài. "Đủ sức qua ải X" (vừa vượt lực địch ải kế) có nút Đi đánh; "Vừa vượt <tên>" (đối thủ Đấu trường).
//   - Giảm: số cuộn xuống son, dải ngả lạnh, không hạt, không mốc; giảm vì tháo đồ thì có nút "Mặc lại đồ tốt nhất".
//   - Đứng tới 1,8 giây sau lệnh cuối (thêm 0,8 giây khi có mốc hoặc dòng nói), rồi tan như mực loang 0,3 giây.
// Màn có thanh kéo co (PowerTug, Xếp trận) thì lệnh xếp đội không hiện dải, thanh tự chạy.
// PowerLayer gói dải và hạt bay; gắn ở App một lần (gắn nhiều chỗ thì chỉ bản gắn sớm nhất còn sống được vẽ).
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { teamPower } from '@nxt/sim';
import { arenaView, defaultContent } from '@nxt/core';
import { content, MAX_STAGE, powerMilestoneLine, powerMilestonesCrossed, powerText, stageDef, STAT_NAMES } from '@nxt/data';
import { gameNow, onPowerChange, POWER_STAT_KEYS, useGame } from '../store';
import type { PowerChange, PowerStats } from '../store';
import { PowerDelta, PowerNumber, powerSfx, usePowerStill, useTween, flightWait } from './PowerNumber';
import { PowerFlight } from './PowerFlight';
import { fmt } from './kit';
import { JadeButton, StoneButton } from './GameButtons';
import './power.css';

/** Lệnh mới trong chừng này sau lệnh trước thì gộp vào cùng đợt. */
const MERGE_MS = 800;
const HOLD_MS = 1800;
const EXTRA_MS = 800;
const OUT_MS = 300;
const LINEUP_CMDS = new Set<PowerChange['cause']>(['place', 'remove', 'set_lineup']);

interface Batch {
  id: number;
  scope: PowerChange['scope'];
  heroId: string | null;
  from: number;
  to: number;
  stats: PowerStats;
  cause: PowerChange['cause'];
  /** Mốc vừa phá (chưa diễn lần nào). */
  marks: number[];
  /** Ải vừa đủ sức qua (nhãn và số ải). */
  ready: { label: string; stage: number } | null;
  passed: string | null;
  /** Giảm vì tháo đồ: tướng để mặc lại. */
  regear: string | null;
  lastAt: number;
  out: boolean;
  visible: boolean;
}

const addStats = (a: PowerStats, b: PowerStats): PowerStats => ({ hp: a.hp + b.hp, atk: a.atk + b.atk, def: a.def + b.def, spd: a.spd + b.spd });

/** Ải kế của chiến dịch vừa đủ sức qua: lực chiến đội đi từ dưới lên trên (hoặc bằng) lực địch của ải đó. */
function readyStage(from: number, to: number): Batch['ready'] {
  const s = useGame.getState().state;
  if (s.campaign.cleared >= MAX_STAGE) return null;
  const next = Math.min(s.campaign.cleared + 1, MAX_STAGE);
  const stage = stageDef(next);
  const enemy = teamPower(stage.team.units, content);
  return from < enemy && to >= enemy ? { label: stage.label, stage: next } : null;
}

/** Đối thủ Đấu trường mạnh nhất mà lực chiến vừa vượt qua. */
function passedRival(from: number, to: number): string | null {
  try {
    const v = arenaView(useGame.getState().state, { now: gameNow(), content: defaultContent() });
    if (!v.unlocked) return null;
    const over = v.opponents.filter(o => o.power > from && o.power <= to).sort((a, b) => b.power - a.power);
    return over[0]?.name ?? null;
  } catch { return null; }
}

// Tạm giữ khi có màn lễ
// Màn lễ (HeroCeremony: lên sao, thức tỉnh, Siêu Việt) phủ kín màn: dải và hạt chờ, đóng màn lễ thì dải hiện bù một lần
// với cả phần đổi trong lúc chờ.
let muted = false;
let held: PowerChange[] = [];
let replay: ((e: PowerChange) => void) | null = null;
/** Đang tạm giữ (PowerFlight cũng không phóng hạt). */
export function powerMuted(): boolean { return muted; }
/** Bật thì giữ mọi powerChange lại; tắt thì phát bù (không hạt, không chờ). */
export function mutePowerToast(on: boolean) {
  if (muted === on) return;
  muted = on;
  if (on) return;
  const list = held;
  held = [];
  if (!list.length || !replay) return;
  const first = list[0]!, last = list[list.length - 1]!;
  const stats = list.reduce((a, e) => addStats(a, e.stats), { hp: 0, atk: 0, def: 0, spd: 0 });
  replay({ ...last, from: first.from, stats, sourceRect: null });
}

// Một bản vẽ duy nhất
let owners: number[] = [];
let ownerSeq = 0;
const ownerSubs = new Set<() => void>();
const ownerNotify = () => { for (const f of ownerSubs) f(); };
function useOwner(): boolean {
  const id = useRef(0);
  if (!id.current) id.current = ++ownerSeq;
  useEffect(() => {
    owners = [...owners, id.current];
    ownerNotify();
    return () => { owners = owners.filter(x => x !== id.current); ownerNotify(); };
  }, []);
  const first = useSyncExternalStore(f => { ownerSubs.add(f); return () => { ownerSubs.delete(f); }; }, () => owners[0] ?? 0);
  return first === id.current;
}

/** Dải lực chiến và hạt bay. Gắn một lần ở App (screen khác battle, title); gắn thêm ở màn cũng không bị vẽ đôi. */
export function PowerLayer() {
  const mine = useOwner();
  if (!mine) return null;
  return (
    <>
      <PowerFlight />
      <PowerToast />
    </>
  );
}

export function PowerToast() {
  const still = usePowerStill();
  const [batch, setBatch] = useState<Batch | null>(null);
  const cur = useRef<Batch | null>(null);
  const timers = useRef<{ show: number; hide: number; drop: number }>({ show: 0, hide: 0, drop: 0 });
  const seq = useRef(0);

  useEffect(() => {
    const t = timers.current;
    const commit = (b: Batch | null) => { cur.current = b; setBatch(b); };
    const schedule = (b: Batch) => {
      clearTimeout(t.hide); clearTimeout(t.drop);
      const talk = b.marks.length > 0 || !!b.ready || !!b.passed || !!b.regear;
      const wait = (still ? 1000 : HOLD_MS) + (talk ? EXTRA_MS + (b.ready || b.regear ? 1200 : 0) : 0);
      t.hide = window.setTimeout(() => {
        if (cur.current?.id !== b.id) return;
        commit({ ...cur.current, out: true });
        t.drop = window.setTimeout(() => { if (cur.current?.id === b.id) commit(null); }, still ? 0 : OUT_MS);
      }, wait);
    };
    const handle = (e: PowerChange) => {
      if (muted) { held.push(e); return; }
      if (LINEUP_CMDS.has(e.cause) && document.querySelector('[data-power-tug]')) return;
      const now = performance.now();
      const up = e.to > e.from;
      const prev = cur.current;
      const same = prev && !prev.out && prev.scope === e.scope && prev.heroId === e.heroId && (prev.to > prev.from) === up && now - prev.lastAt < MERGE_MS;
      const from = same ? prev.from : e.from;
      const team = e.scope === 'team';
      const marked = useGame.getState().powerMarks;
      const marks = team && up ? powerMilestonesCrossed(from, e.to).filter(m => !marked.includes(m)) : [];
      const b: Batch = {
        id: same ? prev.id : ++seq.current,
        scope: e.scope, heroId: e.heroId, from, to: e.to,
        stats: same ? addStats(prev.stats, e.stats) : e.stats,
        cause: e.cause,
        marks: same ? [...new Set([...prev.marks, ...marks])] : marks,
        ready: team && up ? readyStage(from, e.to) : null,
        passed: team && up ? passedRival(from, e.to) : null,
        regear: !up && e.heroId && (e.cause === 'unequip' || e.cause === 'unequip_all') ? e.heroId : same ? prev.regear : null,
        lastAt: now, out: false,
        visible: same ? prev.visible : false
      };
      if (marks.length) useGame.getState().addPowerMarks(marks);
      if (!same && !up) powerSfx.drop();
      if (b.visible) { commit(b); schedule(b); return; }
      // Cùng đợt mà dải chưa kịp hiện (hạt đầu chưa chạm): giữ hẹn giờ cũ, show() đọc bản mới nhất.
      if (same) { cur.current = b; return; }
      // Đợt mới: hiện khi hạt đầu tiên chạm (mực quét 0,15 giây), không có hạt thì hiện ngay.
      clearTimeout(t.show);
      cur.current = b;
      const wait = still ? 0 : flightWait();
      const show = () => {
        if (cur.current?.id !== b.id) return;
        const v = { ...cur.current, visible: true };
        commit(v);
        if (v.marks.length && !still) powerSfx.gong();
        schedule(v);
      };
      if (wait > 0) t.show = window.setTimeout(show, wait); else show();
    };
    const off = onPowerChange(handle);
    replay = handle;
    return () => { off(); if (replay === handle) replay = null; clearTimeout(t.show); clearTimeout(t.hide); clearTimeout(t.drop); };
  }, [still]);

  if (!batch || !batch.visible) return null;
  return <Strip b={batch} still={still} onClose={() => { clearTimeout(timers.current.hide); cur.current = null; setBatch(null); }} />;
}

function Strip({ b, still, onClose }: { b: Batch; still: boolean; onClose: () => void }) {
  const up = b.to > b.from;
  const delta = b.to - b.from;
  const name = b.scope === 'hero' && b.heroId ? content.heroes[b.heroId]?.name : null;
  const mark = b.marks.length ? b.marks[b.marks.length - 1]! : null;
  const rows = POWER_STAT_KEYS.filter(k => Math.abs(b.stats[k]) >= (k === 'spd' ? 0.05 : 0.5));
  const g = useGame.getState();
  const line = !up ? powerText.drop[b.id % powerText.drop.length] : null;
  const box = useRef<HTMLDivElement>(null);
  // Báo mép dưới của dải cho toast.css: lúc dải lực chiến đang hiện, Toast của kit dời xuống dưới dải thay vì đè lên.
  // Màn có neo (ví dụ khối cấp ở đáy màn Tướng chi tiết): dải nằm ngay trên mép trên của neo
  // thay vì 40% màn (chỗ đó là tên tướng), Toast của kit lên trên dải (power.css, data-anchored).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const root = document.documentElement;
    // pw-toast đặt tâm ở top rồi dịch lên nửa chiều cao, nên mép trên, dưới là offsetTop trừ, cộng nửa chiều cao.
    const put = () => {
      const anchor = document.querySelector<HTMLElement>('[data-power-anchor]');
      const half = el.offsetHeight / 2;
      if (anchor) {
        el.style.top = `${Math.round(Math.max(half + 56, anchor.getBoundingClientRect().top - 10 - half))}px`;
        el.dataset.anchored = '';
        root.style.setProperty('--pw-toast-top', `${Math.round(el.offsetTop - half)}px`);
      } else {
        el.style.top = '';
        delete el.dataset.anchored;
      }
      root.style.setProperty('--pw-toast-bottom', `${Math.round(el.offsetTop + half)}px`);
    };
    put();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(put);
    ro?.observe(el);
    return () => { ro?.disconnect(); root.style.removeProperty('--pw-toast-bottom'); root.style.removeProperty('--pw-toast-top'); };
  }, []);
  return (
    <div ref={box} className={`pw-toast ${up ? 'is-up' : 'is-down'} ${b.out ? 'is-out' : ''} ${still ? 'is-still' : ''} ${mark ? 'has-mark' : ''}`}
      data-testid="power-toast" data-scope={b.scope} role="status">
      <div key={mark ?? 0} className={`pw-band ${mark && !still ? 'pw-shake' : ''}`}>
        <span className="pw-band-star" aria-hidden="true" />
        <span className="pw-band-label">
          {powerText.label}
          {name && <span className="pw-band-who">{name}</span>}
        </span>
        <PowerNumber key={b.id} value={b.to} from={b.from} size="xl" glyph={false} target={false} testId="power-toast-num" />
        <PowerDelta value={delta} size="xl" testId="power-toast-delta" />
      </div>
      {/* Dấu son nằm ngoài dải (dải bị cắt mép rách), đè lên góc phải. */}
      {mark && (
        <span key={`m${mark}`} className="pw-stamp-seal" data-testid="power-milestone">
          <span>{powerText.milestoneStamp}</span>
          {!still && <Burst />}
        </span>
      )}
      {rows.length > 0 && (
        <div className="pw-rows">
          {rows.map((k, i) => <StatRow key={k} k={k} v={b.stats[k]} i={i} still={still} />)}
        </div>
      )}
      {mark && <div className="pw-say" data-testid="power-milestone-line">{powerMilestoneLine(mark)}</div>}
      {b.passed && <div className="pw-say is-ngoc" data-testid="power-passed">{powerText.passed.replace('{name}', b.passed)}</div>}
      {b.ready && (
        <div className="pw-say is-ngoc pw-act" data-testid="power-ready">
          <span>{powerText.ready.replace('{stage}', b.ready.label)}</span>
          <JadeButton size="sm" className="pw-btn" data-testid="power-ready-go"
            onClick={() => { onClose(); g.startBattle(b.ready!.stage); }}>{powerText.readyGo}</JadeButton>
        </div>
      )}
      {line && !b.regear && <div className="pw-say is-cold">{line}</div>}
      {b.regear && (
        <div className="pw-say is-cold pw-act">
          <span>{line}</span>
          <StoneButton size="sm" className="pw-btn" data-testid="power-regear"
            onClick={() => { const r = g.dispatch({ kind: 'equip_best', heroId: b.regear! }); if (r.ok) onClose(); }}>{powerText.dropGear}</StoneButton>
        </div>
      )}
    </div>
  );
}

function StatRow({ k, v, i, still }: { k: keyof PowerStats; v: number; i: number; still: boolean }) {
  const shown = useTween(v, 320, still);
  const neg = v < 0;
  const txt = k === 'spd' ? (Math.round(Math.abs(shown) * 10) / 10).toLocaleString('vi-VN') : fmt(Math.abs(shown));
  return (
    <div className={`pw-row ${neg ? 'is-down' : ''}`} style={{ animationDelay: `${150 + i * 60}ms` }}>
      <span className="pw-row-k">{STAT_NAMES[k]}</span>
      <span className="pw-row-v num">{neg ? '-' : '+'}{txt}</span>
    </div>
  );
}

/** Hạt kim nhũ bung từ dấu Phá mốc (vẽ bằng CSS, mỗi hạt một hướng). */
function Burst() {
  return (
    <span className="pw-burst" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.2;
        const d = 34 + (i % 4) * 12;
        return <span key={i} style={{ '--bx': `${Math.cos(a) * d}px`, '--by': `${Math.sin(a) * d}px`, animationDelay: `${(i % 5) * 18}ms` } as CSSProperties} />;
      })}
    </span>
  );
}
