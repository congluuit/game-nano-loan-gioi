// Nhiệm vụ ngày, Hoạt Động ngày và tuần, thành tựu có bậc, Việc Công Ty.
// Số liệu ở @nxt/data quests.ts (ctx.content.quests). trackEvents là bộ đếm nghe GameEvent (events.ts), apply gọi sau mỗi lệnh
// thành công. questBoard là hàm thuần cho màn Nhiệm vụ và chấm đỏ.
// Nhánh ngày, tuần lệch kỳ hiện tại đọc như rỗng; lệnh nhận và bộ đếm dựng lại nhánh đó (rollPeriod) trước khi ghi.
// Mọi thưởng qua grant. Lệnh nhận phát quest_claimed, achievement_claimed, company_claimed qua result.events.
import type { AchievementDef, CompanyTaskDef, DailyQuestDef, QuestCond, QuestMetric, Reward } from '@nxt/data';
import { mergeReward } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { CLIENT_EVENTS, eventMatches } from '../events';
import type { GameEvent } from '../events';
import { FEATURE_BATTLE_MODES } from '../state';
import type { PlayerState } from '../state';
import { isUnlocked, unlockLabel } from '../unlocks';
import { dayKey } from './daily';
import { grant } from './items';
import { codexPoints, weekKey } from './progression';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;
type ViewCtx = Pick<Ctx, 'now' | 'content'>;

export interface DailyQuestView {
  def: DailyQuestDef;
  progress: number;
  target: number;
  done: boolean;
  claimed: boolean;
  /** Tính năng của nhiệm vụ chưa mở: không đếm, hiện lockLabel ("Mở ở ải 1-10"). */
  locked: boolean;
  lockLabel?: string;
}

export interface MilestoneView {
  index: number;
  at: number;
  reward: Reward;
  ready: boolean;
  claimed: boolean;
}

export interface AchievementView {
  def: AchievementDef;
  /** Chỉ số bậc kế tiếp sẽ nhận; bằng tiers.length khi đã nhận hết. */
  tier: number;
  progress: number;
  /** Mục tiêu bậc kế tiếp (bậc cuối nếu đã xong). */
  target: number;
  reward: Reward;
  ready: boolean;
  maxed: boolean;
}

export interface CompanyView {
  /** Việc hiện tại; null là đã làm hết. */
  def: CompanyTaskDef | null;
  /** Chỉ số việc hiện tại (bằng số việc đã xong) và tổng số việc. */
  index: number;
  total: number;
  progress: number;
  target: number;
  ready: boolean;
  /** Việc thuộc chương người chơi chưa tới: chờ, không đếm. */
  waitChapter: boolean;
}

export interface QuestBoard {
  daily: DailyQuestView[];
  activity: number;
  activityMax: number;
  activityMilestones: MilestoneView[];
  weeklyActivity: number;
  weeklyMilestones: MilestoneView[];
  achievements: AchievementView[];
  company: CompanyView;
  /** Số việc nhận được ngay, cho chấm đỏ. */
  claimable: { daily: number; activity: number; achievements: number; company: number; total: number };
}

/** Chỉ số đọc thẳng từ state cho nhiệm vụ metric. */
export function questMetric(state: PlayerState, metric: QuestMetric, content: GameContent): number {
  switch (metric) {
    case 'campaign_cleared': return state.campaign.cleared;
    case 'heroes_owned': return Object.keys(state.heroes).length;
    case 'hero_level_max': return Object.values(state.heroes).reduce((m, h) => Math.max(m, h.level), 0);
    case 'heroes_awakened': return Object.values(state.heroes).filter(h => h.awakened).length;
    case 'codex_points': return codexPoints(state, content);
  }
}

/** Ngày và tuần game hiện tại theo ctx.now (cùng mốc reset với daily_reset). */
export function questPeriod(ctx: ViewCtx): { day: string; week: string } {
  const daily = ctx.content.economy.daily;
  return { day: dayKey(ctx.now, daily), week: weekKey(ctx.now, daily) };
}

/** Bảng nhiệm vụ cho UI. Nhánh ngày, tuần lệch kỳ hiện tại đọc như rỗng. */
export function questBoard(state: PlayerState, ctx: ViewCtx): QuestBoard {
  const q = ctx.content.quests;
  const s = state.quests;
  const { day, week } = questPeriod(ctx);
  const today = s.day === day;
  const thisWeek = s.week === week;
  const activity = today ? s.activity : 0;
  const weeklyActivity = thisWeek ? s.weeklyActivity : 0;

  const daily: DailyQuestView[] = q.daily.map(def => {
    const locked = !!def.feature && !isUnlocked(def.feature, state, ctx.content);
    const progress = def.metric ? questMetric(state, def.metric, ctx.content) : today ? (s.daily[def.id] ?? 0) : 0;
    const claimed = today && s.dailyClaimed.includes(def.id);
    return {
      def, progress: Math.min(progress, def.target), target: def.target, done: progress >= def.target, claimed, locked,
      ...(locked && def.feature ? { lockLabel: unlockLabel(def.feature, ctx.content) } : {})
    };
  });
  const milestones = (list: { at: number; reward: Reward }[], points: number, claimed: number[]): MilestoneView[] =>
    list.map((m, index) => ({ index, at: m.at, reward: m.reward, ready: points >= m.at && !claimed.includes(index), claimed: claimed.includes(index) }));
  const activityMilestones = milestones(q.activity.milestones, activity, today ? s.activityClaimed : []);
  const weeklyMilestones = milestones(q.weekly.milestones, weeklyActivity, thisWeek ? s.weeklyClaimed : []);

  const achievements: AchievementView[] = q.achievements.map(def => {
    const tier = Math.min(s.achClaimed[def.id] ?? 0, def.tiers.length);
    const maxed = tier >= def.tiers.length;
    const t = def.tiers[Math.min(tier, def.tiers.length - 1)]!;
    const progress = def.metric ? questMetric(state, def.metric, ctx.content) : (s.achievements[def.id] ?? 0);
    return { def, tier, progress, target: t.target, reward: t.reward, ready: !maxed && progress >= t.target, maxed };
  });

  const cDef = q.company[s.company.done] ?? null;
  const waitChapter = !!cDef && cDef.chapter > reachedChapter(state, ctx.content);
  const cProgress = !cDef || waitChapter ? 0 : cDef.metric ? questMetric(state, cDef.metric, ctx.content) : s.company.progress;
  const company: CompanyView = {
    def: cDef, index: s.company.done, total: q.company.length,
    progress: cDef ? Math.min(cProgress, cDef.target) : 0, target: cDef?.target ?? 0,
    ready: !!cDef && !waitChapter && cProgress >= cDef.target, waitChapter
  };

  const claimable = {
    daily: daily.filter(d => d.done && !d.claimed && !d.locked).length,
    activity: activityMilestones.filter(m => m.ready).length + weeklyMilestones.filter(m => m.ready).length,
    achievements: achievements.filter(a => a.ready).length,
    company: company.ready ? 1 : 0,
    total: 0
  };
  claimable.total = claimable.daily + claimable.activity + claimable.achievements + claimable.company;
  return {
    daily, activity, activityMax: q.activity.max, activityMilestones, weeklyActivity, weeklyMilestones, achievements, company, claimable
  };
}

// Bộ đếm

type QuestsSlice = PlayerState['quests'];

/** Nhánh ngày, tuần đưa về kỳ hiện tại: lệch kỳ thì dựng rỗng. Không lệch thì trả đúng object vào. */
function rollPeriod(s: QuestsSlice, day: string, week: string): QuestsSlice {
  let out = s;
  if (out.day !== day) out = { ...out, day, daily: {}, dailyClaimed: [], activity: 0, activityClaimed: [] };
  if (out.week !== week) out = { ...out, week, weeklyActivity: 0, weeklyClaimed: [] };
  return out;
}

/** Tiến độ mới của một bộ đếm sau các sự kiện khớp (sum cộng n, max giữ n lớn nhất), chặn ở cap. */
function count(cur: number, c: QuestCond, events: readonly GameEvent[], cap: number): number {
  if (!c.event || cur >= cap) return cur;
  let v = cur;
  for (const e of events) {
    if (!eventMatches(e, c.event, c.filter)) continue;
    v = c.mode === 'max' ? Math.max(v, e.n) : v + e.n;
  }
  return Math.min(v, cap);
}

/** Chương người chơi đang ở (chương của ải kế tiếp chưa qua). */
function reachedChapter(state: PlayerState, content: GameContent): number {
  return content.stageChapter(state.campaign.cleared + 1);
}

/**
 * Bộ đếm: cộng (hay lấy max) GameEvent.n vào nhiệm vụ ngày, chuỗi thành tựu đếm sự kiện và Việc Công Ty hiện tại có cùng event
 * và filter khớp. Nhiệm vụ ngày có feature chưa mở không đếm; Việc Công Ty của chương chưa tới không đếm. Tiến độ chặn ở mục tiêu
 * (thành tựu chặn ở mục tiêu bậc cuối). Có đếm thì nhánh ngày, tuần được đưa về kỳ hiện tại trước. Không có gì đổi thì trả đúng state vào.
 */
export function trackEvents(state: PlayerState, events: readonly GameEvent[], ctx: Ctx): PlayerState {
  if (events.length === 0) return state;
  const q = ctx.content.quests;
  const { day, week } = questPeriod(ctx);
  const s0 = state.quests;
  const base = s0.day === day ? s0.daily : {};

  let daily: Record<string, number> | null = null;
  for (const def of q.daily) {
    if (!def.event) continue;
    if (def.feature && !isUnlocked(def.feature, state, ctx.content)) continue;
    const cur = base[def.id] ?? 0;
    const next = count(cur, def, events, def.target);
    if (next !== cur) (daily ??= { ...base })[def.id] = next;
  }

  let achievements: Record<string, number> | null = null;
  for (const def of q.achievements) {
    if (!def.event || (s0.achClaimed[def.id] ?? 0) >= def.tiers.length) continue;
    const cur = s0.achievements[def.id] ?? 0;
    const next = count(cur, def, events, def.tiers[def.tiers.length - 1]!.target);
    if (next !== cur) (achievements ??= { ...s0.achievements })[def.id] = next;
  }

  let company = s0.company;
  const cDef = q.company[company.done];
  if (cDef?.event && cDef.chapter <= reachedChapter(state, ctx.content)) {
    const next = count(company.progress, cDef, events, cDef.target);
    if (next !== company.progress) company = { ...company, progress: next };
  }

  if (!daily && !achievements && company === s0.company) return state;
  let s = rollPeriod(s0, day, week);
  if (daily) s = { ...s, daily };
  if (achievements) s = { ...s, achievements };
  if (company !== s0.company) s = { ...s, company };
  return { ...state, quests: s };
}

// Lệnh

const BATTLE_MODES: readonly Cmd<'battle_end'>['mode'][] = ['campaign', 'tower', 'dungeon', 'elite', 'boss', 'arena', 'gate', 'guild_boss', 'maze', 'guild_war', 'endless', ...FEATURE_BATTLE_MODES];

/** Ghi một trận đã đánh xong: không đổi state, eventsOf phát battle_end và damage_dealt để bộ đếm nghe. */
export function battleEnd(state: PlayerState, cmd: Cmd<'battle_end'>, ctx: Ctx): ApplyResult {
  if (!BATTLE_MODES.includes(cmd.mode)) return fail(`Chế độ trận ${String(cmd.mode)} không hợp lệ`);
  if (typeof cmd.win !== 'boolean') return fail('Thiếu kết quả thắng thua');
  if (!isInt(cmd.lost) || cmd.lost < 0) return fail(`Số tướng ngã phải là số nguyên không âm, nhận ${cmd.lost}`);
  if (typeof cmd.damage !== 'number' || !Number.isFinite(cmd.damage) || cmd.damage < 0) return fail(`Sát thương không hợp lệ: ${cmd.damage}`);
  if (cmd.stage !== undefined && (!isInt(cmd.stage) || cmd.stage < 1 || cmd.stage > ctx.content.maxStage)) {
    return fail(`Không có ải ${cmd.stage}`);
  }
  return ok(state, { reward: [], cost: [] });
}

/**
 * Việc chỉ client biết: chỉ nhận loại trong CLIENT_EVENTS, eventsOf phát sự kiện cùng tên. codex_viewed phải kèm heroId
 * có trong content (thành tag heroId), loại khác không nhận heroId.
 */
export function clientEvent(state: PlayerState, cmd: Cmd<'client_event'>, ctx: Ctx): ApplyResult {
  if (!CLIENT_EVENTS.includes(cmd.event)) return fail(`Sự kiện ${String(cmd.event)} không nhận từ client`);
  if (cmd.event === 'codex_viewed') {
    if (typeof cmd.heroId !== 'string' || !ctx.content.sim.heroes[cmd.heroId]) return fail(`Không có tướng ${String(cmd.heroId)}`);
  } else if (cmd.heroId !== undefined) return fail(`Sự kiện ${cmd.event} không kèm tướng`);
  return ok(state, { reward: [], cost: [] });
}

function questsLocked(state: PlayerState, ctx: Ctx): ApplyResult | null {
  if (isUnlocked('quests', state, ctx.content)) return null;
  return fail(`Nhiệm vụ chưa mở (${unlockLabel('quests', ctx.content)})`);
}

/** Nhận nhiệm vụ ngày: cộng points vào Hoạt Động ngày (tới trần) và cùng số đó vào tuần. */
export function claimQuest(state: PlayerState, cmd: Cmd<'claim_quest'>, ctx: Ctx): ApplyResult {
  const locked = questsLocked(state, ctx);
  if (locked) return locked;
  const def = ctx.content.quests.daily.find(d => d.id === cmd.id);
  if (!def) return fail(`Không có nhiệm vụ ngày ${String(cmd.id)}`);
  if (def.feature && !isUnlocked(def.feature, state, ctx.content)) {
    return fail(`Nhiệm vụ này chưa mở (${unlockLabel(def.feature, ctx.content)})`);
  }
  const { day, week } = questPeriod(ctx);
  const s = rollPeriod(state.quests, day, week);
  if (s.dailyClaimed.includes(def.id)) return fail('Hôm nay đã nhận nhiệm vụ này');
  const progress = def.metric ? questMetric(state, def.metric, ctx.content) : (s.daily[def.id] ?? 0);
  if (progress < def.target) return fail(`Chưa xong nhiệm vụ (${progress}/${def.target})`);
  const activity = Math.min(ctx.content.quests.activity.max, s.activity + def.points);
  const points = activity - s.activity;
  const quests: QuestsSlice = {
    ...s, dailyClaimed: [...s.dailyClaimed, def.id], activity, weeklyActivity: s.weeklyActivity + points
  };
  return ok({ ...state, quests }, {
    reward: [], cost: [], meta: { points }, events: [{ type: 'quest_claimed', n: 1, tags: { id: def.id } }]
  });
}

/** Nhận rương mốc Hoạt Động ngày hoặc tuần. */
export function claimActivity(state: PlayerState, cmd: Cmd<'claim_activity'>, ctx: Ctx): ApplyResult {
  const locked = questsLocked(state, ctx);
  if (locked) return locked;
  const q = ctx.content.quests;
  if (cmd.scope !== 'daily' && cmd.scope !== 'weekly') return fail(`Loại mốc ${String(cmd.scope)} không hợp lệ`);
  const list = cmd.scope === 'daily' ? q.activity.milestones : q.weekly.milestones;
  if (!isInt(cmd.index) || cmd.index < 0 || cmd.index >= list.length) return fail(`Không có mốc ${cmd.index}`);
  const m = list[cmd.index]!;
  const { day, week } = questPeriod(ctx);
  const s = rollPeriod(state.quests, day, week);
  const points = cmd.scope === 'daily' ? s.activity : s.weeklyActivity;
  const claimed = cmd.scope === 'daily' ? s.activityClaimed : s.weeklyClaimed;
  if (claimed.includes(cmd.index)) return fail(cmd.scope === 'daily' ? 'Hôm nay đã nhận mốc này' : 'Tuần này đã nhận mốc này');
  if (points < m.at) return fail(`Chưa đủ điểm Hoạt Động (${points}/${m.at})`);
  const next: QuestsSlice = cmd.scope === 'daily'
    ? { ...s, activityClaimed: [...s.activityClaimed, cmd.index] }
    : { ...s, weeklyClaimed: [...s.weeklyClaimed, cmd.index] };
  const granted = grant({ ...state, quests: next }, m.reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward: m.reward, cost: [] });
}

/** Nhận bậc kế tiếp của chuỗi thành tựu; bậc có title thì thêm danh hiệu `<id>:<bậc>`. */
export function claimAchievement(state: PlayerState, cmd: Cmd<'claim_achievement'>, ctx: Ctx): ApplyResult {
  const locked = questsLocked(state, ctx);
  if (locked) return locked;
  const def = ctx.content.quests.achievements.find(a => a.id === cmd.id);
  if (!def) return fail(`Không có thành tựu ${String(cmd.id)}`);
  const s = state.quests;
  const tier = s.achClaimed[def.id] ?? 0;
  if (tier >= def.tiers.length) return fail('Đã nhận hết các bậc của thành tựu này');
  const t = def.tiers[tier]!;
  const progress = def.metric ? questMetric(state, def.metric, ctx.content) : (s.achievements[def.id] ?? 0);
  if (progress < t.target) return fail(`Chưa đạt bậc này (${progress}/${t.target})`);
  const title = `${def.id}:${tier}`;
  const quests: QuestsSlice = {
    ...s,
    achClaimed: { ...s.achClaimed, [def.id]: tier + 1 },
    ...(t.title && !s.titles.includes(title) ? { titles: [...s.titles, title] } : {})
  };
  const granted = grant({ ...state, quests }, t.reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, {
    reward: t.reward, cost: [], ...(t.title ? { meta: { title } } : {}),
    events: [{ type: 'achievement_claimed', n: 1, tags: { id: def.id, tier } }]
  });
}

/**
 * Nhận Việc Công Ty hiện tại, chuyển sang việc kế (tiến độ về 0). Từ không cần mở Nhiệm vụ: thẻ Việc tiếp theo ở màn
 * Nhà dẫn đường người mới từ ải 0.
 */
export function claimCompany(state: PlayerState, _cmd: Cmd<'claim_company'>, ctx: Ctx): ApplyResult {
  const s = state.quests;
  const def = ctx.content.quests.company[s.company.done];
  if (!def) return fail('Đã làm hết Việc Công Ty');
  if (def.chapter > reachedChapter(state, ctx.content)) return fail(`Việc này mở khi tới chương ${def.chapter}`);
  const progress = def.metric ? questMetric(state, def.metric, ctx.content) : s.company.progress;
  if (progress < def.target) return fail(`Chưa xong việc (${progress}/${def.target})`);
  const quests: QuestsSlice = { ...s, company: { done: s.company.done + 1, progress: 0 } };
  const granted = grant({ ...state, quests }, def.reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, {
    reward: def.reward, cost: [], events: [{ type: 'company_claimed', n: 1, tags: { id: def.id } }]
  });
}

/** Đeo danh hiệu đã có; chuỗi rỗng là tháo. */
export function setTitle(state: PlayerState, cmd: Cmd<'set_title'>, _ctx: Ctx): ApplyResult {
  if (typeof cmd.title !== 'string') return fail('Danh hiệu không hợp lệ');
  if (cmd.title !== '' && !state.quests.titles.includes(cmd.title)) return fail('Chưa có danh hiệu này');
  if (state.profile.title === cmd.title) return ok(state, { reward: [], cost: [] });
  return ok({ ...state, profile: { ...state.profile, title: cmd.title } }, { reward: [], cost: [] });
}

/** Dev: đặt tiến độ nhiệm vụ ngày, chuỗi thành tựu đếm sự kiện, hoặc Việc Công Ty hiện tại ('company'). */
export function devQuest(state: PlayerState, cmd: Cmd<'dev_quest'>, ctx: Ctx): ApplyResult {
  if (!isInt(cmd.value) || cmd.value < 0) return fail(`Giá trị phải là số nguyên không âm, nhận ${cmd.value}`);
  const q = ctx.content.quests;
  const s0 = state.quests;
  const done = (quests: QuestsSlice) => ok({ ...state, quests }, { reward: [], cost: [] });
  if (cmd.id === 'company') {
    const def = q.company[s0.company.done];
    if (!def) return fail('Đã làm hết Việc Công Ty');
    if (def.metric) return fail(`Việc ${def.id} đọc thẳng chỉ số ${def.metric}, không đặt được`);
    return done({ ...s0, company: { ...s0.company, progress: cmd.value } });
  }
  const daily = q.daily.find(d => d.id === cmd.id);
  if (daily) {
    if (daily.metric) return fail(`Nhiệm vụ ${daily.id} đọc thẳng chỉ số ${daily.metric}, không đặt được`);
    const { day, week } = questPeriod(ctx);
    const s = rollPeriod(s0, day, week);
    return done({ ...s, daily: { ...s.daily, [daily.id]: cmd.value } });
  }
  const ach = q.achievements.find(a => a.id === cmd.id);
  if (ach) {
    if (ach.metric) return fail(`Thành tựu ${ach.id} đọc thẳng chỉ số ${ach.metric}, không đặt được`);
    return done({ ...s0, achievements: { ...s0.achievements, [ach.id]: cmd.value } });
  }
  return fail(`Không có nhiệm vụ ${String(cmd.id)}`);
}

/**
 * Nhận hết một tab Nhiệm vụ (người mới): daily là mọi nhiệm vụ ngày đã xong rồi mọi rương mốc Hoạt Động ngày đủ
 * điểm (điểm vừa cộng tính luôn), weekly là mọi rương mốc tuần đủ điểm, achievements là mọi bậc thành tựu đã đạt (một chuỗi đạt
 * nhiều bậc thì nhận lần lượt). Gọi đúng reducer của lệnh lẻ nên luật và sự kiện như nhận từng cái; nhiệm vụ ngày ghi thêm
 * activity_gained như eventsOf của claim_quest. Không có gì để nhận thì từ chối. meta.count là số lần nhận.
 */
export function claimQuestsAll(state: PlayerState, cmd: Cmd<'claim_quests_all'>, ctx: Ctx): ApplyResult {
  const locked = questsLocked(state, ctx);
  if (locked) return locked;
  if (cmd.scope !== 'daily' && cmd.scope !== 'weekly' && cmd.scope !== 'achievements') return fail(`Loại ${String(cmd.scope)} không hợp lệ`);
  let s = state;
  const reward: Reward = [];
  const events: GameEvent[] = [];
  let count = 0;
  const take = (r: ApplyResult): boolean => {
    if (!r.ok) return false;
    s = r.state;
    reward.push(...r.result.reward);
    events.push(...(r.result.events ?? []));
    count++;
    return true;
  };
  const q = ctx.content.quests;
  if (cmd.scope === 'daily') {
    for (const d of q.daily) {
      const r = claimQuest(s, { kind: 'claim_quest', id: d.id }, ctx);
      const pts = r.ok ? Math.floor(Number(r.result.meta?.['points'] ?? 0)) : 0;
      if (take(r) && pts > 0) events.push({ type: 'activity_gained', n: pts, tags: { id: d.id } });
    }
  }
  if (cmd.scope === 'daily' || cmd.scope === 'weekly') {
    const list = cmd.scope === 'daily' ? q.activity.milestones : q.weekly.milestones;
    for (let i = 0; i < list.length; i++) take(claimActivity(s, { kind: 'claim_activity', scope: cmd.scope, index: i }, ctx));
  }
  if (cmd.scope === 'achievements') {
    for (const a of q.achievements) {
      for (let t = 0; t < a.tiers.length; t++) if (!take(claimAchievement(s, { kind: 'claim_achievement', id: a.id }, ctx))) break;
    }
  }
  if (count === 0) return fail('Chưa có gì để nhận');
  return ok(s, { reward: mergeReward(reward), cost: [], meta: { count }, events });
}
