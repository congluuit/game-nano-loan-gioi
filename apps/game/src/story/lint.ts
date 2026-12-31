// Soát kịch bản theo quy tắc Trang thử hiện kết quả; có thể gọi từ test.
import { campaign, CHAPTERS, heroes, heroOrder, heroText, STAGES_PER_CHAPTER } from '@nxt/data';
import { GACHA_SSR_LINES, HERO_BARKS } from './barks';
import { bossLine, MINI_BOSS_LINES } from './bossLines';
import { HOLD_BARKS } from './holdBarks';
import { CHAPTER_SCENES } from './chapters';
import { STORY_CHAPTERS } from './chapters-s2';
import { HOLIDAY_BOSS_LINES } from './holidayBoss';
import { NEWBIE_SCENES } from './newbie';
import { isKnownSpeaker } from './speakers';
import { STUNT_END_LINES, STUNT_HOME_LINES, STUNT_TAKEOVER } from './stunt';
import { TUTORIAL } from './tutorial';
import type { Line } from './types';

/** Câu dài hơn mức này khó đọc trọn trên màn dọc ở cỡ chữ 18px (khung rộng khoảng 340px, tối đa 3 dòng). */
export const MAX_LINE = 72;
export const MAX_BARK = 60;
/** Câu tiểu sử hiện trong thẻ tướng, rộng hơn khung thoại. */
export const MAX_BIO = 89;
/** Câu gacha đặc biệt của SSR và UR hiện ở cut-in khoảng 2 giây, phải đọc trọn trong lúc đó. */
export const MAX_GACHA_SSR = 50;
const BARK_KINDS = ['enter', 'ult', 'down', 'win', 'gacha', 'upgrade'] as const;
export const AWAKEN_WORDS: [number, number] = [2, 5];

// Gạch dài, hai gạch nối câu, emoji và ký hiệu trang trí: cấm theo quy tắc chung của dự án.
const BANNED_CODES = [0x2013, 0x2014, 0x2192, 0x2022, 0x2605, 0x2606, 0x2713, 0x2714, 0x2715, 0x2716, 0x274c, 0x2705];
const PICTOGRAPH = /\p{Extended_Pictographic}/u;

function hasBanned(text: string): boolean {
  return text.includes('--') || PICTOGRAPH.test(text) || Array.from(text).some(c => BANNED_CODES.includes(c.codePointAt(0)!));
}

export interface LintIssue { where: string; text: string; problem: string }

function checkText(where: string, text: string, max: number, out: LintIssue[]) {
  if (hasBanned(text)) out.push({ where, text, problem: 'có gạch dài, "--", emoji hoặc ký hiệu trang trí' });
  if (text.length > max) out.push({ where, text, problem: `dài ${text.length} ký tự, tối đa ${max}` });
  if (text !== text.trim()) out.push({ where, text, problem: 'thừa khoảng trắng đầu hoặc cuối' });
}

function checkLine(where: string, line: Line, out: LintIssue[]) {
  if (!isKnownSpeaker(line.who)) out.push({ where, text: line.text, problem: `không có người nói "${line.who}"` });
  checkText(where, line.text, MAX_LINE, out);
}

/**
 * Số chương soát: chương có trong chapters.json, hoặc chương đã có kịch bản mà dữ liệu chưa lên (mùa mới viết kịch bản
 * song song với task dữ liệu chương). Cả hai phía đều phải đủ: chương dữ liệu thiếu cảnh hay cảnh thừa chương đều báo.
 */
const chapterCount = () => Math.max(CHAPTERS.length, STORY_CHAPTERS);

function stageExists(label: string): boolean {
  const m = /^(\d+)-(\d+)$/.exec(label);
  if (!m) return false;
  const [c, i] = [Number(m[1]), Number(m[2])];
  return c >= 1 && c <= chapterCount() && i >= 1 && i <= STAGES_PER_CHAPTER;
}

/** Mỗi chương đủ 6 cảnh: mở đầu có title, chen giữa, boss trước, thua boss, boss sau, kết chương có vé. */
function lintChapterShape(out: LintIssue[]) {
  const mid = Math.ceil(STAGES_PER_CHAPTER / 2);
  for (let c = 1; c <= chapterCount(); c++) {
    const at = (idx: number, when: string) => CHAPTER_SCENES.filter(s => s.stage === `${c}-${idx}` && s.when === when);
    const own = CHAPTER_SCENES.filter(s => s.stage.startsWith(`${c}-`));
    const intro = at(1, 'before');
    const bossAfter = at(STAGES_PER_CHAPTER, 'after');
    const lose = at(STAGES_PER_CHAPTER, 'lose');
    const need: [boolean, string][] = [
      [intro.length === 1 && !!intro[0]!.title, `cần đúng một cảnh mở đầu có title trước ải ${c}-1`],
      [at(mid, 'before').length === 1, `cần đúng một cảnh chen giữa trước ải ${c}-${mid}`],
      [at(STAGES_PER_CHAPTER, 'before').length === 1, `cần đúng một cảnh boss trước ải ${c}-${STAGES_PER_CHAPTER}`],
      [lose.length === 1 && !!lose[0]!.once, 'cần đúng một cảnh thua boss có once'],
      [bossAfter.length === 2 && !bossAfter[0]!.ticket && !!bossAfter[1]!.ticket, 'cần cảnh boss sau trận rồi cảnh kết chương có ticket'],
      [own.length === 6, `có ${own.length} cảnh, cần 6`],
      [own.filter(s => s.ticket).length === 1, 'cần đúng một cảnh có ticket']
    ];
    for (const [ok, problem] of need) if (!ok) out.push({ where: `chương ${c}`, text: '', problem });
  }
}

function lintBossLines(out: LintIssue[]) {
  for (const ch of CHAPTERS) {
    for (let idx = campaign.bossEvery; idx <= STAGES_PER_CHAPTER; idx += campaign.bossEvery) {
      const label = `${ch.id}-${idx}`;
      const line = bossLine(label);
      if (!line) out.push({ where: `bossLine.${label}`, text: '', problem: 'ải boss thiếu câu boss' });
      else checkText(`bossLine.${label}`, line, MAX_BARK, out);
    }
  }
  for (const label of Object.keys(MINI_BOSS_LINES)) {
    const idx = Number(label.split('-')[1]);
    if (!stageExists(label) || idx % campaign.bossEvery !== 0 || idx === STAGES_PER_CHAPTER) {
      out.push({ where: `bossLine.${label}`, text: '', problem: 'không phải ải boss nhỏ' });
    }
  }
}

export function lintStory(): LintIssue[] {
  const out: LintIssue[] = [];
  const ids = new Set<string>();
  for (const s of [...CHAPTER_SCENES, ...NEWBIE_SCENES]) {
    if (ids.has(s.id)) out.push({ where: s.id, text: '', problem: 'trùng id cảnh' });
    ids.add(s.id);
    if (!stageExists(s.stage)) out.push({ where: s.id, text: s.stage, problem: `nhãn ải không có trong 1-1 đến ${chapterCount()}-${STAGES_PER_CHAPTER}` });
    s.lines.forEach((l, i) => checkLine(`${s.id}#${i + 1}`, l, out));
  }
  lintChapterShape(out);
  lintBossLines(out);
  for (const step of TUTORIAL) {
    const groups: [string, Line[]][] = [
      ['lines', step.lines], ['after', step.after ?? []], ['afterLose', step.afterLose ?? []],
      ...Object.entries(step.loseBy ?? {}).map(([k, v]): [string, Line[]] => [`loseBy.${k}`, v ?? []])
    ];
    for (const [name, list] of groups) list.forEach((l, i) => checkLine(`tutorial.${step.id}.${name}#${i + 1}`, l, out));
    if (step.hint) checkText(`tutorial.${step.id}.hint`, step.hint, 40, out);
  }
  for (const [hero, barks] of Object.entries(HERO_BARKS)) {
    if (!isKnownSpeaker(hero)) out.push({ where: hero, text: '', problem: 'không có tướng này' });
    for (const [kind, list] of Object.entries(barks)) {
      if (list.length < 2 || list.length > 3) out.push({ where: `${hero}.${kind}`, text: '', problem: `có ${list.length} câu, cần 2 đến 3` });
      list.forEach((t, i) => checkText(`${hero}.${kind}#${i + 1}`, t, MAX_BARK, out));
    }
  }
  // Câu giữ hậu dùng chung mọi tướng: mỗi loại ít nhất 2 câu để xoay vòng.
  for (const [kind, list] of Object.entries(HOLD_BARKS)) {
    if (list.length < 2) out.push({ where: `hold.${kind}`, text: '', problem: `có ${list.length} câu, cần ít nhất 2` });
    list.forEach((t, i) => checkText(`hold.${kind}#${i + 1}`, t, MAX_BARK, out));
  }
  // Câu boss lễ (holidayBoss.ts): đủ ba thời điểm, mỗi thời điểm ít nhất 2 câu để xoay vòng.
  for (const [holiday, lines] of Object.entries(HOLIDAY_BOSS_LINES)) {
    for (const [moment, list] of Object.entries(lines)) {
      if (list.length < 2) out.push({ where: `holidayBoss.${holiday}.${moment}`, text: '', problem: `có ${list.length} câu, cần ít nhất 2` });
      list.forEach((t, i) => checkText(`holidayBoss.${holiday}.${moment}#${i + 1}`, t, MAX_BARK, out));
    }
  }
  // Chữ stunt Hội chiếm app (stunt.ts).
  for (const [key, v] of Object.entries(STUNT_TAKEOVER)) {
    const max = key === 'titleInsert' ? 14 : MAX_BARK;
    (Array.isArray(v) ? v : [v]).forEach((t, i) => checkText(`stunt.${key}#${i + 1}`, t, max, out));
  }
  [...STUNT_HOME_LINES, ...STUNT_END_LINES].forEach((l, i) => {
    if (!isKnownSpeaker(l.who)) out.push({ where: `stunt.lines#${i + 1}`, text: l.text, problem: `không có người nói "${l.who}"` });
    checkText(`stunt.lines#${i + 1}`, l.text, MAX_BARK, out);
  });
  // Mọi tướng gacha có đủ 6 loại câu thoại; mọi SSR và UR có câu gacha đặc biệt cho cut-in chiêu mộ.
  for (const hero of heroOrder) {
    const barks = HERO_BARKS[hero];
    for (const kind of BARK_KINDS) {
      if (!barks?.[kind]) out.push({ where: `${hero}.${kind}`, text: '', problem: 'tướng gacha thiếu loại câu thoại này' });
    }
    const r = heroes[hero]?.rarity;
    if ((r === 'SSR' || r === 'UR') && !GACHA_SSR_LINES[hero]) out.push({ where: `gachaSsr.${hero}`, text: '', problem: `${r} thiếu câu gacha đặc biệt` });
  }
  for (const [hero, list] of Object.entries(GACHA_SSR_LINES)) {
    const r = heroes[hero]?.rarity;
    if ((r !== 'SSR' && r !== 'UR') || !heroOrder.includes(hero)) out.push({ where: `gachaSsr.${hero}`, text: '', problem: 'không phải SSR hay UR gacha' });
    if (list.length < 1 || list.length > 3) out.push({ where: `gachaSsr.${hero}`, text: '', problem: `có ${list.length} câu, cần 1 đến 3` });
    list.forEach((t, i) => checkText(`gachaSsr.${hero}#${i + 1}`, t, MAX_GACHA_SSR, out));
  }
  // Tiểu sử và tên mốc thức tỉnh: mọi tướng có câu thoại phải có đủ, mọi mục phải là tướng có thật.
  for (const hero of Object.keys(HERO_BARKS)) {
    if (!heroText[hero]) out.push({ where: `text.${hero}`, text: '', problem: 'thiếu tiểu sử trong heroes.vi.json' });
  }
  for (const [hero, t] of Object.entries(heroText)) {
    if (!isKnownSpeaker(hero)) out.push({ where: `text.${hero}`, text: '', problem: 'không có tướng này' });
    if (t.bio.length !== 3) out.push({ where: `text.${hero}.bio`, text: '', problem: `có ${t.bio.length} câu, cần đúng 3` });
    t.bio.forEach((b, i) => {
      if (!b.trim()) out.push({ where: `text.${hero}.bio#${i + 1}`, text: b, problem: 'câu rỗng' });
      checkText(`text.${hero}.bio#${i + 1}`, b, MAX_BIO, out);
    });
    const words = t.awakenTitle.trim().split(/\s+/).filter(Boolean).length;
    if (words < AWAKEN_WORDS[0] || words > AWAKEN_WORDS[1]) out.push({ where: `text.${hero}.awakenTitle`, text: t.awakenTitle, problem: `có ${words} chữ, cần 2 đến 5` });
    checkText(`text.${hero}.awakenTitle`, t.awakenTitle, 30, out);
  }
  return out;
}
