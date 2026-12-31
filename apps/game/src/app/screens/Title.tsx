// Màn chào (tông Sơn Thủy): tranh chủ đề phủ kín, tên game bút lông mực có dấu son, chip phiên bản
// Bản thử nghiệm, nút Bảng thông báo và Cài đặt góc trên phải, "Chạm để bắt đầu" ở dưới. Chạm chỗ trống là vào Nhà.
// Tranh ở public/ui/bg/title.webp, chưa có thì nền sương vẽ bằng CSS. Bảng thông báo tự mở một lần mỗi phiên bản
// (đánh dấu story.seen `notice:<version>` bằng mark_seen). Mở app vào màn này trừ khi URL có ?skip=title (store.ts).
// lần đầu chạm (chưa chọn cách vào, net/account.ts loginNeeded) thì hiện bảng LoginPanel thay vì vào Nhà; nút Đổi
// tài khoản dưới chữ Chạm để bắt đầu mở lại bảng. Vừa đăng nhập tài khoản khác và tải lại trang thì vào Nhà luôn.
// Có máy chủ thì chọn cách vào xong sang màn Chọn máy chủ. Đã vào một nhân vật lần trước thì hiện
// "Máy chủ: <tên>" kèm nút Đổi (sang màn Chọn máy chủ); chạm là vào lại nhân vật đó (store.ts enterRole), không phải chọn lại.
// Bản không máy chủ chạy như cũ. data-testid thêm: title-server, title-server-change, title-entering.
// Tên game thở (scale 1 tới 1,015 trong 4 giây), hai lớp sương trôi ngang
// chậm sau tên (background-position), chữ Chạm để bắt đầu có vệt sáng quét 5 giây một lần (tt-shine), có tranh nền thì thêm
// hạt mùa thưa (mountAmbient theo currentScene). Đứng yên khi is-still, html.motion-off hoặc prefers-reduced-motion.
import { useEffect, useRef, useState } from 'react';
import { noticesOf } from '@nxt/data';
import { authBoot, enterAfterLogin, enterRole, gameNow, useGame } from '../store';
import { mailInbox } from '@nxt/core';
import { GameIcon } from '../components/GameIcon';
import { NoticeBoard } from '../components/NoticeBoard';
import { LoginPanel } from '../components/account/LoginPanel';
import { JadeButton } from '../components/ui';
import { accountAvailable, loginNeeded, takeEnterAfterLogin, takeTitleLoginError } from '../../net/account';
import { lastRole, serverMode, takeEnterOnLoad } from '../../net/servers';
import { t } from '../../i18n';
import { titleSfx } from '../../audio';
import { settingsFrom } from './Settings';
import './title.css';
import { assetUrl } from '../../assets/url';
import { mountAmbient } from '../../ambient/AmbientLayer';
import { currentScene } from '../../ambient/scene';

const TITLE_ART = assetUrl('/ui/bg/title.webp');
/** Logo chữ NANO Loạn Giới (nền trong suốt). Chưa có thì vẽ tên bằng font bút lông. */
const LOGO_ART = assetUrl('/ui/logo/wordmark.webp');

/** Chỉ đặt tranh làm nền khi đã tải được, để thiếu ảnh không sinh lỗi 404 trong console mỗi lần mở. */
function useArt(src: string): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch(src, { method: 'HEAD' })
      .then(r => { if (live && r.ok && (r.headers.get('content-type') ?? '').startsWith('image/')) setOk(true); })
      .catch(() => {});
    return () => { live = false; };
  }, [src]);
  return ok;
}

/** Hạt mùa thưa trên tranh màn chào: lấy bộ hạt mùa hiện tại, giữ một nửa số hạt (mountAmbient tự tắt khi giảm chuyển động). */
function useSeasonMotes(on: boolean) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!on || !el) return;
    let amb: ReturnType<typeof mountAmbient> | undefined;
    try {
      const parts = currentScene().particles
        .filter(p => p.kind !== 'mist' && p.kind !== 'rain')
        .map(p => ({ ...p, count: Math.max(2, Math.round(p.count * 0.5)) }));
      amb = mountAmbient(el, { particles: parts, zIndex: 0, className: 'title-motes' });
    } catch { /* thiếu dữ liệu mùa thì thôi */ }
    return () => amb?.destroy();
  }, [on]);
  return host;
}

export function Title() {
  const go = useGame(s => s.go);
  const openSettings = useGame(s => s.openSettings);
  const dispatch = useGame(s => s.dispatch);
  const state = useGame(s => s.state);
  const notices = noticesOf();
  const seenKey = `notice:${notices.version}`;
  const [board, setBoard] = useState(() => !state.story.seen.includes(seenKey));
  const [login, setLogin] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [entering, setEntering] = useState(false);
  const role = lastRole();
  /** "Máy chủ: {name}" tách hai phía tên để tên in đậm. */
  const serverLine = t('servers.titleScreen.current').split('{name}').map(x => x.trim());
  const art = useArt(TITLE_ART);
  const logo = useArt(LOGO_ART);
  const still = state.settings.reduceMotion;
  const mailCount = mailInbox(state, gameNow()).filter(m => !m.claimed).length;
  const motes = useSeasonMotes(art);

  // Nhạc màn chào và lịch đăng nhập do App lo: App không vẽ LoginCalendar ở màn này nên lịch tự hiện khi vào Nhà.
  const markSeen = () => {
    if (!useGame.getState().state.story.seen.includes(seenKey)) dispatch({ kind: 'mark_seen', id: seenKey });
  };
  const closeBoard = () => { setBoard(false); markSeen(); };
  /** Chạm chỗ trống kêu tiếng chạm (titleSfx.tap), nút Vào game của Bảng thông báo kêu tiếng vào game (titleSfx.start). */
  const start = (fromButton = false) => {
    if (fromButton) titleSfx.start(); else titleSfx.tap();
    if (loginNeeded()) { setLogin(true); return; }
    enterGame();
  };
  /** Vào game: bản offline vào Nhà; có máy chủ thì vào nhân vật lần trước, chưa có thì chọn máy chủ. */
  const enterGame = () => {
    if (entering) return;
    if (!serverMode()) { go('home'); return; }
    const r = lastRole();
    if (!r) { go('server_select'); return; }
    setEntering(true);
    enterRole(r).then(() => go('home'), () => go('server_select'));
  };
  const enter = () => { setLogin(false); titleSfx.start(); enterAfterLogin(); };
  useEffect(() => {
    if (takeEnterAfterLogin()) { enterAfterLogin(); return; }
    if (takeEnterOnLoad()) { enterGame(); return; }
    // Quay về từ Google bị lỗi (store.ts ghi sau handleOAuthReturn): mở lại bảng kèm lỗi.
    let live = true;
    void authBoot.catch(() => undefined).then(() => {
      const m = takeTitleLoginError();
      if (m && live) { setLoginErr(m); setLogin(true); }
    });
    return () => { live = false; };
  }, []);

  return (
    <div className={`title-screen ${art ? 'has-art' : ''} ${still ? 'is-still' : ''}`} data-testid="title"
      style={art ? { backgroundImage: `url(${TITLE_ART})` } : undefined}
      onClick={() => start()} role="button" tabIndex={0} aria-label="Chạm để bắt đầu" data-sfx="none"
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); } }}>
      {!art && <MistLandscape />}
      <div ref={motes} className="title-motes-host" aria-hidden />
      <div className="tt-mist" aria-hidden><i className="tt-mist-a" /><i className="tt-mist-b" /></div>
      <div className="title-fog title-fog-a" aria-hidden />
      <div className="title-fog title-fog-b" aria-hidden />

      <div className="title-top safe-top">
        <div className="title-version" data-testid="title-version">
          <span>Phiên bản {notices.version}</span>
          <b>Thử nghiệm</b>
        </div>
        <div className="title-corner">
          <button type="button" className="title-corner-btn" aria-label="Bảng thông báo" data-testid="title-notice" data-sfx="none"
            onClick={e => { e.stopPropagation(); setBoard(true); }}>
            <GameIcon id="icon_notice" size={34} label="Tin" />
            {mailCount > 0 && <span className="red-dot title-corner-dot" />}
          </button>
          <button type="button" className="title-corner-btn" aria-label="Cài đặt" data-testid="title-settings"
            onClick={e => { e.stopPropagation(); settingsFrom('title'); openSettings(); }}>
            <GameIcon id="icon_settings" size={34} label="Cài" />
          </button>
        </div>
      </div>

      {logo ? (
        <div className="title-logo has-img">
          <img className="title-logo-img" src={LOGO_ART} alt="NANO Loạn Giới" draggable={false} />
        </div>
      ) : (
        <div className="title-logo">
          <div className="title-logo-nano">NANO</div>
          <div className="title-logo-main brush-xl">
            <span>Loạn</span>
            <span className="title-logo-tran">Giới</span>
          </div>
          <div className="title-logo-sub">
            <span>Thẻ tướng treo máy, đánh nhau bằng meme</span>
            <span className="title-seal" aria-hidden><i>Thiên</i><i>Thư</i></span>
          </div>
        </div>
      )}

      <div className="title-bottom safe-bottom">
        {entering
          ? <div className="title-tap font-brush is-entering" data-testid="title-entering">{t('servers.titleScreen.entering')}</div>
          : <div className="title-tap font-brush" data-testid="title-start"><span className="tt-shine" data-text="Chạm để bắt đầu">Chạm để bắt đầu</span></div>}
        {role && !loginNeeded() && (
          <div className="title-server" data-testid="title-server" onClick={e => e.stopPropagation()}>
            <span className="title-server-label">{serverLine[0]}</span>
            <b className="title-server-name">{role.serverName}</b>
            {serverLine[1] && <span className="title-server-label">{serverLine[1]}</span>}
            <JadeButton size="sm" className="title-server-change" data-testid="title-server-change" disabled={entering}
              onClick={() => go('server_select')}>{t('servers.actions.changeShort')}</JadeButton>
          </div>
        )}
        {accountAvailable() && !loginNeeded() && !entering && (
          <button type="button" className="title-switch" data-testid="title-switch" onClick={e => { e.stopPropagation(); setLogin(true); }}>
            Đổi tài khoản
          </button>
        )}
        <div className="title-foot">NANO Loạn Giới, bản thử nghiệm. Dữ liệu có thể được làm mới khi cập nhật lớn.</div>
      </div>

      {login && <LoginPanel initialError={loginErr} onEnter={enter} onClose={() => { setLogin(false); setLoginErr(''); }} />}
      {board && <NoticeBoard onClose={closeBoard} onEnter={() => { setBoard(false); markSeen(); start(true); }} />}
    </div>
  );
}

/** Nền sương tạm khi chưa có tranh: ba lớp núi mực nhạt dần vào sương, mặt trời giấy, thành xa. */
function MistLandscape() {
  return (
    <svg className="title-land" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id="tl-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3f6f1" />
          <stop offset="0.45" stopColor="#dfe9e3" />
          <stop offset="0.75" stopColor="#9fb5ad" />
          <stop offset="1" stopColor="#2c3c39" />
        </linearGradient>
        <linearGradient id="tl-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef3ee" stopOpacity="0" />
          <stop offset="1" stopColor="#eef3ee" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <rect width="390" height="844" fill="url(#tl-sky)" />
      <circle cx="300" cy="170" r="44" fill="#f6efe0" opacity="0.8" />
      <path d="M0 470 L40 400 L70 430 L120 330 L160 400 L200 360 L250 300 L300 380 L340 340 L390 400 L390 560 L0 560Z" fill="#9db5ad" opacity="0.55" />
      <rect y="420" width="390" height="140" fill="url(#tl-fade)" />
      <path d="M0 560 L50 500 L90 520 L150 440 L210 520 L260 470 L320 520 L390 460 L390 660 L0 660Z" fill="#6f8c84" opacity="0.7" />
      <g fill="#2f4a44" opacity="0.75">
        <rect x="236" y="452" width="34" height="18" />
        <path d="M228 454 L253 440 L278 454Z" />
        <rect x="246" y="430" width="14" height="12" />
        <path d="M240 432 L253 422 L266 432Z" />
      </g>
      <rect y="520" width="390" height="140" fill="url(#tl-fade)" opacity="0.6" />
      <path d="M0 680 L60 610 L110 640 L170 590 L230 650 L300 600 L390 660 L390 844 L0 844Z" fill="#33463f" />
      <path d="M0 760 L80 700 L150 730 L240 690 L320 740 L390 710 L390 844 L0 844Z" fill="#1d2a27" />
      <g fill="#d9c27e" opacity="0.7">
        <circle cx="62" cy="618" r="16" /><circle cx="80" cy="612" r="12" /><circle cx="330" cy="612" r="14" />
      </g>
    </svg>
  );
}
