// Chế độ Beta test. Hợp đồng ở @nxt/core net-beta.ts.
import data from './beta.json';

export interface OnlineBetaData {
  startGems: number;
  maxGrantGems: number;
  maxGrantPlayers: number;
}

export const onlineBeta = data as unknown as OnlineBetaData;
