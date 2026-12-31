// Kiểm tra roster 60+ tướng: chỉ số quanh mẫu của vai, đủ chiêu và chữ, số tướng mỗi phe và bậc,
// quái không lọt vào danh sách tướng gacha.
import { describe, expect, it } from 'vitest';
import type { HeroDef, Rarity, StatKey } from '@nxt/sim';
import { content, heroOrder, monsterOrder } from '../src';
import roleData from '../src/heroes/roles.json';
import tamquoc from '../src/heroes/tamquoc.json';
import thanma from '../src/heroes/thanma.json';
import luongson from '../src/heroes/luongson.json';
import giangho from '../src/heroes/giangho.json';
import datviet from '../src/heroes/datviet.json';

/**
 * Đã bật từ khi data-roster-a (8a2d7a2) và data-roster-b (cfbb69a) commit: số tướng mỗi phe đúng bằng bảng (tắt thì chỉ cần
 * không vượt), mọi tuyệt kỹ có upgrade, mọi nội tại có awakened.
 */
const ROSTER_COMPLETE = true;

/**
 * Số tướng mỗi phe theo bậc cộng 21 tướng (85 tướng) và 5 tướng Mùa 2
 * (Thần Ma 20, Đất Việt 18, Giang Hồ 18, mỗi phe vẫn 2 UR). Đổi bảng docs thì đổi ở đây.
 */
const ROSTER_TABLE: Record<string, Record<Rarity, number>> = {
  tamquoc: { R: 4, SR: 5, SSR: 6, UR: 2 },
  thanma: { R: 4, SR: 7, SSR: 7, UR: 2 },
  luongson: { R: 4, SR: 6, SSR: 5, UR: 2 },
  giangho: { R: 5, SR: 6, SSR: 5, UR: 2 },
  datviet: { R: 4, SR: 6, SSR: 6, UR: 2 }
};

/**
 * Chỉ số của 12 tướng gốc có từ trước khi có mẫu vai (roles.json lấy trung bình của chính họ), lệch quá maxDeviation ở Chí mạng
 * hoặc Né. Giữ nguyên để không đổi dấu vân tay trận. Tướng mới không được thêm vào đây.
 */
const LEGACY_DEVIATION: Record<string, StatKey[]> = {
  gia_cat_luong: ['crit'],
  nguy_quan_tu: ['crit'],
  vo_tong: ['dodge'],
  duong_tang: ['dodge'],
  chu_cuoi: ['dodge']
};

const roles = roleData as unknown as { maxDeviation: number; roles: Record<string, Record<StatKey, number>> };
const FILES: Record<string, Array<{ id: string; faction: string }>> = { tamquoc, thanma, luongson, giangho, datviet };
const gacha = (): HeroDef[] => heroOrder.map(id => content.heroes[id]!);
const filled = (s: unknown) => typeof s === 'string' && s.trim().length > 0;

describe('Roster tướng gacha', () => {
  it('chỉ số base quanh mẫu của vai, lệch tối đa maxDeviation', () => {
    const errs: string[] = [];
    for (const h of gacha()) {
      const t = roles.roles[h.role];
      expect(t, `${h.id}: vai ${h.role} không có trong roles.json`).toBeDefined();
      for (const k of Object.keys(t!) as StatKey[]) {
        const dev = h.base[k] / t![k] - 1;
        if (Math.abs(dev) > roles.maxDeviation + 1e-9 && !LEGACY_DEVIATION[h.id]?.includes(k)) {
          errs.push(`${h.id} (${h.role}) ${k} ${h.base[k]} lệch ${Math.round(dev * 100)}% so với mẫu ${t![k]}`);
        }
      }
    }
    expect(errs).toEqual([]);
  });

  it('danh sách lệch cũ chỉ gồm chỉ số còn lệch thật', () => {
    for (const [id, keys] of Object.entries(LEGACY_DEVIATION)) {
      const h = content.heroes[id]!;
      const t = roles.roles[h.role]!;
      for (const k of keys) expect(Math.abs(h.base[k] / t[k] - 1), `${id} ${k} đã về trong ngưỡng, bỏ khỏi LEGACY_DEVIATION`).toBeGreaterThan(roles.maxDeviation);
    }
  });

  it('đủ đòn thường, tuyệt kỹ có dòng nhại, nội tại có hiệu ứng, câu thoại', () => {
    const errs: string[] = [];
    for (const h of gacha()) {
      if (!filled(h.name)) errs.push(`${h.id}: thiếu tên`);
      if (!filled(h.basic?.name) || !h.basic.effects?.length) errs.push(`${h.id}: đòn thường thiếu tên hoặc hiệu ứng`);
      // Tướng R chỉ có đòn thường và nội tại.
      if (h.rarity === 'R') {
        if (h.ultimate) errs.push(`${h.id}: tướng R không có tuyệt kỹ`);
      } else {
        if (!filled(h.ultimate?.name) || !h.ultimate?.effects?.length) errs.push(`${h.id}: tuyệt kỹ thiếu tên hoặc hiệu ứng`);
        if (!filled(h.ultimate?.sub)) errs.push(`${h.id}: tuyệt kỹ thiếu dòng nhại (sub)`);
      }
      if (!filled(h.passive?.name) || !filled(h.passive?.desc)) errs.push(`${h.id}: nội tại thiếu tên hoặc mô tả`);
      if (!h.passive?.effect || h.passive.effect.kind === 'none') errs.push(`${h.id}: nội tại không có hiệu ứng`);
      if (!filled(h.quote)) errs.push(`${h.id}: thiếu câu thoại (quote)`);
    }
    expect(errs).toEqual([]);
  });

  it.runIf(ROSTER_COMPLETE)('tuyệt kỹ có upgrade, nội tại có awakened', () => {
    const errs: string[] = [];
    for (const h of gacha()) {
      const up = h.ultimate?.upgrade;
      if (h.ultimate && (!up || !filled(up.desc) || (up.mult === undefined && !up.effects?.length))) errs.push(`${h.id}: tuyệt kỹ thiếu upgrade (desc và mult hoặc effects)`);
      const aw = h.passive.awakened;
      if (!aw || !filled(aw.desc) || !aw.effect || aw.effect.kind === 'none') errs.push(`${h.id}: nội tại thiếu awakened (desc và effect)`);
    }
    expect(errs).toEqual([]);
  });

  it('số tướng mỗi phe và bậc khớp bảng', () => {
    const count: Record<string, Record<Rarity, number>> = {};
    for (const h of gacha()) (count[h.faction] ??= { R: 0, SR: 0, SSR: 0, UR: 0 })[h.rarity]++;
    expect(Object.keys(count).sort()).toEqual(Object.keys(ROSTER_TABLE).sort());
    for (const [f, want] of Object.entries(ROSTER_TABLE)) {
      for (const r of ['R', 'SR', 'SSR', 'UR'] as Rarity[]) {
        const got = count[f]?.[r] ?? 0;
        if (ROSTER_COMPLETE) expect(got, `${f} ${r}`).toBe(want[r]);
        else expect(got, `${f} ${r} vượt bảng`).toBeLessThanOrEqual(want[r]);
      }
    }
  });

  it('mỗi tướng nằm đúng file phe của nó, id không trùng', () => {
    for (const [f, list] of Object.entries(FILES)) {
      for (const h of list) expect(h.faction, `${h.id} trong ${f}.json`).toBe(f);
    }
    const all = [...heroOrder, ...monsterOrder];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('Quái và boss', () => {
  it('không lọt vào heroOrder, mọi quái có cờ monster', () => {
    const gachaIds = new Set(heroOrder);
    for (const id of monsterOrder) {
      expect(gachaIds.has(id), `${id} là quái mà nằm trong heroOrder`).toBe(false);
      expect(content.heroes[id]!.monster, id).toBe(true);
    }
    for (const id of heroOrder) expect(content.heroes[id]!.monster ?? false, id).toBe(false);
  });
});
