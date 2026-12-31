// Phần dùng chung của màn Bang: huy hiệu, sticker, tên chức vụ, giờ online, đếm theo ngày, chạy lệnh bang.
// Chữ lấy từ @nxt/data guild_text (ịch bản), khóa thiếu thì dùng chữ tạm ở đây.
import { useState } from 'react';
import { dayKey, defaultContent } from '@nxt/core';
import type { Command, GuildRole } from '@nxt/core';
import { guildText, memeStickerName, stickerById } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { gameNow, useGame } from '../../store';
import { mockDaily, mockGuild, mockGuildCmd } from '../../../net/guild';
import { assetUrl } from '../../../assets/url';
import { DUEL_ART_READY } from '../duel/art';
import { MEME_ART_READY } from '../memeArt';
import { Portrait } from '../Portrait';
import '../memeArt.css';

const ROLE_FALLBACK: Record<GuildRole, string> = { leader: 'Bang chủ', officer: 'Phó bang', member: 'Thành viên' };

export function roleName(r: GuildRole | ''): string {
  if (!r) return '';
  const v = guildText.ui?.[`role_${r === 'officer' ? 'deputy' : r}`];
  return typeof v === 'string' && v ? v : ROLE_FALLBACK[r];
}

const BADGE_FALLBACK: Record<string, string> = {
  but_long: 'Bút Lông', quat_mo: 'Quạt Mo', chuong_dong: 'Chuông Đồng', den_long: 'Đèn Lồng', trong_dong: 'Trống Đồng', thuyen_rong: 'Thuyền Rồng'
};

export function badgeName(id: string): string {
  return guildText.badges?.[id] || BADGE_FALLBACK[id] || id;
}

const STICKER_FALLBACK: Record<string, string> = {
  cuoi_lan: 'Cười lăn', khoc_thet: 'Khóc thét', quat_mo: 'Quạt mo', het_to: 'Hết tơ', chot_don: 'Chốt đơn', cam_on: 'Cảm ơn',
  xin_manh: 'Xin mảnh', danh_boss: 'Đánh boss', ngu_gat: 'Ngủ gật', an_mung: 'Ăn mừng', hoi_cham: 'Hỏi chấm', bai_lay: 'Bái lạy'
};

export function stickerName(id: string): string {
  if (stickerById(id)) return memeStickerName(id);
  return guildText.stickers?.[id] || STICKER_FALLBACK[id] || id;
}

/** Chữ cố định của màn (guild_text ui), thiếu thì chữ tạm. */
export function ui(key: string, fallback: string): string {
  const v = guildText.ui?.[key];
  return typeof v === 'string' && v ? v : fallback;
}

/** Huy hiệu bang: ảnh art, chưa có ảnh thì đá tròn khắc chữ đầu của tên huy hiệu. */
export function GuildBadge({ id, size = 48, className = '' }: { id: string; size?: number; className?: string }) {
  const [bad, setBad] = useState(false);
  if (bad) {
    return (
      <span className={`gd-badge-fb font-brush ${className}`} style={{ width: size, height: size, fontSize: size * 0.42 }} aria-label={badgeName(id)}>
        {badgeName(id).slice(0, 1)}
      </span>
    );
  }
  return (
    <img className={`gd-badge ${className}`} src={assetUrl(`/ui/guild/badges/${id}.webp`)} alt={badgeName(id)} width={size} height={size}
      draggable={false} decoding="async" onError={() => setBad(true)} />
  );
}

const DUEL_STICKERS = new Set(['de_nghi', 'dau_dau', 'chin_thang', 'doi_hang']);

/** Sticker meme: ảnh art, chưa có thì ô giấy ghi tên sticker. */
export function Sticker({ id, size = 96 }: { id: string; size?: number }) {
  const [bad, setBad] = useState(false);
  const meme = stickerById(id);
  if (meme && !(DUEL_STICKERS.has(id) ? DUEL_ART_READY : MEME_ART_READY)) {
    return (
      <span className="meme-stk" style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.13)) }}>
        <Portrait heroId={meme.heroId} className="meme-stk-face" />
        <b>{stickerName(id)}</b>
      </span>
    );
  }
  if (bad) return <span className="gd-sticker-fb" style={{ width: size, height: size }}>{stickerName(id)}</span>;
  return (
    <img className="gd-sticker" src={assetUrl(meme ? `/ui/stickers/${id}.webp` : `/ui/guild/stickers/${id}.webp`)} alt={stickerName(id)} width={size} height={size}
      draggable={false} decoding="async" onError={() => setBad(true)} />
  );
}

/** "Vừa online", "12 phút trước", "3 giờ trước", "2 ngày trước". */
export function ago(at: number, now = gameNow()): string {
  const m = Math.floor(Math.max(0, now - at) / 60000);
  if (m < 10) return 'Vừa online';
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.floor(h / 24)} ngày trước`;
}

/** Giờ:phút của mốc at. */
export function clock(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export interface GuildDaily { contributed: string[]; requested: boolean; donated: number; bossFights: number }

/** Đếm theo ngày game của người chơi (state.guild; khác ngày thì như 0). Dữ liệu giả thì đọc bộ đếm giả. */
export function useGuildDaily(): GuildDaily {
  const g = useGame(s => s.state.guild);
  if (mockGuild()) return { ...mockDaily, contributed: [...mockDaily.contributed] };
  const today = dayKey(gameNow(), defaultContent().economy.daily);
  if (!g || g.day !== today) return { contributed: [], requested: false, donated: 0, bossFights: 0 };
  return { contributed: g.contributed, requested: g.requested, donated: g.donated, bossFights: g.bossFights };
}

export type GuildCmdResult = { ok: true; reward: Reward } | { ok: false; error: string };

/** Lỗi của core có dạng "<lệnh>: <lý do>", người chơi chỉ cần lý do. */
export const reason = (err: string) => err.replace(/^[a-z_]+:\s*/, '');

/** Chạy lệnh bang (đóng góp, xin, cho mảnh) qua dispatchAsync; dữ liệu giả thì chạy trên bang giả. Thành công thì hiện thưởng. */
export async function runGuildCmd(cmd: Extract<Command, { kind: 'guild_contribute' | 'guild_request' | 'guild_donate' }>): Promise<GuildCmdResult> {
  const { dispatchAsync, showReward } = useGame.getState();
  let out: GuildCmdResult;
  if (mockGuild()) {
    const r = mockGuildCmd(cmd);
    out = r.ok ? { ok: true, reward: r.reward as Reward } : r;
  } else {
    const r = await dispatchAsync(cmd);
    out = r.ok ? { ok: true, reward: r.result.reward } : { ok: false, error: reason(r.error) };
  }
  if (out.ok && out.reward.length) showReward(out.reward);
  return out;
}
