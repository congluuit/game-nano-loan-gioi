// Tab Bản Mệnh của màn Tướng chi tiết: hai trang Binh Khí và Thiên Phú chung một tab để hàng tab của SSR (đã có
// Bảo Vật, Siêu Việt, Thăng UR) vẫn vừa khung 390. Chỉ SSR, UR có tab (hasBanMenh).
import { useState } from 'react';
import type { ApplyResult, Command, PlayerState } from '@nxt/core';
import { content, weaponEligible } from '@nxt/data';
import { Segmented } from '../ui';
import { heroTier } from '../../rarity';
import { WeaponPanel } from './WeaponPanel';
import { TalentPanel } from './TalentPanel';
import '../hero-extra.css';
import './weapon.css';

type Page = 'weapon' | 'talent';

/**
 * Tướng có tab Bản Mệnh: đã sở hữu và bậc có Binh Khí (SSR, UR; SSR Thăng UR tính UR). R, SR không có Binh Khí và trần cấp theo sao
 * (120, 160) không tới cấp mở Thiên Phú (200), nên không hiện tab.
 */
export function hasBanMenh(heroId: string, state: PlayerState): boolean {
  const def = content.heroes[heroId];
  const h = state.heroes[heroId];
  return !!def && !!h && weaponEligible(heroTier(def, h));
}

export function BanMenhPanel({ heroId, state, run }: {
  heroId: string; state: PlayerState; run: (cmd: Command, opts?: { quiet?: boolean }) => ApplyResult;
}) {
  const def = content.heroes[heroId]!;
  const eligible = weaponEligible(heroTier(def, state.heroes[heroId]));
  const [page, setPage] = useState<Page>(eligible ? 'weapon' : 'talent');
  return (
    <div className="space-y-2" data-testid="hd-banmenh">
      <div className="wp-seg">
        <Segmented<Page> value={page} onChange={setPage} testId={v => `wp-page-${v}`}
          options={[{ value: 'weapon', label: 'Binh Khí' }, { value: 'talent', label: 'Thiên Phú' }]} />
      </div>
      {page === 'weapon' ? <WeaponPanel heroId={heroId} state={state} run={run} /> : <TalentPanel heroId={heroId} state={state} run={run} />}
    </div>
  );
}
