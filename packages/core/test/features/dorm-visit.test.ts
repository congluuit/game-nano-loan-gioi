// Thăm nhà bạn: tướng ra sân, tưới cây hộ, sticker bảng tin, dọn save, trần kinh tế khi khu được tưới hết lượt.
import { describe, expect, it } from 'vitest';
import { dormData, friendsData, guildData, intimacyData, stickerData } from '@nxt/data';
import { dormBoard, dormCard, dormShow, dormVisitView, makeCtx, migrate, serverResolved } from '../../src';
import type { Command, Ctx, DormExt, PlayerState } from '../../src';
import { mustFail, mustOk, setup, withItems } from '../helpers';

const HOUR = 3_600_000, DAY = 24 * HOUR, HALF = dormData.visit.waterMinutes * 60_000;
const T0 = Date.UTC(2026, 11, 25, 3, 0, 0);
const at = (now: number, dorm?: DormExt, system = false): Ctx => ({ ...makeCtx(now, 7, true), system, ...(dorm ? { ext: { dorm } } : {}) });
const sys = (now: number) => at(now, undefined, true);
const c = at(T0).content;
const o = (now = T0) => ({ now, content: c });
function player(cleared = 60): PlayerState {
  const { state } = setup({ now: T0 });
  return { ...state, campaign: { ...state.campaign, cleared }, idle: { ...state.idle, lastClaimAt: T0 } };
}
const me = player();
const ids = Object.keys(me.heroes);
const assign = (station: 'bep' | 'vuon' | 'san', hero: string, hours = 8): Command => ({ kind: 'dorm_assign', station, heroes: [hero], hours });
const water = (friend = 'b'): Command => ({ kind: 'dorm_water', friend });
const watered = (by: string): Command => ({ kind: 'dorm_watered', by });
const stuck = (by: string, sticker = guildData.stickers[0]!): Command => ({ kind: 'dorm_stuck', by, sticker });
const yes: DormExt = { water: { station: 'vuon' }, stick: { ok: true } };

describe('tướng ra sân', () => {
  it('chưa chọn thì như cũ; đã chọn thì người được chọn lên trước, ai có ca đứng ở trạm, còn chỗ mới tới người khác', () => {
    let s = mustOk(mustOk(me, assign('bep', ids[0]!), at(T0)).state, assign('san', ids[1]!), at(T0)).state;
    expect(dormCard(s, o()).crew.slice(0, 2).map(m => m.id)).toEqual([ids[0], ids[1]]);
    s = mustOk(s, { kind: 'dorm_show', heroes: [ids[4]!, ids[1]!] }, at(T0)).state;
    const card = dormCard(s, o());
    expect(card.crew.map(m => m.id).slice(0, 3).sort()).toEqual([ids[0]!, ids[1]!, ids[4]!].sort());
    expect(card.crew.find(m => m.id === ids[1])!.st).toBe('san');
    expect(card.crew.find(m => m.id === ids[4])!.st).toBeUndefined();
    expect(mustOk(s, { kind: 'dorm_show', heroes: [] }, at(T0)).state.dorm!.show).toBeUndefined();
  });

  it('chọn đủ sáu người thì người đang làm mà không được chọn không ra sân, trạm vẫn báo có ca', () => {
    const six = ids.slice(0, dormData.crew), job = ids[dormData.crew]!;
    const s = mustOk(mustOk(me, assign('vuon', job), at(T0)).state, { kind: 'dorm_show', heroes: six }, at(T0)).state;
    const card = dormCard(s, o());
    expect(card.crew.map(m => m.id).sort()).toEqual([...six].sort());
    expect(card.busy).toEqual(['vuon']);
    expect(dormCard(s, o(T0 + 9 * HOUR)).busy).toEqual([]);
  });

  it('quá số người, trùng, tướng chưa có thì chặn', () => {
    expect(mustFail(me, { kind: 'dorm_show', heroes: ids.slice(0, dormData.crew + 1) }, at(T0))).toContain('tối đa');
    expect(mustFail(me, { kind: 'dorm_show', heroes: [ids[0]!, ids[0]!] }, at(T0))).toContain('một lần');
    expect(mustFail(me, { kind: 'dorm_show', heroes: ['la'] }, at(T0))).toContain('Chưa có');
  });

  it('thẻ khu chỉ có phần để vẽ, không lộ giờ giấc, lương, đồ trong kho hay khách của chủ', () => {
    let s = mustOk(withItems(me, { vang: 5 }), assign('bep', ids[0]!), at(T0)).state;
    s = mustOk(mustOk(s, watered('khach_bi_mat'), sys(T0)).state, stuck('khach_bi_mat'), sys(T0)).state;
    const card = dormCard(s, o());
    expect(Object.keys(card).sort()).toEqual(['busy', 'crew', 'lv', 'points', 'put']);
    for (const m of card.crew) expect(Object.keys(m).every(k => ['id', 'skin', 'st', 'slot', 'done'].includes(k))).toBe(true);
    expect(JSON.stringify(card)).not.toMatch(/khach|"(end|pct|hours|vang|stage)"/);
  });
});

describe('tưới cây hộ, phía chủ khu', () => {
  const job = mustOk(mustOk(me, assign('bep', ids[0]!, 4), at(T0)).state, assign('vuon', ids[1]!), at(T0)).state;

  it('ca còn lâu nhất về sớm 30 phút; cùng một người gửi lại không rút thêm', () => {
    const r = mustOk(job, watered('a'), sys(T0));
    expect(r.result.meta).toMatchObject({ station: 'vuon' });
    expect(r.state.dorm!.jobs.map(j => j.end)).toEqual([T0 + 4 * HOUR, T0 + 8 * HOUR - HALF]);
    const again = mustOk(r.state, watered('a'), sys(T0 + 1));
    expect(again.result.meta).toMatchObject({ dup: true });
    expect(again.state.dorm!.jobs).toEqual(r.state.dorm!.jobs);
    expect(mustOk(r.state, watered('b'), sys(T0)).state.dorm!.jobs[1]!.end).toBe(T0 + 8 * HOUR - 2 * HALF);
  });

  it('ca sắp xong thì xong luôn, không lùi về quá khứ; lương giữ nguyên', () => {
    const now = T0 + 8 * HOUR - 60_000, r = mustOk(job, watered('a'), sys(now)).state;
    expect(r.dorm!.jobs[1]!.end).toBe(now);
    expect(r.dorm!.jobs[1]).toMatchObject({ hours: 8, pct: job.dorm!.jobs[1]!.pct });
  });

  it('không có ca chạy, đủ lượt, chưa mở, không phải hệ thống thì từ chối', () => {
    expect(mustFail(me, watered('a'), sys(T0))).toContain('không có ca');
    expect(mustFail(job, watered('a'), sys(T0 + DAY))).toContain('không có ca');
    let s = job;
    for (let i = 0; i < dormData.visit.waterPerDorm; i++) s = mustOk(s, watered(`g${i}`), sys(T0)).state;
    expect(mustFail(s, watered('nua'), sys(T0))).toContain('đủ rồi');
    expect(mustFail(player(10), watered('a'), sys(T0))).toContain('chưa mở');
    expect(mustFail(job, watered('a'), at(T0))).toContain('hệ thống');
    // Sang ngày thì đếm lại.
    const next = mustOk(s, assign('san', ids[2]!), at(T0 + DAY)).state;
    mustOk(next, watered('g0'), sys(T0 + DAY));
  });
});

describe('tưới cây hộ, phía khách', () => {
  it('mỗi nhà một lần một ngày, tối đa 10 nhà, mỗi lượt 1 Tim', () => {
    let s = me;
    for (let i = 0; i < dormData.visit.waterFriends; i++) {
      const r = mustOk(s, water(`f${i}`), at(T0, yes));
      expect(r.result.reward).toEqual([{ item: 'tim', qty: 1 }]);
      s = r.state;
    }
    expect(s.items['tim']).toBe((me.items['tim'] ?? 0) + 10);
    expect(mustFail(s, water('f0'), at(T0, yes))).toContain('rồi');
    expect(mustFail(s, water('khac'), at(T0, yes))).toContain('10 nhà');
    expect(dormVisitView(s, o()).left).toBe(0);
    expect(dormVisitView(s, o(T0 + DAY)).left).toBe(10);
  });

  it('chung mức Tim nhận mỗi ngày với Bạn bè: hết mức thì vẫn tưới được nhưng không có Tim', () => {
    const cap = friendsData.heart.receiveCap;
    const one = mustOk(me, water(), at(T0, yes)).state;
    expect(one.friends!.claimed).toBe(1);
    const full = { ...one, friends: { ...one.friends!, claimed: cap } };
    const r = mustOk(full, water('d'), at(T0, yes));
    expect(r.result.reward).toEqual([]);
    expect(r.result.meta).toMatchObject({ tim: 0 });
    expect(r.state.friends!.claimed).toBe(cap);
  });

  it('chủ khu từ chối hay không có mạng thì báo, không tốn lượt', () => {
    expect(mustFail(me, water(), at(T0, { water: { error: 'Bạn này đang không có ca nào chạy' } }))).toContain('không có ca');
    expect(mustFail(me, water(), at(T0))).toContain('cần có mạng');
    expect(serverResolved('dorm_water') && serverResolved('dorm_stick')).toBe(true);
  });
});

describe('bảng tin', () => {
  const free = guildData.stickers[0]!, paid = stickerData.stickers.find(x => !guildData.stickers.includes(x.id))!;

  it('chỉ dán sticker mình có, mỗi nhà một lần một ngày', () => {
    const put = (s: PlayerState, sticker: string, friend = 'b') => ({ s, cmd: { kind: 'dorm_stick', friend, sticker } as Command });
    const no = put(me, paid.id);
    expect(mustFail(no.s, no.cmd, at(T0, yes))).toContain('chưa có sticker');
    mustOk(withItems(me, { [paid.item]: 1 }), no.cmd, at(T0, yes));
    const s = mustOk(me, put(me, free).cmd, at(T0, yes)).state;
    expect(mustFail(s, put(s, free).cmd, at(T0, yes))).toContain('rồi');
    mustOk(s, put(s, free, 'c').cmd, at(T0, yes));
    mustOk(s, put(s, free).cmd, at(T0 + DAY, yes));
  });

  it('chủ khu: gửi lại không thêm, bảng giữ số lượng có hạn, gỡ rồi thì khách không dán lại trong ngày, có dấu chưa xem', () => {
    let s = mustOk(me, stuck('a'), sys(T0)).state;
    s = mustOk(s, stuck('a', guildData.stickers[1]!), sys(T0 + 1)).state;
    expect(s.dorm!.board).toEqual([{ by: 'a', s: free, at: T0 }]);
    expect(dormBoard(s, o()).fresh).toBe(1);
    s = mustOk(s, { kind: 'dorm_board_seen' }, at(T0 + 5)).state;
    expect(dormBoard(s, o()).fresh).toBe(0);
    s = mustOk(s, { kind: 'dorm_unstick', by: 'a', at: T0 }, at(T0 + 6)).state;
    expect(s.dorm!.board).toEqual([]);
    expect(mustFail(s, { kind: 'dorm_unstick', by: 'a', at: T0 }, at(T0 + 6))).toContain('gỡ rồi');
    expect(mustOk(s, stuck('a'), sys(T0 + 7)).result.meta).toMatchObject({ dup: true });
    for (let i = 0; i < 20; i++) s = mustOk(s, stuck(`g${i}`), sys(T0 + 10 + i)).state;
    expect(s.dorm!.board).toHaveLength(dormData.visit.board);
    expect(dormBoard(s, o()).notes[0]!.by).toBe('g19');
    expect(mustFail(s, stuck('z'), at(T0))).toContain('hệ thống');
  });
});

describe('save và kinh tế', () => {
  it('nạp lại save giữ nguyên, phần hỏng bị bỏ', () => {
    let s = mustOk(me, { kind: 'dorm_show', heroes: [ids[0]!] }, at(T0)).state;
    s = mustOk(mustOk(s, stuck('a'), sys(T0)).state, water('b'), at(T0, yes)).state;
    s = mustOk(s, { kind: 'dorm_board_seen' }, at(T0)).state;
    expect(migrate(JSON.parse(JSON.stringify(s)), T0).dorm).toEqual(s.dorm);
    const raw = JSON.parse(JSON.stringify(s)) as { dorm: Record<string, unknown> };
    raw.dorm = { ...raw.dorm, show: ['la', ids[0], ids[0], 5], board: [null, { by: 'a' }, { by: 'a', s: 'x', at: 1, name: 'lạ' }], visit: { day: 'd', water: [1, 'b', 'b'] }, guests: 7, seen: -1 };
    const d = migrate(raw, T0).dorm!;
    expect(d.show).toEqual([ids[0]]);
    expect(d.board).toEqual([{ by: 'a', s: 'x', at: 1 }]);
    expect(d.visit).toEqual({ day: 'd', water: ['b'], stick: [] });
    expect(d.guests).toBeUndefined();
    expect(d.seen).toBeUndefined();
    expect(dormShow(migrate(raw, T0), o())).toEqual([ids[0]]);
  });

  it('khu được tưới hết lượt mỗi ngày: kinh nghiệm dưới 14% treo máy, rau dưới mức quà một ngày, ca 8 giờ còn ít nhất 5 giờ', () => {
    const saved = (dormData.visit.waterPerDorm * dormData.visit.waterMinutes) / 60;
    // Mỗi lượt rút một ca, nên cả khu chỉ thêm được saved giờ làm một ngày; dồn hết vào một trạm là trường hợp cao nhất.
    const pct = 100 + dormData.hobbyPct + dormData.bondPct * intimacyData.levels.length + dormData.upgrade.pct * dormData.upgrade.price.length;
    const work = (dormData.perStation * 24 + saved) * pct;
    const share = (work * dormData.stations.find(x => x.id === 'san')!.expMinutes!) / 100 / 1440;
    expect(share).toBeLessThan(0.14);
    const veg = work / (dormData.stations.find(x => x.id === 'vuon')!.hoursPerItem! * 100);
    expect(veg).toBeLessThan(intimacyData.giftsPerDay);
    expect(veg * intimacyData.gifts.find(g => g.id === 'gio_rau')!.points).toBeLessThan(150);
    expect(8 - saved).toBeGreaterThanOrEqual(5);
  });
});
