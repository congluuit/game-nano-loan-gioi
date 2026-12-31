// Chiến dịch: 15 chương (mùa 1 chương 1 đến 10, mùa 2 chương 11 đến 15), mỗi chương 30 ải, ải 10 và 20 là boss nhỏ, ải 30 là boss chương.
// Số liệu ở chapters.json (tên, pool, quái, boss, nền, đường cong cấp và sao địch, rương mốc); file này sinh ải tất định từ số thứ tự.
// Đổi công thức ở đây là đổi cân bằng chiến dịch.
// Luật sinh:
//   cấp, sao địch nội suy tuyến tính theo enemy.level, enemy.star của chương (ải 1 đến ải 30); ải có mục opening thì lấy cấp ở đó;
//   mọi địch của chương cộng enemy.bonus phần trăm máu, công, thủ (bù pool chương mạnh yếu khác nhau, thay cho trang bị);
//   sao của tướng gacha làm địch không vượt sao tối đa của bậc (progression.starMax), quái thì không có trần;
//   số địch, số suất quái, bonus thêm theo opening ở mấy ải đầu chiến dịch (luồng người mới: đội người chơi chỉ
//   có hai tướng khởi đầu cộng tướng khách, rồi thêm SSR của lượt Chiêu Mộ đầu), sau đó teamSize;
//   ải thường của chương có quái: mix.normal suất quái (thêm một suất ở ải chia hết cho mix.extraEvery), xoay vòng danh
//   sách monsters để quái nào cũng ra, không trùng nhau trong một ải (đội hình không cho hai tướng cùng id);
//   ải 10, 20: boss nhỏ miniBosses (thiếu thì tướng trong pool), cấp cộng bossLevel.mini; ải 30: boss chương, cấp cộng
//   bossLevel.chapter; boss cộng thêm bonus riêng (bù cơ chế từng boss: hồi máu, né, triệu hồi); ải boss chỉ bossEscorts
//   địch đi kèm, trong đó mix.boss suất quái, không có tướng hồi máu;
//   còn lại lấy ngẫu nhiên (tất định theo số ải) trong pool, mỗi vai tối đa roleCap người, hồi máu tối đa một.
// Mùa 2: quái của chương có thể mang tên riêng (monsterNames, ví dụ tuyến dưới của Thân Công Báo là Lính Quảng Cáo
// đổi tên); boss chương có thể kèm luật trận (boss.modifiers, ví dụ nước dâng của Thủy Tinh), StageDef.modifiers đưa vào
// BattleInput.modifiers của trận ải 30. Chương mở theo ngày ở release.json (khóa do core release.ts), file này không xét ngày.
// Số liệu enemy.bonus, boss.bonus chỉnh bằng scripts/campaign-tune.ts theo đội mẫu ngày N (scripts/campaign-lib.ts).
import { hashSeed, MODIFIER_KINDS, Rng } from '@nxt/sim';
import type { HeroDef, Modifier, TeamInput, UnitInput } from '@nxt/sim';
import chaptersJson from './chapters.json';
import { heroes } from './content';
import { economy } from './items';
import type { Reward } from './items';
import { progression } from './progression';

/**
 * bonus: phần trăm máu, công, thủ riêng của boss, cộng vào enemy.bonus của chương (âm là yếu đi); không ghi là 0.
 * modifiers: luật trận của ải boss chương (side 0 là GM, 1 là phe boss), không ghi là không có.
 */
export interface ChapterBoss { heroId: string; name: string; line: string; bonus?: number; modifiers?: Modifier[] }
export interface MiniBoss { heroId: string; name: string; bonus?: number }

export interface ChapterDef {
  id: number;
  name: string;
  intro: string;
  /** Chủ đề nền trận và cảnh (cho art và kịch bản), không hiện trong game. */
  theme: string;
  /** Tướng gacha làm địch thường của chương. */
  pool: string[];
  /** Quái (monsterOrder) trộn vào ải thường của chương. */
  monsters: string[];
  /** Tên hiển thị riêng của quái trong chương (UnitInput.name), khóa là id quái trong monsters. */
  monsterNames?: Record<string, string>;
  /** Boss chương ở ải 30. */
  boss: ChapterBoss;
  /** Boss nhỏ ở ải 10 và 20 theo thứ tự; thiếu thì bộ sinh tự chọn trong pool. */
  miniBosses: MiniBoss[];
  /** Nền trận, đường dẫn trong apps/game/public (ví dụ "bg/ch01.webp"). Chưa có ảnh thì trận dùng nền vẽ bằng code. */
  bg: string;
  /** Id nhạc trận (audio), "battle" là nhạc chung. */
  music: string;
  /**
   * Cấp và sao địch ở ải đầu và ải cuối chương, nội suy ở giữa. bonus: phần trăm máu, công, thủ cộng cho mọi địch của chương
   * (bù pool tướng chương mạnh yếu khác nhau, thay cho trang bị địch không có; âm là yếu đi), không ghi là 0.
   */
  enemy: { level: [number, number]; star: [number, number]; bonus?: number };
  /** Rương chương ở mốc ải (số thứ tự trong chương, 10, 20, 30), nhận bằng lệnh claim_chapter_chest. */
  chests: { at: number; reward: Reward }[];
}

export interface CampaignData {
  stagesPerChapter: number;
  /** Ải có số thứ tự trong chương chia hết cho bossEvery là ải boss. */
  bossEvery: number;
  /**
   * Vàng thưởng lần đầu của ải n: base + perStage × n, ải boss nhân bossMult. Cỡ 3 đến 4 phút vàng treo máy ở ải đó
   * IdleGoldPerMinute 20 + 6n: vàng chính đến từ treo máy, qua ải là phần thưởng nhỏ đều tay.
   */
  gold: { base: number; perStage: number; bossMult: number };
  /**
   * Ải 1, 2, 3.. của chiến dịch (luồng người mới); quá độ dài mảng thì theo luật chung. count: số địch (ải boss
   * tính cả boss, hộ tống là count - 1 nhưng không quá bossEscorts); level: cấp địch thay cho nội suy; monsters: số suất quái
   * thay cho mix (không quá số loại quái của chương); bonus: cộng thêm vào enemy.bonus của chương.
   */
  opening: OpeningStage[];
  /** Số địch của một ải (sim cho tối đa 5, không trùng tướng). */
  teamSize: number;
  /** Ải boss: số địch đi kèm boss (tính cả suất quái), để boss chứ không phải đám đông quyết định độ khó. */
  bossEscorts: number;
  /** Cấp boss cộng thêm so với cấp ải: boss nhỏ (ải 10, 20) và boss chương (ải 30). */
  bossLevel: { mini: number; chapter: number };
  /**
   * Trộn quái của chương: ải thường normal suất, ải thường có idx chia hết cho extraEvery thêm một suất;
   * ải boss boss suất hộ tống. Chương không có monsters thì toàn tướng pool.
   */
  mix: { normal: number; extraEvery: number; boss: number };
  /** Mỗi vai tối đa bấy nhiêu người trong đội địch (hồi máu luôn tối đa một). */
  roleCap: number;
  chapters: ChapterDef[];
}

export interface OpeningStage { count: number; level?: number; monsters?: number; bonus?: number }

export const campaign = chaptersJson as unknown as CampaignData;
export const CHAPTERS: readonly ChapterDef[] = campaign.chapters;
export const STAGES_PER_CHAPTER = campaign.stagesPerChapter;
export const MAX_STAGE = CHAPTERS.length * STAGES_PER_CHAPTER;

export interface StageDef {
  /** Số thứ tự toàn chiến dịch, 1 đến MAX_STAGE. */
  n: number;
  chapter: ChapterDef;
  /** Số thứ tự trong chương, 1 đến STAGES_PER_CHAPTER. */
  idx: number;
  /** Nhãn "chương-ải", ví dụ "2-30". Kịch bản (story/chapters.ts) gắn cảnh theo nhãn này. */
  label: string;
  /** Ải boss (boss nhỏ ở 10, 20 hoặc boss chương ở 30). */
  boss: boolean;
  /** Ải boss chương (ải cuối chương). */
  chapterBoss: boolean;
  enemyLevel: number;
  enemyStar: number;
  team: TeamInput;
  /** Luật trận của ải (boss chương có boss.modifiers), đưa vào BattleInput.modifiers. Không có là trận thường. */
  modifiers?: Modifier[];
  /** Vàng thưởng lần đầu (đã nhân boss). Đánh lại nhận economy.stage.replayGoldRate phần. */
  reward: number;
  /** Thưởng lần đầu ngoài vàng (kim cương theo economy.stage, ải boss thêm Phù Thiên Thư bossFirstClearTicket). */
  firstClear: Reward;
  seed: number;
}

/** Chương theo id (1 đến CHAPTERS.length), không có thì undefined. */
export function chapterById(id: number): ChapterDef | undefined {
  return CHAPTERS.find(c => c.id === id);
}

/** Số thứ tự toàn chiến dịch của ải idx trong chương chapter. */
export function stageNumber(chapter: number, idx: number): number {
  return (chapter - 1) * STAGES_PER_CHAPTER + idx;
}

/** Chương của ải n (n dưới 1 tính chương 1, vượt MAX_STAGE tính chương cuối). */
export function stageChapterId(n: number): number {
  const s = Math.max(1, Math.min(MAX_STAGE, Math.floor(n) || 1));
  return Math.floor((s - 1) / STAGES_PER_CHAPTER) + 1;
}

const FRONT_ROLES = new Set(['tank', 'warrior']);
const MID_ROLES = new Set(['assassin', 'control']);

/** Tướng gacha làm địch không vượt sao tối đa của bậc; quái và boss quái (monster) không gacha nên không có trần. */
const starFor = (id: string, star: number) => (heroes[id]!.monster ? star : Math.min(star, progression.starMax[heroes[id]!.rarity]));

/** Bonus máu, công, thủ theo phần trăm; 0 thì không gắn. */
const statBonus = (pct: number): Pick<UnitInput, 'bonus'> => {
  const v = Math.round(pct * 1000) / 1000;
  return v ? { bonus: (['hp', 'atk', 'def'] as const).map(stat => ({ stat, value: v })) } : {};
};

interface BossPick { heroId: string; name: string; level: number; bonus: number }

function placeTeam(ids: string[], rng: Rng, level: number, star: number, bonus: number, boss?: BossPick, names?: Record<string, string>): UnitInput[] {
  const free = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const take = (prefer: number[]): number => {
    const options = prefer.filter(c => free.has(c));
    const pool = options.length ? options : [...free];
    const c = rng.pick(pool);
    free.delete(c);
    return c;
  };
  const units: UnitInput[] = [];
  if (boss) {
    free.delete(1);
    units.push({ heroId: boss.heroId, level: boss.level, star: starFor(boss.heroId, star), cell: 1, boss: true, name: boss.name, ...statBonus(bonus + boss.bonus) });
  }
  for (const id of ids) {
    const def: HeroDef = heroes[id]!;
    const prefer = FRONT_ROLES.has(def.role) ? [0, 1, 2] : MID_ROLES.has(def.role) ? [3, 4, 5, 0, 2] : [6, 7, 8, 3, 5];
    const name = names?.[id];
    units.push({ heroId: id, level, star: starFor(id, star), cell: take(prefer), ...(name ? { name } : {}), ...statBonus(bonus) });
  }
  return units;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Quái của ải idx trong chương: số suất theo mix (hoặc want của opening), không quá số loại quái của chương và không quá cap,
 * xoay vòng danh sách monsters.
 */
function stageMonsters(chapter: ChapterDef, idx: number, boss: boolean, want: number | undefined, cap: number): string[] {
  const list = chapter.monsters;
  const { mix } = campaign;
  const slots = Math.min(list.length, cap, want ?? (boss ? mix.boss : mix.normal + (mix.extraEvery > 0 && idx % mix.extraEvery === 0 ? 1 : 0)));
  return Array.from({ length: slots }, (_, j) => list[(idx + j) % list.length]!);
}

export function stageDef(n: number): StageDef {
  const stage = Math.max(1, Math.min(MAX_STAGE, Math.floor(n) || 1));
  const chapter = CHAPTERS[stageChapterId(stage) - 1]!;
  const idx = stage - stageNumber(chapter.id, 0);
  const boss = idx % campaign.bossEvery === 0;
  const chapterBoss = idx === STAGES_PER_CHAPTER;
  const rng = new Rng(hashSeed('stage', stage));
  const opening: OpeningStage | undefined = campaign.opening[stage - 1];
  const count = opening?.count ?? campaign.teamSize;
  const t = STAGES_PER_CHAPTER > 1 ? (idx - 1) / (STAGES_PER_CHAPTER - 1) : 1;
  const enemyLevel = opening?.level ?? Math.max(1, Math.round(lerp(chapter.enemy.level[0], chapter.enemy.level[1], t)));
  const enemyStar = Math.max(1, Math.round(lerp(chapter.enemy.star[0], chapter.enemy.star[1], t)));
  let bossUnit: BossPick | undefined;
  if (chapterBoss) {
    const b = chapter.boss;
    bossUnit = { heroId: b.heroId, name: b.name, level: enemyLevel + campaign.bossLevel.chapter, bonus: b.bonus ?? 0 };
  } else if (boss) {
    const k = idx / campaign.bossEvery - 1;
    const mini: MiniBoss = chapter.miniBosses[k] ?? { heroId: chapter.pool[(k * 3) % chapter.pool.length]!, name: '' };
    bossUnit = { heroId: mini.heroId, name: mini.name || heroes[mini.heroId]!.name, level: enemyLevel + campaign.bossLevel.mini, bonus: mini.bonus ?? 0 };
  }
  const slots = bossUnit ? Math.min(count - 1, campaign.bossEscorts) : count;
  const monsters = stageMonsters(chapter, idx, boss, opening?.monsters, slots);
  const copy = chapter.pool.filter(id => id !== bossUnit?.heroId);
  const picks: string[] = [];
  const need = Math.max(0, slots - monsters.length);
  // Đội địch nhiều hồi máu, hỗ trợ thì trận dễ kéo tới hết giờ (90 giây, bên thủ thắng): mỗi vai tối đa roleCap người
  // (hồi máu tối đa một, ải boss không có hồi máu vì boss đã nhiều máu), tính cả boss và quái; hết lựa chọn thì bỏ luật.
  const roles = [bossUnit?.heroId, ...monsters].filter((id): id is string => !!id).map(id => heroes[id]!.role);
  const fits = (id: string) => {
    const role = heroes[id]!.role;
    return roles.filter(r => r === role).length < (role === 'healer' ? (bossUnit ? 0 : 1) : campaign.roleCap);
  };
  while (picks.length < need && copy.length) {
    const ok = copy.filter(fits);
    const id = (ok.length ? ok : copy)[rng.int(ok.length || copy.length)]!;
    copy.splice(copy.indexOf(id), 1);
    picks.push(id);
    roles.push(heroes[id]!.role);
  }
  const units = placeTeam([...monsters, ...picks], rng, enemyLevel, enemyStar, (chapter.enemy.bonus ?? 0) + (opening?.bonus ?? 0), bossUnit, chapter.monsterNames);
  const g = campaign.gold;
  const gem = boss ? economy.stage.bossFirstClearGem : economy.stage.firstClearGem;
  return {
    n: stage,
    chapter,
    idx,
    label: `${chapter.id}-${idx}`,
    boss,
    chapterBoss,
    enemyLevel,
    enemyStar,
    team: { units },
    ...(chapterBoss && chapter.boss.modifiers?.length ? { modifiers: chapter.boss.modifiers } : {}),
    reward: (g.base + g.perStage * stage) * (boss ? g.bossMult : 1),
    firstClear: [
      ...(gem > 0 ? [{ item: 'kimcuong', qty: gem }] : []),
      ...(boss && (economy.stage.bossFirstClearTicket ?? 0) > 0 ? [{ item: 'phu_thienthu', qty: economy.stage.bossFirstClearTicket! }] : [])
    ],
    seed: hashSeed('battle', stage)
  };
}

/** Lỗi dữ liệu chiến dịch (rỗng là hợp lệ). itemIds là mọi id vật phẩm có trong items.json. */
export function validateChapters(d: CampaignData, itemIds: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  if (!(d.stagesPerChapter > 0) || d.stagesPerChapter % d.bossEvery !== 0) errors.push('stagesPerChapter phải chia hết cho bossEvery');
  if (!(d.teamSize >= 1 && d.teamSize <= 5)) errors.push('teamSize phải trong 1 đến 5');
  if (!(Number.isInteger(d.bossEscorts) && d.bossEscorts >= d.mix.boss && d.bossEscorts < d.teamSize)) errors.push('bossEscorts phải trong mix.boss đến teamSize - 1');
  d.opening.forEach((o, i) => {
    const at = `opening ải ${i + 1}`;
    const boss = (i + 1) % d.bossEvery === 0;
    if (!(Number.isInteger(o.count) && o.count >= (boss ? 2 : 1) && o.count <= d.teamSize)) errors.push(`${at}: count phải trong ${boss ? 2 : 1} đến teamSize`);
    if (o.level !== undefined && !(Number.isInteger(o.level) && o.level >= 1)) errors.push(`${at}: level phải nguyên dương`);
    if (o.monsters !== undefined && !(Number.isInteger(o.monsters) && o.monsters >= 0)) errors.push(`${at}: monsters phải nguyên không âm`);
    if (o.bonus !== undefined && !(o.bonus > -0.9 && o.bonus < 1)) errors.push(`${at}: bonus phải trong -0,9 đến 1`);
  });
  if ([d.mix.normal, d.mix.extraEvery, d.mix.boss].some(v => !(Number.isInteger(v) && v >= 0))) errors.push('mix phải là số nguyên không âm');
  if (d.mix.normal + 1 >= d.teamSize || d.mix.boss + 1 >= d.teamSize) errors.push('mix để lại ít nhất một suất tướng pool');
  d.chapters.forEach((c, i) => {
    const at = `chương ${c.id}`;
    if (c.id !== i + 1) errors.push(`${at}: id phải là ${i + 1}`);
    for (const id of [...c.pool, ...c.monsters, c.boss.heroId, ...c.miniBosses.map(m => m.heroId)]) {
      if (!heroes[id]) errors.push(`${at}: không có tướng hoặc quái ${id}`);
    }
    for (const id of c.pool) if (heroes[id]?.monster) errors.push(`${at}: ${id} là quái, phải nằm trong monsters`);
    for (const id of c.monsters) if (heroes[id] && !heroes[id]!.monster) errors.push(`${at}: ${id} không phải quái`);
    if (c.pool.length < 5) errors.push(`${at}: pool cần ít nhất 5 tướng`);
    if (c.miniBosses.length > d.stagesPerChapter / d.bossEvery - 1) errors.push(`${at}: thừa miniBosses`);
    if (c.miniBosses.some(m => !m.name)) errors.push(`${at}: boss nhỏ thiếu tên`);
    for (const [id, name] of Object.entries(c.monsterNames ?? {})) {
      if (!c.monsters.includes(id)) errors.push(`${at}: monsterNames có ${id} không nằm trong monsters`);
      if (!name) errors.push(`${at}: monsterNames ${id} rỗng`);
    }
    for (const m of c.boss.modifiers ?? []) {
      if (!MODIFIER_KINDS.includes(m.kind)) errors.push(`${at}: luật boss lạ ${m.kind}`);
    }
    if (!c.bg) errors.push(`${at}: thiếu bg`);
    const [l0, l1] = c.enemy.level, [s0, s1] = c.enemy.star;
    if (!(l0 >= 1 && l1 >= l0)) errors.push(`${at}: enemy.level phải tăng dần từ 1`);
    if (!(s0 >= 1 && s1 >= s0 && s1 <= 10)) errors.push(`${at}: enemy.star phải tăng dần trong 1 đến 10`);
    // Tổng bonus của một địch phải lớn hơn -1 (chỉ số không âm); giữ trong -0,5 đến 3 để số liệu không trượt.
    for (const [what, b] of [['enemy.bonus', c.enemy.bonus], ['boss.bonus', c.boss.bonus], ...c.miniBosses.map(m => [`boss nhỏ ${m.heroId}`, m.bonus] as const)] as const) {
      if (b !== undefined && !(b > -0.5 && b < 3)) errors.push(`${at}: ${what} phải trong -0,5 đến 3`);
    }
    const seen = new Set<number>();
    for (const ch of c.chests) {
      if (!(Number.isInteger(ch.at) && ch.at >= 1 && ch.at <= d.stagesPerChapter) || seen.has(ch.at)) errors.push(`${at}: mốc rương ${ch.at} sai hoặc trùng`);
      seen.add(ch.at);
      if (ch.reward.length === 0) errors.push(`${at}: rương mốc ${ch.at} rỗng`);
      for (const r of ch.reward) {
        if (!itemIds.has(r.item)) errors.push(`${at}: rương mốc ${ch.at} có vật phẩm lạ ${r.item}`);
        if (!(Number.isInteger(r.qty) && r.qty > 0)) errors.push(`${at}: rương mốc ${ch.at} số lượng ${r.item} phải nguyên dương`);
      }
    }
  });
  return errors;
}
