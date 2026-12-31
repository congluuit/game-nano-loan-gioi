// Đính kèm của tin chat. Hình dạng kiểm ở chat/core.ts attachShape; ở đây điền số thật từ state người gửi
// (đọc PlayerActor.peekState) để không ai khoe tướng mình không có hay sửa số:
//   - hero: tướng phải có trong state.heroes; sao, cấp, thức tỉnh, lực chiến (teamPower của một tướng như thẻ bạn bè) lấy từ state.
//   - team: mọi tướng phải sở hữu, không trùng; sao, cấp từ state; lực chiến là teamPower của cả đội.
//   - clip: chỉ kiểm mã (rạp chiếu), chú thích đã làm sạch, che từ cấm.
//   - guild: chỉ kênh recruit; phải là bang của người gửi (state.guild.id) và bang còn hoạt động; tên, huy hiệu, số người, ải tối
//     thiểu lấy từ GuildActor.publicInfo.
import { defaultContent, heroInput, playerCodexBonus } from '@nxt/core';
import type { ChatAttach, PlayerState } from '@nxt/core';
import { teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import type { Env } from '../env';
import { guildName } from '../names';
import { compileBanned, maskBanned } from '../objects/guild-chat-core';
import { onlineGuildChat } from '@nxt/data';

export type AttachResult = { ok: true; attach: ChatAttach } | { ok: false; error: string };

const bannedRe = compileBanned(onlineGuildChat.banned);

const safe = (f: () => number): number => {
  try {
    return Math.max(0, Math.round(f())) || 0;
  } catch {
    return 0;
  }
};

/** Điền số cho hero, team, clip từ state (không cần mạng). guild trả nguyên để resolveAttach làm. */
export function fillFromState(a: ChatAttach, state: PlayerState): AttachResult {
  const content = defaultContent();
  switch (a.kind) {
    case 'hero': {
      const h = state.heroes[a.heroId];
      if (!h || !content.sim.heroes[a.heroId]) return { ok: false, error: 'Bạn không có tướng này' };
      const unit = heroInput(state, a.heroId, 0, content);
      return {
        ok: true,
        attach: {
          kind: 'hero', heroId: a.heroId, star: h.star, level: unit.level ?? h.level, power: safe(() => teamPower([unit], content.sim)),
          ...(h.awakened ? { awakened: true } : {})
        }
      };
    }
    case 'team': {
      const codex = playerCodexBonus(state, content);
      const units: Array<{ heroId: string; cell: number; star: number; level: number }> = [];
      const inputs: UnitInput[] = [];
      for (const u of a.units) {
        const h = state.heroes[u.heroId];
        if (!h || !content.sim.heroes[u.heroId]) return { ok: false, error: 'Đội có tướng bạn không sở hữu' };
        const unit = heroInput(state, u.heroId, u.cell, content, codex);
        inputs.push(unit);
        units.push({ heroId: u.heroId, cell: u.cell, star: h.star, level: unit.level ?? h.level });
      }
      return { ok: true, attach: { kind: 'team', units, ...(a.formation ? { formation: a.formation } : {}), power: safe(() => teamPower(inputs, content.sim)) } };
    }
    case 'clip': {
      const caption = a.caption ? maskBanned(a.caption, bannedRe).text : '';
      return { ok: true, attach: { kind: 'clip', clipId: a.clipId, ...(caption ? { caption } : {}) } };
    }
    case 'guild':
      return { ok: true, attach: a };
  }
}

/** Thẻ bang của người gửi (kênh recruit). guildId rỗng là lấy bang hiện tại. */
export async function guildCard(env: Env, state: PlayerState, guildId?: string): Promise<AttachResult> {
  const mine = state.guild?.id ?? '';
  if (!mine) return { ok: false, error: 'Cần ở trong bang mới đăng tin tuyển' };
  if (guildId && guildId !== mine) return { ok: false, error: 'Chỉ đăng tin tuyển cho bang của mình' };
  const g = await env.GUILD.get(env.GUILD.idFromName(guildName(mine))).publicInfo();
  if (!g) return { ok: false, error: 'Bang không còn hoạt động' };
  return {
    ok: true,
    attach: { kind: 'guild', guildId: g.id, name: g.name, ...(g.badge ? { badge: g.badge } : {}), members: g.memberCount, minStage: g.minStage }
  };
}

/** Điền đầy đủ một đính kèm (đọc state người gửi một lần). */
export async function resolveAttach(env: Env, playerId: string, a: ChatAttach, channel: 'world' | 'recruit' | 'dm'): Promise<AttachResult> {
  if (a.kind === 'guild' && channel !== 'recruit') return { ok: false, error: 'Thẻ bang chỉ đăng ở kênh Tuyển Bang' };
  const state = await env.PLAYER.get(env.PLAYER.idFromName(playerId)).peekState();
  if (a.kind === 'guild') return guildCard(env, state, a.guildId);
  return fillFromState(a, state);
}
