// Boss Bang. Cả bang bào chung một thanh máu mỗi ngày, mỗi người
// guild.json boss.fightsPerDay lượt, đội là đội Săn Boss. Từ trên xuống: tranh boss hôm nay (public/ui/boss, khóa trong
// manifest.json) kèm dấu "Đã ngã"; thanh máu chung (số còn, phần trăm); lượt còn và nút Đánh (startGuildBoss gửi start_battle
// chế độ guild_boss, hết trận về màn Bang); thưởng mỗi lượt và thưởng khi boss ngã; top sát thương hôm nay của bang.
// data-testid: guild-boss, guild-boss-art, guild-boss-hp, guild-boss-left, guild-boss-fight, guild-boss-team, guild-boss-top.
import { useEffect, useState } from 'react';
import { bossLineup, defaultContent, sweepLock } from '@nxt/core';
import type { GuildInfo } from '@nxt/core';
import { content, guildData } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { useGame } from '../store';
import { Bar, Button, FitText, fmt, Portrait, short } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { SweepButton } from '../components/SweepButton';
import { mockBossHit, mockGuild } from '../../net/guild';
import { myId } from '../components/guild/GuildHall';
import { ui, useGuildDaily } from '../components/guild/common';
import { assetMap, assetUrl } from '../../assets/url';

let artPromise: Promise<Record<string, string>> | null = null;
function bossArt(): Promise<Record<string, string>> {
  artPromise ??= fetch(assetUrl('/ui/boss/manifest.json'))
    .then(r => (r.ok ? r.json() : {}))
    .then(j => (j && typeof j === 'object' ? assetMap(j as Record<string, unknown>) : {}))
    .catch(() => ({}));
  return artPromise;
}

function RewardLine({ reward }: { reward: Reward }) {
  if (!reward.length) return <span className="text-muted">Đang chốt</span>;
  return <>{reward.map(r => <span key={r.item} className="inline-flex items-center gap-0.5"><ItemIcon item={r.item} size={16} /><b className="num">{short(r.qty)}</b></span>)}</>;
}

export function GuildBoss({ guild, reload, toast }: { guild: GuildInfo; reload: () => void; toast: (t: string) => void }) {
  const b = guild.boss;
  const daily = useGuildDaily();
  const [art, setArt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const teamSize = useGame(s => bossLineup(s.state).slots.length);
  // Càn quét Boss Bang theo kỷ lục (guild.bossBest), khóa theo VIP.
  const vipLock = useGame(s => sweepLock(s.state, 'guild_boss', defaultContent()));
  const best = useGame(s => s.state.guild.bossBest ?? 0);
  useEffect(() => { let live = true; void bossArt().then(m => { if (live) setArt(m[b.boss] ?? null); }); return () => { live = false; }; }, [b.boss]);
  const left = Math.max(0, guildData.boss.fightsPerDay - daily.bossFights);
  const pct = b.maxHp > 0 ? Math.max(0, b.hp) / b.maxHp : 0;
  const name = content.heroes[b.boss]?.name ?? b.boss;
  const mine = myId({ guild, rejoinAt: 0, serverNow: 0 });
  const myRank = b.top.findIndex(t => t.playerId === mine);
  const fight = () => {
    if (mockGuild()) {
      // Dữ liệu giả: không có trận thật, chỉ bào máu để xem thanh máu và top đổi.
      mockBossHit(Math.round(b.maxHp * 0.03));
      toast('Dữ liệu giả: bào 3% máu, không vào trận.');
      reload();
      return;
    }
    setBusy(true);
    const err = useGame.getState().startGuildBoss(b.boss);
    setBusy(false);
    if (err) toast(err);
  };
  return (
    <div className="no-scrollbar flex-1 overflow-y-auto px-3 pb-6" data-testid="guild-boss">
      <div className="gd-boss-scene">
        {art
          ? <img className="gd-boss-art" src={art} alt={name} width={768} height={512} draggable={false} decoding="async" data-testid="guild-boss-art" />
          : <div className="gd-boss-art gd-boss-fb"><Portrait heroId={b.boss} flip className="w-24 rounded-2xl border-[3px]" /></div>}
        <div className="gd-boss-plate">
          <span className="gd-boss-kicker font-brush text-[13px]">{ui('boss_title', 'Boss Bang hôm nay')}</span>
          <FitText className="title-brush text-[24px] leading-none">{name}</FitText>
        </div>
        {b.killed && <span className="gd-boss-stamp title-brush">Đã ngã</span>}
      </div>

      <section className="gd-box">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-brush text-[16px]">Máu chung của bang</span>
          <span className="num text-[12px] text-muted">{(pct * 100).toFixed(1).replace('.', ',')}%</span>
        </div>
        <Bar value={pct} kind="enemy" className="mt-1 h-4" />
        <div className="gd-boss-hp" data-testid="guild-boss-hp">
          {b.killed
            ? <span><b className="text-son">Boss đã ngã</b>, thưởng gửi qua thư cho mọi người đã đánh.</span>
            : <span>Còn <b className="num text-cream">{fmt(b.hp)}</b> / <span className="num">{short(b.maxHp)}</span></span>}
        </div>
        <div className="gd-boss-act">
          <div className="min-w-0 flex-1 text-[12px]">
            <div data-testid="guild-boss-left">Lượt hôm nay: <b className="num text-gold">{left}</b>/{guildData.boss.fightsPerDay}</div>
            <div className="text-muted" data-testid="guild-boss-team">Đội ra trận: <b className="num">{teamSize}</b> tướng</div>
          </div>
          <Button tone="son" size="lg" disabled={busy || left <= 0 || b.killed || teamSize === 0} onClick={fight} data-testid="guild-boss-fight">
            {b.killed ? 'Đã ngã' : left <= 0 ? 'Hết lượt' : teamSize === 0 ? 'Chưa có đội' : 'Đánh'}
          </Button>
        </div>
        <div className="mt-1.5">
          <SweepButton block testId="guild-boss-sweep" label={`Càn quét ${left} lượt theo kỷ lục`} lock={vipLock}
            why={best <= 0 ? 'Đánh một trận để có kỷ lục' : b.killed ? 'Boss đã ngã' : left <= 0 ? 'Hết lượt hôm nay' : teamSize === 0 ? 'Chưa có đội' : ''}
            cmd={{ kind: 'guild_boss_sweep' }}
            onDone={m => { toast(`Càn quét ${String(m['count'] ?? 0)} lượt, bào ${fmt(Number(m['damage'] ?? 0))} máu`); reload(); }} onError={toast} />
        </div>
        <div className="gd-boss-rw">
          <span>Mỗi lượt <RewardLine reward={guildData.boss.rewardPerFight} /></span>
          <span>Boss ngã <RewardLine reward={guildData.boss.killReward} /></span>
        </div>
        <p className="gd-hint">{ui('boss_hint', 'Đội đánh là đội Săn Boss. Sát thương càng cao, Công Đức càng nhiều.')}</p>
      </section>

      <section className="gd-box" data-testid="guild-boss-top">
        <div className="gd-sec-title">
          <span className="font-brush text-[17px]">Top sát thương hôm nay</span>
          <span className="text-[12px] text-muted">{myRank >= 0 ? <>Bạn hạng <b className="num text-gold">{myRank + 1}</b></> : 'Bạn chưa đánh'}</span>
        </div>
        {b.top.length === 0 && <div className="gd-empty">Chưa ai đánh. Người đầu tiên được tiếng.</div>}
        <ol className="gd-top">
          {b.top.slice(0, 10).map((t, i) => {
            const m = guild.members.find(x => x.playerId === t.playerId);
            return (
              <li key={t.playerId} className={t.playerId === mine ? 'is-me' : ''} data-rank={i + 1}>
                <span className="gd-top-rank num">{i + 1}</span>
                {m?.avatar && content.heroes[m.avatar] ? <Portrait heroId={m.avatar} className="w-7 rounded-md border-2" /> : <span className="gd-ava-fb gd-ava-sm">{t.name.slice(0, 1)}</span>}
                <FitText className="min-w-0 flex-1 text-[13px] font-bold">{t.name}</FitText>
                <span className="num text-[13px]">{short(t.damage)}</span>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
