// Tên Durable Object thế giới dò lại khi xóa sạch một cụm.
// Sổ world_objects chỉ có, lại có thể thiếu dòng (lỗi D1 lúc ghi chỉ log), nên ngoài sổ còn dựng lại mọi tên một cụm có thể
// đã dùng, từ ngày fromDay (onlineServers.ops.legacyFrom, hay ngày mở máy chủ đầu tiên của cụm nếu muộn hơn) tới hôm nay:
//   - BOARD: mọi BOARD_IDS, mọi kỳ có ngày nằm trong khoảng (boardPeriod theo từng ngày game), cộng dòng board_periods của cụm;
//   - WORLD_BOSS `wb:<ngày>` mỗi ngày; SUMMIT `summit:<thứ Hai>` mỗi tuần;
//   - LADDER và GUILD_WAR_HUB `main`; WORLD_CHAT `room:<n>` từ 1 tới onlineWorldChat.maxRooms.
// GuildWarActor `gw:<warId>` lấy từ GuildWarHub.opsWarIds(), bang `g:<id>` từ D1 guilds của cụm (wipe-plan.ts gom). Tên đều qua
// worldName(cụm, ...). Tên chưa từng có DO thì xóa chỉ để lại bia mộ (vài byte), Dò rác vào DO đó ra 0.
import { dayKey } from '@nxt/core';
import { BOARD_IDS, economy, onlineWorldChat, summitWeekOf } from '@nxt/data';
import { boardName, boardPeriod, gameDayStart, worldBossName, worldName } from '../../names';
import { LADDER_NAME } from '../../arena/ladder';
import { HUB_NAME } from '../../guildwar/schedule';
import { actorName } from '../../summit/schedule';
import { worldRoomName } from '../../chat/core';
import type { WorldNs } from '../world-objects';

const DAY_MS = 86_400_000;
/** Trần số ngày dò (phòng ngày legacyFrom sai làm vòng lặp quá dài). */
const MAX_DAYS = 800;

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Một DO cần xóa hay dò: `NS|tên đầy đủ`. */
export type ObjKey = `${OpsNs}|${string}`;
export type OpsNs = WorldNs | 'PLAYER' | 'DIRECT_CHAT' | 'GUILD_PARTY';

export const objKey = (ns: OpsNs, name: string): ObjKey => `${ns}|${name}`;

export function parseObjKey(k: string): { ns: OpsNs; name: string } {
  const i = k.indexOf('|');
  return { ns: k.slice(0, i) as OpsNs, name: k.slice(i + 1) };
}

/** Các ngày game từ fromDay tới ngày của now (gồm cả hai đầu). fromDay sai thì chỉ hôm nay. */
export function gameDays(fromDay: string, now: number): string[] {
  const today = dayKey(now, economy.daily);
  const start = DAY_RE.test(fromDay) && fromDay <= today ? fromDay : today;
  const out: string[] = [];
  let t = Date.parse(`${start}T00:00:00Z`);
  for (let i = 0; i < MAX_DAYS; i++) {
    const d = new Date(t).toISOString().slice(0, 10);
    out.push(d);
    if (d >= today) break;
    t += DAY_MS;
  }
  return out;
}

/** Tên DO dò lại của cụm worldId. periods: dòng board_periods của cụm. */
export function legacyNames(worldId: string, fromDay: string, now: number, periods: ReadonlyArray<{ board: string; period: string }> = []): ObjKey[] {
  const out = new Set<ObjKey>();
  const add = (ns: WorldNs, name: string) => out.add(objKey(ns, worldName(worldId, name)));
  add('GUILD_WAR_HUB', HUB_NAME);
  add('LADDER', LADDER_NAME);
  for (let n = 1; n <= Math.max(1, onlineWorldChat.maxRooms); n++) out.add(objKey('WORLD_CHAT', worldRoomName(worldId, n)));
  const boardKeys = new Set<string>();
  for (const day of gameDays(fromDay, now)) {
    const mid = gameDayStart(day) + 3_600_000;
    add('WORLD_BOSS', worldBossName(day));
    add('SUMMIT', actorName(summitWeekOf(mid)));
    for (const b of BOARD_IDS) boardKeys.add(boardName(b, boardPeriod(b, mid)));
  }
  for (const b of BOARD_IDS) boardKeys.add(boardName(b, boardPeriod(b, now)));
  for (const p of periods) {
    if ((BOARD_IDS as readonly string[]).includes(p.board) && p.period) boardKeys.add(`${p.board}:${p.period}`);
  }
  for (const k of boardKeys) add('BOARD', k);
  return [...out];
}
