// Hai nút bật tắt nhạc và âm hiệu ứng, đặt được vào TopBar hay màn cài đặt.
import { useSyncExternalStore } from 'react';
import { audio } from './engine';

export function useAudioSettings() {
  return useSyncExternalStore(audio.subscribe, audio.getSettings, audio.getSettings);
}

export function AudioToggles({ className = '' }: { className?: string }) {
  const s = useAudioSettings();
  const pill = (on: boolean) => `rounded-full px-3 py-1 text-xs font-bold ${on ? 'bg-panel-2 text-gold' : 'bg-panel-2 text-muted line-through'}`;
  return (
    <div className={`flex gap-1.5 ${className}`}>
      <button className={pill(s.music)} data-sfx="click" data-testid="toggle-music"
        onClick={() => audio.setSettings({ music: !s.music })}>Nhạc</button>
      <button className={pill(s.sfx)} data-sfx="click" data-testid="toggle-sfx"
        onClick={() => audio.setSettings({ sfx: !s.sfx })}>Âm</button>
    </div>
  );
}
