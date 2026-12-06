# 02. Hướng Dẫn Sử Dụng / User Guide — Solaris Academy v5.0

> Hướng dẫn thao tác từng bước cho Sa bàn 3D Oxford Cloud Atrium, Giảng đường sống 4 pha (Giáo sư & 4 Sinh viên Khán đài), Trình chấm code AST Zero-Eval, Thẻ nhớ SM-2, Chứng chỉ A4 HMAC-SHA256 và toàn bộ 7 phân khu kỹ thuật.
>
> Step-by-step interactive walkthrough covering the WebGL2 Oxford Cloud Atrium, Living Lecture 4-phase choreography (Professor & 4 Amphitheater Scholars), Zero-Eval AST Grader, FAANG Capacity Sizing Lab, SM-2 Retention Deck, and HMAC-SHA256 A4 Certificates.

---

## 1. Thanh Điều Hướng & Tùy Biến Giao Diện / Header Navigation & Workspace Preferences

Thanh tiêu đề cố định phía trên (`48px` trên máy tính) cung cấp toàn bộ điều khiển chuyển phân khu và cá nhân hóa tức thì:

- **7 Thẻ Phân Khu / 7 Workspace Tabs**:
  1. `Courses` / `Khóa học` — Danh mục 6 lộ trình kỹ sư (54 bài giảng).
  2. `Algorithms` / `Thuật toán` — Phòng mô phỏng từng bước Binary Search, QuickSort & Dijkstra.
  3. `System Sizing` / `Thiết kế HT` — Phòng tính toán định cỡ hệ thống FAANG.
  4. `AST Code` / `Code AST` — Trình chấm code AST Zero-Eval & Bài thi kiến trúc 10 câu.
  5. `SM-2 Deck` / `Ôn SM-2` — Bộ 18 thẻ ghi nhớ lặp lại ngắt quãng SuperMemo-2 (hiển thị số thẻ đến hạn).
  6. `Certificate` / `Chứng chỉ` — Xưởng cấp & xác thực chứng chỉ vector A4 HMAC.
  7. `Tuition` / `Học phí` — Giỏ khóa học, ưu đãi gói tự động, mã giảm giá & mã VietQR Techcombank.
- **Điều khiển góc phải / Right Controls**:
  - **Huy hiệu XP (`LV.x · XP`)**: Tự động cập nhật khi bạn hoàn thành bài học (`+25 XP`), vượt qua bài lab AST (`+150 XP` hoặc thưởng thực hành `+15 XP`), thi quiz kiến trúc hoặc ôn thẻ SM-2.
  - **Đổi ngôn ngữ (`EN / VI`)**: Chuyển tức thì toàn bộ giao diện, nhãn 3D và nội dung giảng dạy giữa Tiếng Anh và Tiếng Việt (lưu vào `localStorage`).
  - **Đổi tiền tệ (`VNĐ / USD`)**: Quy đổi trực tiếp học phí theo tỷ giá chuẩn `25,000 VNĐ / USD`.
  - **Tài Liệu Dự Án (`Docs & Tech`)**: Mở trình đọc 4 tài liệu kỹ thuật tích hợp (tự động tạm dừng WebGL nền về 0% GPU trong lúc đọc).
  - **Phím tắt (`?`)**: Mở bảng chú giải phím tắt Studio.
  - **Đổi giao diện Sáng / Tối**: Chuyển giữa nền giấy da **Warm Oxford Parchment** (`#F5EFE4`) và nền học thuật đêm **Deep Scholarly Indigo** (`#12182B`).

---

## 2. Điều Khiển Sa Bàn 3D Oxford Cloud Atrium / 3D Cloud Atrium Controls

Khu vực trung tâm phía trên hiển thị sa bàn 3D WebGL2 hoạt động liên tục (không bị hủy khởi tạo khi chuyển tab).

### 2.1 Thao Tác Camera & Tương Tác Trực Tiếp / Camera & Direct 3D Interaction
- **Xoay góc nhìn (Orbit)**: Nhấn giữ chuột trái trên khung 3D và kéo để xoay quan sát toàn bộ 4 trạm kiến trúc và khán đài sinh viên.
- **Thu phóng an toàn (Zoom)**: Giữ `Ctrl + Cuộn chuột` hoặc nhấn trực tiếp hai nút `+` / `-` ở góc dưới bên phải khung 3D (cuộn chuột bình thường luôn dành cho việc cuộn trang mượt mà, không gây kẹt trang).
- **Đặt lại góc nhìn (Reset Camera)**: Nhấn nút `R` trên thanh FPS Pill hoặc bấm phím `R` trên bàn phím.
- **Tạm dừng / Chạy mô phỏng (Play / Pause)**: Nhấn nút `Pause` / `Play` trên thanh FPS Pill hoặc bấm phím `Space`.
- **Di chuột & Nhấp trực tiếp trên 3D (3D Hover & Click-to-Scale)**:
  - Di chuột vào bất kỳ trạm nào (`T1 CDN Prisms`, `T2 GW Gates`, `T3 Redis Ring`, `T4 PG Vaults`) để xem thẻ telemetry thời gian thực (số bản sao, % CPU, QPS thực tế, độ trễ đóng góp).
  - Nhấp trực tiếp lên khối 3D hoặc nhấn 4 nút trạm ở cạnh dưới (`T1 CDN`, `T2 GW`, `T3 Redis`, `T4 PG`) để nâng ngay **`+2` bản sao (replicas)** cho tầng đó. Nếu Redis đang bị sập trong kịch bản Stampede, nhấn vào Redis sẽ tự động khôi phục cụm Cache.

### 2.2 Chế Độ Ánh Sáng & Góc Máy Cài Sẵn / Lighting Modes & Camera Presets
- **Chuyển Ánh Sáng (`Noon Clerestory` / `Indigo Atrium`)**: Chuyển đổi tức thì môi trường phản chiếu PMREM IBL, vòm kính Gothic và nhiệt màu đèn giữa ánh sáng đêm học thuật Indigo (`indigo_scholar`) và nắng trưa Bodleian (`clerestory_noon`).
- **4 Góc Máy Chuyên Biệt / 4 Camera View Modes**:
  1. `Atrium` (`Toàn Cảnh`): Góc bao quát toàn bộ 4 trạm phân tán, Khiên AST và Khán đài Giáo sư + 4 Sinh viên.
  2. `Vault Cutaway` (`Mặt Cắt Kho`): Di chuyển sát vào Trạm 4 PostgreSQL và kích hoạt shader `SectionCutawayGLSL` cắt mở lớp vỏ kho dữ liệu viền đồng thau, để lộ 18 đĩa chỉ mục B-Tree NVMe trên 3 trục quay cùng các phiến nhiệt DB bên trong.
  3. `Bus Rail` (`Bus Quang`): Hạ góc máy thấp dọc theo tuyến cáp quang đồng thau để quan sát dòng sóng gói tin xanh lục (Cache Hit) và xanh lam/đỏ (Origin DB).
  4. `Surge + AST Shield` (kích hoạt qua nút **Simulator: 100K Surge + AST Shield**): Đưa lưu lượng lên đỉnh `100K RPS`, tắt Redis tạo hiệu ứng Cache Stampede và bắn đồng thời xung tấn công `__subclasses__` lên Khiên AST 3D.

### 2.3 Bảng Điều Khiển Lưu Lượng, Chaos & Khiên AST / Traffic, Chaos & AST Shield Drawer
1. **Thanh trượt lưu lượng (`Traffic Load: 1K – 100K RPS`)**: Kéo thanh trượt hoặc chọn nhanh 3 mức tải cài sẵn (`5K Normal`, `40K Flash Sale`, `100K Black Friday`) để xem chỉ số `P99 ms`, tỷ lệ rớt `503 %` và tốc độ dòng gói tin 3D biến đổi theo thời gian thực.
2. **Thử nghiệm Chaos Engineering**:
   - Nhấn `Stampede` (`Sập Cache`): Ngắt cụm Redis (`0% hit`), đẩy toàn bộ lưu lượng khuếch đại `1.18x` dội thẳng vào PostgreSQL kèm độ trễ tranh chấp `+780ms` và tia lửa quá tải đỏ (503 Overload Sparks).
   - Nhấn `DB Failover` (`Lỗi DB`): Giả lập mất 1 bản sao PostgreSQL và độ trễ bầu chọn Leader (`+280ms`).
   - Nhấn `Auto-Scale` (`Tự Co Giãn`): Tự động khôi phục Redis (`88% hit`), xóa trạng thái Chaos và tính toán số node tối ưu cho cả 5 tầng sao cho toàn bộ hệ thống trở về mức an toàn (`<= 72%` tải, `0.00%` lỗi 503).
3. **Bắn Thử 4 Đòn Tấn Công Lên Khiên Bảo Mật AST Zero-Eval (`ZERO-EVAL AST SHIELD PROBES`)**:
   - Chọn lần lượt 4 mẫu mã độc: `import os`, `__subclasses__`, `from subprocess` (Python), và `__proto__ / window` (JavaScript).
   - Quan sát sóng xung kích đỏ-chuyển-ngọc lục bảo lan tỏa trên vòm lục giác `AstFirewallShieldGLSL` cùng mã phản hồi xác thực `HTTP 400 · AST_SECURITY_VIOLATION` và dòng chẩn đoán chính xác quy tắc bị chặn.

---

## 3. Điều Khiển Giảng Đường Sống 3D (4 Pha Hoạt Động) / Living Lecture Choreography

Ngay dưới khung 3D là thanh điều khiển **LIVING LECTURE / GIẢNG ĐƯỜNG 3D** (`oxford-living-lecture-bar`), cho phép quan sát tương tác giữa **Giáo sư Oxford**, **4 Sinh viên Khán đài**, **Hologram DNA Quỹ đạo** và **Drone Thư viện** qua 4 pha kịch bản:

| Pha / Phase | Nút Chọn (VI / EN) | Diễn Biến 3D Chi Tiết / Live 3D Choreography |
| :--- | :--- | :--- |
| **Pha 1** | `1. Giảng Bài 3D` / `1. Lecture Brief` | Giáo sư hít thở và vung tay trái hướng về Hologram DNA đang quay êm quanh bục giảng; cả 4 sinh viên ngồi trên 2 cánh khán đài nghiêng nhẹ gõ bài trên laptop phát sáng; Drone tuần tra xoay ống kính vào Hologram. |
| **Pha 2** | `2. Sinh Viên Hỏi Đáp` / `2. Live Q&A` | Sinh viên 1 (cánh trái hàng đầu, áo burgundy) giơ cao cánh tay phải hướng về phía camera; vòng hào quang xanh lục sáng lên quanh bàn học; tia vòng cung telemetry kèm 7 hạt sáng chạy từ bàn sinh viên nối tới bục giảng; Giáo sư xoay đầu & thân mở tay về phía sinh viên; Drone chuyển tiêu điểm sang sinh viên đặt câu hỏi. |
| **Pha 3** | `3. Thí Nghiệm Quỹ Đạo` / `3. Lab Demo` | Mô hình DNA xoắn kép và 3 vòng quỹ đạo phóng đại lên `1.46x`, tăng tốc độ quay lên `2.6x` và mở rộng biên độ vòng (`1.42x`); Giáo sư chỉ đạo năng lượng tối đa; cả 4 sinh viên nghiêng hẳn người về phía trước quan sát thí nghiệm. |
| **Pha 4** | `4. Vinh Danh Học Bổng` / `4. Honors Award` | Vòng nguyệt quế vàng 18 lá kèm màn hào quang vàng tỏa sáng quanh bục giảng trung tâm; Hologram và đèn mắt Drone chuyển sang sắc vàng vinh danh; Giáo sư cùng toàn bộ 4 sinh viên đồng loạt vỗ tay chúc mừng; Drone bay vòng lấy khung toàn cảnh bục trao giải. |

- **Chế độ Tự Động (`Auto-Cycle` / `Tự Động`)**: Mặc định bật, tự động chuyển tuần tự qua 4 pha mỗi **`9.5 giây`**.
- **Chế độ Thủ Công**: Nhấn vào bất kỳ nút pha `1–4` nào để khóa ngay tại pha đó và quan sát kỹ chuyển động khớp nối; nhấn lại nút `Auto-Cycle` để tiếp tục chu trình tự động.

---

## 4. Quy Trình Thực Hành 7 Phân Khu Phòng Lab / Core Workbench Workflows

### 4.1 Sáu Lộ Trình Kỹ Sư (`Courses` / `Khóa học`)
1. Chọn một trong 6 lộ trình (`DN10`, `RC19`, `RAG2`, `SD10`, `TS58`, `SQL9`) để mở rộng danh sách 3 chương / 9 bài giảng.
2. Tích chọn từng bài đã hoàn thành để cộng `+25 XP`, cập nhật chuỗi ngày học liên tiếp (Daily Streak) và mở điều kiện cấp chứng chỉ (`>= 50%` bài giảng hoặc hoàn thành bài Lab đại diện).
3. Xuất nhanh **Giáo trình Markdown (`.md` UTF-8 BOM)** hoặc **Lịch học Calendar (`.ics`)**, hoặc bấm chuyển thẳng sang bài Lab AST / Bộ thẻ SM-2 / Chứng chỉ tương ứng.

### 4.2 Phòng Mô Phỏng Thuật Toán (`Algorithms` / `Thuật toán`)
- **Binary Search**: Nhấn chọn trực tiếp phần tử bất kỳ trên mảng làm đích (`target`), điều khiển tiến/lùi từng bước hoặc chạy tự động để theo dõi 3 con trỏ `low` / `mid` / `high` và vùng đã loại bỏ (`O(log n)`).
- **QuickSort (Lomuto Partition)**: Quan sát phần tử trục (`pivot`), cung hoán đổi SVG có mũi tên động, dấu ngoặc mảng con đang phân hoạch và các vị trí đã khóa cố định sau sắp xếp.
- **Dijkstra Shortest Path**: Nhấp chọn đỉnh đích bất kỳ trên mạng đồ thị SVG có trọng số gồm 7 đỉnh (`A`–`G`) để xem hàng đợi ưu tiên Min-Heap, bảng khoảng cách/đỉnh tiền nhiệm và tuyến ngắn nhất phát sáng (ví dụ `A -> C -> B -> D -> F -> G = 13ms`).

### 4.3 Phòng Định Cỡ Hệ Thống FAANG (`System Sizing` / `Thiết kế HT`)
1. Chọn 1 trong 3 kịch bản phỏng vấn chuẩn FAANG:
   - *Global Short-URL / Redirector* (`url-shortener`)
   - *Flash-Sale E-Commerce Voucher API* (`flash-sale-voucher`)
   - *Real-Time Chat & Presence Feed* (`realtime-chat-feed`)
2. Điều chỉnh 6 tham số trực tiếp: **DAU (`10K–10M`)**, **Tỷ lệ Đọc:Ghi (`10:1–100:1`)**, **Hệ số Đỉnh (`3x–10x`)**, **Tỷ lệ Trúng Cache Redis (`50%–98%`)**, **Kích thước Payload (`1–64 KB`)** và **Runtime (`.NET 10`, `Go`, `Node.js`)**.
3. Kiểm tra các chỉ số đầu ra xác định: QPS Đọc/Ghi trung bình & đỉnh, **Origin DB QPS lọt qua Cache Miss**, số Pod ứng dụng so sánh giữa 3 runtime, số PostgreSQL Primary Shards & Read Replicas, số Redis Shards, **dung lượng lưu trữ 5 năm (`TB` nhân 3 bản sao)**, **băng thông CDN Egress đỉnh (`Gbps`)** và **chi phí Cloud hàng tháng (`USD`)**.
4. Nhấp vào từng khối trên sơ đồ kiến trúc SVG 5 tầng đang cảnh báo (hổ phách `75–99%` hoặc đỏ `>= 100%`) để xem nguyên nhân nghẽn, nhấn **`Auto-Scale Architecture`** để giải phóng toàn bộ nút thắt về mức dự phòng `<= 65%`, và xuất bảng công thức phỏng vấn dưới dạng Markdown.

### 4.4 Trình Chấm Code AST Zero-Eval & Bài Thi Kiến Trúc (`AST Code`)
1. Chọn một trong 6 bài Lab thực chiến:
   - `dedupeIdempotencyKeys` — Bộ khử trùng lặp Voucher Idempotency (`.NET 10`)
   - `diffVirtualNodes` — Thuật toán đối chiếu Keyed Fiber Diff (`React 19`)
   - `reciprocalRankFusion` — Hợp nhất tìm kiếm lai Hybrid RAG (`Applied RAG`)
   - `simulateTokenBucket` — Bộ mô phỏng Rate Limiter Token Bucket (`System Design`)
   - `validateConfig` — Bộ kiểm định cấu hình dịch vụ (`TypeScript`)
   - `buildKeysetPage` — Bộ phân trang Keyset Cursor `O(log N)` (`SQL Tuning`)
2. Viết mã trong trình soạn thảo (hỗ trợ gợi ý Hint và lời giải chuẩn Reference Solution) rồi nhấn **Run & Grade**.
3. Trình thông dịch AST nội bộ (`0 eval`, `0 new Function`) kiểm tra tĩnh để chặn ngay mọi lệnh cấm (`window`, `fetch`, `eval`, `__proto__`, `while(true)`), sau đó thực thi từng test case trong giới hạn `10,000` bước, `64` tầng đệ quy và hiển thị thời gian chạy từng assertion.
4. Chuyển sang phân mục **Architecture Quiz** để hoàn thành 10 câu hỏi thiết kế hệ thống có chấm điểm tức thì (đạt từ `>= 70%` để nhận thưởng XP).

### 4.5 Bộ Thẻ Ghi Nhớ SuperMemo-2 (`SM-2 Deck`)
1. Lọc theo từng lộ trình hoặc chọn `All` để ôn toàn bộ 18 thẻ ghi nhớ.
2. Nhấn lên thẻ (hoặc bấm `Space` khi đang ở tab SM-2) để lật 3D xem lời giải chuyên sâu.
3. Đánh giá mức độ nhớ của bản thân:
   - **`Again` (`q=1`)**: Đặt lại `repetitions = 0`, tăng số lần quên (`lapses`), hiển thị lại sau **10 phút** để củng cố ngay.
   - **`Good` (`q=4`)**: Lên lịch chuẩn `1 ngày -> 6 ngày -> round(interval * EF)`.
   - **`Easy` (`q=5`)**: Tăng hệ số dễ (`EF + 0.10`) và kéo giãn lịch `4 ngày -> 10 ngày -> round(interval * EF * 1.3)`.
4. Trạng thái tiến độ được đồng bộ tự động vào `localStorage` và `IndexedDB` (`solaris_academy_db`). Thẻ đạt chuẩn tinh thông (Mastered) khi `repetitions >= 3` và `intervalDays >= 10`.

### 4.6 Xưởng Chứng Chỉ Vector A4 & Xác Thực HMAC (`Certificate`)
1. Chọn lộ trình muốn xuất bằng và nhập họ tên học viên (cập nhật trực tiếp trên bản xem trước SVG A4 `1123x794`).
2. Hệ thống tự động tạo mã định danh xác thực định dạng `SOL-CERT-{CODE}-{HASH8}-{CHECK}` cùng mã QR vector cấp sửa lỗi `M` trỏ tới `?verify=<CREDENTIAL_ID>`.
3. Nhấn **Print / Export A4 PDF** (tự động áp dụng `@page { size: A4 landscape; margin: 0; }`) hoặc tải tệp **Vector SVG**.
4. Dùng ô **Verify Credential** ngay trong trang (hoặc mở liên kết `?verify=...` từ mã QR) để kiểm tra chữ ký checksum nội bộ hoặc xác thực HMAC-SHA256 hằng thời gian khi kết nối FastAPI Backend (`/api/v1/certificates/verify`).

### 4.7 Học Phí, Gộp Gói & Thanh Toán EMVCo VietQR (`Tuition`)
1. Chọn thêm/bớt các khóa học trong giỏ: chiết khấu gộp gói tự động áp dụng (`2 khóa: -10%`, `3–5 khóa: -15%`, `Trọn bộ 6 khóa: -25%`).
2. Nhập mã ưu đãi cộng dồn: `SOLARIS20` (giảm thêm `20%`) hoặc `ARCHITECT10` (giảm thêm `10%`).
3. Hệ thống sinh mã **NAPAS 247 / EMVCo VietQR** hợp lệ kèm checksum `CRC-16/CCITT-FALSE` (`Techcombank BIN 970407`) quét trực tiếp bằng ứng dụng ngân hàng Việt Nam, đồng thời hỗ trợ xuất hóa đơn CSV (UTF-8 BOM) và xác nhận mở khóa lộ trình (`+100 XP`).

---

## 5. Bảng Phím Tắt Studio / Studio Keyboard Shortcuts

| Phím / Key | Chức Năng (VI) | Function (EN) |
| :--- | :--- | :--- |
| `1` – `5` | Chuyển nhanh giữa 5 tab đầu: Khóa học, Thuật toán, Định cỡ HT, Code AST, Thẻ SM-2 | Quick-switch tabs 1–5: Courses, Algorithms, System Sizing, AST Code, SM-2 Deck |
| `Space` | Tạm dừng / Tiếp tục mô phỏng 3D Atrium (hoặc lật thẻ khi ở tab SM-2) | Play / Pause 3D Atrium simulation (or flip flashcard in SM-2 tab) |
| `R` | Đặt lại góc nhìn camera 3D về toàn cảnh Atrium chuẩn | Reset 3D camera smoothly to default Atrium overview |
| `L` | Chuyển đổi nhanh giao diện Tiếng Anh / Tiếng Việt | Toggle interface language between EN and VI |
| `?` | Mở hoặc đóng bảng chú giải phím tắt Studio | Toggle Studio Keyboard Shortcut Legend |
| `Esc` | Đóng bảng phím tắt hoặc Trình đọc Tài liệu Dự án | Dismiss active shortcut legend or Project Docs Reader |
