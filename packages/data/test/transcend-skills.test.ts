import { describe, expect, it } from 'vitest';
import { validateContent } from '@nxt/sim';
import type { SkillDef } from '@nxt/sim';
import { content, heroOrder } from '../src';
import { damageRatio, effectShape as shape, upgradedUlt } from '../scripts/transcend-lib';

// Chiêu Siêu Việt: kỹ năng thứ 4, mỗi SSR một chiêu riêng. Từ tướng UR có sẵn chiêu này
// (Chiêu Thiên Mệnh), nên các luật dưới áp cho cả SSR và UR.

const heroes = heroOrder.map(id => content.heroes[id]!);
const ssr = heroes.filter(h => h.rarity === 'SSR' || h.rarity === 'UR');

describe('Chiêu Siêu Việt', () => {
  it('dữ liệu hợp lệ', () => {
    expect(validateContent(content)).toEqual([]);
  });

  it('đủ 29 SSR và 10 UR có chiêu, R và SR không có', () => {
    // Mùa 2: thêm Hằng Nga, Thân Công Báo, Ông Táo.
    expect(ssr.length).toBe(39);
    for (const h of ssr) expect(h.transcend, h.id).toBeDefined();
    for (const h of heroes) if (h.rarity !== 'SSR' && h.rarity !== 'UR') expect(h.transcend, h.id).toBeUndefined();
    for (const id of Object.keys(content.heroes)) if (content.heroes[id]!.monster) expect(content.heroes[id]!.transcend).toBeUndefined();
  });

  it('id theo tuyệt kỹ đổi đuôi _ult thành _tc, không trùng chiêu nào', () => {
    const all = new Set<string>();
    const add = (s: SkillDef | undefined) => { if (s) all.add(s.id); };
    for (const h of Object.values(content.heroes)) {
      add(h.basic); add(h.ultimate);
      for (const ph of h.phases ?? []) { add(ph.basic); add(ph.ultimate); }
    }
    const seen = new Set<string>();
    for (const h of ssr) {
      const t = h.transcend!;
      expect(h.ultimate!.id.endsWith('_ult'), h.id).toBe(true);
      expect(t.id).toBe(h.ultimate!.id.replace(/_ult$/, '_tc'));
      expect(all.has(t.id), t.id).toBe(false);
      expect(seen.has(t.id), t.id).toBe(false);
      seen.add(t.id);
    }
  });

  it('tên hai dòng, chữ không gạch dài, hồi chiêu 10 đến 16 giây', () => {
    for (const h of ssr) {
      const t = h.transcend!;
      expect(t.name.length, h.id).toBeGreaterThan(2);
      expect(t.sub?.length ?? 0, h.id).toBeGreaterThan(5);
      expect(t.name).not.toBe(h.ultimate!.name);
      for (const s of [t.name, t.sub!]) expect(/[–—]|--/.test(s), s).toBe(false);
      expect(t.vfx.length, h.id).toBeGreaterThan(0);
      expect(t.anim?.length ?? 0, h.id).toBeGreaterThan(0);
      const cd = t.cooldown ?? content.progression.transcendSkill!.cooldown;
      expect(cd, h.id).toBeGreaterThanOrEqual(10);
      expect(cd, h.id).toBeLessThanOrEqual(16);
    }
  });

  it('hiệu ứng khác tuyệt kỹ, sát thương không vượt tuyệt kỹ', () => {
    for (const h of ssr) {
      const t = h.transcend!;
      const ult = upgradedUlt(h);
      expect(shape(t.effects), h.id).not.toBe(shape(ult));
      expect(shape(t.effects), h.id).not.toBe(shape(h.ultimate!.effects));
      // Sát thương ước lượng (hệ số nhân số địch trúng) không quá 90% tuyệt kỹ; tuyệt kỹ không gây sát thương (Tư Mã Ý) thì bỏ.
      const r = damageRatio(h);
      if (r !== null) expect(r, h.id).toBeLessThanOrEqual(0.9);
    }
  });

  it('không có hai chiêu Siêu Việt cùng bộ hiệu ứng', () => {
    const shapes = ssr.map(h => shape(h.transcend!.effects));
    expect(new Set(shapes).size).toBe(shapes.length);
  });
});
