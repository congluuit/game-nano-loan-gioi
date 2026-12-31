// Nối trận giành sạp vào màn trận chung (featureBattle.ts).
import { defaultContent, marketInput, marketKey, marketKeyOf, marketRun, teamInputOf } from '@nxt/core';
import type { MarketNeighbor, Slot } from '@nxt/core';
import { marketData, marketSplit, marketText } from '@nxt/data';
import { t } from '../../../i18n';
import { dropStreet, mockMarket } from '../../../net/market';
import { useGame } from '../../store';
import { registerFeatureBattle, startFeatureBattle, startLocalBattle } from '../featureBattle';

export const crateName = (tier: number): string => marketText.crates[tier - 1] ?? '';
let loseSeed = 0;
const lineOf = (list: readonly string[], seed: number) => list[seed % list.length]!;

registerFeatureBattle('market', {
  title: marketText.result.title, back: 'market', backLabel: marketText.result.back, bg: marketData.bg, autoOnly: true, canSkip: true,
  foeName: s => marketRun(s).name,
  quote: (win, m) => {
    if (!win) return undefined;
    if (m['marketTaken'] === false) return marketText.result.late;
    // Máy chủ chưa trả kết quả thì chưa biết kiện nào.
    const tier = Number(m['marketTier']);
    if (!tier) return undefined;
    return t('market.result.win', { crate: crateName(tier), n: marketSplit(tier).taken });
  },
  get loseQuote() { return `${marketText.result.lose} ${lineOf(marketText.result.lose_quote, loseSeed)}`; },
  local: (s, log) => (mockMarket() ? { marketWon: log.winner === 0, marketTaken: log.winner === 0, marketTier: marketRun(s).t } : undefined),
  onSettled: dropStreet
});

export function startRaid(n: MarketNeighbor, crate: { s: string; i: number; t: number }, team: Slot[], debt?: string): void {
  loseSeed++;
  const spec = { mode: 'market' as const, key: marketKey(n.id, crate.s, crate.i), args: { team, ...(debt ? { target: debt } : {}) } };
  if (!mockMarket()) { startFeatureBattle(spec); return; }
  const c = defaultContent();
  const left = teamInputOf(useGame.getState().state, team, c), right = n.stall.units.map(u => ({ ...u }));
  const run = { target: marketKeyOf(spec.key)!.target, name: n.name, s: crate.s, i: crate.i, t: crate.t, left, right, ...(debt ? { debt } : {}) };
  startLocalBattle(spec, marketInput(69, left, right, debt ? 0 : 1), JSON.stringify(run));
}

