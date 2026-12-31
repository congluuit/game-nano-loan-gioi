// Tiếng màn Chiêu Mộ (thêm nhịp rửa ảnh và lộ tướng). SummonReveal, CardReveal và Summon.tsx gọi các hàm này; âm sinh bằng code như mọi âm khác.
import type { Rarity } from '@nxt/sim';
import { audio } from './engine';
import type { SoundId } from './sounds';

/** Cao độ thẻ bay theo thứ tự: ngũ cung Rê đi lên (nửa cung), thẻ thứ 11 trở đi giữ nốt cao nhất. */
const FLY_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
const FLIP: Record<Rarity, SoundId> = { R: 'g_flip_r', SR: 'g_flip_sr', SSR: 'g_flip_ssr', UR: 'g_flip_ur' };

export const gachaSfx = {
  /** Thẻ bay vào chỗ (gọi mỗi thẻ, i là thứ tự để lệch cao độ). */
  fly(i: number) {
    const step = FLY_STEPS[Math.max(0, Math.min(FLY_STEPS.length - 1, Math.floor(i)))]!;
    audio.play('g_fly', { rate: Math.pow(2, step / 12) });
  },
  /** Lật một thẻ. Thẻ SSR gọi cùng lúc với ssr() được (tiếng lật SSR mỏng, chồng lên tiếng nổ). */
  flip(rarity: Rarity) {
    audio.play(FLIP[rarity] ?? 'g_flip_r');
  },
  /** Tùy chọn: lúc thẻ SSR bắt đầu lấy đà (rung, quầng sáng), khoảng 0,4 giây trước khi lật. Tiếng gồng dâng lên. */
  charge() {
    audio.play('g_ssr_charge');
  },
  /** Lúc SSR lộ ra trước cut-in: nổ lớn, hạ nhạc cho cut-in và câu thoại. */
  ssr() {
    audio.play('g_ssr');
    audio.duckMusic(-9, 1.6);
  },
  /** Bấm nút quay 1 hoặc 10 lượt. Nút này nên đặt data-sfx="none" để không kêu chồng tiếng bấm chung. */
  pull(count: 1 | 10) {
    audio.play(count === 10 ? 'g_pull10' : 'g_pull1');
  },
  /** Đóng màn lật thẻ. */
  done() {
    audio.play('g_done');
  },

  // SummonReveal: ghép từ âm có sẵn, chưa thêm công thức mới.
  /** Thẻ hiện thành tờ giấy trắng (i là thứ tự hiện): tiếng thẻ bay, nhỏ và cao dần. */
  paper(i: number) {
    const step = FLY_STEPS[Math.max(0, Math.min(FLY_STEPS.length - 1, Math.floor(i)))]!;
    audio.play('g_fly', { rate: Math.pow(2, step / 12), gain: 0.6 });
  },
  /** Một thẻ thường rửa xong (sang màu). */
  develop(rarity: Rarity) {
    audio.play(rarity === 'SR' ? 'g_flip_sr' : 'g_flip_r', { gain: 0.7 });
  },
  /** Thẻ hiếm cháy lên thành thẻ úp, chờ chạm. */
  seal() {
    audio.play('g_ssr_charge');
  },
  /** Chạm thẻ cháy: nét mực bung, cắt sang lộ tướng. UR: tiếng lật riêng g_flip_ur (lửa, chiêng đồng) thay g_flip_ssr. */
  burst(rarity: Rarity = 'SSR') {
    audio.play(rarity === 'UR' ? 'g_flip_ur' : 'g_flip_ssr');
    audio.play('g_ssr');
    audio.duckMusic(rarity === 'UR' ? -11 : -9, rarity === 'UR' ? 2.6 : 2.2);
  },
  /** Thẻ cháy UR bắt đầu đốt (SealBack gọi): tiếng lật UR riêng chồng lên g_ssr của burst(). */
  urBurst() {
    audio.play('g_flip_ur');
  },
  /** Lửa bùng và tờ thẻ cháy rụi (ux-ssrfx), gọi cùng burst() khi có chuyển động. */
  ignite() {
    audio.play('cast_fire', { rate: 0.85, gain: 0.8 });
  },
  /** Sóng mây mực quét lên. */
  wave() {
    audio.play('wind_gust', { rate: 0.8 });
  },
  /** Chữ bậc thư pháp dập vào. */
  stamp() {
    audio.play('pz_solved');
  },
  /** Icon chiêu bật ra (k là thứ tự, cao dần). */
  icon(k: number) {
    audio.play('shot_star', { rate: Math.pow(2, (FLY_STEPS[Math.min(k * 2, FLY_STEPS.length - 1)]! + 7) / 12), gain: 0.7 });
  },
  /** Tên tướng hiện. */
  name() {
    audio.play('cutin_banner');
  }
};
