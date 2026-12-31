// Nút vào Bang chiến ở màn Bang: Ô Chức Năng nhỏ ở góc phải TopBar của màn Bang khi đã có bang.
// Chưa qua ải mở tính năng (unlocks.json guild_war) thì báo ải mở bằng toast của màn Bang, không chuyển màn.
// data-testid: guild-war-entry.
import { defaultContent, isUnlocked, unlockStage } from '@nxt/core';
import { stageDef } from '@nxt/data';
import { useGame } from '../../store';
import { StoneButton } from '../ui';
import { wt } from './text';

export function GuildWarEntry({ toast }: { toast: (t: string) => void }) {
  const open = useGame(s => isUnlocked('guild_war', s.state, defaultContent()));
  const go = useGame(s => s.go);
  const onClick = () => {
    if (open) { go('guild_war'); return; }
    toast(wt('entry_locked', { stage: stageDef(unlockStage('guild_war', defaultContent())).label }));
  };
  return (
    <StoneButton size="sm" className={`gw-entry ${open ? '' : 'is-locked'}`} onClick={onClick} data-testid="guild-war-entry">
      {wt('entry')}
    </StoneButton>
  );
}
