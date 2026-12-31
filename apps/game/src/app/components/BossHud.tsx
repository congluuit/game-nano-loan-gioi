// HUD trận Săn Boss, tông Giấy Mực (boss-hud.css): tên boss và pha, thanh máu lớn của ngày (máu tối đa) chia nấc
// theo mốc phần trăm của bossData.milestones, phần máu bào được trong lượt này là giấy ngà kẻ sọc nằm giữa máu hiện tại và
// máu lúc vào trận, phần đã mất từ lượt trước để trống rãnh mực; số sát thương lượt này lớn, nảy khi tăng; vượt một mốc thì
// thanh nháy, vạch mốc thành vàng đồng, hiện tên mốc và gọi bossSfx.milestone. Pha cuối (nổi điên) thanh và nhãn pha ngả son sẫm.
// Đặt ngay dưới dải trên của BattleHud (đồng hồ kẹp vệt mực và máu tổng hai phe, cao chừng 48 px dưới safe-top), giữa
// màn, không nhận chạm.
// BattleScreen gắn cạnh BattleHud trong trận boss và gọi sync mỗi khung từ sim (bossHudState). Máu, số sát thương, nấc mốc
// ghi thẳng vào DOM khi đổi (như BattleHud), React chỉ render khi đổi pha hoặc khi hiện tên mốc.
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { Battle } from '@nxt/sim';
import { bossData, bossMilestoneHp, bossTextOf } from '@nxt/data';
import type { BossBattleDef } from '@nxt/data';
import { bossSfx } from '../../audio/boss';
import './boss-hud.css';
import { FitText } from './FitText';

export interface BossHudState {
  name: string;
  /** Máu boss lúc này, máu tối đa của ngày, máu lúc vào trận (máu tối đa trừ sát thương cộng dồn trước lượt này). */
  hp: number;
  maxHp: number;
  startHp: number;
  /** Sát thương lượt này (startHp - hp, không âm). */
  damage: number;
  /** Pha boss (0 là pha đầu). */
  phase: number;
  /** Số pha của boss (HeroDef.phases). */
  phases: number;
  /** Tên các pha theo HeroDef.phases (phần tử i là tên pha i + 1). */
  phaseNames?: string[];
}

export interface BossHudHandle {
  sync: (s: BossHudState) => void;
}

/** Trạng thái HUD từ sim đang chạy; battle null là lúc chưa chạy (khung đầu). */
export function bossHudState(b: Battle | null, def: BossBattleDef): BossHudState {
  const u = b?.units.find(x => x.side === 1 && x.boss && !x.temp);
  const hp = u ? Math.max(0, Math.round(u.hp)) : def.hp;
  return {
    name: def.hero.name, hp, maxHp: def.maxHp, startHp: def.hp, damage: Math.max(0, def.hp - hp),
    phase: u?.phase ?? 0, phases: def.hero.phases?.length ?? 0, phaseNames: (def.hero.phases ?? []).map(p => p.name ?? '')
  };
}

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN');
/** Mốc 100% là boss gục, không vẽ vạch (là mép trái thanh). */
const MARKS = bossData.milestones.map((m, i) => ({ i, pct: m.pct })).filter(m => m.pct < 1);
const POP_MS = 1800;

interface Live { key: string; hp: number; damage: number; reached: Set<number>; popAt: number }

/** Lượt nhận ra theo máu tối đa và máu lúc vào trận. */
const fightKey = (s: BossHudState) => `${s.maxHp}:${s.startHp}`;
/** Số của một lượt mới: mốc đã qua trước lượt này vàng sẵn, không nháy. */
function freshLive(s: BossHudState): Live {
  const before = MARKS.filter(m => s.maxHp - s.startHp >= bossMilestoneHp(bossData.milestones[m.i]!, s.maxHp)).map(m => m.i);
  return { key: fightKey(s), hp: s.hp, damage: s.damage, reached: new Set(before), popAt: 0 };
}

export const BossHud = forwardRef<BossHudHandle, { initial: BossHudState }>(function BossHud({ initial }, ref) {
  const [phase, setPhase] = useState(initial.phase);
  const [pop, setPop] = useState<{ key: number; text: string } | null>(null);
  const fill = useRef<HTMLDivElement>(null);
  const trail = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const sonFlash = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const dmg = useRef<HTMLSpanElement>(null);
  const pct = useRef<HTMLSpanElement>(null);
  const ticks = useRef(new Map<number, HTMLElement[]>());
  const popTimer = useRef(0);
  const s0 = initial;
  const maxHp = Math.max(1, s0.maxHp);
  const live = useRef<Live>(freshLive(s0));

  /** Ghi số của live vào DOM (máu, số sát thương, nấc mốc), dùng khi sang lượt mới. */
  const paint = () => {
    const L = live.current;
    const t = `scaleX(${Math.max(0, Math.min(1, L.hp / maxHp)).toFixed(4)})`;
    if (fill.current) fill.current.style.transform = t;
    if (trail.current) trail.current.style.transform = t;
    if (dmg.current) dmg.current.textContent = fmt(L.damage);
    if (pct.current) pct.current.textContent = pctText(L.damage, maxHp);
    for (const [i, els] of ticks.current) for (const el of els) el.classList.toggle('is-reached', L.reached.has(i));
  };
  // Lượt mới: BattleScreen có thể giữ nguyên BossHud giữa hai lượt (bỏ snaps rồi đặt lại trong cùng một lần render), nên tự
  // đặt lại số, mốc, pha khi máu lúc vào trận đổi; cùng máu (xem lại, lượt trước không bào được gì) thì sync bắt ở sát thương về 0.
  const key = fightKey(s0);
  if (live.current.key !== key) {
    live.current = freshLive(s0);
    if (phase !== s0.phase) setPhase(s0.phase);
    if (pop) setPop(null);
  }
  useLayoutEffect(paint, [key]);

  useImperativeHandle(ref, () => ({
    sync(next) {
      if (next.damage === 0 && live.current.damage > 0) {
        live.current = freshLive(next);
        paint();
        setPop(null);
      }
      const L = live.current;
      if (next.phase !== phase) {
        // Vào pha mới giữa lượt (không phải đặt lại lượt) thì dập tên pha lên thanh máu và nháy son.
        // Sim phát sự kiện phase và ghi SimUnit.phase (bossHudState đọc thẳng), không suy từ ngưỡng máu. Rung màn đã có ở
        // BattleView.bossPhase (camera), ở đây không rung thêm.
        if (next.phase > phase && next.phase > 0) phaseStamp(next);
        setPhase(next.phase);
      }
      if (next.hp === L.hp) return;
      const v = Math.max(0, Math.min(1, next.hp / maxHp));
      const t = `scaleX(${v.toFixed(4)})`;
      if (fill.current) fill.current.style.transform = t;
      if (trail.current) trail.current.style.transform = t;
      if (dmg.current) dmg.current.textContent = fmt(next.damage);
      if (pct.current) pct.current.textContent = pctText(next.damage, maxHp);
      const now = performance.now();
      if (next.damage > L.damage && now - L.popAt > 120 && dmg.current) {
        // Số nảy khi tăng, tối đa chừng 8 lần mỗi giây; Web Animations chạy trên compositor.
        L.popAt = now;
        dmg.current.animate([{ transform: 'scale(1.22)' }, { transform: 'scale(0.96)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
      }
      L.hp = next.hp; L.damage = next.damage;
      // Mốc vượt trong lượt này: theo sát thương cộng dồn của ngày.
      const total = next.maxHp - next.hp;
      for (const m of MARKS) {
        if (L.reached.has(m.i) || total < bossMilestoneHp(bossData.milestones[m.i]!, next.maxHp)) continue;
        L.reached.add(m.i);
        for (const el of ticks.current.get(m.i) ?? []) el.classList.add('is-reached');
        flash.current?.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 520, easing: 'ease-out' });
        bossSfx.milestone(m.i);
        const name = bossTextOf().milestones[m.i];
        setPop({ key: now, text: `Mốc ${Math.round(m.pct * 100)}%${name ? `: ${name}` : ''}` });
        window.clearTimeout(popTimer.current);
        popTimer.current = window.setTimeout(() => setPop(null), POP_MS);
      }
    }
  }), [phase, maxHp]);

  /** Chữ tên pha dập trên thanh máu (140% về 100%, giữ, tan) và thanh nháy son ba lần; một phần tử luôn gắn, không render React. */
  function phaseStamp(next: BossHudState) {
    const name = next.phaseNames?.[next.phase - 1];
    const off = document.documentElement.classList.contains('motion-off') || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (stamp.current) {
      stamp.current.textContent = `Pha ${next.phase + 1}${name ? `: ${name}` : ''}`;
      stamp.current.getAnimations().forEach(a => a.cancel());
      stamp.current.animate(off
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
        : [
            { opacity: 0, transform: 'translate(-50%, -50%) scale(1.4)' },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.14, easing: 'ease-out' },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.8 },
            { opacity: 0, transform: 'translate(-50%, -50%) scale(1.04)' }
          ], { duration: 1400, fill: 'forwards' });
    }
    sonFlash.current?.animate(off ? [{ opacity: 0.6 }, { opacity: 0 }]
      : [{ opacity: 0 }, { opacity: 0.85 }, { opacity: 0.1 }, { opacity: 0.75 }, { opacity: 0.1 }, { opacity: 0.6 }, { opacity: 0 }], { duration: off ? 400 : 900 });
  }

  const bind = (i: number) => (el: HTMLElement | null) => {
    if (!el) return;
    const list = ticks.current.get(i) ?? [];
    if (!list.includes(el)) list.push(el);
    ticks.current.set(i, list);
  };
  const reached = (i: number) => live.current.reached.has(i);
  const rage = s0.phases > 0 && phase >= s0.phases;
  const phaseName = phase > 0 ? s0.phaseNames?.[phase - 1] : '';
  const width = (n: number) => `scaleX(${Math.max(0, Math.min(1, n / maxHp)).toFixed(4)})`;
  const hp = live.current.hp;

  return (
    <div className={`boss-hud pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center px-3 ${rage ? 'is-rage' : ''}`}
      style={{ top: 'calc(max(10px, env(safe-area-inset-top, 0px)) + 52px)' }} data-testid="boss-hud">
      <div className="boss-hud-panel relative w-full max-w-[360px]">
        <div ref={stamp} className="boss-hud-stamp title-brush" data-testid="boss-hud-stamp" aria-hidden />
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1 leading-none">
            <FitText as="div" className="boss-hud-name title-brush text-[16px] leading-[1.15]" data-testid="boss-hud-name">{s0.name}</FitText>
            <FitText as="div" className={`boss-hud-phase text-[10px] font-extrabold leading-[13px] ${rage ? 'is-rage' : ''}`} data-testid="boss-hud-phase">
              {phase > 0 ? `Pha ${phase + 1}${phaseName ? `: ${phaseName}` : ''}` : 'Pha 1'}
            </FitText>
          </div>
          <div className="flex shrink-0 items-baseline gap-1 leading-none">
            <span className="mr-1.5 text-[10px] font-extrabold text-muted">Lượt này</span>
            <span ref={dmg} className="boss-hud-dmg title-brush num text-[24px]" data-testid="boss-hud-damage">{fmt(live.current.damage)}</span>
            <span ref={pct} className="num ml-1 text-[10px] font-extrabold text-cream/80">{pctText(live.current.damage, maxHp)}</span>
          </div>
        </div>
        <div className="boss-hud-bar mt-1">
          <div className="bh-seg bh-start" style={{ transform: width(s0.startHp) }} />
          <div ref={trail} className="bh-seg bh-trail" style={{ transform: width(hp) }} />
          <div ref={fill} className="bh-seg bh-fill" style={{ transform: width(hp) }} data-testid="boss-hud-fill" />
          {MARKS.map(m => (
            <div key={m.i} ref={bind(m.i)} className={`bh-tick ${reached(m.i) ? 'is-reached' : ''}`} style={{ left: `${(1 - m.pct) * 100}%` }} />
          ))}
          <div ref={flash} className="bh-flash" />
          <div ref={sonFlash} className="bh-flash bh-son" />
        </div>
        <div className="boss-hud-marks">
          {MARKS.map(m => (
            <span key={m.i} ref={bind(m.i)} className={reached(m.i) ? 'is-reached' : ''} style={{ left: `${(1 - m.pct) * 100}%` }}>{Math.round(m.pct * 100)}%</span>
          ))}
        </div>
      </div>
      {pop && (
        <div key={pop.key} className="boss-hud-pop chip chip-paper mt-1 px-2.5 py-0 text-[12px]" data-testid="boss-hud-milestone">{pop.text}</div>
      )}
    </div>
  );
});

/** Phần trăm máu tối đa của ngày, một chữ số thập phân kiểu Việt ("12,3%"). */
function pctText(damage: number, maxHp: number) {
  return `${(Math.floor((damage / maxHp) * 1000) / 10).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}
