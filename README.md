<div align="center">

<img src="media/logo.webp" alt="NANO Loạn Giới" width="420">

**Game thẻ tướng treo máy hài, chạy trên trình duyệt, Android và iOS.**

[Tiếng Việt](#tiếng-việt) | [English](#english) | [KIEN_THUC.md](KIEN_THUC.md)

</div>

![Màn Nhà, Tướng, chi tiết tướng và Xếp trận](media/man-chinh.webp)

---

# Tiếng Việt

NANO Loạn Giới gom nhân vật Tam Quốc, võ hiệp, Thủy Hử, Tây Du, Phong Thần và cổ tích Việt vào cùng một đội hình. Trư Bát Giới treo máy theo triết lý, Lữ Bố thua trận thì xin chuyển việc sang đội bạn.

Repo này là mã nguồn đầy đủ của game: client, server, trang quản trị, dữ liệu cân bằng và công cụ dựng rig. Mục đích là để người khác đọc, chạy thử và học cách làm.

Toàn bộ cách làm nằm trong [KIEN_THUC.md](KIEN_THUC.md), 35 chương, từ kiến trúc, deploy tới rig, animation, VFX và cân bằng.

## Trận đấu

<img src="media/tran-dau.gif" alt="Trận 5 đấu 5 với các tuyệt kỹ nối tiếp nhau" width="320" align="right">

Mỗi bên tối đa 5 tướng trên lưới 3x3. Tướng tự đánh, người chơi xếp đội, chọn trận pháp và bấm tuyệt kỹ khi đủ nộ.

- Trận là một hàm thuần, 20 bước mỗi giây. Cùng hạt giống và cùng lệnh bấm thì ra cùng kết quả trên mọi máy.
- Client vẽ trận theo sự kiện, server chạy lại đúng hàm đó để kiểm kết quả.
- Xem lại một trận chỉ cần lưu hạt giống, đội hình và danh sách lệnh.
- Có khắc hệ giữa các phe, duyên tướng, Hợp Kích hai người, Linh Thú, boss nhiều pha và luật sân đổi theo ngày.

Mã: [`packages/sim`](packages/sim). Giải thích: chương 23.

<br clear="right">

## Rig và animation

![Tờ mảnh rời của Lữ Bố và atlas sau khi dựng](media/rig-manh-roi.webp)

Tướng là con rối cắt ghép 2D tự viết, không dùng Spine. Mỗi tướng bắt đầu từ một ảnh gồm hình mẫu ráp sẵn và các mảnh rời. Bộ công cụ Python cắt mảnh, khớp từng mảnh vào hình mẫu, vá chỗ bị che, dựng lại vũ khí rồi xuất `atlas.webp` và `rig.json`.

![Một động tác chém trên ba con rối](media/dong-tac.webp)

Mọi con rối dùng chung một bộ xương nên một động tác viết cho người này chạy được trên người khác. Tướng SSR và UR có thêm chuỗi động tác riêng nhiều nhịp. Có sẵn xưởng động tác để kéo khóa trên timeline:

![Xưởng động tác](media/xuong-dong-tac.webp)

Mã: [`tools/rig`](tools/rig), [`apps/game/src/battle/puppet`](apps/game/src/battle/puppet). Giải thích: chương 9 tới 13.

## VFX kỹ năng

| Lữ Bố | Quan Vũ | Tôn Ngộ Không |
|:---:|:---:|:---:|
| ![Tuyệt kỹ Lữ Bố](media/chieu-lu-bo.gif) | ![Tuyệt kỹ Quan Vũ](media/chieu-quan-vu.gif) | ![Định Thân Pháp của Tôn Ngộ Không](media/chieu-ton-ngo-khong.gif) |
| **Na Tra** | **Thạch Sanh** | **Lữ Bố, trang phục Chú Rể** |
| ![Tuyệt kỹ Na Tra](media/chieu-na-tra.gif) | ![Tuyệt kỹ Thạch Sanh](media/chieu-thach-sanh.gif) | ![Tuyệt kỹ Lữ Bố mặc trang phục Chú Rể](media/chieu-lu-bo-chu-re.gif) |

Texture hiệu ứng đều là ảnh trắng trên nền đen. Lúc chạy, shader tô độ sáng của ảnh theo một dải màu, nên một texture dùng lại được cho nhiều tướng:

![Một texture trắng và ba dải màu](media/to-dai-mau.webp)

Mỗi chiêu là một timeline viết bằng JSON: giây nào ra vệt chém, giây nào nổ, rung máy bao nhiêu. Trang thử cho đổi tướng, mục tiêu, nền, tốc độ và bước từng khung:

![Trang thử VFX](media/xuong-vfx.webp)

Mã: [`apps/game/src/battle/vfx`](apps/game/src/battle/vfx). Giải thích: chương 14 tới 20.

## 90 tướng, 5 phe

10 UR, 29 SSR, 30 SR, 21 R. Viền đỏ là UR, vàng là SSR, tím là SR, xám là R.

<details>
<summary>Xem cả dàn tướng</summary>

![Dàn tướng theo phe](media/dan-tuong.webp)

</details>

Bảng tên, vai trò, tác dụng tuyệt kỹ của từng tướng ở chương 24. Các bước thêm một tướng mới ở chương 25.

## Các chế độ chơi

![Chiến dịch, Tháp Thiên Thư, Giữ Cổng và Săn Boss](media/che-do.webp)

- **Đi một mình:** chiến dịch 15 chương, 450 ải, Tinh Anh, Tháp Thiên Thư, Tháp Phe, Mê Cung, Giữ Cổng, phó bản, Săn Boss, Ải Vô Tận.
- **Với người khác:** Đấu trường 1.000 ghế, Giải Đỉnh Cao, Giải Cân Não, Bang và Bang chiến, Liên Hoan Bang, Chợ Phiên, bạn bè, chat.
- **Động não:** Thử Thách Trận Pháp, rút chốt, câu đố do người chơi tự ra.
- **Nuôi và sưu tầm:** treo máy, chiêu mộ, trang bị, Bảo Vật, Linh Thú, Cộng Hưởng, Khu Tập Thể, trang phục.

![Chiêu Mộ, Thiên Thư Lục, Thử Thách Trận Pháp và Đi Công Tác](media/he-thong.webp)

![Chợ Phiên, Khu Tập Thể, Linh Thú và Xin Xăm](media/them.webp)

## Công nghệ

| Phần | Dùng gì |
|---|---|
| Trận đấu, hiệu ứng | PixiJS 8, GSAP |
| Giao diện | React 19, zustand, Tailwind CSS 4 |
| Build | Vite 8, TypeScript, pnpm workspace |
| Server | Cloudflare Workers, Hono, Durable Objects, D1, KV, R2, Queues |
| Đăng nhập | better-auth |
| App di động | Capacitor 8, PWA |
| Công cụ rig | Python, OpenCV, SciPy |
| Âm thanh | Web Audio, tổng hợp bằng code |
| Kiểm thử | Vitest |

## Cấu trúc repo

```
apps/
  game/       client: trận, giao diện, âm thanh, trang thử, vỏ Android và iOS
  api/        server trên Cloudflare Workers
  admin/      trang quản trị
packages/
  sim/        mô phỏng trận đấu, không phụ thuộc thư viện nào
  data/       tướng, chiêu, ải, kinh tế, sự kiện dạng JSON
  core/       luật ngoài trận: lệnh vào, state mới ra
tools/        dựng rig, texture VFX, đo hiệu năng, deploy
art/          ảnh nguồn của 8 con rối mẫu, một Linh Thú và vài bộ VFX
scripts/      mô phỏng người chơi nhiều ngày, xuất nội dung, chụp màn hình
```

## Chạy thử

Cần Node 22 trở lên và pnpm.

```bash
git clone https://github.com/congluuit/game-nano-loan-gioi.git
cd game-nano-loan-gioi
pnpm install
pnpm dev
```

Mở `http://localhost:5190`. Cách này chạy không cần server, save nằm trong trình duyệt. Thêm `?dev=1` để có panel cấp đồ và mở ải.

Muốn chạy cả server và trang quản trị trên máy, không cần tài khoản Cloudflare:

```bash
pnpm local --admin
```

Vài trang thử nên mở đầu tiên:

| Địa chỉ | Để làm gì |
|---|---|
| `/vfx.html?hero=quan_vu` | Xem và chỉnh hiệu ứng chiêu |
| `/anims.html` | Soát từng khung động tác |
| `/src/anim-lab/index.html?hero=lu_bo&anim=lu_bo_sweep` | Sửa khóa animation trên timeline |
| `/summon.html` | Màn mở thẻ |
| `/perf.html` | Đo hiệu năng |

Kiểm tra mã:

```bash
pnpm typecheck
pnpm -r test
```

## Deploy

Client và API đi chung một Cloudflare Worker, trang quản trị nằm trên Pages. ID và tên miền trong repo là chuỗi giữ chỗ dạng `THAY_BANG_...` và `example.com`, bạn thay bằng của mình trước khi chạy `pnpm deploy:prod`. Các bước đầy đủ ở chương 6, bản Android và iOS ở chương 7.

## Giấy phép

Mã nguồn và hình ảnh trong repo theo giấy phép [MIT](LICENSE). Bạn được dùng lại, sửa và phát hành, chỉ cần giữ dòng bản quyền.

Font chữ theo SIL Open Font License 1.1, chi tiết ở [`apps/game/public/ui/fonts`](apps/game/public/ui/fonts).

---

# English

NANO Loạn Giới ("NANO Chaos Realms") is a comedy idle hero-collector for browsers, Android and iOS. It puts characters from Romance of the Three Kingdoms, wuxia fiction, Water Margin, Journey to the West, Investiture of the Gods and Vietnamese folk tales into the same squad.

This repo holds the full source: client, server, admin panel, balance data and the rigging tools. It is published so other people can read it, run it and learn from it. In-game text is Vietnamese.

The detailed guide, [KIEN_THUC.md](KIEN_THUC.md), has 35 chapters and is written in Vietnamese. The sections below summarize it.

## Combat

Each side fields up to five heroes on a 3x3 grid. Heroes fight on their own. The player picks the lineup and formation, and fires ultimates when the rage bar fills.

- A battle is a pure function that runs at 20 steps per second. The same seed and inputs give the same result on every machine.
- The client draws the event stream. The server runs the same function again to verify the result.
- A replay needs only the seed, the lineups and the input list.
- On top of that sit faction counters, hero bonds, two-hero combo attacks, pets, multi-phase bosses and arena rules that change by day.

Code: [`packages/sim`](packages/sim). Guide: chapter 23.

## Rigs and animation

Heroes are 2D cut-out puppets driven by a custom runtime, with no Spine dependency. Each one starts as a single sheet holding an assembled reference pose and the loose parts. Python tools cut the parts, align them to the reference, fill the areas hidden behind other parts, rebuild the weapon, then export `atlas.webp` and `rig.json`.

All puppets share one skeleton, so an animation written for one hero plays on the others. SSR and UR heroes also get their own multi-beat attack chains. The animation lab at `/src/anim-lab/index.html` edits keys on a timeline.

Code: [`tools/rig`](tools/rig), [`apps/game/src/battle/puppet`](apps/game/src/battle/puppet). Guide: chapters 9 to 13.

## Skill VFX

Effect textures are white on black. A shader maps their brightness to a color ramp at runtime, so one texture serves many heroes. Each skill is a JSON timeline that says when the slash trail, the impact and the camera shake happen. The lab at `/vfx.html` swaps heroes, targets, backgrounds and speed, and steps frame by frame.

Code: [`apps/game/src/battle/vfx`](apps/game/src/battle/vfx). Guide: chapters 14 to 20.

## Content

- 90 heroes in five factions: 10 UR, 29 SSR, 30 SR, 21 R
- A 15-chapter campaign with 450 stages, plus elite stages, towers, a weekly maze, gate defense, dungeons, bosses and an endless mode
- A 1,000-seat arena ladder, tournaments, guilds, guild wars, a raiding market, friends and chat
- Formation puzzles, pin-pull puzzles and player-made puzzles
- Idle rewards, summoning, gear, artifacts, pets, dorms and costumes

## Tech stack

| Part | Built with |
|---|---|
| Combat and effects | PixiJS 8, GSAP |
| UI | React 19, zustand, Tailwind CSS 4 |
| Build | Vite 8, TypeScript, pnpm workspace |
| Server | Cloudflare Workers, Hono, Durable Objects, D1, KV, R2, Queues |
| Auth | better-auth |
| Mobile | Capacitor 8, PWA |
| Rig tools | Python, OpenCV, SciPy |
| Audio | Web Audio, synthesized in code |
| Tests | Vitest |

## Repo layout

| Path | Contents |
|---|---|
| `apps/game` | Client: combat, UI, audio, lab pages, Android and iOS shells |
| `apps/api` | Server on Cloudflare Workers |
| `apps/admin` | Admin panel |
| `packages/sim` | Battle simulation with no runtime dependencies |
| `packages/data` | Heroes, skills, stages, economy and events as JSON |
| `packages/core` | Rules outside combat: a command goes in, a new state comes out |
| `tools` | Rigging, VFX textures, performance measurement, deploy |
| `art` | Source sheets for 8 sample puppets, one pet and a few VFX sets |
| `scripts` | Multi-day player simulation, content publishing, screenshots |

## Run it

You need Node 22 or later and pnpm.

```bash
git clone https://github.com/congluuit/game-nano-loan-gioi.git
cd game-nano-loan-gioi
pnpm install
pnpm dev
```

Open `http://localhost:5190`. This mode needs no server and keeps the save in your browser. Add `?dev=1` for a panel that grants items and unlocks stages.

To run the server and admin panel locally, without a Cloudflare account:

```bash
pnpm local --admin
```

To check the code:

```bash
pnpm typecheck
pnpm -r test
```

## Deploy

The client and API ship as one Cloudflare Worker. The admin panel runs on Pages. IDs and domains in this repo are placeholders (`THAY_BANG_...` means "replace with", plus `example.com`). Fill in your own, then run `pnpm deploy:prod`. Chapter 6 lists every step, and chapter 7 covers Android and iOS.

## License

Code and art in this repo are released under the [MIT License](LICENSE). You can reuse, modify and ship them as long as you keep the copyright notice.

Fonts are under the SIL Open Font License 1.1. See [`apps/game/public/ui/fonts`](apps/game/public/ui/fonts).
