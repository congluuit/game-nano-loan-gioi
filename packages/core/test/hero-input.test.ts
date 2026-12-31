// heroInput chung: cấp Cộng Hưởng thay cấp lưu, Bảo Vật đổ bonus và nội tại, tướng đang đi công tác không vào
// đội hình, tướng ở ô Cộng Hưởng không lên cấp được, dev_set_hero_extra. Số liệu đọc từ ctx.content, không chép số trong JSON.
import { describe, expect, it } from 'vitest';
import { artifactEffects, artifactOf } from '@nxt/data';
import { effectiveLevel, heroInput, makeCtx, resonanceLevel, resonancePillars, resonanceView, teamInputOf } from '../src';
import type { PlayerState } from '../src';
import { mustFail, mustOk, setup } from './helpers';

const { state: fresh, ctx } = setup();
const dev = makeCtx(ctx.now, 42, true);
const owned = Object.keys(fresh.heroes);
const LU = 'lu_bo';

/** Mở Cộng Hưởng (ải đã qua đủ mốc), 5 trụ cấp 50 đến 54, một tướng 5 sao cấp 1 ở ô 0. */
function resonanceSave(): { s: PlayerState; guest: string } {
  const open = ctx.content.unlocks.features.find(f => f.id === 'resonance')!.stage;
  const heroes = { ...fresh.heroes };
  const ids = owned.slice(0, 6);
  ids.slice(0, 5).forEach((id, i) => { heroes[id] = { ...heroes[id]!, level: 50 + i }; });
  const guest = ids[5]!;
  heroes[guest] = { ...heroes[guest]!, level: 1, star: 5 };
  return { s: { ...fresh, heroes, campaign: { ...fresh.campaign, cleared: open }, resonance: [guest] }, guest };
}

describe('heroInput', () => {
  it('tướng không ở ô dùng cấp lưu, bonus Lục rồi trang bị; chưa sở hữu là cấp 1', () => {
    const u = heroInput(fresh, LU, 3, ctx.content);
    expect(u).toMatchObject({ heroId: LU, cell: 3, level: fresh.heroes[LU]!.level, star: fresh.heroes[LU]!.star });
    expect(heroInput(fresh, 'khong_co', 0, ctx.content).level).toBe(1);
    expect(teamInputOf(fresh, fresh.lineups.campaign, ctx.content)).toHaveLength(fresh.lineups.campaign.length);
  });

  it('Bảo Vật cấp L cộng bonus và nội tại của tier', () => {
    const s: PlayerState = { ...fresh, heroes: { ...fresh.heroes, [LU]: { ...fresh.heroes[LU]!, artifactLv: 3 } } };
    const fx = artifactEffects(artifactOf(LU)!, 3);
    const u = heroInput(s, LU, 0, ctx.content);
    for (const b of fx.bonus) expect(u.bonus).toContainEqual(b);
    for (const p of fx.passives) expect(u.passives).toContainEqual(p);
  });

  it('tướng ở ô Cộng Hưởng nhận cấp thấp nhất Năm Trụ, không lên cấp, đột phá, đặt lại được', () => {
    const { s, guest } = resonanceSave();
    expect(resonancePillars(s, ctx.content)).not.toContain(guest);
    expect(resonanceLevel(s, guest, ctx.content)).toBe(50);
    expect(effectiveLevel(s, guest, ctx.content)).toBe(50);
    expect(heroInput(s, guest, 0, ctx.content).level).toBe(50);
    expect(resonanceView(s, ctx).slots[0]).toBe(guest);
    mustFail(s, { kind: 'level_up', heroId: guest }, ctx);
    mustFail(s, { kind: 'breakthrough', heroId: guest }, ctx);
  });

  it('tướng đang đi công tác không vào đội hình', () => {
    const id = owned.find(h => !fresh.lineups.campaign.some(x => x.heroId === h))!;
    const s: PlayerState = {
      ...fresh,
      expeditions: { ...fresh.expeditions, runs: [{ id: 'x', mission: 'tank', offer: 0, heroes: [id], hours: 2, startAt: 0, endsAt: 1, reward: [], met: false }] }
    };
    mustFail(s, { kind: 'place', heroId: id, cell: 7, lineup: 'tower' }, ctx);
    mustFail(s, { kind: 'set_lineup', lineup: 'tower', slots: [{ heroId: id, cell: 0 }] }, ctx);
    mustOk(fresh, { kind: 'place', heroId: id, cell: 7, lineup: 'tower' }, ctx);
  });

  it('dev_set_hero_extra kẹp miền, chỉ SSR có Siêu Việt', () => {
    const r = mustOk(fresh, { kind: 'dev_set_hero_extra', heroId: LU, artifactLv: 99, transcend: 9, star: 10 }, dev);
    expect(r.state.heroes[LU]).toMatchObject({ artifactLv: ctx.content.artifacts.maxLevel, transcend: ctx.content.progression.transcend.max, star: 10 });
    const sr = owned.find(h => ctx.content.sim.heroes[h]!.rarity === 'SR')!;
    expect(mustOk(fresh, { kind: 'dev_set_hero_extra', heroId: sr, transcend: 3 }, dev).state.heroes[sr]!.transcend).toBe(0);
    mustFail(fresh, { kind: 'dev_set_hero_extra', heroId: LU, artifactLv: 2 }, ctx);
  });
});
