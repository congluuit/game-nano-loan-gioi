// Chạy trận Giải Đỉnh Cao trên server. Luật ván, bên đứng, seed tất định (tuần, id trận, ván, salt
// bí mật của tuần), kết quả ván là hàm của @nxt/data summit.ts (summitGameInput, summitGameResult, summitGamesOf); ở đây chỉ
// chạy simulateBattle từng ván tới khi một bên đủ số ván thắng và giữ đầu vào để xem lại.
// petOf(hạt giống) là Linh Thú đã chụp của entrant; ván đặt nó vào TeamInput.pet bên đó (summitWithPets, kiểm lại bằng
// cleanPetInput). Bên không có Linh Thú thì đầu vào y như trước, nên trận không Linh Thú giữ nguyên kết quả.
import { cleanPetInput, summitWithPets } from '@nxt/core';
import { summitGameInput, summitGameResult, summitGamesOf } from '@nxt/data';
import type { SummitGameResult, SummitStage } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { BattleInput, Content, PetInput, UnitInput } from '@nxt/sim';

export interface PlayedGame {
  input: BattleInput;
  result: SummitGameResult;
}

export interface MatchResult {
  winner: number;
  wins: [number, number];
  games: PlayedGame[];
}

/** Cả trận (chung kết nhiều ván): teamOf(hạt giống) là đội đã chụp lúc chốt. */
export function playMatch(sim: Content, week: string, salt: string, m: { id: string; stage: SummitStage; a: number; b: number },
  teamOf: (seed: number) => UnitInput[], petOf?: (seed: number) => PetInput | undefined): MatchResult {
  const { bestOf, need } = summitGamesOf(m.stage);
  const wins: [number, number] = [0, 0];
  const games: PlayedGame[] = [];
  const pet = (seed: number) => (petOf ? cleanPetInput(petOf(seed), { sim }) : undefined);
  for (let g = 0; g < bestOf && wins[0] < need && wins[1] < need; g++) {
    const gi = summitGameInput(week, salt, m, g, teamOf);
    const input = summitWithPets(gi.input, gi.left, gi.right, pet);
    const result = summitGameResult(m, g, simulateBattle(input, sim));
    games.push({ input, result });
    wins[result.winner === m.a ? 0 : 1]++;
  }
  return { winner: wins[0] >= wins[1] ? m.a : m.b, wins, games };
}

export const STAGE_NAME: Record<SummitStage, string> = {
  group: 'Vòng bảng', top32: 'Vòng 32', top16: 'Vòng 16', quarter: 'Tứ kết', semi: 'Bán kết', final: 'Á quân', champion: 'Vô địch'
};
