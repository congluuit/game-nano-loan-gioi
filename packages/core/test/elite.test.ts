// Phó bản tinh anh: elite_win, elite_sweep, claim_elite_chest, dev_set_elite, eliteView, nguồn elite của itemSources.
// Số liệu đọc từ dữ liệu (eliteStage, ctx.content.elite) hoặc từ GameContent dựng riêng, không chép số của elite.json.
import { describe, expect, it } from 'vitest';
import { eliteIdsOf, eliteShardHero, eliteStage, eliteStarsOf, eliteWeek, mergeReward, stageNumber, STAGES_PER_CHAPTER } from '@nxt/data';
import type { EliteStageDef, Reward } from '@nxt/data';
import { dayKey, eliteView, eventDropMult, itemSources, makeCtx } from '../src';
import type { Ctx, GameContent, PlayerState, Slot } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, run, setup } from './helpers';

const DAY = 24 * 3600_000;
const WEEK = 7 * DAY;

const { state: fresh, ctx } = setup();
const c = ctx.content;
const d = c.elite;
const IDS = eliteIdsOf(d);
const FIRST = IDS[0]!;
const TICKET = d.ticket;
const qty = (s: PlayerState, item: string) => s.items[item] ?? 0;

/** Tướng gacha (không phải quái, có mảnh) theo phe; phe rỗng là mọi phe. */
const gachaHeroes = (faction?: string) =>
  c.heroOrder.filter(id => !c.sim.heroes[id]!.monster && c.items[`manh_${id}`] && (!faction || c.sim.heroes[id]!.faction === faction));

const slots = (ids: readonly string[]): Slot[] => ids.map((heroId, i) => ({ heroId, cell: [0, 1, 4, 6, 8][i]! }));
const TEAM: Slot[] = slots(gachaHeroes().slice(0, 5));

/** State đã qua tới hết chương chapters ở chiến dịch, đội chiến dịch team, sao Tinh Anh stars. */
function ready(opts: { chapters?: number; team?: Slot[]; stars?: Record<string, number>; chests?: string[]; base?: PlayerState } = {}): PlayerState {
  const s = opts.base ?? fresh;
  return {
    ...s,
    // Càn quét mở ở VIP 2 (sweep.json).
    items: { ...s.items, vip_exp: 100 },
    campaign: {
      ...s.campaign, cleared: stageNumber(opts.chapters ?? 1, STAGES_PER_CHAPTER),
      eliteStars: opts.stars ?? s.campaign.eliteStars, eliteChests: opts.chests ?? s.campaign.eliteChests
    },
    lineups: { ...s.lineups, campaign: opts.team ?? TEAM }
  };
}

/** Hết vé và đã phát vé hôm nay (now): lệnh không được phát thêm. */
const noTickets = (s: PlayerState, now = NOW): PlayerState =>
  ({ ...s, items: { ...s.items, [TICKET]: 0 }, tickets: { ...s.tickets, [TICKET]: dayKey(now, c.economy.daily) } });

const ctxAt = (now: number, opts: { seed?: number; dev?: boolean; content?: GameContent } = {}): Ctx => {
  const x = makeCtx(now, opts.seed ?? 42, opts.dev ?? false);
  return opts.content ? { ...x, content: opts.content } : x;
};

/** GameContent thử: ải đầu của chương đầu thay bằng patch. */
function withFirstStage(patch: Partial<EliteStageDef>): GameContent {
  const ch = d.chapters[0]!;
  const st = { ...ch.stages[0]!, ...patch };
  return { ...c, elite: { ...d, chapters: [{ ...ch, stages: [st, ...ch.stages.slice(1)] }, ...d.chapters.slice(1)] } };
}

const weekOf = (now: number, content: GameContent = c) => eliteWeek(dayKey(now, content.economy.daily), content.elite);
const allStars = (prefix: number) => Object.fromEntries(IDS.filter(id => id.startsWith(`${prefix}-`)).map(id => [id, 3]));
/** Sao đủ để mở ải id: mọi ải đứng trước 1 sao. */
const before = (id: string) => Object.fromEntries(IDS.slice(0, IDS.indexOf(id)).map(x => [x, 1]));

describe('elite_win', () => {
  it('thắng ải đầu: trừ 1 vé (đã phát vé ngày), sao theo eliteStarsOf với đội chiến dịch, thưởng, mảnh tướng tuần, firstClear, meta', () => {
    const s = ready();
    const full = eliteStage(FIRST, d)!;
    const view = eliteView(s, { now: NOW, content: c });
    expect(view.tickets).toBeGreaterThan(0);
    const r = mustOk(s, { kind: 'elite_win', elite: FIRST, time: 1, fallen: 0 }, ctxAt(NOW));
    const stars = eliteStarsOf(full.def, { time: 1, fallen: 0, heroes: TEAM.map(x => x.heroId) }).filter(Boolean).length;
    const hero = eliteShardHero(full.def, weekOf(NOW))!;
    const meta = r.result.meta!;
    expect(meta).toMatchObject({ stars, best: stars, firstClear: true, hero });
    expect(Number(meta['shards']) % full.def.shards.qty).toBe(0);
    const shards = Number(meta['shards']);
    const expected = mergeReward([...full.def.reward, ...(shards > 0 ? [{ item: `manh_${hero}`, qty: shards }] : []), ...full.def.firstClear]);
    expect(mergeReward(r.result.reward)).toEqual(expected);
    expect(r.result.cost).toEqual([{ item: TICKET, qty: 1 }]);
    expect(qty(r.state, TICKET)).toBe(view.tickets - 1);
    for (const x of expected) if (x.item !== TICKET) expect(qty(r.state, x.item), x.item).toBe(qty(s, x.item) + x.qty);
    expect(r.state.campaign.eliteStars[FIRST]).toBe(stars);
    expectNoNegative(r.state);
  });

  it('mảnh chắc chắn khi chance 1, không rơi khi chance gần 0', () => {
    const sure = withFirstStage({ shards: { qty: 3, chance: 1 } });
    const r = mustOk(ready(), { kind: 'elite_win', elite: FIRST, time: 1, fallen: 0 }, ctxAt(NOW, { content: sure }));
    const hero = eliteShardHero(sure.elite.chapters[0]!.stages[0]!, weekOf(NOW, sure))!;
    expect(r.result.meta!['shards']).toBe(3);
    expect(qty(r.state, `manh_${hero}`)).toBe(qty(fresh, `manh_${hero}`) + 3);
    const never = withFirstStage({ shards: { qty: 3, chance: 1e-9 } });
    const r2 = mustOk(ready(), { kind: 'elite_win', elite: FIRST, time: 1, fallen: 0 }, ctxAt(NOW, { content: never }));
    expect(r2.result.meta!['shards']).toBe(0);
    expect(r2.result.reward.some(x => x.item.startsWith('manh_'))).toBe(false);
  });

  it('sự kiện elite_cleared có trong result.events qua apply', () => {
    const r = mustOk(ready(), { kind: 'elite_win', elite: FIRST, time: 1, fallen: 0 }, ctxAt(NOW));
    const ch = eliteStage(FIRST, d)!.chapter;
    expect(r.result.events).toContainEqual(expect.objectContaining({
      type: 'elite_cleared', n: 1, tags: { elite: FIRST, chapter: ch, stars: r.result.meta!['stars'], sweep: false }
    }));
  });

  it('sao lưu không giảm; thắng lại không có firstClear', () => {
    const full = eliteStage(FIRST, d)!;
    const s = ready({ stars: { [FIRST]: 3 } });
    // Trận tệ nhất: hết giờ, gục cả đội; chỉ còn điều kiện win (và phe nếu đội đủ phe).
    const r = mustOk(s, { kind: 'elite_win', elite: FIRST, time: full.maxTime, fallen: TEAM.length }, ctxAt(NOW));
    expect(Number(r.result.meta!['stars'])).toBeLessThan(3);
    expect(r.result.meta).toMatchObject({ best: 3, firstClear: false });
    expect(r.state.campaign.eliteStars[FIRST]).toBe(3);
    for (const x of full.def.firstClear) {
      const fromReward = full.def.reward.filter(y => y.item === x.item).reduce((a, y) => a + y.qty, 0);
      expect(qty(r.state, x.item) - qty(s, x.item), x.item).toBe(fromReward);
    }
    // Từ 1 sao lên cao hơn thì nâng.
    const low = mustOk(ready({ stars: { [FIRST]: 1 } }), { kind: 'elite_win', elite: FIRST, time: 1, fallen: 0 }, ctxAt(NOW));
    expect(low.state.campaign.eliteStars[FIRST]).toBe(Math.max(1, Number(low.result.meta!['stars'])));
  });

  it('điều kiện phe đọc đội chiến dịch (không đọc đội khác)', () => {
    const faction = [...new Set(gachaHeroes().map(id => c.sim.heroes[id]!.faction))].find(f => gachaHeroes(f).length >= 2)!;
    const content = withFirstStage({ stars: [{ kind: 'win' }, { kind: 'faction', faction, min: 2 }, { kind: 'time', max: 1 }] });
    const inFaction = gachaHeroes(faction).slice(0, 2);
    const others = gachaHeroes().filter(id => c.sim.heroes[id]!.faction !== faction).slice(0, 3);
    const yes = ready({ team: slots([...inFaction, ...others]) });
    const base = ready({ team: slots(others) });
    const no = { ...base, lineups: { ...base.lineups, tower: slots([...inFaction, ...others]), defense: slots([...inFaction, ...others]) } };
    const cmd = { kind: 'elite_win' as const, elite: FIRST, time: 50, fallen: 0 };
    expect(mustOk(yes, cmd, ctxAt(NOW, { content })).result.meta!['stars']).toBe(2);
    expect(mustOk(no, cmd, ctxAt(NOW, { content })).result.meta!['stars']).toBe(1);
  });

  it('sao theo time và fallen: đúng ngưỡng time.max vẫn đạt, quá thì không; gục 1 mất sao noDeaths', () => {
    const content = withFirstStage({ stars: [{ kind: 'win' }, { kind: 'noDeaths' }, { kind: 'time', max: 30 }] });
    const win = (time: number, fallen: number) => mustOk(ready(), { kind: 'elite_win', elite: FIRST, time, fallen }, ctxAt(NOW, { content })).result.meta!['stars'];
    expect(win(30, 0)).toBe(3);
    expect(win(30.5, 0)).toBe(2);
    expect(win(10, 1)).toBe(2);
    expect(win(31, 2)).toBe(1);
  });

  it('cùng state cùng ctx cho cùng kết quả', () => {
    const content = withFirstStage({ shards: { qty: 2, chance: 0.5 } });
    const s = ready();
    const a = run(s, { kind: 'elite_win', elite: FIRST, time: 20, fallen: 1 }, ctxAt(NOW, { seed: 7, content }));
    const b = run(s, { kind: 'elite_win', elite: FIRST, time: 20, fallen: 1 }, ctxAt(NOW, { seed: 7, content }));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('mảnh đúng tướng theo tuần: sang tuần sau đổi tướng', () => {
    const pool = gachaHeroes().slice(0, 3);
    const content = withFirstStage({ heroes: pool, shards: { qty: 2, chance: 1 } });
    const st = content.elite.chapters[0]!.stages[0]!;
    const heroAt = (now: number) => {
      const r = mustOk(ready(), { kind: 'elite_win', elite: FIRST, time: 1, fallen: 0 }, ctxAt(now, { content }));
      const hero = String(r.result.meta!['hero']);
      // Tuần Rương nhân đôi rơi Tinh Anh (mảnh cũng nhân), tuần khác 2 mảnh.
      expect(r.result.reward).toContainEqual({ item: `manh_${hero}`, qty: Math.floor(2 * eventDropMult(now, 'elite', content)) });
      return hero;
    };
    const h1 = heroAt(NOW), h2 = heroAt(NOW + WEEK);
    expect(h1).toBe(eliteShardHero(st, weekOf(NOW, content)));
    expect(h2).toBe(eliteShardHero(st, weekOf(NOW + WEEK, content)));
    expect(weekOf(NOW + WEEK, content)).toBe(weekOf(NOW, content) + 1);
    expect(h2).not.toBe(h1);
    // Cùng tuần (ngày hôm sau, trừ khi qua thứ Hai) giữ tướng.
    expect(eliteShardHero(st, weekOf(NOW, content))).toBe(pool[((weekOf(NOW, content) % 3) + 3) % 3]);
  });

  it('vé không âm: hết vé thì từ chối; sang ngày sau vé phát lại', () => {
    let s = ready();
    const cmd = { kind: 'elite_win' as const, elite: FIRST, time: 1, fallen: 0 };
    const start = eliteView(s, { now: NOW, content: c }).tickets;
    for (let i = 0; i < start; i++) s = mustOk(s, cmd, ctxAt(NOW)).state;
    expect(qty(s, TICKET)).toBe(0);
    expectNoNegative(s);
    expect(mustFail(s, cmd, ctxAt(NOW))).toMatch(/vé/);
    const next = NOW + DAY;
    expect(eliteView(s, { now: next, content: c }).tickets).toBe(c.items[TICKET]!.daily);
    const r = mustOk(s, cmd, ctxAt(next));
    expect(qty(r.state, TICKET)).toBe(c.items[TICKET]!.daily! - 1);
  });

  it('ca thiếu: id lạ, tính năng khóa, chưa qua chương, chưa thắng ải trước, time sai, fallen sai, thiếu vé, đội trống', () => {
    const x = ctxAt(NOW);
    const win = (s: PlayerState, elite: string, time = 1, fallen = 0) => mustFail(s, { kind: 'elite_win', elite, time, fallen }, x);
    expect(win(ready(), '99-10')).toMatch(/Không có/);
    expect(win(ready(), 'abc')).toMatch(/Không có/);
    const locked = { ...ready(), campaign: { ...ready().campaign, cleared: 0 } };
    expect(win(locked, FIRST)).toMatch(/Tinh Anh/);
    // Ải đầu chương 2: đã thắng hết chương 1 nhưng chiến dịch mới qua chương 1.
    const ch2 = IDS.find(id => id.startsWith('2-'))!;
    expect(win(ready({ chapters: 1, stars: before(ch2) }), ch2)).toMatch(/chưa mở/);
    // Ải thứ hai chương 1 khi chưa thắng ải đầu.
    expect(win(ready(), IDS[1]!)).toMatch(/chưa mở/);
    const maxTime = eliteStage(FIRST, d)!.maxTime;
    for (const t of [-1, maxTime + 0.01, Number.NaN, Number.POSITIVE_INFINITY]) expect(win(ready(), FIRST, t)).toMatch(/Thời gian/);
    expect(mustFail(ready(), { kind: 'elite_win', elite: FIRST, time: '5' as unknown as number, fallen: 0 }, x)).toMatch(/Thời gian/);
    for (const f of [-1, 0.5, TEAM.length + 1, Number.NaN]) expect(win(ready(), FIRST, 1, f)).toMatch(/gục/);
    expect(win(noTickets(ready()), FIRST)).toMatch(/vé/);
    expect(win(ready({ team: [] }), FIRST)).toMatch(/trống/);
    // Biên hợp lệ.
    mustOk(ready(), { kind: 'elite_win', elite: FIRST, time: maxTime, fallen: TEAM.length }, x);
    mustOk(ready(), { kind: 'elite_win', elite: FIRST, time: 0, fallen: 0 }, x);
  });

  it('thắng ải đầu mở ải kế trong eliteView', () => {
    const s = ready();
    expect(eliteView(s, { now: NOW, content: c }).next).toBe(FIRST);
    const r = mustOk(s, { kind: 'elite_win', elite: FIRST, time: 1, fallen: 0 }, ctxAt(NOW));
    const v = eliteView(r.state, { now: NOW, content: c });
    expect(v.next).toBe(IDS[1]);
    expect(v.chapters[0]!.stages[1]!.open).toBe(true);
    mustOk(r.state, { kind: 'elite_win', elite: IDS[1]!, time: 1, fallen: 0 }, ctxAt(NOW));
  });
});

describe('elite_sweep', () => {
  it('ải 3 sao: mỗi lượt 1 vé, reward và mảnh như một lần thắng (không firstClear), meta, sự kiện', () => {
    const full = eliteStage(FIRST, d)!;
    const s = ready({ stars: { [FIRST]: 3 } });
    const have = eliteView(s, { now: NOW, content: c }).tickets;
    expect(have).toBeGreaterThanOrEqual(2);
    const r = mustOk(s, { kind: 'elite_sweep', elite: FIRST, count: 2 }, ctxAt(NOW));
    const hero = eliteShardHero(full.def, weekOf(NOW))!;
    const shards = Number(r.result.meta!['shards']);
    expect(r.result.meta).toMatchObject({ count: 2, hero });
    expect(shards % full.def.shards.qty).toBe(0);
    expect(shards).toBeLessThanOrEqual(2 * full.def.shards.qty);
    const twice: Reward = [...full.def.reward, ...full.def.reward, ...(shards > 0 ? [{ item: `manh_${hero}`, qty: shards }] : [])];
    expect(mergeReward(r.result.reward)).toEqual(mergeReward(twice));
    expect(r.result.cost).toEqual([{ item: TICKET, qty: 2 }]);
    expect(qty(r.state, TICKET)).toBe(have - 2);
    expect(r.state.campaign.eliteStars[FIRST]).toBe(3);
    expect(r.result.events).toContainEqual(expect.objectContaining({ type: 'elite_cleared', n: 2, tags: expect.objectContaining({ elite: FIRST, sweep: true, stars: 3 }) }));
    expectNoNegative(r.state);
  });

  it('mỗi lượt tung mảnh riêng: chance 0,5 cho tổng mảnh là bội của qty, tất định theo seed', () => {
    const content = withFirstStage({ shards: { qty: 2, chance: 0.5 } });
    const s = ready({ stars: { [FIRST]: 3 } });
    const a = mustOk(s, { kind: 'elite_sweep', elite: FIRST, count: 3 }, ctxAt(NOW, { seed: 3, content }));
    const b = mustOk(s, { kind: 'elite_sweep', elite: FIRST, count: 3 }, ctxAt(NOW, { seed: 3, content }));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(Number(a.result.meta!['shards']) % 2).toBe(0);
  });

  it('ca thiếu: chưa 3 sao, count sai, thiếu vé, id lạ, tính năng khóa', () => {
    const x = ctxAt(NOW);
    const sweep = (s: PlayerState, count: number, elite = FIRST) => mustFail(s, { kind: 'elite_sweep', elite, count }, x);
    expect(sweep(ready({ stars: { [FIRST]: 2 } }), 1)).toMatch(/3 sao/);
    expect(sweep(ready(), 1)).toMatch(/3 sao/);
    const three = ready({ stars: { [FIRST]: 3 } });
    for (const n of [0, -1, 1.5, Number.NaN]) expect(sweep(three, n)).toMatch(/nguyên dương/);
    const have = eliteView(three, { now: NOW, content: c }).tickets;
    expect(sweep(three, have + 1)).toMatch(/vé/);
    expect(sweep(noTickets(three), 1)).toMatch(/vé/);
    expect(sweep(three, 1, '0-0')).toMatch(/Không có/);
    expect(sweep({ ...three, campaign: { ...three.campaign, cleared: 0 } }, 1)).toMatch(/Tinh Anh/);
    // Dùng đúng hết vé thì được, vé về 0.
    const all = mustOk(three, { kind: 'elite_sweep', elite: FIRST, count: have }, x);
    expect(qty(all.state, TICKET)).toBe(0);
  });
});

describe('claim_elite_chest', () => {
  const ch = d.chapters[0]!;

  it('đủ sao thì nhận một lần, ghi khóa "<chương>:<chỉ số>"; lần hai từ chối', () => {
    // Đã phát vé hôm nay để apply không cộng vé ngày lẫn vào thưởng rương.
    const base = ready({ stars: allStars(ch.chapter) });
    const s: PlayerState = { ...base, tickets: { ...base.tickets, [TICKET]: dayKey(NOW, c.economy.daily) } };
    for (let i = 0; i < ch.chests.length; i++) {
      const r = mustOk(s, { kind: 'claim_elite_chest', chapter: ch.chapter, index: i }, ctxAt(NOW));
      expect(mergeReward(r.result.reward)).toEqual(mergeReward(ch.chests[i]!.reward));
      expect(r.state.campaign.eliteChests).toEqual([`${ch.chapter}:${i}`]);
      for (const x of mergeReward(ch.chests[i]!.reward)) expect(qty(r.state, x.item), x.item).toBe(qty(s, x.item) + x.qty);
      expect(r.result.events).toContainEqual(expect.objectContaining({ type: 'chest_opened', tags: expect.objectContaining({ chest: 'elite' }) }));
      expect(mustFail(r.state, { kind: 'claim_elite_chest', chapter: ch.chapter, index: i }, ctxAt(NOW))).toMatch(/đã nhận/);
      const v = eliteView(r.state, { now: NOW, content: c }).chapters[0]!.chests[i]!;
      expect(v).toMatchObject({ claimed: true, ready: false });
    }
  });

  it('thiếu sao thì từ chối; vừa đủ mốc thì được', () => {
    const chest = ch.chests[ch.chests.length - 1]!;
    const ids = ch.stages.map(st => `${ch.chapter}-${st.at}`);
    // Dồn sao vào các ải sao cho tổng là chest.stars - 1.
    const spread = (total: number) => Object.fromEntries(ids.map((id, i) => [id, Math.max(0, Math.min(3, total - 3 * i))]).filter(([, n]) => Number(n) > 0));
    const last = ch.chests.length - 1;
    expect(mustFail(ready({ stars: spread(chest.stars - 1) }), { kind: 'claim_elite_chest', chapter: ch.chapter, index: last }, ctxAt(NOW))).toMatch(/đủ sao/);
    mustOk(ready({ stars: spread(chest.stars) }), { kind: 'claim_elite_chest', chapter: ch.chapter, index: last }, ctxAt(NOW));
  });

  it('chương lạ, chỉ số lạ', () => {
    const s = ready({ stars: allStars(ch.chapter) });
    expect(mustFail(s, { kind: 'claim_elite_chest', chapter: 999, index: 0 }, ctxAt(NOW))).toMatch(/Không có/);
    for (const i of [-1, ch.chests.length, 0.5]) expect(mustFail(s, { kind: 'claim_elite_chest', chapter: ch.chapter, index: i }, ctxAt(NOW))).toMatch(/Chỉ số/);
  });
});

describe('dev_set_elite', () => {
  const id = IDS[4] ?? IDS[IDS.length - 1]!;

  it('không bật dev thì từ chối', () => {
    expect(mustFail(ready(), { kind: 'dev_set_elite', elite: id, stars: 3 }, ctxAt(NOW))).toMatch(/dev/);
  });

  it('đặt sao, mọi ải đứng trước chưa thắng thành 1 sao (ải đã có sao giữ nguyên); 0 là xóa', () => {
    const x = ctxAt(NOW, { dev: true });
    const s = ready({ stars: { [FIRST]: 3 } });
    const r = mustOk(s, { kind: 'dev_set_elite', elite: id, stars: 2 }, x);
    const want = { ...before(id), [FIRST]: 3, [id]: 2 };
    expect(r.state.campaign.eliteStars).toEqual(want);
    const cleared = mustOk(r.state, { kind: 'dev_set_elite', elite: id, stars: 0 }, x);
    expect(id in cleared.state.campaign.eliteStars).toBe(false);
    expect(cleared.state.campaign.eliteStars[FIRST]).toBe(3);
    for (const n of [4, -1, 1.5]) expect(mustFail(s, { kind: 'dev_set_elite', elite: id, stars: n }, x)).toMatch(/Sao/);
    expect(mustFail(s, { kind: 'dev_set_elite', elite: 'x', stars: 1 }, x)).toMatch(/Không có/);
  });
});

describe('itemSources: nguồn Tinh Anh cho mảnh tướng', () => {
  const st = d.chapters[0]!.stages[0]!;

  it('ải đang rơi tướng tuần này đứng sau chiêu mộ, có id ải, mở theo eliteLock; ải tuần khác xếp cuối', () => {
    const hero = eliteShardHero(st, weekOf(NOW))!;
    const s = ready();
    const src = itemSources(`manh_${hero}`, s, c, NOW);
    const elite = src.filter(x => x.kind === 'elite');
    const here = elite.find(x => x.id === FIRST)!;
    expect(here).toMatchObject({ kind: 'elite', id: FIRST, feature: d.feature, unlocked: true, thisWeek: true });
    // Mọi ải có tướng này trong heroes đều là nguồn; mở hay không theo eliteLock.
    const want = IDS.filter(id => eliteStage(id, d)!.def.heroes.includes(hero));
    expect(elite.map(x => x.id).sort()).toEqual([...want].sort());
    for (const e of elite) {
      const def = eliteStage(e.id, d)!.def;
      expect(e.thisWeek, e.id).toBe(eliteShardHero(def, weekOf(NOW)) === hero);
    }
    const open = src.filter(x => x.unlocked);
    expect(open.findIndex(x => x.kind === 'summon')).toBeLessThan(open.findIndex(x => x.id === FIRST && x.kind === 'elite'));
    // Nguồn đã mở đứng trước nguồn chưa mở.
    const firstLocked = src.findIndex(x => !x.unlocked);
    if (firstLocked >= 0) expect(src.slice(firstLocked).every(x => !x.unlocked)).toBe(true);
    // Tuần sau tướng đổi thì ải đó không còn thisWeek, xếp sau các nguồn đã mở khác.
    const pool = st.heroes;
    if (pool.length > 1) {
      const later = itemSources(`manh_${hero}`, s, c, NOW + WEEK).find(x => x.kind === 'elite' && x.id === FIRST)!;
      expect(later.thisWeek).toBe(eliteShardHero(st, weekOf(NOW + WEEK)) === hero);
    }
  });

  it('ải khóa thì unlocked false; không truyền now vẫn có nguồn elite ở cuối, không có thisWeek', () => {
    const hero = eliteShardHero(st, weekOf(NOW))!;
    const locked = itemSources(`manh_${hero}`, { ...fresh, campaign: { ...fresh.campaign, cleared: 0 } }, c, NOW).find(x => x.kind === 'elite' && x.id === FIRST)!;
    expect(locked.unlocked).toBe(false);
    const plain = itemSources(`manh_${hero}`, ready(), c);
    const e = plain.find(x => x.kind === 'elite' && x.id === FIRST)!;
    expect(e.thisWeek).toBeUndefined();
    expect(plain[0]!.kind).toBe('summon');
    expect(itemSources('vang', ready(), c, NOW).some(x => x.kind === 'elite')).toBe(false);
  });
});

// Mùa 2 con-lai: Tinh Anh chương 11 đến 15 mở theo ngày chương (release.json), kể cả khi state đã qua chương (admin dời
// ngày mở về sau, hay save dev).
describe('Tinh Anh chương Mùa 2 mở theo ngày chương', () => {
  const at = (iso: string) => Date.parse(`${iso}+07:00`);
  const s = ready({ chapters: 15, stars: before('11-10') });

  it('trước ngày mở: khóa với ngày mở, elite_win từ chối; tới ngày mở thì đánh được', () => {
    const early = at('2026-12-20T12:00:00');
    const v = eliteView(s, { now: early, content: c });
    const ch11 = v.chapters.find(x => x.chapter === 11)!;
    expect(ch11.open).toBe(false);
    expect(ch11.lock).toBe('Chương 11 mở ngày 28/12/2026');
    expect(ch11.stages[0]!.lock).toBe('Chương 11 mở ngày 28/12/2026');
    expect(v.chapters.find(x => x.chapter === 10)!.open).toBe(true);
    expect(mustFail(s, { kind: 'elite_win', elite: '11-10', time: 30, fallen: 0 }, ctxAt(early))).toMatch(/Chương 11 mở ngày 28\/12\/2026/);

    const open = at('2026-12-28T06:00:00');
    expect(eliteView(s, { now: open, content: c }).chapters.find(x => x.chapter === 11)!.stages[0]!.open).toBe(true);
    const r = mustOk(s, { kind: 'elite_win', elite: '11-10', time: 30, fallen: 0 }, ctxAt(open));
    expect(r.state.campaign.eliteStars['11-10']).toBe(3);
    // Chương 15 còn khóa tới.
    expect(eliteView(s, { now: open, content: c }).chapters.find(x => x.chapter === 15)!.lock).toBe('Chương 15 mở ngày 18/01/2027');
  });
});
