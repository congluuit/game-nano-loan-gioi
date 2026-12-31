// Chat bang: lọc từ cấm, làm sạch chữ, sticker, giới hạn gửi, vé WebSocket.
// Phần thuần, chạy trong Node. Thử thật hai tài khoản trên wrangler dev xem báo cáo của task (script node có WebSocket).
import { describe, expect, it } from 'vitest';
import { onlineGuildChat } from '@nxt/data';
import {
  checkText,
  cleanText,
  compileBanned,
  foldText,
  maskBanned,
  rateAllowed,
  validSticker
} from '../src/objects/guild-chat-core';
import { chatSecret, signTicket, verifyTicket } from '../src/objects/guild-chat-ticket';
import type { ChatTicketPayload } from '../src/objects/guild-chat-ticket';

describe('lọc từ cấm', () => {
  const re = compileBanned(['địt mẹ', 'vcl', 'óc chó', 'fuck']);

  it('gập dấu giữ nguyên độ dài', () => {
    expect(foldText('Địt MẸ Ừ')).toBe('dit me u');
    expect(foldText('đ😀Đ').length).toBe('đ😀Đ'.length);
  });

  it('thay từ cấm bằng dấu sao, bỏ qua dấu và hoa thường', () => {
    expect(maskBanned('ĐỊT MẸ mày', re)).toEqual({ text: '*** ** mày', masked: true });
    expect(maskBanned('dit me', re).text).toBe('*** **');
    expect(maskBanned('trận này VCL thật', re).text).toBe('trận này *** thật');
    expect(maskBanned('đồ óc_chó', re).text).toBe('đồ **_***');
    expect(maskBanned('fuck!!', re).text).toBe('****!!');
  });

  it('chỉ khớp nguyên từ', () => {
    expect(maskBanned('vclx và avcl', re)).toEqual({ text: 'vclx và avcl', masked: false });
    expect(maskBanned('đít mèo', re).masked).toBe(false);
  });

  it('chữ có emoji vẫn thay đúng chỗ', () => {
    expect(maskBanned('😀 vcl 😀', re).text).toBe('😀 *** 😀');
  });

  it('danh sách rỗng không lọc', () => {
    expect(compileBanned([])).toBeNull();
    expect(maskBanned('vcl', null)).toEqual({ text: 'vcl', masked: false });
  });

  it('danh sách thật không bắt câu sạch hay gặp', () => {
    const real = compileBanned(onlineGuildChat.banned);
    expect(onlineGuildChat.banned.length).toBeGreaterThan(10);
    for (const s of ['các bạn đeo trang bị đi', 'buổi tối con lợn lớn mà', 'bộ máy cho dễ', 'còn các tướng', 'đi mẹ ơi']) {
      expect(maskBanned(s, real).masked, s).toBe(false);
    }
    expect(maskBanned('đm thằng này', real).text).toBe('** thằng này');
    expect(maskBanned('đếch thèm', real).text).toBe('**** thèm');
  });
});

describe('kiểm tin chữ', () => {
  const re = compileBanned(['vcl']);

  it('làm sạch ký tự điều khiển và khoảng trắng', () => {
    expect(cleanText('  a\n\tb​ c  ')).toBe('a b c');
  });

  it('từ chối tin trống, sai kiểu, quá dài', () => {
    expect(checkText('   ', 10, re)).toEqual({ ok: false, error: 'Tin trống' });
    expect(checkText(5, 10, re).ok).toBe(false);
    expect(checkText('x'.repeat(11), 10, re).ok).toBe(false);
    expect(checkText('😀'.repeat(10), 10, re).ok).toBe(true);
  });

  it('nhận và lọc tin hợp lệ', () => {
    expect(checkText(' hay vcl ', 200, re)).toEqual({ ok: true, text: 'hay ***', masked: true });
  });
});

describe('sticker', () => {
  it('danh sách rỗng nhận mọi id chữ thường gạch dưới', () => {
    expect(validSticker('cuoi_dau_bung', [])).toBe(true);
    expect(validSticker('Cuoi', [])).toBe(false);
    expect(validSticker('a b', [])).toBe(false);
    expect(validSticker('', [])).toBe(false);
    expect(validSticker(1, [])).toBe(false);
  });

  it('có danh sách thì phải nằm trong danh sách', () => {
    expect(validSticker('khoc', ['khoc', 'cuoi'])).toBe(true);
    expect(validSticker('gian', ['khoc', 'cuoi'])).toBe(false);
  });
});

describe('giới hạn gửi', () => {
  it('đếm tin trong 60 giây gần nhất', () => {
    const now = 1_000_000;
    const times = Array.from({ length: 19 }, (_, i) => now - i * 1000);
    expect(rateAllowed(times, now, 20)).toBe(true);
    expect(rateAllowed([...times, now - 30_000], now, 20)).toBe(false);
    // Tin cũ hơn 60 giây không tính.
    expect(rateAllowed([...times, now - 60_000], now, 20)).toBe(true);
    expect(rateAllowed([], now, 1)).toBe(true);
    expect(rateAllowed([now], now, 1)).toBe(false);
  });
});

describe('vé WebSocket', () => {
  const secret = 'bi-mat-thu-nghiem-chat';
  const now = 1_800_000_000_000;
  const payload: ChatTicketPayload = { p: 'dev_a', g: 'g1', n: 'Tào Tháo Ngủ Gật', a: 'ava_1', e: now + 60_000 };

  it('ký rồi kiểm ra đúng nội dung', async () => {
    const t = await signTicket(secret, payload);
    expect(t).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
    expect(await verifyTicket(secret, t, now)).toEqual({ ok: true, payload });
  });

  it('hết hạn', async () => {
    const t = await signTicket(secret, payload);
    expect(await verifyTicket(secret, t, payload.e)).toEqual({ ok: false, error: 'expired' });
  });

  it('sai chữ ký: khác khóa, sửa nội dung, sửa chữ ký', async () => {
    const t = await signTicket(secret, payload);
    expect(await verifyTicket('khoa-khac', t, now)).toEqual({ ok: false, error: 'bad_signature' });
    const [head, sig] = t.split('.') as [string, string];
    const forged = Buffer.from(JSON.stringify({ ...payload, g: 'g2' })).toString('base64url');
    expect(await verifyTicket(secret, `${forged}.${sig}`, now)).toEqual({ ok: false, error: 'bad_signature' });
    const flip = sig.slice(0, -2) + (sig.at(-2) === 'A' ? 'B' : 'A') + sig.at(-1);
    expect(await verifyTicket(secret, `${head}.${flip}`, now)).toEqual({ ok: false, error: 'bad_signature' });
  });

  it('vé hỏng', async () => {
    for (const bad of ['', 'abc', 'a.b.c', '.x', 'a!.b', `${'a'.repeat(3000)}.b`]) {
      expect((await verifyTicket(secret, bad, now)).ok, bad).toBe(false);
    }
    // Chữ ký đúng nhưng thiếu trường.
    const enc = Buffer.from(JSON.stringify({ p: 'x' })).toString('base64url');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`nxt-guildchat-v1.${enc}`))).toString('base64url');
    expect(await verifyTicket(secret, `${enc}.${sig}`, now)).toEqual({ ok: false, error: 'malformed' });
  });

  it('khóa: AUTH_SECRET, dev được thiếu, nơi khác thiếu thì ném', () => {
    expect(chatSecret({ AUTH_SECRET: 'k', ENV_NAME: 'production' })).toBe('k');
    expect(chatSecret({ AUTH_SECRET: '', ENV_NAME: 'dev' })).toBeTruthy();
    expect(() => chatSecret({ AUTH_SECRET: '', ENV_NAME: 'staging' })).toThrow();
  });
});
