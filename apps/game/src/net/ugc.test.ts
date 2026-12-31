import { describe, expect, it } from 'vitest';
import { heroOrder, ugcData } from '@nxt/data';
import { defaultContent } from '@nxt/core';
import { parseUgcItem } from './ugc';
import { cleanDraft, isSolved, newDraft, placeAt, plain, stepDone, wonKey } from '../app/components/ugc/draft';

const h = heroOrder;
const c = defaultContent(), now = Date.now();
const raw = {
  id: 'u1', title: ['a01', 'b01'], at: 1, owner: { id: 'p1', name: 'A' }, defense: [{ heroId: h[0], cell: 1 }], basket: h.slice(0, 8),
  players: 3, fun: 4, hard: 2, own: false, solved: true, tried: true, rated: false, reported: false, picked: false, state: 'open'
};

describe('Ra Đề ở máy người chơi', () => {
  it('đọc một đề, bỏ đề hỏng và đề có tướng lạ, không mang thêm trường khác', () => {
    expect(parseUgcItem({ ...raw, solution: [{ heroId: h[0], cell: 0 }] })).toEqual(raw);
    expect(parseUgcItem({ ...raw, basket: ['tuong_doi_sau'] })).toBeNull();
    expect(parseUgcItem({ ...raw, title: 'x' })).toBeNull();
    expect(parseUgcItem(null)).toBeNull();
  });

  it('đặt tướng: ô có người thì đổi chỗ, đội đủ thì không nhận thêm', () => {
    const two = [{ heroId: 'a', cell: 0 }, { heroId: 'b', cell: 4 }];
    expect(placeAt(two, 'a', 4, 2)).toEqual(expect.arrayContaining([{ heroId: 'a', cell: 4 }, { heroId: 'b', cell: 0 }]));
    expect(placeAt(two, 'c', 8, 2)).toBeNull();
    expect(placeAt(two, 'c', 4, 2)).toEqual([{ heroId: 'a', cell: 0 }, { heroId: 'c', cell: 4 }]);
  });

  it('bản nháp: dọn dữ liệu lạ, đổi đề sau khi thắng thì phải giải lại', () => {
    const d = cleanDraft({
      ...newDraft(), basket: [...h.slice(0, 8), 'la'], team: [{ heroId: h[0], cell: 0 }, { heroId: h[20], cell: 1 }, { heroId: h[1], cell: 0 }],
      defense: [{ heroId: h[9], cell: 0 }, { heroId: h[10], cell: 1 }, { heroId: h[11], cell: 99 }]
    }, c, now)!;
    expect(d.basket).toHaveLength(ugcData.basket);
    expect(d.team).toEqual([{ heroId: h[0], cell: 0 }]);
    expect(d.defense).toHaveLength(2);
    expect(stepDone(d, 'defense', c, now)).toBe(false);
    expect(stepDone(d, 'basket', c, now)).toBe(true);
    const won = { ...d, won: wonKey(d, c) };
    expect(isSolved(won, c)).toBe(true);
    expect(isSolved({ ...won, defense: [...won.defense, { heroId: h[12]!, cell: 5 }] }, c)).toBe(false);
    expect(cleanDraft('x', c, now)).toBeNull();
    expect(plain(' Đường Tăng ')).toBe('duong tang');
  });
});
