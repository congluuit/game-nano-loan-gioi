// Quái, boss mượn rig của tướng có sẵn art (boss chương 2 Yêu Quái Giật Lag mặc nhầm da Ngộ Không).
// Dùng chung cho rối trong trận (rigs.ts) và chân dung (Portrait.tsx). Quái có rig riêng thì bỏ khỏi bảng này.
export const RIG_ALIAS: Readonly<Record<string, string>> = {
  yeu_quai_giat_lag: 'ton_ngo_khong'
};

/** Id rig để nạp art cho một tướng hoặc quái. */
export const rigIdOf = (heroId: string): string => RIG_ALIAS[heroId] ?? heroId;
