// Màn Bang (GuildChat.tsx, GuildBoss.tsx, guild.css, components/guild/**, net/guild.ts).
// Chưa có bang: sảnh tìm bang (components/guild/GuildLobby.tsx): gợi ý, tìm theo tên, xem bang, xin vào, lập bang (500 kim cương).
// Có bang: components/guild/GuildHall.tsx (Sảnh, Hội viên, Chat, Boss, Tiệm, Kỹ năng, Mảnh ở hàng đáy; Xếp hạng là nút nhỏ cạnh
// lối Bang Chiến ở hàng tiêu đề).
// Offline (không có backend) hiện khung "cần kết nối"; lỗi mạng có Thử lại. Bản dev `?mockguild=1` dùng dữ liệu giả của net/guild.ts
// (`&mockrole=none|member` cho sảnh hoặc thành viên thường, `&guildtab=chat|boss|shop|shards|members|skills|rank` mở thẳng tab,
// `&mockrank=top` cho bang của tôi lọt top bảng xếp hạng bang).
// data-testid: guild, guild-offline, guild-loading, guild-error, guild-retry, guild-mock.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GuildInfo, GuildMeResponse } from '@nxt/core';
import { useGame } from '../store';
import { Button, Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { guildOnline, loadGuild, mockGuild } from '../../net/guild';
import type { GuildResult } from '../../net/guild';
import { GuildLobby } from '../components/guild/GuildLobby';
import { GuildHall, GuildRankEntry, HALL_TABS, initialHallTab } from '../components/guild/GuildHall';
import type { HallTab } from '../components/guild/GuildHall';
import { ui } from '../components/guild/common';
import { GuildWarEntry } from '../components/guildwar/Entry';
import './guild.css';

export function Guild() {
  const [me, setMe] = useState<GuildMeResponse | null>(null);
  const [err, setErr] = useState<{ error: string; net?: boolean } | null>(null);
  const toastRef = useRef<ToastHandle>(null);
  const [tab, setTab] = useState<HallTab>(() => initialHallTab());
  const toast = useCallback((t: string) => toastRef.current?.show(t, 2400), []);
  const online = guildOnline();
  const go = useGame(s => s.go);

  const reload = useCallback(() => {
    void loadGuild().then(r => {
      if (r.ok) { setMe(r.data); setErr(null); } else setErr({ error: r.error, net: r.net });
    });
  }, []);
  useEffect(() => { if (online) reload(); }, [online, reload]);

  /** Kết quả của thao tác bang (tạo, vào, rời, đuổi, đổi chức, duyệt, sửa): ổn thì thay dữ liệu, lỗi thì báo. */
  const onMe = useCallback((r: GuildResult<GuildMeResponse>) => {
    if (r.ok) setMe(r.data);
    else toast(r.error);
  }, [toast]);

  return (
    // Khung màn con; có bang thì tab sảnh nằm ở hàng đáy cạnh nút Về, nút Xếp hạng và lối Bang Chiến cạnh tiêu đề.
    <ScreenShell testId="guild" className="gd-screen" title="Bang" scroll={false}
      right={me?.guild ? <><GuildRankEntry tab={tab} onTab={setTab} /><GuildWarEntry toast={toast} /></> : undefined}
      tabs={online && me?.guild ? HALL_TABS.map(t => ({ id: t.value, label: t.label, testId: `guild-tab-${t.value}` })) : undefined}
      tab={tab} onTab={t => setTab(t as HallTab)}>
      {mockGuild() && <div className="gd-mock" data-testid="guild-mock">Dữ liệu giả để xem giao diện</div>}
      {!online ? (
        <Offline onBack={() => go('home')} />
      ) : !me && !err ? (
        <div className="gd-empty mt-10" data-testid="guild-loading">Đang gõ cửa bang</div>
      ) : !me && err ? (
        <div className="gd-box mx-4 mt-8 text-center" data-testid="guild-error">
          <div className="font-brush text-[18px]">{err.net ? 'Chưa tới được máy chủ' : 'Không mở được bang'}</div>
          <p className="gd-hint">{err.error}</p>
          <Button tone="ngoc" className="mt-2" onClick={reload} data-testid="guild-retry">Thử lại</Button>
        </div>
      ) : me && me.guild ? (
        <GuildHall tab={tab} me={me as GuildMeResponse & { guild: GuildInfo }} onMe={onMe} reload={reload} toast={toast} />
      ) : me ? (
        <GuildLobby me={me} onMe={onMe} toast={toast} />
      ) : null}
      <Toast ref={toastRef} />
    </ScreenShell>
  );
}

function Offline({ onBack }: { onBack: () => void }) {
  return (
    <div className="gd-box mx-4 mt-8 text-center" data-testid="guild-offline">
      <div className="title-brush text-[24px]">{ui('offline_title', 'Bang cần kết nối mạng')}</div>
      <p className="gd-hint">
        {ui('offline_body', 'Bang là chỗ đông người: chat, bào boss chung, xin mảnh nhau. Bản chơi không mạng chưa có bang, nối mạng rồi quay lại nhé.')}
      </p>
      <Button className="mt-3" onClick={onBack}>Về nhà</Button>
    </div>
  );
}
