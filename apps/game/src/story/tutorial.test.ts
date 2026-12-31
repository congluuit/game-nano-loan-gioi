// Tutorial người mới (tutorial.ts): bước Xếp trận phải làm được với đội của save mới; mở thẳng ở reveal.
import { describe, expect, it } from 'vitest';
import { heroes, newbie } from '@nxt/data';
import { freshState } from '@nxt/core';
import { AD_INTRO_STEPS, TUTORIAL, firstTutorialStep, nextTutorialStep } from './tutorial';

describe('Tutorial người mới', () => {
  it('bước formation_place: save mới đã đứng đủ tướng trên sân, bước dạy đổi chỗ tướng có sẵn chứ không đặt từ dải dưới', () => {
    const s = freshState(Date.UTC(2026, 10, 5));
    const owned = Object.keys(s.heroes);
    const onField = new Set(s.lineups.campaign.map(x => x.heroId));
    // Đội save mới khớp newbie.json: mọi tướng sở hữu đều đứng sẵn, sân còn ô trống để đổi chỗ.
    expect(s.lineups.campaign).toEqual(newbie.lineup);
    expect(owned.every(id => onField.has(id))).toBe(true);
    expect(s.lineups.campaign.length).toBeLessThan(9);
    const step = TUTORIAL.find(x => x.id === 'formation_place')!;
    expect(step.await).toEqual({ kind: 'formation', action: 'place' });
    const text = [step.hint ?? '', ...step.lines.map(l => l.text)].join(' ');
    expect(text).not.toMatch(/dải dưới/);
    // Tướng được gọi tên trong gợi ý phải đang đứng trên sân.
    const named = [...onField].filter(id => step.hint!.includes(heroes[id]!.name));
    expect(named.length).toBeGreaterThan(0);
  });

  it('Bỏ ba bước quảng cáo thì mở ở reveal, save cũ dừng ở bước quảng cáo đi tiếp tới reveal', () => {
    const ids = TUTORIAL.map(s => s.id);
    for (const id of AD_INTRO_STEPS) expect(ids).toContain(id);
    expect(firstTutorialStep(AD_INTRO_STEPS).id).toBe('reveal');
    for (const id of AD_INTRO_STEPS) expect(nextTutorialStep(id, AD_INTRO_STEPS)?.id).toBe('reveal');
  });

  it('sau nhận rương là bước nâng tướng, bước cuối của tutorial gốc, chờ lên cấp ở màn chi tiết tướng', () => {
    const ids = TUTORIAL.map(s => s.id);
    expect(ids.indexOf('hero_levelup')).toBe(ids.indexOf('idle_claim') + 1);
    expect(nextTutorialStep('idle_claim', AD_INTRO_STEPS)?.id).toBe('hero_levelup');
    expect(nextTutorialStep('hero_levelup', AD_INTRO_STEPS)).toBeUndefined();
    const step = TUTORIAL.find(s => s.id === 'hero_levelup')!;
    expect(step.await).toEqual({ kind: 'hero', action: 'level_up' });
    // Làm sáng theo thứ tự: nút Lên cấp (chi tiết), thẻ tướng (lưới), thẻ Tướng ở thanh đáy (Nhà); ba màn đó là đúng bước.
    expect(step.targets?.map(t => t.id)).toEqual(['[data-testid="hd-levelup"]', '[data-testid="heroes-grid"] [data-testid^="hero-"]', '[data-testid="to-heroes"]']);
    expect(step.screens).toEqual(['home', 'heroes', 'hero_detail']);
    for (const t of step.targets ?? []) expect((t.hint ?? '').length).toBeLessThanOrEqual(40);
  });

  it('Từ reveal trở đi không còn nhắc khung quảng cáo hay đoạn rút chốt vừa chơi', () => {
    const from = TUTORIAL.findIndex(s => s.id === 'reveal');
    const reveal = TUTORIAL[from]!;
    expect(reveal.lines.map(l => l.text).join(' ')).not.toMatch(/quảng cáo|rút chốt|mini game/i);
    for (const s of TUTORIAL.slice(from)) {
      const text = [s.hint ?? '', ...s.lines, ...(s.after ?? []), ...(s.afterLose ?? [])].map(x => (typeof x === 'string' ? x : x.text)).join(' ');
      expect(text, s.id).not.toMatch(/hết quảng cáo|khung quảng cáo|vừa rút|vẫn còn/i);
    }
  });
});
