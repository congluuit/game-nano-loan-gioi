// Mở khóa tính năng theo ải đã qua: isUnlocked, unlockStage, unlockLabel, newlyUnlocked.
import { describe, expect, it } from 'vitest';
import { isUnlocked, newlyUnlocked, unlockLabel, unlockStage } from '../src';
import type { PlayerState } from '../src';
import { setup } from './helpers';

const withCleared = (state: PlayerState, cleared: number): PlayerState => ({ ...state, campaign: { ...state.campaign, cleared } });

describe('mở khóa tính năng', () => {
  it('tính năng mở sẵn (ải 0) mở cho người mới', () => {
    const { state, ctx } = setup();
    for (const id of ['campaign', 'formation', 'heroes', 'idle'] as const) {
      expect(unlockStage(id, ctx.content)).toBe(0);
      expect(isUnlocked(id, state, ctx.content)).toBe(true);
      expect(unlockLabel(id, ctx.content)).toBe('');
    }
  });

  it('isUnlocked theo campaign.cleared >= stage của unlocks.json', () => {
    const { state, ctx } = setup();
    for (const f of ctx.content.unlocks.features) {
      if (f.stage === 0) continue;
      expect(isUnlocked(f.id, withCleared(state, f.stage - 1), ctx.content), f.id).toBe(false);
      expect(isUnlocked(f.id, withCleared(state, f.stage), ctx.content), f.id).toBe(true);
    }
    expect(isUnlocked('summon', state, ctx.content)).toBe(false);
    // Người mới: Chiêu Mộ dời về ải 4.
    expect(isUnlocked('summon', withCleared(state, 3), ctx.content)).toBe(false);
    expect(isUnlocked('summon', withCleared(state, 4), ctx.content)).toBe(true);
  });

  it('unlockLabel ghi nhãn chương-ải của ải mở khóa', () => {
    const { ctx } = setup();
    expect(unlockLabel('summon', ctx.content)).toBe('Mở ở ải 1-4');
    expect(unlockLabel('equipment', ctx.content)).toBe('Mở ở ải 1-10');
    expect(unlockLabel('tower', ctx.content)).toBe('Mở ở ải 2-10');
    expect(unlockLabel('artifact', ctx.content)).toBe('Mở ở ải 10-30');
  });

  it('newlyUnlocked trả tính năng mở trong (before, after], theo thứ tự unlocks.json', () => {
    const { ctx } = setup();
    expect(newlyUnlocked(1, 3, ctx.content).map(f => f.id)).toEqual(['quests']);
    // các mốc của ải 10 cũ dàn ra: Chiêu Mộ 4, nhận nhanh 8, Kho trang bị 10, quảng cáo nhân đôi 12, Pass 14.
    expect(newlyUnlocked(3, 4, ctx.content).map(f => f.id)).toEqual(['summon']);
    expect(newlyUnlocked(7, 8, ctx.content).map(f => f.id)).toEqual(['idle_quick']);
    expect(newlyUnlocked(9, 10, ctx.content).map(f => f.id)).toEqual(['equipment']);
    expect(newlyUnlocked(10, 10, ctx.content)).toEqual([]);
    expect(newlyUnlocked(10, 14, ctx.content).map(f => f.id)).toEqual(['pass', 'idle_ad']);
    expect(newlyUnlocked(14, 14, ctx.content)).toEqual([]);
    expect(newlyUnlocked(0, 30, ctx.content).map(f => f.id)).toEqual(['summon', 'quests', 'codex', 'events', 'fortune', 'shop', 'equipment', 'pass', 'idle_quick', 'idle_ad', 'dungeon_gold', 'puzzle', 'dungeon_exp', 'friends', 'world_chat', 'referral', 'meme_shop', 'elite']);
    // Thắng ải cũ (cleared không đổi) không thông báo gì.
    expect(newlyUnlocked(40, 40, ctx.content)).toEqual([]);
  });
});
