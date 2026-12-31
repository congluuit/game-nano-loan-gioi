// Tiếng sự kiện, Pass Mùa, nạp. Màn sự kiện, Pass Mùa, cửa hàng nạp và quyền lợi gọi các hàm
// này: eventSfx.claim khi nhận mốc hay ô đăng nhập, eventSfx.buy khi đổi ở cửa hàng sự kiện; passSfx.claim khi nhận ô pass
// (count là số ô), passSfx.level khi lên cấp pass; topupSfx.buy khi mua gói xong, topupSfx.vipUp khi lên cấp VIP,
// topupSfx.daily khi nhận kim cương Thẻ Tháng hay mốc Quỹ. Âm sinh bằng code (recipes.ts, nhóm ev_*): tông ấm, nhạc cụ cổ
// (mõ, phách, đàn tranh, chiêng nhỏ, khánh) cùng đồng xu, không còi điện tử. EVENT_PLANS, passClaimPlan, vipPlan và các
// hàm hạ nhạc là phần thuần (test và trang thử dùng).
import { audio } from './engine';
import { playBoss } from './boss';
import type { BossStep } from './boss';

const semis = (n: number) => Math.pow(2, n / 12);
const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.floor(v) || lo));

/** Một tiếng trong chuỗi: như SfxStep, thêm độ to (phát bằng playBoss). */
export type EvStep = BossStep;
export type EventCue = 'claim' | 'buy' | 'passLevel' | 'topup' | 'daily';

/** Tiếng một lần, không đổi theo số. */
export const EVENT_PLANS: Readonly<Record<EventCue, readonly EvStep[]>> = {
  claim: [{ id: 'ev_claim', rate: 1, at: 0 }],
  buy: [{ id: 'ev_buy', rate: 1, at: 0 }],
  passLevel: [{ id: 'ev_pass_level', rate: 1, at: 0 }],
  topup: [{ id: 'ev_topup', rate: 1, at: 0 }],
  daily: [{ id: 'ev_daily', rate: 1, at: 0 }]
};

/** Hạ nhạc (dB, giây) theo tiếng; tiếng không có ở đây thì không hạ. */
export const EVENT_DUCK: Readonly<Partial<Record<EventCue, readonly [number, number]>>> = {
  passLevel: [-2, 0.8],
  topup: [-3, 1.2]
};

export const eventPlan = (cue: EventCue): EvStep[] => EVENT_PLANS[cue].map(s => ({ ...s }));

/** Trần số ô pass tính tiếng: nhận hết 30 ô cũng kêu như PASS_CLAIM_CAP ô. */
export const PASS_CLAIM_CAP = 8;
/** Từ số ô này thêm mõ và chuông nhỏ (ev_claim) cao một quãng bốn. */
export const PASS_BIG_FROM = 4;
/** Cao độ lớp dòng xu và đàn rải theo số ô từ 2 (nửa cung): ngũ cung Rê đi lên, ô thừa giữ nốt cuối. */
const PASS_STEPS = [0, 2, 4, 7, 9];

/**
 * Nhận count ô pass. 1 ô: phách và đàn tranh ev_pass. Từ 2 ô: chồng ev_pass_more (dòng xu, đàn rải) cao dần theo PASS_STEPS;
 * từ PASS_BIG_FROM ô thêm ev_claim. To dần theo số ô, tới PASS_CLAIM_CAP thì giữ.
 */
export function passClaimPlan(count: number): EvStep[] {
  const n = clampInt(count, 1, PASS_CLAIM_CAP);
  const out: EvStep[] = [{ id: 'ev_pass', rate: 1, at: 0, gain: 0.9 + 0.03 * (n - 1) }];
  if (n >= 2) {
    const k = Math.min(n - 2, PASS_STEPS.length - 1);
    out.push({ id: 'ev_pass_more', rate: semis(PASS_STEPS[k]!), at: 0.1, gain: 0.8 + 0.05 * (n - 2) });
  }
  if (n >= PASS_BIG_FROM) out.push({ id: 'ev_claim', rate: semis(5), at: 0.3, gain: 0.75 + 0.05 * (n - PASS_BIG_FROM) });
  return out;
}

/** Cấp VIP cao nhất (vip.json, test soát khớp) và cấp bắt đầu có lớp ev_vip_big. */
export const VIP_MAX = 10;
export const VIP_BIG_FROM = 5;
/** Cao độ ev_vip theo cấp 1 đến 10 (nửa cung): ngũ cung Rê đi lên một quãng tám rồi giữ, cấp cao to và dày thêm thay vì chói. */
const VIP_STEPS = [0, 2, 4, 7, 9, 12, 12, 12, 12, 12];

/**
 * Lên VIP cấp level. ev_vip cao dần theo VIP_STEPS và to dần; từ VIP_BIG_FROM chồng ev_vip_big (trống mềm, chiêng nhỏ,
 * khánh) to dần; cấp VIP_MAX chiêng trầm hơn một cung. Cấp ngoài khoảng kẹp về 1 hoặc VIP_MAX.
 */
export function vipPlan(level: number): EvStep[] {
  const lv = clampInt(level, 1, VIP_MAX);
  const out: EvStep[] = [{ id: 'ev_vip', rate: semis(VIP_STEPS[lv - 1]!), at: 0, gain: 0.85 + 0.03 * (lv - 1) }];
  if (lv >= VIP_BIG_FROM) {
    out.push({ id: 'ev_vip_big', rate: lv === VIP_MAX ? semis(-2) : 1, at: 0.34, gain: 0.8 + 0.06 * (lv - VIP_BIG_FROM) });
  }
  return out;
}

/** Hạ nhạc khi lên VIP (dB, giây): cấp thấp không hạ. */
export function vipDuck(level: number): [number, number] | null {
  const lv = clampInt(level, 1, VIP_MAX);
  return lv >= VIP_BIG_FROM ? [-4, 1.4] : lv >= 3 ? [-2, 0.8] : null;
}

function play(plan: EvStep[], duck: readonly [number, number] | null | undefined): void {
  playBoss(plan);
  if (duck) audio.duckMusic(duck[0], duck[1]);
}
const cue = (c: EventCue) => play(eventPlan(c), EVENT_DUCK[c]);

export const eventSfx = {
  /** Nhận mốc sự kiện hay ô đăng nhập: mõ hai tiếng đi lên, chuông nhỏ. */
  claim(): void { cue('claim'); },
  /** Đổi ở cửa hàng sự kiện: đồng xu rơi lên quầy gỗ. */
  buy(): void { cue('buy'); }
};

export const passSfx = {
  /** Nhận count ô pass: dày và cao dần theo số ô (passClaimPlan), có trần. */
  claim(count = 1): void { play(passClaimPlan(count), null); },
  /** Lên cấp pass: phách đôi, đàn tranh Rê La Rê, chiêng nhỏ khẽ. Hạ nhạc 2 dB. */
  level(): void { cue('passLevel'); }
};

export const topupSfx = {
  /** Mua gói xong: mõ, chiêng nhỏ ấm, đàn tranh Rê La. Hạ nhạc 3 dB 1,2 giây. */
  buy(): void { cue('topup'); },
  /** Lên VIP level: cao và dày dần theo cấp (vipPlan, vipDuck). */
  vipUp(level: number): void { play(vipPlan(level), vipDuck(level)); },
  /** Nhận kim cương Thẻ Tháng hay mốc Quỹ: xu mỏng, khánh hai nốt. */
  daily(): void { cue('daily'); }
};
