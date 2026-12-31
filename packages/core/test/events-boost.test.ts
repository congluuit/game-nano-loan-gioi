// GameEvent mới (pet_hatched, pet_leveled, friend_heart_sent, tag team của battle_end), boost mới (drop đích
// tower, boss, expedition; currency_mult; pet_nest; cửa hàng '*'), lượt theo nhân vật (schedule account) và thẻ khóa của eventsView.
// Sự kiện thử dựng ngay trong test (không phụ thuộc số của events.json đang được sửa).
import { describe, expect, it } from 'vitest';
import { MAIN_TOWER, mergeReward, petData, petNestFood, petShardItem, towerFloor } from '@nxt/data';
import type { EventBoost, EventDef, Reward } from '@nxt/data';
import { apply, eventsView, makeCtx, unlockLabel } from '../src';
import type { Ctx, GameContent, PlayerState, Slot } from '../src';
import { battleTeamSize } from '../src/events';
import {
  activeEvents, activeEventsFor, applyCurrencyMult, eventCurrencyMult, eventDropMult, eventFreeRefresh, eventPetNestExtra, eventShopDiscount,
  trackEventPoints
} from '../src/reducers/events';
import { addMail } from '../src/reducers/mail';
import { expectNoNegative, mustOk, NOW, setup } from './helpers';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const iso = (ms: number) => new Date(ms).toISOString();
const { state: base, ctx } = setup();
const C = ctx.content;

/** Sự kiện cố định thử chạy [start, end) với các boost cho trước. */
const boostDef = (boosts: EventBoost[], start = NOW - DAY, end = NOW + 2 * DAY, id = 'thu_boost'): EventDef =>
  ({ id, kind: 'double', start: iso(start), end: iso(end), boosts });
const withDefs = (...defs: EventDef[]): GameContent => ({ ...C, events: { ...C.events, events: [...C.events.events, ...defs] } });
const ctxWith = (content: GameContent, now = NOW, extra: Partial<Ctx> = {}): Ctx => ({ ...makeCtx(now, 42), content, ...extra });
const opened = (cleared = 300): PlayerState => ({ ...base, campaign: { ...base.campaign, cleared } });
const total = (r: Reward) => r.reduce((s, x) => s + x.qty, 0);

describe('GameEvent mới', () => {
  it('pet_hatch phát pet_hatched (n số trứng, tags count); pet_level_up phát pet_leveled (n số cấp, tags petId, level)', () => {
    const A = petData.order[0]!;
    const s: PlayerState = {
      ...opened(), items: { [petData.hatch.egg]: 20, vang: 1e8, [petData.levelCost.food]: 1e6, kimcuong: 1e5 },
      pets: { owned: { [A]: { level: 1, star: 1 } }, active: A, starter: true, nestAt: NOW }
    };
    const h = mustOk(s, { kind: 'pet_hatch', count: 10 }, ctx);
    expect(h.result.events).toContainEqual({ type: 'pet_hatched', n: 10, tags: { count: 10 } });
    const l = mustOk(s, { kind: 'pet_level_up', petId: A, levels: 3 }, ctx);
    const lv = l.state.pets!.owned[A]!.level;
    expect(lv).toBeGreaterThan(1);
    expect(l.result.events).toContainEqual({ type: 'pet_leveled', n: lv - 1, tags: { petId: A, level: lv } });
    expect(petShardItem(A)).toBeTruthy();
  });

  it('friend_heart_send phát friend_heart_sent n 1', () => {
    const cx: Ctx = { ...makeCtx(NOW, 42), ext: { friends: { friendIds: ['u_a'] } } };
    const r = mustOk(opened(), { kind: 'friend_heart_send', to: 'u_a' }, cx);
    expect(r.result.events).toContainEqual({ type: 'friend_heart_sent', n: 1 });
  });

  it('battle_end có tag team: số tướng phe ta ra sân (không tính đơn vị sinh giữa trận); lệnh không kèm số thì team 0', () => {
    const log = { units: [{ side: 0 }, { side: 0 }, { side: 0, spawn: 'summon' }, { side: 1 }] };
    expect(battleTeamSize(log)).toBe(2);
    const r = mustOk(base, { kind: 'battle_end', mode: 'campaign', win: true, lost: 0, damage: 10 }, ctx);
    expect(r.result.events).toContainEqual({ type: 'battle_end', n: 1, tags: { mode: 'campaign', win: true, flawless: true, team: 0 } });
  });
});

describe('boost drop tower, boss, expedition', () => {
  const content = withDefs(boostDef([
    { kind: 'drop', target: 'tower', mult: 2 }, { kind: 'drop', target: 'boss', mult: 2 }, { kind: 'drop', target: 'expedition', mult: 1.5 }
  ]));

  it('eventDropMult đọc đúng đích', () => {
    expect(eventDropMult(NOW, 'tower', content)).toBe(2);
    expect(eventDropMult(NOW, 'boss', content)).toBe(2);
    expect(eventDropMult(NOW, 'expedition', content)).toBe(1.5);
    expect(eventDropMult(NOW + 3 * DAY, 'tower', content)).toBe(1);
  });

  it('tower_win nhân thưởng tầng', () => {
    const cells: Slot[] = [
      { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 4 },
      { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
    ];
    const s: PlayerState = { ...opened(), lineups: { ...base.lineups, tower: cells }, tower: { ...base.tower, floor: 0 } };
    const cmd = { kind: 'tower_win' as const, tower: MAIN_TOWER, floor: 1 };
    const plain = mustOk(s, cmd, ctx);
    expect(plain.result.reward).toEqual(towerFloor(1).reward);
    const r = mustOk(s, cmd, ctxWith(content));
    expect(r.result.reward).toEqual(towerFloor(1).reward.map(x => ({ item: x.item, qty: x.qty * 2 })));
    for (const x of r.result.reward) expect((r.state.items[x.item] ?? 0) - (s.items[x.item] ?? 0)).toBe(x.qty);
  });

  it('boss_submit nhân thưởng lượt, mốc ngày giữ nguyên', () => {
    const d = C.boss;
    const s0: PlayerState = { ...opened(), items: { ...base.items, [d.ticket]: 5 } };
    const started = mustOk(s0, { kind: 'boss_start' }, ctx).state;
    const run = started.boss.run!;
    const dmg = Math.max(1, Math.floor(run.hp * 0.05));
    const cmd = { kind: 'boss_submit' as const, boss: run.boss, damage: dmg, time: d.maxTime, killed: dmg === run.hp };
    const plain = mustOk(started, cmd, ctx).result.reward;
    const boosted = mustOk(started, cmd, ctxWith(content)).result.reward;
    expect(total(boosted)).toBeGreaterThan(total(plain));
    for (const x of plain) expect(boosted.find(y => y.item === x.item)!.qty).toBeGreaterThanOrEqual(x.qty);
  });

  it('expedition_claim nhân thưởng lúc nhận, làm tròn xuống', () => {
    const reward: Reward = [{ item: 'vang', qty: 1001 }, { item: 'kimcuong', qty: 3 }];
    const s: PlayerState = {
      ...opened(),
      expeditions: { ...base.expeditions, runs: [{ id: 'r1', mission: 'm', offer: 0, heroes: [], hours: 1, startAt: NOW - 2 * HOUR, endsAt: NOW - HOUR, reward, met: true }] }
    };
    const r = mustOk(s, { kind: 'expedition_claim', run: 'r1' }, ctxWith(content));
    expect(r.result.reward).toEqual([{ item: 'vang', qty: 1501 }, { item: 'kimcuong', qty: 4 }]);
    expect(mustOk(s, { kind: 'expedition_claim', run: 'r1' }, ctx).result.reward).toEqual(reward);
  });
});

describe('currency_mult', () => {
  const content = withDefs(boostDef([{ kind: 'currency_mult', item: 'xu_dautruong', mult: 1.5 }]));

  it('tiền item trong thưởng nhân mult, làm tròn xuống, cộng vào kho và dòng thưởng; vật phẩm khác giữ nguyên', () => {
    expect(eventCurrencyMult(NOW, 'xu_dautruong', content)).toBe(1.5);
    expect(eventCurrencyMult(NOW, 'vang', content)).toBe(1);
    const cx = ctxWith(content);
    const mail = addMail(base.mail, 'test', 'Quà', 'Quà thử', [{ item: 'xu_dautruong', qty: 101 }, { item: 'vang', qty: 7 }], cx);
    const s: PlayerState = { ...opened(), items: {}, mail: mail.mail };
    const r = mustOk(s, { kind: 'claim_mail', id: mail.id }, cx);
    expect(mergeReward(r.result.reward)).toEqual(mergeReward([{ item: 'xu_dautruong', qty: 151 }, { item: 'vang', qty: 7 }]));
    expect(r.state.items['xu_dautruong']).toBe(151);
    expect(r.state.items['vang']).toBe(7);
    expect(r.result.meta?.['currencyBonus']).toBe(50);
    const plain = mustOk(s, { kind: 'claim_mail', id: mail.id }, ctx);
    expect(plain.state.items['xu_dautruong']).toBe(101);
    expectNoNegative(r.state);
  });

  it('thư gửi trước lượt boost (để dành chờ tuần boost) không được nhân; nhận tất cả chỉ nhân thư gửi trong lượt', () => {
    const cx = ctxWith(content);
    const old = addMail(base.mail, 'arena', 'Quà cũ', 'Gửi trước lượt', [{ item: 'xu_dautruong', qty: 100 }], ctxWith(content, NOW - 5 * DAY));
    const s: PlayerState = { ...opened(), items: {}, mail: old.mail };
    const r = mustOk(s, { kind: 'claim_mail', id: old.id }, cx);
    expect(r.state.items['xu_dautruong']).toBe(100);
    expect(r.result.meta?.['currencyBonus']).toBeUndefined();
    const fresh = addMail(old.mail, 'arena', 'Quà mới', 'Gửi trong lượt', [{ item: 'xu_dautruong', qty: 101 }], cx);
    const all = mustOk({ ...s, mail: fresh.mail }, { kind: 'claim_all_mail' }, cx);
    expect(all.state.items['xu_dautruong']).toBe(100 + 151);
    expect(all.result.meta?.['currencyBonus']).toBe(50);
    expectNoNegative(all.state);
  });

  it('không nhân lệnh mua, hoàn trả, dev; không nhân giá', () => {
    const cx = ctxWith(content);
    const before: PlayerState = { ...base, items: { xu_dautruong: 10 } };
    const after: PlayerState = { ...base, items: { xu_dautruong: 110 } };
    const result = { reward: [{ item: 'xu_dautruong', qty: 100 }], cost: [] };
    for (const kind of ['shop_buy', 'event_buy', 'reset_hero', 'dismantle', 'dev_grant']) {
      const out = applyCurrencyMult(before, kind, after, result, cx);
      expect(out.state, kind).toBe(after);
      expect(out.result, kind).toBe(result);
    }
    const ok = applyCurrencyMult(before, 'arena_submit', after, result, cx);
    expect(ok.state.items['xu_dautruong']).toBe(160);
    // Dòng thưởng không thật sự vào kho (kho không tăng) thì không nhân.
    expect(applyCurrencyMult(before, 'arena_submit', before, result, cx).state).toBe(before);
    // Tiêu cùng loại tiền trong lệnh: chỉ phần nhận được nhân, giá giữ nguyên.
    const spent = applyCurrencyMult(before, 'arena_submit', { ...base, items: { xu_dautruong: 80 } }, { reward: [{ item: 'xu_dautruong', qty: 100 }], cost: [{ item: 'xu_dautruong', qty: 30 }] }, cx);
    expect(spent.state.items['xu_dautruong']).toBe(130);
    expect(spent.result.cost).toEqual([{ item: 'xu_dautruong', qty: 30 }]);
  });
});

describe('pet_nest', () => {
  const D = petData;
  const FOOD = D.nest.food;
  const feature = C.unlocks.features.find(f => f.id === D.feature)!.stage;
  const A = D.order[0]!;
  const save = (): PlayerState => ({
    ...base, items: {}, campaign: { ...base.campaign, cleared: feature },
    pets: { owned: { [A]: { level: 1, star: 1 } }, active: A, starter: true, nestAt: NOW }
  });

  it('chỉ phần giờ trong lượt boost được nhân; nestAt tiến theo phần gốc', () => {
    // Boost x2 từ NOW + 1 giờ tới NOW + 10 giờ; nhận lúc NOW + 3 giờ: 2 giờ được nhân.
    const content = withDefs(boostDef([{ kind: 'pet_nest', mult: 2 }], NOW + HOUR, NOW + 10 * HOUR));
    const later = NOW + 3 * HOUR;
    const r = mustOk(save(), { kind: 'pet_collect' }, ctxWith(content, later));
    const baseFood = petNestFood(180);
    const extra = Math.floor(D.nest.perHour * 2);
    expect(r.result.reward).toEqual([{ item: FOOD, qty: baseFood + extra }]);
    expect(r.result.meta).toEqual({ food: baseFood + extra, full: false, bonus: extra });
    const plain = mustOk(save(), { kind: 'pet_collect' }, ctxWith(C, later));
    expect(r.state.pets!.nestAt).toBe(plain.state.pets!.nestAt);
    expect(eventPetNestExtra(NOW, NOW + 3 * HOUR, D.nest.perHour, content)).toBe(extra);
    expect(eventPetNestExtra(NOW + 20 * HOUR, NOW + 30 * HOUR, D.nest.perHour, content)).toBe(0);
  });

  it('ổ đầy: chỉ tính khoảng capHours giờ từ nestAt', () => {
    const content = withDefs(boostDef([{ kind: 'pet_nest', mult: 2 }], NOW - DAY, NOW + 30 * DAY));
    const later = NOW + (D.nest.capHours + 5) * HOUR;
    const r = mustOk(save(), { kind: 'pet_collect' }, ctxWith(content, later));
    const cap = petNestFood(D.nest.capHours * 60);
    expect(r.result.reward[0]!.qty).toBe(cap + Math.floor(D.nest.perHour * D.nest.capHours));
  });
});

describe('cửa hàng ALL_SHOPS', () => {
  it("shop_discount, shop_free_refresh có shop '*' áp mọi cửa hàng, lấy lớn nhất", () => {
    const content = withDefs(
      boostDef([{ kind: 'shop_discount', shop: '*', pct: 30 }, { kind: 'shop_free_refresh', shop: '*', count: 2 }]),
      boostDef([{ kind: 'shop_discount', shop: C.shops.shops[0]!.id, pct: 40 }], NOW - DAY, NOW + DAY, 'thu_boost_2')
    );
    for (const s of C.shops.shops) {
      expect(eventShopDiscount(NOW, s.id, content), s.id).toBe(s.id === C.shops.shops[0]!.id ? 40 : 30);
      expect(eventFreeRefresh(NOW, s.id, content), s.id).toBe(2);
    }
    expect(eventShopDiscount(NOW + 3 * DAY, C.shops.shops[1]!.id, content)).toBe(0);
  });
});

describe('lượt theo nhân vật (schedule account)', () => {
  const ACC: EventDef = {
    id: 'thu_tan_thu', kind: 'milestone', schedule: { kind: 'account', days: 7 },
    points: { rules: [{ event: 'chest_opened', points: 10 }], milestones: [{ at: 10, reward: [{ item: 'kimcuong', qty: 5 }] }] },
    login: [[{ item: 'vang', qty: 100 }], [{ item: 'vang', qty: 200 }]]
  };
  const content = withDefs(ACC);
  const created = Date.parse('2026-11-10T09:00:00+07:00');
  const player = (): PlayerState => ({ ...opened(), profile: { ...base.profile, createdAt: created }, events: {} });
  const cx = (t: number) => ctxWith(content, t);

  it('chạy từ 05:00 ngày game tạo nhân vật trong days ngày, khóa <id>@<ngày>; activeEvents không thấy', () => {
    const s = player();
    const start = Date.parse('2026-11-10T05:00:00+07:00');
    const at = (t: number) => activeEventsFor(s, t, content).filter(r => r.def.id === ACC.id);
    expect(at(start - 1)).toEqual([]);
    expect(at(created)).toHaveLength(1);
    expect(at(created)[0]).toMatchObject({ run: 'thu_tan_thu@2026-11-10', startAt: start, endAt: start + 7 * DAY });
    expect(at(start + 7 * DAY - 1)).toHaveLength(1);
    expect(at(start + 7 * DAY)).toEqual([]);
    expect(activeEvents(created, content).some(r => r.def.id === ACC.id)).toBe(false);
    // Tạo lúc 03:00 (trước giờ reset) thuộc ngày game hôm trước.
    const early: PlayerState = { ...s, profile: { ...s.profile, createdAt: Date.parse('2026-11-10T03:00:00+07:00') } };
    expect(activeEventsFor(early, created, content).find(r => r.def.id === ACC.id)!.run).toBe('thu_tan_thu@2026-11-09');
  });

  it('cộng điểm, nhận mốc, đăng nhập theo lượt nhân vật; hết lượt quá graceDays thì dọn', () => {
    let s = player();
    s = trackEventPoints(s, [{ type: 'chest_opened', n: 1, tags: { chest: 'x' } }], cx(created + HOUR));
    expect(s.events[ACC.id]).toMatchObject({ run: 'thu_tan_thu@2026-11-10', points: 10 });
    s = mustOk(s, { kind: 'event_claim', event: ACC.id, index: 0 }, cx(created + HOUR)).state;
    s = mustOk(s, { kind: 'event_login', event: ACC.id }, cx(created + HOUR)).state;
    expect(s.events[ACC.id]!.login).toBe(1);
    const view = eventsView(s, { now: created + HOUR, content }).runs.find(r => r.def.id === ACC.id)!;
    expect(view.live).toBe(true);
    expect(view.milestones[0]!.claimed).toBe(true);
    const end = Date.parse('2026-11-17T05:00:00+07:00');
    expect(trackEventPoints(s, [], cx(end + HOUR)).events[ACC.id]).toBeDefined();
    expect(trackEventPoints(s, [], cx(end + C.events.graceDays * DAY + HOUR)).events[ACC.id]).toBeUndefined();
  });
});

describe('eventsView thẻ khóa', () => {
  it('sự kiện đang chạy có tính năng chưa mở: hiện với locked, không nhận, không cộng điểm', () => {
    const feat = [...C.unlocks.features].sort((a, b) => b.stage - a.stage)[0]!;
    const def: EventDef = {
      id: 'thu_khoa', kind: 'points', start: iso(NOW - DAY), end: iso(NOW + DAY), feature: feat.id,
      points: { rules: [{ event: 'chest_opened', points: 10 }], milestones: [{ at: 10, reward: [{ item: 'vang', qty: 1 }] }] },
      login: [[{ item: 'vang', qty: 1 }]]
    };
    const content = withDefs(def);
    const s: PlayerState = { ...base, campaign: { ...base.campaign, cleared: Math.max(C.unlocks.features.find(f => f.id === C.events.feature)!.stage, feat.stage - 1) } };
    const run = eventsView(s, { now: NOW, content }).runs.find(r => r.def.id === def.id)!;
    expect(run.locked).toBe(unlockLabel(feat.id, content));
    expect(run.claimable).toBe(0);
    expect(run.login?.canClaim).toBe(false);
    expect(trackEventPoints(s, [{ type: 'chest_opened', n: 1 }], ctxWith(content)).events[def.id]).toBeUndefined();
    const open: PlayerState = { ...s, campaign: { ...s.campaign, cleared: feat.stage } };
    expect(eventsView(open, { now: NOW, content }).runs.find(r => r.def.id === def.id)!.locked).toBeUndefined();
  });
});

describe('apply nối currency_mult', () => {
  it('lệnh thường không có boost thì kết quả giữ nguyên (không có meta currencyBonus)', () => {
    const r = apply(base, { kind: 'battle_end', mode: 'campaign', win: true, lost: 0, damage: 1 }, ctx);
    expect(r.ok && r.result.meta?.['currencyBonus']).toBeFalsy();
  });
});
