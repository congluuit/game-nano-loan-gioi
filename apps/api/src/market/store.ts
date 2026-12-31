// D1 của Chợ Phiên (migration 0034). Luật ở @nxt/core features/market.ts.
//   - Mỗi người một dòng, ghi khi giao kiện, mất kiện, có người trông, đổi đội giữ sạp. Nhận hàng không ghi vì kiện tự hết hạn theo giờ.
//   - Danh sách hàng xóm đọc tối đa 2 x NEAR dòng theo chỉ mục (world_id, session, power), không quét cả bảng.
import { hashSeed } from '@nxt/sim';
import { marketStallError } from '@nxt/core';
import type { MarketNeighbor, MarketStall, MarketTarget } from '@nxt/core';
import { gameDayKey, economy, marketData } from '@nxt/data';
import type { Env } from '../env';
import { ReferralDb, sourceHashes } from '../referral/store';

const DAY_MS = 86_400_000;
const NEAR = 16;
const KEEP_DAYS = 3;

interface StallRow { player_id: string; data: string; src: string; name: string; avatar: string | null; frame: string | null }

const COLS = 'm.player_id, m.data, m.src, COALESCE(c.name, m.name) AS name, c.avatar, c.frame';
const FROM = 'FROM market_stalls m LEFT JOIN player_card c ON c.player_id = m.player_id';
const NOT_BLOCKED = `NOT EXISTS (SELECT 1 FROM friend_blocks b WHERE (b.player_id = ?1 AND b.blocked_id = m.player_id)
  OR (b.player_id = m.player_id AND b.blocked_id = ?1))`;

const stallOf = (r: Pick<StallRow, 'data'>): MarketStall => JSON.parse(r.data) as MarketStall;
const overlap = (a: readonly string[], b: readonly string[]): boolean => a.some(x => b.includes(x));

export interface StallKey { playerId: string; serverId: string; worldId: string; session: string; name: string }

export class MarketDb {
  constructor(private readonly env: Env, private readonly now: number) {}

  private get db(): D1Database { return this.env.DB; }

  /** Dấu tài khoản, máy, mạng của người chơi, đã băm. */
  async marks(playerId: string): Promise<string[]> {
    const ref = new ReferralDb(this.db, this.now);
    const user = await ref.userOf(playerId);
    const known = await ref.knownMarks(user);
    return sourceHashes(this.env, { ips: known.ips, devices: [...known.devices, `user:${user}`] });
  }

  async sameSource(a: string, b: string): Promise<boolean> {
    const [x, y] = await Promise.all([this.marks(a), this.marks(b)]);
    return overlap(x, y);
  }

  async save(k: StallKey, stall: MarketStall): Promise<void> {
    await this.db.prepare(`INSERT INTO market_stalls (player_id, server_id, world_id, session, power, name, data, src, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
      ON CONFLICT (player_id) DO UPDATE SET server_id = ?2, world_id = ?3, session = ?4, power = ?5, name = ?6, data = ?7, src = ?8, updated_at = ?9`)
      .bind(k.playerId, k.serverId, k.worldId, k.session, stall.power, k.name, JSON.stringify(stall), JSON.stringify(await this.marks(k.playerId)), this.now).run();
  }

  /** Sạp chưa giao kiện lần nào thì chưa có dòng, không ghi gì. */
  async update(playerId: string, stall: MarketStall): Promise<void> {
    await this.db.prepare('UPDATE market_stalls SET power = ?2, data = ?3, updated_at = ?4 WHERE player_id = ?1')
      .bind(playerId, stall.power, JSON.stringify(stall), this.now).run();
  }

  /** Kiện sắp đi giành, hay lý do không giành được. */
  async target(me: string, worldId: string, key: { target: string; session: string; slot: number }): Promise<MarketTarget | { error: string }> {
    if (key.target === me) return { error: 'Sạp này của bạn mà' };
    const r = await this.db.prepare(`SELECT ${COLS}, ${NOT_BLOCKED} AS open ${FROM} WHERE m.player_id = ?2 AND m.world_id = ?3`)
      .bind(me, key.target, worldId).first<StallRow & { open: number }>();
    if (!r || !r.open) return { error: 'Không tìm thấy sạp này' };
    const stall = stallOf(r);
    const error = marketStallError(stall, key.session, key.slot, this.now);
    if (error) return { error };
    if (overlap(await this.marks(me), JSON.parse(r.src) as string[])) return { error: 'Sạp này cùng máy hoặc cùng mạng với bạn, không giành được' };
    const crate = stall.crates.find(c => c.s === key.session && c.i === key.slot)!;
    return { id: key.target, name: r.name, s: key.session, i: key.slot, t: crate.t, units: stall.units };
  }

  /** Dãy sạp: tối đa neighbors người gần lực chiến, rồi bạn bè và người đang nợ. */
  async street(me: string, worldId: string, o: { session: string; power: number; friends: readonly string[]; debtors: readonly string[] }): Promise<MarketNeighbor[]> {
    const near = (op: '>=' | '<', dir: 'ASC' | 'DESC') => this.db.prepare(`SELECT ${COLS} ${FROM}
      WHERE m.world_id = ?2 AND m.session = ?3 AND m.power ${op} ?4 AND m.player_id <> ?1 AND ${NOT_BLOCKED} ORDER BY m.power ${dir} LIMIT ${NEAR}`)
      .bind(me, worldId, o.session, o.power);
    const known = [...new Set([...o.friends, ...o.debtors])].filter(id => id !== me);
    const [up, down, own] = await this.db.batch<StallRow>([
      near('>=', 'ASC'), near('<', 'DESC'),
      this.db.prepare(`SELECT ${COLS} ${FROM} WHERE m.player_id IN (SELECT value FROM json_each(?2)) AND m.world_id = ?3 AND ${NOT_BLOCKED}`)
        .bind(me, JSON.stringify(known), worldId)
    ]);
    const mine = await this.marks(me);
    const item = (r: StallRow): MarketNeighbor => {
      const stall = stallOf(r);
      return {
        id: r.player_id, name: r.name, ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.frame ? { frame: r.frame } : {}),
        ...(o.friends.includes(r.player_id) ? { friend: true } : {}), ...(o.debtors.includes(r.player_id) ? { debt: true } : {}),
        // Chỉ gửi phần để vẽ, không gửi chỉ số chi tiết của đội.
        stall: {
          ...stall, crates: stall.crates.filter(c => c.end > this.now),
          units: stall.units.map(({ heroId, cell, level, star, skin }) => ({ heroId, cell, level, star, ...(skin ? { skin } : {}) }))
        }
      };
    };
    const clean = (rows: StallRow[]) => rows.filter(r => !overlap(mine, JSON.parse(r.src) as string[])).map(item);
    // Sạp còn hàng đi đường lên trước; thứ tự trong nhóm rút theo phiên để mở lại vẫn thấy cùng hàng xóm.
    const order = (n: MarketNeighbor) => (n.stall.crates.length ? 0 : 1) + hashSeed('market-near', me, o.session, n.id) / 2 ** 32;
    const strangers = clean([...(up?.results ?? []), ...(down?.results ?? [])]).filter(n => !known.includes(n.id))
      .sort((a, b) => order(a) - order(b)).slice(0, marketData.neighbors);
    const rank = (n: MarketNeighbor) => (n.debt ? 0 : 1) + (n.stall.crates.length ? 0 : 2);
    return [...clean(own?.results ?? []).sort((a, b) => rank(a) - rank(b)), ...strangers];
  }
}

export async function removeMarketStall(db: D1Database, playerId: string): Promise<void> {
  await db.prepare('DELETE FROM market_stalls WHERE player_id = ?1').bind(playerId).run();
}

/** Bỏ dòng của người không ra chợ KEEP_DAYS ngày; họ giao kiện lại thì có dòng mới. */
export async function purgeMarketStalls(db: D1Database, now: number, worlds: readonly string[]): Promise<number> {
  const before = gameDayKey(now - KEEP_DAYS * DAY_MS, economy.daily);
  let n = 0;
  for (const w of worlds) n += (await db.prepare('DELETE FROM market_stalls WHERE world_id = ?1 AND session < ?2').bind(w, before).run()).meta.changes ?? 0;
  return n;
}
