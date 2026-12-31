// Mọi hành động của người chơi là một Command. apply(state, cmd, ctx) xử lý theo cmd.kind.
// Lệnh dev_* chỉ chạy khi ctx.dev là true; server không bao giờ bật cờ này.
import type { EquipRarity, EquipSlot, ItemId, Reward } from '@nxt/data';
import type { BattleLog, Rarity, TickCommand } from '@nxt/sim';
import type { ClientEventType, GameEvent } from './events';
import type { LineupKey } from './lineups';
import type { MultiSide } from './multiTeams';
import type { MultiForfeit } from './reducers/multi';
import type { Dot4Command } from './dot4';
import type { FeatureCommand } from './features';
import type { BattleSpec, EquipId, FeatureBattleMode, GuildRole, HeroId, PlayerState, Slot } from './state';

/** Lý do của guild_sync. */
export type GuildSyncReason = 'create' | 'join' | 'role' | 'leave' | 'kick' | 'disband';

/**
 * Tóm tắt trận phía client gửi kèm submit_battle. Core so với kết quả sim chạy lại: winner, duration (giây, sai số
 * onlineBattle.durationEps), score (defense, boss) phải khớp; lost, damage chỉ để log khi lệch.
 */
export interface BattleSummary {
  winner: 0 | 1;
  duration: number;
  score?: BattleLog['score'];
  lost?: number;
  damage?: number;
}

export type Command =
  /**
   * Nhận treo máy từ idle.lastClaimAt tới ctx.now (trần theo chương, idle.json). ad true: nhân đôi lần nhận này sau khi xem quảng cáo,
   * ctx.ad('idle_double') phải trả đúng, tối đa idle.ad.perDay lần mỗi ngày (daily.counters[IDLE_AD_COUNTER]).
   */
  | { kind: 'claim_idle'; ad?: boolean }
  /**
   * Nhận nhanh: nhận ngay idle.quick.hours giờ thưởng treo máy theo ải hiện tại, không đổi idle.lastClaimAt.
   * Giá kim cương theo lần trong ngày (idle.quick.gem[lần]), hết bảng thì từ chối. Đếm ở daily.counters[IDLE_QUICK_COUNTER].
   */
  | { kind: 'quick_idle' }
  /** Lên một cấp: trừ vàng và kinh nghiệm theo progression.level. Từ chối ở mốc đột phá (cấp chia hết cho every) và ở trần cấp theo sao. */
  | { kind: 'level_up'; heroId: HeroId }
  /** Lên cấp liên tiếp tới khi hết vàng, hết kinh nghiệm, gặp mốc đột phá hoặc trần. Không lên được cấp nào thì từ chối. meta.levels là số cấp đã lên. */
  | { kind: 'level_up_max'; heroId: HeroId }
  /** Đột phá ở mốc cấp chia hết cho every và dưới trần sao: tiêu Đá Đột Phá và vàng, lên một cấp. */
  | { kind: 'breakthrough'; heroId: HeroId }
  /** Lên một sao: tiêu mảnh riêng manh_<heroId>; universal là số Mảnh Vạn Năng cùng bậc thay vào, tối đa universalMaxRate của chi phí (mặc định 0). */
  | { kind: 'star_up'; heroId: HeroId; universal?: number }
  /** Thức tỉnh khi đủ sao (progression.awaken.star), tiêu progression.awaken.cost. Mỗi tướng một lần. */
  | { kind: 'awaken'; heroId: HeroId }
  /** Đặt lại về cấp 1: hoàn 100% vàng, kinh nghiệm, Đá Đột Phá đã tiêu cho cấp; tốn kim cương trừ freePerWeek lần đầu mỗi tuần. Sao và thức tỉnh giữ nguyên. */
  | { kind: 'reset_hero'; heroId: HeroId }
  /** Nhận mốc thưởng Lục thứ milestone (chỉ số trong progression.codex.milestones) khi đủ điểm và chưa nhận. */
  | { kind: 'claim_codex'; milestone: number }
  /** Mở tướng chưa sở hữu bằng mảnh riêng (progression.unlockShards theo bậc). Tướng vào heroes ở cấp 1, sao khởi điểm. */
  | { kind: 'unlock_hero'; heroId: HeroId }
  /**
   * Phòng Nhân Sự (reducers/retire.ts, @nxt/data retire.json): phân rã mảnh riêng của tướng bậc retire.rarities (R) ra
   * retire.currency, perShard mỗi mảnh. shards là danh sách tướng và số mảnh (không trùng tướng, mỗi số nguyên dương, không quá số đang có).
   */
  | { kind: 'retire_shards'; shards: { heroId: HeroId; qty: number }[] }
  /**
   * Cho tướng bậc R nghỉ việc (bỏ khỏi sở hữu, không trùng, ít nhất 1): từ chối tướng đang ở đội hình nào, đang Đi Công Tác, ở ô Cộng
   * Hưởng, là tướng trợ giúp bạn bè, trong đội Mê Cung tuần đang chạy, có Bảo Vật. Nhận tiền theo mảnh đã tiêu (mở tướng, lên sao),
   * hoàn 100% tài nguyên cấp, thức tỉnh, Binh Khí; trang bị về kho, trang phục đang mặc bỏ. meta.heroes là số tướng đã nghỉ.
   */
  | { kind: 'retire_heroes'; heroIds: HeroId[] }
  /** Nhận thưởng sưu tầm (retire.collection) cho mọi tướng bậc R đủ sao tối đa chưa nhận (codex.rFull). meta.heroes là số tướng. */
  | { kind: 'claim_r_collection' }
  /** Đặt tướng vào ô của đội lineup (mặc định 'campaign'; lineups.ts) (đổi chỗ hoặc thay thế nếu ô có người). */
  | { kind: 'place'; heroId: HeroId; cell: number; lineup?: LineupKey }
  /** Bỏ tướng khỏi đội lineup (mặc định 'campaign'). */
  | { kind: 'remove'; heroId: HeroId; lineup?: LineupKey }
  /**
   * Thay cả đội lineup bằng slots (nút "Chép đội chiến dịch" ở tháp): tướng phải sở hữu, không trùng, ô 0 đến 8 không trùng,
   * tối đa MAX_ON_FIELD. Không kiểm luật tháp (tower_win kiểm). slots rỗng là xóa đội.
   */
  | { kind: 'set_lineup'; lineup: LineupKey; slots: Slot[] }
  /**
   * Xếp cả ba đội của một nhóm (attack, attack2, attack3 hay defense, defense2, defense3) một lượt. Đội rỗng là bỏ trống
   * (server tự điền lúc đánh). Tướng phải sở hữu, không đi công tác, không trùng giữa ba đội.
   */
  | { kind: 'set_multi_teams'; side: MultiSide; teams: Slot[][] }
  /** reducers/savedTeams.ts: lưu đội đang xếp của lineup vào ô index (0 đến 2), dùng ô làm đội đang xếp, đổi tên, xóa ô. */
  | { kind: 'save_team'; lineup: LineupKey; index: number; name?: string }
  | { kind: 'load_team'; lineup: LineupKey; index: number }
  | { kind: 'rename_team'; lineup: LineupKey; index: number; name: string }
  | { kind: 'clear_team'; lineup: LineupKey; index: number }
  /** Thắng ải: thưởng đầy đủ lần đầu (vàng và stageFirstClear), đánh lại chỉ một phần vàng (economy.stage.replayGoldRate). */
  | { kind: 'win_stage'; stage: number }
  /**
   * Nhận rương chương ở mốc at (số thứ tự ải trong chương, theo chapters.json chests) khi đã qua ải đó. Mỗi rương một lần,
   * ghi vào campaign.chestsClaimed bằng số thứ tự toàn chiến dịch của ải mốc.
   */
  | { kind: 'claim_chapter_chest'; chapter: number; at: number }
  | { kind: 'set_speed'; speed: 1 | 2 | 3 }
  | { kind: 'set_auto'; auto: boolean }
  /** Mở count rương (mặc định 1) theo chests.json, kết quả tính bằng ctx.rng. */
  | { kind: 'open_chest'; chestId: ItemId; count?: number }
  /** Sang ngày game mới nếu ctx.now đã qua mốc 05:00 giờ Việt Nam; chưa qua thì không đổi gì. */
  | { kind: 'daily_reset' }
  /** Đánh dấu đã xem thoại hoặc cảnh truyện. */
  | { kind: 'mark_seen'; id: string }
  /** Đặt bước tutorial; done true đánh dấu đã xong (story.tutorialDone). */
  | { kind: 'set_tutorial_step'; step: string | null; done?: boolean }
  /** Đọc hết thoại kết chương: cấp meme ticket, mỗi chương một lần, chỉ khi đã qua ải boss chương đó. */
  | { kind: 'claim_chapter_end'; chapter: number }
  /** Tutorial bước nhận rương: lùi mốc treo máy để rương có sẵn vàng. Một lần mỗi save, chỉ khi chưa xong tutorial. */
  | { kind: 'tutorial_idle_gift' }
  /**
   * Quay gacha count lượt ở banner (banners.json). pay chọn cách trả: free (lượt miễn phí trong ngày, chỉ count 1, banner có
   * freeDaily), ticket (count phù cost.ticket), gem (cost.gem hoặc cost.gem10 kim cương, banner phải nhận kim cương).
   * Không ghi pay thì thử lần lượt free, ticket, gem. faction bắt buộc với banner kind faction (id trong factions.json).
   * Banner ngoài thời gian start, end thì từ chối. Tướng mới vào heroes (freshHero), trùng thì cộng gacha.dupeShards mảnh
   * riêng. Kết quả từng lượt ở result.gacha theo thứ tự quay.
   */
  | { kind: 'gacha_pull'; banner: string; count: 1 | 10; pay?: 'free' | 'ticket' | 'gem'; faction?: string }
  /** Đổi gacha.wish.cost điểm Ước Nguyện lấy một SSR không nằm trong limitedOnly: chưa có thì mở, có rồi thì nhận mảnh. */
  | { kind: 'claim_wish'; heroId: HeroId }
  // Trang bị (số liệu ở @nxt/data equipment). Món đang mặc không hợp nhất, phân rã được.
  /** Mặc món vào ô của nó cho tướng đã sở hữu. Ô đã có món thì món cũ về kho; món đang ở tướng khác thì tháo khỏi tướng đó. */
  | { kind: 'equip'; heroId: HeroId; equipId: EquipId }
  /** Tháo món về kho. Món đang ở kho thì từ chối. */
  | { kind: 'unequip'; equipId: EquipId }
  /**
   * Chọn cả bộ đồ có loadoutScore cao nhất (điểm từng món cộng hiệu ứng bộ 2 và 4 món, equipment/generate.ts) trong các món
   * đang ở kho và món tướng đang mặc (không lấy của tướng khác), nên không phá bộ khi bộ đáng giá hơn.
   * Không đổi gì thì từ chối. meta.changed là số ô đã đổi.
   */
  | { kind: 'equip_best'; heroId: HeroId }
  /** Tháo mọi món của tướng về kho. Tướng không mặc gì thì từ chối. */
  | { kind: 'unequip_all'; heroId: HeroId }
  /**
   * Cường hóa lên một cấp, hoặc times cấp liên tiếp (nút giữ để liên tục), dừng khi thiếu tài nguyên hay tới enhance.maxPlus.
   * Không lên được cấp nào thì từ chối. Luôn thành công. meta.levels là số cấp đã lên, meta.plus là cấp mới.
   */
  | { kind: 'enhance'; equipId: EquipId; times?: number }
  /** Đổi cấp cường hóa giữa hai món cùng ô (from phải có plus lớn hơn 0), tốn vàng theo equipment.transfer. */
  | { kind: 'transfer_plus'; from: EquipId; to: EquipId }
  /**
   * Hợp nhất đúng 3 món cùng bậc, cùng phẩm, không đang mặc, bậc dưới bậc cao nhất: tốn merge.gold, ra 1 món bậc trên cùng phẩm,
   * bộ và ô lấy theo một trong 3 món chọn bằng ctx.rng, plus giữ mức cao nhất của 3 món, dòng phụ quay mới.
   */
  | { kind: 'merge'; equipIds: EquipId[] }
  /** Phân rã các món không đang mặc (không trùng, ít nhất 1): Bụi Tinh Luyện, vàng, hoàn stoneRefund Đá Cường Hóa đã tiêu. */
  | { kind: 'dismantle'; equipIds: EquipId[] }
  /** Rèn một món bậc tier: tiêu Bản Vẽ ban_ve_t<tier> và vàng; bộ (không phải bộ sự kiện) và ô ngẫu nhiên, phẩm theo drops.forge. Kho đầy thì từ chối. */
  | { kind: 'forge'; tier: number }
  /** Mở rộng kho thêm bag.step ô với bag.gem kim cương, tới bag.max. */
  | { kind: 'expand_bag' }
  // Nhiệm vụ, đăng nhập, thư (số liệu ở @nxt/data quests.ts, mail.ts)
  /**
   * Ghi một trận đã đánh xong (thắng hay thua, mọi chế độ) để đếm nhiệm vụ: không đổi gì ngoài bộ đếm, phát sự kiện battle_end
   * và damage_dealt. lost là số tướng phe ta đã ngã, damage là tổng sát thương phe ta. Client gửi sau mỗi trận thật (không gửi khi xem lại).
   * Server sau này tự tính từ trận nó chạy, không tin số client.
   */
  | { kind: 'battle_end'; mode: 'campaign' | 'tower' | 'dungeon' | 'puzzle' | 'elite' | 'boss' | 'arena' | 'gate' | 'guild_boss' | 'maze' | 'guild_war' | 'endless' | FeatureBattleMode; win: boolean; lost: number; damage: number; stage?: number }  /** Việc chỉ client biết (xuất clip, chơi mini game): phát sự kiện cùng tên. Chỉ nhận CLIENT_EVENTS của events.ts. */
  /** codex_viewed phải có heroId (tướng vừa mở ở Thiên Thư Lục, có trong content); loại khác không nhận heroId. */
  | { kind: 'client_event'; event: ClientEventType; heroId?: string }
  /** Nhận nhiệm vụ ngày id đã đủ tiến độ, một lần mỗi ngày: cộng points vào Hoạt Động ngày (tới trần) và tuần. */
  | { kind: 'claim_quest'; id: string }
  /** Nhận rương mốc Hoạt Động thứ index (quests.activity hoặc quests.weekly) khi đủ điểm, một lần mỗi ngày (tuần). */
  | { kind: 'claim_activity'; scope: 'daily' | 'weekly'; index: number }
  /** Nhận bậc kế tiếp của chuỗi thành tựu id khi tiến độ đạt mục tiêu bậc đó; bậc có title thì thêm danh hiệu. */
  | { kind: 'claim_achievement'; id: string }
  /** Nhận Việc Công Ty hiện tại khi đủ (và đã tới chương của việc), chuyển sang việc kế. */
  | { kind: 'claim_company' }
  /** Nhận hết một tab Nhiệm vụ: daily là nhiệm vụ ngày đã xong và rương mốc ngày, weekly là rương mốc tuần, achievements là mọi bậc thành tựu đã đạt. */
  | { kind: 'claim_quests_all'; scope: 'daily' | 'weekly' | 'achievements' }
  /** Đeo danh hiệu đã có (quests.titles) lên profile.title; chuỗi rỗng là tháo. */
  | { kind: 'set_title'; title: string }
  /** Đổi tên (2 đến 16 ký tự sau khi cắt khoảng trắng), chân dung (heroId đã sở hữu), khung (id khung đã có). Trường không ghi giữ nguyên. */
  | { kind: 'set_profile'; name?: string; avatar?: string; frame?: string }
  /** đặt tên ở màn nhập tên trước tutorial, một lần (story.seen START_NAME_SEEN), không tiêu lượt đổi tên miễn phí. Trùng tên mặc định vẫn nhận. */
  | { kind: 'name_start'; name: string }
  /** Ghi các trường cài đặt có trong lệnh (music, sfx 0.1; quality auto, high, low; lang vi hoặc en; cờ rung, thông báo, giảm chuyển động, bỏ hoạt ảnh tuyệt kỹ). */
  | { kind: 'set_settings'; music?: number; sfx?: number; quality?: 'auto' | 'high' | 'low'; lang?: string; vibrate?: boolean; notify?: boolean; reduceMotion?: boolean; skipCutin?: boolean; homeSeason?: string; hideStunt?: boolean }
  /**
   * Nhận quà đăng nhập của ngày game hiện tại (một lần mỗi ngày): ô kế tiếp của lịch 7 ngày, xong 7 ngày thì lịch tháng.
   * Ô có hero thì tặng tướng (đã có thì ra mảnh như gacha trùng); ô có pick thì pick bắt buộc và phải nằm trong danh sách.
   */
  | { kind: 'claim_login'; pick?: HeroId }
  /** Nhận thưởng một thư chưa nhận, chưa hết hạn. */
  | { kind: 'claim_mail'; id: string }
  /** Nhận mọi thư còn thưởng, chưa hết hạn. Không có thư nào thì từ chối. */
  | { kind: 'claim_all_mail' }
  /** Nhập giftcode offline: băm (codeHash của @nxt/data) khớp codes.json, còn hạn, chưa nhập thì gửi một thư kèm thưởng. */
  | { kind: 'redeem_code'; code: string }
  // Cửa hàng, phó bản tài nguyên, vé (số liệu ở @nxt/data shops.ts, dungeons.ts)
  /**
   * Mua count lượt (mặc định 1) món ở ô slot của hàng kỳ hiện tại (shopView của reducers/shops.ts). Cửa hàng phải mở khóa,
   * còn lượt (limit), đủ tiền theo giá đã giảm. Món equip: mỗi lượt sinh một món bằng ctx.rng (count tối đa bằng ô trống của kho);
   * món có choose thì set bắt buộc (bộ không phải sự kiện), equipSlot không ghi thì ô ngẫu nhiên.
   * Kỳ đã sang thì lượt mua tính lại từ đầu. meta.count là số lượt đã mua.
   */
  | { kind: 'shop_buy'; shop: string; slot: number; count?: number; set?: string; equipSlot?: EquipSlot; /** Món shard có choose: tướng chọn. */ heroId?: HeroId }
  /** Làm mới tay hàng của kỳ hiện tại: trả manual.costs[lần trong ngày] bằng manual.item, rolls tăng 1, lượt mua về 0. */
  | { kind: 'shop_refresh'; shop: string }
  /**
   * Thắng bậc tier của phó bản (client báo sau trận thật, như win_stage): bậc phải mở (đã qua bậc trước, đủ ải), tốn 1 vé,
   * nhận thưởng của bậc (reward, drops, equips), dungeons[id].topTier nâng lên tier nếu cao hơn. Thua thì không gửi gì, không mất vé.
   */
  | { kind: 'dungeon_win'; dungeon: string; tier: number }
  /** Càn quét count lượt bậc tier đã thắng (tier tới topTier): mỗi lượt tốn 1 vé và nhận thưởng như một lần thắng, không xem trận. */
  | { kind: 'dungeon_sweep'; dungeon: string; tier: number; count: number }
  /** Mua 1 vé item (items.json có buyGem) bằng kim cương buyGem[lần trong ngày]; hết bảng thì hết lượt. Vé mua không bị trần cap. */
  | { kind: 'buy_ticket'; item: ItemId }
  // Tháp Thiên Thư, Tháp Phe, Thử Thách Trận Pháp (số liệu ở @nxt/data tower.ts, puzzles.ts)
  /**
   * Thắng tầng floor của tháp tower (MAIN_TOWER 'main' hay id phe; client báo sau trận thật như dungeon_win): tính năng mở
   * (tower, tower_faction), Tháp Phe mở hôm nay (ngày game theo ctx.now), floor bằng tầng đã qua + 1 và trong số tầng,
   * đội của tháp (lineupOf 'tower' hay 'faction:<phe>') có người và qua luật của tầng (checkLineup). Nhận reward của tầng
   * (đã gộp mốc), tầng đã qua tăng 1. Thua thì không gửi gì, không mất gì. meta.floor là tầng mới, meta.milestone.
   */
  | { kind: 'tower_win'; tower: string; floor: number }
  /**
   * Nộp cách xếp cho câu đố puzzle (phải là câu của ngày game, hoặc câu dev đã chọn): cách xếp hợp lệ (puzzlePlacementErrors),
   * core chạy simulateBattle(puzzleInput) để biết thắng thua. Luôn thành công khi cách xếp hợp lệ (thua cũng ghi attempts);
   * thắng lần đầu trong ngày thì nhận puzzles.reward, solved, total, streak. meta.win, meta.first (lần giải đầu trong ngày).
   */
  | { kind: 'puzzle_submit'; puzzle: string; placement: Slot[] }
  // Phó bản tinh anh (số liệu ở @nxt/data elite.ts)
  /**
   * Thắng ải Tinh Anh elite (id "<chương>-<ải>", client báo sau trận thật như dungeon_win): tính năng elite mở, ải mở (đã qua
   * trọn chương ở chiến dịch, đã thắng ải Tinh Anh đứng trước), còn vé. time là giây trận lúc kết thúc (BattleLog.duration),
   * fallen là số tướng ta gục lúc hết trận (không tính đơn vị sinh giữa trận); hai số phải hợp lệ (0 đến maxTime, 0 đến số
   * tướng của đội chiến dịch). Sao tính bằng eliteStarsOf với đội lineups.campaign. Tốn 1 vé, nhận reward, mảnh tướng tuần
   * (shards theo ctx.rng), lần thắng đầu thêm firstClear; eliteStars[elite] nâng lên nếu cao hơn. Thua không gửi gì.
   * meta: stars (sao lần này), best (sao lưu sau lệnh), firstClear, hero (tướng tuần), shards (số mảnh đã rơi).
   */
  | { kind: 'elite_win'; elite: string; time: number; fallen: number }
  /** Càn quét count lượt ải Tinh Anh đã 3 sao: mỗi lượt 1 vé, nhận reward và mảnh tướng tuần như một lần thắng (không firstClear). meta.count, meta.hero, meta.shards. */
  | { kind: 'elite_sweep'; elite: string; count: number }
  /** Nhận rương sao thứ index (EliteChapterDef.chests) của chương khi tổng sao 3 ải của chương đủ stars, mỗi rương một lần. */
  | { kind: 'claim_elite_chest'; chapter: number; index: number }
  // Giữ Cổng Thiên Thư (số liệu ở @nxt/data gate.ts)
  /**
   * Mở một lượt Giữ Cổng ở độ khó difficulty: tính năng gate mở, độ khó mở (đã qua unlockStage), còn vé (gate.ticket; phát vé
   * mỗi ngày còn thiếu trước khi kiểm). Trừ 1 vé, ghi gate.run { difficulty, stage: campaign.cleared, week: gateWeek(ngày game),
   * seed: ctx.rng, at: ctx.now }; lượt cũ chưa nộp (thoát giữa trận) bị bỏ, vé của nó không hoàn. meta: seed, stage, week để client
   * dựng đúng trận (gateBattle(difficulty, stage, week) và seed).
   */
  | { kind: 'gate_start'; difficulty: string }
  /**
   * Nộp kết quả lượt đang mở (client luôn gửi khi hết trận thật, thắng hay thua; xem lại không gửi): difficulty phải trùng run.
   * waves là số sóng đã dọn (BattleLog.score.wavesCleared, 0 đến số sóng), gateHp là máu Cổng còn (score.gateHp, 0 đến gateHp
   * của độ khó), time là giây trận lúc hết (BattleLog.duration, 0 đến hạn giờ), win là phe ta thắng (thắng thì phải dọn đủ sóng
   * và Cổng còn máu). Điểm gateScore, thưởng là bậc gateRewardOf; bestScore, bestWaves nâng nếu cao hơn; runs tăng; run về null.
   * meta: score, best (kỷ lục sau lệnh), record (true khi lập kỷ lục mới), waves, tier (chỉ số bậc thưởng).
   */
  | { kind: 'gate_submit'; difficulty: string; waves: number; gateHp: number; time: number; win: boolean }
  // Săn Boss bản offline (số liệu ở @nxt/data bosses.ts)
  /**
   * Mở một lượt Săn Boss với boss của ngày game: tính năng world_boss mở, boss hôm nay chưa gục, còn vé (bossData.ticket; phát vé
   * mỗi ngày còn thiếu trước khi kiểm), đội boss (rỗng thì đội chiến dịch) có người. Sang ngày mới (boss.day khác ngày game) thì
   * nhánh theo ngày làm lại: boss là bossOfDay, máu tối đa chốt bằng bossMaxHpAt(bossPower(state), campaign.cleared), damage, fights, claimed về 0.
   * Trừ 1 vé, ghi boss.run { boss, day, stage: campaign.cleared, maxHp, hp: maxHp - damage, seed: ctx.rng, at: ctx.now }; lượt cũ
   * chưa nộp bị bỏ, vé không hoàn. meta: boss, seed, stage, maxHp, hp để client dựng trận (bossBattle(boss, stage, maxHp, hp)).
   */
  | { kind: 'boss_start' }
  /**
   * Nộp kết quả lượt đang mở (client luôn gửi khi hết trận thật, xem lại không gửi): boss phải trùng run. damage là sát thương lên
   * boss (BattleLog.score.bossDamage, số nguyên 0 đến run.hp), time là giây trận lúc hết (0 đến bossData.maxTime), killed là boss
   * gục (damage phải bằng run.hp). Cộng damage vào boss.damage (lượt nộp ngày cũ không còn trùng ngày thì chỉ tính thưởng lượt),
   * thưởng lượt bossFightReward, mốc mới đạt (bossMilestonesReached trừ claimed) trao luôn, best nâng nếu cao hơn, runs, total, fights
   * tăng, run về null. meta: damage, fightPct (bossPct của lượt này), total (cộng dồn ngày), pct (bossPct cộng dồn), best,
   * record, milestones (số mốc mới đạt), killed.
   */
  | { kind: 'boss_submit'; boss: string; damage: number; time: number; killed: boolean }
  // Đấu trường bậc thang (số liệu @nxt/data arena.ts khối seats, arena_bots.ts)
  // Mọi lệnh arena dưới đây trả thưởng ngày còn nợ trước (settleSeatDaily, meta.daily số thư, dailyDays) và tự chốt mùa cũ (meta.settled). Online đọc
  // ctx.ext.arena.seats (hạng, bộ đối thủ, khóa, kết quả do DO ArenaLadder quyết), offline chạy bảng bot cục bộ. Chi tiết ở reducers/arena.ts.
  /**
   * Làm mới bộ đối thủ, miễn phí: tính năng arena mở; lần đầu thì vào bảng (offline hạng seats.size + 1). refreshes tăng; offline
   * foes dựng bằng seatTargets(hạng, hạt giống theo save và refreshes), online lấy ext.seats.foes (thiếu thì từ chối).
   * meta: free (luôn true), gem (0), rank, foes (số ô).
   */
  | { kind: 'arena_refresh' }
  /**
   * Khiêu chiến ô slot (0 gần nhất tới seats.picks - 1 nhảy cóc) của bộ đang hiện: tính năng mở, đội chiến dịch có người, còn vé
   * (arenaData.ticket; phát vé mỗi ngày còn thiếu trước khi kiểm). Lần đầu thì vào bảng. Trừ 1 vé, ghi arena.run { slot, offer,
   * seed: ctx.rng, season, at, target } với target là chủ ghế mục tiêu (offline foes[slot], online ext.seats.lock; lock null hay
   * mục tiêu không còn ở trên thì từ chối "Đối thủ đã đổi chỗ, làm mới bộ đối thủ"); lượt cũ chưa nộp bị bỏ, vé không hoàn.
   * meta: slot, seed, rank, targetRank.
   */
  | { kind: 'arena_fight'; slot: number }
  /**
   * Nộp kết quả lượt đang mở (client luôn gửi khi hết trận thật, xem lại không gửi): win là phe ta thắng (hết giờ là thua).
   * Offline thắng thì lên hạng target.rank nếu còn đứng dưới, thua giữ hạng; online hạng theo ext.seats.result (swapped false là
   * không đổi chỗ). Thưởng arenaFightReward, thắng ô cuối cộng seats.jump, vượt kỷ lục (bestRank) cộng seatBestReward và ghi kỷ lục.
   * wins, losses, lịch sử (targetRank, rank, delta là số hạng leo được), refreshes tăng và bộ đối thủ dựng lại, run về null. Lượt mở
   * trước đây (không có target) chỉ trao thưởng lượt (meta.stale). meta: delta, points (cũ), rank (chỉ số hạng cũ của dải),
   * rankUp (sang dải cao hơn), seatRank, before, targetRank, swapped, jump, best, bestGems, opponent, opponentId (người thật), slot.
   */
  | { kind: 'arena_submit'; win: boolean }
  /**
   * Chốt mùa cũ: arena.season khác 0 và nhỏ hơn mùa hiện tại thì gửi thư seatSeasonReward(hạng lúc hết mùa) (nguồn 'arena', chữ
   * text/arena.vi.json seasonMail; online hạng ext.seats.seasonEnd đúng mùa, thiếu thì từ chối), season là mùa hiện tại, hạng giữ
   * nguyên (bỏ qua nhiều mùa thì một thư cho mùa đã chơi). Không có mùa cũ thì từ chối. meta: season, rank (id dải), seat, reset (bằng seat).
   */
  | { kind: 'claim_arena_season' }
  // Đi Công Tác, Cộng Hưởng, Bảo Vật, Siêu Việt (2.4, 4.4, 5.9)
  /**
   * Gửi tướng đi đơn offer (chỉ số trên bảng hôm nay, expeditionView.board): tính năng expedition mở, đơn chưa nhận, còn ô
   * (slots, slotsMonthly khi có thẻ tháng), đúng số tướng của mẫu (mission.heroes), tướng sở hữu, không trùng, không đang đi, không
   * nằm trong đội hình nào (lineupOf mọi khóa, kể cả Tháp Phe). Thưởng chốt bằng expeditionReward(mẫu, giờ, campaign.cleared, đủ
   * yêu cầu). Ghi run, đánh dấu taken. meta: run (id lượt), endsAt, met.
   */
  | { kind: 'expedition_start'; offer: number; heroes: HeroId[] }
  /** Nhận lượt run (ExpeditionRun.id) đã tới endsAt: cộng reward, bỏ run (tướng hết "đang đi"), done tăng. meta: met. */
  | { kind: 'expedition_claim'; run: string }
  /** Nhận mọi lượt đã xong. Không có lượt nào xong thì từ chối. meta: count (số lượt), met (số lượt đủ yêu cầu). */
  | { kind: 'expedition_claim_all' }
  /**
   * Vé Công Tác (expeditionData.rush.item): tiêu 1 vé cho lượt run chưa về, tướng về ngay và nhận thưởng luôn như expedition_claim.
   * Lượt đã về thì từ chối (nhận thường, không tốn vé). meta: met.
   */
  | { kind: 'expedition_rush'; run: string }
  /**
   * Đổi bảng đơn hôm nay: expeditionData.refresh.free lần đầu mỗi ngày miễn phí, sau đó refresh.gem[lần trả] kim cương, hết bảng
   * thì từ chối. refreshes tăng, taken về rỗng (lượt đang đi giữ nguyên). meta: free, gem.
   */
  | { kind: 'expedition_refresh' }
  /**
   * Đặt hero vào ô Cộng Hưởng slot (null là gỡ): tính năng resonance mở, slot nhỏ hơn số ô đang mở theo chương, tướng sở hữu, từ
   * resonanceData.minStar sao, không phải một trong Năm Trụ, đủ Năm Trụ. Tướng đang ở ô khác thì dời sang (ô cũ trống); ô đã có
   * người thì người đó ra. meta: level (cấp nhận được).
   */
  | { kind: 'resonance_set'; slot: number; heroId: HeroId | null }
  /** Mở Bảo Vật của tướng (artifactOf): tính năng artifact mở, tướng đủ artifactData.star sao, artifactLv 0; tiêu artifactData.unlock, lên cấp 1. */
  | { kind: 'artifact_unlock'; heroId: HeroId }
  /**
   * Nâng Bảo Vật lên một cấp, hoặc times cấp liên tiếp (dừng khi thiếu tài nguyên hay tới maxLevel): tiêu artifactCost(cấp hiện tại).
   * Không lên được cấp nào thì từ chối. meta: levels (số cấp đã lên), level (cấp mới).
   */
  | { kind: 'artifact_upgrade'; heroId: HeroId; times?: number }
  /**
   * Siêu Việt một bậc: tướng SSR hoặc UR, đủ progression.transcend.star sao, bậc dưới max; tiêu progression.transcend.cost[bậc hiện tại].
   * meta: level (bậc mới).
   */
  | { kind: 'transcend'; heroId: HeroId }
  /**
   * Thăng UR: SSR có trong ascend.json, đủ ascendData.star sao, đã thức tỉnh nếu ascendData.awakened,
   * chưa thăng; tiêu ascendData.cost, đặt HeroState.ascended. meta: title (danh hiệu mới).
   */
  | { kind: 'ascend_hero'; heroId: HeroId }
  /**
   * Truyền Công: đổi chéo cấp lưu và 4 ô trang bị giữa hai tướng đã sở hữu, khác nhau, không ở ô Cộng
   * Hưởng. Bên nhận có trần sao thấp hơn cấp nhận thì về trần, phần đã tiêu từ trần tới cấp cũ hoàn vào kho (reward). lineups: thay
   * from bằng to ở mọi đội có from mà chưa có to. Miễn phí. meta: fromLevel, toLevel (cấp mới của hai bên).
   */
  | { kind: 'hero_transfer'; from: HeroId; to: HeroId; lineups?: boolean }
  /** Binh Thư: nhận thưởng sưu tầm bộ id (team_sets.json) khi sở hữu đủ 5 tướng, mỗi bộ một lần (codex.sets). */
  | { kind: 'claim_team_set'; id: string }
  // Sự kiện, Pass, quyền lợi (10; số liệu ở @nxt/data events.ts, monetize.ts)
  // Tiến độ điểm sự kiện và điểm pass không có lệnh riêng: apply cho trackEventPoints, trackPass (reducers/events.ts,
  // reducers/entitlements.ts) nghe bus sự kiện sau mỗi lệnh thành công, như nhiệm vụ.
  /**
   * Nhận mốc điểm thứ index (EventDef.points.milestones) của sự kiện event: tính năng events mở, sự kiện đang chạy (hoặc đã hết trong
   * graceDays), đủ điểm, chưa nhận. Mốc có pick thì pick bắt buộc và phải trong danh sách (tướng đã có thì ra mảnh như gacha trùng).
   */
  | { kind: 'event_claim'; event: string; index: number; pick?: HeroId; /** Nhận bước Nhập Môn thứ index (EventDef.chain). */ step?: boolean }
  /** Nhận ô đăng nhập sự kiện kế tiếp (EventDef.login) của ngày game hiện tại, một ô mỗi ngày, sự kiện phải đang chạy. meta: day. */
  | { kind: 'event_login'; event: string }
  /** Đổi count lượt (mặc định 1) món good ở cửa hàng sự kiện đang chạy: còn lượt (limit mỗi lượt chạy), đủ cost. meta: count. */
  | { kind: 'event_buy'; event: string; good: string; count?: number }
  /**
   * Boss Sự Kiện, EventDef.boss: đánh một lượt boss của sự kiện bằng đội chiến dịch, server chạy sim (SERVER_RESOLVED),
   * trừ lượt ngày, cộng điểm sự kiện theo pointsPerPct, phát event_boss_fought. Máu chung do server cộng dồn (apps/api).
   */
  | { kind: 'event_boss_fight'; event: string }
  /** Nhận mốc máu chung index của Boss Sự Kiện (server ghi phần trăm máu chung đã mất vào ctx, xem core-boss). */
  | { kind: 'event_boss_claim'; event: string; index: number }
  /**
   * Mùa 2 con-lai (công cụ thử, chỉ ctx.system và chỉ người chơi ảo account.virtual): cộng points điểm vào lượt đang chạy của sự
   * kiện event, để người ảo của admin góp vào Đua Top, máu chung theo điểm (Gỡ Quảng Cáo) trên dev, staging. Không nhân hệ số.
   */
  | { kind: 'virtual_event_points'; event: string; points: number }
  /**
   * Bấm "Để sau" ở hộp thoại Thông Báo Cập Nhật của stunt; chỉ khi sự kiện event có theme đang chạy,
   * nhận kim cương theo dữ liệu stunt, giới hạn lượt mỗi ngày game (viết reducer và số trong packages/data).
   */
  | { kind: 'stunt_dismiss'; event: string }
  /**
   * Nhận một gói nạp sau khi thanh toán xong: ctx.purchase(product) phải trả đúng (client dev giả lập nối cổng thật, server
   * kiểm biên lai). Gói phải mở (feature), còn lượt (limit theo kỳ). Cộng grants (gói kim cương firstDouble lần đầu nhân đôi kim
   * cương), điểm VIP (price x vipPerVnd vào vip_exp), tổng nạp; Nạp Đầu sang chờ nhận khi tổng nạp đủ minPrice; quyền lợi entitlement:
   * monthly_card cộng monthlyCard.days ngày (còn hạn thì nối tiếp), growth_fund, no_ads bật, pass mở nhánh trả phí mùa hiện tại,
   * pass_plus mở và cộng plusLevels cấp. meta: product, vip (điểm VIP cộng), first (lần mua đầu gói này).
   */
  | { kind: 'grant_product'; product: string }
  /**
   * Nhận một mốc quà Nạp Đầu (ba mốc). tier 0 (nạp là nhận ngay, cần firstTopup đã mở): tướng firstTopup.hero (đã có thì
   * heroShards mảnh) và reward, ghi ngày game vào firstTopupDay. tier 1, 2 (đăng nhập ngày 2, 3): mở khi ngày game hiện tại cách
   * firstTopupDay từ tier ngày, cho days[tier - 1]. Không ghi tier thì nhận mốc nhỏ nhất đang nhận được. Đủ ba mốc thì firstTopup về 2.
   * meta: tier, hero, isNew, shards.
   */
  | { kind: 'claim_first_topup'; tier?: number }
  /** Nhận kim cương ngày của Thẻ Tháng (monthlyCard.gemDaily), một lần mỗi ngày game khi thẻ còn hạn. */
  | { kind: 'claim_monthly' }
  /** Nhận mốc thứ index của Quỹ Trưởng Thành: đã mua quỹ, đã qua ải của mốc, chưa nhận. */
  | { kind: 'claim_fund'; index: number }
  /**
   * Nhận thưởng pass mùa hiện tại: level ghi thì chỉ cấp đó, không ghi thì mọi cấp đã đạt chưa nhận; nhánh miễn phí luôn, nhánh trả
   * phí khi premium. Không có gì để nhận thì từ chối. meta: count (số ô đã nhận).
   * Pick là tướng nhận mảnh ở các ô theo chủ đề trong lần nhận này, phải nằm trong tướng của chủ đề mùa (passView
   * themeHeroes); không ghi thì core tự chọn như cũ (passThemePick).
   */
  | { kind: 'pass_claim'; level?: number; pick?: string }
  /** Nhận quà mốc VIP level (1 tới cấp VIP hiện tại), mỗi mốc một lần. */
  | { kind: 'claim_vip'; level: number }
  // Trận do server xác thực (số liệu ở @nxt/data online/battle)
  /**
   * Mở phiên trận spec cho mọi chế độ: campaign, elite, dungeon, tower kiểm như lệnh thắng của chế độ đó sẽ kiểm (ải đã mở,
   * tầng kế, bậc mở, còn lượt); gate, boss, arena chạy gate_start, boss_start, arena_fight bên trong (trừ vé, chốt lượt và seed
   * như cũ, meta của lệnh đó giữ nguyên). Ghi battle.session (phiên cũ bị bỏ), seed bằng ctx.rng (hoặc seed của lượt gate,
   * boss, arena). meta thêm battleId, seed. Client dựng trận bằng battleInputFor(state, session) để chạy đúng trận server chạy lại.
   */
  | {
      kind: 'start_battle'; spec: BattleSpec;
      /** SIM_VERSION của client (luật trận). Khác bản server thì từ chối với SIM_OUTDATED_TEXT trước khi trừ vé; thiếu thì cho qua. */
      simVersion?: number;
      /** Mang Cơm Hộp. Chế độ không cho, hết hộp hay hết lượt ngày thì từ chối trước khi trừ vé. */
      meal?: boolean;
    }
  /**
   * Nộp phiên battleId: inputs là BattleLog.inputs (lệnh tung tay theo tick), summary là tóm tắt client thấy. Core dựng lại
   * BattleInput từ phiên, chạy simulateBattle với inputs, so với summary (verifyBattle); lệch thì từ chối và battle.rejects tăng
   * (server ghi log), khớp thì chạy logic thắng thua của chế độ (như win_stage, elite_win, gate_submit, boss_submit, arena_submit
   * và battle_end) bằng số của sim chứ không bằng số client. Phiên hết hạn hoặc sai id thì từ chối. Kết quả như lệnh của chế độ,
   * meta thêm battleId, win.
   */
  | { kind: 'submit_battle'; battleId: string; inputs: TickCommand[]; summary: BattleSummary }
  // Lệnh hệ thống: chỉ chạy khi ctx.system (server gọi PlayerActor.system), client gửi thì bị từ chối
  /**
   * Gửi thư mailId (duy nhất toàn server, ví dụ `season:arena:12`, `wb:2026-11-04`) vào hộp: đã có trong mail.delivered thì bỏ qua
   * (ok, meta.dup true). Thưởng chốt sẵn trong lệnh. meta: mail (id thư trong hộp) hoặc dup.
   */
  | { kind: 'system_mail'; mailId: string; source: string; title: string; body: string; reward: Reward; expireDays?: number }
  /**
   * Đấu trường: người chơi này bị attacker khiêu chiến lúc đang phòng thủ. win là attacker thắng; rank là hạng mới của người phòng
   * thủ (DO ArenaLadder quyết; thua thì tụt xuống chỗ người đánh), thiếu thì giữ hạng. delta (điểm cũ) bỏ qua. Ghi lịch sử
   * phòng thủ; gọi lặp (cùng attackerId, at) thì meta.dup. Chi tiết trong reducers/arena.ts.
   */
  | { kind: 'arena_defended'; attackerId: string; attackerName: string; attackerPower: number; win: boolean; delta: number; at: number; rank?: number }
  /**
   * Hệ thống: cấp thẳng vào kho, không qua thư (quà khởi đầu Beta, admin cấp thêm Kim Cương trong Beta). grantId duy nhất
   * theo người chơi: đã có trong mail.delivered (tiền tố SYSTEM_GRANT_PREFIX) thì bỏ qua (ok, meta.dup true). source chỉ để ghi.
   */
  | { kind: 'system_grant'; grantId: string; source: string; reward: Reward }
  /**
   * Hệ thống: đặt liên kết bang của người chơi (tạo, vào, đổi chức, rời, bị đuổi, giải tán; GuildActor gọi qua
   * PlayerActor.system). guild null là không còn bang (đặt guild.leftAt khi reason leave hoặc kick). cost trừ cùng lúc (phí tạo bang
   * guild.json createCost): thiếu thì từ chối và server hủy thao tác. core-guild định nghĩa chi tiết trong reducers/guild.ts.
   */
  | { kind: 'guild_sync'; guild: { id: string; name: string; role: GuildRole } | null; cost?: Reward; reason?: GuildSyncReason }
  // Bạn bè (@nxt/data friends.ts; viết reducer, api-friends gửi lệnh hệ thống)
  /** Đặt tướng trợ giúp (tướng đã sở hữu, không trùng, tối đa helperSlots). */
  | { kind: 'friend_set_helpers'; heroIds: string[] }
  /** Gửi Tim cho một bạn (server kiểm là bạn qua ctx.ext.friends.friendIds; offline chỉ nhận bạn giả 'mock:'). Mỗi bạn một lần mỗi ngày. */
  | { kind: 'friend_heart_send'; to: string }
  /** Nhận Tim trong hộp, tối đa heart.receiveCap mỗi ngày; phần thừa giữ lại hôm sau. */
  | { kind: 'friend_heart_claim' }
  /** Lệnh hệ thống (ctx.system): Tim tới hộp (bạn tặng hay được mượn tướng). Gọi lặp cùng from, at, kind thì bỏ qua. */
  | { kind: 'friend_heart_in'; from: string; name: string; at: number; heartKind: 'gift' | 'borrow' }
  // Mê Cung (@nxt/data maze.ts; viết reducer)
  /** Bước vào ô node (nối với ô đang đứng, hay ô hàng đầu của tầng). Ô trận thì sau đó mở bằng start_battle { mode: 'maze', node }. */
  | { kind: 'maze_move'; node: string }
  /** Chọn ở ô đang chờ (di vật, tướng thuê, món của thương nhân): index trong offer.ids; -1 là bỏ qua. */
  | { kind: 'maze_pick'; index: number }
  /** Quét Nhanh: nhận sweep.rate thưởng các tầng đã qua tuần trước (một lần mỗi tuần, khi tuần trước qua hết). */
  | { kind: 'maze_sweep' }
  /** Bỏ lượt tuần này (giữ thưởng đã nhận, không vào lại tới tuần sau). */
  | { kind: 'maze_abandon' }
  /** Trả lời tình huống ở ô Sự Kiện Chữ (choice là thứ tự lựa chọn), kết quả quay bằng ctx.rng. */
  | { kind: 'maze_event'; choice: number }
  /** Nhận mọi mốc Thám Hiểm đã đủ của tuần này. */
  | { kind: 'maze_explore_claim' }
  | { kind: 'dev_maze'; event?: string; floor?: number }
  // Giảm việc tay hằng ngày (cấp VIP ở @nxt/data sweep.json)
  /** Càn quét Săn Boss count lượt theo kỷ lục với boss hôm nay (VIP, đã có kỷ lục). Xem reducers/boss.ts bossSweep. */
  | { kind: 'boss_sweep'; count: number }
  /** Càn quét Giữ Cổng count lượt ở độ khó difficulty theo kỷ lục điểm (VIP, đã có kỷ lục). Xem reducers/gate.ts gateSweep. */
  | { kind: 'gate_sweep'; difficulty: string; count: number }
  /** Càn quét Boss Bang count lượt (mặc định mọi lượt còn) theo kỷ lục (VIP, cần ext.guild ở server). Xem reducers/guild.ts. */
  | { kind: 'guild_boss_sweep'; count?: number }
  /** Càn quét Boss Sự Kiện count lượt (mặc định mọi lượt còn) của event (VIP, đã gây sát thương ít nhất một lần). Xem reducers/events-boss.ts. */
  | { kind: 'event_boss_sweep'; event: string; count?: number }
  /** Đánh nhanh Đấu trường ô slot (VIP, đã thắng ít nhất một trận): core chạy sim ngay, không xem trận. Xem reducers/arena.ts arenaQuick. */
  | { kind: 'arena_quick'; slot: number }
  /** Khóa (locked true) hay mở khóa món trang bị: món khóa không phân rã, không làm nguyên liệu hợp nhất. */
  | { kind: 'equip_lock'; equipId: EquipId; locked: boolean }
  /** Hợp nhất hàng loạt: mọi bộ 3 món ở kho, không khóa, cùng bậc, cùng phẩm, bậc tới maxTier (cả món vừa ra). Xem reducers/equipment.ts mergeBulk. */
  | { kind: 'merge_bulk'; maxTier: number; rarities?: EquipRarity[] }
  /** Cường hóa cả các món tướng heroId đang mặc, mỗi món times cấp (mặc định 1), lên lần lượt từng cấp vòng qua các ô. */
  | { kind: 'enhance_hero'; heroId: HeroId; times?: number }
  /** Đặt các phẩm tự phân rã khi món rơi (treo máy, phó bản; không áp cho rèn, hợp nhất, mua). Rỗng là tắt. */
  | { kind: 'equip_auto_dismantle'; rarities: EquipRarity[] }
  // Giải Đỉnh Cao (@nxt/data summit.ts; viết reducer)
  /**
   * Đặt amount xu dự đoán vào bên pick (0 là a, 1 là b) của trận matchId. Server: ctx.ext.summit.match phải khớp và còn nhận
   * dự đoán, chưa đặt trận này; core trừ xu; server ghi vào SummitActor. Offline từ chối (giải cần mạng).
   */
  | { kind: 'summit_predict'; matchId: string; pick: 0 | 1; amount: number }
  // Binh Khí Bản Mệnh, Thiên Phú (viết reducer)
  /** Mở Binh Khí của tướng heroId (bậc SSR, UR; đủ weaponData.unlockStar sao; trả unlockCost). */
  | { kind: 'weapon_unlock'; heroId: string }
  /** Cường hóa Binh Khí lên levels cấp (mặc định 1), dừng khi hết vật liệu hay chạm maxLevel; meta level, mốc vừa qua. */
  | { kind: 'weapon_upgrade'; heroId: string; levels?: number }
  /** Chọn nút Thiên Phú node (đủ điểm, đủ nút yêu cầu, tướng đủ cấp mở). */
  | { kind: 'talent_pick'; heroId: string; node: string }
  /** Đặt lại Thiên Phú của tướng (miễn phí, trả hết điểm). */
  | { kind: 'talent_reset'; heroId: string }
  // Linh Thú (@nxt/data pets.ts; viết reducer)
  /** Nhận Linh Thú đầu tiên miễn phí (một lần, khi đã mở tính năng pet và chưa có con nào); con đó thành con đang mang. */
  | { kind: 'pet_starter'; petId: string }
  /** Mở Linh Thú petId bằng petData.unlockShards mảnh riêng. */
  | { kind: 'pet_unlock'; petId: string }
  /** Lên levels cấp (mặc định 1), dừng khi hết Linh Thực, vàng hay chạm trần cấp theo sao; meta level. */
  | { kind: 'pet_level_up'; petId: string; levels?: number }
  /** Lên một sao bằng mảnh riêng (petStarCost). */
  | { kind: 'pet_star_up'; petId: string }
  /** Mang Linh Thú petId cho mọi đội (null là không mang con nào). */
  | { kind: 'pet_equip'; petId: string | null }
  /** Ấp count trứng (1 hoặc 10): dùng lượt miễn phí trong ngày trước, rồi Trứng Linh Thú, thiếu thì Kim Cương; ra mảnh ngẫu nhiên. */
  | { kind: 'pet_hatch'; count: 1 | 10 }
  /** Nhận Linh Thực ổ đã sinh từ lần nhận trước (kẹp trần giờ). */
  | { kind: 'pet_collect' }
  // Trang phục (reducers/skin.ts)
  /** Mặc skin skinId (đã sở hữu, thuộc tướng heroId đã sở hữu) cho tướng; null là về hình gốc. meta skin. */
  | { kind: 'skin_equip'; heroId: HeroId; skinId: string | null }
  // Nhiều máy chủ (khai, core-data viết reducers/role.ts)
  /**
   * Hệ thống (chỉ ctx.system): khởi tạo nhân vật vừa tạo ở máy chủ serverId (PlayerActor.initRole gọi một lần, RoleInit ở
   * net-servers.ts). skipTutorial: đặt tutorialDone, bỏ màn Xưng danh nếu đã có tên, phát bù quà tutorial (rương treo máy tặng sẵn,
   * đội hình người mới) để không thiệt so với người làm tutorial. legal: ghi sẵn điều khoản và năm sinh đã khai ở mức tài khoản.
   * Gọi lặp thì bỏ qua (meta.dup).
   */
  | { kind: 'role_init'; serverId: string; skipTutorial: boolean; legal?: { version: number; birthYear: number } }
  /**
   * Gộp máy chủ: hệ thống (chỉ ctx.system) đặt tên mới có hậu tố máy chủ (`Tên.S2`) cho nhân vật trùng
   * tên trong cụm đích và trả lại lượt đổi tên miễn phí (bỏ RENAME_SEEN). Không kiểm luật tên (hậu tố có thể vượt độ dài thường).
   * mergeId là id việc gộp: cùng mergeId gọi lại thì bỏ qua (meta.dup).
   */
  | { kind: 'merge_rename'; mergeId: string; name: string }
  /** Rút chốt, kỹ năng bang, thân mật, banner tân thủ: khai ở dot4.ts. */
  | Dot4Command
  /** Trở đi: khai ở từng file trong features/. */
  | FeatureCommand
  // Bang (reducers/guild.ts)
  /**
   * Đóng góp mức tier (guild.json contribute): trừ chi phí, cộng thưởng (xu_bang là Công Đức của người chơi); điểm kinh nghiệm bang
   * do hook server cộng ở GuildActor. Mỗi mức một lần mỗi ngày game, phải đang ở bang.
   */
  | { kind: 'guild_contribute'; tier: string }
  /** Xin mảnh tướng heroId, mỗi ngày một lần (guild.json request). Hook server đăng yêu cầu lên GuildActor, meta.requestId. */
  | { kind: 'guild_request'; heroId: HeroId }
  /**
   * Cho qty mảnh vào yêu cầu requestId của thành viên khác: trừ mảnh riêng của mình, cộng thưởng người cho. Server kiểm yêu cầu bằng
   * ctx.ext.guild.request (thiếu thì từ chối); mảnh tới người xin bằng thư hệ thống. Tối đa guild.json request.donatePerDay mỗi ngày.
   */
  | { kind: 'guild_donate'; requestId: string; qty: number }
  // Tài khoản
  /** Chấp nhận điều khoản bản version (legal.json), khai năm sinh; dưới tuổi tối thiểu thì từ chối. */
  | { kind: 'accept_legal'; version: number; birthYear: number }
  /** Dev: đặt điểm sự kiện event (points), hoặc reset true xóa tiến độ lượt hiện tại. */
  | { kind: 'dev_event'; event: string; points?: number; reset?: boolean }
  /** Dev: đặt điểm VIP (vip_exp) bằng exp. */
  | { kind: 'dev_set_vip'; exp: number }
  /** Dev: đặt điểm pass mùa hiện tại (exp) và (hoặc) nhánh trả phí (premium); reset true xóa nhánh pass. */
  | { kind: 'dev_set_pass'; exp?: number; premium?: boolean; reset?: boolean }
  /** Dev: monthlyDays đặt Thẻ Tháng còn số ngày đó tính từ now (0 là hết hạn); noAds, fund đặt cờ; reset true xóa mọi quyền lợi và lượt mua. */
  | { kind: 'dev_entitlement'; monthlyDays?: number; noAds?: boolean; fund?: boolean; reset?: boolean }
  /** Dev: cấp thẳng vật phẩm. */
  | { kind: 'dev_grant'; reward: Reward }
  /** Dev: lùi mốc treo máy ms mili giây (nhảy thời gian). */
  | { kind: 'dev_skip_time'; ms: number }
  /** Dev: đặt ải cao nhất đã qua. */
  | { kind: 'dev_set_cleared'; stage: number }
  /** Dev: đặt điểm Ước Nguyện và (hoặc) đếm pity SSR của nhóm group (sr giữ nguyên nếu không ghi). */
  /** pity.ur đặt đếm pity UR của nhóm (thử Banner Tuần, nhóm tuan). */
  | { kind: 'dev_set_gacha'; wish?: number; pity?: { group: string; ssr: number; sr?: number; ur?: number } }
  /** Dev: bỏ tướng khỏi sở hữu (và khỏi mọi đội hình) để thử tab Chưa có và unlock_hero. */
  | { kind: 'dev_remove_hero'; heroId: HeroId }
  /** Dev: mở mọi tướng gacha chưa sở hữu (cấp 1, sao khởi điểm theo bậc), tướng đã có giữ nguyên. meta.added là số tướng mới. */
  | { kind: 'dev_unlock_all_heroes' }
  /** Dev: cấp count món ngẫu nhiên (dừng khi đầy kho); tier, rarity, set có ghi thì cố định, không ghi thì ngẫu nhiên (drops.dev). */
  | { kind: 'dev_grant_equip'; count: number; tier?: number; rarity?: EquipRarity; set?: string }
  /**
   * Dev: đặt tiến độ nhiệm vụ. id là id nhiệm vụ ngày (quests.daily), chuỗi thành tựu đếm sự kiện (quests.achievements),
   * hoặc 'company' (tiến độ Việc Công Ty hiện tại). Không đổi điểm Hoạt Động.
   */
  | { kind: 'dev_quest'; id: string; value: number }
  /** Dev: gửi thẳng một thư (mặc định thư thử có 100 kim cương) để thử hộp thư. */
  | { kind: 'dev_mail'; title?: string; reward?: Reward }
  /** Dev: đặt bậc cao nhất đã thắng của phó bản (0 đến số bậc) để thử càn quét và bậc khóa. */
  | { kind: 'dev_set_dungeon'; dungeon: string; topTier: number }
  /** Dev: đặt tầng đã qua của tháp tower ('main' hay id phe), 0 trở lên (Tháp Phe tới số tầng). */
  | { kind: 'dev_set_tower'; tower: string; floor: number }
  /** Dev: pick đặt câu đố hôm nay theo id ('' về câu theo ngày); reset true xóa attempts, solved của hôm nay. */
  | { kind: 'dev_puzzle'; pick?: string; reset?: boolean }
  /** Dev: đặt sao lưu của ải Tinh Anh elite (0 đến 3; 0 là xóa); mọi ải đứng trước chưa thắng thì đặt 1 sao để mở đường. */
  | { kind: 'dev_set_elite'; elite: string; stars: number }
  /** Dev: đặt kỷ lục điểm best và (hoặc) sóng xa nhất waves của độ khó difficulty (0 là xóa); clearRun true đóng lượt đang mở. */
  | { kind: 'dev_set_gate'; difficulty: string; best?: number; waves?: number; clearRun?: boolean }
  /**
   * Dev: boss đặt boss của ngày (id trong bossData.bosses); damage đặt sát thương cộng dồn hôm nay (0 đến maxHp; mốc đã nhận giữ
   * nguyên); resetDay true xóa nhánh theo ngày (lượt sau chốt máu lại); best đặt kỷ lục của boss đang chọn (0 là xóa); clearRun đóng lượt.
   */
  | { kind: 'dev_set_boss'; boss?: string; damage?: number; resetDay?: boolean; best?: number; clearRun?: boolean }
  /** Dev: chưa vào thì vào trước; đặt hạng (1 trở lên, bộ đối thủ dựng lại), kỷ lục (0 là chưa có), điểm cũ, mùa của nhánh (đặt nhỏ hơn mùa hiện tại để thử chốt mùa); clearRun đóng lượt. */
  | { kind: 'dev_set_arena'; points?: number; season?: number; clearRun?: boolean; rank?: number; bestRank?: number }
  /** Dev: finish true đặt mọi lượt đang đi xong ngay (endsAt về ctx.now); resetDay true xóa bảng hôm nay (refreshes, taken về 0). */
  | { kind: 'dev_set_expedition'; finish?: boolean; resetDay?: boolean }
  /** Dev: đặt cấp Bảo Vật (0 đến maxLevel) và (hoặc) bậc Siêu Việt (0 đến max) của tướng, bỏ qua điều kiện sao và chi phí. */
  | { kind: 'dev_set_hero_extra'; heroId: HeroId; artifactLv?: number; transcend?: number; star?: number };

export type CommandKind = Command['kind'];

/** Một lượt gacha trong kết quả: tướng ra, bậc, mới hay trùng (shards mảnh riêng đã cộng), có phải tướng nổi bật. */
export interface GachaPull { heroId: HeroId; rarity: Rarity; isNew: boolean; shards: number; featured: boolean }

/** Kết quả một lệnh thành công. reward và cost đã được cộng trừ vào state. */
export interface CommandResult {
  reward: Reward;
  cost: Reward;
  /** gacha_pull, claim_wish: từng lượt theo thứ tự (UI lật thẻ). reward đã gồm mảnh trùng. */
  gacha?: GachaPull[];
  /** Id các món trang bị mới vào kho theo thứ tự (forge, merge, claim_idle, shop_buy, dungeon_win, dungeon_sweep, dev_grant_equip). RewardPopup hiện kèm reward. */
  equips?: EquipId[];
  /**
   * Thông tin thêm tùy lệnh: claim_idle có elapsedMs, win_stage có firstClear, daily_reset có changed, level_up_max có levels,
   * reset_hero có free, tower_win có floor và milestone, puzzle_submit có win và first, elite_win có stars, best, firstClear,
   * hero, shards, gate_start có seed, stage, week, gate_submit có score, best, record, waves, tier, boss_start có boss, seed,
   * stage, maxHp, hp, boss_submit có damage, fightPct, total, pct, best, record, milestones, killed, arena_refresh có free, gem,
   * arena_fight có slot, seed, arena_submit có delta, points, rank, rankUp, opponent, claim_arena_season có season, rank, reset,
   * expedition_start có run, endsAt, met, expedition_claim có met, expedition_claim_all có count, met, expedition_refresh có free, gem,
   * resonance_set có level, artifact_upgrade có levels, level, transcend có level, grant_product có product, vip, first, pass_claim có
   * count, event_login có day, event_buy có count, grant_product còn có price, firstTopup (vừa mở Nạp Đầu), lệnh có tăng thưởng sự kiện
   * (dungeon_win, dungeon_sweep, elite_win, elite_sweep, open_chest, puzzle_submit) có boost, shop_refresh có free (lượt miễn phí của sự kiện).
   */
  meta?: Record<string, number | string | boolean>;
  /** Kết quả từng trận của lượt ba đội tính tới lệnh này (start_battle, submit_battle, arena_quick; đi cùng meta.multi). */
  rounds?: boolean[];
  /** Lượt ba đội vừa bị tính thua vì bỏ dở. */
  forfeit?: MultiForfeit;
  /**
   * Sự kiện của lệnh (events.ts). Reducer chỉ ghi sự kiện riêng của lệnh mới; apply gộp thêm eventsOf rồi cho nhiệm vụ, thư nghe.
   * Kết quả apply trả ra luôn có đủ danh sách (rỗng thì bỏ trường).
   */
  events?: GameEvent[];
}

export type ApplyResult =
  | { ok: true; state: PlayerState; result: CommandResult }
  | { ok: false; error: string };

export const EMPTY_RESULT: CommandResult = { reward: [], cost: [] };
