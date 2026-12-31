// Tra cứu dữ liệu VFX theo chiêu và tướng. VFX Lab ghi đè dữ liệu lúc chỉnh (setSkillVfx) để xem ngay không cần tải lại.
// Dữ liệu chia file theo phe của tướng (skills/<phe>.json) để task VFX từng phe sửa song song; common.json là mặc định chung.
import type { SkillDef } from '@nxt/sim';
import { ANIMS } from '../puppet/anims';
import type { AnimName } from '../puppet/types';
import common from './skills/common.json';
import tamquoc from './skills/tamquoc.json';
import thanma from './skills/thanma.json';
import luongson from './skills/luongson.json';
import giangho from './skills/giangho.json';
import datviet from './skills/datviet.json';
import monsters from './skills/monsters.json';
import combo from './skills/combo.json';
import pets from './skills/pets.json';
import type { FxEvent, HitType, ProjectileKind, ProjectileSpec, SkillVfx, TrailStyle, VfxData } from './types';
import { DEFAULT_TRAIL } from './WeaponTrail';

type FactionVfx = Pick<VfxData, 'heroes' | 'skills'>;

/** File dữ liệu theo phe, theo thứ tự gộp (test kiểm không trùng khóa giữa các file). */
export const VFX_FILES: Record<string, FactionVfx> = {
  tamquoc: tamquoc as unknown as FactionVfx,
  thanma: thanma as unknown as FactionVfx,
  luongson: luongson as unknown as FactionVfx,
  giangho: giangho as unknown as FactionVfx,
  datviet: datviet as unknown as FactionVfx,
  monsters: monsters as unknown as FactionVfx,
  // Timeline phần extra của Hợp Kích (khóa combo_<id cặp>) giữ.
  combo: combo as unknown as FactionVfx,
  // Chiêu Linh Thú (khóa pet_<id>, id chiêu trong packages/data/src/pets.json) giữ.
  pets: pets as unknown as FactionVfx,
  // VFX riêng của trang phục (skills/skins/<skinId>.json, khóa chiêu <id chiêu gốc>@<skinId>, vệt theo khóa skinId),
  // giữ từng file; battle-skin tra khóa skin trước rồi mới về chiêu gốc tô ultRamp.
  ...Object.fromEntries(Object.entries(import.meta.glob<FactionVfx>('./skills/skins/*.json', { eager: true, import: 'default' }))
    .map(([p, v]) => [`skin:${p.replace(/^.*\/|\.json$/g, '')}`, v]))
};

/** Khóa timeline chiêu khi tướng mặc skin: <id chiêu gốc>@<skinId>. */
export const skinSkillKey = (skillId: string, skin: string) => `${skillId}@${skin}`;

/**
 * Khóa VFX dùng cho chiêu khi tướng mặc skin (battle-skin): khóa skin nếu dữ liệu có (chạy trọn dữ liệu đó, màu riêng, không tô
 * ultRamp), không thì null (chiêu gốc; tuyệt kỹ và Thiên Mệnh tô ultRamp).
 */
export function skinVfxKey(skillId: string, skin?: string | null): string | null {
  if (!skin) return null;
  const k = skinSkillKey(skillId, skin);
  return data.skills[k] ? k : null;
}

/** Skin có vệt vũ khí riêng (heroes.<skinId>.trail ở skills/skins/<skinId>.json). */
export function skinHasTrail(skin?: string | null): boolean { return !!(skin && data.heroes[skin]?.trail); }

const data: VfxData = { hitByAnim: (common as unknown as Pick<VfxData, 'hitByAnim'>).hitByAnim, heroes: {}, skills: {} };
for (const f of Object.values(VFX_FILES)) { Object.assign(data.heroes, f.heroes); Object.assign(data.skills, f.skills); }

export const SUPPORT_VFX = new Set(['heal', 'healwave', 'wind', 'shield', 'illusion']);
const MELEE_VFX = new Set(['melee', 'slash', 'punch', 'slashwide', 'slam', 'multi', 'bamboo']);

export function vfxData() { return data; }

export function skillVfx(skillId: string): SkillVfx | undefined { return data.skills[skillId]; }

/** VFX Lab: thay dữ liệu của một chiêu lúc đang chỉnh. */
export function setSkillVfx(skillId: string, v: SkillVfx) { data.skills[skillId] = v; }

/** Animation con rối của chiêu: dữ liệu VFX, rồi trường anim của chiêu, rồi suy theo vfx và tầm đánh. */
export function animFor(skill: SkillDef, melee: boolean): AnimName {
  const v = data.skills[skill.id]?.anim;
  if (v && v in ANIMS) return v as AnimName;
  if (skill.anim && skill.anim in ANIMS) return skill.anim as AnimName;
  if (SUPPORT_VFX.has(skill.vfx)) return 'bless';
  return MELEE_VFX.has(skill.vfx) || melee ? 'slash' : 'cast';
}

/** Kiểu trúng đòn theo đạn, cho đòn đánh xa chưa ghi hit: cầu lửa cháy, đầu lâu khói tối, mũi tên đâm... */
const HIT_BY_KIND: Record<ProjectileKind, HitType> = {
  orb: 'magic', fireball: 'fire', arrow: 'pierce', dart: 'pierce', talisman: 'holy', feather: 'wind', note: 'magic',
  petal: 'wind', rock: 'blunt', bottle: 'blunt', coin: 'blunt', bolt: 'shock', wave: 'magic', blade: 'cut',
  water: 'water', leaf: 'wind', skull: 'dark', star: 'holy'
};

/** Kiểu trúng đòn: dữ liệu chiêu, rồi (đòn thường đánh xa) theo đạn, rồi theo animation. */
export function hitTypeFor(skill: SkillDef, anim: AnimName, ranged = false): HitType {
  const own = data.skills[skill.id]?.hit;
  if (own) return own;
  if (ranged) return HIT_BY_KIND[projectileFor(skill, anim).kind] ?? 'magic';
  return data.hitByAnim[anim] ?? data.hitByAnim[likeOf(anim)] ?? 'cut';
}

/** Animation lõi mà animation riêng thay thế (AnimDef.like), để kiểu trúng, vệt, đạn suy như trước khi đổi tên. */
function likeOf(anim: AnimName): string {
  return ANIMS[anim]?.like ?? anim;
}

export function powerFor(skill: SkillDef, ult: boolean): number {
  return data.skills[skill.id]?.power ?? (ult ? 1.8 : 1);
}

/** Động tác không vung vũ khí: phép, ném, bắn cung, tay không, gồng, uống. Vệt vũ khí tắt (chiêu ghi trail.alpha thì
 *  giữ theo dữ liệu). fan giữ vệt để thành vệt gió theo quạt. */
const NO_TRAIL = new Set<string>([
  'cast', 'bless', 'shoot', 'point', 'cry',
  'play', 'roar', 'summon', 'pray', 'drink', 'pose', 'bow', 'throw', 'punch', 'kick', 'uppercut', 'stomp'
]);

/**
 * Kiểu vệt vũ khí: mặc định, đè bởi tướng, đè bởi trang phục đang mặc (skin: heroes.<skinId>.trail), đè bởi chiêu (với
 * tướng mặc skin, chiêu là khóa <id>@<skinId> khi có). Động tác trong NO_TRAIL tắt vệt.
 */
export function trailFor(heroId: string, skill: SkillDef, anim: AnimName, color: string, skin?: string | null): Required<TrailStyle> {
  const s: Required<TrailStyle> = { ...DEFAULT_TRAIL, color, core: '#ffffff' };
  const hero = data.heroes[heroId]?.trail;
  if (hero) Object.assign(s, hero);
  const worn = skin ? data.heroes[skin]?.trail : undefined;
  if (worn) Object.assign(s, worn);
  const own = data.skills[skill.id]?.trail;
  if (own) Object.assign(s, own);
  if (NO_TRAIL.has(anim) || NO_TRAIL.has(likeOf(anim))) s.alpha = own?.alpha ?? 0;
  return s;
}

/** Đạn theo động tác (ưu tiên trước khóa vfx): ném phi tiêu, bắn cung, thổi sáo gảy đàn, uống rượu phun... */
const KIND_BY_ANIM: Partial<Record<string, ProjectileKind>> = {
  bow: 'arrow', throw: 'dart', play: 'note', drink: 'bottle', fan: 'feather', pray: 'star', summon: 'talisman', roar: 'wave'
};

/** Đạn theo khóa vfx của chiêu. */
const KIND_BY_VFX: Partial<Record<string, ProjectileKind>> = {
  fireball: 'fireball', fire: 'fireball', firestorm: 'fireball',
  wind: 'leaf', sonic: 'wave', dark: 'skull', magic: 'orb', illusion: 'petal',
  rock: 'rock', shoot: 'rock', heal: 'star', healwave: 'water', shield: 'orb',
  slash: 'blade', slashwide: 'blade', melee: 'orb', multi: 'dart', punch: 'wave', slam: 'rock', bamboo: 'leaf',
  water: 'water', ice: 'water', thunder: 'bolt', lightning: 'bolt', poison: 'skull', holy: 'star', coin: 'coin', music: 'note'
};

/**
 * Đạn của đòn đánh xa: dữ liệu VFX của chiêu (projectile), không có thì chọn theo động tác rồi theo khóa vfx, màu chiêu.
 * Chu Du chỉ mũi kiếm (point) với chiêu magic thì ra kiếm khí; sonic với động tác cry thì nốt nhạc; wind với fan thì lông vũ.
 */
export function projectileFor(skill: SkillDef, anim: AnimName): ProjectileSpec {
  const own = data.skills[skill.id]?.projectile;
  if (own) return own;
  const like = likeOf(anim);
  let kind = KIND_BY_ANIM[anim] ?? KIND_BY_ANIM[like] ?? KIND_BY_VFX[skill.vfx] ?? 'orb';
  if ((anim === 'point' || like === 'point') && skill.vfx === 'magic') kind = 'blade';
  if ((anim === 'cry' || like === 'cry') && skill.vfx === 'sonic') kind = 'note';
  return { kind };
}

/** Mọi sự kiện timeline trong dữ liệu (kể cả muzzle, impact của đạn), cho các bước quét lúc khởi động. */
function allEvents(): FxEvent[] {
  const out: FxEvent[] = [];
  const add = (evs?: FxEvent[]) => {
    for (const e of evs ?? []) { out.push(e); if (e.projectile) add([...(e.projectile.muzzle ?? []), ...(e.projectile.impact ?? [])]); }
  };
  for (const v of Object.values(data.skills)) {
    add(v.timeline);
    add(v.timelineV2);
    if (v.projectile) add([...(v.projectile.muzzle ?? []), ...(v.projectile.impact ?? [])]);
  }
  return out;
}

/** Chữ của mọi fx text trong dữ liệu, để host.ts cài vào font chữ lớn (chữ ngoài bảng ký tự không hiện). */
export function vfxTexts(): string {
  return allEvents().map(e => (e.fx === 'text' ? e.text ?? '' : '')).join('');
}

/** Ảnh riêng của đầu đạn (tex) trong dữ liệu, để nạp sẵn lúc khởi động thay vì viên đầu mỗi trận vẽ hình code. */
export function vfxTextures(): string[] {
  const set = new Set<string>();
  for (const v of Object.values(data.skills)) if (v.projectile?.tex) set.add(v.projectile.tex);
  for (const e of allEvents()) if (e.projectile?.tex) set.add(e.projectile.tex);
  return [...set];
}
