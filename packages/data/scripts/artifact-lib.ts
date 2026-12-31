// Bộ đo Bảo Vật. Dùng chung cho scripts/artifact.ts (in bảng) và test/artifacts.test.ts (ngưỡng).
// Mọi phép đo đánh đội A (có Bảo Vật) với đội B (cùng tướng, cùng tiến trình, không Bảo Vật), mỗi seed hai bên trái phải, chỉ số
// mọi tướng bên B rung ±JITTER mỗi seed để kết quả không về 0% hay 100% chỉ vì chênh vài phần trăm (như balance-lib). Hai số:
//   - điểm: 1 thắng, 0 thua, hết giờ so phần máu (sideScore). Đội ngang nhau ra quanh 50%.
//   - chênh: phần máu còn lại trung bình của A trừ của B lúc hết trận (tướng chính, không tính đơn vị tạm), từ -1 tới 1. Liên tục
//     nên ít nhiễu hơn điểm, đội ngang nhau ra quanh 0. Cột "sao" là chênh chia chênh của mốc lên một sao: 1 là ngang một sao.
// Hai phép đo:
//   - Cả đội: mọi tướng mang Bảo Vật cấp lv. Mốc: mọi tướng thêm 1 sao, không Bảo Vật; kèm tỷ lệ lực chiến.
//   - Từng Bảo Vật: chỉ một tướng mang Bảo Vật cấp 10 trong đội của nó. Mốc: chỉ tướng đó thêm 1 sao.
// Tiến trình mẫu: ngày 30 (cấp 100, SSR 7 sao, SR 6 sao, thức tỉnh, đồ Sử Thi bậc 5 +10).
import { hashSeed, Rng, simulateBattle, teamPower } from '@nxt/sim';
import type { BattleLog, Bonus, UnitInput } from '@nxt/sim';
import { artifactData, artifactEffects, artifactOf, content, DEFAULT_LINEUP } from '../src';
import type { ArtifactDef } from '../src';
import { placeTeam, sideScore } from './balance-lib';
import { DAY_SAMPLES, gearBonus } from './campaign-lib';

export const JITTER = 0.05;
export const SEEDS = 16;

/**
 * Đội đo: đội mẫu mặc định, 7 đội phủ đủ 26 SSR, 3 đội phủ 10 UR, 2 đội SR để đo Bảo Vật chung theo vai. Mỗi đội tối đa một đỡ đòn hay một hồi
 * máu: đội có cả hai (như đội mẫu) đánh soi gương gần như luôn hết giờ còn đầy máu, chênh máu khi đó không đo được gì (đo
 * ). Tướng có trong nhiều đội thì đo từng món ở đội đầu tiên chứa nó.
 */
export const TEAMS: Readonly<Record<string, readonly string[]>> = {
  mau: DEFAULT_LINEUP.map(u => u.heroId),
  ssr_a: ['lu_bo', 'quan_vu', 'gia_cat_luong', 'chu_du', 'tao_thao'],
  ssr_b: ['son_tinh', 'na_tra', 'tao_thao', 'chu_du', 'khuong_tu_nha'],
  ssr_c: ['bang_chu_an_xin', 'lam_xung', 'ton_ngo_khong', 'nhi_lang_than', 'tam'],
  ssr_d: ['thanh_giong', 'thach_sanh', 'yen_thanh', 'lao_dien_nui_sau', 'ngo_dung'],
  ssr_e: ['truong_phi', 'kiem_khach_huong_noi', 'tu_ma_y', 'bach_cot_tinh', 'thuy_tinh'],
  ssr_f: ['lo_tri_tham', 'thach_sanh', 'ton_ngo_khong', 'lao_dien_nui_sau', 'khuong_tu_nha'],
  ssr_g: ['na_tra', 'lam_xung', 'yen_thanh', 'nhi_lang_than', 'ni_co_nga_mi'],
  // 2 SSR và 10 UR mới.
  ssr_h: ['truong_phi', 'lu_bo', 'ho_tam_nuong', 'lang_bam_giang_ho', 'chu_du'],
  // Đội UR có một đỡ đòn: đội toàn UR không đỡ đòn đánh soi gương quá dứt khoát (lên một sao đã thắng gần 100%).
  ur_a: ['son_tinh', 'truong_lieu', 'lu_tuan_nghia', 'luc_ton', 'dat_ky'],
  ur_b: ['lo_tri_tham', 'kiem_thanh_ve_huu', 'lac_long_quan', 'giao_chu_livestream', 'luc_nhi_mi_hau'],
  ur_c: ['truong_phi', 'doi_tong', 'au_co', 'lu_bo', 'chu_du'],
  // Mùa 2: 3 SSR mới; đội có Ông Táo không có hồi máu, đội có Hằng Nga không có đỡ đòn.
  ssr_i: ['ong_tao', 'than_cong_bao', 'lu_bo', 'chu_du', 'yen_thanh'],
  ssr_j: ['hang_nga', 'na_tra', 'tao_thao', 'lao_dien_nui_sau', 'khuong_tu_nha'],
  sr_a: ['vo_tong', 'trieu_van', 'hoa_vinh', 'hong_hai_nhi', 'luu_bi'],
  sr_b: ['ly_quy', 'tieu_luu_manh', 'tong_giang', 'dieu_thuyen', 'cong_ton_thang']
};

/** Tướng mang Bảo Vật chung theo vai khi đo từng món. */
export const ROLE_CARRIER: Readonly<Record<string, string>> = {
  tank: 'truong_phi', warrior: 'vo_tong', assassin: 'trieu_van', mage: 'hoa_vinh', healer: 'luu_bi', support: 'tong_giang',
  control: 'dieu_thuyen'
};

const sample = DAY_SAMPLES.find(s => s.day === 30)!;

/** Đội teamId ở tiến trình ngày 30; starUp cộng thêm sao cho mọi tướng (hoặc chỉ tướng only nếu ghi). */
export function baseTeam(teamId: string, starUp = 0, only?: string): UnitInput[] {
  const gear = sample.gear ? gearBonus(sample.gear) : [];
  return placeTeam(TEAMS[teamId]!, content, { level: sample.level }).map(u => {
    const r = content.heroes[u.heroId]!.rarity;
    const up = only === undefined || only === u.heroId ? starUp : 0;
    // UR không có cột riêng trong mẫu ngày 30: coi như nuôi ngang SSR.
    const star = (sample.star[r] ?? (r === 'UR' ? sample.star.SSR : undefined) ?? content.progression.starStart[r]) + up;
    return { ...u, star, ...((sample.awakened[r] ?? (r === 'UR' ? sample.awakened.SSR : undefined)) ? { awakened: true } : {}), bonus: [...gear] };
  });
}

/** Gắn Bảo Vật cấp lv cho tướng u (statsOnly: chỉ chỉ số, bỏ nội tại). */
export function withArtifact(u: UnitInput, lv: number, statsOnly = false, def: ArtifactDef | undefined = artifactOf(u.heroId)): UnitInput {
  if (!def || lv <= 0) return u;
  const fx = artifactEffects(def, lv);
  const passives = statsOnly ? [] : fx.passives;
  return { ...u, bonus: [...(u.bonus ?? []), ...fx.bonus], ...(passives.length ? { passives: [...(u.passives ?? []), ...passives] } : {}) };
}

function jitter(key: string, i: number): Bonus[] {
  const rng = new Rng(hashSeed('bv_jitter', key, i));
  return (['hp', 'atk', 'def', 'spd'] as const).map(stat => ({ stat, value: rng.range(-JITTER, JITTER) }));
}

/** Phần máu còn lại trung bình của tướng chính bên side. */
function hpFrac(log: BattleLog, side: 0 | 1): number {
  const us = log.units.filter(u => u.side === side && !u.spawn);
  return us.reduce((s, u) => s + Math.max(0, log.finalHp[u.uid] ?? 0) / u.maxHp, 0) / Math.max(1, us.length);
}

export interface Versus { score: number; margin: number }

/** Đội mine đánh đội base (rung chỉ số mỗi seed), seeds cặp trận hai bên. Hạt giống theo tag nên hai phép đo cùng tag ra cùng đối thủ. */
export function versus(tag: string, mine: UnitInput[], base: UnitInput[], seeds = SEEDS): Versus {
  let score = 0, margin = 0, games = 0;
  for (let i = 0; i < seeds; i++) {
    const opp = base.map(u => ({ ...u, bonus: [...(u.bonus ?? []), ...jitter(`${tag}/${u.heroId}`, i)] }));
    for (const side of [0, 1] as const) {
      const seed = hashSeed('bv', tag, i, side);
      const log: BattleLog = side === 0
        ? simulateBattle({ seed, left: { units: mine }, right: { units: opp } }, content)
        : simulateBattle({ seed, left: { units: opp }, right: { units: mine } }, content);
      score += sideScore(log, side);
      margin += hpFrac(log, side) - hpFrac(log, side === 0 ? 1 : 0);
      games++;
    }
  }
  return { score: score / games, margin: margin / games };
}

export const LEVELS = [1, 5, 10] as const;

export interface TeamRow {
  team: string;
  /** Lực chiến khi mọi tướng mang Bảo Vật cấp tối đa chia không Bảo Vật. */
  power: number;
  /** Cả đội mang Bảo Vật cấp lv (theo LEVELS). */
  art: Record<number, Versus>;
  /** Mốc: mọi tướng lên một sao, không Bảo Vật. */
  star: Versus;
  starPower: number;
}

export function teamRow(team: string, seeds = SEEDS, levels: readonly number[] = LEVELS): TeamRow {
  const base = baseTeam(team);
  const art: Record<number, Versus> = {};
  for (const lv of levels) art[lv] = versus(team, base.map(u => withArtifact(u, lv)), base, seeds);
  const p0 = teamPower(base, content);
  const up = baseTeam(team, 1);
  return {
    team, art,
    power: teamPower(base.map(u => withArtifact(u, artifactData.maxLevel)), content) / p0,
    star: versus(team, up, base, seeds),
    starPower: teamPower(up, content) / p0
  };
}

export interface ArtifactRow {
  id: string;
  hero: string;
  team: string;
  /** Chỉ tướng này mang Bảo Vật cấp tối đa. */
  full: Versus;
  /** Mốc: chỉ tướng này lên một sao. */
  star: Versus;
  /** Như full nhưng bỏ nội tại (chỉ chỉ số); chỉ đo khi được yêu cầu. */
  stats?: Versus;
}

/** Tướng mang Bảo Vật def và đội của nó khi đo từng món. */
export function carrierOf(def: ArtifactDef): { hero: string; team: string } {
  const hero = def.hero ?? ROLE_CARRIER[def.role!]!;
  const team = Object.keys(TEAMS).find(t => t !== 'mau' && TEAMS[t]!.includes(hero))!;
  return { hero, team };
}

export function artifactRow(def: ArtifactDef, seeds = SEEDS, withStats = false): ArtifactRow {
  const { hero, team } = carrierOf(def);
  const base = baseTeam(team);
  const lv = artifactData.maxLevel;
  const mine = (statsOnly: boolean) => base.map(u => (u.heroId === hero ? withArtifact(u, lv, statsOnly, def) : u));
  const tag = `${team}/${hero}`;
  return {
    id: def.id, hero, team,
    full: versus(tag, mine(false), base, seeds),
    star: versus(tag, baseTeam(team, 1, hero), base, seeds),
    ...(withStats ? { stats: versus(tag, mine(true), base, seeds) } : {})
  };
}

/** Bảo Vật bằng bao nhiêu sao theo chênh máu (mốc chênh quá nhỏ thì không chia). */
export function starEq(v: Versus, star: Versus): number {
  return star.margin > 0.02 ? v.margin / star.margin : NaN;
}

const pc = (v: number) => `${Math.round(v * 100)}%`;
const mg = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}`;
const eq = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '-');
const cell = (v: Versus) => `${pc(v.score)} ${mg(v.margin)}`.padStart(9);

export function formatTeams(rows: readonly TeamRow[]): string {
  const head = `đội      lực chiến ${LEVELS.map(l => `cấp ${l}`.padStart(9)).join(' ')}  sao | lên 1 sao (lực chiến)`;
  const lines = rows.map(r => {
    const top = r.art[LEVELS[LEVELS.length - 1]!]!;
    return `${r.team.padEnd(8)} ${`x${r.power.toFixed(3)}`.padStart(9)} ${LEVELS.map(l => cell(r.art[l]!)).join(' ')} ${eq(starEq(top, r.star)).padStart(5)}` +
      ` | ${cell(r.star)} (x${r.starPower.toFixed(3)})`;
  });
  return ['ô: điểm thắng, chênh máu (điểm phần trăm); sao: chênh cấp 10 chia chênh lên 1 sao', head, ...lines].join('\n');
}

export function formatArtifacts(rows: readonly ArtifactRow[]): string {
  const head = `Bảo Vật                    tướng mang             đội      cấp 10      1 sao   sao${rows.some(r => r.stats) ? '   chỉ số' : ''}`;
  const lines = [...rows].sort((a, b) => b.full.margin - a.full.margin).map(r =>
    `${r.id.padEnd(26)} ${r.hero.padEnd(22)} ${r.team.padEnd(6)} ${cell(r.full)} ${cell(r.star)} ${eq(starEq(r.full, r.star)).padStart(5)}` +
    (r.stats ? ` ${cell(r.stats)}` : ''));
  return [head, ...lines].join('\n');
}
