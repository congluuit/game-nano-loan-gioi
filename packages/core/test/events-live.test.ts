// Sự kiện: lịch tuần xoay vòng và cố định, điểm theo bus sự kiện, dọn tiến độ quá hạn, bốn lệnh,
// tăng thưởng gắn vào phó bản, Tinh Anh, rương, Chợ Đen, câu đố.
import { describe, expect, it } from 'vitest';
import { eliteIdsOf, eliteStage, eventsData, mergeReward } from '@nxt/data';
import type { EventsData } from '@nxt/data';
import {
  activeEvents, eventDropMult, eventFreeRefresh, eventPuzzleMult, eventShopDiscount, eventsView, freshState, GAME_EVENTS, makeCtx,
  puzzleView, shopView
} from '../src';
import type { Ctx, GameContent, GameEvent, PlayerState } from '../src';
import { trackEventPoints } from '../src/reducers/events';
import { expectNoNegative, mustFail, mustOk, withItems } from './helpers';

const DAY = 24 * 3600_000;
const WEEK = 7 * DAY;
/** Mốc giờ Việt Nam (+07). */
const vn = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+07:00`);
/** Trưa thứ Hai tuần game thứ k kể từ epoch 2026-11-02. */
const week = (k: number, extra = 0) => vn('2026-11-02') + k * WEEK + extra;
/** Thứ Hai (YYYY-MM-DD) của tuần game thứ k. */
const mondayOf = (k: number) => new Date(week(k)).toISOString().slice(0, 10);

const ctxAt = (now: number, opts: { dev?: boolean; seed?: number; content?: GameContent } = {}): Ctx => {
  const x = makeCtx(now, opts.seed ?? 42, opts.dev ?? false);
  return opts.content ? { ...x, content: opts.content } : x;
};
const withEvents = (patch: Partial<EventsData>): GameContent => {
  const c = makeCtx(0).content;
  return { ...c, events: { ...c.events, ...patch } };
};

/** Người chơi đã qua 200 ải (mọi tính năng mở). */
function player(now: number, cleared = 200): PlayerState {
  const s = freshState(now);
  return { ...s, campaign: { ...s.campaign, cleared } };
}
const pts = (s: PlayerState, id: string) => s.events[id]?.points ?? 0;
const ids = (now: number) => activeEvents(now, makeCtx(now).content).map(r => r.def.id);

describe('lịch sự kiện', () => {
  it('trước epoch không có sự kiện tuần; tuần 0 mở đúng thứ Hai 05:00', () => {
    expect(ids(vn('2026-11-01'))).toEqual(['ra_mat_na_tra']);
    expect(ids(vn('2026-11-02', '04:59'))).toEqual(['ra_mat_na_tra']);
    const r = activeEvents(vn('2026-11-02', '05:00'), makeCtx(0).content)[0]!;
    expect(r.def.id).toBe('tuan_ruong');
    expect(r.run).toBe('tuan_ruong@2026-11-02');
    expect(r.startAt).toBe(vn('2026-11-02', '05:00'));
    expect(r.endAt).toBe(vn('2026-11-09', '05:00'));
  });

  it('xoay vòng đúng qua một vòng, tuần sau vòng là lượt mới của sự kiện đầu', () => {
    // Độ dài vòng lấy từ dữ liệu (đổi vòng), không chép cứng.
    const rot = makeCtx(0).content.events.weekly.rotation;
    const ks = Array.from({ length: rot.length + 1 }, (_, k) => k);
    const runs = ks.map(k => activeEvents(week(k, 2 * DAY), makeCtx(0).content).find(r => !r.def.start && !r.def.repeat)!);
    expect(runs.map(r => r.def.id)).toEqual(ks.map(k => rot[k % rot.length]));
    const last = runs[rot.length]!;
    expect(last.run).toBe(`${rot[0]}@${mondayOf(rot.length)}`);
    expect(runs[0]!.run).not.toBe(last.run);
    // Chủ nhật 23:00 vẫn thuộc tuần cũ, thứ Hai 05:00 mới sang.
    expect(ids(vn('2026-11-09', '04:59'))).toContain('tuan_ruong');
    expect(ids(vn('2026-11-09', '05:00'))).toContain('tuan_cho_den');
  });

  it('sự kiện cố định chạy [start, end)', () => {
    expect(ids(vn('2026-11-01', '04:59'))).toEqual([]);
    expect(ids(vn('2026-11-15', '04:59'))).toContain('ra_mat_na_tra');
    expect(ids(vn('2026-11-15', '05:00'))).not.toContain('ra_mat_na_tra');
    const tet = activeEvents(vn('2027-02-03', '05:00'), makeCtx(0).content).find(r => r.def.id === 'tet_2027')!;
    expect(tet.run).toBe('tet_2027@2027-02-03');
  });

  it('mọi rules[].event là GameEventType có thật', () => {
    for (const e of eventsData.events) for (const r of e.points?.rules ?? []) expect(GAME_EVENTS, `${e.id}: ${r.event}`).toContain(r.event);
  });
});

describe('điểm sự kiện theo bus', () => {
  const ev = (type: GameEvent['type'], n = 1, tags?: GameEvent['tags']): GameEvent => ({ type, n, ...(tags ? { tags } : {}) });

  it('cộng điểm qua apply khi tính năng mở và sự kiện đang chạy', () => {
    const now = week(3);
    const cmd = { kind: 'battle_end' as const, mode: 'campaign' as const, win: true, lost: 0, damage: 100 };
    const r = mustOk(player(now), cmd, ctxAt(now));
    expect(pts(r.state, 'tuan_tran_phap')).toBe(2);
    expect(r.state.events['tuan_tran_phap']!.run).toBe('tuan_tran_phap@2026-11-23');
    // Thua không khớp filter.
    expect(pts(mustOk(r.state, { ...cmd, win: false }, ctxAt(now)).state, 'tuan_tran_phap')).toBe(2);
    // Chưa mở tính năng (ải 5) thì không cộng.
    expect(mustOk(player(now, 0), cmd, ctxAt(now)).state.events).toEqual({});
    // Tuần khác không có luật battle_end.
    expect(mustOk(player(week(0)), cmd, ctxAt(week(0))).state.events['tuan_tran_phap']).toBeUndefined();
  });

  it('điểm nhân n, filter khớp tags, không có gì đổi thì trả đúng state vào', () => {
    const now = week(3);
    const s = player(now);
    const a = trackEventPoints(s, [ev('tower_floor', 3), ev('puzzle_solved', 1, { first: false })], ctxAt(now));
    expect(pts(a, 'tuan_tran_phap')).toBe(30);
    const b = trackEventPoints(a, [ev('puzzle_solved', 1, { first: true })], ctxAt(now));
    expect(pts(b, 'tuan_tran_phap')).toBe(60);
    expect(trackEventPoints(b, [ev('gacha_pulled', 10)], ctxAt(now))).toBe(b);
  });

  it('sự kiện cố định lọc theo banner', () => {
    const now = vn('2026-11-03');
    const s = trackEventPoints(player(now), [ev('gacha_pulled', 10, { banner: 'gioihan_na_tra' }), ev('gacha_pulled', 5, { banner: 'thuong' })], ctxAt(now));
    expect(pts(s, 'ra_mat_na_tra')).toBe(10);
  });

  it('tiến độ lệch lượt đang chạy là lượt mới', () => {
    const len = makeCtx(0).content.events.weekly.rotation.length;
    const now = week(len);
    const run = `tuan_ruong@${mondayOf(len)}`;
    const old: PlayerState = { ...player(now), events: { tuan_ruong: { run: 'tuan_ruong@2026-11-02', points: 500, claimed: [0, 1], login: 0, loginDay: '', bought: {} } } };
    const s = trackEventPoints(old, [ev('dungeon_cleared', 1)], ctxAt(now));
    expect(s.events['tuan_ruong']).toEqual({ run, points: 20, claimed: [], login: 0, loginDay: '', bought: {} });
  });

  it('dọn tiến độ quá graceDays, lượt hỏng và sự kiện lạ', () => {
    const prog = (run: string) => ({ run, points: 100, claimed: [], login: 0, loginDay: '', bought: {} });
    const s: PlayerState = {
      ...player(week(1)),
      events: { tuan_ruong: prog('tuan_ruong@2026-11-02'), khong_co: prog('khong_co@2026-11-02'), tuan_cho_den: prog('tuan_cho_den@2026-11-03') }
    };
    const end = vn('2026-11-09', '05:00');
    const inGrace = trackEventPoints(s, [], ctxAt(end + DAY - 1));
    expect(Object.keys(inGrace.events)).toEqual(['tuan_ruong']);
    expect(trackEventPoints(inGrace, [], ctxAt(end + DAY - 1))).toBe(inGrace);
    expect(trackEventPoints(inGrace, [], ctxAt(end + DAY)).events).toEqual({});
  });
});

describe('event_claim', () => {
  const at = week(0);
  const withPoints = (s: PlayerState, id: string, run: string, points: number): PlayerState =>
    ({ ...s, events: { ...s.events, [id]: { run, points, claimed: [], login: 0, loginDay: '', bought: {} } } });

  it('thiếu điểm, đủ điểm, nhận hai lần', () => {
    const s0 = withPoints(player(at), 'tuan_ruong', 'tuan_ruong@2026-11-02', 120);
    expect(mustFail(s0, { kind: 'event_claim', event: 'tuan_ruong', index: 1 }, ctxAt(at))).toContain('Chưa đủ điểm');
    const r = mustOk(s0, { kind: 'event_claim', event: 'tuan_ruong', index: 0 }, ctxAt(at));
    expect(r.result.reward).toEqual([{ item: 'vang', qty: 30000 }]);
    expect(r.state.items['vang']).toBe((s0.items['vang'] ?? 0) + 30000);
    expect(r.state.events['tuan_ruong']!.claimed).toEqual([0]);
    expect(r.result.events?.map(e => e.type)).toContain('event_claimed');
    expect(mustFail(r.state, { kind: 'event_claim', event: 'tuan_ruong', index: 0 }, ctxAt(at))).toContain('nhận rồi');
    expect(mustFail(r.state, { kind: 'event_claim', event: 'tuan_ruong', index: 9 }, ctxAt(at))).toContain('không có mốc');
    expect(mustFail(r.state, { kind: 'event_claim', event: 'khong_co', index: 0 }, ctxAt(at))).toContain('Không có sự kiện');
  });

  it('sự kiện chưa mở, đã hết, tính năng khóa', () => {
    expect(mustFail(player(at), { kind: 'event_claim', event: 'tet_2027', index: 0 }, ctxAt(at))).toContain('chưa mở hoặc đã kết thúc');
    expect(mustFail(player(at), { kind: 'event_claim', event: 'tuan_cho_den', index: 0 }, ctxAt(at))).toContain('chưa mở hoặc đã kết thúc');
    const locked = withPoints(player(at, 0), 'tuan_ruong', 'tuan_ruong@2026-11-02', 999);
    expect(mustFail(locked, { kind: 'event_claim', event: 'tuan_ruong', index: 0 }, ctxAt(at))).toContain('Mở ở ải');
  });

  it('vừa hết trong graceDays vẫn nhận mốc đã đạt; quá hạn thì không', () => {
    const s = withPoints(player(at), 'tuan_ruong', 'tuan_ruong@2026-11-02', 300);
    const end = vn('2026-11-09', '05:00');
    const r = mustOk(s, { kind: 'event_claim', event: 'tuan_ruong', index: 1 }, ctxAt(end + 3600_000));
    expect(r.result.reward).toContainEqual({ item: 'da_cuonghoa', qty: 30 });
    expect(mustFail(r.state, { kind: 'event_claim', event: 'tuan_ruong', index: 2 }, ctxAt(end + 3600_000))).toContain('Chưa đủ điểm');
    expect(mustFail(s, { kind: 'event_claim', event: 'tuan_ruong', index: 1 }, ctxAt(end + DAY))).toContain('đã kết thúc');
  });

  it('mốc chọn tướng: bắt buộc chọn trong danh sách; chưa có thì vào đội, có rồi ra mảnh', () => {
    // Tuần Chiêu Mộ thật chỉ còn boost; dựng lại bảng điểm có mốc chọn tướng để thử luật pick.
    const now = week(2);
    const pick = { at: 100, reward: [], pick: ['tu_ma_y', 'thach_sanh', 'lam_xung'] };
    const content = withEvents({
      events: eventsData.events.map(e => (e.id === 'tuan_chieu_mo'
        ? { ...e, points: { rules: [{ event: 'gacha_pulled', points: 1 }], milestones: [10, 20, 30, 60].map(at => ({ at, reward: [{ item: 'vang', qty: 1 }] })).concat([pick]) } }
        : e))
    });
    const base = withPoints(player(now), 'tuan_chieu_mo', 'tuan_chieu_mo@2026-11-16', 100);
    const ctx = ctxAt(now, { content });
    expect(mustFail(base, { kind: 'event_claim', event: 'tuan_chieu_mo', index: 4 }, ctx)).toContain('chọn 1 tướng');
    expect(mustFail(base, { kind: 'event_claim', event: 'tuan_chieu_mo', index: 4, pick: 'trieu_van' }, ctx)).toContain('không nằm trong');
    const fresh: PlayerState = { ...base, heroes: Object.fromEntries(Object.entries(base.heroes).filter(([id]) => id !== 'thach_sanh')) };
    const a = mustOk(fresh, { kind: 'event_claim', event: 'tuan_chieu_mo', index: 4, pick: 'thach_sanh' }, ctx);
    expect(a.state.heroes['thach_sanh']).toBeDefined();
    expect(a.result.gacha).toEqual([{ heroId: 'thach_sanh', rarity: 'SSR', isNew: true, shards: 0, featured: false }]);
    expect(a.result.events?.map(e => e.type)).toContain('hero_obtained');
    const owned: PlayerState = { ...fresh, heroes: { ...fresh.heroes, thach_sanh: a.state.heroes['thach_sanh']! } };
    const b = mustOk(owned, { kind: 'event_claim', event: 'tuan_chieu_mo', index: 4, pick: 'thach_sanh' }, ctx);
    const dupe = ctx.content.gacha.dupeShards.SSR;
    expect(b.result.reward).toEqual([{ item: 'manh_thach_sanh', qty: dupe }]);
    expect(b.state.items['manh_thach_sanh']).toBe((owned.items['manh_thach_sanh'] ?? 0) + dupe);
    expect(b.result.meta).toMatchObject({ hero: 'thach_sanh', isNew: false, shards: dupe });
  });
});

describe('event_login', () => {
  const day = (i: number) => vn('2027-02-03') + i * DAY;

  it('một ô mỗi ngày game, hết ô thì thôi, ngoài lịch thì từ chối', () => {
    let s = player(day(0));
    const cmd = { kind: 'event_login' as const, event: 'tet_2027' };
    expect(mustFail(s, cmd, ctxAt(vn('2027-02-03', '04:59'))).toLowerCase()).toContain('chưa mở');
    const r = mustOk(s, cmd, ctxAt(day(0)));
    // Ô 1 lấy từ dữ liệu (cân lại số), không chép cứng.
    expect(r.result.reward).toEqual(mergeReward(eventsData.events.find(e => e.id === 'tet_2027')!.login![0]!));
    expect(r.result.events).toContainEqual({ type: 'event_login', n: 1, tags: { event: 'tet_2027', day: 1 } });
    s = r.state;
    expect(mustFail(s, cmd, ctxAt(day(0) + 3600_000))).toContain('Hôm nay');
    // Bỏ một ngày không sao: ô kế tiếp vẫn là ô 2.
    s = mustOk(s, cmd, ctxAt(day(2))).state;
    expect(s.events['tet_2027']!.login).toBe(2);
    for (let i = 3; i < 8; i++) s = mustOk(s, cmd, ctxAt(day(i))).state;
    expect(s.events['tet_2027']!.login).toBe(7);
    expect(mustFail(s, cmd, ctxAt(day(9)))).toContain('hết');
    expect(mustFail(player(day(0)), { kind: 'event_login', event: 'tuan_ruong' }, ctxAt(week(0)))).toContain('không có quà');
    expectNoNegative(s);
  });
});

describe('event_buy', () => {
  const now = week(1);
  const run = 'tuan_cho_den@2026-11-09';

  it('thiếu xu thì từ chối, không âm', () => {
    const s = withItems(player(now), { xu_sukien: 299 });
    expect(mustFail(s, { kind: 'event_buy', event: 'tuan_cho_den', good: 'phu_thienthu' }, ctxAt(now))).toContain('Không đủ Xu Sự Kiện');
  });

  it('mua, mua quá lượt, nhiều lượt một lần', () => {
    let s = withItems(player(now), { xu_sukien: 600, phu_thienthu: 0 });
    const r = mustOk(s, { kind: 'event_buy', event: 'tuan_cho_den', good: 'phu_thienthu' }, ctxAt(now));
    expect(r.result.cost).toEqual([{ item: 'xu_sukien', qty: 300 }]);
    expect(r.state.items['phu_thienthu']).toBe(1);
    expect(r.state.events['tuan_cho_den']).toMatchObject({ run, bought: { phu_thienthu: 1 } });
    expect(r.result.events).toContainEqual({ type: 'event_bought', n: 1, tags: { event: 'tuan_cho_den', good: 'phu_thienthu' } });
    s = r.state;
    expect(mustFail(s, { kind: 'event_buy', event: 'tuan_cho_den', good: 'phu_thienthu' }, ctxAt(now))).toContain('còn 0 lượt');
    expect(mustFail(s, { kind: 'event_buy', event: 'tuan_cho_den', good: 'da_dotpha', count: 3 }, ctxAt(now))).toContain('còn 2 lượt');
    expect(mustFail(s, { kind: 'event_buy', event: 'tuan_cho_den', good: 'da_dotpha', count: 0 }, ctxAt(now))).toContain('nguyên dương');
    expect(mustFail(s, { kind: 'event_buy', event: 'tuan_cho_den', good: 'khong_co' }, ctxAt(now))).toContain('không có món');
    const two = mustOk(s, { kind: 'event_buy', event: 'tuan_cho_den', good: 'da_dotpha', count: 2 }, ctxAt(now));
    expect(two.result.reward).toEqual([{ item: 'da_dotpha', qty: 20 }]);
    expect(two.state.items['xu_sukien']).toBe(100);
    expect(two.result.meta).toMatchObject({ count: 2 });
    expectNoNegative(two.state);
    // Lượt mới (vòng sau) đếm lại; lượt cũ vừa hết thì không mua được.
    expect(mustFail(two.state, { kind: 'event_buy', event: 'tuan_cho_den', good: 'manh_ssr' }, ctxAt(vn('2026-11-16', '06:00')))).toContain('đã kết thúc');
  });

  it('sự kiện không có cửa hàng', () => {
    expect(mustFail(player(week(0)), { kind: 'event_buy', event: 'tuan_ruong', good: 'x' }, ctxAt(week(0)))).toContain('không có cửa hàng');
  });
});

describe('dev_event', () => {
  it('chỉ chạy ở bản dev; đặt điểm rồi xóa', () => {
    const now = week(0);
    expect(mustFail(player(now), { kind: 'dev_event', event: 'tuan_ruong', points: 5 }, ctxAt(now))).toContain('bản dev');
    const a = mustOk(player(now), { kind: 'dev_event', event: 'tuan_ruong', points: 650 }, ctxAt(now, { dev: true }));
    expect(a.state.events['tuan_ruong']).toMatchObject({ run: 'tuan_ruong@2026-11-02', points: 650 });
    expect(mustFail(a.state, { kind: 'dev_event', event: 'tuan_ruong', points: -1 }, ctxAt(now, { dev: true }))).toContain('không âm');
    expect(mustFail(a.state, { kind: 'dev_event', event: 'tet_2027', points: 1 }, ctxAt(now, { dev: true }))).toContain('chưa mở');
    const b = mustOk(a.state, { kind: 'dev_event', event: 'tuan_ruong', reset: true }, ctxAt(now, { dev: true }));
    expect(b.state.events['tuan_ruong']).toBeUndefined();
  });
});

describe('tăng thưởng sự kiện', () => {
  const c = makeCtx(0).content;

  it('bật tắt theo ngày', () => {
    expect(eventDropMult(week(0), 'dungeon', c)).toBe(2);
    expect(eventDropMult(week(0), 'chest', c)).toBe(2);
    // Tuần Rương bật tăng rơi Tinh Anh.
    expect(eventDropMult(week(0), 'elite', c)).toBe(2);
    expect(eventDropMult(week(1), 'elite', c)).toBe(1);
    expect(eventDropMult(week(1), 'dungeon', c)).toBe(1);
    expect(eventDropMult(vn('2026-11-09', '04:59'), 'dungeon', c)).toBe(2);
    expect(eventShopDiscount(week(1), 'cho_den', c)).toBe(20);
    expect(eventShopDiscount(week(1), 'tap_hoa', c)).toBe(0);
    expect(eventShopDiscount(week(2), 'cho_den', c)).toBe(0);
    expect(eventFreeRefresh(week(1), 'cho_den', c)).toBe(1);
    expect(eventFreeRefresh(week(0), 'cho_den', c)).toBe(0);
    expect(eventPuzzleMult(week(3), c)).toBe(2);
    expect(eventPuzzleMult(week(4), c)).toBe(1);
  });

  it('nhiều sự kiện cùng tăng thì lấy lớn nhất', () => {
    const content = withEvents({
      events: [
        ...eventsData.events,
        { id: 'them', kind: 'double', start: '2026-11-01T05:00:00+07:00', end: '2026-12-01T05:00:00+07:00', boosts: [{ kind: 'drop', target: 'dungeon', mult: 3 }, { kind: 'drop', target: 'elite', mult: 1.5 }] }
      ]
    });
    expect(eventDropMult(week(0), 'dungeon', content)).toBe(3);
    expect(eventDropMult(week(1), 'dungeon', content)).toBe(3);
    expect(eventDropMult(week(1), 'elite', content)).toBe(1.5);
  });

  it('phó bản nhân thưởng trong Tuần Rương', () => {
    const cmd = { kind: 'dungeon_win' as const, dungeon: 'kho_bac', tier: 1 };
    const on = mustOk(player(week(0)), cmd, ctxAt(week(0), { seed: 5 }));
    const off = mustOk(player(week(1)), cmd, ctxAt(week(1), { seed: 5 }));
    const gold = (r: typeof on) => r.result.reward.find(x => x.item === 'vang')!.qty;
    expect(gold(on)).toBe(gold(off) * 2);
    expect(on.result.meta).toMatchObject({ boost: 2 });
    expect(off.result.meta!['boost']).toBeUndefined();
  });

  it('Quà lễ (rương noBoost) không nhân đôi trong Tuần Rương, rương thường thì có', () => {
    const open = (chestId: string, at: number) =>
      mustOk(withItems(player(at), { [chestId]: 1 }), { kind: 'open_chest', chestId }, ctxAt(at, { seed: 5 })).result;
    const qua = open('qua_tet', week(0));
    expect(qua.meta?.['boost']).toBeUndefined();
    expect(qua.reward).toEqual(open('qua_tet', week(1)).reward);
    expect(open('ruong_tanthu', week(0)).meta).toMatchObject({ boost: 2 });
  });

  it('Tinh Anh nhân thưởng lượt (không nhân thưởng lần đầu) khi có boost elite', () => {
    const content = withEvents({
      events: [{ id: 'them', kind: 'double', start: '2026-11-01T05:00:00+07:00', end: '2026-12-01T05:00:00+07:00', boosts: [{ kind: 'drop', target: 'elite', mult: 2 }] }]
    });
    const s = player(week(0));
    const id = eliteIdsOf(c.elite)[0]!;
    const firstClear = eliteStage(id, c.elite)!.def.firstClear;
    const cmd = { kind: 'elite_win' as const, elite: id, time: 1, fallen: 0 };
    const on = mustOk(s, cmd, ctxAt(week(0), { seed: 3, content }));
    // Tuần 0 là Tuần Rương (đã có boost elite): bản tắt dùng content không sự kiện.
    const off = mustOk(s, cmd, ctxAt(week(0), { seed: 3, content: withEvents({ events: [] }) }));
    const sum = (r: readonly { qty: number }[]) => r.reduce((t, x) => t + x.qty, 0);
    expect(sum(on.result.reward) - sum(firstClear)).toBe((sum(off.result.reward) - sum(firstClear)) * 2);
    expect(off.result.meta!['boost']).toBeUndefined();
    expect(on.result.meta).toMatchObject({ boost: 2 });
  });

  it('Tuần Rương (dữ liệu thật) nhân đôi thưởng lượt Tinh Anh, tuần sau thì không', () => {
    const id = eliteIdsOf(c.elite)[0]!;
    const firstClear = eliteStage(id, c.elite)!.def.firstClear;
    const cmd = { kind: 'elite_win' as const, elite: id, time: 1, fallen: 0 };
    const sum = (r: readonly { qty: number }[]) => r.reduce((t, x) => t + x.qty, 0);
    const on = mustOk(player(week(0)), cmd, ctxAt(week(0), { seed: 3 }));
    const off = mustOk(player(week(0)), cmd, ctxAt(week(0), { seed: 3, content: withEvents({ events: [] }) }));
    expect(on.result.meta).toMatchObject({ boost: 2 });
    expect(sum(on.result.reward) - sum(firstClear)).toBe((sum(off.result.reward) - sum(firstClear)) * 2);
    expect(mustOk(player(week(1)), cmd, ctxAt(week(1), { seed: 3 })).result.meta!['boost']).toBeUndefined();
  });

  it('rương nhân nội dung', () => {
    const cmd = { kind: 'open_chest' as const, chestId: 'ruong_tanthu' };
    const s = withItems(player(week(0)), { ruong_tanthu: 2 });
    const on = mustOk(s, cmd, ctxAt(week(0)));
    const off = mustOk(s, cmd, ctxAt(week(1)));
    expect(on.result.reward).toEqual(off.result.reward.map(r => ({ item: r.item, qty: r.qty * 2 })));
    expect(on.result.meta).toMatchObject({ boost: 2 });
  });

  it('Chợ Đen giảm thêm và làm mới miễn phí', () => {
    const s = withItems(player(week(1)), { kimcuong: 1000 });
    const on = shopView(s, 'cho_den', { now: week(1), content: c })!;
    const off = shopView(s, 'cho_den', { now: week(1), content: withEvents({ events: [] }) })!;
    expect(on.eventDiscount).toBe(20);
    expect(off.eventDiscount).toBe(0);
    for (let i = 0; i < on.offers.length; i++) {
      expect(on.offers[i]!.price.qty).toBe(Math.max(1, Math.ceil(off.offers[i]!.price.qty * 0.8 - 1e-9)));
      expect(on.offers[i]!.discount).toBeGreaterThan(off.offers[i]!.discount);
    }
    expect(on.refreshCost).toEqual({ item: 'kimcuong', qty: 0 });
    expect(on.refreshFree).toBe(1);
    expect(on.refreshLeft).toBe(off.refreshLeft + 1);
    const r1 = mustOk(s, { kind: 'shop_refresh', shop: 'cho_den' }, ctxAt(week(1)));
    expect(r1.result.cost).toEqual([]);
    expect(r1.state.items['kimcuong']).toBe(1000);
    expect(r1.result.meta).toMatchObject({ free: true });
    const after = shopView(r1.state, 'cho_den', { now: week(1), content: c })!;
    expect(after.refreshFree).toBe(0);
    expect(after.refreshCost).toEqual({ item: 'kimcuong', qty: c.shops.shops.find(x => x.id === 'cho_den')!.manual!.costs[0] });
    const r2 = mustOk(r1.state, { kind: 'shop_refresh', shop: 'cho_den' }, ctxAt(week(1)));
    expect(r2.state.items['kimcuong']).toBe(1000 - after.refreshCost!.qty);
    // Mua ở Chợ Đen theo giá đã giảm.
    const offer = on.offers.find(o => o.item && o.price.item === 'kimcuong')!;
    const bought = mustOk(s, { kind: 'shop_buy', shop: 'cho_den', slot: offer.slot }, ctxAt(week(1)));
    expect(bought.result.cost).toEqual([{ item: 'kimcuong', qty: offer.price.qty }]);
  });

  it('câu đố nhân thưởng trong Tuần Trận Pháp', () => {
    const base = c.puzzles.reward;
    expect(puzzleView(player(week(3)), { now: week(3), content: c }).reward).toEqual(base.map(r => ({ item: r.item, qty: r.qty * 2 })));
    expect(puzzleView(player(week(2)), { now: week(2), content: c }).reward).toEqual(base.map(r => ({ item: r.item, qty: r.qty })));
  });
});

describe('eventsView', () => {
  it('khóa khi chưa qua ải mở', () => {
    const v = eventsView(player(week(0), 0), { now: week(0), content: makeCtx(0).content });
    expect(v.unlocked).toBe(false);
    expect(v.lock).toContain('Mở ở ải');
    expect(v.claimable).toBe(0);
  });

  it('đang chạy theo endAt, sắp mở, mốc, claimable', () => {
    const now = week(0);
    // Nhân vật tạo từ lâu (lượt theo nhân vật như Tân Thủ đã hết), ở đây chỉ soát lịch chung.
    const p0 = player(now);
    const s: PlayerState = {
      ...p0, profile: { ...p0.profile, createdAt: now - 60 * DAY },
      events: { tuan_ruong: { run: 'tuan_ruong@2026-11-02', points: 260, claimed: [0], login: 0, loginDay: '', bought: {} } }
    };
    const v = eventsView(s, { now, content: makeCtx(0).content });
    expect(v.unlocked).toBe(true);
    expect(v.runs.map(r => r.def.id)).toEqual(['tuan_ruong', 'ra_mat_na_tra']);
    const r = v.runs[0]!;
    expect(r.live).toBe(true);
    expect(r.points).toBe(260);
    expect(r.milestones.map(m => [m.reached, m.claimed])).toEqual([[true, true], [true, false], [false, false], [false, false]]);
    expect(r.claimable).toBe(1);
    expect(r.boosts.length).toBeGreaterThan(0);
    expect(v.claimable).toBe(1);
    expect(v.upcoming.map(u => u.def.id)).toEqual(['tuan_cho_den']);
    expect(v.upcoming[0]!.startAt).toBe(vn('2026-11-09', '05:00'));
  });

  it('lượt vừa hết còn mốc chưa nhận thì hiện live false; nhận hết thì ẩn', () => {
    const now = vn('2026-11-09', '10:00');
    const prog = { run: 'tuan_ruong@2026-11-02', points: 120, claimed: [] as number[], login: 0, loginDay: '', bought: {} };
    const v = eventsView({ ...player(now), events: { tuan_ruong: prog } }, { now, content: makeCtx(0).content });
    const ended = v.runs.find(r => r.def.id === 'tuan_ruong')!;
    expect(ended.live).toBe(false);
    expect(ended.boosts).toEqual([]);
    expect(ended.claimable).toBe(1);
    const v2 = eventsView({ ...player(now), events: { tuan_ruong: { ...prog, claimed: [0] } } }, { now, content: makeCtx(0).content });
    expect(v2.runs.find(r => r.def.id === 'tuan_ruong')).toBeUndefined();
  });

  it('ô đăng nhập và cửa hàng', () => {
    const now = vn('2027-02-04');
    const today = '2027-02-04';
    const s: PlayerState = withItems({ ...player(now), events: { tet_2027: { run: 'tet_2027@2027-02-03', points: 0, claimed: [], login: 2, loginDay: today, bought: { manh_ssr: 1 } } } }, { xu_tet: 150 });
    const r = eventsView(s, { now, content: makeCtx(0).content }).runs.find(x => x.def.id === 'tet_2027')!;
    expect(r.login!.canClaim).toBe(false);
    expect(r.login!.days.filter(d => d.claimed).length).toBe(2);
    expect(r.login!.days.find(d => d.today)!.index).toBe(1);
    expect(r.claimable).toBe(0);
    // tet_2027 là bản trải của lễ Tết hằng năm (holidays.json), cửa hàng tiêu Xu Lì Xì.
    expect(r.shop!.currency).toBe('xu_tet');
    expect(r.shop!.have).toBe(150);
    expect(r.shop!.goods.map(g => [g.good.id, g.left, g.canPay])).toEqual([
      ['phu_thienthu', 1, false], ['manh_ssr', 0, false], ['an_thienmenh', 5, true], ['da_dotpha', 2, true], ['phu_thuong', 2, true]
    ]);
    const next = eventsView(s, { now: now + DAY, content: makeCtx(0).content }).runs.find(x => x.def.id === 'tet_2027')!;
    expect(next.login!.canClaim).toBe(true);
    expect(next.login!.days.find(d => d.today)!.index).toBe(2);
    expect(next.claimable).toBe(1);
  });
});

