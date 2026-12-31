// Đi Làm Lại. Số liệu ở @nxt/data comeback.json.
//   - Mốc hoạt động là daily.date: chỉ đổi khi chính người chơi ra lệnh (lệnh hệ thống như Tim, thư của server không chạy
//     daily_reset). after so ngày cũ với ngày mới ngay lúc daily.date đổi, nên save có từ trước cũng nhận ra được.
//   - Vắng từ awayDays ngày game, đã qua ải stage, cách đợt trước từ againDays ngày thì mở đợt (run) và gửi thư nghỉ phép.
//   - after của claim_idle cộng boost.pct phần trăm thưởng gốc. quick_idle không cộng: nhận nhanh trả tiền được tới nhiều lượt mỗi
//     ngày, nhân đôi là bán thưởng.
//   - comeback_claim { part }: idle là bù treo máy một lần, day là thưởng các ngày đã xong chưa nhận, final là đủ chuỗi.
//   - comeback_call { to }: gọi bạn bè, người cùng bang đang vắng. Server điền ctx.ext.comeback; offline chỉ gọi được bạn giả.
//     comeback_called (hệ thống) tới người vắng, người đó quay lại thì server báo người gọi bằng comeback_back (hệ thống).
import { comebackData, comebackMailText, eventTextOf } from '@nxt/data';
import type { ComebackData, ComebackTask, Reward } from '@nxt/data';
import type { ApplyResult, Command, CommandResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import { eventsOf } from '../events';
import type { GameEvent } from '../events';
import { dayKey } from '../reducers/daily';
import { mockFriendsOf } from '../reducers/friends';
import { idlePreview } from '../reducers/idle';
import { grant } from '../reducers/items';
import { addMail } from '../reducers/mail';
import { weekKey } from '../reducers/progression';
import { fail, isInt, ok } from '../reducers/util';
import { contentReleaseAt, releaseIds, releaseLabel } from '../release';
import type { PlayerState } from '../state';
import type { FeatureModule } from './types';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MAX_ID = 64;
const MAX_NAME = 32;
/** Số lượt gọi giữ lại để đếm tuần và nhận tin quay lại. */
const SENT_MAX = 20;
const CALLERS_MAX = 5;
/** Số tên liệt kê ở mỗi dòng của thư. */
const LIST_MAX = 5;
const MAIL_SOURCE = 'comeback';

export interface ComebackRun {
  at: number;
  /** Số ngày đã vắng. */
  away: number;
  idleClaimed: boolean;
  /** Ngày game đang đếm việc và số đếm từng việc (theo thứ tự chain.tasks). */
  date: string;
  counts: number[];
  /** Số ngày đã làm đủ việc, đã nhận thưởng. */
  done: number;
  claimed: number;
  /** Ngày game của lần làm đủ gần nhất. */
  doneDate: string;
  final: boolean;
}

export interface ComebackCaller { id: string; name: string; at: number }

export interface ComebackState {
  run?: ComebackRun;
  /** Người đã gọi trong lúc vắng. */
  callers: ComebackCaller[];
  /** Lượt mình đã gọi; back là người đó đã quay lại. */
  sent: { id: string; at: number; back?: boolean }[];
  /** Lần quay lại gần nhất có người gọi, để server báo họ. */
  returned?: { at: number; callers: string[] };
}

export type ComebackCommand =
  | { kind: 'comeback_claim'; part: 'idle' | 'day' | 'final' }
  | { kind: 'comeback_call'; to: string }
  | { kind: 'comeback_called'; from: string; name: string; at: number }
  | { kind: 'comeback_back'; from: string; name: string; at: number }
  /** start mở một đợt như vừa vắng days ngày, reset xóa nhánh. */
  | { kind: 'dev_comeback'; action: 'start' | 'reset'; days?: number };

type Cmd<K extends ComebackCommand['kind']> = Extract<ComebackCommand, { kind: K }>;

const data = (): ComebackData => comebackData;
const cleanId = (x: unknown): string => (typeof x === 'string' && x.length > 0 && x.length <= MAX_ID ? x : '');
const cleanName = (x: unknown): string => (typeof x === 'string' ? x.slice(0, MAX_NAME) : '');
const fill = (s: string, vars: Record<string, string | number>): string => s.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));

export const comebackOf = (state: PlayerState): ComebackState => state.comeback ?? { callers: [], sent: [] };
const set = (state: PlayerState, comeback: ComebackState): PlayerState => ({ ...state, comeback });
const setRun = (state: PlayerState, run: ComebackRun): PlayerState => set(state, { ...comebackOf(state), run });

/** Số ngày game từ a tới b (YYYY-MM-DD), 0 khi a rỗng hay hỏng. */
function dayGap(a: string, b: string): number {
  const n = (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS;
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

const newRun = (at: number, away: number, d: ComebackData): ComebackRun => ({
  at, away, idleClaimed: false, date: '', counts: d.chain.tasks.map(() => 0), done: 0, claimed: 0, doneDate: '', final: false
});

const runEnd = (r: ComebackRun, d: ComebackData): number => r.at + d.chain.windowDays * DAY_MS;

/** Đợt đang mở lúc now, null là không có hay đã hết hạn. */
export function comebackRun(state: PlayerState, now: number, d: ComebackData = data()): ComebackRun | null {
  const r = state.comeback?.run;
  return r && now < runEnd(r, d) ? r : null;
}

/** Đếm việc của run ở ngày day (sang ngày thì về 0). */
const onDay = (r: ComebackRun, day: string): ComebackRun => (r.date === day ? r : { ...r, date: day, counts: r.counts.map(() => 0) });

/** Thưởng bù treo máy: số giờ bù nhân thưởng mỗi phút của công thức treo máy ở ải hiện tại. */
export function comebackIdle(state: PlayerState, away: number, now: number, content: GameContent, d: ComebackData = data()): { hours: number; reward: Reward } {
  const hours = Math.min(d.idle.maxHours, away * d.idle.hoursPerDay);
  const reward = idlePreview(state, now, content).perMinute.map(x => ({ item: x.item, qty: Math.floor(x.qty * hours * 60) })).filter(x => x.qty > 0);
  return { hours, reward };
}

export interface ComebackView {
  away: number;
  endsAt: number;
  /** Còn nhân đôi treo máy tới mốc này, null là đã hết. */
  boostUntil: number | null;
  idle: { hours: number; reward: Reward; claimed: boolean };
  tasks: (ComebackTask & { have: number; done: boolean })[];
  days: number;
  done: number;
  /** Hôm nay đã làm đủ việc. */
  todayDone: boolean;
  /** Số ngày xong chưa nhận thưởng. */
  dayReady: number;
  daily: Reward;
  final: { reward: Reward; status: 'locked' | 'ready' | 'claimed' };
  claimable: number;
}

export function comebackView(state: PlayerState, at: { now: number; content: GameContent }, d: ComebackData = data()): ComebackView | null {
  const raw = comebackRun(state, at.now, d);
  if (!raw) return null;
  const day = dayKey(at.now, at.content.economy.daily);
  const r = onDay(raw, day);
  const boostUntil = r.at + d.boost.days * DAY_MS;
  const todayDone = r.doneDate === day;
  const dayReady = r.done - r.claimed;
  const finalReady = r.done >= d.chain.days && !r.final;
  return {
    away: r.away, endsAt: runEnd(r, d), boostUntil: at.now < boostUntil ? boostUntil : null,
    idle: { ...comebackIdle(state, r.away, at.now, at.content, d), claimed: r.idleClaimed },
    tasks: d.chain.tasks.map((t, i) => ({ ...t, have: Math.min(t.target, r.counts[i] ?? 0), done: (r.counts[i] ?? 0) >= t.target })),
    days: d.chain.days, done: r.done, todayDone, dayReady, daily: d.chain.daily,
    final: { reward: d.chain.final, status: r.final ? 'claimed' : finalReady ? 'ready' : 'locked' },
    claimable: (r.idleClaimed ? 0 : 1) + (dayReady > 0 ? 1 : 0) + (finalReady ? 1 : 0)
  };
}

/** Lượt gọi còn trong tuần và những người đã gọi mà còn chờ quay lại. */
export function comebackCalls(state: PlayerState, now: number, content: GameContent, d: ComebackData = data()): { left: number; waiting: string[] } {
  const daily = content.economy.daily;
  const week = weekKey(now, daily);
  const sent = comebackOf(state).sent;
  return {
    left: Math.max(0, d.call.perWeek - sent.filter(s => weekKey(s.at, daily) === week).length),
    waiting: sent.filter(s => !s.back && now < s.at + d.call.returnDays * DAY_MS).map(s => s.id)
  };
}

/** Người có lastSeen này gọi được chưa. */
export const comebackAway = (lastSeen: number, now: number, d: ComebackData = data()): boolean => lastSeen > 0 && now - lastSeen >= d.awayDays * DAY_MS;

// Quay lại

function mailBody(content: GameContent, fromDay: string, away: number, callers: readonly ComebackCaller[], opened: boolean, now: number): string {
  const t = comebackMailText;
  const { utcOffsetHours, resetHour } = content.economy.daily;
  const from = Date.parse(`${fromDay}T00:00:00Z`) + (resetHour - utcOffsetHours) * HOUR_MS;
  const since = (kind: 'hero' | 'chapter') => releaseIds(content, kind).filter(id => {
    const at = contentReleaseAt(content, kind, id);
    return at !== null && at > from && at <= now;
  }).map(id => releaseLabel(content, kind, id));
  const list = (xs: string[]) => ({ list: xs.slice(0, LIST_MAX).join(', ') });
  const heroes = since('hero');
  const chapters = since('chapter');
  const events = content.events.events
    .filter(e => e.start && e.end && Date.parse(e.start) <= now && now < Date.parse(e.end))
    .map(e => eventTextOf(e.id, e).name);
  const lines = [fill(t.hello, { days: away })];
  if (heroes.length) lines.push(fill(t.heroes, list(heroes)));
  if (chapters.length) lines.push(fill(t.chapters, list(chapters)));
  if (events.length) lines.push(fill(t.events, list(events)));
  if (lines.length === 1) lines.push(t.nothing);
  if (callers.length) lines.push(fill(t.callers, list(callers.map(c => c.name))));
  if (opened) lines.push(t.end);
  return lines.join('\n');
}

/** Người chơi vừa quay lại sau away ngày: mở đợt nếu đủ điều kiện, gửi thư, ghi người gọi để server báo họ. */
function comeBack(state: PlayerState, fromDay: string, away: number, ctx: Ctx, d: ComebackData): PlayerState {
  const c = comebackOf(state);
  const callers = c.callers.filter(x => ctx.now < x.at + d.call.returnDays * DAY_MS).slice(0, CALLERS_MAX);
  const open = state.campaign.cleared >= d.stage && (!c.run || ctx.now >= c.run.at + d.againDays * DAY_MS);
  if (!open && callers.length === 0) return c.callers.length ? set(state, { ...c, callers: [] }) : state;
  const reward = d.call.reward.map(r => ({ item: r.item, qty: r.qty * callers.length })).filter(r => r.qty > 0);
  const { mail } = addMail(state.mail, MAIL_SOURCE, comebackMailText.title, mailBody(ctx.content, fromDay, away, callers, open, ctx.now), reward, ctx);
  return set({ ...state, mail }, {
    ...c, callers: [], ...(open ? { run: newRun(ctx.now, away, d) } : {}),
    ...(callers.length ? { returned: { at: ctx.now, callers: callers.map(x => x.id) } } : {})
  });
}

const matches = (t: ComebackTask, e: GameEvent): boolean =>
  e.type === t.event && Object.entries(t.filter ?? {}).every(([k, v]) => e.tags?.[k] === v);

function countTasks(state: PlayerState, run: ComebackRun, events: readonly GameEvent[], ctx: Ctx, d: ComebackData): PlayerState {
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  if (run.done >= d.chain.days || run.doneDate === day) return state;
  const cur = onDay(run, day);
  const add = d.chain.tasks.map(t => events.reduce((n, e) => n + (matches(t, e) ? e.n : 0), 0));
  if (add.every(n => n === 0)) return state;
  const counts = d.chain.tasks.map((t, i) => Math.min(t.target, (cur.counts[i] ?? 0) + add[i]!));
  const full = d.chain.tasks.every((t, i) => counts[i]! >= t.target);
  return setRun(state, { ...cur, counts, ...(full ? { done: cur.done + 1, doneDate: day } : {}) });
}

/**
 * Cộng pct phần trăm thưởng gốc của claim_idle. Tính năng khác cũng cộng (Xin Xăm), nên thưởng gốc ghi vào meta.idleBase ở phần cộng
 * đầu tiên và mọi phần đều tính trên đó, không nhân chồng.
 */
function boostIdle(state: PlayerState, result: CommandResult, pct: number, ctx: Ctx): { state: PlayerState; result: CommandResult } | null {
  const base = (result.meta?.['idleBase'] as unknown as Reward | undefined) ?? result.reward;
  const extra = base.map(r => ({ item: r.item, qty: Math.floor(r.qty * pct / 100) })).filter(r => r.qty > 0);
  if (extra.length === 0) return null;
  const g = grant(state, extra, ctx);
  if (!g.ok) return null;
  const reward = result.reward.map(r => ({ ...r }));
  for (const x of extra) {
    const hit = reward.find(r => r.item === x.item);
    if (hit) hit.qty += x.qty;
    else reward.push(x);
  }
  const meta = { ...result.meta, idleBase: base as unknown as string, comebackPct: pct };
  return { state: g.state, result: { ...result, reward, meta } };
}

function after(start: PlayerState, cmd: Command, routed: ApplyResult & { ok: true }, ctx: Ctx): ApplyResult {
  if (ctx.system || cmd.kind === 'dev_comeback') return routed;
  const d = data();
  let state = routed.state;
  let result = routed.result;
  if (start.daily.date && start.daily.date !== state.daily.date) {
    const away = dayGap(start.daily.date, state.daily.date);
    if (away >= d.awayDays) state = comeBack(state, start.daily.date, away, ctx, d);
  }
  const run = comebackRun(state, ctx.now, d);
  if (run) {
    if (cmd.kind === 'claim_idle' && ctx.now < run.at + d.boost.days * DAY_MS) {
      const b = boostIdle(state, result, d.boost.pct, ctx);
      if (b) ({ state, result } = b);
    }
    state = countTasks(state, run, [...(result.events ?? []), ...eventsOf(cmd, start, state, result, ctx.content)], ctx, d);
  }
  return state === routed.state && result === routed.result ? routed : ok(state, result);
}

// Lệnh

function claim(state: PlayerState, cmd: Cmd<'comeback_claim'>, ctx: Ctx): ApplyResult {
  const d = data();
  const run = comebackRun(state, ctx.now, d);
  if (!run) return fail('Không có đợt Đi Làm Lại nào đang mở');
  let reward: Reward;
  let next: ComebackRun;
  if (cmd.part === 'idle') {
    if (run.idleClaimed) return fail('Đã lĩnh lương nghỉ phép');
    reward = comebackIdle(state, run.away, ctx.now, ctx.content, d).reward;
    next = { ...run, idleClaimed: true };
  } else if (cmd.part === 'day') {
    const n = run.done - run.claimed;
    if (n <= 0) return fail('Làm đủ ba việc trong ngày rồi nhận');
    reward = d.chain.daily.map(r => ({ item: r.item, qty: r.qty * n }));
    next = { ...run, claimed: run.done };
  } else if (cmd.part === 'final') {
    if (run.final) return fail('Đã nhận thưởng đủ bảy ngày');
    if (run.done < d.chain.days) return fail(`Mới xong ${run.done}/${d.chain.days} ngày`);
    reward = d.chain.final;
    next = { ...run, final: true };
  } else return fail('Không có phần thưởng này');
  const g = grant(setRun(state, next), reward, ctx);
  if (!g.ok) return fail(g.error);
  return ok(g.state, { reward, cost: [], meta: { part: cmd.part } });
}

function call(state: PlayerState, cmd: Cmd<'comeback_call'>, ctx: Ctx): ApplyResult {
  const d = data();
  const to = cleanId(cmd.to);
  if (!to) return fail('Người nhận không hợp lệ');
  const calls = comebackCalls(state, ctx.now, ctx.content, d);
  if (calls.waiting.includes(to)) return fail('Đã gọi người này rồi, chờ họ trả lời nhé');
  if (calls.left <= 0) return fail(`Tuần này đã gọi đủ ${d.call.perWeek} lượt`);
  const target = ctx.ext?.comeback
    ? ctx.ext.comeback.target
    : mockFriendsOf(state, ctx.now).map(m => ({ id: m.card.playerId, name: m.card.name, lastSeen: m.card.lastSeen })).find(m => m.id === to);
  if (!target || target.id !== to) return fail('Chỉ gọi được bạn bè hoặc người cùng bang');
  if (!comebackAway(target.lastSeen, ctx.now, d)) return fail(`Người này vẫn đi làm đều, vắng từ ${d.awayDays} ngày mới gọi được`);
  const c = comebackOf(state);
  const sent = [...c.sent.filter(s => s.id !== to || s.back || ctx.now - s.at < d.call.returnDays * DAY_MS), { id: to, at: ctx.now }].slice(-SENT_MAX);
  return ok(set(state, { ...c, sent }), { reward: [], cost: [], meta: { to, at: ctx.now, name: target.name, left: calls.left - 1 } });
}

function called(state: PlayerState, cmd: Cmd<'comeback_called'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh comeback_called chỉ server gửi');
  const id = cleanId(cmd.from);
  if (!id || !isInt(cmd.at) || cmd.at < 0) return fail('Người gọi không hợp lệ');
  const c = comebackOf(state);
  const drop = (why: string) => ok(state, { reward: [], cost: [], meta: { dropped: why } });
  if (dayGap(state.daily.date, dayKey(ctx.now, ctx.content.economy.daily)) < data().awayDays) return drop('active');
  const fresh = c.callers.filter(x => x.id !== id && ctx.now < x.at + data().call.returnDays * DAY_MS);
  if (fresh.length >= CALLERS_MAX) return drop('full');
  return ok(set(state, { ...c, callers: [...fresh, { id, name: cleanName(cmd.name), at: cmd.at }] }), { reward: [], cost: [], meta: { from: id } });
}

function back(state: PlayerState, cmd: Cmd<'comeback_back'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh comeback_back chỉ server gửi');
  const d = data();
  const c = comebackOf(state);
  // Lượt gọi còn chờ là chìa khóa chống nhận hai lần: báo lặp thì lượt đã có back.
  const i = c.sent.findIndex(s => s.id === cmd.from && !s.back && cmd.at >= s.at && cmd.at < s.at + d.call.returnDays * DAY_MS);
  if (i < 0) return ok(state, { reward: [], cost: [], meta: { dup: true } });
  const name = cleanName(cmd.name);
  const { mail } = addMail(state.mail, MAIL_SOURCE, fill(comebackMailText.back_title, { name }), fill(comebackMailText.back_body, { name }), d.call.reward, ctx);
  const sent = c.sent.map((s, k) => (k === i ? { ...s, back: true } : s));
  return ok(set({ ...state, mail }, { ...c, sent }), { reward: [], cost: [], meta: { from: cmd.from } });
}

function dev(state: PlayerState, cmd: Cmd<'dev_comeback'>, ctx: Ctx): ApplyResult {
  const { comeback: _drop, ...rest } = state;
  const clear = rest as PlayerState;
  if (cmd.action === 'reset') return ok(clear, { reward: [], cost: [] });
  if (cmd.action !== 'start') return fail('dev_comeback: action là start hoặc reset');
  const d = data();
  if (state.campaign.cleared < d.stage) return fail(`Cần qua ải ${d.stage}`);
  const days = Math.max(d.awayDays, Math.min(365, Math.floor(cmd.days ?? 8)));
  return ok(comeBack(clear, dayKey(ctx.now - days * DAY_MS, ctx.content.economy.daily), days, ctx, d), { reward: [], cost: [] });
}

// Dọn save

const nat = (x: unknown): number => (isInt(x) && x >= 0 ? x : 0);
const str = (x: unknown): string => (typeof x === 'string' && x.length <= 10 ? x : '');
const objects = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter(o => !!o && typeof o === 'object') : []);

function cleanRun(x: unknown, d: ComebackData): ComebackRun | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const o = x as Record<string, unknown>;
  if (!isInt(o['at']) || o['at'] <= 0) return undefined;
  const counts = Array.isArray(o['counts']) ? o['counts'] : [];
  const done = Math.min(d.chain.days, nat(o['done']));
  return {
    at: o['at'], away: nat(o['away']), idleClaimed: o['idleClaimed'] === true, date: str(o['date']),
    counts: d.chain.tasks.map((t, i) => Math.min(t.target, nat(counts[i]))), done, claimed: Math.min(done, nat(o['claimed'])),
    doneDate: str(o['doneDate']), final: o['final'] === true
  };
}

export const comebackFeature: FeatureModule<ComebackCommand> = {
  kinds: ['comeback_claim', 'comeback_call', 'comeback_called', 'comeback_back', 'dev_comeback'],
  apply(state, cmd, ctx) {
    switch (cmd.kind) {
      case 'comeback_claim': return claim(state, cmd, ctx);
      case 'comeback_call': return call(state, cmd, ctx);
      case 'comeback_called': return called(state, cmd, ctx);
      case 'comeback_back': return back(state, cmd, ctx);
      case 'dev_comeback': return dev(state, cmd, ctx);
    }
  },
  after,
  clean(s, raw) {
    const x = raw['comeback'];
    delete s.comeback;
    if (!x || typeof x !== 'object' || Array.isArray(x)) return;
    const o = x as Record<string, unknown>;
    const run = cleanRun(o['run'], data());
    const callers = objects(o['callers']).filter(c => cleanId(c['id']) && isInt(c['at'])).slice(0, CALLERS_MAX)
      .map(c => ({ id: c['id'] as string, name: cleanName(c['name']), at: nat(c['at']) }));
    const sent = objects(o['sent']).filter(c => cleanId(c['id']) && isInt(c['at'])).slice(-SENT_MAX)
      .map(c => ({ id: c['id'] as string, at: nat(c['at']), ...(c['back'] === true ? { back: true } : {}) }));
    const r = o['returned'] as Record<string, unknown> | undefined;
    const returned = r && typeof r === 'object' && isInt(r['at']) && Array.isArray(r['callers'])
      ? { at: r['at'], callers: r['callers'].filter((i): i is string => !!cleanId(i)).slice(0, CALLERS_MAX) } : undefined;
    if (!run && !returned && callers.length === 0 && sent.length === 0) return;
    s.comeback = { ...(run ? { run } : {}), callers, sent, ...(returned ? { returned } : {}) };
  }
};
