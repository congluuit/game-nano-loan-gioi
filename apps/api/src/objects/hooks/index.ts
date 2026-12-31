// Danh sách hook của PlayerActor theo thứ tự chạy.
import type { CmdResult, Command, PlayerState, ServerExt } from '@nxt/core';
import type { CmdHook, HookEnv } from './types';
import { battleHook } from './battle';
import { leaderboardHook } from './leaderboard';
import { arenaHook } from './arena';
import { worldBossHook } from './worldboss';
import { guildHook } from './guild';
import { giftcodeHook } from './giftcode';
import { analyticsHook } from './analytics';
import { friendsHook } from './friends';
import { chatHook } from './chat';
import { guildWarHook } from './guildwar';
import { summitHook } from './summit';
import { roleHook } from './role';
import { accountHook } from './account';
import { eventsHook } from './events';
import { stageTeamsHook } from './stage-teams';
import { referralHook } from './referral';
import { ugcHook } from './ugc';
import { duelHook } from './duel';
import { marketHook } from './market';
import { piecesHook } from './pieces';
import { dormHook } from './dorm';

export type { CmdHook, HookEnv } from './types';

// analytics chạy cuối để ghi cả việc các hook khác đã làm; lỗi của nó không chặn ai.
export const HOOKS: readonly CmdHook[] = [battleHook, leaderboardHook, arenaHook, worldBossHook, guildHook, giftcodeHook, friendsHook, chatHook, guildWarHook, summitHook, roleHook, accountHook, eventsHook, stageTeamsHook, referralHook, ugcHook, duelHook, marketHook, piecesHook, dormHook, analyticsHook];

export async function prepareHooks(cmd: Command, state: PlayerState, h: HookEnv): Promise<ServerExt | undefined> {
  let ext: ServerExt | undefined;
  for (const hook of HOOKS) {
    if (!hook.prepare) continue;
    try {
      const part = await hook.prepare(cmd, state, h);
      if (part) ext = { ...ext, ...part };
    } catch (e) {
      console.error(`hook ${hook.name} prepare`, e);
    }
  }
  return ext;
}

export async function publishHooks(cmd: Command, before: PlayerState, after: PlayerState, result: CmdResult, h: HookEnv): Promise<void> {
  for (const hook of HOOKS) {
    if (!hook.publish) continue;
    try {
      await hook.publish(cmd, before, after, result, h);
    } catch (e) {
      console.error(`hook ${hook.name} publish`, e);
    }
  }
}

export async function rejectHooks(cmd: Command, state: PlayerState, error: string, h: HookEnv): Promise<void> {
  for (const hook of HOOKS) {
    if (!hook.reject) continue;
    try {
      await hook.reject(cmd, state, error, h);
    } catch (e) {
      console.error(`hook ${hook.name} reject`, e);
    }
  }
}
