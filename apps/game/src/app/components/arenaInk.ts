// Hình mực cho hiệu ứng Đấu trường (ArenaVersus, RankUpFx): path SVG tính một lần theo hạt giống,
// render thuần (không Math.random) nên mỗi lần chiếu giống nhau và không đổi giữa hai lần render.

/** Số ngẫu nhiên 0..1 theo hạt giống (mulberry32). */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number) => n.toFixed(1);

/** Vết mực tròn mép loang: n điểm quanh tâm (cx, cy) bán kính r lệch jitter, nối bằng cong bậc hai qua trung điểm. */
export function inkBlob(seed: number, cx: number, cy: number, r: number, jitter = 0.28, n = 14): string {
  const rnd = seeded(seed);
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = r * (1 - jitter + rnd() * jitter * 2);
    return [cx + Math.cos(a) * k, cy + Math.sin(a) * k] as const;
  });
  const mid = (i: number) => {
    const a = pts[i % n]!, b = pts[(i + 1) % n]!;
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
  };
  let d = `M${f(mid(0)[0])},${f(mid(0)[1])}`;
  for (let i = 1; i <= n; i++) {
    const p = pts[i % n]!, m = mid(i);
    d += ` Q${f(p[0])},${f(p[1])} ${f(m[0])},${f(m[1])}`;
  }
  return d + 'Z';
}

/** Hình chữ nhật mép dấu son (mép sần như dấu đóng trên giấy): mỗi cạnh chia step đoạn, lệch vào trong tối đa j. */
export function roughRect(seed: number, x: number, y: number, w: number, h: number, j = 2.4, step = 9): string {
  const rnd = seeded(seed);
  const pts: string[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    for (let i = 0; i < step; i++) {
      const t = i / step;
      const k = rnd() * j;
      pts.push(`${f(x0 + (x1 - x0) * t + nx * k)},${f(y0 + (y1 - y0) * t + ny * k)}`);
    }
  };
  edge(x, y, x + w, y, 0, 1);
  edge(x + w, y, x + w, y + h, -1, 0);
  edge(x + w, y + h, x, y + h, 0, -1);
  edge(x, y + h, x, y, 1, 0);
  return `M${pts.join(' L')}Z`;
}

/** Giọt mực văng quanh tâm: góc, khoảng bay (0..1), cỡ (0..1), độ trễ (0..1). */
export function inkDrops(seed: number, n: number) {
  const rnd = seeded(seed);
  return Array.from({ length: n }, (_, i) => ({
    a: ((i + rnd() * 0.7) / n) * 360,
    d: 0.55 + rnd() * 0.45,
    s: 0.45 + rnd() * 0.55,
    t: rnd()
  }));
}
