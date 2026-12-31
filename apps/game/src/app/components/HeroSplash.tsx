// Tranh ngầu của tướng cho màn Tướng chi tiết: ảnh public/ui/splash/<heroId>.webp (dọc 3:4, quy trình)
// khi heroId có trong public/ui/splash/manifest.json. Chưa có tranh thì hiện chân dung chibi cắt từ atlas rối (Portrait).
// Đọc manifest trước để tướng chưa có tranh không sinh 404 trong console.
// Tranh vẽ qua LivingArt (thở và gió nhẹ ở mép, tắt theo giảm chuyển động và chất lượng thấp).
// Prop idle bật tướng đứng idle (art idle riêng, LivingSplash) trước phông Sơn Thủy chung nhuộm màu
// phe, khi tướng có trong ui/splash/idle/idle.json; không có thì về tranh phẳng như cũ.
// Prop skin (id skin đang mặc hay đang xem thử) đổi tranh sang ui/splash/<skinId>.webp, tướng đứng idle sang
// ui/splash/idle/<skinId>; skin chưa có tranh nào thì dùng tranh gốc của tướng (useSplashKey). Màu phe vẫn theo heroId.
import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { content, skinDef } from '@nxt/data';
import { Portrait } from './Portrait';
import { LivingArt } from './LivingArt';
import { LivingSplash, useHasIdle } from './LivingSplash';
import './hero-splash.css';
import { assetUrl } from '../../assets/url';

let manifest: Promise<Set<string>> | null = null;
let known: Set<string> | null = null;

function loadManifest() {
  manifest ??= fetch(assetUrl('/ui/splash/manifest.json'))
    .then(r => (r.ok ? r.json() : []))
    .then((ids: string[]) => (known = new Set(ids)))
    .catch(() => (known = new Set<string>()));
  return manifest;
}

/** Màu phe bản trầm của giao diện (token --color-<phe>), không dùng màu neon của factions.json. */
const fcVar = (heroId: string) => {
  const f = content.heroes[heroId]?.faction;
  return f ? `var(--color-${f})` : 'var(--color-man)';
};

/** Tập heroId có tranh ngầu (đọc manifest một lần). */
export const loadSplashIds = () => loadManifest();

export const splashUrl = (heroId: string) => assetUrl(`/ui/splash/${heroId}.webp`);

/** true khi tướng có tranh ngầu, false khi chưa có, undefined khi manifest chưa tải xong. */
export function useHasSplash(heroId: string) {
  const [has, setHas] = useState<boolean | undefined>(() => known?.has(heroId));
  useEffect(() => {
    let alive = true;
    void loadManifest().then(k => { if (alive) setHas(k.has(heroId)); });
    return () => { alive = false; };
  }, [heroId]);
  return has;
}

/**
 * Khóa art tranh cho tướng đang mặc skin: id skin khi skin có tranh phẳng hay ảnh idle, không thì heroId. undefined khi còn chờ
 * manifest (chưa vẽ để không chớp tranh gốc rồi đổi).
 */
export function useSplashKey(heroId: string, skin?: string | null): string | undefined {
  const own = skin && skinDef(skin)?.heroId === heroId ? skin : undefined;
  const flat = useHasSplash(own ?? heroId);
  const idle = useHasIdle(own ?? heroId);
  if (!own) return heroId;
  if (flat === true || idle === true) return own;
  if (flat === undefined || idle === undefined) return undefined;
  return heroId;
}

/**
 * Khung tranh ngầu, rộng theo cha, cao theo CSS (.hero-splash). Tranh phủ kín khung, giữ mặt ở phần trên.
 * locked: tướng chưa có (mờ xám). awakened: viền hồng thức tỉnh. children: lớp chữ đè lên tranh.
 * media: thay tranh bằng thứ khác cùng khung (màn Tướng chi tiết đổi sang con rối idle như trong trận).
 * living: biên độ tranh thở (LivingArt), 0 là đứng yên; tướng chưa có (locked) luôn đứng yên.
 * idle: dùng tướng đứng idle toàn thân trước phông chung khi có art idle (màn Tướng chi tiết).
 */
export function HeroSplash({ heroId, skin, locked = false, awakened = false, living = 0.8, idle = false, className = '', style, media, children }: {
  heroId: string; skin?: string | null; locked?: boolean; awakened?: boolean; living?: number; idle?: boolean; className?: string; style?: CSSProperties; media?: ReactNode; children?: ReactNode;
}) {
  const key0 = useSplashKey(heroId, skin);
  const key = key0 ?? heroId;
  const has = useHasSplash(key);
  const hasIdle = useHasIdle(key);
  // Ghi khóa ảnh đã tải (không dùng cờ rồi đặt lại trong effect): ảnh có sẵn trong cache báo tải xong trước effect thì cờ bị đặt
  // lại thành chưa tải và tranh mờ mãi (gặp ở màn mở skin dựng sau màn Tướng cùng tranh).
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loaded = loadedKey === key;
  const setLoaded = (v: boolean) => setLoadedKey(v ? key : null);
  const useIdle = idle && hasIdle === true;
  // Đang chờ manifest idle (hay manifest của skin) thì chưa vẽ gì, tránh tranh phẳng chớp lên rồi đổi.
  const waiting = key0 === undefined || (idle && hasIdle === undefined);
  return (
    <div className={`hero-splash ${locked ? 'is-locked' : ''} ${awakened ? 'is-awakened' : ''} ${useIdle && !media ? 'is-idle' : ''} ${className}`}
      style={{ '--fc': fcVar(heroId), ...style } as CSSProperties} data-testid="hero-splash"
      data-splash={media ? 'media' : useIdle ? 'idle' : has ? 'art' : 'portrait'} data-art={key !== heroId ? key : undefined}>
      {media ?? (waiting ? null : useIdle
        ? <>
            <img className="hero-splash-backdrop" src={assetUrl('/ui/ux2/phongthan/stage.webp')} alt="" draggable={false} decoding="async" />
            <LivingSplash key={key} className={`hero-splash-idle ${loaded ? 'is-loaded' : ''}`} hero={key} intensity={living}
              still={locked || living <= 0 ? true : undefined} onLoad={() => setLoaded(true)} />
          </>
        : has
          ? <LivingArt key={key} className={`hero-splash-img ${loaded ? 'is-loaded' : ''}`} src={splashUrl(key)} intensity={living}
              still={locked || living <= 0 ? true : undefined} onLoad={() => setLoaded(true)} />
          : has === false && <Portrait heroId={heroId} skin={skin ?? undefined} className="hero-splash-portrait" />)}
      <div className="hero-splash-shade" />
      {children}
    </div>
  );
}
