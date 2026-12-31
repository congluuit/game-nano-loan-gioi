// Điều khoản, chính sách riêng tư, tuổi. Số liệu ở @nxt/data legal.ts (bản điều khoản
// hiện hành, tuổi tối thiểu), văn bản
// accept_legal { version, birthYear }:
//   - version phải đúng bản hiện hành (content.legal.version): client cũ gửi bản cũ thì từ chối, tải lại game là thấy bản mới.
//   - birthYear là số nguyên, không ở tương lai, không cũ hơn oldestAge; tuổi (năm nay giờ Việt Nam trừ năm sinh) dưới minAge thì
//     từ chối và không lưu gì.
//   - Năm sinh đã khai rồi (state.legal.birthYear khác 0) thì không đổi được qua lệnh này: đồng ý lại bản mới phải gửi đúng năm cũ.
//     Chặn việc khai lại cho qua tuổi; khai nhầm thì hỗ trợ sửa.
//   - Đã đồng ý đúng bản này rồi thì từ chối (không ghi đè at).
//   - Thành công: legal = { version, at: ctx.now, birthYear }. Không thưởng, không trừ gì.
// Màn hiện cổng khi legalNeedsAccept(state, content) đúng (bản đã đồng ý cũ hơn bản hiện hành).
import { checkBirthYear } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import { EMPTY_RESULT } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState } from '../state';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

/** Người chơi phải đồng ý (lại) điều khoản: chưa đồng ý bản nào hoặc bản đã đồng ý cũ hơn bản hiện hành. */
export function legalNeedsAccept(state: PlayerState, content: Pick<GameContent, 'legal'>): boolean {
  return state.legal.version < content.legal.version;
}

export function acceptLegal(state: PlayerState, cmd: Cmd<'accept_legal'>, ctx: Ctx): ApplyResult {
  const d = ctx.content.legal;
  if (!isInt(cmd.version) || cmd.version !== d.version) return fail('Điều khoản đã có bản mới, tải lại trò chơi để đọc bản mới');
  if (state.legal.version === d.version) return fail('Bạn đã đồng ý bản điều khoản này rồi');
  if (!isInt(cmd.birthYear)) return fail('Năm sinh không hợp lệ');
  const prev = state.legal.birthYear;
  if (prev !== 0 && cmd.birthYear !== prev) return fail('Năm sinh đã khai trước đó, muốn sửa thì liên hệ hỗ trợ');
  const check = checkBirthYear(cmd.birthYear, ctx.now, d);
  if (check === 'invalid') return fail('Năm sinh không hợp lệ');
  if (check === 'under') return fail(`Trò chơi dành cho người từ ${d.minAge} tuổi`);
  return ok({ ...state, legal: { version: d.version, at: ctx.now, birthYear: cmd.birthYear } }, EMPTY_RESULT);
}
