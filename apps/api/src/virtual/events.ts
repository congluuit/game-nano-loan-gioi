// Người ảo góp vào sự kiện (Mùa 2 con-lai, công cụ thử trên dev, staging; production bị virtualBlocked chặn ở route như mọi lệnh
// người ảo). Trước đây người ảo của admin không góp được vào điểm sự kiện và bộ đếm chung (Boss Sự Kiện, Gỡ Quảng Cáo) nên không dò
// được máu chung bằng người ảo.
//   - virtualEventBoss: đánh tối đa count lượt Boss Sự Kiện như người thật (lệnh event_boss_fight qua PlayerActor.command, server
//     chạy sim). Hook events của PlayerActor cộng damage vào máu chung, điểm của lượt đánh vào Đua Top, Gỡ Quảng Cáo (máu chung theo
//     điểm). Không ghi event thì đánh mọi sự kiện có boss đang chạy với người đó. Hết lượt ngày thì dừng, ghi chú chứ không tính lỗi.
//   - virtualEventPoints: cộng points điểm vào lượt đang chạy của sự kiện event bằng lệnh hệ thống virtual_event_points (core chỉ
//     nhận ctx.system và state người ảo); hook gửi điểm mới lên Đua Top và máu chung theo điểm như sau lệnh của người thật.
import { activeEventsFor, defaultContent } from '@nxt/core';
import type { GameContent } from '@nxt/core';
import type { Env } from '../env';
import { virtualCmd } from './social';
import type { VirtualRow } from './social';

/** Trần lượt đánh một người trong một lệnh admin (fightsPerDay của dữ liệu hiện là 3). */
export const EVENT_BOSS_MAX_COUNT = 10;

let contentRef: GameContent | null = null;
const content = (): GameContent => (contentRef ??= defaultContent());

const playerStub = (env: Env, id: string) => env.PLAYER.get(env.PLAYER.idFromName(id));

/** Giờ như PlayerActor.now(): bản dev cộng DEV_NOW_OFFSET_MS (routes/events.ts routeNow). */
export function virtualNow(env: Pick<Env, 'ENV_NAME' | 'DEV_NOW_OFFSET_MS'>, now: number): number {
  const off = env.ENV_NAME === 'dev' ? Number(env.DEV_NOW_OFFSET_MS ?? 0) : 0;
  return now + (Number.isFinite(off) ? off : 0);
}

const HET_LUOT = /hết lượt/i;

export interface VirtualEventBossOut {
  fights: number;
  /** Tổng phần trăm (cộng từng lượt) và tổng máu đã bào, điểm đã cộng. */
  pct: number;
  damage: number;
  points: number;
  note?: string;
  error?: string;
}

/** Đánh tối đa count lượt Boss Sự Kiện (event hay mọi sự kiện có boss đang chạy) cho người ảo row. */
export async function virtualEventBoss(env: Env, row: VirtualRow, event: string | undefined, count: number, now: number): Promise<VirtualEventBossOut> {
  const out: VirtualEventBossOut = { fights: 0, pct: 0, damage: 0, points: 0 };
  let ids: string[];
  if (event) ids = [event];
  else {
    const s = await playerStub(env, row.id).peekState();
    ids = activeEventsFor(s, virtualNow(env, now), content()).filter(r => !!r.def.boss).map(r => r.def.id);
    if (!ids.length) return { ...out, note: `${row.name}: không có Boss Sự Kiện nào đang chạy` };
  }
  for (const id of ids) {
    for (let i = 0; i < count; i++) {
      const r = await virtualCmd(env, row.id, { kind: 'event_boss_fight', event: id });
      if (!r.ok) {
        if (HET_LUOT.test(r.error)) {
          out.note = `${row.name}: ${id} hết lượt sau ${i} lượt`;
          break;
        }
        return { ...out, error: `${id}: ${r.error}` };
      }
      const m = r.result.meta ?? {};
      out.fights++;
      out.pct += Number(m['pct'] ?? 0);
      out.damage += Number(m['damage'] ?? 0);
      out.points += Number(m['points'] ?? 0);
    }
  }
  return out;
}

/** Cộng points điểm vào lượt đang chạy của sự kiện event cho người ảo row (lệnh hệ thống). */
export async function virtualEventPoints(env: Env, row: VirtualRow, event: string, points: number): Promise<{ ok: true; total: number } | { ok: false; error: string }> {
  const r = await playerStub(env, row.id).system({ kind: 'virtual_event_points', event, points });
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, total: Number(r.result.meta?.['total'] ?? 0) };
}
