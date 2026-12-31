// Đội người thật đã chụp mang Linh Thú. cleanPetInput (kiểm và kẹp), Đấu trường người thật (run.target.pet thành
// right.pet, bot và pet hỏng thì bỏ), Bang chiến (defender.pet của ext vào phiên rồi right.pet, phiên cũ thiếu pet chạy như cũ), Giải
// Đỉnh Cao (summitWithPets). Trận không có Linh Thú địch giữ y đầu vào cũ (không thêm khóa pet nào).
import { describe, expect, it } from 'vitest';
import { content as dataSim, petData, petLevelCap, petPower, unlockData } from '@nxt/data';
import type { ArenaSeatFoe } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleInput, PetInput, UnitInput } from '@nxt/sim';
import {
  arenaRunOpponent, battleInputFor, cleanPetInput, cleanSeatFoe, guildWarRunOf, makeCtx, offlineSeatFoes, petInputPower, summitWithPets, teamInputOf
} from '../src';
import { freshHero } from '../src/migrate';
import type { ArenaSeatsExt, Ctx, GuildWarExt, PlayerState, Slot } from '../src';
import { mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const c = ctx.content;
const PET_ID = petData.order[0]!;
const MAX_STAR = petData.maxStar;
const PET: PetInput = { petId: PET_ID, level: 30, star: 2 };

describe('cleanPetInput', () => {
  it('nhận Linh Thú hợp lệ, trả bản sạch (bỏ trường lạ)', () => {
    expect(cleanPetInput({ ...PET, extra: 1 }, c)).toEqual(PET);
    expect(cleanPetInput(PET, { sim: dataSim })).toEqual(PET);
  });

  it('kẹp sao trong [1, maxStar], cấp trong [1, trần cấp của sao]', () => {
    expect(cleanPetInput({ petId: PET_ID, level: 0, star: 0 }, c)).toEqual({ petId: PET_ID, level: 1, star: 1 });
    expect(cleanPetInput({ petId: PET_ID, level: 99999, star: 99 }, c)).toEqual({ petId: PET_ID, level: petLevelCap(MAX_STAR), star: MAX_STAR });
    expect(cleanPetInput({ petId: PET_ID, level: 99999, star: 1 }, c)!.level).toBe(petLevelCap(1));
  });

  it('hỏng thì undefined: không phải object, id lạ, cấp hay sao không nguyên, thiếu trường', () => {
    for (const bad of [
      undefined, null, 1, 'ho_bao', [], {}, { petId: 'khong_co', level: 1, star: 1 }, { petId: PET_ID, level: 1.5, star: 1 },
      { petId: PET_ID, level: 1, star: '2' }, { petId: PET_ID, star: 1 }, { petId: PET_ID, level: NaN, star: 1 }, { petId: 7, level: 1, star: 1 }
    ]) expect(cleanPetInput(bad, c)).toBeUndefined();
    // Content không có Linh Thú (bản dữ liệu cũ) thì bỏ.
    expect(cleanPetInput(PET, { sim: { ...dataSim, pets: undefined } })).toBeUndefined();
  });

  it('petInputPower: 0 khi không có, bằng petPower khi có', () => {
    expect(petInputPower(undefined)).toBe(0);
    expect(petInputPower(PET)).toBe(petPower(PET.petId, PET.level, PET.star));
    expect(petInputPower(PET)).toBeGreaterThan(0);
  });
});

describe('Đấu trường người thật mang Linh Thú', () => {
  const d = c.arena;
  const OPEN = unlockData.features.find(f => f.id === d.feature)!.stage;
  const dev = makeCtx(NOW, 42, true);
  const open = (): PlayerState => withItems({ ...fresh, campaign: { ...fresh.campaign, cleared: OPEN } }, { [d.ticket]: 10 });
  const ranked = (rank: number) => mustOk(open(), { kind: 'dev_set_arena', rank }, dev).state;
  const srv = (seats: ArenaSeatsExt): Ctx => ({ ...makeCtx(NOW, 42), ext: { arena: { candidates: [], seats } } });
  /** Chủ ghế người thật (ô 1) như ladder trả, qua JSON. */
  const realFoe = (pet?: unknown): ArenaSeatFoe => {
    const f = offlineSeatFoes(321, 7, NOW, c)[1]!;
    return JSON.parse(JSON.stringify({ ...f, kind: 'player', playerId: 'p1', name: 'Người Thật', seat: undefined, ...(pet === undefined ? {} : { pet }) })) as ArenaSeatFoe;
  };
  const start = (lock: ArenaSeatFoe) => mustOk(ranked(321), { kind: 'start_battle', spec: { mode: 'arena', slot: 1 } }, srv({ rank: 321, lock }));
  const inputOf = (s: PlayerState): BattleInput => battleInputFor(s, s.battle.session!, c);

  it('cleanSeatFoe giữ pet hợp lệ của người thật, bỏ pet hỏng, bot không mang', () => {
    expect(cleanSeatFoe(realFoe(PET), 1)!.pet).toEqual(PET);
    expect(cleanSeatFoe(realFoe({ petId: PET_ID, level: 999, star: 1 }), 1, c)!.pet).toEqual({ petId: PET_ID, level: petLevelCap(1), star: 1 });
    const broken = cleanSeatFoe(realFoe({ petId: 'la', level: 1, star: 1 }), 1)!;
    expect(broken).not.toBeNull();
    expect('pet' in broken).toBe(false);
    const bot = { ...offlineSeatFoes(321, 7, NOW, c)[0]!, pet: PET };
    expect('pet' in cleanSeatFoe(bot, 0)!).toBe(false);
  });

  it('lock có pet: run.target giữ pet, phe địch có right.pet, trận chạy được và tất định', () => {
    const s = start(realFoe(PET)).state;
    expect(s.arena.run!.target!.pet).toEqual(PET);
    expect(arenaRunOpponent(s, c)!.pet).toEqual(PET);
    const input = inputOf(s);
    expect(input.right.pet).toEqual(PET);
    expect(input.right.combo).toBe(true);
    const a = simulateBattle(input, c.sim);
    const b = simulateBattle(inputOf(s), c.sim);
    expect(a.winner).toBe(b.winner);
    expect(a.duration).toBe(b.duration);
    expect(a.pets?.[1]?.petId).toBe(PET_ID);
  });

  it('ảnh chụp cũ thiếu pet hay pet hỏng: đầu vào y như trước (không có khóa pet phe địch)', () => {
    const plain = inputOf(start(realFoe()).state);
    expect('pet' in plain.right).toBe(false);
    expect(simulateBattle(plain, c.sim).pets?.[1] ?? null).toBeNull();
    const broken = inputOf(start(realFoe({ petId: PET_ID, level: 'x', star: 1 })).state);
    expect(JSON.stringify(broken)).toBe(JSON.stringify(plain));
    expect(simulateBattle(broken, c.sim).duration).toBe(simulateBattle(plain, c.sim).duration);
  });

  it('save có run.target.pet hỏng (sửa tay) thì battleInputFor bỏ qua, không ném lỗi', () => {
    const s = start(realFoe(PET)).state;
    const hacked: PlayerState = { ...s, arena: { ...s.arena, run: { ...s.arena.run!, target: { ...s.arena.run!.target!, pet: { petId: 'la', level: 1, star: 1 } } } } };
    expect('pet' in inputOf(hacked).right).toBe(false);
  });
});

describe('Bang chiến: ô phòng thủ mang Linh Thú', () => {
  const WAR = 'w_2026-11-02_a';
  const CELL = '1-3';
  const spec = { mode: 'guild_war' as const, war: WAR, cell: CELL };
  const TEAM: Slot[] = [
    { heroId: 'tru_bat_gioi', cell: 0 }, { heroId: 'lu_bo', cell: 1 }, { heroId: 'gia_cat_luong', cell: 4 },
    { heroId: 'chu_du', cell: 6 }, { heroId: 'luu_bi', cell: 8 }
  ];
  const player = (): PlayerState => {
    const heroes = { ...fresh.heroes };
    for (const s of TEAM) heroes[s.heroId] = { ...(heroes[s.heroId] ?? freshHero(s.heroId)), level: 60 };
    return { ...fresh, heroes, campaign: { ...fresh.campaign, cleared: 150 }, lineups: { ...fresh.lineups, campaign: TEAM } };
  };
  const team: UnitInput[] = teamInputOf(player(), TEAM, c);
  const ext = (pet?: unknown): GuildWarExt => ({
    war: WAR, cell: CELL, attacksLeft: 2, prevStars: 0,
    defender: { playerId: 'p_def', name: 'Thủ Ô', team, ...(pet === undefined ? {} : { pet }) } as GuildWarExt['defender']
  });
  const start = (gw: GuildWarExt) => mustOk(player(), { kind: 'start_battle', spec }, { ...makeCtx(NOW, 42), ext: { guildWar: gw } }).state;

  it('ext có pet: phiên chụp pet, right.pet, trận dựng lại không cần ext', () => {
    const s = start(ext(PET));
    const sess = s.battle.session!;
    expect(guildWarRunOf(sess.spec)!.defender.pet).toEqual(PET);
    const input = battleInputFor(s, sess, c);
    expect(input.right.pet).toEqual(PET);
    expect(input.right.units).toEqual(team);
    expect(simulateBattle(input, c.sim).pets?.[1]?.petId).toBe(PET_ID);
  });

  it('pet hỏng thì bỏ riêng pet, đội vẫn hợp lệ; phiên cũ thiếu pet chạy như trước', () => {
    const plain = start(ext());
    const broken = start(ext({ petId: PET_ID, level: 1 }));
    const a = battleInputFor(plain, plain.battle.session!, c);
    const b = battleInputFor(broken, broken.battle.session!, c);
    expect('pet' in a.right).toBe(false);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    // Phiên lưu trước đây (defender không có trường pet): bỏ pet khỏi phiên có pet thì ra đúng trận không Linh Thú.
    const withPet = start(ext(PET));
    const sess = withPet.battle.session!;
    const run = guildWarRunOf(sess.spec)!;
    const { pet: _p, ...old } = run.defender;
    const legacy = { ...sess, spec: { ...run, defender: old } } as unknown as typeof sess;
    expect(JSON.stringify(battleInputFor(withPet, legacy, c))).toBe(JSON.stringify(a));
  });
});

describe('Giải Đỉnh Cao: summitWithPets', () => {
  const base: BattleInput = { seed: 5, left: { units: [], combo: true }, right: { units: [], combo: true }, mode: 'arena' };
  it('đặt pet theo hạt giống đứng trái, phải; không ai có thì trả nguyên đầu vào', () => {
    const pets: Record<number, PetInput> = { 3: PET };
    const out = summitWithPets(base, 2, 3, s => pets[s]);
    expect(out.right.pet).toEqual(PET);
    expect('pet' in out.left).toBe(false);
    expect(summitWithPets(base, 3, 2, s => pets[s]).left.pet).toEqual(PET);
    expect(summitWithPets(base, 0, 1, () => undefined)).toBe(base);
  });
});
