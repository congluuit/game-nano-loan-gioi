// Popup mở khóa tính năng: tính năng đã mở (isUnlocked của @nxt/core) mà chưa xem (story.seen chưa có
// 'unlock:<feature>') thì hiện cuộn lụa giấy sương: dấu triện son, icon công trình, tên, 2 dòng hài (homeTextOf().unlock),
// nút Đi tới và Để sau. Đóng kiểu nào cũng mark_seen 'unlock:<feature>'; Đi tới thì về Nhà và setUnlockFocus để bản đồ
// cuộn tới công trình, sương tan (HomeMap làm). Nhiều tính năng cùng mở thì hiện lần lượt theo thứ tự unlocks.json.
// Lúc hiện: App chỉ vẽ ngoài trận và màn chào; ở đây chờ thêm khi tutorial chưa xong, có popup thưởng, lịch đăng nhập
// hoặc DevPanel đang mở. Không chen vào màn kết quả trận (BattleResult vẫn ghi "Mở khóa mới" như cũ).
// Save cũ không bị dồn popup: lần đầu chạy bản này (story.seen chưa có 'unlock:init') thì đánh dấu đã xem hàng loạt mọi
// tính năng đã mở. Chọn cách này thay cho "chỉ hiện tính năng có stage bằng ải cao nhất" vì người chơi cũ đã dùng các
// tính năng đó từ màn Nhà cũ, giới thiệu lại là thừa; còn cách kia vẫn bắn popup cho người đứng lâu ở ải mở tính năng.
// Nhảy cóc nhiều ải (dev_set_cleared, nhập save) làm hàng chờ dài bất thường: quá JUMP tính năng thì chỉ giữ các tính năng
// của ải cao nhất, còn lại đánh dấu đã xem. Chơi thật mỗi lần thắng qua một ải nên hàng chờ không vượt mốc này.
// Dấu triện dập theo nhịp STAMP của InkSweep (rơi từ to xuống, chạm thì icon giật một nhịp, mực son
// loang vòng quanh dấu rồi tan); đứng yên khi is-still.
import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultContent } from '@nxt/core';
import type { UnlockDef } from '@nxt/data';
import { buildingTextOf, homeTextOf } from '@nxt/data';
import { useGame } from '../store';
import type { Screen } from '../store';
import { BUILDINGS } from '../home/buildings';
import type { BuildingDef } from '../home/buildings';
import { Button } from './kit';
import { homeSfx } from '../../audio';
import { GameIcon } from './GameIcon';
import { STAMP_MS } from './InkSweep';
import { showUgcTab } from './ugc/entry';
import type { GameIconId } from './GameIcon';
import './unlock.css';
import { assetUrl } from '../../assets/url';

const INIT = 'unlock:init';
const JUMP = 5;
const seenId = (feature: string) => `unlock:${feature}`;

/** Tính năng không có công trình riêng thì trỏ về công trình chứa nó (focus của màn Nhà theo FeatureId của công trình). */
const ALIAS: Record<string, string> = {
  dungeon_exp: 'dungeon_gold', dungeon_forge: 'dungeon_gold', tower_faction: 'tower', idle_quick: 'idle', idle_ad: 'idle',
  gold_shop: 'shop', meme_shop: 'shop', ugc: 'puzzle'
};
/** Tính năng không nằm trên bản đồ: Đi tới mở thẳng màn này. */
const SCREEN_OF: Record<string, Screen> = { events: 'events', pass: 'pass', artifact: 'heroes', topup: 'topup', referral: 'friends', duel: 'duel', ugc: 'puzzle', market: 'market', dorm: 'dorm' };
/** Icon theo công trình hoặc tính năng; thiếu thì ảnh riêng ở IMG_OF. */
const ICON_OF: Record<string, GameIconId> = {
  summon: 'nav_summon', resonance: 'codex', artifact: 'nav_heroes', events: 'events', topup: 'events', referral: 'icon_ban_be', duel: 'arena', market: 'shop', dorm: 'nav_home'
};
const IMG_OF: Record<string, string> = { idle: assetUrl('/ui/chest.webp'), pass: assetUrl('/ui/events/icon_pass.webp') };
const DEFAULT_LINES = ['Thợ vừa uống xong ấm trà, cửa đã mở.', 'Vào xem đi, lần này không bảo trì nữa đâu.'];

function buildingOf(feature: string): BuildingDef | undefined {
  const key = ALIAS[feature] ?? feature;
  return BUILDINGS.find(b => b.feature === key) ?? BUILDINGS.find(b => b.id === key);
}

function reducedMotion(el: Element | null, setting: boolean): boolean {
  if (setting || el?.closest('[data-reduced-motion]')) return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Tính năng đã mở mà chưa xem, theo thứ tự unlocks.json. */
function pendingOf(cleared: number, seen: readonly string[]): UnlockDef[] {
  const c = defaultContent();
  const has = new Set(seen);
  return c.unlocks.features.filter(f => f.stage > 0 && cleared >= f.stage && !has.has(seenId(f.id)));
}

export function UnlockPopup() {
  const state = useGame(s => s.state);
  const blocked = useGame(s => !!s.reward || s.loginOpen || s.devOpen);
  const { dispatch, go, openShop, setUnlockFocus } = useGame.getState();
  const cleared = state.campaign.cleared;
  const seen = state.story.seen;
  const ready = state.story.tutorialDone;

  // Lần đầu chạy bản này, hoặc hàng chờ dài bất thường: đánh dấu đã xem hàng loạt (không có giao diện, chạy cả khi đang chờ).
  useEffect(() => {
    if (!seen.includes(INIT)) {
      for (const f of pendingOf(cleared, seen)) dispatch({ kind: 'mark_seen', id: seenId(f.id) });
      dispatch({ kind: 'mark_seen', id: INIT });
      return;
    }
    const list = pendingOf(cleared, seen);
    if (list.length <= JUMP) return;
    const top = Math.max(...list.map(f => f.stage));
    for (const f of list) if (f.stage < top) dispatch({ kind: 'mark_seen', id: seenId(f.id) });
  }, [cleared, seen]);

  const list = useMemo(() => (seen.includes(INIT) ? pendingOf(cleared, seen) : []), [cleared, seen]);
  const cur = ready && !blocked && list.length <= JUMP ? list[0] : undefined;
  if (!cur) return null;
  return <UnlockScroll key={cur.id} def={cur} left={list.length - 1}
    onClose={goTo => {
      dispatch({ kind: 'mark_seen', id: seenId(cur.id) });
      if (!goTo) return;
      if (cur.id === 'ugc') showUgcTab();
      if (cur.id === 'gold_shop') { openShop('tiem_vang'); return; }
      if (cur.id === 'meme_shop') { openShop('tiem_meme'); return; }
      const screen = SCREEN_OF[cur.id];
      if (screen) { go(screen); return; }
      const b = buildingOf(cur.id);
      go('home');
      setUnlockFocus(b ? (b.feature || b.id) : cur.id);
    }} />;
}

function UnlockScroll({ def, left, onClose }: { def: UnlockDef; left: number; onClose: (goTo: boolean) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const reduceSetting = useGame(s => s.state.settings.reduceMotion);
  const [still, setStill] = useState(reduceSetting);
  const [closing, setClosing] = useState(false);
  const b = buildingOf(def.id);
  const place = b ? buildingTextOf(b.textKey).name : def.name;
  const lines = homeTextOf().unlock[def.id]?.filter(Boolean);
  const [l1, l2] = lines && lines.length > 0 ? [lines[0], lines[1] ?? ''] : DEFAULT_LINES;
  const iconKey = b?.id ?? def.id;
  const icon = ICON_OF[def.id] ?? ICON_OF[iconKey] ?? (IMG_OF[def.id] || IMG_OF[iconKey] ? undefined : (iconKey as GameIconId));
  const img = IMG_OF[def.id] ?? IMG_OF[iconKey];

  useEffect(() => {
    setStill(reducedMotion(root.current, reduceSetting));
    homeSfx.unlockPopup();
  }, []);

  const close = (goTo: boolean) => {
    if (closing) return;
    if (still) { onClose(goTo); return; }
    setClosing(true);
    window.setTimeout(() => onClose(goTo), 220);
  };

  return (
    <div ref={root} className={`unlock-veil ${still ? 'is-still' : ''} ${closing ? 'is-closing' : ''}`} data-testid="unlock-popup"
      data-feature={def.id} style={{ ['--stamp-ms' as string]: `${STAMP_MS * 2}ms` }}>
      <div className="unlock-scroll" role="dialog" aria-modal="true" aria-labelledby="unlock-name">
        <div className="unlock-rod" />
        <div className="unlock-sheet">
          <div className="unlock-body">
            <div className="unlock-kicker font-brush">Khai mở</div>
            <div className="unlock-badge">
              <span className="unlock-ring" />
              {img ? <img src={img} alt="" width={76} height={76} draggable={false} className="unlock-img" />
                : <GameIcon id={icon ?? 'campaign'} size={76} label={place} />}
              <span className="unlock-seal-ink" aria-hidden="true" />
              <span className="unlock-seal font-brush" aria-hidden="true"><span>Mới</span><span>Mở</span></span>
            </div>
            <h2 id="unlock-name" className="unlock-name font-brush">{place}</h2>
            {place !== def.name && <div className="unlock-feature">{def.name}</div>}
            <p className="unlock-line">{l1}</p>
            {l2 && <p className="unlock-line">{l2}</p>}
            <div className="unlock-actions">
              <Button tone="dark" size="md" className="flex-1" data-testid="unlock-later" onClick={() => close(false)}>Để sau</Button>
              <Button tone="ngoc" size="md" className="flex-[1.4]" data-testid="unlock-go" onClick={() => close(true)}>Đi tới</Button>
            </div>
            {left > 0 && <div className="unlock-more">Còn {left} chỗ mới mở</div>}
          </div>
        </div>
        <div className="unlock-rod" />
      </div>
    </div>
  );
}
