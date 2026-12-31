// Người chơi ảo: virtualState dựng state hợp lệ như người thật theo mức ngày (virtual.json).
import { describe, expect, it } from 'vitest';
import { ascendData, ascendOf, eliteIdsOf, petData, petLevelCap, progression, virtualData, virtualLevelOf } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import {
  apply, ascendStatus, checkImport, defaultContent, dungeonView, eliteLock, eliteView, isUnlocked, isVirtual, legalNeedsAccept, makeCtx,
  migrate, petInputOf, sweepLock, teamInputOf, virtualState
} from '../src';
import type { PlayerState, VirtualSpec } from '../src';

const NOW = Date.UTC(2026, 10, 5, 3, 0, 0);
const content = defaultContent();
const spec = (day: number, seed = 7, extra: Partial<VirtualSpec> = {}): VirtualSpec => ({ day, seed, name: `Ảo ${seed}`, batch: 'lo1', ...extra });
const power = (s: PlayerState) => Math.round(teamPower(teamInputOf(s, s.lineups.campaign, content), content.sim));
/** Lực chiến đường cong theo ngày (ngày 60 chưa có bot: chỉ đòi lớn hơn ngày 30). */
const CURVE: Record<number, number> = { 1: 26000, 3: 47000, 7: 85000, 14: 125000, 30: 220000 };
const DAYS = virtualData.levels.map(l => l.day);
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('virtualState', () => {
  it('qua migrate không đổi gì, mọi mức ngày và nhiều seed', () => {
    for (const day of DAYS) for (const seed of SEEDS) {
      const s = virtualState(spec(day, seed), NOW, content);
      expect(migrate(JSON.parse(JSON.stringify(s)), NOW), `ngày ${day} seed ${seed}`).toEqual(s);
    }
  });

  it('kiểm save của core (checkImport) không cắt gì ngoài phần trả tiền', () => {
    for (const day of DAYS) for (const seed of [1, 2, 3]) {
      const r = checkImport(virtualState(spec(day, seed), NOW, content), content, NOW);
      expect(r.ok, `ngày ${day}`).toBe(true);
      if (!r.ok) continue;
      const flags = r.flags.filter(f => f !== 'drop:paid' && f !== 'cap:vip_exp' && f !== 'drop:vip_exp');
      expect(flags, `ngày ${day} seed ${seed}`).toEqual([]);
    }
  });

  it('đúng hồ sơ người thật: tutorial, điều khoản, tên, chân dung, cờ ảo, ngày tạo', () => {
    const s = virtualState(spec(14, 3, { name: 'Bác Ba Phi' }), NOW, content);
    expect(s.profile.name).toBe('Bác Ba Phi');
    expect(s.heroes[s.profile.avatar]).toBeDefined();
    expect(s.story.tutorialDone).toBe(true);
    expect(legalNeedsAccept(s, content)).toBe(false);
    expect(new Date(NOW).getUTCFullYear() - s.legal.birthYear).toBeGreaterThanOrEqual(18);
    expect(s.profile.createdAt).toBe(NOW - 14 * 24 * 3600 * 1000);
    expect(s.account.virtual).toEqual({ batch: 'lo1', day: 14, createdAt: NOW });
    expect(isVirtual(s)).toBe(true);
    expect(isVirtual(migrate(s, NOW))).toBe(true);
  });

  it('roster, bậc, sao, cấp theo mức', () => {
    for (const day of DAYS) for (const seed of SEEDS) {
      const lvl = virtualLevelOf(day);
      const s = virtualState(spec(day, seed), NOW, content);
      const ids = Object.keys(s.heroes);
      expect(ids.length, `ngày ${day}`).toBe(lvl.roster);
      const rar = (id: string) => content.sim.heroes[id]!.rarity;
      expect(ids.filter(id => rar(id) === 'SSR').length).toBe(lvl.owned?.SSR ?? 1);
      expect(ids.filter(id => rar(id) === 'UR').length).toBe(lvl.owned?.UR ?? 0);
      for (const h of content.economy.starter.heroes) expect(s.heroes[h], `tướng khởi đầu ${h}`).toBeDefined();
      for (const id of ids) {
        const h = s.heroes[id]!;
        expect(h.level).toBeLessThanOrEqual(progression.levelCapByStar[h.star]!);
        if (h.awakened) expect(h.star).toBeGreaterThanOrEqual(progression.awaken.star);
      }
      expect(s.lineups.campaign.length).toBe(5);
      expect(s.lineups.defense).toEqual(s.lineups.campaign);
      for (const slot of s.lineups.campaign) {
        const h = s.heroes[slot.heroId]!;
        expect(h.level).toBe(Math.min(lvl.level, progression.levelCapByStar[h.star]!));
      }
      expect(s.campaign.cleared).toBe(lvl.stage);
    }
  });

  it('tính năng mở theo ải, stage đè ải của mức', () => {
    const early = virtualState(spec(1, 1, { stage: 8 }), NOW, content);
    expect(early.campaign.cleared).toBe(8);
    expect(isUnlocked('equipment', early, content)).toBe(false);
    expect(Object.keys(early.equipment)).toHaveLength(0);
    expect(early.tower.floor).toBe(0);
    const s = virtualState(spec(14, 1), NOW, content);
    expect(isUnlocked('arena', s, content)).toBe(true);
    expect(isUnlocked('tower_faction', s, content)).toBe(true);
    expect(migrate(early, NOW)).toEqual(early);
  });

  it('trang bị mặc đủ 4 ô cho đội, đúng owner', () => {
    const s = virtualState(spec(30, 2), NOW, content);
    expect(Object.keys(s.equipment)).toHaveLength(20);
    for (const slot of s.lineups.campaign) {
      const h = s.heroes[slot.heroId]!;
      for (let i = 0; i < 4; i++) expect(s.equipment[h.equip[i]!]!.owner).toBe(slot.heroId);
    }
    expect(s.equipBag.seq).toBe(20);
  });

  it('Linh Thú theo mức khi đã mở theo ải, đang mang, cấp kẹp trần sao và cấp đội; chưa mở thì không có', () => {
    for (const day of DAYS) {
      for (const seed of SEEDS) {
        const s = virtualState(spec(day, seed), NOW, content);
        const lvl = virtualLevelOf(day);
        const open = isUnlocked(petData.feature, s, content);
        const p = petInputOf(s, content);
        if (!lvl.pet || !open) { expect(p, `ngày ${day} seed ${seed}`).toBeUndefined(); continue; }
        expect(p, `ngày ${day} seed ${seed}`).toBeDefined();
        expect(p!.star).toBe(lvl.pet.star);
        const top = Math.max(...s.lineups.campaign.map(x => s.heroes[x.heroId]!.level));
        expect(p!.level).toBe(Math.min(lvl.pet.level, petLevelCap(lvl.pet.star), top));
        expect(s.pets!.starter).toBe(true);
      }
    }
    // Ngày 1 ở ải 50 chưa mở Linh Thú; ép ải cao thì ngày có pet vẫn chỉ dựng khi mở.
    expect(virtualState(spec(1), NOW, content).pets).toBeUndefined();
    expect(virtualState(spec(30, 7, { stage: 10 }), NOW, content).pets).toBeUndefined();
    // Khác seed thì có thể khác con.
    expect(new Set(SEEDS.map(seed => virtualState(spec(30, seed), NOW, content).pets!.active)).size).toBeGreaterThan(1);
  });

  it('phó bản theo mức, kẹp theo luật mở bậc, mỗi bậc đã thắng là bậc mở được', () => {
    for (const day of DAYS) for (const seed of [1, 2, 3]) {
      const s = virtualState(spec(day, seed), NOW, content);
      const want = virtualLevelOf(day).dungeons ?? {};
      for (const def of content.dungeons.dungeons) {
        const top = s.dungeons[def.id]?.topTier ?? 0;
        expect(top, `ngày ${day} ${def.id}`).toBeLessThanOrEqual(want[def.id] ?? 0);
        const v = dungeonView(s, def.id, { now: NOW, content })!;
        // Đã thắng thì mọi bậc tới top mở; dừng sớm hơn mức chỉ khi bậc kế còn khóa theo ải.
        for (let t = 1; t <= top; t++) expect(v.tiers[t - 1]!.open, `ngày ${day} ${def.id} bậc ${t}`).toBe(true);
        if (top < (want[def.id] ?? 0) && top < def.tiers.length) expect(v.tiers[top]!.lock).not.toBe('');
      }
    }
    expect(virtualState(spec(30, 1), NOW, content).dungeons['kho_bac']!.topTier).toBeGreaterThan(5);
    expect(virtualState(spec(30, 1, { stage: 10 }), NOW, content).dungeons).toEqual({});
  });

  it('Tinh Anh theo mức, từng ải qua eliteLock, ải đầu 3 sao, rương sao đủ sao đã nhận', () => {
    const ids = eliteIdsOf(content.elite);
    for (const day of DAYS) for (const seed of SEEDS) {
      const s = virtualState(spec(day, seed), NOW, content);
      const lvl = virtualLevelOf(day);
      const won = Object.keys(s.campaign.eliteStars);
      expect(won.length, `ngày ${day}`).toBeLessThanOrEqual(lvl.elite?.won ?? 0);
      // Thắng liền mạch từ ải đầu, mỗi ải mở với phần thắng trước nó.
      expect(new Set(won)).toEqual(new Set(ids.slice(0, won.length)));
      for (let i = 0; i < won.length; i++) {
        const before = { ...s, campaign: { ...s.campaign, eliteStars: Object.fromEntries(ids.slice(0, i).map(id => [id, 1])) } };
        expect(eliteLock(before, ids[i]!, content, NOW), `ngày ${day} ${ids[i]}`).toBe('');
        const n = s.campaign.eliteStars[ids[i]!]!;
        if (i < (lvl.elite?.three ?? 0)) expect(n).toBe(3);
        else expect([1, 2]).toContain(n);
      }
      // Rương: đã nhận đúng các rương đủ sao, không thiếu không thừa (eliteView không còn rương sẵn nhận).
      const v = eliteView(s, { now: NOW, content });
      for (const c of v.chapters) for (const ch of c.chests) expect(ch.ready, `ngày ${day} chương ${c.chapter}`).toBe(false);
      expect(s.campaign.eliteChests.length).toBe(v.chapters.flatMap(c => c.chests).filter(ch => ch.claimed).length);
    }
    expect(Object.keys(virtualState(spec(14, 2), NOW, content).campaign.eliteStars).length).toBeGreaterThan(10);
  });

  it('Thăng UR tướng chủ lực theo mức, đúng luật ascend; Siêu Việt chưa mức nào đủ 10 sao', () => {
    for (const day of DAYS) for (const seed of SEEDS) {
      const s = virtualState(spec(day, seed), NOW, content);
      const want = virtualLevelOf(day).ascend ?? 0;
      const asc = Object.keys(s.heroes).filter(id => s.heroes[id]!.ascended);
      expect(asc.length, `ngày ${day} seed ${seed}`).toBe(want);
      const team = s.lineups.campaign.map(x => x.heroId);
      for (const id of asc) {
        expect(team).toContain(id);
        expect(ascendOf(id)).toBeDefined();
        const h = s.heroes[id]!;
        expect(h.star).toBeGreaterThanOrEqual(ascendData.star);
        if (ascendData.awakened) expect(h.awakened).toBe(true);
        expect(ascendStatus(s, id, content)!.block).toBe('Đã thăng');
      }
      for (const h of Object.values(s.heroes)) {
        if (h.transcend > 0) expect(h.star).toBeGreaterThanOrEqual(progression.transcend.star);
        expect(h.transcend).toBe(0);
      }
    }
    // Đội vẫn đủ số SSR, UR theo owned sau khi đổi tướng để thăng.
    const s = virtualState(spec(60, 3), NOW, content);
    const rar = (id: string) => content.sim.heroes[id]!.rarity;
    expect(Object.keys(s.heroes).filter(id => rar(id) === 'SSR').length).toBe(virtualLevelOf(60).owned!.SSR);
  });

  it('VIP theo mức', () => {
    for (const lvl of virtualData.levels) {
      const s = virtualState(spec(lvl.day, 1), NOW, content);
      const vip = content.vip.levels.filter(l => (s.items['vip_exp'] ?? 0) >= l.exp).length;
      expect(vip, `ngày ${lvl.day}`).toBe(lvl.vip);
    }
  });

  it('tất định: cùng seed cùng state, khác seed khác đội', () => {
    expect(virtualState(spec(7, 11), NOW, content)).toEqual(virtualState(spec(7, 11), NOW, content));
    const teams = new Set(SEEDS.map(seed => virtualState(spec(7, seed), NOW, content).lineups.campaign.map(x => x.heroId).sort().join(',')));
    expect(teams.size).toBeGreaterThanOrEqual(SEEDS.length - 1);
  });

  it('lực chiến đội trong khoảng 25 phần trăm đường cong ngày đó', () => {
    const all = DAYS.map(day => SEEDS.map(seed => power(virtualState(spec(day, seed), NOW, content))));
    (globalThis as unknown as { console: { log: (s: string) => void } }).console.log(DAYS.map((day, i) => {
      const ps = all[i]!;
      return `ngày ${day}: trung bình ${Math.round(ps.reduce((a, b) => a + b, 0) / ps.length)}, thấp ${Math.min(...ps)}, cao ${Math.max(...ps)}${CURVE[day] ? `, đường cong ${CURVE[day]}` : ''}`;
    }).join('\n'));
    let prev = 0;
    for (const [i, day] of DAYS.entries()) {
      const ps = all[i]!;
      const avg = ps.reduce((a, b) => a + b, 0) / ps.length;
      const target = CURVE[day];
      if (target) for (const p of ps) {
        expect(p, `ngày ${day}`).toBeGreaterThanOrEqual(target * 0.75);
        expect(p, `ngày ${day}`).toBeLessThanOrEqual(target * 1.25);
      }
      else expect(avg).toBeGreaterThan(prev);
      prev = avg;
    }
  });

  it('chạy được lệnh thường: nhận treo máy, đặt đội, lên cấp, làm mới Đấu trường', () => {
    for (const day of DAYS) {
      let s = virtualState(spec(day, 5), NOW, content);
      const ctx = makeCtx(NOW, 9);
      const run = (cmd: Parameters<typeof apply>[1]) => {
        const r = apply(s, cmd, ctx);
        expect(r.ok, `ngày ${day} ${cmd.kind}: ${r.ok ? '' : r.error}`).toBe(true);
        if (r.ok) s = r.state;
      };
      run({ kind: 'claim_idle' });
      const swapped = s.lineups.campaign.map((x, i, a) => ({ heroId: x.heroId, cell: a[(i + 1) % a.length]!.cell }));
      run({ kind: 'set_lineup', lineup: 'campaign', slots: swapped });
      run({ kind: 'set_lineup', lineup: 'defense', slots: swapped });
      if (isUnlocked('arena', s, content)) run({ kind: 'arena_refresh' });
      // Nợ: càn quét phó bản, Tinh Anh đã thắng bằng vé phát trong ngày như người thật. Càn quét mở ở VIP 2
      // (sweep.json), người ảo chưa đủ VIP thì đánh lại bậc, ải đã thắng (cùng thưởng).
      const canSweep = sweepLock(s, 'dungeon', content) === '';
      for (const [id, d] of Object.entries(s.dungeons)) run(canSweep ? { kind: 'dungeon_sweep', dungeon: id, tier: d.topTier, count: 1 } : { kind: 'dungeon_win', dungeon: id, tier: d.topTier });
      const three = Object.keys(s.campaign.eliteStars).find(id => s.campaign.eliteStars[id] === 3);
      if (three) run(canSweep ? { kind: 'elite_sweep', elite: three, count: 1 } : { kind: 'elite_win', elite: three, time: 1, fallen: 0 });
      run({ kind: 'claim_login' });
    }
  });
});
