// Dò tĩnh (chỉ dùng trong test, không vào bản build) xem hiệu ứng riêng x_* nào dùng tới ảnh của một gói VFX: đọc mã nguồn
// file custom/<phe>.ts, tách các khai báo cấp trên cùng (function, const, let), đánh dấu khai báo nào chạm dấu hiệu của gói
// (tên biến giữ atlas, tên ảnh trong chuỗi), lan dấu qua lời gọi giữa các khai báo, rồi đọc bảng *_FX xem khóa nào trỏ tới
// khai báo đã đánh dấu. Thô (theo chữ, không theo kiểu) nên chỉ dư chứ khó sót: một hàm chung bị đánh dấu thì mọi khóa gọi
// nó cũng được tính.

/** Dấu hiệu của một gói trong mã: ident là tên biến hay hàm (khớp trọn từ), name là tên ảnh viết trong chuỗi hay sau dấu chấm (khớp đầu). */
export interface PackTokens { ident?: readonly string[]; name?: readonly string[] }

const DECL = /^(?:export\s+)?(?:async\s+)?(?:function\*?\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*))/;

/** Bỏ chú thích (khối và dòng), giữ chuỗi. Đủ dùng cho mã của dự án (không có // trong chuỗi ở các file VFX). */
export function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
}

/** Các khai báo cấp trên cùng: tên và thân (từ dòng khai báo tới trước dòng cấp trên cùng kế tiếp). */
export function topDecls(src: string): Map<string, string> {
  const out = new Map<string, string>();
  let name: string | null = null;
  let body: string[] = [];
  const flush = () => { if (name) out.set(name, (out.get(name) ?? '') + body.join('\n')); name = null; body = []; };
  for (const line of stripComments(src).split('\n')) {
    const top = line.length > 0 && !/^[\s})\]]/.test(line);
    if (top) {
      flush();
      const m = DECL.exec(line);
      name = m ? (m[1] ?? m[2] ?? m[3] ?? null) : null;
    }
    if (name) body.push(line);
  }
  flush();
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Khớp trọn một trong các tên. */
const wordsRe = (names: readonly string[]) => new RegExp('\\b(?:' + names.map(esc).join('|') + ')\\b');

function tokenRe(t: PackTokens): RegExp | null {
  const parts: string[] = [];
  for (const i of t.ident ?? []) parts.push(`\\b${esc(i)}\\b`);
  for (const n of t.name ?? []) parts.push(`['"\`.]${esc(n)}`);
  return parts.length ? new RegExp(parts.join('|')) : null;
}

/** Tách bảng hiệu ứng (export const <tên>: <kiểu> = { x_a: fn, x_b: (stage) => { thân } }) thành khóa và đoạn mã của từng khóa. */
export function fxEntries(body: string): Map<string, string> {
  const out = new Map<string, string>();
  // Khóa viết thẳng (x_a: fn) hay khóa tính ([`x_skin_${ID}_a`]: fn, nơi gọi đã thay ${ID}).
  const re = /^\s{2}(?:(x_[a-z0-9_]+)|\[`(x_[a-z0-9_]+)`\])\s*:/gm;
  const hits = [...body.matchAll(re)];
  hits.forEach((m, i) => {
    const end = i + 1 < hits.length ? hits[i + 1]!.index! : body.length;
    out.set((m[1] ?? m[2])!, body.slice(m.index! + m[0].length, end));
  });
  return out;
}

/**
 * Khóa x_* trong các bảng fxMap của src dùng tới gói có dấu hiệu tokens (trực tiếp hay qua hàm khác trong cùng file). Bảng
 * hiệu ứng không lan dấu (một hàm đọc bảng không làm mọi khóa dính). Hằng danh sách tên ảnh (const X = [tên, tên]) chỉ liệt kê,
 * không phải chỗ dùng: dấu tên ảnh không tính ở đó.
 */
export function keysUsing(src: string, fxMap: string | readonly string[], tokens: PackTokens): Set<string> {
  // File skin đặt tên khóa theo hằng ID (const ID = '<skinId>'): thay trước khi tách.
  const id = /^const ID = '([a-z0-9_]+)';/m.exec(src)?.[1];
  const decls = topDecls(id ? src.split('${ID}').join(id) : src);
  const maps = new Set(typeof fxMap === 'string' ? [fxMap] : fxMap);
  const re = tokenRe(tokens);
  const nameRe = tokenRe({ name: tokens.name }), identRe = tokenRe({ ident: tokens.ident });
  const tainted = new Set<string>();
  for (const [n, b] of decls) {
    if (maps.has(n)) continue;
    const list = /^(?:export\s+)?const\s+\w+(?:\s*:[^=]+)?\s*=\s*\[/.test(b);
    if ((identRe && identRe.test(b)) || (!list && nameRe && nameRe.test(b))) tainted.add(n);
  }
  let grew = true;
  while (grew) {
    grew = false;
    const names = [...tainted];
    if (!names.length) break;
    const ref = wordsRe(names);
    for (const [n, b] of decls) {
      if (tainted.has(n) || maps.has(n)) continue;
      if (ref.test(b)) { tainted.add(n); grew = true; }
    }
  }
  const out = new Set<string>();
  const names = [...tainted];
  const ref = names.length ? wordsRe(names) : null;
  for (const m of maps) {
    const body = decls.get(m);
    if (!body) continue;
    for (const [k, code] of fxEntries(body)) {
      if ((ref && ref.test(code)) || (re && re.test(code))) out.add(k);
    }
  }
  return out;
}
