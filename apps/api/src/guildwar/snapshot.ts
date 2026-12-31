// Chụp thành viên một bang lúc ghép cặp và dựng bang ảo.
//   - snapshotGuild: thành viên theo GuildActor.publicInfo; đội phòng thủ lấy ảnh chụp trên ArenaLadder của cụm (team), thiếu thì đọc state
//     người chơi (arena/publish.ts ladderEntry: đội phòng thủ, rỗng thì đội chiến dịch). Người không có đội nào thì không có ô.
//     Bang còn dưới minMembers người lúc ghép (rời bang sau khi ghi danh) thì không có ô nào, không vào ghép.
//     Ô có pet là Linh Thú đã chụp (ladder team.pet, hay petInputOf của state), power đã cộng petPower.
//     Bang ảo (phantomSide) không mang Linh Thú: lực chiến ô ảo đo bằng đội bot, trận với ô ảo giữ như cũ.
//   - phantomSide: bang ảo soi gương bang thừa: mỗi ô thật một ô ảo cùng lực chiến, đội bot dựng bằng arenaBotTeam của @nxt/data
//     (cấp, sao trung bình của đội ô thật; đội gốc quá mạnh thì hạ cấp), tên bot seatBotName, tên bang trong PHANTOM_NAMES (guildWarPhantomNames của @nxt/data). Rng
//     theo warId nên tất định.
import { cleanPetInput, defaultContent, lineupOf, multiTeamInputs, petInputOf, petInputPower, teamInputOf } from '@nxt/core';
import { arenaBotTeam, botExtraTeams, guildWarData, guildWarPhantomNames, seatBotName } from '@nxt/data';
import type { GuildWarData } from '@nxt/data';
import { hashSeed, Rng, teamPower } from '@nxt/sim';
import type { PetInput, UnitInput } from '@nxt/sim';
import type { Env } from '../env';
import { ladderOf } from '../arena/ladder';
import { ladderEntry } from '../arena/publish';
import { guildName } from '../names';
import { topPowerOf } from './hub-core';
import type { SnapGuild } from './hub-core';
import type { CellInit, WarSideInit } from './war-core';

/** Tên bang ảo: guildWarPhantomNames của @nxt/data (text/guildwar.vi.json phantom_names); danh sách rỗng thì một tên dự phòng. */
export const PHANTOM_NAMES: readonly string[] = guildWarPhantomNames.length ? guildWarPhantomNames : ['Bang Ảo'];
const POOL = 6;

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

type SnapTeam = { team: UnitInput[]; power: number; pet?: PetInput; extra?: UnitInput[][] };

/** Ba đội phòng thủ của vòng cuối mùa, đọc một lượt từ state nên không trùng tướng. Không đủ ba đội thì null. */
async function multiTeamOf(env: Env, playerId: string): Promise<SnapTeam | null> {
  try {
    const s = await env.PLAYER.get(env.PLAYER.idFromName(playerId)).peekState();
    const c = defaultContent();
    const teams = multiTeamInputs(s, 'defense', c);
    if (!teams) return null;
    const pet = petInputOf(s, c);
    return { team: teams[0]!, extra: teams.slice(1), power: Math.round(teamPower(teams[0]!, c.sim)) + petInputPower(pet), ...(pet ? { pet } : {}) };
  } catch (e) {
    console.warn(`guildwar: đọc ba đội của ${playerId} lỗi`, e);
    return null;
  }
}

async function teamOf(env: Env, playerId: string, worldId: string): Promise<SnapTeam | null> {
  if ((env as { LADDER?: unknown }).LADDER) {
    try {
      const t = await ladderOf(env, worldId).team(playerId);
      if (t && t.team.length) {
        // LadderCore.team trả kèm pet; kiểu RPC ArenaLadder.team chưa khai trường này nên đọc như unknown rồi kiểm.
        const pet = cleanPetInput(t.pet, defaultContent());
        return { team: t.team, power: t.power || Math.round(teamPower(t.team, defaultContent().sim)) + petInputPower(pet), ...(pet ? { pet } : {}) };
      }
    } catch (e) {
      console.warn(`guildwar: đọc đội ladder của ${playerId} lỗi`, e);
    }
  }
  try {
    const s = await env.PLAYER.get(env.PLAYER.idFromName(playerId)).peekState();
    const e = ladderEntry(s, playerId);
    if (e && e.team.length) return { team: e.team, power: e.power, ...(e.pet ? { pet: e.pet } : {}) };
    const c = defaultContent();
    const team = teamInputOf(s, lineupOf(s, 'campaign').filter(x => s.heroes[x.heroId] && c.sim.heroes[x.heroId]), c);
    const pet = team.length ? petInputOf(s, c) : undefined;
    return team.length ? { team, power: Math.round(teamPower(team, c.sim)) + petInputPower(pet), ...(pet ? { pet } : {}) } : null;
  } catch (e) {
    console.warn(`guildwar: đọc state của ${playerId} lỗi`, e);
    return null;
  }
}

/** Ảnh chụp bang (worldId là cụm của Bang chiến, đọc đội trên bậc thang cụm đó); null khi bang không còn. multi thì chụp cả ba đội. */
export async function snapshotGuild(env: Env, guildId: string, worldId: string, multi = false, d: GuildWarData = guildWarData): Promise<SnapGuild | null> {
  const info = await env.GUILD.get(env.GUILD.idFromName(guildName(guildId))).publicInfo();
  if (!info) return null;
  const cells = (await eachLimit(info.members, POOL, async (m): Promise<CellInit | null> => {
    const t = (multi ? await multiTeamOf(env, m.playerId) : null) ?? await teamOf(env, m.playerId, worldId);
    return t ? { playerId: m.playerId, name: m.name, ...(m.avatar ? { avatar: m.avatar } : {}), power: t.power, team: t.team, ...(t.pet ? { pet: t.pet } : {}), ...(t.extra ? { extra: t.extra } : {}) } : null;
  })).filter((x): x is CellInit => !!x);
  // Bang tụt dưới minMembers sau lúc ghi danh thì không vào ghép (ô rỗng).
  if (info.members.length < d.minMembers) {
    console.log(`guildwar: bang ${guildId} còn ${info.members.length} người, dưới ${d.minMembers}, bỏ khỏi ghép`);
    return { guildId, name: info.name, badge: info.badge, power: 0, cells: [] };
  }
  return { guildId, name: info.name, badge: info.badge, power: topPowerOf(cells, d), cells };
}

const avg = (xs: number[], dflt: number): number => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : dflt);

/** Bên bang ảo cho cặp warId soi gương bang real. */
export function phantomSide(warId: string, real: SnapGuild, d: GuildWarData = guildWarData): WarSideInit {
  const rng = new Rng(hashSeed('guildwar-phantom-side', warId));
  const name = PHANTOM_NAMES[rng.int(PHANTOM_NAMES.length)]!;
  const used = new Set<string>();
  const sim = defaultContent().sim;
  const cells = real.cells.map((c, i): CellInit => {
    const target = Math.max(1, c.power);
    let level = Math.max(1, Math.round(avg(c.team.map(u => u.level ?? 1), 1)));
    const star = Math.max(1, Math.round(avg(c.team.map(u => u.star ?? 1), 1)));
    // Bonus của arenaBotTeam không xuống dưới minBonus: đội gốc đã mạnh hơn mục tiêu thì hạ cấp tới khi vừa.
    const seed = rng.int(1 << 30);
    let team = arenaBotTeam(new Rng(seed), target, level, star);
    while (level > 1 && teamPower(team, sim) > target * 1.05) {
      level = Math.max(1, Math.floor(level * 0.8));
      team = arenaBotTeam(new Rng(seed), target, level, star);
    }
    let botName = seatBotName(1 + rng.int(1000));
    while (used.has(botName)) botName = `${botName}_${i}`;
    used.add(botName);
    const power = Math.round(teamPower(team, sim));
    const extra = c.extra ? botExtraTeams(seed, team, power, level, star) : undefined;
    return { playerId: `ao:${i + 1}`, name: botName, power, team, ...(extra ? { extra } : {}) };
  });
  return { guildId: `ao:${warId}`, name, badge: '', virtual: true, power: topPowerOf(cells, d), cells };
}
