// Quà đăng nhập: 7 ngày đầu (ngày 1 phù Thiên Thư, ngày 3 Trương Phi, ngày 7 Quan Vũ) rồi lịch tháng 28 ngày,
// ngày 28 chọn 1 SSR trong 3. Mỗi ngày game (mốc reset economy.daily) nhận một ô, không cần liên tục. Số liệu ở @nxt/data login.json.
// Ô tặng tướng: chưa có thì vào heroes ở sao khởi điểm như gacha, có rồi thì ra mảnh riêng theo gacha.dupeShards.
import { mergeReward } from '@nxt/data';
import type { LoginDayDef, Reward } from '@nxt/data';
import type { ApplyResult, Command, GachaPull } from '../commands';
import type { Ctx } from '../ctx';
import type { LoginState, PlayerState } from '../state';
import { dayKey } from './daily';
import { receiveHero } from './gacha';
import { grant } from './items';
import { shardItem } from './progression';
import { heroReleased } from '../release';
import { fail, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

export interface LoginDayView {
  day: number;
  reward: Reward;
  hero?: string;
  pick?: string[];
  claimed: boolean;
  /** Ô sẽ nhận hôm nay (hoặc ô vừa nhận nếu hôm nay đã nhận). */
  today: boolean;
  /** Ô tặng tướng (hero) mà tướng đó đã có: nhận sẽ ra dupeShards mảnh riêng thay vì tướng. */
  owned?: boolean;
}

export interface LoginStatus {
  /** Lịch đang hiện: 7 ngày đầu hay lịch tháng. */
  phase: 'week' | 'month';
  /** Hôm nay chưa nhận (lịch luôn còn ô vì lịch tháng lặp lại). */
  canClaim: boolean;
  /** Ô sẽ nhận kế tiếp (1-based) trong lịch đang hiện; vừa nhận ô cuối lịch thì là ô cuối đó. */
  next: number;
  days: LoginDayView[];
  /** Số vòng lịch tháng đã xong. */
  cycles: number;
}

/** Ô kế tiếp sẽ nhận theo state: lịch 7 ngày tới khi đủ, rồi lịch tháng. */
function nextCell(l: LoginState, ctx: Pick<Ctx, 'content'>): { phase: LoginStatus['phase']; def: LoginDayDef } | null {
  const { week, month } = ctx.content.login;
  if (l.day < week.length) {
    const def = week[l.day];
    return def ? { phase: 'week', def } : null;
  }
  const def = month[l.monthDay];
  return def ? { phase: 'month', def } : null;
}

/**
 * Lịch đăng nhập cho UI và popup khi mở app. Ngày game hiện tại tính từ ctx.now (dayKey), không chờ daily_reset.
 * Hôm nay vừa nhận ô cuối (ô 7 hay ô 28) thì vẫn hiện lịch đó đủ ô đã nhận tới hết ngày, mai mới sang lịch (vòng) mới.
 */
export function loginStatus(state: PlayerState, ctx: Pick<Ctx, 'now' | 'content'>): LoginStatus {
  const l = state.login;
  const { week, month } = ctx.content.login;
  const today = dayKey(ctx.now, ctx.content.economy.daily);
  const claimedToday = l.lastLoginDate === today;
  const weekDone = l.day >= week.length;
  // monthDay 0 lúc vừa nhận hôm nay: hoặc vừa xong ô 7 (chưa có vòng tháng nào), hoặc vừa xong ô 28 (cycles vừa tăng).
  const justWeek = claimedToday && weekDone && l.monthDay === 0 && l.cycles === 0;
  const justMonth = claimedToday && weekDone && l.monthDay === 0 && l.cycles > 0;
  const phase: LoginStatus['phase'] = weekDone && !justWeek ? 'month' : 'week';
  const list: LoginDayDef[] = phase === 'week' ? week : month;
  const taken = phase === 'week' ? Math.min(l.day, week.length) : justMonth ? month.length : l.monthDay;
  const next = Math.min(taken + 1, list.length);
  const days = list.map(d => {
    const v: LoginDayView = { ...d, claimed: d.day <= taken, today: claimedToday ? d.day === taken : d.day === taken + 1 };
    if (d.hero) v.owned = !!state.heroes[d.hero];
    return v;
  });
  return { phase, canClaim: !claimedToday, next, days, cycles: l.cycles };
}

/**
 * Nhận ô đăng nhập của ngày game hiện tại. Ô có hero hoặc pick: result.gacha có một dòng (tướng, bậc, mới hay trùng, số mảnh)
 * để UI hiện như lật thẻ; meta có phase, day, và hero, isNew, shards khi ô tặng tướng. Phát login_claimed { phase, day }.
 */
export function claimLogin(state: PlayerState, cmd: Cmd<'claim_login'>, ctx: Ctx): ApplyResult {
  const today = dayKey(ctx.now, ctx.content.economy.daily);
  if (state.login.lastLoginDate === today) return fail('Hôm nay điểm danh rồi, mai quay lại nhé');
  const cell = nextCell(state.login, ctx);
  if (!cell) return fail('Lịch đăng nhập không có ô để nhận');
  const { phase, def } = cell;

  let heroId: string | undefined = def.hero;
  if (def.pick && def.pick.length > 0) {
    if (typeof cmd.pick !== 'string' || cmd.pick.length === 0) return fail('Ô này được chọn 1 tướng, hãy chọn trước khi nhận');
    if (!def.pick.includes(cmd.pick)) return fail(`Tướng ${cmd.pick} không nằm trong danh sách được chọn`);
    heroId = cmd.pick;
  }

  const heroes = heroId ? { ...state.heroes } : state.heroes;
  const parts: Reward = [...def.reward];
  let pull: GachaPull | undefined;
  if (heroId) {
    const hdef = ctx.content.sim.heroes[heroId];
    if (!hdef || !ctx.content.heroOrder.includes(heroId)) return fail(`Không có tướng ${heroId}`);
    if (!heroReleased(ctx.content, heroId, ctx.now)) return fail(`${hdef.name} chưa ra mắt`);
    const rarity = hdef.rarity;
    const { isNew, shards } = receiveHero(heroes, heroId, rarity, ctx);
    if (!isNew) parts.push({ item: shardItem(heroId), qty: shards });
    pull = { heroId, rarity, isNew, shards, featured: false };
  }
  const reward = mergeReward(parts);
  const granted = grant(heroes === state.heroes ? state : { ...state, heroes }, reward, ctx);
  if (!granted.ok) return fail(granted.error);

  const l = state.login;
  const login: LoginState = phase === 'week'
    ? { ...l, day: l.day + 1, lastLoginDate: today }
    : l.monthDay + 1 >= ctx.content.login.month.length
      ? { ...l, monthDay: 0, cycles: l.cycles + 1, lastLoginDate: today }
      : { ...l, monthDay: l.monthDay + 1, lastLoginDate: today };

  const meta: Record<string, number | string | boolean> = { phase, day: def.day };
  if (pull) Object.assign(meta, { hero: pull.heroId, isNew: pull.isNew, shards: pull.shards });
  return ok({ ...granted.state, login }, {
    reward, cost: [], meta, ...(pull ? { gacha: [pull] } : {}),
    events: [{ type: 'login_claimed', n: 1, tags: { phase, day: def.day } }]
  });
}
