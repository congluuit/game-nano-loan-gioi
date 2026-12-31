// Màn Hồ sơ. Mở bằng openProfile của store.
// Đầu màn là thẻ hồ sơ: chân dung trong khung (khung vẽ bằng CSS theo id ở profile.css, ảnh để sau), tên và nút Đổi tên, danh
// hiệu đang đeo, cấp VIP, lực chiến đội chiến dịch, số ngày gắn bó. Dưới là bốn tab:
//   - Chân dung: lưới tướng đã sở hữu, chạm là set_profile { avatar }.
//   - Khung: mọi khung trong profile.json, khung chưa mở ghi điều kiện (ải, VIP, danh hiệu), chạm khung đã mở là set_profile { frame }.
//   - Danh hiệu: danh hiệu đã có, Đeo hoặc Tháo bằng set_title; chưa có thì chỉ lối sang Nhiệm vụ.
//   - Thống kê: số đọc thẳng từ state (ải, tướng, ngày, tháp, đấu trường, chiêu mộ, sát thương...).
// Hộp Đổi tên: ô nhập, đếm ký tự, lỗi tên theo nameError của @nxt/data, giá (lần đầu miễn phí, sau đó rename.cost); nút trả phí
// là Kim Nén (tone gold). Màn không tự kiểm tra luật trừ tiền: lý do từ chối lấy từ lỗi của core.
// data-testid: profile, profile-card, profile-name, profile-rename, profile-power, profile-tab-<tab>, profile-avatar-<heroId>,
// profile-frame-<id>, profile-title-on-<id>, profile-title-off, profile-stats, rename-dialog, rename-input, rename-ok, rename-cancel.
// Khung mở theo vật phẩm (unlock.item, nguồn unlock.source hoặc sự kiện có vật phẩm đó trong quà) ghi "Nhận từ
// <tên sự kiện>"; xét mở bằng frameUnlocked của @nxt/core (core giữ luật, kể cả vật phẩm). Trường lạ đọc an toàn.
import { useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { activeFlag, activeGreeting, cosmeticOwned, defaultContent, frameUnlocked, isUnlocked, releasedHeroOrder, skinOf, UGC_TITLE, vipLevel } from '@nxt/core';
import { achievementTextOf, activeFrameId, cleanName, content, eventsData, eventTextOf, itemDef, nameError, profileData, RENAME_SEEN, ugcText } from '@nxt/data';
import type { FrameDef } from '@nxt/data';
import { teamPower } from '@nxt/sim';
import { gameNow, lineupInput, selState, useGame } from '../store';
import { markErrorShown } from '../cmdError';
import { Button, Dialog, Modal, Portrait, Toast, fmt, short, FitText } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ItemIcon } from '../components/ItemIcon';
import { ScreenShell } from '../components/ScreenShell';
import { heroTier, RARITY_TIERS } from '../rarity';
import { PowerNumber } from '../components/PowerNumber';
import { PowerFire } from '../components/PowerFire';
import { FlagImg } from '../components/FlagImg';
import { t } from '../../i18n';
import './profile.css';

type Tab = 'avatar' | 'frame' | 'title' | 'meme' | 'stats';
const TABS: { value: Tab; label: string }[] = [
  { value: 'avatar', label: 'Ảnh' },
  { value: 'frame', label: 'Khung' },
  { value: 'title', label: 'Danh hiệu' },
  { value: 'meme', label: 'Cờ, chào' },
  { value: 'stats', label: 'Thống kê' }
];

const DAY = 86_400_000;

/** Lỗi của core có dạng "<lệnh>: <lý do>", người chơi chỉ cần lý do. */
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');

/** Tên danh hiệu từ id `<chuỗi>:<bậc>`. */
function titleName(id: string) {
  if (id === UGC_TITLE) return ugcText.title_name;
  const [chain = '', tier = '0'] = id.split(':');
  return achievementTextOf(chain).tiers[Number(tier)] ?? id;
}

/** Tên sự kiện có vật phẩm item trong quà (mốc, đăng nhập, cửa hàng); rỗng khi không thấy. */
function eventSourceName(item: string): string {
  const has = (r: readonly { item: string }[] | undefined) => !!r?.some(x => x.item === item);
  const e = eventsData.events.find(d =>
    d.points?.milestones.some(m => has(m.reward)) || d.login?.some(has) || d.shop?.goods.some(g => has(g.reward)));
  return e ? eventTextOf(e.id).name : '';
}

/** Tên vật phẩm, rỗng khi id lạ. */
function itemName(id: string): string {
  try { return itemDef(id).name; } catch { return ''; }
}

/** Chỗ mua đồ trang trí, rỗng khi không quầy nào bán. */
function buyAt(item: string): string {
  const sells = (id: string) => !!defaultContent().shops?.shops.find(s => s.id === id)?.pool.some(g => g.item === item);
  return sells('tiem_meme') ? t('stickers.profile.need') : sells('can_nao') ? t('stickers.profile.need_duel') : '';
}

/** Điều kiện mở khung bằng chữ. Khung theo vật phẩm: "Nhận từ <sự kiện>", không rõ nguồn thì "Cần <vật phẩm>". */
function frameNeed(f: FrameDef): string {
  const u = f.unlock as FrameDef['unlock'] & { item?: unknown; source?: unknown };
  const parts: string[] = [];
  if (typeof u.item === 'string') {
    const at = buyAt(u.item);
    if (at) return at;
    const src = typeof u.source === 'string' ? eventTextOf(u.source).name : eventSourceName(u.item);
    parts.push(src ? `Nhận từ ${src}` : `Cần ${itemName(u.item) || u.item}`);
  }
  if (u.stage !== undefined) parts.push(`Qua ải ${u.stage}`);
  if (u.vip !== undefined) parts.push(`VIP ${u.vip}`);
  if (u.title !== undefined) parts.push(`Danh hiệu ${titleName(u.title)}`);
  return parts.length > 0 ? parts.join(', ') : 'Có sẵn';
}

/** Chân dung trong khung. size là độ rộng ngoài (px). */
export function FramedPortrait({ heroId, frame, size, className = '', skin }: { heroId: string; frame: string; size: number; className?: string; skin?: string }) {
  return (
    <div className={`pf-frame pf-frame-${activeFrameId(frame)} ${className}`} style={{ width: size, height: size, '--pf-pad': `${Math.round(size * 0.075)}px` } as CSSProperties}>
      <Portrait heroId={heroId} skin={skin} className="pf-frame-face w-full" />
    </div>
  );
}

export function Profile() {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const openQuests = () => useGame.getState().go('quests');
  const [tab, setTab] = useState<Tab>('avatar');
  const [renaming, setRenaming] = useState(false);
  const toast = useRef<ToastHandle>(null);
  const gc = defaultContent();

  const p = state.profile;
  const avatar = state.heroes[p.avatar] ? p.avatar : Object.keys(state.heroes)[0] ?? p.avatar;
  const vip = vipLevel(state, gc);
  const power = useMemo(() => teamPower(lineupInput(state), content), [state.lineups.campaign, state.heroes, state.equipment]);
  const days = Math.max(1, Math.floor((gameNow() - p.createdAt) / DAY) + 1);
  const frameId = activeFrameId(p.frame);
  const frameName = profileData.frames.find(f => f.id === frameId)?.name ?? '';

  const run = (cmd: Parameters<typeof dispatch>[0], okText: string) => {
    const r = dispatch(cmd);
    toast.current?.show(r.ok ? okText : reason(r.error));
    return r.ok;
  };

  return (
    // Khung màn con; tab Chân dung, Khung, Danh hiệu, Thống kê xuống hàng đáy cạnh nút Về.
    <ScreenShell testId="profile" className="pf-shell" title="Hồ sơ" scroll={false}
      tabs={TABS.map(t => ({ id: t.value, label: t.label, testId: `profile-tab-${t.value}` }))}
      tab={tab} onTab={t => setTab(t as Tab)}>
      <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-3 pb-4">
        <div className="panel frame-corners pf-card" data-testid="profile-card">
          <FramedPortrait heroId={avatar} skin={skinOf(state, avatar)} frame={p.frame} size={104} className="pf-card-face" />
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-1.5">
              <h2 className="pf-name min-w-0 flex-1" data-testid="profile-name">{p.name}</h2>
              <Button size="sm" tone="ngoc" className="shrink-0" onClick={() => setRenaming(true)} data-testid="profile-rename">Đổi tên</Button>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="pf-vip">VIP {vip}</span>
              <span className="chip pf-chip">{p.title ? titleName(p.title) : 'Chưa đeo danh hiệu'}</span>
            </div>
            <div className="pf-power" data-testid="profile-power">
              <span className="pf-power-label">Lực chiến</span>
              <span className="pw-brush"><PowerFire /><PowerNumber value={power} size="md" glyph={false} /></span>
            </div>
            <div className="mt-1 text-[11px] font-bold text-muted">Khung {frameName}. Gắn bó {days} ngày</div>
          </div>
        </div>

        <div>
          <div className="paper px-2.5 py-3">
            {tab === 'avatar' && <AvatarGrid current={avatar} onPick={id => run({ kind: 'set_profile', avatar: id }, `Đổi chân dung thành ${content.heroes[id]?.name ?? id}`)} />}
            {tab === 'frame' && (
              <FrameGrid avatar={avatar} current={frameId}
                onPick={f => run({ kind: 'set_profile', frame: f.id }, `Đã đeo khung ${f.name}`)} />
            )}
            {tab === 'title' && (
              <TitleList worn={p.title} owned={state.quests.titles} onGo={openQuests}
                onSet={(id, name) => run({ kind: 'set_title', title: id }, id ? `Đã đeo danh hiệu ${name}` : 'Đã tháo danh hiệu')} />
            )}
            {tab === 'meme' && <MemeTab run={run} />}
            {tab === 'stats' && <Stats days={days} />}
          </div>
        </div>
      </div>
      {renaming && <RenameDialog onClose={() => setRenaming(false)} onDone={name => toast.current?.show(`Từ nay gọi là ${name}`)} />}
      <Toast ref={toast} className="top-24" />
    </ScreenShell>
  );
}

// Chân dung

function AvatarGrid({ current, onPick }: { current: string; onPick: (id: string) => void }) {
  const heroes = useGame(s => s.state.heroes);
  const state = useGame(selState);
  const ids = useMemo(() => {
    const rank = (id: string) => RARITY_TIERS.indexOf(heroTier(content.heroes[id]!, heroes[id]));
    return Object.keys(heroes).filter(id => content.heroes[id])
      .sort((a, b) => rank(b) - rank(a) || content.heroes[a]!.name.localeCompare(content.heroes[b]!.name, 'vi'));
  }, [heroes]);
  return (
    <>
      <p className="mb-2 text-center text-[12px] font-bold text-inkmuted">Chọn tướng làm mặt đại diện. Chỉ tướng đã về đội mới chịu chụp ảnh.</p>
      <div className="pf-grid">
        {ids.map(id => (
          <button key={id} type="button" className={`pf-pick ${id === current ? 'is-on' : ''}`} data-testid={`profile-avatar-${id}`}
            onClick={() => { if (id !== current) onPick(id); }}>
            <Portrait heroId={id} skin={skinOf(state, id)} className="w-full rounded-[10px]" />
            <FitText className="pf-pick-name">{content.heroes[id]!.name}</FitText>
          </button>
        ))}
      </div>
    </>
  );
}

// Khung

function FrameGrid({ avatar, current, onPick }: { avatar: string; current: string; onPick: (f: FrameDef) => void }) {
  const state = useGame(selState);
  const gc = defaultContent();
  return (
    <div className="grid grid-cols-3 gap-2">
      {profileData.frames.map(f => {
        const open = frameUnlocked(state, f, gc);
        const on = f.id === current;
        return (
          <button key={f.id} type="button" className={`pf-frame-cell paper-well ${on ? 'is-on' : ''} ${open ? '' : 'is-locked'}`}
            data-testid={`profile-frame-${f.id}`} title={f.desc}
            onClick={() => { if (open && !on) onPick(f); }}>
            <FramedPortrait heroId={avatar} skin={skinOf(state, avatar)} frame={f.id} size={68} />
            <span className="pf-frame-name">{f.name}</span>
            <span className="pf-frame-need">{on ? 'Đang dùng' : open ? 'Chạm để đeo' : frameNeed(f)}</span>
          </button>
        );
      })}
    </div>
  );
}

// Cờ hiệu, câu chào

function MemeTab({ run }: { run: (cmd: Parameters<ReturnType<typeof useGame.getState>['dispatch']>[0], okText: string) => boolean }) {
  const state = useGame(selState);
  const flag = activeFlag(state);
  const greeting = activeGreeting(state);
  const shop = isUnlocked('meme_shop', state, defaultContent());
  return (
    <div className="space-y-3" data-testid="profile-meme">
      <section>
        <h3 className="pf-meme-h">{t('stickers.profile.flags')}</h3>
        <p className="pf-meme-p">{t('stickers.profile.flags_hint')}</p>
        <div className="grid grid-cols-3 gap-2">
          {profileData.flags.map(f => {
            const own = cosmeticOwned(state, f.item);
            const on = f.id === flag;
            return (
              <button key={f.id} type="button" className={`pf-frame-cell paper-well ${on ? 'is-on' : ''} ${own ? '' : 'is-locked'}`} disabled={!own} title={f.desc} aria-pressed={on}
                onClick={() => run({ kind: 'set_profile_flag', id: on ? '' : f.id }, on ? t('stickers.profile.flag_off') : t('stickers.profile.flag_on', { name: f.name }))} data-testid={`profile-flag-${f.id}`}>
                <FlagImg id={f.id} size={64} className="pf-flag" />
                <span className="pf-frame-name">{f.name}</span>
                <span className="pf-frame-need">{on ? t('stickers.profile.on') : own ? t('stickers.profile.wear') : buyAt(f.item)}</span>
              </button>
            );
          })}
        </div>
      </section>
      <section>
        <h3 className="pf-meme-h">{t('stickers.profile.greetings')}</h3>
        <p className="pf-meme-p">{t('stickers.profile.greetings_hint')}</p>
        <div className="space-y-1.5">
          {profileData.greetings.map(g => {
            const own = cosmeticOwned(state, g.item);
            const on = g.id === greeting;
            return (
              <div key={g.id} className={`pf-title paper-well ${on ? 'is-on' : ''} ${own ? '' : 'is-locked'}`}>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="font-display text-[15px] text-inkbrown">{g.name}</div>
                  <div className="text-[12px] font-bold text-inkmuted">{g.text}</div>
                </div>
                {own
                  ? <Button size="sm" tone={on ? 'dark' : 'ngoc'} onClick={() => run({ kind: 'set_profile_greeting', id: on ? '' : g.id }, on ? t('stickers.profile.greeting_off') : t('stickers.profile.greeting_on'))} data-testid={`profile-greeting-${g.id}`}>{on ? t('stickers.profile.remove') : t('stickers.profile.use')}</Button>
                  : <span className="pf-frame-need shrink-0">{buyAt(g.item)}</span>}
              </div>
            );
          })}
        </div>
      </section>
      {shop && <Button block tone="ngoc" onClick={() => useGame.getState().openShop('tiem_meme')} data-testid="profile-meme-shop">{t('stickers.profile.go')}</Button>}
    </div>
  );
}

// Danh hiệu

function TitleList({ worn, owned, onSet, onGo }: { worn: string; owned: readonly string[]; onSet: (id: string, name: string) => void; onGo: () => void }) {
  if (owned.length === 0) {
    return (
      <div className="py-3 text-center">
        <p className="text-[13px] font-bold text-inkbrown">Chưa có danh hiệu nào. Tên trơn trông hơi nghèo.</p>
        <p className="mt-1 text-[12px] text-inkmuted">Làm thành tựu ở Nhiệm vụ để nhận danh hiệu.</p>
        <Button size="sm" tone="ngoc" className="mt-3" onClick={onGo} data-testid="profile-title-go">Tới Nhiệm vụ</Button>
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      {owned.map(id => {
        const name = titleName(id);
        const on = worn === id;
        return (
          <div key={id} className={`pf-title paper-well ${on ? 'is-on' : ''}`}>
            <div className="min-w-0 flex-1 leading-tight">
              <FitText as="div" className="font-display text-[15px] text-inkbrown">{name}</FitText>
              <FitText as="div" className="text-[11px] font-bold text-inkmuted">{id === UGC_TITLE ? ugcText.name : achievementTextOf(id.split(':')[0] ?? '').name}</FitText>
            </div>
            {on
              ? <Button size="sm" tone="dark" sfx="back" onClick={() => onSet('', name)} data-testid="profile-title-off">Tháo</Button>
              : <Button size="sm" tone="ngoc" onClick={() => onSet(id, name)} data-testid={`profile-title-on-${id}`}>Đeo</Button>}
          </div>
        );
      })}
    </div>
  );
}

// Thống kê

function Stats({ days }: { days: number }) {
  const s = useGame(selState);
  const ach = s.quests.achievements;
  const achDone = Object.values(s.quests.achClaimed).reduce((a, b) => a + b, 0);
  const achAll = defaultContent().quests.achievements.reduce((a, d) => a + d.tiers.length, 0);
  const pulls = Object.values(s.gacha.pulls).reduce((a, b) => a + b, 0);
  const d = new Date(s.profile.createdAt);
  const rows: [string, string][] = [
    ['Ải đã qua', fmt(s.campaign.cleared)],
    ['Tướng sở hữu', `${Object.keys(s.heroes).length}/${releasedHeroOrder(defaultContent(), gameNow()).length}`],
    ['Ngày gắn bó', fmt(days)],
    ['Tầng Tháp Thiên Thư', fmt(s.tower.floor)],
    ['Đấu trường thắng', fmt(s.arena.wins)],
    ['Lượt chiêu mộ', fmt(pulls)],
    ['Tổng sát thương', short(ach['a_damage'] ?? 0)],
    ['Thắng không ai ngã', fmt(ach['a_flawless'] ?? 0)],
    ['Clip đã xuất', fmt(ach['a_clips'] ?? 0)],
    ['Thành tựu', `${achDone}/${achAll}`],
    ['Danh hiệu', fmt(s.quests.titles.length)],
    ['Ngày nhập môn', `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`]
  ];
  return (
    <div className="grid grid-cols-2 gap-1.5" data-testid="profile-stats">
      {rows.map(([k, v]) => (
        <div key={k} className="pf-stat paper-well">
          <span className="pf-stat-k">{k}</span>
          <b className="pf-stat-v num">{v}</b>
        </div>
      ))}
    </div>
  );
}

// Đổi tên

function RenameDialog({ onClose, onDone }: { onClose: () => void; onDone: (name: string) => void }) {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const [text, setText] = useState(state.profile.name);
  const [err, setErr] = useState<string | null>(null);
  const free = !state.story.seen.includes(RENAME_SEEN);
  const cost = profileData.rename.cost;
  const clean = cleanName(text);
  const len = Array.from(clean).length;
  const invalid = nameError(clean) ?? (clean === state.profile.name ? 'Tên mới trùng tên cũ' : null);
  const lacking = !free && cost.some(c => (state.items[c.item] ?? 0) < c.qty);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (invalid) { setErr(invalid); return; }
    const r = dispatch({ kind: 'set_profile', name: clean });
    if (!r.ok) { markErrorShown(); setErr(reason(r.error)); return; }
    onDone(clean);
    onClose();
  };

  return (
    <Modal onClose={onClose} testId="rename-dialog">
      <form onSubmit={submit}>
        <Dialog title="Đổi tên" actions={<>
          <Button type="button" tone="dark" sfx="back" className="flex-1" onClick={onClose} data-testid="rename-cancel">Hủy</Button>
          <Button type="submit" tone={free ? 'ngoc' : 'gold'} className="flex-1" disabled={!!invalid || lacking} data-testid="rename-ok">
            {lacking ? 'Thiếu kim cương' : 'Đổi tên'}
          </Button>
        </>}>
          <label className="block text-[12px] font-bold text-inkmuted" htmlFor="rename-input">
            Tên mới, {profileData.rename.min} đến {profileData.rename.max} ký tự
          </label>
          <div className="relative mt-1">
            <input id="rename-input" className="pf-input" value={text} autoFocus autoComplete="off" spellCheck={false}
              maxLength={profileData.rename.max * 2} data-testid="rename-input"
              onChange={e => { setText(e.target.value); setErr(null); }} />
            <span className={`pf-count num ${len > profileData.rename.max ? 'text-son-deep' : ''}`}>{len}/{profileData.rename.max}</span>
          </div>
          <p className="mt-1 min-h-[1.2em] text-[12px] font-bold text-son-deep" data-testid="rename-error">{err ?? (text.trim() && invalid && clean !== state.profile.name ? invalid : '')}</p>
          <div className="pf-price">
            {free
              ? <span>Lần đầu <b className="text-ngoc-deep">miễn phí</b>. Lần sau tốn tiền thật đấy.</span>
              : <>
                  <span>Giá đổi tên</span>
                  {cost.map(c => (
                    <span key={c.item} className="inline-flex items-center gap-1">
                      <ItemIcon item={c.item} size={22} />
                      <b className={`num ${(state.items[c.item] ?? 0) < c.qty ? 'text-son-deep' : 'text-inkbrown'}`}>{fmt(c.qty)}</b>
                      <span className="text-inkmuted">{itemDef(c.item)?.name}</span>
                    </span>
                  ))}
                </>}
          </div>
        </Dialog>
      </form>
    </Modal>
  );
}
