// Chạy hàm tải (mặc định preloadBoot) và giữ tiến độ, lỗi, cờ xong cho màn tải. retry() chạy lại từ đầu.
import { useCallback, useEffect, useState } from 'react';
import { preloadBoot } from '../../../assets/preload';
import type { LoadProgress } from '../../../assets/preload';

export type BootLoadFn = (onProgress: (p: LoadProgress) => void) => Promise<void>;

export interface BootLoader {
  progress: LoadProgress | null;
  error: unknown;
  ready: boolean;
  retry: () => void;
}

export function useBootLoader(load: BootLoadFn = preloadBoot): BootLoader {
  const [progress, setProgress] = useState<LoadProgress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let dead = false;
    setError(null);
    setReady(false);
    setProgress(null);
    load(p => { if (!dead) setProgress(p); }).then(
      () => { if (!dead) setReady(true); },
      err => { if (!dead) setError(err ?? new Error('load failed')); }
    );
    return () => { dead = true; };
    // load đổi theo lượt thử không cần chạy lại; chỉ attempt mới kích hoạt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const retry = useCallback(() => setAttempt(a => a + 1), []);
  return { progress, error, ready, retry };
}
