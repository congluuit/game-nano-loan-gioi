// Ba khuôn sự kiện: dữ liệu bàn cờ, bộ tranh, câu rao; sự kiện đi kèm lễ; lỗi khi admin nhập sai.
import { describe, expect, it } from 'vitest';
import {
  content, items, eventById, eventGameErrors, eventGamesData, eventGamesText, eventsData, holidaysData, isEventGameKind, itemDef, validateEventGames
} from '../src';
import type { EventDef, EventGame } from '../src';

const itemOk = (id: string) => id in items;
const heroIds = Object.keys(content.heroes);
const game = (id: string): Pick<EventDef, 'kind' | 'game'> => { const e = eventById(id)!; return { kind: e.kind, game: e.game }; };

describe('dữ liệu ba khuôn', () => {
  it('hợp lệ; sửa hỏng thì báo', () => {
    expect(validateEventGames(heroIds)).toEqual([]);
    const cells = [...eventGamesData.horse.cells];
    cells[1] = 'back';
    expect(validateEventGames(heroIds, { ...eventGamesData, horse: { ...eventGamesData.horse, cells } }).join()).toContain('lùi quá chuồng');
    expect(validateEventGames(heroIds, eventGamesData, { ...eventGamesText, loto: eventGamesText.loto.slice(1) }).join()).toContain('40 câu rao');
    expect(validateEventGames(heroIds, { ...eventGamesData, sets: { x: { frame: 'vang', pictures: ['vang'] } } }).join()).toContain('cần 4 bức');
  });

  it('40 câu rao đều gọi tên một tướng, không trùng câu', () => {
    for (const v of eventGamesText.loto) expect(`${v.a} ${v.b}`.toLowerCase(), v.hero).toContain(content.heroes[v.hero]!.name.toLowerCase());
    expect(new Set(eventGamesText.loto.map(v => v.a)).size).toBe(40);
  });
});

describe('sự kiện đi kèm lễ', () => {
  const KIND: Record<string, string> = { tet: 'loto', trung_thu: 'loto', thieu_nhi: 'ca_ngua', mua_he: 'ca_ngua', dien_anh_30_4: 'ghep_tranh', dien_anh_2_9: 'ghep_tranh', ong_tao: 'ghep_tranh' };

  it('bảy lễ có trò chơi, chạy đúng ngày giờ của lễ, lễ gốc không bị đụng', () => {
    expect(Object.fromEntries(holidaysData.holidays.flatMap(h => (h.game ? [[h.id, h.game.kind]] : [])))).toEqual(KIND);
    for (const [id, kind] of Object.entries(KIND)) {
      const main = eventById(`${id}_2027`)!;
      const e = eventById(`${id}_2027_${kind}`)!;
      expect(e).toMatchObject({ kind, start: main.start, end: main.end, gameOf: main.id });
      expect(isEventGameKind(main.kind)).toBe(false);
      expect(main.game).toBeUndefined();
    }
    expect(eventsData.events.filter(e => e.gameOf && !eventById(e.gameOf))).toEqual([]);
  });

  it('không lễ nào bán lượt bằng Kim Cương', () => {
    for (const e of eventsData.events) if (e.game?.buy) expect(e.game.buy.item).not.toBe('kimcuong');
  });
});

describe('soát sự kiện admin nhập', () => {
  const loto = game('tet_2027_loto'), horse = game('mua_he_2027_ca_ngua'), pic = game('ong_tao_2027_ghep_tranh');
  const errs = (e: Pick<EventDef, 'kind' | 'game'>, patch: Partial<EventGame>) => eventGameErrors({ ...e, game: { ...e.game!, ...patch } }, itemOk).join();

  it('mẫu có sẵn đều đạt', () => {
    for (const e of [loto, horse, pic]) expect(eventGameErrors(e, itemOk)).toEqual([]);
    expect(eventGameErrors({ kind: 'points' }, itemOk)).toEqual([]);
  });

  it('từng chỗ sai đều bị chặn', () => {
    expect(eventGameErrors({ kind: 'loto' }, itemOk)).toHaveLength(1);
    expect(eventGameErrors({ kind: 'points', game: loto.game }, itemOk)).toHaveLength(1);
    expect(errs(loto, { buy: { item: 'kimcuong', qty: 5, daily: 1 } })).toContain('Kim Cương');
    expect(errs(loto, { buy: { item: 'xu_tet', qty: 0, daily: 1 } })).toContain('game.buy');
    expect(errs(loto, { turns: { rules: [], daily: 6, start: 3 } })).toContain('rules');
    expect(errs(loto, { turns: { ...loto.game!.turns, daily: 99 } })).toContain('daily');
    expect(errs(loto, { small: [{ item: 'khong_co', qty: 1 }] })).toContain('small');
    expect(errs(loto, { big: [] })).toContain('big');
    expect(errs(loto, { chest: loto.game!.small })).toContain('chest');
    expect(errs(horse, { chest: undefined })).toContain('chest');
    expect(eventGameErrors({ ...horse, points: { rules: [], milestones: [] } }, itemOk).join()).toContain('bảng điểm');
    expect(errs(pic, { set: 'la' })).toContain('bộ tranh');
    expect(errs(pic, { perBag: 0 })).toContain('perBag');
    expect(errs(pic, { big: [pic.game!.small, pic.game!.small] })).toContain('một phần thưởng');
    expect(errs(loto, { set: 'ong_tao' })).toContain('Ghép Tranh');
  });
});
