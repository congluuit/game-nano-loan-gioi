// Ảnh cờ hiệu theo id trong profile.json; chưa có ảnh vẽ thì hiện lá cờ trơn theo màu, ảnh lỗi thì bỏ trống.
import { useState } from 'react';
import { flagById } from '@nxt/data';
import { assetUrl } from '../../assets/url';
import { DUEL_ART_READY } from './duel/art';
import { MEME_ART_READY } from './memeArt';

const CLOTH: Record<string, string> = { tra_sua: '#5f8f88', ca_kho: '#5d7186', choi_cun: '#8f5247', tan_ca: '#46664f', banh_chung: '#7f8450', meo_luoi: '#8c857a', mai_xuan: '#b0935a', sen_ha: '#a8707a', cuc_thu: '#a5683f', truc_dong: '#54755f' };
/** Cờ mùa của Giải Cân Não có đợt ảnh riêng. */
const DUEL_FLAGS = new Set(['mai_xuan', 'sen_ha', 'cuc_thu', 'truc_dong']);

export function FlagImg({ id, size = 32, className = '' }: { id: string; size?: number; className?: string }) {
  const [bad, setBad] = useState('');
  const flag = flagById(id);
  if (!flag || bad === id) return null;
  if (!(DUEL_FLAGS.has(id) ? DUEL_ART_READY : MEME_ART_READY)) {
    return (
      <svg viewBox="0 0 32 32" width={size} height={size} role="img" aria-label={flag.name} className={className} style={{ flex: 'none' }}>
        <path d="M7 4h20l-5 7 5 7H7z" fill={CLOTH[id] ?? '#5f8f88'} stroke="#14201d" strokeWidth="2" strokeLinejoin="round" />
        <path d="M6 2v28" stroke="#14201d" strokeWidth="4" strokeLinecap="round" />
        <path d="M6 3v26" stroke="#a98d62" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return <img src={assetUrl(`/ui/flags/${id}.webp`)} alt={flag.name} title={flag.name} width={size} height={size} draggable={false} decoding="async"
    className={className} style={{ flex: 'none', width: size, height: size, objectFit: 'contain' }} onError={() => setBad(id)} />;
}
