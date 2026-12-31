// Khối báo Liên Hoan Bang đầu tab Bang: giờ tiệc tới, đếm ngược khi còn trong ngày, nút vào khi phòng mở.
// data-testid: guild-party-entry.
import { useEffect, useState } from 'react';
import { guildPartyData, partyTimes } from '@nxt/data';
import { t } from '../../../i18n';
import { gameNow, useGame } from '../../store';
import { JadeButton, StoneButton } from '../GameButtons';
import { TrayArt } from './art';
import { leftText } from './text';
import './entry.css';

const SOON_MS = 12 * 3_600_000;

export function GuildPartyEntry() {
  const go = useGame(s => s.go);
  const [now, setNow] = useState(() => gameNow());
  useEffect(() => { const id = setInterval(() => setNow(gameNow()), 1000); return () => clearInterval(id); }, []);
  const p = partyTimes(now);
  const open = now >= p.openAt;
  const line = now >= p.startAt ? t('guild_party.ui.entry_live')
    : open ? `${t('guild_party.ui.entry_open')}, ${leftText(p.startAt - now)}`
    : p.startAt - now < SOON_MS ? t('guild_party.ui.entry_soon', { t: leftText(p.startAt - now) })
    : t('guild_party.ui.entry_far', { n: guildPartyData.minPlayers });
  const Btn = open ? JadeButton : StoneButton;
  return (
    <section className={`gd-box gp-entry ${open ? 'is-open' : ''}`}>
      <TrayArt level={3} size={46} />
      <div>
        <h3 className="font-brush">{t('guild_party.ui.name')}</h3>
        <p>{line}</p>
      </div>
      <Btn size="sm" onClick={() => go('guild_party')} data-testid="guild-party-entry">{t(open ? 'guild_party.ui.entry_go' : 'guild_party.ui.entry_see')}</Btn>
    </section>
  );
}
