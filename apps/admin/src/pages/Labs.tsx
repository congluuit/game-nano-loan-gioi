// Công cụ test: một chỗ mở mọi trang lab, HUD, panel thử của apps/game và lối tắt mở game kèm cờ dev.
// Danh mục đọc thẳng apps/game/src/labs/registry.json (không chép lại); trang lab mới phải đăng ký ở đó (registry.test.ts bắt).
// Server game tự điền: VITE_GAME_URL lúc build (deploy.mjs đặt là bản production vừa deploy, chay-local.bat đặt là cổng game cục bộ),
// không có thì http://localhost:5190. Đổi tay thì lưu localStorage; nút Mặc định về lại địa chỉ tự điền. Bản deploy chỉ có các trang
// trong registry.buildPaths (production chỉ có game; labBuildPaths thêm vào khi build admin có VITE_LABS=1), trang khác đánh dấu
// "chỉ server dev".
import { useEffect, useMemo, useState } from 'react';
import registry from '../../../game/src/labs/registry.json';

interface LabParam {
  key: string;
  value: string;
  values?: string[];
  desc: string;
}
interface Lab {
  id: string;
  name: string;
  group: string;
  file: string;
  path: string;
  desc: string;
  params: LabParam[];
  notes?: string;
  presets?: Array<{ label: string; query: string }>;
}

const LABS = registry.labs as Lab[];
const GROUPS = registry.groups;
/**
 * Trang có trên bản deploy của game: buildPaths (bản production chỉ có game), cộng labBuildPaths khi bản admin này build với
 * VITE_LABS=1 (cặp với bản game staging build có VITE_LABS=1, xem LAB_PAGES ở apps/game/vite.config.ts). Không đặt thì coi như
 * game không có trang lab, để tab này không đưa link 404 trên production.
 */
const BUILD_PATHS = new Set<string>([
  ...registry.buildPaths,
  ...(String(import.meta.env.VITE_LABS ?? '') === '1' ? registry.labBuildPaths : [])
]);
const SERVER_KEY = 'nxt-admin-game-server';
/** Server game của bản admin này (deploy.mjs, local.mjs đặt lúc build, chạy); rỗng là không biết. */
const GAME_URL = String(import.meta.env.VITE_GAME_URL ?? '').trim().replace(/\/+$/, '');
const DEFAULT_SERVER = GAME_URL || registry.defaultServer;

/** Server dev của game (máy này hay máy trong LAN): có mọi trang lab. Còn lại coi là bản build, chỉ có BUILD_PATHS. */
function isDevServer(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(h) || h.endsWith('.localhost');
  } catch {
    return false;
  }
}

/** Lối tắt ở ô server: bản deploy (nếu biết) và server dev trên máy này. */
const SERVER_CHOICES: Array<{ label: string; url: string }> = [
  ...(GAME_URL && !isDevServer(GAME_URL) ? [{ label: `Bản deploy (${GAME_URL.replace(/^https?:\/\//, '')})`, url: GAME_URL }] : []),
  ...(GAME_URL && isDevServer(GAME_URL) && GAME_URL !== registry.defaultServer ? [{ label: `Game cục bộ (${GAME_URL.replace(/^https?:\/\//, '')})`, url: GAME_URL }] : []),
  { label: 'localhost:5190', url: 'http://localhost:5190' },
  { label: 'https localhost:5190', url: 'https://localhost:5190' }
];
const SIZE_KEY = 'nxt-admin-lab-size';

const SIZES = [
  { id: 'phone', name: '390 x 844', w: 390, h: 844 },
  { id: 'small', name: '360 x 740', w: 360, h: 740 },
  { id: 'wide', name: 'Rộng', w: 0, h: 0 }
] as const;
type SizeId = (typeof SIZES)[number]['id'];

function load(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* bỏ qua */
  }
}
function forget(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* bỏ qua */
  }
}

/** Tham số đang chọn của một lab: khóa có mặt là bật. */
type Picked = Record<string, string>;

function parseQuery(q: string): Picked {
  const out: Picked = {};
  new URLSearchParams(q).forEach((v, k) => (out[k] = v));
  return out;
}

function buildUrl(server: string, lab: Lab, picked: Picked): string {
  const qs = Object.entries(picked)
    .map(([k, v]) => (v === '' ? encodeURIComponent(k) : `${encodeURIComponent(k)}=${encodeURIComponent(v)}`))
    .join('&');
  return `${server.replace(/\/+$/, '')}${lab.path}${qs ? `?${qs}` : ''}`;
}

export function Labs() {
  const [server, setServer] = useState(() => load(SERVER_KEY, DEFAULT_SERVER));
  const [serverDraft, setServerDraft] = useState(server);
  const [q, setQ] = useState('');
  const [selId, setSelId] = useState(() => location.hash.split('/')[1] || 'game');
  const [picked, setPicked] = useState<Picked>({ skip: 'title' });
  const [size, setSize] = useState<SizeId>(() => load(SIZE_KEY, 'phone') as SizeId);
  const [frameKey, setFrameKey] = useState(0);
  const [shown, setShown] = useState('');

  const lab = LABS.find(l => l.id === selId) ?? LABS[0]!;
  const url = buildUrl(server, lab, picked);
  const devServer = isDevServer(server);
  const missing = !devServer && !BUILD_PATHS.has(lab.path);

  useEffect(() => {
    history.replaceState(null, '', `#labs/${lab.id}`);
  }, [lab.id]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return LABS;
    return LABS.filter(l =>
      [l.name, l.desc, l.path, l.id, ...l.params.map(p => `${p.key} ${p.desc}`), ...(l.presets ?? []).map(p => p.label)].join(' ').toLowerCase().includes(t)
    );
  }, [q]);

  const select = (l: Lab) => {
    setSelId(l.id);
    setPicked(l.id === 'game' ? { skip: 'title' } : {});
    setShown('');
  };

  const applyServer = (v: string) => {
    const s = v.trim().replace(/\/+$/, '') || DEFAULT_SERVER;
    setServer(s);
    setServerDraft(s);
    if (s === DEFAULT_SERVER) forget(SERVER_KEY);
    else save(SERVER_KEY, s);
  };

  const sz = SIZES.find(s => s.id === size) ?? SIZES[0];

  return (
    <div className="labs">
      <section className="card labs-bar">
        <form
          className="row"
          onSubmit={e => {
            e.preventDefault();
            applyServer(serverDraft);
          }}
        >
          <label className="field inline grow">
            <span>Server game</span>
            <input className="mono" value={serverDraft} onChange={e => setServerDraft(e.target.value)} aria-label="Địa chỉ server game" />
          </label>
          <button type="submit" className="primary" disabled={serverDraft.trim().replace(/\/+$/, '') === server}>
            Đặt
          </button>
          {SERVER_CHOICES.map(c => (
            <button type="button" key={c.url} className={c.url === server ? 'on-chip' : ''} onClick={() => applyServer(c.url)}>
              {c.label}
            </button>
          ))}
          {server !== DEFAULT_SERVER && (
            <button type="button" className="link" onClick={() => applyServer(DEFAULT_SERVER)} title={DEFAULT_SERVER}>
              Mặc định
            </button>
          )}
        </form>
        <small className="muted">
          {GAME_URL
            ? `Tự điền ${GAME_URL} theo bản admin này. `
            : 'Bản admin này không biết server game nào (build không đặt VITE_GAME_URL), mặc định server dev trên máy này. '}
          Bản deploy chỉ có {[...BUILD_PATHS].join(', ')}; mọi trang lab khác cần server dev của game (<code>pnpm --filter @nxt/game dev</code>,{' '}
          <code>dev:https</code> cho máy thật qua LAN). Trang lab mới phải thêm vào <code>apps/game/src/labs/registry.json</code>.
        </small>
      </section>

      <div className="labs-body">
        <section className="card labs-list">
          <input placeholder="Tìm trang, tham số" value={q} onChange={e => setQ(e.target.value)} aria-label="Tìm trang test" />
          {GROUPS.map(g => {
            const list = filtered.filter(l => l.group === g.id);
            if (list.length === 0) return null;
            return (
              <div key={g.id} className="labs-group">
                <h3>{g.name}</h3>
                {list.map(l => (
                  <button
                    type="button"
                    key={l.id}
                    className={`lab-item ${l.id === lab.id ? 'on' : ''} ${!devServer && !BUILD_PATHS.has(l.path) ? 'dim' : ''}`}
                    onClick={() => select(l)}
                  >
                    <b>
                      {l.name}
                      {!devServer && !BUILD_PATHS.has(l.path) && <span className="tag">chỉ server dev</span>}
                    </b>
                    <small className="muted">{l.desc}</small>
                    <small className="mono muted">{l.path}</small>
                  </button>
                ))}
              </div>
            );
          })}
          {filtered.length === 0 && <p className="muted">Không có trang nào khớp.</p>}
        </section>

        <section className="card labs-view">
          <div className="row spread">
            <div>
              <h2>{lab.name}</h2>
              <small className="muted">{lab.desc}</small>
            </div>
            <div className="row">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setShown(url);
                  setFrameKey(k => k + 1);
                }}
              >
                Xem ở đây
              </button>
              <a className="btn" href={url} target="_blank" rel="noreferrer">
                Mở tab mới
              </a>
            </div>
          </div>

          {missing && (
            <div className="notice warn" role="status">
              <span>
                {server} là bản build, không có trang {lab.path}. Chạy server dev của game rồi chọn localhost ở ô server phía trên.
              </span>
            </div>
          )}

          {lab.presets && lab.presets.length > 0 && (
            <div className="presets">
              <span className="muted small">Lối tắt</span>
              {lab.presets.map(p => (
                <button
                  type="button"
                  key={p.label}
                  className={JSON.stringify(parseQuery(p.query)) === JSON.stringify(picked) ? 'on-chip' : ''}
                  onClick={() => setPicked(parseQuery(p.query))}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {lab.params.length > 0 ? (
            <div className="table-wrap">
              <table className="table params">
                <tbody>
                  {lab.params.map(p => {
                    const on = p.key in picked;
                    const listId = `vals-${lab.id}-${p.key}`;
                    return (
                      <tr key={p.key} className={on ? 'sel' : ''}>
                        <td className="nowrap">
                          <label className="switch">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={e =>
                                setPicked(cur => {
                                  const next = { ...cur };
                                  if (e.target.checked) next[p.key] = p.value;
                                  else delete next[p.key];
                                  return next;
                                })
                              }
                            />
                            <span className="mono">{p.key}</span>
                          </label>
                        </td>
                        <td>
                          {p.values && p.values.length > 0 ? (
                            <>
                              <input
                                className="mono pval"
                                list={listId}
                                value={on ? picked[p.key] : p.value}
                                onChange={e => setPicked(cur => ({ ...cur, [p.key]: e.target.value }))}
                                aria-label={`Giá trị ${p.key}`}
                              />
                              <datalist id={listId}>
                                {p.values.map(v => (
                                  <option key={v} value={v} />
                                ))}
                              </datalist>
                            </>
                          ) : (
                            <input
                              className="mono pval"
                              value={on ? picked[p.key] : p.value}
                              onChange={e => setPicked(cur => ({ ...cur, [p.key]: e.target.value }))}
                              aria-label={`Giá trị ${p.key}`}
                            />
                          )}
                        </td>
                        <td className="muted small">{p.desc}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted small">Trang này không đọc tham số URL, mọi chỉnh trên bảng điều khiển của trang.</p>
          )}
          {lab.notes && <p className="muted small">{lab.notes}</p>}

          <div className="row url-row">
            <code className="url">{url}</code>
            <button type="button" onClick={() => void navigator.clipboard?.writeText(url)}>
              Chép
            </button>
          </div>

          <div className="row">
            <span className="muted small">Khung</span>
            <div className="seg">
              {SIZES.map(s => (
                <button
                  type="button"
                  key={s.id}
                  className={s.id === size ? 'on' : ''}
                  onClick={() => {
                    setSize(s.id);
                    save(SIZE_KEY, s.id);
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
            {shown && (
              <>
                <button type="button" onClick={() => setFrameKey(k => k + 1)}>
                  Tải lại khung
                </button>
                <button type="button" className="link" onClick={() => setShown('')}>
                  Đóng khung
                </button>
              </>
            )}
          </div>

          {shown ? (
            <div className={`frame-wrap ${sz.w ? 'device' : 'wide'}`}>
              <iframe
                key={frameKey}
                src={shown}
                title={lab.name}
                style={sz.w ? { width: sz.w, height: sz.h } : undefined}
                allow="autoplay; clipboard-write; fullscreen"
              />
            </div>
          ) : (
            <p className="muted frame-empty">Bấm Xem ở đây để mở trang trong khung. Server game chưa chạy thì khung báo không kết nối được.</p>
          )}
        </section>
      </div>
    </div>
  );
}
