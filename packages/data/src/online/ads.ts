// Quảng cáo thưởng. Số lượt mỗi placement theo ngày vẫn do core giữ (idle.ad.perDay).
import data from './ads.json';

export interface OnlineAdsData {
  tokenSeconds: number;
  sessionSeconds: number;
  webPerDay: number;
  minGapSeconds: number;
  webMinWatchSeconds: number;
  sessionsPerDay: number;
  tokenWaitMs: number;
  tokenPollMs: number;
}

export const onlineAds = data as unknown as OnlineAdsData;
