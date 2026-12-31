// Trang thử kịch bản: chạy dev rồi mở /src/story/index.html.
// Bên trái là khung điện thoại để xem hội thoại, bên phải là danh sách cảnh, câu thoại tướng và kết quả soát.
import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { content } from '@nxt/data';
import '../app/styles.css';
import { CHAPTER_SCENES, DialoguePlayer, HERO_BARKS, TUTORIAL, nextBark, speaker } from './index';
import type { BarkKind, DialogueResult, Scene, TutorialStep } from './index';
import { lintStory } from './lint';

const BARK_NAMES: Record<BarkKind, string> = {
  enter: 'Vào trận', ult: 'Tuyệt kỹ', down: 'Bị hạ', win: 'Thắng', gacha: 'Gacha ra', upgrade: 'Nâng cấp'
};

/** Lời của một bước tutorial dạng cảnh để chiếu thử. lose: chiếu nhánh thua thay cho nhánh thắng. */
function tutorialScene(step: TutorialStep, lose = false): Scene {
  const tail = lose
    ? [...Object.values(step.loseBy ?? {}).flatMap(l => l ?? []), ...(step.afterLose ?? [])]
    : step.after ?? [];
  return { id: `tut_${step.id}`, stage: '1-1', when: 'before', title: `Tutorial: ${step.id}`, lines: [...step.lines, ...tail] };
}

function Dev() {
  const [playing, setPlaying] = useState<Scene[] | null>(null);
  const [last, setLast] = useState<DialogueResult | null>(null);
  const [bark, setBark] = useState<{ hero: string; text: string } | null>(null);
  const issues = useMemo(() => lintStory(), []);

  const groups = useMemo(() => {
    const map = new Map<string, Scene[]>();
    for (const s of CHAPTER_SCENES) {
      const ch = `Chương ${s.stage.split('-')[0]}`;
      map.set(ch, [...(map.get(ch) ?? []), s]);
    }
    return [...map.entries()];
  }, []);

  const play = (scenes: Scene[]) => { (document.activeElement as HTMLElement | null)?.blur(); setLast(null); setPlaying(scenes); };
  const lineCount = CHAPTER_SCENES.reduce((n, s) => n + s.lines.length, 0);

  return (
    <div className="night-bg flex min-h-full flex-wrap justify-center gap-6 p-4">
      <div className="relative h-[760px] w-[390px] shrink-0 overflow-hidden rounded-[28px] border-2 border-line bg-ink" data-testid="phone">
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-muted">
          <div className="text-lg font-black text-white">Khung điện thoại 390x760</div>
          <div className="text-sm">Chọn một cảnh bên phải để chiếu.</div>
          {last && (
            <div className="panel p-3 text-sm text-white" data-testid="dialogue-result">
              {last.skipped ? 'Đã bỏ qua' : 'Đọc hết'} {last.read}/{last.total} câu.
              {last.ticket ? ' Được meme ticket.' : ''}
            </div>
          )}
        </div>
        {bark && (
          <div className="absolute inset-x-4 top-24 z-40 flex items-center gap-2 rounded-xl border-2 bg-panel/95 px-3 py-2"
            style={{ borderColor: speaker(bark.hero).color }} onClick={() => setBark(null)}>
            <span className="text-[13px] font-black" style={{ color: speaker(bark.hero).color }}>{speaker(bark.hero).name}</span>
            <span className="text-[15px]">{bark.text}</span>
          </div>
        )}
        {playing && <DialoguePlayer scenes={playing} onDone={r => { setLast(r); setPlaying(null); }} />}
      </div>

      <div className="w-full max-w-[560px] space-y-4 text-[#e8ecf6]">
        <div className="panel p-3">
          <div className="mb-1 font-black">Soát kịch bản</div>
          <div className="text-sm text-muted">{CHAPTER_SCENES.length} cảnh, {lineCount} câu; tutorial {TUTORIAL.length} bước; câu thoại của {Object.keys(HERO_BARKS).length} tướng.</div>
          {issues.length === 0
            ? <div className="text-sm text-win" data-testid="lint-ok">Không có lỗi.</div>
            : <ul className="mt-1 space-y-1 text-sm text-lose" data-testid="lint-issues">
                {issues.map((x, i) => <li key={i}><b>{x.where}</b>: {x.problem}. {x.text}</li>)}
              </ul>}
        </div>

        <div className="panel p-3">
          <div className="mb-2 font-black">Tutorial</div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-gold px-3 py-2 text-sm" onClick={() => play(TUTORIAL.map(st => tutorialScene(st)).filter(sc => sc.lines.length))}>Cả tutorial</button>
            {TUTORIAL.map(st => (
              <span key={st.id} className="inline-flex gap-1">
                <button className="btn-dark px-3 py-2 text-sm" title={st.goal} onClick={() => play([tutorialScene(st)])}>{st.id}</button>
                {(st.afterLose || st.loseBy) && (
                  <button className="btn-dark px-2 py-2 text-sm text-lose" onClick={() => play([tutorialScene(st, true)])}>thua</button>
                )}
              </span>
            ))}
          </div>
        </div>

        {groups.map(([name, scenes]) => (
          <div key={name} className="panel p-3">
            <div className="mb-2 font-black">{name}</div>
            <div className="flex flex-wrap gap-2">
              <button className="btn-gold px-3 py-2 text-sm" onClick={() => play(scenes.filter(s => s.when !== 'lose'))}>Cả chương</button>
              {scenes.map(s => (
                <button key={s.id} className="btn-dark px-3 py-2 text-sm" onClick={() => play([s])} data-testid={`play-${s.id}`}>
                  {s.stage} {s.when === 'before' ? 'trước' : s.when === 'after' ? 'sau' : 'thua'} ({s.id})
                </button>
              ))}
            </div>
          </div>
        ))}

        <div className="panel p-3">
          <div className="mb-2 font-black">Câu thoại tướng</div>
          {Object.entries(HERO_BARKS).map(([hero, barks]) => (
            <div key={hero} className="mb-3">
              <div className="font-black" style={{ color: speaker(hero).color }}>{content.heroes[hero]?.name ?? hero}</div>
              <table className="w-full text-sm">
                <tbody>
                  {(Object.keys(BARK_NAMES) as BarkKind[]).map(k => (
                    <tr key={k} className="border-t border-line align-top">
                      <td className="w-24 py-1 pr-2">
                        <button className="text-gold underline" onClick={() => setBark({ hero, text: nextBark(hero, k) ?? '' })}>{BARK_NAMES[k]}</button>
                      </td>
                      <td className="py-1">{barks[k].join(' / ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Dev />);
