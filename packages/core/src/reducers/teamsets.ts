// Binh Thư: trạng thái từng bộ đội hình gợi ý (đủ mấy tướng, Hợp Kích, nhận được chưa) và lệnh claim_team_set.
// Bộ lấy thẳng từ @nxt/data teamSets (không qua ctx.content), thưởng qua grant, id đã nhận lưu ở codex.sets (tùy chọn, save cũ thiếu vẫn chạy).
import { comboList, mergeReward, teamSetOf, teamSets } from '@nxt/data';
import type { ComboDef } from '@nxt/sim';
import type { TeamSetDef } from '@nxt/data';
import type { Command } from '../commands';
import type { Ctx } from '../ctx';
import type { PlayerState } from '../state';
import { grant } from './items';
import { fail, ok } from './util';

export interface TeamSetStatus {
  def: TeamSetDef;
  /** Số tướng trong bộ đã sở hữu (0 đến 5). */
  owned: number;
  total: number;
  /** Id tướng còn thiếu, theo thứ tự trong bộ. */
  missing: string[];
  /** Hợp Kích của bộ (bỏ id không có trong combos.json). */
  combos: ComboDef[];
  claimed: boolean;
  /** Đủ tướng và chưa nhận. */
  claimable: boolean;
}

const claimedSets = (state: PlayerState) => state.codex.sets ?? [];

/** Trạng thái một bộ cho màn Binh Thư. */
export function teamSetStatusOf(state: PlayerState, def: TeamSetDef): TeamSetStatus {
  const missing = def.heroes.map(h => h.heroId).filter(id => !state.heroes[id]);
  const combos = def.combos.map(id => comboList.find(c => c.id === id)).filter((c): c is ComboDef => !!c);
  const claimed = claimedSets(state).includes(def.id);
  return {
    def, owned: def.heroes.length - missing.length, total: def.heroes.length, missing, combos, claimed,
    claimable: !claimed && missing.length === 0
  };
}

/** Trạng thái mọi bộ theo thứ tự team_sets.json. */
export function teamSetStatus(state: PlayerState): TeamSetStatus[] {
  return teamSets.map(def => teamSetStatusOf(state, def));
}

/** Nhận thưởng sưu tầm bộ id: bộ tồn tại, đủ 5 tướng, chưa nhận. meta: id. */
export function claimTeamSet(state: PlayerState, cmd: Extract<Command, { kind: 'claim_team_set' }>, ctx: Ctx) {
  const def = teamSetOf(cmd.id);
  if (!def) return fail(`Không có bộ ${cmd.id} trong Binh Thư`);
  const st = teamSetStatusOf(state, def);
  if (st.claimed) return fail(`Đã nhận thưởng bộ ${def.name}`);
  if (st.missing.length > 0) {
    const names = st.missing.map(id => ctx.content.sim.heroes[id]?.name ?? id).join(', ');
    return fail(`Bộ ${def.name} còn thiếu ${st.missing.length} tướng: ${names}`);
  }
  const reward = mergeReward(def.reward);
  const granted = grant(state, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  const codex = granted.state.codex;
  const next: PlayerState = { ...granted.state, codex: { ...codex, sets: [...(codex.sets ?? []), def.id] } };
  return ok(next, { reward, cost: [], meta: { id: def.id } });
}
