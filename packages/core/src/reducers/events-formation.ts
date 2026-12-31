// Tuần Trận Pháp: trận pháp chỉ định mạnh thêm (boost formation của events.json). bỏ phần này vì "đầu vào
// sim không biết giờ"; nay phiên trận ghi at lúc start_battle (BattleSession.at) và BattleInput có luật stat theo phe, nên core dựng
// phần tăng ngay trong BattleInput: client và server chạy lại cùng phiên ra cùng trận, packages/sim không đổi.
//   - eventFormationBoost(now, content): boost formation của sự kiện đang chạy lúc now (lấy cái đầu), trận pháp chỉ định là
//     boost.formation, không ghi thì xoay theo tuần của lượt (formations[tuần % số trận pháp]) để mỗi lượt Tuần Trận Pháp một trận.
//   - formationBoostModifiers(units, at, content): phe ta (side 0) đang kích hoạt đúng trận pháp chỉ định thì thêm luật stat bằng pct
//     phần thưởng chỉ số của trận pháp đó (Trường Xà tốc 10% thì thêm 5% khi pct 0,5). Hiệu ứng sống (live, Tam Tài đỡ đòn) không đổi.
//   - FORMATION_BOOST_MODES: chế độ PvE nhận phần tăng. Đấu trường, Bang chiến, Giao Hữu, Giải Đỉnh Cao là đấu người nên không áp.
import type { Modifier, UnitInput } from '@nxt/sim';
import { activeFormations } from '@nxt/sim';
import type { GameContent } from '../ctx';
import type { BattleSpec } from '../state';
import { activeEvents } from './events';

const WEEK_MS = 7 * 86_400_000;

export interface FormationBoost {
  /** Id trận pháp chỉ định (formations.json). */
  formation: string;
  /** Phần thêm so với thưởng chỉ số gốc của trận pháp (0,5 là mạnh thêm 50%). */
  pct: number;
  /** Id sự kiện có boost. */
  event: string;
}

export function eventFormationBoost(now: number, content: GameContent): FormationBoost | null {
  const defs = content.sim.formations;
  if (defs.length === 0) return null;
  for (const r of activeEvents(now, content)) {
    for (const b of r.def.boosts ?? []) {
      if (b.kind !== 'formation') continue;
      const id = b.formation ?? defs[Math.floor(r.startAt / WEEK_MS) % defs.length]!.id;
      if (!defs.some(f => f.id === id)) continue;
      return { formation: id, pct: b.pct, event: r.def.id };
    }
  }
  return null;
}

export const FORMATION_BOOST_MODES: ReadonlySet<BattleSpec['mode']> = new Set<BattleSpec['mode']>([
  'campaign', 'elite', 'dungeon', 'tower', 'gate', 'boss', 'guild_boss', 'maze', 'endless'
]);

/** Luật stat thêm cho phe ta khi đội units đang kích hoạt trận pháp chỉ định của boost lúc at; không có thì rỗng. */
export function formationBoostModifiers(units: readonly UnitInput[], at: number, content: GameContent): Modifier[] {
  const fb = eventFormationBoost(at, content);
  if (!fb) return [];
  const def = activeFormations(units.map(u => u.cell), content.sim.formations).find(f => f.id === fb.formation);
  if (!def) return [];
  return def.bonus.map(b => ({ kind: 'stat' as const, side: 0 as const, stat: b.stat, value: Math.round(b.value * fb.pct * 10000) / 10000 }));
}
