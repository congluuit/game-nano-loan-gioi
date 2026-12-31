// Ảnh thẻ dọc 3:4 của một skin: public/ui/skins/<skinId>.webp khi id có trong ui/skins/manifest.json (
// thêm khóa khi xuất ảnh), chưa có thì ảnh thẻ nhỏ của skin (ui/card-thumbs/<skinId>), rồi ảnh thẻ nhỏ của tướng gốc, cuối cùng là
// chân dung (Portrait). skinId null là Hình gốc của tướng. Đọc manifest trước để thiếu ảnh không sinh 404 trong console.
import { useEffect, useState } from 'react';
import { skinDef } from '@nxt/data';
import { skinCardUrl } from '../../../skins/art';
import { assetUrl } from '../../../assets/url';
import { Portrait } from '../Portrait';

const lists = new Map<string, Promise<Set<string>>>();
const known = new Map<string, Set<string>>();

function idSet(path: string): Promise<Set<string>> {
  let p = lists.get(path);
  if (!p) {
    p = fetch(assetUrl(path))
      .then(r => (r.ok ? r.json() : []))
      .then((ids: unknown) => new Set(Array.isArray(ids) ? (ids as string[]) : []))
      .catch(() => new Set<string>())
      .then(s => { known.set(path, s); return s; });
    lists.set(path, p);
  }
  return p;
}

const SKINS = '/ui/skins/manifest.json';
const THUMBS = '/ui/card-thumbs/manifest.json';

/** Đường ảnh thẻ cho skin (hay Hình gốc), null khi không có ảnh nào (dùng Portrait), undefined khi còn đọc manifest. */
function pick(heroId: string, skinId: string | null, cards: Set<string> | undefined, thumbs: Set<string> | undefined): string | null | undefined {
  if (!cards || !thumbs) return undefined;
  if (skinId && cards.has(skinId)) return skinCardUrl(skinId);
  if (skinId && thumbs.has(skinId)) return assetUrl(`/ui/card-thumbs/${skinId}.webp`);
  return thumbs.has(heroId) ? assetUrl(`/ui/card-thumbs/${heroId}.webp`) : null;
}

export function useSkinCardUrl(heroId: string, skinId: string | null): string | null | undefined {
  const read = () => pick(heroId, skinId, known.get(SKINS), known.get(THUMBS));
  const [url, setUrl] = useState(read);
  useEffect(() => {
    let live = true;
    setUrl(read());
    void Promise.all([idSet(SKINS), idSet(THUMBS)]).then(() => { if (live) setUrl(read()); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [heroId, skinId]);
  return url;
}

/** true khi skin đã có ảnh thẻ riêng (để biết ảnh đang hiện là của skin hay mượn tướng gốc). */
export function useSkinHasCard(skinId: string | null): boolean {
  const [has, setHas] = useState(() => !!skinId && !!known.get(SKINS)?.has(skinId));
  useEffect(() => {
    let live = true;
    if (!skinId) { setHas(false); return; }
    void idSet(SKINS).then(s => { if (live) setHas(s.has(skinId)); });
    return () => { live = false; };
  }, [skinId]);
  return has;
}

/**
 * Ảnh thẻ 3:4 phủ kín khung cha (cha đặt cỡ). Skin chưa có ảnh riêng mà đang mượn ảnh tướng gốc thì gắn data-fallback để CSS
 * phủ một lớp màu tint của skin cho khác ô Hình gốc.
 */
export function SkinCardImg({ heroId, skinId, className = '' }: { heroId: string; skinId: string | null; className?: string }) {
  const url = useSkinCardUrl(heroId, skinId);
  const own = useSkinHasCard(skinId);
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);
  const def = skinId ? skinDef(skinId) : undefined;
  return (
    <span className={`sk-card-img ${className}`} data-fallback={skinId && !own ? '1' : undefined}
      style={def ? ({ '--sk-tint': def.tint } as React.CSSProperties) : undefined}>
      {url && !broken
        ? <img src={url} alt="" draggable={false} decoding="async" loading="lazy" onError={() => setBroken(true)} />
        : url !== undefined && <Portrait heroId={heroId} skin={skinId ?? undefined} className="sk-card-portrait" />}
    </span>
  );
}
