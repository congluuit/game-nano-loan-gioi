// Nền và bục của lượt ba đội, do art/multi_team/build.py xuất ra public/ui/multi. READY false thì vẽ bằng CSS.
import type { CSSProperties } from 'react';
import { assetUrl } from '../../../assets/url';

export const MULTI_ART_READY = true;

const image = (name: string): CSSProperties | undefined =>
  (MULTI_ART_READY ? { '--mt-art': `url("${assetUrl(`/ui/multi/${name}.webp`)}")` } as CSSProperties : undefined);
export const multiBg = image('bg');
export const podiumArt = image('podium');
