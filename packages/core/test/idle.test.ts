import { describe, expect, it } from 'vitest';
import { idleChapter, idleRate } from '@nxt/data';
import { dismantleValue, ENHANCE_STONE_ITEM, IDLE_AD_COUNTER, IDLE_QUICK_COUNTER, idlePreview, makeCtx } from '../src';
import type { Ctx, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, run, setup, withItems } from './helpers';

const MIN = 60_000;
const HOUR = 60 * MIN;
const H12 = 12 * HOUR;
const MIN12 = H12 / MIN;
const DAY = 24 * HOUR;

const withCleared = (state: PlayerState, cleared: number): PlayerState => ({ ...state, campaign: { ...state.campaign, cleared } });
const withCap = (state: PlayerState, cap: number): PlayerState => ({ ...state, equipBag: { ...state.equipBag, cap } });
/** Ctx với mọi chương hẹn giờ đã mở (test treo máy tới maxStage không phụ thuộc ngày mở chương mùa mới). */
const openAll = (ctx: Ctx): Ctx => ({ ...ctx, content: { ...ctx.content, release: { ...ctx.content.release, chapter: {} } } });
const claim12h = (state: PlayerState, seed: number) => mustOk(state, { kind: 'claim_idle' }, openAll(makeCtx(NOW + H12, seed)));
const adCtx = (now: number, seed = 1, watched = true) => makeCtx(now, seed, false, () => watched);
const qty = (reward: { item: string; qty: number }[], item: string) => reward.find(x => x.item === item)?.qty ?? 0;

/** Tỷ lệ mỗi phút ở ải stage theo idle.json. */
function rateAt(stage: number) {
  const c = makeCtx(NOW).content;
  return idleRate(stage, c.stageChapter(stage), c.campaign.stagesPerChapter, c.idle);
}

/** Ải đầu tiên thuộc chương ch mà vẫn từ fromStage trở lên. */
function stageOfChapter(ch: number): number {
  const c = makeCtx(NOW).content;
  for (let s = c.idle.equip.fromStage; s <= c.maxStage; s++) if (c.stageChapter(s) === ch) return s;
  throw new Error(`Không có ải nào thuộc chương ${ch}`);
}

describe('claim_idle', () => {
  it('vàng, kinh nghiệm đúng idle.json theo ải và đặt lastClaimAt = ctx.now', () => {
    const { state } = setup();
    const later = NOW + 30 * MIN;
    const r = mustOk(state, { kind: 'claim_idle' }, makeCtx(later, 1));
    const rate = rateAt(0);
    const gold = Math.floor(30 * rate.gold);
    const exp = Math.floor(30 * rate.exp);
    expect(gold).toBeGreaterThan(0);
    expect(r.result.reward).toEqual([{ item: 'vang', qty: gold }, { item: 'kinhnghiem', qty: exp }]);
    expect(r.state.items['vang']).toBe((state.items['vang'] ?? 0) + gold);
    expect(r.state.items['kinhnghiem']).toBe((state.items['kinhnghiem'] ?? 0) + exp);
    expect(r.state.idle.lastClaimAt).toBe(later);
    expect(r.result.meta?.['elapsedMs']).toBe(30 * MIN);
    expect(r.result.meta?.['mult']).toBe(1);
  });

  it('chưa qua đủ thời gian: 0 vàng vẫn ok, vẫn đặt lastClaimAt', () => {
    const { state } = setup();
    const r = mustOk(state, { kind: 'claim_idle' }, makeCtx(NOW + 10, 1));
    expect(r.result.reward).toEqual([]);
    expect(r.state.items['vang']).toBe(state.items['vang']);
    expect(r.state.idle.lastClaimAt).toBe(NOW + 10);
  });

  it('trần 12 giờ tới hết chương 4, 24 giờ từ chương 5', () => {
    const { state, ctx } = setup();
    const per = ctx.content.campaign.stagesPerChapter;
    const at = (cleared: number) => mustOk(withCleared(state, cleared), { kind: 'claim_idle' }, openAll(makeCtx(NOW + 3 * DAY, 1)));
    for (const [cleared, hours] of [[0, 12], [4 * per, 12], [4 * per + 1, 24], [ctx.content.maxStage, 24]] as const) {
      const r = at(cleared);
      expect(r.result.meta?.['elapsedMs']).toBe(hours * HOUR);
      expect(r.result.meta?.['full']).toBe(true);
      expect(qty(r.result.reward, 'vang')).toBe(Math.floor(hours * 60 * rateAt(cleared).gold));
    }
    // Chưa đầy thì không cắt.
    const r = mustOk(withCleared(state, 4 * per + 1), { kind: 'claim_idle' }, makeCtx(NOW + 18 * HOUR, 1));
    expect(r.result.meta?.['elapsedMs']).toBe(18 * HOUR);
    expect(r.result.meta?.['full']).toBe(false);
  });

  it('thưởng tăng theo ải đã qua', () => {
    const { state } = setup();
    const ctx = makeCtx(NOW + HOUR, 1);
    const low = mustOk(state, { kind: 'claim_idle' }, ctx);
    const hi = mustOk(withCleared(state, 20), { kind: 'claim_idle' }, ctx);
    expect(qty(hi.result.reward, 'vang')).toBeGreaterThan(qty(low.result.reward, 'vang'));
    expect(qty(hi.result.reward, 'kinhnghiem')).toBeGreaterThan(qty(low.result.reward, 'kinhnghiem'));
  });

  it('Đá Đột Phá chỉ từ chương 2, trung bình khớp kỳ vọng', () => {
    const { state, ctx } = setup();
    const per = ctx.content.campaign.stagesPerChapter;
    expect(claim12h(withCleared(state, per), 1).result.reward.some(x => x.item === 'da_dotpha')).toBe(false);
    const at = withCleared(state, per + 1);
    const expected = MIN12 * rateAt(per + 1).breakStones;
    let total = 0;
    const N = 400;
    for (let seed = 1; seed <= N; seed++) {
      const got = qty(claim12h(at, seed).result.reward, 'da_dotpha');
      expect(got === Math.floor(expected) || got === Math.ceil(expected)).toBe(true);
      total += got;
    }
    expect(Math.abs(total / N - expected)).toBeLessThan(0.1);
  });
});

describe('claim_idle quảng cáo nhân đôi', () => {
  const unlocked = (s: PlayerState) => withCleared(s, 30);

  it('ctx.ad xác nhận thì nhân đôi mọi số lượng và đếm lượt', () => {
    const { state, ctx } = setup();
    const at = unlocked(state);
    const plain = mustOk(at, { kind: 'claim_idle' }, makeCtx(NOW + H12, 5));
    const doubled = mustOk(at, { kind: 'claim_idle', ad: true }, adCtx(NOW + H12, 5));
    // Vàng, kinh nghiệm không ngẫu nhiên nên đúng gấp đôi; số món quay từ lượt rng đầu tiên nên cũng đúng gấp đôi.
    expect(qty(doubled.result.reward, 'vang')).toBe(2 * qty(plain.result.reward, 'vang'));
    expect(qty(doubled.result.reward, 'kinhnghiem')).toBe(2 * qty(plain.result.reward, 'kinhnghiem'));
    expect(doubled.result.equips?.length ?? 0).toBe(2 * (plain.result.equips?.length ?? 0));
    // Đá luôn chẵn (nhân sau khi quay).
    expect(qty(doubled.result.reward, 'da_dotpha') % 2).toBe(0);
    expect(doubled.result.meta?.['mult']).toBe(ctx.content.idle.ad.mult);
    expect(doubled.state.daily.counters[IDLE_AD_COUNTER]).toBe(1);
    expect(doubled.state.idle.lastClaimAt).toBe(NOW + H12);
    expect(plain.state.daily.counters[IDLE_AD_COUNTER]).toBeUndefined();
  });

  it('không xác nhận hoặc không có ctx.ad thì từ chối', () => {
    const { state } = setup();
    const at = unlocked(state);
    mustFail(at, { kind: 'claim_idle', ad: true }, adCtx(NOW + H12, 1, false));
    mustFail(at, { kind: 'claim_idle', ad: true }, makeCtx(NOW + H12, 1));
  });

  it('ctx.ad nhận đúng vị trí idle_double', () => {
    const { state } = setup();
    const seen: string[] = [];
    mustOk(unlocked(state), { kind: 'claim_idle', ad: true }, makeCtx(NOW + H12, 1, false, p => { seen.push(p); return true; }));
    expect(seen).toEqual(['idle_double']);
  });

  it('chưa mở khóa thì từ chối và không hỏi ctx.ad', () => {
    const { state, ctx } = setup();
    const stage = ctx.content.unlocks.features.find(f => f.id === 'idle_ad')!.stage;
    const err = mustFail(withCleared(state, stage - 1), { kind: 'claim_idle', ad: true }, makeCtx(NOW + H12, 1, false, () => { throw new Error('không được hỏi'); }));
    expect(err).toContain('ải');
    mustOk(withCleared(state, stage), { kind: 'claim_idle', ad: true }, adCtx(NOW + H12));
  });

  it('hết lượt trong ngày thì từ chối, sang ngày mới (daily_reset hoặc ngày khác) dùng lại được', () => {
    const { state, ctx } = setup();
    const max = ctx.content.idle.ad.perDay;
    let s = unlocked(state);
    let t = NOW;
    for (let i = 0; i < max; i++) {
      t += HOUR;
      s = mustOk(s, { kind: 'claim_idle', ad: true }, adCtx(t)).state;
    }
    expect(s.daily.counters[IDLE_AD_COUNTER]).toBe(max);
    t += HOUR;
    expect(mustFail(s, { kind: 'claim_idle', ad: true }, adCtx(t))).toContain('Hết lượt');
    // Nhận thường vẫn được.
    mustOk(s, { kind: 'claim_idle' }, makeCtx(t));
    const next = t + DAY;
    const reset = mustOk(s, { kind: 'daily_reset' }, makeCtx(next)).state;
    expect(reset.daily.counters[IDLE_AD_COUNTER]).toBeUndefined();
    mustOk(reset, { kind: 'claim_idle', ad: true }, adCtx(next));
    // Chưa daily_reset nhưng ctx.now đã sang ngày khác: lượt cũ không tính.
    const r = mustOk(s, { kind: 'claim_idle', ad: true }, adCtx(next));
    expect(r.state.daily.counters[IDLE_AD_COUNTER]).toBe(1);
  });

  it('rương trống thì không cho nhân đôi (không phí lượt)', () => {
    const { state } = setup();
    expect(mustFail(unlocked(state), { kind: 'claim_idle', ad: true }, adCtx(NOW + 10))).toContain('trống');
  });

  it('ad sai kiểu bị từ chối', () => {
    const { state, ctx } = setup();
    mustFail(state, { kind: 'claim_idle', ad: 'yes' } as never, ctx);
  });
});

describe('quick_idle', () => {
  const ready = (s: PlayerState, gem = 1000) => withItems(withCleared(s, 30), { kimcuong: gem });

  it('thưởng 2 giờ theo ải hiện tại, lượt đầu miễn phí rồi trừ kim cương theo lần, không đổi lastClaimAt', () => {
    const { state, ctx } = setup();
    const at = ready(state);
    expect(ctx.content.idle.quick.free).toBe(1);
    const gems = [0, ...ctx.content.idle.quick.gem];
    const minutes = ctx.content.idle.quick.hours * 60;
    let s = at;
    let spent = 0;
    for (let i = 0; i < gems.length; i++) {
      const r = mustOk(s, { kind: 'quick_idle' }, makeCtx(NOW + i * MIN, 10 + i));
      expect(r.result.cost).toEqual(gems[i] ? [{ item: 'kimcuong', qty: gems[i] }] : []);
      expect(qty(r.result.reward, 'vang')).toBe(Math.floor(minutes * rateAt(30).gold));
      expect(qty(r.result.reward, 'kinhnghiem')).toBe(Math.floor(minutes * rateAt(30).exp));
      expect(r.state.idle.lastClaimAt).toBe(at.idle.lastClaimAt);
      expect(r.state.daily.counters[IDLE_QUICK_COUNTER]).toBe(i + 1);
      spent += gems[i]!;
      expect(r.state.items['kimcuong']).toBe(1000 - spent);
      s = r.state;
    }
    expect(gems).toEqual([0, 50, 100, 200]);
    expect(mustFail(s, { kind: 'quick_idle' }, makeCtx(NOW + HOUR))).toContain('Hết lượt');
    expectNoNegative(s);
  });

  it('lượt miễn phí không cần kim cương; thiếu kim cương thì từ chối, đủ vừa khít thì về 0', () => {
    const { state, ctx } = setup();
    const first = ctx.content.idle.quick.gem[0]!;
    const free = mustOk(ready(state, 0), { kind: 'quick_idle' }, makeCtx(NOW));
    expect(free.result.cost).toEqual([]);
    expect(free.state.items['kimcuong'] ?? 0).toBe(0);
    const err = mustFail(withItems(free.state, { kimcuong: first - 1 }), { kind: 'quick_idle' }, makeCtx(NOW));
    expect(err).toContain('kim cương');
    const r = mustOk(withItems(free.state, { kimcuong: first }), { kind: 'quick_idle' }, makeCtx(NOW));
    expect(r.state.items['kimcuong']).toBe(0);
    expectNoNegative(r.state);
    // Lần 2 giá cao hơn, còn 0 thì từ chối.
    mustFail(r.state, { kind: 'quick_idle' }, makeCtx(NOW));
  });

  it('chưa mở khóa thì từ chối', () => {
    const { state, ctx } = setup();
    const stage = ctx.content.unlocks.features.find(f => f.id === 'idle_quick')!.stage;
    const s = withItems(withCleared(state, stage - 1), { kimcuong: 1000 });
    expect(mustFail(s, { kind: 'quick_idle' }, makeCtx(NOW))).toContain('ải');
    mustOk(withCleared(s, stage), { kind: 'quick_idle' }, makeCtx(NOW));
  });

  it('sang ngày mới dùng lại được', () => {
    const { state } = setup();
    let s = ready(state);
    for (let i = 0; i < 4; i++) s = mustOk(s, { kind: 'quick_idle' }, makeCtx(NOW)).state;
    mustFail(s, { kind: 'quick_idle' }, makeCtx(NOW));
    const reset = mustOk(s, { kind: 'daily_reset' }, makeCtx(NOW + DAY)).state;
    const r = mustOk(reset, { kind: 'quick_idle' }, makeCtx(NOW + DAY));
    expect(r.result.cost).toEqual([]);
  });

  it('có trang bị rơi từ ải 10 và vào kho', () => {
    const { state } = setup();
    let any = false;
    for (let seed = 1; seed <= 20 && !any; seed++) {
      const r = mustOk(ready(withCleared(state, stageOfChapter(3))), { kind: 'quick_idle' }, makeCtx(NOW, seed));
      const ids = r.result.equips ?? [];
      expect(Object.keys(r.state.equipment).sort()).toEqual([...ids].sort());
      any = ids.length > 0;
    }
    expect(any).toBe(true);
  });

  it('cùng state cùng ctx cùng kết quả', () => {
    const { state } = setup();
    const at = ready(withCleared(state, stageOfChapter(4)));
    const a = run(at, { kind: 'quick_idle' }, makeCtx(NOW, 77));
    const b = run(at, { kind: 'quick_idle' }, makeCtx(NOW, 77));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('idlePreview', () => {
  it('khớp claim_idle ở phần không ngẫu nhiên, đếm lượt đúng', () => {
    const { state, ctx } = setup();
    const at = withItems(withCleared(state, 45), { kimcuong: 1000 });
    const now = NOW + 5 * HOUR;
    const p = idlePreview(at, now, ctx.content);
    const r = mustOk(at, { kind: 'claim_idle' }, makeCtx(now, 3));
    expect(p.elapsedMs).toBe(5 * HOUR);
    expect(p.capMs).toBe(12 * HOUR);
    expect(p.full).toBe(false);
    expect(qty(p.reward, 'vang')).toBe(qty(r.result.reward, 'vang'));
    expect(qty(p.reward, 'kinhnghiem')).toBe(qty(r.result.reward, 'kinhnghiem'));
    expect(qty(p.perMinute, 'vang')).toBeCloseTo(rateAt(45).gold);
    expect(qty(p.perMinute, 'da_dotpha')).toBeGreaterThan(0);
    expect(p.equipExpected).toBeCloseTo(5 * 60 * ctx.content.idle.equip.perMinute);
    expect(p.quick).toMatchObject({ hours: 2, left: 4, max: 4, gem: 0, unlocked: true });
    expect(qty(p.quick.reward, 'vang')).toBe(Math.floor(120 * rateAt(45).gold));
    expect(p.ad).toEqual({ left: 2, max: 2, mult: 2, unlocked: true });

    let s = at;
    for (let i = 0; i < 4; i++) s = mustOk(s, { kind: 'quick_idle' }, makeCtx(now)).state;
    s = mustOk(s, { kind: 'claim_idle', ad: true }, adCtx(now)).state;
    const q = idlePreview(s, now, ctx.content);
    expect(q.quick).toMatchObject({ left: 0, gem: null });
    expect(q.ad.left).toBe(1);
    expect(q.elapsedMs).toBe(0);
    // Ngày hôm sau (chưa daily_reset) lượt đầy lại.
    const tomorrow = idlePreview(s, now + DAY, ctx.content);
    expect(tomorrow.quick).toMatchObject({ left: 4, gem: 0 });
    expect(tomorrow.ad.left).toBe(2);
    expect(tomorrow.full).toBe(true);
  });

  it('chưa mở khóa thì unlocked sai, trần 24 giờ từ chương 5', () => {
    const { state, ctx } = setup();
    const p = idlePreview(state, NOW + 30 * HOUR, ctx.content);
    expect(p.quick.unlocked).toBe(false);
    expect(p.ad.unlocked).toBe(false);
    expect(p.capMs).toBe(12 * HOUR);
    expect(p.equipExpected).toBe(0);
    const ch5 = idlePreview(withCleared(state, stageOfChapter(5)), NOW + 30 * HOUR, ctx.content);
    expect(ch5.capMs).toBe(24 * HOUR);
    expect(ch5.full).toBe(true);
  });
});

describe('dev_skip_time', () => {
  it('lùi lastClaimAt đúng ms rồi claim ra vàng', () => {
    const { state, ctx } = setup({ dev: true });
    const skipped = mustOk(state, { kind: 'dev_skip_time', ms: HOUR }, ctx);
    expect(skipped.state.idle.lastClaimAt).toBe(state.idle.lastClaimAt - HOUR);
    const claimed = mustOk(skipped.state, { kind: 'claim_idle' }, ctx);
    expect(claimed.result.reward[0]!.qty).toBe(Math.floor(60 * rateAt(0).gold));
  });

  it('từ chối ms không dương và khi không có ctx.dev', () => {
    const { state, ctx } = setup({ dev: true });
    mustFail(state, { kind: 'dev_skip_time', ms: 0 }, ctx);
    mustFail(state, { kind: 'dev_skip_time', ms: -5 }, ctx);
    mustFail(state, { kind: 'dev_skip_time', ms: Number.NaN }, ctx);
    const prod = setup({ dev: false });
    mustFail(prod.state, { kind: 'dev_skip_time', ms: 1000 }, prod.ctx);
  });
});

describe('claim_idle rơi trang bị và Đá Cường Hóa', () => {
  it('không rơi trước ải fromStage, và lúc đó không gọi rng', () => {
    const { state, ctx } = setup();
    const before = withCleared(state, ctx.content.idle.equip.fromStage - 1);
    const throwing = { next() { throw new Error('không được gọi rng'); } } as unknown as Ctx['rng'];
    const r = mustOk(before, { kind: 'claim_idle' }, { ...makeCtx(NOW + H12, 1), rng: throwing });
    expect(r.result.equips).toBeUndefined();
    expect(r.result.meta?.['overflow']).toBeUndefined();
    expect(Object.keys(r.state.equipment)).toHaveLength(0);
    expect(r.result.reward.map(x => x.item)).toEqual(['vang', 'kinhnghiem']);
  });

  it('từ ải fromStage có rơi, id món vào kho đúng result.equips, chương 1 chỉ bậc 1 và không đá', () => {
    const { state, ctx } = setup();
    const at = withCleared(state, ctx.content.idle.equip.fromStage);
    const r = claim12h(at, 7);
    const ids = r.result.equips ?? [];
    expect(ids.length).toBeGreaterThan(0);
    expect(Object.keys(r.state.equipment).sort()).toEqual([...ids].sort());
    expect(r.state.equipBag.seq).toBe(ids.length);
    expect(r.result.meta?.['overflow']).toBe(0);
    for (const id of ids) {
      expect(r.state.equipment[id]!.tier).toBe(1);
      expect(r.state.equipment[id]!.owner).toBeNull();
    }
    expect(r.result.reward.some(x => x.item === ENHANCE_STONE_ITEM)).toBe(false);
    expect(r.result.reward.some(x => x.item === 'da_dotpha')).toBe(false);
  });

  it('trung bình 12 giờ ở chương 3 trên 1.000 seed khớp kỳ vọng, bậc đúng bảng chương', () => {
    const { state, ctx } = setup();
    const stage = stageOfChapter(3);
    const row = idleChapter(3, ctx.content.idle);
    const at = withCleared(state, stage);
    const expEquip = Math.min(ctx.content.idle.equip.maxPerClaim, MIN12 * ctx.content.idle.equip.perMinute);
    const expStone = MIN12 * row.stonesPerMinute;
    expect(row.stonesPerMinute).toBeGreaterThan(0);
    let equips = 0;
    let stones = 0;
    const tierCount: Record<string, number> = {};
    const N = 1000;
    for (let seed = 1; seed <= N; seed++) {
      const r = claim12h(at, seed);
      const ids = r.result.equips ?? [];
      // Mỗi lần nhận chỉ lệch phần lẻ: phần nguyên hoặc phần nguyên cộng 1.
      expect(ids.length).toBeGreaterThanOrEqual(Math.floor(expEquip));
      expect(ids.length).toBeLessThanOrEqual(Math.ceil(expEquip));
      equips += ids.length;
      stones += qty(r.result.reward, ENHANCE_STONE_ITEM);
      for (const id of ids) {
        const t = String(r.state.equipment[id]!.tier);
        tierCount[t] = (tierCount[t] ?? 0) + 1;
      }
    }
    expect(Math.abs(equips / N - expEquip)).toBeLessThan(0.1);
    expect(Math.abs(stones / N - expStone)).toBeLessThan(0.1);
    const totalW = Object.values(row.tiers).reduce((a, b) => a + b, 0);
    expect(Object.keys(tierCount).every(t => t in row.tiers)).toBe(true);
    for (const [t, w] of Object.entries(row.tiers)) {
      expect(Math.abs((tierCount[t] ?? 0) / equips - w / totalW)).toBeLessThan(0.02);
    }
  });

  it('bậc rơi theo bảng chương của ải cao nhất ở mọi chương', () => {
    const { state, ctx } = setup();
    const chapters = new Set<number>();
    for (let s = ctx.content.idle.equip.fromStage; s <= ctx.content.maxStage; s++) chapters.add(ctx.content.stageChapter(s));
    for (const ch of chapters) {
      const row = idleChapter(ch, ctx.content.idle);
      const r = claim12h(withCleared(state, stageOfChapter(ch)), ch);
      for (const id of r.result.equips ?? []) expect(String(r.state.equipment[id]!.tier) in row.tiers).toBe(true);
    }
  });

  it('trần maxPerClaim', () => {
    const { state, ctx } = setup();
    const idle = { ...ctx.content.idle, equip: { ...ctx.content.idle.equip, perMinute: 1 } };
    const big = { ...makeCtx(NOW + H12, 3), content: { ...ctx.content, idle } };
    const r = mustOk(withCleared(state, stageOfChapter(3)), { kind: 'claim_idle' }, big);
    expect(r.result.equips).toHaveLength(ctx.content.idle.equip.maxPerClaim);
  });

  it('kho đầy: món tràn ra Bụi Tinh Luyện và vàng phân rã, meta.overflow đúng', () => {
    const { state, ctx } = setup();
    const at = withCleared(state, stageOfChapter(3));
    const seed = 11;
    // Cùng seed thì cùng chuỗi món dù kho to hay nhỏ, nên lấy món tràn từ lần nhận kho rộng.
    const wide = claim12h(withCap(at, 500), seed);
    const all = (wide.result.equips ?? []).map(id => wide.state.equipment[id]!);
    const room = 5;
    expect(all.length).toBeGreaterThan(room);
    const r = claim12h(withCap(at, room), seed);
    expect(r.result.equips).toHaveLength(room);
    expect(r.result.meta?.['overflow']).toBe(all.length - room);
    expect(Object.keys(r.state.equipment)).toHaveLength(room);
    const extra: Record<string, number> = {};
    for (const eq of all.slice(room)) for (const x of dismantleValue(eq, ctx.content.equipment)) extra[x.item] = (extra[x.item] ?? 0) + x.qty;
    expect(extra['bui_tinhluyen']).toBeGreaterThan(0);
    for (const item of ['bui_tinhluyen', 'vang']) {
      const got = qty(r.result.reward, item);
      const base = qty(wide.result.reward, item);
      expect(got).toBe(base + (extra[item] ?? 0));
      expect(r.state.items[item]).toBe((at.items[item] ?? 0) + got);
    }
    // Kho đã đầy từ trước: mọi món đều tràn.
    const full = claim12h(withCap(at, 0), seed);
    expect(full.result.equips).toBeUndefined();
    expect(full.result.meta?.['overflow']).toBe(all.length);
  });

  it('đá không âm, không vật phẩm nào âm, đá cộng đúng vào kho', () => {
    const { state } = setup();
    const at = withCleared(state, stageOfChapter(5));
    for (let seed = 1; seed <= 20; seed++) {
      const r = claim12h(at, seed);
      const s = qty(r.result.reward, ENHANCE_STONE_ITEM);
      expect(s).toBeGreaterThan(0);
      expect(r.state.items[ENHANCE_STONE_ITEM]).toBe((at.items[ENHANCE_STONE_ITEM] ?? 0) + s);
      expectNoNegative(r.state);
    }
  });

  it('cùng ctx cùng kết quả, state đầu vào không đổi (thường và quảng cáo)', () => {
    const { state } = setup();
    const at = withCleared(state, stageOfChapter(4));
    const before = JSON.stringify(at);
    const a = run(at, { kind: 'claim_idle' }, makeCtx(NOW + H12, 99));
    const b = run(at, { kind: 'claim_idle' }, makeCtx(NOW + H12, 99));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const c = run(at, { kind: 'claim_idle', ad: true }, adCtx(NOW + H12, 99));
    const d = run(at, { kind: 'claim_idle', ad: true }, adCtx(NOW + H12, 99));
    expect(JSON.stringify(c)).toBe(JSON.stringify(d));
    expect(JSON.stringify(at)).toBe(before);
  });
});
