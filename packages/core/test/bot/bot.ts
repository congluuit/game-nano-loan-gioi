// Người chơi bot: chạy N ngày game bằng apply thật (không DOM, không đồng hồ máy) để soát kinh tế.
// scripts/simulate-days.ts và test/bot/*.test.ts gọi simulateDays. Bảng kết quả
// Một ngày game có ba phiên (SESSION_HOURS giờ sau mốc 05:00), mỗi phiên nhận treo máy rồi làm hết việc có thể. Mọi thay đổi
// state đi qua apply với ctx có seed (hashSeed theo seed bot và số lệnh), thắng thua lấy từ simulateBattle thật với đội dựng
// bằng heroInput như client. Lệnh bị core từ chối thì bỏ qua (bot thử rồi thôi), nên bot không cần biết luật chi tiết của
// từng lệnh nhận thưởng.
// Việc mỗi phiên, theo thứ tự: sang ngày; phiên đầu ngày nạp theo hồ sơ; đăng nhập, Thẻ Tháng, thư, Pass, Quỹ, VIP; treo máy
// (quảng cáo nhân đôi khi còn lượt, phiên đầu nhận nhanh theo hồ sơ); mở rương; gacha; cửa hàng; tướng (mở bằng mảnh, lên sao,
// thức tỉnh, thay người cùng vai mạnh hơn rõ, lên cấp đều đội rồi dự bị, mặc tốt nhất, rèn, cường hóa, phân rã đồ thừa); ải tới
// khi thua; rương chương; Tinh Anh; phó bản tài nguyên; tháp; phiên đầu ngày thêm đấu trường, Săn Boss, câu đố; nhiệm vụ,
// thành tựu, Việc Công Ty, sự kiện, Lục; cửa hàng và tướng lần nữa (trận và nhiệm vụ ra vàng, vật liệu).
// Vòng tuần, 7: khi Banner Tuần mở, bot dồn phù Thiên Thư vào Banner Tuần (banner Thiên
// Thư chỉ còn lượt đầu chắc SSR của luồng người mới) theo chiến thuật tích và xả ở gacha() (WEEKLY_*); nhận mốc Tích Quay, Tích
// Tiêu, bước Nhập Môn (event_claim step), đổi Đổi Thưởng Tuần, cửa hàng lễ và cửa hàng sự kiện tuần theo thứ tự món (GOOD_ORDER),
// nhận Binh Thư, Thăng UR khi đủ điều kiện. Bảng ngày có cột UR có, Ấn có; BotRun có ngày có UR đầu, ngày gom đủ Ấn.
// Binh Khí Bản Mệnh: cửa hàng mua Tinh Hồn Binh Khí (weaponData.material) trước các món khác của cùng tiệm; tiệm của chế
// độ bot chưa chơi (Mê Cung, Bang chiến: WEAPON_EST_SHOPS) thì ước lượng mỗi tuần game người chơi chăm mua đủ lượt món Tinh Hồn của
// tiệm đó (qty x limit trong shops.json) khi tính năng đã mở, cộng thẳng vào kho (nguồn ghi uoc_<tiệm>). Sau phần tướng, bot mở Binh
// Khí cho tướng đủ điều kiện mạnh nhất trong đội chiến dịch rồi rèn hết vật liệu (weapon()). Bảng ngày có cột Binh Khí (cấp cao nhất,
// -1 là chưa có món nào); BotRun.weaponDay là ngày mở món đầu.
// Linh Thú: khi mở tính năng (ải 55) bot chọn con đầu PET_STARTER bằng pet_starter rồi nuôi đúng con đó
// theo nguồn thật (pet()): nhận Ổ mỗi phiên, ấp lượt miễn phí mỗi ngày, Trứng (nhiệm vụ tuần mốc 500, Tuần Linh Thú) để dành tới đủ
// ấp 10 một lần (thưởng mảnh con đang mang), lên sao khi đủ mảnh, lên cấp bằng Linh Thực (Ổ, Tạp Hóa) và vàng nhưng không vượt cấp
// cao nhất của đội chiến dịch. Cửa hàng mua mảnh con đang mang (món pet active ở Tiệm Đấu Trường) trước món khác của cùng tiệm;
// hồ sơ mid mua thêm ô đó ở Chợ Đen theo cùng luật giữ một lượt mười như mảnh SSR. Không hồ sơ nào ấp bằng Kim Cương. Mọi trận
// phe ta mang Linh Thú (TeamInput.pet như battleInputFor). Bảng ngày có cột sao, cấp Linh Thú; BotRun có ngày có Linh Thú, ngày đủ
// maxStar sao.
// Nhóm B (đoạn "Bot chơi đủ chế độ"): bot chơi thêm các chế độ trước đây bỏ qua, như người chơi đều tay theo
// lịch mở khóa, vé và lượt mỗi ngày (tắt bằng BotOptions.legacyModes để so mốc cũ):
//   - Tháp Phe (factionTowers): mỗi phiên leo các tháp phe mở hôm nay tới khi thua, đội là tướng phe đó mạnh nhất; quay Phù Phe ở
//     banner phe theo phe đông nhất của đội chiến dịch.
//   - Giữ Cổng (gate): dùng hết vé mỗi phiên, độ khó chọn theo Gạch Cổng lượt trước của từng độ khó (độ khó mới mở thử ngay, mỗi tuần
//     thử lại độ khó cao hơn), trận dựng bằng battleInputFor như client.
//   - Mê Cung (maze): phiên đầu ngày đi tiếp lượt tuần tới khi hết người hay qua hết tầng (đường, di vật, thương nhân theo luật ở
//     maze()), trận qua start_battle và submit_battle như client. Tinh Hồn Binh Khí của Tiệm Mê Cung nay mua bằng xu thật, không ước lượng.
//   - Đi Công Tác (expeditions): mỗi phiên nhận lượt đã về, gửi đơn dài trước bằng tướng yếu nhất không ở đội hình nào (đủ yêu cầu
//     khi được), đổi bảng miễn phí khi hết đơn. Leo tháp xong thì gỡ đội tháp để tướng rảnh đi công tác (luật core).
//   - Cộng Hưởng (resonance): gỡ tướng đội chiến dịch khỏi ô, lấp ô trống bằng tướng đủ sao mạnh nhất ngoài đội.
//   - Bảo Vật (artifact): mua Mảnh Bảo Vật khi tính năng đã mở, mở và nâng Bảo Vật tướng đội chiến dịch mạnh nhất trước.
//   - Binh Khí: hết tướng đội chiến dịch rèn được thì rèn tiếp tướng dự bị mạnh nhất (đội tháp).
//   - Bang chiến cần máy chủ (cặp đấu, đội phòng thủ người thật) nên vẫn ước lượng Tinh Hồn của Tiệm Bang Chiến (WEAPON_EST_SHOPS).
import {
  ALL_SHOPS, retireData, ascendData, bossBattle, expeditionMatches, expeditionMission, petData, petShardItem, weaponData, content as simContent, DEFAULT_LINEUP, dungeonData, dungeonTeam, ELITE_IDS, eliteShardHero, eliteStage,
  eliteWeek, factionTowerFloor, gateWaveAt, MAIN_TOWER, mazeData, mazeRelicById, stageDef, towerFloor
} from '@nxt/data';
import type { BattleLog, LineupRule, Rarity, UnitInput } from '@nxt/sim';
import { hashSeed, simulateBattle, teamPower } from '@nxt/sim';
import { intimacyLevel } from '@nxt/data';
import { pinpullView } from '../../src';
/** NXT_BOT_NO_DOT4=1 tắt rút chốt, nhận thân mật, banner tân thủ của bot để so A/B kinh tế trên cùng bản code. */
const NO_DOT4 = !!(globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env['NXT_BOT_NO_DOT4'];
import {
  activeEvents, activeEventsFor, apply, arenaPower, arenaRunOpponent, artifactStatus, battleInputFor, bossLock, campaignTeam, dayKey, defaultContent, dungeonView, eliteLock, eventFeaturedUr, eventShopDiscount,
  expeditionView, factionLineupKey, freshState, gachaStatus, gateView, heroAway, heroInput, heroLineupKey, isLaunchWeek, isUnlocked, makeCtx, mazeGoodPrice, mazeLock, mazeNodeOf, mazeReachable, mazeRunOf, petHatchInfo,
  petInputOf, petsOf, playerCodexBonus, puzzleView, questBoard, resonanceView, retireExcess, shardChoices, shopView, teamInputOf, teamSetStatus, towerView, weaponView, weekOfNow
} from '../../src';
import type { ActiveEvent, BattleSession, BattleSpec, Command, Ctx, GameContent, MazeState, PlayerState, Slot } from '../../src';

type MazeRun = MazeState;

/** f2p: không nạp; monthly: thẻ tháng từ ngày 1; mid: nạp vừa (thẻ tháng, pass, gói nhỏ). */
export type BotProfile = 'f2p' | 'monthly' | 'mid';

export interface BotOptions {
  profile: BotProfile;
  days: number;
  seed: number;
  /** Mốc bắt đầu (ms epoch), mặc định 05:00 giờ Việt Nam một ngày cố định để bảng lặp lại được. */
  startAt?: number;
  /** Xem quảng cáo thưởng (nhân đôi treo máy, idle.ad.perDay lần mỗi ngày); mặc định có, như người chơi chăm của bảng */
  ads?: boolean;
  /** Gọi sau mỗi trận ải chiến dịch (dò cân bằng luồng người mới: đội, cấp, thắng thua từng ải). */
  onStage?: (e: { day: number; stage: number; win: boolean; team: UnitInput[]; state: PlayerState }) => void;
  /**
   * Giả lập cổng mở Banner Tuần theo ải (đề xuất, core chưa có): bot chưa qua ải này thì coi Banner Tuần như chưa mở (phù
   * vào banner Thiên Thư như trước, không làm mốc Tích Quay, bước quay Nhập Môn). Bỏ trống là không có cổng (game hiện tại).
   */
  weeklyGate?: number;
  /**
   * Tiệm Tinh Hồn Binh Khí ước lượng mỗi tuần (chế độ bot chưa chơi). Mặc định WEAPON_EST_SHOPS (Mê Cung, Bang chiến);
   * [] là chỉ tính nguồn bot thật sự mua (ví dụ Tiệm Dự Đoán bằng Xu Dự Đoán phát mỗi ngày).
   */
  weaponEstShops?: string[];
  /** Nuôi Linh Thú (mặc định có); false là bot như trước đây, để so ngưỡng cũ. */
  pets?: boolean;
  /**
   * Chơi đủ sự kiện: lượt theo nhân vật (Tân Thủ 7 ngày, activeEventsFor như màn Sự kiện), Boss Sự Kiện đủ lượt mỗi ngày,
   * bấm Để sau ở hộp thoại stunt, nhận mốc máu chung với giả định cụm hạ máu chung đều tay và hết máu ở BOSS_CLEAR_AT thời gian lượt
   * (mặc định có); false là bot như trước đây (chỉ sự kiện chung, không Boss Sự Kiện).
   */
  fullEvents?: boolean;
  /**
   * Người để dành kim cương cho lễ giảm giá mọi cửa hàng (Thứ Sáu Đen): hoardDays ngày trước lễ không mua món kim cương nào
   * (Quầy Phù, Chợ Đen, Tạp Hóa), tới ngày lễ thì tiêu dồn hết vào mọi món kim cương còn lượt, làm mới Chợ Đen và Tạp Hóa khi hết món.
   */
  hoardDays?: number;
  /**
   * Gọi cuối mỗi ngày với state lúc đó (đo Boss Sự Kiện của lễ ngoài kỳ chạy bằng đội thật của bot ở ngày đó). Nhóm B: kèm
   * thu nhập cộng dồn tới lúc đó (như BotRun.income).
   */
  onDay?: (day: number, state: PlayerState, income: BotRun['income']) => void;
  /**
   * Nhóm B: true là bot như trước khi chơi đủ chế độ (không Tháp Phe, Giữ Cổng, Mê Cung, Đi Công Tác, Cộng Hưởng, Bảo
   * Vật, banner phe; Binh Khí chỉ đội chiến dịch; Tinh Hồn ước lượng cả Mê Cung lẫn Bang chiến), để so với mốc đo trước đó.
   */
  legacyModes?: boolean;
  /** Nhóm B: bỏ riêng vài chế độ mới (đo phần đóng góp của từng chế độ); legacyModes là bỏ hết. */
  skipModes?: BotMode[];
  /**
   * Phòng Nhân Sự: true là bot lên đủ sao mọi tướng R bằng mảnh riêng, nhận thưởng sưu tầm, phân rã
   * mảnh R thừa ra Trợ Cấp và mua ở Phòng Nhân Sự (mảnh SSR tự chọn cho SSR trong đội trước). Không cho tướng nghỉ việc (giữ điểm Lục).
   * Mặc định tắt để các mốc đo cũ không đổi.
   */
  rRetire?: boolean;
  /** False là không rút chốt, không nhận thân mật, không quay banner tân thủ (như NXT_BOT_NO_DOT4=1); mặc định có. */
  dot4?: boolean;
}

/** Nhóm B: các chế độ bot chơi thêm (xem đầu file). */
export type BotMode = 'faction' | 'gate' | 'maze' | 'expedition' | 'resonance' | 'artifact';

/** Một lượt đánh Boss Sự Kiện của bot (meta của event_boss_fight). */
export interface BotBossHit {
  day: number;
  event: string;
  /** Phần trăm máu tối đa của đội boss bào được, sát thương, điểm, thắng, ải gốc lúc đánh. */
  pct: number;
  damage: number;
  points: number;
  win: boolean;
  stage: number;
}

/** Một dòng bảng cuối ngày N, đối chiếu với */
export interface BotDayRow {
  day: number;
  profile: BotProfile;
  /** Ải chiến dịch đã qua (campaign.cleared) và chương đang đánh. */
  stage: number;
  chapter: number;
  /** Lực chiến đội chiến dịch (powerOf qua heroInput). */
  power: number;
  /** Kim cương đang có, kiếm trong ngày, tiêu trong ngày. */
  diamonds: number;
  diamondsEarned: number;
  diamondsSpent: number;
  gold: number;
  /** Số tướng sở hữu, số tướng SSR. */
  heroes: number;
  ssr: number;
  /** Cấp và sao cao nhất trong đội, bậc trang bị cao nhất đang mặc. */
  topLevel: number;
  topStar: number;
  equipTier: number;
  towerFloor: number;
  arenaPoints: number;
  /** Số trận thua trong ngày (dừng đánh ải khi thua 3 lần). */
  losses: number;
  /** Số tướng bậc UR sở hữu (gacha hay đủ mảnh, không tính SSR đã Thăng UR), số tướng đã Thăng UR. */
  ur: number;
  ascended: number;
  /** Ấn Thiên Mệnh đang có và đã kiếm từ đầu (Thăng UR tiêu nên đếm riêng). */
  an: number;
  anEarned: number;
  /** Phù Thiên Thư đang có, đã kiếm từ đầu (mọi nguồn kể cả mua bằng kim cương), lượt Banner Tuần trong ngày. */
  tickets: number;
  ticketsEarned: number;
  weeklyPulls: number;
  /** Cấp Binh Khí cao nhất (-1 là chưa mở món nào), Tinh Hồn Binh Khí đang có và kiếm từ đầu (kể cả phần ước lượng). */
  weapon: number;
  weaponMat: number;
  weaponMatEarned: number;
  /** Sao, cấp Linh Thú đang mang (0 là chưa có), mảnh của con đó đang giữ và đã kiếm từ đầu (mọi nguồn). */
  petStar: number;
  petLevel: number;
  petShards: number;
  petShardsEarned: number;
  /**
   * Kim cương tiêu ở cửa hàng trong ngày (shop_buy trả kim cương) và phần lời nhờ giảm giá sự kiện (giá không có sự kiện trừ
   * giá đã trả, quy về kim cương: trả p ở mức giảm thêm x% thì lời p x x / (100 - x)).
   */
  gemShopPaid: number;
  saleSaved: number;
  /**
   * Nhóm B: tổng tầng đã qua của mọi Tháp Phe, lượt Giữ Cổng đã nộp từ đầu, tầng Mê Cung qua được ở lượt tuần đang chạy, lượt Đi
   * Công Tác đã nhận từ đầu, số ô Cộng Hưởng có người, số tướng có Bảo Vật.
   */
  factionFloors: number;
  gateRuns: number;
  mazeCleared: number;
  expeditions: number;
  resonance: number;
  artifacts: number;
}

export interface BotRun {
  rows: BotDayRow[];
  state: PlayerState;
  /** Ngày đầu tiên có tướng bậc UR, ngày Ấn kiếm từ đầu đủ giá Thăng UR, ngày Thăng UR đầu (null là chưa trong kỳ). */
  firstUrDay: number | null;
  anFullDay: number | null;
  ascendDay: number | null;
  /** Ngày mở Binh Khí đầu tiên (null là chưa trong kỳ). */
  weaponDay: number | null;
  /** Ngày có Linh Thú đầu, ngày con đó đủ maxStar sao (null là chưa trong kỳ). */
  petDay: number | null;
  petMaxStarDay: number | null;
  /** Lượt mua theo cửa hàng và món (khóa "<tiệm>/<món>"), để soát tiệm chế độ có đủ tiền cho món Linh Thú. */
  shopBuys: Record<string, number>;
  /** Thu nhập cả kỳ theo vật phẩm rồi theo nguồn (kind của lệnh), để chỉnh số; mảnh riêng gộp ở manh_rieng. */
  income: Record<string, Record<string, number>>;
  /** Kim cương tiêu cả kỳ theo kind của lệnh. */
  gemSpend: Record<string, number>;
  /** Từng lượt đánh Boss Sự Kiện. */
  bossHits: BotBossHit[];
  /** Điểm của lượt sự kiện cuối mỗi ngày nó chạy (khóa "<id>@<lượt>", phần tử i là cuối ngày thứ i của lượt bot thấy). */
  eventPoints: Record<string, { day: number; points: number }[]>;
  /** Thu nhập từ lệnh có trường event (event_claim, event_buy, event_login, event_boss_claim, stunt_dismiss) theo id sự kiện. */
  eventIncome: Record<string, Record<string, number>>;
}

/** Thứ Hai 05:00 giờ Việt Nam (22:00 UTC hôm trước): đầu tuần game, mùa Pass đầu tiên đã mở. */
export const BOT_START = Date.UTC(2026, 10, 1, 22, 0, 0);
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/**
 * Giờ vào game tính từ mốc 05:00: 06:00, 12:00, 20:00. Khoảng cách 6, 8, 10 giờ đều dưới trần treo máy 12 giờ nên cả ngày
 * nhận đủ 24 giờ; mỗi phiên rơi vào một kỳ làm mới Tạp Hóa (05:00, 12:00, 19:00).
 */
const SESSION_HOURS = [1, 7, 15] as const;
const GEM = 'kimcuong';
const GOLD = 'vang';
/** Thua chừng này trận ải trong ngày thì thôi đánh ải; mỗi phiên thua một trận là nghỉ, chờ phiên sau mạnh hơn. */
const DAILY_LOSSES = 3;
/**
 * Vật phẩm ghi thu nhập theo nguồn (BotRun.income); mảnh riêng mọi tướng gộp vào khóa manh_rieng, mảnh Linh Thú ghi riêng từng con
 * (khóa là id mảnh, PET_SHARDS).
 */
const TRACKED = ['kimcuong', 'kinhnghiem', 'vang', 'da_dotpha', 'da_cuonghoa', 'manh_ssr', 'linh_thucthinh', 'phu_thienthu', 'an_thienmenh', 'xu_tuan', weaponData.material,
  'xu_dautruong', petData.levelCost.food, petData.hatch.egg,
  // Nhóm B: tiền, vật liệu của các chế độ mới chơi (dò trần kiểm save ở online/account.json import).
  'manh_r', 'manh_sr', 'bui_tinhluyen', 'xu_thap', 'xu_thuthanh', 'xu_mecung', 'phu_phe', 'manh_baovat', 'phu_thuong', 'xu_boss',
  // Phòng Nhân Sự: Trợ Cấp Thôi Việc.
  'tro_cap'];
const PET_SHARDS = new Set(petData.order.map(petShardItem));
/**
 * Con đầu bot chọn ở pet_starter, cố định để bảng tất định. Hao Thiên Khuyển có Công gốc cao nhất (lực chiến cao nhất
 * cùng cấp sao), phần giá trị trong trận thuộc nhóm cao ở $balance của pets.json (ngày 30: 9,4%, ngày 42: 10,8%), lại là chiêu sát
 * thương nên có ích ở mọi chế độ bot chơi (chiến dịch, tháp, Săn Boss).
 */
export const PET_STARTER = 'hao_thien_khuyen';
/**
 * Vật liệu Binh Khí; tiệm của chế độ bot chưa chơi, ước lượng mua đủ lượt mỗi tuần. Nhóm B: Mê Cung đã chơi thật nên chỉ
 * còn Bang chiến (cần máy chủ ghép cặp và đội phòng thủ người thật, bot offline không đánh được); LEGACY_WEAPON_EST_SHOPS là bộ cũ.
 */
const WEAPON_MAT = weaponData.material;
export const WEAPON_EST_SHOPS = ['bang_chien'];
export const LEGACY_WEAPON_EST_SHOPS = ['me_cung', 'bang_chien'];
const AN = 'an_thienmenh';
const TICKET = 'phu_thienthu';
/**
 * Chiến thuật Banner Tuần, một lựa chọn đơn giản của người chơi tích và xả:
 * - Tuần thường: quay tới WEEKLY_REGULAR lượt mỗi tuần (đủ mốc Tích Quay 10 và 20, hai bước quay của Nhập Môn), mỗi ngày tối đa
 *   WEEKLY_DAILY lượt để bước quay thứ hai của Nhập Môn rơi vào lúc nó là bước đang làm. Phù còn lại để dành.
 * - Tuần xả: UR nổi bật của tuần chưa có (bot muốn mọi UR chưa có) và phù đang có cộng pity UR đủ trần pity (chắc ra UR trong tuần)
 *   thì quay hết phù. Ra UR thì pity về 0 nên thôi xả, phần phù còn lại để dành cho lần sau.
 */
const WEEKLY_BANNER = 'tuan';
const WEEKLY_REGULAR = 20;
const WEEKLY_DAILY = 10;
/**
 * Thứ tự món ở cửa hàng sự kiện (Đổi Thưởng Tuần, cửa hàng lễ, Tuần Chợ Đen): Ấn trước, rồi mảnh UR nổi bật, phù, mảnh SSR, đá, vé,
 * phù thường. Món đứng trước chưa đủ tiền thì để dành, trừ phiên cuối của lượt sự kiện (tiền sắp đổi ra vàng) thì mua tiếp xuống dưới.
 */
const GOOD_ORDER = ['an_thienmenh', 'manh_ur', 'phu_thienthu', 'manh_ssr', 'da_dotpha', 've_tinhanh', 'phu_thuong'];
/** Món cửa hàng bot không mua (không dùng tới trong 30 ngày đầu). */
const SKIP_GOODS = new Set(['phu_phe', 'manh_baovat', 'tinh_sieuviet']);
/** Thay tướng trong đội khi tướng cùng vai mạnh hơn chừng này lần ở cùng cấp. */
const SWAP_MARGIN = 1.08;
/** Thay khác vai (upgradeLineup) chỉ khi mạnh hơn hẳn, để bot không đổi đội liên tục vì chênh lệch nhỏ. */
const UPGRADE_MARGIN = 1.2;
/** Tướng hồi máu vào đội thay tướng yếu nhất khi lực chiến cùng cấp ít nhất ngần này phần của tướng đó. */
const HEALER_FLOOR = 0.7;
/** Số tướng dự bị lên cấp bằng phần thừa (đội tháp). */
const BENCH = 4;
/**
 * Phần thời gian lượt sự kiện mà cụm hạ hết máu chung Boss Sự Kiện (đích dò máu chung ở holidays.json, events.json). Bot
 * offline không có máy chủ nên giả định máu chung giảm đều theo thời gian tới 100% ở mốc này, nhận mốc máu chung khi tới.
 */
export const BOSS_CLEAR_AT = 2 / 3;
/** Cửa hàng kim cương người để dành tiêu dồn ở ngày giảm giá, theo thứ tự (Quầy Phù trước vì phù là món người chơi cần nhất). */
const SALE_SHOPS = ['quay_phu', 'cho_den', 'tap_hoa'];

/** Quyền lợi theo hồ sơ: gói mua được (ctx.purchase), số lượt nhận nhanh mỗi ngày, có tiêu kim cương ngoài gacha không. */
interface ProfileSpec {
  /** Gói mua ngày 1 (một lần) và gói mua lại khi hết kỳ (gói tuần). */
  buyOnce: string[];
  buyRepeat: string[];
  quickIdle: number;
  /** Mua vé phó bản tài nguyên và hàng Chợ Đen (mảnh SSR tướng trong đội, Linh Thức Tỉnh) bằng kim cương. */
  gemBuys: boolean;
}

const PROFILES: Record<BotProfile, ProfileSpec> = {
  f2p: { buyOnce: [], buyRepeat: [], quickIdle: 1, gemBuys: false },
  monthly: { buyOnce: [], buyRepeat: ['the_thang'], quickIdle: 2, gemBuys: false },
  mid: { buyOnce: ['quy_truong_thanh', 'pass_mua'], buyRepeat: ['the_thang', 'goi_tuan'], quickIdle: 3, gemBuys: true }
};

class Bot {
  state: PlayerState;
  now: number;
  private n = 0;
  earned = 0;
  spent = 0;
  losses = 0;
  /** Phiên hiện tại đã thua trận ải. */
  private sessionLost = false;
  income: Record<string, Record<string, number>> = {};
  gemSpend: Record<string, number> = {};
  private bought = new Set<string>();
  /** Lượt mua theo "<tiệm>/<món>". */
  shopBuys: Record<string, number> = {};
  pets = true;
  /** (BotOptions.dot4). */
  dot4 = !NO_DOT4;
  /** (BotOptions.fullEvents, hoardDays). */
  fullEvents = true;
  hoardDays = 0;
  /** Phòng Nhân Sự (BotOptions.rRetire). */
  rRetire = false;
  bossHits: BotBossHit[] = [];
  eventPoints: Record<string, { day: number; points: number }[]> = {};
  eventIncome: Record<string, Record<string, number>> = {};
  gemShopPaid = 0;
  saleSaved = 0;
  /** Ext của lệnh kế tiếp (máu chung Boss Sự Kiện giả định cho event_boss_claim). */
  private nextExt: Ctx['ext'] | undefined;

  day0 = 0;
  onStage?: BotOptions['onStage'];
  weeklyGate?: number;
  weaponEstShops: string[] = WEAPON_EST_SHOPS;
  /** Tuần game đã cộng ước lượng của từng tiệm. */
  private weaponEstWeek = new Map<string, string>();
  /** Nhóm B: chơi đủ chế độ (BotOptions.legacyModes false), trừ các chế độ trong skip. */
  modes = true;
  skip = new Set<BotMode>();
  private on(m: BotMode): boolean { return this.modes && !this.skip.has(m); }
  /** Nhóm B: Gạch Cổng nhận ở lượt gần nhất của từng độ khó, và tuần game lần cuối xóa số của độ khó cao hơn để thử lại. */
  private gateXu = new Map<string, number>();
  private gateRetryWeek = '';

  constructor(readonly profile: BotProfile, readonly spec: ProfileSpec, readonly seed: number, start: number, readonly ads = true) {
    this.now = start;
    this.state = freshState(start);
  }

  ctx(): Ctx {
    const allowed = new Set([...this.spec.buyOnce, ...this.spec.buyRepeat]);
    const ctx = makeCtx(this.now, hashSeed('bot', this.seed, this.n++), false, () => this.ads, p => allowed.has(p));
    return this.nextExt ? { ...ctx, ext: this.nextExt } : ctx;
  }

  get content(): GameContent { return defaultContent(); }

  /** Chạy lệnh; thành công thì nhận state mới, ghi kim cương kiếm, tiêu. Bị từ chối thì trả null. */
  run(cmd: Command) {
    const prev = this.state.items;
    // Lời thật của shop_buy là giá không giảm sự kiện trừ giá đã trả (tính cả trần tiết kiệm maxSaved của Thứ Sáu Đen).
    const offerBefore = cmd.kind === 'shop_buy' ? shopView(this.state, cmd.shop, { now: this.now, content: this.content })?.offers.find(o => o.slot === cmd.slot) : undefined;
    const r = apply(this.state, cmd, this.ctx());
    if (!r.ok) return null;
    this.state = r.state;
    const items = this.state.items;
    const d = (items[GEM] ?? 0) - (prev[GEM] ?? 0);
    if (d > 0) this.earned += d;
    else this.spent -= d;
    if (d < 0) this.gemSpend[cmd.kind] = (this.gemSpend[cmd.kind] ?? 0) - d;
    if (d < 0 && cmd.kind === 'shop_buy') {
      this.gemShopPaid -= d;
      const x = eventShopDiscount(this.now, cmd.shop, this.content);
      const n = cmd.count ?? 1;
      if (offerBefore?.capped) this.saleSaved += offerBefore.capped.noCap * n + d;
      else if (x > 0) this.saleSaved += (-d * x) / (100 - x);
    }
    const evId = (cmd.kind.startsWith('event_') || cmd.kind === 'stunt_dismiss') && 'event' in cmd && typeof cmd.event === 'string' ? cmd.event : null;
    if (evId && items !== prev) {
      const inc = (this.eventIncome[evId] ??= {});
      for (const id of Object.keys(items)) {
        const gain = (items[id] ?? 0) - (prev[id] ?? 0);
        if (gain > 0) inc[id] = (inc[id] ?? 0) + gain;
      }
    }
    if (items !== prev) {
      for (const id of Object.keys(items)) {
        const gain = (items[id] ?? 0) - (prev[id] ?? 0);
        if (gain <= 0) continue;
        const key = TRACKED.includes(id) || PET_SHARDS.has(id) ? id : id.startsWith('manh_') && !['manh_r', 'manh_sr', 'manh_baovat'].includes(id) ? 'manh_rieng' : null;
        if (!key) continue;
        const src = (this.income[key] ??= {});
        src[cmd.kind] = (src[cmd.kind] ?? 0) + gain;
      }
    }
    return r.result;
  }

  /** Lặp lệnh tới khi bị từ chối (tối đa max lần), trả số lần thành công. */
  repeat(cmd: () => Command, max = 50): number {
    let k = 0;
    while (k < max && this.run(cmd())) k++;
    return k;
  }

  item(id: string): number { return this.state.items[id] ?? 0; }

  battle(left: UnitInput[], right: { units: UnitInput[] }, salt: (string | number)[], extra: { maxTime?: number; mode?: 'arena' | 'boss'; modifiers?: unknown[] } = {}) {
    // Linh Thú đang mang đi theo mọi trận phe ta như battleInputFor của client và server.
    const pet = petInputOf(this.state, this.content);
    const input = { seed: hashSeed('bot-battle', this.seed, this.n++, ...salt), left: { units: left, ...(pet ? { pet } : {}) }, right, ...extra } as Parameters<typeof simulateBattle>[0];
    const log = simulateBattle(input, simContent);
    const lost = log.units.filter(u => u.side === 0 && (log.finalHp[u.uid] ?? 0) <= 0).length;
    const damage = Math.round(log.units.filter(u => u.side === 0).reduce((n, u) => n + (log.damageDealt[u.uid] ?? 0), 0));
    return { win: log.winner === 0, lost, time: log.duration, damage, bossDamage: log.score?.bossDamage ?? 0 };
  }

  /** Đội chiến dịch; có stage thì cộng tướng khách cốt truyện của ải đó (chỉ trận chiến dịch có khách). */
  campaignTeam(stage?: number): UnitInput[] {
    return stage === undefined ? teamInputOf(this.state, this.state.lineups.campaign, this.content) : campaignTeam(this.state, stage, this.content);
  }

  // Một ngày

  day(d: number, start: number): void {
    this.day0 = d;
    this.earned = 0;
    this.spent = 0;
    this.losses = 0;
    this.pullsToday = 0;
    this.gemShopPaid = 0;
    this.saleSaved = 0;
    for (const h of SESSION_HOURS) {
      this.now = start + h * HOUR_MS;
      this.session(d, h === SESSION_HOURS[0]);
    }
    // Điểm từng lượt sự kiện cuối ngày (đo điểm mỗi ngày thật, ví dụ Gỡ Quảng Cáo).
    for (const ev of activeEventsFor(this.state, this.now, this.content)) {
      const p = this.state.events[ev.def.id];
      if (!p || p.run !== ev.run) continue;
      (this.eventPoints[`${ev.def.id}@${ev.run}`] ??= []).push({ day: d, points: p.points });
    }
  }

  // Để dành cho ngày giảm giá

  /** Lượt sự kiện giảm giá mọi cửa hàng (shop_discount '*') đang chạy hay bắt đầu trong hoardDays ngày tới (cửa sổ để dành). */
  private saleAt(): { start: number; end: number } | null {
    for (const def of this.content.events.events) {
      if (!def.start || !def.end || !(def.boosts ?? []).some(b => b.kind === 'shop_discount' && b.shop === ALL_SHOPS)) continue;
      const start = Date.parse(def.start);
      const end = Date.parse(def.end);
      if (this.now < end && this.now >= start - this.hoardDays * DAY_MS) return { start, end };
    }
    return null;
  }

  /** Đang trong cửa sổ để dành (trước ngày giảm giá): không mua món kim cương. */
  hoarding(): boolean {
    if (this.hoardDays <= 0) return false;
    const s = this.saleAt();
    return !!s && this.now < s.start;
  }

  /** Ngày giảm giá của người để dành: mua mọi món kim cương còn lượt ở SALE_SHOPS, hết món thì làm mới (lần miễn phí trước). */
  splurge(): void {
    if (this.hoardDays <= 0) return;
    const s = this.saleAt();
    if (!s || this.now < s.start) return;
    for (const shop of SALE_SHOPS) {
      for (let round = 0; round < 8; round++) {
        const v = shopView(this.state, shop, { now: this.now, content: this.content });
        if (!v?.unlocked) break;
        for (const o of v.offers) {
          if (o.price.item !== GEM || o.left === 0 || !o.item) continue;
          const n = Math.min(o.left ?? 1, Math.floor(this.item(GEM) / o.price.qty));
          if (n > 0 && this.run({ kind: 'shop_buy', shop, slot: o.slot, count: n })) {
            const k = `${shop}/${o.good.id}`;
            this.shopBuys[k] = (this.shopBuys[k] ?? 0) + n;
          }
        }
        if (!v.def.manual || this.item(GEM) < 300 || !this.run({ kind: 'shop_refresh', shop })) break;
      }
    }
  }

  session(d: number, first: boolean): void {
    this.sessionLost = false;
    this.run({ kind: 'daily_reset' });
    this.weaponEstimate();
    if (d === 1 && first) this.run({ kind: 'tutorial_idle_gift' });
    if (first) this.topup();
    this.claimMisc();
    this.idle(first);
    this.openChests();
    this.splurge();
    this.gacha();
    this.shops();
    this.heroes();
    if (this.rRetire) this.retire();
    this.pet();
    this.campaign();
    this.elite();
    this.dungeons();
    this.tower();
    if (this.on('faction')) this.factionTowers();
    if (this.on('gate')) this.gate();
    if (first) { this.arena(); this.boss(); this.puzzle(); this.pinpull(); }
    // Nhận thưởng bậc thân mật đã đủ (điểm tự cộng khi thắng trận).
    this.intimacy();
    if (first && this.on('maze')) this.maze();
    this.quests();
    this.shops();
    this.heroes();
    if (this.rRetire) this.retire();
    this.pet();
    if (this.on('expedition')) this.expeditions();
  }

  /** Nạp theo hồ sơ: gói một lần ngày đầu, gói kỳ (thẻ tháng, gói tuần) mỗi khi core cho mua lại. */
  topup(): void {
    for (const p of this.spec.buyOnce) {
      if (this.bought.has(p)) continue;
      if (this.run({ kind: 'grant_product', product: p })) this.bought.add(p);
    }
    for (const p of this.spec.buyRepeat) {
      if (p === 'the_thang' && this.state.entitlements.monthlyCardUntil > this.now + DAY_MS) continue;
      this.run({ kind: 'grant_product', product: p });
    }
    this.run({ kind: 'claim_first_topup' });
  }

  claimMisc(): void {
    this.run({ kind: 'claim_login' });
    this.run({ kind: 'claim_monthly' });
    this.run({ kind: 'claim_all_mail' });
    this.run({ kind: 'pass_claim' });
    for (let i = 0; i < this.content.products.growthFund.milestones.length; i++) this.run({ kind: 'claim_fund', index: i });
    for (const v of this.content.vip.levels) this.run({ kind: 'claim_vip', level: v.level });
    if (this.on('expedition')) this.run({ kind: 'expedition_claim_all' });
  }

  idle(first: boolean): void {
    if (!this.ads || !this.run({ kind: 'claim_idle', ad: true })) this.run({ kind: 'claim_idle' });
    if (first) for (let i = 0; i < this.spec.quickIdle; i++) this.run({ kind: 'quick_idle' });
  }

  openChests(): void {
    for (const [id, qty] of Object.entries(this.state.items)) {
      if (qty > 0 && this.content.chests[id]) this.run({ kind: 'open_chest', chestId: id, count: qty });
    }
  }

  /** Giá gói 10 Phù Thiên Thư ở Quầy Phù (mức kim cương bot giữ lại trước khi tiêu chỗ khác). */
  tenPull(): number { return this.content.shops.shops.find(x => x.id === 'quay_phu')?.pool.find(g => g.id === 'thienthu_10')?.price.qty ?? 0; }

  /**
   * Lượt Thường miễn phí, Phù Thiên Thư, rồi mười lượt bằng kim cương khi đủ. Ước Nguyện chọn SSR đầu bảng chưa có. Banner Tuần mở
   * thì phù Thiên Thư vào Banner Tuần theo weeklyGacha (banner Thiên Thư chỉ còn lượt đầu chắc SSR).
   */
  gacha(): void {
    this.run({ kind: 'gacha_pull', banner: 'thuong', count: 1, pay: 'free' });
    this.repeat(() => ({ kind: 'gacha_pull', banner: 'thuong', count: 1, pay: 'ticket' }));
    // Nhóm B: Phù Phe (Tháp Phe, sự kiện) quay banner phe của phe đông nhất trong đội chiến dịch (trùng thì phe đứng trước).
    if (this.on('faction') && this.item('phu_phe') > 0) {
      const count = new Map<string, number>();
      for (const s of this.state.lineups.campaign) {
        const f = simContent.heroes[s.heroId]?.faction;
        if (f) count.set(f, (count.get(f) ?? 0) + 1);
      }
      const faction = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (faction) {
        this.repeat(() => ({ kind: 'gacha_pull', banner: 'phe', count: 10, pay: 'ticket', faction }));
        this.repeat(() => ({ kind: 'gacha_pull', banner: 'phe', count: 1, pay: 'ticket', faction }));
      }
    }
    // Banner không nhận kim cương: đủ giá gói 10 thì mua ở Quầy Phù (giới hạn mỗi ngày), rồi quay hết phù.
    const ten = this.tenPull();
    const v = shopView(this.state, 'quay_phu', { now: this.now, content: this.content });
    const offer = v?.unlocked ? v.offers.find(o => o.good.id === 'thienthu_10') : undefined;
    if (offer && offer.left !== 0 && this.item(GEM) >= ten && !this.hoarding()) this.run({ kind: 'shop_buy', shop: 'quay_phu', slot: offer.slot, count: 1 });
    // Banner tân thủ trước khi phù Thiên Thư bị tiêu ở banner thường.
    this.rookie();
    const weekly = gachaStatus(this.state, WEEKLY_BANNER, { now: this.now, content: this.content });
    const gated = this.weeklyGate !== undefined && this.state.campaign.cleared < this.weeklyGate;
    if (weekly?.open && !gated && isUnlocked('summon', this.state, this.content)) {
      if (gachaStatus(this.state, 'thienthu', { now: this.now, content: this.content })?.firstSsr) this.run({ kind: 'gacha_pull', banner: 'thienthu', count: 1, pay: 'ticket' });
      this.weeklyGacha();
    } else {
      this.repeat(() => ({ kind: 'gacha_pull', banner: 'thienthu', count: 10, pay: 'ticket' }));
      this.repeat(() => ({ kind: 'gacha_pull', banner: 'thienthu', count: 1, pay: 'ticket' }));
    }
    const want = this.content.heroOrder.find(id => simContent.heroes[id]?.rarity === 'SSR' && !this.state.heroes[id] && !this.content.gacha.limitedOnly.includes(id));
    if (want) this.run({ kind: 'claim_wish', heroId: want });
  }

  /** Lượt Banner Tuần đã quay trong tuần game, ngày game hiện tại (đếm của bot). */
  private weekPulls = new Map<string, number>();
  private dayPulls = new Map<string, number>();
  pullsToday = 0;

  /** Chiến thuật tích và xả ở WEEKLY_REGULAR (đầu file). */
  weeklyGacha(): void {
    const ctx = { now: this.now, content: this.content };
    const week = weekOfNow(this.now, this.content);
    const day = dayKey(this.now, this.content.economy.daily);
    const pull = (n: number) => {
      let done = 0;
      while (done < n && this.item(TICKET) > 0) {
        const count = n - done >= 10 && this.item(TICKET) >= 10 ? 10 : 1;
        if (!this.run({ kind: 'gacha_pull', banner: WEEKLY_BANNER, count, pay: 'ticket' })) break;
        done += count;
        this.weekPulls.set(week, (this.weekPulls.get(week) ?? 0) + count);
        this.dayPulls.set(day, (this.dayPulls.get(day) ?? 0) + count);
        this.pullsToday += count;
        // Ra UR giữa đợt xả thì dừng xả (pity về 0), phần còn lại theo nhịp tuần thường.
        if (dumping && (gachaStatus(this.state, WEEKLY_BANNER, ctx)?.urPity ?? 0) === 0) return;
      }
    };
    const st = gachaStatus(this.state, WEEKLY_BANNER, ctx)!;
    const featured = st.weekly?.current?.ur;
    const dumping = !!featured && !this.state.heroes[featured] && st.urPityMax !== null && st.tickets + st.urPity >= st.urPityMax;
    if (dumping) { pull(Infinity); return; }
    // Tuần thường; tuần ra mắt có bước quay của Nhập Môn đang làm thì quay đủ bước đó dù đã hết phần tuần.
    const weekLeft = WEEKLY_REGULAR - (this.weekPulls.get(week) ?? 0);
    const dayLeft = WEEKLY_DAILY - (this.dayPulls.get(day) ?? 0);
    pull(Math.max(0, Math.min(weekLeft, dayLeft), this.chainPullNeed(week)));
  }

  /** Lượt Banner Tuần còn thiếu cho bước Nhập Môn đang làm (0 khi không phải tuần ra mắt hay bước đó không phải quay). */
  chainPullNeed(week: string): number {
    if (!isLaunchWeek(week, this.content)) return 0;
    for (const ev of activeEvents(this.now, this.content)) {
      const steps = ev.def.chain?.steps;
      if (!steps) continue;
      const c = this.state.events[ev.def.id]?.run === ev.run ? this.state.events[ev.def.id]!.chain ?? { step: 0, n: 0 } : { step: 0, n: 0 };
      const s = steps[c.step];
      if (s && s.event === 'gacha_pulled') return Math.max(0, s.target - c.n);
    }
    return 0;
  }

  /**
   * Cửa hàng: mua mọi món trả bằng vàng hay tiền chế độ (Trang, Danh Vọng, Vảy, Gạch, Bụi, Mảnh Vạn Năng) còn lượt và đủ tiền,
   * mảnh tướng chỉ khi tướng đang trong đội. Món trả kim cương chỉ hồ sơ mid mua, và chỉ mảnh SSR của tướng trong đội và
   * Linh Thức Tỉnh khi còn dư một lượt mười. Không mua trang bị chọn bộ.
   */
  shops(): void {
    const team = new Set(this.state.lineups.campaign.map(s => s.heroId));
    // Nhóm B: Mảnh Bảo Vật mua khi tính năng Bảo Vật đã mở (trước đó để Trang, Vảy cho món khác).
    const skip = this.on('artifact') && isUnlocked(this.content.artifacts.feature, this.state, this.content)
      ? new Set([...SKIP_GOODS].filter(x => x !== 'manh_baovat'))
      : SKIP_GOODS;
    for (const def of this.content.shops.shops) {
      if (def.id === 'quay_phu') continue;
      // Phòng Nhân Sự mua riêng ở retire() (món chọn tướng trước món lót).
      if (def.id === retireData.shop) continue;
      const v = shopView(this.state, def.id, { now: this.now, content: this.content });
      if (!v?.unlocked) continue;
      // Tinh Hồn Binh Khí mua trước các món khác của cùng tiệm. Rồi tới mảnh Linh Thú đang mang (món pet
      // active): 50 Danh Vọng 5 mảnh là món rẻ nhất tiệm, người chơi nuôi Linh Thú mua trước để Danh Vọng không hết vào món lót.
      const rank = (o: (typeof v.offers)[number]) => (o.item === WEAPON_MAT ? 0 : o.good.pet === 'active' ? 1 : 2);
      const offers = [...v.offers].sort((a, b) => rank(a) - rank(b));
      for (const o of offers) {
        if (o.left === 0 || !o.item || skip.has(o.good.id) || skip.has(o.item)) continue;
        if (o.heroId && !team.has(o.heroId)) continue;
        const cur = o.price.item;
        if (cur === GEM) {
          if (!this.spec.gemBuys || this.hoarding()) continue;
          const want = (o.heroId && simContent.heroes[o.heroId]?.rarity === 'SSR') || o.item === 'linh_thucthinh' || o.good.pet === 'active';
          if (!want || this.item(GEM) - o.price.qty < this.tenPull()) continue;
        }
        const afford = Math.floor(this.item(cur) / Math.max(1, o.price.qty));
        const count = Math.min(o.left ?? afford, afford);
        if (count > 0 && this.run({ kind: 'shop_buy', shop: def.id, slot: o.slot, count })) {
          const k = `${def.id}/${o.good.id}`;
          this.shopBuys[k] = (this.shopBuys[k] ?? 0) + count;
        }
      }
    }
  }

  // Phòng Nhân Sự

  /**
   * Lên đủ sao mọi tướng R bằng mảnh riêng (không dùng Mảnh Vạn Năng), nhận thưởng sưu tầm, phân rã mảnh R thừa, rồi mua ở Phòng
   * Nhân Sự: mảnh SSR tự chọn cho SSR trong đội chiến dịch còn thiếu sao (sao thấp nhất trước), mảnh SR tự chọn cho SR trong đội, rồi
   * món lót theo thứ tự pool.
   */
  retire(): void {
    const p = this.content.progression;
    const rIds = this.content.heroOrder.filter(id => this.state.heroes[id] && simContent.heroes[id]?.rarity === 'R');
    for (const id of rIds) this.repeat(() => ({ kind: 'star_up', heroId: id }), p.starMax.R);
    this.run({ kind: 'claim_r_collection' });
    const shards = this.content.heroOrder
      .filter(id => simContent.heroes[id]?.rarity === 'R')
      .map(heroId => ({ heroId, qty: retireExcess(this.state, heroId, this.content) }))
      .filter(x => x.qty > 0);
    if (shards.length > 0) this.run({ kind: 'retire_shards', shards });
    const v = shopView(this.state, retireData.shop, { now: this.now, content: this.content });
    if (!v?.unlocked) return;
    const team = this.state.lineups.campaign.map(x => x.heroId);
    const pick = (rarity: 'SSR' | 'SR') => {
      const allowed = new Set(shardChoices(rarity, this.content, this.now));
      const ok = (id: string) => allowed.has(id) && simContent.heroes[id]?.rarity === rarity && !this.state.heroes[id]?.ascended
        && (this.state.heroes[id]?.star ?? 0) < p.starMax[rarity];
      const byStar = (a: string, b: string) => (this.state.heroes[a]?.star ?? 0) - (this.state.heroes[b]?.star ?? 0);
      // Tướng trong đội trước; đội toàn tướng không bán (banner giới hạn) thì lấy tướng đang có ngoài đội, rồi tướng bất kỳ bày được.
      const mine = team.filter(ok).sort(byStar);
      const owned = Object.keys(this.state.heroes).filter(ok).sort(byStar);
      return mine[0] ?? owned[0] ?? [...allowed].find(ok);
    };
    // Để dành cho món chọn tướng còn lượt (người chơi gom Trợ Cấp cho mảnh SSR, SR trước), món lót chỉ tiêu phần dư.
    const choosable = v.offers.filter(o => o.good.choose && o.left !== 0 && pick(o.good.shard as 'SSR' | 'SR'));
    let reserve = choosable.reduce((a, o) => a + o.price.qty * (o.left ?? 1), 0);
    for (const o of [...choosable, ...v.offers.filter(x => !x.good.choose)]) {
      if (o.left === 0) continue;
      const cur = o.price.item;
      const afford = Math.floor(Math.max(0, this.item(cur) - (o.good.choose ? 0 : reserve)) / Math.max(1, o.price.qty));
      const count = Math.min(o.left ?? afford, afford);
      if (count <= 0) continue;
      let heroId: string | undefined;
      if (o.good.choose) {
        heroId = pick(o.good.shard as 'SSR' | 'SR');
        if (!heroId) continue;
      }
      if (this.run({ kind: 'shop_buy', shop: retireData.shop, slot: o.slot, count, ...(heroId ? { heroId } : {}) })) {
        // Món chọn tướng đã mua thì bớt phần để dành tương ứng.
        if (o.good.choose) reserve -= o.price.qty * count;
        const k = `${retireData.shop}/${o.good.id}`;
        this.shopBuys[k] = (this.shopBuys[k] ?? 0) + count;
      }
    }
  }

  // Linh Thú

  /**
   * Nuôi Linh Thú theo nguồn thật, gọi hai lần mỗi phiên (sau phần tướng đầu phiên và cuối phiên, nên ngày mở tính năng giữa phiên
   * vẫn nhận con đầu ngay):
   * - chưa có con nào thì nhận PET_STARTER bằng pet_starter;
   * - nhận Ổ (pet_collect);
   * - ấp: lượt miễn phí còn lại cộng Trứng đủ 10 quả thì ấp 10 một lần (thưởng tenBonusActive mảnh con đang mang, không tốn Kim
   *   Cương vì đã đủ quả), không thì chỉ ấp 1 quả miễn phí; Trứng để dành tới khi đủ 10. Không hồ sơ nào ấp bằng Kim Cương;
   * - lên sao con đang mang khi đủ mảnh (mảnh con khác giữ lại, bot không đổi con);
   * - lên cấp sau phần tướng và không vượt cấp cao nhất của đội chiến dịch: tướng lên cấp trước (vàng là của đội trước), Linh Thú
   *   chỉ đuổi theo đội như mẫu đo của pet-lib (cấp Linh Thú bằng cấp tướng, kẹp trần sao), nên không cướp vàng tướng cần lúc kẹt.
   *   Lấy cấp cao nhất chứ không thấp nhất vì đội hay có một tướng kẹt cấp lâu (trần sao, thiếu đột phá; đo thử có lượt Linh Thú
   *   đứng ở cấp 60 suốt 30 ngày), mà giá vàng Linh Thú nhỏ so với tướng (lên cấp 100 khoảng 630 nghìn vàng cả kỳ).
   */
  pet(): void {
    if (!this.pets || !isUnlocked(petData.feature, this.state, this.content)) return;
    if (Object.keys(petsOf(this.state).owned).length === 0) this.run({ kind: 'pet_starter', petId: PET_STARTER });
    this.run({ kind: 'pet_collect' });
    const info = petHatchInfo(this.state, this.now, this.content);
    if (info.ten.gems === 0 && info.ten.free + info.ten.eggs === 10) this.run({ kind: 'pet_hatch', count: 10 });
    else if (info.freeLeft > 0) this.run({ kind: 'pet_hatch', count: 1 });
    const id = petsOf(this.state).active;
    if (!id) return;
    this.repeat(() => ({ kind: 'pet_star_up', petId: id }), petData.maxStar);
    const target = Math.max(1, ...this.state.lineups.campaign.map(s => this.state.heroes[s.heroId]?.level ?? 1));
    const have = petsOf(this.state).owned[id]!.level;
    if (target > have) this.run({ kind: 'pet_level_up', petId: id, levels: target - have });
  }

  // Tướng

  heroes(): void {
    const p = this.content.progression;
    for (const id of this.content.heroOrder) {
      if (!this.state.heroes[id]) this.run({ kind: 'unlock_hero', heroId: id });
    }
    this.fillLineup();
    this.pickLineup();
    this.upgradeLineup();
    if (this.on('resonance')) this.resonance();
    // Lên sao: tướng nhiều mảnh riêng trước, để Mảnh Vạn Năng (tối đa universalMaxRate mỗi lần) dồn cho người gần đủ nhất.
    const order = [...this.state.lineups.campaign].sort((a, b) => this.item(`manh_${b.heroId}`) - this.item(`manh_${a.heroId}`));
    for (const s of order) {
      const rarity = simContent.heroes[s.heroId]!.rarity as Rarity;
      for (let k = 0; k < 10; k++) {
        const h = this.state.heroes[s.heroId]!;
        const i = h.star - p.starStart[rarity];
        const cost = p.starShards[rarity][i];
        if (typeof cost !== 'number') break;
        const uMax = Math.floor(cost * p.universalMaxRate);
        const own = this.item(`manh_${s.heroId}`);
        const uniItem = p.universalShard[rarity];
        const uni = uniItem ? Math.min(uMax, this.item(uniItem), Math.max(0, cost - own)) : 0;
        if (!this.run({ kind: 'star_up', heroId: s.heroId, universal: uni })) break;
      }
      this.run({ kind: 'awaken', heroId: s.heroId });
    }
    this.ascend();
    this.levelTeam();
    this.levelTeam(this.bench());
    this.gear();
    this.weapon();
    if (this.on('artifact')) this.artifact();
  }

  /**
   * Tướng trong đội chiến dịch có Binh Khí mở được hay đã mở, mạnh nhất trước (lực chiến một mình): mở nếu chưa, rồi rèn
   * hết vật liệu. Tướng đầu chưa mở được vì thiếu vật liệu thì dừng (để dành cho món đầu, không rải sang tướng sau). Nhóm B: sau đội
   * chiến dịch là tướng dự bị (bench, đội tháp) cùng luật, để Tinh Hồn dư khi đội chính đã tối đa không nằm im.
   */
  weapon(): void {
    if (!isUnlocked(weaponData.feature, this.state, this.content)) return;
    const codex = playerCodexBonus(this.state, this.content);
    const order = (list: string[]) => list
      .filter(id => weaponView(this.state, id, this.content)?.block === '')
      .map(id => ({ id, p: teamPower([heroInput(this.state, id, 4, this.content, codex)], simContent) }))
      .sort((a, b) => b.p - a.p)
      .map(x => x.id);
    const ids = order(this.state.lineups.campaign.map(s => s.heroId));
    if (this.modes) ids.push(...order(this.bench()));
    for (const id of ids) {
      const v = weaponView(this.state, id, this.content)!;
      if (!v.opened && !this.run({ kind: 'weapon_unlock', heroId: id })) return;
      this.run({ kind: 'weapon_upgrade', heroId: id, levels: weaponData.maxLevel });
      // Nhóm B: món chưa tối đa (hết vật liệu) thì dừng, không mở món tướng sau (bản cũ thử mở tiếp, thiếu vật liệu thì cũng dừng).
      const after = weaponView(this.state, id, this.content);
      if (this.modes && after && after.level < after.max) return;
    }
  }

  /**
   * Nhóm B: Bảo Vật như Binh Khí: tướng đội chiến dịch đủ sao, mạnh nhất trước, mở rồi nâng hết Mảnh Bảo Vật; món chưa tối đa thì
   * dừng (dồn cho một món). Tính năng mở ở ải 300.
   */
  artifact(): void {
    if (!isUnlocked(this.content.artifacts.feature, this.state, this.content)) return;
    const codex = playerCodexBonus(this.state, this.content);
    const ctx = { now: this.now, content: this.content };
    const ids = this.state.lineups.campaign.map(s => s.heroId)
      .filter(id => artifactStatus(this.state, id, ctx)?.block === '')
      .map(id => ({ id, p: teamPower([heroInput(this.state, id, 4, this.content, codex)], simContent) }))
      .sort((a, b) => b.p - a.p)
      .map(x => x.id);
    for (const id of ids) {
      const st = artifactStatus(this.state, id, ctx)!;
      if (st.lv === 0 && !this.run({ kind: 'artifact_unlock', heroId: id })) return;
      this.run({ kind: 'artifact_upgrade', heroId: id, times: this.content.artifacts.maxLevel });
      if ((artifactStatus(this.state, id, ctx)?.lv ?? 0) < this.content.artifacts.maxLevel) return;
    }
  }

  /**
   * Nhóm B, Cộng Hưởng: tướng đội chiến dịch trong ô thì gỡ ra (tướng trong ô không lên cấp được, lại kéo Năm Trụ xuống), rồi lấp ô
   * trống bằng tướng đủ sao mạnh nhất ngoài đội (lực chiến cùng cấp 50); ô đầy mà có tướng ngoài mạnh hơn người yếu nhất trong ô
   * SWAP_MARGIN lần thì thay.
   */
  resonance(): void {
    const ctx = { now: this.now, content: this.content };
    let v = resonanceView(this.state, ctx);
    if (!v.unlocked || v.open === 0) return;
    const team = new Set(this.state.lineups.campaign.map(s => s.heroId));
    v.slots.forEach((id, slot) => { if (id && team.has(id)) this.run({ kind: 'resonance_set', slot, heroId: null }); });
    v = resonanceView(this.state, ctx);
    const codex = playerCodexBonus(this.state, this.content);
    const pot = (id: string) => teamPower([heroInput(this.state, id, 4, this.content, codex, 50)], simContent);
    const cands = v.candidates.filter(id => !team.has(id)).map(id => ({ id, p: pot(id) })).sort((a, b) => b.p - a.p);
    for (const c of cands) {
      v = resonanceView(this.state, ctx);
      const empty = v.slots.findIndex(x => !x);
      if (empty >= 0) { this.run({ kind: 'resonance_set', slot: empty, heroId: c.id }); continue; }
      const worst = v.slots.map((id, slot) => ({ slot, p: pot(id!) })).sort((a, b) => a.p - b.p)[0];
      if (!worst || c.p <= worst.p * SWAP_MARGIN) break;
      this.run({ kind: 'resonance_set', slot: worst.slot, heroId: c.id });
    }
  }

  /**
   * Mỗi tuần game một lần, cộng Tinh Hồn Binh Khí của các tiệm weaponEstShops (chế độ bot chưa chơi) bằng đúng phần người
   * chơi chăm mua đủ lượt (qty x limit của món Tinh Hồn còn bày ở ải hiện tại), khi tính năng của tiệm đã mở. Ghi nguồn uoc_<tiệm>.
   */
  weaponEstimate(): void {
    const week = weekOfNow(this.now, this.content);
    let add = 0;
    for (const id of this.weaponEstShops) {
      // Mỗi tiệm một lần mỗi tuần, tính từ tuần tính năng của tiệm mở (mở giữa tuần vẫn mua được lượt của tuần đó).
      if (this.weaponEstWeek.get(id) === week) continue;
      const def = this.content.shops.shops.find(x => x.id === id);
      if (!def || (def.feature && !isUnlocked(def.feature, this.state, this.content))) continue;
      this.weaponEstWeek.set(id, week);
      const n = def.pool
        .filter(g => g.item === WEAPON_MAT && (g.minStage ?? 0) <= this.state.campaign.cleared)
        .reduce((k, g) => k + g.qty * (g.limit ?? 1), 0);
      if (n <= 0) continue;
      add += n;
      const src = (this.income[WEAPON_MAT] ??= {});
      src[`uoc_${id}`] = (src[`uoc_${id}`] ?? 0) + n;
    }
    if (add > 0) this.state = { ...this.state, items: { ...this.state.items, [WEAPON_MAT]: this.item(WEAPON_MAT) + add } };
  }

  /** Đội chưa đủ 5 (luồng người mới bắt đầu với hai tướng): thêm tướng sở hữu có lực chiến cao nhất vào ô trống theo vai. */
  fillLineup(): void {
    const lineup = this.state.lineups.campaign;
    if (lineup.length >= 5) return;
    const codex = playerCodexBonus(this.state, this.content);
    const used = new Set(lineup.map(s => s.heroId));
    const ids = Object.keys(this.state.heroes)
      .filter(id => !used.has(id))
      .map(id => ({ id, p: teamPower([heroInput(this.state, id, 4, this.content, codex, 30)], simContent) }))
      .sort((a, b) => b.p - a.p)
      .slice(0, 5 - lineup.length)
      .map(x => x.id);
    const cells = placeByRole(ids, new Set(lineup.map(s => s.cell)));
    ids.forEach((id, i) => this.run({ kind: 'place', heroId: id, cell: cells[i]! }));
  }

  /**
   * Thay khác vai: tướng ngoài đội mạnh hơn tướng yếu nhất trong đội UPGRADE_MARGIN lần khi cùng cấp thì vào thay (giữ ít nhất
   * một tướng đỡ đòn), rồi xếp lại ô theo vai. Người chơi thật bỏ tướng R nhặt lúc đầu khi có SSR; luồng người mới cần bước này.
   */
  upgradeLineup(): void {
    const lineup = this.state.lineups.campaign;
    if (lineup.length === 0) return;
    const level = Math.max(1, ...lineup.map(s => this.state.heroes[s.heroId]?.level ?? 1));
    const codex = playerCodexBonus(this.state, this.content);
    const pot = new Map(Object.keys(this.state.heroes).map(id => [id, teamPower([heroInput(this.state, id, 4, this.content, codex, level)], simContent)]));
    const team = lineup.map(s => s.heroId);
    const isTank = (id: string) => simContent.heroes[id]?.role === 'tank';
    let changed = false;
    for (let guard = 0; guard < 5; guard++) {
      const bench = Object.keys(this.state.heroes).filter(id => !team.includes(id)).sort((a, b) => pot.get(b)! - pot.get(a)!);
      const best = bench[0];
      if (!best) break;
      const tanks = team.filter(isTank).length;
      const out = [...team].filter(id => !(isTank(id) && tanks === 1 && !isTank(best)) && !(simContent.heroes[id]?.role === 'healer' && team.filter(x => simContent.heroes[x]?.role === 'healer').length === 1)).sort((a, b) => pot.get(a)! - pot.get(b)!)[0];
      if (!out || pot.get(best)! <= pot.get(out)! * UPGRADE_MARGIN) break;
      team[team.indexOf(out)] = best;
      changed = true;
    }
    // Đội không có hồi máu mà có sẵn tướng hồi máu không quá yếu thì thay tướng yếu nhất (không phải đỡ đòn duy nhất): boss chương
    // sau (hồi máu, sát thương dồn) cần người hồi; người chơi thật luôn giữ một người hồi máu.
    const isHealer = (id: string) => simContent.heroes[id]?.role === 'healer';
    if (!team.some(isHealer)) {
      const healer = Object.keys(this.state.heroes).filter(id => isHealer(id) && !team.includes(id)).sort((a, b) => pot.get(b)! - pot.get(a)!)[0];
      const tanks = team.filter(isTank).length;
      const out = [...team].filter(id => !(isTank(id) && tanks === 1)).sort((a, b) => pot.get(a)! - pot.get(b)!)[0];
      if (healer && out && pot.get(healer)! >= pot.get(out)! * HEALER_FLOOR) {
        team[team.indexOf(out)] = healer;
        changed = true;
      }
    }
    if (!changed) return;
    const order = [...team].sort((a, b) => rowPref(a) - rowPref(b));
    const cells = placeByRole(order, new Set());
    const removed = lineup.map(s => s.heroId).filter(id => !team.includes(id));
    if (!this.run({ kind: 'set_lineup', lineup: 'campaign', slots: order.map((id, i) => ({ heroId: id, cell: cells[i]! })) })) return;
    for (const id of removed) {
      this.run({ kind: 'unequip_all', heroId: id });
      this.run({ kind: 'reset_hero', heroId: id });
    }
  }

  /** Thay tướng trong đội bằng tướng cùng vai mạnh hơn SWAP_MARGIN lần khi cùng cấp; tướng ra được Đặt Lại để lấy lại vật liệu. */
  pickLineup(): void {
    const lineup = this.state.lineups.campaign;
    const level = Math.max(1, ...lineup.map(s => this.state.heroes[s.heroId]?.level ?? 1));
    const codex = playerCodexBonus(this.state, this.content);
    const pot = (id: string) => {
      const u = heroInput(this.state, id, 4, this.content, codex, level);
      return teamPower([u], simContent);
    };
    const used = new Set(lineup.map(s => s.heroId));
    for (const slot of lineup) {
      const role = simContent.heroes[slot.heroId]!.role;
      const cur = pot(slot.heroId);
      let best: { id: string; p: number } | null = null;
      for (const id of Object.keys(this.state.heroes)) {
        if (used.has(id) || simContent.heroes[id]?.role !== role) continue;
        const p = pot(id);
        if (p > cur * SWAP_MARGIN && (!best || p > best.p)) best = { id, p };
      }
      if (!best) continue;
      const old = slot.heroId;
      if (!this.run({ kind: 'place', heroId: best.id, cell: slot.cell })) continue;
      used.delete(old);
      used.add(best.id);
      this.run({ kind: 'unequip_all', heroId: old });
      this.run({ kind: 'reset_hero', heroId: old });
    }
  }

  /**
   * Đội dự bị cho tháp (luật cấm phe, cấm vai): BENCH tướng ngoài đội có lực chiến cao nhất khi cùng cấp 50, chỉ lên cấp bằng phần
   * vật liệu còn lại sau khi cả đội chiến dịch đã kẹt (trần sao hay hết vật liệu).
   */
  bench(): string[] {
    const team = new Set(this.state.lineups.campaign.map(s => s.heroId));
    const codex = playerCodexBonus(this.state, this.content);
    return Object.keys(this.state.heroes)
      .filter(id => !team.has(id))
      .map(id => ({ id, p: teamPower([heroInput(this.state, id, 4, this.content, codex, 50)], simContent) }))
      .sort((a, b) => b.p - a.p)
      .slice(0, BENCH)
      .map(x => x.id);
  }

  /** Lên cấp đều: luôn nâng tướng cấp thấp nhất trong ids (mặc định đội chiến dịch), gặp mốc thì đột phá, kẹt thì bỏ tướng đó. */
  levelTeam(ids: string[] = this.state.lineups.campaign.map(s => s.heroId)): void {
    const stuck = new Set<string>();
    for (let guard = 0; guard < 2000; guard++) {
      const open = ids.filter(id => !stuck.has(id));
      if (open.length === 0) break;
      const id = open.reduce((a, b) => (this.state.heroes[b]!.level < this.state.heroes[a]!.level ? b : a));
      if (this.run({ kind: 'level_up', heroId: id })) continue;
      if (this.run({ kind: 'breakthrough', heroId: id })) continue;
      stuck.add(id);
    }
  }

  /** Rèn bằng Bản Vẽ, mặc tốt nhất, cường hóa món đang mặc (thấp nhất trước), phân rã món trong kho. */
  gear(): void {
    for (let t = 8; t >= 1; t--) this.repeat(() => ({ kind: 'forge', tier: t }), 10);
    const ids = this.state.lineups.campaign.map(s => s.heroId);
    for (const id of ids) this.run({ kind: 'equip_best', heroId: id });
    const worn = () => ids.flatMap(id => this.state.heroes[id]!.equip.filter((e): e is string => !!e));
    const stuck = new Set<string>();
    for (let guard = 0; guard < 400; guard++) {
      const list = worn().filter(e => !stuck.has(e));
      if (list.length === 0) break;
      const e = list.reduce((a, b) => (this.state.equipment[b]!.plus < this.state.equipment[a]!.plus ? b : a));
      if (!this.run({ kind: 'enhance', equipId: e })) stuck.add(e);
    }
    const spare = Object.entries(this.state.equipment).filter(([, eq]) => !eq.owner).map(([id]) => id);
    if (spare.length) this.run({ kind: 'dismantle', equipIds: spare });
  }

  // Trận

  /** Đánh ải kế tiếp tới khi thua: mỗi phiên dừng ở trận thua đầu, cả ngày dừng khi đủ DAILY_LOSSES trận thua. */
  campaign(): void {
    while (!this.sessionLost && this.losses < DAILY_LOSSES && this.state.campaign.cleared < this.content.maxStage) {
      const stage = this.state.campaign.cleared + 1;
      const team = this.campaignTeam(stage);
      // Ải 30 của chương có luật trận (chapters.json boss.modifiers, chương 12 rowSlow, chương 13 hazard) đánh kèm luật như
      // campaign-tune dò. battleInputFor của core chưa chép stageDef(stage).modifiers vào trận chiến dịch (báo cáo Phase
      // 53 balance-s2); bot theo thiết kế để số đo đúng khi core sửa.
      const sd = stageDef(stage);
      const r = this.battle(team, sd.team, ['stage', stage], sd.modifiers ? { modifiers: sd.modifiers } : {});
      this.onStage?.({ day: this.day0, stage, win: r.win, team, state: this.state });
      this.run({ kind: 'battle_end', mode: 'campaign', win: r.win, lost: r.lost, damage: r.damage, stage });
      if (!r.win) { this.losses++; this.sessionLost = true; continue; }
      // Core từ chối qua ải (chương 11 tới 15 khóa tới ngày mở Mùa 2) thì thôi đánh ải phiên này, không lặp mãi.
      if (!this.run({ kind: 'win_stage', stage })) break;
      this.chapterChests();
      this.run({ kind: 'claim_all_mail' });
      this.heroes();
    }
  }

  chapterChests(): void {
    for (const ch of this.content.campaign.chapters) {
      for (const c of ch.chests) this.run({ kind: 'claim_chapter_chest', chapter: ch.id, at: c.at });
    }
  }

  /**
   * Tinh Anh: thắng ải mở chưa đủ 3 sao (mỗi ải một lần thử mỗi phiên), rồi càn quét bằng vé còn lại ải 3 sao mà tướng rơi
   * mảnh tuần này đang trong đội (tướng ít sao nhất trước); không có thì ải 3 sao cao nhất.
   */
  elite(): void {
    if (!isUnlocked(this.content.elite.feature, this.state, this.content)) return;
    const week = eliteWeek(dayKey(this.now, this.content.economy.daily), this.content.elite);
    const team = new Set(this.state.lineups.campaign.map(s => s.heroId));
    let best: string | null = null;
    let bestStar = Infinity;
    const consider = (id: string) => {
      const hero = eliteShardHero(eliteStage(id, this.content.elite)!.def, week);
      const star = hero && team.has(hero) ? this.state.heroes[hero]!.star : 100;
      if (star <= bestStar) { best = id; bestStar = star; }
    };
    for (const id of ELITE_IDS) {
      if (eliteLock(this.state, id, this.content)) break;
      const stars = this.state.campaign.eliteStars[id] ?? 0;
      if (stars >= 3) { consider(id); continue; }
      // Ải đã thắng mà chưa đủ 3 sao (điều kiện phe, thời gian) không đánh lại, để vé dành cho càn quét.
      if (stars > 0 || this.item(this.content.elite.ticket) <= 0) continue;
      const full = eliteStage(id, this.content.elite)!;
      const r = this.battle(this.campaignTeam(), full.team, ['elite', id], { maxTime: full.maxTime, modifiers: full.modifiers });
      this.run({ kind: 'battle_end', mode: 'elite', win: r.win, lost: r.lost, damage: r.damage });
      if (!r.win) break;
      this.run({ kind: 'elite_win', elite: id, time: Math.min(full.maxTime, r.time), fallen: r.lost });
      if ((this.state.campaign.eliteStars[id] ?? 0) >= 3) consider(id);
    }
    for (const c of this.content.elite.chapters) for (let i = 0; i < c.chests.length; i++) this.run({ kind: 'claim_elite_chest', chapter: c.chapter, index: i });
    const left = this.item(this.content.elite.ticket);
    // Càn quét mở ở VIP 2 (sweep.json); chưa đủ VIP thì đánh tay ải 3 sao đó từng vé (cùng thưởng, tốn thời gian người chơi).
    if (best && left > 0 && !this.run({ kind: 'elite_sweep', elite: best, count: left })) {
      for (let i = 0; i < left; i++) if (!this.run({ kind: 'elite_win', elite: best, time: 1, fallen: 0 })) break;
    }
  }

  /** Phó bản tài nguyên: thắng bậc mở kế tiếp, càn quét bậc cao nhất bằng mọi vé (hồ sơ mid mua thêm vé). */
  dungeons(): void {
    for (const def of dungeonData.dungeons) {
      const opts = { now: this.now, content: this.content };
      let v = dungeonView(this.state, def.id, opts);
      if (!v?.unlocked) continue;
      for (const t of v.tiers) {
        if (t.cleared || !t.open || this.item(v.ticket) <= 0) continue;
        const r = this.battle(this.campaignTeam(), dungeonTeam(def.id, t.tier), ['dungeon', def.id, t.tier], { maxTime: dungeonData.maxTime });
        this.run({ kind: 'battle_end', mode: 'dungeon', win: r.win, lost: r.lost, damage: r.damage });
        if (!r.win || !this.run({ kind: 'dungeon_win', dungeon: def.id, tier: t.tier })) break;
        v = dungeonView(this.state, def.id, opts)!;
      }
      if (this.spec.gemBuys) this.repeat(() => ({ kind: 'buy_ticket', item: v!.ticket }), 2);
      const top = this.state.dungeons[def.id]?.topTier ?? 0;
      const left = this.item(v!.ticket);
      // Chưa đủ VIP để càn quét thì đánh tay bậc cao nhất từng vé (bậc đã thắng nên thắng lại được).
      if (top > 0 && left > 0 && !this.run({ kind: 'dungeon_sweep', dungeon: def.id, tier: top, count: left })) {
        for (let i = 0; i < left; i++) if (!this.run({ kind: 'dungeon_win', dungeon: def.id, tier: top })) break;
      }
    }
  }

  /** Tháp chính: đội tháp xếp theo luật tầng kế (lọc tướng bị cấm, phủ trận pháp bắt buộc), leo tới khi thua một trận. */
  tower(): void {
    if (!isUnlocked(this.content.tower.feature, this.state, this.content)) return;
    try {
      for (let guard = 0; guard < 60; guard++) {
        const floor = this.state.tower.floor + 1;
        const def = towerFloor(floor, this.content.tower);
        const slots = ruleLineup(this.state, def.rules, this.content);
        if (!this.run({ kind: 'set_lineup', lineup: 'tower', slots })) return;
        const team = teamInputOf(this.state, slots, this.content);
        const r = this.battle(team, def.team, ['tower', floor], { maxTime: def.maxTime });
        this.run({ kind: 'battle_end', mode: 'tower', win: r.win, lost: r.lost, damage: r.damage });
        if (!r.win || !this.run({ kind: 'tower_win', tower: MAIN_TOWER, floor })) return;
      }
    } finally {
      // Nhóm B: gỡ đội tháp sau khi leo để tướng rảnh đi công tác (core từ chối gửi tướng đang ở đội hình nào).
      if (this.on('expedition')) this.run({ kind: 'set_lineup', lineup: 'tower', slots: [] });
    }
  }

  /**
   * Nhóm B, Tháp Phe (mở ở ải 150): mỗi phiên leo từng tháp phe mở hôm nay tới khi thua một trận, đội là tướng phe đó mạnh nhất (luật
   * onlyFaction của tầng), không đủ người thì vẫn đánh với số đang có. Leo xong gỡ đội như Tháp chính.
   */
  factionTowers(): void {
    const view = towerView(this.state, { now: this.now, content: this.content });
    for (const t of view.factions) {
      if (!t.unlocked || !t.open || !t.faction) continue;
      const key = factionLineupKey(t.faction);
      try {
        for (let guard = 0; guard < 30; guard++) {
          const floor = (this.state.tower.factionFloors[t.faction] ?? 0) + 1;
          const def = factionTowerFloor(t.faction, floor, this.content.factionTowers);
          if (!def) break;
          const slots = ruleLineup(this.state, def.rules, this.content);
          if (slots.length === 0 || !this.run({ kind: 'set_lineup', lineup: key, slots })) break;
          const team = teamInputOf(this.state, slots, this.content);
          const r = this.battle(team, def.team, ['ftower', t.faction, floor], { maxTime: def.maxTime });
          this.run({ kind: 'battle_end', mode: 'tower', win: r.win, lost: r.lost, damage: r.damage });
          if (!r.win || !this.run({ kind: 'tower_win', tower: t.faction, floor })) break;
        }
      } finally {
        this.run({ kind: 'set_lineup', lineup: key, slots: [] });
      }
    }
  }

  /** Trận của phiên giả dựng bằng battleInputFor như client (đội, Linh Thú, Hợp Kích, luật của chế độ); trả log sim. */
  private sessionBattle(spec: BattleSpec, seed: number): BattleLog {
    const session: BattleSession = { id: 'bot', spec, seed, at: this.now, expiresAt: this.now + DAY_MS };
    return simulateBattle(battleInputFor(this.state, session, this.content), simContent);
  }

  /**
   * Nhóm B, Giữ Cổng (mở ở ải 60): dùng hết vé (phát mỗi ngày). Độ khó: cái cho nhiều Gạch Cổng nhất ở lượt gần nhất của nó; độ khó
   * chưa đánh coi như lời nhất (thử ngay khi mở); đầu mỗi tuần game xóa số của các độ khó trên độ khó đang chọn để thử lại khi đội mạnh
   * lên. Kết quả nộp lấy từ sim như submit_battle (waves, máu Cổng, giây, thắng khi dọn đủ sóng và Cổng còn máu).
   */
  gate(): void {
    const ctx = { now: this.now, content: this.content };
    const d = this.content.gate;
    const week = weekOfNow(this.now, this.content);
    for (let k = 0; k < 10; k++) {
      const v = gateView(this.state, ctx);
      if (!v.unlocked || v.tickets <= 0) return;
      const open = v.difficulties.filter(x => x.open);
      if (open.length === 0) return;
      const score = (id: string) => this.gateXu.get(id) ?? Infinity;
      if (this.gateRetryWeek !== week) {
        this.gateRetryWeek = week;
        const pick = [...open].sort((a, b) => score(b.id) - score(a.id))[0]!;
        const idx = open.findIndex(x => x.id === pick.id);
        for (const x of open.slice(idx + 1)) this.gateXu.delete(x.id);
      }
      // Bằng nhau thì độ khó cao hơn (đứng sau trong dữ liệu).
      const diff = open.reduce((best, x) => (score(x.id) >= score(best.id) ? x : best));
      if (!this.run({ kind: 'gate_start', difficulty: diff.id })) return;
      const run = this.state.gate.run!;
      const log = this.sessionBattle({ mode: 'gate', difficulty: diff.id }, run.seed);
      const sc = log.score ?? {};
      const waves = sc.wavesCleared ?? 0;
      const gateHp = Math.round(sc.gateHp ?? 0);
      const win = log.winner === 0 && waves === (sc.wavesTotal ?? d.waves.count) && gateHp > 0;
      const time = Math.min(log.duration, gateWaveAt(d.waves.count, d) + d.waves.tail);
      const before = this.item(d.currency);
      const lost = log.units.filter(u => u.side === 0 && !u.spawn && (log.finalHp[u.uid] ?? 0) <= 0).length;
      const damage = Math.round(log.units.filter(u => u.side === 0).reduce((n, u) => n + (log.damageDealt[u.uid] ?? 0), 0));
      if (!this.run({ kind: 'gate_submit', difficulty: diff.id, waves, gateHp, time, win })) return;
      this.run({ kind: 'battle_end', mode: 'gate', win, lost, damage });
      this.gateXu.set(diff.id, this.item(d.currency) - before);
    }
  }

  /**
   * Nhóm B, Mê Cung (mở ở ải 65, một lượt mỗi tuần game): phiên đầu ngày đi tiếp tới khi lượt kết thúc, qua hết tầng hay kẹt. Cách đi
   * Rút gọn từ kiểu 'smart' của packages/data/scripts/maze-lib.ts:
   *   - còn lựa chọn chờ: di vật lấy món điểm cao nhất (độ hiếm nhân phần đội hợp vai, phe); trại thuê người đầu tiên khi còn chỗ;
   *     thương nhân mua hồi máu khi có người dưới 70% máu hay đã ngã, rồi di vật đủ tiền, xong thì rời;
   *   - ô trận đang đứng chưa thắng: đánh (start_battle, submit_battle với kết quả sim như client); thua mà còn người thì đánh lại;
   *   - chọn ô kế: đội đau (có người ngã hay dưới 50% máu) thì ưu tiên suối; không thì di vật, rương, tinh anh khi khỏe, trận thường,
   *     trại khi còn chỗ thuê, thương nhân, suối.
   */
  maze(): void {
    if (mazeLock(this.state, this.content)) return;
    for (let guard = 0; guard < 120; guard++) {
      // Lượt tuần hiện tại; tuần mới chưa mở thì mazeRunOf dựng lượt sẽ mở (chưa ghi), mở thật ở maze_move đầu tiên.
      const m = mazeRunOf(this.state, this.now, this.content);
      if (m.ended || m.floor >= mazeData.floors) return;
      if (m.offer) {
        if (!this.mazeOffer(m)) this.run({ kind: 'maze_pick', index: -1 });
        continue;
      }
      if (m.at && !m.visited.includes(m.at)) {
        const node = mazeNodeOf(m, m.at);
        if (node && (node.kind === 'battle' || node.kind === 'elite' || node.kind === 'boss')) {
          if (!this.run({ kind: 'start_battle', spec: { mode: 'maze', node: m.at } })) return;
          const session = this.state.battle.session!;
          const log = simulateBattle(battleInputFor(this.state, session, this.content), simContent);
          const summary = { winner: log.winner === 0 ? 0 : 1, duration: log.duration, ...(log.score ? { score: log.score } : {}) } as const;
          if (!this.run({ kind: 'submit_battle', battleId: session.id, inputs: [], summary })) return;
          continue;
        }
      }
      const next = mazeReachable(m);
      if (next.length === 0) return;
      if (!this.run({ kind: 'maze_move', node: this.mazeChoose(m, next) })) return;
    }
  }

  private mazeChoose(m: MazeRun, ids: string[]): string {
    const team = Object.values(m.team);
    const hurt = team.some(t => t.hp <= 0 || t.hp < 0.5);
    const healthy = team.filter(t => t.hp > 0).every(t => t.hp >= 0.7);
    const rank = (kind: string): number => {
      if (hurt && kind === 'spring') return 0;
      switch (kind) {
        case 'relic': return 1;
        case 'chest': return 2;
        case 'elite': return healthy ? 3 : 6;
        case 'battle': return 4;
        case 'camp': return m.mercs.length < mazeData.mercMax ? 5 : 8;
        case 'merchant': return 7;
        case 'spring': return 9;
        default: return 10;
      }
    };
    return [...ids].sort((a, b) => rank(mazeNodeOf(m, a)?.kind ?? '') - rank(mazeNodeOf(m, b)?.kind ?? ''))[0]!;
  }

  /** Lựa chọn đang chờ ở ô di vật, trại, thương nhân; true là đã chọn được một món (vòng sau xem tiếp). */
  private mazeOffer(m: MazeRun): boolean {
    const offer = m.offer!;
    const d = mazeData;
    const fielded = Object.keys(m.team).filter(id => m.team[id]!.hp > 0);
    const relicScore = (id: string) => {
      const r = mazeRelicById[id];
      if (!r) return 0;
      const fit = r.role || r.faction
        ? fielded.filter(h => (!r.role || simContent.heroes[h]?.role === r.role) && (!r.faction || simContent.heroes[h]?.faction === r.faction)).length / Math.max(1, fielded.length)
        : 1;
      return [0, 1, 1.8, 3][r.rarity]! * fit;
    };
    if (offer.kind === 'relic') {
      if (m.relics.length >= d.relicMax) return false;
      const best = offer.ids.map((id, i) => ({ i, s: relicScore(id) })).sort((a, b) => b.s - a.s)[0]!;
      return !!this.run({ kind: 'maze_pick', index: best.i });
    }
    if (offer.kind === 'camp') return m.mercs.length < d.mercMax && !!this.run({ kind: 'maze_pick', index: 0 });
    const coins = this.item(d.currency);
    const needHeal = Object.values(m.team).some(t => t.hp < 0.7);
    const order = offer.ids
      .map((id, i) => ({ id, i, price: mazeGoodPrice(id) }))
      .filter(x => x.price >= 0 && x.price <= coins)
      .filter(x => (x.id === 'heal' ? needHeal : x.id.startsWith('relic:') ? m.relics.length < d.relicMax : false))
      .sort((a, b) => (a.id === 'heal' ? -1 : b.id === 'heal' ? 1 : relicScore(b.id.slice(6)) - relicScore(a.id.slice(6))));
    return order.length > 0 && !!this.run({ kind: 'maze_pick', index: order[0]!.i });
  }

  /**
   * Nhóm B, Đi Công Tác (mở ở ải 50): mỗi phiên nhận lượt đã về, rồi lấp ô trống bằng đơn dài nhất trước (mỗi ô chỉ nhận một lượt mỗi
   * phiên nên đơn dài lời hơn); tướng gửi là tướng yếu nhất rảnh (không ở đội hình nào, không đang đi, không trong đội dự bị), đủ yêu
   * cầu phe hay vai khi được. Hết đơn mà còn ô thì đổi bảng một lần miễn phí mỗi ngày.
   */
  expeditions(): void {
    const ctx = { now: this.now, content: this.content };
    if (!expeditionView(this.state, ctx).unlocked) return;
    this.run({ kind: 'expedition_claim_all' });
    const codex = playerCodexBonus(this.state, this.content);
    const keep = new Set(this.bench());
    for (let round = 0; round < 2; round++) {
      let v = expeditionView(this.state, ctx);
      const offers = v.board.filter(o => !o.taken).sort((a, b) => b.hours - a.hours);
      for (const o of offers) {
        v = expeditionView(this.state, ctx);
        if (v.used >= v.slots) return;
        const free = Object.keys(this.state.heroes)
          .filter(id => !keep.has(id) && !heroAway(this.state, id) && !heroLineupKey(this.state, id, this.content))
          .map(id => ({ id, p: teamPower([heroInput(this.state, id, 4, this.content, codex)], simContent) }))
          .sort((a, b) => a.p - b.p)
          .map(x => x.id);
        const m = expeditionMission(o.mission, this.content.expedition);
        if (!m || free.length < m.heroes) continue;
        const fit = free.filter(id => expeditionMatches(m.need, [id]) > 0).slice(0, Math.min(m.need.count, m.heroes));
        const rest = free.filter(id => !fit.includes(id)).slice(0, m.heroes - fit.length);
        this.run({ kind: 'expedition_start', offer: o.index, heroes: [...fit, ...rest] });
      }
      v = expeditionView(this.state, ctx);
      if (v.used >= v.slots || v.refreshFree <= 0 || !this.run({ kind: 'expedition_refresh' })) return;
    }
  }

  /** Săn Boss: đánh hết vé trong ngày bằng đội chiến dịch, nộp sát thương lên boss (sim chế độ boss). */
  boss(): void {
    if (bossLock(this.state, this.content)) return;
    for (let k = 0; k < 5; k++) {
      if (!this.run({ kind: 'boss_start' })) return;
      const run = this.state.boss.run!;
      const def = bossBattle(run.boss, run.stage, run.maxHp, run.hp, this.content.boss)!;
      const r = this.battle(this.campaignTeam(), { units: [def.unit] }, ['boss', k], {
        mode: 'boss', maxTime: def.maxTime, ...(def.modifiers.length ? { modifiers: def.modifiers } : {})
      });
      const damage = Math.max(0, Math.min(run.hp, Math.round(r.bossDamage)));
      this.run({ kind: 'battle_end', mode: 'boss', win: r.win, lost: r.lost, damage: r.damage });
      this.run({ kind: 'boss_submit', boss: run.boss, damage, time: Math.min(def.maxTime, r.time), killed: damage === run.hp });
    }
  }

  /** Rút chốt hằng ngày, thắng đủ ba màn bằng thứ tự thắng đầu tiên (người chơi chăm). */
  pinpull(): void {
    if (!this.dot4) return;
    const v = pinpullView(this.state, { now: this.now, content: this.content });
    if (!v.unlocked) return;
    for (const l of v.levels) if (!l.won) this.run({ kind: 'pinpull_win', level: l.level.id, order: l.level.wins[0]! });
  }

  /** Nhận mọi bậc thân mật đã đủ điểm. */
  intimacy(): void {
    if (!this.dot4) return;
    for (const [id, h] of Object.entries(this.state.intimacy?.heroes ?? {})) {
      for (let k = 0; k < 5 && h.claimed + k < intimacyLevel(h.exp); k++) if (!this.run({ kind: 'intimacy_claim', heroId: id })) break;
    }
  }

  /** Banner tân thủ, quay khi đủ phù rồi chốt kết quả có nhiều SSR nhất trong các lần quay (quay hết lượt nếu chưa có 2 SSR). */
  rookie(): void {
    if (!this.dot4) return;
    const r = this.state.rookie;
    const def = this.content.gacha.rookie;
    if (!def || r?.done || !isUnlocked('summon', this.state, this.content)) return;
    const ssr = () => (this.state.rookie?.pending ?? []).filter(id => simContent.heroes[id]?.rarity === 'SSR').length;
    if (!r?.pending && !this.run({ kind: 'rookie_roll' })) return;
    while (!this.state.rookie?.done && ssr() < 2) if (!this.run({ kind: 'rookie_roll' })) break;
    if (!this.state.rookie?.done) this.run({ kind: 'rookie_lock' });
  }

  /** Thử Thách Trận Pháp: nộp lời giải mẫu của câu hôm nay (người chơi chăm giải được mỗi ngày). */
  puzzle(): void {
    const v = puzzleView(this.state, { now: this.now, content: this.content });
    if (!v.unlocked || v.solved) return;
    this.run({ kind: 'puzzle_submit', puzzle: v.puzzle.id, placement: v.puzzle.solution.map(s => ({ heroId: s.heroId, cell: s.cell })) });
  }

  /** Đấu trường: đánh ô 1 hết vé trong ngày (bậc thang: đối thủ là mục tiêu đã chốt của lượt). */
  arena(): void {
    if (!isUnlocked(this.content.arena.feature, this.state, this.content)) return;
    for (let k = 0; k < 10; k++) {
      if (!this.run({ kind: 'arena_fight', slot: 1 })) return;
      const opp = arenaRunOpponent(this.state, this.content)!;
      const ad = this.content.arena;
      const r = this.battle(this.campaignTeam(), { units: opp.team }, ['arena', k], {
        mode: 'arena', maxTime: ad.maxTime, ...(ad.modifiers.length ? { modifiers: ad.modifiers } : {})
      });
      this.run({ kind: 'battle_end', mode: 'arena', win: r.win, lost: r.lost, damage: r.damage });
      this.run({ kind: 'arena_submit', win: r.win });
    }
  }

  /**
   * Boss Sự Kiện của lượt ev: đánh hết lượt trong ngày (ghi bossHits), bấm Để sau ở hộp thoại stunt đủ lượt ngày, nhận mốc
   * máu chung theo máu chung giả định (giảm đều tới hết ở BOSS_CLEAR_AT thời gian lượt; event_boss_claim cần ext như máy chủ điền).
   */
  eventBoss(ev: ActiveEvent): void {
    const b = ev.def.boss;
    if (ev.def.stunt) this.repeat(() => ({ kind: 'stunt_dismiss', event: ev.def.id }), ev.def.stunt.dismissDaily ?? 10);
    if (!b) return;
    for (let k = 0; k < b.fightsPerDay; k++) {
      const res = this.run({ kind: 'event_boss_fight', event: ev.def.id });
      if (!res) break;
      const m = res.meta as { pct: number; damage: number; points: number; win: boolean };
      this.bossHits.push({ day: this.day0, event: ev.def.id, pct: m.pct, damage: m.damage, points: m.points, win: m.win, stage: this.state.campaign.cleared });
    }
    const pct = Math.min(100, Math.floor((100 * (this.now - ev.startAt)) / ((ev.endAt - ev.startAt) * BOSS_CLEAR_AT)));
    this.nextExt = { eventBoss: { [ev.def.id]: { run: ev.run, pct } } };
    try {
      b.milestones.forEach((m, index) => { if (m.pct <= pct) this.run({ kind: 'event_boss_claim', event: ev.def.id, index }); });
    } finally {
      this.nextExt = undefined;
    }
  }

  /** Nhận mọi nhiệm vụ ngày, mốc Hoạt Động ngày và tuần, thành tựu, Việc Công Ty, mốc Lục. */
  quests(): void {
    const q = this.content.quests;
    for (const d of q.daily) this.run({ kind: 'claim_quest', id: d.id });
    for (let i = 0; i < q.activity.milestones.length; i++) this.run({ kind: 'claim_activity', scope: 'daily', index: i });
    for (let i = 0; i < q.weekly.milestones.length; i++) this.run({ kind: 'claim_activity', scope: 'weekly', index: i });
    const board = questBoard(this.state, { now: this.now, content: this.content });
    for (const a of board.achievements) if (a.ready) this.repeat(() => ({ kind: 'claim_achievement', id: a.def.id }), 10);
    this.repeat(() => ({ kind: 'claim_company' }), 20);
    // Sự kiện đang chạy: đăng nhập sự kiện, mọi mốc điểm đủ (mốc chọn tướng lấy tướng đầu danh sách chưa có).
    for (const ev of this.fullEvents ? activeEventsFor(this.state, this.now, this.content) : activeEvents(this.now, this.content)) {
      if (this.fullEvents) this.eventBoss(ev);
      this.run({ kind: 'event_login', event: ev.def.id });
      (ev.def.points?.milestones ?? []).forEach((m, index) => {
        const pick = m.pick?.find(id => !this.state.heroes[id]) ?? m.pick?.[0];
        this.run({ kind: 'event_claim', event: ev.def.id, index, ...(pick ? { pick } : {}) });
      });
      // Bước Nhập Môn (chỉ bước đang làm nhận được, nên thử lần lượt), cửa hàng sự kiện. Bước xem Thiên Thư Lục
      // (codex_viewed lọc heroId UR của lượt) thì mở trang UR đó như người chơi bấm Đi tới.
      if (ev.def.chain?.steps.some(s => s.event === 'codex_viewed')) {
        const ur = eventFeaturedUr(ev, this.content);
        if (ur) this.run({ kind: 'client_event', event: 'codex_viewed', heroId: ur });
      }
      (ev.def.chain?.steps ?? []).forEach((_, index) => this.run({ kind: 'event_claim', event: ev.def.id, index, step: true }));
      if (ev.def.shop) this.eventShop(ev);
    }
    for (const s of teamSetStatus(this.state)) if (s.claimable) this.run({ kind: 'claim_team_set', id: s.def.id });
    for (let i = 0; i < this.content.progression.codex.milestones.length; i++) this.run({ kind: 'claim_codex', milestone: i });
    this.run({ kind: 'claim_all_mail' });
    this.openChests();
  }

  /**
   * Cửa hàng sự kiện theo GOOD_ORDER: mua món đứng trước khi đủ tiền; món đứng trước còn lượt mà chưa đủ tiền thì để dành, trừ phiên
   * cuối của lượt (còn dưới 10 giờ, tiền dư sắp đổi ra vàng) thì mua tiếp các món sau.
   */
  eventShop(ev: ActiveEvent): void {
    const shop = ev.def.shop!;
    const rank = (id: string) => { const i = GOOD_ORDER.indexOf(id); return i < 0 ? GOOD_ORDER.length : i; };
    const last = ev.endAt - this.now < 10 * HOUR_MS;
    const goods = [...shop.goods].sort((a, b) => rank(a.id) - rank(b.id));
    for (const g of goods) {
      // Lượt đã đổi: thử từng lượt một tới khi core từ chối (hết lượt hay hết tiền).
      let bought = 0;
      while (bought < g.limit && this.run({ kind: 'event_buy', event: ev.def.id, good: g.id, count: 1 })) bought++;
      const p = this.state.events[ev.def.id];
      const left = g.limit - (p?.run === ev.run ? p.bought[g.id] ?? 0 : bought);
      if (left > 0 && !last) return;
    }
  }

  /** Thăng UR tướng đủ điều kiện (lệnh tự kiểm sao, thức tỉnh, Ấn, vàng), tướng trong đội chiến dịch trước. */
  ascend(): void {
    const team = new Set(this.state.lineups.campaign.map(s => s.heroId));
    const ids = ascendData.heroes.map(h => h.heroId).sort((a, b) => Number(team.has(b)) - Number(team.has(a)));
    for (const id of ids) {
      if (this.state.heroes[id] && !this.state.heroes[id]!.ascended && this.run({ kind: 'ascend_hero', heroId: id })) return;
    }
  }

  row(d: number): BotDayRow {
    const s = this.state;
    const lineup = s.lineups.campaign.map(x => s.heroes[x.heroId]).filter(h => !!h);
    const tiers = s.lineups.campaign.flatMap(x => s.heroes[x.heroId]?.equip ?? []).map(e => (e ? s.equipment[e]?.tier ?? 0 : 0));
    return {
      day: d,
      profile: this.profile,
      stage: s.campaign.cleared,
      chapter: this.content.stageChapter(Math.min(this.content.maxStage, s.campaign.cleared + 1)),
      power: arenaPower(s, this.content),
      diamonds: this.item(GEM),
      diamondsEarned: this.earned,
      diamondsSpent: this.spent,
      gold: this.item(GOLD),
      heroes: Object.keys(s.heroes).length,
      ssr: Object.keys(s.heroes).filter(id => simContent.heroes[id]?.rarity === 'SSR').length,
      topLevel: Math.max(0, ...lineup.map(h => h!.level)),
      topStar: Math.max(0, ...lineup.map(h => h!.star)),
      equipTier: Math.max(0, ...tiers),
      towerFloor: s.tower.floor,
      arenaPoints: s.arena.season > 0 ? s.arena.points : 0,
      losses: this.losses,
      ur: Object.keys(s.heroes).filter(id => simContent.heroes[id]?.rarity === 'UR').length,
      ascended: Object.values(s.heroes).filter(h => h.ascended).length,
      an: this.item(AN),
      anEarned: Object.values(this.income[AN] ?? {}).reduce((a, b) => a + b, 0),
      tickets: this.item(TICKET),
      ticketsEarned: Object.values(this.income[TICKET] ?? {}).reduce((a, b) => a + b, 0),
      weeklyPulls: this.pullsToday,
      weapon: Math.max(-1, ...Object.values(s.heroes).map(h => (typeof h.weapon === 'number' ? h.weapon : -1))),
      weaponMat: this.item(WEAPON_MAT),
      weaponMatEarned: Object.values(this.income[WEAPON_MAT] ?? {}).reduce((a, b) => a + b, 0),
      ...this.petRow(),
      gemShopPaid: this.gemShopPaid,
      saleSaved: Math.round(this.saleSaved),
      factionFloors: Object.values(s.tower.factionFloors ?? {}).reduce((a, b) => a + b, 0),
      gateRuns: s.gate.runs,
      mazeCleared: s.maze?.cleared ?? 0,
      expeditions: s.expeditions.done,
      resonance: (s.resonance ?? []).filter(x => !!x).length,
      artifacts: Object.values(s.heroes).filter(h => h.artifactLv > 0).length
    };
  }

  petRow(): Pick<BotDayRow, 'petStar' | 'petLevel' | 'petShards' | 'petShardsEarned'> {
    const id = petsOf(this.state).active;
    const own = id ? petsOf(this.state).owned[id] : undefined;
    const item = petShardItem(id ?? PET_STARTER);
    return {
      petStar: own?.star ?? 0,
      petLevel: own?.level ?? 0,
      petShards: this.item(item),
      petShardsEarned: Object.values(this.income[item] ?? {}).reduce((a, b) => a + b, 0)
    };
  }
}


// Đội tháp theo luật (rút gọn từ packages/data/scripts/tower-lib.ts)

const ROW_CELLS = [[1, 0, 2], [4, 3, 5], [7, 6, 8]] as const;

/** Hàng nên đứng (0 trước, 1 giữa, 2 sau) theo vai. */
function rowPref(id: string): number {
  const def = simContent.heroes[id]!;
  if (def.role === 'tank' || def.role === 'warrior') return 0;
  if (def.role === 'assassin' || def.role === 'control') return 1;
  return 2;
}

function placeByRole(ids: readonly string[], used: Set<number>): number[] {
  return ids.map(id => {
    const want = rowPref(id);
    const order = [want, ...[0, 1, 2].filter(r => r !== want)];
    const c = order.flatMap(r => ROW_CELLS[r]!).find(x => !used.has(x))!;
    used.add(c);
    return c;
  });
}

/** Đội tháp: tướng sở hữu mạnh nhất qua luật cấm, tối đa theo maxHeroes; có trận pháp bắt buộc thì phủ hình đầu tiên vừa đủ người. */
function ruleLineup(state: PlayerState, rules: readonly LineupRule[], content: GameContent): Slot[] {
  const codex = playerCodexBonus(state, content);
  const max = Math.min(5, ...rules.flatMap(r => (r.kind === 'maxHeroes' ? [r.n] : [])));
  // Nhóm B: tướng đang đi công tác không xếp được (core từ chối), người chơi chọn tướng khác.
  const ids = Object.keys(state.heroes)
    .filter(id => !heroAway(state, id))
    .filter(id => rules.every(r => {
      const d = simContent.heroes[id];
      if (!d) return false;
      if (r.kind === 'banRole') return d.role !== r.role;
      if (r.kind === 'banFaction') return d.faction !== r.faction;
      if (r.kind === 'onlyFaction') return d.faction === r.faction;
      return true;
    }))
    .map(id => ({ id, p: teamPower([heroInput(state, id, 4, content, codex)], simContent) }))
    .sort((a, b) => b.p - a.p)
    .slice(0, max)
    .map(x => x.id);
  const formation = rules.find(r => r.kind === 'requireFormation');
  if (formation?.kind === 'requireFormation') {
    const shape = simContent.formations.find(f => f.id === formation.id)?.shapes.find(s => s.length <= ids.length);
    if (shape) {
      const inShape = [...ids.slice(0, shape.length)].sort((a, b) => rowPref(a) - rowPref(b));
      const cells = [...shape].sort((a, b) => a - b);
      const rest = ids.slice(shape.length);
      const restCells = placeByRole(rest, new Set(cells));
      return [...inShape.map((id, i) => ({ heroId: id, cell: cells[i]! })), ...rest.map((id, i) => ({ heroId: id, cell: restCells[i]! }))];
    }
  }
  const defCells = new Map(DEFAULT_LINEUP.map(u => [u.heroId, u.cell]));
  if (ids.every(id => defCells.has(id))) return ids.map(id => ({ heroId: id, cell: defCells.get(id)! }));
  const cells = placeByRole(ids, new Set());
  return ids.map((id, i) => ({ heroId: id, cell: cells[i]! }));
}

export function simulateDays(opts: BotOptions): BotRun {
  const start = opts.startAt ?? BOT_START;
  const bot = new Bot(opts.profile, PROFILES[opts.profile], opts.seed, start, opts.ads ?? true);
  bot.onStage = opts.onStage;
  bot.weeklyGate = opts.weeklyGate;
  if (opts.legacyModes) { bot.modes = false; bot.weaponEstShops = LEGACY_WEAPON_EST_SHOPS; }
  for (const m of opts.skipModes ?? []) bot.skip.add(m);
  if (!opts.legacyModes && bot.skip.has('maze')) bot.weaponEstShops = LEGACY_WEAPON_EST_SHOPS;
  if (opts.weaponEstShops) bot.weaponEstShops = opts.weaponEstShops;
  if (opts.pets === false) bot.pets = false;
  if (opts.fullEvents === false) bot.fullEvents = false;
  if (opts.dot4 === false) bot.dot4 = false;
  bot.hoardDays = opts.hoardDays ?? 0;
  bot.rRetire = opts.rRetire ?? false;
  const rows: BotDayRow[] = [];
  for (let d = 1; d <= opts.days; d++) {
    bot.day(d, start + (d - 1) * DAY_MS);
    rows.push(bot.row(d));
    opts.onDay?.(d, bot.state, bot.income);
  }
  const firstDay = (ok: (r: BotDayRow) => boolean) => rows.find(ok)?.day ?? null;
  const anCost = ascendData.cost.find(c => c.item === AN)?.qty ?? Infinity;
  return {
    rows, state: bot.state, income: bot.income, gemSpend: bot.gemSpend, shopBuys: bot.shopBuys,
    firstUrDay: firstDay(r => r.ur > 0), anFullDay: firstDay(r => r.anEarned >= anCost), ascendDay: firstDay(r => r.ascended > 0),
    weaponDay: firstDay(r => r.weapon >= 0),
    petDay: firstDay(r => r.petStar > 0), petMaxStarDay: firstDay(r => r.petStar >= petData.maxStar),
    bossHits: bot.bossHits, eventPoints: bot.eventPoints, eventIncome: bot.eventIncome
  };
}
