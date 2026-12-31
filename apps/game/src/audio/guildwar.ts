// Tiếng Bang chiến. Màn Bang chiến (screens/GuildWar.tsx, components/guildwar/**) gọi:
//   guildWarSfx.drum()       bấm đánh một ô (trước khi vào trận) hay lúc mở giai đoạn đánh: trống dồn, tù và
//   guildWarSfx.stars(n)     kết quả một lượt: n sao lấy được (1 tới 3), mỗi sao một tiếng cao dần, đủ 3 sao thêm chiêng
//   guildWarSfx.star(i)      một sao riêng lẻ thứ i (1 tới 3), dùng khi giao diện tự canh nhịp sao bay vào
//   guildWarSfx.win()        công bố thắng tuần
//   guildWarSfx.lose()       công bố thua tuần
// Nhạc nền: musicForScreen('guild_war') trả 'guildwar' ("Trống Thành", music.ts), App.tsx tự đổi khi vào màn.
// Âm sinh bằng code (recipes.ts, nhóm gw_*). starsPlan là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';

const semis = (n: number) => Math.pow(2, n / 12);

/** Khoảng cách giữa hai sao (giây). */
export const STAR_GAP = 0.24;
/** Cao độ sao thứ 1, 2, 3 (nửa cung): Mi, Sol, Si của Mi thứ ngũ cung, cao dần. */
export const STAR_STEPS = [0, 3, 7] as const;

/** Một sao thứ i (1 tới 3, ngoài khoảng thì kẹp lại). */
export function starPlan(i: number, at = 0): BossStep[] {
  const k = Math.max(1, Math.min(3, Math.floor(i) || 1));
  return [{ id: 'gw_star', rate: semis(STAR_STEPS[k - 1]!), at }];
}

/** n sao (0 tới 3) nối nhau từ giây delay; đủ 3 sao thì thêm gw_star_full ngay sau sao thứ ba. 0 sao thì im. */
export function starsPlan(n: number, delay = 0): BossStep[] {
  const k = Math.max(0, Math.min(3, Math.floor(n) || 0));
  const plan: BossStep[] = [];
  for (let i = 1; i <= k; i++) plan.push(...starPlan(i, delay + (i - 1) * STAR_GAP));
  if (k === 3) plan.push({ id: 'gw_star_full', rate: 1, at: delay + 2 * STAR_GAP + 0.08 });
  return plan;
}

export const guildWarSfx = {
  /** Trống ra trận. Hạ nhạc 4 dB 1,6 giây. */
  drum(): void {
    audio.duckMusic(-4, 1.6);
    audio.play('gw_drum');
  },
  /** Kết quả một lượt đánh: n sao lấy được. Trả hàm hủy các sao chưa kêu. */
  stars(n: number, delay = 0): () => void {
    if (n >= 3) audio.duckMusic(-3, 1.4);
    return playBoss(starsPlan(n, delay));
  },
  /** Một sao thứ i (1 tới 3). */
  star(i: number): () => void { return playBoss(starPlan(i)); },
  /** Thắng tuần. Hạ nhạc 8 dB 3,4 giây. */
  win(): void {
    audio.duckMusic(-8, 3.4);
    audio.play('gw_win');
  },
  /** Thua tuần. Hạ nhạc 8 dB 3,2 giây. */
  lose(): void {
    audio.duckMusic(-8, 3.2);
    audio.play('gw_lose');
  }
};
