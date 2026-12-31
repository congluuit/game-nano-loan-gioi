// merge_rename đặt tên có hậu tố máy chủ, trả lượt đổi tên miễn phí, chống lặp theo mergeId.
import { describe, expect, it } from 'vitest';
import { RENAME_SEEN } from '@nxt/data';
import { MERGE_RENAME_PREFIX, mergeMailId, mergeSuffix } from '../src';
import type { Command, Ctx } from '../src';
import { renameIsFree } from '../src/reducers/profile';
import { mustFail, mustOk, setup } from './helpers';

const sys = (c: Ctx): Ctx => ({ ...c, system: true });
const cmd = (o: Partial<Extract<Command, { kind: 'merge_rename' }>> = {}): Command =>
  ({ kind: 'merge_rename', mergeId: 'merge_s2_abc', name: 'Lão Hạc.S2', ...o });

describe('merge_rename', () => {
  it('chỉ server gửi, mergeId hay tên hỏng thì từ chối', () => {
    const { state, ctx } = setup();
    expect(mustFail(state, cmd(), ctx)).toMatch(/chỉ server/);
    expect(mustFail(state, cmd({ mergeId: '' }), sys(ctx))).toMatch(/mergeId/);
    expect(mustFail(state, cmd({ name: '   ' }), sys(ctx))).toMatch(/tên/);
    expect(mustFail(state, cmd({ name: 'x'.repeat(41) }), sys(ctx))).toMatch(/tên/);
    expect(mustFail(state, cmd({ name: 'a\u0001b' }), sys(ctx))).toMatch(/tên/);
  });

  it('đặt tên mới, lượt đổi tên kế tiếp miễn phí, gọi lại cùng mergeId thì dup', () => {
    const { state: s0, ctx } = setup();
    const state = { ...s0, story: { ...s0.story, seen: [...s0.story.seen, RENAME_SEEN] } };
    expect(renameIsFree(state)).toBe(false);
    const r = mustOk(state, cmd(), sys(ctx));
    expect(r.state.profile.name).toBe('Lão Hạc.S2');
    expect(renameIsFree(r.state)).toBe(true);
    expect(r.state.story.seen).toContain(`${MERGE_RENAME_PREFIX}merge_s2_abc`);
    expect(r.state.items).toEqual(state.items);
    const again = mustOk(r.state, cmd({ name: 'Khác.S2' }), sys(ctx));
    expect(again.result.meta?.dup).toBe(true);
    expect(again.state.profile.name).toBe('Lão Hạc.S2');
  });

  it('hậu tố và mã thư', () => {
    expect(mergeSuffix('s2')).toBe('.S2');
    expect(mergeMailId('merge_s2_x', 'guild')).toBe('merge:guild:merge_s2_x');
  });
});
