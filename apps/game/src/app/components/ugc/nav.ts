// Chỗ đang đứng trong Ra Đề và trận của nó. Giữ ngoài component để đánh xong quay về đúng đề, đúng bàn dựng.
import { create } from 'zustand';
import { defaultContent, ugcInput, ugcRun, ugcSnapshot, ugcTeamError } from '@nxt/core';
import type { Slot, UgcItem, UgcList, UgcSnap } from '@nxt/core';
import { ugcData, ugcTitleText } from '@nxt/data';
import type { UgcTitle } from '@nxt/data';
import { t } from '../../../i18n';
import { mockSet, mockUgc } from '../../../net/ugc';
import { gameNow } from '../../store';
import { registerFeatureBattle, startFeatureBattle, startLocalBattle } from '../featureBattle';
import { loadDraft, saveDraft, wonKey } from './draft';
import type { MakeDraft, MakeStep } from './draft';

type View = 'home' | 'mine' | 'solve' | 'make';

interface UgcNav {
  view: View;
  tab: UgcList;
  item: UgcItem | null;
  /** Cách xếp dở theo id đề. */
  teams: Record<string, Slot[]>;
  step: MakeStep;
  /** Đề vừa giải xong: về là mở bảng chấm. */
  askRate: string;
  posted: boolean;
}

export const useUgcNav = create<UgcNav>()(() => ({ view: 'home', tab: 'pick', item: null, teams: {}, step: 'defense', askRate: '', posted: false }));

export const goUgc = (view: View, patch: Partial<UgcNav> = {}): void => useUgcNav.setState({ view, ...patch });

export const setTeam = (id: string, team: Slot[]): void => useUgcNav.setState(s => ({ teams: { ...s.teams, [id]: team } }));

const TEST = 'test';

function solved(id: string): void {
  useUgcNav.setState(s => (s.item?.id === id
    ? { askRate: s.item.rated ? '' : id, item: { ...s.item, solved: true, tried: true } } : {}));
}

registerFeatureBattle('ugc', {
  title: t('ugc.name'), back: 'puzzle', bg: ugcData.bg, autoOnly: true,
  get backLabel() { return t(useUgcNav.getState().view === 'make' ? 'ugc.solve.back_test' : 'ugc.solve.back'); },
  get loseQuote() { return t(useUgcNav.getState().view === 'make' ? 'ugc.solve.lose_test' : 'ugc.solve.lose'); },
  foeName: s => ugcTitleText(ugcRun(s).title),
  quote: (win, meta) => (!win ? undefined : meta['test'] ? t('ugc.solve.win_test') : t(meta['ugcFirst'] === false ? 'ugc.solve.win_again' : 'ugc.solve.win_first')),
  local(session, log) {
    const win = log.winner === 0;
    const id = ugcRun(session).id;
    if (id === TEST) {
      const c = defaultContent(), d = loadDraft(c, gameNow());
      if (win && d) saveDraft({ ...d, won: wonKey(d, c) });
      return { test: true };
    }
    if (!mockUgc()) return undefined;
    const first = useUgcNav.getState().item?.solved !== true;
    void mockSet(id, { tried: true, ...(win ? { solved: true } : {}) });
    if (win) solved(id);
    return { ugcFirst: first };
  },
  onSettled(session, meta) {
    const id = ugcRun(session).id;
    if (meta['ugcSolved'] === true) solved(id);
    else useUgcNav.setState(s => (s.item?.id === id ? { item: { ...s.item, tried: true } } : {}));
  }
});

const runSnap = (id: string, title: UgcTitle, team: Slot[], snap: UgcSnap): string =>
  JSON.stringify({ id, title, owner: '', solved: false, team, snap });

function local(id: string, title: UgcTitle, d: Pick<MakeDraft, 'defense' | 'basket' | 'seed'>, team: Slot[]): void {
  const snap = ugcSnapshot(d, defaultContent());
  startLocalBattle({ mode: 'ugc', key: id, args: { team } }, ugcInput(snap, team), runSnap(id, title, team, snap));
}

/** Tác giả thử đề của mình: chạy ở máy, thắng thì đề được đánh dấu đã giải. */
export function testDraft(d: MakeDraft): void {
  if (ugcTeamError(d.team, d.basket)) return;
  saveDraft(d);
  local(TEST, d.title, d, d.team);
}

export function solveItem(item: UgcItem, team: Slot[]): void {
  if (mockUgc()) local(item.id, item.title, { defense: item.defense, basket: item.basket, seed: 67 }, team);
  else startFeatureBattle({ mode: 'ugc', key: item.id, args: { team } });
}
