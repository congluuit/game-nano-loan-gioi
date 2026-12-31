import { heroOrder, petData } from '@nxt/data';
import { describe, expect, it } from 'vitest';
import { decodeTeam, encodeTeam, TEAM_CODE_ERRORS, TEAM_CODE_HEROES, TEAM_CODE_LENGTH, TEAM_CODE_PETS } from '../../src';

const team = [
  { heroId: 'lu_bo', cell: 0 }, { heroId: 'tao_thao', cell: 2 }, { heroId: 'ong_tao', cell: 4 },
  { heroId: 'vo_tong', cell: 6 }, { heroId: 'gia_cat_luong', cell: 8 }
];
const sorted = (s: typeof team) => [...s].sort((a, b) => a.cell - b.cell);

describe('Mã Trận', () => {
  it('bảng số tướng và Linh Thú: đủ, không trùng, 90 tướng đầu đứng yên', () => {
    for (const id of heroOrder) expect(TEAM_CODE_HEROES, `thêm ${id} vào CUỐI bảng`).toContain(id);
    for (const id of petData.order) expect(TEAM_CODE_PETS, `thêm ${id} vào CUỐI bảng`).toContain(id);
    expect(new Set(TEAM_CODE_HEROES).size).toBe(TEAM_CODE_HEROES.length);
    expect(TEAM_CODE_PETS.slice(0, 5)).toEqual(['ho_bao', 'than_dieu', 'coc_vang', 'hao_thien_khuyen', 'kim_quy']);
    expect(TEAM_CODE_HEROES.slice(0, 90)).toMatchSnapshot();
  });

  it('mã 20 ký tự, giải ra đúng đội, không phụ thuộc thứ tự xếp', () => {
    const code = encodeTeam(team, 'kim_quy')!;
    expect(code).toHaveLength(TEAM_CODE_LENGTH);
    expect(code).toMatch(/^NXA[A-HJ-NP-Z2-9]{17}$/);
    expect(encodeTeam([...team].reverse(), 'kim_quy')).toBe(code);
    expect(decodeTeam(code)).toEqual({ ok: true, team: { slots: sorted(team), petId: 'kim_quy' } });
  });

  it('mọi tướng, mọi ô, đội thiếu người đều khứ hồi được', () => {
    TEAM_CODE_HEROES.forEach((heroId, i) => {
      const slots = [{ heroId, cell: i % 9 }];
      expect(decodeTeam(encodeTeam(slots)!)).toEqual({ ok: true, team: { slots } });
    });
  });

  it('dán cả câu, chữ thường, có dấu cách vẫn đọc được', () => {
    const code = encodeTeam(team)!;
    for (const s of [`Đội tôi đây: ${code} nhé sếp`, code.toLowerCase(), `${code.slice(0, 8)} ${code.slice(8)}`, `lynx ${code}`]) {
      expect(decodeTeam(s).ok, s).toBe(true);
    }
  });

  it('sai một ký tự bất kỳ sau phần đầu đều bị chặn', () => {
    const code = encodeTeam(team, 'ho_bao')!;
    for (let i = 3; i < code.length; i++) {
      for (const c of 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') {
        if (c === code[i]) continue;
        expect(decodeTeam(code.slice(0, i) + c + code.slice(i + 1)), `${i}${c}`).toMatchObject({ ok: false, error: TEAM_CODE_ERRORS.broken });
      }
    }
  });

  it('mã trống, cụt, bản mới hơn báo lời riêng', () => {
    const code = encodeTeam(team)!;
    expect(decodeTeam('chào sếp')).toEqual({ ok: false, error: TEAM_CODE_ERRORS.none });
    expect(decodeTeam(code.slice(0, 12))).toEqual({ ok: false, error: TEAM_CODE_ERRORS.broken });
    expect(decodeTeam(`NXB${code.slice(3)}`)).toEqual({ ok: false, error: TEAM_CODE_ERRORS.newer });
  });

  it('đội trống, quái, ô ngoài lưới không ra mã', () => {
    expect(encodeTeam([])).toBeNull();
    expect(encodeTeam([{ heroId: 'khong_co', cell: 0 }])).toBeNull();
    expect(encodeTeam([{ heroId: 'lu_bo', cell: 9 }])).toBeNull();
  });
});
