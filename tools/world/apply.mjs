// Áp tọa độ mốc xuất từ lab đặt mốc (apps/game/src/ui-lab/world.html) vào packages/data/src/campaign_world.json.
// Dùng: node tools/world/apply.mjs <file.json> [--dry]
// File vào là một chương { id, nodes, chest, stand }, một mảng chương, hoặc { chapters: [...] }. Chương nào có trong file thì thay
// nodes, chest, stand (art giữ nguyên nếu file không ghi); chương khác giữ như cũ. Kiểm 10 mốc, kind, tọa độ 0..100 trước khi ghi.
// Tọa độ làm tròn 0,5 phần trăm. Ghi lại cả file theo khuôn một mốc một dòng để diff dễ đọc.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TARGET = resolve(ROOT, 'packages/data/src/campaign_world.json');

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const input = args.find(a => !a.startsWith('--'));
if (!input) {
  console.error('Dùng: node tools/world/apply.mjs <file.json> [--dry]');
  process.exit(1);
}

const strip = s => s.replace(/^﻿/, '');
const data = JSON.parse(strip(readFileSync(TARGET, 'utf8')));
const raw = JSON.parse(strip(readFileSync(resolve(input), 'utf8')));
const incoming = Array.isArray(raw) ? raw : Array.isArray(raw.chapters) ? raw.chapters : [raw];

const round = v => Math.round(v * 2) / 2;
const pt = p => ({ x: round(p.x), y: round(p.y) });
const KIND = k => (k === 10 ? 'boss' : k === 4 || k === 7 ? 'mini' : 'camp');
const okPct = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;

const errors = [];
const changed = [];
for (const c of incoming) {
  const at = `chương ${c.id}`;
  const cur = data.chapters.find(x => x.id === c.id);
  if (!cur) { errors.push(`${at}: không có trong campaign_world.json`); continue; }
  if (!Array.isArray(c.nodes) || c.nodes.length !== 10) { errors.push(`${at}: cần đủ 10 mốc (có ${c.nodes?.length ?? 0})`); continue; }
  const bad = [...c.nodes, c.chest, c.stand].some(p => !p || !okPct(p.x) || !okPct(p.y));
  if (bad) { errors.push(`${at}: thiếu chest, stand hoặc tọa độ ngoài 0..100`); continue; }
  cur.nodes = c.nodes.map((n, i) => {
    const o = { ...pt(n), kind: KIND(i + 1) };
    if (typeof n.w === 'number' && n.w > 0) o.w = round(n.w);
    return o;
  });
  cur.chest = pt(c.chest);
  cur.stand = pt(c.stand);
  if (typeof c.art === 'string' && c.art) cur.art = c.art;
  changed.push(c.id);
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

const node = n => `        { "x": ${n.x}, "y": ${n.y}, "kind": "${n.kind}"${n.w !== undefined ? `, "w": ${n.w}` : ''} }`;
const chapter = c => [
  '    {',
  `      "id": ${c.id}, "art": "${c.art}",`,
  '      "nodes": [',
  c.nodes.map(node).join(',\n'),
  '      ],',
  `      "chest": { "x": ${c.chest.x}, "y": ${c.chest.y} }, "stand": { "x": ${c.stand.x}, "y": ${c.stand.y} }`,
  '    }'
].join('\n');
const out = `{\n  "$comment": ${JSON.stringify(data.$comment)},\n  "chapters": [\n${data.chapters.map(chapter).join(',\n')}\n  ]\n}\n`;

if (dry) {
  console.log(out);
} else {
  writeFileSync(TARGET, out);
  console.log(`Đã ghi ${changed.length} chương (${changed.join(', ')}) vào packages/data/src/campaign_world.json`);
}
