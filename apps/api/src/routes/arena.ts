// GET /v1/arena/seats: bảng bậc thang Đấu trường của người đang đăng nhập (ArenaSeatsBoard của @nxt/data:
// top 50, 10 dòng quanh mình, hạng và kỷ lục). Phiên và giới hạn đọc gắn ở index.ts như /v1/board/*. Bậc thang của cụm
// người gọi (c.var.worldId).
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { ladderOf } from '../arena/ladder';

export const arenaRoutes = new Hono<AppEnv>();

arenaRoutes.get('/arena/seats', async c => c.json(await ladderOf(c.env, c.var.worldId).board(c.var.playerId)));
