import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { guildWarRunOf } from '@nxt/core';
import { guildWarSfx } from '../../audio/guildwar';
import { featureBattleUi } from '../components/featureBattle';
import { startMazeBattle } from '../components/maze/battle';
import { floorName, nodeName } from '../components/maze/text';
import { mazeDataFor, mazeFloor } from '@nxt/data';
import { mazeView } from '@nxt/core';
import { DEFAULT_MAX_TIME, teamPower } from '@nxt/sim';
import type { Battle, BattleCommand, BattleInput, BattleLog, UnitSnap } from '@nxt/sim';
import { activeFlag, arenaView, battleGate, bossView, dayKey, defaultContent, dungeonView, eliteView, endlessView, gateView, newlyUnlocked, puzzleView, towerView } from '@nxt/core';
import type { ApplyResult, BattleSummary, Command, EquipId, PlayerState } from '@nxt/core';
import {
  arenaTextOf, bossBattle, bossTextOf, content, dungeonById, dungeonTextOf, eliteStage, eliteStarsOf, eliteStarText, eliteTextOf, gateBattle, gateDifficulty, gateTextOf, MAIN_TOWER, MAX_STAGE,
  endlessFloor, endlessText, modifierText, puzzleById, puzzleData, puzzleInput, puzzleTextOf, puzzleTexts, stageDef, towerFloorOf, towerTextOf
} from '@nxt/data';
import { captionsData } from '@nxt/data';
import type { CaptionMode, EliteStageFull, Reward } from '@nxt/data';
import { gameNow, useGame } from '../store';
import type { BattleOpen, DungeonBattle, TowerBattle } from '../store';
import { isNetError, NEED_NET, NET_FAIL } from '../../net/sync';
import { Button } from '../components/kit';
import { motionOff } from '../components/motion';
import { BattleHud } from '../components/BattleHud';
import type { BattleHudHandle } from '../components/BattleHud';
import { BattleResult } from '../components/BattleResult';
import { lossAdvice } from '../components/lossAdvice';
import type { BattleConfirm, BattleResultProps, EliteStarsInfo } from '../components/BattleResult';
import { acquireApp, getApp, loadBattleBg } from '../../battle/host';
import { battleHeroIds, preloadHeroes } from '../../assets/preload';
import { ensurePetArt } from '../../battle/pet/PetView';
import { BattleView } from '../../battle/BattleView';
import { loadGateArt } from '../../battle/Gate';
import { loadGateDebris } from '../../battle/vfx/gateArt';
import { startPerf } from '../../battle/perf';
import { bossLine, chapterOf, DialoguePlayer, pendingScenes, tutorialEvent } from '../../story';
import type { DialogueResult, Scene } from '../../story';
import { dungeonSfx } from '../../audio/shop';
import { eliteSfx } from '../../audio/elite';
import { WaveHud, waveHudState } from '../components/WaveHud';
import type { WaveHudHandle } from '../components/WaveHud';
import { BossHud, bossHudState } from '../components/BossHud';
import type { BossHudHandle } from '../components/BossHud';
import { ArenaVersus } from '../components/ArenaVersus';
import { t } from '../../i18n';
import { MultiEnd } from '../components/multi/MultiEnd';
import { keepRound, runBoard, score, startNextRound } from '../components/multi/rounds';
import { ShareSheet } from '../components/ShareSheet';
import { TheaterBar } from '../components/TheaterBar';
import { BattleDirector, ClipRecorder, recorderSupport } from '../../battle/director';
import type { ClipFile } from '../../battle/director';
import { audio } from '../../audio';
import { cinemaSfx } from '../../audio/cinema';
import { track } from '../analytics';
import { trackEvent } from '../../net/track';

interface Result { win: boolean; gold: number; log: BattleLog; replay: boolean; reward?: Reward }

/** Cờ dev: camera đạo diễn cả khi không ở Rạp (`?director=1`). */
const DIRECTOR_CAMERA = new URLSearchParams(location.search).get('director') === '1';
/** Quay thêm chừng này mili giây sau khi trận báo xong, để caption cuối trận nằm trọn trong clip. */
const CLIP_TAIL_MS = 1500;
/** Xem Rạp không quay: chờ chừng này mili giây sau khi trận báo xong rồi mới hiện màn kết quả (caption, hiệu ứng điện ảnh). */
const THEATER_TAIL_MS = 2200;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Bậc phó bản d còn đánh được không (mở và còn vé) theo state hiện tại, cho nút Tiếp và Đánh lại ở màn kết quả. */
function dungeonCanFight(d: DungeonBattle, tier: number): boolean {
  const v = dungeonView(useGame.getState().state, d.id, { now: gameNow(), content: defaultContent() });
  return !!v?.tiers[tier - 1]?.canFight;
}

/** Tầng floor của tháp t còn đánh được không (mở, hôm nay mở, đội hợp lệ, đúng tầng kế) cho nút Tiếp và Đánh lại. */
function towerCanFight(t: TowerBattle, floor: number): boolean {
  const v = towerView(useGame.getState().state, { now: gameNow(), content: defaultContent() });
  const track = t.tower === MAIN_TOWER ? v.main : v.factions.find(x => x.id === t.tower);
  return !!track && track.canFight && track.next?.floor === floor;
}

/** Tầng floor của Ải Vô Tận còn đánh được không (đúng tầng kế của mùa đang chạy) cho nút Tiếp và Đánh lại. */
function endlessCanFight(floor: number): boolean {
  const v = endlessView(useGame.getState().state, { now: gameNow(), content: defaultContent() });
  return v.canFight && v.next?.floor === floor;
}

/** Ải Tinh Anh id còn đánh được không (mở và còn vé) cho nút Đánh lại. */
function eliteCanFight(id: string): boolean {
  const v = eliteView(useGame.getState().state, { now: gameNow(), content: defaultContent() });
  return !!v.chapters.flatMap(c => c.stages).find(s => s.id === id)?.canFight;
}

/** Độ khó Giữ Cổng id còn đánh được không (mở, còn vé, có đội) cho nút Đánh lại (mỗi lượt là một start_battle mới, tốn vé). */
function gateCanFight(id: string): boolean {
  const v = gateView(useGame.getState().state, { now: gameNow(), content: defaultContent() });
  return !!v.difficulties.find(d => d.id === id)?.canFight;
}

/** Còn đánh được lượt Săn Boss mới không (mở, còn vé, có đội, boss chưa gục) cho nút Đánh lại (mỗi lượt là một start_battle mới, tốn vé). */
function bossCanFight(): boolean {
  return bossView(useGame.getState().state, { now: gameNow(), content: defaultContent() }).canFight;
}

/** Còn khiêu chiến được không (mở, mùa không cũ, còn vé, có đội) cho nút Khiêu chiến tiếp. */
function arenaCanFight(): boolean {
  return arenaView(useGame.getState().state, { now: gameNow(), content: defaultContent() }).canFight;
}

/** Kết quả nộp lượt Đấu trường (meta như arena_submit) cho màn kết quả (vẽ khung riêng trong BattleResult). */
export interface ArenaSubmit { delta: number; points: number; rank: number; rankUp: boolean; before: number }

/** Kết quả nộp lượt Săn Boss (meta như boss_submit) cho màn kết quả (vẽ khung riêng trong BattleResult). */
export interface BossSubmit {
  damage: number; fightPct: number; total: number; pct: number; best: number; record: boolean; milestones: number; killed: boolean;
}

/** Kết quả thắng Tinh Anh (meta như elite_win) cho màn kết quả: sao lần này, sao lưu trước và sau, tướng rơi mảnh. */
interface EliteWin { stars: number; prev: number; best: number; hero: string; shards: number }

/**
 * Xác nhận kết quả trận: pending chờ submit_battle, ok đã nhận thưởng, rejected là server chạy lại ra kết quả khác,
 * error là lệnh lỗi (net: lỗi mạng, gửi lại được).
 */
interface Confirm { status: 'pending' | 'ok' | 'rejected' | 'error'; message?: string; net?: boolean }

/** Chữ báo khi không nạp được tranh, tướng của trận (mạng chập chờn): màn có Thử lại và Về, không để trắng màn. */
const MOUNT_FAIL_TEXT = 'Không dựng được trận. Kiểm tra mạng rồi thử lại nhé.';

/** Chữ báo khi server chạy lại trận ra kết quả khác với trận đã diễn trên máy. */
const REJECTED_TEXT = 'Kết quả trận không khớp, không nhận thưởng';

/** Tóm tắt trận gửi kèm submit_battle: bên thắng, giây trận, điểm (Giữ Cổng, Săn Boss), số tướng ngã và sát thương để server ghi log. */
function summaryOf(log: BattleLog): BattleSummary {
  return { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) };
}

/**
 * Khung sao cho màn kết quả trận Tinh Anh. Điều kiện tính lại bằng eliteStarsOf từ BattleLog (giây trận, số tướng ta gục, tướng ta
 * đã xếp) như core làm khi thắng; sao lưu và mảnh lấy từ meta của submit_battle (chưa xác nhận thì sao lưu tính từ state). Thua:
 * gợi ý là các luật biến đổi của trận.
 */
function eliteStarsInfo(def: EliteStageFull, log: BattleLog, win: boolean, res: EliteWin | null, saved: number): EliteStarsInfo {
  const heroes = log.units.filter(u => u.side === 0 && !u.spawn).map(u => u.heroId);
  const lit = eliteStarsOf(def.def, { time: log.duration, fallen: battleStats(log).lost, heroes });
  const stars = lit.filter(Boolean).length;
  return {
    conds: def.def.stars.map((c, i) => ({ text: eliteStarText(c), lit: win && !!lit[i] })),
    prev: res?.prev ?? saved,
    best: res?.best ?? Math.max(saved, win ? stars : 0),
    hero: res?.hero || undefined,
    shards: res?.shards ?? 0,
    hints: win ? undefined : def.modifiers.map(m => { const t = modifierText(m); return `Luật trận: ${t.name}. ${t.desc.replace(/\.$/, '')}.`; })
  };
}

/** Câu thứ n (vòng lại) của một danh sách chữ; danh sách rỗng thì không có câu. */
const lineAt = (list: readonly string[], n: number) => (list.length ? list[Math.abs(n) % list.length] : undefined);

/** Tên tháp để hiện ở HUD và màn kết quả. */
function towerName(tower: string): string {
  const text = towerTextOf();
  return tower === MAIN_TOWER ? text.name : text.factions[tower]?.name ?? tower;
}

// Lệnh người chơi gửi vào sim. Sim tự đóng dấu tick và ghi vào BattleLog.inputs.
// Vẫn kiểm tra input là hàm: bản sim cũ không có thì trận chạy tự động như trước, HUD ẩn nút Tự động.
/** Số tướng phe ta đã ngã (không tính đơn vị sinh giữa trận) và tổng sát thương phe ta, cho tóm tắt trận và battle_end của câu đố. */
function battleStats(log: BattleLog): { lost: number; damage: number } {
  const mine = log.units.filter(u => u.side === 0);
  const lost = mine.filter(u => !u.spawn && (log.finalHp[u.uid] ?? 0) <= 0).length;
  const damage = Math.round(mine.reduce((sum, u) => sum + (log.damageDealt[u.uid] ?? 0), 0));
  return { lost, damage };
}

/**
 * Dải đội cho bảng chỉ số màn kết quả: lực chiến hai phe tính từ input của trận (Giữ Cổng cộng mọi sóng), tên và chân dung phe địch
 * theo chế độ. Phe ta lấy tên, chân dung từ hồ sơ (BattleResult tự điền).
 */
function resultTeams(input: BattleInput, foe: { name: string; heroId?: string; level?: number; power?: number }): BattleResultProps['teams'] {
  const right = input.waves?.length ? input.waves.reduce((sum, w) => sum + teamPower(w.units, content), 0) : teamPower(input.right.units, content);
  return { ally: { power: teamPower(input.left.units, content) }, foe: { power: right, ...foe } };
}

/** Gợi ý khi thua ải chiến dịch (lossAdvice.ts): lực chiến hai phe như bảng chỉ số, gợi ý tính từ save hiện tại. */
function campaignAdvice(input: BattleInput) {
  const foes = input.waves?.length ? input.waves.flatMap(w => w.units) : input.right.units;
  const t = resultTeams(input, { name: '' });
  const power = { ours: t?.ally?.power ?? 0, theirs: t?.foe?.power ?? 0 };
  return lossAdvice(useGame.getState().state, defaultContent(), power, foes);
}

function inputOf(b: Battle | undefined): ((c: BattleCommand) => void) | null {
  return b && typeof b.input === 'function' ? (c: BattleCommand) => b.input(c) : null;
}

type ReadyOpen = Extract<BattleOpen, { status: 'ready' }>;

/**
 * Màn trận: mọi chế độ trừ câu đố vào trận bằng start_battle (store.openBattle), chờ phiên rồi mới dựng trận bằng
 * BattleInput của phiên. Mỗi phiên là một lần gắn BattleRun mới (key), nên Đánh lại luôn là phiên mới, còn Xem lại, Rạp, quay
 * clip dựng lại trong cùng lần gắn và không gửi gì.
 */
export function BattleScreen() {
  const puzzle = useGame(s => s.battlePuzzle);
  const open = useGame(s => s.battleOpen);
  if (puzzle) return <BattleRun key="pz" open={null} />;
  if (open?.status === 'ready') return <BattleRun key={open.key} open={open} />;
  return <BattleOpening open={open} />;
}

/** Chờ phiên trận: chữ chờ nhỏ trên nền mực (không trắng màn); lỗi thì báo, lỗi mạng cho Thử lại, luôn có Quay lại màn trước. */
function BattleOpening({ open }: { open: BattleOpen | null }) {
  const battleFrom = useGame(s => s.battleFrom);
  const { go, retryBattleOpen } = useGame.getState();
  const error = open?.status === 'error' ? open.error : open ? null : 'Chưa chọn trận nào';
  const net = error === NEED_NET || error === NET_FAIL;
  return (
    <div className="relative h-full w-full bg-ink" data-testid="battle-opening">
      <div className="absolute inset-0 grid place-items-center px-6 pb-40 text-center">
        {error === null ? (
          <div className="chip animate-pop-in px-4 py-1.5 text-sm text-muted">Đang mở trận</div>
        ) : (
          <div className="well max-w-[300px] px-4 py-3" data-testid="battle-open-error">
            <div className="text-[13px] font-bold text-lose">{error}</div>
            <div className="mt-3 flex justify-center gap-2">
              {net && <Button tone="ngoc" onClick={retryBattleOpen} data-testid="battle-open-retry">Thử lại</Button>}
              <Button onClick={() => go(battleFrom)} data-testid="battle-open-back">Quay lại</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function BattleRun({ open }: { open: ReadyOpen | null }) {
  const battleStage = useGame(s => s.battleStage);
  // Vào trận từ bản đồ chương thì về bản đồ, không thì về nhà (store.startBattle ghi).
  const battleFrom = useGame(s => s.battleFrom);
  // Trận dựng bằng BattleInput của phiên (battleInputFor), hết trận gửi submit_battle; server chạy lại trận rồi chạy logic thắng
  // thua của chế độ. Các trường dưới chỉ để vẽ (nền, HUD, màn kết quả).
  // Trận phó bản tài nguyên: nền của phó bản, không thoại chương.
  const dungeon = useGame(s => s.battleDungeon);
  // Trận tháp. Trận câu đố: puzzleInput (seed của câu, phe ta tự động, không tung tay) để kết quả trùng lần core chạy
  // lại khi puzzle_submit; câu đố không có phiên.
  const tower = useGame(s => s.battleTower);
  const puzzle = useGame(s => s.battlePuzzle);
  // Trận Tinh Anh: luật biến đổi của eliteStage, nền chương, không thoại; thua không mất vé.
  const elite = useGame(s => s.battleElite);
  const eliteDef = elite ? eliteStage(elite) : null;
  // Trận Giữ Cổng: vé trừ lúc mở phiên, sóng và Cổng của gateBattle, nền chương ải gốc, không thoại; thua vẫn có điểm.
  const gate = useGame(s => s.battleGate);
  const gateDef = gate ? gateBattle(gate.difficulty, gate.stage, gate.week) : null;
  // Trận Săn Boss: vé trừ lúc mở phiên, một boss với máu còn lại của ngày (bossBattle), nền riêng của boss, không thoại.
  const boss = useGame(s => s.battleBoss);
  const bossDef = boss ? bossBattle(boss.boss, boss.stage, boss.maxHp, boss.hp) : null;
  // Trận Đấu trường: vé trừ lúc mở phiên, đội của đối thủ đã chốt trong lượt, màn VS trước trận.
  const arena = useGame(s => s.battleArena);
  // Trận Boss Bang: spec guild_boss của phiên, bố cục boss, không thoại, hết trận về màn Bang.
  const guildBoss = open?.spec.mode === 'guild_boss' ? open.spec : null;
  const guildBossName = guildBoss ? content.heroes[guildBoss.boss]?.name ?? guildBoss.boss : '';
  // Trận Mê Cung: spec maze của phiên, không thoại, hết trận về màn Mê Cung; đánh lại khi còn người sống ở ô trận đó.
  const maze = open?.spec.mode === 'maze' ? open.spec : null;
  // Trận Bang chiến: ô của bang đối thủ, không thoại, không đánh lại (mỗi lượt là một lượt mới), về màn Bang chiến.
  const guildWar = open?.session.spec.mode === 'guild_war' ? guildWarRunOf(open.session.spec) : null;
  const gwName = guildWar?.defender.name ?? '';
  // Lượt ba đội: phiên có multi mới là lượt ba đội. Bảng chụp lúc vào trận vì nộp trận cuối xong lượt bị xóa khỏi state.
  const runSpec = open && (open.session.spec.mode === 'arena' || open.session.spec.mode === 'guild_war') && open.session.spec.multi ? open.session.spec : null;
  const board = useMemo(() => (runSpec ? runBoard(useGame.getState().state) : null), []);
  const round = runSpec?.round ?? 0;
  const [rounds, setRounds] = useState<{ results: boolean[]; decided: boolean; until: number; before: number; after: number } | null>(null);
  const [detail, setDetail] = useState(false);
  const roundTitle = board ? t('multi.round', { n: round + 1 }) : '';
  const roundScore = board ? t('multi.score', score(board.results)) : '';
  // Trận của features/ (components/featureBattle.ts): tên, màn quay về, lời kết quả do tính năng khai.
  const own = open ? featureBattleUi(open.spec.mode) : undefined;
  const ownFoe = own && open ? own.foeName(open.session) : '';
  // Ải Vô Tận: tầng của mùa trong spec, không thoại, thua không mất gì, hết trận về màn Ải Vô Tận.
  const endless = open?.spec.mode === 'endless' ? open.spec : null;
  const endlessDef = endless ? endlessFloor(endless.season, endless.floor) : null;
  const mazeKind = useMemo(() => {
    if (!maze) return null;
    const m = useGame.getState().state.maze;
    return m ? mazeFloor(m.seed, Number(maze.node.split('-')[0]) || 0, mazeDataFor(m.season)).nodes.find(n => n.id === maze.node)?.kind ?? null : null;
  }, [maze?.node]);
  const mazeTitle = mazeKind ? nodeName(mazeKind) : 'Mê Cung';
  const mazeFloorName = maze ? floorName(Number(maze.node.split('-')[0]) || 0, useGame.getState().state.maze?.season) : '';
  const puzzleDef = puzzle ? puzzleById[puzzle.id] : undefined;
  const towerDef = tower ? towerFloorOf(tower.tower, tower.floor) : null;
  const speed = useGame(s => s.state.settings.speed);
  const auto = useGame(s => s.state.settings.auto);
  // Khóa tốc độ và Bỏ qua (battleGate). beaten là trận này đã thắng một lần, theo chế độ: ải chiến dịch đã qua, bậc phó
  // bản tới topTier, ải Tinh Anh có sao, tầng tháp đã qua, câu đố hôm nay đã giải, độ khó Giữ Cổng đã dọn hết sóng, Săn Boss đã
  // nộp lượt hôm nay; Đấu trường mỗi trận một đối thủ mới nên không tính. Tốc độ lưu cao hơn mức mở thì chạy ở mức mở, không ghi đè.
  const beaten = useGame(s => {
    const st = s.state;
    if (dungeon) return dungeon.tier <= (st.dungeons[dungeon.id]?.topTier ?? 0);
    if (tower) return tower.floor <= (tower.tower === MAIN_TOWER ? st.tower.floor : st.tower.factionFloors[tower.tower] ?? 0);
    if (puzzle) return puzzleView(st, { now: gameNow(), content: defaultContent() }).solved;
    if (elite) return (st.campaign.eliteStars[elite] ?? 0) > 0;
    if (gate) return !!gateDef && (st.gate.bestWaves[gate.difficulty] ?? 0) >= gateDef.waves.length;
    if (boss) return st.boss.fights > 0 && st.boss.day === dayKey(gameNow(), defaultContent().economy.daily);
    if (arena) return false;
    if (guildBoss) return false;
    if (maze) return false;
    if (guildWar || own) return false;
    if (endless) return st.endless?.season === endless.season && endless.floor <= st.endless.floor;
    return battleStage <= st.campaign.cleared;
  });
  const maxSpeed = useGame(s => battleGate(s.state, defaultContent(), beaten).max);
  const gateSkip = useGame(s => battleGate(s.state, defaultContent(), beaten).skip);
  const runSpeed = Math.min(speed, maxSpeed) as 1 | 2 | 3;
  // Cho lần dựng trận (Promise trong effect) đọc mức đang chạy mới nhất.
  const runSpeedNow = useRef(runSpeed);
  runSpeedNow.current = runSpeed;
  const { dispatch, dispatchAsync, showReward, go, startBattle, startDungeon, startTower, openTower, openFormation, setTowerFx, openElite, startElite, openGate, startGate, openBoss, startBoss, openArena, startArena } = useGame.getState();
  const setSpeed = (s: 1 | 2 | 3) => { dispatch({ kind: 'set_speed', speed: s }); };
  const setAuto = (on: boolean) => { dispatch({ kind: 'set_auto', auto: on }); };
  // Thưởng đã xác nhận, giữ lại để hiện popup sau thoại cuối trận.
  const pendingReward = useRef<Reward | null>(null);
  // Tính năng vừa mở khóa nhờ lần qua ải này (unlocks.json), hiện ở màn kết quả.
  const unlocked = useRef<string[]>([]);
  // Trang bị rơi từ phó bản đi kèm popup thưởng.
  const pendingEquips = useRef<EquipId[]>([]);
  // Ghi chú màn kết quả: lỗi quay clip, lỗi mở lượt mới khi Đánh lại (hết vé).
  const dungeonError = useRef('');
  // dungeonError là ref nên đặt lỗi ngoài lúc dựng kết quả (Đánh lại ở Giữ Cổng, Đấu trường, Săn Boss) phải vẽ lại để ghi chú hiện.
  const [, showError] = useReducer((n: number) => n + 1, 0);
  // Meta của submit_battle theo chế độ cho khung riêng ở màn kết quả (sao Tinh Anh, điểm Cổng, điểm Đấu trường, sát thương boss).
  const eliteResult = useRef<EliteWin | null>(null);
  // Sao lưu của ải lúc hết trận (trước khi nộp), để màn kết quả báo kỷ lục mới.
  const eliteSaved = useRef(0);
  const gateScore = useRef<{ score: number; best: number; record: boolean; waves: number; tier: number } | null>(null);
  const arenaResult = useRef<ArenaSubmit | null>(null);
  const bossResult = useRef<BossSubmit | null>(null);
  // Boss Bang: sát thương lượt này (meta damage của submit_battle), hiện ở ghi chú màn kết quả.
  const guildBossDamage = useRef<number | null>(null);
  const guildWarResult = useRef<{ stars: number; gained: number } | null>(null);
  const ownMeta = useRef<Readonly<Record<string, unknown>>>({});

  // Nộp trận: submit_battle gửi lệnh tung tay và tóm tắt, server chạy lại trận. Màn kết quả hiện ngay với "Đang xác
  // nhận"; popup thưởng, tutorial và vé cuối chương chỉ chạy khi có kết quả xác nhận và thoại cuối trận (nếu có) đã xong.
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const submitCmd = useRef<Command | null>(null);
  const confirmed = useRef<Reward | null>(null);
  // Thoại cuối trận xong chưa (null là chưa); chapter là chương vừa đọc hết cảnh kết, chờ xác nhận rồi mới nhận vé.
  const outroOver = useRef<{ chapter?: number } | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const sendSubmit = (cmd: Command) => {
    submitCmd.current = cmd;
    setConfirm({ status: 'pending' });
    const before = useGame.getState().state;
    void dispatchAsync(cmd).then(r => {
      if (alive.current) { settle(r, before); return; }
      // Đã rời màn trận khi còn chờ: thưởng vẫn vào state, popup hiện ở màn đang đứng (trừ khi đã vào trận khác).
      if (r.ok && r.result.meta?.['rejected'] !== true && useGame.getState().screen !== 'battle') showReward(r.result.reward, r.result.equips ?? []);
    });
  };
  const resend = () => { if (submitCmd.current) sendSubmit(submitCmd.current); };
  /** Kết quả submit_battle: đọc meta theo chế độ như các lệnh nộp cũ, cập nhật màn kết quả rồi thả popup thưởng. */
  const settle = (r: ApplyResult, before: PlayerState) => {
    if (!r.ok) {
      const net = isNetError(r);
      setConfirm({ status: 'error', net, message: net ? r.error : `Không nhận được kết quả: ${r.error}` });
      return;
    }
    const m = r.result.meta ?? {};
    if (m['rejected'] === true) { setConfirm({ status: 'rejected', message: REJECTED_TEXT }); return; }
    const res = lastResult.current;
    if (board && r.result.rounds) {
      setRounds({ results: r.result.rounds, decided: m['decided'] === true, until: Number(m['until'] ?? 0), before: before.arena.rank ?? 0, after: r.state.arena.rank ?? 0 });
      if (m['decided'] !== true) { setConfirm({ status: 'ok' }); return; }
    }
    const win = res?.win ?? m['win'] === true;
    const reward = r.result.reward;
    if (gate) {
      gateScore.current = {
        score: Number(m['score'] ?? 0), best: Number(m['best'] ?? 0), record: m['record'] === true, waves: Number(m['waves'] ?? 0), tier: Number(m['tier'] ?? 0)
      };
    } else if (arena) {
      arenaResult.current = {
        delta: Number(m['delta'] ?? 0), points: Number(m['points'] ?? 0), rank: Number(m['rank'] ?? 0), rankUp: m['rankUp'] === true, before: before.arena.points
      };
    } else if (boss) {
      bossResult.current = {
        damage: Number(m['damage'] ?? 0), fightPct: Number(m['fightPct'] ?? 0), total: Number(m['total'] ?? 0), pct: Number(m['pct'] ?? 0),
        best: Number(m['best'] ?? 0), record: m['record'] === true, milestones: Number(m['milestones'] ?? 0), killed: m['killed'] === true
      };
    } else if (guildBoss) {
      guildBossDamage.current = typeof m['damage'] === 'number' ? m['damage'] : null;
    } else if (own) {
      ownMeta.current = m;
      own.onSettled?.(open!.session, m);
    } else if (guildWar) {
      const stars = Number(m['stars'] ?? 0);
      guildWarResult.current = { stars, gained: Number(m['gained'] ?? 0) };
      if (stars > 0) guildWarSfx.stars(stars);
    } else if (elite) {
      eliteResult.current = win ? {
        stars: Number(m['stars'] ?? 0), prev: eliteSaved.current, best: Number(m['best'] ?? 0), hero: String(m['hero'] ?? ''), shards: Number(m['shards'] ?? 0)
      } : null;
    } else if (tower) {
      if (win) setTowerFx({ tower: tower.tower, floor: tower.floor, milestone: m['milestone'] === true });
    } else if (dungeon) {
      pendingEquips.current = r.result.equips ?? [];
    } else {
      unlocked.current = newlyUnlocked(before.campaign.cleared, r.state.campaign.cleared, defaultContent()).map(f => f.name);
    }
    const gold = reward.find(x => x.item === 'vang')?.qty ?? 0;
    // res có thể chưa lên màn (Rạp, quay clip chờ đuôi): ghi thẳng vào để lúc hiện đã có thưởng.
    if (res) { res.reward = reward; res.gold = gold; }
    lastGold.current = gold;
    setResult(p => (p && !p.replay ? { ...p, reward, gold } : p));
    confirmed.current = reward;
    setConfirm({ status: 'ok' });
    release();
  };
  /** Đủ xác nhận và thoại cuối trận: nhận vé cuối chương (nếu đọc hết cảnh kết) rồi hiện popup thưởng. */
  const release = () => {
    const reward = confirmed.current;
    const over = outroOver.current;
    if (!reward || !over) return;
    confirmed.current = null;
    outroOver.current = null;
    let all = reward;
    // Xem xong cảnh kết chương (đọc hết hay bỏ qua) thì nhận meme ticket qua core (mỗi chương một lần, core tự chặn lần hai).
    if (over.chapter !== undefined) {
      const t = dispatch({ kind: 'claim_chapter_end', chapter: over.chapter });
      if (t.ok) all = [...all, ...t.result.reward];
    }
    afterResult(all);
  };
  /** Nộp cách xếp câu đố (thắng hay thua): core chạy lại sim; thưởng chỉ có ở lần giải đầu trong ngày. */
  const submitPuzzle = (): Reward => {
    if (!puzzle) return [];
    const r = dispatch({ kind: 'puzzle_submit', puzzle: puzzle.id, placement: puzzle.placement });
    if (!r.ok) { dungeonError.current = r.error; return []; }
    dungeonError.current = '';
    pendingReward.current = r.result.reward;
    return r.result.reward;
  };
  // Xem lại: dựng lại BattleView với cùng input. Sim tất định nên trận diễn y hệt, và không gửi gì.
  const [run, setRun] = useState(0);
  const replaying = useRef(false);
  const lastGold = useRef(0);
  // Bản xem lại mang theo lệnh đã ghi (BattleLog.inputs) để trận tung tay diễn lại đúng như cũ.
  const replayInput = useRef<BattleInput | null>(null);
  const stage = stageDef(battleStage);
  // Trận của phiên: seed do bên mở phiên cấp (server khi có backend), dựng bằng battleInputFor nên khớp trận server chạy lại.
  // Client chạy chính sim đó từng bước để trình diễn hỗn chiến. Mỗi phiên một lần gắn nên input không đổi.
  const input: BattleInput = useMemo(() => {
    if (open) return open.input;
    if (puzzle && puzzleDef) return puzzleInput(puzzleDef, puzzle.placement);
    return { seed: 0, left: { units: [] }, right: { units: [] } };
  }, []);
  const bg = own?.bg ? own.bg : guildBoss ? bossBattle(guildBoss.boss, 1, 1, 1)?.bg ?? stage.chapter.bg : dungeon ? dungeonById[dungeon.id]?.bg : tower ? towerDef?.bg : puzzle ? puzzleData.bg : eliteDef ? eliteDef.bg : gateDef ? gateDef.bg : bossDef ? bossDef.bg : endlessDef ? endlessDef.bg : stage.chapter.bg;
  const dungeonName = dungeon ? dungeonTextOf(dungeon.id).name : tower ? towerName(tower.tower) : puzzle ? puzzleTextOf(puzzle.id).title
    : eliteDef ? eliteTextOf().chapters[String(eliteDef.chapter)]?.name ?? eliteTextOf().name
    : gate ? gateTextOf().name : bossDef ? bossDef.hero.name : '';
  /** Trận không phải chiến dịch: không thoại chương, không tutorial. */
  const special = !!(dungeon || tower || puzzle || elite || gate || boss || arena || guildBoss || maze || guildWar || endless || own);

  const host = useRef<HTMLDivElement>(null);
  const perfBox = useRef<HTMLDivElement>(null);
  const hud = useRef<BattleHudHandle>(null);
  const waveHud = useRef<WaveHudHandle>(null);
  const bossHud = useRef<BossHudHandle>(null);
  const view = useRef<BattleView | null>(null);
  const [snaps, setSnaps] = useState<UnitSnap[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [ctl, setCtl] = useState({ can: false, replay: false });
  // Dựng trận lỗi (nạp nền, rig tướng, app Pixi hỏng): báo lỗi kèm Thử lại (dựng lại lần nữa) và Về.
  const [mountError, setMountError] = useState(false);
  // Rạp chiếu và clip: lần dựng trận kế (xem lại) có Rạp, có quay không; Director và bộ quay của lần dựng hiện tại.
  const cinemaNext = useRef({ theater: false, record: false });
  const director = useRef<BattleDirector | null>(null);
  const recorder = useRef<ClipRecorder | null>(null);
  const [theater, setTheater] = useState(false);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<{ file: ClipFile; caption: string | null } | null>(null);
  const clipExported = useRef(false);
  const canClip = useMemo(() => recorderSupport().ok, []);
  const battleMode: CaptionMode = tower ? 'tower' : puzzle ? 'puzzle' : elite ? 'elite' : gate ? 'gate' : boss || guildBoss ? 'boss' : arena ? 'arena' : dungeon ? 'dungeon' : 'campaign';

  // Thoại chương: cảnh trước trận chiếu xong mới dựng trận; cảnh sau trận chiếu trước màn kết quả.
  // Cảnh nào đã xem (state.story.seen) thì không chiếu lại, nên đánh lại ải chỉ còn trận.
  // Trận phó bản không có thoại chương.
  const runKey = open ? `b${open.key}` : 'pz';
  const intro = useMemo(() => (special ? [] : pendingScenes(stage.label, 'before', useGame.getState().state.story.seen)), [runKey]);
  const [introDone, setIntroDone] = useState<string | null>(null);
  // Đấu trường: màn VS chiếu xong mới dựng trận (xem lại thì không chiếu lại vì runKey giữ nguyên).
  const [versusDone, setVersusDone] = useState<string | null>(null);
  const ready = (intro.length === 0 || introDone === runKey) && (!arena || versusDone === runKey);
  const [outro, setOutro] = useState<Scene[] | null>(null);
  const markSeen = (scenes: Scene[]) => { for (const sc of scenes) dispatch({ kind: 'mark_seen', id: sc.id }); };
  const endIntro = useCallback(() => { markSeen(intro); setIntroDone(runKey); }, [intro, runKey]);
  const endOutro = useCallback((r: DialogueResult) => {
    const scenes = outro ?? [];
    markSeen(scenes);
    // Vé cuối chương nhận ở release, sau khi trận đã được xác nhận (ải qua thì chương mới tính là xong).
    const end = scenes.find(sc => sc.ticket);
    outroOver.current = r.ticket && end ? { chapter: chapterOf(end) } : {};
    setOutro(null);
    release();
  }, [outro]);
  const lastResult = useRef<Result | null>(null);
  // Popup thưởng chờ màn mở của BattleResult chạy xong (onIntroDone) để không che tranh MVP. Thưởng đã cộng vào state từ
  // trước, popup chỉ hiển thị nên giữ lại không đổi số liệu. Trận mới hoặc rời màn khi còn giữ thì vẫn trả popup.
  const resultIntroDone = useRef(false);
  const heldReward = useRef<{ reward: Reward; equips: EquipId[] } | null>(null);
  const releaseReward = () => {
    const h = heldReward.current;
    heldReward.current = null;
    if (h) useGame.getState().showReward(h.reward, h.equips);
  };
  const onResultIntro = useCallback(() => { resultIntroDone.current = true; releaseReward(); }, []);
  /** Hiện popup thưởng (sau màn mở kết quả) và báo tutorial sau khi thoại cuối trận (nếu có) đã xong. */
  const afterResult = (reward: Reward) => {
    pendingReward.current = null;
    const equips = pendingEquips.current;
    pendingEquips.current = [];
    if (resultIntroDone.current) showReward(reward, equips);
    else {
      const h = heldReward.current;
      heldReward.current = { reward: [...(h?.reward ?? []), ...reward], equips: [...(h?.equips ?? []), ...equips] };
    }
    const res = lastResult.current;
    // Tutorial chỉ chờ trận chiến dịch.
    if (res && !special) tutorialEvent({ kind: 'battle', stage: stage.label, win: res.win });
  };

  useEffect(() => {
    let cancelled = false;
    let perf: { stop: () => void } | null = null;
    let unsync: (() => void) | null = null;
    setResult(null); setSnaps(null); setMountError(false);
    resultIntroDone.current = false;
    if (!ready) return;
    // Giữ app chung suốt trận để ticker chạy (host.ts acquireApp), nhả khi rời.
    const release = acquireApp();
    // Nền chương (hoặc nền phó bản) nạp cùng app trước khi dựng trận để không chớp nền vẽ bằng code.
    // Giữ Cổng: ảnh Cổng 3 trạng thái, gate.json và mảnh vỡ của GateFx nạp cùng nền để Cổng có ngay khung đầu.
    // Rig tướng nạp lười: chỉ các tướng của trận này, cùng lúc với nền.
    const battleInput = replaying.current && replayInput.current ? replayInput.current : input;
    const heroIds = battleHeroIds(battleInput);
    // Art Linh Thú hai phe nạp cùng rig tướng (BattleView tự nạp nếu thiếu, nhưng nạp trước thì không lộ hình tạm).
    const petIds = [battleInput.left.pet?.petId, battleInput.right.pet?.petId].filter((id): id is string => !!id);
    Promise.all([getApp(), loadBattleBg(bg), gate ? loadGateArt() : null, gate ? loadGateDebris() : null, preloadHeroes(heroIds), petIds.length ? ensurePetArt(petIds).catch(() => undefined) : null]).then(([app]) => {
      if (cancelled || !host.current) return;
      host.current.appendChild(app.canvas);
      app.resizeTo = host.current;
      app.resize();
      const replay = replaying.current;
      const cin = replay ? cinemaNext.current : { theater: false, record: false };
      cinemaNext.current = { theater: false, record: false };
      const runInput = replay && replayInput.current ? replayInput.current : input;
      // Giảm chuyển động: Rạp đứng camera (khung, phụ đề vẫn có); quay clip thì vẫn lia để clip đủ hấp dẫn.
      const dir = new BattleDirector({
        theater: cin.theater, camera: DIRECTOR_CAMERA, caption: { mode: battleMode }, seed: runInput.seed, still: motionOff() && !cin.record
      });
      director.current = dir;
      setTheater(cin.theater);
      const v = new BattleView(app, runInput, content, {
        bg,
        // Bản xem lại (kể cả trận tự động không mang inputs) không dập chữ Khai Chiến.
        replay,
        // Nhạc theo chương ở trận chiến dịch (chương 11 tới 15 nhạc Tất Niên).
        ...(runInput.mode === 'campaign' && stage.chapter.music ? { music: stage.chapter.music } : {}),
        director: dir,
        // Tinh Anh: bảng luật đầu trận (luật trên sân vẫn vẽ ở mọi chế độ có modifiers).
        rules: !!elite,
        // Giữ Cổng: bố cục defense (vẽ).
        ...(gate ? { mode: 'defense' as const } : {}),
        // Săn Boss: bố cục boss (vẽ).
        ...(boss || (guildBoss && input.mode === 'boss') ? { mode: 'boss' as const } : {}),
        onEnd: log => {
          const win = log.winner === 0;
          const res: Result = { win, gold: lastGold.current, log, replay, reward: lastResult.current?.reward };
          if (!replay && puzzle) {
            // Câu đố: luôn nộp (đếm lần thử), core chạy lại sim theo cách xếp và tự xét thắng.
            // puzzle_submit tự đếm trận cho nhiệm vụ (battle_end) bằng số của sim nó chạy lại, nên không gửi battle_end riêng.
            const reward = submitPuzzle();
            replayInput.current = log.inputs?.length ? { ...input, inputs: log.inputs } : input;
            res.reward = reward;
            res.gold = reward.find(x => x.item === 'vang')?.qty ?? 0;
            lastGold.current = res.gold;
            lastResult.current = res;
            afterResult(pendingReward.current ?? []);
          } else if (!replay && open) {
            // Mọi chế độ khác: nộp phiên (thắng hay thua), server chạy lại trận và chạy logic của chế độ (thưởng, vé, điểm, sao,
            // battle_end). Thoại cuối trận chiến dịch chạy ngay theo bên thắng của trận, popup thưởng chờ xác nhận.
            if (elite) eliteSaved.current = useGame.getState().state.campaign.eliteStars[elite] ?? 0;
            replayInput.current = log.inputs?.length ? { ...input, inputs: log.inputs } : input;
            if (board) keepRound(board.id, round, log, input.left.units);
            res.gold = 0;
            lastResult.current = res;
            const after = special ? [] : pendingScenes(stage.label, win ? 'after' : 'lose', useGame.getState().state.story.seen);
            if (after.length > 0) setOutro(after);
            else outroOver.current = {};
            const localMeta = own?.local?.(open.session, log);
            if (localMeta) { ownMeta.current = localMeta; setConfirm({ status: 'ok' }); }
            else sendSubmit({ kind: 'submit_battle', battleId: open.session.id, inputs: log.inputs ?? [], summary: summaryOf(log) });
          }
          // Đang quay (chỉ khi xem lại): quay thêm đoạn đuôi cho caption, đóng file, mở bảng chia sẻ rồi mới hiện kết quả.
          const rec = recorder.current;
          if (rec) {
            recorder.current = null;
            void finishClip(rec, dir).then(() => { if (!cancelled) setResult(res); });
          } else if (dir.theaterOn) {
            // Rạp (xem, không quay): màn kết quả che caption cuối trận và Tuyệt đối điện ảnh, nên chờ thêm cho kịp đọc.
            void sleep(THEATER_TAIL_MS).then(() => { if (!cancelled) setResult(res); });
          } else setResult(res);
        }
      });
      const send = inputOf(v.battle);
      // Người chơi đã tắt tự động từ trận trước thì báo sim ngay đầu trận. Bản xem lại thì để lệnh đã ghi tự chạy.
      // Câu đố luôn tự động (không tung tay) để trận trùng lần core chạy lại.
      if (send && !replay && !puzzle && !own?.autoOnly && !useGame.getState().state.settings.auto) send({ kind: 'auto', on: false });
      setCtl({ can: !!send && !puzzle && !own?.autoOnly, replay });
      // Quay clip và xem Rạp chạy x1 cho kịp đọc phụ đề, xem cảnh; ra Rạp thì về tốc độ đang chọn (exitTheater).
      v.setSpeed(cin.record || cin.theater ? 1 : runSpeedNow.current);
      view.current = v;
      if (cin.record) {
        cinemaSfx.recStart();
        const rec = new ClipRecorder({
          app, frame: () => dir.frameRect(), audio: audio.captureStream(), watermark: captionsData.watermark,
          name: `nano-xep-tran-${battleMode}-${runInput.seed}`
        });
        recorder.current = rec;
        rec.start();
        setRecording(true);
        track('clip_record', { mode: battleMode });
      }
      if (elite && !replay) eliteSfx.rule();
      if (import.meta.env.DEV) (window as unknown as { __battle?: BattleView }).__battle = v;
      // HUD đọc trạng thái sim sau mỗi bước của BattleView (ticker chạy theo thứ tự thêm vào).
      const maxTime = input.maxTime ?? DEFAULT_MAX_TIME;
      const sync = () => {
        hud.current?.sync(v.battle.units, Math.max(0, Math.ceil(maxTime - v.battle.time)), v.battle.time > 0 && !v.battle.done, v.battle.time);
        if (gate) waveHud.current?.sync(waveHudState(v.battle));
        if (boss && bossDef) bossHud.current?.sync(bossHudState(v.battle, bossDef));
      };
      app.ticker.add(sync);
      unsync = () => app.ticker.remove(sync);
      perf = startPerf(app, perfBox.current);
      setSnaps(v.battle.snaps);
      void v.run();
    }).catch(e => {
      if (cancelled) return;
      if (import.meta.env.DEV) console.warn('[battle] dựng trận lỗi:', e);
      setMountError(true);
    });
    return () => {
      cancelled = true;
      releaseReward();
      recorder.current?.cancel(); recorder.current = null;
      director.current = null;
      setRecording(false);
      unsync?.();
      perf?.stop();
      view.current?.destroy();
      view.current = null;
      release();
      getApp().then(app => { if (app.canvas.parentElement) app.canvas.remove(); });
    };
  }, [input, run, ready]);

  useEffect(() => { if (!recorder.current && !director.current?.theaterOn) view.current?.setSpeed(runSpeed); }, [runSpeed]);

  /** Quay xong: chờ đoạn đuôi, đóng file, mở bảng chia sẻ. Lỗi thì ghi chú ở màn kết quả. */
  const finishClip = async (rec: ClipRecorder, dir: BattleDirector) => {
    await sleep(CLIP_TAIL_MS);
    setRecording(false);
    try {
      const file = await rec.stop();
      cinemaSfx.recDone();
      clipExported.current = false;
      setClip({ file, caption: dir.caption });
    } catch (e) {
      dungeonError.current = `Không quay được clip: ${e instanceof Error ? e.message : String(e)}`;
    }
  };
  /** Rạp giữa trận (nút ở HUD): ẩn HUD, bật camera đạo diễn và phụ đề; đang chơi tay thì bật lại tự động. */
  const enterTheater = useCallback(() => {
    if (!director.current) return;
    director.current.setTheater(true);
    setTheater(true);
    view.current?.setSpeed(1);
    cinemaSfx.enter();
    track('theater_enter', { mode: battleMode, live: true });
    if (!own?.autoOnly && !useGame.getState().state.settings.auto && !replaying.current) { setAuto(true); inputOf(view.current?.battle)?.({ kind: 'auto', on: true }); }
  }, [battleMode, own?.autoOnly]);
  const exitTheater = () => {
    director.current?.setTheater(false);
    setTheater(false);
    if (!recorder.current) view.current?.setSpeed(runSpeedNow.current);
    cinemaSfx.exit();
  };
  const cancelClip = () => { recorder.current?.cancel(); recorder.current = null; setRecording(false); view.current?.setSpeed(runSpeedNow.current); };
  /** Xem lại ở Rạp, có quay hay không. */
  const replayCinema = (record: boolean) => {
    cinemaNext.current = { theater: true, record };
    if (!record) track('theater_enter', { mode: battleMode, live: false });
    replaying.current = true; setClip(null); setRun(r => r + 1);
  };
  const cinema = { onTheater: () => replayCinema(false), onClip: canClip ? () => replayCinema(true) : undefined };
  const onClipDone = (how: 'share' | 'download') => {
    // Thành tựu "clip đã xuất" đếm mỗi clip một lần dù lưu rồi chia sẻ.
    if (!clipExported.current) { clipExported.current = true; dispatch({ kind: 'client_event', event: 'clip_exported' }); }
    track(how === 'share' ? 'clip_share' : 'clip_saved', { mode: battleMode });
    cinemaSfx.shared();
  };

  const onSkip = useCallback(() => {
    if (!view.current || view.current.battle.time <= 0) return;
    // Ghép: số liệu bỏ qua trận (chế độ, giây đã xem).
    trackEvent('battle_skip', [useGame.getState().battleOpen?.spec.mode ?? 'puzzle'], [Math.round(view.current.battle.time)]);
    view.current.skip();
  }, []);
  // Bảng tạm dừng của HUD: dừng hẳn trận (ticker Pixi, timeline gốc và ticker GSAP, xem BattleView.setPaused), đóng thì
  // chạy tiếp. Bỏ qua trong bảng: HUD gọi onPause(false) trước rồi mới onSkip, BattleView.skip cũng tự thả dừng cho chắc.
  const onPause = useCallback((on: boolean) => { view.current?.setPaused(on); }, []);
  // Rung màn nhẹ từ HUD (Liên trảm x3) và BossHud (đổi pha) qua camera của BattleView.
  const onShake = useCallback((t: number) => { view.current?.shake(t); }, []);
  const control = useMemo(() => (ctl.can && !ctl.replay ? {
    auto,
    onAuto: (on: boolean) => { setAuto(on); inputOf(view.current?.battle)?.({ kind: 'auto', on }); },
    onUlt: (uid: string) => { inputOf(view.current?.battle)?.({ kind: 'ult', uid }); }
  } : undefined), [ctl, auto]);
  // Xem lại (cả Xem Rạp) luôn bỏ qua được.
  const speedProps = { speed: runSpeed, maxSpeed, canSkip: ctl.replay || gateSkip || !!own?.canSkip, onSpeed: setSpeed, onPause, onShake };
  const replay = () => { replaying.current = true; setDetail(false); setRun(r => r + 1); };
  // Đánh lại, Tiếp: luôn là phiên mới (start_battle, seed mới); màn trận gắn lại từ đầu khi phiên mở xong.
  const fresh = (stageN: number) => startBattle(stageN);
  // Đánh lại ải chiến dịch có tướng mượn: gửi lại đúng lượt mượn (core không trừ lượt nữa trong ngày); ải đã qua thì vào như thường.
  const retryCampaign = (stageN: number) => {
    const spec = useGame.getState().battleOpen?.spec;
    const borrow = spec?.mode === 'campaign' && spec.stage === stageN && stageN === useGame.getState().state.campaign.cleared + 1 ? spec.borrow : undefined;
    startBattle(stageN, borrow);
  };
  // Phó bản: đánh bậc tier (cùng bậc hoặc bậc kế).
  const freshDungeon = (d: DungeonBattle, tier: number) => { dungeonSfx.enter(); startDungeon(d.id, tier); };
  const dungeonTiers = dungeon ? dungeonById[dungeon.id]?.tiers.length ?? 0 : 0;
  // Giữ Cổng: đánh lại là một lượt mới (trừ vé lúc mở phiên); lỗi thì ghi vào ghi chú màn kết quả.
  const freshGate = (id: string) => {
    const err = startGate(id);
    if (err) { dungeonError.current = err; showError(); return; }
    // Popup thưởng của lượt trước (nếu còn mở) không được đè lên trận mới.
    useGame.getState().clearReward();
  };
  // Đấu trường: khiêu chiến tiếp là đối thủ cùng ô của bộ mới (nộp lượt đã làm mới bộ đối thủ), tốn vé.
  const freshArena = (slot: number) => {
    const err = startArena(slot);
    if (err) { dungeonError.current = err; showError(); return; }
    useGame.getState().clearReward();
  };
  // Săn Boss: đánh lại là một lượt mới (trừ vé, máu còn lại của ngày); lỗi thì ghi vào ghi chú màn kết quả.
  const freshBoss = () => {
    const err = startBoss();
    if (err) { dungeonError.current = err; showError(); return; }
    useGame.getState().clearReward();
  };
  // Mê Cung: đánh lại cùng ô (còn người sống, ô trận vẫn chờ).
  const mazeCanFight = (node: string) => {
    const v = mazeView(useGame.getState().state, gameNow(), defaultContent());
    return v.status === 'fight' && v.fight === node;
  };
  const freshEndless = (floor: number) => {
    const s = useGame.getState();
    const err = s.startEndless(endlessView(s.state, { now: gameNow(), content: defaultContent() }).season, floor);
    if (err) { dungeonError.current = err; showError(); }
  };
  const freshMaze = (node: string) => {
    const err = startMazeBattle(node);
    if (err) { dungeonError.current = err; showError(); }
  };
  // Tinh Anh: đánh lại cùng ải.
  const freshElite = () => { if (elite) startElite(elite); };
  // Tháp: đánh tầng floor (tầng kế hoặc đánh lại tầng vừa thua).
  const freshTower = (t: TowerBattle, floor: number) => startTower(t.tower, floor);
  // Đánh lại sau khi kết quả bị từ chối hoặc lỗi: cùng trận, phiên mới; chế độ tốn vé chỉ khi còn đánh được.
  const refight: (() => void) | undefined = !result || puzzle ? undefined
    : dungeon ? (dungeonCanFight(dungeon, dungeon.tier) ? () => freshDungeon(dungeon, dungeon.tier) : undefined)
    : tower ? (towerCanFight(tower, tower.floor) ? () => freshTower(tower, tower.floor) : undefined)
    : elite ? (eliteCanFight(elite) ? freshElite : undefined)
    : gate ? (gateCanFight(gate.difficulty) ? () => freshGate(gate.difficulty) : undefined)
    : boss ? (bossCanFight() ? freshBoss : undefined)
    : arena ? (arenaCanFight() ? () => freshArena(arena.slot) : undefined)
    : guildBoss ? undefined
    : maze ? (mazeCanFight(maze.node) ? () => freshMaze(maze.node) : undefined)
    : guildWar ? undefined
    : own ? own.retry?.(open!.session)
    : endless ? (endlessCanFight(endless.floor) ? () => freshEndless(endless.floor) : undefined)
    : () => fresh(battleStage);
  // Khung xác nhận cho màn kết quả: không hiện ở bản xem lại và khi đã xác nhận xong.
  const confirmBox: BattleConfirm | undefined = !result || result.replay || !confirm || confirm.status === 'ok' ? undefined
    : confirm.status === 'pending' ? { status: 'pending' }
    : { status: confirm.status, message: confirm.message, onResend: confirm.status === 'error' && confirm.net ? resend : undefined, onRefight: refight };
  // Trận đã được xác nhận (hoặc câu đố, xem lại): mới cho sang ải sau.
  const settled = !open || confirm?.status === 'ok';

  return (
    <div className="relative h-full w-full bg-ink">
      <div ref={host} className="absolute inset-0" data-testid="battle-canvas" />

      {/* Rạp: ẩn mọi HUD (DOM), canvas vẫn chạy; display contents giữ nguyên chỗ định vị của từng HUD. */}
      <div className={theater ? 'hidden' : 'contents'}>
      {snaps && tower && (
        <BattleHud ref={hud} units={snaps} stageLabel={String(tower.floor)} title={`Tầng ${tower.floor}`} chapterName={dungeonName} boss={!!towerDef?.boss}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => openTower(tower.tower)} />
      )}
      {snaps && puzzle && (
        <BattleHud ref={hud} units={snaps} stageLabel="?" title="Câu đố" chapterName={dungeonName} boss={false}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => go('puzzle')} />
      )}
      {snaps && elite && eliteDef && (
        <BattleHud ref={hud} units={snaps} stageLabel={eliteDef.id} title={`Tinh Anh ${eliteDef.id}`} chapterName={dungeonName} boss={eliteDef.boss}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => openElite(eliteDef.chapter)} />
      )}
      {snaps && gate && gateDef && (
        <>
          <BattleHud ref={hud} units={snaps} stageLabel={gateTextOf().difficulties[gate.difficulty]?.name ?? gate.difficulty} title={gateTextOf().difficulties[gate.difficulty]?.name ?? gate.difficulty}
            chapterName={dungeonName} boss={false} {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} />
          <WaveHud ref={waveHud} initial={{ wave: 0, total: gateDef.waves.length, nextIn: gateDef.waves[0]?.at ?? null, nextBoss: false, gateHp: gateDef.gate.hp, gateMaxHp: gateDef.gate.hp }} />
        </>
      )}
      {snaps && boss && bossDef && (
        <>
          <BattleHud ref={hud} units={snaps} stageLabel={bossTextOf().name} title={bossTextOf().name}
            chapterName={bossTextOf().bosses[bossDef.boss.id]?.weekday ?? ''} boss hunt {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} />
          <BossHud ref={bossHud} initial={bossHudState(null, bossDef)} />
        </>
      )}
      {snaps && arena && (
        <BattleHud ref={hud} units={snaps} stageLabel={arenaTextOf().name} title={roundTitle || arenaTextOf().name} chapterName={board ? roundScore : arena.opponent.name}
          boss={false} {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} />
      )}
      {snaps && guildBoss && (
        <BattleHud ref={hud} units={snaps} stageLabel="Boss Bang" title="Boss Bang" chapterName={guildBossName} boss hunt
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => go('guild')} />
      )}
      {snaps && maze && (
        <BattleHud ref={hud} units={snaps} stageLabel={mazeTitle} title={mazeTitle} chapterName={mazeFloorName} boss={mazeKind === 'boss'}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => go('maze')} />
      )}
      {snaps && endless && (
        <BattleHud ref={hud} units={snaps} stageLabel={String(endless.floor)} title={`Tầng ${endless.floor}`} chapterName={endlessText.name} boss={!!endlessDef?.boss}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => go('endless')} />
      )}
      {snaps && own && (
        <BattleHud ref={hud} units={snaps} stageLabel={own.title} title={own.title} chapterName={ownFoe} boss={false}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => go(own.back)} />
      )}
      {snaps && guildWar && (
        <BattleHud ref={hud} units={snaps} stageLabel="Bang chiến" title={roundTitle || 'Bang chiến'} chapterName={board ? roundScore : gwName} boss={false}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={board ? undefined : () => go('guild_war')} />
      )}
      {snaps && !tower && !puzzle && !elite && !gate && !boss && !arena && !guildBoss && !maze && !guildWar && !endless && !own && (dungeon ? (
        <BattleHud ref={hud} units={snaps} stageLabel={String(dungeon.tier)} title={`Bậc ${dungeon.tier}`} chapterName={dungeonName} boss={false}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => go('dungeons')} />
      ) : (
        <BattleHud ref={hud} units={snaps} stageLabel={stage.label} chapterName={stage.chapter.name} boss={stage.boss}
          {...speedProps} onSkip={onSkip} control={control} onTheater={enterTheater} onLeave={() => go(battleFrom)} />
      ))}

      </div>
      {theater && !result && <TheaterBar recording={recording} onExit={exitTheater} onCancel={cancelClip} />}

      <div ref={perfBox} className="pointer-events-none absolute bottom-52 left-2 z-20 hidden rounded bg-black/60 px-2 py-1 font-mono text-[11px] text-white" />

      {!snaps && ready && !mountError && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="chip animate-pop-in px-4 py-1.5 text-sm text-muted">Đang dựng trận</div>
        </div>
      )}
      {!snaps && ready && mountError && (
        <div className="absolute inset-0 z-30 grid place-items-center px-6 pb-40 text-center">
          <div className="well max-w-[300px] px-4 py-3" data-testid="battle-mount-error">
            <div className="text-[13px] font-bold text-lose">{MOUNT_FAIL_TEXT}</div>
            <div className="mt-3 flex justify-center gap-2">
              <Button tone="ngoc" onClick={() => { setMountError(false); setRun(r => r + 1); }} data-testid="battle-mount-retry">Thử lại</Button>
              <Button onClick={() => go(battleFrom)} data-testid="battle-mount-back">Về</Button>
            </div>
          </div>
        </div>
      )}

      {!ready && (
        <div className="absolute inset-0 grid place-items-center pb-64 text-center">
          <div>
            <div className="mb-2 text-[13px] font-extrabold uppercase tracking-wider text-muted">{stage.chapter.name}</div>
            <div className="title-brush text-[52px]">{stage.boss ? 'Boss' : 'Ải'} {stage.label}</div>
          </div>
        </div>
      )}
      {!ready && <DialoguePlayer key={`in-${runKey}`} scenes={intro} onDone={endIntro} />}
      {!ready && arena && (intro.length === 0 || introDone === runKey) && (
        <ArenaVersus key={`vs-${runKey}`} opponent={board ? { ...arena.opponent, team: board.theirs[round] ?? arena.opponent.team, power: teamPower(board.theirs[round] ?? arena.opponent.team, content), line: round ? '' : arena.opponent.line, tier: roundTitle } : arena.opponent}
          lineup={board ? input.left.units : useGame.getState().state.lineups.campaign}
          power={board ? teamPower(input.left.units, content) : arenaView(useGame.getState().state, { now: gameNow(), content: defaultContent() }).power}
          name={useGame.getState().state.profile.name} flag={activeFlag(useGame.getState().state)} onDone={() => setVersusDone(runKey)} />
      )}
      {outro && <DialoguePlayer key={`out-${runKey}`} scenes={outro} onDone={endOutro} />}

      {result && !outro && board && !detail && (
        <MultiEnd board={board} results={rounds?.results ?? [...board.results, lastResult.current?.win ?? result.win]} won={rounds?.decided ? rounds.results.filter(Boolean).length >= 2 : lastResult.current?.win ?? result.win}
          decided={!!rounds?.decided} until={rounds?.until ?? 0}
          confirm={!confirm || confirm.status === 'ok' ? undefined : { status: confirm.status, message: confirm.message, onResend: confirm.status === 'error' && confirm.net ? resend : undefined }}
          rank={arena && rounds ? { before: rounds.before, after: rounds.after } : undefined} stars={guildWarResult.current ?? undefined}
          petId={input.right.pet?.petId} back={arena ? 'arena' : 'guild_war'} error={dungeonError.current || undefined}
          onNext={() => {
            const err = startNextRound(arena ? { mode: 'arena', slot: arena.slot, results: rounds!.results, resume: true, until: rounds!.until }
              : { mode: 'guild_war', war: guildWar!.war, cell: guildWar!.cell, results: rounds!.results, resume: true, until: rounds!.until });
            if (err) { dungeonError.current = err; showError(); }
          }}
          onHome={() => go(arena ? 'arena' : 'guild_war')}
          onAgain={arena && arenaCanFight() ? () => freshArena(arena.slot) : undefined}
          onDetail={() => setDetail(true)} onReplay={replay} onIntroDone={onResultIntro} />
      )}
      {result && !outro && dungeon && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          heading={`${dungeonName}, bậc ${dungeon.tier}`}
          teams={resultTeams(input, { name: `${dungeonName}, bậc ${dungeon.tier}` })}
          reward={result.reward ?? []}
          note={result.win && !result.replay ? dungeonError.current : undefined}
          onReplay={replay} {...cinema}
          onHome={() => go('dungeons')}
          homeLabel="Về phó bản"
          onNext={result.win && dungeon.tier < dungeonTiers && dungeonCanFight(dungeon, dungeon.tier + 1)
            ? () => freshDungeon(dungeon, dungeon.tier + 1) : undefined}
          nextLabel={`Tiếp: bậc ${dungeon.tier + 1}`}
          onRetry={dungeonCanFight(dungeon, dungeon.tier) ? () => freshDungeon(dungeon, dungeon.tier) : undefined}
          onFormation={() => go('formation')}
          onHeroes={() => go('heroes')} />
      )}
      {result && !outro && tower && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          heading={`${dungeonName}, tầng ${tower.floor}`}
          teams={resultTeams(input, { name: `${dungeonName}, tầng ${tower.floor}` })}
          quote={lineAt(towerDef?.milestone ? towerTextOf().milestone : towerTextOf().climb, tower.floor)}
          reward={result.reward ?? []}
          note={result.win && !result.replay ? dungeonError.current : undefined}
          onReplay={replay} {...cinema}
          onHome={() => openTower(tower.tower)}
          homeLabel="Về tháp"
          onNext={result.win && towerCanFight(tower, tower.floor + 1) ? () => freshTower(tower, tower.floor + 1) : undefined}
          nextLabel={`Tiếp: tầng ${tower.floor + 1}`}
          onRetry={!result.win && towerCanFight(tower, tower.floor) ? () => freshTower(tower, tower.floor) : undefined}
          onFormation={() => openFormation({ kind: 'tower', tower: tower.tower })}
          onHeroes={() => go('heroes')} />
      )}
      {result && !outro && puzzle && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          heading={dungeonName}
          teams={resultTeams(input, { name: dungeonName })}
          quote={lineAt(puzzleTexts().win, result.log.seed + useGame.getState().state.puzzle.attempts)}
          loseQuote={lineAt(puzzleTexts().lose, useGame.getState().state.puzzle.attempts)}
          reward={result.reward ?? []}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => go('puzzle')}
          homeLabel="Về câu đố"
          onFormation={() => go('puzzle')} />
      )}
      {/* Tinh Anh: khung sao (3 sao hiện lần lượt, điều kiện, sao tốt nhất, mảnh rơi) trong BattleResult. */}
      {result && !outro && elite && eliteDef && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          key={`el-${result.log.seed}-${result.replay}`}
          heading={`Tinh Anh ${eliteDef.id}`}
          teams={resultTeams(input, { name: `Tinh Anh ${eliteDef.id}` })}
          quote={lineAt(eliteTextOf().win, result.log.seed)}
          loseQuote={lineAt(eliteTextOf().lose, result.log.seed)}
          reward={result.reward ?? []}
          elite={eliteStarsInfo(eliteDef, result.log, result.win, eliteResult.current, eliteSaved.current)}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => openElite(eliteDef.chapter)}
          homeLabel="Về Tinh Anh"
          onRetry={eliteCanFight(eliteDef.id) ? freshElite : undefined}
          onFormation={() => go('formation')}
          onHeroes={() => go('heroes')} />
      )}
      {/* Giữ Cổng: khung điểm (điểm, kỷ lục, sóng, bậc thưởng) trong BattleResult; Cổng vỡ thì câu riêng. */}
      {result && !outro && gate && gateDef && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          key={`gt-${result.log.seed}-${result.replay}`}
          heading={`${gateTextOf().name}, ${gateTextOf().difficulties[gate.difficulty]?.name ?? gate.difficulty}`}
          teams={resultTeams(input, { name: `Sóng quái, ${gateTextOf().difficulties[gate.difficulty]?.name ?? gate.difficulty}` })}
          quote={lineAt(gateTextOf().win, result.log.seed)}
          loseQuote={lineAt((result.log.score?.gateHp ?? 1) <= 0 ? gateTextOf().broken : gateTextOf().lose, result.log.seed)}
          reward={result.reward ?? []}
          gate={gateScore.current ? {
            ...gateScore.current, total: gateDef.waves.length, tiers: gateDifficulty(gate.difficulty)?.rewards.length ?? 1,
            broken: (result.log.score?.gateHp ?? 1) <= 0
          } : undefined}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => openGate()}
          homeLabel="Về Giữ Cổng"
          onRetry={gateCanFight(gate.difficulty) ? () => freshGate(gate.difficulty) : undefined}
          onFormation={() => openFormation({ kind: 'gate' })}
          onHeroes={() => go('heroes')} />
      )}
      {/* Đấu trường: khung điểm (điểm cộng trừ đếm số, hạng trước và sau, lên hạng chiếu RankUpFx, hết giờ là bên phòng thủ thắng)
          trong BattleResult; câu thắng, thua, lên hạng theo arena.vi.json. */}
      {result && !outro && arena && (!board || detail) && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          key={`ar-${result.log.seed}-${result.replay}`}
          heading={`${arenaTextOf().name}, ${arenaTextOf().tiers[arena.slot] ?? ''} ${arena.opponent.name}`}
          teams={resultTeams(input, { name: arena.opponent.name, level: arena.opponent.level, power: arena.opponent.power })}
          quote={lineAt(arenaResult.current?.rankUp ? arenaTextOf().rankUp : arenaTextOf().win, result.log.seed)}
          loseQuote={lineAt(arenaTextOf().lose, result.log.seed)}
          reward={result.reward ?? []}
          arena={{ result: arenaResult.current, foe: { name: arena.opponent.name, units: arena.opponent.team, petId: arena.opponent.pet?.petId, power: arena.opponent.power } }}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => openArena()}
          homeLabel="Về Đấu trường"
          onRetry={arenaCanFight() ? () => freshArena(arena.slot) : undefined}
          onFormation={() => openFormation({ kind: 'arena' })}
          onHeroes={() => go('heroes')} />
      )}
      {/* Săn Boss: khung sát thương (lượt, cộng dồn ngày chia nấc mốc, mốc mới, kỷ lục, boss gục) trong BattleResult; đầu khung và
          câu theo kết cục (gục, hết giờ, cả đội ngã) do BattleResult chọn từ bossTextOf().result. */}
      {result && !outro && boss && bossDef && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          key={`bs-${result.log.seed}-${result.replay}`}
          heading={`${bossTextOf().name}, ${bossDef.hero.name}`}
          teams={resultTeams(input, { name: bossDef.hero.name, heroId: boss.boss })}
          reward={result.reward ?? []}
          boss={{ boss: boss.boss, maxHp: boss.maxHp, hp: boss.hp, result: bossResult.current }}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => openBoss()}
          homeLabel="Về Săn Boss"
          onRetry={bossCanFight() ? freshBoss : undefined}
          onFormation={() => openFormation({ kind: 'boss' })}
          onHeroes={() => go('heroes')} />
      )}
      {/* Boss Bang: sát thương lượt trong ghi chú, về màn Bang; lượt mới mở từ màn Bang. */}
      {result && !outro && guildBoss && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          key={`gb-${result.log.seed}-${result.replay}`}
          heading={`Boss Bang, ${guildBossName}`}
          teams={resultTeams(input, { name: guildBossName, heroId: guildBoss.boss })}
          reward={result.reward ?? []}
          quote={guildBossDamage.current !== null ? `Bào được ${Math.round(guildBossDamage.current).toLocaleString('vi-VN')} máu chung cho bang.` : undefined}
          loseQuote={guildBossDamage.current !== null ? `Bào được ${Math.round(guildBossDamage.current).toLocaleString('vi-VN')} máu chung cho bang.` : undefined}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => go('guild')}
          homeLabel="Về Bang"
          onFormation={() => openFormation({ kind: 'boss' })}
          onHeroes={() => go('heroes')} />
      )}
      {/* Mê Cung: về bản đồ Mê Cung; đánh lại cùng ô khi còn người sống. */}
      {result && !outro && maze && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          key={`mz-${result.log.seed}-${result.replay}`}
          heading={`${mazeTitle}, ${mazeFloorName}`}
          teams={resultTeams(input, { name: `${mazeTitle}, ${mazeFloorName}` })}
          reward={result.reward ?? []}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => go('maze')}
          homeLabel="Về Mê Cung"
          onRetry={!result.win && mazeCanFight(maze.node) ? () => freshMaze(maze.node) : undefined}
          onFormation={() => openFormation({ kind: 'maze' })}
          onHeroes={() => go('heroes')} />
      )}
      {result && !outro && endless && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          heading={`${endlessText.name}, tầng ${endless.floor}`}
          teams={resultTeams(input, { name: `${endlessText.name}, tầng ${endless.floor}` })}
          quote={result.win ? lineAt(endlessDef?.milestone ? endlessText.milestone : endlessText.climb, endless.floor) : undefined}
          reward={result.reward ?? []}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => go('endless')}
          homeLabel="Về Ải Vô Tận"
          onNext={result.win && endlessCanFight(endless.floor + 1) ? () => freshEndless(endless.floor + 1) : undefined}
          nextLabel={`Tiếp: tầng ${endless.floor + 1}`}
          onRetry={!result.win && endlessCanFight(endless.floor) ? () => freshEndless(endless.floor) : undefined}
          onFormation={() => openFormation({ kind: 'endless' })}
          onHeroes={() => go('heroes')} />
      )}
      {/* Bang chiến: sao lấy được và sao bang thêm trong lời bình; về màn Bang chiến, không đánh lại. */}
      {result && !outro && own && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          key={`own-${result.log.seed}-${result.replay}`}
          heading={`${own.title}, ${ownFoe}`}
          teams={resultTeams(input, { name: ownFoe })}
          reward={result.reward ?? []}
          quote={own.quote?.(result.win, ownMeta.current)}
          loseQuote={own.loseQuote}
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => go(own.back)}
          homeLabel={own.backLabel}
          onRetry={!result.win ? own.retry?.(open!.session) : undefined}
          onFormation={own.loaned ? undefined : () => go(own.back)}
          onHeroes={own.loaned ? undefined : () => go('heroes')} />
      )}
      {result && !outro && guildWar && (!board || detail) && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          key={`gw-${result.log.seed}-${result.replay}`}
          heading={`Bang chiến, ${gwName}`}
          teams={resultTeams(input, { name: gwName })}
          reward={result.reward ?? []}
          quote={guildWarResult.current ? `Lấy ${guildWarResult.current.stars} sao, bang thêm ${guildWarResult.current.gained} sao.` : undefined}
          loseQuote="Ô chưa vỡ. Về xếp lại đội rồi đánh tiếp."
          note={result.replay ? undefined : dungeonError.current || undefined}
          onReplay={replay} {...cinema}
          onHome={() => go('guild_war')}
          homeLabel="Về Bang chiến"
          onFormation={() => go('formation')}
          onHeroes={() => go('heroes')} />
      )}
      {result && !outro && !dungeon && !tower && !puzzle && !elite && !gate && !boss && !arena && !guildBoss && !maze && !guildWar && !endless && !own && (
        <BattleResult log={result.log} win={result.win} gold={result.gold} replay={result.replay} onIntroDone={onResultIntro} confirm={confirmBox}
          quote={bossLine(stage.label)}
          teams={resultTeams(input, { name: `${stage.boss ? 'Boss' : 'Ải'} ${stage.label}, ${stage.chapter.name}` })}
          unlocked={result.replay ? undefined : unlocked.current}
          advice={result.win || result.replay ? undefined : campaignAdvice(input)}
          topTeamsOf={result.win || result.replay ? undefined : battleStage}
          note={result.win && !result.replay ? dungeonError.current || undefined : undefined}
          onReplay={replay} {...cinema}
          onHome={() => go(battleFrom)}
          homeLabel={battleFrom === 'campaign' ? 'Về bản đồ' : 'Về nhà'}
          onNext={result.win && settled ? () => (battleStage < MAX_STAGE ? fresh(battleStage + 1) : go(battleFrom)) : undefined}
          onRetry={() => retryCampaign(battleStage)}
          onFormation={() => go('formation')}
          onHeroes={() => go('heroes')} />
      )}
      {clip && <ShareSheet clip={clip.file} caption={clip.caption} onDone={onClipDone} onClose={() => setClip(null)} />}
    </div>
  );
}
