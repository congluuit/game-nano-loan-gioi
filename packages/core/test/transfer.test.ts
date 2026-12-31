// Truyền Công: lệnh hero_transfer và transferPreview.
// Số liệu đọc từ ctx.content (progression, resonance, unlocks), không chép số trong JSON.
import { describe, expect, it } from 'vitest';
import { EQUIP_SLOTS, equipSlotIndex, mergeReward } from '@nxt/data';
import type { EquipSlot, Reward } from '@nxt/data';
import { addEquips, factionLineupKey, levelCap, lineupOf, makeCtx, resetRefund, rollEquip, slotOf, transferPreview } from '../src';
import type { EquipState, HeroState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup } from './helpers';

const { state: fresh, ctx } = setup();
const C = ctx.content;
const P = C.progression;
const A = 'lu_bo';
const B = 'luu_bi';
const ITEMS = ['vang', 'kinhnghiem', 'da_dotpha'];

const hero = (h: Partial<HeroState>): HeroState => ({ level: 1, star: 5, awakened: false, transcend: 0, equip: [], artifactLv: 0, ...h });
const B_CTX = makeCtx(NOW, 7, true);
const item = (slot: EquipSlot, plus = 0): EquipState => ({ ...rollEquip({ tier: 1, source: 'dev', rarity: 'rare', set: 'vanphong', slot }, B_CTX), plus });

/** Save có A, B (và heroes thêm), A mặc đủ 4 món, B mặc một Vũ Khí, kho có thêm một món chưa mặc. */
function save(a: Partial<HeroState>, b: Partial<HeroState>, extra: Record<string, Partial<HeroState>> = {}): PlayerState {
  const heroes: Record<string, HeroState> = { ...fresh.heroes, [A]: hero(a), [B]: hero(b) };
  for (const [id, h] of Object.entries(extra)) heroes[id] = hero(h);
  let s: PlayerState = { ...fresh, heroes, items: {}, equipment: {}, resonance: [] };
  const r = addEquips(s, [...EQUIP_SLOTS.map((slot, i) => item(slot, i + 1)), item(EQUIP_SLOTS[0]!, 9), item(EQUIP_SLOTS[1]!)]);
  s = r.state;
  EQUIP_SLOTS.forEach((_, i) => { s = mustOk(s, { kind: 'equip', heroId: A, equipId: r.ids[i]! }, ctx).state; });
  return mustOk(s, { kind: 'equip', heroId: B, equipId: r.ids[EQUIP_SLOTS.length]! }, ctx).state;
}

/** owner và HeroState.equip trỏ về nhau, đúng ô. */
function expectOwners(s: PlayerState) {
  for (const [id, eq] of Object.entries(s.equipment)) {
    if (eq.owner !== null) expect(s.heroes[eq.owner]!.equip[equipSlotIndex(slotOf(eq, C.equipment))], id).toBe(id);
  }
  for (const [hid, h] of Object.entries(s.heroes)) {
    h.equip.forEach((id, i) => { if (id && i < EQUIP_SLOTS.length) expect(s.equipment[id]!.owner, `${hid} ô ${i}`).toBe(hid); });
  }
}

const slots = (s: PlayerState, id: string) => EQUIP_SLOTS.map((_, i) => s.heroes[id]!.equip[i] ?? null);
const qty = (r: Reward, it: string) => mergeReward(r).find(x => x.item === it)?.qty ?? 0;
/** Tổng quy đổi: resetRefund hai tướng cộng kho. */
const total = (s: PlayerState, it: string) => qty(resetRefund(s.heroes[A]!.level, P), it) + qty(resetRefund(s.heroes[B]!.level, P), it) + (s.items[it] ?? 0);

describe('hero_transfer: từ chối', () => {
  const s = save({ level: 50 }, { level: 10 });
  const notOwned = C.heroOrder.find(id => !s.heroes[id] && !C.sim.heroes[id]!.monster)!;

  it('chưa sở hữu, không có, cùng tướng', () => {
    expect(mustFail(s, { kind: 'hero_transfer', from: A, to: notOwned }, ctx)).toMatch(/Chưa sở hữu/);
    expect(mustFail(s, { kind: 'hero_transfer', from: notOwned, to: A }, ctx)).toMatch(/Chưa sở hữu/);
    expect(mustFail(s, { kind: 'hero_transfer', from: A, to: 'khong_co' }, ctx)).toMatch(/Không có tướng/);
    expect(mustFail(s, { kind: 'hero_transfer', from: A, to: A }, ctx)).toMatch(/khác/);
  });

  it('ở ô Cộng Hưởng đang mở: báo gỡ trước, cả hai phía', () => {
    const featureStage = C.unlocks.features.find(f => f.id === C.resonance.feature)!.stage;
    const r = { ...s, campaign: { ...s.campaign, cleared: featureStage }, resonance: [B] };
    expect(mustFail(r, { kind: 'hero_transfer', from: A, to: B }, ctx)).toMatch(/Gỡ khỏi ô Cộng Hưởng/);
    expect(mustFail(r, { kind: 'hero_transfer', from: B, to: A }, ctx)).toMatch(/Gỡ khỏi ô Cộng Hưởng/);
    expect(transferPreview(r, A, B, C)).toMatchObject({ ok: false, reason: expect.stringMatching(/Cộng Hưởng/) });
  });

  it('cùng cấp và không ai mặc đồ thì không có gì để truyền', () => {
    const t = { ...fresh, heroes: { ...fresh.heroes, [A]: hero({ level: 5 }), [B]: hero({ level: 5 }) }, equipment: {} };
    expect(mustFail(t, { kind: 'hero_transfer', from: A, to: B }, ctx)).toMatch(/không có gì/);
  });
});

describe('hero_transfer: đổi chéo', () => {
  it('đổi cấp và 4 ô đồ, owner khớp, giữ sao, thức tỉnh, Siêu Việt, ascended, Bảo Vật', () => {
    const s = save({ level: 50, star: 5, awakened: true, transcend: 2, artifactLv: 3, ascended: true }, { level: 12, star: 4 });
    const r = mustOk(s, { kind: 'hero_transfer', from: A, to: B }, ctx);
    const a = r.state.heroes[A]!, b = r.state.heroes[B]!;
    expect([a.level, b.level]).toEqual([12, 50]);
    expect(slots(r.state, A)).toEqual(slots(s, B));
    expect(slots(r.state, B)).toEqual(slots(s, A));
    expect(a).toMatchObject({ star: 5, awakened: true, transcend: 2, artifactLv: 3, ascended: true });
    expect(b).toMatchObject({ star: 4, awakened: false, transcend: 0, artifactLv: 0 });
    expect(r.result).toMatchObject({ reward: [], cost: [], meta: { fromLevel: 12, toLevel: 50, lineups: 0 } });
    // Món giữ nguyên cường hóa.
    for (const id of slots(s, A)) if (id) expect(r.state.equipment[id]!.plus).toBe(s.equipment[id]!.plus);
    expectOwners(r.state);
  });

  it('vượt trần: về trần, hoàn đúng resetRefund(cấp nhận) trừ resetRefund(trần), tổng quy đổi không đổi', () => {
    const lowStar = 1;
    const cap = levelCap(lowStar, P);
    const s = save({ level: cap + 25, star: 6 }, { level: 7, star: lowStar });
    const r = mustOk(s, { kind: 'hero_transfer', from: A, to: B }, ctx);
    expect(r.state.heroes[B]!.level).toBe(cap);
    expect(r.state.heroes[A]!.level).toBe(7);
    for (const it of ITEMS) {
      expect(qty(r.result.reward, it)).toBe(qty(resetRefund(cap + 25, P), it) - qty(resetRefund(cap, P), it));
      expect(r.state.items[it] ?? 0).toBe(qty(r.result.reward, it));
      expect(total(r.state, it)).toBe(total(s, it));
    }
    expect(qty(r.result.reward, 'vang')).toBeGreaterThan(0);
    expect(r.result.meta).toMatchObject({ fromLevel: 7, toLevel: cap });
    expectNoNegative(r.state);
    const pv = transferPreview(s, A, B, C);
    expect(pv).toMatchObject({ ok: true, reason: null, refund: r.result.reward });
    expect(pv.to).toMatchObject({ level: 7, newLevel: cap, cap, capped: true });
    expect(pv.from).toMatchObject({ level: cap + 25, newLevel: 7, capped: false });
  });

  it('chạy hai lần đổi ngược về như cũ (trừ phần đã hoàn khi vượt trần)', () => {
    const s = save({ level: 33 }, { level: 18 });
    const once = mustOk(s, { kind: 'hero_transfer', from: A, to: B }, ctx).state;
    const twice = mustOk(once, { kind: 'hero_transfer', from: B, to: A }, ctx).state;
    expect(twice).toEqual(s);

    const cap = levelCap(1, P);
    const t = save({ level: cap + 10, star: 6 }, { level: 3, star: 1 });
    const t1 = mustOk(t, { kind: 'hero_transfer', from: A, to: B }, ctx);
    const t2 = mustOk(t1.state, { kind: 'hero_transfer', from: A, to: B }, ctx).state;
    expect(t2.heroes[A]!.level).toBe(cap);
    expect(t2.heroes[B]!.level).toBe(3);
    expect(t2.equipment).toEqual(t.equipment);
    expect(t2.heroes[A]!.equip).toEqual(t.heroes[A]!.equip);
    for (const it of ITEMS) expect(total(t2, it)).toBe(total(t, it));
  });
});

describe('hero_transfer: đội hình', () => {
  const faction = C.sim.heroes[A]!.faction;
  const sameFaction = C.heroOrder.find(id => id !== A && C.sim.heroes[id]!.faction === faction && !C.sim.heroes[id]!.monster)!;
  const otherFaction = C.heroOrder.find(id => C.sim.heroes[id]!.faction !== faction && !C.sim.heroes[id]!.monster)!;
  const OTHER = C.heroOrder.find(id => ![A, sameFaction, otherFaction].includes(id) && !C.sim.heroes[id]!.monster)!;

  function withTeams(to: string): PlayerState {
    const s = save({ level: 40 }, { level: 5 }, { [to]: { level: 2 } });
    return {
      ...s,
      lineups: {
        ...s.lineups,
        campaign: [{ heroId: A, cell: 4 }, { heroId: OTHER, cell: 1 }],
        boss: [{ heroId: A, cell: 2 }, { heroId: to, cell: 7 }],
        tower: [{ heroId: A, cell: 0 }]
      },
      tower: { ...s.tower, factionLineups: { [faction]: [{ heroId: A, cell: 3 }] } }
    };
  }

  it('lineups true: thay from bằng to cùng ô ở đội chưa có to, đội đã có to giữ nguyên', () => {
    const s = withTeams(sameFaction);
    const r = mustOk(s, { kind: 'hero_transfer', from: A, to: sameFaction, lineups: true }, ctx);
    expect(lineupOf(r.state, 'campaign')).toEqual([{ heroId: sameFaction, cell: 4 }, { heroId: OTHER, cell: 1 }]);
    expect(lineupOf(r.state, 'tower')).toEqual([{ heroId: sameFaction, cell: 0 }]);
    expect(lineupOf(r.state, 'boss')).toEqual(s.lineups.boss);
    expect(lineupOf(r.state, factionLineupKey(faction))).toEqual([{ heroId: sameFaction, cell: 3 }]);
    expect(r.result.meta).toMatchObject({ lineups: 3 });
    // Không chọn thì đội giữ nguyên.
    const n = mustOk(s, { kind: 'hero_transfer', from: A, to: sameFaction }, ctx);
    expect(n.state.lineups).toEqual(s.lineups);
    expect(n.state.tower).toEqual(s.tower);
  });

  it('đội Tháp Phe khác phe giữ nguyên, có ghi chú', () => {
    const s = withTeams(otherFaction);
    const r = mustOk(s, { kind: 'hero_transfer', from: A, to: otherFaction, lineups: true }, ctx);
    expect(lineupOf(r.state, factionLineupKey(faction))).toEqual([{ heroId: A, cell: 3 }]);
    expect(lineupOf(r.state, 'campaign')[0]).toEqual({ heroId: otherFaction, cell: 4 });
    const pv = transferPreview(s, A, otherFaction, C);
    expect(pv.lineups.map(l => l.key).sort()).toEqual(['campaign', 'tower']);
    expect(pv.lineupNote).toMatch(/Tháp Phe/);
  });

  it('tướng nhận đang đi công tác: vẫn truyền, không thay vào đội', () => {
    const s0 = withTeams(sameFaction);
    const run = { id: 'x:0:0', mission: C.expedition.missions[0]!.id, offer: 0, heroes: [sameFaction], hours: 1, startAt: NOW, endsAt: NOW + 3600000, reward: [], met: false };
    const s: PlayerState = { ...s0, lineups: { ...s0.lineups, boss: [] }, expeditions: { ...s0.expeditions, runs: [run] } };
    const r = mustOk(s, { kind: 'hero_transfer', from: A, to: sameFaction, lineups: true }, ctx);
    expect(r.state.lineups).toEqual(s.lineups);
    expect(r.state.heroes[sameFaction]!.level).toBe(40);
    expect(transferPreview(s, A, sameFaction, C).lineupNote).toMatch(/công tác/);
  });
});

describe('transferPreview', () => {
  it('khớp kết quả lệnh: cấp, đồ, lực chiến sau tăng ở bên nhận cấp cao', () => {
    const s = save({ level: 60 }, { level: 2 });
    const pv = transferPreview(s, A, B, C);
    const r = mustOk(s, { kind: 'hero_transfer', from: A, to: B }, ctx);
    expect(pv.ok).toBe(true);
    expect(pv.from!.newEquip).toEqual(slots(r.state, A));
    expect(pv.to!.newEquip).toEqual(slots(r.state, B));
    expect(pv.to!.newLevel).toBe(r.state.heroes[B]!.level);
    expect(pv.refund).toEqual([]);
    expect(pv.to!.powerAfter).toBeGreaterThan(pv.to!.powerBefore);
    expect(pv.from!.powerAfter).toBeLessThan(pv.from!.powerBefore);
  });

  it('chặn: ok false, có lý do; tướng không hợp lệ thì from, to null', () => {
    const s = save({ level: 10 }, { level: 2 });
    expect(transferPreview(s, A, A, C)).toMatchObject({ ok: false, from: null, to: null });
    expect(transferPreview(s, A, 'khong_co', C).reason).toMatch(/Không có tướng/);
  });
});

// Truyền Công không mất, không sinh tài nguyên. Quét nhiều cặp sao, cấp (có vượt trần), Siêu Việt, Thăng UR,
// Bảo Vật, đồ ở cả hai bên, cả lineups true; mỗi lần so trước và sau:
//   - tổng quy đổi cấp (resetRefund hai tướng cộng kho) từng vật phẩm bằng nhau, vật phẩm khác trong kho không đổi;
//   - kho trang bị giữ đúng các món, mỗi món giữ nguyên mọi trường trừ owner, owner chỉ đổi giữa hai tướng;
//   - sao, thức tỉnh, Siêu Việt, Thăng UR, cấp Bảo Vật của từng tướng giữ nguyên;
//   - tổng cấp hai tướng không tăng, chỉ giảm đúng phần đã hoàn khi vượt trần.
describe('hero_transfer: không mất tài nguyên', () => {
  const STARS = [1, 3, 5, 6, 10];
  const ALL_ITEMS = (s: PlayerState) => new Set([...Object.keys(s.items), ...ITEMS]);

  function check(s: PlayerState, from: string, to: string, lineups: boolean) {
    const r = mustOk(s, { kind: 'hero_transfer', from, to, lineups }, ctx);
    const t = r.state;
    for (const it of ALL_ITEMS(s)) {
      const before = (ITEMS.includes(it) ? qty(resetRefund(s.heroes[from]!.level, P), it) + qty(resetRefund(s.heroes[to]!.level, P), it) : 0) + (s.items[it] ?? 0);
      const after = (ITEMS.includes(it) ? qty(resetRefund(t.heroes[from]!.level, P), it) + qty(resetRefund(t.heroes[to]!.level, P), it) : 0) + (t.items[it] ?? 0);
      expect(after, `${from}->${to} ${it}`).toBe(before);
    }
    expect(Object.keys(t.equipment).sort()).toEqual(Object.keys(s.equipment).sort());
    for (const [id, eq] of Object.entries(s.equipment)) {
      const { owner: o0, ...rest0 } = eq;
      const { owner: o1, ...rest1 } = t.equipment[id]!;
      expect(rest1, id).toEqual(rest0);
      const swap = (o: string | null) => (o === from ? to : o === to ? from : o);
      expect(o1, id).toBe(swap(o0));
    }
    for (const id of [from, to]) {
      const { level: _l0, equip: e0, ...keep0 } = s.heroes[id]!;
      const { level: _l1, equip: e1, ...keep1 } = t.heroes[id]!;
      expect(keep1, id).toEqual(keep0);
      expect(e1.slice(EQUIP_SLOTS.length), `${id} ô ngoài trang bị`).toEqual(e0.slice(EQUIP_SLOTS.length));
    }
    const lv = (x: PlayerState) => x.heroes[from]!.level + x.heroes[to]!.level;
    expect(lv(t)).toBeLessThanOrEqual(lv(s));
    if (r.result.reward.length === 0) expect(lv(t)).toBe(lv(s));
    for (const [hid, h] of Object.entries(s.heroes)) if (hid !== from && hid !== to) expect(t.heroes[hid]).toEqual(h);
    expectOwners(t);
    expectNoNegative(t);
    return t;
  }

  it('mọi cặp sao, cấp, Siêu Việt, Thăng UR, Bảo Vật: tổng trước bằng tổng sau', () => {
    let cases = 0;
    for (const sa of STARS) {
      for (const sb of STARS) {
        const capA = levelCap(sa, P), capB = levelCap(sb, P);
        const a: Partial<HeroState> = { star: sa, level: capA, awakened: sa >= 5, transcend: sa >= 10 ? 3 : 0, artifactLv: sa, ascended: sa >= 6 };
        const b: Partial<HeroState> = { star: sb, level: Math.max(1, Math.floor(capB / 3)), awakened: sb >= 5, transcend: sb >= 10 ? 1 : 0, artifactLv: 0 };
        const s0 = save(a, b);
        const s: PlayerState = { ...s0, items: { vang: 12_345, kinhnghiem: 678, da_dotpha: 9, an_thienmenh: 7, tinhthe_sieuviet: 3 } };
        const t = check(s, A, B, cases % 2 === 0);
        // Đổi ngược ngay: vẫn bảo toàn (phần đã hoàn khi vượt trần nằm trong kho).
        check(t, B, A, false);
        cases++;
      }
    }
    expect(cases).toBe(STARS.length ** 2);
  });
});
