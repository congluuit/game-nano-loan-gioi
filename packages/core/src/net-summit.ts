// Giải Đỉnh Cao tuần. Hợp đồng route giữa apps/api và apps/game (ui-summit). Số liệu ở @nxt/data
// summit.ts.
//   GET  /v1/summit                     -> SummitStatus    (tuần, giai đoạn, mình có trong giải không, vòng xa nhất, nhà vô địch)
//   GET  /v1/summit/bracket?week=       -> SummitBracket   (bảng và cây loại trực tiếp, kết quả từng trận)
//   GET  /v1/summit/match/:id           -> SummitMatchReplay (đầu vào trận để client chạy lại sim, xem trong rạp chiếu)
//   GET  /v1/summit/predictions         -> SummitPrediction[] (dự đoán của mình tuần này)
//   POST /v1/summit/dev/phase { phase } -> SummitStatus    (chỉ dev, staging: chốt người, chạy vòng bảng, loại trực tiếp, chung kết)
// Dự đoán đi qua /v1/cmd lệnh summit_predict (core trừ xu, server ghi vào SummitActor nhờ ctx.ext.summit); trả thưởng bằng thư.
import type { BattleInput, PetInput, UnitInput } from '@nxt/sim';
import type { SummitStage } from '@nxt/data';

export type SummitPhase = 'idle' | 'locked' | 'groups' | 'knockout' | 'final' | 'done';

export interface SummitEntrant {
  /** Chỉ số hạt giống (0 là hạng Đấu trường cao nhất lúc chốt). */
  seed: number;
  playerId?: string;
  /** Bot ghế Đấu trường bù chỗ. */
  bot?: boolean;
  name: string;
  avatar?: string;
  frame?: string;
  /** Lực chiến đội đã chụp, cộng petPower khi có Linh Thú. */
  power: number;
  team: UnitInput[];
  /** Linh Thú đội phòng thủ đã chụp (người thật; bot không có). Trận đặt vào TeamInput.pet của bên đó. */
  pet?: PetInput;
  arenaRank: number;
}

export interface SummitMatch {
  id: string;
  stage: SummitStage;
  /** Hạt giống hai bên (chỉ số trong entrants). */
  a: number;
  b: number;
  /** Giờ trận chạy (ms). */
  at: number;
  /** Người thắng (a hay b), chưa đánh là null. Chung kết nhiều trận: wins là số trận thắng mỗi bên. */
  winner: number | null;
  wins?: [number, number];
  /** Nhận dự đoán tới lúc này. */
  predictUntil: number;
}

export interface SummitBracket {
  week: string;
  entrants: SummitEntrant[];
  groups: Array<{ id: string; members: number[]; standings: Array<{ seed: number; wins: number; losses: number }> }>;
  matches: SummitMatch[];
  champion: number | null;
}

export interface SummitStatus {
  week: string;
  phase: SummitPhase;
  nextAt: number;
  /** Người xem có trong giải không, vòng xa nhất đã tới (khi đã có). */
  entrant: boolean;
  reached?: SummitStage;
  champion?: { name: string; playerId?: string; avatar?: string; power: number };
  /** Xu dự đoán đang có (để màn hiện nhanh, số thật ở state.items). */
  coins: number;
}

/**
 * Đặt Linh Thú của hai hạt giống vào ván đã dựng (summitGameInput của @nxt/data chỉ có đội): left, right là hạt giống
 * đứng trái, phải; petOf trả Linh Thú đã kiểm (thiếu thì bên đó không mang, đầu vào giữ y như cũ).
 */
export function summitWithPets(input: BattleInput, left: number, right: number, petOf: (seed: number) => PetInput | undefined): BattleInput {
  const pl = petOf(left);
  const pr = petOf(right);
  if (!pl && !pr) return input;
  return { ...input, left: { ...input.left, ...(pl ? { pet: pl } : {}) }, right: { ...input.right, ...(pr ? { pet: pr } : {}) } };
}

export interface SummitMatchReplay {
  match: SummitMatch;
  /** Mỗi trận của cặp (chung kết nhiều trận): đầu vào sim đầy đủ (kể cả left.pet, right.pet), chạy lại ra đúng kết quả. */
  games: Array<{ input: BattleInput; winner: number }>;
}

export interface SummitPrediction {
  matchId: string;
  pick: number;
  amount: number;
  at: number;
  /** null là trận chưa đánh; true đúng, false sai. */
  correct: boolean | null;
  payout: number;
}
