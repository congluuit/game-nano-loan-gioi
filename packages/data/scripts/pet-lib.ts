// Bộ đo Linh Thú. Dùng chung cho scripts/pet.ts (in bảng) và test/pets-balance.test.ts (ngưỡng).
// Ba phép đo:
//   - Nguồn: người không nạp có bao nhiêu mảnh của con đang mang mỗi ngày (ấp miễn phí cộng nguồn đề xuất PET_F2P_SOURCES, kỳ
//     vọng chứ không quay ngẫu nhiên), từ đó ra sao Linh Thú theo ngày và ngày đủ 5 sao. Cấp Linh Thú ở mỗi mẫu là cấp tướng kẹp
//     trần sao (Linh Thực từ Ổ đủ cho mức đó, test kiểm).
//   - Phần giá trị trong trận: đội mẫu soi gương (bên kia rung chỉ số như artifact-lib), hai bên cùng mang Linh Thú ở mức của
//     mẫu. Giá trị Linh Thú = sát thương nó gây (petDealt) cộng hồi và khiên trong petImpact; chia cho sát thương cả đội cộng giá
//     trị Linh Thú. Mục tiêu 8 đến 12%.
//   - Lực chiến: petPower chia lực chiến đội cùng mẫu, mục tiêu 8 đến 12%.
// Kèm phép đo thắng thua: đội có Linh Thú đánh chính đội đó không Linh Thú (chỉ để in, không phải ngưỡng chính).
import { hashSeed, Rng, simulateBattle, teamPower } from '@nxt/sim';
import type { BattleLog, Bonus, PetInput, UnitInput } from '@nxt/sim';
import { content, petData, petLevelCap, petLevelCost, petPower } from '../src';
import { placeTeam, sideScore } from './balance-lib';
import { DAY_SAMPLES, gearBonus } from './campaign-lib';
import type { DaySample } from './campaign-lib';
import { JITTER, TEAMS } from './artifact-lib';

/**
 * Ngày người không nạp mở tính năng (ải 55). Bot 30 ngày (packages/core/test/bot/bot.ts) qua ải 55 ngày 1 ở mọi hồ sơ
 * và seed đo (trừ một lượt mid ngày 2), nên là ngày 1 (trước đó ước ngày 2 theo bảng ải cũ).
 */
export const PET_UNLOCK_DAY = 1;

/**
 * Nguồn mảnh cho người không nạp (đủ trong game) khớp với bot nuôi Linh Thú theo nguồn thật:
 *   - ấp miễn phí mỗi ngày (pets.json hatch.freePerDay), ra mảnh con ngẫu nhiên trong 5 con;
 *   - questEggsPerWeek Trứng Linh Thú, để dồn ấp 10 lấy thưởng tenBonusActive mảnh con đang mang. Mốc 500 nhiệm vụ tuần
 *     (quests.json) có 5 Trứng; bot chơi đều tay đạt mốc này mọi tuần khi còn ải để qua, sau ải 300 (ngày 22 tới 34) thì mỗi ngày
 *     tối đa 85 điểm nên hay hụt. Đo tới ngày 42 (6 seed, hai ngày bắt đầu): 20 tới 25 Trứng nhiệm vụ cộng 0 tới 3 Trứng Tuần Linh
 *     Thú (events.json), trung bình khoảng 4 mỗi tuần; cả 60 ngày chỉ khoảng 3 mỗi tuần;
 *   - shopShardsPerWeek mảnh chọn con ở Tiệm Đấu Trường (shops.json danh_vong món manh_linhthu, pet active: mảnh con đang
 *     mang, 5 mảnh mỗi lượt, 2 lượt mỗi tuần); bot mua đủ 2 lượt mọi tuần (60 mảnh tới ngày 42).
 */
export const PET_F2P_SOURCES = { questEggsPerWeek: 4, shopShardsPerWeek: 10 } as const;

/** Mảnh kỳ vọng mỗi ngày của con đang mang. */
export function f2pShardsPerDay(src: { questEggsPerWeek: number; shopShardsPerWeek: number } = PET_F2P_SOURCES): number {
  const h = petData.hatch;
  const perEgg = (h.shardsMin + h.shardsMax) / 2 / petData.order.length;
  const eggs = h.freePerDay + src.questEggsPerWeek / 7;
  const tenBonus = ((src.questEggsPerWeek / 7) / 10) * (h.tenBonusActive ?? 0);
  return eggs * perEgg + tenBonus + src.shopShardsPerWeek / 7;
}

/** Sao của con đầu (nhận miễn phí 1 sao lúc mở) ở ngày day theo nguồn kỳ vọng. */
export function f2pPetStar(day: number, perDay = f2pShardsPerDay()): number {
  let shards = Math.max(0, day - PET_UNLOCK_DAY) * perDay;
  let star = petData.starter.star;
  while (star < petData.maxStar && shards >= petData.starShards[star - 1]!) { shards -= petData.starShards[star - 1]!; star++; }
  return star;
}

/** Ngày con đầu đủ maxStar sao. */
export function f2pDayMaxStar(perDay = f2pShardsPerDay()): number {
  const need = petData.starShards.reduce((a, b) => a + b, 0);
  return PET_UNLOCK_DAY + Math.ceil(need / perDay);
}

/** Linh Thực cộng dồn để lên tới cấp level từ cấp 1. */
export function foodToLevel(level: number): number {
  let sum = 0;
  for (let lv = 2; lv <= level; lv++) sum += petLevelCost(lv).find(r => r.item === petData.levelCost.food)!.qty;
  return sum;
}

/** Vàng cộng dồn để lên tới cấp level từ cấp 1. */
export function goldToLevel(level: number): number {
  let sum = 0;
  for (let lv = 2; lv <= level; lv++) sum += petLevelCost(lv).find(r => r.item === 'vang')!.qty;
  return sum;
}

/** Linh Thực Ổ sinh được tới ngày day nếu nhận ít nhất mỗi capHours giờ một lần. */
export function nestFoodByDay(day: number): number {
  return Math.max(0, day - PET_UNLOCK_DAY) * 24 * petData.nest.perHour;
}

export type PetSample = DaySample & { petStar: number; petLevel: number };

/** Mẫu đo: ngày 14, 30 (DAY_SAMPLES) và ngày 42 (tuần 6, nội suy: cấp 115, đồ Sử Thi bậc 5 +12). */
export const PET_SAMPLES: readonly PetSample[] = [
  DAY_SAMPLES.find(s => s.day === 14)!,
  DAY_SAMPLES.find(s => s.day === 30)!,
  { day: 42, chapter: 12, level: 115, star: { SSR: 7, SR: 6 }, awakened: { SSR: true, SR: true }, gear: { tier: 5, rarity: 'epic', plus: 12 }, note: 'tuần 6, nội suy: cấp 115, SSR 7, SR 6' } as DaySample
].map(s => {
  const petStar = f2pPetStar(s.day);
  return { ...s, petStar, petLevel: Math.min(s.level, petLevelCap(petStar)) };
});

/** Đội đo: các đội SSR, UR, SR của artifact-lib (bỏ đội mẫu có cả đỡ đòn và hồi máu, soi gương hay hết giờ). */
export const PET_TEAMS: readonly string[] = ['ssr_a', 'ssr_b', 'ssr_d', 'ssr_g', 'ur_c', 'sr_a'];

/** Đội teamId ở mẫu s (sao, thức tỉnh, đồ). */
export function teamAt(s: DaySample, teamId: string): UnitInput[] {
  const gear = s.gear ? gearBonus(s.gear) : [];
  return placeTeam(TEAMS[teamId]!, content, { level: s.level }).map(u => {
    const r = content.heroes[u.heroId]!.rarity;
    const star = s.star[r] ?? (r === 'UR' ? s.star.SSR : undefined) ?? content.progression.starStart[r];
    const aw = s.awakened[r] ?? (r === 'UR' ? s.awakened.SSR : undefined);
    return { ...u, star, ...(aw ? { awakened: true } : {}), bonus: [...gear] };
  });
}

export function petAt(s: PetSample, petId: string): PetInput {
  return { petId, level: s.petLevel, star: s.petStar };
}

function jitter(key: string, i: number): Bonus[] {
  const rng = new Rng(hashSeed('pet_jitter', key, i));
  return (['hp', 'atk', 'def', 'spd'] as const).map(stat => ({ stat, value: rng.range(-JITTER, JITTER) }));
}

/**
 * Giá trị Linh Thú phe side trong log: sát thương, hồi (lượng hồi thật, sim đã kẹp máu tối đa), khiên. Khiên tính phần dùng
 * được: khiên Linh Thú cấp nhân tỷ lệ khiên phe đó đã đỡ (absorbed của mọi đòn vào phe đó chia tổng khiên mọi nguồn cấp cho phe
 * đó), vì khiên hết giờ không chặn gì.
 */
export function petValue(log: BattleLog, side: 0 | 1): { dmg: number; heal: number; shield: number; shieldRaw: number } {
  const mine = new Set(log.units.filter(u => u.side === side).map(u => u.uid));
  let heal = 0, shieldRaw = 0, granted = 0, absorbed = 0;
  for (const e of log.events) {
    if (!('hits' in e)) continue;
    const pet = e.t === 'petImpact' && e.side === side;
    for (const h of e.hits) {
      if (!mine.has(h.target)) continue;
      if (h.kind === 'shield') { granted += h.amount; if (pet) shieldRaw += h.amount; }
      else if (h.kind === 'damage') absorbed += h.absorbed ?? 0;
      else if (h.kind === 'heal' && pet) heal += h.amount;
    }
  }
  const use = granted > 0 ? Math.min(1, absorbed / granted) : 0;
  return { dmg: log.petDealt?.[side] ?? 0, heal, shield: shieldRaw * use, shieldRaw };
}

/** Sát thương cả đội phe side (mọi đơn vị của phe, kể cả đơn vị tạm). */
export function teamDealt(log: BattleLog, side: 0 | 1): number {
  const uids = new Set(log.units.filter(u => u.side === side).map(u => u.uid));
  let sum = 0;
  for (const [uid, v] of Object.entries(log.damageDealt)) if (uids.has(uid)) sum += v;
  return sum;
}

export interface PetShare {
  /** Phần giá trị Linh Thú trong tổng giá trị đội (trung bình theo trận). */
  share: number;
  /** Trung bình mỗi trận. */
  dmg: number;
  heal: number;
  shield: number;
  team: number;
  /** Số lần tung chiêu mỗi trận và thời lượng trận. */
  casts: number;
  duration: number;
}

/** Soi gương: hai bên cùng đội teamId, cùng Linh Thú ở mức của mẫu s; đo phía chưa rung chỉ số, đổi bên mỗi hạt giống. */
export function petShare(petId: string, s: PetSample, teamId: string, seeds = 8): PetShare {
  const mine = teamAt(s, teamId);
  const pet = petAt(s, petId);
  const acc = { share: 0, dmg: 0, heal: 0, shield: 0, team: 0, casts: 0, duration: 0 };
  let n = 0;
  for (let i = 0; i < seeds; i++) {
    const opp = mine.map(u => ({ ...u, bonus: [...(u.bonus ?? []), ...jitter(`${teamId}/${u.heroId}`, i)] }));
    for (const side of [0, 1] as const) {
      const seed = hashSeed('pet_share', petId, teamId, s.day, i, side);
      const a = { units: mine, pet }, b = { units: opp, pet };
      const log = simulateBattle({ seed, left: side === 0 ? a : b, right: side === 0 ? b : a }, content);
      const v = petValue(log, side);
      const team = teamDealt(log, side);
      const val = v.dmg + v.heal + v.shield;
      acc.share += val / Math.max(1, team + val);
      acc.dmg += v.dmg; acc.heal += v.heal; acc.shield += v.shield; acc.team += team;
      acc.casts += log.events.filter(e => e.t === 'petCast' && e.side === side).length;
      acc.duration += log.duration;
      n++;
    }
  }
  return { share: acc.share / n, dmg: acc.dmg / n, heal: acc.heal / n, shield: acc.shield / n, team: acc.team / n, casts: acc.casts / n, duration: acc.duration / n };
}

/** Đội có Linh Thú đánh chính đội đó không Linh Thú: điểm thắng trung bình (hết giờ so phần máu). */
export function petWin(petId: string, s: PetSample, teamId: string, seeds = 8): number {
  const mine = teamAt(s, teamId);
  const pet = petAt(s, petId);
  let score = 0, n = 0;
  for (let i = 0; i < seeds; i++) {
    const opp = mine.map(u => ({ ...u, bonus: [...(u.bonus ?? []), ...jitter(`${teamId}/${u.heroId}`, i)] }));
    for (const side of [0, 1] as const) {
      const seed = hashSeed('pet_win', petId, teamId, s.day, i, side);
      const a = { units: mine, pet }, b = { units: opp };
      const log = simulateBattle({ seed, left: side === 0 ? a : b, right: side === 0 ? b : a }, content);
      score += sideScore(log, side);
      n++;
    }
  }
  return score / n;
}

/** petPower chia lực chiến đội teamId ở mẫu s. */
export function powerShare(petId: string, s: PetSample, teamId: string): number {
  const p = petPower(petId, s.petLevel, s.petStar);
  return p / (teamPower(teamAt(s, teamId), content) + p);
}

export interface PetRow {
  pet: string;
  day: number;
  /** Trung bình qua PET_TEAMS. */
  share: number;
  min: number;
  max: number;
  power: number;
  casts: number;
  duration: number;
  win?: number;
}

export function petRow(petId: string, s: PetSample, seeds = 8, teams: readonly string[] = PET_TEAMS, withWin = false): PetRow {
  const rows = teams.map(t => petShare(petId, s, t, seeds));
  const shares = rows.map(r => r.share);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  return {
    pet: petId, day: s.day,
    share: avg(shares), min: Math.min(...shares), max: Math.max(...shares),
    power: avg(teams.map(t => powerShare(petId, s, t))),
    casts: avg(rows.map(r => r.casts)), duration: avg(rows.map(r => r.duration)),
    ...(withWin ? { win: avg(teams.map(t => petWin(petId, s, t, Math.max(2, seeds / 2)))) } : {})
  };
}

const pc = (v: number) => `${(v * 100).toFixed(1)}%`;

export function formatPetRows(rows: readonly PetRow[]): string {
  const head = 'Linh Thú            ngày  giá trị (thấp, cao)        lực chiến  lần tung  trận(s)  thắng khi có';
  const lines = rows.map(r => `${r.pet.padEnd(19)} ${String(r.day).padStart(4)}  ${pc(r.share).padStart(6)} (${pc(r.min)}, ${pc(r.max)})`.padEnd(46) +
    ` ${pc(r.power).padStart(9)} ${r.casts.toFixed(1).padStart(9)} ${r.duration.toFixed(1).padStart(8)}  ${r.win !== undefined ? pc(r.win) : ''}`);
  return [head, ...lines].join('\n');
}
