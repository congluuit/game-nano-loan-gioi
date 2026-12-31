// Nguồn của một vật phẩm cho nút "Đi lấy": suy từ dữ liệu phó bản, cửa hàng, treo máy, gacha, không chép tay bảng nguồn.
// Thứ tự: nguồn chắc ra đúng vật phẩm (phó bản, món cố định ở cửa hàng, treo máy, nhiệm vụ, tháp), rồi chiêu mộ (mảnh tướng),
// rồi món mảnh ngẫu nhiên ở cửa hàng và Tháp Phe; sau cùng nguồn đã mở khóa đứng trước nguồn chưa mở (giữ thứ tự trên trong
// mỗi nhóm). Tháp: id MAIN_TOWER cho tháp chính, FACTION_TOWERS cho cả 5 Tháp Phe (màn Tháp mở tab Tháp Phe).
// Tinh Anh: mảnh tướng có nguồn elite cho mỗi ải Tinh Anh có tướng đó trong danh sách heroes, id là id ải
// ("3-20"), unlocked là ải đã mở (eliteLock rỗng, không chỉ tính năng). Có now thì ải đang rơi mảnh tướng đó tuần này
// (thisWeek) xếp ngay sau chiêu mộ, ải tuần khác xếp cuối nhóm mảnh ngẫu nhiên; không có now thì mọi ải elite xếp cuối.
// Giữ Cổng: nguồn gate (id 'gate') cho vé Giữ Cổng (phát mỗi ngày, dùng ở màn Giữ Cổng) và mọi vật phẩm có trong
// bậc thưởng của độ khó nào đó (Gạch Cổng, Bản Vẽ, vàng, kim cương), xếp sau tháp trong nhóm nguồn chắc.
// Săn Boss: nguồn boss (id 'boss') cho vé Săn Boss, tiền Vảy Boss và mọi vật phẩm có trong thưởng lượt (reward,
// perPct) hay thưởng mốc, xếp ngay sau gate.
// Đấu trường: nguồn arena (id 'arena') cho vé Đấu trường, tiền Danh Vọng và mọi vật phẩm có trong thưởng lượt
// (fight.win, fight.lose; vàng theo phút treo máy không tính) hay thưởng mùa, xếp ngay sau boss.
// Đi Công Tác: nguồn expedition (id 'expedition') cho vàng, kinh nghiệm (mẫu có idleMinutes) và mọi vật phẩm có
// trong perHour.items của một mẫu, xếp ngay sau idle.
// Linh Thú: mảnh Linh Thú có nguồn ở cửa hàng có món pet active (Tiệm Đấu Trường, Chợ Đen), xếp trong nhóm chắc.
// Bang chiến (việc để lại): nguồn guild_war (id 'guild_war') cho Huy Chương Bang Chiến (guildwar.json currency)
// và mọi vật phẩm có trong thưởng lượt (attackReward), xếp ngay sau arena. Thưởng tuần không tính (kim cương ở đó chỉ là phần phụ).
// Phòng Nhân Sự: nguồn retire (id 'retire') cho Trợ Cấp Thôi Việc (retire.json currency), mở cùng tính năng Cửa hàng vì tiền tiêu ở đó.
import { eliteShardHero, eliteWeek, factionShardHeroes, guildWarData, MAIN_TOWER, petData, petShardItem, retireData } from '@nxt/data';
import type { FeatureId, ItemId } from '@nxt/data';
import type { GameContent } from './ctx';
import { dayKey } from './reducers/daily';
import { eliteLock } from './reducers/elite';
import type { PlayerState } from './state';
import { isUnlocked } from './unlocks';
import { heroReleased } from './release';

export type ItemSourceKind =
  'dungeon' | 'shop' | 'idle' | 'expedition' | 'summon' | 'quests' | 'tower' | 'elite' | 'gate' | 'boss' | 'arena' | 'guild_war' | 'retire';

/** Id nguồn của Tháp Phe (cả 5 tháp). */
export const FACTION_TOWERS = 'faction';

export interface ItemSource {
  kind: ItemSourceKind;
  /** Id phó bản hoặc cửa hàng; tháp là MAIN_TOWER hay FACTION_TOWERS; idle, summon, quests, gate, boss, arena, guild_war, retire thì trùng kind. */
  id: string;
  feature: FeatureId;
  unlocked: boolean;
  /** Chỉ nguồn elite khi gọi kèm now: ải đang rơi mảnh tướng này tuần này. */
  thisWeek?: boolean;
}

const GEM_ITEM = 'kimcuong';

/** Các nơi lấy được item, nơi nên tới trước đứng đầu. Không có nguồn nào thì mảng rỗng. now (mili giây) để biết lịch mảnh Tinh Anh tuần này. */
export function itemSources(item: ItemId, state: PlayerState, content: GameContent, now?: number): ItemSource[] {
  const sure: Omit<ItemSource, 'unlocked'>[] = [];
  const maybe: Omit<ItemSource, 'unlocked'>[] = [];
  const later: Omit<ItemSource, 'unlocked'>[] = [];

  for (const d of content.dungeons.dungeons) {
    if (d.tiers.some(t => t.reward.some(r => r.item === item) || (t.drops ?? []).some(r => r.item === item))) {
      sure.push({ kind: 'dungeon', id: d.id, feature: d.feature });
    }
  }
  for (const s of content.shops.shops) {
    if (s.pool.some(g => g.item === item)) sure.push({ kind: 'shop', id: s.id, feature: s.feature });
  }
  if (petData.order.some(id => petShardItem(id) === item)) {
    for (const s of content.shops.shops) if (s.pool.some(g => g.pet === 'active')) sure.push({ kind: 'shop', id: s.id, feature: s.feature });
  }
  const idle = content.idle.chapters;
  const fromIdle = item === 'vang' || item === 'kinhnghiem'
    || (item === 'da_dotpha' && idle.some(c => c.breakStones > 0))
    || (item === 'da_cuonghoa' && idle.some(c => c.stonesPerMinute > 0));
  if (fromIdle) sure.push({ kind: 'idle', id: 'idle', feature: 'idle' });
  const ex = content.expedition;
  const idleLike = (item === 'vang' || item === 'kinhnghiem') && ex.missions.some(m => m.perHour.idleMinutes > 0);
  if (idleLike || ex.missions.some(m => m.perHour.items.some(r => r.item === item))) {
    sure.push({ kind: 'expedition', id: 'expedition', feature: ex.feature });
  }
  if (item === GEM_ITEM) sure.push({ kind: 'quests', id: 'quests', feature: 'quests' });
  const tw = content.tower, ft = content.factionTowers;
  const has = (rewards: { item: ItemId }[][]) => rewards.some(r => r.some(x => x.item === item));
  if (has([tw.reward, ...tw.milestones.map(m => m.reward)])) sure.push({ kind: 'tower', id: MAIN_TOWER, feature: tw.feature });
  if (has([ft.reward, ...ft.milestones.map(m => m.reward)])) sure.push({ kind: 'tower', id: FACTION_TOWERS, feature: ft.feature });
  const gt = content.gate;
  if (item === gt.ticket || has(gt.difficulties.flatMap(x => x.rewards.map(t => t.reward)))) sure.push({ kind: 'gate', id: 'gate', feature: gt.feature });
  const bo = content.boss;
  if (item === bo.ticket || item === bo.currency || has([bo.fight.reward, bo.fight.perPct, ...bo.milestones.map(m => m.reward)])) {
    sure.push({ kind: 'boss', id: 'boss', feature: bo.feature });
  }
  const ar = content.arena;
  if (item === ar.ticket || item === ar.currency || has([ar.fight.win, ar.fight.lose, ...Object.values(ar.season.rewards)])) {
    sure.push({ kind: 'arena', id: 'arena', feature: ar.feature });
  }
  const gw = guildWarData;
  if (item === gw.currency || has([gw.attackReward.perStar, gw.attackReward.lose])) {
    sure.push({ kind: 'guild_war', id: 'guild_war', feature: gw.feature });
  }

  if (item === retireData.currency) sure.push({ kind: 'retire', id: 'retire', feature: 'shop' });

  const hero = content.items[item]?.hero;
  // Tướng chưa ra mắt lúc now chưa có nguồn mảnh nào (không chiêu mộ, không cửa hàng, không Tinh Anh).
  if (hero && content.heroOrder.includes(hero) && (now === undefined || heroReleased(content, hero, now))) {
    sure.push({ kind: 'summon', id: 'summon', feature: 'summon' });
    const el = content.elite;
    const week = now === undefined ? null : eliteWeek(dayKey(now, content.economy.daily), el);
    for (const c of el.chapters) for (const st of c.stages) {
      if (!st.heroes.includes(hero)) continue;
      const id = `${c.chapter}-${st.at}`;
      if (week === null) later.push({ kind: 'elite', id, feature: el.feature });
      else if (eliteShardHero(st, week) === hero) sure.push({ kind: 'elite', id, feature: el.feature, thisWeek: true });
      else later.push({ kind: 'elite', id, feature: el.feature, thisWeek: false });
    }
    const rarity = content.sim.heroes[hero]?.rarity;
    const limited = content.gacha.limitedOnly.includes(hero);
    for (const s of content.shops.shops) {
      if (!limited && s.pool.some(g => g.shard !== undefined && g.shard === rarity)) maybe.push({ kind: 'shop', id: s.id, feature: s.feature });
    }
    const faction = content.sim.heroes[hero]?.faction;
    if (ft.towers.some(t => t.faction === faction) && factionShardHeroes(faction!).includes(hero)) {
      maybe.push({ kind: 'tower', id: FACTION_TOWERS, feature: ft.feature });
    }
  }

  const seen = new Set<string>();
  const all: ItemSource[] = [];
  for (const src of [...sure, ...maybe, ...later]) {
    const key = `${src.kind}:${src.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const unlocked = src.kind === 'elite' ? eliteLock(state, src.id, content) === '' : isUnlocked(src.feature, state, content);
    all.push({ ...src, unlocked });
  }
  return [...all.filter(s => s.unlocked), ...all.filter(s => !s.unlocked)];
}
