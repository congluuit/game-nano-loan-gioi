// Chuyển save local vào PlayerActor. PlayerActor.importLocal gọi importLocal.
// Chỉ nhận khi state server còn mới: chưa từng chuyển (account.importedAt 0, không thì already_imported) và chưa có tiến độ thật
// (chưa qua ải nào, chưa quay gacha, chưa leo tháp, chưa nạp; không thì server_has_progress). Save qua checkImport của @nxt/core
// (migrate, kẹp theo tiến độ, bỏ phần không tin được, ghi account.importedAt và importFlags), hỏng là invalid. Rồi ghép vài nhánh
// server giữ quyền (bang, điều khoản đã chấp nhận, quyền lợi, thư server đã gửi) và PlayerCore.replace.
// Mọi hàm đồng bộ: DO chạy từng lời gọi một nên đọc state, kiểm, thay không bị lệnh khác chen vào.
import { checkImport, defaultContent, SERVER_MAIL_PREFIX } from '@nxt/core';
import type { GameContent, ImportResponse, PlayerState } from '@nxt/core';
import type { PlayerCore } from './player-core';

/** Lý do state server không nhận chuyển save nữa, null là còn mới. */
export function importBlocked(server: PlayerState): Extract<ImportResponse, { ok: false }> | null {
  if (server.account.importedAt > 0) return { ok: false, error: 'Tài khoản này đã chuyển save rồi', code: 'already_imported' };
  const pulls = Object.values(server.gacha.pulls).reduce((n, x) => n + x, 0);
  const e = server.entitlements;
  if (server.campaign.cleared > 0 || pulls > 0 || server.tower.floor > 0 || e.paid > 0 || Object.keys(e.purchases).length > 0) {
    return { ok: false, error: 'Tài khoản đã có tiến độ trên máy chủ, không chuyển save máy được', code: 'server_has_progress' };
  }
  return null;
}

/** State sau khi chuyển: save đã kiểm, giữ phần server làm chủ của state server hiện tại. */
export function mergeServer(local: PlayerState, server: PlayerState): PlayerState {
  const out: PlayerState = { ...local, guild: server.guild, entitlements: server.entitlements, battle: server.battle };
  // Điều khoản: giữ bản mới hơn (đã chấp nhận trên máy chủ thì không bắt chấp nhận lại).
  if (server.legal.version >= local.legal.version) out.legal = server.legal;
  // Thư server đã gửi (thông báo hàng loạt, quà mã admin) trước lúc chuyển: thêm vào hộp với id mới, giữ khóa đã gửi, đã nhập.
  // Thư hệ thống theo số liệu thì không chép: deliverMail gửi lại theo mail.delivered của save máy.
  const sys = new Set(defaultContent().mail.system.map(d => d.id));
  let seq = local.mail.seq;
  const extra = server.mail.inbox.filter(m => !sys.has(m.source)).map(m => ({ ...m, id: `m${++seq}` }));
  const delivered = [...new Set([...local.mail.delivered, ...server.mail.delivered.filter(d => d.startsWith(SERVER_MAIL_PREFIX))])];
  const redeemed = [...new Set([...local.mail.redeemed, ...server.mail.redeemed.filter(r => !local.mail.redeemed.includes(r))])];
  out.mail = { seq, inbox: [...local.mail.inbox, ...extra], delivered, redeemed };
  return out;
}

export function importLocal(core: PlayerCore, raw: unknown, savedAt: number, now: number, content: GameContent = defaultContent()): ImportResponse {
  const server = core.peek(now);
  const blocked = importBlocked(server);
  if (blocked) return blocked;
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt)) return { ok: false, error: 'savedAt không hợp lệ', code: 'invalid' };
  const r = checkImport(raw, content, now);
  if (!r.ok) return { ok: false, error: r.error, code: 'invalid' };
  const res = core.replace(mergeServer(r.state, server), now);
  return { ok: true, flags: r.flags, hash: res.hash };
}
