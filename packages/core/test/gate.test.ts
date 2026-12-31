// Giữ Cổng Thiên Thư: gate_start, gateView, gate_submit (kiểm hợp lệ, điểm, kỷ lục, bậc thưởng, đóng lượt),
// dev_set_gate, nguồn "Đi lấy" gate. Số liệu đọc từ ctx.content.gate, không chép số của gate.json; không so chữ tạm của
// text/gate.vi.json.
import { describe, expect, it } from 'vitest';
import { gateBattle, gateBlueprintTier, gateHpOf, gateRewardOf, gateScore, gateTierReward, gateWaveAt, mergeReward } from '@nxt/data';
import type { GateDifficultyDef } from '@nxt/data';
import { gateView, itemSources, lineupOf, withLineup } from '../src';
import type { Command, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const dev = setup({ dev: true }).ctx;
const d = ctx.content.gate;
const NORMAL = d.difficulties[0]!;
const HARD = d.difficulties[1]!;
const TICKET = d.ticket;
const COUNT = d.waves.count;
const MAX_T = gateBattle(NORMAL.id, 1, 0, d)!.maxTime;

/** State đã qua tới ải cleared (đủ mở Giữ Cổng và độ khó đầu). */
const at = (cleared: number, s: PlayerState = fresh): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });

/** State có lượt đang mở ở độ khó diff (thêm vé cho đủ đánh nhiều lượt). */
const started = (diff: GateDifficultyDef = NORMAL, s: PlayerState = at(diff.unlockStage)): PlayerState =>
  mustOk(withItems(s, { [TICKET]: 5 }), { kind: 'gate_start', difficulty: diff.id }, ctx).state;

type Submit = Extract<Command, { kind: 'gate_submit' }>;
const submit = (o: Partial<Submit> = {}): Submit => ({ kind: 'gate_submit', difficulty: NORMAL.id, waves: 0, gateHp: 0, time: 1, win: false, ...o });
/** Thua ở sóng 7: dọn 6 sóng, Cổng vỡ lúc sóng 7 đã tới. */
const LOSE7 = submit({ waves: 6, gateHp: 0, time: gateWaveAt(7, d) + 4, win: false });
/** Thắng trọn: dọn đủ sóng, Cổng còn nguyên, xong ngay sau sóng cuối. */
const WIN = submit({ waves: COUNT, gateHp: NORMAL.gateHp, time: gateWaveAt(COUNT, d) + 1, win: true });

const scoreOf = (diff: GateDifficultyDef, c: Submit) =>
  gateScore(diff, { waves: c.waves, gateHp: c.gateHp, gateMaxHp: diff.gateHp, time: c.time, maxTime: MAX_T, win: c.win }, d);

describe('gate_start', () => {
  it('khóa khi tính năng chưa mở, độ khó chưa mở hoặc không có', () => {
    expect(mustFail(at(0), { kind: 'gate_start', difficulty: NORMAL.id }, ctx)).toMatch(/Mở ở ải/);
    expect(mustFail(at(NORMAL.unlockStage), { kind: 'gate_start', difficulty: HARD.id }, ctx)).toMatch(/Mở ở ải/);
    expect(mustFail(at(NORMAL.unlockStage), { kind: 'gate_start', difficulty: 'khong_co' }, ctx)).toMatch(/Không có độ khó/);
  });

  it('phát vé ngày rồi trừ 1 vé, mở lượt với ải gốc, tuần, seed; hết vé thì từ chối', () => {
    const s0 = at(NORMAL.unlockStage);
    const r = mustOk(s0, { kind: 'gate_start', difficulty: NORMAL.id }, ctx);
    const daily = ctx.content.items[TICKET]!.daily!;
    expect(r.state.items[TICKET]).toBe(daily - 1);
    expect(r.result.cost).toEqual([{ item: TICKET, qty: 1 }]);
    expect(r.state.gate.run).toMatchObject({ difficulty: NORMAL.id, stage: NORMAL.unlockStage, at: NOW });
    expect(r.result.meta?.['seed']).toBe(r.state.gate.run!.seed);
    expectNoNegative(r.state);
    let s = r.state;
    for (let i = 1; i < daily; i++) s = mustOk(s, { kind: 'gate_start', difficulty: NORMAL.id }, ctx).state;
    expect(s.items[TICKET] ?? 0).toBe(0);
    expect(mustFail(s, { kind: 'gate_start', difficulty: NORMAL.id }, ctx)).toMatch(/Không đủ vé/i);
  });

  it('đội Cổng rỗng thì dùng đội chiến dịch; cả hai rỗng thì từ chối', () => {
    const s0 = at(NORMAL.unlockStage);
    expect(lineupOf(s0, 'gate')).toEqual([]);
    expect(gateView(s0, { now: NOW, content: ctx.content }).lineupKey).toBe('campaign');
    const empty = withLineup(s0, 'campaign', []);
    expect(mustFail(empty, { kind: 'gate_start', difficulty: NORMAL.id }, ctx)).toMatch(/Đội giữ cổng trống/);
    const own = withLineup(empty, 'gate', [{ heroId: Object.keys(s0.heroes)[0]!, cell: 1 }]);
    expect(gateView(own, { now: NOW, content: ctx.content }).lineupKey).toBe('gate');
    mustOk(own, { kind: 'gate_start', difficulty: NORMAL.id }, ctx);
  });

  it('mở lượt mới thì bỏ lượt cũ chưa nộp: chỉ nộp được một lần', () => {
    const s = mustOk(started(), { kind: 'gate_start', difficulty: NORMAL.id }, ctx).state;
    const r = mustOk(s, LOSE7, ctx);
    expect(r.state.gate.runs).toBe(1);
    expect(mustFail(r.state, LOSE7, ctx)).toMatch(/Không có lượt/);
  });
});

describe('gate_submit', () => {
  it('thua ở sóng 7 vẫn có điểm của 6 sóng đã dọn và thưởng đúng bậc, đóng lượt, ghi kỷ lục và sự kiện', () => {
    const s0 = started();
    const r = mustOk(s0, LOSE7, ctx);
    const score = scoreOf(NORMAL, LOSE7);
    expect(score).toBeGreaterThan(0);
    const tier = gateRewardOf(NORMAL, score);
    const reward = mergeReward(tier.reward);
    expect(r.result.reward).toEqual(reward);
    expect(r.result.cost).toEqual([]);
    for (const x of reward) {
      expect(x.qty).toBeGreaterThan(0);
      expect((r.state.items[x.item] ?? 0) - (s0.items[x.item] ?? 0), x.item).toBe(x.qty);
    }
    expect(r.result.meta).toEqual({ score, best: score, record: true, waves: 6, tier: NORMAL.rewards.indexOf(tier) });
    expect(r.state.gate).toMatchObject({ bestScore: { [NORMAL.id]: score }, bestWaves: { [NORMAL.id]: 6 }, runs: 1, run: null });
    expect(r.result.events).toContainEqual({ type: 'gate_fought', n: 1, tags: { difficulty: NORMAL.id, score, waves: 6, win: false } });
    expectNoNegative(r.state);
  });

  it('Cổng vỡ ngay sóng đầu: điểm 0 vẫn nhận bậc đầu, có khóa kỷ lục nhưng không tính là kỷ lục mới', () => {
    const c = submit({ waves: 0, gateHp: 0, time: gateWaveAt(1, d) + 1, win: false });
    expect(scoreOf(NORMAL, c)).toBe(0);
    const r = mustOk(started(), c, ctx);
    expect(r.result.reward).toEqual(mergeReward(NORMAL.rewards[0]!.reward));
    expect(r.result.meta).toMatchObject({ score: 0, best: 0, record: false, tier: 0 });
    expect(r.state.gate.bestScore[NORMAL.id]).toBe(0);
    expect(r.state.gate.run).toBeNull();
  });

  it('thắng cộng điểm thắng và giây dư; kỷ lục mới nâng best, lượt kém hơn giữ nguyên kỷ lục và sóng xa nhất', () => {
    const lose = mustOk(started(), LOSE7, ctx).state;
    const s1 = mustOk(lose, { kind: 'gate_start', difficulty: NORMAL.id }, ctx).state;
    const win = mustOk(s1, WIN, ctx);
    const top = scoreOf(NORMAL, WIN);
    expect(top).toBeGreaterThan(scoreOf(NORMAL, LOSE7));
    expect(win.result.meta).toMatchObject({ score: top, best: top, record: true, waves: COUNT });
    expect(win.result.reward).toEqual(mergeReward(gateRewardOf(NORMAL, top).reward));
    expect(win.result.events).toContainEqual(expect.objectContaining({ type: 'gate_fought', tags: expect.objectContaining({ win: true }) }));
    const s2 = mustOk(win.state, { kind: 'gate_start', difficulty: NORMAL.id }, ctx).state;
    const again = mustOk(s2, LOSE7, ctx);
    expect(again.result.meta).toMatchObject({ score: scoreOf(NORMAL, LOSE7), best: top, record: false });
    expect(again.state.gate.bestScore[NORMAL.id]).toBe(top);
    expect(again.state.gate.bestWaves[NORMAL.id]).toBe(COUNT);
    expect(again.state.gate.runs).toBe(3);
  });

  it('điểm theo hệ số của độ khó lượt đang mở; kỷ lục tách theo độ khó', () => {
    const s0 = started(HARD);
    const c = { ...LOSE7, difficulty: HARD.id };
    const r = mustOk(s0, c, ctx);
    expect(r.result.meta?.['score']).toBe(scoreOf(HARD, c));
    expect(r.state.gate.bestScore).toEqual({ [HARD.id]: scoreOf(HARD, c) });
  });

  it('máu Cổng và Bản Vẽ theo ải gốc của lượt: ải cao thì Cổng dày hơn, Bản Vẽ bậc trang bị đang mở', () => {
    const stage = 270;
    const hp = gateHpOf(NORMAL, stage, d);
    expect(hp).toBeGreaterThan(NORMAL.gateHp);
    expect(gateBattle(NORMAL.id, stage, 0, d)!.gate.hp).toBe(hp);
    const s0 = started(NORMAL, at(stage));
    expect(s0.gate.run?.stage).toBe(stage);
    // Máu Cổng còn hơn gateHp gốc vẫn hợp lệ (tới máu Cổng của lượt), quá máu của lượt thì từ chối.
    expect(mustFail(s0, { ...WIN, gateHp: hp + 1 }, ctx)).toMatch(/Máu Cổng/);
    const full = { ...WIN, gateHp: hp };
    const r = mustOk(s0, full, ctx);
    const score = gateScore(NORMAL, { waves: COUNT, gateHp: hp, gateMaxHp: hp, time: full.time, maxTime: MAX_T, win: true }, d);
    expect(r.result.meta?.['score']).toBe(score);
    const tier = gateRewardOf(NORMAL, score);
    expect(r.result.reward).toEqual(mergeReward(gateTierReward(tier, stage)));
    const bp = r.result.reward.find(x => x.item.startsWith('ban_ve_t'));
    expect(bp?.item).toBe(`ban_ve_t${gateBlueprintTier(stage)}`);
    expect(gateBlueprintTier(stage)).toBeGreaterThan(Number(/\d+$/.exec(tier.reward.find(x => x.item.startsWith('ban_ve_t'))!.item)![0]));
  });

  it('từ chối khi không có lượt, lượt lệch độ khó, độ khó không có hoặc chưa mở', () => {
    expect(mustFail(at(NORMAL.unlockStage), LOSE7, ctx)).toMatch(/Không có lượt/);
    mustFail(at(NORMAL.unlockStage), { ...LOSE7, difficulty: HARD.id }, ctx);
    mustFail(started(), { ...LOSE7, difficulty: HARD.id }, ctx);
    mustFail(started(), { ...LOSE7, difficulty: 'khong_co' }, ctx);
    mustFail(started(HARD), LOSE7, ctx);
  });

  it('từ chối số ngoài khoảng hoặc không khớp nhau, lượt vẫn mở', () => {
    const s0 = started();
    const bad: Partial<Submit>[] = [
      { waves: -1 }, { waves: COUNT + 1 }, { waves: 2.5 }, { waves: NaN },
      { gateHp: -1 }, { gateHp: NORMAL.gateHp + 1 }, { gateHp: NaN }, { gateHp: Infinity },
      { time: -1 }, { time: MAX_T + 1 }, { time: NaN },
      // Sóng 3 chưa tới thì chưa dọn được.
      { waves: 3, time: gateWaveAt(3, d) - 1 },
      // Thắng mà thiếu sóng hoặc Cổng đã vỡ.
      { waves: COUNT - 1, gateHp: 100, time: MAX_T, win: true },
      { waves: COUNT, gateHp: 0, time: MAX_T, win: true },
      { win: 'yes' as unknown as boolean }
    ];
    for (const o of bad) mustFail(s0, { ...LOSE7, ...o }, ctx);
    // Biên: đủ sóng, Cổng nguyên, đúng hạn giờ vẫn nhận; thua dù dọn đủ sóng (tướng ta gục cùng lúc) vẫn nhận.
    mustOk(s0, { ...WIN, time: MAX_T }, ctx);
    mustOk(s0, { ...WIN, win: false }, ctx);
  });

  it('nộp không cần vé: hết vé sau gate_start vẫn nộp được, lượt sau thiếu vé thì từ chối', () => {
    const s0 = withItems(started(), { [TICKET]: 0 });
    const r = mustOk(s0, LOSE7, ctx);
    expect(r.state.items[TICKET] ?? 0).toBe(0);
    expect(mustFail(r.state, { kind: 'gate_start', difficulty: NORMAL.id }, ctx)).toMatch(/Không đủ vé/i);
    expectNoNegative(r.state);
  });
});

describe('dev_set_gate', () => {
  it('chỉ chạy ở bản dev, đặt và xóa kỷ lục, sóng, đóng lượt', () => {
    const s0 = started();
    const cmd = { kind: 'dev_set_gate', difficulty: NORMAL.id, best: 1234, waves: 5 } as const;
    mustFail(s0, cmd, ctx);
    const r = mustOk(s0, cmd, dev);
    expect(r.state.gate).toMatchObject({ bestScore: { [NORMAL.id]: 1234 }, bestWaves: { [NORMAL.id]: 5 } });
    expect(r.state.gate.run).not.toBeNull();
    const cleared = mustOk(r.state, { kind: 'dev_set_gate', difficulty: NORMAL.id, best: 0, waves: 0, clearRun: true }, dev).state;
    expect(cleared.gate.bestScore).toEqual({});
    expect(cleared.gate.bestWaves).toEqual({});
    expect(cleared.gate.run).toBeNull();
    // Độ khó chưa mở vẫn đặt được (dev).
    mustOk(s0, { kind: 'dev_set_gate', difficulty: HARD.id, best: 10 }, dev);
  });

  it('từ chối độ khó không có, kỷ lục âm hoặc lẻ, sóng ngoài khoảng', () => {
    const s0 = at(NORMAL.unlockStage);
    mustFail(s0, { kind: 'dev_set_gate', difficulty: 'khong_co', best: 1 }, dev);
    mustFail(s0, { kind: 'dev_set_gate', difficulty: NORMAL.id, best: -1 }, dev);
    mustFail(s0, { kind: 'dev_set_gate', difficulty: NORMAL.id, best: 1.5 }, dev);
    mustFail(s0, { kind: 'dev_set_gate', difficulty: NORMAL.id, waves: COUNT + 1 }, dev);
    mustFail(s0, { kind: 'dev_set_gate', difficulty: NORMAL.id, waves: -1 }, dev);
  });
});

describe('gateView', () => {
  it('vé đã gồm phần phát mỗi ngày, độ khó mở theo ải, trận xem trước có đủ sóng', () => {
    const v = gateView(at(NORMAL.unlockStage), { now: NOW, content: ctx.content });
    expect(v.unlocked).toBe(true);
    expect(v.tickets).toBe(ctx.content.items[TICKET]!.daily);
    const n = v.difficulties.find(x => x.id === NORMAL.id)!;
    expect(n.open && n.canFight).toBe(true);
    expect(n.battle?.waves).toHaveLength(d.waves.count);
    expect(n.battle?.maxTime).toBe(MAX_T);
    const h = v.difficulties.find(x => x.id === HARD.id)!;
    expect(h.open).toBe(false);
    expect(h.battle).toBeNull();
  });

  it('kỷ lục sau lượt nộp hiện ở độ khó đó, lượt đã đóng', () => {
    const s = mustOk(started(), LOSE7, ctx).state;
    const v = gateView(s, { now: NOW, content: ctx.content });
    expect(v.run).toBeNull();
    expect(v.difficulties.find(x => x.id === NORMAL.id)).toMatchObject({ best: scoreOf(NORMAL, LOSE7), bestWaves: 6 });
  });
});

describe('itemSources gate (nút Đi lấy)', () => {
  const c = ctx.content;
  it('Gạch Cổng và vé Thủ Thành trỏ tới Giữ Cổng trước tiên khi đã mở; chưa mở thì nguồn khóa', () => {
    for (const item of [d.currency, TICKET]) {
      expect(itemSources(item, at(NORMAL.unlockStage), c)[0], item).toMatchObject({ kind: 'gate', id: 'gate', unlocked: true });
      expect(itemSources(item, at(0), c).find(s => s.kind === 'gate')?.unlocked, item).toBe(false);
    }
  });

  it('mọi vật phẩm trong bậc thưởng (Bản Vẽ, vàng, kim cương) đều có nguồn gate', () => {
    for (const x of d.difficulties) for (const t of x.rewards) for (const r of t.reward) {
      expect(itemSources(r.item, fresh, c).some(s => s.kind === 'gate'), `${x.id} ${r.item}`).toBe(true);
    }
    expect(itemSources('vip_exp', fresh, c).some(s => s.kind === 'gate')).toBe(false);
  });
});
