// Giữ chất lượng động tác: mọi đòn của tướng gacha chấm bằng critique, và nhát nối thêm của tuyệt kỹ SR.
// Sửa động tác mà rớt test thì xem bảng lỗi bằng tools/rig/critique.ts --hero <id>.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { content } from '@nxt/data';
import { DEFAULT_CAST, isMelee } from '@nxt/sim';
import type { SkillDef } from '@nxt/sim';
import { animFor, SUPPORT_VFX } from '../vfx/library';
import { ANIMS } from './anims';
import { ENCORES } from './anims/encore';
import { critique, headlessPuppet, unlike } from './critique';
import type { Report, RigPoints } from './critique';
import raw from './critique.points.json';
import type { AnimDef, RigDef } from './types';

const POINTS = raw as unknown as Record<string, RigPoints>;
const CALM = new Set(['bless', 'pray', 'drink', 'play', 'pose', 'eat', 'cry', 'summon', 'roar']);
/** Điểm thấp nhất cho một động tác, và trung bình cả bộ (đo: thấp nhất 76, trung bình 96,8). */
const FLOOR = 70, MEAN = 95;

const heroes = Object.values(content.heroes).filter(h => !h.monster);
const reports = new Map<string, Report[]>();
for (const h of heroes) {
  const pts = POINTS[h.id];
  if (!pts) continue;
  const rig = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../public/rigs/${h.id}/rig.json`, import.meta.url)), 'utf8')) as RigDef;
  const p = headlessPuppet(rig, pts), melee = isMelee(h), out: Report[] = [];
  const run = (s: SkillDef, flow: 1 | 2 | 3, cast: number) => {
    p.play(animFor(s, melee), 1, flow);
    const a = ANIMS[p.current];
    const calm = CALM.has(a.like ?? p.current) || SUPPORT_VFX.has(s.vfx) || a.hit === undefined;
    out.push(critique(p, rig, pts, { cast, calm, ranged: !melee }));
  };
  for (let i = 0; i < 3; i++) run(h.basic, melee ? 1 : 2, h.basic.cast ?? (melee ? DEFAULT_CAST.melee : DEFAULT_CAST.ranged));
  if (h.ultimate) run(h.ultimate, 3, h.ultimate.cast ?? 0.5);
  if (h.transcend) run(h.transcend, 3, h.transcend.cast ?? 0.5);
  reports.set(h.id, out);
}

describe('chấm động tác', () => {
  it('mọi tướng gacha có số đo trong critique.points.json', () => {
    expect(heroes.filter(h => !reports.has(h.id)).map(h => h.id)).toEqual([]);
  });

  it(`không động tác nào dưới ${FLOOR} điểm, trung bình từ ${MEAN}`, () => {
    const all = [...reports].flatMap(([id, rs]) => rs.map(r => ({ id, r })));
    expect(all.filter(x => x.r.score < FLOOR).map(x => `${x.id} ${x.r.anim} ${x.r.score}: ${x.r.issues.map(i => i.code).join(' ')}`)).toEqual([]);
    expect(all.reduce((s, x) => s + x.r.score, 0) / all.length).toBeGreaterThanOrEqual(MEAN);
  });

  it('ba đòn thường là ba động tác khác nhau, không trùng tuyệt kỹ', () => {
    const bad: string[] = [];
    for (const [id, rs] of reports) for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const d = unlike(rs[i]!, rs[j]!);
      if (rs[i]!.anim === rs[j]!.anim || d < 0.08) bad.push(`${id}: ${rs[i]!.anim} | ${rs[j]!.anim} (${d.toFixed(2)})`);
    }
    expect(bad).toEqual([]);
  });
});

describe('nhát nối thêm của tuyệt kỹ SR (anims/encore.ts)', () => {
  it.each(Object.keys(ENCORES))('%s: nhịp nằm sau mốc chạm, đuôi vừa phải, về tư thế nghỉ', name => {
    const a = (ANIMS as Record<string, AnimDef>)[name]!;
    expect(a.chain).toBe(true);
    expect(a.beats!.length).toBeGreaterThanOrEqual(1);
    for (const b of a.beats!) { expect(b).toBeGreaterThan(a.hit!); expect(b).toBeLessThan(a.duration); }
    expect(a.duration - a.hit!).toBeGreaterThan(0.5);
    expect(a.duration - a.hit!).toBeLessThanOrEqual(1.25);
    for (const [bone, ch] of Object.entries(a.bones)) for (const [key, keys] of Object.entries(ch as Record<string, { t: number; v: number }[]>)) {
      const last = keys[keys.length - 1]!, turn = last.v % 360;
      const rest = key === 'sx' || key === 'sy' ? 1 : 0;
      if (key === 'bend') continue;
      expect(Math.abs(rest ? last.v - 1 : turn), `${bone}.${key}`).toBeLessThan(0.01);
      expect(last.t, `${bone}.${key}`).toBeLessThanOrEqual(a.duration + 1e-6);
    }
  });
});
