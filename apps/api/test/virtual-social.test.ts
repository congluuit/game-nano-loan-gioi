// Người chơi ảo, phần xã hội: GuildActor.postAs, virtualLeave, virtual/social.ts, virtual/tick.ts
// chạy thật trong workerd (createTestHarness) với PlayerActor, GuildActor, SeasonLeaderboard thật, D1 có migration.
// Kiểm: 50 người ảo lập 4 bang và chia người; 50 người nói cùng lúc (mỗi bang một socket quan sát nhận đủ tin), 50 lệnh postAs
// song song vào một bang, lọc từ cấm, nói thay; lập bang, vào, rời bằng lệnh admin (tên trùng thêm số, chờ rejoinHours); trao bang
// chủ cho người thật, giải tán bang chỉ còn người ảo (D1 sạch), gọi lại không lỗi; set_defense rồi arena_fight (trừ vé, leo bậc thang,
// lên bảng, hết vé thì dừng); lịch tự chạy bật thì nói và đánh, tắt thì không làm gì; friend_invite gửi lời mời tới người thật, guild_war_signup trên worker không gắn Bang chiến trả notes (thử đủ ở guildwar.test.ts).
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { arenaView, defaultContent } from '@nxt/core';
import type {
  AdminVirtualActionBody, AdminVirtualActionResponse, GuildChatMessage, GuildMeResponse, GuildPublicResponse, PlayerState,
  VirtualFail
} from '@nxt/core';
import { guildData, onlineGuildChat, unlockData } from '@nxt/data';
import { bestDefense } from '../src/virtual/social';

const content = defaultContent();
const OPEN = unlockData.features.find(f => f.id === content.arena.feature)!.stage;
const CLEARED = Math.max(OPEN, guildData.createMinStage, 40);

let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-virtual-social-test',
        main: './test/virtual-social-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', VIRTUAL_PLAYERS: '1' },
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' },
            { name: 'GUILD', class_name: 'GuildActor' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' },
            { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'LADDER', class_name: 'ArenaLadder' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'GuildActor', 'WorldBoss', 'SeasonLeaderboard', 'ArenaLadder'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-virtual-social-test', database_id: 'nxt-virtual-social-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-virtual-social-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

// Tiện ích

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return out;
}

const state = async (name: string): Promise<PlayerState> => (await (await server.fetch(`/state?name=${name}`)).json()) as PlayerState;
const action = (body: AdminVirtualActionBody) => post<AdminVirtualActionResponse>('/action', body);
const call = <T>(id: string, m: string, ...args: unknown[]) => post<T>(`/call?id=${id}&m=${m}`, { args });
const db = <T>(sql: string, ...params: unknown[]) => post<T[]>('/db', { sql, params });
const pub = async (gid: string) => (await (await server.fetch(`/route/guild/${gid}`, { headers: { 'X-Player': 'viewer' } })).json()) as GuildPublicResponse;
const gems = (s: PlayerState) => s.items['kimcuong'] ?? 0;

const people = (batch: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `v_${batch}_${i + 1}`, name: `Ảo ${batch.toUpperCase()}${i + 1}` }));

async function seed(batch: string, n: number, gems = 100) {
  const players = people(batch, n);
  await post('/seed', { players, batch, cleared: CLEARED, gems });
  return players.map(p => p.id);
}

interface Watch {
  result: unknown;
  got: Record<string, GuildChatMessage[]>;
  hello: Record<string, number>;
}

// Ca thử

describe('người chơi ảo: bang và chat', () => {
  let ids: string[] = [];
  let guilds: string[] = [];
  const members = new Map<string, string[]>();

  it('50 người ảo lập 4 bang, chia đều người; phí lập bang trừ trong state (thiếu thì bù phần thiếu)', async () => {
    ids = await seed('a', 50);
    const res = await post<{ guilds: string[]; failed: VirtualFail[] }>('/join', { ids, opt: { newGuilds: 4, batch: 'a' } });
    expect(res.failed).toEqual([]);
    expect(res.guilds).toHaveLength(4);
    guilds = res.guilds;
    const vg = await db<{ guild_id: string; batch: string }>('SELECT guild_id, batch FROM virtual_guilds ORDER BY guild_id');
    expect(vg.map(r => r.guild_id).sort()).toEqual([...guilds].sort());
    const rows = await db<{ id: string; guild_id: string }>("SELECT id, guild_id FROM virtual_players WHERE batch = 'a'");
    expect(rows.every(r => guilds.includes(r.guild_id))).toBe(true);
    let total = 0;
    const names = new Set<string>();
    for (const g of guilds) {
      const info = (await pub(g)).guild;
      names.add(info.name);
      total += info.memberCount;
      expect(info.memberCount).toBeGreaterThanOrEqual(12);
      expect(info.memberCount).toBeLessThanOrEqual(13);
      members.set(g, info.members.map(m => m.playerId));
      const leader = info.members.find(m => m.role === 'leader')!;
      expect(leader.playerId).toMatch(/^v_a_/);
      const ls = await state(leader.playerId);
      expect(ls.guild.id).toBe(g);
      expect(gems(ls)).toBe(100 + (guildData.createCost[0]!.qty - 100) - guildData.createCost[0]!.qty);
    }
    expect(total).toBe(50);
    expect(names.size).toBe(4);
    const locks = await db<{ n: number }>("SELECT COUNT(*) AS n FROM guild_players WHERE player_id LIKE 'v_a_%'");
    expect(locks[0]!.n).toBe(50);
  });

  it('50 người nói cùng lúc: mỗi tin lưu và phát, socket mỗi bang nhận đủ; câu đã thay {hero}, {name}', async () => {
    const expectN = Object.fromEntries(guilds.map(g => [g, members.get(g)!.length]));
    const w = await post<Watch>('/chat-watch', { guilds, expect: expectN, run: { action: { action: 'chat', target: { batch: 'a' } } } });
    const r = w.result as AdminVirtualActionResponse;
    expect(r.failed).toEqual([]);
    expect(r.done).toBe(50);
    for (const g of guilds) {
      expect(w.got[g]!.length).toBe(members.get(g)!.length);
      expect(new Set(w.got[g]!.map(m => m.playerId))).toEqual(new Set(members.get(g)));
      for (const m of w.got[g]!) expect(m.text).not.toMatch(/\{hero\}|\{name\}/);
    }
    const acted = await db<{ n: number }>("SELECT COUNT(*) AS n FROM virtual_players WHERE batch = 'a' AND last_act_at > 0");
    expect(acted[0]!.n).toBe(50);
  });

  it('50 lệnh postAs song song vào một bang đều lưu và phát; lọc từ cấm; nói thay đúng câu; người ngoài, người thật bị từ chối', async () => {
    const g = guilds[0]!;
    const ms = members.get(g)!;
    const calls = Array.from({ length: 50 }, (_, i) => ({ guildId: g, id: ms[i % ms.length]!, text: `tin số ${i + 1}` }));
    const w = await post<Watch>('/chat-watch', { guilds: [g], expect: { [g]: 50 }, run: { postAs: calls } });
    const res = w.result as { ok: boolean; error?: string }[];
    expect(res.filter(x => x.ok)).toHaveLength(50);
    expect(w.got[g]!.map(m => m.text).sort()).toEqual(calls.map(c => c.text).sort());
    // Mở lại: tin đã lưu trong chat_msg (hello trả tin gần nhất).
    const again = await post<Watch>('/chat-watch', { guilds: [g], expect: {} });
    expect(again.hello[g]).toBeGreaterThanOrEqual(50 + ms.length);

    const bad = onlineGuildChat.banned.find(b => /^[a-z]+$/.test(b)) ?? 'fuck';
    const masked = await call<{ ok: boolean; message?: GuildChatMessage }>(g, 'postAs', ms[0], '', '', `trận này ${bad} thật`);
    expect(masked.ok).toBe(true);
    expect(masked.message!.text).toBe(`trận này ${'*'.repeat(bad.length)} thật`);
    expect(await call(g, 'postAs', ms[0], '', '', 'x'.repeat(onlineGuildChat.maxLen + 1))).toMatchObject({ ok: false });
    expect(await call(g, 'postAs', 'v_khong_co', '', '', 'chào')).toMatchObject({ ok: false });
    expect(await call(g, 'postAs', 'nguoi-that', '', '', 'chào')).toMatchObject({ ok: false });

    const say = await post<Watch>('/chat-watch', {
      guilds: [g], expect: { [g]: 1 }, run: { action: { action: 'chat', target: { ids: [ms[1]!] }, text: 'Bang mình đánh boss lúc 8 giờ nhé' } }
    });
    expect((say.result as AdminVirtualActionResponse).done).toBe(1);
    expect(say.got[g]![0]).toMatchObject({ playerId: ms[1], text: 'Bang mình đánh boss lúc 8 giờ nhé' });
    // Chủ đề lạ thì báo, không nói.
    const odd = await action({ action: 'chat', target: { ids: [ms[1]!] }, topic: 'khong_co' });
    expect(odd.done).toBe(0);
    expect(odd.notes[0]).toMatch(/Không có chủ đề/);
  });

  it('lệnh admin: lập bang (tên trùng thêm số), vào bang, rời bang (chờ rejoinHours mới vào lại)', async () => {
    const [b1, b2, b3] = await seed('b', 3, 1000);
    const made = await action({ action: 'guild_create', target: { ids: [b1!, b2!] }, guildName: 'Bang Thử Ảo' });
    expect(made.failed).toEqual([]);
    expect(made.done).toBe(2);
    const gids = await db<{ guild_id: string; name: string }>(
      "SELECT v.guild_id AS guild_id, g.name AS name FROM virtual_players v JOIN guilds g ON g.id = v.guild_id WHERE v.id IN (?1, ?2) ORDER BY v.id", b1, b2);
    expect(gids.map(x => x.name).sort()).toEqual(['Bang Thử Ảo', 'Bang Thử Ảo 2']);
    expect(gems(await state(b1!))).toBe(1000 - guildData.createCost[0]!.qty);
    const g1 = gids[0]!.guild_id;
    const join = await action({ action: 'guild_join', target: { ids: [b3!] }, guildId: g1 });
    expect(join).toMatchObject({ done: 1, failed: [] });
    expect((await state(b3!)).guild.id).toBe(g1);
    const left = await action({ action: 'guild_leave', target: { ids: [b3!] } });
    expect(left).toMatchObject({ done: 1, failed: [] });
    expect((await state(b3!)).guild.id).toBe('');
    expect((await db<{ guild_id: string }>('SELECT guild_id FROM virtual_players WHERE id = ?1', b3))[0]!.guild_id).toBe('');
    const back = await action({ action: 'guild_join', target: { ids: [b3!] }, guildId: g1 });
    expect(back.done).toBe(0);
    expect(back.failed[0]!.error).toMatch(/chờ/);
    // Người đã ở bang thì không lập bang mới.
    expect((await action({ action: 'guild_create', target: { ids: [b1!] } })).failed[0]!.error).toMatch(/đang ở một bang/i);
  });

  it('virtualLeave: bang chủ ảo trao cho người thật cống hiến nhiều nhất; bang chỉ còn người ảo thì giải tán sạch; gọi lại không lỗi', async () => {
    const [gHand, gDis] = [guilds[1]!, guilds[2]!];
    // Hai người thật vào bang gHand, người thứ hai cống hiến nhiều hơn.
    await post('/seed', { players: [{ id: 'real-1', name: 'Thật Một' }, { id: 'real-2', name: 'Thật Hai' }], batch: 'x', cleared: CLEARED, gems: 0, virtual: false });
    for (const p of ['real-1', 'real-2']) {
      const r = await post<GuildMeResponse>('/route/guild/join', { guildId: gHand }, { 'X-Player': p });
      expect(r.guild?.id).toBe(gHand);
    }
    expect(await call<{ ok: boolean }>(gHand, 'contribute', 'op-real-2', 'real-2', 50, Date.now())).toMatchObject({ ok: true });
    const leaderH = (await pub(gHand)).guild.members.find(m => m.role === 'leader')!.playerId;
    const hand = await call<{ ok: boolean; dissolved?: boolean; handedTo?: string }>(gHand, 'virtualLeave', leaderH);
    expect(hand).toEqual({ ok: true, dissolved: false, handedTo: 'real-2' });
    const infoH = (await pub(gHand)).guild;
    expect(infoH.leaderName).toBe('Thật Hai');
    expect(infoH.members.some(m => m.playerId === leaderH)).toBe(false);
    expect((await state('real-2')).guild.role).toBe('leader');
    expect(await db('SELECT guild_id FROM virtual_guilds WHERE guild_id = ?1', gHand)).toEqual([]);
    expect((await state(leaderH)).guild.id).toBe('');
    expect(await call(gHand, 'virtualLeave', leaderH)).toEqual({ ok: true, dissolved: false });
    // Người ảo thường rời bang có người thật: như leave.
    const plain = infoH.members.find(m => m.playerId.startsWith('v_'))!.playerId;
    expect(await call(gHand, 'virtualLeave', plain)).toEqual({ ok: true, dissolved: false });

    // gDis chỉ có người ảo: bang chủ rời thì giải tán, mọi thành viên được gỡ liên kết, D1 sạch.
    const ms = (await pub(gDis)).guild.members;
    const leaderD = ms.find(m => m.role === 'leader')!.playerId;
    await db('INSERT INTO guild_applications (guild_id, player_id, name, power, stage, at) VALUES (?1, ?2, ?3, 1, 1, ?4)', gDis, 'real-3', 'Đơn', Date.now());
    const dis = await call<{ ok: boolean; dissolved?: boolean }>(gDis, 'virtualLeave', leaderD);
    expect(dis).toEqual({ ok: true, dissolved: true });
    for (const t of ['guilds WHERE id', 'guild_players WHERE guild_id', 'guild_applications WHERE guild_id', 'virtual_guilds WHERE guild_id', 'virtual_players WHERE guild_id']) {
      expect(await db(`SELECT 1 FROM ${t} = ?1`, gDis), t).toEqual([]);
    }
    for (const m of ms) {
      const s = await state(m.playerId);
      expect(s.guild.id).toBe('');
      // Giải tán không phạt chờ (người rời là leaderD thì có leftAt).
      if (m.playerId !== leaderD) expect(s.guild.leftAt ?? 0).toBe(0);
    }
    expect(await call(gDis, 'virtualLeave', leaderD)).toEqual({ ok: true, dissolved: false });
    expect(await call(gDis, 'virtualLeave', ms[1]!.playerId)).toEqual({ ok: true, dissolved: false });
    // Chọn người sau giải tán: cột guild_id theo khóa D1.
    const after = await action({ action: 'chat', target: { ids: [ms[1]!.playerId] } });
    expect(after.failed[0]!.error).toMatch(/Chưa vào bang/);
  });

  it('set_defense đặt đội mạnh nhất; arena_fight trừ vé, leo bậc thang (hạng state khớp ladder); hết vé thì dừng và ghi notes', async () => {
    const who = members.get(guilds[3]!)!.slice(0, 3);
    const def = await action({ action: 'set_defense', target: { ids: who } });
    expect(def).toMatchObject({ done: 3, failed: [] });
    const s0 = await state(who[0]!);
    expect(s0.lineups.defense).toEqual(bestDefense(s0, content));
    expect(s0.lineups.defense.length).toBe(Math.min(content.campaign.teamSize, Object.keys(s0.heroes).length));

    const before = await Promise.all(who.map(async id => arenaView(await state(id), { now: Date.now(), content }).tickets));
    const fight = await action({ action: 'arena_fight', target: { ids: who }, count: 2 });
    expect(fight.failed).toEqual([]);
    expect(fight.done).toBe(3);
    expect(fight.notes.join(' ')).toMatch(/Đã đánh 6 trận/);
    // Đấu trường là bậc thang ở ArenaLadder; mỗi người một ghế, hạng trong state khớp ladder.
    const ranks: number[] = [];
    for (const [i, id] of who.entries()) {
      const s = await state(id);
      expect(arenaView(s, { now: Date.now(), content }).tickets).toBe(before[i]! - 2);
      expect(s.arena.history).toHaveLength(2);
      const seats = await (await server.fetch(`/seats?name=${id}`)).json() as { me: { rank: number } };
      expect(seats.me.rank).toBeGreaterThan(0);
      expect(s.arena.rank).toBe(seats.me.rank);
      ranks.push(seats.me.rank);
    }
    expect(new Set(ranks).size).toBe(3);
    expect(await (await server.fetch('/ladder-check')).json()).toEqual([]);
    const all = await action({ action: 'arena_fight', target: { ids: [who[0]!] }, count: 10 });
    expect(all.failed).toEqual([]);
    expect(all.notes.join(' ')).toMatch(/hết vé sau \d+ trận/);
    expect(arenaView(await state(who[0]!), { now: Date.now(), content }).tickets).toBe(0);
  }, 120_000);

  it('friend_invite gửi lời mời tới người thật, người không có thẻ báo không thấy (thử đủ ở friends.test.ts); guild_war_signup không gắn Bang chiến thì trả notes (thử đủ ở guildwar.test.ts)', async () => {
    const inv = await action({ action: 'friend_invite', target: { ids: [ids[0]!] }, toPlayerId: 'real-1' });
    expect(inv).toMatchObject({ action: 'friend_invite', done: 1, failed: [] });
    expect(await db('SELECT player_id FROM friend_invites WHERE to_id = ?1', 'real-1')).toEqual([{ player_id: ids[0]! }]);
    const none = await action({ action: 'friend_invite', target: { ids: [ids[0]!] }, toPlayerId: 'khong-co-ai' });
    expect(none).toMatchObject({ done: 0, failed: [] });
    expect(none.notes.join(' ')).toMatch(/Không tìm thấy người chơi khong-co-ai/);
    expect((await action({ action: 'guild_war_signup', target: { batch: 'a' } })).notes).toEqual(['Máy chủ chưa gắn Bang chiến']);
    expect((await action({ action: 'chat', target: { ids: ['v_khong_co'] } })).failed).toEqual([{ id: 'v_khong_co', error: 'Không phải người ảo' }]);
  });

  it('lịch tự chạy: tắt thì không làm gì; bật thì bang có người ảo nói và người ảo đánh Đấu trường', async () => {
    await post('/config', { enabled: false, chatPerHour: 60, arenaPerDay: 1 });
    expect(await post('/tick', {})).toMatchObject({ chats: 0, fights: 0, skipped: expect.stringMatching(/tắt/) });
    await post('/config', { enabled: true, chatPerHour: 60, arenaPerDay: 1 });
    const live = guilds.filter((_, i) => i !== 2);
    const before = await post<Watch>('/chat-watch', { guilds: live, expect: {} });
    const actBefore = await db<{ id: string; last_act_at: number }>('SELECT id, last_act_at FROM virtual_players');
    const t = await post<{ chats: number; fights: number; skipped?: string }>('/tick', {});
    expect(t.skipped).toBeUndefined();
    // 60 câu mỗi giờ là 10 câu mỗi bang mỗi lượt, bang còn người ảo: guilds[0], [1] (đã trao), [3]; cộng bang của lô b.
    expect(t.chats).toBeGreaterThanOrEqual(30);
    expect(t.fights).toBeGreaterThan(0);
    const after = await post<Watch>('/chat-watch', { guilds: live, expect: {} });
    expect(live.reduce((n, g) => n + after.hello[g]! - before.hello[g]!, 0)).toBeGreaterThanOrEqual(30);
    const actAfter = new Map((await db<{ id: string; last_act_at: number }>('SELECT id, last_act_at FROM virtual_players')).map(r => [r.id, r.last_act_at]));
    expect(actBefore.filter(r => actAfter.get(r.id)! > r.last_act_at).length).toBeGreaterThanOrEqual(t.chats);
  }, 120_000);
});
