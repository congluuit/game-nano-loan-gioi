// Con số lực chiến dùng chung (a, b): chữ bút lông kim nhũ viền mực, dấu chấm phân nghìn nhỏ hơn số,
// dấu triện nắm đấm (hoặc kiếm) vẽ mực đứng trước để nhìn dấu là biết lực chiến. Đổi giá trị thì mỗi chữ số là một cột cuộn dọc
// như đồng hồ cơ: hàng thấp quay nhiều vòng, dừng lần lượt từ trái sang phải, 0,5 tới 1,2 giây theo độ lớn phần đổi, chữ số vừa
// dừng nảy nhẹ. Chỉ đổi transform. Giảm thì cuộn xuống và tô son. reduceMotion, quality low, prefers-reduced-motion: đổi ngay.
// compact: chỗ nhỏ (dòng danh sách, thẻ đối thủ, hai đầu thanh kéo co) ghi rút gọn, không cuộn, chỉ nảy.
// Cũng chứa mảnh dùng chung của nhóm Power: PowerDelta (phần cộng chạy số), PowerGlyph, usePowerStill, powerSfx, nhịp hạt bay.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactElement } from 'react';
import { audio } from '../../audio';
import type { SoundId } from '../../audio';
import { useGame } from '../store';
import { assetUrl } from '../../assets/url';
import { fmt, short } from './kit';
import './power.css';

// Nhịp và tiện ích chung

/** Hạt đầu tiên chạm số sau chừng này; số và dải đợi tới lúc đó mới chạy. */
export const FLIGHT_HIT_MS = 250;
let flightAt = -1e9;
/** PowerFlight gọi khi phóng hạt. */
export function noteFlight() { flightAt = performance.now(); }
/** Có loạt hạt vừa phóng (chưa chạm số) thì trả số ms còn phải đợi, không thì 0. */
export function flightWait(): number {
  const left = FLIGHT_HIT_MS - (performance.now() - flightAt);
  return left > 0 && left <= FLIGHT_HIT_MS ? left : 0;
}

const REDUCED = '(prefers-reduced-motion: reduce)';
/** Tắt chuyển động: cài đặt reduceMotion, chất lượng thấp, hoặc máy bật giảm chuyển động. */
export function usePowerStill(): boolean {
  const reduce = useGame(s => s.state.settings.reduceMotion);
  const low = useGame(s => s.state.settings.quality === 'low');
  const [os, setOs] = useState(() => typeof matchMedia === 'function' && matchMedia(REDUCED).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(REDUCED);
    const on = () => setOs(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return !!reduce || low || os;
}

// Tiếng (k): mượn âm có sẵn, chưa thêm recipe riêng. tick theo nhịp chữ số dừng, tối đa 12 lần mỗi giây.
let tickAt = 0;
function play(id: SoundId, gain: number, rate = 1) { try { audio.play(id, { gain, rate }); } catch { /* âm thanh chưa sẵn sàng */ } }
export const powerSfx = {
  tick() {
    const now = performance.now();
    if (now - tickAt < 1000 / 12) return;
    tickAt = now;
    play('bs_tick', 0.28, 1.5 + Math.random() * 0.2);
  },
  /** Hạt đầu tiên chạm số. */
  hit() { play('el_star', 0.55, 1.15); },
  /** Phá mốc. */
  gong() { play('ar_rank_gong', 0.6); },
  /** Lực chiến giảm. */
  drop() { play('ar_pt_down', 0.4); }
};

/** Định dạng lực chiến thống nhất: đủ chữ số, chấm phân nghìn kiểu Việt; compact thì rút gọn. */
export const fmtPower = (n: number, compact = false) => (compact ? short(Math.round(n)) : fmt(n));

// Dấu triện

/** Ảnh icon Lực Chiến (nắm đấm phá triện son). Lỗi tải một lần thì cả phiên về dấu SVG. */
const POWER_ICON = '/ui/icons/power.webp';
let powerIconBad = false;

/** Dấu Lực Chiến: nắm đấm (mặc định) là ảnh icon, thanh kiếm là dấu triện SVG nét mực ngà. Không dùng ký tự icon. */
export function PowerGlyph({ kind = 'fist', className = '' }: { kind?: 'fist' | 'sword'; className?: string }) {
  const [bad, setBad] = useState(powerIconBad);
  if (kind === 'fist' && !bad) {
    return (
      <img src={assetUrl(POWER_ICON)} alt="" aria-hidden="true" draggable={false} className={`pw-glyph pw-icon ${className}`}
        onError={() => { powerIconBad = true; setBad(true); }} />
    );
  }
  return (
    <svg className={`pw-glyph ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1.6" y="1.8" width="20.8" height="20.4" rx="4.5" className="pw-glyph-seal" />
      {kind === 'fist' ? (
        <g className="pw-glyph-ink">
          <path d="M6.4 11.2h11v4.6a4.2 4.2 0 0 1-4.2 4.2H10.6a4.2 4.2 0 0 1-4.2-4.2z" />
          <rect x="6.4" y="6" width="2.9" height="6.4" rx="1.45" />
          <rect x="9.1" y="5.2" width="2.9" height="7.2" rx="1.45" />
          <rect x="11.8" y="5.4" width="2.9" height="7" rx="1.45" />
          <rect x="14.5" y="6.4" width="2.9" height="6" rx="1.45" />
          <path d="M6.6 14.2c1.6-.2 3.4.2 4.6 1.2" className="pw-glyph-line" />
        </g>
      ) : (
        <g className="pw-glyph-ink">
          <path d="M12 3.2l1.6 2.2v9.4h-3.2V5.4z" />
          <rect x="7.4" y="14.6" width="9.2" height="2" rx="1" />
          <rect x="11" y="16.4" width="2" height="3.4" />
          <circle cx="12" cy="20.4" r="1.4" />
        </g>
      )}
    </svg>
  );
}

// Số bánh xe

interface Roll { from: number; to: number; key: number }

export interface PowerNumberProps {
  value: number;
  /** Lần đầu hiện thì chạy từ giá trị này (màn Nhà chạy bù từ lastSeenPower). */
  from?: number | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  compact?: boolean;
  glyph?: 'fist' | 'sword' | false;
  /** Là đích của hạt bay (PowerFlight tìm data-power-target gần chỗ bấm nhất). */
  target?: boolean;
  /** Đợi thêm trước khi chạy (ms), cộng với thời gian chờ hạt bay. */
  delay?: number;
  /** Vệt sáng kim nhũ lướt qua chữ số khi vừa chạy xong. */
  sheen?: boolean;
  className?: string;
  style?: CSSProperties;
  testId?: string;
  /** Gọi khi một lượt cuộn xong (để nơi dùng ghi lastSeenPower...). */
  onSettled?: (value: number) => void;
}

export function PowerNumber({ value, from, size = 'md', compact = false, glyph = 'fist', target = true, delay = 0, sheen = true, className = '', style, testId, onSettled }: PowerNumberProps) {
  const still = usePowerStill();
  const v = Math.round(value);
  const settled = useRef<number>(from != null && !still && !compact ? Math.round(from) : v);
  const [roll, setRoll] = useState<Roll | null>(null);
  const [shine, setShine] = useState(0);
  const [bump, setBump] = useState(0);
  const rollKey = useRef(0);
  const settledCb = useRef(onSettled);
  settledCb.current = onSettled;

  // Giá trị đổi (hoặc lần đầu có from khác value): mở một lượt cuộn mới từ giá trị đã chốt gần nhất.
  useLayoutEffect(() => {
    const start = roll ? roll.to : settled.current;
    if (start === v) { if (!roll) settledCb.current?.(v); return; }
    if (still || compact) {
      settled.current = v;
      setRoll(null);
      if (compact && !still) setBump(b => b + 1);
      settledCb.current?.(v);
      return;
    }
    rollKey.current += 1;
    settled.current = start;
    setRoll({ from: start, to: v, key: rollKey.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, still, compact]);

  const done = () => {
    setRoll(r => {
      if (r) settled.current = r.to;
      return null;
    });
    settledCb.current?.(settled.current);
    if (sheen) setShine(s => s + 1);
  };

  const down = roll ? roll.to < roll.from : false;
  const cls = `pw-num pw-${size} ${down ? 'is-down' : ''} ${roll ? 'is-rolling' : ''} ${className}`;
  return (
    <span className={cls} style={style} data-testid={testId} data-power-target={target ? '' : undefined} data-value={v}>
      {glyph && <PowerGlyph kind={glyph} />}
      {compact
        ? <span key={bump} className={`pw-digits ${bump ? 'pw-bump' : ''}`}>{fmtPower(v, true)}</span>
        : roll
          ? <Wheel key={roll.key} roll={roll} delay={delay + flightWait()} onDone={done} />
          : <span className="pw-digits">{groups(String(settled.current)).map((g, i) => <Digit key={i} ch={g} />)}</span>}
      {shine > 0 && <span key={shine} className="pw-sheen" aria-hidden="true" />}
    </span>
  );
}

/** Chèn dấu chấm phân nghìn: "1234567" thành ["1", ".", "2", "3", "4", ".", ...]. */
function groups(s: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out.push('.');
    out.push(s[i]!);
  }
  return out;
}

function Digit({ ch }: { ch: string }) {
  return ch === '.' ? <span className="pw-sep">.</span> : <span className="pw-d">{ch}</span>;
}

/** Thời lượng cả lượt theo độ lớn phần đổi: 0,5 giây cho phần nhỏ, tối đa 1,2 giây. */
function rollMs(delta: number) {
  return Math.max(500, Math.min(1200, 380 + 150 * Math.log10(Math.max(1, Math.abs(delta)))));
}

interface Col { ch: string; strip: string[]; steps: number; k: number }

/** Các cột của một lượt cuộn: cột trước chữ số đổi đầu tiên đứng yên; từ đó sang phải, cột càng xa càng quay nhiều vòng. */
function plan(from: number, to: number): { cols: Col[]; moving: number } {
  const t = String(to), f = String(from);
  const n = Math.max(t.length, f.length);
  const T = t.padStart(n, '0'), F = f.padStart(n, '0');
  let c0 = 0;
  while (c0 < n && T[c0] === F[c0]) c0++;
  const m = n - c0;
  const up = to > from;
  const maxSpins = Math.min(3, Math.max(0, m - 1));
  const cols: Col[] = [];
  for (let i = 0; i < n; i++) {
    const a = Number(F[i]), b = Number(T[i]);
    if (i < c0) { cols.push({ ch: T[i]!, strip: [T[i]!], steps: 0, k: -1 }); continue; }
    const k = i - c0;
    const spins = m > 1 ? Math.round((k / (m - 1)) * maxSpins) : 0;
    const base = up ? (b - a + 10) % 10 : (a - b + 10) % 10;
    const steps = base + spins * 10;
    // Lên: dải từ a đi lên tới b, cuộn từ đầu dải xuống cuối. Xuống: dải từ b tới a, cuộn ngược.
    const seq = Array.from({ length: steps + 1 }, (_, j) => String(((up ? a + j : a - j) % 10 + 10) % 10));
    cols.push({ ch: T[i]!, strip: up ? seq : seq.reverse(), steps, k });
  }
  return { cols, moving: m };
}

function Wheel({ roll, delay, onDone }: { roll: Roll; delay: number; onDone: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [{ cols, moving }] = useState(() => plan(roll.from, roll.to));
  const lead = String(roll.to).length;
  const n = cols.length;
  const up = roll.to > roll.from;

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const total = rollMs(roll.to - roll.from);
    const strips = Array.from(root.querySelectorAll<HTMLElement>('.pw-strip'));
    const anims: Animation[] = [];
    let left = 0;
    for (const el of strips) {
      const steps = Number(el.dataset.steps);
      const k = Number(el.dataset.k);
      if (!steps) continue;
      const h = (el.parentElement?.offsetHeight ?? 0) || el.offsetHeight / (steps + 1);
      const dur = total * (0.42 + 0.58 * ((k + 1) / Math.max(1, moving)));
      const a0 = up ? 0 : -steps * h, a1 = up ? -steps * h : 0;
      const a = el.animate(
        [{ transform: `translateY(${a0}px)` }, { transform: `translateY(${a1}px)` }],
        { duration: dur, delay, easing: 'cubic-bezier(.22,.9,.32,1)', fill: 'both' }
      );
      left++;
      a.onfinish = () => {
        powerSfx.tick();
        el.parentElement?.animate([{ transform: 'translateY(-0.08em) scale(1.12)' }, { transform: 'none' }], { duration: 110, easing: 'ease-out' });
        if (--left === 0) onDone();
      };
      anims.push(a);
    }
    if (!anims.length) onDone();
    return () => { for (const a of anims) { a.onfinish = null; a.cancel(); } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const out: ReactElement[] = [];
  cols.forEach((c, i) => {
    const fromRight = n - i;
    // Cột số 0 thừa phía trước khi số mới ít chữ số hơn số cũ: mờ dần khi cuộn.
    const extra = i < n - lead;
    if (i > 0 && fromRight % 3 === 0) out.push(<span key={`s${i}`} className="pw-sep">.</span>);
    out.push(
      <span key={i} className={`pw-col ${extra ? 'is-extra' : ''}`}>
        <span className="pw-strip" data-steps={c.steps} data-k={c.k}>
          {c.strip.map((d, j) => <span key={j} className="pw-d">{d}</span>)}
        </span>
      </span>
    );
  });
  return <span ref={ref} className="pw-digits">{out}</span>;
}

// Phần cộng

/** Số chạy mềm tới giá trị mới (phần cộng, dòng chỉ số). Tắt chuyển động thì hiện ngay. */
export function useTween(value: number, ms = 360, still = false): number {
  const [shown, setShown] = useState(value);
  const cur = useRef(value);
  useEffect(() => {
    if (still) { cur.current = value; setShown(value); return; }
    const a = cur.current, b = value;
    if (a === b) return;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      const e = 1 - (1 - p) ** 3;
      cur.current = a + (b - a) * e;
      setShown(cur.current);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms, still]);
  return shown;
}

/** "+38.598" ngọc (hoặc "-1.200" son) dập vào sau số; đổi giá trị thì chạy số và nhún nhẹ. */
export function PowerDelta({ value, size = 'md', className = '', testId }: { value: number; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string; testId?: string }) {
  const still = usePowerStill();
  const shown = useTween(value, 320, still);
  const [bump, setBump] = useState(0);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } if (!still) setBump(b => b + 1); }, [value, still]);
  if (!value) return null;
  const neg = value < 0;
  return (
    <span key={bump} className={`pw-delta pw-${size} ${neg ? 'is-down' : ''} ${bump ? 'pw-bump' : 'pw-stamp'} ${className}`} data-testid={testId}>
      {neg ? '-' : '+'}{fmt(Math.abs(shown))}
    </span>
  );
}
