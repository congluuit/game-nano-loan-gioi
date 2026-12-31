// Lệnh và định tuyến (mục tiêu dài hạn và sưu tầm): rút chốt hằng ngày, kỹ năng bang, độ thân mật tướng, banner tân thủ.
// Gom vào một file để commands.ts, apply.ts chỉ cần vài dòng nối: Dot4Command trong union Command, isDot4 trước switch của route,
// afterDot4 sau route (thưởng treo máy thêm của kỹ năng bang, điểm thân mật sau trận thắng).
import type { HeroId } from './state';
import type { ApplyResult, Command } from './commands';
import type { Ctx } from './ctx';
import type { PlayerState } from './state';
import { battleInputFor } from './battle';
import { mergeReward } from '@nxt/data';
import { devPinpull, pinpullWin } from './reducers/pinpull';
import { devGuildSkill, guildIdleExtra, guildSkillUp } from './reducers/guild-skills';
import { devIntimacy, intimacyClaim, intimacyFromBattle, intimacyGiftCmd } from './reducers/intimacy';
import { devSetEndless, endlessIdleExtra, endlessSweep, endlessWin } from './reducers/endless';
import { devRookie, rookieLock, rookieRoll } from './reducers/rookie';
import { grant } from './reducers/items';

export type Dot4Command =
  /**
   * Thắng một màn rút chốt hôm nay (reducers/pinpull.ts): level là id màn trong ba màn của ngày, order là thứ tự rút chốt đã
   * dùng; phải là một thứ tự thắng ghi sẵn của màn. Mỗi màn nhận thưởng một lần mỗi ngày. meta: level, lucky, full, streak, streakGift.
   */
  | { kind: 'pinpull_win'; level: string; order: string[] }
  /** Dev: xóa màn rút chốt đã thắng hôm nay. */
  | { kind: 'dev_pinpull'; reset?: boolean }
  /** Học lên một cấp kỹ năng bang bằng Công Đức (reducers/guild-skills.ts), cần ctx.ext.guild. meta: skill, level, cap. */
  | { kind: 'guild_skill_up'; skill: string }
  /** Dev: đặt cấp kỹ năng bang. */
  | { kind: 'dev_guild_skill'; skill: string; level: number }
  /** Tặng quà cho tướng (reducers/intimacy.ts). meta: heroId, gift, exp, level. */
  | { kind: 'intimacy_gift'; heroId: HeroId; gift: string }
  /** Nhận thưởng bậc thân mật kế tiếp. meta: heroId, level. */
  | { kind: 'intimacy_claim'; heroId: HeroId }
  /** Dev: đặt điểm thân mật. */
  | { kind: 'dev_intimacy'; heroId: HeroId; exp: number }
  /** Banner tân thủ: quay (lần đầu trả phí) hoặc quay lại (reducers/rookie.ts). result.gacha là kết quả đang hiện. */
  | { kind: 'rookie_roll' }
  /** Banner tân thủ: chốt kết quả đang hiện. */
  | { kind: 'rookie_lock' }
  /** Dev: xóa tiến độ banner tân thủ. */
  | { kind: 'dev_rookie' }
  /** Thắng tầng Ải Vô Tận (reducers/endless.ts), submit_battle chạy bên trong. meta: floor, season, milestone. */
  | { kind: 'endless_win'; season: number; floor: number }
  /** Ải Vô Tận: đầu mùa đi nhanh tới tầng cuối mùa trước trừ sweepBack. meta: floor, from, season. */
  | { kind: 'endless_sweep' }
  /** Dev: đặt tầng Ải Vô Tận của mùa đang chạy, prev là tầng cuối mùa trước. */
  | { kind: 'dev_set_endless'; floor: number; prev?: number };

const KINDS: ReadonlySet<string> = new Set<Dot4Command['kind']>([
  'pinpull_win', 'dev_pinpull', 'guild_skill_up', 'dev_guild_skill', 'intimacy_gift', 'intimacy_claim', 'dev_intimacy',
  'rookie_roll', 'rookie_lock', 'dev_rookie', 'endless_win', 'endless_sweep', 'dev_set_endless'
]);

export function isDot4<C extends { kind: string }>(cmd: C): cmd is Extract<C, Dot4Command> {
  return KINDS.has(cmd.kind);
}

export function applyDot4(state: PlayerState, cmd: Dot4Command, ctx: Ctx): ApplyResult {
  switch (cmd.kind) {
    case 'pinpull_win': return pinpullWin(state, cmd, ctx);
    case 'dev_pinpull': return devPinpull(state, cmd, ctx);
    case 'guild_skill_up': return guildSkillUp(state, cmd, ctx);
    case 'dev_guild_skill': return devGuildSkill(state, cmd, ctx);
    case 'intimacy_gift': return intimacyGiftCmd(state, cmd, ctx);
    case 'intimacy_claim': return intimacyClaim(state, cmd, ctx);
    case 'dev_intimacy': return devIntimacy(state, cmd, ctx);
    case 'rookie_roll': return rookieRoll(state, cmd, ctx);
    case 'rookie_lock': return rookieLock(state, cmd, ctx);
    case 'dev_rookie': return devRookie(state, cmd, ctx);
    case 'endless_win': return endlessWin(state, cmd, ctx);
    case 'endless_sweep': return endlessSweep(state, cmd, ctx);
    case 'dev_set_endless': return devSetEndless(state, cmd, ctx);
  }
}

/** Tướng phe ta (đang sở hữu) của phiên trận đang mở trong start; rỗng khi không dựng được. */
function sessionHeroes(start: PlayerState, ctx: Ctx): HeroId[] {
  const session = start.battle?.session;
  if (!session) return [];
  try {
    return battleInputFor(start, session, ctx.content).left.units.map(u => u.heroId).filter(id => !!start.heroes[id]);
  } catch {
    return [];
  }
}

/**
 * Sau route thành công: claim_idle, quick_idle cộng phần thưởng treo máy của kỹ năng bang; submit_battle thắng cộng điểm thân
 * mật cho tướng phe ta. Lỗi thì trả nguyên kết quả của route.
 */
export function afterDot4(start: PlayerState, cmd: Command, routed: ApplyResult, ctx: Ctx): ApplyResult {
  if (!routed.ok) return routed;
  if (cmd.kind === 'claim_idle' || cmd.kind === 'quick_idle') {
    const guild = guildIdleExtra(routed.state, routed.result.reward);
    const endless = endlessIdleExtra(routed.state, routed.result.reward, ctx.now, ctx.content);
    const extra = mergeReward([...guild, ...endless]);
    if (!extra.length) return routed;
    const g = grant(routed.state, extra, ctx);
    if (!g.ok) return routed;
    return {
      ok: true, state: g.state,
      result: { ...routed.result, reward: mergeReward([...routed.result.reward, ...extra]), meta: { ...routed.result.meta, ...(guild.length ? { guildIdle: true } : {}), ...(endless.length ? { endlessIdle: true } : {}) } }
    };
  }
  // win_stage: lệnh qua ải kiểu cũ (bản offline cũ, bot tiến trình) tính đội chiến dịch.
  const won = (cmd.kind === 'submit_battle' && routed.result.meta?.['win'] === true) || cmd.kind === 'win_stage';
  if (won) {
    const ids = cmd.kind === 'win_stage' ? start.lineups.campaign.map(s => s.heroId).filter(id => !!start.heroes[id]) : sessionHeroes(start, ctx);
    if (!ids.length) return routed;
    const next = intimacyFromBattle(routed.state, ids, ctx);
    return next === routed.state ? routed : { ok: true, state: next, result: routed.result };
  }
  return routed;
}
