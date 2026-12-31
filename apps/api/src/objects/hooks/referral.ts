// Hook Tuyển Dụng Nội Bộ và Đi Làm Lại.
//   prepare: comeback_call điền ext.comeback.target (thẻ của bạn bè hay người cùng bang; null là không gọi được).
//   publish: - người có người giới thiệu: ải (theo nấc) hay đã nạp đổi thì gửi referral_invitee (mức tuyệt đối) cho người mời;
//            - comeback_call thành công: gửi comeback_called cho người vắng;
//            - vừa quay lại và có người gọi: gửi comeback_back cho từng người gọi.
// Mốc đã gửi nằm ở bảng referral_mark của PlayerActor. Ghi mốc trước khi gửi để vòng mời khép kín không gọi nhau mãi, gửi hỏng thì
// trả mốc cũ để lệnh sau gửi lại.
import type { Command, PlayerState } from '@nxt/core';
import { MOCK_FRIEND_PREFIX, referralData } from '@nxt/data';
import { FriendsDb } from '../../friends/store';
import { ReferralDb } from '../../referral/store';
import type { CmdHook, HookEnv } from './types';

/** Báo thêm mỗi chừng này ải để danh sách của người mời không quá cũ. */
const STAGE_STEP = 10;

const hasDb = (h: HookEnv): boolean => !!(h.env as { DB?: unknown }).DB;

export function progressLevel(state: PlayerState): string {
  const stage = state.campaign.cleared;
  const marks = [...referralData.steps.map(s => s.stage ?? 0), referralData.totalStage].filter(s => s > 0 && stage >= s);
  return `${Math.max(0, Math.floor(stage / STAGE_STEP) * STAGE_STEP, ...marks)}:${state.entitlements.paid > 0 ? 1 : 0}`;
}

function markTable(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS referral_mark (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
  return {
    get: (k: string): string => sql.exec<{ v: string }>('SELECT v FROM referral_mark WHERE k = ?', k).toArray()[0]?.v ?? '',
    put: (k: string, v: string): void => { sql.exec('INSERT OR REPLACE INTO referral_mark (k, v) VALUES (?, ?)', k, v); }
  };
}

async function send(h: HookEnv, to: string, cmd: Command): Promise<boolean> {
  try {
    const res = await h.env.PLAYER.get(h.env.PLAYER.idFromName(to)).system(cmd);
    if (!res.ok) console.warn(`${cmd.kind} ${to}: ${res.error}`);
    return res.ok;
  } catch (e) {
    console.error(`${cmd.kind} ${to}`, e);
    return false;
  }
}

async function pushProgress(after: PlayerState, h: HookEnv): Promise<void> {
  const by = after.referral?.by;
  if (!by || by.id.startsWith(MOCK_FRIEND_PREFIX)) return;
  const mark = markTable(h.sql);
  const level = progressLevel(after);
  const old = mark.get('progress');
  if (old === level) return;
  // Không còn dòng D1 là người mời đã xóa tài khoản: gửi sẽ dựng lại state trống của họ.
  const row = await new ReferralDb(h.env.DB, h.now).row(h.playerId);
  mark.put('progress', level);
  if (!row) return;
  const ok = await send(h, row.owner_id, {
    kind: 'referral_invitee', from: h.playerId, name: after.profile.name, at: row.at, stage: after.campaign.cleared,
    paid: after.entitlements.paid > 0, counted: row.counted === 1
  });
  if (!ok) mark.put('progress', old);
}

async function pushReturn(after: PlayerState, h: HookEnv): Promise<void> {
  const back = after.comeback?.returned;
  if (!back) return;
  const mark = markTable(h.sql);
  const old = mark.get('returned');
  if (old === String(back.at)) return;
  mark.put('returned', String(back.at));
  const friends = new FriendsDb(h.env.DB, h.now);
  let failed = false;
  for (const to of back.callers) {
    if (to.startsWith(MOCK_FRIEND_PREFIX) || !(await friends.card(to))) continue;
    if (!(await send(h, to, { kind: 'comeback_back', from: h.playerId, name: after.profile.name, at: back.at }))) failed = true;
  }
  if (failed) mark.put('returned', old);
}

export const referralHook: CmdHook = {
  name: 'referral',

  async prepare(cmd, state, h) {
    if (cmd.kind !== 'comeback_call' || !hasDb(h)) return undefined;
    const none = { comeback: { target: null } };
    if (typeof cmd.to !== 'string' || !cmd.to || cmd.to === h.playerId) return none;
    const db = new FriendsDb(h.env.DB, h.now);
    const card = await db.card(cmd.to);
    if (!card) return none;
    let known = await db.isFriend(h.playerId, cmd.to);
    if (!known && state.guild.id) {
      const other = await h.env.PLAYER.get(h.env.PLAYER.idFromName(cmd.to)).peekState();
      known = other.guild.id === state.guild.id;
    }
    return known ? { comeback: { target: { id: cmd.to, name: card.name, lastSeen: card.last_seen } } } : none;
  },

  async publish(cmd, _before, after, _result, h) {
    if (!hasDb(h)) return;
    await pushProgress(after, h);
    await pushReturn(after, h);
    if (cmd.kind === 'comeback_call' && !cmd.to.startsWith(MOCK_FRIEND_PREFIX)) {
      await send(h, cmd.to, { kind: 'comeback_called', from: h.playerId, name: after.profile.name, at: h.now });
    }
  }
};
