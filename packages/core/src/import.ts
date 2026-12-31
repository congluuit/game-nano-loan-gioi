// Chuyển save local lên server. Save máy từ trước khi có tài khoản được tải lên một
// lần; server (apps/api objects/import-local.ts) gọi checkImport rồi thay state của PlayerActor nếu hợp lệ.
// checkImport(raw, content, now) thuần, không bao giờ ném:
//   1. Mở gói zustand persist ({ state, version } hay { state: { state, lastSeenPower } }), migrate về bản hiện tại (nhận cả save
//      v1). Không ra object, hay ra save chưa qua ải nào, là 'Save không có tiến độ'.
//   2. Ải đã qua phải hợp với lực đội: lực 5 tướng mạnh nhất nhân import.powerSlack không dưới lực địch ở ải đó và ở ải thường
//      mạnh nhất từ ải 1 tới đó, không thì lùi tới ải gần nhất hợp (cờ cap:cleared). Mọi trần sau tính theo ải đã qua lúc này.
//   3. Kẹp theo bảng online/account.json khối import (importCap của @nxt/data, nội suy theo ải): tồn kho từng vật phẩm, số tướng,
//      cấp, sao, Siêu Việt, tướng ngoài bộ khởi điểm khi chưa mở Chiêu Mộ, Bảo Vật khi chưa mở; trang bị (chưa mở kho thì bỏ hết,
//      bậc vượt trần thì bỏ món, cường hóa, chỉ số chính và phụ vượt công thức, số món vượt kho); tầng tháp, bậc phó bản, ải Tinh
//      Anh và rương chương chưa tới; Linh Thú (chưa mở thì bỏ, sao và cấp theo bảng petStar, petLevel) và cấp Binh Khí (bảng weapon).
//   4. Bỏ phần không tin được: phiên trận và lượt đang mở (trận, Đấu trường, Giữ Cổng, Săn Boss, Đi Công Tác), quyền lợi trả
//      tiền và lượt mua gói (giữ tiến độ nhánh miễn phí của Pass), điểm VIP, điểm Đấu trường và kỷ lục Giữ Cổng, Săn Boss (bảng xếp
//      hạng), thư chưa nhận không rõ nguồn (thư hệ thống và giftcode thì đưa thưởng về đúng số liệu), bang, bạn bè (hộp Tim), lượt Mê
//      Cung (tướng thuê lưu chỉ số thô nên không kiểm được, bỏ cả lượt), điểm và đếm đang làm của sự kiện (giữ mốc đã nhận), đếm
//      thành tựu vượt bậc đã nhận và danh hiệu không khớp bậc đã nhận, đếm bảo hiểm và điểm Ước Nguyện của Chiêu Mộ; profile.createdAt
//      (hạt giống hàng Chợ Đen) đặt lại bằng lúc chuyển. Vật phẩm trang phục (skin cửa hàng, skin Pass, khung Nạp Tuần) về 0 vì mọi
//      nguồn đều trả tiền. Số lượng vật phẩm làm tròn xuống số nguyên.
//   5. migrate lần nữa để các nhánh tham chiếu (đội hình, Cộng Hưởng, trang bị đang mặc) khớp sau khi bỏ tướng, bỏ món.
// Cờ (state.account.importFlags, cũng trả trong flags) chỉ ghi khi có đổi thật: cap:<id vật phẩm> (kẹp tồn kho), cap:cleared,
// cap:heroes (bớt tướng), cap:hero_stats (cấp, sao, Siêu Việt, Bảo Vật), cap:equip (bỏ món, kẹp cường hóa hay chỉ số), cap:bag,
// cap:tower, cap:dungeons, cap:elite, cap:chests, cap:mail (thưởng thư đưa về số liệu), cap:pets (Linh Thú), cap:weapon (cấp Binh
// Khí); drop:vip_exp, drop:paid (có quyền lợi trả tiền), drop:cosmetic (có vật phẩm trang phục), drop:mail (thư chưa nhận không rõ
// nguồn). Phần bước 4 bỏ ở mọi save (phiên, lượt, điểm Đấu trường, kỷ lục, bang, bạn bè, Mê Cung, điểm sự kiện, đếm thành tựu,
// bảo hiểm Chiêu Mộ, createdAt) không ghi cờ. Save sạch thì flags rỗng.
// IMPORT_POLICY ghi cách xử từng nhánh gốc của PlayerState; test import.test.ts so với freshState để nhánh mới không bị quên.
import {
  eliteStage, EQUIP_RARITIES, importCap, onlineAccount, petData, petLevelCap, stageDef, stageNumber, STAGES_PER_CHAPTER, talentData,
  weaponData, weaponEligible
} from '@nxt/data';
import type { FeatureId, OnlineImportData, Reward } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import type { GameContent } from './ctx';
import { mainValue } from './equipment/generate';
import { FEATURE_KEYS } from './features';
import type { FeatureState } from './features';
import { heroInput, playerCodexBonus } from './heroInput';
import { freshState, migrate } from './migrate';
import type { EquipState, PlayerState, Slot } from './state';
import { unlockStage } from './unlocks';

export type ImportCheck =
  | { ok: true; state: PlayerState; flags: string[] }
  | { ok: false; error: string };

/**
 * Bảng trần import thêm (account.json khối import; kiểu OnlineImportData ở @nxt/data chưa khai báo nên mở rộng ở
 * đây): sao, cấp Linh Thú và cấp Binh Khí tối đa theo ải đã qua.
 */
export interface ImportCfg extends OnlineImportData {
  petStar: number[];
  petLevel: number[];
  weapon: number[];
}

/**
 * Cách checkImport xử từng nhánh gốc của PlayerState: trusted là giữ như save gửi (migrate đã lọc kiểu và miền), clamped là kẹp
 * hay dựng lại một phần theo ải đã qua, số liệu, dropped là bỏ (về như freshState, có khi giữ vài trường thống kê). Thêm nhánh mới
 * vào PlayerState thì phải ghi vào đây (test so với freshState).
 */
export type ImportTreatment = 'trusted' | 'clamped' | 'dropped';
export const IMPORT_POLICY: Readonly<Record<Exclude<keyof PlayerState, keyof FeatureState>, ImportTreatment>> = {
  v: 'trusted', // migrate đặt bản hiện tại
  profile: 'clamped', // createdAt (hạt giống hàng cửa hàng) đặt lại bằng lúc chuyển
  items: 'clamped', // capItems: trần theo ải, vip_exp và trang phục về 0, làm tròn xuống
  heroes: 'clamped', // capHeroes: số tướng, cấp, sao, Siêu Việt, Bảo Vật, Binh Khí, Thiên Phú
  equipment: 'clamped', // capEquipment
  equipBag: 'clamped', // số ô kẹp trong bag.base tới bag.max
  lineups: 'trusted', // migrate lần hai lọc tướng còn sở hữu
  savedTeams: 'trusted', // savedTeamsOf đọc kiểu an toàn, load_team kiểm tướng và ô lúc dùng
  resonance: 'trusted', // migrate lần hai lọc tướng còn sở hữu
  campaign: 'clamped', // plausibleCleared, capModes (Tinh Anh, rương chương)
  idle: 'trusted', // treo máy đã có trần giờ khi nhận
  tower: 'clamped', // capModes
  puzzle: 'trusted', // đếm theo ngày và thống kê
  dungeons: 'clamped', // capModes
  shops: 'trusted', // lượt đã mua trong kỳ (sửa thấp chỉ được mua lại trong kỳ, giá trả bằng vật phẩm đã kẹp)
  tickets: 'trusted', // ngày phát vé gần nhất
  arena: 'dropped', // về đầu, giữ thắng thua và lịch sử (thống kê)
  boss: 'clamped', // bỏ lượt đang mở và kỷ lục
  gate: 'clamped', // bỏ lượt đang mở và kỷ lục
  expeditions: 'clamped', // bỏ lượt đang đi
  gacha: 'clamped', // bỏ đếm bảo hiểm, điểm Ước Nguyện; giữ lịch sử, tổng lượt
  quests: 'clamped', // đếm thành tựu không quá bậc đã nhận, danh hiệu khớp bậc đã nhận
  login: 'trusted', // lịch đăng nhập (sửa thấp chỉ nhận lại quà mà tài khoản mới cũng nhận)
  mail: 'clamped', // fixMail
  story: 'trusted', // cảnh đã xem, hướng dẫn
  codex: 'trusted', // mốc Lục đã nhận (mốc tính theo tướng đã kẹp)
  heroReset: 'trusted', // lượt đặt lại miễn phí trong tuần
  entitlements: 'dropped', // quyền lợi trả tiền bỏ, giữ tiến độ nhánh miễn phí Pass
  events: 'clamped', // điểm, đếm Nhập Môn, kỷ lục Boss Sự Kiện về 0, giữ mốc đã nhận và lượt đã mua
  eventWeek: 'trusted', // tuần quy đổi xu tuần gần nhất
  daily: 'trusted', // ngày game và đếm trong ngày
  settings: 'trusted', // cài đặt
  battle: 'dropped', // phiên trận
  guild: 'dropped', // bang ở server
  friends: 'dropped', // bạn bè ở server, hộp Tim không rõ nguồn
  maze: 'dropped', // lượt Mê Cung (tướng thuê lưu chỉ số thô)
  pinpull: 'dropped', // Chuỗi ngày rút chốt tự ghi được (quà chuỗi)
  guildSkills: 'dropped', // Kỹ năng bang chỉ học được khi có bang ở server
  intimacy: 'dropped', // Điểm thân mật tự ghi được (thưởng bậc)
  endless: 'dropped', // tầng Ải Vô Tận tự ghi được (bảng mùa, treo máy)
  rookie: 'dropped', // Kết quả chờ chốt tự ghi được; tài khoản online còn nguyên một lần
  pets: 'clamped', // capPets
  skins: 'trusted', // chỉ ghi skin đang mặc, sở hữu suy từ vật phẩm (đã bỏ) hay Thức Tỉnh
  legal: 'trusted', // server giữ bản của mình khi nhận (import-local.ts)
  account: 'dropped' // ghi lại importedAt, importFlags
};

/**
 * Vật phẩm trang phục (loại cosmetic: skin cửa hàng và skin Pass của skins.json, khung_nap_tuan) chỉ có từ gói nạp, nhánh trả phí
 * của Pass hay mốc Tích Nạp, nên save máy không chứng minh được nguồn: luôn về 0 (cờ drop:cosmetic).
 */
const isCosmetic = (id: string, content: GameContent) => content.items[id]?.type === 'cosmetic';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Vật phẩm không tin được khi chuyển: luôn về 0. */
const DROP_ITEMS: readonly string[] = ['vip_exp'];
/** Mảnh theo bậc dùng chung (không phải mảnh riêng của một tướng). */
const SHARED_SHARDS: readonly string[] = ['manh_r', 'manh_sr', 'manh_ssr', 'manh_baovat'];

/**
 * Lấy phần save trong gói zustand persist của game ('nxt-save' ở localStorage): v2 trở đi là { state: { state, lastSeenPower, .. },
 * version }, v1 là { state: { gold, levels, .. }, version: 1 }. Save đã mở (có v hay trường v1) giữ nguyên.
 */
export function unwrapSave(raw: unknown): unknown {
  let data = raw;
  for (let i = 0; i < 2; i++) {
    if (!isObj(data) || 'v' in data || 'gold' in data || 'levels' in data || 'heroes' in data) break;
    if (!isObj(data['state'])) break;
    data = data['state'];
  }
  return data;
}

/** Save có tiến độ đáng chuyển (đã qua ít nhất một ải). Game dùng để quyết định có gửi không. */
export function hasImportProgress(state: PlayerState): boolean {
  return state.campaign.cleared > 0;
}

export function checkImport(raw: unknown, content: GameContent, now: number): ImportCheck {
  try {
    return check(raw, content, now, onlineAccount.import as ImportCfg);
  } catch (e) {
    return { ok: false, error: `Save không đọc được (${e instanceof Error ? e.message : String(e)})` };
  }
}

function check(raw: unknown, content: GameContent, now: number, cfg: ImportCfg): ImportCheck {
  const data = unwrapSave(raw);
  if (!isObj(data)) return { ok: false, error: 'Save không hợp lệ' };
  const s = migrate(data, now);
  if (!hasImportProgress(s)) return { ok: false, error: 'Save không có tiến độ' };
  const flags = new Set<string>();

  plausibleCleared(s, content, cfg, flags);
  const stage = s.campaign.cleared;
  const open = (f: FeatureId) => stage >= unlockStage(f, content);

  capHeroes(s, content, cfg, stage, open, flags);
  capEquipment(s, content, cfg, stage, open('equipment'), flags);
  capModes(s, content, cfg, stage, open, flags);
  capPets(s, cfg, stage, open('pet'), flags);
  dropUntrusted(s, content, now, flags);
  fixMail(s, content, flags);

  // Bỏ tướng, bỏ món xong thì chạy lại migrate cho đội hình, Cộng Hưởng, trang bị đang mặc, Tháp Phe khớp lại.
  const out = migrate(s, now);
  capItems(out, content, cfg, stage, flags);
  const list = [...flags].sort();
  out.account = { importedAt: now, importFlags: list };
  return { ok: true, state: out, flags: list };
}

// Ải đã qua

/** Lực đội của 5 tướng mạnh nhất (cùng cách tính lực đội như màn hình). */
function bestPower(s: PlayerState, content: GameContent): number {
  const codex = playerCodexBonus(s, content);
  const top = Object.keys(s.heroes)
    .map(id => ({ id, p: teamPower([heroInput(s, id, 4, content, codex)], content.sim) }))
    .sort((a, b) => b.p - a.p)
    .slice(0, content.campaign.teamSize);
  if (top.length === 0) return 0;
  // Ô trước (0 đến 2) và sau (3 đến 5) như đội mặc định; vị trí chỉ đổi lực rất ít.
  const units = top.map((t, i) => heroInput(s, t.id, i, content, codex));
  return teamPower(units, content.sim);
}

function plausibleCleared(s: PlayerState, content: GameContent, cfg: OnlineImportData, flags: Set<string>): void {
  const cleared = s.campaign.cleared;
  if (cleared <= 0) return;
  const limit = bestPower(s, content) * cfg.powerSlack;
  // Lực địch theo chương không tăng đều (pool chương 5, 9 yếu hơn chương trước) nên ngoài ải đang đứng, đội còn
  // phải không yếu hơn đội ải thường mạnh nhất từ ải 1 tới đó (bỏ ải boss vì máu boss làm lực chiến phình). prefix[n] là cực đại đó.
  const power = (n: number) => teamPower(stageDef(n).team.units, content.sim);
  const prefix = [0];
  for (let n = 1; n <= cleared; n++) prefix[n] = Math.max(prefix[n - 1]!, stageDef(n).boss ? 0 : power(n));
  let ok = cleared;
  while (ok > 0 && (prefix[ok]! > limit || power(ok) > limit)) ok--;
  if (ok < cleared) {
    s.campaign.cleared = ok;
    flags.add('cap:cleared');
  }
}

// Tướng

function capHeroes(
  s: PlayerState, content: GameContent, cfg: ImportCfg, stage: number, open: (f: FeatureId) => boolean, flags: Set<string>
): void {
  const prog = content.progression;
  const starter = new Set(content.economy.starter.heroes);
  let ids = Object.keys(s.heroes);
  // Chưa mở Chiêu Mộ thì chỉ có bộ khởi điểm (mảnh riêng đến từ Tinh Anh, mở sau Chiêu Mộ).
  if (!open('summon')) {
    const keep = ids.filter(id => starter.has(id));
    if (keep.length > 0 && keep.length < ids.length) {
      for (const id of ids) if (!starter.has(id)) delete s.heroes[id];
      flags.add('cap:heroes');
      ids = keep;
    }
  }
  const maxHeroes = Math.max(starter.size, importCap(cfg.heroes, stage, cfg));
  if (ids.length > maxHeroes) {
    // Giữ tướng đang trong đội (mọi chế độ) và Cộng Hưởng trước, rồi tướng cấp, sao cao hơn.
    const used = new Set<string>([
      ...(Object.values(s.lineups) as Slot[][]).flatMap(l => l.map(x => x.heroId)),
      ...Object.values(s.tower.factionLineups).flatMap(l => l.map(x => x.heroId)),
      ...s.resonance
    ]);
    const order = [...ids].sort((a, b) => {
      const ha = s.heroes[a]!, hb = s.heroes[b]!;
      return Number(used.has(b)) - Number(used.has(a)) || hb.level - ha.level || hb.star - ha.star || ids.indexOf(a) - ids.indexOf(b);
    });
    for (const id of order.slice(maxHeroes)) delete s.heroes[id];
    flags.add('cap:heroes');
  }

  const maxLevel = importCap(cfg.level, stage, cfg);
  const maxStar = importCap(cfg.star, stage, cfg);
  const maxTrans = importCap(cfg.transcend, stage, cfg);
  const artifactOpen = open('artifact');
  const weaponOpen = open(weaponData.feature);
  const maxWeapon = importCap(cfg.weapon, stage, cfg);
  for (const [id, h] of Object.entries(s.heroes)) {
    const rarity = content.sim.heroes[id]?.rarity ?? 'R';
    const star = Math.max(prog.starStart[rarity], Math.min(h.star, maxStar));
    const levelCap = prog.levelCapByStar[star] ?? prog.levelCapByStar[prog.levelCapByStar.length - 1]!;
    const level = Math.max(1, Math.min(h.level, maxLevel, levelCap));
    const transcend = star >= prog.transcend.star ? Math.min(h.transcend, maxTrans) : 0;
    const artifactLv = artifactOpen ? h.artifactLv : 0;
    if (star !== h.star || level !== h.level || transcend !== h.transcend || artifactLv !== h.artifactLv) {
      s.heroes[id] = { ...h, star, level, transcend, artifactLv };
      flags.add('cap:hero_stats');
    }
    // Binh Khí cần tính năng mở, bậc có món, đủ sao; Thiên Phú cần đủ cấp mở (sau khi kẹp cấp ở trên).
    const hh = s.heroes[id]!;
    const wRarity = hh.ascended ? 'UR' : rarity;
    const dropWeapon = hh.weapon !== undefined && (!weaponOpen || !weaponEligible(wRarity) || star < weaponData.unlockStar);
    const dropTalents = !!hh.talents?.length && level < talentData.unlockLevel;
    if (dropWeapon || dropTalents) {
      const next = { ...hh };
      if (dropWeapon) delete next.weapon;
      if (dropTalents) delete next.talents;
      s.heroes[id] = next;
      flags.add('cap:hero_stats');
    }
    // Cấp Binh Khí theo bảng weapon (nguyên, 0 tới maxLevel).
    const w = s.heroes[id]!.weapon;
    if (w !== undefined) {
      const lv = Math.max(0, Math.min(Math.floor(w), weaponData.maxLevel, maxWeapon));
      if (lv !== w) {
        s.heroes[id] = { ...s.heroes[id]!, weapon: lv };
        flags.add('cap:weapon');
      }
    }
  }
}

// Trang bị

function capEquipment(s: PlayerState, content: GameContent, cfg: OnlineImportData, stage: number, open: boolean, flags: Set<string>): void {
  const data = content.equipment;
  const ids = Object.keys(s.equipment);
  if (!open) {
    if (ids.length > 0) {
      s.equipment = {};
      flags.add('cap:equip');
    }
    return;
  }
  const maxTier = Math.max(1, importCap(cfg.equipTier, stage, cfg));
  const maxPlus = Math.min(data.enhance.maxPlus, importCap(cfg.equipPlus, stage, cfg));
  const slack = cfg.equipSlack;
  const kept: Record<string, EquipState> = {};
  for (const id of ids) {
    const eq = s.equipment[id]!;
    if (eq.tier > maxTier) { flags.add('cap:equip'); continue; }
    const def = data.defs[eq.def]!;
    const rDef = data.rarities.find(r => r.id === eq.rarity)!;
    let changed = false;
    const mainMax = mainValue(def.slot, eq.tier, eq.rarity, data);
    const main = eq.main.value > mainMax * slack ? { stat: eq.main.stat, value: mainMax } : eq.main;
    if (main !== eq.main) changed = true;
    const growth = Math.pow(data.subGrowth, eq.tier - 1);
    const seen = new Set<string>([eq.main.stat]);
    const subs = [];
    for (const b of eq.subs) {
      const range = data.subs[b.stat as keyof typeof data.subs];
      if (!range || seen.has(b.stat) || subs.length >= rDef.subs) { changed = true; continue; }
      seen.add(b.stat);
      const hi = range[1] * growth;
      if (b.value > hi * slack) { subs.push({ stat: b.stat, value: Math.round(hi * 10000) / 10000 }); changed = true; }
      else subs.push(b);
    }
    const plus = Math.min(eq.plus, maxPlus);
    if (plus !== eq.plus) changed = true;
    if (changed) flags.add('cap:equip');
    kept[id] = changed ? { ...eq, main, subs, plus } : eq;
  }
  const cap = Math.max(data.bag.base, Math.min(data.bag.max, s.equipBag.cap));
  if (cap !== s.equipBag.cap) flags.add('cap:bag');
  s.equipBag.cap = cap;
  const keptIds = Object.keys(kept);
  if (keptIds.length > cap) {
    // Bỏ món trong kho trước (món đang mặc giữ), món bậc, phẩm, cường hóa thấp trước.
    const rank = (e: EquipState) => e.tier * 1000 + EQUIP_RARITIES.indexOf(e.rarity) * 100 + e.plus;
    const order = keptIds.sort((a, b) => {
      const ea = kept[a]!, eb = kept[b]!;
      return Number(eb.owner !== null) - Number(ea.owner !== null) || rank(eb) - rank(ea);
    });
    for (const id of order.slice(cap)) delete kept[id];
    flags.add('cap:equip');
  }
  s.equipment = kept;
}

// Chế độ

function capModes(
  s: PlayerState, content: GameContent, cfg: OnlineImportData, stage: number, open: (f: FeatureId) => boolean, flags: Set<string>
): void {
  const maxFloor = importCap(cfg.tower, stage, cfg);
  const towerFloor = open(content.tower.feature) ? Math.min(s.tower.floor, maxFloor) : 0;
  if (towerFloor !== s.tower.floor) { s.tower.floor = towerFloor; flags.add('cap:tower'); }
  const factionOpen = open(content.factionTowers.feature);
  for (const [f, n] of Object.entries(s.tower.factionFloors)) {
    const v = factionOpen ? Math.min(n, maxFloor, content.factionTowers.floors) : 0;
    if (v !== n) { s.tower.factionFloors[f] = v; flags.add('cap:tower'); }
  }

  for (const [id, d] of Object.entries(s.dungeons)) {
    const def = content.dungeons.dungeons.find(x => x.id === id);
    let top = 0;
    if (def && open(def.feature)) while (top < d.topTier && top < def.tiers.length && def.tiers[top]!.stage <= stage) top++;
    if (top !== d.topTier) { s.dungeons[id] = { topTier: top }; flags.add('cap:dungeons'); }
  }

  const eliteOpen = open(content.elite.feature);
  for (const id of Object.keys(s.campaign.eliteStars)) {
    const full = eliteStage(id, content.elite);
    if (eliteOpen && full && stage >= stageNumber(full.chapter, STAGES_PER_CHAPTER)) continue;
    delete s.campaign.eliteStars[id];
    flags.add('cap:elite');
  }
  const chests = s.campaign.chestsClaimed.filter(n => n <= stage);
  if (chests.length !== s.campaign.chestsClaimed.length) { s.campaign.chestsClaimed = chests; flags.add('cap:chests'); }
}

// Linh Thú

/** Linh Thú: chưa mở tính năng thì bỏ cả nhánh; sao theo bảng petStar, cấp theo bảng petLevel và trần cấp của sao (pets.json). */
function capPets(s: PlayerState, cfg: ImportCfg, stage: number, open: boolean, flags: Set<string>): void {
  const p = s.pets;
  if (!p) return;
  if (!open) {
    if (Object.keys(p.owned).length > 0) flags.add('cap:pets');
    delete s.pets;
    return;
  }
  const maxStar = Math.max(1, Math.min(petData.maxStar, importCap(cfg.petStar, stage, cfg)));
  const maxLevel = Math.max(1, importCap(cfg.petLevel, stage, cfg));
  for (const [id, v] of Object.entries(p.owned)) {
    const star = Math.max(1, Math.min(Math.floor(v.star), maxStar));
    const level = Math.max(1, Math.min(Math.floor(v.level), maxLevel, petLevelCap(star)));
    if (star !== v.star || level !== v.level) {
      p.owned[id] = { level, star };
      flags.add('cap:pets');
    }
  }
}

// Phần không tin được

function dropUntrusted(s: PlayerState, content: GameContent, now: number, flags: Set<string>): void {
  // Phần dưới đây (trừ quyền lợi trả tiền) save nào cũng bỏ như nhau nên không ghi cờ: cờ chỉ để soát save đáng ngờ.
  const base = freshState(now);
  // Hạt giống hàng cửa hàng (Chợ Đen) băm từ createdAt: save tự chọn được hàng nên đặt lại bằng lúc chuyển.
  s.profile = { ...s.profile, createdAt: now };
  s.battle = base.battle;
  s.gate.run = null;
  s.boss.run = null;
  s.expeditions.runs = [];

  // Điểm Đấu trường và kỷ lục là số của bảng xếp hạng: server tự tính lại từ trận do server xác thực.
  const a = s.arena;
  s.arena = { ...base.arena, wins: a.wins, losses: a.losses, history: a.history };
  s.gate.bestScore = {};
  s.gate.bestWaves = {};
  s.boss.best = {};

  // Quyền lợi trả tiền: save máy chưa từng qua cổng thanh toán thật. Giữ tiến độ nhánh miễn phí của Pass Mùa.
  const e = s.entitlements;
  const paid = e.monthlyCardUntil > 0 || e.noAds || e.growthFund || e.fundClaimed.length > 0 || e.firstTopup !== 0 || e.firstTopupClaimed.length > 0
    || e.vipClaimed.length > 0 || e.paid > 0 || Object.keys(e.purchases).length > 0 || e.pass.premium || e.pass.paid.length > 0;
  if (paid) flags.add('drop:paid');
  s.entitlements = { ...base.entitlements, pass: { ...base.entitlements.pass, season: e.pass.season, exp: e.pass.exp, free: e.pass.free } };

  s.guild = base.guild;
  // Bạn bè ở server; hộp Tim, lượt mượn trong save không rõ nguồn.
  s.friends = base.friends;
  // Mê Cung: tướng thuê lưu UnitInput thô (chỉ số tự ghi được), lực gốc và số tầng Quét Nhanh cũng tự ghi: bỏ cả lượt, lệnh Mê
  // Cung đầu tiên mở lượt mới theo đội thật.
  delete s.maze;
  delete s.endless;
  // Rút chốt, kỹ năng bang, thân mật, banner tân thủ đều tự ghi được nên bỏ.
  delete s.pinpull;
  delete s.guildSkills;
  delete s.intimacy;
  delete s.rookie;
  for (const k of FEATURE_KEYS) delete s[k]; // Trở đi: mọi nhánh của features/ đều bỏ

  // Chiêu Mộ: đếm bảo hiểm và điểm Ước Nguyện quyết định lượt ra SSR, UR kế tiếp; giữ tổng lượt và lịch sử (thống kê).
  s.gacha = { ...s.gacha, pity: {}, wishPulls: 0, wish: 0 };

  // Sự kiện: điểm, đếm bước Nhập Môn đang làm, kỷ lục Boss Sự Kiện về 0; giữ mốc đã nhận, ô đăng nhập, lượt đã mua để không nhận lại.
  for (const [id, e] of Object.entries(s.events)) {
    const next = { ...e, points: 0 };
    if (e.chain) next.chain = { step: e.chain.step, n: 0 };
    if (e.boss) { const { hit: _hit, ...boss } = e.boss; next.boss = { ...boss, best: 0 }; }
    delete next.game; // Lượt chơi, mảnh tranh đều tự ghi được
    s.events[id] = next;
  }

  // Thành tựu đếm sự kiện: đếm không dựng lại được từ state, nên không quá mốc của bậc đã nhận (không nhận thêm bậc nào nhờ đếm
  // tự ghi); chuỗi đọc thẳng state (metric) không lưu đếm. Danh hiệu chỉ giữ bậc có danh hiệu đã nhận.
  const q = s.quests;
  const achievements: Record<string, number> = {};
  const titles = new Set<string>();
  for (const def of content.quests.achievements) {
    const claimed = Math.min(q.achClaimed[def.id] ?? 0, def.tiers.length);
    for (let t = 0; t < claimed; t++) if (def.tiers[t]!.title) titles.add(`${def.id}:${t}`);
    if (def.metric) continue;
    const n = q.achievements[def.id];
    if (n === undefined) continue;
    achievements[def.id] = Math.min(n, claimed > 0 ? def.tiers[claimed - 1]!.target : 0);
  }
  s.quests = { ...q, achievements, titles: q.titles.filter(t => titles.has(t)) };
}

/**
 * Thư chưa nhận có thưởng: thư hệ thống và giftcode đưa thưởng về đúng số liệu (cap:mail nếu khác), thư nguồn khác (thưởng mùa
 * Đấu trường, thư dev, bồi thường) bỏ (drop:mail) vì không dựng lại được.
 */
function fixMail(s: PlayerState, content: GameContent, flags: Set<string>): void {
  const sys = new Map(content.mail.system.map(d => [d.id, d.reward] as const));
  const codes = new Map(content.codes.codes.map(d => [d.id, d.reward] as const));
  const same = (a: Reward, b: Reward) => JSON.stringify(a) === JSON.stringify(b);
  const inbox = [];
  for (const m of s.mail.inbox) {
    if (m.claimed || m.reward.length === 0) { inbox.push(m); continue; }
    const real = sys.get(m.source) ?? codes.get(m.source);
    if (!real) { flags.add('drop:mail'); continue; }
    if (!same(real, m.reward)) flags.add('cap:mail');
    inbox.push(same(real, m.reward) ? m : { ...m, reward: real.map(r => ({ ...r })) });
  }
  s.mail.inbox = inbox;
}

// Vật phẩm

function itemCap(id: string, stage: number, cfg: OnlineImportData): number {
  if (DROP_ITEMS.includes(id)) return 0;
  const own = id.startsWith('manh_') && !SHARED_SHARDS.includes(id);
  const table = cfg.items[id] ?? (own ? cfg.heroShard : cfg.itemDefault);
  return Math.max(cfg.floors[id] ?? cfg.itemFloor, importCap(table, stage, cfg));
}

function capItems(s: PlayerState, content: GameContent, cfg: OnlineImportData, stage: number, flags: Set<string>): void {
  for (const [id, n] of Object.entries(s.items)) {
    if (!(id in content.items)) { delete s.items[id]; continue; }
    if (isCosmetic(id, content)) {
      if (n > 0) flags.add('drop:cosmetic');
      delete s.items[id];
      continue;
    }
    const cap = itemCap(id, stage, cfg);
    const v = Math.min(Math.floor(n), cap);
    if (v === n) continue;
    s.items[id] = v;
    flags.add(DROP_ITEMS.includes(id) && n > cap ? `drop:${id}` : `cap:${id}`);
  }
}
