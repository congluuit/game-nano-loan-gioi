// Trang phục: màu tuyệt kỹ, Thiên Mệnh theo ultRamp của skin. Tướng không mặc không đổi gì; sự kiện đổi màu, dải
// mà dữ liệu gốc giữ nguyên; dải đổi trong phạm vi withRampOverride, lớp mực giữ nguyên.
import { describe, expect, it } from 'vitest';
import { skinData } from '@nxt/data';
import { RAMP_NAMES, rampV, withRampOverride } from './material/ramps';
import { rampAt, skinTone, toneLevel } from './skinTone';
import type { FxEvent } from './types';
import tamquoc from './skills/tamquoc.json';

const hexN = (h: string) => parseInt(h.slice(1), 16);

describe('skinTone', () => {
  it('không skin, skin lạ thì không có tone (màu gốc)', () => {
    expect(skinTone(undefined)).toBeUndefined();
    expect(skinTone(null)).toBeUndefined();
    expect(skinTone('khong_co_skin')).toBeUndefined();
  });

  it('mọi skin có tone và dải riêng đăng ký được', () => {
    for (const s of skinData.skins) {
      const t = skinTone(s.id)!;
      expect(t.ramp).toBe(`skin_${s.id}`);
      expect(RAMP_NAMES).toContain(t.ramp);
      expect(skinTone(s.id)).toBe(t);
    }
  });

  it('màu tra theo độ sáng trên 4 màu của skin', () => {
    const s = skinData.skins.find(x => x.id === 'lu_bo_chu_re')!;
    const t = skinTone(s.id)!;
    expect(t.color(0xffffff)).toBe(hexN(s.ultRamp[3]));
    expect(t.color(0x000000)).toBe(hexN(s.ultRamp[0]));
    expect(t.hex('#ffffff')).toBe(s.ultRamp[3]);
    // Màu tuyệt kỹ gốc của Lữ Bố (#ff4d2e) rơi vào nấc ba (vàng đồng của áo cưới), không còn đỏ cam.
    expect(toneLevel(0xff4d2e)).toBeGreaterThan(0.6);
    expect(t.color(0xff4d2e)).toBe(rampAt(s.ultRamp, toneLevel(0xff4d2e)));
    expect(t.color(0xff4d2e)).not.toBe(0xff4d2e);
  });

  it('sự kiện đổi màu, dải; chữ, khung hình, lớp mực giữ nguyên; dữ liệu gốc không đổi', () => {
    const t = skinTone('lu_bo_chu_re')!;
    const ev: FxEvent = {
      t: 0, fx: 'burst', color: '#ff4d2e', color2: '#ffe0b0', ramp: 'fire', frame: 'fire', text: '#ffffff' as string,
      params: { fire: 'ember', mode: 'xoay' },
      projectile: { kind: 'fireball', muzzle: [{ t: 0, fx: 'burst', color: '#ffffff' }] }
    } as FxEvent;
    const copy = JSON.parse(JSON.stringify(ev));
    const out = t.event(ev);
    expect(ev).toEqual(copy);
    expect(out).not.toBe(ev);
    expect(out.color).toBe(t.hex('#ff4d2e'));
    expect(out.color2).toBe(t.hex('#ffe0b0'));
    expect(out.ramp).toBe(t.ramp);
    expect(out.frame).toBe('fire');
    expect(out.text).toBe('#ffffff');
    expect((out.params as Record<string, unknown>).fire).toBe(t.ramp);
    expect((out.params as Record<string, unknown>).mode).toBe('xoay');
    expect(out.projectile!.muzzle![0]!.color).toBe(t.hex('#ffffff'));
    // Cache, và sự kiện con đã đổi (muzzle đi qua FxStage.run lần nữa) không đổi lần hai.
    expect(t.event(ev)).toBe(out);
    expect(t.event(out)).toBe(out);
    expect(t.event(out.projectile!.muzzle![0]!)).toBe(out.projectile!.muzzle![0]);
    expect(t.event({ t: 0, fx: 'mat', ramp: 'ink' } as FxEvent).ramp).toBe('ink');
  });

  it('đổi được mọi sự kiện tuyệt kỹ, Siêu Việt của Lữ Bố mà không lỗi', () => {
    const t = skinTone('lu_bo_chu_re')!;
    const skills = (tamquoc as unknown as { skills: Record<string, { timeline?: FxEvent[]; timelineV2?: FxEvent[] }> }).skills;
    for (const id of ['lb_ult', 'lb_tc']) {
      for (const ev of [...(skills[id]?.timeline ?? []), ...(skills[id]?.timelineV2 ?? [])]) {
        const out = t.event(ev);
        expect(out.fx).toBe(ev.fx);
        expect(out.t).toBe(ev.t);
        if (ev.ramp && ev.ramp !== 'ink') expect(out.ramp).toBe(t.ramp);
      }
    }
  });

  it('withRampOverride đổi mọi dải trừ mực, ra khỏi phạm vi thì như cũ', () => {
    const t = skinTone('na_tra_ruoc_den')!;
    const fire = rampV('fire'), ink = rampV('ink'), skin = rampV(t.ramp);
    expect(fire).not.toBe(skin);
    withRampOverride(t.ramp, () => {
      expect(rampV('fire')).toBe(skin);
      expect(rampV('tq_xich')).toBe(skin);
      expect(rampV('ink')).toBe(ink);
    });
    expect(rampV('fire')).toBe(fire);
  });
});
