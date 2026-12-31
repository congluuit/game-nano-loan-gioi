// Kiểu dữ liệu dùng chung giữa sim, data, client và server.

export type StatKey = 'hp' | 'atk' | 'def' | 'spd' | 'crit' | 'dodge' | 'rageGain';

/** hp, atk, def, spd cộng theo phần trăm; crit, dodge, rageGain cộng thẳng. */
export const PERCENT_STATS: ReadonlySet<StatKey> = new Set(['hp', 'atk', 'def', 'spd']);

export interface Stats {
  hp: number;
  atk: number;
  def: number;
  spd: number;
  crit: number;
  dodge: number;
  rageGain: number;
}

export interface Bonus {
  stat: StatKey;
  value: number;
}

export type Role = 'tank' | 'warrior' | 'assassin' | 'mage' | 'support' | 'healer' | 'control';
export type Rarity = 'R' | 'SR' | 'SSR' | 'UR';

/**
 * Luật chọn mục tiêu, hiểu theo không gian của trận hỗn chiến:
 *   front: mục tiêu đang đánh (không có thì địch gần nhất). back: địch ở sâu nhất phía sau đội kia.
 *   frontRow: quanh mục tiêu (chém lan). backRow: quanh địch sâu nhất. column: một đường thẳng từ mình xuyên qua mục tiêu.
 * 'prev' dùng lại mục tiêu của hiệu ứng ngay trước trong cùng chiêu.
 */
export type TargetRule =
  | 'front' | 'back' | 'frontRow' | 'backRow' | 'column'
  | 'allEnemies' | 'lowestHpEnemy' | 'random1' | 'random2' | 'random3'
  | 'self' | 'allAllies' | 'lowestHpAlly' | 'prev'
  /** 3 địch gần mình nhất. */
  | 'nearest3'
  /** Địch có Công cao nhất. */
  | 'highestAtkEnemy'
  /** Kẻ vừa đánh mình gần nhất (không có thì như front). */
  | 'lastAttacker'
  /** Địch đứng trong cột xuất phát của mình (cột = ô % 3, tính theo vị trí x hiện tại gần cột nào nhất). */
  | 'enemyColumn'
  /** Đồng đội cùng cột với mình (kể cả mình). */
  | 'allyColumn'
  /** Đồng đội cùng hàng xuất phát với mình (kể cả mình). */
  | 'allyRow'
  /** Đồng đội đứng ngay sau mình trong cùng cột (không có thì rỗng). */
  | 'allyBehind'
  /** 3 đồng đội thấp máu nhất (theo tỷ lệ). */
  | 'lowestHpAllies3'
  // Bỏ xấp xỉ kit:
  /** 2 đồng đội thấp máu nhất (theo tỷ lệ). */
  | 'lowestHpAllies2'
  /** 2 địch có Công cao nhất (bằng nhau thì theo thứ tự đơn vị). */
  | 'highestAtkEnemies2'
  /**
   * Địch có máu hiện tại cao nhất (bị khiêu khích thì kẻ khiêu khích). Chiêu Siêu Việt có hiệu ứng đầu dùng luật này thì người tung
   * nhắm và áp sát đúng địch đó trước khi tung (core.think), nên attack và impact cùng một mục tiêu.
   */
  | 'highestHpEnemy'
  // Mùa 2:
  /** 2 đồng đội khác (không tính mình, không tính đơn vị tạm) có Công cao nhất, bằng nhau thì theo thứ tự đơn vị. */
  | 'highestAtkAllies2'
  /** Đồng đội (kể cả mình, không tính đơn vị tạm) bậc R hoặc SR. */
  | 'lowRarityAllies'
  // Nhóm kit (bỏ xấp xỉ):
  /**
   * Đồng đội thật (không tính đơn vị tạm, kể cả mình) đứng ở hàng xuất phát trước nhất trong số người còn sống (hàng trước
   * ngã hết thì hàng giữa là hàng trước). Lang Liêu: hàng trước nhận thêm khiên.
   */
  | 'allyFrontRow'
  /**
   * Địch đang nhắm đồng đội thấp máu nhất (theo tỷ lệ, kể cả mình, không tính đơn vị tạm); nhiều kẻ cùng nhắm thì kẻ gần người
   * đó nhất. Không ai nhắm người đó thì địch gần người đó nhất. Lục Vân Tiên: lao vào kẻ đang đánh đồng đội yếu nhất.
   */
  | 'enemyAttackingLowestAlly';

/** Trạng thái theo thời gian. stun, silence vẫn đi qua hiệu ứng control như cũ. */
export type StatusKind =
  | 'taunt'     // bị khiêu khích: buộc đánh người gây ra (src)
  | 'charm'     // mê hoặc: đánh đồng đội của chính mình, chọn kẻ gần nhất
  | 'slow'      // chậm: value là phần trăm giảm tốc chạy và nhịp đánh
  | 'burn'      // thiêu: value là sát thương mỗi giây
  | 'poison'    // độc: như thiêu, khác màu và bị xóa riêng
  | 'mark'      // bị ghi tên: nhận thêm value phần sát thương từ mọi nguồn
  | 'shield'    // khiên: value là lượng hấp thụ còn lại
  | 'lifesteal' // hút máu: hồi value phần sát thương gây ra
  | 'immune'    // miễn mọi sát thương
  | 'reflect'   // phản value phần sát thương nhận vào cho kẻ đánh
  | 'reduce'    // giảm value phần sát thương nhận vào
  | 'stealth'   // ẩn thân: địch không chọn làm mục tiêu được
  | 'ccImmune'  // miễn khống chế (choáng, câm, mê hoặc, khiêu khích, chậm)
  | 'empower';  // đòn kế tiếp nhân value (hết sau một đòn)

/** Trạng thái tính là xấu (dispel 'debuff' xóa). Còn lại là tốt (dispel 'buff' xóa). */
export const DEBUFFS: ReadonlySet<StatusKind> = new Set(['taunt', 'charm', 'slow', 'burn', 'poison', 'mark']);

export type Effect =
  /**
   * knockback: hất văng mục tiêu ra xa người đánh chừng này px. Không ghi thì tuyệt kỹ cận chiến hất KNOCKBACK, còn lại không hất.
   * Tùy chọn, không ghi là không có:
   *   missingHpBonus: nhân thêm (1 + missingHpBonus × phần máu đã mất của mục tiêu). selfMissingHpBonus: theo máu đã mất của mình.
   *   ignoreDef: bỏ qua phần thủ của mục tiêu (0..1). crit: chắc chắn chí mạng.
   *   statScale: mult cộng thêm stat của mình × k (ví dụ Yến Thanh theo né). vsControlled: nhân thêm khi mục tiêu đang bị choáng,
   *   câm, mê hoặc hoặc chậm. lifesteal: hồi cho mình phần này của sát thương gây ra.
   * Tùy chọn: perFoe: mult nhân thêm (1 + perFoe × số địch thật còn sống lúc chạm). sure: không thể bị né.
   */
  | {
    kind: 'damage'; target: TargetRule; mult: number; hits?: number; scalePerRound?: number; knockback?: number;
    missingHpBonus?: number; selfMissingHpBonus?: number; ignoreDef?: number; crit?: boolean;
    statScale?: { stat: StatKey; k: number }; vsControlled?: number; lifesteal?: number;
    perFoe?: number; sure?: boolean;
    /**
     * Nhóm kit, chỉ để diễn: hits lớn hơn 1 thì nhát thứ i (đếm từ 0) mang Hit.at = i × beat, client hiện số bay
     * chia nhịp thay vì cùng lúc. Không đổi trận.
     */
    beat?: number;
  }
  /**
   * pctMaxHp: hồi theo phần máu tối đa của mục tiêu thay cho Công. fromDealt: hồi thêm phần này của sát thương chiêu vừa gây.
   * pctMissingHp (Mùa 2): hồi thêm phần này của máu đã mất của từng mục tiêu (cộng vào phần theo Công).
   */
  | { kind: 'heal'; target: TargetRule; mult: number; pctMaxHp?: number; fromDealt?: number; pctMissingHp?: number }
  | { kind: 'buff'; target: TargetRule; stat: StatKey; value: number; turns: number }
  | { kind: 'control'; target: TargetRule; status: 'stun' | 'silence'; turns: number; chance: number }
  | { kind: 'rage'; target: TargetRule; value: number }
  // Trạng thái
  /**
   * Khiên hấp thụ: Công người tung × mult × HP_SCALE × 0,5 (như hồi máu), cộng pctMaxHp máu tối đa của người tung.
   * Tùy chọn: perHit: cộng thêm phần máu tối đa này cho mỗi địch mà các hiệu ứng trước trong cùng lần tung đã đánh
   * trúng (có hit damage, không tính né, miễn thương, phần người khác đỡ thay). ofTarget: phần máu tối đa (pctMaxHp, perHit) tính
   * theo máu tối đa của từng người nhận thay cho người tung.
   */
  | { kind: 'shield'; target: TargetRule; mult?: number; pctMaxHp?: number; perHit?: number; ofTarget?: boolean; seconds: number }
  /** target là các địch bị khiêu khích, buộc đánh người tung trong seconds giây. */
  | { kind: 'taunt'; target: TargetRule; seconds: number }
  | { kind: 'charm'; target: TargetRule; seconds: number; chance?: number }
  /** pct: phần Công người tung gây mỗi giây, bỏ qua thủ. */
  | { kind: 'dot'; target: TargetRule; dot: 'burn' | 'poison'; pct: number; seconds: number }
  | { kind: 'slow'; target: TargetRule; pct: number; seconds: number }
  | { kind: 'lifesteal'; target: TargetRule; pct: number; seconds: number }
  /** Trừ nộ mục tiêu; steal thì người tung nhận số nộ đã trừ. */
  | { kind: 'rageDrain'; target: TargetRule; value: number; steal?: boolean }
  /** debuff: xóa trạng thái xấu (dùng cho đồng đội). buff: xóa trạng thái tốt, buff chỉ số (dùng cho địch). count: tối đa bao nhiêu cái mỗi mục tiêu. */
  | { kind: 'dispel'; target: TargetRule; what: 'debuff' | 'buff'; count?: number }
  | { kind: 'markTarget'; target: TargetRule; pct: number; seconds: number }
  /** Trạng thái khác: immune, reflect (value phần phản), reduce (value phần giảm), stealth, ccImmune, empower (value hệ số đòn kế). */
  | { kind: 'status'; target: TargetRule; status: 'immune' | 'reflect' | 'reduce' | 'stealth' | 'ccImmune' | 'empower'; seconds: number; value?: number }
  /** Tự mất pct máu hiện tại (không chết vì hiệu ứng này). */
  | { kind: 'selfDamage'; pct: number }
  // Di chuyển, đơn vị tạm
  /** Đổi vị trí 2 mục tiêu đầu của luật target; luật chỉ ra 1 người thì đổi người đó với địch đứng sâu nhất. */
  | { kind: 'swap'; target: TargetRule }
  /** Bù nhìn đứng cạnh người tung: máu hpPct máu tối đa người tung, hút đòn như khiêu khích, vỡ hoặc hết giờ thì nổ choáng stun giây trong radius px. */
  | { kind: 'decoy'; hpPct: number; seconds: number; stun?: number; radius?: number }
  /**
   * Đơn vị tạm có đòn thường của heroId, chỉ số = chỉ số heroId ở cấp và sao của người tung nhân statPct. Không tính thắng thua.
   * clone (nhóm kit, bản sao Lục Nhĩ): chỉ số tính thêm thức tỉnh, bậc Siêu Việt và bonus ngoài (trang bị, Thiên
   * Thư Lục) của người tung, có tuyệt kỹ của heroId và tự tung khi đủ nộ (đơn vị tạm khác không tung). rage: nộ lúc hiện ra (không
   * ghi là START_RAGE).
   */
  | { kind: 'summon'; heroId: string; seconds: number; count?: number; statPct?: number; clone?: boolean; rage?: number }
  /** Lùi về ô xuất phát. */
  | { kind: 'dashBack' }
  /** Hồi sinh tối đa count đồng đội đã gục với hpPct máu. once: người tung chỉ hồi sinh được một lần mỗi trận (Tấm). */
  | { kind: 'multiRevive'; count: number; hpPct: number; once?: boolean }
  /** Hất văng distance px ra xa người tung; âm là kéo về phía người tung. */
  | { kind: 'knock'; target: TargetRule; distance: number }
  // Hiệu ứng của 21 tướng mới, cài ở battle/kit.ts
  /**
   * Lửa lan chuỗi (Lục Tốn): đánh mục tiêu đầu của target, rồi nhảy sang địch gần nhất chưa trúng trong radius px (mặc định
   * CHAIN_RADIUS), tối đa jumps lần; bước thứ k (đếm từ 0) nhân mult với (1 + growth × k). 'prev' của hiệu ứng sau là mọi địch đã trúng.
   */
  | { kind: 'chainDamage'; target: TargetRule; mult: number; jumps: number; growth?: number; radius?: number }
  /**
   * Chép tuyệt kỹ (Lục Nhĩ Mi Hầu): áp lại hiệu ứng tuyệt kỹ gần nhất phe địch vừa tung như chính mình tung, mọi hiệu ứng damage
   * nhân mult. Phe địch chưa tung tuyệt kỹ nào thì dùng tuyệt kỹ của tướng fallback; không có thì không làm gì.
   */
  | { kind: 'copyLastUlt'; mult: number; fallback?: string }
  /** Gắn dấu (dấu Người Xem của Giáo Chủ) lên mục tiêu trong seconds giây. Dấu của mỗi người gây tính riêng, gắn lại thì làm mới hạn. */
  | { kind: 'brand'; target: TargetRule; seconds: number }
  /** Nổ mọi dấu người tung đã gắn còn hạn: mỗi địch mang dấu nhận sát thương mult rồi mất dấu. 'prev' sau là các địch vừa nổ. */
  | { kind: 'detonateBrands'; mult: number }
  /**
   * Lấy tối đa count (mặc định 1) hiệu ứng có lợi của mục tiêu về mình (Thằng Bờm): trạng thái tốt theo thứ tự dispel, rồi buff chỉ
   * số dương. Giữ hạn và giá trị còn lại; khiên chuyển phần còn lại.
   */
  | { kind: 'stealBuff'; target: TargetRule; count?: number }
  /**
   * Kéo mục tiêu lên trước (Hỗ Tam Nương): bay thẳng về phía đường giữa sân tới hàng trước của chính phe nó, tối đa distance px
   * (không ghi là không trần). Đứng trước hàng đó rồi thì không kéo. Như knock: boss một nửa, miễn khống chế, cờ "bay" thì đứng vững.
   */
  | { kind: 'pull'; target: TargetRule; distance?: number }
  // Mùa 2, cài ở battle/kit2.ts
  /**
   * Nhịp theo thời gian (Thỏ Ngọc của Hằng Nga): sau lần chạm, áp effects count lần, lần đầu sau first giây (không ghi là every),
   * rồi cứ every giây một lần, như chính người tung áp (luật mục tiêu tính từ người tung lúc nhịp tới). Nhịp vẫn chạy khi người
   * tung bị khống chế hay đã gục (sinh vật riêng, không bị nhắm). Mỗi nhịp phát impact riêng, skill là `<id chiêu>_beat`.
   */
  | { kind: 'channel'; every: number; count: number; first?: number; effects: Effect[] }
  /**
   * Sổ ghi (Ông Táo, Báo Cáo Cuối Năm): trong seconds giây ghi mọi sát thương phe người tung nhận từ phe kia (trước khiên, cả
   * thiêu độc, phản đòn), hết giờ trả pct tổng đó thành sát thương chia đều lên địch thật còn sống (bỏ qua Thủ, vẫn nhân ghi tên,
   * giảm thương, khiên hút). Người tung gục trước khi hết giờ thì sổ bỏ. Phát sự kiện ledger.
   */
  | { kind: 'ledger'; seconds: number; pct: number }
  // Nhóm kit, cài ở battle/kit.ts
  /**
   * Lướt xuyên hàng địch (Trương Liêu, Uy Chấn Tiêu Dao Tân): người tung lướt thẳng từ chỗ đứng qua mục tiêu đầu của target tới
   * sau hàng sau địch beyond px (mặc định DASH_BEYOND), không quá LINE_LENGTH, phát dash reason 'through'. 'prev' của hiệu ứng
   * kế là mọi địch nằm trên đường lướt (bề ngang width px, mặc định LINE_WIDTH), xếp theo thứ tự gặp. Người tung đứng lại ở cuối
   * đường, chọn lại mục tiêu sau khi lướt xong. Đang bị trói chân (miễn dời chỗ không áp cho chính mình) vẫn lướt.
   */
  | { kind: 'dashThrough'; target: TargetRule; beyond?: number; width?: number };

/** vfx, anim là khóa hình ảnh và animation ở client; sim không đọc chúng. */
export interface SkillDef {
  id: string;
  name: string;
  sub?: string;
  vfx: string;
  /** Animation con rối (slash, chop, thrust, smash, cast, shoot, bless). Không có thì client tự chọn theo vfx. */
  anim?: string;
  /** Thời gian lấy đà tới lúc chạm (giây). Không có thì dùng mặc định của sim. Client co giãn animation cho khớp. */
  cast?: number;
  color: string;
  effects: Effect[];
  /**
   * Tuyệt kỹ nâng cấp ở 4 sao: effects thay toàn bộ hiệu ứng nếu có, không thì mọi hiệu ứng damage nhân mult.
   * desc là chữ hiện ở tab Chiêu.
   */
  upgrade?: { desc: string; mult?: number; effects?: Effect[] };
}

/**
 * Chiêu Siêu Việt: kỹ năng thứ 4 của SSR đã Siêu Việt, mở ở bậc progression.transcendSkill.unlock.
 * Tướng UR có sẵn chiêu này từ 1 sao, gọi là Chiêu Thiên Mệnh.
 * Chiêu chủ động tự tung theo thời gian hồi, độc lập với nộ và tuyệt kỹ (không cần nộ, không trừ nộ, không chịu khoảng nghỉ ULT_GAP).
 * vfx, anim, cast như SkillDef; client chạy timeline VFX theo id chiêu. name hai dòng: name là dòng chính, sub là dòng phụ.
 */
export interface TranscendSkillDef extends SkillDef {
  /** Giây hồi giữa hai lần tung; không ghi thì progression.transcendSkill.cooldown. */
  cooldown?: number;
  /** Giây của lần tung đầu tính từ đầu trận; không ghi thì progression.transcendSkill.first. */
  first?: number;
  /**
   * Mùa 2: nội tại đi kèm chiêu, chỉ bật khi chiêu đã mở (nối sau nội tại của tướng lúc vào trận). Không tính vào chỉ số tĩnh
   * (rowBonus, allyStat... ở đây không có tác dụng).
   */
  passives?: PassiveEffect[];
}

export type PassiveEffect =
  | { kind: 'none' }
  | { kind: 'selfStat'; stat: StatKey; value: number }
  /**
   * Đồng đội khác (không tính mình) được cộng chỉ số tĩnh lúc vào trận. Nhóm kit: sameRow chỉ đồng đội cùng hàng xuất
   * phát; tag chỉ đồng đội có cờ đó trong HeroDef.tags (ví dụ "nu", Công Tử Si Tình).
   */
  | { kind: 'allyStat'; stat: StatKey; value: number; sameRow?: boolean; tag?: string }
  | { kind: 'statPerOtherFaction'; stat: StatKey; value: number; max: number }
  | { kind: 'rageOnAllyDeath'; value: number }
  | { kind: 'damageVsHigherAtk'; value: number }
  | { kind: 'reviveOnce'; hpPct: number }
  | { kind: 'ccResist'; chance: number }
  | { kind: 'ignoreDodge' }
  | { kind: 'damageVsBoss'; value: number }
  | { kind: 'executeCrit'; hpPct: number }
  | { kind: 'regenInColumn'; column: number; pct: number }
  /**
   * Mỗi đòn đã ra +perTurn công, cộng dồn tối đa maxStacks lần (bỏ trống là không trần).
   * perTarget (Mùa 2, Đại Hiệp Đòi Nợ): chỉ đếm đòn thường liên tiếp vào cùng một mục tiêu (kể cả đòn đang ra); đòn thường nhắm
   * mục tiêu khác thì đếm lại từ 1. skipFirst không dùng cùng perTarget.
   */
  | { kind: 'rampAtk'; skipFirst: boolean; perTurn: number; maxStacks?: number; perTarget?: boolean }
  // Effects dùng luật mục tiêu tính từ chính tướng này.
  /** Hạ được địch thì áp effects. */
  | { kind: 'onKill'; effects: Effect[] }
  /** Né được đòn thì áp effects. */
  | { kind: 'onDodge'; effects: Effect[] }
  /**
   * Đòn thường trúng thì (với xác suất chance, mặc định 1) áp effects; mục tiêu 'front' và 'prev' là kẻ vừa trúng.
   * every: chỉ đòn trúng thứ every, 2 × every.. (đếm từ đầu trận, không gọi rng); ghi cả chance thì xét chance sau.
   */
  | { kind: 'onHit'; effects: Effect[]; chance?: number; every?: number }
  /** Bị đánh trúng thì áp effects; 'lastAttacker' là kẻ vừa đánh. */
  | { kind: 'onHurt'; effects: Effect[] }
  /** Mỗi seconds giây (bắt đầu từ giây seconds) áp effects. chance: mỗi nhịp chỉ áp với xác suất này (mặc định 1). */
  | { kind: 'everyNSeconds'; seconds: number; effects: Effect[]; chance?: number }
  /** Đầu trận áp effects (ví dụ ẩn thân 2 giây, +30% công 10 giây). */
  | { kind: 'battleStart'; effects: Effect[] }
  /** Máu xuống dưới below (tỷ lệ) thì áp effects, một lần mỗi trận. */
  | { kind: 'lowHp'; below: number; effects: Effect[] }
  /** Đứng một mình trong hàng (không đồng đội nào còn sống cùng hàng xuất phát) thì cộng các bonus. */
  | { kind: 'whileAloneInRow'; bonus: Bonus[] }
  /** Sát thương lên mục tiêu đang bị khống chế (choáng, câm, mê hoặc, chậm) nhân thêm (1 + value). */
  | { kind: 'vsControlled'; value: number }
  /** Gánh pct sát thương thay cho đồng đội cùng cột (như Tam Tài nhưng không cần đứng trước). */
  | { kind: 'columnAllyDamageShare'; pct: number }
  /** Tuyệt kỹ đầu tiên trong trận nhân thêm mult. */
  | { kind: 'firstUltBonus'; mult: number }
  /** Khống chế do tướng này gây dài thêm pct. */
  | { kind: 'ccDurationBonus'; pct: number }
  /** Hồi sinh tối đa times lần, lần thứ i hồi hpPct[i] (hoặc phần tử cuối) máu. Thay cho reviveOnce khi cần nhiều lần. */
  | { kind: 'multiRevive'; times: number; hpPct: number[] }
  // Bộ trang bị 4 món.
  /** Sát thương chí mạng nhân thêm (1 + value) ngoài CRIT_MULT (bộ Phông Bạt). */
  | { kind: 'critDamage'; value: number }
  /**
   * Đòn thường trúng thì có chance đánh thêm một đòn thường nữa ngay sau, đòn thêm không tự kích lại (bộ Chuyển Việc).
   * every (Hỗ Tam Nương): chỉ xét ở đòn thường trúng thứ every, 2 × every.. (đếm đòn chính, không tính đòn thêm và
   * chiêu Siêu Việt); chance 1 thì chắc chắn, không gọi rng.
   */
  | { kind: 'extraAttack'; chance: number; every?: number }
  // Bảo Vật.
  /**
   * Sửa một chiêu của chính tướng (dòng hiệu ứng riêng của Bảo Vật, ví dụ Lữ Bố quét ngang hất văng xa gấp đôi). skill chọn chiêu
   * đang dùng (SimUnit.skills: basic, ultimate đã nâng cấp hay đổi theo pha, transcend). mult nhân hệ số mọi hiệu ứng damage của
   * chiêu; knockback nhân khoảng hất (cả hất mặc định KNOCKBACK của tuyệt kỹ cận chiến, cả hiệu ứng knock); effects nối thêm sau hiệu
   * ứng của chiêu, luật mục tiêu tính như hiệu ứng của chiêu. Nhiều dòng cùng skill thì mult, knockback nhân dồn, effects nối theo thứ tự.
   */
  | { kind: 'skillMod'; skill: 'basic' | 'ultimate' | 'transcend'; mult?: number; knockback?: number; effects?: Effect[] }
  // Nội tại của 21 tướng mới
  /**
   * Ngồi chờ (Kiếm Thánh Về Hưu): seconds giây đầu trận không ra đòn, không tung chiêu, nhận ít đi reduce phần sát thương;
   * hết giờ thì cộng bonus tới hết trận (chỉ số động, cộng Máu không có tác dụng).
   */
  | { kind: 'delayedStart'; seconds: number; reduce: number; bonus: Bonus[] }
  /** Đồng đội cùng phe faction (không ghi là phe của tướng này), không tính chính mình, được cộng bonus (chỉ số tĩnh lúc vào trận). */
  | { kind: 'factionAllyStat'; faction?: string; bonus: Bonus[] }
  /** Cùng đội có tướng heroId thì cộng bonus: cho mình, hoặc cả đội (kể cả mình) khi team (chỉ số tĩnh lúc vào trận). */
  | { kind: 'withAlly'; heroId: string; bonus: Bonus[]; team?: boolean }
  /** Đồng đội khác (không phải mình) hạ địch thì áp effects, tối đa max lần mỗi trận (không ghi là không trần). */
  | { kind: 'allyKillStack'; effects: Effect[]; max?: number }
  /** Né chắc toàn bộ sát thương của count (mặc định 1) tuyệt kỹ đầu tiên của địch đánh trúng mình. */
  | { kind: 'evadeFirstUlt'; count?: number }
  /** Sát thương lên địch có nộ dưới below nhân thêm (1 + value). Tướng R không có nộ nên luôn tính. */
  | { kind: 'lowRageBonus'; below: number; value: number }
  /** seconds giây đầu trận địch chọn mục tiêu (đòn thường, chiêu đơn mục tiêu) nhắm tướng này sau cùng; đòn lan vẫn trúng. */
  | { kind: 'targetedLast'; seconds: number }
  /**
   * Cộng bonus theo hàng xuất phát (0 trước, 1 giữa, 2 sau), mỗi dòng một hàng (chỉ số tĩnh lúc vào trận).
   * Mùa 2 (Ông Táo): minAllies là số đồng đội khác tối thiểu cùng hàng xuất phát đó (không ghi là 0); steady: khi dòng hàng đó
   * bật thì miễn hất văng, kéo, đổi chỗ suốt trận (như cờ "bay" nhưng theo hàng).
   */
  | { kind: 'rowBonus'; rows: Array<{ row: 0 | 1 | 2; bonus: Bonus[]; minAllies?: number; steady?: boolean }> }
  /**
   * Đánh hội đồng (Trương Thanh): khi tướng này còn sống, người cùng đội (kể cả mình) đánh một địch mà đồng đội khác cũng đang
   * nhắm thì sát thương nhân thêm (1 + value). Nhiều người có thì lấy value lớn nhất.
   */
  | { kind: 'focusFireBonus'; value: number }
  /**
   * Đồng đội (kể cả mình) tung chiêu lần đầu sớm hơn: đầu trận được rage nộ, chiêu Siêu Việt (Thiên Mệnh) lần đầu sớm seconds giây.
   * ultSeconds (Đới Tông): đầu trận mỗi người có tuyệt kỹ được thêm số nộ bằng ultSeconds giây đánh thường của chính
   * người đó (RAGE_PER_ATTACK × rageGain chia nhịp đánh theo Tốc lúc vào trận), tức tuyệt kỹ đầu tới sớm chừng ấy giây.
   */
  | { kind: 'firstUltSooner'; seconds: number; rage: number; ultSeconds?: number }
  // Mùa 2
  /**
   * Hồi máu do tướng này gây ra (hiệu ứng heal của chiêu, nội tại) nhân thêm (1 + value). after: chỉ từ giây after của trận.
   * below: chỉ khi người nhận đang dưới tỷ lệ máu below. Nhiều dòng hợp thì cộng value.
   */
  | { kind: 'healPower'; value: number; after?: number; below?: number }
  /** Mỗi khi một địch của tướng này bị mê hoặc (do bất kỳ ai) thì áp effects, tối đa max lần mỗi trận (không ghi là không trần). */
  | { kind: 'onFoeCharmed'; effects: Effect[]; max?: number }
  /** Đồng đội (kể cả mình) hạ một địch đang bị mê hoặc thì người hạ được value nộ (thường gắn ở TranscendSkillDef.passives). */
  | { kind: 'charmedKillRage'; value: number }
  // Nhóm kit (bỏ xấp xỉ), cài ở battle/passives.ts
  /** Miễn câm lặng (Kiếm Khách, Cóc Kiện Trời): hiệu ứng control silence không bám, Hit immune; choáng và khống chế khác như thường. */
  | { kind: 'silenceImmune' }
  /**
   * Lần đầu gục thật (không được hồi sinh ngay) thì áp effects như chính mình tung (Tiêu Sư: trả nộ cho đội). Một lần mỗi trận;
   * luật đồng đội không tính mình vì đã gục. Gộp vào hits của đòn vừa hạ (proc).
   */
  | { kind: 'onDeath'; effects: Effect[] }
  /**
   * Đồng đội thật khác (không tính đơn vị tạm) gục thì áp effects, tối đa max lần mỗi trận (không ghi là không trần). Lục Vân
   * Tiên: đồng đội bị hạ thì +30% công tới hết trận (buff turns lớn).
   */
  | { kind: 'onAllyDeath'; effects: Effect[]; max?: number }
  /** Sát thương chí mạng nhận vào nhân (1 - value) (Hòa Thượng, Kim Chung). Nhiều dòng thì cộng value, tối đa 0,9. */
  | { kind: 'critTakenReduce'; value: number };

export interface PassiveDef {
  name: string;
  desc: string;
  effect: PassiveEffect;
  /** Nội tại cần nhiều hiệu ứng thì ghi thêm ở đây. */
  extra?: PassiveEffect[];
  /** Nội tại cộng thêm khi thức tỉnh (5 sao). */
  awakened?: { desc: string; effect: PassiveEffect };
}

/** Pha của boss: máu xuống dưới hpBelow (tỷ lệ) thì đổi chiêu, cộng chỉ số, hiện câu thoại. */
export interface BossPhase {
  hpBelow: number;
  name?: string;
  line?: string;
  basic?: SkillDef;
  ultimate?: SkillDef;
  bonus?: Bonus[];
  /** Nộ cộng ngay khi vào pha. */
  rage?: number;
  /**
   * Luật biến đổi thêm vào trận khi vào pha, cùng 10 loại của BattleInput.modifiers. side trong luật
   * là phe như BattleInput (0 trái, 1 phải), không tự đổi theo phe của boss. duration (giây) là thời hạn kể từ lúc vào pha, không ghi
   * là tới hết trận. ultLock.until cũng tính từ lúc vào pha (khóa until giây); luật có nhịp đếm every từ lúc vào pha.
   */
  modifiers?: PhaseModifier[];
  /** Vào pha thì gỡ mọi luật do các pha trước (và startModifiers) thêm; không gỡ luật gốc của BattleInput.modifiers. */
  clearModifiers?: boolean;
}

/** Luật biến đổi do boss thêm giữa trận (BossPhase.modifiers, HeroDef.startModifiers); duration giây, không ghi là tới hết trận. */
export type PhaseModifier = Modifier & { duration?: number };

/**
 * Một luật boss vừa thêm (sự kiện rules). mod đã đổi sang giây trận: ultLock.until là giây trận (giây vào pha cộng until
 * của dữ liệu). until: giây trận luật hết hạn (có duration, hoặc ultLock hết khóa); không có là tới hết trận.
 */
export interface RuleEntry { id: number; mod: Modifier; until?: number }

export interface HeroDef {
  id: string;
  name: string;
  title: string;
  faction: string;
  role: Role;
  rarity: Rarity;
  base: Stats;
  basic: SkillDef;
  /**
   * Tuyệt kỹ dùng nộ. Tướng R không có (R hai kỹ năng là đòn thường và nội tại; SR, SSR thêm tuyệt kỹ;
   * UR thêm chiêu Siêu Việt). Đơn vị không có tuyệt kỹ không tích nộ.
   */
  ultimate?: SkillDef;
  /** Chiêu Siêu Việt: chỉ SSR có, mở khi UnitInput.transcend đạt progression.transcendSkill.unlock. */
  transcend?: TranscendSkillDef;
  passive: PassiveDef;
  /** Đánh gần (lao vào áp sát) hay đánh xa (đứng sau bắn). Không có thì theo vai trò: tank, warrior, assassin đánh gần. */
  range?: 'melee' | 'ranged';
  quote: string;
  /** Màu tạm để phân biệt tướng khi chưa có art. */
  tint: string;
  /** Trạm ưa thích ở Khu Tập Thể (id trong dorm.json). Tướng chơi được nào cũng phải có. */
  hobby?: string;
  /** Quái, boss không gacha (packages/data/src/heroes/monsters.json): không vào heroOrder, Lục, gacha. */
  monster?: boolean;
  /** Pha boss theo mốc máu, xếp theo hpBelow giảm dần. */
  phases?: BossPhase[];
  /** Luật biến đổi boss thêm vào trận ngay giây 0 (pha mở màn, ví dụ "Đang Tải 99%" của Bản Cập Nhật 2). */
  startModifiers?: PhaseModifier[];
  /** Tên pha mở màn hiện ở HUD và câu boss lúc vào trận (đi cùng startModifiers). */
  startPhase?: { name?: string; line?: string };
  /** Cờ tự do cho luật và nội tại (ví dụ "nu", "thu", "bay"). */
  tags?: string[];
}

export interface FactionDef {
  id: string;
  name: string;
  color: string;
  /** Phe bị phe này khắc (+COUNTER_MULT sát thương). */
  beats: string;
}

/** Một mốc thưởng phe: đủ n tướng (cùng phe, hoặc n phe khác nhau với bảng Liên Quân) thì cộng bonus. */
export interface SynergyTier {
  n: number;
  bonus: Bonus[];
}

/** Bảng thưởng một phe: mốc cao nhất đạt được áp cho tướng thuộc phe đó. */
export interface FactionSynergyDef {
  /** Tên thưởng hiện ở màn Xếp trận (ví dụ "Binh Pháp"). */
  name: string;
  /** Một câu bản sắc (ví dụ "thiên công"). */
  desc: string;
  tiers: SynergyTier[];
}

/**
 * Thưởng phe: factions theo id phe, mốc 3, 4, 5 tướng cùng phe cộng cho chính các tướng phe đó. mixed (Liên Quân) cho đội
 * không phe nào đủ mốc thấp nhất: n là số phe khác nhau trên sân, cộng cho cả đội.
 */
export interface SynergyData {
  factions: Readonly<Record<string, FactionSynergyDef>>;
  mixed: FactionSynergyDef;
}

/**
 * Hiệu ứng trong trận của trận pháp, gắn với các tướng đứng đúng hình:
 *   guard: người đứng trước trong cùng cột đỡ pct sát thương cho người phía sau (khi còn sống và đứng gần).
 *   echo: một người tung tuyệt kỹ thì người còn lại trong hình được rage nộ.
 */
export type FormationLive =
  | { kind: 'guard'; pct: number }
  | { kind: 'echo'; rage: number };

export interface FormationDef {
  id: string;
  name: string;
  sub: string;
  /** Mỗi hình là một tập ô (0..8, hàng 0 là hàng trước). Trận pháp bật khi đội phủ kín một hình bất kỳ. */
  shapes: number[][];
  bonus: Bonus[];
  live?: FormationLive;
  /** Mô tả hiệu ứng trong trận cho màn Xếp trận. */
  liveDesc?: string;
}

export interface BondDef {
  id: string;
  name: string;
  sub: string;
  heroes: string[];
  bonus: Bonus[];
  /** Mùa 2 (Cung Trăng): lượng hồi máu cả đội nhận vào nhân thêm (1 + healTaken), mọi nguồn hồi. */
  healTaken?: number;
}

/**
 * Hợp Kích: hai tướng cùng đội có quan hệ thật. Một người tung tuyệt kỹ mà người kia còn sống, nộ từ
 * ComboRules.partnerRage trở lên, không bị khóa tuyệt kỹ thì cả hai cùng tung tuyệt kỹ của mình (hiệu ứng damage nhân mult) lên
 * mục tiêu của người mở, cả hai về 0 nộ; rồi người mở tung thêm extra. Chỉ bật cho đội có TeamInput.combo.
 * vfx, color là khóa hình ảnh của phần extra và cut-in ở client (battle/vfx/skills/combo.json); sim không đọc.
 */
export interface ComboDef {
  id: string;
  name: string;
  sub: string;
  heroes: [string, string];
  vfx: string;
  color: string;
  /** Hệ số nhân hiệu ứng damage của hai tuyệt kỹ; không ghi thì ComboRules.mult. */
  mult?: number;
  /** Hiệu ứng người mở tung thêm sau hai tuyệt kỹ (impact mang skill là id cặp). */
  extra?: Effect[];
}

export interface ComboRules {
  /** Nộ tối thiểu của người kia để Hợp Kích bật (người mở luôn đầy nộ vì đang tung tuyệt kỹ). */
  partnerRage: number;
  /** Số lần tối đa mỗi cặp mỗi trận. */
  maxPerBattle: number;
  /** Hệ số nhân damage mặc định. */
  mult: number;
}

/**
 * Hệ số tiến trình tướng mà sim cần để tính chỉ số. Số liệu ở packages/data/src/progression.json,
 * phần kinh tế (chi phí, Lục) nằm trong ProgressionData của @nxt/data và mở rộng kiểu này.
 */
export interface ProgressionDef {
  /** Sao khởi điểm theo bậc gacha; UnitInput không ghi sao thì dùng số này. */
  starStart: Record<Rarity, number>;
  /** Hệ số sao, chỉ số là sao (phần tử 0 bỏ trống). */
  starMult: number[];
  rarityMult: Record<Rarity, number>;
  /** Hệ số Siêu Việt, chỉ số là bậc (0 là chưa). */
  transcendMult: number[];
  /** Mỗi cấp cộng levelStatRate vào hệ số cấp: 1 + levelStatRate × (lv - 1). */
  levelStatRate: number;
  /** Chí mạng và Né cộng thẳng theo (sao - 1). */
  critPerStar: number;
  dodgePerStar: number;
  /** Thức tỉnh nhân thêm (1 + awakenStatRate) vào Máu, Công, Thủ. */
  awakenStatRate: number;
  /**
   * Chiêu Siêu Việt: mở ở bậc Siêu Việt unlock, lần tung đầu ở giây first, rồi hồi cooldown giây (TranscendSkillDef ghi
   * riêng thì thay). Không có trường này thì không đơn vị nào tung chiêu Siêu Việt.
   * Tướng UR dùng chiêu này (Chiêu Thiên Mệnh) từ 1 sao không cần Siêu Việt; mỗi bậc Siêu Việt của UR
   * giảm hồi urCut giây (không ghi là 0).
   */
  transcendSkill?: { unlock: number; cooldown: number; first: number; urCut?: number };
}

export interface Content {
  heroes: Readonly<Record<string, HeroDef>>;
  factions: Readonly<Record<string, FactionDef>>;
  formations: readonly FormationDef[];
  bonds: readonly BondDef[];
  progression: ProgressionDef;
  /** Hợp Kích. Không có thì không đội nào Hợp Kích. */
  combos?: { rules: ComboRules; list: readonly ComboDef[] };
  /** Linh Thú (@nxt/data pets.json). Không có thì TeamInput.pet bị bỏ qua. */
  pets?: Readonly<Record<string, PetDef>>;
  /** Tăng trưởng Linh Thú theo cấp và sao (petAtk). Thiếu thì Linh Thú không vào trận. */
  petGrowth?: PetGrowth;
  /** Thưởng phe (@nxt/data faction_synergy.json). Không có thì không đội nào được thưởng phe. */
  synergy?: SynergyData;
}

// Linh Thú

/**
 * Chiêu của Linh Thú: SkillDef (vfx, anim, cast, color, effects như chiêu tướng) cộng nhịp tung. Linh Thú không có đòn thường,
 * không nộ: chiêu tự tung lần đầu ở giây first, sau đó cứ cooldown giây một lần, tới khi phe mình hết người hoặc hết trận.
 * Hiệu ứng tính như Linh Thú là người tung: Công là petAtk, vị trí là PET_POS[side] (luật front, nearest3... đo từ đó).
 */
export interface PetSkillDef extends SkillDef {
  cooldown: number;
  first: number;
}

/** Một Linh Thú. Chữ (name, title, quote) nằm luôn trong pets.json như tướng. */
export interface PetDef {
  id: string;
  name: string;
  title: string;
  faction: string;
  /** Màu đại diện (thẻ, viền, vệt); màu VFX chiêu là skill.color. */
  tint: string;
  /** Công gốc ở cấp 1, 1 sao. */
  atk: number;
  skill: PetSkillDef;
  /**
   * Chiêu mạnh lên theo sao: mọi bậc có star <= sao hiện tại áp lần lượt; effects thay toàn bộ hiệu ứng nếu có, mult nhân mọi
   * hiệu ứng damage, heal, shield (nhân dồn). desc là chữ hiện ở màn Linh Thú.
   */
  upgrades?: Array<{ star: number; desc: string; mult?: number; effects?: Effect[] }>;
  /** Hào quang cho mọi tướng thật đầu trận của phe mang Linh Thú: mọi bậc có star <= sao hiện tại cộng dồn (Bonus như trang bị). */
  aura?: Array<{ star: number; desc: string; bonus: Bonus[] }>;
  quote: string;
}

/** Tăng trưởng chung của Linh Thú: Công = atk × (1 + levelRate × (cấp - 1)) × starMult[sao - 1]. */
export interface PetGrowth {
  levelRate: number;
  starMult: number[];
}

/** Linh Thú mang vào trận (một con mỗi đội). */
export interface PetInput {
  petId: string;
  level: number;
  star: number;
}

/** Linh Thú trong BattleLog (để client dựng hình và hiện tổng kết). */
export interface PetSnap {
  petId: string;
  level: number;
  star: number;
  atk: number;
}

/** Mức tiến trình của một tướng khi tính chỉ số. Thiếu sao thì lấy sao khởi điểm theo bậc. */
export interface Growth {
  level: number;
  star?: number;
  awakened?: boolean;
  transcend?: number;
  boss?: boolean;
  /**
   * Thăng UR: SSR đã thăng tính như UR ở chiêu thứ 4 (Chiêu Thiên Mệnh mở không cần Siêu Việt, mỗi bậc
   * Siêu Việt giảm hồi urCut). Chỉ số không đổi vì rarityMult UR bằng SSR.
   */
  ascended?: boolean;
  /**
   * Giây hồi chiêu thứ 4 thay cho TranscendSkillDef.cooldown (tướng Thăng UR cân bằng riêng, ascend.json). Vẫn trừ urCut
   * theo bậc Siêu Việt như UR. Không ghi là theo dữ liệu chiêu.
   */
  tcCooldown?: number;
}

export interface UnitInput extends Growth {
  heroId: string;
  cell: number;
  /** Tên hiển thị thay cho tên tướng (boss nhại). */
  name?: string;
  /** Bonus ngoài tướng: Thiên Thư Lục, trang bị (món và bộ 2 món). Cộng sau trận pháp, duyên, nội tại. */
  bonus?: Bonus[];
  /**
   * Nội tại ngoài tướng (bộ trang bị 4 món): nối sau activePassives của tướng khi dựng đơn vị đầu trận.
   * Đơn vị sinh giữa trận (triệu hồi, quái sóng) không có. Lực chiến không đọc trường này mà đọc powerBonus.
   */
  passives?: PassiveEffect[];
  /**
   * Chỉ cho lực chiến (teamPower): Bonus quy đổi của nội tại ngoài tướng (nhóm B: four.scoreAs của bộ 4 món, đo bằng
   * sim ở packages/data/scripts/set-lib.ts). Cộng sau mọi bonus khi tính lực chiến; sim bỏ qua trong trận.
   */
  powerBonus?: Bonus[];
  /**
   * Máu tối đa trong trận (đã nhân HP_SCALE), thay cho máu tính từ chỉ số (Săn Boss: máu boss chốt theo lực chiến
   * người chơi). Chỉ áp cho đơn vị đầu trận (left, right), không đổi chỉ số khác, không tính vào lực chiến.
   */
  maxHp?: number;
  /**
   * Máu lúc vào trận (đã nhân HP_SCALE), kẹp vào 1 đến máu tối đa; không ghi là đầy máu (boss giữ máu đã mất từ các
   * lượt trước trong ngày). Pha boss xét lại ở đòn trúng đầu tiên, nên vào trận dưới mốc pha thì đổi pha ngay khi trúng đòn.
   */
  hp?: number;
  /**
   * Nộ lúc vào trận (Mê Cung giữ nộ qua trận), kẹp vào 0 đến nộ đầy; không ghi là nộ khởi đầu như cũ (START_RAGE).
   * Tướng không có tuyệt kỹ luôn 0. Nội tại cộng nộ đầu trận (firstUltSooner) vẫn cộng thêm sau đó.
   */
  rage?: number;
  /**
   * Trang phục đang mặc (@nxt/data skins.json): chỉ client dùng để chọn rig, tranh, màu VFX tuyệt kỹ, câu thoại. Sim bỏ
   * qua, không đổi kết quả trận, không tính lực chiến.
   */
  skin?: string;
  /**
   * Cấp Binh Khí Bản Mệnh: chỉ client đọc để vẽ vũ khí sáng và vệt chém theo mốc. Sim bỏ qua (chỉ số
   * của Binh Khí đã nằm trong bonus, passives), không đổi kết quả trận, không tính lực chiến. heroInput chỉ ghi khi từ mốc đầu
   * (+10) để đầu vào của tướng khác không đổi.
   */
  weapon?: number;
}

export interface TeamInput {
  units: UnitInput[];
  /** Đội này được Hợp Kích. Không ghi là không: địch chiến dịch, tháp, bot giữ trận như cũ. */
  combo?: boolean;
  /** Linh Thú của đội: đứng ở PET_POS[side], không bị đánh, không tính thắng thua, tung chiêu theo nhịp. */
  pet?: PetInput;
  /**
   * Đội này được thưởng phe (faction_synergy.json). Như combo: phe người chơi luôn bật (core battleInputFor), địch chiến
   * dịch và đối thủ người thật cũng bật; địch dữ liệu của chế độ khác (tháp, Tinh Anh, câu đố, bot) không ghi là không.
   */
  synergy?: boolean;
}

/**
 * Lệnh người chơi gửi vào trận. ult: tung tuyệt kỹ của tướng uid phe ta. auto: bật tắt tự tung tuyệt kỹ cho phe ta.
 * Phe địch luôn tự động.
 */
export type BattleCommand = { kind: 'ult'; uid: string } | { kind: 'auto'; on: boolean };

/** Lệnh đã đóng dấu tick: áp ở đầu bước sim thứ tick (bước đầu tiên là tick 1). */
export type TickCommand = BattleCommand & { tick: number };

/**
 * Chế độ trận. campaign (mặc định): như cũ. arena: đấu trường. boss: trận DEFAULT_BOSS_TIME giây, điểm là sát thương lên boss.
 * defense: Giữ Cổng, cần gate và waves.
 */
export type BattleMode = 'arena' | 'campaign' | 'boss' | 'defense';

/**
 * Luật biến đổi trận (phó bản tinh anh, tháp, boss, câu đố). Cài đặt trong battle/modifiers.ts (bốn loại đầu,
 * Sáu loại sau cho đủ 10 chương Tinh Anh). Loại có nhịp (ragePulse, escalate, hazard) và thorns phát sự kiện
 * pulse với source là kind của luật để client vẽ; loại tĩnh (stat, noHeal, slowZone, rowSlow, ultPower, ultLock) client
 * đọc thẳng từ BattleInput.modifiers.
 */
export type Modifier =
  /** Cộng chỉ số cho cả một phe (value như Bonus: phần trăm cho hp, atk, def, spd; cộng thẳng cho crit, dodge, rageGain). */
  | { kind: 'stat'; side: 0 | 1; stat: StatKey; value: number }
  /** Cấm hồi máu cả hai phe (heal, regen, hút máu). */
  | { kind: 'noHeal' }
  /** Mỗi every giây phe side được value nộ. */
  | { kind: 'ragePulse'; side: 0 | 1; every: number; value: number }
  /** Vùng chậm tâm (x, y) bán kính r: ai đứng trong bị giảm pct tốc. */
  | { kind: 'slowZone'; x: number; y: number; r: number; pct: number }
  /**
   * Vùng Quảng Cáo theo hàng: đơn vị phe side vào trận ở hàng row (0 trước, 1 giữa, 2 sau; hàng là Math.floor(cell / 3)) bị giảm
   * pct (0..1) tốc suốt trận, đi đâu cũng mang theo. Đơn vị sinh giữa trận (triệu hồi, quái sóng) và Cổng không chịu.
   */
  | { kind: 'rowSlow'; side: 0 | 1; row: 0 | 1 | 2; pct: number }
  /** Nerf hay buff tuyệt kỹ: sát thương, hồi máu, khiên do tuyệt kỹ của phe side gây ra nhân (1 + pct); pct âm là yếu đi (-0.3 là giảm 30%). */
  | { kind: 'ultPower'; side: 0 | 1; pct: number }
  /**
   * Phản đòn: đơn vị phe side nhận sát thương trực tiếp (đòn thường, tuyệt kỹ) thì phản pct phần trừ vào máu lên kẻ đánh.
   * Không phản sát thương theo thời gian, sát thương của luật, sát thương phản đòn. Phát pulse source 'thorns' (hit damage trên kẻ đánh).
   */
  | { kind: 'thorns'; side: 0 | 1; pct: number }
  /**
   * Lạm phát: từ giây every, cứ every giây mọi đơn vị thật còn sống của phe side cộng value vào stat (đơn vị như Buff.value),
   * cộng dồn tới hết trận. Phát pulse source 'escalate' (hit buff, turns 0 là tới hết trận).
   */
  | { kind: 'escalate'; side: 0 | 1; every: number; stat: StatKey; value: number }
  /**
   * Sân độc: từ giây every, cứ every giây mọi đơn vị thật còn sống của phe side (không ghi side là cả hai phe) mất pct máu tối đa,
   * bỏ qua khiên, không làm gục (còn ít nhất 1 máu). Phát pulse source 'hazard' (hit damage).
   */
  | { kind: 'hazard'; side?: 0 | 1; every: number; pct: number }
  /** Bảo trì: phe side không tung được tuyệt kỹ trước giây until (nộ vẫn tích; tới giây until thì tung như thường, kể cả lệnh tung tay). */
  | { kind: 'ultLock'; side: 0 | 1; until: number };

/** Mọi loại luật biến đổi, theo thứ tự khai báo (kiểm dữ liệu, chữ, trang thử). */
export const MODIFIER_KINDS: readonly Modifier['kind'][] = [
  'stat', 'noHeal', 'ragePulse', 'slowZone', 'rowSlow', 'ultPower', 'thorns', 'escalate', 'hazard', 'ultLock'
];

/** Một sóng quái (chế độ defense): tới giây at thì sinh units ở mép trên sân, cột theo cell % 3. */
export interface Wave {
  at: number;
  units: UnitInput[];
}

/** Luật đội hình (tháp, câu đố). Kiểm tra bằng checkLineup ở battle/rules.ts. */
export type LineupRule =
  | { kind: 'requireFormation'; id: string }
  | { kind: 'banRole'; role: Role }
  | { kind: 'banFaction'; faction: string }
  | { kind: 'maxHeroes'; n: number }
  | { kind: 'onlyFaction'; faction: string };

export interface BattleInput {
  seed: number;
  left: TeamInput;   // người chơi
  right: TeamInput;  // địch
  /** Giới hạn thời gian trận (giây). Hết giờ thì bên phòng thủ thắng. Không ghi thì theo chế độ. */
  maxTime?: number;
  /** Lệnh đã ghi (BattleLog.inputs) để chạy lại đúng trận đó. Không có thì phe ta tự động suốt trận. */
  inputs?: TickCommand[];
  /** Không ghi là 'campaign'. */
  mode?: BattleMode;
  modifiers?: Modifier[];
  /** Chế độ defense: các sóng quái phe phải, sắp theo at. right.units có thể rỗng. */
  waves?: Wave[];
  /** Chế độ defense: Cổng của phe trái, đơn vị bất động ở mép dưới sân. */
  gate?: { hp: number };
}

// BattleLog: kết quả trận, để server xác thực và client hiện tổng kết

export interface UnitSnap {
  uid: string;
  heroId: string;
  name: string;
  side: 0 | 1;
  cell: number;
  level: number;
  boss: boolean;
  maxHp: number;
  hp: number;
  rage: number;
  stats: Stats;
  /** Đơn vị sinh giữa trận (chỉ ghi khi có). summon, decoy: đơn vị tạm, không tính thắng thua. wave: quái theo sóng. gate: Cổng. */
  spawn?: 'summon' | 'decoy' | 'wave' | 'gate';
  /** uid người tạo ra đơn vị tạm. */
  owner?: string;
}

/**
 * Kết quả trên từng mục tiêu của một đòn.
 *   damage có guard: đây là phần sát thương người đứng trước đỡ thay cho uid guard (Tam Tài Trận).
 *   control có duration (giây) và until (thời điểm sim hết hiệu lực, đã tính cộng dồn) để client vẽ trạng thái trên đầu.
 *   rage có reason: 'bond' (duyên cộng hưởng) hay 'formation' (trận pháp) khi nộ đến từ đồng đội tung tuyệt kỹ.
 */
export type Hit =
  /**
   * absorbed: phần khiên đã hút (amount là phần trừ vào máu). dot: sát thương theo thời gian (impact có skill 'dot_burn', 'dot_poison').
   * self: tự mất máu (hiệu ứng selfDamage), không có kẻ gây nên không tính vào damageDealt.
   */
  /**
   * at (nhóm kit, chỉ để diễn): giây sau impact client hiện số bay của nhát này (bước lan của chainDamage, nhát thứ i
   * của damage có beat). Máu, nộ trong hit đã là giá trị sau nhát này; không ghi là hiện ngay.
   */
  | { target: string; kind: 'damage'; amount: number; crit: boolean; counter: boolean; hp: number; rage: number; died: boolean; revived: boolean; guard?: string; absorbed?: number; dot?: 'burn' | 'poison'; self?: true; at?: number }
  | { target: string; kind: 'dodge' }
  | { target: string; kind: 'heal'; amount: number; hp: number }
  | { target: string; kind: 'buff'; stat: StatKey; value: number; turns: number }
  | { target: string; kind: 'control'; status: 'stun' | 'silence'; turns: number; duration: number; until: number }
  | { target: string; kind: 'resist' }
  | { target: string; kind: 'rage'; value: number; rage: number; reason?: 'bond' | 'formation' }
  /** Mất nộ (rageDrain, nội tại). */
  | { target: string; kind: 'drain'; value: number; rage: number }
  /** Được khiên: amount vừa thêm, shield tổng còn lại. */
  | { target: string; kind: 'shield'; amount: number; shield: number }
  /** Bị xóa trạng thái. */
  | { target: string; kind: 'dispel'; removed: StatusKind[] }
  /** Đồng đội đã gục được hồi sinh với hp máu. */
  | { target: string; kind: 'revive'; hp: number }
  /** Miễn sát thương (immune) hoặc miễn khống chế (ccImmune). */
  | { target: string; kind: 'immune' };

export interface Point { x: number; y: number }

/**
 * Sự kiện của trận hỗn chiến, theo thời gian (giây). Client vừa chạy sim từng bước vừa nhận sự kiện để diễn.
 *   attack: bắt đầu ra đòn (lấy đà windup giây). shoot: đòn tầm xa nhả đạn, bay flight giây. impact: đòn chạm, kèm kết quả.
 *   skip: bỏ lượt (ăn cơm lấy sức). regen: hồi máu theo nội tại. end: phân thắng bại.
 *   dash: lướt từ from tới to trong duration giây (leap: sát thủ nhảy vào hàng sau đầu trận; ult: áp sát để tung tuyệt kỹ).
 *   knockback: bị tuyệt kỹ hất văng từ from tới to trong duration giây, không làm gì được trong lúc bay.
 *   formation, bond: phát ở bước đầu tiên, liệt kê tướng đứng đúng hình trận pháp hoặc đủ duyên để client nối dây.
 * Client gặp sự kiện lạ thì bỏ qua; vị trí luôn đọc từ SimUnit nên vẫn đúng dù không diễn dash, knockback.
 */
export type SimEvent =
  /** tc: ra chiêu Siêu Việt (ult là false). Không ghi là đòn thường hay tuyệt kỹ như cũ. */
  /** combo: id Hợp Kích, có ở attack của cả hai người, partner là uid người kia. */
  | { t: 'attack'; time: number; actor: string; skill: string; ult: boolean; target: string | null; windup: number; tc?: boolean; combo?: string; partner?: string }
  | { t: 'shoot'; time: number; actor: string; skill: string; target: string; flight: number }
  /** combo: id Hợp Kích; impact phần extra có skill là id cặp. */
  | { t: 'impact'; time: number; actor: string; skill: string; ult: boolean; hits: Hit[]; tc?: boolean; combo?: string }
  | { t: 'skip'; time: number; actor: string; reason: 'ramp'; duration: number; rage: number }
  | { t: 'regen'; time: number; unit: string; amount: number; hp: number }
  /**
   * reason 'back': hiệu ứng dashBack, lùi về ô xuất phát. 'through' (nhóm kit): hiệu ứng dashThrough, lướt
   * xuyên hàng địch trong lúc chiêu chạm (Trương Liêu); phát trước impact của chiêu, cùng time.
   */
  | { t: 'dash'; time: number; actor: string; target: string | null; reason: 'leap' | 'ult' | 'back' | 'through'; from: Point; to: Point; duration: number }
  | { t: 'knockback'; time: number; unit: string; actor: string; from: Point; to: Point; duration: number }
  | { t: 'formation'; time: number; side: 0 | 1; id: string; units: string[] }
  | { t: 'bond'; time: number; side: 0 | 1; id: string; units: string[] }
  | { t: 'end'; time: number; winner: 0 | 1 }
  /** Trạng thái được thêm hoặc làm mới; until <= time nghĩa là bị xóa trước hạn (dispel). Client vẽ icon trên đầu tới until. */
  | { t: 'status'; time: number; unit: string; status: StatusKind; until: number; value?: number; src?: string }
  /** Đơn vị mới vào sân (unit.spawn cho biết loại) tại (x, y). */
  | { t: 'spawn'; time: number; unit: UnitSnap; x: number; y: number }
  /** Đơn vị tạm rời sân: hết giờ hoặc vỡ (bù nhìn, triệu hồi), hoặc quái đi lọt. */
  | { t: 'despawn'; time: number; unit: string; reason: 'expire' | 'broken' }
  /** Hai đơn vị đổi chỗ, bay trong duration giây. */
  | { t: 'swap'; time: number; actor: string; a: string; b: string; aTo: Point; bTo: Point; duration: number }
  /** Boss vào pha mới (đếm từ 1). Là pha mở màn (HeroDef.startPhase), phát ở bước đầu trận. */
  | { t: 'phase'; time: number; unit: string; phase: number; name?: string; line?: string }
  /**
   * Luật đổi giữa trận. reason 'start' là HeroDef.startModifiers (bước đầu trận), 'phase' là vào pha boss (ngay sau sự
   * kiện phase, gỡ trước rồi thêm), 'expire' là hết duration. unit: đơn vị thêm luật (không có khi expire). remove là id đã gỡ.
   */
  | { t: 'rules'; time: number; reason: 'start' | 'phase' | 'expire'; unit?: string; add?: RuleEntry[]; remove?: number[] }
  /** Sóng quái thứ index (đếm từ 1) bắt đầu. */
  | { t: 'wave'; time: number; index: number; total: number }
  /** Kết quả không đến từ một đơn vị (luật biến đổi, Cổng...): source là id luật. */
  | { t: 'pulse'; time: number; source: string; hits: Hit[] }
  /**
   * Nội tại phản ứng (onKill, onDodge, onHit, onHurt) vừa kích hoạt trong một đòn đang tính: kết quả của nó đã gộp vào hits
   * của impact sắp phát, hits ở đây chỉ là phần do nội tại thêm (cùng đối tượng). Chỉ để client diễn, không ảnh hưởng trận.
   */
  | { t: 'proc'; time: number; unit: string; skill: string; hits: Hit[] }
  // Linh Thú
  /**
   * Linh Thú phe side bắt đầu lấy đà chiêu skill, chạm sau windup giây (petImpact). target: mục tiêu chính của hiệu ứng đầu
   * (null khi chiêu không nhắm địch, ví dụ chỉ khiên đồng đội). Client diễn động tác cast của Linh Thú khớp windup.
   */
  | { t: 'petCast'; time: number; side: 0 | 1; pet: string; skill: string; target: string | null; windup: number }
  /** Chiêu Linh Thú chạm: hits như impact (sát thương, hồi, khiên...); không có actor là đơn vị nên client lấy gốc ở PET_POS[side]. */
  | { t: 'petImpact'; time: number; side: 0 | 1; pet: string; skill: string; hits: Hit[] }
  // Mùa 2: sổ ghi (Effect ledger)
  /**
   * Sổ của unit (người tung). phase 'open': vừa mở, ghi tới giây until. 'add': cuối bước có sát thương mới được ghi, add là từng
   * khoản (target: đồng minh nhận, src: kẻ gây, amount: lượng ghi). 'pay': hết giờ, trả pct tổng, hits là sát thương lên từng
   * địch (các pha khác hits rỗng). 'drop': người tung gục trước khi hết giờ, sổ bỏ không trả. total: tổng đã ghi tới lúc này.
   */
  | {
    t: 'ledger'; time: number; unit: string; phase: 'open' | 'add' | 'pay' | 'drop'; until: number; total: number;
    add?: Array<{ target: string; src: string; amount: number }>; hits: Hit[];
  }
  /**
   * Hăng máu: trận campaign, arena kéo quá SURGE_START giây thì cứ SURGE_EVERY giây lên một nấc.
   * level là nấc vừa lên (từ 1); dmg là hệ số mọi sát thương hai phe (đòn, chiêu, thiêu độc), heal là hệ số mọi hồi máu và khiên
   * từ lúc này. Client hiện chữ báo (ví dụ "Hăng máu"), sim không cần client.
   */
  | { t: 'surge'; time: number; level: number; dmg: number; heal: number };

export interface SideSummary {
  formations: string[];
  bonds: string[];
  /** Thưởng phe đang bật: "tamquoc:3", "mixed:4".. Không có thì không có thưởng nào. */
  synergies?: string[];
}

export interface BattleLog {
  seed: number;
  units: UnitSnap[];
  sides: [SideSummary, SideSummary];
  events: SimEvent[];
  winner: 0 | 1;
  /** Thời lượng trận (giây). */
  duration: number;
  /** Máu cuối của từng uid, để nút bỏ qua nhảy thẳng tới kết quả. */
  finalHp: Record<string, number>;
  /** Nộ cuối của từng uid (Mê Cung giữ nộ qua trận). Log cũ không có. */
  finalRage?: Record<string, number>;
  damageDealt: Record<string, number>;
  /** Mọi lệnh người chơi đã áp, theo thứ tự. Truyền lại vào BattleInput.inputs thì ra đúng trận này. */
  inputs: TickCommand[];
  /** Chỉ ghi khi trận không phải campaign. */
  mode?: BattleMode;
  /** Số liệu theo chế độ (defense: gateHp, wavesCleared; boss: bossDamage). Chỉ ghi khi có. */
  score?: { gateHp?: number; gateMaxHp?: number; wavesCleared?: number; wavesTotal?: number; bossDamage?: number };
  /** Linh Thú hai phe [trái, phải], null là phe đó không mang. Chỉ ghi khi có ít nhất một con. */
  pets?: [PetSnap | null, PetSnap | null];
  /** Tổng sát thương Linh Thú hai phe (không nằm trong damageDealt). Chỉ ghi khi có Linh Thú. */
  petDealt?: [number, number];
}
