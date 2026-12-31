// Chế độ thử màn tải: ?loadingdemo=1 dựng màn tải đè lên game với tiến độ giả (preloadBoot thật ở bản dev xong gần như
// ngay). Giá trị: 1 chạy vòng lặp qua các giai đoạn; still dừng ở 62% (chụp ảnh); error hỏng ở 40% để thử nút Thử lại
// (lần thử lại thì chạy hết). Thêm &hero=<id> để chọn tướng chạy. Đăng ký ở labs/registry.json (mục game).
import { useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import type { LoadProgress } from '../../../assets/preload';
import { Loading } from '../Loading';
import { useBootLoader } from './useBootLoader';
import type { BootLoadFn } from './useBootLoader';

/** Giai đoạn giả: khóa, số phần, thời gian mỗi phần (ms). */
const STAGES: Array<[string, number, number]> = [['code', 6, 260], ['ui', 8, 180], ['rigs', 10, 220], ['audio', 4, 260]];
const TOTAL = STAGES.reduce((s, x) => s + x[1], 0);

const wait = (ms: number) => new Promise<void>(ok => window.setTimeout(ok, ms));

export type DemoMode = 'loop' | 'still' | 'error';

/** Hàm tải giả cùng chữ ký preloadBoot. stopAt: dừng hẳn (không resolve) ở phần trăm này; failAt: ném lỗi ở phần trăm này. */
export function fakeBoot(opts: { stopAt?: number; failAt?: number } = {}): BootLoadFn {
  return async (onProgress: (p: LoadProgress) => void) => {
    let done = 0;
    onProgress({ done, total: TOTAL, stage: 'start' });
    await wait(300);
    for (const [stage, n, ms] of STAGES) {
      for (let i = 0; i < n; i++) {
        await wait(ms * (0.6 + Math.random() * 0.8));
        done++;
        onProgress({ done, total: TOTAL, stage });
        const pct = done / TOTAL;
        if (opts.failAt != null && pct >= opts.failAt) throw new Error('fake load error');
        if (opts.stopAt != null && pct >= opts.stopAt) return new Promise<void>(() => {});
      }
    }
    onProgress({ done: TOTAL, total: TOTAL, stage: 'done' });
    await wait(600);
  };
}

function LoadingDemo({ mode, hero }: { mode: DemoMode; hero?: string }) {
  // Lỗi chỉ ở lượt đầu, thử lại thì chạy hết.
  const loads = useMemo(() => {
    let n = 0;
    const ok = fakeBoot();
    const first = mode === 'still' ? fakeBoot({ stopAt: 0.62 }) : mode === 'error' ? fakeBoot({ failAt: 0.4 }) : ok;
    return (p: (x: LoadProgress) => void) => (n++ === 0 ? first(p) : ok(p));
  }, [mode]);
  const { progress, error, ready, retry } = useBootLoader(loads);
  useEffect(() => {
    if (!ready) return;
    const id = window.setTimeout(retry, 1400);
    return () => window.clearTimeout(id);
  }, [ready, retry]);
  return <Loading progress={progress} error={error} onRetry={retry} heroId={hero} still={mode === 'still'} />;
}

export function loadingDemoMode(search = window.location.search): DemoMode | null {
  const v = new URLSearchParams(search).get('loadingdemo');
  if (v == null || v === '0') return null;
  return v === 'still' || v === 'error' ? v : 'loop';
}

/** Dựng màn tải thử đè lên trang (gọi từ main.tsx khi có ?loadingdemo). */
export function mountLoadingDemo(mode: DemoMode = loadingDemoMode() ?? 'loop') {
  const hero = new URLSearchParams(window.location.search).get('hero') ?? undefined;
  let el = document.getElementById('loading-demo');
  if (!el) {
    el = document.createElement('div');
    el.id = 'loading-demo';
    document.body.appendChild(el);
  }
  const root = createRoot(el);
  root.render(<LoadingDemo mode={mode} hero={hero} />);
  return () => { root.unmount(); el?.remove(); };
}
