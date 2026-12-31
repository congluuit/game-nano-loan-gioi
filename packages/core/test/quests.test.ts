// Nhiệm vụ ngày, Hoạt Động ngày và tuần, thành tựu, Việc Công Ty: bộ đếm trackEvents và các lệnh nhận.
import { describe, expect, it } from 'vitest';
import { makeCtx, questBoard } from '../src';
import type { Ctx, PlayerState } from '../src';
import type { GameEvent } from '../src';
import { trackEvents } from '../src/reducers/quests';
import { mustFail, mustOk, setup } from './helpers';

// Thứ Hai 10:00 giờ Việt Nam. Ngày game đổi lúc 05:00 giờ Việt Nam (22:00 UTC hôm trước).
const MON = Date.UTC(2026, 10, 2, 3, 0, 0);
const HOUR = 3_600_000;
const at = (now: number, dev = false): Ctx => makeCtx(now, 42, dev);

function start(cleared = 3, dev = false) {
  const { state } = setup({ now: MON });
  return { state: withCleared(state, cleared), ctx: at(MON, dev) };
}

function withCleared(state: PlayerState, cleared: number): PlayerState {
  return { ...state, campaign: { ...state.campaign, cleared } };
}

function withQuests(state: PlayerState, patch: Partial<PlayerState['quests']>): PlayerState {
  return { ...state, quests: { ...state.quests, ...patch } };
}

const win = (lost = 0, damage = 5000) => ({ kind: 'battle_end' as const, mode: 'campaign' as const, win: true, lost, damage });

function battles(state: PlayerState, ctx: Ctx, n: number, cmd = win()) {
  let s = state;
  for (let i = 0; i < n; i++) s = mustOk(s, cmd, ctx).state;
  return s;
}

describe('nhiệm vụ ngày', () => {
  it('thắng 3 trận hoàn thành d_battle, nhận một lần, lần hai từ chối', () => {
    const { state, ctx } = start();
    const s3 = battles(state, ctx, 3);
    expect(s3.quests.daily['d_battle']).toBe(3);
    const view = questBoard(s3, ctx).daily.find(d => d.def.id === 'd_battle')!;
    expect(view.done).toBe(true);
    expect(questBoard(s3, ctx).claimable.daily).toBe(1);

    expect(mustFail(battles(state, ctx, 2), { kind: 'claim_quest', id: 'd_battle' }, ctx)).toContain('2/3');
    const r = mustOk(s3, { kind: 'claim_quest', id: 'd_battle' }, ctx);
    expect(r.state.quests.activity).toBe(15);
    expect(r.state.quests.weeklyActivity).toBe(15);
    expect(r.state.quests.dailyClaimed).toEqual(['d_battle']);
    expect(r.result.events).toEqual([{ type: 'quest_claimed', n: 1, tags: { id: 'd_battle' } }, { type: 'activity_gained', n: 15, tags: { id: 'd_battle' } }]);
    expect(mustFail(r.state, { kind: 'claim_quest', id: 'd_battle' }, ctx)).toContain('đã nhận');
  });

  it('trận thua vẫn đếm d_battle, tiến độ chặn ở mục tiêu', () => {
    const { state, ctx } = start();
    const s = battles(state, ctx, 5, { kind: 'battle_end', mode: 'campaign', win: false, lost: 5, damage: 100 });
    expect(s.quests.daily['d_battle']).toBe(3);
  });

  it('nhiệm vụ có tính năng chưa mở không đếm và không nhận được', () => {
    // Ải 3: Nhiệm vụ đã mở; Kho trang bị và Chiêu Mộ cùng mở ở ải 10 (luồng người mới) nên cả hai chưa đếm.
    const { state, ctx } = start(3);
    const s = trackEvents(state, [{ type: 'equip_enhanced', n: 1 }, { type: 'gacha_pulled', n: 1 }], ctx);
    expect(s.quests.daily['d_enhance']).toBeUndefined();
    expect(s.quests.daily['d_gacha']).toBeUndefined();
    const t = trackEvents({ ...state, campaign: { ...state.campaign, cleared: 10 } }, [{ type: 'gacha_pulled', n: 1 }], ctx);
    expect(t.quests.daily['d_gacha']).toBe(1);
    expect(questBoard(s, ctx).daily.find(d => d.def.id === 'd_enhance')!.locked).toBe(true);
    expect(mustFail(s, { kind: 'claim_quest', id: 'd_enhance' }, ctx)).toContain('chưa mở');
  });

  it('chưa mở Nhiệm vụ thì không nhận được gì', () => {
    const { state, ctx } = start(0);
    const s = battles(state, ctx, 3);
    expect(s.quests.daily['d_battle']).toBe(3);
    expect(mustFail(s, { kind: 'claim_quest', id: 'd_battle' }, ctx)).toContain('Nhiệm vụ chưa mở');
  });

  it('sang ngày (qua 05:00 giờ Việt Nam) reset nhánh ngày, giữ điểm tuần', () => {
    const { state, ctx } = start();
    const claimed = mustOk(battles(state, ctx, 3), { kind: 'claim_quest', id: 'd_battle' }, ctx).state;
    const day1 = claimed.quests.day;

    // 04:59 sáng thứ Ba vẫn là ngày thứ Hai.
    const before5 = at(Date.UTC(2026, 10, 2, 21, 59, 0));
    const still = mustOk(claimed, win(), before5).state;
    expect(still.quests.day).toBe(day1);
    expect(still.quests.dailyClaimed).toEqual(['d_battle']);

    const tue = at(Date.UTC(2026, 10, 2, 22, 0, 0));
    const board = questBoard(claimed, tue);
    expect(board.activity).toBe(0);
    expect(board.weeklyActivity).toBe(15);
    expect(board.daily.find(d => d.def.id === 'd_battle')!.progress).toBe(0);

    const next = mustOk(claimed, win(), tue).state;
    expect(next.quests.day).not.toBe(day1);
    expect(next.quests.daily).toEqual({ d_battle: 1 });
    expect(next.quests.dailyClaimed).toEqual([]);
    expect(next.quests.activity).toBe(0);
    expect(next.quests.weeklyActivity).toBe(15);
    expect(next.quests.week).toBe(claimed.quests.week);
    // Nhận lại được ở ngày mới.
    const again = mustOk(battles(next, tue, 2), { kind: 'claim_quest', id: 'd_battle' }, tue).state;
    expect(again.quests.activity).toBe(15);
    expect(again.quests.weeklyActivity).toBe(30);
  });

  it('sang tuần reset điểm và mốc tuần', () => {
    const { state, ctx } = start();
    const claimed = mustOk(battles(state, ctx, 3), { kind: 'claim_quest', id: 'd_battle' }, ctx).state;
    const nextWeek = at(MON + 7 * 24 * HOUR);
    expect(questBoard(claimed, nextWeek).weeklyActivity).toBe(0);
    const s = mustOk(claimed, win(), nextWeek).state;
    expect(s.quests.week).not.toBe(claimed.quests.week);
    expect(s.quests.weeklyActivity).toBe(0);
    expect(s.quests.weeklyClaimed).toEqual([]);
    // Chủ Nhật cuối tuần vẫn cùng tuần.
    const sunday = at(MON + 6 * 24 * HOUR);
    expect(questBoard(claimed, sunday).weeklyActivity).toBe(15);
  });

  it('Hoạt Động ngày chặn ở trần, tuần cộng đúng phần ngày được cộng', () => {
    const { state, ctx: base } = start(10, true);
    const q = base.content.quests;
    const ctx: Ctx = { ...base, content: { ...base.content, quests: { ...q, activity: { ...q.activity, max: 30 } } } };
    let s = state;
    for (const id of ['d_battle', 'd_stage', 'd_idle']) s = mustOk(s, { kind: 'dev_quest', id, value: 99 }, ctx).state;
    s = mustOk(s, { kind: 'claim_quest', id: 'd_battle' }, ctx).state;
    s = mustOk(s, { kind: 'claim_quest', id: 'd_stage' }, ctx).state;
    const r = mustOk(s, { kind: 'claim_quest', id: 'd_idle' }, ctx);
    expect(r.state.quests.activity).toBe(30);
    expect(r.state.quests.weeklyActivity).toBe(30);
    expect(r.result.meta?.['points']).toBe(0);
  });
});

describe('mốc Hoạt Động', () => {
  function fullDay(ctx: Ctx) {
    // Ải 15: mọi nhiệm vụ ngày đều mở (d_dungeon cần Kho Bạc).
    let s = start(15, true).state;
    for (const d of ctx.content.quests.daily) s = mustOk(s, { kind: 'dev_quest', id: d.id, value: d.target }, ctx).state;
    for (const d of ctx.content.quests.daily) s = mustOk(s, { kind: 'claim_quest', id: d.id }, ctx).state;
    return s;
  }

  it('đủ 100 điểm nhận đủ 5 mốc ngày, mỗi mốc một lần, thưởng cộng đúng', () => {
    const ctx = at(MON, true);
    const s = fullDay(ctx);
    expect(s.quests.activity).toBe(100);
    expect(questBoard(s, ctx).claimable.activity).toBe(6);
    let cur = s;
    for (let i = 0; i < 5; i++) {
      const m = ctx.content.quests.activity.milestones[i]!;
      const r = mustOk(cur, { kind: 'claim_activity', scope: 'daily', index: i }, ctx);
      for (const e of m.reward) expect(r.state.items[e.item]).toBe((cur.items[e.item] ?? 0) + e.qty);
      expect(r.result.reward).toEqual(m.reward);
      cur = r.state;
    }
    expect(cur.quests.activityClaimed).toEqual([0, 1, 2, 3, 4]);
    expect(mustFail(cur, { kind: 'claim_activity', scope: 'daily', index: 0 }, ctx)).toContain('đã nhận');
    const w = mustOk(cur, { kind: 'claim_activity', scope: 'weekly', index: 0 }, ctx).state;
    expect(w.quests.weeklyClaimed).toEqual([0]);
    expect(mustFail(w, { kind: 'claim_activity', scope: 'weekly', index: 1 }, ctx)).toContain('100/200');
  });

  it('chưa đủ điểm, mốc sai, loại sai thì từ chối', () => {
    const { state, ctx } = start();
    const s = mustOk(battles(state, ctx, 3), { kind: 'claim_quest', id: 'd_battle' }, ctx).state;
    expect(mustFail(s, { kind: 'claim_activity', scope: 'daily', index: 0 }, ctx)).toContain('15/20');
    expect(mustFail(s, { kind: 'claim_activity', scope: 'daily', index: 5 }, ctx)).toContain('Không có mốc');
    expect(mustFail(s, { kind: 'claim_activity', scope: 'daily', index: 1.5 }, ctx)).toContain('Không có mốc');
    expect(mustFail(s, { kind: 'claim_activity', scope: 'month' as never, index: 0 }, ctx)).toContain('không hợp lệ');
  });

  it('mốc tuần đọc điểm tuần, giữ qua ngày, mất khi sang tuần', () => {
    const ctx = at(MON, true);
    const s = fullDay(ctx);
    const wed = at(MON + 2 * 24 * HOUR);
    expect(mustOk(s, { kind: 'claim_activity', scope: 'weekly', index: 0 }, wed).state.quests.weeklyClaimed).toEqual([0]);
    expect(mustFail(s, { kind: 'claim_activity', scope: 'daily', index: 0 }, wed)).toContain('0/20');
    expect(mustFail(s, { kind: 'claim_activity', scope: 'weekly', index: 0 }, at(MON + 7 * 24 * HOUR))).toContain('0/100');
  });
});

describe('thành tựu', () => {
  it('đếm sự kiện: trận thắng không mất ai, sát thương, clip', () => {
    const { state, ctx } = start();
    let s = mustOk(state, win(0, 1200), ctx).state;
    s = mustOk(s, win(1, 800), ctx).state;
    s = mustOk(s, { kind: 'client_event', event: 'clip_exported' }, ctx).state;
    expect(s.quests.achievements['a_flawless']).toBe(1);
    expect(s.quests.achievements['a_damage']).toBe(2000);
    expect(s.quests.achievements['a_clips']).toBe(1);
  });

  it('đếm lũy kế Tháp, câu đố (lần giải đầu ngày), Giữ Cổng, Đấu trường (trận thắng), Săn Boss', () => {
    const { state, ctx } = start();
    const events: GameEvent[] = [
      { type: 'tower_floor', n: 1, tags: { tower: 'main', floor: 1, milestone: false } },
      { type: 'tower_floor', n: 1, tags: { tower: 'tam_quoc', floor: 1, milestone: false } },
      { type: 'puzzle_solved', n: 1, tags: { puzzle: 'p1', first: true } },
      { type: 'puzzle_solved', n: 1, tags: { puzzle: 'p1', first: false } },
      { type: 'gate_fought', n: 1, tags: { difficulty: 'normal', score: 300, waves: 3, win: false } },
      { type: 'arena_fought', n: 1, tags: { win: true, slot: 1, rankUp: true } },
      { type: 'arena_fought', n: 1, tags: { win: false, slot: 2, rankUp: false } },
      { type: 'boss_fought', n: 1, tags: { boss: 'b', pct: 10, killed: false } }
    ];
    const s = trackEvents(state, events, ctx);
    expect(s.quests.achievements['a_tower']).toBe(2);
    expect(s.quests.achievements['a_puzzle']).toBe(1);
    expect(s.quests.achievements['a_gate']).toBe(1);
    expect(s.quests.achievements['a_arena']).toBe(1);
    expect(s.quests.achievements['a_boss']).toBe(1);
    // Nhiệm vụ ngày không đổi vì các sự kiện này.
    expect(s.quests.daily).toEqual(state.quests.daily);
  });

  it('chuỗi mới nhận bậc đầu bằng bộ đếm, save cũ thiếu khóa tính là 0', () => {
    const { state, ctx } = start(3, true);
    expect(state.quests.achievements['a_gate']).toBeUndefined();
    expect(questBoard(state, ctx).achievements.find(a => a.def.id === 'a_gate')!.progress).toBe(0);
    const s = mustOk(state, { kind: 'dev_quest', id: 'a_gate', value: 10 }, ctx).state;
    const r = mustOk(s, { kind: 'claim_achievement', id: 'a_gate' }, ctx);
    expect(r.state.items['kimcuong']).toBe((s.items['kimcuong'] ?? 0) + 20);
  });

  it('nhận lần lượt từng bậc, bậc cuối thêm danh hiệu, đeo và tháo danh hiệu', () => {
    const { state, ctx } = start(3, true);
    const s = mustOk(state, { kind: 'dev_quest', id: 'a_flawless', value: 49 }, ctx).state;
    const t0 = mustOk(s, { kind: 'claim_achievement', id: 'a_flawless' }, ctx);
    expect(t0.state.quests.achClaimed['a_flawless']).toBe(1);
    expect(t0.result.events).toEqual([{ type: 'achievement_claimed', n: 1, tags: { id: 'a_flawless', tier: 0 } }]);
    expect(t0.state.items['kimcuong']).toBe((s.items['kimcuong'] ?? 0) + 30);
    expect(mustFail(t0.state, { kind: 'claim_achievement', id: 'a_flawless' }, ctx)).toContain('49/50');
    expect(mustFail(t0.state, { kind: 'set_title', title: 'a_flawless:2' }, ctx)).toContain('Chưa có');

    let cur = mustOk(t0.state, { kind: 'dev_quest', id: 'a_flawless', value: 200 }, ctx).state;
    cur = mustOk(cur, { kind: 'claim_achievement', id: 'a_flawless' }, ctx).state;
    expect(cur.quests.titles).toEqual([]);
    const last = mustOk(cur, { kind: 'claim_achievement', id: 'a_flawless' }, ctx);
    expect(last.state.quests.titles).toEqual(['a_flawless:2']);
    expect(last.result.meta?.['title']).toBe('a_flawless:2');
    expect(mustFail(last.state, { kind: 'claim_achievement', id: 'a_flawless' }, ctx)).toContain('hết các bậc');
    expect(questBoard(last.state, ctx).achievements.find(a => a.def.id === 'a_flawless')!.maxed).toBe(true);

    const worn = mustOk(last.state, { kind: 'set_title', title: 'a_flawless:2' }, ctx).state;
    expect(worn.profile.title).toBe('a_flawless:2');
    expect(mustOk(worn, { kind: 'set_title', title: '' }, ctx).state.profile.title).toBe('');
  });

  it('chuỗi metric đọc thẳng state', () => {
    const { state, ctx } = start(10);
    const r = mustOk(state, { kind: 'claim_achievement', id: 'a_stage' }, ctx);
    expect(r.state.quests.achClaimed['a_stage']).toBe(1);
    expect(mustFail(r.state, { kind: 'claim_achievement', id: 'a_stage' }, ctx)).toContain('10/50');
    expect(mustFail(state, { kind: 'claim_achievement', id: 'khong_co' }, ctx)).toContain('Không có thành tựu');
  });

  it('chuỗi đã nhận hết bậc thì thôi đếm', () => {
    const { state, ctx } = start();
    const tiers = ctx.content.quests.achievements.find(a => a.id === 'a_flawless')!.tiers.length;
    const s = withQuests(state, { achClaimed: { a_flawless: tiers }, achievements: { a_flawless: 5 } });
    expect(mustOk(s, win(), ctx).state.quests.achievements['a_flawless']).toBe(5);
  });
});

describe('Việc Công Ty', () => {
  const idx = (id: string, ctx: Ctx) => ctx.content.quests.company.findIndex(t => t.id === id);

  it('chuỗi tuần tự: metric, rồi đếm sự kiện cho việc hiện tại, nhận xong sang việc kế', () => {
    const { state, ctx } = start(3);
    const r1 = mustOk(state, { kind: 'claim_company' }, ctx);
    expect(r1.state.quests.company).toEqual({ done: 1, progress: 0 });
    expect(r1.result.events).toEqual([{ type: 'company_claimed', n: 1, tags: { id: 'cty_01_01' } }]);
    const def1 = ctx.content.quests.company[0]!;
    for (const e of def1.reward) expect(r1.state.items[e.item]).toBe((state.items[e.item] ?? 0) + e.qty);

    // cty_01_02: lên cấp tướng 5 lần.
    const ev = (n: number): GameEvent[] => [{ type: 'hero_leveled', n, tags: { heroId: 'lu_bo' } }];
    const s3 = trackEvents(r1.state, ev(3), ctx);
    expect(s3.quests.company.progress).toBe(3);
    expect(mustFail(s3, { kind: 'claim_company' }, ctx)).toContain('3/5');
    const s5 = trackEvents(s3, ev(4), ctx);
    expect(s5.quests.company.progress).toBe(5);
    const r2 = mustOk(s5, { kind: 'claim_company' }, ctx);
    expect(r2.state.quests.company).toEqual({ done: 2, progress: 0 });
    // Sự kiện không thuộc việc hiện tại không đếm.
    expect(trackEvents(r2.state, ev(10), ctx).quests.company.progress).toBe(0);
  });

  it('metric chưa đủ thì từ chối, đủ thì nhận', () => {
    const { state, ctx } = start(9);
    const s = withQuests(state, { company: { done: idx('cty_01_05', ctx), progress: 0 } });
    expect(mustFail(s, { kind: 'claim_company' }, ctx)).toContain('9/10');
    expect(mustOk(withCleared(s, 10), { kind: 'claim_company' }, ctx).state.quests.company.done).toBe(idx('cty_01_05', ctx) + 1);
  });

  it('việc của chương chưa tới thì chờ, không đếm', () => {
    const { state, ctx } = start(25);
    const s = withQuests(state, { company: { done: idx('cty_02_02', ctx), progress: 0 } });
    const chest: GameEvent[] = [{ type: 'chest_opened', n: 1, tags: { chest: 'chapter' } }];
    expect(trackEvents(s, chest, ctx)).toBe(s);
    expect(questBoard(s, ctx).company.waitChapter).toBe(true);
    expect(mustFail(s, { kind: 'claim_company' }, ctx)).toContain('chương 2');
    const ch2 = withCleared(s, 30);
    expect(questBoard(ch2, ctx).company.waitChapter).toBe(false);
    const counted = trackEvents(ch2, chest, ctx);
    expect(counted.quests.company.progress).toBe(1);
    expect(mustOk(counted, { kind: 'claim_company' }, ctx).state.quests.company.done).toBe(idx('cty_02_02', ctx) + 1);
  });

  it('mode max giữ sát thương một trận lớn nhất, chặn ở mục tiêu', () => {
    const { state, ctx } = start(61);
    const i = idx('cty_03_06', ctx);
    expect(ctx.content.quests.company[i]!.mode).toBe('max');
    const s = withQuests(state, { company: { done: i, progress: 0 } });
    const a = mustOk(s, win(0, 5000), ctx).state;
    expect(a.quests.company.progress).toBe(5000);
    const b = mustOk(a, win(0, 3000), ctx).state;
    expect(b.quests.company.progress).toBe(5000);
    const c = mustOk(b, win(0, 90000), ctx).state;
    expect(c.quests.company.progress).toBe(8000);
    expect(mustOk(c, { kind: 'claim_company' }, ctx).state.quests.company.done).toBe(i + 1);
  });

  it('làm hết thì từ chối', () => {
    const { state, ctx } = start(300);
    const s = withQuests(state, { company: { done: ctx.content.quests.company.length, progress: 0 } });
    expect(questBoard(s, ctx).company.def).toBeNull();
    expect(mustFail(s, { kind: 'claim_company' }, ctx)).toContain('hết');
  });
});

describe('kiểm tra đầu vào và lệnh dev', () => {
  it('battle_end, client_event từ chối dữ liệu hỏng', () => {
    const { state, ctx } = start();
    expect(mustFail(state, { ...win(), mode: 'pvp' as never }, ctx)).toContain('Chế độ');
    expect(mustFail(state, { ...win(), lost: -1 }, ctx)).toContain('tướng ngã');
    expect(mustFail(state, { ...win(), lost: 1.5 }, ctx)).toContain('tướng ngã');
    expect(mustFail(state, { ...win(), damage: Number.NaN }, ctx)).toContain('Sát thương');
    expect(mustFail(state, { ...win(), damage: -5 }, ctx)).toContain('Sát thương');
    expect(mustFail(state, { ...win(), win: 'yes' as never }, ctx)).toContain('thắng thua');
    expect(mustFail(state, { ...win(), stage: 999 }, ctx)).toContain('Không có ải');
    expect(mustFail(state, { kind: 'client_event', event: 'gacha_pulled' as never }, ctx)).toContain('không nhận');
    expect(mustFail(state, { kind: 'claim_quest', id: 'khong_co' }, ctx)).toContain('Không có nhiệm vụ');
  });

  it('battle_end không đổi gì ngoài bộ đếm (thư hệ thống do deliverMail lo)', () => {
    const { state, ctx } = start();
    const s = mustOk(state, win(), ctx).state;
    expect({ ...s, quests: state.quests, mail: state.mail }).toEqual(state);
  });

  it('dev_quest chỉ chạy ở bản dev, không đặt được nhiệm vụ metric', () => {
    const { state, ctx } = start(3, true);
    expect(mustFail(state, { kind: 'dev_quest', id: 'd_battle', value: 3 }, at(MON))).toContain('bản dev');
    expect(mustFail(state, { kind: 'dev_quest', id: 'a_stage', value: 3 }, ctx)).toContain('không đặt được');
    expect(mustFail(state, { kind: 'dev_quest', id: 'company', value: 3 }, ctx)).toContain('không đặt được');
    expect(mustFail(state, { kind: 'dev_quest', id: 'd_battle', value: -1 }, ctx)).toContain('không âm');
    expect(mustFail(state, { kind: 'dev_quest', id: 'khong_co', value: 1 }, ctx)).toContain('Không có nhiệm vụ');
    const s = withQuests(state, { company: { done: 1, progress: 0 } });
    expect(mustOk(s, { kind: 'dev_quest', id: 'company', value: 4 }, ctx).state.quests.company.progress).toBe(4);
  });

  it('không có gì đếm thì trackEvents trả đúng object state vào', () => {
    const { state, ctx } = start();
    expect(trackEvents(state, [], ctx)).toBe(state);
    expect(trackEvents(state, [{ type: 'mail_claimed', n: 1 }], ctx)).toBe(state);
    const s = battles(state, ctx, 3);
    // d_battle đã chặn ở mục tiêu, chuỗi thành tựu không nghe battle_end thua.
    expect(trackEvents(s, [{ type: 'battle_end', n: 1, tags: { mode: 'campaign', win: false, flawless: false } }], ctx)).toBe(s);
  });
});
