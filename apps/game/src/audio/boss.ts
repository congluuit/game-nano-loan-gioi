// Tiếng Săn Boss. Trận boss (battle/BattleView.ts phần boss, components/BossHud.tsx) và màn
// Săn Boss (screens/Boss.tsx), màn kết quả gọi các hàm này. Âm sinh bằng code (recipes.ts, nhóm bs_*): tông ấm, nhạc cụ cổ
// (trống cái, chiêng, mõ, tù và, đàn tranh), không còi điện tử. appearPlan, phasePlan, milestonePlan, countdownPlan,
// SlamLimiter là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import type { SfxStep } from './shop';
import type { SoundId } from './sounds';

const semis = (n: number) => Math.pow(2, n / 12);

/** Một tiếng trong chuỗi của boss: như SfxStep, thêm độ to và biến thể (tiếng riêng của từng boss là một biến thể). */
export interface BossStep extends SfxStep { gain?: number; variant?: number }

/** Tiếng riêng của một boss: âm, biến thể, cao độ, và độ lệch (nửa cung) của trống xuất hiện. */
export interface BossVoice { id: SoundId; variant: number; rate: number; drum: number }

/** Tiếng riêng của 7 boss (bosses.json) và 3 boss Mùa 2. Boss lạ dùng DEFAULT_VOICE. */
export const BOSS_VOICE: Readonly<Record<string, BossVoice>> = {
  yeu_quai_giat_lag: { id: 'bs_roar', variant: 1, rate: semis(2), drum: 1 },
  thang_dem_nguoi: { id: 'bs_count', variant: 0, rate: 1, drum: 2 },
  dai_bang_tinh: { id: 'bs_cry', variant: 0, rate: 1, drum: 0 },
  chan_tinh: { id: 'bs_roar', variant: 2, rate: semis(-2), drum: -2 },
  ho_canh_duong_cuong: { id: 'bs_roar', variant: 0, rate: 1, drum: -1 },
  xe_keo_nguoc: { id: 'bs_creak', variant: 0, rate: 1, drum: 0 },
  chot_rut: { id: 'bs_creak', variant: 1, rate: 1, drum: -3 },
  // Boss Mùa 2, nếu đứng làm boss Săn Boss hay Boss Sự Kiện (Niên Thú Tết, Ông Già Tuyết Noel).
  ban_cap_nhat_2: { id: 's2_bcn2_notify', variant: 0, rate: 1, drum: 1 },
  nien_thu: { id: 's2_nien_roar', variant: 0, rate: 1, drum: -1 },
  ong_gia_tuyet_nhai: { id: 's2_ogtn_hoho', variant: 0, rate: 1, drum: 2 }
};
export const DEFAULT_VOICE: BossVoice = { id: 'bs_roar', variant: 0, rate: 1, drum: 0 };
export const bossVoice = (bossId?: string): BossVoice => (bossId && BOSS_VOICE[bossId]) || DEFAULT_VOICE;

/** Trong bs_appear, nện lớn và chiêng ở giây này; tiếng riêng của boss vào cùng lúc. */
export const APPEAR_VOICE_AT = 0.86;
/** Trong bs_rage, nện và chiêng đầu ở giây 0,66; tiếng riêng của boss chen vào ngay sau. */
export const RAGE_VOICE_AT = 0.72;

/** Boss xuất hiện: trống dồn rồi nện, chiêng (trống lệch cao độ theo boss), tiếng riêng của boss vào đúng lúc nện. */
export function appearPlan(bossId?: string): BossStep[] {
  const v = bossVoice(bossId);
  const rate = semis(v.drum);
  return [
    { id: 'bs_appear', rate, at: 0 },
    { id: v.id, variant: v.variant, rate: v.rate, at: APPEAR_VOICE_AT / rate }
  ];
}

/**
 * Boss sang pha phase (đếm từ 1, pha đổi đầu tiên là 2). Pha thường: chiêng và trống nặng, trầm thêm 2 nửa cung mỗi pha
 * (tối đa 4). Pha cuối (last): bs_rage (trống dồn gấp, chiêng đôi, tù và gắt) cộng tiếng riêng của boss trầm hơn một cung
 * và to hơn, nếu biết boss (appear đã gọi hoặc truyền bossId).
 */
export function phasePlan(phase: number, last: boolean, bossId?: string): BossStep[] {
  const p = Math.max(2, Math.floor(phase) || 2);
  if (!last) return [{ id: 'bs_phase', rate: semis(-Math.min(4, 2 * (p - 2))), at: 0 }];
  const v = bossVoice(bossId);
  return [
    { id: 'bs_rage', rate: 1, at: 0 },
    { id: v.id, variant: v.variant, rate: v.rate * semis(-2), at: RAGE_VOICE_AT, gain: 1.25 }
  ];
}

/** Cao độ mốc phần trăm (nửa cung): ngũ cung La đi lên theo 6 mốc của bosses.json, mốc thừa giữ cao nhất. */
const MILESTONE_STEPS = [0, 2, 4, 7, 9, 12];

/** Vượt mốc thứ index (đếm từ 0): khánh và đàn tranh, cao dần theo mốc; mốc từ 50% (index 3) to hơn một chút. */
export function milestonePlan(index: number): BossStep[] {
  const i = Math.min(MILESTONE_STEPS.length - 1, Math.max(0, Math.floor(index) || 0));
  return [{ id: 'bs_milestone', rate: semis(MILESTONE_STEPS[i]!), at: 0, gain: i >= 3 ? 1.2 : 1 }];
}

/** Khoảng giữa hai tiếng mõ gõ dồn trong một giây (giây). Đủ ngắn để vừa một giây trận ở tốc độ x3 (0,33 giây thật). */
export const TICK_GAP = 0.1;

/**
 * Mõ đếm khi còn secondsLeft giây (10 đến 1, ngoài khoảng thì im). Mõ gấp dần: 10 đến 7 một tiếng, 6 đến 4 hai tiếng,
 * 3 đến 1 ba tiếng dồn sát nhau (cách TICK_GAP); cao thêm 0,6 nửa cung mỗi giây; tiếng đầu mỗi giây nhấn mạnh hơn.
 */
export function countdownPlan(secondsLeft: number): BossStep[] {
  const s = Math.floor(secondsLeft);
  if (!Number.isFinite(s) || s < 1 || s > 10) return [];
  const n = s > 6 ? 1 : s > 3 ? 2 : 3;
  const rate = semis((10 - s) * 0.6);
  const out: BossStep[] = [];
  for (let k = 0; k < n; k++) out.push({ id: 'bs_tick', rate, at: k * TICK_GAP, gain: k === 0 ? (s <= 3 ? 1.3 : 1.1) : 0.8 });
  return out;
}

/** Hai tiếng đòn lớn cách nhau ít nhất chừng này giây (thật), gần hơn thì bỏ. */
export const SLAM_GAP = 0.6;
/** Cao độ luân phiên (nửa cung) của tiếng đòn lớn, để đòn liền nhau không nghe như một tiếng lặp. */
const SLAM_STEPS = [0, -1.5, 1, -0.5];

/**
 * Giới hạn tiếng đòn lớn của boss chạm đội ta (một tuyệt kỹ trúng cả 5 tướng gọi 5 lần): tối đa một tiếng mỗi SLAM_GAP
 * giây, cao độ luân phiên, đòn dồn liên tục thì nhỏ dần (bộ đếm tắt dần 2 giây, nhỏ nhất 0,6).
 */
export class SlamLimiter {
  private last = Number.NEGATIVE_INFINITY;
  private heat = 0;
  private at = 0;
  private k = 0;

  /** now tính bằng giây. Trả null nếu đòn này không kêu. */
  next(now: number): { rate: number; gain: number } | null {
    if (now - this.last < SLAM_GAP) return null;
    this.heat = this.heat * Math.exp(-Math.max(0, now - this.at) / 2) + 1;
    this.at = now;
    this.last = now;
    const step = SLAM_STEPS[this.k++ % SLAM_STEPS.length]!;
    return { rate: semis(step), gain: Math.max(0.6, 1 / Math.sqrt(1 + 0.25 * Math.max(0, this.heat - 1.5))) };
  }

  reset() {
    this.last = Number.NEGATIVE_INFINITY;
    this.heat = 0;
    this.k = 0;
  }
}

/**
 * Phát chuỗi như playPlan (shop.ts, hẹn giờ thật, không dùng PlayOpts.delay), thêm độ to và biến thể của từng tiếng.
 * Trả hàm hủy các tiếng chưa kêu.
 */
export function playBoss(plan: BossStep[]): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const fire = (s: BossStep) => audio.play(s.id, { rate: s.rate, gain: s.gain, variant: s.variant });
  for (const s of plan) {
    if (s.at <= 0) fire(s);
    else timers.push(setTimeout(() => fire(s), s.at * 1000));
  }
  return () => { for (const t of timers) clearTimeout(t); };
}

const slams = new SlamLimiter();
const nowSec = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
/** Boss của trận đang đánh (appear ghi lại), để phase(last) chen đúng tiếng riêng. */
let current: string | undefined;
/** Hủy các tiếng mõ còn hẹn của giây đếm trước (boss gục hay hết giờ giữa chừng thì không gõ tiếp). */
let stopTicks: () => void = () => {};

export const bossSfx = {
  /** Bấm Đánh ở màn Săn Boss, vào trận. Nút nên đặt data-sfx="none". */
  enter(): void {
    slams.reset();
    stopTicks();
    audio.play('bs_enter');
  },
  /** Boss xuất hiện đầu trận: trống dồn, chiêng, tiếng riêng theo boss (BOSS_VOICE). Hạ nhạc 6 dB trong 2,2 giây. */
  appear(bossId: string): void {
    current = bossId;
    slams.reset();
    playBoss(appearPlan(bossId));
    audio.duckMusic(-6, 2.2);
  },
  /** Boss sang pha phase (đếm từ 1 như sự kiện sim); pha cuối là nổi điên, có tiếng riêng của boss, hạ nhạc mạnh hơn. */
  phase(phase: number, last: boolean): void {
    playBoss(phasePlan(phase, last, current));
    audio.duckMusic(last ? -8 : -4, last ? 2.6 : 1.2);
  },
  /** Đòn lớn của boss (tuyệt kỹ) chạm đội ta. Gọi được cho mỗi đòn trúng: hàm tự giới hạn tần suất (SlamLimiter). */
  slam(): void {
    const s = slams.next(nowSec());
    if (s) audio.play('bs_slam', { rate: s.rate, gain: s.gain });
  },
  /** Số sát thương vượt một mốc phần trăm của ngày trong trận (đếm từ 0 theo bossData.milestones), cao dần theo mốc. */
  milestone(index: number): void {
    playBoss(milestonePlan(index));
  },
  /** Còn 10 giây, mỗi giây cuối một lần (secondsLeft 10 đến 1): mõ gấp dần và cao dần. */
  countdown(secondsLeft: number): void {
    stopTicks();
    stopTicks = playBoss(countdownPlan(secondsLeft));
  },
  /** Hết 60 giây mà boss còn đứng: chiêng, tù và thu quân. Hạ nhạc 6 dB trong 2 giây. */
  timeUp(): void {
    stopTicks();
    audio.play('bs_timeup');
    audio.duckMusic(-6, 2);
  },
  /** Boss gục: đổ sập, chiêng, trống thắng trận, tù và đi lên. Hạ nhạc 10 dB trong 2,8 giây. */
  kill(): void {
    stopTicks();
    slams.reset();
    audio.play('bs_kill');
    audio.duckMusic(-10, 2.8);
  },
  /** Kỷ lục mới ở màn kết quả. Hạ nhạc 4 dB trong 1 giây. */
  record(): void {
    audio.play('bs_record');
    audio.duckMusic(-4, 1);
  }
};
