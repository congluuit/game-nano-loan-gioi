// Thành phần dùng chung của trang admin: hộp xác nhận, ô chọn thưởng, khung JSON, thông báo, nạp dữ liệu.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { itemOrder, items, type ItemType, type Reward } from '@nxt/data';
import { errorText } from './api';
import { fmtNum, rewardText } from './format';
import { itemImg } from './art';

// Xác nhận thao tác ghi

export interface ConfirmOptions {
  title: string;
  /** Tóm tắt việc sắp làm, mỗi dòng một ý. */
  lines?: Array<string | ReactNode>;
  okText?: string;
  danger?: boolean;
  /** Bắt gõ đúng chữ này mới cho xác nhận (thao tác lớn như gửi thư toàn server). */
  typeToConfirm?: string;
}

type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>;

const ConfirmCtx = createContext<ConfirmFn>(async () => window.confirm('Xác nhận?'));

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmCtx);
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<ConfirmOptions | null>(null);
  const [typed, setTyped] = useState('');
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  const ask = useCallback<ConfirmFn>(o => {
    resolver.current?.(false);
    setTyped('');
    setOpen(o);
    return new Promise<boolean>(res => {
      resolver.current = res;
    });
  }, []);

  const close = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(null);
  };

  useEffect(() => {
    if (!open) return;
    if (!open.typeToConfirm) okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const blocked = !!open?.typeToConfirm && typed.trim() !== open.typeToConfirm;

  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      {open && (
        <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && close(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
            <h3 id="confirm-title">{open.title}</h3>
            {open.lines && open.lines.length > 0 && (
              <ul className="confirm-lines">
                {open.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            )}
            {open.typeToConfirm && (
              <label className="field">
                <span>
                  Gõ <b>{open.typeToConfirm}</b> để xác nhận
                </span>
                <input autoFocus value={typed} onChange={e => setTyped(e.target.value)} />
              </label>
            )}
            <div className="row end">
              <button type="button" onClick={() => close(false)}>
                Thôi
              </button>
              <button
                type="button"
                ref={okRef}
                className={open.danger ? 'danger' : 'primary'}
                disabled={blocked}
                onClick={() => close(true)}
              >
                {open.okText ?? 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmCtx.Provider>
  );
}

// Thông báo

export type NoticeState = { kind: 'ok' | 'err' | 'info'; text: string } | null;

export function Notice({ value, onClose }: { value: NoticeState; onClose?: () => void }) {
  if (!value) return null;
  return (
    <div className={`notice ${value.kind}`} role={value.kind === 'err' ? 'alert' : 'status'}>
      <span>{value.text}</span>
      {onClose && (
        <button type="button" className="link" onClick={onClose} aria-label="Đóng thông báo">
          Đóng
        </button>
      )}
    </div>
  );
}

export function errNotice(e: unknown): NoticeState {
  return { kind: 'err', text: errorText(e) };
}

// Nạp dữ liệu

export interface Loaded<T> {
  data: T | null;
  error: string;
  loading: boolean;
  reload: () => void;
  setData: (v: T) => void;
}

/** Gọi fn khi deps đổi; reload để gọi lại. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fn().then(
      v => {
        if (!alive) return;
        setData(v);
        setLoading(false);
      },
      e => {
        if (!alive) return;
        setError(errorText(e));
        setLoading(false);
      }
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick(t => t + 1), setData };
}

// Ô chọn thưởng

const TYPE_NAMES: Record<ItemType, string> = {
  currency: 'Tiền tệ',
  material: 'Vật liệu',
  ticket: 'Vé',
  chest: 'Rương',
  shard: 'Mảnh tướng',
  cosmetic: 'Trang trí'
};
const TYPE_ORDER: ItemType[] = ['currency', 'material', 'ticket', 'chest', 'shard', 'cosmetic'];

export function ItemSelect({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  return (
    <select id={id} value={value} onChange={e => onChange(e.target.value)}>
      {!items[value] && <option value={value}>{value || 'Chọn vật phẩm'}</option>}
      {TYPE_ORDER.map(t => {
        const list = itemOrder.filter(i => items[i]!.type === t);
        if (list.length === 0) return null;
        return (
          <optgroup key={t} label={TYPE_NAMES[t]}>
            {list.map(i => (
              <option key={i} value={i}>
                {items[i]!.name} ({i})
              </option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
}

/** Ảnh vật phẩm (ảnh của game), viền theo bậc hiếm; chưa có ảnh hay ảnh lỗi thì hiện chữ viết tắt như ItemIcon của game. */
export function ItemIcon({ id, qty = 1, size = 32 }: { id: string; qty?: number; size?: number }) {
  const def = items[id];
  const src = itemImg(id, qty);
  const [broken, setBroken] = useState('');
  return (
    <span className={`item-icon r${def?.rarity ?? 1}`} style={{ width: size, height: size }} title={def ? `${def.name} (${id})` : id}>
      {src && broken !== src ? (
        <img src={src} alt="" loading="lazy" onError={() => setBroken(src)} />
      ) : (
        <b style={{ fontSize: Math.max(9, Math.round(size / 3)) }}>{def?.short ?? '?'}</b>
      )}
    </span>
  );
}

/** Phần thưởng dạng chip có ảnh: ảnh, tên, số lượng. */
export function RewardChips({ value, size = 28 }: { value: Reward; size?: number }) {
  if (value.length === 0) return <span className="muted">không có</span>;
  return (
    <span className="reward-chips">
      {value.map((e, i) => (
        <span className="reward-chip" key={`${e.item}-${i}`}>
          <ItemIcon id={e.item} qty={e.qty} size={size} />
          <span>
            {items[e.item]?.name ?? e.item} <b>x{fmtNum(e.qty)}</b>
          </span>
        </span>
      ))}
    </span>
  );
}

/** Nút chọn vật phẩm: hiện ảnh và tên món đang chọn, bấm mở lưới ảnh có tìm kiếm và lọc theo loại. */
export function ItemPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const def = items[value];
  return (
    <>
      <button type="button" className="item-pick" onClick={() => setOpen(true)} title="Đổi vật phẩm">
        <ItemIcon id={value} size={30} />
        <span className="item-pick-text">
          <span>{def?.name ?? (value || 'Chọn vật phẩm')}</span>
          <small className="mono muted">{value}</small>
        </span>
      </button>
      {open && (
        <ItemGridDialog
          value={value}
          onClose={() => setOpen(false)}
          onPick={v => {
            onChange(v);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function ItemGridDialog({ value, onPick, onClose }: { value: string; onPick: (v: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [type, setType] = useState<ItemType | 'all'>(() => (items[value]?.type === 'shard' ? 'shard' : 'all'));
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return TYPE_ORDER.filter(tp => type === 'all' || tp === type).map(tp => ({
      type: tp,
      ids: itemOrder.filter(i => {
        const d = items[i]!;
        return d.type === tp && (!t || `${d.name} ${d.id} ${d.desc}`.toLowerCase().includes(t));
      })
    }));
  }, [q, type]);
  const total = list.reduce((n, g) => n + g.ids.length, 0);
  return (
    <div className="modal-back" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal item-dialog" role="dialog" aria-modal="true" aria-label="Chọn vật phẩm">
        <div className="row">
          <input
            autoFocus
            className="grow"
            placeholder="Tìm tên, id vật phẩm, tên tướng của mảnh"
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const first = list.find(g => g.ids.length)?.ids[0];
              if (first) onPick(first);
            }}
            aria-label="Tìm vật phẩm"
          />
          <button type="button" onClick={onClose}>
            Đóng
          </button>
        </div>
        <div className="seg wrap">
          <button type="button" className={type === 'all' ? 'on' : ''} onClick={() => setType('all')}>
            Tất cả
          </button>
          {TYPE_ORDER.map(t => (
            <button type="button" key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>
              {TYPE_NAMES[t]}
            </button>
          ))}
        </div>
        <div className="item-grid-scroll">
          {list.map(g =>
            g.ids.length === 0 ? null : (
              <section key={g.type}>
                {type === 'all' && <h4>{TYPE_NAMES[g.type]}</h4>}
                <div className="item-grid">
                  {g.ids.map(i => (
                    <button type="button" key={i} className={`item-tile ${i === value ? 'on' : ''}`} onClick={() => onPick(i)} title={`${items[i]!.desc} (${i})`}>
                      <ItemIcon id={i} size={48} />
                      <span>{items[i]!.name}</span>
                    </button>
                  ))}
                </div>
              </section>
            )
          )}
          {total === 0 && <p className="muted">Không có vật phẩm nào khớp.</p>}
        </div>
      </div>
    </div>
  );
}

/** Danh sách dòng thưởng; mỗi dòng một vật phẩm (chọn bằng lưới ảnh) và số lượng. */
export function RewardEditor({ value, onChange }: { value: Reward; onChange: (r: Reward) => void }) {
  const set = (i: number, patch: Partial<Reward[number]>) => onChange(value.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div className="reward-editor">
      {value.length === 0 && <p className="muted">Chưa có dòng thưởng nào.</p>}
      {value.map((e, i) => (
        <div className="row" key={i}>
          <ItemPicker value={e.item} onChange={v => set(i, { item: v })} />
          <input
            type="number"
            min={1}
            step={1}
            className="qty"
            aria-label="Số lượng"
            value={Number.isFinite(e.qty) ? e.qty : ''}
            onChange={ev => set(i, { qty: Math.floor(Number(ev.target.value)) })}
          />
          <button type="button" className="link danger-text" onClick={() => onChange(value.filter((_, j) => j !== i))}>
            Bỏ
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, { item: 'vang', qty: 1000 }])}>
        Thêm dòng thưởng
      </button>
    </div>
  );
}

/** Lỗi của phần thưởng; rỗng là hợp lệ. */
export function rewardError(r: Reward, allowEmpty = false): string {
  if (r.length === 0) return allowEmpty ? '' : 'Cần ít nhất một dòng thưởng.';
  for (const e of r) {
    if (!items[e.item]) return `Vật phẩm ${e.item} không có trong dữ liệu.`;
    if (!Number.isInteger(e.qty) || e.qty <= 0) return `Số lượng ${items[e.item]!.name} phải là số nguyên dương.`;
  }
  const ids = r.map(e => e.item);
  if (new Set(ids).size !== ids.length) return 'Có vật phẩm bị lặp, gộp lại thành một dòng.';
  return '';
}

export function RewardLine({ value }: { value: Reward }) {
  return (
    <span className="reward-line" title={rewardText(value)}>
      <RewardChips value={value} size={22} />
    </span>
  );
}

// Khác

/** Ô có nhãn. group: nhiều ô nhập bên trong (ô chọn thưởng) thì dùng div có role group thay cho label. */
export function Field({ label, hint, group, children }: { label: string; hint?: string; group?: boolean; children: ReactNode }) {
  if (group) {
    return (
      <div className="field" role="group" aria-label={label}>
        <span>{label}</span>
        {children}
        {hint && <small className="muted">{hint}</small>}
      </div>
    );
  }
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

export function JsonView({ value, maxHeight = 480 }: { value: unknown; maxHeight?: number }) {
  const text = JSON.stringify(value, null, 2);
  const [copied, setCopied] = useState(false);
  return (
    <div className="json">
      <div className="row end">
        <small className="muted">{(text.length / 1024).toFixed(1)} KB</small>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? 'Đã chép' : 'Chép JSON'}
        </button>
      </div>
      <pre style={{ maxHeight }}>{text}</pre>
    </div>
  );
}

export function Spinner({ text = 'Đang tải' }: { text?: string }) {
  return <p className="muted loading">{text}</p>;
}

export function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  if (!text) return null;
  return (
    <div className="notice err" role="alert">
      <span>{text}</span>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Thử lại
        </button>
      )}
    </div>
  );
}
