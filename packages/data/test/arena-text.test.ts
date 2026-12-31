// Chữ Đấu trường (text/arena.vi.json), tên bot và câu đối thủ nói (text/bot_names.vi.json), chủ tiệm Danh Vọng (mục
// danh_vong của text/shops.vi.json). Luật viết
import { describe, expect, it } from 'vitest';
import { arenaData, arenaTextOf, botNames, shopTextOf } from '../src';
import arenaTextJson from '../src/text/arena.vi.json';
import botNamesJson from '../src/text/bot_names.vi.json';

const len = (s: string): number => [...s.normalize('NFC')].length;
/** Gạch dài, "--", emoji và ký hiệu trang trí hay gặp (mũi tên, chấm tròn, sao, dấu tích). */
const BAD = /[–—]|--|\p{Extended_Pictographic}|[←-⇿•■-◿☀-➿⬀-⯿]/u;
/** Chỗ trống mẫu câu còn sót: {x}, %s, ${...}, XXX, ... */
const HOLE = /[{}]|%s|\$\{|\bXXX\b|\bTODO\b/;
/**
 * Chỗ giữ hợp lệ core thay lúc gửi thư hay hiện (ghi ở $comment của arena.vi.json): {rank} số hạng, {points} điểm cũ,
 * {day} ngày chốt, {band} tên dải. Chỉ được có ở dailyMail.body, seatMigrateMail.body và pushed (SLOT_KEYS).
 */
const SLOTS = /\{(rank|points|day|band)\}/g;
const SLOT_KEYS = ['dailyMail', 'seatMigrateMail', 'pushed'] as const;

function strings(x: unknown, out: string[] = []): string[] {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (k !== '$comment') strings(v, out);
  return out;
}

function line(s: string | undefined, maxLen: number, at: string): void {
  expect(!!s && s.trim() !== '', at).toBe(true);
  expect(len(s!), `${at}: ${s}`).toBeLessThanOrEqual(maxLen);
  expect(s, at).not.toMatch(/ {2}|^ | $/);
}

function lines(list: string[], min: number, max: number, maxLen: number, at: string): void {
  expect(list.length, at).toBeGreaterThanOrEqual(min);
  expect(list.length, at).toBeLessThanOrEqual(max);
  for (const s of list) line(s, maxLen, at);
  expect(new Set(list).size, at).toBe(list.length);
}

describe('tên bot Đấu trường', () => {
  it('200 tên không trùng (kể cả khác hoa thường)', () => {
    expect(botNames.names.length).toBe(200);
    const keys = botNames.names.map(n => n.name.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('chỉ chữ không dấu, số, gạch dưới, từ 4 đến 18 ký tự', () => {
    for (const n of botNames.names) {
      expect(n.name, n.name).toMatch(/^[A-Za-z0-9_]{4,18}$/);
      expect(n.name, n.name).not.toMatch(/^_|_$|__/);
      expect(typeof n.suffix, n.name).toBe('boolean');
    }
  });

  it('khoảng một nửa có hậu tố số', () => {
    const k = botNames.names.filter(n => n.suffix).length;
    expect(k).toBeGreaterThanOrEqual(80);
    expect(k).toBeLessThanOrEqual(120);
  });

  it('30 câu đối thủ nói, dưới 50 ký tự, không trùng', () => {
    lines(botNames.lines, 30, 30, 49, 'lines');
  });
});

describe('chữ Đấu trường', () => {
  const t = arenaTextOf();

  it('tên, tagline, hết vé, lời khuyên', () => {
    line(t.name, 16, 'name');
    line(t.tagline, 80, 'tagline');
    line(t.noTicket, 64, 'noTicket');
    expect(t.noTicket).toContain('Vé Đấu Trường');
    lines(t.tips, 3, 6, 72, 'tips');
  });

  it('đủ khóa hạng của arena.json, tên bậc đủ ô', () => {
    expect(Object.keys(t.ranks).sort()).toEqual(arenaData.ranks.map(r => r.id).sort());
    lines(Object.values(t.ranks), arenaData.ranks.length, arenaData.ranks.length, 12, 'ranks');
    lines(t.tiers, arenaData.tiers.length, arenaData.tiers.length, 10, 'tiers');
  });

  it('lời khuyên gọi đúng tên bậc', () => {
    const named = t.tips.join(' ');
    for (const [i, name] of t.tiers.entries()) if (i !== 1) expect(named, name).toContain(name);
  });

  it('thư mùa', () => {
    line(t.seasonMail.title, 32, 'seasonMail.title');
    line(t.seasonMail.body, 160, 'seasonMail.body');
  });

  it('bậc thang: mẹo, nhảy cóc, thư ngày, thư bù mùa, câu bị đẩy và giữ ghế', () => {
    lines(t.ladderTips, 3, 6, 72, 'ladderTips');
    line(t.jump.label, 12, 'jump.label');
    line(t.jump.hint, 60, 'jump.hint');
    line(t.dailyMail.title, 32, 'dailyMail.title');
    line(t.dailyMail.body, 160, 'dailyMail.body');
    expect(t.dailyMail.body).toContain('{rank}');
    line(t.seatMigrateMail.title, 32, 'seatMigrateMail.title');
    line(t.seatMigrateMail.body, 160, 'seatMigrateMail.body');
    expect(t.seatMigrateMail.body).toContain('{rank}');
    expect(t.seatMigrateMail.body).toContain('{points}');
    lines(t.pushed, 3, 6, 60, 'pushed');
    for (const s of t.pushed) expect(s, s).toContain('{rank}');
    lines(t.held, 3, 6, 60, 'held');
  });

  it('câu thắng, thua, lên hạng', () => {
    lines(t.win, 3, 5, 60, 'win');
    lines(t.lose, 3, 5, 60, 'lose');
    lines(t.rankUp, 3, 5, 60, 'rankUp');
    expect(t.lose.some(s => s.includes('Hết giờ') || s.includes('chín mươi giây')), 'thua có câu hết giờ').toBe(true);
    const all = [...t.win, ...t.lose, ...t.rankUp];
    expect(new Set(all).size).toBe(all.length);
  });

  it('chủ tiệm Danh Vọng', () => {
    const s = shopTextOf('danh_vong');
    line(s.name, 16, 'danh_vong.name');
    line(s.tagline, 90, 'danh_vong.tagline');
    lines(s.keeper, 6, 6, 72, 'danh_vong.keeper');
  });

  it('không chỗ trống, không gạch dài, emoji, ký hiệu trang trí', () => {
    const text = arenaTextJson as unknown as Record<string, unknown>;
    const slotted = new Set(SLOT_KEYS.flatMap(k => strings(text[k])));
    const all = [...strings(arenaTextJson), ...strings(botNamesJson), ...strings(shopTextOf('danh_vong'))];
    for (const s of all) {
      expect(s, s).not.toMatch(BAD);
      expect(slotted.has(s) ? s.replace(SLOTS, '') : s, s).not.toMatch(HOLE);
    }
  });
});
