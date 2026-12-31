// Bang phía người chơi: guild_sync chỉ hệ thống, đóng góp, xin mảnh, cho mảnh đếm theo ngày game,
// Boss Bang qua start_battle và submit_battle chế độ guild_boss, cửa hàng bang chỉ mua được khi đang ở bang.
import { describe, expect, it } from 'vitest';
import { bossOfDay, guildBossFightReward, guildBossOfDay, guildBossRefHp, guildDonateReward, guildWarData } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleLog } from '@nxt/sim';
import {
  battleInputFor, battleStats, bossPower, dayKey, guildBossRunOf, guildBossView, guildDonateMax, guildToday, isGuildShop, makeCtx, migrate, shopView
} from '../src';
import { freshHero } from '../src/migrate';
import type { BattleSummary, Command, Ctx, GuildExt, PlayerState, Slot } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const c = ctx.content;
const g = c.guild;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY = dayKey(NOW, c.economy.daily);
const NEXT = NOW + DAY_MS;
const GID = 'g_test';

const TEAM: Slot[] = [
  { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 4 },
  { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
];

const system = (now = NOW): Ctx => ({ ...makeCtx(now, 7), system: true });
const ext = (o: Partial<GuildExt> = {}, now = NOW, seed = 42): Ctx => ({ ...makeCtx(now, seed), ext: { guild: { id: GID, level: 1, ...o } } });

/** State đang ở bang GID, đội TEAM cấp 100 ở chiến dịch, qua ải 150, có tài nguyên. */
function member(items: Record<string, number> = {}): PlayerState {
  const heroes = { ...fresh.heroes };
  for (const s of TEAM) heroes[s.heroId] = { ...(heroes[s.heroId] ?? freshHero(s.heroId)), level: 100 };
  const s: PlayerState = {
    ...fresh, heroes, campaign: { ...fresh.campaign, cleared: 150 }, lineups: { ...fresh.lineups, campaign: TEAM },
    guild: { ...fresh.guild, id: GID, name: 'Bang Láo', role: 'member', joinedAt: NOW - DAY_MS }
  };
  return withItems(s, { vang: 1_000_000, kimcuong: 1_000, ...items });
}

describe('guild_sync', () => {
  it('client gửi thì từ chối', () => {
    expect(mustFail(fresh, { kind: 'guild_sync', guild: { id: GID, name: 'A', role: 'member' }, reason: 'join' }, ctx)).toMatch(/server/);
  });

  it('vào bang đặt liên kết, joinedAt; đổi chức giữ joinedAt', () => {
    const r = mustOk(fresh, { kind: 'guild_sync', guild: { id: GID, name: 'Bang Láo', role: 'member' }, reason: 'join' }, system());
    expect(r.state.guild).toMatchObject({ id: GID, name: 'Bang Láo', role: 'member', joinedAt: NOW });
    expect(r.result.meta).toMatchObject({ guildId: GID, joined: true, left: false });
    const later = NOW + HOUR_MS;
    const r2 = mustOk(r.state, { kind: 'guild_sync', guild: { id: GID, name: 'Bang Láo', role: 'officer' }, reason: 'role' }, system(later));
    expect(r2.state.guild).toMatchObject({ role: 'officer', joinedAt: NOW });
    expect(r2.result.meta).toMatchObject({ joined: false });
  });

  it('tạo bang trừ phí; thiếu thì từ chối, không âm', () => {
    const cost = g.createCost;
    const need = cost[0]!.qty;
    const rich = withItems(fresh, { [cost[0]!.item]: need + 7 });
    const r = mustOk(rich, { kind: 'guild_sync', guild: { id: GID, name: 'Bang Mới', role: 'leader' }, cost, reason: 'create' }, system());
    expect(r.state.items[cost[0]!.item]).toBe(7);
    expect(r.result.cost).toEqual(cost);
    expectNoNegative(r.state);
    const poor = withItems(fresh, { [cost[0]!.item]: need - 1 });
    expect(mustFail(poor, { kind: 'guild_sync', guild: { id: GID, name: 'Bang Mới', role: 'leader' }, cost, reason: 'create' }, system())).toMatch(/Không đủ/);
  });

  it('rời, bị đuổi đặt leftAt và xóa liên kết; giải tán không phạt chờ', () => {
    for (const reason of ['leave', 'kick'] as const) {
      const r = mustOk(member(), { kind: 'guild_sync', guild: null, reason }, system());
      expect(r.state.guild).toMatchObject({ id: '', name: '', role: '', joinedAt: 0, leftAt: NOW });
      expect(r.result.meta).toMatchObject({ left: true, rejoinAt: NOW + g.rejoinHours * HOUR_MS });
    }
    const d = mustOk(member(), { kind: 'guild_sync', guild: null, reason: 'disband' }, system());
    expect(d.state.guild).toMatchObject({ id: '', leftAt: 0 });
  });

  it('vừa rời thì chờ rejoinHours mới vào bang khác', () => {
    const left = mustOk(member(), { kind: 'guild_sync', guild: null, reason: 'leave' }, system()).state;
    const join: Command = { kind: 'guild_sync', guild: { id: 'g_khac', name: 'B', role: 'member' }, reason: 'join' };
    expect(mustFail(left, join, system(NOW + HOUR_MS))).toMatch(/chờ/);
    expect(guildToday(left, NOW + HOUR_MS, c).rejoinAt).toBe(NOW + g.rejoinHours * HOUR_MS);
    const r = mustOk(left, join, system(NOW + g.rejoinHours * HOUR_MS));
    expect(r.state.guild.id).toBe('g_khac');
  });

  it('dữ liệu hỏng thì từ chối', () => {
    const bad = [
      { kind: 'guild_sync', guild: { id: '', name: 'A', role: 'member' } },
      { kind: 'guild_sync', guild: { id: GID, name: 'A', role: 'boss' } },
      { kind: 'guild_sync', guild: { id: GID, name: 'A', role: 'member' }, reason: 'gi_do' }
    ] as unknown as Command[];
    for (const cmd of bad) mustFail(fresh, cmd, system());
  });
});

describe('guild_contribute', () => {
  const tier = g.contribute[1]!;

  it('chưa ở bang, thiếu ext hoặc ext khác bang thì từ chối', () => {
    expect(mustFail(fresh, { kind: 'guild_contribute', tier: tier.id }, ext())).toMatch(/Chưa vào bang/);
    expect(mustFail(member(), { kind: 'guild_contribute', tier: tier.id }, ctx)).toMatch(/server/);
    expect(mustFail(member(), { kind: 'guild_contribute', tier: tier.id }, ext({ id: 'g_khac' }))).toMatch(/không khớp/);
    expect(mustFail(member(), { kind: 'guild_contribute', tier: 'khong_co' }, ext())).toMatch(/Không có mức/);
  });

  it('đủ thì trừ đúng, cộng Công Đức, meta cho hook', () => {
    const s0 = member();
    const r = mustOk(s0, { kind: 'guild_contribute', tier: tier.id }, ext());
    for (const x of tier.cost) expect(r.state.items[x.item]).toBe(s0.items[x.item]! - x.qty);
    for (const x of tier.reward) expect(r.state.items[x.item]).toBe((s0.items[x.item] ?? 0) + x.qty);
    expect(r.state.guild).toMatchObject({ day: DAY, contributed: [tier.id] });
    expect(r.result.meta).toMatchObject({ guildId: GID, tier: tier.id, exp: tier.exp, left: g.contribute.length - 1 });
    expectNoNegative(r.state);
  });

  it('thiếu tài nguyên thì từ chối', () => {
    const s0 = member({ [tier.cost[0]!.item]: tier.cost[0]!.qty - 1 });
    expect(mustFail(s0, { kind: 'guild_contribute', tier: tier.id }, ext())).toMatch(/Không đủ/);
  });

  it('mỗi mức một lần mỗi ngày, sang ngày reset', () => {
    const once = mustOk(member(), { kind: 'guild_contribute', tier: tier.id }, ext()).state;
    expect(mustFail(once, { kind: 'guild_contribute', tier: tier.id }, ext())).toMatch(/đã đóng góp/);
    mustOk(once, { kind: 'guild_contribute', tier: g.contribute[0]!.id }, ext());
    expect(guildToday(once, NOW, c).contributeLeft).not.toContain(tier.id);
    expect(guildToday(once, NEXT, c).contributeLeft).toContain(tier.id);
    const r = mustOk(once, { kind: 'guild_contribute', tier: tier.id }, ext({}, NEXT));
    expect(r.state.guild.contributed).toEqual([tier.id]);
    expect(r.state.guild.day).toBe(dayKey(NEXT, c.economy.daily));
  });
});

describe('guild_request', () => {
  const sr = TEAM.map(s => s.heroId).find(id => c.sim.heroes[id]!.rarity === 'SR')!;
  const ssr = TEAM.map(s => s.heroId).find(id => c.sim.heroes[id]!.rarity === 'SSR')!;
  const notOwned = c.heroOrder.find(id => c.sim.heroes[id]!.rarity === 'R' && !member().heroes[id])!;

  it('thiếu ext, tướng chưa có, bậc không xin được thì từ chối', () => {
    expect(mustFail(member(), { kind: 'guild_request', heroId: sr }, ctx)).toMatch(/server/);
    expect(mustFail(member(), { kind: 'guild_request', heroId: notOwned }, ext())).toMatch(/Chưa có/);
    expect(mustFail(member(), { kind: 'guild_request', heroId: ssr }, ext())).toMatch(/bậc SSR/);
    expect(mustFail(member(), { kind: 'guild_request', heroId: 'khong_co' }, ext())).toMatch(/Không có tướng/);
  });

  it('xin một lần mỗi ngày, meta có requestId, need', () => {
    const r = mustOk(member(), { kind: 'guild_request', heroId: sr }, ext());
    expect(r.state.guild.requested).toBe(true);
    expect(r.result.meta).toMatchObject({ guildId: GID, heroId: sr, item: `manh_${sr}`, need: g.request.need['SR'], day: DAY });
    expect(String(r.result.meta!['requestId'])).toMatch(/^rq-/);
    expect(r.result.reward).toEqual([]);
    expect(r.result.cost).toEqual([]);
    expect(r.state.items[`manh_${sr}`] ?? 0).toBe(member().items[`manh_${sr}`] ?? 0);
    expect(mustFail(r.state, { kind: 'guild_request', heroId: sr }, ext())).toMatch(/đã xin/);
    expect(guildToday(r.state, NOW, c).canRequest).toBe(false);
    expect(guildToday(r.state, NEXT, c).canRequest).toBe(true);
    mustOk(r.state, { kind: 'guild_request', heroId: sr }, ext({}, NEXT));
  });
});

describe('guild_donate', () => {
  const hero = 'lu_bo';
  const item = `manh_${hero}`;
  const req = (o: Partial<NonNullable<GuildExt['request']>> = {}) => ({ id: 'rq1', playerId: 'p_xin', heroId: hero, need: 10, got: 0, mine: 0, ...o });
  const max = g.request.donateMax;

  it('thiếu yêu cầu, sai id, số không hợp lệ thì từ chối', () => {
    const s0 = member({ [item]: 20 });
    expect(mustFail(s0, { kind: 'guild_donate', requestId: 'rq1', qty: 1 }, ctx)).toMatch(/server/);
    expect(mustFail(s0, { kind: 'guild_donate', requestId: 'rq1', qty: 1 }, ext())).toMatch(/Không tìm thấy/);
    expect(mustFail(s0, { kind: 'guild_donate', requestId: 'rq2', qty: 1 }, ext({ request: req() }))).toMatch(/Không tìm thấy/);
    for (const qty of [0, -1, 1.5]) mustFail(s0, { kind: 'guild_donate', requestId: 'rq1', qty }, ext({ request: req() }));
  });

  it('đủ thì trừ mảnh, cộng Công Đức, meta to', () => {
    const s0 = member({ [item]: 20 });
    const r = mustOk(s0, { kind: 'guild_donate', requestId: 'rq1', qty: 2 }, ext({ request: req() }));
    expect(r.state.items[item]).toBe(18);
    for (const x of guildDonateReward(2, g)) expect(r.state.items[x.item]).toBe((s0.items[x.item] ?? 0) + x.qty);
    expect(r.state.guild.donated).toBe(2);
    expect(r.result.meta).toMatchObject({ guildId: GID, requestId: 'rq1', heroId: hero, item, qty: 2, to: 'p_xin' });
    expectNoNegative(r.state);
  });

  it('thiếu mảnh thì từ chối, không âm', () => {
    expect(mustFail(member({ [item]: 1 }), { kind: 'guild_donate', requestId: 'rq1', qty: 2 }, ext({ request: req() }))).toMatch(/Không đủ mảnh/);
  });

  it('không quá phần còn thiếu, phần của một người, phần trong ngày; sang ngày reset', () => {
    const s0 = member({ [item]: 50 });
    expect(mustFail(s0, { kind: 'guild_donate', requestId: 'rq1', qty: 2 }, ext({ request: req({ got: 9 }) }))).toMatch(/còn thiếu 1/);
    expect(mustFail(s0, { kind: 'guild_donate', requestId: 'rq1', qty: 1 }, ext({ request: req({ got: 10 }) }))).toMatch(/đủ mảnh/);
    expect(mustFail(s0, { kind: 'guild_donate', requestId: 'rq1', qty: max + 1 }, ext({ request: req() }))).toMatch(/tối đa/);
    expect(mustFail(s0, { kind: 'guild_donate', requestId: 'rq1', qty: 1 }, ext({ request: req({ mine: max }) }))).toMatch(/còn cho được 0/);
    // Cho các yêu cầu khác nhau tới trần ngày.
    let s = s0;
    let given = 0;
    let i = 0;
    while (given < g.request.donatePerDay) {
      const qty = Math.min(max, g.request.donatePerDay - given);
      s = mustOk(s, { kind: 'guild_donate', requestId: `rq${i}`, qty }, ext({ request: req({ id: `rq${i}` }) })).state;
      given += qty;
      i++;
    }
    expect(guildToday(s, NOW, c).donateLeft).toBe(0);
    expect(guildDonateMax(s, req(), NOW, c)).toBe(0);
    expect(mustFail(s, { kind: 'guild_donate', requestId: 'rq9', qty: 1 }, ext({ request: req({ id: 'rq9' }) }))).toMatch(/Hôm nay còn cho được 0/);
    const r = mustOk(s, { kind: 'guild_donate', requestId: 'rq9', qty: 1 }, ext({ request: req({ id: 'rq9' }) }, NEXT));
    expect(r.state.guild.donated).toBe(1);
  });
});

describe('Boss Bang (guild_boss)', () => {
  const BOSS = guildBossOfDay(DAY, g, c.boss);
  const SHARED = 40_000_000;
  const live = (o: Partial<NonNullable<GuildExt['boss']>> = {}) => ({ boss: BOSS, day: DAY, maxHp: SHARED, hp: SHARED - 1_000_000, killed: false, ...o });
  const spec = { mode: 'guild_boss' as const, boss: BOSS };
  const summaryOf = (log: BattleLog): BattleSummary => ({
    winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log)
  });

  function play(state: PlayerState, cx: Ctx) {
    const started = mustOk(state, { kind: 'start_battle', spec }, cx);
    const session = started.state.battle.session!;
    const log = simulateBattle(battleInputFor(started.state, session, c), c.sim);
    const submit: Extract<Command, { kind: 'submit_battle' }> = { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: summaryOf(log) };
    return { started, session, log, submit };
  }

  it('boss xoay theo ngày, khác boss Săn Boss cùng ngày', () => {
    const seen = new Set<string>();
    for (let k = 0; k < 7; k++) {
      const day = dayKey(NOW + k * DAY_MS, c.economy.daily);
      const b = guildBossOfDay(day, g, c.boss);
      seen.add(b);
      expect(c.boss.bosses.some(x => x.id === b)).toBe(true);
      expect(b).not.toBe(bossOfDay(day, c.boss));
    }
    expect(seen.size).toBe(g.boss.bosses.length);
  });

  it('thiếu ext, chưa ở bang, sai boss, máu lệch ngày, boss đã ngã thì từ chối', () => {
    const s0 = member();
    expect(mustFail(fresh, { kind: 'start_battle', spec }, ext({ boss: live() }))).toMatch(/Chưa vào bang/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, ctx)).toMatch(/server/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, ext())).toMatch(/Thiếu máu/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, ext({ boss: live({ day: '2000-01-01' }) }))).toMatch(/Thiếu máu/);
    const other = g.boss.bosses.find(b => b !== BOSS)!;
    expect(mustFail(s0, { kind: 'start_battle', spec: { mode: 'guild_boss', boss: other } }, ext({ boss: live() }))).toMatch(/hôm nay là/);
    expect(mustFail(s0, { kind: 'start_battle', spec }, ext({ boss: live({ hp: 0, killed: true }) }))).toMatch(/đã ngã/);
  });

  it('mở trận trừ lượt, phiên giữ máu chung và máu tham chiếu', () => {
    const s0 = member();
    const r = mustOk(s0, { kind: 'start_battle', spec }, ext({ boss: live() }));
    expect(r.state.guild).toMatchObject({ day: DAY, bossFights: 1 });
    const run = guildBossRunOf(r.state.battle.session!.spec)!;
    const refHp = guildBossRefHp(bossPower(s0, c), 150, c.boss);
    expect(run).toEqual({ mode: 'guild_boss', boss: BOSS, guild: GID, day: DAY, stage: 150, maxHp: SHARED, hp: SHARED - 1_000_000, refHp });
    expect(r.result.meta).toMatchObject({ guildId: GID, boss: BOSS, fights: 1, left: g.boss.fightsPerDay - 1, battleId: r.state.battle.session!.id });
    // Phiên qua migrate (save client) vẫn đủ số để dựng lại trận.
    expect(guildBossRunOf(migrate(JSON.parse(JSON.stringify(r.state)), NOW).battle.session!.spec)).toEqual(run);
  });

  it('hết lượt trong ngày thì từ chối, sang ngày reset', () => {
    let s = member();
    for (let i = 0; i < g.boss.fightsPerDay; i++) s = mustOk(s, { kind: 'start_battle', spec }, ext({ boss: live() })).state;
    expect(mustFail(s, { kind: 'start_battle', spec }, ext({ boss: live() }))).toMatch(/Hết lượt/);
    const nextDay = dayKey(NEXT, c.economy.daily);
    const nextBoss = guildBossOfDay(nextDay, g, c.boss);
    const r = mustOk(s, { kind: 'start_battle', spec: { mode: 'guild_boss', boss: nextBoss } }, ext({ boss: live({ day: nextDay, boss: nextBoss }) }, NEXT));
    expect(r.state.guild).toMatchObject({ day: nextDay, bossFights: 1 });
  });

  it('nộp trận khớp sim: thưởng theo sát thương, meta damage cho hook, chạy lại sim cùng kết quả', () => {
    const p = play(member(), ext({ boss: live() }, NOW, 9));
    const again = simulateBattle({ ...battleInputFor(p.started.state, p.session, c), inputs: p.log.inputs }, c.sim);
    expect(again.winner).toBe(p.log.winner);
    expect(again.duration).toBe(p.log.duration);
    expect(again.score).toEqual(p.log.score);
    // Không cần ext lúc nộp: phiên đủ số.
    const r = mustOk(p.started.state, p.submit, makeCtx(NOW + 60_000, 3));
    const run = guildBossRunOf(p.session.spec)!;
    const damage = Math.min(run.hp, Math.round(p.log.score!.bossDamage!));
    expect(damage).toBeGreaterThan(0);
    expect(r.result.meta).toMatchObject({ guildId: GID, boss: BOSS, day: DAY, damage, killed: false, stale: false, hp: run.hp, maxHp: SHARED });
    expect(r.result.reward).toEqual(guildBossFightReward(damage, run.refHp, run.stage, g));
    for (const x of r.result.reward) expect(r.state.items[x.item]).toBe((p.started.state.items[x.item] ?? 0) + x.qty);
    expect(r.state.battle.session).toBeNull();
    expect(r.state.guild.bossFights).toBe(1);
    // Hai lần nộp cùng trận ra cùng state.
    expect(mustOk(p.started.state, p.submit, makeCtx(NOW + 60_000, 99)).state).toEqual(r.state);
  });

  it('máu chung ít hơn sát thương thì lượt hạ nốt boss (killed)', () => {
    const p = play(member(), ext({ boss: live({ hp: 1_000 }) }, NOW, 9));
    const r = mustOk(p.started.state, p.submit, ctx);
    expect(r.result.meta).toMatchObject({ damage: 1_000, killed: true });
  });

  it('nộp sau giờ đổi ngày vẫn thưởng, meta stale', () => {
    // 21:58 UTC là 04:58 giờ Việt Nam, đổi ngày lúc 05:00.
    const before = Date.UTC(2026, 10, 1, 21, 58, 0);
    const day = dayKey(before, c.economy.daily);
    const boss = guildBossOfDay(day, g, c.boss);
    const started = mustOk(member(), { kind: 'start_battle', spec: { mode: 'guild_boss', boss } }, ext({ boss: live({ day, boss }) }, before));
    const session = started.state.battle.session!;
    const log = simulateBattle(battleInputFor(started.state, session, c), c.sim);
    const r = mustOk(started.state, { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: summaryOf(log) }, makeCtx(before + 4 * 60_000, 1));
    expect(r.result.meta).toMatchObject({ stale: true, day });
    expect(r.result.reward.length).toBeGreaterThan(0);
  });

  it('guildBossView cho màn', () => {
    const v = guildBossView(member(), { now: NOW, content: c, live: live() });
    expect(v).toMatchObject({ day: DAY, boss: BOSS, left: g.boss.fightsPerDay, canFight: true, reason: '' });
    expect(v.battle?.hp).toBe(SHARED - 1_000_000);
    expect(guildBossView(member(), { now: NOW, content: c }).canFight).toBe(false);
    expect(guildBossView(fresh, { now: NOW, content: c, live: live() }).reason).toMatch(/Chưa vào bang/);
    expect(guildBossView(member(), { now: NOW, content: c, live: live({ hp: 0, killed: true }) }).killed).toBe(true);
  });
});

describe('cửa hàng bang', () => {
  const shop = g.shop;

  it('chưa ở bang thì khóa và từ chối mua; ở bang thì mua được, trừ đúng', () => {
    const view = shopView(member(), shop, { now: NOW, content: c })!;
    expect(view.unlocked).toBe(true);
    const offer = view.offers.find(o => o.item === 'tinh_sieuviet')!;
    expect(offer.price.item).toBe('xu_bang');
    const outsider = withItems({ ...member(), guild: fresh.guild }, { xu_bang: 10_000 });
    expect(shopView(outsider, shop, { now: NOW, content: c })!.unlocked).toBe(false);
    expect(mustFail(outsider, { kind: 'shop_buy', shop, slot: offer.slot }, ctx)).toMatch(/đang ở bang/);
    const s0 = member({ xu_bang: offer.price.qty + 3 });
    const r = mustOk(s0, { kind: 'shop_buy', shop, slot: offer.slot }, ctx);
    expect(r.state.items['xu_bang']).toBe(3);
    expect(r.state.items['tinh_sieuviet']).toBe((s0.items['tinh_sieuviet'] ?? 0) + offer.qty);
    expect(mustFail(member({ xu_bang: offer.price.qty - 1 }), { kind: 'shop_buy', shop, slot: offer.slot }, ctx)).toMatch(/Không đủ/);
  });

  it('Tiệm Bang Chiến cũng chỉ mua được khi đang ở bang; Huy Chương vẫn giữ khi rời bang', () => {
    const war = guildWarData.shop;
    expect(isGuildShop(war, c)).toBe(true);
    expect(isGuildShop(shop, c)).toBe(true);
    expect(c.shops.shops.filter(s => isGuildShop(s.id, c)).map(s => s.id).sort()).toEqual([shop, war].sort());
    const offer = shopView(member(), war, { now: NOW, content: c })!.offers.find(o => o.price.item === guildWarData.currency)!;
    const outsider = withItems({ ...member(), guild: fresh.guild }, { [guildWarData.currency]: 10_000 });
    expect(shopView(outsider, war, { now: NOW, content: c })!.unlocked).toBe(false);
    expect(mustFail(outsider, { kind: 'shop_buy', shop: war, slot: offer.slot }, ctx)).toMatch(/đang ở bang/);
    const r = mustOk(member({ [guildWarData.currency]: offer.price.qty }), { kind: 'shop_buy', shop: war, slot: offer.slot }, ctx);
    expect(r.state.items[guildWarData.currency]).toBe(0);
  });
});
