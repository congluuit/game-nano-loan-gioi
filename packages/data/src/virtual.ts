// Số liệu Người chơi ảo. Hợp đồng kiểu dây ở @nxt/core net-virtual.ts.
// virtual.json: mức tiến độ theo ngày chơi (core virtualState dựng state từ đây), giới hạn lô, cấu hình lịch mặc định.
// text/virtual_chat.vi.json: câu chat theo chủ đề, tên và giới thiệu bang ảo.
import virtualJson from './virtual.json';
import virtualChatJson from './text/virtual_chat.vi.json';
import type { EquipRarity } from './equipment';
import { EQUIP_RARITIES, equipment } from './equipment';
import { items } from './items';
import { progression } from './progression';
import { petData, petLevelCap } from './pets';
import { MAX_STAGE } from './stages';
import { ascendData } from './ascend';
import { dungeonData } from './dungeons';
import { ELITE_IDS } from './elite';

export type VirtualRarity = 'R' | 'SR' | 'SSR' | 'UR';

export interface VirtualLevel {
  day: number;
  stage: number;
  level: number;
  star: Partial<Record<VirtualRarity, number>>;
  awakened: Partial<Record<VirtualRarity, boolean>>;
  gear?: { tier: number; rarity: EquipRarity; plus: number };
  roster: number;
  vip: number;
  /** Số tướng SSR, UR sở hữu (gồm tướng trong đội); thiếu là 1 SSR, 0 UR. Phần còn lại của roster là R và SR. */
  owned?: Partial<Record<'SSR' | 'UR', number>>;
  /**
   * Linh Thú đang mang (sao, cấp; chỉ dựng khi Linh Thú đã mở theo ải). Con chọn ngẫu nhiên tất định theo seed. Thiếu là
   * không có Linh Thú.
   */
  pet?: { star: number; level: number };
  /** Tầng Tháp chính đã qua (chỉ đặt khi tháp đã mở theo ải). */
  tower?: number;
  /** Khoảng [thấp, cao] số vật phẩm ban đầu theo id. */
  items?: Record<string, [number, number]>;
  /**
   * Phó bản tài nguyên: bậc cao nhất đã thắng theo id phó bản (dungeons.json). Core kẹp theo luật mở bậc (ải của bậc, tính năng,
   * thắng bậc trước) như người thật. Thiếu là chưa thắng bậc nào.
   */
  dungeons?: Record<string, number>;
  /**
   * Tinh Anh: số ải đã thắng theo thứ tự ELITE_IDS (won) và số ải đầu đạt 3 sao (three), các ải thắng còn lại 1 hay 2 sao theo
   * seed. Core kẹp theo eliteLock (qua trọn chương, chương đã mở, thắng ải trước) và nhận rương sao đủ sao.
   */
  elite?: { won: number; three: number };
  /** Số tướng chủ lực trong đội đã Thăng UR (ascend.json; cần đủ sao, thức tỉnh SSR của mức). Thiếu là 0. */
  ascend?: number;
  /** Bậc Siêu Việt của tướng SSR, UR trong đội đủ progression.transcend.star sao. Thiếu là 0. */
  transcend?: number;
}

export interface VirtualData {
  maxBatch: number;
  /** Tối đa người ảo cùng lúc trên một môi trường. */
  maxTotal: number;
  defaults: { enabled: boolean; chatPerHour: number; arenaPerDay: number };
  levels: VirtualLevel[];
}

export interface VirtualChatText {
  topics: Record<string, string[]>;
  guildNames: string[];
  guildIntro: string[];
}

export const virtualData = virtualJson as unknown as VirtualData;
export const virtualChat = virtualChatJson as unknown as VirtualChatText;

/** Mức có day lớn nhất không vượt day (nhỏ hơn mức đầu thì mức đầu). */
export function virtualLevelOf(day: number, d: VirtualData = virtualData): VirtualLevel {
  let best = d.levels[0]!;
  for (const l of d.levels) if (l.day <= day) best = l;
  return best;
}

const RARITIES: readonly VirtualRarity[] = ['R', 'SR', 'SSR', 'UR'];
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

/** Lỗi dữ liệu (test packages/data gọi). */
export function validateVirtual(d: VirtualData = virtualData, chat: VirtualChatText = virtualChat): string[] {
  const errs: string[] = [];
  if (!(d.maxBatch >= 1 && d.maxBatch <= d.maxTotal)) errs.push('maxBatch phải từ 1 tới maxTotal');
  if (!(d.defaults.chatPerHour >= 0 && d.defaults.arenaPerDay >= 0)) errs.push('defaults không được âm');
  if (d.levels.length === 0) errs.push('thiếu levels');
  for (let i = 1; i < d.levels.length; i++) if (d.levels[i]!.day <= d.levels[i - 1]!.day) errs.push(`levels[${i}] day phải tăng dần`);
  d.levels.forEach((l, i) => {
    const at = `levels[${i}] (ngày ${l.day})`;
    if (!(isInt(l.day) && l.day >= 1)) errs.push(`${at}: day phải là số nguyên từ 1`);
    if (!(isInt(l.stage) && l.stage >= 0 && l.stage <= MAX_STAGE)) errs.push(`${at}: stage ngoài 0 tới ${MAX_STAGE}`);
    if (!(isInt(l.level) && l.level >= 1)) errs.push(`${at}: level phải là số nguyên từ 1`);
    for (const [r, s] of Object.entries(l.star)) {
      const rr = r as VirtualRarity;
      if (!RARITIES.includes(rr)) { errs.push(`${at}: bậc ${r} lạ`); continue; }
      if (!(isInt(s) && s >= progression.starStart[rr] && s <= progression.starMax[rr])) errs.push(`${at}: sao ${r} ngoài khoảng của bậc`);
    }
    for (const r of RARITIES) {
      const star = l.star[r] ?? progression.starStart[r];
      if (l.awakened[r] && star < progression.awaken.star) errs.push(`${at}: ${r} thức tỉnh mà chưa đủ ${progression.awaken.star} sao`);
    }
    // Cấp đội không vượt trần sao của SSR (tướng chính); bậc thấp hơn kẹp ở trần của mình như người thật.
    const capSsr = progression.levelCapByStar[l.star.SSR ?? progression.starStart.SSR] ?? 0;
    if (l.level > capSsr) errs.push(`${at}: cấp ${l.level} vượt trần sao SSR ${capSsr}`);
    if (l.gear) {
      const g = l.gear;
      if (!(isInt(g.tier) && g.tier >= 1 && g.tier <= equipment.tiers.length)) errs.push(`${at}: bậc đồ ngoài bảng`);
      if (!EQUIP_RARITIES.includes(g.rarity)) errs.push(`${at}: phẩm đồ ${g.rarity} lạ`);
      if (!(isInt(g.plus) && g.plus >= 0 && g.plus <= equipment.enhance.maxPlus)) errs.push(`${at}: cường hóa ngoài 0 tới ${equipment.enhance.maxPlus}`);
    }
    const ssr = l.owned?.SSR ?? 1, ur = l.owned?.UR ?? 0;
    if (!(isInt(ssr) && ssr >= 0 && isInt(ur) && ur >= 0)) errs.push(`${at}: owned phải là số nguyên không âm`);
    if (!(isInt(l.roster) && l.roster >= 7)) errs.push(`${at}: roster phải từ 7 (5 tướng đội và hai tướng khởi đầu)`);
    if (ssr + ur > l.roster) errs.push(`${at}: SSR và UR nhiều hơn roster`);
    if (ur > 0 && l.star.UR === undefined) errs.push(`${at}: có UR mà thiếu star.UR`);
    if (l.tower !== undefined && !(isInt(l.tower) && l.tower >= 0)) errs.push(`${at}: tower phải là số nguyên không âm`);
    if (l.pet) {
      const { star, level } = l.pet;
      if (!(isInt(star) && star >= 1 && star <= petData.maxStar)) errs.push(`${at}: sao Linh Thú ngoài 1 tới ${petData.maxStar}`);
      else if (!(isInt(level) && level >= 1 && level <= petLevelCap(star))) errs.push(`${at}: cấp Linh Thú ngoài 1 tới ${petLevelCap(star)}`);
    }
    for (const [id, top] of Object.entries(l.dungeons ?? {})) {
      const def = dungeonData.dungeons.find(d => d.id === id);
      if (!def) errs.push(`${at}: phó bản ${id} không có`);
      else if (!(isInt(top) && top >= 0 && top <= def.tiers.length)) errs.push(`${at}: bậc phó bản ${id} ngoài 0 tới ${def.tiers.length}`);
    }
    if (l.elite) {
      const { won, three } = l.elite;
      if (!(isInt(won) && won >= 0 && won <= ELITE_IDS.length)) errs.push(`${at}: Tinh Anh won ngoài 0 tới ${ELITE_IDS.length}`);
      if (!(isInt(three) && three >= 0 && three <= won)) errs.push(`${at}: Tinh Anh three phải từ 0 tới won`);
    }
    if (l.ascend !== undefined) {
      if (!(isInt(l.ascend) && l.ascend >= 0 && l.ascend <= ascendData.heroes.length)) errs.push(`${at}: ascend ngoài 0 tới ${ascendData.heroes.length}`);
      else if (l.ascend > 0) {
        if ((l.star.SSR ?? progression.starStart.SSR) < ascendData.star) errs.push(`${at}: Thăng UR cần SSR ${ascendData.star} sao`);
        if (ascendData.awakened && !l.awakened.SSR) errs.push(`${at}: Thăng UR cần SSR thức tỉnh`);
      }
    }
    if (l.transcend !== undefined) {
      const t = progression.transcend;
      if (!(isInt(l.transcend) && l.transcend >= 0 && l.transcend <= t.max)) errs.push(`${at}: transcend ngoài 0 tới ${t.max}`);
      else if (l.transcend > 0 && Math.max(l.star.SSR ?? 0, l.star.UR ?? 0) < t.star) errs.push(`${at}: Siêu Việt cần SSR hay UR ${t.star} sao`);
    }
    if (!(isInt(l.vip) && l.vip >= 0)) errs.push(`${at}: vip phải là số nguyên không âm`);
    for (const [id, range] of Object.entries(l.items ?? {})) {
      if (!items[id]) errs.push(`${at}: vật phẩm ${id} không có`);
      if (!(Array.isArray(range) && range.length === 2 && isInt(range[0]) && isInt(range[1]) && range[0] >= 0 && range[0] <= range[1])) {
        errs.push(`${at}: khoảng vật phẩm ${id} sai`);
      }
    }
  });
  if (Object.keys(chat.topics).length === 0) errs.push('thiếu chủ đề chat');
  for (const [k, lines] of Object.entries(chat.topics)) if (lines.length === 0) errs.push(`chủ đề ${k} rỗng`);
  if (chat.guildNames.length === 0) errs.push('thiếu tên bang ảo');
  return errs;
}
