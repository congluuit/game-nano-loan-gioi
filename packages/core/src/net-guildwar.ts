// Bang chiến. Hợp đồng route giữa apps/api và apps/game (ui-war). Số liệu ở @nxt/data guildwar.ts.
//   GET  /v1/guildwar                 -> GuildWarStatus   (tuần, giai đoạn, đã ghi danh chưa, cặp đấu, lượt còn, sao hai bên)
//   POST /v1/guildwar/register        -> GuildWarStatus   (bang trưởng, phó bang; giai đoạn register; bang đủ minMembers)
//   GET  /v1/guildwar/map             -> GuildWarMap      (thành hai bên, ô, sao, ai đã đánh; giai đoạn battle, result)
//   GET  /v1/guildwar/log?before=     -> GuildWarLogEntry[]
//   GET  /v1/guildwar/ranking         -> GuildWarRankRow[] (bảng mùa)
//   POST /v1/guildwar/dev/phase { phase } -> GuildWarStatus (chỉ dev, staging: nhảy giai đoạn tuần hiện tại cho bang của mình)
// Trận: start_battle { mode: 'guild_war', war, cell } (cell là ô của bang đối thủ). Server điền ctx.ext.guildWar (ô, đội phòng
// thủ đã chụp, lượt còn) và khóa cặp như Đấu trường; submit_battle tính sao bằng guildWarStars và server ghi vào GuildWarActor.
import type { PetInput, UnitInput } from '@nxt/sim';
import type { GuildWarPhase } from '@nxt/data';

export interface GuildWarSide {
  guildId: string;
  name: string;
  badge?: string;
  stars: number;
  /** Tổng giây các trận lấy sao (xét khi bằng sao). */
  time: number;
  /** Bang ảo do server sinh khi số bang lẻ. */
  virtual?: boolean;
}

export interface GuildWarStatus {
  week: string;
  season: number;
  phase: GuildWarPhase;
  /** Mốc ms giai đoạn kế bắt đầu. */
  nextAt: number;
  /** Bang của người xem có trong tuần này không (đã ghi danh). */
  registered: boolean;
  /**
   * Bang đã ghi danh, đã qua giờ ghi danh nhưng máy chủ chưa ghép xong cặp (đang chụp đội, chia cặp, dựng chiến trường). Màn Bang
   * chiến hiện khung "Đang ghép cặp" thay cho "Tuần này bang ngồi xem". Server cũ không gửi thì client coi là false.
   */
  matching: boolean;
  /** Người xem bấm ghi danh được không (chức vụ, giai đoạn, đủ người). */
  canRegister: boolean;
  /** Lý do không ghi danh được (rỗng là được). */
  registerLock: string;
  match: { warId: string; us: GuildWarSide; them: GuildWarSide } | null;
  /** Lượt tấn công còn hôm nay của người xem. */
  attacksLeft: number;
  /** Kết quả khi đã công bố (giai đoạn result, rest). */
  result?: { win: boolean; myStars: number; myAttacks: number };
}

export interface GuildWarCell {
  /** Id ô: `<cổng>-<thứ tự>`. */
  id: string;
  gate: number;
  playerId: string;
  name: string;
  avatar?: string;
  power: number;
  /** Đội phòng thủ đã chụp (chỉ gửi cho ô của bang đối thủ để xem trước). */
  team?: UnitInput[];
  /** Linh Thú đội phòng thủ đã chụp (gửi cùng team, chỉ ô của bang đối thủ; không mang thì không có). */
  pet?: PetInput;
  /** Đội 2, đội 3 ở cặp vòng cuối mùa (gửi cùng team). */
  extra?: UnitInput[][];
  /** Sao cao nhất đã bị lấy ở ô này (0 đến 3). */
  stars: number;
}

export interface GuildWarMap {
  warId: string;
  /** Cặp vòng cuối mùa, mỗi lượt đánh ba đội thắng 2. */
  multi?: boolean;
  us: GuildWarSide & { cells: GuildWarCell[] };
  them: GuildWarSide & { cells: GuildWarCell[] };
}

export interface GuildWarLogEntry {
  at: number;
  attackerId: string;
  attacker: string;
  attackerGuild: string;
  cell: string;
  defender: string;
  stars: number;
  /** Sao mới thêm cho bang (0 nếu ô đã có sao bằng hay cao hơn). */
  gained: number;
}

export interface GuildWarRankRow {
  rank: number;
  guildId: string;
  name: string;
  badge?: string;
  points: number;
  wins: number;
  losses: number;
}
