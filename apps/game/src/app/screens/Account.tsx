// Màn Tài khoản (account.css, components/account/**, net/account.ts). Lối vào từ
// màn Cài đặt (nút Tài khoản). Mọi việc gọi server qua net/account.ts; bản dev ?mockaccount=<kịch bản> chạy bằng dữ liệu giả.
// Các khối:
//   - Thẻ trạng thái: chân dung, tên, dấu Khách hoặc Đã liên kết, mã người chơi, ngày tạo; khách thì cảnh báo tiến độ chỉ ở máy này.
//   - Đang chờ xóa (khi account.deleteAt): ngày xóa thật, còn bao lâu, nút Hủy xóa.
//   - Liên kết: mỗi provider server bật (/v1/auth/providers) một hàng; đã gắn thì hiện email hoặc tên kèm nút Gỡ, chưa thì
//     nút Liên kết (mở OAuth mode link bằng chuyển trang). Quay về trùng tài khoản thì hộp thoại chọn đổi sang đó hay giữ máy này.
//   - Chơi trên máy khác: đăng nhập tài khoản đã liên kết (OAuth mode login); khách chưa liên kết thì cảnh báo mất tiến độ máy này.
//   - Đăng xuất: chỉ khi đã liên kết (khách chưa liên kết thì khóa nút: đăng xuất là mất hẳn đường vào). Máy về tài khoản khách
//     của nó, hoặc khách mới nếu khóa máy chính là tài khoản vừa rời (net/account.ts logout).
//   - Xóa tài khoản: hai bước (giải thích, rồi gõ chữ XÓA và chờ 3 giây), hẹn xóa sau deleteDays ngày.
// Offline (không có mạng) hiện dải Cần kết nối và khóa nút. Bản không có máy chủ thì báo chưa liên kết được.
// data-testid: account, acc-status, acc-offline, acc-pending, acc-cancel-delete, acc-link-<p>, acc-unlink-<p>, acc-login-<p>,
// acc-logout, acc-delete, cùng các id hộp thoại ở components/account/AccountDialogs.tsx.
import { skinOf } from '@nxt/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { selState, useGame } from '../store';
import { Button, Panel, Toast } from '../components/ui';
import type { ToastHandle } from '../components/ui';
import { ScreenShell } from '../components/ScreenShell';
import { FramedPortrait } from './Profile';
import { ConfirmBox, ConflictDialog, DeleteStepOne, DeleteStepTwo, fmtDate, fmtLeft, ProviderMark } from '../components/account/AccountDialogs';
import {
  accountAvailable, accountError, cancelDelete, fetchProviders, handleOAuthReturn, loadAccount, logout, onOAuthOutcome, online,
  PROVIDER_NAME, requestDelete, startOAuth, switchToConflict, takeOAuthOutcome, unlinkProvider
} from '../../net/account';
import type { AccountResponse, AuthProvider, OAuthOutcome } from '../../net/account';
import './account.css';

type DialogState =
  | { kind: 'unlink'; provider: AuthProvider }
  | { kind: 'login'; provider: AuthProvider }
  | { kind: 'logout' }
  | { kind: 'del1' }
  | { kind: 'del2' }
  | { kind: 'conflict'; o: Extract<OAuthOutcome, { kind: 'conflict' }> };

function useOnline(): boolean {
  const [on, setOn] = useState(online);
  useEffect(() => {
    const up = () => setOn(online());
    window.addEventListener('online', up);
    window.addEventListener('offline', up);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', up); };
  }, []);
  return on;
}

export function Account() {
  const state = useGame(selState);
  const p = state.profile;
  const avatar = state.heroes[p.avatar] ? p.avatar : Object.keys(state.heroes)[0] ?? p.avatar;
  const net = useOnline();
  const toast = useRef<ToastHandle>(null);
  const [acc, setAcc] = useState<AccountResponse | null>(null);
  const [enabled, setEnabled] = useState<AuthProvider[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [busy, setBusy] = useState(false);
  const available = accountAvailable();

  const reload = useCallback(async () => {
    if (!available) return;
    setLoadErr(null);
    // Hai việc độc lập: danh sách provider không cần phiên, tài khoản cần phiên.
    void fetchProviders().then(setEnabled, () => setEnabled(e => e ?? []));
    try {
      setAcc(await loadAccount());
    } catch (e) {
      setLoadErr(accountError(e));
    }
  }, [available]);

  // Kết quả OAuth (quay về từ provider): bản ghép gọi handleOAuthReturn lúc mở app, màn tự gọi thêm cho chắc (chạy một lần).
  useEffect(() => {
    const show = (o: OAuthOutcome | null) => {
      if (!o) return;
      if (o.kind === 'conflict') setDialog({ kind: 'conflict', o });
      else if (o.kind === 'linked') toast.current?.show(`Đã liên kết ${PROVIDER_NAME[o.provider]}. Đổi máy cứ đăng nhập là về đủ.`, 2600);
      else if (o.kind === 'switched') toast.current?.show(`Đã đăng nhập bằng ${PROVIDER_NAME[o.provider]}. Chào mừng trở lại.`, 2600);
      else toast.current?.show(o.message, 2600);
      if (o.kind !== 'error') void reload();
    };
    const off = onOAuthOutcome(() => show(takeOAuthOutcome()));
    void handleOAuthReturn().then(() => show(takeOAuthOutcome()));
    return () => { off(); };
  }, [reload]);

  useEffect(() => { if (net) void reload(); }, [net, reload]);

  /** Chạy việc gọi server: khóa nút, báo lỗi bằng toast. Trả về true khi xong. */
  const run = async (fn: () => Promise<void>): Promise<boolean> => {
    if (!online()) { toast.current?.show('Cần kết nối mạng để làm việc này.'); return false; }
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (e) {
      toast.current?.show(accountError(e), 2400);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const isGuest = acc?.isGuest ?? true;
  const linked = acc?.providers ?? [];
  const shown = (enabled ?? []).concat(linked.map(l => l.provider).filter(x => !(enabled ?? []).includes(x)));
  const off = !net || !acc || busy;
  const close = () => setDialog(null);

  const doLink = (provider: AuthProvider) => void run(() => startOAuth(provider, 'link'));
  const doLogin = (provider: AuthProvider) => void run(() => startOAuth(provider, 'login'));
  const doUnlink = (provider: AuthProvider) => void run(async () => {
    const providers = await unlinkProvider(provider);
    setAcc(a => (a ? { ...a, providers, isGuest: providers.length === 0 && !a.username } : a));
    close();
    toast.current?.show(`Đã gỡ ${PROVIDER_NAME[provider]}.`);
  });
  const doLogout = () => void run(async () => {
    await logout();
    close();
    toast.current?.show('Đã đăng xuất.');
    void reload();
  });
  const doDelete = () => void run(async () => {
    setAcc(await requestDelete());
    close();
    toast.current?.show('Đã hẹn xóa. Đổi ý thì bấm Hủy xóa trước hạn.', 2400);
  });
  const doCancelDelete = () => void run(async () => {
    setAcc(await cancelDelete());
    toast.current?.show('Đã hủy xóa. Tài khoản ở lại với bạn.');
  });
  const doSwitch = (o: Extract<OAuthOutcome, { kind: 'conflict' }>) => void run(async () => {
    await switchToConflict(o);
    close();
  });

  const now = acc?.serverNow ?? Date.now();

  return (
    // Khung màn con; mở từ Cài đặt nên Về quay lại Cài đặt.
    <ScreenShell testId="account" title="Tài khoản" backTo="settings" scroll={false}>
      <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-3 pb-4 pt-1">
        {available && !net && (
          <div className="acc-banner" data-testid="acc-offline">Cần kết nối mạng để xem và đổi tài khoản. Có mạng lại là dùng được ngay.</div>
        )}

        <div className="panel frame-corners acc-card" data-testid="acc-status">
          <FramedPortrait heroId={avatar} skin={skinOf(state, avatar)} frame={p.frame} size={76} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="acc-name min-w-0 flex-1 truncate">{p.name}</h2>
              {acc && <span className={`acc-seal ${isGuest ? 'is-guest' : 'is-linked'}`}>{isGuest ? 'Khách' : 'Đã liên kết'}</span>}
            </div>
            {acc ? (
              <>
                {acc.username && <div className="acc-sub" data-testid="acc-username">Tên đăng nhập {acc.username}</div>}
                <div className="acc-sub">Mã người chơi {acc.playerId.slice(-8)}</div>
                <div className="acc-sub">Tạo ngày {fmtDate(acc.createdAt).split(' lúc')[0]}</div>
              </>
            ) : (
              <div className="acc-sub">{!available ? 'Bản chơi không máy chủ' : loadErr ?? (net ? 'Đang tải' : 'Chờ có mạng')}</div>
            )}
          </div>
        </div>

        {!available && (
          <Panel title="Tài khoản" className="acc-panel">
            <p className="acc-note">Bản này chạy không có máy chủ nên chưa liên kết được. Save nằm trong máy, xuất ra cất ở màn Cài đặt.</p>
          </Panel>
        )}

        {available && loadErr && (
          <div className="acc-banner is-error">
            <span className="flex-1">{loadErr}</span>
            <Button size="sm" tone="dark" onClick={() => void reload()}>Thử lại</Button>
          </div>
        )}

        {acc && isGuest && (
          <div className="acc-banner is-warn">Đang chơi khách: tiến độ chỉ nằm trên máy này. Xóa trình duyệt hay mất máy là mất. Liên kết một tài khoản để giữ.</div>
        )}

        {acc?.deleteAt && (
          <div className="panel panel-son acc-pending" data-testid="acc-pending">
            <div className="acc-pending-title">Đang chờ xóa</div>
            <p className="acc-pending-text">Tài khoản sẽ xóa thật vào <b>{fmtDate(acc.deleteAt)}</b>, {fmtLeft(acc.deleteAt - now)}.</p>
            <p className="acc-note">Trước hạn vẫn chơi bình thường. Hủy là giữ lại nguyên vẹn.</p>
            <Button tone="ngoc" block className="mt-2" disabled={off} onClick={doCancelDelete} data-testid="acc-cancel-delete">Hủy xóa</Button>
          </div>
        )}

        {available && (
          <Panel title="Liên kết" className="acc-panel">
            <p className="acc-note mb-1">Gắn tài khoản vào đây để đổi máy, cài lại game vẫn về đủ tướng.</p>
            {enabled === null && <p className="acc-note">{net ? 'Đang hỏi máy chủ' : 'Chờ có mạng'}</p>}
            {enabled !== null && shown.length === 0 && <p className="acc-note">Máy chủ chưa mở cách liên kết nào. Quay lại sau nhé.</p>}
            {shown.map(prov => {
              const l = linked.find(x => x.provider === prov);
              return (
                <div key={prov} className="acc-row">
                  <ProviderMark provider={prov} dim={!l} />
                  <div className="min-w-0 flex-1">
                    <div className="acc-label">{PROVIDER_NAME[prov]}</div>
                    <div className="acc-note truncate">{l ? l.email ?? l.name ?? 'Đã gắn' : 'Chưa gắn'}</div>
                    {l && <div className="acc-note">Gắn từ {fmtDate(l.linkedAt).split(' lúc')[0]}</div>}
                  </div>
                  {l ? (
                    <Button size="sm" tone="dark" disabled={off} onClick={() => setDialog({ kind: 'unlink', provider: prov })} data-testid={`acc-unlink-${prov}`}>Gỡ</Button>
                  ) : (
                    <Button size="sm" tone="ngoc" disabled={off || !(enabled ?? []).includes(prov)} onClick={() => doLink(prov)} data-testid={`acc-link-${prov}`}>Liên kết</Button>
                  )}
                </div>
              );
            })}
          </Panel>
        )}

        {available && (enabled?.length ?? 0) > 0 && (
          <Panel title="Chơi trên máy khác" className="acc-panel">
            <p className="acc-note mb-2">Đã liên kết ở máy khác rồi? Đăng nhập để kéo tiến độ đó về máy này.</p>
            <div className="acc-logins">
              {(enabled ?? []).map(prov => (
                <Button key={prov} size="sm" tone="dark" className="acc-login" disabled={off}
                  onClick={() => setDialog({ kind: 'login', provider: prov })} data-testid={`acc-login-${prov}`}>
                  <ProviderMark provider={prov} />{PROVIDER_NAME[prov]}
                </Button>
              ))}
            </div>
          </Panel>
        )}

        {available && (
          <Panel title="Phiên chơi" className="acc-panel">
            <div className="acc-row">
              <div className="min-w-0 flex-1">
                <div className="acc-label">Đăng xuất</div>
                <div className="acc-note">{isGuest
                  ? 'Chưa liên kết thì chưa đăng xuất được: đăng xuất là không vào lại tài khoản này nữa. Liên kết trước nhé.'
                  : 'Máy này rời tài khoản đang dùng. Đăng nhập lại bằng tài khoản đã liên kết lúc nào cũng được.'}</div>
              </div>
              <Button size="sm" tone="dark" disabled={off || isGuest} onClick={() => setDialog({ kind: 'logout' })} data-testid="acc-logout">Đăng xuất</Button>
            </div>
            {!acc?.deleteAt && (
              <div className="acc-row">
                <div className="min-w-0 flex-1">
                  <div className="acc-label">Xóa tài khoản</div>
                  <div className="acc-note">Xóa hẳn trên máy chủ sau ít ngày chờ, hủy được trong lúc chờ.</div>
                </div>
                <Button size="sm" tone="son" className="gb-plain" disabled={off} onClick={() => setDialog({ kind: 'del1' })} data-testid="acc-delete">Xóa</Button>
              </div>
            )}
          </Panel>
        )}
      </div>

      {dialog?.kind === 'unlink' && (
        <ConfirmBox title={`Gỡ ${PROVIDER_NAME[dialog.provider]}`} okText="Gỡ" danger busy={busy} onCancel={close} onOk={() => doUnlink(dialog.provider)}>
          <p>Gỡ thì không đăng nhập bằng {PROVIDER_NAME[dialog.provider]} được nữa.</p>
          {linked.length <= 1 && <p className="acc-warn-text">Đây là liên kết cuối. Gỡ xong tài khoản chỉ còn nằm trên máy này như khách.</p>}
        </ConfirmBox>
      )}
      {dialog?.kind === 'login' && (
        <ConfirmBox title={`Đăng nhập ${PROVIDER_NAME[dialog.provider]}`} okText="Đăng nhập" danger={isGuest} busy={busy} onCancel={close} onOk={() => doLogin(dialog.provider)}>
          <p>Máy này sẽ chơi bằng người chơi đã gắn với tài khoản {PROVIDER_NAME[dialog.provider]} đó.</p>
          {isGuest
            ? <p className="acc-warn-text">Tiến độ khách trên máy này chưa liên kết nên sẽ không còn. Muốn giữ thì Liên kết trước.</p>
            : <p className="acc-muted-text">Người chơi hiện tại đã liên kết, đăng nhập lại lúc nào cũng được.</p>}
        </ConfirmBox>
      )}
      {dialog?.kind === 'logout' && (
        <ConfirmBox title="Đăng xuất" okText="Đăng xuất" busy={busy} onCancel={close} onOk={doLogout}>
          <p>Máy này rời tài khoản đang dùng, về tài khoản khách của máy (hoặc một khách mới tinh).</p>
          <p className="acc-muted-text">Đăng nhập lại bằng {linked.map(l => PROVIDER_NAME[l.provider]).join(' hoặc ') || 'tài khoản đã liên kết'} là về đủ.</p>
        </ConfirmBox>
      )}
      {dialog?.kind === 'del1' && <DeleteStepOne onCancel={close} onNext={() => setDialog({ kind: 'del2' })} />}
      {dialog?.kind === 'del2' && <DeleteStepTwo busy={busy} onCancel={close} onOk={doDelete} />}
      {dialog?.kind === 'conflict' && (
        <ConflictDialog o={dialog.o} isGuest={isGuest} busy={busy} onKeep={close} onSwitch={() => doSwitch(dialog.o)} />
      )}
      <Toast ref={toast} className="top-24" />
    </ScreenShell>
  );
}
