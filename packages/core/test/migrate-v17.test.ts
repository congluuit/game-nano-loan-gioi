// V17: nhánh guild, legal, account. Save v16 không có ba nhánh thì nhận nhánh rỗng; dữ liệu hỏng bị ép về miền.
import { describe, expect, it } from 'vitest';
import { freshState, migrate, STATE_VERSION } from '../src';

const NOW = Date.UTC(2026, 10, 4, 3);

describe('migrate v17', () => {
  it('save v16 nhận nhánh guild, legal, account rỗng', () => {
    const v16 = { ...freshState(NOW), v: 16 } as Record<string, unknown>;
    delete v16['guild'];
    delete v16['legal'];
    delete v16['account'];
    const s = migrate(v16, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.guild).toEqual(freshState(NOW).guild);
    expect(s.legal).toEqual({ version: 0, at: 0, birthYear: 0 });
    expect(s.account).toEqual({ importedAt: 0, importFlags: [] });
  });

  it('giữ liên kết bang hợp lệ, ép chức lạ về member, bỏ tên khi không có bang', () => {
    const s = migrate({ ...freshState(NOW), guild: { id: 'g1', name: 'Bang Láo', role: 'boss', joinedAt: 5, contributed: ['vang', 'vang', 3] } }, NOW);
    expect(s.guild).toMatchObject({ id: 'g1', name: 'Bang Láo', role: 'member', joinedAt: 5, contributed: ['vang'] });
    const none = migrate({ ...freshState(NOW), guild: { id: '', name: 'x', role: 'leader' } }, NOW);
    expect(none.guild).toMatchObject({ id: '', name: '', role: '' });
  });

  it('phiên trận guild_boss giữ qua migrate', () => {
    const session = { id: 'b1', spec: { mode: 'guild_boss', boss: 'x' }, seed: 7, at: NOW, expiresAt: NOW + 1000 };
    const s = migrate({ ...freshState(NOW), battle: { session, seq: 1, rejects: 0 } }, NOW);
    expect(s.battle.session?.spec).toEqual({ mode: 'guild_boss', boss: 'x' });
  });
});
