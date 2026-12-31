// Admin sửa thưởng lượt sắp chạy (validateLivePatch, applyLivePatches qua applyLiveEvents) và danh sách
// sự kiện tự chạy N ngày tới (upcomingLive).
import { describe, expect, it } from 'vitest';
import type { EventDef } from '@nxt/data';
import { activeEvents, applyLiveEvents, defaultContent, upcomingLive, validateLivePatch } from '../src';
import type { EventPatch, GameContent, LiveEvents } from '../src';
import { liveRunOf } from '../src/live-review';

const vn = (iso: string) => Date.parse(`${iso}+07:00`);
const NOW = vn('2026-11-01T10:00:00');
const content = defaultContent();
const live = (extra: Partial<LiveEvents>): LiveEvents => ({ week: '2026-11-02', events: [], at: 0, ...extra });

/** Lễ (bản cố định) đầu tiên bắt đầu sau NOW có quà đăng nhập, mốc điểm và cửa hàng. */
const holiday: EventDef = content.events.events.find(e =>
  e.holiday && e.start && Date.parse(e.start) > NOW && e.login?.length && e.points?.milestones.length && e.shop?.goods.length)!;
/** Sự kiện lớp mọi tuần có mốc điểm. */
const weekly: EventDef = content.events.events.find(e => e.repeat === 'weekly' && !e.launch && e.points?.milestones.length)!;
const WEEK_A = '2026-11-16';
const WEEK_B = '2026-11-23';
const runA = `${weekly.id}@${WEEK_A}`;

const gem = (qty: number) => [{ item: 'kimcuong', qty }];
const loginPatch = (n: number, qty = 7): EventPatch => ({ login: Array.from({ length: n }, () => gem(qty)) });

describe('validateLivePatch', () => {
  it('bản sửa đúng: cùng số ô, vật phẩm có thật, số dương', () => {
    expect(holiday).toBeTruthy();
    expect(validateLivePatch(holiday.id, loginPatch(holiday.login!.length), content)).toEqual([]);
    const shopGood = holiday.shop!.goods[0]!;
    expect(validateLivePatch(holiday.id, { shop: { [shopGood.id]: { cost: gem(1), limit: 3 } } }, content)).toEqual([]);
  });

  it('sai độ dài mảng bị từ chối (không thêm bớt ô, mốc)', () => {
    const errs = validateLivePatch(holiday.id, loginPatch(holiday.login!.length + 1), content);
    expect(errs.join(';')).toContain(`đúng ${holiday.login!.length} phần`);
    const ms = holiday.points!.milestones.length;
    expect(validateLivePatch(holiday.id, { milestones: Array.from({ length: ms - 1 }, () => gem(1)) }, content).length).toBeGreaterThan(0);
  });

  it('vật phẩm không có thật, số lượng không dương bị từ chối', () => {
    const n = holiday.login!.length;
    const bad = loginPatch(n);
    bad.login![0] = [{ item: 'khong_co_mon_nay', qty: 1 }];
    bad.login![1] = [{ item: 'kimcuong', qty: 0 }];
    const errs = validateLivePatch(holiday.id, bad, content);
    expect(errs.some(e => e.includes('không có vật phẩm khong_co_mon_nay'))).toBe(true);
    expect(errs.some(e => e.includes('phải là số nguyên dương'))).toBe(true);
  });

  it('thiếu quyền: không sửa được luật điểm, ngày, boss, kind; món không có, giới hạn sai', () => {
    const errs = validateLivePatch(holiday.id, { start: '2027-01-01T05:00:00+07:00', points: {} } as unknown as EventPatch, content);
    expect(errs.some(e => e.startsWith('Không sửa được trường start'))).toBe(true);
    expect(errs.some(e => e.startsWith('Không sửa được trường points'))).toBe(true);
    const shop = validateLivePatch(holiday.id, { shop: { khong_co: { limit: 1 }, [holiday.shop!.goods[0]!.id]: { limit: 0, rule: 1 } } } as unknown as EventPatch, content);
    expect(shop.some(e => e.includes('không có món khong_co'))).toBe(true);
    expect(shop.some(e => e.includes('giới hạn phải là số nguyên dương'))).toBe(true);
    expect(shop.some(e => e.includes('không sửa được rule'))).toBe(true);
    expect(validateLivePatch(holiday.id, {}, content)).toEqual(['Bản sửa không có phần nào']);
  });

  it('lượt không có, lượt theo nhân vật, lượt đã bắt đầu (có now) bị từ chối', () => {
    expect(validateLivePatch('khong_co_luot', loginPatch(1), content)[0]).toContain('Không có lượt');
    const acct = content.events.events.find(e => e.schedule);
    if (acct) expect(validateLivePatch(acct.id, loginPatch(acct.login?.length ?? 1), content)[0]).toContain('Không có lượt');
    const ok = loginPatch(holiday.login!.length);
    expect(validateLivePatch(holiday.id, ok, content, NOW)).toEqual([]);
    expect(validateLivePatch(holiday.id, ok, content, Date.parse(holiday.start!) + 1)).toContain('Lượt đã bắt đầu, không sửa được nữa');
  });

  it('lượt tuần theo <id>@<thứ Hai>: thứ Hai có trong lịch thì nhận, ngày khác thứ Hai thì không', () => {
    expect(liveRunOf(content, runA)?.weekly).toBe(true);
    const ms = weekly.points!.milestones.length;
    expect(validateLivePatch(runA, { milestones: Array.from({ length: ms }, () => gem(5)) }, content)).toEqual([]);
    expect(validateLivePatch(`${weekly.id}@2026-11-17`, { milestones: Array.from({ length: ms }, () => gem(5)) }, content)[0]).toContain('Không có lượt');
  });
});

describe('applyLiveEvents áp patches', () => {
  const defOf = (c: GameContent, id: string) => c.events.events.find(e => e.id === id)!;

  it('bản đúng thay thưởng lễ; bản sai độ dài bị bỏ cả bản', () => {
    const n = holiday.login!.length;
    const c = applyLiveEvents(content, live({ patches: { [holiday.id]: loginPatch(n, 11) } }));
    expect(defOf(c, holiday.id).login).toEqual(Array.from({ length: n }, () => gem(11)));
    expect(defOf(c, holiday.id).start).toBe(holiday.start);
    expect(defOf(c, holiday.id).points).toEqual(holiday.points);
    // Gốc không bị sửa.
    expect(defOf(content, holiday.id).login).toEqual(holiday.login);

    const bad = applyLiveEvents(content, live({ patches: { [holiday.id]: { ...loginPatch(n - 1, 11), milestones: holiday.points!.milestones.map(() => gem(3)) } } }));
    expect(defOf(bad, holiday.id).login).toEqual(holiday.login);
    expect(defOf(bad, holiday.id).points).toEqual(holiday.points);
  });

  it('lượt tuần chỉ đổi đúng tuần đó, khóa lượt giữ nguyên', () => {
    const ms = weekly.points!.milestones.length;
    const patch: EventPatch = { milestones: Array.from({ length: ms }, (_, i) => gem(100 + i)) };
    const c = applyLiveEvents(content, live({ patches: { [runA]: patch } }));
    const inA = activeEvents(vn(`${WEEK_A}T12:00:00`), c).find(r => r.def.id === weekly.id)!;
    expect(inA.run).toBe(runA);
    expect(inA.def.points!.milestones.map(m => m.reward)).toEqual(patch.milestones);
    expect(inA.def.points!.rules).toEqual(weekly.points!.rules);
    const inB = activeEvents(vn(`${WEEK_B}T12:00:00`), c).filter(r => r.def.id === weekly.id);
    expect(inB).toHaveLength(1);
    expect(inB[0]!.run).toBe(`${weekly.id}@${WEEK_B}`);
    expect(inB[0]!.def.points!.milestones).toEqual(weekly.points!.milestones);
    expect(activeEvents(vn(`${WEEK_A}T12:00:00`), c).filter(r => r.def.id === weekly.id)).toHaveLength(1);
  });
});

describe('upcomingLive', () => {
  it('liệt kê lễ, sự kiện tuần, Banner Tuần trong khoảng, sắp theo startAt, kèm patched, reviewed', () => {
    const start = vn('2026-11-08T12:00:00');
    const n = holiday.login!.length;
    const l = live({
      patches: { [holiday.id]: loginPatch(n) },
      reviews: { 'banner:2026-11-16': { by: 'admin@nano', at: 123 } }
    });
    const items = upcomingLive(applyLiveEvents(content, l), l, start, 14);
    expect(items.length).toBeGreaterThan(0);
    for (let i = 1; i < items.length; i++) expect(items[i]!.startAt).toBeGreaterThanOrEqual(items[i - 1]!.startAt);
    for (const it of items) {
      expect(it.startAt).toBeGreaterThanOrEqual(start);
      expect(it.startAt).toBeLessThanOrEqual(start + 14 * 86_400_000);
      expect(it.summary.length).toBeGreaterThan(0);
    }
    const keys = items.map(i => i.key);
    expect(keys).toContain('banner:2026-11-16');
    expect(keys).toContain(`${weekly.id}@2026-11-16`);
    const weeklyItem = items.find(i => i.key === `${weekly.id}@2026-11-16`)!;
    expect(weeklyItem.kind).toBe('weekly');
    expect(items.find(i => i.key === 'banner:2026-11-16')!.reviewed).toEqual({ by: 'admin@nano', at: 123 });
    if (Date.parse(holiday.start!) <= start + 14 * 86_400_000) {
      const h = items.find(i => i.key === holiday.id)!;
      expect(h.kind).toBe('holiday');
      expect(h.patched).toBe(true);
      expect(h.summary).toContain(`${n} ô đăng nhập`);
    }
  });

  it('lượt tuần đã sửa vẫn mang khóa <id>@<thứ Hai>, patched true', () => {
    const ms = weekly.points!.milestones.length;
    const l = live({ patches: { [runA]: { milestones: Array.from({ length: ms }, () => gem(9)) } } });
    const items = upcomingLive(applyLiveEvents(content, l), l, vn('2026-11-15T12:00:00'), 7);
    const it = items.filter(i => i.id === weekly.id);
    expect(it).toHaveLength(1);
    expect(it[0]!.key).toBe(runA);
    expect(it[0]!.kind).toBe('weekly');
    expect(it[0]!.patched).toBe(true);
  });

  it('nội dung hẹn giờ tới ngày ra mắt (tướng, chương, skin, gói), đè của admin trong live.release', () => {
    const at = vn('2026-12-25T12:00:00');
    const items = upcomingLive(content, live({}), at, 7);
    const rel = items.filter(i => i.kind === 'release');
    expect(rel.map(i => i.key)).toContain('hero:hang_nga');
    expect(rel.map(i => i.key)).toContain('chapter:11');
    expect(rel.map(i => i.key)).not.toContain('hero:than_cong_bao');
    expect(rel.find(i => i.key === 'hero:hang_nga')!.startAt).toBe(vn('2026-12-28T05:00:00'));
    expect(rel.find(i => i.key === 'chapter:11')!.summary).toBe('Mở Chương 11');
    // Tên skin, gói theo chữ hiển thị, không lặp "Trang phục" của tên vật phẩm.
    expect(rel.find(i => i.key === 'skin:chu_du_phao_hoa')!.summary).toBe('Mở bán trang phục Chu Du Pháo Hoa Giao Thừa');
    expect(rel.find(i => i.key === 'product:skin_chu_du_phao_hoa')!.summary).toBe('Mở bán gói Chu Du Pháo Hoa Giao Thừa');
    for (const i of rel) expect(i.summary).not.toMatch(/trang phục trang phục/i);
    // Admin dời Thân Công Báo vào tuần này.
    const moved = upcomingLive(content, live({ release: { 'hero:than_cong_bao': '2026-12-30T05:00:00+07:00' } }), at, 7);
    expect(moved.find(i => i.key === 'hero:than_cong_bao')?.startAt).toBe(vn('2026-12-30T05:00:00'));
  });
});
