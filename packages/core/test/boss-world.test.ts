// Săn Boss có boss thế giới: ctx.ext.worldBoss là máu chung. Trận vào với máu chung, thưởng lượt và mốc theo máu
// riêng của nhánh ngày, boss chung đã ngã thì từ chối mở lượt, ext lệch ngày hay lệch boss thì chạy bản offline y nguyên.
import { describe, expect, it } from 'vitest';
import { bossBattle, bossFightReward, bossMilestonesReached, bossOfDay, bossPct, mergeReward, unlockData } from '@nxt/data';
import { bossToday, bossView, dayKey } from '../src';
import type { Command, Ctx, PlayerState, ServerExt } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const d = ctx.content.boss;
const TICKET = d.ticket;
const OPEN = unlockData.features.find(f => f.id === d.feature)!.stage;
const DAY = dayKey(NOW, ctx.content.economy.daily);
const BOSS = bossOfDay(DAY, d);
const SHARED = 500_000_000;

type World = NonNullable<ServerExt['worldBoss']>;
const world = (o: Partial<World> = {}): World => ({ boss: BOSS, day: DAY, maxHp: SHARED, hp: SHARED, killed: false, ...o });
/** Ctx mới mỗi lần (rng riêng) để hai lần chạy cùng lệnh ra cùng seed. */
const withWorld = (w: World | undefined, c: Ctx = setup().ctx): Ctx => ({ ...c, ...(w ? { ext: { worldBoss: w } } : {}) });

const base = (): PlayerState => withItems({ ...fresh, campaign: { ...fresh.campaign, cleared: OPEN } }, { [TICKET]: 5 });
type Submit = Extract<Command, { kind: 'boss_submit' }>;
const submit = (s: PlayerState, dmg: number, o: Partial<Submit> = {}): Submit =>
  ({ kind: 'boss_submit', boss: s.boss.run!.boss, damage: dmg, time: d.maxTime, killed: dmg === s.boss.run!.hp, ...o });
const positive = (r: { item: string; qty: number }[]) => mergeReward(r).filter(x => x.qty > 0);

describe('boss thế giới: boss_start', () => {
  it('vào trận với máu chung, nhánh ngày vẫn chốt máu riêng', () => {
    const s0 = base();
    const own = bossToday(s0, NOW, ctx.content);
    const w = world({ hp: SHARED - 123_456 });
    const r = mustOk(s0, { kind: 'boss_start' }, withWorld(w));
    expect(r.state.boss.run).toMatchObject({ boss: BOSS, day: DAY, maxHp: SHARED, hp: SHARED - 123_456 });
    expect(r.state.boss).toMatchObject({ day: DAY, boss: BOSS, maxHp: own.maxHp, damage: 0 });
    expect(r.result.meta).toMatchObject({ maxHp: SHARED, hp: SHARED - 123_456, world: true, refHp: own.maxHp });
    expect(r.state.items[TICKET]).toBe(s0.items[TICKET]! - 1);
  });

  it('boss chung đã ngã thì từ chối, không mất vé', () => {
    const s0 = base();
    expect(mustFail(s0, { kind: 'boss_start' }, withWorld(world({ hp: 0, killed: true })))).toMatch(/đã ngã/);
    expect(mustFail(s0, { kind: 'boss_start' }, withWorld(world({ hp: 0 })))).toMatch(/đã ngã/);
  });

  it('cộng dồn riêng đủ 100% không chặn khi boss chung còn máu', () => {
    const s0 = mustOk(base(), { kind: 'boss_start' }, withWorld(world())).state;
    const full: PlayerState = { ...s0, boss: { ...s0.boss, damage: s0.boss.maxHp, run: null } };
    expect(mustFail(full, { kind: 'boss_start' }, ctx)).toMatch(/gục/);
    const r = mustOk(full, { kind: 'boss_start' }, withWorld(world()));
    expect(r.state.boss.run!.hp).toBe(SHARED);
  });

  it('ext lệch ngày, lệch boss hoặc máu hỏng thì chạy bản offline', () => {
    const s0 = base();
    const off = mustOk(s0, { kind: 'boss_start' }, setup().ctx);
    const other = d.bosses.find(b => b.id !== BOSS)!.id;
    for (const w of [world({ day: '2000-01-01' }), world({ boss: other }), world({ hp: SHARED + 1 }), world({ maxHp: 0, hp: 0 })]) {
      const r = mustOk(s0, { kind: 'boss_start' }, withWorld(w));
      expect(r.state).toEqual(off.state);
      expect(r.result.meta?.['world']).toBeUndefined();
    }
  });
});

describe('boss thế giới: boss_submit', () => {
  it('thưởng lượt, phần trăm lượt và mốc theo máu riêng; sát thương kiểm theo máu chung lúc vào trận', () => {
    const s0 = mustOk(base(), { kind: 'boss_start' }, withWorld(world())).state;
    const ref = s0.boss.maxHp;
    const dmg = Math.ceil(ref * 0.35);
    const r = mustOk(s0, submit(s0, dmg), withWorld(world()));
    const newly = bossMilestonesReached(dmg, ref, d);
    expect(newly.length).toBeGreaterThan(0);
    expect(r.result.meta).toMatchObject({
      damage: dmg, fightPct: bossPct(dmg, ref), total: dmg, pct: bossPct(dmg, ref), milestones: newly.length, killed: false, stale: false,
      world: true, worldHp: SHARED - dmg, worldMaxHp: SHARED
    });
    expect(r.state.boss).toMatchObject({ damage: dmg, fights: 1, claimed: newly, run: null });
    const fight = positive(bossFightReward(dmg, ref, OPEN, d));
    for (const f of fight) expect(positive(r.result.reward).find(x => x.item === f.item)!.qty).toBeGreaterThanOrEqual(f.qty);
    expectNoNegative(r.state);
  });

  it('sát thương vượt máu riêng: cộng dồn riêng kẹp ở máu riêng, phần trăm lượt tối đa 100', () => {
    const s0 = mustOk(base(), { kind: 'boss_start' }, withWorld(world())).state;
    const ref = s0.boss.maxHp;
    const r = mustOk(s0, submit(s0, ref * 3), withWorld(world()));
    expect(r.state.boss.damage).toBe(ref);
    expect(r.state.boss.claimed).toEqual(d.milestones.map((_, i) => i));
    expect(r.result.meta).toMatchObject({ fightPct: 100, pct: 100, killed: false });
  });

  it('hạ nốt máu chung: killed khớp máu lúc vào trận, damage vượt thì từ chối', () => {
    const low = world({ hp: 777 });
    const s0 = mustOk(base(), { kind: 'boss_start' }, withWorld(low)).state;
    expect(s0.boss.run!.hp).toBe(777);
    expect(mustFail(s0, submit(s0, 778), withWorld(low))).toMatch(/từ 0 đến 777/);
    expect(mustFail(s0, submit(s0, 777, { killed: false }), withWorld(low))).toMatch(/gục/);
    const r = mustOk(s0, submit(s0, 777), withWorld(low));
    expect(r.result.meta).toMatchObject({ killed: true, worldHp: 0 });
    expect(r.result.meta?.['fightPct']).toBe(bossPct(777, s0.boss.maxHp));
  });

  it('lượt mở trước lúc boss ngã vẫn nộp được, thưởng đủ; nộp không ext vẫn tính theo máu riêng', () => {
    const s0 = mustOk(base(), { kind: 'boss_start' }, withWorld(world())).state;
    const dmg = Math.ceil(s0.boss.maxHp * 0.25);
    const dead = mustOk(s0, submit(s0, dmg), withWorld(world({ hp: 0, killed: true })));
    const plain = mustOk(s0, submit(s0, dmg), ctx);
    expect(plain.state).toEqual(dead.state);
    expect(plain.result.reward).toEqual(dead.result.reward);
    expect(plain.result.meta?.['fightPct']).toBe(bossPct(dmg, s0.boss.maxHp));
    expect(plain.result.meta?.['world']).toBeUndefined();
  });
});

describe('bossView có máu chung', () => {
  it('today.world, trận xem trước theo máu chung, canFight theo boss chung', () => {
    const s = base();
    const w = world({ hp: SHARED / 2 });
    const v = bossView(s, { now: NOW, content: ctx.content, world: w });
    expect(v.today.world).toEqual({ maxHp: SHARED, hp: SHARED / 2, pct: bossPct(SHARED / 2, SHARED), killed: false });
    expect(v.battle).toEqual(bossBattle(BOSS, OPEN, SHARED, SHARED / 2, d));
    expect(v.canFight).toBe(true);
    const dead = bossView(s, { now: NOW, content: ctx.content, world: world({ hp: 0, killed: true }) });
    expect(dead.today.defeated).toBe(true);
    expect(dead.canFight).toBe(false);
    const off = bossView(s, { now: NOW, content: ctx.content });
    expect(off.today.world).toBeNull();
    expect(off.battle).toEqual(bossBattle(BOSS, OPEN, off.today.maxHp, off.today.hp, d));
  });
});
