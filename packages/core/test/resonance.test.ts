// Cộng Hưởng Thiên Thư: resonance_set đặt, dời, thay, gỡ; Năm Trụ và cấp nhận được; heroInput.
// Số liệu đọc từ ctx.content (resonance, unlocks, progression), không chép số trong JSON.
import { describe, expect, it } from 'vitest';
import { heroInput, resonanceLevel, resonanceOpen, resonancePillarLevel, resonancePillars, resonanceView, unlockLabel } from '../src';
import type { HeroState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const C = ctx.content;
const R = C.resonance;
const featureStage = C.unlocks.features.find(f => f.id === R.feature)!.stage;
const hero = (h: Partial<HeroState>): HeroState => ({ level: 1, star: 5, awakened: false, transcend: 0, equip: [], artifactLv: 0, ...h });
const pick = (n: number, from = 0) => C.heroOrder.slice(from, from + n);

/** Ải đã qua để chương đang đánh (ải kế tiếp) là chapter. */
function clearedFor(chapter: number): number {
  let s = 0;
  while (s < C.maxStage && C.stageChapter(s + 1) < chapter) s++;
  return s;
}

// Năm Trụ cấp 50 đến 54 (sao 5 để không vướng trần cấp), ba khách cấp 1 đủ sao, một khách thiếu sao.
const PILLARS = pick(R.pillars);
const [G1, G2, G3, LOW] = pick(4, R.pillars) as [string, string, string, string];
const BASE_LV = 50;

function save(opts: { cleared?: number; resonance?: string[]; heroes?: Record<string, Partial<HeroState>> } = {}): PlayerState {
  const heroes: Record<string, HeroState> = {};
  PILLARS.forEach((id, i) => { heroes[id] = hero({ level: BASE_LV + i }); });
  for (const id of [G1, G2, G3]) heroes[id] = hero({});
  heroes[LOW] = hero({ star: R.minStar - 1 });
  for (const [id, h] of Object.entries(opts.heroes ?? {})) heroes[id] = hero({ ...heroes[id], ...h });
  return {
    ...fresh, heroes,
    campaign: { ...fresh.campaign, cleared: opts.cleared ?? featureStage },
    resonance: opts.resonance ?? []
  };
}

describe('resonance_set: điều kiện', () => {
  it('tính năng chưa mở thì từ chối bằng chữ khóa', () => {
    const s = save({ cleared: featureStage - 1 });
    expect(resonanceOpen(s, C)).toBe(0);
    expect(mustFail(s, { kind: 'resonance_set', slot: 0, heroId: G1 }, ctx)).toBe(unlockLabel(R.feature, C));
  });

  it('ô ngoài số ô đang mở, ô âm, ô lẻ đều bị từ chối', () => {
    const s = save();
    const open = resonanceOpen(s, C);
    expect(open).toBeGreaterThan(0);
    expect(mustFail(s, { kind: 'resonance_set', slot: open, heroId: G1 }, ctx)).toContain('chưa mở');
    mustFail(s, { kind: 'resonance_set', slot: -1, heroId: G1 }, ctx);
    mustFail(s, { kind: 'resonance_set', slot: 0.5, heroId: G1 }, ctx);
    mustOk(s, { kind: 'resonance_set', slot: open - 1, heroId: G1 }, ctx);
  });

  it('số ô tăng theo chương đang đánh', () => {
    const [first, second] = R.slots;
    expect(resonanceOpen(save({ cleared: clearedFor(first!.chapter) }), C)).toBe(first!.count);
    const later = save({ cleared: clearedFor(second!.chapter) });
    if (second!.chapter <= C.stageChapter(C.maxStage)) {
      expect(resonanceOpen(later, C)).toBe(second!.count);
      mustOk(later, { kind: 'resonance_set', slot: second!.count - 1, heroId: G1 }, ctx);
    }
  });

  it('chưa sở hữu, dưới minStar, là một trong Năm Trụ thì từ chối', () => {
    const s = save();
    const stranger = C.heroOrder.find(id => !s.heroes[id])!;
    expect(mustFail(s, { kind: 'resonance_set', slot: 0, heroId: stranger }, ctx)).toContain('Chưa sở hữu');
    expect(mustFail(s, { kind: 'resonance_set', slot: 0, heroId: LOW }, ctx)).toContain(`${R.minStar} sao`);
    expect(resonancePillars(s, C)).toEqual([...PILLARS].reverse());
    expect(mustFail(s, { kind: 'resonance_set', slot: 0, heroId: PILLARS[0]! }, ctx)).toContain('Năm Trụ');
  });

  it('chưa đủ trụ thì không đặt được', () => {
    // Chỉ còn 4 tướng ngoài ô: dời khách ở ô 0 sang ô 1 bị từ chối vì thiếu một trụ.
    const s = save({ resonance: [G1] });
    const heroes = { ...s.heroes };
    delete heroes[PILLARS[0]!];
    delete heroes[G2];
    delete heroes[G3];
    delete heroes[LOW];
    const few: PlayerState = { ...s, heroes };
    expect(resonancePillars(few, C).length).toBe(R.pillars - 1);
    expect(resonancePillarLevel(few, C)).toBe(0);
    expect(resonanceLevel(few, G1, C)).toBeNull();
    expect(mustFail(few, { kind: 'resonance_set', slot: 1, heroId: G1 }, ctx)).toContain(`${R.pillars}`);
  });
});

describe('resonance_set: đặt, dời, thay, gỡ', () => {
  it('đặt: tướng nhận cấp thấp nhất Năm Trụ, cấp lưu giữ nguyên, meta level', () => {
    const r = mustOk(save(), { kind: 'resonance_set', slot: 0, heroId: G1 }, ctx);
    expect(r.state.resonance).toEqual([G1]);
    expect(r.result.meta?.['level']).toBe(BASE_LV);
    expect(resonanceLevel(r.state, G1, C)).toBe(BASE_LV);
    expect(r.state.heroes[G1]!.level).toBe(1);
    expect(resonanceView(r.state, ctx).candidates).not.toContain(G1);
    expectNoNegative(r.state);
  });

  it('đặt vào ô 2 khi ô 0, 1 trống: lưu theo chỉ số ô với chuỗi rỗng là ô trống', () => {
    const r = mustOk(save(), { kind: 'resonance_set', slot: 2, heroId: G1 }, ctx);
    expect(r.state.resonance).toEqual(['', '', G1]);
    expect(resonanceView(r.state, ctx).slots.slice(0, 3)).toEqual([null, null, G1]);
  });

  it('đặt lại đúng ô đang ở thì từ chối', () => {
    expect(mustFail(save({ resonance: [G1] }), { kind: 'resonance_set', slot: 0, heroId: G1 }, ctx)).toContain('đã ở ô này');
  });

  it('dời: tướng đang ở ô khác chuyển sang, ô cũ trống', () => {
    const r = mustOk(save({ resonance: [G1, G2] }), { kind: 'resonance_set', slot: 2, heroId: G1 }, ctx);
    expect(r.state.resonance).toEqual(['', G2, G1]);
    expect(resonanceLevel(r.state, G1, C)).toBe(BASE_LV);
  });

  it('thay: người đang ở ô ra, về cấp lưu', () => {
    const r = mustOk(save({ resonance: [G1] }), { kind: 'resonance_set', slot: 0, heroId: G2 }, ctx);
    expect(r.state.resonance).toEqual([G2]);
    expect(resonanceLevel(r.state, G1, C)).toBeNull();
    expect(resonanceLevel(r.state, G2, C)).toBe(BASE_LV);
  });

  it('gỡ bằng null: cắt đuôi rỗng, meta là cấp lưu; gỡ ô trống thì từ chối', () => {
    const r = mustOk(save({ resonance: [G1, G2] }), { kind: 'resonance_set', slot: 1, heroId: null }, ctx);
    expect(r.state.resonance).toEqual([G1]);
    expect(r.result.meta?.['level']).toBe(1);
    const r2 = mustOk(save({ resonance: ['', G2] }), { kind: 'resonance_set', slot: 1, heroId: null }, ctx);
    expect(r2.state.resonance).toEqual([]);
    expect(mustFail(save(), { kind: 'resonance_set', slot: 0, heroId: null }, ctx)).toContain('trống');
  });
});

describe('Năm Trụ và cấp Cộng Hưởng', () => {
  it('trụ thấp nhất lên cấp thì tướng trong ô lên theo; heroInput dùng cấp Cộng Hưởng', () => {
    const s = withItems(save({ resonance: [G1] }), { vang: 1e9, kinhnghiem: 1e9 });
    expect(heroInput(s, G1, 0, C).level).toBe(BASE_LV);
    const lowest = PILLARS[0]!;
    const up = mustOk(s, { kind: 'level_up', heroId: lowest }, ctx).state;
    expect(up.heroes[lowest]!.level).toBe(BASE_LV + 1);
    expect(resonancePillarLevel(up, C)).toBe(BASE_LV + 1);
    expect(resonanceLevel(up, G1, C)).toBe(BASE_LV + 1);
    expect(heroInput(up, G1, 0, C).level).toBe(BASE_LV + 1);
    expect(up.heroes[G1]!.level).toBe(1);
    expectNoNegative(up);
  });

  it('gỡ tướng cấp lưu cao khỏi ô thì tướng đó vào Năm Trụ, trụ thấp nhất rơi ra', () => {
    const high = BASE_LV + 20;
    const s = save({ resonance: [G1], heroes: { [G1]: { level: high } } });
    expect(resonancePillars(s, C)).not.toContain(G1);
    expect(resonancePillarLevel(s, C)).toBe(BASE_LV);
    const r = mustOk(s, { kind: 'resonance_set', slot: 0, heroId: null }, ctx);
    const pillars = resonancePillars(r.state, C);
    expect(pillars).toContain(G1);
    expect(pillars).not.toContain(PILLARS[0]);
    expect(resonancePillarLevel(r.state, C)).toBe(BASE_LV + 1);
    expect(r.result.meta?.['level']).toBe(high);
  });

  it('tướng ở ô không lên cấp được, ra khỏi ô thì lên lại được', () => {
    const s = withItems(save({ resonance: [G1] }), { vang: 1e9, kinhnghiem: 1e9 });
    mustFail(s, { kind: 'level_up', heroId: G1 }, ctx);
    const out = mustOk(s, { kind: 'resonance_set', slot: 0, heroId: null }, ctx).state;
    mustOk(out, { kind: 'level_up', heroId: G1 }, ctx);
  });
});
