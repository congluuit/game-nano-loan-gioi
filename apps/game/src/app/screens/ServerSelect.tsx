// Màn Chọn máy chủ. Sau bảng Vào game ở màn chào (cả Chơi ngay bằng khách),
// hoặc nút Đổi ở màn chào, hoặc khi server từ chối nhân vật đang chơi (bảo trì, nhân vật không còn).
//   - Ô Máy chủ gợi ý (mới nhất còn chỗ): bấm một lần là vào, chưa có nhân vật thì tạo luôn.
//   - Nhân vật của tôi: máy chủ, tên, ải, lực chiến, lần chơi cuối; bấm là vào.
//   - Tất cả máy chủ: chấm màu và chữ trạng thái (Thông thoáng xanh lá, Đông vàng, Đầy đỏ, Bảo trì xám, Sắp mở đếm ngược), nhãn
//     Mới, Gợi ý, Beta. Máy chủ chưa có nhân vật thì hỏi lại trước khi tạo. Đầy không tạo được (mờ, lời báo), Bảo trì và Sắp mở
//     không vào được.
// Vào nhân vật bằng store.ts enterRole (đổi save máy, hàng đợi, startSync), xong thì vào Nhà; cổng tuổi, Xưng danh, tutorial do
// App.tsx tự hiện. Gọi mạng qua net/servers.ts (?mockservers=<kịch bản> chạy dữ liệu giả không cần API). Chữ ở
// packages/data/src/text/servers.vi.json (t('servers.*')).
// data-testid: server-select, ss-back, ss-loading, ss-error, ss-retry, ss-notice, ss-recommended, ss-recommended-go,
// ss-role-<serverId>, ss-server-<serverId>, ss-confirm, ss-confirm-ok, ss-confirm-cancel, ss-busy.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useGame, enterRole } from '../store';
import { BackButton, Dialog, fmt, JadeButton, Modal, StoneButton } from '../components/ui';
import {
  accountUserId, agoText, countdownText, createRole, fetchRoles, fetchServers, lastRole, serverCodeText, serverErrorText, storedRoleOf,
  takeServerNotice
} from '../../net/servers';
import type { RoleView, ServerView } from '../../net/servers';
import { ApiError } from '../../net/api';
import { t, tRaw } from '../../i18n';
import './server-select.css';

type Load = { servers: ServerView[]; recommended: string; roles: RoleView[]; offset: number };

/** Máy chủ còn nhận nhân vật mới. */
const canCreate = (s: ServerView) => s.status === 'open' && s.crowd !== 'full' && s.crowd !== 'maintenance' && s.crowd !== 'soon';
/** Người đã có nhân vật vào được. */
const canPlay = (s: ServerView | undefined) => !s || (s.crowd !== 'maintenance' && s.crowd !== 'soon');

export function ServerSelect() {
  const go = useGame(s => s.go);
  const [data, setData] = useState<Load | null>(null);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState<string | null>(() => takeServerNotice());
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ServerView | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [quip] = useState(() => {
    const list = tRaw<string[]>('servers.loading') ?? [];
    return list.length ? list[Math.floor(Math.random() * list.length)]! : '';
  });

  const load = useCallback(async () => {
    setErr('');
    setData(null);
    try {
      const [srv, roles] = await Promise.all([fetchServers(), fetchRoles()]);
      setData({ servers: srv.servers, recommended: srv.recommended, roles: roles.roles, offset: srv.serverNow - Date.now() });
    } catch (e) {
      setErr(serverErrorText(e));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // Đếm ngược Sắp mở chạy theo giờ server; tới giờ mở thì tải lại danh sách.
  const soonAt = data?.servers.filter(s => s.crowd === 'soon' && s.openAt > 0).map(s => s.openAt) ?? [];
  const hasSoon = soonAt.length > 0;
  useEffect(() => {
    if (!hasSoon) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasSoon]);
  const serverNow = now + (data?.offset ?? 0);
  useEffect(() => {
    if (hasSoon && soonAt.some(at => at <= serverNow) && !busy) void load();
  }, [hasSoon, serverNow]); // eslint-disable-line react-hooks/exhaustive-deps

  const byId = useMemo(() => new Map((data?.servers ?? []).map(s => [s.id, s])), [data]);
  const roleOf = useMemo(() => new Map((data?.roles ?? []).map(r => [r.serverId, r])), [data]);
  const last = lastRole();
  const rec = data ? (byId.get(data.recommended) ?? data.servers.find(canCreate) ?? null) : null;
  const myRoles = useMemo(() => [...(data?.roles ?? [])].sort((a, b) => b.lastSeenAt - a.lastSeenAt), [data]);

  /** Vào nhân vật có sẵn hoặc vừa tạo. before là danh sách nhân vật trước khi tạo (để biết nhân vật đầu tiên). */
  const enter = async (role: RoleView, before: readonly RoleView[]) => {
    const server = byId.get(role.serverId);
    setBusy(role.serverId);
    setErr('');
    try {
      await enterRole(storedRoleOf(role, before, await accountUserId(), server));
      go('home');
    } catch (e) {
      setBusy(null);
      setErr(e instanceof Error && !(e instanceof ApiError) ? e.message : serverErrorText(e, server?.name));
      void load();
    }
  };

  const create = async (server: ServerView) => {
    if (!data) return;
    setConfirm(null);
    setBusy(server.id);
    setErr('');
    try {
      const r = await createRole(server.id);
      await enter(r.role, data.roles);
    } catch (e) {
      setBusy(null);
      setErr(serverErrorText(e, server.name));
      void load();
    }
  };

  /** Bấm một máy chủ: có nhân vật thì vào, không thì hỏi tạo (quick: tạo luôn, cho ô gợi ý). Không vào được thì báo vì sao. */
  const pick = (server: ServerView, quick = false) => {
    if (busy || !data) return;
    setNotice(null);
    const role = roleOf.get(server.id);
    if (role) {
      if (!canPlay(server)) { setErr(blockedText(server)); return; }
      void enter(role, data.roles);
      return;
    }
    if (!canCreate(server)) { setErr(blockedText(server)); return; }
    if (quick) void create(server);
    else setConfirm(server);
  };

  const blockedText = (s: ServerView): string =>
    s.crowd === 'maintenance' ? serverCodeText('maintenance', s.name)
      : s.crowd === 'soon' ? serverCodeText('soon', s.name)
        : s.crowd === 'full' ? serverCodeText('server_full', s.name)
          : serverCodeText('server_closed', s.name);

  return (
    <div className="ss-screen" data-testid="server-select">
      <MistBack />
      <div className="ss-head safe-top">
        <BackButton onClick={() => go('title')} disabled={!!busy} data-testid="ss-back">{t('servers.actions.back')}</BackButton>
        <div className="ss-head-text">
          <h1 className="ss-title font-brush">{t('servers.title')}</h1>
          <p className="ss-sub">{t('servers.subtitle')}</p>
        </div>
      </div>

      <div className="ss-body">
        {notice && <p className="ss-notice" data-testid="ss-notice">{notice}</p>}
        {err && data && <p className="ss-error" data-testid="ss-error">{err}</p>}

        {!data && !err && (
          <div className="ss-loading" data-testid="ss-loading">
            <span className="ss-spinner" aria-hidden />
            <p>{quip}</p>
          </div>
        )}
        {!data && err && (
          <div className="ss-loading">
            <p className="ss-error" data-testid="ss-error">{err}</p>
            <JadeButton onClick={() => void load()} data-testid="ss-retry">{t('servers.actions.retry')}</JadeButton>
          </div>
        )}

        {data && (
          <>
            <section className="ss-section">
              <h2 className="ss-label">{t('servers.recommended.label')}</h2>
              {rec ? (
                <RecommendedCard server={rec} role={roleOf.get(rec.id)} busy={busy === rec.id} disabled={!!busy}
                  serverNow={serverNow} onGo={() => pick(rec, true)} />
              ) : (
                <p className="ss-empty">{t('servers.recommended.none')}</p>
              )}
            </section>

            <section className="ss-section">
              <h2 className="ss-label">{t('servers.mine.label')}</h2>
              {myRoles.length === 0 ? (
                <p className="ss-empty">{t('servers.mine.empty')}</p>
              ) : (
                <div className="ss-roles">
                  {myRoles.map(r => {
                    const s = byId.get(r.serverId);
                    const ok = canPlay(s);
                    return (
                      <button key={r.roleId} type="button" className={`ss-role ${ok ? '' : 'is-off'} ${last?.roleId === r.roleId ? 'is-last' : ''}`}
                        disabled={!!busy} onClick={() => (s ? pick(s) : void enter(r, data.roles))} data-testid={`ss-role-${r.serverId}`}>
                        <span className="ss-role-top">
                          <CrowdDot crowd={s?.crowd ?? 'free'} />
                          <b className="ss-role-server">{r.serverName || s?.name || r.serverId}</b>
                          {s && <span className={`ss-crowd is-${s.crowd}`}>{crowdText(s, serverNow)}</span>}
                        </span>
                        <span className="ss-role-name">{r.name || ' '}</span>
                        <span className="ss-role-meta">
                          <span>{r.stage > 0 ? t('servers.mine.stage', { stage: r.stage }) : t('servers.mine.stageNone')}</span>
                          {r.power > 0 && <span>{t('servers.mine.power', { n: fmt(r.power) })}</span>}
                          {r.lastSeenAt > 0 && <span>{agoText(r.lastSeenAt, serverNow)}</span>}
                        </span>
                        {busy === r.serverId && <span className="ss-row-busy" data-testid="ss-busy">{t('servers.create.creating')}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="ss-section">
              <h2 className="ss-label">{t('servers.all.label')}</h2>
              {data.servers.length === 0 ? (
                <p className="ss-empty">{t('servers.all.empty')}</p>
              ) : (
                <div className="ss-list">
                  {data.servers.map(s => {
                    const mine = roleOf.has(s.id);
                    const off = mine ? !canPlay(s) : !canCreate(s);
                    return (
                      <button key={s.id} type="button" className={`ss-server ${off ? 'is-off' : ''}`} disabled={!!busy}
                        onClick={() => pick(s)} data-testid={`ss-server-${s.id}`} aria-disabled={off}>
                        <CrowdDot crowd={s.crowd} />
                        <span className="ss-server-main">
                          <span className="ss-server-name">{s.name}</span>
                          <Tags server={s} />
                        </span>
                        <span className="ss-server-side">
                          <span className={`ss-crowd is-${s.crowd}`}>{crowdText(s, serverNow)}</span>
                          {mine && <span className="ss-has-role">{t('servers.actions.enter')}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {data.servers.some(s => s.crowd === 'full') && <p className="ss-foot">{t('servers.create.fullHint')}</p>}
              {data.servers.some(s => s.beta) && <p className="ss-foot">{t('servers.alphaNote')}</p>}
            </section>
          </>
        )}
      </div>

      {confirm && (
        <Modal onClose={() => setConfirm(null)} testId="ss-confirm">
          <Dialog title={t('servers.actions.create')} actions={<>
            <StoneButton className="flex-1" onClick={() => setConfirm(null)} data-testid="ss-confirm-cancel">{t('servers.actions.back')}</StoneButton>
            <JadeButton className="flex-1" onClick={() => void create(confirm)} data-testid="ss-confirm-ok">{t('servers.actions.create')}</JadeButton>
          </>}>
            <p className="ss-confirm-text">{t('servers.create.confirm', { name: confirm.name })}</p>
            <div className="ss-confirm-server">
              <CrowdDot crowd={confirm.crowd} />
              <b>{confirm.name}</b>
              <span className={`ss-crowd is-${confirm.crowd}`}>{crowdText(confirm, serverNow)}</span>
            </div>
            {confirm.beta && <p className="ss-foot">{t('servers.alphaNote')}</p>}
          </Dialog>
        </Modal>
      )}
    </div>
  );
}

function RecommendedCard({ server, role, busy, disabled, serverNow, onGo }: {
  server: ServerView; role: RoleView | undefined; busy: boolean; disabled: boolean; serverNow: number; onGo: () => void;
}) {
  const off = role ? !canPlay(server) : !canCreate(server);
  return (
    <div className={`ss-rec ${off ? 'is-off' : ''}`} data-testid="ss-recommended">
      <div className="ss-rec-top">
        <CrowdDot crowd={server.crowd} big />
        <div className="ss-rec-main">
          <div className="ss-rec-name font-brush">{server.name}</div>
          <Tags server={server} />
        </div>
        <span className={`ss-crowd is-${server.crowd}`}>{crowdText(server, serverNow)}</span>
      </div>
      <p className="ss-rec-hint">{role ? `${role.name || role.serverName}, ${role.stage > 0 ? t('servers.mine.stage', { stage: role.stage }) : t('servers.mine.stageNone')}` : t('servers.recommended.hint')}</p>
      <JadeButton size="lg" className="w-full" disabled={disabled || off} onClick={onGo} data-testid="ss-recommended-go">
        {busy ? t('servers.create.creating') : role ? t('servers.actions.enter') : t('servers.actions.create')}
      </JadeButton>
    </div>
  );
}

function Tags({ server }: { server: ServerView }) {
  if (!server.isNew && !server.recommended && !server.beta) return null;
  return (
    <span className="ss-tags">
      {server.isNew && <span className="ss-tag is-new">{t('servers.tags.new')}</span>}
      {server.recommended && <span className="ss-tag is-rec">{t('servers.tags.recommended')}</span>}
      {server.beta && <span className="ss-tag is-beta">{t('servers.tags.beta')}</span>}
    </span>
  );
}

function CrowdDot({ crowd, big }: { crowd: ServerView['crowd']; big?: boolean }) {
  return <span className={`ss-dot is-${crowd} ${big ? 'is-big' : ''}`} aria-hidden />;
}

/** Chữ trạng thái; Sắp mở thì đếm ngược tới openAt. */
function crowdText(s: ServerView, serverNow: number): string {
  if (s.crowd === 'soon') {
    const left = s.openAt - serverNow;
    return s.openAt > 0 ? (left > 0 ? t('servers.soon.countdown', { time: countdownText(left) }) : t('servers.soon.opening')) : t('servers.crowd.soon');
  }
  return t(`servers.crowd.${s.crowd}`);
}

/** Nền giấy sương, núi mực nhạt ở đáy (như màn chào, tông Sơn Thủy). */
function MistBack() {
  return (
    <svg className="ss-land" viewBox="0 0 390 844" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="ss-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f1f5f0" />
          <stop offset="0.6" stopColor="#e2ebe5" />
          <stop offset="1" stopColor="#c6d5cd" />
        </linearGradient>
      </defs>
      <rect width="390" height="844" fill="url(#ss-sky)" />
      <circle cx="318" cy="120" r="38" fill="#f6efe0" opacity="0.75" />
      <path d="M0 640 L50 590 L95 615 L150 545 L205 610 L255 570 L320 620 L390 575 L390 844 L0 844Z" fill="#9db5ad" opacity="0.35" />
      <path d="M0 730 L70 680 L130 705 L200 660 L270 715 L340 680 L390 700 L390 844 L0 844Z" fill="#6f8c84" opacity="0.35" />
    </svg>
  );
}
