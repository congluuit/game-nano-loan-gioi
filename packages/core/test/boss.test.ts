// Săn Boss bản offline: boss_start, bossView, bossToday, bossPower, khóa đội 'boss', boss_submit (kiểm hợp lệ, cộng dồn,
// thưởng lượt, mốc, kỷ lục, lượt ngày cũ), dev_set_boss, nguồn "Đi lấy" boss. Số liệu đọc từ ctx.content.boss, không chép số của
// bosses.json; không so chữ tạm của text/boss.vi.json.
import { describe, expect, it } from 'vitest';
import {
  bossBattle, bossFightReward, bossMaxHpAt, bossMilestoneHp, bossMilestoneReward, bossMilestonesReached, bossOfDay, bossPct, mergeReward,
  unlockData
} from '@nxt/data';
import type { Reward } from '@nxt/data';
import { bossLineup, bossPower, bossToday, bossView, dayKey, itemSources, lineupOf, withLineup } from '../src';
import type { Command, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const dev = setup({ dev: true }).ctx;
const TOMORROW = NOW + 24 * 3600 * 1000;
const next = setup({ now: TOMORROW }).ctx;
const d = ctx.content.boss;
const TICKET = d.ticket;
const OPEN = unlockData.features.find(f => f.id === d.feature)!.stage;
const DAY = dayKey(NOW, ctx.content.economy.daily);

const at = (cleared: number, s: PlayerState = fresh): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });

/** State có lượt đang mở (thêm vé cho đủ đánh nhiều lượt). */
const started = (s: PlayerState = withItems(at(OPEN), { [TICKET]: 5 }), c = ctx): PlayerState => mustOk(s, { kind: 'boss_start' }, c).state;

type Submit = Extract<Command, { kind: 'boss_submit' }>;
/** Lệnh nộp cho lượt đang mở của s: mặc định hết giờ, sát thương dmg (killed tự khớp khi dmg bằng máu lúc vào trận). */
const submit = (s: PlayerState, dmg: number, o: Partial<Submit> = {}): Submit =>
  ({ kind: 'boss_submit', boss: s.boss.run!.boss, damage: dmg, time: d.maxTime, killed: dmg === s.boss.run!.hp, ...o });

const positive = (r: Reward) => mergeReward(r).filter(x => x.qty > 0);
/** Mốc dùng cho phần cộng dồn: mốc đầu từ 30% trở lên (không có thì mốc cuối). */
const MID = Math.max(0, d.milestones.findIndex(m => m.pct >= 0.3));
const OTHER_BOSS = d.bosses.find(b => b.id !== bossOfDay(DAY, d))!.id;

describe('bossToday, bossPower', () => {
  it('ngày mới: boss của ngày, máu theo lực chiến 5 tướng mạnh nhất, chưa chốt', () => {
    const t = bossToday(at(OPEN), NOW, ctx.content);
    expect(t.day).toBe(DAY);
    expect(t.boss).toBe(bossOfDay(DAY, d));
    expect(t.locked).toBe(false);
    expect(t.maxHp).toBe(bossMaxHpAt(bossPower(at(OPEN), ctx.content), OPEN, d));
    expect(t).toMatchObject({ damage: 0, hp: t.maxHp, pct: 0, fights: 0, claimed: [], defeated: false });
  });

  it('lực chiến không đổi khi đổi đội, tăng khi tướng lên cấp', () => {
    const s = at(OPEN);
    const p = bossPower(s, ctx.content);
    expect(p).toBeGreaterThan(0);
    expect(bossPower(withLineup(s, 'campaign', s.lineups.campaign.slice(0, 1)), ctx.content)).toBe(p);
    const id = Object.keys(s.heroes)[0]!;
    const up = { ...s, heroes: { ...s.heroes, [id]: { ...s.heroes[id]!, level: 80 } } };
    expect(bossPower(up, ctx.content)).toBeGreaterThan(p);
  });
});

describe('boss_start', () => {
  it('khóa khi tính năng chưa mở', () => {
    expect(mustFail(at(0), { kind: 'boss_start' }, ctx)).toMatch(/Mở ở ải/);
  });

  it('phát vé ngày rồi trừ 1 vé, chốt nhánh ngày ở lượt đầu, mở lượt; hết vé thì từ chối', () => {
    const s0 = at(OPEN);
    const r = mustOk(s0, { kind: 'boss_start' }, ctx);
    const daily = ctx.content.items[TICKET]!.daily!;
    expect(r.state.items[TICKET]).toBe(daily - 1);
    expect(r.result.cost).toEqual([{ item: TICKET, qty: 1 }]);
    const today = bossToday(s0, NOW, ctx.content);
    expect(r.state.boss).toMatchObject({ day: DAY, boss: today.boss, maxHp: today.maxHp, damage: 0, fights: 0, claimed: [] });
    expect(r.state.boss.run).toMatchObject({ boss: today.boss, day: DAY, stage: OPEN, maxHp: today.maxHp, hp: today.maxHp, at: NOW });
    expect(r.result.meta).toMatchObject({ boss: today.boss, stage: OPEN, maxHp: today.maxHp, hp: today.maxHp, seed: r.state.boss.run!.seed });
    expectNoNegative(r.state);
    let s = r.state;
    for (let i = 1; i < daily; i++) s = mustOk(s, { kind: 'boss_start' }, ctx).state;
    expect(s.items[TICKET] ?? 0).toBe(0);
    expect(mustFail(s, { kind: 'boss_start' }, ctx)).toMatch(/Không đủ vé/i);
  });

  it('lượt sau cùng ngày giữ máu đã chốt dù lực chiến đổi, vào trận với máu còn lại', () => {
    const s0 = mustOk(withItems(at(OPEN), { [TICKET]: 3 }), { kind: 'boss_start' }, ctx).state;
    const maxHp = s0.boss.maxHp;
    const hurt: PlayerState = { ...s0, boss: { ...s0.boss, damage: Math.floor(maxHp / 3), run: null } };
    const id = Object.keys(hurt.heroes)[0]!;
    const stronger = { ...hurt, heroes: { ...hurt.heroes, [id]: { ...hurt.heroes[id]!, level: 90 } } };
    const r = mustOk(stronger, { kind: 'boss_start' }, ctx);
    expect(r.state.boss.maxHp).toBe(maxHp);
    expect(r.state.boss.run!.hp).toBe(maxHp - Math.floor(maxHp / 3));
  });

  it('boss gục hôm nay thì từ chối, không mất vé', () => {
    const s0 = mustOk(withItems(at(OPEN), { [TICKET]: 3 }), { kind: 'boss_start' }, ctx).state;
    const dead: PlayerState = { ...s0, boss: { ...s0.boss, damage: s0.boss.maxHp, run: null } };
    expect(mustFail(dead, { kind: 'boss_start' }, ctx)).toMatch(/gục/);
  });

  it('đội boss rỗng thì dùng đội chiến dịch; cả hai rỗng thì từ chối', () => {
    const s0 = at(OPEN);
    expect(bossLineup(s0)).toEqual({ key: 'campaign', slots: s0.lineups.campaign });
    const own = withLineup(s0, 'boss', [{ heroId: s0.lineups.campaign[0]!.heroId, cell: 4 }]);
    expect(lineupOf(own, 'boss')).toHaveLength(1);
    expect(bossLineup(own).key).toBe('boss');
    const empty = withLineup(s0, 'campaign', []);
    expect(mustFail(empty, { kind: 'boss_start' }, ctx)).toMatch(/trống/);
  });

  it('place, remove với lineup boss chỉ đổi đội boss', () => {
    const s0 = at(OPEN);
    const id = s0.lineups.campaign[0]!.heroId;
    const r = mustOk(s0, { kind: 'place', heroId: id, cell: 4, lineup: 'boss' }, ctx);
    expect(r.state.lineups.boss).toEqual([{ heroId: id, cell: 4 }]);
    expect(r.state.lineups.campaign).toEqual(s0.lineups.campaign);
  });
});

describe('bossView', () => {
  it('khóa thì không có trận xem trước', () => {
    const v = bossView(at(0), { now: NOW, content: ctx.content });
    expect(v.unlocked).toBe(false);
    expect(v.battle).toBeNull();
    expect(v.canFight).toBe(false);
  });

  it('mở: vé đã phát, lịch 7 ngày, mốc chưa đạt, trận xem trước khớp bossBattle', () => {
    const s = at(OPEN);
    const v = bossView(s, { now: NOW, content: ctx.content });
    expect(v.unlocked).toBe(true);
    expect(v.tickets).toBe(ctx.content.items[TICKET]!.daily);
    expect(v.schedule).toHaveLength(7);
    expect(v.schedule[v.today.weekday]!.boss).toBe(v.today.boss);
    expect(v.milestones).toHaveLength(d.milestones.length);
    expect(v.milestones.every(m => !m.reached && !m.claimed)).toBe(true);
    expect(v.canFight).toBe(true);
    expect(v.battle).toEqual(bossBattle(v.today.boss, OPEN, v.today.maxHp, v.today.hp, d));
  });

  it('sang ngày mới thì đọc nhánh ngày như rỗng', () => {
    const s0 = mustOk(withItems(at(OPEN), { [TICKET]: 3 }), { kind: 'boss_start' }, ctx).state;
    const hurt: PlayerState = { ...s0, boss: { ...s0.boss, damage: 1000, fights: 1, claimed: [0] } };
    const tomorrow = NOW + 24 * 3600 * 1000;
    const v = bossView(hurt, { now: tomorrow, content: ctx.content });
    expect(v.today.day).not.toBe(DAY);
    expect(v.today).toMatchObject({ damage: 0, fights: 0, claimed: [], locked: false });
  });
});

describe('boss_submit: kiểm hợp lệ', () => {
  it('không có lượt mở, boss lạ, lượt lệch boss thì từ chối', () => {
    const s0 = withItems(at(OPEN), { [TICKET]: 5 });
    expect(mustFail(s0, { kind: 'boss_submit', boss: bossOfDay(DAY, d), damage: 0, time: 1, killed: false }, ctx)).toMatch(/Không có lượt/);
    const s = started(s0);
    expect(mustFail(s, submit(s, 1, { boss: 'khong_co' }), ctx)).toMatch(/Không có boss/);
    expect(mustFail(s, submit(s, 1, { boss: OTHER_BOSS }), ctx)).toMatch(/Lượt đang mở/);
  });

  it('sát thương, thời gian ngoài khoảng hoặc không phải số, killed không phải boolean thì từ chối', () => {
    const s = started();
    const hp = s.boss.run!.hp;
    for (const damage of [-1, 1.5, hp + 1, Number.NaN]) mustFail(s, submit(s, damage, { killed: false }), ctx);
    mustFail(s, submit(s, '5' as unknown as number, { killed: false }), ctx);
    for (const time of [-1, d.maxTime + 1, Number.POSITIVE_INFINITY, Number.NaN]) mustFail(s, submit(s, 1, { time }), ctx);
    mustOk(s, submit(s, 1, { time: d.maxTime + 0.5 }), ctx);
    mustOk(s, submit(s, 1, { time: 0 }), ctx);
    mustFail(s, submit(s, 1, { killed: 'yes' as unknown as boolean }), ctx);
  });

  it('killed phải khớp hai chiều với sát thương bằng máu lúc vào trận', () => {
    const s = started();
    const hp = s.boss.run!.hp;
    expect(mustFail(s, submit(s, hp - 1, { killed: true }), ctx)).toMatch(/gục/);
    expect(mustFail(s, submit(s, hp, { killed: false }), ctx)).toMatch(/gục/);
    mustOk(s, submit(s, hp, { killed: true }), ctx);
  });

  it('thiếu vé: đánh hết vé ngày rồi boss_start bị từ chối, nộp không hoàn vé', () => {
    let s = at(OPEN);
    const daily = ctx.content.items[TICKET]!.daily!;
    for (let i = 0; i < daily; i++) {
      s = mustOk(s, { kind: 'boss_start' }, ctx).state;
      s = mustOk(s, submit(s, 1), ctx).state;
    }
    expect(s.items[TICKET] ?? 0).toBe(0);
    expect(s.boss.fights).toBe(daily);
    expect(mustFail(s, { kind: 'boss_start' }, ctx)).toMatch(/Không đủ vé/i);
  });
});

describe('boss_submit: cộng dồn, thưởng, mốc, kỷ lục', () => {
  it('một lượt: cộng dồn, thưởng lượt theo phần trăm, đóng lượt, meta đủ trường, sự kiện boss_fought', () => {
    const s = started();
    const run = s.boss.run!;
    const dmg = Math.floor(run.maxHp / 10) + 1;
    const r = mustOk(s, submit(s, dmg), ctx);
    const newly = bossMilestonesReached(dmg, run.maxHp, d);
    const expected = positive([...bossFightReward(dmg, run.maxHp, run.stage, d), ...newly.flatMap(i => bossMilestoneReward(i, run.stage, d))]);
    expect(r.result.reward).toEqual(expected);
    for (const x of expected) expect(r.state.items[x.item] ?? 0).toBe((s.items[x.item] ?? 0) + x.qty);
    expect(r.state.boss).toMatchObject({ damage: dmg, fights: 1, claimed: newly, runs: 1, total: dmg, run: null, best: { [run.boss]: dmg } });
    expect(r.result.meta).toEqual({
      damage: dmg, fightPct: bossPct(dmg, run.maxHp), total: dmg, pct: bossPct(dmg, run.maxHp), best: dmg, record: true,
      milestones: newly.length, killed: false, stale: false
    });
    expect(r.result.events).toContainEqual({ type: 'boss_fought', n: 1, tags: { boss: run.boss, pct: bossPct(dmg, run.maxHp), killed: false } });
    expectNoNegative(r.state);
  });

  it('hai lượt cộng dồn qua mốc 30%: mốc trao ở lượt chạm, mỗi mốc chỉ một lần', () => {
    const s1 = started();
    const maxHp = s1.boss.run!.maxHp;
    const target = bossMilestoneHp(d.milestones[MID]!, maxHp);
    const a = Math.floor(target / 2);
    const r1 = mustOk(s1, submit(s1, a), ctx);
    const first = bossMilestonesReached(a, maxHp, d);
    expect(first).not.toContain(MID);
    expect(r1.state.boss.claimed).toEqual(first);

    const s2 = started(r1.state);
    expect(s2.boss.run!.hp).toBe(maxHp - a);
    const r2 = mustOk(s2, submit(s2, target - a), ctx);
    const newly = bossMilestonesReached(target, maxHp, d).filter(i => !first.includes(i));
    expect(newly).toContain(MID);
    expect(r2.state.boss).toMatchObject({ damage: target, fights: 2, claimed: [...first, ...newly], total: target });
    expect(r2.result.meta).toMatchObject({ total: target, pct: bossPct(target, maxHp), milestones: newly.length });
    const stage = s2.boss.run!.stage;
    expect(r2.result.reward).toEqual(positive([
      ...bossFightReward(target - a, maxHp, stage, d), ...newly.flatMap(i => bossMilestoneReward(i, stage, d))
    ]));

    const s3 = started(r2.state);
    const r3 = mustOk(s3, submit(s3, 0), ctx);
    expect(r3.result.meta).toMatchObject({ milestones: 0, total: target });
    expect(r3.state.boss.claimed).toEqual(r2.state.boss.claimed);
    expect(r3.result.reward).toEqual(positive(bossFightReward(0, maxHp, stage, d)));
  });

  it('gục ở lượt hai: mọi mốc đã nhận, killed, boss_start sau đó bị từ chối và giữ vé', () => {
    const s1 = started();
    const maxHp = s1.boss.run!.maxHp;
    const a = Math.floor(maxHp / 5);
    const s2 = started(mustOk(s1, submit(s1, a), ctx).state);
    const r = mustOk(s2, submit(s2, s2.boss.run!.hp), ctx);
    expect(r.state.boss.damage).toBe(maxHp);
    expect(r.state.boss.claimed).toEqual(d.milestones.map((_, i) => i));
    expect(r.result.meta).toMatchObject({ killed: true, total: maxHp, pct: 100 });
    expect(r.result.events).toContainEqual(expect.objectContaining({ type: 'boss_fought', tags: expect.objectContaining({ killed: true }) }));
    expect(bossToday(r.state, NOW, ctx.content).defeated).toBe(true);
    expect(mustFail(r.state, { kind: 'boss_start' }, ctx)).toMatch(/gục/);
    expect(r.state.items[TICKET]).toBe(s2.items[TICKET]);
  });

  it('kỷ lục theo boss: lượt đầu là kỷ lục, lượt thấp hơn giữ nguyên, lượt cao hơn nâng', () => {
    const s1 = started();
    const id = s1.boss.run!.boss;
    const r1 = mustOk(s1, submit(s1, 50), ctx);
    expect(r1.result.meta).toMatchObject({ best: 50, record: true });
    const s2 = started(r1.state);
    const r2 = mustOk(s2, submit(s2, 20), ctx);
    expect(r2.result.meta).toMatchObject({ best: 50, record: false });
    expect(r2.state.boss.best[id]).toBe(50);
    const s3 = started(r2.state);
    const r3 = mustOk(s3, submit(s3, 80), ctx);
    expect(r3.result.meta).toMatchObject({ best: 80, record: true });
    expect(r3.state.boss).toMatchObject({ best: { [id]: 80 }, runs: 3, total: 150 });
  });

  it('lượt 0 sát thương không ghi kỷ lục', () => {
    const s = started();
    const r = mustOk(s, submit(s, 0), ctx);
    expect(r.state.boss.best).toEqual({});
    expect(r.result.meta).toMatchObject({ best: 0, record: false });
  });
});

describe('boss_submit: sang ngày mới', () => {
  it('sang ngày mới thì boss_start làm lại nhánh ngày, mốc nhận lại được', () => {
    const s1 = started();
    const maxHp = s1.boss.run!.maxHp;
    const big = bossMilestoneHp(d.milestones[MID]!, maxHp);
    const done = mustOk(s1, submit(s1, big), ctx).state;
    expect(done.boss.claimed).toContain(MID);
    const s2 = mustOk(withItems(done, { [TICKET]: 1 }), { kind: 'boss_start' }, next).state;
    const day2 = dayKey(TOMORROW, ctx.content.economy.daily);
    expect(s2.boss).toMatchObject({ day: day2, boss: bossOfDay(day2, d), damage: 0, fights: 0, claimed: [] });
    const r = mustOk(s2, submit(s2, big), next);
    expect(r.result.meta).toMatchObject({ stale: false });
    expect(r.state.boss.claimed).toContain(MID);
  });

  it('lượt ngày cũ nộp sau giờ đổi ngày: chỉ thưởng lượt, nhánh ngày giữ nguyên, kỷ lục và tổng vẫn tính', () => {
    const first = started();
    const s = started(mustOk(first, submit(first, 10), ctx).state);
    const run = s.boss.run!;
    const dmg = run.hp;
    const r = mustOk(s, submit(s, dmg), next);
    expect(r.result.reward).toEqual(positive(bossFightReward(dmg, run.maxHp, run.stage, d)));
    expect(r.result.meta).toMatchObject({ stale: true, milestones: 0, total: s.boss.damage, killed: true, record: true });
    expect(r.state.boss).toMatchObject({ day: s.boss.day, damage: s.boss.damage, fights: s.boss.fights, claimed: s.boss.claimed });
    expect(r.state.boss).toMatchObject({ run: null, runs: s.boss.runs + 1, total: s.boss.total + dmg, best: { [run.boss]: dmg } });
  });

  it('nhánh ngày đã xóa (dev resetDay) thì lượt đang mở tính như lượt ngày cũ', () => {
    const s = started();
    const cleared = mustOk(s, { kind: 'dev_set_boss', resetDay: true }, dev).state;
    expect(cleared.boss.run).not.toBeNull();
    const r = mustOk(cleared, submit(cleared, 10), ctx);
    expect(r.result.meta).toMatchObject({ stale: true, milestones: 0 });
    expect(r.state.boss).toMatchObject({ day: '', damage: 0, fights: 0 });
  });
});

describe('dev_set_boss', () => {
  it('chỉ chạy ở bản dev', () => {
    expect(mustFail(at(OPEN), { kind: 'dev_set_boss', clearRun: true }, ctx)).toMatch(/bản dev/);
  });

  it('đặt sát thương chốt nhánh hôm nay; đổi boss giữ máu đã chốt; số ngoài khoảng và boss lạ thì từ chối', () => {
    const s0 = at(OPEN);
    const today = bossToday(s0, NOW, ctx.content);
    const r = mustOk(s0, { kind: 'dev_set_boss', damage: 100 }, dev);
    expect(r.state.boss).toMatchObject({ day: DAY, boss: today.boss, maxHp: today.maxHp, damage: 100, fights: 0, claimed: [] });
    const swapped = mustOk(r.state, { kind: 'dev_set_boss', boss: OTHER_BOSS }, dev).state;
    expect(swapped.boss).toMatchObject({ boss: OTHER_BOSS, maxHp: today.maxHp, damage: 100 });
    expect(bossToday(swapped, NOW, ctx.content).boss).toBe(OTHER_BOSS);
    const id = Object.keys(s0.heroes)[0]!;
    const stronger = { ...swapped, heroes: { ...swapped.heroes, [id]: { ...swapped.heroes[id]!, level: 90 } } };
    expect(mustOk(stronger, { kind: 'dev_set_boss', boss: today.boss }, dev).state.boss.maxHp).toBe(today.maxHp);
    mustFail(s0, { kind: 'dev_set_boss', boss: 'khong_co' }, dev);
    mustFail(s0, { kind: 'dev_set_boss', damage: today.maxHp + 1 }, dev);
    mustFail(s0, { kind: 'dev_set_boss', damage: -1 }, dev);
    mustFail(s0, { kind: 'dev_set_boss', damage: 1.5 }, dev);
    mustFail(s0, { kind: 'dev_set_boss', best: -1 }, dev);
  });

  it('đặt sát thương giữ mốc đã nhận; đặt bằng máu tối đa là boss gục', () => {
    const s = started();
    const done = mustOk(s, submit(s, bossMilestoneHp(d.milestones[0]!, s.boss.run!.maxHp)), ctx).state;
    const low = mustOk(done, { kind: 'dev_set_boss', damage: 0 }, dev).state;
    expect(low.boss.claimed).toEqual(done.boss.claimed);
    const dead = mustOk(low, { kind: 'dev_set_boss', damage: low.boss.maxHp }, dev).state;
    expect(bossToday(dead, NOW, ctx.content).defeated).toBe(true);
  });

  it('resetDay xóa nhánh ngày, lượt sau chốt máu lại; best đặt và xóa kỷ lục boss hôm nay; clearRun đóng lượt', () => {
    const s = started();
    const id = s.boss.boss;
    const r = mustOk(s, { kind: 'dev_set_boss', best: 1234 }, dev);
    expect(r.state.boss.best[id]).toBe(1234);
    expect(r.result.meta).toMatchObject({ boss: id, best: 1234, run: true });
    const reset = mustOk(r.state, { kind: 'dev_set_boss', resetDay: true, best: 0, clearRun: true }, dev);
    expect(reset.state.boss).toMatchObject({ day: '', boss: '', maxHp: 0, damage: 0, fights: 0, claimed: [], best: {}, run: null });
    expect(reset.result.meta).toMatchObject({ boss: bossOfDay(DAY, d), best: 0, run: false });
    expect(bossToday(reset.state, NOW, ctx.content).locked).toBe(false);
    const again = mustOk(reset.state, { kind: 'boss_start' }, ctx).state;
    expect(again.boss).toMatchObject({ day: DAY, damage: 0 });
    expect(again.boss.maxHp).toBe(bossToday(reset.state, NOW, ctx.content).maxHp);
  });
});

describe('itemSources boss (nút Đi lấy)', () => {
  it('vé, Vảy Boss và mọi vật phẩm trong thưởng lượt, thưởng mốc có nguồn boss; khóa theo tính năng', () => {
    const c = ctx.content;
    const items = new Set([
      TICKET, d.currency, ...d.fight.reward.map(x => x.item), ...d.fight.perPct.map(x => x.item),
      ...d.milestones.flatMap(m => m.reward.map(x => x.item))
    ]);
    for (const item of items) {
      const src = itemSources(item, at(OPEN), c).find(x => x.kind === 'boss');
      expect(src, item).toMatchObject({ kind: 'boss', id: 'boss', feature: d.feature, unlocked: true });
      expect(itemSources(item, at(0), c).find(x => x.kind === 'boss')?.unlocked, item).toBe(false);
    }
    expect(itemSources(TICKET, at(OPEN), c)[0]).toMatchObject({ kind: 'boss' });
    expect(itemSources('vip_exp', fresh, c).some(x => x.kind === 'boss')).toBe(false);
  });
});
