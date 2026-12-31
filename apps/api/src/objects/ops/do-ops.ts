// Xóa sạch, gộp máy chủ: xóa và dò dữ liệu của một Durable Object. Mọi DO thế giới và PlayerActor,
// DirectChat có RPC opsWipe(), opsProbe() gọi các hàm ở đây.
// Bia mộ: xóa xong (deleteAlarm, deleteAll) thì ghi WIPED_KEY. Lần dựng instance sau (Dò rác gọi opsProbe, hay code quên truyền cụm
// gọi nhầm) constructor thấy bia mộ: bindWorld không ghi lại world_objects, ArenaLadder không dựng 1.000 ghế bot, GuildWarHub không
// đặt alarm. Nhờ vậy Dò rác gọi vào DO đã xóa không làm sống lại dữ liệu. Có ghi thật vào DO đã xóa (code lỗi) thì opsProbe đếm ra.
// opsProbe đếm khóa KV của storage (trừ khóa sổ cụm và bia mộ) và số dòng mọi bảng SQLite (trừ bảng nội bộ _cf_*, sqlite_*, __miniflare_* của wrangler dev); bảng
// rỗng do constructor tạo lại không tính là dữ liệu.
import { WIPED_KEY, WORLD_KEY, WORLD_NOTED_KEY } from '../../servers/world-objects';

export { WIPED_KEY };

/** Khóa không tính là dữ liệu khi dò. */
const META_KEYS = new Set([WORLD_KEY, WORLD_NOTED_KEY, WIPED_KEY]);

export interface ObjectProbe {
  /** Số khóa KV của storage (trừ META_KEYS). */
  keys: number;
  /** Tổng số dòng các bảng SQLite (trừ bảng nội bộ). */
  rows: number;
  /** Bảng còn dòng: tên và số dòng (tối đa 10 bảng). */
  tables: Array<{ name: string; rows: number }>;
  /** Có alarm đang chờ. */
  alarm: boolean;
  /** Đã có bia mộ (giờ xóa), 0 là chưa từng xóa. */
  wipedAt: number;
}

/** DO đã bị xóa sạch chưa (constructor gọi trước khi dựng dữ liệu mặc định). */
export async function isWiped(storage: DurableObjectStorage): Promise<boolean> {
  return !!(await storage.get<number>(WIPED_KEY));
}

/** Đóng mọi WebSocket ngủ đông (phòng chat), xóa alarm và mọi dữ liệu (KV và SQLite), rồi ghi bia mộ. Gọi lại nhiều lần vô hại. */
export async function wipeObject(ctx: DurableObjectState, now = Date.now()): Promise<void> {
  try {
    for (const ws of ctx.getWebSockets()) {
      try { ws.close(1001, 'wiped'); } catch { /* đã đóng */ }
    }
  } catch { /* DO không dùng WebSocket ngủ đông */ }
  await ctx.storage.deleteAlarm();
  await ctx.storage.deleteAll();
  await ctx.storage.put(WIPED_KEY, now);
}

/** Đếm dữ liệu còn trong DO. Không ghi gì. */
export async function probeObject(storage: DurableObjectStorage): Promise<ObjectProbe> {
  let keys = 0;
  const listed = await storage.list({ limit: 1000 });
  for (const k of listed.keys()) if (!META_KEYS.has(k)) keys++;
  const tables: Array<{ name: string; rows: number }> = [];
  let rows = 0;
  const sql = (storage as { sql?: SqlStorage }).sql;
  if (sql) {
    const names = sql.exec<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE '__miniflare_%'"
    ).toArray().map(r => r.name).filter(n => /^[A-Za-z0-9_]+$/.test(n));
    for (const name of names) {
      const n = Number(sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM "${name}"`).one().n ?? 0);
      if (n > 0) {
        rows += n;
        if (tables.length < 10) tables.push({ name, rows: n });
      }
    }
  }
  const alarm = (await storage.getAlarm()) !== null;
  const wipedAt = Number((await storage.get<number>(WIPED_KEY)) ?? 0);
  return { keys, rows, tables, alarm, wipedAt };
}

/** Còn dữ liệu (khóa, dòng hay alarm). */
export function probeHasData(p: ObjectProbe): boolean {
  return p.keys > 0 || p.rows > 0 || p.alarm;
}
