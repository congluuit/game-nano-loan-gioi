// Chạy tutorial v2 (tutorialGuides.ts): bước dạy tính năng sau 10 bước gốc, mỗi lần một bước.
// Bước hiện khi: đã xong tutorial gốc, tính năng đã mở, popup mở khóa đã đóng, không có popup khác, đủ điều kiện làm thử.
// Mỗi bước: đọc lời (ở màn Nhà hoặc màn tính năng), làm sáng công trình ở màn Nhà và chỗ cần bấm ở màn tính năng, chờ bộ đếm
// của việc tăng so với lúc bắt đầu, đọc after rồi mark_seen 'guide:<id>'. Nút Bỏ qua cạnh chữ nhắc, không chặn chạm; đi màn khác,
// hoặc chỗ cần bấm bị popup khác che, thì ẩn.
// Tải lại trang thì bước đang dở chạy lại từ đầu (chưa có seen). Không cần lệnh core mới: chỉ dùng mark_seen.
// nghe tutorialEvent trận chiến dịch để biết vừa thua (bước levelup chỉ hiện sau một trận thua, thắng lại thì thôi);
// bước có screens thì các màn đó cũng tính là màn của bước.
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultContent } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { DialoguePlayer } from './DialoguePlayer';
import { Spotlight } from './TutorialHost';
import { GUIDE_INIT, guideProgress, guideReady, guideSeenId, guidesToSkip, pendingGuides } from './tutorialGuides';
import { onTutorialEvent } from './tutorialEvents';
import type { GuideStep } from './tutorialGuides';
import type { Scene } from './types';
import './tutorial-guide.css';

export interface TutorialGuideProps {
  state: PlayerState;
  screen: string;
  /** Popup thưởng, lịch đăng nhập, DevPanel đang mở: tạm ẩn. */
  paused: boolean;
  markSeen: (id: string) => void;
  now: () => number;
}

type Phase = 'lines' | 'act' | 'after';
interface Run { id: string; phase: Phase; base: number }

const asScene = (id: string, lines: GuideStep['lines']): Scene[] => [{ id, stage: '', when: 'before', lines }];

/** Còn popup mở khóa chưa xem (UnlockPopup đang hoặc sắp hiện): chờ nó xong. */
function unlockWaiting(state: PlayerState): boolean {
  const seen = new Set(state.story.seen);
  if (!seen.has('unlock:init')) return true;
  return defaultContent().unlocks.features.some(f => f.stage > 0 && state.campaign.cleared >= f.stage && !seen.has(`unlock:${f.id}`));
}

export function TutorialGuide({ state, screen, paused, markSeen, now }: TutorialGuideProps) {
  const content = useMemo(() => defaultContent(), []);
  const cleared = state.campaign.cleared;
  const prev = useRef(cleared);

  // Save cũ chạy lần đầu, hoặc nhảy cóc ải: đánh dấu đã xem không hiện (tutorialGuides.ts guidesToSkip). Chạy cả lúc tutorial gốc chưa xong.
  useEffect(() => {
    const skip = guidesToSkip(state, content, prev.current);
    prev.current = cleared;
    for (const id of skip) markSeen(guideSeenId(id));
    if (!state.story.seen.includes(GUIDE_INIT)) markSeen(GUIDE_INIT);
  }, [cleared, state.story.seen.includes(GUIDE_INIT)]);

  // Trận chiến dịch gần nhất thua (màn trận phát tutorialEvent cả khi tutorial gốc đã xong).
  const [lost, setLost] = useState(false);
  useEffect(() => onTutorialEvent(e => { if (e.kind === 'battle') setLost(!e.win); }), []);

  const [run, setRun] = useState<Run | null>(null);
  const inited = state.story.seen.includes(GUIDE_INIT);
  const active = state.story.tutorialDone && inited && !unlockWaiting(state);
  // Bước đang chạy giữ nguyên tới khi xong (đã bắt đầu thì không bị điều kiện ready kéo ra); không có thì lấy bước kế đủ điều kiện.
  const pending = active ? pendingGuides(state, content) : [];
  const cur = (run && pending.find(g => g.id === run.id)) ?? pending.find(g => guideReady(g, state, content, now(), { lost })) ?? null;
  const r: Run | null = cur ? (run && run.id === cur.id ? run : { id: cur.id, phase: 'lines', base: guideProgress(cur, state, content, now()) }) : null;
  useEffect(() => { if (r && r !== run) setRun(r); }, [r?.id]);

  // Việc đã làm: sang after sau một nhịp (hoạt cảnh quay thẻ mount sau lần render này), after chỉ hiện khi waitGone đã tắt.
  // Không có gì báo lúc hoạt cảnh tắt nên dò DOM mỗi 300 ms trong lúc chờ.
  const done = !!cur && !!r && r.phase !== 'after' && guideProgress(cur, state, content, now()) > r.base;
  const [, tick] = useState(0);
  const gone = !cur?.waitGone || !document.querySelector(cur.waitGone);
  const waiting = !!cur?.waitGone && (done || r?.phase === 'after');
  useEffect(() => {
    if (!waiting || gone) return;
    const t = setInterval(() => tick(n => n + 1), 300);
    return () => clearInterval(t);
  }, [waiting, gone]);
  useEffect(() => {
    if (!done || !r) return;
    const t = setTimeout(() => setRun({ ...r, phase: 'after' }), 400);
    return () => clearTimeout(t);
  }, [done]);

  const lineScenes = useMemo(() => (cur ? asScene(`guide.${cur.id}.lines`, cur.lines) : []), [cur?.id]);
  const afterScenes = useMemo(() => (cur ? asScene(`guide.${cur.id}.after`, cur.after) : []), [cur?.id]);

  if (!cur || !r || paused || screen === 'battle' || screen === 'title') return null;
  const finish = () => { markSeen(guideSeenId(cur.id)); setRun(null); if (cur.id === 'levelup') setLost(false); };
  const here = screen === cur.screen || !!cur.screens?.includes(screen);
  const atHome = screen === 'home';

  if (r.phase === 'after') {
    if (!gone) return null;
    return (
      <div className="pointer-events-auto absolute inset-0 z-[70]" data-testid="guide-after" data-guide={cur.id}>
        <DialoguePlayer key={`${cur.id}-after`} scenes={afterScenes} onDone={finish} />
      </div>
    );
  }
  if (r.phase === 'lines' && !done) {
    if (!here && !atHome) return null;
    return (
      <div className="pointer-events-auto absolute inset-0 z-[70]" data-testid="guide-lines" data-guide={cur.id}>
        <DialoguePlayer key={`${cur.id}-lines`} scenes={lineScenes} onDone={() => setRun({ ...r, phase: 'act' })} />
      </div>
    );
  }
  if (done || (!here && !atHome)) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[70]" data-testid="guide" data-guide={cur.id}>
      <Spotlight targets={here ? cur.targets : cur.home} onSkip={finish} />
    </div>
  );
}
