// Màn tải (loading.css và components/loading/**): tiến độ thật từ preloadBoot,
// mẹo hài xoay vòng (loading_text), con rối tướng chạy dọc thanh tiến độ (dựng bằng DOM, loading/RunnerRig.tsx).
// Màn này hiện trước khi có store và Pixi nên chỉ dùng React, CSS và @nxt/data. Gắn vào app: BootGate (dưới) hoặc tự
// dùng Loading với useBootLoader. Thử nhanh: ?loadingdemo=1 (loading/demo.tsx).
// Thanh tiến độ thành nét cọ son quét dần từ trái (mặt nạ mép rách vẽ bằng
// SVG trong loading.css, quét bằng mask-position), phần trăm chữ thư pháp chạy số (loading/brush.ts), mẹo mới hiện bằng mực
// loang, tới 100% thì nét cọ dập (scale 1,04 rồi về) trước khi ẩn. Đứng yên khi still, prefers-reduced-motion, html.motion-off.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { loadingStageText, loadingText } from '@nxt/data';
import type { LoadProgress } from '../../assets/preload';
import { RunnerRig, pickRunner } from './loading/RunnerRig';
import { useBootLoader } from './loading/useBootLoader';
import { revealPos, stepToward } from './loading/brush';
import { JadeButton } from './GameButtons';
import type { BootLoadFn } from './loading/useBootLoader';
import './loading.css';

export interface LoadingProps {
  progress: LoadProgress | null;
  /** Có lỗi thì hiện khung lỗi kèm nút Thử lại thay cho thanh tiến độ. */
  error?: unknown;
  onRetry?: () => void;
  /** Tướng chạy; bỏ trống thì chọn ngẫu nhiên một lần. */
  heroId?: string;
  /** Đang ẩn dần (tải xong). */
  leaving?: boolean;
  /** Tắt mọi chuyển động (như prefers-reduced-motion); dùng cho ảnh chụp. */
  still?: boolean;
}

const TIP_MS = 4200;

function prefersReducedMotion(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/** Mẹo xoay vòng, bắt đầu ở câu ngẫu nhiên, không lặp lại câu vừa hiện. */
function useTip(): { text: string; key: number } {
  const tips = loadingText.tips;
  const [i, setI] = useState(() => Math.floor(Math.random() * Math.max(1, tips.length)));
  useEffect(() => {
    if (tips.length < 2) return;
    const id = window.setInterval(() => setI(k => (k + 1 + Math.floor(Math.random() * (tips.length - 1))) % tips.length), TIP_MS);
    return () => window.clearInterval(id);
  }, [tips.length]);
  return { text: tips[i] ?? '', key: i };
}

/** Số phần trăm hiển thị chạy dần tới số thật (rAF); still thì nhảy thẳng. */
function useCountUp(target: number, still: boolean): number {
  const [shown, setShown] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    if (still || target <= cur.current) { cur.current = target; setShown(target); return; }
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      cur.current = stepToward(cur.current, target, t - last);
      last = t;
      setShown(Math.round(cur.current));
      if (cur.current < target) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, still]);
  return shown;
}

export function Loading({ progress, error, onRetry, heroId, leaving = false, still = false }: LoadingProps) {
  const hero = useMemo(() => heroId ?? pickRunner(), [heroId]);
  const reducedPref = useMemo(prefersReducedMotion, []);
  const reduced = still || reducedPref;
  const tip = useTip();
  const failed = !!error;

  // Phần trăm không lùi trong một lượt tải (giai đoạn sau có thể báo total mới); lượt mới (done = 0) thì về 0.
  const best = useRef(0);
  const raw = progress && progress.total > 0 ? Math.min(1, Math.max(0, progress.done / progress.total)) : 0;
  if (!progress || progress.done <= 0) best.current = 0;
  best.current = Math.max(best.current, raw);
  const pct = Math.round(best.current * 100);
  const stage = progress?.stage ?? 'start';
  const shownPct = useCountUp(pct, reduced);
  const done = pct >= 100;

  return (
    <div className={`ld-screen ${leaving ? 'is-leaving' : ''} ${reduced ? 'is-still' : ''} ${done ? 'is-done' : ''}`} role="status" aria-live="polite" data-testid="loading-screen">
      <div className="ld-bg" aria-hidden />
      <div className="ld-mist" aria-hidden><i /><i /></div>

      <div className="ld-logo">
        <div className="ld-logo-nano">NANO</div>
        <div className="ld-logo-main brush-xl">Loạn Giới</div>
        <span className="ld-seal" aria-hidden><i>Thiên</i><i>Thư</i></span>
      </div>

      <div className="ld-mid">
        {failed ? (
          <div className="ld-error" data-testid="loading-error">
            <RunnerRig heroId={hero} size={96} still className="ld-error-hero" />
            <div className="ld-error-title font-brush">{loadingText.ui.errorTitle}</div>
            <p className="ld-error-body">{loadingText.ui.errorBody}</p>
            {onRetry && (
              <JadeButton className="ld-retry" onClick={onRetry} data-testid="loading-retry">{loadingText.ui.retry}</JadeButton>
            )}
          </div>
        ) : (
          <div className="ld-track-wrap">
            <div className="ld-lane">
              <div className="ld-runner" style={{ left: `${pct}%` }}>
                <RunnerRig heroId={hero} size={112} still={reduced} />
                {!reduced && <div className="ld-dust" aria-hidden><i /><i /><i /></div>}
              </div>
            </div>
            <div className="ld-track" aria-hidden>
              <div className="ld-brush">
                <div className="ld-brush-trace" />
                <div className="ld-fill" style={{ WebkitMaskPosition: `0 0, ${revealPos(pct)} 0`, maskPosition: `0 0, ${revealPos(pct)} 0` }} />
              </div>
              <div className="ld-tip-head" style={{ transform: `translateX(${pct}%)` }}><i /></div>
              {done && <div className="ld-splash"><i /><i /><i /><i /><i /></div>}
            </div>
            <div className="ld-row">
              <span className="ld-stage" data-testid="loading-stage">{loadingStageText(stage)}</span>
              <span className="ld-pct title-brush" data-testid="loading-pct" data-pct={pct}>{shownPct}<small>%</small></span>
            </div>
          </div>
        )}
      </div>

      <div className="ld-tip safe-bottom">
        <div className="ld-tip-card">
          <span className="ld-tip-label">{loadingText.ui.tipLabel}</span>
          <p key={tip.key} className="ld-tip-text" data-testid="loading-tip">{tip.text}</p>
        </div>
      </div>
    </div>
  );
}

export interface BootGateProps {
  children: ReactNode;
  /** Hàm tải, mặc định preloadBoot. */
  load?: BootLoadFn;
  /** Thời gian ẩn dần (ms) sau khi tải xong. */
  fadeMs?: number;
}

/**
 * Bọc app: hiện màn tải tới khi load xong rồi mới dựng children, màn tải ẩn dần đè lên trên. Lỗi thì giữ màn tải với
 * nút Thử lại. Tải xong rất nhanh (dưới 120 ms, ví dụ bản đã có cache) thì không hiện màn tải để khỏi chớp.
 */
export function BootGate({ children, load, fadeMs = 380 }: BootGateProps) {
  const { progress, error, ready, retry } = useBootLoader(load);
  const [shown, setShown] = useState(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), 120);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(() => setGone(true), fadeMs);
    return () => window.clearTimeout(id);
  }, [ready, fadeMs]);
  const overlay = (shown || error) && !gone;
  return (
    <>
      {ready && children}
      {overlay && <Loading progress={progress} error={error} onRetry={retry} leaving={ready} />}
    </>
  );
}
