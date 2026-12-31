// Hook Ra Đề.
//   prepare: ugc_puzzle_post lấy id mới, số đề đang mở, đề trùng; start_battle mode ugc lấy đề từ D1 (null là không giải được nữa).
//   publish: đăng đề, lượt thử đầu, lượt giải đầu ghi vào ugc_out của PlayerActor trước rồi mới sang D1, D1 lỗi thì lệnh sau ghi tiếp.
import { defaultContent, ugcSignature } from '@nxt/core';
import type { UgcSnap } from '@nxt/core';
import { FriendsDb } from '../../friends/store';
import { newPuzzleId, titleOf, UgcDb } from '../../ugc/store';
import type { UgcWrite } from '../../ugc/store';
import type { CmdHook, HookEnv } from './types';

const hasDb = (h: HookEnv): boolean => !!(h.env as { DB?: unknown }).DB;
const serverOf = (h: HookEnv): string => h.serverId || 'alpha';

function outbox(sql: SqlStorage) {
  sql.exec('CREATE TABLE IF NOT EXISTS ugc_out (n INTEGER PRIMARY KEY AUTOINCREMENT, json TEXT NOT NULL)');
  return {
    all: () => sql.exec<{ n: number; json: string }>('SELECT n, json FROM ugc_out ORDER BY n').toArray(),
    add: (w: UgcWrite): void => { sql.exec('INSERT INTO ugc_out (json) VALUES (?)', JSON.stringify(w)); },
    drop: (n: number): void => { sql.exec('DELETE FROM ugc_out WHERE n = ?', n); }
  };
}

async function flush(h: HookEnv): Promise<void> {
  const box = outbox(h.sql);
  const db = new UgcDb(h.env.DB, h.now);
  for (const { n, json } of box.all()) {
    const w = JSON.parse(json) as UgcWrite;
    if (w.k === 'post') await db.insert(h.playerId, w, defaultContent());
    else if (w.k === 'play') await db.play(h.env, w.id, h.playerId, w.server, w.at);
    else await db.solve(w.id, h.playerId, w.at);
    box.drop(n);
  }
}

export const ugcHook: CmdHook = {
  name: 'ugc',

  async prepare(cmd, _state, h) {
    const start = cmd.kind === 'start_battle' && cmd.spec?.mode === 'ugc' ? cmd.spec : null;
    if ((!start && cmd.kind !== 'ugc_puzzle_post') || !hasDb(h)) return undefined;
    await flush(h);
    const db = new UgcDb(h.env.DB, h.now);
    if (cmd.kind === 'ugc_puzzle_post') {
      const shaped = Array.isArray(cmd.defense) && Array.isArray(cmd.basket) && cmd.defense.every(s => s && typeof s === 'object');
      const dup = shaped && (await db.hasSame(ugcSignature(cmd), h.worldId));
      return { ugc: { post: { id: newPuzzleId(), open: await db.openCount(h.playerId), dup } } };
    }
    if (!start || typeof start.key !== 'string') return { ugc: { puzzle: null } };
    const row = await db.row(start.key);
    if (!row || row.world_id !== h.worldId || !(await db.verify(row, defaultContent()))) return { ugc: { puzzle: null } };
    const owner = await new FriendsDb(h.env.DB, h.now).card(row.owner_id);
    return {
      ugc: {
        puzzle: {
          id: row.id, title: titleOf(row), owner: owner?.name ?? '', own: row.owner_id === h.playerId,
          solved: await db.solved(row.id, h.playerId), snap: JSON.parse(row.data) as UgcSnap
        }
      }
    };
  },

  async publish(cmd, _before, _after, result, h) {
    if (!hasDb(h)) return;
    const box = outbox(h.sql);
    const id = result.meta?.['ugcId'];
    if (cmd.kind === 'ugc_puzzle_post' && typeof id === 'string') {
      box.add({ k: 'post', id, cmd, world: h.worldId, server: serverOf(h), at: h.now });
    } else if (cmd.kind === 'start_battle' && cmd.spec.mode === 'ugc') {
      box.add({ k: 'play', id: cmd.spec.key, server: serverOf(h), at: h.now });
    } else if (cmd.kind === 'submit_battle' && typeof id === 'string' && result.meta?.['ugcSolved'] === true) {
      box.add({ k: 'solve', id, server: serverOf(h), at: h.now });
    }
    await flush(h);
  }
};
