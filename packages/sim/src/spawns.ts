// Đơn vị có thể sinh giữa trận (client nạp rig trước trận).
// Nguồn sinh giữa trận trong sim (battle/core.ts Battle.spawn):
//   - summon (movement.ts): hiệu ứng { kind: 'summon', heroId } nằm ở bất kỳ đâu chứa dãy hiệu ứng: chiêu thường, tuyệt kỹ,
//     nội tại (everyNSeconds, onDeath, lowHp...), pha boss (phases), nội tại ngoài tướng (UnitInput.passives, bộ trang bị
//     4 món, skillMod). Đơn vị triệu hồi không triệu hồi tiếp (summon bỏ qua u.temp), nên không cần lần theo bắc cầu.
//   - decoy: dùng hình người tung (client vẽ bù nhìn riêng), không thêm heroId.
//   - wave: quái theo sóng, đã có trong BattleInput.waves.
//   - gate: Cổng, không có rig.
// Vì vậy chỉ cần quét sâu HeroDef của mọi đơn vị đầu trận, quái sóng và nội tại ngoài tướng để tìm hiệu ứng summon.
import type { Content, UnitInput } from './types';

interface TeamLike { units: ReadonlyArray<Pick<UnitInput, 'heroId'> & { passives?: UnitInput['passives'] }> }

/** Đầu vào tối thiểu: hai đội và các sóng quái (BattleInput thỏa). */
export interface SpawnSource {
  left: TeamLike;
  right: TeamLike;
  waves?: ReadonlyArray<TeamLike>;
}

/** Gom heroId của mọi hiệu ứng summon nằm trong value (đối tượng, mảng lồng nhau tùy ý). */
function collect(value: unknown, out: Set<string>, seen: Set<object>) {
  if (!value || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const v of value) collect(v, out, seen);
    return;
  }
  const o = value as Record<string, unknown>;
  if (o.kind === 'summon' && typeof o.heroId === 'string') out.add(o.heroId);
  for (const k in o) collect(o[k], out, seen);
}

/**
 * heroId các đơn vị có thể được triệu hồi giữa trận từ đội hình (cả hai phe và các sóng), sắp theo thứ tự gặp, không trùng.
 * Không gồm chính các tướng đầu trận hay quái sóng (trừ khi chúng cũng là đơn vị được triệu hồi).
 */
export function spawnHeroIds(input: SpawnSource, content: Pick<Content, 'heroes'>): string[] {
  const out = new Set<string>();
  const seen = new Set<object>();
  const teams = [input.left, input.right, ...(input.waves ?? [])];
  for (const t of teams) {
    for (const u of t.units) {
      collect(content.heroes[u.heroId], out, seen);
      if (u.passives) collect(u.passives, out, seen);
    }
  }
  return [...out];
}
