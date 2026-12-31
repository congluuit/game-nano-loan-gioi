import { describe, expect, it } from 'vitest';
import { economy } from '@nxt/data';
import { freshState, STATE_VERSION } from '../src';

describe('freshState', () => {
  it('đúng phiên bản, có vàng khởi điểm, hai tướng khởi đầu đứng sẵn trong đội (luồng người mới)', () => {
    const s = freshState(1_000);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.items['vang']).toBeGreaterThan(0);
    expect(Object.keys(s.heroes).sort()).toEqual([...economy.starter.heroes].sort());
    expect(s.lineups.campaign.map(x => x.heroId).sort()).toEqual([...economy.starter.heroes].sort());
    expect(s.idle.lastClaimAt).toBe(1_000);
    expect(Object.values(s.heroes).every(h => h.level === 1)).toBe(true);
  });
});
