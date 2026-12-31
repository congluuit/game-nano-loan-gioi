// Trận hỗn chiến: API công khai của thư mục battle/ (giữ đúng các tên mà battle.ts cũ xuất ra).
export * from './constants';
export type { HoldEnd, SimUnit, UnitState, StatusInst, TempInfo } from './state';
export { Battle, simulateBattle } from './core';
export type { SpawnSpec } from './core';
export { checkLineup } from './rules';
export { hasStatus, statusValue } from './status';
export { petAtk, petAura, petSkillAt, petUsable } from './pet';
