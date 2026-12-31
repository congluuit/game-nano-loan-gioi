// Cache PCM đã sinh: lần mở app sau đọc lại từ IndexedDB thay vì sinh lại cả bộ âm (cỡ
// 127 âm, 18,5 MB float32, 4 đến 5,5 giây trên máy dev). Chạy trong worker sinh âm (synth.worker.ts), luồng chính không đụng tới.
//   - Khóa cache băm từ phiên bản định dạng, tên file worker (bản build có hash theo nội dung recipes, dsp, gen), mã nguồn các
//     công thức và tần số mẫu. Khóa đổi thì xóa sạch kho rồi sinh lại.
//   - Lưu Int16 kèm hệ số scale (đỉnh của âm, tối thiểu 1) nên nhỏ một nửa và âm có đỉnh vượt 1 không bị cắt.
//   - Mọi lần đụng kho đều bọc try/catch và có hạn giờ: chế độ riêng tư, hết quota, Safari treo lúc mở DB thì coi như không có
//     cache, sinh như cũ.
// Cách làm giống đa số chỗ khác (lưu từng kênh của getChannelData rồi dựng lại AudioBuffer khi nạp), thêm bước nén Int16.

/** Đổi khi đổi cách lưu (cấu trúc bản ghi, cách nén). */
export const AUDIO_CACHE_FORMAT = 1;
const DB_NAME = 'nxt-audio-cache';
const STORE = 'pcm';
const KEY_REC = '__key';
const OPEN_TIMEOUT_MS = 1500;

/** FNV-1a 32 bit, ra 8 chữ hex. Đủ để phân biệt bản, không dùng cho bảo mật. */
export function hash32(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface CacheKeyParts {
  /** Đường dẫn file worker (bản build có hash nội dung). */
  build: string;
  /** Mã nguồn hoặc dấu vân tay các công thức âm. */
  recipes: string;
  sr: number;
  format?: number;
}

/** Khóa của bộ âm: đổi bất kỳ phần nào thì khóa đổi. Băm hai lần với hai đầu khác nhau cho khó trùng. */
export function audioCacheKey(p: CacheKeyParts): string {
  const s = `${p.format ?? AUDIO_CACHE_FORMAT}|${p.build}|${p.sr}|${p.recipes}`;
  return `v${p.format ?? AUDIO_CACHE_FORMAT}-${hash32(s)}${hash32(`nxt|${s}|${s.length}`)}`;
}

/** Float32 sang Int16 kèm scale (đỉnh tuyệt đối, tối thiểu 1). */
export function toInt16(a: Float32Array): { pcm: Int16Array; scale: number } {
  let peak = 0;
  for (let i = 0; i < a.length; i++) { const x = Math.abs(a[i]!); if (x > peak) peak = x; }
  const scale = Number.isFinite(peak) && peak > 1 ? peak : 1;
  const k = 32767 / scale;
  const pcm = new Int16Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const v = Math.round(a[i]! * k);
    pcm[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v;
  }
  return { pcm, scale };
}

/** Int16 kèm scale về Float32. */
export function fromInt16(pcm: Int16Array, scale: number): Float32Array {
  const out = new Float32Array(pcm.length);
  const k = scale / 32767;
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i]! * k;
  return out;
}

/** Bản ghi một âm (mọi biến thể). */
export interface PcmRecord { sr: number; scale: number[]; pcm: Int16Array[] }

export interface PcmCache {
  getMany(ids: readonly string[]): Promise<Map<string, PcmRecord>>;
  putMany(recs: Array<[string, PcmRecord]>): Promise<void>;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((ok, fail) => { tx.oncomplete = () => ok(); tx.onerror = () => fail(tx.error); tx.onabort = () => fail(tx.error); });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>(ok => setTimeout(() => ok(null), ms))]);
}

/**
 * Mở kho theo khóa. Khóa khác khóa đang lưu thì xóa sạch kho (bộ âm cũ). Không có IndexedDB, bị chặn, lỗi hay quá giờ thì trả
 * null, nơi gọi sinh âm như không có cache.
 */
export async function openPcmCache(key: string): Promise<PcmCache | null> {
  try {
    const idb = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
    if (!idb) return null;
    const open = idb.open(DB_NAME, 1);
    open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE); };
    const db = await withTimeout(req(open), OPEN_TIMEOUT_MS);
    if (!db) return null;
    const tx0 = db.transaction(STORE, 'readwrite');
    const st0 = tx0.objectStore(STORE);
    const cur = await req(st0.get(KEY_REC));
    if (cur !== key) { st0.clear(); st0.put(key, KEY_REC); }
    await done(tx0);
    return {
      async getMany(ids) {
        const out = new Map<string, PcmRecord>();
        try {
          const st = db.transaction(STORE, 'readonly').objectStore(STORE);
          const recs = await Promise.all(ids.map(id => req(st.get(id) as IDBRequest<PcmRecord | undefined>)));
          ids.forEach((id, i) => { const r = recs[i]; if (r && Array.isArray(r.pcm) && r.pcm.length === r.scale?.length) out.set(id, r); });
        } catch { /* đọc hỏng thì sinh lại */ }
        return out;
      },
      async putMany(recs) {
        if (recs.length === 0) return;
        try {
          const tx = db.transaction(STORE, 'readwrite');
          const st = tx.objectStore(STORE);
          for (const [id, r] of recs) st.put(r, id);
          await done(tx);
        } catch { /* hết quota, bị chặn: lần sau sinh lại */ }
      }
    };
  } catch {
    return null;
  }
}
