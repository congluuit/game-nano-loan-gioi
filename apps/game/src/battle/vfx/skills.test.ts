// Soát dữ liệu VFX theo phe (skills/<phe>.json): chiêu và tướng nằm đúng file phe, không trùng khóa giữa các file,
// animation được gán có thật (hoặc nằm trong hợp đồng PLANNED_CORE_ANIMS), hiệu ứng riêng x_* có trong vfx/custom/<phe>.ts.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { heroes, skinDef } from '@nxt/data';
import { ANIMS } from '../puppet/anims';
import { PLANNED_CORE_ANIMS } from '../puppet/animKit';
import tamquoc from './skills/tamquoc.json';
import thanma from './skills/thanma.json';
import luongson from './skills/luongson.json';
import giangho from './skills/giangho.json';
import datviet from './skills/datviet.json';
import monsters from './skills/monsters.json';
import type { FxEvent, SkillVfx } from './types';

interface FactionFile { heroes: Record<string, unknown>; skills: Record<string, SkillVfx> }
const FILES: Record<string, FactionFile> = {
  tamquoc, thanma, luongson, giangho, datviet, monsters
} as unknown as Record<string, FactionFile>;

const skillOwner = new Map<string, string>();
// Nội tại kích hoạt phát impact với skill passive_<heroId> (packages/sim/src/battle/passives.ts).
// Boss đổi đòn theo pha (phases[].basic, phases[].ultimate): chiêu pha sau cũng có dữ liệu VFX riêng.
// Chiêu Siêu Việt (HeroDef.transcend, id <..>_tc) cũng khóa theo id trong file phe.
for (const h of Object.values(heroes)) {
  for (const s of [h.basic, h.ultimate, h.transcend, ...(h.phases ?? []).flatMap(p => [p.basic, p.ultimate])]) if (s) skillOwner.set(s.id, h.id);
  skillOwner.set(`passive_${h.id}`, h.id);
  // Nhóm kit: nội tại ngồi chờ (delayedStart) phát thêm passive_<heroId>_done lúc xong (packages/sim/src/battle/passives.ts).
  if ([h.passive.effect, ...(h.passive.extra ?? [])].some(p => p.kind === 'delayedStart')) skillOwner.set(`passive_${h.id}_done`, h.id);
  // Mùa 2: nhịp channel phát impact `<id chiêu>_beat` (packages/sim/src/battle/kit2.ts), VFX khóa theo id đó.
  for (const s of [h.basic, h.ultimate, h.transcend]) if (s?.effects.some(e => e.kind === 'channel')) skillOwner.set(`${s.id}_beat`, h.id);
  // VFX chuyển pha của boss (phase_<heroId>_<pha>, pha 0 là pha mở màn startPhase), BattleView.phaseVfx.
  if (h.startPhase) skillOwner.set(`phase_${h.id}_0`, h.id);
  (h.phases ?? []).forEach((_, i) => skillOwner.set(`phase_${h.id}_${i + 1}`, h.id));
}
const factionOf = (heroId: string) => (heroes[heroId]?.monster ? 'monsters' : heroes[heroId]?.faction);

function customSource(faction: string) {
  return readFileSync(fileURLToPath(new URL(`./custom/${faction}.ts`, import.meta.url)), 'utf8');
}

function events(v: SkillVfx): FxEvent[] {
  // Kiểm cả timelineV2 (FxStage chạy bản v2 khi atlas v2 bật).
  const tl = [...(v.timeline ?? []), ...(v.timelineV2 ?? [])];
  const out: FxEvent[] = [...tl, ...(v.projectile?.muzzle ?? []), ...(v.projectile?.impact ?? [])];
  for (const e of tl) if (e.projectile) out.push(...(e.projectile.muzzle ?? []), ...(e.projectile.impact ?? []));
  return out;
}

describe('Dữ liệu VFX theo phe', () => {
  it('tướng và chiêu nằm đúng file phe, không trùng khóa', () => {
    const errors: string[] = [];
    const seen = new Map<string, string>();
    for (const [faction, file] of Object.entries(FILES)) {
      for (const id of Object.keys(file.heroes)) {
        if (!heroes[id]) errors.push(`${faction}: không có tướng ${id}`);
        else if (factionOf(id) !== faction) errors.push(`${faction}: tướng ${id} thuộc ${factionOf(id)}`);
      }
      for (const id of Object.keys(file.skills)) {
        const owner = skillOwner.get(id);
        if (!owner) { errors.push(`${faction}: không có chiêu ${id}`); continue; }
        if (factionOf(owner) !== faction) errors.push(`${faction}: chiêu ${id} của ${owner} thuộc ${factionOf(owner)}`);
        const prev = seen.get(id);
        if (prev) errors.push(`chiêu ${id} có ở cả ${prev} và ${faction}`);
        seen.set(id, faction);
      }
    }
    expect(errors).toEqual([]);
  });

  it('animation và hiệu ứng riêng có thật', () => {
    const errors: string[] = [];
    for (const [faction, file] of Object.entries(FILES)) {
      const src = customSource(faction);
      for (const [id, v] of Object.entries(file.skills)) {
        if (v.anim && !(v.anim in ANIMS) && !(v.anim in PLANNED_CORE_ANIMS)) errors.push(`${id}: animation ${v.anim} chưa có`);
        for (const e of events(v)) {
          if (e.fx.startsWith('x_') && !src.includes(`${e.fx}:`) && !src.includes(`'${e.fx}'`)) errors.push(`${id}: hiệu ứng ${e.fx} chưa có trong custom/${faction}.ts`);
        }
      }
    }
    expect(errors).toEqual([]);
  });

  // Đòn thường hồi máu, buff (không phải damage, control) không đi qua sự kiện shoot của sim nên không có đạn mặc định:
  // timeline phải tự có thứ bay tới đồng đội (đạn, mưa, hoặc hiệu ứng riêng x_*), không thì trông như đứng im.
  it('đòn thường hỗ trợ có đạn hoặc hiệu ứng bay tới đồng đội', () => {
    const all = Object.assign({}, ...Object.values(FILES).map(f => f.skills)) as Record<string, SkillVfx>;
    const errors: string[] = [];
    for (const h of Object.values(heroes)) {
      const k = h.basic?.effects[0]?.kind;
      if (!h.basic || k === 'damage' || k === 'control') continue;
      const v = all[h.basic.id];
      const ok = !!v && (!!v.projectile || events(v).some(e => e.fx.startsWith('x_') || e.fx === 'projectile' || e.fx === 'rain'));
      if (!ok) errors.push(`${h.id}: đòn thường ${h.basic.id} không có gì bay tới đồng đội`);
    }
    expect(errors).toEqual([]);
  });
});

// VFX riêng của trang phục (skills/skins/<skinId>.json, mã custom/skins/<skinId>.ts). Khóa chiêu <id chiêu gốc>@<skinId>
// với chiêu gốc là của đúng tướng mặc skin; vệt vũ khí chỉ khóa skinId; anim có thật và trùng chiêu gốc (đổi hình, không đổi nhịp);
// hiệu ứng riêng x_skin_<skinId>_* có trong file mã của skin đó.
describe('Dữ liệu VFX trang phục', () => {
  const skinFiles = import.meta.glob<FactionFile>('./skills/skins/*.json', { eager: true, import: 'default' });
  const baseSkills = Object.assign({}, ...Object.values(FILES).map(f => f.skills)) as Record<string, SkillVfx>;

  it('khóa đúng dạng, anim trùng chiêu gốc, hiệu ứng riêng có thật', () => {
    const errors: string[] = [];
    expect(Object.keys(skinFiles).length).toBeGreaterThan(0);
    for (const [path, file] of Object.entries(skinFiles)) {
      const skin = path.replace(/^.*\/|\.json$/g, '');
      const def = skinDef(skin);
      if (!def) { errors.push(`${skin}: không có trong skins.json`); continue; }
      for (const id of Object.keys(file.heroes)) if (id !== skin) errors.push(`${skin}: khóa vệt ${id} phải là ${skin}`);
      const src = readFileSync(fileURLToPath(new URL(`./custom/skins/${skin}.ts`, import.meta.url)), 'utf8');
      for (const [key, v] of Object.entries(file.skills)) {
        const [base, at] = key.split('@');
        if (at !== skin || !base) { errors.push(`${skin}: khóa ${key} phải là <chiêu>@${skin}`); continue; }
        if (skillOwner.get(base) !== def.heroId) errors.push(`${key}: chiêu gốc không phải của ${def.heroId}`);
        const orig = baseSkills[base];
        if (v.anim && !(v.anim in ANIMS) && !(v.anim in PLANNED_CORE_ANIMS)) errors.push(`${key}: animation ${v.anim} chưa có`);
        if (orig?.anim && v.anim && v.anim !== orig.anim) errors.push(`${key}: anim ${v.anim} khác chiêu gốc ${orig.anim}`);
        for (const e of events(v)) {
          // Tên viết thẳng hay ghép theo hằng ID của file (`x_skin_${ID}_<tên>`).
          const tail = e.fx.startsWith(`x_skin_${skin}_`) ? e.fx.slice(`x_skin_${skin}_`.length) : null;
          // Dùng lại hiệu ứng riêng của chính tướng gốc (custom/<phe>.ts) cũng được.
          const heroSrc = customSource(factionOf(def.heroId) ?? '');
          const found = src.includes(`${e.fx}:`) || src.includes(`'${e.fx}'`) || (tail !== null && src.includes('`x_skin_${ID}_' + tail + '`'))
            || heroSrc.includes(`${e.fx}:`) || heroSrc.includes(`'${e.fx}'`);
          if (e.fx.startsWith('x_') && !found) errors.push(`${key}: hiệu ứng ${e.fx} chưa có trong custom/skins/${skin}.ts`);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});

// Chữ của fx text (FxStage.text) tính cỡ bằng pixel, mặc định 46: cỡ ghi kiểu hệ số (0,8, 1,4) làm chữ quá nhỏ, không thấy trong
// trận (lỗi tìm ra ở chín câu của tamquoc.json). Hiệu ứng chữ riêng x_*_text thì cỡ là hệ số, không xét ở đây.
describe('Chữ fx text', () => {
  it('cỡ chữ tính bằng pixel, không nhỏ hơn 8', () => {
    const skinFiles = import.meta.glob<FactionFile>('./skills/skins/*.json', { eager: true, import: 'default' });
    const errors: string[] = [];
    for (const [name, file] of [...Object.entries(FILES), ...Object.entries(skinFiles)]) {
      for (const [id, v] of Object.entries(file.skills)) {
        for (const e of events(v)) {
          if (e.fx === 'text' && e.size !== undefined && e.size < 8) errors.push(`${name} ${id}: "${e.text}" cỡ ${e.size}`);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});
