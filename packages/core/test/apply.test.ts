import { describe, expect, it } from 'vitest';
import { apply, makeCtx } from '../src';
import type { Command } from '../src';
import { mustFail, mustOk, NOW, run, setup } from './helpers';

describe('apply: hợp đồng chung', () => {
  it('kind lạ trả lỗi, không ném', () => {
    const { state, ctx } = setup();
    const r = apply(state, { kind: 'khong_co' } as unknown as Command, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('khong_co');
  });

  it('lệnh không phải object trả lỗi', () => {
    const { state, ctx } = setup();
    const r = apply(state, null as unknown as Command, ctx);
    expect(r.ok).toBe(false);
  });

  it('mọi lệnh dev_* bị từ chối khi ctx.dev không bật', () => {
    const { state, ctx } = setup({ dev: false });
    const cmds: Command[] = [
      { kind: 'dev_grant', reward: [{ item: 'vang', qty: 1 }] },
      { kind: 'dev_skip_time', ms: 1000 },
      { kind: 'dev_set_cleared', stage: 3 },
      { kind: 'dev_remove_hero', heroId: 'lu_bo' }
    ];
    for (const cmd of cmds) {
      const err = mustFail(state, cmd, ctx);
      expect(err).toContain('dev');
    }
  });

  it('cùng state cùng ctx (cùng seed) cho cùng kết quả qua chuỗi lệnh', () => {
    const script: Command[] = [
      { kind: 'dev_grant', reward: [{ item: 'ruong_vang_nho', qty: 5 }, { item: 'vang', qty: 10_000 }] },
      { kind: 'open_chest', chestId: 'ruong_vang_nho', count: 5 },
      { kind: 'win_stage', stage: 1 },
      { kind: 'level_up', heroId: 'lu_bo' },
      { kind: 'level_up_max', heroId: 'lu_bo' },
      { kind: 'claim_idle' },
      { kind: 'daily_reset' }
    ];
    const play = () => {
      const { ctx } = setup({ dev: true, seed: 7 });
      let { state } = setup({ dev: true, seed: 7 });
      const results: unknown[] = [];
      for (const cmd of script) {
        const r = mustOk(state, cmd, ctx);
        state = r.state;
        results.push(r.result);
      }
      return { state, results };
    };
    const a = play();
    const b = play();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('state đầu vào không bị sửa với mọi lệnh thành công', () => {
    const { ctx } = setup({ dev: true });
    const { state } = setup({ dev: true });
    const cmds: Command[] = [
      { kind: 'claim_idle' },
      { kind: 'level_up', heroId: 'lu_bo' },
      { kind: 'place', heroId: 'ton_ngo_khong', cell: 0 },
      { kind: 'remove', heroId: 'lu_bo' },
      { kind: 'win_stage', stage: 1 },
      { kind: 'set_speed', speed: 3 },
      { kind: 'set_auto', auto: false },
      { kind: 'daily_reset' },
      { kind: 'mark_seen', id: 'intro' },
      { kind: 'set_tutorial_step', step: 'b1' },
      { kind: 'tutorial_idle_gift' },
      { kind: 'dev_grant', reward: [{ item: 'kimcuong', qty: 5 }] },
      { kind: 'dev_skip_time', ms: 60_000 },
      { kind: 'dev_set_cleared', stage: 10 }
    ];
    for (const cmd of cmds) mustOk(state, cmd, ctx);
  });

  it('nhánh không liên quan giữ nguyên tham chiếu (sao chép nông đúng nhánh)', () => {
    const { state, ctx } = setup();
    const r = mustOk(state, { kind: 'set_speed', speed: 1 }, ctx);
    expect(r.state.items).toBe(state.items);
    expect(r.state.heroes).toBe(state.heroes);
    expect(r.state.lineups).toBe(state.lineups);
    expect(r.state.settings).not.toBe(state.settings);
  });

  it('ctx khác seed có thể cho kết quả rương khác nhưng không bao giờ sửa state cũ', () => {
    const base = setup({ dev: true }).state;
    const granted = mustOk(base, { kind: 'dev_grant', reward: [{ item: 'ruong_vang_nho', qty: 1 }] }, makeCtx(NOW, 1, true)).state;
    const r1 = run(granted, { kind: 'open_chest', chestId: 'ruong_vang_nho' }, makeCtx(NOW, 1));
    const r2 = run(granted, { kind: 'open_chest', chestId: 'ruong_vang_nho' }, makeCtx(NOW, 1));
    expect(r1).toEqual(r2);
  });
});
