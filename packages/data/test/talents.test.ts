// Thiên Phú: cây hợp lệ, điểm theo cấp và đột phá, luật chọn nút, hiệu ứng cộng dồn, chữ khớp số,
// và ngưỡng cân bằng soi gương (cách đo ở test/talents-lib.ts, bảng đầy đủ: node scripts/run.mjs test/talents-lib.ts).
import { describe, expect, it } from 'vitest';
import { validatePassive } from '@nxt/sim';
import {
  content, heroes, progression, talentBreaks, talentCanPick, talentData, talentEffect, talentGroupOf, talentMaxPoints, talentNode,
  talentPoints, talentSpent, talentText, talentTextOf, talentTreeCost, talentTreeOf, talentUnlocked, validateTalents
} from '../src';
import type { TalentData } from '../src';
import { carriers, POWER_CAP, ROLES, talentBuilds, talentRow } from './talents-lib';

describe('talents.json', () => {
  it('validateTalents sạch', () => {
    expect(validateTalents()).toEqual([]);
  });

  it('validateTalents bắt lỗi: id trùng, yêu cầu khác nhánh, yêu cầu đứng sau (vòng), thiếu cây cho vai', () => {
    const d = JSON.parse(JSON.stringify(talentData)) as TalentData;
    const [a, b] = d.trees.do_don!.branches;
    a!.nodes[1]!.id = a!.nodes[0]!.id;
    b!.nodes[2]!.requires = [a!.nodes[3]!.id];
    b!.nodes[3]!.requires = [b!.nodes[4]!.id];
    delete d.roles.mage;
    const errs = validateTalents(d, undefined, null).join('\n');
    expect(errs).toContain('trùng id');
    expect(errs).toContain(`nút yêu cầu ${a!.nodes[3]!.id} không đứng trước`);
    expect(errs).toContain(`nút yêu cầu ${b!.nodes[4]!.id} không đứng trước`);
    expect(errs).toContain('vai mage không có cây');
  });

  it('cấp mở là mốc đột phá cuối của progression.json', () => {
    const caps = progression.levelCapByStar;
    const top = caps[caps.length - 1]!;
    expect(talentData.unlockLevel % progression.breakthrough.every).toBe(0);
    expect(talentData.unlockLevel).toBeLessThan(top);
    expect(talentData.unlockLevel + progression.breakthrough.every).toBeGreaterThanOrEqual(top);
  });

  it('mọi vai có cây, 4 nhóm vai, mỗi cây 3 nhánh 4 tới 5 tầng, nút cuối là nội tại', () => {
    const groups = new Set(ROLES.map(r => talentGroupOf(r)));
    expect(groups.size).toBe(4);
    for (const r of ROLES) {
      const tree = talentTreeOf(r)!;
      expect(tree, r).not.toBeNull();
      expect(tree.branches).toHaveLength(3);
      for (const b of tree.branches) {
        expect(b.nodes.length).toBeGreaterThanOrEqual(4);
        expect(b.nodes.length).toBeLessThanOrEqual(5);
        expect(b.nodes[b.nodes.length - 1]!.passives?.length, b.id).toBeGreaterThan(0);
      }
    }
    expect(talentGroupOf('warrior')).toBe(talentGroupOf('assassin'));
    expect(talentGroupOf('support')).toBe(talentGroupOf('healer'));
    expect(talentGroupOf('healer')).toBe(talentGroupOf('control'));
    expect(talentTreeOf('khong_co')).toBeNull();
  });

  it('nội tại mọi nút qua được validatePassive của sim', () => {
    for (const tree of Object.values(talentData.trees)) {
      for (const b of tree.branches) for (const n of b.nodes) {
        for (const p of n.passives ?? []) expect(validatePassive(n.id, p, content), n.id).toEqual([]);
      }
    }
  });

  it('nội tại sửa tuyệt kỹ chỉ ở cây có mọi tướng SSR, UR mang tuyệt kỹ', () => {
    for (const r of ROLES) {
      const tree = talentTreeOf(r)!;
      const uses = tree.branches.some(b => b.nodes.some(n => (n.passives ?? []).some(p => p.kind === 'skillMod' && p.skill === 'ultimate')));
      if (!uses) continue;
      for (const h of Object.values(heroes)) {
        if (h.monster || h.role !== r || (h.rarity !== 'SSR' && h.rarity !== 'UR')) continue;
        expect(!!h.ultimate, h.id).toBe(true);
      }
    }
  });
});

describe('điểm Thiên Phú', () => {
  const every = progression.breakthrough.every;
  const u = talentData.unlockLevel;

  it('chưa tới cấp mở thì 0 điểm, tới cấp mở là mở', () => {
    expect(talentUnlocked(u - 1)).toBe(false);
    expect(talentPoints(u - 1)).toBe(0);
    expect(talentPoints(1)).toBe(0);
    expect(talentUnlocked(u)).toBe(true);
    expect(talentPoints(u)).toBe(0);
  });

  it('đột phá ở cấp mở cộng pointsPerBreak, mỗi cấp sau cộng pointsPerLevel', () => {
    expect(talentBreaks(u)).toBe(u / every - 1);
    expect(talentBreaks(u + 1)).toBe(u / every);
    expect(talentPoints(u + 1)).toBe(Math.floor(talentData.pointsPerLevel + talentData.pointsPerBreak));
    expect(talentPoints(u + 5) - talentPoints(u + 1)).toBe(Math.floor(4 * talentData.pointsPerLevel));
    // Truyền breaks tường minh.
    expect(talentPoints(u + 1, talentBreaks(u + 1))).toBe(talentPoints(u + 1));
    expect(talentPoints(u + 1, 0)).toBe(Math.floor(talentData.pointsPerLevel));
  });

  it('điểm tối đa đủ đầy đúng một nhánh khi gần trần cấp, không học hết cả cây', () => {
    const caps = progression.levelCapByStar;
    const top = caps[caps.length - 1]!;
    const max = talentMaxPoints();
    expect(max).toBe(talentPoints(top));
    for (const r of ROLES) {
      const tree = talentTreeOf(r)!;
      for (const b of tree.branches) {
        const cost = b.nodes.reduce((s, n) => s + n.cost, 0);
        expect(cost, b.id).toBeLessThanOrEqual(max);
        // Đầy một nhánh cần cấp gần trần (trong 5 cấp cuối).
        let need = u;
        while (talentPoints(need) < cost) need++;
        expect(need, b.id).toBeGreaterThan(top - 5);
      }
      expect(talentTreeCost(r)).toBeGreaterThan(max * 2);
    }
  });
});

describe('chọn nút', () => {
  const tree = talentTreeOf('warrior')!;
  const [a, b] = tree.branches;
  const n = (br: typeof a, i: number) => br!.nodes[i]!.id;

  it('nút gốc chọn được khi đủ điểm, thiếu điểm thì không', () => {
    expect(talentCanPick('warrior', [], n(a, 0), 99)).toBeNull();
    expect(talentCanPick('warrior', [], n(a, 0), a!.nodes[0]!.cost - 1)).toContain('Thiếu điểm');
  });

  it('thiếu nút yêu cầu, nút đã có, nút cây khác, nút lạ đều bị từ chối', () => {
    expect(talentCanPick('warrior', [], n(a, 1), 99)).toContain('Cần học nút trước');
    expect(talentCanPick('warrior', [n(a, 0)], n(a, 0), 99)).toContain('đã học');
    const mageNode = talentTreeOf('mage')!.branches[0]!.nodes[0]!.id;
    expect(talentCanPick('warrior', [], mageNode, 99)).toContain('không có trong cây');
    expect(talentCanPick('warrior', [], 'khong_co', 99)).toContain('không có trong cây');
    expect(talentCanPick('assassin', [], n(a, 0), 99)).toBeNull();
  });

  it('điểm đã tiêu trừ vào điểm còn lại', () => {
    const picks = [n(a, 0), n(a, 1)];
    const spent = talentSpent('warrior', picks);
    expect(spent).toBe(a!.nodes[0]!.cost + a!.nodes[1]!.cost);
    const cost2 = a!.nodes[2]!.cost;
    expect(talentCanPick('warrior', picks, n(a, 2), spent + cost2)).toBeNull();
    expect(talentCanPick('warrior', picks, n(a, 2), spent + cost2 - 1)).toContain('Thiếu điểm');
    expect(talentCanPick('warrior', picks, n(b, 0), spent + b!.nodes[0]!.cost)).toBeNull();
  });

  it('talentNode trả nhánh và tầng', () => {
    const f = talentNode('assassin', n(b, 2))!;
    expect(f.branch.id).toBe(b!.id);
    expect(f.tier).toBe(2);
    expect(talentNode('tank', n(b, 2))).toBeNull();
  });
});

describe('hiệu ứng', () => {
  it('không chọn gì thì rỗng, cộng dồn theo cây không phụ thuộc thứ tự, bỏ nút lạ và trùng', () => {
    expect(talentEffect('tank', [])).toEqual({ bonus: [], passives: [] });
    const tree = talentTreeOf('tank')!;
    const all = tree.branches.flatMap(b => b.nodes.map(x => x.id));
    const fx = talentEffect('tank', all);
    const nb = tree.branches.reduce((s, b) => s + b.nodes.reduce((t, x) => t + (x.bonus?.length ?? 0), 0), 0);
    const np = tree.branches.reduce((s, b) => s + b.nodes.reduce((t, x) => t + (x.passives?.length ?? 0), 0), 0);
    expect(fx.bonus).toHaveLength(nb);
    expect(fx.passives).toHaveLength(np);
    expect(talentEffect('tank', [...all].reverse())).toEqual(fx);
    expect(talentEffect('tank', [...all, all[0]!, 'khong_co'])).toEqual(fx);
    expect(talentEffect('khong_co', all)).toEqual({ bonus: [], passives: [] });
  });

  it('cách đo: các cấu hình cây đầy tiêu đủ điểm hợp lệ theo talentCanPick', () => {
    const max = talentMaxPoints();
    for (const r of ROLES) {
      for (const b of talentBuilds(r)) {
        const picks: string[] = [];
        for (const id of b.picks) { expect(talentCanPick(r, picks, id, max), `${r} ${b.id} ${id}`).toBeNull(); picks.push(id); }
        expect(talentSpent(r, picks)).toBeGreaterThan(max - 5);
      }
    }
  });
});

// Mọi số trong hiệu ứng, cùng các dạng chữ hay viết: phần trăm, phần tăng của hệ số, đuôi số của luật mục tiêu (như nearest3).
function numbersOf(x: unknown, out: Set<number> = new Set()): Set<number> {
  const add = (v: number) => out.add(Math.round(v * 10) / 10);
  if (typeof x === 'number') { add(x); add(x * 100); add((x - 1) * 100); }
  else if (typeof x === 'string') { const m = /(\d+)$/.exec(x); if (m) add(Number(m[1])); }
  else if (Array.isArray(x)) for (const v of x) numbersOf(v, out);
  else if (x && typeof x === 'object') for (const v of Object.values(x)) numbersOf(v, out);
  return out;
}
const numbersInDesc = (s: string) => [...s.matchAll(/\d+(?:,\d+)?/g)].map(m => Number(m[0].replace(',', '.')));
const BAD = /[–—]|--|\.\.\.|…/;

describe('chữ Thiên Phú', () => {
  it('đủ chữ cho mọi cây, nhánh, nút; không gạch dài, không ba chấm, mô tả kết bằng dấu chấm', () => {
    for (const [g, tree] of Object.entries(talentData.trees)) {
      const t = talentTextOf('tree', g);
      expect(t.name, g).not.toBe(g);
      for (const b of tree.branches) {
        const bt = talentTextOf('branch', b.id);
        expect(bt.name, b.id).not.toBe(b.id);
        for (const n of b.nodes) {
          const nt = talentTextOf('node', n.id);
          expect(nt.name, n.id).not.toBe(n.id);
          expect(nt.desc.endsWith('.'), n.id).toBe(true);
        }
      }
    }
    const all = JSON.stringify({ trees: talentText.trees, branches: talentText.branches, nodes: talentText.nodes });
    expect(BAD.test(all)).toBe(false);
  });

  it('mọi con số trong mô tả nút có trong hiệu ứng của nút', () => {
    for (const tree of Object.values(talentData.trees)) {
      for (const b of tree.branches) for (const n of b.nodes) {
        const nums = numbersOf([n.bonus ?? [], n.passives ?? []]);
        const desc = talentTextOf('node', n.id).desc;
        for (const x of numbersInDesc(desc)) expect(nums.has(x), `${n.id}: số ${x} trong "${desc}"`).toBe(true);
      }
    }
  });

  it('chữ không thừa id lạ', () => {
    const nodes = new Set(Object.values(talentData.trees).flatMap(t => t.branches.flatMap(b => b.nodes.map(n => n.id))));
    const branches = new Set(Object.values(talentData.trees).flatMap(t => t.branches.map(b => b.id)));
    for (const id of Object.keys(talentText.nodes)) expect(nodes.has(id), id).toBe(true);
    for (const id of Object.keys(talentText.branches)) expect(branches.has(id), id).toBe(true);
    for (const id of Object.keys(talentText.trees)) expect(talentData.trees[id], id).toBeDefined();
  });
});

// Ngưỡng cân bằng (cách đo ở test/talents-lib.ts, bảng 32 hạt giống ở $comment của talents.json). Mỗi vai một tướng SSR hay UR ở
// tiến trình cuối game; mỗi cách tiêu hết điểm tối đa (đầy từng nhánh, chia đều xoay vòng) không được chênh máu vượt ngưỡng "10% lực
// chiến" (mốc tốt nhất khi đặt chừng ấy lực chiến vào một tướng trong đội hay chia cả đội) quá 0,03, không làm đội yếu hẳn đi (chênh
// dưới nền quá 0,05, trước là 0,04), và chỉ số Thiên Phú riêng không đẩy lực chiến tướng quá 10%. Test chạy 12 hạt giống, ít hơn bảng nên nới 0,03.
// Hồi máu (chỉ Ni Cô Nga Mi là SSR): đội có nó đánh soi gương gần như không mất máu ở cuối game nên mọi mốc quanh 0, chỉ chặn cấu hình
// hỏng hẳn; cây Hậu Cần chung đã đo qua hỗ trợ và khống chế.
describe('cân bằng Thiên Phú', () => {
  for (const c of carriers()) {
    it(`${c.role} (${c.hero}): cây đầy không vượt khoảng ${POWER_CAP * 100}% lực chiến`, { timeout: 300_000 }, () => {
      const r = talentRow(c, 12);
      if (c.role !== 'healer') expect(r.cap - r.base.margin, 'mốc 10% lực chiến phải đo được').toBeGreaterThan(0.02);
      for (const b of r.builds) {
        expect(b.power, `${b.id} lực chiến`).toBeLessThanOrEqual(1 + POWER_CAP);
        expect(b.v.margin, `${b.id}: chênh ${b.v.margin.toFixed(3)}, ngưỡng ${r.cap.toFixed(3)}`).toBeLessThan(r.cap + 0.03);
        // Hăng máu cuối game: nới 0,04 lên 0,05. Đỡ đòn Sơn Tinh chia đều be_tong 3, phan_don 3,
        // ganh_team 2 ra +1,4 ở 12 hạt giống so với nền +6,0 (nhiễu); 32 hạt giống ra +4,6 so với nền +3,8, tức không yếu hơn nền.
        expect(b.v.margin, `${b.id}: chênh ${b.v.margin.toFixed(3)}, nền ${r.base.margin.toFixed(3)}`).toBeGreaterThan(r.base.margin - 0.05);
      }
    });
  }
  it('đo đủ 7 vai', () => {
    expect(carriers().map(c => c.role)).toEqual([...ROLES]);
  });
});
