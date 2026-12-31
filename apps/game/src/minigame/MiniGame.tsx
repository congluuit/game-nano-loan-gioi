// Component React bọc createMiniGame để gắn vào màn hình của game chính.
import { useEffect, useRef } from 'react';
import { createMiniGame } from './index';
import type { MiniGameHandle, MiniGameOptions } from './index';

export function MiniGame(props: MiniGameOptions & { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  // Hàm gọi lại đổi giữa các lần render thì đọc qua ref, không khởi tạo lại cả canvas.
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    let handle: MiniGameHandle | null = null;
    let dead = false;
    const p = latest.current;
    void createMiniGame(host.current!, {
      ...p,
      onEvents: (g, w) => latest.current.onEvents?.(g, w),
      onResult: r => latest.current.onResult?.(r),
      onComplete: r => latest.current.onComplete?.(r),
      onDemoEnd: () => latest.current.onDemoEnd?.(),
      onExit: p.onExit ? () => latest.current.onExit?.() : undefined,
      onCta: p.onCta ? () => latest.current.onCta?.() : undefined
    }).then(h => {
      if (dead) h.destroy(); else handle = h;
    });
    return () => { dead = true; handle?.destroy(); };
    // Chỉ khởi tạo lại khi đổi tướng, chế độ, màn hoặc kiểu chơi một màn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.hero, props.mode, props.level, props.single]);

  return <div ref={host} className={props.className} style={{ position: 'relative', width: '100%', height: '100%' }} />;
}
