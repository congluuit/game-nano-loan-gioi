// Bậc VFX khung tướng (frameTierOf). Đếm phân bố trên save người chơi mới và save mẫu kiểu SETUP của
// scripts/screens/shots.ts (mở mọi tướng ở sao khởi điểm, đội chiến dịch 5 sao) để soát ngưỡng.
import { describe, expect, it } from 'vitest';
import { content, heroOrder } from '@nxt/data';
import { apply, freshState, makeCtx } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { frameTierFrom, frameTierOf } from './rarity';
import type { FrameTier } from './rarity';

const NOW = Date.UTC(2026, 10, 8, 3);

function spread(state: PlayerState) {
  const out: Record<string, number> = { none: 0, 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const id of heroOrder) {
    const t = frameTierOf(state, id);
    out[t == null ? 'none' : t]!++;
  }
  return out;
}

describe('frameTierFrom', () => {
  it('ngưỡng sao, thức tỉnh, Siêu Việt, UR', () => {
    const cases: [Parameters<typeof frameTierFrom>, FrameTier][] = [
      [['R', { star: 1 }], 0],
      [['SR', { star: 4 }], 0],
      [['R', { star: 5 }], 1],
      [['SSR', { star: 6 }], 1],
      [['R', { star: 5, awakened: true }], 2],
      [['SR', { star: 7 }], 2],
      [['SSR', { star: 9 }], 2],
      [['SSR', { star: 10 }], 3],
      [['SSR', { star: 10, transcend: 1 }], 4],
      [['SSR', { star: 10, ascended: true }], 4],
      [['UR', { star: 3 }], 4]
    ];
    for (const [args, want] of cases) expect(frameTierFrom(...args), JSON.stringify(args)).toBe(want);
  });

  it('tướng chưa sở hữu là null', () => {
    const s = freshState(NOW);
    const notOwned = heroOrder.find(id => !s.heroes[id])!;
    expect(frameTierOf(s, notOwned)).toBeNull();
  });
});

describe('phân bố trên save mẫu', () => {
  it('người chơi mới: không tướng nào có VFX', () => {
    const s = freshState(NOW);
    const d = spread(s);
    expect(d[1]! + d[2]! + d[3]! + d[4]!).toBe(0);
  });

  it('save kiểu SETUP: đội chiến dịch bậc 1, UR bậc 4, còn lại bậc 0', () => {
    const ctx = makeCtx(NOW, 42, true);
    let s = freshState(NOW);
    const run = (cmd: Parameters<typeof apply>[1]) => { const r = apply(s, cmd, ctx); if (r.ok) s = r.state; return r.ok; };
    run({ kind: 'dev_unlock_all_heroes' });
    const team = s.lineups.campaign.map(x => x?.heroId).filter((x): x is string => !!x);
    for (const heroId of team) run({ kind: 'dev_set_hero_extra', heroId, star: 5 });
    const d = spread(s);
    const ur = heroOrder.filter(id => content.heroes[id]?.rarity === 'UR').length;
    expect(d[4]).toBe(ur);
    expect(d[1]).toBe(team.filter(id => content.heroes[id]?.rarity !== 'UR').length);
    expect(d.none).toBe(0);
    // In ra để ghi
    console.info('frameTier SETUP', JSON.stringify(d), 'mới', JSON.stringify(spread(freshState(NOW))));
  });
});
