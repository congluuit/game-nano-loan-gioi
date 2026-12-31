// Luật chữ cho người chơi trên các nguồn chữ lớn: câu thoại tướng (barks.ts), cảnh
// chương (chapters.ts, chapters-s2.ts qua CHAPTER_SCENES, chapters.json), chữ bay của chiêu (battle/vfx/skills/*.json và skins/*.json),
// mọi chữ trong packages/data/src/text/*.json và chữ hiển thị của items.json.
// Cấm: dấu ba chấm (một ký tự U+2026 hay từ ba dấu chấm liền), gạch dài, gạch ngang vừa; và các chữ kỹ thuật "trần" (nghĩa giới hạn),
// "pity", "reset". Nói bằng lời thường thay: "tối đa", "hết cấp", "đặt lại", "hồi lại".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GACHA_SSR_LINES, HERO_BARKS } from './barks';
import { CHAPTER_SCENES } from './chapters';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(here, '../../../../packages/data/src');
const SKILLS = path.resolve(here, '../battle/vfx/skills');

/** Ba chấm một ký tự, từ ba dấu chấm liền trở lên, gạch ngang vừa (U+2013), gạch dài (U+2014). */
const PUNCT = /…|\.{3,}|[–—]/u;

/**
 * "trần" theo nghĩa giới hạn. Không cấm cả chữ vì tiếng Việt còn "xuống trần", "trần gian", "cởi trần", "Phất trần" và họ Trần.
 * Nên chỉ bắt hai dạng hay gặp của nghĩa giới hạn:
 *   - động từ hoặc giới từ chỉ mức đứng ngay trước: chạm, kịch, đụng, nới, vượt, quá, đạt, tới trần
 *   - "trần" đứng trước thứ được giới hạn: trần cấp, trần sao, trần mỗi ngày, trần 12 giờ, trần {cap}
 * (?<!\p{L}) thay cho \b vì \b của JavaScript không coi chữ có dấu là chữ.
 */
const LIMIT_TRAN = new RegExp(
  '(?<!\\p{L})(chạm|kịch|đụng|nới|vượt|quá|đạt|tới|hết|có|dưới|mức)\\s+trần(?!\\p{L})' +
  '|(?<!\\p{L})trần\\s+(cấp|sao|mỗi|ngày|tuần|giờ|hộp|nhận|lượt|\\d|\\{)',
  'iu'
);
/** pity và reset là chữ kỹ thuật tiếng Anh, đứng riêng hay dính đầu chữ khác (reset, resets, pity) đều cấm. */
const JARGON = /(?<!\p{L})(pity|reset)/iu;

function problem(t: string): string | null {
  if (PUNCT.test(t)) return 'ba chấm hoặc gạch dài';
  if (LIMIT_TRAN.test(t)) return '"trần" nghĩa giới hạn';
  if (JARGON.test(t)) return 'pity hoặc reset';
  return null;
}

type Pair = [where: string, text: string];

/** Gom mọi chuỗi trong cây JSON, bỏ khóa ghi chú bắt đầu bằng $. keys: chỉ lấy chuỗi dưới các khóa này (chữ hiển thị). */
function strings(v: unknown, where: string, out: Pair[], keys?: Set<string>, key = '') {
  if (typeof v === 'string') { if (!keys || keys.has(key)) out.push([where, v]); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => strings(x, `${where}.${i}`, out, keys, key)); return; }
  if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) if (!k.startsWith('$')) strings(x, `${where}.${k}`, out, keys, k);
  }
}

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));
const jsonFiles = (dir: string) => fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => path.join(dir, f));

function bad(list: Pair[]): string[] {
  return list.flatMap(([w, t]) => { const p = problem(t); return p ? [`${w}: ${p}: ${t}`] : []; });
}

describe('luật chữ cho người chơi', () => {
  it('regex: bắt đúng chữ cấm, không bắt chữ hợp lệ', () => {
    for (const t of ['Đang mở...', 'Chờ em…', 'Đợi....', 'A – B', 'A — B', 'Trần cấp 60', 'Chạm trần cấp.', 'kịch trần rồi',
      'Trần {cap} theo sao', 'Trần 12 giờ', 'trần pity 90', 'boss sắp reset']) {
      expect(problem(t), t).not.toBeNull();
    }
    for (const t of ['Tôn Ngộ Không xuống trần.', 'Phất trần', 'Chị Hằng xuống trần. Thỏ Ngọc đi cùng.', 'Hứa Chử cởi trần ra trận.',
      'Trần Hưng Đạo tới.', 'Bị giáng xuống trần và từ đó coi ăn là chính.', 'Cấp tối đa 60', 'Một, hai. Ba.', 'Zzz', 'Đặt lại']) {
      expect(problem(t), t).toBeNull();
    }
  });

  it('câu thoại tướng (barks.ts)', () => {
    const list: Pair[] = [];
    for (const [hero, b] of Object.entries(HERO_BARKS)) strings(b, `HERO_BARKS.${hero}`, list);
    strings(GACHA_SSR_LINES, 'GACHA_SSR_LINES', list);
    expect(list.length).toBeGreaterThan(500);
    expect(bad(list)).toEqual([]);
  });

  it('cảnh chương (chapters.ts, chapters-s2.ts) và chapters.json', () => {
    const list: Pair[] = [];
    for (const s of CHAPTER_SCENES) {
      if (s.title) list.push([`${s.id}.title`, s.title]);
      s.lines.forEach((l, i) => list.push([`${s.id}#${i + 1}`, l.text]));
    }
    strings(readJson(path.join(DATA, 'chapters.json')), 'chapters.json', list);
    expect(list.length).toBeGreaterThan(100);
    expect(bad(list)).toEqual([]);
  });

  it('chữ bay của chiêu (vfx/skills/*.json, skins/*.json)', () => {
    const list: Pair[] = [];
    const keys = new Set(['text', 'words']);
    for (const f of [...jsonFiles(SKILLS), ...jsonFiles(path.join(SKILLS, 'skins'))]) {
      strings(readJson(f), path.relative(SKILLS, f), list, keys);
    }
    expect(list.length).toBeGreaterThan(50);
    expect(bad(list)).toEqual([]);
  });

  it('chữ dữ liệu (packages/data/src/text/*.json, chữ hiển thị items.json)', () => {
    const list: Pair[] = [];
    for (const f of jsonFiles(path.join(DATA, 'text'))) strings(readJson(f), path.basename(f), list);
    strings(readJson(path.join(DATA, 'items.json')), 'items.json', list, new Set(['name', 'desc', 'short']));
    expect(list.length).toBeGreaterThan(1000);
    expect(bad(list)).toEqual([]);
  });
});
