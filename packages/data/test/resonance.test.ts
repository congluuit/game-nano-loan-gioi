// Cộng Hưởng Thiên Thư: dữ liệu hợp lệ, số ô theo chương.
import { describe, expect, it } from 'vitest';
import { resonanceData, resonanceMaxSlots, resonanceNextSlots, resonanceSlotCount, validateResonance } from '../src';

describe('resonance.json', () => {
  it('validateResonance sạch', () => {
    expect(validateResonance(resonanceData)).toEqual([]);
  });

  it('số ô theo chương', () => {
    expect(resonanceSlotCount(3)).toBe(0);
    expect(resonanceSlotCount(4)).toBe(3);
    expect(resonanceSlotCount(8)).toBe(5);
    expect(resonanceSlotCount(12)).toBe(8);
    expect(resonanceMaxSlots()).toBe(8);
    expect(resonanceNextSlots(4)).toEqual({ chapter: 8, count: 5 });
    expect(resonanceNextSlots(12)).toBeNull();
  });
});
