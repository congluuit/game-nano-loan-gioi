// Số của events.json hợp kinh tế (một sự kiện tuần chơi trọn cỡ 300 đến 600 kim cương quy đổi)
// validateEvents bắt được dữ liệu hỏng. (data-events): vòng xoay 8 ô, mỗi ô chơi trọn 560 đến 600 kim cương quy đổi (giá
// và điểm một tuần chơi đều ở events-free.ts), Tân Thủ dưới Quà 7 ngày đầu.
import { describe, expect, it } from 'vitest';
import { content, eventById, eventsData, eventTextOf, eventThemesAt, gacha, heroes, heroOrder, items, loginData, mailText, shopData, unlockById, validateEvents } from '../src';
import type { EventsData, Reward } from '../src';
import { FREE_POINTS, value } from './events-free';

const itemIds = Object.keys(items);
const check = (d: EventsData) => validateEvents(d, itemIds, heroOrder, shopData.shops.map(s => s.id), gacha.banners.map(b => b.id));

describe('events.json (core-events)', () => {
  it('validateEvents sạch', () => {
    expect(check(eventsData)).toEqual([]);
  });

  it('giữ đủ id sự kiện gốc', () => {
    for (const id of ['tuan_ruong', 'tuan_cho_den', 'tuan_chieu_mo', 'tuan_tran_phap', 'ra_mat_na_tra', 'tet_2027']) expect(eventById(id)).toBeDefined();
    // 8 ô, 4 ô cũ giữ thứ tự ở đầu (tuần 09/11 vẫn Chợ Đen, 16/11 Chiêu Mộ, 23/11 Trận Pháp).
    expect(eventsData.weekly.rotation).toEqual(['tuan_ruong', 'tuan_cho_den', 'tuan_chieu_mo', 'tuan_tran_phap', 'tuan_dau_truong', 'tuan_leo_thap', 'tuan_linh_thu', 'tuan_giang_ho']);
  });

  it('mỗi ô vòng xoay chơi trọn nhận 560 đến 600 kim cương quy đổi (chưa kể tăng thưởng, mốc chọn tướng là phần cho người quay nhiều)', () => {
    for (const id of eventsData.weekly.rotation) {
      const e = eventById(id)!;
      const pts = FREE_POINTS[id]!;
      const got = (e.points?.milestones ?? []).filter(m => m.at <= pts && !m.pick).reduce((s, m) => s + value(m.reward), 0)
        + (e.login ?? []).reduce((s, r) => s + value(r), 0);
      expect(got, id).toBeGreaterThanOrEqual(560);
      expect(got, id).toBeLessThanOrEqual(600);
      // Mốc cuối tới được bằng điểm chơi đều (không có mốc chỉ người nạp mới với tới).
      expect(e.points!.milestones.at(-1)!.at, id).toBeLessThanOrEqual(pts);
    }
  });

  it('Tuần Chợ Đen: xu từ mốc đổi được món tốt nhất nhưng không vét hết cửa hàng', () => {
    const e = eventById('tuan_cho_den')!;
    const xu = e.points!.milestones.reduce((s, m) => s + m.reward.filter(r => r.item === 'xu_sukien').reduce((t, r) => t + r.qty, 0), 0);
    const all = e.shop!.goods.reduce((s, g) => s + g.cost[0]!.qty * g.limit, 0);
    expect(xu).toBeGreaterThanOrEqual(e.shop!.goods[0]!.cost[0]!.qty);
    expect(xu).toBeLessThan(all);
  });

  it('mốc chọn tướng chỉ có SSR gacha thường (không giới hạn)', () => {
    for (const e of eventsData.events) for (const m of e.points?.milestones ?? []) for (const h of m.pick ?? []) {
      expect(heroes[h]?.rarity, `${e.id} ${h}`).toBe('SSR');
      expect(gacha.limitedOnly, `${e.id} ${h}`).not.toContain(h);
    }
  });

  it('validateEvents bắt dữ liệu hỏng', () => {
    const base = eventById('tuan_cho_den')!;
    const bad = (patch: object) => check({ ...eventsData, events: eventsData.events.map(e => (e.id === base.id ? { ...e, ...patch } : e)) });
    expect(bad({ boosts: [{ kind: 'shop_free_refresh', shop: 'cho_den', count: 0 }] }).join()).toContain('làm mới miễn phí');
    expect(bad({ boosts: [{ kind: 'drop', target: 'khong_co', mult: 2 }] }).join()).toContain('target lạ');
    expect(bad({ boosts: [{ kind: 'drop', target: 'dungeon', mult: 1 }] }).join()).toContain('mult');
    expect(bad({ boosts: [{ kind: 'shop_discount', shop: 'cho_den', pct: 100 }] }).join()).toContain('giảm giá');
    expect(bad({ points: { rules: [{ event: 'shop_bought', points: 1.5 }], milestones: [{ at: 10, reward: [{ item: 'vang', qty: 1 }] }] } }).join()).toContain('nguyên dương');
    expect(bad({ points: { rules: [{ event: 'shop_bought', points: 1 }], milestones: [{ at: 10, reward: [{ item: 'vang', qty: 1 }] }, { at: 10, reward: [{ item: 'vang', qty: 1 }] }] } }).join()).toContain('tăng dần');
    expect(bad({ shop: { currency: 'xu_sukien', goods: [{ id: 'a', reward: [], cost: [{ item: 'xu_sukien', qty: 1 }], limit: 1 }] } }).join()).toContain('món a hỏng');
    expect(bad({ start: '2026-11-01T05:00:00+07:00' }).join()).toContain('start và end');
    expect(check({ ...eventsData, weekly: { ...eventsData.weekly, epoch: '2026-11-03' } }).join()).toContain('thứ Hai');
  });
});

/**
 * Lớp cố định của vòng tuần. Ước lượng bằng tay, đo thật bằng bot ở.
 * Hồ sơ một tuần của người không nạp chơi đều (kim cương ổn định khoảng 600 một ngày):
 *   - thường: 20 lượt Banner Tuần (10 phù miễn phí từ nhiệm vụ, đăng nhập, pass cộng 10 phù mua ở Quầy Phù), tiêu cỡ 4.000 kim
 *     cương (3.000 vào Quầy Phù, còn lại nhận nhanh, làm mới), điểm Tích Tiêu 4.000 + 20 x 300 = 10.000;
 *   - xả: tuần có UR mình muốn, xả phù tích 3 tuần, 60 lượt, điểm Tích Tiêu 4.000 + 60 x 300 = 22.000.
 */
const TIEU_REGULAR = 4000 + 20 * 300;
const TIEU_DUMP = 4000 + 60 * 300;

describe('vòng sự kiện tuần, lớp cố định (core-tich)', () => {
  const quay = eventById('tich_quay')!;
  const tieu = eventById('tich_tieu')!;
  const doi = eventById('doi_thuong_tuan')!;
  const reach = (e: typeof quay, pts: number) => e.points!.milestones.filter(m => m.at <= pts);
  const qty = (ms: { reward: Reward }[], item: string) => ms.reduce((s, m) => s + m.reward.filter(r => r.item === item).reduce((t, r) => t + r.qty, 0), 0);
  const shards = (ms: { featuredShards?: number }[]) => ms.reduce((s, m) => s + (m.featuredShards ?? 0), 0);

  it('bốn sự kiện cố định có mặt, đều repeat weekly và lấy mảnh UR theo Banner Tuần', () => {
    for (const id of ['tich_quay', 'tich_tieu', 'tich_nap', 'doi_thuong_tuan']) {
      const e = eventById(id)!;
      expect(e.repeat, id).toBe('weekly');
      expect(e.weeklyBanner, id).toBe(true);
    }
    expect(eventById('tich_nap')!.serverOnly).toBe(true);
  });

  it('mốc 60 lượt Tích Quay và mốc cuối Tích Tiêu là 10 mảnh UR nổi bật', () => {
    const lastQ = quay.points!.milestones.at(-1)!;
    expect(lastQ.at).toBe(60);
    expect(lastQ.featuredShards).toBe(10);
    expect(tieu.points!.milestones.at(-1)!.featuredShards).toBe(10);
  });

  it('mốc mảnh UR dành cho tuần xả: người chơi đều không tới, tuần xả tới', () => {
    expect(shards(reach(quay, 20))).toBe(0);
    expect(shards(reach(tieu, TIEU_REGULAR))).toBe(0);
    expect(shards(reach(quay, 60))).toBe(10);
    expect(shards(reach(tieu, TIEU_DUMP))).toBe(10);
  });

  it('phù trả lại mỗi tuần thường chỉ 1 đến 3 (không đẩy nhanh UR từ gacha)', () => {
    const back = qty(reach(quay, 20), 'phu_thienthu') + qty(reach(tieu, TIEU_REGULAR), 'phu_thienthu');
    expect(back).toBeGreaterThanOrEqual(1);
    expect(back).toBeLessThanOrEqual(3);
  });

  it('xu tuần từ Tích Quay đủ món mảnh UR ở tuần xả nhưng không vét hết Đổi Thưởng Tuần', () => {
    const xuAll = qty(quay.points!.milestones, 'xu_tuan');
    const shop = doi.shop!.goods.reduce((s, g) => s + g.cost[0]!.qty * g.limit, 0);
    const ur = doi.shop!.goods.find(g => g.featuredShards)!;
    expect(ur.limit).toBe(1);
    expect(xuAll).toBeGreaterThanOrEqual(ur.cost[0]!.qty);
    expect(xuAll).toBeLessThan(shop);
    // Tuần thường (20 lượt) chưa đủ xu đổi mảnh UR; 30 lượt thì đủ.
    expect(qty(reach(quay, 20), 'xu_tuan')).toBeLessThan(ur.cost[0]!.qty);
    expect(qty(reach(quay, 30), 'xu_tuan')).toBeGreaterThanOrEqual(ur.cost[0]!.qty);
  });

  it('mảnh UR của lớp cố định: tuần xả 25 mảnh, nhịp 3 tuần thường 1 tuần xả cỡ 6 mảnh một tuần', () => {
    const dump = shards(reach(quay, 60)) + shards(reach(tieu, TIEU_DUMP)) + (doi.shop!.goods.find(g => g.featuredShards)!.featuredShards ?? 0);
    expect(dump).toBe(25);
    const perWeek = dump / 4;
    expect(perWeek).toBeGreaterThanOrEqual(5);
    expect(perWeek).toBeLessThanOrEqual(8);
  });

  it('Tuần Chiêu Mộ: nhân đôi Tích Quay, Quầy Phù thêm suất ở món có thật', () => {
    const cm = eventById('tuan_chieu_mo')!;
    // Thêm bảng điểm mọi banner (không lọc banner) cho người chưa mở Banner Tuần.
    expect(cm.points!.rules).toEqual([{ event: 'gacha_pulled', points: 1 }]);
    expect(cm.boosts).toContainEqual({ kind: 'points_mult', event: 'tich_quay', mult: 2 });
    const quayPhu = shopData.shops.find(s => s.id === 'quay_phu')!;
    const extras = (cm.boosts ?? []).filter(b => b.kind === 'shop_extra');
    expect(extras.length).toBeGreaterThan(0);
    for (const b of extras) if (b.kind === 'shop_extra') {
      expect(b.shop).toBe('quay_phu');
      expect(quayPhu.pool.map(g => g.id)).toContain(b.good);
    }
  });

  it('Ấn Thiên Mệnh (đối chiếu bot 56 ngày): tuần chơi đều 10 đến 12, tuần chưa quay Banner Tuần 5 đến 7; đủ 60 ở tuần 6 đến 7', () => {
    const an = 'an_thienmenh';
    const shopAn = doi.shop!.goods.filter(g => g.reward.some(r => r.item === an));
    const xuRegular = qty(reach(quay, 20), 'xu_tuan');
    // Đổi Thưởng: xu của tuần thường đổi hết lượt Ấn (món Ấn đứng đầu thứ tự mua của bot).
    const doiAn = shopAn.reduce((s, g) => s + Math.min(g.limit, Math.floor(xuRegular / g.cost[0]!.qty)) * g.reward.find(r => r.item === an)!.qty, 0);
    const regular = qty(reach(quay, 20), an) + qty(reach(tieu, TIEU_REGULAR), an) + doiAn;
    // Chưa quay Banner Tuần (cổng ải đề xuất, hay hết phù): chỉ Tích Tiêu, mức tiêu tuần thường.
    const tieuOnly = qty(reach(tieu, TIEU_REGULAR), an);
    expect(regular).toBeGreaterThanOrEqual(10);
    expect(regular).toBeLessThanOrEqual(12);
    expect(tieuOnly).toBeGreaterThanOrEqual(5);
    expect(tieuOnly).toBeLessThanOrEqual(7);
    // Không cổng: chơi đều từ tuần 1; có cổng Banner Tuần: 2 tuần chỉ Tích Tiêu rồi chơi đều. Lục mốc 800 chưa tới trong 8 tuần đầu.
    const weekFull = (pre: number) => { let n = 0; for (let w = 1; w <= 20; w++) { n += w <= pre ? tieuOnly : regular; if (n >= 60) return w; } return Infinity; };
    for (const pre of [0, 2]) {
      expect(weekFull(pre), `${pre} tuần trước cổng`).toBeGreaterThanOrEqual(6);
      expect(weekFull(pre), `${pre} tuần trước cổng`).toBeLessThanOrEqual(7);
    }
  });

  it('xu tuần dư đổi vàng: có weeklyCoin, xu_tuan chỉ có từ lớp cố định', () => {
    expect(eventsData.weeklyCoin).toEqual({ item: 'xu_tuan', gold: 50 });
    for (const e of eventsData.events) {
      if (e.repeat) continue;
      expect(qty(e.points?.milestones ?? [], 'xu_tuan'), e.id).toBe(0);
    }
  });
});
describe('Vòng xoay 8 ô, Tân Thủ (data-events)', () => {
  it('ô mới: Đấu Trường mở theo arena, Leo Tháp theo tower, Linh Thú theo pet, Giang Hồ cho mọi người; art cùng tên khóa', () => {
    expect(eventById('tuan_dau_truong')!.feature).toBe('arena');
    expect(eventById('tuan_leo_thap')!.feature).toBe('tower');
    expect(eventById('tuan_linh_thu')!.feature).toBe('pet');
    expect(eventById('tuan_giang_ho')!.feature).toBeUndefined();
    expect(unlockById('arena')!.stage).toBe(75);
    expect(unlockById('pet')!.stage).toBe(55);
    for (const id of eventsData.weekly.rotation) expect(eventById(id)!.art, id).toBe(id);
  });

  it('boost mới: Danh Vọng, Gạch Cổng nhân 1,5; thưởng tháp, Săn Boss, Công Tác; Ổ Linh Thú gấp đôi', () => {
    expect(eventById('tuan_dau_truong')!.boosts).toEqual([
      { kind: 'currency_mult', item: 'xu_dautruong', mult: 1.5 },
      { kind: 'currency_mult', item: 'xu_thuthanh', mult: 1.5 }
    ]);
    const drops = (id: string) => (eventById(id)!.boosts ?? []).flatMap(b => (b.kind === 'drop' ? [b.target] : []));
    expect(drops('tuan_leo_thap')).toEqual(['tower', 'boss']);
    expect(drops('tuan_giang_ho')).toEqual(['expedition']);
    expect(eventById('tuan_linh_thu')!.boosts).toEqual([{ kind: 'pet_nest', mult: 2 }]);
  });

  it('Tuần Linh Thú: điểm từ ấp trứng, lên cấp thú; cửa hàng xu sự kiện bán Trứng, Linh Thực, xu từ mốc đủ một món mà không vét hết', () => {
    const e = eventById('tuan_linh_thu')!;
    expect(e.points!.rules.map(r => r.event)).toEqual(['pet_hatched', 'pet_leveled']);
    expect(e.shop!.currency).toBe('xu_sukien');
    expect(e.shop!.goods.flatMap(g => g.reward.map(r => r.item)).sort()).toEqual(['linh_thuc', 'trung_linhthu']);
    const xu = e.points!.milestones.reduce((s, m) => s + m.reward.filter(r => r.item === 'xu_sukien').reduce((t, r) => t + r.qty, 0), 0);
    const all = e.shop!.goods.reduce((s, g) => s + g.cost[0]!.qty * g.limit, 0);
    expect(xu).toBeGreaterThanOrEqual(Math.max(...e.shop!.goods.map(g => g.cost[0]!.qty)));
    expect(xu).toBeLessThan(all);
    // Giá mỗi xu gần 1 kim cương như Chợ Đen.
    for (const g of e.shop!.goods) {
      const per = value(g.reward) / g.cost[0]!.qty;
      expect(per, g.id).toBeGreaterThanOrEqual(0.9);
      expect(per, g.id).toBeLessThanOrEqual(1.1);
    }
  });

  it('Tân Thủ: lịch 7 ngày theo nhân vật, mốc theo ải và tướng mới, ít ô đăng nhập, giá trị dưới nửa Quà 7 ngày đầu', () => {
    const e = eventById('tan_thu')!;
    expect(e.schedule).toEqual({ kind: 'account', days: 7 });
    expect(e.start ?? e.end ?? e.repeat).toBeUndefined();
    expect(eventsData.weekly.rotation).not.toContain('tan_thu');
    expect(e.art).toBe('tan_thu');
    expect(e.points!.rules.map(r => r.event).sort()).toEqual(['hero_obtained', 'stage_cleared']);
    expect(e.login!.length).toBeLessThanOrEqual(3);
    const total = e.points!.milestones.reduce((s, m) => s + value(m.reward), 0) + e.login!.reduce((s, r) => s + value(r), 0);
    // Quà 7 ngày đầu (login.json week), chỉ phần vật phẩm, chưa kể hai tướng tặng.
    const week = loginData.week.reduce((s, d) => s + value(d.reward), 0);
    expect(week).toBeGreaterThan(1500);
    expect(total).toBeGreaterThan(500);
    expect(total).toBeLessThan(week / 2);
  });

  it('validateEvents bắt dữ liệu hỏng của phần', () => {
    const patchOf = (id: string) => (patch: object) => check({ ...eventsData, events: eventsData.events.map(e => (e.id === id ? { ...e, ...patch } : e)) }).join();
    const cd = patchOf('tuan_cho_den');
    expect(cd({ boosts: [{ kind: 'currency_mult', item: 'khong_co', mult: 2 }] })).toContain('currency_mult');
    expect(cd({ boosts: [{ kind: 'currency_mult', item: 'xu_dautruong', mult: 1 }] })).toContain('currency_mult');
    expect(cd({ boosts: [{ kind: 'pet_nest', mult: 1 }] })).toContain('pet_nest');
    expect(cd({ boosts: [{ kind: 'shop_discount', shop: '*', pct: 10 }] })).toBe('');
    expect(cd({ boosts: [{ kind: 'shop_discount', shop: 'khong_co', pct: 10 }] })).toContain('không có cửa hàng');
    const tt = patchOf('tan_thu');
    expect(tt({ schedule: { kind: 'account', days: 0 } })).toContain('schedule hỏng');
    expect(tt({ schedule: undefined })).toContain('weekly.rotation');
    expect(tt({ schedule: { kind: 'account', days: 7 }, repeat: 'weekly' })).toContain('schedule account');
    const tieu = patchOf('tich_tieu');
    expect(tieu({ board: { rewards: [{ upTo: 3, reward: [{ item: 'kimcuong', qty: 1 }] }, { upTo: 1, reward: [{ item: 'kimcuong', qty: 1 }] }] } })).toContain('upTo');
    expect(tieu({ board: { rewards: [{ upTo: 1, reward: [] }] } })).toContain('thưởng hỏng');
    const boss = { team: ['bach_cot_tinh'], hp: 1000, fightsPerDay: 3, pointsPerPct: 1, milestones: [{ pct: 50, reward: [{ item: 'kimcuong', qty: 1 }] }] };
    expect(tieu({ boss })).toBe('');
    expect(tieu({ boss: { ...boss, team: [] } })).toContain('team');
    expect(tieu({ boss: { ...boss, fightsPerDay: 0 } })).toContain('fightsPerDay');
    expect(tieu({ boss: { ...boss, milestones: [{ pct: 50, reward: [{ item: 'kimcuong', qty: 1 }] }, { pct: 40, reward: [{ item: 'kimcuong', qty: 1 }] }] } })).toContain('tăng dần');
    expect(patchOf('tuan_ruong')({ points: undefined, boss })).toContain('boss cần bảng điểm');
  });
});

// Sự kiện Gỡ Quảng Cáo của stunt Hội chiếm app.
describe('Gỡ Quảng Cáo (stunt mùa 2)', () => {
  const e = eventById('go_quang_cao')!;
  const vn = (iso: string) => Date.parse(`${iso}+07:00`);

  it('cố định 18/01 05:00 tới 05:00, cờ giao diện hoi_chiem_app, boss máu chung là Thông Báo Cập Nhật', () => {
    expect(e).toMatchObject({ start: '2027-01-18T05:00:00+07:00', end: '2027-01-22T05:00:00+07:00', theme: 'hoi_chiem_app' });
    expect(e.boss!.team).toEqual(['thong_bao_cap_nhat']);
    expect(content.heroes['thong_bao_cap_nhat']).toBeDefined();
    expect(e.points!.rules).toContainEqual({ event: 'battle_end', filter: { win: true }, points: 1 });
    expect(eventTextOf('go_quang_cao').name).toBe('Gỡ Quảng Cáo');
  });

  it('eventThemesAt bật đúng khoảng stunt, ngoài khoảng là giao diện thường', () => {
    expect(eventThemesAt(vn('2027-01-18T04:59:00'))).toEqual([]);
    expect(eventThemesAt(vn('2027-01-18T05:00:00'))).toEqual(['hoi_chiem_app']);
    expect(eventThemesAt(vn('2027-01-21T23:00:00'))).toEqual(['hoi_chiem_app']);
    expect(eventThemesAt(vn('2027-01-22T05:00:00'))).toEqual([]);
  });

  it('thưởng chơi trọn (mốc điểm cộng mốc biển chung) dưới một sự kiện tuần', () => {
    const got = [...e.points!.milestones, ...e.boss!.milestones].reduce((s, m) => s + value(m.reward), 0);
    expect(got).toBeGreaterThan(300);
    expect(got).toBeLessThan(580);
  });

  it('validateEvents bắt theme lạ hay theme ở sự kiện không cố định', () => {
    const bad = (id: string, patch: object) => check({ ...eventsData, events: eventsData.events.map(x => (x.id === id ? { ...x, ...patch } : x)) }).join();
    expect(bad('go_quang_cao', { theme: 'khong_co' })).toContain('theme');
    expect(bad('tuan_ruong', { theme: 'hoi_chiem_app' })).toContain('theme');
  });

  // Máu chung theo điểm, nút Để sau, thư xin lỗi.
  it('máu chung là số biển (shared points): hp nhỏ, cỡ 20 người chơi đều gỡ xong khoảng ngày thứ ba', () => {
    const b = e.boss!;
    expect(b.shared).toBe('points');
    // 20 người (EVENT_BOSS_REF_FIGHTERS của api). Điểm mỗi ngày đo bằng bot (packages/core/test/bot, 13 bot
    // người không nạp vào 02/11, 16/11, 28/12 và người nạp vừa, chơi đủ 3 lượt đánh biển): 76 tới 234, tứ phân vị khoảng 95 và 179,
    // trung vị 146 (lượt đánh biển chiếm phần lớn, trận thắng chỉ 1 tới 30 điểm mỗi ngày). Cụm ở tứ phân vị gỡ xong trong 1,3 ngày
    // tới trước khi hết lượt 4 ngày, cụm trung vị khoảng chiều ngày thứ ba. Bản (2000, ước 20 x 40) hết trong khoảng 0,7 ngày.
    for (const perDay of [95, 179]) {
      const days = b.hp / (20 * perDay);
      expect(days, `${perDay} điểm mỗi ngày`).toBeGreaterThanOrEqual(1.3);
      expect(days, `${perDay} điểm mỗi ngày`).toBeLessThan(4);
    }
    expect(b.hp / (20 * 146)).toBeGreaterThanOrEqual(2.4);
    expect(b.hp / (20 * 146)).toBeLessThanOrEqual(2.7);
  });

  it('Để sau và thư xin lỗi: chơi trọn cả Để sau mỗi ngày và quà thư không vượt một sự kiện tuần', () => {
    const s = e.stunt!;
    expect(s.dismiss).toEqual([{ item: 'kimcuong', qty: 5 }]);
    expect(s.dismissDaily).toBe(4);
    const days = (Date.parse(e.end!) - Date.parse(e.start!)) / 86_400_000;
    expect(days).toBe(4);
    const full = [...e.points!.milestones, ...e.boss!.milestones].reduce((t, m) => t + value(m.reward), 0)
      + days * s.dismissDaily * value(s.dismiss) + value(s.apology.reward);
    expect(full).toBeGreaterThan(500);
    expect(full).toBeLessThanOrEqual(600);
    // Chữ thư: tiêu đề tối đa 30 ký tự, 2 đến 4 câu.
    const t = mailText[s.apology.mail]!;
    expect(t.title).toBe('Xin lỗi vụ Hội chiếm app');
    expect([...t.title].length).toBeLessThanOrEqual(30);
    const sentences = t.body.split(/[.!?]/).filter(x => x.trim()).length;
    expect(sentences).toBeGreaterThanOrEqual(2);
    expect(sentences).toBeLessThanOrEqual(4);
  });

  it('validateEvents bắt stunt hỏng, shared lạ', () => {
    const bad = (id: string, patch: object) => check({ ...eventsData, events: eventsData.events.map(x => (x.id === id ? { ...x, ...patch } : x)) }).join();
    const st = e.stunt!;
    expect(bad('tuan_ruong', { stunt: st })).toContain('stunt chỉ ở sự kiện có theme');
    expect(bad('go_quang_cao', { stunt: { ...st, dismiss: [] } })).toContain('stunt dismiss');
    expect(bad('go_quang_cao', { stunt: { ...st, dismiss: [{ item: 'khong_co', qty: 1 }] } })).toContain('stunt dismiss');
    expect(bad('go_quang_cao', { stunt: { ...st, dismissDaily: 0 } })).toContain('dismissDaily');
    expect(bad('go_quang_cao', { stunt: { ...st, dismissDaily: 2.5 } })).toContain('dismissDaily');
    expect(bad('go_quang_cao', { stunt: { ...st, apology: { mail: '', reward: [] } } })).toContain('khóa thư');
    expect(bad('go_quang_cao', { stunt: { ...st, apology: { mail: 'm', reward: [{ item: 'vang', qty: 0 }] } } })).toContain('apology có quà hỏng');
    expect(bad('go_quang_cao', { boss: { ...e.boss!, shared: 'tim' } })).toContain('shared');
  });
});
