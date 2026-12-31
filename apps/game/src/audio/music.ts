// Nhạc nền phát trực tiếp từ các mẫu nhạc cụ đã sinh (recipes.ts), không có file nhạc nào.
// Bộ hẹn giờ kiểu "A Tale of Two Clocks": setInterval 25 ms xếp nốt trước 0,12 giây lên đồng hồ AudioContext,
// nên luồng chính có giật vài khung thì nhạc vẫn đúng nhịp. Mỗi nốt chỉ tạo một nguồn và một gain.
import type { SoundId } from './sounds';

/**
 * home: màn Nhà Sơn Thủy; title: màn chào; maze: bản đồ Mê Cung; guildwar: bản đồ Bang chiến
 * "Trống Thành"; summit: Giải Đỉnh Cao "Đỉnh Mây Tranh Hùng"; lofi: bài màn chính cũ "Trà Đá Lo-fi" (chỉ còn trên trang thử);
 * tatnien: nhạc trận chương 11 tới 15 "Tất Niên Lăng Tiêu" (chọn qua SfxHooks.music của BattleSfx).
 */
export type TrackId = 'home' | 'title' | 'battle' | 'lofi' | 'maze' | 'guildwar' | 'summit' | 'tatnien';

/** Cao độ gốc (MIDI) của các mẫu có cao độ, phải khớp recipes.ts. */
const BASE: Partial<Record<SoundId, number>> = {
  inst_bass: 38, inst_pluck_lo: 57, inst_pluck_hi: 69, inst_flute: 76, inst_pad: 57,
  inst_chime: 86, inst_drone: 50, inst_sao: 74, inst_kenbau: 74
};

interface PartDef {
  /** 'pluck' tự chọn đàn tranh trầm hoặc bổng theo nốt cho đỡ méo khi đổi cao độ. */
  inst: SoundId | 'pluck';
  /**
   * Mỗi chuỗi là một ô nhịp 16 nốt móc kép. Trống: 'X' mạnh, 'x' vừa, 'o' khẽ, '.' nghỉ.
   * Nhạc cụ có cao độ: 16 chữ cách nhau bởi dấu cách, tên nốt (D5, A#4, hợp âm E3+G3+B3), '-' ngân tiếp, '.' nghỉ.
   * Ít ô hơn số ô của đoạn thì lặp lại.
   */
  bars: string[];
  db: number;
  pan?: number;
  send?: number;
  release?: number;
  /** 'hi': chỉ phát khi cường độ nhạc cao (sau tuyệt kỹ đầu tiên của trận). */
  layer?: 'hi';
  /** Đơn âm: nốt mới cắt nốt trước (bass, sáo), tránh chồng tiếng đục. */
  mono?: boolean;
}

interface SongDef {
  bpm: number;
  swing?: number;
  /** Mẫu chạy lặp suốt bài (tiếng rè đĩa than). */
  bed?: { inst: SoundId; db: number };
  sections: { bars: number; parts: PartDef[] }[];
}

// Tiện ích soạn nhạc

const NOTE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function midi(name: string) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`Nốt lạ: ${name}`);
  return NOTE[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (Number(m[3]) + 1);
}
/** Gắn một nốt vào nhịp kiểu trống: rhythm('X..x', 'D2') thành 'D2 . . D2'. */
const rhythm = (pat: string, note: string) => [...pat].map(c => (c === '.' ? '.' : note)).join(' ');

// Nhạc trận: "Loạn Thế", Rê thứ ngũ cung, 136 BPM, trống cái, 808, đàn tranh, sáo

const KICK = 'X......x..X.....';
const rootsA = ['D2', 'D2', 'A#1', 'C2', 'D2', 'D2', 'A#1', 'C2'];
const rootsB = ['D2', 'F2', 'C2', 'A1', 'A#1', 'C2', 'D2', 'D2'];
const ost: Record<string, string> = {
  D: 'D4 . A4 . D5 . A4 . C5 . A4 . G4 . A4 .',
  Bb: 'F4 . A4 . D5 . A4 . C5 . A4 . F4 . A4 .',
  C: 'C4 . G4 . C5 . G4 . D5 . C5 . G4 . A4 .',
  F: 'F4 . A4 . C5 . A4 . D5 . C5 . A4 . C5 .',
  A: 'A3 . C4 . A4 . C5 . G4 . A4 . E4 . A4 .'
};
const chordOf = (root: string) => ({ D2: 'D', 'A#1': 'Bb', C2: 'C', F2: 'F', A1: 'A' } as Record<string, string>)[root]!;

const battleDrums = (fill: boolean): PartDef[] => [
  { inst: 'inst_taiko', bars: ['X...............', 'X.......x.......', 'X...............', fill ? 'X.......x.x.xxxx' : 'X.......x.....x.'], db: -5 },
  { inst: 'inst_kick', bars: [KICK], db: -4 },
  { inst: 'inst_clap', bars: ['........X.......'], db: -7, send: 0.15 },
  { inst: 'inst_hat', bars: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.xox.', 'x.x.x.x.x.x.x.x.', 'x.x.x.x.xxxxxxxx'], db: -15, pan: 0.25 },
  { inst: 'inst_wood', bars: ['...x..x....x..x.'], db: -14, pan: -0.3 }
];

const BATTLE: SongDef = {
  bpm: 136,
  sections: [
    {
      bars: 8,
      parts: [
        ...battleDrums(true),
        { inst: 'inst_bass', bars: rootsA.map(r => rhythm(KICK, r)), db: -5, mono: true },
        { inst: 'pluck', bars: rootsA.map(r => ost[chordOf(r)]!), db: -10, send: 0.25, pan: -0.15 }
      ]
    },
    {
      bars: 8,
      parts: [
        ...battleDrums(true),
        { inst: 'inst_hat', bars: ['xxx.x.xxx.x.xxxx'], db: -18, pan: -0.25, layer: 'hi' },
        { inst: 'inst_gong', bars: ['X...............', '................', '................', '................', '................', '................', '................', '................'], db: -14, send: 0.2 },
        { inst: 'inst_bass', bars: rootsB.map(r => rhythm(KICK, r)), db: -5, mono: true },
        { inst: 'pluck', bars: rootsB.map(r => ost[chordOf(r)]!), db: -11, send: 0.25, pan: -0.15 },
        {
          inst: 'inst_flute', db: -9, send: 0.3, pan: 0.15, release: 0.12, layer: 'hi', mono: true,
          bars: [
            'D5 - - - - - F5 - G5 - - - A5 - - -',
            'C6 - - - A5 - - - G5 - A5 - - - - -',
            'G5 - - - A5 - G5 - F5 - - - D5 - - -',
            'E5 - - - - - - - - - - - . . . .',
            'D5 - - - F5 - G5 - A5 - - - C6 - D6 -',
            'C6 - - - A5 - G5 - F5 - - - G5 - - -',
            'A5 - - - G5 - F5 - D5 - - - C5 - - -',
            'D5 - - - - - - - - - - - . . . .'
          ]
        }
      ]
    }
  ]
};

// Bài màn chính cũ: "Trà Đá Lo-fi" (trước đây), Đô trưởng ngũ cung, 82 BPM, nhịp đung đưa

const homeChords = ['E3+G3+B3', 'E3+G3+C4', 'A3+C4+E4', 'G3+B3+D4'];
const homeRoots = ['C2', 'A1', 'F2', 'G2'];
const homeBeat: PartDef[] = [
  { inst: 'inst_kick', bars: ['X......x..X.....', 'X.........x..o..'], db: -8 },
  { inst: 'inst_snare', bars: ['....x.......x...'], db: -15, send: 0.1 },
  { inst: 'inst_hat', bars: ['x.o.x.o.x.o.x.oo'], db: -19, pan: 0.2 },
  { inst: 'inst_bass', bars: homeRoots.map(r => rhythm('X.........x.....', r)), db: -8, mono: true },
  { inst: 'inst_pad', bars: homeChords.map(c => `${c} - - - - - - - ${c} - - - - - - -`), db: -17, release: 0.4, send: 0.2 }
];

const LOFI: SongDef = {
  bpm: 82,
  swing: 0.2,
  bed: { inst: 'inst_crackle', db: -30 },
  sections: [
    {
      bars: 8,
      parts: [
        ...homeBeat,
        {
          inst: 'pluck', db: -9, send: 0.35, pan: -0.1,
          bars: [
            'E5 . . . G5 . . . A5 . G5 . E5 . . .',
            'D5 . . . . . C5 . . . D5 . E5 . . .',
            'C5 . . . A4 . . . C5 . D5 . E5 . . .',
            'D5 . . . . . . . G4 . . . . . . .',
            'G5 . . . A5 . . . C6 . A5 . G5 . . .',
            'E5 . . . . . D5 . . . E5 . G5 . . .',
            'A5 . . . G5 . . . E5 . D5 . C5 . . .',
            'D5 . . . . . . . . . . . . . . .'
          ]
        }
      ]
    },
    {
      bars: 8,
      parts: [
        ...homeBeat,
        { inst: 'inst_wood', bars: ['......x.......x.'], db: -20, pan: -0.3 },
        {
          inst: 'pluck', db: -15, send: 0.3, pan: -0.2,
          bars: [
            'C4 . G4 . E5 . G4 . C5 . G4 . E5 . G4 .',
            'A3 . E4 . C5 . E4 . A4 . E4 . C5 . E4 .',
            'F4 . C5 . A4 . C5 . F4 . C5 . A4 . C5 .',
            'G3 . D4 . B4 . D4 . G4 . D4 . B4 . D4 .'
          ]
        },
        {
          inst: 'inst_flute', db: -12, send: 0.35, pan: 0.15, release: 0.2, mono: true,
          bars: [
            'G5 - - - - - E5 - - - D5 - C5 - - -',
            'E5 - - - - - - - . . . . A5 - C6 -',
            'C6 - - - A5 - - - G5 - - - E5 - - -',
            'D5 - - - - - - - - - - - . . . .',
            'G5 - - - - - A5 - - - G5 - E5 - - -',
            'C6 - - - - - A5 - - - G5 - E5 - - -',
            'D5 - - - E5 - - - G5 - - - A5 - G5 -',
            'G5 - - - - - - - - - - - . . . .'
          ]
        }
      ]
    }
  ]
};

// Nhạc Sơn Thủy, Rê ngũ cung (Rê Mi Fa thăng La Si), không trống
// Đàn tranh thưa, sáo trúc ngân dài, chuông gió lác đác, nền ngân sine và gió núi lặp. Chừa nhiều ô nghỉ cho thoáng.

/** Hợp âm nền giữ trọn ô nhịp (16 ô). */
const held = (chord: string) => `${chord} ${Array(15).fill('-').join(' ')}`;
const CHIMES = [
  '. . . . . . . . A6 . . . . . . .',
  '. . D6 . . . . . . . . . . . F#6 .',
  '. . . . . . . . . . . . . . . .',
  '. . . . B6 . . . . . A6 . . . . .',
  '. . . . . . . . . . . . E6 . . .',
  '. . . . . . F#6 . . . . . . . . .',
  '. . . . . . . . . . . . . . . .',
  '. . A6 . . . D7 . . . . . . . . .'
];
const CHIMES_B = [
  'B6 . A6 . F#6 . . . . . . . . . . .',
  '. . . . . . . . . . E6 . . . . .',
  '. . . . . . . . D7 . . . . . . .',
  '. . . . . . . . . . . . . . . .',
  '. . F#6 . . . . . . . . . A6 . B6 .',
  '. . . . . . . . . . . . . . . .',
  '. . . . E6 . . . . . . . . . D6 .',
  '. . . . . . . . . . . . . . . .'
];

// "Thành Thiên Thư": màn Nhà, 66 BPM. Đoạn A đàn tranh dẫn, đoạn B sáo trúc dẫn, đàn tranh rải khẽ bên dưới.
const homeProg = ['D3+A3', 'D3+A3', 'B2+F#3', 'G2+D3', 'D3+A3', 'A2+E3', 'G2+D3', 'A2+E3'];
const homeLow = ['D3', 'D3', 'B2', 'G2', 'D3', 'A2', 'G2', 'A2'];
const homeBed = (chimes: string[], chimeDb: number): PartDef[] => [
  { inst: 'inst_drone', bars: homeProg.map(held), db: -13, release: 1.2, send: 0.3 },
  { inst: 'pluck', bars: homeLow.map(r => `${r} . . . . . . . . . . . . . . .`), db: -11, pan: 0.1, send: 0.3 },
  { inst: 'inst_chime', bars: chimes, db: chimeDb, pan: 0.35, send: 0.5 }
];

const HOME: SongDef = {
  bpm: 66,
  swing: 0.08,
  bed: { inst: 'inst_wind', db: -26 },
  sections: [
    {
      bars: 8,
      parts: [
        ...homeBed(CHIMES, -17),
        {
          inst: 'pluck', db: -6, send: 0.4, pan: -0.15,
          bars: [
            'D5 . . . . . A4 . B4 . D5 . . . . .',
            'E5 . . . . . . . D5 . B4 . A4 . . .',
            'B4 . . . . . F#4 . A4 . B4 . . . . .',
            'D5 . . . E5 . . . . . . . . . . .',
            'F#5 . . . . . E5 . D5 . . . A4 . . .',
            'E5 . . . . . . . A4 . . . B4 . . .',
            'D5 . . . B4 . . . A4 . . . F#4 . . .',
            'A4 . . . . . . . . . . . . . . .'
          ]
        }
      ]
    },
    {
      bars: 8,
      parts: [
        ...homeBed(CHIMES_B, -16),
        {
          inst: 'pluck', db: -13, send: 0.35, pan: -0.2,
          bars: [
            'D4 . A4 . D5 . . . A4 . F#4 . . . . .',
            'D4 . A4 . E5 . . . A4 . F#4 . . . . .',
            'B3 . F#4 . B4 . . . F#4 . D4 . . . . .',
            'G3 . D4 . B4 . . . D4 . B3 . . . . .',
            'D4 . A4 . D5 . . . A4 . F#4 . . . . .',
            'A3 . E4 . A4 . . . E4 . A3 . . . . .',
            'G3 . D4 . B4 . . . D4 . B3 . . . . .',
            'A3 . E4 . A4 . . . . . . . . . . .'
          ]
        },
        {
          inst: 'inst_sao', db: -9, send: 0.45, pan: 0.15, release: 0.3, mono: true,
          bars: [
            'F#5 - - - - - - - E5 - - - D5 - - -',
            'E5 - - - - - - - - - - - . . . .',
            'B4 - - - D5 - - - E5 - - - F#5 - - -',
            'A5 - - - - - - - - - - - . . . .',
            'B5 - - - A5 - - - F#5 - - - E5 - - -',
            'D5 - - - - - E5 - - - - - . . . .',
            'F#5 - - - E5 - - - D5 - - - B4 - - -',
            'D5 - - - - - - - - - - - . . . .'
          ]
        }
      ]
    }
  ]
};

// "Mây Núi": màn chào, 56 BPM, xoay quanh Si (giọng thứ của Rê ngũ cung) cho trầm lắng. Chiêng xa mở bài, sáo vào ở đoạn B.
const titleProg = ['B2+F#3', 'B2+F#3', 'G2+D3', 'A2+E3', 'B2+F#3', 'D3+A3', 'G2+D3', 'A2+E3'];
const titleLow = ['B3', 'B3', 'G3', 'A3', 'B3', 'D4', 'G3', 'A3'];
const titleBed = (chimes: string[]): PartDef[] => [
  { inst: 'inst_drone', bars: titleProg.map(held), db: -12, release: 1.4, send: 0.35 },
  { inst: 'inst_chime', bars: chimes, db: -17, pan: -0.3, send: 0.55 },
  { inst: 'inst_gong', bars: ['X...............', '................', '................', '................', '................', '................', '................', '................'], db: -22, send: 0.35 }
];

const TITLE: SongDef = {
  bpm: 56,
  bed: { inst: 'inst_wind', db: -24 },
  sections: [
    {
      bars: 8,
      parts: [
        ...titleBed(CHIMES),
        {
          inst: 'pluck', db: -8, send: 0.45, pan: 0.1,
          bars: [
            'B4 . . . . . . . F#4 . . . . . . .',
            'A4 . . . B4 . . . D5 . . . . . . .',
            '. . . . B4 . . . A4 . . . . . . .',
            'E4 . . . . . . . . . . . . . . .',
            'F#4 . . . A4 . . . B4 . . . D5 . . .',
            'E5 . . . . . . . D5 . . . . . . .',
            'B4 . . . . . A4 . . . F#4 . . . . .',
            'E4 . . . . . . . . . . . . . . .'
          ]
        }
      ]
    },
    {
      bars: 8,
      parts: [
        ...titleBed(CHIMES_B),
        { inst: 'pluck', bars: titleLow.map(r => `${r} . . . . . . . . . . . . . . .`), db: -12, send: 0.35, pan: 0.1 },
        {
          inst: 'inst_sao', db: -9, send: 0.5, pan: -0.1, release: 0.35, mono: true,
          bars: [
            'B4 - - - - - - - D5 - - - E5 - - -',
            'F#5 - - - - - - - - - - - E5 - D5 -',
            'B4 - - - - - - - A4 - - - - - - -',
            'B4 - - - - - - - - - - - . . . .',
            'D5 - - - E5 - - - F#5 - - - A5 - - -',
            'B5 - - - - - - - A5 - - - F#5 - - -',
            'E5 - - - - - D5 - - - B4 - - - - -',
            'B4 - - - - - - - - - - - . . . .'
          ]
        }
      ]
    }
  ]
};

// "Lối Rẽ", bản đồ Mê Cung, Si thứ ngũ cung (Si Rê Mi Fa thăng La), 70 BPM
// Hơi bí ẩn mà vẫn hài nhẹ: đàn tranh trầm rải một mô típ đi vòng (như đi lạc), trống cái khẽ như nhịp tim, mõ lách cách
// lệch phách, sáo trúc vào ở đoạn B. Dùng lại nhạc cụ Sơn Thủy nên không sinh thêm mẫu nào.
const mazeProg = ['B2+F#3', 'B2+F#3', 'G2+D3', 'A2+E3', 'B2+F#3', 'E2+B2', 'G2+D3', 'F#2+C#3'];
const mazeLoop: Record<string, string> = {
  B: 'B3 . D4 . F#4 . . . E4 . D4 . . . . .',
  G: 'G3 . B3 . D4 . . . B3 . A3 . . . . .',
  A: 'A3 . C#4 . E4 . . . D4 . C#4 . . . . .',
  E: 'E3 . G3 . B3 . . . A3 . G3 . . . . .',
  F: 'F#3 . A3 . C#4 . . . B3 . A3 . . . . .'
};
const mazeBed = (pluckDb: number): PartDef[] => [
  { inst: 'inst_drone', bars: mazeProg.map(held), db: -14, release: 1.2, send: 0.3 },
  { inst: 'pluck', bars: mazeProg.map(c => mazeLoop[c[0]!]!), db: pluckDb, pan: -0.15, send: 0.35 },
  { inst: 'inst_taiko', bars: ['o.......o.......', 'o.......o...o...'], db: -18, send: 0.2 },
  { inst: 'inst_wood', bars: ['......o.......o.', '...o......o.....'], db: -21, pan: 0.35, send: 0.2 }
];
const MAZE: SongDef = {
  bpm: 70,
  swing: 0.1,
  bed: { inst: 'inst_wind', db: -27 },
  sections: [
    {
      bars: 8,
      parts: [
        ...mazeBed(-9),
        { inst: 'inst_chime', bars: CHIMES_B, db: -19, pan: 0.3, send: 0.55 }
      ]
    },
    {
      bars: 8,
      parts: [
        ...mazeBed(-13),
        {
          inst: 'inst_sao', db: -10, send: 0.45, pan: 0.15, release: 0.3, mono: true,
          bars: [
            'F#5 - - - - - - - E5 - D5 - . . . .',
            'B4 - - - - - - - - - - - . . . .',
            'D5 - - - E5 - - - D5 - - - B4 - - -',
            'A4 - - - - - - - - - - - . . . .',
            'B4 - - - D5 - - - F#5 - - - A5 - - -',
            'F#5 - - - - - E5 - - - - - . . . .',
            'D5 - - - B4 - - - A4 - - - B4 - - -',
            'F#4 - - - - - - - - - - - . . . .'
          ]
        }
      ]
    }
  ]
};

// "Trống Thành", bản đồ Bang chiến, Mi thứ ngũ cung (Mi Sol La Si Rê), 92 BPM
// Không khí hai thành đối mặt chờ đánh: trống cái đi nhịp hành quân, mõ giữ phách, nền ngân và đàn tranh trầm rải ostinato
// quãng năm, đoạn B có sáo trúc thổi giai điệu và cồng mở đầu đoạn. Chậm và thưa hơn nhạc trận "Loạn Thế" để không mệt khi
// ngồi xem bản đồ lâu. Dùng lại nhạc cụ có sẵn, không sinh thêm mẫu.
const warProg = ['E2+B2', 'E2+B2', 'C3+G3', 'D3+A3', 'E2+B2', 'G2+D3', 'A2+E3', 'B2+F#3'];
const warLoop: Record<string, string> = {
  E: 'E3 . B3 . E4 . B3 . D4 . B3 . G3 . B3 .',
  C: 'C3 . G3 . C4 . G3 . B3 . G3 . E3 . G3 .',
  D: 'D3 . A3 . D4 . A3 . C4 . A3 . F#3 . A3 .',
  G: 'G3 . D4 . G4 . D4 . E4 . D4 . B3 . D4 .',
  A: 'A3 . E4 . A4 . E4 . G4 . E4 . C4 . E4 .',
  B: 'B3 . F#4 . B4 . F#4 . A4 . F#4 . D4 . F#4 .'
};
const warBed = (pluckDb: number, fill: boolean): PartDef[] => [
  { inst: 'inst_drone', bars: warProg.map(held), db: -14, release: 1.1, send: 0.3 },
  { inst: 'pluck', bars: warProg.map(c => warLoop[c[0]!]!), db: pluckDb, pan: -0.15, send: 0.3 },
  { inst: 'inst_taiko', bars: ['X.......x.......', 'X.......x...x...', 'X.......x.......', fill ? 'X.......x.x.xxxx' : 'X.......x...x.x.'], db: -9, send: 0.2 },
  { inst: 'inst_wood', bars: ['....o.......o...'], db: -19, pan: 0.3, send: 0.15 }
];
const GUILDWAR: SongDef = {
  bpm: 92,
  bed: { inst: 'inst_wind', db: -28 },
  sections: [
    { bars: 8, parts: [...warBed(-10, false)] },
    {
      bars: 8,
      parts: [
        ...warBed(-13, true),
        { inst: 'inst_gong', bars: ['X...............', '................', '................', '................', '................', '................', '................', '................'], db: -15, send: 0.3 },
        {
          inst: 'inst_sao', db: -10, send: 0.4, pan: 0.15, release: 0.25, mono: true,
          bars: [
            'B4 - - - - - - - D5 - E5 - . . . .',
            'G5 - - - E5 - - - D5 - - - . . . .',
            'E5 - - - G5 - - - A5 - - - G5 - - -',
            'F#5 - - - - - - - - - - - . . . .',
            'E5 - - - D5 - B4 - D5 - - - E5 - - -',
            'G5 - - - - - A5 - B5 - - - A5 - G5 -',
            'E5 - - - D5 - - - B4 - - - A4 - - -',
            'B4 - - - - - - - - - - - . . . .'
          ]
        }
      ]
    }
  ]
};

// "Đỉnh Mây Tranh Hùng", Giải Đỉnh Cao, Rê trưởng ngũ cung (Rê Mi Fa# La Si), 104 BPM
// Không khí ngày hội võ đài trên đỉnh núi: trống chầu nhịp đôi rộn hơn "Trống Thành", mõ giữ phách lẻ, đàn tranh rải
// ostinato đi lên, chuông gió điểm đầu câu; đoạn B sáo trúc thổi giai điệu hội và cồng mở đoạn. Sáng và vui hơn nhạc
// Bang chiến nhưng vẫn thưa để ngồi xem nhánh đấu lâu. Dùng lại nhạc cụ có sẵn, không sinh thêm mẫu.
const summitProg = ['D2+A2', 'D2+A2', 'G2+D3', 'A2+E3', 'B2+F#3', 'G2+D3', 'E2+B2', 'A2+E3'];
const summitLoop: Record<string, string> = {
  D: 'D3 . A3 . D4 . F#4 . A4 . F#4 . D4 . A3 .',
  G: 'G3 . D4 . G4 . B4 . D5 . B4 . G4 . D4 .',
  A: 'A3 . E4 . A4 . C#5 . E5 . C#5 . A4 . E4 .',
  B: 'B3 . F#4 . B4 . D5 . F#5 . D5 . B4 . F#4 .',
  E: 'E3 . B3 . E4 . G4 . B4 . G4 . E4 . B3 .'
};
const summitBed = (pluckDb: number, fill: boolean): PartDef[] => [
  { inst: 'inst_drone', bars: summitProg.map(held), db: -15, release: 1.0, send: 0.3 },
  { inst: 'pluck', bars: summitProg.map(c => summitLoop[c[0]!]!), db: pluckDb, pan: -0.15, send: 0.3 },
  { inst: 'inst_taiko', bars: ['X.....x.X.......', 'X.....x.X...x...', 'X.....x.X.......', fill ? 'X.....x.X.x.xxxx' : 'X.....x.X...x.x.'], db: -10, send: 0.2 },
  { inst: 'inst_wood', bars: ['....x.......x..o'], db: -18, pan: 0.3, send: 0.15 },
  { inst: 'inst_chime', bars: ['D6 - - - . . . . . . . . . . . .', '. . . . . . . . . . . . . . . .'], db: -20, pan: 0.35, send: 0.5, release: 0.6 }
];
const SUMMIT: SongDef = {
  bpm: 104,
  bed: { inst: 'inst_wind', db: -30 },
  sections: [
    { bars: 8, parts: [...summitBed(-10, false)] },
    {
      bars: 8,
      parts: [
        ...summitBed(-13, true),
        { inst: 'inst_gong', bars: ['X...............', '................', '................', '................', '................', '................', '................', '................'], db: -15, send: 0.3 },
        {
          inst: 'inst_sao', db: -10, send: 0.4, pan: 0.15, release: 0.25, mono: true,
          bars: [
            'A4 - - - D5 - E5 - F#5 - - - . . . .',
            'E5 - - - D5 - - - A4 - - - . . . .',
            'B4 - - - D5 - - - E5 - F#5 - A5 - - -',
            'F#5 - - - - - - - E5 - - - . . . .',
            'F#5 - - - E5 - D5 - B4 - - - D5 - - -',
            'D5 - - - E5 - F#5 - A5 - - - B5 - A5 -',
            'F#5 - - - E5 - - - D5 - - - B4 - - -',
            'A4 - - - - - - - - - - - . . . .'
          ]
        }
      ]
    }
  ]
};

// "Tất Niên Lăng Tiêu", nhạc trận chương 11 tới 15 (Mùa 2 Thiên Đình tất niên)
// Rê trưởng ngũ cung (Rê Mi Fa# La Si), 132 BPM. Không khí tiệc tất niên trên Điện Lăng Tiêu pha đội lân ngày Tết: trống lân
// "tùng tùng cắc", chập chõa đáp phách, phách giữ nhịp sau, kick và 808 giữ lực của nhạc trận; đàn tranh rải hợp âm trưởng.
// Đoạn B kèn bầu thổi giai điệu hội, cồng mở đoạn; sau tuyệt kỹ đầu tiên thêm hi-hat dồn và chập chõa dày (lớp 'hi').
const tnRoots = ['D2', 'D2', 'B1', 'A1', 'G1', 'A1', 'D2', 'D2'];
const tnLoop: Record<string, string> = {
  D2: 'D4 . A4 . D5 . F#5 . A5 . F#5 . D5 . A4 .',
  B1: 'B3 . F#4 . B4 . D5 . F#5 . D5 . B4 . F#4 .',
  A1: 'A3 . E4 . A4 . B4 . E5 . B4 . A4 . E4 .',
  G1: 'G3 . D4 . G4 . B4 . D5 . B4 . G4 . D4 .'
};
const TN_KICK = 'X.....x...X.....';
const tnDrums = (fill: boolean): PartDef[] => [
  { inst: 'inst_taiko', bars: ['X.x.X...X.x.X.x.', 'X.x.X...X.x.X...', 'X.x.X...X.x.X.x.', fill ? 'X.x.X.x.XxXxXXXX' : 'X.x.X...X.x.X.x.'], db: -6, send: 0.15 },
  { inst: 'inst_kick', bars: [TN_KICK], db: -5 },
  { inst: 'inst_wood', bars: ['....x.......x...'], db: -12, pan: -0.3, send: 0.1 },
  { inst: 'inst_chap', bars: ['....X.......X...', '....X.......X..x'], db: -15, pan: 0.2, send: 0.15 },
  { inst: 'inst_hat', bars: ['x.x.x.x.x.x.x.x.'], db: -17, pan: 0.25 },
  { inst: 'inst_hat', bars: ['xxx.x.xxx.x.xxxx'], db: -19, pan: -0.25, layer: 'hi' },
  { inst: 'inst_chap', bars: ['X...X...X...X...'], db: -19, pan: -0.2, layer: 'hi' }
];
const TATNIEN: SongDef = {
  bpm: 132,
  sections: [
    {
      bars: 8,
      parts: [
        ...tnDrums(true),
        { inst: 'inst_bass', bars: tnRoots.map(r => rhythm(TN_KICK, r)), db: -5, mono: true },
        { inst: 'pluck', bars: tnRoots.map(r => tnLoop[r]!), db: -10, send: 0.25, pan: -0.15 }
      ]
    },
    {
      bars: 8,
      parts: [
        ...tnDrums(true),
        { inst: 'inst_gong', bars: ['X...............', '................', '................', '................', '................', '................', '................', '................'], db: -14, send: 0.2 },
        { inst: 'inst_bass', bars: tnRoots.map(r => rhythm(TN_KICK, r)), db: -5, mono: true },
        { inst: 'pluck', bars: tnRoots.map(r => tnLoop[r]!), db: -13, send: 0.25, pan: -0.15 },
        {
          inst: 'inst_kenbau', db: -12, send: 0.28, pan: 0.15, release: 0.1, mono: true,
          bars: [
            'D5 - - - F#5 - A5 - B5 - A5 - F#5 - - -',
            'E5 - D5 - E5 - F#5 - A5 - - - . . . .',
            'B5 - - - A5 - F#5 - A5 - - - F#5 - E5 -',
            'E5 - - - - - - - . . . . . . . .',
            'D5 - E5 - D5 - B4 - D5 - - - E5 - F#5 -',
            'A5 - - - B5 - A5 - F#5 - E5 - . . . .',
            'F#5 - A5 - D6 - - - B5 - A5 - F#5 - - -',
            'D5 - - - - - - - - - - - . . . .'
          ]
        }
      ]
    }
  ]
};

// Biên dịch bài thành danh sách nốt theo ô

interface NoteEv { part: number; inst: SoundId; rate: number; vel: number; steps: number }
interface Compiled {
  stepSec: number;
  swing: number;
  bed?: { inst: SoundId; db: number };
  parts: { db: number; pan: number; send: number; release: number; layer?: 'hi'; mono: boolean }[];
  /** sections[i][step] = các nốt bắt đầu ở ô đó. */
  sections: NoteEv[][][];
  needs: SoundId[];
}

function compile(song: SongDef): Compiled {
  const parts: Compiled['parts'] = [];
  const needs = new Set<SoundId>();
  if (song.bed) needs.add(song.bed.inst);
  const sections = song.sections.map(sec => {
    const steps: NoteEv[][] = Array.from({ length: sec.bars * 16 }, () => []);
    for (const p of sec.parts) {
      const pi = parts.length;
      parts.push({ db: p.db, pan: p.pan ?? 0, send: p.send ?? 0, release: p.release ?? 0.08, layer: p.layer, mono: p.mono ?? false });
      const held = p.release !== undefined;
      for (let bar = 0; bar < sec.bars; bar++) {
        const src = p.bars[bar % p.bars.length]!;
        const tokens = src.includes(' ') ? src.trim().split(/\s+/) : [...src];
        if (tokens.length !== 16) throw new Error(`Ô nhịp phải đủ 16 nốt: ${src}`);
        tokens.forEach((tk, i) => {
          if (tk === '.' || tk === '-') return;
          let len = 1;
          while (tokens[i + len] === '-') len++;
          const at = bar * 16 + i;
          if (p.inst !== 'pluck' && !BASE[p.inst]) {
            // Trống: chữ cái là lực đánh.
            const vel = tk === 'X' ? 1 : tk === 'x' ? 0.7 : tk === 'o' ? 0.42 : 0.7;
            steps[at]!.push({ part: pi, inst: p.inst, rate: 1, vel, steps: 0 });
            needs.add(p.inst);
            return;
          }
          for (const name of tk.split('+')) {
            const m = midi(name);
            const inst: SoundId = p.inst === 'pluck' ? (m < 63 ? 'inst_pluck_lo' : 'inst_pluck_hi') : p.inst;
            steps[at]!.push({ part: pi, inst, rate: Math.pow(2, (m - BASE[inst]!) / 12), vel: 1, steps: held ? len : 0 });
            needs.add(inst);
          }
        });
      }
    }
    return steps;
  });
  return { stepSec: 60 / song.bpm / 4, swing: song.swing ?? 0, bed: song.bed, parts, sections, needs: [...needs] };
}

export const SONGS: Record<TrackId, Compiled> = { battle: compile(BATTLE), home: compile(HOME), title: compile(TITLE), lofi: compile(LOFI), maze: compile(MAZE), guildwar: compile(GUILDWAR), summit: compile(SUMMIT), tatnien: compile(TATNIEN) };

const dbGain = (db: number) => Math.pow(10, db / 20);
const LOOKAHEAD = 0.12;

/** Một lần phát một bài. Đổi bài thì tạo player mới và cho player cũ nhỏ dần rồi tự dọn. */
export class MusicPlayer {
  readonly out: GainNode;
  private partNodes: GainNode[] = [];
  private lastVoice: ({ src: AudioBufferSourceNode; g: GainNode } | null)[] = [];
  private extra: AudioNode[] = [];
  private bedSrc: AudioBufferSourceNode | null = null;
  private timer: ReturnType<typeof setInterval> | 0 = 0;
  private section = 0;
  private step = 0;
  private next = 0;
  intensity = 0;

  constructor(
    private ctx: AudioContext,
    dest: AudioNode,
    send: AudioNode,
    private get: (id: SoundId) => AudioBuffer | undefined,
    readonly id: TrackId,
    fadeIn = 1.2
  ) {
    const song = SONGS[id];
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(1, ctx.currentTime, fadeIn / 3);
    this.out.connect(dest);
    for (const p of song.parts) {
      const g = ctx.createGain();
      g.gain.value = dbGain(p.db);
      let tail: AudioNode = g;
      if (p.pan && typeof ctx.createStereoPanner === 'function') {
        const pn = ctx.createStereoPanner();
        pn.pan.value = p.pan;
        g.connect(pn);
        tail = pn;
        this.extra.push(pn);
      }
      tail.connect(this.out);
      if (p.send > 0) {
        const s = ctx.createGain();
        s.gain.value = p.send;
        tail.connect(s);
        s.connect(send);
        this.extra.push(s);
      }
      this.partNodes.push(g);
    }
    const bed = song.bed && get(song.bed.inst);
    if (song.bed && bed) {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      g.gain.value = dbGain(song.bed.db);
      src.buffer = bed; src.loop = true;
      src.connect(g); g.connect(this.out);
      src.start();
      this.bedSrc = src;
      this.extra.push(g);
    }
    this.next = ctx.currentTime + 0.08;
    this.timer = setInterval(this.pump, 25);
    this.pump();
  }

  /** Nhỏ dần trong fade giây rồi tháo hết node. */
  stop(fade = 0.8) {
    if (this.timer) clearInterval(this.timer);
    this.timer = 0;
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + fade);
    setTimeout(() => {
      try { this.bedSrc?.stop(); } catch { /* đã dừng */ }
      this.out.disconnect();
      for (const n of [...this.partNodes, ...this.extra]) n.disconnect();
    }, fade * 1000 + 200);
  }

  private pump = () => {
    const song = SONGS[this.id];
    const now = this.ctx.currentTime;
    // Bị treo lâu (tab ẩn, máy giật): bỏ các nốt đã lỡ thay vì xả dồn một cục.
    if (this.next < now - 0.05) this.next = now + 0.02;
    while (this.next < now + LOOKAHEAD) {
      const notes = song.sections[this.section]![this.step]!;
      const swing = this.step % 2 === 1 ? song.swing * song.stepSec : 0;
      for (const n of notes) this.play(n, this.next + swing, song);
      this.next += song.stepSec;
      if (++this.step >= song.sections[this.section]!.length) {
        this.step = 0;
        this.section = (this.section + 1) % song.sections.length;
      }
    }
  };

  private play(n: NoteEv, at: number, song: Compiled) {
    const part = song.parts[n.part]!;
    if (part.layer === 'hi' && this.intensity < 0.5) return;
    const buf = this.get(n.inst);
    if (!buf) return;
    if (part.mono) {
      const prev = this.lastVoice[n.part];
      if (prev) {
        prev.g.gain.cancelScheduledValues(at);
        prev.g.gain.setTargetAtTime(0, at, 0.015);
        try { prev.src.stop(at + 0.1); } catch { /* đã hẹn dừng */ }
      }
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = n.rate;
    const g = this.ctx.createGain();
    g.gain.value = n.vel;
    src.connect(g);
    g.connect(this.partNodes[n.part]!);
    src.start(at);
    if (n.steps > 0) {
      const end = at + n.steps * song.stepSec;
      g.gain.setValueAtTime(n.vel, end);
      g.gain.linearRampToValueAtTime(0, end + part.release);
      src.stop(end + part.release + 0.02);
    }
    src.onended = () => g.disconnect();
    if (part.mono) this.lastVoice[n.part] = { src, g };
  }
}
