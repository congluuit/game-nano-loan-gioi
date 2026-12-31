// Chữ màn Mê Cung. Tên loại ô, độ hiếm, di vật, câu đùa theo ô đọc từ text/maze.vi.json qua mazeText của
// @nxt/data. Chữ khung màn đọc từ khóa maze.ui.<khóa> của file đó qua i18n; khóa nào chưa có thì lấy chữ tạm trong
// FALLBACK dưới đây. Lane Kịch bản thêm khối "ui" vào maze.vi.json thì xóa dần mục tương ứng ở FALLBACK.
import { mazeBossText, mazeDataFor, mazeFloorText, mazeRelicEffectLines, mazeRelicText, mazeText } from '@nxt/data';
import type { MazeNodeKind } from '@nxt/data';
import { tRaw } from '../../../i18n';

const FALLBACK: Record<string, string> = {
  title: 'Mê Cung',
  week: 'Tuần {week}',
  floor: 'Tầng {n}/{max}',
  reset: 'Đổi bản đồ sau {time}',
  coins: 'Xu Mê Cung',
  shop: 'Tiệm',
  locked: 'Mê Cung {unlock}.',
  locked_hint: 'Trong đó tối lắm, qua thêm vài ải rồi hẵng vào.',
  team: 'Đội đi mê cung',
  team_empty: 'Chưa xếp đội chiến dịch. Xếp đội rồi hẵng vào mê cung.',
  formation: 'Đội hình',
  fallen: 'Ngã',
  merc: 'Lính thuê',
  bench: 'Ngoài đội',
  relics: 'Di vật',
  relics_empty: 'Chưa nhặt món nào. Thắng tinh anh hay boss sẽ có.',
  relics_count: '{n}/{max}',
  start: 'Chọn một ô sáng ở hàng dưới cùng để bước vào.',
  here_done: 'Chọn ô sáng ở hàng kế để đi tiếp.',
  fight: 'Vào trận',
  borrow: 'Mượn tướng',
  move_fail: 'Không đi được: {error}',
  node_locked: 'Ô này chưa nối với chỗ đang đứng.',
  node_done: 'Ô này đi qua rồi.',
  enemy_power: 'Lực địch khoảng {power}',
  // Bảng chọn
  relic_title: 'Chọn một di vật',
  relic_full: 'Túi di vật đã đầy {max} món.',
  camp_title: 'Trại lính đánh thuê',
  merchant_title: 'Thương nhân',
  merchant_lack: 'Thiếu xu',
  merchant_buy: 'Mua',
  merchant_heal: 'Bình thuốc cả đội',
  merchant_heal_desc: 'Cả đội hồi {pct}% máu tối đa. Ai đã nằm thì vẫn nằm.',
  pick: 'Chọn',
  skip: 'Bỏ qua',
  leave: 'Đi tiếp',
  spring_title: 'Suối hồi',
  spring_line: 'Cả đội hồi {pct}% máu tối đa.',
  chest_title: 'Rương',
  battle_win: 'Thắng ô {kind}. Đội còn đứng {alive}/{total}.',
  battle_lose: 'Thua ô {kind}. Ô vẫn còn đó, ai còn đứng thì đánh lại.',
  floor_clear: 'Qua tầng {n}. Xuống tầng dưới thôi.',
  lost: 'Cả đội nằm hết. Lượt tuần này dừng ở đây.',
  // Quét Nhanh, bỏ lượt, tóm tắt
  sweep: 'Quét Nhanh',
  sweep_hint: 'Tuần trước qua hết {n} tầng. Quét nhận {pct}% thưởng, khỏi đánh.',
  sweep_done: 'Đã quét tuần này.',
  abandon: 'Bỏ lượt',
  abandon_title: 'Bỏ lượt tuần này?',
  abandon_line: 'Thưởng đã nhận vẫn giữ. Bỏ rồi thì tới tuần sau mới vào lại được.',
  abandon_yes: 'Bỏ thật',
  abandon_no: 'Thôi, đi tiếp',
  summary_title: 'Tổng kết tuần',
  summary_cleared: 'Qua {n}/{max} tầng',
  summary_all: 'Qua hết cả mê cung. Tuần sau có Quét Nhanh.',
  summary_part: 'Chưa qua hết. Tuần sau làm lại từ đầu, bản đồ mới.',
  summary_abandoned: 'Đã bỏ lượt tuần này. Tuần sau gặp lại.',
  summary_lost: 'Cả đội nằm hết trước khi tới đích. Tuần sau phục thù.',
  summary_swept: 'Tuần này quét nhanh xong, khỏi đi bộ.',
  summary_relics: 'Di vật đã nhặt',
  summary_next: 'Lượt mới sau {time}',
  close: 'Đóng',
  view_relic: 'Di vật',
  // Ô sự kiện, Thám Hiểm, tầng mùa
  event_reopen: 'Xem lại tình huống',
  event_go: 'Chốt vậy đi',
  event_cost: 'Tốn {n} Xu Mê Cung',
  event_have: 'Đang có {n} Xu Mê Cung',
  event_lost: 'Mất {name}',
  event_full: 'Hết món để nhận nên đổi thành Xu Mê Cung.',
  foe_rage: 'Địch có sẵn {n} nộ ở trận này',
  explore: 'Thám Hiểm',
  explore_hint: 'Đi tới đâu cộng điểm tới đó, thua cũng có. Thứ Hai tính lại từ đầu, nhớ nhận trước.',
  explore_points: 'Trận {battle}, tinh anh {elite}, boss {boss}, ô khác {other}, mỗi trận thua {loss}',
  explore_claim: 'Nhận hết',
  explore_claimed: 'Đã nhận',
  explore_ready: 'Nhận được',
  explore_locked: 'Chưa tới',
  season_when: 'Tầng {n} của mùa này, tới hết ngày {date}',
  season_rules: 'Luật của tầng',
  season_relics: 'Di vật chỉ có mùa này',
  season_open: 'Tầng mùa',
  waiting: 'Đang mở'
};

function fill(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}

/** Chữ khung màn: maze.ui.<key> của maze.vi.json, thiếu thì chữ tạm. */
export function mt(key: string, vars?: Record<string, string | number>): string {
  const v = tRaw(`maze.ui.${key}`);
  return fill(typeof v === 'string' ? v : FALLBACK[key] ?? key, vars);
}

const NODE_FALLBACK: Record<MazeNodeKind, string> = {
  battle: 'Trận thường', elite: 'Tinh anh', boss: 'Boss tầng', chest: 'Rương', spring: 'Suối hồi', merchant: 'Thương nhân',
  relic: 'Di vật', camp: 'Trại lính', event: 'Tình huống'
};

/** Tên loại ô. */
export function nodeName(kind: MazeNodeKind): string {
  return mazeText.kinds?.[kind]?.name || NODE_FALLBACK[kind];
}

/** Câu giới thiệu loại ô. */
export function nodeDesc(kind: MazeNodeKind): string {
  return mazeText.kinds?.[kind]?.desc ?? '';
}

/** Tên tầng (rỗng khi chưa có chữ). */
export function floorName(floor: number, season?: string): string {
  return mazeFloorText(floor, mazeDataFor(season))?.name ?? '';
}

/** Tên boss tầng và câu vào trận. */
export function bossOf(floor: number, season?: string): { name: string; line: string; rule: string } | null {
  return mazeBossText(floor, mazeDataFor(season)) ?? null;
}

export function relicName(id: string): string {
  return mazeRelicText(id).name;
}

export function relicDesc(id: string): string {
  return mazeRelicText(id).desc;
}

/** Các dòng hiệu ứng có số của di vật. */
export function relicEffects(id: string): string[] {
  return mazeRelicEffectLines(id);
}

export function rarityName(r: number): string {
  return mazeText.rarity?.[String(r) as '1' | '2' | '3'] ?? '';
}

export type LineKey = 'merchant' | 'spring' | 'chest' | 'camp' | 'relicPick' | 'sweep' | 'win' | 'lose';

/** Một câu đùa theo nhóm (đổi theo seed để cùng lúc mở ra cùng câu). */
export function lineOf(key: LineKey, seed = 0): string {
  const list = mazeText[key];
  if (!Array.isArray(list) || list.length === 0) return '';
  return list[Math.abs(Math.floor(seed)) % list.length] ?? '';
}
