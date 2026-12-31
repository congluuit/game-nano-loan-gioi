import { HOLD_MAX, isMelee } from '@nxt/sim';
import type { BondDef, ComboDef, ComboRules, Content, FactionDef, FormationDef, HeroDef, SynergyData, UnitInput } from '@nxt/sim';
import tamquoc from './heroes/tamquoc.json';
import thanma from './heroes/thanma.json';
import luongson from './heroes/luongson.json';
import giangho from './heroes/giangho.json';
import datviet from './heroes/datviet.json';
import monsterList from './heroes/monsters.json';
import factionMap from './factions.json';
import formationList from './formations.json';
import bondList from './bonds.json';
import comboData from './combos.json';
import synergyData from './faction_synergy.json';
import { progression } from './progression';
import { petDefs, petGrowth } from './pets';

// Tướng chia theo phe: mỗi file một phe, quái và boss ở monsters.json. Thứ tự gộp cố định để heroOrder ổn định.
// JSON được ép kiểu ở đây; validateContent trong test bắt lỗi dữ liệu.
const heroList = [tamquoc, thanma, luongson, giangho, datviet].flat() as unknown as HeroDef[];
const monsters = monsterList as unknown as HeroDef[];

export const heroes: Readonly<Record<string, HeroDef>> = Object.fromEntries(
  [...heroList, ...monsters].map(h => [h.id, h])
);
/** Tướng gacha (không có quái), theo phe rồi theo thứ tự trong file. Dùng cho màn Tướng, Lục, gacha. */
export const heroOrder: readonly string[] = heroList.map(h => h.id);
/** Quái và boss (monster: true), chỉ dùng cho ải, thủ thành, boss. */
export const monsterOrder: readonly string[] = monsters.map(h => h.id);
export const factions = factionMap as unknown as Readonly<Record<string, FactionDef>>;
export const formations = formationList as unknown as readonly FormationDef[];
export const bonds = bondList as unknown as readonly BondDef[];

/** Hợp Kích: luật chung và các cặp. */
const comboJson = comboData as unknown as { rules: ComboRules; combos: ComboDef[] };
export const comboRules: ComboRules = comboJson.rules;
export const comboList: readonly ComboDef[] = comboJson.combos;
/** Thưởng phe. */
export const synergy = synergyData as unknown as SynergyData;

export const content: Content = {
  heroes, factions, formations, bonds, progression, combos: { rules: comboRules, list: comboList },
  // Linh Thú (chỉ vào trận khi TeamInput.pet có).
  pets: petDefs, petGrowth,
  synergy
};

/** Các cặp Hợp Kích có tướng heroId (theo thứ tự dữ liệu). */
export function combosOf(heroId: string): readonly ComboDef[] {
  return comboList.filter(c => c.heroes.includes(heroId));
}

/** Đội hình mặc định của người chơi mới. */
export const DEFAULT_LINEUP: UnitInput[] = [
  { heroId: 'tru_bat_gioi', level: 1, cell: 0 },
  { heroId: 'lu_bo', level: 1, cell: 1 },
  { heroId: 'gia_cat_luong', level: 1, cell: 4 },
  { heroId: 'chu_du', level: 1, cell: 6 },
  { heroId: 'luu_bi', level: 1, cell: 8 }
];

export const ROLE_NAMES: Record<string, string> = {
  tank: 'Đỡ đòn', warrior: 'Chiến binh', assassin: 'Sát thủ', mage: 'Pháp sư',
  support: 'Hỗ trợ', healer: 'Hồi máu', control: 'Khống chế'
};

export const STAT_NAMES: Record<string, string> = {
  hp: 'Máu', atk: 'Công', def: 'Thủ', spd: 'Tốc', crit: 'Chí mạng', dodge: 'Né', rageGain: 'Hồi nộ'
};

/** Nên đứng hàng nào và vì sao, theo luật trận hỗn chiến. */
export function positionHint(def: HeroDef): string {
  if (def.role === 'assassin') return 'Đứng đâu cũng được. Đầu trận nhảy qua hàng trước, vào tướng đánh xa đứng sâu nhất của địch.';
  if (def.role === 'tank') return 'Hàng trước. Hút đòn: cận chiến địch ưu tiên đánh tướng đỡ đòn ở gần. Tuyệt kỹ hất văng địch.';
  if (isMelee(def)) return `Hàng trước. Đứng hàng sau thì giữ hậu tới ${HOLD_MAX} giây chặn địch lẻn vào, người phía trước ngã thì lên thay. Tuyệt kỹ hất văng địch.`;
  return 'Hàng sau. Đánh xa chỉ bắn địch trong tầm nên được hàng trước che; đứng trước thì cận chiến địch lao vào.';
}
