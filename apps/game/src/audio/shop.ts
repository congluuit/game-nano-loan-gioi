// Tiếng màn Cửa hàng và Phó bản. Shop.tsx, ShopSlot.tsx, Dungeons.tsx gọi các hàm này.
// Âm sinh bằng code như mọi âm khác (recipes.ts, nhóm shop_*, dg_*). buyPlan, sweepPlan là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import type { SoundId } from './sounds';

/** Một tiếng trong chuỗi: at là giây kể từ lúc gọi. */
export interface SfxStep { id: SoundId; rate: number; at: number }

const semis = (n: number) => Math.pow(2, n / 12);

/** Cao độ nhịp càn quét theo thứ tự lượt: ngũ cung Rê đi lên như thẻ bay ở Chiêu Mộ. */
const SWEEP_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
/** Càn quét nhiều hơn chừng này lượt vẫn chỉ kêu chừng này nhịp (dồn sát hơn), không dài, không ồn hơn. */
export const SWEEP_MAX_TICKS = SWEEP_STEPS.length;
/** Khoảng cách giữa hai nhịp (giây). Nhịp dài 0,16 giây nên cùng lúc chỉ chồng tối đa 3 nhịp. */
const SWEEP_GAP = 0.07;

/** Chuỗi tiếng khi mua xong: tiền (nhiều lượt thì đổ cả túi, trầm hơn khi từ 10 lượt), cộng lớp lấp lánh theo bậc hiếm. */
export function buyPlan(count = 1, rarity = 1): SfxStep[] {
  const n = Math.max(1, Math.floor(count) || 1);
  const out: SfxStep[] = [n >= 2 ? { id: 'shop_buy_many', rate: n >= 10 ? semis(-2) : 1, at: 0 } : { id: 'shop_buy', rate: 1, at: 0 }];
  const r = Math.floor(rarity);
  if (r >= 5) out.push({ id: 'shop_shine_gold', rate: 1, at: 0.05 });
  else if (r >= 3) out.push({ id: 'shop_shine', rate: r === 4 ? semis(4) : 1, at: 0.05 });
  return out;
}

/**
 * Chuỗi tiếng càn quét count lượt: mỗi lượt một nhịp ngắn đi lên (tối đa SWEEP_MAX_TICKS nhịp), rồi tiếng xong.
 * tick, end: âm nhịp và âm xong (Tinh Anh dùng el_sweep, el_sweep_end; hai âm nhịp đều dài 0,16 giây).
 */
export function sweepPlan(count = 1, tick: SoundId = 'dg_sweep', end: SoundId = 'dg_sweep_end'): SfxStep[] {
  const n = Math.min(SWEEP_MAX_TICKS, Math.max(1, Math.floor(count) || 1));
  const out: SfxStep[] = [];
  for (let i = 0; i < n; i++) out.push({ id: tick, rate: semis(SWEEP_STEPS[i]!), at: i * SWEEP_GAP });
  out.push({ id: end, rate: 1, at: (n - 1) * SWEEP_GAP + 0.12 });
  return out;
}

/**
 * Phát chuỗi bằng hẹn giờ thật, không dùng PlayOpts.delay: engine đếm cả âm đã hẹn mà chưa kêu vào số bản cùng lúc,
 * hẹn trước 10 nhịp cùng id thì nhịp sau cắt nhịp trước khi nó kịp kêu. Trả hàm hủy các tiếng chưa kêu.
 */
export function playPlan(plan: SfxStep[]): () => void {
  const timers: ReturnType<typeof setTimeout>[] = [];
  for (const s of plan) {
    if (s.at <= 0) audio.play(s.id, { rate: s.rate });
    else timers.push(setTimeout(() => audio.play(s.id, { rate: s.rate }), s.at * 1000));
  }
  return () => { for (const t of timers) clearTimeout(t); };
}

export const shopSfx = {
  /** Mua xong một món (count lượt). rarity 1 đến 5 theo bậc hiếm của vật phẩm (items.json), trang bị tính 4. */
  buy(count = 1, rarity = 1) {
    playPlan(buyPlan(count, rarity));
    if (rarity >= 5) audio.duckMusic(-4, 0.8);
  },
  /** Không đủ tiền hoặc hết lượt. */
  deny() {
    audio.play('shop_deny');
  },
  /** Làm mới hàng (tay hoặc tới kỳ mới khi đang mở màn). */
  refresh() {
    audio.play('shop_refresh');
  },
  /** Đổi tab cửa hàng. Nút tab nên đặt data-sfx="none" để không kêu chồng tiếng bấm chung. */
  tab() {
    audio.play('shop_tab');
  }
};

export const dungeonSfx = {
  /** Càn quét xong count lượt. Gọi một lần cho cả lô, không gọi mỗi lượt. */
  sweep(count = 1) {
    playPlan(sweepPlan(count));
  },
  /** Mua thêm vé. */
  ticket() {
    audio.play('dg_ticket');
  },
  /** Bấm Đánh, vào trận phó bản. */
  enter() {
    audio.play('dg_enter');
  }
};
