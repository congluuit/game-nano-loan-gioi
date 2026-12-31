// Thông báo toàn server (push), cron.ts gọi runPushBroadcast mỗi lần chạy:
//   boss_new:    Boss thế giới của ngày game mới (bossOfDay), khóa boss_new:<ngày>.
//   event_start: sự kiện bắt đầu trong eventWithinHours giờ trước (đọc KV live:events cron vừa ghi, admin đặt tay cũng theo;
//                thiếu thì tính theo lịch trong data), khóa event_start:<id>:<lượt>. Bỏ qua sự kiện lớp cố định repeat weekly
//                ô vòng xoay của tuần đã là thông báo "tuần mới".
//   season_new, mùa nội dung mới bắt đầu trong eventWithinHours giờ trước (contentSeasonAt), chữ theo chủ đề mùa (đè của
//                admin ở live:events seasons trước), khóa season_new:<số mùa>.
//   holiday_start, bản lễ (def.holiday) mở trong eventWithinHours giờ trước, bỏ bản trong live:events holidaysOff, khóa
//                holiday_start:<id bản>. Bản lễ không báo thêm event_start.
// Hai loại gửi theo lựa chọn event_start của người chơi (không thêm cột push_prefs), chữ lấy pushLine theo khóa line
// (text/push.vi.json lines.season_new, lines.holiday_start), file chữ chưa có thì dùng câu dự phòng trong file này.
// Mỗi việc gửi cho người bật loại đó, lấy lượt maxPerDay chung với lịch riêng. Trong giờ yên lặng không gửi gì (chạy lại sau giờ
// yên lặng thì gửi tiếp). Tiến độ từng việc cất ở KV push:bc:<khóa> (con trỏ player_id, xong chưa), nên chạy lại không gửi trùng.
// Giới hạn: mỗi lần chạy tối đa broadcastPerRun thiết bị (online/push.json) để không vượt số subrequest của một lần cron.
// Chạy ở cron riêng PUSH_CRON 08:00 giờ Việt Nam (cron.ts), không chạy ở cron 05:00 (giờ yên lặng).
// Mở rộng khi đông người: thêm trigger mỗi giờ từ 8 đến 21 giờ (mỗi lần gửi tiếp một trang), hoặc đẩy mỗi trang vào một Queue
// riêng (consumer gọi sendToDevices) để gửi song song không giới hạn theo một lần chạy.
import { activeEvents, dayKey, defaultContent } from '@nxt/core';
import type { GameContent, LiveEvents, PushKind } from '@nxt/core';
import { bossOfDay, contentSeasonAt, contentSeasonRange, eventTextOf, fillPushText, onlinePush, pushLine, seasonThemeOf } from '@nxt/data';
import type { PushLine } from '@nxt/data';
import type { Env } from '../env';
import { inQuiet } from './quiet';
import { sendToDevices } from './send';
import type { SendDeps } from './send';
import { broadcastPage, quotaStmt } from './store';

export const BROADCAST_KV_PREFIX = 'push:bc:';
const BROADCAST_TTL = 3 * 24 * 3600;
const LIVE_EVENTS_KEY = 'live:events';

/** kind là loại push (lựa chọn của người chơi, tag); line là khóa chữ trong push.vi.json khi khác kind. */
export interface BroadcastJob { key: string; kind: Extract<PushKind, 'boss_new' | 'event_start'>; line?: 'season_new' | 'holiday_start'; vars: Record<string, string> }

/** Câu dự phòng khi text/push.vi.json chưa có lines.season_new, lines.holiday_start (viết bản chính). */
export const BROADCAST_FALLBACK_LINES: Record<'season_new' | 'holiday_start', PushLine[]> = {
  season_new: [
    { title: 'Mùa {season} mở màn', body: '{theme} bắt đầu rồi. Pass mới, Đấu trường mới, chỉ tiêu mới, sếp vào nhận việc thôi.' }
  ],
  holiday_start: [
    { title: 'Lễ {event} bắt đầu', body: 'Xu lễ, cửa hàng lễ và quà đăng nhập đã bày sẵn. Lễ có hạn, sếp ghé sớm kẻo hết phần.' }
  ]
};

/** Chữ của một việc: pushLine theo line (hoặc kind), thiếu thì câu dự phòng. */
export function broadcastText(job: BroadcastJob, n: number): PushLine | null {
  const key = job.line ?? job.kind;
  const line = pushLine(key, n, job.vars);
  if (line || !job.line) return line;
  const list = BROADCAST_FALLBACK_LINES[job.line];
  const pick = list[((Math.floor(n) % list.length) + list.length) % list.length]!;
  return { title: fillPushText(pick.title, job.vars), body: fillPushText(pick.body, job.vars) };
}

/** Tên lễ cho chữ push: text theo id lễ (holiday), chưa có thì theo id bản. */
function holidayName(id: string, holiday: string): string {
  const t = eventTextOf(holiday);
  return t.name !== holiday ? t.name : eventTextOf(id).name;
}

export interface BroadcastReport {
  quiet: boolean;
  jobs: { key: string; players: number; sent: number; capped: number; done: boolean }[];
}

interface Progress { cursor: string; done: boolean; sent: number }

/** Việc toàn server của lúc now. */
export async function broadcastJobs(now: number, kv: Pick<KVNamespace, 'get'> | null, content: GameContent = defaultContent()): Promise<BroadcastJob[]> {
  const day = dayKey(now, content.economy.daily);
  const bossId = bossOfDay(day);
  const jobs: BroadcastJob[] = [{ key: `boss_new:${day}`, kind: 'boss_new', vars: { boss: content.sim.heroes[bossId]?.name ?? '' } }];
  let events: { id: string; run: string; startAt: number }[] | null = null;
  let live: Partial<LiveEvents> | null = null;
  const raw = kv ? await kv.get(LIVE_EVENTS_KEY) : null;
  if (raw) {
    try {
      const v = JSON.parse(raw) as unknown;
      live = v && typeof v === 'object' && !Array.isArray(v) ? (v as Partial<LiveEvents>) : null;
      events = Array.isArray(live?.events) ? live.events : null;
    } catch { live = null; events = null; }
  }
  events ??= activeEvents(now, content).map(e => ({ id: e.def.id, run: e.run, startAt: e.startAt }));
  const since = now - onlinePush.eventWithinHours * 3_600_000;
  // Mùa nội dung mới, chủ đề theo đè của admin trước.
  const season = contentSeasonAt(now, content.season);
  const seasonStart = season >= 1 ? contentSeasonRange(season, content.season).start : Infinity;
  if (seasonStart <= now && seasonStart >= since) {
    const overrides = live?.seasons && typeof live.seasons === 'object' && !Array.isArray(live.seasons) ? live.seasons : undefined;
    const theme = seasonThemeOf(season, { ...content.season, ...(overrides ? { overrides } : {}) });
    jobs.push({ key: `season_new:${season}`, kind: 'event_start', line: 'season_new', vars: { season: String(season), theme: theme.name } });
  }
  const holidayOf = new Map(content.events.events.filter(d => d.holiday).map(d => [d.id, d.holiday!]));
  const holidaysOff = new Set(Array.isArray(live?.holidaysOff) ? live.holidaysOff : []);
  // Lớp cố định (repeat weekly: Tích Quay, Tích Tiêu, Tích Nạp, Đổi Thưởng Tuần) mở lại mỗi thứ Hai cùng giờ với ô vòng
  // xoay của tuần; không báo riêng để khỏi bắn bốn thông báo giống nhau và ăn hết lượt maxPerDay. Ô vòng xoay vẫn báo như cũ.
  const fixedWeekly = new Set(content.events.events.filter(d => d.repeat === 'weekly').map(d => d.id));
  // Trò chơi đi kèm lễ mở cùng giờ với lễ, chỉ báo lễ.
  const withHoliday = new Set(content.events.events.filter(d => d.gameOf).map(d => d.id));
  for (const e of events) {
    if (e.startAt > now || e.startAt < since || fixedWeekly.has(e.id) || withHoliday.has(e.id)) continue;
    const holiday = holidayOf.get(e.id);
    if (holiday) {
      if (!holidaysOff.has(e.id)) jobs.push({ key: `holiday_start:${e.id}`, kind: 'event_start', line: 'holiday_start', vars: { event: holidayName(e.id, holiday) } });
      continue;
    }
    // Sự kiện admin tạo chưa có chữ trong events.vi.json: tên admin nhập (def.text) ở content hay live.defs.
    const def = content.events.events.find(d => d.id === e.id) ?? (Array.isArray(live?.defs) ? live.defs.find(d => d?.id === e.id) : undefined);
    jobs.push({ key: `event_start:${e.id}:${e.run}`, kind: 'event_start', vars: { event: eventTextOf(e.id, def).name } });
  }
  return jobs;
}

export async function runPushBroadcast(env: Env, now: number, deps: SendDeps & { perRun?: number } = {}): Promise<BroadcastReport> {
  const rep: BroadcastReport = { quiet: inQuiet(now, onlinePush.quietHours), jobs: [] };
  if (rep.quiet) return rep;
  const content = defaultContent();
  const day = dayKey(now, content.economy.daily);
  let budget = Math.max(1, deps.perRun ?? onlinePush.broadcastPerRun);

  for (const job of await broadcastJobs(now, env.CONTENT, content)) {
    if (budget <= 0) break;
    const pk = BROADCAST_KV_PREFIX + job.key;
    const prog: Progress = JSON.parse((await env.CONTENT.get(pk)) ?? 'null') ?? { cursor: '', done: false, sent: 0 };
    const line = { key: job.key, players: 0, sent: 0, capped: 0, done: prog.done };
    rep.jobs.push(line);
    if (prog.done) continue;
    // Cùng một câu cho mọi người của việc này, xoay theo ngày.
    const text = broadcastText(job, Number(day.replace(/-/g, '')));
    while (budget > 0 && !prog.done) {
      const page = await broadcastPage(env.DB, job.kind, prog.cursor, budget);
      const ids = [...page.players.keys()];
      if (ids.length) {
        const q = await env.DB.batch(ids.map(id => quotaStmt(env.DB, id, day, onlinePush.maxPerDay)));
        const ok = ids.filter((_, i) => (q[i]?.meta.changes ?? 0) > 0);
        line.players += ok.length;
        line.capped += ids.length - ok.length;
        const devices = ok.flatMap(id => page.players.get(id) ?? []);
        if (text && devices.length) {
          const r = await sendToDevices(env, devices, { kind: job.kind, ...text, tag: `nxt-${job.line ?? job.kind}` }, deps);
          line.sent += r.sent;
          prog.sent += r.sent;
        }
        budget -= [...page.players.values()].reduce((n, l) => n + l.length, 0);
      }
      prog.cursor = page.next;
      if (!page.more || !ids.length) prog.done = true;
    }
    line.done = prog.done;
    await env.CONTENT.put(pk, JSON.stringify(prog), { expirationTtl: BROADCAST_TTL });
  }
  return rep;
}
