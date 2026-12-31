// Nhóm lệnh chờ server (authority.ts): lệnh có rng hay seed phải trong nhóm, lệnh chạy lạc quan không được phụ thuộc seed.
import { describe, expect, it } from 'vitest';
import { apply, makeCtx, SERVER_RESOLVED, serverResolved } from '../src';
import type { Command, PlayerState } from '../src';
import { NOW, setup, withItems } from './helpers';

const HOUR = 3600 * 1000;

/** State sau lệnh với từng seed (JSON), lệnh lỗi thì ghi lỗi. */
function outcomes(state: PlayerState, cmd: Command, seeds: number[], now = NOW): string[] {
  return seeds.map(seed => {
    const r = apply(state, cmd, makeCtx(now, seed));
    return r.ok ? JSON.stringify(r.state) : `lỗi: ${r.error}`;
  });
}

describe('authority: SERVER_RESOLVED', () => {
  it('có gacha, rương, rèn, treo máy, seed trận, mã quà; không có lệnh thường và lệnh dev', () => {
    for (const k of ['gacha_pull', 'open_chest', 'forge', 'merge', 'claim_idle', 'start_battle', 'submit_battle', 'gate_start', 'boss_start', 'arena_fight', 'arena_refresh', 'redeem_code'] as const) {
      expect(serverResolved(k)).toBe(true);
    }
    for (const k of ['set_speed', 'level_up', 'claim_login', 'claim_quest', 'shop_refresh', 'expedition_refresh'] as const) {
      expect(serverResolved(k)).toBe(false);
    }
    expect([...SERVER_RESOLVED].filter(k => k.startsWith('dev_'))).toEqual([]);
  });

  it('gacha_pull và claim_idle ra kết quả khác nhau theo seed (chạy trước ở máy là sai)', () => {
    const { state } = setup();
    const rich = withItems({ ...state, campaign: { ...state.campaign, cleared: 10 } }, { phu_thienthu: 100 });
    const pulls = outcomes(rich, { kind: 'gacha_pull', banner: 'thienthu', count: 10, pay: 'ticket' }, [1, 2, 3]);
    expect(pulls.every(o => !o.startsWith('lỗi'))).toBe(true);
    expect(new Set(pulls).size).toBeGreaterThan(1);

    // Ải 60: đã qua mốc rơi trang bị treo máy.
    const idle: PlayerState = { ...state, campaign: { ...state.campaign, cleared: 60 }, idle: { ...state.idle, lastClaimAt: NOW - 8 * HOUR } };
    const claims = outcomes(idle, { kind: 'claim_idle' }, [1, 2, 3, 4, 5]);
    expect(claims.every(o => !o.startsWith('lỗi'))).toBe(true);
    expect(new Set(claims).size).toBeGreaterThan(1);
  });

  it('lệnh ngoài nhóm không phụ thuộc seed: chạy lạc quan ra đúng như server', () => {
    const { state } = setup();
    const cmds: Command[] = [{ kind: 'set_speed', speed: 2 }, { kind: 'set_auto', auto: true }, { kind: 'claim_login' }];
    for (const cmd of cmds) {
      expect(serverResolved(cmd.kind)).toBe(false);
      const out = outcomes(state, cmd, [1, 77, 123456]);
      expect(new Set(out).size).toBe(1);
    }
  });
});
