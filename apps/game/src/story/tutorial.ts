// Kịch bản tutorial người mới: trận đầu, xếp trận, nhận treo máy, nâng tướng.
// Mỗi bước đang chờ người chơi làm có nút Bỏ qua cạnh chữ nhắc (bỏ bước này hoặc tắt cả hướng dẫn), người chơi vẫn bấm chỗ khác
// được; rời màn của bước thì có chip nhắc quay lại (TutorialHost.tsx).
// Từ tutorial mở thẳng ở bước reveal: ba bước quảng cáo giả AD_INTRO_STEPS (ad_open, pin_demo,
// pin_play) bị tutorialSkip của @nxt/core bỏ cố định. Lời ba bước đó giữ lại cho save cũ còn dở và trang thử; mini game rút chốt
// vẫn mở ở màn Nhà như cũ. Tướng trong phòng ở mini game giả định là Lữ Bố, đổi tướng thì sửa thoại bước pin_*.
import { TUTORIAL_REMOVED_STEPS } from '@nxt/core';
import type { TutorialStep } from './types';

/** Ba bước quảng cáo giả cũ (khung quảng cáo, mini game rút chốt). bỏ cố định, giữ id cho save cũ. */
export const AD_INTRO_STEPS: readonly string[] = TUTORIAL_REMOVED_STEPS;

export const TUTORIAL: TutorialStep[] = [
  {
    id: 'ad_open',
    goal: 'Mở app là vào thẳng khung quảng cáo giả: viền quảng cáo, nút X nhỏ không bấm được, chữ "Chơi ngay". Chưa có menu.',
    lines: [
      { who: 'he_thong', text: 'Quảng cáo. Bấm để chơi ngay. Không cần tải.', mood: 'glitch' },
      { who: 'tts', text: 'Chào sếp. Đây là đoạn mini game trong quảng cáo. Thật đấy. Chơi đi.' },
      { who: 'tts', text: 'Khác mấy quảng cáo kia ở chỗ: game này có đoạn này thật.' }
    ],
    await: { kind: 'read' }
  },
  {
    id: 'pin_demo',
    goal: 'Màn 01 chạy adDemo: bàn tay giả rút chốt dung nham, dung nham đổ xuống tướng. Người chơi chỉ xem.',
    lines: [
      { who: 'tts', text: 'Trước tiên, xem quảng cáo chơi mẫu một lần.' }
    ],
    await: { kind: 'minigame', mode: 'pin', level: '01', demo: true },
    after: [
      { who: 'lu_bo', text: 'Ai rút chốt kiểu đó? Dung nham đổ hết lên đầu tôi rồi!', mood: 'shout' },
      { who: 'tts', text: 'Quảng cáo nào cũng chơi dở cố ý, để sếp nghĩ mình giỏi hơn.' },
      { who: 'tts', text: 'Mà sếp giỏi hơn thật. Thử đi ạ.' }
    ]
  },
  {
    id: 'pin_play',
    goal: 'Người chơi tự chơi màn 01. Thua thì hiện thoại theo lý do rồi cho chơi lại, thua 2 lần thì vẫn cho qua.',
    lines: [
      { who: 'lu_bo', text: 'Kéo chốt vàng trước. Chốt đỏ để yên đó giùm tôi.' }
    ],
    hint: 'Kéo chốt để vàng rơi xuống tướng',
    highlight: 'minigame-pin',
    await: { kind: 'minigame', mode: 'pin', level: '01' },
    after: [
      { who: 'lu_bo', text: 'Vàng đây rồi. Không phải quảng cáo láo. Lữ Bố thật.' },
      { who: 'tts', text: 'Sếp vừa làm được điều quảng cáo không làm được: thắng.' }
    ],
    loseBy: {
      lava: [{ who: 'lu_bo', text: 'Lại dung nham. Sếp đang diễn lại quảng cáo đấy à?' }],
      eaten: [{ who: 'tts', text: 'Chốt Rút ăn mất vàng rồi. Đổi đường cho vàng trước ạ.' }],
      crushed: [{ who: 'lu_bo', text: 'Đá rơi trúng tôi. Lỗi hiển thị không đỡ được đá đâu.' }],
      not_enough: [{ who: 'tts', text: 'Vàng về ít quá. Thử thứ tự chốt khác xem ạ.' }],
      stuck: [{ who: 'tts', text: 'Vàng kẹt giữa đường. Còn chốt nào chưa rút không ạ?' }]
    },
    afterLose: [
      { who: 'tts', text: 'Không sao. Quảng cáo thật còn thua nhiều hơn. Thử lại nhé.' }
    ],
    passAfterLosses: 2
  },
  {
    id: 'reveal',
    goal: 'Bước mở đầu của tutorial: người chơi vừa chọn máy chủ và xưng danh, màn Nhà hiện dần từ nền mực. Giới thiệu tiền đề và vai người chơi. Không nhắc quảng cáo hay rút chốt vì người mới không còn xem đoạn đó.',
    lines: [
      { who: 'he_thong', text: 'Hồ sơ GM tập sự: đã lập. Chào mừng tới Thiên Thư.' },
      { who: 'tts', text: 'Chào sếp, em là Thực Tập Sinh. Hôm qua em lỡ bấm nút gộp server.' },
      { who: 'tts', text: 'Giờ mọi truyện đổ vào nhau. Tào Tháo đang ở Hoa Quả Sơn.' },
      { who: 'tts', text: 'Sếp được tuyển qua tin: việc nhẹ lương cao, chỉ cần treo máy.' },
      { who: 'tts', text: 'Phần treo máy là thật. Phần việc nhẹ thì em không chắc.' },
      { who: 'tts', text: 'Thôi, vào việc luôn ạ. Ngày đầu đi làm mà ngồi đọc nội quy thì phí.' }
    ],
    await: { kind: 'read' }
  },
  {
    id: 'first_battle',
    goal: 'Vào ải 1-1 với hai tướng khởi đầu (Bát Giới, Võ Tòng) cộng ba tướng khách cốt truyện (Lữ Bố, Gia Cát Lượng, Lưu Bị; packages/data newbie.json). Cảnh c1_intro, c1_guest_join chiếu trước trận. Ải 1-1 cân bằng để thắng chắc.',
    lines: [
      { who: 'tts', text: 'Trận đầu tiên. Đội xếp sẵn, có khách mời đánh giúp. Sếp chỉ cần xem.' },
      { who: 'tts', text: 'Tướng tự đánh. Đầy nộ thì tự tung tuyệt kỹ. Sếp cứ ngồi xem.' }
    ],
    hint: 'Bấm nút Ải',
    highlight: 'battle-start',
    await: { kind: 'battle', stage: '1-1' },
    after: [
      { who: 'tts', text: 'Thắng rồi! Sếp thấy không, không bấm gì cũng thắng.' },
      { who: 'tts', text: 'Nhưng ải sau khó hơn. Phải biết xếp trận.' }
    ],
    afterLose: [
      { who: 'tts', text: 'Thua ải đầu là chuyện hiếm. Em ghi lỗi rồi, sếp đánh lại nhé.' }
    ]
  },
  {
    id: 'formation_place',
    goal: 'Mở màn Xếp trận. Dạy hàng trước, hàng sau: đổi chỗ một tướng. Save mới có hai tướng khởi đầu đứng sẵn trên sân (newbie.json lineup), dải dưới không còn ai để đặt nên bước này dạy chạm tướng trên sân rồi chạm ô khác. Khách không hiện ở đây.',
    lines: [
      { who: 'tts', text: 'Đây là màn xếp trận. Mọi quyết định của sếp nằm ở đây.' },
      { who: 'tts', text: 'Đội chính thức mới có hai người, đứng sẵn. Khách mời tự vào ô trống.' },
      { who: 'tts', text: 'Hàng trước chịu đòn, hàng sau an toàn. Tướng máu trâu đứng trước.' },
      { who: 'tru_bat_gioi', text: 'Cho tôi đứng trước. Không phải dũng cảm, lười đi ra sau thôi.' },
      { who: 'tts', text: 'Thử đổi chỗ Võ Tòng xem. Chạm anh ấy, rồi chạm một ô khác.' }
    ],
    hint: 'Chạm Võ Tòng rồi chạm một ô trống',
    highlight: 'formation-grid',
    await: { kind: 'formation', action: 'place' }
  },
  {
    id: 'formation_lit',
    goal: 'Giới thiệu trận pháp bằng lời (luồng người mới chỉ có hai tướng nên chưa xếp được Trường Xà Trận). Giữ id bước để save đang dở ở bước này vẫn chạy tiếp.',
    lines: [
      { who: 'tts', text: 'Xếp ba tướng một hàng ngang là thành Trường Xà Trận. Cả đội nhanh hơn.' },
      { who: 'gia_cat_luong', text: 'Trận pháp sáng lên là có hiệu lực. Đủ người rồi tôi tính cho.' },
      { who: 'tts', text: 'Giờ mới hai người thì chưa xếp được. Tuyển thêm rồi quay lại thử nhé.' }
    ],
    await: { kind: 'read' }
  },
  {
    id: 'formation_confirm',
    goal: 'Lưu đội hình rồi đánh ải 1-2 để người chơi thấy xếp khác thì đánh khác.',
    lines: [
      { who: 'tts', text: 'Xong thì lưu lại. Ra trận thử ải 1-2 nhé.' }
    ],
    hint: 'Bấm Lưu',
    highlight: 'formation-save',
    await: { kind: 'formation', action: 'confirm' }
  },
  {
    id: 'second_battle',
    goal: 'Đánh ải 1-2 với đội vừa xếp.',
    lines: [],
    hint: 'Bấm nút Ải',
    highlight: 'battle-start',
    await: { kind: 'battle', stage: '1-2' },
    after: [
      { who: 'lu_bo', text: 'Thấy chưa sếp? Xếp đúng chỗ, tôi đánh như lương gấp đôi.' }
    ],
    afterLose: [
      { who: 'tts', text: 'Chưa sao. Sếp đổi chỗ vài tướng rồi đánh lại ạ.' }
    ]
  },
  {
    id: 'idle_claim',
    goal: 'Về màn Nhà, nhận rương treo máy. Lần đầu tặng sẵn khoảng 2 giờ treo máy để rương không trống.',
    lines: [
      { who: 'tts', text: 'Giờ tới phần quan trọng nhất của công việc: treo máy.' },
      { who: 'tru_bat_gioi', text: 'Chuyên môn của tôi đây. Sếp tắt máy, tướng vẫn đánh, vàng vẫn về.' },
      { who: 'tts', text: 'Quay lại là nhận rương. Đầy tối đa 12 giờ, sếp nhớ ghé thường xuyên.' }
    ],
    hint: 'Bấm rương treo máy',
    highlight: 'idle-chest',
    await: { kind: 'idle', action: 'claim' },
    after: [
      { who: 'he_thong', text: 'Đã nhận vàng và kinh nghiệm. Lương tháng đầu: đã trả.' }
    ]
  },
  {
    id: 'hero_levelup',
    goal: 'Dạy nâng tướng ngay sau khi nhận rương (vòng treo máy, nâng tướng, đánh ải). Đo với save mới: không nâng thì ải 1-7 thắng khoảng 25%, ải 1-9 gần như không thắng; nâng đều hai tướng bằng vàng, kinh nghiệm có sẵn là qua hết tới 1-10. Làm sáng thẻ Tướng ở thanh đáy màn Nhà, rồi thẻ tướng đầu lưới, rồi nút Lên cấp ở màn chi tiết.',
    lines: [
      { who: 'tts', text: 'Vàng với kinh nghiệm vừa nhận là để nâng tướng, không phải để ngắm.' },
      { who: 'vo_tong', text: 'Ải sau đánh đau lắm. Cho tôi lên cấp rồi hãy đẩy ra trận.' },
      { who: 'tts', text: 'Vào màn Tướng, chạm một tướng, bấm Lên cấp. Giữ nút là lên liên tục.' }
    ],
    hint: 'Chạm Tướng ở thanh đáy',
    targets: [
      { id: '[data-testid="hd-levelup"]', hint: 'Bấm Lên cấp' },
      { id: '[data-testid="heroes-grid"] [data-testid^="hero-"]', hint: 'Chạm một tướng' },
      { id: '[data-testid="to-heroes"]', hint: 'Chạm Tướng ở thanh đáy' }
    ],
    screens: ['home', 'heroes', 'hero_detail'],
    await: { kind: 'hero', action: 'level_up' },
    after: [
      { who: 'tts', text: 'Lên cấp là lực chiến tăng. Thua ải nào thì quay lại đây nâng tiếp.' },
      { who: 'tru_bat_gioi', text: 'Nhớ nâng cả tôi. Tôi đứng trước, ăn đòn nhiều nhất đấy.' },
      { who: 'tts', text: 'Hết hướng dẫn rồi ạ. Cứ treo máy, nhận rương, nâng tướng, rồi đánh ải.' },
      { who: 'tts', text: 'Qua ải 1-4 là mở Miếu Chiêu Mộ. Lượt đầu ở đó chắc ra SSR.' },
      { who: 'tts', text: 'À, ở Nhà có mini game rút chốt chơi mỗi ngày. Đúng như quảng cáo.' }
    ]
  }
];

/** Bước đầu theo nhóm thử nghiệm tutorial: skip là tutorialSkip của biến thể (@nxt/core net-experiments.ts). */
export function firstTutorialStep(skip: readonly string[]): TutorialStep {
  return TUTORIAL.find(s => !skip.includes(s.id)) ?? TUTORIAL[0]!;
}

/** Bước kế sau id, bỏ các bước trong skip. Bước đang dở dù bị skip vẫn chạy hết (tải lại giữa chừng, nhóm tải về muộn). */
export function nextTutorialStep(id: string, skip: readonly string[]): TutorialStep | undefined {
  const i = TUTORIAL.findIndex(s => s.id === id);
  return TUTORIAL.slice(i + 1).find(s => !skip.includes(s.id));
}
