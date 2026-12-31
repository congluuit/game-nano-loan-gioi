// Bộ đo Thiên Phú. Dùng chung cho test/talents.test.ts (ngưỡng) và in bảng:
//   node scripts/run.mjs test/talents-lib.ts 32
// Cách đo giống Bảo Vật (scripts/artifact-lib.ts, hàm versus): đội có một tướng mang Thiên Phú đánh đội y hệt không Thiên Phú,
// mỗi seed hai bên trái phải, chỉ số bên kia rung ±5%. Hai số: điểm (thắng 1, thua 0, hết giờ so máu) và chênh máu (phần máu còn
// lại trung bình của ta trừ của địch, đội ngang nhau quanh 0).
// Mốc "10% lực chiến": một lượng lực chiến (powerOf) bằng 10% lực chiến riêng tướng mang Thiên Phú, cộng dưới dạng Máu, Công, Thủ
// cho từng tướng trong đội (kể cả chính nó) hay chia cả đội; ngưỡng là chênh lớn nhất trong các mốc đó (lượng lực chiến đặt vào chỗ
// có lợi nhất). Lấy mốc tốt nhất vì chỉ số của đỡ đòn, khống chế gần như không đổi trận: cộng 20% Máu Công Thủ cho Sơn Tinh chỉ chênh
// khoảng +2. Phần trăm cần cộng lớn hơn 10% (14 tới 26%) vì cộng dồn với trang bị.
// Lệnh in: node scripts/run.mjs test/talents-lib.ts [seeds] [vai hay id tướng | -] [all | các bộ nút nut_a,nut_b].
// Tiến trình mẫu cuối game, lúc Thiên Phú mở hết: cấp 220, 10 sao, thức tỉnh, đồ bậc 8 Truyền Thuyết +12.
import { teamPower, unitStats, powerOf } from '@nxt/sim';
import type { Bonus, UnitInput } from '@nxt/sim';
import { content, talentData, talentEffect, talentMaxPoints, talentTreeOf } from '../src';
import { TEAMS, versus } from '../scripts/artifact-lib';
import type { Versus } from '../scripts/artifact-lib';
import { placeTeam } from '../scripts/balance-lib';
import { gearBonus } from '../scripts/campaign-lib';

// Gói data biên dịch không có lib dom, test không có console; main chỉ chạy qua scripts/run.mjs.
declare const console: { log(...a: unknown[]): void };

export const ENDGAME = { level: 220, star: 10, gear: { tier: 8, rarity: 'legendary', plus: 12 } } as const;
export const ROLES = ['tank', 'warrior', 'assassin', 'mage', 'support', 'healer', 'control'] as const;
/** Mốc lực chiến: Thiên Phú đầy không vượt khoảng chừng này lực chiến tướng. */
export const POWER_CAP = 0.1;

/** Đội teamId ở tiến trình cuối game. */
export function endTeam(ids: readonly string[]): UnitInput[] {
  const gear = gearBonus(ENDGAME.gear);
  return placeTeam(ids, content, { level: ENDGAME.level }).map(u => ({ ...u, star: ENDGAME.star, awakened: true, bonus: [...gear] }));
}

/**
 * Đội đo theo vai: đội ssr_a của bộ đo Bảo Vật (Lữ Bố, Quan Vũ, Gia Cát Lượng, Chu Du, Tào Tháo), đội dứt khoát nhất ở cuối game
 * (mỗi bên mất gần 90% máu, trận nào cũng hết 90 giây). Vai không có trong ssr_a thì thay một người: đỡ đòn Sơn Tinh thay Quan Vũ,
 * hồi máu Ni Cô Nga Mi thay Gia Cát Lượng. Khống chế đo Tư Mã Ý trong đội ssr_e của chính nó: Tư Mã Ý khống chế dày nên là ca nặng
 * nhất của nhánh Phá Đám (cộng sát thương lên địch bị khống chế); thay vào ssr_a thì mọi mốc lực chiến quanh 0, không đo được.
 * Đội có hồi máu (ssr_g, hay bất kỳ đội nào có Ni Cô Nga Mi) đánh soi gương cuối game gần như không mất máu: chênh quanh 0 (đo
 * ), nên vai hồi máu chỉ chặn cấu hình hỏng hẳn.
 */
export const TALENT_TEAMS: Readonly<Record<string, { hero: string; ids: readonly string[] }>> = {
  tank: { hero: 'son_tinh', ids: ['lu_bo', 'son_tinh', 'gia_cat_luong', 'chu_du', 'tao_thao'] },
  warrior: { hero: 'lu_bo', ids: TEAMS.ssr_a! },
  assassin: { hero: 'tao_thao', ids: TEAMS.ssr_a! },
  // ssr_a có Quan Vũ, Tào Tháo nay là UR; đội pháp sư đo bằng bản SSR tương đương (Trương Liêu, Lục Nhĩ Mi Hầu).
  mage: { hero: 'chu_du', ids: ['lu_bo', 'truong_lieu', 'gia_cat_luong', 'chu_du', 'luc_nhi_mi_hau'] },
  support: { hero: 'gia_cat_luong', ids: TEAMS.ssr_a! },
  healer: { hero: 'ni_co_nga_mi', ids: ['lu_bo', 'quan_vu', 'ni_co_nga_mi', 'chu_du', 'tao_thao'] },
  control: { hero: 'tu_ma_y', ids: TEAMS.ssr_e! }
};

export interface Carrier { role: string; hero: string; team: string; ids: readonly string[] }

/** Tướng đo cho mỗi vai (TALENT_TEAMS); all thêm mọi SSR, UR khác của vai trong các đội đo Bảo Vật (chỉ để in bảng). */
export function carriers(all = false): Carrier[] {
  const out: Carrier[] = ROLES.map(role => ({ role, hero: TALENT_TEAMS[role]!.hero, team: `tp_${role}`, ids: TALENT_TEAMS[role]!.ids }));
  if (!all) return out;
  const seen = new Set(out.map(c => c.hero));
  for (const [team, ids] of Object.entries(TEAMS)) {
    if (team === 'mau' || team.startsWith('sr_')) continue;
    for (const hero of ids) {
      const h = content.heroes[hero]!;
      if ((h.rarity !== 'SSR' && h.rarity !== 'UR') || seen.has(hero)) continue;
      seen.add(hero);
      out.push({ role: h.role, hero, team, ids });
    }
  }
  return out;
}

/** Các cách tiêu hết điểm tối đa: đầy một nhánh (mỗi nhánh một cấu hình) và chia đều (xoay vòng nhánh nào chịu thiệt). */
export function talentBuilds(role: string, points: number = talentMaxPoints()): Array<{ id: string; picks: string[] }> {
  const tree = talentTreeOf(role)!;
  const out: Array<{ id: string; picks: string[] }> = [];
  for (const b of tree.branches) {
    const picks: string[] = [];
    let left = points;
    for (const n of b.nodes) { if (n.cost > left) break; picks.push(n.id); left -= n.cost; }
    out.push({ id: `đầy ${b.id}`, picks });
  }
  const k = tree.branches.length;
  for (let r = 0; r < k; r++) {
    const order = tree.branches.map((_, i) => tree.branches[(i + r) % k]!);
    const picks: string[] = [];
    const depth = order.map(() => 0);
    let left = points;
    for (let progress = true; progress;) {
      progress = false;
      for (let i = 0; i < order.length; i++) {
        const n = order[i]!.nodes[depth[i]!];
        if (n && n.cost <= left) { picks.push(n.id); left -= n.cost; depth[i]!++; progress = true; }
      }
    }
    out.push({ id: `đều ${order.map((b, i) => `${b.id}:${depth[i]}`).join(' ')}`, picks });
  }
  return out;
}

/** Gắn Thiên Phú picks cho tướng u. */
export function withTalents(u: UnitInput, picks: readonly string[]): UnitInput {
  const role = content.heroes[u.heroId]!.role;
  const fx = talentEffect(role, picks);
  return { ...u, bonus: [...(u.bonus ?? []), ...fx.bonus], ...(fx.passives.length ? { passives: [...(u.passives ?? []), ...fx.passives] } : {}) };
}

const heroPower = (team: readonly UnitInput[], heroId: string) => powerOf(unitStats(team.find(u => u.heroId === heroId)!, team, content));
const flat = (x: number): Bonus[] => (['hp', 'atk', 'def'] as const).map(stat => ({ stat, value: x }));
const plus = (team: readonly UnitInput[], who: (u: UnitInput) => boolean, x: number) =>
  team.map(u => (who(u) ? { ...u, bonus: [...(u.bonus ?? []), ...flat(x)] } : u));

/** Phần Máu, Công, Thủ cộng cho các tướng who để lực chiến đội tăng đúng gain (chia đôi tìm x). */
export function bonusForGain(team: readonly UnitInput[], who: (u: UnitInput) => boolean, gain: number): number {
  const p0 = teamPower(team, content);
  let lo = 0, hi = 4;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (teamPower(plus(team, who, mid), content) - p0 >= gain) hi = mid; else lo = mid; }
  return hi;
}

export interface Ref extends Versus {
  /** Người nhận phần lực chiến: id tướng, hay 'cả đội' khi chia đều. */
  who: string;
  /** Phần Máu, Công, Thủ cộng cho người nhận. */
  x: number;
}

export interface TalentRow {
  role: string;
  hero: string;
  team: string;
  /**
   * Các mốc "10% lực chiến": cùng một lượng lực chiến bằng 10% lực chiến tướng mang Thiên Phú, cộng vào từng tướng trong đội (kể cả
   * chính nó) hay chia cả đội, dưới dạng Máu, Công, Thủ. Mốc của tướng đỡ đòn, khống chế cộng vào chính nó gần như không đổi trận
   * (chỉ số của họ ít quyết định), nên ngưỡng lấy mốc tốt nhất: lượng lực chiến đó đặt vào chỗ có lợi nhất.
   */
  refs: Ref[];
  /** Ngưỡng chênh máu: chênh lớn nhất trong các mốc. */
  cap: number;
  /**
   * Đội y hệt không Thiên Phú đánh cùng các đối thủ rung chỉ số: chênh không về đúng 0 (rung ±5% không đối xứng về kết quả), nên
   * cột "so ngưỡng" tính (chênh - nền) / (ngưỡng - nền).
   */
  base: Versus;
  builds: Array<{ id: string; v: Versus; power: number }>;
}

export function talentRow(c: Carrier, seeds = 8): TalentRow {
  const base = endTeam(c.ids);
  const tag = `tp/${c.team}/${c.hero}`;
  const p0 = heroPower(base, c.hero);
  const gain = p0 * POWER_CAP;
  const refs: Ref[] = [];
  for (const m of base) {
    const x = bonusForGain(base, u => u.heroId === m.heroId, gain);
    refs.push({ who: m.heroId, x, ...versus(tag, plus(base, u => u.heroId === m.heroId, x), base, seeds) });
  }
  const y = bonusForGain(base, () => true, gain);
  refs.push({ who: 'cả đội', x: y, ...versus(tag, plus(base, () => true, y), base, seeds) });
  return {
    ...c, refs, cap: Math.max(...refs.map(r => r.margin)), base: versus(tag, base, base, seeds),
    builds: talentBuilds(c.role).map(b => {
      const mine = base.map(u => (u.heroId === c.hero ? withTalents(u, b.picks) : u));
      return { id: b.id, v: versus(tag, mine, base, seeds), power: heroPower(mine, c.hero) / p0 };
    })
  };
}

const pc = (v: number) => `${Math.round(v * 100)}%`;
const mg = (v: number) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}`;

export function formatRow(r: TalentRow): string {
  const refs = r.refs.map(x => `${x.who} +${(x.x * 100).toFixed(1)}% ${mg(x.margin)}`).join(', ');
  const lines = [`${r.role} ${r.hero} (${r.team}) nền ${mg(r.base.margin)}, ngưỡng ${mg(r.cap)}; mốc 10% lực chiến (Máu Công Thủ cộng cho, chênh): ${refs}`];
  for (const b of r.builds) {
    const ratio = r.cap - r.base.margin > 0.005 ? ((b.v.margin - r.base.margin) / (r.cap - r.base.margin)).toFixed(2) : '-';
    lines.push(`  ${b.id.padEnd(44)} ${pc(b.v.score).padStart(4)} ${mg(b.v.margin).padStart(6)}  so ngưỡng ${ratio.padStart(5)}  lực chiến x${b.power.toFixed(3)}`);
  }
  return lines.join('\n');
}

export async function main(args: string[]): Promise<number> {
  const seeds = Number(args[0] ?? 16);
  const only = args[1];
  const all = args[2] === 'all';
  // Đo riêng vài bộ nút: node scripts/run.mjs test/talents-lib.ts 16 <vai> nut_a,nut_b nut_c (mỗi tham số một bộ)
  if (only && args[2] && !all) {
    const c = carriers().find(x => x.role === only)!;
    const base = endTeam(c.ids);
    for (const set of args.slice(2)) {
      const picks = set.split(',');
      const v = versus(`tp/${c.team}/${c.hero}`, base.map(u => (u.heroId === c.hero ? withTalents(u, picks) : u)), base, seeds);
      console.log(`${c.role} ${c.hero} ${set.padEnd(40)} ${pc(v.score)} ${mg(v.margin)}`);
    }
    return 0;
  }
  console.log(`Thiên Phú: điểm tối đa ${talentMaxPoints()} (cấp mở ${talentData.unlockLevel}), seeds ${seeds}`);
  console.log(`Lực chiến đội mẫu cuối game ssr_a: ${teamPower(endTeam(TEAMS.ssr_a!), content)}`);
  for (const c of carriers(all)) {
    if (only && only !== '-' && c.role !== only && c.hero !== only) continue;
    const t = Date.now();
    console.log(formatRow(talentRow(c, seeds)) + `  (${((Date.now() - t) / 1000).toFixed(1)} giây)`);
  }
  return 0;
}
