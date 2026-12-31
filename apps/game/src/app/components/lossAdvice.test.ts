// Gợi ý khi thua ải chiến dịch (lossAdvice.ts): tướng cấp thấp nhất, ô trang bị trống, phe bị khắc.
import { describe, expect, it } from 'vitest';
import { defaultContent, freshState } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { lossAdvice } from './lossAdvice';

const content = defaultContent();
const NOW = Date.UTC(2026, 10, 11, 6);

function at(cleared: number): PlayerState {
  const s = freshState(NOW);
  return { ...s, campaign: { ...s.campaign, cleared } };
}
const power = { ours: 1000.4, theirs: 1500 };

describe('lossAdvice', () => {
  it('lực chiến làm tròn; gợi ý đầu là tướng cấp thấp nhất trong đội, đích là chi tiết tướng', () => {
    const s0 = at(5);
    const ids = s0.lineups.campaign.map(x => x.heroId);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    const s = { ...s0, heroes: { ...s0.heroes, [ids[0]!]: { ...s0.heroes[ids[0]!]!, level: 9 }, [ids[1]!]: { ...s0.heroes[ids[1]!]!, level: 3 } } };
    const a = lossAdvice(s, content, power, []);
    expect(a.ours).toBe(1000);
    expect(a.theirs).toBe(1500);
    expect(a.tips[0]).toMatchObject({ id: 'level', target: { kind: 'hero', heroId: ids[1] } });
    expect(a.tips[0]!.text).toContain('cấp 3');
  });

  it('chưa mở Kho trang bị thì không gợi ý ô trống; mở rồi thì có, kho có món hợp ô thì đích là Kho chọn sẵn ô', () => {
    expect(lossAdvice(at(5), content, power, []).tips.some(t => t.id === 'equip')).toBe(false);
    const s = at(30);
    const tip = lossAdvice(s, content, power, []).tips.find(t => t.id === 'equip')!;
    expect(tip.target.kind).toBe('hero');
    const def = Object.keys(content.equipment.defs).find(d => d.endsWith('_weapon'))!;
    const withBag = { ...s, equipment: { e1: { def, tier: 1, rarity: 'common', set: '', main: { stat: 'atk', value: 1 }, subs: [], plus: 0, owner: null } } } as unknown as PlayerState;
    const t2 = lossAdvice(withBag, content, power, []).tips.find(t => t.id === 'equip')!;
    expect(t2.target).toMatchObject({ kind: 'equip', slot: 'weapon' });
    expect(t2.label).toBe('Mặc');
  });

  it('địch đông phe khắc phe ta thì có gợi ý phe, đích là Xếp trận; tối đa 3 gợi ý', () => {
    const s = at(30);
    const ours = s.lineups.campaign.map(x => content.sim.heroes[x.heroId]!.faction);
    const foeFaction = Object.values(content.sim.factions).find(f => f.beats === ours[0])!.id;
    const foes = Object.values(content.sim.heroes).filter(h => h.faction === foeFaction).slice(0, 3).map(h => ({ heroId: h.id }));
    const a = lossAdvice(s, content, power, foes);
    const tip = a.tips.find(t => t.id === 'faction')!;
    expect(tip.target).toEqual({ kind: 'formation' });
    expect(tip.text).toContain(content.sim.factions[foeFaction]!.name);
    expect(a.tips.length).toBeLessThanOrEqual(3);
    // Địch không khắc ai của ta thì không có gợi ý phe.
    const safe = Object.values(content.sim.factions).find(f => !ours.includes(f.beats))!.id;
    const foes2 = Object.values(content.sim.heroes).filter(h => h.faction === safe).slice(0, 3).map(h => ({ heroId: h.id }));
    expect(lossAdvice(s, content, power, foes2).tips.some(t => t.id === 'faction')).toBe(false);
  });

  it('chữ đúng luật: không gạch dài, không ba chấm', () => {
    const s = at(30);
    for (const t of lossAdvice(s, content, power, Object.values(content.sim.heroes).slice(0, 5).map(h => ({ heroId: h.id }))).tips) {
      expect(/--|–|—|\.\.\.|…/.test(t.text), t.text).toBe(false);
    }
  });
});
