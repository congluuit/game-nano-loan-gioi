// Chạy tutorial người mới (tutorial.ts) trên màn hình thật. Từ tutorial mở ở bước reveal (màn Nhà hiện
// dần từ nền mực); ba bước quảng cáo giả chỉ còn chạy cho save cũ khi tutorialSkip chưa bỏ chúng.
// Mỗi bước: đọc lời (lines), chờ điều kiện (await), đọc phản hồi (after hoặc thoại thua), rồi sang bước sau.
// Bước hiện tại lưu ở state.story.tutorialStep qua prop setStep; pha trong bước (đã đọc lời, đang đọc phản hồi) nhớ ở localStorage
// (savedPhase), nên tải lại trang thì chạy tiếp bước đang dở từ pha đó, không đọc lại lời.
// Màn hình phát sự kiện qua tutorialEvent (tutorialEvents.ts); mini game báo thẳng qua onDemoEnd và onResult.
// Tutorial linh hoạt: lỗ sáng không chặn chạm nên người chơi vẫn bấm chỗ khác được. Cạnh chữ nhắc có nút Bỏ qua, hỏi
// bỏ riêng bước này hay tắt cả hướng dẫn (tắt thì vẫn tặng giờ treo máy của bước nhận rương, các bước dạy tính năng ở
// TutorialGuide vẫn chạy khi cần). Người chơi rời màn của bước (screens) thì có chip nhắc ở đáy: Quay lại hoặc Bỏ qua.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { MiniGame } from '../minigame/MiniGame';
import { Button, Dialog, Modal } from '../app/components/ui';
import type { LevelResult } from '../minigame/types';
import { DialoguePlayer } from './DialoguePlayer';
import { Portrait } from './Portrait';
import { speaker } from './speakers';
import { tutorialSkip } from '@nxt/core';
import { variantOf } from '../net/experiments';
import { roleScopedKey } from '../net/role';
import { AD_INTRO_STEPS, TUTORIAL, firstTutorialStep, nextTutorialStep } from './tutorial';
import { onTutorialEvent } from './tutorialEvents';
import type { TutorialEvent } from './tutorialEvents';
import type { Line, Scene, TutorialStep } from './types';
import type { SpotTarget } from './tutorialGuides';
import './story.css';
import './tutorial-guide.css';

type TutorialScreen = 'home' | 'formation' | 'heroes';

export interface TutorialHostProps {
  step: string | null;
  /** Ải cao nhất đã qua: save cũ đã chơi mà chưa có cờ tutorial thì coi như xong, không bắt chơi lại. */
  cleared: number;
  /** Màn hình đang mở ('battle' thì không tự chuyển màn). */
  screen: string;
  setStep: (step: string | null, done?: boolean) => void;
  go: (screen: TutorialScreen) => void;
  /** Bước idle_claim: tặng sẵn giờ treo máy (lệnh tutorial_idle_gift). */
  idleGift: () => void;
  /** Có popup khác đang mở (popup thưởng): tạm ẩn lỗ sáng cho người chơi đóng popup trước. */
  paused?: boolean;
}

/** Màn hình cần mở cho từng bước; các bước quảng cáo phủ kín nên để màn Nhà bên dưới. */
const SCREEN_OF: Record<string, TutorialScreen> = {
  formation_place: 'formation',
  formation_lit: 'formation',
  formation_confirm: 'formation'
};
const screenOf = (id: string): TutorialScreen => SCREEN_OF[id] ?? 'home';
/** Màn người chơi đang làm đúng bước: khai ở bước (screens), không thì màn của bước; bước đánh trận tính cả bản đồ chương. */
function screensOf(s: TutorialStep): string[] {
  if (s.screens) return s.screens;
  return s.await.kind === 'battle' ? [screenOf(s.id), 'campaign', 'modes'] : [screenOf(s.id)];
}

/** Các bước chiếu trong khung quảng cáo giả, mini game sống xuyên qua pin_demo và pin_play. */
const AD_STEPS = new Set(AD_INTRO_STEPS);
const DEMO_HERO = 'lu_bo';

type Phase = 'lines' | 'await' | 'after' | 'lose';
interface Run {
  step: string;
  phase: Phase;
  /** Điều kiện chờ đã xảy ra khi lời còn đang chạy (ví dụ trận pháp đã sáng sẵn). */
  met: boolean;
  losses: number;
  lose: Line[];
}

const freshRun = (step: string): Run => ({ step, phase: savedPhase(step) ?? 'lines', met: false, losses: 0, lose: [] });

/**
 * Tải lại trang giữa bước (việc để lại): nhớ bước đang dở đã đọc xong lời (await) hay đã đạt điều kiện và
 * đang đọc phản hồi (after) ở localStorage theo nhân vật, vào lại thì chạy tiếp từ đó thay vì đọc lại lời từ đầu bước.
 */
const PROGRESS_KEY = 'nxt-tutorial-progress';
function savedPhase(step: string): Phase | null {
  if (!step) return null;
  try {
    const v = JSON.parse(localStorage.getItem(roleScopedKey(PROGRESS_KEY)) ?? 'null') as { step?: string; phase?: string } | null;
    return v?.step === step && (v.phase === 'await' || v.phase === 'after') ? v.phase : null;
  } catch {
    return null;
  }
}
function savePhase(step: string, phase: Phase): void {
  try { localStorage.setItem(roleScopedKey(PROGRESS_KEY), JSON.stringify({ step, phase })); } catch { /* không lưu được thì chạy như cũ */ }
}
const asScene = (id: string, lines: Line[]): Scene[] => [{ id, stage: '', when: 'before', lines }];

function matches(s: TutorialStep, e: TutorialEvent): boolean {
  const w = s.await;
  if (w.kind === 'battle') return e.kind === 'battle' && e.stage === w.stage;
  if (w.kind === 'formation') return e.kind === 'formation' && e.action === w.action;
  if (w.kind === 'idle') return e.kind === 'idle' && e.action === w.action;
  if (w.kind === 'hero') return e.kind === 'hero' && e.action === w.action;
  if (w.kind === 'minigame') return w.demo ? e.kind === 'minigame_demo_end' : e.kind === 'minigame';
  return false;
}

export function TutorialHost({ step, cleared, screen, setStep, go, idleGift, paused }: TutorialHostProps) {
  const [asking, setAsking] = useState(false);
  // Người mới (chưa qua ải nào) vào thẳng bước đầu; save cũ đã chơi thì đánh dấu xong luôn.
  useEffect(() => {
    const skip = tutorialSkip(variantOf('tutorial'));
    if (step !== null) {
      // Save cũ dừng giữa ba bước quảng cáo giả mà nay đã bỏ: sang luôn bước kế, không mở lại khung quảng cáo.
      if (AD_STEPS.has(step) && skip.includes(step)) setStep(nextTutorialStep(step, skip)?.id ?? firstTutorialStep(skip).id);
      return;
    }
    if (cleared > 0) setStep(null, true);
    else setStep(firstTutorialStep(skip).id); // Nhóm tutorial;: ba bước quảng cáo luôn bị bỏ
  }, [step, cleared]);

  const index = TUTORIAL.findIndex(s => s.id === step);
  const cur = index >= 0 ? TUTORIAL[index]! : null;
  const [st, setSt] = useState<Run>(() => freshRun(step ?? ''));
  const run = st.step === step ? st : freshRun(step ?? '');
  const runRef = useRef(run);
  runRef.current = run;
  const patch = (p: Partial<Run>) => {
    const next = { ...runRef.current, ...p };
    if (p.phase === 'await' || p.phase === 'after') savePhase(next.step, p.phase);
    setSt(next);
  };

  // Vào bước mới: mở đúng màn (trừ khi đang trong trận), bước nhận rương thì tặng giờ treo máy.
  useEffect(() => {
    if (!cur) return;
    if (screen !== 'battle' && screen !== screenOf(cur.id)) go(screenOf(cur.id));
    if (cur.id === 'idle_claim') idleGift();
  }, [cur?.id]);

  const advance = () => {
    if (!cur) return;
    const next = nextTutorialStep(cur.id, tutorialSkip(variantOf('tutorial'))); // Nhóm tutorial bỏ bước
    // Xong trận thì rời màn kết quả; còn lại chỉ đổi màn khi không ở trong trận (nút Vào trận ở Xếp trận báo xong bước rồi mới vào trận).
    if (next && (screen !== 'battle' || cur.await.kind === 'battle')) go(screenOf(next.id));
    // Hết bước: đang ở màn của bước cuối (nâng tướng) thì để người chơi ở đó nâng tiếp, không kéo về Nhà.
    if (!next) { if (!screensOf(cur).includes(screen)) go('home'); setStep(null, true); } else setStep(next.id);
  };

  /** Điều kiện của bước đã đạt: có thoại phản hồi thì đọc, không thì sang bước sau. */
  const satisfied = () => {
    if (!cur) return;
    if (afterLines(cur).length > 0) patch({ phase: 'after' });
    else advance();
  };

  const onEvent = (e: TutorialEvent) => {
    const r = runRef.current;
    if (!cur || r.step !== cur.id || !matches(cur, e)) return;
    if (r.phase === 'lines') { patch({ met: true }); return; }
    if (r.phase !== 'await') return;
    const lost = (e.kind === 'battle' && !e.win) || (e.kind === 'minigame' && !e.won);
    if (!lost) { satisfied(); return; }
    const reason = e.kind === 'minigame' ? e.reason : undefined;
    const lose = [...(reason ? cur.loseBy?.[reason] ?? [] : []), ...(cur.afterLose ?? [])];
    patch({ losses: r.losses + 1, phase: lose.length > 0 ? 'lose' : 'await', lose });
  };
  const eventRef = useRef(onEvent);
  eventRef.current = onEvent;
  useEffect(() => onTutorialEvent(e => eventRef.current(e)), []);

  const linesDone = useCallback(() => {
    const r = runRef.current;
    if (!cur) return;
    if (cur.await.kind === 'read' || r.met) satisfied();
    else patch({ phase: 'await' });
  }, [cur?.id]);
  const afterDone = useCallback(() => advance(), [cur?.id, screen]);
  const loseDone = useCallback(() => patch({ phase: 'await' }), []);

  const phase: Phase = run.phase === 'lines' && cur && cur.lines.length === 0 ? 'await' : run.phase;
  const lineScenes = useMemo(() => (cur ? asScene(`${cur.id}.lines`, cur.lines) : []), [cur?.id]);
  const afterScenes = useMemo(() => (cur ? asScene(`${cur.id}.after`, afterLines(cur)) : []), [cur?.id]);
  const loseScenes = useMemo(() => asScene(`${step}.lose.${run.losses}`, run.lose), [step, run.losses]);
  // Bước không có lời thì coi như đọc xong ngay (second_battle).
  useEffect(() => { if (cur && run.phase === 'lines' && cur.lines.length === 0) linesDone(); }, [cur?.id, run.phase]);

  if (!cur) return null;
  const ad = AD_STEPS.has(cur.id);
  /** Tắt cả hướng dẫn: vẫn tặng giờ treo máy (người bỏ sớm không thiệt rương đầu), đặt tutorial xong, người chơi ở lại màn đang xem. */
  const quitAll = () => {
    setAsking(false);
    idleGift();
    setStep(null, true);
  };
  const skipStep = () => { setAsking(false); advance(); };
  const dialogue =
    phase === 'lines' && cur.lines.length > 0 ? <DialoguePlayer key={`${cur.id}-lines`} scenes={lineScenes} onDone={linesDone} />
    : phase === 'after' ? <DialoguePlayer key={`${cur.id}-after`} scenes={afterScenes} onDone={afterDone} />
    : phase === 'lose' ? <DialoguePlayer key={`${cur.id}-lose-${run.losses}`} scenes={loseScenes} onDone={loseDone} />
    : null;

  if (ad) {
    const game = cur.id !== 'ad_open' && !(cur.id === 'pin_demo' && phase === 'lines');
    const canPass = cur.id === 'pin_play' && run.losses >= (cur.passAfterLosses ?? Infinity);
    return (
      <div className="night-bg absolute inset-0 z-[70] flex flex-col" data-testid="tutorial-ad">
        <AdBar pass={canPass ? () => advance() : undefined} />
        {/* Đang có thoại thì ẩn Gợi ý, Chơi lại của mini game: nút Bỏ qua của thoại nằm đúng góc đó (390x844 chồng lên Chơi lại),
            mà lúc thoại mở cũng không bấm được hai nút này. */}
        <div className={`relative min-h-0 flex-1 ${dialogue ? 'tut-talking' : ''}`} data-tutorial="minigame-pin">
          {game ? (
            <MiniGame
              hero={DEMO_HERO} mode="game" level={0} single
              adDemo={cur.id === 'pin_demo' ? 'always' : 'never'}
              lines={{ interrupt: demoInterrupt() }}
              onDemoEnd={() => eventRef.current({ kind: 'minigame_demo_end' })}
              onResult={(r: LevelResult) => eventRef.current({ kind: 'minigame', won: r.won, reason: r.reason })} />
          ) : <AdTeaser />}
          {phase === 'await' && cur.hint && <HintChip text={cur.hint} />}
          {/* Thoại nằm dưới viền quảng cáo để nút Bỏ qua của thoại không chồng lên nút bỏ qua quảng cáo. */}
          {dialogue}
        </div>
      </div>
    );
  }

  const targets: SpotTarget[] = cur.targets ?? (cur.highlight ? [{ id: cur.highlight, hint: cur.hint }] : []);
  const waiting = phase === 'await' && !paused && screen !== 'battle';
  const onTrack = screensOf(cur).includes(screen);
  return (
    <div className="pointer-events-none absolute inset-0 z-[70]" data-testid="tutorial" data-step={cur.id}>
      {/* Mở màn: nền mực tan dần để lộ màn Nhà (người chơi vừa từ màn Xưng danh vào). */}
      {cur.id === 'reveal' && <div className="story-open night-bg absolute inset-0" />}
      {waiting && onTrack && targets.length > 0 && <Spotlight targets={targets} onSkip={() => setAsking(true)} />}
      {waiting && !onTrack && (
        <TaskChip text={cur.hint ?? 'Hướng dẫn đang chờ sếp'} onBack={() => go(screenOf(cur.id))} onSkip={() => setAsking(true)} />
      )}
      {dialogue && <div className="pointer-events-auto absolute inset-0">{dialogue}</div>}
      {asking && (
        <div className="pointer-events-auto absolute inset-0">
          <Modal onClose={() => setAsking(false)} testId="tutorial-skip-ask">
            <Dialog title="Bỏ hướng dẫn?"
              actions={(
                <div className="flex w-full flex-col gap-2">
                  <Button tone="ngoc" block onClick={() => setAsking(false)} data-testid="tutorial-skip-cancel">Học tiếp</Button>
                  <Button tone="dark" block onClick={skipStep} data-testid="tutorial-skip-step">Bỏ bước này</Button>
                  <Button tone="dark" block onClick={quitAll} data-testid="tutorial-quit">Tắt hướng dẫn</Button>
                </div>
              )}>
              <p>Bỏ bước này thì sang bước sau. Tắt hướng dẫn thì sếp tự chơi, gặp tính năng mới hay thua ải em vẫn nhắc ngắn.</p>
            </Dialog>
          </Modal>
        </div>
      )}
    </div>
  );
}

/** Chip nhắc ở đáy khi người chơi rời màn của bước đang chờ: chữ nhắc, Quay lại (mở màn của bước), Bỏ qua. Không chặn chạm. */
function TaskChip({ text, onBack, onSkip }: { text: string; onBack: () => void; onSkip: () => void }) {
  return (
    <div className="tut-task" data-testid="tutorial-task">
      <span className="tut-task-k">Hướng dẫn</span>
      <span className="tut-task-t">{text}</span>
      <button type="button" className="tut-task-go" onClick={onBack} data-testid="tutorial-task-back">Quay lại</button>
      <button type="button" className="guide-skip" onClick={onSkip} data-testid="tutorial-task-skip">Bỏ qua</button>
    </div>
  );
}

/** Thoại phản hồi sau khi đạt điều kiện. Bước pin_demo: câu của tướng đã nói trong bong bóng mini game nên bỏ ở đây. */
function afterLines(s: TutorialStep): Line[] {
  const after = s.after ?? [];
  return s.id === 'pin_demo' ? after.filter(l => l.who !== DEMO_HERO) : after;
}

/** Câu tướng chen vào cảnh quảng cáo chơi dở, lấy từ after của pin_demo để lời ở một chỗ. */
function demoInterrupt(): string[] {
  const demo = TUTORIAL.find(s => s.id === 'pin_demo');
  const own = (demo?.after ?? []).filter(l => l.who === DEMO_HERO).map(l => l.text);
  return own.length > 0 ? own : ['Khoan, để tôi.'];
}

/** Viền trên của khung quảng cáo giả: nhãn Quảng cáo và nút bỏ qua không bao giờ đếm xong. */
function AdBar({ pass }: { pass?: () => void }) {
  return (
    <div className="safe-top flex items-center justify-between gap-2 border-b-[3px] border-outline bg-panel px-3 pb-2">
      <span className="rounded-md border-2 border-outline bg-gold px-1.5 text-[11px] font-extrabold uppercase tracking-wider text-inkbrown">Quảng cáo</span>
      {pass ? (
        <button className="chip px-3 py-1 text-[12px] font-extrabold text-cream active:translate-y-0.5" onClick={pass} data-testid="tutorial-pass">
          Bỏ qua quảng cáo
        </button>
      ) : (
        <span className="chip px-3 py-1 text-[12px] font-bold text-muted" aria-disabled="true">Bỏ qua sau 5 giây</span>
      )}
    </div>
  );
}

/** Màn chờ của quảng cáo trước khi mini game chạy. */
function AdTeaser() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 pb-40 text-center">
      <div className="title-brush text-[30px] leading-tight text-gold">99% người chơi không qua được màn này</div>
      <div className="story-speaker rounded-3xl bg-[radial-gradient(circle,color-mix(in_srgb,var(--color-ngoc)_22%,transparent),transparent_70%)] p-4" style={{ '--sc': speaker(DEMO_HERO).color } as CSSProperties}>
        <Portrait speaker={speaker(DEMO_HERO)} size={120} />
      </div>
      <div className="text-[14px] font-bold text-muted">Rút đúng chốt để cứu Lữ Bố</div>
      {/* Chỉ là hình nút trong ảnh quảng cáo thử, không bấm: mượn mặt Ấn Chiến cỡ lg. */}
      <div className="gb gb-an gb-lg min-w-[200px]" aria-hidden><span className="gb-face" /><span className="gb-in">Chơi ngay</span></div>
    </div>
  );
}

function HintChip({ text }: { text: string }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[72px] z-10 flex justify-center px-4">
      <div className="story-hint story-bubble">{text}</div>
    </div>
  );
}

interface Box { x: number; y: number; w: number; h: number }

/** Bộ chọn của một chỗ làm sáng: id `data-tutorial`, hoặc bộ chọn CSS nguyên dạng (tutorialGuides.ts). */
const selectorOf = (id: string) => (id.startsWith('[') || id.includes(' ') ? id : `[data-tutorial="${id}"]`);

/** Phần tử bị popup khác che (hộp rương, bảng chọn): điểm giữa đang trong màn mà phần tử trên cùng ở đó không thuộc nó. */
function covered(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
  const hit = document.elementFromPoint(x, y);
  return !!hit && !el.contains(hit) && !hit.contains(el);
}

/** Chỗ đầu tiên có trên màn và không bị che. Chỗ nào gặp lần đầu thì cuộn tới trước (công trình nằm dưới thanh trên của Nhà). */
function visibleTarget(targets: SpotTarget[], scrolled: Set<string>): { el: HTMLElement; t: SpotTarget } | null {
  for (const t of targets) {
    let el: HTMLElement | null = null;
    try { el = document.querySelector<HTMLElement>(selectorOf(t.id)); } catch { el = null; }
    if (!el || el.offsetParent === null) continue;
    if (!scrolled.has(t.id)) { el.scrollIntoView({ block: 'nearest' }); scrolled.add(t.id); }
    if (!covered(el)) return { el, t };
  }
  return null;
}

/**
 * Làm tối màn, chừa lỗ quanh chỗ đầu tiên đang thấy trong targets kèm chữ nhắc của chỗ đó. Không chặn chạm.
 * Đo lại mỗi 150 ms nên chỗ làm sáng tự đổi theo màn (chạm món thì sang nút Mặc). onSkip: nút Bỏ qua cạnh chữ nhắc (tutorial v2).
 */
export function Spotlight({ targets, onSkip }: { targets: SpotTarget[]; onSkip?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [hint, setHint] = useState<string | undefined>(undefined);
  const key = targets.map(t => t.id).join('|');
  useEffect(() => {
    const scrolled = new Set<string>();
    setBox(null);
    const measure = () => {
      const found = visibleTarget(targets, scrolled);
      const base = root.current?.getBoundingClientRect();
      if (!found || !base) { setBox(null); return; }
      const { el, t } = found;
      setHint(t.hint);
      const r = el.getBoundingClientRect();
      const next = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
      setBox(b => (b && Math.abs(b.x - next.x) < 1 && Math.abs(b.y - next.y) < 1 && Math.abs(b.w - next.w) < 1 && Math.abs(b.h - next.h) < 1 ? b : next));
    };
    measure();
    const t = setInterval(measure, 150);
    return () => clearInterval(t);
  }, [key]);
  const pad = 6;
  const below = box ? box.y < 140 : false;
  return (
    <div ref={root} className="absolute inset-0 overflow-hidden" data-testid="tutorial-spotlight">
      {box && (
        <>
          {/* Bốn tấm tối quanh lỗ sáng (box-shadow cỡ lớn không phải trình duyệt nào cũng vẽ). */}
          <div className="story-dim absolute inset-x-0 top-0" style={{ height: Math.max(0, box.y - pad) }} />
          <div className="story-dim absolute inset-x-0 bottom-0" style={{ top: box.y + box.h + pad }} />
          <div className="story-dim absolute left-0" style={{ top: box.y - pad, height: box.h + pad * 2, width: Math.max(0, box.x - pad) }} />
          <div className="story-dim absolute right-0" style={{ top: box.y - pad, height: box.h + pad * 2, left: box.x + box.w + pad }} />
          <div className="story-spot absolute rounded-2xl border-[3px]"
            style={{ left: box.x - pad, top: box.y - pad, width: box.w + pad * 2, height: box.h + pad * 2 }} />
          {(hint || onSkip) && (
            <div className="absolute inset-x-0 flex items-center justify-center gap-2 px-4"
              style={below ? { top: box.y + box.h + pad + 12 } : { top: box.y - pad - 46 }}>
              {hint && <div className={`story-hint story-bubble ${below ? 'is-up' : 'is-down'}`} data-testid="tutorial-hint">{hint}</div>}
              {onSkip && <button type="button" className="guide-skip pointer-events-auto" onClick={onSkip} data-testid="guide-skip">Bỏ qua</button>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
