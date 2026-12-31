// Sổ truyện: lớp phủ mở từ nút "Sổ truyện" ở tiêu đề Thiên Thư Lục (Codex.tsx). Liệt kê cảnh cốt truyện theo
// mùa và chương (story/storybook.ts); cảnh đã xem hoặc đã qua ải thì chạm để phát lại bằng DialoguePlayer, cảnh chưa tới hiện khóa
// "Qua ải X để mở". Chỉ xem: không gửi lệnh nào, không đổi state.story, vé kết chương vẫn chỉ cấp lần đầu ở luồng chiến dịch.
// Nút Xem lại ở đáy phát lại cảnh đang chọn (mặc định cảnh mở xa nhất). Chương đang mở sẵn: chương của cảnh mở xa nhất.
// data-testid: storybook, storybook-scene-<id>, storybook-play, storybook-close, storybook-chapter-<n>.
import { useEffect, useMemo, useState } from 'react';
import { defaultContent } from '@nxt/core';
import { STAGES_PER_CHAPTER } from '@nxt/data';
import { DialoguePlayer } from '../../story';
import type { Scene } from '../../story';
import { latestOpen, replayScene, storyBook } from '../../story/storybook';
import type { BookChapter, BookScene } from '../../story/storybook';
import { selState, useGame } from '../store';
import { Button, Panel, uiSfx } from '../components/ui';
import './storybook.css';

export function StoryBook({ onClose }: { onClose: () => void }) {
  const state = useGame(selState);
  const seen = state.story.seen;
  const cleared = state.campaign.cleared;
  const book = useMemo(() => storyBook(seen, cleared, { stagesPerChapter: STAGES_PER_CHAPTER, maxStage: defaultContent().maxStage }), [seen, cleared]);
  const latest = useMemo(() => latestOpen(book), [book]);

  const [pick, setPick] = useState<{ row: BookScene; chapter: BookChapter } | null>(null);
  const [openCh, setOpenCh] = useState<Set<number>>(() => new Set(latest ? [latest.chapter.chapter] : [1]));
  const [playing, setPlaying] = useState<Scene[] | null>(null);
  const sel = pick ?? latest;

  const totalOpen = book.reduce((n, s) => n + s.chapters.reduce((m, ch) => m + ch.opened, 0), 0);
  const total = book.reduce((n, s) => n + s.chapters.reduce((m, ch) => m + ch.scenes.length, 0), 0);

  useEffect(() => {
    if (playing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, playing]);

  const play = (row: BookScene, chapter: BookChapter) => {
    setPick({ row, chapter });
    setPlaying([replayScene(row, chapter)]);
  };

  const toggle = (n: number) => {
    uiSfx();
    setOpenCh(prev => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n); else next.add(n);
      return next;
    });
  };

  return (
    <div className="night-bg absolute inset-0 z-20 flex animate-pop-in flex-col" data-testid="storybook">
      <div className="no-scrollbar safe-top flex-1 space-y-3 overflow-y-auto px-3 pb-3 pt-2">
        <Panel tone="gold" className="p-3">
          <div className="flex items-end justify-between gap-2">
            <h2 className="title-brush text-2xl leading-none text-gold">Sổ truyện</h2>
            <span className="num text-[11px] text-muted">Đã mở <b className="text-cream">{totalOpen}</b> trên {total} cảnh</span>
          </div>
          <p className="mt-1.5 text-[12px] leading-snug text-muted">
            Chỗ đọc lại mấy đoạn lỡ tay bấm Bỏ qua. Xem lại bao nhiêu lần cũng được, chỉ là quà thì không phát lần hai.
          </p>
        </Panel>

        {book.map(season => (
          <section key={season.season} className="sbk-season">
            <div className="mb-1.5 flex items-center gap-2">
              <h3 className="title-brush text-lg text-gold">{season.title}</h3>
              <div className="h-[3px] flex-1 rounded-full bg-gold/30" />
            </div>
            <div className="space-y-2">
              {season.chapters.map(ch => {
                const expanded = openCh.has(ch.chapter);
                const locked = ch.opened === 0;
                return (
                  <div key={ch.chapter} className={`sbk-ch ${locked ? 'is-locked' : ''}`}>
                    <button type="button" className="sbk-ch-head" data-sfx="none" aria-expanded={expanded}
                      onClick={() => toggle(ch.chapter)} data-testid={`storybook-chapter-${ch.chapter}`}>
                      <span className="sbk-ch-n num">{ch.chapter}</span>
                      <span className="min-w-0 flex-1 text-left">
                        <span className="sbk-ch-title">{ch.title}</span>
                        <span className="sbk-ch-sub">{locked ? `Qua ải ${ch.firstStage} để mở` : `${ch.opened}/${ch.scenes.length} cảnh`}</span>
                      </span>
                      <span className={`sbk-caret ${expanded ? 'is-open' : ''}`} aria-hidden />
                    </button>
                    {expanded && (
                      <ul className="sbk-list">
                        {ch.scenes.map(row => {
                          const on = sel?.row.scene.id === row.scene.id;
                          return (
                            <li key={row.scene.id}>
                              <button type="button" data-sfx="none" disabled={!row.open} data-testid={`storybook-scene-${row.scene.id}`}
                                className={`sbk-scene ${row.open ? '' : 'is-locked'} ${on ? 'is-on' : ''} ${row.scene.ticket ? 'is-end' : ''}`}
                                onClick={() => { if (!row.open) return; uiSfx(); play(row, ch); }}>
                                <span className="min-w-0 flex-1">
                                  <span className="sbk-scene-name">{row.label}</span>
                                  <span className="sbk-scene-when">
                                    {row.open ? `${row.when}, ${row.scene.lines.length} câu` : `Qua ải ${row.stage} để mở`}
                                  </span>
                                </span>
                                {row.open
                                  ? <span className="sbk-play" aria-hidden />
                                  : <span className="sbk-lock" aria-hidden />}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <div className="safe-bottom flex gap-2 border-t-[3px] border-outline bg-panel/90 px-3 py-2">
        <Button tone="ngoc" className="flex-1" disabled={!sel} onClick={() => sel && play(sel.row, sel.chapter)} data-testid="storybook-play">
          {sel ? `Xem lại: ${sel.row.label}` : 'Chưa có cảnh nào'}
        </Button>
        <Button className="w-24 shrink-0" sfx="back" onClick={onClose} data-testid="storybook-close">Đóng</Button>
      </div>

      {playing && <DialoguePlayer scenes={playing} onDone={() => setPlaying(null)} />}
    </div>
  );
}
