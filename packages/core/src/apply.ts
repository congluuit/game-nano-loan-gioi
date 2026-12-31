// Điểm vào duy nhất của logic game: dispatch theo cmd.kind sang reducers, rồi cho bus sự kiện chạy.
// Hợp đồng: không sửa state đầu vào, trả state mới (sao chép nông đúng nhánh); cùng state cùng ctx cho cùng kết quả.
// Lệnh dev_* bị từ chối khi ctx.dev không bật; kind lạ trả lỗi. BattleGuard chặn lệnh nộp trận trực tiếp khi ctx.strictBattle.
// Sau khi reducer thành công: sự kiện = result.events của reducer cộng eventsOf (events.ts); phát vé mỗi ngày còn thiếu
// (refillTickets), nhiệm vụ đếm (trackEvents) rồi thư hệ thống xét gửi (deliverMail) trên state mới; result.events
// trả ra là danh sách đầy đủ. Sau nhiệm vụ là điểm sự kiện (trackEventPoints) và điểm pass (trackPass), rồi mới tới thư.
// Sự kiện tiêu gem_spent, ticket_spent (spendEvents) suy từ result.cost cuối cùng, phát một lần ở đây.
// Sau reducer, boost currency_mult (applyCurrencyMult) nhân tiền item trong thưởng trước khi phát sự kiện.
import { talentPick, talentReset, weaponUnlock, weaponUpgrade } from './reducers/weapon';
import { petCollect, petEquip, petHatch, petLevelUp, petStarUp, petStarter, petUnlock } from './reducers/pet';
import { skinEquip } from './reducers/skin';
import { summitPredict } from './reducers/summit';
import { mazeAbandon, mazeDev, mazeEvent, mazeExploreClaim, mazeMove, mazePick, mazeSweep } from './reducers/maze';
import { clearTeam, loadTeam, renameTeam, saveTeam } from './reducers/savedTeams';
import { friendHeartClaim, friendHeartIn, friendHeartSend, friendSetHelpers } from './reducers/friends';
import type { ApplyResult, Command } from './commands';
import { afterDot4, applyDot4, isDot4 } from './dot4';
import { afterFeatures, applyFeature, isFeatureCmd, trackEventTurns } from './features';
import type { Ctx } from './ctx';
import { eventsOf, spendEvents } from './events';
import type { PlayerState } from './state';
import { dailyReset, markSeen, setTutorialStep } from './reducers/daily';
import {
  devGrantEquip, dismantle, enhance, equip, equipBest, expandBag, forge, merge, transferPlus, unequip, unequipAll
} from './reducers/equipment';
import { autoDismantle, enhanceHero, equipAutoDismantle, equipLock, mergeBulk } from './reducers/equipment';
import { claimChapterChest, devSetCleared, winStage } from './reducers/campaign';
import { place, remove, setAuto, setLineup, setMultiTeams, setSpeed } from './reducers/hero';
import { ascendHero } from './reducers/ascend';
import { heroTransfer } from './reducers/transfer';
import { claimTeamSet } from './reducers/teamsets';
import { claimWish, devSetGacha, gachaPull } from './reducers/gacha';
import { claimIdle, devSkipTime, quickIdle } from './reducers/idle';
import { devGrant, openChest, systemGrant } from './reducers/items';
import { claimLogin } from './reducers/login';
import { claimAllMail, claimMail, deliverMail, devMail, redeemCode, systemMail } from './reducers/mail';
import {
  awaken, breakthrough, claimCodex, devRemoveHero, devUnlockAllHeroes, levelUp, levelUpMax, resetHero, starUp, unlockHero
} from './reducers/progression';
import {
  battleEnd, claimAchievement, claimActivity, claimCompany, claimQuest, claimQuestsAll, clientEvent, devQuest, setTitle, trackEvents
} from './reducers/quests';
import { devSetDungeon, dungeonSweep, dungeonWin } from './reducers/dungeons';
import { claimEliteChest, devSetElite, eliteSweep, eliteWin } from './reducers/elite';
import { devSetGate, gateStart, gateSubmit, gateSweep } from './reducers/gate';
import { bossStart, bossSubmit, bossSweep, devSetBoss } from './reducers/boss';
import { arenaDefended, arenaFight, arenaQuick, arenaRefresh, arenaSubmit, claimArenaSeason, devSetArena } from './reducers/arena';
import { battleGuard, startBattle, submitBattle } from './reducers/battle';
import { artifactUnlock, artifactUpgrade, devSetHeroExtra } from './reducers/artifact';
import { devSetExpedition, expeditionClaim, expeditionClaimAll, expeditionRefresh, expeditionRush, expeditionStart } from './reducers/expedition';
import { resonanceSet } from './reducers/resonance';
import { claimRCollection, retireHeroes, retireShards } from './reducers/retire';
import { applyCurrencyMult, devEvent, eventBuy, eventClaim, eventLogin, stampEventWeek, trackEventPoints, weeklyRollover } from './reducers/events';
import { eventBossClaim, eventBossFight, eventBossSweep, virtualEventPoints } from './reducers/events-boss';
import { stuntApology, stuntDismiss } from './reducers/stunt';
import { trackChain } from './reducers/events-chain';
import { holidayCoinRollover } from './reducers/events-holiday';
import {
  claimFirstTopup, claimFund, claimMonthly, claimVip, devEntitlement, devSetPass, devSetVip, grantProduct, passClaim, trackPass
} from './reducers/entitlements';
import { transcendHero } from './reducers/transcend';
import { nameStart, setProfile, setSettings } from './reducers/profile';
import { devPuzzle, puzzleSubmit } from './reducers/puzzle';
import { shopBuy, shopRefresh } from './reducers/shops';
import { claimChapterEnd, tutorialIdleGift } from './reducers/story';
import { buyTicket, refillTickets } from './reducers/tickets';
import { devSetTower, towerWin } from './reducers/tower';
import { fail } from './reducers/util';
import { guildBossSweep, guildContribute, guildDonate, guildRequest, guildSync } from './reducers/guild';
import { acceptLegal } from './reducers/legal';
import { mergeRename, roleInit } from './reducers/role';

export function apply(state: PlayerState, cmd: Command, ctx: Ctx): ApplyResult {
  if (!cmd || typeof cmd !== 'object' || typeof cmd.kind !== 'string') return fail('Lệnh không hợp lệ');
  if (cmd.kind.startsWith('dev_') && !ctx.dev) return fail(`Lệnh ${cmd.kind} chỉ chạy ở bản dev`);
  const blocked = battleGuard(cmd, ctx);
  if (blocked) return fail(blocked);
  // Sang tuần game mới thì xu tuần dư đổi ra vàng (thư kèm vàng) trước khi chạy lệnh; sau lệnh, xu vừa có mà tuần
  // ghi trong eventWeek đã cũ thì đóng dấu tuần hiện tại (xu của tuần này không bị đổi nhầm ở lệnh kế).
  // Lượt stunt vừa hết thì gửi thư xin lỗi của Thực Tập Sinh một lần (reducers/stunt.ts), trước khi tiến độ bị dọn.
  const start = stuntApology(holidayCoinRollover(weeklyRollover(state, ctx), ctx), ctx);
  // Món rơi có phẩm trong equipBag.auto tự phân rã (reducers/equipment.ts autoDismantle).
  const routed = autoDismantle(cmd.kind, afterFeatures(start, cmd, afterDot4(start, cmd, route(start, cmd, ctx), ctx), ctx), ctx);
  if (!routed.ok) return routed;
  // Boost currency_mult nhân tiền item trong thưởng của lệnh (một chỗ tập trung, trước bus sự kiện).
  const r = { ok: true as const, ...applyCurrencyMult(start, cmd.kind, routed.state, routed.result, ctx) };
  const events = [
    ...(r.result.events ?? []), ...eventsOf(cmd, start, r.state, r.result, ctx.content), ...spendEvents(cmd, r.result, ctx.content)
  ];
  const stamped = stampEventWeek(r.state, ctx);
  const counted = trackPass(trackChain(trackEventTurns(trackEventPoints(trackEvents(refillTickets(stamped, ctx), events, ctx), events, ctx), events, ctx), events, ctx), events, ctx);
  const tracked = deliverMail(counted, events, ctx);
  const result = { ...r.result };
  if (events.length > 0) result.events = events;
  else delete result.events;
  return { ok: true, state: tracked, result };
}

function route(state: PlayerState, cmd: Command, ctx: Ctx): ApplyResult {
  // Lệnh khai ở dot4.ts định tuyến ở đó.
  if (isDot4(cmd)) return applyDot4(state, cmd, ctx);
  // Trở đi: mỗi tính năng một file trong features/.
  if (isFeatureCmd(cmd)) return applyFeature(state, cmd, ctx);
  switch (cmd.kind) {
    case 'claim_idle': return claimIdle(state, cmd, ctx);
    case 'quick_idle': return quickIdle(state, cmd, ctx);
    case 'level_up': return levelUp(state, cmd, ctx);
    case 'level_up_max': return levelUpMax(state, cmd, ctx);
    case 'breakthrough': return breakthrough(state, cmd, ctx);
    case 'star_up': return starUp(state, cmd, ctx);
    case 'awaken': return awaken(state, cmd, ctx);
    case 'reset_hero': return resetHero(state, cmd, ctx);
    case 'claim_codex': return claimCodex(state, cmd, ctx);
    case 'unlock_hero': return unlockHero(state, cmd, ctx);
    case 'retire_shards': return retireShards(state, cmd, ctx);
    case 'retire_heroes': return retireHeroes(state, cmd, ctx);
    case 'claim_r_collection': return claimRCollection(state, cmd, ctx);
    case 'place': return place(state, cmd, ctx);
    case 'remove': return remove(state, cmd, ctx);
    case 'set_lineup': return setLineup(state, cmd, ctx);
    case 'set_multi_teams': return setMultiTeams(state, cmd, ctx);
    case 'save_team': return saveTeam(state, cmd, ctx);
    case 'load_team': return loadTeam(state, cmd, ctx);
    case 'rename_team': return renameTeam(state, cmd, ctx);
    case 'clear_team': return clearTeam(state, cmd, ctx);
    case 'win_stage': return winStage(state, cmd, ctx);
    case 'claim_chapter_chest': return claimChapterChest(state, cmd, ctx);
    case 'set_speed': return setSpeed(state, cmd, ctx);
    case 'set_auto': return setAuto(state, cmd, ctx);
    case 'open_chest': return openChest(state, cmd, ctx);
    case 'daily_reset': return dailyReset(state, cmd, ctx);
    case 'mark_seen': return markSeen(state, cmd, ctx);
    case 'set_tutorial_step': return setTutorialStep(state, cmd, ctx);
    case 'claim_chapter_end': return claimChapterEnd(state, cmd, ctx);
    case 'tutorial_idle_gift': return tutorialIdleGift(state, cmd, ctx);
    case 'gacha_pull': return gachaPull(state, cmd, ctx);
    case 'claim_wish': return claimWish(state, cmd, ctx);
    case 'equip': return equip(state, cmd, ctx);
    case 'unequip': return unequip(state, cmd, ctx);
    case 'equip_best': return equipBest(state, cmd, ctx);
    case 'unequip_all': return unequipAll(state, cmd, ctx);
    case 'enhance': return enhance(state, cmd, ctx);
    case 'transfer_plus': return transferPlus(state, cmd, ctx);
    case 'merge': return merge(state, cmd, ctx);
    case 'dismantle': return dismantle(state, cmd, ctx);
    case 'forge': return forge(state, cmd, ctx);
    case 'expand_bag': return expandBag(state, cmd, ctx);
    case 'battle_end': return battleEnd(state, cmd, ctx);
    case 'client_event': return clientEvent(state, cmd, ctx);
    case 'claim_quest': return claimQuest(state, cmd, ctx);
    case 'claim_activity': return claimActivity(state, cmd, ctx);
    case 'claim_achievement': return claimAchievement(state, cmd, ctx);
    case 'claim_company': return claimCompany(state, cmd, ctx);
    case 'claim_quests_all': return claimQuestsAll(state, cmd, ctx);
    case 'set_title': return setTitle(state, cmd, ctx);
    case 'set_profile': return setProfile(state, cmd, ctx);
    case 'name_start': return nameStart(state, cmd, ctx);
    case 'set_settings': return setSettings(state, cmd, ctx);
    case 'claim_login': return claimLogin(state, cmd, ctx);
    case 'claim_mail': return claimMail(state, cmd, ctx);
    case 'claim_all_mail': return claimAllMail(state, cmd, ctx);
    case 'redeem_code': return redeemCode(state, cmd, ctx);
    case 'shop_buy': return shopBuy(state, cmd, ctx);
    case 'shop_refresh': return shopRefresh(state, cmd, ctx);
    case 'dungeon_win': return dungeonWin(state, cmd, ctx);
    case 'dungeon_sweep': return dungeonSweep(state, cmd, ctx);
    case 'buy_ticket': return buyTicket(state, cmd, ctx);
    case 'tower_win': return towerWin(state, cmd, ctx);
    case 'puzzle_submit': return puzzleSubmit(state, cmd, ctx);
    case 'elite_win': return eliteWin(state, cmd, ctx);
    case 'elite_sweep': return eliteSweep(state, cmd, ctx);
    case 'claim_elite_chest': return claimEliteChest(state, cmd, ctx);
    case 'gate_start': return gateStart(state, cmd, ctx);
    case 'gate_submit': return gateSubmit(state, cmd, ctx);
    case 'boss_start': return bossStart(state, cmd, ctx);
    case 'boss_submit': return bossSubmit(state, cmd, ctx);
    case 'arena_refresh': return arenaRefresh(state, cmd, ctx);
    case 'arena_fight': return arenaFight(state, cmd, ctx);
    case 'arena_submit': return arenaSubmit(state, cmd, ctx);
    case 'claim_arena_season': return claimArenaSeason(state, cmd, ctx);
    case 'expedition_start': return expeditionStart(state, cmd, ctx);
    case 'expedition_claim': return expeditionClaim(state, cmd, ctx);
    case 'expedition_claim_all': return expeditionClaimAll(state, cmd, ctx);
    case 'expedition_refresh': return expeditionRefresh(state, cmd, ctx);
    case 'expedition_rush': return expeditionRush(state, cmd, ctx);
    case 'resonance_set': return resonanceSet(state, cmd, ctx);
    case 'artifact_unlock': return artifactUnlock(state, cmd, ctx);
    case 'artifact_upgrade': return artifactUpgrade(state, cmd, ctx);
    case 'transcend': return transcendHero(state, cmd, ctx);
    case 'ascend_hero': return ascendHero(state, cmd, ctx);
    case 'hero_transfer': return heroTransfer(state, cmd, ctx);
    case 'claim_team_set': return claimTeamSet(state, cmd, ctx);
    case 'event_claim': return eventClaim(state, cmd, ctx);
    case 'event_login': return eventLogin(state, cmd, ctx);
    case 'event_buy': return eventBuy(state, cmd, ctx);
    case 'event_boss_fight': return eventBossFight(state, cmd, ctx);
    case 'event_boss_claim': return eventBossClaim(state, cmd, ctx);
    case 'virtual_event_points': return virtualEventPoints(state, cmd, ctx);
    case 'stunt_dismiss': return stuntDismiss(state, cmd, ctx);
    case 'grant_product': return grantProduct(state, cmd, ctx);
    case 'claim_first_topup': return claimFirstTopup(state, cmd, ctx);
    case 'claim_monthly': return claimMonthly(state, cmd, ctx);
    case 'claim_fund': return claimFund(state, cmd, ctx);
    case 'pass_claim': return passClaim(state, cmd, ctx);
    case 'claim_vip': return claimVip(state, cmd, ctx);
    case 'start_battle': return startBattle(state, cmd, ctx);
    case 'submit_battle': return submitBattle(state, cmd, ctx);
    case 'system_mail': return systemMail(state, cmd, ctx);
    case 'arena_defended': return arenaDefended(state, cmd, ctx);
    case 'system_grant': return systemGrant(state, cmd, ctx);
    case 'guild_sync': return guildSync(state, cmd, ctx);
    case 'guild_contribute': return guildContribute(state, cmd, ctx);
    case 'guild_request': return guildRequest(state, cmd, ctx);
    case 'guild_donate': return guildDonate(state, cmd, ctx);
    case 'accept_legal': return acceptLegal(state, cmd, ctx);
    case 'dev_event': return devEvent(state, cmd, ctx);
    case 'dev_set_vip': return devSetVip(state, cmd, ctx);
    case 'dev_set_pass': return devSetPass(state, cmd, ctx);
    case 'dev_entitlement': return devEntitlement(state, cmd, ctx);
    case 'dev_grant': return devGrant(state, cmd, ctx);
    case 'dev_skip_time': return devSkipTime(state, cmd, ctx);
    case 'dev_set_cleared': return devSetCleared(state, cmd, ctx);
    case 'dev_remove_hero': return devRemoveHero(state, cmd, ctx);
    case 'dev_unlock_all_heroes': return devUnlockAllHeroes(state, cmd, ctx);
    case 'dev_set_gacha': return devSetGacha(state, cmd, ctx);
    case 'dev_grant_equip': return devGrantEquip(state, cmd, ctx);
    case 'dev_quest': return devQuest(state, cmd, ctx);
    case 'dev_mail': return devMail(state, cmd, ctx);
    case 'dev_set_dungeon': return devSetDungeon(state, cmd, ctx);
    case 'dev_set_tower': return devSetTower(state, cmd, ctx);
    case 'dev_puzzle': return devPuzzle(state, cmd, ctx);
    case 'dev_set_elite': return devSetElite(state, cmd, ctx);
    case 'dev_set_gate': return devSetGate(state, cmd, ctx);
    case 'dev_set_boss': return devSetBoss(state, cmd, ctx);
    case 'dev_set_arena': return devSetArena(state, cmd, ctx);
    case 'dev_set_expedition': return devSetExpedition(state, cmd, ctx);
    case 'dev_set_hero_extra': return devSetHeroExtra(state, cmd, ctx);
    case 'friend_set_helpers': return friendSetHelpers(state, cmd, ctx);
    case 'friend_heart_send': return friendHeartSend(state, cmd, ctx);
    case 'friend_heart_claim': return friendHeartClaim(state, cmd, ctx);
    case 'friend_heart_in': return friendHeartIn(state, cmd, ctx);
    case 'maze_move': return mazeMove(state, cmd, ctx);
    case 'maze_pick': return mazePick(state, cmd, ctx);
    case 'maze_sweep': return mazeSweep(state, cmd, ctx);
    case 'maze_abandon': return mazeAbandon(state, cmd, ctx);
    case 'maze_event': return mazeEvent(state, cmd, ctx);
    case 'maze_explore_claim': return mazeExploreClaim(state, cmd, ctx);
    case 'dev_maze': return mazeDev(state, cmd, ctx);
    // Giảm việc tay hằng ngày.
    case 'boss_sweep': return bossSweep(state, cmd, ctx);
    case 'gate_sweep': return gateSweep(state, cmd, ctx);
    case 'guild_boss_sweep': return guildBossSweep(state, cmd, ctx);
    case 'event_boss_sweep': return eventBossSweep(state, cmd, ctx);
    case 'arena_quick': return arenaQuick(state, cmd, ctx);
    case 'equip_lock': return equipLock(state, cmd, ctx);
    case 'merge_bulk': return mergeBulk(state, cmd, ctx);
    case 'enhance_hero': return enhanceHero(state, cmd, ctx);
    case 'equip_auto_dismantle': return equipAutoDismantle(state, cmd, ctx);
    case 'summit_predict': return summitPredict(state, cmd, ctx);
    case 'weapon_unlock': return weaponUnlock(state, cmd, ctx);
    case 'weapon_upgrade': return weaponUpgrade(state, cmd, ctx);
    case 'talent_pick': return talentPick(state, cmd, ctx);
    case 'talent_reset': return talentReset(state, cmd, ctx);
    case 'pet_starter': return petStarter(state, cmd, ctx);
    case 'pet_unlock': return petUnlock(state, cmd, ctx);
    case 'pet_level_up': return petLevelUp(state, cmd, ctx);
    case 'pet_star_up': return petStarUp(state, cmd, ctx);
    case 'pet_equip': return petEquip(state, cmd, ctx);
    case 'pet_hatch': return petHatch(state, cmd, ctx);
    case 'pet_collect': return petCollect(state, cmd, ctx);
    case 'skin_equip': return skinEquip(state, cmd, ctx);
    case 'role_init': return roleInit(state, cmd, ctx);
    case 'merge_rename': return mergeRename(state, cmd, ctx);
    default: {
      const unknown: never = cmd;
      return fail(`Không biết lệnh ${(unknown as { kind: string }).kind}`);
    }
  }
}
