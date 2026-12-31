// Khung hội thoại phủ toàn màn: chân dung, tên, chữ chạy, chạm để qua, nút bỏ qua.
// Chạm khi chữ đang chạy thì hiện hết câu; chạm lần nữa sang câu sau. Bàn phím: Enter, Space để qua, Esc để bỏ qua.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Portrait, preloadPortrait } from './Portrait';
import { speaker } from './speakers';
import type { Line, Scene } from './types';
import './story.css';

export interface DialogueResult {
  /** Bấm Bỏ qua trước khi đọc hết. */
  skipped: boolean;
  /** Số câu đã hiện. */
  read: number;
  total: number;
  /** Bộ cảnh có cảnh `ticket` (kết chương): được thưởng meme ticket, đọc hết hay bấm Bỏ qua đều được. */
  ticket: boolean;
}

interface Item { line: Line; scene: Scene }

/** Ký tự mỗi giây. Dấu câu dừng thêm một nhịp cho dễ đọc. */
const CPS = 42;
const PAUSE: Record<string, number> = { '.': 7, '?': 7, '!': 7, ',': 3, ':': 3 };

function charCosts(chars: string[]): number[] {
  let t = 0;
  return chars.map((c, i) => {
    t += 1 + (chars[i + 1] === ' ' || i === chars.length - 1 ? (PAUSE[c] ?? 0) : 0);
    return t / CPS;
  });
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function DialoguePlayer({ scenes, onDone, speed = 1 }: {
  /** Một hoặc nhiều cảnh chiếu liền nhau, ví dụ boss sau trận rồi kết chương. */
  scenes: Scene[];
  onDone: (r: DialogueResult) => void;
  /** Nhân tốc độ chữ chạy; Infinity để hiện ngay. */
  speed?: number;
}) {
  const items = useMemo<Item[]>(() => scenes.flatMap(scene => scene.lines.map(line => ({ line, scene }))), [scenes]);
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(0);
  const done = useRef(false);
  // Chạm khi chữ đang chạy: dừng vòng chữ chạy để nó không ghi đè lại số ký tự đã hiện.
  const reveal = useRef(false);

  const item = items[index];
  const chars = useMemo(() => Array.from(item?.line.text ?? ''), [item]);
  const costs = useMemo(() => charCosts(chars), [chars]);
  const typing = shown < chars.length;
  const who = item ? speaker(item.line.who) : undefined;

  const finish = useCallback((skipped: boolean, read: number) => {
    if (done.current) return;
    done.current = true;
    const ticketScenes = scenes.filter(s => s.ticket);
    // Từ bỏ qua cảnh kết chương vẫn nhận vé (trước đây bỏ qua là mất vé, người chơi lỡ tay thì không lấy lại được).
    onDone({ skipped, read, total: items.length, ticket: ticketScenes.length > 0 });
  }, [scenes, items.length, onDone]);

  // Đổi bộ cảnh thì chạy lại từ đầu.
  useEffect(() => {
    done.current = false;
    setIndex(0);
  }, [items]);

  useEffect(() => {
    if (!items.length) finish(false, 0);
    for (const it of items) preloadPortrait(speaker(it.line.who));
  }, [items, finish]);

  // Chữ chạy theo thời gian thực, không theo số khung hình, nên máy 120 Hz và 60 Hz như nhau.
  useEffect(() => {
    reveal.current = false;
    setShown(0);
    if (!chars.length) return;
    const rate = (item?.line.mood === 'shout' ? 1.5 : 1) * speed;
    if (!Number.isFinite(rate) || prefersReducedMotion()) { setShown(chars.length); return; }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (reveal.current) return;
      const t = ((now - start) / 1000) * rate;
      let n = 0;
      while (n < costs.length && costs[n]! <= t) n++;
      setShown(n);
      if (n < chars.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [chars, costs, item, speed]);

  const advance = useCallback(() => {
    if (done.current) return;
    if (typing) { reveal.current = true; setShown(chars.length); return; }
    if (index + 1 >= items.length) finish(false, items.length);
    else setIndex(index + 1);
  }, [typing, chars.length, index, items.length, finish]);

  const skip = useCallback(() => finish(true, index + 1), [finish, index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); advance(); }
      else if (e.key === 'Escape') { e.preventDefault(); skip(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, skip]);

  if (!item || !who) return null;
  const mood = item.line.mood ?? 'normal';
  const right = !!who.villain;
  const title = item.scene.title;

  return (
    <div className="story-overlay absolute inset-0 z-50 flex flex-col" onClick={advance} data-testid="dialogue">
      <div className="safe-top flex items-start gap-2 px-3">
        <div className="min-h-[24px] flex-1 pt-1">
          {title && <div key={title} className="story-title title-brush text-[15px] text-gold">{title}</div>}
        </div>
        {/* Nút tròn mực cùng kiểu nút tạm dừng của HUD trận, không còn viên đá chữ góc phải. */}
        <button type="button" className="story-skip" onClick={e => { e.stopPropagation(); skip(); }} data-testid="dialogue-skip" aria-label="Bỏ qua thoại">
          Bỏ<br />qua
        </button>
      </div>

      <div className="flex-1" />

      <div className="story-speaker safe-bottom px-3" style={{ '--sc': who.color } as CSSProperties}>
        <div className={`flex items-end ${right ? 'flex-row-reverse' : ''}`}>
          {!who.robot && <Portrait key={who.id} speaker={who} size={104} flip={right} talking={typing} />}
          <div className={`mb-2 ${right ? 'mr-2 text-right' : who.robot ? '' : 'ml-2'}`}>
            <span
              className={`story-name story-plate ${right ? 'is-villain' : ''} ${who.robot ? 'is-robot' : ''}`}
              data-testid="dialogue-name"
            >
              {who.name}
            </span>
          </div>
        </div>

        <div className={`story-box paper relative mt-2 min-h-[112px] px-4 pb-7 pt-3 ${right ? 'story-box-villain' : ''}`}>
          <p
            key={index}
            className={`story-text story-${mood} m-0 leading-snug ${who.robot ? 'font-mono text-[16px] font-bold text-inkbrown' : 'text-[18px] font-semibold text-inkbrown'}`}
            data-testid="dialogue-text"
          >
            {chars.slice(0, shown).join('')}
            <span className="story-ghost">{chars.slice(shown).join('')}</span>
          </p>
          <div className="absolute inset-x-4 bottom-2 flex items-center justify-between text-[11px] font-bold text-inkmuted">
            <span>{index + 1}/{items.length}</span>
            {!typing && <span className="story-next">Chạm để tiếp</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
