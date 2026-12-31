// Càn quét mở theo cấp VIP (sweep.json), lệnh mới boss_sweep, gate_sweep, guild_boss_sweep,
// event_boss_sweep, arena_quick. Kiểm chặn VIP, chặn khi chưa có kỷ lục, trừ vé hay lượt, thưởng theo kỷ lục.
import { describe, expect, it } from 'vitest';
import {
  bossFightReward, eliteIdsOf, gateRewardOf, gateTierReward, guildBossFightReward, guildBossOfDay, guildBossRefHp, mergeReward, sweepVip, unlockData, vipData
} from '@nxt/data';
import type { EventDef } from '@nxt/data';
import { bossPower, bossToday, dayKey, makeCtx } from '../src';
import { freshHero, LEGACY_STARTER, migrate } from '../src/migrate';
import { arenaQuickOpen, arenaQuickSeed, arenaQuickWin } from '../src/reducers/arena';
import { sweepLock } from '../src/reducers/entitlements';
import type { Ctx, GuildExt, PlayerState, Slot } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const c = ctx.content;
const DAY = dayKey(NOW, c.economy.daily);
const DAY_MS = 86400000;
const VIP2 = vipData.levels.find(l => l.level === sweepVip('boss'))!.exp;
const vip = (s: PlayerState, exp = VIP2) => withItems(s, { vip_exp: exp });
const at = (cleared: number, s: PlayerState = fresh): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });
const openAt = (feature: string) => unlockData.features.find(f => f.id === feature)!.stage;

describe('sweepLock', () => {
  it('chưa đủ VIP thì khóa với chữ "Mở ở VIP 2", đủ thì mở', () => {
    expect(sweepLock(fresh, 'boss', c)).toBe('Mở ở VIP 2');
    expect(sweepLock(vip(fresh), 'boss', c)).toBe('');
    expect(sweepLock(vip(fresh, VIP2 - 1), 'dungeon', c)).toBe('Mở ở VIP 2');
  });
});

describe('càn quét cũ chặn theo VIP', () => {
  it('dungeon_sweep, elite_sweep, maze_sweep từ chối khi chưa VIP 2', () => {
    const s = at(300);
    const dun = c.dungeons.dungeons[0]!;
    expect(mustFail(s, { kind: 'dungeon_sweep', dungeon: dun.id, tier: 1, count: 1 }, ctx)).toMatch(/Mở ở VIP 2/);
    expect(mustFail(s, { kind: 'elite_sweep', elite: eliteIdsOf(c.elite)[0]!, count: 1 }, ctx)).toMatch(/Mở ở VIP 2/);
    expect(mustFail(s, { kind: 'maze_sweep' }, ctx)).toMatch(/VIP 2|Mê Cung|mở/);
  });
});

describe('boss_sweep', () => {
  const d = c.boss;
  const OPEN = openAt(d.feature);
  const base = () => withItems(at(OPEN), { [d.ticket]: 5 });
  const withBest = (s: PlayerState, best: number) => {
    const boss = bossToday(s, NOW, c).boss;
    return { ...s, boss: { ...s.boss, best: { ...s.boss.best, [boss]: best } } };
  };

  it('chưa VIP hay chưa có kỷ lục thì từ chối, không trừ vé', () => {
    expect(mustFail(withBest(base(), 1000), { kind: 'boss_sweep', count: 1 }, ctx)).toMatch(/Mở ở VIP 2/);
    expect(mustFail(vip(base()), { kind: 'boss_sweep', count: 1 }, ctx)).toMatch(/kỷ lục/);
  });

  it('mỗi lượt trừ 1 vé, sát thương bằng kỷ lục, thưởng như lượt thật, kỷ lục giữ nguyên', () => {
    const s0 = vip(withBest(base(), 1000));
    const r = mustOk(s0, { kind: 'boss_sweep', count: 2 }, ctx);
    expect(r.state.items[d.ticket]).toBe((s0.items[d.ticket] ?? 0) - 2);
    expect(r.state.boss.damage).toBe(2000);
    expect(r.state.boss.fights).toBe(2);
    expect(r.state.boss.run).toBeNull();
    expect(r.result.meta).toMatchObject({ count: 2, damage: 2000 });
    const maxHp = r.state.boss.maxHp;
    const one = bossFightReward(1000, maxHp, OPEN, d);
    for (const x of one) expect(r.result.reward.find(y => y.item === x.item)!.qty).toBeGreaterThanOrEqual(x.qty * 2);
    expect(r.state.boss.best[bossToday(s0, NOW, c).boss]).toBe(1000);
    expect(r.result.events?.filter(e => e.type === 'boss_fought').length).toBe(2);
    expectNoNegative(r.state);
  });

  it('không đủ vé thì từ chối; boss gục giữa chừng thì dừng', () => {
    const s0 = vip(withBest(base(), 1000));
    expect(mustFail(s0, { kind: 'boss_sweep', count: 6 }, ctx)).toMatch(/Không đủ vé/);
    const huge = vip(withBest(base(), 10 ** 12));
    const r = mustOk(huge, { kind: 'boss_sweep', count: 3 }, ctx);
    expect(r.result.meta).toMatchObject({ count: 1, killed: true });
    expect(r.state.items[d.ticket]).toBe(4);
  });
});

describe('gate_sweep', () => {
  const d = c.gate;
  const NORMAL = d.difficulties[0]!;
  const base = () => withItems(at(Math.max(NORMAL.unlockStage, openAt(d.feature))), { [d.ticket]: 4 });
  const withBest = (s: PlayerState, best: number) => ({ ...s, gate: { ...s.gate, bestScore: { [NORMAL.id]: best }, bestWaves: { [NORMAL.id]: d.waves.count } } });
  const best = NORMAL.rewards[NORMAL.rewards.length - 1]!.score + 1;

  it('chặn VIP, chặn khi chưa có kỷ lục', () => {
    expect(mustFail(withBest(base(), best), { kind: 'gate_sweep', difficulty: NORMAL.id, count: 1 }, ctx)).toMatch(/Mở ở VIP 2/);
    expect(mustFail(vip(base()), { kind: 'gate_sweep', difficulty: NORMAL.id, count: 1 }, ctx)).toMatch(/kỷ lục/);
  });

  it('thưởng bậc của kỷ lục nhân số lượt, trừ vé, runs tăng', () => {
    const s0 = vip(withBest(base(), best));
    const r = mustOk(s0, { kind: 'gate_sweep', difficulty: NORMAL.id, count: 3 }, ctx);
    expect(r.state.items[d.ticket]).toBe(1);
    expect(r.state.gate.runs).toBe(s0.gate.runs + 3);
    const one = gateTierReward(gateRewardOf(NORMAL, best), s0.campaign.cleared);
    expect(r.result.reward).toEqual(mergeReward(one.map(x => ({ ...x, qty: x.qty * 3 }))).filter(x => x.qty > 0));
    expect(mustFail(r.state, { kind: 'gate_sweep', difficulty: NORMAL.id, count: 2 }, ctx)).toMatch(/Không đủ vé/);
  });
});

describe('guild_boss_sweep', () => {
  const g = c.guild;
  const GID = 'g_test';
  const BOSS = guildBossOfDay(DAY, g, c.boss);
  const TEAM: Slot[] = [{ heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 4 }];
  const ext = (hp = 40_000_000): Ctx => ({ ...makeCtx(NOW, 42), ext: { guild: { id: GID, level: 1, boss: { boss: BOSS, day: DAY, maxHp: 40_000_000, hp, killed: false } } as GuildExt } });
  function member(best?: number): PlayerState {
    const heroes = { ...fresh.heroes };
    for (const s of TEAM) heroes[s.heroId] = { ...(heroes[s.heroId] ?? freshHero(s.heroId)), level: 100 };
    return {
      ...fresh, heroes, campaign: { ...fresh.campaign, cleared: 150 }, lineups: { ...fresh.lineups, campaign: TEAM },
      guild: { ...fresh.guild, id: GID, name: 'Bang', role: 'member', joinedAt: NOW - DAY_MS, ...(best ? { bossBest: best } : {}) }
    };
  }

  it('chặn VIP, chặn khi chưa có kỷ lục, chặn khi thiếu ext', () => {
    expect(mustFail(member(500), { kind: 'guild_boss_sweep' }, ext())).toMatch(/Mở ở VIP 2/);
    expect(mustFail(vip(member()), { kind: 'guild_boss_sweep' }, ext())).toMatch(/kỷ lục/);
    expect(mustFail(vip(member(500)), { kind: 'guild_boss_sweep' }, ctx)).toMatch(/server/);
  });

  it('dùng mọi lượt còn, sát thương theo kỷ lục trên máu tham chiếu, thưởng như lượt thật', () => {
    const s0 = vip(member(500));
    const r = mustOk(s0, { kind: 'guild_boss_sweep' }, ext());
    const per = g.boss.fightsPerDay;
    expect(r.state.guild.bossFights).toBe(per);
    const refHp = guildBossRefHp(bossPower(s0, c), 150, c.boss);
    const hit = Math.floor((500 * refHp) / 10000);
    expect(r.result.meta).toMatchObject({ count: per, damage: hit * per, day: DAY, guildId: GID });
    const one = guildBossFightReward(hit, refHp, 150, g);
    expect(r.result.reward).toEqual(mergeReward(one.map(x => ({ ...x, qty: x.qty * per }))));
    expect(mustFail(r.state, { kind: 'guild_boss_sweep' }, ext())).toMatch(/Hết lượt/);
  });

  it('máu chung còn ít thì kẹp, boss ngã thì dừng', () => {
    const r = mustOk(vip(member(5000)), { kind: 'guild_boss_sweep' }, ext(10));
    expect(r.result.meta).toMatchObject({ count: 1, damage: 10, killed: true });
  });
});

describe('event_boss_sweep', () => {
  const ID = 'test_sweep_ev';
  const DEF: EventDef = {
    id: ID, kind: 'points',
    start: new Date(NOW - 2 * DAY_MS).toISOString(), end: new Date(NOW + 3 * DAY_MS).toISOString(),
    points: { rules: [], milestones: [{ at: 50, reward: [{ item: 'vang', qty: 1 }] }] },
    boss: { team: [LEGACY_STARTER[0]!, LEGACY_STARTER[1]!], hp: 1_000_000, fightsPerDay: 3, pointsPerPct: 5, milestones: [{ pct: 10, reward: [{ item: 'vang', qty: 1 }] }] }
  };
  const ctxOf = (seed = 42): Ctx => {
    const x = makeCtx(NOW, seed);
    return { ...x, content: { ...x.content, events: { ...x.content.events, events: [...x.content.events.events, DEF] } } };
  };
  const S = at(120);

  it('chặn VIP, chặn khi chưa đánh lượt nào', () => {
    expect(mustFail(S, { kind: 'event_boss_sweep', event: ID }, ctxOf())).toMatch(/Mở ở VIP 2/);
    expect(mustFail(vip(S), { kind: 'event_boss_sweep', event: ID }, ctxOf())).toMatch(/gây sát thương/);
  });

  it('đã đánh mà chưa gây sát thương thì vẫn chặn, trúng dưới 1% thì được', () => {
    const s = mustOk(vip(S), { kind: 'event_boss_fight', event: ID }, ctxOf()).state;
    const p = s.events[ID]!;
    const zero = { ...s, events: { ...s.events, [ID]: { ...p, boss: { day: p.boss!.day, fights: 1, best: 0, claimed: [] } } } };
    expect(mustFail(zero, { kind: 'event_boss_sweep', event: ID }, ctxOf())).toMatch(/gây sát thương/);
    // Gây sát thương chưa tới 1% máu vẫn tính là đã đánh trúng, và còn sau khi nạp lại save.
    expect(p.boss).toMatchObject({ best: 0, hit: true });
    mustOk(migrate(JSON.parse(JSON.stringify(s)), NOW), { kind: 'event_boss_sweep', event: ID }, ctxOf());
  });

  it('chạy đúng event_boss_fight cho mọi lượt còn, cộng điểm và sát thương', () => {
    const first = mustOk(vip(S), { kind: 'event_boss_fight', event: ID }, ctxOf());
    const r = mustOk(first.state, { kind: 'event_boss_sweep', event: ID }, ctxOf(7));
    expect(r.result.meta).toMatchObject({ count: 2, fightsLeft: 0 });
    expect(Number(r.result.meta!['damage'])).toBeGreaterThan(0);
    expect(r.result.events?.filter(e => e.type === 'event_boss_fought').length).toBe(2);
    expect(mustFail(r.state, { kind: 'event_boss_sweep', event: ID }, ctxOf())).toMatch(/hết lượt/);
  });
});

describe('arena_quick', () => {
  const d = c.arena;
  const OPEN = openAt(d.feature);
  const open = () => withItems(at(OPEN), { [d.ticket]: 5 });
  const won = (s: PlayerState) => ({ ...s, arena: { ...s.arena, wins: 1 } });

  it('chặn VIP, chặn khi chưa thắng trận nào', () => {
    expect(mustFail(won(open()), { kind: 'arena_quick', slot: 0 }, ctx)).toMatch(/Mở ở VIP 2/);
    expect(mustFail(vip(open()), { kind: 'arena_quick', slot: 0 }, ctx)).toMatch(/Thắng một trận/);
  });

  it('trừ 1 vé, kết quả do sim quyết định với seed tất định, ghi lịch sử như trận thật', () => {
    const s0 = vip(won(open()));
    const r = mustOk(s0, { kind: 'arena_quick', slot: 0 }, ctx);
    const opened = arenaQuickOpen(s0, 0, ctx);
    if (!opened.ok) throw new Error(opened.error);
    expect(opened.state.arena.run!.seed).toBe(arenaQuickSeed(s0));
    const win = arenaQuickWin(opened.state, c);
    expect(r.result.meta).toMatchObject({ win, quick: true });
    expect(r.result.cost).toEqual([{ item: d.ticket, qty: 1 }]);
    expect(r.state.arena.run).toBeNull();
    expect(r.state.arena.history.length).toBe(s0.arena.history.length + 1);
    expect(r.state.arena.wins + r.state.arena.losses).toBe(s0.arena.wins + s0.arena.losses + 1);
    // Cùng state thì cùng kết quả dù rng khác (server chạy trước ở hook ra y nhau).
    const again = mustOk(s0, { kind: 'arena_quick', slot: 0 }, makeCtx(NOW, 999));
    expect(again.result.meta!['win']).toBe(win);
    expectNoNegative(r.state);
  });
});
