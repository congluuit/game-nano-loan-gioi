// Bus sự kiện: mỗi lệnh thành công sinh danh sách GameEvent trong result.events; nhiệm vụ, thành tựu,
// Việc Công Ty là bộ đếm nghe sự kiện (reducers/quests.ts trackEvents), thư hệ thống nghe sự kiện để gửi (reducers/mail.ts).
// Sự kiện của các lệnh có từ trước suy ra tập trung ở eventsOf (từ lệnh, state trước, state sau, kết quả) nên reducer cũ
// không phải sửa. Reducer mới muốn phát thêm thì ghi vào CommandResult.events, apply gộp cả hai.
// Thêm loại sự kiện: thêm vào GameEventType, ghi chỗ phát và tags ở đây; nhiệm vụ mới chỉ thêm JSON ở @nxt/data.
import type { Command, CommandResult } from './commands';
import type { GameContent } from './ctx';
import type { PlayerState } from './state';

export type GameEventType =
  /** win_stage. n 1. tags: stage, chapter, first (lần đầu qua), boss. */
  | 'stage_cleared'
  /** battle_end. n 1. tags: mode, win, flawless (thắng không mất tướng nào);: team (số tướng phe ta ra sân, cho lễ Độc Thân). */
  | 'battle_end'
  /** battle_end. n là tổng sát thương phe ta gây ra. tags: mode. */
  | 'damage_dealt'
  /** claim_idle, quick_idle. n 1. tags: quick, ad. */
  | 'idle_claimed'
  /** level_up, level_up_max, breakthrough. n là số cấp đã lên. tags: heroId. */
  | 'hero_leveled'
  /** star_up. n 1. tags: heroId, star (sao mới). */
  | 'hero_star'
  /** awaken. n 1. tags: heroId. */
  | 'hero_awakened'
  /** Mọi lệnh làm có thêm tướng sở hữu (gacha, claim_wish, unlock_hero, claim_login). n là số tướng mới. */
  | 'hero_obtained'
  /** gacha_pull. n là số lượt. tags: banner. */
  | 'gacha_pulled'
  /** enhance. n là số cấp đã lên. */
  | 'equip_enhanced'
  /** forge, merge, dismantle. n là số món (món rèn ra, món hợp nhất ra, món đem phân rã). */
  | 'equip_forged' | 'equip_merged' | 'equip_dismantled'
  /** open_chest (n là số rương, tags: chest), claim_chapter_chest (n 1, tags: chest 'chapter'), claim_elite_chest (n 1, tags: chest 'elite'). */
  | 'chest_opened'
  /** claim_codex. n 1. */
  | 'codex_claimed'
  /** daily_reset khi thật sự sang ngày mới. n 1. tags: date. */
  | 'day_started'
  /** claim_login (reducer tự ghi vào result.events). n 1. tags: phase ('week' hoặc 'month'), day. */
  | 'login_claimed'
  /**
   * Reducer tự ghi vào result.events: claim_quest (tags: id), claim_achievement (tags: id, tier), claim_company (tags: id),
   * claim_mail và claim_all_mail (n là số thư).
   */
  | 'quest_claimed' | 'achievement_claimed' | 'company_claimed' | 'mail_claimed'
  /**
   * client_event: việc chỉ client biết (xuất clip ở Rạp chiếu, chơi mini game, mở trang một tướng ở Thiên Thư Lục). n 1.
   * codex_viewed có tags heroId (tướng vừa mở, có hay chưa có đều được).
   */
  | 'clip_exported' | 'minigame_played' | 'codex_viewed'
  /** dungeon_win (n 1), dungeon_sweep (n là số lượt). tags: dungeon, tier, sweep. */
  | 'dungeon_cleared'
  /** shop_buy. n là số lượt mua. tags: shop, good (id món trong cửa hàng). */
  | 'shop_bought'
  /** buy_ticket. n 1. tags: item. */
  | 'ticket_bought'
  /** tower_win. n 1. tags: tower ('main' hay id phe), floor (tầng vừa qua), milestone. */
  | 'tower_floor'
  /** puzzle_submit khi thắng. n 1. tags: puzzle (id câu), first (lần giải đầu trong ngày, có thưởng). */
  | 'puzzle_solved'
  /** elite_win (n 1, tags stars là sao lần này), elite_sweep (n là số lượt, stars 3). tags: elite (id ải), chapter, stars, sweep. */
  | 'elite_cleared'
  /** gate_submit. n 1. tags: difficulty, score, waves (sóng đã dọn), win. */
  | 'gate_fought'
  /** boss_submit. n 1. tags: boss (id boss), pct (phần trăm máu tối đa bào được trong lượt), killed. */
  | 'boss_fought'
  /** arena_submit. n 1. tags: win, slot (bậc đối thủ), rankUp. */
  | 'arena_fought'
  /** expedition_claim (n 1, tags met), expedition_claim_all (n là số lượt, tags met là có ít nhất một lượt đủ yêu cầu). */
  | 'expedition_done'
  /** artifact_unlock (n 1), artifact_upgrade (n là số cấp đã lên). tags: heroId, level (cấp mới). */
  | 'artifact_upgraded'
  /** transcend. n 1. tags: heroId, level (bậc mới). */
  | 'hero_transcended'
  /** claim_quest: n là điểm Hoạt Động vừa nhận (nguồn điểm Pass Mùa). tags: id (nhiệm vụ). */
  | 'activity_gained'
  /** grant_product. n 1. tags: product, price, kind. */
  | 'product_bought'
  /** event_claim (mốc điểm, n 1, tags event, index), event_login (n 1, tags event, day), event_buy (n là số lượt, tags event, good). */
  | 'event_claimed' | 'event_login' | 'event_bought'
  /** pass_claim (n là số ô đã nhận), claim_vip (n 1, tags level), claim_monthly (n 1), claim_fund (n 1, tags index), claim_first_topup (n 1). */
  | 'pass_claimed' | 'vip_claimed' | 'monthly_claimed' | 'fund_claimed' | 'first_topup_claimed'
  /**
   * Tích Tiêu: mọi lệnh thành công có trả kim cương (gem_spent, n là số kim cương) hay phù (ticket_spent,
   * n là số phù, tags item) trong result.cost. tags: cmd (kind của lệnh). apply phát tập trung qua spendEvents; mọi reducer tiêu
   * kim cương, phù đều điền cost (soát ở core-tich: shop_buy, shop_refresh, gacha_pull, quick_idle, buy_ticket, expand_bag,
   * reset_hero, set_profile đổi tên, arena_refresh, expedition_refresh, guild_contribute, guild_sync có phí).
   */
  | 'gem_spent' | 'ticket_spent'
  /**
   * Tích Nạp: grant_product chạy dưới ctx.system (server cấp gói đã thanh toán: IAP, cổng web, beta). n là kim cương nạp
   * quy đổi floor(giá VND / events.topupVndPerGem). tags: product, price. Client offline không phát nên Tích Nạp chỉ đếm ở server.
   */
  | 'topup_gems'
  /** pet_hatch. n là số trứng đã ấp (kể cả quả miễn phí). tags: count (1 hay 10). */
  | 'pet_hatched'
  /** pet_level (và lệnh lên nhiều cấp nếu có). n là số cấp đã lên. tags: petId, level (cấp mới). */
  | 'pet_leveled'
  /** friend_heart_send. n là số Tim đã gửi trong lệnh. */
  | 'friend_heart_sent'
  /** event_boss_fight. n 1. tags: event (id sự kiện), pct (phần trăm máu tối đa bào được, nguyên). */
  | 'event_boss_fought'
  /** Hết một lượt Giải Cân Não (không tính lượt tập). n 1. tags: wins, perfect (đủ số trận thắng). */
  | 'duel_finished';

export interface GameEvent {
  type: GameEventType;
  /** Lượng: số lần, số cấp, số lượt, số món, sát thương. Luôn nguyên dương. */
  n: number;
  /** Trường để lọc (QuestCond.filter của @nxt/data so khớp bằng ===). */
  tags?: Readonly<Record<string, string | number | boolean>>;
}

// Bảng đủ mọi loại (thiếu hay thừa một loại là lỗi biên dịch), để test kiểm event trong dữ liệu nhiệm vụ là loại có thật.
const EVENT_TABLE: Record<GameEventType, true> = {
  stage_cleared: true, battle_end: true, damage_dealt: true, idle_claimed: true, hero_leveled: true, hero_star: true,
  hero_awakened: true, hero_obtained: true, gacha_pulled: true, equip_enhanced: true, equip_forged: true, equip_merged: true,
  equip_dismantled: true, chest_opened: true, codex_claimed: true, day_started: true, login_claimed: true, quest_claimed: true,
  achievement_claimed: true, company_claimed: true, mail_claimed: true, clip_exported: true, minigame_played: true, codex_viewed: true,
  dungeon_cleared: true, shop_bought: true, ticket_bought: true, arena_fought: true, tower_floor: true, puzzle_solved: true, elite_cleared: true, gate_fought: true, expedition_done: true,
  boss_fought: true, artifact_upgraded: true, hero_transcended: true, activity_gained: true, product_bought: true, event_claimed: true,
  event_login: true, event_bought: true, pass_claimed: true, vip_claimed: true, monthly_claimed: true, fund_claimed: true, first_topup_claimed: true,
  gem_spent: true, ticket_spent: true, topup_gems: true, pet_hatched: true, pet_leveled: true, friend_heart_sent: true,
  event_boss_fought: true, duel_finished: true
};
/** Mọi loại sự kiện. */
export const GAME_EVENTS = Object.keys(EVENT_TABLE) as readonly GameEventType[];

/** Sự kiện client tự báo qua lệnh client_event. */
export type ClientEventType = Extract<GameEventType, 'clip_exported' | 'minigame_played' | 'codex_viewed'>;
export const CLIENT_EVENTS: readonly ClientEventType[] = ['clip_exported', 'minigame_played', 'codex_viewed'];

const ev = (type: GameEventType, n = 1, tags?: GameEvent['tags']): GameEvent => ({ type, n, ...(tags ? { tags } : {}) });

/** Số tướng có ở after mà không có ở before. */
function newHeroes(before: PlayerState, after: PlayerState): number {
  let n = 0;
  for (const id of Object.keys(after.heroes)) if (!before.heroes[id]) n++;
  return n;
}

/**
 * Sự kiện của một lệnh đã chạy thành công (before là state vào, after là state ra của reducer, result là kết quả).
 * Hàm thuần, không đọc gì ngoài tham số. Lệnh không có sự kiện trả mảng rỗng. Không gồm result.events (apply gộp).
 */
export function eventsOf(cmd: Command, before: PlayerState, after: PlayerState, result: CommandResult, content: GameContent): GameEvent[] {
  const out: GameEvent[] = [];
  const meta = result.meta ?? {};
  switch (cmd.kind) {
    case 'win_stage':
      out.push(ev('stage_cleared', 1, {
        stage: cmd.stage, first: meta['firstClear'] === true,
        chapter: content.stageChapter(cmd.stage), boss: content.stageIsBoss(cmd.stage)
      }));
      break;
    case 'battle_end': {
      const flawless = cmd.win && cmd.lost === 0;
      // Team là số tướng phe ta ra sân, nơi dựng battle_end từ log sim (submit_battle, puzzle_submit) ghi vào meta team
      // (battleStats); battle_end không có số này thì team 0 (luật lọc team không khớp).
      const team = Math.max(0, Math.floor(Number(meta['team'] ?? 0)) || 0);
      out.push(ev('battle_end', 1, { mode: cmd.mode, win: cmd.win, flawless, team }));
      const dmg = Math.floor(cmd.damage);
      if (dmg > 0) out.push(ev('damage_dealt', dmg, { mode: cmd.mode }));
      break;
    }
    case 'claim_idle':
      out.push(ev('idle_claimed', 1, { quick: false, ad: cmd.ad === true }));
      break;
    case 'quick_idle':
      out.push(ev('idle_claimed', 1, { quick: true, ad: false }));
      break;
    case 'level_up':
    case 'level_up_max':
    case 'breakthrough': {
      const levels = (after.heroes[cmd.heroId]?.level ?? 0) - (before.heroes[cmd.heroId]?.level ?? 0);
      if (levels > 0) out.push(ev('hero_leveled', levels, { heroId: cmd.heroId }));
      break;
    }
    case 'star_up':
      out.push(ev('hero_star', 1, { heroId: cmd.heroId, star: after.heroes[cmd.heroId]?.star ?? 0 }));
      break;
    case 'awaken':
      out.push(ev('hero_awakened', 1, { heroId: cmd.heroId }));
      break;
    case 'gacha_pull':
      out.push(ev('gacha_pulled', cmd.count, { banner: cmd.banner }));
      break;
    case 'enhance': {
      const levels = Number(meta['levels'] ?? 1);
      if (levels > 0) out.push(ev('equip_enhanced', levels));
      break;
    }
    case 'forge':
      out.push(ev('equip_forged', Math.max(1, result.equips?.length ?? 1)));
      break;
    case 'merge':
      out.push(ev('equip_merged', Math.max(1, result.equips?.length ?? 1)));
      break;
    case 'dismantle':
      out.push(ev('equip_dismantled', cmd.equipIds.length));
      break;
    case 'open_chest':
      out.push(ev('chest_opened', cmd.count ?? 1, { chest: cmd.chestId }));
      break;
    case 'claim_chapter_chest':
      out.push(ev('chest_opened', 1, { chest: 'chapter' }));
      break;
    case 'claim_codex':
      out.push(ev('codex_claimed'));
      break;
    case 'daily_reset':
      if (meta['changed'] === true) out.push(ev('day_started', 1, { date: String(meta['date'] ?? after.daily.date) }));
      break;
    case 'client_event':
      out.push(ev(cmd.event, 1, cmd.heroId ? { heroId: cmd.heroId } : undefined));
      break;
    case 'dungeon_win':
      out.push(ev('dungeon_cleared', 1, { dungeon: cmd.dungeon, tier: cmd.tier, sweep: false }));
      break;
    case 'dungeon_sweep':
      out.push(ev('dungeon_cleared', Math.max(1, Math.floor(cmd.count)), { dungeon: cmd.dungeon, tier: cmd.tier, sweep: true }));
      break;
    case 'shop_buy':
      out.push(ev('shop_bought', Number(meta['count'] ?? cmd.count ?? 1), { shop: cmd.shop, good: String(meta['good'] ?? '') }));
      break;
    case 'buy_ticket':
      out.push(ev('ticket_bought', 1, { item: cmd.item }));
      break;
    case 'tower_win':
      out.push(ev('tower_floor', 1, { tower: cmd.tower, floor: cmd.floor, milestone: meta['milestone'] === true }));
      break;
    case 'puzzle_submit':
      if (meta['win'] === true) out.push(ev('puzzle_solved', 1, { puzzle: cmd.puzzle, first: meta['first'] === true }));
      break;
    case 'elite_win':
      out.push(ev('elite_cleared', 1, { elite: cmd.elite, chapter: Number(String(cmd.elite).split('-')[0]) || 0, stars: Number(meta['stars'] ?? 1), sweep: false }));
      break;
    case 'elite_sweep':
      out.push(ev('elite_cleared', Math.max(1, Math.floor(cmd.count)), { elite: cmd.elite, chapter: Number(String(cmd.elite).split('-')[0]) || 0, stars: 3, sweep: true }));
      break;
    case 'claim_elite_chest':
      out.push(ev('chest_opened', 1, { chest: 'elite' }));
      break;
    case 'arena_submit':
      out.push(ev('arena_fought', 1, { win: cmd.win === true, slot: Number(meta['slot'] ?? 0), rankUp: meta['rankUp'] === true }));
      break;
    case 'boss_submit':
      out.push(ev('boss_fought', 1, { boss: cmd.boss, pct: Number(meta['fightPct'] ?? 0), killed: meta['killed'] === true }));
      break;
    case 'gate_submit':
      out.push(ev('gate_fought', 1, { difficulty: cmd.difficulty, score: Number(meta['score'] ?? 0), waves: Number(meta['waves'] ?? 0), win: cmd.win === true }));
      break;
    case 'expedition_claim':
    case 'expedition_rush':
      out.push(ev('expedition_done', 1, { met: meta['met'] === true }));
      break;
    case 'expedition_claim_all':
      out.push(ev('expedition_done', Math.max(1, Number(meta['count'] ?? 1)), { met: Number(meta['met'] ?? 0) > 0 }));
      break;
    case 'artifact_unlock':
      out.push(ev('artifact_upgraded', 1, { heroId: cmd.heroId, level: 1 }));
      break;
    case 'artifact_upgrade':
      out.push(ev('artifact_upgraded', Math.max(1, Number(meta['levels'] ?? 1)), { heroId: cmd.heroId, level: Number(meta['level'] ?? 0) }));
      break;
    case 'transcend':
      out.push(ev('hero_transcended', 1, { heroId: cmd.heroId, level: Number(meta['level'] ?? 0) }));
      break;
    case 'claim_quest': {
      const pts = Math.floor(Number(meta['points'] ?? 0));
      if (pts > 0) out.push(ev('activity_gained', pts, { id: cmd.id }));
      break;
    }
    case 'grant_product': {
      const def = content.products.products.find(p => p.id === cmd.product);
      out.push(ev('product_bought', 1, { product: cmd.product, price: def?.price ?? 0, kind: def?.kind ?? '' }));
      break;
    }
    case 'event_claim':
      out.push(ev('event_claimed', 1, { event: cmd.event, index: cmd.index }));
      break;
    case 'event_login':
      out.push(ev('event_login', 1, { event: cmd.event, day: Number(meta['day'] ?? 0) }));
      break;
    case 'event_buy':
      out.push(ev('event_bought', Math.max(1, Number(meta['count'] ?? cmd.count ?? 1)), { event: cmd.event, good: cmd.good }));
      break;
    case 'pass_claim':
      out.push(ev('pass_claimed', Math.max(1, Number(meta['count'] ?? 1))));
      break;
    case 'claim_vip':
      out.push(ev('vip_claimed', 1, { level: cmd.level }));
      break;
    case 'claim_monthly':
      out.push(ev('monthly_claimed'));
      break;
    case 'claim_fund':
      out.push(ev('fund_claimed', 1, { index: cmd.index }));
      break;
    case 'claim_first_topup':
      out.push(ev('first_topup_claimed'));
      break;
    case 'pet_hatch':
      out.push(ev('pet_hatched', cmd.count, { count: cmd.count }));
      break;
    case 'pet_level_up': {
      const levels = Math.floor(Number(meta['levels'] ?? 0));
      if (levels > 0) out.push(ev('pet_leveled', levels, { petId: cmd.petId, level: Number(meta['level'] ?? 0) }));
      break;
    }
    case 'friend_heart_send':
      out.push(ev('friend_heart_sent', 1));
      break;
    default:
      break;
  }
  const gained = newHeroes(before, after);
  if (gained > 0) out.push(ev('hero_obtained', gained));
  return out;
}

/**
 * Số tướng phe ta ra sân của một log sim (đơn vị side 0 không phải đơn vị sinh giữa trận), cho tag team của battle_end.
 * Nơi dựng battle_end từ log (submit_battle, puzzle_submit) ghi số này vào meta team của kết quả đưa cho eventsOf.
 */
export function battleTeamSize(log: { units: readonly { side: number; spawn?: string }[] }): number {
  return log.units.filter(u => u.side === 0 && !u.spawn).length;
}

/** Vật phẩm kim cương (gem_spent). */
const GEM = 'kimcuong';

/**
 * Sự kiện tiêu của một lệnh thành công, đọc từ result.cost (cost cuối cùng apply trả ra, nên lệnh bọc như start_battle
 * chỉ đếm một lần). gem_spent n là tổng kim cương; ticket_spent mỗi loại phù (vật phẩm là giá cost.ticket của một banner gacha) một
 * dòng, n là số phù, tags item. tags cmd là kind của lệnh. apply gọi một lần sau reducer, eventsOf không gồm phần này.
 */
export function spendEvents(cmd: Command, result: CommandResult, content: GameContent): GameEvent[] {
  if (result.cost.length === 0) return [];
  const tickets = new Set(content.gacha.banners.map(b => b.cost.ticket));
  let gems = 0;
  const phu = new Map<string, number>();
  for (const c of result.cost) {
    const q = Math.floor(c.qty);
    if (!(q > 0)) continue;
    if (c.item === GEM) gems += q;
    else if (tickets.has(c.item)) phu.set(c.item, (phu.get(c.item) ?? 0) + q);
  }
  const out: GameEvent[] = [];
  if (gems > 0) out.push(ev('gem_spent', gems, { cmd: cmd.kind }));
  for (const [item, n] of phu) out.push(ev('ticket_spent', n, { item, cmd: cmd.kind }));
  return out;
}

/** Sự kiện khớp điều kiện: cùng loại và mọi khóa của filter bằng tags tương ứng. */
export function eventMatches(e: GameEvent, type: string, filter?: Readonly<Record<string, string | number | boolean>>): boolean {
  if (e.type !== type) return false;
  if (!filter) return true;
  for (const k of Object.keys(filter)) if (e.tags?.[k] !== filter[k]) return false;
  return true;
}
