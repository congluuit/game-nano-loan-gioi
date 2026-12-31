// PlayerState v2: toàn bộ dữ liệu người chơi, dùng chung client và server.
// Dùng: profile, items, heroes.level, lineups.campaign, campaign.cleared, idle, story, settings, daily.
// V3: dùng đủ HeroState, thêm codex và heroReset. (v4) đổi nhánh gacha (pity theo nhóm, Ước Nguyện).
// V5: dùng equipment và HeroState.equip, thêm equipBag.
// V6: chiến dịch 10 chương x 30 ải: campaign.cleared đổi thang (migrate quy đổi từ 5 x 10), dùng campaign.chestsClaimed.
// V7: đổi hình nhánh quests, login, mail (trước đó luôn rỗng, migrate dựng lại từ đầu).
// V8: dùng dungeons, thêm shops và tickets.
// V9: dùng tower và lineups.tower, thêm tower.factionLineups và nhánh puzzle.
// V10: dùng campaign.eliteStars, thay campaign.eliteCleared (chưa từng dùng) bằng campaign.eliteChests.
// V11: dùng gate (thêm bestWaves, runs, run) và lineups.defenseGate (khóa đội 'gate' của lineups.ts).
// V13: đổi nhánh arena (Đấu trường bản bot: mùa, điểm, đối thủ đã làm mới, lịch sử, lượt) và dùng lineups.defense (khóa đội 'defense').
// V12: đổi nhánh boss (Săn Boss bản offline: ngày, máu chốt, cộng dồn, mốc, kỷ lục, lượt) và dùng lineups.boss (khóa đội 'boss').
// V14: đổi nhánh expeditions (Đi Công Tác: bảng đơn theo ngày, lượt đang đi), dùng resonance (ô Cộng Hưởng), HeroState.artifactLv
// (Bảo Vật) và HeroState.transcend (Siêu Việt).
// V15: đổi hình entitlements (Thẻ Tháng, Quỹ, Nạp Đầu, VIP, lượt mua, Pass) và events (tiến độ sự kiện theo id); hai nhánh
// trước đó chưa từng dùng nên migrate dựng lại.
// V16: thêm nhánh battle (phiên trận do start_battle mở, submit_battle nộp và server chạy lại sim để xác thực).
// V17: thêm nhánh guild (bang của người chơi, server đồng bộ), legal (chấp nhận điều khoản, tuổi), account
// (cờ chuyển save local lên server).
// V19: đổi Đấu trường sang bậc thang: arena.rank, bestRank, seatDay, foes, run.target dùng thật; điểm, offer, rivals giữ kiểu cũ.
// Các nhánh khác khai báo kiểu sẵn nhưng để trống, phase sau điền.
// Thêm nhánh mới thì tăng STATE_VERSION và viết migrate.
import type { VirtualMark } from './net-virtual';
import type { EndlessState, IntimacyState, PinpullState, RookieState } from './state-dot4';
import type { FeatureState } from './features';
import type { EventGameState } from './features/event-game';
export type { EndlessState, HeroIntimacy, IntimacyState, PinpullState, RookieState } from './state-dot4';
import type { Bonus, PetInput, UnitInput } from '@nxt/sim';
import type { ArenaOfferBase, ArenaOpponent, ArenaSeatFoe, EquipRarity, ItemId, Reward, SeasonPin } from '@nxt/data';

export const STATE_VERSION = 19;

export type HeroId = string;
export type EquipId = string;

export interface Slot { heroId: HeroId; cell: number }

export interface Profile {
  name: string;
  avatar: string;
  frame: string;
  title: string;
  createdAt: number;
}

/**
 * Tướng đã sở hữu (có khóa trong heroes là sở hữu; tướng trong heroes.json mà không có khóa là chưa có, mở bằng unlock_hero hoặc gacha).
 * Cấp chỉ nói lên mốc hiện tại: vàng, kinh nghiệm, Đá Đột Phá đã tiêu suy ra từ cấp bằng công thức (reducers/progression.ts), nên Đặt Lại không cần ghi lịch sử.
 */
export interface HeroState {
  level: number;
  /** Sao hiện tại, từ starStart tới starMax theo bậc (progression.json). */
  star: number;
  awakened: boolean;
  /**
   * Bậc Siêu Việt 0 đến progression.transcend.max (0 là chưa). Chỉ SSR đủ progression.transcend.star sao lên được (lệnh transcend,
   * ); Có bậc là UR (hệ số transcendMult, chiêu Siêu Việt mở từ progression.transcendSkill.unlock).
   */
  transcend: number;
  /**
   * 5 ô: 0 Vũ Khí, 1 Giáp, 2 Mũ, 3 Giày theo EQUIP_SLOTS của @nxt/data; ô 4 không dùng (Bảo Vật không phải món trong kho mà là
   * artifactLv). Món ở ô i có equipment[id].owner là tướng này; hai phía luôn khớp nhau (reducers/equipment.ts giữ).
   */
  equip: (EquipId | null)[];
  /** Cấp Bảo Vật 0 đến artifactData.maxLevel (0 là chưa mở). Bảo Vật nào thì theo artifactOf(heroId) của @nxt/data. */
  artifactLv: number;
  /**
   * Thăng UR: SSR có trong ascend.json đã thăng, bậc hiển thị và tính toán là UR. Không ghi là chưa
   * (trường tùy chọn nên save cũ không cần migrate; mọi chỗ đọc dùng !!ascended).
   */
  ascended?: boolean;
  /**
   * Binh Khí Bản Mệnh (@nxt/data weapons.ts): cấp 0 tới weaponData.maxLevel; không có là chưa mở. Tùy chọn nên save cũ
   * không cần migrate.
   */
  weapon?: number;
  /** Thiên Phú (@nxt/data talents.ts): id các nút đã chọn; không có là chưa chọn nút nào. */
  talents?: string[];
}

export interface CodexState {
  /** Chỉ số mốc thưởng Lục (progression.codex.milestones) đã nhận. */
  claimed: number[];
  /**
   * Binh Thư: id bộ đội hình (team_sets.json) đã nhận thưởng sưu tầm. Tùy chọn nên save cũ không cần
   * migrate (không có là chưa nhận bộ nào).
   */
  sets?: string[];
  /**
   * Phòng Nhân Sự (reducers/retire.ts): tướng R đã nhận thưởng sưu tầm đủ sao (claim_r_collection), giữ cả khi tướng
   * nghỉ việc. Tùy chọn nên save cũ không cần migrate (không có là chưa nhận).
   */
  rFull?: string[];
}

export interface HeroResetState {
  /** Khóa tuần game (ngày đầu tuần dạng YYYY-MM-DD) của lần đặt lại gần nhất; khác tuần hiện tại thì used tính lại từ 0. */
  week: string;
  /** Số lần đặt lại miễn phí đã dùng trong tuần. */
  used: number;
}

/**
 * Một món trang bị trong kho. Ô suy ra từ def (equipment.defs[def].slot).
 * main là chỉ số chính ở +0 (đã nhân bậc và phẩm); chỉ số đã cường hóa tính bằng mainBonus (equipment/generate.ts).
 * main, subs theo nghĩa Bonus của sim: hp, atk, def, spd là phần trăm, crit, dodge, rageGain cộng thẳng.
 */
export interface EquipState {
  /** Mẫu món, id dạng `<bộ>_<ô>` trong equipment.defs. */
  def: string;
  /** Bậc 1 đến 8. */
  tier: number;
  rarity: EquipRarity;
  set: string;
  main: Bonus;
  subs: Bonus[];
  /** Cấp cường hóa 0 đến enhance.maxPlus. */
  plus: number;
  /** Tướng đang mặc, null là nằm trong kho. */
  owner: HeroId | null;
  /** Món khóa không phân rã, không làm nguyên liệu hợp nhất (equip_lock). Tùy chọn, không có là chưa khóa. */
  locked?: boolean;
}

/** Kho trang bị: seq là số đếm cấp id món mới (`e<seq>`), cap là số ô hiện có (mở rộng bằng expand_bag). */
export interface EquipBagState {
  seq: number;
  cap: number;
  /** Phẩm tự phân rã khi món rơi (equip_auto_dismantle). Tùy chọn, không có hay rỗng là tắt. */
  auto?: EquipRarity[];
}

/** Đội hình theo chế độ. Đọc, ghi theo LineupKey qua lineups.ts (Tháp Phe ở tower.factionLineups). */
export interface Lineups {
  campaign: Slot[];
  /** Đội phòng thủ Đấu trường, khóa đội 'defense'. Rỗng thì coi như đội chiến dịch. */
  defense: Slot[];
  /** Tháp Thiên Thư chính. */
  tower: Slot[];
  /** Săn Boss, khóa đội 'boss'. Rỗng thì client dùng đội chiến dịch. */
  boss: Slot[];
  /** Giữ Cổng Thiên Thư, khóa đội 'gate'. Rỗng thì client dùng đội chiến dịch. */
  defenseGate: Slot[];
  /** Mê Cung, khóa đội 'maze'. Rỗng thì dùng đội chiến dịch; đội chốt lúc mở lượt tuần. */
  maze: Slot[];
  /** Lượt ba đội (multiTeams.ts). attack rỗng hay thiếu thì đội tấn công 1 là đội chiến dịch. */
  attack?: Slot[];
  attack2?: Slot[];
  attack3?: Slot[];
  /** Đội phòng thủ 2, 3 (đội 1 là defense). */
  defense2?: Slot[];
  defense3?: Slot[];
}

/** Một đội đã lưu: tên người chơi đặt và các ô. */
export interface SavedTeam {
  name: string;
  slots: Slot[];
}

export interface CampaignState {
  /** Ải cao nhất đã qua (0 là chưa qua ải nào), số thứ tự toàn chiến dịch 1 đến MAX_STAGE (stageDef của @nxt/data). */
  cleared: number;
  /** Rương chương đã nhận, ghi bằng số thứ tự toàn chiến dịch của ải mốc (stageNumber(chương, at)). */
  chestsClaimed: number[];
  /**
   * Phó bản tinh anh (số liệu ở @nxt/data elite.ts): số sao cao nhất từng đạt (1 đến 3) theo id ải
   * Tinh Anh ("<chương>-<ải>"). Không có khóa là chưa thắng. Đã thắng là mở ải kế; 3 sao là càn quét được.
   */
  eliteStars: Record<string, number>;
  /** Rương sao Tinh Anh đã nhận, khóa "<chương>:<chỉ số rương trong EliteChapterDef.chests>". */
  eliteChests: string[];
}

export interface IdleState {
  lastClaimAt: number;
  /** Không dùng: số lần nhận nhanh và quảng cáo trong ngày đếm ở daily.counters (IDLE_QUICK_COUNTER, IDLE_AD_COUNTER). */
  quickClaims: number;
  adDoubles: number;
}

/** Một trận Đấu trường trong lịch sử (mới nhất ở cuối). */
export interface ArenaRecord {
  at: number;
  /** Tên đối thủ. */
  opponent: string;
  /** Ô (bậc) đối thủ: 0 dễ, 1 vừa, 2 khó. */
  slot: number;
  /** Lực chiến đối thủ. */
  power: number;
  win: boolean;
  /** Điểm cộng (âm là trừ). */
  delta: number;
  /** Điểm sau trận. */
  points: number;
  /** Hạng mục tiêu lúc khiêu chiến, hạng của mình sau trận (bậc thang). */
  targetRank?: number;
  rank?: number;
  /** Kết quả từng trận của lượt ba đội. */
  rounds?: boolean[];
  /** Bỏ dở lượt ba đội nên tính thua. */
  left?: true;
}

/**
 * Một lượt khiêu chiến đang mở: đã arena_fight (trừ vé), chưa arena_submit. đối thủ là target (chủ ghế đã chốt); lượt mở
 * trước đây không có target thì đối thủ là rival hay arenaOpponents(offer)[slot]. Đọc qua arenaRunOpponent.
 */
export interface ArenaRun {
  slot: number;
  /** Số đo người chơi lúc khiêu chiến (chỉ còn để giữ kiểu, đối thủ là target). */
  offer: ArenaOfferBase;
  /** Seed trận (BattleInput.seed), lấy bằng ctx.rng lúc arena_fight. */
  seed: number;
  /** Mùa lúc khiêu chiến. */
  season: number;
  at: number;
  /**
   * Đối thủ thật đã chốt lúc khiêu chiến (người chơi khác, đội phòng thủ đã chụp kèm chỉ số); không có là bot
   * arenaOpponents(offer)[slot]. Đọc qua arenaRunOpponent.
   */
  rival?: ArenaOpponent & { playerId: string; avatar?: string };
  /** Chủ ghế mục tiêu đã chốt lúc khiêu chiến (bậc thang). Có trường này thì đối thủ là target, không phải offer. */
  target?: ArenaSeatFoe;
}

/**
 * Đấu trường bản bot (số liệu ở @nxt/data arena.ts). season 0 là chưa vào Đấu trường lần nào
 * (điểm hiện như startPoints). season nhỏ hơn mùa hiện tại là mùa cũ chưa chốt: claim_arena_season gửi thư thưởng theo hạng,
 * đưa điểm về mốc đầu mùa. Đội phòng thủ ở lineups.defense (khóa 'defense'), đội tấn công là đội chiến dịch.
 */
export interface ArenaState {
  season: number;
  points: number;
  /** Điểm cao nhất trong mùa. */
  best: number;
  /** Trọn đời (thống kê). */
  wins: number;
  losses: number;
  /** Số lần đã làm mới đối thủ (cả làm mới tự động sau mỗi trận), đổi hạt giống bộ đối thủ. */
  refreshes: number;
  /** Bộ đối thủ đang hiện; null là chưa làm mới lần nào trong mùa (màn hình dựng từ số đo lúc này). */
  offer: ArenaOfferBase | null;
  /** Tối đa arenaData.historyMax trận gần nhất. */
  history: ArenaRecord[];
  run: ArenaRun | null;
  /**
   * Đối thủ thật của bộ đang hiện theo ô (null là ô đó dùng bot của offer); không có là cả ba bot. Dựng lại cùng
   * offer (arena_refresh, arena_submit) từ ctx.ext.arena, offer về null thì bỏ.
   */
  rivals?: Array<NonNullable<ArenaRun['rival']> | null>;
  /**
   * Lần bị khiêu chiến lúc phòng thủ (arena_defended), mới nhất ở cuối, tối đa arenaData.historyMax. win là mình
   * (bên phòng thủ) thắng, delta là điểm thật sự đổi, points là điểm sau trận.
   */
  defenses?: Array<{ at: number; attackerId: string; attacker: string; power: number; win: boolean; delta: number; points: number; rank?: number }>;
  /**
   * Đấu trường bậc thang (@nxt/data arena.ts ArenaSeatsData). rank là hạng hiện tại (0 hay thiếu là chưa vào),
   * bestRank là kỷ lục (số nhỏ nhất từng đạt, 0 là chưa có), seatDay là khóa seatDayKey của lần chốt thưởng ngày đã nhận,
   * foes là bộ đối thủ đang hiện (ô 0 gần nhất; thiếu thì dựng offline lúc cần). Từ v19 (reducers/arena.ts): season vẫn là mùa của
   * nhánh để chốt thưởng mùa theo dải; points, best, offer, rivals đứng yên (kiểu cũ). Lần đầu vào offline hạng seats.size + 1.
   */
  rank?: number;
  bestRank?: number;
  seatDay?: string;
  foes?: ArenaSeatFoe[];
}
/**
 * Một lượt công tác đang đi (đã expedition_start, chưa expedition_claim). Thưởng chốt lúc gửi, nên đổi số liệu không đổi lượt đang đi.
 * Tướng trong heroes là "đang đi" cho tới khi nhận về (heroAway của reducers/expedition.ts): không vào được đội hình nào.
 */
export interface ExpeditionRun {
  /** Id lượt, duy nhất trong save: `<ngày game lúc gửi>:<chỉ số đơn trên bảng>:<số lần đổi đơn>`. */
  id: string;
  /** Mẫu công tác (expeditionData.missions[].id). */
  mission: string;
  /** Chỉ số đơn trên bảng của ngày gửi. */
  offer: number;
  heroes: HeroId[];
  hours: number;
  startAt: number;
  /** Mốc xong (startAt + hours giờ); từ mốc này nhận được. */
  endsAt: number;
  /** Thưởng chốt lúc gửi (đã nhân metMult nếu đủ yêu cầu). */
  reward: Reward;
  /** Đủ yêu cầu phe hoặc vai lúc gửi. */
  met: boolean;
}

/**
 * Đi Công Tác (số liệu ở @nxt/data expeditions.ts). Bảng đơn của ngày sinh tất định từ save, ngày game và
 * refreshes (expeditionBoard), nên state chỉ giữ ngày, số lần đổi, đơn đã nhận. day lệch ngày game hiện tại là bảng mới (refreshes 0,
 * taken rỗng); lượt đang đi (runs) không phụ thuộc ngày.
 */
export interface ExpeditionState {
  /** Ngày game của refreshes, taken; rỗng là chưa mở bảng lần nào. */
  day: string;
  /** Số lần đổi bảng trong ngày (cả miễn phí). */
  refreshes: number;
  /** Chỉ số đơn trên bảng hiện tại đã nhận đi (đổi bảng thì về rỗng). */
  taken: number[];
  /** Lượt đang đi hoặc đã xong chờ nhận, tối đa số ô (slots, slotsMonthly). */
  runs: ExpeditionRun[];
  /** Tổng lượt đã nhận về trọn đời (thống kê). */
  done: number;
}
/** Một lượt gacha trong lịch sử. isNew: lần đầu có tướng; shards: số mảnh riêng nhận vì trùng (0 nếu mới). */
export interface GachaRecord { at: number; banner: string; heroId: HeroId; rarity: string; isNew: boolean; shards: number }

/** Đếm pity của một nhóm (banners.json pityGroup): số lượt từ lần cuối ra SSR, và từ lần cuối ra SR trở lên. */
/** ur: lượt kể từ lần cuối ra UR, chỉ có khi nhóm đã quay banner có rates.UR lớn hơn 0. */
export interface GachaPity {
  ssr: number;
  sr: number;
  ur?: number;
  /**
   * SSR gần nhất ra ở banner có SSR nổi bật (giới hạn, Banner Tuần) của nhóm này không phải tướng nổi bật, nên SSR kế
   * tiếp ở banner đó chắc chắn là tướng nổi bật. Chỉ ghi khi true.
   */
  lost?: boolean;
}

export interface GachaState {
  pity: Record<string, GachaPity>;
  /** Lượt ở banner có wish chưa đổi thành điểm (0 tới gacha.wish.every - 1). */
  wishPulls: number;
  /** Điểm Ước Nguyện, đổi bằng claim_wish. */
  wish: number;
  /** Tổng lượt đã quay theo banner (thống kê, Lục). */
  pulls: Record<string, number>;
  /** Tối đa gacha.historyMax lượt gần nhất, mới nhất ở cuối. */
  history: GachaRecord[];
}
/**
 * Nhiệm vụ (Việc Công Ty mục 5.1). Số liệu ở @nxt/data quests.ts. Nhánh ngày chỉ đúng khi day bằng
 * daily.date hiện tại, nhánh tuần khi week bằng weekKey hiện tại; lệch là đã sang ngày (tuần) mới, đọc như rỗng và
 * reducers/quests.ts dựng lại khi đếm hay nhận.
 */
export interface QuestsState {
  /** Ngày game (daily.date) của daily, dailyClaimed, activity, activityClaimed. */
  day: string;
  /** Tiến độ nhiệm vụ ngày theo id. */
  daily: Record<string, number>;
  /** Id nhiệm vụ ngày đã nhận trong ngày. */
  dailyClaimed: string[];
  /** Điểm Hoạt Động ngày (tối đa quests.activity.max). */
  activity: number;
  /** Chỉ số mốc Hoạt Động ngày đã nhận. */
  activityClaimed: number[];
  /** Khóa tuần game (weekKey của reducers/progression.ts) của weeklyActivity, weeklyClaimed. */
  week: string;
  weeklyActivity: number;
  weeklyClaimed: number[];
  /** Tiến độ trọn đời của chuỗi thành tựu đếm sự kiện, theo id chuỗi (chuỗi metric đọc thẳng state, không lưu). */
  achievements: Record<string, number>;
  /** Số bậc đã nhận của từng chuỗi thành tựu. */
  achClaimed: Record<string, number>;
  /** Danh hiệu đã có (id dạng `<idChuỗi>:<chỉ số bậc>`); danh hiệu đang đeo ở profile.title. */
  titles: string[];
  /** Việc Công Ty: done là số việc đã nhận (việc hiện tại là company[done]), progress là tiến độ việc hiện tại nếu đếm sự kiện. */
  company: { done: number; progress: number };
}

/** Đăng nhập: 7 ngày đầu rồi lịch tháng 28 ngày lặp lại. Mỗi ngày game nhận một ô. */
export interface LoginState {
  /** Số ô đã nhận ở lịch 7 ngày (0 đến 7); đủ 7 thì sang lịch tháng. */
  day: number;
  /** Ngày game (daily.date) của lần nhận gần nhất; rỗng là chưa nhận lần nào. Bằng ngày hiện tại là hôm nay đã nhận. */
  lastLoginDate: string;
  /** Số ô đã nhận ở vòng lịch tháng hiện tại (0 đến 27); nhận ô 28 thì về 0 và cycles tăng. */
  monthDay: number;
  /** Số vòng lịch tháng đã xong. */
  cycles: number;
}

/** Một thư. Thư hệ thống và giftcode chép sẵn chữ lúc gửi (title, body), nên đổi chữ trong data không đổi thư đã gửi. */
export interface Mail {
  /** Id duy nhất trong hộp, dạng `m<seq>`. */
  id: string;
  /** Nguồn: id thư hệ thống hoặc giftcode trong @nxt/data (mail.json, codes.json), hay 'arena', 'compensation' sau này. */
  source: string;
  title: string;
  body: string;
  reward: Reward;
  at: number;
  /** Mốc hết hạn (at + expireDays). Quá hạn thì không nhận được, bị dọn khỏi hộp. */
  expiresAt: number;
  claimed: boolean;
}

export interface MailState {
  /** Số đếm cấp id thư (`m<seq>`), không dùng lại. */
  seq: number;
  inbox: Mail[];
  /** Thư hệ thống (SystemMailDef.id) đã gửi, mỗi id một lần mỗi save. */
  delivered: string[];
  /** Giftcode (CodeDef.id) đã nhập. */
  redeemed: string[];
}

/**
 * Một cửa hàng (số liệu ở @nxt/data shops.ts). Hàng của kỳ sinh tất định từ period, rolls và
 * profile.createdAt (reducers/shops.ts), nên state chỉ giữ lượt đã mua. period lệch kỳ hiện tại là đã sang kỳ mới:
 * đọc như rỗng (rolls 0, chưa mua gì), lệnh mua hay làm mới ghi lại kỳ mới.
 */
export interface ShopState {
  /** Khóa kỳ làm mới của lượt mua đang giữ (shopPeriod của reducers/shops.ts). */
  period: string;
  /** Số lần làm mới tay trong kỳ (đổi hạt giống sinh hàng). */
  rolls: number;
  /** Lượt đã mua theo chỉ số ô hàng (khóa là chỉ số dạng chuỗi). */
  bought: Record<string, number>;
}

/** Tháp Thiên Thư và Tháp Phe (số liệu ở @nxt/data tower.ts). Tháp không reset, chỉ leo tiếp. */
export interface TowerState {
  /** Tầng cao nhất đã qua ở tháp chính (0 là chưa). Tầng đánh được là floor + 1. */
  floor: number;
  /** Tầng cao nhất đã qua ở từng Tháp Phe theo id phe; không có khóa là 0. */
  factionFloors: Record<string, number>;
  /** Đội hình riêng từng Tháp Phe theo id phe (tháp chính dùng lineups.tower); không có khóa là đội rỗng. */
  factionLineups: Record<string, Slot[]>;
}

/**
 * Thử Thách Trận Pháp (số liệu ở @nxt/data puzzles.ts). Các trường theo ngày chỉ đúng khi day bằng
 * ngày game hiện tại (dayKey của reducers/daily.ts theo ctx.now); lệch là đã sang ngày mới, đọc như rỗng.
 */
export interface PuzzleState {
  /** Ngày game của attempts, solved, pick. */
  day: string;
  /** Dev: id câu thay cho câu của ngày (dev_puzzle); rỗng là theo ngày. */
  pick: string;
  /** Số lần nộp trong ngày (cả thua). */
  attempts: number;
  /** Đã giải câu của ngày (đã nhận thưởng). */
  solved: boolean;
  /** Tổng số ngày đã giải (thống kê). */
  total: number;
  /** Số ngày giải liên tiếp tính tới lastSolved. */
  streak: number;
  /** Ngày game gần nhất đã giải; rỗng là chưa giải lần nào. */
  lastSolved: string;
}

/** Một lượt Giữ Cổng đang mở: đã gate_start (trừ vé), chưa gate_submit. Sóng sinh lại bằng gateWaves(difficulty, stage, week). */
export interface GateRun {
  difficulty: string;
  /** Ải chiến dịch cao nhất đã qua lúc gate_start (ải gốc sinh quái). */
  stage: number;
  /** Tuần game lúc gate_start (gateWeek, xoay boss sóng giữa). */
  week: number;
  /** Seed trận (BattleInput.seed), lấy bằng ctx.rng lúc gate_start; server sau này cấp. */
  seed: number;
  /** Mốc gate_start (ms). */
  at: number;
}

/**
 * Giữ Cổng Thiên Thư (số liệu ở @nxt/data gate.ts). Mỗi lượt: gate_start trừ 1 vé và mở run,
 * gate_submit (thắng hay thua) tính điểm, thưởng theo điểm, đóng run. Thoát giữa trận thì run còn mở và vé đã mất;
 * gate_start lần sau bỏ run cũ.
 */
export interface GateState {
  /** Điểm cao nhất theo id độ khó; không có khóa là chưa đánh. */
  bestScore: Record<string, number>;
  /** Số sóng xa nhất đã dọn theo id độ khó. */
  bestWaves: Record<string, number>;
  /** Tổng số lượt đã nộp (thống kê). */
  runs: number;
  /** Lượt đang mở; null là không có. */
  run: GateRun | null;
}

/**
 * Một lượt Săn Boss đang mở: đã boss_start (trừ vé), chưa boss_submit. Trận dựng lại bằng bossBattle(boss, stage, maxHp, hp)
 * của @nxt/data với seed.
 */
export interface BossRun {
  boss: string;
  /** Ngày game lúc boss_start (lượt nộp sang ngày khác vẫn tính vào ngày này nếu còn trùng, xem reducers/boss.ts). */
  day: string;
  /** Ải chiến dịch cao nhất đã qua lúc boss_start (cấp, sao boss; vàng thưởng). */
  stage: number;
  /** Máu tối đa của boss trong ngày. */
  maxHp: number;
  /** Máu boss lúc vào trận (maxHp trừ sát thương cộng dồn trước lượt này). */
  hp: number;
  seed: number;
  at: number;
}

/**
 * Săn Boss bản offline (số liệu ở @nxt/data bosses.ts). Các trường theo ngày (boss, maxHp, damage,
 * fights, claimed) chỉ đúng khi day bằng ngày game hiện tại; lệch là sang ngày mới, đọc như rỗng (boss mới, máu chốt lại ở lượt đầu).
 * Mỗi lượt: boss_start trừ 1 vé, chốt máu tối đa nếu là lượt đầu trong ngày, mở run; boss_submit cộng sát thương, trao thưởng
 * lượt và mốc mới đạt, kỷ lục, đóng run.
 */
export interface BossState {
  /** Ngày game của các trường theo ngày; rỗng là chưa đánh lần nào. */
  day: string;
  /** Boss của ngày (bossOfDay lúc lượt đầu; dev đổi được). */
  boss: string;
  /** Máu tối đa chốt ở lượt đầu trong ngày (bossMaxHpAt theo lực chiến và ải gốc); 0 là chưa chốt. */
  maxHp: number;
  /** Sát thương cộng dồn trong ngày (0 đến maxHp). Bằng maxHp là boss đã gục hôm nay. */
  damage: number;
  /** Số lượt đã nộp trong ngày. */
  fights: number;
  /** Chỉ số mốc (bossData.milestones) đã nhận trong ngày. */
  claimed: number[];
  /** Sát thương một lượt cao nhất theo id boss. */
  best: Record<string, number>;
  /** Tổng lượt đã nộp, tổng sát thương trọn đời (thống kê). */
  runs: number;
  total: number;
  /** Lượt đang mở; null là không có. */
  run: BossRun | null;
}

/** Một phó bản tài nguyên. */
export interface DungeonState {
  /** Bậc cao nhất đã thắng (0 là chưa). Bậc tới topTier càn quét được, bậc topTier + 1 đánh được nếu đủ ải. */
  topTier: number;
}

export interface StoryState {
  /** Id cảnh, thoại đã xem. Meme ticket là item `meme_ticket` trong items. */
  seen: string[];
  /** Bước tutorial hiện tại; null là chưa bắt đầu hoặc đã xong (xem tutorialDone). */
  tutorialStep: string | null;
  tutorialDone: boolean;
}

export interface Settings {
  music: number;
  sfx: number;
  quality: 'auto' | 'high' | 'low';
  lang: string;
  speed: 1 | 2 | 3;
  auto: boolean;
  /** Rung khi chạm, thông báo đẩy (nối), giảm chuyển động (tắt hiệu ứng trang trí), bỏ hoạt ảnh tuyệt kỹ trong trận (không cut-in, không dừng hình; VFX chiêu vẫn chạy). */
  vibrate: boolean;
  notify: boolean;
  reduceMotion: boolean;
  skipCutin: boolean;
  /** Mùa màn Nhà, 'auto' theo lịch thật hoặc ghim một mùa (SeasonPin của @nxt/data seasons.ts). */
  homeSeason: SeasonPin;
  /** Tắt giao diện stunt (Hội chiếm app) trong lúc sự kiện có theme chạy; không ghi là bật. */
  hideStunt?: boolean;
}

/**
 * Tiến độ một sự kiện (số liệu ở @nxt/data events.ts). run là khóa lượt chạy `<id>@<ngày game bắt đầu>`
 * (sự kiện tuần lặp lại mỗi vòng nên cần ngày); run lệch lượt đang chạy là tiến độ cũ, đọc như rỗng. reducers/events.ts dọn bản
 * quá hạn (hết lượt quá graceDays).
 */
export interface EventProgress {
  run: string;
  /** Điểm tích lũy (EventDef.points). */
  points: number;
  /** Chỉ số mốc điểm đã nhận. */
  claimed: number[];
  /** Số ô đăng nhập sự kiện đã nhận. */
  login: number;
  /** Ngày game của lần nhận ô đăng nhập gần nhất; bằng ngày hiện tại là hôm nay đã nhận. */
  loginDay: string;
  /** Lượt đã mua theo id món ở cửa hàng sự kiện. */
  bought: Record<string, number>;
  /** Chuỗi Nhập Môn (EventDef.chain): step là bước đang làm (0 trở đi; bằng số bước là xong hết), n là đếm của bước đó. */
  chain?: { step: number; n: number };
  /** Boss Sự Kiện của lượt: day ngày game của lượt đánh gần nhất, fights số lượt đã đánh ngày đó, best phần trăm cao nhất, claimed chỉ số mốc máu chung đã nhận, hit là đã gây sát thương mà best làm tròn còn 0. */
  boss?: { day: string; fights: number; best: number; claimed: number[]; hit?: true };
  /** Lượt bấm Để sau của stunt trong ngày game day (n lượt), mailed là đã gửi thư xin lỗi (reducers/stunt.ts). */
  stunt?: { day: string; n: number; mailed?: boolean };
  /** Kim cương đã tiết kiệm nhờ boost shop_discount có maxSaved của lượt (Thứ Sáu Đen), reducers/shops.ts. */
  saved?: number;
  /** Lượt chơi và tiến độ Lô Tô, Cá Ngựa, Ghép Tranh (features/event-game.ts). */
  game?: EventGameState;
}

/** Pass Mùa (số liệu ở @nxt/data pass.json). season lệch mùa hiện tại là mùa cũ: đọc như rỗng (exp 0, chưa mua, chưa nhận). */
export interface PassState {
  season: number;
  /** Đã mở nhánh trả phí mùa này (Pass hoặc Pass+). */
  premium: boolean;
  /** Điểm pass trong mùa (cộng từ điểm Hoạt Động, sự kiện activity_gained); cấp là passLevelOf(exp). */
  exp: number;
  /** Cấp (1 trở đi) đã nhận ở nhánh miễn phí, nhánh trả phí. */
  free: number[];
  paid: number[];
}

/** Lượt đã mua một gói trong kỳ hiện tại của nó (period là khóa kỳ: ngày, tuần, tháng game, mùa pass, hay 'life'). */
export interface PurchaseCount { period: string; n: number; total: number }

/**
 * Quyền lợi (số liệu ở @nxt/data monetize.ts). Điểm VIP là vật phẩm vip_exp trong items (không lưu ở đây);
 * cấp VIP là vipLevelOf(items.vip_exp).
 */
export interface EntitlementsState {
  /** Thẻ Tháng còn hiệu lực tới mốc này (ms); mua lúc còn hạn thì cộng dồn. */
  monthlyCardUntil: number;
  /** Ngày game đã nhận kim cương ngày của Thẻ Tháng gần nhất (claim_monthly). */
  monthlyDay: string;
  noAds: boolean;
  growthFund: boolean;
  /** Chỉ số mốc Quỹ Trưởng Thành đã nhận. */
  fundClaimed: number[];
  /** Nạp Đầu: 0 chưa đủ mốc nạp, 1 đã mở và còn mốc chưa nhận, 2 đã nhận đủ ba mốc. */
  firstTopup: 0 | 1 | 2;
  /** Ngày game nhận mốc 1 của Nạp Đầu ('' là chưa nhận); mốc i mở từ ngày này cộng i ngày game. */
  firstTopupDay: string;
  /** Mốc Nạp Đầu đã nhận: 0 nạp là nhận ngay, 1 đăng nhập ngày 2, 2 đăng nhập ngày 3. */
  firstTopupClaimed: number[];
  /** Cấp VIP đã nhận quà mốc. */
  vipClaimed: number[];
  /** Tổng VND đã nạp (thống kê, mốc Nạp Đầu). */
  paid: number;
  /** Lượt mua theo id gói. */
  purchases: Record<string, PurchaseCount>;
  pass: PassState;
}

export interface DailyState {
  /** Ngày game hiện tại dạng YYYY-MM-DD, đổi lúc 05:00 giờ Việt Nam (xem reducers/daily.ts). Rỗng là chưa reset lần nào. */
  date: string;
  counters: Record<string, number>;
}

/**
 * Trận cần xác thực: chế độ và tham số để core dựng lại đúng BattleInput (battleInputFor của battle.ts).
 * Mọi chế độ mở bằng start_battle (gate, boss, arena: start_battle chạy logic gate_start, boss_start, arena_fight bên trong,
 * trừ vé và chốt lượt như cũ, rồi mở phiên) và nộp bằng submit_battle.
 */
export type BattleSpec =
  | { mode: 'campaign'; stage: number; borrow?: BorrowPick }
  | { mode: 'elite'; elite: string }
  | { mode: 'dungeon'; dungeon: string; tier: number }
  | { mode: 'tower'; tower: string; floor: number }
  | { mode: 'gate'; difficulty: string }
  /** Ải Vô Tận: tầng floor của mùa season, đội chiến dịch. */
  | { mode: 'endless'; season: number; floor: number }
  | { mode: 'boss'; boss: string }
  | ({ mode: 'arena'; slot: number } & MultiSpec)
  /** Boss Bang: boss của bang hôm nay, máu chung ở GuildActor (ctx.ext.guild.boss). */
  | { mode: 'guild_boss'; boss: string }
  /** Mê Cung: trận ở ô node (id `<tầng>-<hàng>-<cột>`) của lượt đang chạy; borrow là mượn tướng bạn. */
  | { mode: 'maze'; node: string; borrow?: BorrowPick }
  /** Bang chiến: đánh ô cell (id `<cổng>-<thứ tự>`) của bang đối thủ trong cặp war; đội tấn công là đội chiến dịch. */
  | ({ mode: 'guild_war'; war: string; cell: string } & MultiSpec)
  /** Trở đi: trận của tính năng trong features/. key, args do tính năng định nghĩa (FeatureBattle); args chỉ có lúc gửi start_battle. */
  | FeatureBattleSpec;

/**
 * Client gửi multi true là biết đánh lượt ba đội; phiên có multi true mới đúng là lượt ba đội. round là trận thứ mấy (từ 0),
 * gửi từ 1 trở lên là mở trận kế của lượt đang dở (battle.multi).
 */
export interface MultiSpec { multi?: true; round?: number }

/** Lượt ba đội đang dở (reducers/multi.ts). Đội phe ta chụp lúc mở lượt nên đổi đồ giữa hai trận không có tác dụng. */
export interface MultiRun {
  /** Id phiên của trận đầu, server dùng làm id của cả lượt. */
  id: string;
  /** Spec trận đầu; Bang chiến có sẵn đội phòng thủ đã chụp, Đấu trường đọc arena.run.target. */
  spec: Extract<BattleSpec, { mode: 'arena' | 'guild_war' }>;
  teams: UnitInput[][];
  pet?: PetInput;
  results: boolean[];
  /** Cộng dồn các trận đã đánh: tướng ngã, tướng sống, sát thương, giây. */
  lost: number;
  alive: number;
  damage: number;
  time: number;
  at: number;
  /** Id phiên của trận đang đánh, '' là đang nghỉ giữa hai trận. */
  open: string;
  /** Hạn của trận đang đánh hay hạn mở trận kế; quá hạn là thua lượt. */
  until: number;
}

/** Chế độ trận do một file trong features/ giữ trọn (kiểm, dựng đội, trả thưởng). */
export type FeatureBattleMode = 'duel' | 'ugc' | 'market';
export const FEATURE_BATTLE_MODES: readonly FeatureBattleMode[] = ['duel', 'ugc', 'market'];
export interface FeatureBattleSpec { mode: FeatureBattleMode; key: string; args?: { team?: Slot[]; target?: string } }

export type BattleSpecMode = BattleSpec['mode'];

/** Tướng mượn người chơi chọn khi mở trận (ô đặt trên sân 0.8, thay tướng đang đứng ở ô đó nếu có). */
export interface BorrowPick { ownerId: string; heroId: string; cell: number }

/** Tướng mượn đã chốt trong phiên trận: chỉ số chụp lúc mượn (server lấy từ chủ, offline từ bạn giả). */
export interface BorrowedUnit extends BorrowPick {
  ownerName: string;
  unit: UnitInput;
  /** Đánh lại lượt mượn chiến dịch đã trừ hôm nay (không trừ lượt, server không tặng thêm Tim cho chủ tướng). */
  again?: true;
}

/** Một phiên trận đang mở: seed do ctx.rng của bên chạy lệnh (server là crypto), hết hạn sau onlineBattle.sessionMs. */
export interface BattleSession {
  /** Id duy nhất trong save: `b<seq>`. submit_battle phải gửi đúng id này. */
  id: string;
  spec: BattleSpec;
  /** Tướng mượn của trận (spec có borrow). */
  borrowed?: BorrowedUnit;
  /**
   * Trận của features/: đội và số liệu chụp lúc mở trận, chỉ tính năng đó đọc (FeatureBattle.input, settle). Là chuỗi JSON vì kiểu
   * unknown trong state làm RPC của Durable Object suy kết quả thành never.
   */
  snap?: string;
  /** Trận có mang Cơm Hộp, thắng mới trừ. */
  meal?: true;
  seed: number;
  at: number;
  expiresAt: number;
}

export interface BattleState {
  /** Phiên đang mở; mở phiên mới thì phiên cũ bị bỏ. null là không có. */
  session: BattleSession | null;
  /** Số đếm cấp id phiên, không dùng lại. */
  seq: number;
  /** Số lần nộp bị từ chối vì lệch kết quả (thống kê chống gian lận, server ghi log chi tiết riêng). */
  rejects: number;
  /** Lượt ba đội đang dở. Thiếu là không có. */
  multi?: MultiRun;
}

/** Chức vụ trong bang. */
export type GuildRole = 'leader' | 'officer' | 'member';

/**
 * Bang của người chơi. Danh sách thành viên, chat, máu boss bang nằm ở GuildActor của server;
 * nhánh này chỉ giữ liên kết (server đặt bằng lệnh hệ thống guild_sync) và đếm theo ngày game của riêng người chơi.
 * Trường theo ngày (contributed, bossFights, requested, donated) lệch `day` với ngày game hiện tại thì đọc như 0.
 */
/**
 * Bạn bè và mượn tướng (@nxt/data friends.ts, @nxt/core reducers/friends.ts). Danh sách bạn ở server (D1); state chỉ giữ
 * phần của riêng người chơi: tướng trợ giúp, Tim đã gửi và đã nhận trong ngày game, hộp Tim chờ nhận, số lần mượn trong ngày.
 * Trường theo ngày (sent, claimed, borrowed, borrowIn) lệch `day` với ngày game hiện tại thì đọc như rỗng. Không tăng STATE_VERSION:
 * nhánh mới, save thiếu thì migrate dựng rỗng (cleanFriends).
 */
export interface FriendsState {
  /** Tướng trợ giúp cho người khác mượn (tối đa helperSlots; thẻ tháng hết hạn thì chỉ ô đầu còn hiệu lực, friendHelpers). */
  helpers: string[];
  /** Ngày game của các đếm dưới; khác hôm nay thì coi như 0. */
  day: string;
  /** playerId đã gửi Tim hôm nay. */
  sent: string[];
  /** Số Tim quà (kind 'gift') đã nhận hôm nay, tối đa heart.receiveCap. Tim được mượn tướng không tính vào đây. */
  claimed: number;
  /** Tim chờ nhận: from là playerId, kind 'gift' là bạn tặng, 'borrow' là được mượn tướng. Mới nhất ở cuối, tối đa heart.inboxMax. */
  inbox: Array<{ from: string; name: string; at: number; kind: 'gift' | 'borrow' }>;
  /** Số lần đã mượn tướng hôm nay. */
  borrowed: number;
  /** Tim được mượn tướng đã vào hộp hôm nay (tối đa borrow.ownerHeartsCap, quá thì bỏ). Thiếu là 0. */
  borrowIn?: number;
  /** Khóa `kind:from:at` của các lượt friend_heart_in gần nhất (chống gọi lặp), tối đa FRIEND_SEEN_MAX. Thiếu là rỗng. */
  seen?: string[];
  /** Lượt mượn chiến dịch gần nhất (ngày game, ải, chủ, tướng): Đánh lại đúng lượt đó trong ngày không trừ lượt. Thiếu là chưa mượn. */
  lastBorrow?: { day: string; stage: number; ownerId: string; heroId: string };
}

/**
 * Mê Cung (@nxt/data maze.ts, luật ở @nxt/core reducers/maze.ts). Một lượt mỗi tuần. Không tăng STATE_VERSION: nhánh
 * tùy chọn, save thiếu là chưa vào lần nào (migrate cleanMaze giữ khi đúng dạng, hỏng thì bỏ).
 *   - week: khóa tuần (ngày game thứ Hai bắt đầu tuần, weekKey) của lượt; khác tuần hiện tại thì lượt đã hết, lệnh Mê Cung đầu
 *     tiên của tuần mở lượt mới.
 *   - seed: hạt giống bản đồ và lựa chọn (băm từ save và tuần); power: lực chiến gốc chụp lúc vào lượt (5 tướng mạnh nhất).
 *   - floor, at: tầng và ô đang đứng ('' là chưa bước vào ô nào của tầng); visited: ô đã xong (ô trận chỉ vào khi thắng).
 *   - team: máu (tỷ lệ 0..1 máu tối đa) và nộ (0..100) của từng tướng trong lượt theo heroId (đội chụp lúc mở lượt cộng tướng
 *     thuê); 0 máu là ngã, nằm tới suối.
 *   - relics: id di vật đã nhặt; mercs: tướng thuê (chỉ số chụp lúc thuê); offer: lựa chọn đang chờ ở ô di vật, trại, thương nhân
 *     hay sau trận tinh anh và boss (di vật).
 *   - cleared: số tầng đã qua tuần này; best: số tầng qua của tuần trước (Quét Nhanh); swept: đã quét tuần này chưa.
 *   - ended: lượt tuần này đã kết thúc (thua hết người, bỏ lượt hay đã quét); thiếu là chưa.
 *   -: season là id mùa lúc mở lượt (thiếu là lượt cũ, luật gốc ba tầng); losses là số trận thua; claimed là các mốc
 *     Thám Hiểm đã nhận; foeRage là nộ có sẵn của địch ở trận kế.
 */
/**
 * Linh Thú (@nxt/data pets.ts, luật ở @nxt/core reducers/pet.ts). Nhánh tùy chọn, save cũ thiếu là chưa có con nào.
 *   - owned: Linh Thú đã mở theo id, cấp và sao.
 *   - active: con đang mang (mọi đội của người chơi dùng chung); null hay thiếu là không mang.
 *   - starter: đã nhận con miễn phí đầu tiên chưa.
 *   - hatchDay, hatchFree: ngày game (dayKey) và số lượt ấp miễn phí đã dùng trong ngày đó; khác ngày thì đọc như 0.
 *   - nestAt: mốc giờ (ms, ctx.now) lần nhận Linh Thực ổ gần nhất; thiếu thì tính từ lúc nhận con đầu tiên.
 */
export interface PetsState {
  owned: Record<string, { level: number; star: number }>;
  active?: string | null;
  starter?: boolean;
  hatchDay?: string;
  hatchFree?: number;
  nestAt?: number;
}

/**
 * Trang phục (@nxt/data skins.ts, luật ở @nxt/core reducers/skin.ts). Nhánh tùy chọn, save cũ thiếu là chưa mặc gì.
 *   - equipped: skin đang mặc theo heroId. Sở hữu không lưu ở đây mà suy ra: vật phẩm skin trong kho (shop, pass) hay tướng đã
 *     Thức Tỉnh (awaken). Mất quyền sở hữu thì skinOf bỏ qua khóa đó (hình gốc).
 */
export interface SkinsState {
  equipped: Record<string, string>;
}

export interface MazeState {
  week: string;
  seed: number;
  power: number;
  floor: number;
  at: string;
  visited: string[];
  team: Record<string, { hp: number; rage: number }>;
  relics: string[];
  mercs: Array<{ heroId: string; unit: UnitInput; ownerId?: string; ownerName?: string }>;
  offer: { node: string; kind: 'relic' | 'camp' | 'merchant' | 'event'; ids: string[] } | null;
  cleared: number;
  best: number;
  swept: boolean;
  ended?: boolean;
  season?: string;
  losses?: number;
  claimed?: number[];
  foeRage?: number;
}

export interface GuildState {
  /** Id bang ('' là chưa vào bang). */
  id: string;
  name: string;
  role: GuildRole | '';
  joinedAt: number;
  /** Lúc rời hoặc bị đuổi gần nhất (chờ guild.json rejoinHours mới vào bang khác). 0 là chưa từng. */
  leftAt: number;
  day: string;
  /** Mức đóng góp đã dùng hôm nay (id mức trong guild.json contribute). */
  contributed: string[];
  /** Lượt Boss Bang đã đánh hôm nay. */
  bossFights: number;
  /**
   * Kỷ lục một lượt Boss Bang theo phần vạn máu tham chiếu (sát thương x 10000 / refHp, nguyên), dùng cho guild_boss_sweep.
   * Tùy chọn (không tăng STATE_VERSION), không có là chưa đánh. Không đặt lại khi sang ngày hay đổi bang.
   */
  bossBest?: number;
  /** Đã xin mảnh hôm nay chưa. */
  requested: boolean;
  /** Số mảnh đã cho người khác hôm nay. */
  donated: number;
}

/** Chấp nhận điều khoản và chính sách. version 0 là chưa chấp nhận bản nào. */
export interface LegalState {
  version: number;
  at: number;
  /** Năm sinh người chơi khai (kiểm tuổi 12+ theo legal.json); 0 là chưa khai. */
  birthYear: number;
}

/** Tài khoản: cờ của lần chuyển save local lên server. importedAt 0 là chưa chuyển. */
export interface AccountState {
  importedAt: number;
  /** Cờ kiểm tra hợp lý lúc chuyển (ví dụ 'gold_capped', 'heroes_trimmed'); rỗng là save sạch. */
  importFlags: string[];
  /** Người chơi ảo do admin tạo (net-virtual.ts). Không có là người thật. Không tăng STATE_VERSION vì là trường tùy chọn. */
  virtual?: VirtualMark;
}

export interface PlayerState extends FeatureState {
  v: number;
  profile: Profile;
  /** Mọi tiền tệ, vật liệu, vé, mảnh. Không có khóa nghĩa là 0. Không bao giờ âm. */
  items: Record<ItemId, number>;
  heroes: Record<HeroId, HeroState>;
  /** Mọi món trang bị, cả đang mặc lẫn trong kho. Số món không vượt equipBag.cap. */
  equipment: Record<EquipId, EquipState>;
  equipBag: EquipBagState;
  lineups: Lineups;
  /**
   * Đội đã lưu (reducers/savedTeams.ts): theo LineupKey, tối đa SAVED_TEAMS ô, ô chưa lưu là null. Tùy chọn, save cũ
   * không có nhánh là chưa lưu đội nào (không tăng STATE_VERSION).
   */
  savedTeams?: Partial<Record<string, Array<SavedTeam | null>>>;
  /**
   * Ô Cộng Hưởng Thiên Thư (số liệu ở @nxt/data resonance.ts): tướng theo chỉ số ô, '' là ô trống.
   * Dài tối đa resonanceMaxSlots; ô vượt số ô đang mở (theo chương) không tính. Tướng trong ô nhận cấp bằng cấp thấp nhất Năm Trụ
   * (resonanceLevel của reducers/resonance.ts), cấp lưu của tướng giữ nguyên, không lên cấp, đột phá, đặt lại được khi đang ở ô.
   */
  resonance: HeroId[];
  campaign: CampaignState;
  idle: IdleState;
  tower: TowerState;
  puzzle: PuzzleState;
  /** Phó bản tài nguyên theo id (dungeons.json); không có khóa là chưa thắng bậc nào. */
  dungeons: Record<string, DungeonState>;
  /** Cửa hàng theo id (shops.json); không có khóa là chưa mua gì. */
  shops: Record<string, ShopState>;
  /**
   * Vé phát mỗi ngày (items.json có daily và feature): ngày game (daily.date) của lần phát gần nhất theo id vé.
   * Không có khóa là chưa phát lần nào (phát ngay khi tính năng mở). reducers/tickets.ts refillTickets giữ.
   */
  tickets: Record<ItemId, string>;
  arena: ArenaState;
  boss: BossState;
  gate: GateState;
  expeditions: ExpeditionState;
  gacha: GachaState;
  quests: QuestsState;
  login: LoginState;
  mail: MailState;
  story: StoryState;
  codex: CodexState;
  heroReset: HeroResetState;
  entitlements: EntitlementsState;
  /** Tiến độ sự kiện theo id sự kiện; không có khóa là chưa có tiến độ. */
  events: Record<string, EventProgress>;
  /**
   * V18: thứ Hai (weekKey) của tuần game đã quy đổi xu tuần dư (events.json weeklyCoin) lần gần nhất; rỗng là chưa lần nào.
   * reducers/events.ts weeklyRollover giữ: lệch tuần hiện tại thì đổi xu tuần đang có ra vàng rồi ghi tuần mới.
   */
  eventWeek: string;
  daily: DailyState;
  settings: Settings;
  /** Phiên trận cần xác thực. */
  battle: BattleState;
  /** Bang. */
  guild: GuildState;
  /** Bạn bè (freshState và migrate luôn điền; thiếu, ví dụ state dựng tay, thì reducer coi như rỗng). Không tăng STATE_VERSION. */
  friends?: FriendsState;
  /** Mê Cung (thiếu là chưa vào lần nào). */
  maze?: MazeState;
  /** Linh Thú (thiếu là chưa có con nào; reducer coi như rỗng). Không tăng STATE_VERSION. */
  pets?: PetsState;
  /** Trang phục đang mặc (thiếu là mọi tướng mặc hình gốc). Không tăng STATE_VERSION. */
  skins?: SkinsState;
  /** Ải Vô Tận theo mùa (thiếu là chưa leo). Không tăng STATE_VERSION. */
  endless?: EndlessState;
  /** Rút chốt hằng ngày (thiếu là chưa chơi). Không tăng STATE_VERSION. */
  pinpull?: PinpullState;
  /** Kỹ năng bang đã học, cấp theo id kỹ năng (guild_skills.json). Thiếu là chưa học. */
  guildSkills?: Record<string, number>;
  /** Độ thân mật tướng (thiếu là chưa có điểm nào). */
  intimacy?: IntimacyState;
  /** Banner tân thủ (thiếu là chưa quay). */
  rookie?: RookieState;
  /** Điều khoản và tuổi. */
  legal: LegalState;
  /** Chuyển save và cờ tài khoản. */
  account: AccountState;
}
