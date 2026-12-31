// Hook của: mã quà do admin tạo trong D1 (bảng giftcodes, giftcode_redeems; admin/giftcodes.ts).
//   prepare: redeem_code tra mã trong D1 (còn hạn, còn lượt, tài khoản chưa dùng), giữ chỗ ngay (reserveRedeem, một batch) rồi đưa
//            ctx.ext.giftcode. Mã không có trong D1 thì không đưa gì, core dùng bảng mã băm offline (codes.json) như cũ.
//   publish: lệnh thành công bằng mã đã giữ thì không ghi gì thêm; chưa giữ (dự phòng) thì ghi lượt dùng như cũ.
//   reject:  lệnh bị từ chối mà prepare đã giữ chỗ thì trả lại lượt.
// Chỗ đã giữ nhớ theo đối tượng HookEnv của một lần chạy lệnh (PlayerActor.command dùng cùng một h cho prepare, publish, reject).
// PlayerActor không chạy prepare cho cmdId đã chạy (core.seen), nên lệnh gửi lại không giữ thêm lượt.
import { normalizeCode } from '@nxt/data';
import type { CmdHook, HookEnv } from './types';
import { GIFTCODE_RE, checkGiftcode, recordRedeem, releaseRedeem, reserveRedeem } from '../../admin/giftcodes';
import { roleOwner } from '../../account/roles';

const held = new WeakMap<HookEnv, string>();

export const giftcodeHook: CmdHook = {
  name: 'giftcode',
  async prepare(cmd, _state, h) {
    if (cmd.kind !== 'redeem_code' || typeof cmd.code !== 'string') return undefined;
    const code = normalizeCode(cmd.code);
    if (!GIFTCODE_RE.test(code)) return undefined;
    const userId = await roleOwner(h.env.DB, h.playerId).catch(() => h.playerId);
    const giftcode = await checkGiftcode(h.env.DB, code, h.playerId, h.now, userId);
    if (!giftcode || 'error' in giftcode) return giftcode ? { giftcode } : undefined;
    if (await reserveRedeem(h.env.DB, code, h.playerId, userId, h.serverId, h.now)) {
      held.set(h, code);
      return { giftcode };
    }
    // Người khác vừa lấy lượt cuối hoặc tài khoản vừa dùng ở nhân vật khác: đọc lại để báo đúng lý do.
    const again = await checkGiftcode(h.env.DB, code, h.playerId, h.now, userId);
    return { giftcode: again && 'error' in again ? again : { code, error: 'Mã này hết lượt rồi, người khác nhanh tay hơn' } };
  },
  async publish(cmd, _before, _after, result, h) {
    if (cmd.kind !== 'redeem_code') return;
    const code = result.meta?.['giftcode'];
    const mine = held.get(h);
    held.delete(h);
    if (mine && mine !== code) await releaseRedeem(h.env.DB, mine, h.playerId);
    if (typeof code !== 'string' || mine === code) return;
    await recordRedeem(h.env.DB, code, h.playerId, h.now, await roleOwner(h.env.DB, h.playerId).catch(() => h.playerId));
  },
  async reject(cmd, _state, _error, h) {
    const mine = held.get(h);
    if (cmd.kind !== 'redeem_code' || !mine) return;
    held.delete(h);
    await releaseRedeem(h.env.DB, mine, h.playerId);
  }
};
