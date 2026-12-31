// Bus sự kiện (bước 0): eventsOf suy sự kiện từ lệnh, apply trả result.events đầy đủ.
import { describe, expect, it } from 'vitest';
import { questData } from '@nxt/data';
import { CLIENT_EVENTS, eventMatches, GAME_EVENTS } from '../src';
import { mustOk, setup } from './helpers';

describe('bus sự kiện', () => {
  it('win_stage phát stage_cleared có chương, lần đầu, boss', () => {
    const { state, ctx } = setup();
    const r = mustOk(state, { kind: 'win_stage', stage: 1 }, ctx);
    expect(r.result.events).toEqual([{ type: 'stage_cleared', n: 1, tags: { stage: 1, first: true, chapter: 1, boss: false } }]);
  });

  it('lệnh không có sự kiện thì result không có trường events', () => {
    const { state, ctx } = setup();
    const r = mustOk(state, { kind: 'set_speed', speed: 1 }, ctx);
    expect(r.result.events).toBeUndefined();
  });

  it('daily_reset chỉ phát day_started khi sang ngày thật', () => {
    const { state, ctx } = setup();
    const first = mustOk(state, { kind: 'daily_reset' }, ctx);
    expect(first.result.events?.map(e => e.type)).toEqual(['day_started']);
    const again = mustOk(first.state, { kind: 'daily_reset' }, ctx);
    expect(again.result.events).toBeUndefined();
  });

  it('eventMatches so filter với tags', () => {
    const e = { type: 'battle_end' as const, n: 1, tags: { mode: 'campaign', win: true, flawless: false } };
    expect(eventMatches(e, 'battle_end')).toBe(true);
    expect(eventMatches(e, 'battle_end', { win: true })).toBe(true);
    expect(eventMatches(e, 'battle_end', { win: true, flawless: true })).toBe(false);
    expect(eventMatches(e, 'stage_cleared')).toBe(false);
  });

  it('mọi event trong dữ liệu nhiệm vụ là loại có thật', () => {
    const conds = [...questData.daily, ...questData.achievements, ...questData.company];
    for (const c of conds) if (c.event) expect(GAME_EVENTS, c.id).toContain(c.event);
    for (const e of CLIENT_EVENTS) expect(GAME_EVENTS).toContain(e);
    expect(new Set(GAME_EVENTS).size).toBe(GAME_EVENTS.length);
  });
});
