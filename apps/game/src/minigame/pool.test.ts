// Kho màn rút chốt hằng ngày (gen/run-gen.mjs sinh ra): bản đầy đủ hình học cho client (pool/pool.json) và bản gọn
// cho server (packages/data/src/pinpull_pool.json) phải khớp nhau. Không chạy vật lý ở đây vì chậm; muốn kiểm lại
// thứ tự thắng thì chạy lại bộ sinh.
import { describe, expect, it } from 'vitest';
import pool from './pool/pool.json';
import compact from '../../../../packages/data/src/pinpull_pool.json';
import { allOrders } from './simulate';
import type { LevelDef } from './types';

const levels = pool as unknown as LevelDef[];
const server = compact as { id: string; title: string; tier: 1 | 2 | 3; pins: string[]; wins: string[][] }[];

describe('kho màn rút chốt', () => {
  it('đủ 90 màn, 30 dễ, 36 vừa, 24 khó, id p001 tới p090', () => {
    expect(levels).toHaveLength(90);
    expect(server).toHaveLength(90);
    expect(server.filter(s => s.tier === 1)).toHaveLength(30);
    expect(server.filter(s => s.tier === 2)).toHaveLength(36);
    expect(server.filter(s => s.tier === 3)).toHaveLength(24);
    levels.forEach((lv, i) => expect(lv.id).toBe('p' + String(i + 1).padStart(3, '0')));
    expect(new Set(levels.map(l => l.title)).size).toBe(90);
  });

  it('hai file khớp nhau: cùng id, tiêu đề, tập chốt; lời giải nằm trong danh sách thắng', () => {
    levels.forEach((lv, i) => {
      const s = server[i]!;
      expect(s.id).toBe(lv.id);
      expect(s.title).toBe(lv.title);
      expect(s.pins).toEqual(lv.pins.map(p => p.id));
      expect(s.pins.length).toBe(s.tier + 1);
      const keys = new Set(s.wins.map(w => w.join('>')));
      expect(keys.has(lv.solution.join('>')), `${lv.id} lời giải ${lv.solution}`).toBe(true);
      for (const w of s.wins) {
        expect(new Set(w).size).toBe(w.length);
        for (const id of w) expect(s.pins).toContain(id);
      }
      // Không quá dễ: thứ tự thắng không quá 35% mọi thứ tự.
      expect(s.wins.length / allOrders(s.pins).length).toBeLessThanOrEqual(0.35);
      expect(keys.has(s.pins.join('>')), `${lv.id} rút theo thứ tự khai báo cũng thắng`).toBe(false);
    });
  });

  it('màn chơi được trên khung thật: tay cầm ở mép, cách nhau từ 50 px, dưới 150 hạt, tường trong khung', () => {
    for (const lv of levels) {
      const total = lv.fills.reduce((n, f) => n + (f.count ?? 0), 0);
      expect(total, lv.id).toBeLessThan(150);
      expect(lv.goal.count).toBeGreaterThan(0);
      for (const p of lv.pins) expect(p.a[0] <= 20 || p.a[0] >= 355, `${lv.id} ${p.id}`).toBe(true);
      for (let i = 0; i < lv.pins.length; i++) {
        for (let j = i + 1; j < lv.pins.length; j++) {
          const a = lv.pins[i]!.a, b = lv.pins[j]!.a;
          expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `${lv.id} ${lv.pins[i]!.id} ${lv.pins[j]!.id}`).toBeGreaterThanOrEqual(50);
        }
      }
      for (const w of lv.walls) {
        for (let k = 0; k < w.length; k += 2) {
          expect(w[k]!).toBeGreaterThanOrEqual(30);
          expect(w[k]!).toBeLessThanOrEqual(345);
          expect(w[k + 1]!).toBeGreaterThanOrEqual(150);
          expect(w[k + 1]!).toBeLessThanOrEqual(775);
        }
      }
      expect(lv.adDemo).toBeUndefined();
    }
  });

  it('chữ lời thường: không ba chấm, không gạch dài', () => {
    for (const lv of levels) {
      for (const t of [lv.title, lv.hint ?? '']) {
        expect(t.length).toBeGreaterThan(0);
        expect(t).not.toMatch(/\.\.\.|…|—|–|--/);
      }
    }
  });
});
