// Chụp bảng sang D1 (objects/board-snapshot.ts): kỳ đang mở chỉ ghi board_periods, từng hạng chỉ chụp khi đã chốt (sửa sau duyệt).
import { describe, expect, it } from 'vitest';
import type { BoardEntry } from '@nxt/core';
import { writeSnapshot } from '../src/objects/board-snapshot';

function fakeDb() {
  const batches: string[][] = [];
  const db = {
    prepare: (sql: string) => ({ sql, bind() { return this; } }),
    batch: async (stmts: { sql: string }[]) => { batches.push(stmts.map(s => s.sql)); return []; }
  } as unknown as D1Database;
  return { db, batches };
}

const entries: BoardEntry[] = [{ rank: 1, playerId: 'a', name: 'A', score: 10, at: 1 }, { rank: 2, playerId: 'b', name: 'B', score: 5, at: 2 }];

describe('writeSnapshot', () => {
  it('kỳ đang mở: một câu board_periods, không đụng board_snapshots', async () => {
    const { db, batches } = fakeDb();
    await writeSnapshot(db, 'gate', '43', entries, { updatedAt: 1, closedAt: 0, takenAt: 2 });
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(1);
    expect(batches[0]![0]).toContain('board_periods');
  });

  it('kỳ đã chốt: xóa rồi chèn từng hạng, rồi board_periods', async () => {
    const { db, batches } = fakeDb();
    await writeSnapshot(db, 'gate', '43', entries, { updatedAt: 1, closedAt: 3, takenAt: 4 });
    expect(batches[0]![0]).toContain('DELETE FROM board_snapshots');
    expect(batches[0]![1]).toContain('INSERT INTO board_snapshots');
    expect(batches[0]!.at(-1)).toContain('board_periods');
  });
});
