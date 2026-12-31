// Ngữ cảnh truyền vào apply: thời gian, ngẫu nhiên có seed, nội dung game. Không đọc Date.now hay Math.random trong core.
import type { PetInput, UnitInput } from '@nxt/sim';
import type { Content, Rng } from '@nxt/sim';
import type {
  ArenaData, ArtifactData, BossData, CampaignData, ChestDef, CodesData, DungeonData, EconomyDef, EliteData, EquipData, EventsData, ExpeditionData, FactionTowerData, GachaData, EndlessData, GateData, IdleData,
  GuildData, ItemDef, LegalData, LoginData, MailData, PassData, ProductData, ReleaseData, SeasonData, ProgressionData, PuzzleData, QuestData, ResonanceData, Reward, ShopData, TowerData, UnlockData, VipData
} from '@nxt/data';
import type { ArenaRun, BorrowedUnit, Slot } from './state';
import type { ArenaSeatFoe } from '@nxt/data';
import type { ExperimentVariants } from './net-experiments';
import type { DuelExt } from './features/duel';
import type { UgcExt } from './features/ugc';
import type { MarketExt } from './features/market';
import type { DormExt } from './features/dorm';
import type { PiecesExt } from './features/ghep-tranh';

export interface GameContent {
  sim: Content;
  heroOrder: readonly string[];
  items: Readonly<Record<string, ItemDef>>;
  chests: Readonly<Record<string, ChestDef>>;
  economy: EconomyDef;
  progression: ProgressionData;
  gacha: GachaData;
  equipment: EquipData;
  idle: IdleData;
  maxStage: number;
  /** Vàng thưởng gốc của ải (đã nhân boss). */
  stageGold: (stage: number) => number;
  stageIsBoss: (stage: number) => boolean;
  /** Chương của ải (ải dưới 1 tính là chương 1, ải vượt MAX_STAGE tính là chương cuối). */
  stageChapter: (stage: number) => number;
  /** Thưởng lần đầu qua ải ngoài vàng (kim cương). */
  stageFirstClear: (stage: number) => Reward;
  /** Chiến dịch: số ải mỗi chương, rương mốc từng chương (chapters.json). */
  campaign: CampaignData;
  /** Mở khóa tính năng theo ải đã qua (unlocks.json), đọc qua isUnlocked của unlocks.ts. */
  unlocks: UnlockData;
  /** Nhiệm vụ ngày, mốc Hoạt Động, thành tựu, Việc Công Ty. */
  quests: QuestData;
  /** Lịch đăng nhập 7 ngày và lịch tháng. */
  login: LoginData;
  /** Hộp thư và thư hệ thống. */
  mail: MailData;
  /** Giftcode offline đã băm. */
  codes: CodesData;
  /** Cửa hàng. */
  shops: ShopData;
  /** Phó bản tài nguyên. */
  dungeons: DungeonData;
  /** Tháp Thiên Thư chính và Tháp Phe. */
  tower: TowerData;
  factionTowers: FactionTowerData;
  /** Thử Thách Trận Pháp. */
  puzzles: PuzzleData;
  /** Phó bản tinh anh. */
  elite: EliteData;
  /** Giữ Cổng Thiên Thư. */
  gate: GateData;
  /** Ải Vô Tận theo mùa. */
  endless: EndlessData;
  /** Săn Boss bản offline. */
  boss: BossData;
  /** Đấu trường bản bot. */
  arena: ArenaData;
  /** Đi Công Tác, Cộng Hưởng Thiên Thư, Bảo Vật. */
  expedition: ExpeditionData;
  resonance: ResonanceData;
  artifacts: ArtifactData;
  /** Sự kiện, gói nạp, VIP, Pass Mùa. */
  events: EventsData;
  products: ProductData;
  vip: VipData;
  pass: PassData;
  /** Lịch mùa chung (season.ts), overrides do applyLiveEvents chép từ live:events seasons. */
  season: SeasonData;
  /** Nội dung hẹn giờ theo mùa (data release.ts), overrides do applyLiveEvents chép từ live:events release. */
  release: ReleaseData;
  /** Bang. */
  guild: GuildData;
  /** Điều khoản và tuổi. */
  legal: LegalData;
  defaultLineup: readonly Slot[];
}

export interface Ctx {
  /** Mili giây epoch, do client hoặc server cấp. */
  now: number;
  rng: Rng;
  content: GameContent;
  /** Bật lệnh dev_*. Chỉ client bản dev. */
  dev?: boolean;
  /**
   * Xác nhận người chơi vừa xem xong quảng cáo thưởng ở vị trí placement. Client cấp theo kết quả SDK (là quảng cáo giả),
   * server kiểm chứng bằng callback của mạng quảng cáo. Không có hàm thì coi như chưa xem.
   */
  ad?: (placement: AdPlacement) => boolean;
  /**
   * Xác nhận đã thanh toán xong gói product (grant_product). Client dev giả lập (store dispatch opts.purchased)
   * nối RevenueCat, server kiểm biên lai. Không có hàm thì coi như chưa trả.
   */
  purchase?: (product: string) => boolean;
  /**
   * Server bật. Lệnh nộp kết quả trận trực tiếp (win_stage, dungeon_win, tower_win, elite_win, gate_submit, boss_submit,
   * arena_submit, battle_end) bị từ chối (battleGuard của reducers/battle.ts), chỉ submit_battle được trao thưởng trận.
   * Client offline không bật nên chơi như cũ.
   */
  strictBattle?: boolean;
  /** Lệnh hệ thống (system_mail, arena_defended) chỉ chạy khi bật. Chỉ PlayerActor.system của server bật. */
  system?: boolean;
  /**
   * Dữ liệu server lấy từ Durable Object khác trước khi chạy lệnh (hook prepare của apps/api objects/hooks). Client
   * không có: reducer phải chạy được khi thiếu (bản offline, bot). Mỗi trường do một task giữ.
   */
  ext?: ServerExt;
}

/** Đối thủ thật của Đấu trường: người chơi khác, đội phòng thủ đã chụp, điểm lúc tìm. */
export type ArenaRival = NonNullable<ArenaRun['rival']>;

/**
 * Dữ liệu bậc thang từ Durable Object ArenaLadder (điền đọc). Thiếu thì core chạy
 * bậc thang bản offline (bot theo ghế, hạng trong state). Có ext mà thiếu một trường thì lệnh cần trường đó bị từ chối hay bỏ
 * qua theo ghi chú từng trường.
 */
export interface ArenaSeatsExt {
  /** Hạng hiện tại của người chơi trên bảng server (0 là chưa vào). */
  rank: number;
  /** Bộ đối thủ DO dựng bằng seatTargets(rank, seed) (arena_refresh, arena_submit, submit_battle của lượt arena). */
  foes?: ArenaSeatFoe[];
  /** arena_fight: chủ ghế mục tiêu lúc khóa; null là ghế không còn ở trên mình (lệnh từ chối, client làm mới). */
  lock?: ArenaSeatFoe | null;
  /** Nộp lượt: kết quả đổi chỗ DO đã quyết (swapped false là thua hoặc mục tiêu không còn ở trên). */
  result?: { rank: number; swapped: boolean };
  /** Hạng chụp lúc chốt thưởng ngày của các khóa seatDayKey chưa nhận (cũ trước). Thiếu thì không trả thưởng ngày lần này. */
  daily?: { day: string; rank: number }[];
  /** Hạng chụp lúc hết mùa cho claim_arena_season (mùa season). */
  seasonEnd?: { season: number; rank: number };
}

/** Dữ liệu ngoài PlayerState mà server cấp cho lệnh. */
export interface ServerExt {
  /**
   * Đấu trường thật (api-arena-real): đối thủ thật cùng khoảng điểm cho lệnh dựng lại bộ đối thủ (arena_refresh, arena_submit
   * và submit_battle của lượt arena), tối đa số ô; reducer xếp vào ô dễ, vừa, khó theo điểm (slot, line của ứng viên bị bỏ qua),
   * ô thiếu thì bù bot. Thiếu trường thì cả ba bot như cũ. Đội là đội phòng thủ đã chụp (UnitInput đã tính sẵn chỉ số),
   * playerId để server cập nhật điểm bên phòng thủ.
   */
  arena?: { candidates: ArenaRival[]; seats?: ArenaSeatsExt };
  /** Boss thế giới (api-world-boss): máu chung hiện tại của boss hôm nay. Thiếu thì Săn Boss chạy bản offline. */
  worldBoss?: { boss: string; day: string; maxHp: number; hp: number; killed: boolean };
  /**
   * Bang: bang người chơi đang ở lúc chạy lệnh bang (guild_*, start_battle và submit_battle chế độ guild_boss).
   * boss là Boss Bang hôm nay (máu chung ở GuildActor), request là yêu cầu xin mảnh mà guild_donate nhắm tới (đã kiểm cùng bang).
   * Thiếu trường thì lệnh bang bị từ chối (offline không có bang).
   */
  guild?: {
    id: string;
    level: number;
    boss?: { boss: string; day: string; maxHp: number; hp: number; killed: boolean };
    request?: { id: string; playerId: string; heroId: string; need: number; got: number; mine: number };
  };
  /**
   * friendIds là danh sách bạn hiện tại (friend_heart_send kiểm); borrow là tướng mượn đã chụp cho
   * start_battle có spec.borrow (null là không mượn được: không còn là bạn hay người lạ, tướng không còn ở ô trợ giúp).
   */
  friends?: { friendIds?: string[]; borrow?: BorrowedUnit | null };
  /**
   * Ô bang chiến người chơi đánh (start_battle, submit_battle mode guild_war). defender là đội phòng thủ đã chụp
   * của ô; attacksLeft là lượt còn hôm nay (trước lượt này); prevStars là sao cao nhất ô đã bị lấy. null là không đánh được
   * (sai cặp, hết lượt, ngoài giai đoạn đánh, ô không thuộc bang đối thủ). defender.extra (đội 2, 3) chỉ có ở cặp vòng cuối mùa: có là lượt ba đội.
   */
  guildWar?: { war: string; cell: string; defender: { playerId: string; name: string; team: UnitInput[]; extra?: UnitInput[][]; pet?: PetInput }; attacksLeft: number; prevStars: number } | null;
  /**
   * Trận người chơi dự đoán (summit_predict). open là còn nhận; placed là đã đặt trận này rồi; own là người
   * chơi đá trận này (không được đoán trận của chính mình, open cũng false).
   */
  summit?: { match: { id: string; open: boolean; placed: boolean; own?: boolean } | null };
  /** Mã quà do admin tạo: redeem_code tra D1 trước. Thiếu thì dùng bảng mã băm offline như cũ. */
  giftcode?: { code: string; reward: Reward; title?: string } | { code: string; error: string };
  /** Nhóm thử nghiệm A/B của người chơi (net-experiments.ts): grant_product đọc ngưỡng Nạp Đầu. Thiếu là control. */
  experiments?: ExperimentVariants;
  /**
   * Api-servers, hook role-name: tên trong name_start hay set_profile đã có nhân vật khác dùng trong cùng cụm (D1 roles,
   * không phân biệt hoa thường). true thì core từ chối đổi tên. Thiếu là không kiểm (offline).
   */
  nameTaken?: boolean;
  /**
   * UR mở theo tuổi máy chủ: máy chủ của nhân vật. now < urOpenAt (ms, serverUrOpenAt của @nxt/data) thì Banner Tuần
   * khóa UR: tỷ lệ UR dồn về SSR, không ra UR qua pity, không đếm pity UR (lockWeeklyUr ở reducers/weekly.ts). Thiếu là không khóa.
   */
  server?: { id: string; urOpenAt: number };
  /**
   * Boss Sự Kiện điền, core-boss đọc: phần trăm máu chung cả máy chủ đã mất (nguyên 0 tới 100) của
   * lượt đang chạy, theo id sự kiện. event_boss_claim từ chối khi thiếu (offline không nhận mốc máu chung).
   */
  eventBoss?: Record<string, { run: string; pct: number }>;
  /** Người được gọi ở comeback_call (bạn bè hay cùng bang); null là không phải, core từ chối. */
  comeback?: { target: { id: string; name: string; lastSeen: number } | null };
  /** Đội người thật cùng số trận thắng trong tuần (hook duel của apps/api); null là chưa có ai. */
  duel?: DuelExt;
  /** Chỗ đăng đề và đề đang giải (hook ugc của apps/api). */
  ugc?: UgcExt;
  /** Sạp hàng xóm, kết quả giành và trông hộ (hook market của apps/api). */
  market?: MarketExt;
  /** Khu của bạn đã nhận lượt tưới, sticker chưa (hook dorm của apps/api). */
  dorm?: DormExt;
  /** Lời xin mảnh tranh (hook pieces của apps/api). */
  pieces?: PiecesExt;
}

/** Vị trí quảng cáo thưởng. */
export type AdPlacement = 'idle_double';
