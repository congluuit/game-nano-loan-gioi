// Khung trang admin. Đăng nhập: GET /v1/admin/me; qua Cloudflare Access thì tự có, dev nhập
// ADMIN_DEV_TOKEN. Tab theo hash (#players, #mail.). Trang Số liệu (pages/Metrics.tsx) của task analytics.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { adminGet, apiLabel, devToken, errorText, mockMode, setDevToken, AdminApiError } from './api';
import { ConfirmProvider } from './ui';
import { Login } from './pages/Login';
import { Players } from './pages/Players';
import { Mail } from './pages/Mail';
import { Giftcodes } from './pages/Giftcodes';
import { Events } from './pages/Events';
import { Weekly } from './pages/Weekly';
import { EventDefs } from './pages/EventDefs';
import { Calendar } from './pages/Calendar';
import { Seasons } from './pages/Seasons';
import { Flags } from './pages/Flags';
import { ContentPage } from './pages/Content';
import { Audit } from './pages/Audit';
import { Metrics } from './pages/Metrics';
import { Labs } from './pages/Labs';
import { Funnels } from './pages/Funnels';
import { Errors } from './pages/Errors';
import { Experiments } from './pages/Experiments';
import { Purchases } from './pages/Purchases';
import { Beta } from './pages/Beta';
import { Virtual } from './pages/Virtual';
import { Chat } from './pages/Chat';
import { Ugc } from './pages/Ugc';
import { Servers } from './pages/Servers';
import { Home } from './pages/Home';
import { ServerBar } from './ServerPicker';
import { useCurrentServer } from './servers';

/** Trang chia nhóm cho thanh bên. Màn rộng thanh bên cố định bên trái; màn hẹp thu thành ngăn kéo mở bằng nút Menu. */
const GROUPS = [
  {
    name: 'Tổng quan',
    tabs: [{ id: 'home', name: 'Trang đầu' }]
  },
  {
    name: 'Người chơi',
    tabs: [
      { id: 'players', name: 'Người chơi' },
      { id: 'virtual', name: 'Người chơi ảo' },
      { id: 'beta', name: 'Beta test' },
      { id: 'chat', name: 'Chat' },
      { id: 'ugc', name: 'Ra Đề' }
    ]
  },
  {
    name: 'Phát thưởng',
    tabs: [
      { id: 'mail', name: 'Thư hàng loạt' },
      { id: 'giftcodes', name: 'Giftcode' },
      { id: 'purchases', name: 'Biên lai' }
    ]
  },
  {
    name: 'Vận hành',
    tabs: [
      { id: 'servers', name: 'Máy chủ' },
      { id: 'events', name: 'Sự kiện' },
      { id: 'eventdefs', name: 'Sự kiện admin' },
      { id: 'calendar', name: 'Lịch 8 tuần' },
      { id: 'weekly', name: 'Lịch tuần' },
      { id: 'seasons', name: 'Lịch mùa' },
      { id: 'flags', name: 'Cờ tính năng' },
      { id: 'content', name: 'Nội dung' }
    ]
  },
  {
    name: 'Phân tích',
    tabs: [
      { id: 'metrics', name: 'Số liệu' },
      { id: 'funnels', name: 'Phễu' },
      { id: 'experiments', name: 'Thử nghiệm' },
      { id: 'errors', name: 'Lỗi' }
    ]
  },
  {
    name: 'Hệ thống',
    tabs: [
      { id: 'audit', name: 'Nhật ký' },
      { id: 'labs', name: 'Công cụ test' }
    ]
  }
] as const;
type GroupTab = (typeof GROUPS)[number]['tabs'][number];
const TABS: readonly GroupTab[] = GROUPS.flatMap((g): readonly GroupTab[] => g.tabs);
type TabId = GroupTab['id'];

function tabFromHash(): TabId {
  const h = location.hash.replace(/^#\/?/, '').split('/')[0];
  return (TABS.find(t => t.id === h)?.id ?? 'home') as TabId;
}

type Auth = { state: 'checking' } | { state: 'in'; email: string } | { state: 'out'; error: string };

export function App() {
  const [auth, setAuth] = useState<Auth>({ state: 'checking' });
  const [tab, setTab] = useState<TabId>(tabFromHash);
  // Đổi máy chủ ở bộ chọn thì trang đang mở dựng lại (key) để nạp dữ liệu theo máy chủ mới.
  const server = useCurrentServer();

  const check = useCallback(async () => {
    // Máy dev không có Access: chưa nhập token thì hiện ô nhập luôn, khỏi gọi /me để nhận 401.
    if (!devToken() && !mockMode() && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
      setAuth({ state: 'out', error: '' });
      return;
    }
    setAuth({ state: 'checking' });
    try {
      const me = await adminGet<{ email: string }>('/v1/admin/me');
      setAuth({ state: 'in', email: me.email });
    } catch (e) {
      const msg = e instanceof AdminApiError && e.unauthorized && !devToken() ? '' : errorText(e);
      setAuth({ state: 'out', error: msg });
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  useEffect(() => {
    const on = () => setTab(tabFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // Công cụ test không gọi API admin nên mở được cả khi chưa đăng nhập.
  if (auth.state !== 'in' && tab === 'labs') {
    return (
      <Shell
        current="labs"
        groups={[{ name: 'Hệ thống', tabs: [{ id: 'labs', name: 'Công cụ test' }] }]}
        who={
          <a href="#players" className="who-login">
            Đăng nhập admin
          </a>
        }
      >
        <Labs />
      </Shell>
    );
  }

  if (auth.state !== 'in') {
    return (
      <Login
        checking={auth.state === 'checking'}
        error={auth.state === 'out' ? auth.error : ''}
        onSubmit={token => {
          setDevToken(token);
          void check();
        }}
      />
    );
  }

  return (
    <ConfirmProvider>
      <Shell
        current={tab}
        groups={GROUPS}
        who={
          <>
            <span className="who-email" title={auth.email}>
              {auth.email}
            </span>
            <small className={mockMode() ? 'tag warn' : 'tag'} title={apiLabel()}>
              {apiLabel()}
            </small>
            {devToken() && (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setDevToken('');
                  void check();
                }}
              >
                Thoát
              </button>
            )}
          </>
        }
      >
        <ServerBar tab={tab} />
        <div key={server} className="server-scope">
          {tab === 'home' && <Home />}
          {tab === 'servers' && <Servers />}
          {tab === 'players' && <Players />}
          {tab === 'mail' && <Mail />}
          {tab === 'giftcodes' && <Giftcodes />}
          {tab === 'events' && <Events />}
          {tab === 'eventdefs' && <EventDefs />}
          {tab === 'calendar' && <Calendar />}
          {tab === 'weekly' && <Weekly />}
          {tab === 'seasons' && <Seasons />}
          {tab === 'flags' && <Flags />}
          {tab === 'content' && <ContentPage />}
          {tab === 'audit' && <Audit />}
          {tab === 'metrics' && <Metrics />}
          {tab === 'funnels' && <Funnels />}
          {tab === 'errors' && <Errors />}
          {tab === 'experiments' && <Experiments />}
          {tab === 'purchases' && <Purchases />}
          {tab === 'beta' && <Beta />}
          {tab === 'virtual' && <Virtual />}
          {tab === 'chat' && <Chat />}
          {tab === 'ugc' && <Ugc />}
          {tab === 'labs' && <Labs />}
        </div>
      </Shell>
    </ConfirmProvider>
  );
}

interface NavGroup {
  name: string;
  tabs: ReadonlyArray<{ id: string; name: string }>;
}

/** Khung chung: thanh bên (brand, nhóm trang, người đăng nhập) và vùng nội dung. Dưới 1100 px thanh bên là ngăn kéo. */
function Shell({ current, groups, who, children }: { current: string; groups: ReadonlyArray<NavGroup>; who: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const currentName = groups.flatMap(g => g.tabs).find(t => t.id === current)?.name ?? '';

  // Đổi trang thì đóng ngăn kéo và cuộn về đầu.
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [current]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        menuBtn.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className={open ? 'shell nav-open' : 'shell'}>
      <header className="top">
        <button ref={menuBtn} type="button" className="menu-btn" aria-expanded={open} aria-controls="side-nav" onClick={() => setOpen(o => !o)}>
          Menu
        </button>
        <div className="brand">
          <b>NANO Loạn Giới</b> <span>Admin</span>
        </div>
        <span className="top-page">{currentName}</span>
      </header>
      <aside className="side" id="side-nav">
        <div className="brand side-brand">
          <b>NANO Loạn Giới</b> <span>Admin</span>
        </div>
        <nav className="side-nav" aria-label="Trang">
          {groups.map(g => (
            <div key={g.name} className="nav-group">
              <div className="nav-head">{g.name}</div>
              {g.tabs.map(t => (
                <a key={t.id} href={`#${t.id}`} className={t.id === current ? 'on' : ''} aria-current={t.id === current ? 'page' : undefined} onClick={() => setOpen(false)}>
                  {t.name}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="who">{who}</div>
      </aside>
      <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />
      <main className="page">{children}</main>
    </div>
  );
}
