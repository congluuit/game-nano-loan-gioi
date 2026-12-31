// Quét chữ tiếng Việt viết cứng trong apps/game/src/app/**/*.tsx (khung i18n ở apps/game/src/i18n).
// In danh sách theo file: số dòng và đoạn chữ. Chỉ báo, không sửa, luôn thoát mã 0.
// Cách chạy (từ gốc repo):
//   node tools/i18n/scan.mjs              danh sách đầy đủ
//   node tools/i18n/scan.mjs --summary    chỉ số chữ mỗi file
//   node tools/i18n/scan.mjs --json       JSON { file: [{ line, text }] }
//   node tools/i18n/scan.mjs <thư mục>    quét thư mục khác (đường dẫn tính từ gốc repo)
// Bỏ qua chú thích (// và /* */) và file test. Bắt ba dạng: chuỗi trong nháy đơn, nháy kép, nháy ngược, và chữ giữa thẻ JSX.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const args = process.argv.slice(2);
const summary = args.includes('--summary');
const asJson = args.includes('--json');
const dir = resolve(root, args.find(a => !a.startsWith('--')) ?? 'apps/game/src/app');

const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

function walk(d, out = []) {
  for (const name of readdirSync(d)) {
    const p = join(d, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.tsx') && !/\.test\.tsx$/.test(name)) out.push(p);
  }
  return out;
}

/** Thay chú thích bằng dấu cách, giữ nguyên xuống dòng để số dòng không lệch; chuỗi giữ nguyên. */
function stripComments(src) {
  let out = '';
  let i = 0;
  let quote = '';
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (quote) {
      out += c;
      if (c === '\\') { out += n ?? ''; i += 2; continue; }
      if (c === quote) quote = '';
      i++;
      continue;
    }
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') { out += ' '; i++; }
      continue;
    }
    if (c === '/' && n === '*') {
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; }
      out += '  ';
      i += 2;
      continue;
    }
    if (c === '\'' || c === '"' || c === '`') quote = c;
    out += c;
    i++;
  }
  return out;
}

const PATTERNS = [
  /'((?:[^'\\\n]|\\.)*)'/g,
  /"((?:[^"\\\n]|\\.)*)"/g,
  /`((?:[^`\\]|\\.)*)`/g,
  />([^<>{}]+)</g
];

function scanFile(file) {
  const src = stripComments(readFileSync(file, 'utf8'));
  const lineAt = idx => src.slice(0, idx).split('\n').length;
  const seen = new Set();
  const hits = [];
  for (const re of PATTERNS) {
    re.lastIndex = 0;
    for (const m of src.matchAll(re)) {
      const text = m[1].replace(/\s+/g, ' ').trim();
      if (!text || !VI.test(text)) continue;
      const line = lineAt(m.index);
      const key = `${line}:${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ line, text });
    }
  }
  return hits.sort((a, b) => a.line - b.line);
}

const result = {};
let total = 0;
for (const file of walk(dir).sort()) {
  const hits = scanFile(file);
  if (hits.length === 0) continue;
  result[relative(root, file).replaceAll('\\', '/')] = hits;
  total += hits.length;
}

if (asJson) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const files = Object.keys(result);
  for (const f of files) {
    console.log(`${f} (${result[f].length})`);
    if (!summary) for (const h of result[f]) console.log(`  ${h.line}: ${h.text.length > 100 ? `${h.text.slice(0, 97)}...` : h.text}`);
  }
  console.log(`\nTổng: ${total} chữ cứng trong ${files.length} file, quét ${relative(root, dir).replaceAll('\\', '/') || '.'}.`);
}
