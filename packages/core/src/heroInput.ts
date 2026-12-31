// Đầu vào sim của tướng người chơi: một chỗ dựng UnitInput từ PlayerState cho mọi chế độ, client và core dùng chung.
// Gồm: cấp hiệu dụng (Cộng Hưởng thay cấp lưu khi tướng ở ô), sao, thức tỉnh, Siêu Việt, Thăng UR, bonus Thiên Thư Lục, trang bị (món, bộ 2
// món, nội tại bộ 4 món), Bảo Vật (bonus theo cấp, nội tại của tier). Thứ tự bonus: Lục, trang bị, Bảo Vật; nội tại: trang bị, Bảo Vật.
import { heroWeaponTalent, weaponLevelOf } from './reducers/weapon';
import { skinOf } from './reducers/skin';
import { ascendOf, guestsAt, newbie, weaponData } from '@nxt/data';
import { MAX_ON_FIELD } from '@nxt/sim';
import type { Bonus, UnitInput } from '@nxt/sim';
import type { GameContent } from './ctx';
import { heroGear, scoreOptsOf, setPowerBonus } from './equipment/generate';
import { heroArtifact } from './reducers/artifact';
import { codexBonus, codexPoints } from './reducers/progression';
import { resonanceLevel } from './reducers/resonance';
import { guildSkillBonus } from './reducers/guild-skills';
import type { HeroId, HeroState, PlayerState, Slot } from './state';

/** Cấp dùng trong trận và lực chiến: cấp Cộng Hưởng nếu tướng ở ô đang mở, không thì cấp lưu (chưa sở hữu là 1). */
export function effectiveLevel(state: PlayerState, heroId: HeroId, content: GameContent): number {
  const h = state.heroes[heroId];
  if (!h) return 1;
  return resonanceLevel(state, heroId, content) ?? h.level;
}

/** Bonus Lục của người chơi (tính một lần cho cả đội rồi truyền vào heroInput). */
export function playerCodexBonus(state: PlayerState, content: GameContent): Bonus[] {
  return codexBonus(codexPoints(state, content), content.progression);
}

/**
 * UnitInput của một tướng ở ô cell. Tướng chưa sở hữu: cấp 1, sao khởi điểm, chỉ bonus Lục (như lineupInput cũ ở client).
 * codex không ghi thì tự tính. level ghi thì thay cấp (màn chi tiết xem trước cấp sau).
 */
export function heroInput(state: PlayerState, heroId: HeroId, cell: number, content: GameContent, codex?: Bonus[], level?: number): UnitInput {
  const lux = codex ?? playerCodexBonus(state, content);
  const h = state.heroes[heroId];
  if (!h) return { heroId, cell, level: level ?? 1, bonus: lux };
  const gear = heroGear(state, heroId, content);
  const art = heroArtifact(state, heroId, content);
  // Binh Khí Bản Mệnh và Thiên Phú (rỗng khi chưa mở nên đầu vào của tướng khác không đổi).
  const wt = heroWeaponTalent(state, heroId, content);
  const passives = [...gear.passives, ...art.passives, ...wt.passives];
  // Nhóm B: lực chiến tính nội tại bộ 4 món qua scoreAs (powerBonus, sim bỏ qua); chỉ ghi khi có để đầu vào tướng khác không đổi.
  const powerBonus = setPowerBonus(gear.sets, content.equipment, scoreOptsOf(heroId, content));
  return {
    heroId, cell, level: level ?? effectiveLevel(state, heroId, content), star: h.star, awakened: h.awakened, transcend: h.transcend,
    // Kỹ năng bang theo vai (rỗng khi không ở bang hay chưa học nên đầu vào người khác không đổi).
    bonus: [...lux, ...gear.bonus, ...art.bonus, ...wt.bonus, ...guildSkillBonus(state, heroId, content)], ...(passives.length ? { passives } : {}),
    ...(powerBonus.length ? { powerBonus } : {}),
    // Thăng UR: chỉ ghi khi đã thăng để đầu vào (và dấu vân tay trận) của tướng chưa thăng không đổi.
    ...(h.ascended ? { ascended: true, ...ascendCooldown(heroId) } : {}),
    // Trang phục đang mặc, chỉ client đọc (sim bỏ qua); chỉ ghi khi có để đầu vào tướng không mặc không đổi.
    ...(skinOf(state, heroId) ? { skin: skinOf(state, heroId) } : {}),
    // Cấp Binh Khí cho vũ khí sáng (chỉ client đọc); chỉ ghi từ mốc đầu để đầu vào tướng khác không đổi.
    ...weaponGlowField(h)
  };
}

/** Trường weapon của UnitInput: cấp Binh Khí khi đã tới mốc đầu (weaponData.milestones[0]), không thì không ghi. */
function weaponGlowField(h: HeroState): { weapon?: number } {
  const lv = weaponLevelOf(h);
  return lv !== null && lv >= (weaponData.milestones[0] ?? 10) ? { weapon: lv } : {};
}

/** Hồi Chiêu Thiên Mệnh riêng khi đã thăng (ascend.json cooldown), không ghi thì theo chiêu. */
function ascendCooldown(heroId: HeroId): { tcCooldown?: number } {
  const cd = ascendOf(heroId)?.cooldown;
  return cd !== undefined ? { tcCooldown: cd } : {};
}

/** Đội slots dạng đầu vào sim (giữ cả tướng chưa sở hữu như heroInput). */
export function teamInputOf(state: PlayerState, slots: readonly Slot[], content: GameContent): UnitInput[] {
  const codex = playerCodexBonus(state, content);
  return slots.map(s => heroInput(state, s.heroId, s.cell, content, codex));
}

/**
 * Tướng khách cốt truyện đánh cùng ở ải stage (luồng người mới, newbie.json): không thuộc về người chơi, cấp cố định, sao khởi
 * điểm theo bậc. Bỏ khách trùng tướng đang trong đội, đội đủ MAX_ON_FIELD thì thôi; ô của khách có người thì lấy ô trống đầu tiên
 * theo newbie.fallback. Tất định theo state và stage để client, server dựng cùng trận.
 */
export function campaignGuests(state: PlayerState, stage: number, content: GameContent): UnitInput[] {
  const slots = state.lineups.campaign;
  const ids = new Set(slots.map(s => s.heroId));
  const used = new Set(slots.map(s => s.cell));
  const out: UnitInput[] = [];
  for (const g of guestsAt(stage)) {
    const def = content.sim.heroes[g.heroId];
    if (!def || ids.has(g.heroId) || slots.length + out.length >= MAX_ON_FIELD) continue;
    const cell = used.has(g.cell) ? newbie.fallback.find(c => !used.has(c)) : g.cell;
    if (cell === undefined) continue;
    used.add(cell);
    ids.add(g.heroId);
    out.push({ heroId: g.heroId, level: g.level, star: content.progression.starStart[def.rarity], cell });
  }
  return out;
}

/** Đội phe ta của ải chiến dịch stage: đội chiến dịch cộng tướng khách cốt truyện của ải đó. */
export function campaignTeam(state: PlayerState, stage: number, content: GameContent): UnitInput[] {
  return [...teamInputOf(state, state.lineups.campaign, content), ...campaignGuests(state, stage, content)];
}
