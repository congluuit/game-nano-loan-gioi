// D1 của Tuyển Dụng Nội Bộ (migration 0027). Luật chống lạm dụng ở đây, số liệu ở @nxt/data referral.json:
//   - cùng máy hay cùng mạng với người mời, hoặc với người khác vừa nhập cùng mã, trong sameSourceHours giờ: vẫn ghi, counted 0;
//   - một tài khoản đã có nhân vật khác nhập mã của cùng người mời: counted 0;
//   - mỗi mã codePerDay lượt nhập một ngày.
// IP và mã máy chỉ lưu bản băm HMAC, cron gọi purgeReferralSource để xóa.
import { dayKey, defaultContent } from '@nxt/core';
import { normReferralCode, REFERRAL_CODE_ABC, REFERRAL_CODE_LEN, referralData } from '@nxt/data';
import type { Env } from '../env';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const CODE_TRIES = 8;

export interface ReferralRow {
  player_id: string;
  owner_id: string;
  counted: number;
  at: number;
}

export function newReferralCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(REFERRAL_CODE_LEN));
  return [...b].map(x => REFERRAL_CODE_ABC[x % REFERRAL_CODE_ABC.length]).join('');
}

const secretOf = (env: Pick<Env, 'AUTH_SECRET' | 'ENV_NAME'>): string => env.AUTH_SECRET || (env.ENV_NAME === 'dev' ? 'nxt-dev-referral' : '');

/** Bản băm của các dấu nguồn; thiếu khóa thì rỗng (không so được, không lưu gì). */
export async function sourceHashes(env: Pick<Env, 'AUTH_SECRET' | 'ENV_NAME'>, marks: { ips: readonly string[]; devices: readonly string[] }): Promise<string[]> {
  const secret = secretOf(env);
  if (!secret) return [];
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(`nxt-referral:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const all = new Set([...marks.ips.filter(Boolean).map(x => `ip:${x}`), ...marks.devices.filter(Boolean).map(x => `device:${x}`)]);
  return Promise.all([...all].map(async x => {
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(x)));
    return [...sig.slice(0, 16)].map(n => n.toString(16).padStart(2, '0')).join('');
  }));
}

export class ReferralDb {
  constructor(private readonly db: D1Database, private readonly now: number) {}

  async codeOf(playerId: string, serverId: string): Promise<string> {
    for (let i = 0; i < CODE_TRIES; i++) {
      const have = await this.db.prepare('SELECT code FROM referral_codes WHERE player_id = ?1').bind(playerId).first<{ code: string }>();
      if (have) return have.code;
      await this.db.prepare('INSERT OR IGNORE INTO referral_codes (player_id, code, server_id, created_at) VALUES (?1, ?2, ?3, ?4)')
        .bind(playerId, newReferralCode(), serverId, this.now).run();
    }
    throw new Error('không cấp được mã mời');
  }

  async ownerOf(raw: string): Promise<string | null> {
    const code = normReferralCode(raw);
    if (!code) return null;
    return (await this.db.prepare('SELECT player_id FROM referral_codes WHERE code = ?1').bind(code).first<{ player_id: string }>())?.player_id ?? null;
  }

  async row(playerId: string): Promise<ReferralRow | null> {
    return this.db.prepare('SELECT player_id, owner_id, counted, at FROM referrals WHERE player_id = ?1').bind(playerId).first<ReferralRow>();
  }

  /** Tài khoản của nhân vật; nhân vật cũ ở Alpha có id trùng id tài khoản. */
  async userOf(playerId: string): Promise<string> {
    return (await this.db.prepare('SELECT user_id FROM roles WHERE role_id = ?1').bind(playerId).first<{ user_id: string }>())?.user_id ?? playerId;
  }

  /** Máy và IP phiên gần đây đã có sẵn ở bảng đăng nhập của tài khoản. */
  async knownMarks(userId: string): Promise<{ ips: string[]; devices: string[] }> {
    const since = new Date(this.now - referralData.sameSourceHours * HOUR_MS).toISOString();
    const [d, s] = await this.db.batch<{ v: string | null }>([
      this.db.prepare('SELECT "id" AS v FROM "guest_device" WHERE "userId" = ?1 LIMIT 10').bind(userId),
      this.db.prepare('SELECT DISTINCT "ipAddress" AS v FROM "session" WHERE "userId" = ?1 AND "updatedAt" >= ?2 LIMIT 10').bind(userId, since)
    ]);
    const list = (r: D1Result<{ v: string | null }> | undefined) => (r?.results ?? []).map(x => x.v ?? '').filter(Boolean);
    return { devices: list(d), ips: list(s) };
  }

  async noteSource(playerId: string, serverId: string, hashes: readonly string[]): Promise<void> {
    if (hashes.length === 0) return;
    await this.db.batch(hashes.map(h => this.db.prepare(
      'INSERT INTO referral_source (player_id, hash, server_id, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (player_id, hash) DO UPDATE SET at = excluded.at'
    ).bind(playerId, h, serverId, this.now)));
  }

  /** Dấu nguồn trùng người mời, hay trùng người khác đã nhập mã của người mời, trong sameSourceHours giờ. */
  async sameSource(playerId: string, ownerId: string, hashes: readonly string[]): Promise<boolean> {
    if (hashes.length === 0) return false;
    return !!(await this.db.prepare(`SELECT 1 AS x FROM referral_source s WHERE s.hash IN (SELECT value FROM json_each(?1)) AND s.at >= ?2
      AND s.player_id <> ?3 AND (s.player_id = ?4 OR s.player_id IN (SELECT player_id FROM referrals WHERE owner_id = ?4)) LIMIT 1`)
      .bind(JSON.stringify(hashes), this.now - referralData.sameSourceHours * HOUR_MS, playerId, ownerId).first());
  }

  async sameUserBound(userId: string, ownerId: string): Promise<boolean> {
    return !!(await this.db.prepare('SELECT 1 AS x FROM referrals WHERE user_id = ?1 AND owner_id = ?2 LIMIT 1').bind(userId, ownerId).first());
  }

  /** Ghi quan hệ; false khi mã đã đủ lượt trong ngày. Người đã có dòng thì giữ dòng cũ. */
  async bind(p: { playerId: string; ownerId: string; serverId: string; userId: string; counted: boolean }): Promise<boolean> {
    const day = dayKey(this.now, defaultContent().economy.daily);
    await this.db.prepare(`INSERT OR IGNORE INTO referrals (player_id, owner_id, server_id, user_id, day, counted, at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE (SELECT COUNT(*) FROM referrals WHERE owner_id = ?2 AND day = ?5) < ?8`)
      .bind(p.playerId, p.ownerId, p.serverId, p.userId, day, p.counted ? 1 : 0, this.now, referralData.codePerDay).run();
    return !!(await this.row(p.playerId));
  }
}

export async function removeReferralRows(db: D1Database, id: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM referral_codes WHERE player_id = ?1').bind(id),
    db.prepare('DELETE FROM referrals WHERE player_id = ?1 OR owner_id = ?1').bind(id),
    db.prepare('DELETE FROM referral_source WHERE player_id = ?1').bind(id)
  ]);
}

export async function purgeReferralSource(db: D1Database, now: number): Promise<number> {
  const r = await db.prepare('DELETE FROM referral_source WHERE at < ?1').bind(now - referralData.hashKeepDays * DAY_MS).run();
  return r.meta.changes ?? 0;
}
