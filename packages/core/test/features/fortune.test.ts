// Xin Xăm: mỗi lệnh thành công, bị chặn, sang ngày; lộc có hiệu lực đúng tới giờ đổi ngày; bản Tết.
import { describe, expect, it } from 'vitest';
import { fortuneData, fortuneSlip } from '@nxt/data';
import type { FortuneLocKind, Reward } from '@nxt/data';
import { fortuneView, idlePreview, isUnlocked, makeCtx, migrate, serverResolved, shopView } from '../../src';
import type { FortuneState, PlayerState } from '../../src';
import { expectNoNegative, mustFail, mustOk, setup, withItems } from '../helpers';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 10:00 giờ Việt Nam. */
const T0 = Date.UTC(2026, 10, 2, 3, 0, 0);
/** 05:00 hôm sau. */
const END = Date.UTC(2026, 10, 2, 22, 0, 0);
const TET1 = Date.UTC(2027, 1, 6, 3, 0, 0);

const at = (cleared = 30, now = T0): PlayerState => {
  const { state } = setup({ now });
  return { ...state, campaign: { ...state.campaign, cleared }, idle: { ...state.idle, lastClaimAt: now } };
};
const ctxAt = (now: number, seed = 7) => makeCtx(now, seed, true);
const gold = (r: Reward) => r.filter(x => x.item === 'vang').reduce((a, x) => a + x.qty, 0);
const view = (s: PlayerState, now: number) => fortuneView(s, { now, content: ctxAt(now).content });

/** Đặt sẵn quẻ hôm nay chờ chọn, lộc thứ nhất là loại kind. */
function waiting(s: PlayerState, kind: FortuneLocKind, n: number, day = '2026-11-02'): PlayerState {
  const f: FortuneState = {
    day, today: [{ id: 'q01', options: [{ kind, n, ...(kind === 'ticket' ? { item: 've_vang' } : {}) }, { kind: 'gold', n: 1 }] }],
    gold: [], book: ['q01'], tet: [], total: 1, streak: 1, lastDay: day, full: false
  };
  return { ...s, fortune: f };
}

describe('fortune_draw', () => {
  it('ra một quẻ, ghi sổ, hai lộc khác loại; chưa mở, rút hai lần thì chặn', () => {
    expect(mustFail(at(3), { kind: 'fortune_draw' }, ctxAt(T0))).toContain('Xin Xăm');
    const r = mustOk(at(), { kind: 'fortune_draw' }, ctxAt(T0));
    const d = r.state.fortune!.today[0]!;
    expect(r.state.fortune).toMatchObject({ day: '2026-11-02', book: [d.id], total: 1, streak: 1 });
    expect(d.options).toHaveLength(2);
    expect(d.options[0]!.kind).not.toBe(d.options[1]!.kind);
    const size = fortuneData.ranks.find(x => x.id === fortuneSlip(d.id)!.rank)!.loc;
    for (const o of d.options) expect(o.n).toBe(size[o.kind]);
    expect(mustFail(r.state, { kind: 'fortune_draw' }, ctxAt(T0 + HOUR))).toContain('Chọn lộc');
    const p = mustOk(r.state, { kind: 'fortune_pick', index: 0 }, ctxAt(T0 + HOUR));
    expect(mustFail(p.state, { kind: 'fortune_draw' }, ctxAt(END - 1))).toContain('mai quay lại');
    expect(view(p.state, END - 1).left).toBe(0);
    expect(view(p.state, END).left).toBe(1);
    expect(serverResolved('fortune_draw')).toBe(true);
  });

  it('chỉ đưa lộc dùng được: ải 6 chỉ có vàng treo máy và vé Kho Bạc', () => {
    for (let seed = 1; seed < 30; seed++) {
      const o = mustOk(at(6), { kind: 'fortune_draw' }, ctxAt(T0, seed)).state.fortune!.today[0]!.options;
      expect(o.map(x => x.kind).sort()).toEqual(['gold', 'ticket']);
      expect(o.find(x => x.kind === 'ticket')!.item).toBe('ve_vang');
    }
  });

  it('không chọn lộc thì sang ngày mất lộc, giữ quẻ và chuỗi; bỏ một ngày thì chuỗi về 1', () => {
    const a = mustOk(at(), { kind: 'fortune_draw' }, ctxAt(T0)).state;
    expect(mustFail(a, { kind: 'fortune_pick', index: 0 }, ctxAt(END))).toContain('Chưa có quẻ');
    const b = mustOk(a, { kind: 'fortune_draw' }, ctxAt(T0 + DAY, 9)).state;
    expect(b.fortune!.streak).toBe(2);
    expect(b.fortune!.book).toContain(a.fortune!.book[0]);
    expect(b.fortune!.today).toHaveLength(1);
    expect(view(b, T0 + 3 * DAY).streak).toBe(0);
    expect(mustOk(b, { kind: 'fortune_draw' }, ctxAt(T0 + 3 * DAY)).state.fortune!.streak).toBe(1);
  });

  it('chuỗi 7 ngày nhận 1 Meme Ticket rồi đếm lại từ 1', () => {
    let s = at();
    for (let i = 0; i < 15; i++) {
      const before = s.items['meme_ticket'] ?? 0;
      const r = mustOk(s, { kind: 'fortune_draw' }, ctxAt(T0 + i * DAY, i + 1));
      s = r.state;
      expect(s.fortune!.streak).toBe((i % 7) + 1);
      expect((s.items['meme_ticket'] ?? 0) - before).toBe(i % 7 === 6 ? 1 : 0);
    }
  });

  it('từ lần thứ 31 chỉ ra quẻ chưa có; đủ 60 quẻ nhận khung đúng một lần, xong trong 90 ngày', () => {
    let s = at();
    let days = 0;
    while (s.fortune?.book.length !== 60) {
      const v = view(s, T0 + days * DAY);
      const r = mustOk(s, { kind: 'fortune_draw' }, ctxAt(T0 + days * DAY, 100 + days));
      if (days >= fortuneData.bookDraws) { expect(v.onlyNew).toBe(true); expect(r.result.meta?.['isNew']).toBe(true); }
      expect(Object.values(v.odds).reduce((a, b) => a + b, 0)).toBeCloseTo(100);
      s = r.state;
      if (++days > 90) throw new Error('quá 90 ngày');
    }
    expect(s.items['khung_que_so']).toBe(1);
    expect(mustOk(s, { kind: 'set_profile', frame: 'que_so' }, ctxAt(T0 + days * DAY)).state.profile.frame).toBe('que_so');
    const more = mustOk(s, { kind: 'fortune_draw' }, ctxAt(T0 + days * DAY));
    expect(more.state.items['khung_que_so']).toBe(1);
  });

  it('tỷ lệ ra sát số in trên màn', () => {
    const n = 4000;
    const hit: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const id = mustOk(at(), { kind: 'fortune_draw' }, ctxAt(T0, i)).state.fortune!.today[0]!.id;
      const rank = fortuneSlip(id)!.rank;
      hit[rank] = (hit[rank] ?? 0) + 1;
    }
    for (const r of fortuneData.ranks) expect(Math.abs((hit[r.id]! / n) * 100 - r.weight)).toBeLessThan(3);
  });
});

describe('fortune_pick', () => {
  it('sai chỉ số, chọn lại đều bị chặn; vé cấp ngay', () => {
    const s = waiting(at(), 'ticket', 2);
    expect(mustFail(s, { kind: 'fortune_pick', index: 2 }, ctxAt(T0))).toContain('Không có lộc');
    const r = mustOk(s, { kind: 'fortune_pick', index: 0 }, ctxAt(T0));
    expect(r.result.reward).toEqual([{ item: 've_vang', qty: 2 }]);
    // Lệnh đầu ngày còn bù vé phát hằng ngày, nên so với cùng lệnh mà chọn lộc vàng.
    const other = mustOk(s, { kind: 'fortune_pick', index: 1 }, ctxAt(T0)).state;
    expect((r.state.items['ve_vang'] ?? 0) - (other.items['ve_vang'] ?? 0)).toBe(2);
    expect(mustFail(r.state, { kind: 'fortune_pick', index: 1 }, ctxAt(T0))).toContain('Chưa có quẻ');
  });
});

describe('Lộc vàng treo máy', () => {
  const lucky = () => mustOk(waiting(at(), 'gold', 20), { kind: 'fortune_pick', index: 0 }, ctxAt(T0)).state;
  const bonusOf = (s: PlayerState, now: number, kind: 'claim_idle' | 'quick_idle' = 'claim_idle') => {
    const { fortune: _, ...bare } = s;
    const plain = gold(mustOk(bare as PlayerState, { kind }, ctxAt(now)).result.reward);
    const r = mustOk(s, { kind }, ctxAt(now));
    const got = gold(r.result.reward);
    expect((r.state.items['vang'] ?? 0) - (s.items['vang'] ?? 0)).toBe(got);
    return { plain, extra: got - plain, state: r.state };
  };

  it('trong hạn cộng đủ phần trăm', () => {
    const b = bonusOf(lucky(), T0 + 4 * HOUR);
    expect(b.plain).toBeGreaterThan(0);
    expect(b.extra).toBe(Math.floor(b.plain * 0.2));
  });

  it('chỉ tính phần treo trong lúc lộc còn hạn, trước lúc chọn và sau 05:00 thì không', () => {
    const early = { ...lucky(), idle: { ...at().idle, lastClaimAt: T0 - 4 * HOUR } };
    const a = bonusOf(early, T0 + 4 * HOUR);
    expect(a.extra).toBe(Math.floor(a.plain * 0.2 * 0.5));

    const late = { ...lucky(), idle: { ...at().idle, lastClaimAt: END - 2 * HOUR } };
    const b = bonusOf(late, END + 6 * HOUR);
    expect(b.extra).toBe(Math.floor(b.plain * 0.2 * 0.25));
    expect(b.state.fortune!.gold).toEqual([]);
    expect(bonusOf(b.state, END + 8 * HOUR).extra).toBe(0);
  });

  it('nhận nhanh: còn hạn thì cộng, đúng 05:00 là hết', () => {
    const a = bonusOf(lucky(), END - 1, 'quick_idle');
    expect(a.extra).toBe(Math.floor(a.plain * 0.2));
    expect(bonusOf(lucky(), END, 'quick_idle').extra).toBe(0);
  });
});

describe('Lộc lượt nhận nhanh', () => {
  it('thêm lượt miễn phí ngay cả khi đã dùng lượt trả kim cương, giá các lượt sau như cũ, hết ngày thì mất', () => {
    const base = withItems(at(), { kimcuong: 100_000 });
    const c = ctxAt(T0).content;
    const prices = (s: PlayerState) => {
      const out: number[] = [];
      let cur = s;
      for (;;) {
        const q = idlePreview(cur, T0, c).quick;
        if (q.gem === null) { mustFail(cur, { kind: 'quick_idle' }, ctxAt(T0)); return { out, state: cur }; }
        out.push(q.gem);
        cur = mustOk(cur, { kind: 'quick_idle' }, ctxAt(T0)).state;
        expectNoNegative(cur);
      }
    };
    const normal = prices(base).out;
    let s = base;
    for (let i = 0; i < 2; i++) s = mustOk(s, { kind: 'quick_idle' }, ctxAt(T0)).state;
    s = mustOk({ ...s, fortune: waiting(s, 'quick', 2).fortune }, { kind: 'fortune_pick', index: 0 }, ctxAt(T0)).state;
    expect(prices(s).out).toEqual([0, 0, ...normal.slice(2)]);
    expect(idlePreview(s, END, c).quick.max).toBe(normal.length);
  });
});

describe('Lộc giảm giá cửa hàng', () => {
  it('giá hiện trên màn đúng giá trừ, dùng một lần, chỉ món giá vàng ở cửa hàng vàng, hết ngày thì mất', () => {
    const c = ctxAt(T0).content;
    const base = withItems(at(60), { vang: 10_000_000 });
    const s = mustOk(waiting(base, 'shop', 15), { kind: 'fortune_pick', index: 0 }, ctxAt(T0)).state;
    const before = shopView(base, 'tap_hoa', { now: T0, content: c })!.offers;
    const after = shopView(s, 'tap_hoa', { now: T0, content: c })!.offers;
    after.forEach((o, i) => {
      const cut = o.price.item === 'vang' ? Math.ceil(before[i]!.price.qty * 0.85) : before[i]!.price.qty;
      expect(Math.abs(o.price.qty - cut)).toBeLessThanOrEqual(1);
    });
    const o = after.find(x => x.price.item === 'vang' && (x.left ?? 9) > 0)!;
    const r = mustOk(s, { kind: 'shop_buy', shop: 'tap_hoa', slot: o.slot }, ctxAt(T0));
    expect(s.items['vang']! - r.state.items['vang']!).toBe(o.price.qty);
    const prices = (x: PlayerState, now: number) => shopView(x, 'tap_hoa', { now, content: c })!.offers.map(k => k.price.qty);
    expect(prices(r.state, T0)).toEqual(before.map(k => k.price.qty));
    expect(prices(s, END)).toEqual(prices(base, END));
    expect(mustFail(withItems(s, { vang: 0 }), { kind: 'shop_buy', shop: 'tap_hoa', slot: o.slot }, ctxAt(T0))).toContain('Không đủ');
  });
});

describe('Gieo Quẻ Đầu Năm', () => {
  it('mùng 1 hai lượt, từ Cát trở lên, sổ riêng, không tính vào 60 quẻ; sau mùng 7 về một lượt', () => {
    for (let seed = 1; seed < 40; seed++) {
      const id = mustOk(at(30, TET1), { kind: 'fortune_draw' }, ctxAt(TET1, seed)).state.fortune!.today[0]!.id;
      expect(['dai_cat', 'cat']).toContain(fortuneSlip(id)!.rank);
    }
    let s = at(30, TET1);
    expect(view(s, TET1)).toMatchObject({ tetDay: 1, max: 2, left: 2 });
    expect(view(s, TET1).odds.hung).toBe(0);
    for (let i = 0; i < 2; i++) {
      s = mustOk(s, { kind: 'fortune_draw' }, ctxAt(TET1, i + 3)).state;
      s = mustOk(s, { kind: 'fortune_pick', index: 0 }, ctxAt(TET1)).state;
    }
    const f = s.fortune!;
    expect(f.today[0]!.options[f.today[0]!.picked!]!.kind).not.toBe(f.today[1]!.options[f.today[1]!.picked!]!.kind);
    expect(f).toMatchObject({ book: [], total: 0, streak: 1 });
    expect(f.tet).toHaveLength(2);
    mustFail(s, { kind: 'fortune_draw' }, ctxAt(TET1));
    expect(view(s, TET1 + 6 * DAY).max).toBe(2);
    expect(view(s, TET1 + 7 * DAY)).toMatchObject({ max: 1, tetDay: 0 });
  });
});

describe('save và kinh tế', () => {
  it('save hỏng được dọn, save lành giữ nguyên', () => {
    const good = mustOk(at(), { kind: 'fortune_draw' }, ctxAt(T0)).state;
    expect(migrate(JSON.parse(JSON.stringify(good)), T0).fortune).toEqual(good.fortune);
    const bad = { ...good, fortune: { day: 5, today: [{ id: 'la' }, null], gold: [{ n: 900, from: 0, until: 9e15 }, 'x'], book: ['q01', 'q01', 'la'], total: -3, streak: 99, full: 'co' } };
    const f = migrate(JSON.parse(JSON.stringify(bad)), T0).fortune!;
    expect(f).toMatchObject({ day: '', today: [], book: ['q01'], tet: [], total: 1, streak: 7, full: false });
    expect(f.gold).toEqual([{ n: 20, from: 0, until: DAY }]);
    expect(migrate({ ...JSON.parse(JSON.stringify(good)), fortune: 'x' }, T0).fortune).toBeUndefined();
  });

  it('lộc trung bình mỗi ngày nhỏ: vàng treo máy dưới 12 phần trăm, dưới 1,5 vé', () => {
    const avg = (k: FortuneLocKind) => fortuneData.ranks.reduce((a, r) => a + (r.weight * r.loc[k]) / 100, 0);
    expect(avg('gold')).toBeLessThan(12);
    expect(avg('shop')).toBeLessThan(12);
    expect(avg('ticket')).toBeLessThan(1.5);
    expect(avg('quick')).toBeLessThan(1.5);
    expect(isUnlocked('fortune', at(6), ctxAt(T0).content)).toBe(true);
  });
});
