// Chuyển save local: checkImport nhận save bot chơi thật mà không kẹp gì, kẹp vàng sửa tay có cờ,
// nhận save v1 và gói zustand persist, từ chối rác mà không ném, bỏ phần không tin được, lùi ải khi lực đội không đủ.
// thêm save giả sửa Linh Thú, trang phục, Mê Cung, sự kiện, thành tựu, Binh Khí, createdAt, số lẻ, và bảng IMPORT_POLICY
// phủ đủ nhánh gốc của PlayerState.
import { describe, expect, it } from 'vitest';
import { importCap, onlineAccount, petData, petLevelCap, weaponData, weaponEligible } from '@nxt/data';
import { checkImport, defaultContent, FEATURE_KEYS, freshState } from '../src';
import type { PlayerState } from '../src';
import { IMPORT_POLICY } from '../src/import';
import type { ImportCfg } from '../src/import';
import { unlockStage } from '../src/unlocks';
import { simulateDays } from './bot/bot';

const NOW = Date.UTC(2026, 11, 10, 3);
const content = defaultContent();
const cfg = onlineAccount.import as ImportCfg;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Save bot đã chơi (state thật qua apply). Chạy một lần mỗi hồ sơ và số ngày, test lấy bản sao. */
const cache = new Map<string, PlayerState>();
function botSave(profile: 'f2p' | 'mid', days: number): PlayerState {
  const k = `${profile}:${days}`;
  if (!cache.has(k)) cache.set(k, simulateDays({ profile, days, seed: 11 }).state);
  return clone(cache.get(k)!);
}

function ok(raw: unknown) {
  const r = checkImport(raw, content, NOW);
  if (!r.ok) throw new Error(`checkImport từ chối: ${r.error}`);
  return r;
}

describe('importCap', () => {
  it('nội suy theo ải, ngoài khoảng lấy mốc đầu hoặc cuối', () => {
    const t = cfg.stages.map((_, i) => i * 10);
    expect(importCap(t, 0)).toBe(0);
    expect(importCap(t, -5)).toBe(0);
    expect(importCap(t, cfg.stages[1]!)).toBe(10);
    expect(importCap(t, cfg.stages[1]! / 2)).toBe(5);
    expect(importCap(t, 10_000)).toBe(t[t.length - 1]);
  });

  it('mọi bảng dài bằng stages và không giảm theo ải', () => {
    const tables: Record<string, number[]> = {
      ...cfg.items, itemDefault: cfg.itemDefault, heroShard: cfg.heroShard, heroes: cfg.heroes, level: cfg.level, star: cfg.star,
      transcend: cfg.transcend, equipTier: cfg.equipTier, equipPlus: cfg.equipPlus, tower: cfg.tower, petStar: cfg.petStar,
      petLevel: cfg.petLevel, weapon: cfg.weapon
    };
    for (const [k, t] of Object.entries(tables)) {
      expect(t.length, k).toBe(cfg.stages.length);
      for (let i = 1; i < t.length; i++) expect(t[i]!, `${k}[${i}]`).toBeGreaterThanOrEqual(t[i - 1]!);
    }
    for (const id of Object.keys(cfg.items)) expect(content.items[id], id).toBeDefined();
  });
});

describe('checkImport: save sạch', () => {
  it('bot không nạp 3 ngày: không kẹp gì, giữ tiến độ', () => {
    const save = botSave('f2p', 3);
    const r = ok(save);
    expect(r.flags).toEqual([]);
    expect(r.state.account).toEqual({ importedAt: NOW, importFlags: [] });
    expect(r.state.campaign.cleared).toBe(save.campaign.cleared);
    expect(Object.keys(r.state.heroes).sort()).toEqual(Object.keys(save.heroes).sort());
    expect(r.state.items['vang']).toBe(save.items['vang']);
    expect(r.state.items['kimcuong']).toBe(save.items['kimcuong']);
    expect(Object.keys(r.state.equipment).length).toBe(Object.keys(save.equipment).length);
    expect(r.state.tower.floor).toBe(save.tower.floor);
  }, 60_000);

  it('bot nạp vừa 7 ngày: chỉ bỏ quyền lợi trả tiền và điểm VIP, không kẹp tiến độ', () => {
    const save = botSave('mid', 7);
    expect(save.entitlements.monthlyCardUntil).toBeGreaterThan(0);
    const r = ok(save);
    expect(r.flags.filter(f => f.startsWith('cap:'))).toEqual([]);
    expect(r.flags).toContain('drop:paid');
    expect(r.state.items['vip_exp'] ?? 0).toBe(0);
    expect(r.state.entitlements.monthlyCardUntil).toBe(0);
    expect(r.state.entitlements.purchases).toEqual({});
    expect(r.state.entitlements.pass.premium).toBe(false);
    // Nhánh miễn phí của Pass giữ tiến độ.
    expect(r.state.entitlements.pass.exp).toBe(save.entitlements.pass.exp);
    expect(r.state.campaign.cleared).toBe(save.campaign.cleared);
  }, 60_000);

  it('kết quả đã kiểm chạy lại không đổi gì thêm', () => {
    const r = ok(botSave('f2p', 3));
    const again = ok(r.state);
    expect(again.flags).toEqual([]);
    expect({ ...again.state, account: null }).toEqual({ ...r.state, account: null });
  }, 60_000);
});

describe('checkImport: save bị sửa', () => {
  it('vàng 9.999.999 ở ải ngày 1 bị kẹp về trần, có cờ cap:vang', () => {
    const save = botSave('f2p', 1);
    save.items['vang'] = 9_999_999;
    save.items['kimcuong'] = 9_999_999;
    const r = ok(save);
    const stage = r.state.campaign.cleared;
    expect(stage).toBe(save.campaign.cleared);
    const cap = importCap(cfg.items['vang']!, stage);
    expect(cap).toBeLessThan(9_999_999);
    expect(r.state.items['vang']).toBe(cap);
    expect(r.flags).toContain('cap:vang');
    expect(r.flags).toContain('cap:kimcuong');
    expect(r.state.account.importFlags).toEqual(r.flags);
  }, 60_000);

  it('ải 300 với đội yếu bị lùi về ải đội đánh nổi', () => {
    const save = botSave('f2p', 1);
    const real = save.campaign.cleared;
    save.campaign.cleared = 300;
    const r = ok(save);
    expect(r.flags).toContain('cap:cleared');
    expect(r.state.campaign.cleared).toBeLessThan(150);
    expect(r.state.campaign.cleared).toBeGreaterThanOrEqual(Math.floor(real / 2));
  }, 60_000);

  it('cấp, sao, Siêu Việt, Bảo Vật vượt trần bị hạ; tướng thừa bị bớt', () => {
    const save = botSave('f2p', 1);
    const id = save.lineups.campaign[0]!.heroId;
    save.heroes[id] = { ...save.heroes[id]!, level: 999, star: 10, transcend: 5, artifactLv: 9 };
    for (const h of content.heroOrder) save.heroes[h] ??= { level: 1, star: 1, awakened: false, transcend: 0, equip: [null, null, null, null, null], artifactLv: 0 };
    const r = ok(save);
    const stage = r.state.campaign.cleared;
    const h = r.state.heroes[id]!;
    expect(h.star).toBeLessThanOrEqual(importCap(cfg.star, stage));
    expect(h.level).toBeLessThanOrEqual(importCap(cfg.level, stage));
    expect(h.transcend).toBe(0);
    expect(h.artifactLv).toBe(0);
    expect(r.flags).toEqual(expect.arrayContaining(['cap:hero_stats', 'cap:heroes']));
    expect(Object.keys(r.state.heroes).length).toBeLessThanOrEqual(importCap(cfg.heroes, stage));
    // Tướng trong đội chiến dịch luôn được giữ.
    for (const x of save.lineups.campaign) expect(r.state.heroes[x.heroId]).toBeDefined();
  }, 60_000);

  it('trang bị: bậc vượt trần bị bỏ, chỉ số và cường hóa vượt công thức bị đưa về', () => {
    const save = botSave('f2p', 1);
    const [a, b] = Object.keys(save.equipment);
    expect(a && b).toBeTruthy();
    save.equipment[a!] = { ...save.equipment[a!]!, tier: 8 };
    save.equipment[b!] = { ...save.equipment[b!]!, plus: 15, main: { ...save.equipment[b!]!.main, value: 9999 } };
    const r = ok(save);
    expect(r.state.equipment[a!]).toBeUndefined();
    const eb = r.state.equipment[b!]!;
    expect(eb.main.value).toBeLessThan(9999);
    expect(eb.plus).toBeLessThanOrEqual(importCap(cfg.equipPlus, r.state.campaign.cleared));
    expect(r.flags).toContain('cap:equip');
    // Tướng từng mặc món bị bỏ không còn trỏ vào món đó.
    for (const h of Object.values(r.state.heroes)) expect(h.equip).not.toContain(a);
  }, 60_000);

  it('thư chưa nhận: thư hệ thống về đúng thưởng số liệu, thư không rõ nguồn bị bỏ', () => {
    const save = botSave('f2p', 1);
    const sys = content.mail.system[0]!;
    const mk = (id: string, source: string) => ({ id, source, title: 't', body: 'b', reward: [{ item: 'kimcuong', qty: 999_999 }], at: NOW - 1000, expiresAt: NOW + 86_400_000, claimed: false });
    save.mail.inbox.push(mk('m900', sys.id), mk('m901', 'tu_che'));
    const r = ok(save);
    const kept = r.state.mail.inbox.find(m => m.id === 'm900');
    expect(kept?.reward).toEqual(sys.reward);
    expect(r.state.mail.inbox.find(m => m.id === 'm901')).toBeUndefined();
    expect(r.flags).toEqual(expect.arrayContaining(['cap:mail', 'drop:mail']));
  }, 60_000);

  it('bỏ phiên trận, lượt đang mở, điểm Đấu trường, bang mà không ghi cờ', () => {
    const save = botSave('f2p', 1);
    save.battle = { session: { id: 'b9', spec: { mode: 'campaign', stage: 1 }, seed: 1, at: NOW, expiresAt: NOW + 1 }, seq: 9, rejects: 0 };
    save.arena = { ...save.arena, season: 3, points: 99_999, best: 99_999 };
    save.guild = { ...save.guild, id: 'g1', name: 'Bang', role: 'leader' };
    save.gate.bestScore = { de: 123_456 };
    const r = ok(save);
    expect(r.state.battle.session).toBeNull();
    expect(r.state.arena.points).toBe(0);
    expect(r.state.arena.season).toBe(0);
    expect(r.state.guild.id).toBe('');
    expect(r.state.gate.bestScore).toEqual({});
    expect(r.flags).toEqual([]);
  }, 60_000);
});

describe('checkImport: save giả sửa nhánh mới', () => {
  it('Linh Thú: sao, cấp vượt bảng petStar, petLevel bị hạ, có cờ cap:pets', () => {
    const save = botSave('f2p', 3);
    const stage = save.campaign.cleared;
    expect(stage).toBeGreaterThanOrEqual(unlockStage('pet', content));
    const id = Object.keys(save.pets!.owned)[0]!;
    save.pets!.owned[id] = { level: 999, star: 99 };
    const r = ok(save);
    expect(r.state.campaign.cleared).toBe(stage);
    const p = r.state.pets!.owned[id]!;
    const star = Math.min(5, importCap(cfg.petStar, stage));
    expect(p.star).toBe(star);
    expect(p.level).toBe(Math.min(importCap(cfg.petLevel, stage), petLevelCap(star)));
    expect(r.flags).toContain('cap:pets');
  }, 60_000);

  it('Linh Thú khi chưa mở tính năng bị bỏ cả nhánh', () => {
    const save = botSave('f2p', 1);
    save.campaign.cleared = unlockStage('pet', content) - 10;
    save.pets = { owned: { [petData.order[0]!]: { level: 50, star: 3 } }, active: null };
    const r = ok(save);
    expect(r.state.pets).toBeUndefined();
    expect(r.flags).toContain('cap:pets');
  }, 60_000);

  it('vật phẩm trang phục (skin cửa hàng, skin Pass, khung Nạp Tuần) về 0, có cờ drop:cosmetic', () => {
    const save = botSave('f2p', 1);
    const cosmetic = Object.keys(content.items).filter(id => content.items[id]!.type === 'cosmetic');
    expect(cosmetic).toEqual(expect.arrayContaining(['skin_lu_bo_chu_re', 'skin_na_tra_ruoc_den', 'khung_nap_tuan']));
    for (const id of cosmetic) save.items[id] = 1;
    const r = ok(save);
    for (const id of cosmetic) expect(r.state.items[id], id).toBeUndefined();
    expect(r.flags).toContain('drop:cosmetic');
  }, 60_000);

  it('Mê Cung: lượt có tướng thuê chỉ số tự ghi bị bỏ cả lượt', () => {
    const save = botSave('f2p', 3);
    const hero = Object.keys(save.heroes)[0]!;
    save.maze = {
      week: '2026-12-07', seed: 1, power: 1e12, floor: 3, at: '', visited: [], team: { [hero]: { hp: 1, rage: 100 } }, relics: [],
      mercs: [{ heroId: hero, unit: { heroId: hero, cell: 0, level: 1, star: 1, bonus: [{ stat: 'atk', value: 1e9 }] } as never }],
      offer: null, cleared: 9, best: 99, swept: false
    };
    const r = ok(save);
    expect(r.state.maze).toBeUndefined();
  }, 60_000);

  it('sự kiện: điểm, đếm Nhập Môn, kỷ lục boss về 0, giữ mốc đã nhận và bước đã xong', () => {
    const save = botSave('f2p', 3);
    const id = Object.keys(save.events)[0]!;
    expect(id).toBeTruthy();
    save.events[id] = {
      ...save.events[id]!, points: 999_999, claimed: [0], chain: { step: 2, n: 999 },
      boss: { day: '2026-12-09', fights: 1, best: 100, claimed: [1] }
    };
    const r = ok(save);
    const e = r.state.events[id]!;
    expect(e).toBeDefined();
    expect(e.points).toBe(0);
    expect(e.chain).toEqual({ step: 2, n: 0 });
    expect(e.boss?.best).toBe(0);
    expect(e.claimed).toEqual([0]);
    expect(e.boss?.claimed).toEqual([1]);
    for (const p of Object.values(r.state.events)) expect(p.points).toBe(0);
  }, 60_000);

  it('thành tựu: đếm sự kiện không quá mốc bậc đã nhận, danh hiệu giả bị bỏ', () => {
    const save = botSave('f2p', 1);
    const defs = content.quests.achievements.filter(a => !a.metric);
    const [a, b] = defs;
    expect(a && b).toBeTruthy();
    save.quests.achievements[a!.id] = 1e9;
    save.quests.achClaimed[a!.id] = 1;
    save.quests.achievements[b!.id] = 1e9;
    delete save.quests.achClaimed[b!.id];
    save.quests.titles = [...save.quests.titles, `${a!.id}:9`, 'gia:0'];
    const r = ok(save);
    expect(r.state.quests.achievements[a!.id]).toBe(a!.tiers[0]!.target);
    expect(r.state.quests.achievements[b!.id]).toBe(0);
    expect(r.state.quests.titles).not.toContain(`${a!.id}:9`);
    expect(r.state.quests.titles).not.toContain('gia:0');
    // Chạy lại không đổi thêm (đếm đã kẹp vẫn hợp lệ).
    expect(ok(r.state).state.quests).toEqual(r.state.quests);
  }, 60_000);

  it('Binh Khí: cấp vượt bảng weapon bị hạ, có cờ cap:weapon', () => {
    const save = botSave('mid', 7);
    const stage = save.campaign.cleared;
    expect(stage).toBeGreaterThanOrEqual(unlockStage(weaponData.feature, content));
    let id = Object.keys(save.heroes).find(h => weaponEligible(content.sim.heroes[h]?.rarity ?? 'R') && save.heroes[h]!.star >= weaponData.unlockStar);
    if (!id) {
      id = content.heroOrder.find(h => content.sim.heroes[h]?.rarity === 'SSR' && !save.heroes[h])!;
      save.heroes[id] = { level: 1, star: weaponData.unlockStar, awakened: false, transcend: 0, equip: [null, null, null, null, null], artifactLv: 0 };
    }
    save.heroes[id] = { ...save.heroes[id]!, weapon: 999 };
    const r = ok(save);
    const cap = importCap(cfg.weapon, r.state.campaign.cleared);
    expect(cap).toBeLessThan(weaponData.maxLevel);
    expect(r.state.heroes[id]?.weapon).toBe(cap);
    expect(r.flags).toContain('cap:weapon');
  }, 60_000);

  it('createdAt (hạt giống Chợ Đen) đặt lại bằng lúc chuyển; Chiêu Mộ bỏ đếm bảo hiểm, điểm Ước Nguyện; bạn bè về rỗng', () => {
    const save = botSave('f2p', 1);
    save.profile.createdAt = 12345;
    save.gacha = { ...save.gacha, pity: { thien_thu: { ssr: 89, sr: 9, lost: true } }, wish: 999, wishPulls: 9 };
    save.friends = { helpers: [], day: '2026-12-10', sent: [], claimed: 0, inbox: [{ from: 'p9', name: 'x', at: NOW - 1, kind: 'gift' }], borrowed: 0, borrowIn: 0, seen: [] };
    const r = ok(save);
    expect(r.state.profile.createdAt).toBe(NOW);
    expect(r.state.gacha.pity).toEqual({});
    expect(r.state.gacha.wish).toBe(0);
    expect(r.state.gacha.wishPulls).toBe(0);
    expect(r.state.gacha.pulls).toEqual(save.gacha.pulls);
    expect(r.state.friends?.inbox).toEqual([]);
  }, 60_000);

  it('số lượng vật phẩm lẻ làm tròn xuống số nguyên', () => {
    const save = botSave('f2p', 1);
    save.items['vang'] = 1234.7;
    save.items['kimcuong'] = 10.5;
    const r = ok(save);
    expect(r.state.items['vang']).toBe(1234);
    expect(r.state.items['kimcuong']).toBe(10);
    for (const [id, n] of Object.entries(r.state.items)) expect(Number.isInteger(n), id).toBe(true);
  }, 60_000);
});

describe('IMPORT_POLICY', () => {
  it('mọi nhánh gốc của PlayerState (freshState và save bot đủ nhánh) có ghi cách xử khi chuyển save', () => {
    const keys = new Set([...Object.keys(freshState(NOW)), ...Object.keys(botSave('mid', 7))]);
    const known = new Set(['trusted', 'clamped', 'dropped']);
    for (const k of keys) {
      if ((FEATURE_KEYS as string[]).includes(k)) continue; // luôn bỏ, xem features/index.ts
      expect(IMPORT_POLICY, `nhánh ${k} chưa ghi trong IMPORT_POLICY của import.ts`).toHaveProperty(k);
      expect(known.has(IMPORT_POLICY[k as keyof typeof IMPORT_POLICY]), k).toBe(true);
    }
  }, 60_000);
});

describe('checkImport: định dạng save', () => {
  it('nhận gói zustand persist của game như save đã mở', () => {
    const save = botSave('f2p', 1);
    const plain = ok(save);
    const wrapped = ok({ state: { state: save, lastSeenPower: 1, powerMarks: [] }, version: 17 });
    expect(wrapped.flags).toEqual(plain.flags);
    expect(wrapped.state).toEqual(plain.state);
  }, 60_000);

  it('nhận save v1 cũ (cả gói persist version 1)', () => {
    const v1 = { gold: 4000, levels: { gia_cat_luong: 6, tao_thao: 5 }, lineup: [{ heroId: 'gia_cat_luong', cell: 0 }], cleared: 12, lastIdleAt: NOW - 3_600_000, speed: 2, auto: true };
    for (const raw of [v1, { state: v1, version: 1 }]) {
      const r = ok(raw);
      expect(r.state.v).toBe(freshState(NOW).v);
      expect(r.state.campaign.cleared).toBeGreaterThan(0);
      expect(r.state.items['vang']).toBe(4000);
      expect(r.state.heroes['gia_cat_luong']?.level).toBe(6);
      expect(r.state.account.importedAt).toBe(NOW);
    }
  });

  it('rác và save trống bị từ chối, không bao giờ ném', () => {
    const bad = Object.defineProperty({}, 'v', { enumerable: true, get() { throw new Error('nổ'); } });
    const junk: unknown[] = [null, undefined, 'abc', 42, [], [1, 2], {}, { foo: 1 }, { v: 'x' }, { state: 'x', version: 3 }, bad,
      freshState(NOW), { v: 17, campaign: { cleared: 'nhiều' }, items: { vang: 'NaN' } }];
    for (const [i, raw] of junk.entries()) {
      const r = checkImport(raw, content, NOW);
      expect(r.ok, `rác số ${i}`).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
    }
  });
});
