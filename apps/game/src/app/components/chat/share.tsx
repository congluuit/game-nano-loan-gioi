// Chia sẻ vào Chat: giữ "đính kèm chờ gửi" ngoài store (module nhỏ, sống trong tab), mở màn Chat; màn Chat
// lấy đính kèm khi mở và đặt sẵn vào ô soạn. Nút ShareToChat đặt ở màn Tướng chi tiết (thẻ tướng), Đội hình (đội), ShareSheet (clip).
// Chưa mở chat thế giới (ải 30) thì nút ẩn.
// data-testid: share-chat-<kind>.
import type { ChatAttach } from '@nxt/core';
import { content } from '@nxt/data';
import { activeFormations, teamPower } from '@nxt/sim';
import type { UnitInput } from '@nxt/sim';
import { useGame } from '../../store';
import { chatUnlocked } from '../../../net/chat';
import { StoneButton } from '../GameButtons';
import { IconKnob } from '../IconKnob';
import { ct } from './common';
import '../../screens/chat.css';

let pending: ChatAttach | null = null;

/** Đặt đính kèm chờ gửi (thay cái cũ). */
export function setPendingAttach(a: ChatAttach | null): void {
  pending = a;
}

/** Lấy và xóa đính kèm chờ gửi. */
export function takePendingAttach(): ChatAttach | null {
  const a = pending;
  pending = null;
  return a;
}

/** Đặt đính kèm rồi mở màn Chat. */
export function shareToChat(a: ChatAttach): void {
  setPendingAttach(a);
  useGame.getState().go('chat');
}

/** Đính kèm đội từ đầu vào sim (đội đã tính cấp, sao): ô, cấp, sao, trận pháp đang sáng, lực chiến. */
export function teamAttach(units: readonly UnitInput[]): Extract<ChatAttach, { kind: 'team' }> {
  const forms = activeFormations(units.map(u => u.cell), content.formations);
  return {
    kind: 'team',
    units: units.slice(0, 5).map(u => ({ heroId: u.heroId, cell: u.cell, star: u.star ?? 1, level: u.level ?? 1 })),
    ...(forms[0] ? { formation: forms[0].id } : {}),
    power: Math.round(teamPower([...units], content))
  };
}

/** Nút nhỏ "Khoe" mở màn Chat với đính kèm sẵn. make dựng đính kèm lúc bấm (null là không có gì để gửi). */
export function ShareToChat({ kind, make, className = '' }: { kind: 'hero' | 'team' | 'clip'; make: () => ChatAttach | null; className?: string }) {
  const open = useGame(s => chatUnlocked(s.state));
  if (!open) return null;
  return (
    // Khoe tướng, khoe đội ở thanh đầu màn là núm icon chia sẻ (chữ ở aria-label); Gửi clip vào Chat trong tấm Chia sẻ giữ chữ.
    kind === 'clip'
      ? <StoneButton size="sm" className={`ch-share-btn ${className}`} data-testid={`share-chat-${kind}`}
          onClick={() => { const a = make(); if (a) shareToChat(a); }}>{ct(`share.${kind}`)}</StoneButton>
      : <IconKnob icon="/ui/buttons/chia_se.webp" label={ct(`share.${kind}`)} size="sm" className={`ch-share-btn ${className}`} data-testid={`share-chat-${kind}`}
          onClick={() => { const a = make(); if (a) shareToChat(a); }} />
  );
}
