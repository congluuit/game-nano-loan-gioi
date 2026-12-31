// Tiếng Đấu trường. Màn VS (components/ArenaVersus.tsx), màn Đấu trường (screens/Arena.tsx), khung
// kết quả và hiệu ứng lên hạng (components/RankUpFx.tsx) gọi các hàm này. Âm sinh bằng code (recipes.ts, nhóm ar_*): tông ấm,
// nhạc cụ cổ (trống cái, chiêng, phách, kèn bầu, đàn tranh), không còi điện tử. pointsPlan, rankPlan, rankHitAt là phần thuần
// (test và trang thử dùng).
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';

const semis = (n: number) => Math.pow(2, n / 12);

/** Một tiếng trong chuỗi Đấu trường: như SfxStep, thêm độ to (phát bằng playBoss). */
export type ArenaStep = BossStep;

/** Trong ar_versus, dấu son VS đóng xuống ở giây này (màn VS muốn khớp hình thì đóng dấu lúc này kể từ khi gọi versus). */
export const VERSUS_STAMP_AT = 0.85;

/**
 * Điểm sau trận. delta dương: đàn tranh rải lên, cao thêm 2 nửa cung từ 35 điểm và 4 nửa cung từ 50 điểm, to dần theo delta
 * (0,8 tới 1,2 ở 60 điểm), từ 50 điểm chồng thêm chiêng nhỏ và chuông. delta âm hoặc 0 (hay hỏng): đàn tranh rải xuống, trầm
 * thêm theo độ lớn (tối đa 3 nửa cung), không đổi điểm thì nhỏ nhất.
 */
export function pointsPlan(delta: number): ArenaStep[] {
  const d = Number.isFinite(delta) ? delta : 0;
  if (d > 0) {
    const step = d >= 50 ? 4 : d >= 35 ? 2 : 0;
    const out: ArenaStep[] = [{ id: 'ar_pt_up', rate: semis(step), at: 0, gain: 0.8 + 0.4 * Math.min(1, d / 60) }];
    if (d >= 50) out.push({ id: 'ar_pt_big', rate: 1, at: 0.22 });
    return out;
  }
  const m = -d;
  return [{ id: 'ar_pt_down', rate: semis(-Math.min(3, m / 8)), at: 0, gain: 0.6 + 0.4 * Math.min(1, m / 20) }];
}

/** Số hạng của arenaData.ranks (Đồng, Bạc, Vàng, Bạch Kim, Kim Cương, Thiên Thư); chỉ số lớn hơn giữ như hạng cao nhất. */
export const RANK_COUNT = 6;
/** Cao độ tiếng lên hạng theo chỉ số hạng (nửa cung). Hạng 0 chỉ gặp khi tụt rồi lên lại, để trầm. */
const RANK_STEPS = [-2, 0, 2, 3, 5, 7];
/** Từ hạng này có trống dồn trước tiếng chính. */
export const RANK_ROLL_FROM = 2;
/** Từ hạng này có chiêng lớn đánh cùng tiếng chính. */
export const RANK_GONG_FROM = 4;
/** Độ dài trống dồn ar_rank_roll tới lúc nện (giây). */
export const RANK_ROLL_LEN = 0.55;

const rankIndex = (rank: number) => Math.min(RANK_COUNT - 1, Math.max(0, Math.floor(rank) || 0));

/** Giây tiếng nện chính của lên hạng kể từ lúc gọi rankUp (hiệu ứng muốn khớp hình thì đóng dấu huy hiệu lúc này). */
export function rankHitAt(rank: number): number {
  return rankIndex(rank) >= RANK_ROLL_FROM ? RANK_ROLL_LEN : 0;
}

/**
 * Lên hạng mới (chỉ số rank). Cao dần và hoành tráng dần theo hạng: tiếng chính ar_rank cao thêm theo RANK_STEPS và to dần;
 * từ Vàng có trống dồn trước; từ Kim Cương thêm chiêng lớn; Thiên Thư chiêng trầm hơn và thêm lớp chuông lấp lánh.
 */
export function rankPlan(rank: number): ArenaStep[] {
  const i = rankIndex(rank);
  const hit = rankHitAt(i);
  const out: ArenaStep[] = [];
  if (i >= RANK_ROLL_FROM) out.push({ id: 'ar_rank_roll', rate: 1, at: 0, gain: 0.8 + 0.1 * (i - RANK_ROLL_FROM) });
  out.push({ id: 'ar_rank', rate: semis(RANK_STEPS[i]!), at: hit, gain: Math.min(1.2, 0.85 + 0.07 * i) });
  if (i >= RANK_GONG_FROM) out.push({ id: 'ar_rank_gong', rate: i >= RANK_COUNT - 1 ? semis(-2) : 1, at: hit });
  if (i >= RANK_COUNT - 1) out.push({ id: 'ar_pt_big', rate: semis(7), at: hit + 0.55 });
  return out;
}

/** Hạ nhạc khi lên hạng (dB, giây): hạng càng cao càng sâu, càng lâu. */
export function rankDuck(rank: number): [number, number] {
  const i = rankIndex(rank);
  return [-4 - i, 1.4 + 0.25 * i + rankHitAt(i)];
}

export const arenaSfx = {
  /** Bấm Khiêu chiến ở thẻ đối thủ: phách đôi, trống, kèn bầu hất. Nút nên đặt data-sfx="none". */
  enter(): void {
    audio.play('ar_enter');
  },
  /** Màn VS: hai dải giấy trượt vào kèm trống, dấu VS đóng xuống ở VERSUS_STAMP_AT. Hạ nhạc 5 dB trong 1,6 giây. */
  versus(): void {
    audio.play('ar_versus');
    audio.duckMusic(-5, 1.6);
  },
  /** Làm mới ba đối thủ: lật giấy. Nút nên đặt data-sfx="none". */
  refresh(): void {
    audio.play('ar_refresh');
  },
  /** Màn kết quả: điểm cộng (delta dương) đi lên, trừ (delta âm hoặc 0) đi xuống, độ lớn theo delta (pointsPlan). */
  points(delta: number): void {
    playBoss(pointsPlan(delta));
  },
  /** Lên hạng; rank là chỉ số hạng mới (arenaData.ranks). Cao và hoành tráng dần theo hạng (rankPlan). */
  rankUp(rank: number): void {
    playBoss(rankPlan(rank));
    const [db, sec] = rankDuck(rank);
    audio.duckMusic(db, sec);
  },
  /** Mở thư thưởng mùa (màn Đấu trường báo mùa mới): bóc dấu, mở giấy, phách, chiêng nhỏ, đàn tranh. Hạ nhạc 4 dB 1,2 giây. */
  season(): void {
    audio.play('ar_season');
    audio.duckMusic(-4, 1.2);
  }
};
