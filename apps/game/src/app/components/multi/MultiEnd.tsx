// Màn sau mỗi trận của lượt ba đội: còn trận thì là màn chờ có tỉ số và hạn vào trận kế, ngã ngũ thì là bảng tỉ số có bục.
// data-testid: multi-end, multi-next, multi-later, multi-left, multi-home, multi-again, multi-detail, multi-replay, multi-copy, multi-podium.
import { useEffect, useRef, useState } from 'react';
import { encodeTeam } from '@nxt/core';
import { t } from '../../../i18n';
import { gameNow, useGame } from '../../store';
import type { FormationTarget } from '../../store';
import { useMotionOff } from '../motion';
import type { BattleConfirm } from '../BattleResult';
import { Button, short } from '../kit';
import { HeroPortraitFrame } from '../HeroFrame';
import { content } from '@nxt/data';
import { FitText } from '../FitText';
import { copyText, setPendingTeam } from '../team/teamPlan';
import { StarRow } from '../guildwar/art';
import { multiBg, podiumArt } from './art';
import { ScoreBoard } from './ScoreBoard';
import { podiumOf, score, waitText } from './rounds';
import type { RunBoard } from './rounds';

/** Popup thưởng chờ bục hiện xong mới che lên. */
const REWARD_DELAY_MS = 1500;

export interface MultiEndProps {
  board: RunBoard;
  results: readonly boolean[];
  /** Trận vừa xong thắng hay thua. */
  won: boolean;
  decided: boolean;
  /** Hạn vào trận kế. */
  until: number;
  confirm?: BattleConfirm;
  /** Hạng trước và sau lượt Đấu trường. */
  rank?: { before: number; after: number };
  stars?: { stars: number; gained: number };
  petId?: string;
  back: 'arena' | 'guild_war';
  error?: string;
  onNext: () => void;
  onHome: () => void;
  onAgain?: () => void;
  onDetail: () => void;
  onReplay: () => void;
  onIntroDone: () => void;
}

/** Bục ba tướng gây nhiều sát thương nhất: nhì, nhất, ba từ trái sang. */
function Podium({ id }: { id: string }) {
  const [rows] = useState(() => podiumOf(id));
  if (rows.length < 3) return null;
  return (
    <section className={`mt-podium ${podiumArt ? 'has-art' : ''}`} style={podiumArt} data-testid="multi-podium">
      <h3>{t('multi.end.podium')}</h3>
      <ol>
        {[1, 0, 2].map(i => {
          const r = rows[i]!;
          return (
            <li key={r.heroId} className={`is-${i + 1}`} style={{ order: i === 1 ? 0 : i === 0 ? 1 : 2 }}>
              <HeroPortraitFrame heroId={r.heroId} skin={r.skin} className="mt-podium-face hf-sm" />
              <FitText className="mt-podium-name">{content.heroes[r.heroId]?.name ?? ''}</FitText>
              <span className="mt-podium-step"><b className="font-brush">{i + 1}</b><span className="num">{short(Math.round(r.damage))}</span></span>
            </li>
          );
        })}
      </ol>
      <p>{t('multi.end.podium_unit')}</p>
    </section>
  );
}

export function MultiEnd(p: MultiEndProps) {
  const name = useGame(s => s.state.profile.name);
  const still = useMotionOff();
  const ok = !p.confirm;
  const decided = ok && p.decided;
  const waiting = ok && !p.decided;
  const { a, b } = score(p.results);
  const n = p.results.length;
  const [now, setNow] = useState(gameNow);
  useEffect(() => {
    if (!waiting) return;
    const id = window.setInterval(() => setNow(gameNow()), 1000);
    return () => clearInterval(id);
  }, [waiting]);
  const intro = useRef(p.onIntroDone);
  intro.current = p.onIntroDone;
  useEffect(() => {
    if (!decided) return;
    const id = window.setTimeout(() => intro.current(), still ? 300 : REWARD_DELAY_MS);
    return () => clearTimeout(id);
  }, [decided, still]);

  const copy = () => {
    const codes = p.board.theirs.map(x => encodeTeam(x, p.petId)).filter((c): c is string => !!c).join(' ');
    void copyText(codes);
    setPendingTeam(codes);
    const target: FormationTarget = { kind: 'multi', side: 'attack', back: p.back };
    useGame.getState().openFormation(target);
  };
  const left = p.until - now;
  const title = p.confirm?.status === 'rejected' ? t('multi.end.void')
    : decided ? t(p.won ? 'multi.end.win' : 'multi.end.lose') : t(p.won ? 'multi.wait.win' : 'multi.wait.lose', { n });

  return (
    <div className={`mt-end ${still ? 'is-still' : ''} ${multiBg ? 'has-art' : ''}`} style={multiBg} role="dialog" aria-label={title} data-testid="multi-end" data-decided={decided || undefined}>
      <div className="mt-scroll no-scrollbar">
        <h2 className={`mt-title title-brush ${p.won && p.confirm?.status !== 'rejected' ? 'is-win' : 'is-lose'}`}>{title}</h2>
        {p.confirm?.status === 'pending' && <p className="mt-line" role="status">{t('multi.end.confirming')}</p>}
        {p.confirm && p.confirm.status !== 'pending' && <p className="mt-line is-bad" role="alert">{p.confirm.message}</p>}
        {waiting && <p className="mt-line">{t(a > b ? 'multi.wait.lead' : a < b ? 'multi.wait.behind' : 'multi.wait.tie')}</p>}
        {decided && <p className="mt-line">{t(p.won ? 'multi.end.win_line' : 'multi.end.lose_line')}</p>}
        <ScoreBoard me={name} foe={p.board.foe} mine={p.board.mine} theirs={p.board.theirs} results={p.results} next={p.decided || p.confirm?.status === 'rejected' ? undefined : n} />
        {decided && p.rank && p.rank.after > 0 && (
          <p className="mt-gain">{p.rank.before !== p.rank.after ? t('multi.end.rank', { a: p.rank.before > 0 ? p.rank.before : 'ngoài bảng', b: p.rank.after }) : t('multi.end.rank_same', { a: p.rank.after })}</p>
        )}
        {decided && p.stars && p.won && (
          <div className="mt-gain"><StarRow n={p.stars.stars} size={24} /><span>{t('multi.end.stars', { n: p.stars.stars, g: p.stars.gained })}</span></div>
        )}
        {decided && <Podium id={p.board.id} />}
        {waiting && <p className="mt-left" role="timer" data-testid="multi-left">{left > 0 ? t('multi.wait.left', { time: waitText(left) }) : t('multi.resume.expired', { name: p.board.foe })}</p>}
        {p.error && <p className="mt-line is-bad" role="alert">{p.error}</p>}
        {decided && (
          <div className="mt-more">
            <Button size="sm" onClick={p.onDetail} data-testid="multi-detail">{t('multi.end.detail')}</Button>
            <Button size="sm" onClick={p.onReplay} data-testid="multi-replay">{t('multi.end.replay')}</Button>
            <Button size="sm" onClick={copy} data-testid="multi-copy">{t('multi.code.use')}</Button>
          </div>
        )}
      </div>
      <div className="mt-actions safe-bottom">
        {p.confirm?.onResend && <Button tone="ngoc" className="flex-1" onClick={p.confirm.onResend}>{t('multi.end.resend')}</Button>}
        {waiting && left > 0
          ? <>
            <Button className="flex-1" sfx="back" onClick={p.onHome} data-testid="multi-later">{t('multi.wait.later')}</Button>
            <Button tone="son" className="flex-[1.6]" onClick={p.onNext} data-testid="multi-next">{t('multi.wait.next', { n: n + 1 })}</Button>
          </>
          : p.confirm?.status === 'pending' ? null
          : <>
            <Button className="flex-1" sfx="back" onClick={p.onHome} data-testid="multi-home">{t(p.back === 'arena' ? 'multi.form.back_arena' : 'multi.form.back_war')}</Button>
            {decided && p.onAgain && <Button tone="son" className="flex-1" onClick={p.onAgain} data-testid="multi-again">{t('multi.end.again')}</Button>}
          </>}
      </div>
    </div>
  );
}
