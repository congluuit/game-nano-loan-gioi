// Cửa vào của module âm thanh. Hướng dẫn gắn vào BattleView và các màn
export { audio, AudioEngine, MAX_VOICES } from './engine';
export type { AudioSettings, AudioStats, PlayOpts, AnySound } from './engine';
export { BattleSfx, FAMILIES, VFX_FAMILY, HIT_FAMILY, SHOT_SOUND, playShot, playHitType } from './battleSfx';
export type { BattleLike, Family, FamilySound, SfxHooks, ShotSound } from './battleSfx';
export { gachaSfx } from './gacha';
export { equipSfx, enhanceStep, forgeSound } from './equip';
export { shopSfx, dungeonSfx, buyPlan, sweepPlan, playPlan, SWEEP_MAX_TICKS } from './shop';
export { eliteSfx, starPlan, eliteSweepPlan } from './elite';
export { towerSfx, puzzleSfx, towerFloorPlan, floorRate, puzzleOutcome } from './tower';
export type { PuzzleSeen } from './tower';
export { homeSfx, titleSfx, noticeSfx, pinPlan, musicForScreen, HOME_PLANS, PIN_STEPS } from './home';
export type { HomeCue } from './home';
export { mazeSfx, openPlan as mazeOpenPlan, cardsPlan as mazeCardsPlan, relicPlan as mazeRelicPlan, CARD_GAP as MAZE_CARD_GAP } from './maze';
export { guildWarSfx, starsPlan as guildWarStarsPlan, starPlan as guildWarStarPlan, STAR_GAP as GUILD_WAR_STAR_GAP } from './guildwar';
export { summitSfx, stagePlan as summitStagePlan, predictPlan as summitPredictPlan, SUMMIT_STAGE_ORDER } from './summit';
export type { SummitSfxStage } from './summit';
export { weaponSfx, forgePlan as weaponForgePlan, forgeManyPlan as weaponForgeManyPlan, milestonePlan as weaponMilestonePlan, pickPlan as talentPickPlan, milestoneOf as weaponMilestoneOf, WEAPON_MILESTONES } from './weapon';
export { gateSfx, hornPlan, GateHitLimiter, GATE_HIT_GAP, GATE_WAVES } from './gate';
export type { SfxStep } from './shop';
export { installUiSounds } from './ui';
export { AudioToggles, useAudioSettings } from './AudioToggles';
export { petSfx, petUiSfx, petKey, PET_IDS } from './pet';
export type { PetPhase, PetUiKind } from './pet';
// Tiếng Phòng Thay Đồ và màn mở skin mới.
export { skinUiSfx, preloadSkinSfx } from './skin';
export type { SkinUiKind } from './skin';
// Mùa 2 (chiêu riêng, tiếng pha boss, nhạc chương 11 tới 15, lễ Ông Táo, Gỡ Quảng Cáo).
export { ongTaoSfx, adStuntSfx, battleTrack, BATTLE_TRACKS, SKILL_SOUND, PHASE_SOUND, SEASON2_CHAPTER_MUSIC } from './season2';
export type { SkillVoice, PhaseVoice } from './season2';
// Tiếng riêng hai skin Mùa 2 (pháo hoa giao thừa, trống lân).
export { skinSkillSfx, skinPreviewSfx, preloadSkinS2Sfx, isSkinS2, SKIN_S2_IDS } from './skinS2';
export type { SkinSkillKind, SkinS2Id } from './skinS2';
export { SOUNDS, SOUND_IDS, GROUP_LABELS } from './sounds';
export type { SoundId, SoundMeta, SoundGroup } from './sounds';
export type { TrackId } from './music';
