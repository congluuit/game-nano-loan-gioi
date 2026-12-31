// Đăng nhập admin. Sau Cloudflare Access trang này không hiện (GET /v1/admin/me trả email ngay). Dev và staging chưa có Access:
// nhập ADMIN_DEV_TOKEN (secret của Worker API), lưu sessionStorage, đóng tab là mất.
import { useState } from 'react';
import { apiLabel } from '../api';

export function Login({ checking, error, onSubmit }: { checking: boolean; error: string; onSubmit: (token: string) => void }) {
  const [token, setToken] = useState('');
  return (
    <div className="login">
      <form
        className="card"
        onSubmit={e => {
          e.preventDefault();
          if (token.trim()) onSubmit(token);
        }}
      >
        <h1>NANO Loạn Giới Admin</h1>
        {checking ? (
          <p className="muted loading">Đang kiểm tra phiên</p>
        ) : (
          <>
            <p className="muted">
              Bản chạy sau Cloudflare Access tự đăng nhập bằng email công ty. Bản dev hay staging chưa bật Access thì nhập ADMIN_DEV_TOKEN.
            </p>
            {error && (
              <div className="notice err" role="alert">
                <span>{error}</span>
              </div>
            )}
            <label className="field">
              <span>ADMIN_DEV_TOKEN</span>
              <input type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} autoFocus />
            </label>
            <div className="row">
              <button type="submit" className="primary" disabled={!token.trim()}>
                Vào
              </button>
            </div>
          </>
        )}
        <p className="small">
          <a href="#labs">Công cụ test</a> (trang lab, HUD, lối tắt mở game) mở được không cần đăng nhập.
        </p>
        <p className="muted small">
          API: {apiLabel()}. Đổi bằng tham số <code>?api=</code> trên địa chỉ trang; <code>?mock=1</code> dùng dữ liệu giả.
        </p>
      </form>
    </div>
  );
}
