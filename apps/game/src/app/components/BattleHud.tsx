// HUD trận phủ lên canvas. Đỉnh giữa là đồng hồ thư pháp kẹp hai vệt mực, ngay dưới là
// máu tổng hai phe mảnh; góc trái là nút tạm dừng (mở bảng Tiếp tục, Bỏ qua, Bỏ hoạt ảnh, Rạp) và tên ải nhỏ; góc dưới phải là
// hai nút tròn tốc độ (bấm vòng) và Tự động; đáy là hàng chân dung phe ta, thu thành dải mảnh khi không chạm được (bật tự động).
// React chỉ render khi đổi tốc độ, đổi tự động, mở bảng tạm dừng hoặc khi vào trận mới. Máu, nộ, đồng hồ cập nhật bằng sync()
// gọi từ ticker Pixi, ghi thẳng vào DOM và chỉ ghi khi giá trị đổi, nên HUD không làm React render lại mỗi khung hình.
// Nút Bỏ hoạt ảnh (settings.skipCutin qua set_settings, nay trong bảng tạm dừng); HUD đẩy skipCutin, quality vào
// battlePrefs (battle/perf.ts) để BattleView và đo hiệu năng đọc, vì thư mục battle không đọc store.
import { skinOf } from '@nxt/core';
import { forwardRef, memo, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ULT_RAGE } from '@nxt/sim';
import { content, monetizeTextOf } from '@nxt/data';
import type { SimUnit, UnitSnap } from '@nxt/sim';
import { Portrait } from './Portrait';
import { HeroFrame } from './HeroFrame';
import { frameTierOf, frameTierOfUnit, heroTier } from '../rarity';
import type { FrameTier, RarityTier } from '../rarity';
import { setBar, Toast, uiSfx } from './kit';
import type { ToastHandle } from './kit';
import { useGame } from '../store';
import { setBattlePrefs } from '../../battle/perf';
import { FitText } from './FitText';
import { JadeButton, StoneButton } from './GameButtons';
import { STREAK_MIN, STREAK_SHAKE, StreakCounter, streakTarget } from '../../battle/streak';
import './battle-hud.css';

const gateText = () => monetizeTextOf().gate;

export interface BattleHudHandle {
  /**
   * Gọi mỗi khung hình với danh sách đơn vị của sim (Battle.units), số giây còn lại, và trận đã chạy chưa.
   * Nút bỏ qua chỉ bật khi live: bỏ qua lúc đang mở màn làm BattleView treo (mục Việc chờ luồng khác).
   */
  sync: (units: readonly SimUnit[], remain: number, live: boolean, time?: number) => void;
  /** Liên trảm cao nhất đã hiện trong trận này (đếm sống); màn kết quả tính lại từ log bằng bestStreak, ra cùng số. */
  bestStreak: () => number;
}

export interface BattleHudProps {
  units: UnitSnap[];
  stageLabel: string;
  /** Chữ to thay cho "Ải X" hoặc "Boss X" (trận phó bản ghi "Bậc N"). */
  title?: string;
  chapterName: string;
  boss: boolean;
  /**
   * Trận Săn Boss: máu boss đã có thanh lớn ở BossHud ngay dưới, nên hàng máu hai phe bỏ thanh địch (giữ chỗ cho
   * đồng hồ nằm giữa), đồng hồ to hơn và đổi màu son ở 10 giây cuối.
   */
  hunt?: boolean;
  /** Tốc độ đang chạy (đã kẹp theo maxSpeed). */
  speed: 1 | 2 | 3;
  /**
   * Khóa tốc độ và Bỏ qua (battleGate): nút trên maxSpeed và nút Bỏ qua khi canSkip tắt hiện ổ khóa, chạm thì báo lý do
   * (monetizeTextOf().gate) bằng toast, không gọi onSpeed hay onSkip.
   */
  maxSpeed: 1 | 2 | 3;
  canSkip: boolean;
  onSpeed: (s: 1 | 2 | 3) => void;
  onSkip: () => void;
  /**
   * Điều khiển tuyệt kỹ. Không truyền (sim chưa nhận lệnh, hoặc đang xem lại) thì ẩn nút Tự động và chân dung không bấm được.
   * auto tắt: chân dung đầy nộ nổi bật, chạm thì gọi onUlt(uid); chạm lúc chưa đầy chỉ rung nhẹ, không gọi gì.
   * auto bật: chân dung vẫn sáng khi đầy nộ nhưng chạm không làm gì.
   */
  control?: { auto: boolean; onAuto: (on: boolean) => void; onUlt: (uid: string) => void };
  /** Vào chế độ Rạp giữa trận: ẩn HUD, camera đạo diễn, phụ đề. Không truyền thì ẩn nút. */
  onTheater?: () => void;
  /** Bảng tạm dừng mở (true) hoặc đóng (false). Không truyền thì trận vẫn chạy sau bảng; BattleScreen nối vào để dừng ticker. */
  onPause?: (paused: boolean) => void;
  /**
   * Rời trận giữa chừng: nút Rời trận trong bảng tạm dừng, không ghi kết quả. Chỉ truyền ở chế độ chưa
   * tiêu gì lúc vào trận (Chiến dịch, Tháp, Tinh Anh, phó bản, Câu đố); Giữ Cổng, Săn Boss, Đấu trường đã trừ vé nên không có.
   */
  onLeave?: () => void;
  /**
   * Rung màn nhẹ (Liên trảm từ x3). BattleScreen nối vào BattleView.shake (camera Pixi). Không truyền thì
   * không rung. HUD đã kiểm giảm chuyển động trước khi gọi.
   */
  onShake?: (strength: number) => void;
}

/** Giảm chuyển động: prefers-reduced-motion hoặc html.motion-off (chất lượng Thấp, tắt chuyển động). */
function motionOff() {
  if (document.documentElement.classList.contains('motion-off')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
/** Bước thời gian sim lớn hơn mức này giữa hai lần sync là nhảy (bỏ qua trận, xem lại tua): không tính liên trảm. */
const STREAK_JUMP = 0.75;

interface CardRefs {
  root: HTMLElement; hp: HTMLElement; rage: HTMLElement; portrait: HTMLElement;
  hpV: number; rageV: number; ready: boolean; queued: boolean; dead: boolean; lastHit: number; sentAt: number;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Ổ khóa nhỏ vẽ bằng SVG cạnh chữ nút bị khóa (cùng nét với ổ khóa bản đồ chương). */
function LockGlyph() {
  return (
    <svg className="ml-0.5 inline-block h-[11px] w-[10px] shrink-0 align-[-1px]" viewBox="0 0 12 14" aria-hidden="true">
      <path d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" stroke="var(--color-outline)" strokeWidth="3.2" />
      <path d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" stroke="var(--color-paper-3)" strokeWidth="1.5" />
      <rect x="1" y="5.6" width="10" height="7.6" rx="2" fill="var(--color-paper-3)" stroke="var(--color-outline)" strokeWidth="1.6" />
    </svg>
  );
}

/** Vệt mực loang kẹp hai bên đồng hồ: một nét bút lông thon, đầu sát đồng hồ đậm và dày. Lật ngang cho bên phải. */
function InkSmear({ flip }: { flip?: boolean }) {
  return (
    <svg className={`hud-smear ${flip ? '-scale-x-100' : ''}`} viewBox="0 0 64 22" aria-hidden="true" preserveAspectRatio="none">
      <path d="M2 12.5C12 10 22 8.6 34 7.4 44 6.4 54 5.2 62 4.6 63.4 8 63.6 13 62.4 17.4 52 17.6 42 16.8 32 16 21 15.2 11 14.4 2 12.5Z" />
      <path d="M14 16.4C24 17.4 36 18.6 50 19.6" fill="none" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="8" cy="17.4" r="1.2" />
    </svg>
  );
}

/** Hai vạch tạm dừng nét bút lông. */
function PauseGlyph() {
  return (
    <svg viewBox="0 0 16 16" className="h-[14px] w-[14px]" aria-hidden="true">
      <path d="M4.6 2.6c.9-.3 1.9-.2 2.2.3l.1 10.4c-.4.5-1.5.6-2.3.2L4.4 3Z M9.4 2.7c.9-.3 1.9-.2 2.2.3l.1 10.3c-.4.5-1.5.6-2.3.2L9.2 3Z" fill="currentColor" />
    </svg>
  );
}

const SPEEDS = [1, 2, 3] as const;

export const BattleHud = memo(forwardRef<BattleHudHandle, BattleHudProps>(function BattleHud(p, ref) {
  const mine = p.units.filter(u => u.side === 0 && !u.spawn);   // thẻ chỉ cho tướng xếp trận, không cho đơn vị sinh giữa trận
  const cards = useRef(new Map<string, CardRefs>());
  const timer = useRef<HTMLSpanElement>(null);
  const teamL = useRef<HTMLDivElement>(null);
  const teamR = useRef<HTMLDivElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const last = useRef({ remain: -1, l: -1, r: -1, live: false });
  const toast = useRef<ToastHandle>(null);
  const streakEl = useRef<HTMLDivElement>(null);
  const streakNum = useRef<HTMLSpanElement>(null);
  const streak = useRef({ counter: new StreakCounter(), alive: new Map<string, boolean>(), t: -1 });
  const onShake = useRef(p.onShake);
  onShake.current = p.onShake;
  const [paused, setPaused] = useState(false);
  const onPause = p.onPause;
  const pause = (on: boolean) => { uiSfx(); setPaused(on); onPause?.(on); };
  // Bỏ qua đang khóa thì nút luôn bấm được (để báo lý do); sync đọc qua ref vì handle tạo một lần.
  const skipLocked = useRef(!p.canSkip);
  skipLocked.current = !p.canSkip;
  const skipCutin = useGame(s => s.state.settings.skipCutin ?? false);
  const quality = useGame(s => s.state.settings.quality);
  useEffect(() => { setBattlePrefs({ skipCutin, quality }); }, [skipCutin, quality]);
  const toggleCutin = () => {
    uiSfx();
    const r = useGame.getState().dispatch({ kind: 'set_settings', skipCutin: !skipCutin });
    if (!r.ok) toast.current?.show(r.error);
  };

  useImperativeHandle(ref, () => ({
    bestStreak: () => streak.current.counter.best,
    sync(units, remain, live, time) {
      const L = last.current;
      if (live !== L.live && skip.current) { L.live = live; skip.current.disabled = !live && !skipLocked.current; }
      if (remain !== L.remain && timer.current) {
        L.remain = remain;
        timer.current.textContent = mmss(remain);
        timer.current.classList.toggle('text-lose', remain <= 10);
        // 10 giây cuối: mỗi giây nhịp một lần (1,08 về 1 trong 0,15 giây) cùng màu son.
        if (live && remain > 0 && remain <= 10 && !motionOff()) {
          timer.current.animate([{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 150, easing: 'ease-out' });
        }
      }
      if (time !== undefined) streakTick(units, time);
      let hl = 0, ml = 0, hr = 0, mr = 0;
      const now = performance.now();
      for (const u of units) {
        // Cổng (Giữ Cổng) có máu riêng ở WaveHud và trên sân, không cộng vào thanh đội ta.
        if (u.gate) continue;
        if (u.side === 0) { hl += Math.max(0, u.hp); ml += u.maxHp; } else { hr += Math.max(0, u.hp); mr += u.maxHp; }
        const c = cards.current.get(u.uid);
        if (!c) continue;
        const hv = u.maxHp > 0 ? Math.max(0, u.hp) / u.maxHp : 0;
        if (Math.abs(hv - c.hpV) > 0.002) {
          // Mất máu rõ thì rung chân dung, giới hạn 4 lần mỗi giây. Web Animations chạy trên compositor.
          if (hv < c.hpV - 0.03 && now - c.lastHit > 250) {
            c.lastHit = now;
            c.portrait.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }], { duration: 180 });
          }
          c.hpV = setBar(c.hp, hv);
        }
        const rv = Math.min(1, u.rage / ULT_RAGE);
        if (Math.abs(rv - c.rageV) > 0.004) c.rageV = setBar(c.rage, rv);
        const dead = !u.alive;
        const ready = !dead && rv >= 1;
        if (ready !== c.ready) { c.ready = ready; c.root.classList.toggle('is-ready', ready); c.rage.classList.toggle('is-full', ready); }
        // Đã chạm, sim nhận lệnh và đang chờ tung (chờ áp sát hoặc chờ khoảng cách giữa hai tuyệt kỹ).
        const queued = ready && u.ultRequested;
        if (queued !== c.queued) { c.queued = queued; c.root.classList.toggle('is-queued', queued); }
        if (dead !== c.dead) { c.dead = dead; c.root.classList.toggle('is-dead', dead); }
      }
      const lv = ml ? hl / ml : 0, rv = mr ? hr / mr : 0;
      if (teamL.current && Math.abs(lv - L.l) > 0.002) L.l = setBar(teamL.current, lv);
      if (teamR.current && Math.abs(rv - L.r) > 0.002) L.r = setBar(teamR.current, rv);
    }
  }), []);

  /**
   * Liên trảm: đọc chuyển còn sống sang gục của địch mỗi khung, đếm số gục trong 3 giây sim (battle/streak.ts). Từ x2 hiện chữ
   * "Liên trảm xN" góc trên phải sân (một phần tử DOM luôn gắn, chỉ đổi số và chạy lại Web Animation), từ x3 rung màn nhẹ.
   * Trận mới (thời gian lùi về) thì đặt lại; bước nhảy lớn (bỏ qua) chỉ cập nhật trạng thái, không tính.
   */
  function streakTick(units: readonly SimUnit[], time: number) {
    const S = streak.current;
    if (time < S.t) { S.counter.reset(); S.alive.clear(); }
    const jump = S.t >= 0 && time - S.t > STREAK_JUMP;
    S.t = time;
    let n = 0;
    for (const u of units) {
      const was = S.alive.get(u.uid) ?? true;
      if (was !== u.alive) S.alive.set(u.uid, u.alive);
      if (was && !u.alive && !jump && streakTarget(u)) n = S.counter.push(time);
    }
    if (n < STREAK_MIN || !streakEl.current || !streakNum.current) return;
    streakNum.current.textContent = `x${n}`;
    const off = motionOff();
    streakEl.current.getAnimations().forEach(a => a.cancel());
    streakEl.current.animate(off
      ? [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [
          { opacity: 0, transform: 'scale(1.4) rotate(-4deg)' },
          { opacity: 1, transform: 'scale(1) rotate(-4deg)', offset: 0.12, easing: 'ease-out' },
          { opacity: 1, transform: 'scale(1) rotate(-4deg)', offset: 0.8 },
          { opacity: 0, transform: 'scale(1.06) rotate(-4deg)' }
        ], { duration: 1150, fill: 'forwards' });
    if (n >= STREAK_SHAKE && !off) onShake.current?.(0.25);
  }

  // Callback ref ổn định theo uid, để lần render lại (đổi tốc độ) không xóa trạng thái đã ghi vào DOM.
  const binders = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const bind = (uid: string) => {
    let f = binders.current.get(uid);
    if (!f) {
      f = root => {
        if (!root) { cards.current.delete(uid); return; }
        cards.current.set(uid, {
          root, hp: root.querySelector('.bar-hp')!, rage: root.querySelector('.bar-rage')!, portrait: root.querySelector('.portrait')!,
          hpV: 1, rageV: -1, ready: false, queued: false, dead: false, lastHit: 0, sentAt: 0
        });
      };
      binders.current.set(uid, f);
    }
    return f;
  };

  const manual = !!p.control && !p.control.auto;
  const onUlt = p.control?.onUlt;
  const tap = (uid: string) => {
    const c = cards.current.get(uid);
    if (!manual || !onUlt || !c || c.dead) return;
    const now = performance.now();
    if (c.ready) {
      // Chặn chạm hai lần liên tiếp trước khi sim kịp nhận lệnh, và không gửi lại khi lệnh đang chờ tung.
      if (c.queued || now - c.sentAt < 400) return;
      c.sentAt = now;
      c.portrait.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.86)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
      onUlt(uid);
    } else {
      // Chưa đầy nộ: rung nhẹ và nháy thanh nộ, không gửi lệnh.
      c.portrait.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-5deg)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(0)' }], { duration: 200 });
      c.rage.animate([{ opacity: 1 }, { opacity: 0.25 }, { opacity: 1 }], { duration: 300 });
    }
  };

  // Nút tốc độ bấm vòng 1, 2, 3. Mức kế bị khóa (battleGate) thì báo lý do bằng toast và quay về x1, để vẫn vòng được.
  const cycleSpeed = () => {
    uiSfx();
    const next = SPEEDS[(SPEEDS.indexOf(p.speed) + 1) % SPEEDS.length]!;
    if (next > p.maxSpeed) {
      toast.current?.show(gateText()[next === 3 ? 'speed3' : 'speed2']);
      if (p.speed !== 1) p.onSpeed(1);
    } else p.onSpeed(next);
  };
  const stageTitle = p.title ?? `${p.boss ? 'Boss ' : 'Ải '}${p.stageLabel}`;
  // Đóng bảng tạm dừng rồi làm việc khác (Bỏ qua, Rạp), không phát âm bấm hai lần.
  const closeThen = (f: () => void) => { setPaused(false); onPause?.(false); f(); };

  return (
    <>
      {/* Đỉnh: nút tạm dừng và tên ải nhỏ ở góc trái; đồng hồ kẹp hai vệt mực và máu tổng hai phe mảnh ở giữa. */}
      <div className="safe-top pointer-events-none absolute inset-x-0 top-0 z-10 px-2">
        <div className="relative min-h-[48px]">
          <div className="absolute left-0 top-0 flex items-center gap-1.5">
            <button className="hud-round hud-pause pointer-events-auto" data-testid="pause" data-sfx="none" aria-label="Tạm dừng"
              onClick={() => pause(true)}><PauseGlyph /></button>
            <div className="hud-stage leading-none">
              <span className={`title-brush block text-[13px] ${p.boss ? 'text-lose' : 'text-gold'}`}>{stageTitle}</span>
              <FitText className="max-w-[72px] text-[9.5px] font-bold">{p.chapterName}</FitText>
            </div>
          </div>
          <div className="hud-clock-wrap">
            <div className="hud-clock">
              <InkSmear />
              <span ref={timer} className={`hud-timer num ${p.hunt ? 'is-hunt' : ''}`} data-testid="timer">0:00</span>
              <InkSmear flip />
            </div>
            <div className="hud-team">
              <div ref={teamL} className="bar bar-hp hud-team-bar"><div className="bar-trail" /><div className="bar-fill" /></div>
              <div ref={teamR} className={`bar bar-enemy hud-team-bar -scale-x-100 ${p.hunt ? 'invisible' : ''}`}><div className="bar-trail" /><div className="bar-fill" /></div>
            </div>
          </div>
        </div>
      </div>

      {/* Liên trảm: chữ thư pháp son viền mực góc trên phải sân, ẩn tới khi streakTick chạy Web Animation. */}
      <div ref={streakEl} className="hud-streak pointer-events-none absolute z-10" data-testid="hud-streak" aria-hidden>
        <span className="hud-streak-k">Liên trảm</span> <span ref={streakNum} className="hud-streak-n">x2</span>
      </div>

      {/* Bảng tạm dừng: luôn gắn trong DOM (ẩn khi đóng) để sync giữ được nút Bỏ qua. Chạm ra ngoài là Tiếp tục. */}
      <div className={`modal-veil absolute inset-0 z-30 place-items-center px-4 ${paused ? 'grid' : 'hidden'}`} onClick={() => pause(false)} data-testid="pause-panel">
        <div className="w-full max-w-[270px] animate-pop-in" onClick={e => e.stopPropagation()}>
          <div className="silk">
            <div className="silk-title">Tạm dừng</div>
            <FitText className="mb-2.5 block text-center text-[13px] font-bold text-inkmuted">{p.chapterName ? `${stageTitle}, ${p.chapterName}` : stageTitle}</FitText>
            <div className="flex flex-col gap-2">
              <JadeButton data-testid="resume" onClick={() => pause(false)}>Tiếp tục</JadeButton>
              <StoneButton ref={skip} disabled={p.canSkip && !last.current.live} aria-disabled={!p.canSkip}
                className={p.canSkip ? '' : 'opacity-60'} data-testid="skip"
                onClick={() => { if (p.canSkip) closeThen(p.onSkip); else toast.current?.show(gateText().skip); }}>
                Bỏ qua{!p.canSkip && <LockGlyph />}
              </StoneButton>
              {skipCutin
                ? <JadeButton data-testid="skip-cutin" aria-pressed onClick={toggleCutin} sfx="none">Bỏ hoạt ảnh: Bật</JadeButton>
                : <StoneButton data-testid="skip-cutin" aria-pressed={false} onClick={toggleCutin} sfx="none">Bỏ hoạt ảnh: Tắt</StoneButton>}
              {p.onTheater && (
                <StoneButton data-testid="theater" onClick={() => closeThen(p.onTheater!)}>Rạp</StoneButton>
              )}
              {p.onLeave && (
                <StoneButton data-testid="leave" onClick={() => closeThen(p.onLeave!)}>Rời trận</StoneButton>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Đáy: hai nút tròn ở góc phải, dưới là hàng chân dung phe ta. Bật tự động (hoặc xem lại) thì hàng thu thành dải mảnh. */}
      <div className={`hud-foot safe-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 px-2 ${manual ? '' : 'is-compact'}`}>
        <div className="mx-auto mb-2 flex max-w-[420px] items-end justify-end gap-2">
          {manual && <span className="chip mr-auto animate-pop-in py-0 text-[11px] text-gold">Chạm chân dung sáng để tung chiêu</span>}
          <button className={`hud-round hud-speed pointer-events-auto ${p.speed > 1 ? 'is-fast' : ''}`} data-testid="speed" data-speed={p.speed} data-sfx="none"
            aria-label={`Tốc độ x${p.speed}`} onClick={cycleSpeed}>
            <span className="hud-round-text">x{p.speed}</span>
            {p.maxSpeed < 3 && <span className="hud-round-lock"><LockGlyph /></span>}
          </button>
          {p.control && (
            <button data-testid="auto" data-sfx="none" aria-pressed={p.control.auto} aria-label={`Tự động: ${p.control.auto ? 'Bật' : 'Tắt'}`}
              onClick={() => { uiSfx(); p.control!.onAuto(!p.control!.auto); }}
              className={`hud-round hud-auto pointer-events-auto ${p.control.auto ? 'is-on' : ''}`}>
              <span className="hud-round-text hud-auto-text">Tự<br />động</span>
            </button>
          )}
        </div>
        {/* className của thẻ chân dung giữ cố định: sync gắn is-ready, is-dead bằng classList, React đổi className sẽ xóa mất.
            Chế độ tay bật bằng lớp hud-manual ở khung chứa, dải mảnh bằng is-compact ở khung đáy. */}
        <div className={`hud-row mx-auto flex max-w-[420px] justify-center gap-1.5 ${manual ? 'hud-manual' : ''}`} data-testid="hud-portraits">
          {mine.map(u => (
            <button key={u.uid} ref={bind(u.uid)} data-uid={u.uid} data-testid={`hud-${u.heroId}`}
              className="hud-card max-w-[76px] flex-1 basis-0 text-left"
              onClick={() => tap(u.uid)} data-sfx="none" tabIndex={manual ? 0 : -1}>
              <div className="hud-ready" />
              <span className="hud-ready-tag chip px-1.5 py-0 text-[10px]">
                <span className="tag-auto">NỘ ĐẦY</span><span className="tag-manual">CHẠM</span><span className="tag-queued">SẮP TUNG</span>
              </span>
              {/* Chân dung trong khung bậc; VFX bậc 3, 4 chỉ bùng đủ khi nộ đầy (hud-card.is-ready, battle-hud.css). */}
              <HeroFrame rarity={hudLook(u).rarity} tier={hudLook(u).tier} className="hud-frame hf-sm w-full"
                overlay={<span className="hud-level absolute rounded-md bg-[rgba(14,20,19,0.85)] px-1 text-[10px] font-extrabold leading-tight">{u.level}</span>}>
                <Portrait heroId={u.heroId} skin={u.side === 0 ? skinOf(useGame.getState().state, u.heroId) : undefined} className="w-full">
                  <div className="hud-dead-tag absolute inset-0 place-items-center bg-[rgba(14,20,19,0.45)] title-brush text-[17px] text-lose"><span className="relative">Gục</span></div>
                </Portrait>
              </HeroFrame>
              <div className="bar bar-hp hud-card-hp mt-1 h-2.5"><div className="bar-trail" /><div className="bar-fill" /></div>
              {/* Tướng R không có tuyệt kỹ, không tích nộ: giữ chỗ thanh nộ cho thẻ đều nhau nhưng ẩn đi. */}
              <div className={`bar bar-rage hud-card-rage mt-0.5 h-2 ${content.heroes[u.heroId]?.ultimate ? '' : 'invisible'}`}><div className="bar-fill" style={{ transform: `scaleX(${Math.min(1, u.rage / ULT_RAGE)})` }} /></div>
            </button>
          ))}
        </div>
      </div>
      <Toast ref={toast} className="top-20" />
    </>
  );
}));

/** Bậc khung và bậc VFX của thẻ HUD: tướng trong save theo save, tướng mượn (thử, hướng dẫn) theo sao của đơn vị. */
function hudLook(u: { heroId: string }): { rarity: RarityTier; tier: FrameTier } {
  const state = useGame.getState().state;
  const def = content.heroes[u.heroId];
  const own = state.heroes[u.heroId];
  return {
    rarity: def ? heroTier(def, own) : 'R',
    tier: frameTierOf(state, u.heroId) ?? frameTierOfUnit({ heroId: u.heroId, star: (u as { star?: number }).star })
  };
}
