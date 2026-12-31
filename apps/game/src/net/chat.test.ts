// Chat thế giới phía game: che từ cấm của bản giả, đọc khung server, danh sách hội thoại, lùi dần khi nối lại,
// bóng chat màn Nhà lấy tin thật khi có và rơi về câu giả khi không. Luồng thật qua server ở apps/api.
import { afterEach, describe, expect, it, vi } from 'vitest';

let api = false;
let cleared = 40;
vi.mock('./sync', () => ({ currentSession: async () => ({ token: 'tok', expiresAt: 0, playerId: 'p-1' }), NEED_NET: 'need', NET_FAIL: 'fail' }));
vi.mock('./api', async orig => ({ ...(await orig<typeof import('./api')>()), apiEnabled: () => api }));
vi.mock('./guild', () => ({ joinGuild: vi.fn(), loadGuild: vi.fn() }));
vi.mock('./friends', () => ({ loadFriends: vi.fn(), suggestPlayers: vi.fn() }));
vi.mock('../app/store', () => ({
  useGame: { getState: () => ({ state: { campaign: { cleared }, profile: { name: 'Sếp', avatar: 'lu_bo', frame: '' }, guild: { id: '', role: '' } } }) }
}));

const chat = await import('./chat');

afterEach(() => {
  api = false;
  cleared = 40;
  chat.resetHomeChat();
  vi.unstubAllGlobals();
});

describe('maskBanned', () => {
  it('che nguyên từ cấm bằng sao, giữ câu sạch', () => {
    expect(chat.maskBanned('trận này vcl thật', ['vcl'])).toEqual({ text: 'trận này *** thật', masked: true });
    expect(chat.maskBanned('VCL!', ['vcl'])).toEqual({ text: '***!', masked: true });
    expect(chat.maskBanned('cổ vũ vclass', ['vcl'])).toEqual({ text: 'cổ vũ vclass', masked: false });
  });
});

describe('khung server và danh sách hội thoại', () => {
  it('parseServerMsg bỏ khung hỏng', () => {
    expect(chat.parseServerMsg('{"t":"pong"}')).toEqual({ t: 'pong' });
    expect(chat.parseServerMsg('không phải json')).toBeNull();
    expect(chat.parseServerMsg('{"x":1}')).toBeNull();
  });
  it('parseDmThreads bỏ dòng hỏng, chặn số chưa đọc âm', () => {
    const t = chat.parseDmThreads([
      { with: { playerId: 'a', name: 'A' }, unread: 3, last: { id: 'm', at: 1, channel: 'dm', kind: 'text', text: 'chào' } },
      { with: { playerId: 'b', name: 'B' }, unread: -2, last: { nope: true } },
      { with: null }
    ]);
    expect(t).toHaveLength(2);
    expect(t[0]!.unread).toBe(3);
    expect(t[1]!.unread).toBe(0);
    expect(t[1]!.last).toBeUndefined();
    expect(chat.parseDmThreads({ threads: [{ with: { playerId: 'c', name: 'C' }, unread: 1 }] })).toHaveLength(1);
  });
  it('backoffMs lùi dần rồi giữ mức trần', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(chat.backoffMs)).toEqual([1000, 2000, 4000, 8000, 15000, 30000, 30000]);
  });
});

describe('homeChatLine', () => {
  it('không có server thì dùng câu giả', () => {
    chat.rememberWorld([{ id: 'w1', at: 1, channel: 'world', kind: 'text', name: 'Người Thật', text: 'Chào cả nhà' }]);
    const c = chat.homeChatLine(() => 0);
    expect(c.name).not.toBe('Người Thật');
  });
  it('có server và đã mở chat thì lấy tin Thế Giới thật, bỏ tin che, tin dài, kênh khác', async () => {
    api = true;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ messages: [] }), { status: 200 })));
    chat.rememberWorld([
      { id: 'w1', at: 1, channel: 'world', kind: 'text', name: 'Người Thật', text: 'Chào cả nhà' },
      { id: 'w2', at: 2, channel: 'world', kind: 'text', name: 'Kẻ Chửi', text: '***', masked: true },
      { id: 'r1', at: 3, channel: 'recruit', kind: 'text', name: 'Bang', text: 'Tuyển người' },
      { id: 'w3', at: 4, channel: 'world', kind: 'text', name: 'Nói Dài', text: 'x'.repeat(80) }
    ]);
    expect(chat.homeChatLine(() => 0)).toEqual({ name: 'Người Thật', line: 'Chào cả nhà' });
  });
  it('chưa qua ải mở chat thì vẫn câu giả', () => {
    api = true;
    cleared = 5;
    chat.rememberWorld([{ id: 'w1', at: 1, channel: 'world', kind: 'text', name: 'Người Thật', text: 'Chào cả nhà' }]);
    expect(chat.homeChatLine(() => 0).name).not.toBe('Người Thật');
  });
});
