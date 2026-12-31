// Bóng chat giả lập trên bản đồ màn Nhà: câu ở text/home_chat.vi.json, tên lấy bot Đấu
// trường (botNames). Trước khi có server chat thật, HomeCrew chọn một câu và một tên cho thành phố đỡ vắng.
import homeChatJson from './text/home_chat.vi.json';
import { botNames } from './arena';

export interface HomeChatText { lines: string[] }

export const homeChat = homeChatJson as unknown as HomeChatText;

/** Một dòng chat giả: tên bot (có hậu tố số nếu bot đó có) và câu. rnd mặc định Math.random. */
export function fakeChat(rnd: () => number = Math.random): { name: string; line: string } {
  const n = botNames.names[Math.floor(rnd() * botNames.names.length)]!;
  const name = n.suffix ? `${n.name}_${1000 + Math.floor(rnd() * 9000)}` : n.name;
  return { name, line: homeChat.lines[Math.floor(rnd() * homeChat.lines.length)]! };
}
