// Sổ truyện: liệt kê cảnh cốt truyện theo mùa và chương để xem lại ở Thiên Thư Lục (screens/StoryBook.tsx).
// Cảnh mở khi đã xem (state.story.seen có id cảnh) hoặc đã qua ải gắn cảnh (campaign.cleared tới số thứ tự ải). Hàm thuần, không đọc
// store; xem lại không gửi lệnh nào nên vé thưởng kết chương vẫn chỉ cấp lần đầu.
// Thứ tự trong chương: theo ải, cùng ải thì trước trận, thua, sau trận; cùng thời điểm giữ thứ tự khai báo (cảnh chương trước cảnh
// người mới, như scenesFor ở index.ts).
import { CHAPTER_SCENES } from './chapters';
import { NEWBIE_SCENES } from './newbie';
import type { Scene, SceneWhen } from './types';

export interface BookScene {
  scene: Scene;
  /** Nhãn ải "chương-ải". */
  stage: string;
  /** Số thứ tự ải toàn chiến dịch. */
  stageN: number;
  /** Tên cảnh cho người chơi, ví dụ "Mở đầu", "Hạ boss". */
  label: string;
  /** Dòng phụ: "Trước ải 1-30", "Sau ải 1-30", "Thua ải 1-30". */
  when: string;
  open: boolean;
  /** Đã xem lần nào chưa (có trong story.seen). */
  seen: boolean;
}

export interface BookChapter {
  chapter: number;
  /** Tên chương bỏ tiền tố "Chương N. ". */
  title: string;
  scenes: BookScene[];
  /** Số cảnh đã mở. */
  opened: number;
  /** Ải đầu tiên của chương (để ghi "Qua ải X để mở" khi cả chương còn khóa). */
  firstStage: string;
}

export interface BookSeason {
  season: number;
  title: string;
  chapters: BookChapter[];
}

/** Chương cuối của mỗi mùa (mùa 1 chương 1 tới 10, mùa 2 chương 11 tới 15). */
const SEASON_LAST_CHAPTER = [10, 15];

const SUFFIX_LABEL: [string, string][] = [
  ['_boss_lose', 'Thua boss'],
  ['_boss_after', 'Hạ boss'],
  ['_boss', 'Boss ra mặt'],
  ['_intro', 'Mở đầu'],
  ['_mid', 'Giữa đường'],
  ['_outro', 'Kết chương']
];

const ID_LABEL: Record<string, string> = {
  c1_guest_join: 'Khách mời ghé chơi',
  c1_guest_leave: 'Khách mời về banner',
  c1_luu_bi_leave: 'Lưu Bị lên đường',
  c1_luu_bi_back: 'Lưu Bị quay về',
  c1_summon_open: 'Miếu Chiêu Mộ mở cửa'
};

const WHEN_RANK: Record<SceneWhen, number> = { before: 0, lose: 1, after: 2 };
const WHEN_TEXT: Record<SceneWhen, string> = { before: 'Trước ải', lose: 'Thua ải', after: 'Sau ải' };

export function sceneLabel(scene: Scene): string {
  const fixed = ID_LABEL[scene.id];
  if (fixed) return fixed;
  for (const [suf, label] of SUFFIX_LABEL) if (scene.id.endsWith(suf)) return label;
  return `Ải ${scene.stage}`;
}

/** Bỏ tiền tố "Chương N. " của tiêu đề cảnh mở đầu. */
export function chapterTitle(title: string | undefined, chapter: number): string {
  if (!title) return `Chương ${chapter}`;
  return title.replace(/^Chương\s+\d+\.\s*/, '') || `Chương ${chapter}`;
}

export function seasonOf(chapter: number): number {
  const i = SEASON_LAST_CHAPTER.findIndex(last => chapter <= last);
  return i < 0 ? SEASON_LAST_CHAPTER.length + 1 : i + 1;
}

function parseStage(label: string): { chapter: number; idx: number } {
  const [c, i] = label.split('-');
  return { chapter: Number(c), idx: Number(i) };
}

export interface StoryBookOpts {
  /** Số ải mỗi chương (STAGES_PER_CHAPTER của @nxt/data). */
  stagesPerChapter: number;
  /** Ải cuối chiến dịch đang có; chương vượt mốc này chưa ra nên không liệt kê. Bỏ trống là liệt kê hết. */
  maxStage?: number;
  /** Bộ cảnh, mặc định cảnh chương rồi cảnh người mới. */
  scenes?: readonly Scene[];
}

/** Sổ truyện theo mùa, chương. seen là state.story.seen, cleared là state.campaign.cleared. */
export function storyBook(seen: readonly string[], cleared: number, opts: StoryBookOpts): BookSeason[] {
  const seenSet = new Set(seen);
  const all = opts.scenes ?? [...CHAPTER_SCENES, ...NEWBIE_SCENES];
  const rows = all.map((scene, order) => {
    const { chapter, idx } = parseStage(scene.stage);
    const stageN = (chapter - 1) * opts.stagesPerChapter + idx;
    const wasSeen = seenSet.has(scene.id);
    const row: BookScene = {
      scene, stage: scene.stage, stageN, label: sceneLabel(scene), when: `${WHEN_TEXT[scene.when]} ${scene.stage}`,
      open: wasSeen || cleared >= stageN, seen: wasSeen
    };
    return { row, chapter, idx, order };
  }).filter(r => Number.isFinite(r.chapter) && Number.isFinite(r.idx) && (opts.maxStage === undefined || r.row.stageN <= opts.maxStage));

  rows.sort((a, b) => a.row.stageN - b.row.stageN || WHEN_RANK[a.row.scene.when] - WHEN_RANK[b.row.scene.when] || a.order - b.order);

  const chapters = new Map<number, BookChapter>();
  for (const r of rows) {
    let ch = chapters.get(r.chapter);
    if (!ch) {
      ch = { chapter: r.chapter, title: `Chương ${r.chapter}`, scenes: [], opened: 0, firstStage: `${r.chapter}-1` };
      chapters.set(r.chapter, ch);
    }
    if (r.row.scene.title && r.row.scene.id.endsWith('_intro')) ch.title = chapterTitle(r.row.scene.title, r.chapter);
    ch.scenes.push(r.row);
    if (r.row.open) ch.opened++;
  }

  const seasons = new Map<number, BookSeason>();
  for (const ch of [...chapters.values()].sort((a, b) => a.chapter - b.chapter)) {
    const s = seasonOf(ch.chapter);
    let season = seasons.get(s);
    if (!season) { season = { season: s, title: `Mùa ${s}`, chapters: [] }; seasons.set(s, season); }
    season.chapters.push(ch);
  }
  return [...seasons.values()];
}

/** Cảnh để phát lại: bản sao không mang cờ vé, có tiêu đề để người xem biết đang ở đâu. */
export function replayScene(row: BookScene, chapter: BookChapter): Scene {
  const { ticket: _ticket, once: _once, ...rest } = row.scene;
  return { ...rest, title: row.scene.title ?? `Chương ${chapter.chapter}. ${row.label}` };
}

/** Cảnh mở gần nhất (theo ải), để nút Xem lại có sẵn một cảnh khi chưa chọn. */
export function latestOpen(book: readonly BookSeason[]): { row: BookScene; chapter: BookChapter } | null {
  let best: { row: BookScene; chapter: BookChapter } | null = null;
  for (const s of book) for (const ch of s.chapters) for (const row of ch.scenes) if (row.open) best = { row, chapter: ch };
  return best;
}
