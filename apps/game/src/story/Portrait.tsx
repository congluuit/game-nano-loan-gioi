// Chân dung người nói. Thứ tự: ảnh vẽ riêng của người nói (speaker.avatar), rồi cùng nguồn với chân dung tướng ở app
// (loadHeadArt của app/components/Portrait.tsx: ảnh public/ui/avatars/<id>.webp có trong manifest, chưa có thì cắt mảnh "head"
// từ atlas rối và canh mặt theo FOCUS). Không có cả hai thì hiện chữ viết tắt trên nền màu.
import { useEffect, useState, type CSSProperties } from 'react';
import type { Speaker } from './speakers';
import { assetUrl } from '../assets/url';
import { headStyle, loadHeadArt, type HeadArt } from '../app/components/Portrait';

const avatarUrl = (id: string) => assetUrl(`/ui/avatars/${id}.webp`);

/** Tải trước chân dung để lúc đổi người nói không bị nháy. */
export function preloadPortrait(s: Speaker) {
  if (s.avatar) new Image().src = avatarUrl(s.avatar);
  else if (s.rig) void loadHeadArt(s.rig);
}

export function Portrait({ speaker, size, flip, talking }: { speaker: Speaker; size: number; flip?: boolean; talking?: boolean }) {
  const rig = speaker.avatar ? undefined : speaker.rig;
  /** undefined: đang nạp (để trống, khỏi nháy chữ); null: không có art. */
  const [art, setArt] = useState<HeadArt | null | undefined>(rig ? undefined : null);
  useEffect(() => {
    let alive = true;
    setArt(rig ? undefined : null);
    if (rig) void loadHeadArt(rig).then(a => { if (alive) setArt(a); });
    return () => { alive = false; };
  }, [rig]);

  return (
    <div
      className={`story-portrait relative shrink-0 overflow-hidden rounded-2xl border-[3px] ${talking ? 'story-talking' : ''} ${speaker.villain ? 'story-villain' : ''}`}
      style={{ width: size, height: size, '--sc': speaker.color } as CSSProperties}
      data-testid="story-portrait"
    >
      {speaker.avatar ? (
        <img src={avatarUrl(speaker.avatar)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover"
          style={flip ? { transform: 'scaleX(-1)' } : undefined} />
      ) : art && rig ? (
        <div className="portrait-img" style={headStyle(art, rig, !!flip)} data-art={art.avatar ? 'avatar' : 'atlas'} />
      ) : art === undefined ? null : (
        <div className={`flex h-full w-full items-center justify-center font-black ${speaker.robot ? 'font-mono' : ''}`}
          style={{ fontSize: size * (speaker.initials.length > 2 ? 0.26 : 0.34) }}>
          {speaker.initials}
        </div>
      )}
    </div>
  );
}
