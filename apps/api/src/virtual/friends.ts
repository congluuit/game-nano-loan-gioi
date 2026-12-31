// Người chơi ảo, phần Bạn bè. Người ảo đi đúng đường của người thật: lời mời, nhận lời qua
// friends/store.ts (cùng luật trần, chặn, hạn như routes/friends.ts), tướng trợ giúp và tặng Tim bằng lệnh core qua PlayerActor.command.
//   - virtualInviteTo: mỗi người ảo gửi lời mời tới một người (mã hay playerId); người nhận là người ảo thì tự nhận luôn.
//   - virtualAutoAccept: route request gọi khi người được mời là người ảo (dev, staging): người ảo nhận ngay.
//   - virtualSetHelpers: đặt tướng trợ giúp là tướng mạnh nhất (helperSlots theo thẻ tháng) bằng friend_set_helpers.
//   - virtualFriendsAfterCreate: players.ts gọi sau khi tạo lô: đặt tướng trợ giúp, tùy chọn friendTo thì mời người thật đó.
//   - tickFriends: virtual/tick.ts gọi mỗi lượt: nhận lời mời còn treo của người ảo, tặng Tim cho bạn chưa tặng hôm nay.
//   - friendLeftovers: players.ts checkVirtualLeftovers gọi: dòng bạn bè ở cột thứ hai (friend_id, to_id...) nhắc người ảo đã xóa.
// Xóa người ảo gỡ dòng bạn bè qua PlayerActor.wipe (friends/store.ts removeFriendRows).
import { defaultContent, heroInput, isVirtualId, monthlyActive, playerCodexBonus } from '@nxt/core';
import type { PlayerState, VirtualFail } from '@nxt/core';
import { helperSlots } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import type { Env } from '../env';
import { FriendsDb, sentToday } from '../friends/store';
import { virtualBlocked } from './gate';
import { eachLimit, touchVirtual, virtualCmd } from './social';
import type { VirtualHookResult, VirtualRow } from './social-hooks';

/** Trần một lượt cron. */
export const TICK_MAX_ACCEPTS = 40;
export const TICK_MAX_HEARTS = 40;
const TICK_MAX_HEART_PEOPLE = 12;
const POOL = 6;

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const playerStub = (env: Env, id: string) => env.PLAYER.get(env.PLAYER.idFromName(id));

async function peek(env: Env, id: string): Promise<PlayerState | null> {
  try {
    return await playerStub(env, id).peekState();
  } catch {
    return null;
  }
}

/** Tướng trợ giúp nên đặt: n tướng sở hữu mạnh nhất (lực chiến một mình). */
export function bestHelpers(state: PlayerState, n: number): string[] {
  const content = defaultContent();
  const codex = playerCodexBonus(state, content);
  return Object.keys(state.heroes)
    .filter(id => content.sim.heroes[id])
    .map(id => {
      let p = 0;
      try { p = teamPower([heroInput(state, id, 0, content, codex)], content.sim); } catch { p = 0; }
      return { id, p };
    })
    .sort((a, b) => b.p - a.p || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, n))
    .map(x => x.id);
}

export async function virtualSetHelpers(env: Env, ids: readonly string[], now: number): Promise<{ done: number; failed: VirtualFail[] }> {
  const failed: VirtualFail[] = [];
  let done = 0;
  await eachLimit(ids, POOL, async id => {
    const s = await peek(env, id);
    if (!s) {
      failed.push({ id, error: 'không đọc được state' });
      return;
    }
    const heroIds = bestHelpers(s, helperSlots(monthlyActive(s, now)));
    const same = (s.friends?.helpers ?? []).join(',') === heroIds.join(',');
    if (!heroIds.length || same) {
      if (same) done++;
      return;
    }
    const r = await virtualCmd(env, id, { kind: 'friend_set_helpers', heroIds }, s);
    if (r.ok) done++;
    else failed.push({ id, error: `Tướng trợ giúp: ${r.error}` });
  });
  return { done, failed };
}

/** Người ảo toId nhận lời mời của fromId ngay (chỉ khi người ảo đang bật). */
export async function virtualAutoAccept(env: Env, fromId: string, toId: string, now: number): Promise<boolean> {
  if (!isVirtualId(toId) || virtualBlocked(env)) return false;
  try {
    const res = await new FriendsDb(env.DB, now).accept(toId, fromId);
    if (!res.ok) console.warn(`virtual ${toId} nhận lời ${fromId}: ${res.error}`);
    return res.ok;
  } catch (e) {
    console.warn(`virtual ${toId} nhận lời ${fromId}: ${errText(e)}`);
    return false;
  }
}

/** Mỗi người ảo trong rows gửi lời mời kết bạn tới to (mã hay playerId). */
export async function virtualInviteTo(env: Env, rows: VirtualRow[], to: string | undefined, now: number): Promise<VirtualHookResult> {
  const out: VirtualHookResult = { done: 0, failed: [], notes: [] };
  const want = (to ?? '').trim();
  if (!want) {
    out.notes.push('Thiếu mã hay id người nhận lời mời');
    return out;
  }
  const db = new FriendsDb(env.DB, now);
  const target = await db.resolve(want);
  if (!target) {
    out.notes.push(`Không tìm thấy người chơi ${want} (người đó cần mở game một lần để có mã)`);
    return out;
  }
  let friends = 0;
  await eachLimit(rows, POOL, async r => {
    try {
      await db.ensure(r.id, async () => playerStub(env, r.id).peekState());
      const res = await db.request(r.id, target);
      if (!res.ok) {
        out.failed.push({ id: r.id, error: res.error });
        return;
      }
      out.done++;
      if (res.friends) friends++;
      else if (isVirtualId(target.player_id) && (await virtualAutoAccept(env, r.id, target.player_id, now))) friends++;
    } catch (e) {
      out.failed.push({ id: r.id, error: errText(e) });
    }
  });
  out.notes.push(`${out.done} người ảo đã mời ${target.name} (${target.code})${friends ? `, ${friends} người đã thành bạn` : ''}`);
  return out;
}

/** Sau khi tạo lô: đặt tướng trợ giúp; friendTo có thì mời người đó. */
export async function virtualFriendsAfterCreate(env: Env, created: readonly string[], friendTo: string | undefined, now: number): Promise<VirtualFail[]> {
  if (!created.length) return [];
  const failed: VirtualFail[] = [];
  const h = await virtualSetHelpers(env, created, now);
  // Lỗi tướng trợ giúp chỉ ghi log (người ảo vẫn dùng được), lỗi mời trả về failed.
  for (const f of h.failed) console.warn(`virtual ${f.id ?? ''}: ${f.error}`);
  if (friendTo?.trim()) {
    const rows = (await env.DB.prepare('SELECT id, name, batch FROM virtual_players WHERE id IN (SELECT value FROM json_each(?1))')
      .bind(JSON.stringify(created)).all<{ id: string; name: string; batch: string }>()).results;
    const res = await virtualInviteTo(env, rows.map(r => ({ ...r, guildId: '' })), friendTo, now);
    failed.push(...res.failed);
    if (!res.done) failed.push({ error: `Mời kết bạn: ${res.notes.join('; ')}` });
  }
  return failed;
}

/** Nhận lời mời còn hạn gửi tới người ảo. */
async function acceptPending(env: Env, now: number): Promise<number> {
  const db = new FriendsDb(env.DB, now);
  const rows = (await env.DB.prepare(`SELECT player_id AS from_id, to_id FROM friend_invites
      WHERE at >= ?1 AND to_id IN (SELECT id FROM virtual_players) ORDER BY at LIMIT ?2`)
    .bind(db.inviteCutoff, TICK_MAX_ACCEPTS).all<{ from_id: string; to_id: string }>()).results;
  let n = 0;
  for (const r of rows) {
    try {
      const res = await db.accept(r.to_id, r.from_id);
      if (res.ok) n++;
      else await db.decline(r.to_id, r.from_id); // đầy hay đã chặn: bỏ lời mời để lượt sau không thử lại mãi
    } catch (e) {
      console.warn(`virtual tick nhận lời ${r.to_id}: ${errText(e)}`);
    }
  }
  return n;
}

/** Người ảo tặng Tim cho bạn chưa tặng hôm nay (người lâu chưa làm gì trước). */
async function sendHearts(env: Env, now: number): Promise<number> {
  const people = (await env.DB.prepare(`SELECT v.id AS id FROM virtual_players v
      WHERE EXISTS (SELECT 1 FROM friends f WHERE f.player_id = v.id) ORDER BY v.last_act_at ASC, v.id LIMIT ?1`)
    .bind(TICK_MAX_HEART_PEOPLE).all<{ id: string }>()).results.map(r => r.id);
  if (!people.length) return 0;
  const db = new FriendsDb(env.DB, now);
  let budget = TICK_MAX_HEARTS;
  let sent = 0;
  const acted: string[] = [];
  for (const id of people) {
    if (budget <= 0) break;
    let s = await peek(env, id);
    if (!s) continue;
    const done = sentToday(s, now);
    const todo = (await db.friendIds(id)).filter(f => !done.has(f));
    let any = false;
    for (const to of todo) {
      if (budget <= 0) break;
      budget--;
      const r = await virtualCmd(env, id, { kind: 'friend_heart_send', to }, s);
      if (!r.ok) {
        console.warn(`virtual tick Tim ${id} tới ${to}: ${r.error}`);
        break;
      }
      sent++;
      any = true;
      s = (await peek(env, id)) ?? s;
    }
    if (any) acted.push(id);
  }
  await touchVirtual(env, acted, now);
  return sent;
}

export async function tickFriends(env: Env, now: number): Promise<{ accepted: number; hearts: number }> {
  const accepted = await acceptPending(env, now).catch(e => {
    console.error(`virtual tick nhận lời lỗi: ${errText(e)}`);
    return 0;
  });
  const hearts = await sendHearts(env, now).catch(e => {
    console.error(`virtual tick Tim lỗi: ${errText(e)}`);
    return 0;
  });
  return { accepted, hearts };
}

/** Dòng bạn bè nhắc người ảo đã xóa ở cột thứ hai (cột player_id do dò rác chung quét). */
export async function friendLeftovers(env: Env): Promise<string[]> {
  const cols: Array<[string, string]> = [
    ['friends', 'friend_id'], ['friend_invites', 'to_id'], ['friend_blocks', 'blocked_id'], ['friend_reports', 'target_id'],
    ['borrow_offers', 'owner_id']
  ];
  const res = await env.DB.batch(cols.map(([t, c]) => env.DB.prepare(
    `SELECT COUNT(*) AS n FROM ${t} WHERE ${c} LIKE 'v\\_%' ESCAPE '\\' AND ${c} NOT IN (SELECT id FROM virtual_players)`
  )));
  const out: string[] = [];
  cols.forEach(([t, c], i) => {
    const n = Number((res[i]?.results?.[0] as { n?: number } | undefined)?.n ?? 0);
    if (n > 0) out.push(`D1 ${t}.${c}: ${n} dòng v_* (của người ảo đã xóa)`);
  });
  return out;
}
