// Chuyển màn: bọc các màn ở App.tsx.
//   Tab sang tab (thứ tự TAB_ORDER như thanh đáy): dải mực mép rách phủ kín lúc màn mới dựng rồi trượt đi theo hướng tab
//     trong 0,2 giây (sang tab bên phải thì mực trượt sang trái, ngược lại thì lật). Mép rách là mặt nạ của InkSweep.
//   Vào màn con: màn mới trượt lên 12px và hiện trong 0,18 giây. Về (màn đích là màn trước đó trong ngăn, hoặc về một tab):
//     ngược lại, màn đích trượt xuống từ trên 12px.
//   Màn trận, màn chào, Chọn máy chủ (và màn tải BootGate, nằm ngoài App) không chuyển.
// Chạy bằng Web Animations trên phần tử có sẵn, không re-render React; animation không giữ trạng thái cuối (fill none) nên
// xong là màn không còn transform. Tắt khi html có .motion-off. Ảnh chụp Playwright (animations: 'disabled') thấy trạng
// thái cuối; script cần chắc thì gọi window.__motion.skip().
import { useLayoutEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Screen } from '../../store';
import { INK_SWEEP_MASK } from '../InkSweep';

/** Thứ tự tab của thanh đáy (NavBar), quyết định hướng quét. */
export const TAB_ORDER: readonly Screen[] = ['heroes', 'modes', 'home', 'formation', 'summon'];
/** Màn không chuyển (vào và ra đều tức thì). */
const STILL: readonly Screen[] = ['battle', 'title', 'server_select'];

export const WIPE_MS = 200;
export const SLIDE_MS = 180;

type Kind = { t: 'none' } | { t: 'wipe'; dir: 1 | -1 } | { t: 'enter' } | { t: 'back' };

function classify(from: Screen, to: Screen, stack: Screen[]): Kind {
  const fi = TAB_ORDER.indexOf(from), ti = TAB_ORDER.indexOf(to);
  if (STILL.includes(to)) return { t: 'none' };
  if (STILL.includes(from)) {
    if (ti >= 0) stack.splice(0, stack.length, to);
    else if (stack[stack.length - 1] !== to) stack.push(to);
    return { t: 'none' };
  }
  if (fi >= 0 && ti >= 0) {
    stack.splice(0, stack.length, to);
    return { t: 'wipe', dir: ti > fi ? 1 : -1 };
  }
  if (stack.length >= 2 && stack[stack.length - 2] === to) { stack.pop(); return { t: 'back' }; }
  if (ti >= 0) { stack.splice(0, stack.length, to); return { t: 'back' }; }
  stack.push(to);
  if (stack.length > 12) stack.shift();
  return { t: 'enter' };
}

const off = () => document.documentElement.classList.contains('motion-off');

export function ScreenTransition({ screen, children }: { screen: Screen; children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const wipe = useRef<HTMLDivElement>(null);
  const prev = useRef(screen);
  const stack = useRef<Screen[]>([screen]);
  const live = useRef<Animation[]>([]);

  // Layout effect: chạy sau khi màn mới vào DOM, trước khung vẽ đầu, nên dải mực che kịp lúc đổi màn.
  useLayoutEffect(() => {
    const from = prev.current;
    prev.current = screen;
    if (from === screen) return;
    const kind = classify(from, screen, stack.current);
    for (const a of live.current) a.cancel();
    live.current = [];
    const w = wipe.current, st = stage.current;
    if (!w || !st || kind.t === 'none' || off()) { w?.classList.remove('is-run'); return; }
    if (kind.t === 'wipe') {
      w.classList.toggle('is-rev', kind.dir < 0);
      w.classList.add('is-run');
      const bands = Array.from(w.children) as HTMLElement[];
      const anims = bands.map((b, i) => b.animate(
        [{ transform: 'translateX(0)' }, { transform: 'translateX(-101%)' }],
        // Vệt lam đi trước, thân mực theo sau một nhịp: mép rách có hai tầng.
        { duration: WIPE_MS, delay: i * 18, easing: 'cubic-bezier(.35,0,.25,1)', fill: 'both' }
      ));
      live.current = anims;
      // Giữ trạng thái cuối (dải đã ra ngoài) tới khi ẩn lớp, rồi mới hủy animation: không có khung nào dải quay về che màn.
      void Promise.all(anims.map(a => a.finished)).then(() => { w.classList.remove('is-run'); anims.forEach(a => a.cancel()); }, () => undefined);
      return;
    }
    const dy = kind.t === 'enter' ? 12 : -12;
    live.current = [st.animate(
      [{ transform: `translateY(${dy}px)`, opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
      { duration: SLIDE_MS, easing: 'cubic-bezier(.2,.8,.3,1)' }
    )];
  }, [screen]);

  return (
    <>
      <div ref={stage} className="scr-stage h-full w-full" data-screen={screen}>{children}</div>
      <div ref={wipe} className="scr-wipe" aria-hidden style={{ '--ink-mask': INK_SWEEP_MASK } as CSSProperties}><i /><i /></div>
    </>
  );
}
