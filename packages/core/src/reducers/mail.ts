// Hộp thư và giftcode offline. Số liệu ở @nxt/data mail.ts (ctx.content.mail, ctx.content.codes), chữ thư
// lấy bằng mailTextOf lúc gửi rồi chép vào thư, nên đổi chữ trong data không đổi thư đã gửi.
// deliverMail chạy sau mỗi lệnh thành công (apply): gửi thư hệ thống đủ điều kiện, dọn thư hết hạn, giữ hộp trong maxInbox.
// Thư có thưởng nhận một lần (claim_mail, claim_all_mail); quá expiresAt thì mất thưởng. Giftcode chỉ lưu bản băm (codeHash).
import { codeHash, mailTextOf, mergeReward, normalizeCode } from '@nxt/data';
import type { MailTrigger, Reward } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx } from '../ctx';
import type { GameEvent } from '../events';
import type { Mail, MailState, PlayerState } from '../state';
import { grant } from './items';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

export interface MailView extends Mail {
  /** Đã quá expiresAt (thư chưa nhận thì mất thưởng). */
  expired: boolean;
  /** Số ngày còn lại, làm tròn lên (0 khi đã hết hạn). */
  daysLeft: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Mã dài hơn thế này chắc chắn sai, khỏi băm. */
const CODE_MAX_LEN = 32;

/** Số thứ tự trong id `m<seq>` (thư lạ trả 0), để xếp các thư gửi cùng lúc. */
const seqOf = (m: Mail): number => Number(/^m(\d+)$/.exec(m.id)?.[1] ?? 0);

/** Hộp thư cho UI: mới nhất trước (cùng lúc thì thư gửi sau trước), bỏ thư đã hết hạn. */
export function mailInbox(state: PlayerState, now: number): MailView[] {
  return state.mail.inbox
    .map(m => ({ ...m, expired: now >= m.expiresAt, daysLeft: Math.max(0, Math.ceil((m.expiresAt - now) / DAY_MS)) }))
    .filter(m => !m.expired)
    .sort((a, b) => b.at - a.at || seqOf(b) - seqOf(a));
}

/** Thư còn thưởng, chưa nhận, chưa hết hạn. */
const claimable = (m: Mail, now: number): boolean => !m.claimed && m.reward.length > 0 && now < m.expiresAt;

/** Số thư còn thưởng chưa nhận, chưa hết hạn (chấm đỏ). */
export function mailUnclaimed(state: PlayerState, now: number): number {
  return state.mail.inbox.filter(m => claimable(m, now)).length;
}

/** Thư mới id `m<seq+1>`, hết hạn sau expireDays ngày. Trả nhánh mail mới (thư thêm vào cuối hộp). */
export function addMail(mail: MailState, source: string, title: string, body: string, reward: Reward, ctx: Ctx): { mail: MailState; id: string } {
  const seq = mail.seq + 1;
  const id = `m${seq}`;
  const m: Mail = {
    id, source, title, body, reward: reward.map(r => ({ item: r.item, qty: r.qty })),
    at: ctx.now, expiresAt: ctx.now + ctx.content.mail.expireDays * DAY_MS, claimed: false
  };
  return { mail: { ...mail, seq, inbox: [...mail.inbox, m] }, id };
}

/** Thời điểm của chuỗi ISO trong data; hỏng thì NaN (validateMail bắt). */
const timeOf = (iso: string): number => Date.parse(iso);

function triggerMet(t: MailTrigger, state: PlayerState, now: number): boolean {
  switch (t.kind) {
    case 'always': return true;
    case 'stage': return state.campaign.cleared >= t.stage;
    case 'date': return now >= timeOf(t.from) && (t.until === undefined || now < timeOf(t.until));
    default: return false;
  }
}

/**
 * Gửi các thư hệ thống (ctx.content.mail.system) đủ điều kiện mà chưa gửi, dọn thư hết hạn, giữ hộp trong maxInbox
 * (bỏ thư đã nhận cũ nhất trước, rồi thư cũ nhất). Gọi sau mỗi lệnh thành công; không có gì đổi thì trả đúng state vào.
 * Điều kiện đọc thẳng state (ải đã qua, giờ) nên không cần sự kiện; save cũ đã qua ải mốc vẫn nhận thư.
 */
export function deliverMail(state: PlayerState, _events: readonly GameEvent[], ctx: Ctx): PlayerState {
  const cfg = ctx.content.mail;
  const now = ctx.now;
  const due = cfg.system.filter(d => !state.mail.delivered.includes(d.id) && triggerMet(d.trigger, state, now));
  const hasExpired = state.mail.inbox.some(m => now >= m.expiresAt);
  if (due.length === 0 && !hasExpired && state.mail.inbox.length <= cfg.maxInbox) return state;

  let mail: MailState = hasExpired ? { ...state.mail, inbox: state.mail.inbox.filter(m => now < m.expiresAt) } : state.mail;
  for (const d of due) {
    const text = mailTextOf(d.id);
    mail = addMail(mail, d.id, text.title, text.body, d.reward, ctx).mail;
  }
  if (due.length > 0) mail = { ...mail, delivered: [...mail.delivered, ...due.map(d => d.id)] };
  if (mail.inbox.length > cfg.maxInbox) mail = { ...mail, inbox: trimInbox(mail.inbox, cfg.maxInbox) };
  return { ...state, mail };
}

/** Bỏ bớt thư cho vừa max: thư đã nhận cũ nhất trước, rồi thư cũ nhất. Giữ thứ tự còn lại. */
function trimInbox(inbox: readonly Mail[], max: number): Mail[] {
  const oldest = (a: Mail, b: Mail) => a.at - b.at || seqOf(a) - seqOf(b);
  const order = [...inbox.filter(m => m.claimed).sort(oldest), ...inbox.filter(m => !m.claimed).sort(oldest)];
  const drop = new Set(order.slice(0, inbox.length - max).map(m => m.id));
  return inbox.filter(m => !drop.has(m.id));
}

const mailClaimed = (n: number): GameEvent => ({ type: 'mail_claimed', n });

export function claimMail(state: PlayerState, cmd: Cmd<'claim_mail'>, ctx: Ctx): ApplyResult {
  if (typeof cmd.id !== 'string') return fail('claim_mail cần id thư');
  const m = state.mail.inbox.find(x => x.id === cmd.id);
  if (!m) return fail('Không tìm thấy thư này');
  if (ctx.now >= m.expiresAt) return fail('Thư đã hết hạn, quà bay màu rồi');
  if (m.claimed) return fail('Thư này đã nhận quà rồi');
  if (m.reward.length === 0) return fail('Thư này không kèm quà');
  const reward = mergeReward(m.reward);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const inbox = state.mail.inbox.map(x => (x.id === m.id ? { ...x, claimed: true } : x));
  return ok({ ...granted.state, mail: { ...state.mail, inbox } }, { reward, cost: [], meta: { count: 1 }, events: [mailClaimed(1)] });
}

/** Nhận tất cả: gộp thưởng mọi thư còn nhận được, cộng một lần. meta.count là số thư đã nhận. */
export function claimAllMail(state: PlayerState, _cmd: Cmd<'claim_all_mail'>, ctx: Ctx): ApplyResult {
  const list = state.mail.inbox.filter(m => claimable(m, ctx.now));
  if (list.length === 0) return fail('Không còn thư nào có quà để nhận');
  const reward = mergeReward(list.flatMap(m => m.reward));
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const ids = new Set(list.map(m => m.id));
  const inbox = state.mail.inbox.map(x => (ids.has(x.id) ? { ...x, claimed: true } : x));
  return ok({ ...granted.state, mail: { ...state.mail, inbox } }, {
    reward, cost: [], meta: { count: list.length }, events: [mailClaimed(list.length)]
  });
}

/**
 * Giftcode offline: chuẩn hóa, băm, so codes.json; còn hạn và chưa nhập thì gửi một thư (nguồn là id mã) kèm thưởng.
 * Thưởng nằm trong thư, không cộng thẳng (reward của kết quả rỗng). meta.mail là id thư mới, meta.code là id mã.
 */
export function redeemCode(state: PlayerState, cmd: Cmd<'redeem_code'>, ctx: Ctx): ApplyResult {
  if (typeof cmd.code !== 'string') return fail('Nhập mã quà tặng');
  const norm = normalizeCode(cmd.code);
  if (norm.length === 0) return fail('Nhập mã quà tặng');
  const ext = ctx.ext?.giftcode;
  if (ext && normalizeCode(ext.code) === norm) return redeemAdminCode(state, norm, ext, ctx);
  const hash = norm.length <= CODE_MAX_LEN ? codeHash(norm) : '';
  const def = ctx.content.codes.codes.find(c => c.hash === hash);
  if (!def) return fail('Mã không đúng, kiểm tra lại từng chữ nhé');
  if (def.until !== undefined && !(ctx.now < timeOf(def.until))) return fail('Mã này hết hạn rồi');
  if (state.mail.redeemed.includes(def.id)) return fail('Mã này đã dùng rồi, mỗi người một lần thôi');
  const text = mailTextOf(def.id);
  const added = addMail(state.mail, def.id, text.title, text.body, def.reward, ctx);
  const mail = { ...added.mail, redeemed: [...added.mail.redeemed, def.id] };
  return ok({ ...state, mail }, { reward: [], cost: [], meta: { mail: added.id, code: def.id } });
}

/** Mã admin (D1) đã dùng ghi vào mail.redeemed với tiền tố này, mã offline ghi id trong codes.json. */
export const ADMIN_CODE_PREFIX = 'gc:';

/**
 * Mã quà do admin tạo: server đã tra D1 ở hook prepare (apps/api objects/hooks/giftcode.ts) và đưa ctx.ext.giftcode.
 * ext có error (hết hạn, hết lượt, đã tắt, tài khoản đã dùng) thì từ chối bằng câu đó; không thì gửi một thư nguồn 'giftcode'.
 * meta.giftcode là mã đã chuẩn hóa để hook publish ghi lượt dùng.
 */
function redeemAdminCode(state: PlayerState, norm: string, ext: NonNullable<NonNullable<Ctx['ext']>['giftcode']>, ctx: Ctx): ApplyResult {
  if ('error' in ext) return fail(ext.error);
  const key = ADMIN_CODE_PREFIX + norm;
  if (state.mail.redeemed.includes(key)) return fail('Mã này đã dùng rồi, mỗi người một lần thôi');
  if (!Array.isArray(ext.reward) || ext.reward.length === 0) return fail('Mã này không kèm quà');
  for (const r of ext.reward) {
    if (!ctx.content.items[r.item]) return fail(`Không có vật phẩm ${r.item}`);
    if (!isInt(r.qty) || r.qty <= 0) return fail(`Số lượng ${r.item} không hợp lệ: ${r.qty}`);
  }
  const title = ext.title?.trim() || `Quà mã ${norm}`;
  const body = `Mã ${norm} đổi được chỗ quà này. Bấm nhận trước khi thư hết hạn nhé.`;
  const added = addMail(state.mail, 'giftcode', title, body, mergeReward(ext.reward), ctx);
  const mail = { ...added.mail, redeemed: [...added.mail.redeemed, key] };
  return ok({ ...state, mail }, { reward: [], cost: [], meta: { mail: added.id, code: key, giftcode: norm } });
}

/** Dev: gửi thẳng một thư (mặc định 100 kim cương) để thử hộp thư. */
export function devMail(state: PlayerState, cmd: Cmd<'dev_mail'>, ctx: Ctx): ApplyResult {
  if (!ctx.dev) return fail('Lệnh dev_mail chỉ chạy ở bản dev');
  if (cmd.title !== undefined && typeof cmd.title !== 'string') return fail('dev_mail: title phải là chuỗi');
  const reward = cmd.reward ?? [{ item: 'kimcuong', qty: 100 }];
  if (!Array.isArray(reward)) return fail('dev_mail cần danh sách thưởng');
  for (const r of reward) {
    if (!ctx.content.items[r.item]) return fail(`Không có vật phẩm ${r.item}`);
    if (!isInt(r.qty) || r.qty < 0) return fail(`Số lượng ${r.item} không hợp lệ: ${r.qty}`);
  }
  const added = addMail(state.mail, 'dev', cmd.title || 'Thư thử', 'Thư gửi từ bảng dev.', mergeReward(reward), ctx);
  return ok({ ...state, mail: added.mail }, { reward: [], cost: [], meta: { mail: added.id } });
}

/** Thư server (system_mail) ghi vào mail.delivered với tiền tố này; chỉ giữ SERVER_MAIL_KEEP id gần nhất để mảng không phình. */
export const SERVER_MAIL_PREFIX = 'srv:';
export const SERVER_MAIL_KEEP = 300;

/** Thư hệ thống do server gửi (chốt mùa, boss thế giới ngã). Chỉ ctx.system; mailId trùng thì bỏ qua. */
export function systemMail(state: PlayerState, cmd: Cmd<'system_mail'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh system_mail chỉ server gửi');
  if (typeof cmd.mailId !== 'string' || !cmd.mailId || cmd.mailId.length > 80) return fail('system_mail: mailId sai');
  if (typeof cmd.title !== 'string' || typeof cmd.body !== 'string' || typeof cmd.source !== 'string') return fail('system_mail: thiếu chữ');
  if (!Array.isArray(cmd.reward)) return fail('system_mail cần danh sách thưởng');
  for (const r of cmd.reward) {
    if (!ctx.content.items[r.item]) return fail(`Không có vật phẩm ${r.item}`);
    if (!isInt(r.qty) || r.qty < 0) return fail(`Số lượng ${r.item} không hợp lệ: ${r.qty}`);
  }
  if (cmd.expireDays !== undefined && !(isInt(cmd.expireDays) && cmd.expireDays > 0)) return fail('system_mail: expireDays sai');
  const key = SERVER_MAIL_PREFIX + cmd.mailId;
  if (state.mail.delivered.includes(key)) return ok(state, { reward: [], cost: [], meta: { dup: true } });
  const added = addMail(state.mail, cmd.source, cmd.title, cmd.body, mergeReward(cmd.reward), ctx);
  let inbox = added.mail.inbox;
  if (cmd.expireDays !== undefined) {
    const exp = ctx.now + cmd.expireDays * DAY_MS;
    inbox = inbox.map(m => (m.id === added.id ? { ...m, expiresAt: exp } : m));
  }
  const server = state.mail.delivered.filter(d => d.startsWith(SERVER_MAIL_PREFIX));
  const drop = new Set(server.slice(0, Math.max(0, server.length + 1 - SERVER_MAIL_KEEP)));
  const delivered = [...state.mail.delivered.filter(d => !drop.has(d)), key];
  return ok({ ...state, mail: { ...added.mail, inbox, delivered } }, { reward: [], cost: [], meta: { mail: added.id } });
}
