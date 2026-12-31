// Vào trận ở một ô Mê Cung. Store chưa có startMaze nên làm đúng các bước của store.openBattle như
// startBorrowBattle: chạy thử start_battle trên state máy (lỗi chắc chắn báo ngay ở màn Mê Cung, không rời màn),
// đặt màn trận chờ phiên với battleFrom 'maze', gửi start_battle { mode: 'maze', node, borrow? }, dựng BattleInput bằng
// battleInputFor trên state sau lệnh (core đặt máu, nộ, di vật của lượt). Khóa phiên âm, khác dải khóa của store và của BorrowSheet.
// Session chính thêm store.startMaze(node, borrow?) thì thay bằng lời gọi store.
import { apply, battleInputFor, defaultContent } from '@nxt/core';
import type { BattleSpec, BorrowPick } from '@nxt/core';
import { hashSeed } from '@nxt/sim';
import { gameNow, useGame } from '../../store';
import { cmdCtx } from '../../../net/sync';

let mazeSeq = 0;

/** Lỗi chắc chắn trả về chuỗi để báo ở màn; mở được thì chuyển sang màn trận và trả null. */
export function startMazeBattle(node: string, borrow?: BorrowPick): string | null {
  const spec: BattleSpec = borrow ? { mode: 'maze', node, borrow } : { mode: 'maze', node };
  const g = useGame;
  const now = gameNow();
  const dry = apply(g.getState().state, { kind: 'start_battle', spec }, cmdCtx({ now, seed: hashSeed(now, Math.random()) }, import.meta.env.DEV));
  if (!dry.ok) return dry.error;
  const key = -1_000_000 - (++mazeSeq);
  g.setState({
    screen: 'battle', battleFrom: 'maze',
    battleDungeon: null, battleTower: null, battlePuzzle: null, battleElite: null, battleGate: null, battleBoss: null, battleArena: null,
    battleOpen: { key, spec, status: 'pending' }
  });
  const fail = (error: string) => { if (g.getState().battleOpen?.key === key) g.setState({ battleOpen: { key, spec, status: 'error', error } }); };
  g.getState().dispatchAsync({ kind: 'start_battle', spec }).then(r => {
    if (g.getState().battleOpen?.key !== key) return;
    if (!r.ok) { fail(r.error); return; }
    const session = r.state.battle.session;
    if (!session) { fail('Máy chủ chưa mở phiên trận'); return; }
    try {
      const input = battleInputFor(r.state, session, defaultContent());
      g.setState({ battleOpen: { key, spec, status: 'ready', session, input } });
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  }, (e: unknown) => fail(e instanceof Error ? e.message : String(e)));
  return null;
}
