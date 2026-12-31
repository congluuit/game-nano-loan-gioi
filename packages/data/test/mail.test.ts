import { describe, expect, it } from 'vitest';
import { codeHash, codesData, heroes, heroOrder, itemOrder, loginData, mailData, mailText, MAX_STAGE, normalizeCode, validateMail } from '../src';
import type { CodesData, LoginData, MailData } from '../src';

const refs = { itemOrder, heroOrder, heroes, maxStage: MAX_STAGE };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('Đăng nhập, thư, giftcode (login.json, mail.json, codes.json)', () => {
  it('hợp lệ', () => {
    expect(validateMail(loginData, mailData, codesData, refs)).toEqual([]);
  });

  it('khớp bản thiết kế', () => {
    expect(loginData.week[0]!.reward).toEqual([{ item: 'phu_thienthu', qty: 3 }]);
    expect(loginData.week[2]!.hero).toBe('truong_phi');
    expect(heroes['truong_phi']!.rarity).toBe('SR');
    expect(loginData.week[6]!.hero).toBe('truong_lieu');
    expect(heroes['truong_lieu']!.rarity).toBe('SSR');
    const last = loginData.month[27]!;
    expect(last.pick).toHaveLength(3);
    for (const h of last.pick!) expect(heroes[h]!.rarity).toBe('SSR');
  });

  it('thư hết hạn sau 30 ngày', () => {
    expect(mailData.expireDays).toBe(30);
    expect(mailData.system.some(m => m.trigger.kind === 'always')).toBe(true);
  });

  it('codeHash: chuẩn hóa bỏ khoảng trắng, không phân biệt hoa thường, 8 chữ số hex', () => {
    expect(normalizeCode(' nano xep\ttran ')).toBe('NANOXEPTRAN');
    expect(codeHash('nanoxeptran')).toBe(codeHash('NANOXEPTRAN'));
    expect(codeHash('NANOXEPTRAN')).toBe('d424846d');
    expect(codeHash('ABC')).toMatch(/^[0-9a-f]{8}$/);
    expect(codeHash('ABC')).not.toBe(codeHash('ABD'));
  });

  it('mỗi thư hệ thống và mã có chữ', () => {
    for (const m of [...mailData.system, ...codesData.codes]) expect(mailText[m.id]?.title, m.id).toBeTruthy();
  });

  it('bắt lỗi dữ liệu hỏng', () => {
    const login = clone<LoginData>(loginData);
    login.week[0]!.reward = [{ item: 'khong_co', qty: 1 }];
    login.week[2]!.hero = 'khong_co_tuong';
    login.week[3]!.day = 9;
    login.month[27]!.pick = ['truong_phi', 'quan_vu'];
    login.month[0]!.reward = [];
    const mail = clone<MailData>(mailData);
    mail.expireDays = 0;
    mail.system.push({ id: 'm_welcome', reward: [{ item: 'kimcuong', qty: -1 }], trigger: { kind: 'stage', stage: MAX_STAGE + 1 } });
    mail.system.push({ id: 'm_ngay', reward: [], trigger: { kind: 'date', from: 'không phải ngày' } });
    const codes = clone<CodesData>(codesData);
    codes.codes.push({ id: 'code_x', hash: codesData.codes[0]!.hash, reward: [] });
    codes.codes.push({ id: 'code_y', hash: 'XYZ', reward: [{ item: 'kimcuong', qty: 1 }] });
    const errs = validateMail(login, mail, codes, refs).join('\n');
    for (const part of [
      'không có vật phẩm khong_co', 'không có tướng khong_co_tuong', 'phải là ngày 4', 'truong_phi không phải SSR', 'ngày 1: ô trống',
      'expireDays', 'trùng id thư m_welcome', 'phải nguyên dương', 'ngoài 1 đến', 'from không phải', 'chưa có chữ',
      'code_x: không có quà', 'code_x: trùng hash', 'code_y: hash phải là 8'
    ]) expect(errs).toContain(part);
  });
});
