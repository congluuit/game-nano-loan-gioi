// Nội dung đọc theo KV (mục "Đẩy nội dung không deploy").
// scripts/publish-content.ts gom mọi file JSON của packages/data/src (trừ schema/ và text/) thành bundle, ghi KV. Server và client
// nạp bundle đó qua @nxt/core content-bundle.ts. File này giữ ba thứ code cần để biết bundle nào dùng được:
//   - CONTENT_SCHEMA: số phiên bản lược đồ. Tăng khi đổi kiểu dữ liệu của một file nóng mà code mới cần (thêm trường bắt buộc,
//     đổi nghĩa trường). Bundle khác lược đồ với code thì bị bỏ, dùng bản đóng gói.
//   - HOT_CONTENT_FILES: file nóng, đổi được chỉ bằng publish-content. Chỉ ghi vào đây file mà logic game đọc qua GameContent
//     (ctx.content, defaultContent()), không qua export dựng sẵn của @nxt/data. File khác là file nguội: bundle có file nguội khác
//     bản đóng gói thì cả bundle bị bỏ (cần deploy mới có hiệu lực). Thêm file vào đây thì sửa contentFromFiles của core và chạy
//     test content-bundle (có lưới chặn import thẳng export dựng sẵn của file nóng).
//   - builtinContentFiles: bảng file của bản đóng gói, để so phần nguội và tính version bản đóng gói. Thêm, bớt file JSON trong
//     packages/data/src thì sửa bảng này; test content-bundle của core báo khi bảng thiếu, thừa file so với thư mục.
// Chữ (text/*.vi.json) không nằm trong bundle: client đọc chữ bằng import.meta.glob lúc build (apps/game/src/i18n) và nhiều file
// data import chữ trực tiếp, nên sửa chữ vẫn cần deploy.

/** Phiên bản lược đồ nội dung. Tăng khi code mới cần kiểu dữ liệu mới của file nóng. */
export const CONTENT_SCHEMA = 1;

/** File nóng: đổi được bằng publish-content, không cần deploy. Còn lại là file nguội. */
export const HOT_CONTENT_FILES: readonly string[] = [
  'achievements.json',
  'artifacts.json',
  'chests.json',
  'codes.json',
  'company_tasks.json',
  'events.json',
  'holidays.json',
  'login.json',
  'mail.json',
  'pass.json',
  'products.json',
  'quests.json',
  'season.json',
  'shops.json',
  'vip.json'
];

// Import (sinh tự động)
import f_achievements from './achievements.json';
import f_arena from './arena.json';
import f_artifacts from './artifacts.json';
import f_ascend from './ascend.json';
import f_banners from './banners.json';
import f_bonds from './bonds.json';
import f_bosses from './bosses.json';
import f_campaign_world from './campaign_world.json';
import f_captions from './captions.json';
import f_chapters from './chapters.json';
import f_chests from './chests.json';
import f_codes from './codes.json';
import f_combos from './combos.json';
import f_comeback from './comeback.json';
import f_standard from './standard.json';
import f_company_tasks from './company_tasks.json';
import f_day_rules from './day_rules.json';
import f_dungeons from './dungeons.json';
import f_economy from './economy.json';
import f_elite from './elite.json';
import f_equipment_drops from './equipment/drops.json';
import f_equipment_sets from './equipment/sets.json';
import f_equipment_tiers from './equipment/tiers.json';
import f_events from './events.json';
import f_expeditions from './expeditions.json';
import f_endless from './endless.json';
import f_faction_towers from './faction_towers.json';
import f_faction_synergy from './faction_synergy.json';
import f_factions from './factions.json';
import f_formations from './formations.json';
import f_fortune from './fortune.json';
import f_ugc from './ugc.json';
import f_market from './market.json';
import f_dorm from './dorm.json';
import f_event_games from './event_games.json';
import f_duel from './duel.json';
import f_friends from './friends.json';
import f_gate from './gate.json';
import f_guild from './guild.json';
import f_guild_skills from './guild_skills.json';
import f_guild_party from './guild_party.json';
import f_guildwar from './guildwar.json';
import f_heroes_datviet from './heroes/datviet.json';
import f_heroes_giangho from './heroes/giangho.json';
import f_heroes_luongson from './heroes/luongson.json';
import f_heroes_monsters from './heroes/monsters.json';
import f_heroes_roles from './heroes/roles.json';
import f_heroes_tamquoc from './heroes/tamquoc.json';
import f_heroes_thanma from './heroes/thanma.json';
import f_holidays from './holidays.json';
import f_idle from './idle.json';
import f_intimacy from './intimacy.json';
import f_items from './items.json';
import f_legal from './legal.json';
import f_login from './login.json';
import f_mail from './mail.json';
import f_maze from './maze.json';
import f_maze_season from './maze_season.json';
import f_newbie from './newbie.json';
import f_online_account from './online/account.json';
import f_online_admin from './online/admin.json';
import f_online_ads from './online/ads.json';
import f_online_arena from './online/arena.json';
import f_online_battle from './online/battle.json';
import f_online_beta from './online/beta.json';
import f_online_boards from './online/boards.json';
import f_online_errors from './online/errors.json';
import f_online_experiments from './online/experiments.json';
import f_online_guildchat from './online/guildchat.json';
import f_online_iap from './online/iap.json';
import f_online_payment from './online/payment.json';
import f_online_push from './online/push.json';
import f_online_ratelimit from './online/ratelimit.json';
import f_online_servers from './online/servers.json';
import f_online_worldboss from './online/worldboss.json';
import f_online_worldchat from './online/worldchat.json';
import f_online_worldchat_vi from './online/worldchat.vi.json';
import f_pass from './pass.json';
import f_pets from './pets.json';
import f_pinpull from './pinpull.json';
import f_pinpull_pool from './pinpull_pool.json';
import f_referral from './referral.json';
import f_products from './products.json';
import f_profile from './profile.json';
import f_stickers from './stickers.json';
import f_progression from './progression.json';
import f_puzzles from './puzzles.json';
import f_quests from './quests.json';
import f_release from './release.json';
import f_resonance from './resonance.json';
import f_retire from './retire.json';
import f_season from './season.json';
import f_shops from './shops.json';
import f_skins from './skins.json';
import f_summit from './summit.json';
import f_sweep from './sweep.json';
import f_talents from './talents.json';
import f_team_sets from './team_sets.json';
import f_tips from './tips.json';
import f_tower from './tower.json';
import f_unlocks from './unlocks.json';
import f_vip from './vip.json';
import f_virtual from './virtual.json';
import f_weapons from './weapons.json';

/** Mọi file JSON nội dung của bản đóng gói, khóa là đường dẫn trong packages/data/src (như bundle.files). */
export const builtinContentFiles: Readonly<Record<string, unknown>> = {
  'achievements.json': f_achievements,
  'arena.json': f_arena,
  'artifacts.json': f_artifacts,
  'ascend.json': f_ascend,
  'banners.json': f_banners,
  'bonds.json': f_bonds,
  'bosses.json': f_bosses,
  'campaign_world.json': f_campaign_world,
  'captions.json': f_captions,
  'chapters.json': f_chapters,
  'chests.json': f_chests,
  'codes.json': f_codes,
  'combos.json': f_combos,
  'comeback.json': f_comeback,
  'company_tasks.json': f_company_tasks,
  'day_rules.json': f_day_rules,
  'duel.json': f_duel,
  'dungeons.json': f_dungeons,
  'economy.json': f_economy,
  'elite.json': f_elite,
  'equipment/drops.json': f_equipment_drops,
  'equipment/sets.json': f_equipment_sets,
  'equipment/tiers.json': f_equipment_tiers,
  'events.json': f_events,
  'expeditions.json': f_expeditions,
  'endless.json': f_endless,
  'faction_towers.json': f_faction_towers,
  'faction_synergy.json': f_faction_synergy,
  'factions.json': f_factions,
  'formations.json': f_formations,
  'fortune.json': f_fortune,
  'event_games.json': f_event_games,
  'ugc.json': f_ugc,
  'market.json': f_market,
  'dorm.json': f_dorm,
  'friends.json': f_friends,
  'gate.json': f_gate,
  'guild.json': f_guild,
  'guild_skills.json': f_guild_skills,
  'guild_party.json': f_guild_party,
  'guildwar.json': f_guildwar,
  'heroes/datviet.json': f_heroes_datviet,
  'heroes/giangho.json': f_heroes_giangho,
  'heroes/luongson.json': f_heroes_luongson,
  'heroes/monsters.json': f_heroes_monsters,
  'heroes/roles.json': f_heroes_roles,
  'heroes/tamquoc.json': f_heroes_tamquoc,
  'heroes/thanma.json': f_heroes_thanma,
  'holidays.json': f_holidays,
  'idle.json': f_idle,
  'intimacy.json': f_intimacy,
  'items.json': f_items,
  'legal.json': f_legal,
  'login.json': f_login,
  'mail.json': f_mail,
  'maze.json': f_maze,
  'maze_season.json': f_maze_season,
  'newbie.json': f_newbie,
  'online/account.json': f_online_account,
  'online/admin.json': f_online_admin,
  'online/ads.json': f_online_ads,
  'online/arena.json': f_online_arena,
  'online/battle.json': f_online_battle,
  'online/beta.json': f_online_beta,
  'online/boards.json': f_online_boards,
  'online/errors.json': f_online_errors,
  'online/experiments.json': f_online_experiments,
  'online/guildchat.json': f_online_guildchat,
  'online/iap.json': f_online_iap,
  'online/payment.json': f_online_payment,
  'online/push.json': f_online_push,
  'online/ratelimit.json': f_online_ratelimit,
  'online/servers.json': f_online_servers,
  'online/worldboss.json': f_online_worldboss,
  'online/worldchat.json': f_online_worldchat,
  'online/worldchat.vi.json': f_online_worldchat_vi,
  'pass.json': f_pass,
  'pets.json': f_pets,
  'pinpull.json': f_pinpull,
  'pinpull_pool.json': f_pinpull_pool,
  'referral.json': f_referral,
  'products.json': f_products,
  'profile.json': f_profile,
  'stickers.json': f_stickers,
  'standard.json': f_standard,
  'progression.json': f_progression,
  'puzzles.json': f_puzzles,
  'quests.json': f_quests,
  'release.json': f_release,
  'resonance.json': f_resonance,
  'retire.json': f_retire,
  'season.json': f_season,
  'shops.json': f_shops,
  'skins.json': f_skins,
  'summit.json': f_summit,
  'sweep.json': f_sweep,
  'talents.json': f_talents,
  'team_sets.json': f_team_sets,
  'tips.json': f_tips,
  'tower.json': f_tower,
  'unlocks.json': f_unlocks,
  'vip.json': f_vip,
  'virtual.json': f_virtual,
  'weapons.json': f_weapons
};
// Hết bảng
