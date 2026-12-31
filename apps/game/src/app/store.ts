// Trạng thái người chơi ở client. Logic kinh tế nằm trong @nxt/core (apply); store chỉ giữ state, dispatch và selector.
// Đây là chỗ duy nhất ở client đọc Date.now cho ctx.now; khi có backend, dispatch gửi lệnh lên PlayerActor và đối chiếu state trả về.
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { hashSeed, powerOf, powerStats, unitStats } from '@nxt/sim';
import type { BattleInput, Stats, UnitInput } from '@nxt/sim';
import {
  apply, arenaRunOpponent, arenaView, bannerOpen, battleInputFor, bossView, codexBonus, codexPoints, defaultContent, freshState, gachaStatus, heroInput, mealError, migrate,
  newerSave, serverResolved, setLiveEvents, STATE_VERSION, teamInputOf, teamPetPower
} from '@nxt/core';
import type { ApplyResult, BattleSession, BattleSpec, BorrowPick, Command, EquipId, HeroState, MultiSide, PlayerState, Slot } from '@nxt/core';
import { content } from '@nxt/data';
import type { ArenaOpponent, EquipSlot, Reward } from '@nxt/data';
import { apiEnabled } from '../net/api';
import { cmdCtx, enqueue, request, serverClockOffset, startSync, submitBattle, syncStarted } from '../net/sync';
import { inUserClick, reportCmdError } from './cmdError';
import { loadExperiments } from '../net/experiments';
import { currentLive, onLive, startLiveRefresh } from '../net/live';
import { importMessage, maybeImportLocal } from '../net/import';
import { handleOAuthReturn, setLoginChoice, setTitleLoginError, takeOAuthFromTitle } from '../net/account';
import { startTracking } from '../net/track';
import { clientServerExt, onRoleRejected, roleScopedKey, setCurrentRole } from '../net/role';
import type { StoredRole } from '../net/role';
import { forgetRole, lastRole, serverCodeText, serverMode, setEnterOnLoad, setServerNotice } from '../net/servers';

export type { Slot } from '@nxt/core';
export type Screen =
  | 'home' | 'formation' | 'heroes' | 'battle' | 'hero_detail' | 'codex' | 'summon' | 'equipment' | 'campaign' | 'quests' | 'mail'
  | 'shop' | 'dungeons' | 'tower' | 'puzzle' | 'gate' | 'boss' | 'arena' | 'expedition' | 'resonance' | 'events' | 'pass' | 'topup'
  | 'title' | 'profile' | 'settings'
  /** Bang Tài khoản và Điều khoản. */
  | 'guild' | 'account' | 'legal'
  /** Binh Thư (bộ đội hình gợi ý). */
  | 'binh_thu'
  /** Bạn bè Mê Cung Chat. */
  | 'friends' | 'maze' | 'endless' | 'chat' | 'fortune' | 'comeback' | 'duel' | 'market' | 'dorm' | 'dorm_visit'
  /** Trò chơi của sự kiện (Lô Tô, Cá Ngựa, Ghép Tranh), id ở eventGame. */
  | 'event_game'
  /** Bang chiến (bản đồ thành, từ màn Bang). */
  | 'guild_war'
  /** Liên Hoan Bang. */
  | 'guild_party'
  /** Giải Đỉnh Cao. */
  | 'summit'
  /** Linh Thú. */
  | 'pets'
  /** Chọn máy chủ (sau đăng nhập, trước cổng tuổi và Xưng danh). */
  | 'server_select'
  /** Màn Chiến (tab thanh đáy gom các chế độ đánh). */
  | 'modes';

/** Trận phó bản tài nguyên đang đánh: BattleScreen dựng địch bằng dungeonTeam(id, tier) thay cho stageDef. */
export interface DungeonBattle { id: string; tier: number }

/** Trận tháp đang đánh: tower là MAIN_TOWER hoặc id phe, floor là tầng đang đánh. */
export interface TowerBattle { tower: string; floor: number }

/** Trận câu đố đang đánh: id câu và cách xếp người chơi nộp. */
export interface PuzzleBattle { id: string; placement: Slot[] }

/**
 * Trận Giữ Cổng đang đánh: lượt đã mở bằng gate_start (vé đã trừ). Trận dựng bằng gateBattle(difficulty, stage, week)
 * với seed của lượt, nên dựng lại (xem lại) ra đúng trận đó.
 */
export interface GateBattle { difficulty: string; stage: number; week: number; seed: number }

/**
 * Trận Săn Boss đang đánh: lượt đã mở bằng boss_start (vé đã trừ). Trận dựng bằng bossBattle(boss, stage, maxHp, hp)
 * với seed của lượt; hp là máu boss lúc vào trận (máu tối đa của ngày trừ sát thương cộng dồn trước lượt này).
 */
export interface BossBattle { boss: string; stage: number; maxHp: number; hp: number; seed: number }

/**
 * Trận Đấu trường đang đánh: lượt đã mở bằng arena_fight (vé đã trừ). opponent là arenaOpponents(run.offer)[slot]
 * lúc khiêu chiến (đội bot, tên, điểm, lực chiến), seed của lượt.
 */
export interface ArenaBattle { slot: number; seed: number; opponent: ArenaOpponent }

/**
 * Phiên trận cho BattleScreen. Mỗi lần vào trận (start*, Đánh lại) gửi start_battle và mở với key mới: pending chờ
 * phiên, ready có phiên server cấp và BattleInput dựng bằng battleInputFor (trận trên máy khớp trận server chạy lại), error là
 * lỗi (hết vé, mất mạng) để màn trận báo rồi quay lại. Câu đố không có phiên (puzzle_submit tự chạy lại sim).
 */
export type BattleOpen =
  | { key: number; spec: BattleSpec; status: 'pending' }
  | { key: number; spec: BattleSpec; status: 'ready'; session: BattleSession; input: BattleInput }
  | { key: number; spec: BattleSpec; status: 'error'; error: string };

/** Tab của màn Chiến dịch: bản đồ cốt truyện hay Tinh Anh. */
export type CampaignTab = 'story' | 'elite';

/**
 * Màn Xếp trận đang xếp cho đội nào. null là đội chiến dịch như cũ. gate là đội Giữ Cổng (khóa 'gate'),
 * boss là đội Săn Boss (khóa 'boss'), arena là đội phòng thủ Đấu trường (khóa 'defense');
 * tower?: undefined để chỗ đọc target.tower cũ vẫn đúng kiểu cho tới khi Formation nối nhánh gate.
 */
export type FormationTarget = { kind: 'tower'; tower: string } | { kind: 'gate'; tower?: undefined } | { kind: 'boss'; tower?: undefined } | { kind: 'arena'; tower?: undefined }
  /** Đội Mê Cung (khóa 'maze'). */
  | { kind: 'maze'; tower?: undefined }
  /** Ải Vô Tận dùng đội chiến dịch, chỉ đổi chỗ quay về. */
  | { kind: 'endless'; tower?: undefined }
  /** Ba đội của lượt thắng 2 trên 3; back là màn quay về. */
  | { kind: 'multi'; side: MultiSide; back: 'arena' | 'guild_war'; tower?: undefined };

/** Hiệu ứng lên tầng chờ màn Tháp chiếu (components/TowerFx.tsx), BattleScreen ghi khi tower_win thành công. */
export interface TowerFxEvent { tower: string; floor: number; milestone: boolean }

/** Màn Kho mở để chọn món cho một ô của một tướng (từ hàng trang bị ở màn Tướng chi tiết). */
export interface EquipPick { heroId: string; slot: EquipSlot }

/** Lệnh dev_* và DevPanel chỉ có ở bản dev. */
const DEV = import.meta.env.DEV;

// Đồng hồ game: giờ máy cộng độ lệch dev (DevPanel "Đồng hồ +1 ngày" để thử reset ngày, tuần, lịch đăng nhập). Bản build luôn lệch 0.
const CLOCK_KEY = 'nxt-dev-clock';
let clockOffset = 0;
if (DEV && typeof localStorage !== 'undefined') {
  try { clockOffset = Number(localStorage.getItem(CLOCK_KEY)) || 0; } catch { clockOffset = 0; }
}
/**
 * Giờ game (ms epoch) cho ctx.now và mọi hàm xem theo ngày (questBoard, loginStatus, mailInbox). Thay cho Date.now ở màn mới.
 * Có backend thì cộng độ lệch giờ server (net/sync.ts đo ở mỗi phản hồi): chỉnh giờ máy không làm lệch ngày hay giờ treo máy.
 */
export function gameNow(): number { return Date.now() + clockOffset + serverClockOffset(); }
/** Dev: độ lệch đồng hồ hiện tại (ms). */
export function devClockOffset(): number { return clockOffset; }
/** Dev: đặt độ lệch đồng hồ (ms), lưu qua lần tải trang. */
export function setDevClock(ms: number): void {
  if (!DEV) return;
  clockOffset = ms;
  try { localStorage.setItem(CLOCK_KEY, String(ms)); } catch { /* bộ nhớ trình duyệt bị chặn: chỉ giữ trong phiên */ }
}

interface GameStore {
  state: PlayerState;
  screen: Screen;
  battleStage: number;
  /** Màn quay về sau trận: campaign nếu vào trận từ bản đồ chương, dungeons nếu là trận phó bản, không thì home. */
  battleFrom: Screen;
  /** Trận đang đánh là phó bản tài nguyên (startDungeon); null là trận chiến dịch theo battleStage. */
  battleDungeon: DungeonBattle | null;
  /** Trận đang đánh là một tầng tháp (startTower). */
  battleTower: TowerBattle | null;
  /** Trận đang đánh là câu đố (startPuzzle). */
  battlePuzzle: PuzzleBattle | null;
  /** Trận đang đánh là ải Tinh Anh (startElite), id "<chương>-<ải>". */
  battleElite: string | null;
  /** Trận đang đánh là một lượt Giữ Cổng (startGate). */
  battleGate: GateBattle | null;
  /** Trận đang đánh là một lượt Săn Boss (startBoss). */
  battleBoss: BossBattle | null;
  /** Trận đang đánh là một lượt Đấu trường (startArena). */
  battleArena: ArenaBattle | null;
  /** Phiên trận đang mở hay đang chờ; null là chưa vào trận nào hoặc trận câu đố. */
  battleOpen: BattleOpen | null;
  /** Cơm Hộp: đang bật mang theo (chỉ trong phiên chơi); mealAte là trận vừa thắng đã ăn một hộp. */
  mealOn: boolean;
  mealAte: boolean;
  setMealOn: (on: boolean) => void;
  /** Gửi lại start_battle cho phiên đang lỗi (nút Thử lại ở màn chờ trận). Cùng lệnh nên dispatchAsync dùng lại cmdId cũ. */
  retryBattleOpen: () => void;
  /** Tab đang mở ở màn Tháp: MAIN_TOWER hoặc id phe. */
  towerTab: string;
  /** Hiệu ứng lên tầng chờ chiếu ở màn Tháp; null là không có. */
  towerFx: TowerFxEvent | null;
  /** Cách xếp đang dở ở màn Câu đố (giữ khi vào trận và quay lại); null là chưa xếp. */
  puzzleDraft: Slot[] | null;
  /** Màn Xếp trận đang xếp cho đội nào; null là đội chiến dịch. */
  formationFor: FormationTarget | null;
  /** Màn mở màn Linh Thú: nút Về quay lại đây; vào từ Xếp trận thì về đúng đội đang xếp (giữ formationFor). */
  petsFrom: Screen;
  /** Đang thăm khu của ai, và màn quay về khi rời. */
  dormVisit: { id: string; name: string } | null;
  dormVisitFrom: Screen;
  /** Tướng đang mở ở màn hero_detail. */
  heroDetailId: string | null;
  /** Thưởng vừa nhận chờ RewardPopup hiện; null là không có. */
  reward: Reward | null;
  /** Thông báo một lần lúc mở app (kết quả chuyển save local); App hiện hộp thoại, null là không có. */
  notice: string | null;
  clearNotice: () => void;
  /** Món trang bị mới nhận đi kèm reward (CommandResult.equips); RewardPopup hiện sau các vật phẩm. */
  rewardEquips: EquipId[];
  /** Màn Kho đang ở chế độ chọn món cho ô này; null là xem kho bình thường. */
  equipPick: EquipPick | null;
  /** Chương đang xem ở màn campaign; null là chương của ải hiện tại. */
  campaignChapter: number | null;
  /** Tab đang mở ở màn campaign. */
  campaignTab: CampaignTab;
  /** Tab đang mở ở màn Cửa hàng (id trong shops.json); null là tab đầu tiên đã mở khóa. */
  shopTab: string | null;
  /** Phó bản đang chọn ở màn Phó bản (id trong dungeons.json); null là phó bản đầu tiên. */
  dungeonFocus: string | null;
  /** Popup lịch đăng nhập (components/LoginCalendar.tsx) đang mở. App mở khi vào game nếu hôm nay chưa nhận. */
  loginOpen: boolean;
  setLoginOpen: (open: boolean) => void;
  devOpen: boolean;
  go: (s: Screen) => void;
  /** Vào ải chiến dịch; borrow là tướng mượn (Đánh lại trận có tướng mượn gửi lại đúng lượt mượn, core không trừ lượt nữa). */
  startBattle: (stage: number, borrow?: BorrowPick) => void;
  /** Mở màn Tướng chi tiết cho một tướng (sở hữu hoặc chưa). */
  openHero: (heroId: string) => void;
  openDormVisit: (id: string, name: string) => void;
  /** Mở màn Kho; có pick thì ở chế độ chọn món cho ô đó (Về quay lại màn Tướng chi tiết). */
  openEquipment: (pick?: EquipPick | null) => void;
  /** Mở bản đồ chương (tab cốt truyện); không ghi chương thì mở chương của ải hiện tại. */
  openCampaign: (chapter?: number | null) => void;
  /** Mở màn Chiến dịch ở tab Tinh Anh, chương chapter (không ghi thì giữ chương đang xem). */
  openElite: (chapter?: number | null) => void;
  setCampaignTab: (tab: CampaignTab) => void;
  /** Vào trận ải Tinh Anh id. Hết trận quay về tab Tinh Anh. */
  startElite: (id: string) => void;
  /** Mở màn Cửa hàng ở tab shop (id trong shops.json); không ghi thì giữ tab đang chọn. */
  openShop: (shop?: string | null) => void;
  /** Mở màn Phó bản ở phó bản id; không ghi thì giữ phó bản đang chọn. */
  openDungeons: (dungeon?: string | null) => void;
  /** Vào trận phó bản bậc tier. Hết trận quay về màn Phó bản. */
  startDungeon: (dungeon: string, tier: number) => void;
  /** Mở màn Tháp ở tab tower (MAIN_TOWER hoặc id phe); không ghi thì giữ tab đang chọn. */
  openTower: (tower?: string) => void;
  /** Vào trận tầng floor của tháp tower. Hết trận quay về màn Tháp. */
  startTower: (tower: string, floor: number) => void;
  /** Vào trận tầng floor của mùa season ở Ải Vô Tận. Trả lỗi (chưa mở, đã sang mùa) hoặc null. Hết trận quay về màn Ải Vô Tận. */
  startEndless: (season: number, floor: number) => string | null;
  setTowerFx: (fx: TowerFxEvent | null) => void;
  /** Mở màn Câu đố. */
  openPuzzle: () => void;
  setPuzzleDraft: (draft: Slot[] | null) => void;
  /** Vào trận câu đố id với cách xếp placement. Hết trận quay về màn Câu đố. */
  startPuzzle: (id: string, placement: Slot[]) => void;
  /** Mở màn Giữ Cổng. */
  openGate: () => void;
  /**
   * Mở một lượt Giữ Cổng độ khó difficulty (start_battle spec gate: trừ vé, chốt ải gốc, tuần, seed) rồi vào trận. Hết trận quay
   * về màn Giữ Cổng. Lệnh chạy thử trên máy lỗi (hết vé, chưa mở) thì không vào trận, trả chữ lỗi; còn lại trả null và màn trận
   * chờ phiên (lỗi mạng báo ở đó).
   */
  startGate: (difficulty: string) => string | null;
  /** Mở màn Săn Boss. */
  openBoss: () => void;
  /**
   * Mở một lượt Săn Boss với boss hôm nay (start_battle spec boss: trừ vé, chốt máu của ngày nếu là lượt đầu, ải gốc, seed) rồi
   * vào trận. Hết trận quay về màn Săn Boss. Lỗi trả như startGate.
   */
  startBoss: () => string | null;
  /**
   * Mở một lượt Boss Bang với boss hôm nay của bang (start_battle spec guild_boss; server cấp máu
   * chung qua ctx.ext.guild nên không chạy thử trên máy) rồi vào trận. Hết trận quay về màn Bang. Offline trả chữ lỗi.
   */
  startGuildBoss: (boss: string) => string | null;
  /** Mở màn Đấu trường. Mùa cũ chưa chốt thì gửi claim_arena_season trước (thư thưởng mùa, điểm về mốc đầu mùa). */
  openArena: () => void;
  /**
   * Khiêu chiến đối thủ ô slot (start_battle spec arena: trừ vé, chốt bộ đối thủ, seed) rồi vào trận. Hết trận quay về màn Đấu
   * trường. Lỗi trả như startGate.
   */
  /** round: đánh tiếp trận thứ mấy (từ 0) của lượt ba đội đang nghỉ. */
  startArena: (slot: number, round?: number) => string | null;
  /** Mở màn Đi Công Tác. */
  openExpedition: () => void;
  /** Mở màn Cộng Hưởng Thiên Thư. */
  openResonance: () => void;
  openBinhThu: () => void;
  /** Sự kiện đang mở rộng ở màn Sự kiện (id trong events.json); null là không mở thẻ nào. */
  eventFocus: string | null;
  /** Mở màn Sự kiện; event ghi thì cuộn tới và mở thẻ sự kiện đó. */
  openEvents: (event?: string | null) => void;
  eventGame: string | null;
  openEventGame: (event: string) => void;
  /** Mở màn Pass Mùa. */
  openPass: () => void;
  /** Mở màn Nạp. */
  openTopup: () => void;
  /** Mở màn Hồ sơ. */
  openProfile: () => void;
  /** Mở màn Cài đặt. */
  openSettings: () => void;
  /**
   * Tính năng vừa mở khóa đang chờ màn Nhà cuộn tới công trình và diễn khánh thành (đặt,
   * HomeMap đọc rồi xóa bằng setUnlockFocus(null)). Id theo FeatureId của unlocks.json.
   */
  unlockFocus: string | null;
  setUnlockFocus: (feature: string | null) => void;
  /** Mở màn Xếp trận cho đội target (null là đội chiến dịch). */
  openFormation: (target?: FormationTarget | null) => void;
  /** Mở màn Linh Thú, nhớ màn đang đứng để nút Về quay lại. */
  openPets: () => void;
  /** Màn Chiến: lưới thẻ tranh các chế độ đánh. */
  openModes: () => void;
  /** Nút Về của màn Linh Thú: về petsFrom, không đặt lại formationFor. */
  closePets: () => void;
  /**
   * Chạy một lệnh qua @nxt/core. Thành công thì lưu state mới; lỗi trả về để màn hình hiện.
   * opts.adWatched: người chơi vừa xem xong quảng cáo thưởng (ctx.ad trả đúng), dùng cho claim_idle { ad: true }.
   * opts.purchased: thanh toán gói vừa xong (ctx.purchase trả đúng), dùng cho grant_product. là thanh toán giả nối cổng thật.
   * opts.adToken: bằng chứng quảng cáo do server cấp (platform/ads-*.ts), cục bộ coi như adWatched.
   */
  dispatch: (cmd: Command, opts?: { adWatched?: boolean; purchased?: boolean; adToken?: string }) => ApplyResult;
  /**
   * Như dispatch nhưng chờ server khi có backend và lệnh thuộc SERVER_RESOLVED (@nxt/core authority.ts): gacha, rương,
   * start_battle, submit_battle... Kết quả là của server (state thay theo patch hoặc state đầy đủ). Offline thì chạy cục bộ như dispatch.
   * Lỗi mạng trả { ok: false, error } để màn hình cho thử lại.
   */
  dispatchAsync: (cmd: Command, opts?: { adWatched?: boolean; purchased?: boolean; adToken?: string }) => Promise<ApplyResult>;
  /** Đưa thưởng lên RewardPopup (gọi sau dispatch khi muốn hiện popup). equips là CommandResult.equips nếu có. */
  showReward: (reward: Reward, equips?: EquipId[]) => void;
  clearReward: () => void;
  setDevOpen: (open: boolean) => void;
  /**
   * Lực chiến đội lần cuối người chơi thấy ở màn Nhà (i). Về Nhà mà khác thì số chạy bù từ giá trị này.
   * null là chưa thấy lần nào (không chạy bù). Lưu cùng save máy.
   */
  lastSeenPower: number | null;
  /** Tab vừa rời (Nhà hoặc Chiến), để nút Về của màn con (ScreenShell) quay đúng chỗ người chơi đi ra. */
  tabFrom: 'home' | 'modes';
  /** chỗ quay về của từng màn gốc (ROOT_SCREENS), ghi lúc vào màn (rootBackOf). Thiếu thì về Nhà. */
  rootBack: Partial<Record<Screen, Screen>>;
  /** Nút Về của màn gốc (Tướng, Chiến, Xếp trận, Chiêu Mộ): về chỗ vừa rời, không ghi lại chỗ quay về của màn đích. */
  backRoot: () => void;
  setLastSeenPower: (power: number) => void;
  /** Mốc lực chiến đã diễn "Phá mốc" (POWER_MILESTONES), mỗi mốc một lần. Lưu cùng save máy. */
  powerMarks: number[];
  addPowerMarks: (marks: readonly number[]) => void;
  resetSave: () => void;
  exportSave: () => string;
  /** Nạp JSON save (v1 hoặc v2, qua migrate). Trả thông báo lỗi hoặc null nếu ổn. */
  importSave: (json: string) => string | null;
}

/**
 * Màn gốc (đồng bộ cách bấm): bốn màn mở từ thanh đáy của Nhà. Như mọi màn con, màn gốc phủ kín (không thanh đáy),
 * nút Về tròn ở góc dưới trái quay lại chỗ người chơi vừa rời (Nhà, Chiến dịch sau trận thua, màn gốc khác).
 */
export const ROOT_SCREENS: readonly Screen[] = ['heroes', 'modes', 'formation', 'summon'];
/** Màn con của một màn gốc: đi từ đó vào lại màn gốc (Về của chi tiết tướng) thì giữ chỗ quay về cũ. */
const ROOT_CHILDREN: Partial<Record<Screen, readonly Screen[]>> = {
  heroes: ['hero_detail', 'codex', 'resonance', 'binh_thu', 'equipment'],
  formation: ['pets', 'hero_detail'],
  summon: ['hero_detail']
};
const NO_RETURN: readonly Screen[] = ['title', 'server_select', 'battle'];

/** Chỗ quay về mới của các màn gốc khi đi từ màn hiện tại sang `to`. Màn Chiến gom mọi chế độ nên chỉ ghi khi vào từ Nhà hay màn gốc khác. */
export function rootBackOf(s: { screen: Screen; battleFrom: Screen; rootBack: Partial<Record<Screen, Screen>> }, to: Screen): Partial<Record<Screen, Screen>> {
  if (!ROOT_SCREENS.includes(to)) return s.rootBack;
  const from = s.screen;
  const keep = s.rootBack[to] ?? 'home';
  let back: Screen = from === 'battle' ? s.battleFrom
    : NO_RETURN.includes(from) ? 'home'
    : from === to || ROOT_CHILDREN[to]?.includes(from) ? keep
    : to === 'modes' && from !== 'home' && !ROOT_SCREENS.includes(from) ? keep
    : from;
  if (NO_RETURN.includes(back) || back === to) back = 'home';
  // Không để hai màn gốc trỏ Về vào nhau (Tướng về Xếp trận, Xếp trận về Tướng): chuỗi Về luôn tới được Nhà.
  for (let at: Screen | undefined = back, i = 0; at && at !== 'home' && i < 8; at = s.rootBack[at], i++) {
    if (at === to) { back = 'home'; break; }
  }
  return back === s.rootBack[to] ? s.rootBack : { ...s.rootBack, [to]: back };
}

/** Khóa gốc của save máy (zustand persist). Có máy chủ thì thêm hậu tố nhân vật (net/role.ts roleScopedKey). */
const SAVE_BASE = 'nxt-save';

export const useGame = create<GameStore>()(
  persist(
    (set, get) => ({
      state: freshState(gameNow()),
      screen: typeof location !== 'undefined' && new URLSearchParams(location.search).get('skip') === 'title' ? 'home' : 'title', // mở app vào màn chào, script và test bỏ qua bằng ?skip=title
      battleStage: 1,
      battleFrom: 'home',
      battleDungeon: null,
      battleTower: null,
      battlePuzzle: null,
      battleElite: null,
      battleGate: null, battleBoss: null, battleArena: null,
      battleOpen: null,
      towerTab: 'main',
      towerFx: null,
      puzzleDraft: null,
      formationFor: null,
      petsFrom: 'home',
      dormVisit: null,
      dormVisitFrom: 'dorm',
      heroDetailId: null,
      reward: null,
      notice: null,
      clearNotice: () => set({ notice: null }),
      rewardEquips: [],
      equipPick: null,
      campaignChapter: null,
      campaignTab: 'story',
      shopTab: null,
      dungeonFocus: null,
      loginOpen: false,
      eventFocus: null,
      eventGame: null,
      devOpen: false,
      lastSeenPower: null,
      tabFrom: 'home',
      rootBack: {},
      powerMarks: [],
      mealOn: false,
      mealAte: false,
      setMealOn: mealOn => set({ mealOn }),

      // Vào Xếp trận bằng go (NavBar, màn kết quả) là đội chiến dịch; xếp đội tháp thì dùng openFormation.
      go: screen => set(s => {
        const rootBack = rootBackOf(s, screen);
        return screen === 'formation' ? { screen, formationFor: null, rootBack } : screen === 'home' || screen === 'modes' ? { screen, tabFrom: screen, rootBack } : { screen, rootBack };
      }),
      backRoot: () => set(s => {
        const to = s.rootBack[s.screen] ?? 'home';
        return to === 'home' || to === 'modes' ? { screen: to, tabFrom: to } : to === 'formation' ? { screen: to, formationFor: null } : { screen: to };
      }),
      // Mọi chế độ trừ câu đố vào trận bằng openBattle (start_battle): màn trận chờ phiên rồi mới dựng trận.
      startBattle: (stage, borrow) => {
        set(s => ({
          screen: 'battle', battleStage: stage, ...NO_BATTLE,
          battleFrom: s.screen === 'battle' && !s.battleDungeon && !s.battleTower && !s.battlePuzzle && !s.battleElite && !s.battleGate && !s.battleBoss && !s.battleArena ? s.battleFrom
            : s.screen === 'campaign' ? 'campaign' : 'home'
        }));
        openBattle(borrow ? { mode: 'campaign', stage, borrow } : { mode: 'campaign', stage });
      },
      startDungeon: (dungeon, tier) => {
        set({ screen: 'battle', ...NO_BATTLE, battleDungeon: { id: dungeon, tier }, dungeonFocus: dungeon, battleFrom: 'dungeons' });
        openBattle({ mode: 'dungeon', dungeon, tier });
      },
      openTower: tower => set(s => ({ screen: 'tower', towerTab: tower ?? s.towerTab })),
      startTower: (tower, floor) => {
        set({ screen: 'battle', ...NO_BATTLE, battleTower: { tower, floor }, towerTab: tower, battleFrom: 'tower' });
        openBattle({ mode: 'tower', tower, floor });
      },
      startEndless: (season, floor) => {
        const spec: BattleSpec = { mode: 'endless', season, floor };
        const err = tryOpen(spec);
        if (err) return err;
        set({ screen: 'battle', ...NO_BATTLE, battleFrom: 'endless' });
        openBattle(spec);
        return null;
      },
      retryBattleOpen: () => {
        const o = get().battleOpen;
        if (o?.status === 'error') openBattle(o.spec);
      },
      setTowerFx: towerFx => set({ towerFx }),
      openPuzzle: () => set({ screen: 'puzzle' }),
      setPuzzleDraft: puzzleDraft => set({ puzzleDraft }),
      startPuzzle: (id, placement) => set({
        screen: 'battle', battlePuzzle: { id, placement }, puzzleDraft: placement, battleDungeon: null, battleTower: null, battleElite: null, battleGate: null, battleBoss: null, battleArena: null, battleFrom: 'puzzle'
      }),
      startElite: id => {
        set({ screen: 'battle', ...NO_BATTLE, battleElite: id, campaignTab: 'elite', campaignChapter: Number(id.split('-')[0]) || null, battleFrom: 'campaign' });
        openBattle({ mode: 'elite', elite: id });
      },
      openGate: () => set({ screen: 'gate' }),
      // Giữ Cổng, Săn Boss, Đấu trường: battleGate, battleBoss, battleArena chỉ có khi phiên mở xong (meta của lượt), trong lúc
      // chờ màn trận chỉ hiện chờ.
      startGate: difficulty => {
        const spec: BattleSpec = { mode: 'gate', difficulty };
        const err = tryOpen(spec);
        if (err) return err;
        set({ screen: 'battle', ...NO_BATTLE, battleFrom: 'gate' });
        openBattle(spec);
        return null;
      },
      openBoss: () => set({ screen: 'boss' }),
      startBoss: () => {
        const spec: BattleSpec = { mode: 'boss', boss: bossView(get().state, { now: gameNow(), content: defaultContent() }).today.boss };
        const err = tryOpen(spec);
        if (err) return err;
        set({ screen: 'battle', ...NO_BATTLE, battleFrom: 'boss' });
        openBattle(spec);
        return null;
      },
      // Boss Bang. Không chạy thử trên máy (máy không có máu chung của bang), lỗi báo ở màn chờ trận.
      startGuildBoss: boss => {
        if (!apiEnabled()) return 'Boss Bang cần kết nối mạng.';
        const spec: BattleSpec = { mode: 'guild_boss', boss };
        set({ screen: 'battle', ...NO_BATTLE, battleFrom: 'guild' });
        openBattle(spec);
        return null;
      },
      openArena: () => {
        const s = get().state;
        if (arenaView(s, { now: gameNow(), content: defaultContent() }).stale) get().dispatch({ kind: 'claim_arena_season' });
        set({ screen: 'arena' });
      },
      startArena: (slot, round) => {
        const spec: BattleSpec = { mode: 'arena', slot, multi: true, ...(round ? { round } : {}) };
        const err = tryOpen(spec);
        if (err) return err;
        set({ screen: 'battle', ...NO_BATTLE, battleFrom: 'arena' });
        openBattle(spec);
        return null;
      },
      openExpedition: () => set({ screen: 'expedition' }),
      openResonance: () => set({ screen: 'resonance' }),
      openBinhThu: () => set({ screen: 'binh_thu' }),
      openEventGame: event => set({ screen: 'event_game', eventGame: event }),
      openEvents: event => set(s => ({ screen: 'events', eventFocus: event === undefined ? s.eventFocus : event })),
      openPass: () => set({ screen: 'pass' }),
      openTopup: () => set({ screen: 'topup' }),
      openProfile: () => set({ screen: 'profile' }),
      openSettings: () => set({ screen: 'settings' }),
      unlockFocus: null,
      setUnlockFocus: feature => set({ unlockFocus: feature }),
      openFormation: (target = null) => set(s => ({ screen: 'formation', formationFor: target, rootBack: target ? s.rootBack : rootBackOf(s, 'formation') })),
      openPets: () => set(s => ({ screen: 'pets', petsFrom: s.screen === 'pets' ? s.petsFrom : s.screen })),
      openModes: () => set(s => ({ screen: 'modes', tabFrom: 'modes', rootBack: rootBackOf(s, 'modes') })),
      closePets: () => set(s => ({ screen: s.petsFrom && s.petsFrom !== 'pets' && s.petsFrom !== 'battle' ? s.petsFrom : 'home' })),
      openDormVisit: (id, name) => set(s => ({ screen: 'dorm_visit', dormVisit: { id, name }, dormVisitFrom: s.screen === 'dorm_visit' ? s.dormVisitFrom : s.screen })),
      openHero: heroId => set({ screen: 'hero_detail', heroDetailId: heroId }),
      openEquipment: (pick = null) => set({ screen: 'equipment', equipPick: pick }),
      openCampaign: (chapter = null) => set({ screen: 'campaign', campaignChapter: chapter, campaignTab: 'story' }),
      openElite: chapter => set(s => ({ screen: 'campaign', campaignTab: 'elite', campaignChapter: chapter === undefined ? s.campaignChapter : chapter })),
      setCampaignTab: campaignTab => set({ campaignTab }),
      openShop: shop => set(s => ({ screen: 'shop', shopTab: shop === undefined ? s.shopTab : shop })),
      openDungeons: dungeon => set(s => ({ screen: 'dungeons', dungeonFocus: dungeon === undefined ? s.dungeonFocus : dungeon })),
      setLoginOpen: loginOpen => set({ loginOpen }),

      // Chạy cục bộ để hiện ngay; có backend thì đưa vào hàng đợi đồng bộ với đúng now, seed, opts đã dùng,
      // net/sync.ts gửi lên PlayerActor, đối chiếu hash và thay state khi server ra kết quả khác.
      dispatch: (cmd, opts) => {
        const now = gameNow();
        const seed = hashSeed(now, Math.random());
        const before = get().state;
        if (DEV && apiEnabled() && serverResolved(cmd.kind)) console.warn(`[net] ${cmd.kind} nên gọi bằng dispatchAsync (kết quả chạy trước ở máy sẽ bị server thay)`);
        const watch = POWER_CMDS.has(cmd.kind) ? powerSnapshot(before, powerHeroOf(before, cmd)) : null;
        const r = apply(before, cmd, cmdCtx({ now, seed, opts }, DEV));
        if (r.ok) {
          set({ state: r.state });
          enqueue(cmd, { now, seed, opts }, r.state);
        } else {
          if (DEV) console.warn(`[core] ${cmd.kind}: ${r.error}`);
          reportCmdError(r.error, inUserClick()); // lệnh vừa bấm bị từ chối mà màn không tự báo thì App báo (cmdError.ts)
        }
        if (r.ok && watch) emitPowerChange(cmd, watch, powerSnapshot(r.state, watch.heroId));
        return r;
      },
      // Lệnh SERVER_RESOLVED khi có backend: không chạy trước ở máy, net/sync.ts xếp sau các lệnh đang chờ, gửi rồi thay state
      // theo server (lỗi mạng thử lại vài lần). Lệnh khác, hoặc offline: như dispatch.
      dispatchAsync: async (cmd, opts) => {
        if (cmd.kind === 'start_battle') {
          set({ mealAte: false });
          if (get().mealOn && !mealError(get().state, cmd.spec.mode, { now: gameNow(), content: defaultContent() })) cmd = { ...cmd, meal: true };
        }
        const ate = (r: ApplyResult) => { if (r.ok && r.result.meta?.['meal'] === true) set({ mealOn: false, mealAte: true }); return r; };
        if (!apiEnabled() || !serverResolved(cmd.kind)) return ate(get().dispatch(cmd, opts));
        const user = inUserClick();
        // Nộp trận: lệnh được ghi lại tới khi server trả lời dứt khoát (vé đã trừ lúc mở phiên), net/sync.ts submit.
        const r = cmd.kind === 'submit_battle' ? await submitBattle(cmd) : await request(cmd, opts);
        if (!r.ok) {
          if (DEV) console.warn(`[net] ${cmd.kind}: ${r.error}`);
          reportCmdError(r.error, user);
        }
        return ate(r);
      },
      showReward: (reward, equips = []) => { if (reward.length > 0 || equips.length > 0) set({ reward, rewardEquips: equips }); },
      clearReward: () => set({ reward: null, rewardEquips: [] }),
      setDevOpen: devOpen => set({ devOpen: DEV && devOpen }),
      setLastSeenPower: lastSeenPower => { if (get().lastSeenPower !== lastSeenPower) set({ lastSeenPower }); },
      addPowerMarks: marks => {
        const have = get().powerMarks;
        const add = marks.filter(m => !have.includes(m));
        if (add.length) set({ powerMarks: [...have, ...add].sort((a, b) => a - b) });
      },

      resetSave: () => set({ state: freshState(gameNow()), screen: 'home', reward: null, rewardEquips: [], equipPick: null, lastSeenPower: null, powerMarks: [] }),
      exportSave: () => JSON.stringify(get().state, null, 2),
      importSave: json => {
        let raw: unknown;
        try { raw = JSON.parse(json); } catch { return 'JSON không đọc được'; }
        if (!raw || typeof raw !== 'object') return 'Save phải là một object';
        set({ state: migrate(raw, gameNow()), screen: 'home', reward: null, rewardEquips: [], equipPick: null });
        return null;
      }
    }),
    {
      // Save máy theo nhân vật ('nxt-save:<roleId>', nhân vật cũ dùng lại 'nxt-save'); enterRole đổi tên rồi nạp lại.
      name: roleScopedKey(SAVE_BASE),
      version: STATE_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: s => ({ state: s.state, lastSeenPower: s.lastSeenPower, powerMarks: s.powerMarks }),
      // Save v1 (zustand version 1) là { gold, levels, lineup, ... }; v2 trở đi là { state: PlayerState }.
      migrate: (persisted, version) => {
        const p = persisted as { state?: unknown } | null;
        const raw = version >= 2 && p && typeof p === 'object' && 'state' in p ? p.state : persisted;
        return { state: migrate(raw, gameNow()) } as Partial<GameStore>;
      },
      // Save cùng version vẫn qua migrate (normalize không đổi save hợp lệ): bản dev bị HMR có thể ghi state hình cũ
      // kèm version mới, và save sửa tay qua DevPanel cũng được lọc như save cũ.
      merge: (persisted, current) => {
        const p = persisted as { state?: unknown; lastSeenPower?: unknown; powerMarks?: unknown } | null;
        if (!p || typeof p !== 'object' || !('state' in p)) return current;
        keepNewerSave(p);
        return { ...current, state: migrate(p.state, gameNow()), ...powerSaved(p) };
      }
    }
  )
);

/**
 * Save máy do bản game mới hơn ghi (bản cũ chạy lại, ví dụ cache cũ): migrate bỏ nhánh bản này không biết rồi persist ghi đè, nên
 * chép nguyên save sang khóa riêng `<khóa save>:newer-v<v>` trước (một lần mỗi v) để bản mới đọc lại được, và báo trong console.
 */
function keepNewerSave(persisted: { state?: unknown }): void {
  const v = newerSave(persisted.state);
  if (v === null) return;
  try {
    const key = `${roleScopedKey(SAVE_BASE)}:newer-v${v}`;
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(persisted));
    console.error(`Save máy v${v} mới hơn bản game (STATE_VERSION ${STATE_VERSION}), đã chép giữ ở ${key}`);
  } catch {
    // localStorage đầy hay bị chặn: không chép được thì thôi, vẫn chạy như cũ.
  }
}

// Đồng bộ server: không có API_URL thì startSync không làm gì. Có thì đăng nhập khách, lấy state server làm nguồn thật
// (thay save máy), chạy lại các lệnh còn chờ từ lần trước rồi gửi tiếp.
// (ghép), thứ tự lúc mở app:
//   1. Lịch sự kiện admin đặt tay (net/live.ts): áp ngay bản đã lưu, hỏi server, đổi thì áp lại (cùng lịch với PlayerActor).
//   2. Quay về từ trang đăng nhập Google, Apple, Zalo (?oauth=): xử lý trước sync để đổi tài khoản không gửi nhầm hàng đợi cũ.
//   3. Chuyển save máy lên server một lần (net/import.ts) trước startSync, để state server mới tạo không đè mất tiến độ máy.
//   4. startSync, rồi số liệu (net/track.ts).
// Bước 3 và 4 chạy khi đã chọn nhân vật (enterRole: màn Chọn máy chủ, chạm màn chào vào nhân vật lần
// trước). authBoot xong khi qua bước 2 (màn chào chờ để mở lại bảng đăng nhập khi Google lỗi). appBoot xong khi đã vào nhân vật và
// startSync chạy (bản offline: ngay sau bước 2); App.tsx chờ nó rồi mới xử lý thanh toán web quay về (?pay=) và gửi lại đăng ký
// web push.
export let appBoot: Promise<void> = Promise.resolve();
export let authBoot: Promise<void> = Promise.resolve();
let bootDone: () => void = () => undefined;
/** Server vừa từ chối nhân vật (role.ts onRoleRejected): enterRole báo lỗi thay vì vào game. */
let roleRejected: string | null = null;
/** Nhân vật đã nạp save và startSync trong lần mở trang này. */
let enteredRole: string | null = null;
/** Chờ kết nối tối đa chừng này trước khi vào game (mạng chậm thì vào bằng save máy, sync chạy tiếp ở nền). */
const ENTER_WAIT_MS = 10000;

if (typeof window !== 'undefined') {
  setLiveEvents(currentLive()?.events ?? null);
  onLive(live => setLiveEvents(live?.events ?? null));
  startLiveRefresh();
  appBoot = new Promise<void>(resolve => { bootDone = resolve; });
  authBoot = (async () => {
    const oauth = await handleOAuthReturn();
    // Bấm Google ở bảng của màn chào (LoginPanel): vào màn Chọn máy chủ (bản offline: Nhà), lỗi thì màn chào mở lại bảng kèm lỗi;
    // bấm ở màn Tài khoản thì về màn đó.
    if (oauth && takeOAuthFromTitle()) {
      if (oauth.kind === 'error') setTitleLoginError(oauth.message);
      else if (oauth.kind === 'conflict') useGame.getState().go('account');
      else { setLoginChoice('account'); enterAfterLogin(); }
    } else if (oauth) useGame.getState().go('account');
  })();
  void authBoot.catch(() => undefined).then(() => {
    if (!serverMode()) { bootDone(); return; }
    // Mở thẳng vào trong game (?skip=title, quay về màn Tài khoản sau OAuth): vào nhân vật lần trước, chưa có thì chọn máy chủ.
    const g = useGame.getState();
    if (g.screen === 'title' || g.screen === 'server_select') return;
    const role = lastRole();
    if (!role) { g.go('server_select'); return; }
    enterRole(role).catch(() => useGame.getState().go('server_select'));
  });
  // Server từ chối nhân vật (403 role_invalid hay role_blocked) ở bất kỳ request nào: về màn Chọn máy chủ kèm lời báo.
  onRoleRejected(code => {
    const text = serverCodeText(code, currentRoleName());
    roleRejected = text;
    if (code === 'role_invalid') { forgetRole(); enteredRole = null; }
    setServerNotice(text);
    const g = useGame.getState();
    if (g.screen !== 'title' && g.screen !== 'server_select') g.go('server_select');
  });
  startTracking();
}

/** Tên máy chủ của nhân vật đang chọn (cho câu báo). */
function currentRoleName(): string {
  return lastRole()?.serverName ?? '';
}

/** Sau khi chọn cách vào game ở màn chào (Đăng nhập, Đăng ký, Google, Chơi ngay): có máy chủ thì chọn máy chủ, không thì vào Nhà. */
export function enterAfterLogin(): void {
  useGame.getState().go(serverMode() ? 'server_select' : 'home');
}

/** Nạp save máy của nhân vật đang chọn: đổi tên khóa persist rồi rehydrate; chưa có save thì bắt đầu từ save mới. */
async function switchSave(): Promise<void> {
  const name = roleScopedKey(SAVE_BASE);
  if (useGame.persist.getOptions().name === name) return;
  let have = false;
  try { have = localStorage.getItem(name) !== null; } catch { have = false; }
  useGame.persist.setOptions({ name });
  if (have) await useGame.persist.rehydrate();
  else useGame.setState({ state: freshState(gameNow()), lastSeenPower: null, powerMarks: [], reward: null, rewardEquips: [], equipPick: null });
}

/**
 * Vào nhân vật role (màn Chọn máy chủ, chạm màn chào). Ghi 'nxt-role', nạp save máy và hàng đợi của nhân vật, chuyển
 * save máy lên server nếu là nhân vật đầu tiên, startSync rồi chờ state server (tối đa ENTER_WAIT_MS). Xong thì người gọi vào Nhà;
 * cổng tuổi, Xưng danh, tutorial do App.tsx tự hiện theo state. Server từ chối nhân vật thì ném lỗi kèm lời báo.
 * Đã startSync với nhân vật khác trong lần mở trang này thì ghi nhân vật mới rồi tải lại trang (màn chào tự vào lại).
 */
export async function enterRole(role: StoredRole): Promise<void> {
  if (syncStarted() && enteredRole !== null && enteredRole !== role.roleId) {
    setCurrentRole(role);
    setEnterOnLoad();
    location.reload();
    return new Promise<void>(() => undefined);
  }
  setCurrentRole(role);
  await switchSave();
  enteredRole = role.roleId;
  roleRejected = null;
  if (apiEnabled()) {
    const run = (async () => {
      if (role.first) {
        const imported = await maybeImportLocal();
        if (imported) useGame.setState({ notice: importMessage(imported) });
      }
      await startSync({ getState: () => useGame.getState().state, replaceState: state => useGame.setState({ state }) });
      // Nhóm thử nghiệm A/B sau khi có phiên (net/experiments.ts); lỗi hay offline thì mọi thử nghiệm là control.
      void loadExperiments();
    })();
    await Promise.race([run.catch(() => undefined), new Promise<void>(r => setTimeout(r, ENTER_WAIT_MS))]);
    if (roleRejected) {
      const msg = roleRejected;
      roleRejected = null;
      throw new Error(msg);
    }
  }
  bootDone();
}

// Mở phiên trận

/** Xóa mọi trận chế độ riêng; start* đặt lại đúng một trường. */
const NO_BATTLE = {
  battleDungeon: null, battleTower: null, battlePuzzle: null, battleElite: null, battleGate: null, battleBoss: null, battleArena: null
} satisfies Partial<GameStore>;

let battleSeq = 0;

/** Chạy thử start_battle trên state máy, không ghi gì: lỗi chắc chắn (hết vé, chưa mở) báo ngay ở màn đang đứng. */
function tryOpen(spec: BattleSpec): string | null {
  const now = gameNow();
  const r = apply(useGame.getState().state, { kind: 'start_battle', spec }, cmdCtx({ now, seed: hashSeed(now, Math.random()) }, DEV));
  return r.ok ? null : r.error;
}

/** Gửi start_battle cho spec với key mới. Phản hồi tới khi người chơi đã rời trận hay đã mở lần khác thì bỏ. */
function openBattle(spec: BattleSpec): void {
  const key = ++battleSeq;
  useGame.setState({ battleOpen: { key, spec, status: 'pending' } });
  const done = (patch: Partial<GameStore>) => { if (useGame.getState().battleOpen?.key === key) useGame.setState(patch); };
  useGame.getState().dispatchAsync({ kind: 'start_battle', spec }).then(
    r => done(sessionOpened(key, spec, r)),
    (e: unknown) => done({ battleOpen: { key, spec, status: 'error', error: e instanceof Error ? e.message : String(e) } })
  );
}

/**
 * Phiên mở xong: dựng BattleInput bằng battleInputFor trên state sau lệnh (state server khi có backend). Giữ Cổng, Săn Boss,
 * Đấu trường lấy lượt từ meta của lệnh cũ như trước (ải gốc, tuần, máu boss, đối thủ) cho HUD và màn kết quả.
 */
function sessionOpened(key: number, spec: BattleSpec, r: ApplyResult): Partial<GameStore> {
  const fail = (error: string): Partial<GameStore> => ({ battleOpen: { key, spec, status: 'error', error } });
  if (!r.ok) return fail(r.error);
  const m = r.result.meta ?? {};
  if (m['rejected'] === true) return fail(String(m['reason'] ?? 'Không mở được trận'));
  const session = r.state.battle.session;
  if (!session) return fail('Máy chủ chưa mở phiên trận');
  const fields: Partial<GameStore> = {};
  if (spec.mode === 'gate') {
    fields.battleGate = { difficulty: spec.difficulty, stage: Number(m['stage'] ?? 1), week: Number(m['week'] ?? 0), seed: session.seed };
  } else if (spec.mode === 'boss') {
    fields.battleBoss = {
      boss: String(m['boss'] ?? spec.boss), stage: Number(m['stage'] ?? 1), maxHp: Number(m['maxHp'] ?? 1), hp: Number(m['hp'] ?? 1), seed: session.seed
    };
  } else if (spec.mode === 'arena') {
    const run = r.state.arena.run;
    const opponent = arenaRunOpponent(r.state, defaultContent());
    if (!run || !opponent) return fail('Không dựng được đối thủ');
    fields.battleArena = { slot: run.slot, seed: session.seed, opponent };
  }
  let input: BattleInput;
  try { input = battleInputFor(r.state, session, defaultContent()); } catch (e) { return fail(e instanceof Error ? e.message : String(e)); }
  return { ...fields, battleOpen: { key, spec, status: 'ready', session, input } };
}

// Bản dev: gắn store lên window để thử từ console (window.__game.getState().openHero('lu_bo')).
if (DEV && typeof window !== 'undefined') (window as unknown as { __game: typeof useGame }).__game = useGame;

// Selector và tiện ích
export const selState = (s: GameStore) => s.state;
export const selGold = (s: GameStore) => s.state.items['vang'] ?? 0;

/** Lượt chiêu mộ miễn phí còn trong ngày ở mọi banner đang mở (chấm đỏ của Chiêu Mộ ở NavBar và màn Nhà). */
export function freePulls(state: PlayerState, now = gameNow()): number {
  const c = defaultContent();
  let n = 0;
  for (const b of c.gacha.banners) if (b.freeDaily && bannerOpen(b, now)) n += gachaStatus(state, b.id, { now, content: c, ext: clientServerExt() })?.free ?? 0;
  return n;
}
export const heroLevel = (state: PlayerState, heroId: string) => state.heroes[heroId]?.level ?? 1;

/** Bảng cấp tướng { heroId: level } cho các màn hiện số cấp. Bọc trong useMemo theo state.heroes. */
export function levelsOf(heroes: Readonly<Record<string, HeroState>>): Record<string, number> {
  return Object.fromEntries(Object.entries(heroes).map(([id, h]) => [id, h.level]));
}

/** Bonus Thiên Thư Lục cho mọi tướng của người chơi. Bọc trong useMemo theo state.heroes. */
export function codexBonusOf(state: PlayerState) {
  const content = defaultContent();
  return codexBonus(codexPoints(state, content), content.progression);
}

/**
 * Lực chiến của một tướng để hiện ở lưới Tướng và màn chi tiết (cùng một cách tính):
 * đang trên sân thì tính cùng đội (trận pháp, duyên, nội tại đồng đội), không thì đứng một mình với bonus Lục.
 * Tướng chưa sở hữu tính ở cấp 1, sao khởi điểm, không bonus.
 */
export function heroPower(state: PlayerState, heroId: string): number {
  return powerOf(heroStatsOf(state, heroId, undefined, true));
}

/**
 * Chỉ số của tướng theo cùng cách tính với heroPower. team ghi thì dùng lại đội đã dựng (đỡ dựng lại). forPower: chỉ số để tính lực
 * chiến (powerStats, cộng quy đổi nội tại bộ 4 món), không dùng để hiện chỉ số.
 */
function heroStatsOf(state: PlayerState, heroId: string, team: UnitInput[] = state.heroes[heroId] ? lineupInput(state) : [], forPower = false): Stats {
  const calc = forPower ? powerStats : unitStats;
  const mine = team.find(u => u.heroId === heroId);
  if (mine) return calc(mine, team, content);
  const self = soloInput(state, heroId);
  return calc(self, [self], content);
}

/**
 * Một tướng đứng một mình (không trận pháp, duyên): heroInput của @nxt/core (cấp hiệu dụng có Cộng Hưởng, sao, thức tỉnh, Siêu Việt,
 * bonus Lục, trang bị, Bảo Vật). Tướng chưa sở hữu tính ở cấp 1, sao khởi điểm, không bonus. level ghi thì thay cấp (màn chi tiết
 * xem trước cấp sau).
 */
export function soloInput(state: PlayerState, heroId: string, level?: number): UnitInput {
  if (!state.heroes[heroId]) return { heroId, cell: 0, level: level ?? 1, bonus: [] };
  return heroInput(state, heroId, 0, defaultContent(), undefined, level);
}

/** Đội hình (mặc định đội chiến dịch) dạng đầu vào cho sim: heroInput của từng tướng (chuyển vào @nxt/core để core dùng chung). */
export function lineupInput(state: PlayerState, lineup: readonly Slot[] = state.lineups.campaign): UnitInput[] {
  return teamInputOf(state, lineup, defaultContent());
}

// Lực chiến sống
// dispatch chụp lực chiến đội và lực chiến tướng trước và sau mỗi lệnh làm đổi sức mạnh, đổi thì phát powerChange.
// Không thêm luật: lực chiến tính bằng powerOf, unitStats của @nxt/sim như heroPower và teamPower ở các màn.
// Dải lực chiến (PowerToast), hạt bay (PowerFlight), số bánh xe (PowerNumber) nghe sự kiện này.

/** Bốn dòng chỉ số của bảng dưới dải lực chiến (Máu, Công, Thủ, Tốc). Giá trị là phần chênh. */
export type PowerStatKey = 'hp' | 'atk' | 'def' | 'spd';
export type PowerStats = Record<PowerStatKey, number>;
export const POWER_STAT_KEYS: readonly PowerStatKey[] = ['hp', 'atk', 'def', 'spd'];
/** Khung chữ nhật theo tọa độ màn (getBoundingClientRect) của chỗ người chơi vừa bấm. */
export interface PowerRect { x: number; y: number; w: number; h: number }

export interface PowerChange {
  /** team là lực chiến đội chiến dịch đổi; hero là chỉ lực chiến một tướng đổi (tướng không trên sân). */
  scope: 'team' | 'hero';
  /** Tướng của lệnh (null với lệnh chung như Thiên Thư Lục, Cộng Hưởng gỡ ô). */
  heroId: string | null;
  from: number;
  to: number;
  /** Phần chênh Máu, Công, Thủ, Tốc của đội (scope team) hoặc của tướng (scope hero). */
  stats: PowerStats;
  /** Nút vừa bấm gây ra lệnh; null khi không biết (lệnh từ code, bấm quá lâu trước đó). */
  sourceRect: PowerRect | null;
  cause: Command['kind'];
}

/** Lệnh có thể làm đổi lực chiến. Lệnh khác không tốn công tính. */
const POWER_CMDS: ReadonlySet<Command['kind']> = new Set<Command['kind']>([
  'level_up', 'level_up_max', 'breakthrough', 'star_up', 'awaken', 'reset_hero', 'unlock_hero', 'claim_codex',
  'place', 'remove', 'set_lineup', 'equip', 'unequip', 'equip_best', 'unequip_all', 'enhance', 'transfer_plus',
  'resonance_set', 'artifact_unlock', 'artifact_upgrade', 'transcend', 'ascend_hero', 'hero_transfer',
  // Linh Thú đang mang cộng lực chiến đội.
  'pet_starter', 'pet_level_up', 'pet_star_up', 'pet_equip'
]);

interface PowerSnap { heroId: string | null; team: number; teamStats: PowerStats; hero: number; heroStats: PowerStats }

const zeroStats = (): PowerStats => ({ hp: 0, atk: 0, def: 0, spd: 0 });
function addStats(into: PowerStats, s: Stats, sign = 1): PowerStats {
  for (const k of POWER_STAT_KEYS) into[k] += s[k] * sign;
  return into;
}

/** Tướng mà lệnh nhắm tới: heroId của lệnh, hoặc chủ của món trang bị. */
function powerHeroOf(state: PlayerState, cmd: Command): string | null {
  if ('heroId' in cmd && typeof cmd.heroId === 'string') return cmd.heroId;
  if (cmd.kind === 'unequip' || cmd.kind === 'enhance') return state.equipment[cmd.equipId]?.owner ?? null;
  if (cmd.kind === 'transfer_plus') return state.equipment[cmd.to]?.owner ?? null;
  return null;
}

function powerSnapshot(state: PlayerState, heroId: string | null): PowerSnap {
  const team = lineupInput(state);
  const teamStats = zeroStats();
  let teamPow = 0;
  for (const u of team) {
    const st = unitStats(u, team, content);
    teamPow += powerOf(powerStats(u, team, content));
    addStats(teamStats, st);
  }
  // Linh Thú đang mang (petPower) cộng vào lực chiến đội như arenaPower của core.
  teamPow += teamPetPower(state, defaultContent());
  const hs = heroId ? heroStatsOf(state, heroId, state.heroes[heroId] ? team : []) : null;
  const hp = heroId && hs ? powerOf(heroStatsOf(state, heroId, state.heroes[heroId] ? team : [], true)) : 0;
  return { heroId, team: teamPow, teamStats, hero: hp, heroStats: hs ? addStats(zeroStats(), hs) : zeroStats() };
}

type PowerListener = (e: PowerChange) => void;
const powerListeners = new Set<PowerListener>();
/** Nghe sự kiện lực chiến đổi; trả hàm gỡ. */
export function onPowerChange(fn: PowerListener): () => void {
  powerListeners.add(fn);
  return () => { powerListeners.delete(fn); };
}

// Chỗ bấm gần nhất: nút (hoặc phần tử có data-power-source) dưới ngón tay lúc pointerdown, còn hiệu lực khi ngón còn giữ
// (giữ để lên cấp) và thêm một chút sau khi nhả (nút xác nhận trong hộp thoại chạy lệnh ở click).
const PRESS_TTL = 1200;
let press: { rect: PowerRect; at: number; down: boolean } | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', e => {
    const el = e.target instanceof Element ? e.target.closest('[data-power-source],button,[role="button"]') : null;
    if (!el) { press = null; return; }
    const r = el.getBoundingClientRect();
    press = { rect: { x: r.left, y: r.top, w: r.width, h: r.height }, at: performance.now(), down: true };
  }, { capture: true, passive: true });
  const up = () => { if (press?.down) { press.down = false; press.at = performance.now(); } };
  window.addEventListener('pointerup', up, { capture: true, passive: true });
  window.addEventListener('pointercancel', up, { capture: true, passive: true });
}
function pressRect(): PowerRect | null {
  return press && (press.down || performance.now() - press.at < PRESS_TTL) ? press.rect : null;
}

function emitPowerChange(cmd: Command, a: PowerSnap, b: PowerSnap) {
  if (!powerListeners.size) return;
  const team = Math.round(b.team) !== Math.round(a.team);
  const hero = !team && a.heroId !== null && Math.round(b.hero) !== Math.round(a.hero);
  if (!team && !hero) return;
  const e: PowerChange = {
    scope: team ? 'team' : 'hero', heroId: a.heroId,
    from: Math.round(team ? a.team : a.hero), to: Math.round(team ? b.team : b.hero),
    stats: team ? diffStats(b.teamStats, a.teamStats) : diffStats(b.heroStats, a.heroStats),
    sourceRect: pressRect(), cause: cmd.kind
  };
  for (const fn of [...powerListeners]) fn(e);
}
function diffStats(b: PowerStats, a: PowerStats): PowerStats {
  const d = zeroStats();
  for (const k of POWER_STAT_KEYS) d[k] = b[k] - a[k];
  return d;
}

/** Đọc phần lực chiến của save máy (lastSeenPower, powerMarks); hỏng thì bỏ qua. */
function powerSaved(p: { lastSeenPower?: unknown; powerMarks?: unknown }): Partial<GameStore> {
  const out: Partial<GameStore> = {};
  if (typeof p.lastSeenPower === 'number' && Number.isFinite(p.lastSeenPower)) out.lastSeenPower = p.lastSeenPower;
  if (Array.isArray(p.powerMarks)) out.powerMarks = p.powerMarks.filter((m): m is number => typeof m === 'number' && Number.isFinite(m));
  return out;
}

/** Lực chiến đội chiến dịch (cùng cách tính với teamPower ở các màn). */
export function campaignPower(state: PlayerState): number {
  return powerSnapshot(state, null).team;
}
