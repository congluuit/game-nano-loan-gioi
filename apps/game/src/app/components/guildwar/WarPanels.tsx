// Các khung theo giai đoạn của màn Bang chiến: ghi danh và chờ ghép (register), đang ghép cặp (đã qua giờ
// ghi danh, status.matching), không có trận, kết quả tuần
// (result, rest), nhật ký trận, bảng mùa. Màn ghép ở screens/GuildWar.tsx.
// data-testid: gw-register, gw-register-btn, gw-register-lock, gw-waiting, gw-matching, gw-nomatch, gw-result, gw-result-mail, gw-log,
// gw-log-row, gw-log-more, gw-rank, gw-rank-row, gw-rank-mine.
import { useEffect } from 'react';
import type { GuildWarLogEntry, GuildWarRankRow, GuildWarStatus } from '@nxt/core';
import { guildWarData } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { tRaw } from '../../../i18n';
import { FitText, JadeButton, short, StoneButton } from '../ui';
import { ItemIcon } from '../ItemIcon';
import { clock, GuildBadge } from '../guild/common';
import { StarRow, WarMedal, WarStar } from './art';
import { wt } from './text';
import { guildWarSfx } from '../../../audio/guildwar';

/** Tuần đã phát tiếng công bố (thắng, thua) trong phiên chơi này: mở lại màn không phát lại. */
const announced = new Set<string>();

export function RegisterPanel({ status, busy, onRegister }: { status: GuildWarStatus; busy: boolean; onRegister: () => void }) {
  const rules = tRaw<string[]>('guildwar.register.rules') ?? [];
  if (status.registered) {
    return (
      <section className="gw-box gw-wait" data-testid="gw-waiting">
        <WarMedal size={56} />
        <div className="title-brush text-[22px]">{wt('register.waiting_title')}</div>
        <p className="gw-hint">{wt('register.waiting', { top: guildWarData.topPower })}</p>
      </section>
    );
  }
  return (
    <section className="gw-box" data-testid="gw-register">
      <div className="gw-sec-title"><span className="font-brush text-[18px]">{wt('register.title')}</span></div>
      <p className="gw-paper">{wt('register.body', { min: guildWarData.minMembers })}</p>
      <ul className="gw-rules">
        {rules.map((r, i) => <li key={i}>{r.replace('{n}', String(guildWarData.attacksPerDay))}</li>)}
      </ul>
      <div className="mt-3 flex flex-col items-center gap-1.5">
        <JadeButton size="lg" disabled={!status.canRegister || busy} onClick={onRegister} data-testid="gw-register-btn">
          {busy ? wt('register.busy') : wt('register.btn')}
        </JadeButton>
        {!status.canRegister && (
          <span className="gw-lock" data-testid="gw-register-lock">{status.registerLock || wt('register.locked')}</span>
        )}
      </div>
    </section>
  );
}

/** Bang đã ghi danh, máy chủ đang ghép cặp (đã qua giờ ghi danh mà chưa dựng xong chiến trường). */
export function Matching() {
  return (
    <section className="gw-box gw-wait" data-testid="gw-matching">
      <WarMedal size={56} />
      <div className="title-brush text-[21px]">{wt('matching.title')}</div>
      <p className="gw-hint">{wt('matching.body')}</p>
    </section>
  );
}

export function NoMatch() {
  return (
    <section className="gw-box gw-wait" data-testid="gw-nomatch">
      <div className="title-brush text-[21px]">{wt('nomatch.title')}</div>
      <p className="gw-hint">{wt('nomatch.body')}</p>
    </section>
  );
}

function RewardRow({ reward }: { reward: Reward }) {
  return (
    <span className="gw-reward-row">
      {reward.map(r => (
        <span key={r.item} className="gw-reward-cell"><ItemIcon item={r.item} size={24} /><b className="num">{short(r.qty)}</b></span>
      ))}
    </span>
  );
}

/** Kết quả tuần: thắng thua, tổng sao hai bên, sao và lượt người xem góp, thưởng tuần (đã gửi thư khi đánh đủ lượt). */
export function ResultPanel({ status }: { status: GuildWarStatus }) {
  const r = status.result;
  const m = status.match;
  const key = r && m ? `${status.week}:${m.warId}` : '';
  useEffect(() => {
    if (!key || announced.has(key)) return;
    announced.add(key);
    if (r?.win) guildWarSfx.win(); else guildWarSfx.lose();
  }, [key, r?.win]);
  if (!r || !m) {
    return (
      <section className="gw-box gw-wait" data-testid="gw-result">
        <div className="title-brush text-[21px]">{wt(`phase.${status.phase}`)}</div>
        <p className="gw-hint">{status.phase === 'rest' ? wt('result.rest') : wt('result.no_war')}</p>
      </section>
    );
  }
  const wr = guildWarData.weekReward;
  const got = r.myAttacks >= wr.minAttacks;
  return (
    <section className={`gw-box gw-result ${r.win ? 'is-win' : 'is-lose'}`} data-testid="gw-result" data-win={r.win ? 1 : 0}>
      <div className="gw-result-seal font-brush">{r.win ? wt('fight.win') : wt('fight.lose')}</div>
      <div className={`title-brush brush-xl gw-result-title ${r.win ? 'text-gold' : 'text-lose'}`}>{r.win ? wt('result.win_title') : wt('result.lose_title')}</div>
      <p className="gw-hint text-center">{r.win ? wt('result.win_line') : wt('result.lose_line')}</p>
      <div className="gw-result-score">
        <span className="gw-result-side">
          <GuildBadge id={m.us.badge || 'trong_dong'} size={40} />
          <FitText className="gw-result-name">{m.us.name}</FitText>
          <b className="num text-ngoc">{m.us.stars}</b>
        </span>
        <span className="gw-result-vs font-brush">{wt('result.score')}</span>
        <span className="gw-result-side">
          <GuildBadge id={m.them.badge || 'den_long'} size={40} />
          <FitText className="gw-result-name">{m.them.name}</FitText>
          <b className="num text-lose">{m.them.stars}</b>
        </span>
      </div>
      <div className="gw-result-mine">
        <span className="gw-result-k">{wt('result.mine')}</span>
        <span className="flex items-center gap-1"><WarStar on size={14} /><b className="num">{wt('result.my_stars', { n: r.myStars })}</b></span>
        <span className="num">{wt('result.my_attacks', { n: r.myAttacks })}</span>
      </div>
      <div className="gw-result-reward">
        <div className="gw-result-k">{wt('result.reward')}</div>
        <RewardRow reward={r.win ? wr.win : wr.lose} />
        <div className="gw-result-k mt-1">{wt('result.per_star')}</div>
        <RewardRow reward={wr.perStar.map(x => ({ ...x, qty: x.qty * r.myStars }))} />
      </div>
      <div className={`gw-result-mail ${got ? '' : 'is-none'}`} data-testid="gw-result-mail">{got ? wt('result.mail') : wt('result.mail_none')}</div>
    </section>
  );
}

export function LogPanel({ log, usName, busy, more, onMore, cellName }: {
  log: GuildWarLogEntry[] | null; usName: string; busy: boolean; more: boolean; onMore: () => void;
  /** Tên ô theo bản đồ (Chính Môn, ô 3); không có bản đồ thì giữ id ô. */
  cellName?: (id: string, defender: string) => string;
}) {
  return (
    <section className="gw-box" data-testid="gw-log">
      <div className="gw-sec-title"><span className="font-brush text-[18px]">{wt('log.title')}</span></div>
      {log === null ? <div className="gw-empty">{wt('loading')}</div>
        : log.length === 0 ? <div className="gw-empty">{wt('log.empty')}</div>
        : (
          <ul className="gw-logs">
            {log.map((l, i) => (
              <li key={`${l.at}-${l.attackerId}-${i}`} className={`gw-log-row ${l.attackerGuild === usName ? 'is-us' : 'is-them'}`} data-testid="gw-log-row">
                <span className="gw-log-time num">{clock(l.at)}</span>
                <span className="min-w-0 flex-1">
                  <span className="gw-log-line">{wt('log.line', { attacker: l.attacker, cell: cellName?.(l.cell, l.defender) ?? `ô ${l.cell}`, defender: l.defender })}</span>
                  <span className="gw-log-guild">{l.attackerGuild}</span>
                </span>
                <span className="gw-log-res">
                  {l.stars > 0 ? <StarRow n={l.stars} size={10} /> : <span className="text-lose">{wt('log.lose')}</span>}
                  {l.gained > 0 && <b className="num">{wt('log.gained', { n: l.gained })}</b>}
                </span>
              </li>
            ))}
          </ul>
        )}
      {more && log && log.length > 0 && (
        <div className="mt-2 flex justify-center">
          <StoneButton size="sm" disabled={busy} onClick={onMore} data-testid="gw-log-more">{wt('log.more')}</StoneButton>
        </div>
      )}
    </section>
  );
}

export function RankPanel({ rows, season, myGuild }: { rows: GuildWarRankRow[] | null; season: number; myGuild: string }) {
  return (
    <section className="gw-box" data-testid="gw-rank">
      <div className="gw-sec-title">
        <span className="font-brush text-[18px]">{wt('rank.title', { n: season })}</span>
        <WarMedal size={28} />
      </div>
      <p className="gw-hint mt-0">{wt('rank.hint', { w: guildWarData.seasonWeeks })}</p>
      {rows === null ? <div className="gw-empty">{wt('loading')}</div>
        : rows.length === 0 ? <div className="gw-empty">{wt('rank.empty')}</div>
        : (
          <ol className="gw-ranks">
            {rows.map(r => {
              const mine = !!myGuild && r.guildId === myGuild;
              return (
                <li key={r.guildId} className={`gw-rank-row ${mine ? 'is-mine' : ''} ${r.rank <= 3 ? `is-top is-top${r.rank}` : ''}`}
                  data-testid={mine ? 'gw-rank-mine' : 'gw-rank-row'}>
                  <span className="gw-rank-no num">{r.rank}</span>
                  <GuildBadge id={r.badge || 'trong_dong'} size={30} />
                  <span className="min-w-0 flex-1">
                    <FitText className="gw-rank-name">{r.name}</FitText>
                    <span className="gw-rank-rec">{wt('rank.record', { w: r.wins, l: r.losses })}{mine ? `, ${wt('rank.mine')}` : ''}</span>
                  </span>
                  <span className="gw-rank-pts"><b className="num">{r.points}</b> {wt('rank.points')}</span>
                </li>
              );
            })}
          </ol>
        )}
    </section>
  );
}
