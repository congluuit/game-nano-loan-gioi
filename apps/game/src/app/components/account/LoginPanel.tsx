// Bảng chọn cách vào game ở màn chào. Lần đầu chạm màn chào (loginNeeded ở net/account.ts) hoặc bấm Đổi tài khoản.
// Ba trang trong một cuộn lụa: menu (Đăng nhập, Đăng ký, Google, Chơi ngay), form đăng nhập, form đăng ký.
//   Chơi ngay: dùng tài khoản khách của máy (sync đã đăng nhập khách sẵn), ghi lựa chọn rồi vào game.
//   Đăng nhập, Đăng ký: net/account.ts passwordAuth. Khách đăng ký thì giữ nguyên tiến độ; đổi sang tài khoản khác thì tải lại trang
//   và màn chào tự vào game.
//   Google: OAuth login bằng chuyển trang, quay về thì store.ts vào Nhà (takeOAuthFromTitle).
// data-testid: login-panel, login-open, login-register, login-google, login-guest, login-user, login-pass, login-pass2, login-submit,
// login-back, login-error.
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { normalizeUsername, PASSWORD_MAX, passwordError, USERNAME_MAX, usernameError } from '@nxt/core';
import { Button, Dialog, Modal } from '../ui';
import { ProviderMark } from './AccountDialogs';
import { fetchProviders, passwordAuth, passwordErrorText, setLoginChoice, startOAuthFromTitle } from '../../../net/account';
import '../../screens/account.css';
import './login.css';

type View = 'menu' | 'login' | 'register';

export function LoginPanel({ onEnter, onClose, initialError = '' }: { onEnter: () => void; onClose: () => void; initialError?: string }) {
  const [view, setView] = useState<View>('menu');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [google, setGoogle] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    void fetchProviders().then(list => { if (live) setGoogle(list.includes('google')); }).catch(() => { if (live) setGoogle(false); });
    return () => { live = false; };
  }, []);

  const go = (v: View) => { setError(''); setView(v); };
  const guest = () => { setLoginChoice('guest'); onEnter(); };
  const withGoogle = async () => {
    setBusy(true);
    setError('');
    try {
      await startOAuthFromTitle('google');
    } catch (e) {
      setError(passwordErrorText(e));
      setBusy(false);
    }
  };

  return (
    // Màn chào bắt chạm và phím Enter, Space để vào game: chặn không cho sự kiện trong bảng nổi lên tới đó.
    <div onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
      <Modal onClose={busy ? undefined : onClose} testId="login-panel">
        <Dialog title={view === 'menu' ? 'Vào game' : view === 'login' ? 'Đăng nhập' : 'Đăng ký tài khoản'} className="login-silk">
          {view === 'menu' ? (
            <div className="login-menu">
              <Button tone="ngoc" block disabled={busy} onClick={() => go('login')} data-testid="login-open">Đăng nhập</Button>
              <Button tone="dark" block disabled={busy} onClick={() => go('register')} data-testid="login-register">Đăng ký tài khoản</Button>
              <Button tone="dark" block disabled={busy || google !== true} onClick={() => void withGoogle()} data-testid="login-google">
                <span className="login-google"><ProviderMark provider="google" dim={google !== true} />
                  {google === false ? 'Google chưa mở' : busy ? 'Đang mở Google' : 'Đăng nhập bằng Google'}</span>
              </Button>
              <div className="login-or" aria-hidden><span>hoặc</span></div>
              <Button tone="gold" block disabled={busy} onClick={guest} data-testid="login-guest">Chơi ngay</Button>
              <p className="login-note">Không cần tài khoản. Tiến độ lưu theo máy này, đăng ký sau vẫn giữ nguyên.</p>
              {error && <p className="login-error" data-testid="login-error">{error}</p>}
            </div>
          ) : (
            <PasswordForm key={view} kind={view} busy={busy} setBusy={setBusy} error={error} setError={setError}
              onBack={() => go('menu')} onDone={onEnter} />
          )}
        </Dialog>
      </Modal>
    </div>
  );
}

function PasswordForm({ kind, busy, setBusy, error, setError, onBack, onDone }: {
  kind: 'login' | 'register'; busy: boolean; setBusy: (b: boolean) => void; error: string; setError: (s: string) => void;
  onBack: () => void; onDone: () => void;
}) {
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const register = kind === 'register';

  /** Lỗi luật kiểm ở máy trước khi gửi (đăng nhập chỉ kiểm có gõ hay chưa). */
  const check = (): string | null => {
    const u = normalizeUsername(user);
    if (!u || !pass) return 'Nhập tên tài khoản và mật khẩu nhé.';
    if (!register) return null;
    return usernameError(u) ?? passwordError(pass) ?? (pass !== pass2 ? 'Hai lần nhập mật khẩu chưa khớp.' : null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const bad = check();
    if (bad) { setError(bad); return; }
    setBusy(true);
    setError('');
    try {
      await passwordAuth(kind, user, pass);
      setBusy(false);
      onDone();
    } catch (err) {
      setError(passwordErrorText(err));
      setBusy(false);
    }
  };

  return (
    <form className="login-form" onSubmit={e => void submit(e)} noValidate>
      <label className="login-label" htmlFor="login-user">Tên tài khoản</label>
      <input id="login-user" className="login-input" value={user} onChange={e => setUser(e.target.value)} autoFocus
        autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={USERNAME_MAX + 10} disabled={busy}
        placeholder={register ? 'chữ không dấu, số, gạch dưới' : ''} data-testid="login-user" />
      <label className="login-label" htmlFor="login-pass">Mật khẩu</label>
      <input id="login-pass" className="login-input" type="password" value={pass} onChange={e => setPass(e.target.value)}
        autoComplete={register ? 'new-password' : 'current-password'} maxLength={PASSWORD_MAX} disabled={busy} data-testid="login-pass" />
      {register && <>
        <label className="login-label" htmlFor="login-pass2">Nhập lại mật khẩu</label>
        <input id="login-pass2" className="login-input" type="password" value={pass2} onChange={e => setPass2(e.target.value)}
          autoComplete="new-password" maxLength={PASSWORD_MAX} disabled={busy} data-testid="login-pass2" />
        <p className="login-note">Đang chơi khách thì tài khoản mới giữ nguyên tiến độ hiện tại.</p>
      </>}
      <p className="login-error" data-testid="login-error">{error}</p>
      <div className="login-actions">
        <Button type="button" tone="dark" sfx="back" className="flex-1" disabled={busy} onClick={onBack} data-testid="login-back">Quay lại</Button>
        <Button type="submit" tone="ngoc" className="flex-1" disabled={busy} data-testid="login-submit">
          {busy ? 'Đang gửi' : register ? 'Đăng ký' : 'Đăng nhập'}
        </Button>
      </div>
    </form>
  );
}
