// Núm icon: Núm Tròn (đồng xu đá của bộ nút) mang một icon vẽ, không chữ, cho việc đã rõ nghĩa qua hình:
// Tặng Tim (tim), Tặng hết (nhiều tim), Khoe lên chat (chia sẻ). Chữ của việc nằm ở aria-label và title.
import type { ButtonHTMLAttributes } from 'react';
import { Gb } from './GameButtons';
import type { UiSfx } from './kit';
import { assetUrl } from '../../assets/url';
import './icon-knob.css';

export function IconKnob({ icon, label, size = 'md', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: string; label: string; size?: 'sm' | 'md' | 'lg'; sfx?: UiSfx; dot?: boolean;
}) {
  return (
    <Gb cls={`gb-num gb-iknob is-${size}`} aria-label={label} title={label} className={className} {...p}>
      <img src={assetUrl(icon)} alt="" draggable={false} />
    </Gb>
  );
}
