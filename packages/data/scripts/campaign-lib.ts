// Đội mẫu ngày N theo đường cong và phép đo tỷ lệ thắng ải mốc. Dùng chung cho test/balance.test.ts
// (ngưỡng) và scripts/campaign.ts (in bảng, dò cấp địch khi chỉnh chapters.json).
// Hai bộ mẫu: NEWBIE_SAMPLES, NEWBIE_REFS là người chơi không nạp theo luồng người mới, chuẩn của đường
// cong chiến dịch (campaign-tune, balance.test). DAY_SAMPLES, CHAPTER_REFS là đội DEFAULT_LINEUP ba SSR sao cao, chuẩn cũ mà
// các bộ dò chế độ khác (Đấu trường, Săn Boss, phó bản, Tinh Anh, Tháp, Bảo Vật) vẫn dùng.
import { hashSeed, simulateBattle, teamPower } from '@nxt/sim';
import type { Bonus, Rarity, UnitInput } from '@nxt/sim';
import { content, DEFAULT_LINEUP, equipment, equipRarityById, MAX_STAGE, progression, stageDef, stageNumber } from '../src';
import type { EquipRarity } from '../src';

export interface DaySample {
  day: number;
  /** Ải mốc là ải boss chương này (ải 30). */
  chapter: number;
  level: number;
  /** Sao theo bậc; undefined là sao khởi điểm. */
  star: Partial<Record<Rarity, number>>;
  /** Bậc đã thức tỉnh (cần 5 sao). */
  awakened: Partial<Record<Rarity, boolean>>;
  /** Trang bị xấp xỉ: 4 món cùng bậc, phẩm, cường hóa, chỉ tính chỉ số chính (bỏ dòng phụ và hiệu ứng bộ). */
  gear?: { tier: number; rarity: EquipRarity; plus: number };
  /**
   * Đội riêng thay cho DEFAULT_LINEUP (mẫu người mới): sao, thức tỉnh từng tướng đè lên star, awakened theo bậc. Cấp mọi mẫu
   * kẹp ở trần sao (progression.levelCapByStar) như người chơi thật.
   */
  lineup?: { heroId: string; cell: number; star?: number; awakened?: boolean }[];
  /** Bonus ngoài chỉ số chính trang bị, cộng cho mọi tướng (dòng phụ, Thiên Thư Lục, Cộng Hưởng xấp xỉ theo bot). */
  extra?: Bonus[];
  note: string;
}

/**
 * Bảng Đội luôn là DEFAULT_LINEUP (Bát Giới, Lữ Bố, Gia Cát Lượng, Chu Du, Lưu Bị). Cột "tướng chính" của bảng
 * hiểu là ba SSR (Lữ Bố, Gia Cát Lượng, Chu Du); hai SR (Bát Giới, Lưu Bị) kém một mốc sao và chỉ thức tỉnh từ ngày 30.
 * Cột "lực chiến" của bảng chưa đổi thang nên không dùng; trang bị chỉ tính chỉ số chính (xem gear).
 */
export const DAY_SAMPLES: readonly DaySample[] = [
  { day: 1, chapter: 1, level: 12, star: {}, awakened: {}, note: 'cấp 12, sao khởi điểm (SSR 3, SR 2)' },
  { day: 3, chapter: 3, level: 30, star: { SSR: 4 }, awakened: {}, note: 'cấp 30, SSR 4 sao' },
  { day: 7, chapter: 5, level: 50, star: { SSR: 5, SR: 4 }, awakened: {}, gear: { tier: 3, rarity: 'rare', plus: 5 }, note: 'cấp 50, SSR 5 sao, SR 4 sao, đồ bậc 3 Hiếm +5' },
  { day: 14, chapter: 7, level: 70, star: { SSR: 5, SR: 5 }, awakened: { SSR: true }, gear: { tier: 4, rarity: 'rare', plus: 8 }, note: 'cấp 70, SSR 5 sao thức tỉnh, SR 5 sao, đồ bậc 4 Hiếm +8' },
  { day: 30, chapter: 10, level: 100, star: { SSR: 7, SR: 6 }, awakened: { SSR: true, SR: true }, gear: { tier: 5, rarity: 'epic', plus: 10 }, note: 'cấp 100, SSR 7 sao, SR 6 sao, thức tỉnh, đồ bậc 5 Sử Thi +10' }
];

/**
 * Đội tham chiếu cho mọi chương khi chỉnh đường cong (scripts/campaign-tune.ts): chương mốc dùng DAY_SAMPLES, chương xen giữa
 * dùng mẫu nội suy giữa hai mốc (cấp, sao, trang bị ở giữa). Không phải ngưỡng test, chỉ để đường cong không gãy giữa hai mốc.
 */
export const CHAPTER_REFS: readonly DaySample[] = [
  DAY_SAMPLES[0]!,
  { day: 2, chapter: 2, level: 21, star: {}, awakened: {}, note: 'nội suy' },
  DAY_SAMPLES[1]!,
  { day: 5, chapter: 4, level: 40, star: { SSR: 4, SR: 3 }, awakened: {}, gear: { tier: 2, rarity: 'rare', plus: 3 }, note: 'nội suy' },
  DAY_SAMPLES[2]!,
  { day: 10, chapter: 6, level: 60, star: { SSR: 5, SR: 4 }, awakened: { SSR: true }, gear: { tier: 3, rarity: 'rare', plus: 7 }, note: 'nội suy' },
  DAY_SAMPLES[3]!,
  { day: 19, chapter: 8, level: 80, star: { SSR: 6, SR: 5 }, awakened: { SSR: true }, gear: { tier: 4, rarity: 'epic', plus: 8 }, note: 'nội suy' },
  { day: 24, chapter: 9, level: 90, star: { SSR: 6, SR: 6 }, awakened: { SSR: true, SR: true }, gear: { tier: 5, rarity: 'rare', plus: 8 }, note: 'nội suy' },
  DAY_SAMPLES[4]!,
  // Mùa 2: theo đà ngày 30 tới mốc ngày 90 (cấp 160, 8 đến 9 sao, đồ bậc 7). Dùng cho refPower của
  // Săn Boss (bosses.json, boss-lib refPowerTable) ở ải 330 tới 450; các bộ dò chế độ khác vẫn chỉ đọc chương 1 tới 10.
  { day: 36, chapter: 11, level: 110, star: { SSR: 7, SR: 6 }, awakened: { SSR: true, SR: true }, gear: { tier: 6, rarity: 'rare', plus: 10 }, note: 'nội suy' },
  { day: 42, chapter: 12, level: 120, star: { SSR: 7, SR: 7 }, awakened: { SSR: true, SR: true }, gear: { tier: 6, rarity: 'epic', plus: 10 }, note: 'nội suy' },
  { day: 48, chapter: 13, level: 130, star: { SSR: 8, SR: 7 }, awakened: { SSR: true, SR: true }, gear: { tier: 6, rarity: 'epic', plus: 12 }, note: 'nội suy' },
  { day: 54, chapter: 14, level: 140, star: { SSR: 8, SR: 7 }, awakened: { SSR: true, SR: true }, gear: { tier: 7, rarity: 'rare', plus: 12 }, note: 'nội suy' },
  { day: 60, chapter: 15, level: 150, star: { SSR: 9, SR: 7 }, awakened: { SSR: true, SR: true }, gear: { tier: 7, rarity: 'epic', plus: 15 }, note: 'nội suy' }
];

/**
 * Đội người mới không nạp: Trư Bát Giới (SR đỡ đòn, khởi đầu), Võ Tòng (SR chiến binh, khởi đầu) rồi Trương Liêu
 * (SSR chiến binh, quà đăng nhập ngày 7, trước đó Quan Vũ) đứng ô 0, Lý Quỳ (SR chiến binh quay được sớm), Nhị Lang Thần (SSR pháp sư, lượt Thiên
 * Thư đầu), Lưu Bị (SR hồi máu). Số sao theo thứ tự đó. Đo bằng bot f2p seed 2, 3 (`pnpm simulate`): đội có 2 đến 3
 * SSR sao 3 đến 5, SR 2 đến 5 sao, tướng hồi máu ít sao nên kẹt trần cấp 60 đến 80; seed 1 may (14 SSR ngày 30) nên không lấy.
 */
function newbieLineup(bg: number, warrior: 'vo_tong' | 'truong_lieu', ws: number, lq: number, nlt: number, lb: number): DaySample['lineup'] {
  return [
    { heroId: 'tru_bat_gioi', cell: 1, star: bg },
    { heroId: warrior, cell: 0, star: ws },
    { heroId: 'ly_quy', cell: 2, star: lq },
    { heroId: 'nhi_lang_than', cell: 7, star: nlt },
    { heroId: 'luu_bi', cell: 6, star: lb }
  ];
}

/** Bonus ngoài trang bị xấp xỉ theo bot (trung bình mỗi tướng): dòng phụ trang bị, Thiên Thư Lục, duyên. */
const extra = (hp: number, atk: number, def: number, rageGain: number, spd: number): Bonus[] => [
  { stat: 'hp', value: hp }, { stat: 'atk', value: atk }, { stat: 'def', value: def }, { stat: 'rageGain', value: rageGain }, { stat: 'spd', value: spd }
];

/**
 * Đội tham chiếu từng chương cho đường cong chiến dịch (campaign-tune): người mới không nạp vừa qua hết chương. Ngày ở đây là ngày
 * người không nạp trung bình qua hết chương đó (mục tiêu: hết chương 5 khoảng ngày 7, chương 10 khoảng ngày 30).
 */
export const NEWBIE_REFS: readonly DaySample[] = [
  { day: 1, chapter: 1, level: 12, star: {}, awakened: {}, lineup: newbieLineup(2, 'vo_tong', 2, 2, 3, 2), gear: { tier: 1, rarity: 'uncommon', plus: 2 }, extra: extra(0.01, 0.01, 0.01, 0.05, 0), note: 'cấp 12, sao khởi điểm, đồ bậc 1' },
  { day: 2, chapter: 2, level: 17, star: {}, awakened: {}, lineup: newbieLineup(2, 'vo_tong', 2, 2, 3, 2), gear: { tier: 1, rarity: 'uncommon', plus: 3 }, extra: extra(0.02, 0.02, 0.01, 0.08, 0.01), note: 'nội suy' },
  { day: 3, chapter: 3, level: 25, star: {}, awakened: {}, lineup: newbieLineup(2, 'vo_tong', 2, 3, 3, 2), gear: { tier: 2, rarity: 'uncommon', plus: 3 }, extra: extra(0.03, 0.035, 0.02, 0.1, 0.02), note: 'cấp 25, SSR 3 sao, SR 2 đến 3 sao, đồ bậc 2 Tốt +3' },
  { day: 5, chapter: 4, level: 40, star: {}, awakened: {}, lineup: newbieLineup(3, 'vo_tong', 2, 3, 3, 2), gear: { tier: 2, rarity: 'rare', plus: 6 }, extra: extra(0.03, 0.05, 0.02, 0.12, 0.02), note: 'nội suy' },
  { day: 8, chapter: 5, level: 53, star: {}, awakened: {}, lineup: newbieLineup(3, 'truong_lieu', 3, 3, 3, 3), gear: { tier: 3, rarity: 'uncommon', plus: 10 }, extra: extra(0.04, 0.06, 0.03, 0.14, 0.03), note: 'cấp 53, Quan Vũ vào đội, SSR 3 sao, SR 3 sao, đồ bậc 3 Tốt +10' },
  { day: 11, chapter: 6, level: 63, star: {}, awakened: {}, lineup: newbieLineup(3, 'truong_lieu', 3, 3, 4, 3), gear: { tier: 3, rarity: 'rare', plus: 12 }, extra: extra(0.05, 0.07, 0.03, 0.15, 0.03), note: 'nội suy' },
  { day: 15, chapter: 7, level: 73, star: {}, awakened: {}, lineup: newbieLineup(4, 'truong_lieu', 3, 4, 4, 3), gear: { tier: 4, rarity: 'uncommon', plus: 12 }, extra: extra(0.06, 0.08, 0.04, 0.16, 0.03), note: 'cấp 73, SSR 3 đến 4 sao, SR 3 đến 4 sao, đồ bậc 4 Tốt +12' },
  { day: 20, chapter: 8, level: 84, star: {}, awakened: {}, lineup: newbieLineup(4, 'truong_lieu', 4, 4, 4, 3), gear: { tier: 4, rarity: 'rare', plus: 15 }, extra: extra(0.08, 0.1, 0.05, 0.18, 0.03), note: 'nội suy' },
  { day: 25, chapter: 9, level: 95, star: {}, awakened: {}, lineup: newbieLineup(5, 'truong_lieu', 4, 5, 4, 3), gear: { tier: 5, rarity: 'uncommon', plus: 15 }, extra: extra(0.09, 0.12, 0.06, 0.2, 0.04), note: 'nội suy' },
  { day: 31, chapter: 10, level: 106, star: {}, awakened: {}, lineup: newbieLineup(5, 'truong_lieu', 4, 5, 5, 4), gear: { tier: 5, rarity: 'epic', plus: 15 }, extra: extra(0.1, 0.13, 0.07, 0.22, 0.04), note: 'cấp 106 (Quan Vũ, Lưu Bị 4 sao kẹt 100), SSR 4 đến 5 sao, SR 4 đến 5 sao, đồ bậc 5 Sử Thi +15' },
  // Mùa 2: chương 11 đến 15, hết chương 15 khoảng ngày 56. Ước lượng theo đà ngày 31 và mốc ngày 90
  // (cấp 160, 8 đến 9 sao, đồ bậc 7), chưa đối chiếu bot (bot 56 ngày quá chậm để chạy).
  { day: 36, chapter: 11, level: 114, star: {}, awakened: {}, lineup: newbieLineup(5, 'truong_lieu', 5, 5, 5, 4), gear: { tier: 6, rarity: 'uncommon', plus: 10 }, extra: extra(0.11, 0.14, 0.08, 0.23, 0.045), note: 'nội suy' },
  { day: 41, chapter: 12, level: 119, star: {}, awakened: {}, lineup: newbieLineup(5, 'truong_lieu', 5, 6, 5, 5), gear: { tier: 6, rarity: 'uncommon', plus: 15 }, extra: extra(0.12, 0.15, 0.08, 0.24, 0.05), note: 'nội suy' },
  { day: 46, chapter: 13, level: 124, star: {}, awakened: {}, lineup: newbieLineup(6, 'truong_lieu', 5, 6, 5, 5), gear: { tier: 6, rarity: 'rare', plus: 15 }, extra: extra(0.13, 0.16, 0.09, 0.25, 0.05), note: 'nội suy' },
  { day: 51, chapter: 14, level: 130, star: {}, awakened: {}, lineup: newbieLineup(6, 'truong_lieu', 5, 6, 6, 5), gear: { tier: 6, rarity: 'epic', plus: 15 }, extra: extra(0.14, 0.17, 0.09, 0.26, 0.05), note: 'nội suy' },
  { day: 56, chapter: 15, level: 136, star: {}, awakened: {}, lineup: newbieLineup(6, 'truong_lieu', 6, 7, 6, 6), gear: { tier: 7, rarity: 'uncommon', plus: 15 }, extra: extra(0.15, 0.18, 0.1, 0.27, 0.06), note: 'cấp 136, SSR 6 sao, SR 6 đến 7 sao, đồ bậc 7 Tốt +15' }
];

/**
 * Ba kiểu đội người mới khác đội mẫu, lấy từ đội bot f2p seed 1, 2, 3, cùng cấp, đồ của mẫu; sao theo bậc (SSR,
 * SR là trung bình sao cùng bậc trong đội mẫu, R hơn SR một sao vì mảnh R dễ kiếm). Chương 8 đến 10 có vài ải khắc riêng từng
 * đội hình (một đội thua trắng, đội khác thắng chắc) nên dò theo một đội thì bonus bị kéo xuống sàn và quá dễ với đội khác;
 * đo trung bình bốn đội (refTeams, winRateAll) cho độ khó theo đội hình phổ biến chứ không theo một đội.
 * Trương Liêu là quà đăng nhập ngày 7 (trước là Quan Vũ), mẫu trước đó (đội mẫu còn Võ Tòng) dùng Võ Tòng thay.
 */
export const NEWBIE_VARIANTS: readonly { name: string; lineup: { heroId: string; cell: number }[] }[] = [
  { name: 'sát thủ, Gia Cát Lượng', lineup: [{ heroId: 'tru_bat_gioi', cell: 1 }, { heroId: 'thoi_thien', cell: 4 }, { heroId: 'luc_nhi_mi_hau', cell: 5 }, { heroId: 'luu_bi', cell: 6 }, { heroId: 'gia_cat_luong', cell: 7 }] },
  { name: 'Lỗ Trí Thâm đỡ đòn, Hoa Đà', lineup: [{ heroId: 'lo_tri_tham', cell: 1 }, { heroId: 'truong_lieu', cell: 0 }, { heroId: 'ly_quy', cell: 2 }, { heroId: 'nhi_lang_than', cell: 7 }, { heroId: 'hoa_da', cell: 6 }] },
  { name: 'ba chiến binh, không hồi máu', lineup: [{ heroId: 'tru_bat_gioi', cell: 1 }, { heroId: 'truong_lieu', cell: 0 }, { heroId: 'ly_quy', cell: 2 }, { heroId: 'tieu_su_mat_hang', cell: 4 }, { heroId: 'nhi_lang_than', cell: 7 }] }
];

/**
 * Sao theo bậc của mẫu: mẫu cũ là star (thiếu thì sao khởi điểm); mẫu người mới là trung bình sao cùng bậc trong đội mẫu, R hơn
 * SR một sao vì mảnh R dễ kiếm. Dùng cho tướng ngoài đội mẫu (NEWBIE_VARIANTS, đội phe của Tinh Anh).
 */
export function rarityStars(s: DaySample): Record<Rarity, number> {
  const p = progression;
  if (!s.lineup) return { SSR: s.star.SSR ?? p.starStart.SSR, SR: s.star.SR ?? p.starStart.SR, R: s.star.R ?? p.starStart.R } as Record<Rarity, number>;
  const starOf = (r: Rarity) => {
    const xs = s.lineup!.filter(u => content.heroes[u.heroId]!.rarity === r && u.star).map(u => u.star!);
    return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined;
  };
  const SSR = starOf('SSR') ?? p.starStart.SSR, SR = starOf('SR') ?? p.starStart.SR;
  return { SSR, SR, R: Math.min(p.starMax.R, SR + 1) } as Record<Rarity, number>;
}

/** Đội của mẫu, và với mẫu người mới (có lineup) thêm ba kiểu NEWBIE_VARIANTS cùng cấp, đồ. Phần tử 0 luôn là đội mẫu. */
export function refTeams(s: DaySample): UnitInput[][] {
  if (!s.lineup) return [sampleTeam(s)];
  const star = rarityStars(s);
  const early = s.lineup.some(u => u.heroId === 'vo_tong');
  return [sampleTeam(s), ...NEWBIE_VARIANTS.map(v => sampleTeam({
    ...s, star,
    lineup: v.lineup.map(u => ({ heroId: early && u.heroId === 'truong_lieu' ? 'vo_tong' : u.heroId, cell: u.cell }))
  }))];
}

/** Tỷ lệ thắng trung bình của các đội ở ải stage, mỗi đội ceil(seeds / số đội) hạt giống. */
export function winRateAll(teams: UnitInput[][], stage: number, seeds: number): number {
  const n = Math.ceil(seeds / teams.length);
  return teams.reduce((a, t) => a + winRate(t, stage, n), 0) / teams.length;
}

/** Mẫu hết chương 1, 3, 5, 7, 10 của NEWBIE_REFS (ngày 1, 3, 8, 15, 31): test balance.test.ts 'đội mẫu ngày N đánh ải mốc'. */
export const NEWBIE_SAMPLES: readonly DaySample[] = [1, 3, 5, 7, 10].map(c => NEWBIE_REFS[c - 1]!);

/** Chỉ số chính của 4 món (vũ khí công, giáp máu, mũ thủ, giày tốc) theo cùng công thức packages/core equipment/generate.ts. */
export function gearBonus(g: NonNullable<DaySample['gear']>): Bonus[] {
  const mult = Math.pow(equipment.mainGrowth, g.tier - 1) * equipRarityById[g.rarity].mainMult * (1 + equipment.enhance.rate * g.plus);
  return equipment.slots.map(s => ({ stat: s.main, value: Math.round((equipment.main[s.main] ?? 0) * mult * 1e4) / 1e4 }));
}

export function sampleTeam(s: DaySample): UnitInput[] {
  const all = [...(s.gear ? gearBonus(s.gear) : []), ...(s.extra ?? [])];
  const bonus = all.length ? all : undefined;
  const p = progression;
  const lineup: NonNullable<DaySample['lineup']> = s.lineup ?? DEFAULT_LINEUP.map(u => ({ heroId: u.heroId, cell: u.cell }));
  return lineup.map(u => {
    const rarity = content.heroes[u.heroId]!.rarity;
    const star = u.star ?? s.star[rarity];
    const cap = p.levelCapByStar[Math.min(star ?? p.starStart[rarity], p.levelCapByStar.length - 1)]!;
    const awakened = u.awakened ?? s.awakened[rarity];
    return {
      heroId: u.heroId, cell: u.cell, level: Math.min(s.level, cap), ...(star ? { star } : {}), ...(awakened ? { awakened: true } : {}),
      ...(bonus ? { bonus } : {})
    };
  });
}

export const milestoneStage = (s: DaySample) => stageNumber(s.chapter, 30);

/** Tỷ lệ thắng của team ở ải stage qua seeds hạt giống trận (đội địch cố định, chỉ đổi hạt giống). */
export function winRate(team: UnitInput[], stage: number, seeds: number): number {
  const s = stageDef(stage);
  let wins = 0;
  for (let i = 0; i < seeds; i++) {
    if (simulateBattle({ seed: hashSeed('mau', stage, i), left: { units: team }, right: s.team, ...(s.modifiers ? { modifiers: s.modifiers } : {}) }, content).winner === 0) wins++;
  }
  return wins / seeds;
}

/**
 * Tiến độ đánh tuần tự: ải cao nhất qua được khi đánh lần lượt từ ải 1, mỗi ải thử tối đa tries trận (đổi hạt giống),
 * dừng ở ải đầu tiên thua cả tries trận. Cho thấy đội mẫu dư hay thiếu bao nhiêu so với mốc của mình.
 */
export function progressStage(team: UnitInput[], tries = 3): number {
  for (let n = 1; n <= MAX_STAGE; n++) {
    const st = stageDef(n);
    let won = false;
    for (let i = 0; i < tries && !won; i++) {
      won = simulateBattle({ seed: hashSeed('tien_do', n, i), left: { units: team }, right: st.team, ...(st.modifiers ? { modifiers: st.modifiers } : {}) }, content).winner === 0;
    }
    if (!won) return n - 1;
  }
  return MAX_STAGE;
}

export interface DayRow { sample: DaySample; power: number; own: number; next?: number; progress: number; line: string }

/**
 * Bảng "đội mẫu ngày N đánh ải mốc": tỷ lệ thắng ải mốc của mình và ải mốc của mẫu kế tiếp (mặc định mẫu người mới, trung bình
 * bốn đội của refTeams). Lực chiến và đánh tuần tự là của đội mẫu.
 */
export function dayTable(seeds: number, withProgress = true, samples: readonly DaySample[] = NEWBIE_SAMPLES): DayRow[] {
  return samples.map((smp, i) => {
    const teams = refTeams(smp);
    const team = teams[0]!;
    const stage = milestoneStage(smp);
    const nextSmp = samples[i + 1];
    const s = stageDef(stage);
    const own = winRateAll(teams, stage, seeds);
    const next = nextSmp ? winRateAll(teams, milestoneStage(nextSmp), seeds) : undefined;
    const progress = withProgress ? progressStage(team) : 0;
    const power = teamPower(team, content);
    const line =
      `ngày ${smp.day} (${smp.note}): lực chiến ${power}; ải ${s.label} (địch cấp ${s.enemyLevel}, ${s.enemyStar} sao, lực ` +
      `${teamPower(s.team.units, content)}) thắng ${Math.round(own * 100)}%` +
      (next === undefined ? '' : `; ải mốc sau ${stageDef(milestoneStage(nextSmp!)).label} thắng ${Math.round(next * 100)}%`) +
      (withProgress ? `; đánh tuần tự (3 lần thử mỗi ải) qua tới ${progress ? stageDef(progress).label : 'chưa qua ải nào'}` : '');
    return { sample: smp, power, own, next, progress, line };
  });
}
