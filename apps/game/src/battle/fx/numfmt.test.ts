import { describe, expect, it } from 'vitest';
import { fmtBattle, splitBattleNumber } from './numfmt';

describe('fmtBattle', () => {
  it('giữ đủ chữ số dưới 10.000', () => {
    expect(fmtBattle(0)).toBe('0');
    expect(fmtBattle(816)).toBe('816');
    expect(fmtBattle(1931)).toBe('1.931');
    expect(fmtBattle(9999)).toBe('9.999');
  });
  it('rút gọn 3 chữ số có nghĩa với đơn vị', () => {
    expect(fmtBattle(45_200)).toBe('45,2 Nghìn');
    expect(fmtBattle(12_000)).toBe('12 Nghìn');
    expect(fmtBattle(452_000)).toBe('452 Nghìn');
    expect(fmtBattle(4_520_000)).toBe('4,52 Triệu');
    expect(fmtBattle(4_500_000)).toBe('4,5 Triệu');
    expect(fmtBattle(2_130_000_000)).toBe('2,13 Tỷ');
  });
  it('làm tròn chạm 1000 thì lên đơn vị', () => {
    expect(fmtBattle(999_700)).toBe('1 Triệu');
  });
  it('tách phần số và đơn vị', () => {
    expect(splitBattleNumber(-45_200)).toEqual({ num: '-45,2', unit: 'Nghìn' });
  });
});
