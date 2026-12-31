# Kiến thức làm game NANO Loạn Giới

Tài liệu này ghi lại cách dựng toàn bộ game: kiến trúc, deploy, rig và animation của tướng, VFX kỹ năng, âm thanh, luật trận, 90 tướng hiện có, các chế độ chơi và giao diện. Mỗi chương nói lý do chọn cách làm, file nào chứa phần đó và các bước để tự làm lại hoặc làm thêm.

Đọc theo việc bạn cần:

| Bạn muốn | Đọc |
|---|---|
| Chạy thử game trên máy | Chương 5 |
| Đưa game lên mạng | Chương 6, 7 |
| Hiểu client và server chia việc thế nào | Chương 3, 4, 23 |
| Làm nhân vật 2D cử động mà không cần Spine | Chương 9, 10, 11 |
| Làm hiệu ứng chiêu | Chương 14 tới 18 |
| Thêm một tướng mới từ đầu tới cuối | Chương 25 |
| Cân bằng kinh tế, gacha, treo máy | Chương 26 |
| Thêm một màn hoặc một mini game | Chương 31, 32 |

Đường dẫn trong bài tính từ gốc repo. Số liệu cân bằng đổi theo dữ liệu, khi hai bên lệch thì tin file JSON.

## Mục lục

**Nền tảng**

- [1. Techstack](#1-techstack)
- [2. Bản đồ mã nguồn](#2-bản-đồ-mã-nguồn)
- [3. Kiến trúc dữ liệu và lệnh](#3-kiến-trúc-dữ-liệu-và-lệnh)
- [4. Backend trên Cloudflare](#4-backend-trên-cloudflare)
- [5. Chạy cục bộ](#5-chạy-cục-bộ)
- [6. Deploy](#6-deploy)
- [7. Bản Android, iOS và PWA](#7-bản-android-ios-và-pwa)
- [8. Kiểm thử và mô phỏng](#8-kiểm-thử-và-mô-phỏng)

**Tướng và animation**

- [9. Rig tướng: rối cắt ghép](#9-rig-tướng-rối-cắt-ghép)
- [10. Pipeline từ ảnh nguồn tới rig](#10-pipeline-từ-ảnh-nguồn-tới-rig)
- [11. Animation](#11-animation)
- [12. Linh Thú](#12-linh-thú)
- [13. Trang thử rig và động tác](#13-trang-thử-rig-và-động-tác)

**VFX và âm thanh**

- [14. VFX kỹ năng: ý tưởng và kiến trúc](#14-vfx-kỹ-năng-ý-tưởng-và-kiến-trúc)
- [15. Texture trắng tô dải màu](#15-texture-trắng-tô-dải-màu)
- [16. Timeline kỹ năng dạng dữ liệu](#16-timeline-kỹ-năng-dạng-dữ-liệu)
- [17. Hiệu ứng viết riêng](#17-hiệu-ứng-viết-riêng)
- [18. Chiêu Siêu Việt, Hợp Kích và điện ảnh](#18-chiêu-siêu-việt-hợp-kích-và-điện-ảnh)
- [19. Sân đấu và cảm giác đòn đánh](#19-sân-đấu-và-cảm-giác-đòn-đánh)
- [20. Ngân sách hiệu năng VFX](#20-ngân-sách-hiệu-năng-vfx)
- [21. Âm thanh](#21-âm-thanh)
- [22. Trang thử VFX](#22-trang-thử-vfx)

**Cơ chế game**

- [23. Trận đấu: mô phỏng tất định](#23-trận-đấu-mô-phỏng-tất-định)
- [24. Bộ tướng hiện có](#24-bộ-tướng-hiện-có)
- [25. Cách thêm một tướng mới](#25-cách-thêm-một-tướng-mới)
- [26. Nuôi tướng và kinh tế](#26-nuôi-tướng-và-kinh-tế)
- [27. Chế độ chơi](#27-chế-độ-chơi)
- [28. Sự kiện và live-ops](#28-sự-kiện-và-live-ops)
- [29. Câu chuyện, hài hước và hướng dẫn người mới](#29-câu-chuyện-hài-hước-và-hướng-dẫn-người-mới)

**Giao diện và mở rộng**

- [30. Giao diện: DOM trên canvas](#30-giao-diện-dom-trên-canvas)
- [31. Hệ thiết kế Sơn Thủy](#31-hệ-thiết-kế-sơn-thủy)
- [32. Mini game](#32-mini-game)
- [33. Hiệu năng tổng thể](#33-hiệu-năng-tổng-thể)
- [34. Đa ngôn ngữ, khả năng tiếp cận và thiết bị](#34-đa-ngôn-ngữ-khả-năng-tiếp-cận-và-thiết-bị)
- [35. Hướng phát triển thêm](#35-hướng-phát-triển-thêm)

## 1. Techstack
Cả dự án là một monorepo TypeScript. Luật game, dữ liệu, giao diện, server và trang quản trị dùng chung kiểu và chung code. Lý do chính là server phải chạy lại đúng những gì máy người chơi đã chạy, từ phép cộng vàng tới từng nhịp trong trận đấu. Nếu hai bên viết bằng hai ngôn ngữ thì mỗi lần đổi luật phải sửa hai nơi và rất dễ lệch.

### 1.1 Bảng công nghệ
Phiên bản dưới đây là bản đã khóa trong `pnpm-lock.yaml`.

| Nhóm | Thư viện | Phiên bản | Dùng để làm gì |
|---|---|---|---|
| Ngôn ngữ | typescript | 5.9.3 | Toàn bộ mã nguồn, bật `strict` và `noUncheckedIndexedAccess` |
| Quản lý gói | pnpm | 12.14.0 | Workspace cho `apps/*` và `packages/*`, khai ở `packageManager` |
| Chạy script | tsx | 4.23.15 | Chạy thẳng file `.ts` trong `scripts/`, không cần build |
| Dựng hình | pixi.js, pixi-filters | 8.22.0, 6.1.5 | Sân trận, màn mở thẻ, hiệu ứng, con rối nhân vật |
| Chuyển động | gsap | 3.15.0 | Timeline cho nghi thức, thẻ bài, chữ, camera |
| Giao diện | react, react-dom | 19.3.1 | Mọi màn ngoài sân trận: Nhà, Tướng, Cửa hàng, Bang |
| Trạng thái | zustand | 5.0.16 | Store ở máy, giữ state người chơi và màn đang mở |
| CSS | tailwindcss | 4.3.3 | Lớp tiện ích, đi cùng CSS riêng của game |
| Build web | vite | 8.3.5 | Dev server và bản build, cả game lẫn admin |
| PWA | vite-plugin-pwa, workbox-window | 2.0.0, 7.4.1 | Service worker, cài lên màn hình chính, cập nhật bản mới |
| Vỏ native | @capacitor/core, cli | 8.6.0 | Đóng gói web thành app Android và iOS |
| Dịch vụ native | @revenuecat/purchases-capacitor, @capacitor-community/admob, @capacitor/push-notifications | 14.0.0, 8.3.0, 8.1.3 | Mua gói, quảng cáo có thưởng, thông báo |
| API | hono | 4.13.16 | Router cho Worker |
| Đăng nhập | better-auth | 1.7.15 | Phiên, tài khoản, chạy thẳng trên D1 |
| Mật mã | jose | 6.2.15 | Kiểm và ký JWT (Access, OAuth, FCM) |
| Triển khai | wrangler | 4.156.2 | Chạy Worker cục bộ, migration, deploy |
| Test | vitest | 5.0.5 | Test của mọi gói |

Hạ tầng server là Cloudflare Workers với Durable Objects, D1, KV, R2, Queues và Analytics Engine. Chương 4 nói từng món.

### 1.2 Vì sao chọn
**PixiJS cho sân trận, React cho phần còn lại.** Game idle đội hình có rất nhiều màn dạng danh sách, bảng, tab, hộp thoại. DOM làm việc đó tốt hơn canvas: chữ sắc nét, cuộn mượt, có sẵn bàn phím và trình đọc màn hình. Pixi chỉ nhận phần cần vẽ dày: trận đấu và nghi thức mở thẻ. Cái giá là hai hệ thống tọa độ và hai vòng đời phải khớp nhau, nên mỗi màn có Pixi đều phải tự dọn khi rời màn.

**Cloudflare cho server.** Mỗi người chơi là một Durable Object, tức một đơn vị chạy tuần tự có SQLite riêng. Hai lệnh gửi cùng lúc của một người không bao giờ chen vào nhau, nên không cần khóa hay transaction phân tán. Đổi lại, truy vấn ngang nhiều người phải đi qua D1 hoặc một object tổng hợp riêng.

**Gói nội bộ không có bước build.** `packages/sim`, `packages/data`, `packages/core` export thẳng `./src/index.ts`. Sửa luật là thấy ngay ở game, test và Worker. Đổi lại mọi nơi dùng phải hiểu TypeScript (Vite, wrangler và tsx đều hiểu).

### 1.3 Thứ đã cân nhắc mà không chọn
| Lựa chọn | Vì sao bỏ |
|---|---|
| Runtime xương 2D thương mại kiểu Spine | Cần license editor cho người dùng runtime. Dự án tự viết hệ rối cắt ghép: mỗi nhân vật là vài mảnh ảnh gắn vào xương, animation là khóa thời gian trong mã |
| Phaser 4 | Framework trọn gói có scene, input, loader riêng. Ở đây phần lớn màn là DOM nên chỉ cần lớp vẽ |
| Godot xuất web | Editor và particle tốt, build native thật. Nhưng giao diện nhiều chữ làm bằng DOM nhanh hơn, và khó dùng chung mã luật với server TypeScript |
| ORM cho D1 | better-auth nhận thẳng D1, các bảng còn lại viết SQL tay trong `apps/api/migrations` là đủ |
| Tin kết quả trận do máy gửi lên | Quá dễ sửa. Trận chạy lại được ở server nên không cần tin |

## 2. Bản đồ mã nguồn
### 2.1 Cây thư mục
```
apps/
  game/                 Game: React, Pixi, PWA, vỏ native
    src/app/            App.tsx, store.ts, screens/, components/, home/
    src/battle/         Sân trận Pixi, con rối, hiệu ứng, camera
    src/net/            Hàng đợi lệnh, client API, bản giả (mock) từng tính năng
    src/summon/         Nghi thức mở thẻ
    src/audio/          Tiếng động và nhạc
    src/story/          Hội thoại, hướng dẫn người mới
    src/platform/       Quảng cáo, mua hàng, push, vỏ native
    src/pwa/            Đăng ký service worker, thanh báo bản mới
    src/assets/         Đổi đường dẫn ảnh sang URL thật
    src/labs/           registry.json: danh sách trang thử
    src/*-lab/          Trang thử riêng: rig, animation, hiệu ứng, giao diện
    public/             ui, rigs, vfx, bg, battle, pets, audio, icons
    build/              pwa.ts, assets.ts: phần cấu hình Vite tách riêng
    android/, ios/      Project native
  api/                  Worker
    src/index.ts        Gắn route, middleware, export Durable Object
    src/objects/        Durable Object và phần lõi thuần của chúng
    src/objects/hooks/  Việc chạy trước và sau mỗi lệnh
    src/routes/         Route theo tính năng
    src/auth/           Khách, mật khẩu, OAuth, phiên
    src/servers/        Nhiều máy chủ, nhân vật, gộp
    migrations/         SQL của D1
  admin/                Trang quản trị React, chạy trên Pages
packages/
  sim/                  Mô phỏng trận đấu tất định
  data/                 Số liệu JSON, chữ, kiểu, công thức
  core/                 Luật kinh tế: state, lệnh, reducer, giao thức mạng
scripts/                simulate-days, screenshots, publish-content, upload-assets
tools/                  launch (chạy và deploy), rig, pet, vfx-tex, audio-skin,
                        i18n, perf, virtual, world
```

### 2.2 Bên trong ba gói dùng chung
**`packages/sim`** nhận hai đội cùng một seed và trả nhật ký trận. `src/battle/core.ts` là vòng lặp chính. Các file cạnh nó chia theo việc: `targeting.ts` chọn mục tiêu, `movement.ts` di chuyển, `effects.ts` sát thương và hồi máu, `status.ts` trạng thái, `kit.ts` bộ chiêu, `waves.ts` trận nhiều sóng, `phases.ts` boss nhiều pha. Gói này không phụ thuộc gì.

**`packages/data`** là số liệu. Mỗi chủ đề có một file JSON và một file `.ts` nạp, đặt kiểu và tính công thức đi kèm. `src/heroes/` là tướng, `src/equipment/` là trang bị, `src/online/` là số của các tính năng mạng, `src/text/` là chữ hiển thị. `server/party-quiz.ts` nằm ngoài `src/` vì chứa đáp án đố vui, chỉ được export qua đường riêng `@nxt/data/party-quiz` để không lọt vào bundle game.

**`packages/core`** là luật kinh tế. Những file nên đọc trước:

| File | Nội dung |
|---|---|
| `src/state.ts` | `PlayerState` và `STATE_VERSION` |
| `src/commands.ts` | Kiểu union `Command`, `ApplyResult`, `CommandResult` |
| `src/apply.ts` | Cửa duy nhất đổi state |
| `src/ctx.ts` | Thứ reducer được phép đọc ngoài state |
| `src/reducers/` | Reducer theo chủ đề |
| `src/features/` | Tính năng đóng gói một file |
| `src/battle.ts` | Dựng lại và kiểm trận |
| `src/authority.ts` | Lệnh nào phải chờ server |
| `src/net.ts` | Giao thức lệnh, băm state, patch |
| `src/migrate.ts` | Nạp save cũ, dọn save hỏng |
| `src/content.ts`, `src/content-bundle.ts` | Nội dung đang dùng, nội dung nạp từ KV |

### 2.3 Luật phụ thuộc
Thứ tự cho phép là một chiều:

```
sim   không phụ thuộc gì
data  dùng sim
core  dùng data, sim
game, api, admin  dùng core, data (game và api dùng thêm sim)
```

Kèm vài luật cứng:

- `sim` và `core` không đọc `Date.now()` hay `Math.random()`. Thời gian và ngẫu nhiên luôn đi vào qua tham số.
- `core` không biết tới trình duyệt, Worker, D1 hay React. Cần dữ liệu từ nơi khác thì nhận qua `ctx.ext`.
- `apps/game` không tự tính thưởng, giá hay điều kiện mở khóa. Màn nào cần số để hiện thì gọi hàm view của `core` (ví dụ `fortuneView`), để điều kiện hiện nút và điều kiện reducer chấp nhận là một.
- `apps/api` không chép lại luật. Route nào đổi state người chơi thì gọi lệnh của `core` qua PlayerActor.

Lỗi hay gặp: viết điều kiện "đủ tiền thì sáng nút" ngay trong component. Vài tuần sau reducer đổi giá, nút vẫn sáng mà bấm vào bị từ chối. Hãy đưa phép tính về hàm view trong `core`.

## 3. Kiến trúc dữ liệu và lệnh
### 3.1 Ý tưởng
Toàn bộ tiến độ của một nhân vật là một object JSON tên `PlayerState`. Muốn đổi nó chỉ có một cách:

```ts
apply(state, cmd, ctx) // { ok: true, state, result } hoặc { ok: false, error }
```

`apply` là hàm thuần: cùng state, cùng lệnh, cùng ctx thì ra cùng kết quả, và không sửa state đầu vào. Bốn nơi khác nhau dùng lại đúng hàm này:

- máy người chơi chạy trước để giao diện phản hồi ngay;
- server chạy lại để ra kết quả chính thức;
- bot trong test chơi hàng chục ngày để đo cân bằng;
- bản không có server chạy hoàn toàn ở máy.

Đánh đổi: state là một khối, nên đọc và ghi cả khối mỗi lệnh. Với kích thước save của game idle thì ổn, còn phần đông dữ liệu (chat, bảng hạng, bang) không nằm trong state người chơi mà ở object riêng.

### 3.2 Một lệnh đi qua apply
Thân `apply` trong `packages/core/src/apply.ts` làm theo thứ tự:

1. Từ chối lệnh sai hình dạng, và lệnh `dev_*` khi `ctx.dev` không bật.
2. `battleGuard`: khi `ctx.strictBattle` bật thì chặn các lệnh nộp thẳng kết quả trận.
3. Việc sang kỳ mới: đổi xu tuần dư thành vàng, dọn sự kiện hết hạn.
4. `route`: chọn reducer theo `cmd.kind`. Nhánh `default` gán lệnh vào kiểu `never`, nên quên một lệnh là lỗi biên dịch.
5. `afterFeatures`: mỗi tính năng có thể xem kết quả lệnh vừa chạy và cộng thêm phần của mình.
6. Tự phân rã trang bị rơi theo cài đặt của người chơi, nhân tiền nếu đang có sự kiện.
7. Đổi kết quả thành danh sách sự kiện (`events.ts`) rồi đưa cho nhiệm vụ, điểm sự kiện, chuỗi nhiệm vụ, thẻ mùa.
8. Phát thư đến hạn.

Nhờ bước 7, reducer không cần biết tới nhiệm vụ. Nó chỉ trả `result`, còn "quay 10 thẻ" hay "tiêu 500 kim cương" được suy ra ở một chỗ.

Một reducer thật, từ `packages/core/src/reducers/savedTeams.ts`:

```ts
export function renameTeam(state: PlayerState, cmd: Extract<Command, { kind: 'rename_team' }>, ctx: Ctx) {
  if (!keyOk(cmd.lineup, ctx)) return fail(`Đội ${String(cmd.lineup)} không có`);
  if (!indexOk(cmd.index)) return fail(`Ô đội ${String(cmd.index)} không hợp lệ`);
  const team = savedTeamsOf(state, cmd.lineup)[cmd.index];
  if (!team) return fail('Ô đội này chưa lưu');
  const name = cleanName(cmd.name, cmd.index);
  if (name === null) return fail(`Tên đội tối đa ${TEAM_NAME_MAX} ký tự`);
  return ok(withSaved(state, cmd.lineup, cmd.index, { ...team, name }), { reward: [], cost: [] });
}
```

Reducer nào cũng theo dáng này: kiểm từng tham số như dữ liệu lạ từ mạng, trả câu lỗi người chơi đọc được, rồi trả state mới. Kiểu TypeScript không bảo vệ server, vì JSON gửi lên có thể là bất cứ thứ gì.

### 3.3 Ctx, ngẫu nhiên và thời gian
`Ctx` là tất cả những gì reducer được đọc ngoài state:

| Trường | Ý nghĩa |
|---|---|
| `now` | Mốc thời gian, mili giây epoch |
| `rng` | Bộ sinh ngẫu nhiên có seed |
| `content` | Số liệu game đang hiệu lực |
| `dev` | Cho chạy lệnh `dev_*` |
| `ad`, `purchase` | Hỏi "đã xem quảng cáo chưa", "đã trả tiền chưa" |
| `strictBattle` | Chỉ nhận thưởng trận qua `submit_battle` |
| `system` | Cho chạy lệnh hệ thống như gửi thư |
| `ext` | Dữ liệu server lấy từ nơi khác: đối thủ, máu boss, bang |

Reducer phải chạy được khi thiếu `ext`, vì bản không có server và bot đều không có nó.

Ngẫu nhiên dùng lớp `Rng` (thuật toán mulberry32) trong `packages/sim/src/rng.ts`, dựng bằng `makeCtx(now, seed)`. `hashSeed` băm vài giá trị thành seed, hợp cho thứ phải ra lại y hệt mà không cần lưu. Kệ hàng dùng cách này: seed băm từ id cửa hàng, kỳ, số lần làm mới và ngày tạo nhân vật, nên mỗi người một kệ khác nhau và tải lại trang không đổi kệ.

Lỗi hay gặp với `rng`: thêm một lần rút ở giữa hàm sẽ dời mọi lần rút phía sau, làm test có seed cố định ra kết quả khác. Điều đó không sai, nhưng hãy cập nhật test có chủ ý.

### 3.4 Thời gian game và mốc 05:00
Ngày game đổi lúc 05:00 giờ Việt Nam, không phải nửa đêm, để người chơi khuya không bị cắt ngang. Hai con số nằm trong dữ liệu: `economy.daily` có `resetHour` là 5 và `utcOffsetHours` là 7. Mọi phép tính ngày đi qua `packages/data/src/game-time.ts`:

| Hàm | Trả về |
|---|---|
| `gameDayKey(now, daily)` | Ngày game dạng `YYYY-MM-DD` |
| `gameDayStart(day, daily)` | Mốc mili giây bắt đầu ngày đó |
| `msIntoGameDay(now, daily)` | Đã qua bao lâu từ mốc reset |
| `gameWeekKey(now, daily)` | Thứ Hai đầu tuần game |

Trong `core`, `dayKey(now, content.economy.daily)` là cách gọi thường dùng. Reset ngày là một lệnh (`daily_reset`). Máy gửi khi mở game, còn server tự chạy nó trước lệnh đầu tiên của ngày mới, phòng khi máy không gửi.

Đừng dùng `new Date().getDay()` hay múi giờ của máy để tính lịch. Người chơi ở nước ngoài và Worker chạy giờ UTC sẽ ra ngày khác.

### 3.5 Save: migrate và normalize
`STATE_VERSION` hiện là 19. Khi nạp save, `migrate(raw, now)` trong `packages/core/src/migrate.ts` nâng save cũ lên từng bước rồi đưa qua bước dọn: lấy `freshState(now)` làm khung, đắp từng nhánh của save vào sau khi lọc số âm, id không còn tồn tại, mảng quá dài. Save hỏng một nhánh thì mất nhánh đó, không mất cả tài khoản.

Quy tắc khi đổi hình dạng state:

- Thêm nhánh tùy chọn (`foo?: FooState`) thì không cần tăng version. Thiếu nhánh nghĩa là chưa có tiến độ.
- Đổi nghĩa hoặc đổi kiểu của nhánh có sẵn thì tăng `STATE_VERSION`, viết bước chuyển và một file test riêng. Xem `packages/core/test/migrate-v19.test.ts`.
- `newerSave(raw)` phát hiện save do bản mới hơn ghi. Server từ chối nạp thay vì cắt bớt, để lúc quay về bản cũ không làm mất dữ liệu.

### 3.6 Nội dung: data trong bản build và bundle trên KV
Số liệu được đóng gói sẵn trong bản build. Ngoài ra server có thể đọc một bundle mới từ KV để đổi giá, sửa sự kiện mà không phải build lại. File JSON chia hai loại trong `packages/data/src/content-files.ts`:

- **Nóng**, đổi được qua KV: `achievements`, `artifacts`, `chests`, `codes`, `company_tasks`, `events`, `holidays`, `login`, `mail`, `pass`, `products`, `quests`, `season`, `shops`, `vip`.
- **Nguội**, gồm mọi thứ còn lại như tướng, chiêu, ải: phải build và deploy.

Lý do chia: đổi số của trận đấu trong lúc máy người chơi vẫn chạy bản cũ sẽ làm hai bên ra trận khác nhau. Bundle mang theo `coldHash`, mã băm phần nguội. Nếu mã này khác bản đang chạy, `checkContentBundle` từ chối cả bundle và server giữ nội dung đóng gói.

Mỗi lệnh gửi lên kèm version nội dung ở máy. Khác server thì server trả mã `content_stale`, máy báo tải lại, lệnh đang chờ vẫn được giữ. Lịch sự kiện đặt tay ở trang admin là lớp riêng, nằm ở khóa KV `live:events` và đắp lên trên qua `setLiveEvents`.

Chữ hiển thị trong `packages/data/src/text/` không nằm trong bundle.

### 3.7 Máy chạy trước, server chạy lại
`apps/game/src/app/store.ts` có hai cửa gửi lệnh:

| Hàm | Khi nào dùng |
|---|---|
| `dispatch(cmd)` | Lệnh có kết quả đoán trước được: nâng cấp, xếp đội, mặc đồ. Giao diện đổi ngay |
| `dispatchAsync(cmd)` | Lệnh có ngẫu nhiên hoặc cần dữ liệu server: mở thẻ, mở rương, vào trận. Chờ kết quả |

Danh sách lệnh phải chờ nằm trong `SERVER_RESOLVED` ở `packages/core/src/authority.ts`. Seed của các lệnh này do server chọn, nên máy không thể biết trước hay thử lại tới khi trúng.

Đường đi của một lệnh `dispatch`:

1. Store chạy `apply` với `now` và `seed` vừa lấy, đổi state trên màn.
2. `apps/game/src/net/sync.ts` ghi lệnh vào hàng đợi trong localStorage kèm `cmdId`, `now`, `seed`.
3. Hàng đợi gửi từng lệnh lên `POST /v1/cmd` với `baseHash`, mã băm của state server đã xác nhận gần nhất.
4. PlayerActor chạy lại lệnh bằng giờ và seed của server, lưu state, trả mã băm mới cùng `patch`. Nếu `baseHash` không khớp hoặc patch không nhỏ hơn state thì trả cả state.
5. Máy cập nhật bản xác nhận. Khác với bản đang hiện thì lấy bản server rồi chạy lại các lệnh còn chờ lên trên.

`stateHash` băm chuỗi JSON đã xếp khóa theo thứ tự, nên hai object cùng nội dung luôn cùng mã. `diffState` thay cả mảng khi mảng đổi, đơn giản hơn so từng phần tử và ít lỗi hơn.

Mạng chập chờn được xử lý bằng `cmdId`. PlayerActor nhớ 200 lệnh gần nhất. Lệnh gửi lại sẽ nhận đúng phản hồi cũ, không trừ tiền hai lần. Gửi lỗi thì chờ 1 giây, rồi gấp đôi, tối đa 30 giây. Lệnh `submit_battle` còn được ghi riêng vào localStorage tới khi server trả lời dứt khoát, vì vé có thể đã trừ lúc mở trận.

Không đặt `VITE_API_URL` khi build hoặc chạy dev thì tầng này tắt và save nằm hoàn toàn ở máy.

### 3.8 Trận đấu và chống gian lận
Trận có người chơi điều khiển đi qua hai lệnh:

1. `start_battle { spec }`: server kiểm điều kiện, chọn seed, mở `state.battle.session` gồm `id`, `spec`, `seed`, hạn nộp.
2. Máy chạy trận bằng `packages/sim` với seed đó, ghi lại những lần người chơi bấm tuyệt kỹ hoặc đổi chế độ tự động theo tick.
3. `submit_battle { battleId, inputs, summary }`: server dựng lại hai đội từ state, chạy lại trận với chính các thao tác đó và so với tóm tắt.

```ts
const log = simulateBattle({ ...input, inputs: cleanInputs(inputs) }, content.sim);
if (log.winner !== summary.winner) return { ok: false, reason: `winner lệch (client ${summary.winner}, server ${log.winner})`, log };
if (Math.abs(log.duration - summary.duration) > onlineBattle.durationEps) {
  return { ok: false, reason: `duration lệch (client ${summary.duration}, server ${log.duration})`, log };
}
```

Thưởng luôn tính từ nhật ký của server. Tóm tắt máy gửi chỉ để phát hiện lệch. Khi lệch, phiên trận bị hủy, không có thưởng, bộ đếm `battle.rejects` tăng và PlayerActor ghi một dòng vào bảng `battle_rejects`. Các giới hạn nằm ở `packages/data/src/online/battle.json`: phiên sống 10 phút, tối đa 400 thao tác, sai số thời lượng 0,001 giây.

Cách này buộc trận phải ra cùng kết quả ở V8 (server, Android) và JavaScriptCore (iOS). Vì vậy trong `sim`:

- khoảng cách dùng `Math.sqrt`, không dùng `Math.hypot`;
- lũy thừa dùng `powDet`, không dùng `Math.pow`, vì chuẩn không bắt các engine làm tròn giống nhau;
- không duyệt object khi thứ tự khóa có thể khác nhau.

Đổi bất cứ thứ gì làm trận ra kết quả khác thì tăng `SIM_VERSION` trong `packages/sim/src/version.ts`. Máy chạy bản cũ sẽ nhận `sim_outdated` trước khi bị trừ vé. Test `packages/data/test/snapshot.test.ts` giữ dấu vân tay của trận mẫu và báo khi bạn quên.

### 3.9 Thêm một lệnh mới
Dùng khi mở rộng một hệ thống đã có, ví dụ thêm nút cho đội đã lưu.

1. Thêm kiểu vào union `Command` trong `packages/core/src/commands.ts`.
2. Viết reducer trong file chủ đề ở `packages/core/src/reducers/`. Dùng `ok`, `fail`, `isInt`, `countError` của `reducers/util.ts`, và `grant` của `reducers/items.ts` để cộng vật phẩm.
3. Thêm `case` vào `route` trong `apply.ts`. Trình biên dịch sẽ nhắc nếu quên.
4. Nếu lệnh làm tiến nhiệm vụ, thêm phần đổi sang sự kiện trong `events.ts`.
5. Nếu lệnh dùng `ctx.rng` hoặc `ctx.ext`, thêm vào `SERVER_RESOLVED`.
6. Nếu có nhánh state mới, thêm vào `state.ts` và phần dọn trong `migrate.ts`.
7. Viết test trong `packages/core/test/` với `mustOk`, `mustFail`, `setup` từ `helpers.ts`. Thử ít nhất: chạy được, thiếu tiền, tham số rác, sang ngày.
8. Gọi từ giao diện bằng `useGame.getState().dispatch(...)` hoặc `dispatchAsync`.

### 3.10 Thêm một tính năng mới
Hệ thống mới, tự có state và lệnh, thì gom vào một file trong `packages/core/src/features/`. Khuôn là `FeatureModule`:

| Phần | Việc |
|---|---|
| `kinds` | Danh sách lệnh tính năng nhận |
| `apply` | Chạy các lệnh đó |
| `after` | Tùy chọn. Chạy sau mọi lệnh thành công, kể cả lệnh của nơi khác |
| `battle` | Tùy chọn. Chế độ đánh riêng, vẫn qua `start_battle` và `submit_battle` |
| `clean` | Dọn nhánh state khi nạp save |

Ví dụ tối giản, mỗi ngày ước một lần nhận ít vàng (file này không có trong repo, chỉ để minh họa):

```ts
// packages/core/src/features/wish.ts
export interface WishState { day: string; count: number }
export type WishCommand = { kind: 'wish_make' };

function make(state: PlayerState, ctx: Ctx): ApplyResult {
  const day = dayKey(ctx.now, ctx.content.economy.daily);
  if (state.wish?.day === day) return fail('Hôm nay ước rồi, mai quay lại');
  const reward: Reward = [{ item: 'vang', qty: 100 + ctx.rng.int(101) }];
  const wish: WishState = { day, count: (state.wish?.count ?? 0) + 1 };
  const granted = grant({ ...state, wish }, reward, ctx);
  if (!granted.ok) return fail(granted.error);
  return ok(granted.state, { reward, cost: [] });
}

export const wishFeature: FeatureModule<WishCommand> = {
  kinds: ['wish_make'],
  apply: (state, _cmd, ctx) => make(state, ctx),
  clean(s, raw) {
    const w = raw['wish'] as Partial<WishState> | undefined;
    delete s.wish;
    if (w && typeof w.day === 'string' && isInt(w.count) && w.count > 0) s.wish = { day: w.day, count: w.count };
  }
};
```

Các bước còn lại:

1. Trong `features/index.ts`: import, thêm dòng `export *`, thêm vào `FeatureState`, `KEYS`, `FeatureCommand` và mảng trong `modules()`.
2. Số liệu đặt ở `packages/data/src/` thành một JSON và một file nạp, export ở `index.ts`, khai trong `builtinContentFiles` của `content-files.ts`. Đừng để số cứng như ví dụ trên.
3. Điều kiện mở khóa thêm ở `packages/data/src/unlocks.json`, kiểm bằng `isUnlocked`.
4. Viết một hàm view cho màn hình đọc: còn lượt không, giờ đổi ngày, tỉ lệ.
5. Lệnh có ngẫu nhiên nên thêm vào `SERVER_RESOLVED`.
6. Màn hình đặt ở `apps/game/src/app/screens/`, đăng ký trong `App.tsx` và kiểu `Screen` của `store.ts`. Chấm đỏ thêm ở `apps/game/src/app/redDots.ts`.
7. Cần dữ liệu của người khác thì viết hook ở server, xem mục 4.3.

Bản mẫu đầy đủ là `packages/core/src/features/fortune.ts`, đi cùng `packages/data/src/fortune.json`, `packages/core/test/features/fortune.test.ts` và `apps/game/src/app/screens/Fortune.tsx`.

Lỗi hay gặp:

- `clean` tin dữ liệu trong save. Save bản offline sửa tay được, hãy lọc như đầu vào lạ.
- `after` luôn trả object mới kể cả khi không có gì để làm. Hãy trả nguyên `routed`, vì hàm này chạy sau mọi lệnh.
- Quên khai file JSON mới: test của content bundle sẽ báo.

## 4. Backend trên Cloudflare
### 4.1 Toàn cảnh
Một Worker phục vụ cả API lẫn file tĩnh của game trên cùng tên miền. Đường `/v1/*` vào mã, còn lại trả từ `apps/game/dist`. Cùng origin nên không cần CORS cho bản web và không có hai lần deploy lệch nhau.

| Dịch vụ | Binding | Giữ gì |
|---|---|---|
| Durable Objects | `PLAYER`, `GUILD`, và 10 loại khác | State người chơi, bang, bảng hạng, chat |
| D1 | `DB` | Tài khoản, danh bạ bang, bạn bè, giao dịch, máy chủ, lệnh cấm |
| KV | `CONTENT` | Bundle nội dung, lịch sự kiện, dấu việc định kỳ đã chạy |
| R2 | `ASSETS` | Ảnh và tiếng, nếu tách khỏi Worker |
| Queues | `PURCHASES` | Webhook mua hàng chờ xử lý |
| Analytics Engine | `ANALYTICS` | Số liệu vận hành |
| Rate limiting | `RL_CMD`, `RL_AUTH`, `RL_READ` | Chặn gọi quá dày |

`apps/api/src/index.ts` dựng app Hono và gắn route theo tính năng. Đường có phiên đi qua `requireSession`, `banCheck`, rồi giới hạn tần suất. Thân yêu cầu tối đa 64 KB, riêng lệnh là 32 KB. Lỗi luôn là JSON `{ error }`.

### 4.2 Các Durable Object
| Lớp | Tên instance | Vai trò |
|---|---|---|
| `PlayerActor` | id nhân vật | State của một nhân vật, chạy lệnh, lịch push, token quảng cáo |
| `SeasonLeaderboard` | `<bảng>:<kỳ>` | Một bảng xếp hạng trong một kỳ |
| `WorldBoss` | `wb:<ngày>` | Máu chung và sát thương từng người của boss ngày đó |
| `GuildActor` | `g:<id>` | Thành viên, xin mảnh, boss bang, chat bang |
| `ArenaLadder` | `main` | Ghế Đấu Trường, lấp sẵn 1.000 ghế bot |
| `WorldChat` | `room:<n>` | Phòng chat thế giới, phòng 1 làm đầu mối |
| `DirectChat` | `dm:<a>~<b>` | Chat riêng hai người |
| `GuildWarHub` | `main` | Ghi danh và ghép cặp bang chiến |
| `GuildWarActor` | `gw:<id trận>` | Một trận bang chiến |
| `SummitActor` | `summit:<thứ Hai>` | Giải đấu của một tuần |
| `ServerOpsActor` | `main` | Gộp máy chủ, xóa sạch, dò rác |
| `GuildPartyActor` | `gp:<id bang>` | Phòng tiệc của bang, đố vui trực tiếp |

Lớp nào có logic đáng kể thì tách phần thuần ra file riêng, ví dụ `player-core.ts`, `board-core.ts`, `ladder-core.ts`. Test gọi phần đó trực tiếp trong Node, không phải dựng Worker.

Cloudflare không cho liệt kê instance của Durable Object. Vì vậy object thuộc một cụm máy chủ được ghi tên vào D1 qua `apps/api/src/servers/world-objects.ts`, để sau này gộp và dọn được.

Thêm một lớp mới: viết class, export trong `src/index.ts`, thêm binding ở **cả ba** phần của `apps/api/wrangler.toml` (gốc, staging, production), rồi thêm một khối `[[migrations]]` với `tag` kế tiếp và `new_sqlite_classes`. Không sửa tag đã deploy.

### 4.3 PlayerActor và hook
Lệnh vào `PlayerActor.command` đi theo thứ tự: nạp thông tin máy chủ của nhân vật, làm mới nội dung từ KV, từ chối nếu nội dung máy cũ, trả phản hồi cũ nếu `cmdId` đã chạy, chạy hook `prepare`, kiểm bằng chứng quảng cáo, chạy `apply`, lưu, chạy hook `publish`, xếp lịch push.

Hook là chỗ nối state người chơi với các object khác:

```ts
export interface CmdHook {
  name: string;
  prepare?(cmd: Command, state: PlayerState, h: HookEnv): Promise<Partial<ServerExt> | undefined>;
  publish?(cmd: Command, before: PlayerState, after: PlayerState, result: CmdResult, h: HookEnv): Promise<void>;
  reject?(cmd: Command, state: PlayerState, error: string, h: HookEnv): Promise<void>;
}
```

- `prepare` lấy dữ liệu cho `ctx.ext` trước lệnh. Mọi lệnh đều đi qua, nên trả `undefined` ngay khi không phải lệnh của mình.
- `publish` chạy sau khi state đã lưu: gửi điểm lên bảng hạng, trừ máu boss. Lỗi ở đây chỉ ghi log, không làm hỏng lệnh.
- `reject` chạy khi lệnh bị từ chối, để trả lại thứ `prepare` đã giữ.

Thêm hook: tạo file trong `apps/api/src/objects/hooks/`, đăng ký ở `hooks/index.ts`, giữ hook phân tích số liệu ở cuối.

Hệ quả cần nhớ: việc ở `publish` có thể mất nếu object đích lỗi. Thứ có giá trị lớn như tiền hay thưởng phải nằm trong state, đừng chỉ dựa vào `publish`.

### 4.4 Việc định kỳ
Cron của Cloudflare tính theo UTC.

| Lịch | Giờ Việt Nam | Việc |
|---|---|---|
| `0 22 * * *` | 05:00 | Chốt bảng hạng và boss, gửi thư thưởng, xóa tài khoản tới hạn, giải đấu, bang chiến |
| `0 1 * * *` | 08:00 | Thông báo sáng |
| `15,45 * * * *` | Mỗi nửa giờ | Tìm giao dịch bị kẹt |
| `*/10 * * * *` | Mỗi 10 phút | Người chơi giả lập, chỉ dev và staging |

Mỗi việc ở `apps/api/src/cron/run.ts` ghi dấu `cron:done:<khóa>` vào KV khi xong. Cron chạy lại, hoặc bạn chạy bù bằng tay, cũng không phát thưởng hai lần.

### 4.5 Giới hạn tần suất
| Binding | Mức | Tính theo |
|---|---|---|
| `RL_CMD` | 300 mỗi phút | Nhân vật |
| `RL_AUTH` | 10 mỗi phút | IP |
| `RL_READ` | 60 mỗi phút | Người gọi |

Ngoài ra mỗi isolate tự chặn quá 20 lệnh trong một giây. Vượt mức trả 429 kèm `Retry-After`. Binding của Cloudflare chỉ nhận chu kỳ 10 hoặc 60 giây, và `namespace_id` không được trùng giữa các môi trường. Con số được chép ở `packages/data/src/online/ratelimit.json`, nhớ sửa cả hai nơi.

### 4.6 Đăng nhập
- **Khách.** Máy tạo cặp khóa ECDSA P-256 không xuất được, cất trong IndexedDB. Id thiết bị là băm của khóa công khai. Máy ký id cùng thời gian, server kiểm chữ ký, cho lệch tối đa 5 phút và đòi thời gian phải tăng dần để chặn gửi lại. Người chơi vào game ngay, không cần điền gì.
- **Tên và mật khẩu.** PBKDF2 SHA-256 100.000 vòng, muối 16 byte, so sánh thời gian không đổi. Giới hạn theo cả IP lẫn tên đăng nhập.
- **OAuth.** Google, Apple, Zalo gắn vào cùng tài khoản khách đang chơi. Địa chỉ quay về là `<PUBLIC_API_URL>/v1/auth/oauth/callback/<provider>`. Thiếu client id hoặc secret thì nút đó tự ẩn.

Phiên sống 30 ngày và được làm mới khi còn dưới 7 ngày. Mất khóa thiết bị là mất tài khoản khách, nên game nhắc người chơi liên kết. Tài khoản đã liên kết mà hết phiên thì game dừng chờ đăng nhập lại, không lặng lẽ tạo khách mới, vì như thế trông như mất hết tiến độ.

### 4.7 Nhiều máy chủ
Một tài khoản có nhiều nhân vật, mỗi nhân vật ở một máy chủ. Header `X-Role` chọn nhân vật, và id nhân vật là tên của PlayerActor. "Máy chủ" ở đây là khái niệm trong game, tất cả vẫn chạy trên cùng một Worker.

Phần xã hội tách theo cụm. Tên Durable Object của bảng hạng, bang, chat được thêm tiền tố `<cụm>/` qua `worldName` trong `apps/api/src/names.ts`. Cụm đầu tiên có tiền tố rỗng. Gộp hai máy chủ tức là đổi cụm của nhân vật rồi nhập bảng hạng, do `ServerOpsActor` làm từng đợt.

Khi viết tính năng xã hội mới, đừng tự ghép tên object. Luôn gọi `worldName(h.worldId, ...)`, nếu không người ở hai máy chủ sẽ thấy lẫn nhau.

### 4.8 Chat, bang, bang chiến, boss, giải đấu
- **Chat** dùng WebSocket có ngủ đông: kết nối vẫn mở mà object không tốn thời gian chạy khi không ai nói. Trình duyệt không gắn được header vào WebSocket, nên máy xin vé qua HTTP trước rồi mở `?ticket=`.
- **Bang** giữ thành viên trong `GuildActor`. D1 giữ danh bạ để tìm kiếm và ràng buộc mỗi người chỉ ở một bang.
- **Bang chiến** chạy theo tuần: ghi danh, đánh, kết quả, nghỉ. `GuildWarHub` ghép cặp, mỗi trận là một `GuildWarActor`.
- **Boss thế giới** có máu chung. Sát thương chỉ được cộng từ `submit_battle` đã kiểm. Thư thưởng gửi theo lô bằng alarm để không vượt giới hạn của một lần gọi.
- **Giải đấu** không cần ai trực tuyến: đến giờ, server lấy đội đã nộp và tự chạy trận bằng `packages/sim`. Người xem tải seed và hai đội về chạy lại trên máy mình.

### 4.9 Push
Bản native gửi qua FCM HTTP v1, bản web qua Web Push với khóa VAPID. Mỗi PlayerActor tự đặt alarm cho nhắc nhở cá nhân: rương treo máy đầy, đội công tác về, vé đầy. Kế hoạch tính ở `apps/api/src/push/plan.ts`, có giờ yên lặng từ 22 giờ tới 8 giờ sáng. Token bị nhà cung cấp báo hỏng thì xóa ngay.

### 4.10 Thanh toán và quảng cáo có thưởng
**Mua trong app.** RevenueCat gọi webhook, Worker đẩy vào hàng đợi, `apps/api/src/purchases/grant.ts` cấp gói qua PlayerActor. Mã giao dịch là khóa chống trùng, nên webhook gọi hai lần cũng chỉ cấp một lần. Lỗi quá 5 lần thì tin sang hàng đợi `-dlq`, giao dịch vẫn hiện trên trang admin để cấp lại bằng tay.

**Mua trên web.** Cổng thanh toán là một interface ở `apps/api/src/payment/gateway.ts`. Repo chỉ có cổng giả `fake` cho dev và staging, bị khóa ở production. Muốn thu tiền thật thì viết cổng theo interface đó. Giá luôn lấy từ `products.json` ở server, không nhận từ máy.

**Quảng cáo.** Bản native dùng AdMob với xác minh phía server: Google gọi về `/v1/ads/ssv`, server kiểm chữ ký. Lượt xem đổi thành `adToken` gắn với người chơi và dùng một lần. Biến `TRUST_CLIENT_FLAGS="1"` cho phép bỏ qua bước này khi phát triển. **Production phải để `"0"`**, nếu không ai cũng tự khai đã xem quảng cáo và đã trả tiền.

### 4.11 Trang admin và người chơi giả lập
Trang admin là app React ở `apps/admin`, chạy trên Pages. Một Pages Function chuyển `/v1/admin/*` sang Worker. Cửa bảo vệ là Cloudflare Access: Worker kiểm JWT trong header `Cf-Access-Jwt-Assertion` theo `ACCESS_TEAM_DOMAIN` và `ACCESS_AUD`. Việc phá hủy như xóa người chơi hay xóa sạch máy chủ đòi thêm email nằm trong `SUPER_ADMINS`. Danh sách rỗng ở production nghĩa là không ai làm được.

Ở dev, trang admin dùng `ADMIN_DEV_TOKEN` gửi qua header `X-Admin-Token`. Token này không có tác dụng ở production.

Người chơi giả lập giúp thử bảng hạng, bang và chat khi chưa có ai chơi. Tính năng chỉ chạy ở dev và staging: `apps/api/src/virtual/gate.ts` luôn từ chối khi `ENV_NAME` là `production`, dù biến `VIRTUAL_PLAYERS` đặt gì.

```bash
pnpm virtual:seed --count 50 --guilds 4
pnpm virtual:seed --check
pnpm virtual:seed --clear
```

## 5. Chạy cục bộ
### 5.1 Cần có
- Node 22 trở lên. Script chạy cục bộ từ chối bản dưới 20.
- pnpm đúng bản ở `packageManager` (12.14.0).
- Không cần tài khoản Cloudflare. wrangler giả lập D1, KV, Durable Objects và Queues trên máy.

### 5.2 Một lệnh
```bash
pnpm install
pnpm local
```

`pnpm local` gọi `tools/launch/local.mjs`, làm lần lượt: kiểm thư viện, tạo `apps/api/.dev.vars` từ file mẫu với secret ngẫu nhiên nếu chưa có, chọn cổng trống, áp migration D1 cục bộ, nạp nội dung vào KV cục bộ, rồi mở Worker và Vite. `Ctrl+C` tắt cả hai. Trên Windows có sẵn `chay-local.bat` để bấm đúp.

| Cờ | Tác dụng |
|---|---|
| `--admin` | Mở thêm trang admin |
| `--game-port`, `--api-port`, `--admin-port` | Đổi cổng |
| `--state <thư mục>` | Dùng thư mục dữ liệu khác |
| `--skip-setup` | Bỏ các bước chuẩn bị, mở nhanh |
| `--no-open` | Không tự mở trình duyệt |

| Cổng | Dịch vụ |
|---|---|
| 5190 | Game (Vite) |
| 8787 | API (wrangler) |
| 5300 | Admin |
| 5292 | Vite riêng của script chụp màn hình |
| 9229 | Inspector của Worker |

### 5.3 Chạy từng phần
Chỉ làm giao diện hay luật chơi thì không cần server:

```bash
pnpm dev
```

Lệnh này mở game ở `http://localhost:5190` với save trong localStorage. Muốn tự nối server:

```bash
pnpm --filter @nxt/api exec wrangler d1 migrations apply nxt-dev --local
pnpm publish-content --local
pnpm api
pnpm --filter @nxt/game exec cross-env VITE_API_URL=http://localhost:8787 vite --host
```

Thử trên điện thoại cùng mạng LAN thì dùng `pnpm --filter @nxt/game dev:https`, vì service worker và khóa mật mã của trình duyệt đòi HTTPS.

### 5.4 .dev.vars
`apps/api/.dev.vars` giữ secret cho bản dev và không được commit. Bắt buộc có `AUTH_SECRET`. `ADMIN_DEV_TOKEN` cần khi mở admin. Các khóa OAuth, FCM, RevenueCat để trống thì tính năng tương ứng tự tắt.

Biến `DEV_NOW_OFFSET_MS` dời giờ server để thử sự kiện, chỉ có tác dụng ở dev. Ví dụ tới trước 12 ngày:

```bash
pnpm --filter @nxt/api exec wrangler dev --port 8787 --var DEV_NOW_OFFSET_MS:1036800000
```

### 5.5 Tham số trên URL
Bản dev nhận nhiều cờ để vào thẳng tình huống cần xem. Danh sách đủ ở mục `game` của `apps/game/src/labs/registry.json`.

| Cờ | Tác dụng |
|---|---|
| `?skip=title` | Bỏ màn chào |
| `?dev=1` | Mở panel dev: cấp đồ, nhảy giờ, mở ải |
| `?debug=1` | Bảng FPS, draw call trong trận |
| `?api=http://localhost:8787` | Nối server, nhớ tới khi đóng tab. `?api=` rỗng là ngắt |
| `?mockguild=1` | Bang với dữ liệu giả, thêm `mockrole=leader` hoặc `member` |
| `?mockwar=battle` | Bang chiến ở giai đoạn chọn: `register`, `battle`, `result`, `rest` |
| `?mocksummit=knockout` | Giải đấu ở giai đoạn chọn |
| `?mockboards=1`, `?mockchat=1`, `?mockfriends=1` | Bảng hạng, chat, bạn bè giả |
| `?mockmarket=1`, `?mockugc=1` | Chợ và Ra Đề giả, cần đã mở khóa |
| `?mockparty=fast` | Tiệc bang tua nhanh |
| `?mockaccount=guest`, `?mockservers=new` | Màn Tài khoản, màn chọn máy chủ theo kịch bản |
| `?mockskin=all` | Ghi trang phục vào save đang chơi |

Cờ giả làm được màn hình của tính năng mạng mà không cần server. Khi thêm tính năng mạng mới, hãy viết luôn bản giả trong `apps/game/src/net/`.

Ngoài game chính còn các trang thử như `/vfx.html`, `/summon.html`, `/perf.html`, `/src/ui-lab/kit.html`. Mọi trang phải khai trong `registry.json`, có test báo nếu thiếu.

### 5.6 Lệnh kiểm tra
```bash
pnpm typecheck
pnpm -r test
pnpm --filter @nxt/core test
pnpm --filter @nxt/core exec vitest run test/features/fortune.test.ts
```

Gốc repo không có script `test`, nên dùng `pnpm -r test`.

### 5.7 Lỗi hay gặp
| Triệu chứng | Cách xử lý |
|---|---|
| Vite báo cổng 5190 bận | Cổng đặt cứng, tắt tiến trình cũ, hoặc dùng `pnpm local` để tự chọn cổng |
| Game báo nội dung cũ mãi | Vừa sửa JSON mà KV cục bộ còn bản trước. Chạy lại `pnpm publish-content --local` |
| Lỗi thiếu bảng D1 | Có migration mới, áp lại bằng lệnh ở mục 5.3 |
| Muốn làm lại từ đầu | Tắt server rồi xóa `apps/api/.wrangler/state` |
| Dữ liệu cục bộ lỗi lạ | Hai `wrangler dev` dùng chung một thư mục state. Dùng `--state` để tách |

## 6. Deploy
### 6.1 Ba môi trường
`apps/api/wrangler.toml` có phần gốc cho dev, `[env.staging]` và `[env.production]`. Wrangler không kế thừa binding từ phần gốc xuống `env`, nên thêm một binding là phải thêm đủ ba chỗ.

| | dev | staging | production |
|---|---|---|---|
| Worker | `nxt-api` | `nxt-api-staging` | `nxt-api-prod` |
| D1 | `nxt-dev` | `nxt-staging` | `nxt-prod` |
| R2 | `nxt-assets-dev` | `nxt-assets-staging` | `nxt-assets-prod` |
| Queue | `nxt-purchases-dev` | `nxt-purchases-staging` | `nxt-purchases-prod` |
| Tin lệnh dev và cờ từ máy | Có | Có | Không |

### 6.2 Tạo tài nguyên lần đầu
Chạy trong `apps/api`, sau `npx wrangler login`:

```bash
npx wrangler d1 create nxt-prod
npx wrangler kv namespace create nxt-content-prod
npx wrangler r2 bucket create nxt-assets-prod
npx wrangler queues create nxt-purchases-prod
npx wrangler queues create nxt-purchases-prod-dlq
```

Làm tương tự với đuôi `-staging` nếu cần staging. Lệnh `d1 create` và `kv namespace create` in ra id.

### 6.3 Điền cấu hình
Id và tên miền trong bản công khai được thay bằng chuỗi giữ chỗ dạng `THAY_BANG_...`. Tìm và điền hết trước khi deploy:

```bash
grep -rn "THAY_BANG_" apps tools scripts --include=*.toml --include=*.mjs --include=*.ts --exclude-dir=node_modules
```

Những chỗ phải khớp với nhau:

| Nơi | Giá trị |
|---|---|
| `apps/api/wrangler.toml`, `database_id` và `id` của KV | Id vừa tạo |
| `apps/api/wrangler.toml`, `routes` | `game.example.com` |
| `ALLOWED_ORIGINS` | `https://game.example.com,capacitor://localhost,https://localhost` |
| `PUBLIC_API_URL` | `https://game.example.com` |
| `ADMIN_ORIGINS` | `https://admin.example.com` |
| `CF_ACCOUNT_ID` | Dùng cho trang số liệu |
| `VAPID_SUBJECT` | `mailto:` kèm email liên hệ của bạn |
| `tools/launch/deploy.mjs`, hằng `TARGETS` | URL game và admin, tên Worker, tên D1 |
| `tools/launch/admin-production.toml`, `API_URL` | URL game |

Tên miền phải nằm trong tài khoản Cloudflare của bạn. Nếu đã có bản ghi DNS trùng tên thì xóa trước, vì Worker tự tạo bản ghi cho custom domain.

### 6.4 Secret
`deploy.mjs` tự sinh `AUTH_SECRET` và cặp khóa VAPID khi còn thiếu. Khóa công khai VAPID được ghi vào `wrangler.toml`, nhớ commit. Các secret còn lại tùy tính năng, đặt bằng `npx wrangler secret put <TÊN> --env production`:

| Secret | Dùng cho |
|---|---|
| `GOOGLE_CLIENT_SECRET`, `APPLE_PRIVATE_KEY`, `ZALO_APP_SECRET` | OAuth |
| `FCM_SERVICE_ACCOUNT` | Push bản native |
| `REVENUECAT_WEBHOOK_AUTH`, `REVENUECAT_API_KEY` | Mua trong app |
| `CF_ANALYTICS_TOKEN` | Trang số liệu đọc Analytics Engine |

Đừng đổi `AUTH_SECRET` khi đã có người chơi, vì mọi phiên đăng nhập sẽ hỏng.

### 6.5 Lệnh deploy
```bash
pnpm deploy:staging
pnpm deploy:prod
```

`tools/launch/deploy.mjs` chạy theo thứ tự và dừng ở bước đầu tiên bị lỗi:

1. Kiểm thư viện và cây git sạch, lấy mã commit.
2. Kiểm đã đăng nhập wrangler.
3. Kiểm kiểu toàn repo.
4. Chạy test từng gói.
5. Build game với `VITE_API_URL` và mã commit, kiểm số file và cỡ từng file.
6. Có migration D1 mới thì xuất bản sao lưu SQL, rồi áp migration.
7. Sinh secret bắt buộc còn thiếu.
8. Đẩy nội dung lên KV.
9. Tạo hàng đợi `-dlq` nếu thiếu, deploy Worker kèm file tĩnh.
10. Build và đẩy trang admin lên Pages, tạo project nếu chưa có.
11. Gọi `/v1/health` tới khi thấy đúng mã commit, kiểm trang game.

Script chỉ tự tạo hàng đợi `-dlq`. Hàng đợi chính, D1, KV và R2 phải có trước. Các cờ `--skip-tests`, `--skip-typecheck`, `--skip-build`, `--skip-admin`, `--skip-backup`, `--allow-dirty` bỏ bước tương ứng, chỉ nên dùng ở staging.

Migration chạy trước Worker mới, tức mã cũ phải chạy được vài phút với bảng mới. Vì vậy migration chỉ nên thêm bảng, thêm cột có giá trị mặc định. Muốn xóa cột thì deploy bản không còn đọc cột đó trước, lần sau mới xóa.

### 6.6 Đổi nội dung không cần deploy
Sửa một file nóng trong danh sách ở mục 3.6 rồi chạy:

```bash
pnpm publish-content --env production --dry
pnpm publish-content --env production
```

`--dry` chỉ in file nào đổi và thuộc loại nào. Script ghi bundle trước, đổi con trỏ `content:version` sau. Server đọc lại con trỏ tối đa mỗi 60 giây. Nếu có file nguội đổi thì server sẽ từ chối bundle, lúc đó phải deploy cả bản.

### 6.7 Trang admin và Cloudflare Access
1. Vào Zero Trust, tạo ứng dụng loại self-hosted cho `admin.example.com`. Thêm cả tên miền mặc định mà Pages cấp cho project, nếu không trang vẫn mở được qua đường đó.
2. Thêm policy Allow theo email của người quản trị.
3. Chép mã AUD vào `ACCESS_AUD`, tên miền team vào `ACCESS_TEAM_DOMAIN`.
4. Deploy lại API.

Kiểm bằng cửa sổ ẩn danh: trang admin phải đòi đăng nhập, và gọi thẳng `https://game.example.com/v1/admin/...` phải bị từ chối.

### 6.8 Quay về bản cũ và sao lưu
```bash
npx wrangler deployments list --env production
npx wrangler rollback <version-id> --env production
```

Rollback chỉ đổi mã và file tĩnh. D1, KV, secret và save giữ nguyên. Save đã được bản mới nâng `STATE_VERSION` thì bản cũ sẽ từ chối nạp, nên sau khi tăng version, sửa tiến lên thường an toàn hơn quay lui.

Sao lưu D1:

```bash
npx wrangler d1 export nxt-prod --env production --remote --output backup.sql
npx wrangler d1 time-travel info nxt-prod --env production
```

Durable Objects không có lệnh export. Nếu cần bản sao state người chơi ở ngoài thì phải tự viết đường xuất.

### 6.9 Đưa ảnh và tiếng lên R2
Mặc định tài nguyên đi cùng Worker, dễ quản và không dính CORS. Khi `dist` tới gần giới hạn số file thì chuyển sang R2:

1. Gắn tên miền cho bucket, ví dụ `assets.example.com`, và bật CORS cho origin của game.
2. Chạy `scripts/upload-assets.ts --env staging --dry` để xem, bỏ `--dry` để tải lên. File được đặt tên kèm 10 ký tự băm.
3. Build game với `VITE_ASSET_BASE=https://assets.example.com`.

Mọi đường dẫn ảnh trong mã đi qua `assetUrl('/ui/coin.webp')` ở `apps/game/src/assets/url.ts`, nên không phải sửa chỗ gọi. Viết thẳng `/ui/...` trong component là lỗi chỉ lộ ra khi bật R2.

### 6.10 Giới hạn cần nhớ
Script deploy dừng khi `dist` có quá 20.000 file hoặc một file quá 25 MiB. PBKDF2 trong Worker tối đa 100.000 vòng. Rate limit chỉ nhận chu kỳ 10 hoặc 60 giây. Cron tính theo UTC.

## 7. Bản Android, iOS và PWA
### 7.1 Một bản web, ba cách cài
Cùng thư mục `apps/game/dist` chạy trên trình duyệt, cài thành PWA, hoặc nằm trong vỏ Capacitor. Mã phân biệt nền tảng gom ở `apps/game/src/platform/`: quảng cáo, mua hàng, push, nút Back, deep link. Màn hình chỉ gọi giao diện chung và không cần biết đang chạy ở đâu.

Đánh đổi: hiệu năng phụ thuộc WebView của máy. Bù lại chỉ có một bộ mã và sửa lỗi web có ngay.

### 7.2 Service worker và cache
`apps/game/build/pwa.ts` cấu hình `vite-plugin-pwa`:

| Loại | Cách giữ |
|---|---|
| HTML, JS, CSS, font, khung giao diện | Tải sẵn khi cài |
| Ảnh, rig, hiệu ứng, tiếng cùng origin | Dùng bản cache rồi làm mới ngầm, tối đa 2.000 mục trong 30 ngày |
| Tài nguyên trên R2 | Cache trước, 180 ngày, vì tên file có băm |
| `/v1/*` | Luôn qua mạng |
| Mở trang khi mất mạng | `offline.html` |

Vì ảnh cùng origin dùng cách "cache rồi làm mới ngầm", thay một ảnh mà giữ nguyên tên thì người chơi thấy bản mới ở lần mở thứ hai.

### 7.3 Cập nhật bản mới
Service worker mới cài xong không tự chiếm trang. `apps/game/src/pwa/register.ts` quyết định:

- vừa mở game dưới 60 giây và không ở trong trận: áp luôn;
- đang chơi: hiện thanh báo để người chơi bấm;
- tab khác đã bấm cập nhật trong khi tab này đang đánh: chờ hết trận mới tải lại.

Game hỏi bản mới mỗi 30 phút và mỗi lần quay lại app. Báo "nội dung mới" của tầng mạng đi chung cổng này, nên người chơi không thấy hai thanh báo cùng lúc.

### 7.4 Build Android
Cần Android Studio kèm JDK 21 và SDK 36. Bản tối thiểu là Android 7 (API 24).

```bash
cd apps/game
VITE_API_URL=https://game.example.com pnpm exec vite build
npx cap sync android
cd android
./gradlew assembleDebug
```

APK nằm ở `android/app/build/outputs/apk/debug/app-debug.apk`. Bản phát hành dùng `./gradlew bundleRelease` và cần `android/keystore.properties` với `storeFile`, `storePassword`, `keyAlias`, `keyPassword`. File này và keystore không được commit. Tăng `versionCode` mỗi lần tải lên store.

Trên PowerShell, đặt biến bằng `$env:VITE_API_URL='https://game.example.com'` trước rồi chạy build.

### 7.5 Build iOS
Cần máy Mac có Xcode. Project dùng Swift Package Manager, không có CocoaPods.

```bash
cd apps/game
VITE_API_URL=https://game.example.com pnpm exec vite build
npx cap sync ios
npx cap open ios
```

Trong Xcode chọn Team ở Signing & Capabilities rồi chạy. Push và Universal Links đòi tài khoản nhà phát triển trả phí. Tài khoản miễn phí thì tạm bỏ `CODE_SIGN_ENTITLEMENTS` để chạy thử.

### 7.6 Đổi sang app của bạn
1. Đổi `appId` và `appName` ở `apps/game/capacitor.config.ts`, rồi đổi tương ứng trong project Android và Xcode.
2. Đổi tên miền deep link ở `APP_LINK_HOSTS` trong `apps/game/src/platform/app-native.ts`, `app_link_host` trong `strings.xml` của Android, và `App.entitlements` của iOS.
3. Điền `apps/game/public/.well-known/assetlinks.json` bằng vân tay SHA-256 của khóa ký, và `apple-app-site-association` bằng Team ID.
4. Push Android cần `google-services.json`, iOS cần `GoogleService-Info.plist`. Thiếu thì app vẫn chạy, chỉ không có thông báo.
5. Khóa quảng cáo và mua hàng đặt lúc build: `VITE_ADMOB_REWARDED_ANDROID`, `VITE_ADMOB_REWARDED_IOS`, `VITE_REVENUECAT_ANDROID_KEY`, `VITE_REVENUECAT_IOS_KEY`. App id AdMob trong manifest và plist đang là id thử của Google.

### 7.7 Lỗi hay gặp
- **App native không gọi được API.** Trang trong vỏ có origin `https://localhost` (Android) hoặc `capacitor://localhost` (iOS). Cả hai phải nằm trong `ALLOWED_ORIGINS`.
- **Cài APK mới mà vẫn thấy bản cũ.** Service worker cũng chạy trong WebView và đang giữ cache. Bấm thanh cập nhật hoặc xóa dữ liệu app.
- **Đăng nhập Google mở trình duyệt ngoài.** Đúng thiết kế, vì Google chặn đăng nhập trong WebView. Xong thì quay lại app qua scheme `nxt://`.
- **Sửa mã web mà app không đổi.** Quên `npx cap sync` sau khi build.

## 8. Kiểm thử và mô phỏng
### 8.1 Các lớp test
| Gói | Kiểm gì |
|---|---|
| `packages/sim` | Từng cơ chế trận: mục tiêu, trạng thái, pha boss, tính tất định |
| `packages/data` | JSON đúng hình, id tham chiếu có thật, đường cong sức mạnh, vân tay trận mẫu |
| `packages/core` | Từng lệnh, nạp save cũ, giao thức mạng, bot nhiều ngày |
| `apps/api` | Lõi thuần chạy trong Node, còn route và Durable Object chạy trong workerd thật |
| `apps/game` | Hàng đợi mạng, tính toán giao diện, rig, trang thử đã đăng ký |

`apps/admin` không có test, chỉ kiểm kiểu.

Nhiều test ở `packages/data` không kiểm code mà kiểm số liệu: đội địch của mọi ải hợp lệ, boss đứng đúng ải, thưởng lần đầu đúng mức. Thêm nội dung mà sai thì test báo trước khi người chơi gặp.

### 8.2 Viết test cho luật chơi
Không cần giả lập gì: dựng state, dựng ctx với giờ và seed cố định, chạy lệnh, xem kết quả.

```ts
import { fortuneView, makeCtx } from '../../src';
import { mustFail, mustOk, setup } from '../helpers';

const T0 = Date.UTC(2026, 10, 2, 3, 0, 0); // 10:00 giờ Việt Nam
const ctxAt = (now: number, seed = 7) => makeCtx(now, seed, true);

const r = mustOk(state, { kind: 'fortune_draw' }, ctxAt(T0));
expect(mustFail(r.state, { kind: 'fortune_draw' }, ctxAt(T0 + 3_600_000))).toContain('Chọn lộc');
```

Mốc nên thử với mọi thứ theo ngày: một mili giây trước 05:00 và đúng 05:00.

Test của `apps/api` cần Durable Object thì đi theo cặp: `guild-worker.ts` là Worker nhỏ dùng riêng cho test, `guild.test.ts` gọi vào nó. Chỉ gắn vài binding cần thiết nên khởi động nhanh hơn cả app.

### 8.3 Bot chơi nhiều ngày
`packages/core/test/bot/bot.ts` là một người chơi tự động: mỗi ngày đăng nhập, làm nhiệm vụ, đánh ải, mở thẻ, nâng đội. Nó gọi `apply` thật nên mọi thay đổi số liệu đều hiện ra ở kết quả. Có ba hồ sơ: `f2p` không nạp, `monthly` mua gói tháng, `mid` nạp vừa.

```bash
pnpm simulate --days 30 --profile f2p
pnpm simulate --days 30 --seeds 1,2,3 --brief
pnpm simulate --days 14 --income
```

| Cờ | Tác dụng |
|---|---|
| `--all` | In mọi ngày thay vì chỉ các mốc 1, 3, 7, 14, 30 |
| `--income` | Thu nhập theo nguồn và kim cương tiêu theo lệnh |
| `--start YYYY-MM-DD` | Ngày bắt đầu, để rơi vào tuần lễ hay sự kiện |
| `--seeds 1,2,3` | Chạy nhiều lần, tránh kết luận từ một lần may |
| `--hoard N` | Giả lập người để dành kim cương N ngày |

Cách dùng khi chỉnh kinh tế: chạy và lưu bảng trước khi sửa, sửa số, chạy lại cùng seed, so ải và lực chiến ở các mốc. Bot chơi đều và không bỏ ngày nào, nên con số là mức gần trần của người chăm, không phải người trung bình.

Test `packages/core/test/bot/bot.test.ts` giữ vài mốc tối thiểu, ví dụ hết ngày đầu phải qua hơn 10 ải. Test này hỏng sau khi đổi số là dấu hiệu nhịp chơi đã đổi. Hãy quyết định có muốn thế không, đừng chỉ sửa mốc cho qua.

### 8.4 So ảnh màn hình
`scripts/screenshots.ts` mở game ở hai cỡ 390x844 và 360x740, dựng save bằng lệnh dev, chụp lần lượt từng màn và so với ảnh chuẩn.

```bash
pnpm screens --update
pnpm screens
pnpm screens --only home,settings --size 390x844
```

Chuẩn bị:

- `playwright-core` không nằm trong `package.json`. Cài ở một thư mục riêng rồi đặt biến `NXT_PLAYWRIGHT` trỏ tới đó. Script dùng Chrome hoặc Edge có sẵn trên máy.
- Bản công khai không kèm ảnh chuẩn. Chạy `--update` một lần để tạo, sau đó mới so được. Nơi lưu là hằng `OUT` ở đầu file, ảnh chụp mới và ảnh khác biệt nằm ở `TMP`, nhớ đổi hằng này cho hợp máy bạn.

Để ảnh ổn định, script đóng băng `Date`, gieo `Math.random` và tắt animation CSS. Mặc định một màn được khác tối đa 0,5% điểm ảnh. Nhà có người đi lại nên ngưỡng là 5%, Cửa hàng có câu thoại ngẫu nhiên nên là 2%. Màn trận chỉ in số, không tính hỏng.

Danh sách màn nằm ở `scripts/screens/shots.ts`. Thêm màn mới thì thêm một mục ở đó.

### 8.5 Đo hiệu năng và soát chữ
- `?debug=1` hiện FPS và draw call ngay trong trận. `/perf.html` chạy các cảnh nặng cố định để so trước và sau khi sửa. `tools/perf/` tự động hóa việc đo.
- `tools/i18n/scan.mjs` tìm chữ hiển thị còn viết cứng trong component.

## 9. Rig tướng: rối cắt ghép

![Tờ mảnh rời của Lữ Bố và atlas sau khi dựng](media/rig-manh-roi.webp)

### 9.1. Ý tưởng và đánh đổi
Mỗi tướng là một con rối 2D: vài mảnh ảnh (đầu, thân, tay, chân, vũ khí) gắn lên một cây xương nhỏ, xương xoay thì mảnh xoay theo. Runtime viết riêng, không dùng Spine hay thư viện xương nào. Toàn bộ nằm trong `apps/game/src/battle/puppet/`.

| | Rối tự viết (đang dùng) | Spine hoặc tương đương | Ảnh khung hình (spritesheet) |
|---|---|---|---|
| Chi phí bản quyền | Không có | Có license cho editor và runtime | Không có |
| Thêm một tướng | Một bộ mảnh, một rig | Dựng rig và animation trong editor | Vẽ lại mọi khung của mọi động tác |
| Dùng chung động tác | Mọi rig cùng tên xương nên dùng chung được cả bảng | Được nếu tự ép cùng khung xương | Không |
| Xoay đầu, quay lưng | Không có góc nhìn khác, chỉ giả bằng co bề ngang | Hạn chế tương tự | Vẽ được |

Điểm quyết định là hàng thứ ba. Mọi tướng có đúng 11 tên xương giống nhau, nên một nhát `slash` viết một lần chạy được cho cả trăm rig. Cái giá là khung xương cố định: thú bốn chân, chim không vừa nên Linh Thú có hệ riêng (chương 12), và công cụ chỉnh phải tự làm (chương 13).

### 9.2. Các file và vai trò
| File trong `apps/game/src/battle/puppet/` | Việc |
|---|---|
| `types.ts` | Kiểu dữ liệu: `BoneName`, `BoneDef`, `RigDef`, `BowDef`, `Channel`, `Key`, `AnimDef` |
| `Puppet.ts` | Con rối: tính tư thế mỗi khung, trộn animation, lò xo, IK tay sau, mặt, dây cung, vệt nhòe |
| `rigs.ts` | Nạp atlas và `rig.json`, đếm tham chiếu, phân tích điểm ảnh lúc nạp, `createPuppet` |
| `rigAlias.ts` | Id dùng chung rig với id khác (`yeu_quai_giat_lag` dùng rig `ton_ngo_khong`) |
| `warp.ts` | Lưới biến dạng cho cổ tay, gối, tóc, vạt áo và miếng che vai |
| `motion.ts` | Làm mượt khóa, truyền lực, theo đà, cờ bật tắt (chương 11) |
| `anims.ts`, `animKit.ts`, `anims/` | Dữ liệu động tác (chương 11) |
| `critique.ts` | Chấm động tác bằng số đo (chương 11) |

### 9.3. Cây xương
```
root (giữa hai bàn chân)
├── backLeg
├── frontLeg
└── torso
    ├── head
    ├── backArm
    │   └── backFore
    └── frontArm
        ├── frontCap
        └── frontFore
            └── weapon
```

Mọi rig nhìn sang phải. `front` là phía mặt nhân vật quay tới, tức phía địch: `frontArm` là tay cầm vũ khí, `backArm` là tay kia. Tên này không nói gì về việc vẽ trước hay sau. Ở rig Lữ Bố, tay `backArm` vẽ đè lên thân. `frontCap` là chỏm vai: con của `frontArm`, không có góc riêng, luôn vẽ ngay dưới thân. Khi tay giơ lên trên thân, chỏm này lấp khe ở nách. Rig không cần thì bỏ, ví dụ Gia Cát Lượng và Thạch Sanh không có. Muốn quay sang trái thì lật cả con rối, không có rig thứ hai.

### 9.4. Ba file của một rig
Mỗi rig là thư mục `apps/game/public/rigs/<id>/` gồm `atlas.webp`, `atlas.json`, `rig.json`. Danh sách id có rig nằm ở `apps/game/public/rigs/manifest.json`. `atlas.json` theo định dạng spritesheet của PixiJS: `frames.<tên mảnh>.frame` là `{x, y, w, h}`, `meta.image` là tên file ảnh. Atlas của Lữ Bố rộng 660, cao 996, khung `weapon` là `{ "x": 3, "y": 3, "w": 141, "h": 388 }`.

`rig.json` của tướng này, rút gọn:

```json
{
  "id": "lu_bo", "height": 460, "atlas": "atlas.json",
  "bones": [
    { "name": "root", "pivot": [0, 0], "pos": [0, 0], "rot": 0, "z": 0 },
    { "name": "torso", "parent": "root", "frame": "torso", "pivot": [98.34, 162.99], "pos": [30.78, -110.18], "rot": 0 },
    { "name": "head", "parent": "torso", "frame": "head", "pivot": [127.06, 210.78], "pos": [-47.69, -139.03], "rot": 0 },
    { "name": "frontArm", "parent": "torso", "frame": "frontArm", "pivot": [16.19, 17.82], "pos": [31.93, -129.99], "rot": 0 },
    { "name": "frontFore", "parent": "frontArm", "frame": "frontFore", "pivot": [8.33, 19.29], "pos": [16.73, 70.03], "rot": 0 },
    { "name": "weapon", "parent": "frontFore", "frame": "weapon", "pivot": [42.68, 262.45], "pos": [38.02, 14.46], "rot": 0 }
  ],
  "draw": ["backLeg", "frontLeg", "frontCap", "torso", "backArm", "backFore", "head", "frontArm", "weapon", "frontFore"],
  "twoHand": true,
  "faces": { "hit": "head_hit", "shout": "head_shout", "blink": "head_blink" }
}
```

| Trường | Nghĩa |
|---|---|
| `height` | Chiều cao nhân vật tính bằng pixel atlas. Pipeline luôn xuất 460; trận co con rối theo số này |
| `bones[].pivot` | Điểm xoay, tính bằng pixel từ góc trên trái của mảnh ảnh |
| `bones[].pos` | Chỗ đặt điểm xoay đó trong hệ tọa độ của xương cha |
| `bones[].frame` | Tên khung trong atlas. Tướng tay không vẫn có xương `weapon` nhưng thiếu khung, để hiệu ứng có chỗ bám |
| `bones[].rot` | Góc nghỉ (độ). Rig dựng từ hình mẫu luôn là 0 vì mảnh đã được cắt đúng góc |
| `draw` | Thứ tự vẽ, dưới trước. Độc lập với cây xương |
| `twoHand` | Vũ khí cầm hai tay: tay sau được phép nắm lên cán |
| `bow` | Chỉ tướng cung: hai đầu dây, độ kéo, màu dây, mũi tên |
| `faces` | Tên ba khung đầu thay thế. Bỏ trống thì mặt đứng yên |

Hệ trục: gốc (0, 0) ở giữa hai bàn chân, y đi xuống, nên thân có `pos` y âm.

### 9.5. Vẽ: xương một nơi, mảnh một nơi
Cách dễ nghĩ nhất là lồng `Container` theo cây xương. Cách đó hỏng ngay ở thứ tự vẽ: vũ khí là con của cẳng tay nhưng phải nằm dưới nắm tay, còn bắp tay lại có thể nằm sau thân. `Puppet.ts` tách hẳn hai việc:
- Cây xương chỉ là ma trận. Mỗi khung, `apply()` tính ma trận từng xương từ cha xuống con.
- Các mảnh nằm phẳng trong một `Container`, xếp theo `draw`. Ma trận của xương được ghi thẳng vào sprite.

Lợi thêm: mọi mảnh chung một atlas và nằm liền nhau nên gom vào một draw call. Mỗi mảnh có một bản bóng trắng đi kèm ngay trên nó, bình thường ẩn, để `setFlash(a)` chớp trắng khi trúng đòn mà không cần filter. Thứ tự vẽ đổi được lúc chạy bằng hai kênh trong animation: `front` đưa cả cánh tay lên trên cùng khi ra đòn, `behind` đưa vũ khí ra sau thân khi vác ngược.

### 9.6. Vũ khí: khóa góc cán thay vì góc cổ tay
Nếu animation khóa góc bắp tay, cẳng tay, cổ tay thì mỗi tướng phải viết riêng, vì tay mỗi người dài khác nhau và vũ khí nghiêng khác nhau lúc nghỉ. Ở đây animation khóa hai thứ: góc bắp tay `frontArm.rot` và hướng cán `weapon.aim`. Runtime lấy hướng cán cộng góc thân, chọn góc khuỷu để nắm tay giữ cán giống lúc nghỉ, rồi bẻ cổ tay cho đủ. Cổ tay bẻ tối đa 60 độ (`WRIST_MAX`), quá 30 độ thì nén mềm lại. Phần thiếu bù vào khuỷu, rồi tới vai.
Tắt lưới biến dạng bằng `?warp=0` thì hai ngưỡng này xuống còn 40 và 10 độ, vì mảnh cứng bẻ nhiều sẽ gãy ở cổ tay.

Các kênh khác của vũ khí: `slide` trượt nắm tay dọc cán (dùng khi đâm), `spin` quay cán quanh nắm tay (múa kích), `sy` co cán lại để giả vũ khí quay theo chiều sâu. Rig `twoHand` có thêm `grip2` ở cấp animation. Khi `grip2` bằng 1, `solveBackHand` giải IK hai đoạn để tay sau nắm lên cán. Lúc cán đang quay (`spin`) tay sau tự nhả.

Tướng cung khai `bow` trong `rig.json` (xem `apps/game/public/rigs/hoa_vinh/rig.json`): `top`, `bottom` là hai đầu dây, `draw` là độ kéo, còn lại là màu dây và mũi tên. Mảnh ảnh cây cung không có dây; runtime vẽ dây và mũi tên bằng `Graphics` theo hai kênh `nock`, `pull`. Dây vẽ sẵn trong ảnh thì không kéo được.

### 9.7. Lưới biến dạng và biểu cảm mặt
Mảnh cứng xoay quanh một điểm sẽ hở ở khớp. `warp.ts` thay sprite bằng lưới tam giác nhỏ, mỗi đỉnh xoay quanh một tâm theo góc nhân trọng số. Cổ tay dùng lưới 4 x 4 để nắm tay xoay theo cán còn bao tay đứng yên. Mỗi chân dùng lưới 3 x 6 nên gập được gối dù chỉ là một mảnh. Đầu và thân dùng lưới 6 x 6 cho tóc, lông mũ, vạt áo đung đưa. Lưới giữ dưới 100 đỉnh để PixiJS vẫn gộp batch với các sprite khác.

Mặt có ba khung đầu phụ. `updateFace` chọn mặt nhăn khi `hit` hoặc `die`; mặt hét từ 0,1 giây trước tới 0,26 giây sau mốc chạm, trừ động tác hiền như chúc phúc, uống rượu; còn lại thỉnh thoảng chớp mắt 0,13 giây. Khung mặt phải cùng cỡ mảnh đầu, vì runtime chỉ đổi texture chứ không đổi điểm xoay.

### 9.8. Skin, nạp và bỏ rig
Skin là một rig đầy đủ ở `apps/game/public/rigs/<skinId>/`, cùng tên xương với rig gốc, ví dụ `lu_bo_chu_re`. `createPuppet(heroId, artId)` tìm theo thứ tự: rig skin nếu đã nạp, rig gốc, cuối cùng là hình nộm vẽ bằng `Graphics`. Nhờ có hình nộm, tướng chưa có ảnh vẫn vào trận được để thử số liệu. Skin tốn công ngang một tướng mới ở phần ảnh, nhưng dùng lại toàn bộ động tác. `ensureRigs(ids)` nạp song song những rig còn thiếu. Lúc nạp, `analyzeAtlas` đọc điểm ảnh một lần để dò mũi vũ khí (hàng đặc đầu tiên của mảnh) và tâm nắm đấm tay sau. Hai điểm này không ghi trong `rig.json`, nên đổi ảnh là chúng tự đúng theo.

Rig được đếm tham chiếu. Khi không còn con rối nào dùng, rig nằm chờ; giữ tối đa 24 rig rảnh rồi bỏ cái lâu nhất không dùng. Một rig nạp lỗi chỉ làm tướng đó hiện hình nộm, trận vẫn chạy.

### 9.9. Lỗi hay gặp
| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| Tướng hiện hình nộm | Id chưa có trong `manifest.json`, hoặc chưa gọi `ensureRigs` trước `createPuppet` |
| Vũ khí đè lên ngón tay | `weapon` nằm sau `frontFore` trong `draw`; phải đứng trước |
| Đổi mặt là đầu nhảy chỗ | Khung `head_*` khác cỡ khung `head` |
| Đầu dây cung lệch | Hai điểm `bow` trong `rig-map.json` là tọa độ tờ ảnh, `build_rig.py` mới đổi sang tọa độ mảnh. Đừng sửa tay trong `rig.json` |
| Hiệu ứng ở mũi vũ khí bay lệch | Có vụn ảnh nằm trên lưỡi vũ khí làm `analyzeAtlas` nhận nhầm hàng đầu tiên; dọn bằng `clean_scraps.py` |

## 10. Pipeline từ ảnh nguồn tới rig

### 10.0 Bộ mẫu đi kèm repo

`art/source` giữ ảnh nguồn của tám con rối: `lu_bo`, `quan_vu`, `ton_ngo_khong`, `gia_cat_luong`, `hoa_vinh`, `thach_sanh`, `na_tra` và trang phục `lu_bo_chu_re`. Các tướng còn lại chỉ có rig đã xuất ở `apps/game/public/rigs`. Riêng `art/source/hoa_vinh/fix_sheet.py` và `art/source/lu_bo_chu_re/weapon.json` cần ảnh trung gian trong `art/work`, thư mục này không nằm trong repo, nên hai file đó để đọc cách làm.

### 10.1. Ý tưởng
Đầu vào là một tờ ảnh có hai phần: bên trái là hình nhân vật ráp sẵn hoàn chỉnh, bên phải là các mảnh rời. Đầu ra là ba file ở mục 9.4.

Cách ngây thơ là lấy mảnh rời ráp theo một khung xương chuẩn. Kết quả luôn lệch: mảnh rời khác tỉ lệ, khác góc, khác tông màu với hình hoàn chỉnh. Pipeline đi ngược lại:
1. Hình ráp sẵn là chuẩn. Gọi nó là hình mẫu.
2. Dò xem mỗi mảnh rời nằm ở đâu trên hình mẫu.
3. Mọi điểm ảnh nhìn thấy được lấy từ chính hình mẫu và chia cho từng xương.
4. Mảnh rời chỉ dùng để lấp phần bị che, thứ chỉ lộ ra khi tay chân cử động.

Vì vậy tư thế nghỉ của rig gần như trùng hình mẫu, còn lỗi chỉ có thể nằm ở phần khuất và ở đường cắt. Cài thư viện một lần bằng `pip install -r tools/rig/requirements.txt` (Pillow, numpy, scipy, opencv-python-headless). Mọi script chạy từ gốc repo. File trung gian nằm ở `art/work/<id>/`, thư mục này bị gitignore và sinh lại được.

### 10.2. Yêu cầu của tờ mảnh `parts.png`
Mở `art/source/lu_bo/parts.png` để xem một tờ đạt. Cỡ 1536 x 1024, ảnh RGB.
- Nền trắng phẳng, không bóng đổ, không hoa văn.
- Nhân vật nhìn sang phải, cả hình mẫu lẫn mảnh rời.
- Hình mẫu nằm bên trái và phải là khối lớn nhất trên tờ. Một tay buông thõng, một tay gập nắm vũ khí.
- Bên phải có bảy mảnh tách rời, không mảnh nào chạm nhau: đầu, thân, hai tay, hai chân, vũ khí. Tay không thì sáu mảnh.
- Mỗi mảnh có viền đen liền mạch. Viền là thứ chặn vùng nền; viền hở thì nền trắng tràn vào trong mảnh.
- Tay rời duỗi thẳng, từ vai tới nắm đấm. Script tự cắt ở khuỷu.
- Mảnh thân có đủ phần áo dưới bắp tay, vì vung tay là chỗ đó lộ ra. Lỗ tay trên thân nên cùng màu áo, đừng để màu da hay màu tối.
- Vũ khí liền một mảnh, cung không có dây. Lông mũ, mũi vũ khí không bị mép ảnh cắt cụt.

`faces.png` là tùy chọn: đúng ba đầu cùng một nhân vật xếp ngang trên nền trắng, theo thứ tự nhăn mặt, há miệng hét, nhắm mắt.

Bộ mẫu đi kèm repo:

| Bộ ở `art/source/` | Minh họa cho |
|---|---|
| `lu_bo` | Trường hợp dễ nhất: `rig-map.json` chỉ vài dòng |
| `quan_vu` | Ép thứ tự vẽ, khóa giáp vai, dựng lại vũ khí |
| `ton_ngo_khong` | Ép vai, chia vùng thân bằng nhiều hộp |
| `gia_cat_luong` | Vũ khí ngắn (quạt), ép vai và bàn tay |
| `hoa_vinh` | Tướng cung, script sửa tờ trước khi cắt |
| `thach_sanh` | Rìu một tay, tay gập gần vuông góc |
| `na_tra` | Khóa hai giáp vai bằng script dò màu |
| `lu_bo_chu_re` | Skin của `lu_bo`, tờ nới rộng để đủ chỗ cho kích |

### 10.3. Các công cụ
| Script trong `tools/rig/` | Vào | Ra |
|---|---|---|
| `cut_sheet.py` | `parts.png` | `components.json`, `components.png`, `labels.npy` |
| `fit_reference.py` | các file trên, `rig-map.json` | `fit.json`, `fit.png` |
| `build_rig.py` | các file trên | thư mục rig, `manifest.json`, ảnh soát |
| `rebuild_weapon.py` | `weapon.json` | `parts.png` có vũ khí mới, `wpiece.png` |
| `add_faces.py` | rig đã dựng, `faces.png` | ba khung đầu thêm vào atlas |
| `clean_scraps.py` | rig đã dựng | atlas đã bỏ vụn |
| `pad_edge.py`, `pad_edge2.py` | `fit.json`, `parts.png` | in ra hộp cho `lock_boxes` |
| `seam_check.py` | rig đã dựng | `seams.png` tám tư thế vung tay |
| `dark_atlas.py` | rig đã dựng | `atlas_dark.png` từng mảnh trên nền tối |
| `editor_export.py`, `editor_apply.py` | `fit.json` hoặc bản vá JSON | dữ liệu cho trang Chỉnh rig, `rig-map.json` đã vá |
| `rig_points.py` | mọi rig | `apps/game/src/battle/puppet/critique.points.json` |
| `critique.ts` | mọi rig và động tác | bảng điểm (mục 11.10) |

### 10.4. Tách nền và đánh số mảnh
`cut_sheet.py` coi một điểm là nền khi kênh tối nhất từ 222 trở lên và ba kênh lệch nhau không quá 26. Nhưng áo trắng cũng thỏa điều kiện đó, nên chỉ những điểm gần trắng nối liền ra mép ảnh mới bị bỏ. Viền đen quanh mảnh đóng vai trò bờ đê. Phần còn lại chia thành khối liền (8 hướng), bỏ khối dưới 250 điểm, đánh số theo cột rồi theo hàng. `components.png` in số lên từng khối; đó là số dùng trong `rig-map.json`.

Khe trắng kín, như khoảng giữa hai lông mũ, không nối ra mép nên còn sót. `build_rig.py` xử lý sau: khe rộng hơn 800 điểm và trùng màu nền (sáng trung bình từ 249,5) thì khoét. Áo trắng, lưỡi kiếm tối hơn mức đó một chút nên được giữ. Khe nhỏ hơn thì chỉ định bằng `clear_holes`.

### 10.5. Dò mảnh trên hình mẫu
`fit_reference.py` dùng cách khác nhau cho từng loại mảnh:

| Mảnh | Cách dò |
|---|---|
| Đầu, thân, tay buông | Đặc trưng SIFT, ghép cặp với tỉ lệ 0,75, rồi RANSAC tìm phép xoay, co, dời. Cần ít nhất 10 cặp khớp |
| Vũ khí | SIFT, không được thì so khớp mẫu có mặt nạ; sau đó tinh chỉnh xoay tối đa 8 độ, co 0,8 tới 1,1 |
| Hai chân | SIFT, không được thì đặt theo hai bàn chân tìm thấy ở dải 7% dưới cùng |
| Tay cầm vũ khí | IK hai đoạn, xem dưới |

Mỗi mảnh có giới hạn góc và tỉ lệ (0,8 tới 1,35) để loại kết quả vô lý. Đầu không được nghiêng quá 25 độ, thân 20 độ. Tay cầm vũ khí không dò bằng SIFT được: mảnh rời duỗi thẳng, còn trong hình mẫu tay đang gập. Script lấy màu da từ nắm đấm của mảnh rời, tìm vùng màu đó nằm trên trục vũ khí để biết bàn tay ở đâu. Sau đó nó thử một lưới vị trí vai quanh điểm ước lượng, nhiều tỉ lệ khuỷu (0,38 tới 0,62), nhiều cỡ tay và hai chiều gập. Mỗi tổ hợp cho đúng một dáng tay nhờ IK. Dáng được giữ là dáng mà hai đoạn tay giải thích điểm ảnh của hình mẫu tốt hơn các mảnh khác nhiều nhất.

Tên `frontArm`, `backArm` trong `parts` chỉ là gợi ý. Mảnh nào khớp với tay buông thì thành `backArm`. Ở Lữ Bố, hai mảnh tay bị đổi chỗ như vậy. Cuối cùng script so màu ở vùng hai mảnh chồng nhau để biết mảnh nào nằm trên, ra thứ tự vẽ. Tay cầm vũ khí bị thân che nhiều thì xếp sau thân; lúc ra đòn kênh `front` sẽ kéo nó lên. Soát `fit.png`: đường viền từng mảnh phải ôm đúng hình mẫu, vòng tròn trắng là vai và khuỷu, vòng đỏ là bàn tay.

### 10.6. Cắt và lấp
`build_rig.py` làm các bước chính sau:
1. **Chia chủ.** Mỗi điểm ảnh của hình mẫu thuộc về mảnh nằm trên cùng phủ nó. Sau đó là chuỗi bước sửa: khối nắm tay thuộc cẳng tay, dải quanh trục cán thuộc vũ khí, điểm có màu khớp mảnh khác rõ hơn thì trả về mảnh đó, vụn rời trả về mảnh kề.
2. **Lấp phần khuất.** Chỗ mảnh rời có mà hình mẫu bị che thì lấy từ mảnh rời. Mảnh rời hay lệch tông nên được nhân hệ số theo từng kênh, đo ở vùng hai bên trùng nhau, kẹp trong 0,7 tới 1,8.
3. **Lấn mép.** Mỗi mảnh lấn 2 px sang mảnh kề để không lộ khe khi thu nhỏ. Vũ khí không lấn, vì xoay đi sẽ kéo theo vệt da.
4. **Nắp khuỷu.** Đầu bắp tay có thêm miếng tròn cùng màu tay áo, nằm dưới cẳng tay. Lúc nghỉ không thấy, gập tay thì che khe.
5. **Khử viền trắng.** Hai pixel ngoài cùng được tính lại alpha theo độ sáng và tách màu nền ra khỏi màu mảnh.
6. **Đóng atlas.** Thu về cao 460, xếp theo kệ, cách nhau 3 px, lưu WebP chất lượng 92.

Script in ra hai con số: phần trăm trùng dáng và phần trăm điểm ảnh gần đúng so với hình mẫu. Số thấp là dấu hiệu dò sai, nhưng số cao không có nghĩa là xong, vì nó chỉ đo tư thế nghỉ. Ba ảnh phải soát, đều trong `art/work/<id>/`:
- `compare.png`: hình mẫu, rig, bản đồ khác biệt.
- `owners.png`: mỗi xương một màu. Giáp vai lẽ ra của thân mà mang màu tay là lỗi hay gặp nhất.
- `poses.png`: rig ở các tư thế lấy từ động tác thật.

Chạy với biến môi trường `RIG_DEBUG=1` thì có thêm `debug_weapon.png` và `debug_trim.png`.

### 10.7. `rig-map.json`
Bản tối thiểu, đúng của Lữ Bố:

```json
{
  "parts": { "head": [1], "torso": [4], "frontArm": [2], "backArm": [6], "frontLeg": [3], "backLeg": [5], "weapon": [7] },
  "two_hand": true, "grip": 0.6, "overrides": {}
}
```

Một mảnh gồm nhiều khối rời thì ghi nhiều số. Tay không thì bỏ `weapon`.

| Khóa | Dùng khi | Ví dụ thật |
|---|---|---|
| `two_hand` | Cán dài, tay sau được nắm lên | `lu_bo`, `quan_vu`, `na_tra` |
| `grip` | Bàn tay ở chỗ khác trên vũ khí, tính theo tỉ lệ chiều dài từ mũi | `gia_cat_luong`: 0.65 |
| `grip_band` | Hoa văn trên vũ khí cùng màu da, cần giới hạn đoạn dò tay | `[lo, hi]` |
| `reference` | Hình mẫu không phải khối lớn nhất | Số khối |
| `draw` | Phân tích che khuất ra sai thứ tự | `quan_vu` |
| `clear_holes` | Khoen nhỏ còn nền trắng bên trong. Tọa độ tờ ảnh | `quan_vu`: `[[128, 410, 142, 428]]` |
| `owner_boxes` | Ép vùng cho một xương trước các bước tự động | `ton_ngo_khong` |
| `lock_boxes` | Như trên nhưng áp sau cùng, không bước nào ghi đè | Hầu hết các bộ mẫu |
| `elbow_cap` | Nắp khuỷu sai màu. `"mode"` là màu nhiều nhất, hoặc ghi RGB | `lu_bo_chu_re`: `[82, 26, 39]` |
| `held_cut` | `"color"`: cắt khuỷu theo mép bao tay khi tay gập gần vuông | |
| `no_tone` | Danh sách xương không chỉnh tông phần lấp | |
| `bow` | Tướng cung. Tọa độ tờ ảnh | `hoa_vinh` |
| `face_box` | Vùng mặt tự dò bị sai. Pixel của mảnh đầu trong atlas | |

Nhóm `fit` ép kết quả dò. Tọa độ tính theo hình mẫu đã cắt sát, trừ khi ghi khác:

| Khóa trong `fit` | Tác dụng |
|---|---|
| `hand`, `shoulder`, `elbow` | Ép bàn tay, vai, khuỷu của tay cầm vũ khí |
| `back_shoulder` | Ép vai tay buông khi tay đó phải giải IK |
| `frontArm.elbow` | Tỉ lệ khuỷu được thử, ví dụ `0.44` |
| `backArm.elbow_at`, `backArm.tip_at` | Ghim tay buông bằng khuỷu và mút nắm đấm |
| `<mảnh>.matrix` | Đặt hẳn thân, đầu, vũ khí, chân bằng ma trận 2 x 3, bỏ dò |
| `<mảnh>.method` | `"anatomy"` hoặc `"template"`: đổi cách dò |
| `weapon.refine` | `false`: tắt tinh chỉnh vũ khí |

Ví dụ của Thạch Sanh, tay cầm rìu bị dò sai cả hai đầu: `"fit": { "weapon": { "refine": false }, "shoulder": [362, 272], "hand": [505, 400] }`. `overrides` là phần còn lại của cách ráp cũ khi chưa có `fit.json`. Rig dựng theo hình mẫu để `{}`.

**Viết `lock_boxes` bằng script.** Giáp vai có mép cong nên khóa của nó là hàng trăm hộp rộng 1 hoặc 2 px. Đừng gõ tay. Lệnh `python tools/rig/pad_edge.py <id> x0 x1 y_start y_max top depth` quét từng cột từ trên xuống, gặp màu da thì coi là mép giáp, rồi in ra hai danh sách hộp cho `torso` và cho tay; `pad_edge2.py` làm vậy với tay áo xanh lục. Khó hơn thì viết `locks.py` riêng cạnh ảnh như `art/source/na_tra/locks.py`: đọc `fit.json`, dò màu, ghi lại đúng khóa `lock_boxes`. Chạy lại lúc nào cũng ra cùng kết quả.

### 10.8. `weapon.json`: dựng lại vũ khí
Mảnh vũ khí rời thường dài hơn hoặc dựng hơn cây trong hình mẫu. Dò xong thì đầu khớp mà đuôi lệch. `rebuild_weapon.py` cắt vũ khí ngay từ hình mẫu, phần cán bị nắm tay che thì lấp bằng cách trượt một lát cắt ngang của cán dọc theo trục. Mảnh mới dán đè vào chỗ mảnh cũ trên tờ.

Của Quan Vũ:

```json
{
  "hero": "quan_vu", "top_cut": 480, "blade_x0": 462,
  "axis": [[494, 534], [734, 514.5]], "half": 20, "half_spike": [[905, 14]],
  "hand": [558, 668], "tpl_y": 505,
  "old_box": [1359, 16, 1517, 983], "dest": [1361, 18],
  "out": "art/work/quan_vu/parts_try.png"
}
```

| Khóa | Nghĩa |
|---|---|
| `top_cut`, `blade_x0` | Trên hàng `top_cut`, mọi điểm bên phải `blade_x0` là lưỡi |
| `axis` | Hai tâm cán, ghi `[y, x]` (y trước). Lấy sát hai mép nắm tay |
| `half`, `half_spike` | Nửa bề ngang của dải quanh trục, và chỗ đổi bề ngang (đuôi nhọn, tua) |
| `hand`, `tpl_y` | Khúc cán bị tay che, và hàng lấy lát cắt mẫu |
| `old_box` hoặc `old_ids` | Xóa mảnh cũ theo hộp hoặc theo số khối. Hộp chạm mảnh khác thì dùng số khối |
| `dest` | Góc trên trái chỗ dán trên tờ |
| `out` | Ghi ra bản thử. Soát `wpiece.png` xong mới chép đè `parts.png` |
| `extend` | Nới tờ sang phải khi mảnh mới rộng hơn chỗ trống |
| `drop`, `clip` | Bỏ vùng dính vai áo, ngọn tóc. Các khóa hiếm hơn xem đầu file script |

`art/source/lu_bo_chu_re/parts.png` rộng 1596 thay vì 1536 chính là do `extend: 60`. Khóa `src` của bộ này trỏ tới một bản tờ gốc trong `art/work/`, không có sẵn trong repo; tờ `parts.png` đi kèm đã là kết quả nên không cần chạy lại bước này.

### 10.9. Biểu cảm: `add_faces.py`
Hai lệnh: `python tools/rig/add_faces.py ref <id>` và `python tools/rig/add_faces.py pack <id>`. `ref` cắt mảnh đầu từ atlas, phóng bốn lần lên nền trắng, ghi `art/work/<id>/faces/ref.png` để làm mẫu cho `faces.png`. `pack` tìm ba khối lớn nhất trong `faces.png`, canh từng đầu trùng mảnh đầu gốc bằng SIFT rồi tinh chỉnh bằng ECC, và chỉ lấy vùng mặt. Mũ, tóc, viền ngoài giữ nguyên điểm ảnh gốc, nên đổi mặt không làm lông mũ giật. Vùng mặt tự dò từ chỗ ba đầu khác nhau nhiều nhất. Dò sai thì ghi `face_box`. Soát ở `art/work/<id>/faces/check.png`.

`build_rig.py` ghi lại toàn bộ atlas và `rig.json`, nên mỗi lần dựng lại rig phải chạy `pack` lại.

### 10.10. Làm một tướng mới, từ đầu tới cuối
Ví dụ id `my_hero`, tờ ảnh đặt ở `art/source/my_hero/parts.png`:

```bash
python tools/rig/cut_sheet.py art/source/my_hero/parts.png             # 1
python tools/rig/fit_reference.py my_hero                              # 3
python tools/rig/rebuild_weapon.py art/source/my_hero/weapon.json      # 4, khi cần
python tools/rig/build_rig.py my_hero                                  # 5
python tools/rig/seam_check.py my_hero                                 # 6
python tools/rig/dark_atlas.py my_hero
python tools/rig/clean_scraps.py --sheet art/work/my_hero/scraps.png my_hero   # 8
python tools/rig/clean_scraps.py --write my_hero
python tools/rig/add_faces.py pack my_hero                             # 9, khi có faces.png
python tools/rig/rig_points.py                                         # 10
pnpm exec tsx tools/rig/critique.ts --hero my_hero
```

1. Cắt khối, mở `components.png` xem số.
2. Viết `rig-map.json` cạnh tờ ảnh, bắt đầu từ bản tối thiểu ở mục 10.7.
3. Dò mảnh, mở `fit.png`.
4. Vũ khí lệch, hoặc script dừng ở "không dò được vũ khí": viết `weapon.json`, chạy `rebuild_weapon.py`, chép bản thử vào `parts.png` rồi làm lại từ bước 1. Số khối có thể đổi nên phải xem lại `rig-map.json`.
5. Dựng rig.
6. Soát `compare.png`, `owners.png`, `poses.png`, `seams.png`, `atlas_dark.png`. Thấy mẩu lạ thì chạy `seam_check.py my_hero --piece "tay sau gio cao"` để biết nó thuộc mảnh nào.
7. Sửa khóa, chạy lại bước 3 và 5. Chỉ đổi `lock_boxes`, `elbow_cap`, `draw` thì chạy bước 5 là đủ.
8. Dọn vụn. Lệnh có `--sheet` chỉ vẽ tờ soát, lệnh có `--write` mới ghi atlas.
9. Thêm biểu cảm.
10. Cập nhật điểm đo và chấm thử. Bước này chỉ thấy tướng đã khai trong `packages/data/src/heroes/`.
11. Mở các trang ở chương 13, xem con rối chạy thật.

Muốn làm quen, chạy bước 1, 3, 5, 9 với `lu_bo`, mở các ảnh soát, rồi thử đổi một khóa xem kết quả khác gì. Kéo tay thay cho gõ tọa độ: chạy `python tools/rig/editor_export.py <id>`, mở trang Chỉnh rig (mục 13.2), tải bản vá về, áp bằng `python tools/rig/editor_apply.py <id> ban-va.json` rồi chạy lại bước 3 và 5. Bản vá được gộp vào `rig-map.json`, giá trị `null` nghĩa là xóa khóa. Bản cũ lưu ở `art/work/<id>/rig-map.before-edit.json`.

### 10.11. Lỗi hay gặp
| Triệu chứng | Nguyên nhân | Sửa |
|---|---|---|
| Thiếu số trên `components.png`, hai mảnh chung một số | Hai mảnh chạm nhau trên tờ | Tách bằng một vạch trắng, cắt lại |
| Mảnh bị khoét ruột | Viền đen hở, nền tràn vào | Nối lại nét viền |
| "không dò được thân" | Thân rời khác hình mẫu quá nhiều | Ép `fit.torso.matrix` bằng trang Chỉnh rig |
| Bắp tay ôm cả mảng ngực | Vai dò trượt vào trong | `fit.shoulder` |
| Vung tay thì giáp vai bay theo | Giáp vai thuộc tay | `lock_boxes.torso` cho vùng giáp |
| Giơ tay thấy mảng da ở lại vai áo | Bắp tay bị thân giữ một phần, hoặc thân rời có lỗ tay màu da | `lock_boxes` cho tay, hoặc tô lỗ tay thành màu áo như `art/source/thach_sanh/fix_torso.py` |
| Gập khuỷu thấy bao tay gãy đôi | Khuỷu dò rơi vào giữa bao tay | `held_cut: "color"`, hoặc khóa bao tay về `frontFore` |
| Khớp khuỷu có miếng khác màu | Màu nắp khuỷu lấy nhầm chỗ | `elbow_cap` |
| Vũ khí mất một khúc quanh nắm tay | Khúc cán bị chia cho cẳng tay hoặc thân | Dựng lại bằng `weapon.json` |
| Vệt trắng giữa hai chân, trong khoen | Khe kín nhỏ hơn 800 điểm | `clear_holes`, hoặc `clean_scraps.py` |
| Rig đẹp trên `compare.png`, vào trận thấy thủng | `compare.png` nền trắng che lỗ | Luôn xem thêm `atlas_dark.png` |
| Mất biểu cảm sau khi dựng lại | `build_rig.py` ghi đè atlas | Chạy lại `add_faces.py pack` |

## 11. Animation

![Cùng một động tác chém trên ba con rối khác nhau](media/dong-tac.webp)

### 11.1. Viết bằng code
Mỗi động tác là một object TypeScript chứa danh sách khóa. Không có file nhị phân, không có editor ngoài. Đổi lại phải học cách đọc số; bù lại thì diff được trong git, dùng hàm để sinh khóa, và test kiểm được cả bảng. Mỗi khóa `Key` có `t` là giây, `v` là giá trị, `ease` mô tả đoạn đi tới khóa này: `inOut` (mặc định), `in`, `out`, `linear`, `step`. `AnimDef.bones` xếp theo xương, rồi kênh, rồi mảng khóa. Các đường dẫn ngắn như `anims/` trong chương này tính từ `apps/game/src/battle/puppet/`.

| Kênh | Đơn vị | Tác dụng |
|---|---|---|
| `rot` | độ | Góc cộng thêm so với tư thế nghỉ |
| `x`, `y` | px của rig | Dời. y âm là lên |
| `sx`, `sy` | hệ số | Co giãn. `root.sx` đi qua âm là quay người |
| `aim` | độ | Hướng cán so với lúc nghỉ, dương là mũi chúi tới trước |
| `slide` | 0 tới 1 | Nắm tay trượt dọc cán |
| `spin` | độ | Quay cán quanh nắm tay. Khóa cuối phải là bội của 360 |
| `bend` | độ | Góc khuỷu tuyệt đối, cho đòn tay không |
| `knee` | độ | Gập gối thêm |
| `front`, `behind` | 0 hoặc 1 | Đổi lớp vẽ |

Quy ước góc cần thuộc: tướng nhìn phải, dương là theo chiều kim đồng hồ. Thân dương là đổ về trước. Bắp tay âm là vung ra trước rồi lên cao, cẳng tay âm là gập lên trước.

Các trường cấp động tác:

| Trường | Nghĩa |
|---|---|
| `hit` | Giây mà đòn chạm. Sim và hiệu ứng canh theo số này |
| `beats` | Các nhát phụ, để hiệu ứng, mặt và bộ chấm biết |
| `lag` | Trễ mỗi xương mấy giây so với khóa |
| `chain` | Chuỗi nhiều nhịp: phần sau `hit` chạy tốc độ thật, không bị cắt ngang |
| `alts` | Các kiểu luân phiên cho đòn thường |
| `grip2` | Khi nào tay sau nắm cán |
| `nock`, `pull` | Lắp tên, kéo dây |
| `like` | Động tác lõi mà nó thay thế, để hiệu ứng suy ra kiểu trúng đòn |

### 11.2. Bảng động tác
`anims.ts` gộp bộ lõi với các bảng riêng: `anims/tamquoc.ts`, `thanma.ts`, `luongson.ts`, `giangho.ts`, `datviet.ts` theo phe, `monsters.ts` cho quái và idle riêng, `flow.ts` cho thế thủ và bước nối combo, `encore.ts` cho nhát thêm của tuyệt kỹ SR, `chores.ts` cho động tác đời thường. Gộp xong thì chạy `levelThrusts(ANIMS)` và `smoothAnims(ANIMS)` một lần.

| Loại | Ví dụ | Độ dài | Ghi chú |
|---|---|---|---|
| Đứng | `idle` | 1,6 giây, lặp | Thân nhấp 4 px, đầu gật trễ 0,12 giây |
| Chạy | `run` | 0,42 giây, lặp | Chân ±30 độ, thân đổ trước 9 độ |
| Đòn thường | `slash` | 0,55, chạm ở 0,22 | |
| Đòn nặng | `smash` | 0,95, chạm ở 0,5 | |
| Trúng đòn | `hit` | 0,3 | Khóa đầu đã lệch sẵn, không lấy đà |
| Chết | `die` | 0,6 | Nhấc nhẹ rồi đổ 82 độ, giữ khung cuối |
| Tuyệt kỹ | `lu_bo_sweep` | 1,6, chạm ở 0,42 | Chuỗi bốn nhịp |
| Siêu Việt | `lu_bo_hare` | 1,42, chạm ở 0,4 | Hai nhát phụ ở 0,6 và 0,82 |

`hit` đáng chú ý: khóa `t = 0` của thân đã ở -12 độ, đầu -16 độ. Bị đánh thì phải bật ngay khung đầu. Lấy đà ở đây làm cú trúng mềm đi.

### 11.3. Một nhát đánh gồm những gì
Đọc `slash` theo cột thời gian:

```ts
slash: {
  duration: 0.55, loop: false, hit: 0.22, lag: LAG,
  grip2: [k(0, 0), k(0.12, 0), k(0.17, 1), k(0.4, 1), k(0.55, 0)],
  bones: {
    root: { x: [k(0, 0), k(0.12, -6), k(0.22, 12, 'in'), k(0.55, 0)] },
    torso: { rot: [k(0, 0), k(0.12, -9, 'out'), k(0.22, 13, 'in'), k(0.55, 0)] },
    head: { rot: [k(0, 0), k(0.12, -6), k(0.22, 8), k(0.55, 0)] },
    frontArm: { rot: [k(0, 0), k(0.12, -140, 'out'), k(0.22, -20, 'in'), k(0.34, 0), k(0.55, 0)], front: front(0.05, 0.5) },
    weapon: { aim: [k(0, 0), k(0.12, -95, 'out'), k(0.22, 110, 'in'), k(0.34, 130), k(0.55, 0)] },
    backArm: { rot: [k(0, 0), k(0.12, 25), k(0.22, -30), k(0.55, 0)] },
    backFore: { rot: [k(0, 0), k(0.12, -25), k(0.22, -10), k(0.55, 0)] },
    frontLeg: { rot: [k(0, 0), k(0.22, -14), k(0.55, 0)] },
    backLeg: { rot: [k(0, 0), k(0.22, 12), k(0.55, 0)] }
  }
}
```

- **Lấy đà (anticipation), 0 tới 0,12.** Người lùi 6 px, thân ngả ra sau, vũ khí vung ngược. Ease `out`: tới nhanh rồi chững lại ở đỉnh, mắt kịp đọc.
- **Ra đòn, 0,12 tới 0,22.** Ease `in`: nhanh dần, nhanh nhất đúng mốc chạm. Cán quét từ -95 tới 110 độ trong 0,1 giây.
- **Theo đà (follow-through), 0,22 tới 0,34.** Cán trôi thêm tới 130 độ. Dừng ngay ở mốc chạm thì đòn trông như đụng tường.
- **Thu về, tới 0,55.** Mọi kênh về nghỉ.
- Tay kia và hai chân đi ngược chiều để người không cứng đơ.

`k(t, v, ease)` và `front(a, b)` nằm ở `animKit.ts`. Ở đó còn có `flipKeys` sinh khóa lộn vòng quanh tâm thân, thay vì quanh gót chân.

**Co giãn (squash, stretch)** viết bằng `root.sx`, `root.sy`: bật lên thì `sy` khoảng 1,05, tiếp đất thì 0,88 tới 0,95. Giữ tích hai số gần 1 để người không phình ra.

### 11.4. Phần máy làm thay
Khóa viết tay chỉ có vài mốc. `motion.ts` và `Puppet.ts` thêm vào phần mềm mại, nên sửa ở đó là mọi tướng cùng hưởng.

| Bước | Làm gì | Tắt bằng URL |
|---|---|---|
| `smoothKeys` | Nội suy PCHIP qua các khóa: vận tốc liền ở khóa, không vọt quá giá trị hai khóa | `?smooth=0` |
| `driveKeys` | Truyền lực: hông, thân, đầu nhanh nhất ở giữa đoạn ra đòn, tay và vũ khí nhanh nhất ở cuối | `?drive=0` |
| `carryKeys` | Theo đà: vũ khí trôi thêm vài độ sau mốc chạm rồi về đúng khóa | `?drive=0` |
| `paceOf` | Đoạn ra đòn ngắn hơn 0,1 giây thì mượn bớt thời gian của lấy đà | `?drive=0` |
| `levelThrusts` | Cú đâm trừ góc thân để cán nằm ngang, không cắm xuống đất | |
| Lò xo | Thân, đầu, tay buông, chân trễ và nảy nhẹ sau chuyển động | `?spring=0` |
| Vệt nhòe | Bản sao mờ của vũ khí khi vung nhanh | `?smear=0` |
| `followHips` | Chân bám theo hông khi thân dời | `?hips=0` |

Vì sao PCHIP thay cho Catmull-Rom: spline thường sẽ vọt qua khóa. Khóa ghi 130 độ mà cán đi tới 140 thì người viết không còn kiểm soát được mốc chạm. PCHIP đảm bảo giá trị luôn nằm giữa hai khóa kề. Vì sao cần truyền lực: nếu mọi xương cùng ease `in`, cả người giật một cái ở đúng một khung. Người thật xoay hông trước, vũ khí tới sau. `driveKeys` chỉ đổi hình dạng đường cong, giá trị ở khóa giữ nguyên. Tay cầm vũ khí không có lò xo và không có `lag`. Trễ vài phần trăm giây là mũi giáo còn chĩa lên trời lúc máu đã trừ.

### 11.5. Khớp với sim
Sim (`packages/sim`) quyết định đòn chạm lúc nào và không biết gì về animation. Khi bắt đầu đòn, nó phát sự kiện `attack` có `windup`: số giây từ lúc đó tới lúc chạm. `BattleView.ts` kéo giãn động tác cho vừa:

```ts
const anim = animFor(skill, sl.sim.melee);
const hit = ANIMS[anim].hit ?? e.windup;
const extra = e.windup <= 0 && !e.ult;
const flow = extra || sl.view.kind ? 0
  : e.ult || e.tc ? 3
  : skill.id === sl.sim.skills.basic.id ? (sl.sim.melee ? 1 : 2) : 0;
sl.view.play(anim, extra ? Math.min(4, Math.max(1.6, hit / 0.12)) : hit / Math.max(0.05, e.windup), flow);
```

Tốc độ phát là `hit / windup`. Động tác có `hit` 0,22 mà sim cho 0,25 giây thì chạy chậm lại còn 0,88 lần. Người viết không cần biết `windup` chính xác, chỉ cần `hit` gần đó để không bị kéo giãn quá tay. Test cho phép tỉ lệ `hit / cast` của tuyệt kỹ từ 0,85 tới 1,6. `cast` không ghi trong dữ liệu chiêu thì sim dùng `DEFAULT_CAST`: 0,25 giây cho cận chiến, 0,28 cho đánh xa, 0,5 cho tuyệt kỹ. Với chuỗi (`chain`), chỉ phần trước `hit` bị kéo giãn. Phần sau chạy đúng tốc độ thật, để dáng kết không bị tua. Trong lúc đó `chainBusy` là true và trúng đòn không cắt ngang.

Động tác của một chiêu được chọn bởi `animFor` trong `apps/game/src/battle/vfx/library.ts`: khóa `anim` trong `apps/game/src/battle/vfx/skills/<phe>.json`, rồi `anim` trong dữ liệu tướng, rồi suy theo kiểu chiêu. Tuyệt kỹ Lữ Bố ghi `"anim": "chop"` trong dữ liệu tướng nhưng trận dùng `lu_bo_sweep` vì file hiệu ứng được ưu tiên.

### 11.6. Trộn động tác
Đổi động tác giữa chừng, `Puppet` chụp tư thế đang hiện và trộn sang cái mới bằng smoothstep trong 0,12 tới 0,16 giây. Góc đi đường ngắn. Lò xo giữ nguyên trạng thái nên quán tính nối liền qua chỗ đổi. Xong một động tác không lặp, con rối về động tác nền (`idle` hoặc `run`). Sau đòn, tướng giữ thế thủ (`fight_one`, `fight_two`...) khoảng 3,2 giây rồi mới về `idle`.

### 11.7. Đòn thường ba kiểu
Đánh liên tục một nhát giống nhau trông như máy. Tướng SSR, UR khai `alts` để có ba kiểu luân phiên. Của Lữ Bố, `lu_bo_combo` khai `alts: ['lu_bo_upcut', 'lu_bo_twirl']`: kiểu đầu bổ xuống rồi đâm (chạm ở 0,36), `lu_bo_upcut` hạ kích sát đất rồi hất ngược (chạm ở 0,3), `lu_bo_twirl` múa kích một vòng trên đầu rồi nhảy bổ (chạm ở 0,36). Ba kiểu có `hit` khác nhau, nhưng trận tính tốc độ theo kiểu đầu. `play()` nhân thêm `hit` của kiểu được chọn chia `hit` của kiểu đầu, nên chạm vẫn đúng lúc.

Tướng hiếm thấp chỉ có một động tác thì mượn từ `flow.ts`: bước hai và ba lấy trong nhóm đòn theo loại vũ khí, hoặc cộng lớp phủ (lao người, nhún) lên nhát cũ. Ngừng đánh quá 2,6 giây thì combo đếm lại từ đầu.

### 11.8. Phân tích một chuỗi thật: `lu_bo_sweep`
Tuyệt kỹ của Lữ Bố, trong `anims/tamquoc.ts`. Dài 1,6 giây, `hit: 0.42`, `beats: [0.72, 0.94]`. Sim cho `cast` 0,42 nên chạy đúng tốc độ gốc.

| Nhịp | Giây | Thân và chân | Tay và kích | Ý đồ |
|---|---|---|---|---|
| Lấy đà | 0 tới 0,22 | `root.x` -12, `root.sy` 0,93, thân -14 | `aim` -100, tay sau nắm cán từ 0,08 | Nén người lại, kích ra sau lưng |
| Quét | 0,22 tới 0,42 | `root.x` 26, thân 16, chân trước -26 | `aim` -10 ở 0,34 rồi 90 ở 0,42 | Mốc chạm chính |
| Hất ngược | 0,6 tới 0,72 | `root.y` -10, thân -10 | bắp tay -140, `aim` từ 135 về -60, tay sau nhả | Nhát phụ, đổi hướng từ ngang sang dọc |
| Rút và đâm | 0,72 tới 0,94 | `root.x` lùi 14 rồi lao tới 44 | `aim` 75 rồi 90, `slide` tới 0,5 | Nhát phụ, xa nhất |
| Dáng kết | 1,14 tới 1,4 | `root.sx` về -1 rồi lại 1 | kích vác vai, `aim` -70 | Quay lưng nhìn lại một nhịp |
| Về nghỉ | tới 1,6 | mọi kênh về 0 hoặc 1 | | |

Vài thủ thuật trong đó:
- **Quét ngang trên mặt phẳng 2D.** `weapon.sy` tụt còn 0,45 lúc cán đi qua hướng người xem rồi giãn 1,12 lúc chạm. Mắt đọc ra kích đang quay theo chiều sâu.
- **Quay người.** `root.sx` đi từ 1 qua -1 trong 0,06 giây. Runtime giữ bề dày tối thiểu nên người không bẹp thành đường kẻ ở giữa.
- **Mỗi nhịp một hướng.** Ngang, dọc lên, đâm thẳng. Ba nhát cùng hướng thì nhìn như một nhát lặp.
- **Nhát sau xa hơn nhát trước**, `root.x` 26 rồi 44, để chuỗi có cao trào.
- **Dáng kết kể tính cách.** Vác kích quay lưng đi là trò đùa "đổi chủ" của tướng này.

Hiệu ứng của chiêu nằm ở `lb_ult` trong `apps/game/src/battle/vfx/skills/tamquoc.json`, mốc `t` tính từ lúc chạm: vòng lửa ở -0,46, rung màn và dừng hình 90 ms ở 0. Đổi `hit` hay `beats` của động tác thì phải soát lại các mốc sau chạm ở đó.

### 11.9. Viết một động tác mới
Lấy `slash` ở mục 11.3 làm khung.
1. Chọn cái gần nhất làm nền và đọc nó trên trang Xưởng động tác (mục 13.3).
2. Đặt tên bắt đầu bằng id tướng, ví dụ `my_hero_spin`, thêm vào file phe trong `anims/`.
3. Đặt `hit` gần `cast` của chiêu. Viết khóa của `weapon.aim` và `frontArm.rot` trước, chỉ ba mốc: đỉnh lấy đà, chạm, theo đà.
4. Thêm thân: ngược hướng lúc lấy đà, đổ tới lúc chạm. Thêm `root.x`.
5. Thêm tay kia và hai chân đi ngược chiều.
6. Khóa đầu ở `t = 0`, khóa cuối về nghỉ: 0 cho góc và vị trí, 1 cho `sx`, `sy`, bội của 360 cho `spin`.
7. Vũ khí dài cầm hai tay thì thêm `grip2`, bật sau khi lấy đà xong.
8. Tuyệt kỹ nhiều nhịp: thêm `chain: true` và `beats`. Đuôi sau `hit` từ 0,55 tới 1,2 giây với tuyệt kỹ, tới 1,05 giây với Siêu Việt.
9. Gán: thêm `"anim": "my_hero_spin"` vào chiêu trong `apps/game/src/battle/vfx/skills/<phe>.json`.
10. Chấm: `pnpm exec tsx tools/rig/critique.ts --hero my_hero`. Chạy test: `pnpm --filter @nxt/game exec vitest run src/battle/puppet`.

### 11.10. Chấm bằng số đo
Mắt người bỏ sót khi có hàng trăm động tác. `critique.ts` dựng con rối thật với texture rỗng, chạy trong Node ở 60 khung mỗi giây, đo đường đi của mũi vũ khí, tay, hông, đầu rồi trừ điểm từ 100. Mỗi lỗi trừ 5, 12 hoặc 25 tùy mức.

| Nhóm | Mã lỗi |
|---|---|
| Nhịp | `khong_lay_da` không vung ngược trước khi đánh; `lech_nhip` vũ khí nhanh nhất ở xa mốc chạm; `dung_khung` khựng ngay sau chạm; `dung_im` có quãng không gì nhúc nhích |
| Lực | `yeu` nhát quá chậm; `chi_tay_dong` thân và hông đứng yên; `nhat_phu_yeu` khai `beats` mà không thấy nhát nào |
| Dáng | `mui_quay_lui` lúc chạm mũi vũ khí chĩa về sau; `co_tay_gay` cổ tay bẻ hết cỡ; `che_mat` vũ khí cắt ngang mặt lâu; `giat` thân, đầu, chân nhảy cóc trong một khung |

Điểm cao không có nghĩa là đẹp. Bộ chấm chỉ bắt lỗi cơ học; dáng có tính cách hay không vẫn phải nhìn.

Các test đi cùng, đều trong `apps/game/src/battle/puppet/`:

| Test | Giữ điều gì |
|---|---|
| `critique.test.ts` | Không động tác nào dưới 70, trung bình từ 95, ba đòn thường của một tướng phải khác nhau |
| `chain.test.ts` | Tuyệt kỹ, Siêu Việt của SSR và UR là chuỗi riêng, khớp `cast`, đủ nhát phụ (SSR 1, UR 2), về nghỉ |
| `motion.test.ts` | Đường cong đi đúng khóa, không vọt, vận tốc liền |
| `idle.test.ts` | Idle riêng lặp kín, không có `hit` |

`critique.test.ts` đọc `critique.points.json`. Thêm rig mà quên chạy `rig_points.py` thì test báo thiếu tướng.

### 11.11. Lỗi hay gặp
| Triệu chứng | Sửa |
|---|---|
| Vũ khí ở sau thân lúc chém | Thiếu kênh `front`, hoặc `front` tắt trước mốc chạm |
| Kết thúc động tác bị giật nhẹ | Khóa cuối chưa về nghỉ |
| Cán đi vòng ngược | Hai khóa `aim` cách nhau quá xa. Thêm khóa giữa để chỉ đường |
| Mũi giáo cắm đất khi đâm | Thiếu `slide`, nên `levelThrusts` không nhận ra cú đâm |
| Đòn trông nhẹ dù vung rộng | Thân không tham gia, hoặc đoạn ra đòn dùng `inOut` thay vì `in` |
| Trong trận nhanh hơn trên trang thử | `hit` lớn hơn `cast` nhiều |
| Sau `spin` vũ khí lệch góc | Khóa cuối của `spin` không phải bội của 360 |

## 12. Linh Thú

### 12.1. Khác tướng ở đâu
Game có năm con: `ho_bao`, `than_dieu`, `coc_vang`, `hao_thien_khuyen`, `kim_quy`. Ảnh nguồn kèm repo là của `ho_bao`. Mỗi trận mỗi bên có tối đa một con, đứng ở `PET_POS`, không bị đánh, thỉnh thoảng tung chiêu.

| | Tướng | Linh Thú |
|---|---|---|
| Khung xương | 11 tên cố định | Tự do, khai trong `pet.json` |
| Động tác | Khóa trong `anims.ts` | Hàm theo thời gian trong `motion.ts` |
| Dùng chung | Theo tên xương | Theo kênh tư thế và vai của xương |
| Đuôi, lưỡi | Không có | Dây lò xo vẽ bằng lưới |
| Góc | Độ | Radian trong `pet.json`, độ trong `rig.json` nguồn |

Năm con có năm bộ xương khác nhau và chỉ cần sáu động tác, nên viết hàm rẻ hơn viết khóa cho từng con.

### 12.2. Tờ ảnh và `rig.json` nguồn
Tờ thú khác tờ tướng ở nền: xanh lá phẳng `#00FF00`, để lông trắng không lẫn vào nền. Vì vậy con thú không được có màu xanh lá tươi. Bố cục của `art/pets/ho_bao/sheet_v1.png`: hình mẫu ở phần ba bên trái; bên phải là ba đầu (thường, há miệng, nhắm mắt), thân, bốn chân, một cái đuôi duỗi thẳng nằm ngang. Đuôi phải thẳng vì runtime sẽ uốn nó. Đuôi cong sẵn mà uốn thêm thì méo.

Trích `art/pets/ho_bao/rig.json`:

```json
{
  "sheet": "sheet_v1.png", "kind": "quad", "atlasHeight": 380, "color": 0.8, "ref": [4],
  "parts": {
    "body": { "comp": [5], "parent": "root", "pivot": [0.5, 0.6] },
    "head": { "comp": [1], "pivot": "cut:bottom", "spring": { "stiff": 180, "damp": 12, "inertia": 1, "limit": 8 } },
    "head_cast": { "comp": [2], "variantOf": "head" },
    "head_blink": { "comp": [3], "variantOf": "head" },
    "leg_front_near": { "comp": [6], "pivot": "cut:top", "fit": { "method": "template", "region": [0.40, 0.55, 0.54, 0.92] } },
    "leg_back_far": { "comp": [9], "pivot": "cut:top", "placeRig": [-46, -100, 4, 0.86] },
    "tail": { "comp": [10], "pivot": "cut:right", "attach": { "at": [0.06, 0.42], "rot": 0, "scale": 0.5 },
              "rope": { "segments": 8, "angle": -95, "curl": -9 } }
  },
  "points": { "cast": { "part": "head_cast", "at": [0.6, 0.72] } }
}
```

| Khóa của mảnh | Nghĩa |
|---|---|
| `comp` | Số khối trên `components.png` |
| `pivot` | `"cut:bottom"` tự tìm mép cắt phẳng ở cạnh đó; hoặc `[u, v]` theo tỉ lệ ảnh |
| `fit` | `sift` (mặc định) hoặc `template`. `region` giới hạn vùng tìm trên hình mẫu |
| `place`, `placeRig` | Ép chỗ đặt: x, y, độ, tỉ lệ. Dùng khi dò sai |
| `attach` | Gắn vào một điểm trên mảnh cha, cho mảnh không dò được như đuôi |
| `variantOf` | Ảnh thay thế cho đầu, theo vai `cast` hoặc `blink` |
| `spring` | Lò xo xoay: độ cứng, giảm chấn, quán tính, giới hạn độ |
| `rope` | Dây: số khúc, góc gốc, độ cong mỗi khúc |
| `drive` | Kênh tư thế lái thêm góc hoặc vị trí xương, cho cánh gập |

Chân gần và chân xa giống hệt nhau nên SIFT dễ đặt trùng chỗ. Hổ Báo giải bằng `region` cho ba chân và ép hẳn chân thứ tư. Các khóa hiếm hơn (`cutFrom`, `overlay`, `lips`, `bite`...) có chú thích ở đầu `tools/pet/build_pet.py`.

### 12.3. Dựng
`python tools/pet/build_pet.py ho_bao --comps` tách nền, đánh số. Bỏ `--comps` thì dựng, theo các bước: khử xanh (alpha tính theo mức kênh lục trội hơn hai kênh kia), giảm bão hòa theo `color`, tìm điểm xoay, dò từng mảnh trên hình mẫu (thân, đầu, chân gần, rồi chân xa), đặt mảnh `attach`, canh ba đầu trùng nhau, tính xương, đóng atlas. Khác với rig tướng, ảnh ở đây lấy từ mảnh rời, không lấy từ hình mẫu. Cách này gọn hơn, đổi lại mảnh rời phải khớp tông và tỉ lệ với hình mẫu ngay từ tờ ảnh.

Kết quả ở `apps/game/public/pets/<id>/`: `pet.webp` và `pet.json`. Ảnh soát `art/pets/<id>/preview.png` có bốn ô: hình mẫu, rối ráp lại kèm xương, rối đè lên hình mẫu, atlas. Script còn in cách đặt của từng mảnh; điểm `template` thấp là chỗ cần nhìn kỹ. `pet.json` có `bones` (vị trí, góc, tỉ lệ trong hệ của cha), `slots` (mảnh, điểm xoay, `z`), và `points.cast` là chỗ chiêu bay ra. `validatePetRig` trong `apps/game/src/battle/pet/rig.ts` kiểm file lúc nạp.

### 12.4. Động tác bằng hàm
`apps/game/src/battle/pet/motion.ts` có 23 kênh tư thế trong một `Float32Array`: vị trí, co giãn, góc đầu, thân, chân, đuôi, cánh, lưỡi... Mỗi động tác là một hàm ghi vào các kênh đó.

- **Lớp nền** `idlePose` luôn chạy theo đồng hồ riêng: thở, gật đầu trễ nhịp thân, đuôi ngoáy.
- **Động tác một lần** (`enter`, `cast`, `happy`) là độ lệch cộng lên nền và tự về 0 ở cuối. Hết động tác là trùng `idle`, không cần trộn.
- **`win`, `lose`** kéo dài tới khi có lệnh khác.
- Đổi giữa chừng thì chụp tư thế hiện tại rồi trộn trong 0,2 giây.

Năm dáng thú khai trong `KINDS`: `quad`, `bird`, `toad`, `dog`, `turtle`. Mỗi dáng là vài hệ số (`hover` lơ lửng bao cao, `lean` ngả người, `reach` vươn đầu) và một `style` cho động tác riêng. Rùa có `reach` 2,4 nên khi ra đòn cổ thò ra xa; chó có `hover` 9 vì đứng trên mây. `cast` có ba pha. Lấy đà: co người, ngả sau, run nhẹ ở một phần tư cuối. Bật: 0,16 giây, vọt quá đích rồi về. Dư chấn: 0,62 giây, dao động tắt dần. Cú bật bắt đầu tối đa 0,08 giây trước mốc nhả, để lúc chiêu bay ra thì người đang vươn nhanh nhất và miệng đã há.

`PetView.ts` đọc các kênh, dựng ma trận theo vai của xương. Vai suy từ tên: `leg_front_*` nhận kênh chân trước, `tail` nhận kênh đuôi. Đặt tên mảnh sai thì mảnh đứng yên. Lò xo và dây mô phỏng ở bước cố định 1/120 giây nên khung hình trồi sụt cũng không nổ. Khúc ngọn của dây mềm hơn khúc gốc, vì thế đuôi quất như roi.

### 12.5. Trong trận
Sim phát `petCast` kèm `windup`, rồi `petImpact` đúng `windup` giây sau. `BattleView.ts` gọi `view.play('cast', { windup })` và chạy timeline hiệu ứng ở `apps/game/src/battle/vfx/skills/pets.json`. Hiệu ứng riêng viết trong `apps/game/src/battle/vfx/custom/pets.ts`, mỗi chiêu hai cái:
- `x_pet_ho_bao` đặt ở `t` âm, chạy phần lấy đà và phóng từ `castPoint()`.
- `x_pet_ho_bao_hit` đặt ở `t: 0`, vẽ dấu trúng trên mục tiêu.

Linh Thú không phải tướng nên hệ hiệu ứng nhận một người tung giả, có vị trí và mũi vũ khí lấy từ `PetView`.

### 12.6. Thêm một con
1. Đặt tờ ảnh và `rig.json` tối thiểu (`sheet`, `kind`) vào `art/pets/<id>/`.
2. Chạy `--comps`, điền `parts`, dựng, soát `preview.png`. Lặp tới khi rối trùng hình mẫu.
3. Dáng mới thì thêm mục vào `PetKind` và `KINDS`. Cần động tác riêng thì thêm nhánh `style` trong `motion.ts`.
4. Khai chỉ số và chiêu trong `packages/data/src/pets.json`.
5. Thêm timeline và hiệu ứng vào hai file `pets` ở mục 12.5.
6. Thêm id vào danh sách trong `apps/game/src/battle/pet/pet.test.ts`, chạy `pnpm --filter @nxt/game exec vitest run src/battle/pet src/battle/vfx/pets.test.ts`.

`pet.test.ts` giữ các hợp đồng chính: nhả chiêu đúng `windup`, bị ngắt trước lúc nhả thì không gọi `onRelease`, đổi động tác không giật, lò xo không nổ sau 20 giây đổi dồn dập.

### 12.7. Lỗi hay gặp
| Triệu chứng | Sửa |
|---|---|
| Thú chỉ thấy ba chân | Hai chân đặt trùng chỗ. Thêm `region`, hoặc `placeRig` |
| Ô vuông thò ra dưới cằm | Cuống cổ của mảnh đầu. Mặc định đã tự cắt; kiểm `pivot` của `head` có đúng cạnh không |
| Viền xanh quanh lông | Nền tờ không phẳng, hoặc thú có màu gần xanh lá |
| Đuôi mọc ngược | `pivot` của dây phải là phía gốc, thường `cut:right`, và chỉnh `rope.angle` |
| Há miệng thì đầu nhảy | Đầu biến thể không khớp SIFT, script lùi về canh khung bao. Xem dòng `variant bbox` lúc dựng |
| Chiêu bay ra từ bụng | `points.cast` chưa khai, hoặc trỏ sai mảnh |

## 13. Trang thử rig và động tác

![Xưởng động tác: con rối, timeline và khóa của lu_bo_sweep](media/xuong-dong-tac.webp)

### 13.1. Mở thế nào
Chạy `pnpm dev`, server dev của game mở ở cổng 5190. Các trang thử là file HTML thường, mở thẳng bằng địa chỉ:

| Trang | Đường dẫn | Trả lời câu hỏi |
|---|---|---|
| Chỉnh rig | `/src/rig-lab/index.html?id=lu_bo` | Mảnh đặt đúng chỗ trên hình mẫu chưa |
| Xưởng động tác | `/src/anim-lab/index.html?hero=lu_bo&anim=lu_bo_sweep` | Khóa nào làm dáng này sai |
| Dò thủng mảnh | `/src/seam-lab/index.html?hero=lu_bo&auto=1` | Có khung nào rig bị hở không |
| Soát animation | `/anims.html?anim=slash&heroes=lu_bo,quan_vu` | Một động tác trên nhiều tướng ra sao |
| VFX Lab | `/vfx.html?hero=lu_bo&move=ult` | Động tác cộng hiệu ứng trong trận ra sao |

Mọi trang thử khai trong `apps/game/src/labs/registry.json` với tên, mô tả, tham số và lối tắt. Trang quản trị (`apps/admin`, tab Công cụ test) đọc file này để vẽ danh sách. `registry.test.ts` báo lỗi khi có file HTML chưa khai hoặc mục trỏ tới file không tồn tại. Các trang này không nằm trong bản build cho người chơi.

### 13.2. Chỉnh rig
Cần có `art/work/<id>/fit.json` rồi chạy `python tools/rig/editor_export.py <id>`. Trang đọc file trong `art/work/` qua server dev nên không chạy được ở bản build. Trang đặt các mảnh rời lên hình mẫu đúng như `fit.json`. Chế độ hiệu số tô đen chỗ khớp, chỗ sáng là chỗ lệch. Kéo chuột hoặc dùng phím mũi tên để dời, Q E Z X để xoay và co. Ghim được vai, khuỷu, bàn tay, và đổi thứ tự vẽ.

Hai điều cần nhớ:
- Tay là kết quả IK tính trong Python. Kéo ghim thì tay trên trang chưa đổi theo; phải áp bản vá, chạy lại `fit_reference.py` và `editor_export.py`, rồi bấm Nạp lại.
- Trang không ghi file. Nó xuất bản vá JSON để `editor_apply.py` gộp vào.

### 13.3. Xưởng động tác
Timeline với mỗi hàng là một cặp xương và kênh, mỗi chấm là một khóa. Phát, dừng, bước từng khung, tua. Bấm chấm để sửa `t`, `v`, `ease`. Giữ Shift rồi bấm, hoặc kéo khung, để chọn nhiều khóa rồi dời, xóa, nhân giá trị cả nhóm. Hoàn tác được 100 bước. Các lớp phụ đáng bật: đồ thị giá trị để thấy chỗ đường cong gãy hoặc vọt; bóng mờ khung trước, khung sau để thấy quãng cách (ra đòn thưa, lấy đà dày là đúng); đường đi mũi vũ khí, nên là một cung trơn không góc nhọn trước mốc chạm; công tắc từng cờ của `motion.ts` để biết cái đang thấy là do khóa hay do máy thêm.

Mọi sửa đổi chỉ sống trong bộ nhớ. Bấm chép để lấy đoạn TypeScript rồi dán vào file trong `anims/`. Tua bằng tay thì lò xo không chạy; muốn xem đuôi nảy phải bấm phát.

### 13.4. Dò thủng mảnh
Trang chạy qua từng rig, từng động tác, lấy mẫu mỗi 1/30 giây cộng các mốc chạm. Mỗi mẫu vẽ con rối cao 160 px rồi đọc điểm ảnh, so với tư thế nghỉ của chính rig đó. Có ba loại cờ: lỗ thủng (vùng trong suốt kín bên trong người, từ 40 điểm và quá ba lần lúc nghỉ), rời mảnh (số mảng liền khối nhiều hơn lúc nghỉ), lệch khớp (gốc xương con trôi khỏi chỗ gắn quá 2% chiều cao). Bảng xếp theo mức nặng, có ảnh khung tô đỏ chỗ lỗi. Bấm một dòng thì mở Xưởng động tác đúng tướng và động tác. Tham số: `hero` nhận nhiều id cách nhau dấu phẩy, `group` chọn `core`, `own` hoặc `all`, `auto=1` tự chạy.

Không phải dòng nào cũng là lỗi. Tay chống nạnh tạo lỗ kín hợp lệ. Soát từ trên xuống, dừng khi các dòng toàn là dáng cố ý. Chạy xong, trang gán `window.__seamResult` và `window.__seamDone`, tiện cho script trình duyệt tự động.

### 13.5. Soát animation
`anims.html` có hai chế độ:
- `mode=grid`: mỗi hàng một tướng, mỗi cột một thời điểm, cột chạm tô vàng. Vẽ tĩnh nên hợp để chụp ảnh so trước và sau.
- `mode=live`: chạy lặp, có vệt vũ khí. `speed=0.5` chạy chậm, `at=hit` dừng mọi ô đúng mốc chạm.

`pairs=lu_bo:lu_bo_combo,lu_bo:lu_bo_upcut,lu_bo:lu_bo_twirl` xếp ba đòn thường của Lữ Bố thành ba hàng. Đây là cách nhanh nhất để thấy ba kiểu có thật sự khác nhau không. Dùng trang này sau khi sửa động tác lõi: `slash` đẹp trên Lữ Bố có thể cắt ngang mặt một tướng tay ngắn.

### 13.6. VFX Lab
`vfx.html` chạy `BattleView` thật nên thấy đúng thứ người chơi thấy: kéo giãn theo `cast`, vệt, rung màn, trúng đòn. Tham số hay dùng cho phần tướng: `hero` và `target` là người đánh, người bị đánh; `move` là đòn phát lặp (`basic`, `ult`, `tc`); `targets`, `allies` là số người trên sân; `slow=0.25` chạy chậm; `skin=lu_bo_chu_re` mặc skin; `tc=1` mở chiêu Siêu Việt. Linh Thú ở `mode=pet`. `tab=anim` có con to để soát khớp và con nhỏ đúng cỡ trong trận, nút cho sáu động tác, thanh chỉnh `windup`, nút Đổi dồn dập để thử trộn, nút Khung xương. `tab=skill` diễn chiêu trong trận.

`tools/pet/pose_strip.mjs` chụp trang này thành một dải tư thế, bước từng khung cố định nên hai lần chụp so được với nhau. Cần server dev đang chạy và `playwright-core`. Lệnh: `node tools/pet/pose_strip.mjs --pet ho_bao --out ho_bao.png`.

### 13.7. Thứ tự soát một tướng mới
1. Dò thủng mảnh, `group=all`. Sửa rig trước, vì động tác đẹp trên rig hở cũng vô ích.
2. Soát animation dạng lưới cho `idle`, `run`, `slash`, `cast`, `hit`, `die`.
3. Xưởng động tác cho từng đòn riêng.
4. VFX Lab ở `slow=0.25`, rồi tốc độ thật. Nhìn mốc chạm: vũ khí, dấu trúng và số sát thương phải tới cùng lúc.
5. `critique.ts` và test của thư mục `puppet`.

## 14. VFX kỹ năng: ý tưởng và kiến trúc

![Tuyệt kỹ của Quan Vũ trong trang thử VFX](media/chieu-quan-vu.gif)
### 14.1 Bài toán và hướng giải
Game có hơn ba trăm chiêu cần hình riêng, chạy trên điện thoại, trong khung màn dọc. Ba yêu cầu kéo ngược nhau: chiêu nào cũng phải nhận ra được, máy yếu vẫn mượt, thêm chiêu mới không phải sửa engine. Cách làm ở đây:

| Quyết định | Lý do | Cái giá |
| --- | --- | --- |
| Mô phỏng trận (`packages/sim`) không biết gì về hình, chỉ phát sự kiện | Trận chạy được ở máy chủ, chạy lại đúng từng bước, đổi hình không đổi kết quả | Phần vẽ phải tự khớp thời điểm với sự kiện |
| Mỗi chiêu là một timeline JSON | Chỉnh trực tiếp trong trang thử, không build lại, test kiểm được cả bộ | Hình phức tạp vẫn phải viết code (tiền tố `x_`) |
| Mọi thứ lấy từ pool cấp phát sẵn | Không sinh rác lúc combo dày | Pool đầy thì hiệu ứng bị bỏ hoặc chạy ngay |
| Texture xám, màu nằm ở dải màu | Một ảnh dùng cho mọi hệ, mọi trang phục | Cần shader và bộ gom lưới riêng (chương 15) |
| Hiệu ứng chạy theo thời gian mô phỏng | Dừng hình, quay chậm, tốc độ x3 tự đúng cho mọi hiệu ứng | Phần phải chạy theo giờ thật cần đồng hồ riêng |

### 14.2 Bản đồ thư mục
| File trong `apps/game/src/battle/vfx/` | Việc |
| --- | --- |
| `FxStage.ts` | Sân hiệu ứng: các lớp, pool, lịch timeline, bộ chạy từng loại bước |
| `types.ts` | Kiểu dữ liệu của timeline, đạn, vệt vũ khí |
| `library.ts` | Gộp các file JSON, tra dữ liệu theo chiêu, giá trị mặc định khi chiêu không khai |
| `skills/*.json` | Dữ liệu chiêu, chia theo phe, thêm `monsters`, `combo`, `pets`, `skins/` |
| `FxSprites.ts`, `atlas.ts` | Pool sprite một nhịp và atlas hình cơ bản vẽ bằng code lúc khởi động |
| `Projectiles.ts` | Đạn: 18 loại, đường bay, vệt đuôi |
| `Ribbon.ts`, `WeaponTrail.ts` | Dải lưới hai mép, vệt vũ khí bám theo rối |
| `Lightning.ts`, `Dragon.ts` | Sét gấp khúc, rồng có xương |
| `StatusAuras.ts`, `HeroGlow.ts` | Hình bám theo trạng thái, hào quang theo cấp |
| `Modifiers.ts` | Hình của luật sân (vùng chậm, gai phản đòn, vùng nguy hiểm) |
| `material/` | Lớp vật liệu mới: shader, dải màu, bộ gom lưới (chương 15) |
| `custom/` | Hiệu ứng viết riêng (chương 17) |
| `packs.ts`, `packOwners.ts`, `packScan.ts` | Nạp và trả ảnh riêng theo trận |
| `skinTone.ts`, `weaponGlow.ts`, `glowLook.ts` | Đổi màu theo trang phục, theo cấp Binh Khí, theo bậc |

### 14.3 Lớp hiển thị
`FxStage` chia hiệu ứng thành bốn lớp theo thứ tự vẽ và chế độ trộn. `BattleView.ts` chèn lớp tướng vào giữa.

| Lớp | Trộn | Nằm ở | Chứa |
| --- | --- | --- | --- |
| `ground` | có phần thường, có phần cộng sáng | dưới chân tướng | vết nứt, trận đồ, vòng sáng, khói mực, chân hào quang |
| `over` | thường | trên tướng | bụi, đồ vật ném, đạo cụ có viền |
| `glow` | cộng sáng | trên `over` | vệt, vòng cung, sét, thân hào quang, hạt, vật liệu v2 |
| `top` | thường | trên cùng | đầu đạn có viền, chữ, sao mực |

Quy tắc chọn lớp: vật rắn có viền thì vào lớp trộn thường, ánh sáng thì vào lớp cộng sáng, thứ nằm trên đất thì vào `ground`. Đặt vật rắn vào lớp cộng sáng sẽ bị trong suốt và cháy trắng trên nền sáng.

`BattleView` đặt `unitLayer`, `fx.glow` và lớp số bay thành render group riêng. Khi hiệu ứng thêm bớt con, Pixi chỉ dựng lại danh sách lệnh của nhóm đó, không phải của cả trận.

### 14.4 Pool
Mọi pool cấp phát trong hàm dựng của `FxStage`: 64 sprite sáng, 24 sprite sáng trên đất, 16 vết đất, 700 hạt cộng sáng, 260 hạt bụi, 10 vệt lưỡi kiếm khí, 16 tia sét, 8 hào quang, 6 chữ, 24 đồ ném, 96 ô lịch. Mỗi phần tử chết được đổi chỗ với phần tử cuối mảng đang sống, nên vòng lặp chỉ đi qua phần đang dùng và không phải dịch mảng.

`FxSprites` giữ mỗi pool đúng một container, một chế độ trộn, một atlas. Nhờ vậy cả pool thường gộp thành một draw call. Hoạt ảnh của sprite là vài số (cỡ đầu, cỡ cuối, độ mờ, góc xoay, kiểu easing), không tạo tween.

Hai pool đặc biệt: rồng chỉ dựng khi chiêu đầu tiên gọi, còn `addUpdater(fn, dispose)` cho phép hiệu ứng riêng tự chạy đến khi `fn` trả `false`.

### 14.5 Vòng đời một chiêu
Một chiêu có hai mốc: lúc ra đòn (sự kiện `attack`, kèm `windup` là số giây lấy đà) và lúc chạm (sự kiện `impact`). Timeline lấy lúc chạm làm mốc 0, nên bước có `t` âm thuộc phần lấy đà.

```ts
cast(ctx: CastCtx, sv: SkillVfx, windup: number) {
  const tl = this.tl(sv);
  if (!tl) return;
  for (const ev of tl) if (ev.t < 0) this.schedule(Math.max(0, windup + ev.t), ev, ctx);
  this.pending.set(ctx.caster.snap.uid, { ctx, vfx: sv, until: this.now + windup + 1.5 });
}

impact(casterUid: string, targets: UnitView[], allies: UnitView[]) {
  const p = this.pending.get(casterUid);
  if (!p) return false;
  this.pending.delete(casterUid);
  // ... cập nhật mục tiêu thật và hướng đánh
  for (const ev of this.tl(p.vfx)!) if (ev.t >= 0) this.schedule(ev.t, ev, p.ctx);
  return true;
}
```

Vì sao tách hai lần gọi mà không lên lịch hết từ đầu? Tướng ra chiêu có thể bị choáng hoặc gục giữa lúc lấy đà. Khi đó `impact` không đến, phần sau mốc 0 không chạy, bản ghi chờ tự hết hạn sau `windup + 1.5` giây. Danh sách mục tiêu cũng chỉ chắc chắn ở lúc chạm.

`schedule` tìm ô trống trong 96 ô. Hết ô thì bước chạy ngay, thà sớm một chút còn hơn mất.

### 14.6 Từ sự kiện mô phỏng đến hình
`BattleView` chạy mô phỏng theo nhịp cố định 0,05 giây (`TICK` trong `packages/sim/src/battle/constants.ts`) và nội suy vị trí giữa hai nhịp. Mỗi sự kiện đi qua một hàm `handle`: phần tiếng nhận trước, rồi tới phần hình.

| Sự kiện | Hình tương ứng |
| --- | --- |
| `attack` | Rối diễn động tác, tốc độ tính sao cho khung chạm trùng `windup`; bật vệt vũ khí; gọi `fx.cast`; cut-in nếu là tuyệt kỹ |
| `shoot` | Phóng đạn, thời gian bay lấy từ `flight` của sự kiện nên đạn tới đúng lúc |
| `impact` | Mỗi lần trúng: tia theo kiểu đòn, số bay, rung, chớp; sau đó `fx.impact` |
| `dash`, `knockback` | Bụi và vệt kéo theo thân |
| `status` | `StatusAuras` và biểu tượng trạng thái |
| `petCast`, `petImpact` | Chiêu Linh Thú, cùng timeline với một caster giả |
| `phase`, `wave`, `rules` | Đổi pha boss, đợt quái, luật sân |

Chiêu không có timeline vẫn xem được. `library.ts` suy ra kiểu trúng đòn theo thứ tự: dữ liệu chiêu, loại đạn, động tác, cuối cùng là `cut`. Tuyệt kỹ chưa có timeline dùng `ultImpact` trong `BattleView` (vòng sóng, vòng sáng, rung, dừng hình 80 ms). Nhờ bậc dự phòng này, một tướng mới chơi được ngay từ khi mới có số liệu.

### 14.7 Hướng và điểm neo
`CastCtx` giữ người ra chiêu, mục tiêu, đồng đội, màu chiêu và hướng đánh. Mọi góc trong dữ liệu viết cho tướng quay phải, engine nhân với `caster.facing`. Phe địch vì thế không cần dữ liệu riêng. Hiệu ứng viết riêng phải tự nhân `facing`, đây là lỗi hay gặp nhất khi thử với phe bên kia.

### 14.8 Nạp và trả ảnh riêng
Ảnh riêng của từng tướng khá nhiều, nạp hết thì tốn bộ nhớ GPU. Module chỉ đăng ký gói ảnh lúc import, chưa tải gì:
```ts
const pack = atlasPack(`/vfx/p51/${heroId}/atlas`, a => { atlas = a; });
```

Trước trận, `useBattlePacks` nhận danh sách đơn vị, tra bảng `PACK_OWNERS` trong `packOwners.ts` rồi nạp đúng những gói cần. Gói không thuộc ba trận gần nhất (`KEEP_BATTLES = 3`) bị trả. Pixi không đếm tham chiếu, `Assets.unload` hủy texture ngay, nên chỉ được trả gói của trận đã đóng.

Quên khai chủ của gói là lỗi dễ mắc. `packScan.ts` quét mã nguồn tìm đường dẫn ảnh, `packs.test.ts` báo đỏ khi thiếu dòng trong `packOwners.ts`.

### 14.9 Trang phục và cấp trang bị
- `skinTone.ts`: trang phục khai bốn màu, mọi màu trong timeline được ánh xạ theo độ sáng sang bốn màu đó. Không phải chép timeline.
- Trang phục cần hình khác hẳn thì khai khóa `<id chiêu>@<id trang phục>` trong `skills/skins/`. `skinVfxKey` tìm khóa này trước, không có mới dùng cách đổi màu.
- `weaponGlow.ts`: Binh Khí từ cấp 20 làm vệt ngả màu phe, từ cấp 30 đậm và dài hơn. Chỉ đổi tint và bề rộng.

### 14.10 Lỗi hay gặp
- Hiệu ứng `x_...` viết sai tên không ném lỗi lúc chạy, chỉ im lặng. Chạy `skills.test.ts` để bắt.
- Đòn nội tại (`passive`) chỉ đọc `timeline`, không đọc `timelineV2`. Khai mỗi `timelineV2` thì nội tại không có hình.
- Đồ vẽ thêm vào lớp mà quên hàm `dispose` của `addUpdater` sẽ còn lại sau khi trận bị xóa giữa chừng.

## 15. Texture trắng tô dải màu

![Một texture trắng và ba dải màu khác nhau](media/to-dai-mau.webp)
### 15.1 Vì sao texture chỉ có xám
Ảnh hiệu ứng vẽ sẵn màu gặp ba vấn đề. Mỗi hệ cần một bản riêng. Ảnh nền trong suốt bị viền tối hoặc viền trắng khi thu nhỏ rồi trộn cộng sáng. Màu tint nhân đều cả ảnh nên ngọn lửa chỉ ra một màu cam phẳng, không có lõi trắng và rìa đỏ.

Cách ở đây: ảnh nguồn là hình trắng tới xám trên nền đen. Độ sáng của ảnh là cường độ năng lượng. Khi vẽ, shader dùng cường độ làm vị trí tra trên một dải màu. Chỗ mạnh ra trắng nóng, chỗ yếu ra đỏ sẫm. Đổi dải màu là đổi hệ.

| Cách | Số ảnh cho 17 bảng màu | Lõi khác rìa | Tan dần theo hình |
| --- | --- | --- | --- |
| Ảnh màu sẵn | 17 | có | chỉ mờ đều |
| Ảnh trắng nhân tint | 1 | không | chỉ mờ đều |
| Ảnh xám tra dải màu | 1 | có | có, nhờ nhiễu |

### 15.2 Mã hóa hai kênh
Atlas dùng hai kênh, không dùng alpha:
- Kênh R là cường độ, dùng để tra màu.
- Kênh G là hình, tức độ phủ. Dùng để ăn mòn và làm mặt nạ.

Tách hai kênh vì hai thứ này khác nhau. Giữa một vòng khói, cường độ thấp nhưng vẫn thuộc hình. Bỏ alpha vì trình duyệt nhân alpha vào màu khi giải mã ảnh, làm hỏng dữ liệu ở vùng mờ.

### 15.3 Dải màu
`material/ramps.ts` vẽ mọi dải vào một texture 256 x 512, mỗi dải cao 4 điểm, chứa tối đa 128 dải. Một dải là danh sách mốc:
```ts
fire: [[0, 0x000000], [0.16, 0x3a0a05], [0.4, 0xa22a0e], [0.62, 0xe0641f], [0.82, 0xf6b35c], [1, 0xfff1d8]]
```

Có 17 dải gốc: `fire`, `ember`, `frost`, `thunder`, `water`, `jade`, `poison`, `dark`, `blood`, `gold`, `holy`, `sakura`, `violet`, `buddha`, `earth`, `ink`, `silver`. Mốc 0 phải là đen, vì lớp cộng sáng cộng cả phần nền. Riêng `ink` không bắt đầu từ đen vì vẽ ở lớp trộn thường.

Chiêu không khai `ramp` thì `rampFor(color)` chọn dải theo sắc của màu chiêu. Màu gần xám rơi vào `silver`. Thêm dải mới bằng `registerRamp(name, stops)`, ghi đè tạm trong lúc vẽ bằng `withRampOverride`.

### 15.4 Shader, từng bước
Đoạn lõi trong `material/shader.ts`:
```glsl
vec3 m = texture(uMain0, vUV).rgb;
vec2 nz = texture(uNoise, vNoise).rg;
float n = mix(nz.r, nz.g, vExtra.y);
float shape = m.g;
float e = vParam.y;
float soft = max(vParam.z, 0.002);
float v = shape * (0.35 + 0.9 * n);
float mask = smoothstep(e, e + soft, v);
float inten = clamp(m.r * (0.3 + 0.75 * n) * vParam.w, 0.0, 1.0) * mask;
vec3 col = texture(uRamp, vec2(inten * 0.996 + 0.002, vParam.x)).rgb;
float a = vExtra.x * uColor.a;
```

1. Lấy cường độ và hình từ atlas.
2. Lấy hai loại nhiễu: khói tròn và vệt kéo dài. `vExtra.y` trộn giữa hai loại. Lửa và gió dùng vệt, khói dùng loại tròn.
3. Nhân hình với nhiễu, so với ngưỡng ăn mòn `e`. `e` tăng dần thì vùng yếu và vùng nhiễu thấp biến mất trước. Hình rách ra rồi tan như giấy cháy, không mờ đều.
4. `soft` là độ mềm của mép ăn mòn. Nhỏ thì mép sắc, lớn thì tan như sương.
5. Nhiễu cũng nhân vào cường độ, nên trong lòng hình có vân chuyển động.
6. Tra dải màu. Hệ số `0.996 + 0.002` giữ tọa độ ở giữa điểm ảnh, không lẫn sang dải bên cạnh.

Bước cuối khác nhau theo lớp. Lớp cộng sáng xuất `vec4(col * a * smoothstep(0.0, 0.12, inten), 0.0)`. Lớp thường xuất `k = mask * shape * a` và `vec4(col * k, k)`.

### 15.5 Gom lưới
Pixi có bộ gom sprite sẵn nhưng không mang được tham số riêng từng sprite như ngưỡng ăn mòn hay dải màu. `material/VfxBatch.ts` tự ghi đỉnh vào một buffer mỗi khung, 13 số một đỉnh. Dải màu và ngưỡng nằm trong đỉnh nên trăm hiệu ứng khác hệ vẫn là một lệnh vẽ.

`SharedV2Layers` dùng chung ba lưới cho cả sân: mực (4096 đỉnh), đất (8192), sáng (8192). Shader có 8 khe atlas, cộng dải màu và nhiễu là 10 texture, dưới mức 16 mà WebGL2 bảo đảm. Atlas riêng của tướng chiếm một khe, không thêm lệnh vẽ. Hết khe thì atlas đó nhận lưới riêng.

Với nhiều khe, shader phải chọn texture trong nhánh `if`. Đạo hàm để chọn mipmap phải tính ngoài nhánh bằng `dFdx`, `dFdy` rồi truyền vào `textureGrad`, nếu không mép hình có điểm nhiễu trên một số GPU.

Lưới đầy thì phần thêm bị bỏ, không báo lỗi. Đó là chủ ý.

### 15.6 Phần tử V2Fx và luật chuyển động
`material/V2Fx.ts` giữ 360 phần tử. `spawn(x, y, opts)` nhận tên khung, dải màu, cỡ, thời lượng, vận tốc, độ xoay, ngưỡng hiện và tan. Ba luật làm hiệu ứng có lực:
- Bung nhanh rồi chậm: cỡ theo `1 - 2^(-10x)`, gần đủ cỡ ngay phần đầu.
- Không đứng yên: sau khi bung vẫn trôi, xoay hoặc cuộn nhiễu.
- Kết thúc bằng ăn mòn, từ mốc `fadeAt`. Lúc hiện cũng là ăn mòn chạy ngược trong `fadeIn`.

### 15.7 Đóng atlas v2
`tools/vfx-tex/build_v2.py` lấy ba nguồn: ảnh dùng chung trong `art/vfx/v2/`, các khung vẽ bằng numpy (`dot`, `lick`, `band`, `edge`, `ring`, `streak`, `puff`) và ảnh theo nhóm trong từng thư mục con, mỗi thư mục có `frames.json`:
```json
{ "name": "dv_drum", "sheet": "sheet_a_v1.png", "box": [0, 0, 384, 512], "max": 200 }
```

Các trường khác: `gamma` (mặc định 0.95), `fadeLeft`, `fadeY`, `anchors`. Với mỗi khung, script làm lần lượt:
1. Cắt ô, đổi sang xám, nhân cửa sổ mềm ở mép để không có vạch cắt.
2. Trừ 0,03 để nền gần đen thành đen hẳn, xén sát phần sáng hơn 0,04.
3. Chuẩn hóa theo phân vị 99,5 rồi mũ `gamma` để ra cường độ.
4. Hình là `smooth(0.02, 0.32)` của độ sáng, nên vùng xám nhạt vẫn thuộc hình.
5. Thu nhỏ, xếp kệ trong bề rộng 2048, chừa 4 điểm giữa các khung.

Đầu ra là `atlas.webp`, `atlas.json` và `noise.webp` trong `apps/game/public/vfx/v2/`. Nhiễu dùng hạt giống cố định nên chạy lại cho cùng kết quả. Tên trùng hoặc atlas đầy thì script dừng với thông báo.

```bash
python tools/vfx-tex/build_v2.py
```

Cần `numpy` và `Pillow`.

### 15.8 Script đóng gói riêng
| Script | Ảnh nguồn | Kết quả | Kỹ thuật đáng xem |
| --- | --- | --- | --- |
| `art/vfx/skins/lu_bo_chu_re/build.py` | xám trên nền đen, lưới 3 x 2 | atlas hai kênh | ba khung ngựa dùng chung khung cắt và mức chuẩn hóa để chuỗi không nhảy |
| `art/vfx/dragon/build_dragon.py` | mảnh rồng rời trên nền xanh lá | atlas mảnh và dải thân | tìm chu kỳ vảy bằng tự tương quan để thân lặp không lộ mối nối |
| `art/vfx/thach_sanh/build.py` | đạo cụ có viền | từng ảnh `.webp` có alpha | tách mảnh bằng thành phần liên thông |
| `art/vfx/ton_ngo_khong/build.py` | phân thân và gậy trên nền xanh | spritesheet của Pixi | báo lỗi khi số mảnh khác dự kiến |

Hai dòng đầu và hai dòng cuối là hai loại tài nguyên khác nhau. Năng lượng đi đường xám và dải màu. Vật có viền, có màu thật đi đường ảnh thường.

### 15.9 Thêm một khung mới
1. Chuẩn bị ảnh hình trắng xám trên nền đen tuyệt đối, chừa lề quanh hình, không chữ, không viền ô.
2. Đặt vào thư mục nhóm trong `art/vfx/v2/`, thêm dòng vào `frames.json`.
3. Chạy `build_v2.py`, xem lại số khung và mức đầy script in ra.
4. Trong timeline dùng bước `mat` với `v2frame` là tên khung.

### 15.10 Lỗi hay gặp
- Nền ảnh nguồn không đen hẳn thì quanh hiệu ứng có ô vuông mờ. Tăng mức trừ nền hoặc làm sạch ảnh.
- Dải màu có mốc 0 khác đen gây cùng triệu chứng ở lớp cộng sáng.
- Hiệu ứng cháy trắng khi nhiều lớp chồng nhau. Giảm `power` trước, đừng giảm `alpha`, vì `power` còn đổi cả màu.
- Hình hiện rồi tắt cụt là do `fadeAt` quá gần 1.

## 16. Timeline kỹ năng dạng dữ liệu
### 16.1 Cấu trúc một chiêu
Mỗi file trong `apps/game/src/battle/vfx/skills/` có hai phần: `heroes` (vệt vũ khí theo tướng) và `skills` (theo id chiêu). Một mục chiêu có các trường:

| Trường | Ý nghĩa |
| --- | --- |
| `anim` | Động tác của rối, phải có trong `ANIMS` |
| `projectile` | Kiểu đạn: `kind`, màu, `size`, `arc`, `spin`, `count`, `spread` |
| `hit` | Kiểu trúng: `cut`, `pierce`, `blunt`, `magic`, `fire`, `ice`, `shock`, `poison`, `water`, `wind`, `holy`, `dark` |
| `hitRamp` | Dải màu của tia trúng khi muốn khác mặc định |
| `power` | Cỡ hiệu ứng trúng. Mặc định tuyệt kỹ 1.8, đòn khác 1 |
| `trail` | Vệt vũ khí riêng cho chiêu |
| `timeline` | Các bước dùng atlas cũ, cũng là bản dự phòng khi atlas v2 không nạp được |
| `timelineV2` | Các bước dùng vật liệu mới. Có thì được ưu tiên |

`library.ts` gộp tất cả thành một bảng. Khóa trùng giữa hai file là lỗi, test bắt được.

### 16.2 Trường chung của một bước
| Trường | Ý nghĩa |
| --- | --- |
| `t` | Giây tính từ lúc chạm, âm là đang lấy đà |
| `fx` | Loại bước |
| `at` | Điểm neo |
| `dx`, `dy` | Lệch khỏi neo, `dx` theo hướng mặt |
| `delay` | Trễ thêm bên trong bước |
| `color`, `ramp` | Màu cho atlas cũ, dải màu cho v2 |
| `layer` | `add`, `normal` hoặc `ground` |
| `priority` | 0 trang trí, 1 thường, 2 phản hồi trúng đòn. Dùng khi hạt gần chạm trần |

Thời lượng và cỡ tính bằng giây và pixel sân. Góc tính bằng độ: 0 là phía trước mặt, âm 90 là thẳng lên.

### 16.3 Điểm neo
| `at` | Vị trí |
| --- | --- |
| `caster`, `casterCenter` | Chân, giữa thân người ra chiêu |
| `weapon`, `front` | Mũi vũ khí, ngay trước mặt |
| `target`, `targetFeet` | Từng mục tiêu, bước lặp lại cho mỗi mục tiêu |
| `targets`, `targetsFeet` | Tâm của cả nhóm mục tiêu, chỉ chạy một lần |
| `allies` | Từng đồng đội được tác động |

Khác nhau giữa `target` và `targets` rất quan trọng cho hiệu năng. Bước 30 hạt neo ở `target` với năm địch là 150 hạt, đúng bằng trần của cả sân.

### 16.4 Bảng các loại bước
Số trong ngoặc là mặc định trong mã.

| Nhóm | `fx` | Tham số chính |
| --- | --- | --- |
| Hạt | `burst` | `frame`, `count`, `color`, `color2`, `speed`, `life`, `gravity`, `size`, `angle`, `spread`, `drag`, `stretch`, `radius` |
| Hình đơn | `sprite` | `frame`, `from` (0.3), `to` (1.5), `dur` (0.3), `rot`, `spin`, `flat`, `alpha` |
| Mặt đất | `ring` | `from` (0.3), `to` (2.5), `dur` (0.45), `flat` (0.35) |
| | `crack` | `size` (1), `dur` (1.4) |
| | `spikes` | `length`, `spacing`, `interval`, `height`, `hold` |
| Chém | `arc` | `radius` (200), `inner` (0.55), `arcFrom` (200), `arcTo` (-60), `dur` (0.16), `hold` (0.22) |
| | `slashwave` | `length` (460), `width` (34), `velocity` (1200) |
| Tia | `beam` | `length` (560), `width` (70), `dur` (0.6) |
| | `lightning` | `count` (1), `width` (12), `dur` (0.3) |
| | `chain` | `interval` (0.07), `width` (9), `dur` (0.28) |
| | `pillar` | `width` (90), `height` (360), `dur` (0.7) |
| Bao quanh | `aura` | `radius` (70), `dur` (1.5) |
| | `dome` | `radius` (110), `dur` (1.2) |
| Vật bay | `projectile` | `projectile` là một kiểu đạn đầy đủ, `velocity` (900) |
| | `rain` | `frame`, `count` (12), `radius` (130), `dur` (0.6) |
| | `toss` | `frames`, `count`, `height`, `dur` |
| | `gust` | `count` (6), `length` (220), `width` (14), `dur` (0.7), `velocity` (900) |
| Linh thú | `dragon` | `arrive`, `width`, `height`, `breath`, `dive`, `params.skin`, `params.path` |
| Thân tướng | `afterimage` | `count` (5), `interval` (0.05), `alpha` (0.5), `dur` (0.3) |
| Trúng thêm | `hit` | `type` (cut), `power` (1.5) |
| Toàn màn | `shake` | `amount` (0.3) |
| | `hitstop` | `ms` (60) |
| | `slowmo` | `factor` (0.3), `ms` (300) |
| | `flash` | `alpha` (0.4), `dur` (0.2) |
| | `bloom` | `scale` (2.4), `dur` (0.35) |
| | `shockwave` | `dur` (0.8), `amplitude`, `wavelength` |
| | `zoom` | `strength` (0.2), `dur` (0.4) |
| Chữ | `text` | `text`, `size` (46 pixel), `dur` (0.8) |
| Vật liệu v2 | `wisp` | `count`, `radius`, `size`, `velocity` (4.2), `inward`, `power` |
| | `sigil` | `v2frame`, `size`, `flat`, `spin` (0.7), `power` |
| | `band` | `radius` (210), `flat` (0.38), `arcFrom` (200), `arcTo` (-60), `width` (110) |
| | `flames` | `count`, `radius`, `height`, `life` |
| | `mat` | `v2frame`, `size`, `from`, `to`, `rot`, `velocity`, `stretch`, `fadeIn`, `fadeAt`, `ink` |
| Viết riêng | `x_<tên>` | Các trường trên và `params` tự do |

`mat` là bước đa năng nhất: đặt một khung v2 bất kỳ, cho lớn dần, xoay, cuộn vân và tan. Phần lớn chiêu mới chỉ cần `mat`, `wisp`, `sigil`, `burst` và nhóm toàn màn.

`text` tính cỡ bằng pixel. Ghi `size: 1.2` thì chữ cao hơn một pixel và không ai thấy. Test chặn cỡ dưới 8.

### 16.5 Phân tích một chiêu thật
Tuyệt kỹ `ths_ult` "Tiếng Đàn Thần" của Thạch Sanh. Số liệu ở `packages/data/src/heroes/datviet.json`: lấy đà 0,5 giây, mê hoặc toàn địch, gây sát thương hàng trước. Hình ở `apps/game/src/battle/vfx/skills/datviet.json`, mục `timelineV2`.

| `t` | Bước | Người xem thấy |
| --- | --- | --- |
| -0.48 | `x_thach_sanh_lute` ở giữa thân, dài 1.15 giây | Cây đàn bật ra, rung theo nhịp gảy |
| -0.45 | `sigil` khung `dv_drum`, dải `jade`, cỡ 230; `wisp` 4 luồng hút vào | Trận đồ mở dưới chân, khí tụ về người |
| -0.39 | `mat` khung `dv_sound` cỡ 110; `burst` 2 nốt nhạc | Vòng âm thứ nhất |
| -0.26 | `mat` `dv_sound` cỡ 130 | Vòng thứ hai, lớn hơn |
| -0.14 | `mat` `dv_sound` cỡ 150 | Vòng thứ ba |
| -0.04 | `x_thach_sanh_link` và `x_thach_sanh_stream` tới từng địch | Dải âm phóng tới, kịp chạm ở mốc 0 |
| 0 | `text` "TÌNH TANG"; `flash` alpha 0.06 | Tiếng đàn thành chữ, chớp rất nhẹ |
| 0.08 | `x_thach_sanh_spell`, `wisp`, `burst` nốt trên từng địch | Tim hồng quay trên đầu kẻ bị mê |
| 0.22 | `mat` khung `slashArc` xoay 140 độ; `shake` 0.4; `hitstop` 60 | Nhát chém vào hàng trước, đòn có sức nặng |
| 0.3 | `sigil` dưới chân từng địch | Dấu ấn còn lại |
| 0.42 | `mat` `dv_sound`, `burst`, `shake` 0.25 | Dư âm |
| 0.45 | `mat` `dv_sound` quanh người đánh | Khép lại ở nơi bắt đầu |

Vài điều rút ra:
- Ba vòng âm cách nhau 0,13 và 0,12 giây, cỡ tăng dần. Mắt đọc thành nhịp đàn, đồng thời đoán được lúc đòn tới.
- Thứ bay tới địch bắt đầu trước mốc 0. Đợi tới 0 mới phóng thì sát thương hiện trước hình.
- Hai cú rung khác độ lớn. Rung bằng nhau thì không biết đâu là đòn chính.
- Chớp chỉ 0.06, dừng hình 60 ms. Tuyệt kỹ xuất hiện liên tục trong trận, phần toàn màn phải tiết chế.

### 16.6 Thêm VFX cho chiêu mới chỉ bằng JSON
1. Xác định id chiêu, phe và `cast` trong `packages/data/src/heroes/<phe>.json`.
2. Mở `vfx.html`, chọn tướng và chiêu, bật quay chậm 0.25 để thấy mốc chạm.
3. Viết phần lấy đà trong khoảng từ âm `cast` tới 0. Bước sớm hơn `cast` bị dồn về đầu, không chạy trước được.
4. Viết phần chạm từ 0 tới khoảng 0,5 giây. Đặt một `shake` và một `hitstop` vào nhịp mạnh nhất.
5. Thêm một hai bước tàn dư rồi dừng.
6. Bấm "Chép JSON" và dán vào file của phe. Trang thử chỉ sửa trong bộ nhớ.
7. Xem lại với phe bên kia, với một mục tiêu và năm mục tiêu.
8. Chạy test dữ liệu:
```bash
pnpm --filter @nxt/game exec vitest run src/battle/vfx/skills.test.ts
```

Mẫu khởi đầu cho một chiêu lửa đánh cả nhóm, id chỉ là ví dụ:
```json
"vi_du_ult": {
  "anim": "cast",
  "hit": "fire",
  "power": 1.5,
  "timelineV2": [
    { "t": -0.4, "fx": "sigil", "at": "caster", "ramp": "fire", "size": 220, "dur": 1.2 },
    { "t": -0.4, "fx": "wisp", "at": "casterCenter", "ramp": "fire", "count": 4, "radius": 80, "size": 110, "dur": 0.5, "inward": true },
    { "t": 0, "fx": "flames", "at": "targetsFeet", "ramp": "fire", "count": 8, "radius": 130, "height": 170 },
    { "t": 0, "fx": "mat", "at": "targets", "v2frame": "slashArc", "ramp": "fire", "size": 260, "from": 0.6, "to": 1.2, "dur": 0.4, "fadeAt": 0.4 },
    { "t": 0, "fx": "shake", "amount": 0.45 },
    { "t": 0, "fx": "hitstop", "ms": 70 },
    { "t": 0.08, "fx": "burst", "at": "targets", "frame": "fire", "count": 14, "color": "#ffb35c", "color2": "#a22a0e", "speed": [120, 360], "life": [0.3, 0.7], "gravity": -160, "size": 0.5 }
  ]
}
```

### 16.7 Khi nào phải viết code
| Nhu cầu | Cách |
| --- | --- |
| Hình nở, xoay, tan tại chỗ | JSON |
| Vật bay từ người đánh tới địch theo đường đơn giản | `projectile` hoặc `rain` |
| Vật bám theo tay hoặc thân đang chuyển động | Code, đọc vị trí mỗi khung |
| Vật đi qua nhiều mục tiêu, hoặc có bước chân khớp quãng đường | Code |
| Nảy, chồng, đếm số lần trúng | Code |
| Dải nối hai người đang di chuyển | Code |

Trước khi viết mới, tìm trong `custom/` đã có mẫu gần giống chưa. Hiệu ứng của tướng khác cùng phe gọi lại được bằng tên.

### 16.8 Lỗi hay gặp
- Thêm bước vào `timeline` nhưng không thấy gì: chiêu có `timelineV2` nên `timeline` không chạy.
- Đòn thường hồi máu hoặc tăng sức không sinh sự kiện `shoot`, nên không có đạn mặc định. Phải tự có bước bay tới đồng đội. Test kiểm điều này.
- `slowmo` đặt trong đòn thường làm cả trận ì. Chỉ dùng cho một vài tuyệt kỹ.

## 17. Hiệu ứng viết riêng
### 17.1 Hợp đồng
Mỗi hiệu ứng riêng là một hàm, đăng ký theo tên trong `apps/game/src/battle/vfx/custom/<phe>.ts`:
```ts
type CustomFx = (stage: FxStage, ev: FxEvent, p: FxPoint, ctx: CastCtx, color: number) => void;
```

Tên theo mẫu `x_<id tướng>_<tên>`, của trang phục là `x_skin_<id trang phục>_<tên>`. `custom/index.ts` gộp các bảng, riêng trang phục được gom tự động qua `import.meta.glob`. Khung chung của hầu hết hàm:
1. Tạo vật, đặt vào lớp đúng.
2. Gọi `stage.addUpdater(dt => {...}, dispose)`.
3. Mỗi khung đọc lại vị trí người đánh và mục tiêu, tính trạng thái theo thời gian đã trôi.
4. Trả `false` khi hết, `dispose` gỡ vật khỏi lớp.

Dùng `dt` được truyền vào, đừng dùng GSAP hay `performance.now()`. Nếu không hiệu ứng vẫn chạy khi trận dừng hình.

### 17.2 Danh sách mẫu
| Mẫu | File | Kỹ thuật chính |
| --- | --- | --- |
| Rồng | `vfx/Dragon.ts` | Khớp bám theo lịch sử đường đi của đầu |
| Vệt vũ khí | `vfx/WeaponTrail.ts`, `vfx/Ribbon.ts` | Lấy mẫu hai điểm trên lưỡi, nội suy cong |
| Sét | `vfx/Lightning.ts` | Đường gấp khúc gieo lại nhiều lần mỗi giây |
| Dải nối, dòng chảy | `vfx/custom/datviet.ts` (`link`, `stream`) | Vẽ dải vào lưới chung, phần tử trôi trên đường cong |
| Chiến mã | `vfx/custom/tamquoc.ts` (`Steed`) | Khung chạy theo quãng đường |
| Đoàn rước | `vfx/custom/skins/lu_bo_chu_re.ts` | Hàng đợi va chạm theo khoảng cách |
| Đại bàng | `vfx/custom/datviet.ts` (`thsEagle`) | Lượn theo cung, rơi có gia tốc |
| Chín đuôi | `vfx/custom/thanma.ts` (`dkyTailsFan`) | Chín dải mọc lệch nhịp |
| Phân thân | `vfx/custom/thanma.ts` (`tnkClones`) | Pha bay lên, pha rơi, nén khi chạm đất |
| Cung | `vfx/custom/datviet.ts` (`thsBow`) | Vẽ theo tay, dây rung tắt dần |
| Hạt bàn tính, tiền chồng | `vfx/custom/heroes/dai_hiep_doi_no.ts` | Trọng lực, nảy một lần, đếm theo mục tiêu |
| Núi mọc | `vfx/custom/datviet.ts` (`stHill`) | Neo đáy, bật lên, đá văng |
| Hào quang cấp | `vfx/HeroGlow.ts` | Bản sao mờ của rối, chép tư thế liên tục |

Mọi đường dẫn trong bảng tính từ `apps/game/src/battle/`.

### 17.3 Rồng có xương
Cách nghĩ đầu tiên thường là chuỗi khớp, khớp sau kéo theo khớp trước ở khoảng cách cố định. Cách đó cắt góc: đầu rẽ một cung rộng, đuôi đi đường tắt, trông như sợi dây.

`Dragon.ts` làm khác. Đầu ghi vị trí vào vòng đệm mỗi 3 pixel. Khớp thứ `i` đứng tại điểm cách đầu `i * spacing` tính theo độ dài đường đã đi. Mọi khớp đi qua đúng những điểm đầu từng đi qua, thân uốn như rắn trườn. Chi phí chỉ là tra và nội suy.

Các chi tiết làm rồng thật hơn:
- Khi đổi hướng ngang, rồng lật người thay vì chạy ngửa bụng. Hệ số lật ghi cùng lịch sử, nên chỗ xoắn chạy dọc thân từ cổ tới đuôi.
- Thân vẽ bằng một ảnh rồng nguyên vẹn trải trên dải 81 mẫu. Riêng đầu giữ cứng để không méo mặt.
- Ở khúc cua gấp, mép trong của dải bị giới hạn theo bán kính cong, nếu không các tam giác chồng lên nhau thành hình quạt.
- Lúc biến mất, tan từ đuôi lên đầu.

Đường bay đặt bằng `flyPath(points, dur, opts)`, là đường Catmull-Rom qua các điểm. `setPathPoint` cho phép sửa điểm cuối giữa đường khi mục tiêu di chuyển.

### 17.4 Vệt vũ khí
Mỗi khung lấy hai điểm trong tọa độ sân: gốc lưỡi và mũi vũ khí. Giữ 14 mẫu, chia mỗi đoạn làm 4 bằng Catmull-Rom rồi đổ vào `Ribbon`. Hai lớp: dải màu và lõi sáng hẹp hơn.

Vệt chỉ bật trong một cửa sổ quanh lúc chạm, mặc định từ nửa khoảng lấy đà tới 0,12 giây sau. Vệt bật suốt động tác nhìn rối và làm mờ nhát chém chính. Động tác nhiều nhịp khai danh sách nhịp, vệt bật lại cho từng nhịp.

`WeaponTrail` còn cung cấp hướng vung thật. Tia trúng `cut` xoay theo hướng này, nên đường rách trên địch cùng chiều với lưỡi kiếm.

`Ribbon` cấp phát buffer một lần. Khi số điểm ít hơn sức chứa, các điểm thừa dồn về điểm cuối, tạo tam giác diện tích 0 thay vì cấp lại lưới.

### 17.5 Sét
Đường thẳng chia 14 điểm, mỗi điểm lệch ngang một lượng ngẫu nhiên, hai đầu giữ nguyên. Hình được gieo lại 30 lần mỗi giây. Vẽ hai lần: lớp ngoài rộng có màu và lõi trắng. Gieo lại mỗi khung ở 60 hình một giây làm sét mờ thành một dải, gieo thưa thì giống ảnh chụp.

Bước `chain` nối lần lượt từ vũ khí tới mục tiêu thứ nhất, thứ hai, mỗi bước trễ 0,07 giây. Mắt thấy điện chạy chứ không phải nhiều tia cùng lúc.

### 17.6 Sinh vật chạy
Lỗi thường thấy là chân trượt trên đất. `Steed` chọn khung theo quãng đường đã đi chứ không theo thời gian: lấy quãng đường chia độ dài sải chân, nhân 6 khung. Ngựa chậm lại thì chân chậm theo, dừng thì đứng yên.

Đoàn rước trong `lu_bo_chu_re.ts` thêm một ý: sắp mục tiêu theo khoảng cách, đoàn chạy tới đâu thì mục tiêu đó mới bật hiệu ứng trúng. Sau người cuối, đoàn chạy thêm một đoạn rồi mới tan, không khựng tại chỗ.

### 17.7 Đạo cụ có vật lý
Không cần engine vật lý. Mỗi vật là vị trí, vận tốc, gia tốc rơi. Hạt bàn tính của Đại Hiệp Đòi Nợ rơi với trọng lực 1500, chạm đất thì vận tốc đổi dấu và còn 0,38, nảy một lần rồi nằm. Dây cung của Thạch Sanh dùng cosin tắt dần sau khi buông.

Số đồng tiền chồng trên từng địch lưu trong `WeakMap` theo đơn vị. Đơn vị bị hủy thì bộ đếm tự mất, không cần dọn.

### 17.8 Đá rơi và núi
Mưa đá không cần code: bước `rain` với `frame: "rock"` thả đá từ 560 pixel phía trên, rơi 0,32 giây. Chỉ một phần ba số viên có hiệu ứng chạm đầy đủ, phần còn lại là viên phụ, nên mưa dày mà không vượt trần hạt.

Núi mọc cần neo ở đáy ảnh. Cỡ tăng nhanh rồi vượt nhẹ, kèm rung, bụi và vài mảnh đá có gia tốc rơi. Đoạn cuối núi chìm xuống thay vì mờ đi.

### 17.9 Hào quang bám theo thân
`HeroGlow` tạo một bản sao trắng, mờ của các mảnh rối rồi liên tục chép tư thế từ rối thật. Quầng thân vốn đã mờ nên chỉ cần chép cách một khung, đỡ nửa công. Vầng sáng ôm đúng dáng tướng kể cả lúc vung tay. Vòng tròn sáng sau lưng rẻ hơn nhưng nhìn như đèn nền.

`StatusAuras` vẽ trạng thái đang có như cháy, choáng, khiên. Mỗi đơn vị hiện tối đa ba, ưu tiên miễn nhiễm, khiên, choáng rồi tới các loại nhẹ hơn. Tất cả ghi vào lưới chung nên không thêm lệnh vẽ.

### 17.10 Thêm một hiệu ứng riêng
1. Chép một hàm gần giống trong `custom/<phe>.ts`, đổi tên theo mẫu.
2. Cần ảnh riêng thì dùng `heroAtlas(heroId)` ở `custom/heroes/heroAtlas.ts` hoặc `atlasPack`, rồi khai chủ trong `packOwners.ts`.
3. Khi ảnh chưa về, vẽ thay bằng khung v2 chung hoặc bỏ qua, không ném lỗi.
4. Đặt tham số hay chỉnh vào `ev.params` để chỉnh được trong trang thử.
5. Thử ba trường hợp: mục tiêu chết giữa chừng, không có mục tiêu, người đánh ở phe phải.

## 18. Chiêu Siêu Việt, Hợp Kích và điện ảnh
### 18.1 Bốn mức nhấn mạnh
| Loại | Khung hình | File | Có chặn trận không |
| --- | --- | --- | --- |
| Tuyệt kỹ | Dải chân dung dọc trên đầu tướng | `apps/game/src/battle/UltStrip.ts` | Trận chậm còn 0,7 |
| Siêu Việt, Thiên Mệnh | Băng mực chéo giữa màn, chân dung lớn | `apps/game/src/battle/TcCutin.ts` | Trận chậm còn 0,5 |
| Hợp Kích | Hai chân dung lao vào từ hai mép | `apps/game/src/battle/ComboCutin.ts` | Trận chậm còn 0,7, cut-in dài 0,9 giây |
| Thắng không mất tướng | Nét cọ và chữ ngang màn | `apps/game/src/battle/vfx/cinema.ts` | Chạy sau khi trận kết thúc |

Tuyệt kỹ xảy ra nhiều lần mỗi trận nên không che sân. Khung càng lớn thì phải càng hiếm. Game idle mà bắt người chơi chờ cut-in ở mọi chiêu thì họ sẽ tắt hết.

Mô phỏng không biết cut-in tồn tại. Mọi thứ ở chương này chỉ làm chậm phần hiển thị, kết quả trận không đổi.

### 18.2 Dải chân dung của tuyệt kỹ
Hằng số trong `ULT`: tối nền 0,08 giây, mở dải 0,08, giữ 0,5, đóng 0,15. Nền tối 0,5, tướng khác tối 0,25. Trạng thái tại một thời điểm do hàm thuần `stripLook(t, outAt, outDur)` tính, nên test được mà không cần Pixi.

Hai tuyệt kỹ sát nhau thì dải đang đứng được giữ ít nhất 0,32 giây rồi nhường. Yêu cầu chờ quá 0,7 giây bị bỏ, vì hình trễ còn tệ hơn không có hình.

Dải chạy theo giờ thật nhân tốc độ trận, tối đa gấp đôi. Ở tốc độ x3 mắt không kịp đọc tên chiêu nếu dải cũng nhanh gấp ba. Dải không dùng GSAP, vì nút bỏ qua trận dừng toàn bộ tween.

Chân dung được cắt sẵn thành canvas nhỏ, không giữ cả ảnh lớn trên GPU.

### 18.3 Cut-in Siêu Việt
`TC_CUT`: băng trượt vào 0,22 giây, tên đóng dấu ở mốc 0,2, rút lúc 0,95. Tên bắt đầu ở cỡ 180% rồi dập xuống 100%, chạm thì màn rung.

Khi màn đang bận, `push` trả `false` và `BattleView` chuyển sang dải tên nhỏ. Riêng Thiên Mệnh của tướng UR được chờ, tối đa 3,2 giây. Khi có tuyệt kỹ đồng đội chen vào, cut-in lớn chủ động nhường.

Chế độ giảm chuyển động bỏ phần trượt và dập, chỉ hiện rồi tắt.

### 18.4 Hợp Kích
Hai tướng của một cặp tạo hai sự kiện `attack` cùng mã Hợp Kích. Sự kiện đầu mở cut-in, sự kiện sau bị nuốt để không hiện hai lần. Phần đòn thêm của cặp có timeline riêng, khóa `combo_<id cặp>` trong `skills/combo.json`, đi qua đúng đường ống của chiêu thường.

### 18.5 Rung, dừng hình, quay chậm
| Công cụ | Cách tính | Dùng cho |
| --- | --- | --- |
| Rung | Cộng vào `trauma` (tối đa 1), biên độ là bình phương nhân 22 pixel, giảm 1,7 mỗi giây thật | Sức nặng |
| Dừng hình | Trận đứng trong số ms thật, lấy mức lớn nhất đang chờ | Khoảnh khắc chạm |
| Quay chậm | Nhân `dt`, nhiều yêu cầu thì lấy hệ số nhỏ nhất | Đòn chót, cut-in |
| Chớp | Lớp phủ một màu | Chuyển nhịp |
| Zoom mờ, sóng méo | Filter toàn màn | Rất ít chiêu |

Bình phương `trauma` làm rung nhỏ gần như không thấy, rung lớn rất rõ. Nhờ vậy nhiều đòn thường cộng dồn không làm màn hình lắc liên tục.

Người chơi bật "bỏ hoạt ảnh tuyệt kỹ" thì trong 3 giây sau mỗi tuyệt kỹ, `slowMo` từ timeline bị bỏ qua và dừng hình giới hạn ở 40 ms. Timeline không cần biết tùy chọn này.

### 18.6 Đạo diễn và camera
Thư mục `apps/game/src/battle/director/` nhận tín hiệu (`start`, `ult`, `tc`, `down`, `end`...) và trả về tư thế camera mỗi khung. Không có đạo diễn thì trận chạy với khung mặc định.

`Camera.ts` có bốn cảnh:

| Cảnh | Tỉ lệ | Tốc độ đuổi | Thời lượng | Khi nào |
| --- | --- | --- | --- | --- |
| `tc` | 1.1 | 3.5 | 0.7 giây | Siêu Việt |
| `punch` | 1.35 | 7 | 1.15 giây | Tuyệt kỹ đầu tiên của mỗi tướng phe ta |
| `wide` | 0.8 | 4 | 1.7 giây | Hai tuyệt kỹ trong 1,5 giây |
| `finish` | 1.3 | 5 | 1.9 giây | Hạ địch cuối, kèm quay chậm 0,3 |

Cảnh ưu tiên cao hơn thay cảnh thấp hơn. Vị trí luôn bị chặn trong biên của ảnh nền, nên không lộ mép sân. Các phép tính là hàm thuần, xem `camera.test.ts`.

`Theater.ts` thêm khung phim, phụ đề và băng tên cho chế độ xem lại. `Recorder.ts` chép khung 9:16 từ canvas sang canvas 720 x 1280 rồi ghi bằng `MediaRecorder`, kèm luồng tiếng. Trình duyệt hỗ trợ mp4 thì dùng, không thì webm.

### 18.7 Màn thắng không mất tướng
`cinema/plan.ts` giữ mốc thời gian, `cinema/flawless.ts` vẽ, `cinema/art.ts` nạp ảnh. Tổng dài 2,33 giây: nền tối, nét cọ quét ngang trong 0,24 giây, từng chữ rơi cách nhau 0,09 giây, dấu đóng ở mốc 0,6.

Nét cọ hiện dần bằng 8 lát dọc bật nối tiếp, không dùng mask. Mask trong Pixi tốn thêm lượt vẽ, còn tám lát chung texture thì gộp được. Đồng hồ có chế độ tay (`cinemaClock.manual`) để trang thử bước từng khung.

### 18.8 Lỗi hay gặp
- Đặt cut-in chạy theo thời gian mô phỏng: cut-in tự làm chậm trận nên tự làm chậm chính nó.
- Hai nguồn cùng đặt quay chậm rồi nguồn xong trước trả tốc độ về 1. Phải lấy giá trị nhỏ nhất và mốc hết hạn riêng.
- Thêm khung lớn mà quên báo bận cho các khung khác, hai chân dung sẽ chồng nhau.

## 19. Sân đấu và cảm giác đòn đánh
### 19.1 Ba lớp không khí
`apps/game/src/battle/stage/Stage.ts` thêm chiều sâu cho ảnh nền tĩnh:
- `back`: hạt thời tiết và đàn chim bay ngang, vẽ ngay sau nền.
- `veil`: bóng mây và hai dải sương trôi chậm, trên nền và dưới tướng.
- `front`: tiền cảnh mực ở mép dưới, dịch ngược camera với hệ số 0,15 để tạo cảm giác gần.

Đồng hồ của sân là giờ thật nhân hệ số quay chậm. Tốc độ x3 không làm mưa rơi nhanh gấp ba, dừng hình không làm sương đứng lại. Quay chậm thì cả thế giới chậm theo, đúng ý điện ảnh.

### 19.2 Thời tiết theo chương
`stage/theme.ts` khai mẫu thời tiết với số hạt ở chất lượng cao:

| Mẫu | Hạt | Mẫu | Hạt |
| --- | --- | --- | --- |
| `petals` | 22 | `embers` | 26 |
| `jade` | 20 và sương | `paper` | 16 |
| `leaves` | 20 | `rain` | 40 |
| `fireflies` | 18 | `mistThick` | sương dày và 10 hạt bụi |
| `motes` | 22 | `snow` | 30 |

Trần là 40 hạt. Chất lượng tự động nhân 0,75, chất lượng thấp là 0 hạt và bỏ cả sương, mây, chim. `CHAPTER_THEME` gán mẫu cho chương, `themeForBg` tra từ đường dẫn ảnh nền. Thêm sân mới: thêm ảnh nền, thêm dòng trong bảng, xem ở `src/vfx-lab/stage.html`.

### 19.3 Con dấu
`Stamp.ts` hiện "Khai Chiến", "Chiến Thắng", "Thất Bại", "Hết Giờ". Dấu bắt đầu ở cỡ 1,4, dập xuống trong 0,18 giây, giữ 0,27 rồi tan trong 0,15. Tổng 0,6 giây, đủ đọc mà không bắt chờ.

### 19.4 Một đòn trúng gồm những gì
Khi `impact` tới, `BattleView` chồng nhiều phản hồi nhỏ. Bỏ bớt từng cái một trong trang thử sẽ thấy ngay cái nào đang tạo lực.

| Phản hồi | Đòn thường | Chí mạng | Siêu Việt | Tuyệt kỹ |
| --- | --- | --- | --- | --- |
| Rung | 0.07 | 0.2 | 0.16 | 0.3 |
| Dừng hình | không | 45 ms | theo timeline | theo timeline |
| Cỡ tia trúng | 1 | nhân 1.35 | 1.4 | 1.8 |
| Số bay | nhỏ | lớn, màu riêng | theo sát thương | cộng dồn thành tổng |

Thêm vào đó là rối giật lùi, thân chớp trắng, vụn bay theo hướng đánh và tiếng. Dừng hình chỉ dành cho đòn đáng chú ý. Đòn nào cũng dừng thì trận 5 đấu 5 đứng nhiều hơn chạy.

### 19.5 Số bay
`fx/Floaters.ts` giữ 40 chữ `BitmapText`. Ba vấn đề phải giải:
1. **Chồng số.** Mỗi mục tiêu có một cột. Số mới hiện ở chân cột, số cũ bị đẩy lên một nấc. Tối đa 4 số một cột.
2. **Số nào quan trọng.** So với trung bình trượt của trận. Đòn gấp 1,9 lần trung bình được vẽ lớn. Ngưỡng cố định sẽ sai khi người chơi mạnh lên.
3. **Tuyệt kỹ nhiều nhịp.** Các lần trúng cộng dồn vào một số tổng, chỉ hiện khi có hơn một lần trúng và ngớt 0,45 giây.

Cả hệ thống dùng một hàm trong ticker, không tạo tween cho từng số. `fx/numfmt.ts` viết đầy đủ số dưới 10.000, lớn hơn thì ba chữ số có nghĩa kèm Nghìn, Triệu, Tỷ.

### 19.6 Biểu tượng trạng thái
`StatusIcons.ts` nướng các biểu tượng vào một atlas ở độ phân giải gấp ba rồi dùng sprite. Vẽ bằng `Graphics` thì mỗi lần đổi là dựng lại lưới. Thứ tự: khống chế trước, tăng giảm chỉ số sau. Biểu tượng nháy khi còn dưới một giây.

Ngoài biểu tượng còn có hình bám thân từ `StatusAuras`. Hình cho biết ngay tướng đang bị gì, biểu tượng cho biết đủ danh sách.

### 19.7 Liên trảm
`streak.ts` đếm số địch gục trong cửa sổ 3 giây mô phỏng. Từ 2 trở lên hiện bộ đếm, từ 3 thì rung. Quái triệu hồi, mồi nhử và cổng không tính. `bestStreak` tính lại từ nhật ký trận, nên màn kết quả khớp với trong trận kể cả khi người chơi bỏ qua.

### 19.8 Sân thu nhỏ
`clash/ClashStage.ts` là cảnh gọn cho màn tháp: hai đội đứng đối nhau, chạy vào, giao tranh theo kịch bản. Kết quả lấy từ `simulateBattle`, cảnh chỉ minh họa. Khi đứng yên ticker bị giới hạn khung hình để đỡ tốn pin. `clashShot.ts` dùng lại bảng loại đạn của `Projectiles.ts`.

### 19.9 Lỗi hay gặp
- Hạt thời tiết đặt trên lớp tướng làm khó đọc trận. Chỉ tiền cảnh ở mép dưới được nằm trên.
- Ghi `zIndex` mỗi khung làm Pixi sắp xếp lại liên tục. `BattleView` chỉ ghi khi thứ tự trước sau thật sự đổi.
- Tính số bay lớn theo máu tối đa của địch thì boss không bao giờ có số lớn.

## 20. Ngân sách hiệu năng VFX
### 20.1 Tiền đi vào đâu
Trên điện thoại, VFX thường nghẽn vì tô điểm ảnh chứ không vì số tam giác. Thứ tự nên nghi ngờ: filter toàn màn hình, resolution, nhiều lớp cộng sáng lớn chồng nhau, số draw call, rồi mới tới tính toán JavaScript.

### 20.2 Các trần cứng
| Thứ | Trần | Ở đâu |
| --- | --- | --- |
| Hạt sống cùng lúc | 150 | `ParticleBudget` trong `apps/game/src/battle/fx/Particles.ts` |
| Phần tử v2 | 360 | `material/V2Fx.ts` |
| Bước chờ lịch | 96 | `FxStage.ts` |
| Hạt thời tiết | 40 | `stage/theme.ts` |
| Số bay | 40 | `fx/Floaters.ts` |
| Trạng thái vẽ trên một đơn vị | 3 | `StatusAuras.ts` |

Ngân sách hạt chia theo `priority`. Hạt trang trí (0) chỉ được dùng tới 70% trần, hạt thường (1) tới 92%, phản hồi trúng đòn (2) được dùng hết. Gần trần thì số hạt xin bị giảm theo tỉ lệ thay vì cắt cụt. Hạt đang sống không bao giờ bị giết, vì mắt thấy ngay chỗ biến mất.

### 20.3 Ngân sách bloom
Bloom đẹp nhưng đắt. Nếu mỗi tuyệt kỹ tự bật, các cửa sổ nối nhau và bloom gần như bật suốt. `bloomBudget.ts` quản lý tập trung:
- Mỗi lần mở kéo dài 500 ms, nghỉ 1000 ms. Vậy bloom bật nhiều nhất một phần ba thời gian.
- Xin trong lúc đang mở thì gộp vào, chỉ nhấp sáng thêm.
- Xin trong lúc nghỉ thì bỏ qua.
- 150 ms cuối mờ dần để không giật sáng lúc tắt.

Filter chỉ đặt trên lớp `fx.glow`, không đặt trên cả sân.

### 20.4 Tự điều chỉnh chất lượng
`apps/game/src/battle/perf.ts` có ba lựa chọn: tự động, cao, thấp. Chế độ tự động dùng bốn bậc:

| Bậc | Thay đổi |
| --- | --- |
| 0 | Đầy đủ |
| 1 | Resolution tối đa 1,5 |
| 2 | Thêm: tắt filter toàn màn |
| 3 | Thêm: resolution 1 |

Luật chuyển bậc dựa trên p95 của 120 khung gần nhất, xét mỗi 250 ms:
- Hạ khi p95 trên 20 ms liên tục 2 giây.
- Nâng khi p95 không quá 17,5 ms liên tục 12 giây, và đã cách lần hạ trước ít nhất 20 giây.
- Vừa nâng mà phải hạ lại trong 30 giây thì khóa, phiên này không nâng lên bậc đó nữa.

Hạ nhanh, nâng chậm, có vùng đệm giữa hai ngưỡng. Thiếu một trong ba điều này thì chất lượng nhảy qua nhảy lại, khó chịu hơn cả chậm. Dùng p95 thay trung bình vì người chơi cảm nhận khung giật, không cảm nhận trung bình.

Bậc được lưu vào `localStorage` và dùng cho lần sau. Lần đầu thì đoán: RAM từ 2 GB trở xuống vào bậc 2, RAM từ 4 GB hoặc 4 nhân trở xuống vào bậc 1. Phần quyết định là hàm thuần `tierStep`, dễ viết test.

### 20.5 Tránh giật lúc chiêu đầu tiên
Giật ở lần đầu ra chiêu thường do biên dịch shader và đẩy texture lên GPU. `BattleView` có hai bước chuẩn bị: `warmFilters` vẽ thử các filter vào ảnh 16 x 16, `warmTextures` đẩy trước texture của trận.

### 20.6 Đo trong trận
Thêm `?debug=1` vào địa chỉ để hiện bảng nhỏ: FPS, p95, draw call, bậc chất lượng. Khi bảng bật, `window.__nxtPerf` có `summary()` và `reset()` để đo một đoạn cụ thể.

### 20.7 Đo có kịch bản
`apps/game/perf.html` chạy ba cảnh cố định bằng đúng code của game:

| `scene` | Nội dung |
| --- | --- |
| `battle` | Trận 5 đấu 5 nhiều tuyệt kỹ, hạt giống cố định |
| `defense` | Giữ Cổng, sóng quái dồn dày |
| `gacha` | Chiêu mộ 10 thẻ, có cut-in thẻ hiếm |

Chạy tự động, sau khi đã mở máy chủ dev ở một cửa sổ khác:
```bash
pnpm --filter @nxt/game dev
node tools/perf/run.mjs --url http://localhost:5190 --scenes battle,defense --cpu 4 --dpr 2 --repeat 3
```

Công cụ dùng Chrome hoặc Edge đã cài, bóp CPU theo `--cpu`, khung 390 x 844. Nó cần `playwright-core`, gói này không khai trong `package.json`. Cài ở nơi khác thì trỏ bằng biến môi trường `NXT_PLAYWRIGHT`. Kết quả gồm FPS trung bình, p50, p95, p99, khung dài nhất, số khung trên 20 ms, draw call và đỉnh hạt.

Tìm hàm tốn thời gian: chạy thêm `--profile`, rồi tóm tắt file thu được:
```bash
node tools/perf/top.mjs <file.cpuprofile> --n 30 --filter battle/
```

Muốn đo bản build thay vì bản dev, dùng `tools/perf/vite.perf.config.mts`, chỉ build riêng trang đo.

### 20.8 So sánh trước và sau
Các cờ trong `perfFlags` tắt được từng tối ưu trên cùng một bản build. Ví dụ `filters=0` tắt filter, `groups=0` bỏ render group, `icons=0` vẽ biểu tượng kiểu cũ, `warm=0` bỏ bước làm nóng, `fixes=0` tắt tất cả. Đo hai lần cùng hạt giống, chỉ khác một cờ, thì chênh lệch mới có nghĩa.

Chrome bóp CPU không mô phỏng GPU yếu. Kết quả dùng để so sánh, còn kết luận về filter và resolution phải đo trên điện thoại thật bằng `perf.html?auto=1`.

### 20.9 Quy tắc khi thêm hiệu ứng
- Không tạo `Graphics`, `Text`, `Sprite` mới trong hàm chạy mỗi khung.
- Không thêm filter lên từng đơn vị.
- Dùng khung sẵn trong atlas trước khi thêm ảnh. Ảnh ngoài atlas cắt lô vẽ.
- Trong một lớp, đừng xen kẽ chế độ trộn. Mỗi lần đổi là một draw call.
- Bước nhiều hạt neo ở `targets`, không neo ở `target`.
- Hạt trang trí ghi `priority: 0`.

## 21. Âm thanh
### 21.1 Vì sao tạo âm bằng code
Phần lớn âm trong game không có file. Mỗi âm là một hàm sinh ra mẫu PCM lúc game chạy.

| | File âm | Sinh bằng code |
| --- | --- | --- |
| Dung lượng tải | tăng theo số âm | chỉ là mã nguồn |
| Biến thể cho mỗi đòn | thêm file | đổi vài hệ số |
| Độ to đồng đều | xử lý từng file | chuẩn hóa trong một hàm |
| Chi phí | mạng | CPU ở lần đầu |
| Chất âm | tùy nguồn | hợp với tiếng ngắn, kiểu hoạt hình |

Ngoại lệ là hai file sprite cho màn trang phục, xem mục 21.8.

### 21.2 Các file
| File trong `apps/game/src/audio/` | Việc |
| --- | --- |
| `dsp.ts` | Khối dựng: dao động, nhiễu, lọc, dây gảy, vang, méo, chuẩn độ to |
| `recipes.ts` | Công thức của từng âm |
| `sounds.ts` | Bảng phối: nhóm, dB, ưu tiên, giới hạn |
| `gen.ts`, `synth.worker.ts`, `cache.ts` | Sinh âm, chạy trong Worker, lưu lại |
| `engine.ts` | Phát, trộn, giới hạn giọng, âm lượng |
| `battleSfx.ts` | Ghép sự kiện trận với âm |
| `music.ts` | Nhạc nền theo nốt |
| `gacha.ts`, `shop.ts`, `tower.ts`... | Âm của từng màn |

`sounds.ts` tách khỏi `recipes.ts` để gói chính chỉ mang bảng số liệu nhẹ. Công thức nằm trong gói của Worker.

### 21.3 Sinh âm trong Worker
1. Engine gửi danh sách id cho Worker, thứ hay dùng trước.
2. Worker xem kho IndexedDB `nxt-audio-cache`. Có thì trả luôn.
3. Chưa có thì chạy công thức ở 32.000 Hz, một kênh, rồi lưu dạng Int16.
4. Buffer chuyển về luồng chính bằng transfer, không sao chép.

Khóa kho tính từ mã công thức, nên sửa công thức là kho cũ tự hết hiệu lực. Bản dev không dùng kho. Trình duyệt không có Worker thì sinh trên luồng chính.

Hạt giống ngẫu nhiên tính từ id và số biến thể. Cùng một âm giống nhau trên mọi máy, lỗi nghe thấy ở máy này tái hiện được ở máy khác.

Một số nhóm ít gặp như mê cung, bang chiến, boss được hoãn. Chúng sinh lúc rảnh, khi gọi `prepareFor(screen)`, hoặc ở lần phát đầu.

### 21.4 Đọc một công thức
```ts
ui_click: {
  make(r) {
    const b = buffer(0.07);
    osc(b, 0, 0.06, glide(1800, 900, 0.02), ad(0.001, 0.018), { gain: 0.8 });
    noise(b, 0, 0.01, ad(0.0003, 0.002), r, { gain: 0.3, filter: { type: 'hp', f: 3000 } });
    return finish(b, { fade: 0.005 });
  }
}
```

Một tiếng trượt từ 1800 xuống 900 Hz tạo thân, một chớp nhiễu lọc cao tạo cú chạm. `ad` là bao âm lượng tăng rồi giảm.

Tiếng chém dựng theo cùng cách với nhiều lớp hơn: nhiễu trượt xuống là lưỡi kiếm xé gió, `thump` là sức nặng ở tần số thấp, `partials` là vài tần số lệch nhau nghe như kim loại, `drive` làm dày, `reverb` đặt vào không gian. Nghe thiếu lực thì thêm phần thấp, nghe đục thì giảm phần giữa.

`finish` là bước bắt buộc: bỏ lệch DC, cắt đuôi im lặng, đưa về cùng độ to cảm nhận, chặn đỉnh ở 0,97 và vuốt cuối. Nhờ vậy số dB trong `sounds.ts` so sánh được giữa các âm.

### 21.5 Giới hạn giọng
Trận 5 đấu 5 ở tốc độ x3 có thể xin hàng trăm âm mỗi giây. `engine.ts` lọc qua nhiều tầng:
1. `cool`: cùng một âm xin lại quá sớm thì gộp.
2. `max`: mỗi âm có số giọng tối đa, vượt thì tắt giọng cũ nhất.
3. Trần chung: 16 giọng trên điện thoại, 28 trên máy bàn. Đầy thì lấy chỗ của giọng ưu tiên thấp hơn hoặc bằng, không có thì bỏ âm mới.
4. Nhiều âm cùng lúc thì mỗi âm nhỏ đi. Âm ưu tiên từ 8 trở lên không bị giảm.

Mỗi lần phát lệch cao độ một chút theo `pv` và xoay vòng biến thể, tránh cảm giác lặp máy móc. Âm ưu tiên từ 9 ép nhạc nền xuống 5 dB trong 0,9 giây.

Đường tiếng đi qua một compressor rồi một limiter ở cuối, nên cao trào không vỡ tiếng.

### 21.6 Khớp tiếng với trận
`BattleSfx` nhận cùng luồng sự kiện như phần hình. Âm chọn theo họ: tra trường `sfx` của chiêu, kiểu trúng, loại hiệu ứng, động tác, cuối cùng là mặc định cận chiến hoặc phép.

Tiếng vung có đỉnh nằm sau đầu file 0,11 hoặc 0,19 giây. `BattleSfx` phát sớm đúng chừng đó để đỉnh rơi vào lúc chạm. Đòn trúng nhiều người phát tối đa 4 tiếng, cách nhau 0,07 giây. Vị trí ngang trên sân đổi thành trái phải.

Âm có `follow: 'sim'` nhanh lên nhẹ theo tốc độ trận và trầm xuống khi quay chậm. Nhạc đi qua bộ lọc thấp cũng tối lại theo hệ số quay chậm. Hai thay đổi nhỏ này làm cảnh quay chậm có trọng lượng.

### 21.7 Nhạc nền
`music.ts` không có file nhạc. Bài là lưới nốt viết bằng chuỗi, 16 bước mỗi nhịp: `X`, `x`, `o`, `.` cho trống, tên nốt như `D5` cho giai điệu. Nhạc cụ là các âm sinh sẵn đổi tốc độ phát để ra cao độ.

Bộ lập lịch chạy mỗi 25 ms và đặt trước nốt trong 0,12 giây bằng đồng hồ của `AudioContext`. `setInterval` không đủ chính xác để giữ nhịp, còn đặt trước theo đồng hồ âm thanh thì chính xác tới từng mẫu. Tab bị treo thì bỏ nốt đã lỡ, không xả dồn.

Phần đánh dấu `layer: 'hi'` chỉ vang khi cường độ cao, bật sau tuyệt kỹ đầu tiên. Trận căng lên mà không phải đổi bài.

### 21.8 Sprite âm
Tiếng của màn trang phục nằm trong hai file ở `apps/game/public/audio/skin`, tạo bằng `tools/audio-skin/gen-skin-ui.cjs` và `gen-skin-s2.cjs`:
```bash
node tools/audio-skin/gen-skin-s2.cjs apps/game/public/audio/skin
```

Script in vị trí và độ dài từng đoạn. Chép các số đó vào bảng `SKIN_S2_SPRITE` trong `skinS2.ts`. File chỉ tải khi mở màn cần dùng, qua `audio.loadSprite`. Lưu ý `gen-skin-ui.cjs` dùng `Math.random`, nên chạy lại ra file nghe hơi khác.

### 21.9 Thêm một âm mới
1. Thêm dòng vào `sounds.ts`: nhãn, nhóm, dB, `pri`, `max`, `cool`, `pv`.
2. Thêm công thức cùng id vào `recipes.ts`, kết thúc bằng `finish`.
3. Nối vào nơi phát: họ âm trong `battleSfx.ts`, hoặc file của màn tương ứng.
4. Mở `audio.html`, nghe riêng, nghe trong trận chỉ có tiếng, rồi thử nút bão đòn.
5. Chạy test:
```bash
pnpm --filter @nxt/game exec vitest run src/audio/audio.test.ts
```

Test sinh mọi âm, kiểm không có mẫu hỏng, đỉnh nằm giữa 0,05 và 1, và mọi bảng trỏ tới âm có thật.

### 21.10 Lỗi hay gặp
- iOS không phát gì trước lần chạm đầu. Engine mở khóa ở cử chỉ đầu tiên, đừng phát nhạc ngay khi nạp trang.
- Âm lặp dày nghe như tiếng rè: tăng `cool` hoặc giảm `max`.
- Âm nghe tốt ở tai nghe nhưng mất trên loa điện thoại: thân âm nằm quá thấp, thêm phần từ 200 tới 800 Hz.
- Quên `finish` gây tiếng lụp bụp ở cuối âm.

## 22. Trang thử VFX

![Trang thử VFX](media/xuong-vfx.webp)
### 22.1 Vì sao có nhiều trang riêng
Tuyệt kỹ cần nạp đủ nộ mới ra, boss có pha cần đánh tới nửa máu. Chờ trong game để xem một thay đổi 0,05 giây thì không ai chỉnh kỹ. Mỗi trang thử dựng đúng class của game, chỉ thay phần điều khiển. Thứ thấy ở trang thử là thứ sẽ chạy trong trận.

Mở bằng máy chủ dev ở cổng 5190:
```bash
pnpm --filter @nxt/game dev
```

### 22.2 vfx.html
Nguồn là `apps/game/src/vfx-lab/main.ts`. Trang dựng `BattleView` thật, để mô phỏng đứng yên rồi tự phát sự kiện `attack` và `impact`. Các nhóm điều khiển:
- Chọn tướng, trang phục, chiêu, số mục tiêu, cách xếp mục tiêu.
- Phát, lặp, bật chí mạng, bật cut-in, tốc độ 1, 0.5, 0.25, 0.1.
- Dừng, bước 1 khung, bước 6 khung.
- Chỉnh động tác, vệt vũ khí, kiểu trúng, đạn bằng thanh trượt.
- Sửa thẳng JSON của chiêu, "Áp dụng" rồi "Chép JSON".
- Bắn thử 18 loại đạn, thử từng loại bước với tham số mẫu.
- Xem atlas, HUD FPS và draw call.

| Tham số | Giá trị |
| --- | --- |
| `mode` | `hero`, `pet` |
| `hero`, `target` | id tướng hoặc quái |
| `targets`, `allies` | số lượng |
| `layout` | `cluster`, `column` |
| `move` | `ult`, `basic`, `tc`, `combo`, `dash`, `knockback`, `showcase`, tên kiểu trúng, `fx:<bước>`, `shot:<loại đạn>` |
| `skin`, `combo`, `bg` | trang phục, cặp Hợp Kích, ảnh nền |
| `cutin=1`, `loop=0`, `slow=0.25` | cut-in, không lặp, tốc độ |
| `battle` | `ranged` hoặc `tc`, chạy trận thật |
| `v2=0` | tắt vật liệu mới để xem bản dự phòng |

Ví dụ xem chiêu đã phân tích ở chương 16:
```text
http://localhost:5190/vfx.html?hero=thach_sanh&move=ult&targets=3&slow=0.25
```

Trong console, `window.__lab` có `step(n)`, `play()`, `pause()`, `view`. Bước bằng `step` chạy được cả khi tab ở nền, tiện cho việc chụp ảnh tự động.

### 22.3 Các trang trong src/vfx-lab
| Trang | Xem gì | Tham số chính |
| --- | --- | --- |
| `stage.html` | Thời tiết, sương, tiền cảnh, con dấu | `ch`, `q`, `mode`, `grid`, `reduced` |
| `glow.html` | Hào quang theo cấp Binh Khí và bậc | `view`, `hero`, `w`, `b`, `prism`, `skin` |
| `boss.html` | Boss xuất hiện, đổi pha, đòn lớn | `boss`, `fight`, `lv` |
| `combo.html` | Cut-in và đòn Hợp Kích | `c`, `lv` |
| `cinema.html` | Màn thắng không mất tướng, từng khung | `bg`, `theater`, `art`, `light` |
| `gate.html` | Cổng, mảnh vỡ, đổi người | `ch`, `reduced`, `run` |
| `modifiers.html` | Hình luật sân | `kind`, `rules`, `speed`, `seed` |
| `tower.html` | Sân thu nhỏ của tháp | bảng điều khiển trong trang |
| `arena.html` | Màn Đấu trường | `reduced` |
| `enhance.html` | Hiệu ứng cường hóa | bảng điều khiển trong trang |
| `preview.html` | Sân xem trước ở màn chuẩn bị | `ch`, `mode`, `q`, `reduced` |

Nhiều trang nhận `reduced=1` để xem chế độ giảm chuyển động và `q=low` để xem chất lượng thấp. Nên xem cả hai trước khi coi hiệu ứng là xong.

Trang liên quan ở nơi khác: `anims.html` và `src/anim-lab/index.html` cho động tác, `src/seam-lab/index.html` cho mối nối rối, `modes.html` cho các chế độ trận, `src/labs/xem-tran/index.html` để xem một trận trọn vẹn, `audio.html` cho âm, `perf.html` cho hiệu năng.

### 22.4 Danh mục
`apps/game/src/labs/registry.json` liệt kê mọi trang: `id`, tên, nhóm, file, đường dẫn, mô tả, tham số và các bộ tham số sẵn. App Admin đọc file này để dựng màn "Công cụ test", nên không phải nhớ địa chỉ.

Thêm trang mới:
1. Tạo file HTML và mã trong `apps/game/src/vfx-lab/` (hoặc thư mục phù hợp).
2. Dựng class thật của game, tránh chép lại logic.
3. Đọc trạng thái ban đầu từ query để gửi được liên kết.
4. Có nút dừng và bước từng khung nếu hiệu ứng chạy theo thời gian.
5. Thêm mục vào `registry.json`. `registry.test.ts` báo đỏ khi có trang HTML chưa đăng ký.

Bản production không đóng gói trang thử. Đặt `VITE_LABS=1` lúc build thì có thêm các trang trong `LAB_PAGES` của `apps/game/vite.config.ts`. Các trang còn lại chỉ mở được bằng máy chủ dev.

### 22.5 Quy trình làm một chiêu
1. Mở `vfx.html` với tướng và chiêu, tốc độ 0.25. Ghi lại khung vũ khí chạm đích.
2. Dựng khung bằng ba bước: tụ lực, chạm, tàn dư. Chưa thêm chi tiết.
3. Xem ở tốc độ 1. Đọc được đòn đánh từ đâu tới đâu thì mới thêm hạt và chữ.
4. Tắt lần lượt từng bước. Bước nào tắt đi không thấy khác thì xóa.
5. Đổi sang nền sáng và nền tối, một và năm mục tiêu, phe trái và phe phải.
6. Bật trận thật (`battle=ranged`) và nhìn HUD. So draw call với lúc chiêu chưa chạy.
7. Nghe cùng tiếng. Hình đúng mà tiếng lệch vài chục ms vẫn thấy yếu.
8. Chép JSON vào file, chạy `skills.test.ts` và `packs.test.ts`.

## 23. Trận đấu: mô phỏng tất định

![Một trận 5 đấu 5](media/tran-dau.gif)

### 23.1 Ý tưởng

Trận đấu là một hàm thuần. Đưa vào hạt giống, hai đội, luật và danh sách lệnh người chơi đã bấm, hàm trả ra kết quả. Cùng đầu vào thì mọi máy ra cùng một trận, giống nhau tới từng lần chí mạng.

Toàn bộ phần này nằm ở `packages/sim`, không phụ thuộc thư viện nào, không biết tới PixiJS, trình duyệt hay cơ sở dữ liệu. Có ba nơi dùng nó:

- Client tạo một đối tượng `Battle` rồi gọi `step()` theo nhịp khung hình, vẽ theo các sự kiện trả về.
- Server gọi `simulateBattle(input, content)` chạy một mạch tới cuối để biết thắng thua thật.
- Script cân bằng và test chạy hàng nghìn trận trong Node để đo tỷ lệ thắng.

Vì sao chọn tất định thay cho để server chạy trận thời gian thực:

| Cách | Được | Mất |
|---|---|---|
| Client tính, gửi kết quả | Đơn giản nhất | Ai cũng sửa được kết quả |
| Server chạy thời gian thực, đẩy trạng thái | Chống gian lận tốt | Tốn kết nối và CPU suốt trận, mạng yếu là giật |
| Hai bên cùng chạy một hàm tất định (dự án này) | Trận mượt dù mạng yếu, server chỉ tốn một lần chạy ngắn lúc nộp, xem lại trận chỉ cần lưu hạt giống và lệnh | Phải giữ kỷ luật: không `Math.random`, không giờ máy, không phép toán khác nhau giữa các engine JavaScript |

### 23.2 Bản đồ file

| File | Việc |
|---|---|
| `packages/sim/src/types.ts` | Mọi kiểu dữ liệu: tướng, chiêu, hiệu ứng, đầu vào, log, sự kiện |
| `packages/sim/src/rng.ts` | Bộ sinh số ngẫu nhiên có hạt giống |
| `packages/sim/src/formation.ts` | Lưới 3x3, trận pháp, duyên, tính chỉ số, lực chiến |
| `packages/sim/src/validate.ts`, `advice.ts`, `insight.ts` | Soát dữ liệu tướng, lời khuyên xếp trận, gợi ý sau khi thua |
| `packages/sim/src/spawns.ts` | Dò trước tướng nào sẽ được gọi ra giữa trận để client tải sẵn hình |
| `packages/sim/src/battle/core.ts`, `state.ts`, `constants.ts` | Lớp `Battle` và vòng `step()`, trạng thái một đơn vị, mọi hằng số |
| `packages/sim/src/battle/targeting.ts`, `movement.ts` | Chọn mục tiêu, di chuyển, giữ hậu, lướt, hất văng |
| `packages/sim/src/battle/effects.ts`, `status.ts` | Sát thương, hồi máu, buff, trạng thái |
| `packages/sim/src/battle/passives.ts`, `kit.ts`, `kit2.ts` | Nội tại và các hiệu ứng đặc biệt (chiêu nhiều nhịp, sổ ghi đòn) |
| `packages/sim/src/battle/modifiers.ts`, `phases.ts`, `waves.ts`, `pet.ts`, `combo.ts` | Luật sân, pha boss, sóng quái, Linh Thú, Hợp Kích |

### 23.3 Đầu vào và đầu ra

`BattleInput` gồm `seed`, hai đội `left` (người chơi) và `right` (địch), cùng các phần tùy chọn: `maxTime`, `inputs` (lệnh đã bấm), `mode`, `modifiers` (luật sân), `waves` và `gate` cho chế độ thủ cổng.

`mode` có bốn giá trị: `campaign`, `arena`, `boss`, `defense`. Mỗi đơn vị trong đội (`UnitInput`) chỉ ghi id tướng, ô đứng, cấp, sao, và các phần cộng thêm đã quy về hai dạng chung là `Bonus` (chỉ số) và `PassiveEffect` (nội tại). Trang bị, bảo vật, vũ khí riêng, thiên phú, kỹ năng bang đều đổ về hai dạng này ở `packages/core/src/heroInput.ts`. Nhờ vậy sim không cần biết trong game có bao nhiêu hệ thống nuôi tướng.

`BattleLog` trả về người thắng, thời lượng, máu và nộ cuối, sát thương từng người, toàn bộ sự kiện và danh sách lệnh đã áp. Đưa `log.inputs` trở lại `BattleInput.inputs` là chạy lại đúng trận đó.

### 23.4 Bước thời gian

Một bước (`TICK`) là 0,05 giây, tức 20 bước mỗi giây. Vị trí hiển thị được client nội suy giữa hai bước nên trận vẫn mượt ở 60 khung hình.

Thời gian được làm tròn về phần nghìn sau mỗi lần cộng để sai số dấu phẩy động không tích lại. Thứ tự việc trong một bước là cố định, và đổi thứ tự là đổi kết quả trận:

1. Áp lệnh người chơi đã tới hạn, phát sự kiện mở màn (trận pháp, duyên), gỡ luật sân hết hạn.
2. Tính nấc hăng máu, chạy nội tại đầu trận ở bước 1.
3. Sinh sóng quái, trừ máu thiêu và độc.
4. Đạn bay tới nơi thì áp đòn.
5. Từng đơn vị: hết hạn buff, di chuyển, choáng, chạm đòn, rồi nghĩ xem làm gì tiếp.
6. Đẩy nhau ra khi đứng chồng, Linh Thú, nội tại định kỳ, luật sân, đơn vị tạm hết giờ, kênh chiêu.
7. Kiểm tra kết thúc. Hết giờ (mặc định 90 giây, boss 60 giây) thì bên phòng thủ thắng.

Các đơn vị được xếp theo ô đứng lúc dựng trận nên `uid` luôn ổn định: `L0` là phe trái ô 0, `R4` là phe phải ô 4, đơn vị sinh giữa trận có thêm chữ như `Ls1` (gọi ra), `Rw3` (sóng quái), `Lg1` (Cổng).

### 23.5 Ngẫu nhiên có hạt giống

```ts
next(): number {
  this.s = (this.s + 0x6d2b79f5) >>> 0;
  let t = this.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
```

Đây là mulberry32: trạng thái 32 bit, chỉ dùng phép toán nguyên nên mọi engine ra cùng bit. Hàm `hashSeed('campaign', 12)` băm FNV-1a một chuỗi thành hạt giống, dùng khắp nơi cần nội dung sinh tự động mà không muốn lưu: đội địch của ải, hàng trong cửa hàng, bảng việc công tác.

Ba bẫy đã gặp và cách tránh:

- `Math.hypot` và `Math.pow` không bắt buộc cho cùng bit giữa V8 và JavaScriptCore. Sim tính khoảng cách bằng `Math.sqrt`, tính lũy thừa bằng hàm riêng `powDet`.
- Khi hai mục tiêu bằng điểm nhau, luôn phân định bằng thứ tự trong mảng.
- Tính năng mới không được gọi `rng` khi không dùng tới. Gọi thừa một lần là toàn bộ các lần chí mạng phía sau lệch đi, trận cũ chạy lại ra kết quả khác.

### 23.6 Chỉ số và lực chiến

`heroStats` ở `packages/sim/src/formation.ts` tính chỉ số gốc:

```text
chỉ số = gốc x hệ số bậc x (1 + 0,085 x (cấp - 1)) x hệ số sao x hệ số Siêu Việt x (1,1 nếu đã Thức Tỉnh)
```

Tốc cộng 0,5 mỗi cấp chứ không nhân, vì nhân theo cấp thì tướng cấp 100 đánh nhanh gấp chín lần. Chí mạng và né chỉ cộng 0,5 điểm phần trăm mỗi sao. Boss nhân ba máu và 1,25 công. Sau đó `unitStats` cộng trận pháp, duyên, thưởng phe, nội tại tĩnh và `bonus` từ bên ngoài. Lúc vào trận máu còn nhân thêm `HP_SCALE` 3,6 để trận đủ dài mà xem.

Lực chiến chỉ là số để so sánh, không tham gia vào trận:

```text
lực chiến = máu x 0,25 + công x 2,2 + thủ x 1,6 + tốc x 3 + (chí mạng + né) x 900
```

### 23.7 Công thức sát thương

Mọi đòn đánh đi qua `dealDamage` ở `packages/sim/src/battle/effects.ts`. Phần lõi:

```ts
const round = 1 + Math.floor(b.time / ROUND_SEC);
let mult = eff.mult;
if (eff.statScale) mult += b.stat(src, eff.statScale.stat) * eff.statScale.k;
if (eff.perFoe) mult *= 1 + eff.perFoe * livingFoes(b, src);
let dmg = atk * mult * (1 + (eff.scalePerRound ?? 0) * (round - 1));
let d = Math.max(0, b.stat(dst, 'def'));
if (eff.ignoreDef) d *= 1 - Math.min(1, eff.ignoreDef);
const k = defK(b, src.level);
dmg *= 1 - d / (d + k);
const counter = b.content.factions[src.def.faction]?.beats === dst.def.faction;
if (counter) dmg *= COUNTER_MULT;
```

Sau đó nhân các hệ số tình huống (đánh boss, đánh kẻ mất máu, đánh kẻ đang bị khống chế, cường hóa chiêu kế, Hợp Kích, nội tại, ghi tên, giảm sát thương), nhân chí mạng nếu trúng, nhân hăng máu, nhân dao động ngẫu nhiên 0,95 tới 1,05, làm tròn và tối thiểu 1.

Thủ dùng dạng `d / (d + k)` nên không bao giờ chặn hết, và mỗi điểm thủ thêm vào có giá trị giảm dần. Vấn đề của công thức này là `k` cố định: thủ nhân theo cấp còn `k` đứng yên, nên ở cấp cao mọi đòn đều như gãi ngứa. `defK` giữ `k` bằng 900 tới cấp 140, từ đó tăng theo đường cong tăng trưởng chỉ số mũ 2,3 của cấp người đánh.

| Số | Giá trị | Ở đâu |
|---|---|---|
| Chí mạng | nhân 1,6 | `CRIT_MULT` |
| Khắc phe | nhân 1,15 | `COUNTER_MULT` |
| Né tối đa | 60% | `MAX_DODGE` |
| Hồi máu | công x hệ số chiêu x 3,6 x 0,5, hoặc theo phần trăm máu | `effects.ts` |
| Tam Tài đỡ thay | 30% sát thương, trong 320 px | `GUARD_RANGE`, `packages/data/src/formations.json` |

Hăng máu (`SURGE_*`): trận chiến dịch hay đấu trường có người trên cấp 140, từ giây 30 cứ mỗi 5 giây cả hai phe thêm 30% sát thương, còn hồi máu và khiên chia cho `1 + 0,3 x số nấc`. Không có luật này thì hai đội có hồi máu mạnh đánh nhau hết 90 giây mà không ai ngã.

### 23.8 Nộ và tuyệt kỹ

- Vào trận có 15 nộ. Mỗi đòn thường được 10, mỗi lần trúng đòn được 3, đều nhân chỉ số nộ nhận. Đầy 100 thì tung tuyệt kỹ.
- Hai tuyệt kỹ bất kỳ cách nhau ít nhất 0,7 giây (`ULT_GAP`) để người xem kịp nhìn.
- Cận chiến phải tới sát mới tung. Mục tiêu còn trong 300 px thì lướt tới rồi tung.
- Tướng bậc R không có tuyệt kỹ nên không tích nộ.
- Chiêu Siêu Việt là chiêu thứ tư, chạy theo thời gian hồi (mặc định 12 giây, lần đầu ở giây 6), không cần nộ và không tính `ULT_GAP`. Tướng UR có ngay từ đầu, tướng SSR phải lên Siêu Việt bậc 1.
- Đủ duyên thì mỗi khi một người tung tuyệt kỹ, các thành viên còn lại được 15 nộ.

Mặc định trận tự đánh. Tắt tự động thì client gọi `battle.input({ kind: 'ult', uid })`. Sim đóng dấu lệnh vào bước kế tiếp rồi ghi vào log. Server nhận danh sách lệnh này và chạy lại đúng như vậy.

### 23.9 Chọn mục tiêu

Mục tiêu hiểu theo không gian, không theo số thứ tự ô. Các luật (`TargetRule`) hay dùng:

| Luật | Nghĩa |
|---|---|
| `front` | Mục tiêu đang đánh |
| `back` | Địch đứng sâu nhất |
| `frontRow` | Mọi địch trong 150 px quanh mục tiêu |
| `backRow` | Mọi địch trong 170 px quanh địch sâu nhất |
| `column` | Dải thẳng dài 560 px, rộng 70 px xuyên qua mục tiêu |
| `random1`, `random2`, `random3` | Địch ngẫu nhiên, không trùng |
| `nearest3`, `lowestHpEnemy`, `highestAtkEnemy`, `lastAttacker` | Đúng như tên |
| `allEnemies`, `allAllies`, `self` | Cả phe hoặc bản thân |
| `lowestHpAlly`, `lowestHpAllies3`, `allyColumn`, `allyRow`, `allyBehind` | Chọn trong phe ta |
| `prev` | Đúng những người hiệu ứng ngay trước đã chọn |

`prev` rất hay dùng: đánh trúng ai thì choáng đúng người đó. Vì vậy hiệu ứng đầu tiên của chiêu không được là `prev`, `validateContent` sẽ báo lỗi.

Đòn thường: cận chiến đánh địch gần nhất, tướng đỡ đòn được coi như gần hơn 150 px nên tự hút địch. Đánh xa chỉ bắn trong 430 px, không ai trong tầm thì bắn kẻ gần nhất. Cứ 2,5 giây chọn lại mục tiêu. Địch áp sát trong 110 px thì quay sang đánh nó trước.

### 23.10 Di chuyển và giữ hậu

Sân logic 720x1280. Lưới 3x3 chỉ là chỗ xuất phát, vào trận thì tự chạy. Tốc độ chạy là `(150 + tốc x 0,6)` px mỗi giây, sát thủ nhân 1,35, đỡ đòn nhân 0,9.

Ba luật làm cho chỗ đứng có ý nghĩa:

- **Sát thủ nhảy.** Sau 0,6 giây, mỗi sát thủ nhảy một lần qua hàng trước, đáp cạnh tướng đánh xa đứng sâu nhất của địch.
- **Giữ hậu.** Cận chiến (trừ sát thủ) xếp ở hàng sau, khi phía trước còn đồng đội, thì đứng yên canh. Hết giữ khi địch tới trong 220 px, khi người phía trước ngã, khi địch không còn ai cận chiến, hoặc sau 10 giây. Đây là cách chặn sát thủ.
- **Hất văng.** Tuyệt kỹ cận chiến đẩy mục tiêu 70 px, boss chỉ bị một nửa. Đòn đang lấy đà bị cắt, người đang tung tuyệt kỹ thì đứng vững.

### 23.11 Bảng trạng thái và luật cộng dồn

Quy ước chung: cùng loại từ cùng một nguồn thì làm mới thời gian, khác nguồn thì cộng dồn theo cột bên dưới. Dữ liệu ghi thời lượng theo giây, riêng `buff` ghi theo lượt (1 lượt là 4 giây) và choáng, câm lặng ghi theo lượt (1 lượt là 1,6 giây).

| Trạng thái | Tác dụng | Khi có nhiều nguồn |
|---|---|---|
| Choáng (`stun`) | Không làm gì, cắt đòn thường đang lấy đà | Lấy mốc hết hạn xa nhất |
| Câm lặng (`silence`) | Không tung tuyệt kỹ và chiêu Siêu Việt | Lấy mốc hết hạn xa nhất |
| `taunt` khiêu khích | Buộc đánh người khiêu khích | Chỉ một, cái mới thay cái cũ, người khiêu khích ngã thì hết |
| `charm` mê hoặc | Đánh đồng đội gần nhất, không tung tuyệt kỹ | Đè lên khiêu khích |
| `slow` làm chậm | Giảm tốc chạy và tốc đánh | Cộng, tối đa 70% |
| `burn` thiêu, `poison` độc | Trừ máu mỗi giây theo công lúc gây, bỏ qua thủ | Mỗi nguồn một phần, cộng dồn |
| `mark` ghi tên | Nhận thêm sát thương | Cộng |
| `shield` khiên | Hút sát thương trước máu | Cùng nguồn giữ khiên lớn hơn, khác nguồn cộng, khiên sắp hết hạn vỡ trước |
| `lifesteal` hút máu | Hồi theo sát thương gây ra | Cộng |
| `immune` miễn sát thương | Không mất máu | Không cộng |
| `reflect` phản đòn | Trả lại một phần sát thương | Cộng, tối đa 100% |
| `reduce` giảm sát thương nhận | Như tên | Cộng, tối đa 80% |
| `stealth` ẩn thân | Không bị chọn làm mục tiêu, kể cả chiêu diện rộng, trừ khi cả phe đều ẩn | Không cộng |
| `ccImmune` miễn khống chế | Chặn choáng, câm lặng, mê hoặc, khiêu khích, làm chậm, hất văng mới | Không cộng |
| `empower` cường hóa | Chiêu kế tiếp mạnh hơn | Nhân, dùng xong mất |
| `buff` chỉ số | Tăng hay giảm công, thủ, tốc, chí mạng, né, nộ nhận | Mỗi nguồn một dòng, cộng |

Chỉ số kháng khống chế (`ccResist`) áp cho choáng, câm lặng, mê hoặc, khiêu khích, không áp cho làm chậm. Hiệu ứng `dispel` gỡ theo thứ tự cố định: mê hoặc, khiêu khích, thiêu, độc, làm chậm, ghi tên, rồi tới trạng thái tốt, cuối cùng là buff chỉ số.

### 23.12 Hiệu ứng và nội tại

Một chiêu là một mảng hiệu ứng chạy lần lượt. Mỗi hiệu ứng có `kind`, `target` và vài con số. Nhóm cơ bản gồm `damage`, `heal`, `buff`, `control`, `rage`, `shield`, `dot`, `status`, `dispel`. Nhóm đặc biệt gồm `summon` gọi quân, `decoy` bù nhìn, `swap` đổi chỗ, `pull` kéo, `chainDamage` đòn lan, `channel` chiêu nhiều nhịp, `ledger` ghi sổ đòn rồi trả lại, `brand` và `detonateBrands` đóng dấu rồi kích nổ, `copyLastUlt` chép tuyệt kỹ, `stealBuff` cướp buff, `multiRevive` hồi sinh. Mỗi phe có tối đa 10 đơn vị tạm cùng lúc.

Nội tại là dữ liệu kiểu "khi nào thì làm gì". Các mốc chính: đầu trận (`battleStart`), mỗi N giây (`everyNSeconds`), khi trúng đòn, khi né, khi hạ địch, khi đồng đội ngã, khi máu thấp (`lowHp`), theo vị trí (`rowBonus`, `whileAloneInRow`), sửa chiêu có sẵn (`skillMod`). Danh sách đủ nằm ở kiểu `PassiveEffect`. Nội tại phản ứng có thể kích hoạt lẫn nhau nên `passives.ts` giới hạn độ sâu dây chuyền là 2, nếu không hai tướng phản đòn gặp nhau là treo trận.

### 23.13 Luật biến đổi sân

`BattleInput.modifiers` nhận danh sách luật, mỗi luật là một dòng dữ liệu. Có mười loại: `stat` cộng trừ một chỉ số cho một phe, `noHeal` cấm hồi máu, `ragePulse` thêm nộ mỗi N giây, `slowZone` và `rowSlow` làm chậm theo vùng hay theo hàng, `ultPower` đổi sức mạnh tuyệt kỹ, `thorns` phản sát thương, `escalate` tăng chỉ số dần theo thời gian, `hazard` trừ phần trăm máu mỗi N giây nhưng không giết, `ultLock` khóa tuyệt kỹ tới giây N.

Luật sân là cách rẻ nhất để làm nội dung mới. Tinh anh, mê cung, săn boss, phó bản theo ngày và đấu trường đều chỉ khác nhau ở vài dòng `modifiers`. Đấu trường giảm 80% thủ cả hai phe chẳng hạn, vì nếu không thì hồi máu bù kịp sát thương và trận nào cũng hết giờ.

### 23.14 Pha boss và sóng quái

Quái có `phases`: danh sách mốc `hpBelow` giảm dần. Máu tụt qua mốc nào thì vào pha đó đúng một lần, có thể đổi chiêu, cộng chỉ số, bật luật sân, nạp nộ, xóa luật cũ. Sự kiện `phase` được phát trước đòn để client kịp hiện tên pha và câu nói. Boss Bản Cập Nhật 2 dùng gần hết: đầu trận khóa tuyệt kỹ 6 giây với tên "Đang Tải 99%", dưới 75% máu làm tuyệt kỹ phe ta yếu đi, dưới 50% sân mất máu dần, dưới 25% xóa hết luật và nổi điên.

Chế độ `defense` có thêm Cổng (đơn vị đứng yên ở mép dưới sân) và mảng `waves`. Quái đi thẳng tới Cổng, gặp tướng chặn trong 140 px thì đánh. Trên sân đã đủ 18 đơn vị mà sóng mới tới giờ thì sóng chờ, trừ khi địch đã chết hết. Giới hạn này giữ khung hình trên máy yếu mà vẫn tất định, vì nó nằm trong sim chứ không nằm ở phần vẽ.

### 23.15 Linh Thú và Hợp Kích

Linh Thú không đứng trên sân đấu. Nó là một người tung chiêu ẩn, không bị đánh, tung chiêu lần đầu ở giây `first` rồi lặp theo `cooldown`, và cộng hào quang chỉ số cho cả đội ngay từ đầu trận.

Hợp Kích xảy ra khi một người trong cặp tung tuyệt kỹ mà người kia có từ 80 nộ. Cả hai cùng tung, sát thương nhân hệ số của cặp, sau đó áp phần thêm. Mỗi cặp tối đa hai lần mỗi trận.

### 23.16 Sự kiện mà hình ảnh nghe

`step()` trả về mảng `SimEvent`. `apps/game/src/battle/BattleView.ts` có một hàm `handle` rẽ nhánh theo `e.t`, phần âm thanh nghe cùng mảng đó.

| Sự kiện | Hình ảnh làm gì |
|---|---|
| `attack` | Chạy động tác ra đòn, co giãn để khung chạm trùng lúc sim tính đòn |
| `shoot` | Đạn bay |
| `impact` | Nổ, số sát thương, rung. Mảng `hits` ghi kết quả trên từng người: `damage`, `dodge`, `heal`, `buff`, `control`, `resist`, `rage`, `drain`, `shield`, `dispel`, `revive`, `immune` |
| `dash`, `knockback`, `swap` | Lướt, bay lùi, đổi chỗ |
| `status` | Gắn và gỡ hình trạng thái trên người |
| `proc` | Chớp nhỏ báo nội tại vừa chạy |
| `formation`, `bond` | Dây sáng nối các ô lúc mở màn |
| `spawn`, `despawn` | Đơn vị vào và rời sân |
| `phase`, `rules`, `wave` | Bảng tên pha, luật sân, số sóng |
| `pulse`, `surge`, `ledger` | Nhịp luật sân, hăng máu, sổ trả đòn |
| `petCast`, `petImpact` | Linh Thú tung chiêu và chạm |
| `skip`, `regen`, `end` | Thánh Gióng ăn cơm, hồi máu theo cột, hết trận |

Sim phát sự kiện, hình ảnh chỉ nghe, không có chiều ngược lại. Bạn viết lại toàn bộ phần vẽ cũng không ảnh hưởng tới thắng thua.

### 23.17 Phiên bản sim

`SIM_VERSION` ở `packages/sim/src/version.ts` hiện là 3. Client gửi số này lúc mở trận. Server khác số thì từ chối ngay với mã `sim_outdated`, trước khi trừ vé, để người chơi không mất lượt vì bản cũ.

`packages/data/test/snapshot.test.ts` chạy 32 trận mẫu, băm kết quả thành hai số vân tay. Test đỏ trong cả hai trường hợp: kết quả đổi mà quên tăng phiên bản, hoặc tăng phiên bản mà kết quả không đổi.

### 23.18 Thêm một loại hiệu ứng, từng bước

1. Thêm một nhánh vào kiểu `Effect` ở `packages/sim/src/types.ts`. TypeScript sẽ chỉ ra những chỗ rẽ nhánh còn thiếu.
2. Viết phần áp ở `effects.ts`, hoặc `kit2.ts` nếu hiệu ứng kéo dài nhiều bước.
3. Phát kết quả bằng `Hit` có sẵn nếu được. Chỉ thêm sự kiện mới khi hình ảnh thật sự cần biết thêm.
4. Thêm luật soát số ở `validate.ts`.
5. Viết test ở `packages/sim/test`, trong đó có một test chạy hai lần cùng hạt giống ra cùng log.
6. Chạy `pnpm --filter @nxt/data test snapshot`. Vân tay phải giữ nguyên vì chưa tướng cũ nào dùng hiệu ứng mới.

### 23.19 Lỗi hay gặp

- Duyệt `Object.keys` của một bảng rồi gọi `rng` bên trong: thêm một tướng vào dữ liệu là thứ tự đổi. Duyệt mảng có thứ tự rõ ràng.
- Sửa mảng đơn vị trong lúc đang duyệt nó, ví dụ gọi quân ngay giữa vòng lặp. Đơn vị tạm luôn rời sân ở cuối bước.
- Đọc giờ máy để làm hiệu ứng "mỗi N giây". Chỉ dùng `b.time`.
- Đổi dữ liệu tướng khi có trận đang mở: server chạy lại bằng dữ liệu mới và ra kết quả khác. Cần triển khai client và server cùng phiên bản nội dung.

## 24. Bộ tướng hiện có

![90 tướng chia theo năm phe](media/dan-tuong.webp)

### 24.1 Cách đọc bảng

Game có 90 tướng quay được, 18 loại quái và boss. Dữ liệu nằm ở `packages/data/src/heroes/*.json`, mỗi phe một file. Số trong bảng là tuyệt kỹ gốc, chưa tính bản nâng cấp ở 4 sao. "Công" là chỉ số công lúc tung, thời lượng đã đổi ra giây.

| Phe | id | R | SR | SSR | UR | Tổng | Khắc phe (thêm 15% sát thương) |
|---|---|---|---|---|---|---|---|
| Tam Quốc | `tamquoc` | 4 | 5 | 6 | 2 | 17 | Giang Hồ |
| Thần Ma | `thanma` | 4 | 7 | 7 | 2 | 20 | Đất Việt |
| Lương Sơn | `luongson` | 4 | 6 | 5 | 2 | 17 | Thần Ma |
| Giang Hồ | `giangho` | 5 | 6 | 5 | 2 | 18 | Lương Sơn |
| Đất Việt | `datviet` | 4 | 6 | 6 | 2 | 18 | Tam Quốc |

Bậc quyết định bộ chiêu. R có đòn thường và nội tại. SR thêm tuyệt kỹ. SSR thêm chiêu Siêu Việt, mở khi nuôi tới nơi. UR có chiêu thứ tư ngay từ đầu, trong game gọi là Thiên Mệnh.

### 24.2 Bảng tướng theo phe

#### Phe Tam Quốc (`tamquoc`, 17 tướng)

| Tướng | id | Bậc | Vai | Tuyệt kỹ | Siêu Việt (UR: Thiên Mệnh) |
|---|---|---|---|---|---|
| Tào Tháo | `tao_thao` | UR | sát thủ | **Nhắc Là Tới**: đánh địch sâu nhất 280% công | **Mộng Trung Sát Nhân**: đánh kẻ vừa đánh mình 140% công, địch mất máu càng đau, ẩn thân bản thân 1 giây |
| Quan Vũ | `quan_vu` | UR | chiến binh | **Thanh Long Yển Nguyệt**: đánh một đường thẳng 170% công, địch mất máu càng đau | **Ôn Tửu Trảm**: đánh địch thấp máu nhất 180% công, chắc chí mạng, +20 nộ bản thân |
| Gia Cát Lượng | `gia_cat_luong` | SSR | hỗ trợ | **Mượn Gió Đông**: đánh cả phe địch 60% công, tăng 30% tốc cả đội 8 giây, +20 nộ cả đội | **Bát Trận Đồ**: đánh cả phe địch 35% công, làm chậm 30% 3 giây, giảm sát thương nhận 12% cả đội 3 giây |
| Lữ Bố | `lu_bo` | SSR | chiến binh | **Phương Thiên Quét Ngang**: đánh cụm quanh mục tiêu 190% công | **Xích Thố Đạp Trận**: đánh một đường thẳng 220% công, hất văng, tăng 15% công bản thân 8 giây |
| Chu Du | `chu_du` | SSR | pháp sư | **Hỏa Thiêu Xích Bích**: đánh cụm hàng sau 200% công | **Khúc Có Sai**: đánh cả phe địch 80% công, câm lặng 2 địch ngẫu nhiên 1,6 giây |
| Tư Mã Ý | `tu_ma_y` | SSR | khống chế | **Nằm Chờ**: miễn sát thương bản thân 2 giây, miễn sát thương đồng đội đứng sau 2 giây, phản đòn 60% bản thân 5 giây, choáng kẻ vừa đánh mình 1,6 giây (tỷ lệ 70%) | **Cáo Bệnh Đoạt Quyền**: đánh địch công cao nhất 80% công, choáng 2 giây, rút 10 nộ |
| Trương Liêu | `truong_lieu` | SSR | chiến binh | **Uy Chấn Tiêu Dao Tân**: đánh một đường thẳng 150% công, giảm 25% công 3 giây, +18 nộ cả đội | **Tám Trăm Phá Mười Vạn**: đánh cụm quanh mục tiêu 100% công, thêm 30% mỗi địch còn sống |
| Lục Tốn | `luc_ton` | SSR | pháp sư | **Hỏa Thiêu Liên Doanh**: lửa lan từ mục tiêu chính 160% công, nhảy tối đa 3 lần, thiêu 10% công mỗi giây, 4 giây | **Bảy Trăm Dặm Doanh Trại**: đánh cả phe địch 30% công, thiêu 10% công mỗi giây, 4 giây |
| Lưu Bị | `luu_bi` | SR | hồi máu | **Khóc**: hồi máu cả đội 120% công | không |
| Trương Phi | `truong_phi` | SR | đỡ đòn | **Gầm Cầu Trường Bản**: đánh cụm quanh mục tiêu 80% công, khiêu khích cả phe địch 2 giây, giảm 20% công cả phe địch 4 giây | không |
| Triệu Vân | `trieu_van` | SR | sát thủ | **Bảy Lần Vào Ra**: miễn khống chế bản thân 2 giây, đánh 3 địch gần nhất 145% công, lùi về ô xuất phát | không |
| Điêu Thuyền | `dieu_thuyen` | SR | khống chế | **Liên Hoàn Kế**: đánh địch công cao nhất 80% công, mê hoặc 2,2 giây | không |
| Hoa Đà | `hoa_da` | SR | hồi máu | **Ngũ Cầm Hí**: hồi máu 3 đồng đội thấp máu nhất 150% công, giải 1 trạng thái xấu | không |
| Hứa Chử | `hua_chu` | R | đỡ đòn | không có. Nội tại **Hổ Si**: Mỗi 4 giây hồi 3% máu tối đa. Ăn trưa ngay trong lúc đánh. | không |
| Hoàng Cái | `hoang_cai` | R | chiến binh | không có. Nội tại **Thuyền Lửa**: Đòn thường thiêu mục tiêu 4 giây, mỗi giây 6% công. Thuyền chở rơm, rơm thì cháy. | không |
| Tiểu Kiều | `tieu_kieu` | R | hỗ trợ | không có. Nội tại **Người Đẹp**: Đồng đội cùng cột +5% né. Nghe sáo xong ai cũng nhẹ người. | không |
| Mã Tốc | `ma_toc` | R | pháp sư | không có. Nội tại **Lên Núi Đóng Quân**: Đứng hàng sau +15% công, đứng hàng trước -10% thủ. Sách dặn lên chỗ cao. | không |

#### Phe Thần Ma (`thanma`, 20 tướng)

| Tướng | id | Bậc | Vai | Tuyệt kỹ | Siêu Việt (UR: Thiên Mệnh) |
|---|---|---|---|---|---|
| Tôn Ngộ Không | `ton_ngo_khong` | UR | sát thủ | **Phân Thân**: đánh 3 địch ngẫu nhiên 150% công | **Định Thân Pháp**: đánh cụm hàng sau 70% công, choáng 0,64 giây |
| Đát Kỷ | `dat_ky` | UR | khống chế | **Cửu Vĩ Mê Hồn**: đánh 2 địch công cao nhất 50% công, mê hoặc 1,4 giây, ghi tên (nhận thêm 20%) 1,4 giây | **Bào Lạc**: đánh cụm quanh mục tiêu 30% công, thiêu 15% công mỗi giây, 4 giây |
| Na Tra | `na_tra` | SSR | chiến binh | **Tam Đầu Lục Tý**: đánh 3 địch gần nhất 60% công, đánh tiếp mục tiêu đó 60% công, đánh tiếp mục tiêu đó 60% công | **Phong Hỏa Luân**: đánh một đường thẳng 200% công, hất văng, choáng 0,8 giây, miễn khống chế bản thân 3 giây |
| Nhị Lang Thần | `nhi_lang_than` | SSR | pháp sư | **Thiên Nhãn**: đánh một đường thẳng 180% công, xuyên 50% thủ | **Thả Chó Đi Tuần**: đánh cả phe địch 50% công, xóa 1 trạng thái tốt |
| Bạch Cốt Tinh | `bach_cot_tinh` | SSR | khống chế | **Ba Lần Hóa Thân**: đặt bù nhìn 30% máu 5 giây, vỡ thì nổ choáng, đánh 2 địch ngẫu nhiên 60% công | **Lọc Ảnh Mê Hồn**: đánh địch công cao nhất 100% công, mê hoặc 3 giây (tỷ lệ 90%) |
| Khương Tử Nha | `khuong_tu_nha` | SSR | hỗ trợ | **Phong Thần Bảng**: đánh địch công cao nhất 90% công, ghi tên (nhận thêm 30%) 6 giây, +10 nộ cả đội | **Lưỡi Câu Thẳng**: đánh địch sâu nhất 95% công, kéo lại, choáng 1,2 giây, làm chậm 40% 3 giây, tăng 15% chí mạng cả đội 8 giây |
| Lục Nhĩ Mi Hầu | `luc_nhi_mi_hau` | SSR | sát thủ | **Hàng Nhái Chính Hãng**: chép tuyệt kỹ địch vừa tung, 120% sát thương | **Thật Giả Khó Phân**: gọi 1 Lục Nhĩ Mi Hầu (40% chỉ số) 6 giây, đánh địch sâu nhất 50% công |
| Hằng Nga | `hang_nga` | SSR | hồi máu | **Trăng Rằm**: hồi máu cả đội 120% công và 6% máu đã mất, giải 1 trạng thái xấu | **Thỏ Ngọc Giã Thuốc**: 6 nhịp cách 1 giây: hồi máu đồng đội thấp máu nhất 35% công |
| Thân Công Báo | `than_cong_bao` | SSR | khống chế | **Đạo Hữu Xin Dừng Bước**: đánh địch công cao nhất 60% công, mê hoặc 2,5 giây | **Lên Hạng Kim Cương**: đánh 2 địch công cao nhất 30% công, mê hoặc 1,3 giây |
| Đường Tăng | `duong_tang` | SR | khống chế | **Lải Nhải**: đánh 2 địch ngẫu nhiên 80% công, câm lặng 3,2 giây | không |
| Trư Bát Giới | `tru_bat_gioi` | SR | đỡ đòn | **Hám Ăn**: đánh cụm quanh mục tiêu 140% công, hồi máu cả đội 50% công | không |
| Hồng Hài Nhi | `hong_hai_nhi` | SR | pháp sư | **Tam Muội Chân Hỏa**: đánh cụm hàng sau 160% công, thiêu 10% công mỗi giây, 4 giây | không |
| Ngưu Ma Vương | `nguu_ma_vuong` | SR | đỡ đòn | **Húc Sừng**: đánh cụm quanh mục tiêu 130% công | không |
| Thái Thượng Lão Quân | `thai_thuong_lao_quan` | SR | hỗ trợ | **Lò Bát Quái**: đánh địch công cao nhất 60% công, choáng 2,4 giây, thiêu 15% công mỗi giây, 2,5 giây | không |
| Thiết Phiến Công Chúa | `thiet_phien_cong_chua` | SR | khống chế | **Quạt Ba Tiêu**: đánh cụm quanh mục tiêu 70% công, hất văng, làm chậm 30% 3 giây | không |
| Thái Bạch Kim Tinh | `thai_bach_kim_tinh` | SR | hỗ trợ | **Thư Mời Nhận Việc**: tăng 25% tốc 2 đồng đội công cao nhất 4 giây, +20 nộ | không |
| Sa Tăng | `sa_tang` | R | đỡ đòn | không có. Nội tại **Người Gánh**: Gánh 10% sát thương cho đồng đội cùng cột. Gánh hành lý quen tay rồi. | không |
| Thổ Địa | `tho_dia` | R | hỗ trợ | không có. Nội tại **Chui Đất**: Né +10%. Gặp chuyện là chui xuống đất. | không |
| Bạch Long Mã | `bach_long_ma` | R | chiến binh | không có. Nội tại **Thái Tử Rồng**: 5 giây đầu trận miễn khống chế. Con vua rồng, ai dám trói. | không |
| Tiểu Yêu Tuần Núi | `tieu_yeu_tuan_nui` | R | sát thủ | không có. Nội tại **Đi Tuần**: Đầu trận báo động: cả đội +10% tốc 3 giây. | không |

#### Phe Lương Sơn (`luongson`, 17 tướng)

| Tướng | id | Bậc | Vai | Tuyệt kỹ | Siêu Việt (UR: Thiên Mệnh) |
|---|---|---|---|---|---|
| Lâm Xung | `lam_xung` | UR | chiến binh | **Báo Tử Đầu**: đánh mục tiêu chính 180% công, đánh một đường thẳng 60% công | **Đêm Tuyết Miếu Hoang**: đánh cụm quanh mục tiêu 80% công, làm chậm 20% 1,5 giây |
| Lư Tuấn Nghĩa | `lu_tuan_nghia` | UR | chiến binh | **Ngọc Kỳ Lân**: đánh cụm quanh mục tiêu 120% công, khiên 6% máu mỗi địch trúng bản thân 4 giây | **Côn Bổng Hà Bắc**: đánh địch nhiều máu nhất 40% công x2 nhát, đánh tiếp mục tiêu đó 45% công, choáng 0,96 giây |
| Lỗ Trí Thâm | `lo_tri_tham` | SSR | đỡ đòn | **Nhổ Liễu**: đánh cụm quanh mục tiêu 130% công, choáng 1,6 giây | **Đại Náo Ngũ Đài**: khiêu khích 3 địch gần nhất 1 giây, đánh tiếp mục tiêu đó 60% công, giảm sát thương nhận 10% bản thân 3 giây |
| Ngô Dụng | `ngo_dung` | SSR | hỗ trợ | **Trí Đa Tinh**: đổi chỗ mục tiêu chính, câm lặng 1,6 giây, đánh 2 địch ngẫu nhiên 60% công | **Rượu Mông Hãn**: rút 8 nộ cả phe địch, làm chậm 20% 3 giây, +6 nộ cả đội |
| Yến Thanh | `yen_thanh` | SSR | sát thủ | **Lãng Tử Hồi Đầu**: đánh địch sâu nhất 200% công, cộng theo né | **Múa Né Liên Hoàn**: đánh địch sâu nhất 140% công, tăng 20% né bản thân 6 giây |
| Đới Tông | `doi_tong` | SSR | hỗ trợ | **Thần Hành Pháp**: đánh cả phe địch 25% công, tăng 30% tốc cả đội 4 giây, +10 nộ cả đội | **Hỏa Tốc**: đổi chỗ đồng đội thấp máu nhất, hồi máu 12% máu tối đa, đánh 1 địch ngẫu nhiên 60% công |
| Hỗ Tam Nương | `ho_tam_nuong` | SSR | khống chế | **Nhất Trượng Thanh**: đánh địch sâu nhất 65% công, kéo lên trước, choáng 0,96 giây | **Trói Liên Hoàn**: đánh 2 địch ngẫu nhiên 35% công, làm chậm 30% 3 giây, rút 10 nộ |
| Võ Tòng | `vo_tong` | SR | chiến binh | **Đả Hổ**: đánh mục tiêu chính 300% công | không |
| Lý Quỳ | `ly_quy` | SR | chiến binh | **Cuồng Song Phủ**: đánh cụm quanh mục tiêu 180% công, mình mất máu càng đau | không |
| Hoa Vinh | `hoa_vinh` | SR | pháp sư | **Thần Tiễn Tiểu Lý Quảng**: đánh 3 địch ngẫu nhiên 65% công, chắc chí mạng, đánh 2 địch ngẫu nhiên 65% công, chắc chí mạng | không |
| Tống Giang | `tong_giang` | SR | hỗ trợ | **Chiêu An**: tăng 25% thủ cả đội 4 giây, +10 nộ cả đội | không |
| Công Tôn Thắng | `cong_ton_thang` | SR | pháp sư | **Gọi Gió Mưa**: đánh 1 địch ngẫu nhiên 80% công, đánh 1 địch ngẫu nhiên 80% công, đánh 1 địch ngẫu nhiên 80% công | không |
| An Đạo Toàn | `an_dao_toan` | SR | hồi máu | **Thần Y**: hồi máu 2 đồng đội thấp máu nhất 160% công, giải 2 trạng thái xấu | không |
| Thời Thiên | `thoi_thien` | R | sát thủ | không có. Nội tại **Cổ Thượng Tảo**: Đầu trận ẩn thân 2 giây. Không ai thấy, không ai bắt. | không |
| Tôn Nhị Nương | `ton_nhi_nuong` | R | khống chế | không có. Nội tại **Mẫu Dạ Xoa**: Đòn thường có 10% làm choáng 0,8 giây. Bánh bao để nguội rắn như đá. | không |
| Cố Đại Tẩu | `co_dai_tau` | R | đỡ đòn | không có. Nội tại **Chủ Quán**: Máu +15%. Đứng bếp cả ngày nên khỏe. | không |
| Trương Thanh | `truong_thanh` | R | pháp sư | không có. Nội tại **Ném Đá Hội Đồng**: Đồng đội cùng đánh một mục tiêu thì cả đội +10% sát thương. | không |

#### Phe Giang Hồ (`giangho`, 18 tướng)

| Tướng | id | Bậc | Vai | Tuyệt kỹ | Siêu Việt (UR: Thiên Mệnh) |
|---|---|---|---|---|---|
| Kiếm Thánh Về Hưu | `kiem_thanh_ve_huu` | UR | chiến binh | **Kiếm Ý Lương Hưu**: đánh một đường thẳng 160% công, xuyên 40% thủ | **Vạn Kiếm Quy Hưu**: đánh cả phe địch 22% công x3 nhát |
| Giáo Chủ Ma Giáo Livestream | `giao_chu_livestream` | UR | pháp sư | **Lên Sóng**: nổ dấu 120% công, đánh cả phe địch 90% công, gắn dấu cả phe địch 10 giây | **Ma Công Trực Tiếp**: nổ dấu 120% công, đánh cụm quanh mục tiêu 140% công |
| Kiếm Khách Hướng Nội | `kiem_khach_huong_noi` | SSR | sát thủ | **Rút Kiếm Rồi Về**: đánh địch sâu nhất 400% công, tăng 40% công bản thân 6 giây, lùi về ô xuất phát | **Đã Xem**: đánh địch thấp máu nhất 200% công, xuyên 30% thủ, câm lặng 1,2 giây |
| Lão Điên Núi Sau | `lao_dien_nui_sau` | SSR | pháp sư | **Chửi Đổng Thần Công**: đánh cả phe địch 90% công, rút 15 nộ | **Mưa Dép Lê**: đánh 3 địch ngẫu nhiên 40% công x2 nhát, choáng 0,8 giây (tỷ lệ 40%) |
| Bang Chủ Ăn Xin | `bang_chu_an_xin` | SSR | đỡ đòn | **Hóa Duyên Đại Pháp**: đánh 3 địch gần nhất 100% công, hút 60% máu, khiêu khích 2 giây | **Đả Cẩu Bổng Pháp**: đánh cụm quanh mục tiêu 70% công, hất văng, làm chậm 15% 3 giây, khiên 2% máu 3 đồng đội thấp máu nhất 4 giây |
| Ni Cô Nga Mi | `ni_co_nga_mi` | SSR | hồi máu | **Từ Bi Kiếm**: đánh mục tiêu chính 150% công, hồi máu cả đội 50% công và 30% sát thương vừa gây | **Tụng Kinh Cấp Tốc**: hồi máu 3 đồng đội thấp máu nhất 20% máu tối đa, giải 2 trạng thái xấu, khiên 8% máu 4 giây |
| Lang Băm Giang Hồ | `lang_bam_giang_ho` | SSR | khống chế | **Thuốc Gia Truyền**: đánh 3 địch ngẫu nhiên 55% công, độc 10% công mỗi giây, 4 giây, câm lặng 1,2 giây | **Thuốc Đặc Trị**: hồi máu 3 đồng đội thấp máu nhất 10% máu tối đa, đánh mục tiêu chính 60% công, làm chậm 25% 3 giây |
| Ngụy Quân Tử | `nguy_quan_tu` | SR | hỗ trợ | **Quân Tử Chi Giao**: tăng 35% thủ cả đội 8 giây, +30 nộ bản thân | không |
| Công Tử Si Tình | `cong_tu_si_tinh` | SR | hồi máu | **Chờ Em Mười Năm**: hồi máu đồng đội thấp máu nhất 100% máu tối đa, tự mất 20% máu hiện có | không |
| Tiểu Lưu Manh Miệng Lưỡi | `tieu_luu_manh` | SR | sát thủ | **Cướp Rồi Chạy**: đánh 2 địch ngẫu nhiên 170% công, lùi về ô xuất phát | không |
| Hòa Thượng Thiếu Lâm | `hoa_thuong_thieu_lam` | SR | đỡ đòn | **La Hán Trận**: khiên 6% máu cả đội 5 giây, khiêu khích 3 địch gần nhất 2 giây | không |
| Đạo Sĩ Võ Đang | `dao_si_vo_dang` | SR | hỗ trợ | **Thái Cực**: phản đòn 40% cả đội 3 giây | không |
| Nữ Hiệp Lải Nhải | `nu_hiep_lai_nhai` | SR | khống chế | **Nói Không Ngừng**: đánh cụm quanh mục tiêu 80% công, câm lặng 1,6 giây | không |
| Tiêu Sư Mất Hàng | `tieu_su_mat_hang` | R | chiến binh | không có. Nội tại **Bảo Hiểm**: Lần đầu gục thì đòi bảo hiểm, cả đội +30 nộ. Một lần mỗi trận, hợp đồng ghi vậy. | không |
| Tiểu Nhị Rót Rượu | `tieu_nhi_rot_ruou` | R | hỗ trợ | không có. Nội tại **Phục Vụ**: Đồng đội cùng hàng +6% công và +5% hồi nộ cả trận. Tiền boa tính sau. | không |
| Thích Khách Phông Bạt | `thich_khach_phong_bat` | R | sát thủ | không có. Nội tại **Phông Bạt**: Đòn đầu tiên trong 10 giây đầu trận nhân 1,6, mạnh như chí mạng. Sau đó hết bài. | không |
| Môn Đồ Gác Cổng | `mon_do_gac_cong` | R | đỡ đòn | không có. Nội tại **Gác Cổng Mười Năm**: Đứng hàng trước +15% thủ. | không |
| Đại Hiệp Đòi Nợ | `dai_hiep_doi_no` | R | chiến binh | không có. Nội tại **Lãi Mẹ Đẻ Lãi Con**: Mỗi đòn thường liên tiếp vào cùng một con nợ +5% Công, tối đa 4 lần; đổi con nợ thì lãi về 0. Nợ để càng lâu lãi càng to. | không |

#### Phe Đất Việt (`datviet`, 18 tướng)

| Tướng | id | Bậc | Vai | Tuyệt kỹ | Siêu Việt (UR: Thiên Mệnh) |
|---|---|---|---|---|---|
| Lạc Long Quân | `lac_long_quan` | UR | chiến binh | **Diệt Ngư Tinh**: đánh cụm quanh mục tiêu 250% công | **Năm Mươi Con Xuống Biển**: đánh cả phe địch 40% công, làm chậm 30% 3 giây |
| Âu Cơ | `au_co` | UR | hỗ trợ | **Bọc Trăm Trứng**: khiên 8% máu cả đội 5 giây, đánh cả phe địch 30% công | **Năm Mươi Con Lên Núi**: hồi máu cả đội 5% máu tối đa, tăng 15% thủ 4 giây |
| Thánh Gióng | `thanh_giong` | SSR | chiến binh | **Nhổ Tre**: đánh một đường thẳng 180% công, mỗi 4 giây trận thêm 15% | **Ngựa Sắt Phun Lửa**: đánh cụm quanh mục tiêu 130% công, hất văng, thiêu 12% công mỗi giây, 3 giây |
| Thạch Sanh | `thach_sanh` | SSR | chiến binh | **Tiếng Đàn Thần**: mê hoặc cả phe địch 1,6 giây (tỷ lệ 60%), đánh cụm quanh mục tiêu 160% công, thêm 30% lên kẻ bị khống chế | **Bắn Đại Bàng**: đánh địch sâu nhất 320% công, choáng 0,96 giây, hồi máu cả đội 10% công |
| Tấm | `tam` | SSR | hỗ trợ | **Chim Vàng Anh**: hồi sinh 1 đồng đội với 40% máu (một lần mỗi trận), hồi máu cả đội 15% công | **Chiếc Hài Cung Phi**: khiên 4% máu cả đội 5 giây, tăng 8% công cả đội 8 giây |
| Sơn Tinh | `son_tinh` | SSR | đỡ đòn | **Núi Cao Thêm**: khiên 12% máu bản thân 4 giây, khiêu khích 3 địch gần nhất 2 giây, đánh tiếp mục tiêu đó 120% công | **Bốc Đồi Đắp Đê**: đánh 3 địch gần nhất 50% công, hất văng, khiên 2% máu cả đội 4 giây |
| Thủy Tinh | `thuy_tinh` | SSR | pháp sư | **Dâng Nước Đúng Lịch**: đánh cả phe địch 90% công, làm chậm 30% 4 giây | **Lũ Về Theo Cột**: đánh một đường thẳng 230% công, hất văng, rút 10 nộ |
| Ông Táo | `ong_tao` | SSR | đỡ đòn | **Cá Chép Chầu Trời**: đánh cụm quanh mục tiêu 90% công, choáng 1 giây, khiêu khích 2 giây, khiên 20% máu bản thân 5 giây | **Báo Cáo Cuối Năm**: ghi sổ 5 giây, hết giờ trả 30% sát thương đã nhận |
| Chú Cuội | `chu_cuoi` | SR | khống chế | **Nói Dối Như Cuội**: tăng 30% né cả đội 8 giây, choáng 1 địch ngẫu nhiên 1,6 giây (tỷ lệ 80%) | không |
| Trạng Quỳnh | `trang_quynh` | SR | khống chế | **Đố Mẹo**: choáng 2 địch ngẫu nhiên 1,6 giây (tỷ lệ 90%), đánh tiếp mục tiêu đó 60% công | không |
| Mai An Tiêm | `mai_an_tiem` | SR | hỗ trợ | **Dưa Hấu Trôi**: hồi máu cả đội 40% công, +15 nộ | không |
| Lang Liêu | `lang_lieu` | SR | hồi máu | **Bánh Chưng Bánh Giầy**: hồi máu cả đội 55% công, khiên 80% công đồng đội hàng trước 5 giây | không |
| Lục Vân Tiên | `luc_van_tien` | SR | chiến binh | **Giữa Đường Thấy Chuyện**: đánh địch công cao nhất 240% công, tăng 20% thủ bản thân 4 giây | không |
| Cóc Kiện Trời | `coc_kien_troi` | SR | khống chế | **Nghiến Răng Gọi Mưa**: đánh cả phe địch 40% công, rút 20 nộ, +10 nộ cả đội | không |
| Sọ Dừa | `so_dua` | R | hỗ trợ | không có. Nội tại **Bên Trong Đẹp**: Máu dưới 50% thì +20% thủ tới hết trận. Vỏ cứng để giữ ruột mềm. | không |
| Anh Khoai | `anh_khoai` | R | chiến binh | không có. Nội tại **Khắc Nhập**: Đòn thường thứ ba dính chặt mục tiêu 0,6 giây. | không |
| Lý Thông | `ly_thong` | R | sát thủ | không có. Nội tại **Cướp Công**: Đồng đội hạ địch thì hắn +5% công tới hết trận, cộng dồn tối đa 5 lần. | không |
| Thằng Bờm | `thang_bom` | R | khống chế | không có. Nội tại **Đổi Quạt Lấy Xôi**: Đòn thường 20% lấy một hiệu ứng có lợi của mục tiêu về mình. | không |

### 24.3 Quái và boss

Quái dùng chung kiểu dữ liệu với tướng, thêm trường `phases`. Tướng thường cũng làm boss được: đặt `boss: true` ở `UnitInput` là máu nhân ba, công nhân 1,25.

| Tên | id | Vai | Pha (máu dưới) | Tuyệt kỹ |
|---|---|---|---|---|
| Chốt Rút | `chot_rut` | khống chế | Chốt Đôi (70%), Rút Hết Chốt (40%) | **Rút Chốt Đổi Chỗ**: đổi chỗ 2 địch ngẫu nhiên, đánh tiếp mục tiêu đó 80% công, choáng 0,8 giây (tỷ lệ 60%) |
| Thằng Đếm Người | `thang_dem_nguoi` | hỗ trợ | Số Liệu Đẹp (60%), Đếm Không Kịp (30%) | **Đếm Lại Từ Đầu**: gọi 2 Bot Đếm Tim (50% chỉ số) 10 giây, đánh cả phe địch 50% công |
| Xe Kéo Ngược | `xe_keo_nguoc` | đỡ đòn | Lùi Hết Ga (50%) | **Kéo Về Bãi**: kéo lại địch sâu nhất, đánh tiếp mục tiêu đó 120% công, khiêu khích 2 giây |
| Yêu Quái Giật Lag | `yeu_quai_giat_lag` | chiến binh | Rớt Gói Tin (70%), Tràn Bộ Nhớ (35%) | **Đứng... Hình**: đánh 3 địch ngẫu nhiên 90% công, choáng 1,6 giây (tỷ lệ 50%) |
| Chằn Tinh | `chan_tinh` | đỡ đòn | Về Hang (70%), Đòi Lễ Gấp (40%) | **Gầm Đòi Lễ**: đánh cụm quanh mục tiêu 140% công, làm chậm 30% 3 giây |
| Đại Bàng Tinh | `dai_bang_tinh` | sát thủ | Bão Cánh (70%), Lao Xuống (40%) | **Cắp Người Bay Đi**: đánh địch sâu nhất 220% công, hất văng, lùi về ô xuất phát |
| Hổ Cảnh Dương Cương | `ho_canh_duong_cuong` | chiến binh | Rình Mồi (70%), Hổ Thật (40%) | **Hổ Gầm Trên Đồi**: đánh cụm quanh mục tiêu 150% công, làm chậm 25% 3 giây |
| Lính Quảng Cáo Cầm Biển | `linh_quang_cao_bien` | đỡ đòn | không | **Biển Hiệu To Đùng**: khiêu khích 3 địch gần nhất 2 giây, khiên 15% máu bản thân 4 giây |
| Lính Quảng Cáo Cầm Loa | `linh_quang_cao_loa` | khống chế | không | **Loa Phát Lặp**: đánh cụm quanh mục tiêu 70% công, câm lặng 1,6 giây (tỷ lệ 60%) |
| Lính Quảng Cáo Cầm Chốt | `linh_quang_cao_chot` | chiến binh | không | **Chốt Đơn Giá Rẻ**: đánh mục tiêu chính 180% công |
| Bot Đếm Tim | `bot_dem_tim` | sát thủ | không | **Thả Tim Hàng Loạt**: đánh địch sâu nhất 150% công |
| Bản Cập Nhật 1 | `ban_cap_nhat_1` | pháp sư | Bản Vá 1.1: Cân Bằng Lại (75%), Bản Vá 1.2: Gỡ Hồi Máu (50%), Bản Vá 1.3: Tăng Tốc (25%) | **Ghi Chú Phát Hành**: đánh cả phe địch 90% công, xóa 1 trạng thái tốt |
| Bản Cập Nhật 2 | `ban_cap_nhat_2` | pháp sư | Bản Vá 2.1: Cân Bằng Lại (75%), Bản Vá 2.2: Sự Kiện Giới Hạn (50%), Bản Vá 2.3: Hoàn Tác (25%) | **Ghi Chú Phát Hành 2**: đánh cả phe địch 90% công, xóa 1 trạng thái tốt |
| Niên Thú | `nien_thu` | đỡ đòn | Nghe Tiếng Trống (70%), Thấy Câu Đối Đỏ (40%) | **Gầm Đầu Năm**: đánh cụm quanh mục tiêu 130% công, làm chậm 30% 3 giây |
| Ông Già Tuyết Hàng Nhái | `ong_gia_tuyet_nhai` | đỡ đòn | Phát Quà Hết Hạn (60%), Lùi Xe Về Bắc Cực (30%) | **Xe Kéo Tuần Lộc**: kéo lại địch sâu nhất, đánh tiếp mục tiêu đó 120% công, khiêu khích 2 giây |
| Thiên Binh Tăng Ca | `thien_binh_tang_ca` | đỡ đòn | không | **Ở Lại Trực Thay**: khiêu khích 3 địch gần nhất 2 giây, khiên 15% máu bản thân 4 giây |
| Thiên Tướng Chấm Công | `thien_tuong_cham_cong` | khống chế | không | **Chấm Đi Muộn**: đánh địch công cao nhất 100% công, choáng 1,6 giây (tỷ lệ 60%) |
| Thông Báo Cập Nhật | `thong_bao_cap_nhat` | chiến binh | không | **Nhắc Lại Sau Năm Phút**: đánh mục tiêu chính 140% công, rút 15 nộ |

### 24.4 Duyên

Đủ mặt mọi người trong duyên thì cả đội được thưởng, và khi một người tung tuyệt kỹ, những người còn lại được 15 nộ. Dữ liệu: `packages/data/src/bonds.json`.

| Duyên | Cần đủ trên sân | Thưởng cả đội | Duyên | Cần đủ trên sân | Thưởng cả đội |
|---|---|---|---|---|---|
| Thầy Trò Tây Du | Đường Tăng, Tôn Ngộ Không, Trư Bát Giới | +12% công | Quán Thập Tự Pha | Võ Tòng, Tôn Nhị Nương | +8% né |
| Trời Sinh Du Sao Còn Sinh Lượng | Chu Du, Gia Cát Lượng | +10% chí mạng | Hội Nhanh Tay | Yến Thanh, Thời Thiên | +10% tốc |
| Hội Nói Dối | Chú Cuội, Tào Tháo, Ngụy Quân Tử | +10% né | Rồng Tiên | Lạc Long Quân, Âu Cơ | +10% thủ |
| Hội Khóc | Lưu Bị, Đường Tăng | +15% nộ nhận | Hỏa Diễm Sơn | Thiết Phiến Công Chúa, Ngưu Ma Vương, Hồng Hài Nhi | +12% công |
| Kết Nghĩa Nhầm Vườn | Lưu Bị, Trư Bát Giới, Võ Tòng | +15% máu | Tiêu Dao Tân | Trương Liêu, Tào Tháo, Hứa Chử | +10% chí mạng |
| Ăn Khỏe Lớn Nhanh | Thánh Gióng, Trư Bát Giới | +10% máu | Xích Bích Hậu Truyện | Lục Tốn, Chu Du, Hoàng Cái | +12% nộ nhận |
| Đào Viên Kết Nghĩa | Lưu Bị, Quan Vũ, Trương Phi | +12% công | Cung Trăng | Hằng Nga, Chú Cuội | hồi máu nhận vào +10% |
| Ngũ Hổ Thiếu Hai | Quan Vũ, Trương Phi, Triệu Vân | +8% chí mạng | Đồng Môn Khác Tuyến | Thân Công Báo, Khương Tử Nha, Đát Kỷ | +8% né |
| Phượng Nghi Đình | Lữ Bố, Điêu Thuyền | +10% công | Thư Mời Bật Mã Ôn | Thái Bạch Kim Tinh, Tôn Ngộ Không, Bạch Long Mã | +8% tốc |
| Vệ Sĩ Riêng | Tào Tháo, Hứa Chử | +12% thủ | Ăn Tết | Ông Táo, Lang Liêu, Trư Bát Giới | +12% máu |
| Đánh Thật Diễn Thật | Chu Du, Hoàng Cái | +8% chí mạng | Thu Hồi Công Nợ | Đại Hiệp Đòi Nợ, Tiểu Lưu Manh Miệng Lưỡi, Lý Thông | +6% chí mạng |
| Vợ Chồng Đông Ngô | Chu Du, Tiểu Kiều | +10% nộ nhận | Kén Rể | Sơn Tinh, Thủy Tinh | +10% thủ |
| Danh Sách Phong Thần | Khương Tử Nha, Na Tra, Nhị Lang Thần | +10% công | Niêu Cơm Đàn Thần | Thạch Sanh, Tấm | +8% máu |
| Kỳ Phùng Địch Thủ | Tôn Ngộ Không, Nhị Lang Thần | +10% chí mạng | Đặc Sản Đất Việt | Lang Liêu, Mai An Tiêm, Sọ Dừa | +8% máu |
| Bố Con Nhà Trâu | Ngưu Ma Vương, Hồng Hài Nhi | +12% máu | Hai Phái Một Lương | Hòa Thượng Thiếu Lâm, Đạo Sĩ Võ Đang | +10% thủ |
| Hậu Cần Thỉnh Kinh | Đường Tăng, Sa Tăng, Bạch Long Mã | +12% thủ | Hội Nói Nhiều Niệm Nhiều | Nữ Hiệp Lải Nhải, Ni Cô Nga Mi | +10% nộ nhận |
| Huynh Đệ Rừng Dã Trư | Lâm Xung, Lỗ Trí Thâm | +10% máu | Quán Trọ Giang Hồ | Tiểu Nhị Rót Rượu, Tiêu Sư Mất Hàng, Tiểu Lưu Manh Miệng Lưỡi | +8% tốc |
| Ban Lãnh Đạo Lương Sơn | Tống Giang, Ngô Dụng, Công Tôn Thắng | +12% nộ nhận | Cãi Tới Trời | Trạng Quỳnh, Cóc Kiện Trời | +6% né |

### 24.5 Thưởng cùng phe

Đếm số tướng cùng phe trên sân, dữ liệu ở `packages/data/src/faction_synergy.json`. Ba con số là mức ở 3, 4 và 5 người.

| Phe | Tên | Thưởng |
|---|---|---|
| Tam Quốc | Binh Pháp | công 6/9/12%, chí mạng 2/4/6% |
| Giang Hồ | Khinh Công | tốc 5/9/12%, né 3/5/7%, đủ 5 thêm công 4% |
| Lương Sơn | Huynh Đệ | máu 6/9/12%, thủ 5/7/10% |
| Thần Ma | Pháp Lực | nộ nhận 8/14/20%, công 2/3/6% |
| Đất Việt | Đồng Lòng | máu 4/6/10%, công 3/5/7%, thủ 3/5/7% |
| Nhiều phe | Liên Quân | 3, 4 hay 5 phe khác nhau: máu và công 3/4/5%, đủ 5 thêm thủ 3% |

Có Liên Quân để người mới, đội còn chắp vá, vẫn có phần. Mức thưởng để thấp hơn đội một phe.

### 24.6 Hợp Kích

Dữ liệu: `packages/data/src/combos.json`. Cột hệ số nhân vào sát thương cả hai tuyệt kỹ.

| Cặp | id | Hai tướng | Hệ số | Phần thêm |
|---|---|---|---|---|
| Đông Phong Xích Bích | `hk_xich_bich` | Gia Cát Lượng, Chu Du | 1,05 | thiêu cả phe địch 5% công mỗi giây, 4 giây |
| Uy Chấn Tiêu Dao | `hk_tieu_dao` | Tào Tháo, Trương Liêu | 1,15 | choáng cụm quanh mục tiêu 1,6 giây (tỷ lệ 60%) |
| Hai Đời Đô Đốc | `hk_do_doc` | Chu Du, Lục Tốn | 1,2 | thiêu cụm hàng sau 12% công mỗi giây, 4 giây |
| Chân Giả Mỹ Hầu | `hk_chan_gia` | Tôn Ngộ Không, Lục Nhĩ Mi Hầu | 1,1 | ghi tên địch công cao nhất (nhận thêm 20%) 5 giây |
| Thiên Binh Song Tướng | `hk_thien_binh` | Na Tra, Nhị Lang Thần | 1 | choáng 2 địch ngẫu nhiên 1,6 giây (tỷ lệ 30%) |
| Phong Thần Bảng | `hk_phong_than` | Khương Tử Nha, Đát Kỷ | 1,2 | câm lặng địch công cao nhất 3,2 giây |
| Chủ Tớ Đại Danh | `hk_chu_to` | Lư Tuấn Nghĩa, Yến Thanh | 1 | khiên 3% máu cả đội 5 giây |
| Rừng Dã Trư | `hk_da_tru_lam` | Lâm Xung, Lỗ Trí Thâm | 1,25 | choáng cụm quanh mục tiêu 1,6 giây (tỷ lệ 60%), +10 nộ cả đội |
| Thần Hành Truyền Thư | `hk_than_hanh` | Ngô Dụng, Đới Tông | 1,15 | +15 nộ cả đội |
| Thầy Trò Kiếm Gỗ | `hk_kiem_go` | Kiếm Thánh Về Hưu, Kiếm Khách Hướng Nội | 1,15 | đánh địch thấp máu nhất 80% công |
| Chốt Đơn Thuốc Lạ | `hk_thuoc_gia` | Giáo Chủ Ma Giáo Livestream, Lang Băm Giang Hồ | 1,05 | độc 3 địch ngẫu nhiên 5% công mỗi giây, 5 giây |
| Chính Phái Liên Minh | `hk_chinh_phai` | Bang Chủ Ăn Xin, Ni Cô Nga Mi | 1,15 | đánh cả phe địch 60% công, hồi máu cả đội 8% máu tối đa |
| Nước Dâng Núi Cao | `hk_nuoc_dang` | Sơn Tinh, Thủy Tinh | 1,1 | làm chậm cả phe địch 15% 4 giây |
| Bọc Trăm Trứng | `hk_tram_trung` | Lạc Long Quân, Âu Cơ | 1 | khiên 5% máu cả đội 5 giây |

### 24.7 Linh Thú

Dữ liệu: `packages/data/src/pets.json`. Tối đa 5 sao, sao mở thêm cấp tối đa 40, 60, 80, 100, 120.

| Linh Thú | id | Phe | Công gốc | Hồi / lần đầu (giây) | Chiêu | Hào quang 2 sao, 4 sao |
|---|---|---|---|---|---|---|
| Hổ Báo | `ho_bao` | Tam Quốc | 1150 | 10 / 5 | **Hổ Gầm Trường Bản**: đánh cụm quanh mục tiêu 420% công, giảm 12% thủ 12 giây | +3% công; +3% công |
| Thần Điêu | `than_dieu` | Giang Hồ | 1100 | 11 / 6 | **Điêu Sà Cuồng Phong**: đánh cụm hàng sau 350% công, hất văng | +3% tốc; +2% né |
| Cóc Ngậm Xu | `coc_vang` | Lương Sơn | 1000 | 10 / 5 | **Mưa Xu Chia Đều**: đánh cả phe địch 150% công, +12 nộ cả đội | +4% nộ nhận; +3% máu |
| Hao Thiên Khuyển | `hao_thien_khuyen` | Thần Ma | 1200 | 11 / 6 | **Thiên Cẩu Thực Nguyệt**: đánh địch công cao nhất 520% công, xóa 1 trạng thái tốt, ghi tên (nhận thêm 12%) 5 giây | +2% chí mạng; +3% công |
| Kim Quy | `kim_quy` | Đất Việt | 1050 | 12 / 5 | **Mai Rùa Hộ Quốc**: khiên 9% công cả đội 6 giây, hồi máu 3 đồng đội thấp máu nhất 5,5% công | +3% thủ; +3% máu |

### 24.8 Trang phục

Trang phục chỉ đổi hình, màu tuyệt kỹ và câu thoại, không đổi chỉ số. Sim nhận trường `skin` nhưng bỏ qua. Bán sức mạnh qua trang phục sẽ khiến đấu trường mất công bằng, còn đổi hình thì ai cũng vui.

| Trang phục | id | Tướng | Nguồn |
|---|---|---|---|
| Lữ Bố Chú Rể | `lu_bo_chu_re` | Lữ Bố | cửa hàng |
| Gia Cát Lượng Ông Đồ | `gia_cat_luong_ong_do` | Gia Cát Lượng | cửa hàng |
| Na Tra Rước Đèn | `na_tra_ruoc_den` | Na Tra | Pass Mùa 1 |
| Chu Du Pháo Hoa Giao Thừa | `chu_du_phao_hoa` | Chu Du | cửa hàng |
| Nhị Lang Thần Múa Lân | `nhi_lang_than_mua_lan` | Nhị Lang Thần | Pass Mùa 2 |
| Phù Đổng Thức Tỉnh | `thanh_giong_thuc_tinh` | Thánh Gióng | thức tỉnh |

## 25. Cách thêm một tướng mới

Chương này lần theo dấu một tướng có thật, Hằng Nga (`hang_nga`, SSR, Thần Ma, hồi máu), qua toàn bộ repo. Muốn tự lần lại, tìm chuỗi `hang_nga` trong `packages`, `apps/game/src`, `apps/game/public`, `art/source`.

### 25.1 Danh sách file phải đụng

| Bước | File | Ghi gì | Ai cần |
|---|---|---|---|
| 1 | `packages/data/src/heroes/thanma.json` | Bản ghi tướng: chỉ số gốc, chiêu, nội tại, sở thích | Mọi tướng |
| 2 | `packages/data/src/text/heroes.vi.json` | Tiểu sử, danh hiệu thức tỉnh | Mọi tướng |
| 3 | `packages/data/src/items.json` | Vật phẩm mảnh `manh_hang_nga` | Mọi tướng |
| 4 | `packages/data/src/standard.json`, `weapons.json`, `text/intimacy.vi.json` | Đội chuẩn cho giải đấu, vũ khí riêng, lời thân mật | Mọi tướng |
| 5 | `packages/core/src/teamCode.ts` | Thêm id vào cuối `TEAM_CODE_HEROES` | Mọi tướng |
| 6 | `packages/data/src/artifacts.json`, `text/artifacts.vi.json`, `text/weapons.vi.json` | Bảo vật riêng `bv_hang_nga` và chữ | SSR, UR |
| 7 | `packages/data/src/bonds.json`, `combos.json`, `team_sets.json` | Duyên, Hợp Kích, Binh Thư | Tùy chọn |
| 8 | `packages/data/src/chapters.json`, `elite.json`, `faction_towers.json` | Cho xuất hiện làm địch | Tùy chọn |
| 9 | `packages/data/src/banners.json`, `release.json` | Tướng nổi bật, ngày ra mắt | Tùy chọn |
| 10 | `art/source/hang_nga/` | Tờ mảnh rời, bảng gán mảnh vào xương | Mọi tướng |
| 11 | `apps/game/public/rigs/hang_nga/` | `rig.json`, `atlas.json`, `atlas.webp` do công cụ xuất | Mọi tướng |
| 12 | `apps/game/public/ui/` | Ảnh ở `avatars`, `card-thumbs`, `splash`, `items`, `skills`, `artifacts` | Mọi tướng |
| 13 | `apps/game/src/battle/puppet/anims/thanma.ts` | Động tác từng chiêu | Mọi tướng |
| 14 | `apps/game/src/battle/vfx/skills/thanma.json` | Hiệu ứng từng chiêu, khóa theo id chiêu | Mọi tướng |
| 15 | `apps/game/src/battle/vfx/custom/thanma.ts` | Hiệu ứng viết riêng, tên bắt đầu bằng `x_hang_nga_` | Khi hiệu ứng chung không đủ |
| 16 | `apps/game/src/story/barks.ts`, `homeBanter.ts` | Câu nói trong trận, chuyện phiếm ở nhà | Mọi tướng |

### 25.2 Dữ liệu trận

Bản ghi rút gọn của Hằng Nga:

```json
{
  "id": "hang_nga", "faction": "thanma", "role": "healer",
  "range": "ranged", "rarity": "SSR", "hobby": "vuon",
  "base": { "hp": 1380, "atk": 440, "def": 175, "spd": 114,
            "crit": 0.05, "dodge": 0.05, "rageGain": 1 },
  "ultimate": { "id": "hng_ult", "name": "Trăng Rằm", "cast": 0.45, "effects": [
    { "kind": "heal", "target": "allAllies", "mult": 1.2, "pctMissingHp": 0.06 },
    { "kind": "dispel", "target": "prev", "what": "debuff", "count": 1 }
  ] }
}
```

Chỉ số gốc không tự nghĩ ra. Mỗi vai có một mẫu ở `packages/data/src/heroes/roles.json`, tướng chỉ được lệch tối đa 10% mỗi chỉ số. Mẫu hồi máu là 1400 máu, 420 công, 180 thủ, 112 tốc. Bậc hiếm đã được nhân trong sim nên đừng cộng thêm ở đây. Cá tính của tướng nằm ở bộ chiêu, không nằm ở con số gốc. Nhờ vậy cân bằng 90 tướng vẫn làm nổi.

`validateContent` bắt các lỗi phổ biến: tướng R không được có tuyệt kỹ, SR trở lên phải có, UR phải có chiêu thứ tư, id chiêu không trùng, màu đúng dạng `#rrggbb`, hiệu ứng đầu không dùng `prev`.

### 25.3 Hình và động tác

1. Chuẩn bị tờ mảnh rời: đầu, thân, tay, chân, vũ khí tách riêng, nền trắng, viền đen dày, các mảnh không chạm nhau.
2. Cắt bằng `tools/rig/cut_sheet.py`, ghép xương bằng `tools/rig/build_rig.py` theo `rig-map.json`. Phần gán tay cố định nằm ở `locks.py` của tướng.
3. Soát viền trên nền tối bằng `tools/rig/dark_atlas.py`, soát khe nối bằng `seam_check.py`, xuất điểm soát tư thế bằng `rig_points.py`.
4. Viết động tác. Đòn thường của Hằng Nga:

```ts
hang_nga_moonbeam: {
  duration: 0.74, loop: false, hit: 0.36, lag: LAG,
  alts: ['hang_nga_scoop', 'hang_nga_twirl'],
  bones: {
    torso: { rot: [k(0, 0), k(0.2, -10, 'out'), k(0.36, 9, 'in'), k(0.55, 6), k(0.74, 0)] },
    weapon: { aim: [k(0, 0), k(0.2, -38, 'out'), k(0.36, 58, 'in'), k(0.55, 50), k(0.74, 0)] },
```

`hit` là thời điểm chạm. Renderer co giãn phần lấy đà để `hit` trùng lúc sim báo `impact`, nên động tác không bao giờ quyết định khi nào trúng. `alts` là các biến thể chơi xoay vòng để đòn thường đỡ nhàm. Tuyệt kỹ của SSR và UR đánh dấu `chain: true` và ghi thêm `beats` cho các nhịp phụ.

### 25.4 Hiệu ứng, âm thanh, chữ

Hiệu ứng khóa theo id chiêu. Mỗi dòng trong `timeline` có `t` tính từ lúc chạm, số âm là trước khi chạm: `{ "t": -0.45, "fx": "x_hang_nga_moon", "at": "caster" }`. Bảng `packOwners.ts` ở `apps/game/src/battle/vfx` ghi bộ texture nào thuộc tướng nào để chỉ tải khi có người ra trận.

Âm thanh không cần làm gì. `apps/game/src/audio/battleSfx.ts` chọn tiếng theo loại đòn và loại hiệu ứng. Muốn tiếng riêng thì thêm vào `SKILL_SOUND` ở `apps/game/src/audio/season2.ts`.

Câu thoại ở `barks.ts` cần đủ sáu nhóm: `enter`, `ult`, `down`, `win`, `gacha`, `upgrade`, mỗi nhóm hai tới ba câu, mỗi câu tối đa 60 ký tự. SSR và UR thêm một câu ở `GACHA_SSR_LINES`. Mỗi tướng cần có mặt trong ít nhất một cặp chuyện phiếm.

### 25.5 Test phải qua

| Test | Bắt lỗi gì |
|---|---|
| `packages/data/test/roster.test.ts` | Số tướng theo phe và bậc (sửa `ROSTER_TABLE`), chỉ số lệch mẫu vai quá 10% |
| `packages/data/test/balance.test.ts` | Đội có tướng này đấu với tướng mẫu cùng vai phải thắng trong khoảng 25 tới 75% |
| `packages/data/test/items.test.ts`, `dorm.test.ts`, `duel.test.ts`, `release.test.ts` | Thiếu mảnh, thiếu sở thích, thiếu dữ liệu giải đấu, ngày ra mắt sai |
| `packages/core/test/features/team-code.test.ts` | Quên thêm vào mã chia sẻ đội |
| `apps/game/src/battle/puppet/chain.test.ts` | Thiếu nhịp, động tác không về tư thế nghỉ, thiếu ba kiểu đòn thường |
| `apps/game/src/battle/puppet/critique.test.ts` | Điểm chất lượng động tác dưới 70 |
| `apps/game/src/battle/vfx/packs.test.ts` | Hiệu ứng dùng texture chưa khai chủ |
| `apps/game/src/story/lint.test.ts`, `homeBanter.test.ts` | Thiếu câu thoại, câu quá dài, ký tự cấm |

Chạy lần lượt `pnpm --filter @nxt/data test`, rồi `@nxt/core`, rồi gói game. Đo sức mạnh bằng `pnpm --filter @nxt/data balance`.

### 25.6 Lỗi hay gặp

- Chèn id vào giữa `TEAM_CODE_HEROES`: vị trí trong mảng là số ghi trong mã chia sẻ, nên mọi mã người chơi đã gửi nhau sẽ ra tướng khác. Chỉ thêm vào cuối.
- Ngày trong `release.json` không ghi múi giờ: máy chủ chạy giờ UTC nên tướng ra sớm hay muộn bảy tiếng. Luôn viết dạng `2030-01-05T05:00:00+07:00`.
- Tướng chưa ra mắt vẫn phải lọc khỏi hồ quay, cửa hàng mảnh, thưởng tự chọn. Hàm lọc có sẵn ở `packages/core/src/release.ts`, tính năng mới phát mảnh nhớ gọi.
- Chép chiêu của tướng khác rồi quên đổi id chiêu: hai tướng dùng chung hiệu ứng hình ảnh. `validateContent` báo id trùng.
- Viết chiêu gọi quân thì không phải khai thêm gì để tải hình. `spawnHeroIds` quét sâu dữ liệu tìm hiệu ứng `summon`. Nhưng quân được gọi phải có rig.

## 26. Nuôi tướng và kinh tế

### 26.1 Nguyên tắc chung

Mọi thay đổi trạng thái đi qua một hàm thuần `apply(state, cmd, ctx)` trong `packages/core`. Phát thưởng luôn qua `grant`, trừ chi phí luôn qua `spend`, cả hai ở `packages/core/src/reducers/items.ts`. Hai cửa này là nơi duy nhất cộng trừ vật phẩm nên muốn thêm giới hạn, đổi tiền hết hạn hay ghi nhật ký chỉ sửa một chỗ. Các con số nằm trong JSON, code chỉ đọc.

### 26.2 Các trục nuôi tướng

| Trục | Mở khi | Giới hạn | Tác dụng | Dữ liệu |
|---|---|---|---|---|
| Cấp | Từ đầu | 40 ở 1 sao, thêm 20 mỗi sao, 220 ở 10 sao | 8,5% chỉ số gốc mỗi cấp | `progression.json` |
| Đột phá | Mỗi 20 cấp | theo cấp | Không cộng gì, là chỗ tiêu Đá Đột Phá | `progression.json` |
| Sao | Từ đầu | R 5, SR 7, SSR và UR 10 | Nhân 1 tới 2,8 lần. 4 sao nâng tuyệt kỹ | `progression.json` |
| Thức Tỉnh | 5 sao | một lần | 10% chỉ số, thêm một nội tại | `progression.json` |
| Siêu Việt | 10 sao | 5 bậc | Thêm 12% mỗi bậc, SSR mở chiêu thứ tư | `progression.json` |
| Thăng UR | SSR 6 sao, đã thức tỉnh | 5 tướng được chọn | Lên bậc UR | `ascend.json` |
| Trang bị | Ải 10 | 4 món, 8 bậc, +15 | Chỉ số và bộ | `equipment/` |
| Vũ khí riêng | Ải 120, tướng 5 sao | +30 | Chỉ số, nội tại ở +20 và +30 | `weapons.json` |
| Bảo Vật | Ải 300, tướng 5 sao | 10 cấp | Một nội tại, mạnh lên ở cấp 5 và 10 | `artifacts.json` |
| Thiên Phú | Tướng cấp 200 | 25 điểm | Chọn nhánh, 3 nhánh mỗi nhóm vai | `talents.json` |
| Cộng hưởng | Ải 90 | 3, 5, rồi 8 ô | Tướng trong ô dùng cấp thấp nhất của năm tướng cao cấp nhất | `resonance.json` |
| Thân mật | Từ đầu | 6 bậc | Câu thoại, thưởng nhỏ | `intimacy.json` |
| Sưu tập | Ải 5 | cộng tối đa 30% | 1% máu và công cả đội mỗi 100 điểm | `progression.json` |

File dữ liệu trong bảng nằm ở `packages/data/src`. Reducer cùng tên nằm ở `packages/core/src/reducers`.

Chi phí lên cấp là vàng `80 x cấp^1,6` và kinh nghiệm `60 x cấp^1,7`. Đặt lại một tướng hoàn 100% tài nguyên, tuần được hai lần miễn phí. Hàm `resetRefund` tính lại số đã tiêu từ cấp hiện tại, không cần lưu lịch sử. Hoàn đủ thì người chơi dám thử đội mới. Cái giá phải trả: nếu sau này tăng giá lên cấp, người đã lên cấp từ trước sẽ được hoàn nhiều hơn số đã tiêu, nên phải xử lý ở bước chuyển đổi save.

Vì sao có Cộng hưởng: trong game nhiều tướng, nuôi mười người là không tưởng. Tướng từ 5 sao đặt vào ô cộng hưởng thì dùng luôn cấp thấp nhất trong năm tướng cấp cao nhất. Người chơi chỉ phải nuôi thật năm người, phần còn lại đổi thoải mái theo từng chế độ.

### 26.3 Trang bị

Tám bậc mở theo chương 1, 2, 4, 6, 8, 10, 14, 18. Mỗi món có chỉ số chính theo ô (vũ khí là công, giáp là máu, mũ là thủ, giày là tốc) và 0 tới 4 dòng phụ theo độ hiếm. Cường hóa tối đa +15, mỗi cấp 6%. Ba món cùng bậc, cùng độ hiếm hợp nhất thành một món bậc kế, giữ độ hiếm và mức cường hóa cao nhất. Phân rã trả lại 80% đá.

| Bộ | 2 món | 4 món |
|---|---|---|
| Văn Phòng | 10% hồi nộ | Vào trận có sẵn 30 nộ |
| Phông Bạt | 8% chí mạng | Sát thương chí mạng thêm 25% |
| Treo Máy | 12% máu | Mỗi 4 giây hồi 2% máu |
| Chuyển Việc | 10% tốc | Đòn thường có 20% đánh thêm |
| Đa Nghi | 8% né | Né được thì thêm 10 nộ |
| Gánh Team | 10% thủ | Gánh 8% sát thương thay đồng đội cùng cột |
| Nạp Đầu | 6% công và máu | Tuyệt kỹ đầu trận thêm 30% sát thương |

Hiệu ứng bốn món dùng lại kiểu nội tại của tướng (`battleStart`, `critDamage`, `everyNSeconds`...). Sim không biết khái niệm "bộ trang bị". Bộ mới chỉ là vài dòng JSON.

### 26.4 Tài nguyên

| Nhóm | Vật phẩm | Vào từ | Ra ở |
|---|---|---|---|
| Cơ bản | `vang`, `kinhnghiem` | Treo máy, chiến dịch, phó bản | Lên cấp, cường hóa |
| Cao cấp | `kimcuong` | Lần đầu qua ải, nhiệm vụ, nạp | Phù, làm mới cửa hàng, mua lượt |
| Vật liệu tướng | `da_dotpha`, `linh_thucthinh`, `tinh_sieuviet`, `an_thienmenh` | Treo máy, phó bản, cửa hàng | Đột phá, Thức Tỉnh, Siêu Việt, Thăng UR |
| Vật liệu đồ | `da_cuonghoa`, `bui_tinhluyen`, `ban_ve_t1` tới `ban_ve_t8` | Treo máy, phân rã | Cường hóa, rèn, đổi ở Xưởng Rèn |
| Phù quay | `phu_thuong`, `phu_thienthu`, `phu_phe` | Nhiệm vụ, sự kiện, quầy phù | Quay tướng |
| Mảnh tướng | `manh_<id>` | Quay trùng, tinh anh, cửa hàng | Mở tướng, lên sao |
| Vé | `ve_vang`, `ve_kinhnghiem`, `ve_ren` (2 mỗi ngày), `ve_tinhanh` (3), `ve_boss`, `ve_thuthanh` (2), `ve_dautruong` (5) | Tự nạp mỗi ngày game | Vào chế độ |
| Tiền chế độ | `xu_thap`, `xu_dautruong`, `xu_bang`, `xu_boss`, `xu_thuthanh`, `xu_mecung`, `huy_bangchien` | Chế độ cùng tên | Cửa hàng cùng chế độ |
| Tiền sự kiện | `xu_tuan` và xu riêng từng lễ | Sự kiện | Cửa hàng sự kiện, hết hạn tự đổi 50 vàng mỗi xu |

Vé cộng dồn được vài ngày (`cap` trong `items.json`), nên nghỉ một hôm không bị mất trắng. Mỗi chế độ có tiền riêng để người chơi có lý do vào từng chế độ, thay vì chọn nơi lời nhất rồi bỏ phần còn lại.

### 26.5 Treo máy

`idleRate` ở `packages/core/src/reducers/idle.ts` nội suy tuyến tính trong chương theo ải đã qua. Vàng mỗi phút đi từ 12 ở ải 1 lên 870 ở cuối chương 15, kinh nghiệm từ 5 lên 580. Kho đầy sau 12 giờ ở chương 1 tới 4, 24 giờ từ chương 5, thẻ tháng và VIP 5 mỗi thứ thêm 4 giờ.

Vàng và kinh nghiệm không dùng ngẫu nhiên, người chơi tính trước được. Trang bị và đá có rơi ngẫu nhiên nên lệnh nhận thưởng phải do server chạy. Thời gian cũng lấy giờ server: chỉnh đồng hồ máy không ăn thêm được. Nhận nhanh 2 giờ được một lần miễn phí mỗi ngày, các lần sau tốn 50, 100, 200 kim cương.

### 26.6 Quay tướng

Dữ liệu ở `packages/data/src/banners.json`, luật ở `packages/core/src/reducers/gacha.ts`.

| Hồ quay | R | SR | SSR | UR | Bảo đảm |
|---|---|---|---|---|---|
| Thiên Thư | 70% | 25% | 5% | không | SR mỗi 10 lượt, SSR ở lượt 60 |
| Giới hạn | 70% | 25% | 5% | không | Như trên, SSR có 50% là tướng nổi bật |
| Banner Tuần (ải 240) | 68% | 25% | 6% | 1% | Thêm UR ở lượt 90, 30% là tướng nổi bật |
| Chiêu Mộ Phe | 70% | 25% | 5% | không | Đếm riêng theo nhóm phe |
| Thường | 85% | 14% | 1% | không | Không có, mỗi ngày một lượt miễn phí |

Tỷ lệ SSR giữ nguyên tới lượt 49, từ lượt 50 mỗi lượt cộng 5 điểm phần trăm, lượt 60 chắc chắn:

```ts
export function ssrRateAt(b: BannerDef, n: number): number {
  if (b.pityGroup === null) return b.rates.SSR;
  if (b.ssrPity !== null && n >= b.ssrPity) return 1;
  if (b.softFrom !== null && n >= b.softFrom) return Math.min(1, b.rates.SSR + b.softStep * (n - b.softFrom + 1));
  return b.rates.SSR;
}
```

Tính ra trung bình khoảng 18,7 lượt một SSR. UR ở Banner Tuần tăng 4 điểm phần trăm mỗi lượt từ lượt 70, trung bình khoảng 53 lượt nếu chỉ xét riêng UR.

Vài chi tiết khi cài:

- Bộ đếm gắn với `pityGroup`, không gắn với hồ quay. Đổi tướng nổi bật thì công quay cũ vẫn còn.
- Mỗi lượt chỉ gọi `rng.next()` một lần để chọn bậc, xét UR trước, rồi SSR, phần còn lại chia SR và R theo tỷ lệ gốc. Lượt bảo đảm chỉ nâng bậc, không quay lại.
- SSR trượt tướng nổi bật thì SSR kế chắc chắn là tướng nổi bật.
- Trừ phù trước, quay sau, và quay ở server. Client chỉ diễn lại kết quả.
- Mỗi 100 lượt được một điểm ước, đủ ba điểm chọn một SSR tùy ý.
- Lượt Thiên Thư đầu tiên của người mới chắc ra một SSR trong nhóm dễ dùng.
- Trùng tướng đổi ra mảnh riêng: R 10, SR 20, SSR 30, UR 50.

Bảng tỷ lệ hiện trong game đọc cùng file JSON với code quay, nên không thể công bố một đằng quay một nẻo.

### 26.7 Cửa hàng, VIP, pass

`shops.json` có 19 cửa hàng. Hàng được sinh tất định từ id cửa hàng, kỳ, số lần làm mới và thời điểm tạo tài khoản. Vì vậy không phải lưu danh sách hàng: client và server tự tính ra cùng một kệ. Tạp hóa đổi hàng lúc 5, 12 và 19 giờ, chợ đen đổi mỗi ngày.

VIP có 10 cấp, 1 điểm mỗi 1.000 đồng. Quyền lợi chủ yếu là tiện: tốc độ x2 ở cấp 1, x3 ở cấp 3, bỏ qua trận và thêm 4 giờ kho ở cấp 5. Người không nạp vẫn có x2 sau ải 30, x3 sau ải 120. Pass kéo dài 56 ngày, 50 cấp, mỗi cấp 80 điểm hoạt động, có hàng miễn phí và hàng trả tiền.

Lệnh `grant_product` chỉ chạy khi `ctx.purchase` xác nhận đơn, client không tự gọi được. `packages/data/test/monetize-balance.test.ts` giữ cho các gói bán không vượt khung giá trị đã đặt.

### 26.8 Cân bằng bằng bot

Bảng tính không trả lời được "chơi 30 ngày thì tới đâu", vì các hệ thống nuôi lẫn nhau. Dự án dùng bot thay thế:

- `packages/core/test/bot/bot.ts` có `simulateDays`, chơi ba phiên mỗi ngày bằng đúng `apply` và đúng sim thật. Có ba kiểu người chơi: không nạp, mua thẻ tháng, nạp vừa.
- `pnpm simulate --days 30 --profile f2p --seeds 1,2,3 --income` in tiến độ từng ngày và nguồn thu theo từng chế độ.
- Mỗi chế độ có script đo và script dò. Script dò chạy hàng loạt trận với đội mẫu theo ngày rồi chỉnh sức mạnh địch cho tới khi tỷ lệ thắng vào khoảng mong muốn: `campaign:tune`, `tower:tune`, `elite:tune`, `boss:tune`, `gate:tune`, `maze:tune`, `dungeon:tune`, `arena:tune`. Gọi bằng `pnpm --filter @nxt/data campaign:tune`.

Quy trình đổi một con số kinh tế: chạy bot ghi lại bảng, đổi JSON, chạy lại cùng hạt giống, so hai bảng. Chạy ít nhất ba hạt giống vì vận quay tướng làm lệch kết quả khá nhiều.

Lỗi hay gặp là bot chơi giỏi hơn hay dở hơn người thật. Bot không bỏ sót nhiệm vụ nào nhưng cũng không biết đổi đội hình để khắc phe. Dùng nó để so sánh hai phương án, đừng coi con số tuyệt đối là dự báo.

## 27. Chế độ chơi

### 27.1 Bảng chế độ

Ải mở khóa đọc từ `packages/data/src/unlocks.json`. Trừ khi ghi khác, dữ liệu ở `packages/data/src`, reducer ở `packages/core/src/reducers`, module tính năng ở `packages/core/src/features`.

| Chế độ | Mở ở ải | Dữ liệu | Luật | Điểm đáng học |
|---|---|---|---|---|
| Chiến dịch | 0 | `chapters.json`, `stages.ts` | `campaign.ts` | 15 chương x 30 ải sinh từ số ải, không lưu từng ải |
| Rút chốt | 20 | `pinpull.json`, `pinpull_pool.json` | `pinpull.ts` | Kho màn sinh sẵn, có kiểm lời giải |
| Phó bản vàng, kinh nghiệm, rèn | 15, 30, 45 | `dungeons.json`, `day_rules.json` | `dungeons.ts` | 12 bậc, luật sân đổi theo thứ trong tuần |
| Câu đố trận pháp | 20 | `puzzles.json` | `puzzle.ts` | Tắt chí mạng và né để kết quả chỉ phụ thuộc cách xếp |
| Tinh anh | 30 | `elite.json` | `elite.ts` | Ba sao theo điều kiện, mảnh tướng xoay tuần |
| Khu tập thể | 35 | `dorm.json` | `dorm.ts` (module) | Ghép tướng với sở thích, dùng cả tướng yếu |
| Tháp Thiên Thư | 40 | `tower.json` | `tower.ts` | Vô tận, cứ 10 tầng một luật đội hình |
| Đi công tác | 50 | `expeditions.json` | `expedition.ts` | Sáu đơn mỗi ngày, 2, 4 hay 8 giờ |
| Giữ Cổng | 60 | `gate.json` | `gate.ts` | Chế độ `defense`, 10 sóng, tính điểm |
| Mê cung | 65 | `maze.json`, `maze_season.json` | `maze.ts` | Mỗi tuần một lượt, máu và nộ giữ qua trận |
| Đấu trường | 75 | `arena.json` | `arena.ts` | Thang 1.000 ghế, thắng thì đổi chỗ |
| Đỉnh Cao | 75 | `summit.json` | `summit.ts` | 64 người, vòng bảng, loại trực tiếp, dự đoán bằng xu miễn phí |
| Bang chiến | 80 | `guildwar.json` | `guildwar.ts` | Đánh lệch giờ, không cần cả bang online |
| Cân Não | 100 | `duel.json`, `standard.json` | `duel.ts` (module) | Mọi người cùng cấp, chọn tướng qua từng vòng |
| Săn boss | 105 | `bosses.json` | `boss.ts` | 60 giây, đo sát thương, bảy boss theo thứ |
| Chợ Phiên | 130 | `market.json` | `market.ts` (module) | Bày hàng, giành hàng, có khiên và giới hạn mất |
| Tháp Phe | 150 | `faction_towers.json` | `tower.ts` | Năm tháp 100 tầng, mở luân phiên theo thứ |
| Ra Đề | 200 | `ugc.json` | `ugc.ts` (module) | Người chơi tạo câu đố, phải tự giải được mới đăng |
| Ải Vô Tận | 450 | `endless.json` | `endless.ts` | Mùa 28 ngày, quét nhanh tới gần mốc cũ |
| Lô tô, cá ngựa, ghép tranh | Theo lễ | `event_games.json`, `holidays.json` | `loto.ts`, `ca-ngua.ts`, `ghep-tranh.ts` (module) | Một khung chung `event-game.ts` cho mọi trò |

Các phần ngoài trận: Chiêu Mộ ở ải 4, Xin Xăm 6, trang bị 10, pass 14, bạn bè và chat 30, Linh Thú 55, Banner Tuần 240.

### 27.2 Sinh ải thay vì viết tay

`packages/data/src/stages.ts` nhận số ải và trả về đội địch. Cấp và sao địch nội suy theo hai đầu chương, tướng rút từ `pool` của chương bằng hạt giống băm từ số ải, mỗi vai tối đa hai người và tối đa một hồi máu. Boss nhỏ ở ải 10 và 20, boss chương ở ải 30.

Riêng 30 ải đầu có bảng viết tay vì đó là đoạn quyết định người chơi ở lại hay đi. Phần sau chỉ có vài con số mỗi chương, script `campaign:tune` dò các số đó.

Cái giá của việc sinh tất định: thêm một tướng vào giữa `pool` làm đội địch của cả chương đổi theo. Làm thế thì phải chạy lại script dò.

### 27.3 Leo tháp và nội dung vô tận

Sức mạnh mỗi tầng tháp được tính ngược: đặt lực chiến mong muốn cho tầng, rồi tìm cấp và phần cộng thêm để đội địch đạt đúng số đó. Nhờ vậy đường cong khó là một đường vẽ được, không phải hệ quả của danh sách tướng.

Từ tầng 11, mỗi 10 tầng có một luật như cấm một vai, chỉ được bốn người, bắt buộc một trận pháp. `checkLineup` ở `packages/sim/src/battle/rules.ts` soát đội, giao diện và server gọi cùng hàm này. Thua không mất gì, nên tháp là nơi thử đội hình.

Ải Vô Tận mỗi mùa mở lại từ đầu, nhưng người đã lên cao được đi nhanh tới tầng mùa trước trừ 20. Không có luật này thì đầu mùa nào cũng phải bấm vài trăm trận dễ.

### 27.4 Mê cung

Ba tầng, mỗi tầng bảy hàng ô, mỗi ô là trận, trận khó, rương, suối hồi máu, thương nhân, di vật, trại nghỉ hoặc sự kiện. Lúc vào, sức mạnh đội được chụp lại để nâng tướng giữa chừng không làm lệch độ khó. Máu và nộ cuối trận trước là đầu vào trận sau, lấy từ `finalHp`, `finalRage` của `BattleLog`.

Di vật chỉ là nội tại và chỉ số đi qua `bonus`, `passives`. Thêm một di vật là thêm một mục trong `maze.json`, không sửa sim.

### 27.5 Đối kháng không cần cùng online

Mọi chế độ đấu người đều là đánh với đội phòng thủ đã lưu. Người đánh xem trận trên máy mình, server chạy lại để xác nhận. Riêng Đỉnh Cao do server tự chạy cả giải. Vài lựa chọn đáng chú ý:

- **Đấu trường** dùng bậc thang ghế thay cho điểm số. Thắng người ở ghế cao hơn thì hai người đổi chỗ. Người mới luôn thấy rõ mình đứng thứ mấy và ai ở ngay trên. Ghế trống do bot ngồi nên ngày đầu máy chủ mới vẫn có đối thủ.
- **Bang chiến** chia tuần: thứ Hai ghi danh, thứ Ba tới thứ Sáu đánh, thứ Bảy công bố, Chủ Nhật nghỉ. Mỗi người hai lượt mỗi ngày. Sao tính theo số tướng còn sống: từ 4 được 3 sao, từ 2 được 2 sao, còn 1 được 1 sao.
- **Cân Não** cho mọi tướng cùng cấp, cùng sao, đánh tới 9 thắng hoặc 3 thua. Đối thủ là đội của người khác đã lưu ở cùng số vòng. Đây là chỗ người ít nạp thắng được người nạp nhiều.
- **Chợ Phiên** có luật bảo vệ người bị giành: mất tối đa ba kiện mỗi ngày, có khiên 120 phút, được đòi nợ trong ba ngày. Người đi giành lấy 60% phần thưởng của kiện.

### 27.6 Một trận từ lúc bấm tới lúc nhận thưởng

1. Client gửi `start_battle` kèm chế độ và `SIM_VERSION`.
2. Server soát mở khóa, vé, đội hình, sinh hạt giống, lưu phiên trận.
3. Client dựng `BattleInput` bằng cùng hàm với server, chạy và vẽ.
4. Client gửi `submit_battle` kèm danh sách lệnh đã bấm.
5. Server chạy lại sim, tự quyết thắng thua, rồi mới phát thưởng.

Luật nằm ở `packages/core/src/reducers/battle.ts`. Hạt giống phải do server cấp: client tự chọn thì có thể thử hàng nghìn hạt tới khi gặp trận thắng.

### 27.7 Thêm một chế độ bằng module

```ts
export interface FeatureModule<C extends { kind: string } = { kind: string }> {
  kinds: readonly C['kind'][];
  apply(state: PlayerState, cmd: C, ctx: Ctx): ApplyResult;
  after?(start: PlayerState, cmd: Command, routed: ApplyResult & { ok: true }, ctx: Ctx): ApplyResult;
  battle?: FeatureBattle;
  clean?(s: PlayerState, raw: Record<string, unknown>): void;
}
```

Ví dụ nhỏ nhất để chép là `packages/core/src/features/meme.ts`, khoảng 80 dòng. Các bước:

1. Tạo file JSON số liệu ở `packages/data/src` cùng file `.ts` khai kiểu và hàm `validate`. Đăng ký vào `content-files.ts`, có test báo nếu quên.
2. Thêm một dòng vào `unlocks.json`.
3. Viết module: trạng thái là nhánh tùy chọn của `PlayerState`, `clean` lọc dữ liệu lạ khi đọc save. Nhánh tùy chọn thì không cần tăng `STATE_VERSION`.
4. Khai module ở `packages/core/src/features/index.ts`: kiểu trạng thái, khóa, kiểu lệnh, danh sách module.
5. Có trận thì viết `battle` với ba hàm `start`, `input`, `settle`. Không tự viết lại phần cấp hạt giống và chống nộp hai lần.
6. Lệnh có ngẫu nhiên hoặc phụ thuộc giờ thì thêm vào `SERVER_RESOLVED` ở `packages/core/src/authority.ts` để client không đoán trước kết quả.
7. Viết test ở `packages/core/test/features`, thêm lượt chơi vào bot để thấy ảnh hưởng tới kinh tế, rồi mới làm màn hình.

Lỗi hay gặp: phát thưởng trong lúc hiện kết quả ở client, quên giới hạn theo ngày game (ngày đổi lúc 5 giờ sáng, không phải nửa đêm), và đọc `Date.now()` trong reducer thay cho `ctx.now`.

## 28. Sự kiện và live-ops

### 28.1 Sự kiện là dữ liệu

`packages/data/src/events.json` khai sự kiện, `packages/core/src/reducers/events.ts` chạy. Có năm loại gốc: `points` tích điểm nhận mốc, `milestone`, `shop`, `login`, `double`, cộng ba loại trò chơi lễ `loto`, `ca_ngua`, `ghep_tranh`.

Điểm sự kiện đi qua một đường chung. Mỗi lệnh thành công sinh ra các `GameEvent` như `stage_cleared`, `gacha_pulled`, `idle_claimed`. Sự kiện chỉ khai luật cộng điểm:

```json
{ "event": "battle_end", "filter": { "win": true }, "points": 2 }
```

Nhiệm vụ ngày, thành tựu, pass cũng nghe cùng dòng `GameEvent` này. Reducer của tháp không biết có sự kiện leo tháp đang chạy, nên thêm sự kiện không phải sửa reducer.

Một số sự kiện kèm `boosts`: tăng rơi đồ, giảm giá cửa hàng, nhân tiền chế độ, tăng trận pháp.

### 28.2 Ba lớp lịch

| Lớp | Ví dụ | Khai ở đâu |
|---|---|---|
| Vòng xoay tuần | Rương, Chợ Đen, Chiêu Mộ, Trận Pháp, Đấu Trường, Leo Tháp, Linh Thú, Giang Hồ | `weekly.rotation` trong `events.json` |
| Tuần nào cũng có | Tích quay, tích tiêu, đổi thưởng tuần | `repeat: "weekly"` |
| Có ngày riêng | Lễ, ra mắt tướng, bảy ngày cho tài khoản mới | `start`, `end`, hoặc tính từ lúc tạo tài khoản |

Tuần thứ mấy trong vòng xoay tính từ ngày gốc `epoch`, lấy phần dư theo số sự kiện. Không cần ai bấm nút, game tự chạy mãi.

Tiến độ lưu theo khóa lượt `<id>@<ngày bắt đầu>`. Cùng sự kiện tuần sau quay lại là lượt mới, điểm về 0. Hết sự kiện còn một ngày để nhận thưởng, sau đó xu thừa tự đổi ra vàng và gửi qua thư.

### 28.3 Lễ âm lịch

`packages/data/src/holidays.json` có 15 lễ với ba kiểu ngày: `solar` ngày dương cố định, `lunar` ngày âm, `nth_weekday` như thứ Sáu thứ tư của tháng 11.

Ngày âm không tính lúc chạy. Bảng ngày dương tương ứng cho 2026 tới 2040 được tính sẵn bằng `packages/data/scripts/lunar.ts` và ghi thẳng vào JSON:

```json
{ "id": "tet", "kind": "lunar", "before": 3, "days": 14, "coin": "xu_tet",
  "dates": { "2027": "02-06", "2028": "01-26", "2029": "02-13" } }
```

Script đó tự tính ngày sóc và trung khí theo múi giờ UTC+7: tháng chứa Đông chí là tháng 11, năm nhuận thì tháng không có trung khí là tháng nhuận. Dùng thư viện lịch Trung Quốc sẽ có năm lệch một ngày vì khác múi giờ. Một test đối chiếu bảng trong JSON với kết quả tính lại.

`expandHolidays` biến mỗi lễ thành sự kiện `tet_2027`, bắt đầu và kết thúc lúc 5 giờ sáng giờ Việt Nam. Hết bảng năm 2040 thì chạy lại script để nối dài.

### 28.4 Banner tuần và ngày ra mắt

`packages/core/src/reducers/weekly.ts` tính tướng nổi bật từ số tuần kể từ ngày gốc, chia dư cho độ dài vòng xoay. Lịch vài tuần tới hiện công khai để người chơi tiết kiệm phù.

`packages/data/src/release.json` ghi ngày mở của tướng, chương, trang phục, gói bán. Nội dung có thể nằm sẵn trong bản build nhiều tuần trước ngày ra. Người tò mò mở gói tài nguyên sẽ thấy trước, dự án chấp nhận điều đó để không phải phát hành đúng nửa đêm.

### 28.5 Sửa khi game đang chạy

Có hai đường, chọn theo mức độ thay đổi:

| Đường | Sửa được | Cách làm |
|---|---|---|
| Lớp phủ live | Lịch tuần, tắt sự kiện, đổi banner, chủ đề mùa, tạo sự kiện từ khuôn, dời ngày ra mắt, sửa thưởng lượt sắp tới | Trang admin ghi vào KV, `applyLiveEvents` áp lên nội dung |
| Gói nội dung | 15 file nóng trong `HOT_CONTENT_FILES` như cửa hàng, nhiệm vụ, sự kiện, sản phẩm | `pnpm publish-content --env staging --dry` để xem phiên bản và kích thước, rồi bỏ `--dry` để ghi thật |

`applyLiveEvents(content, live)` ở `packages/core/src/live.ts` là hàm thuần, client và server cùng gọi nên luôn thấy một lịch. Bản live hỏng thì bỏ qua và dùng nội dung gốc.

File ngoài danh sách nóng, ví dụ chỉ số tướng, phải deploy. Lý do: client và server phải chạy cùng số liệu trận, đổi lệch nhau vài phút là trận nào cũng bị báo sai. Gói có file nguội khác bản đóng gói sẽ bị từ chối cả gói. Chữ cũng đi theo bản build.

Khi sửa thưởng, hệ thống chỉ cho sửa lượt chưa bắt đầu và giữ nguyên số mốc. Giảm thưởng giữa sự kiện là cách nhanh nhất để mất lòng người chơi.

### 28.6 Máy chủ mới

Tài khoản đăng nhập một lần, mỗi máy chủ có một nhân vật riêng. Client gửi máy chủ đang chọn qua header `X-Role`. Danh sách và luật chung ở `packages/data/src/online/servers.json`, kiểu gọi mạng ở `packages/core/src/net-servers.ts`.

Máy chủ có các trạng thái sắp mở, đang mở, đầy, bảo trì, ẩn, đã gộp, đã đóng. Bốn tuần đầu, hồ Banner Tuần khóa phần UR, tỷ lệ đó dồn vào SSR, để người vào sớm không chênh quá xa. Người tạo nhân vật thứ hai được bỏ qua hướng dẫn. Gộp máy chủ chạy từng lô trong nền vì một lần gọi Worker không đủ thời gian cho cả máy chủ.

### 28.7 Thư và mã quà

Thư hệ thống khai ở `packages/data/src/mail.json` với điều kiện như "luôn luôn" hay "qua ải 30". `deliverMail` chạy sau mỗi lệnh nên không cần tác vụ nền. Chữ của thư được chép vào hộp thư lúc gửi, sau này sửa mẫu không làm đổi thư cũ. Thư sống 30 ngày, tối đa 100 thư.

Mã quà có sẵn trong bản build chỉ lưu dạng băm, tạo bằng `pnpm --filter @nxt/data codehash`. Băm 32 bit chỉ để người đọc file không thấy ngay mã, dò ra được không khó. Mã có giá trị thì tạo ở trang Giftcodes của admin để server kiểm tra và giới hạn lượt.

### 28.8 Trang admin

Các trang nằm ở `apps/admin/src/pages`: lịch sự kiện (`Calendar.tsx`, `Events.tsx`, `EventDefs.tsx`), nội dung đang chạy (`LiveNow.tsx`, `LivePatch.tsx`), người chơi, đơn mua, thư, mã quà, máy chủ, cờ tính năng, thử nghiệm A/B, phễu, lỗi client. Mọi thao tác ghi vào bảng `admin_audit`: ai, lúc nào, đổi gì.

### 28.9 Tự thêm một sự kiện

1. Chép một mục cùng loại trong `events.json`, đổi `id`, luật điểm, mốc thưởng.
2. Thêm chữ ở `packages/data/src/text/events.vi.json`.
3. Sự kiện xoay tuần thì thêm id vào `weekly.rotation`. Nhớ rằng độ dài vòng đổi thì lịch mọi tuần sau đổi theo.
4. Chạy test của `@nxt/data`, test sẽ báo vật phẩm lạ, mốc không tăng dần hoặc thiếu chữ.
5. Chạy bot có và không có sự kiện để xem tổng thưởng.

## 29. Câu chuyện, hài hước và hướng dẫn người mới

### 29.1 Tiền đề

Người chơi là GM tập sự của một game online. Thực tập sinh bấm nhầm nút gộp server, mọi truyện đổ vào nhau: Tào Tháo đứng ở Hoa Quả Sơn, Võ Tòng tìm hổ trong Tam Quốc. Phe phản diện là Hội Nhà Phát Hành Láo, chuyên làm quảng cáo sai sự thật.

Tiền đề này gánh nhiều việc cùng lúc. Nó giải thích vì sao tướng nhiều truyện đứng chung đội. Lỗi, bản vá, treo máy, banner đều trở thành chất liệu hài. Boss Bản Cập Nhật 1 có các pha tên Cân Bằng Lại và Gỡ Hồi Máu, luật sân cũng đổi đúng như tên.

### 29.2 Giọng văn

Hài đến từ việc nhân vật nghiêm túc nói chuyện công sở, không đến từ chêm từ lóng:

| Người nói | Câu |
|---|---|
| Lưu Bị | Không cầu sinh cùng ngày, chỉ cầu nhận lương cùng ngày. |
| Hệ thống | Đã lập bang: Vườn Đào Gộp Nhầm. Thành viên: 3. Đào còn lại: 0. |
| Lữ Bố | Tôi không mập. Đây là lỗi hiển thị. |
| Hằng Nga | Trăng lên rồi. Ca trực bắt đầu. |

Vài nguyên tắc rút ra khi viết nhiều câu:

- Mỗi nhân vật một ám ảnh: Trư Bát Giới lo ăn, Võ Tòng tìm hổ, Lữ Bố đổi chủ. Người viết sau chỉ cần nhớ một điều là viết đúng giọng.
- Câu báo lỗi và câu có tiền phải rõ trước, vui sau.
- Chữ cho người chơi dùng lời thường. Viết "tối đa", "đặt lại", không viết thuật ngữ nội bộ.
- Đùa về quảng cáo láo thì game không được láo: tỷ lệ quay hiện đúng số trong code.

### 29.3 Tổ chức chữ

| Loại | Nơi để |
|---|---|
| Chữ giao diện, tên và mô tả nội dung | `packages/data/src/text/*.vi.json` |
| Cảnh cốt truyện | `apps/game/src/story/chapters.ts`, `chapters-s2.ts`, `newbie.ts` |
| Câu nói ngắn trong trận | `barks.ts`, `holdBarks.ts`, `bossLines.ts`, `holidayBoss.ts` cùng thư mục |
| Chuyện phiếm ở màn nhà | `homeBanter.ts` |
| Hướng dẫn | `tutorial.ts`, `tutorialGuides.ts` |

File dữ liệu chỉ ghi id và số, phần chữ lấy theo id. Tách như vậy thì dịch không đụng số liệu. Hàm `t('file.khoa', { n: 5 })` ở `apps/game/src/i18n/index.ts` thiếu bản dịch thì lùi về tiếng Việt, thiếu cả tiếng Việt thì hiện khóa để dễ phát hiện.

### 29.4 Cảnh cốt truyện

```ts
{
  id: 'c1_mid', stage: '1-15', when: 'before',
  lines: [
    { who: 'vo_tong', text: 'Đi mười lăm ải rồi mà chưa gặp con hổ nào. Truyện gì kỳ vậy?' },
    { who: 'tts', text: 'Đây là Tam Quốc ạ. Ở đây chỉ có hổ tướng thôi.' }
  ]
}
```

Mỗi chương có đúng sáu cảnh: mở đầu, chen giữa ở ải 15, trước boss, thua boss, sau boss, kết chương. `mood` nhận `shout`, `whisper`, `glitch` để đổi cách hiện chữ. Cảnh đã xem ghi vào `state.story.seen` qua lệnh `mark_seen`, nên đổi máy không phải xem lại. Vì save giữ id cảnh, đừng đổi id của cảnh đã phát hành.

Cảnh thua boss chỉ hiện một lần và luôn kèm một gợi ý thật, ví dụ đưa tướng máu trâu lên hàng trước.

### 29.5 Soát chữ bằng test

`apps/game/src/story/lint.ts` đặt giới hạn theo chỗ hiển thị: lời thoại 72 ký tự, câu trong trận 60, tiểu sử 89, câu lúc quay ra tướng hiếm 50 vì chỉ hiện chừng hai giây. Nó cũng kiểm người nói có thật, đủ cảnh mỗi chương, đủ câu mỗi tướng, không có ký tự trang trí. `textRules.test.ts` quét mọi file chữ tìm từ kỹ thuật bị cấm.

Với hàng nghìn câu, đọc lại bằng mắt không xuể. Đưa mỗi lỗi gặp hai lần thành một luật test là cách rẻ nhất.

### 29.6 Hướng dẫn: hai lớp

**Lớp một, lúc mới vào** (`tutorial.ts`): các bước nối tiếp, gồm xem đội, trận đầu, đặt tướng vào ô, thấy trận pháp sáng lên, xác nhận, trận hai, nhận quà treo máy, lên cấp. Mỗi bước có câu thoại, điều kiện chờ, gợi ý và phần tử cần làm nổi. Vùng tối quanh phần tử không chặn chạm, người chơi bấm chỗ khác vẫn được. Có nút bỏ qua. Thua hai lần thì tự cho qua bước.

Lữ Bố và Gia Cát Lượng đánh giúp ở hai ải đầu, Lưu Bị ở năm ải đầu. Người chơi thấy sớm tuyệt kỹ đẹp và biết sau này có thể có những ai. Khai ở `packages/data/src/newbie.json`.

**Lớp hai, dạy khi cần** (`tutorialGuides.ts`): mỗi tính năng một bước nhỏ, hiện khi tính năng đã mở và người chơi làm được ngay. Vài điều kiện thật trong `guideReady`:

```ts
if (g.id === 'levelup') return !!ctx.lost && teamCanLevel(state, content, now);
if (g.id === 'formation_new') return benchHeroes(state).length > 0;
if (g.id === 'equipment') return Object.values(state.equipment).some(e => !e.owner);
if (g.id === 'tower') return state.tower.floor === 0;
```

Bài lên cấp chỉ hiện sau khi vừa thua và đội còn lên cấp được. Dạy lúc đó thì người chơi hiểu ngay để làm gì. Bước xong khi bộ đếm việc thật tăng, không phải khi bấm qua hết chữ. Bước nào quá ải `until` thì thôi, không dạy người đã biết.

### 29.7 Mở khóa dần

Có 46 tính năng, mở hết ngay thì màn nhà là một rừng nút. `unlocks.json` giãn chúng theo ải, dày ở đầu và thưa dần về sau. Nút chưa mở ghi rõ cần qua ải nào.

Dời ải mở khóa của tính năng đang chạy cần cẩn thận. Dời lên cao hơn sẽ khóa lại người đang chơi, nên phải giữ quyền cho người đã dùng, như cờ `keepBanner` trong `packages/core/src/unlocks.ts`.

### 29.8 Thêm một bước hướng dẫn

1. Gắn `data-testid` cho nút cần chỉ, vì hướng dẫn tìm phần tử theo thuộc tính này.
2. Thêm mục vào `GUIDES`: `feature`, `screen`, `lines`, `targets`, `after`.
3. Thêm điều kiện vào `guideReady` và bộ đếm vào `guideProgress`.
4. Chạy `tutorialGuides.test.ts` và `lint.test.ts`.
5. Thử bằng tài khoản mới và bằng save cũ. `guidesToSkip` phải bỏ qua đúng những bước mà người chơi cũ đã quá quen.

Lỗi hay gặp nhất là đổi tên hay gỡ một nút mà quên hướng dẫn đang trỏ tới nó: vùng sáng không hiện, người mới không biết bấm đâu.

## 30. Giao diện: DOM trên canvas

![Màn Nhà, Tướng, chi tiết tướng và Xếp trận](media/man-chinh.webp)

### 30.1 Vì sao chia hai nửa
Game có hai loại hình ảnh với nhu cầu ngược nhau. Trận đấu có hàng chục con rối, hạt và filter thay đổi ở mọi khung hình, nên vẽ bằng PixiJS trên WebGL. Màn quản lý (tướng, túi đồ, cửa hàng, bang) toàn chữ, danh sách cuộn, ô nhập và nút, nên dùng React DOM.

| Việc | DOM | Canvas |
|---|---|---|
| Chữ tiếng Việt, xuống dòng, co chữ | Trình duyệt lo sẵn | Phải tự đo, tự cài font bitmap |
| Danh sách cuộn, ô nhập, bàn phím ảo | Có sẵn | Phải viết lại |
| Kiểm thử tự động | `data-testid`, `aria-*` | Chỉ so ảnh |
| Trăm hạt, filter, con rối nhiều mảnh | Chậm dần theo số phần tử | Hợp |
| Bộ nhớ GPU | Trình duyệt quản lý | Tự quản lý |

Cái giá phải trả là hai cây hiển thị cần khớp nhau. Dự án giữ ranh giới đơn giản: Pixi vẽ sân đấu, DOM phủ lên trên làm HUD, nút, popup. Nút và chữ của menu luôn đặt ở DOM.

### 30.2 Một Application dùng chung
`apps/game/src/battle/host.ts` tạo đúng một `Application` cho trận. Hàm `getApp()` tạo lười ở lần gọi đầu rồi trả lại chính đối tượng đó cho mọi nơi sau này. Tạo lại WebGL context cho từng trận vừa chậm vừa dễ rò bộ nhớ, nhất là trên iOS, nên canvas được gỡ khỏi trang rồi gắn lại chứ không hủy.

Màn trận (`apps/game/src/app/screens/BattleScreen.tsx`) đi theo trình tự này trong một `useEffect`:
1. Gọi `acquireApp()` để giữ app, nhận về hàm nhả.
2. Chờ song song app, ảnh nền trận và tài nguyên của các tướng trong đội hình (`preloadHeroes`).
3. Gắn `app.canvas` vào thẻ chủ, đặt `app.resizeTo` về thẻ đó rồi `app.resize()`.
4. Dựng `BattleView`, thêm một hàm `sync` vào ticker để cập nhật HUD.
5. Khi rời màn: đánh dấu đã hủy, hủy view, nhả app, gỡ canvas.

Bước đánh dấu đã hủy quan trọng: người chơi có thể thoát khi tài nguyên còn đang nạp. Phần mã sau `await` phải kiểm cờ này trước khi đụng vào DOM.

`HeroIdle.tsx` và `IdleCrew.tsx` trong `apps/game/src/app/components` cũng mượn app chung theo cùng cách. Canvas trận có nền đặc, nên cảnh nào cần nền trong suốt thì có app riêng: `apps/game/src/app/home/scene/HomeScene.ts`, `apps/game/src/app/home/HomeCrew.ts`, `apps/game/src/app/components/SummonFx.tsx`. Mini game cũng có app riêng để đóng gói độc lập được.

### 30.3 Khi nào ticker được chạy
Canvas không còn trên trang mà ticker vẫn quay thì máy nóng và tốn pin vô ích. `gateTicker` biến `start` và `stop` của ticker thành "ý muốn" của nơi gọi, còn chạy thật hay không do một hàm quyết định:
```ts
const sync = () => {
  const shown = canvasShown && app.canvas.isConnected;
  if (wanted && !document.hidden && (holders > 0 || shown)) start();
  else stop();
};
t.start = () => { wanted = true; sync(); };
t.stop = () => { wanted = false; sync(); };
```

`holders` là số nơi đang giữ app qua `acquireApp()`. `canvasShown` đến từ `IntersectionObserver`, làm lưới an toàn cho nơi gắn canvas mà quên giữ app. Khi nhả, app chờ 400 ms (`RELEASE_MS`) mới dừng, để chuyển từ màn này sang màn khác không bị dừng rồi chạy lại, và để filter kịp hủy. Nút Tạm dừng của trận chỉ cần gọi `ticker.stop()`: tab ẩn rồi hiện lại cũng không làm trận tự chạy tiếp.

### 30.4 HUD cập nhật mỗi khung
Thanh máu, đồng hồ và nộ đổi liên tục. Gọi `setState` 60 lần mỗi giây sẽ dựng lại cả cây React. Thay vào đó, `sync` gọi thẳng hàm imperative của HUD, ghi vào phần tử đã giữ bằng ref. Hàm `setBar` ở `apps/game/src/app/components/kit.tsx` là mẫu: nó chỉ đổi `transform: scaleX(...)` và bật tắt lớp `is-low`, `is-mid`.

Quy ước chọn cách làm: thứ đổi theo thao tác người chơi thì dùng state React, thứ đổi theo khung hình thì ghi thẳng DOM.

### 30.5 Store zustand
`apps/game/src/app/store.ts` xuất `useGame`, một store duy nhất có `persist`. Nó giữ hai nhóm dữ liệu:
- `state`: tiến độ người chơi (`PlayerState` của `@nxt/core`). Chỉ nhóm này cùng vài mốc hiển thị lực chiến được lưu xuống `localStorage`, lọc bằng `partialize`.
- Trạng thái phiên: màn đang mở, trận đang mở, popup thưởng, thông báo. Tắt game là mất, và như vậy là đúng.

Store không chứa luật kinh tế. Mọi thay đổi tiến độ đi qua lệnh:

| Hàm | Dùng khi | Cách chạy |
|---|---|---|
| `dispatch(cmd)` | Kết quả chỉ phụ thuộc state và giờ | Chạy `apply` ở máy, đổi state ngay, xếp hàng gửi server |
| `dispatchAsync(cmd)` | Lệnh có ngẫu nhiên hoặc cần dữ liệu server | Gửi rồi chờ server, nhận state mới. Không có backend thì chạy cục bộ |

Danh sách lệnh phải chờ server nằm ở `packages/core/src/authority.ts` (`SERVER_RESOLVED`). Gọi `dispatchAsync` cho lệnh thường vẫn được, nó tự rơi về `dispatch`.

Component đọc store bằng selector nhỏ nhất đủ dùng, ví dụ `useGame(s => s.state.items)`. Muốn số đã tính sẵn thì gọi hàm view thuần của core trong `useMemo`, không tính lại luật trong component. Mọi nơi cần giờ dùng `gameNow()`: hàm này cộng độ lệch với đồng hồ server, còn `Date.now()` thì không.

Lệnh bị từ chối mà màn không tự báo thì `apps/game/src/app/cmdError.ts` lo: nếu lệnh đến từ cú chạm vừa rồi và sau 150 ms chưa ai hiện lỗi, một câu thông báo chung sẽ xuất hiện. Nhờ vậy không có nút nào bấm xong mà im lặng.

### 30.6 Điều hướng màn
Không có router theo URL. Màn hiện tại là một chuỗi kiểu `Screen` trong store, còn `apps/game/src/app/App.tsx` là danh sách điều kiện dạng `{screen === 'tower' && <Tower />}`.

Game trên điện thoại hiếm khi cần địa chỉ từng màn, đổi lại được kiểu chặt (gõ sai tên màn là lỗi biên dịch) và không phải giữ URL khớp với state. Deep link vẫn có nhưng đi đường riêng ở `apps/game/src/platform/app-native.ts`, dạng `nxt://<màn>` với danh sách màn được phép là `LINK_SCREENS`.

Nút Về của mỗi màn dựa vào `backTo`, hoặc tab gốc vừa rời (`tabFrom`). Các màn gốc trên thanh đáy được khai ở `ROOT_SCREENS`, và `rootBackOf` ngăn hai màn gốc trỏ Về vào nhau thành vòng lặp. Trên web, phím Escape đi cùng đường với nút Back của Android.

### 30.7 ScreenShell
`apps/game/src/app/components/ScreenShell.tsx` là khung chung cho màn con: hàng tiền tệ ở đỉnh, tiêu đề, thân tự cuộn, và dock đáy chứa nút Về, tab con, nút hành động chính. Nút đặt ở đáy vì tay cầm máy một tay với tới dễ hơn góc trên.

| Prop | Việc |
|---|---|
| `title`, `right` | Tiêu đề và phần tử nhỏ bên phải nó |
| `show` | Loại tiền hiện ở đỉnh |
| `backTo`, `onBack`, `noBack` | Đường về |
| `tabs`, `tab`, `onTab` | Tab con; từ 4 tab bố cục gọn lại, từ 6 tab hàng tab cuộn ngang |
| `action`, `actionRow` | Nút chính trong dock, hoặc cả hàng nút phía trên dock |
| `scroll` | Đặt `false` khi màn tự quản cuộn |
| `ambient` | `none`, `mist` (sương mỏng) hoặc `season` (thêm hạt theo mùa) |

Đổi tab, đổi màn được diễn bởi `apps/game/src/app/components/motion/ScreenTransition.tsx`: giữa các tab gốc là vệt mực quét 200 ms, vào màn con là trượt nhẹ 180 ms. Nó dùng Web Animations trong `useLayoutEffect`, không làm React dựng lại gì.

### 30.8 Nạp lười với lazyScreen
Màn hay mở nằm trong bundle chính, phần còn lại tách chunk. `React.lazy` thuần có một điểm khó chịu: dù chunk đã về, lần dựng đầu vẫn qua `Suspense` nên màn nháy. `lazyScreen` giải quyết bằng cách nhớ component đã nạp:
```tsx
function lazyScreen<M>(load: () => Promise<M>, pick: (m: M) => ComponentType): Lazy {
  let comp: ComponentType | null = null;
  let p: Promise<ComponentType> | null = null;
  const get = () => (p ??= importRetry(load).then(m => (comp = pick(m)), e => { p = null; throw e; }));
  const Screen = () => {
    const [C] = useState<ComponentType>(() => comp ?? lazy(() => get().then(c => ({ default: c }))));
    return <C />;
  };
  return Object.assign(Screen, { preload: () => get().catch(() => undefined) });
}
```

`importRetry` thử lại sau 600 ms. Nếu chunk vẫn lỗi, thường là vì vừa có bản mới và file cũ đã biến mất, trang tự tải lại một lần. Dấu trong `sessionStorage` chặn vòng tải lại vô tận. Khi máy rảnh, App gọi `.preload()` lần lượt cho các màn hay mở tiếp theo. Khung chờ chỉ hiện sau 250 ms nên màn về nhanh thì không ai thấy nó.

### 30.9 Popup và lớp phủ
App dựng các lớp phủ toàn cục sau phần màn: thưởng (`RewardPopup`), chi tiết vật phẩm, mở khóa tính năng, trạng thái mạng, cập nhật bản mới, hướng dẫn. Popup nhận thưởng đọc `reward` trong store, nên nơi nào cũng chỉ cần gọi `showReward(...)`.

Popup riêng của một màn thì dùng `Modal` và `Dialog` trong `kit.tsx`. `Modal` phủ tuyệt đối trong khung app, không dùng portal ra `body`, vì khung app rộng tối đa 480 px và popup phải nằm trong đó.

### 30.10 Lỗi hay gặp
- **Texture biến mất sau khi quay lại từ nền.** Hệ điều hành có thể thu hồi WebGL context. Pixi tự nạp lại texture có ảnh gốc, nhưng texture nướng bằng `generateTexture` về rỗng. Đăng ký `onContextRestored(fn)` để xóa cache và nướng lại.
- **Lỗi đọc `clear` của null ở trận sau khi đóng một cảnh Pixi khác.** Gọi `destroy(true)` trên app phụ sẽ xả luôn bộ đệm dùng chung giữa các renderer. Hãy hủy bằng `destroy({ removeView: true })`. `keepGlobalPools()` là lớp bảo vệ thêm.
- **Chữ trong trận ra ô vuông.** Font bitmap được cài sau khi font web nạp xong, với bộ ký tự gom từ dữ liệu và `STATIC_TEXT` trong `host.ts`. Thêm chữ cố định mới thì thêm vào đó.
- **Cả app bị đẩy lệch ngang.** `scrollIntoView` cuộn được cả phần tử có `overflow: hidden`. Khung app dùng `overflow-clip` để chặn hẳn.

## 31. Hệ thiết kế Sơn Thủy

### 31.1 Hướng hình ảnh
Giao diện theo tranh thủy mặc: nền mực đêm, chữ ngà, nhấn bằng ngọc bích, son và kim nhũ. Nhân vật là chibi viền đen dày, màu đậm hơn nền. Đánh đổi có chủ ý: khung và nền trầm để nhân vật và nút chính nổi lên, đổi lại các màu trạng thái phải được chọn kỹ cho đủ tương phản.

### 31.2 Token màu
Token khai trong khối `@theme static` của Tailwind 4 ở đầu `apps/game/src/app/styles.css`. Từ khóa `static` buộc mọi biến được xuất ra `:root`, kể cả biến chưa lớp nào dùng, vì nhiều chỗ đọc chúng bằng `var(--color-...)` trong style inline.

| Nhóm | Token | Dùng cho |
|---|---|---|
| Nền | `ink` #0e1413, `night` #162020, `panel` #1b2625, `panel-2`, `panel-3`, `line` | Nền màn, khung, viền |
| Giấy | `paper` #eef1ea, `paper-2`, `paper-3`, `inkbrown`, `cream` | Mặt giấy và chữ trên nó |
| Nhấn | `gold` #d8bb72, `son` #c8402c, `ngoc` #4fb394, `man` #8f8bc0 | Thưởng, vào trận, xác nhận, phụ |
| Trạng thái | `muted` #9db0a8, `win` #6fb46a, `lose` #d0503c | Chữ phụ, thắng, thua |
| Phe | `tamquoc`, `giangho`, `luongson`, `thanma`, `datviet` | Viền, huy hiệu phe |
| Bậc | `r` #5aa392, `sr` #9a72c0, `ssr` #e5b142, `ur` #d0609e | Khung thẻ, tên bậc |

Màu phe có hai bộ. Bộ trong CSS trầm để hợp giao diện, bộ trong `packages/data/src/factions.json` sáng hơn để tô hiệu ứng trong trận. Bậc UR dùng dải bảy sắc `--grad-ur` thay vì một màu phẳng.

### 31.3 Font

| Biến | Font | Dùng cho | Giấy phép kèm theo |
|---|---|---|---|
| `--font-sans`, `--font-display` | Baloo 2 | Chữ thân, số | `OFL.txt` |
| `--font-brush` | Protest Riot | Tiêu đề | `OFL-Protest.txt` |
| `--font-brush-xl` | Protest Revolution | Chữ rất to, từ 32 px | `OFL-Protest.txt` |
| `--font-callig` | Smooch | Nhãn ngắn, từ 14 px | `OFL-Smooch.txt` |

Tất cả nằm trong `apps/game/public/ui/fonts`, theo SIL Open Font License 1.1. Phát hành lại thì giữ nguyên các file giấy phép này. Font được cắt theo `unicode-range` nên máy chỉ tải phần Latin và tiếng Việt cần dùng.

Chữ Việt có dấu chồng (Ế, Ộ, Ữ) cao hơn chữ Latin. Lớp `title-brush` đặt `line-height: 1.25` vì lý do đó. Đặt thấp hơn là dấu bị cắt. Khi chọn font mới, kiểm trước xem font có đủ ký tự tiếng Việt không.

### 31.4 Họ nút
Nút không chọn theo màu mà theo tác vụ. Người chơi học một lần: thấy tấm vàng là có thưởng để nhận. Tất cả ở `apps/game/src/app/components/GameButtons.tsx`.

| Component | Nghĩa |
|---|---|
| `SealButton` | Hành động lớn nhất của màn, như vào trận. Mỗi màn tối đa một |
| `JadeButton` | Xác nhận, đồng ý |
| `GoldButton` | Nhận thưởng, mua; có chỗ cho giá |
| `StoneButton` | Phụ, hủy |
| `BackButton`, `CloseButton` | Về, đóng |
| `KnobButton`, `IconTile`, `FilterCoin` | Icon tròn, ô icon, đồng lọc |

Mặt nút là ảnh trong `apps/game/public/ui/buttons`. Mỗi nút gồm một lớp mặt và một lớp chữ:
```css
.gb-face {
  border-image-source: var(--img);
  border-image-slice: 0 var(--sr) 0 var(--sl) fill;
  border-image-repeat: stretch;
}
```

Đây là ba mảnh ngang: hai đầu giữ nguyên tỉ lệ, khúc giữa kéo giãn. Chữ chỉ được nằm trong khúc giữa nhờ lề tính từ `--capL` và `--capR`. Ảnh nguồn của một nút cần đạt: cao 128 px, hai đầu có hoa văn, khúc giữa đều màu theo chiều ngang để kéo không lộ, nền trong suốt.

`Button` trong `kit.tsx` là lối viết tắt, ánh xạ `tone` sang các họ trên. Màn mới nên gọi thẳng họ nút.

### 31.5 Khung chín mảnh
Khi phần tử co giãn cả hai chiều thì cần chín mảnh: bốn góc giữ nguyên, bốn cạnh giãn một chiều, tâm giãn hai chiều. CSS có sẵn việc này:
```css
border-width: 8px 8px 22px;
border-image: var(--img) 18 18 50 fill / 8px 8px 22px stretch;
```

Đoạn trên là nút cờ `.gb-co` trong `game-buttons.css`. Số trong `slice` tính theo pixel ảnh nguồn, số sau dấu gạch chéo là bề dày trên màn hình. Khung panel thường không cần ảnh, chỉ dùng gradient, viền CSS và góc mây SVG trong `apps/game/public/ui/kit`.

### 31.6 Icon và chữ tự co
`GameIcon` lấy ảnh `apps/game/public/ui/icons/<id>.webp`. Danh sách id hợp lệ là `GAME_ICON_IDS`, và thiếu ảnh thì component hiện chữ nhãn trong ô tròn thay vì ảnh vỡ. Icon chức năng nhỏ (đóng, mũi tên) là SVG.

`FitText` giữ chữ trên một dòng bằng cách giảm cỡ, xuống dòng khi đã chạm cỡ nhỏ nhất, không cắt bằng dấu ba chấm. Đo chữ là việc đắt vì buộc trình duyệt tính layout. Component gom mọi phần tử cần đo vào một đợt: ghi hết cỡ gốc, đọc hết bề rộng, rồi ghi hết cỡ mới. Mọi phần tử chung một `ResizeObserver`, và đo lại khi font nạp xong. Đừng dùng nó cho chữ đổi mỗi khung.

### 31.7 Thẻ tướng, bậc và sao
`apps/game/src/app/rarity.ts` là nơi duy nhất quyết định bậc hiển thị. Độ hiếm (`R`, `SR`, `SSR`, `UR`) và bậc khung là hai chuyện khác nhau:

| `FrameTier` | Điều kiện |
|---|---|
| 0 | Mặc định |
| 1 | Từ 5 sao |
| 2 | Từ 7 sao, hoặc đã thức tỉnh |
| 3 | Từ 10 sao |
| 4 | Tướng UR, SSR đã thăng lên UR, hoặc đã có bậc Siêu Việt |

`HeroCard` có ba cỡ `grid`, `row`, `large`. Kích thước bên trong dùng đơn vị container (`cqw`) nên cùng một component đặt vào ô nào cũng cân. Ảnh nhỏ riêng cho thẻ nằm ở `apps/game/public/ui/card-thumbs` (240x320), để lưới hàng chục tướng không phải giải mã tranh lớn.

`HeroFrame` có hiệu ứng khung động, và có bộ lập lịch chung: tối đa 24 khung (`FX_MAX`) trong tầm nhìn được chạy, bậc cao ưu tiên. `StarRow` vẽ sao bằng SVG trên một hàng, từ 6 ô thì chừa khe nhỏ chia thành 5 và 5, và đọc được bằng trình đọc màn hình qua `aria-label`.

### 31.8 Tranh động từ một ảnh tĩnh
`LivingArt` làm tranh tướng thở và tóc áo lay mà chỉ cần một ảnh. Nó dựng một canvas WebGL nhỏ, lệch tọa độ lấy mẫu theo hai lớp nhiễu, với trọng số lớn ở vùng được phép lay. `LivingSplash` làm việc tương tự cho nhân vật đã tách nền, có ảnh trọng số riêng.

Yêu cầu kỹ thuật với ảnh của `LivingSplash`:
- `apps/game/public/ui/splash/idle/<id>.webp`, 640x960, nền trong suốt, bàn chân ở khoảng y 948.
- `<id>_w.webp`, ảnh xám: sáng là lay nhiều, tối là đứng yên. Mặt và vũ khí nên tối.

Trình duyệt giới hạn số WebGL context cùng sống, nên `LIVING_ART_MAX_LIVE` là 4. Vượt mức thì hiện ảnh tĩnh. Ảnh tĩnh luôn nằm dưới canvas nên WebGL hỏng cũng không ai thấy ô trống. Khi gỡ, mã xóa texture rồi gọi `loseContext()` để trả context ngay, không chờ bộ gom rác.

Trong lưới thẻ, `heroCardLive.ts` chọn ba thẻ hiện rõ nhất cho tranh động, chọn lại khi cuộn đứng yên 260 ms. Các thẻ khác thở bằng CSS.

### 31.9 Chuyển động dùng chung
`apps/game/src/app/components/motion` gom các chuyển động nhỏ: gợn mực khi chạm, hạt khói, vệt sáng, sương, chữ hiện như quét cọ, vật phẩm bay về ô tiền (`flyTo`). Phần lớn là lớp CSS gắn thêm (`fx-breathe`, `fx-shine`, `fx-mist`, `fx-brush-in`, `fx-sway`).

Ba luật cho mọi chuyển động mới:
1. Chỉ động vào `transform` và `opacity`.
2. Ra khỏi tầm nhìn thì dừng (`pauseOffscreen`).
3. Dừng hẳn khi thẻ `html` có lớp `motion-off`, và trạng thái dừng phải là trạng thái cuối đọc được, không phải trạng thái đầu trong suốt.

`flyTo` tìm đích bằng thuộc tính `data-fly-target`. Ô tiền mới muốn nhận hiệu ứng thì gắn thuộc tính này.

### 31.10 Màn Nhà
Màn Nhà là một bản đồ dọc dài hơn màn hình, chia hai phần:
- `apps/game/src/app/home/HomeMap.tsx` (DOM): khung cuộn gốc của trình duyệt, biển tên, chấm đỏ, vùng chạm.
- `apps/game/src/app/home/scene/HomeScene.ts` (Pixi): vẽ đất, bóng, công trình, sương, ánh đèn, khói, hạt mùa.

Canvas chỉ to bằng khung nhìn và dính tại chỗ, còn nội dung trong nó dời theo `scrollTop`. Làm vậy vì canvas dài bằng cả bản đồ sẽ tốn bộ nhớ và vượt giới hạn cỡ texture ở máy yếu. Vật ngoài khung nhìn quá 120 px thì không vẽ.

Các lớp xếp theo thứ tự đất, bóng, công trình, sương, sáng, hiệu ứng và cùng cuộn một tốc độ. Cảm giác sâu đến từ bóng, sương và bộ lọc màu theo mùa, giờ, không phải từ parallax. Parallax thật dùng ở hai chỗ khác: tranh, sương, tên ở `apps/game/src/app/screens/Summon.tsx` trôi lệch nhau khi vuốt, và lớp tiền cảnh trong `apps/game/src/battle/stage/Stage.ts`.

Vị trí nằm trong `apps/game/public/ui/home/map.json`, tính theo phần trăm nên đổi cỡ tranh không phải sửa số. Mỗi công trình có danh sách `parts` động: cờ, khói, ánh đèn, nước, vật xoay. Thêm một công trình:
1. Đặt ảnh nền trong suốt vào `apps/game/public/ui/home/b`, đáy ảnh là chân công trình.
2. Thêm mục trong `buildings` của `map.json`, gắn vào một ô `plots` còn trống.
3. Khai công trình (tính năng khóa, khóa chữ, màn đích) ở `apps/game/src/app/home/buildings.ts`, thêm tên vào `packages/data/src/text/home.vi.json`.
4. Nối lối mở trong hàm `openBuilding` của `apps/game/src/app/screens/Home.tsx`.

### 31.11 Bản đồ chương
`apps/game/src/app/components/ChapterWorld.tsx` vẽ mỗi chương thành một tranh `apps/game/public/ui/world/chNN.webp` 780x1040. 30 ải gộp thành 10 mốc: trại, hai mốc boss nhỏ (thứ 4 và 7) và boss cuối. Tọa độ ở `packages/data/src/campaign_world.json`.

Đặt mốc bằng mắt nhanh hơn gõ số. Trang `apps/game/src/ui-lab/world.html` cho kéo mốc trên tranh rồi xuất JSON, và `node tools/world/apply.mjs <file.json> --dry` kiểm trước khi ghi: đủ 10 mốc, tọa độ từ 0 đến 100.

### 31.12 Hoạt cảnh chiêu mộ
`apps/game/src/app/components/SummonReveal.tsx` diễn kết quả bằng DOM, SVG filter và tranh động. Thẻ thường hiện dần như ảnh trong chậu rửa. Thẻ SSR và UR úp lại, cháy viền, chờ người chơi chạm mới lộ. `SummonFx.tsx` thêm phần Pixi trên nền trong suốt.

Kết quả đã được quyết định trước khi diễn: lệnh `gacha_pull` về rồi hoạt cảnh mới bắt đầu. Vì thế tua nhanh hay tắt máy giữa chừng không làm mất gì. Giảm chuyển động thì nhảy thẳng tới trạng thái cuối.

Thư mục `apps/game/src/summon` là một bản dựng bằng Pixi của cùng ý tưởng, hiện dùng cho trang thử và bộ đo hiệu năng. Đọc nó để xem cách nướng nhãn thành texture nhằm giảm draw call.

### 31.13 Thêm một màn mới
Ví dụ màn `library`:
1. **Tên màn.** Thêm `'library'` vào kiểu `Screen` trong `apps/game/src/app/store.ts`.
2. **Dữ liệu và luật.** Viết view thuần và lệnh trong `packages/core/src/features`, đăng ký ở `index.ts` của thư mục đó.
3. **Chữ.** Tạo `packages/data/src/text/library.vi.json`.
4. **Component.** Tạo `apps/game/src/app/screens/Library.tsx`:
```tsx
export function Library() {
  const state = useGame(s => s.state);
  const view = useMemo(() => libraryView(state, { now: gameNow() }), [state]);
  return (
    <ScreenShell title={t('library.title')} testId="library"
      action={<GoldButton disabled={!view.canClaim} onClick={claim}>{t('library.claim')}</GoldButton>}>
      {view.rows.map(r => <Row key={r.id} {...r} />)}
    </ScreenShell>
  );
}
```

5. **Gắn vào App.** Khai bằng `lazyScreen(() => import('./screens/Library'), m => m.Library)`, thêm dòng `{screen === 'library' && <Library />}`.
6. **Lối vào.** Một công trình ở Nhà, một thẻ trong `Modes.tsx`, hoặc nút ở màn khác.
7. **Mở khóa.** Thêm id vào `FeatureId` ở `packages/data/src/unlocks.ts` và ải mở vào `unlocks.json`.
8. **Chấm đỏ.** Thêm cờ vào `apps/game/src/app/redDots.ts`, tính bằng chính view ở bước 2.
9. **Tùy chọn.** Thêm vào `PREFETCH` nếu hay mở, thêm vào `LINK_SCREENS` nếu mở từ thông báo đẩy.

### 31.14 Lỗi hay gặp
- Hai nút lớn nhất trong một màn: người chơi không biết bấm đâu. Hạ một nút xuống `JadeButton`.
- Thêm hiệu ứng bằng `::before` trong khi lớp khác đã chiếm nó. `fx-mist` dùng `::before`, `fx-breathe` và `fx-shine` đều dùng `::after`, nên hai lớp sau không đặt chung một phần tử.
- Màu viết thẳng trong component. Đổi giao diện về sau sẽ sót. Luôn đi qua token.

## 32. Mini game

### 32.1 Rút chốt
`apps/game/src/minigame` là trò rút chốt: kéo chốt để vàng hoặc quân chảy tới tướng, tránh dung nham và quái. Nó tách khỏi game chính, chỉ dùng chung con rối, nên đóng gói riêng được.

| File | Vai trò |
|---|---|
| `types.ts` | Định dạng một màn |
| `physics.ts` | Mô phỏng hạt |
| `game.ts` | Luật thắng thua, không đụng tới Pixi |
| `view.ts`, `ui.ts` | Vẽ bằng Pixi, lớp DOM |
| `index.ts` | `createMiniGame(host, opts)`, trả về `goto`, `restart`, `destroy` |
| `MiniGame.tsx` | Vỏ React |

### 32.2 Vật lý tất định
Một engine vật lý thông dụng làm được việc này, nhưng nặng cho bản chơi thử và khó đảm bảo mọi máy ra cùng kết quả. Dự án viết bộ mô phỏng nhỏ kiểu position based dynamics: hạt bán kính 6, bốn bước con mỗi khung, lưới băm để tìm hàng xóm, dữ liệu trong `Float32Array` nên không cấp phát khi chạy. Tường và chốt là hình con nhộng. Nước gặp dung nham thì cả hai hóa đá.

Bước thời gian cố định 1/60 giây, mỗi khung hình chạy tối đa ba bước. `game.ts` dùng `Math.sqrt` thay `Math.hypot`, vì `Math.hypot` có thể lệch vài bit giữa các engine JavaScript và độ lệch đó khuếch đại dần.

Tính tất định là nền của cả hệ thống: nhờ nó, công cụ chạy ngoài trình duyệt biết trước thứ tự rút nào thắng.

### 32.3 Viết một màn bằng tay
Mỗi màn là một file JSON trong `apps/game/src/minigame/levels`, hệ tọa độ 375x812, gốc trên trái. Các phần chính:
- `goal`: loại hạt cần đưa tới và số lượng.
- `hero.room`: vùng tính là tới nơi.
- `walls`: các đường gấp khúc.
- `pins`: mỗi chốt có đầu `a` (tay cầm) và `b`; chốt trượt theo hướng từ `b` sang `a`.
- `fills`: vùng rải hạt.
- `solution`: thứ tự rút đúng.
- `adDemo`: thứ tự rút sai cho cảnh chơi mẫu, có thể bỏ trống.

Kiểm bằng cách đứng trong `apps/game` rồi chạy:
```bash
node src/minigame/check-levels.mjs 03
```

Tham số là `id` ghi trong file, bỏ trống thì kiểm mọi màn. Lời giải phải thắng, `adDemo` phải thua, và công cụ liệt kê mọi thứ tự thắng. Màn có quá nhiều thứ tự thắng là màn không cần nghĩ.

### 32.4 Bộ sinh màn
`gen/generate.ts` dựng màn từ một seed theo ba họ bố cục, rồi chấm từng màn bằng mô phỏng thật. Màn được nhận khi:
1. Thử mọi hoán vị, tỉ lệ thắng không quá 0,35.
2. Với màn từ ba chốt, rút lần lượt từ trên xuống hoặc theo thứ tự id phải thua.
3. Rút nhanh, không chờ hạt lắng, vẫn cho cùng tập thứ tự thắng.
4. Chạy lại ra đúng kết quả cũ.

Điều kiện 3 loại các màn chỉ thắng nhờ canh thời điểm. Kho hiện có 90 màn: 30 màn hai chốt, 36 màn ba chốt, 24 màn bốn chốt. `run-gen.mjs` chia việc cho nhiều tiến trình con và xuất hai file:
- `apps/game/src/minigame/pool/pool.json`: đủ hình học, cho client.
- `packages/data/src/pinpull_pool.json`: chỉ id, bậc, chốt và các thứ tự thắng, cho server.

Server không chạy vật lý. Client gửi lệnh `pinpull_win` kèm thứ tự đã rút, server tra xem nó có trong danh sách thắng của màn hôm nay không (`packages/core/src/reducers/pinpull.ts`). Sinh lại kho thì phải phát hành cả hai file cùng lúc.

### 32.5 Trò trong sự kiện
Ba trò dùng chung khung lượt chơi ở `packages/core/src/features/event-game.ts`: lượt ban đầu, lượt kiếm từ hoạt động trong ngày có trần, lượt mua.

| Trò | File luật | Điểm đáng xem |
|---|---|---|
| Lô Tô | `loto.ts` | Tờ 5x5 dựng lại từ seed nên không lưu vào save; gọi số trượt lâu thì được số có ích |
| Cá Ngựa | `ca-ngua.ts` | Bàn 40 ô, xúc xắc do server tung, client chỉ diễn lại |
| Ghép Tranh | `ghep-tranh.ts` | 4 bức, mỗi bức 9 mảnh; xin và tặng mảnh giữa người chơi nên cần mạng |

Màn `apps/game/src/app/screens/EventGame.tsx` tra bảng `GAMES` theo loại trò rồi dựng component trong `apps/game/src/app/components/event-game`. `HorseGame` là mẫu tốt cho cách diễn kết quả server: lưu vị trí cũ, nhận vị trí mới, đi từng ô mỗi 150 ms, và bỏ diễn khi giảm chuyển động.

Thêm một trò:
1. Thêm loại vào `EVENT_GAME_KINDS`, số liệu vào `packages/data/src/event_games.json`.
2. Viết luật thành một `FeatureModule` trong `packages/core/src/features`, đăng ký ở `index.ts`.
3. Lệnh có ngẫu nhiên thì thêm tên vào `SERVER_RESOLVED`.
4. Viết component, thêm vào `GAMES`.
5. Thêm kiểm tra dữ liệu ở `packages/data/src/event_games.ts`.

### 32.6 Bản chơi thử độc lập
`vite.playable.config.ts` đóng gói riêng trò rút chốt thành trang tĩnh cho mạng quảng cáo hoặc trang giới thiệu:
```bash
cd apps/game
npx vite build --config src/minigame/vite.playable.config.ts
```

Kết quả ở `apps/game/dist-playable`, đường dẫn tương đối, không service worker, chỉ kèm ba con rối. Chế độ `playable` có thêm nút dẫn tới cửa hàng, gọi `mraid.open` khi chạy trong khung quảng cáo. Mỗi mạng quảng cáo có giới hạn dung lượng và quy cách riêng, cần đối chiếu trước khi nộp.

## 33. Hiệu năng tổng thể
Số liệu trong chương này lấy từ hằng số và ghi chú trong mã. Chúng cho biết bậc độ lớn, không phải cam kết cho máy của bạn.

### 33.1 Lần tải đầu
`apps/game/src/assets/preload.ts` chia tài nguyên theo thời điểm cần:
1. **Chặn màn tải:** font, ảnh khung, các manifest, bản đồ màn Nhà. Tiến độ tính theo số file thật.
2. **Khi rảnh:** mã trận, các màn hay mở, qua `whenIdle`. Safari không có `requestIdleCallback` nên hàm có đường dự phòng bằng `setTimeout`.
3. **Khi cần:** rối và gói hiệu ứng của đúng đội hình sắp đánh, qua `battleHeroIds` và `preloadHeroes`. Danh sách gồm cả đơn vị được triệu hồi giữa trận và skin đang mặc.

`apps/game/src/assets/battleArt.ts` hoãn ảnh dùng chung của trận tới trận đầu. Trước đó màn Nhà phải kéo chừng 1,5 MB chưa dùng tới.

Một lỗi khó thấy: nạp trước bằng `Image` thường rồi Pixi nạp lại với CORS làm trình duyệt tải hai lần. Nạp trước phải dùng đúng kiểu yêu cầu mà nơi dùng sẽ gọi.

### 33.2 Đường dẫn và cache
Mọi đường dẫn ảnh đi qua `assetUrl` trong `apps/game/src/assets/url.ts`. Khi build, `apps/game/build/assets.ts` gắn 10 ký tự băm nội dung vào tên file, nên CDN và trình duyệt được phép giữ mãi. Đặt `VITE_ASSET_BASE` thì ảnh lấy từ tên miền tài nguyên riêng, ví dụ `https://assets.game.example.com`.

Service worker (`apps/game/build/pwa.ts`) lưu sẵn mã, font và khung giao diện, còn ảnh thì lưu khi đã xem. API không bao giờ vào cache. Bản mới chờ người chơi đồng ý mới thay, để không tải lại trang giữa trận.

### 33.3 Đếm tham chiếu và LRU cho texture
`Assets.unload` của Pixi hủy texture ngay, kể cả khi còn sprite đang vẽ nó. Không trả thì RAM phình dần, trả bừa thì hình đen. `RefLru` trong `apps/game/src/assets/refLru.ts` giữ sổ:
```ts
victims(cap: number, protect: ReadonlySet<string> = new Set()): string[] {
  let extra = this.idle() - cap;
  const out: string[] = [];
  for (const k of this.order.keys()) {
    if (extra <= 0) break;
    if (this.refs.get(k) !== 0 || protect.has(k)) continue;
    out.push(k);
    extra--;
  }
  return out;
}
```

Lớp này là logic thuần nên có test mà không cần WebGL. Hàm chỉ chọn nạn nhân, việc trả do nơi gọi làm. Chính sách theo loại tài nguyên:

| Tài nguyên | Giữ lại | File |
|---|---|---|
| Rối không còn ai dùng | 24 bộ (`KEEP_IDLE_RIGS`), mỗi atlas 512x1024 chừng 2 MB GPU | `apps/game/src/battle/puppet/rigs.ts` |
| Gói hiệu ứng | Của 3 trận gần nhất (`KEEP_BATTLES`) | `apps/game/src/battle/vfx/packs.ts` |
| Nền trận | 3 ảnh (`KEEP_BGS`), mỗi ảnh chừng 3,7 MB GPU | `apps/game/src/battle/host.ts` |

Rối vừa được yêu cầu trong 15 giây gần đây cũng không bị trả, vì nơi gọi thường nạp xong mới dựng.

### 33.4 Chất lượng tự điều chỉnh
`apps/game/src/battle/perf.ts` đo thời gian khung và đổi bậc khi người chơi chọn chất lượng Tự động:

| Bậc | Cắt gì |
|---|---|
| 0 | Không cắt |
| 1 | Độ phân giải tối đa 1,5 |
| 2 | Thêm: tắt filter toàn màn |
| 3 | Thêm: độ phân giải 1 |

Phân vị 95 vượt 20 ms trong 2 giây thì hạ một bậc. Muốn nâng lại phải giữ dưới 17,5 ms suốt 12 giây. Hai ngưỡng cách nhau, cộng thời gian nghỉ 20 giây và khóa khi vừa nâng đã phải hạ, để hình không nhấp nháy giữa hai bậc. Bậc cuối được lưu cho phiên sau.

`apps/game/src/battle/bloomBudget.ts` xử lý một trường hợp riêng: chiêu dồn dập làm bloom gần như luôn bật. Bộ này cho bloom sáng tối đa 500 ms rồi nghỉ 1 giây, nên phần thời gian có bloom không quá một phần ba. Mắt vẫn thấy chớp ở mỗi đợt chiêu.

### 33.5 Hiệu ứng nền
`apps/game/src/ambient` vẽ lá, tuyết, đom đóm bằng hai cách. Số đo ghi trong mã, trên màn hình 72 Hz: 30 hạt DOM chạy 71 khung mỗi giây; 100 hạt thì DOM còn 63, Pixi giữ 72; 375 hạt thì DOM còn 41, Pixi 70.

Dưới trăm hạt, DOM đủ tốt và không tốn thêm một WebGL context. Trên mức đó thì chuyển sang Pixi. Chất lượng Tự động giảm số hạt còn 0,75, chất lượng Thấp không có hạt.

### 33.6 Giảm dựng lại React
- Selector zustand trả về giá trị nhỏ và ổn định. Đừng trả về object mới trong selector.
- Thứ thay đổi theo khung ghi thẳng DOM (mục 30.4).
- Gợn chạm, vật phẩm bay, chuyển màn nằm ngoài React.
- Một `ResizeObserver`, một `IntersectionObserver` dùng chung thay vì mỗi thẻ một cái.
- Danh sách tính từ `state.heroes` bọc trong `useMemo` với đúng nhánh state nó đọc.

### 33.7 Đo
`tools/perf/run.mjs` mở trang `apps/game/perf.html` trong trình duyệt không giao diện, giảm tốc CPU để giả lập điện thoại, chạy ba cảnh `battle`, `defense`, `gacha` và in thống kê. Cần cài `playwright-core` và chạy sẵn máy chủ phục vụ trang đó (đổi địa chỉ bằng `--url`), hoặc trỏ `--dist` tới một bản build.

```bash
node tools/perf/run.mjs --scenes battle,defense --cpu 4 --dpr 2 --repeat 3 --md ket-qua.md
```

Cách làm để số tin được:
1. Đo trên bản build, không phải máy chủ phát triển. `tools/perf/vite.perf.config.mts` tạo bản build cho việc này.
2. Lặp nhiều lần, so phân vị 95 chứ không so trung bình.
3. Bật tắt đúng một thay đổi bằng tham số, ví dụ `?bloomcap=0`, trong cùng một bản build.
4. Dùng `--profile` rồi `tools/perf/top.mjs` để xem hàm nào tốn nhất.
5. Kết luận cuối vẫn phải dựa vào máy thật. Giảm tốc CPU không mô phỏng được GPU yếu.

Khi chơi thử, thêm `?debug=1` để hiện bảng số trong trận.

### 33.8 Luật rút ra
1. Dừng thứ không nhìn thấy: ticker, vòng lặp WebGL, keyframes.
2. Đặt trần cho mọi thứ nhân lên theo số lượng: context, khung động, hạt, filter.
3. Đỉnh draw call quan trọng hơn trung bình. Mục tiêu trong trận là khoảng 30; mỗi con rối gói trong một atlas để chỉ tốn một lần vẽ.
4. Biên dịch shader lần đầu có thể mất từ 20 đến 100 ms. Làm nóng lúc nạp, đừng để rơi vào cú chiêu đầu tiên.
5. Việc nặng CPU đưa sang worker. Bộ âm thanh sinh bằng mã làm như vậy (`apps/game/src/audio/cache.ts`).
6. Mỗi hiệu ứng có trạng thái dự phòng tĩnh nhìn vẫn ổn.

## 34. Đa ngôn ngữ, khả năng tiếp cận và thiết bị

### 34.1 Khung đa ngôn ngữ
`apps/game/src/i18n/index.ts` có hàm `t(key, vars)`. Đoạn đầu của khóa là tên file, phần sau là đường đi trong cây JSON:
```ts
t('home.buildings.tower.name');
t('library.left', { n: 3 });   // "Còn {n} lượt"
```

File chữ nằm ở `packages/data/src/text`, tên dạng `<file>.vi.json`. Thêm tiếng Anh là đặt `<file>.en.json` cạnh đó với cùng cây khóa. Khóa thiếu rơi về tiếng Việt, rồi về chính tên khóa, nên dịch dần từng file được.

Hiện trạng cần biết trước khi dịch:
- Mới có tiếng Việt.
- `setLang` đã viết nhưng chưa nối với `settings.lang`. Màn Cài đặt ghi lựa chọn vào save, khung chữ chưa đọc nó.
- Nhiều màn còn viết chữ thẳng trong JSX. `node tools/i18n/scan.mjs --summary` đếm được 3286 chuỗi trong 148 file dưới `apps/game/src/app`.
- Tên tướng, mô tả chiêu, tên vật phẩm nằm trong dữ liệu nội dung, không trong `text/`.

### 34.2 Dời chữ cứng sang file chữ
1. Chạy `node tools/i18n/scan.mjs <thư mục>` để lấy danh sách.
2. Tạo hoặc mở file chữ của màn, đặt khóa theo vai trò (`claim`, `emptyHint`), không theo nội dung câu.
3. Thay bằng `t()`. Câu có số thì dùng `{n}`, không nối chuỗi: thứ tự từ khác nhau giữa các ngôn ngữ.
4. Dùng `hasKey` trong test để bắt khóa thiếu.

`fmt` và `short` trong `kit.tsx` đang cố định định dạng số Việt Nam. Thêm ngôn ngữ thì hai hàm này cũng phải đọc ngôn ngữ hiện tại.

### 34.3 Giảm chuyển động
Ba nguồn cùng bật chế độ này: công tắc Giảm chuyển động, chất lượng Thấp, và `prefers-reduced-motion` của hệ điều hành.

| Nơi dùng | Đọc qua |
|---|---|
| CSS | Lớp `motion-off` trên `html`, hoặc media query |
| Component React | `useAttnMotionOff` ở `apps/game/src/app/attn.ts`, `useMotionOff` ở `components/motion` |
| Mã ngoài React | `motionOff`, `watchMotion` ở `apps/game/src/ambient/motion.ts` |

Lưu ý khi viết hiệu ứng vào: nếu trạng thái đầu là `opacity: 0` và keyframes bị tắt, nội dung sẽ vô hình. Đặt trạng thái mặc định là trạng thái cuối, chỉ ẩn bên trong keyframes. Người chơi còn có tùy chọn bỏ hoạt ảnh tuyệt kỹ và tắt rung riêng.

### 34.4 Trình đọc màn hình và bàn phím
Hàng tab dùng `role="tab"`, nút chỉ có icon có `aria-label`, hàng sao đọc thành số, vòng focus màu ngọc hiện khi dùng bàn phím. Phần trong canvas thì trình đọc màn hình không thấy được. Đây là giới hạn của game: trận đấu chưa có bản mô tả bằng chữ thay thế.

`apps/game/index.html` đang tắt phóng to bằng hai ngón để tránh phóng nhầm khi chơi. Bật lại sẽ thân thiện hơn với người mắt kém, nhưng phải thử lại các thao tác kéo thả ở Xếp trận.

### 34.5 Cỡ màn và vùng an toàn
Game chỉ chơi dọc. Khung app rộng tối đa 480 px và nằm giữa, nên trên máy tính bảng hay máy bàn nó là một cột. Đỡ phải thiết kế bố cục ngang, đổi lại màn rộng để trống hai bên.

Trang đặt `viewport-fit=cover` để tranh tràn ra sau tai thỏ, còn nút thì né bằng lớp `safe-top`, `safe-bottom` dựa trên `env(safe-area-inset-*)`. Phần tử nào dính đáy màn mà không qua `ScreenShell` phải tự thêm `safe-bottom`.

Kiểm màn mới tối thiểu ở 360x640 và 390x844, với tên dài nhất và số lớn nhất có thể có.

### 34.6 Lớp nền tảng
Game chạy trên web, PWA, Android và iOS. Thư mục `apps/game/src/platform` che khác biệt sau ba giao diện khai ở `types.ts`:

| Giao diện | Native | Web | Khi thiếu dịch vụ thật |
|---|---|---|---|
| `PurchaseProvider` | `purchase-native.ts` | `purchase-web.ts` | `fake.ts` |
| `AdProvider` | `ads-native.ts` | `ads-web.ts` | `fake.ts` |
| `PushProvider` | `push-native.ts` | `push-web.ts` | Không có thì dùng `noPush` trong `fake.ts` |

`index.ts` chọn bản theo nền tảng. Màn hình chỉ gọi giao diện, không hỏi đang chạy ở đâu. Nhờ có bản giả, bạn chạy và thử được luồng nạp, xem quảng cáo mà không cần tài khoản dịch vụ nào. Luật ở `policy.ts` chặn bản giả trong production.

`app-native.ts` lo màn chờ, deep link và nút Back của Android. Nút Back đóng hộp hỏi thoát trước, rồi lớp phủ trên cùng, sau đó mới lùi màn; trong trận thì mở Tạm dừng. Popup mới phải có nút đóng để Back tìm thấy. Cấu hình vỏ nằm ở `apps/game/capacitor.config.ts`.

## 35. Hướng phát triển thêm
Mỗi mục dưới đây dựa trên thứ đã có trong mã, kèm chỗ bắt đầu và chỗ sẽ vướng.

### 35.1 Thêm một phe
- **Bắt đầu:** `packages/data/src/factions.json`. Mỗi phe có `color` và `beats`; năm phe hiện tại khắc nhau thành một vòng kín.
- **Việc cần làm:** nối phe mới vào vòng khắc, thêm token `--color-<phe>` trong `styles.css`, icon phe vào `GAME_ICON_IDS`, file tướng trong `packages/data/src/heroes`, cộng hưởng trong `faction_synergy.json`, tháp trong `faction_towers.json`, bộ động tác và hiệu ứng tương ứng dưới `apps/game/src/battle`.
- **Chỗ khó:** cân bằng. Chèn phe vào vòng làm đổi quan hệ khắc của hai phe cũ, kéo theo độ khó các ải đã chỉnh. Chạy lại các bộ mô phỏng trong `packages/data/scripts` trước khi chốt. Tìm id của một phe sẵn có trong cả repo để không sót chỗ nào.

### 35.2 Thêm một chế độ chơi
- **Bắt đầu:** `FeatureBattle` trong `packages/core/src/features/types.ts`. Chế độ mới khai ba hàm: `start` kiểm luật và chốt dữ liệu trận, `input` dựng đầu vào cho sim, `settle` trả thưởng.
- **Việc cần làm:** thêm tên vào `FeatureBattleMode` ở `packages/core/src/state.ts`, đăng ký module, gọi `registerFeatureBattle` ở client (`apps/game/src/app/components/featureBattle.ts`) để khai tiêu đề, màn quay về và lời kết quả, rồi thêm thẻ vào `Modes.tsx`. Màn trận và bước server chạy lại trận dùng được ngay.
- **Chỗ khó:** `input` phải dựng ra cùng một trận ở client và server. Mọi thứ có thể đổi sau khi mở trận (đội hình, chỉ số đối thủ) phải được chụp vào `snap` lúc `start`.

### 35.3 Mở đa ngôn ngữ thật
- **Bắt đầu:** gọi `setLang(settings.lang)` lúc khởi động và khi đổi cài đặt, rồi dịch một file chữ nhỏ để thử trọn đường.
- **Chỗ khó:** `t()` không phải hook, nên đổi ngôn ngữ không tự làm React dựng lại. Cách rẻ nhất là đặt `key={lang}` ở gốc app. Sau đó mới tới việc lớn: dời chữ cứng, tách tên và mô tả trong dữ liệu nội dung, nạp ngôn ngữ theo nhu cầu thay cho `eager`, và mẩu hài dựa trên tiếng Việt cần viết lại chứ không dịch thẳng. Ngôn ngữ ngoài bảng Latin cần thêm font cho cả DOM lẫn font bitmap trong trận.

### 35.4 Đổi backend
- **Bắt đầu:** `apps/game/src/net/api.ts` gom các lời gọi mạng, `apps/game/src/net/sync.ts` giữ hàng đợi lệnh. Luật chơi nằm trọn trong `@nxt/core` và `@nxt/sim`, không phụ thuộc Cloudflare.
- **Việc cần làm:** một server Node bất kỳ nhận danh sách lệnh, nạp save, gọi `apply` cho từng lệnh, lưu lại và trả state. Để trống `VITE_API_URL` thì game chạy ngoại tuyến, tiện cho bước đầu.
- **Chỗ khó:** phần nhiều người chơi cùng ghi. Bang, đấu trường, bảng xếp hạng và boss chung dựa vào các đối tượng xử lý tuần tự trong `apps/api/src/objects`. Sang nền khác phải thay bằng khóa hàng, transaction hoặc actor tương đương. Đừng chuyển phần này trước khi phần một người chơi chạy ổn.

### 35.5 Đổi toàn bộ hình ảnh
- **Bắt đầu:** token trong `styles.css` và ảnh nút trong `apps/game/public/ui/buttons`. Chỉ hai thứ này đã đổi phần lớn cảm giác của game. Trang `apps/game/src/ui-lab/buttons.html` và `kit.html` cho xem mọi trạng thái cùng lúc.
- **Việc cần làm tiếp:** giữ nguyên kích thước và điểm neo thì thay ảnh không phải sửa mã. Các chỗ neo cần giữ: khúc giữa của nút, lỗ khung tướng, chân nhân vật, vị trí khớp trong atlas rối.
- **Chỗ khó:** con rối. Tỉ lệ thân khác hẳn thì các động tác chung không còn khớp. Màu hiệu ứng trong trận nằm ở dữ liệu và mã hiệu ứng, không theo token CSS.

### 35.6 Mở rộng mini game
- **Bắt đầu:** thêm một họ bố cục trong `apps/game/src/minigame/gen/generate.ts`. Hàm chấm dùng lại nguyên.
- **Ý mở rộng:** màn do người chơi dựng. Đã có sẵn tính năng ra đề trận pháp (`packages/core/src/features/ugc.ts`) làm mẫu cho luồng gửi, chấm và chia sẻ.
- **Chỗ khó:** server hiện chỉ tra danh sách thứ tự thắng. Màn tự do buộc server phải chạy vật lý, nên cần đo thời gian CPU của một lượt thử mọi hoán vị trước khi hứa điều gì. Thêm loại hạt mới cũng phải sinh lại cả kho, vì thứ tự thắng cũ có thể sai.

### 35.7 Parallax và bản đồ Nhà
- **Bắt đầu:** `HomeScene.ts` đã tách lớp sẵn. Cho lớp sương hoặc một lớp núi xa dời theo một phần của `scrollTop` là có chiều sâu.
- **Chỗ khó:** công trình không được lệch khỏi biển tên và vùng chạm bên DOM. Chỉ lệch các lớp không bấm được, và tắt khi giảm chuyển động.
