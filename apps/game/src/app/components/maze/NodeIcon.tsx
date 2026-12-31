// Icon ô Mê Cung. Ảnh của art-maze ở public/ui/maze/node_<loại>.webp; chưa có ảnh (lỗi tải) thì dùng
// icon có sẵn của bộ GameIcon làm chỗ giữ tạm, chưa có cả icon đó thì GameIcon tự hiện chữ.
import { useState } from 'react';
import type { MazeNodeKind } from '@nxt/data';
import { assetUrl } from '../../../assets/url';
import { GameIcon } from '../GameIcon';
import type { GameIconId } from '../GameIcon';
import { eventArtReady } from './art';
import { nodeName } from './text';

/** Đường ảnh icon ô (art-maze đổi tên file thì sửa ở đây). */
export const nodeArt = (kind: MazeNodeKind) => `/ui/maze/node_${kind}.webp`;

const STAND_IN: Record<MazeNodeKind, GameIconId> = {
  battle: 'arena', elite: 'elite', boss: 'boss', chest: 'bag', spring: 'login', merchant: 'shop', relic: 'codex', camp: 'icon_friends',
  event: 'icon_notice'
};

/** Ảnh nào đã biết là thiếu thì không thử tải lại ở lần vẽ sau. */
const missing = new Set<string>();

export function NodeIcon({ kind, size = 40, className = '' }: { kind: MazeNodeKind; size?: number; className?: string }) {
  const src = nodeArt(kind);
  const [bad, setBad] = useState(() => missing.has(src));
  if (bad || (kind === 'event' && !eventArtReady)) return <GameIcon id={STAND_IN[kind]} size={size} label={nodeName(kind)} className={className} />;
  return (
    <img src={assetUrl(src)} alt={nodeName(kind)} width={size} height={size} draggable={false} className={`mz-node-img ${className}`}
      onError={() => { missing.add(src); setBad(true); }} />
  );
}
