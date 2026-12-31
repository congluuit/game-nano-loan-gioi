// Dữ liệu mốc tiểu thế giới campaign_world.json khớp chiến dịch (15 chương x 10 mốc, mốc 10 boss, mốc 4 và 7 boss nhỏ).
import { describe, expect, it } from 'vitest';
import {
  campaign, campaignWorld, CHAPTERS, STAGES_PER_CHAPTER, stageNumber, stageDef, validateCampaignWorld, worldChapter, worldNodeOf, worldNodeStages,
  WORLD_NODES, STAGES_PER_NODE
} from '../src';
import type { CampaignWorldData } from '../src';

describe('campaign_world.json', () => {
  it('hợp lệ, đủ mọi chương của chapters.json', () => {
    expect(validateCampaignWorld(campaignWorld, CHAPTERS.length, STAGES_PER_CHAPTER, campaign.bossEvery)).toEqual([]);
    for (const c of CHAPTERS) expect(worldChapter(c.id)?.id).toBe(c.id);
  });

  it('mốc chia đều 30 ải, mốc chứa ải boss có kind boss hoặc mini', () => {
    expect(WORLD_NODES * STAGES_PER_NODE).toBe(STAGES_PER_CHAPTER);
    for (let k = 1; k <= WORLD_NODES; k++) for (const i of worldNodeStages(k)) expect(worldNodeOf(i)).toBe(k);
    for (const c of CHAPTERS) {
      const w = worldChapter(c.id)!;
      for (let idx = 1; idx <= STAGES_PER_CHAPTER; idx++) {
        const s = stageDef(stageNumber(c.id, idx));
        const kind = w.nodes[worldNodeOf(idx) - 1]!.kind;
        if (s.chapterBoss) expect(kind).toBe('boss');
        else if (s.boss) expect(kind).toBe('mini');
      }
    }
  });

  it('bắt lỗi thiếu mốc, sai kind, tọa độ ngoài khoảng', () => {
    const bad = JSON.parse(JSON.stringify(campaignWorld)) as CampaignWorldData;
    bad.chapters[0]!.nodes.pop();
    bad.chapters[1]!.nodes[9]!.kind = 'camp';
    bad.chapters[2]!.nodes[0]!.x = 120;
    bad.chapters[3]!.chest = { x: -1, y: 5 };
    bad.chapters.pop();
    const errs = validateCampaignWorld(bad, CHAPTERS.length);
    expect(errs.some(e => e.includes('cần 15 chương'))).toBe(true);
    expect(errs.some(e => e.includes('chương 1: cần 10 mốc'))).toBe(true);
    expect(errs.some(e => e.includes('chương 2 mốc 10'))).toBe(true);
    expect(errs.some(e => e.includes('chương 3 mốc 1: tọa độ'))).toBe(true);
    expect(errs.some(e => e.includes('chương 4: chest'))).toBe(true);
  });
});
