// Màn Liên Hoan Bang: phòng chờ, đố vui, dọn mâm, lì xì. Server giữ nhịp, màn chỉ vẽ PartyView nhận được.
// data-testid: guild-party, party-<giai đoạn>, party-opt-<i>, party-timer, party-lixi-open, party-mail, party-retry.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { PartyView } from '@nxt/core';
import { guildPartyData, partyTimes } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { audio } from '../../audio';
import { t, tRaw } from '../../i18n';
import { openPartyRoom, partyMockMode, partyOnline } from '../../net/guildparty';
import type { PartyConn, PartyStatus } from '../../net/guildparty';
import { refreshState } from '../../net/sync';
import { useAttnMotionOff } from '../attn';
import { gameNow, useGame } from '../store';
import { GoldButton, JadeButton, StoneButton } from '../components/GameButtons';
import { ItemIcon } from '../components/ItemIcon';
import { Portrait } from '../components/Portrait';
import { ScreenShell } from '../components/ScreenShell';
import { Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { LixiArt, partyBg, quizArt, TrayArt } from '../components/guildparty/art';
import { leftText } from '../components/guildparty/text';
import './guild-party.css';

const ui = (k: string, v?: Record<string, string | number>) => t(`guild_party.ui.${k}`, v);
const D = guildPartyData;

export function GuildParty() {
  const go = useGame(s => s.go);
  const hasGuild = useGame(s => !!s.state.guild.id) || !!partyMockMode();
  const online = partyOnline();
  const [view, setView] = useState<PartyView | null>(null);
  const [status, setStatus] = useState<PartyStatus>('connecting');
  const [error, setError] = useState('');
  const [skew, setSkew] = useState(0);
  const conn = useRef<PartyConn | null>(null);
  const toast = useRef<ToastHandle>(null);

  useEffect(() => {
    if (!online || !hasGuild) return;
    const c = openPartyRoom({
      onView: v => { setSkew(v.now - Date.now()); setView(v); },
      onCount: (here, answered, n) => setView(v => (v && v.n === n ? { ...v, here, answered } : v)),
      onAck: (n, pick) => setView(v => (v && v.n === n ? { ...v, pick } : v)),
      onStatus: (s, e) => { setStatus(s); setError(e); },
      onError: e => toast.current?.show(e)
    });
    conn.current = c;
    return () => { conn.current = null; c.close(); };
  }, [online, hasGuild]);

  const phase = view?.phase;
  // Thư thưởng do server gửi lúc chia lì xì, kéo state về để hộp Thư có ngay.
  useEffect(() => {
    if (phase !== 'done' || partyMockMode()) return;
    const id = window.setTimeout(() => void refreshState(), 1500);
    return () => window.clearTimeout(id);
  }, [phase]);

  let body: ReactNode;
  if (!hasGuild || status === 'out') {
    body = <Notice title={ui('error_title')} text={error || ui('no_guild')} action={<JadeButton onClick={() => go('guild')}>{ui('back_guild')}</JadeButton>} />;
  } else if (!online) {
    body = <><Notice title={ui('offline_title')} text={ui('offline_body')} /><Rules /></>;
  } else if (!view) {
    body = status === 'offline'
      ? <><Notice title={ui('error_title')} text={error} action={<JadeButton onClick={() => conn.current?.retry()} data-testid="party-retry">{ui('retry')}</JadeButton>} /><Rules /></>
      : <p className="gp-wait" role="status">{ui('connecting')}</p>;
  } else {
    body = <Room v={view} skew={skew} answer={(n, p) => conn.current?.answer(n, p) ?? false} />;
  }

  return (
    <ScreenShell title={ui('name')} backTo="guild" testId="guild-party" className="gp-screen" bodyClassName="gp-body">
      <div className="gp-bg" style={{ backgroundImage: `linear-gradient(180deg, rgb(16 23 21 / 0.25), rgb(16 23 21 / 0.72) 30%), url(${partyBg()})` }} aria-hidden />
      {view && status !== 'online' && status !== 'out' && <p className="gp-lost" role="status">{ui('reconnecting')}</p>}
      {body}
      <Toast ref={toast} />
    </ScreenShell>
  );
}

function useClock(skew: number, ms = 250): number {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    setNow(Date.now() + skew);
    const id = setInterval(() => setNow(Date.now() + skew), ms);
    return () => clearInterval(id);
  }, [skew, ms]);
  return now;
}

function Room({ v, skew, answer }: { v: PartyView; skew: number; answer: (n: number, pick: number) => boolean }) {
  switch (v.phase) {
    case 'idle': return <Idle v={v} skew={skew} />;
    case 'lobby': case 'gather': return <Lobby v={v} skew={skew} />;
    case 'question': case 'reveal': return <Quiz key={v.n} v={v} skew={skew} answer={answer} />;
    case 'feast': return <Feast v={v} />;
    case 'lixi': return <Lixi v={v} />;
    case 'done': return <Done v={v} />;
    default: return <><Notice title={ui('short_title')} text={ui('short_body', { n: v.min })} testId="party-short" /><Rules /></>;
  }
}

function Notice({ title, text, action, testId }: { title: string; text: string; action?: ReactNode; testId?: string }) {
  return (
    <section className="gp-paper gp-notice" data-testid={testId ?? 'party-notice'}>
      <h2 className="font-brush">{title}</h2>
      <p>{text}</p>
      {action}
    </section>
  );
}

function Rules() {
  return (
    <section className="gp-panel gp-rules">
      <h2 className="font-brush">{ui('rules_title')}</h2>
      <ol>{(tRaw<string[]>('guild_party.rules') ?? []).map(r => <li key={r}>{r}</li>)}</ol>
    </section>
  );
}

function Idle({ v, skew }: { v: PartyView; skew: number }) {
  const now = useClock(skew, 1000);
  const start = v.startAt || partyTimes(gameNow()).startAt;
  const last = v.last;
  return (
    <div className="gp-col" data-testid="party-idle">
      <section className="gp-paper gp-hero">
        <TrayArt level={3} size={104} />
        <h2 className="font-brush">{ui('when')}</h2>
        <p className="gp-big num">{ui('idle_left', { t: leftText(start - now) })}</p>
        <p>{ui('idle_open', { m: D.schedule.lobbyMinutes })}</p>
      </section>
      {last && (
        <section className="gp-panel gp-last">
          <h2 className="font-brush">{ui('last_title')}</h2>
          <ScoreRoad score={last.score} />
          {last.top && <p>{ui('lixi_top', { name: last.top.name, n: last.top.qty })}</p>}
        </section>
      )}
      <Rules />
    </div>
  );
}

function Lobby({ v, skew }: { v: PartyView; skew: number }) {
  const now = useClock(skew);
  const gather = v.phase === 'gather';
  const late = now >= v.startAt;
  const missing = Math.max(0, v.min - v.here);
  const seats = Math.max(v.min, v.guests.length);
  return (
    <div className="gp-col" data-testid="party-lobby">
      <section className="gp-paper gp-hero">
        <h2 className="font-brush">{gather ? ui('gather') : ui('lobby_title')}</h2>
        <p className="gp-sub">{gather ? '' : ui(late ? 'lobby_wait' : 'lobby_start')}</p>
        <p className="gp-big num" data-testid="party-timer">{leftText((gather ? v.endsAt : late ? v.lastStart : v.startAt) - now)}</p>
        <p className="gp-need" role="status">{missing ? ui('lobby_need', { n: missing }) : ui('lobby_enough')}</p>
      </section>
      <section className="gp-panel">
        <h2 className="font-brush">{ui('seats', { n: v.here })}</h2>
        <ul className="gp-seats">
          {Array.from({ length: seats }, (_, i) => {
            const g = v.guests[i];
            return (
              <li key={i} className={g ? (g.me ? 'is-me' : '') : 'is-empty'}>
                <span className="gp-face">{g && <Portrait heroId={g.avatar || 'chu_cuoi'} />}</span>
                {g && <span className="gp-name">{g.me ? ui('me') : g.name}</span>}
              </li>
            );
          })}
        </ul>
      </section>
      <Rules />
    </div>
  );
}

function Quiz({ v, skew, answer }: { v: PartyView; skew: number; answer: (n: number, pick: number) => boolean }) {
  const now = useClock(skew);
  const still = useAttnMotionOff();
  const [sent, setSent] = useState<number | null>(null);
  const q = v.question!;
  const rv = v.reveal;
  const pick = v.pick ?? sent;
  const left = Math.max(0, v.endsAt - now);
  useEffect(() => { if (v.pick !== null) setSent(null); }, [v.pick]);
  // Gửi mà không có hồi âm (rớt mạng) thì mở lại nút cho bấm lần nữa.
  useEffect(() => {
    if (sent === null) return;
    const id = window.setTimeout(() => setSent(null), 3000);
    return () => window.clearTimeout(id);
  }, [sent]);
  const good = !!rv && v.pick === rv.right;
  useEffect(() => { if (good) audio.play('ui_reward'); }, [good]);

  return (
    <div className="gp-col gp-quiz" data-testid={rv ? 'party-reveal' : 'party-question'}>
      <div className="gp-qhead">
        <span><b className="num">{ui('count', { i: v.n + 1, n: v.total })}</b> {ui(`kind_${q.kind}`)}</span>
        <span className={`gp-clock num ${!rv && left < 5000 ? 'is-low' : ''}`} data-testid="party-timer" role="timer">{rv ? '' : Math.ceil(left / 1000)}</span>
      </div>
      <div className="gp-time" aria-hidden><i style={{ transform: `scaleX(${rv ? 0 : Math.min(1, left / (q.seconds * 1000))})`, transition: still ? 'none' : undefined }} /></div>
      <section className={`gp-paper gp-ask is-${q.kind}`}>
        {q.art && <img className={`gp-pic is-${q.kind} ${rv ? 'is-shown' : ''}`} src={quizArt(q.art)} alt={ui(`kind_${q.kind}`)} width={150} height={150} draggable={false} />}
        <h2>{q.text.split('____').flatMap((s, i) => (i ? [<span key={i} className={`gp-blank ${rv ? 'is-filled' : ''}`}>{rv ? q.options[rv.right] : ''}</span>, s] : [s]))}</h2>
      </section>
      <div className="gp-opts">
        {q.options.map((o, i) => (
          <button key={o} type="button" data-testid={`party-opt-${i}`} aria-pressed={pick === i} disabled={!!rv || pick !== null}
            className={`gp-opt ${pick === i ? 'is-pick' : ''} ${rv ? (i === rv.right ? 'is-right' : 'is-off') : ''}`}
            onClick={() => { if (answer(v.n, i)) { setSent(i); audio.play('ui_click'); } }}>
            <span>{o}</span>
            {rv && <small className="num">{ui('picked', { n: rv.counts[i]! })}</small>}
          </button>
        ))}
      </div>
      <p className={`gp-line ${rv ? (good ? 'is-good' : 'is-bad') : ''}`} role="status">
        {rv
          ? <><b>{v.pick === null ? ui('missed') : ui(good ? 'right' : 'wrong')}.</b> {rv.correct ? ui('reveal_some', { n: rv.correct, p: rv.correct * D.point }) : ui('reveal_none')}</>
          : <>{pick !== null && `${ui('locked')}. `}{ui('answered', { n: v.answered, m: v.here })}</>}
      </p>
      <ScoreRoad score={v.score} />
    </div>
  );
}

/** Đường điểm cả bàn với ba mốc mâm cỗ. */
function ScoreRoad({ score }: { score: number }) {
  const max = D.tiers.at(-1)!.points;
  return (
    <div className="gp-road">
      <p><span>{ui('score')}</span><b className="num">{score}</b></p>
      <div className="gp-road-bar">
        <i style={{ transform: `scaleX(${Math.min(1, score / max)})` }} />
        {D.tiers.map((x, i) => (
          <span key={x.id} className={score >= x.points ? 'is-on' : ''} style={{ '--at': `${(x.points / max) * 100}%` } as CSSProperties}>
            <TrayArt level={i + 1} size={44} /><small className="num">{x.points}</small>
          </span>
        ))}
      </div>
    </div>
  );
}

function Gift({ reward }: { reward: Reward }) {
  return <div className="gp-gift">{reward.map(r => <ItemIcon key={r.item} item={r.item} qty={r.qty} size={46} showQty />)}</div>;
}

function Feast({ v }: { v: PartyView }) {
  const got = D.tiers[v.tier - 1];
  return (
    <div className="gp-col" data-testid="party-feast">
      <section className="gp-paper gp-hero">
        <h2 className="font-brush">{ui('feast_title')}</h2>
        <p className="gp-big num">{v.score}</p>
        <p>{got ? ui('feast_got', { t: t(`guild_party.tiers.${got.id}`) }) : ui('feast_none')}</p>
      </section>
      <ul className="gp-trays">
        {D.tiers.map((x, i) => (
          <li key={x.id} className={`gp-panel ${i < v.tier ? 'is-on' : ''}`}>
            <TrayArt level={i + 1} size={68} />
            <b>{t(`guild_party.tiers.${x.id}`)}</b>
            <small className="num">{ui('tier_at', { n: x.points })}</small>
            <Gift reward={x.reward} />
          </li>
        ))}
      </ul>
      {!!v.fast?.length && (
        <section className="gp-panel gp-fast">
          <h2 className="font-brush">{ui('fast_title')}</h2>
          <ol>
            {v.fast.map((f, i) => (
              <li key={i} className={f.me ? 'is-me' : ''}>
                <b className="num">{i + 1}</b><span className="gp-name">{f.me ? ui('me') : f.name}</span><small className="num">{ui('fast_right', { n: f.right })}</small>
                <Gift reward={D.fast[i]!} />
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Lixi({ v }: { v: PartyView }) {
  const [open, setOpen] = useState(false);
  const x = v.lixi!;
  return (
    <div className="gp-col gp-center" data-testid="party-lixi">
      <section className="gp-paper gp-hero">
        <h2 className="font-brush">{ui('lixi_title', { name: v.host })}</h2>
        <p>{ui('lixi_fund', { n: x.fund, m: x.heads })}</p>
        <div className={`gp-lixi ${open ? 'is-open' : ''}`}><LixiArt size={150} open={open || !x.mine} /></div>
        {!x.mine ? <p>{ui('lixi_none')}</p>
          : open ? <div className="gp-big num"><ItemIcon item={D.fund.item} size={34} /> {x.mine}</div>
          : <GoldButton onClick={() => { setOpen(true); audio.play('ui_reward'); }} data-testid="party-lixi-open">{ui('lixi_open')}</GoldButton>}
      </section>
      {x.top && (open || !x.mine) && <p className="gp-panel gp-top" role="status">{ui('lixi_top', { name: x.top.me ? ui('me') : x.top.name, n: x.top.qty })}</p>}
    </div>
  );
}

function Done({ v }: { v: PartyView }) {
  const go = useGame(s => s.go);
  return (
    <div className="gp-col gp-center" data-testid="party-done">
      <section className="gp-paper gp-hero">
        <h2 className="font-brush">{ui('done_title')}</h2>
        {v.gift ? <><Gift reward={v.gift} /><p>{ui('done_mail')}</p></> : <p>{ui('done_absent')}</p>}
        <div className="gp-btns">
          <StoneButton onClick={() => go('guild')}>{ui('back_guild')}</StoneButton>
          {v.gift && <JadeButton onClick={() => go('mail')} data-testid="party-mail">{ui('done_mail_btn')}</JadeButton>}
        </div>
      </section>
      <section className="gp-panel gp-last">
        <ScoreRoad score={v.score} />
        {!!v.lixi?.mine && <p>{ui('lixi_mine')}: <b className="num">{v.lixi.mine}</b> Kim Cương</p>}
        {v.lixi?.top && <p>{ui('lixi_top', { name: v.lixi.top.me ? ui('me') : v.lixi.top.name, n: v.lixi.top.qty })}</p>}
      </section>
    </div>
  );
}
