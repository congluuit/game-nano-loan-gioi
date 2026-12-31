// Trang phục: VFX riêng của skin. Chiêu có khóa <id>@<skinId> thì dùng khóa đó, không có thì null (chiêu gốc);
// vệt heroes.<skinId> đè vệt của tướng khi mặc, chiêu vẫn đè cuối; không mặc thì như cũ.
import { describe, expect, it } from 'vitest';
import type { SkillDef } from '@nxt/sim';
import { setSkillVfx, skinHasTrail, skinSkillKey, skinVfxKey, trailFor, vfxData } from './library';

const SKIN = 'test_skin_vfx';
const skill = (id: string): SkillDef => ({ id, name: '', vfx: 'slash', color: '#ff4d2e', effects: [] } as unknown as SkillDef);

describe('VFX riêng của skin', () => {
  it('skinVfxKey trả khóa skin khi dữ liệu có, không thì null', () => {
    expect(skinVfxKey('lb_ult', null)).toBeNull();
    expect(skinVfxKey('lb_ult', SKIN)).toBeNull();
    setSkillVfx(skinSkillKey('lb_ult', SKIN), { timeline: [{ t: 0, fx: 'shake', amount: 0.2 }] });
    expect(skinVfxKey('lb_ult', SKIN)).toBe('lb_ult@test_skin_vfx');
    expect(skinVfxKey('lb_basic', SKIN)).toBeNull();
  });

  it('vệt của skin đè vệt tướng, chiêu đè cuối; không mặc thì như cũ', () => {
    const base = trailFor('lu_bo', skill('khong_co_vfx'), 'slash', '#ff4d2e');
    expect(skinHasTrail(SKIN)).toBe(false);
    expect(trailFor('lu_bo', skill('khong_co_vfx'), 'slash', '#ff4d2e', SKIN)).toEqual(base);
    vfxData().heroes[SKIN] = { trail: { color: '#123456', core: '#abcdef' } };
    expect(skinHasTrail(SKIN)).toBe(true);
    const worn = trailFor('lu_bo', skill('khong_co_vfx'), 'slash', '#ff4d2e', SKIN);
    expect(worn.color).toBe('#123456');
    expect(worn.core).toBe('#abcdef');
    setSkillVfx('own_trail_skill', { trail: { color: '#654321' } });
    expect(trailFor('lu_bo', skill('own_trail_skill'), 'slash', '#ff4d2e', SKIN).color).toBe('#654321');
    expect(trailFor('lu_bo', skill('khong_co_vfx'), 'slash', '#ff4d2e')).toEqual(base);
  });
});
