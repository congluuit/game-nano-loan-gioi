// Soát tiếng Linh Thú: đủ âm cho 5 con ba pha và 6 tiếng màn nuôi, sinh ra không câm, không vượt đỉnh, hàm gọi không lỗi.
import { describe, expect, it } from 'vitest';
import { generate } from './gen';
import { SOUND_IDS, SOUNDS } from './sounds';
import type { SoundId } from './sounds';
import { PET_IDS, petKey, petSfx, petSoundId, petUiSfx, petUiSoundId } from './pet';
import type { PetPhase, PetUiKind } from './pet';

const PHASES: PetPhase[] = ['enter', 'cast', 'impact'];
const UI: PetUiKind[] = ['feed', 'level', 'star', 'hatch', 'hatch_open', 'collect'];

describe('tiếng Linh Thú', () => {
  it('mỗi id có nhãn và công thức', () => {
    const ids = [...PET_IDS.flatMap(p => PHASES.map(ph => petSoundId(p, ph)!)), ...UI.map(petUiSoundId)];
    expect(ids.length).toBe(21);
    expect(SOUND_IDS.filter(id => SOUNDS[id].group === 'pet').sort()).toEqual([...ids].sort());
  });

  it('sinh ra không câm, không vượt đỉnh', () => {
    for (const id of SOUND_IDS.filter(i => SOUNDS[i].group === 'pet')) {
      for (const buf of generate(id).data) {
        let peak = 0;
        for (const x of buf) {
          expect(Number.isFinite(x), id).toBe(true);
          peak = Math.max(peak, Math.abs(x));
        }
        expect(peak, id).toBeGreaterThan(0.05);
        expect(peak, id).toBeLessThanOrEqual(1);
      }
    }
  }, 30000);

  it('nhận id chiêu, id lạ thì im', () => {
    expect(petKey('pet_kim_quy')).toBe('kim_quy');
    expect(petSoundId('pet_ho_bao', 'impact')).toBe('pt_ho_hit');
    expect(petSoundId('meo', 'cast')).toBeNull();
  });

  it('chạm chiêu to hơn lấy đà, hàm gọi không lỗi khi chưa có âm thanh', () => {
    for (const p of PET_IDS) {
      expect(SOUNDS[petSoundId(p, 'impact') as SoundId].db).toBeGreaterThan(SOUNDS[petSoundId(p, 'cast') as SoundId].db);
      for (const ph of PHASES) expect(() => petSfx(p, ph)).not.toThrow();
    }
    expect(petSfx('meo', 'enter')).toBe(false);
    for (const k of UI) expect(() => petUiSfx(k)).not.toThrow();
  });
});
