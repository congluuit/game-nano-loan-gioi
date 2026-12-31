// Quà và đặc quyền theo máy chủ trong PlayerActor.
//   serverWelcome(deps): máy chủ deps.serverId có perks.welcome (servers.perks_json, Alpha: 10.000 Kim Cương, 1.000.000 Vàng,
//     100 Phù Thiên Thư, 100 Phù Chiêu Mộ Thường) thì chạy lệnh system_grant { grantId: serverWelcomeGrantId(serverId),
//     source: 'server', reward } qua PlayerCore.system một lần mỗi nhân vật. Chống trùng: grantId trong state (core trả meta.dup) và
//     cờ beta_mark 'welcome' của SQLite DO. Trả true khi vừa cấp (PlayerActor gọi takeApplied rồi publishHooks).
//     PlayerActor.initRole gọi sau role_init; lỗi chỉ ghi log ở PlayerActor.
//   Quà máy chủ thay quà Beta (player-beta.ts): cấp xong đánh dấu beta_mark nên betaWelcome không cấp thêm kể cả khi admin bỏ
//     perks.welcome về sau. Máy chủ không có perks.welcome thì không làm gì (quà khởi đầu theo economy.json như cũ).
//   legacyServerWelcome(deps): nhân vật không qua initRole (nhân vật Alpha có trước đây, roleId = user.id, hay nhân vật cũ tạo
//     bù cho client không gửi X-Role) nhận bù quà máy chủ đúng một lần bằng thư (system_mail, mailId serverWelcomeMailId cố định).
//     Chỉ gửi khi: máy chủ có perks.welcome, chưa có cờ beta_mark 'welcome', state chưa có ROLE_INIT_SEEN (nhân vật tạo qua
//     initRole đã xét quà lúc tạo), chưa nhận quà Beta hay quà máy chủ (grantId trong mail.delivered). Gửi xong đánh dấu beta_mark,
//     nên vẫn giữ luật mỗi nhân vật nhận tối đa một trong hai. Dùng thư thay vì cấp thẳng để người chơi cũ thấy
//     quà, và thư server được giữ khi chuyển save máy (import-local.ts). PlayerActor.betaStep gọi sau betaWelcome, mỗi lần getState.
import { ALPHA_SERVER_ID, BETA_WELCOME_GRANT, ROLE_INIT_SEEN, SYSTEM_GRANT_PREFIX, serverWelcomeGrantId } from '@nxt/core';
import type { Reward } from '@nxt/data';
import type { Env } from '../env';
import { getServer } from '../servers/registry';
import { markWelcomed, welcomed } from './player-beta';
import type { PlayerCore } from './player-core';

export interface ServerWelcomeDeps {
  env: Env;
  core: PlayerCore;
  sql: SqlStorage;
  playerId: string;
  serverId: string;
  now: number;
}

/** Nguồn của lệnh system_grant quà máy chủ (thư, nhật ký trong state). */
export const SERVER_WELCOME_SOURCE = 'server';

/** Hàm thuần: phần quà hợp lệ trong perks.welcome (bỏ dòng hỏng, số lượng nguyên dương). */
export function welcomeReward(raw: unknown): Reward {
  if (!Array.isArray(raw)) return [];
  const out: Reward = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const { item, qty } = r as { item?: unknown; qty?: unknown };
    if (typeof item !== 'string' || !item || typeof qty !== 'number' || !Number.isInteger(qty) || qty <= 0) continue;
    out.push({ item: item as Reward[number]['item'], qty });
  }
  return out;
}

function seed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}

export async function serverWelcome(deps: ServerWelcomeDeps): Promise<boolean> {
  const { env, core, sql, playerId, now } = deps;
  const serverId = deps.serverId || ALPHA_SERVER_ID;
  const server = await getServer(env, serverId);
  const reward = welcomeReward(server?.perks?.welcome);
  if (reward.length === 0) return false;
  const res = core.system({ kind: 'system_grant', grantId: serverWelcomeGrantId(serverId), source: SERVER_WELCOME_SOURCE, reward }, now, seed());
  if (!res.ok) {
    console.error(`server welcome: không cấp quà máy chủ ${serverId} cho ${playerId}: ${res.error}`);
    return false;
  }
  markWelcomed(sql, now);
  if (res.result.meta?.['dup'] === true) {
    core.takeApplied();
    return false;
  }
  return true;
}

/** mailId của thư bù quà máy chủ (mail.delivered giữ SERVER_MAIL_PREFIX + id này). */
export const serverWelcomeMailId = (serverId: string): string => `welcome:${serverId}`;

/** Chữ của thư bù quà máy chủ cho nhân vật cũ. */
export function legacyWelcomeMail(serverName: string): { title: string; body: string } {
  return {
    title: `Quà máy chủ ${serverName}`,
    body: `Cảm ơn bạn đã chơi ở máy chủ ${serverName} từ những ngày đầu. Đây là quà khởi đầu của máy chủ gửi bù cho bạn, mở thư để nhận.`
  };
}

/** true khi vừa gửi thư bù (PlayerActor chạy publishHooks theo core.takeApplied). */
export async function legacyServerWelcome(deps: ServerWelcomeDeps): Promise<boolean> {
  const { env, core, sql, playerId, now } = deps;
  const serverId = deps.serverId || ALPHA_SERVER_ID;
  if (welcomed(sql)) return false;
  const st = core.peek(now);
  if (st.story.seen.includes(ROLE_INIT_SEEN)) return false;
  const got = [BETA_WELCOME_GRANT, serverWelcomeGrantId(serverId)].some(g => st.mail.delivered.includes(SYSTEM_GRANT_PREFIX + g));
  if (got) {
    markWelcomed(sql, now);
    return false;
  }
  const server = await getServer(env, serverId);
  const reward = welcomeReward(server?.perks?.welcome);
  if (reward.length === 0) return false;
  // Giữa lúc đọc máy chủ và lúc chạy lệnh có thể có lần gọi khác chen vào; mailId trong state chặn gửi hai lần.
  if (welcomed(sql)) return false;
  const { title, body } = legacyWelcomeMail(server?.name || serverId);
  const res = core.system({ kind: 'system_mail', mailId: serverWelcomeMailId(serverId), source: SERVER_WELCOME_SOURCE, title, body, reward }, now, seed());
  if (!res.ok) {
    console.error(`server welcome: không gửi được thư quà máy chủ ${serverId} cho ${playerId}: ${res.error}`);
    return false;
  }
  markWelcomed(sql, now);
  if (res.result.meta?.['dup'] === true) {
    core.takeApplied();
    return false;
  }
  return true;
}
