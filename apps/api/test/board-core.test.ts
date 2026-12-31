// BoardCore (logic của SeasonLeaderboard) chạy bằng vitest thường với store trong bộ nhớ: sắp hạng, hòa điểm, đẩy khỏi top,
// đấu trường giảm điểm, near, nạp lại từ storage, chốt kỳ hai lần, view cho route.
import { describe, expect, it } from 'vitest';
import { freshState } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { petData, petPower } from '@nxt/data';
import { BoardCore } from '../src/objects/board-core';
import { boardEntryOf } from '../src/objects/hooks/leaderboard';
import type { BoardMeta, BoardRow, BoardStore, BoardSubmit } from '../src/objects/board-core';

class MemoryBoardStore implements BoardStore {
  rows = new Map<string, string>();
  meta: Partial<BoardMeta> = {};
  loadRows(): BoardRow[] { return [...this.rows.values()].map(j => JSON.parse(j) as BoardRow); }
  saveRow(row: BoardRow): void { this.rows.set(row.playerId, JSON.stringify(row)); }
  deleteRow(playerId: string): void { this.rows.delete(playerId); }
  loadMeta(): Partial<BoardMeta> { return { ...this.meta }; }
  saveMeta(meta: BoardMeta): void { this.meta = { ...meta }; }
}

const T0 = 1_800_000_000_000;
const e = (playerId: string, score: number, at = T0, extra: Partial<BoardSubmit> = {}): BoardSubmit => ({ playerId, name: `Tên ${playerId}`, score, at, ...extra });
const ids = (list: { playerId: string }[]) => list.map(x => x.playerId);

describe('BoardCore', () => {
  it('sắp theo điểm giảm dần, hòa điểm thì ai đạt trước đứng trên; hạng trả về từ 1', () => {
    const b = new BoardCore(new MemoryBoardStore(), 'max', 10);
    expect(b.submit(e('a', 10, T0 + 5), T0)).toBe(1);
    expect(b.submit(e('b', 30, T0 + 9), T0)).toBe(1);
    expect(b.submit(e('c', 10, T0 + 1), T0)).toBe(2);
    expect(b.submit(e('d', 20, T0 + 3), T0)).toBe(2);
    expect(ids(b.top(10))).toEqual(['b', 'd', 'c', 'a']);
    expect(b.top(10).map(x => x.rank)).toEqual([1, 2, 3, 4]);
    expect(b.top(2).length).toBe(2);
    expect(b.rankOf('a')).toMatchObject({ rank: 4, score: 10, name: 'Tên a' });
    expect(b.rankOf('khong')).toBeNull();
  });

  it('mode max: chỉ nâng khi cao hơn, điểm thấp hơn hay bằng chỉ làm mới tên, avatar, khung', () => {
    const store = new MemoryBoardStore();
    const b = new BoardCore(store, 'max', 10);
    b.submit(e('a', 50, T0, { power: 900 }), T0);
    b.submit(e('b', 40, T0), T0);
    expect(b.submit(e('a', 30, T0 + 10, { name: 'Đổi Tên', avatar: 'av2', power: 100 }), T0 + 10)).toBe(1);
    expect(b.rankOf('a')).toMatchObject({ score: 50, at: T0, name: 'Đổi Tên', avatar: 'av2', power: 900 });
    expect(b.submit(e('b', 60, T0 + 20), T0 + 20)).toBe(1);
    expect(b.rankOf('b')).toMatchObject({ rank: 1, score: 60, at: T0 + 20 });
    expect(b.info.updatedAt).toBe(T0 + 20);
  });

  it('bảng đầy: người mới không vượt người cuối thì không vào, vượt thì người cuối bị đẩy ra khỏi bộ nhớ và storage', () => {
    const store = new MemoryBoardStore();
    const b = new BoardCore(store, 'max', 3);
    b.submit(e('a', 30), T0);
    b.submit(e('b', 20), T0);
    b.submit(e('c', 10, T0 + 1), T0);
    // Bằng điểm người cuối nhưng đạt sau: không vào.
    expect(b.submit(e('d', 10, T0 + 2), T0)).toBeNull();
    expect(b.count).toBe(3);
    // Bằng điểm mà đạt trước: vào, c bị đẩy.
    expect(b.submit(e('e', 10, T0), T0)).toBe(3);
    expect(ids(b.top(10))).toEqual(['a', 'b', 'e']);
    expect(store.rows.has('c')).toBe(false);
    expect(b.submit(e('f', 99), T0)).toBe(1);
    expect(ids(b.top(10))).toEqual(['f', 'a', 'b']);
    expect([...store.rows.keys()].sort()).toEqual(['a', 'b', 'f']);
  });

  it('mode set (đấu trường): đặt đúng điểm, giảm được và tụt hạng; điểm giữ nguyên thì giữ at', () => {
    const b = new BoardCore(new MemoryBoardStore(), 'set', 10);
    b.submit(e('a', 1500, T0), T0);
    b.submit(e('b', 1400, T0 + 1), T0);
    b.submit(e('c', 1400, T0 + 2), T0);
    expect(b.submit(e('a', 1380, T0 + 10), T0 + 10)).toBe(3);
    expect(b.rankOf('a')).toMatchObject({ score: 1380, at: T0 + 10 });
    // c nộp lại cùng điểm sau này: không mất chỗ so với người đạt sau.
    b.submit(e('d', 1400, T0 + 5), T0 + 5);
    expect(b.submit(e('c', 1400, T0 + 50, { power: 1234 }), T0 + 50)).toBe(2);
    expect(b.rankOf('c')).toMatchObject({ at: T0 + 2, power: 1234 });
    expect(ids(b.top(10))).toEqual(['b', 'c', 'd', 'a']);
  });

  it('từ chối dữ liệu sai: thiếu id, điểm âm hay không hữu hạn; cắt tên dài, bỏ team rỗng', () => {
    const b = new BoardCore(new MemoryBoardStore(), 'max', 10);
    expect(b.submit(e('', 10), T0)).toBeNull();
    expect(b.submit(e('a', -1), T0)).toBeNull();
    expect(b.submit(e('a', Number.NaN), T0)).toBeNull();
    expect(b.submit(e('a', Infinity), T0)).toBeNull();
    expect(b.submit(e('a', 5, T0, { name: 'x'.repeat(100), team: [] }), T0)).toBe(1);
    expect(b.rankOf('a')!.name.length).toBe(24);
    expect(b.team('a')).toBeNull();
  });

  it('around: n người mỗi bên, kẹp ở đầu và cuối bảng', () => {
    const b = new BoardCore(new MemoryBoardStore(), 'max', 100);
    for (let i = 0; i < 20; i++) b.submit(e(`p${i}`, 100 - i), T0);
    expect(ids(b.around('p10', 2))).toEqual(['p8', 'p9', 'p10', 'p11', 'p12']);
    expect(ids(b.around('p0', 2))).toEqual(['p0', 'p1', 'p2']);
    expect(ids(b.around('p19', 1))).toEqual(['p18', 'p19']);
    expect(b.around('khong', 2)).toEqual([]);
  });

  it('near: người có điểm gần nhất, bỏ exclude, bằng khoảng cách thì người điểm cao trước; trả theo hạng', () => {
    const b = new BoardCore(new MemoryBoardStore(), 'set', 100);
    for (const [id, s] of [['a', 2000], ['b', 1600], ['c', 1520], ['d', 1500], ['e', 1480], ['f', 1200], ['g', 900]] as const) b.submit(e(id, s), T0);
    expect(ids(b.near(1500, 3, ['d']))).toEqual(['b', 'c', 'e']);
    // 1490: e cách 10, d cách 10 (bằng nhau, d điểm cao hơn lấy trước), c cách 30.
    expect(ids(b.near(1490, 2, []))).toEqual(['d', 'e']);
    expect(ids(b.near(1490, 3, []))).toEqual(['c', 'd', 'e']);
    // Ngoài hai đầu.
    expect(ids(b.near(5000, 2, []))).toEqual(['a', 'b']);
    expect(ids(b.near(0, 2, ['g']))).toEqual(['e', 'f']);
    expect(b.near(1500, 0, [])).toEqual([]);
    expect(b.near(1500, 50, []).length).toBe(7);
    expect(b.near(1500, 3, []).map(x => x.rank)).toEqual([3, 4, 5]);
  });

  it('team: đội gửi kèm điểm cùng tên và lực chiến; không có đội thì null', () => {
    const b = new BoardCore(new MemoryBoardStore(), 'set', 10);
    const team = [{ heroId: 'quan_vu', cell: 1, level: 30 }];
    b.submit(e('a', 1000, T0, { power: 5000, team }), T0);
    b.submit(e('b', 900), T0);
    expect(b.team('a')).toEqual({ playerId: 'a', name: 'Tên a', power: 5000, team });
    expect(b.team('b')).toBeNull();
    expect(b.team('khong')).toBeNull();
  });

  it('Linh Thú gửi kèm đội giữ qua nạp lại và trả ở team; hỏng hay không có đội thì bỏ, cấp kẹp theo trần sao', () => {
    const store = new MemoryBoardStore();
    const b = new BoardCore(store, 'set', 10);
    const team = [{ heroId: 'quan_vu', cell: 1, level: 30 }];
    b.submit(e('a', 1000, T0, { power: 5000, team, pet: { petId: 'kim_quy', level: 30, star: 2 } }), T0);
    b.submit(e('b', 900, T0, { team, pet: { petId: 'khong_co', level: 1, star: 1 } }), T0);
    b.submit(e('c', 800, T0, { pet: { petId: 'ho_bao', level: 1, star: 1 } }), T0);
    b.submit(e('d', 700, T0, { team, pet: { petId: 'ho_bao', level: 999, star: 1 } }), T0);
    expect(b.team('a')).toEqual({ playerId: 'a', name: 'Tên a', power: 5000, team, pet: { petId: 'kim_quy', level: 30, star: 2 } });
    expect(b.team('b')!.pet).toBeUndefined();
    expect(b.team('c')).toBeNull();
    expect(b.team('d')!.pet).toEqual({ petId: 'ho_bao', level: 40, star: 1 });
    const again = new BoardCore(store, 'set', 10);
    expect(again.team('a')!.pet).toEqual({ petId: 'kim_quy', level: 30, star: 2 });
  });

  it('boardEntryOf gửi Linh Thú đang mang kèm đội, power cộng petPower; không mang thì như cũ', () => {
    const s0 = freshState(T0);
    const base = boardEntryOf(s0, 'p', 10, 'campaign', T0);
    expect(base.team?.length).toBeGreaterThan(0);
    expect('pet' in base).toBe(false);
    const pet = { petId: petData.order[0]!, level: 20, star: 2 };
    const s1: PlayerState = { ...s0, pets: { owned: { [pet.petId]: { level: pet.level, star: pet.star } }, active: pet.petId } };
    const withPet = boardEntryOf(s1, 'p', 10, 'campaign', T0);
    expect(withPet.pet).toEqual(pet);
    expect(withPet.power).toBe(base.power! + petPower(pet.petId, pet.level, pet.star));
  });

  it('hero: tướng lực chiến cao nhất của đội, tính lúc ghi và bù cho dòng cũ lúc nạp; không có đội thì không có', () => {
    const store = new MemoryBoardStore();
    const b = new BoardCore(store, 'set', 10);
    const team = [
      { heroId: 'quan_vu', cell: 1, level: 10, star: 1 },
      { heroId: 'lu_bo', cell: 4, level: 80, star: 5 },
      { heroId: 'khong_co_tuong_nay', cell: 7, level: 999 }
    ];
    b.submit(e('a', 1000, T0, { team, hero: 'gia_mao' }), T0);
    b.submit(e('b', 900), T0);
    expect(b.rankOf('a')?.hero).toBe('lu_bo');
    expect(b.rankOf('b')?.hero).toBeUndefined();
    // Dòng lưu từ trước khi có trường hero.
    const old = JSON.parse(store.rows.get('a')!) as BoardRow;
    delete old.hero;
    store.rows.set('a', JSON.stringify(old));
    expect(new BoardCore(store, 'set', 10).top(1)[0]?.hero).toBe('lu_bo');
  });

  it('nạp lại từ storage: thứ hạng, hồ sơ, meta giữ nguyên; size nhỏ đi thì cắt người cuối', () => {
    const store = new MemoryBoardStore();
    const b = new BoardCore(store, 'max', 10);
    for (let i = 0; i < 6; i++) b.submit(e(`p${i}`, 10 * (i % 3), T0 + i, { avatar: `av${i}` }), T0 + 100);
    const before = b.top(10);
    const again = new BoardCore(store, 'max', 10);
    expect(again.top(10)).toEqual(before);
    expect(again.info).toEqual(b.info);
    const small = new BoardCore(store, 'max', 4);
    expect(small.top(10)).toEqual(before.slice(0, 4));
    expect(store.rows.size).toBe(4);
  });

  it('close: chốt một lần, bảng chỉ đọc, gọi lại trả cùng danh sách và closedAt không đổi', () => {
    const store = new MemoryBoardStore();
    const b = new BoardCore(store, 'max', 10);
    b.submit(e('a', 10), T0);
    b.submit(e('b', 20), T0);
    const first = b.close(T0 + 1000);
    expect(ids(first)).toEqual(['b', 'a']);
    expect(b.info.closedAt).toBe(T0 + 1000);
    expect(b.submit(e('c', 99), T0 + 2000)).toBeNull();
    expect(b.submit(e('a', 99), T0 + 2000)).toBeNull();
    expect(b.close(T0 + 3000)).toEqual(first);
    expect(b.info.closedAt).toBe(T0 + 1000);
    // Chốt bền qua lần dựng lại.
    const again = new BoardCore(store, 'max', 10);
    expect(again.info.closedAt).toBe(T0 + 1000);
    expect(again.submit(e('c', 99), T0)).toBeNull();
    again.markSettled(T0 + 4000);
    again.markSettled(T0 + 5000);
    expect(new BoardCore(store, 'max', 10).info.settledAt).toBe(T0 + 4000);
  });

  it('view: top hiển thị, me, around chỉ khi tôi ngoài top hiển thị', () => {
    const b = new BoardCore(new MemoryBoardStore(), 'max', 100);
    for (let i = 0; i < 30; i++) b.submit(e(`p${i}`, 1000 - i), T0 + i);
    const inTop = b.view('p3', 10, 2);
    expect(inTop.top.length).toBe(10);
    expect(inTop.me).toMatchObject({ rank: 4, playerId: 'p3' });
    expect(inTop.around).toBeUndefined();
    expect(inTop.count).toBe(30);
    const out = b.view('p20', 10, 2);
    expect(out.me?.rank).toBe(21);
    expect(ids(out.around!)).toEqual(['p18', 'p19', 'p20', 'p21', 'p22']);
    const none = b.view('khong', 10, 2);
    expect(none.me).toBeNull();
    expect(none.around).toBeUndefined();
  });

  it('dirty và snapshotAt: ghi làm bẩn, chụp xong sạch', () => {
    const b = new BoardCore(new MemoryBoardStore(), 'max', 10);
    expect(b.info.dirty).toBe(false);
    b.submit(e('a', 1), T0);
    expect(b.info.dirty).toBe(true);
    b.markSnapshot(T0 + 1);
    expect(b.info).toMatchObject({ dirty: false, snapshotAt: T0 + 1 });
    // Không đổi gì (điểm thấp hơn, cùng hồ sơ): không bẩn.
    b.submit(e('a', 0), T0 + 2);
    expect(b.info.dirty).toBe(false);
  });
});
