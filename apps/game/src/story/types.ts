// Kiểu dữ liệu kịch bản. Nội dung viết ở chapters.ts, barks.ts, tutorial.ts; giải thích

/** Id người nói: id tướng trong heroes.json hoặc id nhân vật phụ trong speakers.ts. */
export type SpeakerId = string;

/**
 * shout: hét, chữ to và rung nhẹ. whisper: nói nhỏ, chữ nghiêng.
 * glitch: lỗi hiển thị, chữ nhiễu (boss chương 2, Hệ Thống báo lỗi).
 */
export type Mood = 'normal' | 'shout' | 'whisper' | 'glitch';

export interface Line {
  who: SpeakerId;
  text: string;
  mood?: Mood;
  /** Câu dựa vào meme theo mùa, rà và thay mỗi quý. */
  season?: boolean;
}

/**
 * before: hiện trước khi vào trận ải đó. after: sau khi thắng. lose: sau khi thua.
 * Một ải có thể có nhiều cảnh cùng thời điểm, chạy theo thứ tự khai báo.
 */
export type SceneWhen = 'before' | 'after' | 'lose';

export interface Scene {
  id: string;
  /** Nhãn ải dạng "1-10", khớp StageDef.label ở packages/data. */
  stage: string;
  when: SceneWhen;
  /** Dòng nhỏ trên khung thoại, ví dụ "Chương 1. Tam Quốc gộp nhầm". */
  title?: string;
  /** Thoại cuối chương: xem xong (đọc hết hay bỏ qua) được thưởng meme ticket. */
  ticket?: boolean;
  /** Cảnh thua chỉ hiện một lần mỗi ải để không làm phiền người chơi đánh lại. */
  once?: boolean;
  lines: Line[];
}

export type BarkKind = 'enter' | 'ult' | 'down' | 'win' | 'gacha' | 'upgrade';

/** Câu thoại xoay vòng của một tướng. Mỗi loại 2 đến 3 câu, cũng là kịch bản gói voice. */
export type HeroBarks = Record<BarkKind, string[]>;

/**
 * Điều kiện để sang bước tutorial tiếp theo. Màn hình chính phát sự kiện tương ứng
 * (mini game báo xong, trận kết thúc, đặt tướng, nhận treo máy) rồi gọi bước sau.
 */
export type TutorialAwait =
  | { kind: 'read' }
  /** demo: màn "quảng cáo chơi dở" (LevelDef.adDemo), người chơi chỉ xem. level: id màn trong minigame/levels. */
  | { kind: 'minigame'; mode: 'pin'; level: string; demo?: boolean }
  | { kind: 'battle'; stage: string }
  | { kind: 'formation'; action: 'place' | 'formationLit' | 'confirm' }
  | { kind: 'idle'; action: 'claim' }
  /** lên cấp (bấm, giữ hay Lên max) hoặc đột phá một tướng ở màn chi tiết tướng. */
  | { kind: 'hero'; action: 'level_up' }
  | { kind: 'screen'; screen: string };

export interface TutorialStep {
  id: string;
  /** Ghi chú cho người lập trình: bước này dạy gì, màn hình nào. Không hiện cho người chơi. */
  goal: string;
  /** Thoại hiện trước khi người chơi thao tác. */
  lines: Line[];
  /** Chữ nhắc ngắn cạnh chỗ cần bấm, hiện sau khi thoại xong. */
  hint?: string;
  /** Id phần tử giao diện cần làm sáng (data-tutorial="..."), luồng Giao diện gắn sau. */
  highlight?: string;
  /**
   * Nhiều chỗ làm sáng theo thứ tự ưu tiên (id data-tutorial hoặc bộ chọn CSS như tutorialGuides.ts), lấy chỗ đầu tiên đang thấy:
   * bước đi qua nhiều màn (Nhà, Tướng, chi tiết tướng) làm sáng đúng chỗ ở từng màn. Có thì thay cho highlight và hint.
   */
  targets?: { id: string; hint?: string }[];
  /** Màn người chơi đang làm đúng bước (mặc định màn của bước). Ra ngoài các màn này thì hiện chip nhắc quay lại. */
  screens?: string[];
  await: TutorialAwait;
  /** Thoại phản hồi sau khi người chơi làm xong (thắng, hoặc thao tác xong). */
  after?: Line[];
  /** Thoại khi thua trận hoặc thua mini game. Người chơi được làm lại bước này. */
  afterLose?: Line[];
  /** Thoại thua mini game theo lý do (LoseReason ở minigame/types.ts), hiện trước afterLose. */
  loseBy?: Partial<Record<'lava' | 'eaten' | 'crushed' | 'not_enough' | 'stuck', Line[]>>;
  /** Thua bao nhiêu lần thì cho qua luôn để tutorial không kẹt người chơi. Mặc định 2. */
  passAfterLosses?: number;
}
