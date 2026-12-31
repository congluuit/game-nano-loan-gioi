// Chốt người vào Giải Đỉnh Cao từ ArenaLadder.
//   - Người chơi thật (kể cả người ảo, họ có ghế như người thật) theo hạng bậc thang trước; thiếu thì bot ghế top bù
//     (bot đang ngồi hạng cao nhất). Người không có đội phòng thủ đã chụp bị bỏ qua, lấy người kế.
//   - Người thật đọc bằng một RPC ArenaLadder.topPlayers(size) (bỏ ghế bot, kèm đội đã chụp; thay cho đi dần xuống
//     bảng bằng standings). Chỉ khi thiếu người mới đọc standings top để lấy bot, mỗi bot đọc team() một lần (đội ghế gốc của
//     ngày hôm đó).
//   - Kết quả xếp theo hạng Đấu trường tăng dần, seed là chỉ số sau khi xếp.
//   -: đọc bậc thang của cụm giải (worldId).
//   -: người thật có Linh Thú đã chụp trên ladder thì entrant có pet (đã kiểm bằng cleanPetInput), power là lực chiến
//     ladder đã cộng petPower. Bot ghế không có Linh Thú.
import { cleanPetInput, defaultContent } from '@nxt/core';
import type { SummitEntrant } from '@nxt/core';
import { onlineBoards, summitData } from '@nxt/data';
import type { Env } from '../env';
import { ladderOf } from '../arena/ladder';

const POOL = 8;

const isBot = (id: string): boolean => id.startsWith('b:');

async function eachLimit<T, R>(items: readonly T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

/** Chọn size người (xem đầu file). */
export async function pickEntrants(env: Env, worldId: string, size = summitData.size): Promise<SummitEntrant[]> {
  const ladder = ladderOf(env, worldId);
  const content = defaultContent();
  const out: SummitEntrant[] = (await ladder.topPlayers(size)).slice(0, size).map(p => {
    const pet = cleanPetInput(p.pet, content);
    return {
      seed: 0, name: p.name, power: Math.round(p.power), team: p.team, ...(pet ? { pet } : {}), arenaRank: p.rank, playerId: p.playerId,
      ...(p.avatar ? { avatar: p.avatar } : {}), ...(p.frame ? { frame: p.frame } : {})
    };
  });
  if (out.length < size) {
    // Bot ghế top bù: lấy dư số người thật đang có trong top để sau khi lọc còn đủ bot.
    const top = await ladder.standings('', Math.min(onlineBoards.size, size + out.length), 0);
    const bots = top.top.filter(r => isBot(r.id));
    let i = 0;
    while (i < bots.length && out.length < size) {
      const chunk = bots.slice(i, i + Math.min(POOL, size - out.length));
      i += chunk.length;
      const teams = await eachLimit(chunk, POOL, async r => {
        try {
          return await ladder.team(r.id);
        } catch (e) {
          console.warn(`summit: đọc đội ${r.id} lỗi`, e);
          return null;
        }
      });
      chunk.forEach((r, k) => {
        const t = teams[k];
        if (!t || !t.team.length || out.length >= size) return;
        out.push({
          seed: 0, name: t.name || r.name, power: Math.round(t.power || r.power), team: t.team, arenaRank: r.rank, bot: true,
          ...(r.avatar ? { avatar: r.avatar } : {}), ...(r.frame ? { frame: r.frame } : {})
        });
      });
    }
  }
  return out.sort((a, b) => a.arenaRank - b.arenaRank).map((e, i) => ({ ...e, seed: i }));
}
