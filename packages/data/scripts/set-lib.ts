// Đo giá trị thật của nội tại bộ 4 món trang bị (nhóm B). Dùng chung cho scripts/sets.ts (in bảng) và
// test/set-power.test.ts (ngưỡng). Lực chiến (teamPower của @nxt/sim) tính nội tại bộ 4 món qua four.scoreAs của sets.json
// (UnitInput.powerBonus, sim bỏ qua trong trận), nên scoreAs phải là chỉ số tương đương đo bằng sim chứ không phải ước lượng tay.
// Cách đo (theo artifact-lib.ts): đội mẫu ngày 30 (cấp 100, SSR 7 sao, đồ bậc 5) đánh chính nó, chỉ số bên kia rung ±5% mỗi seed,
// mỗi seed hai bên trái phải; số đo là chênh phần máu còn lại (margin, liên tục, đội ngang nhau quanh 0).
//   - margin nội tại: người mang bộ (carriers) có thêm four.passive.
//   - margin dò: cùng người mang có thêm PROBE (stat của scoreAs) thay cho nội tại.
// Giá trị tương đương = PROBE x margin nội tại / margin dò (margin gần tuyến tính với chỉ số cộng thêm nhỏ), lấy trung bình margin
// trên các đội SET_TEAMS. Người mang: mọi tướng (bộ needsUlt chỉ tướng có tuyệt kỹ); Gánh Team chỉ tướng hàng trước (đỡ đòn,
// chiến binh) vì nội tại gánh sát thương cho đồng đội cùng cột chỉ có nghĩa ở người đứng trước.
import { isMelee } from '@nxt/sim';
import type { Bonus, UnitInput } from '@nxt/sim';
import { content, equipment } from '../src';
import type { EquipSetDef } from '../src';
import { baseTeam, versus } from './artifact-lib';

/**
 * Đội đo (TEAMS của artifact-lib): sáu đội SSR, ba đội UR, một đội SR. Bỏ đội mẫu và sr_a: có cả đỡ đòn lẫn hồi máu nên soi gương
 * hết giờ còn gần đầy máu, margin gần 0 với mọi bộ (đo), chỉ làm loãng trung bình.
 */
export const SET_TEAMS = ['ssr_a', 'ssr_b', 'ssr_c', 'ssr_d', 'ssr_e', 'ssr_f', 'ur_a', 'ur_b', 'ur_c', 'sr_b'] as const;
/** Lượng chỉ số dò (mỗi người mang). */
export const PROBE = 0.15;

export const setsWithPassive = (): EquipSetDef[] => equipment.sets.filter(s => (s.four.passive ?? []).length > 0);

/** Người mang bộ trong đội (xem đầu file). */
export function carries(set: EquipSetDef, u: UnitInput): boolean {
  const def = content.heroes[u.heroId]!;
  if (set.four.needsUlt && !def.ultimate) return false;
  if (set.id === 'ganhteam') return def.role === 'tank' || def.role === 'warrior' || isMelee(def);
  return true;
}

const withPassive = (set: EquipSetDef) => (u: UnitInput): UnitInput =>
  carries(set, u) ? { ...u, passives: [...(u.passives ?? []), ...(set.four.passive ?? [])] } : u;
const withBonus = (set: EquipSetDef, bonus: Bonus[]) => (u: UnitInput): UnitInput =>
  carries(set, u) ? { ...u, bonus: [...(u.bonus ?? []), ...bonus] } : u;

export interface SetRow {
  id: string;
  stat: string;
  /** scoreAs đang ghi (giá trị của stat đầu tiên). */
  current: number;
  /** Margin trung bình: nội tại, dò PROBE, scoreAs đang ghi. */
  passive: number;
  probe: number;
  scored: number;
  /** Giá trị tương đương đo được (làm tròn 0,01). */
  measured: number;
  /** Tương đương tính bằng điểm thắng thua (thay margin), điểm trung bình của nội tại và của dò (0,5 là ngang). */
  byScore: number;
  winPassive: number;
  winProbe: number;
  /** Margin từng đội của nội tại (để soi). */
  teams: Record<string, number>;
}

export function measureSet(set: EquipSetDef, seeds = 12, teams: readonly string[] = SET_TEAMS): SetRow {
  const score = set.four.scoreAs?.[0];
  const stat = score?.stat ?? 'atk';
  const current = score?.value ?? 0;
  let p = 0, q = 0, s = 0, wp = 0, wq = 0;
  const per: Record<string, number> = {};
  for (const t of teams) {
    const base = baseTeam(t);
    const tag = `set/${set.id}/${t}`;
    const vp = versus(tag, base.map(withPassive(set)), base, seeds);
    const vq = versus(tag, base.map(withBonus(set, [{ stat, value: PROBE }])), base, seeds);
    const mp = vp.margin, mq = vq.margin;
    wp += vp.score - 0.5; wq += vq.score - 0.5;
    const ms = versus(tag, base.map(withBonus(set, set.four.scoreAs ?? [])), base, seeds).margin;
    per[t] = Math.round(mp * 1000) / 1000;
    p += mp; q += mq; s += ms;
  }
  const n = teams.length;
  const measured = q > 0 ? Math.round((PROBE * p / q) * 100) / 100 : 0;
  const byScore = wq > 0 ? Math.round((PROBE * wp / wq) * 100) / 100 : 0;
  return { id: set.id, stat, current, passive: p / n, probe: q / n, scored: s / n, measured, byScore, winPassive: 0.5 + wp / n, winProbe: 0.5 + wq / n, teams: per };
}
