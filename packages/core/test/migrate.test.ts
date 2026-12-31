import { describe, expect, it } from 'vitest';
import { arenaData, arenaSeason, dungeonData, economy, equipment, MAX_STAGE, shopData, STAGES_PER_CHAPTER } from '@nxt/data';
import { MAX_ON_FIELD } from '@nxt/sim';
import { freshState, migrate, newerSave, STATE_VERSION } from '../src';
import { freshHero, LEGACY_STARTER, remapClearedV5 } from '../src/migrate';
import { dayKey } from '../src/reducers/daily';
import { legacyRoster } from './helpers';

const NOW = 1_700_000_000_000;
const json = (x: unknown) => JSON.stringify(x);
/** Bộ tướng khởi điểm, cũng là 12 tướng mà save v1 sở hữu (thêm tướng mới không vào save). */
const STARTER = LEGACY_STARTER;

// Save v1 đúng hình `partialize` của apps/game/src/app/store.ts cũ (zustand persist, name 'nxt-save', version 1).
const v1State = {
  gold: 1234,
  levels: Object.fromEntries(STARTER.map((id, i) => [id, 1 + (i % 3)])),
  lineup: [
    { heroId: 'tru_bat_gioi', cell: 0 },
    { heroId: 'lu_bo', cell: 2 },
    { heroId: 'gia_cat_luong', cell: 4 },
    { heroId: 'luu_bi', cell: 7 }
  ],
  cleared: 12,
  lastIdleAt: NOW - 60_000,
  speed: 3 as const,
  auto: false
};
const v1Wrapped = { state: v1State, version: 1 };

function expectV1Kept(s: ReturnType<typeof migrate>) {
  expect(s.v).toBe(STATE_VERSION);
  expect(s.items['vang']).toBe(1234);
  for (const id of STARTER) expect(s.heroes[id]!.level).toBe(v1State.levels[id]);
  expect(s.lineups.campaign).toEqual(v1State.lineup);
  // Thang cũ 5 x 10: ải 2-2 (12) thành ải 2-6 của thang 10 x 30.
  expect(s.campaign.cleared).toBe(36);
  expect(s.idle.lastClaimAt).toBe(NOW - 60_000);
  expect(s.settings.speed).toBe(3);
  expect(s.settings.auto).toBe(false);
  expect(s.profile.createdAt).toBe(NOW);
}

describe('migrate v1 -> v2', () => {
  it('gói bọc { state, version: 1 } của zustand persist giữ đủ vàng, cấp, đội hình, ải, tốc độ, auto', () => {
    expectV1Kept(migrate(v1Wrapped, NOW));
  });

  it('phần state trần cũng nạp được', () => {
    expectV1Kept(migrate(v1State, NOW));
  });

  it('các nhánh v2 không có trong v1 được điền từ freshState', () => {
    const s = migrate(v1Wrapped, NOW);
    const fresh = freshState(NOW);
    expect(s.items['kimcuong']).toBe(fresh.items['kimcuong']);
    expect(s.heroes['lu_bo']!.star).toBe(freshHero('lu_bo').star);
    expect(s.heroes['lu_bo']!.equip).toEqual(freshHero('lu_bo').equip);
    expect(s.lineups.defense).toEqual([]);
    expect(s.story).toEqual(fresh.story);
    expect(s.daily).toEqual(fresh.daily);
    expect(s.settings.music).toBe(fresh.settings.music);
    expect(s.settings.quality).toBe(fresh.settings.quality);
    expect(Object.keys(s).sort()).toEqual(Object.keys(fresh).sort());
  });

  it('tướng lạ, cấp hỏng, ô lỗi, trùng ô, trùng tướng và quá số tướng đều bị lọc', () => {
    const s = migrate({
      gold: 10,
      levels: { lu_bo: 5, tuong_khong_ton_tai: 9, chu_du: 'abc', luu_bi: 0, gia_cat_luong: 2.7 },
      lineup: [
        { heroId: 'lu_bo', cell: 0 },
        { heroId: 'tuong_khong_ton_tai', cell: 1 },
        { heroId: 'chu_du', cell: 9 },
        { heroId: 'chu_du', cell: -1 },
        { heroId: 'chu_du', cell: 1.5 },
        { heroId: 'luu_bi', cell: 0 },
        { heroId: 'lu_bo', cell: 3 },
        { heroId: 'chu_du', cell: 2 },
        { heroId: 'gia_cat_luong', cell: 3 },
        { heroId: 'tru_bat_gioi', cell: 4 },
        { heroId: 'duong_tang', cell: 5 },
        { heroId: 'tao_thao', cell: 6 },
        'rac',
        null
      ],
      cleared: 3,
      lastIdleAt: NOW - 1,
      speed: 2,
      auto: true
    }, NOW);
    expect(s.heroes['lu_bo']!.level).toBe(5);
    expect(s.heroes['tuong_khong_ton_tai']).toBeUndefined();
    expect(s.heroes['chu_du']!.level).toBe(1);
    expect(s.heroes['luu_bi']!.level).toBe(1);
    expect(s.heroes['gia_cat_luong']!.level).toBe(2);
    expect(s.lineups.campaign.length).toBe(MAX_ON_FIELD);
    expect(s.lineups.campaign).toEqual([
      { heroId: 'lu_bo', cell: 0 },
      { heroId: 'chu_du', cell: 2 },
      { heroId: 'gia_cat_luong', cell: 3 },
      { heroId: 'tru_bat_gioi', cell: 4 },
      { heroId: 'duong_tang', cell: 5 }
    ]);
  });

  it('trường thiếu hoặc sai kiểu lấy mặc định; vàng âm về 0 và làm tròn; lastIdleAt tương lai kéo về now', () => {
    const fresh = freshState(NOW);
    const a = migrate({ gold: -5.6, lineup: [], lastIdleAt: NOW + 99_999, speed: 7, auto: 'yes', cleared: -4 }, NOW);
    expect(a.items['vang']).toBe(0);
    expect(a.lineups.campaign).toEqual(fresh.lineups.campaign);
    expect(a.idle.lastClaimAt).toBe(NOW);
    expect(a.settings.speed).toBe(fresh.settings.speed);
    expect(a.settings.auto).toBe(fresh.settings.auto);
    expect(a.campaign.cleared).toBe(0);
    for (const id of STARTER) expect(a.heroes[id]!.level).toBe(1);

    const b = migrate({ gold: 99.5, levels: null, lineup: 'x', lastIdleAt: 'hôm qua' }, NOW);
    expect(b.items['vang']).toBe(100);
    expect(b.idle.lastClaimAt).toBe(NOW);
    expect(b.lineups.campaign).toEqual(fresh.lineups.campaign);

    const c = migrate({ gold: Number.NaN, levels: {} }, NOW);
    expect(c.items['vang']).toBe(fresh.items['vang']);
  });
});

describe('migrate v2', () => {
  it('nhánh thiếu được điền từ freshState, chỉ giữ tướng có trong save (sở hữu), tướng không còn bị bỏ', () => {
    const s = migrate({ v: 2, items: { vang: 10 }, heroes: { lu_bo: { level: 7 }, tuong_cu_da_xoa: { level: 3 } } }, NOW);
    const fresh = freshState(NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.items['vang']).toBe(10);
    expect(s.heroes['lu_bo']!.level).toBe(7);
    expect(s.heroes['lu_bo']!.star).toBe(freshHero('lu_bo').star);
    expect(s.heroes['tuong_cu_da_xoa']).toBeUndefined();
    // Từ: tướng mới trong heroes.json không tự vào save, sở hữu là có khóa trong heroes.
    expect(Object.keys(s.heroes)).toEqual(['lu_bo']);
    // Đội hình mặc định chỉ giữ tướng sở hữu.
    expect(s.lineups.campaign).toEqual(fresh.lineups.campaign.filter(x => x.heroId === 'lu_bo'));
    expect(s.codex).toEqual({ claimed: [] });
    expect(s.heroReset).toEqual({ week: '', used: 0 });
    expect(s.arena).toEqual(fresh.arena);
    expect(s.entitlements).toEqual(fresh.entitlements);
    expect(s.profile.createdAt).toBe(NOW);
    expect(Object.keys(s).sort()).toEqual(Object.keys(fresh).sort());
  });

  it('save không có tướng nào thì lấy bộ khởi điểm', () => {
    const s = migrate({ v: 2, heroes: {} }, NOW);
    expect(Object.keys(s.heroes).sort()).toEqual([...economy.starter.heroes].sort());
  });

  it('HeroState được ép về miền hợp lệ: sao kẹp theo bậc, thức tỉnh là cờ, 5 ô trang bị (ô trỏ món không có về null)', () => {
    const s = migrate({ v: 2, heroes: { lu_bo: { level: 7, star: 99, awakened: 'yes', equip: ['a'] }, luu_bi: { level: 0, star: 0 } } }, NOW);
    expect(s.heroes['lu_bo']).toEqual({ level: 7, star: 10, awakened: false, transcend: 0, equip: [null, null, null, null, null], artifactLv: 0 });
    expect(s.heroes['luu_bi']!.level).toBe(1);
    expect(s.heroes['luu_bi']!.star).toBe(2);
  });

  it('gói bọc { state, version } của v2 cũng nạp được', () => {
    const inner = { ...freshState(NOW), items: { vang: 77 } };
    const s = migrate({ state: inner, version: 2 }, NOW);
    expect(s.items['vang']).toBe(77);
  });

  it('items âm hoặc không phải số hữu hạn bị ép', () => {
    const s = migrate({ v: 2, items: { vang: -50, kimcuong: Number.NaN, ve: Number.POSITIVE_INFINITY, manh: '5', ok: 3 } }, NOW);
    expect(s.items['vang']).toBe(0);
    // kimcuong là item khởi điểm nên NaN được điền lại từ freshState; khóa lạ không hợp lệ thì bỏ.
    expect(s.items['kimcuong']).toBe(freshState(NOW).items['kimcuong']);
    expect(s.items['ve']).toBeUndefined();
    expect(s.items['manh']).toBeUndefined();
    expect(s.items['ok']).toBe(3);
    expect(Object.values(s.items).every(n => Number.isFinite(n) && n >= 0)).toBe(true);
  });

  it('đội hình lỗi được lọc như v1, đội hình phụ được phép rỗng', () => {
    const s = migrate({
      v: 2,
      lineups: { campaign: [{ heroId: 'vo_tong', cell: 0 }, { heroId: 'vo_tong', cell: 1 }, { heroId: 'x', cell: 2 }], defense: 'rac' }
    }, NOW);
    expect(s.lineups.campaign).toEqual([{ heroId: 'vo_tong', cell: 0 }]);
    expect(s.lineups.defense).toEqual([]);
  });

  it('giá trị settings, idle, campaign sai kiểu được ép về miền hợp lệ', () => {
    const fresh = freshState(NOW);
    const s = migrate({
      v: 2,
      settings: { speed: 9, auto: 1, quality: 'ultra', lang: 'en' },
      idle: { lastClaimAt: NOW + 1, quickClaims: 'x' },
      campaign: { cleared: 4.9 }
    }, NOW);
    expect(s.settings.speed).toBe(fresh.settings.speed);
    expect(s.settings.auto).toBe(fresh.settings.auto);
    expect(s.settings.quality).toBe(fresh.settings.quality);
    expect(s.settings.lang).toBe('en');
    expect(s.idle.lastClaimAt).toBe(NOW);
    expect(s.idle.quickClaims).toBe(0);
    // v2 dùng thang cũ: ải 4 thành ải 12.
    expect(s.campaign.cleared).toBe(12);
  });

  it('v lớn hơn STATE_VERSION vẫn nạp như v2, không ném', () => {
    const s = migrate({ v: STATE_VERSION + 10, items: { vang: 5 } }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.items['vang']).toBe(5);
  });

  it('freshState đi qua migrate không đổi', () => {
    const fresh = freshState(NOW);
    expect(json(migrate(fresh, NOW))).toBe(json(fresh));
  });
});

describe('migrate rác', () => {
  it('null, undefined, chuỗi, số, mảng, object lạ đều trả freshState', () => {
    const fresh = json(freshState(NOW));
    for (const raw of [null, undefined, 'nxt', 42, true, [], [1, 2], {}, { foo: 1 }, { state: null }, { state: 'x', version: 1 }, { state: {}, version: 1 }]) {
      expect(json(migrate(raw, NOW))).toBe(fresh);
    }
  });

  it('object có getter ném lỗi vẫn trả freshState', () => {
    const evil = { v: 2 };
    Object.defineProperty(evil, 'items', { enumerable: true, get() { throw new Error('hỏng'); } });
    expect(json(migrate(evil, NOW))).toBe(json(freshState(NOW)));
  });

  it('khóa __proto__ trong JSON không làm hỏng kết quả', () => {
    const s = migrate(JSON.parse('{"v":2,"items":{"__proto__":{"vang":999},"vang":1},"heroes":{"__proto__":{}}}'), NOW);
    expect(s.items['vang']).toBe(1);
    expect(Object.getPrototypeOf(s.items)).toBe(Object.prototype);
  });
});

describe('migrate idempotent', () => {
  it('migrate(migrate(x)) bằng migrate(x) về JSON', () => {
    const samples: unknown[] = [
      v1Wrapped,
      v1State,
      { gold: -5.6, lineup: [], lastIdleAt: NOW + 99_999, speed: 7, auto: 'yes' },
      { v: 2, items: { vang: -50, kimcuong: Number.NaN }, heroes: { lu_bo: { level: 7 }, la: {} } },
      { v: STATE_VERSION + 10, lineups: { campaign: [{ heroId: 'lu_bo', cell: 0 }, { heroId: 'lu_bo', cell: 1 }] } },
      null,
      'rac',
      freshState(NOW)
    ];
    for (const x of samples) {
      const once = migrate(x, NOW);
      expect(json(migrate(once, NOW))).toBe(json(once));
    }
  });
});

describe('migrate v4 -> v5 (trang bị)', () => {
  const W = { def: 'vanphong_weapon', tier: 2, rarity: 'rare', set: 'vanphong', main: { stat: 'atk', value: 0.07 }, subs: [{ stat: 'crit', value: 0.01 }], plus: 3, owner: null };
  const A = { ...W, def: 'phongbat_armor', set: 'phongbat', main: { stat: 'hp', value: 0.08 } };
  const heroWith = (equip: (string | null)[]) => ({ level: 5, star: 3, awakened: false, transcend: 0, equip, artifactLv: 0 });

  it('save v4 không có equipment, equipBag: kho rỗng, cap gốc, ô trang bị rỗng', () => {
    const s = migrate({ v: 4, items: { vang: 10 }, heroes: { lu_bo: { level: 9 } } }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.equipment).toEqual({});
    expect(s.equipBag).toEqual({ seq: 0, cap: equipment.bag.base });
    expect(s.heroes['lu_bo']!.equip).toEqual([null, null, null, null, null]);
  });

  it('owner lệch hai phía thì món về kho và ô về null; cặp khớp được giữ', () => {
    const s = migrate({
      v: 5,
      heroes: {
        lu_bo: heroWith(['e1', 'e2', null, null, 'e1']), // e1 khớp; e2 đúng ô nhưng owner là luu_bi; ô 4 về null
        luu_bi: heroWith(['e3', null, null, null, null]), // e3 có owner lu_bo
        tao_thao: heroWith([null, null, 'e1', 'e9', null]) // e1 sai ô, e9 không có
      },
      equipment: {
        e1: { ...W, owner: 'lu_bo' },
        e2: { ...A, owner: 'luu_bi' },
        e3: { ...W, owner: 'lu_bo' },
        e4: { ...W, owner: 'khong_co_tuong' }
      },
      equipBag: { seq: 4, cap: 200 }
    }, NOW);
    expect(s.equipment['e1']!.owner).toBe('lu_bo');
    expect(s.heroes['lu_bo']!.equip).toEqual(['e1', null, null, null, null]);
    expect(s.equipment['e2']!.owner).toBeNull();
    expect(s.equipment['e3']!.owner).toBeNull();
    expect(s.heroes['luu_bi']!.equip).toEqual([null, null, null, null, null]);
    expect(s.heroes['tao_thao']!.equip).toEqual([null, null, null, null, null]);
    expect(s.equipment['e4']!.owner).toBeNull();
    expect(Object.keys(s.equipment)).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  it('lọc món hỏng, ép plus, bộ theo mẫu; seq không nhỏ hơn id lớn nhất', () => {
    const s = migrate({
      v: 5,
      equipment: {
        e1: { ...W, def: 'la_weapon' },
        e2: { ...W, tier: 0 },
        e3: { ...W, tier: equipment.tiers.length + 1 },
        e4: { ...W, rarity: 'mythic' },
        e5: { ...W, main: { stat: 'hp', value: 0.1 } },
        e6: { ...W, main: { stat: 'atk', value: 'x' } },
        e7: { ...W, subs: [{ stat: 'mana', value: 1 }] },
        e8: 'rac',
        e9: { ...W, plus: 99, set: 'phongbat' },
        e10: { ...W, plus: -4 },
        e42: { ...W, plus: 2.7, extra: true },
        thuong: { ...W }
      },
      equipBag: { seq: 3, cap: 'x' }
    }, NOW);
    expect(Object.keys(s.equipment)).toEqual(['e9', 'e10', 'e42', 'thuong']);
    expect(s.equipment['e9']!.plus).toBe(equipment.enhance.maxPlus);
    expect(s.equipment['e9']!.set).toBe('vanphong');
    expect(s.equipment['e10']!.plus).toBe(0);
    expect(s.equipment['e42']).toEqual({ ...W, plus: 2 });
    expect(s.equipBag).toEqual({ seq: 42, cap: equipment.bag.base });
  });

  it('số món vượt cap thì nâng cap tới số món, không xóa món nào', () => {
    const many: Record<string, unknown> = {};
    for (let i = 1; i <= 230; i++) many[`e${i}`] = { ...W };
    const s = migrate({ v: 5, equipment: many, equipBag: { seq: 230, cap: 200 } }, NOW);
    expect(Object.keys(s.equipment)).toHaveLength(230);
    expect(s.equipBag.cap).toBe(230);
  });

  it('migrate hai lần cho cùng kết quả khi có trang bị', () => {
    const raw = {
      v: 5,
      heroes: { lu_bo: heroWith(['e1', 'e2', null, null, null]) },
      equipment: { e1: { ...W, owner: 'lu_bo' }, e2: { ...A, owner: 'lu_bo' }, e7: { ...W, plus: 40 } },
      equipBag: { seq: 1, cap: 999 }
    };
    const once = migrate(raw, NOW);
    expect(once.heroes['lu_bo']!.equip).toEqual(['e1', 'e2', null, null, null]);
    expect(once.equipBag).toEqual({ seq: 7, cap: equipment.bag.max });
    expect(json(migrate(once, NOW))).toBe(json(once));
  });
});

describe('migrate v5 -> v6 (chiến dịch 10 x 30)', () => {
  it('quy đổi ải đã qua từ thang 5 x 10: boss chương cũ thành boss chương mới', () => {
    expect(remapClearedV5(0)).toBe(0);
    expect(remapClearedV5(1)).toBe(3);
    expect(remapClearedV5(10)).toBe(STAGES_PER_CHAPTER);
    expect(remapClearedV5(11)).toBe(STAGES_PER_CHAPTER + 3);
    expect(remapClearedV5(50)).toBe(5 * STAGES_PER_CHAPTER);
    expect(remapClearedV5(999)).toBe(5 * STAGES_PER_CHAPTER);
    for (let n = 1; n < 50; n++) expect(remapClearedV5(n + 1)).toBeGreaterThan(remapClearedV5(n));
  });

  it('save v5 đổi thang, save v6 giữ nguyên, rương chương lọc giá trị sai', () => {
    const v5 = migrate({ v: 5, campaign: { cleared: 20, chestsClaimed: [5] } }, NOW);
    expect(v5.v).toBe(STATE_VERSION);
    expect(v5.campaign.cleared).toBe(2 * STAGES_PER_CHAPTER);
    const v6 = migrate({ v: 6, campaign: { cleared: 77, chestsClaimed: [10, 10, 20, -1, 1.5, 'x', MAX_STAGE + 1] } }, NOW);
    expect(v6.campaign.cleared).toBe(77);
    expect(v6.campaign.chestsClaimed).toEqual([10, 20]);
    expect(migrate({ v: 6, campaign: { cleared: MAX_STAGE + 50 } }, NOW).campaign.cleared).toBe(MAX_STAGE);
    expect(json(migrate(v5, NOW))).toBe(json(v5));
  });
});

describe('migrate v6 -> v7 (nhiệm vụ, đăng nhập, thư)', () => {
  it('save v6 có quests, login, mail hình cũ thì lấy nhánh mới rỗng', () => {
    const s = migrate({
      v: 6,
      quests: { daily: { x: 3 }, weekly: {}, achievements: {}, claimed: ['x'], activity: 40, weeklyActivity: 0 },
      login: { day: 2, lastLoginDate: '2026-11-01', monthly: [1, 2] },
      mail: []
    }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.quests).toEqual(freshState(NOW).quests);
    expect(s.login).toEqual(freshState(NOW).login);
    expect(s.mail).toEqual(freshState(NOW).mail);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  it('save v7 giữ giá trị hợp lệ, lọc giá trị hỏng', () => {
    const s = migrate({
      v: 7,
      quests: {
        day: '2026-11-02', daily: { d_idle: 1, bad: 'x', neg: -3 }, dailyClaimed: ['d_idle', 'd_idle', 5], activity: 10.7,
        activityClaimed: [0, 0, -1, 1.5], week: 7, weeklyActivity: 30, weeklyClaimed: [1],
        achievements: { a_damage: 500 }, achClaimed: { a_stage: 2 }, titles: ['a_stage:3'], company: { done: 4, progress: 2 }
      },
      login: { day: 99, lastLoginDate: '2026-11-02', monthDay: 99, cycles: 1 },
      mail: {
        seq: 1,
        inbox: [
          { id: 'm7', source: 'm_welcome', title: 'A', body: 'B', reward: [{ item: 'kimcuong', qty: 5 }], at: NOW, expiresAt: NOW + 1, claimed: false },
          { id: 'm7', source: 'x', title: 'trùng', body: '', reward: [], at: NOW, expiresAt: NOW, claimed: false },
          { id: 'm8', reward: [{ item: 'kimcuong', qty: -1 }], at: NOW, expiresAt: NOW },
          'rác'
        ],
        delivered: ['m_welcome', 3], redeemed: []
      }
    }, NOW);
    expect(s.quests.daily).toEqual({ d_idle: 1, neg: 0 });
    expect(s.quests.dailyClaimed).toEqual(['d_idle']);
    expect(s.quests.activity).toBe(10);
    expect(s.quests.activityClaimed).toEqual([0]);
    expect(s.quests.week).toBe('');
    expect(s.quests.company).toEqual({ done: 4, progress: 2 });
    expect(s.login.day).toBe(7);
    expect(s.login.monthDay).toBe(27);
    expect(s.mail.inbox.map(m => m.id)).toEqual(['m7']);
    expect(s.mail.seq).toBe(7);
    expect(s.mail.delivered).toEqual(['m_welcome']);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });
});

describe('migrate v7 -> v8 (cửa hàng, phó bản, vé)', () => {
  it('save v7 có sẵn (không có shops, tickets) ra v8 đủ nhánh mới, giữ giá trị cũ', () => {
    const { shops: _shops, tickets: _tickets, ...v7 } = freshState(NOW);
    const s = migrate({ ...v7, v: 7, items: { vang: 777, ve_vang: 3 }, campaign: { cleared: 40, chestsClaimed: [] } }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(8);
    expect(s.shops).toEqual({});
    expect(s.tickets).toEqual({});
    expect(s.dungeons).toEqual({});
    expect(s.items['vang']).toBe(777);
    expect(s.items['ve_vang']).toBe(3);
    expect(s.campaign.cleared).toBe(40);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  it('nhánh dungeons, shops, tickets lọc giá trị hỏng, giữ giá trị hợp lệ', () => {
    const tiers = dungeonData.dungeons[0]!.tiers.length;
    const [d0, d1] = dungeonData.dungeons;
    const sh = shopData.shops[0]!;
    const s = migrate({
      v: 8,
      dungeons: { [d0!.id]: { topTier: 3 }, [d1!.id]: { topTier: 99 }, khong_co: { topTier: 2 }, rac: 5 },
      shops: { [sh.id]: { period: 5, rolls: 2.7, bought: { a: 1, b: 'x', c: -2 } }, khong_co: { period: 'p', rolls: 0, bought: {} } },
      tickets: { ve_vang: '2026-11-01', ve_ren: 7 }
    }, NOW);
    expect(s.dungeons).toEqual({ [d0!.id]: { topTier: 3 }, [d1!.id]: { topTier: dungeonData.dungeons[1]!.tiers.length } });
    expect(tiers).toBeGreaterThan(3);
    expect(s.shops).toEqual({ [sh.id]: { period: '', rolls: 2, bought: { a: 1, c: 0 } } });
    expect(s.tickets).toEqual({ ve_vang: '2026-11-01' });
    expect(json(migrate(s, NOW))).toBe(json(s));
  });
});

describe('migrate v8 -> v9 (tháp, câu đố)', () => {
  it('save v8 (tower chưa có factionLineups, chưa có puzzle) ra v9 đủ nhánh mới, giữ tầng và đội tháp', () => {
    const { puzzle: _puzzle, ...v8 } = legacyRoster(freshState(NOW));
    const s = migrate({
      ...v8, v: 8, tower: { floor: 12, factionFloors: { tamquoc: 3 } },
      lineups: { ...v8.lineups, tower: [{ heroId: 'lu_bo', cell: 1 }] }
    }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(9);
    expect(s.tower).toEqual({ floor: 12, factionFloors: { tamquoc: 3 }, factionLineups: {} });
    expect(s.lineups.tower).toEqual([{ heroId: 'lu_bo', cell: 1 }]);
    expect(s.puzzle).toEqual(freshState(NOW).puzzle);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  it('nhánh tower, puzzle lọc giá trị hỏng', () => {
    const s = migrate({
      v: 9, heroes: legacyRoster(freshState(NOW)).heroes,
      tower: {
        floor: -4, factionFloors: { tamquoc: 999, khong_co: 5, thanma: 2.6 },
        factionLineups: { tamquoc: [{ heroId: 'lu_bo', cell: 0 }, { heroId: 'lu_bo', cell: 2 }], khong_co: [{ heroId: 'lu_bo', cell: 0 }] }
      },
      puzzle: { day: 5, pick: 'p01', attempts: -1, solved: 'yes', total: 3.9, streak: 2, lastSolved: null }
    }, NOW);
    expect(s.tower.floor).toBe(0);
    expect(s.tower.factionFloors).toEqual({ tamquoc: 100, thanma: 2 });
    expect(s.tower.factionLineups).toEqual({ tamquoc: [{ heroId: 'lu_bo', cell: 0 }] });
    expect(s.puzzle).toEqual({ day: '', pick: 'p01', attempts: 0, solved: false, total: 3, streak: 2, lastSolved: '' });
    expect(json(migrate(s, NOW))).toBe(json(s));
  });
});

describe('migrate v9 -> v10 (Tinh Anh)', () => {
  it('save v9 (campaign.eliteCleared rỗng, chưa có eliteChests) ra v10, bỏ khóa cũ, giữ ải chiến dịch', () => {
    const v9 = freshState(NOW);
    const s = migrate({ ...v9, v: 9, campaign: { cleared: 45, chestsClaimed: [10], eliteStars: {}, eliteCleared: [] } }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(10);
    expect(s.campaign).toEqual({ cleared: 45, chestsClaimed: [10], eliteStars: {}, eliteChests: [] });
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  it('eliteStars, eliteChests lọc giá trị hỏng', () => {
    const s = migrate({
      v: 10,
      campaign: { cleared: 90, eliteStars: { '1-10': 3, '1-20': 7, '1-30': 0, '1-15': 2, '99-10': 1, '2-10': 1.5 }, eliteChests: ['1:0', '1:0', '1:9', 'x', 3] }
    }, NOW);
    expect(s.campaign.eliteStars).toEqual({ '1-10': 3, '1-20': 3, '2-10': 1 });
    expect(s.campaign.eliteChests).toEqual(['1:0']);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });
});

describe('migrate v10 -> v11 (Giữ Cổng)', () => {
  it('save v10 (gate chỉ có bestScore) ra v11 với nhánh gate đủ trường, giữ đội Cổng', () => {
    const v10 = freshState(NOW);
    const s = migrate({
      ...v10, v: 10, gate: { bestScore: { normal: 1234 } },
      lineups: { ...v10.lineups, defenseGate: [{ heroId: v10.lineups.campaign[0]!.heroId, cell: 1 }] }
    }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(11);
    expect(s.gate).toEqual({ bestScore: { normal: 1234 }, bestWaves: {}, runs: 0, run: null });
    expect(s.lineups.defenseGate).toEqual([{ heroId: v10.lineups.campaign[0]!.heroId, cell: 1 }]);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  it('gate lọc độ khó lạ, số hỏng, lượt đang mở hỏng', () => {
    const s = migrate({
      v: 11,
      gate: {
        bestScore: { normal: 900.7, hard: -5, abc: 10 }, bestWaves: { normal: 99, nightmare: 3 }, runs: 4,
        run: { difficulty: 'normal', stage: 70, week: 3, seed: 42, at: NOW - 1000 }
      }
    }, NOW);
    expect(s.gate.bestScore).toEqual({ normal: 900 });
    expect(s.gate.bestWaves).toEqual({ normal: 10, nightmare: 3 });
    expect(s.gate.runs).toBe(4);
    expect(s.gate.run).toEqual({ difficulty: 'normal', stage: 70, week: 3, seed: 42, at: NOW - 1000 });
    expect(migrate({ v: 11, gate: { run: { difficulty: 'xyz', stage: 1, week: 0, seed: 1, at: NOW } } }, NOW).gate.run).toBeNull();
    expect(json(migrate(s, NOW))).toBe(json(s));
  });
});

describe('migrate v11 -> v12 (Săn Boss)', () => {
  const EMPTY_BOSS = { day: '', boss: '', maxHp: 0, damage: 0, fights: 0, claimed: [], best: {}, runs: 0, total: 0, run: null };

  it('save v11 (boss { todayDamage, bestDamage } chưa dùng) ra v12 với nhánh boss rỗng, giữ đội boss', () => {
    const v11 = freshState(NOW);
    const s = migrate({
      ...v11, v: 11, boss: { todayDamage: 500, bestDamage: 900 },
      lineups: { ...v11.lineups, boss: [{ heroId: v11.lineups.campaign[0]!.heroId, cell: 4 }] }
    }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(12);
    expect(s.boss).toEqual(EMPTY_BOSS);
    expect(s.lineups.boss).toEqual([{ heroId: v11.lineups.campaign[0]!.heroId, cell: 4 }]);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  it('boss lọc boss lạ, số hỏng, mốc lạ, sát thương quá máu, lượt hỏng', () => {
    const s = migrate({
      v: 12,
      boss: {
        day: '2026-11-01', boss: 'chan_tinh', maxHp: 100000, damage: 250000.5, fights: 2, claimed: [0, 1, 1, 99, -1, 'x'],
        best: { chan_tinh: 4000.9, abc: 10, chot_rut: -3 }, runs: 5, total: 12000,
        run: { boss: 'chan_tinh', day: '2026-11-01', stage: 120, maxHp: 100000, hp: 300000, seed: 9, at: NOW - 1000 }
      }
    }, NOW);
    expect(s.boss.damage).toBe(100000);
    expect(s.boss.claimed).toEqual([0, 1]);
    expect(s.boss.best).toEqual({ chan_tinh: 4000 });
    expect(s.boss.run).toEqual({ boss: 'chan_tinh', day: '2026-11-01', stage: 120, maxHp: 100000, hp: 100000, seed: 9, at: NOW - 1000 });
    expect(migrate({ v: 12, boss: { day: '2026-11-01', boss: 'khong_co', maxHp: 5, damage: 1 } }, NOW).boss).toEqual(EMPTY_BOSS);
    expect(migrate({ v: 12, boss: { run: { boss: 'xyz', day: 'a', stage: 1, maxHp: 1, hp: 1, seed: 1, at: NOW } } }, NOW).boss.run).toBeNull();
    expect(json(migrate(s, NOW))).toBe(json(s));
  });
});

describe('migrate v12 -> v13 (Đấu trường)', () => {
  const EMPTY_ARENA = { season: 0, points: 0, best: 0, wins: 0, losses: 0, refreshes: 0, offer: null, history: [], run: null };

  it('save v12 (arena { points, season, defense, ... } chưa dùng) ra v13 với nhánh arena rỗng, giữ đội phòng thủ', () => {
    const v12 = freshState(NOW);
    const s = migrate({
      ...v12, v: 12, arena: { points: 0, season: 0, defense: [], wins: 0, losses: 0, history: [] },
      lineups: { ...v12.lineups, defense: [{ heroId: v12.lineups.campaign[0]!.heroId, cell: 1 }] }
    }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.arena).toEqual(EMPTY_ARENA);
    expect(s.lineups.defense).toEqual([{ heroId: v12.lineups.campaign[0]!.heroId, cell: 1 }]);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  it('arena lọc số hỏng, lịch sử hỏng, bộ đối thủ và lượt hỏng', () => {
    const offer = { seed: 7, power: 50000, points: 1100, level: 40, star: 4 };
    const s = migrate({
      v: 13,
      arena: {
        season: 3, points: 1234.9, best: 900, wins: 4, losses: -2, refreshes: 6, offer,
        history: [{ at: NOW - 5, opponent: 'Bot', slot: 1, power: 40000, win: true, delta: 40, points: 1234 }, { at: 'x' }],
        run: { slot: 2, offer, seed: 99, season: 3, at: NOW - 1 }
      }
    }, NOW);
    // V19: người đã vào đứng sau bảng bot, mùa cũ chốt bù một thư (seatsFromPoints), offer kiểu điểm bỏ.
    const cur = arenaSeason(dayKey(NOW, economy.daily), arenaData);
    expect(s.arena).toMatchObject({ season: 3 >= cur ? cur + 1 : cur, points: 1234, best: 1234, wins: 4, losses: 0, refreshes: 6, offer: null, rank: arenaData.seats.size + 1 });
    expect(s.arena.history).toHaveLength(1);
    expect(s.arena.run).toEqual({ slot: 2, offer, seed: 99, season: 3, at: NOW - 1 });
    expect(migrate({ v: 13, arena: { season: 2, refreshes: 0, run: { slot: 5, offer, seed: 1, season: 2, at: NOW } } }, NOW).arena.run).toBeNull();
    expect(json(migrate(s, NOW))).toBe(json(s));
  });
});

describe('migrate v13 -> v14 (Đi Công Tác, Cộng Hưởng, Bảo Vật, Siêu Việt)', () => {
  const EMPTY_EXP = { day: '', refreshes: 0, taken: [], runs: [], done: 0 };

  it('save v13 (expeditions mảng rỗng, resonance rỗng) ra v14 với nhánh mới, giữ artifactLv và transcend trong miền', () => {
    const v13 = legacyRoster(freshState(NOW));
    const id = v13.lineups.campaign[1]!.heroId;   // lu_bo, SSR
    const r = v13.lineups.campaign[4]!.heroId;    // luu_bi, SR
    const s = migrate({
      ...v13, v: 13, expeditions: [], resonance: [],
      heroes: { ...v13.heroes, [id]: { ...v13.heroes[id]!, artifactLv: 99, transcend: 9 }, [r]: { ...v13.heroes[r]!, transcend: 2 } }
    }, NOW);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.expeditions).toEqual(EMPTY_EXP);
    expect(s.resonance).toEqual([]);
    expect(s.heroes[id]!.artifactLv).toBe(10);
    expect(s.heroes[id]!.transcend).toBe(5);
    expect(s.heroes[r]!.transcend).toBe(0);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  it('expeditions lọc lượt hỏng, tướng không sở hữu, tướng trùng; resonance lọc id lạ, trùng', () => {
    const v13 = freshState(NOW);
    const [a, b] = Object.keys(v13.heroes);
    const run = { id: 'd:0:0', mission: 'tank', offer: 0, heroes: [a, 'khong_co'], hours: 2, startAt: NOW - 1, endsAt: NOW + 1, reward: [{ item: 'vang', qty: 5.5 }, { item: 'x' }], met: true };
    const s = migrate({
      v: 14, heroes: v13.heroes,
      expeditions: { day: '2026-11-03', refreshes: 2, taken: [0, 0, -1, 3], done: 4, runs: [run, { ...run, id: 'd:1:0', heroes: [a] }, { ...run, id: 'd:2:0', heroes: [b] }, { id: 7 }] },
      resonance: [a, 'khong_co', a, b]
    }, NOW);
    expect(s.expeditions.runs.map(x => x.id)).toEqual(['d:0:0', 'd:2:0']);
    expect(s.expeditions.runs[0]!.heroes).toEqual([a]);
    expect(s.expeditions.runs[0]!.reward).toEqual([{ item: 'vang', qty: 5 }]);
    expect(s.expeditions.taken).toEqual([0, 3]);
    expect(s.resonance).toEqual([a, '', '', b]);
    expect(json(migrate(s, NOW))).toBe(json(s));
  });
});

describe('migrate v14 -> v15 (Sự kiện, Pass, quyền lợi)', () => {
  const fresh = freshState(NOW);

  it('save v14 (entitlements hình cũ, events rỗng) ra v15 với nhánh mới', () => {
    const s = migrate({
      ...fresh, v: 14,
      entitlements: { monthlyCardUntil: 0, noAds: false, vipExp: 0, growthFund: false, pass: { season: 0, premium: false, level: 0, claimed: [] } },
      events: { la: 1 }
    }, NOW);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(15);
    expect(s.v).toBe(STATE_VERSION);
    expect(s.entitlements).toEqual(fresh.entitlements);
    expect(s.events).toEqual({});
  });

  it('v15 giữ quyền lợi và tiến độ sự kiện hợp lệ, lọc giá trị hỏng', () => {
    const s = migrate({
      ...fresh,
      entitlements: {
        ...fresh.entitlements, monthlyCardUntil: NOW + 5, monthlyDay: '2026-11-03', noAds: true, firstTopup: 7, fundClaimed: [0, 0, -1, 2],
        vipClaimed: [0, 1, 3], paid: 99000.5, purchases: { the_thang: { period: 'life', n: 1, total: 1 }, hong: { n: 2 } },
        pass: { season: 1, premium: true, exp: 250, free: [1, 2, 2], paid: [0, 1] }
      },
      events: {
        tuan_ruong: { run: 'tuan_ruong@2026-11-02', points: 40.7, claimed: [0], login: 0, loginDay: '', bought: { a: 2, b: -1 } },
        hong: { points: 3 }
      }
    }, NOW);
    expect(s.entitlements.monthlyCardUntil).toBe(NOW + 5);
    expect(s.entitlements.noAds).toBe(true);
    expect(s.entitlements.firstTopup).toBe(0);
    expect(s.entitlements.fundClaimed).toEqual([0, 2]);
    expect(s.entitlements.vipClaimed).toEqual([1, 3]);
    expect(s.entitlements.paid).toBe(99000);
    expect(Object.keys(s.entitlements.purchases)).toEqual(['the_thang']);
    expect(s.entitlements.pass).toEqual({ season: 1, premium: true, exp: 250, free: [1, 2], paid: [1] });
    expect(s.entitlements.firstTopupClaimed).toEqual([]);
    expect(Object.keys(s.events)).toEqual(['tuan_ruong']);
    expect(s.events['tuan_ruong']).toEqual({ run: 'tuan_ruong@2026-11-02', points: 40, claimed: [0], login: 0, loginDay: '', bought: { a: 2 } });
    expect(json(migrate(s, NOW))).toBe(json(s));
  });

  describe('Nạp Đầu ba mốc', () => {
    /** Save trước: chỉ có firstTopup 0, 1, 2, chưa có firstTopupDay, firstTopupClaimed. */
    const old = (ft: unknown) => {
      const { firstTopupDay: _d, firstTopupClaimed: _c, ...e } = fresh.entitlements;
      return migrate({ ...fresh, entitlements: { ...e, firstTopup: ft } }, NOW).entitlements;
    };
    const today = dayKey(NOW, economy.daily);

    it('save cũ 0 và 1 giữ nguyên, chưa nhận mốc nào', () => {
      expect(old(0)).toMatchObject({ firstTopup: 0, firstTopupDay: '', firstTopupClaimed: [] });
      expect(old(1)).toMatchObject({ firstTopup: 1, firstTopupDay: '', firstTopupClaimed: [] });
    });

    it('save cũ 2 (đã nhận tướng) coi như nhận mốc nạp hôm nay, mốc ngày 2, ngày 3 mở dần từ mai', () => {
      const e = old(2);
      expect(e).toMatchObject({ firstTopup: 1, firstTopupDay: today, firstTopupClaimed: [0] });
      // Nạp lại save đã dịch không đổi ngày (không dời mốc mỗi lần mở game).
      const again = migrate({ ...fresh, entitlements: e }, NOW + 3 * 86_400_000).entitlements;
      expect(again).toMatchObject({ firstTopup: 1, firstTopupDay: today, firstTopupClaimed: [0] });
    });

    it('save mới giữ mốc hợp lệ, lọc mốc hỏng, suy lại state', () => {
      const m = (e: Record<string, unknown>) => migrate({ ...fresh, entitlements: { ...fresh.entitlements, ...e } }, NOW).entitlements;
      expect(m({ firstTopup: 1, firstTopupDay: '2026-11-03', firstTopupClaimed: [0, 2, 2, 5, -1, 1.5] }))
        .toMatchObject({ firstTopup: 1, firstTopupDay: '2026-11-03', firstTopupClaimed: [0, 2] });
      expect(m({ firstTopup: 1, firstTopupDay: '2026-11-03', firstTopupClaimed: [0, 1, 2] })).toMatchObject({ firstTopup: 2 });
      // Mốc ngày mà chưa có mốc nạp, hay ngày hỏng, hay chưa mở: bỏ hết mốc.
      expect(m({ firstTopup: 1, firstTopupDay: '2026-11-03', firstTopupClaimed: [1, 2] })).toMatchObject({ firstTopup: 1, firstTopupDay: '', firstTopupClaimed: [] });
      expect(m({ firstTopup: 1, firstTopupDay: 'hôm qua', firstTopupClaimed: [0] })).toMatchObject({ firstTopup: 1, firstTopupDay: '', firstTopupClaimed: [] });
      expect(m({ firstTopup: 0, firstTopupDay: '2026-11-03', firstTopupClaimed: [0] })).toMatchObject({ firstTopup: 0, firstTopupClaimed: [] });
    });
  });
});

describe('newerSave và số lượng vật phẩm', () => {
  it('newerSave: save có v lớn hơn STATE_VERSION (cả gói bọc zustand) trả v, còn lại null', () => {
    const s = freshState(0);
    expect(newerSave(s)).toBeNull();
    expect(newerSave({ ...s, v: STATE_VERSION + 2 })).toBe(STATE_VERSION + 2);
    expect(newerSave({ state: { ...s, v: STATE_VERSION + 1 }, version: STATE_VERSION + 1 })).toBe(STATE_VERSION + 1);
    expect(newerSave({ gold: 5 })).toBeNull();
    expect(newerSave(null)).toBeNull();
    expect(newerSave({ v: Infinity })).toBeNull();
  });
  it('số lượng vật phẩm lẻ làm tròn xuống, âm về 0', () => {
    const s = migrate({ ...freshState(0), items: { vang: 10.9, kimcuong: -3.5, lo: 0.4 } }, 0);
    expect(s.items['vang']).toBe(10);
    expect(s.items['kimcuong']).toBe(0);
    expect(s.items['lo']).toBe(0);
  });
});
