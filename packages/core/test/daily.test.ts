import { describe, expect, it } from 'vitest';
import { economy } from '@nxt/data';
import { makeCtx } from '../src';
import { dayKey } from '../src/reducers/daily';
import { mustFail, mustOk, setup } from './helpers';

const VN = economy.daily;
/** Mili giây epoch của một giờ địa phương theo utcOffsetHours. */
const local = (y: number, m: number, d: number, h: number, min: number) =>
  Date.UTC(y, m - 1, d, h, min) - VN.utcOffsetHours * 3_600_000;

describe('dayKey', () => {
  it('04:59 và 05:01 giờ Việt Nam ra hai ngày khác nhau', () => {
    expect(VN.resetHour).toBe(5);
    expect(dayKey(local(2026, 11, 1, 4, 59), VN)).toBe('2026-10-31');
    expect(dayKey(local(2026, 11, 1, 5, 1), VN)).toBe('2026-11-01');
    expect(dayKey(local(2026, 11, 1, 5, 0), VN)).toBe('2026-11-01');
  });

  it('05:00 giờ Việt Nam là 22:00 UTC hôm trước, vẫn tính là ngày mới', () => {
    expect(dayKey(Date.UTC(2026, 9, 31, 22, 0), VN)).toBe('2026-11-01');
    expect(dayKey(Date.UTC(2026, 9, 31, 21, 59), VN)).toBe('2026-10-31');
  });

  it('cuối ngày 23:59 vẫn thuộc ngày đó, qua năm đúng', () => {
    expect(dayKey(local(2026, 11, 1, 23, 59), VN)).toBe('2026-11-01');
    expect(dayKey(local(2027, 1, 1, 3, 0), VN)).toBe('2026-12-31');
    expect(dayKey(local(2027, 1, 1, 5, 0), VN)).toBe('2027-01-01');
  });

  it('tôn trọng cấu hình múi giờ và giờ reset khác', () => {
    const cfg = { resetHour: 0, utcOffsetHours: 0 };
    expect(dayKey(Date.UTC(2026, 0, 1, 0, 0), cfg)).toBe('2026-01-01');
    expect(dayKey(Date.UTC(2025, 11, 31, 23, 59), cfg)).toBe('2025-12-31');
  });
});

describe('daily_reset', () => {
  it('lần đầu (date rỗng) đổi sang ngày hiện tại, meta.changed true', () => {
    const { state, ctx } = setup();
    expect(state.daily.date).toBe('');
    const r = mustOk(state, { kind: 'daily_reset' }, ctx);
    expect(r.state.daily.date).toBe(dayKey(ctx.now, VN));
    expect(r.result.meta?.['changed']).toBe(true);
  });

  it('cùng ngày thì không đổi gì, counters giữ nguyên', () => {
    const { state, ctx } = setup();
    const first = mustOk(state, { kind: 'daily_reset' }, ctx).state;
    const withCounters = { ...first, daily: { ...first.daily, counters: { quay: 3 } } };
    const r = mustOk(withCounters, { kind: 'daily_reset' }, makeCtx(ctx.now + 60_000, 1));
    expect(r.result.meta?.['changed']).toBe(false);
    expect(r.state.daily.counters).toEqual({ quay: 3 });
    expect(r.state.daily).toBe(withCounters.daily);
  });

  it('qua mốc 05:00 thì đổi ngày và xóa counters', () => {
    const before = local(2026, 11, 1, 4, 59);
    const after = local(2026, 11, 1, 5, 1);
    const { state } = setup({ now: before });
    const s1 = mustOk(state, { kind: 'daily_reset' }, makeCtx(before, 1)).state;
    const withCounters = { ...s1, daily: { ...s1.daily, counters: { quay: 3 } } };
    const r = mustOk(withCounters, { kind: 'daily_reset' }, makeCtx(after, 1));
    expect(r.result.meta?.['changed']).toBe(true);
    expect(r.state.daily.date).toBe('2026-11-01');
    expect(r.state.daily.counters).toEqual({});
    expect(withCounters.daily.counters).toEqual({ quay: 3 });
  });
});

describe('mark_seen và set_tutorial_step', () => {
  it('mark_seen thêm id một lần, không trùng', () => {
    const { state, ctx } = setup();
    const a = mustOk(state, { kind: 'mark_seen', id: 'c1_intro' }, ctx);
    expect(a.state.story.seen).toEqual(['c1_intro']);
    expect(a.result.meta?.['changed']).toBe(true);
    const b = mustOk(a.state, { kind: 'mark_seen', id: 'c1_intro' }, ctx);
    expect(b.state.story.seen).toEqual(['c1_intro']);
    expect(b.result.meta?.['changed']).toBe(false);
    expect(state.story.seen).toEqual([]);
  });

  it('mark_seen từ chối id rỗng', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'mark_seen', id: '' }, ctx);
  });

  it('set_tutorial_step đặt chuỗi hoặc null', () => {
    const { state, ctx } = setup();
    const a = mustOk(state, { kind: 'set_tutorial_step', step: 'xep_tran' }, ctx);
    expect(a.state.story.tutorialStep).toBe('xep_tran');
    const b = mustOk(a.state, { kind: 'set_tutorial_step', step: null }, ctx);
    expect(b.state.story.tutorialStep).toBeNull();
    mustFail(state, { kind: 'set_tutorial_step', step: 5 as unknown as string }, ctx);
  });

  it('set_tutorial_step với done đổi cờ tutorialDone, bỏ trống thì giữ cờ cũ', () => {
    const { state, ctx } = setup();
    expect(state.story.tutorialDone).toBe(false);
    const a = mustOk(state, { kind: 'set_tutorial_step', step: 'b2' }, ctx);
    expect(a.state.story.tutorialDone).toBe(false);
    const b = mustOk(a.state, { kind: 'set_tutorial_step', step: null, done: true }, ctx);
    expect(b.state.story.tutorialDone).toBe(true);
    expect(b.state.story.tutorialStep).toBeNull();
    const c = mustOk(b.state, { kind: 'set_tutorial_step', step: 'b3' }, ctx);
    expect(c.state.story.tutorialDone).toBe(true);
    mustFail(state, { kind: 'set_tutorial_step', step: null, done: 'x' as unknown as boolean }, ctx);
  });
});
