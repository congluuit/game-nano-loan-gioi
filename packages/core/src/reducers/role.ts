// Nhiều máy chủ.
//   role_init { serverId, skipTutorial, legal? } (chỉ ctx.system, PlayerActor.initRole gọi một lần khi tạo nhân vật):
//     - ghi ROLE_INIT_SEEN vào story.seen; gọi lặp thì ok kèm meta.dup, không làm gì thêm.
//     - legal (tài khoản đã khai tuổi ở nhân vật trước): kiểm số cơ bản (bản là số nguyên từ 1 tới bản hiện hành, năm sinh qua
//       checkBirthYear) rồi ghi state.legal { version, at: now, birthYear } như accept_legal, không hỏi lại. Bản cũ hơn bản hiện
//       hành vẫn ghi, cổng Điều khoản tự hiện để đồng ý bản mới (legalNeedsAccept). Số hỏng thì từ chối cả lệnh.
//     - skipTutorial (tài khoản đã có nhân vật xong tutorial): tutorialDone true, tutorialStep null, story.seen thêm
//       ROLE_SKIP_TUTORIAL_SEEN, và phát bù quà tutorial bằng đúng số liệu tutorial: giờ treo máy tặng sẵn của bước idle_claim
//       (lùi idle.lastClaimAt tutorialIdleGiftMs như tutorial_idle_gift, đánh dấu TUTORIAL_IDLE_GIFT_KEY để không tặng lại).
//       Đội hình người mới (newbie.json lineup) và hai tướng khởi đầu đã có trong save mới (freshState); đội chiến dịch rỗng thì
//       dựng lại từ newbie.lineup. Tướng khách ải 1-1, 1-2 không thuộc về người chơi nên không có gì để bù. Không đánh dấu
//       START_NAME_SEEN: nhân vật ở máy chủ mới vẫn phải qua màn Xưng danh (startNameNeeded).
//   merge_rename { mergeId, name } (chỉ ctx.system, việc gộp máy chủ gọi cho nhân vật trùng tên trong cụm đích): đặt
//     profile.name = name (đã có hậu tố máy chủ, không kiểm luật tên vì hậu tố có thể vượt độ dài thường), bỏ RENAME_SEEN để lượt
//     đổi tên kế tiếp miễn phí, ghi MERGE_RENAME_PREFIX + mergeId vào story.seen; cùng mergeId gọi lại thì meta.dup.
// Tên duy nhất trong cụm: ctx.ext.nameTaken (hook server tra D1 roles) thì name_start và set_profile đổi tên bị từ chối
// (reducers/profile.ts, NAME_TAKEN_ERROR).
import { checkBirthYear, newbie, RENAME_SEEN } from '@nxt/data';
import type { ApplyResult, Command } from '../commands';
import type { Ctx } from '../ctx';
import type { PlayerState } from '../state';
import { START_NAME_SEEN } from './profile';
import { TUTORIAL_IDLE_GIFT_KEY, tutorialIdleGiftMs } from './story';
import { fail, isInt, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

/** Đánh dấu nhân vật đã khởi tạo (story.seen). */
export const ROLE_INIT_SEEN = 'role:init';
/** Đánh dấu nhân vật được server cho bỏ tutorial lúc tạo (game dùng để bỏ cả bước dạy tính năng nếu muốn). */
export const ROLE_SKIP_TUTORIAL_SEEN = 'role:skip_tutorial';

/**
 * Màn Xưng danh còn phải hiện: chưa đặt tên lần đầu (START_NAME_SEEN), và tutorial chưa xong hoặc nhân vật do role_init tạo
 * (nhân vật bỏ tutorial vẫn phải đặt tên trong máy chủ mới). Save cũ xong tutorial từ trước khi có màn này thì không hỏi.
 */
export function startNameNeeded(state: PlayerState): boolean {
  const seen = state.story.seen;
  if (seen.includes(START_NAME_SEEN)) return false;
  return !state.story.tutorialDone || seen.includes(ROLE_INIT_SEEN);
}

export function roleInit(state: PlayerState, cmd: Cmd<'role_init'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh role_init chỉ server gửi');
  if (typeof cmd.serverId !== 'string' || !cmd.serverId) return fail('role_init: thiếu serverId');
  if (typeof cmd.skipTutorial !== 'boolean') return fail('role_init: skipTutorial phải là true hoặc false');
  if (state.story.seen.includes(ROLE_INIT_SEEN)) return ok(state, { reward: [], cost: [], meta: { dup: true } });

  let next: PlayerState = state;
  const seen = [...state.story.seen, ROLE_INIT_SEEN];
  const meta: Record<string, number | string | boolean> = { serverId: cmd.serverId };

  if (cmd.legal !== undefined) {
    const d = ctx.content.legal;
    const l = cmd.legal;
    if (!l || typeof l !== 'object') return fail('role_init: legal không hợp lệ');
    if (!isInt(l.version) || l.version < 1 || l.version > d.version) return fail('role_init: bản điều khoản không hợp lệ');
    if (!isInt(l.birthYear)) return fail('role_init: năm sinh không hợp lệ');
    const check = checkBirthYear(l.birthYear, ctx.now, d);
    if (check === 'invalid') return fail('role_init: năm sinh không hợp lệ');
    if (check === 'under') return fail(`role_init: trò chơi dành cho người từ ${d.minAge} tuổi`);
    // Nhân vật đã đồng ý bản mới hơn (không xảy ra với nhân vật mới) thì giữ nguyên.
    if (state.legal.version < l.version) next = { ...next, legal: { version: l.version, at: ctx.now, birthYear: l.birthYear } };
    meta['legal'] = l.version;
  }

  if (cmd.skipTutorial && !state.story.tutorialDone) {
    seen.push(ROLE_SKIP_TUTORIAL_SEEN);
    if (!state.story.seen.includes(TUTORIAL_IDLE_GIFT_KEY)) {
      // Như tutorial_idle_gift: lùi mốc tới ít nhất 2 giờ trước now, đã treo lâu hơn thì giữ nguyên.
      const lastClaimAt = Math.min(next.idle.lastClaimAt, ctx.now - tutorialIdleGiftMs(ctx.content));
      meta['giftedMs'] = next.idle.lastClaimAt - lastClaimAt;
      next = { ...next, idle: { ...next.idle, lastClaimAt } };
      seen.push(TUTORIAL_IDLE_GIFT_KEY);
    }
    if (next.lineups.campaign.length === 0) {
      const campaign = newbie.lineup.filter(u => next.heroes[u.heroId]).map(u => ({ heroId: u.heroId, cell: u.cell }));
      next = { ...next, lineups: { ...next.lineups, campaign } };
    }
    meta['skipTutorial'] = true;
    return ok({ ...next, story: { ...next.story, seen, tutorialStep: null, tutorialDone: true } }, { reward: [], cost: [], meta });
  }

  return ok({ ...next, story: { ...next.story, seen } }, { reward: [], cost: [], meta });
}

/** Đánh dấu đã đổi tên do gộp máy chủ (story.seen `merge:<mergeId>`). */
export const MERGE_RENAME_PREFIX = 'merge:';
/** Tên sau gộp tối đa chừng này ký tự (tên thường tối đa rename.max cộng hậu tố máy chủ). */
const MERGE_NAME_MAX = 40;

export function mergeRename(state: PlayerState, cmd: Cmd<'merge_rename'>, ctx: Ctx): ApplyResult {
  if (!ctx.system) return fail('Lệnh merge_rename chỉ server gửi');
  if (typeof cmd.mergeId !== 'string' || !cmd.mergeId || cmd.mergeId.length > 64) return fail('merge_rename: mergeId không hợp lệ');
  const name = typeof cmd.name === 'string' ? cmd.name.trim() : '';
  if (!name || name.length > MERGE_NAME_MAX || /[\u0000-\u001f\u007f]/.test(name)) return fail('merge_rename: tên không hợp lệ');
  const mark = `${MERGE_RENAME_PREFIX}${cmd.mergeId}`;
  if (state.story.seen.includes(mark)) return ok(state, { reward: [], cost: [], meta: { dup: true } });
  const seen = [...state.story.seen.filter(s => s !== RENAME_SEEN), mark];
  return ok(
    { ...state, profile: { ...state.profile, name }, story: { ...state.story, seen } },
    { reward: [], cost: [], meta: { name, freeRename: true } }
  );
}
