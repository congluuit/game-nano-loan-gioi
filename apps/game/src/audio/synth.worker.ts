// Worker sinh âm: nhận từng lô tên âm, trả từng âm ngay khi xong (chuyển quyền bộ nhớ, không sao chép), hết lô thì báo done.
// Chạy ngoài luồng chính nên lúc nạp không làm giật khung hình. Các lô xử lý lần lượt theo thứ tự gửi (engine gửi lô âm cần
// ngay trước, nhóm hiếm sau).
// Có cache (cache.ts): âm đã có trong IndexedDB đúng khóa thì đọc ra, đổi Int16 về Float32; âm chưa có thì sinh rồi lưu.
import { generate } from './gen';
import { RECIPES } from './recipes';
import { SR } from './dsp';
import { audioCacheKey, fromInt16, openPcmCache, toInt16 } from './cache';
import type { PcmCache, PcmRecord } from './cache';
import type { GenResult } from './gen';
import type { SoundId } from './sounds';

const port = self as unknown as Worker;

export interface SynthBatch { ids: SoundId[]; batch: number; cache: boolean }

/** Dấu vân tay công thức: số biến thể và mã nguồn hàm make của từng âm. Bản build đã có hash file worker, đây là lớp thêm. */
function recipesPrint(): string {
  return (Object.keys(RECIPES) as SoundId[]).map(id => `${id}:${RECIPES[id].variants ?? 1}:${String(RECIPES[id].make)}`).join('\n');
}

let cacheP: Promise<PcmCache | null> | null = null;
const getCache = () => (cacheP ??= openPcmCache(audioCacheKey({ build: self.location?.pathname ?? '', recipes: recipesPrint(), sr: SR })).catch(() => null));

async function run(job: SynthBatch) {
  const cache = job.cache ? await getCache() : null;
  const hits = cache ? await cache.getMany(job.ids) : new Map<string, PcmRecord>();
  const store: Array<[string, PcmRecord]> = [];
  for (const id of job.ids) {
    let r: GenResult;
    const rec = hits.get(id);
    if (rec) {
      r = { id, sr: rec.sr, data: rec.pcm.map((p, i) => fromInt16(p, rec.scale[i] ?? 1)), ms: 0 };
    } else {
      r = generate(id);
      // Nén trước khi chuyển quyền bộ nhớ cho luồng chính (sau postMessage mảng gốc rỗng).
      if (cache) {
        const enc = r.data.map(toInt16);
        store.push([id, { sr: r.sr, scale: enc.map(e => e.scale), pcm: enc.map(e => e.pcm) }]);
      }
    }
    port.postMessage(r, r.data.map(a => a.buffer));
  }
  if (cache && store.length) await cache.putMany(store);
  port.postMessage({ done: true, batch: job.batch });
}

let chain: Promise<void> = Promise.resolve();
port.onmessage = (e: MessageEvent<SynthBatch>) => {
  const job = e.data;
  chain = chain.then(() => run(job)).catch(() => { port.postMessage({ done: true, batch: job.batch }); });
};
