// Màn Chiến dịch. Đầu thân màn là tranh tiểu
// thế giới của chương (ChapterWorld, 10 mốc theo campaign_world.json), hàng đầu viết trên trời của tranh: hai núm đổi chương, dấu
// "Chương x / y", tên chương, vạch tiến độ. Dưới tranh: khung xem trước ải đang chọn (đội địch, lực chiến ta và địch, thưởng lần
// đầu hoặc thưởng đánh lại, nút Vào ải). Hàng đáy: Về, tab Cốt truyện và Tinh Anh, nút Ải kế (luôn vào ải kế của chiến dịch).
// Chương khóa vẫn xem được tranh xám kèm lý do. Kiểu ở components/campaign.css và chapter-world.css.
// Tab Tinh Anh là EliteTab của screens/Elite.tsx, nằm trên cùng tranh lọc tông đêm.
// Chương hẹn giờ (release.json, isReleased của @nxt/core theo gameNow) chưa tới
// ngày thì không đánh được: nút Sau có ổ khóa nhỏ, tranh chương xám kèm dấu "Mở ngày dd/mm". Chạm dấu "Chương x / y" mở danh sách
// mọi chương (ChapterPicker, cuộn được): chương đã mở chọn được, chương chưa tới ngày hiện mờ kèm nhãn "Mở ngày dd/mm".
// Chương có ngày trong release.json mà chapters.json chưa có dữ liệu hiện ô giữ chỗ khóa. Kiểu ở campaign-chapters.css.
// data-testid: campaign-chapters, chapter-picker, chapter-row-<n>, chapter-open-<n>, chapter-picker-note.
// Thưởng theo đợt và xếp hạng: mốc thưởng là ba rương chương ở boss nhỏ (ải 10, 20) và boss chương (ải 30),
// sao để ở Tinh Anh. Vạch tiến độ chia 10 đốt theo mốc, ba rương tí hon ở chỗ ải rương (chạm vạch mở danh sách rương). Khung xem
// trước ải có dòng mốc (thưởng lần đầu còn lại của cả mốc, nodeStatus của @nxt/core) và dòng rương kế; ải chưa tới vẫn xem
// được, nút Vào ải khóa. Ô "Vượt Ải" ở góc tranh mở bảng xếp hạng người đi xa nhất (Leaderboard board="campaign", chỉ vinh danh).
// data-testid: campaign-board, campaign-board-rank, campaign-node-line, campaign-chest-line, campaign-stage-locked,
// campaign-prog-chest-<at>.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { chapterStatus, defaultContent, eliteView, nodeStatus, teamPetPower } from '@nxt/core';
import type { ChapterStatus, GameContent, NodeStatus, PlayerState } from '@nxt/core';
import { CHAPTERS, content, economy, eliteTextOf, MAX_STAGE, releaseData, stageChapterId, stageDef, STAGES_PER_CHAPTER, worldChapter, worldNodeOf } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import { gameNow, lineupInput, selState, useGame } from '../store';
import { Button, Coin, fmt, Modal, Panel, Pill, Portrait, short, Toast, uiSfx, FitText } from '../components/ui';
import { CloseButton, KnobButton, SealButton } from '../components/GameButtons';
import { ScreenShell } from '../components/ScreenShell';
import { flyTo, motionOff } from '../components/motion';
import type { ToastHandle } from '../components/ui';
import { ChapterWorld } from '../components/ChapterWorld';
import type { WorldLock } from '../components/ChapterWorld';
import '../components/campaign.css';
import { ItemIcon } from '../components/ItemIcon';
import { StarRow } from '../components/StarRow';
import { PowerTug } from '../components/PowerTug';
import { EliteTab } from './Elite';
import { assetUrl } from '../../assets/url';
import { BorrowButton } from '../components/friends/BorrowSheet';
import { Leaderboard } from '../components/Leaderboard';
import { loadBoard } from '../../net/boards';
import { pendingRelease, vnDay } from './releaseUi';
import './campaign-chapters.css';

/** Số chương trên danh sách: chương có dữ liệu, cộng chương đã hẹn ngày trong release.json mà dữ liệu chưa có (ô giữ chỗ). */
const CHAPTER_COUNT = Math.max(CHAPTERS.length, ...Object.keys(releaseData.chapter).map(Number).filter(Number.isFinite));

/** Vì sao chưa vào được chương c lúc now: null là vào được. at là mốc ra mắt khi khóa theo ngày. */
type ChapterGate = { text: string; at: number | null } | null;
function chapterGate(state: PlayerState, c: number, now: number, gc: GameContent): ChapterGate {
  const at = pendingRelease('chapter', c, now);
  if (at !== null) return { text: `Chương ${c} mở ngày ${vnDay(at)}`, at };
  const s = c <= CHAPTERS.length ? chapterStatus(state, c, gc) : null;
  if (!s) return { text: `Chương ${c} đang được Thiên Thư chép, chưa mở`, at: null };
  if (!s.unlocked) return { text: `Qua ải ${c - 1}-${STAGES_PER_CHAPTER} để mở chương ${c}`, at: null };
  return null;
}

/** Màu ám nền khi ảnh nền chương chưa có (chỉ để trang trí, theo chủ đề chương). */
// Bảng Sơn Thủy: lam ngọc, mực lam, tím sương, son trầm xen nhau, không còn nâu đất.
const TINTS = ['#2f5f56', '#3d4f72', '#4a6b5a', '#2f4a66', '#5b5a86', '#2d6266', '#6a3a4e', '#47566e', '#36606e', '#4e4a78'];

/** Ảnh đã thử tải trong phiên: true là có, false là lỗi (chưa sinh), để đổi chương qua lại không nháy. */
const bgSeen = new Map<string, boolean>();
function useBgImage(url: string) {
  const [ok, setOk] = useState(() => bgSeen.get(url) ?? false);
  useEffect(() => {
    let alive = true;
    const known = bgSeen.get(url);
    setOk(known ?? false);
    if (known !== undefined) return;
    const im = new Image();
    im.onload = () => { bgSeen.set(url, true); if (alive) setOk(true); };
    im.onerror = () => { bgSeen.set(url, false); };
    im.src = url;
    return () => { alive = false; };
  }, [url]);
  return ok;
}

function LockIcon() {
  return (
    <svg className="cmp-lock" viewBox="0 0 12 14" aria-hidden="true">
      <path d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" strokeWidth="3.2" />
      <path className="cmp-lock-in" d="M3 6V4.2a3 3 0 0 1 6 0V6" fill="none" strokeWidth="1.5" />
      <rect x="1" y="5.6" width="10" height="7.6" rx="2" strokeWidth="1.6" />
    </svg>
  );
}

function RewardRow({ reward, size = 26 }: { reward: Reward; size?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {reward.map(r => (
        <span key={r.item} className="flex items-center gap-0.5">
          <ItemIcon item={r.item} qty={r.qty} size={size} />
          <span className="num text-[12px] font-extrabold">{short(r.qty)}</span>
        </span>
      ))}
    </div>
  );
}

export function Campaign() {
  const state = useGame(selState);
  const start = useGame(s => s.campaignChapter);
  const tab = useGame(s => s.campaignTab);
  const { startBattle, dispatch, showReward, setCampaignTab } = useGame.getState();
  const gameContent = useMemo(() => defaultContent(), []);
  const cleared = state.campaign.cleared;
  const next = Math.min(cleared + 1, MAX_STAGE);
  // Tab Tinh Anh: trạng thái vé, sao, rương của mọi chương; chấm đỏ ở tab khi có rương sao chờ nhận.
  const elite = useMemo(() => eliteView(state, { now: gameNow(), content: gameContent }), [state]);
  const eliteChests = elite.chapters.some(c => c.chests.some(x => x.ready));
  // Chương mở từ store; chương chưa mở khóa thì về chương của ải hiện tại (tab Tinh Anh: chương của ải Tinh Anh kế).
  // chương chưa tới ngày ra mắt cũng tính là khóa, khi đó lùi về chương gần nhất vào được (người đã hết chương 10 đứng ở chương 10).
  const now = gameNow();
  const gate = (c: number) => chapterGate(state, c, now, gameContent);
  const [chapter, setChapter] = useState(() => {
    const eliteNext = tab === 'elite' && elite.next ? Number(elite.next.split('-')[0]) : null;
    const want = start ?? eliteNext ?? stageChapterId(next);
    if (!gate(want)) return want;
    let c = Math.min(stageChapterId(next), CHAPTERS.length);
    while (c > 1 && gate(c)) c--;
    return c;
  });
  const [picker, setPicker] = useState(false);
  const status = chapterStatus(state, chapter, gameContent)!;
  const [selected, setSelected] = useState<number | null>(() => defaultPick(status));
  const [chestView, setChestView] = useState(false);
  // Bảng Vượt Ải: hạng của tôi trên ô góc tranh, tải khi vào màn và sau khi đóng bảng (offline thì không hiện hạng).
  const [board, setBoard] = useState(false);
  const [myRank, setMyRank] = useState<number | null>(null);
  useEffect(() => {
    if (board) return;
    let live = true;
    void loadBoard('campaign').then(r => { if (live) setMyRank(r?.me?.rank ?? null); });
    return () => { live = false; };
  }, [board]);
  const toast = useRef<ToastHandle>(null);
  const def = CHAPTERS[chapter - 1]!;
  const world = worldChapter(chapter);
  const bgUrl = assetUrl(`/${def.bg}`);
  const bgOk = useBgImage(bgUrl);
  const leader = state.lineups.campaign[0]?.heroId;
  // Chương khóa (chưa tới ngày, chưa qua chương trước) vẫn xem được tranh xám kèm lý do, không chạm được mốc.
  const g = gate(chapter);
  const lock: WorldLock | null = g ? { text: g.text, date: g.at !== null ? vnDay(g.at) : null } : null;

  const power = useMemo(() => teamPower(lineupInput(state), content) + teamPetPower(state, defaultContent()), [state.lineups.campaign, state.heroes, state.equipment, state.pets]);
  const pick = selected !== null && !lock ? stageDef(selected) : null;
  const enemyPower = useMemo(() => (pick ? teamPower(pick.team.units, content) : 0), [selected, !!lock]);
  const enemies = pick ? pick.team.units.slice().sort((a, b) => Number(!!b.boss) - Number(!!a.boss)) : [];
  const bossUnit = enemies.find(u => u.boss);
  const firstClear = pick !== null && pick.n > cleared;
  // Ải chưa tới (sau ải đang đánh): chỉ xem trước thưởng, không vào được.
  const ahead = pick !== null && pick.n > cleared + 1;
  const node = pick ? nodeStatus(state, pick.chapter.id, worldNodeOf(pick.idx), gameContent) : null;
  const replayGold = pick ? Math.round(pick.reward * economy.stage.replayGoldRate) : 0;

  const nextLocked = chapter < CHAPTER_COUNT && !!gate(chapter + 1);
  const chestsReady = status.chests.filter(c => c.ready).length;

  /** Đổi chương (núm, vuốt, danh sách). Chương có dữ liệu thì luôn xem được, chương khóa hiện tranh xám; chương chưa có dữ liệu báo. */
  const switchChapter = (c: number): boolean => {
    if (c < 1 || c > CHAPTER_COUNT) return false;
    if (c > CHAPTERS.length || !worldChapter(c)) { toast.current?.show(gate(c)?.text ?? `Chương ${c} chưa mở`); return false; }
    setChapter(c);
    const s = chapterStatus(state, c, gameContent);
    setSelected(s && !gate(c) ? defaultPick(s) : null);
    return true;
  };

  /** Vào ải n: chương chưa vào được thì báo lý do, đội trống thì nhắc xếp trận. */
  const fight = (n: number) => {
    const cg = gate(stageChapterId(n));
    if (cg) { toast.current?.show(cg.text); return; }
    if (!leader) { toast.current?.show('Đội chiến dịch đang trống, vào Xếp trận đặt tướng trước'); return; }
    startBattle(n);
  };

  const onChest = (at: number) => {
    const c = status.chests.find(x => x.at === at);
    if (!c) return;
    if (!c.ready) { setChestView(true); return; }
    const r = dispatch({ kind: 'claim_chapter_chest', chapter, at });
    if (!r.ok) { toast.current?.show(r.error); return; }
    // Rương bật nắp ở ChapterWorld; vàng, kim cương bay từ miệng rương về viên tiền của TopHud rồi mới hiện popup thưởng.
    const img = document.querySelector(`[data-testid="chest-${at}"] .chest-fx`);
    const flying = motionOff() || !img ? [] : r.result.reward.filter(x => x.item === 'vang' || x.item === 'kimcuong');
    if (flying.length === 0) { showReward(r.result.reward); return; }
    window.setTimeout(() => {
      for (const x of flying) void flyTo(img, x.item, x.item === 'vang' ? 'coin' : 'gem', { count: 8, ms: 520, size: 22 });
    }, 260);
    window.setTimeout(() => showReward(r.result.reward), 1000);
  };

  const chapterName = tab === 'elite' ? eliteTextOf().chapters[String(chapter)]?.name ?? def.name : def.name;
  const tint = { '--cmp-tint': TINTS[(chapter - 1) % TINTS.length] } as CSSProperties;

  // Hàng đầu: hai núm đổi chương hai bên tên chương thư pháp, dấu "Chương x / y" mở danh sách, vạch tiến độ 30 ải mảnh dưới tên.
  const head = (
    <div className="cmp-head">
      <div className="cmp-head-nav">
        <KnobButton icon="left" size="sm" disabled={chapter <= 1} onClick={() => switchChapter(chapter - 1)} data-testid="campaign-prev" aria-label="Chương trước" />
        <div className="cmp-head-mid">
          <button type="button" data-sfx="none" className="cmp-ch-chip" onClick={() => { uiSfx(); setPicker(true); }}
            data-testid="campaign-chapters" aria-haspopup="dialog">
            {tab === 'elite' ? `${eliteTextOf().name} chương ${chapter}` : `Chương ${chapter} / ${CHAPTER_COUNT}`}
          </button>
          <FitText as="h1" key={`${tab}-${chapter}`} min={14} className={`cmp-title title-brush fx-brush-in ${tab === 'elite' ? 'cmp-foe' : 'text-gold'}`}>
            <span data-testid="campaign-chapter-name">{chapterName}</span>
          </FitText>
          {tab === 'story' && !lock && (
            <div className="cmp-prog" data-testid="campaign-progress" role="button" tabIndex={0} aria-label="Xem rương chương"
              onClick={() => { uiSfx(); setChestView(true); }}>
              <span className="cmp-prog-track">
                <span className="cmp-prog-bar"><i style={{ width: `${(status.clearedInChapter / STAGES_PER_CHAPTER) * 100}%` }} /></span>
                {status.chests.map(c => (
                  <span key={c.at} className={`cmp-prog-chest ${c.claimed ? 'is-claimed' : c.ready ? 'is-ready' : ''}`}
                    style={{ left: `${(c.at / STAGES_PER_CHAPTER) * 100}%` }} data-testid={`campaign-prog-chest-${c.at}`} aria-hidden />
                ))}
              </span>
              <span className="cmp-progress num">{status.clearedInChapter}/{STAGES_PER_CHAPTER}</span>
              {chestsReady > 0 && <span className="cmp-progress text-gold">{chestsReady} rương</span>}
            </div>
          )}
        </div>
        <span className={`cmp-nav-next ${nextLocked ? 'is-locked' : ''}`}>
          <KnobButton icon="right" size="sm" disabled={chapter >= CHAPTER_COUNT} onClick={() => switchChapter(chapter + 1)} data-testid="campaign-next"
            aria-disabled={nextLocked} aria-label="Chương sau" />
          {nextLocked && <LockIcon />}
        </span>
      </div>
    </div>
  );

  // Nút Ải kế ở hàng đáy: luôn vào ải kế của chiến dịch, dù đang xem chương nào.
  const allDone = cleared >= MAX_STAGE;
  const nextAction = tab === 'story' ? (
    <SealButton onClick={() => fight(next)} disabled={allDone} data-testid="campaign-next-stage" aria-label={allDone ? 'Hết ải' : `Ải kế ${stageDef(next).label}`}>
      {allDone ? 'Hết ải' : 'Ải kế'}
    </SealButton>
  ) : undefined;

  // Tranh tiểu thế giới (ChapterWorld) thay bản đồ nút; khung xem trước ải nằm dưới tranh. Ở 390x844
  // tranh và khung vừa màn, ở 360x740 cuộn nhẹ. Tinh Anh: tranh lọc tông đêm làm nền sau EliteTab.
  return (
    <ScreenShell className={`cmp-shell ${tab === 'elite' ? 'is-elite' : 'is-story'}`} scroll={tab === 'story'} bodyClassName="cmp-body"
      tabs={[
        { id: 'story', label: 'Cốt truyện', testId: 'campaign-tab-story' },
        { id: 'elite', label: eliteTextOf().name, dot: eliteChests, testId: 'campaign-tab-elite' }
      ]}
      tab={tab} onTab={t => setCampaignTab(t as typeof tab)} action={nextAction}>
      <div className="cmp-bg cmp-bg-full" style={tint} aria-hidden>
        <div className={`cmp-bg-img ${bgOk ? 'is-loaded' : ''}`} style={bgOk ? { backgroundImage: `url(${bgUrl})` } : undefined} />
      </div>
      {/* Chấm đỏ tab Tinh Anh nằm trong tab ở đáy; mốc này giữ testId cũ cho kịch bản kiểm thử. */}
      {eliteChests && <span hidden data-testid="campaign-tab-elite-dot" />}

      {tab === 'elite' && <>
        {world && (
          <div className="cmp-elite-world" aria-hidden>
            <ChapterWorld chapter={chapter} world={world} status={status} mode="elite" lock={null} selected={null} onSelect={() => undefined}
              onChest={() => undefined} onSwipe={d => switchChapter(chapter + d)} elite={elite.chapters.find(c => c.chapter === chapter)} />
          </div>
        )}
        {head}
        <EliteTab key={chapter} chapter={chapter} view={elite} />
      </>}

      {tab === 'story' && world && <>
        <ChapterWorld chapter={chapter} world={world} status={status} mode="story" lock={lock} selected={selected} onSelect={setSelected}
          onChest={onChest} leader={leader} onSwipe={d => switchChapter(chapter + d)} head={head}
          corner={(
            <button type="button" data-sfx="none" className="cmp-board-tile" data-testid="campaign-board" aria-label="Bảng xếp hạng Vượt Ải"
              onClick={() => { uiSfx(); setBoard(true); }}>
              <span className="cmp-board-name">Vượt Ải</span>
              <span className="cmp-board-rank num" data-testid="campaign-board-rank">{myRank !== null ? `Hạng ${myRank}` : 'Xếp hạng'}</span>
            </button>
          )} />

        {/* Xem trước ải đang chọn */}
        {pick ? (
          <Panel key={pick.n} tone="son" className="cmp-sheet mx-2 mb-1 mt-1 px-3 pb-2 pt-1.5">
            <CloseButton corner onClick={() => setSelected(null)} data-testid="campaign-sheet-close" />
            <div className="cmp-sheet-top">
              <div className="cmp-sheet-id">
                <span className="title-brush text-[22px] leading-none">Ải {pick.label}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  <Pill color={pick.boss ? 'var(--color-son)' : 'var(--color-muted)'}>{pick.chapterBoss ? 'Boss chương' : pick.boss ? 'Boss nhỏ' : 'Ải thường'}</Pill>
                  {!firstClear && <Pill color="var(--color-win)">Đã qua</Pill>}
                  {ahead && <Pill color="var(--color-muted)">Chưa tới</Pill>}
                </span>
              </div>
              <div className="cmp-enemies" data-testid="campaign-enemies">
                {enemies.map(u => (
                  <div key={u.cell} className={`cmp-enemy ${u.boss ? 'is-boss' : ''}`}>
                    <Portrait heroId={u.heroId} flip>
                      <span className="cmp-enemy-lv num">{u.level}</span>
                    </Portrait>
                    <span className="cmp-enemy-star num"><StarRow star={1} max={1} size={9} />{u.star ?? 1}</span>
                  </div>
                ))}
              </div>
            </div>
            {bossUnit && <FitText as="div" className="mt-0.5 text-[12px] font-extrabold cmp-foe">Boss: {bossUnit.name ?? content.heroes[bossUnit.heroId]?.name}</FitText>}

            {/* Kéo co lực chiến; Mượn tướng (khi được mượn cho ải kế) đứng bên phải để hàng thưởng đủ chỗ. */}
            <div className="cmp-tug-row mt-1">
              <PowerTug ours={power} theirs={enemyPower} className="min-w-0 flex-1" testId="campaign-tug" />
              <BorrowButton stage={pick.n} onError={e => toast.current?.show(e)} />
            </div>

            <div className="mt-1.5 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="cmp-reward-h">{firstClear ? 'Thưởng lần đầu' : 'Thưởng đánh lại'}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-0.5"><Coin className="w-5" /><span className="num text-[13px] font-extrabold text-gold">{fmt(firstClear ? pick.reward : replayGold)}</span></span>
                  {firstClear
                    ? <RewardRow reward={pick.firstClear} />
                    : <span className="text-[11px] font-bold text-muted">{Math.round(economy.stage.replayGoldRate * 100)}% vàng, không kim cương</span>}
                </div>
              </div>
              {ahead
                ? <Button disabled data-testid="campaign-stage-locked" className="cmp-fight">Chưa tới</Button>
                : <Button tone="son" shine data-testid="campaign-fight" className="cmp-fight" onClick={() => fight(pick.n)}>Vào ải</Button>}
            </div>
            {node && <NodeLines node={node} pick={pick.n} onChests={() => { uiSfx(); setChestView(true); }} />}
          </Panel>
        ) : (
          <div className="cmp-hint" data-testid="campaign-hint">
            <p className="cmp-intro">{def.intro}</p>
            <p className="mt-1">{lock ? lock.text : 'Chạm một mốc trên tranh để xem ba ải của mốc đó'}</p>
          </div>
        )}
      </>}

      <Toast ref={toast} className="top-44" />

      {board && <Leaderboard board="campaign" art={world ? assetUrl(`/${world.art}`) : null} onClose={() => setBoard(false)} />}

      {picker && (
        <ChapterPicker state={state} now={now} gc={gameContent} current={chapter} onClose={() => setPicker(false)}
          onPick={c => { setPicker(false); switchChapter(c); }} />
      )}

      {chestView && (
        <Modal onClose={() => setChestView(false)} testId="chest-preview">
          <Panel tone="gold" corners title={`Rương chương ${chapter}`} className="px-3 pb-4 text-center">
            <div className="cmp-chest-list">
              {status.chests.map(c => (
                <div key={c.at} className={`cmp-chest-row ${c.claimed ? 'is-claimed' : c.ready ? 'is-ready' : ''}`} data-testid={`chest-row-${c.at}`}>
                  <img src={assetUrl('/ui/chest.webp')} alt="" draggable={false} className="cmp-chest-row-img" />
                  <div className="min-w-0 flex-1 text-left">
                    <div className="text-[13px] font-extrabold">Ải {chapter}-{c.at}</div>
                    <RewardRow reward={c.reward} />
                  </div>
                  <span className="cmp-chest-row-state">{c.claimed ? 'Đã nhận' : c.ready ? 'Chờ nhận' : 'Chưa qua'}</span>
                </div>
              ))}
            </div>
            <Button block className="mt-3" sfx="back" onClick={() => setChestView(false)}>Đóng</Button>
          </Panel>
        </Modal>
      )}
    </ScreenShell>
  );
}

/**
 * Hai dòng dưới khung xem trước ải: thưởng lần đầu còn lại của cả mốc (khi còn từ hai ải chưa qua trong mốc),
 * và rương kế của chương (chờ nhận, qua ải này mở, hay còn bao nhiêu ải). Chạm dòng rương mở danh sách rương.
 */
function NodeLines({ node, pick, onChests }: { node: NodeStatus; pick: number; onChests: () => void }) {
  const left = node.stages.filter(s => !s.cleared);
  const kind = node.kind === 'boss' ? 'Boss chương' : node.kind === 'mini' ? 'Boss nhỏ' : '';
  const next = node.nextChest;
  // Ải đang xem là ải rương chưa qua (kể cả rương sau rương kế, ví dụ xem trước ải 20 khi đang ở ải 9).
  const own = node.chest && node.chest.stage === pick && !node.chest.claimed && !node.chest.ready ? node.chest : null;
  let chestText = '';
  if (next && next.stagesLeft === 0) chestText = `Rương ải ${node.chapter}-${next.at} đang chờ nhận`;
  else if (own) chestText = `Qua ải này mở rương ải ${node.chapter}-${own.at}`;
  else if (next) chestText = `Còn ${next.stagesLeft} ải tới rương ải ${node.chapter}-${next.at}`;
  return (
    <div className="cmp-node-lines">
      {left.length > 1 && (
        <div className="cmp-node-line" data-testid="campaign-node-line">
          <span className="cmp-node-h">Mốc {node.node}{kind ? `, ${kind}` : ''}: cả mốc còn</span>
          <RewardRow reward={node.pendingFirstClear} size={20} />
        </div>
      )}
      {chestText && (
        <button type="button" data-sfx="none" className={`cmp-chest-line ${next?.stagesLeft === 0 ? 'is-ready' : ''}`} onClick={onChests} data-testid="campaign-chest-line">
          <img src={assetUrl('/ui/chest.webp')} alt="" draggable={false} />
          <span>{chestText}</span>
        </button>
      )}
    </div>
  );
}

/** Ải chọn sẵn khi vào chương: ải đang đánh, chương đã qua hết thì boss chương, chương chưa tới thì chưa chọn. */
function defaultPick(s: ChapterStatus): number | null {
  return s.current ?? (s.done ? s.last : null);
}

// Danh sách chương

/** Mọi chương xếp dọc, cuộn được: số chương, tên, tiến độ; chương chưa tới ngày ra mắt mờ đi kèm nhãn "Mở ngày dd/mm". */
function ChapterPicker({ state, now, gc, current, onPick, onClose }: {
  state: PlayerState; now: number; gc: GameContent; current: number; onPick: (c: number) => void; onClose: () => void;
}) {
  const [note, setNote] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // Mở danh sách: kéo chương đang xem vào khung.
  useLayoutEffect(() => {
    list.current?.querySelector<HTMLElement>('.is-current')?.scrollIntoView({ block: 'center' });
  }, []);
  const rows = Array.from({ length: CHAPTER_COUNT }, (_, i) => i + 1);
  return (
    <Modal onClose={onClose} testId="chapter-picker">
      <Panel tone="gold" corners title="Các chương" className="px-2 pb-3 pt-6">
        <div ref={list} className="cmp-ch-list no-scrollbar">
          {rows.map(c => {
            const def = CHAPTERS[c - 1];
            const s = def ? chapterStatus(state, c, gc) : null;
            const g = chapterGate(state, c, now, gc);
            const dated = !!g && g.at !== null;
            const cls = `cmp-ch-row ${c === current ? 'is-current' : ''} ${g ? 'is-locked' : ''} ${dated ? 'is-dated' : ''} ${s?.done ? 'is-done' : ''}`;
            return (
              <button key={c} type="button" data-sfx="none" className={cls} aria-disabled={!!g} data-testid={`chapter-row-${c}`}
                onClick={() => { uiSfx(g ? 'back' : undefined); if (g) setNote(g.text); else onPick(c); }}>
                <span className="cmp-ch-num num">{c}</span>
                <span className="cmp-ch-main">
                  <FitText as="span" min={12} className="cmp-ch-name">{def?.name ?? 'Chương mới'}</FitText>
                  {s && !dated && (
                    <span className="cmp-ch-bar"><span style={{ width: `${(s.clearedInChapter / STAGES_PER_CHAPTER) * 100}%` }} /></span>
                  )}
                </span>
                <span className="cmp-ch-state">
                  {dated
                    ? <span className="cmp-ch-date" data-testid={`chapter-open-${c}`}>Mở ngày <b className="num">{vnDay(g.at!)}</b></span>
                    : g ? <><LockIcon /><span>Chưa mở</span></>
                      : s?.done ? <span className="text-win">Đã qua</span>
                        : <span className="num"><b className="text-cream">{s?.clearedInChapter ?? 0}</b>/{STAGES_PER_CHAPTER}</span>}
                </span>
              </button>
            );
          })}
        </div>
        <div className="cmp-ch-note" data-testid="chapter-picker-note">{note ?? 'Chạm một chương đã mở để tới bản đồ của chương đó'}</div>
        <Button block className="mt-2" sfx="back" onClick={onClose}>Đóng</Button>
      </Panel>
    </Modal>
  );
}
