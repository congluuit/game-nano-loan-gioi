// Đấu trường thật.
//   - Tìm đối thủ: server lấy pool người có điểm gần nhất trên bảng arena của mùa (bỏ chính mình, bỏ người chưa có đội), giữ
//     người trong pointWindow điểm quanh mình, thiếu candidates người thì nhân đôi cửa sổ tới maxWindow; bốc ngẫu nhiên tối đa
//     candidates người làm ứng viên. Core xếp ứng viên vào ô dễ, vừa, khó theo điểm, ô thiếu thì bù bot.
//   - Bên tấn công cộng trừ điểm như bản bot (arenaData.tiers theo ô). Bên phòng thủ đổi điểm theo defend, chỉ số là ô mà
//     người tấn công đã chọn (0: mình là đối thủ dễ của họ, tức điểm thấp hơn): thua cộng lose (âm), thắng cộng win. Điểm không
//     dưới 0.
import data from './arena.json';

export interface OnlineArenaData {
  /** Số đối thủ thật tối đa mỗi bộ (bằng số ô). */
  candidates: number;
  /** Số người gần điểm nhất lấy từ bảng để bốc ứng viên. */
  pool: number;
  /** Khoảng điểm tìm đối thủ (cộng trừ quanh điểm của mình), thiếu người thì nhân đôi tới maxWindow. */
  pointWindow: number;
  maxWindow: number;
  /** Điểm bên phòng thủ theo ô người tấn công chọn: lose khi người tấn công thắng (âm), win khi phòng thủ thắng. */
  defend: { lose: number[]; win: number[] };
}

export const onlineArena: OnlineArenaData = data;

/** Điểm đổi của bên phòng thủ khi bị khiêu chiến ở ô slot; attackerWin là bên tấn công thắng. */
export function arenaDefendDelta(slot: number, attackerWin: boolean, d: OnlineArenaData = onlineArena): number {
  const row = attackerWin ? d.defend.lose : d.defend.win;
  return row[Math.min(row.length - 1, Math.max(0, Math.floor(slot) || 0))] ?? 0;
}
