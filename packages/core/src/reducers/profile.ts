// Hồ sơ và cài đặt. Số liệu ở @nxt/data profile.json (profileData).
//   - setProfile: đổi tên (chuẩn NFC, cắt khoảng trắng hai đầu, gộp khoảng trắng giữa, rename.min đến rename.max ký tự, không ký
//     tự điều khiển; lần đầu miễn phí và đánh dấu story.seen RENAME_SEEN, từ lần sau trả rename.cost), chân dung (tướng đã sở
//     hữu), khung (id trong frames đã mở theo frameUnlocked, hoặc rỗng là khung mặc định; khung unlock item mở khi có từ 1
//     vật phẩm đó, không tiêu). Kiểm hết các trường rồi mới trừ.
//   - setSettings: ghi đè từng trường cài đặt hợp lệ (âm lượng 0..1, chất lượng, ngôn ngữ trong profileData.langs, rung, thông
//     báo, giảm chuyển động, bỏ hoạt ảnh tuyệt kỹ trong trận). Một trường sai là từ chối cả lệnh. speed, auto vẫn đi qua
//     set_speed, set_auto.
// Luật thuần (cleanName, nameError, frameOpen) ở @nxt/data profile.ts để màn Hồ sơ dùng chung. profileData đọc thẳng từ @nxt/data vì GameContent chưa có nhánh profile; tham số data để test thay số.
import { cleanName, frameOpen, nameError, profileData, RENAME_SEEN, SEASON_PINS } from '@nxt/data';
import type { FrameDef, ProfileData } from '@nxt/data';
import type { Command, ApplyResult } from '../commands';
import type { Ctx, GameContent } from '../ctx';
import type { PlayerState, Settings } from '../state';
import { vipLevel } from './entitlements';
import { spend } from './items';
import { fail, ok } from './util';

type Cmd<K extends Command['kind']> = Extract<Command, { kind: K }>;

/** Lượt đổi tên kế tiếp có miễn phí không (chưa có story.seen RENAME_SEEN). */
export function renameIsFree(state: PlayerState): boolean {
  return !state.story.seen.includes(RENAME_SEEN);
}

/** Khung đã mở với state này chưa (frameOpen của @nxt/data với ải đã qua, cấp VIP, danh hiệu, vật phẩm đang có). */
export function frameUnlocked(state: PlayerState, frame: FrameDef, content: GameContent): boolean {
  return frameOpen(frame, { cleared: state.campaign.cleared, vip: vipLevel(state, content), titles: state.quests.titles, items: state.items });
}

export function setProfile(state: PlayerState, cmd: Cmd<'set_profile'>, ctx: Ctx, data: ProfileData = profileData): ApplyResult {
  const { name, avatar, frame } = cmd;
  if (name === undefined && avatar === undefined && frame === undefined) return fail('Không có gì để đổi');
  const profile = { ...state.profile };
  let next = state;
  let cost = [] as typeof data.rename.cost;

  if (avatar !== undefined) {
    if (typeof avatar !== 'string' || !Object.prototype.hasOwnProperty.call(state.heroes, avatar)) return fail('Chân dung phải là tướng đã sở hữu');
    profile.avatar = avatar;
  }

  if (frame !== undefined) {
    if (typeof frame !== 'string') return fail('Khung không hợp lệ');
    if (frame === '') profile.frame = '';
    else {
      const def = data.frames.find(f => f.id === frame);
      if (!def) return fail(`Không có khung ${frame}`);
      if (!frameUnlocked(state, def, ctx.content)) return fail(`Chưa mở khung ${def.name}`);
      profile.frame = def.id;
    }
  }

  if (name !== undefined) {
    if (typeof name !== 'string') return fail('Tên không hợp lệ');
    const clean = cleanName(name);
    const err = nameError(clean, data);
    if (err) return fail(err);
    if (clean === state.profile.name) return fail('Tên mới trùng tên cũ');
    if (ctx.ext?.nameTaken) return fail(NAME_TAKEN_ERROR);
    profile.name = clean;
    if (renameIsFree(state)) {
      next = { ...next, story: { ...next.story, seen: [...next.story.seen, RENAME_SEEN] } };
    } else {
      const paid = spend(next, data.rename.cost, ctx);
      if (!paid) return fail('Không đủ kim cương để đổi tên');
      next = paid;
      cost = data.rename.cost;
    }
  }

  return ok({ ...next, profile }, { reward: [], cost });
}

/**
 * Tên đã có nhân vật khác dùng trong cùng cụm (ctx.ext.nameTaken do hook server tra D1 roles, không phân biệt hoa
 * thường; hai người đặt cùng lúc thì người sau nhận lời này vì hook giữ tên trước). name_start và set_profile có name từ chối bằng
 * lời này. Thiếu ext (offline) thì không kiểm.
 */
export const NAME_TAKEN_ERROR = 'Tên này đã có người dùng trong máy chủ, chọn tên khác nhé';

/** story.seen đánh dấu đã qua màn nhập tên đầu game (apps/game NameEntry). */
export const START_NAME_SEEN = 'profile:named';

/** Đặt tên lần đầu ở màn nhập tên: một lần, miễn phí, không đụng RENAME_SEEN nên lần Đổi tên đầu ở Hồ sơ vẫn miễn phí. */
export function nameStart(state: PlayerState, cmd: Cmd<'name_start'>, ctx: Ctx, data: ProfileData = profileData): ApplyResult {
  if (state.story.seen.includes(START_NAME_SEEN)) return fail('Đã đặt tên rồi, đổi tên ở Hồ sơ');
  if (typeof cmd.name !== 'string') return fail('Tên không hợp lệ');
  const clean = cleanName(cmd.name);
  const err = nameError(clean, data);
  if (err) return fail(err);
  if (ctx.ext?.nameTaken) return fail(NAME_TAKEN_ERROR);
  return ok(
    { ...state, profile: { ...state.profile, name: clean }, story: { ...state.story, seen: [...state.story.seen, START_NAME_SEEN] } },
    { reward: [], cost: [] }
  );
}

const QUALITIES: readonly Settings['quality'][] = ['auto', 'high', 'low'];
const FLAGS = ['vibrate', 'notify', 'reduceMotion', 'skipCutin', 'hideStunt'] as const;

export function setSettings(state: PlayerState, cmd: Cmd<'set_settings'>, _ctx: Ctx, data: ProfileData = profileData): ApplyResult {
  const s: Settings = { ...state.settings };
  let touched = false;
  for (const k of ['music', 'sfx'] as const) {
    const v = cmd[k];
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) return fail(`Âm lượng ${k} phải từ 0 đến 1`);
    s[k] = v;
    touched = true;
  }
  if (cmd.quality !== undefined) {
    const q = QUALITIES.find(x => x === cmd.quality);
    if (!q) return fail('Chất lượng phải là auto, high hoặc low');
    s.quality = q;
    touched = true;
  }
  if (cmd.lang !== undefined) {
    if (typeof cmd.lang !== 'string' || !data.langs.includes(cmd.lang)) return fail(`Chưa có ngôn ngữ ${String(cmd.lang)}`);
    s.lang = cmd.lang;
    touched = true;
  }
  for (const k of FLAGS) {
    const v = cmd[k];
    if (v === undefined) continue;
    if (typeof v !== 'boolean') return fail(`Cài đặt ${k} phải là bật hoặc tắt`);
    s[k] = v;
    touched = true;
  }
  if (cmd.homeSeason !== undefined) {
    const p = SEASON_PINS.find(x => x === cmd.homeSeason);
    if (!p) return fail('Mùa phải là auto hoặc một mùa có sẵn');
    s.homeSeason = p;
    touched = true;
  }
  if (!touched) return fail('Không có cài đặt nào để ghi');
  return ok({ ...state, settings: s }, { reward: [], cost: [] });
}
