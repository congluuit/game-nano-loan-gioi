// Huy hiệu vai trò (bộ icon role_* của GameIcon, sheet vẽ lại): ô tròn mực viền kim nhũ mờ để icon đọc được trên tranh.
// Dùng ở HeroCard (prop role), màn Xếp trận (ô sân, chi tiết nhanh), màn Tướng (bộ lọc vai), màn chi tiết tướng (nhãn vai).
// size là px; bỏ trống thì cỡ theo CSS của chỗ dùng (ví dụ cqw trong thẻ).
import type { CSSProperties } from 'react';
import { ROLE_NAMES } from '@nxt/data';
import { GameIcon } from './GameIcon';
import type { GameIconId } from './GameIcon';
import './role-badge.css';

export function RoleBadge({ role, size, className = '', style, plain = false }: {
  role: string; size?: number; className?: string; style?: CSSProperties;
  /** Chỉ icon, không ô tròn (đứng cạnh chữ trong nhãn, chip). */
  plain?: boolean;
}) {
  const name = ROLE_NAMES[role] ?? role;
  return (
    <span className={`role-badge ${plain ? 'is-plain' : ''} ${className}`} title={name}
      style={size ? { width: size + (plain ? 0 : 4), height: size + (plain ? 0 : 4), ...style } : style}>
      <GameIcon id={`role_${role}` as GameIconId} size={size ?? 64} label={name.slice(0, 1)} />
    </span>
  );
}
