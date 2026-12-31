// Chấm mọi động tác của mọi tướng bằng số đo (puppet/critique.ts), chạy trong Node, chừng vài giây cho cả bộ.
//   python tools/rig/rig_points.py            (một lần, sau khi đổi atlas)
//   node_modules/.bin/tsx tools/rig/critique.ts [--hero id,id] [--json file] [--points file] [--below 85]
import { readFileSync, writeFileSync } from 'node:fs';
import { content } from '../../packages/data/src/index';
import { DEFAULT_CAST, isMelee } from '../../packages/sim/src/index';
import type { SkillDef } from '../../packages/sim/src/index';
import { critique, headlessPuppet, unlike } from '../../apps/game/src/battle/puppet/critique';
import type { Report, RigPoints } from '../../apps/game/src/battle/puppet/critique';
import { ANIMS } from '../../apps/game/src/battle/puppet/anims';
import type { AnimName } from '../../apps/game/src/battle/puppet/anims';
import type { RigDef } from '../../apps/game/src/battle/puppet/types';

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? undefined : process.argv[i + 1]; };
const root = new URL('../../', import.meta.url);
const points = JSON.parse(readFileSync(arg('points') ?? new URL('apps/game/src/battle/puppet/critique.points.json', root), 'utf8')) as Record<string, RigPoints>;
const only = arg('hero')?.split(',');
const below = Number(arg('below') ?? 85);

/** Động tác không phải nhát đánh: hồi máu, ban phước, tạo dáng... không đòi vung vũ khí. */
const CALM = new Set(['bless', 'pray', 'drink', 'play', 'pose', 'eat', 'cry', 'summon', 'roar']);

// Như animFor của battle/vfx/library.ts (file đó dùng import.meta.glob của Vite nên không nạp được trong Node).
const VFX = Object.assign({}, ...['tamquoc', 'thanma', 'luongson', 'giangho', 'datviet', 'monsters'].map(f => {
  try { return JSON.parse(readFileSync(new URL(`apps/game/src/battle/vfx/skills/${f}.json`, root), 'utf8')).skills; } catch { return {}; }
})) as Record<string, { anim?: string }>;
const SUPPORT_VFX = new Set(['heal', 'healwave', 'wind', 'shield', 'illusion']);
const MELEE_VFX = new Set(['melee', 'slash', 'punch', 'slashwide', 'slam', 'multi', 'bamboo']);
function animFor(s: SkillDef, melee: boolean): AnimName {
  for (const n of [VFX[s.id]?.anim, s.anim]) if (n && n in ANIMS) return n as AnimName;
  return SUPPORT_VFX.has(s.vfx) ? 'bless' : MELEE_VFX.has(s.vfx) || melee ? 'slash' : 'cast';
}

interface Row { hero: string; rarity: string; monster: boolean; cls: string; move: string; report: Report }
const rows: Row[] = [];
const same: Array<{ hero: string; a: string; b: string; d: number }> = [];
for (const h of Object.values(content.heroes)) {
  if (only && !only.includes(h.id)) continue;
  const pts = points[h.id];
  if (!pts) continue;
  const rig = JSON.parse(readFileSync(new URL(`apps/game/public/rigs/${h.id}/rig.json`, root), 'utf8')) as RigDef;
  const p = headlessPuppet(rig, pts), melee = isMelee(h), mine: Row[] = [];
  const support = (s: SkillDef) => SUPPORT_VFX.has(s.vfx);
  const run = (move: string, s: SkillDef, flow: 0 | 1 | 2 | 3, cast: number) => {
    const name = animFor(s, melee);
    p.play(name, 1, flow);
    const cur = p.current, a = ANIMS[cur];
    const calm = CALM.has(a.like ?? cur) || support(s) || a.hit === undefined;
    const report = critique(p, rig, pts, { cast, calm, ranged: flow === 2 || (!melee && flow === 3) });
    mine.push({ hero: h.id, rarity: h.rarity, monster: !!h.monster, cls: p.weaponClass, move, report });
  };
  const bc = h.basic.cast ?? (melee ? DEFAULT_CAST.melee : DEFAULT_CAST.ranged);
  for (let i = 1; i <= (h.monster ? 1 : 3); i++) run(`thuong${i}`, h.basic, h.monster ? 0 : melee ? 1 : 2, bc);
  if (h.ultimate) run('tuyet_ky', h.ultimate, h.monster ? 0 : 3, h.ultimate.cast ?? 0.5);
  if (h.transcend) run('sieu_viet', h.transcend, h.monster ? 0 : 3, h.transcend.cast ?? 0.5);
  if (!h.monster) for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
    const d = unlike(mine[i]!.report, mine[j]!.report);
    if (d < 0.35) same.push({ hero: h.id, a: `${mine[i]!.move}:${mine[i]!.report.anim}`, b: `${mine[j]!.move}:${mine[j]!.report.anim}`, d: Math.round(d * 100) / 100 });
  }
  rows.push(...mine);
}

const out = arg('json');
if (out) writeFileSync(out, JSON.stringify({ rows, same }, null, 1));
const count = new Map<string, number>();
for (const r of rows) for (const i of r.report.issues) count.set(i.code, (count.get(i.code) ?? 0) + 1);
const avg = rows.reduce((s, r) => s + r.report.score, 0) / Math.max(1, rows.length);
console.log(`${rows.length} động tác, điểm trung bình ${avg.toFixed(1)}, dưới ${below}: ${rows.filter(r => r.report.score < below).length}, cặp giống nhau: ${same.length}`);
console.log([...count].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(', '));
for (const r of [...rows].sort((a, b) => a.report.score - b.report.score)) {
  if (r.report.score >= below && !only) break;
  console.log(`${String(r.report.score).padStart(3)} ${r.rarity}${r.monster ? '*' : ''} ${r.hero} ${r.cls} ${r.move} ${r.report.anim}: ${r.report.issues.map(i => `${i.code}(${i.v}@${i.t})`).join(' ')}`);
}
for (const s of same.sort((a, b) => a.d - b.d).slice(0, only ? 99 : 60)) console.log(`giống ${s.d} ${s.hero}: ${s.a} | ${s.b}`);
