// Xem lại hướng dẫn (câu 5): Cài đặt mở danh sách bước dạy tính năng (story/tutorialGuides.ts) của
// những tính năng đã mở; chạm một dòng thì đọc lại lời dạy của tính năng đó (lines rồi after của từng bước) bằng DialoguePlayer.
// Chỉ đọc lại lời, không làm sáng chỗ bấm, không đổi save (không mark_seen), nên dùng được cả với nhân vật đã bỏ tutorial
// (nhân vật thứ hai của tài khoản).
import { useMemo, useState } from 'react';
import { defaultContent, isUnlocked } from '@nxt/core';
import type { PlayerState } from '@nxt/core';
import { unlockById } from '@nxt/data';
import { DialoguePlayer } from '../../story/DialoguePlayer';
import { GUIDES } from '../../story/tutorialGuides';
import type { GuideStep } from '../../story/tutorialGuides';
import type { Scene } from '../../story/types';
import { Button, Dialog, Modal } from './ui';

const scenesOf = (g: GuideStep): Scene[] => [
  { id: `replay.${g.id}.lines`, stage: '', when: 'before', lines: g.lines },
  { id: `replay.${g.id}.after`, stage: '', when: 'before', lines: g.after }
];

export function GuideReplay({ state, onClose }: { state: PlayerState; onClose: () => void }) {
  const content = defaultContent();
  const [playing, setPlaying] = useState<{ feature: string; steps: GuideStep[] } | null>(null);
  // Một tính năng có thể có vài bước dạy: gộp theo tính năng, giữ thứ tự trong GUIDES.
  const groups = useMemo(() => {
    const out: { feature: GuideStep['feature']; name: string; steps: GuideStep[] }[] = [];
    for (const g of GUIDES) {
      if (!isUnlocked(g.feature, state, content)) continue;
      const hit = out.find(x => x.feature === g.feature);
      if (hit) hit.steps.push(g);
      else out.push({ feature: g.feature, name: unlockById(g.feature, content.unlocks)?.name ?? g.feature, steps: [g] });
    }
    return out;
  }, [state, content]);

  if (playing) {
    return (
      <div className="pointer-events-auto absolute inset-0 z-[70]" data-testid="guide-replay-play" data-guide={playing.feature}>
        <DialoguePlayer key={playing.feature} scenes={playing.steps.flatMap(scenesOf)} onDone={() => setPlaying(null)} />
      </div>
    );
  }
  return (
    <Modal onClose={onClose} testId="guide-replay">
      <Dialog title="Xem lại hướng dẫn" actions={<Button className="flex-1" onClick={onClose} data-testid="guide-replay-close">Đóng</Button>}>
        {groups.length === 0
          ? <p>Chưa mở tính năng nào có hướng dẫn. Qua thêm ải là có.</p>
          : (
            <div className="grid gap-2" data-testid="guide-replay-list">
              {groups.map(g => (
                <Button key={g.feature} tone="dark" size="sm" block onClick={() => setPlaying(g)} data-testid={`guide-replay-${g.feature}`}>
                  {g.name}
                </Button>
              ))}
            </div>
          )}
      </Dialog>
    </Modal>
  );
}
