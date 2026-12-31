// Màn Nhiệm vụ (Việc Công Ty mục 5.1). Mở bằng go('quests').
// Bốn tab: Ngày (thanh Hoạt Động 0 đến 100 với 5 rương, danh sách nhiệm vụ ngày), Tuần (thanh 0 đến 500, bảng mốc),
// Thành tựu (mỗi chuỗi một thẻ, mục Danh hiệu), Việc Công Ty (việc hiện tại theo chương). Tab có việc nhận được thì có chấm đỏ.
// tab Ngày, Tuần, Thành tựu có nút Nhận hết ở đầu khi có mục nhận được (lệnh claim_quests_all của @nxt/core).
// Dữ liệu: questBoard(state, { now: gameNow(), content }) của @nxt/core; chữ ở @nxt/data quests.ts. Kiểu ở quests.css.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { defaultContent, isUnlocked, questBoard, UGC_TITLE, unlockLabel } from '@nxt/core';
import type { AchievementView, Command, DailyQuestView, MilestoneView, PlayerState } from '@nxt/core';
import { achievementTextOf, CHAPTERS, questDesc, questTextOf, ugcText } from '@nxt/data';
import type { FeatureId, QuestGoto, Reward } from '@nxt/data';
import { gameNow, selState, useGame } from '../store';
import type { Screen } from '../store';
import { Bar, Button, fmt, Modal, Panel, short, Toast, uiSfx, FitText } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { ScreenShell } from '../components/ScreenShell';
import { StampText } from '../components/InkSweep';
import { useAttnMotionOff } from '../attn';
import { flyReward } from './flyReward';
import { ActivityTrack, CHEST_CLOSED, CHEST_OPEN } from './quests/ActivityTrack';
import './quests.css';

type Tab = 'daily' | 'weekly' | 'achievements' | 'company';
const TABS: { id: Tab; label: string }[] = [
  { id: 'daily', label: 'Ngày' },
  { id: 'weekly', label: 'Tuần' },
  { id: 'achievements', label: 'Thành tựu' },
  { id: 'company', label: 'Việc Công Ty' }
];
/** Tab đang xem, giữ qua lần rời màn để quay lại đúng chỗ. */
let lastTab: Tab = 'daily';

/** Đích Đi tới là một màn (kèm tính năng cần mở khóa); thiếu trong bảng là đích chưa có trong game, hiện "Sắp có". */
const GOTO_SCREEN: Partial<Record<QuestGoto, { screen: Screen; feature?: FeatureId }>> = {
  home: { screen: 'home' },
  formation: { screen: 'formation', feature: 'formation' },
  heroes: { screen: 'heroes', feature: 'heroes' },
  summon: { screen: 'summon', feature: 'summon' },
  equipment: { screen: 'equipment', feature: 'equipment' },
  codex: { screen: 'codex', feature: 'codex' },
  mail: { screen: 'mail', feature: 'mail' },
  dungeon: { screen: 'dungeons', feature: 'dungeon_gold' },
  shop: { screen: 'shop', feature: 'shop' },
  tower: { screen: 'tower', feature: 'tower' },
  puzzle: { screen: 'puzzle', feature: 'puzzle' },
  gate: { screen: 'gate', feature: 'gate' },
  arena: { screen: 'arena', feature: 'arena' },
  boss: { screen: 'boss', feature: 'world_boss' },
  duel: { screen: 'duel', feature: 'duel' }
};
/** Đích có thật trong game ở phase này (kể cả campaign và popup đăng nhập). */
export const gotoReady = (g: QuestGoto | undefined) => !!g && (g === 'campaign' || g === 'login' || g in GOTO_SCREEN);

/**
 * Nhảy tới đích Đi tới của một nhiệm vụ; chưa có hay chưa mở thì báo qua notify. Dùng chung cho màn Nhiệm vụ và thẻ Việc tiếp
 * theo ở màn Nhà. Đích home trên màn Nhà là rương treo máy nên nơi gọi tự lo (onHome).
 */
export function goQuest(g: QuestGoto | undefined, notify: (text: string) => void, onHome?: () => void) {
  const { state, go, openCampaign, setLoginOpen } = useGame.getState();
  const gc = defaultContent();
  if (!g || !gotoReady(g)) { notify('Sắp có. Sếp đang xây, chờ bản sau.'); return; }
  if (g === 'campaign') { openCampaign(); return; }
  if (g === 'home' && onHome) { onHome(); return; }
  if (g === 'login') {
    if (!isUnlocked('login', state, gc)) { notify(unlockLabel('login', gc)); return; }
    setLoginOpen(true);
    return;
  }
  const t = GOTO_SCREEN[g]!;
  if (t.feature && !isUnlocked(t.feature, state, gc)) { notify(unlockLabel(t.feature, gc)); return; }
  go(t.screen);
}

const HOUR = 3600000;
const DAY = 24 * HOUR;

function useTick(ms: number) {
  const [, setT] = useState(0);
  useEffect(() => { const t = setInterval(() => setT(v => v + 1), ms); return () => clearInterval(t); }, [ms]);
}

/** Mili giây tới mốc reset ngày kế tiếp (05:00 giờ Việt Nam với cấu hình mặc định) và tới hết tuần game (thứ Hai kế tiếp). */
function resetIn(now: number) {
  const d = defaultContent().economy.daily;
  const shifted = now + (d.utcOffsetHours - d.resetHour) * HOUR;
  const day = DAY - (((shifted % DAY) + DAY) % DAY);
  const dow = (new Date(shifted).getUTCDay() + 6) % 7; // thứ Hai là 0
  return { day, week: (6 - dow) * DAY + day };
}

function duration(ms: number) {
  const d = Math.floor(ms / DAY), h = Math.floor((ms % DAY) / HOUR), m = Math.floor((ms % HOUR) / 60000);
  return d > 0 ? `${d} ngày ${h} giờ` : h > 0 ? `${h} giờ ${m} phút` : `${Math.max(1, m)} phút`;
}

/** Tên danh hiệu từ id `<chuỗi>:<bậc>`. */
function titleName(id: string) {
  if (id === UGC_TITLE) return ugcText.title_name;
  const [chain = '', tier = '0'] = id.split(':');
  return achievementTextOf(chain).tiers[Number(tier)] ?? id;
}

export function Quests() {
  const state = useGame(selState);
  const still = useAttnMotionOff();
  const { dispatch, showReward } = useGame.getState();
  useTick(15000);
  const now = gameNow();
  const gc = defaultContent();
  const board = questBoard(state, { now, content: gc });
  const [tab, setTabState] = useState<Tab>(lastTab);
  const setTab = (t: Tab) => { lastTab = t; setTabState(t); };
  const [peek, setPeek] = useState<{ title: string; reward: Reward; claimed: boolean; need: string } | null>(null);
  const toast = useRef<ToastHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [tab]);

  const dailyReady = board.activityMilestones.filter(m => m.ready).length;
  const weeklyReady = board.weeklyMilestones.filter(m => m.ready).length;
  const dots: Record<Tab, number> = {
    daily: board.claimable.daily + dailyReady,
    weekly: weeklyReady,
    achievements: board.claimable.achievements,
    company: board.claimable.company
  };

  /** Chạy lệnh nhận; có thưởng thì RewardPopup, không thì Toast chữ okText. Lỗi thì Toast chữ lỗi. */
  // Nút vừa chạm (bắt ở pha capture) là nơi thưởng bay ra về viên tiền ở đỉnh (flyTo của motion-kit).
  const tapped = useRef<Element | null>(null);
  useEffect(() => {
    const on = (e: PointerEvent) => { tapped.current = (e.target as Element | null)?.closest('button') ?? null; };
    document.addEventListener('pointerdown', on, true);
    return () => document.removeEventListener('pointerdown', on, true);
  }, []);

  const run = (cmd: Command, okText?: string) => {
    const r = dispatch(cmd);
    if (!r.ok) { uiSfx('back'); toast.current?.show(r.error, 2600); return; }
    flyReward(tapped.current, r.result.reward);
    if (r.result.reward.length > 0 || (r.result.equips?.length ?? 0) > 0) showReward(r.result.reward, r.result.equips);
    else { uiSfx('reward'); if (okText) toast.current?.show(okText); }
  };

  const goTo = (g: QuestGoto | undefined) => goQuest(g, t => toast.current?.show(t));

  const peekMilestone = (scope: 'daily' | 'weekly', m: MilestoneView) =>
    setPeek({
      title: `Rương ${fmt(m.at)} điểm${scope === 'weekly' ? ' tuần' : ''}`,
      reward: m.reward,
      claimed: m.claimed,
      need: `Đủ ${fmt(m.at)} điểm Hoạt Động${scope === 'weekly' ? ' trong tuần' : ' trong ngày'} để mở rương.`
    });

  const reset = resetIn(now);

  return (
    // Khung màn con, tab Ngày, Tuần, Thành tựu, Việc Công Ty xuống hàng đáy cạnh nút Về.
    <ScreenShell testId="quests" className={`qst-shell ${still ? 'is-still' : ''}`} title="Nhiệm vụ" scroll={false} ambient="mist"
      tabs={TABS.map(t => ({ id: t.id, label: t.label, dot: dots[t.id] > 0, testId: `quests-tab-${t.id}` }))}
      tab={tab} onTab={v => setTab(v as Tab)}>

      <div ref={scroller} className="no-scrollbar flex-1 space-y-2.5 overflow-y-auto px-3 pb-4 pt-2">
        {tab !== 'company' && dots[tab] > 0 && (
          <ClaimAll count={dots[tab]} onClick={() => run({ kind: 'claim_quests_all', scope: tab })} />
        )}
        {tab === 'daily' && (
          <>
            <Panel tone="gold" className="px-3 pb-3 pt-2.5" >
              <TrackHead label="Hoạt Động hôm nay" points={board.activity} max={board.activityMax} reset={`Làm mới sau ${duration(reset.day)}`} />
              <ActivityTrack testId="quests-daily" points={board.activity} max={board.activityMax} milestones={board.activityMilestones}
                onClaim={i => run({ kind: 'claim_activity', scope: 'daily', index: i })}
                onPeek={i => peekMilestone('daily', board.activityMilestones[i]!)} />
            </Panel>
            {sortDaily(board.daily).map(q => (
              <DailyCard key={q.def.id} q={q} onClaim={() => run({ kind: 'claim_quest', id: q.def.id }, `+${q.def.points} Hoạt Động`)} onGo={() => goTo(q.def.goto)} />
            ))}
            <p className="px-2 pt-1 text-center text-[11px] italic text-muted">Nhận nhiệm vụ ngày cộng điểm cho cả Hoạt Động tuần.</p>
          </>
        )}

        {tab === 'weekly' && (
          <>
            <Panel tone="son" className="px-3 pb-3 pt-2.5">
              <TrackHead label="Hoạt Động tuần" points={board.weeklyActivity} max={weeklyMax(board.weeklyMilestones)}
                reset={`Hết tuần sau ${duration(reset.week)}`} weekly />
              <ActivityTrack testId="quests-weekly" weekly points={board.weeklyActivity} max={weeklyMax(board.weeklyMilestones)}
                milestones={board.weeklyMilestones}
                onClaim={i => run({ kind: 'claim_activity', scope: 'weekly', index: i })}
                onPeek={i => peekMilestone('weekly', board.weeklyMilestones[i]!)} />
            </Panel>
            <p className="px-2 text-center text-[12px] font-bold leading-snug text-cream">
              Mỗi điểm Hoạt Động ngày cũng cộng vào tuần. Chăm đủ 100 điểm mỗi ngày là tuần nào cũng mở hết rương.
            </p>
            {board.weeklyMilestones.map(m => (
              <div key={m.index} className={`qst-card ${m.ready ? 'is-ready' : ''} ${m.claimed ? 'is-claimed' : ''}`} data-testid={`quests-weekly-row-${m.index}`}>
                <img src={m.claimed ? CHEST_OPEN : CHEST_CLOSED} alt="" draggable={false} className="qst-row-chest qst-hue-weekly" />
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[16px] leading-tight">Mốc <span className="num text-son">{fmt(m.at)}</span> điểm</div>
                  <RewardRow reward={m.reward} className="mt-1" />
                </div>
                <div className="qst-act">
                  {m.claimed ? <Stamp /> : m.ready
                    ? <Button tone="gold" size="sm" block onClick={() => run({ kind: 'claim_activity', scope: 'weekly', index: m.index })} data-testid={`quests-weekly-claim-${m.index}`} className="fx-shine">Nhận</Button>
                    : <span className="num text-[12px] font-extrabold text-muted">{fmt(board.weeklyActivity)} / {fmt(m.at)}</span>}
                </div>
              </div>
            ))}
          </>
        )}

        {tab === 'achievements' && (
          <>
            {sortAch(board.achievements).map(a => (
              <AchievementCard key={a.def.id} a={a} onClaim={() => run({ kind: 'claim_achievement', id: a.def.id })} onGo={() => goTo(a.def.goto)} />
            ))}
            <Titles state={state} board={board.achievements}
              onSet={(id, name) => run({ kind: 'set_title', title: id }, id ? `Đã đeo danh hiệu ${name}` : 'Đã tháo danh hiệu')} />
          </>
        )}

        {tab === 'company' && (
          <Company board={board.company} onClaim={() => run({ kind: 'claim_company' })} onGo={goTo} />
        )}
      </div>

      <Toast ref={toast} className="top-28" />

      {peek && (
        <Modal onClose={() => setPeek(null)} testId="quests-chest-peek">
          <Panel tone="gold" title={peek.title} className="px-4 pb-4 text-center">
            <img src={peek.claimed ? CHEST_OPEN : CHEST_CLOSED} alt="" draggable={false} className={`mx-auto w-24 ${peek.claimed ? 'opacity-60' : ''}`} />
            <div className="mt-1 flex justify-center"><RewardRow reward={peek.reward} /></div>
            <p className="mt-2 text-[13px] font-bold text-muted">{peek.claimed ? 'Đã nhận rương này.' : peek.need}</p>
            <Button block className="mt-3" sfx="back" onClick={() => setPeek(null)}>Đóng</Button>
          </Panel>
        </Modal>
      )}
    </ScreenShell>
  );
}

const weeklyMax = (ms: MilestoneView[]) => ms[ms.length - 1]?.at ?? 1;

/** Nút Nhận hết đầu tab: một chạm nhận mọi việc đã xong và rương đủ điểm của tab đang xem (lệnh claim_quests_all). */
function ClaimAll({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <div className="qst-claimall">
      <span className="text-[12px] font-bold text-cream"><b className="num text-gold">{count}</b> mục nhận được</span>
      <Button tone="gold" size="sm" shine onClick={onClick} data-testid="quests-claim-all">Nhận hết</Button>
    </div>
  );
}

/** Đủ chưa nhận lên đầu, đang làm, khóa, đã nhận xuống cuối. Cùng nhóm giữ thứ tự dữ liệu. */
function sortDaily(list: DailyQuestView[]) {
  const rank = (q: DailyQuestView) => (q.claimed ? 3 : q.locked ? 2 : q.done ? 0 : 1);
  return list.map((q, i) => ({ q, i })).sort((a, b) => rank(a.q) - rank(b.q) || a.i - b.i).map(x => x.q);
}

function sortAch(list: AchievementView[]) {
  const rank = (a: AchievementView) => (a.maxed ? 2 : a.ready ? 0 : 1);
  return list.map((a, i) => ({ a, i })).sort((x, y) => rank(x.a) - rank(y.a) || x.i - y.i).map(x => x.a);
}

function TrackHead({ label, points, max, reset, weekly }: { label: string; points: number; max: number; reset: string; weekly?: boolean }) {
  return (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1 leading-none">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">{label}</div>
        <div className="mt-1 flex items-baseline gap-1">
          <span className={`font-display sticker num text-[34px] leading-none ${weekly ? 'text-son' : 'text-gold'}`} data-testid={weekly ? 'quests-weekly-points' : 'quests-daily-points'}>{fmt(points)}</span>
          <span className="num text-[14px] font-extrabold text-muted">/ {fmt(max)}</span>
        </div>
      </div>
      <span className="chip shrink-0 px-2 py-0.5 text-[11px] text-ngoc" data-testid={weekly ? 'quests-week-reset' : 'quests-day-reset'}>{reset}</span>
    </div>
  );
}

function RewardRow({ reward, className = '' }: { reward: Reward; className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${className}`}>
      {reward.map((r, i) => (
        <span key={`${r.item}-${i}`} className="flex items-center gap-0.5">
          <ItemIcon item={r.item} qty={r.qty} size={26} />
          <span className="num text-[12px] font-extrabold">{short(r.qty)}</span>
        </span>
      ))}
    </div>
  );
}

function LockIcon() {
  return (
    <svg className="qst-lock" viewBox="0 0 12 14" aria-hidden="true">
      <path d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" stroke="#0b1110" strokeWidth="3.2" />
      <path d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" stroke="#9db0a8" strokeWidth="1.5" />
      <rect x="1" y="5.6" width="10" height="7.6" rx="2" fill="#9db0a8" stroke="#0b1110" strokeWidth="1.6" />
    </svg>
  );
}

/** Dấu "Đã nhận" nghiêng như con dấu đỏ. */
/** Dấu Đã nhận. fresh: vừa bấm Nhận trong lần mở màn này thì dập (StampText của InkSweep), còn lại đứng yên. */
function Stamp({ fresh }: { fresh?: boolean }) {
  return fresh
    ? <span className="qst-stamp-tilt"><StampText className="qst-stamp font-display">Đã nhận</StampText></span>
    : <span className="qst-stamp font-display">Đã nhận</span>;
}

function Progress({ value, target, kind = 'gold' }: { value: number; target: number; kind?: 'gold' | 'rage' | 'hp' }) {
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <Bar value={value / Math.max(1, target)} kind={kind} className="h-2.5 flex-1" />
      <span className="num shrink-0 text-[11px] font-extrabold"><span className="text-cream">{short(value)}</span><span className="text-muted"> / {short(target)}</span></span>
    </div>
  );
}

function DailyCard({ q, onClaim, onGo }: { q: DailyQuestView; onClaim: () => void; onGo: () => void }) {
  const text = questTextOf('daily', q.def.id);
  const ready = q.done && !q.claimed && !q.locked;
  // Nhận ngay trong lần mở màn này thì dấu dập rồi tờ giấy mờ đi (is-fresh).
  const [wasClaimed] = useState(q.claimed);
  const fresh = q.claimed && !wasClaimed;
  let act: ReactNode;
  if (q.claimed) act = <Stamp fresh={fresh} />;
  else if (q.locked) act = <span className="qst-locktext"><LockIcon />{q.lockLabel}</span>;
  else if (ready) act = <Button tone="gold" size="sm" block onClick={onClaim} data-testid={`quest-claim-${q.def.id}`} data-tutorial="quest-claim" className="fx-shine">Nhận</Button>;
  else act = <GoButton goto={q.def.goto} onGo={onGo} testId={`quest-go-${q.def.id}`} />;
  return (
    <div className={`qst-card ${ready ? 'is-ready fx-breathe' : ''} ${q.claimed ? 'is-claimed' : ''} ${fresh ? 'is-fresh' : ''} ${q.locked ? 'is-locked' : ''}`} data-testid={`quest-${q.def.id}`}>
      <div className="qst-pts" title="Điểm Hoạt Động">
        <span className="font-display num text-[20px] leading-none">+{q.def.points}</span>
        <span className="text-[9px] font-extrabold uppercase leading-none tracking-wide">điểm</span>
      </div>
      <div className="min-w-0 flex-1">
        <FitText as="div" className="font-display text-[16px] leading-tight">{text.name}</FitText>
        <div className="text-[12px] font-bold leading-tight text-cream">{questDesc(text.desc, q.target)}</div>
        <Progress value={q.progress} target={q.target} />
      </div>
      <div className="qst-act">{act}</div>
    </div>
  );
}

function GoButton({ goto, onGo, testId }: { goto: QuestGoto | undefined; onGo: () => void; testId?: string }) {
  const ready = gotoReady(goto);
  return (
    <Button tone={ready ? 'ngoc' : 'dark'} size="sm" block onClick={onGo} data-testid={testId} className={ready ? '' : 'opacity-70'}>
      {ready ? 'Đi tới' : 'Sắp có'}
    </Button>
  );
}

function AchievementCard({ a, onClaim, onGo }: { a: AchievementView; onClaim: () => void; onGo: () => void }) {
  const text = achievementTextOf(a.def.id);
  const n = a.def.tiers.length;
  const shown = Math.min(a.tier, n - 1);
  const tierName = text.tiers[shown] ?? `Bậc ${shown + 1}`;
  const givesTitle = !a.maxed && !!a.def.tiers[a.tier]?.title;
  let act: ReactNode;
  if (a.maxed) act = <span className="qst-done font-display">Xong</span>;
  else if (a.ready) act = <Button tone="gold" size="sm" block onClick={onClaim} data-testid={`ach-claim-${a.def.id}`} className="fx-shine">Nhận</Button>;
  else act = <GoButton goto={a.def.goto} onGo={onGo} testId={`ach-go-${a.def.id}`} />;
  return (
    <div className={`qst-card is-ach ${a.ready ? 'is-ready fx-breathe' : ''} ${a.maxed ? 'is-claimed' : ''}`} data-testid={`ach-${a.def.id}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <FitText className="font-display text-[16px] leading-tight">{text.name}</FitText>
          <span className="qst-pips" aria-label={`Đã nhận ${a.tier} trên ${n} bậc`}>
            {a.def.tiers.map((t, i) => <span key={i} className={`${i < a.tier ? 'is-on' : ''} ${t.title ? 'is-title' : ''}`} />)}
          </span>
        </div>
        <div className="text-[12px] font-bold leading-tight text-cream">
          {a.maxed ? <>Đã lên bậc cuối: <b className="text-gold">{tierName}</b></> : <>Bậc kế: <b className="text-gold">{tierName}</b>. {questDesc(text.desc, a.target)}</>}
        </div>
        {givesTitle && <div className="qst-title-tag">Tặng danh hiệu {tierName}</div>}
        <Progress value={Math.min(a.progress, a.target)} target={a.target} kind={a.maxed ? 'hp' : 'gold'} />
        {!a.maxed && <RewardRow reward={a.reward} className="mt-1.5" />}
      </div>
      <div className="qst-act">{act}</div>
    </div>
  );
}

function Titles({ state, board, onSet }: { state: PlayerState; board: AchievementView[]; onSet: (id: string, name: string) => void }) {
  // Mọi danh hiệu có trong dữ liệu (bậc có title), đã có hay chưa, theo thứ tự chuỗi.
  const all = useMemo(() => board.flatMap(a => a.def.tiers.flatMap((t, i) => (t.title ? [{ id: `${a.def.id}:${i}`, chain: a.def.id, target: t.target }] : []))), [board]);
  const owned = new Set(state.quests.titles);
  const worn = state.profile.title;
  return (
    <Panel tone="ngoc" title="Danh hiệu" className="px-3 pb-3" >
      <p className="mb-2 text-center text-[12px] font-bold leading-snug text-cream">
        {worn ? <>Đang đeo <b className="text-ngoc">{titleName(worn)}</b>, hiện cạnh tên ở mọi nơi.</> : 'Chưa đeo danh hiệu nào. Tên trơn trông hơi nghèo.'}
      </p>
      <div className="space-y-1.5" data-testid="quests-titles">
        {all.map(t => {
          const has = owned.has(t.id);
          const on = worn === t.id;
          const name = titleName(t.id);
          const chain = achievementTextOf(t.chain);
          return (
            <div key={t.id} className={`qst-titlerow well ${on ? 'is-on' : ''} ${has ? '' : 'is-missing'}`} data-testid={`title-${t.id}`}>
              <div className="min-w-0 flex-1 leading-tight">
                <FitText as="div" className={`font-display text-[15px] ${has ? 'text-ngoc' : 'text-muted'}`}>{name}</FitText>
                <div className="text-[11px] font-bold text-muted">{has ? chain.name : `${chain.name}: ${questDesc(chain.desc, t.target)}`}</div>
              </div>
              {has
                ? on
                  ? <Button size="sm" tone="ghost" sfx="back" onClick={() => onSet('', name)} data-testid={`title-off-${t.id}`}>Tháo</Button>
                  : <Button size="sm" tone="ngoc" onClick={() => onSet(t.id, name)} data-testid={`title-on-${t.id}`}>Đeo</Button>
                : <span className="qst-locktext"><LockIcon />Chưa có</span>}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

const COMPANY_DONE_JOKE = 'Làm hết sạch việc Công Ty. Sếp hết việc để giao nên cho bạn nghỉ phép, không lương.';

function Company({ board, onClaim, onGo }: { board: ReturnType<typeof questBoard>['company']; onClaim: () => void; onGo: (g: QuestGoto | undefined) => void }) {
  const list = defaultContent().quests.company;
  const done = board.index;
  if (!board.def) {
    return (
      <Panel tone="gold" title="Việc Công Ty" className="px-4 pb-4 text-center" >
        <div className="font-display sticker num mt-1 text-[40px] leading-none text-gold">{fmt(board.total)} / {fmt(board.total)}</div>
        <p className="mt-2 text-[14px] font-bold leading-snug text-cream" data-testid="company-done">{COMPANY_DONE_JOKE}</p>
      </Panel>
    );
  }
  const def = board.def;
  const text = questTextOf('company', def.id);
  const chapter = CHAPTERS[def.chapter - 1];
  const upcoming = list.slice(done + 1, done + 4);
  return (
    <>
      <div className="qst-plate flex items-center gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Đã xong</span>
        <Bar value={done / Math.max(1, board.total)} kind="rage" className="h-2 flex-1" />
        <span className="num text-[11px] font-extrabold"><span className="text-cream">{done}</span><span className="text-muted"> / {board.total}</span></span>
      </div>

      <Panel tone={board.ready ? 'gold' : 'son'} title={`Chương ${def.chapter}`} className={`qst-company px-4 pb-4 ${board.ready ? 'is-ready' : ''}`}>
        <div className="text-center" data-testid="company-current">
          <FitText as="div" className="text-[12px] font-bold text-muted">{chapter?.name}</FitText>
          <div className="mt-1 inline-flex items-center gap-1 rounded-full border-2 border-outline bg-ink/55 px-2 py-0.5 text-[11px] font-extrabold">
            Việc <span className="num text-gold">{done + 1}</span> / <span className="num">{board.total}</span>
          </div>
          <div className="font-display sticker-sm mt-1.5 text-[24px] leading-tight text-gold">{text.name}</div>
          <p className="mt-1 text-[13px] font-bold leading-snug text-cream">{questDesc(text.desc, def.target)}</p>
        </div>

        {board.waitChapter ? (
          <div className="well mt-3 px-3 py-2 text-center" data-testid="company-wait">
            <div className="flex items-center justify-center gap-1 text-[13px] font-extrabold text-muted"><LockIcon />Chờ chương {def.chapter}</div>
            <p className="mt-0.5 text-[12px] font-bold text-cream">Sếp giao việc chương {def.chapter} khi bạn tới đó. Đánh tiếp chiến dịch đã.</p>
          </div>
        ) : (
          <div className="mt-3"><Progress value={board.progress} target={board.target} /></div>
        )}

        <div className="mt-3 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Thưởng</div>
            <RewardRow reward={def.reward} className="mt-0.5" />
          </div>
          {board.ready
            ? <Button tone="gold" shine className="px-6" onClick={onClaim} data-testid="company-claim">Nhận</Button>
            : <GoButtonLg goto={board.waitChapter ? 'campaign' : def.goto} onGo={onGo} />}
        </div>
      </Panel>

      {upcoming.length > 0 && (
        <div className="space-y-1.5">
          <div className="px-1 text-[11px] font-extrabold uppercase tracking-wider text-muted">Sắp tới</div>
          {upcoming.map((u, i) => (
            <div key={u.id} className="qst-next paper">
              <span className="num w-7 shrink-0 text-center text-[12px] font-extrabold text-muted">{done + 2 + i}</span>
              <FitText className="min-w-0 flex-1 text-[13px] font-bold text-cream">{questTextOf('company', u.id).name}</FitText>
              {u.chapter !== def.chapter && <span className="shrink-0 text-[11px] font-extrabold text-muted">Chương {u.chapter}</span>}
            </div>
          ))}
        </div>
      )}
      <p className="px-2 pt-1 text-center text-[11px] italic text-muted">Sếp giao từng việc một, xong việc này mới có việc sau. Ai chăm thì có phù chiêu mộ.</p>
    </>
  );
}

function GoButtonLg({ goto, onGo }: { goto: QuestGoto | undefined; onGo: (g: QuestGoto | undefined) => void }) {
  const ready = gotoReady(goto);
  return (
    <Button tone={ready ? 'ngoc' : 'dark'} className={`px-5 ${ready ? '' : 'opacity-70'}`} onClick={() => onGo(goto)} data-testid="company-go">
      {ready ? 'Đi tới' : 'Sắp có'}
    </Button>
  );
}
