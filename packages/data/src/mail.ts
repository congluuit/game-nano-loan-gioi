// Đăng nhập, hộp thư, giftcode: số liệu ở login.json, mail.json, codes.json; chữ thư ở text/mail.vi.json.
// File này chỉ ép kiểu, tra bảng, băm mã và kiểm tra; luật nhận ở @nxt/core reducers/login.ts, reducers/mail.ts.
import loginJson from './login.json';
import mailJson from './mail.json';
import codesJson from './codes.json';
import mailTextJson from './text/mail.vi.json';
import type { Reward } from './items';

/** Một ngày trong lịch đăng nhập. hero: tặng tướng (đã có thì đổi ra mảnh như gacha trùng); pick: chọn 1 tướng trong danh sách. */
export interface LoginDayDef {
  day: number;
  reward: Reward;
  hero?: string;
  pick?: string[];
}

export interface LoginData {
  /** 7 ngày đầu (ngày 1 đến 7, mỗi ngày đăng nhập nhận một ô, không cần liên tục). */
  week: LoginDayDef[];
  /** Lịch tháng 28 ngày, lặp lại sau ngày 28. */
  month: LoginDayDef[];
}

/**
 * Điều kiện gửi thư hệ thống: always (mọi save), stage (đã qua ải), date (từ from tới trước until). Ngày giờ ghi ISO có múi giờ,
 * ví dụ "2026-12-01T05:00:00+07:00"; người chơi không mở game trong khoảng đó thì không nhận.
 */
export type MailTrigger =
  | { kind: 'always' }
  | { kind: 'stage'; stage: number }
  | { kind: 'date'; from: string; until?: string };

/** Thư hệ thống sinh tại client (chưa có server). Chữ ở text/mail.vi.json theo id. Mỗi id gửi một lần mỗi save. */
export interface SystemMailDef {
  id: string;
  reward: Reward;
  trigger: MailTrigger;
}

export interface MailData {
  /** Thư hết hạn sau số ngày này kể từ lúc gửi (chưa nhận thì mất thưởng). */
  expireDays: number;
  /** Số thư tối đa trong hộp; đầy thì bỏ thư cũ nhất đã nhận, rồi thư cũ nhất. */
  maxInbox: number;
  system: SystemMailDef[];
}

/** Giftcode offline: chỉ lưu bản băm (codeHash) của mã đã chuẩn hóa. Nhập đúng thì gửi một thư kèm reward, mỗi save một lần. */
export interface CodeDef {
  /** Id thư sinh ra, cũng là khóa chữ trong text/mail.vi.json. */
  id: string;
  hash: string;
  reward: Reward;
  /** Hết hạn nhập (chuỗi ISO), không có là vĩnh viễn. */
  until?: string;
}

export interface CodesData { codes: CodeDef[] }

export interface MailText { title: string; body: string }

export const loginData = loginJson as unknown as LoginData;
export const mailData = mailJson as unknown as MailData;
export const codesData = codesJson as unknown as CodesData;
export const mailText: Readonly<Record<string, MailText>> = mailTextJson as unknown as Record<string, MailText>;

/** Chữ của thư theo id; thiếu thì dùng id làm tiêu đề. */
export function mailTextOf(id: string): MailText {
  return mailText[id] ?? { title: id, body: '' };
}

/** Chuẩn hóa mã người chơi nhập: bỏ khoảng trắng, viết hoa. */
export function normalizeCode(code: string): string {
  return code.replace(/\s+/g, '').toUpperCase();
}

/** Băm FNV-1a 32 bit của mã đã chuẩn hóa, 8 chữ số hex. Chỉ để mã không nằm trần trong bản build, không phải bảo mật. */
export function codeHash(code: string): string {
  const s = normalizeCode(code);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Bảng tra để kiểm tra dữ liệu thư: vật phẩm có thật, tướng gacha có thật và bậc của tướng, ải cuối, chữ thư. */
export interface MailRefs {
  itemOrder: readonly string[];
  heroOrder: readonly string[];
  heroes: Readonly<Record<string, { rarity: string }>>;
  maxStage: number;
  text?: Readonly<Record<string, MailText>>;
}

const isPosInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;
const isTime = (s: unknown): s is string => typeof s === 'string' && !Number.isNaN(Date.parse(s));

/**
 * Lỗi dữ liệu đăng nhập, thư, giftcode (rỗng là hợp lệ): lịch 7 và 28 ngày đánh số liền, ô nào cũng có quà, vật phẩm và tướng
 * có thật, ô pick chỉ gồm SSR không trùng, trigger hợp lệ, hash 8 chữ số hex không trùng, mỗi id thư và mã có chữ.
 */
export function validateMail(login: LoginData, mail: MailData, codes: CodesData, refs: MailRefs): string[] {
  const errors: string[] = [];
  const items = new Set(refs.itemOrder);
  const heroIds = new Set(refs.heroOrder);
  const text = refs.text ?? mailText;
  const checkReward = (where: string, reward: Reward) => {
    if (!Array.isArray(reward)) { errors.push(`${where}: reward phải là danh sách`); return; }
    for (const r of reward) {
      if (!items.has(r.item)) errors.push(`${where}: không có vật phẩm ${r.item}`);
      if (!isPosInt(r.qty)) errors.push(`${where}: số lượng ${r.item} phải nguyên dương, đang là ${r.qty}`);
    }
  };

  const checkDays = (name: string, days: LoginDayDef[], len: number) => {
    if (days.length !== len) errors.push(`login.${name} phải có ${len} ngày, đang có ${days.length}`);
    days.forEach((d, i) => {
      const where = `login.${name} ngày ${d.day}`;
      if (d.day !== i + 1) errors.push(`login.${name}[${i}] phải là ngày ${i + 1}, đang là ${d.day}`);
      checkReward(where, d.reward);
      if (d.hero !== undefined && !heroIds.has(d.hero)) errors.push(`${where}: không có tướng ${d.hero}`);
      if (d.pick !== undefined) {
        if (d.hero !== undefined) errors.push(`${where}: không được có cả hero và pick`);
        if (!Array.isArray(d.pick) || d.pick.length < 2) errors.push(`${where}: pick cần ít nhất 2 tướng`);
        else {
          if (new Set(d.pick).size !== d.pick.length) errors.push(`${where}: pick trùng tướng`);
          for (const h of d.pick) {
            if (!heroIds.has(h)) errors.push(`${where}: không có tướng ${h}`);
            else if (refs.heroes[h]?.rarity !== 'SSR') errors.push(`${where}: ${h} không phải SSR`);
          }
        }
      }
      if (Array.isArray(d.reward) && d.reward.length === 0 && d.hero === undefined && d.pick === undefined) errors.push(`${where}: ô trống`);
    });
  };
  checkDays('week', login.week, 7);
  checkDays('month', login.month, 28);

  if (!isPosInt(mail.expireDays)) errors.push('mail.expireDays phải nguyên dương');
  if (!isPosInt(mail.maxInbox)) errors.push('mail.maxInbox phải nguyên dương');

  const ids = new Set<string>();
  const useId = (id: string) => {
    if (typeof id !== 'string' || id.length === 0) { errors.push('thư thiếu id'); return; }
    if (ids.has(id)) errors.push(`trùng id thư ${id}`);
    ids.add(id);
    if (!text[id]?.title) errors.push(`thư ${id} chưa có chữ trong text/mail.vi.json`);
  };
  for (const m of mail.system) {
    useId(m.id);
    checkReward(`thư ${m.id}`, m.reward);
    const t = m.trigger;
    if (t?.kind === 'stage') {
      if (!isPosInt(t.stage) || t.stage > refs.maxStage) errors.push(`thư ${m.id}: ải ${t.stage} ngoài 1 đến ${refs.maxStage}`);
    } else if (t?.kind === 'date') {
      if (!isTime(t.from)) errors.push(`thư ${m.id}: from không phải ngày giờ ISO`);
      if (t.until !== undefined && (!isTime(t.until) || Date.parse(t.until) <= Date.parse(t.from))) errors.push(`thư ${m.id}: until phải là ngày giờ sau from`);
    } else if (t?.kind !== 'always') errors.push(`thư ${m.id}: trigger không hợp lệ`);
  }

  const hashes = new Set<string>();
  for (const c of codes.codes) {
    useId(c.id);
    checkReward(`mã ${c.id}`, c.reward);
    if (Array.isArray(c.reward) && c.reward.length === 0) errors.push(`mã ${c.id}: không có quà`);
    if (typeof c.hash !== 'string' || !/^[0-9a-f]{8}$/.test(c.hash)) errors.push(`mã ${c.id}: hash phải là 8 chữ số hex thường`);
    else if (hashes.has(c.hash)) errors.push(`mã ${c.id}: trùng hash ${c.hash}`);
    hashes.add(c.hash);
    if (c.until !== undefined && !isTime(c.until)) errors.push(`mã ${c.id}: until không phải ngày giờ ISO`);
  }
  return errors;
}
