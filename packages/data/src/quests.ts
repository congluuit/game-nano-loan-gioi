// Nhiệm vụ ngày, mốc Hoạt Động ngày và tuần, thành tựu có bậc, Việc Công Ty theo chương.
// Số liệu ở quests.json, achievements.json, company_tasks.json; chữ ở text/quests.vi.json. Luật đếm và nhận ở @nxt/core reducers/quests.ts.
// Mỗi nhiệm vụ là một bộ đếm: hoặc nghe sự kiện (event, filter, mode) của @nxt/core events.ts, hoặc đọc thẳng chỉ số từ state (metric).
import questsJson from './quests.json';
import achievementsJson from './achievements.json';
import companyJson from './company_tasks.json';
import questTextJson from './text/quests.vi.json';
import { items } from './items';
import type { Reward } from './items';
import { CHAPTERS, MAX_STAGE, STAGES_PER_CHAPTER } from './stages';
import { unlockData } from './unlocks';
import type { FeatureId } from './unlocks';

/**
 * Chỉ số đọc thẳng từ state, dùng cho mốc tích lũy có từ trước khi có nhiệm vụ (không cần đếm sự kiện):
 * campaign_cleared (ải cao nhất đã qua), heroes_owned (số tướng sở hữu), hero_level_max (cấp cao nhất trong các tướng),
 * heroes_awakened (số tướng đã thức tỉnh), codex_points (điểm Lục).
 */
export type QuestMetric = 'campaign_cleared' | 'heroes_owned' | 'hero_level_max' | 'heroes_awakened' | 'codex_points';
export const QUEST_METRICS: readonly QuestMetric[] = ['campaign_cleared', 'heroes_owned', 'hero_level_max', 'heroes_awakened', 'codex_points'];

/**
 * Nơi nút "Đi tới" dẫn tới. Client đổi sang màn (Screen) hoặc popup; đích chưa có ở phase hiện tại thì nút hiện "Sắp có".
 * login là popup lịch đăng nhập.
 */
export type QuestGoto =
  | 'home' | 'campaign' | 'formation' | 'heroes' | 'summon' | 'equipment' | 'codex' | 'mail' | 'login'
  | 'dungeon' | 'shop' | 'arena' | 'tower' | 'minigame' | 'expedition' | 'gate' | 'boss' | 'theater' | 'puzzle' | 'duel';
export const QUEST_GOTOS: readonly QuestGoto[] = [
  'home', 'campaign', 'formation', 'heroes', 'summon', 'equipment', 'codex', 'mail', 'login',
  'dungeon', 'shop', 'arena', 'tower', 'minigame', 'expedition', 'gate', 'boss', 'theater', 'puzzle', 'duel'
];

/** Giá trị lọc so khớp bằng === với GameEvent.tags. */
export type QuestFilter = Record<string, string | number | boolean>;

/** Điều kiện đếm: có event thì cộng GameEvent.n của sự kiện khớp filter (mode max thì lấy n lớn nhất), có metric thì đọc state. */
export interface QuestCond {
  /** Loại sự kiện (GameEventType của @nxt/core). */
  event?: string;
  filter?: QuestFilter;
  /** sum (mặc định): cộng dồn n. max: giữ n lớn nhất từng thấy. */
  mode?: 'sum' | 'max';
  metric?: QuestMetric;
}

export interface DailyQuestDef extends QuestCond {
  id: string;
  target: number;
  /** Điểm Hoạt Động khi nhận (cộng cả ngày lẫn tuần). */
  points: number;
  goto: QuestGoto;
  /** Chưa mở tính năng này thì nhiệm vụ hiện khóa "Mở ở ải X" và không đếm. */
  feature?: FeatureId;
}

export interface ActivityMilestone { at: number; reward: Reward }

export interface AchievementTier {
  target: number;
  reward: Reward;
  /** Bậc này tặng danh hiệu (tên danh hiệu là tên bậc trong text/quests.vi.json). */
  title?: boolean;
}

/** Chuỗi thành tựu: tiến độ trọn đời, nhận lần lượt từng bậc. */
export interface AchievementDef extends QuestCond {
  id: string;
  goto?: QuestGoto;
  tiers: AchievementTier[];
}

/** Việc Công Ty: chuỗi tuần tự theo chương, làm xong việc này mới hiện việc sau. Việc của chương c chỉ đếm khi đã tới chương c. */
export interface CompanyTaskDef extends QuestCond {
  id: string;
  chapter: number;
  target: number;
  reward: Reward;
  goto?: QuestGoto;
}

export interface QuestData {
  /** Điểm Hoạt Động ngày: trần max, mốc rương. */
  activity: { max: number; milestones: ActivityMilestone[] };
  /** Mốc Hoạt Động tuần (điểm tuần cộng cùng điểm ngày). */
  weekly: { milestones: ActivityMilestone[] };
  daily: DailyQuestDef[];
  achievements: AchievementDef[];
  /** Theo thứ tự làm. */
  company: CompanyTaskDef[];
}

export const questData: QuestData = {
  ...(questsJson as unknown as Pick<QuestData, 'activity' | 'weekly' | 'daily'>),
  achievements: (achievementsJson as unknown as { achievements: AchievementDef[] }).achievements,
  company: (companyJson as unknown as { tasks: CompanyTaskDef[] }).tasks
};

export interface QuestText { name: string; desc: string }
/** tiers: tên từng bậc (cũng là danh hiệu nếu bậc có title), cùng độ dài với tiers của chuỗi. */
export interface AchievementText extends QuestText { tiers: string[] }

interface QuestTextFile {
  daily: Record<string, QuestText>;
  achievements: Record<string, AchievementText>;
  company: Record<string, QuestText>;
}

const questText = questTextJson as unknown as QuestTextFile;

/** Chữ của nhiệm vụ ngày hoặc Việc Công Ty; desc có thể chứa {n} là mục tiêu. Thiếu thì dùng id. */
export function questTextOf(kind: 'daily' | 'company', id: string): QuestText {
  return questText[kind]?.[id] ?? { name: id, desc: '' };
}

export function achievementTextOf(id: string): AchievementText {
  return questText.achievements?.[id] ?? { name: id, desc: '', tiers: [] };
}

/** Thay {n} trong mô tả bằng mục tiêu. */
export function questDesc(desc: string, target: number): string {
  return desc.replace(/\{n\}/g, target.toLocaleString('vi-VN'));
}

/**
 * Lỗi dữ liệu nhiệm vụ (rỗng là hợp lệ). Loại sự kiện (event) không kiểm ở đây vì GameEventType nằm ở @nxt/core:
 * test của core so mọi event với GAME_EVENTS.
 */
export function validateQuests(d: QuestData): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const features = new Set(unlockData.features.map(f => f.id));
  const posInt = (n: unknown): boolean => typeof n === 'number' && Number.isInteger(n) && n > 0;
  const reward = (where: string, r: Reward, allowEmpty = false) => {
    if (!Array.isArray(r) || (!allowEmpty && r.length === 0)) { errors.push(`${where}: thưởng rỗng`); return; }
    for (const e of r) {
      if (!items[e.item]) errors.push(`${where}: không có vật phẩm ${e.item}`);
      if (!posInt(e.qty)) errors.push(`${where}: số lượng ${e.item} phải nguyên dương, đang ${e.qty}`);
    }
  };
  const cond = (id: string, c: QuestCond & { goto?: QuestGoto }) => {
    if (ids.has(id)) errors.push(`trùng id ${id}`);
    ids.add(id);
    if (!c.event === !c.metric) errors.push(`${id}: cần đúng một trong event, metric`);
    if (c.metric && !QUEST_METRICS.includes(c.metric)) errors.push(`${id}: metric ${c.metric} không có`);
    if (c.metric && (c.filter || c.mode)) errors.push(`${id}: metric không đi cùng filter, mode`);
    if (c.mode && c.mode !== 'sum' && c.mode !== 'max') errors.push(`${id}: mode ${c.mode} không hợp lệ`);
    if (c.filter) {
      for (const [k, v] of Object.entries(c.filter)) {
        if (!['string', 'number', 'boolean'].includes(typeof v)) errors.push(`${id}: filter ${k} phải là chuỗi, số hoặc đúng sai`);
      }
    }
    if (c.goto !== undefined && !QUEST_GOTOS.includes(c.goto)) errors.push(`${id}: goto ${c.goto} không có`);
  };
  const milestones = (where: string, list: ActivityMilestone[], max?: number) => {
    let prev = 0;
    list.forEach((m, i) => {
      if (!posInt(m.at) || m.at <= prev) errors.push(`${where} mốc ${i}: at phải tăng dần, đang ${m.at}`);
      if (max !== undefined && m.at > max) errors.push(`${where} mốc ${i}: at ${m.at} vượt trần ${max}`);
      reward(`${where} mốc ${i}`, m.reward);
      prev = m.at;
    });
  };

  if (!posInt(d.activity.max)) errors.push('activity.max phải nguyên dương');
  milestones('activity', d.activity.milestones, d.activity.max);
  milestones('weekly', d.weekly.milestones);

  for (const q of d.daily) {
    cond(q.id, q);
    if (!posInt(q.target)) errors.push(`${q.id}: target phải nguyên dương`);
    if (!posInt(q.points)) errors.push(`${q.id}: points phải nguyên dương`);
    if (q.goto === undefined) errors.push(`${q.id}: thiếu goto`);
    if (q.feature !== undefined && !features.has(q.feature)) errors.push(`${q.id}: feature ${q.feature} không có trong unlocks.json`);
  }
  if (d.daily.reduce((s, q) => s + q.points, 0) < d.activity.max) errors.push('tổng điểm nhiệm vụ ngày dưới activity.max');

  for (const a of d.achievements) {
    cond(a.id, a);
    if (a.tiers.length === 0) errors.push(`${a.id}: không có bậc`);
    let prev = 0;
    a.tiers.forEach((t, i) => {
      if (!posInt(t.target) || t.target <= prev) errors.push(`${a.id} bậc ${i}: target phải nguyên dương, tăng dần`);
      reward(`${a.id} bậc ${i}`, t.reward);
      prev = t.target;
    });
  }

  const perChapter = new Map<number, number>();
  let prevChapter = 1;
  for (const t of d.company) {
    cond(t.id, t);
    if (!posInt(t.target)) errors.push(`${t.id}: target phải nguyên dương`);
    reward(t.id, t.reward);
    if (!posInt(t.chapter) || t.chapter > CHAPTERS.length) { errors.push(`${t.id}: chương ${t.chapter} không có`); continue; }
    if (t.chapter < prevChapter) errors.push(`${t.id}: chương ${t.chapter} đứng sau chương ${prevChapter}`);
    prevChapter = t.chapter;
    const n = (perChapter.get(t.chapter) ?? 0) + 1;
    perChapter.set(t.chapter, n);
    const want = `cty_${String(t.chapter).padStart(2, '0')}_${String(n).padStart(2, '0')}`;
    if (t.id !== want) errors.push(`${t.id}: id phải là ${want} (việc thứ ${n} của chương ${t.chapter})`);
    if (t.metric === 'campaign_cleared' && t.target > Math.min(MAX_STAGE, t.chapter * STAGES_PER_CHAPTER)) {
      errors.push(`${t.id}: qua ải ${t.target} vượt ải cuối chương ${t.chapter}`);
    }
  }
  for (let c = 1; c <= CHAPTERS.length; c++) {
    const n = perChapter.get(c) ?? 0;
    if (n !== COMPANY_PER_CHAPTER) errors.push(`chương ${c} có ${n} Việc Công Ty, cần ${COMPANY_PER_CHAPTER}`);
  }
  return errors;
}

/** Số Việc Công Ty mỗi chương (8 đến 10 việc; mùa 1 chốt 10). */
export const COMPANY_PER_CHAPTER = 10;
