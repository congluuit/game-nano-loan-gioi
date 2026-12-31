// Tiếng Giữ Cổng Thiên Thư. Trận Cổng (battle/BattleView.ts phần defense, components/WaveHud.tsx)
// và màn Giữ Cổng (screens/Gate.tsx) gọi các hàm này. Âm sinh bằng code (recipes.ts, nhóm gt_*): tông ấm, nhạc cụ cổ
// (trống cái, chiêng, tù và, mõ), không còi điện tử. hornPlan, GateHitLimiter là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playPlan } from './shop';
import type { SfxStep } from './shop';

const semis = (n: number) => Math.pow(2, n / 12);

/** Số sóng một lượt Giữ Cổng; sóng cuối là boss Chốt Rút, có thêm chiêng. */
export const GATE_WAVES = 10;

/** Trong gt_horn_boss, tiếng tù và thứ hai bắt đầu ở giây này (chiêng sóng cuối đánh trùng lúc đó). */
export const BOSS_HORN2_AT = 1.75;

/**
 * Chuỗi tiếng báo sóng thứ wave (từ 1). Sóng thường: một hồi tù và trầm, cao thêm một nửa cung sau mỗi hai sóng (tối đa
 * bốn nửa cung) cho căng dần. Sóng boss: trống dồn rồi tù và hai lần. Sóng cuối (từ GATE_WAVES): bản boss trầm hơn một cung
 * và thêm chiêng lớn đánh cùng tiếng tù và thứ hai.
 */
export function hornPlan(wave: number, boss = false): SfxStep[] {
  const w = Math.max(1, Math.floor(wave) || 1);
  if (!boss) return [{ id: 'gt_horn', rate: semis(Math.min(4, Math.floor((w - 1) / 2))), at: 0 }];
  if (w < GATE_WAVES) return [{ id: 'gt_horn_boss', rate: 1, at: 0 }];
  const rate = semis(-2);
  return [{ id: 'gt_horn_boss', rate, at: 0 }, { id: 'gt_gong', rate: 1, at: BOSS_HORN2_AT / rate }];
}

/** Hai tiếng Cổng trúng đòn cách nhau ít nhất chừng này giây (thật), gần hơn thì bỏ. */
export const GATE_HIT_GAP = 0.16;
/** Cao độ luân phiên (nửa cung) của tiếng Cổng trúng đòn, để chuỗi đòn dồn không nghe như một tiếng lặp. */
const HIT_STEPS = [0, -1.5, 1, -0.5, 2, -2];

/**
 * Giới hạn tiếng Cổng trúng đòn khi cả đàn quái (tới 18 đơn vị) cùng đánh: tối đa một tiếng mỗi GATE_HIT_GAP giây, cao độ
 * luân phiên theo HIT_STEPS, và càng dồn càng nhỏ (đếm cả đòn bị bỏ, tắt dần với hằng số 1 giây, nhỏ nhất 0,45).
 */
export class GateHitLimiter {
  private last = Number.NEGATIVE_INFINITY;
  private heat = 0;
  private at = 0;
  private k = 0;

  /** now tính bằng giây. Trả null nếu đòn này không kêu. frac là máu Cổng còn lại (0 đến 1): dưới 0,34 thì trầm hơn. */
  next(now: number, frac = 1): { rate: number; gain: number } | null {
    this.heat = this.heat * Math.exp(-Math.max(0, now - this.at)) + 1;
    this.at = now;
    if (now - this.last < GATE_HIT_GAP) return null;
    this.last = now;
    const step = HIT_STEPS[this.k++ % HIT_STEPS.length]!;
    const low = frac < 0.34 ? -1.5 : 0;
    const gain = Math.max(0.45, 1 / Math.sqrt(1 + 0.15 * Math.max(0, this.heat - 2)));
    return { rate: semis(step + low), gain };
  }

  reset() {
    this.last = Number.NEGATIVE_INFINITY;
    this.heat = 0;
    this.k = 0;
  }
}

const hits = new GateHitLimiter();
const nowSec = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

/** Cao độ tiếng chọn độ khó: Thường, Khó, Ác Mộng trầm dần. */
export const PICK_RATES = [1, semis(-3), semis(-7)] as const;

export const gateSfx = {
  /** Còi báo sóng thứ wave (từ 1) tới. boss true ở sóng boss (sóng 5, sóng 10); sóng 10 có thêm chiêng. */
  horn(wave: number, boss = false): void {
    playPlan(hornPlan(wave, boss));
    if (boss) audio.duckMusic(-6, wave >= GATE_WAVES ? 2.6 : 2);
  },
  /**
   * Cổng trúng đòn. Gọi được cho mỗi đòn: hàm tự giới hạn tần suất (GateHitLimiter). frac (không bắt buộc) là máu Cổng còn
   * lại 0 đến 1, Cổng sắp vỡ thì tiếng trầm hơn.
   */
  gateHit(frac?: number): void {
    const h = hits.next(nowSec(), frac);
    if (h) audio.play('gt_hit', { rate: h.rate, gain: h.gain });
  },
  /** Cổng đổi trạng thái hư hại (state 1: nứt, 2: sắp vỡ), tiếng gỗ kêu răng rắc. */
  crack(state = 1): void {
    audio.play('gt_crack', { rate: state >= 2 ? semis(-2) : 1 });
  },
  /** Cổng vỡ, thua trận: gỗ gãy, sách đổ, giấy bay. */
  gateBroken(): void {
    audio.play('gt_broken');
    audio.duckMusic(-10, 2.4);
    hits.reset();
  },
  /** Dọn xong một sóng: một nốt nhẹ. */
  waveClear(): void {
    audio.play('gt_clear');
  },
  /** Vào trận (nút Đánh ở màn Giữ Cổng). Nút nên đặt data-sfx="none". */
  enter(): void {
    hits.reset();
    audio.play('gt_enter');
  },
  /** Chọn độ khó ở màn Giữ Cổng: 0 Thường, 1 Khó, 2 Ác Mộng (càng khó càng trầm). Nút nên đặt data-sfx="none". */
  pick(difficulty: number): void {
    const i = Math.min(2, Math.max(0, Math.floor(difficulty) || 0));
    audio.play('gt_pick', { rate: PICK_RATES[i] });
  },
  /** Kỷ lục mới (màn kết quả hoặc màn Giữ Cổng khi điểm vượt kỷ lục cũ). */
  record(): void {
    audio.play('gt_record');
    audio.duckMusic(-4, 1);
  }
};
