// Durable Object một cặp đấu Bang chiến. Tên instance `<cụm>/gw:<warId>` (Alpha `gw:<warId>`,
// guildwar/schedule.ts warName), do GuildWarHub của cụm dựng lúc ghép cặp. Logic đồng bộ ở guildwar/war-core.ts (đọc đầu file đó cho luật và bảng SQLite); lớp này chỉ cấp giờ.
// Hợp đồng RPC (mọi hàm chạy đồng bộ bên trong):
//   init(w), setPhase(phase, bump), tick()           Hub: dựng ô hai bên, đổi giai đoạn, bang ảo đánh theo ngày
//   status(guildId, playerId), map(guildId), log(before)   route
//   reserve(playerId, guildId, cell) -> { token, ext } | { ext: null, reason }   hook prepare start_battle (trừ lượt)
//   bind(token, battleId), release(token)           hook publish, reject của start_battle
//   submitExt(playerId, battleId), record(battleId, playerId, stars, time)        hook prepare, publish của submit_battle
//   finish() -> WarFinal                             Hub chốt kết quả
//   attackersLeft(guildId), targets(guildId)         lịch người ảo
import { DurableObject } from 'cloudflare:workers';
import type { GuildWarLogEntry, GuildWarMap } from '@nxt/core';
import { isVirtualId } from '@nxt/core';
import type { GuildWarPhase } from '@nxt/data';
import type { Env } from '../env';
import { WarCore } from '../guildwar/war-core';
import { bindWorld } from '../servers/world-objects';
import type { GuildWarExt, WarFinal, WarInit, WarStatusView } from '../guildwar/war-core';
import { probeObject, wipeObject } from './ops/do-ops';
import { forgetWarRows } from '../guildwar/forget';
import type { ObjectProbe } from './ops/do-ops';

export type { GuildWarExt, WarFinal, WarInit, WarStatusView } from '../guildwar/war-core';

export class GuildWarActor extends DurableObject<Env> {
  protected readonly core: WarCore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new WarCore(ctx.storage.sql);
    // Ghi sổ world_objects một lần.
    void ctx.blockConcurrencyWhile(async () => { await bindWorld(ctx, env, 'GUILD_WAR'); });
  }

  // Vận hành máy chủ (objects/ops/do-ops.ts)

  /** Xóa sạch DO (WebSocket, alarm, KV, SQLite) rồi ghi bia mộ; lần dựng sau không tạo lại dữ liệu mặc định. */
  async opsWipe(): Promise<void> {
    await wipeObject(this.ctx);
  }

  /** Đếm dữ liệu còn lại cho Dò rác (không ghi gì). */
  async opsProbe(): Promise<ObjectProbe> {
    return probeObject(this.ctx.storage);
  }

  /** Gỡ nhân vật đã xóa (xóa mức nhân vật của máy chủ đã gộp) để không còn thư thưởng gửi tới họ. Trả số dòng đổi. */
  async opsForget(ids: string[]): Promise<number> {
    return forgetWarRows(this.ctx.storage.sql, Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []);
  }

  /** Giờ; bản dev cộng DEV_NOW_OFFSET_MS như PlayerActor. Test ghi đè. */
  protected now(): number {
    const off = this.env.ENV_NAME === 'dev' ? Number(this.env.DEV_NOW_OFFSET_MS ?? 0) : 0;
    return Date.now() + (Number.isFinite(off) ? off : 0);
  }

  async init(w: WarInit): Promise<boolean> { return this.core.init(w, this.now()); }
  async setPhase(phase: GuildWarPhase, bump: number): Promise<void> { this.core.setPhase(phase, bump, this.now()); }
  async tick(): Promise<number> { return this.core.phantomStep(this.now()); }
  async status(guildId: string, playerId: string): Promise<WarStatusView | null> { return this.core.status(guildId, playerId, this.now()); }
  async map(guildId: string): Promise<GuildWarMap | null> { return this.core.map(guildId, this.now()); }
  async log(before: number): Promise<GuildWarLogEntry[]> { return this.core.log(before); }

  async reserve(playerId: string, guildId: string, cell: string): Promise<{ token: string; ext: GuildWarExt } | { ext: null; reason: string }> {
    return this.core.reserve(playerId, guildId, cell, this.now());
  }

  async bind(token: string, battleId: string): Promise<boolean> { return this.core.bind(token, battleId); }
  async release(token: string): Promise<boolean> { return this.core.release(token); }
  async submitExt(playerId: string, battleId: string): Promise<GuildWarExt | null> { return this.core.submitExt(playerId, battleId, this.now()); }

  async record(battleId: string, playerId: string, stars: number, time: number): Promise<{ ok: boolean; gained: number; stars: number; skipped?: string }> {
    return this.core.record(battleId, playerId, stars, time, this.now());
  }

  async finish(): Promise<WarFinal | null> { return this.core.finish(this.now()); }

  async attackersLeft(guildId: string): Promise<{ playerId: string; power: number; left: number }[]> {
    return this.core.attackersLeft(guildId, isVirtualId, this.now());
  }

  async targets(guildId: string): Promise<{ id: string; power: number; stars: number }[]> { return this.core.targets(guildId); }
}
