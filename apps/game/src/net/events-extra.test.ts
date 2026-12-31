import { describe, expect, it } from 'vitest';
import { parseEventBoard, parseEventBoss } from './events-extra';

describe('events-extra: đọc thân route Đua Top và Boss Sự Kiện', () => {
  it('bảng bỏ dòng hỏng, giữ me', () => {
    const b = parseEventBoard({
      board: 'ev:tet@2027-02-06', top: [{ rank: 1, playerId: 'a', name: 'A', score: 50, at: 1 }, { rank: 2 }, null],
      me: { rank: 7, playerId: 'me', name: 'Tôi', score: 12, at: 2 }, updatedAt: 9
    });
    expect(b?.top.map(e => e.playerId)).toEqual(['a']);
    expect(b?.me?.rank).toBe(7);
    expect(b?.updatedAt).toBe(9);
  });

  it('bảng thiếu top là null, me lạ là null', () => {
    expect(parseEventBoard({ me: null })).toBeNull();
    expect(parseEventBoard({ top: [], me: 'x' })?.me).toBeNull();
    expect(parseEventBoard(null)).toBeNull();
  });

  it('boss kẹp pct 0 tới 100, thiếu pct thì tính từ máu', () => {
    expect(parseEventBoss({ event: 'tet', run: 'tet@x', hpMax: 200, hpLost: 50, fighters: 3 })?.pct).toBe(25);
    expect(parseEventBoss({ event: 'tet', hpMax: 1, hpLost: 9, pct: 140 })?.pct).toBe(100);
    expect(parseEventBoss({ hpMax: 1 })).toBeNull();
  });
});
