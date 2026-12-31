// Live-ops: applyLiveEvents áp lịch admin đặt tay lên GameContent, checkLiveEvents, checkLiveFlags.
// Vòng xoay lấy từ dữ liệu (không chép cứng số ô); nhóm lớp cố định (repeat weekly) đặt tay không nhân đôi;
// manual có until; defs (sự kiện admin tạo) và validateLiveDefs, chữ admin nhập (text). Sự kiện thử dựng trong test.
import { describe, expect, it } from 'vitest';
import { EVENT_TEXT_MAX, eventTextOf } from '@nxt/data';
import type { EventDef } from '@nxt/data';
import { activeEvents, applyLiveEvents, checkLiveEvents, checkLiveFlags, eventsView, freshState, makeCtx, validateLiveDefs } from '../src';
import type { GameContent, LiveEvents, PlayerState } from '../src';
import { trackEventPoints } from '../src/reducers/events';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
/** Mốc giờ Việt Nam (+07). */
const vn = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+07:00`);
/** 05:00 thứ Hai (đầu tuần game) của tuần thứ k kể từ epoch 2026-11-02. */
const weekStart = (k: number) => vn('2026-11-02', '05:00') + k * WEEK;
/** Thứ Hai (YYYY-MM-DD) của tuần thứ k. */
const monday = (k: number) => new Date(weekStart(k) + DAY / 2).toISOString().slice(0, 10);
const content = (): GameContent => makeCtx(0).content;
const ROT = content().events.weekly.rotation;
const LEN = ROT.length;
/** Ô vòng xoay của tuần k. */
const rot = (k: number) => ROT[k % LEN]!;
// Lớp cố định (repeat weekly) chạy độc lập với lịch đặt tay, các ca đầu chỉ soát vòng xoay và sự kiện cố định.
const ids = (c: GameContent, t: number) => activeEvents(t, c).filter(r => r.def.repeat !== 'weekly').map(r => r.def.id);
const runs = (c: GameContent, t: number) => activeEvents(t, c).map(r => r.run);

const manual = (week: string, events: LiveEvents['events'], extra: Partial<LiveEvents> = {}): LiveEvents => ({ week, events, at: 1, manual: true, ...extra });

describe('applyLiveEvents', () => {
  it('null, bản cron (không manual) hay dữ liệu hỏng thì trả đúng object vào', () => {
    const c = content();
    expect(applyLiveEvents(c, null)).toBe(c);
    const cron: LiveEvents = { week: '2026-11-09', events: [], at: 1 };
    expect(applyLiveEvents(c, cron)).toBe(c);
    expect(applyLiveEvents(c, { week: '2026-11-09', events: 'x', at: 1, manual: true } as unknown as LiveEvents)).toBe(c);
    expect(applyLiveEvents(c, { ...cron, defs: [] })).toBe(c);
  });

  it('lịch dữ liệu: tuần 1 là ô 1 của vòng xoay, Na Tra chạy tới 15/11', () => {
    const c = content();
    expect(ids(c, weekStart(1) + HOUR)).toEqual([rot(1), 'ra_mat_na_tra']);
    expect(ids(c, weekStart(1 + LEN) + HOUR)).toEqual([rot(1)]);
  });

  it('danh sách rỗng tắt sự kiện tuần của đúng tuần đó và sự kiện cố định chạm tuần; tuần khác giữ nguyên, bản vào không đổi', () => {
    const c = content();
    const before = JSON.stringify(c);
    const live = applyLiveEvents(c, manual('2026-11-09', []));
    expect(JSON.stringify(c)).toBe(before);
    expect(ids(live, weekStart(1) + HOUR)).toEqual([]);
    expect(ids(live, weekStart(1) + 6 * DAY)).toEqual([]);
    expect(ids(live, weekStart(0) + HOUR)).toEqual([rot(0)]);
    expect(ids(live, weekStart(2) + HOUR)).toEqual([rot(2)]);
    // Cùng ô vòng xoay ở các vòng sau vẫn chạy: chỉ bỏ đúng một tuần.
    expect(ids(live, weekStart(1 + LEN) + HOUR)).toEqual([rot(1)]);
    expect(ids(live, weekStart(1 + 2 * LEN) + HOUR)).toEqual([rot(1)]);
    // Tết không chạm tuần 09/11 nên giữ.
    expect(ids(live, vn('2027-02-05'))).toEqual(expect.arrayContaining(['tet_2027']));
  });

  it('bật một sự kiện tuần khác vòng xoay trong 3 ngày; giờ ngoài khung thì không chạy', () => {
    const live = applyLiveEvents(content(), manual('2026-11-09', [
      { id: rot(0), run: '', startAt: weekStart(1), endAt: weekStart(1) + 3 * DAY }
    ]));
    expect(ids(live, weekStart(1) + HOUR)).toEqual([rot(0)]);
    expect(runs(live, weekStart(1) + HOUR)).toContain(`${rot(0)}@2026-11-09`);
    expect(ids(live, weekStart(1) + 3 * DAY + HOUR)).toEqual([]);
    // Vòng sau (cùng ô với tuần 0) ô đó vẫn chạy theo vòng xoay, không bị nhân đôi.
    expect(ids(live, weekStart(LEN) + HOUR).filter(id => ROT.includes(id))).toEqual([rot(0)]);
  });

  it('giữ sự kiện tuần của tuần đó với startAt đầu tuần thì khóa lượt trùng lượt cũ (tiến độ còn), kết thúc sớm được', () => {
    const c = content();
    const orig = activeEvents(weekStart(1) + HOUR, c).find(r => r.def.id === rot(1))!;
    const live = applyLiveEvents(c, manual('2026-11-09', [
      { id: rot(1), run: orig.run, startAt: orig.startAt, endAt: orig.startAt + 2 * DAY }
    ]));
    const now = activeEvents(weekStart(1) + HOUR, live).filter(r => !r.def.repeat);
    expect(now.map(r => r.run)).toEqual([orig.run]);
    expect(now[0]!.def.boosts).toEqual(orig.def.boosts);
    expect(ids(live, weekStart(1) + 2 * DAY + HOUR)).toEqual([]);
  });

  it('kéo dài sự kiện cố định: Na Tra chạy thêm tới 22/11, khóa lượt giữ nguyên', () => {
    const c = content();
    const orig = activeEvents(weekStart(1) + HOUR, c).find(r => r.def.id === 'ra_mat_na_tra')!;
    const live = applyLiveEvents(c, manual('2026-11-09', [
      { id: rot(1), run: '', startAt: weekStart(1), endAt: weekStart(2) },
      { id: 'ra_mat_na_tra', run: '', startAt: orig.startAt, endAt: vn('2026-11-22', '05:00') }
    ]));
    expect(ids(live, vn('2026-11-20'))).toEqual([rot(2), 'ra_mat_na_tra']);
    expect(activeEvents(vn('2026-11-20'), live).find(r => r.def.id === 'ra_mat_na_tra')!.run).toBe(orig.run);
    expect(ids(c, vn('2026-11-20'))).toEqual([rot(2)]);
  });

  it('sự kiện tuần bật tay ngoài vòng xoay: tiến độ của bản sao giữ qua các lệnh, còn trong graceDays, quá hạn mới dọn', () => {
    const live = applyLiveEvents(content(), manual('2026-11-09', [
      { id: 'tuan_ruong', run: '', startAt: weekStart(1), endAt: weekStart(1) + 3 * DAY }
    ]));
    const s0 = freshState(0);
    const player: PlayerState = { ...s0, campaign: { ...s0.campaign, cleared: 200 } };
    const ctxAt = (t: number) => ({ ...makeCtx(t, 1), content: live });
    const t = weekStart(1) + HOUR;
    const a = trackEventPoints(player, [{ type: 'chest_opened', n: 2, tags: { chest: 'x' } }], ctxAt(t));
    expect(a.events['tuan_ruong']).toMatchObject({ run: 'tuan_ruong@2026-11-09', points: 20 });
    // Lệnh kế không cộng điểm: tiến độ không bị dọn nhầm (trước đây runEnd gặp bản gốc không start nên trả null).
    expect(trackEventPoints(a, [{ type: 'day_started', n: 1 }], ctxAt(t + HOUR)).events['tuan_ruong']?.points).toBe(20);
    const end = weekStart(1) + 3 * DAY;
    expect(trackEventPoints(a, [], ctxAt(end + HOUR)).events['tuan_ruong']?.points).toBe(20);
    expect(trackEventPoints(a, [], ctxAt(end + live.events.graceDays * DAY + HOUR)).events['tuan_ruong']).toBeUndefined();
  });

  it('id lạ, giờ hỏng, trùng id bị bỏ qua; week hỏng thì không đụng vòng xoay', () => {
    const c = content();
    const live = applyLiveEvents(c, manual('2026-11-09', [
      { id: 'khong_co', run: '', startAt: weekStart(1), endAt: weekStart(2) },
      { id: rot(0), run: '', startAt: weekStart(2), endAt: weekStart(1) },
      { id: rot(3), run: '', startAt: weekStart(1), endAt: weekStart(1) + DAY },
      { id: rot(3), run: '', startAt: weekStart(1), endAt: weekStart(2) }
    ]));
    expect(ids(live, weekStart(1) + HOUR)).toEqual([rot(3)]);
    expect(ids(live, weekStart(1) + DAY + HOUR)).toEqual([]);
    const bad = applyLiveEvents(c, manual('09/11/2026', []));
    expect(ids(bad, weekStart(1) + HOUR)).toEqual([rot(1), 'ra_mat_na_tra']);
  });
});

describe('Lớp cố định đặt tay, until, defs', () => {
  /** Lớp cố định thử (repeat weekly) dựng trong test, chạy mọi tuần từ epoch. */
  const LAP: EventDef = {
    id: 'thu_lap', kind: 'points', repeat: 'weekly',
    points: { rules: [{ event: 'chest_opened', points: 10 }], milestones: [{ at: 10, reward: [{ item: 'vang', qty: 1 }] }] }
  };
  const withLap = (): GameContent => {
    const c = content();
    return { ...c, events: { ...c.events, events: [...c.events.events, LAP] } };
  };
  const lapRuns = (c: GameContent, t: number) => activeEvents(t, c).filter(r => r.def.id === LAP.id);
  const player = (): PlayerState => {
    const s0 = freshState(0);
    return { ...s0, campaign: { ...s0.campaign, cleared: 300 } };
  };

  it('đặt tay sự kiện repeat weekly: chỉ một lượt (bản sao bỏ repeat, bản gốc tắt tuần đó), khóa lượt giữ, điểm không nhân', () => {
    const c = withLap();
    const t = weekStart(2) + HOUR;
    expect(lapRuns(c, t)).toHaveLength(1);
    const repeatIds = activeEvents(t, c).filter(r => r.def.repeat === 'weekly').map(r => r.def.id);
    const live = applyLiveEvents(c, manual(monday(2), [{ id: LAP.id, run: '', startAt: weekStart(2), endAt: weekStart(2) + 3 * DAY }]));
    const now = lapRuns(live, t);
    expect(now).toHaveLength(1);
    expect(now[0]!.run).toBe(`${LAP.id}@${monday(2)}`);
    expect(now[0]!.def.repeat).toBeUndefined();
    expect(now[0]!.endAt).toBe(weekStart(2) + 3 * DAY);
    // Mọi id trong activeEvents là duy nhất; lớp cố định khác (không có trong danh sách) vẫn chạy.
    const all = activeEvents(t, live).map(r => r.def.id);
    expect(new Set(all).size).toBe(all.length);
    for (const id of repeatIds) expect(all).toContain(id);
    expect(lapRuns(live, weekStart(2) + 4 * DAY)).toEqual([]);
    // Tuần sau lớp cố định chạy lại theo dữ liệu.
    expect(lapRuns(live, weekStart(3) + HOUR).map(r => r.run)).toEqual([`${LAP.id}@${monday(3)}`]);
    // Điểm cộng một lần (trước đây cùng id 2 tới 3 lượt).
    const ctx = { ...makeCtx(t, 1), content: live };
    const s = trackEventPoints(player(), [{ type: 'chest_opened', n: 1 }], ctx);
    expect(s.events[LAP.id]).toMatchObject({ run: `${LAP.id}@${monday(2)}`, points: 10 });
    const view = eventsView(s, { now: t, content: live });
    expect(view.runs.filter(r => r.def.id === LAP.id)).toHaveLength(1);
  });

  it('manual có until: mọi tuần từ week tới tuần until theo danh sách, tuần sau quay về dữ liệu', () => {
    const c = content();
    const live = applyLiveEvents(c, manual(monday(1), [], { until: monday(3) }));
    for (const k of [1, 2, 3]) expect(ids(live, weekStart(k) + HOUR), `tuần ${k}`).toEqual([]);
    expect(ids(live, weekStart(4) + HOUR)).toEqual([rot(4)]);
    expect(ids(live, weekStart(0) + HOUR)).toEqual([rot(0)]);
    // until trước week hay hỏng thì chỉ đúng tuần week.
    const one = applyLiveEvents(c, manual(monday(1), [], { until: monday(0) }));
    expect(ids(one, weekStart(2) + HOUR)).toEqual([rot(2)]);
    // Lớp cố định đặt tay với until: bản gốc tắt mọi tuần được phủ.
    const lap = applyLiveEvents(withLap(), manual(monday(1), [{ id: LAP.id, run: '', startAt: weekStart(1), endAt: weekStart(3) }], { until: monday(2) }));
    expect(lapRuns(lap, weekStart(2) + HOUR).map(r => r.run)).toEqual([`${LAP.id}@${monday(1)}`]);
    expect(lapRuns(lap, weekStart(3) + HOUR).map(r => r.run)).toEqual([`${LAP.id}@${monday(3)}`]);
  });

  const DEF: EventDef = {
    id: 'admin_thu', kind: 'points', start: '2026-11-10T05:00:00+07:00', end: '2026-11-13T05:00:00+07:00',
    points: { rules: [{ event: 'chest_opened', points: 5 }], milestones: [{ at: 5, reward: [{ item: 'kimcuong', qty: 10 }] }] },
    boosts: [{ kind: 'drop', target: 'tower', mult: 2 }, { kind: 'shop_discount', shop: '*', pct: 20 }]
  };

  it('defs hợp lệ thêm vào content cả khi manual không bật; bản hỏng bị bỏ riêng; manual đặt lại được giờ', () => {
    const c = content();
    const bad = { ...DEF, id: 'admin_hong', points: { rules: [{ event: 'khong_co', points: 1 }], milestones: [{ at: 1, reward: [] }] } } as EventDef;
    const live = applyLiveEvents(c, { week: monday(1), events: [], at: 1, defs: [DEF, bad, { ...DEF }] });
    expect(live.events.events.filter(e => e.id === DEF.id)).toHaveLength(1);
    expect(live.events.events.some(e => e.id === 'admin_hong')).toBe(false);
    expect(ids(live, vn('2026-11-11'))).toContain(DEF.id);
    expect(ids(live, vn('2026-11-13', '05:00'))).not.toContain(DEF.id);
    const moved = applyLiveEvents(c, manual(monday(1), [{ id: DEF.id, run: '', startAt: vn('2026-11-10', '05:00'), endAt: vn('2026-11-15', '05:00') }], { defs: [DEF] }));
    expect(ids(moved, vn('2026-11-14'))).toContain(DEF.id);
  });
});

describe('validateLiveDefs', () => {
  const c = content();
  const ok: EventDef = {
    id: 'admin_ok', kind: 'points', art: 'banner_x', start: '2026-12-01T05:00:00+07:00', end: '2026-12-05T05:00:00+07:00',
    points: { rules: [{ event: 'battle_end', filter: { win: true, team: 1 }, points: 2 }], milestones: [{ at: 10, reward: [{ item: 'vang', qty: 100 }] }] },
    login: [[{ item: 'kimcuong', qty: 5 }]],
    shop: { currency: 'vang', goods: [{ id: 'g1', reward: [{ item: 'kimcuong', qty: 1 }], cost: [{ item: 'vang', qty: 100 }], limit: 3 }] },
    boosts: [
      { kind: 'drop', target: 'expedition', mult: 1.5 }, { kind: 'currency_mult', item: 'vang', mult: 2 }, { kind: 'pet_nest', mult: 2 },
      { kind: 'shop_free_refresh', shop: '*', count: 1 }, { kind: 'points_mult', event: 'admin_ok', mult: 2 }
    ]
  };
  const errs = (patch: Partial<EventDef> | Record<string, unknown>, keys?: ReadonlySet<string>) =>
    validateLiveDefs([{ ...ok, ...patch } as EventDef], c, keys);

  it('bản hợp lệ không lỗi; art có cả <art> và <art>_tall', () => {
    expect(validateLiveDefs([ok], c)).toEqual([]);
    expect(errs({}, new Set(['banner_x', 'banner_x_tall']))).toEqual([]);
    expect(errs({}, new Set(['banner_x'])).join()).toContain('banner_x_tall');
  });

  it('bắt id có sẵn, trùng, id sai dạng', () => {
    expect(errs({ id: c.events.events[0]!.id }).join()).toContain('đã có');
    expect(validateLiveDefs([ok, ok], c).join()).toContain('trùng id');
    expect(errs({ id: 'Có Dấu' }).length).toBeGreaterThan(0);
  });

  it('bắt start, end, kind, trường lịch không nhận', () => {
    expect(errs({ start: undefined }).join()).toContain('start');
    expect(errs({ start: '2026-12-01' }).join()).toContain('start');
    expect(errs({ end: '2026-11-30T05:00:00+07:00' }).join()).toContain('end phải sau start');
    expect(errs({ kind: 'la' }).join()).toContain('kind');
    expect(errs({ repeat: 'weekly' }).join()).toContain('repeat');
    expect(errs({ schedule: { kind: 'account', days: 7 } }).join()).toContain('schedule');
  });

  it('bắt luật điểm, vật phẩm, boost hỏng', () => {
    expect(errs({ points: { rules: [{ event: 'khong_co', points: 1 }], milestones: [{ at: 1, reward: [{ item: 'vang', qty: 1 }] }] } }).join()).toContain('khong_co');
    expect(errs({ points: { rules: [{ event: 'battle_end', points: 1 }], milestones: [{ at: 1, reward: [{ item: 'khong_co', qty: 1 }] }] } }).join()).toContain('thưởng hỏng');
    expect(errs({ login: [[{ item: 'vang', qty: 0 }]] }).join()).toContain('đăng nhập');
    expect(errs({ boosts: [{ kind: 'drop', target: 'khong_co', mult: 2 }] } as Record<string, unknown>).join()).toContain('drop');
    expect(errs({ boosts: [{ kind: 'shop_discount', shop: 'khong_co', pct: 20 }] }).join()).toContain('shop_discount');
    expect(errs({ boosts: [{ kind: 'currency_mult', item: 'khong_co', mult: 2 }] }).join()).toContain('currency_mult');
    expect(errs({ boosts: [{ kind: 'pet_nest', mult: 1 }] }).join()).toContain('pet_nest');
    expect(errs({ boosts: [{ kind: 'la', mult: 2 }] } as Record<string, unknown>).join()).toContain('boost lạ');
    expect(errs({ shop: { currency: 'khong_co', goods: [] } }).join()).toContain('shop');
  });

  it('text: tên, mô tả admin nhập; không có thì vẫn hợp lệ (sự kiện cũ); hỏng thì báo lỗi', () => {
    expect(errs({ text: { name: 'Tuần Rương Đôi' } })).toEqual([]);
    expect(errs({ text: { name: 'Tuần Rương Đôi', desc: 'Mở rương được gấp đôi, tay mỏi cũng mở.' } })).toEqual([]);
    expect(errs({ text: { name: '' } }).join()).toContain('text.name');
    expect(errs({ text: { name: '   ' } }).join()).toContain('text.name');
    expect(errs({ text: { name: 'x'.repeat(EVENT_TEXT_MAX.name + 1) } }).join()).toContain(`tối đa ${EVENT_TEXT_MAX.name}`);
    expect(errs({ text: { name: 'Tên', desc: 'y'.repeat(EVENT_TEXT_MAX.desc + 1) } }).join()).toContain(`tối đa ${EVENT_TEXT_MAX.desc}`);
    expect(errs({ text: { name: 'Tên', desc: 5 } } as Record<string, unknown>).join()).toContain('text.desc');
    expect(errs({ text: { name: 'Tên\u0007' } }).join()).toContain('ký tự điều khiển');
    expect(errs({ text: { name: 'Tên', art: 'x' } } as Record<string, unknown>).join()).toContain('text không nhận trường art');
    expect(errs({ text: 'Tên' } as Record<string, unknown>).join()).toContain('text phải là');
  });

  it('applyLiveEvents giữ text; eventTextOf dùng text khi chưa có chữ trong events.vi.json', () => {
    const def: EventDef = { ...ok, id: 'admin_text', boosts: undefined, text: { name: 'Tuần Rương Đôi', desc: 'Mở rương gấp đôi.' } };
    const applied = applyLiveEvents(c, { week: '2026-11-30', events: [], at: 1, defs: [def] });
    const got = applied.events.events.find(e => e.id === 'admin_text');
    expect(got?.text).toEqual(def.text);
    expect(eventTextOf('admin_text', got)).toEqual({ name: 'Tuần Rương Đôi', desc: 'Mở rương gấp đôi.' });
    expect(eventTextOf('admin_text')).toEqual({ name: 'admin_text', desc: '' });
    // Sự kiện có chữ trong events.vi.json thì chữ đó thắng.
    const known = c.events.events.find(e => eventTextOf(e.id).name !== e.id)!;
    expect(eventTextOf(known.id, { text: { name: 'Tên khác' } }).name).toBe(eventTextOf(known.id).name);
  });
});

describe('checkLiveEvents, checkLiveFlags', () => {
  it('nhận lịch hợp lệ, tự điền run, giữ manual', () => {
    const r = checkLiveEvents({ week: '2026-11-09', events: [{ id: 'tuan_ruong', startAt: weekStart(1), endAt: weekStart(2) }], manual: true, at: 5 });
    expect(r).toEqual({ ok: true, value: { week: '2026-11-09', events: [{ id: 'tuan_ruong', run: 'tuan_ruong@2026-11-08', startAt: weekStart(1), endAt: weekStart(2) }], at: 5, manual: true } });
  });

  it('từ chối lịch sai', () => {
    expect(checkLiveEvents(null).ok).toBe(false);
    expect(checkLiveEvents({ week: '9/11', events: [] }).ok).toBe(false);
    expect(checkLiveEvents({ week: '2026-11-09', events: {} }).ok).toBe(false);
    expect(checkLiveEvents({ week: '2026-11-09', events: [{ id: 'a', startAt: 2, endAt: 1 }] }).ok).toBe(false);
    expect(checkLiveEvents({ week: '2026-11-09', events: [{ id: '', startAt: 1, endAt: 2 }] }).ok).toBe(false);
    expect(checkLiveEvents({ week: '2026-11-09', events: [{ id: 'a', startAt: '1', endAt: 2 }] }).ok).toBe(false);
    expect(checkLiveEvents({ week: '2026-11-09', events: Array.from({ length: 51 }, () => ({ id: 'a', startAt: 1, endAt: 2 })) }).ok).toBe(false);
  });

  it('cờ: bool, số, chuỗi ngắn; tên lạ hay giá trị object bị từ chối', () => {
    expect(checkLiveFlags({ guild: true, 'gacha.rate': 1.5, banner: 'tet' })).toEqual({ ok: true, value: { guild: true, 'gacha.rate': 1.5, banner: 'tet' } });
    expect(checkLiveFlags({ 'có dấu': true }).ok).toBe(false);
    expect(checkLiveFlags({ a: { b: 1 } }).ok).toBe(false);
    expect(checkLiveFlags({ a: Number.NaN }).ok).toBe(false);
    expect(checkLiveFlags([]).ok).toBe(false);
    expect(checkLiveFlags({ a: 'x'.repeat(201) }).ok).toBe(false);
  });
});
