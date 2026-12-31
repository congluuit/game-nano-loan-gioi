// Lịch thông báo riêng của một người chơi, hàm thuần (test bằng vitest thường). objects/player-push.ts gọi với state, lựa
// chọn và sổ nhớ (memo, cất trong storage của PlayerActor).
//   idle_full:       lúc treo máy đầy = idle.lastClaimAt + trần (idlePreview.capMs, như màn treo máy: chương, Thẻ Tháng, VIP).
//                    Báo một lần mỗi đợt treo (memo.idleFor = lastClaimAt đã báo).
//   expedition_back: lúc mỗi lượt công tác xong (endsAt), mỗi lượt báo một lần (memo.expDone).
// Mỗi loại một lần theo khóa ghi ở sổ nhớ:
//   guildwar_open:   đang ở bang, lúc Bang chiến sang ngày đánh (giai đoạn battle; đang ở ngày đánh thì đầu ngày game hôm nay),
//                    khóa là tuần (memo.warWeek).
//   arena_drop:      lần phòng thủ thua mới nhất (arena.defenses, win false là bị chiếm ghế), lúc đó; khóa là at (memo.dropAt).
//   ticket_full:     vé có tính năng đã mở, phát mỗi ngày, có trần: đang đầy thì đầu ngày game hôm nay, sang ngày sẽ đầy (còn thiếu
//                    không quá phần phát mỗi ngày) thì đầu ngày game sau; khóa là ngày game (memo.ticketDay).
//   guild_boss:      đang ở bang, Boss Bang hôm nay còn lượt, đầu ngày game hôm nay; khóa là ngày game (memo.guildBossDay).
//   market_open:     người đã từng ra chợ, lúc mở phiên kế (hoặc vừa mở chưa quá một giờ) chưa giao kiện; mỗi ngày game một tin (memo.marketDay).
//   market_raid:     món nợ mới nhất trong Sổ Nợ chưa đi đòi; khóa là at (memo.raidAt).
// Đầu ngày game là 05:00, nằm trong giờ yên lặng nên sendTime dời tới 08:00.
// Giờ gửi thật = max(lúc tới hạn, lần ra lệnh cuối + activeSkipMinutes, lần gửi trước + minGapMinutes), rồi dời ra khỏi giờ yên
// lặng; ngày game đã hết lượt (memo.capDay) thì dời sang đầu ngày game sau. Việc tới hạn quá staleHours thì bỏ.
import { dayKey, guildToday, idlePreview, isUnlocked, refillAt } from '@nxt/core';
import type { GameContent, PlayerState, PushKind, PushPrefs } from '@nxt/core';
import { guildWarAt, guildWarDayStart, marketData, marketSession, marketText, onlinePush } from '@nxt/data';
import type { OnlinePushData } from '@nxt/data';
import { quietEnd } from './quiet';

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

export type PersonalKind = Extract<PushKind, 'idle_full' | 'expedition_back' | 'guildwar_open' | 'arena_drop' | 'ticket_full' | 'guild_boss' | 'market_open' | 'market_raid'>;

/** Loại thuộc lịch riêng (PlayerActor), khác loại toàn server (cron). */
export const PERSONAL_KINDS: readonly PersonalKind[] = ['idle_full', 'expedition_back', 'guildwar_open', 'arena_drop', 'ticket_full', 'guild_boss', 'market_open', 'market_raid'];

export interface PushMemo {
  /** idle.lastClaimAt của đợt treo đã báo đầy. */
  idleFor?: number;
  /** Id lượt công tác đã báo về. */
  expDone?: string[];
  /** Lần cuối người chơi ra lệnh (đang chơi thì chưa gửi). */
  lastActive?: number;
  lastSentAt?: number;
  /** Ngày game đã hết lượt maxPerDay. */
  capDay?: string;
  /** Alarm đang đặt (null là không có). */
  alarmAt?: number | null;
  /** Đếm xoay vòng câu chữ. */
  rot?: number;
  /** Tuần Bang chiến đã báo, lần phòng thủ thua đã báo (at), ngày game đã báo vé đầy, Boss Bang. */
  warWeek?: string;
  dropAt?: number;
  ticketDay?: string;
  guildBossDay?: string;
  /** Ngày game đã báo mở chợ, món nợ đã báo (at). */
  marketDay?: string;
  raidAt?: number;
}

export interface PushDue {
  kind: PersonalKind;
  at: number;
  /** idle: lastClaimAt; công tác: id lượt. */
  key: string;
  vars: Record<string, string | number>;
}

export type PlanCfg = Pick<OnlinePushData, 'quietHours' | 'minGapMinutes' | 'activeSkipMinutes' | 'staleHours'>;

/** Mọi việc cần báo (đã tới hạn hay chưa), sớm trước. */
export function pushCandidates(state: PlayerState, content: GameContent, prefs: PushPrefs, memo: PushMemo, now: number, cfg: PlanCfg = onlinePush): PushDue[] {
  const out: PushDue[] = [];
  const stale = now - cfg.staleHours * HOUR;
  if (prefs.idle_full && state.idle.lastClaimAt > 0 && memo.idleFor !== state.idle.lastClaimAt) {
    const cap = idlePreview(state, now, content).capMs;
    const at = state.idle.lastClaimAt + cap;
    if (cap > 0 && at >= stale) out.push({ kind: 'idle_full', at, key: String(state.idle.lastClaimAt), vars: { hours: Math.round(cap / HOUR) } });
  }
  if (prefs.expedition_back) {
    const done = new Set(memo.expDone ?? []);
    for (const r of state.expeditions?.runs ?? []) {
      if (done.has(r.id) || r.endsAt < stale) continue;
      const hero = r.heroes[0];
      out.push({ kind: 'expedition_back', at: r.endsAt, key: r.id, vars: { hero: hero ? content.sim.heroes[hero]?.name ?? '' : '' } });
    }
  }
  out.push(...dot2Candidates(state, content, prefs, memo, now, stale), ...marketCandidates(state, content, prefs, memo, now, stale));
  return out.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}

/** Bốn loại (xem đầu file). */
function dot2Candidates(state: PlayerState, content: GameContent, prefs: PushPrefs, memo: PushMemo, now: number, stale: number): PushDue[] {
  const out: PushDue[] = [];
  const daily = content.economy.daily;
  const today = dayKey(now, daily);
  const todayStart = guildWarDayStart(today, daily);
  const inGuild = !!state.guild?.id;
  if (prefs.guildwar_open && inGuild) {
    const w = guildWarAt(now);
    const at = w.phase === 'battle' ? todayStart : w.next === 'battle' ? w.nextAt : 0;
    const week = at > 0 ? guildWarAt(at).week : '';
    if (at > 0 && at >= stale && memo.warWeek !== week) out.push({ kind: 'guildwar_open', at, key: week, vars: {} });
  }
  if (prefs.arena_drop) {
    const lost = [...(state.arena?.defenses ?? [])].reverse().find(d => !d.win);
    if (lost && lost.at >= stale && (memo.dropAt ?? 0) < lost.at) {
      out.push({ kind: 'arena_drop', at: lost.at, key: String(lost.at), vars: { attacker: lost.attacker, rank: lost.rank ?? state.arena.rank ?? '' } });
    }
  }
  if (prefs.ticket_full) {
    const s = refillAt(state, now, content);
    let best: PushDue | null = null;
    for (const def of Object.values(content.items)) {
      const cap = def.cap ?? 0;
      const per = def.daily ?? 0;
      if (!def.feature || per <= 0 || cap <= 0 || !isUnlocked(def.feature, state, content)) continue;
      const have = s.items[def.id] ?? 0;
      const at = have >= cap ? todayStart : have + per > cap ? nextDayStart(now, content) : 0;
      if (at <= 0) continue;
      const day = dayKey(at, daily);
      if (memo.ticketDay === day) continue;
      if (!best || at < best.at) best = { kind: 'ticket_full', at, key: day, vars: { ticket: def.name } };
    }
    if (best) out.push(best);
  }
  if (prefs.guild_boss && inGuild && memo.guildBossDay !== today) {
    const g = guildToday(state, now, content);
    if (g.bossLeft > 0) out.push({ kind: 'guild_boss', at: todayStart, key: today, vars: { boss: content.sim.heroes[g.boss]?.name ?? '' } });
  }
  return out;
}

/** Phiên mở quá lâu thì thôi, không báo tin cũ. */
const MARKET_LATE_MS = 3_600_000;

function marketCandidates(state: PlayerState, content: GameContent, prefs: PushPrefs, memo: PushMemo, now: number, stale: number): PushDue[] {
  const m = state.market;
  if (!m || !isUnlocked(marketData.feature, state, content)) return [];
  const out: PushDue[] = [];
  const daily = content.economy.daily;
  if (prefs.market_open) {
    let s = marketSession(now, daily);
    // Đủ để đi hết một ngày game đã báo tới phiên đầu của ngày sau.
    for (let i = 0; i <= marketData.sessions.length; i++, s = marketSession(s.end, daily)) {
      const day = dayKey(s.start, daily);
      if (s.start < now - MARKET_LATE_MS || memo.marketDay === day || m.crates.some(c => c.s === s.id)) continue;
      out.push({ kind: 'market_open', at: s.start, key: day, vars: {} });
      break;
    }
  }
  const debt = m.debts.at(-1);
  if (prefs.market_raid && debt && !debt.used && debt.at >= stale && (memo.raidAt ?? 0) < debt.at) {
    out.push({ kind: 'market_raid', at: debt.at, key: String(debt.at), vars: { attacker: debt.name, crate: marketText.crates[debt.t - 1] ?? '' } });
  }
  return out;
}

/** Đầu ngày game kế tiếp sau t (05:00 giờ Việt Nam theo economy.daily). */
function nextDayStart(t: number, content: GameContent): number {
  const d = dayKey(t, content.economy.daily);
  let x = t;
  // Bước theo giờ tới khi sang ngày game mới (tối đa 25 bước), rồi lùi về đúng phút đầu ngày.
  for (let i = 0; i < 25 && dayKey(x, content.economy.daily) === d; i++) x += HOUR;
  for (let i = 0; i < 60 && dayKey(x - MIN, content.economy.daily) !== d; i++) x -= MIN;
  return x;
}

/** Giờ sớm nhất được gửi một việc tới hạn lúc at. */
export function sendTime(at: number, memo: PushMemo, content: GameContent, now: number, cfg: PlanCfg = onlinePush): number {
  let t = Math.max(at, now);
  if (memo.lastActive) t = Math.max(t, memo.lastActive + cfg.activeSkipMinutes * MIN);
  if (memo.lastSentAt) t = Math.max(t, memo.lastSentAt + cfg.minGapMinutes * MIN);
  if (memo.capDay && dayKey(t, content.economy.daily) === memo.capDay) t = nextDayStart(t, content);
  t = quietEnd(t, cfg.quietHours);
  // Dời khỏi giờ yên lặng có thể rơi sang ngày game đã hết lượt (hiếm, khi giờ yên lặng ngắn): dời thêm một lần.
  if (memo.capDay && dayKey(t, content.economy.daily) === memo.capDay) t = quietEnd(nextDayStart(t, content), cfg.quietHours);
  return t;
}

/** Lúc đặt alarm kế tiếp, null là không còn gì để báo. */
export function nextAlarm(cands: PushDue[], memo: PushMemo, content: GameContent, now: number, cfg: PlanCfg = onlinePush): number | null {
  if (!cands.length) return null;
  return Math.min(...cands.map(c => sendTime(c.at, memo, content, now, cfg)));
}

/** Bỏ id công tác không còn trong state (đã nhận về) để sổ nhớ không phình. */
export function pruneMemo(memo: PushMemo, state: PlayerState): PushMemo {
  const live = new Set((state.expeditions?.runs ?? []).map(r => r.id));
  return { ...memo, expDone: (memo.expDone ?? []).filter(id => live.has(id)) };
}

/** Ghi các việc vừa báo vào sổ nhớ (mọi việc cùng loại đã tới hạn coi như đã báo chung một tin). */
export function markSent(memo: PushMemo, sent: PushDue[], now: number): PushMemo {
  const next: PushMemo = { ...memo, lastSentAt: now, rot: (memo.rot ?? 0) + 1, expDone: [...(memo.expDone ?? [])] };
  for (const d of sent) {
    if (d.kind === 'idle_full') next.idleFor = Number(d.key);
    else if (d.kind === 'expedition_back') next.expDone!.push(d.key);
    else if (d.kind === 'guildwar_open') next.warWeek = d.key;
    else if (d.kind === 'arena_drop') next.dropAt = Number(d.key);
    else if (d.kind === 'ticket_full') next.ticketDay = d.key;
    else if (d.kind === 'guild_boss') next.guildBossDay = d.key;
    else if (d.kind === 'market_open') next.marketDay = d.key;
    else next.raidAt = Number(d.key);
  }
  return next;
}

export { DAY as PLAN_DAY_MS };
