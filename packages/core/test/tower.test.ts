import { describe, expect, it } from 'vitest';
import { factionTowerFloor, MAIN_TOWER, towerFloor } from '@nxt/data';
import { apply, itemSources, makeCtx, towerView } from '../src';
import type { PlayerState, Slot } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, run, setup } from './helpers';

// 10:00 giờ game là Chủ Nhật (mọi Tháp Phe mở); MONDAY là thứ Hai (chỉ Tháp Phe Tam Quốc mở).
const MONDAY = NOW + 24 * 3600_000;
const DEFAULT_CELLS: Slot[] = [
  { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 4 },
  { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
];
/** Cùng đội nhưng hàng sau đủ ba ô 6, 7, 8 (Trường Xà Trận). */
const ROW_CELLS: Slot[] = [
  { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 6 },
  { heroId: 'chu_du', cell: 7 }, { heroId: 'luu_bi', cell: 8 }
];
const TAMQUOC: Slot[] = [
  { heroId: 'lu_bo', cell: 1 }, { heroId: 'tao_thao', cell: 0 }, { heroId: 'gia_cat_luong', cell: 4 },
  { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
];

/** State đã qua ải cleared, đội tháp chính main, đội Tháp Tam Quốc tq. */
function ready(state: PlayerState, opts: { cleared?: number; main?: Slot[]; tq?: Slot[]; floor?: number; tqFloor?: number } = {}): PlayerState {
  return {
    ...state,
    campaign: { ...state.campaign, cleared: opts.cleared ?? 300 },
    lineups: { ...state.lineups, tower: opts.main ?? DEFAULT_CELLS },
    tower: {
      ...state.tower, floor: opts.floor ?? 0,
      factionFloors: opts.tqFloor === undefined ? {} : { tamquoc: opts.tqFloor },
      factionLineups: { tamquoc: opts.tq ?? TAMQUOC }
    }
  };
}

const qty = (s: PlayerState, item: string) => s.items[item] ?? 0;

describe('tower_win: tháp chính', () => {
  const { state, ctx } = setup();

  it('thắng tầng 1: tầng đã qua 1, nhận thưởng tầng, meta.floor, meta.milestone, sự kiện tower_floor', () => {
    const s = ready(state);
    const r = mustOk(s, { kind: 'tower_win', tower: MAIN_TOWER, floor: 1 }, ctx);
    expect(r.state.tower.floor).toBe(1);
    expect(r.result.reward).toEqual(towerFloor(1).reward);
    expect(r.result.cost).toEqual([]);
    expect(r.result.meta).toEqual({ floor: 1, milestone: false });
    for (const x of towerFloor(1).reward) expect(qty(r.state, x.item), x.item).toBe(qty(s, x.item) + x.qty);
    expect(qty(r.state, 'kimcuong') - qty(s, 'kimcuong')).toBe(20);
    expect(qty(r.state, 'xu_thap')).toBeGreaterThan(0);
    expectNoNegative(r.state);
    expect(r.result.events).toContainEqual(expect.objectContaining({ type: 'tower_floor', n: 1, tags: { tower: MAIN_TOWER, floor: 1, milestone: false } }));
  });

  it('tầng mốc: thưởng đã gộp rương mốc, meta.milestone; từ tầng 50 có Linh Thức Tỉnh', () => {
    const r10 = mustOk(ready(state, { floor: 9 }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 10 }, ctx);
    expect(r10.result.meta).toEqual({ floor: 10, milestone: true });
    expect(r10.result.reward).toEqual(towerFloor(10).reward);
    expect(r10.result.reward.find(x => x.item === 'da_dotpha')!.qty).toBeGreaterThan(0);
    expect(r10.result.reward.some(x => x.item === 'linh_thucthinh')).toBe(false);
    expect(r10.result.reward.find(x => x.item === 'xu_thap')!.qty).toBeGreaterThan(towerFloor(9).reward.find(x => x.item === 'xu_thap')!.qty);
    // Tầng 50 thuộc khoảng tối đa 4 tướng: bỏ Lưu Bị.
    const four = DEFAULT_CELLS.slice(0, 4);
    const r50 = mustOk(ready(state, { floor: 49, main: four }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 50 }, ctx);
    expect(r50.result.reward.find(x => x.item === 'linh_thucthinh')!.qty).toBeGreaterThan(0);
  });

  it('sai tầng: phải đúng tầng đã qua + 1, số nguyên', () => {
    const s = ready(state, { floor: 3 });
    expect(mustFail(s, { kind: 'tower_win', tower: MAIN_TOWER, floor: 5 }, ctx)).toContain('tầng 4');
    expect(mustFail(s, { kind: 'tower_win', tower: MAIN_TOWER, floor: 3 }, ctx)).toContain('tầng 4');
    expect(mustFail(s, { kind: 'tower_win', tower: MAIN_TOWER, floor: 4.5 }, ctx)).toContain('tầng 4');
    expect(mustFail(s, { kind: 'tower_win', tower: MAIN_TOWER, floor: Number.NaN }, ctx)).toContain('tầng 4');
  });

  it('chưa mở khóa (chưa qua ải 2-10), tháp lạ', () => {
    expect(mustFail(ready(state, { cleared: 39 }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 1 }, ctx)).toContain('2-10');
    mustOk(ready(state, { cleared: 40 }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 1 }, ctx);
    expect(mustFail(ready(state), { kind: 'tower_win', tower: 'khong_co', floor: 1 }, ctx)).toContain('khong_co');
  });

  it('đội rỗng thì từ chối', () => {
    expect(mustFail(ready(state, { main: [] }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 1 }, ctx)).toContain('Chưa xếp');
  });

  it('vi phạm luật của tầng: tầng 11 bắt Trường Xà, tầng 21 cấm hồi máu, tầng 31 cấm Tam Quốc, tầng 41 tối đa 4 tướng', () => {
    expect(mustFail(ready(state, { floor: 10 }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 11 }, ctx)).toContain('Trường Xà');
    mustOk(ready(state, { floor: 10, main: ROW_CELLS }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 11 }, ctx);
    expect(mustFail(ready(state, { floor: 20 }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 21 }, ctx)).toContain('Lưu Bị');
    const noHealer = DEFAULT_CELLS.map(x => (x.heroId === 'luu_bi' ? { heroId: 'ton_ngo_khong', cell: 8 } : x));
    mustOk(ready(state, { floor: 20, main: noHealer }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 21 }, ctx);
    expect(mustFail(ready(state, { floor: 30, main: noHealer }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 31 }, ctx)).toContain('Tam Quốc');
    const noTq: Slot[] = [
      { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'thanh_giong', cell: 1 }, { heroId: 'ton_ngo_khong', cell: 4 },
      { heroId: 'duong_tang', cell: 6 }, { heroId: 'vo_tong', cell: 2 }
    ];
    mustOk(ready(state, { floor: 30, main: noTq }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 31 }, ctx);
    expect(mustFail(ready(state, { floor: 40 }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 41 }, ctx)).toContain('tối đa 4');
  });

  it('không âm, đầu vào không đổi, cùng state cùng ctx cùng kết quả', () => {
    const s = ready(state, { floor: 9 });
    const cmd = { kind: 'tower_win', tower: MAIN_TOWER, floor: 10 } as const;
    const a = run(s, cmd, makeCtx(NOW, 1));
    const b = run(s, cmd, makeCtx(NOW, 1));
    const c = run(s, cmd, makeCtx(NOW, 999));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    // Tầng sinh tất định, không dùng ctx.rng: hạt giống khác vẫn cùng kết quả.
    expect(JSON.stringify(a)).toBe(JSON.stringify(c));
    if (a.ok) expectNoNegative(a.state);
  });

  it('leo liên tiếp 25 tầng với đội đổi theo luật, tầng đã qua và Trang Thiên Thư cộng dồn đúng', () => {
    let s = ready(state);
    let xu = qty(s, 'xu_thap');
    const noHealerRow: Slot[] = [
      { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 6 },
      { heroId: 'chu_du', cell: 7 }, { heroId: 'ton_ngo_khong', cell: 8 }
    ];
    for (let f = 1; f <= 25; f++) {
      const r = mustOk({ ...s, lineups: { ...s.lineups, tower: noHealerRow } }, { kind: 'tower_win', tower: MAIN_TOWER, floor: f }, ctx);
      xu += towerFloor(f).reward.find(x => x.item === 'xu_thap')!.qty;
      s = r.state;
    }
    expect(s.tower.floor).toBe(25);
    expect(qty(s, 'xu_thap')).toBe(xu);
  });
});

describe('tower_win: Tháp Phe', () => {
  const { state, ctx } = setup();
  const monday = makeCtx(MONDAY, 42);

  it('chưa mở khóa (ải 5-30) thì từ chối', () => {
    expect(mustFail(ready(state, { cleared: 149 }), { kind: 'tower_win', tower: 'tamquoc', floor: 1 }, ctx)).toContain('5-30');
  });

  it('mở theo ngày game: Chủ Nhật mở mọi tháp, thứ Hai chỉ Tam Quốc', () => {
    const thanma: Slot[] = [{ heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'ton_ngo_khong', cell: 1 }, { heroId: 'duong_tang', cell: 4 }];
    const s = { ...ready(state), tower: { ...ready(state).tower, factionLineups: { tamquoc: TAMQUOC, thanma } } };
    mustOk(s, { kind: 'tower_win', tower: 'thanma', floor: 1 }, ctx);
    expect(mustFail(s, { kind: 'tower_win', tower: 'thanma', floor: 1 }, monday)).toContain('thứ Ba');
    mustOk(s, { kind: 'tower_win', tower: 'tamquoc', floor: 1 }, monday);
    // Mốc ngày là 05:00 giờ game: 04:00 thứ Hai (21:00 UTC Chủ Nhật) vẫn là Chủ Nhật.
    mustOk(s, { kind: 'tower_win', tower: 'thanma', floor: 1 }, makeCtx(Date.UTC(2026, 10, 1, 21, 0, 0), 1));
  });

  it('thắng: tầng của phe tăng, tháp chính không đổi, thưởng có Trang Thiên Thư; tầng 5 có mảnh tướng phe, tầng 10 Phù Phe', () => {
    const r = mustOk(ready(state), { kind: 'tower_win', tower: 'tamquoc', floor: 1 }, ctx);
    expect(r.state.tower.factionFloors['tamquoc']).toBe(1);
    expect(r.state.tower.floor).toBe(0);
    expect(r.result.reward).toEqual(factionTowerFloor('tamquoc', 1)!.reward);
    expect(r.result.reward.some(x => x.item === 'xu_thap')).toBe(true);
    const r5 = mustOk(ready(state, { tqFloor: 4 }), { kind: 'tower_win', tower: 'tamquoc', floor: 5 }, ctx);
    const shard = r5.result.reward.find(x => x.item.startsWith('manh_'))!;
    expect(ctx.content.sim.heroes[shard.item.slice(5)]!.faction).toBe('tamquoc');
    expect(qty(r5.state, shard.item)).toBe(qty(state, shard.item) + shard.qty);
    const r10 = mustOk(ready(state, { tqFloor: 9 }), { kind: 'tower_win', tower: 'tamquoc', floor: 10 }, ctx);
    expect(r10.result.meta).toEqual({ floor: 10, milestone: true });
    expect(r10.result.reward.some(x => x.item === 'phu_phe')).toBe(true);
  });

  it('đội lẫn tướng phe khác vi phạm luật chỉ dùng phe; đội rỗng từ chối', () => {
    const mixed = TAMQUOC.map(x => (x.heroId === 'tao_thao' ? { heroId: 'tru_bat_gioi', cell: 0 } : x));
    expect(mustFail(ready(state, { tq: mixed }), { kind: 'tower_win', tower: 'tamquoc', floor: 1 }, ctx)).toContain('Trư Bát Giới');
    expect(mustFail(ready(state, { tq: [] }), { kind: 'tower_win', tower: 'tamquoc', floor: 1 }, ctx)).toContain('Chưa xếp');
  });

  it('sai tầng và leo hết 100 tầng', () => {
    expect(mustFail(ready(state, { tqFloor: 7 }), { kind: 'tower_win', tower: 'tamquoc', floor: 9 }, ctx)).toContain('tầng 8');
    const top = ctx.content.factionTowers.floors;
    mustOk(ready(state, { tqFloor: top - 1 }), { kind: 'tower_win', tower: 'tamquoc', floor: top }, ctx);
    expect(mustFail(ready(state, { tqFloor: top }), { kind: 'tower_win', tower: 'tamquoc', floor: top + 1 }, ctx)).toContain('leo hết');
  });
});

describe('dev_set_tower', () => {
  const { state } = setup();
  const dev = makeCtx(NOW, 1, true);

  it('chỉ chạy ở bản dev', () => {
    expect(mustFail(state, { kind: 'dev_set_tower', tower: MAIN_TOWER, floor: 5 }, makeCtx(NOW, 1))).toContain('dev');
  });

  it('đặt tầng tháp chính (không trần) và Tháp Phe (0 đến số tầng)', () => {
    const r = mustOk(state, { kind: 'dev_set_tower', tower: MAIN_TOWER, floor: 250 }, dev);
    expect(r.state.tower.floor).toBe(250);
    expect(r.result.meta).toEqual({ floor: 250 });
    const f = mustOk(r.state, { kind: 'dev_set_tower', tower: 'datviet', floor: 100 }, dev);
    expect(f.state.tower.factionFloors['datviet']).toBe(100);
    expect(f.state.tower.floor).toBe(250);
    expect(mustOk(f.state, { kind: 'dev_set_tower', tower: 'datviet', floor: 0 }, dev).state.tower.factionFloors['datviet']).toBe(0);
  });

  it('từ chối tầng âm, lẻ, vượt số tầng Tháp Phe, tháp lạ', () => {
    expect(mustFail(state, { kind: 'dev_set_tower', tower: MAIN_TOWER, floor: -1 }, dev)).toContain('0');
    expect(mustFail(state, { kind: 'dev_set_tower', tower: MAIN_TOWER, floor: 1.5 }, dev)).toContain('0');
    expect(mustFail(state, { kind: 'dev_set_tower', tower: 'tamquoc', floor: 101 }, dev)).toContain('100');
    expect(mustFail(state, { kind: 'dev_set_tower', tower: 'khong_co', floor: 1 }, dev)).toContain('khong_co');
  });
});

describe('towerView sau lệnh', () => {
  const { state, ctx } = setup();
  const opts = { now: NOW, content: ctx.content };

  it('tầng kế, luật, vi phạm, đánh được khớp với tower_win', () => {
    const s = ready(state, { floor: 10 });
    const v = towerView(s, opts);
    expect(v.main.floor).toBe(10);
    expect(v.main.next!.floor).toBe(11);
    expect(v.main.canFight).toBe(false);
    expect(v.main.violations.join(' ')).toContain('Trường Xà');
    const ok = towerView(ready(state, { floor: 10, main: ROW_CELLS }), opts);
    expect(ok.main.canFight).toBe(true);
    const r = apply(ready(state, { floor: 10, main: ROW_CELLS }), { kind: 'tower_win', tower: MAIN_TOWER, floor: 11 }, ctx);
    expect(r.ok).toBe(true);
  });

  it('Tháp Phe đóng hôm nay thì lock ghi ngày mở, leo hết thì next null', () => {
    const v = towerView(ready(state, { tqFloor: 100 }), { now: MONDAY, content: ctx.content });
    const tq = v.factions.find(t => t.id === 'tamquoc')!;
    expect(tq.open).toBe(true);
    expect(tq.next).toBeNull();
    expect(tq.canFight).toBe(false);
    const tm = v.factions.find(t => t.id === 'thanma')!;
    expect(tm.open).toBe(false);
    expect(tm.lock).toContain('thứ Ba');
  });
});

describe('itemSources: nguồn tháp', () => {
  const { state, ctx } = setup();
  const c = ctx.content;

  it('Trang Thiên Thư có tháp chính và Tháp Phe; Phù Phe có Tháp Phe; mảnh tướng phe có Tháp Phe sau chiêu mộ', () => {
    const xu = itemSources('xu_thap', state, c);
    expect(xu.some(s => s.kind === 'tower' && s.id === MAIN_TOWER && s.feature === 'tower')).toBe(true);
    expect(xu.some(s => s.kind === 'tower' && s.id === 'faction' && s.feature === 'tower_faction')).toBe(true);
    expect(itemSources('phu_phe', state, c).some(s => s.kind === 'tower' && s.id === 'faction')).toBe(true);
    expect(itemSources('linh_thucthinh', state, c).some(s => s.kind === 'tower' && s.id === MAIN_TOWER)).toBe(true);
    const shard = itemSources('manh_lu_bo', state, c);
    expect(shard[0]!.kind).toBe('summon');
    expect(shard.some(s => s.kind === 'tower' && s.id === 'faction')).toBe(true);
    // Tướng chỉ có ở banner giới hạn không rơi mảnh ở Tháp Phe.
    for (const id of c.gacha.limitedOnly) expect(itemSources(`manh_${id}`, state, c).some(s => s.kind === 'tower')).toBe(false);
  });
});
