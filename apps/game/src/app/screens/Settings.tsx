// Màn Cài đặt. Mở bằng openSettings của store. Mọi thay đổi đi qua lệnh
// set_settings của core (ghi vào save), riêng âm lượng áp ngay vào audio bằng audio.setVolumes(music, sfx) (1 là mức phối gốc).
// Mở từ màn chào thì Title gọi settingsFrom('title') trước, nút Về lùi về màn chào.
// Các mục:
//   - Âm thanh: thanh trượt Nhạc nền, Tiếng hiệu ứng (0 là tắt; thả tay ở Tiếng thì kêu một tiếng thử).
//   - Trận đấu và hình ảnh: chất lượng VFX Tự động, Cao, Thấp (battle/perf.ts đọc settings.quality); Bỏ hoạt ảnh tuyệt kỹ
//     (settings.skipCutin: không dừng hình, không dải cut-in, VFX chiêu vẫn chạy; BattleView đọc); Giảm chuyển động
//     (settings.reduceMotion: tắt sương, lá, rung màn hình trang trí).
//   - Màn Nhà: Mùa theo lịch thật hoặc ghim Xuân, Hạ, Thu, Đông, Tết (settings.homeSeason, @nxt/data
//     seasons.ts); đổi là hạt và lọc màu màn Nhà chuyển theo.
//   - Thiết bị: Rung (thử rung khi bật).
//   - Thông báo (NotifyPanel): ẩn khi máy không hỗ trợ (pushProvider.supported; iOS web cần PWA đã cài).
//     Có server: công tắc chính gọi pushProvider().enable() / disable(), trạng thái đọc từ webPushEnabled() (web) hoặc token FCM đã
//     lưu (native); đang bật thì thêm 4 công tắc theo fetchPushPrefs().prefs, lưu bằng savePushPrefs. Bị chặn quyền thì hiện câu
//     hướng dẫn mở quyền. Không có server (bản offline) thì chỉ còn công tắc chính ghi settings.notify.
//   - Ngôn ngữ: theo profileData.langs; langsSoon hiện Sắp có, không chọn được.
//   - Dữ liệu: Xuất save (chép vào bộ nhớ tạm, không được thì tải file), Nhập save (dán JSON, hỏi lại), Xóa dữ liệu (hỏi lại hai
//     bước, bước hai chờ vài giây mới bấm được) gọi resetSave của store.
//   - Sự kiện: trong những ngày stunt Hội chiếm app chạy, công tắc tắt giao diện stunt (settings.hideStunt).
// data-testid: settings, set-music, set-sfx, set-quality-<q>, set-season-<mùa>, set-skipCutin, set-reduceMotion, set-vibrate, set-notify,
// set-hideStunt,
// set-push-<loại>, set-push-denied,
// set-lang-<mã>, set-export, set-import, import-dialog, import-text, import-ok, set-wipe, wipe-1, wipe-1-ok, wipe-2, wipe-2-ok, wipe-cancel (bản offline);
// set-data-account (có máy chủ, thay ba nút trên).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import type { Command, PlayerState, PushKind, PushPrefs } from '@nxt/core';
import { currentSeason, profileData, SEASONS } from '@nxt/data';
import type { SeasonPin } from '@nxt/data';
import { audio } from '../../audio';
import { gameNow, selState, useGame } from '../store';
import type { Screen } from '../store';
import { Button, Dialog, JadeButton, Modal, Panel, Segmented, StoneButton, Toast, uiSfx } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { ReferralBindRow } from '../components/friends/ReferralBind';
import { GuideReplay } from '../components/GuideReplay';
import { apiEnabled } from '../../net/api';
import { fetchPushPrefs, savePushPrefs } from '../../net/push';
import { isNative, pushProvider } from '../../platform';
import { webPushEnabled } from '../../platform/push-web';
import { hideStuntCmd, useStuntNow } from '../components/stunt/StuntLayer';
import { STUNT_TAKEOVER } from '../../story/stunt';
import './settings.css';

type SettingsState = PlayerState['settings'];
type Flag = 'skipCutin' | 'reduceMotion' | 'vibrate' | 'notify';

const QUALITY: { value: SettingsState['quality']; label: string }[] = [
  { value: 'auto', label: 'Tự động' },
  { value: 'high', label: 'Cao' },
  { value: 'low', label: 'Thấp' }
];
const QUALITY_NOTE: Record<SettingsState['quality'], string> = {
  auto: 'Máy yếu thì tự hạ độ nét và bớt hiệu ứng, máy khỏe thì để nguyên.',
  high: 'Đủ mọi hiệu ứng. Máy nóng thì đừng trách máy.',
  low: 'Tắt lớp lọc toàn màn hình và trang trí. Trận vẫn đánh đủ chiêu.'
};
const SEASON_PINS: { value: SeasonPin; label: string }[] = [
  { value: 'auto', label: 'Theo lịch' },
  ...(['spring', 'summer', 'autumn', 'winter', 'tet'] as const).map(id => ({ value: id, label: SEASONS[id].name }))
];
const LANG_NAME: Record<string, string> = { vi: 'Tiếng Việt', en: 'English' };
/** Số giây bước hai của Xóa dữ liệu phải chờ trước khi nút bấm được. */
const WIPE_WAIT = 3;

/** Màn mở Cài đặt: màn chào đặt 'title' qua settingsFrom() trước khi mở, nút Về lùi đúng chỗ. Rời màn thì trả về 'home'. */
let backTo: Screen = 'home';
export function settingsFrom(screen: Screen): void { backTo = screen; }

/** Lỗi của core có dạng "<lệnh>: <lý do>", người chơi chỉ cần lý do. */
const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');

export function Settings() {
  const state = useGame(selState);
  const dispatch = useGame(s => s.dispatch);
  const s = state.settings;
  const toast = useRef<ToastHandle>(null);
  const [dialog, setDialog] = useState<'import' | 'wipe1' | 'wipe2' | 'guides' | null>(null);
  const [from] = useState(() => backTo);
  const stunt = useStuntNow();
  useEffect(() => () => { backTo = 'home'; }, []);

  const set = (patch: Omit<Extract<Command, { kind: 'set_settings' }>, 'kind'>) => {
    const r = dispatch({ kind: 'set_settings', ...patch });
    if (!r.ok) toast.current?.show(reason(r.error));
    return r.ok;
  };
  const volume = (k: 'music' | 'sfx', v: number) => {
    if (!set({ [k]: v })) return;
    audio.setVolumes(k === 'music' ? v : s.music, k === 'sfx' ? v : s.sfx);
  };
  const flag = (k: Flag, on: boolean) => {
    if (!set({ [k]: on })) return;
    if (k === 'vibrate' && on) navigator.vibrate?.(40);
  };

  const exportSave = async () => {
    const json = useGame.getState().exportSave();
    try {
      await navigator.clipboard.writeText(json);
      toast.current?.show('Đã chép save vào bộ nhớ tạm. Dán vào chỗ nào kín đáo nhé.');
    } catch {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `nano-xep-tran-save-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.current?.show('Không chép được, đã tải save thành file.');
    }
  };

  return (
    // Khung màn con; mở từ màn chào thì Về quay lại màn chào, còn lại về tab vừa rời.
    <ScreenShell testId="settings" title="Cài đặt" backTo={from === 'home' ? undefined : from} scroll={false}>
      <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-3 pb-4 pt-1">
        <Panel title="Âm thanh" className="st-panel">
          <Slider label="Nhạc nền" value={s.music} testId="set-music" onChange={v => volume('music', v)} />
          <Slider label="Tiếng hiệu ứng" value={s.sfx} testId="set-sfx" onChange={v => volume('sfx', v)} onRelease={() => uiSfx('confirm')} />
        </Panel>

        <Panel title="Trận đấu và hình ảnh" className="st-panel">
          <Row label="Chất lượng hiệu ứng" note={QUALITY_NOTE[s.quality]} stacked>
            <Segmented value={s.quality} options={QUALITY} testId={q => `set-quality-${q}`} onChange={q => set({ quality: q })} />
          </Row>
          <Row label="Bỏ hoạt ảnh tuyệt kỹ" note="Tuyệt kỹ tung ngay: không dừng hình, không dải chân dung, không phóng to. Hiệu ứng chiêu và sát thương vẫn chạy đủ.">
            <Switch on={s.skipCutin} testId="set-skipCutin" onChange={v => flag('skipCutin', v)} />
          </Row>
          <Row label="Giảm chuyển động" note="Tắt sương trôi, lá rơi, rung màn hình trang trí. Đỡ chóng mặt, đỡ tốn pin.">
            <Switch on={s.reduceMotion} testId="set-reduceMotion" onChange={v => flag('reduceMotion', v)} />
          </Row>
        </Panel>

        <Panel title="Màn Nhà" className="st-panel">
          <Row label="Mùa" note={s.homeSeason === 'auto'
            ? `Đổi theo lịch máy, Tết đè lên mùa xuân. Bây giờ là ${SEASONS[currentSeason(gameNow())].name}.`
            : 'Ghim một mùa cho màn Nhà, lịch đổi thế nào cũng mặc.'} stacked>
            <div className="st-langs" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)' }}>
              {SEASON_PINS.map(o => (
                <Choice key={o.value} on={s.homeSeason === o.value} testId={`set-season-${o.value}`}
                  onPick={() => set({ homeSeason: o.value })}>{o.label}</Choice>
              ))}
            </div>
          </Row>
        </Panel>

        {/* Công tắc stunt chỉ hiện trong những ngày Hội chiếm app (settings.hideStunt). */}
        {stunt && (
          <Panel title="Sự kiện" className="st-panel">
            <Row label="Tắt giao diện Hội chiếm app" note={STUNT_TAKEOVER.settingsHint}>
              <Switch on={stunt.hidden} testId="set-hideStunt" onChange={v => {
                const r = dispatch(hideStuntCmd(v));
                if (!r.ok) toast.current?.show(reason(r.error));
              }} />
            </Row>
          </Panel>
        )}

        <Panel title="Thiết bị" className="st-panel">
          <Row label="Rung khi chạm" note="Máy không có mô tơ rung thì bật cũng như không.">
            <Switch on={s.vibrate} testId="set-vibrate" onChange={v => flag('vibrate', v)} />
          </Row>
        </Panel>

        <Panel title="Hướng dẫn" className="st-panel">
          <Row label="Xem lại hướng dẫn" note="Nghe lại lời dạy của các tính năng đã mở: Chiêu Mộ, Nhiệm vụ, Kho Binh Khí và các chỗ khác.">
            <Button tone="dark" size="sm" onClick={() => setDialog('guides')} data-testid="set-guides">Xem</Button>
          </Row>
        </Panel>

        <NotifyPanel notify={s.notify} setNotify={v => flag('notify', v)} toast={toast} />

        <Panel title="Ngôn ngữ" className="st-panel">
          <div className="st-langs">
            {profileData.langs.map(l => (
              <Choice key={l} on={s.lang === l} testId={`set-lang-${l}`} onPick={() => set({ lang: l })}>{LANG_NAME[l] ?? l}</Choice>
            ))}
            {profileData.langsSoon.map(l => (
              <span key={l} className="st-lang-wrap">
                <StoneButton size="sm" className="st-lang is-soon" disabled data-testid={`set-lang-${l}`}>{LANG_NAME[l] ?? l}</StoneButton>
                <span className="st-soon">Sắp có</span>
              </span>
            ))}
          </div>
        </Panel>

        {/* Có máy chủ thì tiến độ nằm ở máy chủ: xuất, nhập, xóa trong máy chỉ đổi bản ở máy rồi bị bản máy chủ đè lại, nên ẩn đi
            và chỉ lối sang Tài khoản (xóa tài khoản thật ở đó). Bản offline giữ như cũ. */}
        {apiEnabled() ? (
          <Panel title="Dữ liệu" className="st-panel">
            <Row label="Tiến độ" note="Tiến độ của bạn được giữ trên máy chủ, đổi máy hay xóa trình duyệt vẫn còn. Muốn xóa hẳn thì vào Tài khoản.">
              <Button tone="dark" size="sm" onClick={() => useGame.getState().go('account')} data-testid="set-data-account">Tài khoản</Button>
            </Row>
          </Panel>
        ) : (
          <Panel title="Dữ liệu" className="st-panel">
            <p className="st-note mb-2">Save nằm trong máy này. Xóa trình duyệt là mất, nên thỉnh thoảng xuất ra cất đi.</p>
            <div className="flex gap-2">
              <Button tone="ngoc" size="sm" className="flex-1" onClick={() => void exportSave()} data-testid="set-export">Xuất save</Button>
              <Button tone="dark" size="sm" className="flex-1" onClick={() => setDialog('import')} data-testid="set-import">Nhập save</Button>
            </div>
            <Button tone="son" size="sm" block className="gb-plain mt-3" onClick={() => setDialog('wipe1')} data-testid="set-wipe">Xóa dữ liệu</Button>
          </Panel>
        )}
        {/* Lối vào màn Tài khoản (liên kết, đổi máy, đăng xuất, xóa) và Điều khoản. */}
        <Panel title="Tài khoản" className="st-panel">
          <Row label="Tài khoản" note="Liên kết Google, Apple, Zalo để đổi máy không mất tướng. Đăng xuất, xóa tài khoản ở đây.">
            <Button tone="ngoc" size="sm" onClick={() => useGame.getState().go('account')} data-testid="set-account">Mở</Button>
          </Row>
          <Row label="Điều khoản" note="Điều khoản dùng, chính sách riêng tư, độ tuổi.">
            <Button tone="dark" size="sm" onClick={() => useGame.getState().go('legal')} data-testid="set-legal">Xem</Button>
          </Row>
          {/* Người mới nhập mã giới thiệu ở đây khi chưa mở Bạn bè. */}
          <ReferralBindRow />
        </Panel>
        <p className="st-foot">NANO Loạn Giới, Bản thử nghiệm</p>
      </div>

      {dialog === 'guides' && <GuideReplay state={state} onClose={() => setDialog(null)} />}
      {dialog === 'import' && <ImportDialog onClose={() => setDialog(null)} onDone={() => toast.current?.show('Đã nạp save.')} />}
      {dialog === 'wipe1' && (
        <Modal onClose={() => setDialog(null)} testId="wipe-1">
          <Confirm title="Xóa dữ liệu" onCancel={() => setDialog(null)} onOk={() => setDialog('wipe2')} okText="Vẫn xóa" okTestId="wipe-1-ok">
            <p>Xóa sạch tướng, đồ, tiến độ, kim cương trong máy này. Không lấy lại được.</p>
            <p className="mt-1.5 text-inkmuted">Chưa xuất save thì nên xuất trước.</p>
          </Confirm>
        </Modal>
      )}
      {dialog === 'wipe2' && <WipeFinal onCancel={() => setDialog(null)} onOk={() => { setDialog(null); useGame.getState().resetSave(); }} />}
      <Toast ref={toast} className="top-24" />
    </ScreenShell>
  );
}

// Hàng và công tắc

/** Ô chọn một (mùa, ngôn ngữ): đang chọn là Ngọc Bài, còn lại Mộc Bài, cỡ sm cho ô hẹp ba cột. */
function Choice({ on, testId, onPick, children }: { on: boolean; testId: string; onPick: () => void; children: ReactNode }) {
  return on
    ? <JadeButton size="sm" className="st-lang is-on" aria-pressed data-testid={testId} sfx="none">{children}</JadeButton>
    : <StoneButton size="sm" className="st-lang" aria-pressed={false} data-testid={testId} onClick={onPick}>{children}</StoneButton>;
}

function Row({ label, note, stacked, children }: { label: string; note?: string; stacked?: boolean; children: ReactNode }) {
  return (
    <div className={`st-row ${stacked ? 'is-stacked' : ''}`}>
      <div className="min-w-0 flex-1">
        <div className="st-label">{label}</div>
        {note && <div className="st-note">{note}</div>}
      </div>
      <div className="st-ctl">{children}</div>
    </div>
  );
}

function Switch({ on, onChange, testId, disabled }: { on: boolean; onChange: (v: boolean) => void; testId: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} data-sfx="none" data-testid={testId} disabled={disabled}
      className={`st-switch ${on ? 'is-on' : ''}`} onClick={() => { uiSfx(); onChange(!on); }}>
      <span className="st-switch-text">{on ? 'Bật' : 'Tắt'}</span>
      <span className="st-switch-knob" />
    </button>
  );
}

function Slider({ label, value, onChange, onRelease, testId }: {
  label: string; value: number; onChange: (v: number) => void; onRelease?: () => void; testId: string;
}) {
  const pct = Math.round(value * 100);
  return (
    <div className="st-row">
      <div className="st-label w-[112px] shrink-0">{label}</div>
      <input type="range" min={0} max={100} step={5} value={pct} className="st-range" data-testid={testId} aria-label={label}
        style={{ '--st-fill': `${pct}%` } as CSSProperties}
        onChange={e => onChange(Number(e.target.value) / 100)} onPointerUp={onRelease} onKeyUp={onRelease} />
      <span className="st-pct num">{pct === 0 ? 'Tắt' : pct}</span>
    </div>
  );
}

// Thông báo đẩy

const PUSH_ROWS: { kind: PushKind; label: string; note: string }[] = [
  { kind: 'idle_full', label: 'Treo máy đầy', note: 'Rương đầy thì báo, kẻo vàng tràn ra ngoài.' },
  { kind: 'expedition_back', label: 'Công tác về', note: 'Tướng đi công tác đã về tới cổng.' },
  { kind: 'boss_new', label: 'Boss mới', note: 'Boss hôm nay đã ra, máu còn đầy.' },
  { kind: 'event_start', label: 'Sự kiện mới', note: 'Sự kiện vừa mở, quà còn nguyên.' },
  // Bốn loại lịch riêng mới (apps/api push/plan.ts).
  { kind: 'guildwar_open', label: 'Bang chiến', note: 'Bang chiến sang ngày đánh, bang đang chờ.' },
  { kind: 'arena_drop', label: 'Mất ghế Đấu trường', note: 'Có người thắng đội phòng thủ, chiếm ghế của sếp.' },
  { kind: 'ticket_full', label: 'Vé đầy', note: 'Vé đã đủ trần, sang ngày phát thêm sẽ phí.' },
  { kind: 'guild_boss', label: 'Boss Bang', note: 'Boss Bang hôm nay còn lượt chưa đánh.' },
  { kind: 'market_open', label: 'Phiên chợ mở', note: 'Chợ vừa họp, sạp có sáu kiện chờ người gánh.' },
  { kind: 'market_raid', label: 'Sạp đang bị giành', note: 'Có người vừa lấy mất kiện, tên đã ghi vào Sổ Nợ.' }
];
/** Token FCM đã đăng ký (platform/push-native.ts lưu). */
const FCM_TOKEN_KEY = 'nxt-push-fcm';
const DENIED_WEB = 'Trình duyệt đang chặn thông báo của game. Bấm biểu tượng cạnh thanh địa chỉ, cho phép Thông báo rồi bật lại.';
const DENIED_NATIVE = 'Máy đang chặn thông báo của game. Vào Cài đặt của máy, mục Ứng dụng, NANO Loạn Giới, cho phép thông báo rồi bật lại.';
const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Quyền thông báo đang bị chặn hẳn (người chơi phải tự mở trong cài đặt). */
async function pushDenied(): Promise<boolean> {
  if (!isNative()) return typeof Notification !== 'undefined' && Notification.permission === 'denied';
  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    return (await PushNotifications.checkPermissions()).receive === 'denied';
  } catch {
    return false;
  }
}

/** Máy này đã đăng ký nhận thông báo chưa. */
async function pushOn(): Promise<boolean> {
  if (!isNative()) return webPushEnabled();
  try { return !!localStorage.getItem(FCM_TOKEN_KEY); } catch { return false; }
}

function NotifyPanel({ notify, setNotify, toast }: { notify: boolean; setNotify: (v: boolean) => void; toast: RefObject<ToastHandle | null> }) {
  const prov = useMemo(() => pushProvider(), []);
  const supported = prov.supported();
  const online = apiEnabled();
  /** null là đang đọc trạng thái. */
  const [on, setOn] = useState<boolean | null>(online ? null : notify);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [prefs, setPrefs] = useState<PushPrefs | null>(null);

  useEffect(() => {
    if (!supported || !online) return;
    let live = true;
    Promise.all([pushOn(), pushDenied()]).then(([o, d]) => { if (live) { setOn(o); setDenied(d && !o); } }, () => { if (live) setOn(false); });
    return () => { live = false; };
  }, [supported, online]);

  useEffect(() => {
    if (!online || !on) return;
    let live = true;
    fetchPushPrefs().then(r => { if (live) setPrefs(r.prefs); }, () => { if (live) setPrefs(null); });
    return () => { live = false; };
  }, [online, on]);

  if (!supported) return null;

  const toggle = async (v: boolean) => {
    if (!online) { setOn(v); setNotify(v); return; }
    setBusy(true);
    try {
      if (v) {
        const ok = await prov.enable();
        if (ok) {
          setOn(true);
          setDenied(false);
          if (!notify) setNotify(true);
          toast.current?.show('Đã bật thông báo. Có việc là game gọi.');
        } else if (await pushDenied()) {
          setDenied(true);
        } else {
          toast.current?.show('Chưa bật được thông báo, thử lại sau nhé.');
        }
      } else {
        await prov.disable();
        setOn(false);
        setPrefs(null);
        if (notify) setNotify(false);
      }
    } catch (e) {
      toast.current?.show(errText(e, 'Chưa bật được thông báo, thử lại sau nhé.'));
    } finally {
      setBusy(false);
    }
  };

  const setPref = (kind: PushKind, v: boolean) => {
    if (!prefs) return;
    const old = prefs;
    setPrefs({ ...prefs, [kind]: v });
    savePushPrefs({ [kind]: v }).then(r => setPrefs(r.prefs), (e: unknown) => {
      setPrefs(old);
      toast.current?.show(errText(e, 'Chưa lưu được, thử lại sau nhé.'));
    });
  };

  return (
    <Panel title="Thông báo" className="st-panel">
      <Row label="Nhận thông báo" note={!online
        ? 'Bản chơi không mạng chưa gửi được thông báo. Có máy chủ thì game báo rương đầy, tướng đi công tác về.'
        : 'Báo rương treo máy đầy, công tác về, boss mới, sự kiện mới. Không làm phiền từ 22 giờ tới 8 giờ sáng.'}>
        <Switch on={!!on} disabled={busy || on === null} testId="set-notify" onChange={v => void toggle(v)} />
      </Row>
      {denied && <p className="st-push-denied" data-testid="set-push-denied">{isNative() ? DENIED_NATIVE : DENIED_WEB}</p>}
      {online && on && prefs && PUSH_ROWS.map(r => (
        <Row key={r.kind} label={r.label} note={r.note}>
          <Switch on={prefs[r.kind]} disabled={busy} testId={`set-push-${r.kind}`} onChange={v => setPref(r.kind, v)} />
        </Row>
      ))}
    </Panel>
  );
}

// Hộp thoại

function Confirm({ title, children, okText, okTestId, okDisabled, onOk, onCancel }: {
  title: string; children: ReactNode; okText: string; okTestId: string; okDisabled?: boolean; onOk: () => void; onCancel: () => void;
}) {
  return (
    <Dialog title={title} actions={<>
      <Button tone="dark" sfx="back" className="flex-1" onClick={onCancel} data-testid="wipe-cancel">Thôi</Button>
      <Button tone="son" className="gb-plain flex-1" disabled={okDisabled} onClick={onOk} data-testid={okTestId}>{okText}</Button>
    </>}>
      <div className="text-[14px] font-bold">{children}</div>
    </Dialog>
  );
}

function WipeFinal({ onOk, onCancel }: { onOk: () => void; onCancel: () => void }) {
  const [left, setLeft] = useState(WIPE_WAIT);
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft(l => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <Modal onClose={onCancel} testId="wipe-2">
      <Confirm title="Hỏi lại lần cuối" onCancel={onCancel} onOk={onOk} okDisabled={left > 0}
        okText={left > 0 ? `Chờ ${left} giây` : 'Xóa vĩnh viễn'} okTestId="wipe-2-ok">
        <p>Chắc chưa? Các tướng sẽ về quê hết, Thiên Thư trắng trang như mới mua.</p>
      </Confirm>
    </Modal>
  );
}

function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const load = () => {
    const e = useGame.getState().importSave(text);
    if (e) { setErr(e); return; }
    onDone();
    onClose();
  };
  return (
    <Modal onClose={onClose} testId="import-dialog">
      <Dialog title="Nhập save" actions={<>
        <Button tone="dark" sfx="back" className="flex-1" onClick={onClose}>Thôi</Button>
        <Button tone="son" className="gb-plain flex-1" disabled={text.trim().length === 0} onClick={load} data-testid="import-ok">Nạp save</Button>
      </>}>
        <p className="text-[13px] font-bold">Dán save đã xuất vào đây. Save hiện tại sẽ bị thay hẳn.</p>
        <textarea className="st-textarea mt-2" rows={6} value={text} spellCheck={false} data-testid="import-text"
          onChange={e => { setText(e.target.value); setErr(null); }} placeholder="{ ... }" />
        {err && <p className="mt-1 text-[12px] font-bold text-son-deep">{err}</p>}
      </Dialog>
    </Modal>
  );
}
