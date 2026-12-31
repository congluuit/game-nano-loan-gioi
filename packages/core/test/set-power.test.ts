// Nhóm B: lực chiến tính nội tại bộ 4 món. heroInput ghi four.scoreAs của bộ đang bật vào UnitInput.powerBonus,
// teamPower (@nxt/sim) cộng vào khi tính lực chiến, trận (simulateBattle) bỏ qua. scoreAs đo bằng sim ở packages/data (set-power.test.ts).
import { describe, expect, it } from 'vitest';
import { applyBonuses, hashSeed, powerOf, powerStats, simulateBattle, teamPower, unitStats } from '@nxt/sim';
import { EQUIP_SLOTS, equipDefId } from '@nxt/data';
import { defaultContent, heroInput } from '../src';
import type { EquipState, PlayerState } from '../src';
import { mainValue, setPowerBonus } from '../src/equipment/generate';
import { setup } from './helpers';

const content = defaultContent();
const data = content.equipment;

/** State có tướng heroId (thêm nếu chưa sở hữu) mặc đủ 4 món bộ set. */
function wearFour(set: string, heroId?: string): { state: PlayerState; heroId: string } {
  const { state } = setup();
  const id = heroId ?? Object.keys(state.heroes)[0]!;
  const base = state.heroes[id] ?? { ...Object.values(state.heroes)[0]!, star: content.progression.starStart[content.sim.heroes[id]!.rarity] };
  const equipment: Record<string, EquipState> = {};
  const equip: (string | null)[] = [null, null, null, null, null];
  EQUIP_SLOTS.forEach((slot, i) => {
    const eid = `e${i + 1}`;
    equipment[eid] = {
      def: equipDefId(set, slot), tier: 1, rarity: 'common', set,
      main: { stat: data.slots[i]!.main, value: mainValue(slot, 1, 'common', data) }, subs: [], plus: 0, owner: id
    };
    equip[i] = eid;
  });
  return { state: { ...state, equipment, heroes: { ...state.heroes, [id]: { ...base, equip, artifactLv: 0 } } }, heroId: id };
}

describe('lực chiến tính nội tại bộ 4 món (powerBonus)', () => {
  it('heroInput ghi scoreAs của bộ 4 món vào powerBonus, bộ 2 món hay không mặc thì không ghi', () => {
    for (const s of data.sets.filter(x => (x.four.passive ?? []).length > 0)) {
      const { state, heroId } = wearFour(s.id);
      const u = heroInput(state, heroId, 4, content);
      const hasUlt = !!content.sim.heroes[heroId]!.ultimate;
      expect(u.powerBonus ?? [], s.id).toEqual(s.four.needsUlt && !hasUlt ? [] : s.four.scoreAs);
    }
    const { state } = setup();
    const id = Object.keys(state.heroes)[0]!;
    expect(heroInput(state, id, 4, content).powerBonus).toBeUndefined();
  });

  it('lực chiến cộng đúng phần scoreAs: bằng lực chiến khi coi scoreAs là bonus thường', () => {
    const { state, heroId } = wearFour('treomay');
    const u = heroInput(state, heroId, 4, content);
    const { powerBonus, ...plain } = u;
    expect(powerBonus).toEqual([{ stat: 'hp', value: data.sets.find(x => x.id === 'treomay')!.four.scoreAs![0]!.value }]);
    const asBonus = { ...plain, bonus: [...(plain.bonus ?? []), ...powerBonus!] };
    expect(teamPower([u], content.sim)).toBe(teamPower([asBonus], content.sim));
    expect(teamPower([u], content.sim)).toBeGreaterThan(teamPower([plain], content.sim));
    expect(powerOf(powerStats(u, [u], content.sim))).toBe(teamPower([u], content.sim));
    // Chỉ số trong trận (unitStats) không đổi.
    expect(unitStats(u, [u], content.sim)).toEqual(unitStats(plain, [plain], content.sim));
    expect(applyBonuses(unitStats(plain, [plain], content.sim), [])).toEqual(unitStats(plain, [plain], content.sim));
  });

  it('bộ needsUlt không cộng lực chiến cho tướng không có tuyệt kỹ (bậc R)', () => {
    const rId = Object.keys(content.sim.heroes).find(id => content.sim.heroes[id]!.rarity === 'R' && !content.sim.heroes[id]!.ultimate)!;
    const needs = data.sets.find(x => x.four.needsUlt)!;
    expect(setPowerBonus([{ id: needs.id, count: 4 }], data, { noUlt: true })).toEqual([]);
    expect(setPowerBonus([{ id: needs.id, count: 4 }], data, {})).toEqual(needs.four.scoreAs);
    expect(setPowerBonus([{ id: needs.id, count: 3 }], data, {})).toEqual([]);
    const { state, heroId } = wearFour(needs.id, rId);
    expect(heroInput(state, heroId, 4, content).powerBonus).toBeUndefined();
  });

  it('trận không đổi khi thêm hay bỏ powerBonus', () => {
    const { state, heroId } = wearFour('chuyenviec');
    const u = heroInput(state, heroId, 4, content);
    const { powerBonus: _, ...plain } = u;
    const foe = [{ heroId, cell: 4, level: u.level, star: u.star }];
    const a = simulateBattle({ seed: hashSeed('set-power', 1), left: { units: [u] }, right: { units: foe } }, content.sim);
    const b = simulateBattle({ seed: hashSeed('set-power', 1), left: { units: [plain] }, right: { units: foe } }, content.sim);
    expect(a.winner).toBe(b.winner);
    expect(a.duration).toBe(b.duration);
    expect(a.finalHp).toEqual(b.finalHp);
  });
});
