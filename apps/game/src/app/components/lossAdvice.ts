// Gợi ý khi thua trận chiến dịch (người mới). Thuần, tính từ state và đội hai bên của trận: chênh lệch lực chiến
// và tối đa 3 gợi ý có đích cụ thể, theo thứ tự ưu tiên:
//   1. Tướng cấp thấp nhất trong đội (đã sở hữu, không tính khách cốt truyện): đi thẳng tới màn chi tiết tướng đó.
//   2. Ô trang bị còn trống khi Kho trang bị đã mở: kho có món hợp ô thì mở Kho chọn sẵn tướng và ô, không thì vào chi tiết tướng.
//   3. Phe đang bị đội địch khắc (factions.json beats): phe chiếm nhiều nhất bên địch khắc phe của ta; có tướng phe khắc lại địch
//      đang ngồi ngoài thì gợi ý tên tướng đó, đích là màn Xếp trận.
// BattleResult vẽ khung và gọi đích; BattleScreen chỉ truyền khi thua ải chiến dịch.
import type { PlayerState } from '@nxt/core';
import { isUnlocked, slotOf } from '@nxt/core';
import type { GameContent } from '@nxt/core';
import { EQUIP_SLOTS } from '@nxt/data';
import type { EquipSlot } from '@nxt/data';

export type AdviceTarget =
  | { kind: 'hero'; heroId: string }
  | { kind: 'equip'; heroId: string; slot: EquipSlot }
  | { kind: 'formation' };

export interface AdviceTip { id: 'level' | 'equip' | 'faction'; text: string; label: string; target: AdviceTarget }

export interface LossAdvice {
  ours: number;
  theirs: number;
  tips: AdviceTip[];
}

interface UnitLike { heroId: string }

const MAX_TIPS = 3;

/** Phe xuất hiện nhiều nhất trong danh sách tướng (bỏ tướng không có trong content); hòa thì phe gặp trước. */
function mainFaction(units: readonly UnitLike[], content: GameContent): string | null {
  const count = new Map<string, number>();
  for (const u of units) {
    const f = content.sim.heroes[u.heroId]?.faction;
    if (f) count.set(f, (count.get(f) ?? 0) + 1);
  }
  let best: string | null = null;
  let n = 0;
  for (const [f, c] of count) if (c > n) { best = f; n = c; }
  return best;
}

export function lossAdvice(state: PlayerState, content: GameContent, power: { ours: number; theirs: number }, foes: readonly UnitLike[]): LossAdvice {
  const heroes = content.sim.heroes;
  const factions = content.sim.factions;
  const name = (id: string) => heroes[id]?.name ?? id;
  const team = state.lineups.campaign.map(s => s.heroId).filter(id => state.heroes[id]);
  const tips: AdviceTip[] = [];

  // 1. Tướng cấp thấp nhất.
  const lowest = [...team].sort((a, b) => state.heroes[a]!.level - state.heroes[b]!.level)[0];
  if (lowest) {
    tips.push({
      id: 'level', text: `${name(lowest)} mới cấp ${state.heroes[lowest]!.level}, thấp nhất đội. Lên vài cấp là khác hẳn.`,
      label: 'Nâng', target: { kind: 'hero', heroId: lowest }
    });
  }

  // 2. Ô trang bị trống.
  if (isUnlocked('equipment', state, content)) {
    const bag = Object.values(state.equipment).filter(e => !e.owner);
    const fits = (slot: EquipSlot) => bag.some(e => slotOf(e, content.equipment) === slot);
    let pick: { heroId: string; slot: EquipSlot; has: boolean } | null = null;
    for (const id of team) {
      const eq = state.heroes[id]!.equip;
      for (let i = 0; i < EQUIP_SLOTS.length; i++) {
        const slot = EQUIP_SLOTS[i]!;
        if (eq[i]) continue;
        const has = fits(slot);
        if (!pick || (has && !pick.has)) pick = { heroId: id, slot, has };
        if (pick.has) break;
      }
      if (pick?.has) break;
    }
    if (pick) {
      const slotName = content.equipment.slots.find(s => s.id === pick!.slot)?.name ?? 'trang bị';
      tips.push(pick.has
        ? { id: 'equip', text: `${name(pick.heroId)} còn trống ô ${slotName}, trong kho có sẵn món mặc được.`, label: 'Mặc', target: { kind: 'equip', heroId: pick.heroId, slot: pick.slot } }
        : { id: 'equip', text: `${name(pick.heroId)} còn trống ô ${slotName}. Treo máy, đánh phó bản để có đồ.`, label: 'Xem', target: { kind: 'hero', heroId: pick.heroId } });
    }
  }

  // 3. Phe bị khắc.
  const foeMain = mainFaction(foes, content);
  if (foeMain) {
    const beaten = factions[foeMain]?.beats;
    const hurt = team.filter(id => heroes[id]?.faction === beaten);
    if (beaten && hurt.length > 0) {
      const counter = Object.values(factions).find(f => f.beats === foeMain)?.id;
      const bench = counter ? Object.keys(state.heroes).filter(id => !team.includes(id) && heroes[id]?.faction === counter) : [];
      const best = [...bench].sort((a, b) => state.heroes[b]!.level - state.heroes[a]!.level)[0];
      const foeName = factions[foeMain]?.name ?? foeMain;
      const ourName = factions[beaten]?.name ?? beaten;
      tips.push({
        id: 'faction',
        text: best
          ? `Địch phe ${foeName} khắc ${hurt.length} tướng ${ourName} của ta. Thử cho ${name(best)} (phe ${factions[counter!]?.name}) vào đội.`
          : `Địch phe ${foeName} khắc ${hurt.length} tướng ${ourName} của ta. Đổi bớt sang phe khác thử xem.`,
        label: 'Xếp', target: { kind: 'formation' }
      });
    }
  }

  return { ours: Math.round(power.ours), theirs: Math.round(power.theirs), tips: tips.slice(0, MAX_TIPS) };
}
