// Vào trận ở một ô thành địch của Bang chiến. Store chưa có startGuildWar nên làm đúng các bước của
// store.openBattle như components/maze/battle.ts: đặt màn trận chờ phiên với battleFrom 'guild_war', gửi start_battle
// { mode: 'guild_war', war, cell }, dựng BattleInput bằng battleInputFor trên state server sau lệnh. Không chạy thử trên máy như
// Mê Cung: ô, đội phòng thủ đã chụp và lượt chỉ server biết (ctx.ext.guildWar), giống Boss Bang. Khóa phiên âm, khác dải khóa
// của store, của Mê Cung và của BorrowSheet. Session chính thêm store.startGuildWar(war, cell) thì thay bằng lời gọi store.
import { battleInputFor, defaultContent, guildWarLock } from '@nxt/core';
import type { BattleSpec } from '@nxt/core';
import { useGame } from '../../store';
import { apiEnabled } from '../../../net/api';
import { t } from '../../../i18n';

let warSeq = 0;

/** Ô vừa đánh từ màn Bang chiến: lúc quay lại so bản đồ để báo sao. */
export interface WarFightNote { cell: string; label: string; prevStars: number; usStars: number; at: number }
let lastFight: WarFightNote | null = null;

/** Lấy (và xóa) ghi chú trận vừa đánh, quá 30 phút thì bỏ. */
export function takeWarFight(): WarFightNote | null {
  const f = lastFight;
  lastFight = null;
  return f && Date.now() - f.at < 1800000 ? f : null;
}

/** Lỗi chắc chắn trả về chuỗi để báo ở màn; mở được thì chuyển sang màn trận và trả null. */
export function startGuildWarBattle(war: string, cell: string, note?: Omit<WarFightNote, 'at' | 'cell'>, round?: number): string | null {
  if (!apiEnabled()) return t('guildwar.offline.title');
  const lock = guildWarLock(useGame.getState().state, defaultContent());
  if (lock) return lock;
  const spec: BattleSpec = { mode: 'guild_war', war, cell, multi: true, ...(round ? { round } : {}) };
  const g = useGame;
  const key = -2_000_000 - (++warSeq);
  // Trận kế của lượt ba đội giữ ghi chú của trận đầu.
  if (!round) lastFight = note ? { ...note, cell, at: Date.now() } : null;
  g.setState({
    screen: 'battle', battleFrom: 'guild_war',
    battleDungeon: null, battleTower: null, battlePuzzle: null, battleElite: null, battleGate: null, battleBoss: null, battleArena: null,
    battleOpen: { key, spec, status: 'pending' }
  });
  const fail = (error: string) => { if (g.getState().battleOpen?.key === key) g.setState({ battleOpen: { key, spec, status: 'error', error } }); };
  g.getState().dispatchAsync({ kind: 'start_battle', spec }).then(r => {
    if (g.getState().battleOpen?.key !== key) return;
    if (!r.ok) { fail(r.error); return; }
    if (r.result.meta?.['rejected'] === true) { fail(String(r.result.meta['reason'] ?? 'Không mở được trận')); return; }
    const session = r.state.battle.session;
    if (!session) { fail('Máy chủ chưa mở phiên trận'); return; }
    try {
      const input = battleInputFor(r.state, session, defaultContent());
      g.setState({ battleOpen: { key, spec, status: 'ready', session, input } });
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  }, (e: unknown) => fail(e instanceof Error ? e.message : String(e)));
  return null;
}
