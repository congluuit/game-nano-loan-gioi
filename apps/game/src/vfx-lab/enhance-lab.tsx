// Trang thử hiệu ứng và tiếng màn Kho: http://localhost:5190/src/vfx-lab/enhance.html
// Thẻ món giả cỡ lớn (chi tiết) và cỡ ô lưới; bấm hoặc giữ nút cường hóa từ +0 tới +15 (6 đến 8 lần mỗi giây), nhảy tới mốc,
// bật tắt giảm chuyển động (data-reduced-motion, EnhanceFx đọc như prefers-reduced-motion), nghe từng tiếng của equipSfx.
// window.__enh cho script soát: đếm phần tử .enh-fx đang có, số lần onDone, chạy giữ nút tự động.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { EnhanceFx } from '../app/components/EnhanceFx';
import { audio } from '../audio/engine';
import { equipSfx, enhanceStep } from '../audio/equip';
import { equipment } from '@nxt/data';
import '../app/styles.css';

const MAX = 15;
const RARITIES = equipment.rarities;
const isBig = (p: number) => p % 5 === 0 || p >= MAX;

interface Fx { key: number; plus: number; big: boolean }

let doneCount = 0;

function Btn({ children, onClick, on, tone = 'dark', ...rest }: { children: ReactNode; onClick?: () => void; on?: boolean; tone?: string } & Record<string, unknown>) {
  return (
    <button data-sfx="none" className={`btn-${on ? 'gold' : tone} px-3 py-1.5 text-sm rounded-xl`} onClick={onClick} {...rest}>{children}</button>
  );
}

function Card({ plus, rarity, fx, size, onDone }: { plus: number; rarity: number; fx: Fx | null; size: 'lg' | 'sm'; onDone: () => void }) {
  const r = RARITIES[rarity]!;
  const lg = size === 'lg';
  const style: CSSProperties = {
    position: 'relative', width: lg ? 170 : 72, height: lg ? 210 : 72, borderRadius: lg ? 18 : 14,
    border: '3px solid #05040d', boxShadow: `inset 0 0 0 2px ${r.color}, 0 4px 0 #05040d`,
    background: `radial-gradient(80% 60% at 50% 30%, ${r.color}55 0%, transparent 70%), linear-gradient(180deg, #2a2566 0%, #15123a 100%)`
  };
  return (
    <div style={style}>
      <div className="font-display sticker" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: lg ? 56 : 26, color: r.color }}>Kiếm</div>
      {lg && <div className="font-display" style={{ position: 'absolute', left: 0, right: 0, bottom: 10, textAlign: 'center', fontSize: 14, color: '#fff' }}>Kiếm Gỗ Lim, {r.name}</div>}
      <div className="font-display sticker-sm num" style={{ position: 'absolute', right: 6, top: 4, fontSize: lg ? 22 : 14, color: '#ffcf3f' }}>+{plus}</div>
      {fx && <EnhanceFx key={fx.key} plus={fx.plus} big={fx.big} onDone={onDone} />}
    </div>
  );
}

function Lab() {
  const [plus, setPlus] = useState(0);
  const [fx, setFx] = useState<Fx | null>(null);
  const [rarity, setRarity] = useState(3);
  const [rate, setRate] = useState(7);
  const [reduced, setReduced] = useState(false);
  const [sound, setSound] = useState(true);
  const [stats, setStats] = useState({ done: 0, live: 0, peak: 0 });
  const plusRef = useRef(0);
  const keyRef = useRef(0);
  const holdRef = useRef<number | null>(null);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const enhance = () => {
    const next = plusRef.current + 1;
    if (next > MAX) { stopHold(); return false; }
    plusRef.current = next;
    const big = isBig(next);
    setPlus(next);
    setFx({ key: ++keyRef.current, plus: next, big });
    if (soundRef.current) equipSfx.enhance(next, big);
    if (next >= MAX) stopHold();
    return true;
  };
  const jump = (to: number) => { stopHold(); plusRef.current = to - 1; setPlus(to - 1); enhance(); };
  const reset = () => { stopHold(); plusRef.current = 0; setPlus(0); setFx(null); };
  function stopHold() {
    if (holdRef.current !== null) { clearInterval(holdRef.current); holdRef.current = null; }
  }
  const startHold = () => {
    stopHold();
    if (!enhance()) return;
    holdRef.current = window.setInterval(enhance, 1000 / rate);
  };
  const autoRun = () => { reset(); startHold(); };

  // Đếm phần tử hiệu ứng đang sống để soát "không chồng đống, không sót sau onDone".
  useEffect(() => {
    let raf = 0, peak = 0;
    const tick = () => {
      const live = document.querySelectorAll('.enh-fx').length;
      peak = Math.max(peak, live);
      setStats(s => (s.live === live && s.peak === peak && s.done === doneCount ? s : { done: doneCount, live, peak }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  useEffect(() => stopHold, []);
  useEffect(() => {
    Object.assign(window, { __enh: { autoRun, jump, reset, get stats() { return { done: doneCount, live: document.querySelectorAll('.enh-fx').length }; } } });
  });

  const onDone = () => { doneCount++; };
  const rar = RARITIES[rarity]!;

  return (
    <div data-reduced-motion={reduced ? '' : undefined} className="night-bg" style={{ minHeight: '100vh', padding: '14px 16px 40px', color: '#e8ecf6' }}>
      <h1 className="font-display sticker" style={{ fontSize: 26, color: '#ffcf3f', margin: '0 0 4px' }}>Cường hóa</h1>
      <p style={{ fontSize: 12, color: '#9a97c9', margin: '0 0 12px' }}>Hiệu ứng EnhanceFx và tiếng equipSfx. Giữ nút để cường hóa liên tục, mốc +5, +10, +15 to hơn.</p>

      <div style={{ display: 'flex', gap: 18, alignItems: 'flex-end', justifyContent: 'center', margin: '18px 0 16px' }}>
        <Card plus={plus} rarity={rarity} fx={fx} size="lg" onDone={onDone} />
        <Card plus={plus} rarity={rarity} fx={fx} size="sm" onDone={() => {}} />
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          data-sfx="none" className="btn-gold px-5 py-2.5 rounded-xl font-display" style={{ fontSize: 18, touchAction: 'none', userSelect: 'none' }}
          onPointerDown={e => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); startHold(); }}
          onPointerUp={stopHold} onPointerCancel={stopHold} onLostPointerCapture={stopHold}
          disabled={plus >= MAX}
        >Cường hóa (giữ)</button>
        <Btn onClick={reset}>Về +0</Btn>
        <Btn onClick={autoRun}>Tự chạy +0 tới +15</Btn>
      </div>

      <Row label="Mốc">
        {[5, 10, 15].map(p => <Btn key={p} onClick={() => jump(p)}>+{p}</Btn>)}
        <Btn onClick={() => jump(Math.max(1, Math.min(MAX, plus + 1)))}>Cấp kế tiếp</Btn>
      </Row>
      <Row label="Giữ nút">
        {[6, 7, 8].map(n => <Btn key={n} on={rate === n} onClick={() => setRate(n)}>{n} lần/giây</Btn>)}
      </Row>
      <Row label="Phẩm">
        {RARITIES.map((r, i) => <Btn key={r.id} on={rarity === i} onClick={() => setRarity(i)}>{r.name}</Btn>)}
      </Row>
      <Row label="Tùy chọn">
        <Btn on={reduced} onClick={() => setReduced(v => !v)}>Giảm chuyển động: {reduced ? 'bật' : 'tắt'}</Btn>
        <Btn on={sound} onClick={() => setSound(v => !v)}>Tiếng: {sound ? 'bật' : 'tắt'}</Btn>
      </Row>
      <p className="num" style={{ fontSize: 12, color: '#9effc4', textAlign: 'center' }}>
        Hiệu ứng đang có: {stats.live} (cao nhất {stats.peak}), onDone: {stats.done}
      </p>

      <h2 className="font-display" style={{ fontSize: 18, color: '#4fe3ff', margin: '18px 0 6px' }}>Tiếng màn Kho</h2>
      <Row label="Mặc, tháo">
        <Btn onClick={() => equipSfx.equip()}>Mặc</Btn>
        <Btn onClick={() => equipSfx.unequip()}>Tháo</Btn>
        <Btn onClick={() => equipSfx.merge()}>Hợp nhất</Btn>
      </Row>
      <Row label="Phân rã">
        {[1, 3, 10].map(n => <Btn key={n} onClick={() => equipSfx.dismantle(n)}>{n} món</Btn>)}
      </Row>
      <Row label="Rèn">
        {RARITIES.map(r => <Btn key={r.id} onClick={() => equipSfx.forge(r.id)}>{r.name}</Btn>)}
      </Row>
      <Row label="Cường hóa">
        {Array.from({ length: MAX }, (_, i) => i + 1).map(l => (
          <Btn key={l} tone={isBig(l) ? 'pink' : 'dark'} onClick={() => equipSfx.enhance(l, isBig(l))}>+{l}</Btn>
        ))}
      </Row>
      <p style={{ fontSize: 11, color: '#9a97c9' }}>
        Cao độ cường hóa theo cấp (nửa cung): {Array.from({ length: MAX }, (_, i) => (isBig(i + 1) ? 'mốc' : enhanceStep(i + 1))).join(', ')}. Phẩm đang chọn: {rar.name}.
      </p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0' }}>
      <span style={{ width: 72, fontSize: 12, color: '#c9d2ea' }}>{label}</span>
      {children}
    </div>
  );
}

audio.init();
const host = document.getElementById('root') as HTMLElement & { __root?: Root };
host.__root ??= createRoot(host);
host.__root.render(<Lab />);
