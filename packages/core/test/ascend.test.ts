// Lệnh ascend_hero và luật sau khi thăng.
import { describe, expect, it } from 'vitest';
import { ascendData } from '@nxt/data';
import { apply, ascendStatus, codexPoints, defaultContent, heroInput, migrate, transcendStatus } from '../src';
import type { PlayerState } from '../src';
import { setup } from './helpers';

const content = defaultContent();
// Tướng thăng đầu danh sách (Lục Tốn thay Quan Vũ, Quan Vũ lên UR gacha).
const ID = ascendData.heroes[0]!.heroId;
const AN = ascendData.cost.find(c => c.item === 'an_thienmenh')!.qty;
const GOLD = ascendData.cost.find(c => c.item === 'vang')!.qty;

function ready(): { state: PlayerState; ctx: ReturnType<typeof setup>['ctx'] } {
  const { state, ctx } = setup();
  const h = state.heroes[ID] ?? { level: 1, star: 3, awakened: false, transcend: 0, equip: [null, null, null, null, null], artifactLv: 0 };
  const s: PlayerState = {
    ...state,
    heroes: { ...state.heroes, [ID]: { ...h, star: ascendData.star, awakened: true } },
    items: { ...state.items, an_thienmenh: AN, vang: GOLD + 5 }
  };
  return { state: s, ctx };
}

describe('ascend_hero', () => {
  it('đủ điều kiện thì trừ đúng, đặt ascended, không âm', () => {
    const { state, ctx } = ready();
    const r = apply(state, { kind: 'ascend_hero', heroId: ID }, ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.heroes[ID]!.ascended).toBe(true);
    expect(r.state.items['an_thienmenh'] ?? 0).toBe(0);
    expect(r.state.items['vang']).toBe(5);
    expect(r.result.meta?.['title']).toBe(ascendData.heroes[0]!.title);
    const again = apply(r.state, { kind: 'ascend_hero', heroId: ID }, ctx);
    expect(again.ok).toBe(false);
  });

  it('thiếu Ấn, thiếu sao, chưa thức tỉnh, tướng ngoài danh sách thì từ chối', () => {
    const { state, ctx } = ready();
    const poor = { ...state, items: { ...state.items, an_thienmenh: AN - 1 } };
    expect(apply(poor, { kind: 'ascend_hero', heroId: ID }, ctx).ok).toBe(false);
    const low = { ...state, heroes: { ...state.heroes, [ID]: { ...state.heroes[ID]!, star: ascendData.star - 1 } } };
    expect(apply(low, { kind: 'ascend_hero', heroId: ID }, ctx).ok).toBe(false);
    const sleepy = { ...state, heroes: { ...state.heroes, [ID]: { ...state.heroes[ID]!, awakened: false } } };
    expect(apply(sleepy, { kind: 'ascend_hero', heroId: ID }, ctx).ok).toBe(false);
    expect(apply(state, { kind: 'ascend_hero', heroId: 'lu_bo' }, ctx).ok).toBe(false);
    expect(ascendStatus(state, 'lu_bo', content)).toBeNull();
  });

  it('sau khi thăng: heroInput có ascended, Lục tính hàng UR, Siêu Việt theo luật UR', () => {
    const { state, ctx } = ready();
    const before = codexPoints(state, content);
    expect(heroInput(state, ID, 0, content).ascended).toBeUndefined();
    expect(transcendStatus(state, ID, content)!.skillOpen).toBe(false);
    const r = apply(state, { kind: 'ascend_hero', heroId: ID }, ctx);
    if (!r.ok) throw new Error(r.error);
    expect(heroInput(r.state, ID, 0, content).ascended).toBe(true);
    expect(codexPoints(r.state, content)).toBeGreaterThan(before);
    const tc = transcendStatus(r.state, ID, content)!;
    expect(tc.skillOpen).toBe(true);
    expect(tc.skillUnlock).toBe(0);
  });

  it('save cũ không có trường ascended vẫn nạp và coi là chưa thăng', () => {
    const { state } = ready();
    const old = JSON.parse(JSON.stringify(state)) as PlayerState;
    delete (old.heroes[ID] as { ascended?: boolean }).ascended;
    const m = migrate(old, Date.now());
    expect(ascendStatus(m, ID, content)!.ascended).toBe(false);
  });
});
