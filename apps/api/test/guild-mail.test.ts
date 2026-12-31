// Thư bang (guild-mail.ts) lấy chữ từ khối mail của text/guild.vi.json: đủ biến, không sót chỗ {..} chưa thay.
import { describe, expect, it } from 'vitest';
import { guildText, heroes } from '@nxt/data';
import { bossKillMail, donateMail, refundMail } from '../src/objects/guild-mail';

const hero = Object.keys(heroes)[0]!;
const name = heroes[hero]!.name;

describe('chữ thư bang', () => {
  it('khối mail có đủ sáu khóa', () => {
    for (const k of ['donate_title', 'donate_body', 'refund_title', 'refund_body', 'boss_kill_title', 'boss_kill_body']) {
      expect(guildText.mail?.[k], k).toBeTruthy();
    }
  });

  it('thay đủ biến, không sót ngoặc nhọn', () => {
    const mails = [
      donateMail('op1', 'Bang Láo', 'Tèo', hero, 3),
      refundMail('op2', hero, 2),
      bossKillMail('g1', 'Bang Láo', '2026-11-08', hero)
    ];
    for (const m of mails) {
      expect(m.title).not.toMatch(/[{}]/);
      expect(m.body).not.toMatch(/[{}]/);
      expect(m.body).toContain(name);
    }
    expect(mails[0]!.body).toContain('Tèo');
    expect(mails[0]!.body).toContain('Bang Láo');
    expect(mails[0]!.body).toContain('3 mảnh');
    expect(mails[1]!.body).toContain('2 mảnh');
    expect(mails[2]!.body).toContain('08/11');
  });
});
