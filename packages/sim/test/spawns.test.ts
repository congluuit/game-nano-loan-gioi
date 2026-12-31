// Gom heroId đơn vị triệu hồi giữa trận để client nạp rig trước.
import { describe, expect, it } from 'vitest';
import { spawnHeroIds } from '../src';
import type { Content, Effect, HeroDef } from '../src';

const STATS = { hp: 3000, atk: 500, def: 150, spd: 100, crit: 0.1, dodge: 0.05, rageGain: 1 };
const skill = (id: string, effects: Effect[]) => ({ id, name: id, vfx: 'magic', color: '#ffffff', effects });
const hero = (id: string, over: Partial<HeroDef> = {}): HeroDef => ({
  id, name: id, title: '', faction: 'x', role: 'warrior', rarity: 'SR', tint: '#ffffff', quote: '', base: STATS,
  basic: skill(`${id}_b`, [{ kind: 'damage', target: 'front', mult: 1 }]),
  ultimate: skill(`${id}_u`, [{ kind: 'damage', target: 'frontRow', mult: 2 }]),
  passive: { name: 'p', desc: '', effect: { kind: 'none' } },
  ...over
});
const summon = (heroId: string): Effect => ({ kind: 'summon', heroId, seconds: 5 });

const heroes: Record<string, HeroDef> = {
  plain: hero('plain'),
  caller: hero('caller', { ultimate: skill('caller_u', [summon('imp'), { kind: 'damage', target: 'front', mult: 1 }]) }),
  ticker: hero('ticker', { passive: { name: 'p', desc: '', effect: { kind: 'everyNSeconds', seconds: 10, effects: [summon('bot')] } } }),
  boss: hero('boss', { phases: [{ hpBelow: 0.5, ultimate: skill('boss_u2', [summon('guard')]) }] }),
  decoyer: hero('decoyer', { ultimate: skill('d_u', [{ kind: 'decoy', seconds: 4, hpPct: 0.3 }]) }),
  imp: hero('imp'), bot: hero('bot'), guard: hero('guard'), gear: hero('gear')
};
const content = { heroes } as Pick<Content, 'heroes'>;
const team = (...ids: string[]) => ({ units: ids.map((heroId, i) => ({ heroId, cell: i, level: 1 })) });

describe('spawnHeroIds', () => {
  it('đội không có triệu hồi thì rỗng, bù nhìn không thêm id', () => {
    expect(spawnHeroIds({ left: team('plain', 'decoyer'), right: team('plain') }, content)).toEqual([]);
  });

  it('gom triệu hồi từ tuyệt kỹ, nội tại, pha boss của cả hai phe', () => {
    const ids = spawnHeroIds({ left: team('caller', 'plain'), right: team('ticker', 'boss') }, content);
    expect(ids.sort()).toEqual(['bot', 'guard', 'imp']);
  });

  it('gom từ quái sóng và nội tại ngoài tướng, không trùng', () => {
    const left = { units: [{ heroId: 'plain', cell: 0, level: 1, passives: [{ kind: 'onKill' as const, effects: [summon('gear')] }] }] };
    const ids = spawnHeroIds({ left, right: team(), waves: [team('caller'), team('caller', 'ticker')] }, content);
    expect(ids.sort()).toEqual(['bot', 'gear', 'imp']);
  });

  it('tướng lạ trong đội thì bỏ qua', () => {
    expect(spawnHeroIds({ left: team('khong_co'), right: team('caller') }, content)).toEqual(['imp']);
  });
});
