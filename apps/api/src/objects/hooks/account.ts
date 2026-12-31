// Hook mức tài khoản.
//   publish (mọi lệnh thành công): state.legal của nhân vật có bản điều khoản (accept_legal, role_init kèm legal, hay nhân vật cũ
//     đã đồng ý từ trước đây) mà DO chưa ghi lên tài khoản thì ghi D1 user_legal của tài khoản sở hữu nhân vật (roles.user_id;
//     nhân vật cũ roleId = userId). Nhớ bản đã ghi trong bảng SQLite account_mark của DO nên mỗi bản chỉ tốn một lần ghi D1. POST
//     /v1/roles đọc user_legal để nhân vật sau của tài khoản đã đồng ý sẵn (RoleInit.legal).
//   prepare redeem_code: giftcode chỉ cho một máy chủ (giftcodes.server_id khác rỗng, migration 0022) mà nhân vật ở máy chủ khác thì
//     đưa ctx.ext.giftcode { code, error } để core từ chối. Hook này đứng sau hook giftcode trong HOOKS nên phần ext của nó đè.
//   publish redeem_code thành công bằng mã D1: ghi server_id của nhân vật vào dòng giftcode_redeems vừa ghi (hook giftcode ghi trước).
// Người chơi ảo (v_) bỏ qua.
import { isVirtualId } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { normalizeCode } from '@nxt/data';
import { putUserLegal, roleOwner } from '../../account/roles';
import type { CmdHook, HookEnv } from './types';

const MARK_SCHEMA = 'CREATE TABLE IF NOT EXISTS account_mark (k TEXT PRIMARY KEY, v TEXT NOT NULL)';
const LEGAL_KEY = 'legal';
const CODE_RE = /^[A-Z0-9]{4,32}$/;

/** Ghi tuổi và điều khoản của nhân vật lên tài khoản nếu bản này chưa ghi. Trả true khi đã ghi D1. */
export async function syncLegal(h: HookEnv, state: Pick<PlayerState, 'legal'>): Promise<boolean> {
  const legal = state.legal;
  if (!legal || !(legal.version > 0) || !(legal.birthYear > 0) || isVirtualId(h.playerId) || !h.env.DB) return false;
  h.sql.exec(MARK_SCHEMA);
  const mark = `${legal.version}:${legal.birthYear}`;
  const row = h.sql.exec<{ v: string }>('SELECT v FROM account_mark WHERE k = ?', LEGAL_KEY).toArray()[0];
  if (row?.v === mark) return false;
  const userId = await roleOwner(h.env.DB, h.playerId);
  await putUserLegal(h.env.DB, userId, { birthYear: legal.birthYear, legalVersion: legal.version, acceptedAt: legal.at || h.now });
  h.sql.exec('INSERT OR REPLACE INTO account_mark (k, v) VALUES (?, ?)', LEGAL_KEY, mark);
  return true;
}

export const accountHook: CmdHook = {
  name: 'account',
  async prepare(cmd, _state, h) {
    if (cmd.kind !== 'redeem_code' || typeof cmd.code !== 'string' || !h.env.DB) return undefined;
    const code = normalizeCode(cmd.code);
    if (!CODE_RE.test(code)) return undefined;
    const row = await h.env.DB.prepare('SELECT server_id FROM giftcodes WHERE code = ?1').bind(code).first<{ server_id: string }>();
    const only = row?.server_id ?? '';
    if (!only || only === h.serverId) return undefined;
    return { giftcode: { code, error: 'Mã này không dùng được ở máy chủ của sếp' } };
  },
  async publish(cmd, _before, after, result, h) {
    if (isVirtualId(h.playerId)) return;
    await syncLegal(h, after);
    const code = result.meta?.['giftcode'];
    if (cmd.kind === 'redeem_code' && typeof code === 'string' && h.env.DB) {
      await h.env.DB.prepare('UPDATE giftcode_redeems SET server_id = ?3 WHERE code = ?1 AND player_id = ?2').bind(code, h.playerId, h.serverId).run();
    }
  }
};
