// Chữ màn Chọn máy chủ (packages/data/src/text/servers.vi.json story): đủ khóa game-servers dùng,
// đủ chữ cho mọi ServerCrowd và ServerErrorCode của @nxt/core, giọng và độ dài
import { describe, expect, it } from 'vitest';
import type { ServerCrowd, ServerErrorCode } from '@nxt/core';
import json from '../../../../packages/data/src/text/servers.vi.json';

type Tree = { [k: string]: unknown };
const data = json as unknown as Tree;
const get = (key: string): unknown => key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Tree)[k] : undefined), data);

// Bản đồ đủ khóa của hai kiểu: thêm giá trị mới ở @nxt/core mà quên ở đây thì tsc báo.
const CROWDS = Object.keys({ free: 1, busy: 1, full: 1, maintenance: 1, soon: 1 } satisfies Record<ServerCrowd, 1>);
const ERRORS = Object.keys({
  bad_request: 1, unauthorized: 1, server_unknown: 1, server_full: 1, server_closed: 1, role_exists: 1, role_invalid: 1,
  role_blocked: 1, name_taken: 1
} satisfies Record<ServerErrorCode, 1>);

const MAX = 72;
const BAD = /[–—…]|--|\.\.\.|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]|\s{2}/u;

function strings(v: unknown, path: string, out: [string, string][]) {
  if (typeof v === 'string') out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${path}.${i}`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== '$comment') strings(x, path ? `${path}.${k}` : k, out);
}

describe('chữ màn Chọn máy chủ', () => {
  it('đủ khóa game-servers dùng', () => {
    const keys = [
      'title', 'recommended.label', 'mine.label', 'all.label', 'tags.new', 'tags.recommended', 'tags.alpha', 'tags.beta',
      'actions.enter', 'actions.create', 'actions.change', 'titleScreen.current', 'soon.countdown', 'skipTutorial.title',
      'errors.maintenance', 'errors.soon', 'errors.network', 'errors.unknown'
    ];
    for (const k of keys) expect(typeof get(k), k).toBe('string');
    expect(get('crowd')).toEqual({ free: 'Thông thoáng', busy: 'Đông', full: 'Đầy', maintenance: 'Bảo trì', soon: 'Sắp mở' });
    expect(get('titleScreen.current')).toBe('Máy chủ: {name}');
    expect(get('soon.countdown')).toContain('{time}');
    expect((get('loading') as string[]).length).toBeGreaterThanOrEqual(3);
  });

  it('có chữ cho mọi ServerCrowd và ServerErrorCode', () => {
    for (const c of CROWDS) expect(typeof get(`crowd.${c}`), c).toBe('string');
    for (const e of ERRORS) expect(typeof get(`errors.${e}`), e).toBe('string');
  });

  it('mỗi câu tối đa 72 ký tự, không gạch dài, emoji, ký hiệu, chữ ba chấm', () => {
    const all: [string, string][] = [];
    strings(data, '', all);
    expect(all.length).toBeGreaterThan(40);
    for (const [k, s] of all) {
      expect(s.trim(), k).not.toBe('');
      expect(s, k).toBe(s.trim());
      expect([...s.normalize('NFC')].length, `${k}: ${s}`).toBeLessThanOrEqual(MAX);
      expect(BAD.test(s), `${k}: ${s}`).toBe(false);
    }
  });
});
